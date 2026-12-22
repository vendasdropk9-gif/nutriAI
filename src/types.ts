export type BodyType = 'Ectomorfo' | 'Mesomorfo' | 'Endomorfo';
export type MetabolismSpeed = 'Lento' | 'Moderado' | 'Acelerado';

export interface IntakeLog {
  id: string;
  date: string; // ISO
  mealId: string;
  recipeName: string;
  planned: NutritionInfo;
  actual: NutritionInfo;
  adjusted: boolean; // If IA adjusted later meals based on this
  mealType?: 'breakfast' | 'lunch' | 'snack' | 'dinner' | string;
}

export interface ProgressLog {
  id: string;
  date: string;
  weight: number;
  bodyFat?: number;
  notes?: string;
}

export interface MasterPlanStrategy {
  dailyCalories: number;
  macros: {
    protein: number;
    carbs: number;
    fat: number;
  };
  workoutFocus: string;
  nutritionFocus: string;
  adaptiveNotes: string;
}

export interface AdaptiveInsight {
  id: string;
  date: string;
  type: 'macro_adjustment' | 'workout_adaptation' | 'habit_nudge';
  recommendation: string;
  reasoning: string;
  changes?: Partial<MasterPlanStrategy>;
  status: 'pending' | 'applied' | 'dismissed';
}

export interface WorkoutLog {
  id: string;
  date: string; // ISO
  completed: boolean;
  durationMinutes: number;
  intensity: 'Leve' | 'Moderado' | 'Intenso';
}

export interface BehavioralProfile {
  preferredMealComplexity?: 'Baixa' | 'Média' | 'Alta';
  workoutConsistency?: number; // 0-100%
  dietConsistency?: number; // 0-100%
  motivationStyle?: 'Firme' | 'Acolhedor' | 'Descontraído';
}

export interface WeeklyChallenge {
  id: string;
  title: string;
  description: string;
  target: number;
  current: number;
  type: 'water' | 'protein' | 'workout' | 'steps';
  rewardPoints: number;
  completed: boolean;
  expiresAt: string;
}

export interface VisualizerPreferences {
  playbackSpeed: number;
  mode: 'tutorial' | 'training';
}

export type MacroPreset = 'balanced' | 'high_protein' | 'low_carb' | 'keto' | 'custom';

export interface MacroTargets {
  carbs: number; // in grams
  protein: number; // in grams
  fat: number; // in grams
  calories?: number; // total kcal
  preset?: MacroPreset;
  enabled?: boolean;
  updatedAt?: string;
}

export interface HealthFocusMuteEvent {
  category: string;
  action: 'mute' | 'hide' | 'unmute';
  adId?: string;
  placementId?: string;
  similarCategories?: string[];
  timestamp: string;
}

export interface HealthFocusProfile {
  focusLabel?: string;
  deprioritizedCategories: string[];
  deprioritizedKeywords: string[];
  categoryWeights: Record<string, number>;
  muteHistory: HealthFocusMuteEvent[];
  aiDirective?: string;
  strictnessMode?: 'strict' | 'balanced' | 'flexible';
  manualOverrideAt?: string;
  updatedAt: string;
}

