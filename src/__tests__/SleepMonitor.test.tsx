import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import {
  MORNING_SLEEP_REMINDER_KEY,
  SLEEP_LOGS_STORAGE_KEY,
  SLEEP_WINDDOWN_STORAGE_KEY,
  build30DaySleepQualitySeries,
  buildProviderSleepImportLogs,
  buildWeeklySleepTrend,
  computeDurationFromBedWake,
  computeReminderTriggerTime,
  evaluateSleepWindDownState,
  formatLocalDateKey,
  inferHabitualWakeTime,
  mergeSleepLogs,
  shouldTriggerMorningSleepReminder,
  shouldTriggerWindDownNotification,
} from '../lib/sleepMonitorUtils';
import { SleepMonitor } from '../components/SleepMonitor';
import { MorningSleepReminderConfig, SleepLog, SleepWindDownConfig, UserProfile } from '../types';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: any) => <div data-testid="mock-recharts">{children}</div>,
  ComposedChart: ({ children }: any) => <div data-testid="mock-sleep-chart">{children}</div>,
  LineChart: ({ children, data }: any) => (
    <div data-testid="mock-sleep-30day-linechart" data-points={Array.isArray(data) ? data.length : 0}>
      {children}
    </div>
  ),
  Bar: () => null,
  Line: ({ dataKey, name }: any) => (
    <div data-testid={`mock-line-${dataKey}`} data-name={name} />
  ),
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  CartesianGrid: () => null,
  ReferenceLine: () => null,
}));

const mockSyncAppleHealthSleep = vi.fn();
const mockAuthorizeAndSyncGoogleFit = vi.fn();

vi.mock('../lib/healthPlatformSync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/healthPlatformSync')>();
  return {
    ...actual,
    syncAppleHealthSleep: (...args: any[]) => mockSyncAppleHealthSleep(...args),
    authorizeAndSyncGoogleFit: (...args: any[]) => mockAuthorizeAndSyncGoogleFit(...args),
  };
});

describe('SleepMonitor utilities & weekly trend analysis', () => {
  it('computes sleep duration across midnight accurately from bedtime and wakeTime', () => {
    expect(computeDurationFromBedWake('23:00', '06:30')).toBe(7.5);
    expect(computeDurationFromBedWake('00:30', '07:00')).toBe(6.5);
    expect(computeDurationFromBedWake('22:15', '06:15')).toBe(8);
  });

  it('builds 7-day weekly trend metrics and detects upward sleep recovery', () => {
    const refDate = new Date('2026-12-08T12:00:00Z');
    const logs: SleepLog[] = [
      { id: '1', date: '2026-12-03T08:00:00Z', durationHours: 6.0, quality: 'Ruim', source: 'manual' },
      { id: '2', date: '2026-12-04T08:00:00Z', durationHours: 6.5, quality: 'Regular', source: 'manual' },
      { id: '3', date: '2026-12-07T08:00:00Z', durationHours: 8.0, quality: 'Bom', source: 'apple_health' },
      { id: '4', date: '2026-12-08T08:00:00Z', durationHours: 8.5, quality: 'Excelente', source: 'apple_health' },
    ];

    const trend = buildWeeklySleepTrend(logs, 8, refDate);
    expect(trend.days).toHaveLength(7);
    expect(trend.loggedDaysCount).toBe(4);
    expect(trend.averageDuration).toBe(7.3);
    expect(trend.trendDirection).toBe('up');
    expect(trend.trendDeltaHours).toBe(2);
    expect(trend.goalMetDays).toBe(2);
  });

  it('generates and deduplicates Apple Health & Google Fit sleep import logs cleanly', () => {
    const apple = buildProviderSleepImportLogs('apple_health', new Date('2026-12-08T12:00:00Z'));
    expect(apple).toHaveLength(7);
    expect(apple.every((l) => l.source === 'apple_health')).toBe(true);

    const fit = buildProviderSleepImportLogs('google_fit', new Date('2026-12-08T12:00:00Z'));
    const merged = mergeSleepLogs(apple, fit);
    expect(merged).toHaveLength(7);
    expect(merged.every((l) => l.source === 'google_fit')).toBe(true);
  });
});

