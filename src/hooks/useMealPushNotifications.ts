import { useEffect, useRef } from 'react';
import { UserProfile } from '../types';
import { 
  syncSchedulesToServiceWorker, 
  buildSchedulePayload, 
  DEFAULT_MEAL_TIMES, 
  DEFAULT_CHALLENGE_TIMES 
} from '../lib/pushScheduler';
import { playSfx, vibrate } from '../lib/sensory';
import { analyzeSmartHydration } from '../lib/smartHydrationEngine';
import { safeGet } from '../lib/storage';
import { DEFAULT_WEEKLY_PLAN } from '../components/PersonalTrainer';
import { getActiveLocale } from '../lib/formatters';
import { localizeWorkoutDay } from '../lib/i18nHelpers';

const PROACTIVE_TIPS_PT = [
  "Você bebeu pouca água hoje. Que tal um copo fresco agora?",
  "Sua ingestão de proteínas está abaixo da meta do dia.",
  "Que tal uma caminhada de 20 minutos para acelerar o metabolismo?",
  "Há frutas na sua geladeira que podem estragar em breve."
];

const PROACTIVE_TIPS_EN = [
  "You've had little water today. How about a fresh glass now?",
  "Your protein intake is below your daily target.",
  "How about a 20-minute walk to boost your metabolism?",
  "There are fruits in your fridge that may expire soon."
];

