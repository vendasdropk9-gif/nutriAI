import { UserProfile } from '../types';
import { resolveUnifiedDailyGoals } from './nutritionGoals';
import { getLocalDateKey } from './hydrationUtils';
import { getActiveLocale } from './formatters';
import { localizeIntensity } from './i18nHelpers';

export interface HydrationAnalysis {
  temperature?: number;
  apparentTemperature?: number;
  maxTemperatureToday?: number;
  locationName?: string;
  latitude?: number;
  longitude?: number;
  isHighHeat: boolean;
  suggestedHeatWaterBonus: number;
  heatSuggestionMessage?: string;
  climateCondition: 'quente' | 'moderado' | 'frio' | 'calor_extremo' | 'indisponivel';
  hasWorkoutToday: boolean;
  workoutIntensity?: string;
  recommendedIntervalMinutes: number;
  recommendedWaterTotal: number;
  pushTitle: string;
  pushMessage: string;
  geolocationStatus?: 'granted' | 'prompt' | 'denied' | 'unsupported' | 'simulated';
}

const TEST_HIGH_HEAT_STORAGE_KEY = 'nutri_test_high_heat_temperature';

export function getTestHighHeatTemperature(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = localStorage.getItem(TEST_HIGH_HEAT_STORAGE_KEY);
    if (val !== null) {
      const parsed = parseFloat(val);
      if (!isNaN(parsed)) return parsed;
    }
  } catch (e) {}
  return null;
}

export function setTestHighHeatTemperature(temp: number | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (temp === null) {
      localStorage.removeItem(TEST_HIGH_HEAT_STORAGE_KEY);
    } else {
      localStorage.setItem(TEST_HIGH_HEAT_STORAGE_KEY, temp.toString());
    }
    window.dispatchEvent(new CustomEvent('nutri:heat-temperature-changed', { detail: temp }));
  } catch (e) {}
}

function formatLocationFromTimezone(tz?: string, lat?: number, lon?: number): string | undefined {
  if (!tz) return lat && lon ? `${lat.toFixed(1)}°, ${lon.toFixed(1)}°` : undefined;
  const clean = tz.split('/').pop()?.replace(/_/g, ' ');
  if (!clean) return undefined;
  const mapping: Record<string, string> = {
    'Sao Paulo': 'São Paulo, SP',
    'Rio de Janeiro': 'Rio de Janeiro, RJ',
    'Brasilia': 'Brasília, DF',
    'Belo Horizonte': 'Belo Horizonte, MG',
    'Salvador': 'Salvador, BA',
    'Fortaleza': 'Fortaleza, CE',
    'Recife': 'Recife, PE',
    'Curitiba': 'Curitiba, PR',
    'Porto Alegre': 'Porto Alegre, RS',
    'Manaus': 'Manaus, AM',
    'Belem': 'Belém, PA',
    'Goiania': 'Goiânia, GO',
    'Campinas': 'Campinas, SP',
    'Cuiaba': 'Cuiabá, MT',
    'Campo Grande': 'Campo Grande, MS',
    'Natal': 'Natal, RN',
    'Maceio': 'Maceió, AL',
    'Teresina': 'Teresina, PI',
    'Florianopolis': 'Florianópolis, SC',
    'Vitoria': 'Vitória, ES'
  };
  return mapping[clean] || clean;
}

