import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import { Sparkles, ArrowRight, Check, Flame, Droplets, Beef, AlertCircle, X } from 'lucide-react';
import { UserProfile } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import {
  ActivityLevelKey,
  GoalTypeKey,
  calculateUnifiedDailyGoals,
  applyUnifiedGoalsToProfile,
  normalizeActivityLevel,
  normalizeGoalType,
  getGoalDisplayLabel,
} from '../lib/nutritionGoals';

interface OnboardingModalProps {
  isOpen: boolean;
  initialProfile?: UserProfile | null;
  onComplete: (updatedProfile: UserProfile) => void;
  onClose?: () => void;
}

const RESTRICTION_OPTIONS = [
  'Sem lactose',
  'Sem glúten',
  'Vegetariano',
  'Vegano',
  'Amendoim',
  'Frutos do mar',
  'Ovos',
  'Soja',
  'Sem açúcar refinado',
];

export function OnboardingModal({
  isOpen,
  initialProfile,
  onComplete,
  onClose,
}: OnboardingModalProps) {
  const TOTAL_STEPS = 6;
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [goalType, setGoalType] = useState<GoalTypeKey | ''>('');
  const [weightInput, setWeightInput] = useState('');
  const [heightInput, setHeightInput] = useState('');
  const [ageInput, setAgeInput] = useState('');
  const [activityLevel, setActivityLevel] = useState<ActivityLevelKey | ''>('');
  const [selectedRestrictions, setSelectedRestrictions] = useState<string[]>([]);
  const [customRestrictionsText, setCustomRestrictionsText] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setErrors({});
    const initialName =
      initialProfile?.name &&
      initialProfile.name !== 'Visitante' &&
      initialProfile.name !== 'Usuário NutriAI' &&
      initialProfile.name !== 'Usuário de Teste (Demo)'
        ? initialProfile.name
        : '';
    setName(initialName);

    const hasExplicitGoal = Boolean(
      initialProfile?.goalType || (initialProfile?.goals && initialProfile.goals.trim().length > 0)
    );
    setGoalType(
      hasExplicitGoal ? normalizeGoalType(initialProfile?.goalType, initialProfile?.goals) : ''
    );
    setWeightInput(initialProfile?.weight && initialProfile.weight > 0 ? String(initialProfile.weight) : '');
    setHeightInput(initialProfile?.height && initialProfile.height > 0 ? String(initialProfile.height) : '');
    setAgeInput(initialProfile?.age && initialProfile.age > 0 ? String(initialProfile.age) : '');
    setActivityLevel(
      initialProfile?.activityLevel && initialProfile.activityLevel.trim().length > 0
        ? normalizeActivityLevel(initialProfile.activityLevel)
        : ''
    );

    const existingList = Array.from(
      new Set([...(initialProfile?.restrictions || []), ...(initialProfile?.allergies || [])])
    ).filter(Boolean);
    const presetSet = new Set(RESTRICTION_OPTIONS.map((o) => o.toLowerCase()));
    const matchedPresets = RESTRICTION_OPTIONS.filter((opt) =>
      existingList.some((e) => e.toLowerCase() === opt.toLowerCase())
    );
    const customList = existingList.filter((e) => !presetSet.has(e.toLowerCase()));
    setSelectedRestrictions(matchedPresets);
    setCustomRestrictionsText(customList.join(', '));
  }, [isOpen, initialProfile]);

  const parsedWeight = Number(String(weightInput).replace(',', '.'));
  const parsedHeight = Number(String(heightInput).replace(',', '.'));
  const parsedAge = Number(String(ageInput).replace(',', '.'));

  const hasValidBiometrics =
    Number.isFinite(parsedWeight) &&
    parsedWeight >= 30 &&
    parsedWeight <= 300 &&
    Number.isFinite(parsedHeight) &&
    parsedHeight >= 100 &&
    parsedHeight <= 250 &&
    Number.isFinite(parsedAge) &&
    Number.isInteger(parsedAge) &&
    parsedAge >= 12 &&
    parsedAge <= 120 &&
    Boolean(goalType) &&
    Boolean(activityLevel);

  const previewGoals = useMemo(() => {
    if (!hasValidBiometrics) return null;
    return calculateUnifiedDailyGoals({
      weight: parsedWeight,
      height: parsedHeight,
      age: parsedAge,
      activityLevel: activityLevel as ActivityLevelKey,
      goalType: goalType as GoalTypeKey,
    });
  }, [hasValidBiometrics, parsedWeight, parsedHeight, parsedAge, activityLevel, goalType]);

  if (!isOpen) return null;

  const validateStep = (targetStep: number): boolean => {
    const nextErrors: Record<string, string> = {};

    if (targetStep === 1) {
      if (name.trim().length > 0 && name.trim().length < 2) {
        nextErrors.name = 'Informe um nome válido (mínimo 2 letras) ou deixe em branco.';
      }
      if (goalType !== 'perder' && goalType !== 'manter' && goalType !== 'ganhar') {
        nextErrors.goalType = 'Selecione seu objetivo principal para continuar.';
      }
    }

    if (targetStep === 2) {
      if (!weightInput.trim() || !Number.isFinite(parsedWeight) || parsedWeight < 30 || parsedWeight > 300) {
        nextErrors.weight = 'Informe um peso válido entre 30 kg e 300 kg.';
      }
    }

    if (targetStep === 3) {
      if (!heightInput.trim() || !Number.isFinite(parsedHeight) || parsedHeight < 100 || parsedHeight > 250) {
        nextErrors.height = 'Informe uma altura válida entre 100 cm e 250 cm.';
      }
    }

    if (targetStep === 4) {
      if (!ageInput.trim() || !Number.isFinite(parsedAge) || !Number.isInteger(parsedAge) || parsedAge < 12 || parsedAge > 120) {
        nextErrors.age = 'Informe uma idade inteira válida entre 12 e 120 anos.';
      }
    }

    if (targetStep === 5) {
      if (!['sedentario', 'leve', 'moderado', 'intenso'].includes(activityLevel)) {
        nextErrors.activityLevel = 'Selecione seu nível de atividade física para continuar.';
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleNext = () => {
    playSfx('tap');
    vibrate(15);

    if (!validateStep(step)) {
      playSfx('scratch');
      return;
    }

    if (step < TOTAL_STEPS) {
      setErrors({});
      setStep(step + 1);
      return;
    }

    // Revalidate all steps 1..5 before finishing
    for (let s = 1; s <= 5; s++) {
      if (!validateStep(s)) {
        setStep(s);
        return;
      }
    }

    playSfx('success');
    vibrate([20, 50, 20]);

    const chosenGoalType = goalType as GoalTypeKey;
    const chosenActivity = activityLevel as ActivityLevelKey;

    const extraRestrictions = customRestrictionsText
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const allRestrictions = Array.from(new Set([...selectedRestrictions, ...extraRestrictions]));
    const cleanName = name.trim() || initialProfile?.name || 'Usuário NutriAI';
    const nameParts = cleanName.split(/\s+/);

    const baseProfile: UserProfile = {
      ...(initialProfile || {
        equipment: [],
        intakeLogs: [],
        hydrationLogs: [],
        progressLogs: [],
        workoutLogs: [],
        sleepLogs: [],
        emotionalLogs: [],
        fastingLogs: [],
        bloodPressureLogs: [],
        bodyMonitorLogs: [],
        notes: [],
        points: 0,
        streak: 0,
        level: 1,
        badges: [],
      }),
      id: initialProfile?.id || `user_${Date.now()}`,
      name: cleanName,
      firstName: nameParts[0] || cleanName,
      lastName: nameParts.slice(1).join(' '),
      email: initialProfile?.email || '',
      age: Math.round(parsedAge),
      weight: Number(parsedWeight.toFixed(1)),
      height: Math.round(parsedHeight),
      activityLevel: chosenActivity,
      goalType: chosenGoalType,
      goals: getGoalDisplayLabel(chosenGoalType),
      restrictions: allRestrictions,
      allergies: allRestrictions,
      onboardingCompleted: true,
      plan:
        initialProfile?.plan === 'Premium' &&
        initialProfile?.isPremium === true &&
        Boolean((initialProfile as any)?.stripeSubscriptionId)
          ? 'Premium'
          : 'Free',
      isPremium: initialProfile?.isPremium === true && Boolean((initialProfile as any)?.stripeSubscriptionId),
      subscriptionStatus:
        initialProfile?.isPremium === true && Boolean((initialProfile as any)?.stripeSubscriptionId)
          ? 'active'
          : 'inactive',
      language: 'pt-BR',
      preferred_language: 'pt-BR',
      country: initialProfile?.country || 'Brasil',
      createdAt: initialProfile?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const finalProfile = applyUnifiedGoalsToProfile(baseProfile, {
      goalType: chosenGoalType,
      activityLevel: chosenActivity,
    });
    finalProfile.onboardingCompleted = true;

    onComplete(finalProfile);
  };

  const toggleRestriction = (item: string) => {
    playSfx('tap');
    vibrate(10);
    setSelectedRestrictions((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    );
  };

  const stepTitles: Record<number, string> = {
    1: 'Qual é o seu objetivo principal?',
    2: 'Qual é o seu peso atual?',
    3: 'Qual é a sua altura?',
    4: 'Qual é a sua idade?',
    5: 'Qual é o seu nível de atividade física?',
    6: 'Restrições alimentares e sua meta diária',
  };

  return (
    <div
      data-testid="onboarding-modal"
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-xl rounded-[32px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-2xl space-y-6 text-slate-800 dark:text-white my-auto"
      >
        {/* Header & Step Indicator */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif text-xl font-bold leading-tight">Configuração Inicial</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Passo {step} de {TOTAL_STEPS} — configure seu perfil para calcular sua meta única
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5, 6].map((idx) => (
                <span
                  key={idx}
                  className={`w-4 sm:w-5 h-2 rounded-full transition-all ${
                    step >= idx ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                />
              ))}
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <h4 className="font-bold text-base sm:text-lg text-slate-800 dark:text-slate-100">
          {stepTitles[step]}
        </h4>

        {/* Step 1: Objetivo */}
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Seu nome ou apelido (opcional)
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
                }}
                placeholder="Ex: Maria Oliveira"
                className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {errors.name && (
                <p role="alert" className="mt-1 text-xs text-rose-500 font-medium flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" /> {errors.name}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                Escolha um objetivo *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    id: 'perder' as GoalTypeKey,
                    label: 'Perder peso',
                    desc: 'Déficit de 500 kcal/dia • 2,0 g/kg proteína',
                  },
                  {
                    id: 'manter' as GoalTypeKey,
                    label: 'Manter peso',
                    desc: 'Equilíbrio calórico diário • 1,8 g/kg proteína',
                  },
                  {
                    id: 'ganhar' as GoalTypeKey,
                    label: 'Ganhar massa',
                    desc: 'Superávit de +300 kcal/dia • 1,8 g/kg proteína',
                  },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setGoalType(item.id);
                      if (errors.goalType) setErrors((prev) => ({ ...prev, goalType: '' }));
                    }}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                      goalType === item.id
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-500/30'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-emerald-300'
                    }`}
                  >
                    <p className="font-bold text-sm">{item.label}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                      {item.desc}
                    </p>
                  </button>
                ))}
              </div>
              {errors.goalType && (
                <p role="alert" className="mt-2 text-xs text-rose-500 font-medium flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" /> {errors.goalType}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Step 2: Peso */}
        {step === 2 && (
          <div className="space-y-3">
            <div className={`p-5 rounded-2xl bg-slate-50 dark:bg-slate-800 border ${errors.weight ? 'border-rose-500' : 'border-slate-200 dark:border-slate-700'}`}>
              <label htmlFor="onboarding-weight" className="block text-xs font-bold text-slate-500 uppercase">
                Peso atual (kg) *
              </label>
              <input
                id="onboarding-weight"
                type="number"
                min={30}
                max={300}
                step="0.1"
                placeholder="Ex: 72.5"
                value={weightInput}
                autoFocus
                onChange={(e) => {
                  setWeightInput(e.target.value);
                  if (errors.weight) setErrors((prev) => ({ ...prev, weight: '' }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleNext();
                  }
                }}
                className="w-full mt-2 bg-transparent text-3xl font-black text-slate-900 dark:text-white focus:outline-none"
              />
              <p className="text-xs text-slate-400 mt-1">Aceito entre 30 kg e 300 kg.</p>
            </div>
            {errors.weight && (
              <p role="alert" className="text-xs text-rose-500 font-medium flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {errors.weight}
              </p>
            )}
          </div>
        )}

        {/* Step 3: Altura */}
        {step === 3 && (
          <div className="space-y-3">
            <div className={`p-5 rounded-2xl bg-slate-50 dark:bg-slate-800 border ${errors.height ? 'border-rose-500' : 'border-slate-200 dark:border-slate-700'}`}>
              <label htmlFor="onboarding-height" className="block text-xs font-bold text-slate-500 uppercase">
                Altura (cm) *
              </label>
              <input
                id="onboarding-height"
                type="number"
                min={100}
                max={250}
                placeholder="Ex: 170"
                value={heightInput}
                autoFocus
                onChange={(e) => {
                  setHeightInput(e.target.value);
                  if (errors.height) setErrors((prev) => ({ ...prev, height: '' }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleNext();
                  }
                }}
                className="w-full mt-2 bg-transparent text-3xl font-black text-slate-900 dark:text-white focus:outline-none"
              />
              <p className="text-xs text-slate-400 mt-1">Aceito entre 100 cm e 250 cm.</p>
            </div>
            {errors.height && (
              <p role="alert" className="text-xs text-rose-500 font-medium flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {errors.height}
              </p>
            )}
          </div>
        )}

        {/* Step 4: Idade */}
        {step === 4 && (
          <div className="space-y-3">
            <div className={`p-5 rounded-2xl bg-slate-50 dark:bg-slate-800 border ${errors.age ? 'border-rose-500' : 'border-slate-200 dark:border-slate-700'}`}>
              <label htmlFor="onboarding-age" className="block text-xs font-bold text-slate-500 uppercase">
                Idade (anos) *
              </label>
              <input
                id="onboarding-age"
                type="number"
                min={12}
                max={120}
                step="1"
                placeholder="Ex: 30"
                value={ageInput}
                autoFocus
                onChange={(e) => {
                  setAgeInput(e.target.value);
                  if (errors.age) setErrors((prev) => ({ ...prev, age: '' }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleNext();
                  }
                }}
                className="w-full mt-2 bg-transparent text-3xl font-black text-slate-900 dark:text-white focus:outline-none"
              />
              <p className="text-xs text-slate-400 mt-1">Idade inteira entre 12 e 120 anos.</p>
            </div>
            {errors.age && (
              <p role="alert" className="text-xs text-rose-500 font-medium flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {errors.age}
              </p>
            )}
          </div>
        )}

        {/* Step 5: Nível de atividade física */}
        {step === 5 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { id: 'sedentario' as ActivityLevelKey, label: 'Sedentário', desc: 'Pouco ou nenhum exercício na semana' },
                { id: 'leve' as ActivityLevelKey, label: 'Leve', desc: 'Exercícios leves 1 a 3x por semana' },
                { id: 'moderado' as ActivityLevelKey, label: 'Moderado', desc: 'Treinos moderados 3 a 5x por semana' },
                { id: 'intenso' as ActivityLevelKey, label: 'Intenso', desc: 'Treinos intensos 6 a 7x por semana' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActivityLevel(item.id);
                    if (errors.activityLevel) setErrors((prev) => ({ ...prev, activityLevel: '' }));
                  }}
                  className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                    activityLevel === item.id
                      ? 'bg-emerald-600 text-white border-emerald-600 font-bold shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-400'
                  }`}
                >
                  <p className="text-sm font-bold">{item.label}</p>
                  <p className="text-xs opacity-80 mt-0.5 leading-snug">{item.desc}</p>
                </button>
              ))}
            </div>
            {errors.activityLevel && (
              <p role="alert" className="text-xs text-rose-500 font-medium flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {errors.activityLevel}
              </p>
            )}

            {previewGoals && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-emerald-700 dark:text-emerald-300">
                  Prévia da sua meta única diária:
                </span>
                <div className="flex items-center gap-3 font-black text-slate-900 dark:text-white">
                  <span className="flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-amber-500" /> {previewGoals.kcal} kcal
                  </span>
                  <span className="flex items-center gap-1">
                    <Beef className="w-3.5 h-3.5 text-emerald-500" /> {previewGoals.proteinG} g prot.
                  </span>
                  <span className="flex items-center gap-1">
                    <Droplets className="w-3.5 h-3.5 text-cyan-500" /> {previewGoals.waterMl} ml
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 6: Dietary Restrictions & Unified Goal Summary */}
        {step === 6 && (
          <div className="space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Se quiser, selecione suas restrições ou alergias para personalizar seu cardápio:
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {RESTRICTION_OPTIONS.map((item) => {
                const isSelected = selectedRestrictions.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleRestriction(item)}
                    className={`p-2.5 rounded-2xl border text-xs font-bold flex items-center justify-between transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-800 dark:text-emerald-300 ring-1 ring-emerald-500/30'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span>{item}</span>
                    <div
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        isSelected ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </div>
                  </button>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Outras restrições ou alimentos que evita (opcional)
              </label>
              <input
                type="text"
                value={customRestrictionsText}
                onChange={(e) => setCustomRestrictionsText(e.target.value)}
                placeholder="Ex: Carne de porco, camarão, pimenta (separe por vírgula)"
                className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {previewGoals && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Sua Meta Única Calculada ({getGoalDisplayLabel(goalType as GoalTypeKey)})
                </p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                    <span className="text-[10px] text-slate-500 block">Calorias</span>
                    <span className="text-base font-black text-slate-900 dark:text-white">{previewGoals.kcal} kcal</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                    <span className="text-[10px] text-slate-500 block">Proteína</span>
                    <span className="text-base font-black text-emerald-600 dark:text-emerald-400">{previewGoals.proteinG} g</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                    <span className="text-[10px] text-slate-500 block">Água</span>
                    <span className="text-base font-black text-cyan-600 dark:text-cyan-400">{previewGoals.waterMl} ml</span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                  Carboidratos: {previewGoals.carbsG} g • Gorduras: {previewGoals.fatG} g
                </p>
              </div>
            )}
          </div>
        )}

        {/* Navigation Footer */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => {
                setErrors({});
                setStep(step - 1);
              }}
              className="px-5 py-2.5 rounded-full text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Voltar
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={handleNext}
            className="px-6 py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs uppercase tracking-widest shadow-lg shadow-emerald-600/30 transition-all cursor-pointer flex items-center gap-2"
          >
            <span>{step === TOTAL_STEPS ? 'Concluir e Começar' : 'Continuar'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </motion.div>
    </div>
  );
}
