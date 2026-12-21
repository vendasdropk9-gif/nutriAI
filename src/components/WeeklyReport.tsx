/* eslint-disable i18next/no-literal-string */
import React, { useState, useMemo, useEffect } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { 
  ResponsiveContainer, 
  ComposedChart,
  BarChart, 
  Bar, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend,
  ReferenceLine,
  Cell
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';
import confetti from 'canvas-confetti';
import { 
  Flame, 
  Sparkles, 
  Calendar, 
  Utensils, 
  TrendingUp, 
  CheckCircle2, 
  AlertCircle, 
  Volume2, 
  ChevronRight,
  Target,
  Award,
  Zap,
  ShieldCheck,
  ArrowUpRight,
  Download
} from 'lucide-react';
import { UserProfile, IntakeLog } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, stopSpeech } from '../lib/speech';
import { useLanguage } from '../contexts/LanguageContext';
import { resolveUnifiedDailyGoals, applyUnifiedGoalsToProfile } from '../lib/nutritionGoals';

interface WeeklyReportProps {
  profile: UserProfile | null;
  onNavigate?: (tabId: string) => void;
  onUpdateProfile?: (updater: (prev: UserProfile | null) => UserProfile | null) => void;
}

type MetricView = 'calories' | 'macros' | 'protein' | 'carbs' | 'fat';

