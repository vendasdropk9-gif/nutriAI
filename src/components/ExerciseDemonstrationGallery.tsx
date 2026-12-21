import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Sparkles, Volume2, Activity, Dumbbell, Flame, CheckCircle2, ChevronRight, Video, Zap } from 'lucide-react';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, stopSpeech } from '../lib/speech';
import { UserProfile, Exercise } from '../types';
import avatarMaleSquat from '../assets/images/avatar_male_squat_1790881954417.jpg';
import avatarFemaleSquat from '../assets/images/avatar_female_squat_1790881967238.jpg';
import avatarMaleCurl from '../assets/images/avatar_male_curl_1790881979757.jpg';
import avatarFemaleCurl from '../assets/images/avatar_female_curl_1790881993449.jpg';
import avatarMalePlank from '../assets/images/avatar_male_plank_1790882008420.jpg';
import avatarFemalePlank from '../assets/images/avatar_female_plank_1790882021034.jpg';

interface GalleryExercise {
  id: string;
  name: string;
  category: 'lower' | 'upper' | 'core' | 'cardio';
  categoryLabel: string;
  imageMale: string;
  imageFemale: string;
  description: string;
  primaryMuscles: string[];
  repsOrDuration: string;
  audioPrompt: string;
  animationType: 'squat' | 'pushup' | 'curl' | 'plank' | 'lunge' | 'cardio';
}

const GALLERY_EXERCISES: GalleryExercise[] = [
  {
    id: 'agachamento-livre',
    name: 'Agachamento Livre',
    category: 'lower',
    categoryLabel: 'Membros Inferiores',
    imageMale: avatarMaleSquat,
    imageFemale: avatarFemaleSquat,
    description: 'Movimento fundamental para fortalecimento de quadríceps, glúteos e estabilidade lombar com ativação completa do core.',
    primaryMuscles: ['Quadríceps', 'Glúteos', 'Abdômen'],
    repsOrDuration: '15 Repetições',
    audioPrompt: 'Agachamento livre. Mantenha os pés na largura dos ombros, coluna reta, e desça o quadril como se fosse sentar em uma cadeira invisível.',
    animationType: 'squat'
  },
  {
    id: 'flexao-braco',
    name: 'Flexões de Braço',
    category: 'upper',
    categoryLabel: 'Membros Superiores',
    imageMale: avatarMalePlank,
    imageFemale: avatarFemalePlank,
    description: 'Excelente para desenvolvimento do peitoral, tríceps e estabilização escapular e abdominal.',
    primaryMuscles: ['Peitoral', 'Tríceps', 'Ombros'],
    repsOrDuration: '12 Repetições',
    audioPrompt: 'Flexões de braço. Alinhe as mãos abaixo dos ombros, mantenha o corpo em prancha rígida e desça o peito próximo ao solo.',
    animationType: 'pushup'
  },
  {
    id: 'rosca-direta',
    name: 'Rosca Direta',
    category: 'upper',
    categoryLabel: 'Membros Superiores',
    imageMale: avatarMaleCurl,
    imageFemale: avatarFemaleCurl,
    description: 'Focado no desenvolvimento e tônus dos bíceps e antebraços com controle total da postura.',
    primaryMuscles: ['Bíceps', 'Antebraço'],
    repsOrDuration: '12 Repetições',
    audioPrompt: 'Rosca direta. Mantenha os cotovelos fixos ao lado do tronco, contraia o bíceps subindo o peso de forma controlada.',
    animationType: 'curl'
  },
  {
    id: 'prancha-isometrica',
    name: 'Prancha Isométrica',
    category: 'core',
    categoryLabel: 'Core & Abdômen',
    imageMale: avatarMalePlank,
    imageFemale: avatarFemalePlank,
    description: 'Isometria máxima para fortalecimento profundo do abdômen transverso, oblíquos e estabilização lombar.',
    primaryMuscles: ['Abdômen', 'Abdômen', 'Lombar'],
    repsOrDuration: '45 Segundos',
    audioPrompt: 'Prancha isométrica. Apoie os antebraços no solo, contraia glúteos e abdômen, mantendo o corpo perfeitamente alinhado.',
    animationType: 'plank'
  },
  {
    id: 'afundos-alternados',
    name: 'Afundos Alternados',
    category: 'lower',
    categoryLabel: 'Membros Inferiores',
    imageMale: avatarMaleSquat,
    imageFemale: avatarFemaleSquat,
    description: 'Trabalho unilateral de pernas para correção de assimetrias, equilíbrio e potência nos glúteos.',
    primaryMuscles: ['Quadríceps', 'Glúteos', 'Isquiotibiais'],
    repsOrDuration: '12 Repetições',
    audioPrompt: 'Afundos alternados. Dê um passo à frente, desça o joelho de trás quase encostando no chão e empurre de volta à posição inicial.',
    animationType: 'lunge'
  },
  {
    id: 'polichinelos',
    name: 'Polichinelos',
    category: 'cardio',
    categoryLabel: 'Cardio & Resistência',
    imageMale: avatarMaleCurl,
    imageFemale: avatarFemaleCurl,
    description: 'Ativação cardiovascular rápida, aumento da frequência cardíaca e queima calórica dinâmica.',
    primaryMuscles: ['Cardio', 'Pernas', 'Ombros'],
    repsOrDuration: '60 Segundos',
    audioPrompt: 'Polichinelos. Salte abrindo braços e pernas simultaneamente, mantendo o ritmo constante e a respiração fluida.',
    animationType: 'cardio'
  }
];

