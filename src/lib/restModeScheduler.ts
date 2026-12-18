import { RestModeConfig, UserProfile } from '../types';
import { safeGet, safeRemove, safeSet } from './storage';

export const REST_MODE_STORAGE_KEY = 'nutri-rest-mode-config';
export const REST_MODE_RUNTIME_KEY = 'nutri-rest-mode-runtime';

export const DEFAULT_REST_MODE_CONFIG: RestModeConfig = {
  enabled: false,
  startTime: '22:00',
  endTime: '06:30',
  brightnessPercent: 65,
  forceDarkMode: true,
  warmFilterEnabled: true,
  warmFilterIntensity: 22,
  activeDays: [0, 1, 2, 3, 4, 5, 6],
};

export interface RestModeRuntimeState {
  activeCycleKey: string;
  previousDarkMode: boolean;
  previousManualFlag: string | null;
  manualThemeOverrideCycleKey?: string;
  notifiedCycleKey?: string;
}

export interface RestModeEvaluation {
  isScheduledActive: boolean;
  isPausedForCycle: boolean;
  isEffectiveActive: boolean;
  cycleKey: string;
  brightnessPercent: number;
  brightnessCssValue: string;
  warmOpacityCssValue: string;
  durationLabel: string;
}

export function clampBrightnessPercent(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_REST_MODE_CONFIG.brightnessPercent;
  return Math.min(100, Math.max(35, Math.round(value)));
}

export function clampWarmIntensity(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_REST_MODE_CONFIG.warmFilterIntensity ?? 22;
  return Math.min(40, Math.max(0, Math.round(value)));
}

