import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Lightbulb, RefreshCw, Volume2, Sparkles, Database, 
  ArrowRight, Flame, ShieldCheck, ChevronRight, Apple, Zap, Droplet, Bell
} from 'lucide-react';
import { UserProfile } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import { speak } from '../lib/speech';
import { MALU_VOICE_ID } from '../lib/maluVoice';
import { auth, db } from '../lib/firebase';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { resolveUnifiedDailyGoals } from '../lib/nutritionGoals';
import { useLanguage } from '../contexts/LanguageContext';

interface DailyNutritionalTipProps {
  profile?: UserProfile | null;
  onNavigate?: (tabId: string) => void;
  onOpenReminderModal?: () => void;
  className?: string;
}

interface MacroRecommendation {
  food: string;
  portion: string;
  gain: string;
}

interface NutritionalTipData {
  headline: string;
  content: string;
  macroFocus: 'protein' | 'carbs' | 'fat' | 'balanced';
  focusBadge: string;
  recommendations: MacroRecommendation[];
  targetProtein: number;
  targetCarbs: number;
  targetFat: number;
  targetCalories: number;
  source: 'firestore_cache' | 'firestore_live' | 'profile_derived';
}

export function DailyNutritionalTipCard({ profile, onNavigate, onOpenReminderModal, className = '' }: DailyNutritionalTipProps) {
  const { language } = useLanguage();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  const [tipData, setTipData] = useState<NutritionalTipData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [isFirestoreSynced, setIsFirestoreSynced] = useState<boolean>(false);

  // Compute today's date key: YYYY-MM-DD (separate cache key per language)
  const todayKey = useMemo(() => {
    const now = new Date();
    const baseKey = now.toISOString().split('T')[0];
    return isEn ? `${baseKey}_en` : baseKey;
  }, [isEn]);

  // Compute macro targets derived from single unified goals source
  const profileTargets = useMemo(() => {
    const unified = resolveUnifiedDailyGoals(profile);
    return {
      protein: unified.proteinG,
      carbs: unified.carbsG,
      fat: unified.fatG,
      calories: unified.kcal,
    };
  }, [profile]);

  // Generate personalized macronutrient recommendation based on Firestore profile data
  const generatePersonalizedMacroTip = useCallback((targetProfile: UserProfile | null): NutritionalTipData => {
    const goals = (targetProfile?.goals || '').toLowerCase();
    const isHypertrophy = targetProfile?.goalType === 'ganhar' || goals.includes('hipertrofia') || goals.includes('massa') || goals.includes('força') || goals.includes('muscle') || goals.includes('hypertrophy') || goals.includes('gain');
    const isWeightLoss = targetProfile?.goalType === 'perder' || goals.includes('perda') || goals.includes('emagrecer') || goals.includes('peso') || goals.includes('seca') || goals.includes('loss') || goals.includes('lean') || goals.includes('fat');
    const restrictions = targetProfile?.restrictions || [];
    const isVegetarian = restrictions.some(r => r.toLowerCase().includes('vegetar') || r.toLowerCase().includes('vegan'));
    const isLactoseFree = restrictions.some(r => r.toLowerCase().includes('lactose') || r.toLowerCase().includes('leite') || r.toLowerCase().includes('dairy'));

    const unified = resolveUnifiedDailyGoals(targetProfile);
    const proteinTarget = unified.proteinG;
    const carbsTarget = unified.carbsG;
    const fatTarget = unified.fatG;
    const caloriesTarget = unified.kcal;

    if (isHypertrophy) {
      const proteinFoods: MacroRecommendation[] = isVegetarian
        ? (isEn
            ? [
                { food: 'Marinated Grilled Tofu', portion: '150g', gain: '+20g Plant Protein' },
                { food: 'Steamed Edamame', portion: '1 cup', gain: '+17g Complete Protein' },
                { food: 'Pea / Rice Protein Isolate', portion: '1 scoop (30g)', gain: '+24g Clean Synthesis' },
              ]
            : [
                { food: 'Tofu Grelhado Marinado', portion: '150g', gain: '+20g Proteína Vegetal' },
                { food: 'Edamame Cozido ao Vapor', portion: '1 xícara', gain: '+17g Proteína Completa' },
                { food: 'Proteína de Ervilha / Arroz', portion: '1 scoop (30g)', gain: '+24g Síntese Limpa' },
              ])
        : isLactoseFree
        ? (isEn
            ? [
                { food: 'Shredded Chicken Breast', portion: '120g', gain: '+36g High-BV Protein' },
                { food: 'Scrambled Pasture Eggs', portion: '3 large eggs', gain: '+19g Protein + Choline' },
                { food: 'Tilapia / Salmon Fillet', portion: '140g', gain: '+32g Protein + Omega-3' },
              ]
            : [
                { food: 'Peito de Frango Desfiado', portion: '120g', gain: '+36g Proteína de Alto VB' },
                { food: 'Ovos Caipiras Mexidos', portion: '3 unidades', gain: '+19g Proteína + Colina' },
                { food: 'Filé de Tilápia / Salmão', portion: '140g', gain: '+32g Proteína + Ômega-3' },
              ])
        : (isEn
            ? [
                { food: 'Grilled Chicken Breast', portion: '120g', gain: '+36g High-BV Protein' },
                { food: 'Plain Greek Yogurt', portion: '170g', gain: '+17g Slow Protein' },
                { food: 'Hard-Boiled Pasture Eggs', portion: '2 large eggs', gain: '+13g Complete Protein' },
              ]
            : [
                { food: 'Peito de Frango Grelhado', portion: '120g', gain: '+36g Proteína de Alto VB' },
                { food: 'Iogurte Grego Natural', portion: '170g', gain: '+17g Proteína Lenta' },
                { food: 'Ovos Caipiras Cozidos', portion: '2 unidades', gain: '+13g Proteína Completa' },
              ]);

      return {
        headline: isEn
          ? 'Protein Optimization for Muscle Synthesis & Hypertrophy'
          : 'Otimização Proteica para Síntese Muscular & Hipertrofia',
        content: isEn
          ? `To boost hypertrophy and prevent muscle breakdown, split your ${proteinTarget}g of protein into 25g–35g servings across meals. Post-workout leucine-rich protein accelerates muscle fiber recovery by up to 40%.`
          : `Para impulsionar a hipertrofia e evitar o catabolismo, distribua seus ${proteinTarget}g de proteínas em frações de 25g a 35g a cada refeição. O consumo pós-treino com leucina eleva a recuperação das fibras em até 40%.`,
        macroFocus: 'protein',
        focusBadge: isEn ? 'Focus: High Protein 🥩' : 'Foco: Proteína Alta 🥩',
        recommendations: proteinFoods,
        targetProtein: proteinTarget,
        targetCarbs: carbsTarget,
        targetFat: fatTarget,
        targetCalories: caloriesTarget,
        source: 'firestore_live'
      };
    }

    if (isWeightLoss) {
      return {
        headline: isEn
          ? 'Strategic Carbs & Fat Oxidation'
          : 'Carboidratos Estratégicos & Oxidação de Gorduras',
        content: isEn
          ? `Keep your carbs around ${carbsTarget}g focusing on low-glycemic sources rich in soluble fiber. This preserves insulin sensitivity and sustains fullness without hunger spikes.`
          : `Mantenha seus carboidratos em ${carbsTarget}g focando em fontes de baixo índice glicêmico e ricas em fibras solúveis. Isso preserva a sensibilidade à insulina e garante saciedade contínua sem picos de fome.`,
        macroFocus: 'carbs',
        focusBadge: isEn ? 'Glycemic Control 🍞' : 'Controle Glicêmico 🍞',
        recommendations: isEn
          ? [
              { food: 'Rolled Oats with Cinnamon', portion: '40g', gain: '+22g Slow-Release Carbs' },
              { food: 'Roasted Sweet Potato', portion: '100g', gain: '+20g Fiber & Steady Energy' },
              { food: 'Broccoli & Leafy Greens', portion: '150g', gain: '+8g Prebiotic Fiber' },
            ]
          : [
              { food: 'Aveia em Flocos Finos com Canela', portion: '40g', gain: '+22g Carboidrato Lento' },
              { food: 'Batata-Doce Roxa Assada', portion: '100g', gain: '+20g Fibras & Energia' },
              { food: 'Brócolis & Vegetais Folhosos', portion: '150g', gain: '+8g Fibras Prebióticas' },
            ],
        targetProtein: proteinTarget,
        targetCarbs: carbsTarget,
        targetFat: fatTarget,
        targetCalories: caloriesTarget,
        source: 'firestore_live'
      };
    }

    // Default Balanced Health Focus
    return {
      headline: isEn
        ? 'Hormonal Balance with Essential Lipids & Omega-3'
        : 'Equilíbrio Hormonal com Lipídios Essenciais & Ômega-3',
      content: isEn
        ? `Your optimal daily nutrition balance calls for ${fatTarget}g of healthy fats and ${proteinTarget}g of protein. Monounsaturated lipids support absorption of fat-soluble vitamins (A, D, E, K) and help stabilize neurotransmitters.`
        : `Seu balanço nutricional ideal hoje pede ${fatTarget}g de gorduras boas e ${proteinTarget}g de proteínas. Lipídios monoinsaturados fortalecem a absorção de vitaminas lipossolúveis (A, D, E e K) e estabilizam neurotransmissores.`,
      macroFocus: 'fat',
      focusBadge: isEn ? 'Healthy Fats 🥑' : 'Gorduras Boas 🥑',
      recommendations: isEn
        ? [
            { food: 'Extra Virgin Olive Oil', portion: '1 tbsp (13ml)', gain: '+12g Healthy Fatty Acids' },
            { food: 'Ripe Hass Avocado', portion: '80g', gain: '+11g Monounsaturated Fat' },
            { food: 'Selected Brazil Nuts', portion: '3 nuts (15g)', gain: '+10g Selenium & Lipids' },
          ]
        : [
            { food: 'Azeite de Oliva Extra Virgem', portion: '1 colher de sopa (13ml)', gain: '+12g Ácidos Graxos Bons' },
            { food: 'Abacate Hass Maduro', portion: '80g', gain: '+11g Gordura Monoinsaturada' },
            { food: 'Castanhas-do-Pará Selecionadas', portion: '3 unidades (15g)', gain: '+10g Selênio & Lipídios' },
          ],
      targetProtein: proteinTarget,
      targetCarbs: carbsTarget,
      targetFat: fatTarget,
      targetCalories: caloriesTarget,
      source: 'firestore_live'
    };
  }, [isEn]);

  // Fetch or sync tip with Firestore
  const fetchTipFromFirestore = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    let loadedFromFirestore = false;

    try {
      const currentUser = auth.currentUser;
      const targetUid = currentUser?.uid || profile?.id;

      if (targetUid) {
        const userDocRef = doc(db, 'users', targetUid);
        const userDocSnap = await getDoc(userDocRef);

        let firestoreProfile: UserProfile | null = profile || null;
        if (userDocSnap.exists()) {
          const userData = userDocSnap.data() as UserProfile;
          firestoreProfile = { ...profile, ...userData };
          loadedFromFirestore = true;
          setIsFirestoreSynced(true);
        }

        // Check if today's tip is already cached in Firestore subcollection
        const tipDocRef = doc(db, 'users', targetUid, 'dailyTips', todayKey);
        const tipSnap = await getDoc(tipDocRef);

        if (!forceRefresh && tipSnap.exists()) {
          const cached = tipSnap.data() as NutritionalTipData;
          if (cached && cached.headline && cached.content) {
            setTipData({
              ...cached,
              source: 'firestore_cache'
            });
            setLoading(false);
            return;
          }
        }

        // Generate tailored macro tip from Firestore profile metrics
        const newTip = generatePersonalizedMacroTip(firestoreProfile);
        setTipData(newTip);

        // Persist generated daily tip in Firestore for today
        try {
          await setDoc(tipDocRef, {
            ...newTip,
            date: todayKey,
            createdAt: serverTimestamp(),
            updatedAt: new Date().toISOString()
          }, { merge: true });
        } catch (saveErr) {
          console.warn('[DailyNutritionalTipCard] Aviso ao salvar dica diária no Firestore:', saveErr);
        }
      } else {
        // Fallback using profile prop when anonymous or local
        const fallbackTip = generatePersonalizedMacroTip(profile || null);
        fallbackTip.source = 'profile_derived';
        setTipData(fallbackTip);
      }
    } catch (err) {
      console.warn('[DailyNutritionalTipCard] Erro ao consultar Firestore:', err);
      const fallbackTip = generatePersonalizedMacroTip(profile || null);
      fallbackTip.source = 'profile_derived';
      setTipData(fallbackTip);
    } finally {
      setLoading(false);
    }
  }, [profile, todayKey, generatePersonalizedMacroTip]);

  useEffect(() => {
    fetchTipFromFirestore();
  }, [fetchTipFromFirestore]);

  // Voice speech synthesis via Malu (Aoede)
  const handleMaluSpeakTip = () => {
    if (!tipData) return;
    playSfx('pop');
    vibrate(20);
    setIsSpeaking(true);

    const speechText = isEn
      ? `Hi! Here is your Daily Nutrition Tip, personalized for your profile. ${tipData.headline}. ${tipData.content} As a practical suggestion: ${tipData.recommendations.map(r => `${r.food}, ${r.portion}, providing ${r.gain}`).join('. ')}. Keep going strong toward your goals!`
      : `Olá! Aqui está sua Dica Nutricional do Dia, personalizada pelo seu perfil no Firestore. ${tipData.headline}. ${tipData.content} Como sugestão prática: ${tipData.recommendations.map(r => `${r.food}, ${r.portion}, fornecendo ${r.gain}`).join('. ')}. Continue firme nas suas metas!`;

    speak(speechText, {
      voice: MALU_VOICE_ID,
      lang: isEn ? 'en-US' : 'pt-BR'
    });

    setTimeout(() => {
      setIsSpeaking(false);
    }, 7000);
  };

  const handleRefresh = () => {
    playSfx('crystal');
    vibrate([20, 40]);
    fetchTipFromFirestore(true);
  };

  const currentMacroIcon = useMemo(() => {
    if (tipData?.macroFocus === 'protein') return <Zap className="w-5 h-5 text-emerald-400" />;
    if (tipData?.macroFocus === 'carbs') return <Apple className="w-5 h-5 text-amber-400" />;
    return <Droplet className="w-5 h-5 text-pink-400" />;
  }, [tipData?.macroFocus]);

  return (
    <div className={`card-premium p-6 sm:p-7 rounded-[32px] w-full border border-amber-500/25 dark:border-amber-500/20 bg-gradient-to-br from-amber-950/30 via-slate-900 to-slate-900/95 shadow-xl relative overflow-hidden ${className}`}>
      {/* Background Subtle Accent Glow */}
      <div className="absolute top-0 right-0 w-72 h-72 bg-amber-500/10 rounded-full blur-3xl pointer-events-none -mr-16 -mt-16" />

      {/* Header Bar */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-lg shadow-amber-600/25 shrink-0">
            <Lightbulb className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg sm:text-xl font-black font-display tracking-tight text-white flex items-center gap-2">
                {isEn ? 'Daily Nutrition Tip' : 'Dica Nutricional do Dia'}
              </h3>
              {tipData?.focusBadge && (
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold uppercase tracking-wider">
                  {tipData.focusBadge}
                </span>
              )}
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 flex items-center gap-1 font-mono">
                <Database className="w-3 h-3 text-sky-400" />
                Firestore
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {isEn
                ? 'Personalized macronutrient suggestions calibrated to your profile and goals.'
                : 'Sugestões personalizadas de macronutrientes calibradas pelo seu perfil e metas.'}
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap justify-end">
          {onOpenReminderModal && (
            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                vibrate(12);
                onOpenReminderModal();
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95 border ${
                profile?.nutritionalTipSchedule?.enabled
                  ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
              title={isEn ? 'Schedule daily Nutrition Tip reminder' : 'Agendar lembrete diário da Dica Nutricional'}
            >
              <Bell className={`w-3.5 h-3.5 ${profile?.nutritionalTipSchedule?.enabled ? 'text-amber-400' : 'text-slate-400'}`} />
              <span>
                {profile?.nutritionalTipSchedule?.enabled && profile?.nutritionalTipSchedule?.time
                  ? `${isEn ? 'Reminder' : 'Lembrete'} ${profile.nutritionalTipSchedule.time}`
                  : (isEn ? 'Schedule Reminder' : 'Agendar Lembrete')}
              </span>
            </button>
          )}

          {/* Malu Voice ID Button */}
          <button
            type="button"
            data-malu-voice-id={MALU_VOICE_ID}
            onClick={handleMaluSpeakTip}
            disabled={loading}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95 border ${
              isSpeaking
                ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-amber-500/30'
                : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700'
            }`}
            title={isEn ? "Listen to today's Nutrition Tip with Malu (Aoede)" : 'Ouvir Dica Nutricional do Dia com a voz da Malu (Aoede)'}
          >
            <Volume2 className={`w-3.5 h-3.5 ${isSpeaking ? 'animate-bounce text-slate-950' : 'text-amber-400'}`} />
            <span>{isEn ? 'Hear Malu' : 'Ouvir Malu'}</span>
          </button>

          {/* Refresh Tip from Firestore */}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
            title={isEn ? 'Refresh nutritional tip from Firestore' : 'Atualizar dica nutricional com dados do Firestore'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Body Content */}
      <div className="relative z-10 pt-5 space-y-4">
        {loading ? (
          <div className="py-6 flex flex-col items-center justify-center gap-2 text-slate-400">
            <RefreshCw className="w-6 h-6 animate-spin text-amber-400" />
            <span className="text-xs font-medium">
              {isEn ? 'Loading personalized suggestions...' : 'Carregando sugestões personalizadas do Firestore...'}
            </span>
          </div>
        ) : (
          <>
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                {currentMacroIcon}
                <h4 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  {tipData?.headline}
                </h4>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {tipData?.content}
              </p>
            </div>

            {/* Macro Targets Reference Pills */}
            <div className="flex items-center gap-2 flex-wrap pt-1 text-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                {isEn ? 'Your Daily Targets:' : 'Suas Metas Diárias:'}
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono font-bold">
                🥩 {isEn ? 'Protein' : 'Proteína'}: {tipData?.targetProtein}g
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono font-bold">
                🍞 {isEn ? 'Carbs' : 'Carbos'}: {tipData?.targetCarbs}g
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-300 border border-rose-500/30 font-mono font-bold">
                🥑 {isEn ? 'Fat' : 'Gorduras'}: {tipData?.targetFat}g
              </span>
            </div>

            {/* Tailored Food Recommendations Grid */}
            {tipData?.recommendations && tipData.recommendations.length > 0 && (
              <div className="pt-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-2.5">
                  {isEn ? 'Suggested Foods to Hit This Goal:' : 'Alimentos Sugeridos para Alcançar Essa Meta:'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {tipData.recommendations.map((rec, idx) => (
                    <div 
                      key={idx}
                      className="p-3 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-sm flex flex-col justify-between gap-1 hover:border-slate-700 transition"
                    >
                      <div>
                        <span className="font-bold text-white text-xs block">{rec.food}</span>
                        <span className="text-[10px] text-slate-400">{rec.portion}</span>
                      </div>
                      <span className="text-[11px] font-black text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/20 self-start mt-1">
                        {rec.gain}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Footer Navigation Action */}
            <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {isEn ? 'Calibrated for' : 'Calibrado para'} {profile?.goals || (isEn ? 'Your Goal' : 'Seu Objetivo')}
                </span>
              </div>

              {onNavigate && (
                <button
                  type="button"
                  data-malu-voice-id={MALU_VOICE_ID}
                  onClick={() => {
                    playSfx('tap');
                    vibrate(15);
                    onNavigate('generator');
                  }}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-amber-600/20 active:scale-95 transition cursor-pointer"
                  title={isEn ? 'Generate recipes based on these macro targets' : 'Gerar receitas com base nos macronutrientes da dica'}
                >
                  <span>{isEn ? 'View Recipes with These Macros' : 'Ver Receitas com esses Macros'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default DailyNutritionalTipCard;
