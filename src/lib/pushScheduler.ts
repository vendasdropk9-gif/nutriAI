/**
 * NutriAI - Push Notifications & Service Worker Scheduler Client
 * Comunicação entre a interface React e o Service Worker para agendamento de refeições e desafios
 */

import {
  UserProfile,
  MealNotificationTimes,
  MealReminderSlotKey,
  MealReminderCustomSetting,
  MealRemindersConfigMap,
  WaterPushPhase,
  WaterPushScheduleConfig,
  WaterPushScheduleSlot,
  NutritionalTipScheduleConfig,
} from '../types';
import { safeGet, safeSet } from './storage';
import { playSfx, vibrate } from './sensory';
import { auth, db, doc, setDoc } from './firebase';
import {
  computeCircadianWaterSchedule,
  resolveWaterPushConfig,
  resolveSolarWindow,
  findDueWaterSlot,
  PHASE_LABELS,
} from './waterPushScheduler';
import { getActiveLocale } from './formatters';

export {
  computeCircadianWaterSchedule,
  resolveWaterPushConfig,
  resolveSolarWindow,
  findDueWaterSlot,
  PHASE_LABELS,
};

export const DEFAULT_MEAL_TIMES: Required<MealNotificationTimes> = {
  breakfast: '08:00',
  morningSnack: '10:30',
  lunch: '12:30',
  afternoonSnack: '16:30',
  dinner: '20:00',
  supper: '22:00'
};

export const DEFAULT_CHALLENGE_TIMES = {
  morningReminder: '09:00',
  eveningReview: '19:00'
};

const DAYS_OF_WEEK = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado'
];

export const MEAL_REMINDER_METADATA: Array<{
  key: MealReminderSlotKey;
  label: string;
  labelEn: string;
  planKey: 'breakfast' | 'lunch' | 'snack' | 'dinner';
  defaultTime: string;
  defaultTip: string;
  defaultTipEn: string;
}> = [
  {
    key: 'breakfast',
    label: 'Café da Manhã',
    labelEn: 'Breakfast',
    planKey: 'breakfast',
    defaultTime: DEFAULT_MEAL_TIMES.breakfast,
    defaultTip: 'Comece o dia com energia, fibras e boas fontes de proteína!',
    defaultTipEn: 'Start your day with energy, fiber, and great protein sources!',
  },
  {
    key: 'morningSnack',
    label: 'Lanche da Manhã',
    labelEn: 'Morning Snack',
    planKey: 'snack',
    defaultTime: DEFAULT_MEAL_TIMES.morningSnack,
    defaultTip: 'Momento para uma fruta fresca, castanhas ou um iogurte natural.',
    defaultTipEn: 'Time for fresh fruit, nuts, or plain yogurt.',
  },
  {
    key: 'lunch',
    label: 'Almoço',
    labelEn: 'Lunch',
    planKey: 'lunch',
    defaultTime: DEFAULT_MEAL_TIMES.lunch,
    defaultTip: 'Prato colorido com vegetais, carboidratos complexos e proteínas magras.',
    defaultTipEn: 'Colorful plate with vegetables, complex carbs, and lean proteins.',
  },
  {
    key: 'afternoonSnack',
    label: 'Lanche da Tarde',
    labelEn: 'Afternoon Snack',
    planKey: 'snack',
    defaultTime: DEFAULT_MEAL_TIMES.afternoonSnack,
    defaultTip: 'Evite picos de fome antes do jantar com um lanche equilibrado.',
    defaultTipEn: 'Avoid hunger spikes before dinner with a balanced snack.',
  },
  {
    key: 'dinner',
    label: 'Jantar',
    labelEn: 'Dinner',
    planKey: 'dinner',
    defaultTime: DEFAULT_MEAL_TIMES.dinner,
    defaultTip: 'Refeição leve e aconchegante para preparar uma noite de descanso.',
    defaultTipEn: 'Light, comforting meal to prepare for a restful night.',
  },
  {
    key: 'supper',
    label: 'Ceia',
    labelEn: 'Supper',
    planKey: 'snack',
    defaultTime: DEFAULT_MEAL_TIMES.supper,
    defaultTip: 'Um chá calmante de camomila ou melissa para otimizar a regeneração.',
    defaultTipEn: 'A calming chamomile or lemon balm tea to support overnight recovery.',
  },
];

