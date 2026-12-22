import { WeeklyWorkoutPlan, WeeklyWorkoutDay } from '../types';

/**
 * Shared runtime localization helpers for stored Portuguese profile fields,
 * workout plans, muscle groups, intensities, activity levels, and weekdays.
 * Keeps stored database values untouched while rendering accurate English UI.
 */

const GOAL_MAP: Record<string, string> = {
  'emagrecimento': 'Weight Loss',
  'perder peso': 'Lose Weight',
  'quero emagrecer': 'Lose Weight',
  'perda de peso': 'Weight Loss',
  'queimar gordura': 'Fat Loss',
  'ganhar massa': 'Muscle Gain',
  'ganho de massa': 'Muscle Gain',
  'quero ganhar massa': 'Gain Muscle',
  'hipertrofia': 'Hypertrophy',
  'ganhar massa muscular': 'Build Muscle',
  'definicao muscular': 'Muscle Definition',
  'definição muscular': 'Muscle Definition',
  'definicao': 'Definition',
  'definição': 'Definition',
  'manter peso': 'Maintain Weight',
  'manutenção': 'Maintenance',
  'manutencao': 'Maintenance',
  'equilibrio': 'Balance & Wellness',
  'equilíbrio': 'Balance & Wellness',
  'saude': 'Health & Longevity',
  'saúde': 'Health & Longevity',
  'saude e bem-estar': 'Health & Wellness',
  'saúde e bem-estar': 'Health & Wellness',
  'alimentação saudável e longevidade': 'Healthy Eating & Longevity',
  'alimentacao saudavel e longevidade': 'Healthy Eating & Longevity',
  'condicionamento': 'Physical Conditioning',
  'condicionamento físico': 'Physical Conditioning',
  'condicionamento fisico': 'Physical Conditioning',
  'performance': 'Performance',
  'energia': 'More Energy',
  'mais energia': 'More Energy',
  'controle glicêmico': 'Glycemic Control',
  'controle glicemico': 'Glycemic Control',
  'queima calórica e definição': 'Calorie Burn & Definition',
  'queima calorica e definicao': 'Calorie Burn & Definition',
  'alimentação equilibrada': 'Balanced Eating',
  'alimentacao equilibrada': 'Balanced Eating',
};

const BODY_TYPE_MAP: Record<string, string> = {
  'ectomorfo': 'Ectomorph',
  'mesomorfo': 'Mesomorph',
  'endomorfo': 'Endomorph',
  'ectomorph': 'Ectomorph',
  'mesomorph': 'Mesomorph',
  'endomorph': 'Endomorph',
};

const METABOLISM_MAP: Record<string, string> = {
  'lento': 'Slow',
  'moderado': 'Moderate',
  'acelerado': 'Fast',
  'rápido': 'Fast',
  'rapido': 'Fast',
  'slow': 'Slow',
  'moderate': 'Moderate',
  'fast': 'Fast',
};

const ACTIVITY_MAP: Record<string, string> = {
  'sedentario': 'Sedentary',
  'sedentário': 'Sedentary',
  'leve': 'Light',
  'moderado': 'Moderate',
  'ativo': 'Active',
  'muito ativo': 'Very Active',
  'intenso': 'Intense',
  'atleta': 'Athlete',
};

const INTENSITY_MAP: Record<string, string> = {
  'iniciante': 'Beginner',
  'leve': 'Light',
  'moderado': 'Moderate',
  'moderada': 'Moderate',
  'intermediario': 'Intermediate',
  'intermediário': 'Intermediate',
  'intermediaria': 'Intermediate',
  'intermediária': 'Intermediate',
  'avancado': 'Advanced',
  'avançado': 'Advanced',
  'alta': 'High',
  'alto': 'High',
  'intenso': 'Intense',
  'recuperacao': 'Recovery',
  'recuperação': 'Recovery',
};

const DIFFICULTY_MAP: Record<string, string> = {
  'fácil': 'Easy',
  'facil': 'Easy',
  'médio': 'Medium',
  'medio': 'Medium',
  'média': 'Medium',
  'media': 'Medium',
  'difícil': 'Hard',
  'dificil': 'Hard',
  'avançado': 'Advanced',
  'avancado': 'Advanced',
  'rápido': 'Quick',
  'rapido': 'Quick',
};

