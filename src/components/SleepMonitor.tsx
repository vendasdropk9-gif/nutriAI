import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Moon,
  TrendingUp,
  TrendingDown,
  Minus,
  Smartphone,
  Upload,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  Sparkles,
  ArrowRight,
  RefreshCw,
  Bell,
  BellOff,
  Sun,
  X,
  BookOpen,
  Wind,
  Sunset,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  MorningSleepReminderConfig,
  SleepLog,
  SleepWindDownConfig,
  UserProfile,
} from '../types';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { useLanguage } from '../contexts/LanguageContext';
import {
  DEFAULT_WINDDOWN_ACTIVITIES,
  SLEEP_LOGS_STORAGE_KEY,
  SLEEP_QUALITY_OPTIONS,
  SleepQualityLabel,
  applySleepWindDownVisualEffects,
  build30DaySleepQualitySeries,
  buildProviderSleepImportLogs,
  buildWeeklySleepTrend,
  computeDurationFromBedWake,
  computeReminderTriggerTime,
  evaluateSleepWindDownState,
  extractDateKey,
  formatLocalDateKey,
  inferHabitualWakeTime,
  localizeSleepQualityLabel,
  localizeWindDownActivity,
  mergeSleepLogs,
  parseHHMMToMinutes,
  parseImportedSleepJson,
  resolveMorningSleepReminderConfig,
  resolveSleepWindDownConfig,
  sanitizeSleepLogForStorage,
  saveMorningSleepReminderConfig,
  saveSleepWindDownConfig,
  shouldTriggerMorningSleepReminder,
  shouldTriggerWindDownNotification,
} from '../lib/sleepMonitorUtils';
import {
  triggerMorningSleepQualityNotification,
  triggerSleepWindDownNotification,
} from '../lib/pushScheduler';
import {
  authorizeAndSyncGoogleFit,
  parseAppleHealthExportXml,
  syncAppleHealthSleep,
} from '../lib/healthPlatformSync';
import { playSfx, vibrate } from '../lib/sensory';

interface SleepMonitorProps {
  profile?: UserProfile | null;
  onUpdateProfile?: (updater: React.SetStateAction<UserProfile | null>) => void;
  onAwardPoints?: (amount: number, reason: string) => void;
  variant?: 'full' | 'dashboard';
  onOpenFullMonitor?: () => void;
}

const SOURCE_LABELS: Record<NonNullable<SleepLog['source']>, string> = {
  manual: 'Manual',
  apple_health: 'Apple Health',
  google_fit: 'Google Fit',
};

