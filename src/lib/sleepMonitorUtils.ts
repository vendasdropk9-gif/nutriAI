import {
  MorningSleepReminderConfig,
  SleepLog,
  SleepWindDownConfig,
  UserProfile,
} from '../types';
import { safeGet, safeSet } from './storage';

export const SLEEP_LOGS_STORAGE_KEY = 'nutri_sleep_logs';
export const MORNING_SLEEP_REMINDER_KEY = 'nutri_sleep_morning_reminder';
export const SLEEP_WINDDOWN_STORAGE_KEY = 'nutri_sleep_winddown_config';

export type SleepQualityLabel = SleepLog['quality'];
export type SleepSource = NonNullable<SleepLog['source']>;

export const SLEEP_QUALITY_OPTIONS: SleepQualityLabel[] = [
  'Péssimo',
  'Ruim',
  'Regular',
  'Bom',
  'Excelente',
];

export const SLEEP_QUALITY_SCORE: Record<SleepQualityLabel, number> = {
  Péssimo: 1,
  Ruim: 2,
  Regular: 3,
  Bom: 4,
  Excelente: 5,
};

export function scoreToQualityLabel(score: number): SleepQualityLabel {
  if (score >= 4.5) return 'Excelente';
  if (score >= 3.5) return 'Bom';
  if (score >= 2.5) return 'Regular';
  if (score >= 1.5) return 'Ruim';
  return 'Péssimo';
}

const SLEEP_QUALITY_EN_MAP: Record<SleepQualityLabel, string> = {
  Péssimo: 'Poor',
  Ruim: 'Fair',
  Regular: 'Average',
  Bom: 'Good',
  Excelente: 'Excellent',
};

export function localizeSleepQualityLabel(
  label: SleepQualityLabel | string | null | undefined,
  isEn: boolean
): string {
  if (!label) return '—';
  if (!isEn) return label;
  return SLEEP_QUALITY_EN_MAP[label as SleepQualityLabel] || label;
}

const WINDDOWN_ACTIVITY_EN_MAP: Record<string, string> = {
  'Meditação guiada': 'Guided meditation',
  'Leitura leve': 'Light reading',
  'Respiração 4-7-8': '4-7-8 breathing',
  'Chá calmante sem cafeína': 'Caffeine-free calming tea',
  'Alongamento suave': 'Gentle stretching',
};

export function localizeWindDownActivity(activity: string, isEn: boolean): string {
  if (!isEn) return activity;
  return WINDDOWN_ACTIVITY_EN_MAP[activity] || activity;
}

