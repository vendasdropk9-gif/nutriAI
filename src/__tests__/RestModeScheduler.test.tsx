import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, renderHook, act } from '@testing-library/react';
import {
  applyRestModeVisualEffects,
  calculateRestWindowDurationLabel,
  evaluateRestModeState,
  getRestCycleKey,
  isTimeInRestWindow,
  REST_MODE_RUNTIME_KEY,
  REST_MODE_STORAGE_KEY,
} from '../lib/restModeScheduler';
import { useRestModeScheduler } from '../hooks/useRestModeScheduler';
import { RestModeSettingsCard } from '../components/RestModeSettingsCard';
import { RestModeConfig, UserProfile } from '../types';

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

const sampleProfile: UserProfile = {
  name: 'Lucas Silva',
  goals: 'Qualidade do sono e longevidade',
  restrictions: [],
  allergies: [],
  equipment: [],
  restModeConfig: {
    enabled: true,
    startTime: '22:00',
    endTime: '06:30',
    brightnessPercent: 60,
    forceDarkMode: true,
    warmFilterEnabled: true,
    warmFilterIntensity: 25,
    activeDays: [0, 1, 2, 3, 4, 5, 6],
  },
};

describe('Scheduled Rest Mode (Modo Descanso) System', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.style.removeProperty('--app-brightness');
    document.documentElement.style.removeProperty('--rest-warm-opacity');
    delete document.documentElement.dataset.restMode;
    delete document.documentElement.dataset.restModePreview;
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('handles overnight rest windows (22:00 -> 06:30) and exact boundaries accurately', () => {
    expect(isTimeInRestWindow(new Date('2026-12-06T21:59:00'), '22:00', '06:30')).toBe(false);
    expect(isTimeInRestWindow(new Date('2026-12-06T22:00:00'), '22:00', '06:30')).toBe(true);
    expect(isTimeInRestWindow(new Date('2026-12-07T02:15:00'), '22:00', '06:30')).toBe(true);
    expect(isTimeInRestWindow(new Date('2026-12-07T06:29:00'), '22:00', '06:30')).toBe(true);
    expect(isTimeInRestWindow(new Date('2026-12-07T06:30:00'), '22:00', '06:30')).toBe(false);
    expect(isTimeInRestWindow(new Date('2026-12-07T14:00:00'), '22:00', '06:30')).toBe(false);
  });

  it('handles same-day rest windows, weekday filters, and zero-length windows', () => {
    expect(isTimeInRestWindow(new Date('2026-12-06T13:30:00'), '13:00', '15:00')).toBe(true);
    expect(isTimeInRestWindow(new Date('2026-12-06T15:00:00'), '13:00', '15:00')).toBe(false);
    expect(isTimeInRestWindow(new Date('2026-12-06T22:00:00'), '22:00', '22:00')).toBe(false);

    // 2026-12-06 is Sunday (0). Only Monday (1) enabled -> Sunday night off, Tuesday early morning (yesterday=Monday) active!
    const mondayNight = new Date('2026-12-07T23:00:00');
    const tuesdayEarlyMorning = new Date('2026-12-08T02:00:00');
    const wednesdayEarlyMorning = new Date('2026-12-09T02:00:00');
    expect(isTimeInRestWindow(mondayNight, '22:00', '06:30', [1])).toBe(true);
    expect(isTimeInRestWindow(tuesdayEarlyMorning, '22:00', '06:30', [1])).toBe(true);
    expect(isTimeInRestWindow(wednesdayEarlyMorning, '22:00', '06:30', [1])).toBe(false);
  });

  it('maintains a single cycle key across midnight and computes duration labels', () => {
    const beforeMidnight = getRestCycleKey(new Date('2026-12-06T22:45:00'), '22:00', '06:30');
    const afterMidnight = getRestCycleKey(new Date('2026-12-07T03:10:00'), '22:00', '06:30');
    expect(beforeMidnight).toBe(afterMidnight);
    expect(calculateRestWindowDurationLabel('22:00', '06:30')).toBe('8h 30min');
    expect(calculateRestWindowDurationLabel('23:00', '07:00')).toBe('8h');
  });

  it('applies --app-brightness and warm overlay opacity CSS properties cleanly', () => {
    const activeEval = evaluateRestModeState(sampleProfile.restModeConfig, new Date('2026-12-06T23:00:00'));
    expect(activeEval.isEffectiveActive).toBe(true);
    expect(activeEval.brightnessCssValue).toBe('0.60');
    applyRestModeVisualEffects(activeEval);
    expect(document.documentElement.style.getPropertyValue('--app-brightness')).toBe('0.60');
    expect(Number(document.documentElement.style.getPropertyValue('--rest-warm-opacity'))).toBeGreaterThan(0);
    expect(document.documentElement.dataset.restMode).toBe('active');

    const pausedEval = evaluateRestModeState(
      { ...sampleProfile.restModeConfig!, pausedCycleKey: activeEval.cycleKey },
      new Date('2026-12-06T23:00:00')
    );
    expect(pausedEval.isPausedForCycle).toBe(true);
    expect(pausedEval.isEffectiveActive).toBe(false);
    applyRestModeVisualEffects(pausedEval);
    expect(document.documentElement.style.getPropertyValue('--app-brightness')).toBe('1');
    expect(document.documentElement.dataset.restMode).toBe('inactive');
  });

  it('automatically enables dark mode & dims brightness on schedule entry and restores prior theme on exit', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T21:55:00'));

    let darkModeState = false;
    const setDarkMode = vi.fn((val: boolean | ((prev: boolean) => boolean)) => {
      darkModeState = typeof val === 'function' ? val(darkModeState) : val;
    });
    const addNotification = vi.fn();

    const { rerender } = renderHook(
      ({ p }) =>
        useRestModeScheduler({
          profile: p,
          isDarkMode: darkModeState,
          setIsDarkMode: setDarkMode,
          addNotification,
        }),
      { initialProps: { p: sampleProfile } }
    );

    // Before 22:00 -> inactive
    expect(darkModeState).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--app-brightness')).toBe('1');

    // Advance into scheduled rest window (22:05)
    act(() => {
      vi.setSystemTime(new Date('2026-12-06T22:05:00'));
      vi.advanceTimersByTime(30000);
    });
    rerender({ p: sampleProfile });

    expect(darkModeState).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--app-brightness')).toBe('0.60');
    expect(addNotification).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Modo Descanso Ativado 🌙' })
    );
    expect(localStorage.getItem(REST_MODE_RUNTIME_KEY)).toBeTruthy();

    // Advance past morning endTime (06:35) -> restores daytime theme & 100% brightness
    act(() => {
      vi.setSystemTime(new Date('2026-12-07T06:35:00'));
      vi.advanceTimersByTime(30000);
    });
    rerender({ p: sampleProfile });

    expect(darkModeState).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--app-brightness')).toBe('1');
    expect(localStorage.getItem(REST_MODE_RUNTIME_KEY)).toBeNull();
  });

  it('allows configuring schedule, brightness slider, dark-mode toggle, and preview via RestModeSettingsCard', () => {
    const onUpdateConfig = vi.fn();
    const initialProfile: UserProfile = {
      ...sampleProfile,
      restModeConfig: {
        enabled: false,
        startTime: '22:00',
        endTime: '06:30',
        brightnessPercent: 65,
        forceDarkMode: true,
        warmFilterEnabled: true,
        warmFilterIntensity: 20,
      },
    };

    render(<RestModeSettingsCard profile={initialProfile} onUpdateConfig={onUpdateConfig} />);

    // Enable scheduled Rest Mode
    fireEvent.click(screen.getByTestId('toggle-rest-mode-enabled'));
    expect(onUpdateConfig).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true }));

    // Update start & end times
    fireEvent.change(screen.getByTestId('input-rest-mode-start'), { target: { value: '21:15' } });
    expect(onUpdateConfig).toHaveBeenLastCalledWith(expect.objectContaining({ startTime: '21:15' }));

    fireEvent.change(screen.getByTestId('input-rest-mode-end'), { target: { value: '06:00' } });
    expect(onUpdateConfig).toHaveBeenLastCalledWith(expect.objectContaining({ endTime: '06:00' }));

    // Update brightness slider
    fireEvent.change(screen.getByTestId('slider-rest-mode-brightness'), { target: { value: '50' } });
    expect(onUpdateConfig).toHaveBeenLastCalledWith(expect.objectContaining({ brightnessPercent: 50 }));
    expect(screen.getByTestId('rest-mode-brightness-value').textContent).toBe('50%');

    // Persists to localStorage
    const savedRaw = localStorage.getItem(REST_MODE_STORAGE_KEY);
    expect(savedRaw).toBeTruthy();
    const parsed = JSON.parse(savedRaw!) as RestModeConfig;
    expect(parsed.brightnessPercent).toBe(50);
    expect(parsed.startTime).toBe('21:15');

    // Live preview button updates button state and dispatches preview event
    const previewSpy = vi.fn();
    window.addEventListener('nutri:rest-mode-toggle-preview', previewSpy);
    fireEvent.click(screen.getByTestId('btn-preview-rest-mode'));
    expect(previewSpy).toHaveBeenCalledTimes(1);
    window.removeEventListener('nutri:rest-mode-toggle-preview', previewSpy);
  });

  it('does not loop infinitely when addNotification is passed as a fresh inline arrow callback each render', () => {
    let renderCount = 0;
    const setDarkMode = vi.fn();

    function TestHost() {
      renderCount += 1;
      const [, setTick] = React.useState(0);
      const { evaluation } = useRestModeScheduler({
        profile: sampleProfile,
        isDarkMode: false,
        setIsDarkMode: setDarkMode,
        addNotification: () => setTick((t) => t + 1),
      });
      return <div data-testid="rest-host-status">{evaluation.brightnessPercent}</div>;
    }

    render(<TestHost />);
    expect(renderCount).toBeLessThanOrEqual(4);
    expect(screen.getByTestId('rest-host-status').textContent).toBe('60');
  });
});

