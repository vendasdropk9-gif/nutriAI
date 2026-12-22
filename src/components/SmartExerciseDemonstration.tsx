import React, { useState, useEffect, useMemo, Suspense, lazy } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Video,
  Info,
  ChevronRight,
  Wind,
  Zap,
  AlertTriangle,
  Sparkles
} from 'lucide-react';
import { useLanguage, useTranslation } from '../contexts/LanguageContext';
import { playSfx, vibrate } from '../lib/sensory';
import { UserProfile } from '../types';
import {
  DetailedExercise,
  EXERCISE_DATABASE,
  MUSCLE_GROUPS_CONFIG,
  MuscleGroupCategory,
  getExercisesByCategory,
  getExerciseById
} from '../data/exerciseDatabase';
import { AvatarCustomizationPanel } from './AvatarCustomizationPanel';

// Lazy load the unified NutriAi Exercise Detail Card (adopting the reference design)
const NutriAiExerciseDetailCard = lazy(() => import('./NutriAiExerciseDetailCard'));

interface SmartExerciseDemonstrationProps {
  profile: UserProfile | null;
  initialExerciseId?: string;
  autoStartVoice?: boolean;
  onStartActiveTraining?: (exercise: DetailedExercise) => void;
  onUpdateProfile?: (
    profile: UserProfile | null | ((prev: UserProfile | null) => UserProfile | null)
  ) => void;
}

