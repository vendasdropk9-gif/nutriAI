import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  CreditCard,
  Droplets,
  ExternalLink,
  Flame,
  Info,
  Mail,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Volume2,
  X,
  Zap,
  Crown,
  Layers,
  Gift,
  Clock,
} from 'lucide-react';
import { speak } from '../lib/speech';
import { PWAInstallButton } from './PWAInstallButton';
import { UserProfile } from '../types';
import {
  getGoalDisplayLabel,
  GoalTypeKey,
  isOnboardingCompleted,
  resolveUnifiedDailyGoals,
} from '../lib/nutritionGoals';
import {
  type EffectiveEntitlement,
  formatEntitlementDateBr,
  getKiwifyCheckoutUrl,
  PLAN_AI_LIMITS,
} from '../lib/entitlements';
import { useLanguage } from '../contexts/LanguageContext';

interface PricingProps {
  profile?: UserProfile | null;
  effectiveEntitlement?: EffectiveEntitlement;
  onRefreshEntitlement?: () => Promise<void> | void;
  onUpgradeSuccess?: (planId: string, cycle: 'monthly' | 'annual') => void;
  onPremiumStatusChange?: (isPremium: boolean) => void;
}

type PlanId = 'essencial' | 'pro' | 'elite';
type BillingCycle = 'monthly' | 'annual';

export interface PlanSpec {
  id: PlanId;
  name: string;
  nameEn: string;
  shortName: string;
  shortNameEn: string;
  subtitle: string;
  subtitleEn: string;
  monthlyPrice: number;
  annualPrice: number;
  monthlyPriceLabel: string;
  monthlyPriceLabelEn: string;
  annualPriceLabel: string;
  annualMonthlyEquivalent: string;
  annualMonthlyEquivalentEn: string;
  recommendedBadge?: string;
  recommendedBadgeEn?: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: 'slate' | 'emerald' | 'gold';
  summary: string;
  summaryEn: string;
  features: { label: string; labelEn: string; included: boolean }[];
  aiLimits: { label: string; labelEn: string; value: string; valueEn: string; included: boolean }[];
  voiceSummary: string;
  voiceSummaryEn: string;
}

const FIRST_MONTH_PRICE_PT = 'R$ 5,90';
const FIRST_MONTH_PRICE_EN = 'R$ 5.90';

export const PLANS: PlanSpec[] = [
  {
    id: 'essencial',
    name: 'NutriAI Essencial',
    nameEn: 'NutriAI Essential',
    shortName: 'Essencial',
    shortNameEn: 'Essential',
    subtitle: 'Organização diária de alimentação, treino e registros básicos.',
    subtitleEn: 'Daily organization for meals, workouts, and basic tracking.',
    monthlyPrice: 19.9,
    annualPrice: 199,
    monthlyPriceLabel: '19,90',
    monthlyPriceLabelEn: '19.90',
    annualPriceLabel: '199',
    annualMonthlyEquivalent: '16,58',
    annualMonthlyEquivalentEn: '16.58',
    icon: Layers,
    accent: 'slate',
    summary: 'Plano alimentar + treino + registro de peso e água.',
    summaryEn: 'Meal plan + workout + weight & water tracking.',
    features: [
      { label: 'Plano alimentar estruturado conforme sua meta', labelEn: 'Structured meal plan tailored to your goal', included: true },
      { label: 'Plano de treino integrado', labelEn: 'Integrated workout plan', included: true },
      { label: 'Registro diário de peso e água', labelEn: 'Daily weight & water tracking', included: true },
      { label: 'Ajustes do plano com IA (até 4 por mês)', labelEn: 'AI plan adjustments (up to 4/month)', included: true },
      { label: 'Chef Nuci IA', labelEn: 'Chef Nuci AI', included: false },
      { label: 'Analisador de prato por foto', labelEn: 'Photo Plate Analyzer', included: false },
    ],
    aiLimits: [
      { label: 'Ajustes do plano com IA', labelEn: 'AI plan adjustments', value: 'até 4 por mês', valueEn: 'up to 4/month', included: true },
      { label: 'Chef Nuci IA', labelEn: 'Chef Nuci AI', value: 'Não incluso', valueEn: 'Not included', included: false },
      { label: 'Analisador de prato', labelEn: 'Plate Analyzer', value: 'Não incluso', valueEn: 'Not included', included: false },
    ],
    voiceSummary:
      'Plano Essencial: plano alimentar, treino, registro de peso e água, e até 4 ajustes do plano com inteligência artificial por mês. Não inclui Chef Nuci IA nem analisador de prato.',
    voiceSummaryEn:
      'Essential plan: structured meal plan, workouts, daily weight and water tracking, and up to 4 AI plan adjustments per month. Does not include Chef Nuci AI or the Plate Analyzer.',
  },
  {
    id: 'pro',
    name: 'NutriAI Pro',
    nameEn: 'NutriAI Pro',
    shortName: 'Pro',
    shortNameEn: 'Pro',
    subtitle: 'Tudo do Essencial com acompanhamento por IA e ajustes semanais.',
    subtitleEn: 'Everything in Essential with AI coaching and weekly adjustments.',
    monthlyPrice: 34.9,
    annualPrice: 349,
    monthlyPriceLabel: '34,90',
    monthlyPriceLabelEn: '34.90',
    annualPriceLabel: '349',
    annualMonthlyEquivalent: '29,08',
    annualMonthlyEquivalentEn: '29.08',
    recommendedBadge: 'RECOMENDADO PARA O SEU OBJETIVO',
    recommendedBadgeEn: 'RECOMMENDED FOR YOUR GOAL',
    icon: Zap,
    accent: 'emerald',
    summary: 'Tudo do Essencial + Chef Nuci IA, analisador de prato, ajustes semanais e desafios.',
    summaryEn: 'Everything in Essential + Chef Nuci AI, Plate Analyzer, weekly adjustments, and challenges.',
    features: [
      { label: 'Tudo do plano Essencial', labelEn: 'Everything in Essential', included: true },
      { label: 'Chef Nuci IA (até 100 mensagens/mês)', labelEn: 'Chef Nuci AI (up to 100 messages/month)', included: true },
      { label: 'Analisador de prato por foto (até 60 fotos/mês)', labelEn: 'Photo Plate Analyzer (up to 60 photos/month)', included: true },
      { label: 'Ajustes semanais do plano', labelEn: 'Weekly plan adjustments', included: true },
      { label: 'Desafios e metas de hábitos', labelEn: 'Habit challenges & goals', included: true },
    ],
    aiLimits: [
      { label: 'Chef Nuci IA', labelEn: 'Chef Nuci AI', value: 'até 100 mensagens/mês', valueEn: 'up to 100 messages/month', included: true },
      { label: 'Analisador de prato', labelEn: 'Plate Analyzer', value: 'até 60 fotos/mês', valueEn: 'up to 60 photos/month', included: true },
    ],
    voiceSummary:
      'Plano Pro, recomendado para o seu objetivo: inclui tudo do Essencial, Chef Nuci IA com até 100 mensagens por mês, analisador de prato com até 60 fotos por mês, ajustes semanais e desafios.',
    voiceSummaryEn:
      'Pro plan, recommended for your goal: includes everything in Essential, Chef Nuci AI with up to 100 messages per month, Plate Analyzer with up to 60 photos per month, weekly adjustments, and challenges.',
  },
  {
    id: 'elite',
    name: 'NutriAI Elite',
    nameEn: 'NutriAI Elite',
    shortName: 'Elite',
    shortNameEn: 'Elite',
    subtitle: 'Limites ampliados de IA, relatórios de evolução e suporte prioritário.',
    subtitleEn: 'Higher AI limits, progress reports, and priority support.',
    monthlyPrice: 54.9,
    annualPrice: 549,
    monthlyPriceLabel: '54,90',
    monthlyPriceLabelEn: '54.90',
    annualPriceLabel: '549',
    annualMonthlyEquivalent: '45,75',
    annualMonthlyEquivalentEn: '45.75',
    icon: Crown,
    accent: 'gold',
    summary: 'Tudo do Pro + limites maiores de IA, relatórios de evolução e suporte prioritário.',
    summaryEn: 'Everything in Pro + higher AI limits, progress reports, and priority support.',
    features: [
      { label: 'Tudo do plano Pro', labelEn: 'Everything in Pro', included: true },
      { label: 'Chef Nuci IA (até 300 mensagens/mês)', labelEn: 'Chef Nuci AI (up to 300 messages/month)', included: true },
      { label: 'Analisador de prato por foto (até 200 fotos/mês)', labelEn: 'Photo Plate Analyzer (up to 200 photos/month)', included: true },
      { label: 'Relatórios de evolução', labelEn: 'Progress reports', included: true },
      { label: 'Suporte prioritário', labelEn: 'Priority support', included: true },
    ],
    aiLimits: [
      { label: 'Chef Nuci IA', labelEn: 'Chef Nuci AI', value: 'até 300 mensagens/mês', valueEn: 'up to 300 messages/month', included: true },
      { label: 'Analisador de prato', labelEn: 'Plate Analyzer', value: 'até 200 fotos/mês', valueEn: 'up to 200 photos/month', included: true },
    ],
    voiceSummary:
      'Plano Elite: inclui tudo do Pro com até 300 mensagens por mês na Chef Nuci IA, até 200 fotos por mês no analisador de prato, relatórios de evolução e suporte prioritário.',
    voiceSummaryEn:
      'Elite plan: includes everything in Pro with up to 300 messages per month on Chef Nuci AI, up to 200 photos per month on the Plate Analyzer, progress reports, and priority support.',
  },
];

