import { UserProfile, MasterPlanStrategy, MacroTargets } from '../types.js';
import { isValidAge, isValidHeight, isValidWeight } from './profileValidation.js';

export type ActivityLevelKey = 'sedentario' | 'leve' | 'moderado' | 'intenso';
export type GoalTypeKey = 'perder' | 'manter' | 'ganhar';

export interface CanonicalDailyGoals {
  kcal: number;
  proteinG: number;
  waterMl: number;
}

export interface UnifiedDailyGoals extends CanonicalDailyGoals {
  carbsG: number;
  fatG: number;
  fiberG: number;
  goalType: GoalTypeKey;
  activityLevel: ActivityLevelKey;
}

export const ACTIVITY_FACTORS: Record<ActivityLevelKey, number> = {
  sedentario: 1.2,
  leve: 1.375,
  moderado: 1.55,
  intenso: 1.725,
};

export const ACTIVITY_LABELS: Record<ActivityLevelKey, string> = {
  sedentario: 'Sedentário (1.2x)',
  leve: 'Leve (1.375x)',
  moderado: 'Moderado (1.55x)',
  intenso: 'Intenso (1.725x)',
};

export const DEFAULT_BIOMETRICS = {
  weight: 70,
  height: 170,
  age: 30,
  activityLevel: 'moderado' as ActivityLevelKey,
  goalType: 'perder' as GoalTypeKey,
};

/**
 * Normalizes any legacy or free-text activity level into one of the 4 canonical keys.
 */
export function normalizeActivityLevel(raw?: string | null): ActivityLevelKey {
  const s = (raw || '').toLowerCase().trim();
  if (s.includes('sedent')) return 'sedentario';
  if (s.includes('leve') || s.includes('light')) return 'leve';
  if (s.includes('intens') || s.includes('ativ') || s.includes('very') || s.includes('high')) return 'intenso';
  return 'moderado';
}

/**
 * Normalizes goal type from explicit goalType or profile.goals text.
 */
export function normalizeGoalType(goalType?: string | null, goalsText?: string | null): GoalTypeKey {
  if (goalType === 'ganhar' || goalType === 'perder' || goalType === 'manter') return goalType;
  const raw = `${goalType || ''} ${goalsText || ''}`.toLowerCase();
  if (
    raw.includes('manter') ||
    raw.includes('manuten') ||
    raw.includes('equilibr') ||
    raw.includes('maintain') ||
    raw.includes('saud')
  ) {
    return 'manter';
  }
  if (
    raw.includes('ganhar') ||
    raw.includes('hipertrofia') ||
    raw.includes('massa') ||
    raw.includes('muscle') ||
    raw.includes('bulk')
  ) {
    return 'ganhar';
  }
  return 'perder';
}

export function getGoalDisplayLabel(goalType: GoalTypeKey): string {
  if (goalType === 'ganhar') return 'Ganhar massa';
  if (goalType === 'manter') return 'Manter peso';
  return 'Perder peso';
}

/**
 * Canonical single-formula daily goals calculation:
 * - BMR (Mifflin-St Jeor aprox.): 10*peso + 6.25*altura - 5*idade
 * - TDEE: BMR * fatorAtividade (1.2 | 1.375 | 1.55 | 1.725)
 * - kcal: perder -> max(1200, round(TDEE - 500)); manter -> max(1200, round(TDEE)); ganhar -> round(TDEE + 300)
 * - proteína: perder -> 2.0 g/kg; manter/ganhar -> 1.8 g/kg
 * - água: 35 ml/kg
 */