export interface ScheduledMealPayload {
  id: string;
  label: string;
  time: string;
  enabled?: boolean;
  prepTime?: string;
  leadMinutes?: number;
  recipeName?: string;
  customMessage?: string;
  defaultTip: string;
}

export interface ScheduledChallengePayload {
  id: string;
  title: string;
  time: string;
  body: string;
}

export interface ScheduledExercisePayload {
  id: string;
  title: string;
  time: string;
  category?: string;
  exerciseId?: string;
  body: string;
}

export interface ScheduledWaterPayload {
  id: string;
  time: string;
  phase: WaterPushPhase;
  title: string;
  body: string;
  targetMl: number;
}

export interface NotificationSchedulePayload {
  mealAlertsEnabled: boolean;
  mealPrepAlertsEnabled?: boolean;
  exerciseAlertsEnabled?: boolean;
  challengeAlertsEnabled: boolean;
  waterAlertsEnabled?: boolean;
  prepLeadTimeMinutes?: number;
  meals: ScheduledMealPayload[];
  exercises?: ScheduledExercisePayload[];
  challenges: ScheduledChallengePayload[];
  waterSchedule?: ScheduledWaterPayload[];
  waterPushConfig?: WaterPushScheduleConfig;
  nutritionalTipSchedule?: NutritionalTipScheduleConfig;
}

/**
 * Retorna o status de permissão de notificações do navegador
 */
export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * Solicita permissão ao usuário para envio de notificações push nativas
 */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    console.warn('[PushScheduler] API de Notificações não suportada no navegador');
    return 'denied';
  }

  try {
    const permission = await Notification.requestPermission();
    return permission;
  } catch (err) {
    console.warn('[PushScheduler] Falha ao solicitar permissão de notificações:', err);
    return 'default';
  }
}

/**
 * Calcula o horário de alerta antecipado para quando a refeição estiver prestes a começar
 */
export function calculatePreMealTime(timeStr: string, leadMinutes: number = 15): string {
  try {
    const [h, m] = timeStr.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return timeStr;
    let totalMins = h * 60 + m - leadMinutes;
    if (totalMins < 0) totalMins += 24 * 60;
    const newH = Math.floor(totalMins / 60) % 24;
    const newM = totalMins % 60;
    return `${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`;
  } catch {
    return timeStr;
  }
}

/**
 * Resolve se os lembretes globais de refeição estão ativados
 */
export function resolveMealRemindersGlobalEnabled(profile: UserProfile | null): boolean {
  const localFlag = safeGet('nutri-meal-reminders');
  if (profile?.mealRemindersEnabled !== undefined) {
    return profile.mealRemindersEnabled !== false && localFlag !== 'false';
  }
  return localFlag !== 'false';
}

/**
 * Resolve a configuração detalhada (horário, ativo, antecedência, nota) de cada refeição do dia
 */
export function resolveMealRemindersConfig(profile: UserProfile | null): MealRemindersConfigMap {
  let storedMap: Partial<MealRemindersConfigMap> = {};
  try {
    const raw = safeGet('nutri-meal-reminders-config');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        storedMap = parsed;
      }
    }
  } catch {
    // Ignore malformed localStorage cache
  }

  const resolved = {} as MealRemindersConfigMap;
  for (const meta of MEAL_REMINDER_METADATA) {
    const profileCfg = profile?.mealRemindersConfig?.[meta.key];
    const localCfg = storedMap?.[meta.key];
    const time =
      profileCfg?.time ||
      profile?.mealNotificationTimes?.[meta.key] ||
      localCfg?.time ||
      safeGet(`nutri-meal-time-${meta.key}`) ||
      meta.defaultTime;

    const enabled =
      profileCfg?.enabled ?? localCfg?.enabled ?? true;

    const leadMinutesRaw =
      profileCfg?.leadMinutes ?? localCfg?.leadMinutes ?? 15;
    const leadMinutes = Number.isFinite(Number(leadMinutesRaw))
      ? Math.max(0, Math.min(120, Number(leadMinutesRaw)))
      : 15;

    const customMessage =
      profileCfg?.customMessage ?? localCfg?.customMessage ?? '';

    const entry: MealReminderCustomSetting = {
      enabled: Boolean(enabled),
      time,
      leadMinutes,
      customMessage,
    };
    resolved[meta.key] = entry;
  }

  return resolved;
}

