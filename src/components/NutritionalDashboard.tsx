import React, { useState, useMemo } from 'react';
import { UserProfile } from '../types';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, 
  Legend, CartesianGrid, PieChart, Pie, Cell 
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Target, TrendingUp, Sparkles, ShieldCheck, RefreshCw, 
  ChevronLeft, ChevronRight, Zap, Apple, Droplet, Flame, BarChart3, 
  PieChart as PieIcon, Settings, X, CheckCircle2, BellRing, AlertTriangle, 
  ArrowUpRight, Activity, ArrowRight, Award
} from 'lucide-react';
import { AnimatedCounter } from './AnimatedCounter';
import { playSfx, vibrate } from '../lib/sensory';
import { auth, db } from '../lib/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { WeeklyWaterIntakeBarChart } from './WeeklyWaterIntakeBarChart';
import { resolveUnifiedDailyGoals, applyUnifiedGoalsToProfile } from '../lib/nutritionGoals';
import { useLanguage } from '../contexts/LanguageContext';
import { localizeGoal } from '../lib/i18nHelpers';

interface NutritionalDashboardProps {
  profile?: UserProfile | null;
  onUpdateProfile?: (updatedProfile: UserProfile) => void;
}

export function NutritionalDashboard({ profile, onUpdateProfile }: NutritionalDashboardProps) {
  const { language } = useLanguage();
  const isEn = Boolean(language?.toLowerCase().startsWith('en'));
  const localeStr = isEn ? 'en-US' : 'pt-BR';
  const [selectedMetric, setSelectedMetric] = useState<'all' | 'protein' | 'carbs' | 'fat'>('all');
  const [chartViewMode, setChartViewMode] = useState<'bar' | 'donut'>('bar');
  const [isRefreshingAnimation, setIsRefreshingAnimation] = useState(false);
  const [animationKey, setAnimationKey] = useState(0);

  // Manual priority override if user wants to inspect a specific macro in hero mode
  const [manualPriorityFocus, setManualPriorityFocus] = useState<'auto' | 'protein' | 'carbs' | 'fat'>('auto');

  // Carousel active tip index
  const [activeTipIndex, setActiveTipIndex] = useState(0);

  // Extract unified macro targets from single canonical source
  const targets = useMemo(() => {
    const unified = resolveUnifiedDailyGoals(profile);
    return {
      protein: unified.proteinG,
      carbs: unified.carbsG,
      fat: unified.fatG,
      calories: unified.kcal,
    };
  }, [profile]);

  // Goal configuration modal state
  const [isGoalsModalOpen, setIsGoalsModalOpen] = useState(false);
  const [editProtein, setEditProtein] = useState<number>(targets.protein);
  const [editCarbs, setEditCarbs] = useState<number>(targets.carbs);
  const [editFat, setEditFat] = useState<number>(targets.fat);
  const [editCalories, setEditCalories] = useState<number>(targets.calories);
  const [smartNotificationsEnabled, setSmartNotificationsEnabled] = useState<boolean>(
    (profile as any)?.smartNotificationsEnabled ?? true
  );
  const [isSavingGoals, setIsSavingGoals] = useState(false);

  // Extract weekly intake logs (last 7 days)
  const weeklyData = useMemo(() => {
    const logs = profile?.intakeLogs || [];
    const map = new Map<string, { protein: number; carbs: number; fat: number; calories: number; count: number }>();

    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      map.set(dateStr, { protein: 0, carbs: 0, fat: 0, calories: 0, count: 0 });
    }

    logs.forEach(log => {
      const dateKey = (log.date || '').split('T')[0];
      if (map.has(dateKey)) {
        const current = map.get(dateKey)!;
        const info = log.actual || log.planned || { protein: 0, carbs: 0, fat: 0, calories: 0 };
        map.set(dateKey, {
          protein: current.protein + (info.protein || 0),
          carbs: current.carbs + (info.carbs || 0),
          fat: current.fat + (info.fat || 0),
          calories: current.calories + (info.calories || 0),
          count: current.count + 1
        });
      }
    });

    const dates = Array.from(map.keys()).sort();

    return dates.map((dateKey) => {
      const dObj = new Date(dateKey + 'T12:00:00');
      const dayLabel = dObj.toLocaleDateString(localeStr, { weekday: 'short', day: '2-digit' });
      const record = map.get(dateKey)!;

      return {
        date: dateKey,
        dayLabel: dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1),
        protein: Math.round(record.protein),
        carbs: Math.round(record.carbs),
        fat: Math.round(record.fat),
        calories: Math.round(record.calories),
        targetProtein: targets.protein,
        targetCarbs: targets.carbs,
        targetFat: targets.fat,
        hasRealLog: record.count > 0,
      };
    });
  }, [profile?.intakeLogs, targets, localeStr]);

  const weeklySummary = useMemo(() => {
    const loggedDays = weeklyData.filter(d => d.hasRealLog || d.calories > 0);
    const hasAnyRealData = loggedDays.length > 0;
    const avgProtein = hasAnyRealData ? Math.round(loggedDays.reduce((acc, curr) => acc + curr.protein, 0) / loggedDays.length) : 0;
    const avgCarbs = hasAnyRealData ? Math.round(loggedDays.reduce((acc, curr) => acc + curr.carbs, 0) / loggedDays.length) : 0;
    const avgFat = hasAnyRealData ? Math.round(loggedDays.reduce((acc, curr) => acc + curr.fat, 0) / loggedDays.length) : 0;
    const avgCalories = hasAnyRealData ? Math.round(loggedDays.reduce((acc, curr) => acc + curr.calories, 0) / loggedDays.length) : 0;

    const proteinCompliance = targets.protein > 0 ? Math.round((avgProtein / targets.protein) * 100) : 0;
    const carbsCompliance = targets.carbs > 0 ? Math.round((avgCarbs / targets.carbs) * 100) : 0;
    const fatCompliance = targets.fat > 0 ? Math.round((avgFat / targets.fat) * 100) : 0;

    return {
      hasAnyRealData,
      avgProtein,
      avgCarbs,
      avgFat,
      avgCalories,
      proteinCompliance,
      carbsCompliance,
      fatCompliance
    };
  }, [weeklyData, targets]);

  // Automated priority engine for critical macronutrient and health goals
  const criticalNutrient = useMemo(() => {
    const goalText = (profile?.goals || '').toLowerCase();
    const isHypertrophy =
      goalText.includes('hipertrofia') ||
      goalText.includes('massa') ||
      goalText.includes('força') ||
      goalText.includes('musculo') ||
      goalText.includes('hypertrophy') ||
      goalText.includes('muscle') ||
      goalText.includes('strength');
    const isWeightLoss =
      goalText.includes('perda') ||
      goalText.includes('emagrecer') ||
      goalText.includes('peso') ||
      goalText.includes('seca') ||
      goalText.includes('weight loss') ||
      goalText.includes('fat loss') ||
      goalText.includes('lose weight');

    const proteinCompliance = weeklySummary.proteinCompliance;
    const carbsCompliance = weeklySummary.carbsCompliance;
    const fatCompliance = weeklySummary.fatCompliance;

    const proteinGap = targets.protein - weeklySummary.avgProtein;
    const carbsGap = targets.carbs - weeklySummary.avgCarbs;
    const fatGap = targets.fat - weeklySummary.avgFat;

    // Urgency scores
    const proteinUrgency = proteinCompliance < 95 ? (100 - proteinCompliance) * (isHypertrophy ? 1.6 : 1.2) : 0;
    const carbsUrgency = carbsCompliance < 80 
      ? (85 - carbsCompliance) 
      : (carbsCompliance > 115 ? (carbsCompliance - 100) * (isWeightLoss ? 1.5 : 1.1) : 0);
    const fatUrgency = fatCompliance < 80 
      ? (85 - fatCompliance) * 1.2 
      : (fatCompliance > 120 ? (fatCompliance - 100) : 0);

    let priorityType: 'protein' | 'carbs' | 'fat' = 'protein';

    if (manualPriorityFocus !== 'auto') {
      priorityType = manualPriorityFocus;
    } else {
      let maxScore = proteinUrgency;
      if (carbsUrgency > maxScore) {
        priorityType = 'carbs';
        maxScore = carbsUrgency;
      }
      if (fatUrgency > maxScore) {
        priorityType = 'fat';
        maxScore = fatUrgency;
      }

      // If all are well balanced, prioritize based on user health goal
      if (maxScore === 0) {
        if (isHypertrophy) priorityType = 'protein';
        else if (isWeightLoss) priorityType = 'carbs';
        else priorityType = 'protein';
      }
    }

    const localizedUserGoal = localizeGoal(profile?.goals, isEn) || (isEn ? 'hypertrophy' : 'hipertrofia');

    if (priorityType === 'protein') {
      const isDeficit = proteinGap > 0;
      const isCritical = proteinCompliance < 90;
      return {
        type: 'protein' as const,
        label: isEn ? 'Protein' : 'Proteínas',
        emoji: '🥩',
        consumed: weeklySummary.avgProtein,
        target: targets.protein,
        unit: 'g',
        compliance: proteinCompliance,
        gap: Math.abs(proteinGap),
        isDeficit,
        isCritical,
        statusLabel: isCritical 
          ? (isEn ? 'CRITICAL DEFICIT DETECTED' : 'DÉFICIT CRÍTICO DETECTADO')
          : (proteinCompliance < 98
              ? (isEn ? 'INTAKE NEEDS ATTENTION' : 'ATENÇÃO AO APORTE')
              : (isEn ? 'ON TARGET' : 'META EM DIA')),
        headline: isCritical
          ? (isEn
              ? `Alert: Protein Intake ${proteinGap}g Below Target`
              : `Atenção: Aporte de Proteína ${proteinGap}g Abaixo da Meta`)
          : (isHypertrophy 
              ? (isEn ? 'Primary Goal Focus: Hypertrophy & Protein Synthesis' : 'Foco Principal da Sua Meta: Hipertrofia & Síntese Proteica')
              : (isEn ? 'Protein Maintenance & Muscle Preservation' : 'Manutenção Proteica & Preservação Muscular')),
        explanation: isHypertrophy
          ? (isEn
              ? `For your ${localizedUserGoal} goal, every gram of protein is essential to prevent catabolism and maximize muscle fiber recovery after training.`
              : `Para seu objetivo de ${profile?.goals || 'hipertrofia'}, cada grama de proteína é indispensável para evitar o catabolismo e potencializar a reconstrução das fibras após os treinos.`)
          : (isEn
              ? 'Adequate protein intake promotes lasting satiety, preserves lean muscle mass, and keeps your metabolism steady throughout the day.'
              : 'A ingestão adequada de proteínas garante saciedade prolongada, preserva a massa magra e estabiliza o metabolismo ao longo do dia.'),
        suggestedFoods: isEn
          ? [
              { name: 'Boiled / Scrambled Eggs', portion: '2 large eggs', gain: '+13g Protein' },
              { name: 'Grilled Chicken Breast', portion: '120g', gain: '+36g Protein' },
              { name: 'Whey Protein Isolate', portion: '1 scoop (30g)', gain: '+25g Protein' },
              { name: 'Plain Greek Yogurt', portion: '1 cup (150g)', gain: '+15g Protein' }
            ]
          : [
              { name: 'Ovos Cozidos / Mexidos', portion: '2 unidades', gain: '+13g Proteína' },
              { name: 'Peito de Frango Grelhado', portion: '120g', gain: '+36g Proteína' },
              { name: 'Proteína de Soro do Leite Isolada', portion: '1 medidor (30g)', gain: '+25g Proteína' },
              { name: 'Iogurte Grego Natural', portion: '1 pote (150g)', gain: '+15g Proteína' }
            ],
        color: '#10b981',
        ringGradient: 'from-emerald-500 via-teal-400 to-emerald-300',
        cardBg: 'from-emerald-950/70 via-slate-900 to-teal-950/60',
        badgeBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        ringColor: '#10b981'
      };
    } else if (priorityType === 'carbs') {
      const isExceeded = carbsCompliance > 110;
      const isCritical = carbsCompliance < 80 || carbsCompliance > 120;
      return {
        type: 'carbs' as const,
        label: isEn ? 'Carbohydrates' : 'Carboidratos',
        emoji: '🍞',
        consumed: weeklySummary.avgCarbs,
        target: targets.carbs,
        unit: 'g',
        compliance: carbsCompliance,
        gap: Math.abs(carbsGap),
        isDeficit: carbsGap > 0,
        isCritical,
        statusLabel: isExceeded 
          ? (isEn ? 'ENERGY SURPLUS DETECTED' : 'EXCEDENTE ENERGÉTICO DETECTADO')
          : (carbsCompliance < 85
              ? (isEn ? 'ENERGY DEFICIT' : 'DÉFICIT DE ENERGIA')
              : (isEn ? 'ON TARGET' : 'META EM DIA')),
        headline: isExceeded
          ? (isEn
              ? `Alert: Carbohydrate Intake ${Math.abs(carbsGap)}g Above Target`
              : `Alerta: Consumo de Carboidratos ${Math.abs(carbsGap)}g Acima do Planejado`)
          : (isEn ? 'Focus on Energy Supply & Stability' : 'Foco no Fornecimento e Estabilidade Energética'),
        explanation: isWeightLoss
          ? (isEn
              ? 'Managing your daily glycemic load is key to supporting fat oxidation and reducing water retention.'
              : 'O controle da carga glicêmica diária é a chave para a oxidação de gorduras e redução da retenção de líquidos.')
          : (isEn
              ? 'Complex carbohydrates replenish muscle glycogen so you can sustain peak performance during workouts.'
              : 'Os carboidratos complexos reabastecem o glicogênio muscular para que você mantenha o rendimento máximo nos treinos.'),
        suggestedFoods: isEn
          ? [
              { name: 'Rolled Oats', portion: '40g', gain: '+24g Slow Carbs' },
              { name: 'Steamed Sweet Potato', portion: '100g', gain: '+20g Low-GI Carbs' },
              { name: 'Whole-Grain Brown Rice', portion: '100g', gain: '+25g Fiber & Energy' },
              { name: 'Berries / Strawberries', portion: '150g', gain: '+12g Low Impact' }
            ]
          : [
              { name: 'Aveia em Flocos Finos', portion: '40g', gain: '+24g Carboidrato Lento' },
              { name: 'Batata Doce Cozida', portion: '100g', gain: '+20g Carboidrato Baixo IG' },
              { name: 'Arroz Integral Cateto', portion: '100g', gain: '+25g Fibras & Energia' },
              { name: 'Frutas Vermelhas / Morango', portion: '150g', gain: '+12g Baixo Impacto' }
            ],
        color: '#f59e0b',
        ringGradient: 'from-amber-500 via-yellow-400 to-orange-400',
        cardBg: 'from-amber-950/70 via-slate-900 to-orange-950/60',
        badgeBg: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        ringColor: '#f59e0b'
      };
    } else {
      const isDeficit = fatGap > 0;
      const isCritical = fatCompliance < 80;
      return {
        type: 'fat' as const,
        label: isEn ? 'Healthy Fats' : 'Gorduras Boas',
        emoji: '🥑',
        consumed: weeklySummary.avgFat,
        target: targets.fat,
        unit: 'g',
        compliance: fatCompliance,
        gap: Math.abs(fatGap),
        isDeficit,
        isCritical,
        statusLabel: isCritical 
          ? (isEn ? 'LIPID DEFICIT DETECTED' : 'DÉFICIT DE LIPÍDIOS DETECTADO')
          : (isEn ? 'HORMONAL BALANCE IN FOCUS' : 'EQUILÍBRIO HORMONAL EM FOCO'),
        headline: isCritical
          ? (isEn
              ? `Alert: Healthy Fat Intake ${fatGap}g Below Target`
              : `Atenção: Aporte de Gorduras Boas ${fatGap}g Abaixo da Meta`)
          : (isEn ? 'Focus on Essential Lipids & Cellular Health' : 'Foco em Lipídios Essenciais & Saúde Celular'),
        explanation: isEn
          ? 'Healthy fats (monounsaturated and polyunsaturated) are essential building blocks for hormone synthesis and absorption of fat-soluble vitamins.'
          : 'As gorduras boas (mono e poli-insaturadas) são matérias-primas diretas para síntese hormonal (testosterona e estrogênio) e absorção de vitaminas lipossolúveis.',
        suggestedFoods: isEn
          ? [
              { name: 'Extra Virgin Olive Oil', portion: '1 tbsp (13ml)', gain: '+12g Healthy Fat' },
              { name: 'Ripe Hass Avocado', portion: '80g (half small)', gain: '+12g Monounsaturated' },
              { name: 'Brazil Nuts / Walnuts', portion: '4 nuts (20g)', gain: '+13g Omega & Selenium' },
              { name: 'Chia / Flax Seeds', portion: '15g', gain: '+5g Plant Omega-3' }
            ]
          : [
              { name: 'Azeite de Oliva Extra Virgem', portion: '1 colher de sopa (13ml)', gain: '+12g Gordura Boa' },
              { name: 'Abacate Hass Maduro', portion: '80g (meio pequeno)', gain: '+12g Gordura Mono' },
              { name: 'Castanha-do-Pará / Nozes', portion: '4 unidades (20g)', gain: '+13g Ômega & Selênio' },
              { name: 'Sementes de Chia / Linhaça', portion: '15g', gain: '+5g Ômega-3 Vegetal' }
            ],
        color: '#ec4899',
        ringGradient: 'from-rose-500 via-pink-400 to-purple-400',
        cardBg: 'from-rose-950/70 via-slate-900 to-pink-950/60',
        badgeBg: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
        ringColor: '#ec4899'
      };
    }
  }, [weeklySummary, targets, profile?.goals, manualPriorityFocus, isEn]);

  // Donut chart data comparing consumed vs targets
  const donutChartData = useMemo(() => {
    return [
      { name: isEn ? 'Protein' : 'Proteínas', value: weeklySummary.avgProtein, target: targets.protein, color: '#10b981' },
      { name: isEn ? 'Carbohydrates' : 'Carboidratos', value: weeklySummary.avgCarbs, target: targets.carbs, color: '#f59e0b' },
      { name: isEn ? 'Fats' : 'Gorduras', value: weeklySummary.avgFat, target: targets.fat, color: '#ec4899' }
    ];
  }, [weeklySummary, targets, isEn]);

  // Current intake calculations: evaluates today's intake logs vs targets
  const currentIntakeStats = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const todayDateStr = new Date().toDateString();

    const todayLogs = (profile?.intakeLogs || []).filter(l => {
      if (!l?.date) return false;
      return l.date.startsWith(todayStr) || new Date(l.date).toDateString() === todayDateStr;
    });

    const hasTodayLogs = todayLogs.length > 0;

    const todayTotal = todayLogs.reduce((acc, log) => {
      const info = log.actual || log.planned || { protein: 0, carbs: 0, fat: 0, calories: 0 };
      return {
        protein: acc.protein + (info.protein || 0),
        carbs: acc.carbs + (info.carbs || 0),
        fat: acc.fat + (info.fat || 0),
        calories: acc.calories + (info.calories || 0),
      };
    }, { protein: 0, carbs: 0, fat: 0, calories: 0 });

    const currentProtein = hasTodayLogs ? todayTotal.protein : weeklySummary.avgProtein;
    const currentCarbs = hasTodayLogs ? todayTotal.carbs : weeklySummary.avgCarbs;
    const currentFat = hasTodayLogs ? todayTotal.fat : weeklySummary.avgFat;
    const currentCalories = hasTodayLogs ? todayTotal.calories : weeklySummary.avgCalories;

    const proteinRemaining = Math.max(0, targets.protein - currentProtein);
    const carbsRemaining = Math.max(0, targets.carbs - currentCarbs);
    const fatRemaining = Math.max(0, targets.fat - currentFat);
    const caloriesRemaining = Math.max(0, targets.calories - currentCalories);

    const proteinCompliance = Math.round((currentProtein / targets.protein) * 100);
    const carbsCompliance = Math.round((currentCarbs / targets.carbs) * 100);
    const fatCompliance = Math.round((currentFat / targets.fat) * 100);
    const caloriesCompliance = Math.round((currentCalories / targets.calories) * 100);

    return {
      hasTodayLogs,
      todayLogsCount: todayLogs.length,
      currentProtein: Math.round(currentProtein),
      currentCarbs: Math.round(currentCarbs),
      currentFat: Math.round(currentFat),
      currentCalories: Math.round(currentCalories),
      proteinRemaining: Math.round(proteinRemaining),
      carbsRemaining: Math.round(carbsRemaining),
      fatRemaining: Math.round(fatRemaining),
      caloriesRemaining: Math.round(caloriesRemaining),
      proteinCompliance,
      carbsCompliance,
      fatCompliance,
      caloriesCompliance
    };
  }, [profile?.intakeLogs, weeklySummary, targets]);

  // Dynamic AI Tips derived from user real intake metrics and targets
  const dynamicAiTips = useMemo(() => {
    const tips = [];
    const goalName = localizeGoal(profile?.healthFocus?.focusLabel || profile?.goals, isEn) || (isEn ? 'Muscle Hypertrophy' : 'Hipertrofia Muscular');
    const deprioritizedCats = profile?.healthFocus?.deprioritizedCategories || profile?.mutedAdCategories || [];
    const avoidSupplements = deprioritizedCats.includes('supplements');

    // 1. Protein Intake Tip
    if (currentIntakeStats.proteinRemaining > 15) {
      tips.push({
        id: 'tip-prot-deficit',
        category: isEn ? 'Protein & Muscle Synthesis' : 'Proteínas & Síntese Muscular',
        icon: Zap,
        color: 'from-emerald-500 to-teal-600',
        textColor: 'text-emerald-400',
        title: isEn ? 'Protein Deficit Identified in Current Intake' : 'Déficit Proteico Identificado no Consumo Atual',
        metricBadge: `${currentIntakeStats.currentProtein}g / ${targets.protein}g (${currentIntakeStats.proteinCompliance}%)`,
        content: isEn
          ? `You have consumed ${currentIntakeStats.currentProtein}g of protein so far. You still need ${currentIntakeStats.proteinRemaining}g to reach your daily target of ${targets.protein}g for ${goalName}.`
          : `Você consumiu ${currentIntakeStats.currentProtein}g de proteína até agora. Faltam ${currentIntakeStats.proteinRemaining}g para bater sua meta diária de ${targets.protein}g para ${goalName}.`,
        recommendedAction: isEn
          ? (avoidSupplements
              ? 'Add 3 scrambled eggs, 120g grilled chicken breast, or 170g plain Greek yogurt to your next snack.'
              : 'Add 3 scrambled eggs, 120g grilled chicken breast, or 1 scoop of whey protein to your next snack.')
          : (avoidSupplements
              ? 'Adicione 3 ovos mexidos, 120g de frango grelhado ou 170g de iogurte grego natural ao próximo lanche.'
              : 'Adicione 3 ovos mexidos, 120g de frango grelhado ou 1 medidor de proteína em pó ao próximo lanche.')
      });
    } else {
      tips.push({
        id: 'tip-prot-optimized',
        category: isEn ? 'Optimized Protein' : 'Proteínas Otimizadas',
        icon: ShieldCheck,
        color: 'from-emerald-600 to-emerald-400',
        textColor: 'text-emerald-400',
        title: isEn ? 'Protein Goal at an Excellent Level!' : 'Meta Proteica em Nível Excelente!',
        metricBadge: isEn
          ? `${currentIntakeStats.currentProtein}g of ${targets.protein}g reached`
          : `${currentIntakeStats.currentProtein}g de ${targets.protein}g atingidos`,
        content: isEn
          ? `With ${currentIntakeStats.currentProtein}g of protein (${currentIntakeStats.proteinCompliance}% of target), your muscles have full amino acid support for recovery and lean mass preservation.`
          : `Com ${currentIntakeStats.currentProtein}g de proteína (${currentIntakeStats.proteinCompliance}% da meta), seus músculos contam com suporte completo de aminoácidos para recuperação e manutenção muscular.`,
        recommendedAction: isEn
          ? 'Keep up balanced protein distribution throughout the rest of the day.'
          : 'Mantenha a boa distribuição proteica ao longo do restante do dia.'
      });
    }

    // 2. Carbohydrates Intake Tip
    if (currentIntakeStats.carbsCompliance > 110) {
      tips.push({
        id: 'tip-carb-high',
        category: isEn ? 'Glycemic Control & Fiber' : 'Controle Glicêmico & Fibras',
        icon: Apple,
        color: 'from-amber-500 to-orange-600',
        textColor: 'text-amber-400',
        title: isEn ? 'Carbohydrate Intake Near Daily Limit' : 'Consumo de Carboidratos Próximo ao Limite Diário',
        metricBadge: `${currentIntakeStats.currentCarbs}g / ${targets.carbs}g (${currentIntakeStats.carbsCompliance}%)`,
        content: isEn
          ? `Your carbohydrate intake reached ${currentIntakeStats.currentCarbs}g. To keep energy steady without post-meal fatigue, balance the rest of the day with fibrous veggies and leafy greens.`
          : `Seu consumo de carboidratos atingiu ${currentIntakeStats.currentCarbs}g. Para manter a energia estável sem letargia pós-refeição, equilibre o restante do dia com vegetais fibrosos e folhas verdes.`,
        recommendedAction: isEn
          ? 'Swap refined starches for broccoli, zucchini, or a high-fiber salad at dinner.'
          : 'Substitua farináceos por brócolis, abobrinha ou salada rica em fibras no jantar.'
      });
    } else if (currentIntakeStats.carbsRemaining > 35) {
      tips.push({
        id: 'tip-carb-glycogen',
        category: isEn ? 'Energy & Glycogen Stores' : 'Energia & Estoque de Glicogênio',
        icon: TrendingUp,
        color: 'from-amber-500 to-yellow-500',
        textColor: 'text-amber-400',
        title: isEn ? 'Strategic Room for Carbohydrates' : 'Espaço Estratégico para Carboidratos',
        metricBadge: isEn
          ? `${currentIntakeStats.carbsRemaining}g left (${currentIntakeStats.currentCarbs}g consumed)`
          : `Restam ${currentIntakeStats.carbsRemaining}g (${currentIntakeStats.currentCarbs}g consumidos)`,
        content: isEn
          ? `You still have ${currentIntakeStats.carbsRemaining}g of carbohydrates remaining to hit your target. If you train today, use this energy window with balanced-absorption carbs.`
          : `Ainda restam ${currentIntakeStats.carbsRemaining}g de carboidratos para atingir sua meta. Se for treinar hoje, aproveite essa janela energética com carboidratos de absorção equilibrada.`,
        recommendedAction: isEn
          ? 'Pre-workout suggestion: oatmeal with fruit or roasted sweet potato.'
          : 'Sugestão pré-treino: mingau de aveia com frutas ou batata-doce assada.'
      });
    } else {
      tips.push({
        id: 'tip-carb-balanced',
        category: isEn ? 'Steady Energy' : 'Energia Estável',
        icon: TrendingUp,
        color: 'from-amber-500 to-yellow-500',
        textColor: 'text-amber-400',
        title: isEn ? 'Carbohydrates in the Ideal Range' : 'Carboidratos na Faixa Ideal',
        metricBadge: `${currentIntakeStats.currentCarbs}g / ${targets.carbs}g`,
        content: isEn
          ? 'Your carbohydrate ratio is providing a steady flow of glucose for brain and muscles without sharp insulin spikes.'
          : 'Sua proporção de carboidratos está fornecendo fluxo constante de glicose para cérebro e músculos sem picos insulínicos bruscos.',
        recommendedAction: isEn
          ? 'Maintain this consistency with whole grains and root vegetables.'
          : 'Mantenha essa consistência em grãos integrais e tubérculos.'
      });
    }

    // 3. Healthy Fats Tip
    if (currentIntakeStats.fatCompliance < 80) {
      tips.push({
        id: 'tip-fat-low',
        category: isEn ? 'Healthy Fats & Hormones' : 'Gorduras Boas & Hormônios',
        icon: Droplet,
        color: 'from-rose-500 to-pink-600',
        textColor: 'text-rose-400',
        title: isEn ? 'Include Essential Lipids (Omega-3 & 9)' : 'Incorpore Lipídios Essenciais (Ômega-3 & 9)',
        metricBadge: isEn
          ? `${currentIntakeStats.currentFat}g / ${targets.fat}g (${currentIntakeStats.fatRemaining}g left)`
          : `${currentIntakeStats.currentFat}g / ${targets.fat}g (Faltam ${currentIntakeStats.fatRemaining}g)`,
        content: isEn
          ? `Your healthy fats are at ${currentIntakeStats.currentFat}g (target: ${targets.fat}g). Healthy fats are crucial for hormonal balance and absorbing fat-soluble vitamins (A, D, E, K).`
          : `Suas gorduras saudáveis estão em ${currentIntakeStats.currentFat}g (meta: ${targets.fat}g). As gorduras boas são cruciais para equilíbrio hormonal e absorção de vitaminas lipossolúveis (A, D, E, K).`,
        recommendedAction: isEn
          ? 'Add 1 tbsp extra virgin olive oil or 4 Brazil nuts to your meals.'
          : 'Adicione 1 colher de sopa de azeite extravirgem ou 4 castanhas-do-pará às refeições.'
      });
    } else if (currentIntakeStats.fatCompliance > 115) {
      tips.push({
        id: 'tip-fat-high',
        category: isEn ? 'Lipid Balance' : 'Equilíbrio Lipídico',
        icon: Droplet,
        color: 'from-rose-500 to-red-500',
        textColor: 'text-rose-400',
        title: isEn ? 'Moderate Fats in Upcoming Meals' : 'Modere Gorduras nas Próximas Refeições',
        metricBadge: `${currentIntakeStats.currentFat}g / ${targets.fat}g (${currentIntakeStats.fatCompliance}%)`,
        content: isEn
          ? `Fat intake reached ${currentIntakeStats.currentFat}g. To keep your calorie balance on track, favor lean cuts and grilled or steamed preparations.`
          : `O consumo de gorduras atingiu ${currentIntakeStats.currentFat}g. Para manter o balanço calórico sob controle, prefira carnes magras e preparos grelhados ou cozidos a vapor.`,
        recommendedAction: isEn
          ? 'Avoid fried foods, heavy creamy sauces, and aged cheeses for the rest of the day.'
          : 'Evite frituras, molhos cremosos e queijos amarelos no restante do dia.'
      });
    } else {
      tips.push({
        id: 'tip-fat-balanced',
        category: isEn ? 'Cellular Health & Lipids' : 'Saúde Celular & Lipídios',
        icon: Droplet,
        color: 'from-rose-500 to-pink-500',
        textColor: 'text-rose-400',
        title: isEn ? 'Healthy Fat Intake on Track' : 'Aporte de Gorduras Saudáveis Adequado',
        metricBadge: isEn
          ? `${currentIntakeStats.currentFat}g of ${targets.fat}g consumed`
          : `${currentIntakeStats.currentFat}g de ${targets.fat}g consumidos`,
        content: isEn
          ? `Great lipid intake (${currentIntakeStats.currentFat}g). It supports lasting satiety and proper synthesis of hormones and neurotransmitters.`
          : `Excelente aporte lipídico (${currentIntakeStats.currentFat}g). Garante saciedade prolongada e síntese adequada de hormônios anabólicos e neurotransmissores.`,
        recommendedAction: isEn
          ? 'Stick with monounsaturated and polyunsaturated fat sources.'
          : 'Mantenha fontes de gordura mono e poli-insaturadas.'
      });
    }

    // 4. Daily Calorie Balance Tip
    if (currentIntakeStats.caloriesRemaining > 200) {
      tips.push({
        id: 'tip-calories-budget',
        category: isEn ? 'Daily Energy Balance' : 'Balanço Energético Diário',
        icon: Flame,
        color: 'from-violet-500 to-purple-600',
        textColor: 'text-violet-400',
        title: isEn
          ? `Available Calorie Budget: ${currentIntakeStats.caloriesRemaining} kcal`
          : `Saldo Calórico Disponível: ${currentIntakeStats.caloriesRemaining} kcal`,
        metricBadge: `${currentIntakeStats.currentCalories} / ${targets.calories} kcal`,
        content: isEn
          ? `You have logged ${currentIntakeStats.currentCalories} kcal today. You still have ${currentIntakeStats.caloriesRemaining} kcal available to distribute healthily before bedtime.`
          : `Você registrou ${currentIntakeStats.currentCalories} kcal hoje. Ainda restam ${currentIntakeStats.caloriesRemaining} kcal disponíveis para distribuir de forma saudável até a ceia.`,
        recommendedAction: isEn
          ? 'Plan your next meal based on your remaining macronutrient targets.'
          : 'Planeje sua próxima refeição com base no saldo de macronutrientes restantes.'
      });
    } else {
      tips.push({
        id: 'tip-calories-target',
        category: isEn ? 'Calorie Balance & Goal' : 'Balanço Calórico & Meta',
        icon: Flame,
        color: 'from-violet-600 to-indigo-600',
        textColor: 'text-violet-400',
        title: isEn ? 'Calorie Goal Successfully Reached' : 'Meta Calórica Atingida com Sucesso',
        metricBadge: `${currentIntakeStats.currentCalories} kcal (${currentIntakeStats.caloriesCompliance}%)`,
        content: isEn
          ? `Your calorie intake of ${currentIntakeStats.currentCalories} kcal is well aligned with your daily target of ${targets.calories} kcal for ${goalName}.`
          : `Seu consumo calórico de ${currentIntakeStats.currentCalories} kcal está perfeitamente ajustado com sua meta diária de ${targets.calories} kcal para ${goalName}.`,
        recommendedAction: isEn
          ? 'Focus on pure water hydration and unsweetened digestive teas for the rest of the day.'
          : 'Concentre o restante do dia em hidratação pura e chás digestivos sem açúcar.'
      });
    }

    // 5. Hydration Optimization Tip
    const waterRecommended = Math.round((profile?.weight || 70) * 35);
    tips.push({
      id: 'tip-hydration',
      category: isEn ? 'Hydration & Metabolism' : 'Hidratação & Metabolismo',
      icon: Droplet,
      color: 'from-sky-500 to-blue-600',
      textColor: 'text-sky-400',
      title: isEn ? 'Optimize Cellular Hydration' : 'Otimize a Hidratação Celular',
      metricBadge: isEn ? `Water Goal: ~${waterRecommended}ml/day` : `Meta Hídrica: ~${waterRecommended}ml/dia`,
      content: isEn
        ? `To metabolize the ${currentIntakeStats.currentProtein}g of protein and calories consumed, your body needs about ${waterRecommended}ml of water. Proper hydration improves digestion and nutrient transport.`
        : `Para metabolizar os ${currentIntakeStats.currentProtein}g de proteína e as calorias consumidas, seu corpo necessita de aproximadamente ${waterRecommended}ml de água. Uma hidratação adequada potencializa a digestão e o transporte de nutrientes.`,
      recommendedAction: isEn
        ? 'Keep a water bottle nearby and sip glasses every 60–90 minutes.'
        : 'Mantenha uma garrafa de água por perto e fracione copos a cada 60-90 minutos.'
    });

    // 6. Food Logging & Habits Tip
    if (currentIntakeStats.hasTodayLogs) {
      tips.push({
        id: 'tip-logging-active',
        category: isEn ? 'Nutritional Consistency' : 'Consistência Nutricional',
        icon: Activity,
        color: 'from-teal-500 to-emerald-600',
        textColor: 'text-teal-400',
        title: isEn
          ? `${currentIntakeStats.todayLogsCount} Meal(s) Logged Today`
          : `${currentIntakeStats.todayLogsCount} Refeição(ões) Contabilizadas Hoje`,
        metricBadge: isEn ? 'Diary Updated 🟢' : 'Diário Atualizado 🟢',
        content: isEn
          ? 'Great job staying consistent with logging your meals! Continuous tracking boosts medium- and long-term nutritional goal success by 80%.'
          : 'Parabéns pela disciplina em registrar suas refeições! O registro contínuo eleva em 80% a taxa de sucesso nas metas nutricionais a médio e longo prazo.',
        recommendedAction: isEn
          ? 'Keep logging your snacks so Malu can fine-tune your upcoming meals.'
          : 'Continue registrando seus lanches para que a Malu ajuste as próximas refeições.'
      });
    } else {
      tips.push({
        id: 'tip-logging-reminder',
        category: isEn ? 'Active Food Diary' : 'Diário Alimentar Ativo',
        icon: Activity,
        color: 'from-emerald-500 to-teal-500',
        textColor: 'text-emerald-400',
        title: isEn ? 'Log Your Meals Today' : 'Registre suas Refeições de Hoje',
        metricBadge: isEn ? 'Awaiting Logs 📝' : 'Aguardando Registros 📝',
        content: isEn
          ? 'No meals have been logged for today yet. Logging breakfast or lunch takes less than 15 seconds and refines your macro forecasts in real time!'
          : 'Ainda não identificamos refeições registradas para hoje. Registrar o café da manhã ou almoço leva menos de 15 segundos e afina as previsões de macros em tempo real!',
        recommendedAction: isEn
          ? 'Tap Log Meal or use the smart camera for automatic plate analysis.'
          : 'Toque em Registrar Refeição ou utilize a câmera inteligente para análise automática.'
      });
    }

    return tips;
  }, [currentIntakeStats, targets, profile?.goals, profile?.weight, profile?.healthFocus, profile?.mutedAdCategories, isEn]);

  const handleNextTip = () => {
    playSfx('pop');
    vibrate(10);
    setActiveTipIndex(prev => (prev + 1) % dynamicAiTips.length);
  };

  const handlePrevTip = () => {
    playSfx('pop');
    vibrate(10);
    setActiveTipIndex(prev => (prev - 1 + dynamicAiTips.length) % dynamicAiTips.length);
  };

  const handleRefreshData = () => {
    playSfx('crystal');
    vibrate([20, 40]);
    setIsRefreshingAnimation(true);
    setAnimationKey(prev => prev + 1);
    setTimeout(() => setIsRefreshingAnimation(false), 900);
  };

  const handleOpenGoalsModal = () => {
    playSfx('tap');
    vibrate(15);
    setEditProtein(targets.protein);
    setEditCarbs(targets.carbs);
    setEditFat(targets.fat);
    setEditCalories(targets.calories);
    setSmartNotificationsEnabled((profile as any)?.smartNotificationsEnabled ?? true);
    setIsGoalsModalOpen(true);
  };

  const handleSaveGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingGoals(true);
    playSfx('success');
    vibrate([30, 50]);

    const unifiedBase = resolveUnifiedDailyGoals(profile);
    const newKcal = Number(editCalories) || unifiedBase.kcal;
    const newProt = Number(editProtein) || unifiedBase.proteinG;
    const newCarbs = Number(editCarbs) || unifiedBase.carbsG;
    const newFat = Number(editFat) || unifiedBase.fatG;

    const baseProfile: UserProfile = profile || ({
      name: 'Usuário NutriAI',
      age: 30,
      weight: 70,
      height: 170,
      gender: 'Masculino',
      activityLevel: 'moderado',
      goals: 'Perder peso',
      restrictions: [],
      allergies: [],
      equipment: [],
      intakeLogs: [],
    } as UserProfile);

    const updatedProfile: UserProfile = {
      ...applyUnifiedGoalsToProfile(baseProfile, {
        kcal: newKcal,
        proteinG: newProt,
        carbsG: newCarbs,
        fatG: newFat,
      }),
      smartNotificationsEnabled: smartNotificationsEnabled
    } as any;

    try {
      const user = auth.currentUser || (profile?.id ? { uid: profile.id } : null);
      if (user?.uid) {
        await setDoc(doc(db, 'users', user.uid), { 
          dailyGoals: updatedProfile.dailyGoals,
          macroTargets: updatedProfile.macroTargets,
          masterPlan: updatedProfile.masterPlan,
          waterGoal: updatedProfile.waterGoal,
          smartNotificationsEnabled: smartNotificationsEnabled
        }, { merge: true });
      }
    } catch (err) {
      console.warn("Aviso ao salvar metas e notificações no Firestore:", err);
    }

    if (onUpdateProfile) {
      onUpdateProfile(updatedProfile);
    }

    setIsSavingGoals(false);
    setIsGoalsModalOpen(false);

    window.dispatchEvent(new CustomEvent('app:notification', {
      detail: {
        title: isEn ? 'Goals & Alerts Saved! 🔔' : 'Metas & Alertas Salvos! 🔔',
        message: smartNotificationsEnabled 
          ? (isEn
              ? 'Smart notifications enabled: you will receive push alerts when reaching or exceeding your macro limits.'
              : 'Notificações inteligentes ativadas: você receberá alertas push ao atingir ou exceder seus limites.')
          : (isEn ? 'Goals updated successfully.' : 'Metas atualizadas com sucesso.'),
        type: 'success'
      }
    }));
  };

  const currentTip = dynamicAiTips[activeTipIndex] || dynamicAiTips[0];
  const TipIcon = currentTip.icon;

  // Calculate SVG circular stroke values for the Large Visual Indicator (Ring)
  const ringRadius = 58;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringProgress = Math.min(100, Math.max(0, criticalNutrient.compliance));
  const strokeDashoffset = ringCircumference - (ringProgress / 100) * ringCircumference;

  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="space-y-6 text-slate-100"
    >
      {/* Header Banner */}
      <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-r from-emerald-950 via-slate-900 to-teal-950 border border-emerald-800/40 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
          <Target className="w-64 h-64 text-emerald-400" />
        </div>

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="p-3 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              <PieIcon className="w-6 h-6 animate-pulse" />
            </span>
            <div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2">
                {isEn ? 'Nutritional Dashboard & Goals' : 'Dashboard Nutricional & Metas'}
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono">
                  {isEn ? 'Smart Layout' : 'Layout Inteligente'}
                </span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
                {isEn
                  ? `This layout automatically prioritizes your most critical macronutrient based on your health goal (${localizeGoal(profile?.goals, true) || 'Hypertrophy'}).`
                  : `O layout prioriza automaticamente o macronutriente mais crítico em relação à sua meta de saúde (${profile?.goals || 'Hipertrofia'}).`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={handleOpenGoalsModal}
              className="px-4 py-2.5 rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs flex items-center gap-2 shadow-lg shadow-emerald-600/30 transition-all active:scale-95 cursor-pointer"
              title={isEn ? 'Configure Macro Goals and Alerts' : 'Configurar Metas e Alertas de Macros'}
            >
              <Settings className="w-4 h-4 animate-spin-slow" />
              <span>{isEn ? 'Goals & Alerts ⚙️' : 'Configurar Metas & Alertas ⚙️'}</span>
            </button>
            <button
              onClick={handleRefreshData}
              disabled={isRefreshingAnimation}
              className="px-4 py-2.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 font-black text-xs flex items-center gap-2 border border-slate-700 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
              title={isEn ? 'Refresh data and charts' : 'Atualizar dados e gráficos'}
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshingAnimation ? 'animate-spin' : ''}`} />
              <span>{isEn ? 'Refresh' : 'Atualizar'}</span>
            </button>
          </div>
        </div>

        {/* Filter Chips & Layout Priority Controls */}
        <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider mr-2">
              {isEn ? 'Filter Macronutrient:' : 'Filtrar Macronutriente:'}
            </span>
            {[
              { key: 'all', label: isEn ? 'All Macros' : 'Todos os Macros' },
              { key: 'protein', label: isEn ? 'Protein 🥩' : 'Proteínas 🥩' },
              { key: 'carbs', label: isEn ? 'Carbs 🍞' : 'Carboidratos 🍞' },
              { key: 'fat', label: isEn ? 'Fats 🥑' : 'Gorduras 🥑' }
            ].map(m => (
              <button
                key={m.key}
                onClick={() => {
                  playSfx('pop');
                  vibrate(10);
                  setSelectedMetric(m.key as any);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  selectedMetric === m.key
                    ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 scale-105'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 border border-slate-700'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Chart View Mode Toggle Selector (Bar vs Donut) */}
          <div className="flex items-center bg-slate-900 rounded-xl p-1 border border-slate-800 shadow-sm">
            <button
              onClick={() => {
                playSfx('pop');
                setChartViewMode('bar');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                chartViewMode === 'bar'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
              title={isEn ? 'View bar chart' : 'Visualizar gráfico de barras'}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>{isEn ? 'Bars' : 'Barras'}</span>
            </button>
            <button
              onClick={() => {
                playSfx('pop');
                setChartViewMode('donut');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                chartViewMode === 'donut'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
              title={isEn ? 'View donut chart' : 'Visualizar gráfico de rosca (Donut)'}
            >
              <PieIcon className="w-3.5 h-3.5" />
              <span>{isEn ? 'Donut' : 'Rosca (Donut)'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* CONDITIONAL RENDERING: EXPANDED PRIORITY HERO CARD (LARGER VISUAL INDICATOR) */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`critical-hero-${criticalNutrient.type}-${animationKey}`}
          initial={{ opacity: 0, scale: 0.98, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: -15 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className={`p-6 md:p-8 rounded-3xl bg-gradient-to-br ${criticalNutrient.cardBg} border-2 border-emerald-500/40 shadow-2xl relative overflow-hidden`}
        >
          {/* Subtle Background Glow */}
          <div 
            className="absolute top-0 right-0 w-96 h-96 rounded-full blur-3xl pointer-events-none opacity-20 -mr-20 -mt-20"
            style={{ backgroundColor: criticalNutrient.color }}
          />

          <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-8">
            {/* Left Column: Context, Goal & Recommendations */}
            <div className="space-y-4 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-3 py-1 rounded-full text-xs font-black tracking-wider uppercase border flex items-center gap-1.5 ${criticalNutrient.badgeBg}`}>
                  {criticalNutrient.isCritical ? <AlertTriangle className="w-3.5 h-3.5 animate-bounce" /> : <Award className="w-3.5 h-3.5" />}
                  <span>{criticalNutrient.statusLabel}</span>
                </span>
                <span className="text-xs text-slate-400">
                  {isEn ? 'Primary Goal:' : 'Meta Primária:'}{' '}
                  <strong className="text-white">{localizeGoal(profile?.goals, isEn) || (isEn ? 'Muscle Hypertrophy' : 'Hipertrofia Muscular')}</strong>
                </span>
              </div>

              <div>
                <h3 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2.5">
                  <span>{criticalNutrient.emoji}</span>
                  <span>{criticalNutrient.headline}</span>
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed max-w-2xl">
                  {criticalNutrient.explanation}
                </p>
              </div>

              {/* Quick food adjustment recommendations pill bar */}
              <div className="pt-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
                  {isEn ? 'Quick Suggestions to Balance Today:' : 'Sugestões Rápidas para Equilibrar Hoje:'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {criticalNutrient.suggestedFoods.map((item, idx) => (
                    <div 
                      key={idx}
                      className="px-3.5 py-2.5 rounded-2xl bg-slate-900/80 border border-slate-700/60 flex items-center justify-between gap-2 shadow-sm"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-white text-xs block truncate">{item.name}</span>
                        <span className="text-[10px] text-slate-400">{item.portion}</span>
                      </div>
                      <span className="text-xs font-black text-emerald-400 whitespace-nowrap bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/20">
                        {item.gain}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: LARGER CIRCULAR VISUAL INDICATOR (GAUGE) */}
            <div className="flex flex-col items-center justify-center p-6 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-xl shrink-0 w-full sm:w-auto min-w-[280px]">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
                {isEn ? 'Featured Visual Indicator' : 'Indicador Visual de Destaque'}
              </span>

              {/* Large Circular Gauge SVG */}
              <div className="relative w-44 h-44 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 140 140">
                  {/* Background Track */}
                  <circle
                    cx="70"
                    cy="70"
                    r={ringRadius}
                    className="text-slate-800"
                    strokeWidth="12"
                    stroke="currentColor"
                    fill="transparent"
                  />
                  {/* Dynamic Animated Progress Track */}
                  <motion.circle
                    cx="70"
                    cy="70"
                    r={ringRadius}
                    stroke={criticalNutrient.color}
                    strokeWidth="12"
                    strokeDasharray={ringCircumference}
                    initial={{ strokeDashoffset: ringCircumference }}
                    animate={{ strokeDashoffset }}
                    transition={{ duration: 1.2, ease: "easeOut" }}
                    strokeLinecap="round"
                    fill="transparent"
                  />
                </svg>

                {/* Center Content of Ring */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                  <span className="text-3xl font-black text-white">
                    <AnimatedCounter value={criticalNutrient.compliance} suffix="%" />
                  </span>
                  <span className="text-[11px] font-bold text-slate-400 mt-0.5">
                    {criticalNutrient.label}
                  </span>
                </div>
              </div>

              {/* Metrics Under Ring */}
              <div className="mt-4 pt-3 border-t border-slate-800 w-full flex items-center justify-between text-xs px-2">
                <div className="text-left">
                  <span className="text-[10px] text-slate-400 block">{isEn ? 'Average Intake' : 'Consumo Médio'}</span>
                  <span className="font-black text-white text-sm">
                    <AnimatedCounter value={criticalNutrient.consumed} suffix={criticalNutrient.unit} />
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 block">{isEn ? 'Daily Target' : 'Meta Diária'}</span>
                  <span className="font-black text-emerald-400 text-sm">
                    {criticalNutrient.target}{criticalNutrient.unit}
                  </span>
                </div>
              </div>

              {/* Gap Badge */}
              <div className={`mt-3 w-full py-1.5 px-3 rounded-xl text-center text-[11px] font-bold ${
                criticalNutrient.isDeficit 
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' 
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              }`}>
                {criticalNutrient.isDeficit 
                  ? (isEn ? `Daily deficit: -${criticalNutrient.gap}${criticalNutrient.unit}` : `Déficit diário: -${criticalNutrient.gap}${criticalNutrient.unit}`)
                  : (isEn ? `Target met: +${criticalNutrient.gap}${criticalNutrient.unit}` : `Meta atingida: +${criticalNutrient.gap}${criticalNutrient.unit}`)}
              </div>

              {/* Action Button: Filter Macro in Charts */}
              <button
                onClick={() => {
                  playSfx('tap');
                  vibrate(10);
                  setSelectedMetric(criticalNutrient.type);
                }}
                className="mt-3.5 w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-slate-700"
              >
                <span>{isEn ? 'View on Weekly Chart' : 'Ver no Gráfico Semanal'}</span>
                <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
              </button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Target Comparison Cards Grid: Conditional Highlight on Prioritized Macro */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {/* Protein Card */}
        <motion.div 
          key={`protein-${animationKey}`}
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 25 }}
          className={`p-6 rounded-3xl bg-emerald-950/40 border shadow-xl relative overflow-hidden transition-all ${
            criticalNutrient.type === 'protein'
              ? 'border-2 border-emerald-400 ring-4 ring-emerald-500/20 shadow-emerald-500/10'
              : 'border-emerald-500/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">{isEn ? 'Protein' : 'Proteínas'}</span>
              {criticalNutrient.type === 'protein' && (
                <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 animate-pulse">
                  {isEn ? 'TOP FOCUS 🔥' : 'FOCO PRINCIPAL 🔥'}
                </span>
              )}
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-mono">
              {isEn ? 'Goal:' : 'Meta:'} <AnimatedCounter key={`tprot-${animationKey}`} value={targets.protein} suffix="g" />
            </span>
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <div>
              <span className="text-3xl font-black text-white">
                <AnimatedCounter key={`prot-${animationKey}`} value={weeklySummary.avgProtein} suffix="g" />
              </span>
              <span className="block text-xs text-emerald-300/80 font-medium mt-1">{isEn ? 'Daily average consumed' : 'Média diária consumida'}</span>
            </div>
            <div className={`text-right font-black text-lg ${weeklySummary.proteinCompliance >= 95 ? 'text-emerald-400' : 'text-amber-400'}`}>
              <AnimatedCounter key={`pcmp-${animationKey}`} value={weeklySummary.proteinCompliance} suffix="%" />
            </div>
          </div>
          <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden mt-4 p-0.5">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, weeklySummary.proteinCompliance)}%` }}
              transition={{ duration: 0.9, ease: "easeOut" }}
              className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full rounded-full"
            />
          </div>
        </motion.div>

        {/* Carbs Card */}
        <motion.div 
          key={`carbs-${animationKey}`}
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 25, delay: 0.1 }}
          className={`p-6 rounded-3xl bg-amber-950/40 border shadow-xl relative overflow-hidden transition-all ${
            criticalNutrient.type === 'carbs'
              ? 'border-2 border-amber-400 ring-4 ring-amber-500/20 shadow-amber-500/10'
              : 'border-amber-500/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">{isEn ? 'Carbs' : 'Carboidratos'}</span>
              {criticalNutrient.type === 'carbs' && (
                <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 animate-pulse">
                  {isEn ? 'TOP FOCUS 🍞' : 'FOCO PRINCIPAL 🍞'}
                </span>
              )}
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 font-mono">
              {isEn ? 'Goal:' : 'Meta:'} <AnimatedCounter key={`tcarb-${animationKey}`} value={targets.carbs} suffix="g" />
            </span>
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <div>
              <span className="text-3xl font-black text-white">
                <AnimatedCounter key={`carb-${animationKey}`} value={weeklySummary.avgCarbs} suffix="g" />
              </span>
              <span className="block text-xs text-amber-300/80 font-medium mt-1">{isEn ? 'Daily average consumed' : 'Média diária consumida'}</span>
            </div>
            <div className={`text-right font-black text-lg ${weeklySummary.carbsCompliance >= 90 && weeklySummary.carbsCompliance <= 110 ? 'text-emerald-400' : 'text-amber-400'}`}>
              <AnimatedCounter key={`ccmp-${animationKey}`} value={weeklySummary.carbsCompliance} suffix="%" />
            </div>
          </div>
          <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden mt-4 p-0.5">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, weeklySummary.carbsCompliance)}%` }}
              transition={{ duration: 0.9, ease: "easeOut", delay: 0.1 }}
              className="bg-gradient-to-r from-amber-500 to-yellow-400 h-full rounded-full"
            />
          </div>
        </motion.div>

        {/* Fat Card */}
        <motion.div 
          key={`fat-${animationKey}`}
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 25, delay: 0.2 }}
          className={`p-6 rounded-3xl bg-rose-950/40 border shadow-xl relative overflow-hidden transition-all ${
            criticalNutrient.type === 'fat'
              ? 'border-2 border-rose-400 ring-4 ring-rose-500/20 shadow-rose-500/10'
              : 'border-rose-500/30'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-rose-400 uppercase tracking-wider">{isEn ? 'Fats' : 'Gorduras'}</span>
              {criticalNutrient.type === 'fat' && (
                <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-rose-500 text-slate-950 animate-pulse">
                  {isEn ? 'TOP FOCUS 🥑' : 'FOCO PRINCIPAL 🥑'}
                </span>
              )}
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-300 font-mono">
              {isEn ? 'Goal:' : 'Meta:'} <AnimatedCounter key={`tfat-${animationKey}`} value={targets.fat} suffix="g" />
            </span>
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <div>
              <span className="text-3xl font-black text-white">
                <AnimatedCounter key={`fatval-${animationKey}`} value={weeklySummary.avgFat} suffix="g" />
              </span>
              <span className="block text-xs text-rose-300/80 font-medium mt-1">{isEn ? 'Daily average consumed' : 'Média diária consumida'}</span>
            </div>
            <div className={`text-right font-black text-lg ${weeklySummary.fatCompliance >= 90 && weeklySummary.fatCompliance <= 110 ? 'text-emerald-400' : 'text-amber-400'}`}>
              <AnimatedCounter key={`fcmp-${animationKey}`} value={weeklySummary.fatCompliance} suffix="%" />
            </div>
          </div>
          <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden mt-4 p-0.5">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, weeklySummary.fatCompliance)}%` }}
              transition={{ duration: 0.9, ease: "easeOut", delay: 0.2 }}
              className="bg-gradient-to-r from-rose-500 to-pink-400 h-full rounded-full"
            />
          </div>
        </motion.div>
      </div>

      {/* Main Recharts Section (Bar Chart vs Donut Chart Toggle) */}
      <motion.div 
        key={`chart-container-${chartViewMode}-${selectedMetric}-${animationKey}`}
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="p-6 md:p-8 rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-400" />
              {chartViewMode === 'bar'
                ? (isEn ? 'Weekly Intake vs. Profile Goals (Bars)' : 'Ingestão Semanal x Metas do Perfil (Barras)')
                : (isEn ? 'Average Macronutrient Ratio (Donut)' : 'Proporção Média de Macronutrientes (Rosca / Donut)')}
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              {chartViewMode === 'bar' 
                ? (isEn ? 'Day-by-day comparison of consumed macronutrients against your goals' : 'Comparativo dia a dia dos macronutrientes consumidos em relação às metas')
                : (isEn ? 'Proportional comparison of daily average intake against profile goals' : 'Comparativo proporcional da ingestão média diária com as metas do perfil')}
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs font-bold">
            {chartViewMode === 'bar' ? (
              <>
                {(selectedMetric === 'all' || selectedMetric === 'protein') && (
                  <span className="flex items-center gap-1.5 text-emerald-400">
                    <span className="w-3 h-3 rounded-md bg-emerald-500"></span> {isEn ? 'Protein' : 'Proteína'}
                  </span>
                )}
                {(selectedMetric === 'all' || selectedMetric === 'carbs') && (
                  <span className="flex items-center gap-1.5 text-amber-400">
                    <span className="w-3 h-3 rounded-md bg-amber-500"></span> {isEn ? 'Carbs' : 'Carbos'}
                  </span>
                )}
                {(selectedMetric === 'all' || selectedMetric === 'fat') && (
                  <span className="flex items-center gap-1.5 text-rose-400">
                    <span className="w-3 h-3 rounded-md bg-rose-500"></span> {isEn ? 'Fats' : 'Gorduras'}
                  </span>
                )}
              </>
            ) : (
              <span className="text-xs text-slate-400">{isEn ? 'Goal vs. Consumed (g)' : 'Meta x Consumido (g)'}</span>
            )}
          </div>
        </div>

        <div className="h-80 w-full flex items-center justify-center">
          {chartViewMode === 'bar' ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyData} margin={{ top: 15, right: 15, left: -10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.4} />
                <XAxis dataKey="dayLabel" stroke="#94a3b8" tick={{ fontSize: 12 }} />
                <YAxis stroke="#94a3b8" tick={{ fontSize: 12 }} unit="g" />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: '#0f172a', 
                    borderColor: '#334155', 
                    borderRadius: '16px',
                    color: '#f8fafc',
                    fontSize: '12px',
                    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.7)'
                  }}
                  formatter={(val: number, name: string) => {
                    const labelMap: Record<string, string> = isEn
                      ? {
                          protein: `Protein Consumed (${targets.protein}g goal)`,
                          carbs: `Carbs Consumed (${targets.carbs}g goal)`,
                          fat: `Fats Consumed (${targets.fat}g goal)`
                        }
                      : {
                          protein: `Proteína Consumida (${targets.protein}g meta)`,
                          carbs: `Carboidratos Consumidos (${targets.carbs}g meta)`,
                          fat: `Gorduras Consumidas (${targets.fat}g meta)`
                        };
                    return [`${val}g`, labelMap[name] || name];
                  }}
                />
                <Legend 
                  wrapperStyle={{ paddingTop: '15px', fontSize: '12px' }}
                  formatter={(value) => {
                    const map: Record<string, string> = isEn
                      ? {
                          protein: 'Protein (g)',
                          carbs: 'Carbs (g)',
                          fat: 'Fats (g)'
                        }
                      : {
                          protein: 'Proteína (g)',
                          carbs: 'Carboidratos (g)',
                          fat: 'Gorduras (g)'
                        };
                    return <span className="text-slate-200 font-semibold">{map[value] || value}</span>;
                  }}
                />

                {(selectedMetric === 'all' || selectedMetric === 'protein') && (
                  <Bar dataKey="protein" name="protein" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={45} animationDuration={1000} />
                )}
                {(selectedMetric === 'all' || selectedMetric === 'carbs') && (
                  <Bar dataKey="carbs" name="carbs" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={45} animationDuration={1000} />
                )}
                {(selectedMetric === 'all' || selectedMetric === 'fat') && (
                  <Bar dataKey="fat" name="fat" fill="#ec4899" radius={[6, 6, 0, 0]} maxBarSize={45} animationDuration={1000} />
                )}
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="w-full h-full flex flex-col md:flex-row items-center justify-center gap-6">
              <div className="w-full md:w-1/2 h-full relative flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={75}
                      outerRadius={110}
                      paddingAngle={6}
                      dataKey="value"
                      animationDuration={1000}
                    >
                      {donutChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} stroke="#0f172a" strokeWidth={3} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: '#0f172a', 
                        borderColor: '#334155', 
                        borderRadius: '16px',
                        color: '#f8fafc',
                        fontSize: '12px'
                      }}
                      formatter={(val: number, name: string, item: any) => [
                        isEn ? `${val}g (Goal: ${item.payload.target}g)` : `${val}g (Meta: ${item.payload.target}g)`,
                        name
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute text-center pointer-events-none">
                  <span className="text-2xl font-black text-white block">
                    <AnimatedCounter value={weeklySummary.avgCalories} />
                  </span>
                  <span className="text-[11px] uppercase font-bold text-slate-400">{isEn ? 'kcal/day' : 'kcal/dia'}</span>
                </div>
              </div>

              <div className="w-full md:w-1/2 space-y-3 px-4">
                <h4 className="font-bold text-white text-sm">{isEn ? 'Macro Donut Summary' : 'Resumo da Rosca Nutricional'}</h4>
                {donutChartData.map(item => {
                  const compliance = item.target > 0 ? Math.round((item.value / item.target) * 100) : 0;
                  return (
                    <div key={item.name} className="p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className="w-4 h-4 rounded-lg shadow-sm" style={{ backgroundColor: item.color }} />
                        <div>
                          <span className="font-bold text-white text-xs block">{item.name}</span>
                          <span className="text-[10px] text-slate-400">{isEn ? 'Goal:' : 'Meta:'} {item.target}g</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="font-black text-white text-sm">{item.value}g</span>
                        <span className={`block text-[10px] font-bold ${compliance >= 95 ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {isEn ? `${compliance}% reached` : `${compliance}% atingido`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </motion.div>

      {/* CARROSSEL DE DICAS NUTRICIONAIS INTELIGENTES (LOGO ABAIXO DO GRÁFICO DE MACRONUTRIENTES) */}
      <motion.div 
        key={`ai-tips-carousel-section-${animationKey}`}
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="p-6 md:p-8 rounded-3xl bg-gradient-to-r from-slate-900 via-slate-900/95 to-emerald-950/40 border border-emerald-500/30 shadow-2xl relative overflow-hidden"
      >
        {/* Subtle decorative glow */}
        <div 
          className="absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl pointer-events-none opacity-20"
          style={{ backgroundColor: currentTip.color.includes('emerald') ? '#10b981' : currentTip.color.includes('amber') ? '#f59e0b' : '#06b6d4' }}
        />

        {/* Carousel Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 relative z-10">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-lg shadow-emerald-600/20 shrink-0">
              <Sparkles className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-bold text-white tracking-tight">
                  {isEn ? 'AI Nutrition Tips Carousel' : 'Carrossel de Dicas Nutricionais da IA'}
                </h3>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono font-bold">
                  {activeTipIndex + 1} {isEn ? 'of' : 'de'} {dynamicAiTips.length}
                </span>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 flex items-center gap-1.5 font-medium">
                  <Activity className="w-3 h-3 text-emerald-400" />
                  {currentIntakeStats.hasTodayLogs
                    ? (isEn ? `${currentIntakeStats.todayLogsCount} meals logged today` : `${currentIntakeStats.todayLogsCount} refeições registradas hoje`)
                    : (isEn ? 'Recent Intake Calibrated' : 'Consumo Recente Calibrado')}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                {isEn
                  ? 'Real-time recommendations generated from your macronutrient and calorie intake history.'
                  : 'Recomendações em tempo real geradas a partir do seu histórico de consumo de macronutrientes e calorias.'}
              </p>
            </div>
          </div>

          {/* Navigation Controls */}
          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            <button
              onClick={handlePrevTip}
              className="w-10 h-10 rounded-full bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-all border border-slate-700/80 cursor-pointer shadow-md hover:scale-105 active:scale-95"
              title={isEn ? 'Previous tip' : 'Dica anterior'}
              aria-label={isEn ? 'Previous tip' : 'Dica anterior'}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              onClick={handleNextTip}
              className="w-10 h-10 rounded-full bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-all border border-slate-700/80 cursor-pointer shadow-md hover:scale-105 active:scale-95"
              title={isEn ? 'Next tip' : 'Próxima dica'}
              aria-label={isEn ? 'Next tip' : 'Próxima dica'}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Carousel Active Slide Card */}
        <div className="relative min-h-[140px] flex items-center z-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentTip.id}
              initial={{ opacity: 0, x: 25, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -25, scale: 0.98 }}
              transition={{ duration: 0.35, ease: "easeInOut" }}
              className="w-full bg-slate-800/80 rounded-2xl p-5 sm:p-6 border border-slate-700/80 shadow-inner flex flex-col sm:flex-row items-start sm:items-center gap-5"
            >
              <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${currentTip.color} flex items-center justify-center text-white shadow-xl shrink-0`}>
                <TipIcon className="w-7 h-7" />
              </div>
              <div className="space-y-2 flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-900/90 ${currentTip.textColor} border border-slate-700`}>
                    {currentTip.category}
                  </span>
                  {currentTip.metricBadge && (
                    <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-900/90 text-slate-300 border border-slate-700 font-mono">
                      {currentTip.metricBadge}
                    </span>
                  )}
                </div>
                <h4 className="font-bold text-white text-base sm:text-lg">
                  {currentTip.title}
                </h4>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {currentTip.content}
                </p>
                {currentTip.recommendedAction && (
                  <div className="pt-1.5 flex items-start sm:items-center gap-2 text-xs font-semibold text-emerald-300 bg-emerald-950/40 p-2.5 rounded-xl border border-emerald-500/20">
                    <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
                    <span>{currentTip.recommendedAction}</span>
                  </div>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Carousel Pagination Dots */}
        <div className="flex justify-center items-center gap-2 mt-5 relative z-10">
          {dynamicAiTips.map((tip, idx) => (
            <button
              key={tip.id || idx}
              onClick={() => {
                playSfx('pop');
                vibrate(10);
                setActiveTipIndex(idx);
              }}
              className={`h-2.5 rounded-full transition-all cursor-pointer ${
                activeTipIndex === idx 
                  ? 'w-9 bg-emerald-500 shadow-md shadow-emerald-500/50' 
                  : 'w-2.5 bg-slate-700 hover:bg-slate-600'
              }`}
              title={isEn ? `Go to tip ${idx + 1}: ${tip.category}` : `Ir para dica ${idx + 1}: ${tip.category}`}
              aria-label={isEn ? `Go to tip ${idx + 1}` : `Ir para dica ${idx + 1}`}
            />
          ))}
        </div>
      </motion.div>

      {/* GRÁFICO DE BARRAS RECHARTS DE INGESTÃO DE ÁGUA SEMANAL */}
      <motion.div 
        key={`weekly-water-chart-section-${animationKey}`}
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <WeeklyWaterIntakeBarChart 
          profile={profile} 
          onUpdateProfile={(updater) => {
            if (onUpdateProfile && profile) {
              const updated = updater(profile);
              if (updated) onUpdateProfile(updated);
            }
          }}
        />
      </motion.div>

      {/* GOAL CONFIGURATION & SMART NOTIFICATIONS MODAL */}
      <AnimatePresence>
        {isGoalsModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-slate-900 border border-emerald-500/40 rounded-3xl max-w-lg w-full p-6 md:p-8 shadow-2xl relative space-y-6 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                    <Settings className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">{isEn ? 'Configure Goals & Alerts' : 'Configurar Metas & Alertas'}</h3>
                    <p className="text-xs text-slate-400">{isEn ? 'Set macro limits and smart notifications' : 'Defina limites de macros e notificações inteligentes'}</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsGoalsModalOpen(false)}
                  className="w-9 h-9 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveGoals} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
                    <span>{isEn ? 'Protein (g)' : 'Proteínas (g)'}</span>
                    <span className="text-emerald-400 font-mono">{editProtein}g</span>
                  </label>
                  <input
                    type="number"
                    min="30"
                    max="400"
                    value={editProtein}
                    onChange={(e) => setEditProtein(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-2xl px-4 py-3 text-white text-sm focus:outline-none focus:border-emerald-500"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
                    <span>{isEn ? 'Carbohydrates (g)' : 'Carboidratos (g)'}</span>
                    <span className="text-amber-400 font-mono">{editCarbs}g</span>
                  </label>
                  <input
                    type="number"
                    min="30"
                    max="600"
                    value={editCarbs}
                    onChange={(e) => setEditCarbs(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-2xl px-4 py-3 text-white text-sm focus:outline-none focus:border-emerald-500"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
                    <span>{isEn ? 'Fats (g)' : 'Gorduras (g)'}</span>
                    <span className="text-rose-400 font-mono">{editFat}g</span>
                  </label>
                  <input
                    type="number"
                    min="20"
                    max="200"
                    value={editFat}
                    onChange={(e) => setEditFat(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-2xl px-4 py-3 text-white text-sm focus:outline-none focus:border-emerald-500"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
                    <span>{isEn ? 'Total Calories (kcal)' : 'Calorias Totais (kcal)'}</span>
                    <span className="text-violet-400 font-mono">{editCalories} kcal</span>
                  </label>
                  <input
                    type="number"
                    min="1000"
                    max="5000"
                    value={editCalories}
                    onChange={(e) => setEditCalories(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-2xl px-4 py-3 text-white text-sm focus:outline-none focus:border-emerald-500"
                    required
                  />
                </div>

                {/* Smart Notifications Toggle Selector */}
                <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700/80 flex items-center justify-between gap-4 mt-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                      <BellRing className="w-5 h-5 animate-bounce" />
                    </div>
                    <div>
                      <h4 className="font-bold text-white text-xs">{isEn ? 'Smart Notifications 🔔' : 'Notificações Inteligentes 🔔'}</h4>
                      <p className="text-[11px] text-slate-400">
                        {isEn
                          ? 'Push alerts when you are about to hit or exceed daily macronutrient targets.'
                          : 'Alertas push quando estiver prestes a atingir ou exceder os limites diários de macronutrientes.'}
                      </p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input 
                      type="checkbox" 
                      checked={smartNotificationsEnabled} 
                      onChange={(e) => {
                        playSfx('pop');
                        setSmartNotificationsEnabled(e.target.checked);
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsGoalsModalOpen(false)}
                    className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition-colors cursor-pointer"
                  >
                    {isEn ? 'Cancel' : 'Cancelar'}
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingGoals}
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/30 transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
                  >
                    {isSavingGoals ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    <span>{isEn ? 'Save Goals & Alerts' : 'Salvar Metas & Alertas'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