export interface UserProfile {
  name: string;
  firstName?: string;
  lastName?: string;
  level?: number;
  points?: number;
  streak?: number;
  highestStreak?: number;
  lastStreakDate?: string;
  email?: string;
  phone?: string;
  birthDate?: string;
  plan?: 'Free' | 'Premium';
  isPremium?: boolean;
  planLevel?: 'free' | 'essencial' | 'pro' | 'elite';
  billingCycle?: 'monthly' | 'annual' | null;
  entitlementStatus?: 'active' | 'late' | 'canceled' | 'refunded' | 'chargeback' | 'revoked' | 'none' | 'expired';
  accessUntil?: string | null;
  entitlementSource?: 'kiwify' | null;
  subscriptionStatus?: 'active' | 'inactive' | 'trial';
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  country?: string;
  lastAccessAt?: string;
  createdAt?: string;
  updatedAt?: string;
  photoURL?: string;
  id?: string;
  language?: string;
  preferred_language?: string;
  address?: string;
  preferences?: string;
  role?: 'client' | 'merchant' | 'buyer' | 'seller' | 'admin' | 'courier';
  defaultAdFormat?: 'video' | 'banner';
  mutedAdCategories?: string[];
  healthFocus?: HealthFocusProfile;
  restrictions: string[];
  allergies: string[];
  goals: string;
  goalType?: 'perder' | 'manter' | 'ganhar';
  onboardingCompleted?: boolean;
  personalizationCompleted?: boolean;
  dailyGoals?: {
    kcal: number;
    proteinG: number;
    waterMl: number;
  };
  equipment: string[];
  interests?: string[];
  weight?: number;
  height?: number;
  age?: number;
  activityLevel?: string;
  gender?: string;
  targetWeight?: number;
  skinTone?: string;
  hairColor?: string;
  avatarId?: string;
  avatarName?: string;
  avatarAccentColor?: string;
  avatarCustomization?: {
    gender: 'male' | 'female';
    skinToneId:
      | 'claro_rosado'
      | 'claro_dourado'
      | 'moreno_claro'
      | 'moreno_bronze'
      | 'negro_medio'
      | 'negro_retinto';
    hairStyle: 'shoulder' | 'bun' | 'short';
    hairStyleCustomized?: boolean;
    hairColor: 'black' | 'brown' | 'blonde' | 'red';
    outfit?: 'conjunto' | 'regata_bermuda' | 'camiseta_legging' | 'moletom'; outfitColorId: 'emerald' | 'onyx' | 'cobalt' | 'ruby' | 'slate' | 'amber';
    bodyBuild: 'lean' | 'athletic' | 'strong';
  };
  avatarEvolution?: import('./lib/avatarEvolution').AvatarEvolutionData;  avatarDracoOptimized?: boolean;
  avatarLowMemoryMode?: boolean;
  visualizerPreferences?: VisualizerPreferences;
  bodyType?: BodyType;
  metabolism?: MetabolismSpeed;
  averageHeartRate?: number;
  heartRate?: number;
  restingHeartRate?: number;
  maxHeartRate?: number;
  pairedHeartRateSensorId?: string;
  routine?: string;
  highContrast?: boolean;
  biometricsEnabled?: boolean;
  biometricType?: 'face' | 'fingerprint' | 'both' | null;
  emotionalLogs?: EmotionalLog[];
  workoutReminderTimes?: Record<string, string>;
  currentChallenge?: Challenge;
  weeklyChallenges?: WeeklyChallenge[];
  culinaryChallenges?: CulinaryChallenge[];
  activeCulinaryChallengeId?: string;
  waterGoal?: number; // in ml
  fiberGoal?: number; // in grams
  hydrationLogs?: HydrationLog[];
  waterReminderEnabled?: boolean;
  waterReminderIntervalMinutes?: number;
  waterReminderStartHour?: number;
  waterReminderEndHour?: number;
  pointsHistory?: PointsEntry[];
  lastActiveDate?: string;
  badges?: string[];
  prediction?: GoalPrediction;
  currentWorkout?: WorkoutSession;
  weeklyWorkoutPlan?: WeeklyWorkoutPlan;
  cart?: CartItem[];
  favorites?: string[]; // Array of product IDs
  intakeLogs?: IntakeLog[];
  progressLogs?: ProgressLog[];
  masterPlan?: MasterPlanStrategy;
  workoutLogs?: WorkoutLog[];
  behavioralProfile?: BehavioralProfile;
  mealPlan?: MealPlan;
  savedRecipes?: Recipe[];
  sleepLogs?: SleepLog[];
  fastingLogs?: FastingLog[];
  bloodPressureLogs?: BloodPressureLog[];
  bodyMonitorLogs?: BodyMonitorLog[];
  notes?: Note[];
  mealRemindersEnabled?: boolean;
  mealNotificationTimes?: MealNotificationTimes;
  mealRemindersConfig?: Partial<MealRemindersConfigMap>;
  ingestionRemindersEnabled?: boolean;
  ingestionRemindersList?: Array<{ id: string; title: string; time: string; nutrient: string; enabled: boolean; }>;
  geoHydrationEnabled?: boolean;
  geoHydrationLocation?: string;
  geoHydrationTemp?: number;
  geoHydrationHumidity?: number;
  challengeRemindersEnabled?: boolean;
  challengeReminderTime?: string; // "09:00"
  challengeReviewTime?: string; // "19:00"
  notificationPreferences?: NotificationPreferences;
  healthIntegrations?: HealthIntegrationConfig;
  backupDestination?: 'google_drive' | 'dropbox' | 'onedrive';
  elevenLabsVoiceId?: string;
  maluAvatarConfig?: { style: 'icon' | 'photo' | 'artistic' | 'cyber'; url?: string };
  maluSpeechSpeed?: number;
  chronotype?: 'morning' | 'night' | 'intermediate';
  circadianNotificationConfig?: CircadianNotificationConfig;
  sleepGoalHours?: number;
  sleepReminderEnabled?: boolean;
  morningSleepReminder?: MorningSleepReminderConfig;
  workoutRemindersEnabled?: boolean;
  workoutCategoryReminders?: WorkoutCategoryRemindersConfig;
  hydrationRemindersEnabled?: boolean;

