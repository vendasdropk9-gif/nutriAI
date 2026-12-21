import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Droplets, X, Clock, Sun, Sunrise, Sunset, Sparkles, Bell, CheckCircle2, ShieldCheck, Volume2 } from 'lucide-react';
import { UserProfile, WaterPushScheduleConfig, WaterPushScheduleSlot } from '../types';
import { WaterPushSchedulerPanel } from './WaterPushSchedulerPanel';
import { useSolarCircadianNotification } from '../hooks/useSolarCircadianNotification';
import { playSfx, vibrate } from '../lib/sensory';
import { speak } from '../lib/speech';
import { MALU_VOICE_ID } from '../lib/maluVoice';
import { useLanguage } from '../contexts/LanguageContext';

import { 
  computeCircadianWaterSchedule, 
  resolveWaterPushConfig, 
  snoozeWaterReminder, 
  cancelWaterReminderSnooze 
} from '../lib/waterPushScheduler';

interface WaterRemindersModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile | null;
  onUpdateConfig: (nextConfig: WaterPushScheduleConfig) => void;
  addNotification: (notif: { title: string; message: string; type: 'info' | 'success' | 'warning' | 'error' | 'point' }) => void;
  updateProfile: (updater: (prev: UserProfile | null) => UserProfile | null) => void;
}

