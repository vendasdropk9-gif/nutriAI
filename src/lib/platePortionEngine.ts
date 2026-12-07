import { UserProfile } from '../types';

export type PlateZoneKey = 'vegetables' | 'protein' | 'carbs';

export type PlateStrategyKey =
  | 'balanced'
  | 'fat_loss'
  | 'muscle_gain'
  | 'low_carb'
  | 'keto'
  | 'custom';

export interface PlateZoneRecommendation {
  key: PlateZoneKey;
  percent: number;
  estimatedGrams: number;
  handMeasureKey: string;
  handMeasureDefault: string;
  examplesKey: string;
  examplesDefault: string;
  color: string;
  softFillLight: string;
  softFillDark: string;
}

export interface IdealPlatePlan {
  strategyKey: PlateStrategyKey;
  goalLabel: string;
  profileDriven: boolean;
  dailyCaloriesTarget: number;
  mealCaloriesTarget: number;
  vegetablesPct: number;
  proteinPct: number;
  carbsPct: number;
  zones: PlateZoneRecommendation[];
  platingTipKey: string;
  platingTipDefault: string;
  platingTipParams?: Record<string, string | number>;
}

export interface PlateRecipeNutrition {
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
}

export function resolveStoredUserProfile(
  explicitProfile?: UserProfile | null
): UserProfile | null {
  if (explicitProfile) return explicitProfile;
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return null;
  }
  try {
    const raw = localStorage.getItem('nutri-profile');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as UserProfile) : null;
  } catch {
    return null;
  }
}