export function calculateUnifiedDailyGoals(params: {
  weight?: number | null;
  height?: number | null;
  age?: number | null;
  activityLevel?: string | null;
  goalType?: string | null;
  goalsText?: string | null;
}): UnifiedDailyGoals {
  const weight = isValidWeight(params.weight) ? Number(params.weight) : DEFAULT_BIOMETRICS.weight;
  const height = isValidHeight(params.height) ? Number(params.height) : DEFAULT_BIOMETRICS.height;
  const age = isValidAge(params.age) ? Number(params.age) : DEFAULT_BIOMETRICS.age;
  const activityLevel = normalizeActivityLevel(params.activityLevel);
  const goalType = normalizeGoalType(params.goalType, params.goalsText);

  const bmr = 10 * weight + 6.25 * height - 5 * age;
  const tdee = bmr * ACTIVITY_FACTORS[activityLevel];

  const kcal =
    goalType === 'perder'
      ? Math.max(1200, Math.round(tdee - 500))
      : goalType === 'manter'
      ? Math.max(1200, Math.round(tdee))
      : Math.round(tdee + 300);

  const proteinG = Math.round(weight * (goalType === 'perder' ? 2.0 : 1.8));
  const waterMl = Math.round(weight * 35);
  const fatG = Math.max(30, Math.round((kcal * 0.25) / 9));
  const carbsG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
  const fiberG = 25;

  return {
    kcal,
    proteinG,
    waterMl,
    carbsG,
    fatG,
    fiberG,
    goalType,
    activityLevel,
  };
}

/**
 * Resolves ONE canonical unified goal object from a UserProfile.
 * Priority:
 * 1) Explicit unified dailyGoals (with synced macroTargets/masterPlan/waterGoal overrides if user edited them)
 * 2) If biometrics are saved on profile, compute via calculateUnifiedDailyGoals
 * 3) Neutral single baseline computed via calculateUnifiedDailyGoals(DEFAULT_BIOMETRICS)
 */
export function resolveUnifiedDailyGoals(profile?: UserProfile | null): UnifiedDailyGoals {
  const calculated = calculateUnifiedDailyGoals({
    weight: profile?.weight,
    height: profile?.height,
    age: profile?.age,
    activityLevel: profile?.activityLevel,
    goalType: profile?.goalType,
    goalsText: profile?.goals,
  });

  if (!profile) {
    return calculated;
  }

  const kcal =
    (profile.dailyGoals?.kcal && profile.dailyGoals.kcal > 0 ? profile.dailyGoals.kcal : undefined) ??
    (profile.macroTargets?.calories && profile.macroTargets.calories > 0 ? profile.macroTargets.calories : undefined) ??
    (profile.masterPlan?.dailyCalories && profile.masterPlan.dailyCalories > 0 ? profile.masterPlan.dailyCalories : undefined) ??
    calculated.kcal;

  const proteinG =
    (profile.dailyGoals?.proteinG && profile.dailyGoals.proteinG > 0 ? profile.dailyGoals.proteinG : undefined) ??
    (profile.macroTargets?.protein && profile.macroTargets.protein > 0 ? profile.macroTargets.protein : undefined) ??
    (profile.masterPlan?.macros?.protein && profile.masterPlan.macros.protein > 0 ? profile.masterPlan.macros.protein : undefined) ??
    calculated.proteinG;

  const waterMl =
    (profile.dailyGoals?.waterMl && profile.dailyGoals.waterMl > 0 ? profile.dailyGoals.waterMl : undefined) ??
    (profile.waterGoal && profile.waterGoal > 0 ? profile.waterGoal : undefined) ??
    calculated.waterMl;

  const fatG =
    (profile.macroTargets?.fat && profile.macroTargets.fat > 0 ? profile.macroTargets.fat : undefined) ??
    (profile.masterPlan?.macros?.fat && profile.masterPlan.macros.fat > 0 ? profile.masterPlan.macros.fat : undefined) ??
    Math.max(30, Math.round((kcal * 0.25) / 9));

  const carbsG =
    (profile.macroTargets?.carbs && profile.macroTargets.carbs > 0 ? profile.macroTargets.carbs : undefined) ??
    (profile.masterPlan?.macros?.carbs && profile.masterPlan.macros.carbs > 0 ? profile.masterPlan.macros.carbs : undefined) ??
    Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));

  const fiberG = profile.fiberGoal && profile.fiberGoal > 0 ? Math.round(profile.fiberGoal) : 25;

  return {
    kcal: Math.round(kcal),
    proteinG: Math.round(proteinG),
    waterMl: Math.round(waterMl),
    carbsG: Math.round(carbsG),
    fatG: Math.round(fatG),
    fiberG,
    goalType: calculated.goalType,
    activityLevel: calculated.activityLevel,
  };
}

/**
 * Checks whether a profile has completed onboarding with valid biometrics & single daily goals.
 */
