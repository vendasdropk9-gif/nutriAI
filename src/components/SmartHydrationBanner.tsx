import React, { useState, useEffect } from 'react';
import { 
  Droplet, Sparkles, X, Check, Bell, Flame, Sun, CloudRain, 
  Sliders, CheckCircle2, ThermometerSun, Thermometer, MapPin, 
  AlertCircle, ArrowUpRight, ShieldAlert, Undo2 
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { UserProfile } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import { useLanguage } from '../contexts/LanguageContext';
import { 
  analyzeSmartHydration, 
  HydrationAnalysis, 
  setTestHighHeatTemperature, 
  getTestHighHeatTemperature 
} from '../lib/smartHydrationEngine';
import { speak } from '../lib/speech';
import { resolveUnifiedDailyGoals } from '../lib/nutritionGoals';
import {
  appendHydrationLogToProfile,
  canAppendWaterClick,
  getTodayHydrationLogs,
  getTodayWaterMl,
  getUnifiedWaterGoalMl,
  removeLastTodayHydrationLogFromProfile,
} from '../lib/hydrationUtils';

interface SmartHydrationBannerProps {
  profile: UserProfile | null;
  onUpdateProfile: (updater: Partial<UserProfile> | ((prev: UserProfile | null) => UserProfile | null)) => void;
  onAwardPoints?: (amount: number, reason: string) => void;
  onNavigateToHabits?: () => void;
}

export const SmartHydrationBanner: React.FC<SmartHydrationBannerProps> = ({
  profile,
  onUpdateProfile,
  onAwardPoints,
  onNavigateToHabits
}) => {
  const { language } = useLanguage();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  const [dismissed, setDismissed] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [smartAnalysis, setSmartAnalysis] = useState<HydrationAnalysis | null>(null);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [tempGoal, setTempGoal] = useState<number>(() => resolveUnifiedDailyGoals(profile).waterMl);
  const [tempInterval, setTempInterval] = useState<number>(() => profile?.waterReminderIntervalMinutes || 60);
  const [tempReminderEnabled, setTempReminderEnabled] = useState<boolean>(() => profile?.waterReminderEnabled ?? true);
  const [heatBonusApplied, setHeatBonusApplied] = useState(false);
  const [isRefreshingWeather, setIsRefreshingWeather] = useState(false);

  const refreshWeatherAnalysis = async () => {
    setIsRefreshingWeather(true);
    try {
      const res = await analyzeSmartHydration(profile);
      setSmartAnalysis(res);
    } finally {
      setIsRefreshingWeather(false);
    }
  };

  useEffect(() => {
    refreshWeatherAnalysis();
  }, [profile]);

  useEffect(() => {
    const handleHeatChange = () => {
      refreshWeatherAnalysis();
    };
    window.addEventListener('nutri:heat-temperature-changed', handleHeatChange);
    return () => window.removeEventListener('nutri:heat-temperature-changed', handleHeatChange);
  }, [profile]);

  useEffect(() => {
    if (profile?.waterGoal) {
      setTempGoal(profile.waterGoal);
    }
  }, [profile?.waterGoal]);

  useEffect(() => {
    setDismissed(false);
  }, [profile?.id]);

  const todayHydration = getTodayHydrationLogs(profile);
  const currentTotalWater = getTodayWaterMl(profile);
  
  const goalWater = getUnifiedWaterGoalMl(profile);
  const progressPercent = Math.min(100, Math.round((currentTotalWater / Math.max(goalWater, 1)) * 100));
  const isGoalReached = currentTotalWater >= goalWater;
  const remainingMl = Math.max(0, goalWater - currentTotalWater);

  const latestLog = todayHydration.length > 0
    ? [...todayHydration].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]
    : null;

  const reminderEnabled = profile?.waterReminderEnabled ?? true;
  const intervalMinutes = smartAnalysis?.recommendedIntervalMinutes || profile?.waterReminderIntervalMinutes || 60;

  useEffect(() => {
    if (!reminderEnabled) return;
    const checkInterval = setInterval(() => {
      const currentHour = new Date().getHours();
      if (currentHour < 8 || currentHour >= 22) return;

      if (latestLog) {
        const diffMs = Date.now() - new Date(latestLog.date).getTime();
        const mins = Math.floor(diffMs / (1000 * 60));
        if (mins >= intervalMinutes && !dismissed) {
          setShowPrompt(true);
        }
      } else if (todayHydration.length === 0 && !dismissed) {
        if (currentHour >= 9) {
          setShowPrompt(true);
        }
      }
    }, 30000);

    return () => clearInterval(checkInterval);
  }, [latestLog, reminderEnabled, intervalMinutes, dismissed, todayHydration.length]);

  // Auto-dismiss: if high heat is active (>30°C), extend display duration to 16s so user can read recommendation
  useEffect(() => {
    const isVisible = showPrompt || (!dismissed && currentTotalWater < goalWater);
    if (!isVisible || showGoalModal || showReminderModal) return;

    const autoDismissTimer = setTimeout(() => {
      setShowPrompt(false);
      setDismissed(true);
    }, smartAnalysis?.isHighHeat ? 16000 : 9000);

    return () => clearTimeout(autoDismissTimer);
  }, [showPrompt, dismissed, currentTotalWater, goalWater, showGoalModal, showReminderModal, smartAnalysis?.isHighHeat]);

  const [animatingIntake, setAnimatingIntake] = useState<number | null>(null);

  const handleApplyHeatWaterBonus = (bonus: number = 500) => {
    const currentGoal = getUnifiedWaterGoalMl(profile);
    const newGoal = currentGoal + bonus;
    onUpdateProfile({ waterGoal: newGoal });
    setTempGoal(newGoal);
    setHeatBonusApplied(true);
    playSfx('crystal');
    vibrate([40, 60]);
    if (onAwardPoints) {
      onAwardPoints(
        15,
        isEn
          ? `Heat adaptation (>30°C): water goal increased by +${bonus}ml!`
          : `Adaptação ao calor (>30°C): meta de água aumentada em +${bonus}ml!`
      );
    }

    speak(
      isEn
        ? `Daily hydration goal increased by ${bonus} milliliters due to temperatures above 30 degrees Celsius in your region.`
        : `Meta diária de hidratação aumentada em ${bonus} mililitros devido à previsão de temperatura acima de 30 graus na sua região.`,
      {
        lang: isEn ? 'en-US' : 'pt-BR',
        voice: 'Aoede'
      }
    );

    window.dispatchEvent(new CustomEvent('app:notification', {
      detail: {
        id: `heat-goal-${Date.now()}`,
        title: isEn ? "☀️ Water Goal Adjusted for Heat" : "☀️ Meta de Água Ajustada para o Calor",
        message: isEn
          ? `Your goal was raised to ${newGoal}ml (+${bonus}ml) to replenish sweat loss above 30°C!`
          : `Sua meta foi elevada para ${newGoal}ml (+${bonus}ml) para repor a transpiração no calor acima de 30°C!`,
        type: 'success'
      }
    }));

    setTimeout(() => setHeatBonusApplied(false), 5000);
  };

  const handleQuickLog = (amount: number) => {
    if (!canAppendWaterClick()) return;
    setAnimatingIntake(amount);
    onUpdateProfile(prev => appendHydrationLogToProfile(prev, amount, 'Filtrada'));
    playSfx('crystal');
    vibrate(60);
    if (onAwardPoints) {
      onAwardPoints(
        10,
        isEn ? `Quick hydration: +${amount}ml logged!` : `Hidratação rápida: +${amount}ml registrados!`
      );
    }
    setShowPrompt(false);
    
    setTimeout(() => {
      setAnimatingIntake(null);
      setDismissed(true);
    }, 1200);
    setTimeout(() => setDismissed(false), 45 * 60 * 1000);
  };

  const handleUndoLast = () => {
    if (todayHydration.length === 0) return;
    onUpdateProfile(prev => removeLastTodayHydrationLogFromProfile(prev).nextProfile);
    playSfx('tap');
    vibrate(25);
  };

  const handleSaveGoal = () => {
    const validatedGoal = Math.max(500, Math.min(10000, Number(tempGoal) || 2500));
    onUpdateProfile({ waterGoal: validatedGoal });
    playSfx('crystal');
    vibrate(40);
    setShowGoalModal(false);
  };

  const handleSaveReminder = () => {
    const validatedInterval = Math.max(15, Math.min(240, Number(tempInterval) || 60));
    onUpdateProfile({
      waterReminderEnabled: tempReminderEnabled,
      waterReminderIntervalMinutes: validatedInterval
    });
    playSfx('crystal');
    vibrate([30, 40]);
    setShowReminderModal(false);

    window.dispatchEvent(new CustomEvent('app:notification', {
      detail: {
        title: isEn ? 'Hydration Reminder Updated 💧' : 'Lembrete de Hidratação Atualizado 💧',
        message: tempReminderEnabled
          ? (isEn
              ? `Notifications set for every ${validatedInterval} minutes.`
              : `Notificações configuradas a cada ${validatedInterval} minutos.`)
          : (isEn
              ? 'Hydration reminders disabled.'
              : 'Lembretes de hidratação desativados.'),
        type: 'success'
      }
    }));
  };

  const isVisible = (showPrompt || (!dismissed && currentTotalWater < goalWater));
  if (!isVisible && !showGoalModal) return null;

  return (
    <>
      <AnimatePresence>
        {isVisible && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.3 }}
            className="bg-gradient-to-r from-cyan-600 via-teal-600 to-emerald-600 text-white px-4 py-3 shadow-lg relative z-40 flex flex-col gap-2.5 overflow-hidden"
          >
            {/* Fluid Wave / Water Filling Animation Overlay */}
            <AnimatePresence>
              {animatingIntake !== null && (
                <motion.div
                  initial={{ y: "100%", opacity: 0.8 }}
                  animate={{ y: "0%", opacity: 0.96 }}
                  exit={{ y: "-100%", opacity: 0 }}
                  transition={{ duration: 0.7, ease: "easeInOut" }}
                  className="absolute inset-0 z-30 bg-gradient-to-t from-cyan-400 via-teal-400 to-blue-500 flex flex-col items-center justify-center text-white p-4 shadow-2xl backdrop-blur-md"
                >
                  <motion.div
                    animate={{ scale: [1, 1.25, 1], rotate: [0, 12, -12, 0] }}
                    transition={{ repeat: Infinity, duration: 0.55 }}
                    className="w-14 h-14 rounded-full bg-white/30 flex items-center justify-center mb-2 shadow-inner"
                  >
                    <Droplet className="w-8 h-8 text-white fill-white" />
                  </motion.div>
                  <p className="text-lg sm:text-xl font-serif font-black tracking-wide drop-shadow-md">
                    {isEn ? `+${animatingIntake}ml Logged Successfully! 💧` : `+${animatingIntake}ml Registrados com Sucesso! 💧`}
                  </p>
                  <p className="text-xs sm:text-sm text-cyan-50 font-medium">
                    {isEn ? 'Updating your daily hydration...' : 'Preenchendo sua hidratação diária...'}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Top Row: Info and Quick Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center shrink-0 shadow-inner animate-pulse">
                  <Droplet className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs font-black uppercase tracking-wider px-2 py-0.5 rounded-full flex items-center gap-1 shadow-xs ${
                      smartAnalysis?.isHighHeat 
                        ? 'bg-amber-400 text-slate-950 font-extrabold ring-1 ring-amber-300 animate-pulse'
                        : 'bg-white/20 text-white'
                    }`}>
                      {smartAnalysis?.isHighHeat ? (
                        <ThermometerSun className="w-3.5 h-3.5 text-slate-950" />
                      ) : (
                        <Sun className="w-3 h-3 text-amber-200" />
                      )}
                      <span>
                        {smartAnalysis?.isHighHeat
                          ? (isEn ? '🔥 Heat >30°C: ' : '🔥 Calor >30°C: ')
                          : (isEn ? 'Weather: ' : 'Clima: ')}
                        {typeof smartAnalysis?.temperature === 'number'
                          ? `${smartAnalysis.temperature}°C${smartAnalysis?.maxTemperatureToday ? ` (${isEn ? 'High' : 'Máx'} ${smartAnalysis.maxTemperatureToday}°C)` : ''}`
                          : (isEn ? 'Unavailable' : 'Indisponível')}
                      </span>
                    </span>

                    <span className="text-xs font-semibold text-cyan-100 flex items-center gap-1 bg-white/10 px-2 py-0.5 rounded-full">
                      <MapPin className="w-3 h-3 text-cyan-300" />
                      <span>{smartAnalysis?.locationName || (isEn ? 'Location unavailable' : 'Localização não obtida')}</span>
                    </span>

                    <span className="text-xs font-medium text-cyan-100">
                      {isEn ? `Today: ${currentTotalWater}ml / ${goalWater}ml` : `Hoje: ${currentTotalWater}ml / ${goalWater}ml`}
                    </span>

                    {smartAnalysis?.hasWorkoutToday && (
                      <span className="text-xs font-bold bg-amber-400 text-slate-950 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Flame className="w-3 h-3" /> {isEn ? 'Active Workout' : 'Treino Ativo'} ({smartAnalysis.workoutIntensity})
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-white mt-0.5">
                    {smartAnalysis?.pushMessage || (isEn
                      ? 'Time for a smart break! Drink a glass of water to keep your energy up.'
                      : "Hora de fazer uma pausa inteligente! Beba um copo d'água para manter sua energia.")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => handleQuickLog(250)}
                  className="px-3 py-1.5 bg-white text-cyan-700 hover:bg-cyan-50 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" /> {isEn ? '+250ml Glass' : '+250ml Copo'}
                </button>

                <button
                  onClick={() => handleQuickLog(500)}
                  className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-xl text-xs font-bold transition shadow-sm cursor-pointer hidden sm:inline-flex"
                >
                  {isEn ? '+500ml Bottle' : '+500ml Garrafa'}
                </button>

                {todayHydration.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndoLast}
                    className="px-2.5 py-1.5 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 cursor-pointer"
                    title={isEn ? "Undo today's last water entry" : 'Desfazer último registro de água de hoje'}
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">{isEn ? 'Undo' : 'Desfazer'}</span>
                  </button>
                )}

                {onNavigateToHabits && (
                  <button
                    onClick={onNavigateToHabits}
                    className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-medium transition cursor-pointer"
                  >
                    {isEn ? 'Open Habit Tracker' : 'Abrir Rastreador de Hábitos'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => { setShowReminderModal(true); playSfx('tap'); }}
                  className="px-3 py-1.5 bg-cyan-700/80 hover:bg-cyan-700 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 cursor-pointer border border-cyan-400/40"
                  title={isEn ? 'Configure Hydration Reminder' : 'Configurar Lembrete de Hidratação'}
                  id="btn-configure-hydration-reminder"
                >
                  <Bell className="w-3.5 h-3.5 text-cyan-200 animate-pulse" />
                  <span>{isEn ? 'Set Reminder' : 'Configurar Lembrete'}</span>
                </button>

                <button
                  onClick={() => { setShowPrompt(false); setDismissed(true); }}
                  className="p-1.5 text-white/70 hover:text-white rounded-lg hover:bg-white/10 transition cursor-pointer"
                  title={isEn ? 'Dismiss' : 'Dispensar'}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Dedicated Geolocation High Heat Advisory Banner (>30°C) */}
            {smartAnalysis?.isHighHeat && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                id="smart-hydration-heat-advisory-card"
                className="bg-gradient-to-r from-amber-500/35 via-orange-500/30 to-rose-500/35 border-2 border-amber-300/80 rounded-2xl p-3 text-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-3 shadow-lg backdrop-blur-md"
              >
                <div className="flex items-start gap-2.5">
                  <div className="p-2 rounded-xl bg-gradient-to-br from-amber-300 to-orange-500 text-slate-950 shrink-0 shadow-sm animate-bounce">
                    <ThermometerSun className="w-5 h-5 text-slate-950 fill-amber-200" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-black text-white text-xs sm:text-sm flex items-center gap-1.5 drop-shadow-xs">
                        <Flame className="w-4 h-4 text-amber-300 fill-amber-300" />
                        {isEn
                          ? 'Geolocation Heat Alert: Temperature > 30°C'
                          : 'Alerta de Calor por Geolocalização: Temperatura > 30°C'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400 text-slate-950 flex items-center gap-1 shadow-xs">
                        <MapPin className="w-3 h-3 text-slate-950" />
                        {smartAnalysis.locationName}: {smartAnalysis.temperature}°C{' '}
                        {smartAnalysis.maxTemperatureToday
                          ? `(${isEn ? 'High' : 'Máxima'}: ${smartAnalysis.maxTemperatureToday}°C)`
                          : ''}
                      </span>
                    </div>
                    <p className="text-amber-100 text-[11px] sm:text-xs leading-relaxed max-w-2xl font-medium">
                      {isEn ? (
                        <>
                          The local weather forecast shows intense heat of <strong>{smartAnalysis.temperature}°C</strong> (high of {smartAnalysis.maxTemperatureToday ?? smartAnalysis.temperature}°C). To prevent heat stress and dehydration, we suggest increasing your daily water goal by <strong>+{smartAnalysis.suggestedHeatWaterBonus || 500}ml</strong>!
                        </>
                      ) : (
                        <>
                          A previsão meteorológica para sua região indica calor intenso de <strong>{smartAnalysis.temperature}°C</strong> (com máxima de {smartAnalysis.maxTemperatureToday ?? smartAnalysis.temperature}°C). Para prevenir estresse térmico e desidratação, sugerimos um aumento de <strong>+{smartAnalysis.suggestedHeatWaterBonus || 500}ml</strong> na sua meta diária de água!
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end md:self-center flex-wrap">
                  <button
                    type="button"
                    id="btn-apply-heat-water-increase"
                    onClick={() => handleApplyHeatWaterBonus(smartAnalysis.suggestedHeatWaterBonus || 500)}
                    disabled={heatBonusApplied}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow-md cursor-pointer ${
                      heatBonusApplied
                        ? 'bg-emerald-400 text-slate-950 ring-2 ring-emerald-300'
                        : 'bg-gradient-to-r from-amber-300 via-amber-200 to-orange-400 hover:from-amber-100 hover:to-orange-300 text-slate-950 active:scale-95'
                    }`}
                  >
                    {heatBonusApplied ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          +{(smartAnalysis.suggestedHeatWaterBonus || 500)}ml {isEn ? 'Added!' : 'Adicionados!'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Droplet className="w-3.5 h-3.5 fill-slate-950" />
                        <span>
                          {isEn
                            ? `Increase Goal (+${smartAnalysis.suggestedHeatWaterBonus || 500}ml)`
                            : `Aumentar Meta (+${smartAnalysis.suggestedHeatWaterBonus || 500}ml)`}
                        </span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleQuickLog(250)}
                    className="px-2.5 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1"
                  >
                    <Droplet className="w-3 h-3" />
                    <span>{isEn ? '+250ml Glass' : '+250ml Copo'}</span>
                  </button>
                </div>
              </motion.div>
            )}

            {/* Bottom Row: Visual Hydration Progress Bar & Goal Adjuster */}
            <div className="w-full pt-2 border-t border-white/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                <div className="flex items-center gap-1.5 text-xs font-bold text-white shrink-0">
                  <span className="bg-white/20 px-2 py-0.5 rounded-full text-[11px] font-black tracking-wide text-cyan-100 flex items-center gap-1">
                    <Droplet className="w-3 h-3 fill-cyan-200 text-cyan-200" />
                    {progressPercent}%
                  </span>
                  <span className="hidden sm:inline text-white/90 text-xs">
                    {isEn ? 'Daily Progress' : 'Progresso Diário'}
                  </span>
                </div>

                {/* Progress Bar Track */}
                <div 
                  className="flex-1 bg-black/25 rounded-full h-3 overflow-hidden p-0.5 border border-white/25 shadow-inner cursor-pointer"
                  onClick={() => { setShowGoalModal(true); playSfx('tap'); }}
                  title={isEn ? 'Click to adjust daily water goal' : 'Clique para ajustar meta diária de água'}
                >
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-200 via-teal-100 to-white shadow-sm"
                    initial={{ width: 0 }}
                    animate={{ width: `${progressPercent}%` }}
                    transition={{ duration: 0.8, ease: "easeOut" }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-2 text-xs shrink-0">
                <span className="font-semibold text-cyan-50 flex items-center gap-1.5">
                  <span>{currentTotalWater} / {goalWater} ml</span>
                  {isGoalReached ? (
                    <span className="text-emerald-950 font-extrabold bg-emerald-300 px-2 py-0.5 rounded-full text-[10px] flex items-center gap-0.5 shadow-sm">
                      <CheckCircle2 className="w-3 h-3" /> {isEn ? 'Goal Reached!' : 'Meta Atingida!'}
                    </span>
                  ) : (
                    <span className="text-cyan-100/90 text-[11px]">
                      {isEn ? `(${remainingMl}ml left)` : `(faltam ${remainingMl}ml)`}
                    </span>
                  )}
                </span>

                <button
                  type="button"
                  onClick={() => { setShowGoalModal(true); playSfx('tap'); }}
                  className="px-2.5 py-1 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs font-bold transition shadow-sm flex items-center gap-1 cursor-pointer"
                  title={isEn ? 'Adjust Daily Water Goal' : 'Ajustar Meta Diária de Água'}
                >
                  <Sliders className="w-3 h-3" />
                  <span>{isEn ? 'Adjust Goal' : 'Ajustar Meta'}</span>
                </button>
              </div>
            </div>

            {/* Countdown indicator bar at bottom */}
            {!showGoalModal && (
              <motion.div
                initial={{ width: "100%" }}
                animate={{ width: "0%" }}
                transition={{ duration: 8, ease: "linear" }}
                className="absolute bottom-0 left-0 h-1 bg-white/70"
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal de Meta Diária de Água */}
      {showGoalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl text-slate-800 dark:text-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-cyan-100 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400 flex items-center justify-center shadow-inner">
                  <Droplet className="w-5 h-5 fill-cyan-500 text-cyan-500" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {isEn ? 'Daily Water Intake Goal' : 'Meta Diária de Ingestão de Água'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isEn ? 'Set your ideal daily target to stay hydrated.' : 'Defina sua ingestão ideal para manter o corpo hidratado.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGoalModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Suggested by Weight */}
            {profile?.weight && (
              <div className="p-3 rounded-2xl bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-200/60 dark:border-cyan-800/50 flex items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-bold text-cyan-900 dark:text-cyan-200 block">
                    {isEn ? 'WHO guideline (35ml per kg)' : 'Recomendação OMS (35ml por kg)'}
                  </span>
                  <span className="text-cyan-700 dark:text-cyan-300">
                    {isEn
                      ? `For your weight (${profile.weight} kg): ~${Math.round(profile.weight * 35)} ml/day`
                      : `Para seu peso (${profile.weight} kg): ~${Math.round(profile.weight * 35)} ml/dia`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTempGoal(Math.round(profile.weight! * 35));
                    playSfx('tap');
                  }}
                  className="px-2.5 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl text-[11px] shrink-0 transition shadow-sm cursor-pointer"
                >
                  {isEn ? 'Apply' : 'Aplicar'}
                </button>
              </div>
            )}

            {/* Geolocation Weather & Heat Advisory Section in Goal Modal */}
            <div className={`p-3.5 rounded-2xl border transition-all text-xs space-y-2 ${
              smartAnalysis?.isHighHeat
                ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
            }`}>
              <div className="flex items-center justify-between">
                <span className="font-extrabold flex items-center gap-1.5 text-slate-900 dark:text-white">
                  <ThermometerSun className={`w-4 h-4 ${smartAnalysis?.isHighHeat ? 'text-amber-500' : 'text-cyan-500'}`} />
                  <span>{isEn ? 'GPS Heat Forecast' : 'Previsão Térmica por GPS'}</span>
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                  smartAnalysis?.isHighHeat
                    ? 'bg-amber-200 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200'
                    : 'bg-cyan-100 text-cyan-900 dark:bg-cyan-950/60 dark:text-cyan-200'
                }`}>
                  <MapPin className="w-2.5 h-2.5" />
                  {smartAnalysis?.locationName || (isEn ? 'Location unavailable' : 'Localização não obtida')}:{' '}
                  {typeof smartAnalysis?.temperature === 'number'
                    ? `${smartAnalysis.temperature}°C${smartAnalysis?.maxTemperatureToday ? ` (${isEn ? 'High' : 'Máx'} ${smartAnalysis.maxTemperatureToday}°C)` : ''}`
                    : (isEn ? 'Weather unavailable' : 'Clima indisponível')}
                </span>
              </div>

              <p className="text-slate-600 dark:text-slate-300 text-[11px] leading-relaxed">
                {smartAnalysis?.isHighHeat
                  ? (isEn
                    ? `☀️ Forecast above 30°C! We suggest adding +${smartAnalysis.suggestedHeatWaterBonus || 500}ml to offset extra hydration loss.`
                    : `☀️ Previsão acima de 30°C! Sugerimos aumentar sua meta em +${smartAnalysis.suggestedHeatWaterBonus || 500}ml para compensar a perda hídrica por transpiração.`)
                  : (isEn
                    ? 'On days above 30°C, the app detects local heat via geolocation and suggests adding +500ml to your goal.'
                    : 'Em dias com temperaturas acima de 30°C, o sistema detecta automaticamente o calor via geolocalização e sugere aumentar sua meta em +500ml.')}
              </p>

              <div className="flex items-center gap-2 pt-1 flex-wrap">
                {smartAnalysis?.isHighHeat && (
                  <button
                    type="button"
                    onClick={() => {
                      setTempGoal(prev => prev + (smartAnalysis.suggestedHeatWaterBonus || 500));
                      playSfx('tap');
                    }}
                    className="px-3 py-1.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold rounded-xl text-[11px] transition shadow-xs cursor-pointer flex items-center gap-1"
                  >
                    <Droplet className="w-3.5 h-3.5 fill-white" />
                    <span>{isEn ? `Add +${smartAnalysis.suggestedHeatWaterBonus || 500}ml` : `Adicionar +${smartAnalysis.suggestedHeatWaterBonus || 500}ml ao Campo`}</span>
                  </button>
                )}

                <button
                  type="button"
                  id="btn-toggle-simulate-heat"
                  onClick={() => {
                    const currentTest = getTestHighHeatTemperature();
                    if (currentTest !== null) {
                      setTestHighHeatTemperature(null);
                    } else {
                      setTestHighHeatTemperature(33);
                    }
                    playSfx('tap');
                  }}
                  className="px-2.5 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-[11px] border border-slate-300 dark:border-slate-600 transition cursor-pointer"
                  title={isEn ? 'Test recommendation for hot days above 30°C' : 'Testar recomendação para dias quentes acima de 30°C'}
                >
                  {getTestHighHeatTemperature() !== null
                    ? (isEn ? 'Restore Live GPS' : 'Restaurar GPS Real')
                    : (isEn ? 'Simulate Heat >30°C (33°C)' : 'Simular Calor >30°C (33°C)')}
                </button>
              </div>
            </div>

            {/* Number Input with Increment / Decrement */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                {isEn ? 'Goal in Milliliters (ml)' : 'Meta em Mililitros (ml)'}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTempGoal(prev => Math.max(500, prev - 100))}
                  className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 font-extrabold text-base flex items-center justify-center transition cursor-pointer"
                >
                  -
                </button>
                <input
                  type="number"
                  step="50"
                  min="500"
                  max="10000"
                  value={tempGoal}
                  onChange={(e) => setTempGoal(Number(e.target.value))}
                  className="flex-1 p-3 text-center text-lg font-black tracking-wider rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-cyan-500/40"
                />
                <button
                  type="button"
                  onClick={() => setTempGoal(prev => Math.min(10000, prev + 100))}
                  className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 font-extrabold text-base flex items-center justify-center transition cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            {/* Quick Preset Chips */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {isEn ? 'Preset targets' : 'Metas pré-definidas'}
              </label>
              <div className="grid grid-cols-4 gap-2">
                {[1800, 2000, 2500, 3000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => { setTempGoal(preset); playSfx('tap'); }}
                    className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                      tempGoal === preset
                        ? 'bg-cyan-600 text-white shadow-md'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {preset} ml
                  </button>
                ))}
              </div>
            </div>

            {/* Current Progress Preview */}
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">
                {isEn ? 'Intake today:' : 'Ingerido hoje:'} <strong className="text-slate-800 dark:text-slate-200">{currentTotalWater} ml</strong>
              </span>
              <span className="font-bold text-cyan-600 dark:text-cyan-400">
                {isEn ? 'New progress:' : 'Novo progresso:'} {Math.round((currentTotalWater / Math.max(tempGoal, 1)) * 100)}%
              </span>
            </div>

            {/* Modal Actions */}
            <div className="pt-2 flex gap-3">
              <button
                type="button"
                onClick={() => setShowGoalModal(false)}
                className="flex-1 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition cursor-pointer"
              >
                {isEn ? 'Cancel' : 'Cancelar'}
              </button>
              <button
                type="button"
                onClick={handleSaveGoal}
                className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-700 hover:to-teal-700 text-white font-bold text-xs shadow-lg shadow-cyan-600/20 transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                {isEn ? 'Save Goal' : 'Salvar Meta'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal de Configuração de Lembrete de Hidratação */}
      {showReminderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl text-slate-800 dark:text-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-cyan-100 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400 flex items-center justify-center shadow-inner">
                  <Bell className="w-5 h-5 text-cyan-500 animate-bounce" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {isEn ? 'Configure Hydration Reminder' : 'Configurar Lembrete de Hidratação'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isEn ? 'Set custom intervals to drink water.' : 'Defina intervalos personalizados para beber água.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowReminderModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Enable/Disable Toggle */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60">
              <div>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                  {isEn ? 'Notifications Enabled' : 'Notificações Ativas'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'Periodic alerts between 08:00 and 22:00' : 'Alertas periódicos entre 08:00 e 22:00'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => { setTempReminderEnabled(prev => !prev); playSfx('tap'); }}
                className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors duration-300 cursor-pointer ${
                  tempReminderEnabled ? 'bg-cyan-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-300 ${
                    tempReminderEnabled ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Interval Minutes Selection */}
            {tempReminderEnabled && (
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  {isEn ? 'Reminder Interval (minutes)' : 'Intervalo entre Lembretes (minutos)'}
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[30, 45, 60, 90].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => { setTempInterval(mins); playSfx('tap'); }}
                      className={`py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                        tempInterval === mins
                          ? 'bg-cyan-600 text-white shadow-md'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {mins} min
                    </button>
                  ))}
                </div>
                <div className="pt-1">
                  <input
                    type="range"
                    min="15"
                    max="180"
                    step="15"
                    value={tempInterval}
                    onChange={(e) => setTempInterval(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 mt-1 font-mono">
                    <span>15 min</span>
                    <span className="font-bold text-cyan-600 dark:text-cyan-400">
                      {isEn ? `Current: ${tempInterval} minutes` : `Atual: ${tempInterval} minutos`}
                    </span>
                    <span>180 min</span>
                  </div>
                </div>
              </div>
            )}

            {/* Modal Actions */}
            <div className="pt-2 flex gap-3">
              <button
                type="button"
                onClick={() => setShowReminderModal(false)}
                className="flex-1 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition cursor-pointer"
              >
                {isEn ? 'Cancel' : 'Cancelar'}
              </button>
              <button
                type="button"
                onClick={handleSaveReminder}
                className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-700 hover:to-teal-700 text-white font-bold text-xs shadow-lg shadow-cyan-600/20 transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                {isEn ? 'Save Reminders' : 'Salvar Lembretes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
