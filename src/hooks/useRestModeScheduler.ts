import { useCallback, useEffect, useRef, useState } from 'react';
import { RestModeConfig, UserProfile } from '../types';
import {
  applyRestModeVisualEffects,
  evaluateRestModeState,
  loadRestModeRuntimeState,
  RestModeEvaluation,
  resolveRestModeConfig,
  saveLocalRestModeConfig,
  saveRestModeRuntimeState,
} from '../lib/restModeScheduler';
import { getActiveLocale } from '../lib/formatters';

interface UseRestModeSchedulerOptions {
  profile: UserProfile | null;
  isDarkMode: boolean;
  setIsDarkMode: (value: boolean | ((val: boolean) => boolean)) => void;
  addNotification?: (notif: {
    title: string;
    message: string;
    type: 'info' | 'success' | 'warning' | 'error' | 'point';
  }) => void;
}

export function useRestModeScheduler({
  profile,
  isDarkMode,
  setIsDarkMode,
  addNotification,
}: UseRestModeSchedulerOptions) {
  const [config, setConfig] = useState<RestModeConfig>(() => resolveRestModeConfig(profile));
  const [isPreviewActive, setIsPreviewActive] = useState<boolean>(false);
  const [evaluation, setEvaluation] = useState<RestModeEvaluation>(() =>
    evaluateRestModeState(resolveRestModeConfig(profile), new Date(), false)
  );

  const isDarkModeRef = useRef(isDarkMode);
  isDarkModeRef.current = isDarkMode;

  const configRef = useRef(config);
  configRef.current = config;

  const previewRef = useRef(isPreviewActive);
  previewRef.current = isPreviewActive;

  const addNotificationRef = useRef(addNotification);
  addNotificationRef.current = addNotification;

  // Keep local config synced when profile loads or updates from Firestore/Profile page
  useEffect(() => {
    const resolved = resolveRestModeConfig(profile);
    setConfig((prev) =>
      JSON.stringify(prev) === JSON.stringify(resolved) ? prev : resolved
    );
    if (profile?.restModeConfig) {
      saveLocalRestModeConfig(resolved);
    }
  }, [profile?.restModeConfig]);

  // Listen to immediate cross-component updates and preview toggles
  useEffect(() => {
    const handleConfigUpdated = (e: Event) => {
      const detail = (e as CustomEvent)?.detail as RestModeConfig | undefined;
      if (detail) {
        setConfig(detail);
      }
    };

    const handlePreviewToggle = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const next = typeof detail?.active === 'boolean' ? detail.active : !previewRef.current;
      setIsPreviewActive(next);
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.restModePreview = next ? 'true' : 'false';
      }
      window.dispatchEvent(new CustomEvent('nutri:rest-mode-preview-state', { detail: { active: next } }));
    };

    window.addEventListener('nutri:rest-mode-updated', handleConfigUpdated);
    window.addEventListener('nutri:rest-mode-toggle-preview', handlePreviewToggle);
    return () => {
      window.removeEventListener('nutri:rest-mode-updated', handleConfigUpdated);
      window.removeEventListener('nutri:rest-mode-toggle-preview', handlePreviewToggle);
    };
  }, []);

  const runEvaluation = useCallback(() => {
    const currentConfig = configRef.current;
    const preview = previewRef.current;
    const nextEval = evaluateRestModeState(currentConfig, new Date(), preview);
    setEvaluation((prev) => {
      if (
        prev.isScheduledActive === nextEval.isScheduledActive &&
        prev.isPausedForCycle === nextEval.isPausedForCycle &&
        prev.isEffectiveActive === nextEval.isEffectiveActive &&
        prev.cycleKey === nextEval.cycleKey &&
        prev.brightnessPercent === nextEval.brightnessPercent &&
        prev.brightnessCssValue === nextEval.brightnessCssValue &&
        prev.warmOpacityCssValue === nextEval.warmOpacityCssValue &&
        prev.durationLabel === nextEval.durationLabel
      ) {
        return prev;
      }
      return nextEval;
    });
    applyRestModeVisualEffects(nextEval);

    const runtime = loadRestModeRuntimeState();
    const activeCycleToken = preview ? 'preview' : nextEval.cycleKey;

    if (nextEval.isEffectiveActive && currentConfig.forceDarkMode) {
      const isManuallyOverridden = runtime?.manualThemeOverrideCycleKey === activeCycleToken;

      if (!runtime) {
        let previousManualFlag: string | null = null;
        try {
          previousManualFlag = window.localStorage.getItem('nutri-dark-mode-manual');
          window.localStorage.setItem('nutri-dark-mode-manual', 'true');
        } catch {
          // ignore storage restrictions
        }
        saveRestModeRuntimeState({
          activeCycleKey: activeCycleToken,
          previousDarkMode: isDarkModeRef.current,
          previousManualFlag,
          notifiedCycleKey: preview ? undefined : nextEval.cycleKey,
        });
        if (!isDarkModeRef.current) {
          setIsDarkMode(true);
        }
        if (!preview && nextEval.isScheduledActive && addNotificationRef.current) {
          const isEn = getActiveLocale().startsWith('en');
          addNotificationRef.current({
            title: isEn ? 'Rest Mode Activated 🌙' : 'Modo Descanso Ativado 🌙',
            message: isEn
              ? `Brightness adjusted to ${nextEval.brightnessPercent}% and dark theme enabled for your sleep hygiene.`
              : `Brilho ajustado para ${nextEval.brightnessPercent}% e tema escuro ativado para sua higiene do sono.`,
            type: 'info',
          });
        }
      } else {
        // Ensure activeCycleKey updates if moving from preview to schedule or vice-versa
        if (runtime.activeCycleKey !== activeCycleToken) {
          const shouldNotify =
            !preview &&
            nextEval.isScheduledActive &&
            runtime.notifiedCycleKey !== nextEval.cycleKey;
          saveRestModeRuntimeState({
            ...runtime,
            activeCycleKey: activeCycleToken,
            notifiedCycleKey: shouldNotify ? nextEval.cycleKey : runtime.notifiedCycleKey,
          });
          if (shouldNotify && addNotificationRef.current) {
            const isEn = getActiveLocale().startsWith('en');
            addNotificationRef.current({
              title: isEn ? 'Rest Mode Activated 🌙' : 'Modo Descanso Ativado 🌙',
              message: isEn
                ? `Brightness adjusted to ${nextEval.brightnessPercent}% and dark theme enabled for your sleep hygiene.`
                : `Brilho ajustado para ${nextEval.brightnessPercent}% e tema escuro ativado para sua higiene do sono.`,
              type: 'info',
            });
          }
        }
        if (!isManuallyOverridden && !isDarkModeRef.current) {
          setIsDarkMode(true);
        }
      }
    } else if (runtime) {
      // Rest Mode exited or forceDarkMode disabled: restore prior theme state cleanly
      try {
        if (runtime.previousManualFlag !== null) {
          window.localStorage.setItem('nutri-dark-mode-manual', runtime.previousManualFlag);
        } else {
          window.localStorage.removeItem('nutri-dark-mode-manual');
        }
      } catch {
        // ignore storage restrictions
      }
      setIsDarkMode(runtime.previousDarkMode);
      saveRestModeRuntimeState(null);
    }
  }, [setIsDarkMode]);

  useEffect(() => {
    runEvaluation();
    const intervalId = setInterval(runEvaluation, 30000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runEvaluation();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [config, isPreviewActive, runEvaluation]);

  const togglePreview = useCallback((explicitState?: boolean) => {
    const next = typeof explicitState === 'boolean' ? explicitState : !previewRef.current;
    window.dispatchEvent(new CustomEvent('nutri:rest-mode-toggle-preview', { detail: { active: next } }));
  }, []);

  const markManualDarkOverride = useCallback(() => {
    const currentEval = evaluateRestModeState(configRef.current, new Date(), previewRef.current);
    if (!currentEval.isEffectiveActive || !configRef.current.forceDarkMode) return;
    const runtime = loadRestModeRuntimeState();
    const token = previewRef.current ? 'preview' : currentEval.cycleKey;
    if (runtime) {
      saveRestModeRuntimeState({
        ...runtime,
        manualThemeOverrideCycleKey: token,
      });
    }
  }, []);

  return {
    config,
    evaluation,
    isPreviewActive,
    togglePreview,
    markManualDarkOverride,
  };
}
