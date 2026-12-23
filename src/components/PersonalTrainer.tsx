import { playSfx, vibrate } from '../lib/sensory';
import { playAudioUrl, stopSpeech, speak } from '../lib/speech';
import React, { useState, useEffect, useRef, useMemo, Suspense, lazy } from 'react';
import { useTranslation } from '../contexts/LanguageContext';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Pause, SkipForward, PlayCircle, Trophy, Sparkles, Volume2, Clock, Zap, Activity, Info, ChevronRight, RefreshCw, Music, VolumeX, CheckCircle2, Calendar, Dumbbell, Flame, Apple, Heart, FileText, Share2, Download, Eye, Compass, ZoomIn, Video, ShieldAlert, AlertTriangle, AlertCircle, Timer, Bluetooth } from 'lucide-react';
import { UserProfile, WorkoutSession, Exercise, WeeklyWorkoutPlan, WeeklyWorkoutDay } from '../types';
import { generateWorkout, generateWeeklyWorkoutPlan, textToSpeech, chatWithAssistant } from '../lib/gemini';
import { Static3DAvatarPlaceholder } from './Static3DAvatarPlaceholder';
import { WorkoutSummaryReportModal } from './WorkoutSummaryReportModal';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { useHeartRateSync } from '../hooks/useHeartRateSync';
import avatarMaleSquat from '../assets/images/avatar_male_squat_1790881954417.jpg';
import avatarFemaleSquat from '../assets/images/avatar_female_squat_1790881967238.jpg';
import avatarMaleCurl from '../assets/images/avatar_male_curl_1790881979757.jpg';
import avatarFemaleCurl from '../assets/images/avatar_female_curl_1790881993449.jpg';
import avatarMalePlank from '../assets/images/avatar_male_plank_1790882008420.jpg';
import avatarFemalePlank from '../assets/images/avatar_female_plank_1790882021034.jpg';
import { EXERCISE_DATABASE, DetailedExercise } from '../data/exerciseDatabase';
import { resolveExerciseWithKinematics } from '../lib/animationManager';
import { localizeGoal, localizeActivityLevel, localizeIntensity, localizeDifficulty, localizeMuscleGroup, localizeWeekday, localizeWorkoutDay, localizeWorkoutPlan } from '../lib/i18nHelpers';
import avatarGlobalStore, { useAvatarGlobalState } from '../lib/avatarGlobalState';
import { PostureAnalyzer } from './PostureAnalyzer';
import { AiCoachTipsCard } from './AiCoachTipsCard'; import AvatarEvolutionPanel from './AvatarEvolutionPanel'; import { addSet, mapExerciseToMuscle, mergeEvolution, saveLocalEvolution } from '../lib/avatarEvolution';
import { SHOW_EXTRAS } from '../config/featureFlags';

// Lazy load the high-fidelity 3D Anatomical Avatar and Smart Demonstration
const AvatarAnatomico = lazy(() => import('./AvatarAnatomico'));
const SmartExerciseDemonstration = lazy(() => import('./SmartExerciseDemonstration'));
const ExerciseDemonstrationGallery = lazy(() => import('./ExerciseDemonstrationGallery').then(m => ({ default: m.ExerciseDemonstrationGallery })));
const IntervalTrainingMode = lazy(() => import('./IntervalTrainingMode').then(m => ({ default: m.IntervalTrainingMode })));
const WearableSyncSection = lazy(() => import('./WearableSyncSection').then(m => ({ default: m.WearableSyncSection })));
const ConnectivityHub = lazy(() => import('./ConnectivityHub').then(m => ({ default: m.ConnectivityHub })));
const ExerciseDetailsModal = lazy(() => import('./ExerciseDetailsModal'));
const WorkoutCalendarComponent = lazy(() => import('./WorkoutCalendar').then(m => ({ default: m.WorkoutCalendarComponent })));
const InteractiveAvatarStudioModal = lazy(() => import('./InteractiveAvatarStudioModal'));

interface PersonalTrainerProps {
  profile: UserProfile | null;
  onAwardPoints?: (amount: number, reason: string) => void;
  onUpdateProfile?: (profile: UserProfile) => void;
}

export const PAUSED_WORKOUT_KEY = 'nutriai_paused_workout_state';

export interface PausedWorkoutState {
  workout: WorkoutSession;
  currentExerciseIndex: number;
  timeLeft: number;
  completedExercises: string[];
  activeMode: 'training' | 'tutorial';
  savedAt: string;
}

export const DEFAULT_WEEKLY_PLAN: WeeklyWorkoutPlan = {
  id: "weekly-plan-default",
  title: "Plano Semanal NutriAI - Sincronizado",
  description: "Treinos semanais de calistenia sincronizados com sua nutrição e nível de atividade.",
  days: [
    {
      dayName: "Segunda-feira",
      dayKey: "monday",
      workoutTitle: "Cardio e Resistência",
      workoutFocus: "Foco em queima calórica e tônus muscular geral",
      targetMuscles: ["Membros Inferiores", "Cardio", "Core"],
      intensity: "Iniciante",
      nutritionContext: "Excelente dia para consumir carboidratos complexos (como aveia e batata-doce) antes do treino para energia.",
      exercises: [
        { id: "ex-1", name: "Polichinelos", duration: 40, muscleGroups: ["Cardio"] },
        { id: "ex-2", name: "Agachamentos Livres", reps: 15, muscleGroups: ["Pernas", "Glúteos"] },
        { id: "ex-3", name: "Corrida Estacionária", duration: 60, muscleGroups: ["Cardio", "Pernas"] },
        { id: "ex-4", name: "Prancha Isométrica", duration: 30, muscleGroups: ["Abdômen", "Core"] }
      ]
    },
    {
      dayName: "Terça-feira",
      dayKey: "tuesday",
      workoutTitle: "Força de Membros Superiores",
      workoutFocus: "Foco no desenvolvimento do peito, costas e braços",
      targetMuscles: ["Peito", "Costas", "Tríceps", "Ombros"],
      intensity: "Iniciante",
      nutritionContext: "Priorize o aporte proteico de alta qualidade (ovos, frango, tofu) após o treino para apoiar a regeneração muscular.",
      exercises: [
        { id: "ex-5", name: "Flexões de Braço", reps: 12, muscleGroups: ["Peito", "Tríceps"] },
        { id: "ex-6", name: "Super-homem (Lombar)", reps: 15, muscleGroups: ["Lombar", "Costas"] },
        { id: "ex-7", name: "Flexões Inclinadas", reps: 10, muscleGroups: ["Peito", "Ombros"] },
        { id: "ex-8", name: "Tríceps no Banco", reps: 12, muscleGroups: ["Tríceps"] }
      ]
    },
    {
      dayName: "Quarta-feira",
      dayKey: "wednesday",
      workoutTitle: "Recuperação Ativa e Mobilidade",
      workoutFocus: "Recuperação muscular ativa e aumento de flexibilidade",
      targetMuscles: ["Corpo Inteiro", "Flexibilidade"],
      intensity: "Iniciante",
      nutritionContext: "Dia focado em hidratação abundante. Adicione chás antioxidantes ou sucos verdes refrescantes ao seu plano.",
      exercises: [
        { id: "ex-9", name: "Alongamento Dinâmico de Pernas", duration: 120, muscleGroups: ["Pernas"] },
        { id: "ex-10", name: "Alongamento de Ombros e Costas", duration: 120, muscleGroups: ["Membros Superiores"] },
        { id: "ex-11", name: "Exercícios de Respiração Guiada", duration: 180, muscleGroups: ["Pulmões", "Mente"] }
      ]
    },
    {
      dayName: "Quinta-feira",
      dayKey: "thursday",
      workoutTitle: "Fortalecimento de Pernas e Glúteos",
      workoutFocus: "Desenvolvimento de força e resistência nos membros inferiores",
      targetMuscles: ["Quadríceps", "Isquiotibiais", "Glúteos", "Panturrilhas"],
      intensity: "Iniciante",
      nutritionContext: "Inclua potássio (ex: banana ou água de coco) para prevenir cãibras musculares devido ao esforço das pernas.",
      exercises: [
        { id: "ex-12", name: "Agachamento Sumô", reps: 15, muscleGroups: ["Quadríceps", "Adutores", "Glúteos"] },
        { id: "ex-13", name: "Afundos Alternados", reps: 12, muscleGroups: ["Pernas", "Glúteos"] },
        { id: "ex-14", name: "Elevação Pélvica (Ponte)", reps: 20, muscleGroups: ["Glúteos", "Posteriores"] },
        { id: "ex-15", name: "Elevação de Gêmeos (Panturrilhas)", reps: 20, muscleGroups: ["Panturrilhas"] }
      ]
    },
    {
      dayName: "Sexta-feira",
      dayKey: "friday",
      workoutTitle: "Fortalecimento de Core e Abdominais",
      workoutFocus: "Construção de estabilidade e força na região do tronco",
      targetMuscles: ["Abdômen", "Oblíquos", "Lombar"],
      intensity: "Iniciante",
      nutritionContext: "Alimente-se com fontes de magnésio (sementes, folhas verdes) para apoiar o relaxamento e controle neuromuscular.",
      exercises: [
        { id: "ex-16", name: "Abdominais Remador", reps: 15, muscleGroups: ["Abdômen"] },
        { id: "ex-17", name: "Prancha Lateral (Lado Esquerdo)", duration: 25, muscleGroups: ["Oblíquos", "Core"] },
        { id: "ex-18", name: "Prancha Lateral (Lado Direito)", duration: 25, muscleGroups: ["Oblíquos", "Core"] },
        { id: "ex-19", name: "Abdominais Bicicleta", reps: 20, muscleGroups: ["Abdômen", "Oblíquos"] }
      ]
    },
    {
      dayName: "Sábado",
      dayKey: "saturday",
      workoutTitle: "Treino Full Body de Alta Intensidade (HIIT)",
      workoutFocus: "Ativação global e estímulo metabólico completo",
      targetMuscles: ["Corpo Inteiro", "Cardio"],
      intensity: "Iniciante",
      nutritionContext: "Mantenha a reposição de glicogênio pós-treino com uma boa fonte de carboidratos saudáveis de absorção média.",
      exercises: [
        { id: "ex-20", name: "Burpees", reps: 10, muscleGroups: ["Corpo Inteiro", "Cardio"] },
        { id: "ex-21", name: "Agachamentos com Salto", reps: 12, muscleGroups: ["Pernas", "Cardio"] },
        { id: "ex-22", name: "Flexões de Braço rápidas", reps: 10, muscleGroups: ["Peito", "Tríceps"] },
        { id: "ex-23", name: "Alpinistas (Mountain Climbers)", duration: 30, muscleGroups: ["Cardio", "Core", "Ombros"] }
      ]
    },
    {
      dayName: "Domingo",
      dayKey: "sunday",
      workoutTitle: "Meditação e Mindful Recovery",
      workoutFocus: "Reequilíbrio mental, respiração e repouso absoluto",
      targetMuscles: ["Mente", "Recuperação"],
      intensity: "Iniciante",
      nutritionContext: "Dia ideal para purificar e nutrir o corpo com abundância de água, frutas silvestres e refeições limpas.",
      exercises: [
        { id: "ex-24", name: "Respiração Quadrada Pranayama", duration: 180, muscleGroups: ["Mente", "Pulmões"] },
        { id: "ex-25", name: "Meditação Guiada de Atenção Plena", duration: 300, muscleGroups: ["Mente"] }
      ]
    }
  ]
};

