import React, { useEffect, useMemo, useState } from 'react';
import { BedDouble, Check, Eye, Moon, PauseCircle, Play, RotateCcw, Sparkles, SunDim } from 'lucide-react';
import { RestModeConfig, UserProfile } from '../types';
import {
  clampBrightnessPercent,
  clampWarmIntensity,
  evaluateRestModeState,
  resolveRestModeConfig,
  saveLocalRestModeConfig,
} from '../lib/restModeScheduler';
import { playSfx, vibrate } from '../lib/sensory';
import { useTranslation } from '../contexts/LanguageContext';

interface RestModeSettingsCardProps {
  profile: UserProfile | null;
  onUpdateConfig: (nextConfig: RestModeConfig) => void;
  compact?: boolean;
}

const DAY_LABELS = [
  { id: 0, short: 'D', shortEn: 'S', name: 'Domingo', nameEn: 'Sunday' },
  { id: 1, short: 'S', shortEn: 'M', name: 'Segunda', nameEn: 'Monday' },
  { id: 2, short: 'T', shortEn: 'T', name: 'Terça', nameEn: 'Tuesday' },
  { id: 3, short: 'Q', shortEn: 'W', name: 'Quarta', nameEn: 'Wednesday' },
  { id: 4, short: 'Q', shortEn: 'T', name: 'Quinta', nameEn: 'Thursday' },
  { id: 5, short: 'S', shortEn: 'F', name: 'Sexta', nameEn: 'Friday' },
  { id: 6, short: 'S', shortEn: 'S', name: 'Sábado', nameEn: 'Saturday' },
];

const QUICK_SCHEDULES = [
  { label: '21:30 – 06:00', start: '21:30', end: '06:00' },
  { label: '22:00 – 06:30', start: '22:00', end: '06:30' },
  { label: '23:00 – 07:00', start: '23:00', end: '07:00' },
];