/**
 * Salva configurações personalizadas de lembretes por refeição no localStorage, perfil/Firestore e Service Worker
 */
export async function saveMealRemindersConfig(
  config: MealRemindersConfigMap,
  globalEnabled: boolean,
  profile: UserProfile | null,
  onUpdateProfile?: (updater: ((prev: UserProfile | null) => UserProfile | null) | UserProfile) => void
): Promise<void> {
  safeSet('nutri-meal-reminders', String(globalEnabled));
  safeSet('nutri-meal-reminders-config', JSON.stringify(config));

  const mealTimes: MealNotificationTimes = {};
  for (const meta of MEAL_REMINDER_METADATA) {
    const item = config[meta.key];
    if (item?.time) {
      mealTimes[meta.key] = item.time;
      safeSet(`nutri-meal-time-${meta.key}`, item.time);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('nutri:meal-reminders-updated', {
        detail: { globalEnabled, config, mealNotificationTimes: mealTimes },
      })
    );
  }

  const nextProfile: UserProfile | null = profile
    ? {
        ...profile,
        mealRemindersEnabled: globalEnabled,
        mealNotificationTimes: {
          ...(profile.mealNotificationTimes || {}),
          ...mealTimes,
        },
        mealRemindersConfig: config,
      }
    : null;

  if (onUpdateProfile) {
    try {
      onUpdateProfile((prev) =>
        prev
          ? {
              ...prev,
              mealRemindersEnabled: globalEnabled,
              mealNotificationTimes: {
                ...(prev.mealNotificationTimes || {}),
                ...mealTimes,
              },
              mealRemindersConfig: config,
            }
          : nextProfile
      );
    } catch {
      // Ignore callback error
    }
  } else {
    try {
      const uid = auth?.currentUser?.uid || profile?.id;
      if (auth?.currentUser && uid) {
        await setDoc(
          doc(db, 'users', uid),
          {
            mealRemindersEnabled: globalEnabled,
            mealNotificationTimes: mealTimes,
            mealRemindersConfig: config,
          },
          { merge: true }
        );
      }
    } catch (err) {
      console.warn('[PushScheduler] Aviso ao persistir lembretes de refeição no Firestore:', err);
    }
  }

  await syncSchedulesToServiceWorker(nextProfile || profile);
}

/**
 * Constrói o payload completo de agendamento com base nas preferências do perfil do usuário
 */
