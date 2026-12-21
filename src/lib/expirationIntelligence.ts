import {
  ExpirationIntelligenceItemPrediction,
  ExpirationIntelligenceProactiveRecipe,
  ExpirationIntelligenceReport,
  IntakeLog,
  PantryItem,
  UserProfile,
} from '../types';
import {
  calculatePantryDaysRemaining,
  estimateIngredientShelfLifeDays,
  estimateItemWasteImpact,
  getPantryWasteHistory,
  PantryWasteRecord,
} from '../hooks/usePantrySpoilageChecker';
import { resolveAutoLocale } from './speech';

export interface ExpirationUsageSignalSummary {
  totalScansRecorded: number;
  totalWasteEventsRecorded: number;
  recentMealMentionsByKeyword: Record<string, number>;
  mealPlanIngredientsText: string;
}

function normalizeText(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function extractPrimaryKeywords(itemName: string): string[] {
  const stopWords = new Set(['de', 'da', 'do', 'das', 'dos', 'em', 'com', 'para', 'e', 'a', 'o', 'fresco', 'fresca', 'natural', 'integral', 'orgânico', 'organico', 'organica']);
  return normalizeText(itemName)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !stopWords.has(token));
}

export function collectExpirationUsageSignals(
  profile?: UserProfile | null,
  explicitIntakeLogs?: IntakeLog[]
): ExpirationUsageSignalSummary {
  let scanCount = 0;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const rawScans = window.localStorage.getItem('nutri_pantry_scan_history');
      if (rawScans) {
        const parsed = JSON.parse(rawScans);
        if (Array.isArray(parsed)) scanCount = parsed.length;
      }
    }
  } catch {
    scanCount = 0;
  }

  let logs: IntakeLog[] = explicitIntakeLogs || [];
  if (logs.length === 0) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const rawLogs = window.localStorage.getItem('nutri_intake_logs');
        if (rawLogs) {
          const parsed = JSON.parse(rawLogs);
          if (Array.isArray(parsed)) logs = parsed;
        }
      }
    } catch {
      logs = [];
    }
  }

  const recentMealMentionsByKeyword: Record<string, number> = {};
  logs.slice(0, 40).forEach((log) => {
    const tokens = extractPrimaryKeywords(log.recipeName || '');
    tokens.forEach((tok) => {
      recentMealMentionsByKeyword[tok] = (recentMealMentionsByKeyword[tok] || 0) + 1;
    });
  });

  let mealPlanIngredientsText = '';
  if (profile?.mealPlan) {
    try {
      mealPlanIngredientsText = normalizeText(JSON.stringify(profile.mealPlan));
    } catch {
      mealPlanIngredientsText = '';
    }
  }

  const wasteHistory = getPantryWasteHistory();

  return {
    totalScansRecorded: scanCount,
    totalWasteEventsRecorded: wasteHistory.length,
    recentMealMentionsByKeyword,
    mealPlanIngredientsText,
  };
}

