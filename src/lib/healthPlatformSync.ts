import { GoogleAuthProvider, signInWithPopup, onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import { SleepLog, SleepQualityLabel } from '../types';
import { formatLocalDateKey, parseImportedSleepJson } from './sleepMonitorUtils';

export const GOOGLE_FIT_SCOPES = [
  'https://www.googleapis.com/auth/fitness.sleep.read',
  'https://www.googleapis.com/auth/fitness.activity.read',
  'https://www.googleapis.com/auth/fitness.heart_rate.read',
] as const;

// In-memory only OAuth access token (never stored in localStorage/sessionStorage)
let cachedGoogleFitToken: string | null = null;
let googleFitTokenExpiresAt = 0;

if (auth && typeof onAuthStateChanged === 'function') {
  try {
    onAuthStateChanged(auth, (user) => {
      if (!user) {
        cachedGoogleFitToken = null;
        googleFitTokenExpiresAt = 0;
      }
    });
  } catch {
    // Safe fallback in isolated unit test environments without full Auth instance
  }
}

export function getGoogleFitAccessToken(): string | null {
  if (!cachedGoogleFitToken) return null;
  if (Date.now() >= googleFitTokenExpiresAt) {
    cachedGoogleFitToken = null;
    return null;
  }
  return cachedGoogleFitToken;
}

export function clearGoogleFitAccessToken(): void {
  cachedGoogleFitToken = null;
  googleFitTokenExpiresAt = 0;
}

export function scoreToQualityLabel(durationHours: number, deepPlusRemRatio = 0.35): SleepQualityLabel {
  if (durationHours >= 7.5 && deepPlusRemRatio >= 0.35) return 'Excelente';
  if (durationHours >= 6.8) return 'Bom';
  if (durationHours >= 5.8) return 'Regular';
  if (durationHours >= 4.5) return 'Ruim';
  return 'Péssimo';
}

function toHHMM(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export interface GoogleFitSyncResult {
  logs: SleepLog[];
  connected: boolean;
  source: 'google_fit';
  syncedAt: string;
  message: string;
}

/**
 * Authenticates with Google OAuth (Fitness scopes) and fetches real sleep sessions
 * + sleep stage segments from the Google Fit REST API.
 */
export async function authorizeAndSyncGoogleFit(
  daysBack = 30,
  options?: { interactive?: boolean; accessTokenOverride?: string }
): Promise<GoogleFitSyncResult> {
  let token = options?.accessTokenOverride || getGoogleFitAccessToken();

  if (!token) {
    if (options?.interactive === false) {
      return {
        logs: [],
        connected: false,
        source: 'google_fit',
        syncedAt: new Date().toISOString(),
        message: 'Google Fit aguardando conexão do usuário.',
      };
    }

    const provider = new GoogleAuthProvider();
    for (const scope of GOOGLE_FIT_SCOPES) {
      provider.addScope(scope);
    }
    provider.setCustomParameters({ prompt: 'consent' });

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Não foi possível obter o token OAuth do Google Fit.');
    }
    token = credential.accessToken;
    cachedGoogleFitToken = token;
    googleFitTokenExpiresAt = Date.now() + 50 * 60 * 1000;
  }

  const end = new Date();
  const start = new Date(end.getTime() - daysBack * 86400000);

  const sessionsUrl =
    `https://www.googleapis.com/fitness/v1/users/me/sessions` +
    `?startTime=${encodeURIComponent(start.toISOString())}` +
    `&endTime=${encodeURIComponent(end.toISOString())}` +
    `&activityType=72`;

  const sessionsRes = await fetch(sessionsUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (sessionsRes.status === 401 || sessionsRes.status === 403) {
    clearGoogleFitAccessToken();
    throw new Error(
      'Permissão negada ou expirada no Google Fit. Verifique se a Fitness API está habilitada e reconecte.'
    );
  }

  if (!sessionsRes.ok) {
    throw new Error(`Erro ao consultar sessões do Google Fit (HTTP ${sessionsRes.status}).`);
  }

  const sessionsData = (await sessionsRes.json()) as {
    session?: Array<{
      id?: string;
      name?: string;
      description?: string;
      startTimeMillis?: string;
      endTimeMillis?: string;
      activityType?: number;
    }>;
  };

  // Fetch sleep segments aggregate (com.google.sleep.segment)
  const stageByDay = new Map<string, { deepMin: number; remMin: number; lightMin: number }>();
  try {
    const aggRes = await fetch(
      'https://www.googleapis.com/fitness/v1/users/me/dataset:aggregate',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          aggregateBy: [{ dataTypeName: 'com.google.sleep.segment' }],
          startTimeMillis: start.getTime(),
          endTimeMillis: end.getTime(),
        }),
      }
    );

    if (aggRes.ok) {
      const aggData = (await aggRes.json()) as any;
      const buckets = Array.isArray(aggData?.bucket) ? aggData.bucket : [];
      for (const bucket of buckets) {
        const datasets = Array.isArray(bucket?.dataset) ? bucket.dataset : [];
        for (const ds of datasets) {
          const points = Array.isArray(ds?.point) ? ds.point : [];
          for (const pt of points) {
            const stageVal = pt?.value?.[0]?.intVal;
            const sNs = Number(pt?.startTimeNanos || 0);
            const eNs = Number(pt?.endTimeNanos || 0);
            if (!sNs || !eNs || eNs <= sNs) continue;
            const mins = Math.round((eNs - sNs) / 1e9 / 60);
            const dayKey = formatLocalDateKey(new Date(Math.floor(eNs / 1e6)));
            const current = stageByDay.get(dayKey) || { deepMin: 0, remMin: 0, lightMin: 0 };
            if (stageVal === 5) current.deepMin += mins;
            else if (stageVal === 6) current.remMin += mins;
            else if (stageVal === 4 || stageVal === 2) current.lightMin += mins;
            stageByDay.set(dayKey, current);
          }
        }
      }
    }
  } catch {
    // Non-fatal if user device only records session totals without granular stages
  }

  const sessions = Array.isArray(sessionsData?.session) ? sessionsData.session : [];
  const logs: SleepLog[] = [];

  for (const s of sessions) {
    const sMs = Number(s.startTimeMillis || 0);
    const eMs = Number(s.endTimeMillis || 0);
    if (!sMs || !eMs || eMs <= sMs) continue;

    const startDate = new Date(sMs);
    const endDate = new Date(eMs);
    const durationHours = Number(((eMs - sMs) / 3600000).toFixed(1));
    if (durationHours < 0.5 || durationHours > 24) continue;

    const dayKey = formatLocalDateKey(endDate);
    const stages = stageByDay.get(dayKey);
    const totalStageMin = stages ? stages.deepMin + stages.remMin + stages.lightMin : 0;
    const ratio =
      totalStageMin > 0 && stages ? (stages.deepMin + stages.remMin) / totalStageMin : 0.35;

    logs.push({
      id: `gfit-${s.id || dayKey}`,
      date: endDate.toISOString(),
      durationHours,
      quality: scoreToQualityLabel(durationHours, ratio),
      bedtime: toHHMM(startDate),
      wakeTime: toHHMM(endDate),
      deepSleepMinutes: stages?.deepMin || undefined,
      remSleepMinutes: stages?.remMin || undefined,
      source: 'google_fit',
      notes: s.name ? `Google Fit: ${s.name}` : 'Sincronizado via Google Fit API',
    });
  }

  return {
    logs,
    connected: true,
    source: 'google_fit',
    syncedAt: new Date().toISOString(),
    message:
      logs.length > 0
        ? `${logs.length} sessões de sono sincronizadas do Google Fit.`
        : 'Conectado ao Google Fit, mas nenhuma sessão de sono foi encontrada nos últimos 30 dias.',
  };
}