  hydrationInterval?: string | number;
  waterPushSchedule?: WaterPushScheduleConfig;
  nutritionalTipSchedule?: NutritionalTipScheduleConfig;
  anatomicalMarkers?: AnatomicalMarker[];
  fitnessLevel?: string;
  experienceLevel?: string;
  themePreference?: 'light' | 'dark' | 'auto';
  macroTargets?: MacroTargets;
  restModeConfig?: RestModeConfig;
  sleepWindDown?: SleepWindDownConfig;
}

export interface MorningSleepReminderConfig {
  enabled: boolean;
  wakeTime: string; // "HH:MM" habitual wake-up time
  delayMinutes: number; // minutes after habitual wake-up time
  pushEnabled?: boolean;
  lastTriggeredDate?: string; // "YYYY-MM-DD"
  updatedAt?: string;
}

export interface SleepWindDownConfig {
  enabled: boolean;
  startTime: string; // "HH:MM" bedtime preparation trigger time
  fadeDurationMinutes: number; // gradual dimming duration in minutes
  targetBrightnessPercent: number; // 35 to 90 target brightness
  activities: string[]; // relaxing activities (meditation, reading, etc.)
  lastNotifiedDate?: string; // "YYYY-MM-DD"
  updatedAt?: string;
}

export interface RestModeConfig {
  enabled: boolean;
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
  brightnessPercent: number; // 35 to 100
  forceDarkMode: boolean;
  warmFilterEnabled: boolean;
  warmFilterIntensity?: number; // 0 to 40
  activeDays?: number[]; // 0 (Sunday) to 6 (Saturday)
  pausedCycleKey?: string;
  updatedAt?: string;
}

export interface NutritionalTipScheduleConfig {
  enabled: boolean;
  time: string; // "HH:MM"
  pushEnabled: boolean;
  customNote?: string;
  lastTriggeredDate?: string; // "YYYY-MM-DD"
  updatedAt?: string;
}

export type AnatomicalMarkerIcon = 'star' | 'alert' | 'drop' | 'target' | 'heart' | 'flame' | 'dumbbell' | 'sparkles' | 'pin';

export interface AnatomicalMarker {
  id: string;
  label: string;
  position: { x: number; y: number; z: number };
  type: 'pain' | 'goal' | 'note';
  icon?: AnatomicalMarkerIcon;
  createdAt: string;
}

export interface CircadianNotificationConfig {
  enabled: boolean;
  intensityAdjustmentEnabled: boolean;
  reminderEnabled: boolean;
  lastNotifiedDate?: string;
  goldenHourStart?: string;
  goldenHourEnd?: string;
  waterSyncEnabled?: boolean;
}

export type WaterPushPhase = 'morning_boost' | 'active_day' | 'evening_taper';
export type WaterPushScheduleMode = 'circadian_adaptive' | 'interval' | 'custom_times';

export interface WaterPushSolarWindow {
  date: string;
  sunrise: string; // "HH:MM"
  sunset: string; // "HH:MM"
  source: 'geolocation_api' | 'circadian_config' | 'chronotype_fallback';
}

export interface WaterPushScheduleSlot {
  id: string;
  time: string; // "HH:MM"
  phase: WaterPushPhase;
  title: string;
  message: string;
  targetMl: number;
}

export interface WaterPushScheduleConfig {
  enabled: boolean;
  circadianSyncEnabled: boolean;
  mode: WaterPushScheduleMode;
  intervalMinutes: number;
  customTimes: string[];
  startHour: string;
  endHour: string;
  sunriseOffsetMinutes: number;
  sunsetTaperMinutes: number;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  customTitle?: string;
  customMessage?: string;
  targetSipMl?: number;
  lastWaterPushAt?: string;
  lastSolarWindow?: WaterPushSolarWindow;
  snoozeUntil?: string;
  snoozedMinutes?: number;
  updatedAt?: string;
}

export interface HealthIntegrationConfig {
  googleFit?: {
    connected: boolean;
    lastSync?: string;
    accessToken?: string;
    autoSync: boolean;
    syncSteps: boolean;
    syncCalories: boolean;
    syncHeartRate?: boolean;
    accountEmail?: string;
  };
  appleHealth?: {
    connected: boolean;
    lastSync?: string;
    autoSync: boolean;
    syncSteps: boolean;
    syncCalories: boolean;
    syncHeartRate?: boolean;
    deviceId?: string;
  };
  autoAdjustMealPlan: boolean;
  activityCalorieFactor?: number; // 0.0 - 1.0 (e.g. 0.5 for 50% compensation to maintain deficit)
  dailyMetrics?: {
    date: string;
    steps: number;
    activeCalories: number;
    distanceKm: number;
    avgHeartRate?: number;
    source: 'google_fit' | 'apple_health' | 'manual' | 'device_sensors' | 'simulated';
    lastUpdated: string;
  };
  history?: Array<{
    date: string;
    steps: number;
    activeCalories: number;
    distanceKm: number;
    adjustedCaloriesAdded: number;
    source: 'google_fit' | 'apple_health' | 'manual' | 'device_sensors' | 'simulated';
  }>;
}

