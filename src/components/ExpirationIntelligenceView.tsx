import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Loader2,
  Package,
  RefreshCw,
  Search,
  ShoppingCart,
  Sparkles,
  Thermometer,
  Utensils,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ExpirationIntelligenceItemPrediction,
  ExpirationIntelligenceProactiveRecipe,
  ExpirationIntelligenceReport,
  PantryItem,
  PantryRecipeSuggestion,
  Recipe,
  UserProfile,
} from '../types';
import { buildExpirationIntelligenceReportHeuristic } from '../lib/expirationIntelligence';
import {
  getAutoShoppingLeadDays,
  getAutoShoppingReplenishEnabled,
  getShoppingListCustomItems,
  isPredictionInShoppingList,
  setAutoShoppingLeadDays,
  setAutoShoppingReplenishEnabled,
  SHOPPING_LIST_UPDATED_EVENT,
  ShoppingCustomItem,
  syncExpiringPredictionsToShoppingList,
} from '../lib/expirationShoppingBridge';
import { generateExpirationIntelligence } from '../lib/gemini';
import { estimateItemWasteImpact } from '../hooks/usePantrySpoilageChecker';
import { useTranslation } from '../contexts/LanguageContext';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, resolveAutoLocale } from '../lib/speech';

interface ExpirationIntelligenceViewProps {
  items: PantryItem[];
  scanHistory?: Array<{ name: string; scannedAt: string }>;
  profile?: UserProfile | null;
  onCookRecipe?: (recipe: Recipe) => void;
  onConsumeRecipeIngredients?: (recipe: PantryRecipeSuggestion) => void;
  onMarkItemConsumed?: (item: PantryItem) => void;
  onOpenStorageTips?: (item: PantryItem) => void;
  onOpenScanTab?: () => void;
  onOpenManualTab?: () => void;
}

type RiskFilter = 'all' | 'crítico' | 'alto' | 'moderado' | 'baixo';
type LocationFilter = 'todos' | 'geladeira' | 'despensa' | 'freezer';

const RISK_META: Record<
  ExpirationIntelligenceItemPrediction['spoilageRiskLevel'],
  { labelKey: string; defaultLabel: string; textClass: string; colorHex: string }
> = {
  'crítico': {
    labelKey: 'risk_level_critical',
    defaultLabel: 'Crítico',
    textClass: 'text-rose-600 dark:text-rose-400',
    colorHex: '#e11d48',
  },
  'alto': {
    labelKey: 'risk_level_high',
    defaultLabel: 'Alto',
    textClass: 'text-amber-600 dark:text-amber-400',
    colorHex: '#d97706',
  },
  'moderado': {
    labelKey: 'risk_level_moderate',
    defaultLabel: 'Moderado',
    textClass: 'text-orange-600 dark:text-orange-400',
    colorHex: '#ea580c',
  },
  'baixo': {
    labelKey: 'risk_level_low',
    defaultLabel: 'Estável',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    colorHex: '#059669',
  },
};

const EMPTY_SCAN_HISTORY: Array<{ name: string; scannedAt: string }> = [];

