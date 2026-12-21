import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bell,
  Clock,
  Lightbulb,
  X,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Volume2,
  Send,
} from 'lucide-react';
import { UserProfile, NutritionalTipScheduleConfig } from '../types';
import {
  resolveNutritionalTipScheduleConfig,
  syncSchedulesToServiceWorker,
  triggerNutritionalTipPushNotification,
  getNotificationPermission,
  requestNotificationPermission,
} from '../lib/pushScheduler';
import { auth, db } from '../lib/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { safeSet } from '../lib/storage';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, resolveAutoLocale } from '../lib/speech';
import { MALU_VOICE_ID } from '../lib/maluVoice';

interface NutritionalTipReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile | null;
  onUpdateProfile?: (updater: (prev: UserProfile | null) => UserProfile | null) => void;
  addNotification?: (notif: {
    title: string;
    message: string;
    type: 'info' | 'success' | 'warning' | 'error' | 'point';
  }) => void;
}

const QUICK_TIMES = ['08:00', '12:00', '18:00', '20:00'];

export const NutritionalTipReminderModal: React.FC<NutritionalTipReminderModalProps> = ({
  isOpen,
  onClose,
  profile,
  onUpdateProfile,
  addNotification,
}) => {
  const initialConfig = resolveNutritionalTipScheduleConfig(profile);
  const [enabled, setEnabled] = useState<boolean>(initialConfig.enabled);
  const [time, setTime] = useState<string>(initialConfig.time || '09:00');
  const [pushEnabled, setPushEnabled] = useState<boolean>(initialConfig.pushEnabled);
  const [customNote, setCustomNote] = useState<string>(initialConfig.customNote || '');
  const [permissionStatus, setPermissionStatus] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [isSaving, setIsSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const cfg = resolveNutritionalTipScheduleConfig(profile);
      setEnabled(cfg.enabled);
      setTime(cfg.time || '09:00');
      setPushEnabled(cfg.pushEnabled);
      setCustomNote(cfg.customNote || '');
      setPermissionStatus(getNotificationPermission());
      setSavedFeedback(false);
    }
  }, [isOpen, profile]);

  const handleTogglePush = async () => {
    playSfx('tap');
    vibrate(15);
    const nextPush = !pushEnabled;
    setPushEnabled(nextPush);

    if (nextPush && typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        const perm = await requestNotificationPermission();
        setPermissionStatus(perm);
      } else {
        setPermissionStatus(getNotificationPermission());
      }
    }
  };

  const handleTestReminder = async () => {
    playSfx('pop');
    vibrate([20, 40]);

    const noteSuffix = customNote.trim()
      ? ` Foco escolhido: ${customNote.trim()}.`
      : '';
    const title = '💡 Prévia: Dica Nutricional Diária';
    const message = `Seu lembrete diário está configurado para as ${time}.${noteSuffix} Continue firme nas suas metas de macronutrientes!`;

    addNotification?.({
      title,
      message,
      type: 'info',
    });

    if (pushEnabled) {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        const perm = await requestNotificationPermission();
        setPermissionStatus(perm);
      }
      await triggerNutritionalTipPushNotification(title, message, 'preview');
    }

    speak(
      `Prévia do lembrete de Dica Nutricional ativada para as ${time}.${noteSuffix}`,
      {
        voice: MALU_VOICE_ID,
        lang: resolveAutoLocale(),
      }
    );
  };

  const handleSave = async () => {
    setIsSaving(true);
    playSfx('success');
    vibrate([25, 45]);

    const nextConfig: NutritionalTipScheduleConfig = {
      enabled,
      time: time || '09:00',
      pushEnabled,
      customNote: customNote.trim(),
      lastTriggeredDate: profile?.nutritionalTipSchedule?.lastTriggeredDate,
      updatedAt: new Date().toISOString(),
    };

    try {
      if (pushEnabled && enabled && typeof window !== 'undefined' && 'Notification' in window) {
        if (Notification.permission === 'default') {
          const perm = await requestNotificationPermission();
          setPermissionStatus(perm);
        }
      }

      safeSet('nutri-daily-tip-schedule', JSON.stringify(nextConfig));

      let updatedProfile: UserProfile | null = profile
        ? { ...profile, nutritionalTipSchedule: nextConfig }
        : ({ nutritionalTipSchedule: nextConfig } as UserProfile);

      if (onUpdateProfile) {
        onUpdateProfile((prev) => {
          const base = prev ? { ...prev, nutritionalTipSchedule: nextConfig } : ({ nutritionalTipSchedule: nextConfig } as UserProfile);
          updatedProfile = base;
          return base;
        });
      }

      const targetUid = auth.currentUser?.uid || profile?.id;
      if (targetUid) {
        try {
          await setDoc(
            doc(db, 'users', targetUid),
            {
              nutritionalTipSchedule: nextConfig,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        } catch (fsErr) {
          console.warn('[NutritionalTipReminderModal] Aviso ao sincronizar lembrete no Firestore:', fsErr);
        }
      }

      await syncSchedulesToServiceWorker(updatedProfile);

      addNotification?.({
        title: enabled ? '💡 Lembrete de Dica Nutricional Agendado!' : '🔕 Lembrete de Dica Nutricional Desativado',
        message: enabled
          ? `Você receberá sua dica diária às ${nextConfig.time}${pushEnabled ? ' com notificação push ativa' : ''}.`
          : 'O agendamento diário da dica nutricional foi pausado.',
        type: 'success',
      });

      speak(
        enabled
          ? `Lembrete diário de dica nutricional salvo para as ${nextConfig.time}.`
          : 'Lembrete diário de dica nutricional pausado.',
        {
          voice: MALU_VOICE_ID,
          lang: resolveAutoLocale(),
        }
      );

      setSavedFeedback(true);
      setTimeout(() => {
        setSavedFeedback(false);
        onClose();
      }, 650);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="nutritional-tip-reminder-modal-title"
        className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="w-full max-w-lg bg-slate-900 border border-amber-500/30 rounded-[32px] shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-white"
        >
          {/* Header */}
          <div className="px-6 py-5 border-b border-slate-800 flex items-center justify-between gap-4 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-lg shadow-amber-600/25 shrink-0">
                <Lightbulb className="w-6 h-6" />
              </div>
              <div>
                <h2
                  id="nutritional-tip-reminder-modal-title"
                  className="text-lg sm:text-xl font-black font-display tracking-tight text-white"
                >
                  Lembrete de Dica Nutricional
                </h2>
                <p className="text-xs text-slate-400">
                  Agende sua orientação diária de macronutrientes no horário ideal.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                onClose();
              }}
              aria-label="Fechar modal"
              className="p-2 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-5 overflow-y-auto">
            {/* Enable Daily Reminder Toggle */}
            <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/70 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-400">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-sm font-bold text-white block">
                    Ativar Lembrete Diário
                  </span>
                  <span className="text-xs text-slate-400">
                    Receber lembrete diário da Dica Nutricional personalizada
                  </span>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label="Ativar Lembrete Diário"
                onClick={() => {
                  playSfx('tap');
                  vibrate(12);
                  setEnabled((prev) => !prev);
                }}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                  enabled ? 'bg-amber-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                    enabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Time Selection */}
            <div className="p-4 rounded-2xl bg-slate-800/50 border border-slate-700/60 space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="nutritional-tip-time-input"
                  className="text-sm font-bold text-white flex items-center gap-2"
                >
                  <Clock className="w-4 h-4 text-amber-400" />
                  Horário do Lembrete Diário
                </label>
                <span className="text-xs font-mono font-bold text-amber-300 bg-amber-500/15 px-2.5 py-0.5 rounded-lg border border-amber-500/30">
                  {time}
                </span>
              </div>

              <input
                id="nutritional-tip-time-input"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value || '09:00')}
                className="w-full px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-base font-bold focus:outline-none focus:border-amber-500 transition-colors"
              />

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-semibold text-slate-400 mr-1">
                  Sugestões rápidas:
                </span>
                {QUICK_TIMES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      playSfx('tap');
                      setTime(preset);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all cursor-pointer ${
                      time === preset
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                        : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-amber-500/40'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Push Notification Option */}
            <div className="p-4 rounded-2xl bg-slate-800/50 border border-slate-700/60 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400">
                    <Send className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-sm font-bold text-white block">
                      Receber também via Notificação Push
                    </span>
                    <span className="text-xs text-slate-400">
                      Envia alerta nativo no dispositivo mesmo em segundo plano
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={pushEnabled}
                  aria-label="Receber também via Notificação Push"
                  onClick={handleTogglePush}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                    pushEnabled ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                      pushEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-700/50 text-slate-400">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck
                    className={`w-3.5 h-3.5 ${
                      permissionStatus === 'granted'
                        ? 'text-emerald-400'
                        : permissionStatus === 'denied'
                        ? 'text-rose-400'
                        : 'text-amber-400'
                    }`}
                  />
                  Status do navegador:{' '}
                  <strong className="text-slate-200">
                    {permissionStatus === 'granted'
                      ? 'Autorizado'
                      : permissionStatus === 'denied'
                      ? 'Bloqueado nas configurações'
                      : permissionStatus === 'unsupported'
                      ? 'Alertas apenas no app'
                      : 'Aguardando autorização'}
                  </strong>
                </span>

                {permissionStatus === 'default' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const perm = await requestNotificationPermission();
                      setPermissionStatus(perm);
                    }}
                    className="text-amber-400 hover:text-amber-300 font-bold underline cursor-pointer"
                  >
                    Autorizar agora
                  </button>
                )}
              </div>
            </div>

            {/* Optional Focus Note */}
            <div className="space-y-1.5">
              <label
                htmlFor="nutritional-tip-note-input"
                className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Observação ou foco personalizado (opcional)
              </label>
              <input
                id="nutritional-tip-note-input"
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Ex: Priorizar proteínas no lanche da tarde..."
                maxLength={120}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500 transition-colors"
              />
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-slate-800 bg-slate-950/60 flex flex-col sm:flex-row items-center justify-between gap-3">
            <button
              type="button"
              data-malu-voice-id={MALU_VOICE_ID}
              onClick={handleTestReminder}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95"
            >
              <Volume2 className="w-4 h-4 text-amber-400" />
              <span>Testar Notificação &amp; Voz</span>
            </button>

            <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={() => {
                  playSfx('tap');
                  onClose();
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 transition-colors cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="button"
                data-malu-voice-id={MALU_VOICE_ID}
                onClick={handleSave}
                disabled={isSaving}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25 transition-all cursor-pointer active:scale-95 disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {savedFeedback
                    ? 'Agendamento Salvo!'
                    : isSaving
                    ? 'Salvando...'
                    : 'Salvar Lembrete'}
                </span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default NutritionalTipReminderModal;