/**
 * Parses official Apple Health export.xml (Saúde App -> Exportar Todos os Dados de Saúde)
 * extracting HKCategoryTypeIdentifierSleepAnalysis records into SleepLog entries.
 */
export function parseAppleHealthExportXml(xmlText: string): SleepLog[] {
  if (!xmlText || typeof xmlText !== 'string') return [];

  const recordRegex = /<Record\b[^>]*type="HKCategoryTypeIdentifierSleepAnalysis"[^>]*\/?>/gi;
  const matches = xmlText.match(recordRegex) || [];
  if (matches.length === 0) return [];

  const getAttr = (tag: string, name: string): string => {
    const m = tag.match(new RegExp(`${name}="([^"]*)"`, 'i'));
    return m ? m[1] : '';
  };

  interface DayBucket {
    startMs: number;
    endMs: number;
    asleepMs: number;
    deepMin: number;
    remMin: number;
  }

  const byDay = new Map<string, DayBucket>();

  for (const tag of matches) {
    const value = getAttr(tag, 'value');
    const startRaw = getAttr(tag, 'startDate');
    const endRaw = getAttr(tag, 'endDate');
    if (!startRaw || !endRaw) continue;

    // Skip awake / in-bed only markers when detailed asleep stages exist
    if (value.includes('Awake')) continue;

    const startDate = new Date(startRaw);
    const endDate = new Date(endRaw);
    const startMs = startDate.getTime();
    const endMs = endDate.getTime();
    if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) continue;

    const dayKey = formatLocalDateKey(endDate);
    const durMs = endMs - startMs;
    const durMin = Math.round(durMs / 60000);

    const existing = byDay.get(dayKey) || {
      startMs,
      endMs,
      asleepMs: 0,
      deepMin: 0,
      remMin: 0,
    };

    existing.startMs = Math.min(existing.startMs, startMs);
    existing.endMs = Math.max(existing.endMs, endMs);

    if (!value.includes('InBed') || existing.asleepMs === 0) {
      existing.asleepMs += durMs;
    }
    if (value.includes('AsleepDeep')) existing.deepMin += durMin;
    if (value.includes('AsleepREM')) existing.remMin += durMin;

    byDay.set(dayKey, existing);
  }

  const results: SleepLog[] = [];
  for (const [dayKey, b] of byDay.entries()) {
    const effectiveMs = b.asleepMs > 0 ? b.asleepMs : b.endMs - b.startMs;
    const durationHours = Number(Math.min(24, Math.max(0.5, effectiveMs / 3600000)).toFixed(1));
    const totalMin = durationHours * 60;
    const ratio = totalMin > 0 ? (b.deepMin + b.remMin) / totalMin : 0.35;

    results.push({
      id: `apple-xml-${dayKey}`,
      date: new Date(b.endMs).toISOString(),
      durationHours,
      quality: scoreToQualityLabel(durationHours, ratio),
      bedtime: toHHMM(new Date(b.startMs)),
      wakeTime: toHHMM(new Date(b.endMs)),
      deepSleepMinutes: b.deepMin || undefined,
      remSleepMinutes: b.remMin || undefined,
      source: 'apple_health',
      notes: 'Importado do Apple Health (XML oficial)',
    });
  }

  return results.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export interface AppleHealthSyncResult {
  logs: SleepLog[];
  connected: boolean;
  source: 'apple_health';
  channel: 'ios_native_bridge' | 'cloud_webhook' | 'unavailable_on_browser';
  syncedAt: string;
  message: string;
}