describe('SleepMonitor component', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.style.removeProperty('--app-brightness');
    delete document.documentElement.dataset.sleepWinddown;
    delete document.documentElement.dataset.sleepWinddownPreview;
    mockSyncAppleHealthSleep.mockReset();
    mockAuthorizeAndSyncGoogleFit.mockReset();
    mockAuthorizeAndSyncGoogleFit.mockResolvedValue({
      logs: [],
      connected: false,
      source: 'google_fit',
      syncedAt: new Date().toISOString(),
      message: 'Google Fit aguardando conexão do usuário.',
    });
    mockSyncAppleHealthSleep.mockResolvedValue({
      logs: [],
      connected: false,
      source: 'apple_health',
      channel: 'unavailable_on_browser',
      syncedAt: new Date().toISOString(),
      message: 'Nenhum dado recebido do Apple Health.',
    });
  });

  it('allows logging sleep manually (duration & quality) and updates profile + localStorage', () => {
    const onUpdateProfile = vi.fn();
    const onAwardPoints = vi.fn();
    const profile: UserProfile = {
      name: 'Lucas',
      restrictions: [],
      allergies: [],
      goals: 'Dormir melhor',
      equipment: [],
      sleepLogs: [],
    };

    render(
      <SleepMonitor
        variant="full"
        profile={profile}
        onUpdateProfile={onUpdateProfile}
        onAwardPoints={onAwardPoints}
      />
    );

    const durationSlider = screen.getByTestId('input-sleep-duration');
    fireEvent.change(durationSlider, { target: { value: '8.5' } });
    fireEvent.click(screen.getByTestId('btn-sleep-quality-Excelente'));
    fireEvent.click(screen.getByTestId('btn-save-sleep-manual'));

    expect(screen.getByTestId('sleep-sync-feedback').textContent).toContain('8.5h');
    expect(screen.getByTestId('sleep-weekly-avg-duration').textContent).toContain('8.5h');
    expect(screen.getByTestId('sleep-weekly-avg-quality').textContent).toContain('Excelente');
    expect(onUpdateProfile).toHaveBeenCalledTimes(1);
    expect(onAwardPoints).toHaveBeenCalledTimes(1);

    const stored = JSON.parse(localStorage.getItem(SLEEP_LOGS_STORAGE_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].durationHours).toBe(8.5);
    expect(stored[0].quality).toBe('Excelente');
    expect(stored[0].source).toBe('manual');
  });

  it('imports sleep records from Apple Health and Google Fit and updates dashboard weekly trend', async () => {
    mockSyncAppleHealthSleep
      .mockResolvedValueOnce({
        logs: [],
        connected: false,
        source: 'apple_health',
        channel: 'unavailable_on_browser',
        syncedAt: new Date().toISOString(),
        message: 'Aguardando conexão.',
      })
      .mockResolvedValueOnce({
        logs: [
          {
            id: 'apple-real-1',
            date: new Date().toISOString(),
            durationHours: 8.1,
            quality: 'Excelente',
            source: 'apple_health',
          },
        ],
        connected: true,
        source: 'apple_health',
        channel: 'cloud_webhook',
        syncedAt: new Date().toISOString(),
        message: '1 registros sincronizados do Apple Health via automação iOS.',
      });

    mockAuthorizeAndSyncGoogleFit
      .mockResolvedValueOnce({
        logs: [],
        connected: false,
        source: 'google_fit',
        syncedAt: new Date().toISOString(),
        message: 'Google Fit aguardando conexão.',
      })
      .mockResolvedValueOnce({
        logs: [
          {
            id: 'gfit-real-1',
            date: new Date(Date.now() - 86400000).toISOString(),
            durationHours: 7.4,
            quality: 'Bom',
            source: 'google_fit',
          },
        ],
        connected: true,
        source: 'google_fit',
        syncedAt: new Date().toISOString(),
        message: '1 sessões de sono sincronizadas do Google Fit.',
      });

    render(<SleepMonitor variant="dashboard" />);

    expect(screen.getByTestId('dashboard-sleep-monitor')).toBeTruthy();
    expect(screen.getByTestId('sleep-weekly-chart')).toBeTruthy();

    fireEvent.click(screen.getByTestId('btn-toggle-dashboard-sleep-form'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-import-apple-health'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('sleep-sync-feedback').textContent).toContain('Apple Health');
    });
    expect(screen.getByTestId('sleep-weekly-avg-duration').textContent).not.toContain('—');

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-import-google-fit'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('sleep-sync-feedback').textContent).toContain('Google Fit');
    });
    expect(screen.getByTestId('sleep-30day-quality-chart')).toBeTruthy();
    expect(
      screen.getByTestId('mock-sleep-30day-linechart').getAttribute('data-points')
    ).toBe('30');
  });

  it('triggers morning prompt banner when wake time window is reached and supports 1-click quality log', () => {
    const todayKey = formatLocalDateKey(new Date());
    const now = new Date();
    // Schedule habitual wake time 1 hour earlier today with 0 delay so it is due now
    const pastHour = Math.max(0, now.getHours() - 1);
    const wakeHHMM = `${String(pastHour).padStart(2, '0')}:00`;
    const notificationSpy = vi.fn();
    window.addEventListener('app:notification', notificationSpy);

    const onUpdateProfile = vi.fn();
    const profile: UserProfile = {
      name: 'Marina',
      restrictions: [],
      allergies: [],
      goals: 'Qualidade do sono',
      equipment: [],
      sleepLogs: [
        {
          id: 'prev-1',
          date: '2026-12-01T08:00:00Z',
          durationHours: 7.5,
          quality: 'Bom',
          wakeTime: '06:45',
          source: 'manual',
        },
      ],
      morningSleepReminder: {
        enabled: true,
        wakeTime: wakeHHMM,
        delayMinutes: 0,
        pushEnabled: false,
      },
    };

    try {
      render(
        <SleepMonitor
          variant="full"
          profile={profile}
          onUpdateProfile={onUpdateProfile}
        />
      );

      if (now.getHours() >= 1 && now.getHours() < 22) {
        expect(screen.getByTestId('morning-sleep-prompt-banner')).toBeTruthy();
        expect(notificationSpy).toHaveBeenCalled();

        // Detect habitual wake time from existing historical logs (06:45)
        fireEvent.click(screen.getByTestId('btn-detect-habitual-waketime'));
        expect(screen.getByTestId('sleep-sync-feedback').textContent).toContain('06:45');

        fireEvent.click(screen.getByTestId('btn-morning-quick-quality-Bom'));
        expect(screen.queryByTestId('morning-sleep-prompt-banner')).toBeNull();
        expect(screen.getByTestId('sleep-sync-feedback').textContent).toContain('Bom');

        const storedLogs = JSON.parse(localStorage.getItem(SLEEP_LOGS_STORAGE_KEY) || '[]');
        expect(storedLogs.some((l: SleepLog) => l.date.startsWith(todayKey))).toBe(true);
      }

      // Test configuring wake time & delay manually
      fireEvent.change(screen.getByTestId('input-sleep-habitual-waketime'), {
        target: { value: '07:30' },
      });
      fireEvent.change(screen.getByTestId('select-sleep-reminder-delay'), {
        target: { value: '30' },
      });
      expect(screen.getByTestId('sleep-morning-scheduled-time').textContent).toContain('08:00');

      const storedReminder = JSON.parse(
        localStorage.getItem(MORNING_SLEEP_REMINDER_KEY) || '{}'
      );
      expect(storedReminder.wakeTime).toBe('07:30');
      expect(storedReminder.delayMinutes).toBe(30);
    } finally {
      window.removeEventListener('app:notification', notificationSpy);
    }
  });
});