export function WeeklyReport({ profile, onNavigate, onUpdateProfile }: WeeklyReportProps) {
  const { t, language } = useLanguage();
  const isEn = Boolean(language?.toLowerCase().startsWith('en'));
  const localeStr = isEn ? 'en-US' : 'pt-BR';
  const [metricView, setMetricView] = useState<MetricView>('calories');
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Targets from single unified nutrition goals source
  const unifiedGoals = useMemo(() => resolveUnifiedDailyGoals(profile), [profile]);
  const targetCalories = unifiedGoals.kcal;
  const targetProtein = unifiedGoals.proteinG;
  const targetCarbs = unifiedGoals.carbsG;
  const targetFat = unifiedGoals.fatG;

  const [isEditingCalorieGoal, setIsEditingCalorieGoal] = useState(false);
  const [tempCalorieGoal, setTempCalorieGoal] = useState(targetCalories);

  useEffect(() => {
    setTempCalorieGoal(targetCalories);
  }, [targetCalories]);

  const handleSaveCalorieGoal = () => {
    playSfx('success');
    vibrate(20);
    if (onUpdateProfile) {
      onUpdateProfile(prev => {
        if (!prev) return null;
        return applyUnifiedGoalsToProfile(prev, {
          kcal: tempCalorieGoal,
          proteinG: Math.round((tempCalorieGoal * 0.3) / 4),
          carbsG: Math.round((tempCalorieGoal * 0.45) / 4),
          fatG: Math.round((tempCalorieGoal * 0.25) / 9),
        });
      });
    }
    setIsEditingCalorieGoal(false);
  };

  // Compute 7 calendar days up to today
  const weeklyData = useMemo(() => {
    const days: Array<{
      dateStr: string;
      dayLabel: string;
      fullDateStr: string;
      isToday: boolean;
      calories: number;
      calorieGoal: number;
      protein: number;
      proteinGoal: number;
      carbs: number;
      carbsGoal: number;
      fat: number;
      fatGoal: number;
      fiber: number;
      fiberGoal: number;
      loggedMealsCount: number;
      mealsList: string[];
      goalReached: boolean;
      complianceRate: number;
    }> = [];

    const dayNames = isEn
      ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      : ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const logs = profile?.intakeLogs || [];
    const targetFiber = 25; // Recommended daily fiber goal (g)

    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dayLabel = i === 0 ? (isEn ? 'Today' : 'Hoje') : dayNames[d.getDay()];
      const fullDateStr = d.toLocaleDateString(localeStr, { day: '2-digit', month: '2-digit' });
      const isToday = i === 0;

      // Filter intake logs for this specific date
      const matchingLogs = logs.filter(log => log.date && log.date.startsWith(dateStr));

      let calories = 0;
      let protein = 0;
      let carbs = 0;
      let fat = 0;
      let fiber = 0;
      const mealsList: string[] = [];

      if (matchingLogs.length > 0) {
        matchingLogs.forEach(l => {
          calories += Number(l.actual?.calories || l.planned?.calories || 0);
          protein += Number(l.actual?.protein || l.planned?.protein || 0);
          carbs += Number(l.actual?.carbs || l.planned?.carbs || 0);
          fat += Number(l.actual?.fat || l.planned?.fat || 0);
          fiber += Number(l.actual?.fiber || l.planned?.fiber || 0);
          if (l.recipeName) mealsList.push(l.recipeName);
        });
      }

      const complianceRate = targetCalories > 0 ? Math.round((calories / targetCalories) * 100) : 0;
      const goalReached = calories > 0 && complianceRate >= 85 && complianceRate <= 115;

      days.push({
        dateStr,
        dayLabel,
        fullDateStr,
        isToday,
        calories: Math.round(calories),
        calorieGoal: targetCalories,
        protein: Math.round(protein),
        proteinGoal: targetProtein,
        carbs: Math.round(carbs),
        carbsGoal: targetCarbs,
        fat: Math.round(fat),
        fatGoal: targetFat,
        fiber: Math.round(fiber),
        fiberGoal: targetFiber,
        loggedMealsCount: matchingLogs.length,
        mealsList,
        goalReached,
        complianceRate,
      });
    }


    return days;
  }, [profile?.intakeLogs, targetCalories, targetProtein, targetCarbs, targetFat, isEn, localeStr]);

  // Aggregate weekly statistics (honest 0s when no logs exist)
  const summaryStats = useMemo(() => {
    const validDays = weeklyData.filter(d => d.calories > 0);
    const hasLogs = validDays.length > 0;

    const totalCal = validDays.reduce((acc, d) => acc + d.calories, 0);
    const totalProt = validDays.reduce((acc, d) => acc + d.protein, 0);
    const totalCarb = validDays.reduce((acc, d) => acc + d.carbs, 0);
    const totalFat = validDays.reduce((acc, d) => acc + d.fat, 0);

    const avgCal = hasLogs ? Math.round(totalCal / validDays.length) : 0;
    const avgProt = hasLogs ? Math.round(totalProt / validDays.length) : 0;
    const avgCarb = hasLogs ? Math.round(totalCarb / validDays.length) : 0;
    const avgFat = hasLogs ? Math.round(totalFat / validDays.length) : 0;

    const daysOnTarget = weeklyData.filter(d => d.goalReached).length;
    const consistencyPercentage = Math.round((daysOnTarget / 7) * 100);

    return {
      hasLogs,
      avgCal,
      avgProt,
      avgCarb,
      avgFat,
      daysOnTarget,
      consistencyPercentage,
      calGoalRatio: targetCalories > 0 ? Math.round((avgCal / targetCalories) * 100) : 0,
      protGoalRatio: targetProtein > 0 ? Math.round((avgProt / targetProtein) * 100) : 0,
      carbGoalRatio: targetCarbs > 0 ? Math.round((avgCarb / targetCarbs) * 100) : 0,
      fatGoalRatio: targetFat > 0 ? Math.round((avgFat / targetFat) * 100) : 0,
    };
  }, [weeklyData, targetCalories, targetProtein, targetCarbs, targetFat]);

  // Malu Voice Audio Summary using Aoede voice as per mandatory rule
  const handlePlayVoiceSummary = () => {
    if (isSpeaking) {
      stopSpeech();
      setIsSpeaking(false);
      return;
    }

    playSfx('tap');
    vibrate(20);
    setIsSpeaking(true);

    const message = language?.startsWith('en')
      ? `Here is your 7-day nutritional summary. Your daily average intake was ${summaryStats.avgCal} calories, which represents ${summaryStats.calGoalRatio}% of your goal. You achieved your caloric target in ${summaryStats.daysOnTarget} out of 7 days, with an average of ${summaryStats.avgProt} grams of protein daily. Keep up the great consistency!`
      : `Aqui está o seu relatório semanal dos últimos 7 dias. Sua média diária de ingestão foi de ${summaryStats.avgCal} calorias, representando ${summaryStats.calGoalRatio}% da sua meta. Você alcançou a meta calórica em ${summaryStats.daysOnTarget} de 7 dias da semana, com uma ingestão média de ${summaryStats.avgProt} gramas de proteína por dia. Parabéns pela consistência no seu plano alimentar!`;

    speak(message, {
      voice: 'Aoede',
      lang: language || 'pt-BR',
      onEnded: () => setIsSpeaking(false),
      onError: () => setIsSpeaking(false)
    });
  };

  // Export to PDF
  const handleExportPDF = () => {
    playSfx('success');
    vibrate(20);
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text(
      isEn
        ? `Weekly Report - ${new Date().toLocaleDateString(localeStr)}`
        : `Relatório Semanal - ${new Date().toLocaleDateString(localeStr)}`,
      14,
      20
    );
    
    doc.setFontSize(12);
    doc.text(isEn ? `Average Calories: ${summaryStats.avgCal} kcal` : `Calorias Médias: ${summaryStats.avgCal} kcal`, 14, 30);
    doc.text(isEn ? `Average Protein: ${summaryStats.avgProt} g` : `Proteínas Médias: ${summaryStats.avgProt} g`, 14, 37);
    doc.text(isEn ? `Consistency: ${summaryStats.consistencyPercentage}%` : `Consistência: ${summaryStats.consistencyPercentage}%`, 14, 44);

    const tableColumn = isEn
      ? ["Day", "Calories", "Protein (g)", "Carbs (g)", "Fat (g)"]
      : ["Dia", "Calorias", "Proteína (g)", "Carbos (g)", "Gordura (g)"];
    const tableRows = weeklyData.map(day => [
      day.dayLabel,
      day.calories.toString(),
      day.protein.toString(),
      day.carbs.toString(),
      day.fat.toString()
    ]);

    autoTable(doc, {
      head: [tableColumn],
      body: tableRows,
      startY: 55,
    });

    doc.save(`${isEn ? 'weekly-report' : 'relatorio-semanal'}-${new Date().toISOString().split('T')[0]}.pdf`);
  };

  const selectedDay = selectedDayIndex !== null ? weeklyData[selectedDayIndex] : null;

  return (
    <div className="bg-white dark:bg-slate-900/60 p-6 sm:p-8 rounded-[32px] border border-slate-200/80 dark:border-slate-800 shadow-md relative overflow-hidden space-y-6">
      {/* Ambient background decoration */}
      <div className="absolute top-0 right-0 -mt-10 -mr-10 w-64 h-64 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 -mb-10 -ml-10 w-64 h-64 rounded-full bg-orange-500/10 blur-3xl pointer-events-none" />

      {/* Header Row */}
      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-full text-xs font-bold uppercase tracking-wider mb-2">
            <Calendar className="w-3.5 h-3.5" />
            <span>{t('weekly_report_badge', 'Relatório Semanal • Últimos 7 Dias')}</span>
          </div>
          <h3 className="text-2xl font-black font-display text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span>{t('weekly_nutrition_report_title', 'Resumo de Ingestão e Metas')}</span>
            <Sparkles className="w-5 h-5 text-emerald-500" />
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">
            {t('weekly_report_subtitle', 'Comparativo visual do seu consumo calórico e de macronutrientes em relação às metas planejadas.')}
          </p>
        </div>

        {/* Action Buttons: Malu Voice & Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportPDF}
            className="px-3.5 py-2 rounded-2xl text-xs font-bold flex items-center gap-2 border shadow-sm transition-all cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700"
            title={isEn ? 'Export Report as PDF' : 'Exportar Relatório em PDF'}
          >
            <Download className="w-4 h-4" />
            <span>{t('export_pdf', isEn ? 'Export PDF' : 'Exportar PDF')}</span>
          </button>
          
          <motion.button
            data-malu-voice-id="Aoede"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
            onClick={handlePlayVoiceSummary}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold flex items-center gap-2 border shadow-sm transition-all cursor-pointer ${
              isSpeaking
                ? 'bg-red-500 text-white border-red-500 animate-pulse'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
            }`}
            title={isEn ? 'Listen to weekly analysis with Malu Aoede voice' : 'Ouvir análise semanal com a voz Malu Aoede'}
          >
            <Volume2 className="w-4 h-4" />
            <span>{isSpeaking ? t('listening_malu', isEn ? 'Stop Voice' : 'Parar Voz') : t('listen_malu_summary', isEn ? 'Listen with Malu' : 'Ouvir com Malu')}</span>
          </motion.button>

          {/* Metric View Tabs */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl border border-slate-200/60 dark:border-slate-700/60">
            {[
              { id: 'calories', label: t('tab_calories', 'Calorias') },
              { id: 'macros', label: t('tab_macros', 'Todos Macros') },
              { id: 'protein', label: t('tab_protein', 'Proteínas') },
              { id: 'carbs', label: t('tab_carbs', 'Carbos') },
              { id: 'fat', label: t('tab_fat', 'Gorduras') },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => {
                  setMetricView(tab.id as MetricView);
                  playSfx('tap');
                  vibrate(5);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border-none outline-none cursor-pointer ${
                  metricView === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Empty state notice when no logs exist */}
      {!summaryStats.hasLogs && (
        <div className="relative z-10 px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
          <span>
            {isEn
              ? 'No meal logs in the last 7 days yet. Log your first meal to see real progress.'
              : 'Sem registros de refeições nos últimos 7 dias ainda. Registre sua primeira refeição para ver a evolução real.'}
          </span>
          <span className="font-bold text-emerald-600 dark:text-emerald-400 shrink-0">{isEn ? 'Goal' : 'Meta'}: {targetCalories} {isEn ? 'kcal/day' : 'kcal/dia'}</span>
        </div>
      )}

      {/* KPI Highlight Stats */}
      <div className="relative z-10 grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-4">
        {/* Daily Calories Average */}
        <div className="bg-gradient-to-br from-orange-500/10 to-amber-500/5 border border-orange-500/20 rounded-2xl p-4 flex flex-col justify-between relative">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-orange-600 dark:text-orange-400 uppercase tracking-wider">
              {t('weekly_avg_calories', 'Média de Calorias')}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setIsEditingCalorieGoal(!isEditingCalorieGoal)}
                className="px-2 py-0.5 rounded-lg bg-orange-500/20 text-orange-600 dark:text-orange-400 hover:bg-orange-500/30 transition-all cursor-pointer text-[10px] font-bold flex items-center gap-1"
                title={isEn ? 'Edit Daily Calorie Goal' : 'Editar Meta Diária de Calorias'}
              >
                ⚙️ {isEn ? 'Adjust' : 'Ajustar'}
              </button>
              <div className="w-8 h-8 rounded-xl bg-orange-500/20 text-orange-600 dark:text-orange-400 flex items-center justify-center">
                <Flame className="w-4 h-4" />
              </div>
            </div>
          </div>

          {!isEditingCalorieGoal ? (
            <div className="mt-2">
              <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono">
                {summaryStats.avgCal} <span className="text-xs font-normal text-slate-500">{isEn ? 'kcal/day' : 'kcal/dia'}</span>
              </div>
              <div className="flex items-center gap-1.5 mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Target className="w-3.5 h-3.5 text-orange-500" />
                <span>{summaryStats.calGoalRatio}% {isEn ? 'of goal' : 'da meta'} ({targetCalories} kcal)</span>
              </div>
            </div>
          ) : (
            <div className="mt-3 space-y-2 bg-slate-900/95 p-3 rounded-xl border border-orange-500/40 text-xs shadow-lg">
              <div className="flex items-center justify-between text-white font-bold">
                <span>{isEn ? 'New Goal' : 'Nova Meta'}: {tempCalorieGoal} kcal</span>
                <button
                  onClick={handleSaveCalorieGoal}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                >
                  {isEn ? 'Save' : 'Salvar'}
                </button>
              </div>
              <input 
                type="range" 
                min="1200" 
                max="4000" 
                step="50"
                value={tempCalorieGoal}
                onChange={(e) => setTempCalorieGoal(Number(e.target.value))}
                className="w-full accent-orange-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>1200 kcal</span>
                <span>4000 kcal</span>
              </div>
            </div>
          )}
        </div>

        {/* Protein Average */}
        <div className="bg-gradient-to-br from-emerald-500/10 to-teal-500/5 border border-emerald-500/20 rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
              {t('weekly_avg_protein', 'Média de Proteínas')}
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Utensils className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono">
              {summaryStats.avgProt} <span className="text-xs font-normal text-slate-500">{isEn ? 'g/day' : 'g/dia'}</span>
            </div>
            <div className="flex items-center gap-1.5 mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <Target className="w-3.5 h-3.5 text-emerald-500" />
              <span>{summaryStats.protGoalRatio}% {isEn ? 'of goal' : 'da meta'} ({targetProtein}g)</span>
            </div>
          </div>
        </div>

        {/* Carbs & Fats Breakdown */}
        <div className="bg-gradient-to-br from-amber-500/10 to-yellow-500/5 border border-amber-500/20 rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
              {t('weekly_carbs_fats', isEn ? 'Carbs & Fats' : 'Carbos & Gorduras')}
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
              {isEn ? 'Carbs' : 'Carbos'}: <span className="font-mono font-black">{summaryStats.avgCarb}g</span> <span className="text-xs text-slate-400">/ {targetCarbs}g</span>
            </div>
            <div className="text-sm font-bold text-slate-800 dark:text-slate-200 mt-0.5">
              {isEn ? 'Fat' : 'Gorduras'}: <span className="font-mono font-black">{summaryStats.avgFat}g</span> <span className="text-xs text-slate-400">/ {targetFat}g</span>
            </div>
          </div>
        </div>

        {/* Consistency Score */}
        <div className="bg-gradient-to-br from-purple-500/10 to-indigo-500/5 border border-purple-500/20 rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-purple-600 dark:text-purple-400 uppercase tracking-wider">
              {t('weekly_consistency', isEn ? 'Weekly Consistency' : 'Consistência Semanal')}
            </span>
            <div className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono">
              {summaryStats.daysOnTarget}/7 <span className="text-xs font-normal text-slate-500">{isEn ? 'days on target' : 'dias na meta'}</span>
            </div>
            <div className="flex items-center gap-1.5 mt-1 text-xs font-semibold text-purple-600 dark:text-purple-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{summaryStats.consistencyPercentage}% {isEn ? 'plan adherence' : 'de adesão ao plano'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Recharts Visualization */}
      <div className="relative z-10 bg-slate-50/70 dark:bg-slate-950/40 p-4 sm:p-5 rounded-2xl border border-slate-200/60 dark:border-slate-800/80">
        <div className="flex items-center justify-between mb-3 px-1">
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            {metricView === 'calories' && (isEn ? 'Daily Intake vs Calorie Goal (kcal)' : 'Ingestão Diária vs Meta de Calorias (kcal)')}
            {metricView === 'macros' && (isEn ? 'Protein, Carbs and Fat Intake Comparison (g)' : 'Comparativo de Ingestão de Proteínas, Carboidratos e Gorduras (g)')}
            {metricView === 'protein' && (isEn ? 'Daily Intake vs Protein Goal (g)' : 'Ingestão Diária vs Meta de Proteínas (g)')}
            {metricView === 'carbs' && (isEn ? 'Daily Intake vs Carbs Goal (g)' : 'Ingestão Diária vs Meta de Carboidratos (g)')}
            {metricView === 'fat' && (isEn ? 'Daily Intake vs Fat Goal (g)' : 'Ingestão Diária vs Meta de Gorduras (g)')}
          </span>
          <span className="text-xs text-slate-400 font-medium">
            {isEn ? 'Tap bars to inspect' : 'Toque nas barras para inspecionar'}
          </span>
        </div>

        <div className="h-[280px] sm:h-[310px] w-full">
          <motion.div
            key={metricView}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.5, type: 'spring', stiffness: 260, damping: 22 }}
            className="w-full h-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              {metricView === 'calories' ? (
                <ComposedChart 
                  data={weeklyData} 
                  margin={{ top: 15, right: 15, left: -15, bottom: 5 }}
                  onClick={(e: any) => {
                    if (e && e.activeTooltipIndex !== undefined) {
                      setSelectedDayIndex(e.activeTooltipIndex);
                      playSfx('tap');
                      vibrate(10);
                    }
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis 
                    dataKey="dayLabel" 
                    stroke="#94a3b8" 
                    fontSize={12} 
                    tickLine={false} 
                    axisLine={false} 
                  />
                  <YAxis 
                    stroke="#94a3b8" 
                    fontSize={12} 
                    tickLine={false} 
                    axisLine={false} 
                  />
                  <Tooltip 
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload;
                        return (
                          <div className="bg-slate-900/95 text-white p-3.5 rounded-2xl shadow-xl border border-slate-700 text-xs space-y-1.5 backdrop-blur-md">
                            <div className="font-bold text-sm text-emerald-400 flex items-center justify-between gap-4">
                              <span>{data.dayLabel} ({data.fullDateStr})</span>
                              {data.goalReached && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">
                                  {isEn ? 'Goal Reached' : 'Meta Atingida'}
                                </span>
                              )}
                            </div>
                            <div className="text-slate-300">
                              {isEn ? 'Calories Consumed' : 'Calorias Ingeridas'}: <strong className="text-white font-mono">{data.calories} kcal</strong>
                            </div>
                            <div className="text-slate-300">
                              {isEn ? 'Target Goal' : 'Meta Estabelecida'}: <strong className="text-slate-200 font-mono">{data.calorieGoal} kcal</strong>
                            </div>
                            <div className="text-slate-400 text-[11px] pt-1 border-t border-slate-800">
                              Macros: {data.protein}g P • {data.carbs}g C • {data.fat}g {isEn ? 'F' : 'G'}
                            </div>
                            {data.loggedMealsCount > 0 && (
                              <div className="text-emerald-400 text-[11px]">
                                {data.loggedMealsCount} {isEn ? 'meals logged' : 'refeições registradas'}
                              </div>
                            )}
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Legend wrapperStyle={{ paddingTop: '10px', fontSize: '12px' }} />
                  <ReferenceLine 
                    y={targetCalories} 
                    stroke="#f59e0b" 
                    strokeDasharray="4 4" 
                    strokeWidth={2}
                    label={{ value: `${isEn ? 'Goal' : 'Meta'}: ${targetCalories} kcal`, position: 'insideTopRight', fill: '#f59e0b', fontSize: 11 }}
                  />
                  <Bar 
                    dataKey="calories" 
                    name={isEn ? 'Calories Consumed (kcal)' : 'Calorias Consumidas (kcal)'} 
                    radius={[8, 8, 0, 0]}
                    isAnimationActive={true}
                    animationDuration={1200}
                    animationEasing="ease-out"
                  >
                    {weeklyData.map((entry, index) => (
                      <Cell 
                        key={`cell-${index}`} 
                        fill={
                          entry.isToday 
                            ? '#10b981' 
                            : entry.goalReached 
                            ? '#10b981' 
                            : entry.calories > targetCalories 
                            ? '#f97316' 
                            : '#38bdf8'
                        }
                        opacity={selectedDayIndex === null || selectedDayIndex === index ? 1 : 0.45}
                      />
                    ))}
                  </Bar>
                  <Line 
                    type="monotone" 
                    dataKey="calorieGoal" 
                    name={isEn ? 'Calorie Goal' : 'Meta Calórica'} 
                    stroke="#94a3b8" 
                    strokeDasharray="3 3" 
                    strokeWidth={2} 
                    dot={false}
                    isAnimationActive={true}
                    animationDuration={1400}
                    animationEasing="ease-out"
                  />
                </ComposedChart>
              ) : metricView === 'macros' ? (
                <BarChart 
                  data={weeklyData} 
                  margin={{ top: 15, right: 15, left: -15, bottom: 5 }}
                  onClick={(e: any) => {
                    if (e && e.activeTooltipIndex !== undefined) {
                      setSelectedDayIndex(e.activeTooltipIndex);
                      playSfx('tap');
                      vibrate(10);
                    }
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="dayLabel" stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderRadius: '16px', border: 'none', color: '#fff', fontSize: '12px' }} 
                  />
                  <Legend wrapperStyle={{ paddingTop: '10px', fontSize: '12px' }} />
                  <Bar dataKey="protein" name={isEn ? 'Protein (g)' : 'Proteínas (g)'} fill="#10b981" radius={[4, 4, 0, 0]} isAnimationActive={true} animationDuration={1000} animationEasing="ease-out" />
                  <Bar dataKey="carbs" name={isEn ? 'Carbs (g)' : 'Carboidratos (g)'} fill="#f59e0b" radius={[4, 4, 0, 0]} isAnimationActive={true} animationDuration={1100} animationEasing="ease-out" />
                  <Bar dataKey="fat" name={isEn ? 'Fat (g)' : 'Gorduras (g)'} fill="#38bdf8" radius={[4, 4, 0, 0]} isAnimationActive={true} animationDuration={1200} animationEasing="ease-out" />
                </BarChart>
              ) : (
                <ComposedChart 
                  data={weeklyData} 
                  margin={{ top: 15, right: 15, left: -15, bottom: 5 }}
                  onClick={(e: any) => {
                    if (e && e.activeTooltipIndex !== undefined) {
                      setSelectedDayIndex(e.activeTooltipIndex);
                      playSfx('tap');
                      vibrate(10);
                    }
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="dayLabel" stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'rgba(15, 23, 42, 0.95)', borderRadius: '16px', border: 'none', color: '#fff', fontSize: '12px' }} 
                  />
                  <Legend wrapperStyle={{ paddingTop: '10px', fontSize: '12px' }} />
                  
                  {metricView === 'protein' && (
                    <>
                      <ReferenceLine y={targetProtein} stroke="#10b981" strokeDasharray="4 4" strokeWidth={2} label={{ value: `${isEn ? 'Goal' : 'Meta'}: ${targetProtein}g`, position: 'insideTopRight', fill: '#10b981', fontSize: 11 }} />
                      <Bar dataKey="protein" name={isEn ? 'Protein Consumed (g)' : 'Proteínas Consumidas (g)'} fill="#10b981" radius={[8, 8, 0, 0]} isAnimationActive={true} animationDuration={1200} animationEasing="ease-out" />
                      <Line type="monotone" dataKey="proteinGoal" name={isEn ? 'Protein Goal (g)' : 'Meta de Proteínas (g)'} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth={2} dot={false} isAnimationActive={true} animationDuration={1400} animationEasing="ease-out" />
                    </>
                  )}

                  {metricView === 'carbs' && (
                    <>
                      <ReferenceLine y={targetCarbs} stroke="#f59e0b" strokeDasharray="4 4" strokeWidth={2} label={{ value: `${isEn ? 'Goal' : 'Meta'}: ${targetCarbs}g`, position: 'insideTopRight', fill: '#f59e0b', fontSize: 11 }} />
                      <Bar dataKey="carbs" name={isEn ? 'Carbs Consumed (g)' : 'Carboidratos Consumidos (g)'} fill="#f59e0b" radius={[8, 8, 0, 0]} isAnimationActive={true} animationDuration={1200} animationEasing="ease-out" />
                      <Line type="monotone" dataKey="carbsGoal" name={isEn ? 'Carbs Goal (g)' : 'Meta de Carbos (g)'} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth={2} dot={false} isAnimationActive={true} animationDuration={1400} animationEasing="ease-out" />
                    </>
                  )}

                  {metricView === 'fat' && (
                    <>
                      <ReferenceLine y={targetFat} stroke="#38bdf8" strokeDasharray="4 4" strokeWidth={2} label={{ value: `${isEn ? 'Goal' : 'Meta'}: ${targetFat}g`, position: 'insideTopRight', fill: '#38bdf8', fontSize: 11 }} />
                      <Bar dataKey="fat" name={isEn ? 'Fat Consumed (g)' : 'Gorduras Consumidas (g)'} fill="#38bdf8" radius={[8, 8, 0, 0]} isAnimationActive={true} animationDuration={1200} animationEasing="ease-out" />
                      <Line type="monotone" dataKey="fatGoal" name={isEn ? 'Fat Goal (g)' : 'Meta de Gorduras (g)'} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth={2} dot={false} isAnimationActive={true} animationDuration={1400} animationEasing="ease-out" />
                    </>
                  )}
                </ComposedChart>
              )}
            </ResponsiveContainer>
          </motion.div>
        </div>
      </div>

      {/* 7-Day Interactive Breakdown Cards */}
      <div className="relative z-10 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-emerald-500" />
            <span>{t('daily_breakdown_label', isEn ? 'Last 7 Days Breakdown' : 'Detalhamento dos Últimos 7 Dias')}</span>
          </h4>
          {selectedDayIndex !== null && (
            <button
              onClick={() => setSelectedDayIndex(null)}
              className="text-xs text-slate-400 hover:text-emerald-500 transition cursor-pointer font-medium"
            >
              {isEn ? 'Clear selection' : 'Limpar seleção'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
          {weeklyData.map((day, idx) => {
            const isSelected = selectedDayIndex === idx;
            return (
              <motion.div
                key={day.dateStr}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  setSelectedDayIndex(isSelected ? null : idx);
                  playSfx('tap');
                  vibrate(8);
                  if (day.goalReached) {
                    confetti({
                      particleCount: 100,
                      spread: 70,
                      origin: { y: 0.6 },
                      colors: ['#10b981', '#34d399', '#f59e0b']
                    });
                  }
                }}
                className={`p-3 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-emerald-500/15 border-emerald-500 shadow-md ring-2 ring-emerald-500/30'
                    : day.isToday
                    ? 'bg-white dark:bg-slate-800/90 border-emerald-500/40'
                    : 'bg-white dark:bg-slate-800/50 border-slate-200/70 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-bold ${day.isToday ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}`}>
                    {day.dayLabel}
                  </span>
                  {day.goalReached ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  ) : day.calories > day.calorieGoal ? (
                    <AlertCircle className="w-3.5 h-3.5 text-orange-500" />
                  ) : (
                    <span className="text-[10px] text-slate-400 font-mono">{day.complianceRate}%</span>
                  )}
                </div>

                <div className="my-1.5">
                  <div className="text-base font-black text-slate-900 dark:text-white font-mono leading-tight">
                    {day.calories}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    / {day.calorieGoal} kcal
                  </div>
                </div>

                {/* Micro Progress Bar */}
                <div className="w-full bg-slate-100 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                  <div 
                    className={`h-full transition-all duration-500 ${
                      day.goalReached ? 'bg-emerald-500' : day.calories > day.calorieGoal ? 'bg-orange-500' : 'bg-sky-400'
                    }`}
                    style={{ width: `${Math.min(day.complianceRate, 100)}%` }}
                  />
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Selected Day Inspector Modal/Panel */}
      <AnimatePresence>
        {selectedDay && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="relative z-10 overflow-hidden"
          >
            <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-slate-900/10 border border-emerald-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-slate-900 dark:text-white">
                    {selectedDay.dayLabel} ({selectedDay.fullDateStr})
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    selectedDay.goalReached 
                      ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' 
                      : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                  }`}>
                    {selectedDay.goalReached ? (isEn ? 'Goal Reached (Great!)' : 'Meta Alcançada (Excelente)') : `${selectedDay.complianceRate}% ${isEn ? 'of Goal' : 'da Meta'}`}
                  </span>
                </div>

                {onNavigate && (
                  <button
                    onClick={() => {
                      playSfx('tap');
                      onNavigate('generator');
                    }}
                    className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>{isEn ? 'Log Meal' : 'Registrar Refeição'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Day Macros details */}
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                <div className="bg-white/60 dark:bg-slate-800/60 p-2 rounded-xl">
                  <div className="text-slate-400 text-[10px]">{isEn ? 'Calories' : 'Calorias'}</div>
                  <div className="font-bold text-slate-900 dark:text-white font-mono">{selectedDay.calories} kcal</div>
                </div>
                <div className="bg-white/60 dark:bg-slate-800/60 p-2 rounded-xl">
                  <div className="text-slate-400 text-[10px]">{isEn ? 'Protein' : 'Proteínas'}</div>
                  <div className="font-bold text-emerald-600 dark:text-emerald-400 font-mono">{selectedDay.protein}g / {selectedDay.proteinGoal}g</div>
                </div>
                <div className="bg-white/60 dark:bg-slate-800/60 p-2 rounded-xl">
                  <div className="text-slate-400 text-[10px]">{isEn ? 'Carbs' : 'Carboidratos'}</div>
                  <div className="font-bold text-amber-600 dark:text-amber-400 font-mono">{selectedDay.carbs}g / {selectedDay.carbsGoal}g</div>
                </div>
                <div className="bg-white/60 dark:bg-slate-800/60 p-2 rounded-xl">
                  <div className="text-slate-400 text-[10px]">{isEn ? 'Fat' : 'Gorduras'}</div>
                  <div className="font-bold text-sky-600 dark:text-sky-400 font-mono">{selectedDay.fat}g / {selectedDay.fatGoal}g</div>
                </div>
              </div>

              {/* Meals recorded that day */}
              {selectedDay.mealsList.length > 0 && (
                <div className="pt-2 border-t border-emerald-500/20 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{isEn ? 'Logged meals: ' : 'Refeições no registro: '}</span>
                  <span className="text-slate-500 dark:text-slate-400">{selectedDay.mealsList.join(', ')}</span>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