export function buildSchedulePayload(profile: UserProfile | null): NotificationSchedulePayload {
  const mealConfig = resolveMealRemindersConfig(profile);
  const mealAlertsEnabled = resolveMealRemindersGlobalEnabled(profile);
  const challengeAlertsEnabled = profile?.challengeRemindersEnabled !== false && safeGet('nutri-challenge-reminders') !== 'false';

  const isEn = getActiveLocale().startsWith('en');

  // Obter receita planejada para hoje, se houver
  const now = new Date();
  const currentDayName = DAYS_OF_WEEK[now.getDay()];
  const todayMeals = profile?.mealPlan?.[currentDayName]?.meals;

  const meals: ScheduledMealPayload[] = MEAL_REMINDER_METADATA.map((meta) => {
    const cfg = mealConfig[meta.key];
    const recipe = (todayMeals as any)?.[meta.planKey];
    const lead = cfg?.leadMinutes ?? 15;
    return {
      id: meta.key,
      label: isEn ? meta.labelEn : meta.label,
      time: cfg?.time || meta.defaultTime,
      enabled: cfg?.enabled !== false,
      prepTime: lead > 0 ? calculatePreMealTime(cfg?.time || meta.defaultTime, lead) : cfg?.time || meta.defaultTime,
      leadMinutes: lead,
      recipeName: recipe?.name || recipe?.title,
      customMessage: cfg?.customMessage?.trim() || undefined,
      defaultTip: isEn ? meta.defaultTipEn : meta.defaultTip,
    };
  });

  // Desafios
  const morningChallengeTime = profile?.challengeReminderTime || safeGet('nutri-challenge-time-morning') || DEFAULT_CHALLENGE_TIMES.morningReminder;
  const eveningChallengeTime = profile?.challengeReviewTime || safeGet('nutri-challenge-time-evening') || DEFAULT_CHALLENGE_TIMES.eveningReview;

  // Personalizar texto com desafios ativos se houver
  const activeChallenges = profile?.weeklyChallenges?.filter(c => !c.completed) || [];
  const primaryChallenge = activeChallenges[0];

  const challengeMorningBody = isEn
    ? (primaryChallenge
        ? `Active challenge: "${primaryChallenge.title}". Progress: ${primaryChallenge.current}/${primaryChallenge.target}! Earn ${primaryChallenge.rewardPoints} points!`
        : "Today's hydration, protein, and workout challenges are ready. Go hit your goal!")
    : (primaryChallenge
        ? `Desafio ativo: "${primaryChallenge.title}". Seu progresso: ${primaryChallenge.current}/${primaryChallenge.target}! Vamos conquistar os ${primaryChallenge.rewardPoints} pontos!`
        : 'Seus desafios de hidratação, proteínas e treinos de hoje estão disponíveis. Venha bater sua meta!');

  const challengeEveningBody = isEn
    ? (primaryChallenge
        ? `How were your habits today? Log your meals and finish the "${primaryChallenge.title}" challenge to keep your streak!`
        : 'Review your nutrition goals and daily water logs before resting!')
    : (primaryChallenge
        ? `Como foram seus hábitos hoje? Registre sua alimentação e conclua o desafio "${primaryChallenge.title}" para manter seu streak!`
        : 'Revise suas metas nutricionais e registros de água do dia antes de descansar!');

  const challenges: ScheduledChallengePayload[] = [
    {
      id: 'morning-challenge',
      title: isEn ? 'NutriAI Challenge of the Day 🎯' : 'Desafio do Dia NutriAI 🎯',
      time: morningChallengeTime,
      body: challengeMorningBody
    },
    {
      id: 'evening-review',
      title: isEn ? 'Evening Goal Review 🏆' : 'Revisão Noturna de Metas 🏆',
      time: eveningChallengeTime,
      body: challengeEveningBody
    }
  ];

  const waterComputed = computeCircadianWaterSchedule(profile);
  const waterSchedule: ScheduledWaterPayload[] = waterComputed.slots.map((slot: WaterPushScheduleSlot) => ({
    id: slot.id,
    time: slot.time,
    phase: slot.phase,
    title: slot.title,
    body: slot.message,
    targetMl: slot.targetMl,
  }));

  const nutritionalTipSchedule = resolveNutritionalTipScheduleConfig(profile);

  return {
    mealAlertsEnabled,
    mealPrepAlertsEnabled: true,
    prepLeadTimeMinutes: 15,
    challengeAlertsEnabled,
    waterAlertsEnabled: waterComputed.config.enabled,
    meals,
    challenges,
    waterSchedule,
    waterPushConfig: waterComputed.config,
    nutritionalTipSchedule,
  };
}

/**
 * Envia as regras de agendamento para o Service Worker ativo via postMessage
 */