const MUSCLE_MAP: Record<string, string> = {
  'membros inferiores': 'Lower Body',
  'membros superiores': 'Upper Body',
  'peito': 'Chest',
  'peitoral': 'Chest',
  'costas': 'Back',
  'dorsais': 'Back',
  'lombar': 'Lower Back',
  'ombros': 'Shoulders',
  'bíceps': 'Biceps',
  'biceps': 'Biceps',
  'tríceps': 'Triceps',
  'triceps': 'Triceps',
  'braços': 'Arms',
  'bracos': 'Arms',
  'abdômen': 'Abs',
  'abdomen': 'Abs',
  'abdominais': 'Abs',
  'core': 'Core',
  'oblíquos': 'Obliques',
  'obliquos': 'Obliques',
  'pernas': 'Legs',
  'quadríceps': 'Quads',
  'quadriceps': 'Quads',
  'isquiotibiais': 'Hamstrings',
  'posteriores': 'Hamstrings',
  'posterior': 'Hamstrings',
  'glúteos': 'Glutes',
  'gluteos': 'Glutes',
  'adutores': 'Adductors',
  'panturrilhas': 'Calves',
  'panturrilha': 'Calves',
  'cardio': 'Cardio',
  'corpo inteiro': 'Full Body',
  'flexibilidade': 'Flexibility',
  'mobilidade': 'Mobility',
  'pulmões': 'Lungs',
  'pulmoes': 'Lungs',
  'mente': 'Mind',
  'recuperação': 'Recovery',
  'recuperacao': 'Recovery',
};

const WEEKDAY_EN: Record<string, string> = {
  'segunda-feira': 'Monday',
  'segunda': 'Monday',
  'terça-feira': 'Tuesday',
  'terca-feira': 'Tuesday',
  'terça': 'Tuesday',
  'terca': 'Tuesday',
  'quarta-feira': 'Wednesday',
  'quarta': 'Wednesday',
  'quinta-feira': 'Thursday',
  'quinta': 'Thursday',
  'sexta-feira': 'Friday',
  'sexta': 'Friday',
  'sábado': 'Saturday',
  'sabado': 'Saturday',
  'domingo': 'Sunday',
  'monday': 'Monday',
  'tuesday': 'Tuesday',
  'wednesday': 'Wednesday',
  'thursday': 'Thursday',
  'friday': 'Friday',
  'saturday': 'Saturday',
  'sunday': 'Sunday',
};