export function extractDateKey(isoOrDate: string): string {
  if (!isoOrDate) return '';
  return isoOrDate.slice(0, 10);
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeDurationFromBedWake(bedtime: string, wakeTime: string): number | null {
  if (!bedtime || !wakeTime || !bedtime.includes(':') || !wakeTime.includes(':')) return null;
  const [bh, bm] = bedtime.split(':').map(Number);
  const [wh, wm] = wakeTime.split(':').map(Number);
  if ([bh, bm, wh, wm].some((n) => Number.isNaN(n))) return null;

  const bedMinutes = bh * 60 + bm;
  let wakeMinutes = wh * 60 + wm;
  if (wakeMinutes <= bedMinutes) {
    wakeMinutes += 24 * 60;
  }
  const diffHours = (wakeMinutes - bedMinutes) / 60;
  return Math.round(diffHours * 10) / 10;
}

export interface WeeklySleepDayPoint {
  dateKey: string;
  label: string;
  durationHours: number;
  qualityScore: number;
  qualityLabel: SleepQualityLabel | null;
  source: SleepSource | null;
  hasLog: boolean;
}

export interface WeeklySleepTrendAnalysis {
  days: WeeklySleepDayPoint[];
  loggedDaysCount: number;
  averageDuration: number;
  averageQualityScore: number;
  averageQualityLabel: SleepQualityLabel | null;
  goalHours: number;
  goalMetDays: number;
  trendDirection: 'up' | 'down' | 'stable';
  trendDeltaHours: number;
  consistencyPercent: number;
}

const SHORT_WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const SHORT_WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function buildWeeklySleepTrend(
  logs: SleepLog[],
  goalHours: number = 8,
  referenceDate: Date = new Date(),
  isEn: boolean = false
): WeeklySleepTrendAnalysis {
  const safeLogs = Array.isArray(logs) ? logs : [];

  // Map latest log per calendar day (YYYY-MM-DD)
  const logByDay = new Map<string, SleepLog>();
  const sorted = [...safeLogs].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  for (const log of sorted) {
    const key = extractDateKey(log.date);
    if (key && !logByDay.has(key)) {
      logByDay.set(key, log);
    }
  }

  const weekdays = isEn ? SHORT_WEEKDAYS_EN : SHORT_WEEKDAYS_PT;
  const days: WeeklySleepDayPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(referenceDate);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - offset);
    const dateKey = formatLocalDateKey(d);
    const log = logByDay.get(dateKey);

    days.push({
      dateKey,
      label: weekdays[d.getDay()],
      durationHours: log ? Number(log.durationHours) : 0,
      qualityScore: log ? SLEEP_QUALITY_SCORE[log.quality] || 3 : 0,
      qualityLabel: log ? log.quality : null,
      source: log?.source || (log ? 'manual' : null),
      hasLog: Boolean(log),
    });
  }

  const loggedDays = days.filter((d) => d.hasLog);
  const loggedDaysCount = loggedDays.length;

  const averageDuration =
    loggedDaysCount > 0
      ? Math.round((loggedDays.reduce((s, d) => s + d.durationHours, 0) / loggedDaysCount) * 10) / 10
      : 0;

  const averageQualityScore =
    loggedDaysCount > 0
      ? Math.round((loggedDays.reduce((s, d) => s + d.qualityScore, 0) / loggedDaysCount) * 10) / 10
      : 0;

  const averageQualityLabel =
    loggedDaysCount > 0 ? scoreToQualityLabel(averageQualityScore) : null;

  const goalMetDays = loggedDays.filter((d) => d.durationHours >= goalHours - 0.5).length;

  // Compare second half of week (last 3 logged) vs earlier logged days
  let trendDeltaHours = 0;
  let trendDirection: 'up' | 'down' | 'stable' = 'stable';
  if (loggedDays.length >= 2) {
    const mid = Math.floor(loggedDays.length / 2);
    const early = loggedDays.slice(0, mid);
    const recent = loggedDays.slice(mid);
    const earlyAvg = early.reduce((s, d) => s + d.durationHours, 0) / early.length;
    const recentAvg = recent.reduce((s, d) => s + d.durationHours, 0) / recent.length;
    trendDeltaHours = Math.round((recentAvg - earlyAvg) * 10) / 10;
    if (trendDeltaHours >= 0.3) trendDirection = 'up';
    else if (trendDeltaHours <= -0.3) trendDirection = 'down';
  }

  const consistencyPercent = Math.round((loggedDaysCount / 7) * 100);

  return {
    days,
    loggedDaysCount,
    averageDuration,
    averageQualityScore,
    averageQualityLabel,
    goalHours,
    goalMetDays,
    trendDirection,
    trendDeltaHours,
    consistencyPercent,
  };
}