export async function syncSchedulesToServiceWorker(profile: UserProfile | null): Promise<boolean> {
  const payload = buildSchedulePayload(profile);

  // Armazena no localStorage como redundância local
  safeSet('nutri-notification-schedules', JSON.stringify(payload));

  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    if (registration && registration.active) {
      // Registra Periodic Background Sync se suportado pelo navegador
      if ('periodicSync' in registration) {
        try {
          await (registration as any).periodicSync.register('nutriai-periodic-alerts', {
            minInterval: 15 * 60 * 1000 // 15 minutos
          });
        } catch (syncErr) {
          // Normal em navegadores sem permissão explícita de PWA instalada
        }
      }

      registration.active.postMessage({
        type: 'SCHEDULE_NOTIFICATIONS',
        payload
      });
      console.log('[PushScheduler] Agendamento enviado ao Service Worker ativo:', payload);
      return true;
    } else if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'SCHEDULE_NOTIFICATIONS',
        payload
      });
      return true;
    }
  } catch (err) {
    console.warn('[PushScheduler] Falha ao comunicar com o Service Worker:', err);
  }

  return false;
}

/**
 * Dispara uma notificação nativa imediata de teste utilizando o Service Worker
 */
export async function triggerNativeTestNotification(
  title?: string,
  body?: string
): Promise<boolean> {
  const isEn = getActiveLocale().startsWith('en');
  const resolvedTitle = title || (isEn ? 'NutriAI - Native Notification Test 🥗' : 'NutriAI - Teste de Notificação Nativa 🥗');
  const resolvedBody = body || (isEn ? 'Your meal and challenge alerts are working smoothly via Service Worker!' : 'Seus alertas de refeições e desafios estão funcionando perfeitamente via Service Worker!');

  // Solicita permissão se ainda não foi decidida
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return false;
  }

  playSfx('notification');
  vibrate([100, 50, 150]);

  // Tenta via Service Worker Registration (Push nativo em background)
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration && registration.showNotification) {
        await registration.showNotification(resolvedTitle, {
          body: resolvedBody,
          icon: '/pwa-192x192.png',
          badge: '/icon-192.png',
          vibrate: [200, 100, 200],
          tag: `test-manual-${Date.now()}`,
          data: { url: '/?tab=profile', test: true },
          actions: [
            { action: 'open', title: isEn ? 'Open App' : 'Abrir App' },
            { action: 'dismiss', title: isEn ? 'Close' : 'Fechar' }
          ]
        } as any);

        // Envia também para o Service Worker atualizar seu ciclo
        if (registration.active) {
          registration.active.postMessage({
            type: 'TEST_PUSH_NOTIFICATION',
            payload: { title: resolvedTitle, body: resolvedBody }
          });
        }
        return true;
      }
    } catch (swErr) {
      console.warn('[PushScheduler] Fallback de notificação fora do Service Worker:', swErr);
    }
  }

  // Fallback padrão se Service Worker indisponível
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(resolvedTitle, {
        body: resolvedBody,
        icon: '/pwa-192x192.png'
      });
      return true;
    } catch (e) {
      console.warn('[PushScheduler] Fallback Notification falhou:', e);
    }
  }

  return false;
}

/**
 * Dispara notificação push nativa quando uma refeição planejada estiver prestes a começar
 */
