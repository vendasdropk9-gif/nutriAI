import React, { createContext, useContext, useMemo } from 'react';
import { UserProfile } from '../types';
import {
  CanonicalDailyGoals,
  UnifiedDailyGoals,
  resolveUnifiedDailyGoals,
  applyUnifiedGoalsToProfile,
} from '../lib/nutritionGoals';

interface NutritionGoalsContextValue {
  goals: CanonicalDailyGoals;
  unifiedGoals: UnifiedDailyGoals;
  recalculateGoalsFromProfile: (overrides?: Partial<UnifiedDailyGoals>) => void;
}

const DEFAULT_UNIFIED = resolveUnifiedDailyGoals(null);

const NutritionGoalsContext = createContext<NutritionGoalsContextValue>({
  goals: {
    kcal: DEFAULT_UNIFIED.kcal,
    proteinG: DEFAULT_UNIFIED.proteinG,
    waterMl: DEFAULT_UNIFIED.waterMl,
  },
  unifiedGoals: DEFAULT_UNIFIED,
  recalculateGoalsFromProfile: () => {},
});

interface NutritionGoalsProviderProps {
  profile: UserProfile | null;
  onUpdateProfile?: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  children: React.ReactNode;
}

export const NutritionGoalsProvider: React.FC<NutritionGoalsProviderProps> = ({
  profile,
  onUpdateProfile,
  children,
}) => {
  const unifiedGoals = useMemo(() => resolveUnifiedDailyGoals(profile), [
    profile?.dailyGoals?.kcal,
    profile?.dailyGoals?.proteinG,
    profile?.dailyGoals?.waterMl,
    profile?.macroTargets?.calories,
    profile?.macroTargets?.protein,
    profile?.macroTargets?.carbs,
    profile?.macroTargets?.fat,
    profile?.masterPlan?.dailyCalories,
    profile?.masterPlan?.macros?.protein,
    profile?.masterPlan?.macros?.carbs,
    profile?.masterPlan?.macros?.fat,
    profile?.waterGoal,
    profile?.fiberGoal,
    profile?.weight,
    profile?.height,
    profile?.age,
    profile?.activityLevel,
    profile?.goalType,
    profile?.goals,
  ]);

  const goals = useMemo<CanonicalDailyGoals>(
    () => ({
      kcal: unifiedGoals.kcal,
      proteinG: unifiedGoals.proteinG,
      waterMl: unifiedGoals.waterMl,
    }),
    [unifiedGoals.kcal, unifiedGoals.proteinG, unifiedGoals.waterMl]
  );

  const recalculateGoalsFromProfile = (overrides?: Partial<UnifiedDailyGoals>) => {
    if (!onUpdateProfile) return;
    onUpdateProfile((prev) => {
      if (!prev) return prev;
      return applyUnifiedGoalsToProfile(prev, overrides);
    });
  };

  const value = useMemo(
    () => ({
      goals,
      unifiedGoals,
      recalculateGoalsFromProfile,
    }),
    [goals, unifiedGoals]
  );

  return (
    <NutritionGoalsContext.Provider value={value}>
      {children}
    </NutritionGoalsContext.Provider>
  );
};

export function useNutritionGoalsContext(): NutritionGoalsContextValue {
  return useContext(NutritionGoalsContext);
}
