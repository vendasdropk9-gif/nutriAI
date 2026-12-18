import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, Star, Zap, Crown, ShieldCheck, ArrowRight, Volume2, Info, Sparkles, TrendingUp, Lock, CheckCircle2, Ban, ExternalLink, Loader2 } from 'lucide-react';
import { speak } from '../lib/speech';
import { CheckoutModal, VerifiedSubscriptionReceipt } from './CheckoutModal';
import { PWAInstallButton } from './PWAInstallButton';
import { UserProfile } from '../types';
import { useTranslation } from '../contexts/LanguageContext';
import { db, auth, doc, setDoc, serverTimestamp } from '../lib/firebase';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface PricingProps {
  profile?: UserProfile | null;
  onUpgradeSuccess?: (planId: string, cycle: 'monthly' | 'annual') => void;
  onPremiumStatusChange?: (isPremium: boolean) => void;
}

const PLANS = [
  {
    id: 'premium',
    name: 'NutriAI Premium',
    description: 'Transformação de saúde guiada por Inteligência Artificial',
    price: { monthly: 34.90, annual: 297 },
    icon: Zap,
    color: 'emerald',
    badge: 'Mais Recomendado',
    features: [
      'Plano alimentar personalizado com IA',
      'Avatar 3D com evolução e simulação corporal',
      'Análise de pratos e caloria por foto',
      'Coach Nutricional disponível 24/7',
      'Alertas inteligentes de hidratação e sono',
      'Lista de compras automática sincronizada',
      'Receitas exclusivas de chefs & fitoterapia',
      'Experiência 100% sem anúncios (Ad-Free)'
    ],
    cta: 'Assinar NutriAI Premium',
    popular: true,
    trial: '7 dias de teste grátis • Cancele quando quiser',
    tip: 'O plano Premium é a escolha recomendada para quem busca resultados consistentes com acompanhamento em tempo real.'
  },
  {
    id: 'pro',
    name: 'NutriAI Elite PRO',
    description: 'A experiência definitiva para alta performance humana',
    price: { monthly: 59.90, annual: 497 },
    icon: Crown,
    color: 'gold',
    badge: 'Edição Exclusiva',
    features: [
      'Todas as funcionalidades do Plano Premium',
      'Ajustes de dieta dinâmicos em tempo real',
      'Projeção preditiva de resultados metabólicos',
      'Suporte VIP prioritário e nutricionista dedicado',
      'Receitas Gourmet exclusivas preparadas com IA',
      'Análise de Bioimpedância Virtual Pro',
      'Experiência 100% sem anúncios (Ad-Free)'
    ],
    cta: 'Acessar Edição Elite PRO',
    popular: false,
    trial: '7 dias de teste grátis • Cancele a qualquer momento',
    tip: 'A edição Elite PRO combina o estado da arte em IA metabólica com atendimento VIP exclusivo.'
  }
];