export async function triggerUpcomingMealNotification(
  mealLabel?: string,
  timeStr: string = '12:30',
  recipeName?: string,
  leadMinutes: number = 15,
  customMessage?: string
): Promise<boolean> {
  const isEn = getActiveLocale().startsWith('en');
  const resolvedLabel = mealLabel || (isEn ? 'Lunch' : 'Almoço');

  // Solicita permissão se ainda não foi decidida
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return false;
  } else if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
    return false;
  }

  playSfx('notification');
  vibrate([100, 60, 150]);

  const title = isEn
    ? (leadMinutes > 0
        ? `🥗 ${resolvedLabel} Reminder (${timeStr})`
        : `🍲 Time for ${resolvedLabel}! (${timeStr})`)
    : (leadMinutes > 0
        ? `🥗 Lembrete de ${resolvedLabel} (${timeStr})`
        : `🍲 Hora do ${resolvedLabel}! (${timeStr})`);
  const baseBody = isEn
    ? (recipeName
        ? `Planned meal: "${recipeName}" at ${timeStr}${leadMinutes > 0 ? ` (in ${leadMinutes} min)` : ''}.`
        : `Your ${resolvedLabel.toLowerCase()} is scheduled for ${timeStr}${leadMinutes > 0 ? ` (in ${leadMinutes} minutes)` : ''}.`)
    : (recipeName
        ? `Refeição planejada: "${recipeName}" às ${timeStr}${leadMinutes > 0 ? ` (em ${leadMinutes} min)` : ''}.`
        : `Seu ${resolvedLabel.toLowerCase()} está agendado para às ${timeStr}${leadMinutes > 0 ? ` (em ${leadMinutes} minutos)` : ''}.`);
  const body = customMessage ? `${baseBody} · ${customMessage}` : baseBody;

  // Tenta via Service Worker Registration (Push nativo em background)
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration && registration.showNotification) {
        await registration.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/icon-192.png',
          vibrate: [200, 100, 200],
          tag: `upcoming-meal-${Date.now()}`,
          data: { url: '/?tab=plan', type: 'meal_upcoming' },
          actions: [
            { action: 'open_plan', title: isEn ? 'View Meal Plan 🥗' : 'Ver Cardápio 🥗' },
            { action: 'dismiss', title: isEn ? 'Close' : 'Fechar' }
          ]
        } as any);

        if (registration.active) {
          registration.active.postMessage({
            type: 'TEST_PUSH_NOTIFICATION',
            payload: { title, body }
          });
        }
        return true;
      }
    } catch (swErr) {
      console.warn('[PushScheduler] SW fallback:', swErr);
    }
  }

  // Fallback padrão se Service Worker indisponível
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png'
      });
      return true;
    } catch (e) {
      console.warn('[PushScheduler] Fallback Notification falhou:', e);
    }
  }

  return false;
}

/**
 * Dispara notificação push nativa de hidratação sincronizada com o ritmo circadiano
 */
export async function triggerWaterIntakePushNotification(
  title?: string,
  body?: string,
  targetMl: number = 250,
  phase: WaterPushPhase = 'active_day',
  tagSuffix?: string
): Promise<boolean> {
  const isEn = getActiveLocale().startsWith('en');
  const resolvedTitle = title || (isEn ? '💧 Time to Drink Water!' : '💧 Hora de Beber Água!');
  const resolvedBody = body || (isEn ? 'Keep your metabolism and energy balanced with 250ml of water.' : 'Mantenha seu metabolismo e energia equilibrados com 250ml de água.');

  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return false;
    } catch {
      return false;
    }
  } else if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
    return false;
  }

  playSfx('crystal');
  vibrate([100, 50, 100]);

  const tag = `water-circadian-${phase}-${tagSuffix || Date.now()}`;

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration && registration.showNotification) {
        await registration.showNotification(resolvedTitle, {
          body: resolvedBody,
          icon: '/pwa-192x192.png',
          badge: '/icon-192.png',
          vibrate: [120, 60, 120],
          tag,
          renotify: true,
          data: {
            url: '/?tab=habits',
            type: 'water_circadian',
            targetMl,
            phase,
          },
          actions: [
            { action: 'open_water', title: isEn ? `Log ${targetMl}ml 💧` : `Registrar ${targetMl}ml 💧` },
            { action: 'dismiss', title: isEn ? 'Later' : 'Mais tarde' },
          ],
        } as any);
        return true;
      }
    } catch (swErr) {
      console.warn('[PushScheduler] Fallback de hidratação fora do Service Worker:', swErr);
    }
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(resolvedTitle, {
        body: resolvedBody,
        icon: '/pwa-192x192.png',
        tag,
      });
      return true;
    } catch (e) {
      console.warn('[PushScheduler] Fallback Water Notification falhou:', e);
    }
  }

  return false;
}

/**
 * Persiste o estado atual da Demonstração Inteligente no Service Worker / IndexedDB offline
 */