function resolvePlanId(level: unknown): PlanId | null {
  const normalized = String(level ?? '').trim().toLowerCase().replace(/^nutriai\s+/, '');
  const matchingPlan = PLANS.find((plan) =>
    [plan.id, plan.shortName, plan.name]
      .some((label) => label.trim().toLowerCase().replace(/^nutriai\s+/, '') === normalized)
  );
  return matchingPlan?.id ?? null;
}

function getGoalRecommendationText(goalType: GoalTypeKey, isEn: boolean): string {
  if (isEn) {
    if (goalType === 'ganhar') {
      return 'Combines meal planning, workouts, Chef Nuci AI, and weekly adjustments to organize your daily intake.';
    }
    if (goalType === 'manter') {
      return 'Brings together meal plans, daily logging, Plate Analyzer, and weekly adjustments to support consistent habits.';
    }
    return 'Integrates meal planning, daily logging, Chef Nuci AI, and Plate Analyzer to help you stay on track every day.';
  }
  if (goalType === 'ganhar') {
    return 'Combina plano alimentar, treino, Chef Nuci IA e ajustes semanais para organizar sua ingestão diária.';
  }
  if (goalType === 'manter') {
    return 'Reúne cardápio, registro diário, analisador de prato e ajustes semanais para apoiar a consistência da rotina.';
  }
  return 'Integra plano alimentar, registro diário, Chef Nuci IA e analisador de prato para acompanhar suas refeições no dia a dia.';
}

function getGoalLabelLocalized(goalType: GoalTypeKey, isEn: boolean): string {
  if (!isEn) return getGoalDisplayLabel(goalType);
  if (goalType === 'ganhar') return 'Muscle Gain';
  if (goalType === 'manter') return 'Maintenance';
  return 'Weight Loss';
}

function getPlanCyclePriceText(plan: PlanSpec, cycle: BillingCycle, isEn: boolean): string {
  if (isEn) {
    return cycle === 'annual'
      ? `R$ ${plan.annualPriceLabel}/year`
      : `R$ ${plan.monthlyPriceLabelEn}/month`;
  }
  return cycle === 'annual'
    ? `R$ ${plan.annualPriceLabel}/ano`
    : `R$ ${plan.monthlyPriceLabel}/mês`;
}

function formatWaterLabel(waterMl: number, isEn: boolean): string {
  const liters = isEn
    ? (waterMl / 1000).toFixed(2)
    : (waterMl / 1000).toFixed(2).replace('.', ',');
  return isEn ? `${liters} L/day` : `${liters} L/dia`;
}

function getPlanLevelLabel(level: string, isEn: boolean): string {
  if (!isEn) return PLAN_AI_LIMITS[level as keyof typeof PLAN_AI_LIMITS]?.label || 'Gratuito';
  if (level === 'essencial') return 'Essential';
  if (level === 'pro') return 'Pro';
  if (level === 'elite') return 'Elite';
  return 'Free';
}

