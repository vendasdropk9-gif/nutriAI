import { HydrationLog, UserProfile } from '../types';
import { resolveUnifiedDailyGoals } from './nutritionGoals';

/**
 * Returns local calendar date key YYYY-MM-DD using local timezone (avoids UTC midnight drift in BRT).
 */
export function getLocalDateKey(input?: Date | string): string {
  const d = input ? (input instanceof Date ? input : new Date(input)) : new Date();
  if (isNaN(d.getTime())) {
    if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)) {
      return input.slice(0, 10);
    }
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isLogFromLocalDay(logDate: string | undefined, targetDayKey: string = getLocalDateKey()): boolean {
  if (!logDate) return false;
  if (logDate.startsWith(targetDayKey)) return true;
  const parsed = new Date(logDate);
  if (isNaN(parsed.getTime())) return false;
  return getLocalDateKey(parsed) === targetDayKey;
}

export function getTodayHydrationLogs(profile: UserProfile | null | undefined, dayKey: string = getLocalDateKey()): HydrationLog[] {
  const logs = profile?.hydrationLogs || [];
  return logs.filter((log) => isLogFromLocalDay(log.date, dayKey));
}

export function getTodayWaterMl(profile: UserProfile | null | undefined, dayKey: string = getLocalDateKey()): number {
  return getTodayHydrationLogs(profile, dayKey).reduce((sum, log) => sum + (Number(log.amount) || 0), 0);
}

export function getUnifiedWaterGoalMl(profile: UserProfile | null | undefined): number {
  return resolveUnifiedDailyGoals(profile).waterMl;
}

// Rapid double-click / duplicate event guard shared across hydration triggers
let lastWaterAppendTs = 0;

export function canAppendWaterClick(cooldownMs: number = 350): boolean {
  const now = Date.now();
  if (now - lastWaterAppendTs < cooldownMs) {
    return false;
  }
  lastWaterAppendTs = now;
  return true;
}

export function createHydrationLogEntry(
  amountMl: number,
  source: HydrationLog['source'] = 'Filtrada'
): HydrationLog {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `water-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    date: new Date().toISOString(),
    amount: Math.max(0, Math.round(amountMl)),
    source,
  };
}

export function appendHydrationLogToProfile(
  prev: UserProfile | null,
  amountMl: number,
  source: HydrationLog['source'] = 'Filtrada'
): UserProfile | null {
  if (!prev) return prev;
  const entry = createHydrationLogEntry(amountMl, source);
  const currentLogs = prev.hydrationLogs || [];
  return {
    ...prev,
    hydrationLogs: [...currentLogs, entry],
    updatedAt: new Date().toISOString(),
  };
}

export function removeLastTodayHydrationLogFromProfile(
  prev: UserProfile | null,
  dayKey: string = getLocalDateKey()
): { nextProfile: UserProfile | null; removedLog: HydrationLog | null } {
  if (!prev) return { nextProfile: prev, removedLog: null };
  const logs = prev.hydrationLogs || [];
  let removeIdx = -1;
  let newestTs = -Infinity;

  logs.forEach((log, idx) => {
    if (!isLogFromLocalDay(log.date, dayKey)) return;
    const t = new Date(log.date).getTime();
    const score = isNaN(t) ? idx : t;
    if (score >= newestTs) {
      newestTs = score;
      removeIdx = idx;
    }
  });

  if (removeIdx < 0) {
    return { nextProfile: prev, removedLog: null };
  }

  const removedLog = logs[removeIdx];
  const nextLogs = logs.filter((_, idx) => idx !== removeIdx);
  return {
    nextProfile: {
      ...prev,
      hydrationLogs: nextLogs,
      updatedAt: new Date().toISOString(),
    },
    removedLog,
  };
}