function createFullExercise3D(name: string, quantity: { reps?: number; duration?: number }, groups: string[], isEn = false): Exercise {
  const isDuration = !!quantity.duration;
  const cleanName = name.toLowerCase();
  
  let primaryMuscles = ["core"];
  if (cleanName.includes("flex") || cleanName.includes("triceps") || cleanName.includes("braço") || cleanName.includes("push") || cleanName.includes("dip")) {
    primaryMuscles = ["peitoral", "triceps", "ombros"];
  } else if (cleanName.includes("agach") || cleanName.includes("perna") || cleanName.includes("afundo") || cleanName.includes("panturrilha") || cleanName.includes("gêmeos") || cleanName.includes("squat") || cleanName.includes("lunge") || cleanName.includes("calf") || cleanName.includes("glute")) {
    primaryMuscles = ["quadriceps", "gluteos"];
  } else if (cleanName.includes("abdominal") || cleanName.includes("prancha") || cleanName.includes("core") || cleanName.includes("plank") || cleanName.includes("crunch") || cleanName.includes("sit-up")) {
    primaryMuscles = ["abs", "core"];
  } else if (cleanName.includes("super") || cleanName.includes("lombar") || cleanName.includes("costas") || cleanName.includes("back")) {
    primaryMuscles = ["back", "core"];
  } else if (cleanName.includes("cardio") || cleanName.includes("polichinelo") || cleanName.includes("burpee") || cleanName.includes("corrida") || cleanName.includes("jump") || cleanName.includes("climber") || cleanName.includes("jog")) {
    primaryMuscles = ["core", "quadriceps"];
  }

  return {
    id: `dynamic-ex-${crypto.randomUUID()}`,
    name,
    description: isEn
      ? `Exercise focused on ${groups.join(", ")} designed to boost your physical conditioning.`
      : `Exercício focado em ${groups.join(", ")} desenvolvido para seu condicionamento físico.`,
    difficulty: isEn ? "Beginner" : "Iniciante",
    muscleGroups: groups,
    primaryMuscles,
    reps: quantity.reps || undefined,
    duration: quantity.duration || undefined,
    instructions: isEn
      ? [
          "Keep your spine neutral and align your breathing with each repetition.",
          "Perform the movement in a controlled manner, feeling the target muscle contract.",
          "Keep your core engaged throughout for postural stability."
        ]
      : [
          "Mantenha a coluna neutra e alinhe a respiração com cada movimento.",
          "Execute o movimento de forma controlada, sentindo a contração do músculo-alvo.",
          "Mantenha a contração do core (região abdominal) ativa para estabilidade postural."
        ],
    benefits: isEn
      ? `Significantly improves endurance, functional strength, and stability across ${groups[0] || 'your body'}.`
      : `Melhora significativamente a resistência, força funcional e estabilidade na região do ${groups[0] || 'corpo'}.`,
    tutorialSteps: isEn
      ? [
          {
            title: "Starting Position",
            description: "Set your starting posture with feet planted firmly and spine aligned. Focus on your breathing.",
            animationState: "tutorial",
            cameraView: "front"
          },
          {
            title: "Execution Phase",
            description: "Initiate the descent or contraction smoothly and mindfully until reaching full range.",
            animationState: "executing",
            cameraView: "side"
          },
          {
            title: "Finish",
            description: "Return to the neutral starting position while exhaling in a controlled rhythm.",
            animationState: "idle",
            cameraView: "front"
          }
        ]
      : [
          {
            title: "Posição Inicial",
            description: "Adote a postura de partida com pés firmes e coluna alinhada. Concentre sua respiração.",
            animationState: "tutorial",
            cameraView: "front"
          },
          {
            title: "Fase de Execução",
            description: "Inicie a descida ou contração de forma pausada e consciente até atingir o ponto máximo.",
            animationState: "executing",
            cameraView: "side"
          },
          {
            title: "Finalização",
            description: "Retorne à postura neutra inicial, expirando o ar de maneira controlada.",
            animationState: "idle",
            cameraView: "front"
          }
        ],
    commonErrors: isEn
      ? [
          {
            error: "Holding your breath during effort",
            fix: "Exhale during the concentric (effort) phase and inhale on the return."
          },
          {
            error: "Rushing the movement and losing posture",
            fix: "Prioritize slow, controlled time under tension."
          }
        ]
      : [
          {
            error: "Bloquear a respiração durante o esforço",
            fix: "Expire na fase concêntrica (de maior força) e inspire no retorno."
          },
          {
            error: "Acelerar demais a execução prejudicando a postura",
            fix: "Priorize o tempo sob tensão muscular de forma lenta e controlada."
          }
        ]
  };
}