export function SmartExerciseDemonstration({
  profile,
  initialExerciseId = 'seated-lateral-raises',
  onStartActiveTraining,
  onUpdateProfile
}: SmartExerciseDemonstrationProps) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const isEn = (language || '').toLowerCase().startsWith('en');

  // Selected Category and Exercise State
  const [selectedCategory, setSelectedCategory] = useState<MuscleGroupCategory>('shoulders');
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>(initialExerciseId);

  // Synchronize initial exercise if passed
  useEffect(() => {
    if (initialExerciseId) {
      const found = getExerciseById(initialExerciseId);
      if (found) {
        setSelectedExerciseId(found.id);
        setSelectedCategory(found.category);
      }
    }
  }, [initialExerciseId]);

  // Listen to global exercise demo event (e.g. triggered by Malu or exercise cards)
  useEffect(() => {
    const handleOpenDemo = (e: any) => {
      const exId = e.detail?.exerciseId;
      if (exId) {
        const found = getExerciseById(exId);
        if (found) {
          setSelectedExerciseId(found.id);
          setSelectedCategory(found.category);
        }
      }
    };

    window.addEventListener('app:openExerciseDemo', handleOpenDemo);
    return () => {
      window.removeEventListener('app:openExerciseDemo', handleOpenDemo);
    };
  }, []);

  const currentExercise = useMemo(() => {
    return getExerciseById(selectedExerciseId) || EXERCISE_DATABASE[0];
  }, [selectedExerciseId]);

  // Available exercises in the current selected muscle group
  const categoryExercises = useMemo(() => {
    return getExercisesByCategory(selectedCategory);
  }, [selectedCategory]);

  const activeGroupMeta = useMemo(() => {
    return MUSCLE_GROUPS_CONFIG.find((g) => g.id === selectedCategory) || MUSCLE_GROUPS_CONFIG[0];
  }, [selectedCategory]);

  const exerciseListRef = React.useRef<HTMLDivElement | null>(null);

  const handleSelectMuscleGroup = (groupId: MuscleGroupCategory) => {
    playSfx('tap');
    vibrate(12);
    setSelectedCategory(groupId);
    const matches = getExercisesByCategory(groupId);
    if (matches.length > 0) {
      setSelectedExerciseId(matches[0].id);
    }
    if (exerciseListRef.current) {
      exerciseListRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }
  };

  // Explanation Modal / Accordion
  const [isExplanationOpen, setIsExplanationOpen] = useState<boolean>(false);

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col items-center justify-center space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-16 px-3 sm:px-4 md:px-6">

      {/* TOP HEADER: Branding & Subtitle */}
      <div className="text-center space-y-2.5 w-full max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-sky-500/10 dark:bg-sky-400/10 border border-sky-500/25 text-sky-600 dark:text-sky-400 text-xs sm:text-sm font-bold tracking-wide">
          <Video className="w-4 h-4 text-sky-400 animate-pulse" />
          <span>{t('smart_demonstration_badge', 'Demonstração Anatômica NutriAi')}</span>
        </div>

        <h2 className="font-serif text-3xl sm:text-4xl md:text-5xl font-medium tracking-tight text-slate-900 dark:text-white">
          {t('smart_demonstration_title', 'Demonstração Inteligente')}
        </h2>

        <p className="font-sans text-slate-600 dark:text-slate-300 max-w-xl mx-auto text-xs sm:text-sm md:text-base leading-relaxed">
          {t('smart_demonstration_subtitle', 'Visualização anatômica com destaque de ativação muscular em tempo real e controle cinemático multi-ângulos.')}
        </p>
      </div>

      {/* MUSCLE GROUP SELECTOR TABS */}
      <div className="w-full">
        <div
          role="tablist"
          aria-label={isEn ? 'Muscle groups' : 'Grupos musculares'}
          className="flex flex-wrap items-center justify-center gap-2 px-2 py-1"
        >
          {MUSCLE_GROUPS_CONFIG.map((group) => {
            const isSelected = selectedCategory === group.id;
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-muscle-group={group.id}
                onClick={(e) => {
                  handleSelectMuscleGroup(group.id as MuscleGroupCategory);
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                }}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-bold transition-all cursor-pointer select-none border shadow-xs ${
                  isSelected
                    ? 'bg-[#09152e] text-sky-400 border-sky-500/60 shadow-md shadow-sky-500/25 ring-1 ring-sky-500/40 scale-105'
                    : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-slate-700/60 hover:border-sky-500/40'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: group.color }}
                />
                <span>{t(`muscle_cat_${group.id}`, group.label)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* EXERCISE PILLS FOR CURRENT MUSCLE GROUP */}
      <div className="w-full space-y-2">
        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: activeGroupMeta.color }}
          />
          <span>
            {t(`muscle_cat_${activeGroupMeta.id}`, activeGroupMeta.label)} — {categoryExercises.length}{' '}
            {isEn
              ? (categoryExercises.length === 1 ? 'exercise available' : 'exercises available')
              : (categoryExercises.length === 1 ? 'exercício disponível' : 'exercícios disponíveis')}
          </span>
        </div>

        <div
          ref={exerciseListRef}
          className="w-full flex flex-wrap items-center justify-center gap-2 py-1 px-2"
        >
          {categoryExercises.map((ex) => {
            const isSelected = ex.id === selectedExerciseId;
            return (
              <button
                key={ex.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  playSfx('tap');
                  vibrate(10);
                  setSelectedExerciseId(ex.id);
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-sky-500 text-white font-bold shadow-md shadow-sky-500/30 scale-102'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {isEn && ex.englishName ? ex.englishName : t(ex.name)}
              </button>
            );
          })}
        </div>
      </div>

      {/* ======================================================== */}
      {/* CARD ÚNICO DO EXERCÍCIO + PAINEL PERSONALIZAR AVATAR      */}
      {/* ======================================================== */}
      <div className="w-full grid grid-cols-1 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] items-start justify-center gap-6 animate-in fade-in zoom-in-95 duration-500">
        <div className="w-full flex flex-col items-center space-y-6">
          <Suspense
            fallback={
              <div className="w-full max-w-[460px] h-[650px] rounded-[38px] bg-[#070d1e] border border-sky-500/30 flex flex-col items-center justify-center space-y-3">
                <div className="w-10 h-10 rounded-full border-2 border-sky-400/30 border-t-sky-400 animate-spin" />
                <p className="text-xs text-sky-300 font-mono">
                  {isEn ? 'Loading NutriAi Card...' : 'Carregando Card NutriAi...'}
                </p>
              </div>
            }
          >
            <NutriAiExerciseDetailCard
              exercise={currentExercise}
              profile={profile}
              onUpdateProfile={onUpdateProfile}
              onStartTraining={(data) => {
                if (onStartActiveTraining) {
                  onStartActiveTraining(data.exercise);
                }
              }}
            />
          </Suspense>
        </div>

        {/* Right Column (Desktop) / Below Card (Mobile): Personalizar Avatar + Guia Biomecânico */}
        <div className="w-full max-w-[460px] lg:max-w-none mx-auto space-y-4">
          <AvatarCustomizationPanel
            profile={profile}
            onUpdateProfile={onUpdateProfile}
          />

          {/* Biomechanical Details Accordion */}
          <div className="w-full space-y-3">
          <button
            type="button"
            onClick={() => {
              playSfx('tap');
              setIsExplanationOpen(!isExplanationOpen);
            }}
            className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-sky-500/15 via-blue-500/10 to-transparent border border-sky-500/30 hover:border-sky-500/50 text-sky-300 font-bold text-xs sm:text-sm flex items-center justify-between transition-all cursor-pointer shadow-xs"
          >
            <div className="flex items-center gap-2.5">
              <Info className="w-4 h-4 text-sky-400" />
              <span className="font-bold tracking-wide">
                {isEn ? 'BIOMECHANICAL GUIDE & COMMON MISTAKES' : 'GUIA BIOMECÂNICO & ERROS COMUNS'}
              </span>
            </div>
            <ChevronRight className={`w-4 h-4 transition-transform ${isExplanationOpen ? 'rotate-90' : ''}`} />
          </button>

          <AnimatePresence>
            {isExplanationOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="bg-[#080f24] text-white rounded-2xl border border-sky-500/35 p-5 space-y-4 overflow-hidden text-left shadow-xl"
              >
                <div className="space-y-4">
                  {/* 1. Posição Inicial */}
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-sky-400 uppercase tracking-wide">
                      {isEn ? '1. Starting Position' : '1. Posição Inicial'}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium">
                      {currentExercise.initialPosition}
                    </p>
                  </div>

                  {/* 2. Como Executar */}
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-sky-400 uppercase tracking-wide">
                      {isEn ? '2. How to Execute' : '2. Como Executar'}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium">
                      {currentExercise.movement}
                    </p>
                  </div>

                  {/* 3. Respiração */}
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-blue-400 uppercase tracking-wide flex items-center gap-1.5">
                      <Wind className="w-3.5 h-3.5" />
                      <span>{isEn ? '3. Breathing' : '3. Respiração'}</span>
                    </p>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium">
                      {currentExercise.breathing.inhale}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium">
                      {currentExercise.breathing.exhale}
                    </p>
                  </div>

                  {/* 4. Músculos Trabalhados */}
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-orange-400 uppercase tracking-wide flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5" />
                      <span>{isEn ? '4. Target Muscles' : '4. Músculos Trabalhados'}</span>
                    </p>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium">
                      <strong className="text-red-400">{isEn ? 'Primary:' : 'Principal:'}</strong>{' '}
                      {currentExercise.primaryMuscles.map((m) => t(m)).join(', ')}
                      {currentExercise.secondaryMuscles.length > 0 && (
                        <>
                          {' '}• <strong className="text-amber-400">{isEn ? 'Secondary:' : 'Secundários:'}</strong>{' '}
                          {currentExercise.secondaryMuscles.map((m) => t(m)).join(', ')}
                        </>
                      )}
                    </p>
                  </div>

                  {/* 5. Erros Comuns */}
                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-bold text-red-400 uppercase tracking-wide flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{isEn ? '5. Common Mistakes' : '5. Erros Comuns'}</span>
                    </p>
                    <div className="space-y-2">
                      {currentExercise.commonMistakes.map((m, idx) => (
                        <div key={idx} className="p-3 rounded-xl bg-red-950/40 border border-red-500/30 space-y-1">
                          <p className="text-xs font-bold text-red-300">
                            ❌ {m.mistake}
                          </p>
                          <p className="text-xs text-slate-200 font-medium">
                            ✅ {m.fix}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 6. Dica de Execução */}
                  {currentExercise.proTips.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-sky-950/50 border border-sky-500/40 space-y-1">
                      <p className="text-xs font-bold text-sky-300 flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{isEn ? '6. Pro Execution Tip' : '6. Dica de Execução Pro'}</span>
                      </p>
                      <p className="text-xs text-slate-200 italic">
                        "{currentExercise.proTips[0]}"
                      </p>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}

export default SmartExerciseDemonstration;