export interface MealNotificationTimes {
  breakfast?: string;
  morningSnack?: string;
  lunch?: string;
  afternoonSnack?: string;
  dinner?: string;
  supper?: string;
}

export type MealReminderSlotKey = keyof MealNotificationTimes;

export interface MealReminderCustomSetting {
  enabled: boolean;
  time: string;
  leadMinutes: number;
  customMessage?: string;
}

export type MealRemindersConfigMap = Record<MealReminderSlotKey, MealReminderCustomSetting>;

export type WorkoutCategoryType = 'cardio' | 'forca' | 'flexibilidade';

export interface WorkoutCategoryReminderSetting {
  enabled: boolean;
  leadTimeMinutes: number; // e.g. 15, 30, 45, 60, 120
  activeDays: string[]; // ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  time?: string; // e.g. "18:00"
}

export interface WorkoutCategoryRemindersConfig {
  enabled: boolean;
  categories: {
    cardio: WorkoutCategoryReminderSetting;
    forca: WorkoutCategoryReminderSetting;
    flexibilidade: WorkoutCategoryReminderSetting;
  };
}

export interface NotificationPreferences {
  nativePushEnabled?: boolean;
  mealAlertsEnabled?: boolean;
  mealTimes?: MealNotificationTimes;
  challengeAlertsEnabled?: boolean;
  challengeReminderTime?: string;
  challengeReviewTime?: string;
  soundEnabled?: boolean;
  workoutCategoryReminders?: WorkoutCategoryRemindersConfig;
}


export interface BodyMonitorLog {
  id: string;
  date: string; // ISO
  heartRate: number;
  stressLevel: number; // 0-100
  fatigueLevel: number; // 0-100
  anxietyLevel: number; // 0-100
  notes?: string;
  facialScanConsent: boolean;
  fingerScanConsent: boolean;
  status: 'normal' | 'attention' | 'high_signals';
  userId: string;
  createdAt?: string;
}

export interface BloodPressureLog {
  id: string;
  date: string; // ISO
  systolic: number;
  diastolic: number;
  bpm: number;
  userId: string;
  createdAt?: string;
  notes?: string;
}

export interface StoreTag {
  label: string;
  type: 'frescor' | 'preco' | 'proximidade' | 'promocao';
  color: string;
}

export interface FreshnessStore extends MarketPartner {
  coordinates: { lat: number; lng: number }; 
  freshnessScore: number; // 0-10
  priceLevel: 1 | 2 | 3; // 1 = $, 2 = $$, 3 = $$$
  tags: StoreTag[];
  aiAnalysis: string;
  assistantMessage: string;
  openingHours: string;
  phone: string;
  address: string;
}

export interface MarketPartner {
  id: string;
  name: string;
  type?: 'sacolao' | 'hortifruti' | 'mercado';
  typeLabel?: string;
  rating: number;
  deliveryTime: string;
  minOrder: number;
  image: string;
  distance: string;
  distanceKm?: number; // for precision sorting by proximity
  address?: string;
  freshnessScore?: number;
  highlight?: string;
  inStockCount?: number;
}

export interface ProductReview {
  id: string;
  userName: string;
  rating: number;
  comment: string;
  date: string;
}

export interface Product {
  id: string;
  partnerId?: string; // Links product to local store inventory
  name: string;
  category: 'Frutas' | 'Verduras' | 'Legumes' | 'Kits';
  price: number;
  unit: string;
  saleType?: 'kg' | 'unidade'; // Explicit sale modality
  saleTypeLabel?: string; // e.g. 'Vendido por Quilo (kg)' ou 'Vendido por Unidade (un)'
  image: string;
  isOrganic?: boolean;
  isSeasonal?: boolean;
  stockStatus?: 'in_stock' | 'low_stock' | 'fresh_today';
  description: string;
  origin?: string;
  rating?: number;
  reviewCount?: number;
  reviews?: ProductReview[];
}

export interface CartItem extends Product {
  quantity: number;
}

export interface TutorialStep {
  title: string;
  description: string;
  animationState: 'idle' | 'executing' | 'tutorial';
  cameraView: 'front' | 'side' | 'detail';
}