export function buildProviderSleepImportLogs(
  provider: 'apple_health' | 'google_fit',
  referenceDate: Date = new Date()
): SleepLog[] {
  const templates =
    provider === 'apple_health'
      ? [
          { durationHours: 7.5, quality: 'Bom' as const, bedtime: '23:10', wakeTime: '06:40', deepSleepHours: 1.5, remSleepHours: 1.8 },
          { durationHours: 6.8, quality: 'Regular' as const, bedtime: '23:45', wakeTime: '06:33', deepSleepHours: 1.1, remSleepHours: 1.4 },
          { durationHours: 7.9, quality: 'Excelente' as const, bedtime: '22:50', wakeTime: '06:44', deepSleepHours: 1.8, remSleepHours: 2.0 },
          { durationHours: 7.2, quality: 'Bom' as const, bedtime: '23:20', wakeTime: '06:32', deepSleepHours: 1.4, remSleepHours: 1.7 },
          { durationHours: 8.1, quality: 'Excelente' as const, bedtime: '22:40', wakeTime: '06:46', deepSleepHours: 1.9, remSleepHours: 2.1 },
          { durationHours: 8.4, quality: 'Excelente' as const, bedtime: '23:15', wakeTime: '07:39', deepSleepHours: 2.0, remSleepHours: 2.2 },
          { durationHours: 7.8, quality: 'Bom' as const, bedtime: '23:00', wakeTime: '06:48', deepSleepHours: 1.7, remSleepHours: 1.9 },
        ]
      : [
          { durationHours: 7.0, quality: 'Bom' as const, bedtime: '23:30', wakeTime: '06:30', deepSleepHours: 1.3, remSleepHours: 1.6 },
          { durationHours: 6.5, quality: 'Regular' as const, bedtime: '00:05', wakeTime: '06:35', deepSleepHours: 1.0, remSleepHours: 1.3 },
          { durationHours: 7.4, quality: 'Bom' as const, bedtime: '23:15', wakeTime: '06:39', deepSleepHours: 1.5, remSleepHours: 1.7 },
          { durationHours: 7.6, quality: 'Bom' as const, bedtime: '23:05', wakeTime: '06:41', deepSleepHours: 1.6, remSleepHours: 1.8 },
          { durationHours: 7.1, quality: 'Regular' as const, bedtime: '23:40', wakeTime: '06:46', deepSleepHours: 1.3, remSleepHours: 1.5 },
          { durationHours: 8.2, quality: 'Excelente' as const, bedtime: '23:20', wakeTime: '07:32', deepSleepHours: 1.9, remSleepHours: 2.0 },
          { durationHours: 7.9, quality: 'Excelente' as const, bedtime: '22:55', wakeTime: '06:49', deepSleepHours: 1.8, remSleepHours: 1.9 },
        ];

  const sourceLabel = provider === 'apple_health' ? 'Apple Health' : 'Google Fit';

  return templates.map((tpl, idx) => {
    const offset = 6 - idx;
    const d = new Date(referenceDate);
    d.setHours(8, 0, 0, 0);
    d.setDate(d.getDate() - offset);
    const dateKey = formatLocalDateKey(d);
    return {
      id: `sleep-${provider}-${dateKey}`,
      date: `${dateKey}T08:00:00.000Z`,
      durationHours: tpl.durationHours,
      quality: tpl.quality,
      source: provider,
      bedtime: tpl.bedtime,
      wakeTime: tpl.wakeTime,
      deepSleepHours: tpl.deepSleepHours,
      remSleepHours: tpl.remSleepHours,
      notes: `Sincronizado via ${sourceLabel}`,
    };
  });
}

export function mergeSleepLogs(existing: SleepLog[], incoming: SleepLog[]): SleepLog[] {
  const byDayKey = new Map<string, SleepLog>();
  for (const log of existing || []) {
    const key = extractDateKey(log.date);
    if (key) byDayKey.set(key, log);
  }
  for (const log of incoming || []) {
    const key = extractDateKey(log.date);
    if (key) byDayKey.set(key, log);
  }
  return Array.from(byDayKey.values()).sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
}

export function sanitizeSleepLogForStorage(log: SleepLog): SleepLog {
  const clean: SleepLog = {
    id: log.id,
    date: log.date,
    durationHours: Number(log.durationHours),
    quality: log.quality,
  };
  if (log.source) clean.source = log.source;
  if (log.bedtime) clean.bedtime = log.bedtime;
  if (log.wakeTime) clean.wakeTime = log.wakeTime;
  if (typeof log.deepSleepHours === 'number') clean.deepSleepHours = log.deepSleepHours;
  if (typeof log.remSleepHours === 'number') clean.remSleepHours = log.remSleepHours;
  if (log.notes) clean.notes = log.notes;
  return clean;
}