const WORKOUT_DAY_EN_BY_KEY: Record<string, Partial<WeeklyWorkoutDay> & { exerciseNames?: Record<string, string> }> = {
  monday: {
    dayName: 'Monday',
    workoutTitle: 'Cardio & Endurance',
    workoutFocus: 'Focus on calorie burn and overall muscle tone',
    targetMuscles: ['Lower Body', 'Cardio', 'Core'],
    intensity: 'Beginner',
    nutritionContext: 'Great day to consume complex carbs (like oats and sweet potato) before training for sustained energy.',
    exerciseNames: {
      'ex-1': 'Jumping Jacks',
      'ex-2': 'Bodyweight Squats',
      'ex-3': 'High Knees / Jogging in Place',
      'ex-4': 'Isometric Plank',
    },
  },
  tuesday: {
    dayName: 'Tuesday',
    workoutTitle: 'Upper Body Strength',
    workoutFocus: 'Focus on chest, back, and arm development',
    targetMuscles: ['Chest', 'Back', 'Triceps', 'Shoulders'],
    intensity: 'Beginner',
    nutritionContext: 'Prioritize high-quality protein intake (eggs, chicken, tofu) post-workout to support muscle recovery.',
    exerciseNames: {
      'ex-5': 'Push-Ups',
      'ex-6': 'Superman (Lower Back)',
      'ex-7': 'Incline Push-Ups',
      'ex-8': 'Bench Tricep Dips',
    },
  },
  wednesday: {
    dayName: 'Wednesday',
    workoutTitle: 'Active Recovery & Mobility',
    workoutFocus: 'Active muscle recovery and increased flexibility',
    targetMuscles: ['Full Body', 'Flexibility'],
    intensity: 'Beginner',
    nutritionContext: 'Focus on abundant hydration. Add antioxidant teas or refreshing green juices to your plan.',
    exerciseNames: {
      'ex-9': 'Dynamic Leg Stretches',
      'ex-10': 'Shoulder & Back Stretches',
      'ex-11': 'Guided Breathing Exercises',
    },
  },
  thursday: {
    dayName: 'Thursday',
    workoutTitle: 'Legs & Glutes Strengthening',
    workoutFocus: 'Building lower-body strength and endurance',
    targetMuscles: ['Quads', 'Hamstrings', 'Glutes', 'Calves'],
    intensity: 'Beginner',
    nutritionContext: 'Include potassium (e.g., banana or coconut water) to help prevent muscle cramps from leg training.',
    exerciseNames: {
      'ex-12': 'Sumo Squat',
      'ex-13': 'Alternating Lunges',
      'ex-14': 'Glute Bridge',
      'ex-15': 'Standing Calf Raises',
    },
  },
  friday: {
    dayName: 'Friday',
    workoutTitle: 'Core & Abs Strengthening',
    workoutFocus: 'Building trunk stability and core strength',
    targetMuscles: ['Abs', 'Obliques', 'Lower Back'],
    intensity: 'Beginner',
    nutritionContext: 'Eat magnesium-rich foods (seeds, leafy greens) to support neuromuscular control and recovery.',
    exerciseNames: {
      'ex-16': 'V-Ups / Sit-Ups',
      'ex-17': 'Side Plank (Left Side)',
      'ex-18': 'Side Plank (Right Side)',
      'ex-19': 'Bicycle Crunches',
    },
  },
  saturday: {
    dayName: 'Saturday',
    workoutTitle: 'High-Intensity Full Body (HIIT)',
    workoutFocus: 'Full-body activation and complete metabolic stimulus',
    targetMuscles: ['Full Body', 'Cardio'],
    intensity: 'Beginner',
    nutritionContext: 'Replenish post-workout glycogen with moderate-glycemic healthy carbohydrates.',
    exerciseNames: {
      'ex-20': 'Burpees',
      'ex-21': 'Jump Squats',
      'ex-22': 'Explosive Push-Ups',
      'ex-23': 'Mountain Climbers',
    },
  },
  sunday: {
    dayName: 'Sunday',
    workoutTitle: 'Meditation & Mindful Recovery',
    workoutFocus: 'Mental rebalance, breathing, and complete rest',
    targetMuscles: ['Mind', 'Recovery'],
    intensity: 'Beginner',
    nutritionContext: 'Ideal day to cleanse and nourish your body with plenty of water, berries, and clean meals.',
    exerciseNames: {
      'ex-24': 'Box Breathing (Pranayama)',
      'ex-25': 'Guided Mindfulness Meditation',
    },
  },
};

export function localizeGoal(goal: string | undefined | null, isEn: boolean): string {
  if (!goal) return isEn ? 'Balance & Health' : 'Equilíbrio';
  if (!isEn) return goal;
  const trimmed = goal.trim();
  const mapped = GOAL_MAP[trimmed.toLowerCase()];
  if (mapped) return mapped;
  // Partial checks
  const low = trimmed.toLowerCase();
  if (low.includes('emagrec') || low.includes('perder peso')) return 'Weight Loss';
  if (low.includes('massa') || low.includes('hipertrof')) return 'Muscle Gain';
  if (low.includes('defini')) return 'Muscle Definition';
  if (low.includes('saud') || low.includes('longev')) return 'Health & Longevity';
  if (low.includes('equil')) return 'Balance & Wellness';
  if (low.includes('glicem')) return 'Glycemic Control';
  return trimmed;
}

export function localizeActivityLevel(level: string | undefined | null, isEn: boolean): string {
  if (!level) return isEn ? 'Moderate' : 'Moderado';
  if (!isEn) return level;
  const mapped = ACTIVITY_MAP[level.trim().toLowerCase()];
  return mapped || level;
}

