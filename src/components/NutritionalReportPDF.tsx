import React, { useState } from 'react';
import { jsPDF } from 'jspdf';
import { 
  FileText, Download, CheckCircle2, User, Calendar, Flame, 
  Heart, Activity, Droplets, Sparkles, Printer, Eye, X, ShieldAlert,
  FileSpreadsheet, SlidersHorizontal
} from 'lucide-react';
import { UserProfile } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import { HealthReportExportModal } from './HealthReportExportModal';
import { safeGet } from '../lib/storage';
import { isOnboardingCompleted, resolveUnifiedDailyGoals } from '../lib/nutritionGoals';
import { useLanguage } from '../contexts/LanguageContext';
import { isValidAge, isValidHeight, isValidWeight } from '../lib/profileValidation';

const parseSafeJsonArray = (raw: string | null): any[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

interface NutritionalReportPDFProps {
  profile: UserProfile | null;
  isOpen?: boolean;
  onClose?: () => void;
}

export function NutritionalReportPDF({ profile, isOpen = true, onClose }: NutritionalReportPDFProps) {
  const { language } = useLanguage();
  const isEn = Boolean(language?.toLowerCase().startsWith('en'));
  const localeStr = isEn ? 'en-US' : 'pt-BR';
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [showAdvancedModal, setShowAdvancedModal] = useState(false);

  const hasSavedCalorieGoal = Boolean(
    (profile?.dailyGoals?.kcal && profile.dailyGoals.kcal > 0) ||
    (profile?.macroTargets?.calories && profile.macroTargets.calories > 0) ||
    (profile?.masterPlan?.dailyCalories && profile.masterPlan.dailyCalories > 0) ||
    isOnboardingCompleted(profile)
  );
  const unifiedGoals = hasSavedCalorieGoal ? resolveUnifiedDailyGoals(profile) : null;
  const dailyCalories = unifiedGoals ? Math.round(unifiedGoals.kcal) : null;

  const name = profile?.name || (isEn ? 'NutriAI User' : 'Usuário NutriAI');
  const age = isValidAge(profile?.age) ? Number(profile?.age) : null;
  const normalizedGender = String(profile?.gender || '').toLowerCase();
  const gender = normalizedGender === 'female' || normalizedGender === 'feminino'
    ? (isEn ? 'Female' : 'Feminino')
    : normalizedGender === 'male' || normalizedGender === 'masculino'
    ? (isEn ? 'Male' : 'Masculino')
    : (isEn ? 'Not specified' : 'Não informado');
  const weight = isValidWeight(profile?.weight) ? Number(profile?.weight) : null;
  const height = isValidHeight(profile?.height) ? Number(profile?.height) : null;
  const heightLabel = profile?.height != null && !height
    ? (isEn ? 'Confirm height' : 'Confirmar altura')
    : height ? `${height} cm` : (isEn ? 'Not specified' : 'Não informada');
  const imcStr = weight && height ? (weight / ((height / 100) ** 2)).toFixed(1) : '—';
  const goal = profile?.goals?.trim() || (isEn ? 'Not set' : 'Não definido');
  const waterGoalLiters = unifiedGoals
    ? (unifiedGoals.waterMl / 1000).toFixed(1)
    : weight
    ? ((weight * 35) / 1000).toFixed(1)
    : null;
  const allergies = profile?.allergies && profile.allergies.length > 0
    ? profile.allergies.join(', ')
    : (isEn ? 'No allergies registered' : 'Nenhuma alergia cadastrada');
  const restrictions = profile?.restrictions && profile.restrictions.length > 0
    ? profile.restrictions.join(', ')
    : (isEn ? 'No severe restrictions' : 'Sem restrições severas');

  // Fast CSV download directly from card
  const handleQuickCsv = () => {
    try {
      setIsExportingCsv(true);
      playSfx('tap');
      vibrate(20);

      // Collect data
      const bpRaw = profile?.bloodPressureLogs || [];
      const localBp = safeGet('nutri_blood_pressure_logs') || safeGet('nutri-blood-pressure-logs');
      const bpLogs = bpRaw.length > 0 ? bpRaw : parseSafeJsonArray(localBp);

      const glucoseLogs = parseSafeJsonArray(safeGet('nutri-glucose-logs-v2'));
      const photoLogs = parseSafeJsonArray(safeGet('nutri-photo-evolution'));

      const escape = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;
      const rows: string[] = [];

      rows.push([isEn ? 'COMPREHENSIVE CLINICAL REPORT - NUTRIAI' : 'RELATÓRIO CLÍNICO INTEGRAL - NUTRIAI'].map(escape).join(';'));
      rows.push([
        isEn ? 'Patient:' : 'Paciente:', name,
        isEn ? 'Age:' : 'Idade:', age ? (isEn ? `${age} years` : `${age} anos`) : (isEn ? 'Not specified' : 'Não informada'),
        isEn ? 'Weight:' : 'Peso:', weight ? `${weight} kg` : (isEn ? 'Not specified' : 'Não informado'),
        isEn ? 'Height:' : 'Altura:', heightLabel,
        isEn ? 'BMI:' : 'IMC:', imcStr
      ].map(escape).join(';'));
      rows.push([
        isEn ? 'Goal:' : 'Objetivo:', goal,
        isEn ? 'Calorie Goal:' : 'Meta Calórica:', dailyCalories !== null ? (isEn ? `${dailyCalories} kcal / day` : `${dailyCalories} kcal / dia`) : (isEn ? 'Goal not set' : 'Meta não definida'),
        isEn ? 'Issue Date:' : 'Data de Emissão:', new Date().toLocaleDateString(localeStr)
      ].map(escape).join(';'));
      rows.push('');

      // Blood Pressure
      rows.push([isEn ? '--- BLOOD PRESSURE LOGS (BP) ---' : '--- REGISTROS DE PRESSÃO ARTERIAL (PA) ---'].map(escape).join(';'));
      rows.push((isEn
        ? ['Date/Time', 'Systolic (mmHg)', 'Diastolic (mmHg)', 'Pulse (BPM)', 'Status', 'Notes']
        : ['Data/Hora', 'Sistólica (mmHg)', 'Diastólica (mmHg)', 'Pulso (BPM)', 'Status', 'Observações']).map(escape).join(';'));
      if (bpLogs.length === 0) {
        rows.push([isEn ? 'No blood pressure logs' : 'Sem registros de pressão', '', '', '', '', ''].map(escape).join(';'));
      } else {
        bpLogs.forEach((l: any) => {
          const sys = l.systolic;
          const dia = l.diastolic;
          if (!sys || !dia) return;
          const status = sys >= 140 || dia >= 90
            ? (isEn ? 'High Pressure' : 'Pressão Elevada')
            : sys >= 120 || dia >= 80
            ? (isEn ? 'Attention' : 'Atenção')
            : 'Normal';
          rows.push([l.date || '', sys, dia, l.bpm || '-', status, l.notes || ''].map(escape).join(';'));
        });
      }
      rows.push('');

      // Glucose
      rows.push([isEn ? '--- BLOOD GLUCOSE LOGS ---' : '--- REGISTROS DE GLICEMIA CAPILAR ---'].map(escape).join(';'));
      rows.push((isEn
        ? ['Date/Time', 'Glucose (mg/dL)', 'Context', 'Status', 'Notes']
        : ['Data/Hora', 'Glicemia (mg/dL)', 'Contexto', 'Status', 'Observações']).map(escape).join(';'));
      if (glucoseLogs.length === 0) {
        rows.push([isEn ? 'No logs yet' : 'Sem registro ainda', '', '', '', ''].map(escape).join(';'));
      } else {
        glucoseLogs.forEach((g: any) => {
          const val = g.value;
          if (!val) return;
          const status = val < 70
            ? (isEn ? 'Hypoglycemia' : 'Hipoglicemia')
            : val <= 99
            ? (isEn ? 'Normal (Fasting)' : 'Normal (Jejum)')
            : val <= 140
            ? (isEn ? 'Post-meal Adequate' : 'Pós-prandial Adequado')
            : (isEn ? 'Elevated Attention' : 'Atenção Elevada');
          rows.push([g.date || '', val, g.context || (isEn ? 'Routine' : 'Rotina'), status, g.notes || ''].map(escape).join(';'));
        });
      }
      rows.push('');

      // Habits
      rows.push([isEn ? '--- LIFESTYLE & ROUTINE HABITS ---' : '--- HÁBITOS DE VIDA & ROTINA ---'].map(escape).join(';'));
      rows.push((isEn ? ['Category', 'Details / Metric'] : ['Categoria', 'Detalhes / Métrica']).map(escape).join(';'));
      rows.push([
        isEn ? 'Daily Hydration Goal' : 'Meta de Hidratação Diária',
        waterGoalLiters ? (isEn ? `${waterGoalLiters} Liters / day` : `${waterGoalLiters} Litros / dia`) : (isEn ? 'Goal not set' : 'Meta não definida')
      ].map(escape).join(';'));
      rows.push([
        isEn ? 'Sleep Quality' : 'Qualidade do Sono',
        profile?.sleepLogs?.length ? (isEn ? `${profile.sleepLogs.length} monitored logs` : `${profile.sleepLogs.length} registros monitorados`) : (isEn ? 'No logs yet' : 'Sem registros ainda')
      ].map(escape).join(';'));
      rows.push([isEn ? 'Registered Allergies' : 'Alergias Cadastradas', allergies].map(escape).join(';'));
      rows.push([isEn ? 'Dietary Restrictions' : 'Restrições Alimentares', restrictions].map(escape).join(';'));
      rows.push('');

      // Evolution Photos
      rows.push([isEn ? '--- PROGRESS PHOTO LOG ---' : '--- REGISTRO DE FOTOS DE EVOLUÇÃO ---'].map(escape).join(';'));
      rows.push([isEn ? 'Total Photos Attached to Profile' : 'Total de Fotografias Anexadas no Perfil', photoLogs.length].map(escape).join(';'));
      photoLogs.forEach((p: any, idx: number) => {
        rows.push([`${isEn ? 'Photo' : 'Foto'} #${idx + 1}`, p.date || '', p.analysis || (isEn ? 'Muscle tone and posture analysis' : 'Análise de tônus muscular e postura')].map(escape).join(';'));
      });

      const csvContent = '\uFEFF' + rows.join('\r\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeFilename = name.replace(/\s+/g, '_') || (isEn ? 'User' : 'Usuario');
      link.setAttribute('href', url);
      link.setAttribute('download', `NutriAI_${isEn ? 'Clinical_History' : 'Historico_Clinico'}_${safeFilename}_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      playSfx('success');
      vibrate([20, 80, 20]);
    } catch (err) {
      console.error('Erro ao gerar CSV rápido:', err);
    } finally {
      setIsExportingCsv(false);
    }
  };

  const generatePDF = async () => {
    try {
      setIsGenerating(true);
      playSfx('tap');
      vibrate(15);

      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const today = new Date().toLocaleDateString(localeStr, {
        day: '2-digit',
        month: 'long',
        year: 'numeric'
      });

      // Header Colors & Banner
      doc.setFillColor(16, 185, 129); // Emerald 500
      doc.rect(0, 0, 210, 28, 'F');

      // Title & Subtitle
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(20);
      doc.text(isEn ? 'NutriAI - Clinical Nutrition Report' : 'NutriAI - Relatório Nutricional Clínico', 14, 15);

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text(isEn ? `Generated for medical/nutritional follow-up • ${today}` : `Gerado para acompanhamento médico/nutricional • ${today}`, 14, 22);

      // Section 1: Dados do Paciente
      doc.setFillColor(241, 245, 249); // Slate 100
      doc.roundedRect(14, 34, 182, 36, 3, 3, 'F');

      doc.setTextColor(15, 23, 42); // Slate 900
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(isEn ? '1. PATIENT DATA & GUIDELINES' : '1. DADOS DO PACIENTE & DIRETRIZES', 18, 42);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(51, 65, 85);

      doc.text(`• ${isEn ? 'Name' : 'Nome'}: ${name}`, 18, 50);
      doc.text(`• ${isEn ? 'Age' : 'Idade'}: ${age ? (isEn ? `${age} yrs` : `${age} anos`) : (isEn ? 'N/A' : 'Não informada')} | ${isEn ? 'Gender' : 'Gênero'}: ${gender}`, 18, 56);
      doc.text(`• ${isEn ? 'Weight' : 'Peso'}: ${weight ? `${weight} kg` : 'N/A'} | ${isEn ? 'Height' : 'Altura'}: ${height ? `${height} cm` : 'N/A'} | ${isEn ? 'BMI' : 'IMC'}: ${imcStr}`, 18, 62);

      doc.text(`• ${isEn ? 'Primary Goal' : 'Objetivo Principal'}: ${goal}`, 110, 50);
      doc.text(`• ${isEn ? 'Daily Calorie Goal' : 'Meta Calórica Diária'}: ${dailyCalories !== null ? `${dailyCalories} kcal` : (isEn ? 'Not set' : 'Meta não definida')}`, 110, 56);
      doc.text(`• ${isEn ? 'Allergies/Restrictions' : 'Alergias/Restrições'}: ${allergies}`, 110, 62);

      // Section 2: Distribuição de Macronutrientes
      doc.setFillColor(236, 253, 245); // Emerald 50
      doc.roundedRect(14, 76, 182, 42, 3, 3, 'F');

      doc.setTextColor(6, 95, 70); // Emerald 800
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(isEn ? '2. MACRONUTRIENT PLAN & METABOLISM' : '2. PLANO DE MACRONUTRIENTES & METABOLISMO', 18, 84);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);

      if (unifiedGoals && dailyCalories !== null) {
        doc.text(isEn ? `• Protein: ~${unifiedGoals.proteinG}g / day (muscle synthesis & satiety)` : `• Proteínas: ~${unifiedGoals.proteinG}g / dia (síntese muscular e saciedade)`, 18, 92);
        doc.text(isEn ? `• Complex Carbs: ~${unifiedGoals.carbsG}g / day (sustained energy)` : `• Carboidratos Complexos: ~${unifiedGoals.carbsG}g / dia (energia sustentada)`, 18, 98);
        doc.text(isEn ? `• Healthy Fats: ~${unifiedGoals.fatG}g / day (hormonal support)` : `• Gorduras Saudáveis: ~${unifiedGoals.fatG}g / dia (suporte hormonal)`, 18, 104);
      } else {
        doc.text(isEn ? '• Protein: Goal not set (complete profile setup)' : '• Proteínas: Meta não definida (conclua a configuração do perfil)', 18, 92);
        doc.text(isEn ? '• Carbs: Goal not set' : '• Carboidratos: Meta não definida', 18, 98);
        doc.text(isEn ? '• Fats: Goal not set' : '• Gorduras: Meta não definida', 18, 104);
      }
      doc.text(`• ${isEn ? 'Hydration Goal' : 'Meta de Hidratação'}: ${waterGoalLiters ? (isEn ? `~${waterGoalLiters} Liters / day` : `~${waterGoalLiters} Litros / dia`) : (isEn ? 'Not set' : 'Meta não definida')}`, 18, 110);

      // Section 3: Sinais Vitais e Histórico Clínico Real
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(14, 124, 182, 46, 3, 3, 'F');

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(isEn ? '3. VITAL SIGNS & MONITORING LOG' : '3. REGISTRO DE SINAIS VITAIS & MONITORAMENTO', 18, 132);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);

      doc.text(isEn ? 'Parameter' : 'Parâmetro', 18, 140);
      doc.text(isEn ? 'Latest Reading' : 'Última Medição', 75, 140);
      doc.text(isEn ? 'Reference Range' : 'Faixa de Referência', 135, 140);

      doc.setLineWidth(0.2);
      doc.setDrawColor(203, 213, 225);
      doc.line(18, 142, 190, 142);

      // Load real latest BP and Glucose
      const bpRaw = profile?.bloodPressureLogs || [];
      const localBp = safeGet('nutri_blood_pressure_logs') || safeGet('nutri-blood-pressure-logs');
      const bpLogs = bpRaw.length > 0 ? bpRaw : parseSafeJsonArray(localBp);
      const latestBp = bpLogs[0];

      const glucoseLogs = parseSafeJsonArray(safeGet('nutri-glucose-logs-v2'));
      const latestGlucose = glucoseLogs[0];

      doc.text(isEn ? 'Blood Pressure' : 'Pressão Arterial', 18, 148);
      doc.text(latestBp ? `${latestBp.systolic} / ${latestBp.diastolic} mmHg (${latestBp.systolic < 120 && latestBp.diastolic < 80 ? 'Normal' : (isEn ? 'Attention' : 'Atenção')})` : (isEn ? 'No log' : 'Sem registro'), 75, 148);
      doc.text('< 120/80 mmHg', 135, 148);

      doc.text(isEn ? 'Fasting Glucose' : 'Glicemia de Jejum', 18, 154);
      doc.text(latestGlucose ? `${latestGlucose.value} mg/dL (${latestGlucose.value <= 99 ? 'Normal' : (isEn ? 'Attention' : 'Atenção')})` : (isEn ? 'No log' : 'Sem registro'), 75, 154);
      doc.text('70 - 99 mg/dL', 135, 154);

      const latestSleep = profile?.sleepLogs?.[0];
      doc.text(isEn ? 'Sleep Quality' : 'Qualidade do Sono', 18, 160);
      doc.text(latestSleep ? (isEn ? `${latestSleep.durationHours} Hours / Night` : `${latestSleep.durationHours} Horas / Noite`) : (isEn ? 'No log' : 'Sem registro'), 75, 160);
      doc.text(isEn ? '7 - 9 Hours' : '7 - 9 Horas', 135, 160);

      const photoCount = parseSafeJsonArray(safeGet('nutri-photo-evolution')).length;
      doc.text(isEn ? 'Progress Photos' : 'Fotos de Evolução', 18, 166);
      doc.text(isEn ? `${photoCount} photos logged` : `${photoCount} fotos registradas`, 75, 166);
      doc.text(isEn ? 'Continuous Tracking' : 'Acompanhamento Contínuo', 135, 166);

      // Section 4: Parecer NutriAI & Assinatura
      doc.setFillColor(240, 253, 250); // Teal 50
      doc.roundedRect(14, 176, 182, 54, 3, 3, 'F');

      doc.setTextColor(15, 118, 110);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(isEn ? '4. AI ASSISTANT RECOMMENDATIONS (NUCI)' : '4. RECOMENDAÇÕES DA ASSISTENTE IA (NUCI)', 18, 184);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(51, 65, 85);

      const recommendations = isEn
        ? [
            "1. Keep fiber and vegetable intake distributed across meals for glycemic control.",
            "2. Prioritize lean protein at main meals to maintain an optimal amino acid profile.",
            "3. Drink water regularly throughout the day, increasing intake post-workout.",
            "4. Share this report with your nutritionist or doctor at your next visit."
          ]
        : [
            "1. Manter a ingestão fracionada de vegetais e fibras para controle glicêmico.",
            "2. Dar prioridade a proteina magra nas refeições principais para manter o perfil proteico ideal.",
            "3. Ingerir água regularmente ao longo do dia, reforçando no período pós-treino.",
            "4. Apresentar este relatório ao seu nutricionista ou médico no próximo atendimento."
          ];

      recommendations.forEach((rec, i) => {
        doc.text(rec, 18, 192 + (i * 6));
      });

      // Signature area
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(isEn ? 'Report automatically generated by the NutriAI v2.4 Nutritional Intelligence engine.' : 'Relatório gerado automaticamente pelo motor de Inteligência Nutricional NutriAI v2.4.', 18, 222);

      // Footer Page Number
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(isEn ? 'NutriAI App • Printed document for health tracking purposes' : 'NutriAI App • Documento impresso para fins de acompanhamento de saúde', 14, 285);
      doc.text(isEn ? 'Page 1 of 1' : 'Página 1 de 1', 180, 285);

      // Save file
      const filename = `NutriAI_${isEn ? 'Clinical_Report' : 'Relatorio_Clinico'}_${name.replace(/\s+/g, '_')}.pdf`;
      doc.save(filename);

      playSfx('success');
      vibrate([20, 100, 20]);
    } catch (err) {
      console.error("Erro ao gerar PDF:", err);
    } finally {
      setIsGenerating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="w-full max-w-4xl mx-auto p-6 bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-xl space-y-6 animate-fade-in">
      <div className="flex items-start justify-between border-b border-slate-100 dark:border-slate-700 pb-4 gap-4 w-full">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full min-w-0">
          <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0 w-12 h-12 flex items-center justify-center">
            <FileText className="w-6 h-6" />
          </div>
          <div className="min-w-0 w-full">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-800 dark:text-slate-100 flex flex-wrap items-center gap-2">
              {isEn ? 'Export Complete Clinical Report' : 'Exportar Relatório Clínico Completo'}
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-bold whitespace-nowrap shrink-0">
                {isEn ? 'PDF & CSV • For Nutritionists' : 'PDF & CSV • Para Nutricionistas'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isEn
                ? 'Generate complete documents (blood pressure, glucose, habits, and progress photos) to bring to your next health appointment.'
                : 'Gere documentos completos (pressão, glicemia, hábitos e fotos de evolução) para apresentar na sua próxima consulta de saúde.'}
            </p>
          </div>
        </div>
        {onClose && (
          <button 
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Preview Card */}
      <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-4 text-xs">
        <div className="flex items-center justify-between text-slate-700 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-800 pb-2">
          <span className="flex items-center gap-1.5">
            <User className="w-4 h-4 text-emerald-500" />
            <span>{isEn ? 'Patient Summary Data:' : 'Dados de Resumo do Paciente:'}</span>
          </span>
          <span className="text-[11px] text-slate-400 font-normal">
            {isEn ? `Updated on ${new Date().toLocaleDateString(localeStr)}` : `Atualizado em ${new Date().toLocaleDateString(localeStr)}`}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-slate-600 dark:text-slate-300">
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80">
            <span className="text-[10px] text-slate-400 font-semibold block">{isEn ? 'Name' : 'Nome'}</span>
            <span className="font-bold text-slate-800 dark:text-slate-100 truncate block">{name}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80">
            <span className="text-[10px] text-slate-400 font-semibold block">{isEn ? 'Age / Gender' : 'Idade / Gênero'}</span>
            <span className="font-bold text-slate-800 dark:text-slate-100 block">
              {age
                ? (isEn ? `${age} yrs (${gender})` : `${age} anos (${gender})`)
                : (isEn ? `Not specified (${gender})` : `Não informada (${gender})`)}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80">
            <span className="text-[10px] text-slate-400 font-semibold block">{isEn ? 'Weight / Height' : 'Peso / Altura'}</span>
            <span className="font-bold text-slate-800 dark:text-slate-100 block">
              {weight || height
                ? `${weight ? `${weight} kg` : 'N/A'} / ${height ? `${height} cm` : 'N/A'}`
                : (isEn ? 'Not specified' : 'Não informado')}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80">
            <span className="text-[10px] text-slate-400 font-semibold block">{isEn ? 'Calorie Goal' : 'Meta Calórica'}</span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400 block">
              {dailyCalories !== null
                ? (isEn ? `${dailyCalories} kcal / day` : `${dailyCalories} kcal / dia`)
                : (isEn ? 'Goal not set' : 'Meta não definida')}
            </span>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>
            {isEn
              ? 'Export includes vital signs history (blood pressure and glucose), hydration balance, sleep/fasting habits, and progress photos.'
              : 'A exportação inclui histórico de sinais vitais (pressão arterial e glicemia), balanço hídrico, hábitos de sono/jejum e registro fotográfico de evolução.'}
          </span>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 w-full">
        <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span className="truncate">{isEn ? 'A4 (PDF) and Spreadsheet (CSV) formats compatible with Excel and WhatsApp.' : 'Formatos A4 (PDF) e Planilha (CSV) compatíveis com Excel e WhatsApp.'}</span>
        </span>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {/* Advanced Filters Modal Button */}
          <button
            type="button"
            onClick={() => {
              playSfx('tap');
              setShowAdvancedModal(true);
            }}
            className="px-4 py-2.5 rounded-full border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500" />
            <span>{isEn ? 'Filters & Modules' : 'Filtros & Módulos'}</span>
          </button>

          {/* Quick CSV Button */}
          <button
            type="button"
            onClick={handleQuickCsv}
            disabled={isExportingCsv}
            className="px-4 py-2.5 rounded-full bg-slate-800 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 active:scale-95 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>{isExportingCsv ? (isEn ? 'Exporting CSV...' : 'Exportando CSV...') : (isEn ? 'Download CSV' : 'Baixar CSV')}</span>
          </button>

          {/* PDF Button */}
          <button
            type="button"
            onClick={generatePDF}
            disabled={isGenerating}
            className="px-5 py-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 active:scale-95 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 transition-all cursor-pointer disabled:opacity-50"
          >
            <Download className={`w-3.5 h-3.5 ${isGenerating ? 'animate-bounce' : ''}`} />
            <span>{isGenerating ? (isEn ? 'Generating PDF...' : 'Gerando PDF...') : (isEn ? 'Download PDF Report' : 'Baixar Relatório PDF')}</span>
          </button>
        </div>
      </div>

      {/* Advanced Export Modal */}
      {showAdvancedModal && (
        <HealthReportExportModal
          profile={profile}
          isOpen={showAdvancedModal}
          onClose={() => setShowAdvancedModal(false)}
        />
      )}
    </div>
  );
}