describe('30-day sleep quality Recharts data & automatic morning reminder utilities', () => {
  it('builds a 30-day quality series preserving gaps as null and calculating improvement delta', () => {
    const refDate = new Date('2026-12-08T12:00:00Z');
    const logs: SleepLog[] = [
      { id: 'd1', date: '2026-11-12T08:00:00Z', durationHours: 6.0, quality: 'Ruim', source: 'manual' },
      { id: 'd2', date: '2026-11-20T08:00:00Z', durationHours: 6.5, quality: 'Regular', source: 'manual' },
      { id: 'd3', date: '2026-12-06T08:00:00Z', durationHours: 8.0, quality: 'Bom', source: 'apple_health' },
      { id: 'd4', date: '2026-12-08T08:00:00Z', durationHours: 8.5, quality: 'Excelente', source: 'google_fit' },
    ];

    const series = build30DaySleepQualitySeries(logs, refDate);
    expect(series.days).toHaveLength(30);
    expect(series.loggedDaysCount).toBe(4);
    expect(series.averageQualityScore).toBe(3.5);
    expect(series.averageQualityLabel).toBe('Bom');
    expect(series.trendDirection).toBe('up');
    expect(series.qualityDelta).toBe(2);
    expect(series.days.filter((d) => d.qualityScore === null)).toHaveLength(26);
  });

  it('infers habitual wake-up time and schedules morning reminder accurately', () => {
    const logs: SleepLog[] = [
      { id: 'w1', date: '2026-12-06T08:00:00Z', durationHours: 7.5, quality: 'Bom', wakeTime: '06:30' },
      { id: 'w2', date: '2026-12-07T08:00:00Z', durationHours: 7.5, quality: 'Bom', wakeTime: '07:00' },
    ];

    expect(inferHabitualWakeTime(logs)).toBe('06:45');
    expect(computeReminderTriggerTime('06:45', 15)).toBe('07:00');
    expect(computeReminderTriggerTime('23:50', 20)).toBe('00:10');

    const cfg: MorningSleepReminderConfig = {
      enabled: true,
      wakeTime: '07:00',
      delayMinutes: 15,
    };

    const beforeWake = shouldTriggerMorningSleepReminder(cfg, logs, new Date(2026, 11, 8, 7, 10));
    expect(beforeWake.shouldTrigger).toBe(false);
    expect(beforeWake.reason).toBe('before_wake_window');

    const dueNow = shouldTriggerMorningSleepReminder(cfg, logs, new Date(2026, 11, 8, 7, 30));
    expect(dueNow.shouldTrigger).toBe(true);
    expect(dueNow.reason).toBe('due');

    const alreadyLogged = shouldTriggerMorningSleepReminder(
      cfg,
      [{ id: 'today', date: '2026-12-08T08:00:00Z', durationHours: 8, quality: 'Bom' }],
      new Date(2026, 11, 8, 8, 0)
    );
    expect(alreadyLogged.shouldTrigger).toBe(false);
    expect(alreadyLogged.reason).toBe('already_logged_today');

    const alreadyTriggered = shouldTriggerMorningSleepReminder(
      { ...cfg, lastTriggeredDate: '2026-12-08' },
      logs,
      new Date(2026, 11, 8, 9, 0)
    );
    expect(alreadyTriggered.shouldTrigger).toBe(false);
    expect(alreadyTriggered.reason).toBe('already_triggered_today');
  });
});

