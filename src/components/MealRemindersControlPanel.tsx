import React, { useState, useEffect } from 'react';
import {
  Bell,
  BellOff,
  Clock,
  CheckCircle2,
  Send,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Volume2,
} from 'lucide-react';
import {
  MealPlan,
  MealReminderSlotKey,
  MealRemindersConfigMap,
  UserProfile,
} from '../types';
import {
  MEAL_REMINDER_METADATA,
  DEFAULT_MEAL_TIMES,
  resolveMealRemindersConfig,
  resolveMealRemindersGlobalEnabled,
  saveMealRemindersConfig,
  getNotificationPermission,
  requestNotificationPermission,
  triggerUpcomingMealNotification,
  calculatePreMealTime,
} from '../lib/pushScheduler';
import { playSfx, vibrate } from '../lib/sensory';
import { useLanguage } from '../contexts/LanguageContext';

const DAY_NAME_EN: Record<string, string> = {
  'Segunda-feira': 'Monday',
  'Terça-feira': 'Tuesday',
  'Quarta-feira': 'Wednesday',
  'Quinta-feira': 'Thursday',
  'Sexta-feira': 'Friday',
  'Sábado': 'Saturday',
  'Domingo': 'Sunday',
};

const MEAL_LABEL_EN: Record<string, string> = {
  breakfast: 'Breakfast',
  morningSnack: 'Morning Snack',
  lunch: 'Lunch',
  afternoonSnack: 'Afternoon Snack',
  dinner: 'Dinner',
  supper: 'Supper',
};

const MEAL_TIP_EN: Record<string, string> = {
  breakfast: 'Start your day with energy, fiber, and great protein sources!',
  morningSnack: 'Time for fresh fruit, nuts, or plain yogurt.',
  lunch: 'Colorful plate with vegetables, complex carbs, and lean proteins.',
  afternoonSnack: 'Avoid hunger spikes before dinner with a balanced snack.',
  dinner: 'Light, comforting meal to prepare for a restful night.',
  supper: 'A calming chamomile or lemon balm tea to support overnight recovery.',
};

interface MealRemindersControlPanelProps {
  profile?: UserProfile | null;
  mealPlan?: MealPlan;
  selectedDay?: string;
  onUpdateProfile?: (
    updater: ((prev: UserProfile | null) => UserProfile | null) | UserProfile
  ) => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
}