export async function persistDemonstracaoStateOffline(demoState: any): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    if (registration && registration.active) {
      registration.active.postMessage({
        type: 'PERSIST_DEMO_STATE',
        payload: demoState
      });
      return true;
    } else if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'PERSIST_DEMO_STATE',
        payload: demoState
      });
      return true;
    }
  } catch (err) {
    console.warn('[PushScheduler] Falha ao persistir estado da Demonstração Inteligente no SW:', err);
  }
  return false;
}

/**
 * Cacheia metadados de exercícios biomecânicos para demonstração offline
 */
export async function cacheExercisesOffline(exercises: any[]): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    if (registration && registration.active) {
      registration.active.postMessage({
        type: 'CACHE_EXERCISES_OFFLINE',
        payload: { exercises }
      });
      return true;
    }
  } catch (err) {
    console.warn('[PushScheduler] Falha ao enviar exercícios para cache offline:', err);
  }
  return false;
}

/**
 * Registra a conclusão de uma série ou treino offline para sync posterior
 */
export async function logOfflineWorkoutToSW(workoutData: any): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    if (registration && registration.active) {
      registration.active.postMessage({
        type: 'LOG_OFFLINE_WORKOUT',
        payload: workoutData
      });
      return true;
    }
  } catch (err) {
    console.warn('[PushScheduler] Falha ao registrar treino offline no SW:', err);
  }
  return false;
}

/**
 * Resolve a configuração de lembrete diário de Dica Nutricional do usuário
 */
export function resolveNutritionalTipScheduleConfig(
  profile: UserProfile | null
): NutritionalTipScheduleConfig {
  const defaultConfig: NutritionalTipScheduleConfig = {
    enabled: false,
    time: '09:00',
    pushEnabled: true,
    customNote: '',
  };

  if (profile?.nutritionalTipSchedule) {
    return {
      ...defaultConfig,
      ...profile.nutritionalTipSchedule,
      time: profile.nutritionalTipSchedule.time || '09:00',
    };
  }

  try {
    const saved = safeGet('nutri-daily-tip-schedule');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        return {
          ...defaultConfig,
          ...parsed,
          time: parsed.time || '09:00',
        };
      }
    }
  } catch {
    // Ignore malformed localStorage cache
  }

  return defaultConfig;
}

/**
 * Dispara notificação push nativa da Dica Nutricional Diária
 */
export async function triggerNutritionalTipPushNotification(
  title?: string,
  body?: string,
  tagSuffix?: string
): Promise<boolean> {
  const isEn = getActiveLocale().startsWith('en');
  const resolvedTitle = title || (isEn ? '💡 NutriAI Daily Nutrition Tip' : '💡 Dica Nutricional do Dia NutriAI');
  const resolvedBody = body || (isEn ? 'Check your personalized macronutrient recommendation to optimize your results today!' : 'Confira sua recomendação personalizada de macronutrientes para otimizar seus resultados hoje!');

  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return false;
    } catch {
      return false;
    }
  } else if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
    return false;
  }

  playSfx('notification');
  vibrate([100, 60, 120]);

  const tag = `daily-nutritional-tip-${tagSuffix || Date.now()}`;

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration && registration.showNotification) {
        await registration.showNotification(resolvedTitle, {
          body: resolvedBody,
          icon: '/pwa-192x192.png',
          badge: '/icon-192.png',
          vibrate: [140, 70, 140],
          tag,
          renotify: true,
          data: {
            url: '/?tab=assistant360',
            type: 'daily_nutritional_tip',
          },
          actions: [
            { action: 'open_tip', title: isEn ? 'View Nutrition Tip 💡' : 'Ver Dica Nutricional 💡' },
            { action: 'dismiss', title: isEn ? 'Close' : 'Fechar' },
          ],
        } as any);
        return true;
      }
    } catch (swErr) {
      console.warn('[PushScheduler] Fallback de dica nutricional fora do Service Worker:', swErr);
    }
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(resolvedTitle, {
        body: resolvedBody,
        icon: '/pwa-192x192.png',
        tag,
      });
      return true;
    } catch (e) {
      console.warn('[PushScheduler] Fallback Notification de dica nutricional falhou:', e);
    }
  }

  return false;
}