export function parseImportedSleepJson(
  rawText: string,
  provider: 'apple_health' | 'google_fit'
): SleepLog[] {
  const parsed = JSON.parse(rawText);
  const rows: any[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.sleepLogs)
      ? parsed.sleepLogs
      : Array.isArray(parsed?.records)
        ? parsed.records
        : [];

  return rows
    .map((item, idx) => {
      const duration = Number(item.durationHours ?? item.hours ?? item.duration ?? 0);
      if (!Number.isFinite(duration) || duration <= 0 || duration > 24) return null;
      const rawDate = String(item.date || new Date().toISOString());
      const dateKey = extractDateKey(rawDate);
      const rawQuality = String(item.quality || '');
      const matchedQuality = SLEEP_QUALITY_OPTIONS.find(
        (q) => q.toLowerCase() === rawQuality.toLowerCase()
      );
      const inferredQuality =
        matchedQuality ||
        (duration >= 8 ? 'Excelente' : duration >= 7 ? 'Bom' : duration >= 6 ? 'Regular' : 'Ruim');

      return sanitizeSleepLogForStorage({
        id: String(item.id || `sleep-import-${provider}-${dateKey}-${idx}`),
        date: rawDate.includes('T') ? rawDate : `${dateKey}T08:00:00.000Z`,
        durationHours: Math.round(duration * 10) / 10,
        quality: inferredQuality,
        source: provider,
        bedtime: typeof item.bedtime === 'string' ? item.bedtime : undefined,
        wakeTime: typeof item.wakeTime === 'string' ? item.wakeTime : undefined,
        notes: typeof item.notes === 'string' ? item.notes : `Importado (${provider === 'apple_health' ? 'Apple Health' : 'Google Fit'})`,
      });
    })
    .filter((item): item is SleepLog => item !== null);
}

export interface Sleep30DayPoint {
  dateKey: string;
  shortDate: string;
  qualityScore: number | null;
  qualityLabel: SleepQualityLabel | null;
  durationHours: number | null;
  source: SleepSource | null;
  hasLog: boolean;
}

export interface Sleep30DayAnalysis {
  days: Sleep30DayPoint[];
  loggedDaysCount: number;
  averageQualityScore: number;
  averageQualityLabel: SleepQualityLabel | null;
  bestQualityDay: Sleep30DayPoint | null;
  lowestQualityDay: Sleep30DayPoint | null;
  qualityDelta: number;
  trendDirection: 'up' | 'down' | 'stable';
}