export const WaterRemindersModal: React.FC<WaterRemindersModalProps> = ({
  isOpen,
  onClose,
  profile,
  onUpdateConfig,
  addNotification,
  updateProfile,
}) => {
  const { language } = useLanguage();
  const isEn = Boolean(language?.toLowerCase().startsWith('en'));
  const localeStr = isEn ? 'en-US' : 'pt-BR';

  // Sincroniza com o ritmo circadiano do usuário ativamente na modal
  useSolarCircadianNotification(profile, addNotification, updateProfile);

  const [savedToast, setSavedToast] = useState(false);

  const currentConfig = resolveWaterPushConfig(profile);
  const isSnoozed = Boolean(
    currentConfig.snoozeUntil && new Date(currentConfig.snoozeUntil).getTime() > Date.now()
  );
  const snoozeTime = currentConfig.snoozeUntil
    ? new Date(currentConfig.snoozeUntil).toLocaleTimeString(localeStr, { hour: '2-digit', minute: '2-digit' })
    : '';

  const handleSnooze = (minutes: 15 | 30) => {
    playSfx('crystal');
    vibrate([20, 40]);
    const { nextConfig, snoozeTimeStr } = snoozeWaterReminder(profile, minutes);
    onUpdateConfig(nextConfig);
    updateProfile((prev) => (prev ? { ...prev, waterPushSchedule: nextConfig } : null));

    addNotification({
      title: isEn ? '⏰ Water Reminder Snoozed!' : '⏰ Lembrete de Água Adiado!',
      message: isEn
        ? `Next reminder snoozed by ${minutes} minutes (until ${snoozeTimeStr}).`
        : `Próximo lembrete foi adiado em ${minutes} minutos (para as ${snoozeTimeStr}).`,
      type: 'info',
    });

    speak(
      isEn
        ? `Water reminder snoozed by ${minutes} minutes. I will remind you at ${snoozeTimeStr}!`
        : `Lembrete de água adiado em ${minutes} minutos com sucesso. Te aviso às ${snoozeTimeStr}!`,
      {
        voice: MALU_VOICE_ID,
        lang: localeStr,
      }
    );

    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 3000);
  };

  const handleCancelSnooze = () => {
    playSfx('tap');
    vibrate(15);
    const nextConfig = cancelWaterReminderSnooze(profile);
    onUpdateConfig(nextConfig);
    updateProfile((prev) => (prev ? { ...prev, waterPushSchedule: nextConfig } : null));

    addNotification({
      title: isEn ? '⏰ Snooze Canceled' : '⏰ Adiamento Cancelado',
      message: isEn
        ? 'The normal reminder schedule has been restored.'
        : 'O cronograma normal de lembretes foi restaurado.',
      type: 'info',
    });
  };

  if (!isOpen) return null;

  const handleTestPush = (previewSlot?: WaterPushScheduleSlot) => {
    playSfx('success');
    vibrate([30, 40, 30]);
    const title = previewSlot?.title || (isEn ? '💧 Time to Drink Water!' : '💧 Hora de Beber Água!');
    const message = previewSlot?.message || (isEn
      ? 'Stay hydrated! Drink water now to keep your metabolism active.'
      : 'Mantenha-se hidratado(a)! Beba água agora para manter seu metabolismo em alta.');
    
    addNotification({
      title,
      message,
      type: 'info',
    });

    speak(
      isEn ? `Water reminder test: ${title}. ${message}` : `Teste de lembrete de água: ${title}. ${message}`,
      {
        voice: MALU_VOICE_ID,
        lang: localeStr,
      }
    );

    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 3000);
  };

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="water-reminders-modal-title"
        className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-800 rounded-[32px] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        >
          {/* Header */}
          <div className="relative px-6 py-5 bg-gradient-to-r from-sky-600 via-teal-600 to-emerald-600 text-white flex items-center justify-between shadow-md">
            <div className="absolute -top-10 -right-10 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />
            
            <div className="flex items-center gap-3 relative z-10">
              <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-white shadow-inner">
                <Droplets className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-bold uppercase tracking-wider border border-white/25 flex items-center gap-1">
                    <Sunrise className="w-3 h-3" /> {isEn ? 'Circadian Rhythm & Water' : 'Ritmo Circadiano & Água'}
                  </span>
                </div>
                <h3
                  id="water-reminders-modal-title"
                  className="text-lg sm:text-xl font-black font-display tracking-tight text-white mt-0.5"
                >
                  {isEn ? 'Manage Water Reminders' : 'Gerenciar Lembretes de Água'}
                </h3>
              </div>
            </div>

            <button
              type="button"
              data-malu-voice-id={MALU_VOICE_ID}
              onClick={() => {
                playSfx('tap');
                onClose();
              }}
              className="p-2 rounded-xl bg-black/20 hover:bg-black/30 text-white transition-all cursor-pointer active:scale-95 relative z-10"
              title={isEn ? 'Close modal' : 'Fechar modal'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body Content */}
          <div className="p-6 overflow-y-auto space-y-6 custom-scrollbar flex-1">
            {savedToast && (
              <div className="p-3 bg-emerald-500/15 border border-emerald-500/30 rounded-2xl text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{isEn ? 'Test notification triggered successfully with Malu voice!' : 'Notificação de teste disparada com sucesso com a voz da Malu!'}</span>
              </div>
            )}

            <div className="space-y-1">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium">
                {isEn
                  ? 'Customize the frequency, start, and end times for hydration alerts. The app syncs automatically with sunrise and sunset to optimize cellular absorption.'
                  : 'Personalize a frequência, horários de início e término dos alertas de hidratação. O sistema sincroniza automaticamente com o nascer e pôr do sol para otimizar sua absorção celular.'}
              </p>
            </div>

            {/* Quick Snooze 1-Touch Bar inside Modal */}
            <div className="p-4 rounded-2xl bg-gradient-to-r from-sky-50 via-slate-50 to-teal-50 dark:from-sky-950/40 dark:via-slate-900/80 dark:to-teal-950/40 border border-sky-300/60 dark:border-sky-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                    <span>{isEn ? 'Snooze Next Reminder (1 Tap)' : 'Adiar Próximo Lembrete (1 Toque)'}</span>
                    {isSnoozed && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 font-mono font-bold border border-amber-500/30">
                        {isEn ? `Until ${snoozeTime}` : `Até ${snoozeTime}`} ⏰
                      </span>
                    )}
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    {isEn ? 'Need a quick pause? Snooze the next alert with a single tap.' : 'Precisa de uma pausa agora? Adie o próximo alerta com apenas um toque.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  data-malu-voice-id={MALU_VOICE_ID}
                  onClick={() => handleSnooze(15)}
                  className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-sky-600/20 active:scale-95 transition-all cursor-pointer"
                  title={isEn ? 'Snooze next water reminder by 15 minutes' : 'Adiar próximo lembrete de água em 15 minutos com um toque'}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Snooze +15 min' : 'Adiar +15 min'}</span>
                </button>

                <button
                  type="button"
                  data-malu-voice-id={MALU_VOICE_ID}
                  onClick={() => handleSnooze(30)}
                  className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-teal-600/20 active:scale-95 transition-all cursor-pointer"
                  title={isEn ? 'Snooze next water reminder by 30 minutes' : 'Adiar próximo lembrete de água em 30 minutos com um toque'}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Snooze +30 min' : 'Adiar +30 min'}</span>
                </button>

                {isSnoozed && (
                  <button
                    type="button"
                    data-malu-voice-id={MALU_VOICE_ID}
                    onClick={handleCancelSnooze}
                    className="px-3 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-xs font-bold transition-all cursor-pointer"
                    title={isEn ? 'Restore normal reminder schedule' : 'Restaurar cronograma normal de lembretes'}
                  >
                    {isEn ? 'Restore' : 'Restaurar'}
                  </button>
                )}
              </div>
            </div>

            {/* Embedded Scheduler Panel */}
            <WaterPushSchedulerPanel
              profile={profile}
              onUpdateConfig={(nextCfg) => {
                onUpdateConfig(nextCfg);
                setSavedToast(true);
                setTimeout(() => setSavedToast(false), 2500);
              }}
              onTestWaterPush={handleTestPush}
            />
          </div>

          {/* Footer */}
          <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>{isEn ? 'Synced with background Service Worker' : 'Sincronizado com o Service Worker em segundo plano'}</span>
            </div>

            <button
              type="button"
              data-malu-voice-id={MALU_VOICE_ID}
              onClick={() => {
                playSfx('success');
                vibrate(15);
                onClose();
              }}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-emerald-600 hover:from-sky-700 hover:to-emerald-700 text-white font-black text-xs sm:text-sm shadow-md shadow-sky-600/25 transition-all cursor-pointer active:scale-95 flex items-center gap-2"
            >
              <span>{isEn ? 'Done & Save' : 'Concluir & Salvar'}</span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default WaterRemindersModal;