function addCalendarDays(baseDate: Date, daysToAdd: number): string {
  const d = new Date(baseDate.getTime());
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + daysToAdd);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function predictItemSpoilageFromUsage(
  item: PantryItem,
  options?: {
    scanHistory?: Array<{ name: string; scannedAt: string }>;
    wasteHistory?: PantryWasteRecord[];
    signals?: ExpirationUsageSignalSummary;
    referenceDate?: Date;
  }
): ExpirationIntelligenceItemPrediction {
  const refDate = options?.referenceDate ? new Date(options.referenceDate.getTime()) : new Date();
  refDate.setHours(0, 0, 0, 0);

  const keywords = extractPrimaryKeywords(item.name);
  const normalizedName = normalizeText(item.name);
  const wasteHistory = options?.wasteHistory ?? getPantryWasteHistory();
  const scanHistory = options?.scanHistory ?? [];
  const signals = options?.signals ?? collectExpirationUsageSignals();

  // 1. Nominal days remaining from expirationDate (or category shelf-life estimate)
  const shelfLifeEstimate = estimateIngredientShelfLifeDays(item);
  const listedDaysRaw = item.expirationDate
    ? calculatePantryDaysRemaining(item.expirationDate, refDate)
    : shelfLifeEstimate;
  const listedDaysRemaining = Math.min(365, Math.max(-30, listedDaysRaw));

  // 2. Measure usage velocity from intake logs + meal plan + repeat scans
  let mealMentions = 0;
  keywords.forEach((kw) => {
    mealMentions += signals.recentMealMentionsByKeyword[kw] || 0;
  });

  const inMealPlan = keywords.some((kw) => signals.mealPlanIngredientsText.includes(kw));
  const repeatScanMatches = scanHistory.filter((s) =>
    normalizeText(s.name) === normalizedName ||
    keywords.some((kw) => normalizeText(s.name).includes(kw))
  ).length;

  const priorWasteCount = wasteHistory.filter((w) => {
    const wName = normalizeText(w.name);
    return wName === normalizedName || keywords.some((kw) => wName.includes(kw));
  }).length;

  const categoryWasteCount = wasteHistory.filter(
    (w) => normalizeText(w.category) === normalizeText(item.category)
  ).length;

  // Days already sitting in pantry since addedAt
  const daysInPantry = item.addedAt
    ? Math.max(0, -calculatePantryDaysRemaining(item.addedAt, refDate))
    : 0;

  // Compute usage rate per week (1.0 = steady consumption, <0.65 = slow consumption, >1.05 = frequent consumption)
  let usageRatePerWeek = 0.72;
  if (mealMentions >= 2) usageRatePerWeek += 0.32;
  else if (mealMentions === 1) usageRatePerWeek += 0.16;
  if (inMealPlan) usageRatePerWeek += 0.18;
  if (repeatScanMatches >= 2) usageRatePerWeek += 0.12;
  if (priorWasteCount > 0) usageRatePerWeek -= Math.min(0.38, priorWasteCount * 0.2);
  if (categoryWasteCount >= 2) usageRatePerWeek -= 0.1;
  if (daysInPantry >= 4 && mealMentions === 0 && !inMealPlan) usageRatePerWeek -= 0.15;

  usageRatePerWeek = Number(Math.max(0.25, Math.min(1.5, usageRatePerWeek)).toFixed(2));

  // Usage-adjusted spoilage horizon:
  // Low usage velocity or prior waste accelerates real spoilage risk ahead of package date
  let predictedDaysUntilSpoil = listedDaysRemaining;
  if (listedDaysRemaining > 1) {
    if (priorWasteCount > 0 && usageRatePerWeek < 0.75) {
      predictedDaysUntilSpoil = Math.max(1, Math.round(listedDaysRemaining * 0.65));
    } else if (usageRatePerWeek < 0.6 && item.storageLocation !== 'freezer') {
      predictedDaysUntilSpoil = Math.max(1, Math.round(listedDaysRemaining * 0.78));
    } else if (item.storageLocation === 'despensa' && /(vegeta|frut|latic|prote)/i.test(item.category)) {
      predictedDaysUntilSpoil = Math.max(1, Math.min(listedDaysRemaining, Math.round(shelfLifeEstimate * 0.85)));
    }
  }

  const predictedSpoilDate = addCalendarDays(refDate, predictedDaysUntilSpoil);

  // Risk score 0-100 combining proximity, usage velocity, and historical spoilage
  let riskScore = 20;
  if (predictedDaysUntilSpoil <= 0) riskScore = 98;
  else if (predictedDaysUntilSpoil === 1) riskScore = 92;
  else if (predictedDaysUntilSpoil === 2) riskScore = 84;
  else if (predictedDaysUntilSpoil <= 4) riskScore = 68;
  else if (predictedDaysUntilSpoil <= 7) riskScore = 46;
  else riskScore = 22;

  if (priorWasteCount > 0) riskScore = Math.min(99, riskScore + 10);
  if (usageRatePerWeek < 0.6) riskScore = Math.min(99, riskScore + 8);
  if (usageRatePerWeek >= 1.1 && predictedDaysUntilSpoil > 2) riskScore = Math.max(15, riskScore - 12);

  const spoilageRiskLevel: ExpirationIntelligenceItemPrediction['spoilageRiskLevel'] =
    riskScore >= 80
      ? 'crítico'
      : riskScore >= 60
      ? 'alto'
      : riskScore >= 40
      ? 'moderado'
      : 'baixo';

  let usageVelocityLabel = 'Consumo moderado';
  if (priorWasteCount > 0 && usageRatePerWeek < 0.75) {
    usageVelocityLabel = `Consumo lento · ${priorWasteCount} perda prévia`;
  } else if (usageRatePerWeek >= 1.05) {
    usageVelocityLabel = 'Uso frequente nas refeições';
  } else if (usageRatePerWeek < 0.6) {
    usageVelocityLabel = 'Parado na despensa · baixo giro';
  } else if (inMealPlan) {
    usageVelocityLabel = 'Previsto no plano semanal';
  }

  let predictionReason = '';
  if (predictedDaysUntilSpoil <= 0) {
    predictionReason = `Atingiu o limite de vida útil em ${item.storageLocation}. Inspecionar e utilizar imediatamente ou descartar com segurança.`;
  } else if (priorWasteCount > 0) {
    predictionReason = `Histórico de ${priorWasteCount} descarte(s) anterior(es) com consumo atual estimado em ${Math.round(usageRatePerWeek * 100)}% do giro ideal.`;
  } else if (mealMentions === 0 && !inMealPlan && daysInPantry >= 2) {
    predictionReason = `Sem uso registrado nas últimas refeições (${daysInPantry}d em estoque); risco de vencer sem ser consumido.`;
  } else if (usageRatePerWeek >= 1.05) {
    predictionReason = `Ingrediente recorrente no seu padrão alimentar (${mealMentions} refeições recentes), com alta chance de uso a tempo.`;
  } else {
    predictionReason = `Janela estimada de frescor de ~${shelfLifeEstimate}d em ${item.storageLocation} combinada ao ritmo semanal atual.`;
  }

  const actionWindowLabel =
    predictedDaysUntilSpoil <= 0
      ? 'Vencido / Hoje'
      : predictedDaysUntilSpoil <= 2
      ? `Usar em até ${predictedDaysUntilSpoil * 24}h`
      : predictedDaysUntilSpoil <= 5
      ? `Consumir em ${predictedDaysUntilSpoil} dias`
      : 'Estoque estável';

  return {
    itemId: item.id,
    itemName: item.name,
    category: item.category,
    quantity: item.quantity,
    storageLocation: item.storageLocation,
    listedExpirationDate: item.expirationDate || predictedSpoilDate,
    predictedSpoilDate,
    predictedDaysUntilSpoil,
    listedDaysRemaining,
    usageVelocityLabel,
    usageRatePerWeek,
    spoilageRiskScore: Math.round(riskScore),
    spoilageRiskLevel,
    predictionReason,
    actionWindowLabel,
  };
}

