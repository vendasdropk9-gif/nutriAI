import React, { useState, useMemo } from 'react';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, 
  CartesianGrid, Tooltip, ReferenceLine, Cell 
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Droplets, Target, CheckCircle2, TrendingUp, Sparkles, 
  Volume2, Plus, Bell, Calendar, Award, Info, ChevronRight,
  Clock, Settings, Undo2
} from 'lucide-react';
import { UserProfile, WaterPushScheduleConfig } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import { speak } from '../lib/speech';
import { MALU_VOICE_ID } from '../lib/maluVoice';
import { useLanguage } from '../contexts/LanguageContext';
import { WaterRemindersModal } from './WaterRemindersModal';
import { 
  snoozeWaterReminder, 
  cancelWaterReminderSnooze, 
  resolveWaterPushConfig 
} from '../lib/waterPushScheduler';
import {
  appendHydrationLogToProfile,
  canAppendWaterClick,
  getLocalDateKey,
  getTodayHydrationLogs,
  getUnifiedWaterGoalMl,
  removeLastTodayHydrationLogFromProfile,
} from '../lib/hydrationUtils';

interface WeeklyWaterIntakeBarChartProps {
  profile?: UserProfile | null;
  onUpdateProfile?: (updater: (prev: UserProfile | null) => UserProfile | null) => void;
  addNotification?: (notif: { title: string; message: string; type: any }) => void;
  className?: string;
}

interface DayWaterData {
  dateKey: string;
  dayShort: string;
  dayLabel: string;
  amount: number;
  goal: number;
  percentage: number;
  isGoalReached: boolean;
  isToday: boolean;
  logCount: number;
}