export function isOnboardingCompleted(profile?: UserProfile | null): boolean {
  if (!profile) return false;
  if (profile.onboardingCompleted === true) return true;
  // Backward compatibility if profile already has saved valid biometrics and dailyGoals
  const hasBiometrics =
    isValidWeight(profile.weight) &&
    isValidHeight(profile.height) &&
    isValidAge(profile.age);
  const hasExplicitGoals = Boolean(profile.dailyGoals?.kcal && profile.dailyGoals?.proteinG && profile.dailyGoals?.waterMl);
  return hasBiometrics && hasExplicitGoals;
}

export function hasConfiguredPersonalization(
  profile?: Pick<
    UserProfile,
    | 'personalizationCompleted'
    | 'onboardingCompleted'
    | 'masterPlan'
    | 'mealPlan'
    | 'bodyType'
    | 'metabolism'
    | 'dailyGoals'
    | 'planLevel'
  > | null
): boolean {
  if (!profile) return false;

  const masterPlanCalories = Number(profile.masterPlan?.dailyCalories);
  const hasConfiguredMasterPlan = Number.isFinite(masterPlanCalories) && masterPlanCalories > 0;
  const hasConfiguredMealPlan = Object.values(profile.mealPlan || {}).some(
    (day) => Boolean(day?.meals && Object.values(day.meals).some(Boolean))
  );
  const dailyCalories = Number(profile.dailyGoals?.kcal);
  const dailyProtein = Number(profile.dailyGoals?.proteinG);
  const hasConfiguredDailyGoals =
    Number.isFinite(dailyCalories) && dailyCalories > 0 &&
    Number.isFinite(dailyProtein) && dailyProtein > 0;
  const hasPaidPlan = profile.planLevel === 'essencial' || profile.planLevel === 'pro' || profile.planLevel === 'elite';

  return Boolean(profile.personalizationCompleted) ||
    Boolean(profile.onboardingCompleted) ||
    hasPaidPlan ||
    hasConfiguredMasterPlan ||
    hasConfiguredMealPlan ||
    hasConfiguredDailyGoals ||
    Boolean(profile.bodyType && profile.metabolism);
}

/**
 * Applies calculated unified daily goals across ALL legacy & canonical fields of UserProfile
 * so every module stays 100% synchronized.
 */
export function applyUnifiedGoalsToProfile(
  profile: UserProfile,
  customGoals?: Partial<UnifiedDailyGoals>
): UserProfile {
  const base = calculateUnifiedDailyGoals({
    weight: profile.weight,
    height: profile.height,
    age: profile.age,
    activityLevel: customGoals?.activityLevel || profile.activityLevel,
    goalType: customGoals?.goalType || profile.goalType,
    goalsText: profile.goals,
  });

  const kcal = Math.round(customGoals?.kcal ?? base.kcal);
  const proteinG = Math.round(customGoals?.proteinG ?? base.proteinG);
  const waterMl = Math.round(customGoals?.waterMl ?? base.waterMl);
  const fatG = Math.round(customGoals?.fatG ?? Math.max(30, Math.round((kcal * 0.25) / 9)));
  const carbsG = Math.round(
    customGoals?.carbsG ?? Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4))
  );
  const fiberG = Math.round(customGoals?.fiberG ?? profile.fiberGoal ?? 25);

  const macroTargets: MacroTargets = {
    ...(profile.macroTargets || {}),
    calories: kcal,
    protein: proteinG,
    carbs: carbsG,
    fat: fatG,
    enabled: true,
    updatedAt: new Date().toISOString(),
  };

  const masterPlan: MasterPlanStrategy = {
    ...(profile.masterPlan || {}),
    workoutFocus:
      profile.masterPlan?.workoutFocus ||
      (base.goalType === 'ganhar'
        ? 'Hipertrofia e Força'
        : base.goalType === 'manter'
        ? 'Equilíbrio e Condicionamento'
        : 'Queima Calórica e Definição'),
    nutritionFocus: customGoals?.goalType
      ? getGoalDisplayLabel(base.goalType)
      : profile.masterPlan?.nutritionFocus || getGoalDisplayLabel(base.goalType),
    adaptiveNotes: profile.masterPlan?.adaptiveNotes || '',
    dailyCalories: kcal,
    macros: {
      protein: proteinG,
      carbs: carbsG,
      fat: fatG,
    },
  };

  return {
    ...profile,
    goalType: base.goalType,
    activityLevel: base.activityLevel,
    goals: profile.goals || getGoalDisplayLabel(base.goalType),
    dailyGoals: {
      kcal,
      proteinG,
      waterMl,
    },
    waterGoal: waterMl,
    fiberGoal: fiberG,
    macroTargets,
    masterPlan,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Parses weight string accepting comma or dot decimals (e.g. "80,5" -> 80.5).
 */
export function parseWeightInput(raw: string): number | null {
  const normalized = String(raw ?? '').trim().replace(',', '.');
  if (!normalized || !/^\d+(\.\d+)?$/.test(normalized)) return null;
  const val = Number(normalized);
  if (!Number.isFinite(val) || val < 30 || val > 300) return null;
  return Number(val.toFixed(1));
}

/**
 * Parses height string accepting cm ("170", "170,5") or meters ("1,70", "1.70" -> 170 cm).
 */
export function parseHeightInput(raw: string): number | null {
  const normalized = String(raw ?? '').trim().replace(',', '.');
  if (!normalized || !/^\d+(\.\d+)?$/.test(normalized)) return null;
  let val = Number(normalized);
  if (!Number.isFinite(val)) return null;
  if (val >= 1.0 && val <= 2.2) {
    val = Math.round(val * 100);
  } else {
    val = Math.round(val);
  }
  if (val < 100 || val > 220) return null;
  return val;
}

/**
 * Parses integer age between 12 and 120 years.
 */
export function parseAgeInput(raw: string): number | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const val = Number(trimmed);
  if (!Number.isInteger(val) || val < 12 || val > 120) return null;
  return val;
}