export function Pricing({ profile, onUpgradeSuccess, onPremiumStatusChange }: PricingProps) {
  const { t } = useTranslation();
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('annual');
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedPlanForCheckout, setSelectedPlanForCheckout] = useState<typeof PLANS[0] | null>(null);
  const [showCheckout, setShowCheckout] = useState(false);
  const [optimisticIsPremium, setOptimisticIsPremium] = useState<boolean>(profile?.isPremium === true);
  const [isUpdatingPremium, setIsUpdatingPremium] = useState(false);
  const [premiumUpdateError, setPremiumUpdateError] = useState<string | null>(null);
  const [isOpeningPortal, setIsOpeningPortal] = useState(false);
  const [stripePortalUrl, setStripePortalUrl] = useState<string | null>(null);
  const [portalError, setPortalError] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticIsPremium(profile?.isPremium === true);
  }, [profile?.isPremium]);

  const isUserPremium = optimisticIsPremium || profile?.isPremium === true;
  const currentPlanName = profile?.plan || (isUserPremium ? 'NutriAI Premium' : 'Plano Gratuito');

  const updatePremiumStatusInFirestore = async (
    nextIsPremium: boolean,
    planId?: string,
    cycle?: 'monthly' | 'annual'
  ) => {
    setIsUpdatingPremium(true);
    setPremiumUpdateError(null);
    setOptimisticIsPremium(nextIsPremium);

    const uid = auth?.currentUser?.uid || profile?.id;
    try {
      if (uid && db) {
        const userDocRef = doc(db, 'users', uid);
        await setDoc(
          userDocRef,
          {
            isPremium: nextIsPremium,
            plan: nextIsPremium ? 'Premium' : 'Free',
            subscriptionStatus: nextIsPremium ? 'active' : 'inactive',
            adFree: nextIsPremium,
            ...(planId ? { activePlanId: planId } : {}),
            ...(cycle ? { billingCycle: cycle } : {}),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
      if (onPremiumStatusChange) {
        onPremiumStatusChange(nextIsPremium);
      }
    } catch (err) {
      setOptimisticIsPremium(profile?.isPremium === true);
      setPremiumUpdateError('Não foi possível atualizar sua flag Ad-Free no Firestore. Tente novamente.');
      try {
        handleFirestoreError(err, OperationType.UPDATE, uid ? `users/${uid}` : null);
      } catch {
        // Error logged with structured Firestore context
      }
    } finally {
      setIsUpdatingPremium(false);
    }
  };

  const handleOpenCheckout = (plan: typeof PLANS[0]) => {
    setSelectedPlanForCheckout(plan);
    setShowCheckout(true);
  };

  const saveVerifiedReceiptToFirestore = async (receipt?: VerifiedSubscriptionReceipt) => {
    const uid = auth?.currentUser?.uid || profile?.id;
    if (!uid || !db || !receipt?.txid) return;

    const safeDocId = receipt.txid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
    if (!safeDocId) return;

    const payload: Record<string, any> = {
      txid: receipt.txid.slice(0, 128),
      provider: 'stripe',
      paymentMethod: receipt.paymentMethod === 'card' ? 'card' : 'pix',
      planId: receipt.planId === 'pro' ? 'pro' : 'premium',
      billingCycle: receipt.billingCycle === 'monthly' ? 'monthly' : 'annual',
      status: receipt.status || 'active',
      userId: uid,
      updatedAt: new Date().toISOString(),
    };

    if (typeof receipt.amountBrl === 'number') payload.amountBrl = receipt.amountBrl;
    if (receipt.currency === 'brl') payload.currency = 'brl';
    if (receipt.stripeCustomerId) payload.stripeCustomerId = receipt.stripeCustomerId.slice(0, 128);
    if (receipt.stripeSubscriptionId) payload.stripeSubscriptionId = receipt.stripeSubscriptionId.slice(0, 128);
    if (receipt.stripePaymentIntentId) payload.stripePaymentIntentId = receipt.stripePaymentIntentId.slice(0, 128);
    if (receipt.stripeSessionId) payload.stripeSessionId = receipt.stripeSessionId.slice(0, 128);
    if (receipt.currentPeriodEnd) payload.currentPeriodEnd = receipt.currentPeriodEnd;

    const subDocRef = doc(db, `users/${uid}/subscriptions`, safeDocId);
    await setDoc(subDocRef, payload, { merge: true });
  };

  const handleCheckoutSuccess = async (
    planId: string,
    cycle: 'monthly' | 'annual',
    receipt?: VerifiedSubscriptionReceipt
  ) => {
    await updatePremiumStatusInFirestore(true, planId, cycle);
    if (receipt) {
      try {
        await saveVerifiedReceiptToFirestore(receipt);
      } catch (err) {
        console.warn('Aviso ao gravar recibo de assinatura no Firestore:', err);
      }
    }
    if (onUpgradeSuccess) {
      onUpgradeSuccess(planId, cycle);
    }
  };

  // Verify Stripe Checkout return URL (?checkout_status=success&session_id=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const checkoutStatus = params.get('checkout_status');
    const sessionId = params.get('session_id');
    if (checkoutStatus !== 'success' || !sessionId) return;

    const currentUser = auth?.currentUser as any;
    if (!currentUser || typeof currentUser.getIdToken !== 'function') return;

    let cancelled = false;
    (async () => {
      try {
        const token = await currentUser.getIdToken();
        if (!token || token === 'mock-guest-token') return;
        const res = await fetch(`/api/checkout/status/${encodeURIComponent(sessionId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!cancelled && res.ok && data?.verified === true) {
          await handleCheckoutSuccess(
            data.planId || params.get('plan_id') || 'premium',
            data.billingCycle || (params.get('cycle') === 'monthly' ? 'monthly' : 'annual'),
            {
              txid: data.txid || sessionId,
              provider: 'stripe',
              paymentMethod: 'card',
              planId: data.planId === 'pro' ? 'pro' : 'premium',
              billingCycle: data.billingCycle === 'monthly' ? 'monthly' : 'annual',
              amountBrl: data.amountBrl,
              currency: 'brl',
              status: data.status || 'active',
              stripeCustomerId: data.stripeCustomerId,
              stripeSubscriptionId: data.stripeSubscriptionId,
              stripeSessionId: sessionId,
              currentPeriodEnd: data.currentPeriodEnd,
            }
          );
          window.history.replaceState({}, '', window.location.pathname);
        }
      } catch (err) {
        console.warn('Não foi possível validar o retorno do Stripe Checkout:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleOpenBillingPortal = async () => {
    setPortalError(null);
    const currentUser = auth?.currentUser as any;
    if (!currentUser || typeof currentUser.getIdToken !== 'function') {
      setPortalError('Faça login para gerenciar sua assinatura no portal Stripe.');
      return;
    }

    setIsOpeningPortal(true);
    try {
      const token = await currentUser.getIdToken();
      if (!token || token === 'mock-guest-token') {
        setPortalError('Modo visitante não possui assinatura vinculada no Stripe.');
        return;
      }
      const res = await fetch('/api/checkout/portal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (!res.ok || !data?.portalUrl) {
        setPortalError(data?.error || 'Não foi possível abrir o portal de assinaturas Stripe.');
        return;
      }
      setStripePortalUrl(data.portalUrl);
    } catch {
      setPortalError('Erro de conexão ao acessar o portal Stripe.');
    } finally {
      setIsOpeningPortal(false);
    }
  };

  const handleSpeak = async (text: string) => {
    if (isPlaying) return;
    setIsPlaying(true);
    try {
      await speak(text, { voice: 'Aoede', onEnded: () => setIsPlaying(false) });
    } catch (e) {
      setIsPlaying(false);
    }
  };

  const getPriceDisplay = (plan: typeof PLANS[0]) => {
    const p = plan.price[billingCycle];
    
    if (billingCycle === 'annual') {
      const monthlyEquivalent = (p / 12).toFixed(2).replace('.', ',');
      const monthlyPrice = plan.price.monthly;
      const annualTotalMonthlyWithoutDiscount = monthlyPrice * 12;
      const discountPercent = Math.round(((annualTotalMonthlyWithoutDiscount - p) / annualTotalMonthlyWithoutDiscount) * 100);
      const formattedAnnual = p.toFixed(2).replace('.', ',');
      return (
        <div className="flex flex-col items-center justify-center text-center w-full">
          <div className="flex items-baseline gap-1 justify-center">
            <span className="text-sm font-medium text-[#B5BDC9]">R$</span>
            <span className="text-4xl sm:text-5xl font-display font-black tracking-tight text-white">{monthlyEquivalent}</span>
            <span className="text-sm font-medium text-[#B5BDC9]">/mês</span>
          </div>
          <div className="mt-2 flex flex-col items-center justify-center gap-1 select-none">
            <span className="text-[10px] text-[#D8B14A] bg-[#D8B14A]/10 border border-[#D8B14A]/30 px-3 py-1 rounded-full font-bold uppercase tracking-widest">
              {discountPercent}% OFF (Anual)
            </span>
            <span className="text-[11px] text-[#B5BDC9] font-medium mt-1">Faturado R$ {formattedAnnual}/ano</span>
          </div>
        </div>
      );
    }

    return (
      <div className="flex items-baseline gap-1 justify-center text-center w-full">
        <span className="text-sm font-medium text-[#B5BDC9]">R$</span>
        <span className="text-4xl sm:text-5xl font-display font-black tracking-tight text-white">{p.toFixed(2).replace('.', ',')}</span>
        <span className="text-sm font-medium text-[#B5BDC9]">/mês</span>
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 pt-8 pb-36 space-y-12 animate-in fade-in duration-700">
      
      {/* Active VIP Status if already subscribed */}
      {isUserPremium && (
        <div
          data-testid="pricing-vip-active-banner"
          className="p-5 rounded-3xl bg-gradient-to-r from-amber-950/40 via-slate-900/60 to-slate-900/40 border border-[#D8B14A]/40 flex flex-col sm:flex-row items-center justify-between gap-4 backdrop-blur-md shadow-xl"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#D8B14A]/20 border border-[#D8B14A]/40 flex items-center justify-center text-[#D8B14A]">
              <Crown className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-base font-bold text-white flex items-center gap-2">
                Sua Assinatura VIP está Ativa!
              </h4>
              <p className="text-xs text-[#B5BDC9]">
                Plano atual: <strong className="text-[#D8B14A]">{currentPlanName}</strong> • Experiência Sem Anúncios (Ad-Free) Ativa
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#D8B14A]/15 border border-[#D8B14A]/30 text-[#D8B14A] text-xs font-bold">
              <CheckCircle2 className="w-4 h-4" />
              <span>Membro Ativo</span>
            </div>
            {stripePortalUrl ? (
              <a
                href={stripePortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Abrir Portal Stripe</span>
              </a>
            ) : (
              <button
                type="button"
                data-testid="manage-stripe-portal-btn"
                disabled={isOpeningPortal}
                onClick={handleOpenBillingPortal}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isOpeningPortal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ExternalLink className="w-3.5 h-3.5" />}
                <span>Gerenciar Assinatura</span>
              </button>
            )}
          </div>
          {portalError && (
            <p className="text-xs text-rose-400 w-full sm:w-auto" role="alert">
              {portalError}
            </p>
          )}
        </div>
      )}

      {/* Ad-Free Experience Status & Control Card */}
      <div
        data-testid="pricing-ad-free-card"
        data-is-premium={isUserPremium ? 'true' : 'false'}
        className={`p-5 rounded-3xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 backdrop-blur-md shadow-lg transition-all ${
          isUserPremium
            ? 'bg-emerald-950/30 border-[#16C784]/40'
            : 'bg-[#151B23] border-[#232C39]'
        }`}
      >
        <div className="flex items-center gap-3.5">
          <div
            className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
              isUserPremium
                ? 'bg-[#16C784]/20 border-[#16C784]/40 text-[#16C784]'
                : 'bg-slate-800/80 border-slate-700 text-slate-300'
            }`}
          >
            <Ban className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              Experiência Sem Anúncios (Ad-Free)
            </h4>
            <p className="text-xs text-[#B5BDC9] mt-0.5">
              {isUserPremium
                ? 'Flag Premium ativa no seu perfil: todos os banners e vídeos patrocinados são removidos automaticamente.'
                : 'Assine o plano Premium para ativar o modo sem anúncios (Ad-Free) e remover banners em todo o aplicativo.'}
            </p>
            {premiumUpdateError && (
              <p className="text-xs text-rose-400 mt-1" role="alert">
                {premiumUpdateError}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {isUserPremium ? (
            <button
              type="button"
              data-testid="toggle-ad-free-btn"
              disabled={isUpdatingPremium}
              onClick={() => updatePremiumStatusInFirestore(false)}
              className="px-4 py-2 rounded-full text-xs font-bold border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isUpdatingPremium ? 'Atualizando...' : 'Pausar Ad-Free'}
            </button>
          ) : (
            <button
              type="button"
              data-testid="activate-ad-free-btn"
              disabled={isUpdatingPremium}
              onClick={() => handleOpenCheckout(PLANS[0])}
              className="px-5 py-2.5 rounded-full text-xs font-bold bg-gradient-to-r from-[#16C784] to-[#10B981] text-white shadow-md hover:opacity-95 transition-all cursor-pointer disabled:opacity-50"
            >
              Ativar Experiência Ad-Free
            </button>
          )}
        </div>
      </div>

      {/* Header Banner - Dark Luxury Atmosphere */}
      <div className="relative rounded-[32px] p-8 sm:p-12 bg-gradient-to-br from-[#151B23] via-[#1A222C] to-[#0B0F14] border border-[#232C39] text-center space-y-6 overflow-hidden shadow-2xl">
        <div className="absolute -top-24 -right-24 w-80 h-80 bg-[#D8B14A]/10 rounded-full blur-[100px] pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-80 h-80 bg-[#16C784]/10 rounded-full blur-[100px] pointer-events-none" />

        <div className="relative z-10 max-w-3xl mx-auto space-y-4">
          <motion.div
             initial={{ opacity: 0, scale: 0.9 }}
             animate={{ opacity: 1, scale: 1 }}
             className="inline-flex items-center gap-2 px-4 py-1.5 bg-[#D8B14A]/15 border border-[#D8B14A]/30 rounded-full text-[#D8B14A] text-xs font-bold uppercase tracking-widest"
          >
            <Crown className="w-4 h-4 text-[#D8B14A]" />
            <span>Assinatura de Alta Performance</span>
          </motion.div>
          
          <h1 className="text-3xl sm:text-5xl font-display font-bold text-white tracking-tight leading-tight">
            Desbloqueie Todo o Poder da <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#16C784] via-[#34D399] to-[#D8B14A]">Inteligência Artificial</span>
          </h1>
          
          <p className="text-sm sm:text-base text-[#B5BDC9] max-w-xl mx-auto font-sans leading-relaxed">
            Experimente a tecnologia de nutrição e saúde mais exclusiva e personalizada. 
            Resultados visíveis com acompanhamento em tempo real.
          </p>

          {/* Billing Cycle Selector */}
          <div className="pt-4 flex justify-center">
            <div className="bg-[#0B0F14] p-1.5 rounded-full flex items-center border border-[#232C39]">
              <button
                onClick={() => setBillingCycle('monthly')}
                className={`px-6 py-2.5 rounded-full text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  billingCycle === 'monthly'
                    ? 'bg-[#151B23] text-white shadow-md border border-[#232C39]'
                    : 'text-[#B5BDC9] hover:text-white'
                }`}
              >
                Mensal
              </button>
              
              <button
                onClick={() => setBillingCycle('annual')}
                className={`relative px-6 py-2.5 rounded-full text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  billingCycle === 'annual'
                    ? 'bg-gradient-to-r from-[#D8B14A] to-[#B8860B] text-slate-950 font-extrabold shadow-lg'
                    : 'text-[#D8B14A] hover:text-white'
                }`}
              >
                Anual
                <span className="ml-1.5 text-[9px] bg-slate-950 text-[#D8B14A] px-2 py-0.5 rounded-full border border-[#D8B14A]/40">
                  Até 31% OFF
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Pricing Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-stretch">
        {PLANS.map((plan, i) => {
          const isGold = plan.color === 'gold';
          return (
            <motion.div
              key={plan.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.15 }}
              className={`rounded-[32px] p-8 flex flex-col justify-between relative overflow-hidden transition-all duration-500 ${
                isGold 
                  ? 'bg-gradient-to-b from-[#151B23] via-[#1A222C] to-[#0B0F14] border-2 border-[#D8B14A]/60 shadow-[0_16px_50px_rgba(216,177,74,0.15)]' 
                  : 'bg-[#151B23] border border-[#232C39] shadow-[0_16px_40px_rgba(0,0,0,0.4)]'
              }`}
            >
              {/* Top Accent Badge */}
              <div className="flex items-center justify-between mb-6">
                <span className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                  isGold 
                    ? 'bg-[#D8B14A]/20 text-[#D8B14A] border border-[#D8B14A]/40' 
                    : 'bg-[#16C784]/20 text-[#16C784] border border-[#16C784]/40'
                }`}>
                  {t(plan.badge)}
                </span>

                <button 
                  data-malu-voice-id="Aoede"
                  onClick={() => handleSpeak(plan.tip)}
                  disabled={isPlaying}
                  className="w-9 h-9 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-[#B5BDC9] hover:text-white hover:bg-white/10 transition-colors"
                  title={t('listen_details', 'Ouvir detalhes')}
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>

              {/* Plan Title & Info */}
              <div className="space-y-2 mb-6">
                <div className="flex items-center gap-3">
                  <div className={`p-3 rounded-2xl ${isGold ? 'bg-[#D8B14A]/10 text-[#D8B14A]' : 'bg-[#16C784]/10 text-[#16C784]'}`}>
                    <plan.icon className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-2xl font-display font-bold text-white">{plan.name}</h3>
                    <p className="text-xs text-[#B5BDC9]">{t(plan.description)}</p>
                  </div>
                </div>
              </div>

              {/* Price Box */}
              <div className="p-6 rounded-2xl bg-[#0B0F14] border border-[#232C39] mb-8 text-center">
                {getPriceDisplay(plan)}
                <div className="mt-3 text-[11px] text-[#16C784] font-semibold flex items-center justify-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t(plan.trial)}</span>
                </div>
              </div>

              {/* Features List */}
              <div className="space-y-3.5 mb-8 flex-1">
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">{t('included_in_subscription', 'Incluso nesta assinatura:')}</div>
                {plan.features.map((feat, j) => (
                  <div key={j} className="flex items-start gap-3 text-sm text-slate-200">
                    <div className={`mt-0.5 p-1 rounded-full ${isGold ? 'bg-[#D8B14A]/20 text-[#D8B14A]' : 'bg-[#16C784]/20 text-[#16C784]'}`}>
                      <Check className="w-3.5 h-3.5" />
                    </div>
                    <span className="leading-snug">{t(feat)}</span>
                  </div>
                ))}
              </div>

              {/* CTA Button */}
              <motion.button
                onClick={() => handleOpenCheckout(plan)}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className={`w-full py-4 rounded-full font-display font-extrabold text-sm uppercase tracking-wider shadow-xl flex items-center justify-center gap-3 cursor-pointer transition-all ${
                  isGold
                    ? 'bg-gradient-to-r from-[#D8B14A] via-[#F3E5AB] to-[#B8860B] text-slate-950 shadow-[0_8px_30px_rgba(216,177,74,0.35)] hover:opacity-95'
                    : 'bg-gradient-to-r from-[#16C784] to-[#10B981] text-white shadow-[0_8px_30px_rgba(22,199,132,0.35)] hover:opacity-95'
                }`}
              >
                <span>{isUserPremium ? t('change_subscription', 'Alterar Assinatura') : t(plan.cta)}</span>
                <ArrowRight className="w-4 h-4" />
              </motion.button>
            </motion.div>
          );
        })}
      </div>

      {/* PWA App Install Callout */}
      <PWAInstallButton variant="banner" />

      {/* Trust & Guarantee Section */}
      <div className="pt-8 border-t border-[#232C39]">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-center">
          <div className="p-5 rounded-2xl bg-[#151B23] border border-[#232C39] space-y-2">
            <ShieldCheck className="w-6 h-6 text-[#16C784] mx-auto" />
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">Cancelamento Flexível</h4>
            <p className="text-xs text-[#B5BDC9]">Cancele com apenas um clique nas suas configurações sem multas.</p>
          </div>

          <div className="p-5 rounded-2xl bg-[#151B23] border border-[#232C39] space-y-2">
            <TrendingUp className="w-6 h-6 text-[#D8B14A] mx-auto" />
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">Metodologia Nutricional</h4>
            <p className="text-xs text-[#B5BDC9]">Acompanhamento baseado em metas nutricionais e hábitos saudáveis.</p>
          </div>

          <div className="p-5 rounded-2xl bg-[#151B23] border border-[#232C39] space-y-2">
            <Lock className="w-6 h-6 text-[#16C784] mx-auto" />
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">Pagamento Criptografado</h4>
            <p className="text-xs text-[#B5BDC9]">Transação de alta segurança protegida por protocolos SSL.</p>
          </div>
        </div>
      </div>

      {/* Checkout Modal */}
      {selectedPlanForCheckout && (
        <CheckoutModal
          isOpen={showCheckout}
          onClose={() => setShowCheckout(false)}
          plan={selectedPlanForCheckout}
          billingCycle={billingCycle}
          userEmail={profile?.email}
          userName={profile?.name}
          onSuccess={handleCheckoutSuccess}
        />
      )}

    </div>
  );
}