export function SleepMonitor({
  profile,
  onUpdateProfile,
  onAwardPoints,
  variant = 'full',
  onOpenFullMonitor,
}: SleepMonitorProps) {
  const { language } = useLanguage();
  const isEn = (language || '').toLowerCase().startsWith('en');
  const [localSleepLogs, setLocalSleepLogs] = useLocalStorage<SleepLog[]>(SLEEP_LOGS_STORAGE_KEY, []);

  // Merge profile.sleepLogs and localStorage fallback seamlessly
  const sleepLogs = useMemo(() => {
    const fromProfile = Array.isArray(profile?.sleepLogs) ? profile.sleepLogs : [];
    const fromLocal = Array.isArray(localSleepLogs) ? localSleepLogs : [];
    if (fromProfile.length === 0) return fromLocal;
    if (fromLocal.length === 0) return fromProfile;
    return mergeSleepLogs(fromLocal, fromProfile);
  }, [profile?.sleepLogs, localSleepLogs]);

  const todayKey = formatLocalDateKey(new Date());
  const [dateInput, setDateInput] = useState<string>(todayKey);
  const [bedtime, setBedtime] = useState<string>('23:00');
  const [wakeTime, setWakeTime] = useState<string>('06:30');
  const [durationHours, setDurationHours] = useState<number>(7.5);
  const [quality, setQuality] = useState<SleepQualityLabel>('Bom');
  const [notes, setNotes] = useState<string>('');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncingProvider, setSyncingProvider] = useState<'apple_health' | 'google_fit' | null>(null);
  const [showQuickFormInDashboard, setShowQuickFormInDashboard] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImportProvider, setPendingImportProvider] = useState<'apple_health' | 'google_fit'>('apple_health');
  const [activeSleepTab, setActiveSleepTab] = useState<'overview' | 'winddown'>('overview');

  const [reminderConfig, setReminderConfig] = useState<MorningSleepReminderConfig>(() =>
    resolveMorningSleepReminderConfig(profile, sleepLogs)
  );
  const [morningPromptDue, setMorningPromptDue] = useState<boolean>(false);
  const [dismissedPromptDate, setDismissedPromptDate] = useState<string | null>(null);

  const [windDownConfig, setWindDownConfig] = useState<SleepWindDownConfig>(() =>
    resolveSleepWindDownConfig(profile)
  );
  const [windDownNowTick, setWindDownNowTick] = useState<Date>(() => new Date());
  const [windDownPreviewProgress, setWindDownPreviewProgress] = useState<number | null>(null);
  const [customWindDownActivity, setCustomWindDownActivity] = useState<string>('');
  const previewTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const resolved = resolveMorningSleepReminderConfig(profile, sleepLogs);
    setReminderConfig((prev) => {
      if (
        prev.enabled === resolved.enabled &&
        prev.wakeTime === resolved.wakeTime &&
        prev.delayMinutes === resolved.delayMinutes &&
        prev.lastTriggeredDate === resolved.lastTriggeredDate &&
        prev.pushEnabled === resolved.pushEnabled
      ) {
        return prev;
      }
      return resolved;
    });
  }, [
    profile?.morningSleepReminder?.enabled,
    profile?.morningSleepReminder?.wakeTime,
    profile?.morningSleepReminder?.delayMinutes,
    profile?.morningSleepReminder?.lastTriggeredDate,
    profile?.sleepReminderEnabled,
  ]);

  const updateReminderConfig = (updater: Partial<MorningSleepReminderConfig>) => {
    const next = saveMorningSleepReminderConfig({
      ...reminderConfig,
      ...updater,
      updatedAt: new Date().toISOString(),
    });
    setReminderConfig(next);
    if (onUpdateProfile) {
      onUpdateProfile((prev) =>
        prev
          ? {
              ...prev,
              morningSleepReminder: next,
              sleepReminderEnabled: next.enabled,
            }
          : prev
      );
    }
    return next;
  };

  const persistSleepLogs = (nextLogs: SleepLog[]) => {
    const sanitized = nextLogs.map(sanitizeSleepLogForStorage);
    setLocalSleepLogs(sanitized);
    if (onUpdateProfile) {
      onUpdateProfile((prev) => (prev ? { ...prev, sleepLogs: sanitized } : prev));
    }
  };

  const trend = useMemo(() => buildWeeklySleepTrend(sleepLogs, 8, new Date(), isEn), [sleepLogs, isEn]);
  const monthlyQuality = useMemo(() => build30DaySleepQualitySeries(sleepLogs, new Date(), isEn), [sleepLogs, isEn]);

  const scheduledReminderTime = useMemo(
    () => computeReminderTriggerTime(reminderConfig.wakeTime, reminderConfig.delayMinutes),
    [reminderConfig.wakeTime, reminderConfig.delayMinutes]
  );

  const hasLoggedToday = useMemo(
    () => sleepLogs.some((log) => extractDateKey(log.date) === todayKey),
    [sleepLogs, todayKey]
  );

  useEffect(() => {
    if (hasLoggedToday) {
      setMorningPromptDue(false);
    }
  }, [hasLoggedToday]);

  useEffect(() => {
    const evaluateReminder = () => {
      const latestConfig = resolveMorningSleepReminderConfig(profile, sleepLogs);
      const check = shouldTriggerMorningSleepReminder(latestConfig, sleepLogs, new Date());

      if (check.shouldTrigger) {
        const title = isEn
          ? '☀️ Good morning! Log your sleep quality'
          : '☀️ Bom dia! Registre a qualidade do seu sono';
        const message = isEn
          ? `Based on your usual wake time (${latestConfig.wakeTime}), how was your rest quality today?`
          : `Baseado no seu horário habitual de acordar (${latestConfig.wakeTime}), como foi a qualidade do seu descanso hoje?`;

        const saved = saveMorningSleepReminderConfig({
          ...latestConfig,
          lastTriggeredDate: check.todayKey,
          updatedAt: new Date().toISOString(),
        });
        setReminderConfig(saved);

        setMorningPromptDue(true);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('app:notification', {
              detail: { title, message, type: 'info' },
            })
          );
        }
        if (saved.pushEnabled !== false) {
          void triggerMorningSleepQualityNotification(title, message, check.todayKey);
        }
        return;
      }

      // If already triggered earlier today (e.g. by global scheduler) and user still hasn't logged today, keep prompt visible
      if (
        latestConfig.enabled &&
        latestConfig.lastTriggeredDate === check.todayKey &&
        !hasLoggedToday &&
        dismissedPromptDate !== check.todayKey
      ) {
        const now = new Date();
        const currentMins = now.getHours() * 60 + now.getMinutes();
        const scheduledMins = parseHHMMToMinutes(check.scheduledTime) ?? 7 * 60 + 15;
        if (currentMins >= scheduledMins) {
          setMorningPromptDue(true);
        }
      }
    };

    evaluateReminder();
    const timer = setInterval(evaluateReminder, 30000);
    return () => clearInterval(timer);
  }, [
    reminderConfig.enabled,
    reminderConfig.wakeTime,
    reminderConfig.delayMinutes,
    reminderConfig.lastTriggeredDate,
    sleepLogs,
    hasLoggedToday,
    dismissedPromptDate,
  ]);

  useEffect(() => {
    const resolved = resolveSleepWindDownConfig(profile);
    setWindDownConfig((prev) => {
      if (
        prev.enabled === resolved.enabled &&
        prev.startTime === resolved.startTime &&
        prev.fadeDurationMinutes === resolved.fadeDurationMinutes &&
        prev.targetBrightnessPercent === resolved.targetBrightnessPercent &&
        prev.lastNotifiedDate === resolved.lastNotifiedDate &&
        prev.activities.join('|') === resolved.activities.join('|')
      ) {
        return prev;
      }
      return resolved;
    });
  }, [profile?.sleepWindDown]);

  const updateWindDownConfig = (updater: Partial<SleepWindDownConfig>) => {
    const next = saveSleepWindDownConfig({
      ...windDownConfig,
      ...updater,
      updatedAt: new Date().toISOString(),
    });
    setWindDownConfig(next);
    if (onUpdateProfile) {
      onUpdateProfile((prev) =>
        prev
          ? {
              ...prev,
              sleepWindDown: next,
            }
          : prev
      );
    }
    return next;
  };

  const windDownEval = useMemo(
    () => evaluateSleepWindDownState(windDownConfig, windDownNowTick, windDownPreviewProgress),
    [windDownConfig, windDownNowTick, windDownPreviewProgress]
  );

  useEffect(() => {
    applySleepWindDownVisualEffects(windDownEval);
  }, [windDownEval]);

  const windDownActivitiesKey = windDownConfig.activities.join('|');

  useEffect(() => {
    const evaluateWindDownSchedule = (updateTick: boolean) => {
      const now = new Date();
      if (updateTick) {
        setWindDownNowTick(now);
      }
      const latestCfg = resolveSleepWindDownConfig(profile);
      const nextEval = evaluateSleepWindDownState(latestCfg, now, windDownPreviewProgress);
      applySleepWindDownVisualEffects(nextEval);

      if (shouldTriggerWindDownNotification(latestCfg, nextEval)) {
        const activitiesList = nextEval.suggestedActivities
          .slice(0, 3)
          .map((a) => localizeWindDownActivity(a, isEn))
          .join(', ');
        const title = isEn ? '🌙 Bedtime Wind-Down' : '🌙 Preparação para Dormir';
        const message = isEn
          ? `It is ${latestCfg.startTime}. Unwind with ${activitiesList} while screen brightness gradually dims to ${latestCfg.targetBrightnessPercent}%.`
          : `Já são ${latestCfg.startTime}. Desacelere com ${activitiesList} enquanto diminuímos gradualmente o brilho da tela até ${latestCfg.targetBrightnessPercent}%.`;

        const saved = saveSleepWindDownConfig({
          ...latestCfg,
          lastNotifiedDate: nextEval.cycleDateKey,
          updatedAt: now.toISOString(),
        });
        setWindDownConfig(saved);

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('app:notification', {
              detail: { title, message, type: 'info' },
            })
          );
        }
        void triggerSleepWindDownNotification(title, message, nextEval.cycleDateKey);
      }
    };

    evaluateWindDownSchedule(false);
    const timer = setInterval(() => evaluateWindDownSchedule(true), 30000);
    return () => clearInterval(timer);
  }, [
    windDownConfig.enabled,
    windDownConfig.startTime,
    windDownConfig.fadeDurationMinutes,
    windDownConfig.targetBrightnessPercent,
    windDownActivitiesKey,
    windDownConfig.lastNotifiedDate,
    windDownPreviewProgress,
  ]);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) {
        clearInterval(previewTimerRef.current);
      }
    };
  }, []);

  const handleToggleWindDownActivity = (activity: string) => {
    vibrate(8);
    playSfx('tap');
    const exists = windDownConfig.activities.includes(activity);
    if (exists && windDownConfig.activities.length <= 1) return;
    const nextActivities = exists
      ? windDownConfig.activities.filter((a) => a !== activity)
      : [...windDownConfig.activities, activity];
    updateWindDownConfig({ activities: nextActivities });
  };

  const handleAddCustomWindDownActivity = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customWindDownActivity.trim();
    if (!trimmed) return;
    vibrate(8);
    playSfx('tap');
    if (!windDownConfig.activities.includes(trimmed)) {
      updateWindDownConfig({ activities: [...windDownConfig.activities, trimmed] });
    }
    setCustomWindDownActivity('');
  };

  const handleStartWindDownPreview = () => {
    vibrate(15);
    playSfx('crystal');
    if (previewTimerRef.current) {
      clearInterval(previewTimerRef.current);
    }

    const activitiesList = windDownConfig.activities
      .slice(0, 3)
      .map((a) => localizeWindDownActivity(a, isEn))
      .join(', ');
    const title = isEn ? '🌙 Bedtime Wind-Down Active' : '🌙 Preparação para Dormir Ativada';
    const message = isEn
      ? `Relaxing suggestions for right now: ${activitiesList}. Gradually dimming UI brightness to ${windDownConfig.targetBrightnessPercent}%.`
      : `Sugestões relaxantes para agora: ${activitiesList}. Reduzindo gradualmente o brilho da interface até ${windDownConfig.targetBrightnessPercent}%.`;

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('app:notification', {
          detail: { title, message, type: 'info' },
        })
      );
    }
    void triggerSleepWindDownNotification(title, message, `preview-${todayKey}`);

    let step = 0.25;
    setWindDownPreviewProgress(step);
    setSyncError(null);
    setSyncMessage(
      isEn
        ? `Wind-down mode started: brightness gradually dimming to ${windDownConfig.targetBrightnessPercent}% with relaxing ideas.`
        : `Modo Preparação iniciado: brilho reduzindo gradualmente para ${windDownConfig.targetBrightnessPercent}% com sugestões relaxantes.`
    );

    previewTimerRef.current = setInterval(() => {
      step = Math.min(1, Number((step + 0.25).toFixed(2)));
      setWindDownPreviewProgress(step);
      if (step >= 1 && previewTimerRef.current) {
        clearInterval(previewTimerRef.current);
        previewTimerRef.current = null;
      }
    }, 650);
  };

  const handleStopWindDownPreview = () => {
    vibrate(8);
    playSfx('tap');
    if (previewTimerRef.current) {
      clearInterval(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.sleepWinddownPreview = 'false';
    }
    setWindDownPreviewProgress(null);
    setSyncMessage(isEn ? 'Normal UI brightness restored.' : 'Brilho normal da interface restaurado.');
  };

  const handleBedOrWakeChange = (nextBed: string, nextWake: string) => {
    setBedtime(nextBed);
    setWakeTime(nextWake);
    const computed = computeDurationFromBedWake(nextBed, nextWake);
    if (computed !== null && computed >= 1 && computed <= 16) {
      setDurationHours(computed);
    }
  };

  const handleSaveManualLog = (e: React.FormEvent) => {
    e.preventDefault();
    vibrate(15);
    playSfx('success');

    const safeDate = dateInput || todayKey;
    const entry = sanitizeSleepLogForStorage({
      id: `sleep-manual-${safeDate}-${Date.now()}`,
      date: `${safeDate}T08:00:00.000Z`,
      durationHours: Number(durationHours),
      quality,
      source: 'manual',
      bedtime: bedtime || undefined,
      wakeTime: wakeTime || undefined,
      notes: notes.trim() || undefined,
    });

    const nextLogs = mergeSleepLogs(sleepLogs, [entry]);
    persistSleepLogs(nextLogs);

    if (onAwardPoints) {
      onAwardPoints(
        15,
        isEn
          ? `Sleep Monitor: ${durationHours}h (${localizeSleepQualityLabel(quality, true)})`
          : `Monitor de Sono: ${durationHours}h (${quality})`
      );
    }

    setNotes('');
    setSyncError(null);
    setSyncMessage(
      isEn
        ? `Sleep logged manually (${durationHours}h · ${localizeSleepQualityLabel(quality, true)}).`
        : `Sono registrado manualmente (${durationHours}h · ${quality}).`
    );
  };

  const handleProviderImport = async (provider: 'apple_health' | 'google_fit') => {
    if (syncingProvider) return;
    vibrate(18);
    playSfx('crystal');
    setSyncError(null);
    setSyncMessage(null);
    setSyncingProvider(provider);

    try {
      const result =
        provider === 'google_fit'
          ? await authorizeAndSyncGoogleFit(30, { interactive: true })
          : await syncAppleHealthSleep();

      if (result.logs.length > 0) {
        const merged = mergeSleepLogs(sleepLogs, result.logs);
        persistSleepLogs(merged);
        playSfx('success');

        if (onAwardPoints) {
          onAwardPoints(
            20,
            isEn
              ? `Sleep sync via ${SOURCE_LABELS[provider]}`
              : `Sincronização de sono via ${SOURCE_LABELS[provider]}`
          );
        }
        setSyncMessage(
          isEn
            ? `${result.logs.length} sleep logs synced from ${SOURCE_LABELS[provider]}.`
            : `${result.logs.length} registros de sono sincronizados do ${SOURCE_LABELS[provider]}.`
        );
      } else {
        setSyncMessage(result.message);
      }
    } catch (err: any) {
      setSyncError(
        err?.message ||
          (isEn
            ? `Could not automatically sync with ${SOURCE_LABELS[provider]}.`
            : `Não foi possível sincronizar automaticamente com o ${SOURCE_LABELS[provider]}.`)
      );
    } finally {
      setSyncingProvider(null);
    }
  };

  // Passive automatic sync on mount when Google Fit token is already authorized in memory or Apple Health webhook/bridge has records
  const hasPassiveAutoSyncedRef = useRef(false);
  useEffect(() => {
    if (hasPassiveAutoSyncedRef.current) return;
    hasPassiveAutoSyncedRef.current = true;

    let cancelled = false;
    (async () => {
      try {
        const [fitRes, appleRes] = await Promise.all([
          authorizeAndSyncGoogleFit(30, { interactive: false }).catch(() => null),
          syncAppleHealthSleep().catch(() => null),
        ]);
        if (cancelled) return;
        const incoming = [
          ...(fitRes?.logs || []),
          ...(appleRes?.logs || []),
        ];
        if (incoming.length > 0) {
          const merged = mergeSleepLogs(sleepLogs, incoming);
          if (merged.length > sleepLogs.length) {
            persistSleepLogs(merged);
            setSyncMessage(
              isEn
                ? `Auto-sync: ${incoming.length} sleep logs updated.`
                : `Sincronização automática: ${incoming.length} registros de sono atualizados.`
            );
          }
        }
      } catch {
        // Silent background check
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleTriggerFileImport = (provider: 'apple_health' | 'google_fit') => {
    setPendingImportProvider(provider);
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rawText = String(reader.result || '');
        const trimmed = rawText.trim();
        const parsed = trimmed.startsWith('<')
          ? parseAppleHealthExportXml(rawText)
          : parseImportedSleepJson(rawText, pendingImportProvider);

        if (parsed.length === 0) {
          setSyncError(
            isEn
              ? 'File contains no valid sleep duration/quality records.'
              : 'Arquivo sem registros válidos de duração/qualidade de sono.'
          );
          return;
        }
        const merged = mergeSleepLogs(sleepLogs, parsed);
        persistSleepLogs(merged);
        playSfx('success');
        setSyncError(null);
        setSyncMessage(
          isEn
            ? `${parsed.length} records imported from file (${SOURCE_LABELS[pendingImportProvider]}).`
            : `${parsed.length} registros importados de arquivo (${SOURCE_LABELS[pendingImportProvider]}).`
        );
      } catch {
        setSyncError(
          isEn
            ? 'Could not read the sleep file (JSON or Apple Health XML). Please check the format.'
            : 'Não foi possível ler o arquivo de sono (JSON ou Apple Health XML). Verifique o formato.'
        );
      }
    };
    reader.readAsText(file);
  };

  const handleDeleteLog = (id: string) => {
    vibrate(8);
    playSfx('tap');
    const nextLogs = sleepLogs.filter((l) => l.id !== id);
    persistSleepLogs(nextLogs);
  };

  const handleQuickMorningQualityLog = (selectedQuality: SleepQualityLabel) => {
    vibrate(15);
    playSfx('success');

    const effectiveWake = reminderConfig.wakeTime || wakeTime || '07:00';
    const computedDuration =
      computeDurationFromBedWake(bedtime || '23:00', effectiveWake) ?? durationHours;

    const entry = sanitizeSleepLogForStorage({
      id: `sleep-morning-${todayKey}-${Date.now()}`,
      date: `${todayKey}T08:00:00.000Z`,
      durationHours: Number(computedDuration),
      quality: selectedQuality,
      source: 'manual',
      bedtime: bedtime || undefined,
      wakeTime: effectiveWake,
      notes: isEn ? 'Morning log via sleep reminder' : 'Registro matinal via lembrete de sono',
    });

    const nextLogs = mergeSleepLogs(sleepLogs, [entry]);
    persistSleepLogs(nextLogs);
    setQuality(selectedQuality);
    setMorningPromptDue(false);
    setDismissedPromptDate(todayKey);

    const displayQuality = localizeSleepQualityLabel(selectedQuality, isEn);

    if (onAwardPoints) {
      onAwardPoints(
        15,
        isEn
          ? `Morning sleep check-in: ${displayQuality}`
          : `Check-in matinal de sono: ${selectedQuality}`
      );
    }

    setSyncError(null);
    setSyncMessage(
      isEn
        ? `Morning quality logged (${computedDuration}h · ${displayQuality}).`
        : `Qualidade matinal registrada (${computedDuration}h · ${selectedQuality}).`
    );
  };

  const handleDetectHabitualWakeTime = () => {
    vibrate(10);
    playSfx('tap');
    const inferred = inferHabitualWakeTime(sleepLogs, reminderConfig.wakeTime || '07:00');
    updateReminderConfig({ wakeTime: inferred });
    const triggerAt = computeReminderTriggerTime(inferred, reminderConfig.delayMinutes);
    setSyncError(null);
    setSyncMessage(
      isEn
        ? `Usual wake time detected (${inferred}). Automatic reminder set for ${triggerAt}.`
        : `Horário habitual detectado (${inferred}). Lembrete automático ajustado para ${triggerAt}.`
    );
  };

  const handleTestMorningReminder = () => {
    vibrate(18);
    playSfx('notification');
    const title = isEn
      ? '☀️ Good morning! Log your sleep quality'
      : '☀️ Bom dia! Registre a qualidade do seu sono';
    const message = isEn
      ? `Reminder scheduled for ${scheduledReminderTime} (wakes at ${reminderConfig.wakeTime} + ${reminderConfig.delayMinutes}min). How was your rest today?`
      : `Lembrete programado para ${scheduledReminderTime} (acorda às ${reminderConfig.wakeTime} + ${reminderConfig.delayMinutes}min). Como foi seu descanso hoje?`;
    setDismissedPromptDate(null);
    setMorningPromptDue(true);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('app:notification', {
          detail: { title, message, type: 'info' },
        })
      );
    }
    void triggerMorningSleepQualityNotification(title, message, `test-${todayKey}`);
    setSyncError(null);
    setSyncMessage(
      isEn
        ? `Test morning reminder triggered (scheduled time: ${scheduledReminderTime}).`
        : `Lembrete matinal disparado para teste (horário configurado: ${scheduledReminderTime}).`
    );
  };

  const trendBadgeText =
    trend.loggedDaysCount < 2
      ? (isEn ? 'Awaiting more days' : 'Aguardando mais dias')
      : trend.trendDirection === 'up'
        ? (isEn ? `+${trend.trendDeltaHours}h · Weekly gain` : `+${trend.trendDeltaHours}h · Melhora semanal`)
        : trend.trendDirection === 'down'
          ? (isEn ? `${trend.trendDeltaHours}h · Weekly dip` : `${trend.trendDeltaHours}h · Queda semanal`)
          : (isEn ? 'Steady weekly rhythm' : 'Ritmo estável na semana');

  const TrendIcon =
    trend.trendDirection === 'up'
      ? TrendingUp
      : trend.trendDirection === 'down'
        ? TrendingDown
        : Minus;

  const isDashboard = variant === 'dashboard';

  return (
    <section
      data-testid={isDashboard ? 'dashboard-sleep-monitor' : 'sleep-monitor-full'}
      className="card-premium p-5 sm:p-6 rounded-[28px] border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#151B23] shadow-sm space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/12 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Moon className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white leading-tight">
              {isEn ? 'Sleep Monitor & Weekly Trend' : 'Monitor de Sono & Tendência Semanal'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Log manually or import duration and quality from Apple Health and Google Fit'
                : 'Registre manualmente ou importe duração e qualidade do Apple Health e Google Fit'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDashboard && (
            <button
              type="button"
              data-testid="btn-toggle-dashboard-sleep-form"
              onClick={() => setShowQuickFormInDashboard((v) => !v)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60 hover:bg-indigo-100 cursor-pointer flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {showQuickFormInDashboard
                  ? (isEn ? 'Hide Log Form' : 'Ocultar Registro')
                  : (isEn ? 'Log / Import' : 'Registrar / Importar')}
              </span>
            </button>
          )}
          {isDashboard && onOpenFullMonitor && (
            <button
              type="button"
              data-testid="btn-open-full-sleep-monitor"
              onClick={onOpenFullMonitor}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer border-none flex items-center gap-1"
            >
              <span>{isEn ? 'Open Monitor' : 'Abrir Monitor'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation Tabs inside Monitor de Sono */}
      <div
        role="tablist"
        aria-label={isEn ? 'Sleep Monitor Tabs' : 'Abas do Monitor de Sono'}
        className="flex flex-wrap items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSleepTab === 'overview'}
          data-testid="tab-sleep-overview"
          onClick={() => {
            playSfx('tap');
            setActiveSleepTab('overview');
          }}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-all ${
            activeSleepTab === 'overview'
              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
          }`}
        >
          <Moon className="w-3.5 h-3.5" />
          <span>{isEn ? 'Trends & Log' : 'Tendências & Registro'}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSleepTab === 'winddown'}
          data-testid="tab-sleep-winddown"
          onClick={() => {
            playSfx('tap');
            setActiveSleepTab('winddown');
          }}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border transition-all ${
            activeSleepTab === 'winddown'
              ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
              : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-violet-400'
          }`}
        >
          <Sunset className="w-3.5 h-3.5" />
          <span>{isEn ? 'Bedtime Wind-Down' : 'Preparação para Dormir'}</span>
          {windDownEval.isActive && (
            <span className="ml-1 px-1.5 py-0.5 rounded-md text-[10px] bg-white/20 font-semibold tabular-nums">
              {windDownEval.currentBrightnessPercent}%
            </span>
          )}
        </button>
      </div>

      {/* Active Wind-Down Banner (visible across tabs when bedtime preparation is active) */}
      {windDownEval.isActive && (
        <div
          data-testid="sleep-winddown-active-banner"
          className="p-4 rounded-2xl bg-violet-50/90 dark:bg-violet-950/30 border border-violet-300/80 dark:border-violet-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-1">
            <div className="text-xs font-black uppercase tracking-wider text-violet-800 dark:text-violet-300 flex items-center gap-1.5">
              <Sunset className="w-4 h-4" />
              <span>
                {isEn
                  ? `Bedtime Wind-Down Active · Brightness at ${windDownEval.currentBrightnessPercent}%`
                  : `Preparação para Dormir Ativa · Brilho em ${windDownEval.currentBrightnessPercent}%`}
              </span>
            </div>
            <p className="text-xs text-violet-700 dark:text-violet-200/90">
              {isEn ? 'Tips to wind down now: ' : 'Sugestões para desacelerar agora: '}
              {windDownEval.suggestedActivities
                .slice(0, 3)
                .map((a) => localizeWindDownActivity(a, isEn))
                .join(' • ')}
            </p>
          </div>
          {windDownEval.isPreview ? (
            <button
              type="button"
              data-testid="btn-restore-winddown-brightness"
              onClick={handleStopWindDownPreview}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-700 text-violet-800 dark:text-violet-200 text-xs font-bold cursor-pointer shrink-0"
            >
              {isEn ? 'Restore Brightness (100%)' : 'Restaurar Brilho (100%)'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveSleepTab('winddown')}
              className="px-3 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-bold cursor-pointer border-none shrink-0"
            >
              {isEn ? 'Adjust Routine' : 'Ajustar Rotina'}
            </button>
          )}
        </div>
      )}

      {activeSleepTab === 'winddown' ? (
        <div data-testid="sleep-winddown-panel" className="space-y-4">
          <div className="p-4 sm:p-5 rounded-2xl bg-violet-50/50 dark:bg-violet-950/20 border border-violet-200/70 dark:border-violet-900/50 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                  <Sunset className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    {isEn ? 'Bedtime Wind-Down Routine' : 'Rotina de Preparação para Dormir'}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {isEn
                      ? 'When the scheduled time arrives, you get a notification with relaxing activities and UI brightness dims gradually.'
                      : 'Ao atingir o horário definido, você recebe uma notificação com atividades relaxantes e o brilho da interface reduz gradualmente.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                data-testid="btn-toggle-sleep-winddown"
                onClick={() => {
                  vibrate(12);
                  playSfx('tap');
                  updateWindDownConfig({ enabled: !windDownConfig.enabled });
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer border transition-all shrink-0 ${
                  windDownConfig.enabled
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                }`}
              >
                {windDownConfig.enabled ? (isEn ? 'Enabled' : 'Ativado') : (isEn ? 'Disabled' : 'Desativado')}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {isEn ? 'Wind-down start time' : 'Horário de preparação'}
                </label>
                <input
                  type="time"
                  data-testid="input-sleep-winddown-time"
                  value={windDownConfig.startTime}
                  onChange={(e) =>
                    updateWindDownConfig({ startTime: e.target.value || '21:30' })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs dark:text-white outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {isEn ? 'Gradual dimming over' : 'Redução gradual ao longo de'}
                </label>
                <select
                  data-testid="select-sleep-winddown-fade"
                  value={windDownConfig.fadeDurationMinutes}
                  onChange={(e) =>
                    updateWindDownConfig({ fadeDurationMinutes: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs dark:text-white outline-none focus:ring-2 focus:ring-violet-500"
                >
                  <option value={15}>{isEn ? '15 minutes' : '15 minutos'}</option>
                  <option value={30}>{isEn ? '30 minutes' : '30 minutos'}</option>
                  <option value={45}>{isEn ? '45 minutes' : '45 minutos'}</option>
                  <option value={60}>{isEn ? '60 minutes' : '60 minutos'}</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {isEn ? 'Target minimum brightness' : 'Brilho mínimo alvo'}
                  </label>
                  <span className="text-xs font-bold text-violet-600 dark:text-violet-400 tabular-nums">
                    {windDownConfig.targetBrightnessPercent}%
                  </span>
                </div>
                <input
                  type="range"
                  min="35"
                  max="85"
                  step="5"
                  data-testid="input-sleep-winddown-brightness"
                  value={windDownConfig.targetBrightnessPercent}
                  onChange={(e) =>
                    updateWindDownConfig({ targetBrightnessPercent: Number(e.target.value) })
                  }
                  className="w-full accent-violet-600"
                />
              </div>
            </div>

            {/* Live Gradual Dimming Meter */}
            <div
              data-testid="sleep-winddown-status"
              className="p-3.5 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  {isEn ? 'Current UI brightness: ' : 'Brilho atual da interface: '}
                  <span
                    data-testid="sleep-winddown-current-brightness"
                    className="text-violet-600 dark:text-violet-400 tabular-nums"
                  >
                    {windDownEval.currentBrightnessPercent}%
                  </span>
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {windDownEval.isActive
                    ? (isEn
                        ? `${Math.round(windDownEval.progress * 100)}% dimming complete`
                        : `Redução de ${Math.round(windDownEval.progress * 100)}% concluída`)
                    : windDownConfig.enabled
                      ? (isEn
                          ? `Scheduled daily at ${windDownConfig.startTime}`
                          : `Agendado diariamente às ${windDownConfig.startTime}`)
                      : (isEn
                          ? 'Enable to dim screen automatically'
                          : 'Ative para reduzir o brilho automaticamente')}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-violet-600 transition-all duration-500"
                  style={{ width: `${Math.round((windDownEval.isActive ? windDownEval.progress : 0) * 100)}%` }}
                />
              </div>
            </div>

            {/* Relaxing Activity Suggestions Selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-violet-500" />
                  <span>
                    {isEn
                      ? 'Relaxing activities suggested in notification'
                      : 'Atividades relaxantes sugeridas na notificação'}
                  </span>
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {Array.from(
                  new Set([...DEFAULT_WINDDOWN_ACTIVITIES, ...windDownConfig.activities])
                ).map((activity) => {
                  const selected = windDownConfig.activities.includes(activity);
                  return (
                    <button
                      key={activity}
                      type="button"
                      data-testid={`btn-winddown-activity-${activity}`}
                      onClick={() => handleToggleWindDownActivity(activity)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border transition-all flex items-center gap-1.5 ${
                        selected
                          ? 'bg-violet-600 text-white border-violet-600'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-violet-400'
                      }`}
                    >
                      <Wind className="w-3 h-3" />
                      <span>{localizeWindDownActivity(activity, isEn)}</span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleAddCustomWindDownActivity} className="flex gap-2">
                <input
                  type="text"
                  data-testid="input-custom-winddown-activity"
                  value={customWindDownActivity}
                  onChange={(e) => setCustomWindDownActivity(e.target.value)}
                  placeholder={isEn ? 'Add relaxing activity (e.g., Gratitude journal)' : 'Adicionar atividade relaxante (ex: Diário de gratidão)'}
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs dark:text-white outline-none focus:ring-2 focus:ring-violet-500"
                />
                <button
                  type="submit"
                  data-testid="btn-add-custom-winddown-activity"
                  className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold border-none cursor-pointer hover:bg-slate-800"
                >
                  {isEn ? 'Add' : 'Adicionar'}
                </button>
              </form>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                data-testid="btn-preview-sleep-winddown"
                onClick={handleStartWindDownPreview}
                className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer border-none transition-all shadow-sm"
              >
                <Sparkles className="w-4 h-4" />
                <span>{isEn ? 'Preview Wind-Down Now' : 'Simular Preparação Agora'}</span>
              </button>

              {windDownEval.isPreview && (
                <button
                  type="button"
                  onClick={handleStopWindDownPreview}
                  className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                >
                  {isEn ? 'Restore Normal Brightness' : 'Restaurar Brilho Normal'}
                </button>
              )}
            </div>
          </div>

          {syncMessage && (
            <div
              data-testid="sleep-sync-feedback"
              className="px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{syncMessage}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">

      {/* Morning Sleep Quality Automatic Prompt Banner */}
      {morningPromptDue && !hasLoggedToday && dismissedPromptDate !== todayKey && (
        <div
          data-testid="morning-sleep-prompt-banner"
          className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300/80 dark:border-amber-700/60 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Sun className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  {isEn ? 'Good morning! How was your rest today?' : 'Bom dia! Como foi seu descanso hoje?'}
                </h4>
                <p className="text-xs text-amber-700/90 dark:text-amber-200/80 mt-0.5">
                  {isEn
                    ? `Automatic reminder at ${scheduledReminderTime} (usual wake time: ${reminderConfig.wakeTime}). Tap to log in 1 click:`
                    : `Lembrete automático das ${scheduledReminderTime} (horário habitual de acordar: ${reminderConfig.wakeTime}). Toque para registrar em 1 clique:`}
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="btn-dismiss-morning-prompt"
              aria-label={isEn ? 'Dismiss morning reminder' : 'Dispensar lembrete matinal'}
              onClick={() => {
                setDismissedPromptDate(todayKey);
                setMorningPromptDue(false);
              }}
              className="p-1 rounded-lg text-amber-700 dark:text-amber-300 hover:bg-amber-200/50 dark:hover:bg-amber-900/40 bg-transparent border-none cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {SLEEP_QUALITY_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                data-testid={`btn-morning-quick-quality-${opt}`}
                onClick={() => handleQuickMorningQualityLog(opt)}
                className="py-1.5 px-1 rounded-xl text-[11px] font-bold bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 hover:bg-amber-500 hover:text-white hover:border-amber-500 transition-all cursor-pointer"
              >
                {localizeSleepQualityLabel(opt, isEn)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Weekly KPI Metrics Row (clean typographic grid, tabular-nums) */}
      <div
        data-testid="sleep-weekly-kpis"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {isEn ? 'Weekly Average' : 'Média Semanal'}
          </span>
          <div
            data-testid="sleep-weekly-avg-duration"
            className="text-xl font-display font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums"
          >
            {trend.loggedDaysCount > 0 ? `${trend.averageDuration}h` : '—'}
            <span className="text-xs font-normal text-slate-400">
              {isEn ? ` / goal ${trend.goalHours}h` : ` / meta ${trend.goalHours}h`}
            </span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {isEn ? 'Average Quality' : 'Qualidade Média'}
          </span>
          <div
            data-testid="sleep-weekly-avg-quality"
            className="text-xl font-display font-bold text-indigo-600 dark:text-indigo-400 mt-0.5 tabular-nums"
          >
            {localizeSleepQualityLabel(trend.averageQualityLabel, isEn)}
            {trend.loggedDaysCount > 0 && (
              <span className="text-xs font-normal text-slate-400 ml-1">
                ({trend.averageQualityScore}/5)
              </span>
            )}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {isEn ? 'Trend (7 Days)' : 'Tendência (7 Dias)'}
          </span>
          <div
            data-testid="sleep-weekly-trend-direction"
            className={`text-sm font-bold mt-1.5 flex items-center gap-1.5 tabular-nums ${
              trend.trendDirection === 'up'
                ? 'text-emerald-600 dark:text-emerald-400'
                : trend.trendDirection === 'down'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <TrendIcon className="w-4 h-4 shrink-0" />
            <span>{trendBadgeText}</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {isEn ? 'Consistency' : 'Consistência'}
          </span>
          <div className="text-xl font-display font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums">
            {trend.loggedDaysCount}/7{' '}
            <span className="text-xs font-normal text-slate-400">
              {isEn ? `nights (${trend.goalMetDays} on goal)` : `noites (${trend.goalMetDays} na meta)`}
            </span>
          </div>
        </div>
      </div>

      {/* 7-Day Trend Chart */}
      <div
        data-testid="sleep-weekly-chart"
        className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800/80"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
            {isEn
              ? 'Weekly Trend Analysis (Duration in hours · Quality 1–5)'
              : 'Análise de Tendência Semanal (Duração em horas · Qualidade 1–5)'}
          </span>
          <span className="text-[11px] text-slate-400 tabular-nums">
            {isEn
              ? `Dashed line = ideal goal (${trend.goalHours}h)`
              : `Linha tracejada = meta ideal (${trend.goalHours}h)`}
          </span>
        </div>

        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={trend.days} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="left" domain={[0, 12]} tick={{ fontSize: 11 }} unit="h" />
              <YAxis yAxisId="right" orientation="right" domain={[0, 5]} tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(value: any, name: string) => {
                  if (name === 'Duration (h)' || name === 'Duração (h)') return [`${value}h`, name];
                  if (name === 'Quality (1-5)' || name === 'Qualidade (1-5)') return [`${value}/5`, name];
                  return [value, name];
                }}
              />
              <ReferenceLine
                yAxisId="left"
                y={trend.goalHours}
                stroke="#10B981"
                strokeDasharray="4 4"
              />
              <Bar
                yAxisId="left"
                dataKey="durationHours"
                name={isEn ? 'Duration (h)' : 'Duração (h)'}
                fill="#6366F1"
                radius={[8, 8, 0, 0]}
                maxBarSize={36}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="qualityScore"
                name={isEn ? 'Quality (1-5)' : 'Qualidade (1-5)'}
                stroke="#F59E0B"
                strokeWidth={2.5}
                dot={{ r: 4 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 30-Day Sleep Quality Variation LineChart (Recharts) */}
      <div
        data-testid="sleep-30day-quality-chart"
        className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800/80 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
              {isEn ? 'Sleep Quality (Last 30 Days)' : 'Qualidade do Sono (Últimos 30 Dias)'}
            </span>
            <span className="text-[11px] text-slate-400">
              {isEn
                ? 'Daily variation on a scale from 1 (Poor) to 5 (Excellent)'
                : 'Variação diária na escala de 1 (Péssimo) a 5 (Excelente)'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold tabular-nums">
            <span className="text-violet-600 dark:text-violet-400" data-testid="sleep-30day-avg">
              {isEn ? '30d avg:' : 'Média 30d:'}{' '}
              {monthlyQuality.loggedDaysCount > 0 ? `${monthlyQuality.averageQualityScore}/5` : '—'}
              {monthlyQuality.averageQualityLabel
                ? ` (${localizeSleepQualityLabel(monthlyQuality.averageQualityLabel, isEn)})`
                : ''}
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              {monthlyQuality.loggedDaysCount}/30 {isEn ? 'days' : 'dias'}
            </span>
            {monthlyQuality.loggedDaysCount >= 2 && (
              <span
                className={
                  monthlyQuality.trendDirection === 'up'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : monthlyQuality.trendDirection === 'down'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
                }
              >
                {monthlyQuality.trendDirection === 'up'
                  ? `+${monthlyQuality.qualityDelta} pts`
                  : monthlyQuality.trendDirection === 'down'
                    ? `${monthlyQuality.qualityDelta} pts`
                    : (isEn ? 'Stable' : 'Estável')}
              </span>
            )}
          </div>
        </div>

        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={monthlyQuality.days} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
              <XAxis dataKey="shortDate" interval={4} tick={{ fontSize: 11 }} />
              <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(value: any, _name: string, props: any) => {
                  const pt = props?.payload;
                  const metricName = isEn ? 'Sleep Quality' : 'Qualidade do Sono';
                  if (value === null || value === undefined) return [isEn ? 'No log' : 'Sem registro', metricName];
                  const labelText = pt?.qualityLabel
                    ? ` (${localizeSleepQualityLabel(pt.qualityLabel, isEn)})`
                    : '';
                  const durText = pt?.durationHours ? ` · ${pt.durationHours}h` : '';
                  return [`${value}/5${labelText}${durText}`, metricName];
                }}
              />
              <ReferenceLine y={4} stroke="#10B981" strokeDasharray="4 4" />
              <Line
                type="monotone"
                dataKey="qualityScore"
                name={isEn ? 'Sleep Quality' : 'Qualidade do Sono'}
                stroke="#8B5CF6"
                strokeWidth={2.5}
                connectNulls
                dot={{ r: 3, fill: '#8B5CF6' }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Automatic Morning Wake-Up Reminder Settings Panel */}
      <div
        data-testid="sleep-morning-reminder-panel"
        className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/70 dark:border-indigo-900/50 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              {reminderConfig.enabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            </div>
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-indigo-900 dark:text-indigo-200">
                {isEn ? 'Automatic Morning Reminder' : 'Lembrete Automático Matinal'}
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {isEn
                  ? 'Notifies every morning after your usual wake time if you have not logged sleep yet'
                  : 'Notifica toda manhã após seu horário habitual de acordar caso ainda não tenha registrado o sono'}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="btn-toggle-morning-reminder"
            onClick={() => {
              vibrate(10);
              playSfx('tap');
              updateReminderConfig({ enabled: !reminderConfig.enabled });
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-all shrink-0 ${
              reminderConfig.enabled
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
            }`}
          >
            {reminderConfig.enabled ? (isEn ? 'Active' : 'Ativo') : (isEn ? 'Paused' : 'Pausado')}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              {isEn ? 'Usually wake up at' : 'Costuma acordar às'}
            </label>
            <input
              type="time"
              data-testid="input-sleep-habitual-waketime"
              value={reminderConfig.wakeTime}
              onChange={(e) => updateReminderConfig({ wakeTime: e.target.value || '07:00' })}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              {isEn ? 'Alert timing' : 'Momento do alerta'}
            </label>
            <select
              data-testid="select-sleep-reminder-delay"
              value={reminderConfig.delayMinutes}
              onChange={(e) =>
                updateReminderConfig({ delayMinutes: Number(e.target.value) })
              }
              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value={0}>{isEn ? 'At wake-up time' : 'Na hora de acordar'}</option>
              <option value={15}>{isEn ? '15 min after waking' : '15 min após acordar'}</option>
              <option value={30}>{isEn ? '30 min after waking' : '30 min após acordar'}</option>
              <option value={60}>{isEn ? '1h after waking' : '1h após acordar'}</option>
            </select>
          </div>

          <button
            type="button"
            data-testid="btn-detect-habitual-waketime"
            onClick={handleDetectHabitualWakeTime}
            className="py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:border-indigo-400 cursor-pointer transition-all"
          >
            {isEn ? 'Detect from history' : 'Detectar do histórico'}
          </button>

          <button
            type="button"
            data-testid="btn-test-sleep-reminder"
            onClick={handleTestMorningReminder}
            className="py-2 px-3 rounded-xl bg-indigo-100 dark:bg-indigo-900/50 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 text-xs font-bold hover:bg-indigo-200/70 cursor-pointer transition-all"
          >
            {isEn ? 'Test Reminder' : 'Testar Lembrete'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span data-testid="sleep-morning-scheduled-time" className="font-semibold tabular-nums">
            {reminderConfig.enabled
              ? (isEn
                  ? `Daily notification scheduled for ${scheduledReminderTime}`
                  : `Notificação diária agendada para ${scheduledReminderTime}`)
              : (isEn ? 'Morning reminders paused' : 'Lembretes matinais pausados')}
          </span>
          {hasLoggedToday && (
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              {isEn ? "Today's sleep already logged" : 'Sono de hoje já registrado'}
            </span>
          )}
        </div>
      </div>

      {/* Sync/Feedback Banners */}
      {syncMessage && (
        <div
          data-testid="sleep-sync-feedback"
          className="px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{syncMessage}</span>
        </div>
      )}
      {syncError && (
        <div className="px-4 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold">
          {syncError}
        </div>
      )}

      {/* Manual Entry + Apple Health / Google Fit Import Controls */}
      {(!isDashboard || showQuickFormInDashboard) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          {/* Manual Sleep Logging Form */}
          <form
            onSubmit={handleSaveManualLog}
            data-testid="sleep-manual-form"
            className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                {isEn ? 'Manual Sleep Log' : 'Registro Manual de Sono'}
              </h4>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {durationHours}h · {localizeSleepQualityLabel(quality, isEn)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {isEn ? 'Date' : 'Data'}
                </label>
                <input
                  type="date"
                  data-testid="input-sleep-date"
                  value={dateInput}
                  max={todayKey}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {isEn ? 'Bedtime' : 'Dormiu às'}
                </label>
                <input
                  type="time"
                  data-testid="input-sleep-bedtime"
                  value={bedtime}
                  onChange={(e) => handleBedOrWakeChange(e.target.value, wakeTime)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {isEn ? 'Woke up at' : 'Acordou às'}
                </label>
                <input
                  type="time"
                  data-testid="input-sleep-waketime"
                  value={wakeTime}
                  onChange={(e) => handleBedOrWakeChange(bedtime, e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {isEn ? 'Sleep Duration (hours)' : 'Duração do Sono (horas)'}
                </label>
                <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                  {durationHours}h
                </span>
              </div>
              <input
                type="range"
                min="3"
                max="14"
                step="0.5"
                data-testid="input-sleep-duration"
                value={durationHours}
                onChange={(e) => setDurationHours(parseFloat(e.target.value))}
                className="w-full accent-indigo-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                {isEn ? 'Perceived Quality' : 'Qualidade Percebida'}
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {SLEEP_QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    data-testid={`btn-sleep-quality-${opt}`}
                    onClick={() => {
                      setQuality(opt);
                      playSfx('tap');
                    }}
                    className={`py-1.5 px-1 rounded-xl text-[11px] font-bold cursor-pointer border transition-all ${
                      quality === opt
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                    }`}
                  >
                    {localizeSleepQualityLabel(opt, isEn)}
                  </button>
                ))}
              </div>
            </div>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isEn ? 'Optional note (e.g., woke up rested, late coffee...)' : 'Observação opcional (ex: acordei descansado, café tarde...)'}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <button
              type="submit"
              data-testid="btn-save-sleep-manual"
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer border-none transition-all shadow-sm"
            >
              <Moon className="w-4 h-4" />
              <span>{isEn ? 'Save Sleep Log' : 'Salvar Registro de Sono'}</span>
            </button>
          </form>

          {/* Apple Health / Google Fit Import Panel */}
          <div
            data-testid="sleep-provider-import-panel"
            className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 flex flex-col justify-between space-y-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5" />
                  {isEn ? 'Import from Devices & Health' : 'Importar de Dispositivos & Saúde'}
                </h4>
                <span className="text-[11px] text-slate-400">{isEn ? 'Last 7 days' : '7 últimos dias'}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {isEn
                  ? 'Connect and automatically import duration, deep/REM sleep, and quality logs from Apple Health or Google Fit.'
                  : 'Conecte e importe automaticamente seus registros de duração, sono profundo/REM e qualidade do Apple Health ou Google Fit.'}
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                data-testid="btn-import-apple-health"
                disabled={syncingProvider !== null}
                onClick={() => handleProviderImport('apple_health')}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold flex items-center justify-between cursor-pointer border border-slate-700 transition-all disabled:opacity-60"
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-rose-400" />
                  <span>
                    {syncingProvider === 'apple_health'
                      ? (isEn ? 'Syncing Apple Health...' : 'Sincronizando Apple Health...')
                      : (isEn ? 'Sync Apple Health' : 'Sincronizar Apple Health')}
                  </span>
                </span>
                <RefreshCw
                  className={`w-3.5 h-3.5 opacity-80 ${
                    syncingProvider === 'apple_health' ? 'animate-spin' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                data-testid="btn-import-google-fit"
                disabled={syncingProvider !== null}
                onClick={() => handleProviderImport('google_fit')}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-between cursor-pointer border-none transition-all disabled:opacity-60"
              >
                <span className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-100" />
                  <span>
                    {syncingProvider === 'google_fit'
                      ? (isEn ? 'Connecting Google Fit...' : 'Conectando Google Fit...')
                      : (isEn ? 'Connect & Sync Google Fit' : 'Conectar e Sincronizar Google Fit')}
                  </span>
                </span>
                <RefreshCw
                  className={`w-3.5 h-3.5 opacity-80 ${
                    syncingProvider === 'google_fit' ? 'animate-spin' : ''
                  }`}
                />
              </button>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleTriggerFileImport('apple_health')}
                  className="flex-1 py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer hover:border-indigo-400"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Apple Health (XML/JSON)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleTriggerFileImport('google_fit')}
                  className="flex-1 py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer hover:border-emerald-400"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Google Fit (JSON)</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json,text/xml,.xml"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Compact Recent History in Full Mode */}
      {!isDashboard && sleepLogs.length > 0 && (
        <div className="space-y-2 pt-1" data-testid="sleep-recent-history">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isEn ? `Recent History (${sleepLogs.length})` : `Histórico Recente (${sleepLogs.length})`}
            </h4>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30 overflow-hidden">
            {sleepLogs.slice(0, 7).map((log) => (
              <div
                key={log.id}
                className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                    {log.date.slice(0, 10)} · {log.durationHours}h · {localizeSleepQualityLabel(log.quality, isEn)}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {isEn ? 'Source:' : 'Fonte:'} {SOURCE_LABELS[log.source || 'manual']}
                    {log.bedtime && log.wakeTime ? ` · ${log.bedtime} – ${log.wakeTime}` : ''}
                    {log.deepSleepHours ? ` · ${isEn ? 'Deep' : 'Profundo'} ${log.deepSleepHours}h` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteLog(log.id)}
                  aria-label={isEn ? 'Remove sleep log' : 'Remover registro de sono'}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 border-none bg-transparent cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
        </div>
      )}
    </section>
  );
}