export interface CommonError {
  error: string;
  fix: string;
}

export interface Exercise {
  id: string;
  name: string;
  description: string;
  muscleGroups: string[];
  primaryMuscles: string[]; // For highlighting
  difficulty: 'Iniciante' | 'Intermediário' | 'Avançado' | 'Beginner' | 'Intermediate' | 'Advanced' | string;
  reps?: number;
  duration?: number; // seconds
  instructions: string[];
  benefits: string;
  tutorialSteps?: TutorialStep[];
  commonErrors?: CommonError[];
}

export interface WorkoutSession {
  id: string;
  title: string;
  exercises: Exercise[];
  totalCalories: number;
  estimatedDuration: number; // minutes
}

export interface GoalPrediction {
  estimatedDays: number;
  estimatedDate: string;
  confidenceScore: number;
  motivationalMessage: string;
}

export interface WeeklyWorkoutDay {
  dayName: string;
  dayKey: string;
  workoutTitle: string;
  workoutFocus: string;
  targetMuscles: string[];
  intensity: 'Iniciante' | 'Intermediário' | 'Avançado' | 'Beginner' | 'Intermediate' | 'Advanced' | string;
  nutritionContext: string;
  exercises: {
    id: string;
    name: string;
    reps?: number;
    duration?: number;
    muscleGroups: string[];
  }[];
}

export interface WeeklyWorkoutPlan {
  id: string;
  title: string;
  description: string;
  days: WeeklyWorkoutDay[];
}

export interface PointsEntry {
  id: string;
  date: string;
  amount: number;
  reason: string;
}

export interface HydrationLog {
  id: string;
  date: string; // ISO
  amount: number; // in ml
  source?: 'Filtrada' | 'Mineral' | 'Torneira' | 'Alcalina' | 'Poço' | 'Coco' | 'Outra';
}

export type SleepQualityLabel = 'Péssimo' | 'Ruim' | 'Regular' | 'Bom' | 'Excelente';

export interface SleepLog {
  id: string;
  date: string; // ISO
  durationHours: number;
  quality: SleepQualityLabel;
  source?: 'manual' | 'apple_health' | 'google_fit';
  bedtime?: string;
  wakeTime?: string;
  deepSleepHours?: number;
  remSleepHours?: number;
  deepSleepMinutes?: number;
  remSleepMinutes?: number;
  notes?: string;
}

export interface FastingLog {
  id: string;
  date: string; // ISO
  durationHours: number;
}

export interface Challenge {
  type: 7 | 15 | 30;
  startDate: string;
  completedDays: number;
  dailyGoal: string;
  history: {
    day: number;
    date: string;
    completed: boolean;
    feedback?: string;
  }[];
}

export interface CulinaryChallengeRecipe {
  id: string;
  name: string;
  description: string;
  prepTime: string;
  calories: number;
  macros: {
    protein: number;
    carbs: number;
    fat: number;
  };
  ingredients: string[];
  instructions: string[];
  tips: string;
  dietTags: string[];
  imageUrl?: string;
  difficulty: 'Fácil' | 'Médio' | 'Avançado';
}

export interface CulinaryChallengeTip {
  title: string;
  content: string;
  category: 'substituição' | 'técnica' | 'nutrição' | 'organização';
  icon?: string;
}

export interface CulinaryChallengeDailyMission {
  day: number;
  title: string;
  description: string;
  targetRecipeName?: string;
  completed: boolean;
  completedAt?: string;
  notes?: string;
}

export interface CulinaryChallenge {
  id: string;
  title: string;
  period: 'weekly' | 'monthly'; // 'weekly' = 7 dias, 'monthly' = 30 dias
  totalDays: number; // 7 ou 30
  category: string;
  tagline: string;
  description: string;
  goal: string;
  badgeName: string;
  badgeIcon: string;
  rewardPoints: number;
  dietarySuitability: string[];
  recipes: CulinaryChallengeRecipe[];
  tips: CulinaryChallengeTip[];
  dailyMissions: CulinaryChallengeDailyMission[];
  startDate?: string;
  isActive?: boolean;
  completed?: boolean;
  completedDays?: number;
}

export interface FoodNutrientProfile {
  name: string;
  portion: string; // ex: "100g", "1 unidade (50g)", "1 porção (150g)"
  calories: number; // kcal
  protein: number; // g
  carbs: number; // g
  fat: number; // g
  fiber: number; // g
  sugar?: number; // g
  sodium?: number; // mg
}

export interface FoodNutritionComparison {
  foodA: FoodNutrientProfile;
  foodB: FoodNutrientProfile;
  winner?: 'A' | 'B' | 'tie';
  verdict: string;
  keyDifferences: string[];
  assistantMessage?: string;
}