export function useMealPushNotifications(
  profile: UserProfile | null, 
  addNotification: (notif: { title: string; message: string; type: any }) => void
) {
  const notifiedKeys = useRef<Set<string>>(new Set());
  const proactiveNotified = useRef(false);

  // Solicitar permissão de notificação no mount se estiver em 'default'
  useEffect(() => {
    try {
      if ('Notification' in window && typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
    } catch (e) {
      console.warn('Notification API not supported or blocked in this environment:', e);
    }
  }, []);

  // Sincronizar preferências de horários e alertas com o Service Worker sempre que o perfil mudar
  useEffect(() => {
    if (!profile) return;
    syncSchedulesToServiceWorker(profile).catch((err) => {
      console.warn('Erro ao sincronizar agendamentos com o Service Worker:', err);
    });
  }, [
    profile?.mealRemindersEnabled,
    profile?.mealNotificationTimes,
    profile?.mealRemindersConfig,
    profile?.challengeRemindersEnabled,
    profile?.challengeReminderTime,
    profile?.challengeReviewTime,
    profile?.weeklyChallenges,
    profile?.mealPlan
  ]);

  // Assistente Proativo de Notificações
  useEffect(() => {
    if (!profile) return;

    const proactiveInterval = setInterval(() => {
      if (!proactiveNotified.current && Math.random() > 0.5) {
        const isEn = getActiveLocale().startsWith('en');
        const tipsList = isEn ? PROACTIVE_TIPS_EN : PROACTIVE_TIPS_PT;
        const randomTip = tipsList[Math.floor(Math.random() * tipsList.length)];
        const title = isEn ? 'Proactive Assistant 🤖' : 'Assistente Proativo 🤖';
        
        addNotification({
          title,
          message: randomTip,
          type: 'info'
        });
        
        sendNativePushNotification(title, randomTip, {
          tag: `proactive-${Date.now()}`
        });

        proactiveNotified.current = true;
      }
    }, 60000); // Checagem a cada 60s

    return () => clearInterval(proactiveInterval);
  }, [profile, addNotification]);

  // Sistema de Notificações Push Inteligentes de Hidratação (Clima + Atividade Física)
  useEffect(() => {
    if (!profile) return;
    const hydrationCheck = setInterval(async () => {
      const currentHour = new Date().getHours();
      if (currentHour < 8 || currentHour >= 22) return;

      const analysis = await analyzeSmartHydration(profile);
      const hydrationLogs = profile?.hydrationLogs || [];
      const todayStr = new Date().toISOString().split('T')[0];
      const todayHydration = hydrationLogs.filter(log => log.date.startsWith(todayStr));
      const latestLog = todayHydration.length > 0
        ? [...todayHydration].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]
        : null;

      let shouldNotify = false;
      if (latestLog) {
        const diffMins = Math.floor((Date.now() - new Date(latestLog.date).getTime()) / (1000 * 60));
        if (diffMins >= analysis.recommendedIntervalMinutes) {
          shouldNotify = true;
        }
      } else if (todayHydration.length === 0 && currentHour >= 9) {
        shouldNotify = true;
      }

      if (shouldNotify) {
        const notifKey = `smart-hydration-${todayStr}-${currentHour}`;
        if (!notifiedKeys.current.has(notifKey)) {
          notifiedKeys.current.add(notifKey);

          playSfx('crystal');
          vibrate([100, 50, 100]);

          addNotification({
            title: analysis.pushTitle,
            message: analysis.pushMessage,
            type: 'info'
          });

          sendNativePushNotification(analysis.pushTitle, analysis.pushMessage, {
            tag: `hydration-${todayStr}-${currentHour}`,
            data: { url: '/?tab=habits' }
          });
        }
      }
    }, 45000);

    return () => clearInterval(hydrationCheck);
  }, [profile, addNotification]);

  // Monitor e Agendador de Alertas de Refeições e Desafios (Coordenação com Service Worker)
  useEffect(() => {
    if (!profile) return;

    const checkInterval = setInterval(() => {
      const now = new Date();
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      const currentTime = `${hours}:${minutes}`;
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

      const scheduleData = buildSchedulePayload(profile);

      const isEn = getActiveLocale().startsWith('en');

      // 1. Checar Alertas de Refeições (Prestes a Começar e Horário Exato)
      if (scheduleData.mealAlertsEnabled && Array.isArray(scheduleData.meals)) {
        for (const meal of scheduleData.meals) {
          if (meal.enabled === false) continue;

          const [mHour, mMin] = meal.time.split(':').map(Number);
          if (isNaN(mHour) || isNaN(mMin)) continue;
          const currentTotalMinutes = now.getHours() * 60 + now.getMinutes();
          const mealTotalMinutes = mHour * 60 + mMin;
          const diffMins = mealTotalMinutes - currentTotalMinutes;
          const leadMins = meal.leadMinutes ?? 15;
          const customNoteSuffix = meal.customMessage ? ` · ${meal.customMessage}` : '';

          // A) Notificação quando a refeição planejada estiver prestes a começar (leadMins personalizado antes)
          if (leadMins > 0 && diffMins > 0 && diffMins <= leadMins) {
            const preKey = `${todayStr}-meal-about-to-start-${meal.id}-${meal.time}-${leadMins}`;
            if (!notifiedKeys.current.has(preKey)) {
              notifiedKeys.current.add(preKey);

              const title = isEn
                ? `🥗 Meal about to start: ${meal.label}!`
                : `🥗 Refeição prestes a começar: ${meal.label}!`;
              const baseMessage = isEn
                ? (meal.recipeName
                    ? `About ${diffMins} min left until ${meal.label}. Get ready to enjoy "${meal.recipeName}" at ${meal.time}!`
                    : `Your ${meal.label.toLowerCase()} is scheduled for ${meal.time} (in ${diffMins} minutes). Get ready for your planned meal!`)
                : (meal.recipeName
                    ? `Faltam cerca de ${diffMins} min para seu ${meal.label}. Prepare-se para saborear "${meal.recipeName}" às ${meal.time}!`
                    : `Seu ${meal.label.toLowerCase()} está agendado para às ${meal.time} (em ${diffMins} minutos). Prepare-se para sua refeição planejada!`);
              const message = `${baseMessage}${customNoteSuffix}`;

              playSfx('notification');
              vibrate([100, 50, 100]);

              addNotification({
                title,
                message,
                type: 'info'
              });

              sendNativePushNotification(title, message, {
                tag: `meal-about-to-start-${meal.id}-${todayStr}`,
                data: { url: '/?tab=plan' }
              });
            }
          }

          // B) Notificação no horário exato da refeição
          if (meal.time === currentTime || diffMins === 0) {
            const key = `${todayStr}-meal-${meal.id}-${meal.time}`;
            if (!notifiedKeys.current.has(key)) {
              notifiedKeys.current.add(key);

              const title = isEn ? `🍲 Time for ${meal.label}!` : `🍲 Hora do ${meal.label}!`;
              const baseMessage = meal.recipeName
                ? (isEn ? `Time to enjoy: ${meal.recipeName}. Bon appétit!` : `Está na hora de saborear: ${meal.recipeName}. Bom apetite!`)
                : meal.defaultTip;
              const message = `${baseMessage}${customNoteSuffix}`;

              playSfx('notification');
              vibrate([100, 50, 100]);

              addNotification({
                title,
                message,
                type: 'info'
              });

              sendNativePushNotification(title, message, {
                tag: `meal-${meal.id}-${todayStr}`,
                data: { url: '/?tab=plan' }
              });
            }
          }
        }
      }

      // 2. Checar Alertas de Desafios
      if (scheduleData.challengeAlertsEnabled && Array.isArray(scheduleData.challenges)) {
        for (const challenge of scheduleData.challenges) {
          if (challenge.time === currentTime) {
            const key = `${todayStr}-challenge-${challenge.id}`;
            if (!notifiedKeys.current.has(key)) {
              notifiedKeys.current.add(key);

              playSfx('crystal');
              vibrate([150, 80, 150]);

              addNotification({
                title: challenge.title,
                message: challenge.body,
                type: 'info'
              });

              sendNativePushNotification(challenge.title, challenge.body, {
                tag: `challenge-${challenge.id}-${todayStr}`,
                data: { url: '/?tab=challenge' }
              });
            }
          }
        }
      }

      // 3. Checar Alertas de Treino (Personal Trainer + NotificationSystem)
      const workoutRemindersEnabled = profile?.workoutRemindersEnabled !== false && safeGet('nutri-workout-reminders') !== 'false';
      if (workoutRemindersEnabled) {
        const dayKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const todayDayKey = dayKeys[now.getDay()];
        const weeklyPlan = profile?.weeklyWorkoutPlan || DEFAULT_WEEKLY_PLAN;
        const todayWorkoutDay = weeklyPlan?.days?.find(d => d.dayKey === todayDayKey) || weeklyPlan?.days?.[now.getDay()];

        if (todayWorkoutDay) {
          const localizedWorkoutDay = localizeWorkoutDay(todayWorkoutDay, isEn);
          const workoutTime = profile?.workoutReminderTimes?.[todayDayKey] || (profile as any)?.workoutReminderTime || safeGet('nutri-workout-time') || '18:00';
          const [wHour, wMin] = workoutTime.split(':').map(Number);
          const currentTotalMinutes = now.getHours() * 60 + now.getMinutes();
          const workoutTotalMinutes = (isNaN(wHour) ? 18 : wHour) * 60 + (isNaN(wMin) ? 0 : wMin);
          const diffMins = workoutTotalMinutes - currentTotalMinutes;

          // 15 minutos antes do treino
          if (diffMins > 0 && diffMins <= 15) {
            const preWorkoutKey = `${todayStr}-pre-workout-${todayDayKey}`;
            if (!notifiedKeys.current.has(preWorkoutKey)) {
              notifiedKeys.current.add(preWorkoutKey);
              const title = isEn
                ? `⏰ Workout in ${diffMins} min: ${localizedWorkoutDay.workoutTitle}!`
                : `⏰ Treino em ${diffMins} min: ${localizedWorkoutDay.workoutTitle}!`;
              const message = isEn
                ? `Your Personal Trainer workout is scheduled for ${workoutTime}. Get your gear and water ready!`
                : `Seu treino no Personal Trainer está programado para às ${workoutTime}. Separe seu equipamento e água!`;

              playSfx('notification');
              vibrate([80, 40, 80]);

              addNotification({
                title,
                message,
                type: 'info'
              });

              sendNativePushNotification(title, message, {
                tag: `pre-workout-${todayDayKey}-${todayStr}`,
                data: { url: '/?tab=trainer' }
              });
            }
          }

          // No horário exato do treino
          if (workoutTime === currentTime || diffMins === 0) {
            const workoutKey = `${todayStr}-workout-${todayDayKey}`;
            if (!notifiedKeys.current.has(workoutKey)) {
              notifiedKeys.current.add(workoutKey);
              const title = isEn
                ? `🏋️ Workout Time: ${localizedWorkoutDay.workoutTitle}!`
                : `🏋️ Hora do Treino: ${localizedWorkoutDay.workoutTitle}!`;
              const message = isEn
                ? `Focus: ${localizedWorkoutDay.workoutFocus}. Open Personal Trainer to start your guided session!`
                : `Foco em: ${localizedWorkoutDay.workoutFocus}. Abra o Personal Trainer para iniciar sua sessão guiada!`;

              playSfx('success');
              vibrate([150, 80, 150]);

              addNotification({
                title,
                message,
                type: 'success'
              });

              sendNativePushNotification(title, message, {
                tag: `workout-${todayDayKey}-${todayStr}`,
                data: { url: '/?tab=trainer' }
              });
            }
          }
        }
      }
    }, 20000); // Checagem precisa a cada 20 segundos

    return () => clearInterval(checkInterval);
  }, [profile, addNotification]);
}

/**
 * Dispara notificação push nativa através do Service Worker se disponível ou fallback padrão
 */
async function sendNativePushNotification(title: string, body: string, options?: NotificationOptions) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
      return;
    }

    // Prioriza envio via Service Worker Registration (nativo com ações e persistência no sistema)
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.ready;
        if (registration && registration.showNotification) {
          await registration.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/icon-192.png',
            vibrate: [150, 80, 150],
            renotify: true,
            ...options
          } as any);
          return;
        }
      } catch (swErr) {
        console.warn('Fallback para Notification API simples:', swErr);
      }
    }

    // Fallback padrão se SW registration não estiver disponível
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      ...options
    });
  } catch (e) {
    console.warn('Falha no envio da notificação nativa:', e);
  }
}