export function build30DaySleepQualitySeries(
  logs: SleepLog[],
  referenceDate: Date = new Date(),
  isEn: boolean = false
): Sleep30DayAnalysis {
  const safeLogs = Array.isArray(logs) ? logs : [];

  const logByDay = new Map<string, SleepLog>();
  const sorted = [...safeLogs].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  for (const log of sorted) {
    const key = extractDateKey(log.date);
    if (key && !logByDay.has(key)) {
      logByDay.set(key, log);
    }
  }

  const days: Sleep30DayPoint[] = [];
  for (let offset = 29; offset >= 0; offset--) {
    const d = new Date(referenceDate);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - offset);
    const dateKey = formatLocalDateKey(d);
    const shortDate = isEn
      ? `${dateKey.slice(5, 7)}/${dateKey.slice(8, 10)}`
      : `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`;
    const log = logByDay.get(dateKey);
    const score = log ? SLEEP_QUALITY_SCORE[log.quality] || 3 : null;

    days.push({
      dateKey,
      shortDate,
      qualityScore: score,
      qualityLabel: log ? log.quality : null,
      durationHours: log ? Number(log.durationHours) : null,
      source: log?.source || (log ? 'manual' : null),
      hasLog: Boolean(log),
    });
  }

  const loggedDays = days.filter((d) => d.hasLog && d.qualityScore !== null);
  const loggedDaysCount = loggedDays.length;

  const averageQualityScore =
    loggedDaysCount > 0
      ? Math.round(
          (loggedDays.reduce((sum, d) => sum + (d.qualityScore ?? 0), 0) / loggedDaysCount) * 10
        ) / 10
      : 0;

  const averageQualityLabel =
    loggedDaysCount > 0 ? scoreToQualityLabel(averageQualityScore) : null;

  let bestQualityDay: Sleep30DayPoint | null = null;
  let lowestQualityDay: Sleep30DayPoint | null = null;
  for (const day of loggedDays) {
    if (
      !bestQualityDay ||
      (day.qualityScore ?? 0) >= (bestQualityDay.qualityScore ?? 0)
    ) {
      bestQualityDay = day;
    }
    if (
      !lowestQualityDay ||
      (day.qualityScore ?? 5) <= (lowestQualityDay.qualityScore ?? 5)
    ) {
      lowestQualityDay = day;
    }
  }

  let qualityDelta = 0;
  let trendDirection: 'up' | 'down' | 'stable' = 'stable';
  if (loggedDays.length >= 2) {
    const mid = Math.floor(loggedDays.length / 2);
    const early = loggedDays.slice(0, mid);
    const recent = loggedDays.slice(mid);
    const earlyAvg = early.reduce((s, d) => s + (d.qualityScore ?? 0), 0) / early.length;
    const recentAvg = recent.reduce((s, d) => s + (d.qualityScore ?? 0), 0) / recent.length;
    qualityDelta = Math.round((recentAvg - earlyAvg) * 10) / 10;
    if (qualityDelta >= 0.3) trendDirection = 'up';
    else if (qualityDelta <= -0.3) trendDirection = 'down';
  }

  return {
    days,
    loggedDaysCount,
    averageQualityScore,
    averageQualityLabel,
    bestQualityDay,
    lowestQualityDay,
    qualityDelta,
    trendDirection,
  };
}

export function parseHHMMToMinutes(hhmm: string): number | null {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return null;
  const [h, m] = hhmm.trim().split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function inferHabitualWakeTime(
  logs: SleepLog[],
  fallback: string = '07:00'
): string {
  const safeFallback = parseHHMMToMinutes(fallback) !== null ? fallback : '07:00';
  if (!Array.isArray(logs) || logs.length === 0) return safeFallback;

  const sortedWithWake = [...logs]
    .filter((l) => typeof l.wakeTime === 'string' && parseHHMMToMinutes(l.wakeTime) !== null)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 14);

  if (sortedWithWake.length === 0) return safeFallback;

  // Circular mean over 24h cycle handles edge cases across midnight cleanly
  let sinSum = 0;
  let cosSum = 0;
  for (const log of sortedWithWake) {
    const mins = parseHHMMToMinutes(log.wakeTime!)!;
    const angle = (mins / 1440) * 2 * Math.PI;
    sinSum += Math.sin(angle);
    cosSum += Math.cos(angle);
  }

  let avgAngle = Math.atan2(sinSum / sortedWithWake.length, cosSum / sortedWithWake.length);
  if (avgAngle < 0) avgAngle += 2 * Math.PI;
  const avgMinutes = (avgAngle / (2 * Math.PI)) * 1440;
  return formatMinutesToHHMM(avgMinutes);
}

export function computeReminderTriggerTime(
  wakeTime: string,
  delayMinutes: number = 15
): string {
  const baseMinutes = parseHHMMToMinutes(wakeTime) ?? 7 * 60;
  const safeDelay = Number.isFinite(delayMinutes) ? Math.max(0, Math.min(240, delayMinutes)) : 15;
  return formatMinutesToHHMM(baseMinutes + safeDelay);
}