export function buildProactiveRecipesFromPredictions(
  predictions: ExpirationIntelligenceItemPrediction[],
  allItems: PantryItem[],
  focusItemName?: string
): ExpirationIntelligenceProactiveRecipe[] {
  if (!predictions.length) return [];

  const prioritized = focusItemName
    ? [
        ...predictions.filter((p) => p.itemName.toLowerCase() === focusItemName.toLowerCase()),
        ...predictions.filter((p) => p.itemName.toLowerCase() !== focusItemName.toLowerCase()),
      ]
    : predictions;

  const urgentTargets = prioritized
    .filter((p) => p.predictedDaysUntilSpoil <= 7)
    .slice(0, 4);
  const targets = urgentTargets.length > 0 ? urgentTargets : prioritized.slice(0, 3);

  const primary = targets[0];
  const secondary = targets[1] || targets[0];
  const tertiary = targets[2] || secondary;

  const primarySavings = estimateItemWasteImpact({
    name: primary.itemName,
    category: primary.category,
    quantity: primary.quantity,
  }).lossReais;
  const secondarySavings =
    secondary.itemId !== primary.itemId
      ? estimateItemWasteImpact({
          name: secondary.itemName,
          category: secondary.category,
          quantity: secondary.quantity,
        }).lossReais
      : 0;

  const extraPantryNames = allItems
    .filter((it) => !targets.some((t) => t.itemId === it.id))
    .slice(0, 2)
    .map((it) => it.name);

  const hasProtein = targets.some((t) => /prote|carn|ovo|frango|peix/i.test(t.category + t.itemName));
  const hasDairy = targets.some((t) => /latic|iogurte|queijo|leite/i.test(t.category + t.itemName));
  const hasProduce = targets.some((t) => /vegeta|frut|tomate|espinafre|cenoura|banana/i.test(t.category + t.itemName));

  const recipeOneIngredients = Array.from(new Set([primary.itemName, secondary.itemName, ...extraPantryNames.slice(0, 1)]));
  const recipeTwoIngredients = Array.from(new Set([secondary.itemName, tertiary.itemName, primary.itemName])).slice(0, 3);

  const firstTitle = hasProtein
    ? `Salteado Funcional de ${primary.itemName}`
    : hasDairy
    ? `Bowl Cremoso Matinal com ${primary.itemName}`
    : `Frigideira Nutritiva de ${primary.itemName}`;

  const secondTitle = hasProduce
    ? `Gratinado Rápido Anti-Desperdício com ${secondary.itemName}`
    : `Refogado Completo de Aproveitamento (${secondary.itemName})`;

  const formatWindow = (days: number) =>
    days <= 0 ? 'Preparar hoje' : days === 1 ? 'Preparar em até 24h' : `Antes de ${days} dias`;

  return [
    {
      id: `exp-intel-recipe-1-${Date.now()}`,
      title: firstTitle,
      description: `Receita proativa gerada para consumir ${recipeOneIngredients.join(' e ')} antes da janela prevista de deterioração (${new Date(primary.predictedSpoilDate).toLocaleDateString(resolveAutoLocale())}).`,
      prepTime: '20 min',
      difficulty: 'Fácil',
      targetSpoilingIngredients: recipeOneIngredients,
      urgentExpiringIngredientsUsed: recipeOneIngredients,
      otherPantryIngredientsUsed: extraPantryNames,
      staplesNeeded: ['Azeite de oliva', 'Alho', 'Sal marinho', 'Ervas frescas'],
      urgencyWindow: formatWindow(primary.predictedDaysUntilSpoil),
      estimatedSavingsReais: Number((primarySavings + secondarySavings).toFixed(2)),
      calories: hasProtein ? 360 : 285,
      protein: hasProtein ? 32 : 16,
      carbs: 24,
      fat: 12,
      ingredients: [
        ...recipeOneIngredients.map((name) => `Porção disponível de ${name}`),
        '1 colher de sopa de azeite de oliva extravirgem',
        '1 dente de alho picado ou ervas aromáticas',
        'Sal e pimenta-do-reino a gosto',
      ],
      instructions: [
        `Separe primeiro ${primary.itemName} (${primary.actionWindowLabel.toLowerCase()}) e higienize/corte em porções uniformes.`,
        'Aqueça uma frigideira média com azeite de oliva e aromatize com alho ou ervas.',
        'Adicione os ingredientes em ordem de tempo de cozimento, mantendo fogo médio para preservar textura e micronutrientes.',
        'Finalize ajustando temperos e sirva imediatamente para zerar o risco de descarte.',
      ],
      chefTip: `Preparar ${primary.itemName} nas próximas horas evita perda estimada de R$ ${primarySavings.toFixed(2)} segundo seu ritmo de consumo.`,
      zeroWasteScore: 96,
    },
    {
      id: `exp-intel-recipe-2-${Date.now() + 1}`,
      title: secondTitle,
      description: `Combinação prática de 15 minutos desenhada para acelerar o giro de ${recipeTwoIngredients.join(', ')} que apresentam consumo lento na sua despensa.`,
      prepTime: '15 min',
      difficulty: 'Fácil',
      targetSpoilingIngredients: recipeTwoIngredients,
      urgentExpiringIngredientsUsed: recipeTwoIngredients,
      otherPantryIngredientsUsed: extraPantryNames,
      staplesNeeded: ['Cebola', 'Azeite', 'Limão ou vinagre'],
      urgencyWindow: formatWindow(secondary.predictedDaysUntilSpoil),
      estimatedSavingsReais: Number((secondarySavings || primarySavings).toFixed(2)),
      calories: 310,
      protein: 22,
      carbs: 28,
      fat: 10,
      ingredients: [
        ...recipeTwoIngredients.map((name) => `Porção disponível de ${name}`),
        '1/2 cebola fatiada fina',
        '1 colher de chá de azeite ou manteiga',
        'Temperos naturais a gosto',
      ],
      instructions: [
        `Priorize os itens de menor prazo (${recipeTwoIngredients.join(', ')}) já fracionados.`,
        'Grelhe ou asse em temperatura alta por 10 a 12 minutos para concentrar sabor.',
        'Sirva como refeição principal ou divida em marmitas refrigeradas para os próximos 2 dias.',
      ],
      chefTip: 'Se sobrar porção pronta, resfrie rápido em pote de vidro raso para ganhar mais 48h úteis sem perder qualidade.',
      zeroWasteScore: 92,
    },
  ];
}