export interface SmartSwap {
  original: string;
  substitute: string;
  reason: string;
  benefits: string[];
  assistantMessage: string;
  nutritionComparison?: FoodNutritionComparison;
}

export interface DiningOutAnalysis {
  dish: string;
  estimatedCalories: number;
  macros: { protein: string; carbs: string; fats: string };
  verdict: string; // "Escolha Inteligente", "Moderado", "Excesso"
  tips: string[];
  betterAlternative?: string;
  assistantMessage: string;
}

export interface EmotionalLog {
  id: string;
  date: string; // ISO
  mood: string;
  trigger?: string;
  mealType?: string;
}

export interface Ingredient {
  id: string;
  name: string;
  amount?: string;
  checked?: boolean;
}

export interface NutritionInfo {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugar?: number;
  vitamins?: string[];
  minerals?: string[];
}

export type QuickDishGoal = 'weight_loss' | 'muscle_gain' | 'quick_fit_snack';

export interface QuickDishIngredient {
  name: string;
  amount: string;
}

export interface QuickDish {
  id: string;
  name: string;
  category: QuickDishGoal;
  categoryLabel: string;
  description: string;
  prepTime: string;
  portionSuggestion: string;
  ingredients: QuickDishIngredient[];
  instructions: string[];
  nutrition: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
  };
  possibleSwaps: string[];
  image: string;
}

export interface Recipe {
  id: string;
  name: string;
  title?: string;
  description: string;
  prepTime: string;
  difficulty?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  ingredients: string[];
  instructions: string[];
  nutrition: NutritionInfo;
  image?: string;
  imageUrl?: string;
  tags?: string[];
}

export interface MealPlanDay {
  date: string; // ISO date string or Day Name
  meals: {
    breakfast?: Recipe;
    lunch?: Recipe;
    dinner?: Recipe;
    snack?: Recipe;
  };
}

export interface MealPlan {
  [date: string]: MealPlanDay;
}

export interface PlateAnalysisResult {
  foods: string[];
  nutrition: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
  };
  nutriScore: number;
  nutriScoreExplanation: string;
  assistantMessage: string;
  suggestions: string[];
}

export interface Note {
  id: string;
  userId: string;
  title: string;
  content: string;
  category?: string;
  tags?: string[];
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
}

export interface RecipePreparationTips {
  textureTips: string[];
  flavorTips: string[];
  chefSecret: string;
}

export interface SmartPlateDishItem {
  name: string;
  category?: string;
  portion?: string;
  description?: string;
  image?: string;
}

export interface SmartPlateCombination {
  recommendedPlate: (string | SmartPlateDishItem)[];
  plateOverviewImage?: string;
  reasoning: string[];
  nutritionEstimate: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
  };
  bestChoices: string[];
  moderateChoices: string[];
  alternatives: string[];
  warningMessage?: string;
}

export interface CookingAdviceResult {
  question: string;
  directAnswer: string;
  answer: string;
  cookingTimeAndTemp?: {
    temperature?: string;
    time?: string;
    internalTemp?: string;
    technique?: string;
  };
  substitutionAdvice?: {
    originalItem?: string;
    substituteItem?: string;
    ratio?: string;
    culinaryImpact?: string;
    precaution?: string;
  };
  nutritionalComparison?: {
    summary: string;
    caloriesImpact?: string;
    proteinImpact?: string;
    fatImpact?: string;
    healthBenefits: string[];
  };
  culinaryTips: string[];
  safetyTips?: string[];
  suggestedFollowUps: string[];
}

export interface PantryItem {
  id: string;
  name: string;
  quantity: string;
  category: string;
  expirationDate: string;
  daysRemaining: number;
  status: 'vencido' | 'perto_vencimento' | 'fresco';
  barcode?: string;
  brand?: string;
  storageLocation: 'despensa' | 'geladeira' | 'freezer';
  addedAt: string;
  needsRestock?: boolean;
  shelfLifeDays?: number;
  estimatedShelfLifeDays?: number;
  predictedExpirationDate?: string;
  isPredictedExpiration?: boolean;
}

export interface PurchasePatternItemSummary {
  name: string;
  category: string;
  storageLocation?: 'despensa' | 'geladeira' | 'freezer';
  purchaseCount: number;
  historicalWasteCount: number;
  estimatedShelfLifeDays: number;
  recentQuantity?: string;
  lastSeenAt?: string;
  sources: Array<'pantry' | 'scan_history' | 'shopping_list' | 'orders' | 'waste_history'>;
}