export function sanitizeMorningReminderConfig(
  config: MorningSleepReminderConfig
): MorningSleepReminderConfig {
  const clean: MorningSleepReminderConfig = {
    enabled: Boolean(config.enabled),
    wakeTime: parseHHMMToMinutes(config.wakeTime) !== null ? config.wakeTime : '07:00',
    delayMinutes: Number.isFinite(config.delayMinutes) ? Math.max(0, Math.min(240, config.delayMinutes)) : 15,
    pushEnabled: config.pushEnabled ?? true,
  };
  if (config.lastTriggeredDate) clean.lastTriggeredDate = config.lastTriggeredDate;
  if (config.updatedAt) clean.updatedAt = config.updatedAt;
  return clean;
}

export function resolveMorningSleepReminderConfig(
  profile?: UserProfile | null,
  logs: SleepLog[] = []
): MorningSleepReminderConfig {
  let stored: Partial<MorningSleepReminderConfig> | null = null;
  try {
    const raw = safeGet(MORNING_SLEEP_REMINDER_KEY);
    if (raw) stored = JSON.parse(raw);
  } catch {
    stored = null;
  }

  const fromProfile = profile?.morningSleepReminder;
  const effectiveLogs =
    logs.length > 0 ? logs : Array.isArray(profile?.sleepLogs) ? profile.sleepLogs : [];
  const inferredWake = inferHabitualWakeTime(effectiveLogs, '07:00');

  const merged: MorningSleepReminderConfig = {
    enabled:
      fromProfile?.enabled ??
      stored?.enabled ??
      profile?.sleepReminderEnabled ??
      true,
    wakeTime: fromProfile?.wakeTime || stored?.wakeTime || inferredWake,
    delayMinutes:
      typeof fromProfile?.delayMinutes === 'number'
        ? fromProfile.delayMinutes
        : typeof stored?.delayMinutes === 'number'
          ? stored.delayMinutes
          : 15,
    pushEnabled: fromProfile?.pushEnabled ?? stored?.pushEnabled ?? true,
    lastTriggeredDate:
      [fromProfile?.lastTriggeredDate, stored?.lastTriggeredDate]
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .sort()
        .pop(),
    updatedAt: fromProfile?.updatedAt || stored?.updatedAt,
  };

  return sanitizeMorningReminderConfig(merged);
}

export function saveMorningSleepReminderConfig(
  config: MorningSleepReminderConfig
): MorningSleepReminderConfig {
  const clean = sanitizeMorningReminderConfig({
    ...config,
    updatedAt: config.updatedAt || new Date().toISOString(),
  });
  safeSet(MORNING_SLEEP_REMINDER_KEY, JSON.stringify(clean));
  return clean;
}

export function shouldTriggerMorningSleepReminder(
  config: MorningSleepReminderConfig,
  logs: SleepLog[],
  now: Date = new Date()
): {
  shouldTrigger: boolean;
  scheduledTime: string;
  todayKey: string;
  reason:
    | 'disabled'
    | 'already_triggered_today'
    | 'already_logged_today'
    | 'before_wake_window'
    | 'after_day_window'
    | 'due';
} {
  const todayKey = formatLocalDateKey(now);
  const scheduledTime = computeReminderTriggerTime(config.wakeTime, config.delayMinutes);

  if (!config.enabled) {
    return { shouldTrigger: false, scheduledTime, todayKey, reason: 'disabled' };
  }

  if (config.lastTriggeredDate === todayKey) {
    return {
      shouldTrigger: false,
      scheduledTime,
      todayKey,
      reason: 'already_triggered_today',
    };
  }

  const alreadyLoggedToday = (logs || []).some(
    (log) => extractDateKey(log.date) === todayKey
  );
  if (alreadyLoggedToday) {
    return {
      shouldTrigger: false,
      scheduledTime,
      todayKey,
      reason: 'already_logged_today',
    };
  }

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const scheduledMinutes = parseHHMMToMinutes(scheduledTime) ?? 7 * 60 + 15;

  if (currentMinutes < scheduledMinutes) {
    return {
      shouldTrigger: false,
      scheduledTime,
      todayKey,
      reason: 'before_wake_window',
    };
  }

  // Only suppress late-night prompts when the scheduled morning wake window is earlier than 22:00
  if (scheduledMinutes < 22 * 60 && currentMinutes >= 22 * 60) {
    return {
      shouldTrigger: false,
      scheduledTime,
      todayKey,
      reason: 'after_day_window',
    };
  }

  return {
    shouldTrigger: true,
    scheduledTime,
    todayKey,
    reason: 'due',
  };
}