export const ExpirationIntelligenceView: React.FC<ExpirationIntelligenceViewProps> = ({
  items,
  scanHistory = EMPTY_SCAN_HISTORY,
  profile,
  onCookRecipe,
  onConsumeRecipeIngredients,
  onMarkItemConsumed,
  onOpenStorageTips,
  onOpenScanTab,
  onOpenManualTab,
}) => {
  const { t } = useTranslation();

  const [report, setReport] = useState<ExpirationIntelligenceReport>(() =>
    buildExpirationIntelligenceReportHeuristic(items, { scanHistory, profile })
  );
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [focusIngredient, setFocusIngredient] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');
  const [locationFilter, setLocationFilter] = useState<LocationFilter>('todos');
  const [consumedRecipeId, setConsumedRecipeId] = useState<string | null>(null);
  const [consumedItemNotice, setConsumedItemNotice] = useState<string | null>(null);
  const [autoReplenishEnabled, setAutoReplenishEnabled] = useState<boolean>(() =>
    getAutoShoppingReplenishEnabled()
  );
  const [shoppingLeadDays, setShoppingLeadDays] = useState<number>(() =>
    getAutoShoppingLeadDays()
  );
  const [shoppingItems, setShoppingItems] = useState<ShoppingCustomItem[]>(() =>
    getShoppingListCustomItems()
  );
  const [shoppingBridgeNotice, setShoppingBridgeNotice] = useState<string | null>(null);

  // Sync baseline predictions smoothly whenever pantry items or scanHistory change
  useEffect(() => {
    const baseline = buildExpirationIntelligenceReportHeuristic(items, {
      scanHistory,
      profile,
      focusItemName: focusIngredient || undefined,
    });
    setReport((prev) => {
      if (prev.sourceMode === 'ai' && prev.proactiveRecipes.length > 0 && items.length > 0) {
        return {
          ...prev,
          itemPredictions: baseline.itemPredictions,
        };
      }
      return baseline;
    });
  }, [items, scanHistory, profile, focusIngredient]);

  const handleRunAiPrediction = async (targetIngredient?: string) => {
    if (items.length === 0) return;
    playSfx('tap');
    vibrate(15);
    setIsAnalyzingAi(true);
    setFocusIngredient(targetIngredient || null);

    try {
      const enriched = await generateExpirationIntelligence(items, {
        scanHistory,
        focusItemName: targetIngredient,
        profile,
      });
      setReport(enriched);
      playSfx('success');
      if (targetIngredient) {
        speak(
          `Receitas proativas geradas para aproveitar ${targetIngredient} antes da data prevista de validade.`,
          { lang: resolveAutoLocale(), voice: 'Aoede' }
        );
      } else {
        speak(
          `Inteligência de validade atualizada para ${enriched.itemPredictions.length} alimentos.`,
          { lang: resolveAutoLocale(), voice: 'Aoede' }
        );
      }
    } finally {
      setIsAnalyzingAi(false);
    }
  };

  // Keep local Shopping List cache synchronized when modified anywhere in the app
  useEffect(() => {
    const syncLocalShopping = () => {
      setShoppingItems(getShoppingListCustomItems());
    };
    window.addEventListener(SHOPPING_LIST_UPDATED_EVENT, syncLocalShopping);
    return () => window.removeEventListener(SHOPPING_LIST_UPDATED_EVENT, syncLocalShopping);
  }, []);

  // Automatically add nearing-expiry predictions to Shopping List for replenishment
  useEffect(() => {
    if (!autoReplenishEnabled || report.itemPredictions.length === 0) return;

    let cancelled = false;
    void syncExpiringPredictionsToShoppingList(report.itemPredictions, {
      leadDays: shoppingLeadDays,
      autoOnly: true,
      userId: profile?.id,
    }).then((result) => {
      if (cancelled || result.addedItems.length === 0) return;
      setShoppingItems(getShoppingListCustomItems());
      setShoppingBridgeNotice(
        `${result.addedItems.length} ${
          result.addedItems.length === 1
            ? 'item próximo ao vencimento adicionado automaticamente à Lista de Compras.'
            : 'itens próximos ao vencimento adicionados automaticamente à Lista de Compras.'
        }`
      );
    });

    return () => {
      cancelled = true;
    };
  }, [autoReplenishEnabled, shoppingLeadDays, report.itemPredictions, profile?.id]);

  const expiringBridgeCandidates = useMemo(
    () => report.itemPredictions.filter((p) => p.predictedDaysUntilSpoil <= shoppingLeadDays),
    [report.itemPredictions, shoppingLeadDays]
  );

  const pendingBridgeCandidates = useMemo(
    () => expiringBridgeCandidates.filter((p) => !isPredictionInShoppingList(p, shoppingItems)),
    [expiringBridgeCandidates, shoppingItems]
  );

  const handleToggleAutoReplenish = () => {
    const next = !autoReplenishEnabled;
    playSfx('tap');
    vibrate(10);
    setAutoShoppingReplenishEnabled(next);
    setAutoReplenishEnabled(next);
    if (!next) {
      setShoppingBridgeNotice(null);
    }
  };

  const handleChangeShoppingLeadDays = (days: number) => {
    playSfx('tap');
    vibrate(10);
    setAutoShoppingLeadDays(days);
    setShoppingLeadDays(days);
  };

  const handleAddSingleToShoppingList = async (pred: ExpirationIntelligenceItemPrediction) => {
    playSfx('tap');
    vibrate(15);
    const result = await syncExpiringPredictionsToShoppingList([pred], {
      leadDays: shoppingLeadDays,
      autoOnly: false,
      userId: profile?.id,
      forceItemIds: [pred.itemId],
      emitNotification: true,
    });
    setShoppingItems(getShoppingListCustomItems());
    if (result.addedItems.length > 0) {
      playSfx('success');
      setShoppingBridgeNotice(
        `${pred.itemName} ${t('exp_bridge_single_added', 'adicionado à Lista de Compras para reposição.')}`
      );
      speak(`${pred.itemName} adicionado à sua lista de compras para reposição.`, {
        lang: resolveAutoLocale(),
        voice: 'Aoede',
      });
    }
  };

  const handleBatchPushExpiringToShoppingList = async () => {
    if (expiringBridgeCandidates.length === 0) return;
    playSfx('tap');
    vibrate([20, 30]);
    const result = await syncExpiringPredictionsToShoppingList(expiringBridgeCandidates, {
      leadDays: shoppingLeadDays,
      autoOnly: false,
      userId: profile?.id,
      emitNotification: true,
    });
    setShoppingItems(getShoppingListCustomItems());
    if (result.addedItems.length > 0) {
      playSfx('success');
      setShoppingBridgeNotice(
        `${result.addedItems.length} ${
          result.addedItems.length === 1
            ? t('exp_bridge_batch_added_one', 'item enviado para reposição na Lista de Compras.')
            : t('exp_bridge_batch_added_many', 'itens enviados para reposição na Lista de Compras.')
        }`
      );
      speak(
        `${result.addedItems.length} ${
          result.addedItems.length === 1 ? 'item adicionado' : 'itens adicionados'
        } à lista de compras para reposição.`,
        { lang: resolveAutoLocale(), voice: 'Aoede' }
      );
    }
  };

  const filteredPredictions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.itemPredictions.filter((pred) => {
      if (riskFilter !== 'all' && pred.spoilageRiskLevel !== riskFilter) return false;
      if (locationFilter !== 'todos' && pred.storageLocation !== locationFilter) return false;
      if (q) {
        const hay = `${pred.itemName} ${pred.category} ${pred.usageVelocityLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report.itemPredictions, riskFilter, locationFilter, searchQuery]);

  const criticalAndHighCount = useMemo(
    () =>
      report.itemPredictions.filter(
        (p) => p.spoilageRiskLevel === 'crítico' || p.spoilageRiskLevel === 'alto'
      ).length,
    [report.itemPredictions]
  );

  const potentialAtRiskSavings = useMemo(() => {
    return report.itemPredictions
      .filter((p) => p.predictedDaysUntilSpoil <= 5)
      .reduce((sum, p) => {
        const impact = estimateItemWasteImpact({
          name: p.itemName,
          category: p.category,
          quantity: p.quantity,
        });
        return sum + impact.lossReais;
      }, 0);
  }, [report.itemPredictions]);

  const horizonBuckets = useMemo(() => {
    const preds = report.itemPredictions;
    return [
      {
        key: 'crítico' as const,
        label: t('horizon_0_2d', '0–2 dias'),
        count: preds.filter((p) => p.predictedDaysUntilSpoil <= 2).length,
        color: '#e11d48',
      },
      {
        key: 'alto' as const,
        label: t('horizon_3_5d', '3–5 dias'),
        count: preds.filter((p) => p.predictedDaysUntilSpoil >= 3 && p.predictedDaysUntilSpoil <= 5).length,
        color: '#d97706',
      },
      {
        key: 'moderado' as const,
        label: t('horizon_6_10d', '6–10 dias'),
        count: preds.filter((p) => p.predictedDaysUntilSpoil >= 6 && p.predictedDaysUntilSpoil <= 10).length,
        color: '#ea580c',
      },
      {
        key: 'baixo' as const,
        label: t('horizon_11d_plus', '11+ dias'),
        count: preds.filter((p) => p.predictedDaysUntilSpoil > 10).length,
        color: '#059669',
      },
    ];
  }, [report.itemPredictions, t]);

  const handleCookProactiveRecipe = (recipe: ExpirationIntelligenceProactiveRecipe) => {
    playSfx('tap');
    vibrate(15);
    if (onCookRecipe) {
      onCookRecipe({
        id: recipe.id,
        name: recipe.title,
        title: recipe.title,
        description: recipe.description,
        prepTime: recipe.prepTime,
        difficulty: recipe.difficulty,
        calories: recipe.calories,
        protein: recipe.protein,
        carbs: recipe.carbs,
        fat: recipe.fat,
        ingredients: recipe.ingredients,
        instructions: recipe.instructions,
        nutrition: {
          calories: recipe.calories,
          protein: recipe.protein,
          carbs: recipe.carbs,
          fat: recipe.fat,
          fiber: 0,
        },
        imageUrl: '',
      });
    }
  };

  const handleConsumeProactiveRecipe = (recipe: ExpirationIntelligenceProactiveRecipe) => {
    playSfx('success');
    vibrate([20, 40]);
    if (onConsumeRecipeIngredients) {
      onConsumeRecipeIngredients(recipe);
    }
    setConsumedRecipeId(recipe.id);
    speak(`Ingredientes de ${recipe.title} marcados como consumidos!`, {
      lang: resolveAutoLocale(),
      voice: 'Aoede',
    });
    setTimeout(() => {
      setConsumedRecipeId((prev) => (prev === recipe.id ? null : prev));
    }, 3000);
  };

  const handleConsumeSinglePredictionItem = (pred: ExpirationIntelligenceItemPrediction) => {
    const matched = items.find((i) => i.id === pred.itemId);
    if (!matched || !onMarkItemConsumed) return;
    playSfx('success');
    vibrate(20);
    onMarkItemConsumed(matched);
    setConsumedItemNotice(pred.itemName);
    setTimeout(() => setConsumedItemNotice(null), 2800);
  };

  const formatShortDate = (dateStr: string) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString(resolveAutoLocale(), { day: '2-digit', month: '2-digit' });
  };

  if (items.length === 0) {
    return (
      <section
        id="expiration-intelligence-empty"
        data-testid="expiration-intelligence-empty"
        className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-4"
      >
        <Clock className="w-10 h-10 text-zinc-400 mx-auto" />
        <div className="space-y-1 max-w-md mx-auto">
          <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            {t('exp_intel_empty_title', 'Nenhum ingrediente monitorado ainda')}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t(
              'exp_intel_empty_desc',
              'Adicione alimentos à sua despensa para prever quando vão estragar pelo seu ritmo de uso e receber receitas proativas antes do vencimento.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {onOpenScanTab && (
            <button
              type="button"
              onClick={onOpenScanTab}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              {t('scan_barcode_cta', 'Escanear Código')}
            </button>
          )}
          {onOpenManualTab && (
            <button
              type="button"
              onClick={onOpenManualTab}
              className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              {t('manual_entry_cta', 'Entrada Manual')}
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <div
      id="expiration-intelligence-view"
      data-testid="expiration-intelligence-view"
      className="space-y-6"
    >
      {/* Top Overview Panel */}
      <section className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 tracking-tight">
              {t('exp_intel_title', 'Inteligência de Validade')}
            </h2>
            <p
              data-testid="exp-intel-usage-insight"
              className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed"
            >
              {report.usageSummaryInsight}
            </p>
          </div>

          <button
            type="button"
            data-testid="exp-intel-refresh-ai-btn"
            onClick={() => void handleRunAiPrediction()}
            disabled={isAnalyzingAi}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 self-start lg:self-center"
          >
            {isAnalyzingAi ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>
              {isAnalyzingAi
                ? t('analyzing_usage_patterns', 'Analisando padrões...')
                : t('refresh_exp_intel_ai', 'Atualizar Previsão com IA')}
            </span>
          </button>
        </div>

        {/* 4-column KPI strip with tabular numerals */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/70 dark:border-zinc-800">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
              {t('exp_intel_kpi_tracked', 'Itens Monitorados')}
            </span>
            <span
              data-testid="exp-intel-kpi-total"
              className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums mt-0.5 block"
            >
              {report.itemPredictions.length}
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/70 dark:border-zinc-800">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
              {t('exp_intel_kpi_at_risk', 'Risco Alto / Crítico')}
            </span>
            <span
              data-testid="exp-intel-kpi-risk"
              className={`text-xl font-bold tabular-nums mt-0.5 block ${
                criticalAndHighCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {criticalAndHighCount}
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/70 dark:border-zinc-800">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
              {t('exp_intel_kpi_savings', 'Economia Resgatável (5d)')}
            </span>
            <span
              data-testid="exp-intel-kpi-savings"
              className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5 block"
            >
              {`${t('currency_brl', 'R$')} ${potentialAtRiskSavings.toFixed(2)}`}
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/70 dark:border-zinc-800">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
              {t('exp_intel_kpi_recipes', 'Receitas Proativas')}
            </span>
            <span
              data-testid="exp-intel-kpi-recipes"
              className="text-xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums mt-0.5 block"
            >
              {report.proactiveRecipes.length}
            </span>
          </div>
        </div>

        {/* Shopping List Auto-Replenishment Bridge */}
        <div
          data-testid="exp-intel-shopping-bridge-bar"
          className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <ShoppingCart className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {t('exp_bridge_heading', 'Reposição Automática na Lista de Compras')}
              </span>
              <span
                aria-hidden="true"
                className="text-xs text-zinc-400 dark:text-zinc-500"
              >
                ·
              </span>
              <span
                data-testid="exp-intel-shopping-bridge-summary"
                className="text-xs text-zinc-600 dark:text-zinc-400 tabular-nums"
              >
                {`${expiringBridgeCandidates.length} ${t('exp_bridge_items_window_prefix', 'em risco até')} ${shoppingLeadDays}${t('days_short_suffix', 'd')} · ${expiringBridgeCandidates.length - pendingBridgeCandidates.length} ${t('exp_bridge_synced_count_suffix', 'na lista')}`}
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t(
                'exp_bridge_desc',
                'Itens previstos para vencer dentro do limite selecionado entram automaticamente na Lista de Compras para reposição.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl">
              {[2, 3, 5].map((daysOpt) => (
                <button
                  key={daysOpt}
                  type="button"
                  data-testid={`exp-intel-shopping-lead-${daysOpt}`}
                  onClick={() => handleChangeShoppingLeadDays(daysOpt)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    shoppingLeadDays === daysOpt
                      ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {`${daysOpt}${t('days_short_suffix', 'd')}`}
                </button>
              ))}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={autoReplenishEnabled}
              data-testid="exp-intel-auto-shopping-toggle"
              onClick={handleToggleAutoReplenish}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                autoReplenishEnabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-zinc-100 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {autoReplenishEnabled
                  ? t('exp_bridge_auto_on', 'Auto-reposição Ativa')
                  : t('exp_bridge_auto_off', 'Auto-reposição Pausada')}
              </span>
            </button>

            <button
              type="button"
              data-testid="exp-intel-batch-shopping-btn"
              onClick={() => void handleBatchPushExpiringToShoppingList()}
              disabled={pendingBridgeCandidates.length === 0}
              className="px-3.5 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white disabled:opacity-45 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                {pendingBridgeCandidates.length > 0
                  ? `${t('exp_bridge_push_pending', 'Enviar para Lista')} (${pendingBridgeCandidates.length})`
                  : t('exp_bridge_all_synced', 'Todos na Lista')}
              </span>
            </button>
          </div>
        </div>
      </section>

      {shoppingBridgeNotice && (
        <div
          data-testid="exp-intel-shopping-bridge-notice"
          className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <ShoppingCart className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{shoppingBridgeNotice}</span>
        </div>
      )}

      {consumedItemNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>
            {consumedItemNotice} {t('marked_consumed_success', 'marcado como consumido antes de estragar!')}
          </span>
        </div>
      )}

      {/* Horizon Chart + Usage Spoilage List */}
      <section className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t('spoilage_horizon_heading', 'Previsão de Deterioração por Padrão de Uso')}</span>
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {t(
                'spoilage_horizon_sub',
                'Cruzamento entre prazo da embalagem, histórico de refeições e velocidade de consumo na sua cozinha.'
              )}
            </p>
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-testid="exp-intel-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('search_ingredient_placeholder', 'Filtrar ingrediente ou categoria...')}
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Spoilage Window Bar Chart */}
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={horizonBuckets}
              margin={{ top: 8, right: 12, left: -24, bottom: 4 }}
              onClick={(state: any) => {
                const clicked = state?.activePayload?.[0]?.payload?.key;
                if (clicked) {
                  playSfx('tap');
                  setRiskFilter((prev) => (prev === clicked ? 'all' : clicked));
                }
              }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" strokeOpacity={0.2} />
              <XAxis dataKey="label" stroke="#71717a" fontSize={11} tickLine={false} />
              <YAxis stroke="#71717a" fontSize={11} allowDecimals={false} tickLine={false} />
              <RechartsTooltip
                formatter={(value: any) => [`${value} ${Number(value) === 1 ? 'item' : 'itens'}`, t('predicted_items_label', 'Previstos')]}
              />
              <Bar dataKey="count" radius={[6, 6, 0, 0]} cursor="pointer">
                {horizonBuckets.map((entry) => (
                  <Cell
                    key={entry.key}
                    fill={entry.color}
                    fillOpacity={riskFilter === 'all' || riskFilter === entry.key ? 0.9 : 0.3}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Interactive Filter Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl overflow-x-auto">
            {([
              { key: 'all', label: t('filter_all', 'Todos') },
              { key: 'crítico', label: t('filter_critical', 'Crítico') },
              { key: 'alto', label: t('filter_high', 'Alto') },
              { key: 'moderado', label: t('filter_moderate', 'Moderado') },
              { key: 'baixo', label: t('filter_low', 'Estável') },
            ] as const).map((opt) => (
              <button
                key={opt.key}
                type="button"
                data-testid={`exp-intel-risk-filter-${opt.key}`}
                onClick={() => {
                  playSfx('tap');
                  setRiskFilter(opt.key);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                  riskFilter === opt.key
                    ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl overflow-x-auto">
            {([
              { key: 'todos', label: t('loc_all', 'Todos Locais') },
              { key: 'geladeira', label: t('loc_fridge', 'Geladeira') },
              { key: 'despensa', label: t('loc_pantry', 'Despensa') },
              { key: 'freezer', label: t('loc_freezer', 'Freezer') },
            ] as const).map((loc) => (
              <button
                key={loc.key}
                type="button"
                data-testid={`exp-intel-loc-filter-${loc.key}`}
                onClick={() => {
                  playSfx('tap');
                  setLocationFilter(loc.key);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                  locationFilter === loc.key
                    ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {loc.label}
              </button>
            ))}
          </div>
        </div>

        {/* Predictions List */}
        {filteredPredictions.length === 0 ? (
          <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl">
            {t('no_matching_predictions', 'Nenhum alimento corresponde aos filtros selecionados.')}
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {filteredPredictions.map((pred, idx) => {
              const riskMeta = RISK_META[pred.spoilageRiskLevel];
              const pantrySourceItem = items.find((i) => i.id === pred.itemId);
              const inShoppingList = isPredictionInShoppingList(pred, shoppingItems);

              return (
                <div
                  key={pred.itemId}
                  data-testid={`exp-intel-item-row-${idx}`}
                  className="py-3.5 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                        {pred.itemName}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${riskMeta.textClass}`}
                      >
                        {pred.spoilageRiskLevel === 'crítico' || pred.spoilageRiskLevel === 'alto' ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>{t(riskMeta.labelKey, riskMeta.defaultLabel)}</span>
                        <span className="tabular-nums">({pred.spoilageRiskScore}/100)</span>
                      </span>
                      {inShoppingList && (
                        <span
                          data-testid={`exp-intel-in-shopping-${idx}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t('in_shopping_list_label', 'Na Lista de Compras')}</span>
                        </span>
                      )}
                    </div>

                    {/* Clean unboxed metadata */}
                    <div className="flex items-center gap-2 flex-wrap text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      <span>{pred.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{pred.quantity}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{pred.storageLocation}</span>
                      <span aria-hidden="true">·</span>
                      <span>{pred.usageVelocityLabel}</span>
                    </div>

                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      {pred.predictionReason}
                    </p>
                  </div>

                  {/* Spoil Date Forecast & Actions */}
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <div className="text-left lg:text-right tabular-nums space-y-0.5 min-w-[140px]">
                      <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        {t('predicted_spoil_label', 'Risco real em')}: {formatShortDate(pred.predictedSpoilDate)}{' '}
                        <span className={riskMeta.textClass}>
                          ({pred.predictedDaysUntilSpoil <= 0
                            ? t('today_or_expired', 'Hoje/Vencido')
                            : `${pred.predictedDaysUntilSpoil}d`})
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {t('label_expiry', 'Rótulo')}: {formatShortDate(pred.listedExpirationDate)} · {pred.actionWindowLabel}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {!inShoppingList && (
                        <button
                          type="button"
                          data-testid={`exp-intel-add-shopping-${idx}`}
                          onClick={() => void handleAddSingleToShoppingList(pred)}
                          className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          <span>{t('add_to_shopping_list_btn', 'Adicionar à Lista')}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid={`exp-intel-focus-recipe-${idx}`}
                        onClick={() => void handleRunAiPrediction(pred.itemName)}
                        disabled={isAnalyzingAi}
                        className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <ChefHat className="w-3.5 h-3.5" />
                        <span>{t('proactive_recipe_btn', 'Receita Proativa')}</span>
                      </button>

                      {pantrySourceItem && onOpenStorageTips && (
                        <button
                          type="button"
                          onClick={() => onOpenStorageTips(pantrySourceItem)}
                          title={t('storage_tips_tooltip', 'Ver dicas de conservação por temperatura')}
                          className="p-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition cursor-pointer"
                        >
                          <Thermometer className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {pantrySourceItem && onMarkItemConsumed && (
                        <button
                          type="button"
                          data-testid={`exp-intel-consume-item-${idx}`}
                          onClick={() => handleConsumeSinglePredictionItem(pred)}
                          title={t('mark_consumed_tooltip', 'Marcar como consumido antes de estragar')}
                          className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 transition cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Proactive Recipes Section */}
      <section
        id="exp-intel-proactive-recipes"
        data-testid="exp-intel-proactive-recipes"
        className="space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Utensils className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>
                {focusIngredient
                  ? `${t('proactive_recipes_for', 'Receitas Proativas com')} ${focusIngredient}`
                  : t('proactive_recipes_title', 'Receitas Proativas Antes do Vencimento')}
              </span>
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {t(
                'proactive_recipes_sub',
                'Pratos desenhados especificamente para utilizar seus ingredientes de maior risco antes da deterioração prevista.'
              )}
            </p>
          </div>

          {focusIngredient && (
            <button
              type="button"
              onClick={() => void handleRunAiPrediction(undefined)}
              className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 transition cursor-pointer self-start sm:self-center whitespace-nowrap"
            >
              {t('clear_focus_ingredient', 'Mostrar todos os itens urgentes')}
            </button>
          )}
        </div>

        {isAnalyzingAi ? (
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-8 text-center space-y-2">
            <RefreshCw className="w-6 h-6 text-emerald-600 animate-spin mx-auto" />
            <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              {t('generating_proactive_recipes_msg', 'Elaborando receitas com os ingredientes prestes a estragar...')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {report.proactiveRecipes.map((recipe, rIdx) => (
              <article
                key={recipe.id}
                data-testid={`exp-intel-recipe-card-${rIdx}`}
                className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      <span className="font-semibold text-amber-700 dark:text-amber-400">
                        {recipe.urgencyWindow}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{recipe.prepTime}</span>
                      <span aria-hidden="true">·</span>
                      <span>{recipe.difficulty}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {`${t('saves_prefix', 'Economia')}: ${t('currency_brl', 'R$')} ${Number(recipe.estimatedSavingsReais || 0).toFixed(2)}`}
                      </span>
                    </div>

                    <h4 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                      {recipe.title}
                    </h4>
                  </div>

                  <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {recipe.description}
                  </p>

                  {/* Target Spoiling Ingredients */}
                  {recipe.targetSpoilingIngredients.length > 0 && (
                    <div className="pt-1 text-xs">
                      <span className="font-semibold text-rose-700 dark:text-rose-400">
                        {t('target_ingredients_label', 'Ingredientes resgatados')}:{' '}
                      </span>
                      <span className="text-zinc-800 dark:text-zinc-200 font-medium">
                        {recipe.targetSpoilingIngredients.join(' · ')}
                      </span>
                    </div>
                  )}

                  {/* Tabular Macros Row */}
                  <div className="grid grid-cols-4 gap-2 py-2.5 border-y border-zinc-100 dark:border-zinc-800 text-center text-xs tabular-nums">
                    <div>
                      <span className="text-[11px] text-zinc-500 block">{t('calories_short', 'Calorias')}</span>
                      <span className="font-bold text-zinc-900 dark:text-zinc-100">{`${recipe.calories} kcal`}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-zinc-500 block">{t('protein_short', 'Proteína')}</span>
                      <span className="font-bold text-zinc-900 dark:text-zinc-100">{`${recipe.protein}g`}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-zinc-500 block">{t('carbs_short', 'Carbos')}</span>
                      <span className="font-bold text-zinc-900 dark:text-zinc-100">{`${recipe.carbs}g`}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-zinc-500 block">{t('fat_short', 'Gordura')}</span>
                      <span className="font-bold text-zinc-900 dark:text-zinc-100">{`${recipe.fat}g`}</span>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs">
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200 block">
                      {t('ingredients_label', 'Ingredientes')}:
                    </span>
                    <ul className="space-y-1 text-zinc-600 dark:text-zinc-400 list-disc list-inside">
                      {recipe.ingredients.map((ing, i) => (
                        <li key={i}>{ing}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1 text-xs">
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200 block">
                      {t('instructions_label', 'Modo de preparo')}:
                    </span>
                    <ol className="space-y-1 text-zinc-600 dark:text-zinc-400 list-decimal list-inside">
                      {recipe.instructions.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>

                  {recipe.chefTip && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 italic pt-1">
                      {recipe.chefTip}
                    </p>
                  )}
                </div>

                {/* Recipe Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    data-testid={`exp-intel-cook-btn-${rIdx}`}
                    onClick={() => handleCookProactiveRecipe(recipe)}
                    className="flex-1 py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  >
                    <ChefHat className="w-3.5 h-3.5" />
                    <span>{t('open_kitchen_mode', 'Cozinhar Agora')}</span>
                  </button>

                  {onConsumeRecipeIngredients && (
                    <button
                      type="button"
                      data-testid={`exp-intel-consume-recipe-btn-${rIdx}`}
                      onClick={() => handleConsumeProactiveRecipe(recipe)}
                      className="py-2 px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                    >
                      <Package className="w-3.5 h-3.5" />
                      <span>
                        {consumedRecipeId === recipe.id
                          ? t('ingredients_consumed_done', 'Baixa Efetuada!')
                          : t('consume_recipe_ingredients', 'Consumir Ingredientes')}
                      </span>
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default ExpirationIntelligenceView;
