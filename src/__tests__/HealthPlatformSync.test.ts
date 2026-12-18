import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  authorizeAndSyncGoogleFit,
  clearGoogleFitAccessToken,
  parseAppleHealthExportXml,
  syncAppleHealthSleep,
} from '../lib/healthPlatformSync';

describe('healthPlatformSync', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    clearGoogleFitAccessToken();
    delete (window as any).NutriHealthKit;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete (window as any).NutriHealthKit;
    vi.restoreAllMocks();
  });

  it('parses official Apple Health export.xml sleep records with Deep/REM stage ratios', () => {
    const sampleXml = `
      <HealthData locale="pt_BR">
        <Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleepDeep" startDate="2026-12-07 23:00:00 -0300" endDate="2026-12-08 01:00:00 -0300" />
        <Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleepREM" startDate="2026-12-08 01:00:00 -0300" endDate="2026-12-08 03:00:00 -0300" />
        <Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleepCore" startDate="2026-12-08 03:00:00 -0300" endDate="2026-12-08 07:00:00 -0300" />
        <Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAwake" startDate="2026-12-08 03:00:00 -0300" endDate="2026-12-08 03:15:00 -0300" />
      </HealthData>
    `;

    const parsed = parseAppleHealthExportXml(sampleXml);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].source).toBe('apple_health');
    expect(parsed[0].durationHours).toBe(8);
    expect(parsed[0].deepSleepMinutes).toBe(120);
    expect(parsed[0].remSleepMinutes).toBe(120);
    expect(parsed[0].quality).toBe('Excelente');
  });

  it('fetches real sleep sessions and stage aggregates from Google Fit REST API', async () => {
    const startMs = new Date('2026-12-07T23:00:00.000Z').getTime();
    const endMs = new Date('2026-12-08T07:00:00.000Z').getTime();

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sessions')) {
        return new Response(
          JSON.stringify({
            session: [
              {
                id: 'sleep-session-1',
                name: 'Sono Noturno',
                startTimeMillis: String(startMs),
                endTimeMillis: String(endMs),
                activityType: 72,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          bucket: [
            {
              dataset: [
                {
                  point: [
                    {
                      value: [{ intVal: 5 }],
                      startTimeNanos: String(startMs * 1e6),
                      endTimeNanos: String((startMs + 100 * 60000) * 1e6),
                    },
                    {
                      value: [{ intVal: 6 }],
                      startTimeNanos: String((startMs + 100 * 60000) * 1e6),
                      endTimeNanos: String((startMs + 190 * 60000) * 1e6),
                    },
                    {
                      value: [{ intVal: 4 }],
                      startTimeNanos: String((startMs + 190 * 60000) * 1e6),
                      endTimeNanos: String(endMs * 1e6),
                    },
                  ],
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    globalThis.fetch = fetchMock as any;

    const result = await authorizeAndSyncGoogleFit(30, {
      interactive: false,
      accessTokenOverride: 'test-gfit-token',
    });

    expect(result.connected).toBe(true);
    expect(result.logs).toHaveLength(1);
    expect(result.logs[0].durationHours).toBe(8);
    expect(result.logs[0].quality).toBe('Excelente');
    expect(result.logs[0].deepSleepMinutes).toBe(100);
    expect(result.logs[0].remSleepMinutes).toBe(90);
    expect(result.logs[0].source).toBe('google_fit');
  });

  it('uses native iOS HealthKit bridge when running inside iOS WebKit wrapper', async () => {
    (window as any).NutriHealthKit = {
      fetchSleepSamples: vi.fn().mockResolvedValue([
        {
          date: '2026-12-08T07:00:00.000Z',
          durationHours: 7.8,
          quality: 'Excelente',
        },
      ]),
    };

    const result = await syncAppleHealthSleep();
    expect(result.connected).toBe(true);
    expect(result.channel).toBe('ios_native_bridge');
    expect(result.logs).toHaveLength(1);
    expect(result.logs[0].source).toBe('apple_health');
    expect(result.logs[0].durationHours).toBe(7.8);
  });
});
