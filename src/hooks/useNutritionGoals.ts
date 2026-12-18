import { useMemo } from 'react';
import { UserProfile } from '../types';
import { CanonicalDailyGoals, resolveUnifiedDailyGoals } from '../lib/nutritionGoals';
import { getLocalDateKey, isLogFromLocalDay } from '../lib/hydrationUtils';

export interface DailyNutritionSummary {
  // Canonical goals object
  goals: CanonicalDailyGoals;

  // Current consumption values
  currentCalories: number;
  currentProtein: number;
  currentCarbs: number;
  currentFat: number;
  currentWater: number;
  currentFiber: number;

  // Goal / Target values
  targetCalories: number;
  targetProtein: number;
  targetCarbs: number;
  targetFat: number;
  targetWater: number;
  targetFiber: number;

  // Remaining values
  remainingCalories: number;
  remainingProtein: number;
  remainingCarbs: number;
  remainingFat: number;
  remainingWater: number;
  remainingFiber: number;

  // Progress percentages (0 - 100%)
  caloriesPercent: number;
  proteinPercent: number;
  carbsPercent: number;
  fatPercent: number;
  waterPercent: number;
  fiberPercent: number;

  // Status flags
  isCaloriesMet: boolean;
  isProteinMet: boolean;
  isWaterMet: boolean;
  isFiberMet: boolean;

  // Log counts
  mealCountToday: number;
  hydrationCountToday: number;
  dateStr: string;
}

/**
 * Custom Hook: useNutritionGoals
 *
 * Efficiently computes, aggregates, and memoizes daily nutrition summaries
 * (calories, protein, carbs, fat, fiber, and hydration) from ONE single goal source.
 */
export function useNutritionGoals(
  profile: UserProfile | null,
  targetDate?: string
): DailyNutritionSummary {
  const dateStr = useMemo(() => {
    return targetDate || getLocalDateKey();
  }, [targetDate]);

  return useMemo(() => {
    // 1. Filter today's intake logs efficiently
    const intakeLogs = profile?.intakeLogs || [];
    const todayIntakeLogs = intakeLogs.filter(log => isLogFromLocalDay(log.date, dateStr));

    const currentCalories = Math.round(
      todayIntakeLogs.reduce((acc, log) => acc + (log.actual?.calories || log.planned?.calories || 0), 0)
    );
    const currentProtein = Math.round(
      todayIntakeLogs.reduce((acc, log) => acc + (log.actual?.protein || log.planned?.protein || 0), 0)
    );
    const currentCarbs = Math.round(
      todayIntakeLogs.reduce((acc, log) => acc + (log.actual?.carbs || log.planned?.carbs || 0), 0)
    );
    const currentFat = Math.round(
      todayIntakeLogs.reduce((acc, log) => acc + (log.actual?.fat || log.planned?.fat || 0), 0)
    );
    const currentFiber = Math.round(
      todayIntakeLogs.reduce((acc, log) => acc + (log.actual?.fiber || log.planned?.fiber || 0), 0)
    );

    // 2. Filter today's hydration logs efficiently
    const hydrationLogs = profile?.hydrationLogs || [];
    const todayHydrationLogs = hydrationLogs.filter(log => isLogFromLocalDay(log.date, dateStr));

    const currentWater = todayHydrationLogs.reduce((acc, log) => acc + (Number(log.amount) || 0), 0);

    // 3. Resolve single unified targets from canonical calculator/store
    const unified = resolveUnifiedDailyGoals(profile);
    const targetCalories = unified.kcal;
    const targetProtein = unified.proteinG;
    const targetCarbs = unified.carbsG;
    const targetFat = unified.fatG;
    const targetWater = unified.waterMl;
    const targetFiber = unified.fiberG;

    // 4. Calculate progress percentages
    const caloriesPercent = Math.min(100, Math.round((currentCalories / (targetCalories || 1)) * 100));
    const proteinPercent = Math.min(100, Math.round((currentProtein / (targetProtein || 1)) * 100));
    const carbsPercent = Math.min(100, Math.round((currentCarbs / (targetCarbs || 1)) * 100));
    const fatPercent = Math.min(100, Math.round((currentFat / (targetFat || 1)) * 100));
    const waterPercent = Math.min(100, Math.round((currentWater / (targetWater || 1)) * 100));
    const fiberPercent = Math.min(100, Math.round((currentFiber / (targetFiber || 1)) * 100));

    // 5. Calculate remaining values
    const remainingCalories = Math.max(0, targetCalories - currentCalories);
    const remainingProtein = Math.max(0, targetProtein - currentProtein);
    const remainingCarbs = Math.max(0, targetCarbs - currentCarbs);
    const remainingFat = Math.max(0, targetFat - currentFat);
    const remainingWater = Math.max(0, targetWater - currentWater);
    const remainingFiber = Math.max(0, targetFiber - currentFiber);

    return {
      goals: {
        kcal: targetCalories,
        proteinG: targetProtein,
        waterMl: targetWater,
      },

      currentCalories,
      currentProtein,
      currentCarbs,
      currentFat,
      currentWater,
      currentFiber,

      targetCalories,
      targetProtein,
      targetCarbs,
      targetFat,
      targetWater,
      targetFiber,

      remainingCalories,
      remainingProtein,
      remainingCarbs,
      remainingFat,
      remainingWater,
      remainingFiber,

      caloriesPercent,
      proteinPercent,
      carbsPercent,
      fatPercent,
      waterPercent,
      fiberPercent,

      isCaloriesMet: currentCalories >= targetCalories,
      isProteinMet: currentProtein >= targetProtein,
      isWaterMet: currentWater >= targetWater,
      isFiberMet: currentFiber >= targetFiber,

      mealCountToday: todayIntakeLogs.length,
      hydrationCountToday: todayHydrationLogs.length,
      dateStr
    };
  }, [
    profile?.intakeLogs,
    profile?.hydrationLogs,
    profile?.dailyGoals,
    profile?.macroTargets,
    profile?.masterPlan,
    profile?.weight,
    profile?.height,
    profile?.age,
    profile?.activityLevel,
    profile?.goalType,
    profile?.goals,
    profile?.waterGoal,
    profile?.fiberGoal,
    dateStr
  ]);
}

export default useNutritionGoals;
