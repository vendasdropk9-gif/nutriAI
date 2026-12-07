import React, { useState } from 'react';
import { Volume2, Sliders, Mic, Check, X, Sparkles, Activity } from 'lucide-react';
import { useTranslation } from '../contexts/LanguageContext';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, stopSpeech } from '../lib/speech';
import { MALU_VOICE_ID } from '../lib/maluVoice';

export interface TrainerVoiceSettings {
  voice: string;
  pitch: number;
  rate: number;
  volume: number;
  personaGender: 'female' | 'male';
  toneStyle: 'energizing' | 'calm' | 'firm';
}

const STORAGE_KEY = 'nutriai_trainer_voice_settings';

export const getTrainerVoiceSettings = (): TrainerVoiceSettings => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return {
      voice: MALU_VOICE_ID,
      pitch: 1.0,
      rate: 1.0,
      volume: 1.0,
      personaGender: 'female',
      toneStyle: 'energizing',
    };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        voice: parsed.voice || MALU_VOICE_ID,
        pitch: typeof parsed.pitch === 'number' ? parsed.pitch : 1.0,
        rate: typeof parsed.rate === 'number' ? parsed.rate : 1.0,
        volume: typeof parsed.volume === 'number' ? parsed.volume : 1.0,
        personaGender: parsed.personaGender || 'female',
        toneStyle: parsed.toneStyle || 'energizing',
      };
    }
  } catch {}
  return {
    voice: MALU_VOICE_ID,
    pitch: 1.0,
    rate: 1.0,
    volume: 1.0,
    personaGender: 'female',
    toneStyle: 'energizing',
  };
};

export const saveTrainerVoiceSettings = (settings: TrainerVoiceSettings) => {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {}
  }
};

interface TrainerVoiceSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSettingsSaved?: (settings: TrainerVoiceSettings) => void;
}

export const TrainerVoiceSettingsModal: React.FC<TrainerVoiceSettingsModalProps> = ({
  isOpen,
  onClose,
  onSettingsSaved,
}) => {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<TrainerVoiceSettings>(getTrainerVoiceSettings);
  const [isTesting, setIsTesting] = useState(false);

  if (!isOpen) return null;

  const handleTestVoice = async () => {
    playSfx('tap');
    vibrate(15);
    setIsTesting(true);
    try {
      const testSentence =
        settings.personaGender === 'female'
          ? 'Olá! Sou sua treinadora pessoal. Vamos manter o foco e executar cada movimento com perfeição!'
          : 'Olá! Sou seu personal trainer. Mantenha o ritmo forte e execute com total controle!';
      
      await speak(testSentence, {
        voice: settings.voice || MALU_VOICE_ID,
        pitch: settings.pitch,
        rate: settings.rate,
        volume: settings.volume,
        onEnded: () => setIsTesting(false),
        onError: () => setIsTesting(false),
      });
    } catch {
      setIsTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    playSfx('success');
    vibrate([30, 50]);
    saveTrainerVoiceSettings(settings);
    onSettingsSaved?.(settings);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trainer-voice-settings-title"
      data-testid="trainer-voice-settings-modal"
      className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="bg-[#0b131f] text-slate-100 rounded-[28px] sm:rounded-[36px] max-w-md w-full p-6 sm:p-7 shadow-2xl relative border border-emerald-500/30 max-h-[92vh] flex flex-col my-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-5 pb-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-500/20 text-emerald-400 rounded-2xl border border-emerald-500/30">
              <Volume2 className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="trainer-voice-settings-title"
                className="font-serif text-lg sm:text-xl font-bold text-white leading-tight"
              >
                {t('trainer_voice_modal_title', 'Personalização de Voz do Treinador')}
              </h3>
              <p className="text-xs text-slate-400">
                {t('trainer_voice_modal_sub', 'Tom, ritmo, gênero e estilo de instruções')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopSpeech();
              onClose();
            }}
            aria-label={t('close_modal', 'Fechar')}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="space-y-5 overflow-y-auto pr-1">
          {/* Persona Gender */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
              {t('trainer_voice_gender_label', 'Gênero da Voz / Treinador')}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSettings({ ...settings, personaGender: 'female', voice: MALU_VOICE_ID })}
                className={`p-3 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                  settings.personaGender === 'female'
                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-950/40'
                    : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:bg-slate-800'
                }`}
              >
                <span>Treinadora (Malu / Aoede)</span>
              </button>
              <button
                type="button"
                onClick={() => setSettings({ ...settings, personaGender: 'male', voice: MALU_VOICE_ID })}
                className={`p-3 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                  settings.personaGender === 'male'
                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-950/40'
                    : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:bg-slate-800'
                }`}
              >
                <span>Treinador (Coach)</span>
              </button>
            </div>
          </div>

          {/* Tone Style */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
              {t('trainer_voice_tone_label', 'Estilo de Comunicação')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'energizing', label: 'Energético ⚡' },
                { key: 'calm', label: 'Calmo 🌿' },
                { key: 'firm', label: 'Firme 💪' },
              ].map((style) => (
                <button
                  key={style.key}
                  type="button"
                  onClick={() => {
                    const nextPitch =
                      style.key === 'energizing' ? 1.15 : style.key === 'calm' ? 0.9 : 1.0;
                    const nextRate =
                      style.key === 'energizing' ? 1.1 : style.key === 'calm' ? 0.92 : 1.05;
                    setSettings({
                      ...settings,
                      toneStyle: style.key as any,
                      pitch: nextPitch,
                      rate: nextRate,
                    });
                  }}
                  className={`p-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer text-center ${
                    settings.toneStyle === style.key
                      ? 'bg-teal-600/30 border-teal-500 text-teal-300 shadow-sm'
                      : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:bg-slate-800'
                  }`}
                >
                  {style.label}
                </button>
              ))}
            </div>
          </div>

          {/* Pitch Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-slate-300 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t('trainer_voice_pitch', 'Tom da Voz (Pitch)')}</span>
              </span>
              <span className="text-emerald-400 font-mono">{settings.pitch.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min="0.7"
              max="1.4"
              step="0.05"
              value={settings.pitch}
              onChange={(e) => setSettings({ ...settings, pitch: parseFloat(e.target.value) })}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>

          {/* Rate Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-slate-300 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t('trainer_voice_rate', 'Ritmo de Fala (Velocidade)')}</span>
              </span>
              <span className="text-emerald-400 font-mono">{settings.rate.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min="0.75"
              max="1.35"
              step="0.05"
              value={settings.rate}
              onChange={(e) => setSettings({ ...settings, rate: parseFloat(e.target.value) })}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>

          {/* Test & Save Actions */}
          <div className="pt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={handleTestVoice}
              disabled={isTesting}
              className="flex-1 py-3 px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition border border-slate-700 cursor-pointer"
            >
              <Mic className="w-4 h-4 text-emerald-400 animate-pulse" />
              <span>{isTesting ? 'Testando Voz...' : 'Testar Voz'}</span>
            </button>

            <button
              type="submit"
              className="flex-1 py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-950/40 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Salvar Configuração</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