/**
 * Attempts real Apple Health synchronization via:
 * 1) Native iOS HealthKit WebKit bridge (if running inside Capacitor / WKWebView wrapper), OR
 * 2) Authenticated NutriAI Apple Health webhook inbox (/api/health-sync/apple-health) populated by iOS Shortcuts / Health Auto Export.
 */
export async function syncAppleHealthSleep(): Promise<AppleHealthSyncResult> {
  // 1. Check native iOS WKWebView / Capacitor bridge
  if (typeof window !== 'undefined') {
    const w = window as any;
    if (typeof w.NutriHealthKit?.fetchSleepSamples === 'function') {
      const rawSamples = await w.NutriHealthKit.fetchSleepSamples(30);
      const parsed = parseImportedSleepJson(JSON.stringify(rawSamples || []), 'apple_health');
      return {
        logs: parsed,
        connected: true,
        source: 'apple_health',
        channel: 'ios_native_bridge',
        syncedAt: new Date().toISOString(),
        message:
          parsed.length > 0
            ? `${parsed.length} registros sincronizados diretamente do Apple HealthKit.`
            : 'Apple HealthKit conectado, sem novos registros de sono.',
      };
    }
  }

  // 2. Pull any real Apple Health samples pushed via iOS Shortcuts / Health Auto Export webhook
  const currentUser = auth?.currentUser as any;
  if (currentUser && typeof currentUser.getIdToken === 'function') {
    try {
      const token = await currentUser.getIdToken();
      if (token && token !== 'mock-guest-token') {
        const res = await fetch('/api/health-sync/apple-health', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { logs?: any[] };
          const serverLogs = Array.isArray(data?.logs)
            ? parseImportedSleepJson(JSON.stringify(data.logs), 'apple_health')
            : [];
          if (serverLogs.length > 0) {
            return {
              logs: serverLogs,
              connected: true,
              source: 'apple_health',
              channel: 'cloud_webhook',
              syncedAt: new Date().toISOString(),
              message: `${serverLogs.length} registros sincronizados do Apple Health via automação iOS.`,
            };
          }
          return {
            logs: [],
            connected: false,
            source: 'apple_health',
            channel: 'cloud_webhook',
            syncedAt: new Date().toISOString(),
            message:
              'Nenhum dado recebido do Apple Health ainda. Envie pelo app Atalhos/Health Auto Export ou importe o arquivo XML/JSON do app Saúde.',
          };
        }
      }
    } catch {
      // Fallback below
    }
  }

  return {
    logs: [],
    connected: false,
    source: 'apple_health',
    channel: 'unavailable_on_browser',
    syncedAt: new Date().toISOString(),
    message:
      'Navegadores web não acessam o Apple HealthKit diretamente. Faça login e use o webhook do iOS Atalhos ou importe o arquivo XML/JSON do app Saúde.',
  };
}