/**
 * Dispara notificação push matinal lembrando o usuário de registrar a qualidade do sono
 */
export async function triggerMorningSleepQualityNotification(
  title?: string,
  body?: string,
  tagSuffix?: string
): Promise<boolean> {
  const isEn = getActiveLocale().startsWith('en');
  const resolvedTitle = title || (isEn ? '☀️ Good morning! How did you sleep?' : '☀️ Bom dia! Como você dormiu?');
  const resolvedBody = body || (isEn ? 'Log your sleep quality and duration now in the NutriAI Sleep Monitor.' : 'Registre agora a qualidade e duração do seu sono no Monitor de Sono NutriAI.');

  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return false;
    } catch {
      return false;
    }
  } else if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
    return false;
  }

  playSfx('notification');
  vibrate([100, 60, 120]);

  const tag = `morning-sleep-reminder-${tagSuffix || Date.now()}`;

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration && registration.showNotification) {
        await registration.showNotification(resolvedTitle, {
          body: resolvedBody,
          icon: '/pwa-192x192.png',
          badge: '/icon-192.png',
          vibrate: [120, 60, 120],
          tag,
          renotify: true,
          data: {
            url: '/?tab=habits',
            type: 'morning_sleep_reminder',
          },
          actions: [
            { action: 'log_sleep', title: isEn ? 'Log Sleep 🌙' : 'Registrar Sono 🌙' },
            { action: 'dismiss', title: isEn ? 'Later' : 'Depois' },
          ],
        } as any);
        return true;
      }
    } catch (swErr) {
      console.warn('[PushScheduler] Fallback de lembrete de sono fora do Service Worker:', swErr);
    }
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(resolvedTitle, {
        body: resolvedBody,
        icon: '/pwa-192x192.png',
        tag,
      });
      return true;
    } catch (e) {
      console.warn('[PushScheduler] Fallback Notification de sono falhou:', e);
    }
  }

  return false;
}

/**
 * Dispara notificação para o horário de preparação para dormir sugerindo atividades relaxantes
 */
export async function triggerSleepWindDownNotification(
  title?: string,
  body?: string,
  tagSuffix?: string
): Promise<boolean> {
  const isEn = getActiveLocale().startsWith('en');
  const resolvedTitle = title || (isEn ? '🌙 Sleep Wind-Down Time' : '🌙 Hora da Preparação para Dormir');
  const resolvedBody = body || (isEn ? 'Wind down now: try guided meditation or light reading while screen brightness gently dims.' : 'Desacelere agora: experimente meditação guiada ou leitura leve enquanto o brilho da tela reduz suavemente.');

  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return false;
    } catch {
      return false;
    }
  } else if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
    return false;
  }

  playSfx('crystal');
  vibrate([80, 40, 80]);

  const tag = `sleep-winddown-${tagSuffix || Date.now()}`;

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration && registration.showNotification) {
        await registration.showNotification(resolvedTitle, {
          body: resolvedBody,
          icon: '/pwa-192x192.png',
          badge: '/icon-192.png',
          vibrate: [80, 40, 80],
          tag,
          renotify: true,
          data: {
            url: '/?tab=habits',
            type: 'sleep_winddown',
          },
          actions: [
            { action: 'open_sleep_monitor', title: isEn ? 'View Activities 🌙' : 'Ver Atividades 🌙' },
            { action: 'dismiss', title: isEn ? 'Not now' : 'Agora não' },
          ],
        } as any);
        return true;
      }
    } catch (swErr) {
      console.warn('[PushScheduler] Fallback de preparação para dormir fora do Service Worker:', swErr);
    }
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(resolvedTitle, {
        body: resolvedBody,
        icon: '/pwa-192x192.png',
        tag,
      });
      return true;
    } catch (e) {
      console.warn('[PushScheduler] Fallback Notification de preparação para dormir falhou:', e);
    }
  }

  return false;
}