export function computeIdealPlatePlan(
  explicitProfile?: UserProfile | null,
  recipeNutrition?: PlateRecipeNutrition | null
): IdealPlatePlan {
  const profile = explicitProfile ?? null;
  const goalsRaw = (profile?.goals || '').trim();
  const goalsLower = goalsRaw.toLowerCase();
  const preset = profile?.macroTargets?.preset;

  const explicitMacros =
    profile?.macroTargets &&
    profile.macroTargets.enabled !== false &&
    (profile.macroTargets.protein > 0 || profile.macroTargets.carbs > 0 || profile.macroTargets.fat > 0)
      ? profile.macroTargets
      : profile?.masterPlan?.macros &&
          (profile.masterPlan.macros.protein > 0 || profile.masterPlan.macros.carbs > 0)
        ? {
            protein: profile.masterPlan.macros.protein,
            carbs: profile.masterPlan.macros.carbs,
            fat: profile.masterPlan.macros.fat,
            calories: profile.masterPlan.dailyCalories,
          }
        : null;

  const dailyCaloriesTarget = Math.round(
    profile?.macroTargets?.calories ||
      profile?.masterPlan?.dailyCalories ||
      (explicitMacros
        ? explicitMacros.protein * 4 + explicitMacros.carbs * 4 + explicitMacros.fat * 9
        : 0) ||
      2000
  );
  const mealCaloriesTarget = Math.round(dailyCaloriesTarget * 0.3);

  let strategyKey: PlateStrategyKey = 'balanced';
  let vegetablesPct = 50;
  let proteinPct = 25;
  let carbsPct = 25;

  const totalMacroGrams = explicitMacros
    ? explicitMacros.protein + explicitMacros.carbs + explicitMacros.fat
    : 0;
  const macroCarbsShare =
    explicitMacros && totalMacroGrams > 0 ? explicitMacros.carbs / totalMacroGrams : 0;
  const macroProteinShare =
    explicitMacros && totalMacroGrams > 0 ? explicitMacros.protein / totalMacroGrams : 0;

  if (preset === 'keto' || /cetog[eê]n|keto/.test(goalsLower)) {
    strategyKey = 'keto';
    vegetablesPct = 55;
    proteinPct = 35;
    carbsPct = 10;
  } else if (
    preset === 'low_carb' ||
    /low\s*carb|diabet|glicem|insul|controle glic/.test(goalsLower) ||
    (explicitMacros && preset === 'custom' && macroCarbsShare > 0 && macroCarbsShare <= 0.22)
  ) {
    strategyKey = 'low_carb';
    vegetablesPct = 55;
    proteinPct = 30;
    carbsPct = 15;
  } else if (
    /hipertrof|ganho\s*de\s*massa|massa\s*muscular|muscula[çc]|for[çc]a|atleta|bulking/.test(
      goalsLower
    )
  ) {
    strategyKey = 'muscle_gain';
    vegetablesPct = 30;
    proteinPct = 35;
    carbsPct = 35;
  } else if (
    preset === 'high_protein' ||
    /emagrec|perda\s*de\s*peso|secar|defini[çc]|redu[çc][aã]o\s*de\s*gordura|cutting/.test(
      goalsLower
    ) ||
    (explicitMacros && macroProteinShare >= 0.34)
  ) {
    strategyKey = 'fat_loss';
    vegetablesPct = 50;
    proteinPct = 30;
    carbsPct = 20;
  } else if (explicitMacros && preset === 'custom' && totalMacroGrams > 0) {
    strategyKey = 'custom';
    const proteinCarbTotal = Math.max(explicitMacros.protein + explicitMacros.carbs, 1);
    const rawProtShare = explicitMacros.protein / proteinCarbTotal;
    vegetablesPct = rawProtShare >= 0.45 ? 45 : 40;
    const remaining = 100 - vegetablesPct;
    proteinPct = Math.max(20, Math.min(45, Math.round(remaining * rawProtShare)));
    carbsPct = 100 - vegetablesPct - proteinPct;
  }

  const sum = vegetablesPct + proteinPct + carbsPct;
  if (sum !== 100) {
    vegetablesPct += 100 - sum;
  }

  const profileDriven = Boolean(goalsRaw || explicitMacros || preset);
  const goalLabel = goalsRaw
    ? goalsRaw
    : strategyKey === 'keto'
      ? 'Cetogênico'
      : strategyKey === 'low_carb'
        ? 'Low Carb'
        : strategyKey === 'fat_loss'
          ? 'Alta Proteína & Saciedade'
          : strategyKey === 'muscle_gain'
            ? 'Ganho de Massa'
            : strategyKey === 'custom'
              ? 'Metas Personalizadas'
              : 'Equilíbrio Nutricional';

  const plateScale = Math.max(0.75, Math.min(1.4, dailyCaloriesTarget / 2000));
  const totalPlateGrams = Math.round(440 * plateScale);

  const vegGrams = Math.round((totalPlateGrams * vegetablesPct) / 100);
  const protGrams = Math.round((totalPlateGrams * proteinPct) / 100);
  const carbGrams = Math.max(30, totalPlateGrams - vegGrams - protGrams);

  const zones: PlateZoneRecommendation[] = [
    {
      key: 'vegetables',
      percent: vegetablesPct,
      estimatedGrams: vegGrams,
      handMeasureKey:
        vegetablesPct >= 50 ? 'plate_measure_veg_large' : 'plate_measure_veg_medium',
      handMeasureDefault:
        vegetablesPct >= 50 ? '2 mãos em concha' : '1,5 mão em concha',
      examplesKey: 'plate_examples_veg',
      examplesDefault: 'Folhas verdes, brócolis, abobrinha, tomate',
      color: '#10b981',
      softFillLight: 'rgba(16, 185, 129, 0.14)',
      softFillDark: 'rgba(16, 185, 129, 0.22)',
    },
    {
      key: 'protein',
      percent: proteinPct,
      estimatedGrams: protGrams,
      handMeasureKey:
        proteinPct >= 30 ? 'plate_measure_prot_large' : 'plate_measure_prot_standard',
      handMeasureDefault: proteinPct >= 30 ? '1,5 palma da mão' : '1 palma da mão',
      examplesKey: 'plate_examples_prot',
      examplesDefault: 'Peito de frango, peixe, ovos ou tofu/leguminosas',
      color: '#f43f5e',
      softFillLight: 'rgba(244, 63, 94, 0.13)',
      softFillDark: 'rgba(244, 63, 94, 0.22)',
    },
    {
      key: 'carbs',
      percent: carbsPct,
      estimatedGrams: carbGrams,
      handMeasureKey:
        carbsPct >= 30
          ? 'plate_measure_carb_large'
          : carbsPct <= 15
            ? 'plate_measure_carb_small'
            : 'plate_measure_carb_standard',
      handMeasureDefault:
        carbsPct >= 30
          ? '1,5 punho fechado'
          : carbsPct <= 15
            ? '1/2 punho fechado'
            : '1 punho fechado',
      examplesKey:
        strategyKey === 'low_carb' || strategyKey === 'keto'
          ? 'plate_examples_carb_low'
          : 'plate_examples_carb',
      examplesDefault:
        strategyKey === 'low_carb' || strategyKey === 'keto'
          ? 'Abóbora, quinoa ou castanhas e sementes'
          : 'Arroz integral, batata-doce, quinoa ou feijão',
      color: '#f59e0b',
      softFillLight: 'rgba(245, 158, 11, 0.14)',
      softFillDark: 'rgba(245, 158, 11, 0.22)',
    },
  ];

  let platingTipKey = 'plate_tip_balanced';
  let platingTipDefault =
    'Monte metade do prato com vegetais coloridos antes de servir proteínas e carboidratos para aumentar a saciedade.';
  let platingTipParams: Record<string, string | number> | undefined;

  const rProtein = Number(recipeNutrition?.protein || 0);
  const rCarbs = Number(recipeNutrition?.carbs || 0);
  const rFiber = Number(recipeNutrition?.fiber || 0);

  if (rProtein > 0 || rCarbs > 0) {
    if (strategyKey === 'muscle_gain' && rProtein < 25) {
      platingTipKey = 'plate_tip_boost_protein';
      platingTipDefault = `Para apoiar seu foco em massa muscular (${proteinPct}% de proteínas no prato), combine esta receita com uma fonte extra de proteína magra.`;
      platingTipParams = { pct: proteinPct };
    } else if ((strategyKey === 'low_carb' || strategyKey === 'keto') && rCarbs > 35) {
      platingTipKey = 'plate_tip_trim_carbs';
      platingTipDefault = `Como esta receita possui mais carboidratos (${Math.round(rCarbs)}g), sirva uma porção menor e complete ${vegetablesPct}% do prato com folhas e vegetais.`;
      platingTipParams = { carbs: Math.round(rCarbs), pct: vegetablesPct };
    } else if (rFiber > 0 && rFiber < 5) {
      platingTipKey = 'plate_tip_add_greens';
      platingTipDefault = `Complete o prato com uma salada fresca ou legumes no vapor para preencher os ${vegetablesPct}% recomendados de vegetais e fibras.`;
      platingTipParams = { pct: vegetablesPct };
    } else {
      platingTipKey = 'plate_tip_aligned';
      platingTipDefault = `Esta refeição se alinha bem ao seu prato ideal (${vegetablesPct}% vegetais · ${proteinPct}% proteínas · ${carbsPct}% carboidratos).`;
      platingTipParams = { veg: vegetablesPct, prot: proteinPct, carb: carbsPct };
    }
  }

  return {
    strategyKey,
    goalLabel,
    profileDriven,
    dailyCaloriesTarget,
    mealCaloriesTarget,
    vegetablesPct,
    proteinPct,
    carbsPct,
    zones,
    platingTipKey,
    platingTipDefault,
    platingTipParams,
  };
}