function formatEntitlementDateLocalized(iso: string | null | undefined, isEn: boolean): string | null {
  if (!iso) return null;
  if (!isEn) return formatEntitlementDateBr(iso);
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function Pricing({ profile, effectiveEntitlement, onRefreshEntitlement }: PricingProps) {
  const { language } = useLanguage();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  const firstMonthLabel = isEn ? FIRST_MONTH_PRICE_EN : FIRST_MONTH_PRICE_PT;
  const numberLocale = isEn ? 'en-US' : 'pt-BR';
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('annual');
  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>('pro');
  const [expandedPlanId, setExpandedPlanId] = useState<PlanId>('pro');
  const [view, setView] = useState<'plans' | 'checkout'>('plans');
  const [isRefreshingEntitlement, setIsRefreshingEntitlement] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  const goals = useMemo(() => resolveUnifiedDailyGoals(profile), [profile]);
  const goalLabel = getGoalLabelLocalized(goals.goalType, isEn);
  const hasCompletedOnboarding = useMemo(() => isOnboardingCompleted(profile), [profile]);

  const selectedPlan = useMemo(
    () => PLANS.find((p) => p.id === selectedPlanId) || PLANS[1],
    [selectedPlanId]
  );

  const recommendedPlan = PLANS[1]; // NutriAI Pro
  const activePlanLevel = effectiveEntitlement?.planLevel ?? profile?.planLevel ?? 'free';
  const activePlanId = resolvePlanId(activePlanLevel);
  const activeStatus = effectiveEntitlement?.status ?? profile?.entitlementStatus ?? 'none';
  const activeAccessUntil = effectiveEntitlement?.accessUntil ?? profile?.accessUntil ?? null;
  const isRealActiveSubscriber =
    effectiveEntitlement?.isPaidActive === true ||
    (activePlanLevel !== 'free' &&
      (activeStatus === 'active' || activeStatus === 'late' || activeStatus === 'canceled') &&
      Boolean(activeAccessUntil) &&
      Date.parse(activeAccessUntil as string) > Date.now());
  const activeAccessUntilLabel = formatEntitlementDateLocalized(activeAccessUntil, isEn);
  const activePlanLabel = getPlanLevelLabel(activePlanId ?? activePlanLevel, isEn);

  useEffect(() => {
    if (!isRealActiveSubscriber || !activePlanId) return;
    setSelectedPlanId(activePlanId);
    setExpandedPlanId(activePlanId);
  }, [activePlanId, isRealActiveSubscriber]);

  const scrollToTop = () => {
    try {
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSelectPlan = (planId: PlanId) => {
    setSelectedPlanId(planId);
    setExpandedPlanId(planId);
  };

  const handleOpenCheckout = (planId: PlanId, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedPlanId(planId);
    setExpandedPlanId(planId);
    setView('checkout');
    scrollToTop();
  };

  const handleBackToPlans = () => {
    setView('plans');
    scrollToTop();
  };

  const handleRefreshStatus = async () => {
    if (!onRefreshEntitlement || isRefreshingEntitlement) return;
    setIsRefreshingEntitlement(true);
    try {
      await onRefreshEntitlement();
    } finally {
      setIsRefreshingEntitlement(false);
    }
  };

  const handleSpeak = async (text: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isPlaying) return;
    setIsPlaying(true);
    try {
      await speak(text, { voice: 'Aoede', onEnded: () => setIsPlaying(false) });
    } catch {
      setIsPlaying(false);
    }
  };

  const cycleLabel = isEn
    ? (billingCycle === 'annual' ? 'Annual' : 'Monthly')
    : (billingCycle === 'annual' ? 'Anual' : 'Mensal');
  const selectedPriceText = getPlanCyclePriceText(selectedPlan, billingCycle, isEn);
  const selectedCheckoutUrl = getKiwifyCheckoutUrl(selectedPlanId, billingCycle);
  const checkoutSummaryText = isEn
    ? billingCycle === 'annual'
      ? `${selectedPriceText}, billed annually in Brazilian reais (BRL) with auto-renewal. Cancel anytime.`
      : `${firstMonthLabel} for the first month, then ${selectedPriceText}, billed in Brazilian reais (BRL). Cancel anytime.`
    : billingCycle === 'annual'
    ? `${selectedPriceText}, renovação automática. Cancele quando quiser.`
    : `${firstMonthLabel} no primeiro mês, depois ${selectedPriceText}. Cancele quando quiser.`;

  if (view === 'checkout') {
    return (
      <div
        ref={topRef}
        data-testid="internal-checkout-screen"
        className="max-w-3xl mx-auto px-4 pt-6 pb-36 space-y-6 animate-in fade-in duration-300"
      >
        {/* Top Navigation */}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            data-testid="checkout-back-button"
            onClick={handleBackToPlans}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#151B23] hover:bg-[#1C2430] border border-[#232C39] text-slate-200 text-xs font-bold transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isEn ? 'Back to plans' : 'Voltar aos planos'}</span>
          </button>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#16C784]/10 border border-[#16C784]/30 text-[#16C784] text-[11px] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{isEn ? 'Secure checkout via Kiwify' : 'Pagamento seguro Kiwify'}</span>
          </span>
        </div>

        {/* Main Checkout Card */}
        <div className="rounded-[28px] bg-[#151B23] border border-[#232C39] shadow-2xl overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-[#232C39] bg-gradient-to-br from-[#151B23] via-[#1A222C] to-[#0B0F14] space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div
                  className={`p-3 rounded-2xl border ${
                    selectedPlan.accent === 'gold'
                      ? 'bg-[#D8B14A]/15 border-[#D8B14A]/35 text-[#D8B14A]'
                      : selectedPlan.accent === 'emerald'
                      ? 'bg-[#16C784]/15 border-[#16C784]/35 text-[#16C784]'
                      : 'bg-slate-700/30 border-slate-600/40 text-slate-200'
                  }`}
                >
                  <selectedPlan.icon className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#B5BDC9]">
                    {isEn ? 'Subscription summary' : 'Resumo da assinatura'}
                  </p>
                  <h1 className="text-2xl font-display font-bold text-white">
                    {isEn ? selectedPlan.nameEn : selectedPlan.name}
                  </h1>
                </div>
              </div>

              <span className="px-3 py-1 rounded-full bg-[#0B0F14] border border-[#232C39] text-xs font-bold text-slate-200 shrink-0">
                {isEn ? `${cycleLabel} cycle` : `Ciclo ${cycleLabel}`}
                {billingCycle === 'annual' ? (isEn ? ' • 2 months free' : ' • 2 meses grátis') : ''}
              </span>
            </div>

            {/* Dynamic Entry & Renewal Summary */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#0B0F14] border border-[#16C784]/30 space-y-2">
              <p
                data-testid="checkout-dynamic-summary"
                translate="no"
                className="text-base sm:text-lg font-bold text-white leading-snug"
              >
                {checkoutSummaryText}
              </p>
              <p className="text-xs text-[#B5BDC9]">
                {billingCycle === 'annual' ? (
                  isEn ? (
                    <>
                      Charged today: <strong translate="no" className="text-[#16C784]">R$ {selectedPlan.annualPriceLabel}</strong> • Annual renewal of <strong translate="no" className="text-white">R$ {selectedPlan.annualPriceLabel}</strong> ({selectedPlan.shortNameEn}, annual, billed in BRL).
                    </>
                  ) : (
                    <>
                      Cobrança de hoje: <strong translate="no" className="text-[#16C784]">R$ {selectedPlan.annualPriceLabel}</strong> • Renovação anual de <strong translate="no" className="text-white">R$ {selectedPlan.annualPriceLabel}</strong> ({selectedPlan.shortName}, anual).
                    </>
                  )
                ) : isEn ? (
                  <>
                    Charged today: <strong translate="no" className="text-[#16C784]">{firstMonthLabel}</strong> • Then: <strong translate="no" className="text-white">{selectedPriceText}</strong> ({selectedPlan.shortNameEn}, monthly, billed in BRL).
                  </>
                ) : (
                  <>
                    Cobrança de hoje: <strong translate="no" className="text-[#16C784]">{firstMonthLabel}</strong> • Depois: <strong translate="no" className="text-white">{selectedPriceText}</strong> ({selectedPlan.shortName}, mensal).
                  </>
                )}
              </p>
            </div>

            {/* Plan AI limits recap */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {selectedPlan.aiLimits.map((limit) => (
                <div
                  key={limit.label}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#0B0F14]/80 border border-[#232C39] text-xs"
                >
                  <span className="text-[#B5BDC9]">{isEn ? limit.labelEn : limit.label}</span>
                  <span
                    className={`font-bold ${
                      limit.included ? 'text-[#16C784]' : 'text-slate-400'
                    }`}
                  >
                    {isEn ? limit.valueEn : limit.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            {/* Accepted Payment Methods */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                  {isEn ? 'Accepted methods on Kiwify' : 'Formas aceitas na Kiwify'}
                </h2>
                <span className="text-[11px] text-[#B5BDC9]">
                  {isEn ? 'Choose on Kiwify checkout page' : 'Escolha na página da Kiwify'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  data-testid="payment-info-pix"
                  className="p-4 rounded-2xl border bg-[#0B0F14] border-[#232C39] flex items-center gap-3.5"
                >
                  <div className="p-2.5 rounded-xl bg-[#16C784]/15 text-[#16C784]">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-white">
                      {isEn ? 'Auto Pix (Brazil)' : 'Pix Automático'}
                    </div>
                    <div className="text-[11px] text-[#B5BDC9]">
                      {isEn ? 'Available directly on Kiwify checkout' : 'Disponível diretamente no checkout da Kiwify'}
                    </div>
                  </div>
                </div>

                <div
                  data-testid="payment-info-card"
                  className="p-4 rounded-2xl border bg-[#0B0F14] border-[#232C39] flex items-center gap-3.5"
                >
                  <div className="p-2.5 rounded-xl bg-[#16C784]/15 text-[#16C784]">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-white">
                      {isEn ? 'Card' : 'Cartão'}
                    </div>
                    <div className="text-[11px] text-[#B5BDC9]">
                      {isEn ? 'Recurring credit card processed by Kiwify' : 'Crédito recorrente processado pela Kiwify'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Required buyer email matching instruction */}
            <div
              data-testid="checkout-email-instruction"
              className="p-4 rounded-2xl bg-[#16C784]/10 border border-[#16C784]/35 flex items-start gap-3"
            >
              <Mail className="w-5 h-5 text-[#16C784] shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs leading-relaxed text-emerald-50">
                <p className="font-bold text-white">
                  {isEn
                    ? 'Use the same email address as your NutriAI account at checkout to unlock your plan automatically.'
                    : 'Use o mesmo e-mail da sua conta do NutriAI na compra para liberar o plano automaticamente.'}
                </p>
                {profile?.email && (
                  <p className="text-emerald-100/85">
                    {isEn ? 'Current account email: ' : 'E-mail da conta atual: '}
                    <strong className="text-white">{profile.email}</strong>
                  </p>
                )}
              </div>
            </div>

            {/* Primary CTA: Opens exact Kiwify checkout link in a new tab */}
            <div className="space-y-3">
              <a
                href={selectedCheckoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="kiwify-checkout-link"
                className="w-full py-4 px-6 rounded-full bg-gradient-to-r from-[#16C784] to-[#10B981] text-slate-950 font-display font-extrabold text-sm tracking-wide shadow-[0_8px_28px_rgba(22,199,132,0.28)] hover:opacity-95 transition-opacity flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{isEn ? 'Go to secure checkout on Kiwify' : 'Ir para o pagamento seguro na Kiwify'}</span>
                <ExternalLink className="w-4 h-4" />
              </a>

              <button
                type="button"
                onClick={handleBackToPlans}
                className="w-full py-3 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-bold transition-colors cursor-pointer"
              >
                {isEn ? 'Go back and change plan or billing cycle' : 'Voltar e alterar plano ou ciclo'}
              </button>

              {onRefreshEntitlement && (
                <button
                  type="button"
                  data-testid="refresh-entitlement-btn"
                  onClick={handleRefreshStatus}
                  disabled={isRefreshingEntitlement}
                  className="w-full py-2.5 rounded-full bg-transparent hover:bg-white/5 border border-[#232C39] text-[#B5BDC9] hover:text-white text-[11px] font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingEntitlement ? 'animate-spin' : ''}`} />
                  <span>
                    {isEn ? 'Already paid? Refresh plan status' : 'Já concluí o pagamento? Atualizar status do plano'}
                  </span>
                </button>
              )}
            </div>

            {/* Renewal, Cancellation & Refund Terms */}
            <div className="p-4 rounded-2xl bg-[#0B0F14] border border-[#232C39] text-[11px] sm:text-xs text-[#B5BDC9] space-y-1.5 leading-relaxed">
              <p>
                {billingCycle === 'annual' ? (
                  isEn ? (
                    <>
                      • Full amount of <strong translate="no" className="text-white">{selectedPriceText}</strong> billed annually in Brazilian reais (BRL) with automatic renewal ({selectedPlan.shortNameEn}, annual cycle), no introductory discount.
                    </>
                  ) : (
                    <>
                      • Valor cheio de <strong translate="no" className="text-white">{selectedPriceText}</strong> com renovação automática anual ({selectedPlan.shortName}, ciclo anual), sem desconto de entrada.
                    </>
                  )
                ) : isEn ? (
                  <>
                    • First month for <strong translate="no" className="text-white">{firstMonthLabel}</strong>, then automatically billed <strong translate="no" className="text-white">{selectedPriceText}</strong> in Brazilian reais (BRL) ({selectedPlan.shortNameEn}, monthly cycle).
                  </>
                ) : (
                  <>
                    • Primeiro mês por <strong translate="no" className="text-white">{firstMonthLabel}</strong>, depois cobra automaticamente <strong translate="no" className="text-white">{selectedPriceText}</strong> ({selectedPlan.shortName}, ciclo mensal).
                  </>
                )}
              </p>
              <p>
                {isEn ? (
                  <>
                    • Cancel anytime via the <strong className="text-white">manage subscription link</strong> or under <strong className="text-white">Profile &gt; Subscription</strong>.
                  </>
                ) : (
                  <>
                    • Cancele quando quiser pelo <strong className="text-white">link de gerenciar assinatura</strong> e pelo caminho <strong className="text-white">Perfil &gt; Assinatura</strong>.
                  </>
                )}
              </p>
              <p>
                {isEn
                  ? '• Access continues until the end of the current paid cycle.'
                  : '• Acesso mantido até o fim do ciclo já pago.'}
              </p>
              <p>
                {isEn
                  ? '• 7-day refund guarantee from the first charge.'
                  : '• Garantia de reembolso em até 7 dias da primeira cobrança.'}
              </p>
              <p className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
                <a href="/termos.html" target="_blank" rel="noopener noreferrer" className="underline text-[#16C784] font-bold">
                  {isEn ? 'Terms of Use' : 'Termos de Uso'}
                </a>
                <a href="/privacidade.html" target="_blank" rel="noopener noreferrer" className="underline text-[#16C784] font-bold">
                  {isEn ? 'Privacy' : 'Privacidade'}
                </a>
                <a href="/reembolso.html" target="_blank" rel="noopener noreferrer" className="underline text-[#16C784] font-bold">
                  {isEn ? 'Refund & Cancellation' : 'Reembolso e Cancelamento'}
                </a>
                <a href="/suporte.html" target="_blank" rel="noopener noreferrer" className="underline text-[#16C784] font-bold">
                  {isEn ? 'Support' : 'Suporte'}
                </a>
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={topRef}
      data-testid="pricing-screen"
      className="max-w-6xl mx-auto px-4 pt-6 pb-36 space-y-8 animate-in fade-in duration-500">
    
      {/* Verified active subscription status from Firestore entitlement */}
      {isRealActiveSubscriber && (
        <div
          data-testid="pricing-active-status"
          className="p-4 rounded-2xl bg-emerald-950/35 border border-[#16C784]/40 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-100"
        >
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-[#16C784] shrink-0" />
            <span>
              {isEn ? (
                <>
                  <strong>NutriAI {activePlanLabel}</strong> plan{' '}
                  {activeStatus === 'canceled'
                    ? 'canceled'
                    : activeStatus === 'late'
                    ? 'past due'
                    : 'active'}
                  {activeAccessUntilLabel ? ` (access until ${activeAccessUntilLabel}).` : '.'}{' '}
                  You can manage or cancel under <strong>Profile &gt; Subscription</strong>.
                </>
              ) : (
                <>
                  Plano <strong>NutriAI {activePlanLabel}</strong>{' '}
                  {activeStatus === 'canceled'
                    ? 'cancelado'
                    : activeStatus === 'late'
                    ? 'com pagamento em atraso'
                    : 'ativo'}
                  {activeAccessUntilLabel ? ` (acesso até ${activeAccessUntilLabel}).` : '.'}{' '}
                  Você pode gerenciar ou cancelar em <strong>Perfil &gt; Assinatura</strong>.
                </>
              )}
            </span>
          </div>
          {onRefreshEntitlement && (
            <button
              type="button"
              onClick={handleRefreshStatus}
              disabled={isRefreshingEntitlement}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-[11px] font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isRefreshingEntitlement ? 'animate-spin' : ''}`} />
              <span>{isEn ? 'Refresh' : 'Atualizar'}</span>
            </button>
          )}
        </div>
      )}

      {/* 1. DIAGNOSIS RESULT */}
      <section
        data-testid="diagnosis-result-card"
        className="relative rounded-[28px] p-6 sm:p-8 bg-gradient-to-br from-[#151B23] via-[#1A222C] to-[#0B0F14] border border-[#232C39] overflow-hidden shadow-2xl space-y-6"
      >
        <div className="absolute -top-24 -right-24 w-72 h-72 bg-[#16C784]/10 rounded-full blur-[100px] pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-72 h-72 bg-[#D8B14A]/10 rounded-full blur-[100px] pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#16C784]/15 border border-[#16C784]/30 text-[#16C784] text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isEn ? 'Your assessment results' : 'Resultado do seu diagnóstico'}</span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-display font-bold text-white tracking-tight leading-tight">
              {isEn
                ? 'Your estimated daily targets and the ideal plan for your goal'
                : 'Suas metas diárias estimadas e o plano ideal para o seu objetivo'}
            </h1>

            <p className="text-xs sm:text-sm text-[#B5BDC9] leading-relaxed">
              {isEn ? 'Goal saved in your profile: ' : 'Objetivo registrado no perfil: '}
              <strong className="text-white">{goalLabel}</strong>.
              {!hasCompletedOnboarding && (
                <span className="block mt-1 text-amber-200/90">
                  {isEn
                    ? 'Using app reference values until you finish adding weight, height, age, and goal in your profile.'
                    : 'Usando valores de referência do app até você concluir peso, altura, idade e objetivo no perfil.'}
                </span>
              )}
            </p>
          </div>

          <div className="rounded-2xl bg-[#0B0F14]/90 border border-[#16C784]/35 p-4 lg:max-w-xs w-full space-y-1.5 shrink-0">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#16C784]">
              <Target className="w-3.5 h-3.5" />
              <span>{isEn ? 'Recommended plan' : 'Plano recomendado'}</span>
            </div>
            <div className="text-lg font-display font-bold text-white">
              {isEn ? recommendedPlan.nameEn : recommendedPlan.name}
            </div>
            <p className="text-[11px] text-[#B5BDC9] leading-relaxed">
              {getGoalRecommendationText(goals.goalType, isEn)}
            </p>
          </div>
        </div>

        {/* Unified Daily Goals Metrics */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="p-4 rounded-2xl bg-[#0B0F14]/85 border border-[#232C39] flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-400/25 flex items-center justify-center text-amber-300 shrink-0">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] text-[#B5BDC9] font-medium">
                {isEn ? 'Estimated calories' : 'Calorias estimadas'}
              </p>
              <p data-testid="diagnosis-kcal" className="text-xl font-display font-bold text-white">
                {goals.kcal.toLocaleString(numberLocale)}{' '}
                <span className="text-xs font-medium text-[#B5BDC9]">
                  {isEn ? 'kcal/day' : 'kcal/dia'}
                </span>
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#0B0F14]/85 border border-[#232C39] flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#16C784]/15 border border-[#16C784]/25 flex items-center justify-center text-[#16C784] shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] text-[#B5BDC9] font-medium">
                {isEn ? 'Estimated protein' : 'Proteína estimada'}
              </p>
              <p data-testid="diagnosis-protein" className="text-xl font-display font-bold text-white">
                {goals.proteinG}{' '}
                <span className="text-xs font-medium text-[#B5BDC9]">
                  {isEn ? 'g/day' : 'g/dia'}
                </span>
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#0B0F14]/85 border border-[#232C39] flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center text-sky-300 shrink-0">
              <Droplets className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] text-[#B5BDC9] font-medium">
                {isEn ? 'Estimated water' : 'Água estimada'}
              </p>
              <p data-testid="diagnosis-water" className="text-xl font-display font-bold text-white">
                {formatWaterLabel(goals.waterMl, isEn)}{' '}
                <span className="text-xs font-medium text-[#B5BDC9]">
                  ({goals.waterMl.toLocaleString(numberLocale)} ml)
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Required Medical Disclaimer */}
        <p
          data-testid="diagnosis-disclaimer"
          className="relative z-10 text-xs text-[#B5BDC9] bg-white/[0.03] border border-white/10 rounded-xl px-4 py-2.5 flex items-start gap-2.5"
        >
          <Info className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
          <span>
            {isEn
              ? 'Estimated from your answers. Does not replace evaluation by a healthcare professional.'
              : 'Estimativa com base nas suas respostas. Não substitui a avaliação de um profissional de saúde.'}
          </span>
        </p>
      </section>

      {/* 2. MONTHLY / ANNUAL TOGGLE */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-white">
              {isEn ? 'Choose your plan' : 'Escolha o seu plano'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-[#B5BDC9]">
              {isEn
                ? 'Tap a plan to select it and view all features and AI limits. All prices are billed in Brazilian reais (BRL).'
                : 'Toque em um plano para selecionar e ver todos os recursos e limites de IA.'}
            </p>
          </div>

          <div
            role="group"
            aria-label={isEn ? 'Billing cycle' : 'Ciclo de cobrança'}
            className="bg-[#0B0F14] p-1.5 rounded-full inline-flex items-center border border-[#232C39] self-start sm:self-auto"
          >
            <button
              type="button"
              data-testid="cycle-monthly-btn"
              aria-pressed={billingCycle === 'monthly'}
              onClick={() => setBillingCycle('monthly')}
              className={`px-5 py-2.5 rounded-full text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                billingCycle === 'monthly'
                  ? 'bg-[#151B23] text-white shadow-md border border-[#232C39]'
                  : 'text-[#B5BDC9] hover:text-white'
              }`}
            >
              {isEn ? 'Monthly' : 'Mensal'}
            </button>

            <button
              type="button"
              data-testid="cycle-annual-btn"
              aria-pressed={billingCycle === 'annual'}
              onClick={() => setBillingCycle('annual')}
              className={`px-5 py-2.5 rounded-full text-xs font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 ${
                billingCycle === 'annual'
                  ? 'bg-gradient-to-r from-[#16C784] to-[#10B981] text-slate-950 font-extrabold shadow-lg'
                  : 'text-[#16C784] hover:text-white'
              }`}
            >
              <span>{isEn ? 'Annual' : 'Anual'}</span>
              <span className="text-[9px] bg-slate-950 text-[#16C784] px-2 py-0.5 rounded-full border border-[#16C784]/40 whitespace-nowrap">
                {isEn ? '2 months free' : '2 meses grátis'}
              </span>
            </button>
          </div>
        </div>

        {/* 3. THREE PLANS */}
        <div className="space-y-4">
          {PLANS.map((plan) => {
            const isSelected = selectedPlanId === plan.id;
            const isExpanded = expandedPlanId === plan.id;
            const isGold = plan.accent === 'gold';
            const isEmerald = plan.accent === 'emerald';
            const isCurrentActivePlan = isRealActiveSubscriber && activePlanId === plan.id;
            const planCyclePriceText = getPlanCyclePriceText(plan, billingCycle, isEn);

            return (
              <motion.div
                key={plan.id}
                layout
                data-testid={`plan-card-${plan.id}`}
                data-selected={isSelected ? 'true' : 'false'}
                data-expanded={isExpanded ? 'true' : 'false'}
                onClick={() => handleSelectPlan(plan.id)}
                className={`rounded-[26px] border transition-all cursor-pointer overflow-hidden ${
                  isSelected
                    ? isGold
                      ? 'bg-gradient-to-b from-[#171E28] to-[#0F141B] border-[#D8B14A]/70 shadow-[0_12px_36px_rgba(216,177,74,0.14)]'
                      : isEmerald
                      ? 'bg-gradient-to-b from-[#15201D] to-[#0E1513] border-[#16C784]/70 shadow-[0_12px_36px_rgba(22,199,132,0.14)]'
                      : 'bg-[#171E28] border-slate-400/60 shadow-[0_12px_32px_rgba(0,0,0,0.35)]'
                    : 'bg-[#151B23] border-[#232C39] hover:border-slate-600/80'
                }`}
              >
                {/* Plan Header (always visible) */}
                <div className="p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {plan.recommendedBadge && (
                        <span
                          data-testid="recommended-goal-badge"
                          className="px-3 py-1 rounded-full bg-[#16C784]/20 border border-[#16C784]/45 text-[#16C784] text-[10px] font-extrabold uppercase tracking-wider"
                        >
                          {isEn ? plan.recommendedBadgeEn : plan.recommendedBadge}
                        </span>
                      )}
                      {isSelected && (
                        <span className="px-2.5 py-1 rounded-full bg-white/10 text-white text-[10px] font-bold uppercase tracking-wider">
                          {isEn ? 'Selected' : 'Selecionado'}
                        </span>
                      )}
                      {isCurrentActivePlan && (
                        <span
                          data-testid={`current-plan-${plan.id}`}
                          className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-bold uppercase tracking-wider"
                        >
                          {isEn ? 'Your current plan' : 'Seu plano atual'}
                          {activeAccessUntilLabel && (
                            <span className="ml-1 normal-case">
                              {isEn ? ` • active until ${activeAccessUntilLabel}` : ` • ativo até ${activeAccessUntilLabel}`}
                            </span>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-malu-voice-id="Aoede"
                        onClick={(e) => handleSpeak(isEn ? plan.voiceSummaryEn : plan.voiceSummary, e)}
                        disabled={isPlaying}
                        className="w-8 h-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-[#B5BDC9] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                        title={isEn ? 'Listen to plan details' : 'Ouvir detalhes do plano'}
                        aria-label={isEn ? 'Listen to plan details' : 'Ouvir detalhes do plano'}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>

                      <div
                        className={`w-8 h-8 rounded-full border flex items-center justify-center transition-transform duration-300 ${
                          isExpanded ? 'rotate-180 border-white/25 text-white' : 'border-white/10 text-[#B5BDC9]'
                        }`}
                      >
                        <ChevronDown className="w-4 h-4" />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`p-3 rounded-2xl border shrink-0 ${
                          isGold
                            ? 'bg-[#D8B14A]/15 border-[#D8B14A]/30 text-[#D8B14A]'
                            : isEmerald
                            ? 'bg-[#16C784]/15 border-[#16C784]/30 text-[#16C784]'
                            : 'bg-slate-700/30 border-slate-600/40 text-slate-200'
                        }`}
                      >
                        <plan.icon className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-xl sm:text-2xl font-display font-bold text-white">
                          {isEn ? plan.shortNameEn : plan.shortName}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#B5BDC9] leading-snug max-w-xl">
                          {isEn ? plan.summaryEn : plan.summary}
                        </p>
                      </div>
                    </div>

                    {/* Price Display (strictly BRL, protected with translate="no") */}
                    <div className="sm:text-right shrink-0 pl-14 sm:pl-0" translate="no">
                      {billingCycle === 'annual' ? (
                        <div>
                          <div className="flex items-baseline sm:justify-end gap-1">
                            <span className="text-sm text-[#B5BDC9] font-medium">R$</span>
                            <span className="text-3xl sm:text-4xl font-display font-black text-white tracking-tight">
                              {plan.annualPriceLabel}
                            </span>
                            <span className="text-xs text-[#B5BDC9] font-medium">
                              {isEn ? '/year' : '/ano'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#16C784] font-semibold">
                            {isEn
                              ? `2 months free • eq. R$ ${plan.annualMonthlyEquivalentEn}/month`
                              : `2 meses grátis • eq. R$ ${plan.annualMonthlyEquivalent}/mês`}
                          </p>
                          <p className="text-[10px] text-[#B5BDC9]">
                            {isEn
                              ? 'Billed annually in Brazilian reais (BRL)'
                              : 'Valor cheio • renovação automática anual'}
                          </p>
                        </div>
                      ) : (
                        <div>
                          <div className="flex items-baseline sm:justify-end gap-1">
                            <span className="text-sm text-[#B5BDC9] font-medium">R$</span>
                            <span className="text-3xl sm:text-4xl font-display font-black text-white tracking-tight">
                              {isEn ? plan.monthlyPriceLabelEn : plan.monthlyPriceLabel}
                            </span>
                            <span className="text-xs text-[#B5BDC9] font-medium">
                              {isEn ? '/month' : '/mês'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#16C784] font-semibold">
                            {isEn
                              ? `First month ${firstMonthLabel}, then ${planCyclePriceText} (BRL)`
                              : `1º mês por ${firstMonthLabel}; depois ${planCyclePriceText}`}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Expanded Details, AI Limits & CTA */}
                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.24 }}
                      className="overflow-hidden"
                    >
                      <div className="px-5 sm:px-6 pb-6 pt-1 border-t border-[#232C39]/80 space-y-5">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4">
                          {/* Features list */}
                          <div className="space-y-2.5">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              {isEn ? "What's included" : 'O que está incluído'}
                            </h4>
                            <ul className="space-y-2">
                              {plan.features.map((feat) => (
                                <li
                                  key={feat.label}
                                  className={`flex items-start gap-2.5 text-xs sm:text-sm ${
                                    feat.included ? 'text-slate-100' : 'text-slate-500'
                                  }`}
                                >
                                  <span
                                    className={`mt-0.5 p-0.5 rounded-full shrink-0 ${
                                      feat.included
                                        ? isGold
                                          ? 'bg-[#D8B14A]/20 text-[#D8B14A]'
                                          : 'bg-[#16C784]/20 text-[#16C784]'
                                        : 'bg-slate-800 text-slate-500'
                                    }`}
                                  >
                                    {feat.included ? (
                                      <Check className="w-3.5 h-3.5" />
                                    ) : (
                                      <X className="w-3.5 h-3.5" />
                                    )}
                                  </span>
                                  <span className={feat.included ? '' : 'line-through decoration-slate-600'}>
                                    {isEn ? feat.labelEn : feat.label}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          {/* Explicit AI Limits */}
                          <div className="space-y-2.5">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              {isEn ? 'Monthly AI limits' : 'Limites mensais de IA'}
                            </h4>
                            <div className="space-y-2">
                              {plan.aiLimits.map((limit) => (
                                <div
                                  key={limit.label}
                                  className="px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#232C39] flex items-center justify-between gap-3 text-xs"
                                >
                                  <span className="text-[#B5BDC9]">{isEn ? limit.labelEn : limit.label}</span>
                                  <span
                                    className={`font-bold whitespace-nowrap ${
                                      limit.included
                                        ? isGold
                                          ? 'text-[#D8B14A]'
                                          : 'text-[#16C784]'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {isEn ? limit.valueEn : limit.value}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* CTA + Clear Renewal Notice */}
                        <div className="space-y-3 pt-1">
                          <div className="text-xs font-semibold text-white text-center sm:text-left">
                            {billingCycle === 'annual' ? (
                              isEn ? (
                                <>
                                  Full price: <span translate="no" className="text-[#16C784]">{planCyclePriceText}</span>, billed annually in Brazilian reais (BRL) with auto-renewal (no intro discount).
                                </>
                              ) : (
                                <>
                                  Valor cheio: <span translate="no" className="text-[#16C784]">{planCyclePriceText}</span>, renovação automática anual (sem desconto de entrada).
                                </>
                              )
                            ) : isEn ? (
                              <>
                                First month for <span translate="no" className="text-[#16C784]">{firstMonthLabel}</span>, then <span translate="no">{planCyclePriceText}</span> (BRL).
                              </>
                            ) : (
                              <>
                                Primeiro mês por <span translate="no" className="text-[#16C784]">{firstMonthLabel}</span>, depois <span translate="no">{planCyclePriceText}</span>.
                              </>
                            )}
                          </div>

                          <button
                            type="button"
                            data-testid={`cta-plan-${plan.id}`}
                            onClick={(e) => {
                              if (!isCurrentActivePlan) handleOpenCheckout(plan.id, e);
                            }}
                            disabled={isCurrentActivePlan}
                            className={`w-full py-4 px-6 rounded-full font-display font-extrabold text-sm tracking-wide shadow-xl flex items-center justify-center gap-2.5 cursor-pointer transition-opacity hover:opacity-95 ${
                              isCurrentActivePlan
                                ? 'bg-slate-700 text-slate-300 cursor-not-allowed shadow-none'
                                : isGold
                                ? 'bg-gradient-to-r from-[#D8B14A] via-[#F3E5AB] to-[#B8860B] text-slate-950'
                                : 'bg-gradient-to-r from-[#16C784] to-[#10B981] text-slate-950'
                            }`}
                          >
                            <span translate="no">
                              {isCurrentActivePlan
                                ? activeAccessUntilLabel
                                  ? (isEn ? `Your current plan • active until ${activeAccessUntilLabel}` : `Seu plano atual • ativo até ${activeAccessUntilLabel}`)
                                  : (isEn ? 'Your current plan' : 'Seu plano atual')
                                : billingCycle === 'annual'
                                ? (isEn ? 'Subscribe to Annual Plan' : 'Assinar o anual')
                                : (isEn ? `First month ${firstMonthLabel}, then monthly` : `1º mês ${firstMonthLabel}, depois mensal`)}
                            </span>
                            {!isCurrentActivePlan && <ArrowRight className="w-4 h-4" />}
                          </button>

                          <p className="text-[11px] sm:text-xs text-[#B5BDC9] leading-relaxed text-center sm:text-left">
                            {isEn ? (
                              <>
                                {billingCycle === 'annual' ? (
                                  <>
                                    Annual charge of <strong translate="no" className="text-white">{planCyclePriceText}</strong> in Brazilian reais (BRL), auto-renewing ({plan.shortNameEn} • annual cycle).
                                  </>
                                ) : (
                                  <>
                                    First month for <strong translate="no" className="text-white">{firstMonthLabel}</strong>; then automatically billed <strong translate="no" className="text-white">{planCyclePriceText}</strong> in Brazilian reais (BRL) ({plan.shortNameEn} • monthly cycle).
                                  </>
                                )}{' '}
                                Cancel anytime via the <strong className="text-white">manage subscription link</strong> or under <strong className="text-white">Profile &gt; Subscription</strong>. Access continues until the end of the paid cycle. 7-day refund guarantee from the first charge.
                              </>
                            ) : (
                              <>
                                {billingCycle === 'annual' ? (
                                  <>
                                    Cobrança anual de <strong translate="no" className="text-white">{planCyclePriceText}</strong> com renovação automática ({plan.shortName} • ciclo anual).
                                  </>
                                ) : (
                                  <>
                                    Primeiro mês por <strong translate="no" className="text-white">{firstMonthLabel}</strong>; depois cobra automaticamente <strong translate="no" className="text-white">{planCyclePriceText}</strong> ({plan.shortName} • ciclo mensal).
                                  </>
                                )}{' '}
                                Cancele quando quiser pelo <strong className="text-white">link de gerenciar assinatura</strong> e pelo caminho <strong className="text-white">Perfil &gt; Assinatura</strong>. Acesso mantido até o fim do ciclo já pago. Garantia de reembolso em até 7 dias da primeira cobrança.
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Referral & Free Trial Card (honest pending backend state) */}
      <section className="pt-6 border-t border-[#232C39]" id="referral-trial-section">
        <div className="rounded-3xl bg-[#151B23] border border-[#232C39] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#16C784]/10 border border-[#16C784]/30 text-[#16C784] text-[11px] font-bold uppercase tracking-wider">
                <Gift className="w-3.5 h-3.5" />
                <span>{isEn ? 'Refer & Earn' : 'Indique e ganhe'}</span>
              </div>
              <h3 className="text-lg sm:text-xl font-black text-white">
                {isEn ? 'Loyalty card & Free trial' : 'Cartão de fidelidade e teste grátis'}
              </h3>
              <p className="text-xs sm:text-sm text-[#B5BDC9] leading-relaxed max-w-2xl">
                {isEn
                  ? 'Each validated install fills one stage on your loyalty card. When completed, both the inviter and the invited friend earn 1 free month — credit is granted only after backend validation, which is still pending.'
                  : 'Cada instalação validada preenche uma etapa do cartão. Ao completar, quem convidou e o convidado ganham 1 mês grátis — o crédito só vale após validação no backend, ainda pendente.'}
              </p>
            </div>

            <button
              type="button"
              disabled
              aria-disabled="true"
              className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#232C39] border border-[#324054] text-[#B5BDC9] text-xs font-bold cursor-not-allowed opacity-85"
            >
              <Gift className="w-4 h-4 text-[#D8B14A]" />
              <span>
                {isEn ? 'Refer a friend (validation pending — soon)' : 'Indicar amigo (validação pendente — em breve)'}
              </span>
            </button>
          </div>

          {/* Loyalty progress bar — honestly showing 0 validated stages */}
          <div className="rounded-2xl bg-[#0F141B] border border-[#232C39] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-white">
                {isEn ? 'Loyalty card progress' : 'Progresso do cartão de fidelidade'}
              </span>
              <span className="text-[#D8B14A] font-semibold">
                {isEn ? '0 validated stages • pending validation' : '0 etapas validadas • validação pendente'}
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={0}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={isEn ? '0 validated referral stages' : '0 etapas validadas de indicação'}
              className="w-full h-2.5 rounded-full bg-[#232C39] overflow-hidden"
            >
              <div className="h-full w-0 bg-[#16C784] rounded-full transition-all" />
            </div>
            <p className="text-[11px] text-[#B5BDC9] leading-relaxed">
              {isEn
                ? 'Nuci can tell you how many invites remain once backend tracking is live. Right now, no invite count or credit is being simulated.'
                : 'A Nuci pode informar quantos convites faltam com base nos dados reais quando a validação do backend estiver ativa. No momento, nenhum número de convites ou crédito é simulado.'}
            </p>
          </div>

          {/* Free Trial Transparency */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="rounded-2xl bg-[#0F141B] border border-[#232C39] p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Clock className="w-4 h-4 text-[#16C784]" />
                <span>{isEn ? 'New user: 7-day free trial' : 'Novo usuário: 7 dias grátis'}</span>
              </div>
              <p className="text-xs text-[#B5BDC9] leading-relaxed">
                {isEn
                  ? 'Clear view of trial status and included benefits, with no surprise charges.'
                  : 'Transparência sobre andamento do teste e benefícios incluídos, sem cobrança surpresa.'}
              </p>
            </div>

            <div className="rounded-2xl bg-[#0F141B] border border-[#232C39] p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Sparkles className="w-4 h-4 text-[#D8B14A]" />
                <span>{isEn ? 'Via referral: 14-day free trial' : 'Por indicação: 14 dias grátis'}</span>
              </div>
              <p className="text-xs text-[#B5BDC9] leading-relaxed">
                {isEn
                  ? 'Extended trial for referred users once referral verification is active.'
                  : 'Período ampliado para quem chegou por indicação assim que a validação estiver ativa.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#D8B14A] bg-[#D8B14A]/10 border border-[#D8B14A]/25 rounded-xl px-3.5 py-2">
            <span className="font-semibold">
              {isEn ? 'Timeline tracking under validation' : 'Controle de prazos em validação'}
            </span>
            <span className="text-[#B5BDC9]">
              {isEn
                ? 'Backend validation pending — no simulated countdown or active charge.'
                : 'Validação de backend pendente — sem contagem simulada nem cobrança automática.'}
            </span>
          </div>
        </div>
      </section>

      {/* Transparent Subscription Rules */}
      <section className="pt-6 border-t border-[#232C39]">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center sm:text-left">
          <div className="p-4 rounded-2xl bg-[#151B23] border border-[#232C39] space-y-1.5">
            <ShieldCheck className="w-5 h-5 text-[#16C784] mx-auto sm:mx-0" />
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">
              {isEn ? 'Simple cancellation' : 'Cancelamento simples'}
            </h4>
            <p className="text-xs text-[#B5BDC9] leading-relaxed">
              {isEn
                ? 'Cancel anytime via the manage subscription link or under Profile > Subscription. Your access continues until the end of the paid cycle.'
                : 'Cancele quando quiser pelo link de gerenciar assinatura e pelo caminho Perfil > Assinatura. Seu acesso continua até o fim do ciclo já pago.'}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#151B23] border border-[#232C39] space-y-1.5">
            <Info className="w-5 h-5 text-[#D8B14A] mx-auto sm:mx-0" />
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">
              {isEn ? '7-day refund' : 'Reembolso de 7 dias'}
            </h4>
            <p className="text-xs text-[#B5BDC9] leading-relaxed">
              {isEn
                ? 'Refund guarantee within 7 days of the first charge for your chosen billing cycle.'
                : 'Garantia de reembolso em até 7 dias da primeira cobrança do ciclo escolhido.'}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#151B23] border border-[#232C39] space-y-1.5">
            <Mail className="w-5 h-5 text-[#16C784] mx-auto sm:mx-0" />
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">
              {isEn ? 'Automatic activation' : 'Ativação automática'}
            </h4>
            <p className="text-xs text-[#B5BDC9] leading-relaxed">
              {isEn
                ? 'Use the same email address as your NutriAI account when purchasing via Kiwify to unlock your plan automatically.'
                : 'Use o mesmo e-mail da sua conta do NutriAI na compra pela Kiwify para liberar o plano automaticamente.'}
            </p>
          </div>
        </div>
      </section>

      <PWAInstallButton variant="banner" />

      <footer className="pt-6 border-t border-[#232C39] flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-semibold text-[#B5BDC9]">
        <a href="/termos.html" target="_blank" rel="noopener noreferrer" className="underline text-[#16C784] hover:opacity-80">
          {isEn ? 'Terms of Use' : 'Termos de Uso'}
        </a>
        <a href="/privacidade.html" target="_blank" rel="noopener noreferrer" className="underline text-[#16C784] hover:opacity-80">
          {isEn ? 'Privacy' : 'Privacidade'}
        </a>
        <a href="/reembolso.html" target="_blank" rel="noopener noreferrer" className="underline text-[#16C784] hover:opacity-80">
          {isEn ? 'Refund & Cancellation' : 'Reembolso e Cancelamento'}
        </a>
        <a href="/suporte.html" target="_blank" rel="noopener noreferrer" className="underline text-[#16C784] hover:opacity-80">
          {isEn ? 'Support' : 'Suporte'}
        </a>
      </footer>
    </div>
  );
}