export function localizeBodyType(bodyType: string | undefined | null, isEn: boolean): string {
  if (!bodyType) return isEn ? 'Not analyzed' : 'Não analisado';
  if (!isEn) return bodyType;
  const mapped = BODY_TYPE_MAP[bodyType.trim().toLowerCase()];
  return mapped || bodyType;
}

export function localizeMetabolism(metabolism: string | undefined | null, isEn: boolean): string {
  if (!metabolism) return isEn ? 'Moderate' : 'Moderado';
  if (!isEn) return metabolism;
  const mapped = METABOLISM_MAP[metabolism.trim().toLowerCase()];
  return mapped || metabolism;
}

export function localizeIntensity(intensity: string | undefined | null, isEn: boolean): string {
  if (!intensity) return isEn ? 'Moderate' : 'Moderado';
  if (!isEn) return intensity;
  const mapped = INTENSITY_MAP[intensity.trim().toLowerCase()];
  return mapped || intensity;
}

export function localizeDifficulty(difficulty: string | undefined | null, isEn: boolean): string {
  if (!difficulty) return isEn ? 'Easy' : 'Fácil';
  if (!isEn) return difficulty;
  const mapped = DIFFICULTY_MAP[difficulty.trim().toLowerCase()];
  return mapped || difficulty;
}

export function localizeMuscleGroup(muscle: string | undefined | null, isEn: boolean): string {
  if (!muscle) return '';
  if (!isEn) return muscle;
  const mapped = MUSCLE_MAP[muscle.trim().toLowerCase()];
  return mapped || muscle;
}

export function localizeWeekday(day: string | undefined | null, isEn: boolean): string {
  if (!day) return '';
  if (!isEn) return day;
  return WEEKDAY_EN[day.trim().toLowerCase()] || day;
}

export function localizeWorkoutDay(day: WeeklyWorkoutDay, isEn: boolean): WeeklyWorkoutDay {
  if (!isEn) return day;
  const key = (day.dayKey || '').toLowerCase();
  const preset = WORKOUT_DAY_EN_BY_KEY[key];
  const isDefaultTitle =
    preset &&
    ['Cardio e Resistência', 'Força de Membros Superiores', 'Recuperação Ativa e Mobilidade', 'Fortalecimento de Pernas e Glúteos', 'Fortalecimento de Core e Abdominais', 'Treino Full Body de Alta Intensidade (HIIT)', 'Meditação e Mindful Recovery'].includes(day.workoutTitle);

  return {
    ...day,
    dayName: localizeWeekday(day.dayName, true),
    workoutTitle: isDefaultTitle && preset?.workoutTitle ? preset.workoutTitle : day.workoutTitle,
    workoutFocus: isDefaultTitle && preset?.workoutFocus ? preset.workoutFocus : day.workoutFocus,
    nutritionContext: isDefaultTitle && preset?.nutritionContext ? preset.nutritionContext : day.nutritionContext,
    intensity: localizeIntensity(day.intensity, true),
    targetMuscles: (day.targetMuscles || []).map((m) => localizeMuscleGroup(m, true)),
    exercises: (day.exercises || []).map((ex) => ({
      ...ex,
      name: (preset?.exerciseNames && preset.exerciseNames[ex.id]) || ex.name,
      muscleGroups: (ex.muscleGroups || []).map((m) => localizeMuscleGroup(m, true)),
    })),
  };
}

export function localizeWorkoutPlan(plan: WeeklyWorkoutPlan, isEn: boolean): WeeklyWorkoutPlan {
  if (!isEn) return plan;
  return {
    ...plan,
    title: plan.id === 'weekly-plan-default' ? 'NutriAI Weekly Plan - Synced' : plan.title,
    description:
      plan.id === 'weekly-plan-default'
        ? 'Weekly calisthenics workouts synced with your nutrition and activity level.'
        : plan.description,
    days: (plan.days || []).map((d) => localizeWorkoutDay(d, true)),
  };
}