export function buildExpirationIntelligenceReportHeuristic(
  items: PantryItem[],
  options?: {
    scanHistory?: Array<{ name: string; scannedAt: string }>;
    profile?: UserProfile | null;
    focusItemName?: string;
    referenceDate?: Date;
  }
): ExpirationIntelligenceReport {
  const wasteHistory = getPantryWasteHistory();
  const signals = collectExpirationUsageSignals(options?.profile);

  const itemPredictions = (items || [])
    .map((item) =>
      predictItemSpoilageFromUsage(item, {
        scanHistory: options?.scanHistory,
        wasteHistory,
        signals,
        referenceDate: options?.referenceDate,
      })
    )
    .sort((a, b) => a.predictedDaysUntilSpoil - b.predictedDaysUntilSpoil || b.spoilageRiskScore - a.spoilageRiskScore);

  const criticalOrHigh = itemPredictions.filter(
    (p) => p.spoilageRiskLevel === 'crítico' || p.spoilageRiskLevel === 'alto'
  );

  const usageSummaryInsight =
    itemPredictions.length === 0
      ? 'Adicione itens à despensa para ativar a previsão preditiva por padrão de consumo.'
      : criticalOrHigh.length > 0
      ? `${criticalOrHigh.length} item(ns) têm alta probabilidade de deterioração antes do consumo total (liderado por ${criticalOrHigh[0].itemName}). Use as receitas proativas abaixo para resgatá-los a tempo.`
      : `Ritmo de consumo equilibrado: todos os ${itemPredictions.length} itens monitorados estão dentro da janela segura de aproveitamento.`;

  const proactiveRecipes = buildProactiveRecipesFromPredictions(
    itemPredictions,
    items,
    options?.focusItemName
  );

  return {
    generatedAt: new Date().toISOString(),
    sourceMode: 'heuristic',
    usageSummaryInsight,
    itemPredictions,
    proactiveRecipes,
  };
}