interface ExerciseDemonstrationGalleryProps {
  profile: UserProfile | null;
  onSelectExerciseToTrain?: (exercise: Exercise) => void;
}

export const ExerciseDemonstrationGallery: React.FC<ExerciseDemonstrationGalleryProps> = ({
  profile,
  onSelectExerciseToTrain
}) => {
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'lower' | 'upper' | 'core' | 'cardio'>('all');
  const [activeGalleryItem, setActiveGalleryItem] = useState<GalleryExercise>(GALLERY_EXERCISES[0]);
  const [isSpeakingItem, setIsSpeakingItem] = useState<string | null>(null);

  const effectiveGender = profile?.gender === 'female' ? 'female' : 'male';

  const filteredExercises = GALLERY_EXERCISES.filter(ex => {
    if (selectedFilter === 'all') return true;
    return ex.category === selectedFilter;
  });

  const handlePlayVoice = async (item: GalleryExercise) => {
    playSfx('tap');
    vibrate(15);

    if (isSpeakingItem === item.id) {
      stopSpeech();
      setIsSpeakingItem(null);
      return;
    }

    setIsSpeakingItem(item.id);
    try {
      await speak(item.audioPrompt, {
        voice: 'Aoede',
        onEnded: () => setIsSpeakingItem(null),
        onError: () => setIsSpeakingItem(null)
      });
    } catch (e) {
      console.error(e);
      setIsSpeakingItem(null);
    }
  };

  const handleStartExercise = (item: GalleryExercise) => {
    playSfx('success');
    vibrate(25);
    if (onSelectExerciseToTrain) {
      const isDuration = item.repsOrDuration.includes('Segundos');
      onSelectExerciseToTrain({
        id: `gallery-${item.id}-${crypto.randomUUID()}`,
        name: item.name,
        description: item.description,
        difficulty: 'Iniciante',
        muscleGroups: item.primaryMuscles,
        primaryMuscles: [item.category],
        reps: isDuration ? undefined : 15,
        duration: isDuration ? 45 : undefined,
        instructions: [
          item.audioPrompt,
          'Mantenha a postura controlada e a respiração rítmica.',
          'Concentre-se na contração do grupo muscular principal.'
        ],
        benefits: item.description,
        tutorialSteps: [
          { title: 'Posição Inicial', description: 'Postura firme e alinhamento corporal.', animationState: 'tutorial', cameraView: 'front' },
          { title: 'Execução', description: 'Movimento fluido com foco na biomecânica.', animationState: 'executing', cameraView: 'side' }
        ],
        commonErrors: [
          { error: 'Pressa na execução', fix: 'Mantenha o tempo sob tensão lento e seguro.' }
        ]
      });
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto space-y-8 animate-in fade-in duration-500 py-4">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-900/90 via-slate-900 to-slate-900 p-6 sm:p-8 rounded-3xl border border-emerald-500/30 text-white shadow-2xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold">
            <Video className="w-3.5 h-3.5 animate-pulse text-emerald-400" />
            <span>Galeria de Demonstração em Loop (Framer Motion)</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight">
            Movimentos Biomecânicos & Animações Guiadas
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Selecione qualquer exercício para visualizar a animação em loop de alta precisão com o avatar {effectiveGender === 'female' ? 'feminino' : 'masculino'} (voz Aoede), destaque de ativação muscular e orientações em tempo real.
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center justify-center gap-2 overflow-x-auto no-scrollbar py-1">
        {[
          { id: 'all', label: 'Todos os Exercícios' },
          { id: 'lower', label: 'Membros Inferiores' },
          { id: 'upper', label: 'Membros Superiores' },
          { id: 'core', label: 'Core & Abdômen' },
          { id: 'cardio', label: 'Cardio' }
        ].map(cat => (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              playSfx('tap');
              vibrate(10);
              setSelectedFilter(cat.id as any);
            }}
            className={`px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap border ${
              selectedFilter === cat.id
                ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/30'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Featured Active Demo Showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl">
        {/* Animated Avatar Box with Framer Motion loop */}
        <div className="lg:col-span-6 flex flex-col items-center justify-center relative">
          <div className="w-full max-w-[380px] h-[380px] sm:h-[420px] rounded-3xl overflow-hidden bg-gradient-to-b from-slate-900 to-[#070d1e] border-2 border-emerald-500/40 relative shadow-2xl flex items-center justify-center group">
            {/* Background Glow */}
            <div className="absolute inset-0 bg-emerald-500/10 animate-pulse pointer-events-none" />

            {/* Framer Motion Loop Animation simulating exercise action */}
            <motion.div
              animate={
                activeGalleryItem.animationType === 'squat'
                  ? { y: [0, 20, 0], scale: [1, 0.96, 1] }
                  : activeGalleryItem.animationType === 'pushup'
                  ? { y: [0, 15, 0], scale: [1, 0.98, 1] }
                  : activeGalleryItem.animationType === 'curl'
                  ? { rotate: [0, 3, -3, 0], scale: [1, 1.02, 1] }
                  : { scale: [1, 1.04, 1], y: [0, -5, 0] }
              }
              transition={{
                duration: 2.2,
                repeat: Infinity,
                ease: 'easeInOut'
              }}
              className="w-full h-full relative flex items-center justify-center p-4"
            >
              <img
                src={effectiveGender === 'female' ? activeGalleryItem.imageFemale : activeGalleryItem.imageMale}
                alt={activeGalleryItem.name}
                className="w-full h-full object-cover rounded-2xl shadow-lg border border-emerald-500/30"
              />
            </motion.div>

            {/* Floating Badge Overlay */}
            <div className="absolute top-4 left-4 px-3 py-1.5 rounded-full bg-slate-900/80 backdrop-blur-md border border-emerald-500/40 text-emerald-400 text-xs font-bold flex items-center gap-1.5 shadow-lg">
              <Activity className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
              <span>Loop Ativo (Aoede Voice)</span>
            </div>

            {/* Muscle Activation Glow Indicators */}
            <div className="absolute bottom-4 right-4 bg-slate-900/80 backdrop-blur-md px-3 py-2 rounded-2xl border border-slate-700 text-right">
              <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Músculos-Alvo</div>
              <div className="text-xs font-bold text-emerald-400">{activeGalleryItem.primaryMuscles.join(', ')}</div>
            </div>
          </div>
        </div>

        {/* Details & Controls */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-2">
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              {activeGalleryItem.categoryLabel}
            </span>
            <h3 className="font-serif text-3xl font-bold text-slate-900 dark:text-white">
              {activeGalleryItem.name}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeGalleryItem.description}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 py-2 border-y border-slate-100 dark:border-slate-800">
            <div>
              <span className="text-xs text-slate-400 font-medium">Carga / Ritmo</span>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{activeGalleryItem.repsOrDuration}</p>
            </div>
            <div>
              <span className="text-xs text-slate-400 font-medium">Voz Guia</span>
              <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">Aoede (Natural)</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => handlePlayVoice(activeGalleryItem)}
              className={`px-5 py-3 rounded-2xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer shadow-md ${
                isSpeakingItem === activeGalleryItem.id
                  ? 'bg-amber-500 text-white animate-pulse'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <Volume2 className="w-4 h-4 text-emerald-500" />
              <span>{isSpeakingItem === activeGalleryItem.id ? 'Ouvindo Instrução...' : 'Ouvir Instrução de Voz'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleStartExercise(activeGalleryItem)}
              className="px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center gap-2 shadow-lg shadow-emerald-600/30 transition-all cursor-pointer"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Iniciar Sessão Guiada</span>
            </button>
          </div>
        </div>
      </div>

      {/* Grid of Gallery Exercises */}
      <div className="space-y-4">
        <h4 className="font-serif text-xl font-bold text-slate-900 dark:text-white">
          Outros Exercícios da Galeria
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredExercises.map((ex) => {
            const isSelected = activeGalleryItem.id === ex.id;
            return (
              <motion.div
                key={ex.id}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  playSfx('tap');
                  vibrate(10);
                  setActiveGalleryItem(ex);
                }}
                className={`p-4 rounded-2xl border transition-all cursor-pointer flex items-center gap-4 ${
                  isSelected
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-500 shadow-md ring-2 ring-emerald-500/20'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-400'
                }`}
              >
                <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 border border-emerald-500/30 relative">
                  <img
                    src={effectiveGender === 'female' ? ex.imageFemale : ex.imageMale}
                    alt={ex.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-emerald-900/10" />
                </div>

                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    {ex.categoryLabel}
                  </span>
                  <h5 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {ex.name}
                  </h5>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {ex.repsOrDuration}
                  </p>
                </div>

                <div className="w-8 h-8 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                  <ChevronRight className="w-4 h-4" />
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default ExerciseDemonstrationGallery;