export async function analyzeSmartHydration(profile: UserProfile | null): Promise<HydrationAnalysis> {
  let temperature: number | undefined;
  let apparentTemperature: number | undefined;
  let maxTemperatureToday: number | undefined;
  let locationName: string | undefined;
  let latitude: number | undefined;
  let longitude: number | undefined;
  let geolocationStatus: HydrationAnalysis['geolocationStatus'] = 'unsupported';

  const testTemp = getTestHighHeatTemperature();
  const isSimulated = testTemp !== null;

  const isEn = getActiveLocale().startsWith('en');

  if (isSimulated) {
    temperature = testTemp;
    apparentTemperature = testTemp + 2;
    maxTemperatureToday = Math.max(testTemp, testTemp + 1);
    locationName = isEn ? 'Custom Weather' : 'Clima Personalizado';
    geolocationStatus = 'simulated';
  } else {
    try {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        geolocationStatus = 'prompt';
        await new Promise<void>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            async (pos) => {
              geolocationStatus = 'granted';
              try {
                latitude = pos.coords.latitude;
                longitude = pos.coords.longitude;
                const res = await fetch(
                  `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,apparent_temperature&daily=temperature_2m_max&timezone=auto`
                );
                const data = await res.json();
                if (data?.current?.temperature_2m !== undefined) {
                  temperature = data.current.temperature_2m;
                }
                if (data?.current?.apparent_temperature !== undefined) {
                  apparentTemperature = data.current.apparent_temperature;
                }
                if (Array.isArray(data?.daily?.temperature_2m_max) && data.daily.temperature_2m_max.length > 0) {
                  maxTemperatureToday = data.daily.temperature_2m_max[0];
                }
                if (data?.timezone) {
                  locationName = formatLocationFromTimezone(data.timezone, latitude, longitude);
                } else {
                  locationName = `${latitude.toFixed(1)}°, ${longitude.toFixed(1)}°`;
                }
              } catch (e) {
                // Keep undefined when weather API fails
              }
              resolve();
            },
            () => {
              geolocationStatus = 'denied';
              resolve();
            },
            { timeout: 4000, enableHighAccuracy: false }
          );
        });
      }
    } catch (e) {
      geolocationStatus = 'unsupported';
    }
  }

  const effectiveMaxOrCurrent =
    temperature !== undefined ? Math.max(temperature, maxTemperatureToday ?? temperature) : undefined;
  const isHighHeat =
    (temperature !== undefined && temperature > 30) ||
    (maxTemperatureToday !== undefined && maxTemperatureToday > 30);

  let climateCondition: HydrationAnalysis['climateCondition'] = 'indisponivel';
  if (temperature !== undefined) {
    if (isHighHeat || temperature >= 32) {
      climateCondition = 'calor_extremo';
    } else if (temperature >= 26) {
      climateCondition = 'quente';
    } else if (temperature <= 20) {
      climateCondition = 'frio';
    } else {
      climateCondition = 'moderado';
    }
  }

  const todayStr = getLocalDateKey();
  const workoutLogs = profile?.workoutLogs || [];
  const todayWorkout = workoutLogs.find((log) => {
    if (!log.date || !log.completed) return false;
    return getLocalDateKey(log.date) === todayStr;
  });

  // Always start from the single unified water goal (35ml/kg or explicit waterGoal)
  const unifiedGoals = resolveUnifiedDailyGoals(profile);
  const recommendedWaterTotal = unifiedGoals.waterMl;
  let intervalMinutes = profile?.waterReminderIntervalMinutes || 60;

  const suggestedHeatWaterBonus =
    isHighHeat && effectiveMaxOrCurrent !== undefined ? (effectiveMaxOrCurrent >= 34 ? 750 : 500) : 0;

  if (isHighHeat) {
    intervalMinutes = Math.max(30, intervalMinutes - 20);
  } else if (climateCondition === 'frio') {
    intervalMinutes += 10;
  }

  if (todayWorkout) {
    intervalMinutes = Math.max(25, intervalMinutes - 15);
  }

  const climateConditionLabel = isEn
    ? (({
        calor_extremo: 'Extreme heat',
        quente: 'Warm',
        moderado: 'Mild',
        frio: 'Cool',
        indisponivel: 'Unavailable',
      } as Record<string, string>)[climateCondition] || climateCondition)
    : (({
        calor_extremo: 'Calor extremo',
        quente: 'Quente',
        moderado: 'Moderado',
        frio: 'Frio',
        indisponivel: 'Indisponível',
      } as Record<string, string>)[climateCondition] || climateCondition);

  const workoutIntensityDisplay = todayWorkout?.intensity
    ? localizeIntensity(todayWorkout.intensity, isEn)
    : undefined;

  let pushTitle = isEn ? '💧 Smart Hydration Break' : '💧 Pausa Inteligente de Hidratação';
  let pushMessage = isEn
    ? (temperature !== undefined
        ? `Current weather: ${Math.round(temperature)}°C (${climateConditionLabel}).`
        : 'Keep up with your daily hydration goal for maximum energy and focus.')
    : (temperature !== undefined
        ? `Clima atual: ${Math.round(temperature)}°C (${climateConditionLabel}).`
        : 'Mantenha sua meta diária de hidratação em dia para máxima energia e foco.');
  let heatSuggestionMessage: string | undefined;

  if (isHighHeat && temperature !== undefined && effectiveMaxOrCurrent !== undefined) {
    pushTitle = isEn
      ? `☀️ Local Heat Alert (${Math.round(effectiveMaxOrCurrent)}°C > 30°C)`
      : `☀️ Alerta de Calor Local (${Math.round(effectiveMaxOrCurrent)}°C > 30°C)`;
    heatSuggestionMessage = isEn
      ? `Local forecast${locationName ? ` in ${locationName}` : ''} shows ${Math.round(temperature)}°C heat (high ${Math.round(effectiveMaxOrCurrent)}°C). We suggest raising your goal by +${suggestedHeatWaterBonus}ml today and drinking water every ${intervalMinutes} minutes.`
      : `Previsão local${locationName ? ` em ${locationName}` : ''} indica calor de ${Math.round(temperature)}°C (máx ${Math.round(effectiveMaxOrCurrent)}°C). Sugerimos elevar sua meta em +${suggestedHeatWaterBonus}ml hoje e beber água a cada ${intervalMinutes} minutos.`;
    pushMessage = heatSuggestionMessage;
  } else if (todayWorkout) {
    pushMessage = isEn
      ? `Based on today's workout (${workoutIntensityDisplay}, ${todayWorkout.durationMinutes} min), stay on top of your hydration.`
      : `Com base no seu treino de hoje (${todayWorkout.intensity}, ${todayWorkout.durationMinutes}min), mantenha a reposição hídrica em dia.`;
  } else if (temperature !== undefined) {
    pushMessage += isEn
      ? ' Stay on track with your daily goal for maximum energy and focus.'
      : ' Mantenha sua meta diária em dia para máxima energia e foco.';
  }

  return {
    temperature: temperature !== undefined ? Math.round(temperature) : undefined,
    apparentTemperature: apparentTemperature !== undefined ? Math.round(apparentTemperature) : undefined,
    maxTemperatureToday: maxTemperatureToday !== undefined ? Math.round(maxTemperatureToday) : undefined,
    locationName,
    latitude,
    longitude,
    isHighHeat,
    suggestedHeatWaterBonus,
    heatSuggestionMessage,
    climateCondition,
    hasWorkoutToday: !!todayWorkout,
    workoutIntensity: workoutIntensityDisplay,
    recommendedIntervalMinutes: intervalMinutes,
    recommendedWaterTotal,
    pushTitle,
    pushMessage,
    geolocationStatus,
  };
}