export const RestModeSettingsCard: React.FC<RestModeSettingsCardProps> = ({
  profile,
  onUpdateConfig,
  compact = false,
}) => {
  const { t, language } = useTranslation();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  const [config, setConfig] = useState<RestModeConfig>(() => resolveRestModeConfig(profile));
  const [isPreviewActive, setIsPreviewActive] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.dataset.restModePreview === 'true';
  });
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  useEffect(() => {
    setConfig(resolveRestModeConfig(profile));
  }, [profile?.restModeConfig]);

  useEffect(() => {
    const timer = setInterval(() => setNowTick(new Date()), 30000);
    const handlePreviewSync = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (typeof detail?.active === 'boolean') {
        setIsPreviewActive(detail.active);
      }
    };
    const handleConfigSync = (e: Event) => {
      const detail = (e as CustomEvent)?.detail as RestModeConfig | undefined;
      if (detail) {
        setConfig(detail);
      }
    };

    window.addEventListener('nutri:rest-mode-preview-state', handlePreviewSync);
    window.addEventListener('nutri:rest-mode-updated', handleConfigSync);
    return () => {
      clearInterval(timer);
      window.removeEventListener('nutri:rest-mode-preview-state', handlePreviewSync);
      window.removeEventListener('nutri:rest-mode-updated', handleConfigSync);
    };
  }, []);

  const evaluation = useMemo(
    () => evaluateRestModeState(config, nowTick, isPreviewActive),
    [config, nowTick, isPreviewActive]
  );

  const commitConfig = (partial: Partial<RestModeConfig>, showSaved = false) => {
    const next = saveLocalRestModeConfig({
      ...config,
      ...partial,
      updatedAt: new Date().toISOString(),
    });
    setConfig(next);
    window.dispatchEvent(new CustomEvent('nutri:rest-mode-updated', { detail: next }));
    onUpdateConfig(next);
    if (showSaved) {
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 2000);
    }
  };

  const handleToggleDay = (dayId: number) => {
    const currentDays = config.activeDays && config.activeDays.length > 0 ? config.activeDays : [0, 1, 2, 3, 4, 5, 6];
    const exists = currentDays.includes(dayId);
    let nextDays: number[];
    if (exists) {
      if (currentDays.length <= 1) return; // keep at least one day active
      nextDays = currentDays.filter((d) => d !== dayId);
    } else {
      nextDays = [...currentDays, dayId].sort((a, b) => a - b);
    }
    playSfx('tap');
    vibrate(8);
    commitConfig({ activeDays: nextDays });
  };

  const handleTogglePreview = () => {
    const nextPreview = !isPreviewActive;
    setIsPreviewActive(nextPreview);
    playSfx(nextPreview ? 'crystal' : 'tap');
    vibrate(15);
    window.dispatchEvent(new CustomEvent('nutri:rest-mode-toggle-preview', { detail: { active: nextPreview } }));
  };

  const handleTogglePauseTonight = () => {
    const isCurrentlyPaused = config.pausedCycleKey === evaluation.cycleKey;
    playSfx('tap');
    vibrate(10);
    commitConfig({
      pausedCycleKey: isCurrentlyPaused ? undefined : evaluation.cycleKey,
    });
  };

  const activeDaysSet = new Set(config.activeDays && config.activeDays.length > 0 ? config.activeDays : [0, 1, 2, 3, 4, 5, 6]);

  return (
    <div
      data-testid="rest-mode-settings-card"
      className={`bg-white/70 dark:bg-slate-800/70 backdrop-blur-md border border-indigo-200/70 dark:border-indigo-800/60 ${
        compact ? 'p-5 rounded-[1.75rem]' : 'p-6 rounded-[2rem]'
      } shadow-sm space-y-5 relative overflow-hidden`}
    >
      {/* Subtle Night Ambient Accent */}
      <div className="absolute -top-16 -right-16 w-44 h-44 bg-indigo-500/10 dark:bg-indigo-400/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header + Main Switch */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div
            className={`p-3 rounded-2xl shrink-0 transition-colors ${
              evaluation.isEffectiveActive
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30'
                : config.enabled
                ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                : 'bg-slate-100 dark:bg-slate-700/70 text-slate-500 dark:text-slate-400'
            }`}
          >
            <BedDouble className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-bold text-slate-800 dark:text-slate-100 text-sm sm:text-base">
                {t('rest_mode_title', 'Modo Descanso Agendado')}
              </h4>
              <span
                data-testid="rest-mode-status-badge"
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  evaluation.isEffectiveActive
                    ? 'bg-indigo-600 text-white'
                    : evaluation.isPausedForCycle && config.enabled
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/30'
                    : config.enabled
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                    : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-3 h-3" />
                {isPreviewActive
                  ? t('rest_mode_previewing', 'Prévia Ativa')
                  : evaluation.isEffectiveActive
                  ? `${t('rest_mode_active_now', 'Ativo agora')} • ${evaluation.brightnessPercent}%`
                  : evaluation.isPausedForCycle && config.enabled
                  ? t('rest_mode_paused_tonight', 'Pausado neste ciclo')
                  : config.enabled
                  ? `${config.startTime} – ${config.endTime}`
                  : t('rest_mode_disabled', 'Desativado')}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xl">
              {t(
                'rest_mode_subtitle',
                'Reduz automaticamente o brilho da tela e ativa o tema escuro nos horários noturnos definidos para melhorar sua higiene do sono.'
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={config.enabled}
          aria-label={t('rest_mode_toggle_aria', 'Ativar Modo Descanso agendado')}
          data-testid="toggle-rest-mode-enabled"
          onClick={() => {
            const nextEnabled = !config.enabled;
            playSfx(nextEnabled ? 'crystal' : 'tap');
            vibrate(15);
            commitConfig({ enabled: nextEnabled, pausedCycleKey: undefined }, true);
          }}
          className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out self-start sm:self-center ${
            config.enabled ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-600'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-7 w-7 transform rounded-full bg-white shadow-lg transition duration-200 ease-in-out ${
              config.enabled ? 'translate-x-6' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Schedule Times & Quick Presets */}
      <div className="relative z-10 pt-4 border-t border-slate-200/80 dark:border-slate-700/70 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="space-y-1.5">
            <label
              htmlFor="rest-mode-start-input"
              className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              {t('rest_mode_start_time', 'Início do Descanso')}
            </label>
            <input
              id="rest-mode-start-input"
              data-testid="input-rest-mode-start"
              type="time"
              value={config.startTime}
              onChange={(e) => {
                if (!e.target.value) return;
                commitConfig({ startTime: e.target.value, pausedCycleKey: undefined });
              }}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="rest-mode-end-input"
              className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              {t('rest_mode_end_time', 'Despertar / Fim')}
            </label>
            <input
              id="rest-mode-end-input"
              data-testid="input-rest-mode-end"
              type="time"
              value={config.endTime}
              onChange={(e) => {
                if (!e.target.value) return;
                commitConfig({ endTime: e.target.value, pausedCycleKey: undefined });
              }}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="bg-indigo-50/80 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/50 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              {t('rest_mode_duration', 'Duração')}
            </span>
            <span data-testid="rest-mode-duration-label" className="text-sm font-black text-indigo-700 dark:text-indigo-300">
              {evaluation.durationLabel}
            </span>
          </div>
        </div>

        {/* Quick Schedule Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mr-1">
            {t('rest_mode_presets', 'Atalhos:')}
          </span>
          {QUICK_SCHEDULES.map((preset) => {
            const isSelected = config.startTime === preset.start && config.endTime === preset.end;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  playSfx('tap');
                  vibrate(8);
                  commitConfig({ startTime: preset.start, endTime: preset.end, pausedCycleKey: undefined });
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer border ${
                  isSelected
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-100 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Active Days */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
            {t('rest_mode_days', 'Dias da semana ativos')}
          </span>
          <div className="flex items-center gap-1.5">
            {DAY_LABELS.map((day) => {
              const active = activeDaysSet.has(day.id);
              const dayName = isEn ? day.nameEn : day.name;
              const dayShort = isEn ? day.shortEn : day.short;
              return (
                <button
                  key={day.id}
                  type="button"
                  title={dayName}
                  aria-label={dayName}
                  aria-pressed={active}
                  onClick={() => handleToggleDay(day.id)}
                  className={`w-8 h-8 rounded-lg text-xs font-extrabold transition-all cursor-pointer border ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {dayShort}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Brightness & Automation Options */}
      <div className="relative z-10 pt-4 border-t border-slate-200/80 dark:border-slate-700/70 space-y-4">
        {/* Brightness Control */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="rest-mode-brightness-slider"
              className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              <SunDim className="w-4 h-4 text-amber-500" />
              {t('rest_mode_brightness', 'Brilho da Interface no Descanso')}
            </label>
            <span
              data-testid="rest-mode-brightness-value"
              className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 text-xs font-black text-indigo-600 dark:text-indigo-400 border border-slate-200 dark:border-slate-700"
            >
              {clampBrightnessPercent(config.brightnessPercent)}%
            </span>
          </div>
          <input
            id="rest-mode-brightness-slider"
            data-testid="slider-rest-mode-brightness"
            type="range"
            min={35}
            max={100}
            step={5}
            value={clampBrightnessPercent(config.brightnessPercent)}
            onChange={(e) => {
              commitConfig({ brightnessPercent: Number(e.target.value) });
            }}
            className="w-full accent-indigo-600 cursor-pointer h-2 bg-slate-200 dark:bg-slate-700 rounded-lg"
          />
          <div className="flex justify-between text-[10px] font-semibold text-slate-400 dark:text-slate-500">
            <span>{t('rest_mode_dim_35', '35% (Ultra suave)')}</span>
            <span>{t('rest_mode_dim_65', '65% (Ideal à noite)')}</span>
            <span>{t('rest_mode_dim_100', '100% (Normal)')}</span>
          </div>
        </div>

        {/* Force Dark Mode Toggle */}
        <div className="flex items-center justify-between gap-4 pt-2">
          <div className="flex items-start gap-2.5">
            <Moon className="w-4 h-4 text-indigo-500 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {t('rest_mode_force_dark', 'Ativar Tema Escuro Automaticamente')}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('rest_mode_force_dark_desc', 'Alterna para o tema escuro ao iniciar o descanso e restaura seu tema anterior ao despertar.')}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.forceDarkMode}
            data-testid="toggle-rest-mode-dark"
            onClick={() => {
              playSfx('tap');
              vibrate(10);
              commitConfig({ forceDarkMode: !config.forceDarkMode });
            }}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
              config.forceDarkMode ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-600'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${
                config.forceDarkMode ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Warm Eye Comfort Filter Toggle */}
        <div className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {t('rest_mode_warm_filter', 'Filtro Quente Noturno (Conforto Ocular)')}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('rest_mode_warm_filter_desc', 'Suaviza tons azuis da tela com uma camada âmbar discreta para preservar a melatonina.')}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.warmFilterEnabled}
              data-testid="toggle-rest-mode-warm"
              onClick={() => {
                playSfx('tap');
                vibrate(10);
                commitConfig({ warmFilterEnabled: !config.warmFilterEnabled });
              }}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                config.warmFilterEnabled ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${
                  config.warmFilterEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {config.warmFilterEnabled && (
            <div className="pl-6 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>{t('rest_mode_warm_intensity', 'Intensidade do tom âmbar')}</span>
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  {clampWarmIntensity(config.warmFilterIntensity ?? 22)}%
                </span>
              </div>
              <input
                data-testid="slider-rest-mode-warm-intensity"
                type="range"
                min={5}
                max={40}
                step={5}
                value={clampWarmIntensity(config.warmFilterIntensity ?? 22)}
                onChange={(e) => commitConfig({ warmFilterIntensity: Number(e.target.value) })}
                className="w-full accent-amber-500 cursor-pointer h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg"
              />
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions: Preview, Pause Tonight, Save Confirmation */}
      <div className="relative z-10 pt-4 border-t border-slate-200/80 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="btn-preview-rest-mode"
            onClick={handleTogglePreview}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
              isPreviewActive
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            {isPreviewActive
              ? t('rest_mode_stop_preview', 'Encerrar Prévia')
              : t('rest_mode_test_now', 'Testar Agora')}
          </button>

          {config.enabled && (evaluation.isScheduledActive || evaluation.isPausedForCycle) && (
            <button
              type="button"
              data-testid="btn-pause-rest-cycle"
              onClick={handleTogglePauseTonight}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors cursor-pointer"
            >
              {evaluation.isPausedForCycle ? (
                <>
                  <Play className="w-3.5 h-3.5" />
                  {t('rest_mode_resume_cycle', 'Retomar Hoje')}
                </>
              ) : (
                <>
                  <PauseCircle className="w-3.5 h-3.5" />
                  {t('rest_mode_pause_cycle', 'Pausar Hoje')}
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {savedFeedback && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              {t('rest_mode_saved', 'Salvo!')}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              playSfx('tap');
              commitConfig(
                {
                  startTime: '22:00',
                  endTime: '06:30',
                  brightnessPercent: 65,
                  forceDarkMode: true,
                  warmFilterEnabled: true,
                  warmFilterIntensity: 22,
                  activeDays: [0, 1, 2, 3, 4, 5, 6],
                  pausedCycleKey: undefined,
                },
                true
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer border-none bg-transparent"
            title={t('rest_mode_reset_defaults', 'Restaurar padrão 22:00 – 06:30')}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t('rest_mode_default_btn', 'Padrão')}
          </button>
        </div>
      </div>
    </div>
  );
};