export function WeeklyWaterIntakeBarChart({
  profile,
  onUpdateProfile,
  addNotification,
  className = ''
}: WeeklyWaterIntakeBarChartProps) {
  const { language } = useLanguage();
  const isEn = (language || 'pt-BR').toLowerCase().startsWith('en');
  const localeStr = isEn ? 'en-US' : 'pt-BR';
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [isMaluSpeaking, setIsMaluSpeaking] = useState(false);
  const [isRemindersModalOpen, setIsRemindersModalOpen] = useState(false);

  // Daily target water (ml) from single unified goals source
  const dailyGoal = useMemo(() => {
    return getUnifiedWaterGoalMl(profile);
  }, [profile]);

  const todayHydrationCount = getTodayHydrationLogs(profile).length;

  // Generate 7-day weekly dataset (real logs only, 0 when unlogged)
  const weeklyData = useMemo<DayWaterData[]>(() => {
    const logs = profile?.hydrationLogs || [];
    const today = new Date();
    const todayKey = getLocalDateKey(today);

    // Build map of last 7 days
    const dayMap = new Map<string, { amount: number; count: number }>();
    const dateKeys: string[] = [];

    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = getLocalDateKey(d);
      dateKeys.push(key);
      dayMap.set(key, { amount: 0, count: 0 });
    }

    // Accumulate actual logs
    logs.forEach(log => {
      const dateKey = getLocalDateKey(log.date);
      if (dayMap.has(dateKey)) {
        const curr = dayMap.get(dateKey)!;
        dayMap.set(dateKey, {
          amount: curr.amount + (Number(log.amount) || 0),
          count: curr.count + 1
        });
      }
    });

    return dateKeys.map((dateKey) => {
      const dObj = new Date(dateKey + 'T12:00:00');
      const isToday = dateKey === todayKey;
      const dayShort = dObj.toLocaleDateString(localeStr, { weekday: 'short' }).replace('.', '');
      const dayFormatted = dayShort.charAt(0).toUpperCase() + dayShort.slice(1);
      const dayNum = dObj.getDate();
      const monthNum = dObj.getMonth() + 1;
      const dayLabel = isEn
        ? `${dayFormatted} (${monthNum.toString().padStart(2, '0')}/${dayNum.toString().padStart(2, '0')})`
        : `${dayFormatted} (${dayNum.toString().padStart(2, '0')}/${monthNum.toString().padStart(2, '0')})`;

      const entry = dayMap.get(dateKey)!;
      const amount = Math.round(entry.amount);
      const percentage = dailyGoal > 0 ? Math.min(100, Math.round((amount / dailyGoal) * 100)) : 0;
      const isGoalReached = amount >= dailyGoal && amount > 0;

      return {
        dateKey,
        dayShort: dayFormatted,
        dayLabel,
        amount,
        goal: dailyGoal,
        percentage,
        isGoalReached,
        isToday,
        logCount: entry.count
      };
    });
  }, [profile?.hydrationLogs, dailyGoal, localeStr, isEn]);

  // Weekly stats (honest zeros when there are no logs yet)
  const weeklyStats = useMemo(() => {
    const loggedDays = weeklyData.filter(d => d.amount > 0);
    const totalAmount = weeklyData.reduce((acc, curr) => acc + curr.amount, 0);
    const avgAmount = loggedDays.length > 0 ? Math.round(totalAmount / loggedDays.length) : 0;
    const daysReached = weeklyData.filter(d => d.isGoalReached).length;
    const avgPercentage = dailyGoal > 0 ? Math.round((avgAmount / dailyGoal) * 100) : 0;
    const todayData = weeklyData.find(d => d.isToday) || weeklyData[weeklyData.length - 1];

    return {
      totalAmount,
      avgAmount,
      daysReached,
      avgPercentage,
      hasLogs: totalAmount > 0,
      todayAmount: todayData?.amount || 0,
      todayPercent: todayData?.percentage || 0,
      todayReached: todayData?.isGoalReached || false
    };
  }, [weeklyData, dailyGoal]);

  // Selected day detail
  const selectedDay = useMemo(() => {
    if (!selectedDayKey) return null;
    return weeklyData.find(d => d.dateKey === selectedDayKey) || null;
  }, [weeklyData, selectedDayKey]);

  // Fast quick add water helper with double-click guard
  const handleQuickAddWater = (addedAmount: number) => {
    if (!onUpdateProfile || !canAppendWaterClick()) return;
    playSfx('crystal');
    vibrate([20, 30]);

    onUpdateProfile(prev => appendHydrationLogToProfile(prev, addedAmount, 'Filtrada'));

    if (addNotification) {
      addNotification({
        title: isEn ? '💧 Water Logged!' : '💧 Água Registrada!',
        message: isEn ? `+${addedAmount}ml added to today's intake.` : `+${addedAmount}ml adicionados ao seu consumo de hoje.`,
        type: 'success'
      });
    }
  };

  const handleUndoLastWater = () => {
    if (!onUpdateProfile || todayHydrationCount === 0) return;
    playSfx('tap');
    vibrate(15);
    let removedAmount = 0;
    onUpdateProfile(prev => {
      const { nextProfile, removedLog } = removeLastTodayHydrationLogFromProfile(prev);
      removedAmount = removedLog?.amount || 0;
      return nextProfile;
    });
    if (addNotification && removedAmount > 0) {
      addNotification({
        title: isEn ? 'Entry undone' : 'Registro desfeito',
        message: isEn ? `Last ${removedAmount}ml entry was removed.` : `Último registro de ${removedAmount}ml foi removido.`,
        type: 'info'
      });
    }
  };

  // Malu speech synthesis for weekly water summary
  const handleMaluSpeechAnalysis = () => {
    playSfx('pop');
    vibrate(20);
    setIsMaluSpeaking(true);

    const speechText = isEn
      ? `Hi! Here is your weekly hydration summary. You reached your daily goal of ${dailyGoal} ml on ${weeklyStats.daysReached} of the 7 days tracked, averaging ${weeklyStats.avgAmount} ml per day. Today you drank ${weeklyStats.todayAmount} ml, which is ${weeklyStats.todayPercent}% of your goal. Keep staying hydrated to support cellular absorption and metabolism!`
      : `Olá! Aqui está o resumo da sua hidratação semanal. Você atingiu sua meta diária de ${dailyGoal} ml em ${weeklyStats.daysReached} dos 7 dias analisados, com uma média de ${weeklyStats.avgAmount} ml por dia. Hoje você consumiu ${weeklyStats.todayAmount} ml, o que representa ${weeklyStats.todayPercent}% da meta. Mantenha sua hidratação em dia para otimizar a absorção celular e o metabolismo!`;

    speak(speechText, {
      voice: MALU_VOICE_ID,
      lang: localeStr
    });

    setTimeout(() => {
      setIsMaluSpeaking(false);
    }, 6000);
  };

  // Update schedule config helper for WaterRemindersModal
  const handleUpdateScheduleConfig = (nextConfig: WaterPushScheduleConfig) => {
    if (!onUpdateProfile) return;
    onUpdateProfile(prev => {
      if (!prev) return null;
      return {
        ...prev,
        waterPushSchedule: nextConfig
      };
    });
  };

  const currentWaterConfig = useMemo(() => resolveWaterPushConfig(profile || null), [profile?.waterPushSchedule]);
  const isSnoozed = Boolean(
    currentWaterConfig.snoozeUntil && new Date(currentWaterConfig.snoozeUntil).getTime() > Date.now()
  );
  const snoozeTime = currentWaterConfig.snoozeUntil
    ? new Date(currentWaterConfig.snoozeUntil).toLocaleTimeString(localeStr, { hour: '2-digit', minute: '2-digit' })
    : '';
  const snoozeMinutesLeft = currentWaterConfig.snoozeUntil
    ? Math.max(1, Math.round((new Date(currentWaterConfig.snoozeUntil).getTime() - Date.now()) / 60000))
    : 0;

  const handleSnooze = (minutes: 15 | 30) => {
    playSfx('crystal');
    vibrate([20, 40]);
    const { nextConfig, snoozeTimeStr } = snoozeWaterReminder(profile || null, minutes);
    if (onUpdateProfile) {
      onUpdateProfile(prev => prev ? { ...prev, waterPushSchedule: nextConfig } : null);
    }
    if (addNotification) {
      addNotification({
        title: isEn ? '⏰ Water Reminder Snoozed!' : '⏰ Lembrete de Água Adiado!',
        message: isEn
          ? `Next water reminder snoozed by ${minutes} minutes (until ${snoozeTimeStr}).`
          : `Próximo lembrete de água adiado em ${minutes} minutos (para as ${snoozeTimeStr}).`,
        type: 'info'
      });
    }
    speak(
      isEn
        ? `Next water reminder snoozed by ${minutes} minutes. I'll remind you at ${snoozeTimeStr}!`
        : `Próximo lembrete de água adiado em ${minutes} minutos. Te aviso às ${snoozeTimeStr}!`,
      {
        voice: MALU_VOICE_ID,
        lang: localeStr
      }
    );
  };

  const handleCancelSnooze = () => {
    playSfx('tap');
    vibrate(15);
    const nextConfig = cancelWaterReminderSnooze(profile || null);
    if (onUpdateProfile) {
      onUpdateProfile(prev => prev ? { ...prev, waterPushSchedule: nextConfig } : null);
    }
    if (addNotification) {
      addNotification({
        title: isEn ? '⏰ Snooze Canceled' : '⏰ Adiamento Cancelado',
        message: isEn ? 'Your regular reminder schedule has been restored.' : 'O cronograma regular de lembretes foi restaurado.',
        type: 'info'
      });
    }
  };

  return (
    <div className={`card-premium p-6 sm:p-8 rounded-[32px] w-full border border-sky-500/20 bg-slate-900/90 shadow-2xl relative overflow-hidden ${className}`}>
      {/* Background Accent Glow */}
      <div className="absolute top-0 right-0 w-80 h-80 bg-sky-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
      <div className="absolute bottom-0 left-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none -ml-20 -mb-20" />

      {/* Header Bar */}
      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-sky-600/30 shrink-0">
            <Droplets className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xl sm:text-2xl font-black font-display tracking-tight text-white flex items-center gap-2">
                {isEn ? 'Weekly Water Intake' : 'Ingestão de Água Semanal'}
              </h3>
              <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30 font-mono font-bold uppercase tracking-wider">
                {isEn ? 'Recharts • 7 Days' : 'Recharts • 7 Dias'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
              {isEn
                ? 'Day-by-day tracking of your hydration goal throughout the week.'
                : 'Acompanhamento dia a dia da meta hídrica alcançada ao longo da semana.'}
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            data-malu-voice-id={MALU_VOICE_ID}
            onClick={handleMaluSpeechAnalysis}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md active:scale-95 border ${
              isMaluSpeaking 
                ? 'bg-sky-500 text-white border-sky-400 shadow-sky-500/30' 
                : 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-slate-700'
            }`}
            title={isEn ? "Hear Malu's hydration summary (Aoede voice)" : "Ouvir análise de hidratação com a voz da Malu (Aoede)"}
          >
            <Volume2 className={`w-4 h-4 ${isMaluSpeaking ? 'animate-bounce text-white' : 'text-sky-400'}`} />
            <span>{isEn ? 'Hear Malu' : 'Ouvir Malu'}</span>
          </button>

          <button
            type="button"
            data-malu-voice-id={MALU_VOICE_ID}
            onClick={() => {
              playSfx('tap');
              vibrate(15);
              setIsRemindersModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-gradient-to-r from-sky-600 to-teal-600 hover:from-sky-500 hover:to-teal-500 text-white transition-all cursor-pointer shadow-md shadow-sky-600/20 active:scale-95"
            title={isEn ? 'Open Water Reminders modal synced with your circadian cycle' : 'Abrir modal Gerenciar Lembretes de Água sincronizado com o ciclo circadiano'}
          >
            <Bell className="w-4 h-4" />
            <span>{isEn ? 'Manage Reminders ⏰' : 'Gerenciar Lembretes ⏰'}</span>
          </button>
        </div>
      </div>

      {/* Quick 1-Touch Snooze & Modal Access Toolbar */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-950/80 border border-sky-500/30 rounded-2xl my-5 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                {isEn ? 'Hydration Reminders' : 'Lembretes de Hidratação'}
              </span>
              {isSnoozed ? (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-mono border border-amber-500/30 font-bold flex items-center gap-1">
                  <span>{isEn ? `Snoozed until ${snoozeTime}` : `Adiado até ${snoozeTime}`}</span>
                  <span className="opacity-80">{isEn ? `(${snoozeMinutesLeft}m left)` : `(${snoozeMinutesLeft}m restantes)`}</span>
                </span>
              ) : (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-mono border border-emerald-500/25">
                  {isEn ? 'Active • Circadian Rhythm' : 'Ativo • Ritmo Circadiano'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {isSnoozed
                ? (isEn ? 'Next daytime reminder temporarily snoozed.' : 'Próximo lembrete solar adiado temporariamente.')
                : (isEn ? 'Snooze the next reminder in one tap:' : 'Adie o próximo lembrete com apenas um toque:')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Quick Snooze +15 min Button */}
          <button
            type="button"
            data-malu-voice-id={MALU_VOICE_ID}
            onClick={() => handleSnooze(15)}
            className="px-3.5 py-2 rounded-xl bg-sky-600/30 hover:bg-sky-600 text-sky-200 hover:text-white border border-sky-500/40 font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-sm"
            title={isEn ? 'Snooze next water reminder by 15 minutes' : 'Adiar próximo lembrete de água em 15 minutos com apenas um toque'}
          >
            <Clock className="w-3.5 h-3.5 text-sky-300" />
            <span>{isEn ? 'Snooze +15 min' : 'Adiar +15 min'}</span>
          </button>

          {/* Quick Snooze +30 min Button */}
          <button
            type="button"
            data-malu-voice-id={MALU_VOICE_ID}
            onClick={() => handleSnooze(30)}
            className="px-3.5 py-2 rounded-xl bg-teal-600/30 hover:bg-teal-600 text-teal-200 hover:text-white border border-teal-500/40 font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-sm"
            title={isEn ? 'Snooze next water reminder by 30 minutes' : 'Adiar próximo lembrete de água em 30 minutos com apenas um toque'}
          >
            <Clock className="w-3.5 h-3.5 text-teal-300" />
            <span>{isEn ? 'Snooze +30 min' : 'Adiar +30 min'}</span>
          </button>

          {/* Cancel Snooze Button if active */}
          {isSnoozed && (
            <button
              type="button"
              data-malu-voice-id={MALU_VOICE_ID}
              onClick={handleCancelSnooze}
              className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 text-xs font-bold transition-all cursor-pointer"
              title={isEn ? 'Restore regular reminder schedule' : 'Restaurar cronograma normal de lembretes'}
            >
              {isEn ? 'Restore' : 'Restaurar'}
            </button>
          )}

          {/* Quick Access to Modal Button */}
          <button
            type="button"
            data-malu-voice-id={MALU_VOICE_ID}
            onClick={() => {
              playSfx('tap');
              vibrate(15);
              setIsRemindersModalOpen(true);
            }}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
            title={isEn ? 'Quick access to Manage Water Reminders' : 'Acesso rápido ao modal Gerenciar Lembretes de Água'}
          >
            <Settings className="w-3.5 h-3.5 text-slate-400" />
            <span>{isEn ? 'Manage Reminders' : 'Gerenciar Lembretes'}</span>
          </button>
        </div>
      </div>

      {/* Metric Cards Banner */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 my-6 relative z-10">
        {/* Meta Diária */}
        <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/70 shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block flex items-center gap-1">
            <Target className="w-3.5 h-3.5 text-sky-400" /> {isEn ? 'Daily Goal' : 'Meta Diária'}
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-black text-white font-mono tabular-nums">
              {dailyGoal.toLocaleString(localeStr)}
            </span>
            <span className="text-xs text-slate-400 font-medium">ml</span>
          </div>
          <span className="text-[10px] text-slate-400 block mt-0.5">
            {isEn ? 'Tailored to your profile' : 'Personalizada ao seu perfil'}
          </span>
        </div>

        {/* Média Semanal */}
        <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/70 shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" /> {isEn ? 'Weekly Avg' : 'Média Semanal'}
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-black text-white font-mono tabular-nums">
              {weeklyStats.avgAmount.toLocaleString(localeStr)}
            </span>
            <span className="text-xs text-slate-400 font-medium">{isEn ? 'ml/day' : 'ml/dia'}</span>
          </div>
          <span className={`text-[10px] font-bold block mt-0.5 ${weeklyStats.avgPercentage >= 100 ? 'text-emerald-400' : 'text-amber-400'}`}>
            {isEn ? `${weeklyStats.avgPercentage}% of daily goal` : `${weeklyStats.avgPercentage}% da meta diária`}
          </span>
        </div>

        {/* Metas Batidas */}
        <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/70 shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-amber-400" /> {isEn ? 'Goals Hit' : 'Metas Batidas'}
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-black text-emerald-400 font-mono tabular-nums">
              {weeklyStats.daysReached}
            </span>
            <span className="text-xs text-slate-400 font-medium">{isEn ? '/ 7 days' : '/ 7 dias'}</span>
          </div>
          <span className="text-[10px] text-slate-400 block mt-0.5 font-medium">
            {isEn ? `${Math.round((weeklyStats.daysReached / 7) * 100)}% consistency` : `${Math.round((weeklyStats.daysReached / 7) * 100)}% de consistência`}
          </span>
        </div>

        {/* Hoje */}
        <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-950/60 to-slate-800/80 border border-sky-500/30 shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400 block flex items-center gap-1">
            <Droplets className="w-3.5 h-3.5 text-sky-400" /> {isEn ? 'Today' : 'Hoje'}
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-xl sm:text-2xl font-black text-white font-mono tabular-nums">
              {weeklyStats.todayAmount.toLocaleString(localeStr)}
            </span>
            <span className="text-xs text-slate-400 font-medium">ml</span>
          </div>
          <span className={`text-[10px] font-bold block mt-0.5 ${weeklyStats.todayReached ? 'text-emerald-400' : 'text-sky-300'}`}>
            {isEn ? `${weeklyStats.todayPercent}% reached` : `${weeklyStats.todayPercent}% atingido`} {weeklyStats.todayReached && '🎉'}
          </span>
        </div>
      </div>

      {/* Main Recharts Bar Chart Area */}
      <div className="relative z-10 w-full bg-slate-950/60 rounded-3xl p-4 sm:p-6 border border-slate-800 shadow-inner">
        {!weeklyStats.hasLogs && (
          <div className="mb-4 px-4 py-2.5 rounded-2xl bg-slate-900/90 border border-slate-700/70 text-xs text-slate-300 flex items-center justify-between gap-2">
            <span>{isEn ? 'No hydration logs in the last 7 days yet.' : 'Sem registros de hidratação ainda nos últimos 7 dias.'}</span>
            <span className="text-sky-400 font-bold">{isEn ? `Daily goal: ${dailyGoal} ml` : `Meta diária: ${dailyGoal} ml`}</span>
          </div>
        )}
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 font-bold text-emerald-400">
              <span className="w-3 h-3 rounded-md bg-emerald-500 shadow-sm shadow-emerald-500/50" />
              {isEn ? 'Goal Reached (≥ 100%)' : 'Meta Atingida (≥ 100%)'}
            </span>
            <span className="flex items-center gap-1.5 font-bold text-sky-400">
              <span className="w-3 h-3 rounded-md bg-sky-500 shadow-sm shadow-sky-500/50" />
              {isEn ? 'In Progress (< 100%)' : 'Em Progresso (< 100%)'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-slate-400 font-medium">
            <span className="w-4 h-0.5 border-t-2 border-dashed border-sky-400" />
            <span>{isEn ? `Goal Line: ${dailyGoal}ml` : `Linha de Meta: ${dailyGoal}ml`}</span>
          </div>
        </div>

        {/* Recharts Bar Chart Container */}
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={weeklyData}
              margin={{ top: 20, right: 12, left: -8, bottom: 8 }}
              onClick={(state: any) => {
                if (state && state.activePayload && state.activePayload.length > 0) {
                  const clickedData = state.activePayload[0].payload as DayWaterData;
                  setSelectedDayKey(clickedData.dateKey);
                  playSfx('pop');
                  vibrate(10);
                }
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.35} vertical={false} />
              
              <XAxis 
                dataKey="dayShort" 
                stroke="#94a3b8" 
                tick={{ fontSize: 12, fill: '#94a3b8', fontWeight: 600 }}
                axisLine={{ stroke: '#334155' }}
                tickLine={false}
              />

              <YAxis 
                stroke="#94a3b8" 
                tick={{ fontSize: 11, fill: '#94a3b8' }}
                axisLine={false}
                tickLine={false}
                unit="ml"
                domain={[0, (dataMax: number) => Math.max(dailyGoal + 500, Math.ceil(dataMax * 1.15))]}
              />

              <Tooltip 
                cursor={{ fill: 'rgba(255, 255, 255, 0.04)' }}
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const item = payload[0].payload as DayWaterData;
                    return (
                      <div className="bg-slate-900/95 border border-sky-500/40 rounded-2xl p-3.5 shadow-2xl backdrop-blur-md text-white min-w-[210px]">
                        <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2">
                          <span className="font-bold text-xs text-slate-200">{item.dayLabel}</span>
                          {item.isToday && (
                            <span className="text-[10px] px-2 py-0.2 rounded-full bg-sky-500/20 text-sky-300 font-bold">
                              {isEn ? 'Today' : 'Hoje'}
                            </span>
                          )}
                        </div>

                        <div className="space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">{isEn ? 'Consumed:' : 'Consumido:'}</span>
                            <span className="font-black text-white font-mono tabular-nums">
                              {item.amount.toLocaleString(localeStr)} ml
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">{isEn ? 'Daily Goal:' : 'Meta Diária:'}</span>
                            <span className="font-bold text-sky-400 font-mono tabular-nums">
                              {item.goal.toLocaleString(localeStr)} ml
                            </span>
                          </div>
                          <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                            <span className="text-slate-400">{isEn ? 'Progress:' : 'Progresso:'}</span>
                            <span className={`font-black font-mono tabular-nums ${item.isGoalReached ? 'text-emerald-400' : 'text-amber-400'}`}>
                              {item.percentage}%
                            </span>
                          </div>
                        </div>

                        <div className={`mt-2.5 py-1 px-2.5 rounded-xl text-center text-[10px] font-black ${
                          item.isGoalReached 
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' 
                            : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                        }`}>
                          {item.isGoalReached 
                            ? (isEn ? `✓ Goal reached (+${Math.max(0, item.amount - item.goal)}ml)` : `✓ Meta batida (+${Math.max(0, item.amount - item.goal)}ml)`)
                            : (isEn ? `${Math.max(0, item.goal - item.amount)}ml left to goal` : `Faltam ${Math.max(0, item.goal - item.amount)}ml para a meta`)}
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />

              {/* Reference Line for Daily Water Target */}
              <ReferenceLine 
                y={dailyGoal} 
                stroke="#38BDF8" 
                strokeDasharray="4 4" 
                strokeWidth={2}
                label={{ 
                  value: isEn ? `Goal: ${dailyGoal}ml` : `Meta: ${dailyGoal}ml`, 
                  fill: '#38BDF8', 
                  position: 'top', 
                  fontSize: 11,
                  fontWeight: 'bold' 
                }} 
              />

              {/* Weekly Water Bars with Dynamic Goal Colors */}
              <Bar 
                dataKey="amount" 
                radius={[8, 8, 0, 0]} 
                maxBarSize={48}
                animationDuration={900}
              >
                {weeklyData.map((entry) => (
                  <Cell 
                    key={`bar-cell-${entry.dateKey}`}
                    fill={entry.isGoalReached ? '#10B981' : '#0284C7'}
                    className="hover:opacity-85 transition-opacity cursor-pointer"
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Interactive Bar Selected Day Details Card */}
        {selectedDay && (
          <motion.div 
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 p-4 rounded-2xl bg-slate-900 border border-slate-700/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${selectedDay.isGoalReached ? 'bg-emerald-500 shadow-md shadow-emerald-500/50' : 'bg-sky-500'}`} />
              <div>
                <h4 className="font-bold text-white text-sm">
                  {selectedDay.dayLabel} {selectedDay.isToday && (isEn ? '• Today' : '• Hoje')}
                </h4>
                <p className="text-xs text-slate-400">
                  {isEn
                    ? `Total of ${selectedDay.amount} ml (${selectedDay.percentage}% of ${selectedDay.goal} ml goal).`
                    : `Total de ${selectedDay.amount} ml (${selectedDay.percentage}% da meta de ${selectedDay.goal} ml).`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <span className={`px-2.5 py-1 rounded-xl text-xs font-black ${
                selectedDay.isGoalReached 
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' 
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
              }`}>
                {selectedDay.isGoalReached ? (isEn ? 'Goal Reached 🎉' : 'Meta Conquistada 🎉') : (isEn ? `${selectedDay.percentage}% of goal` : `${selectedDay.percentage}% da meta`)}
              </span>
              <button
                type="button"
                onClick={() => setSelectedDayKey(null)}
                className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded-lg hover:bg-slate-800 transition"
              >
                {isEn ? 'Close' : 'Fechar'}
              </button>
            </div>
          </motion.div>
        )}
      </div>

      {/* Quick Action Footer: Add Water directly to Today's Count */}
      <div className="mt-5 pt-4 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 relative z-10">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
          <span>{isEn ? 'Quickly log the glass you just drank:' : 'Registre rapidamente o copo que acabou de beber:'}</span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-malu-voice-id={MALU_VOICE_ID}
            onClick={() => handleQuickAddWater(250)}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-sky-600/30 active:scale-95 transition-all cursor-pointer"
            title={isEn ? 'Add 250ml of water' : 'Adicionar 250ml de água'}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+250 ml</span>
          </button>

          <button
            type="button"
            data-malu-voice-id={MALU_VOICE_ID}
            onClick={() => handleQuickAddWater(500)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-blue-600/30 active:scale-95 transition-all cursor-pointer"
            title={isEn ? 'Add 500ml of water' : 'Adicionar 500ml de água'}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+500 ml</span>
          </button>

          {todayHydrationCount > 0 && (
            <button
              type="button"
              onClick={handleUndoLastWater}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-700 active:scale-95 transition-all cursor-pointer"
              title={isEn ? "Undo today's last water log" : "Desfazer último registro de água de hoje"}
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>{isEn ? 'Undo last' : 'Desfazer último'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Integrated Water Reminders Circadian Modal */}
      <WaterRemindersModal
        isOpen={isRemindersModalOpen}
        onClose={() => setIsRemindersModalOpen(false)}
        profile={profile || null}
        onUpdateConfig={handleUpdateScheduleConfig}
        addNotification={addNotification || ((n) => console.log(n))}
        updateProfile={onUpdateProfile || (() => {})}
      />
    </div>
  );
}

export default WeeklyWaterIntakeBarChart;