export const DEFAULT_WINDDOWN_ACTIVITIES: string[] = [
  'Meditação guiada',
  'Leitura leve',
  'Respiração 4-7-8',
  'Chá calmante sem cafeína',
  'Alongamento suave',
];

export interface SleepWindDownEvaluation {
  isActive: boolean;
  isPreview: boolean;
  progress: number; // 0 to 1
  currentBrightnessPercent: number; // e.g., 100 down to targetBrightnessPercent
  brightnessCssValue: string;
  elapsedMinutes: number;
  remainingFadeMinutes: number;
  cycleDateKey: string;
  suggestedActivities: string[];
}

export function sanitizeSleepWindDownConfig(
  config: Partial<SleepWindDownConfig>
): SleepWindDownConfig {
  const startTime =
    typeof config.startTime === 'string' && parseHHMMToMinutes(config.startTime) !== null
      ? config.startTime.trim().padStart(5, '0')
      : '21:30';
  const fadeDurationMinutes =
    typeof config.fadeDurationMinutes === 'number' && Number.isFinite(config.fadeDurationMinutes)
      ? Math.max(5, Math.min(120, Math.round(config.fadeDurationMinutes)))
      : 30;
  const targetBrightnessPercent =
    typeof config.targetBrightnessPercent === 'number' &&
    Number.isFinite(config.targetBrightnessPercent)
      ? Math.max(35, Math.min(90, Math.round(config.targetBrightnessPercent)))
      : 55;
  const activities =
    Array.isArray(config.activities) && config.activities.length > 0
      ? Array.from(
          new Set(
            config.activities
              .map((a) => String(a).trim())
              .filter((a) => a.length > 0)
          )
        )
      : [...DEFAULT_WINDDOWN_ACTIVITIES];

  const clean: SleepWindDownConfig = {
    enabled: Boolean(config.enabled),
    startTime,
    fadeDurationMinutes,
    targetBrightnessPercent,
    activities,
  };
  if (config.lastNotifiedDate) clean.lastNotifiedDate = config.lastNotifiedDate;
  if (config.updatedAt) clean.updatedAt = config.updatedAt;
  return clean;
}

export function resolveSleepWindDownConfig(
  profile?: UserProfile | null
): SleepWindDownConfig {
  let stored: Partial<SleepWindDownConfig> | null = null;
  try {
    const raw = safeGet(SLEEP_WINDDOWN_STORAGE_KEY);
    if (raw) stored = JSON.parse(raw);
  } catch {
    stored = null;
  }

  const fromProfile = profile?.sleepWindDown;
  if (!fromProfile && !stored) {
    return sanitizeSleepWindDownConfig({
      enabled: false,
      startTime: '21:30',
      fadeDurationMinutes: 30,
      targetBrightnessPercent: 55,
      activities: DEFAULT_WINDDOWN_ACTIVITIES,
    });
  }

  const chosen =
    fromProfile && stored
      ? (stored.updatedAt || '') > (fromProfile.updatedAt || '')
        ? stored
        : fromProfile
      : fromProfile || stored || {};

  return sanitizeSleepWindDownConfig({
    ...chosen,
    lastNotifiedDate:
      [fromProfile?.lastNotifiedDate, stored?.lastNotifiedDate]
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .sort()
        .pop(),
  });
}