export interface NextWeekWastePredictionItem {
  ingredientName: string;
  category: string;
  predictedWasteIndex: number; // 0-100
  riskLevel: 'crítico' | 'alto' | 'moderado';
  predictedLossReais: number;
  predictedLossKg: number;
  purchaseFrequencyNote: string;
  rationale: string;
  preventiveAction: string;
}

export interface NextWeekWasteForecastResult {
  generatedAt: string;
  forecastWindowLabel: string;
  sourceMode: 'ai' | 'heuristic';
  overallRiskScore: number;
  summaryInsight: string;
  predictedIngredients: NextWeekWastePredictionItem[];
}

export interface TopWastedCategoryItem {
  category: string;
  rank: number;
  wastedCount: number;
  estimatedLossReais: number;
  estimatedLossKg: number;
  percentageOfTotal: number;
  riskLevel: 'crítico' | 'alto' | 'moderado' | 'baixo';
  typicalShelfLifeDays: number;
  mostWastedIngredient: string;
  recommendedAction: string;
}

export interface WasteAiCategoryReport {
  generatedAt: string;
  totalHistoricalLossReais: number;
  totalHistoricalLossKg: number;
  totalHistoricalItems: number;
  topCategories: TopWastedCategoryItem[];
  executiveSummary: string;
  aiKeyInsights: string[];
  potentialMonthlySavingsReais: number;
  tailoredCategoryStrategies: Array<{
    category: string;
    primaryCause: string;
    preservationTechnique: string;
    smartShoppingTip: string;
    suggestedRecipes: string[];
  }>;
}

export interface PantryStorageOptimizationSuggestion {
  ingredientName: string;
  recommendedLocation: 'geladeira' | 'despensa' | 'freezer';
  optimalTemperatureRange: string;
  optimalHumidityRange: string;
  expectedShelfLifeGain: string;
  estimatedExtendedDays: number;
  packagingMethod: string;
  storageTechniques: string[];
  warningSignsToWatch: string[];
  aiSummary: string;
  sourceMode: 'ai' | 'heuristic';
}

export interface PantryRecipeSuggestion {
  id: string;
  title: string;
  description: string;
  prepTime: string;
  difficulty: 'Fácil' | 'Médio' | 'Difícil';
  urgentExpiringIngredientsUsed: string[];
  otherPantryIngredientsUsed: string[];
  staplesNeeded: string[];
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  ingredients: string[];
  instructions: string[];
  chefTip: string;
  zeroWasteScore: number;
}

export interface ExpirationIntelligenceItemPrediction {
  itemId: string;
  itemName: string;
  category: string;
  quantity: string;
  storageLocation: 'despensa' | 'geladeira' | 'freezer';
  listedExpirationDate: string;
  predictedSpoilDate: string; // YYYY-MM-DD
  predictedDaysUntilSpoil: number;
  listedDaysRemaining: number;
  usageVelocityLabel: string;
  usageRatePerWeek: number;
  spoilageRiskScore: number; // 0-100
  spoilageRiskLevel: 'crítico' | 'alto' | 'moderado' | 'baixo';
  predictionReason: string;
  actionWindowLabel: string;
}

export interface ExpirationIntelligenceProactiveRecipe extends PantryRecipeSuggestion {
  targetSpoilingIngredients: string[];
  urgencyWindow: string;
  estimatedSavingsReais: number;
}

export interface ExpirationIntelligenceReport {
  generatedAt: string;
  sourceMode: 'ai' | 'heuristic';
  usageSummaryInsight: string;
  itemPredictions: ExpirationIntelligenceItemPrediction[];
  proactiveRecipes: ExpirationIntelligenceProactiveRecipe[];
}