export function PersonalTrainer({ profile, onAwardPoints, onUpdateProfile }: PersonalTrainerProps) {
  const effectiveGender: 'male' | 'female' = useMemo(() => {
    const g = profile?.gender?.toLowerCase() || '';
    if (g.includes('fem') || g.includes('mulher') || g === 'female' || g === 'f') return 'female';
    if (g.includes('masc') || g.includes('homem') || g === 'male' || g === 'm') return 'male';
    return 'male';
  }, [profile?.gender]);

  const handleSaveGender = (g: 'male' | 'female') => {
    playSfx('success');
    vibrate(20);
    if (onUpdateProfile && profile) {
      onUpdateProfile({
        ...profile,
        gender: g,
        avatarId: g === 'male' ? 'male-athletic-01' : 'female-athletic-01'
      });
    }
  };

  const { t, language } = useTranslation();
  const isEn = Boolean(language?.toLowerCase().startsWith('en'));
  const langCode = isEn ? 'en-US' : 'pt-BR';
  const [activeSubTab, setActiveSubTab] = useState<'demo' | 'gallery' | 'interval' | 'wearable' | 'connectivity' | 'training' | 'plan' | 'calendar'>('demo');
  const [selectedDemoExerciseId, setSelectedDemoExerciseId] = useState<string>('seated-lateral-raises');
  const [weeklyPlan, setWeeklyPlan] = useState<WeeklyWorkoutPlan | null>(null);
  const [isGeneratingWeekly, setIsGeneratingWeekly] = useState(false);
  const [selectedWeeklyDay, setSelectedWeeklyDay] = useState<WeeklyWorkoutDay | null>(null);

  const hrSync = useHeartRateSync();
  useEffect(() => {
    avatarGlobalStore.setHeartRate(hrSync.heartRate);
  }, [hrSync.heartRate]);

  // Real-time heart rate monitoring against profile upper limit
  const maxBpmLimit = profile?.maxHeartRate || (profile as any)?.targetHeartRateMax || 165;
  const hasTriggeredAlertRef = useRef(false);

  useEffect(() => {
    if (hrSync.source !== 'none' && hrSync.heartRate > maxBpmLimit) {
      if (!hasTriggeredAlertRef.current) {
        hasTriggeredAlertRef.current = true;
        setIsTimerActive(false);
        playSfx('alert');
        vibrate([120, 80, 120]);
        setHeartRateAlert({ active: true, bpm: hrSync.heartRate, maxZone: maxBpmLimit });
        speak(
          isEn
            ? 'Heart rate alert! Upper limit exceeded. Pausing demonstration so you can rest and lower intensity.'
            : 'Alerta de frequência cardíaca! Limite superior excedido. Interrompendo demonstração para descanso e redução de intensidade.',
          {
            voice: 'Aoede',
            lang: langCode
          }
        ).catch(() => {});
      }
    } else if (hrSync.heartRate < maxBpmLimit - 10) {
      hasTriggeredAlertRef.current = false;
    }
  }, [hrSync.heartRate, hrSync.source, maxBpmLimit, isEn, langCode]);

  const [workout, setWorkout] = useState<WorkoutSession | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [workoutError, setWorkoutError] = useState<string | null>(null);
  const [weeklyPlanError, setWeeklyPlanError] = useState<string | null>(null);
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(-1);
  const [isTimerActive, setIsTimerActive] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeMode, setActiveMode] = useState<'training' | 'tutorial'>('training');
  const [tutorialStep, setTutorialStep] = useState(0);
  const [cameraView, setCameraView] = useState<'front' | 'side' | 'detail'>('front');
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [showWrongMode, setShowWrongMode] = useState(false);
  const [showSuccessAnimation, setShowSuccessAnimation] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [completedExercises, setCompletedExercises] = useState<string[]>([]);
  const [isSpeakingTips, setIsSpeakingTips] = useState(false);
  const [isSummaryModalOpen, setIsSummaryModalOpen] = useState(false);
  const [isVocalGuidanceEnabled, setIsVocalGuidanceEnabled] = useState(true);
  const [bgMusicVolume, setBgMusicVolume] = useState(0.3);
  const [isBgMusicPlaying, setIsBgMusicPlaying] = useState(false);
  const [isFocusedWorkoutActive, setIsFocusedWorkoutActive] = useState(false);
  const [restSeconds, setRestSeconds] = useState(60);
  const [restTimeLeft, setRestTimeLeft] = useState(60);
  const [isRestTimerRunning, setIsRestTimerRunning] = useState(false);
  const [heartRateAlert, setHeartRateAlert] = useState<{ active: boolean; bpm: number; maxZone: number } | null>(null);

  // Paused workout state from localStorage
  const [pausedWorkout, setPausedWorkout] = useState<PausedWorkoutState | null>(() => {
    try {
      const saved = localStorage.getItem(PAUSED_WORKOUT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.workout && typeof parsed.currentExerciseIndex === 'number') {
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Failed to parse paused workout from localStorage', e);
    }
    return null;
  });
  const [showPauseToast, setShowPauseToast] = useState(false);

  useEffect(() => {
    let t: any;
    if (isRestTimerRunning && restTimeLeft > 0) {
      t = setInterval(() => {
        setRestTimeLeft(prev => prev - 1);
      }, 1000);
    } else if (restTimeLeft === 0 && isRestTimerRunning) {
      setIsRestTimerRunning(false);
      playSfx('success');
      vibrate([50, 50, 50]);
    }
    return () => clearInterval(t);
  }, [isRestTimerRunning, restTimeLeft]);
  
  // Weather integration
  const [weatherInfo, setWeatherInfo] = useState<{ temp: number, condition: string } | null>(null);
  const [isFetchingWeather, setIsFetchingWeather] = useState(false);

  useEffect(() => {
    const fetchWeather = async () => {
        setIsFetchingWeather(true);
        try {
            const hydration = await import('../lib/smartHydrationEngine');
            const analysis = await hydration.analyzeSmartHydration(profile);
            setWeatherInfo({ temp: analysis.temperature, condition: analysis.climateCondition });
        } catch (e) {
            console.error("Failed to fetch weather", e);
        } finally {
            setIsFetchingWeather(false);
        }
    };
    fetchWeather();
  }, [profile]);

  // Global listener for opening Smart Exercise Demonstration
  useEffect(() => {
    const handleOpenDemo = (e: any) => {
      const exId = e.detail?.exerciseId;
      if (exId) {
        setSelectedDemoExerciseId(exId);
        setActiveSubTab('demo');
      }
    };
    window.addEventListener('app:openExerciseDemo', handleOpenDemo);
    return () => {
      window.removeEventListener('app:openExerciseDemo', handleOpenDemo);
    };
  }, []);
  
  // ... fatigue integration ...
  const avatarState = useAvatarGlobalState();
  const prevFatigue = useRef(0);

  useEffect(() => {
    if (avatarState.fatigueLevel !== prevFatigue.current) {
      prevFatigue.current = avatarState.fatigueLevel;
      if (avatarState.fatigueLevel > 0.6) {
        // Fadiga alta: Malu fala mais devagar e com tom mais acolhedor
        // Aqui seria a lógica de ajuste na ElevenLabs ou TTS
      }
    }
  }, [avatarState.fatigueLevel]);
  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  
  // Exercise Reference Card Modal State
  const [isExerciseCardModalOpen, setIsExerciseCardModalOpen] = useState(false);
  // Posture Analyzer Camera Modal / View State
  const [isPostureActive, setIsPostureActive] = useState(false);
  // Interactive 3D Avatar Studio Modal State
  const [isAvatarStudioOpen, setIsAvatarStudioOpen] = useState(false);

  useEffect(() => {
    const handleOpenStudio = () => setIsAvatarStudioOpen(true);
    window.addEventListener('app:openInteractiveAvatarStudio', handleOpenStudio);
    return () => window.removeEventListener('app:openInteractiveAvatarStudio', handleOpenStudio);
  }, []);
  
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (profile?.weeklyWorkoutPlan) {
      setWeeklyPlan(profile.weeklyWorkoutPlan);
    } else {
      setWeeklyPlan(DEFAULT_WEEKLY_PLAN);
    }
  }, [profile?.weeklyWorkoutPlan]);

  const [weatherSuggestion, setWeatherSuggestion] = useState<string | null>(null);

  useEffect(() => {
    if (weatherInfo && workout) {
      const prompt = isEn
        ? `Considering the weather: ${weatherInfo.temp}°C and condition ${weatherInfo.condition}, and the workout: ${workout.title}, suggest the best time and intensity, or an indoor alternative if needed. Reply concisely in English.`
        : `Considerando o clima: ${weatherInfo.temp}°C e condição ${weatherInfo.condition}, e o treino: ${workout.title}, sugira o melhor horário e intensidade, ou uma alternativa indoor se necessário. Seja breve.`;
      chatWithAssistant(profile!, [], prompt).then(res => setWeatherSuggestion(res.text)).catch(() => {});
    }
  }, [weatherInfo, workout, isEn]);

  const handlePauseWorkoutAndSave = () => {
    if (!workout || currentExerciseIndex < 0) return;
    setIsTimerActive(false);
    playSfx('tap');
    vibrate([25, 25]);

    const stateToSave: PausedWorkoutState = {
      workout,
      currentExerciseIndex,
      timeLeft,
      completedExercises,
      activeMode,
      savedAt: new Date().toISOString()
    };

    try {
      localStorage.setItem(PAUSED_WORKOUT_KEY, JSON.stringify(stateToSave));
      setPausedWorkout(stateToSave);
      setShowPauseToast(true);
      setTimeout(() => setShowPauseToast(false), 4500);
      playMotivationalMessage(
        isEn
          ? 'Workout paused and progress safely saved on your device.'
          : 'Treino pausado e progresso salvo com segurança no seu dispositivo.'
      );
    } catch (err) {
      console.error('Error saving paused workout to localStorage', err);
    }
  };

  const handleResumePausedWorkout = () => {
    if (!pausedWorkout) return;
    playSfx('success');
    vibrate(30);
    setWorkout(pausedWorkout.workout);
    setCurrentExerciseIndex(pausedWorkout.currentExerciseIndex);
    setTimeLeft(pausedWorkout.timeLeft);
    setCompletedExercises(pausedWorkout.completedExercises || []);
    setActiveMode(pausedWorkout.activeMode || 'training');
    setIsTimerActive(false);
    setActiveSubTab('training');
    const exName = pausedWorkout.workout.exercises[pausedWorkout.currentExerciseIndex]?.name || (isEn ? 'exercise' : 'exercício');
    playMotivationalMessage(
      isEn
        ? `Resuming your workout at ${exName}. Let's pick up right where you left off!`
        : `Retomando seu treino em ${exName}. Vamos continuar de onde você parou!`
    );
  };

  const handleDiscardPausedWorkout = () => {
    playSfx('tap');
    vibrate(10);
    try {
      localStorage.removeItem(PAUSED_WORKOUT_KEY);
    } catch (e) {}
    setPausedWorkout(null);
  };

  const startWeeklyDayWorkout = (day: WeeklyWorkoutDay) => {
    try {
      localStorage.removeItem(PAUSED_WORKOUT_KEY);
    } catch (e) {}
    setPausedWorkout(null);
    playSfx('tap');

    const localizedDay = localizeWorkoutDay(day, isEn);
    const dynamicExercises = localizedDay.exercises.map((ex) => {
      const low = ex.name.toLowerCase();
      const isDuration = Boolean(ex.duration) ||
                         low.includes("prancha") || low.includes("plank") ||
                         low.includes("corrida") || low.includes("jog") ||
                         low.includes("polichinelo") || low.includes("jumping") ||
                         low.includes("alongamento") || low.includes("stretch") ||
                         low.includes("respiração") || low.includes("breath") ||
                         low.includes("meditação") || low.includes("meditation") ||
                         low.includes("climber");
      const quantity = isDuration ? { duration: ex.duration || 45 } : { reps: ex.reps || 12 };
      
      return createFullExercise3D(ex.name, quantity, ex.muscleGroups || localizedDay.targetMuscles, isEn);
    });

    const session: WorkoutSession = {
      id: `weekly-${localizedDay.dayKey}-${crypto.randomUUID()}`,
      title: `${localizedDay.workoutTitle} (${localizedDay.dayName})`,
      exercises: dynamicExercises,
      totalCalories: localizedDay.exercises.length * 45,
      estimatedDuration: localizedDay.exercises.reduce((acc, curr) => acc + (curr.duration ? Math.ceil(curr.duration / 60) : 1), 0) + 5
    };

    setWorkout(session);
    setCurrentExerciseIndex(0);
    setCompletedExercises([]);
    setActiveSubTab('training');
    
    playMotivationalMessage(
      isEn
        ? `Starting ${localizedDay.workoutTitle} for ${localizedDay.dayName}. Stay focused!`
        : `Iniciando treino de ${localizedDay.workoutTitle} para esta ${localizedDay.dayName}. Mantenha o foco!`
    );
  };

  const handleGenerateWeeklyPlan = async () => {
    setIsGeneratingWeekly(true);
    setWeeklyPlanError(null);
    playSfx('tap');
    playMotivationalMessage(
      isEn
        ? 'Building your weekly workout plan based on your health and nutrition goals...'
        : 'Elaborando seu plano semanal de exercícios baseado em seus objetivos de saúde e nutrição...'
    );
    try {
      const plan = await generateWeeklyWorkoutPlan(profile);
      if (plan) {
        setWeeklyPlan(plan);
        if (onUpdateProfile && profile) {
          onUpdateProfile({
            ...profile,
            weeklyWorkoutPlan: plan
          });
        }
        playMotivationalMessage(
          isEn
            ? 'Your personalized weekly plan was successfully generated by our AI!'
            : 'Seu plano semanal personalizado foi gerado com sucesso pela nossa Inteligência Artificial!'
        );
      } else {
        setWeeklyPlanError(
          isEn
            ? 'Could not generate a new AI plan right now. Your current plan was kept.'
            : 'Não foi possível gerar um novo plano com IA agora. Mantivemos o plano atual.'
        );
      }
    } catch (error) {
      console.error("Erro ao gerar plano semanal:", error);
      setWeeklyPlanError(
        isEn
          ? 'Could not generate your weekly plan. Please check your connection and try again.'
          : 'Não foi possível gerar seu plano semanal. Verifique sua conexão e tente novamente.'
      );
      playMotivationalMessage(
        isEn
          ? "Sorry, I ran into an issue generating the AI plan. I kept your current plan intact."
          : 'Desculpe, tive um probleminha para gerar o plano com IA. Mantive seu plano atual de alta qualidade.'
      );
    } finally {
      setIsGeneratingWeekly(false);
    }
  };

  useEffect(() => {
    // Initialize background music
    const audio = new Audio('https://cdn.pixabay.com/audio/2022/01/18/audio_d0a13f69d2.mp3');
    audio.loop = true;
    audio.volume = bgMusicVolume;
    bgAudioRef.current = audio;

    return () => {
      audio.pause();
      bgAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (bgAudioRef.current) {
      bgAudioRef.current.volume = bgMusicVolume;
    }
  }, [bgMusicVolume]);

  const toggleBgMusic = () => {
    if (!bgAudioRef.current) return;
    if (isBgMusicPlaying) {
      bgAudioRef.current.pause();
    } else {
      bgAudioRef.current.play().catch(console.error);
    }
    setIsBgMusicPlaying(!isBgMusicPlaying);
  };

  const currentExercise = currentExerciseIndex >= 0 ? workout?.exercises[currentExerciseIndex] : null;

  const activeDetailedExercise = useMemo<DetailedExercise>(() => {
    if (!currentExercise) return EXERCISE_DATABASE[0];
    const { detailedExercise } = resolveExerciseWithKinematics(currentExercise);
    return detailedExercise;
  }, [currentExercise]);

  const handleExerciseSuccess = () => {
    setIsTimerActive(false);
    setShowSuccessAnimation(true);
    playSfx('success');
    vibrate([30, 50, 30]);
    avatarGlobalStore.triggerMotivationalSmile(4500); if (profile && onUpdateProfile && currentExercise) { const muscleKey = mapExerciseToMuscle(currentExercise.name, [...(currentExercise.muscleGroups || []), ...(currentExercise.primaryMuscles || [])]); const evolutionAfterSet = addSet(mergeEvolution(profile.avatarEvolution), muscleKey); saveLocalEvolution(evolutionAfterSet); onUpdateProfile({ ...profile, avatarEvolution: evolutionAfterSet }); }
    playMotivationalMessage(
      isEn
        ? 'Perfect! Flawless movement. Completed successfully.'
        : 'Perfeito! Movimento impecável. Concluído com sucesso.'
    );
    
    // Auto-advance after showing success
    setTimeout(() => {
      setShowSuccessAnimation(false);
      nextExercise();
    }, 4500);
  };

  useEffect(() => {
    if (isTimerActive && timeLeft > 0) {
      timerRef.current = setInterval(() => {
        setTimeLeft(prev => prev - 1);
      }, 1000);
    } else if (timeLeft === 0 && isTimerActive) {
      if (timerRef.current) clearInterval(timerRef.current);
      handleExerciseSuccess();
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isTimerActive, timeLeft]);

  const handleStartWorkout = async () => {
    setIsGenerating(true);
    setWorkoutError(null);
    try {
      const result = await generateWorkout(profile);
      if (result) {
        try {
          localStorage.removeItem(PAUSED_WORKOUT_KEY);
        } catch (e) {}
        setPausedWorkout(null);
        setWorkout(result);
        setCurrentExerciseIndex(0);
        setCompletedExercises([]);
        playMotivationalMessage(
          isEn
            ? "You can count on me, I've got this with you 💚 Get ready for the first exercise."
            : 'Pode deixar comigo, vou cuidar disso com você 💚 Prepare-se para o primeiro.'
        );
        
        // Auto-play background music if not already playing
        if (!isBgMusicPlaying && bgAudioRef.current) {
          bgAudioRef.current.play().catch(console.error);
          setIsBgMusicPlaying(true);
        }
      } else {
        setWorkoutError(
          isEn
            ? 'Could not generate your smart workout right now. Please try again.'
            : 'Não foi possível gerar seu treino inteligente no momento. Tente novamente.'
        );
      }
    } catch (error) {
      console.warn(error);
      setWorkoutError(
        isEn
          ? 'Could not generate your smart workout right now. Check your connection and try again.'
          : 'Não foi possível gerar seu treino inteligente agora. Verifique sua conexão e tente novamente.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const playMotivationalMessage = async (text: string) => {
    if (!isVocalGuidanceEnabled || isPlaying) return;
    setIsPlaying(true);
    try {
      await speak(text, {
        voice: 'Aoede',
        lang: langCode,
        onEnded: () => setIsPlaying(false),
        onError: () => setIsPlaying(false),
      });
    } catch (error) {
      console.warn(error);
      setIsPlaying(false);
    }
  };

  useEffect(() => {
    setIsSpeakingTips(false);
  }, [currentExerciseIndex]);

  const getAudioTipsText = () => {
    if (!currentExercise) return '';
    const name = currentExercise.name;
    
    let text = isEn
      ? `Execution instructions for ${name}. `
      : `Instruções de execução para o exercício ${name}. `;
    
    if (currentExercise.instructions && currentExercise.instructions.length > 0) {
      text += isEn
        ? `How to do it: ${currentExercise.instructions.join('. ')}. `
        : `Como fazer: ${currentExercise.instructions.join('. ')}. `;
    }
    
    if (currentExercise.commonErrors && currentExercise.commonErrors.length > 0) {
      const errorsText = currentExercise.commonErrors
        .map(e => isEn
          ? `Watch out: avoid the common mistake of ${e.error.toLowerCase()}. The right way is ${e.fix.toLowerCase()}.`
          : `Atenção: evite o erro comum de ${e.error.toLowerCase()}. O correto é ${e.fix.toLowerCase()}.`)
        .join('. ');
      text += isEn
        ? `Pay attention to posture. ${errorsText} `
        : `Fique atento a postura. ${errorsText} `;
    }
    
    if (currentExercise.benefits) {
      text += isEn
        ? `Key benefit: ${currentExercise.benefits.toLowerCase()}`
        : `Como benefício, ${currentExercise.benefits.toLowerCase()}`;
    }
    
    return text;
  };

  const handlePlayAudioTips = async () => {
    if (!currentExercise) return;

    if (isSpeakingTips) {
      stopSpeech();
      setIsSpeakingTips(false);
      if (bgAudioRef.current && isBgMusicPlaying) {
        bgAudioRef.current.volume = bgMusicVolume;
      }
      return;
    }

    setIsSpeakingTips(true);
    const textToSpeak = getAudioTipsText();
    
    if (bgAudioRef.current && isBgMusicPlaying) {
      bgAudioRef.current.volume = 0.05;
    }
    
    try {
      await speak(textToSpeak, {
        voice: 'Aoede',
        lang: langCode,
        onEnded: () => {
          setIsSpeakingTips(false);
          if (bgAudioRef.current && isBgMusicPlaying) {
            bgAudioRef.current.volume = bgMusicVolume;
          }
        },
        onError: () => {
          setIsSpeakingTips(false);
          if (bgAudioRef.current && isBgMusicPlaying) {
            bgAudioRef.current.volume = bgMusicVolume;
          }
        }
      });
    } catch (error) {
      console.error("Erro ao gerar áudio de dicas:", error);
      setIsSpeakingTips(false);
      if (bgAudioRef.current && isBgMusicPlaying) {
        bgAudioRef.current.volume = bgMusicVolume;
      }
    }
  };

  const startExercise = () => {
    if (!currentExercise) return;
    setActiveMode('training');
    setIsTimerActive(true);
    setPlaybackSpeed(1);
    setTutorialStep(0);
    setShowWrongMode(false);
    setTimeLeft(currentExercise.duration || 45);
    playMotivationalMessage(
      isEn
        ? "Everything's set. Just begin and I'll guide you through."
        : 'Tá tudo pronto. Só começa que eu te guio.'
    );
  };

  const startTutorial = () => {
    if (!currentExercise || !currentExercise.tutorialSteps) return;
    setActiveMode('tutorial');
    setIsTimerActive(false);
    setTutorialStep(0);
    setShowWrongMode(false);
    const firstStep = currentExercise.tutorialSteps[0];
    setCameraView(firstStep.cameraView);
    playMotivationalMessage(
      isEn
        ? `Let me show you how it's done. ${firstStep.description}`
        : `Vou te mostrar como faz. ${firstStep.description}`
    );
  };

  const nextTutorialStep = () => {
    if (!currentExercise?.tutorialSteps) return;
    const nextStep = tutorialStep + 1;
    if (nextStep < currentExercise.tutorialSteps.length) {
      setTutorialStep(nextStep);
      const step = currentExercise.tutorialSteps[nextStep];
      setCameraView(step.cameraView);
      playMotivationalMessage(`${step.title}. ${step.description}`);
    } else {
      playMotivationalMessage(isEn ? 'Ready to get started?' : 'Pronto pra começar?');
    }
  };

  const nextExercise = () => {
    if (!workout || !currentExercise) return;
    
    const nextIndex = currentExerciseIndex + 1;
    setCompletedExercises(prev => [...prev, currentExercise.id]);
    
    if (nextIndex < workout.exercises.length) {
      setCurrentExerciseIndex(nextIndex);
      setIsTimerActive(false);
      setTimeLeft(0);
      avatarGlobalStore.triggerMotivationalSmile(4200);
      playMotivationalMessage(
        isEn
          ? `Great job! Next up: ${workout.exercises[nextIndex].name}.`
          : `Muito bom! Vamos pro próximo: ${workout.exercises[nextIndex].name}.`
      );
    } else {
      finishWorkout();
    }
  };

  const finishWorkout = () => {
    try {
      localStorage.removeItem(PAUSED_WORKOUT_KEY);
    } catch (e) {}
    setPausedWorkout(null);
    setCurrentExerciseIndex(-2); // Special state for finished
    setIsTimerActive(false);
    avatarGlobalStore.triggerMotivationalSmile(6000);
    if (onAwardPoints) onAwardPoints(150, isEn ? `Completed Workout: ${workout?.title}` : `Treino Completo: ${workout?.title}`);
    
    if (onUpdateProfile && profile) {
      onUpdateProfile({
         ...profile,
         workoutLogs: [
            ...(profile.workoutLogs || []),
            {
               id: crypto.randomUUID(),
               date: new Date().toISOString(),
               durationMinutes: workout?.estimatedDuration || 30,
               completed: true,
               intensity: 'Moderado',
            }
         ]
      })
    }

    playMotivationalMessage(
      isEn
        ? "Great session today! Let's keep it going tomorrow 💚"
        : 'Hoje foi bom. Amanhã a gente continua 💚'
    );
    
    // Smoothly lower background music volume
    const interval = setInterval(() => {
      if (bgAudioRef.current && bgAudioRef.current.volume > 0.1) {
        bgAudioRef.current.volume -= 0.05;
      } else {
        clearInterval(interval);
      }
    }, 200);
  };

  if (profile && (!profile.gender || (profile.gender !== 'male' && profile.gender !== 'female'))) {
    return (
      <div className="w-full max-w-2xl mx-auto px-4 py-12 flex flex-col items-center justify-center animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20 space-y-8">
        <div className="text-center space-y-4 max-w-md">
          <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-900/30 rounded-2xl flex items-center justify-center mx-auto text-emerald-600 border border-emerald-200">
            <Sparkles className="w-8 h-8" />
          </div>
          <h3 className="font-serif text-3xl font-bold text-slate-800 dark:text-slate-100">
            {isEn ? 'Choose Your Fitness Avatar' : 'Escolha seu Avatar Fitness'}
          </h3>
          <p className="text-slate-500 dark:text-slate-400 text-sm leading-relaxed">
            {isEn
              ? 'Select your trainer profile to ensure accurate movement demonstrations and visual consistency throughout every workout.'
              : 'Selecione o perfil do seu treinador para garantir a representação perfeita dos movimentos e consistência visual durante todos os treinos.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 w-full max-w-xl">
          {/* Male Instructor */}
          <button
            type="button"
            onClick={() => handleSaveGender('male')}
            className="group p-6 rounded-3xl bg-white dark:bg-slate-800 border-2 border-slate-100 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 hover:shadow-xl transition-all cursor-pointer text-center space-y-4"
          >
            <div className="w-24 h-24 rounded-full overflow-hidden mx-auto border-4 border-slate-100 dark:border-slate-700 group-hover:border-emerald-500 transition-colors">
              <img src={avatarMaleSquat} alt={isEn ? 'Male Trainer' : 'Treinador Masculino'} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300" />
            </div>
            <div>
              <h4 className="font-bold text-base text-slate-800 dark:text-slate-100">{isEn ? 'Male Trainer' : 'Treinador Masculino'}</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {isEn ? 'Photorealistic avatar focused on strength and natural form.' : 'Avatar fotorealista focado em força e execução natural.'}
              </p>
            </div>
          </button>

          {/* Female Instructor */}
          <button
            type="button"
            onClick={() => handleSaveGender('female')}
            className="group p-6 rounded-3xl bg-white dark:bg-slate-800 border-2 border-slate-100 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 hover:shadow-xl transition-all cursor-pointer text-center space-y-4"
          >
            <div className="w-24 h-24 rounded-full overflow-hidden mx-auto border-4 border-slate-100 dark:border-slate-700 group-hover:border-emerald-500 transition-colors">
              <img src={avatarFemaleSquat} alt={isEn ? 'Female Trainer' : 'Treinadora Feminina'} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300" />
            </div>
            <div>
              <h4 className="font-bold text-base text-slate-800 dark:text-slate-100">{isEn ? 'Female Trainer' : 'Treinadora Feminina'}</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {isEn ? 'Photorealistic avatar focused on proper technique and muscle tone.' : 'Avatar fotorealista focado em técnica correta e tônus muscular.'}
              </p>
            </div>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 flex flex-col items-center justify-center animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
      <div className="text-center space-y-4 w-full max-w-3xl mx-auto">
        <h2 className="font-serif text-4xl md:text-5xl font-medium tracking-tight text-emerald-700 dark:text-emerald-400">
          {isEn ? 'Personal Trainer' : 'Treinador Pessoal'}
        </h2>
        {weatherInfo && (
           <div className="bg-slate-100 dark:bg-slate-800 p-4 rounded-xl text-sm text-slate-600 dark:text-slate-300">
             {isEn ? 'Current Weather:' : 'Clima Atual:'} {weatherInfo.temp}°C, {({
               calor_extremo: isEn ? 'Extreme heat' : 'Calor extremo',
               quente: isEn ? 'Warm' : 'Quente',
               moderado: isEn ? 'Moderate' : 'Moderado',
               frio: isEn ? 'Cold' : 'Frio',
               indisponivel: isEn ? 'Unavailable' : 'Indisponível',
             } as Record<string, string>)[weatherInfo.condition] || weatherInfo.condition.replace(/_/g, ' ')}.
             {weatherSuggestion && <p className="mt-2 text-emerald-700 dark:text-emerald-300 font-semibold">{weatherSuggestion}</p>}
           </div>
        )}
        <p className="font-sans text-slate-500 dark:text-slate-400 max-w-xl mx-auto text-sm sm:text-base leading-relaxed">
          {isEn
            ? 'Train at home with precision. Follow your AI-suggested weekly workout plan or start a guided workout.'
            : 'Treine em casa com precisão. Siga seu plano de exercícios semanais sugerido pela IA ou inicie o treino guiado.'}
        </p>
      </div>

      {profile && onUpdateProfile && (<div className="w-full"><AvatarEvolutionPanel profile={profile} onUpdateProfile={onUpdateProfile} /></div>)} {/* AI Coach Tips Card */}
      <AiCoachTipsCard
        profile={profile}
        weeklyPlan={weeklyPlan}
        onApplyAdjustment={(newPlan, _reason) => {
          setWeeklyPlan(newPlan);
          if (onUpdateProfile && profile) {
            onUpdateProfile({
              ...profile,
              weeklyWorkoutPlan: newPlan
            });
          }
        }}
        onUpdateProfile={onUpdateProfile}
      />

      {/* Sub-tabs Navigation */}
      <div className="flex justify-center w-full">
        <div className="bg-slate-100 dark:bg-slate-800 p-1.5 rounded-full flex flex-wrap justify-center gap-1.5 shadow-inner border border-slate-200/40 dark:border-slate-700/40">
          <button
            onClick={() => {
              playSfx('tap');
              vibrate(10);
              setActiveSubTab('demo');
            }}
            className={`px-4 sm:px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeSubTab === 'demo'
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25 scale-[1.02]'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Video className="w-4 h-4 text-emerald-400" />
            <span>{t('nav_smart_demo', isEn ? 'Smart Demonstration' : 'Demonstração Inteligente')}</span>
          </button>
          <button
            onClick={() => {
              playSfx('tap');
              vibrate(10);
              setActiveSubTab('gallery');
            }}
            className={`px-4 sm:px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeSubTab === 'gallery'
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25 scale-[1.02]'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Zap className="w-4 h-4 text-emerald-300" />
            <span>{isEn ? 'Demo Gallery' : 'Galeria de Demonstração'}</span>
          </button>
          <button
            onClick={() => {
              playSfx('tap');
              vibrate(10);
              setActiveSubTab('interval');
            }}
            className={`px-4 sm:px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeSubTab === 'interval'
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25 scale-[1.02]'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Timer className="w-4 h-4 text-purple-300" />
            <span>{isEn ? 'Interval Training' : 'Treino Intervalado'}</span>
          </button>
          {SHOW_EXTRAS && (
            <button
              onClick={() => {
                playSfx('tap');
                vibrate(10);
                setActiveSubTab('wearable');
              }}
              className={`px-4 sm:px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeSubTab === 'wearable'
                  ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25 scale-[1.02]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Activity className="w-4 h-4 text-cyan-300" />
              <span>{isEn ? 'Wearables' : 'Dispositivos Vestíveis'}</span>
            </button>
          )}
          {SHOW_EXTRAS && (
            <button
              onClick={() => {
                playSfx('tap');
                vibrate(10);
                setActiveSubTab('connectivity');
              }}
              className={`px-4 sm:px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeSubTab === 'connectivity'
                  ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25 scale-[1.02]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Bluetooth className="w-4 h-4 text-blue-300" />
              <span>{isEn ? 'Connectivity Hub' : 'Central de Conectividade'}</span>
            </button>
          )}
          <button
            onClick={() => {
              playSfx('tap');
              vibrate(10);
              setActiveSubTab('training');
            }}
            className={`px-4 sm:px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeSubTab === 'training'
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25 scale-[1.02]'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Dumbbell className="w-4 h-4" />
            <span>{t('nav_active_workout', isEn ? 'Active Workout' : 'Treino Ativo')}</span>
          </button>
          <button
            onClick={() => {
              playSfx('tap');
              vibrate(10);
              setActiveSubTab('plan');
            }}
            className={`px-4 sm:px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeSubTab === 'plan'
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25 scale-[1.02]'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>{t('nav_weekly_plan', isEn ? 'Weekly Plan' : 'Plano Semanal')}</span>
          </button>
          <button
            onClick={() => {
              playSfx('tap');
              vibrate(10);
              setActiveSubTab('calendar');
            }}
            className={`px-4 sm:px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeSubTab === 'calendar'
                ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/25 scale-[1.02]'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Calendar className="w-4 h-4 text-emerald-300" />
            <span>{t('nav_workout_calendar', isEn ? 'Workout Calendar' : 'Calendário de Treinos')}</span>
          </button>
        </div>
      </div>

      {activeSubTab === 'demo' ? (
        <SmartExerciseDemonstration
          profile={profile}
          initialExerciseId={selectedDemoExerciseId}
          onStartActiveTraining={(exercise) => {
            const exQuantity = exercise.suggestedReps ? { reps: parseInt(exercise.suggestedReps) || 12 } : { duration: 45 };
            const sessionExercise = createFullExercise3D(exercise.name, exQuantity, exercise.primaryMuscles, isEn);
            setWorkout({
              id: `workout-${exercise.id}-${crypto.randomUUID()}`,
              title: exercise.name,
              exercises: [sessionExercise],
              totalCalories: 60,
              estimatedDuration: 5
            });
            setCurrentExerciseIndex(0);
            setActiveSubTab('training');
          }}
          onUpdateProfile={onUpdateProfile}
        />
      ) : activeSubTab === 'gallery' ? (
        <Suspense fallback={<div className="text-center py-12 text-slate-400">{isEn ? 'Loading Demo Gallery...' : 'Carregando Galeria de Demonstração...'}</div>}>
          <ExerciseDemonstrationGallery
            profile={profile}
            onSelectExerciseToTrain={(exercise) => {
              setWorkout({
                id: `workout-gallery-${crypto.randomUUID()}`,
                title: exercise.name,
                exercises: [exercise],
                totalCalories: 50,
                estimatedDuration: 5
              });
              setCurrentExerciseIndex(0);
              setActiveSubTab('training');
            }}
          />
        </Suspense>
      ) : activeSubTab === 'interval' ? (
        <Suspense fallback={<div className="text-center py-12 text-slate-400">{isEn ? 'Loading Interval Training...' : 'Carregando Treino Intervalado...'}</div>}>
          <IntervalTrainingMode
            profile={profile}
            onCompleteSession={(calories) => {
              if (onAwardPoints) onAwardPoints(100, isEn ? `HIIT Interval Workout (${calories} kcal)` : `Treino Intervalado HIIT (${calories} kcal)`);
            }}
          />
        </Suspense>
      ) : SHOW_EXTRAS && activeSubTab === 'wearable' ? (
        <Suspense fallback={<div className="text-center py-12 text-slate-400">{isEn ? 'Loading Wearables...' : 'Carregando Dispositivos Vestíveis...'}</div>}>
          <WearableSyncSection
            onIntensityAdjusted={(intensity) => {
              console.log('[AI Intensity Adjusted]', intensity);
            }}
            onHeartRateAlert={(bpm, maxZone) => {
              setIsTimerActive(false);
              playSfx('alert');
              vibrate([100, 100, 100]);
              setHeartRateAlert({ active: true, bpm, maxZone });
            }}
          />
        </Suspense>
      ) : SHOW_EXTRAS && activeSubTab === 'connectivity' ? (
        <Suspense fallback={<div className="text-center py-12 text-slate-400">{isEn ? 'Loading Connectivity Hub...' : 'Carregando Central de Conectividade...'}</div>}>
          <ConnectivityHub
            profile={profile}
            onUpdateProfile={onUpdateProfile}
            onSynced={() => {
              if (onAwardPoints) onAwardPoints(25, isEn ? 'Device Sync Completed' : 'Sincronização de Dispositivos Concluída');
            }}
          />
        </Suspense>
      ) : activeSubTab === 'plan' ? (
        <div className="space-y-8 w-full">
          {/* Sync status alert banner */}
          <div className="bg-gradient-to-br from-emerald-500/10 via-teal-500/5 to-slate-900/5 dark:from-emerald-950/40 dark:via-slate-900/60 dark:to-slate-900/80 border border-emerald-500/20 dark:border-emerald-500/30 rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-400 font-bold text-base sm:text-lg">
                  <div className="p-1.5 bg-emerald-500/15 rounded-lg">
                    <Sparkles className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <span>{t('trainer_sync_active', isEn ? 'AI Sync Active' : 'Sincronização de IA Ativa')}</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  {isEn ? (
                    <>
                      Your calisthenics plan has been synced with your{' '}
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{localizeGoal(profile?.goals || 'Emagrecimento', true)}</span> goal and{' '}
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{localizeActivityLevel(profile?.activityLevel || 'Iniciante', true)}</span> activity level.
                    </>
                  ) : (
                    <>
                      Seu plano de calistenia foi sincronizado com seu objetivo de{' '}
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{profile?.goals || 'Emagrecimento'}</span> e nível de atividade{' '}
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{profile?.activityLevel || 'Iniciante'}</span>.
                    </>
                  )}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 w-full sm:w-auto shrink-0">
                <button
                  onClick={() => setIsSummaryModalOpen(true)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" />
                  {isEn ? 'Weekly Summary (PDF / Card)' : 'Resumo Semanal (PDF / Card)'}
                </button>

                <button
                  onClick={handleGenerateWeeklyPlan}
                  disabled={isGeneratingWeekly}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white rounded-xl font-bold text-xs sm:text-sm shadow-md transition-all disabled:opacity-50 active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  {isGeneratingWeekly ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                  )}
                  {isEn ? 'Regenerate with AI' : 'Regerar com IA'}
                </button>
              </div>
            </div>

            {weeklyPlanError && (
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>{weeklyPlanError}</span>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateWeeklyPlan}
                  disabled={isGeneratingWeekly}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shrink-0 transition-all cursor-pointer shadow-xs active:scale-95 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isGeneratingWeekly ? 'animate-spin' : ''}`} />
                  <span>{isEn ? 'Try again' : 'Tentar novamente'}</span>
                </button>
              </div>
            )}

            {/* Structured Insights Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {/* Nutrition focus card */}
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/80 dark:bg-slate-800/80 border border-emerald-500/20 shadow-xs">
                <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5">
                  <Apple className="w-4 h-4" />
                </div>
                <div className="space-y-1 min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    {isEn ? 'Nutrition Guideline' : 'Diretriz Nutricional'}
                  </span>
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
                    {profile?.masterPlan?.nutritionFocus || (isEn
                      ? 'Balanced nutrition tailored to support muscle recovery and ideal calorie intake.'
                      : 'Dieta balanceada e calculada para apoiar sua recuperação muscular e aporte calórico ideal.')}
                  </p>
                </div>
              </div>

              {/* Workout focus card */}
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/80 dark:bg-slate-800/80 border border-blue-500/20 shadow-xs">
                <div className="p-2 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5">
                  <Flame className="w-4 h-4" />
                </div>
                <div className="space-y-1 min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                    {isEn ? 'Calisthenics Focus' : 'Foco da Calistenia'}
                  </span>
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
                    {profile?.masterPlan?.workoutFocus || (isEn
                      ? 'Workouts focused on bodyweight strength progression, neuromuscular activation, and endurance.'
                      : 'Treinos focados em progressão de força corporal, ativação neuromuscular e resistência.')}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Weekly Days List */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {(weeklyPlan ? localizeWorkoutPlan(weeklyPlan, isEn) : null)?.days.map((day, index) => {
              const isSelected = selectedWeeklyDay?.dayKey === day.dayKey;
              return (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                  key={day.dayKey}
                  className={`bg-white dark:bg-slate-800/60 rounded-[28px] border p-6 space-y-5 transition-all shadow-lg hover:shadow-xl ${
                    isSelected 
                      ? 'border-emerald-500 shadow-emerald-500/5 dark:shadow-emerald-500/10' 
                      : 'border-slate-100 dark:border-slate-700/50'
                  }`}
                >
                  <div className="flex justify-between items-start gap-4">
                    <div className="space-y-1">
                      <span className="text-xs font-bold tracking-wider text-emerald-600 dark:text-emerald-400 uppercase">
                        {localizeWeekday(day.dayName, isEn)}
                      </span>
                      <h4 className="font-serif text-xl font-bold text-slate-800 dark:text-slate-100">
                        {day.workoutTitle}
                      </h4>
                    </div>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-200">
                      {localizeIntensity(day.intensity, isEn)}
                    </span>
                  </div>

                  <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                    {day.workoutFocus}
                  </p>

                  {/* AI Synced Nutrition Context */}
                  <div className="bg-amber-500/[0.04] dark:bg-amber-500/[0.08] border border-amber-500/15 rounded-2xl p-4 flex gap-3">
                    <Apple className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                        {isEn ? 'AI Nutrition Context' : 'Contexto Nutricional IA'}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {day.nutritionContext}
                      </p>
                    </div>
                  </div>

                  {/* Exercises List Header */}
                  <div className="space-y-3">
                    <p className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      {isEn ? `Exercise Series (${day.exercises.length})` : `Série de Exercícios (${day.exercises.length})`}
                    </p>
                    <div className="space-y-2.5">
                      {day.exercises.map((ex, exIdx) => (
                        <div key={ex.id || exIdx} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100/50 dark:border-slate-700/20">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                              {ex.name}
                            </p>
                          </div>
                          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded">
                            {ex.duration ? `${ex.duration}s` : ex.reps ? `${ex.reps} ${isEn ? 'reps' : 'repetições'}` : (isEn ? '1 set' : '1 série')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Play Action */}
                  <div className="pt-2">
                    <button
                      onClick={() => startWeeklyDayWorkout(day)}
                      className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl font-bold text-sm shadow-lg shadow-emerald-500/10 hover:shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 active:scale-95"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      {isEn ? 'Train in Simulator' : 'Treinar no Simulador'}
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      ) : activeSubTab === 'calendar' ? (
        <WorkoutCalendarComponent 
          profile={profile} 
          onUpdateProfile={onUpdateProfile} 
          onStartWorkoutDay={startWeeklyDayWorkout}
        />
      ) : (
        <div className="w-full space-y-6">
          {/* Paused Workout Resume Banner */}
          {pausedWorkout && !workout && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-gradient-to-r from-amber-500/15 via-emerald-500/10 to-slate-900/10 dark:from-amber-950/40 dark:via-emerald-950/20 dark:to-slate-900/40 p-6 rounded-[28px] border-2 border-amber-500/40 shadow-xl max-w-2xl mx-auto space-y-4"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-500/30 shrink-0">
                    <Pause className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-full border border-amber-500/20">
                      {isEn ? 'Paused Workout Found' : 'Treino Pausado Encontrado'}
                    </span>
                    <h4 className="font-serif text-lg font-bold text-slate-800 dark:text-white mt-1">
                      {pausedWorkout.workout.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {isEn ? 'Stopped at:' : 'Parou em:'}{' '}
                      <strong className="text-slate-900 dark:text-white">{pausedWorkout.workout.exercises[pausedWorkout.currentExerciseIndex]?.name}</strong>{' '}
                      {isEn
                        ? `(Set ${pausedWorkout.currentExerciseIndex + 1} of ${pausedWorkout.workout.exercises.length} • ${pausedWorkout.timeLeft}s left)`
                        : `(Série ${pausedWorkout.currentExerciseIndex + 1} de ${pausedWorkout.workout.exercises.length} • ${pausedWorkout.timeLeft}s restantes)`}
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleResumePausedWorkout}
                  className="flex-1 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>{isEn ? 'Resume Where You Left Off' : 'Retomar Onde Parou'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDiscardPausedWorkout}
                  className="px-4 py-3.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-300 font-bold text-xs rounded-xl transition-all cursor-pointer"
                >
                  {isEn ? 'Discard' : 'Descartar'}
                </button>
              </div>
            </motion.div>
          )}

          {!workout ? (
            <div className="bg-white/40 dark:bg-slate-800/40 backdrop-blur-xl p-8 md:p-12 rounded-[32px] clay-card md:rounded-[40px] shadow-2xl border border-white/60 dark:border-slate-700/50 text-center space-y-6 md:space-y-8 max-w-2xl mx-auto">
                <div className="w-20 h-20 md:w-24 md:h-24 bg-emerald-100 dark:bg-emerald-900/30 rounded-full flex items-center justify-center mx-auto text-emerald-600">
                   <Dumbbell className="w-10 h-10 md:w-12 md:h-12 animate-bounce" />
                </div>
                <div className="space-y-3 md:space-y-4">
                   <h3 className="font-serif text-2xl md:text-3xl font-medium text-slate-800 dark:text-slate-100">
                     {isEn ? 'Ready to Train?' : 'Pronto para Treinar?'}
                   </h3>
                   <p className="text-slate-500 dark:text-slate-400 text-sm md:text-base leading-relaxed max-w-md mx-auto">
                     {isEn
                       ? 'Start an interactive session! Choose a specific day in the Weekly Plan tab or generate a personalized Smart Workout right now.'
                       : 'Inicie uma sessão interativa! Escolha um dia específico na aba **Plano Semanal** ou gere um Treino Inteligente personalizado agora mesmo.'}
                   </p>
                </div>
                {workoutError && (
                  <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs flex flex-col sm:flex-row items-center justify-between gap-3 max-w-lg mx-auto shadow-xs text-left">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      <span>{workoutError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleStartWorkout}
                      disabled={isGenerating}
                      className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shrink-0 transition-all cursor-pointer shadow-xs active:scale-95 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                      <span>{isEn ? 'Try again' : 'Tentar novamente'}</span>
                    </button>
                  </div>
                )}
                <div className="flex flex-col sm:flex-row gap-4 justify-center">
                  <button
                    onClick={() => setActiveSubTab('plan')}
                    className="px-6 py-4 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-800 dark:text-white rounded-2xl font-bold text-sm transition-all"
                  >
                    {isEn ? 'View Weekly Plan' : 'Ver Plano Semanal'}
                  </button>
                  <button
                     onClick={handleStartWorkout}
                     disabled={isGenerating}
                     className="px-8 py-4 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl font-bold text-sm shadow-xl shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 mx-auto sm:mx-0 cursor-pointer"
                  >
                     {isGenerating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
                     {isGenerating
                       ? (isEn ? 'Generating Workout...' : 'Gerando Treino...')
                       : (isEn ? 'Generate Personalized Smart Workout' : 'Gerar Treino Inteligente Personalizado')}
                  </button>
                </div>
            </div>
      ) : currentExerciseIndex === -2 ? (
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-emerald-500 text-white p-8 md:p-16 rounded-[32px] clay-card md:rounded-[48px] text-center space-y-8 md:space-y-10 shadow-2xl shadow-emerald-500/20 max-w-2xl mx-auto"
        >
            <Trophy className="w-20 h-20 md:w-32 md:h-32 mx-auto animate-bounce" />
            <div className="space-y-3 md:space-y-4">
               <h3 className="text-3xl md:text-4xl font-serif font-bold">{t('trainer_beat_yourself', isEn ? 'Beat your best self!' : 'Vença a si mesma!')}</h3>
               <p className="text-emerald-50 text-base md:text-xl font-medium">
                 {isEn ? "You successfully completed today's workout." : 'Você completou o treino de hoje com sucesso.'}
               </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
               <div className="bg-white/10 p-4 md:p-6 rounded-2xl md:rounded-3xl backdrop-blur-md">
                  <p className="text-[9px] md:text-[10px] font-bold uppercase tracking-widest text-emerald-100">{isEn ? 'Calories' : 'Calorias'}</p>
                  <p className="text-2xl md:text-3xl font-bold font-serif">~{workout.totalCalories}</p>
               </div>
               <div className="bg-white/10 p-4 md:p-6 rounded-2xl md:rounded-3xl backdrop-blur-md">
                  <p className="text-[9px] md:text-[10px] font-bold uppercase tracking-widest text-emerald-100">{isEn ? 'Points' : 'Pontos'}</p>
                  <p className="text-2xl md:text-3xl font-bold font-serif">+150</p>
               </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                 onClick={() => setIsSummaryModalOpen(true)}
                 className="flex-1 py-4 md:py-5 bg-white/20 hover:bg-white/30 text-white rounded-2xl font-bold text-sm md:text-base transition-all flex items-center justify-center gap-2 active:scale-95 border border-white/20"
              >
                 <FileText className="w-5 h-5" />
                 {isEn ? 'Generate Weekly Card / PDF' : 'Gerar Card / PDF Semanal'}
              </button>
              <button
                 onClick={() => setWorkout(null)}
                 className="flex-1 py-4 md:py-5 clay-btn px-6 py-3 font-bold text-base md:text-lg shadow-xl active:scale-95"
              >
                 {isEn ? 'Back to Menu' : 'Voltar ao Menu'}
              </button>
            </div>
        </motion.div>
      ) : (
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-start justify-center">
           {/* Left Column: Avatar and Visuals */}
           <div className="lg:col-span-7 space-y-3 relative w-full">
             {/* Top Action Bar (outside canvas so buttons never cover avatar's head) */}
             <div className="flex flex-wrap items-center justify-between gap-2 w-full">
               <div className="flex flex-wrap items-center gap-2">
                 {currentExercise?.primaryMuscles?.[0] && (
                   <div className="bg-slate-900 border border-emerald-400/40 px-3 py-1.5 rounded-full shadow-md flex items-center gap-1.5">
                     <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                     <span className="text-[10px] md:text-xs font-bold text-white uppercase tracking-wider">
                       {localizeMuscleGroup(currentExercise.primaryMuscles[0], isEn)}
                     </span>
                   </div>
                 )}

                 {/* Estúdio Interativo do Avatar 3D */}
                 <button
                   type="button"
                   onClick={() => {
                     playSfx('tap');
                     vibrate(12);
                     setIsAvatarStudioOpen(true);
                   }}
                   className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] md:text-xs font-bold bg-emerald-950/90 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/40 transition-all cursor-pointer shadow-md active:scale-95"
                   title={isEn ? 'Open 3D Interactive Avatar Studio (Poses, 360° Spin, Muscles)' : 'Abrir Estúdio Interativo do Avatar 3D (Poses, Giro 360°, Músculos)'}
                 >
                   <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                   <span>{isEn ? '3D Avatar Studio' : 'Estúdio do Avatar 3D'}</span>
                 </button>

                 {/* Modo Treino Focado */}
                 <button
                   type="button"
                   onClick={() => {
                     playSfx('tap');
                     vibrate(15);
                     setIsFocusedWorkoutActive(true);
                   }}
                   className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] md:text-xs font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 border border-amber-500/40 transition-all cursor-pointer shadow-md active:scale-95"
                   title={isEn ? 'Enable Focus Workout Mode (Mutes Notifications & Rest Timer)' : 'Ativar Modo Treino Focado (Silencia Notificações & Timer de Descanso)'}
                 >
                   <Zap className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                   <span>{isEn ? 'Focus Workout' : 'Treino Focado'}</span>
                 </button>

                 {/* Detalhes do Exercício NutriAi (Card de Referência) */}
                 <button
                   type="button"
                   onClick={() => {
                     playSfx('tap');
                     vibrate(12);
                     setIsExerciseCardModalOpen(true);
                   }}
                   className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] md:text-xs font-bold bg-[#09152e]/90 hover:bg-[#0c1e42] text-sky-300 border border-sky-500/40 transition-all cursor-pointer shadow-md active:scale-95"
                   title={isEn ? 'Open NutriAI Exercise Details Card' : 'Abrir Card de Detalhes do Exercício NutriAi'}
                 >
                   <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                   <span>{isEn ? 'Exercise Details' : 'Detalhes do Exercício'}</span>
                 </button>
                 <button
                   type="button"
                   onClick={() => {
                     playSfx('tap');
                     vibrate(12);
                     setIsPostureActive(!isPostureActive);
                   }}
                   className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] md:text-xs font-bold ${isPostureActive ? 'bg-red-600 text-white' : 'bg-[#09152e]/90 text-red-300 border border-red-500/40'} transition-all cursor-pointer shadow-md active:scale-95`}
                   title={isEn ? 'Toggle Posture Analysis' : 'Ativar Análise de Postura'}
                 >
                   <Video className="w-3.5 h-3.5" />
                   <span>{isPostureActive ? (isEn ? 'Disable Posture' : 'Desativar Postura') : (isEn ? 'Enable Posture' : 'Ativar Postura')}</span>
                 </button>
               </div>

               {/* Ambient Music Controls */}
               <motion.div
                 initial={{ opacity: 0, x: 12 }}
                 animate={{ opacity: 1, x: 0 }}
                 className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-md p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-md flex items-center gap-2 group shrink-0"
               >
                 <button
                   data-malu-voice-id="Aoede"
                   onClick={toggleBgMusic}
                   title={isBgMusicPlaying ? (isEn ? 'Pause music' : 'Pausar música') : (isEn ? 'Play music' : 'Tocar música')}
                   className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all cursor-pointer ${isBgMusicPlaying ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}
                 >
                   {isBgMusicPlaying ? <Music className="w-4 h-4 animate-pulse" /> : <VolumeX className="w-4 h-4" />}
                 </button>

                 <div className="w-0 group-hover:w-28 overflow-hidden transition-all duration-300 flex items-center gap-2">
                   <div className="h-1 bg-slate-200 dark:bg-slate-800 rounded-full flex-1 relative">
                     <input
                       type="range"
                       min="0"
                       max="1"
                       step="0.01"
                       value={bgMusicVolume}
                       onChange={(e) => setBgMusicVolume(parseFloat(e.target.value))}
                       className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                     />
                     <div
                       className="h-full bg-emerald-500 rounded-full relative"
                       style={{ width: `${bgMusicVolume * 100}%` }}
                     >
                       <div className="absolute right-0 top-1/2 -translate-y-1/2 w-2.5 h-2.5 bg-white border-2 border-emerald-500 rounded-full shadow-md" />
                     </div>
                   </div>
                   <span className="text-[10px] font-mono font-bold text-slate-500 shrink-0">
                     {Math.round(bgMusicVolume * 100)}%
                   </span>
                 </div>
               </motion.div>
             </div>

             {/* Explicit-height 3D Avatar Stage so Canvas never collapses to 0px */}
             <div className="relative w-full h-[460px] sm:h-[520px] md:h-[560px] rounded-[32px] md:rounded-[40px] overflow-hidden bg-slate-950/95 shadow-2xl border border-emerald-500/20">
               <Suspense
                 fallback={
                   <div className="w-full h-full flex items-center justify-center bg-[#0a0e17]">
                     <div className="w-10 h-10 rounded-full border-2 border-emerald-500/30 border-t-emerald-500 animate-spin" />
                   </div>
                 }
               >
                 <div className="w-full h-full">
                   <AvatarAnatomico
                     profile={profile}
                     exercise={activeDetailedExercise}
                     gender={effectiveGender}
                     cameraView={cameraView}
                     isPlaying={true}
                     playbackSpeed={playbackSpeed}
                     realtimeHeartRate={hrSync.heartRate}
                     heartRateSource={hrSync.source}
                     showReferenceControls={true}
                     showOverlayBadges={false}
                     positiveFeedback={showSuccessAnimation}
                     onTogglePlay={(p) => setIsTimerActive(p)}
                   />
                 </div>
               </Suspense>

               {/* Live Posture Analysis Overlay with MediaPipe */}
               {isPostureActive && (
                 <div className="absolute inset-0 z-15 bg-black/85 backdrop-blur-xs flex items-center justify-center rounded-[32px] md:rounded-[40px] overflow-hidden">
                   <PostureAnalyzer
                     exerciseId={currentExercise?.id || activeDetailedExercise?.id || 'squat'}
                     isActive={isPostureActive}
                   />
                 </div>
               )}

               {/* View-specific feedback HUD overlays */}
               <AnimatePresence>
                 {cameraView === 'detail' && (
                   <motion.div
                     initial={{ opacity: 0, y: -8, scale: 0.96 }}
                     animate={{ opacity: 1, y: 0, scale: 1 }}
                     exit={{ opacity: 0, y: -8, scale: 0.96 }}
                     transition={{ duration: 0.25 }}
                     className="absolute bottom-16 left-4 md:left-6 z-20 max-w-[270px] bg-slate-950/90 backdrop-blur-md border border-emerald-500/40 p-2.5 rounded-2xl shadow-xl pointer-events-none"
                   >
                     <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-[10px] uppercase tracking-wider mb-0.5">
                       <Zap className="w-3 h-3 text-emerald-400 animate-pulse" />
                       <span>{isEn ? 'Biomechanical Zoom Active' : 'Zoom Biomecânico Ativo'}</span>
                     </div>
                     <p className="text-[11px] text-slate-200 font-medium leading-snug">
                       {isEn ? 'Focus on' : 'Foco em'}{' '}
                       <strong className="text-emerald-300">
                         {(currentExercise?.primaryMuscles || []).map((m) => localizeMuscleGroup(m, isEn)).join(', ') || (isEn ? 'Target Muscle' : 'Músculo Alvo')}
                       </strong>{' '}
                       {isEn ? 'under constant tension.' : 'sob tensão constante.'}
                     </p>
                   </motion.div>
                 )}

                 {cameraView === 'side' && (
                   <motion.div
                     initial={{ opacity: 0, y: -8, scale: 0.96 }}
                     animate={{ opacity: 1, y: 0, scale: 1 }}
                     exit={{ opacity: 0, y: -8, scale: 0.96 }}
                     transition={{ duration: 0.25 }}
                     className="absolute bottom-16 left-4 md:left-6 z-20 max-w-[270px] bg-slate-950/90 backdrop-blur-md border border-cyan-500/40 p-2.5 rounded-2xl shadow-xl pointer-events-none"
                   >
                     <div className="flex items-center gap-1.5 text-cyan-400 font-bold text-[10px] uppercase tracking-wider mb-0.5">
                       <Compass className="w-3 h-3 text-cyan-400" />
                       <span>{isEn ? 'Sagittal Side View' : 'Visão Lateral Sagital'}</span>
                     </div>
                     <p className="text-[11px] text-slate-200 font-medium leading-snug">
                       {isEn ? 'Check spine alignment, knee tracking, and joint path.' : 'Avalie alinhamento de coluna, joelhos e trajetória articular.'}
                     </p>
                   </motion.div>
                 )}
               </AnimatePresence>
             </div>

             {/* Camera View Perspective Controls (outside canvas below avatar) */}
             <div className="flex justify-center w-full">
               <div className="inline-flex items-center gap-1 p-1 bg-slate-950/90 backdrop-blur-md rounded-2xl border border-slate-700/60 shadow-lg">
                 {([
                   { id: 'front' as const, label: isEn ? 'Front' : 'Frente', icon: Eye, title: isEn ? 'Front View • Symmetry and range of motion' : 'Visão Frontal • Simetria e amplitude' },
                   { id: 'side' as const, label: isEn ? 'Side' : 'Lateral', icon: Compass, title: isEn ? 'Side View • Postural alignment' : 'Visão Lateral • Alinhamento postural' },
                   { id: 'detail' as const, label: isEn ? 'Detail' : 'Detalhe', icon: ZoomIn, title: isEn ? 'Detail Zoom • Muscle under tension' : 'Zoom de Detalhe • Músculo sob tensão' },
                 ]).map(({ id, label, icon: Icon, title }) => {
                   const isSelected = cameraView === id;
                   return (
                     <button
                       key={id}
                       type="button"
                       title={title}
                       onClick={() => {
                         playSfx('tap');
                         vibrate(14);
                         setCameraView(id);
                       }}
                       className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer outline-none select-none ${
                         isSelected
                           ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30 font-black'
                           : 'text-slate-300 hover:text-white hover:bg-slate-800/80 active:scale-98'
                       }`}
                     >
                       <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-slate-400'}`} />
                       <span>{label}</span>
                     </button>
                   );
                 })}
               </div>
             </div>
             
             <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 md:gap-6">
                 <div className="bg-white/40 dark:bg-slate-800/40 p-4 md:p-6 rounded-2xl md:rounded-[28px] border border-white/60 dark:border-slate-700/50 flex items-center justify-between">
                    <div>
                        <p className="text-[9px] md:text-[10px] font-bold text-slate-400 uppercase tracking-widest">{isEn ? 'Progress' : 'Progressos'}</p>
                        <p className="text-xl md:text-2xl font-serif font-bold text-slate-800 dark:text-slate-100">
                           {currentExerciseIndex + 1} {isEn ? 'of' : 'de'} {workout.exercises.length}
                        </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handlePauseWorkoutAndSave}
                        className="px-2.5 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/25 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                        title={isEn ? 'Pause workout and save progress' : 'Pausar treino e salvar progresso'}
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Pause' : 'Pausar'}</span>
                      </button>
                      <div className="w-10 md:w-14 h-1 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden shrink-0">
                         <div 
                           className="h-full bg-emerald-500" 
                           style={{ width: `${((currentExerciseIndex + 1) / workout.exercises.length) * 100}%` }} 
                         />
                      </div>
                    </div>
                 </div>

                 <div className="bg-white/40 dark:bg-slate-800/40 p-4 md:p-6 rounded-2xl md:rounded-[28px] border border-white/60 dark:border-slate-700/50 flex items-center gap-3 md:gap-4">
                    <button
                        data-malu-voice-id="Aoede"
                        onClick={() => currentExercise && playMotivationalMessage(currentExercise.description)}
                        className={`w-10 h-10 md:w-12 md:h-12 rounded-full shrink-0 flex items-center justify-center text-white bg-emerald-500 transition-all ${isPlaying ? 'animate-pulse' : 'hover:scale-105 active:scale-95'}`}
                    >
                        {isPlaying ? <Volume2 className="w-4 h-4 md:w-5 md:h-5" /> : <Info className="w-4 h-4 md:w-5 md:h-5" />}
                    </button>
                    <div className="overflow-hidden">
                        <p className="text-[9px] md:text-[10px] font-bold text-slate-400 uppercase tracking-widest">{isEn ? 'Assistant' : 'Assistente'}</p>
                        <p className="text-xs italic text-slate-600 dark:text-slate-300 truncate md:whitespace-normal">
                          {isEn ? '"Always keep good posture..."' : '"Mantenha sempre a postura..."'}
                        </p>
                    </div>
                 </div>
              </div>
           </div>

           {/* Right Column: Exercise Details & Controls */}
           <div className="lg:col-span-5 space-y-6 w-full max-w-full min-w-0">
              <motion.div 
                key={currentExercise?.id + activeMode}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                className="bg-white/40 dark:bg-slate-800/40 p-5 sm:p-6 md:p-8 rounded-[24px] md:rounded-[32px] clay-card border border-white/60 dark:border-slate-700/50 shadow-xl space-y-6 md:space-y-8 w-full max-w-full overflow-hidden"
              >
                 <div className="flex items-center justify-between">
                    <div className="space-y-1 md:space-y-2">
                        <div className="flex items-center gap-2 text-emerald-500 font-bold uppercase text-[9px] md:text-[10px] tracking-widest">
                          <Zap className="w-3.5 h-3.5" />
                          {activeMode === 'tutorial' ? (isEn ? 'Tutorial Mode' : 'Modo Tutorial') : (isEn ? 'Active Workout' : 'Treino Ativo')}
                        </div>
                        <h3 className="text-2xl sm:text-3xl md:text-4xl font-serif font-bold text-slate-800 dark:text-slate-100">{currentExercise?.name}</h3>
                    </div>
                    
                    {activeMode === 'training' && (() => {
                      const totalDuration = currentExercise?.duration || 45;
                      const progressPercent = Math.max(0, Math.min(100, ((totalDuration - timeLeft) / totalDuration) * 100));
                      const radius = 26;
                      const circumference = 2 * Math.PI * radius;
                      const strokeDashoffset = circumference - (progressPercent / 100) * circumference;
                      return (
                        <div className="relative flex items-center justify-center p-2">
                          <svg className="w-20 h-20 -rotate-90" viewBox="0 0 70 70">
                            <circle
                              cx="35"
                              cy="35"
                              r={radius}
                              stroke="currentColor"
                              strokeWidth="5"
                              className="text-slate-200 dark:text-slate-700 fill-none"
                            />
                            <circle
                              cx="35"
                              cy="35"
                              r={radius}
                              stroke="currentColor"
                              strokeWidth="5"
                              strokeDasharray={circumference}
                              strokeDashoffset={strokeDashoffset}
                              strokeLinecap="round"
                              className="text-emerald-500 fill-none transition-all duration-1000 ease-linear"
                            />
                          </svg>
                          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                            <span className="text-[8px] font-bold text-slate-400 uppercase tracking-widest leading-none">{isEn ? 'Time' : 'Tempo'}</span>
                            <span className="text-base font-mono font-bold text-slate-800 dark:text-slate-100 leading-tight">
                              {timeLeft}s
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                 </div>

                 {activeMode === 'tutorial' ? (
                   <div className="space-y-6 md:space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
                      <div className="flex items-center gap-2 mb-4">
                        {currentExercise?.tutorialSteps?.map((_, i) => (
                          <div 
                            key={i} 
                            className={`h-1 flex-1 rounded-full transition-all ${i <= tutorialStep ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`} 
                          />
                        ))}
                      </div>

                      <div className="space-y-3 md:space-y-4">
                        <h4 className="text-xl md:text-2xl font-serif font-bold text-slate-800 dark:text-slate-100">
                           {currentExercise?.tutorialSteps?.[tutorialStep]?.title}
                        </h4>
                        <p className="text-sm md:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                           {currentExercise?.tutorialSteps?.[tutorialStep]?.description}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-3 md:gap-4">
                         <button
                           onClick={() => setPlaybackSpeed(playbackSpeed === 1 ? 0.5 : 1)}
                           className={`p-3 md:p-4 rounded-xl md:rounded-2xl border font-bold text-xs md:text-sm flex items-center justify-center gap-2 transition-all ${
                             playbackSpeed === 0.5 ? 'bg-amber-500/10 border-amber-500 text-amber-600' : 'bg-white/50 border-slate-200 text-slate-600'
                           }`}
                         >
                           <Clock className="w-3.5 h-3.5 md:w-4 md:h-4" />
                           {playbackSpeed === 0.5 ? '0.5x' : '1x'}
                         </button>
                         <button
                           onClick={() => setShowWrongMode(!showWrongMode)}
                           className={`p-3 md:p-4 rounded-xl md:rounded-2xl border font-bold text-xs md:text-sm flex items-center justify-center gap-2 transition-all ${
                              showWrongMode ? 'bg-red-500/10 border-red-500 text-red-600' : 'bg-white/50 border-slate-200 text-slate-600'
                           }`}
                         >
                           <Info className="w-3.5 h-3.5 md:w-4 md:h-4" />
                           {isEn ? 'Form Fixes' : 'Ajustes'}
                         </button>
                      </div>

                      {showWrongMode && (
                        <motion.div 
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-4 bg-red-50 dark:bg-red-900/10 rounded-xl md:rounded-2xl border border-red-100 dark:border-red-900/30"
                        >
                           <p className="text-[10px] font-bold text-red-600 uppercase mb-2">{isEn ? '❌ Avoid:' : '❌ Evite:'}</p>
                           {currentExercise?.commonErrors?.map((err, i) => (
                             <div key={i} className="mb-2 last:mb-0">
                               <p className="text-xs md:text-sm font-medium text-slate-700 dark:text-slate-300">"{err.error}"</p>
                               <p className="text-[10px] md:text-xs text-emerald-600 font-bold mt-1">✅ {isEn ? 'Fix:' : 'Correção:'} {err.fix}</p>
                             </div>
                           ))}
                        </motion.div>
                      )}

                      <div className="flex gap-3 md:gap-4 pt-2 md:pt-4">
                         {tutorialStep < (currentExercise?.tutorialSteps?.length || 0) - 1 ? (
                           <button
                             onClick={nextTutorialStep}
                             className="flex-1 py-4 md:py-5 clay-primary px-6 py-3 md:rounded-2xl font-bold flex items-center justify-center gap-2 shadow-lg active:scale-95 text-sm md:text-base text-white"
                           >
                              {isEn ? 'Next' : 'Próximo'}
                              <ChevronRight className="w-4 h-4 md:w-5 md:h-5" />
                           </button>
                         ) : (
                           <button
                             onClick={startExercise}
                             className="flex-1 py-4 md:py-5 bg-slate-900 text-white rounded-xl md:rounded-2xl font-bold flex items-center justify-center gap-2 shadow-lg active:scale-95 text-sm md:text-base"
                           >
                              {isEn ? 'Train Now' : 'Treinar Agora'}
                              <Play className="w-4 h-4 md:w-5 md:h-5 fill-current" />
                           </button>
                         )}
                         <button
                           onClick={() => setTutorialStep(0)}
                           className="p-4 md:p-5 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200 rounded-xl md:rounded-2xl active:scale-95"
                         >
                            <RefreshCw className="w-5 h-5 md:w-6 md:h-6" />
                         </button>
                      </div>
                   </div>
                 ) : (
                   <div className="space-y-6 md:space-y-8 animate-in fade-in slide-in-from-right-4 duration-500">
                     <div className="flex gap-3 md:gap-4">
                        <div className="px-3 py-1.5 md:px-4 md:py-2 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 rounded-lg md:rounded-xl text-[10px] md:text-xs font-bold">
                           {localizeDifficulty(currentExercise?.difficulty, isEn)}
                        </div>
                        <div className="px-3 py-1.5 md:px-4 md:py-2 bg-blue-100 dark:bg-blue-900/30 text-blue-600 rounded-lg md:rounded-xl text-[10px] md:text-xs font-bold">
                           {currentExercise?.reps ? `${currentExercise.reps} Reps` : `${currentExercise?.duration}s`}
                        </div>
                     </div>

                     <div className="space-y-3 md:space-y-4">
                        <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('trainer_activated_muscles', isEn ? 'Activated Muscles:' : 'Músculos Ativados:')}</h4>
                        <div className="flex flex-wrap gap-2">
                           {currentExercise?.muscleGroups.map(m => (
                             <span key={m} className="px-2.5 py-1 md:px-3 md:py-1 bg-white/60 dark:bg-slate-700 rounded-full text-[10px] md:text-xs text-slate-600 dark:text-slate-300 border border-slate-200/50 dark:border-slate-600/50">
                                {localizeMuscleGroup(m, isEn)}
                             </span>
                           ))}
                        </div>
                     </div>

                     <div className="pt-4 md:pt-8 space-y-4 w-full max-w-full">
                        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full">
                           {!isTimerActive ? (
                             <button
                               onClick={startExercise}
                               className="flex-1 min-w-[140px] px-4 py-3.5 md:py-4 bg-emerald-500 text-white hover:bg-emerald-600 rounded-xl md:rounded-2xl font-bold text-sm sm:text-base shadow-xl shadow-emerald-500/20 transition-all flex items-center justify-center gap-2 active:scale-95 cursor-pointer"
                             >
                               <Play className="w-5 h-5 fill-current shrink-0" />
                               <span>{isEn ? 'Start' : 'Começar'}</span>
                             </button>
                           ) : (
                             <button
                               onClick={handlePauseWorkoutAndSave}
                               className="flex-1 min-w-[140px] px-4 py-3.5 md:py-4 bg-amber-500 hover:bg-amber-600 text-white rounded-xl md:rounded-2xl font-bold text-sm sm:text-base shadow-xl shadow-amber-500/20 transition-all flex items-center justify-center gap-2 active:scale-95 cursor-pointer"
                             >
                               <Pause className="w-5 h-5 fill-current shrink-0" />
                               <span>{isEn ? 'Pause' : 'Pausar'}</span>
                             </button>
                           )}

                           <button
                             onClick={handleExerciseSuccess}
                             className="flex-1 min-w-[170px] px-4 py-3.5 md:py-4 bg-emerald-600 text-white rounded-xl md:rounded-2xl font-bold text-xs sm:text-sm hover:bg-emerald-700 active:bg-emerald-800 transition-all flex items-center justify-center gap-2 cursor-pointer"
                             title={isEn ? 'Complete movement' : 'Concluir o movimento'}
                           >
                              <CheckCircle2 className="w-5 h-5 shrink-0" />
                              <span>{isEn ? 'Complete Movement' : 'Concluir o movimento'}</span>
                           </button>

                           <div className="flex items-center gap-2 w-full sm:w-auto">
                             <button
                               onClick={startTutorial}
                               className="flex-1 sm:flex-none px-4 py-3 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl md:rounded-2xl font-bold text-xs sm:text-sm active:bg-slate-200 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                               title={isEn ? 'View Tutorial' : 'Ver Tutorial'}
                             >
                                <Info className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                                <span>Tutorial</span>
                             </button>

                             <button
                               onClick={nextExercise}
                               className="flex-1 sm:flex-none px-4 py-3 bg-slate-200 dark:bg-slate-600 text-slate-800 dark:text-white rounded-xl md:rounded-2xl font-bold text-xs sm:text-sm active:bg-slate-300 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                               title={isEn ? 'Skip' : 'Pular'}
                             >
                                <SkipForward className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                                <span>{isEn ? 'Skip' : 'Pular'}</span>
                             </button>
                           </div>
                        </div>

                        {/* Dedicated Pausar Treino Button */}
                        <button
                          type="button"
                          onClick={handlePauseWorkoutAndSave}
                          className="w-full py-3.5 px-4 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-xs sm:text-sm rounded-xl md:rounded-2xl border border-amber-500/30 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm active:scale-95"
                          title={isEn ? 'Pause Workout and Save State' : 'Pausar Treino e Salvar Estado'}
                        >
                          <Pause className="w-4 h-4 text-amber-500" />
                          <span>{isEn ? 'Pause Workout (Save Progress Locally)' : 'Pausar Treino (Salvar Estado no Navegador)'}</span>
                        </button>

                        {/* Toast Notification when Paused */}
                        {showPauseToast && (
                          <motion.div
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -5 }}
                            className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center justify-between shadow-sm"
                          >
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="w-4 h-4 text-amber-500 shrink-0" />
                              <span>
                                {isEn
                                  ? `Workout paused! Set ${currentExerciseIndex + 1} and timer saved locally.`
                                  : `Treino pausado! Série ${currentExerciseIndex + 1} e tempo salvos no localStorage.`}
                              </span>
                            </div>
                          </motion.div>
                        )}
                     </div>
                   </div>
                 )}
              </motion.div>

              <button
                type="button"
                data-malu-voice-id="Aoede"
                onClick={handlePlayAudioTips}
                disabled={isGenerating}
                className={`w-full bg-gradient-to-r ${isSpeakingTips ? 'from-amber-500/15 via-amber-500/5' : 'from-emerald-500/15 via-emerald-500/5'} to-transparent dark:from-emerald-500/25 dark:via-emerald-500/10 border ${isSpeakingTips ? 'border-amber-500/30' : 'border-emerald-500/20'} p-5 rounded-[24px] hover:rounded-[28px] flex items-center justify-between hover:border-emerald-500/40 hover:scale-[1.01] transition-all group active:scale-95 text-left`}
              >
                <div className="flex items-center gap-4 min-w-0 flex-1 mr-2">
                  <div className={`w-12 h-12 rounded-2xl shrink-0 ${isSpeakingTips ? 'bg-amber-500 text-white' : 'bg-emerald-500 text-white'} flex items-center justify-center shadow-lg ${isSpeakingTips ? 'shadow-amber-500/30' : 'shadow-emerald-500/30'} group-hover:scale-110 transition-transform`}>
                    {isSpeakingTips ? (
                      <Pause className="w-5 h-5 fill-current animate-pulse" />
                    ) : (
                      <Volume2 className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-serif text-sm sm:text-base md:text-lg font-bold text-slate-800 dark:text-slate-100 flex flex-wrap items-center gap-1.5 md:gap-2 leading-tight">
                      <span>{isSpeakingTips ? (isEn ? 'Pause Voice Tips' : 'Pausar Dicas por Voz') : (isEn ? 'AI Voice Execution Tips' : 'Dicas de Execução por Voz (IA)')}</span>
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] font-medium ${isSpeakingTips ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'}`}>
                        {isSpeakingTips ? (isEn ? 'Playing' : 'Tocando') : 'Premium'}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-snug break-words">
                      {isSpeakingTips
                        ? (isEn ? 'Click to pause audio playback' : 'Clique para pausar a reprodução do áudio')
                        : (isEn ? 'Hear how to perform, breathe, and avoid common mistakes' : 'Ouça como executar, respirar e evitar erros comuns')}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 group-hover:translate-x-1 transition-transform" />
              </button>

              <div className="bg-emerald-50 dark:bg-emerald-900/10 p-5 md:p-6 rounded-[24px] md:rounded-[28px] border border-emerald-100 dark:border-emerald-800/30 space-y-2 md:space-y-3">
                 <div className="flex items-center gap-2 font-serif text-base md:text-lg text-emerald-800 dark:text-emerald-400">
                    <Sparkles className="w-4 h-4 md:w-5 md:h-5" />
                    {isEn ? 'AI Benefit' : 'Benefício IA'}
                 </div>
                 <p className="text-xs md:text-sm text-slate-600 dark:text-slate-300 leading-relaxed italic">
                    "{currentExercise?.benefits}"
                 </p>
              </div>
           </div>
        </div>
      )}
        </div>
      )}

      <AnimatePresence>
        {showSuccessAnimation && (
           <motion.div
             initial={{ opacity: 0 }}
             animate={{ opacity: 1 }}
             exit={{ opacity: 0 }}
             className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex flex-col items-center justify-center p-4 lg:p-0"
           >
             <motion.div 
               initial={{ scale: 0.8, y: 50 }}
               animate={{ scale: 1, y: 0 }}
               exit={{ scale: 0.8, y: 50 }}
               className="bg-white dark:bg-slate-900 p-8 md:p-12 rounded-[32px] md:rounded-[48px] shadow-2xl space-y-6 md:space-y-8 w-full max-w-md mx-auto text-center relative overflow-hidden"
             >
                <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/20 to-transparent pointer-events-none" />
                <Sparkles className="w-12 h-12 md:w-16 md:h-16 text-emerald-500 mx-auto animate-pulse" />
                <div className="relative z-10">
                   <h3 className="text-3xl md:text-4xl font-serif font-bold text-slate-800 dark:text-white mb-2">
                     {isEn ? 'Exceptional!' : 'Excepcional!'}
                   </h3>
                   <p className="text-slate-500 dark:text-slate-400 font-medium">{t('trainer_perfect_execution', isEn ? 'Look at that perfect execution.' : 'Olha só como a execução foi perfeita.')}</p>
                </div>
                
                <div className="relative w-full aspect-square rounded-[24px] overflow-hidden border border-emerald-100 dark:border-emerald-800/50 shadow-inner bg-slate-50 dark:bg-slate-800">
                   <div className="absolute inset-x-0 bottom-0 top-auto z-10 pointers-events-none" style={{height: '40%', background: 'linear-gradient(to top, rgba(16,185,129,0.15), transparent)'}}></div>
                   <AvatarAnatomico 
                     profile={profile}
                     exercise={activeDetailedExercise} 
                     gender={effectiveGender}
                     cameraView="front"
                     isPlaying={true}
                     playbackSpeed={1.5}
                     showReferenceControls={true}
                     showOverlayBadges={false}
                     positiveFeedback={true}
                     motivationalSmile={1.0}
                   />
                </div>
             </motion.div>
           </motion.div>
        )}
      </AnimatePresence>

      {/* Weekly Workout Summary Report Modal (Card Compartilhável & PDF) */}
      <WorkoutSummaryReportModal 
        profile={profile}
        isOpen={isSummaryModalOpen}
        onClose={() => setIsSummaryModalOpen(false)}
      />

      {/* NutriAi Exercise Details Modal (Matching Reference Image) */}
      <Suspense fallback={null}>
        <ExerciseDetailsModal
          isOpen={isExerciseCardModalOpen}
          onClose={() => setIsExerciseCardModalOpen(false)}
          exercise={activeDetailedExercise}
          profile={profile}
        />
        <InteractiveAvatarStudioModal
          isOpen={isAvatarStudioOpen}
          onClose={() => setIsAvatarStudioOpen(false)}
          profile={profile}
          onUpdateProfile={onUpdateProfile}
          initialExerciseId={activeDetailedExercise?.id || 'seated-lateral-raises'}
        />
      </Suspense>

      {/* MODO TREINO FOCADO (FULLSCREEN INTERACTIVE WORKOUT MODE WITH REST TIMER & NOTIFICATION MUTE) */}
      <AnimatePresence>
        {isFocusedWorkoutActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#070A0F] text-white p-6 md:p-10 flex flex-col justify-between overflow-y-auto"
          >
            {/* Top Bar */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <Zap className="w-6 h-6 animate-pulse" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase tracking-wider border border-emerald-500/30">
                      {isEn ? 'Focus Workout Mode Active' : 'Modo Treino Focado Ativo'}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-purple-500/20 text-purple-300 text-[10px] font-bold uppercase tracking-wider border border-purple-500/30">
                      {isEn ? 'Notifications Muted 🔕' : 'Notificações Silenciadas 🔕'}
                    </span>
                  </div>
                  <h2 className="text-xl md:text-2xl font-black font-display text-white mt-1">
                    {workout?.title || (isEn ? 'Workout Session' : 'Sessão de Treino')}
                  </h2>
                </div>
              </div>

              <button
                onClick={() => {
                  playSfx('tap');
                  vibrate(10);
                  setIsFocusedWorkoutActive(false);
                }}
                className="px-5 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm transition-all cursor-pointer border border-slate-700"
              >
                {isEn ? 'Exit Focus Mode ✕' : 'Sair do Modo Foco ✕'}
              </button>
            </div>

            {/* Main Content: Active Exercise & Rest Timer */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center py-6">
              {/* Exercise Details */}
              <div className="lg:col-span-7 space-y-6">
                <div className="bg-slate-900/90 border border-emerald-500/30 p-6 md:p-8 rounded-[32px] space-y-4 shadow-2xl relative overflow-hidden">
                  <div className="absolute top-0 right-0 w-48 h-48 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-400 uppercase tracking-widest">
                      {isEn
                        ? `Exercise ${currentExerciseIndex + 1} of ${workout?.exercises.length || 0}`
                        : `Exercício ${currentExerciseIndex + 1} de ${workout?.exercises.length || 0}`}
                    </span>
                    <span className="px-3 py-1 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-bold font-mono">
                      {currentExercise?.duration
                        ? `${currentExercise.duration}s`
                        : currentExercise?.reps
                        ? `${currentExercise.reps} ${isEn ? 'Reps' : 'Repetições'}`
                        : (isEn ? 'Active' : 'Ativo')}
                    </span>
                  </div>

                  <h1 className="text-3xl md:text-4xl font-black font-display text-white">
                    {currentExercise?.name || (isEn ? 'Current Exercise' : 'Exercício Atual')}
                  </h1>

                  <p className="text-sm md:text-base text-slate-300 leading-relaxed">
                    {currentExercise?.description || activeDetailedExercise?.description}
                  </p>

                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                      {isEn ? 'Key Instructions:' : 'Instruções Principais:'}
                    </span>
                    <ul className="text-xs md:text-sm text-slate-300 list-disc list-inside space-y-1">
                      {currentExercise?.instructions?.map((ins, idx) => (
                        <li key={idx}>{ins}</li>
                      )) || <li>{isEn ? 'Keep your posture aligned and breathe steadily.' : 'Mantenha a postura alinhada e respiração controlada.'}</li>}
                    </ul>
                  </div>
                </div>

                {/* Navigation Buttons */}
                <div className="flex items-center gap-4">
                  <button
                    onClick={() => {
                      playSfx('tap');
                      vibrate(10);
                      if (currentExerciseIndex > 0) setCurrentExerciseIndex(prev => prev - 1);
                    }}
                    disabled={currentExerciseIndex <= 0}
                    className="flex-1 py-4 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white font-bold rounded-2xl transition-all cursor-pointer"
                  >
                    {isEn ? '← Previous Exercise' : '← Exercício Anterior'}
                  </button>
                  <button
                    onClick={() => {
                      playSfx('success');
                      vibrate(20);
                      if (workout && currentExerciseIndex < workout.exercises.length - 1) {
                        setCurrentExerciseIndex(prev => prev + 1);
                        setRestTimeLeft(60);
                        setIsRestTimerRunning(true);
                      } else {
                        setIsFocusedWorkoutActive(false);
                        setCurrentExerciseIndex(-2);
                      }
                    }}
                    className="flex-1 py-4 bg-emerald-500 hover:bg-emerald-600 text-white font-bold rounded-2xl transition-all cursor-pointer shadow-lg shadow-emerald-500/30"
                  >
                    {isEn ? 'Complete & Next ⚡' : 'Concluir & Próximo ⚡'}
                  </button>
                </div>
              </div>

              {/* Integrated Rest Timer Column */}
              <div className="lg:col-span-5 flex flex-col items-center justify-center bg-slate-900/90 border border-slate-800 p-8 rounded-[32px] space-y-6 shadow-xl">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-400 uppercase tracking-widest">
                  <Clock className="w-4 h-4" />
                  <span>{isEn ? 'Integrated Rest Timer' : 'Timer de Descanso Integrado'}</span>
                </div>

                <div className="relative w-48 h-48 rounded-full border-4 border-emerald-500/30 flex flex-col items-center justify-center bg-slate-950/80 shadow-inner">
                  <span className="text-4xl md:text-5xl font-black font-mono text-emerald-400">
                    {Math.floor(restTimeLeft / 60)}:{String(restTimeLeft % 60).padStart(2, '0')}
                  </span>
                  <span className="text-[11px] text-slate-400 uppercase tracking-widest mt-1">
                    {isRestTimerRunning ? (isEn ? 'Resting...' : 'Descansando...') : (isEn ? 'Paused' : 'Pausado')}
                  </span>
                </div>

                {/* Presets */}
                <div className="flex flex-wrap gap-2 justify-center">
                  {[30, 45, 60, 90].map(sec => (
                    <button
                      key={sec}
                      onClick={() => {
                        playSfx('tap');
                        setRestSeconds(sec);
                        setRestTimeLeft(sec);
                        setIsRestTimerRunning(true);
                      }}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        restSeconds === sec
                          ? 'bg-emerald-500 text-white shadow-md'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>

                {/* Timer Controls */}
                <div className="flex items-center gap-3 w-full">
                  <button
                    onClick={() => {
                      playSfx('tap');
                      setIsRestTimerRunning(!isRestTimerRunning);
                    }}
                    className={`flex-1 py-3 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                      isRestTimerRunning ? 'bg-amber-500 hover:bg-amber-600 text-white' : 'bg-emerald-500 hover:bg-emerald-600 text-white'
                    }`}
                  >
                    {isRestTimerRunning ? (isEn ? 'Pause Rest' : 'Pausar Descanso') : (isEn ? 'Start Rest' : 'Iniciar Descanso')}
                  </button>
                  <button
                    onClick={() => {
                      playSfx('tap');
                      setIsRestTimerRunning(false);
                      setRestTimeLeft(restSeconds);
                    }}
                    className="px-4 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl transition-all cursor-pointer"
                  >
                    {isEn ? 'Reset' : 'Reiniciar'}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Heart Rate Alert Modal */}
      {heartRateAlert?.active && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300">
          <div className="bg-slate-900 border-2 border-rose-500/80 text-white max-w-md w-full p-6 sm:p-8 rounded-3xl shadow-2xl space-y-6 text-center relative overflow-hidden">
            <div className="absolute inset-0 bg-rose-500/10 animate-pulse pointer-events-none" />
            <div className="w-16 h-16 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto border border-rose-500/40">
              <ShieldAlert className="w-8 h-8 animate-bounce" />
            </div>
            <div className="space-y-2">
              <span className="text-[10px] font-bold tracking-widest uppercase text-rose-400 bg-rose-500/10 px-3 py-1 rounded-full border border-rose-500/30">
                {isEn ? 'Heart Rate Alert' : 'Alerta de Frequência Cardíaca'}
              </span>
              <h3 className="font-serif text-2xl font-bold">{isEn ? 'Lower the Intensity!' : 'Reduza a Intensidade!'}</h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {isEn ? (
                  <>
                    Your heart rate reached <strong className="text-rose-400 font-mono text-base">{heartRateAlert.bpm} BPM</strong> (above your target of <strong className="text-white">{heartRateAlert.maxZone} BPM</strong>). Malu paused the demo and recommends taking a deep breath and resting for a moment.
                  </>
                ) : (
                  <>
                    Seus batimentos atingiram <strong className="text-rose-400 font-mono text-base">{heartRateAlert.bpm} BPM</strong> (acima da meta de <strong className="text-white">{heartRateAlert.maxZone} BPM</strong>). A Malu pausou a demonstração e sugere que você respire fundo e descanse por alguns instantes.
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                setHeartRateAlert(null);
              }}
              className="w-full py-3.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-2xl shadow-lg shadow-rose-600/30 transition-all cursor-pointer"
            >
              {isEn ? 'Understood & Slow Down' : 'Compreendido & Desacelerar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
