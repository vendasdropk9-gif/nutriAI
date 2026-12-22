import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Pause, RotateCcw, Timer, Flame, Zap, Volume2, CheckCircle2, Sliders, Activity } from 'lucide-react';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, stopSpeech } from '../lib/speech';
import { UserProfile } from '../types';
import avatarGlobalStore, { useAvatarGlobalState } from '../lib/avatarGlobalState';
import { useLanguage } from '../contexts/LanguageContext';

interface IntervalTrainingModeProps {
  profile: UserProfile | null;
  onCompleteSession?: (caloriesBurned: number) => void;
}

export const IntervalTrainingMode: React.FC<IntervalTrainingModeProps> = ({
  profile,
  onCompleteSession
}) => {
  const { language } = useLanguage();
  const isEn = Boolean(language?.toLowerCase().startsWith('en'));
  const langCode = isEn ? 'en-US' : 'pt-BR';

  // Customization state
  const [workTime, setWorkTime] = useState<number>(30); // seconds
  const [restTime, setRestTime] = useState<number>(15); // seconds
  const [totalSets, setTotalSets] = useState<number>(6); // rounds
  const [selectedExerciseName, setSelectedExerciseName] = useState<string>('Polichinelos & Agachamentos');

  // Session runtime state
  const [sessionState, setSessionState] = useState<'idle' | 'countdown' | 'work' | 'rest' | 'paused' | 'finished'>('idle');
  const [currentSet, setCurrentSet] = useState<number>(1);
  const [timeLeft, setTimeLeft] = useState<number>(3); // 3s countdown initially
  const [caloriesBurned, setCaloriesBurned] = useState<number>(0);

  const avatarState = useAvatarGlobalState();
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Countdown / Timer effect
  useEffect(() => {
    if (sessionState === 'idle' || sessionState === 'finished' || sessionState === 'paused') {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    timerRef.current = setInterval(() => {
      setTimeLeft(prev => {
        if (prev > 1) {
          // Play tick for last 3 seconds of work or rest
          if (prev <= 4 && sessionState !== 'countdown') {
            playSfx('tap');
            vibrate(10);
            speak(String(prev - 1), { voice: 'Aoede', lang: langCode }).catch(() => {});
          }
          return prev - 1;
        }

        // Time expired for current phase
        if (sessionState === 'countdown') {
          playSfx('success');
          vibrate(30);
          speak(isEn ? 'Go! Full power!' : 'Valendo! Força total!', { voice: 'Aoede', lang: langCode }).catch(() => {});
          setSessionState('work');
          return workTime;
        }

        if (sessionState === 'work') {
          // Work finished -> switch to rest or finish
          playSfx('success');
          vibrate(40);
          setCaloriesBurned(c => c + 12);
          avatarGlobalStore.triggerMotivationalSmile(3000);

          if (currentSet >= totalSets) {
            setSessionState('finished');
            speak(
              isEn
                ? 'Interval workout completed successfully! Great job!'
                : 'Treino intervalado concluído com sucesso! Excelente trabalho!',
              { voice: 'Aoede', lang: langCode }
            ).catch(() => {});
            if (onCompleteSession) onCompleteSession(caloriesBurned + 12);
            return 0;
          } else {
            speak(
              isEn
                ? 'Time is up! Rest and catch your breath.'
                : 'Tempo esgotado! Descanse e recupere o fôlego.',
              { voice: 'Aoede', lang: langCode }
            ).catch(() => {});
            setSessionState('rest');
            return restTime;
          }
        }

        if (sessionState === 'rest') {
          // Rest finished -> switch to next set work
          playSfx('tap');
          vibrate(20);
          setCurrentSet(s => s + 1);
          speak(
            isEn
              ? `Set ${currentSet + 1} of ${totalSets}. Get ready!`
              : `Série ${currentSet + 1} de ${totalSets}. Preparar!`,
            { voice: 'Aoede', lang: langCode }
          ).catch(() => {});
          setSessionState('work');
          return workTime;
        }

        return 0;
      });
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [sessionState, currentSet, totalSets, workTime, restTime, caloriesBurned, onCompleteSession, isEn, langCode]);

  const handleStartSession = () => {
    playSfx('success');
    vibrate(25);
    setCurrentSet(1);
    setCaloriesBurned(0);
    setSessionState('countdown');
    setTimeLeft(3);
    speak(
      isEn
        ? 'Preparing interval training. Ready in 3, 2, 1.'
        : 'Preparando treino intervalado. Atenção em 3, 2, 1.',
      { voice: 'Aoede', lang: langCode }
    ).catch(() => {});
  };

  const handlePauseSession = () => {
    playSfx('tap');
    vibrate(10);
    setSessionState('paused');
    stopSpeech();
  };

  const handleResumeSession = () => {
    playSfx('tap');
    vibrate(10);
    setSessionState('work');
  };

  const handleResetSession = () => {
    playSfx('tap');
    vibrate(10);
    setSessionState('idle');
    setCurrentSet(1);
    setTimeLeft(workTime);
    setCaloriesBurned(0);
    stopSpeech();
  };

  const totalDurationMinutes = Math.ceil((totalSets * (workTime + restTime)) / 60);
  const exerciseDisplayMap: Record<string, string> = {
    'Polichinelos & Agachamentos': 'Jumping Jacks & Squats',
    'Flexões & Prancha': 'Push-Ups & Isometric Plank',
    'Burpees & Alpinistas': 'Burpees & Mountain Climbers',
    'Afundos & Elevação Pélvica': 'Lunges & Glute Bridges'
  };
  const displayExerciseName = isEn ? (exerciseDisplayMap[selectedExerciseName] || selectedExerciseName) : selectedExerciseName;

  return (
    <div className="w-full max-w-4xl mx-auto space-y-8 animate-in fade-in duration-500 py-4 px-2 sm:px-4">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-purple-900/90 via-slate-900 to-slate-900 p-6 sm:p-8 rounded-3xl border border-purple-500/30 text-white shadow-2xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-80 h-80 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/20 border border-purple-400/40 text-purple-300 text-xs font-bold">
            <Timer className="w-3.5 h-3.5 animate-pulse text-purple-400" />
            <span>{isEn ? 'Interval Training Mode (Customizable HIIT)' : 'Modo Treino Intervalado (HIIT Customizável)'}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight">
            {isEn ? 'Smart Timer with Voice & Avatar' : 'Cronômetro Inteligente com Voz & Avatar'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {isEn
              ? 'Customize your work and rest intervals, follow sets in real time with audio countdown (Aoede voice) and automatic biomechanical feedback.'
              : 'Personalize seus tempos de esforço e descanso, acompanhe as séries em tempo real com contagem regressiva sonora (voz Aoede) e feedback biomecânico automático.'}
          </p>
        </div>
      </div>

      {sessionState === 'idle' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl">
          {/* Customization controls */}
          <div className="md:col-span-7 space-y-6">
            <h3 className="font-serif text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-5 h-5 text-purple-500" />
              <span>{isEn ? 'Configure Interval Settings' : 'Configurar Parâmetros do Intervalo'}</span>
            </h3>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex justify-between mb-1.5">
                  <span>{isEn ? 'Work Time (Effort)' : 'Tempo de Exercício (Esforço)'}</span>
                  <span className="text-purple-600 dark:text-purple-400 font-black">{workTime} {isEn ? 'seconds' : 'segundos'}</span>
                </label>
                <input
                  type="range"
                  min="15"
                  max="90"
                  step="5"
                  value={workTime}
                  onChange={(e) => setWorkTime(Number(e.target.value))}
                  className="w-full accent-purple-600 cursor-pointer"
                />
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex justify-between mb-1.5">
                  <span>{isEn ? 'Rest Time (Pause)' : 'Tempo de Descanso (Pausa)'}</span>
                  <span className="text-purple-600 dark:text-purple-400 font-black">{restTime} {isEn ? 'seconds' : 'segundos'}</span>
                </label>
                <input
                  type="range"
                  min="5"
                  max="60"
                  step="5"
                  value={restTime}
                  onChange={(e) => setRestTime(Number(e.target.value))}
                  className="w-full accent-purple-600 cursor-pointer"
                />
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex justify-between mb-1.5">
                  <span>{isEn ? 'Number of Sets (Rounds)' : 'Número de Séries (Rounds)'}</span>
                  <span className="text-purple-600 dark:text-purple-400 font-black">{totalSets} {isEn ? 'sets' : 'séries'}</span>
                </label>
                <input
                  type="range"
                  min="2"
                  max="16"
                  step="1"
                  value={totalSets}
                  onChange={(e) => setTotalSets(Number(e.target.value))}
                  className="w-full accent-purple-600 cursor-pointer"
                />
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5 block">
                  {isEn ? 'Workout Focus' : 'Foco do Treino'}
                </label>
                <select
                  value={selectedExerciseName}
                  onChange={(e) => setSelectedExerciseName(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-white"
                >
                  <option value="Polichinelos & Agachamentos">{isEn ? 'Jumping Jacks & Squats (Cardio & Legs)' : 'Polichinelos & Agachamentos (Cardio & Pernas)'}</option>
                  <option value="Flexões & Prancha">{isEn ? 'Push-Ups & Isometric Plank (Upper Body & Core)' : 'Flexões & Prancha Isométrica (Superiores & Core)'}</option>
                  <option value="Burpees & Alpinistas">{isEn ? 'Burpees & Mountain Climbers (Extreme HIIT)' : 'Burpees & Alpinistas (HIIT Extremo)'}</option>
                  <option value="Afundos & Elevação Pélvica">{isEn ? 'Lunges & Glute Bridges (Glutes & Lower Body)' : 'Afundos & Elevação Pélvica (Glúteos & Membros Inferiores)'}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Summary & Start Action */}
          <div className="md:col-span-5 flex flex-col justify-between bg-purple-50 dark:bg-purple-950/20 p-6 rounded-2xl border border-purple-500/25 space-y-6">
            <div className="space-y-4">
              <h4 className="font-bold text-base text-purple-900 dark:text-purple-300">{isEn ? 'Session Summary' : 'Resumo da Sessão'}</h4>
              <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex justify-between py-1.5 border-b border-purple-200/50 dark:border-purple-800/40">
                  <span>{isEn ? 'Estimated Duration:' : 'Duração Estimada:'}</span>
                  <span className="font-bold text-slate-900 dark:text-white">~{totalDurationMinutes} {isEn ? 'minutes' : 'minutos'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-purple-200/50 dark:border-purple-800/40">
                  <span>{isEn ? 'Estimated Calorie Burn:' : 'Gasto Calórico Estimado:'}</span>
                  <span className="font-bold text-purple-600 dark:text-purple-400">~{totalSets * 14} kcal</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>{isEn ? 'Voice Assistant:' : 'Assistente de Voz:'}</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">{isEn ? 'Aoede (Active)' : 'Aoede (Ativo)'}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStartSession}
              className="w-full py-4 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-2xl shadow-xl shadow-purple-600/30 flex items-center justify-center gap-2.5 transition-all cursor-pointer text-sm sm:text-base active:scale-95"
            >
              <Play className="w-5 h-5 fill-white" />
              <span>{isEn ? 'Start Interval Workout' : 'Iniciar Treino Intervalado'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Session Display */}
      {sessionState !== 'idle' && sessionState !== 'finished' && (
        <div className="bg-slate-900 text-white p-8 sm:p-12 rounded-3xl border-2 border-purple-500/50 shadow-2xl flex flex-col items-center justify-center space-y-8 relative overflow-hidden text-center">
          {/* Background Glow */}
          <div className={`absolute inset-0 opacity-20 pointer-events-none transition-colors duration-500 ${
            sessionState === 'work' ? 'bg-purple-600 animate-pulse' : sessionState === 'rest' ? 'bg-teal-600' : 'bg-amber-600'
          }`} />

          <div className="relative z-10 space-y-2">
            <span className="px-4 py-1.5 rounded-full text-xs font-bold tracking-wider uppercase bg-white/10 backdrop-blur-md border border-white/20 text-purple-300">
              {isEn ? `Set ${currentSet} of ${totalSets} • ${displayExerciseName}` : `Série ${currentSet} de ${totalSets} • ${displayExerciseName}`}
            </span>
            <h3 className="font-serif text-2xl sm:text-4xl font-bold tracking-tight">
              {sessionState === 'countdown'
                ? (isEn ? 'Get Ready...' : 'Preparar...')
                : sessionState === 'work'
                ? (isEn ? '🔥 TIME TO WORK!' : '🔥 HORA DE EXERCITAR!')
                : (isEn ? '🧘 REST & RECOVER' : '🧘 DESCANSO & RECUPERAÇÃO')}
            </h3>
          </div>

          {/* Huge Circular Timer */}
          <div className="relative z-10 flex items-center justify-center">
            <div className="w-48 h-48 sm:w-60 sm:h-60 rounded-full border-4 border-purple-500/40 bg-purple-950/40 backdrop-blur-xl flex flex-col items-center justify-center shadow-2xl shadow-purple-500/20">
              <span className="text-xs uppercase tracking-widest text-slate-400 font-bold mb-1">
                {sessionState === 'countdown'
                  ? (isEn ? 'Start' : 'Início')
                  : sessionState === 'work'
                  ? (isEn ? 'Work' : 'Esforço')
                  : (isEn ? 'Rest' : 'Descanso')}
              </span>
              <span className="font-mono text-6xl sm:text-7xl font-black text-white tracking-tighter">
                {timeLeft}s
              </span>
              <span className="text-[11px] text-purple-300 font-semibold mt-1">
                {isEn ? `${caloriesBurned} kcal burned` : `${caloriesBurned} kcal gastas`}
              </span>
            </div>
          </div>

          {/* Controls */}
          <div className="relative z-10 flex items-center justify-center gap-4 pt-2">
            {sessionState === 'paused' ? (
              <button
                type="button"
                onClick={handleResumeSession}
                className="px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-2xl shadow-lg flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>{isEn ? 'Resume' : 'Continuar'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handlePauseSession}
                className="px-6 py-3 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-2xl shadow-lg flex items-center gap-2 cursor-pointer border border-slate-700"
              >
                <Pause className="w-4 h-4" />
                <span>{isEn ? 'Pause' : 'Pausar'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleResetSession}
              className="px-6 py-3 bg-slate-800/80 hover:bg-slate-700 text-slate-300 font-bold rounded-2xl shadow-lg flex items-center gap-2 cursor-pointer border border-slate-700"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isEn ? 'End' : 'Encerrar'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Finished State */}
      {sessionState === 'finished' && (
        <div className="bg-gradient-to-br from-purple-900/90 to-slate-900 p-8 sm:p-12 rounded-3xl border border-purple-500/40 text-white shadow-2xl text-center space-y-6">
          <div className="w-20 h-20 bg-purple-500/20 rounded-full flex items-center justify-center mx-auto text-purple-400 border border-purple-400/40">
            <CheckCircle2 className="w-10 h-10" />
          </div>
          <div className="space-y-2">
            <h3 className="font-serif text-3xl font-bold">{isEn ? 'Interval Workout Complete!' : 'Treino Intervalado Concluído!'}</h3>
            <p className="text-sm text-slate-300 max-w-md mx-auto">
              {isEn ? (
                <>
                  You completed all {totalSets} sets successfully. Estimated total calorie burn: <strong className="text-purple-400">{caloriesBurned + 12} kcal</strong>.
                </>
              ) : (
                <>
                  Você completou todas as {totalSets} séries com sucesso. Gasto calórico total estimado em <strong className="text-purple-400">{caloriesBurned + 12} kcal</strong>.
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={handleResetSession}
            className="px-8 py-3.5 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-2xl shadow-xl shadow-purple-600/30 transition-all cursor-pointer inline-flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isEn ? 'New Interval Workout' : 'Novo Treino Intervalado'}</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default IntervalTrainingMode;