/**
 * Builds a complete, didactic local MasterPlanStrategy fallback when offline or if AI generation fails/times out.
 */
export function buildLocalFallbackMasterPlan(profile?: UserProfile | null): MasterPlanStrategy {
  const goals = resolveUnifiedDailyGoals(profile);
  const bodyTypeNote = profile?.bodyType ? `Biotipo ${profile.bodyType}` : 'Perfil metabólico equilibrado';
  const metabolismNote = profile?.metabolism ? `metabolismo ${profile.metabolism.toLowerCase()}` : 'ritmo metabólico padrão';

  const workoutFocus =
    goals.goalType === 'ganhar'
      ? `Foco em hipertrofia e progressão de força: 3 a 5 treinos estruturados por semana com descanso adequado (60–90s), priorizando exercícios compostos e técnica controlada.`
      : goals.goalType === 'manter'
      ? `Foco em equilíbrio e condicionamento: combine treinos resistidos (2 a 4x/semana) com caminhadas ou cardio leve para preservar massa magra e disposição.`
      : `Foco em gasto calórico sustentável e preservação muscular: combine treino de força (2 a 4x/semana) com cardio moderado, mantendo constância sem sobrecarga articular.`;

  const nutritionFocus =
    goals.goalType === 'ganhar'
      ? `Superávit controlado com ${goals.proteinG} g/dia de proteína distribuída em 3 a 5 refeições e ${goals.waterMl} ml/dia de água para apoiar a síntese muscular.`
      : goals.goalType === 'manter'
      ? `Equilíbrio calórico com ${goals.proteinG} g/dia de proteína, carboidratos integrais, fibras (~${goals.fiberG} g/dia) e ${goals.waterMl} ml/dia de água.`
      : `Déficit moderado sustentável priorizando ${goals.proteinG} g/dia de proteína e vegetais ricos em fibras para saciedade com ${goals.waterMl} ml/dia de água.`;

  return {
    dailyCalories: goals.kcal,
    macros: {
      protein: goals.proteinG,
      carbs: goals.carbsG,
      fat: goals.fatG,
    },
    workoutFocus,
    nutritionFocus,
    adaptiveNotes: `Plano inicial calculado localmente (${bodyTypeNote}, ${metabolismNote}) com base nas suas metas (${goals.kcal} kcal/dia). Você pode regenerar com a IA quando quiser. Estas orientações apoiam seus hábitos e não substituem acompanhamento de nutricionista ou médico.`,
  };
}