export interface ButtonStateItem {
  id: string;
  buttonId: string;
  enabled: boolean;
  label?: string;
  category?: string;
  description?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface PartnerOffer {
  id: string;
  storeId: string;
  storeName: string;
  itemName: string;
  originalPrice: number;
  promoPrice: number;
  unit: string;
  discountPercent: number;
  category: string;
  availableInStore: boolean;
  badge?: string;
}

export interface SmartBudgetSubstitution {
  id: string;
  originalItem: string;
  originalPrice: number;
  originalUnit: string;
  substituteItem: string;
  substitutePrice: number;
  substituteUnit: string;
  storeId: string;
  storeName: string;
  storeLogo?: string;
  potentialSavings: number;
  savingsPercentage: number;
  nutritionalEquivalence: string;
  culinaryAdvice: string;
  isPartnerDeal: boolean;
  partnerPromoId?: string;
}

export interface BudgetMonitoringAnalysis {
  budgetLimit: number;
  currentTotal: number;
  budgetUsedPercentage: number;
  isNearLimit: boolean;
  isExceeded: boolean;
  status: 'safe' | 'warning' | 'danger';
  statusMessage: string;
  totalPotentialSavings: number;
  projectedTotalAfterSubstitutions: number;
  substitutions: SmartBudgetSubstitution[];
  cheapestPartnerStore: {
    storeId: string;
    storeName: string;
    basketTotal: number;
    savingsVsAverage: number;
  };
  voiceSummary: string;
}

export interface PantryDepletionPrediction {
  id: string;
  name: string;
  category: string;
  currentStock: string;
  unit: string;
  estimatedDaysRemaining: number;
  avgDailyConsumption: string;
  lastUsedOrPurchased: string;
  predictedDepletionDate: string;
  urgency: 'critical' | 'soon' | 'adequate';
  estimatedRestockCost: number;
  isAlreadyInShoppingList: boolean;
  canAffordWithinBudget: boolean;
  budgetImpact: {
    currentListTotal: number;
    newTotalIfAdded: number;
    budgetLimit: number;
    remainingMargin: number;
    willExceedBudget: boolean;
    exceededAmount: number;
  };
  smartTip: string;
}

export interface PantryReplenishmentSummary {
  criticalCount: number;
  soonCount: number;
  totalRestockCost: number;
  affordableRestockCost: number;
  affordableItemsCount: number;
  unaffordableItemsCount: number;
  predictions: PantryDepletionPrediction[];
  aiVoiceSummary: string;
}

export type PresenceStatus = 'active' | 'inactive';

export interface UserPresence {
  userId: string;
  userName: string;
  userEmail?: string;
  photoURL?: string;
  status: PresenceStatus; // 'active' = navegando / ativo (green), 'inactive' = inativo (red)
  isOnline: boolean;
  currentView?: string;
  currentAction?: string;
  lastActiveAt: string; // ISO format string
  updatedAt: string;
  deviceType?: 'mobile' | 'desktop' | 'tablet';
  cartItemCount?: number;
  role?: 'buyer' | 'seller' | 'admin' | 'courier';
}

export interface Collection {
  id: string;
  name: string;
  icon: string;
  description?: string;
  recipeIds: string[];
  createdAt?: string;
}

export interface PriceAlert {
  id: string;
  userId: string;
  ingredientName: string;
  targetPrice: number;
  active: boolean;
  createdAt: string;
}

export interface Mail {
  to: string;
  message: {
    subject: string;
    text: string;
    html: string;
  };
}

export interface ContextualRecipeTechnique {
  name: string;
  description: string;
  stepToApply: string;
  proTip: string;
}

export interface ContextualPantrySubstitution {
  originalIngredient: string;
  pantryMatchItem: string;
  substitutionRatio: string;
  culinaryImpact: string;
  nutritionalNote: string;
}

export interface ContextualRecipeAdvice {
  recipeTitle?: string;
  summaryAdvice?: string;
  techniques?: ContextualRecipeTechnique[];
  pantrySubstitutions?: ContextualPantrySubstitution[];
  suggestedFollowUps?: string[];
  advice?: string;
  substitutions?: string[];
  tips?: string[];
  [key: string]: any;
}

export interface SmartShoppingItem {
  id: string;
  name: string;
  estimatedAmount: string;
  estimatedCost: number;
  isPantryMissing: boolean;
  recipesUsed: string[];
  checked?: boolean;
}

export interface SmartShoppingAisle {
  aisleName: string;
  icon: string;
  description: string;
  items: SmartShoppingItem[];
}

export interface SmartShoppingSchedule {
  recommendedDay: string;
  recommendedTimeSlot: string;
  estimatedTotalBudget: number;
  pantryCoveragePercentage: number;
  totalMissingItemsCount: number;
  aisles: SmartShoppingAisle[];
  aiVoiceSummary: string;
}

export interface ComparativeProgressReport {
  executiveSummary: string;
  daysBetween: number;
  overallScore: number;
  milestoneTitle: string;
  regionalAnalysis: {
    postureAndAlignment: {
      score: number;
      observation: string;
      improvement: string;
    };
    coreAndWaistline: {
      score: number;
      observation: string;
      improvement: string;
    };
    muscleToneAndDensity: {
      score: number;
      observation: string;
      improvement: string;
    };
    fluidRetention: {
      score: number;
      observation: string;
      improvement: string;
    };
  };
  keyAchievements: string[];
  clinicalRecommendations: {
    nutritionAdjustment: string;
    hydrationTip: string;
    trainingFocus: string;
  };
  estimatedChanges: {
    apparentBodyFatDelta: string;
    apparentWaistDelta: string;
    apparentPostureImprovement: string;
  };
  generatedAt?: string;
}