export function normalizeTimeString(timeStr: string | undefined, fallback: string): string {
  if (!timeStr || typeof timeStr !== 'string') return fallback;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return fallback;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function parseTimeToMinutes(timeStr: string, fallbackMinutes = 0): number {
  const match = timeStr?.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallbackMinutes;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return fallbackMinutes;
  return hours * 60 + minutes;
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeRestModeConfig(input?: Partial<RestModeConfig> | null): RestModeConfig {
  const activeDays = Array.isArray(input?.activeDays) && input.activeDays.length > 0
    ? Array.from(new Set(input.activeDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort((a, b) => a - b)
    : [...(DEFAULT_REST_MODE_CONFIG.activeDays || [0, 1, 2, 3, 4, 5, 6])];

  return {
    enabled: Boolean(input?.enabled),
    startTime: normalizeTimeString(input?.startTime, DEFAULT_REST_MODE_CONFIG.startTime),
    endTime: normalizeTimeString(input?.endTime, DEFAULT_REST_MODE_CONFIG.endTime),
    brightnessPercent: clampBrightnessPercent(input?.brightnessPercent ?? DEFAULT_REST_MODE_CONFIG.brightnessPercent),
    forceDarkMode: input?.forceDarkMode !== undefined ? Boolean(input.forceDarkMode) : DEFAULT_REST_MODE_CONFIG.forceDarkMode,
    warmFilterEnabled: input?.warmFilterEnabled !== undefined ? Boolean(input.warmFilterEnabled) : DEFAULT_REST_MODE_CONFIG.warmFilterEnabled,
    warmFilterIntensity: clampWarmIntensity(input?.warmFilterIntensity ?? (DEFAULT_REST_MODE_CONFIG.warmFilterIntensity ?? 22)),
    activeDays,
    pausedCycleKey: input?.pausedCycleKey || undefined,
    updatedAt: input?.updatedAt,
  };
}

/**
 * Checks whether `now` falls inside the [startTime, endTime) window.
 * Properly handles overnight intervals (e.g. 22:00 -> 06:30) and day-of-week filters.
 */
export function isTimeInRestWindow(
  now: Date,
  startTime: string,
  endTime: string,
  activeDays?: number[]
): boolean {
  const startMins = parseTimeToMinutes(startTime, 22 * 60);
  const endMins = parseTimeToMinutes(endTime, 6 * 60 + 30);

  if (startMins === endMins) {
    return false;
  }

  const currentMins = now.getHours() * 60 + now.getMinutes();
  const normalizedDays =
    Array.isArray(activeDays) && activeDays.length > 0 && activeDays.length < 7
      ? activeDays
      : null;

  const currentDay = now.getDay();

  // Overnight window (e.g., 22:00 to 06:30)
  if (startMins > endMins) {
    if (currentMins >= startMins) {
      return normalizedDays ? normalizedDays.includes(currentDay) : true;
    }
    if (currentMins < endMins) {
      // Early-morning portion belongs to the cycle that started yesterday evening
      const yesterdayDay = (currentDay + 6) % 7;
      return normalizedDays ? normalizedDays.includes(yesterdayDay) : true;
    }
    return false;
  }

  // Same-day window (e.g., 13:00 to 15:00)
  if (currentMins >= startMins && currentMins < endMins) {
    return normalizedDays ? normalizedDays.includes(currentDay) : true;
  }
  return false;
}

/**
 * Returns a deterministic date key for the active rest cycle so pauses/notifications
 * apply coherently across midnight for overnight windows.
 */
export function getRestCycleKey(now: Date, startTime: string, endTime: string): string {
  const startMins = parseTimeToMinutes(startTime, 22 * 60);
  const endMins = parseTimeToMinutes(endTime, 6 * 60 + 30);
  const currentMins = now.getHours() * 60 + now.getMinutes();

  if (startMins > endMins && currentMins < endMins) {
    const yesterday = new Date(now.getTime());
    yesterday.setDate(yesterday.getDate() - 1);
    return `${formatLocalDateKey(yesterday)}_${startTime}-${endTime}`;
  }

  return `${formatLocalDateKey(now)}_${startTime}-${endTime}`;
}

export function calculateRestWindowDurationLabel(startTime: string, endTime: string): string {
  const startMins = parseTimeToMinutes(startTime, 22 * 60);
  const endMins = parseTimeToMinutes(endTime, 6 * 60 + 30);
  let diff = endMins - startMins;
  if (diff <= 0) {
    diff += 24 * 60;
  }
  if (diff === 24 * 60) return '0h';
  const hours = Math.floor(diff / 60);
  const mins = diff % 60;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}min`;
}

export function evaluateRestModeState(
  rawConfig: RestModeConfig | null | undefined,
  now: Date = new Date(),
  previewActive = false
): RestModeEvaluation {
  const config = normalizeRestModeConfig(rawConfig);
  const cycleKey = getRestCycleKey(now, config.startTime, config.endTime);
  const inWindow = config.enabled
    ? isTimeInRestWindow(now, config.startTime, config.endTime, config.activeDays)
    : false;
  const isPausedForCycle = Boolean(config.pausedCycleKey && config.pausedCycleKey === cycleKey);
  const isScheduledActive = inWindow && !isPausedForCycle;
  const isEffectiveActive = previewActive || isScheduledActive;
  const brightnessPercent = clampBrightnessPercent(config.brightnessPercent);
  const warmIntensity = clampWarmIntensity(config.warmFilterIntensity ?? 22);

  const brightnessCssValue = isEffectiveActive
    ? (brightnessPercent / 100).toFixed(2)
    : '1';
  const warmOpacityCssValue =
    isEffectiveActive && config.warmFilterEnabled
      ? ((warmIntensity / 100) * 0.48).toFixed(3)
      : '0';

  return {
    isScheduledActive,
    isPausedForCycle,
    isEffectiveActive,
    cycleKey,
    brightnessPercent,
    brightnessCssValue,
    warmOpacityCssValue,
    durationLabel: calculateRestWindowDurationLabel(config.startTime, config.endTime),
  };
}

export function loadLocalRestModeConfig(): RestModeConfig {
  try {
    const raw = safeGet(REST_MODE_STORAGE_KEY);
    if (!raw) return normalizeRestModeConfig(DEFAULT_REST_MODE_CONFIG);
    return normalizeRestModeConfig(JSON.parse(raw));
  } catch {
    return normalizeRestModeConfig(DEFAULT_REST_MODE_CONFIG);
  }
}

export function saveLocalRestModeConfig(config: RestModeConfig): RestModeConfig {
  const normalized = normalizeRestModeConfig({
    ...config,
    updatedAt: config.updatedAt || new Date().toISOString(),
  });
  safeSet(REST_MODE_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function resolveRestModeConfig(profile?: UserProfile | null): RestModeConfig {
  const localConfig = loadLocalRestModeConfig();
  if (!profile?.restModeConfig) {
    return localConfig;
  }
  const profileConfig = normalizeRestModeConfig(profile.restModeConfig);
  if (localConfig.updatedAt && profileConfig.updatedAt) {
    return localConfig.updatedAt > profileConfig.updatedAt ? localConfig : profileConfig;
  }
  return profileConfig;
}

export function loadRestModeRuntimeState(): RestModeRuntimeState | null {
  try {
    const raw = safeGet(REST_MODE_RUNTIME_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as RestModeRuntimeState;
  } catch {
    return null;
  }
}

export function saveRestModeRuntimeState(state: RestModeRuntimeState | null): void {
  if (!state) {
    safeRemove(REST_MODE_RUNTIME_KEY);
    return;
  }
  safeSet(REST_MODE_RUNTIME_KEY, JSON.stringify(state));
}

export function applyRestModeVisualEffects(evaluation: RestModeEvaluation): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.restMode = evaluation.isEffectiveActive ? 'active' : 'inactive';
  root.style.setProperty('--rest-warm-opacity', evaluation.warmOpacityCssValue);

  if (evaluation.isEffectiveActive) {
    root.style.setProperty('--app-brightness', evaluation.brightnessCssValue);
  } else if (root.dataset.sleepWinddown !== 'active') {
    root.style.setProperty('--app-brightness', evaluation.brightnessCssValue);
  }
}