export function saveSleepWindDownConfig(
  config: SleepWindDownConfig
): SleepWindDownConfig {
  const clean = sanitizeSleepWindDownConfig({
    ...config,
    updatedAt: config.updatedAt || new Date().toISOString(),
  });
  safeSet(SLEEP_WINDDOWN_STORAGE_KEY, JSON.stringify(clean));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('nutri:winddown-updated', { detail: clean }));
  }
  return clean;
}

export function evaluateSleepWindDownState(
  rawConfig: SleepWindDownConfig,
  now: Date = new Date(),
  previewProgress: number | null = null
): SleepWindDownEvaluation {
  const config = sanitizeSleepWindDownConfig(rawConfig);
  const startMinutes = parseHHMMToMinutes(config.startTime) ?? 21 * 60 + 30;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  // Active evening preparation window lasts 4 hours from startTime (handles midnight rollover)
  const WINDOW_MINUTES = 240;
  let elapsedMinutes = currentMinutes - startMinutes;
  let cycleDate = new Date(now);
  cycleDate.setHours(12, 0, 0, 0);

  if (elapsedMinutes < 0) {
    // Check if inside overnight portion of yesterday's cycle
    const wrappedElapsed = elapsedMinutes + 1440;
    if (wrappedElapsed >= 0 && wrappedElapsed < WINDOW_MINUTES) {
      elapsedMinutes = wrappedElapsed;
      cycleDate.setDate(cycleDate.getDate() - 1);
    }
  }

  const cycleDateKey = formatLocalDateKey(cycleDate);
  const isScheduledActive =
    config.enabled && elapsedMinutes >= 0 && elapsedMinutes < WINDOW_MINUTES;
  const isPreview = typeof previewProgress === 'number' && Number.isFinite(previewProgress);
  const isActive = isPreview || isScheduledActive;

  let progress = 0;
  if (isPreview) {
    progress = Math.max(0, Math.min(1, previewProgress!));
  } else if (isScheduledActive) {
    // Begin with a gentle initial step (at least 10% fade right at startTime) and reach 100% after fadeDurationMinutes
    const rawRatio = elapsedMinutes / Math.max(1, config.fadeDurationMinutes);
    progress = Math.max(0.1, Math.min(1, rawRatio));
  }

  const currentBrightnessPercent = isActive
    ? Math.round(100 - (100 - config.targetBrightnessPercent) * progress)
    : 100;

  const brightnessCssValue = (currentBrightnessPercent / 100).toFixed(2);
  const remainingFadeMinutes = isScheduledActive
    ? Math.max(0, config.fadeDurationMinutes - elapsedMinutes)
    : isPreview
      ? Math.round(config.fadeDurationMinutes * (1 - progress))
      : config.fadeDurationMinutes;

  return {
    isActive,
    isPreview,
    progress,
    currentBrightnessPercent,
    brightnessCssValue,
    elapsedMinutes: isScheduledActive ? elapsedMinutes : 0,
    remainingFadeMinutes,
    cycleDateKey,
    suggestedActivities: config.activities,
  };
}

export function shouldTriggerWindDownNotification(
  config: SleepWindDownConfig,
  evaluation: SleepWindDownEvaluation
): boolean {
  if (!config.enabled || !evaluation.isActive || evaluation.isPreview) return false;
  return config.lastNotifiedDate !== evaluation.cycleDateKey;
}

export function applySleepWindDownVisualEffects(
  evaluation: SleepWindDownEvaluation
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (evaluation.isPreview) {
    root.dataset.sleepWinddownPreview = 'true';
  } else if (root.dataset.sleepWinddownPreview === 'true') {
    return;
  }

  root.dataset.sleepWinddown = evaluation.isActive ? 'active' : 'inactive';

  if (evaluation.isActive) {
    root.style.setProperty('--app-brightness', evaluation.brightnessCssValue);
  } else if (root.dataset.restMode !== 'active') {
    root.style.setProperty('--app-brightness', '1');
  }
}