export const MealRemindersControlPanel: React.FC<MealRemindersControlPanelProps> = ({
  profile = null,
  mealPlan,
  selectedDay = 'Segunda-feira',
  onUpdateProfile,
  isExpanded: controlledExpanded,
  onToggleExpand,
}) => {
  const { language } = useLanguage();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  const displayDay = isEn ? (DAY_NAME_EN[selectedDay] || selectedDay) : selectedDay;
  const getMealLabel = (meta: { key: string; label: string; labelEn?: string }) =>
    isEn ? (meta.labelEn || MEAL_LABEL_EN[meta.key] || meta.label) : meta.label;
  const getMealTip = (meta: { key: string; defaultTip: string; defaultTipEn?: string }) =>
    isEn ? (meta.defaultTipEn || MEAL_TIP_EN[meta.key] || meta.defaultTip) : meta.defaultTip;
  const [internalExpanded, setInternalExpanded] = useState(true);
  const expanded = controlledExpanded !== undefined ? controlledExpanded : internalExpanded;

  const [globalEnabled, setGlobalEnabled] = useState<boolean>(() =>
    resolveMealRemindersGlobalEnabled(profile)
  );
  const [config, setConfig] = useState<MealRemindersConfigMap>(() =>
    resolveMealRemindersConfig(profile)
  );
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [testingMealKey, setTestingMealKey] = useState<MealReminderSlotKey | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  useEffect(() => {
    setGlobalEnabled(resolveMealRemindersGlobalEnabled(profile));
    setConfig(resolveMealRemindersConfig(profile));
  }, [
    profile?.mealRemindersEnabled,
    profile?.mealNotificationTimes,
    profile?.mealRemindersConfig,
  ]);

  useEffect(() => {
    const handleExternalSync = () => {
      setGlobalEnabled(resolveMealRemindersGlobalEnabled(profile));
      setConfig(resolveMealRemindersConfig(profile));
    };
    window.addEventListener('nutri:meal-reminders-updated', handleExternalSync);
    return () => {
      window.removeEventListener('nutri:meal-reminders-updated', handleExternalSync);
    };
  }, [profile]);

  const showNotice = (message: string) => {
    setFeedbackNotice(message);
    setTimeout(() => setFeedbackNotice(null), 3500);
  };

  const persistChanges = async (
    nextConfig: MealRemindersConfigMap,
    nextGlobalEnabled: boolean,
    noticeText?: string
  ) => {
    setConfig(nextConfig);
    setGlobalEnabled(nextGlobalEnabled);
    await saveMealRemindersConfig(
      nextConfig,
      nextGlobalEnabled,
      profile,
      onUpdateProfile
    );
    if (noticeText) {
      showNotice(noticeText);
    }
  };

  const handleToggleMaster = async () => {
    const next = !globalEnabled;
    playSfx(next ? 'crystal' : 'pop');
    vibrate(next ? [25, 35] : 15);

    if (next && permission === 'default') {
      const perm = await requestNotificationPermission();
      setPermission(perm);
    }

    await persistChanges(
      config,
      next,
      next
        ? (isEn ? 'Meal reminders enabled and synced with notifications.' : 'Lembretes de refeições ativados e sincronizados com as notificações.')
        : (isEn ? 'Automatic meal reminders paused.' : 'Lembretes automáticos de refeições pausados.')
    );
  };

  const handleToggleMealItem = async (key: MealReminderSlotKey, label: string) => {
    const current = config[key];
    const nextEnabled = !current.enabled;
    playSfx('tap');
    vibrate(15);

    const nextConfig: MealRemindersConfigMap = {
      ...config,
      [key]: {
        ...current,
        enabled: nextEnabled,
      },
    };
    await persistChanges(
      nextConfig,
      globalEnabled,
      nextEnabled
        ? (isEn ? `${label} reminder enabled for ${current.time}.` : `Lembrete de ${label} ativado para às ${current.time}.`)
        : (isEn ? `${label} reminder muted.` : `Lembrete de ${label} silenciado.`)
    );
  };

  const handleTimeChange = async (key: MealReminderSlotKey, time: string) => {
    if (!time) return;
    const current = config[key];
    const nextConfig: MealRemindersConfigMap = {
      ...config,
      [key]: {
        ...current,
        time,
      },
    };
    await persistChanges(nextConfig, globalEnabled);
  };

  const handleLeadChange = async (key: MealReminderSlotKey, leadMinutes: number) => {
    const current = config[key];
    const nextConfig: MealRemindersConfigMap = {
      ...config,
      [key]: {
        ...current,
        leadMinutes,
      },
    };
    await persistChanges(nextConfig, globalEnabled);
  };

  const handleCustomMessageChange = async (key: MealReminderSlotKey, customMessage: string) => {
    const current = config[key];
    const nextConfig: MealRemindersConfigMap = {
      ...config,
      [key]: {
        ...current,
        customMessage,
      },
    };
    await persistChanges(nextConfig, globalEnabled);
  };

  const handleResetDefaults = async () => {
    playSfx('tap');
    vibrate(20);
    const resetConfig = {} as MealRemindersConfigMap;
    for (const meta of MEAL_REMINDER_METADATA) {
      resetConfig[meta.key] = {
        enabled: true,
        time: DEFAULT_MEAL_TIMES[meta.key],
        leadMinutes: 15,
        customMessage: '',
      };
    }
    await persistChanges(
      resetConfig,
      true,
      isEn ? 'Default times restored for all meals.' : 'Horários padrão de todas as refeições restaurados.'
    );
  };

  const handleRequestPermission = async () => {
    playSfx('tap');
    const perm = await requestNotificationPermission();
    setPermission(perm);
    if (perm === 'granted') {
      showNotice(isEn ? 'Native push notifications enabled in your browser.' : 'Notificações push nativas habilitadas no navegador.');
    } else if (perm === 'denied') {
      showNotice(isEn ? 'Permission blocked by browser. Check site notification settings.' : 'Permissão bloqueada pelo navegador. Verifique as permissões do site.');
    }
  };

  const handleTestMealReminder = async (
    key: MealReminderSlotKey,
    label: string,
    planKey: 'breakfast' | 'lunch' | 'snack' | 'dinner'
  ) => {
    const itemCfg = config[key];
    const dayMeals = mealPlan?.[selectedDay]?.meals;
    const plannedRecipe = (dayMeals as any)?.[planKey];
    const recipeName = plannedRecipe?.name || plannedRecipe?.title;

    setTestingMealKey(key);
    playSfx('notification');
    vibrate([60, 40, 90]);

    const leadText =
      itemCfg.leadMinutes > 0
        ? (isEn
            ? `Alert scheduled ${itemCfg.leadMinutes} min before (${calculatePreMealTime(itemCfg.time, itemCfg.leadMinutes)}).`
            : `Aviso programado para ${itemCfg.leadMinutes} min antes (${calculatePreMealTime(itemCfg.time, itemCfg.leadMinutes)}).`)
        : (isEn
            ? `Triggers right at ${itemCfg.time}.`
            : `Disparo exatamente às ${itemCfg.time}.`);
    const noteSuffix = itemCfg.customMessage?.trim()
      ? ` · ${isEn ? 'Note' : 'Nota'}: ${itemCfg.customMessage.trim()}`
      : '';

    const message = recipeName
      ? (isEn
          ? `${displayDay} meal: "${recipeName}" at ${itemCfg.time}. ${leadText}${noteSuffix}`
          : `Refeição de ${selectedDay}: "${recipeName}" às ${itemCfg.time}. ${leadText}${noteSuffix}`)
      : (isEn
          ? `${label} reminder scheduled for ${itemCfg.time}. ${leadText}${noteSuffix}`
          : `Lembrete de ${label} configurado para às ${itemCfg.time}. ${leadText}${noteSuffix}`);

    window.dispatchEvent(
      new CustomEvent('app:notification', {
        detail: {
          title: isEn ? `🍲 ${label} Reminder` : `🍲 Lembrete de ${label}`,
          message,
          type: 'info',
        },
      })
    );

    try {
      await triggerUpcomingMealNotification(
        label,
        itemCfg.time,
        recipeName,
        itemCfg.leadMinutes,
        itemCfg.customMessage?.trim() || undefined
      );
      setPermission(getNotificationPermission());
    } catch {
      // Ignore native notification errors in environments without SW/Notification API
    } finally {
      setTestingMealKey(null);
      showNotice(isEn ? `Test notification sent for ${label} (${itemCfg.time}).` : `Notificação de teste enviada para ${label} (${itemCfg.time}).`);
    }
  };

  const activeMealsCount = MEAL_REMINDER_METADATA.filter((m) => config[m.key]?.enabled).length;
  const dayMeals = mealPlan?.[selectedDay]?.meals;

  return (
    <section
      id="meal-reminders-control-panel"
      data-testid="meal-reminders-control-panel"
      className="bg-white/75 dark:bg-slate-900/65 backdrop-blur-xl rounded-2xl border border-slate-200/80 dark:border-slate-700/60 p-5 md:p-6 shadow-sm space-y-4"
    >
      {/* Panel Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`p-2.5 rounded-xl shrink-0 transition-colors ${
              globalEnabled
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
            }`}
          >
            {globalEnabled ? <Bell className="w-5 h-5" /> : <BellOff className="w-5 h-5" />}
          </div>
          <div>
            <h4 className="font-serif text-lg font-semibold text-slate-800 dark:text-slate-100">
              {isEn ? 'Meal Reminders Panel' : 'Painel de Lembretes por Refeição'}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {globalEnabled ? (isEn ? 'Active' : 'Ativo') : (isEn ? 'Paused' : 'Pausado')} · {activeMealsCount} {isEn ? 'of' : 'de'}{' '}
              {MEAL_REMINDER_METADATA.length} {isEn ? 'meals enabled' : 'refeições habilitadas'} · {isEn ? 'Push permission:' : 'Permissão push:'}{' '}
              {permission === 'granted'
                ? (isEn ? 'Allowed' : 'Permitida')
                : permission === 'denied'
                ? (isEn ? 'Blocked' : 'Bloqueada')
                : permission === 'unsupported'
                ? (isEn ? 'In-app active' : 'In-app ativa')
                : (isEn ? 'Awaiting permission' : 'Aguardando permissão')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {permission === 'default' && (
            <button
              type="button"
              data-testid="meal-reminders-permission-btn"
              onClick={handleRequestPermission}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{isEn ? 'Enable Native Push' : 'Ativar Push Nativo'}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="meal-reminders-master-toggle"
            onClick={handleToggleMaster}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              globalEnabled
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200'
            }`}
          >
            {globalEnabled ? (isEn ? 'Reminders On' : 'Lembretes Ativos') : (isEn ? 'Enable Reminders' : 'Ativar Lembretes')}
          </button>

          <button
            type="button"
            data-testid="meal-reminders-collapse-btn"
            onClick={() => {
              if (onToggleExpand) {
                onToggleExpand();
              } else {
                setInternalExpanded((v) => !v);
              }
            }}
            aria-expanded={expanded}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            title={expanded ? (isEn ? 'Collapse panel' : 'Recolher painel') : (isEn ? 'Expand panel' : 'Expandir painel')}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {feedbackNotice && (
        <div
          data-testid="meal-reminders-feedback-notice"
          className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{feedbackNotice}</span>
        </div>
      )}

      {expanded && (
        <div className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {isEn
                ? 'Set the exact time, advance alert, and optional note for each meal.'
                : 'Defina o horário exato, antecedência do pré-aviso e mensagem opcional para cada refeição.'}
            </span>
            <button
              type="button"
              data-testid="meal-reminders-reset-btn"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 transition shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isEn ? 'Reset Defaults' : 'Restaurar Padrões'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {MEAL_REMINDER_METADATA.map((meta) => {
              const cfg = config[meta.key];
              const plannedRecipe = (dayMeals as any)?.[meta.planKey];
              const recipeTitle = plannedRecipe?.name || plannedRecipe?.title;
              const isRowActive = globalEnabled && cfg.enabled;

              return (
                <div
                  key={meta.key}
                  data-testid={`meal-reminder-row-${meta.key}`}
                  className={`p-3.5 rounded-xl border transition space-y-2.5 ${
                    isRowActive
                      ? 'bg-white dark:bg-slate-800/70 border-slate-200 dark:border-slate-700'
                      : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200/60 dark:border-slate-800 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {getMealLabel(meta)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                        {recipeTitle ? `${isEn ? 'Planned' : 'Planejado'} (${displayDay}): ${recipeTitle}` : getMealTip(meta)}
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={cfg.enabled}
                      data-testid={`meal-reminder-toggle-${meta.key}`}
                      onClick={() => handleToggleMealItem(meta.key, getMealLabel(meta))}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition shrink-0 cursor-pointer ${
                        cfg.enabled
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                          : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {cfg.enabled ? (isEn ? 'On' : 'Ativo') : (isEn ? 'Paused' : 'Pausado')}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                        <Clock className="w-3 h-3" />
                        {isEn ? 'Time' : 'Horário'}
                      </span>
                      <input
                        type="time"
                        data-testid={`meal-reminder-time-${meta.key}`}
                        value={cfg.time}
                        disabled={!globalEnabled}
                        onChange={(e) => handleTimeChange(meta.key, e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 tabular-nums outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:opacity-60"
                      />
                    </label>

                    <label className="block">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block mb-1">
                        {isEn ? 'Lead Alert' : 'Pré-aviso'}
                      </span>
                      <select
                        data-testid={`meal-reminder-lead-${meta.key}`}
                        value={cfg.leadMinutes}
                        disabled={!globalEnabled}
                        onChange={(e) => handleLeadChange(meta.key, Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:opacity-60"
                      >
                        <option value={0}>{isEn ? 'At exact time' : 'No horário exato'}</option>
                        <option value={10}>{isEn ? '10 min before' : '10 min antes'}</option>
                        <option value={15}>{isEn ? '15 min before' : '15 min antes'}</option>
                        <option value={30}>{isEn ? '30 min before' : '30 min antes'}</option>
                        <option value={60}>{isEn ? '1 hour before' : '1 hora antes'}</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      data-testid={`meal-reminder-note-${meta.key}`}
                      value={cfg.customMessage || ''}
                      disabled={!globalEnabled}
                      onChange={(e) => handleCustomMessageChange(meta.key, e.target.value)}
                      placeholder={isEn ? 'Optional note (e.g., drink 300ml water)' : 'Nota opcional (ex: beber 300ml de água)'}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 placeholder-slate-400 outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:opacity-60"
                    />
                    <button
                      type="button"
                      data-testid={`meal-reminder-test-${meta.key}`}
                      disabled={testingMealKey === meta.key}
                      onClick={() => handleTestMealReminder(meta.key, getMealLabel(meta), meta.planKey)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 transition flex items-center gap-1 shrink-0 cursor-pointer"
                      title={isEn ? `Test ${getMealLabel(meta)} notification` : `Testar notificação de ${meta.label}`}
                    >
                      <Send className="w-3 h-3" />
                      <span>{isEn ? 'Test' : 'Testar'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
