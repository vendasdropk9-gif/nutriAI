import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import {
  BarChart3,
  TrendingDown,
  AlertTriangle,
  RefreshCw,
  Trash2,
  Scale,
  DollarSign,
  Calendar,
  CheckCircle2,
  Package,
  Bell,
  Clock,
  Plus,
  Edit3,
  Send,
  Power,
  Sparkles,
  Award,
  Volume2,
  Copy,
  Check,
  Share2,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import { collection, getDocs, db, auth } from '../lib/firebase';
import { UserProfile, NextWeekWastePredictionItem, TopWastedCategoryItem, WasteAiCategoryReport } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import { requestNotificationPermission } from '../lib/pushScheduler';
import { speak } from '../lib/speech';
import { generateWasteAiCategoryReport } from '../lib/gemini';
import { WastePredictionWidget } from './WastePredictionWidget';
import { WasteCategoryReportDashboard } from './WasteCategoryReportDashboard';
import {
  PantrySpoilageInputItem,
  PantryWasteRecord,
  WasteAlertFrequency,
  WasteAlertReminder,
  WasteAlertSuggestion,
  getPantryWasteHistory,
  recordPantryWasteEvent,
  clearPantryWasteHistory,
  checkPantrySpoilage,
  buildWasteAnalysisData,
  computeTopWastedCategories,
  getWasteAlertReminders,
  loadWasteAlertRemindersFromCloud,
  upsertWasteAlertReminder,
  deleteWasteAlertReminder,
  buildSuggestedWasteAlertTemplates,
  triggerWasteAlertReminderNotification,
} from '../hooks/usePantrySpoilageChecker';

interface WasteAnalysisViewProps {
  items?: PantrySpoilageInputItem[];
  profile?: UserProfile | null;
  onItemsUpdated?: () => void;
  onCookRecipe?: (recipeName: string) => void;
  onNavigateToCategoryStorage?: (category: string) => void;
  initialTab?: WasteViewTab;
}

type WasteViewTab = 'overview' | 'categories' | 'alerts';
type TimeRangeOption = 7 | 30 | 90;
type IngredientMetricOption = 'wastedCount' | 'estimatedLossReais' | 'estimatedLossKg';

const BAR_COLORS = [
  '#e11d48',
  '#f43f5e',
  '#f59e0b',
  '#fb923c',
  '#10b981',
  '#14b8a6',
  '#64748b',
  '#94a3b8',
];

export const WasteAnalysisView: React.FC<WasteAnalysisViewProps> = ({
  items,
  profile,
  onItemsUpdated,
  onCookRecipe,
  onNavigateToCategoryStorage,
  initialTab,
}) => {
  const [activeViewTab, setActiveViewTab] = useState<WasteViewTab>(initialTab || 'overview');
  const [rangeDays, setRangeDays] = useState<TimeRangeOption>(30);
  const [barMetric, setBarMetric] = useState<IngredientMetricOption>('wastedCount');
  const [wasteRecords, setWasteRecords] = useState<PantryWasteRecord[]>(() => getPantryWasteHistory());
  const [trackerItems, setTrackerItems] = useState<PantrySpoilageInputItem[]>(items || []);
  const [wasteReminders, setWasteReminders] = useState<WasteAlertReminder[]>(() =>
    getWasteAlertReminders()
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  // Personalized Waste Alert Form State
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [alertIngredient, setAlertIngredient] = useState('');
  const [alertCategory, setAlertCategory] = useState('Vegetais & Frutas');
  const [alertLeadDays, setAlertLeadDays] = useState<number>(2);
  const [alertTime, setAlertTime] = useState('09:00');
  const [alertFrequency, setAlertFrequency] = useState<WasteAlertFrequency>('daily');
  const [alertPushEnabled, setAlertPushEnabled] = useState(true);
  const [alertMessage, setAlertMessage] = useState('');
  const [alertSourceReason, setAlertSourceReason] = useState<'most_wasted' | 'recent_spoilage' | 'manual'>('manual');
  const [alertWastedCountRef, setAlertWastedCountRef] = useState<number>(0);
  const [alertLossReaisRef, setAlertLossReaisRef] = useState<number>(0);
  const [isSavingReminder, setIsSavingReminder] = useState(false);

  const loadCombinedItems = useCallback(async () => {
    const baseItems: PantrySpoilageInputItem[] = Array.isArray(items) ? [...items] : [];

    try {
      const localPantryRaw = localStorage.getItem('nutri_pantry_items');
      if (localPantryRaw) {
        const parsed = JSON.parse(localPantryRaw);
        if (Array.isArray(parsed)) {
          const seen = new Set(baseItems.map((i) => i.id));
          parsed.forEach((p: PantrySpoilageInputItem) => {
            if (p && (!p.id || !seen.has(p.id))) {
              baseItems.push(p);
              if (p.id) seen.add(p.id);
            }
          });
        }
      }
    } catch {
      // Ignore localStorage parse failures
    }

    const userId = auth?.currentUser?.uid || profile?.id;
    if (auth?.currentUser && userId) {
      try {
        const snapshot = await getDocs(collection(db, `users/${userId}/pantryItems`));
        if (!snapshot.empty) {
          const seen = new Set(baseItems.map((i) => i.id));
          snapshot.docs.forEach((docSnap) => {
            if (!seen.has(docSnap.id)) {
              baseItems.push({
                id: docSnap.id,
                ...(docSnap.data() as Omit<PantrySpoilageInputItem, 'id'>),
              });
              seen.add(docSnap.id);
            }
          });
        }
      } catch {
        // Ignore Firestore offline/permission fallback
      }
    }

    setTrackerItems(baseItems);
  }, [items, profile?.id]);

  const syncFromStorageAndItems = useCallback(() => {
    setWasteRecords(getPantryWasteHistory());
    setWasteReminders(getWasteAlertReminders());
    void loadCombinedItems();
  }, [loadCombinedItems]);

  useEffect(() => {
    syncFromStorageAndItems();
    void loadWasteAlertRemindersFromCloud(profile?.id).then((loaded) => {
      setWasteReminders(loaded);
    });

    const handleWasteUpdated = () => {
      setWasteRecords(getPantryWasteHistory());
    };
    const handlePantryUpdated = () => {
      syncFromStorageAndItems();
    };
    const handleAlertsUpdated = () => {
      setWasteReminders(getWasteAlertReminders());
    };

    window.addEventListener('pantry:waste-updated', handleWasteUpdated);
    window.addEventListener('pantry:updated', handlePantryUpdated);
    window.addEventListener('pantry:waste-alerts-updated', handleAlertsUpdated);

    return () => {
      window.removeEventListener('pantry:waste-updated', handleWasteUpdated);
      window.removeEventListener('pantry:updated', handlePantryUpdated);
      window.removeEventListener('pantry:waste-alerts-updated', handleAlertsUpdated);
    };
  }, [syncFromStorageAndItems, profile?.id]);

  const showNotice = (msg: string) => {
    setFeedbackNotice(msg);
    setTimeout(() => setFeedbackNotice(null), 3400);
  };

  const handleRefreshSpoilageTracker = async () => {
    setIsRefreshing(true);
    playSfx('tap');
    vibrate(15);

    try {
      await checkPantrySpoilage(profile || null, {
        force: true,
        items: trackerItems.length > 0 ? trackerItems : undefined,
      });
      setWasteRecords(getPantryWasteHistory());
      await loadCombinedItems();
      showNotice('Rastreador de validades sincronizado com sucesso.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleLogSpoiledItem = (item: PantrySpoilageInputItem) => {
    playSfx('pop');
    vibrate(15);
    recordPantryWasteEvent(item, 'discarded');
    setWasteRecords(getPantryWasteHistory());
    showNotice(`Descarte de "${item.name}" registrado na análise de desperdício.`);
    onItemsUpdated?.();
  };

  const handleClearHistory = () => {
    playSfx('tap');
    vibrate(10);
    clearPantryWasteHistory();
    setWasteRecords([]);
    showNotice('Histórico local de desperdício limpo.');
  };

  const resetAlertForm = () => {
    setEditingReminderId(null);
    setAlertIngredient('');
    setAlertCategory('Vegetais & Frutas');
    setAlertLeadDays(2);
    setAlertTime('09:00');
    setAlertFrequency('daily');
    setAlertPushEnabled(true);
    setAlertMessage('');
    setAlertSourceReason('manual');
    setAlertWastedCountRef(0);
    setAlertLossReaisRef(0);
  };

  const handleApplySuggestionToForm = (suggestion: WasteAlertSuggestion) => {
    playSfx('tap');
    vibrate(10);
    setEditingReminderId(null);
    setAlertIngredient(suggestion.ingredientName);
    setAlertCategory(suggestion.category);
    setAlertLeadDays(suggestion.recommendedLeadDays);
    setAlertTime(suggestion.recommendedTime);
    setAlertFrequency(suggestion.recommendedFrequency);
    setAlertPushEnabled(true);
    setAlertMessage(suggestion.suggestedMessage);
    setAlertSourceReason(suggestion.sourceReason);
    setAlertWastedCountRef(suggestion.wastedCount);
    setAlertLossReaisRef(suggestion.estimatedLossReais);
    showNotice(`Sugestão de "${suggestion.ingredientName}" carregada no formulário.`);
  };

  const handleQuickEnableSuggestion = async (suggestion: WasteAlertSuggestion) => {
    playSfx('success');
    vibrate([20, 40]);
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await requestNotificationPermission();
      } catch {
        // Continue saving reminder even if user dismisses browser prompt
      }
    }

    const nowIso = new Date().toISOString();
    const existingMatch = wasteReminders.find(
      (r) => r.ingredientName.trim().toLowerCase() === suggestion.ingredientName.trim().toLowerCase()
    );

    const reminder: WasteAlertReminder = {
      id: existingMatch?.id || `waste-alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ingredientName: suggestion.ingredientName,
      category: suggestion.category,
      wastedCountRef: suggestion.wastedCount,
      estimatedLossReaisRef: suggestion.estimatedLossReais,
      leadDaysBeforeExpiry: suggestion.recommendedLeadDays,
      reminderTime: suggestion.recommendedTime,
      frequency: suggestion.recommendedFrequency,
      pushEnabled: true,
      enabled: true,
      customMessage: suggestion.suggestedMessage,
      sourceReason: suggestion.sourceReason,
      createdAt: existingMatch?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const next = await upsertWasteAlertReminder(reminder, profile?.id);
    setWasteReminders(next);
    showNotice(`Alerta anti-desperdício ativado para "${suggestion.ingredientName}".`);
  };

  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alertIngredient.trim()) return;

    setIsSavingReminder(true);
    playSfx('success');
    vibrate(20);

    try {
      if (alertPushEnabled && typeof Notification !== 'undefined' && Notification.permission === 'default') {
        try {
          await requestNotificationPermission();
        } catch {
          // Ignore permission cancellation
        }
      }

      const nowIso = new Date().toISOString();
      const existing = editingReminderId
        ? wasteReminders.find((r) => r.id === editingReminderId)
        : undefined;

      const reminder: WasteAlertReminder = {
        id:
          editingReminderId ||
          `waste-alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ingredientName: alertIngredient.trim(),
        category: alertCategory || 'Outros',
        wastedCountRef: alertWastedCountRef,
        estimatedLossReaisRef: alertLossReaisRef,
        leadDaysBeforeExpiry: alertLeadDays,
        reminderTime: alertTime || '09:00',
        frequency: alertFrequency,
        pushEnabled: alertPushEnabled,
        enabled: existing ? existing.enabled : true,
        customMessage:
          alertMessage.trim() ||
          `Conferir "${alertIngredient.trim()}" ${alertLeadDays} dia(s) antes do vencimento para evitar desperdício.`,
        sourceReason: alertSourceReason,
        lastTriggeredDate: existing?.lastTriggeredDate,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const next = await upsertWasteAlertReminder(reminder, profile?.id);
      setWasteReminders(next);
      showNotice(
        editingReminderId
          ? `Lembrete de "${reminder.ingredientName}" atualizado.`
          : `Lembrete personalizado criado para "${reminder.ingredientName}".`
      );
      resetAlertForm();
    } finally {
      setIsSavingReminder(false);
    }
  };

  const handleEditReminder = (rem: WasteAlertReminder) => {
    playSfx('tap');
    setEditingReminderId(rem.id);
    setAlertIngredient(rem.ingredientName);
    setAlertCategory(rem.category);
    setAlertLeadDays(rem.leadDaysBeforeExpiry);
    setAlertTime(rem.reminderTime);
    setAlertFrequency(rem.frequency);
    setAlertPushEnabled(rem.pushEnabled);
    setAlertMessage(rem.customMessage);
    setAlertSourceReason(rem.sourceReason);
    setAlertWastedCountRef(rem.wastedCountRef || 0);
    setAlertLossReaisRef(rem.estimatedLossReaisRef || 0);
  };

  const handleToggleReminderEnabled = async (rem: WasteAlertReminder) => {
    playSfx('tap');
    vibrate(10);
    const next = await upsertWasteAlertReminder(
      { ...rem, enabled: !rem.enabled },
      profile?.id
    );
    setWasteReminders(next);
    showNotice(
      !rem.enabled
        ? `Alerta de "${rem.ingredientName}" reativado.`
        : `Alerta de "${rem.ingredientName}" pausado.`
    );
  };

  const handleDeleteReminder = async (rem: WasteAlertReminder) => {
    playSfx('pop');
    vibrate(12);
    const next = await deleteWasteAlertReminder(rem.id, profile?.id);
    setWasteReminders(next);
    if (editingReminderId === rem.id) {
      resetAlertForm();
    }
    showNotice(`Lembrete de "${rem.ingredientName}" removido.`);
  };

  const handleTestReminder = async (rem: WasteAlertReminder) => {
    playSfx('tap');
    await triggerWasteAlertReminderNotification(rem);
    showNotice(`Notificação de teste disparada para "${rem.ingredientName}".`);
  };

  const handleCreateAlertFromPrediction = (pred: NextWeekWastePredictionItem) => {
    playSfx('tap');
    vibrate(12);
    setEditingReminderId(null);
    setAlertIngredient(pred.ingredientName);
    setAlertCategory(pred.category || 'Outros');
    setAlertLeadDays(pred.riskLevel === 'crítico' ? 1 : 2);
    setAlertTime('09:00');
    setAlertFrequency(pred.riskLevel === 'crítico' ? 'daily' : 'weekdays');
    setAlertPushEnabled(true);
    setAlertMessage(pred.preventiveAction || pred.rationale);
    setAlertSourceReason('recent_spoilage');
    setAlertWastedCountRef(0);
    setAlertLossReaisRef(pred.predictedLossReais || 0);
    setActiveViewTab('alerts');
    showNotice(`Previsão de "${pred.ingredientName}" carregada em Alertas de Desperdício.`);
  };

  const dataset = useMemo(
    () => buildWasteAnalysisData(wasteRecords, trackerItems, rangeDays),
    [wasteRecords, trackerItems, rangeDays]
  );

  const historyAlertSuggestions = useMemo(
    () => buildSuggestedWasteAlertTemplates(dataset),
    [dataset]
  );

  const activeAlertsCount = useMemo(
    () => wasteReminders.filter((r) => r.enabled).length,
    [wasteReminders]
  );

  const metricLabel =
    barMetric === 'wastedCount'
      ? 'Ocorrências'
      : barMetric === 'estimatedLossReais'
      ? 'Perda (R$)'
      : 'Peso (kg)';

  return (
    <div id="waste-analysis-view" className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                  Análise de Desperdício
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Visualização temporal do rastreador de validade e ranking dos ingredientes mais desperdiçados
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Internal View Tabs: Visão Geral vs Top 5 Categorias (IA) vs Alertas de Desperdício */}
            <div className="inline-flex items-center bg-zinc-100 dark:bg-zinc-800 rounded-xl p-1 border border-zinc-200 dark:border-zinc-700">
              <button
                type="button"
                data-testid="waste-tab-overview"
                onClick={() => {
                  playSfx('tap');
                  setActiveViewTab('overview');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                  activeViewTab === 'overview'
                    ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Visão Geral</span>
              </button>
              <button
                type="button"
                id="waste-tab-categories-btn"
                data-testid="waste-tab-categories"
                onClick={() => {
                  playSfx('tap');
                  setActiveViewTab('categories');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                  activeViewTab === 'categories'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Top 5 Categorias (IA)</span>
              </button>
              <button
                type="button"
                data-testid="waste-tab-alerts"
                onClick={() => {
                  playSfx('tap');
                  setActiveViewTab('alerts');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 tabular-nums ${
                  activeViewTab === 'alerts'
                    ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Bell className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  Alertas de Desperdício
                  {activeAlertsCount > 0 ? ` (${activeAlertsCount})` : ''}
                </span>
              </button>
            </div>

            {activeViewTab === 'overview' && (
              <>
                {/* Timeframe Selector */}
                <div className="inline-flex items-center bg-zinc-100 dark:bg-zinc-800 rounded-xl p-1 border border-zinc-200 dark:border-zinc-700">
                  {([
                    { days: 7, label: 'Semanal (7d)' },
                    { days: 30, label: 'Mensal (30d)' },
                    { days: 90, label: 'Trimestral (90d)' },
                  ] as Array<{ days: TimeRangeOption; label: string }>).map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      data-testid={`waste-range-${opt.days}d`}
                      onClick={() => {
                        playSfx('tap');
                        setRangeDays(opt.days);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                        rangeDays === opt.days
                          ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  id="refresh-waste-tracker-btn"
                  onClick={handleRefreshSpoilageTracker}
                  disabled={isRefreshing}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white transition flex items-center gap-1.5 shadow-xs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>Sincronizar Rastreador</span>
                </button>
              </>
            )}
          </div>
        </div>

        {feedbackNotice && (
          <div className="mt-4 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            {feedbackNotice}
          </div>
        )}
      </div>

      {activeViewTab === 'overview' && (
        <>

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4">
          <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400 text-xs font-medium">
            <span>Itens Desperdiçados</span>
            <Trash2 className="w-4 h-4 text-rose-500" />
          </div>
          <p
            data-testid="waste-summary-total-items"
            className="mt-2 text-2xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums"
          >
            {dataset.summary.totalWastedItems}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
            Últimos {rangeDays} dias · {dataset.summary.activeExpiredCount} vencidos ativos
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4">
          <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400 text-xs font-medium">
            <span>Perda Estimada</span>
            <DollarSign className="w-4 h-4 text-amber-500" />
          </div>
          <p
            data-testid="waste-summary-total-reais"
            className="mt-2 text-2xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums"
          >
            R$ {dataset.summary.totalLossReais.toFixed(2).replace('.', ',')}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
            Impacto financeiro acumulado
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4">
          <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400 text-xs font-medium">
            <span>Volume Perdido</span>
            <Scale className="w-4 h-4 text-emerald-500" />
          </div>
          <p
            data-testid="waste-summary-total-kg"
            className="mt-2 text-2xl font-bold text-zinc-900 dark:text-zinc-100 tabular-nums"
          >
            {dataset.summary.totalLossKg.toFixed(2).replace('.', ',')} kg
          </p>
          <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
            {dataset.summary.activeAtRiskCount} itens em risco próximo
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4">
          <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400 text-xs font-medium">
            <span>Mais Desperdiçado</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <p
            data-testid="waste-summary-top-ingredient"
            className="mt-2 text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate"
            title={dataset.summary.mostWastedIngredient || 'Nenhum'}
          >
            {dataset.summary.mostWastedIngredient || 'Nenhum registro'}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
            {dataset.summary.mostWastedCategory
              ? `Categoria: ${dataset.summary.mostWastedCategory}`
              : 'Despensa sem perdas registradas'}
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* BAR CHART: Most Wasted Ingredients */}
        <div
          id="most-wasted-ingredients-chart-card"
          className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 flex flex-col"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Ingredientes Mais Desperdiçados
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Gráfico de barras por {metricLabel.toLowerCase()} nos últimos {rangeDays} dias
              </p>
            </div>

            <div className="inline-flex items-center bg-zinc-100 dark:bg-zinc-800 rounded-xl p-1 border border-zinc-200 dark:border-zinc-700 self-start">
              {(
                [
                  { id: 'wastedCount', label: 'Qtd' },
                  { id: 'estimatedLossReais', label: 'R$' },
                  { id: 'estimatedLossKg', label: 'kg' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`waste-metric-${opt.id}`}
                  onClick={() => {
                    playSfx('tap');
                    setBarMetric(opt.id);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    barMetric === opt.id
                      ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {dataset.mostWastedIngredients.length === 0 ? (
            <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center p-6 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-dashed border-zinc-200 dark:border-zinc-700">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mb-2" />
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                Zero desperdício no período
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-xs">
                Quando alimentos expirarem ou forem descartados no rastreador, o ranking aparecerá aqui.
              </p>
            </div>
          ) : (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={dataset.mostWastedIngredients}
                  margin={{ top: 10, right: 12, left: 0, bottom: 24 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#71717a' }}
                    axisLine={{ stroke: 'rgba(148,163,184,0.3)' }}
                    tickLine={false}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={52}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#71717a' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={barMetric !== 'wastedCount'}
                    width={42}
                  />
                  <RechartsTooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const point = payload[0].payload;
                      return (
                        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 shadow-lg text-xs">
                          <p className="font-bold text-zinc-900 dark:text-zinc-100">{point.name}</p>
                          <p className="text-zinc-500 dark:text-zinc-400 mb-1.5">{point.category}</p>
                          <div className="space-y-0.5 tabular-nums text-zinc-700 dark:text-zinc-300">
                            <p>Ocorrências: {point.wastedCount}x</p>
                            <p>Perda estimada: R$ {Number(point.estimatedLossReais).toFixed(2)}</p>
                            <p>Peso: {Number(point.estimatedLossKg).toFixed(2)} kg</p>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey={barMetric}
                    name={metricLabel}
                    radius={[8, 8, 0, 0]}
                    maxBarSize={44}
                  >
                    {dataset.mostWastedIngredients.map((entry, idx) => (
                      <Cell key={entry.name} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* TIME-SERIES CHART: Spoilage Over Time */}
        <div
          id="spoilage-over-time-chart-card"
          className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 flex flex-col"
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-amber-500" />
                <span>Evolução do Desperdício ao Longo do Tempo</span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Tendência {rangeDays === 90 ? 'semanal' : 'diária'} de perdas e validades previstas expiradas
              </p>
            </div>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={dataset.timelineSeries}
                margin={{ top: 10, right: 12, left: 0, bottom: 8 }}
              >
                <defs>
                  <linearGradient id="wasteAreaGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="predictedWasteGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#71717a' }}
                  axisLine={{ stroke: 'rgba(148,163,184,0.3)' }}
                  tickLine={false}
                  minTickGap={rangeDays === 30 ? 18 : 8}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#71717a' }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  width={34}
                />
                <RechartsTooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const point = payload[0].payload;
                    return (
                      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 shadow-lg text-xs">
                        <p className="font-bold text-zinc-900 dark:text-zinc-100 mb-1 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{point.date}</span>
                        </p>
                        <div className="space-y-0.5 tabular-nums text-zinc-700 dark:text-zinc-300">
                          <p>Itens desperdiçados: {point.wastedItems}</p>
                          <p>Por validade prevista: {point.predictedSpoiledCount}</p>
                          <p>Perda: R$ {Number(point.estimatedLossReais).toFixed(2)}</p>
                          <p>Volume: {Number(point.estimatedLossKg).toFixed(2)} kg</p>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="wastedItems"
                  name="Itens desperdiçados"
                  stroke="#e11d48"
                  strokeWidth={2}
                  fill="url(#wasteAreaGradient)"
                />
                <Area
                  type="monotone"
                  dataKey="predictedSpoiledCount"
                  name="Validade prevista vencida"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  fill="url(#predictedWasteGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Grid: Spoilage Tracker At-Risk Watchlist & Recorded Waste Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* At-Risk Items from Spoilage Tracker */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Monitoramento Atual de Risco
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Ingredientes da despensa prestes a vencer (incluindo validade estimada)
              </p>
            </div>
            <Package className="w-4 h-4 text-amber-500" />
          </div>

          {dataset.atRiskItems.length === 0 ? (
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 text-xs text-zinc-500 dark:text-zinc-400">
              Nenhum ingrediente em janela crítica de vencimento nos próximos 3 dias.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {dataset.atRiskItems.slice(0, 6).map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {item.name}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {item.category} · {item.storageLocation} ·{' '}
                      {item.daysRemaining === 0
                        ? 'Vence hoje'
                        : `Vence em ${item.daysRemaining}d`}
                      {item.isPredictedExpiration ? ' (previsto)' : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLogSpoiledItem(item)}
                    className="shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition"
                  >
                    Registrar Perda
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recorded Spoilage Events */}
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Histórico de Ocorrências
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Registros recentes capturados pelo rastreador de validade
              </p>
            </div>
            {wasteRecords.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="text-xs font-medium text-zinc-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 transition"
              >
                Limpar histórico
              </button>
            )}
          </div>

          {dataset.recentRecords.length === 0 ? (
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 text-xs text-zinc-500 dark:text-zinc-400">
              Nenhuma ocorrência registrada nos últimos {rangeDays} dias.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[280px] overflow-y-auto pr-1">
              {dataset.recentRecords.map((rec) => (
                <div key={rec.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {rec.name}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {rec.category} · {rec.storageLocation} · {rec.wastedAt} ·{' '}
                      {rec.reason === 'discarded'
                        ? 'Descartado'
                        : rec.reason === 'predicted_spoiled'
                        ? 'Validade prevista expirada'
                        : 'Vencido'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                      -R$ {Number(rec.estimatedLossReais).toFixed(2).replace('.', ',')}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {Number(rec.estimatedLossKg).toFixed(2).replace('.', ',')} kg
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Top 5 Categorias Mais Desperdiçadas Overview Card */}
      <div
        id="top-5-categories-overview-card"
        className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <span>Top 5 Categorias Mais Desperdiçadas</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                  IA de Desperdício
                </span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Categorias identificadas com base no histórico de consumo e itens da despensa
              </p>
            </div>
          </div>
          <button
            type="button"
            id="view-full-category-report-btn"
            onClick={() => {
              playSfx('tap');
              setActiveViewTab('categories');
            }}
            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition flex items-center gap-1.5 self-start sm:self-auto cursor-pointer shadow-xs"
          >
            <span>Ver Relatório Visual Completo</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {dataset.topWastedCategories.map((cat, idx) => (
            <div
              key={cat.category}
              onClick={() => {
                playSfx('tap');
                setActiveViewTab('categories');
              }}
              className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-700/60 hover:border-rose-400 dark:hover:border-rose-600 transition cursor-pointer space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="w-6 h-6 rounded-lg bg-rose-500 text-white text-[11px] font-black flex items-center justify-center">
                  #{idx + 1}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 tabular-nums">
                  {cat.percentageOfTotal}%
                </span>
              </div>
              <div>
                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                  {cat.category}
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {cat.mostWastedIngredient}
                </p>
              </div>
              <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                <div
                  className="h-full rounded-full bg-rose-500 transition-all duration-500"
                  style={{ width: `${Math.max(10, Math.min(100, cat.percentageOfTotal))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400 tabular-nums pt-0.5">
                <span>{cat.wastedCount} descartes</span>
                <span className="font-semibold text-rose-600 dark:text-rose-400">
                  R$ {cat.estimatedLossReais.toFixed(2).replace('.', ',')}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* AI Next-Week Waste Forecast based on User Purchase Patterns */}
      <WastePredictionWidget
        profile={profile}
        pantryItems={trackerItems}
        wasteRecords={wasteRecords}
        onCreateAlertFromPrediction={handleCreateAlertFromPrediction}
      />
        </>
      )}

      {/* TAB: TOP 5 CATEGORIAS (IA DE DESPERDÍCIO) */}
      {activeViewTab === 'categories' && (
        <div id="waste-categories-tab-panel" className="space-y-6">
          <WasteCategoryReportDashboard
            topCategories={dataset.topWastedCategories}
            recordsSummary={{
              totalLossReais: dataset.summary.totalLossReais,
              totalLossKg: dataset.summary.totalLossKg,
              totalItems: dataset.summary.totalWastedItems,
            }}
            profile={profile}
            onNavigateToCategoryStorage={onNavigateToCategoryStorage}
            onCookRecipe={onCookRecipe}
          />
        </div>
      )}

      {activeViewTab === 'alerts' && (
        <div id="waste-alerts-tab-panel" className="space-y-5">
          {/* Suggestions Derived from Identified Waste History */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  Sugestões com Base no Histórico de Desperdício
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Ingredientes identificados pelo app com maior recorrência de perda ou risco iminente
                </p>
              </div>
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            </div>

            {historyAlertSuggestions.length === 0 ? (
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 text-xs text-zinc-500 dark:text-zinc-400">
                Nenhuma perda recorrente foi identificada ainda no histórico. Crie um lembrete personalizado no formulário abaixo para monitorar qualquer alimento da sua cozinha.
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {historyAlertSuggestions.map((sug) => {
                  const alreadyConfigured = wasteReminders.some(
                    (r) =>
                      r.ingredientName.trim().toLowerCase() ===
                      sug.ingredientName.trim().toLowerCase()
                  );
                  return (
                    <div
                      key={sug.ingredientName}
                      data-testid={`waste-suggestion-${sug.ingredientName}`}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {sug.ingredientName}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {sug.category} · {sug.wastedCount}x no histórico · R${' '}
                          {sug.estimatedLossReais.toFixed(2).replace('.', ',')} estimados · Avisar{' '}
                          {sug.recommendedLeadDays}d antes às {sug.recommendedTime}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleApplySuggestionToForm(sug)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
                        >
                          Personalizar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleQuickEnableSuggestion(sug)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition"
                        >
                          {alreadyConfigured ? 'Atualizar Alerta' : 'Criar Alerta'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Custom Alert Reminder Form & Saved Reminders Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Form */}
            <form
              onSubmit={handleSaveReminder}
              className="lg:col-span-5 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {editingReminderId
                      ? 'Editar Lembrete de Desperdício'
                      : 'Novo Lembrete Personalizado'}
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Defina horário, frequência e antecedência de aviso
                  </p>
                </div>
                <Plus className="w-4 h-4 text-emerald-500 shrink-0" />
              </div>

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="waste-alert-ingredient-input"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                  >
                    Ingrediente ou Alimento
                  </label>
                  <input
                    id="waste-alert-ingredient-input"
                    data-testid="waste-alert-ingredient-input"
                    type="text"
                    required
                    value={alertIngredient}
                    onChange={(e) => setAlertIngredient(e.target.value)}
                    placeholder="Ex: Espinafre Fresco, Peito de Frango"
                    className="w-full px-3 py-2 rounded-xl text-sm bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="waste-alert-category-select"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      Categoria
                    </label>
                    <select
                      id="waste-alert-category-select"
                      value={alertCategory}
                      onChange={(e) => setAlertCategory(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl text-sm bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                    >
                      <option value="Vegetais & Frutas">Vegetais & Frutas</option>
                      <option value="Proteínas & Carnes">Proteínas & Carnes</option>
                      <option value="Laticínios & Ovos">Laticínios & Ovos</option>
                      <option value="Grãos & Massas">Grãos & Massas</option>
                      <option value="Bebidas">Bebidas</option>
                      <option value="Outros">Outros</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="waste-alert-lead-select"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      Antecedência
                    </label>
                    <select
                      id="waste-alert-lead-select"
                      data-testid="waste-alert-lead-select"
                      value={alertLeadDays}
                      onChange={(e) => setAlertLeadDays(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl text-sm bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none tabular-nums"
                    >
                      <option value={1}>1 dia antes</option>
                      <option value={2}>2 dias antes</option>
                      <option value={3}>3 dias antes</option>
                      <option value={5}>5 dias antes</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="waste-alert-time-input"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      Horário
                    </label>
                    <input
                      id="waste-alert-time-input"
                      data-testid="waste-alert-time-input"
                      type="time"
                      required
                      value={alertTime}
                      onChange={(e) => setAlertTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl text-sm bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none tabular-nums"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="waste-alert-frequency-select"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      Frequência
                    </label>
                    <select
                      id="waste-alert-frequency-select"
                      data-testid="waste-alert-frequency-select"
                      value={alertFrequency}
                      onChange={(e) => setAlertFrequency(e.target.value as WasteAlertFrequency)}
                      className="w-full px-3 py-2 rounded-xl text-sm bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none"
                    >
                      <option value="daily">Diário</option>
                      <option value="weekdays">Dias úteis</option>
                      <option value="weekly">Semanal</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="waste-alert-message-input"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                  >
                    Nota do Lembrete
                  </label>
                  <textarea
                    id="waste-alert-message-input"
                    data-testid="waste-alert-message-input"
                    rows={2}
                    value={alertMessage}
                    onChange={(e) => setAlertMessage(e.target.value)}
                    placeholder="Ex: Verificar itens frescos da geladeira antes de preparar o almoço."
                    className="w-full px-3 py-2 rounded-xl text-sm bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-none"
                  />
                </div>

                <label className="flex items-center justify-between gap-3 py-2 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 cursor-pointer">
                  <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Receber notificação push no dispositivo
                  </span>
                  <input
                    data-testid="waste-alert-push-checkbox"
                    type="checkbox"
                    checked={alertPushEnabled}
                    onChange={(e) => setAlertPushEnabled(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  data-testid="save-waste-alert-btn"
                  disabled={isSavingReminder || !alertIngredient.trim()}
                  className="flex-1 px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white transition"
                >
                  {editingReminderId ? 'Atualizar Lembrete' : 'Salvar Lembrete'}
                </button>
                {editingReminderId && (
                  <button
                    type="button"
                    onClick={resetAlertForm}
                    className="px-3.5 py-2.5 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>

            {/* Saved Reminders List */}
            <div className="lg:col-span-7 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    Meus Alertas Configurados
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {wasteReminders.length} {wasteReminders.length === 1 ? 'lembrete salvo' : 'lembretes salvos'} · {activeAlertsCount} ativos
                  </p>
                </div>
                <Clock className="w-4 h-4 text-zinc-400 shrink-0" />
              </div>

              {wasteReminders.length === 0 ? (
                <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center p-6 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-dashed border-zinc-200 dark:border-zinc-700">
                  <Bell className="w-7 h-7 text-zinc-400 mb-2" />
                  <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                    Nenhum alerta de desperdício configurado
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-sm">
                    Use uma sugestão gerada a partir do seu histórico de desperdício ou configure um lembrete personalizado ao lado.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {wasteReminders.map((rem) => (
                    <div
                      key={rem.id}
                      data-testid={`waste-reminder-item-${rem.id}`}
                      className="py-3.5 space-y-2"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {rem.ingredientName}
                          </p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                            {rem.reminderTime} ·{' '}
                            {rem.frequency === 'daily'
                              ? 'Diário'
                              : rem.frequency === 'weekdays'
                              ? 'Dias úteis'
                              : 'Semanal'}{' '}
                            · {rem.leadDaysBeforeExpiry}d antes ·{' '}
                            {rem.pushEnabled ? 'Push ativo' : 'Somente no app'} ·{' '}
                            {rem.enabled ? 'Ativo' : 'Pausado'}
                            {rem.wastedCountRef > 0
                              ? ` · Base: ${rem.wastedCountRef}x no histórico`
                              : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleTestReminder(rem)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition flex items-center gap-1"
                            title="Enviar notificação de teste"
                          >
                            <Send className="w-3 h-3" />
                            <span>Testar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleReminderEnabled(rem)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition flex items-center gap-1"
                          >
                            <Power className="w-3 h-3" />
                            <span>{rem.enabled ? 'Pausar' : 'Ativar'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditReminder(rem)}
                            className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
                            aria-label={`Editar ${rem.ingredientName}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteReminder(rem)}
                            className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition"
                            aria-label={`Excluir ${rem.ingredientName}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {rem.customMessage && (
                        <p className="text-xs text-zinc-600 dark:text-zinc-400">
                          {rem.customMessage}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