describe('Sleep Wind-Down (Preparação para Dormir) gradual dimming & notifications', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.style.removeProperty('--app-brightness');
    delete document.documentElement.dataset.sleepWinddown;
    delete document.documentElement.dataset.sleepWinddownPreview;
  });

  it('evaluates gradual brightness reduction over fadeDurationMinutes and midnight rollover', () => {
    const cfg: SleepWindDownConfig = {
      enabled: true,
      startTime: '22:00',
      fadeDurationMinutes: 30,
      targetBrightnessPercent: 50,
      activities: ['Meditação guiada', 'Leitura leve'],
    };

    const beforeStart = evaluateSleepWindDownState(cfg, new Date(2026, 11, 8, 21, 30));
    expect(beforeStart.isActive).toBe(false);
    expect(beforeStart.currentBrightnessPercent).toBe(100);
    expect(shouldTriggerWindDownNotification(cfg, beforeStart)).toBe(false);

    // At 22:00 (exact start) -> notification due & initial gentle brightness dip
    const atStart = evaluateSleepWindDownState(cfg, new Date(2026, 11, 8, 22, 0));
    expect(atStart.isActive).toBe(true);
    expect(atStart.currentBrightnessPercent).toBe(95);
    expect(shouldTriggerWindDownNotification(cfg, atStart)).toBe(true);

    // Halfway through 30-min fade (22:15) -> 75%
    const midFade = evaluateSleepWindDownState(cfg, new Date(2026, 11, 8, 22, 15));
    expect(midFade.isActive).toBe(true);
    expect(midFade.currentBrightnessPercent).toBe(75);
    expect(midFade.brightnessCssValue).toBe('0.75');

    // Completed 30-min fade (22:30) -> target 50%
    const fullFade = evaluateSleepWindDownState(cfg, new Date(2026, 11, 8, 22, 30));
    expect(fullFade.isActive).toBe(true);
    expect(fullFade.currentBrightnessPercent).toBe(50);
    expect(fullFade.brightnessCssValue).toBe('0.50');

    // After midnight inside 4h window -> same cycleDateKey '2026-12-08'
    const afterMidnight = evaluateSleepWindDownState(cfg, new Date(2026, 11, 9, 0, 15));
    expect(afterMidnight.isActive).toBe(true);
    expect(afterMidnight.cycleDateKey).toBe('2026-12-08');
  });

  it('renders Preparação para Dormir tab, configures schedule/activities, dims brightness gradually and dispatches notification', () => {
    vi.useFakeTimers();
    const notificationSpy = vi.fn();
    window.addEventListener('app:notification', notificationSpy);
    const onUpdateProfile = vi.fn();

    try {
      render(<SleepMonitor variant="full" onUpdateProfile={onUpdateProfile} />);

      fireEvent.click(screen.getByTestId('tab-sleep-winddown'));
      expect(screen.getByTestId('sleep-winddown-panel')).toBeTruthy();

      fireEvent.click(screen.getByTestId('btn-toggle-sleep-winddown'));
      fireEvent.change(screen.getByTestId('input-sleep-winddown-time'), {
        target: { value: '21:45' },
      });
      fireEvent.change(screen.getByTestId('select-sleep-winddown-fade'), {
        target: { value: '45' },
      });
      fireEvent.change(screen.getByTestId('input-sleep-winddown-brightness'), {
        target: { value: '60' },
      });

      const saved = JSON.parse(localStorage.getItem(SLEEP_WINDDOWN_STORAGE_KEY) || '{}');
      expect(saved.enabled).toBe(true);
      expect(saved.startTime).toBe('21:45');
      expect(saved.fadeDurationMinutes).toBe(45);
      expect(saved.targetBrightnessPercent).toBe(60);

      // Add custom relaxing activity
      fireEvent.change(screen.getByTestId('input-custom-winddown-activity'), {
        target: { value: 'Música calma' },
      });
      fireEvent.click(screen.getByTestId('btn-add-custom-winddown-activity'));
      expect(screen.getByTestId('btn-winddown-activity-Música calma')).toBeTruthy();

      // Trigger gradual dimming preview + notification suggesting relaxing activities
      fireEvent.click(screen.getByTestId('btn-preview-sleep-winddown'));

      expect(notificationSpy).toHaveBeenCalled();
      const lastNotifDetail =
        notificationSpy.mock.calls[notificationSpy.mock.calls.length - 1][0]?.detail;
      expect(lastNotifDetail?.title).toContain('Preparação para Dormir');
      expect(lastNotifDetail?.message).toContain('Meditação guiada');

      // Initial step dims to 90% (100 - 40*0.25)
      expect(screen.getByTestId('sleep-winddown-current-brightness').textContent).toBe('90%');
      expect(document.documentElement.style.getPropertyValue('--app-brightness')).toBe('0.90');

      // Advance timer through remaining gradual steps down to 60%
      act(() => {
        vi.advanceTimersByTime(2200);
      });
      expect(screen.getByTestId('sleep-winddown-current-brightness').textContent).toBe('60%');
      expect(document.documentElement.style.getPropertyValue('--app-brightness')).toBe('0.60');

      // Restore brightness back to 100%
      fireEvent.click(screen.getByTestId('btn-restore-winddown-brightness'));
      expect(document.documentElement.style.getPropertyValue('--app-brightness')).toBe('1');
    } finally {
      window.removeEventListener('app:notification', notificationSpy);
      vi.useRealTimers();
    }
  });
});


