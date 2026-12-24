import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  X, Check, ShieldCheck, QrCode, CreditCard, Copy,
  CheckCircle2, Clock, Sparkles, Lock, Loader2,
  Crown, Zap, ExternalLink, AlertCircle, RefreshCw
} from 'lucide-react';
import { speak, resolveAutoLocale } from '../lib/speech';
import { useTranslation } from '../contexts/LanguageContext';
import { auth } from '../lib/firebase';

export interface PlanItem {
  id: string;
  name: string;
  description: string;
  price: { monthly: number; annual: number };
  popular?: boolean;
}

export interface VerifiedSubscriptionReceipt {
  txid: string;
  provider: 'stripe';
  paymentMethod: 'card' | 'pix';
  planId: 'premium' | 'pro';
  billingCycle: 'monthly' | 'annual';
  amountBrl?: number;
  currency?: 'brl';
  status: string;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  stripePaymentIntentId?: string;
  stripeSessionId?: string;
  currentPeriodEnd?: string;
}

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  plan: PlanItem;
  billingCycle: 'monthly' | 'annual';
  userEmail?: string;
  userName?: string;
  onSuccess: (
    planId: string,
    cycle: 'monthly' | 'annual',
    receipt?: VerifiedSubscriptionReceipt
  ) => void | Promise<void>;
}

async function getVerifiedBearerToken(): Promise<string | null> {
  const currentUser = auth?.currentUser as any;
  if (!currentUser || typeof currentUser.getIdToken !== 'function') {
    return null;
  }
  try {
    const token = await currentUser.getIdToken();
    if (!token || token === 'mock-guest-token') return null;
    return token;
  } catch {
    return null;
  }
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  plan,
  billingCycle,
  userName,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const [paymentMethod, setPaymentMethod] = useState<'pix' | 'card'>('pix');
  const [copiedPix, setCopiedPix] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isGeneratingPix, setIsGeneratingPix] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [isApproved, setIsApproved] = useState(false);
  const [timeLeft, setTimeLeft] = useState(900);

  const [gatewayConfigured, setGatewayConfigured] = useState<boolean | null>(null);
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [authRequiredError, setAuthRequiredError] = useState<string | null>(null);

  // Real Stripe PIX PaymentIntent data
  const [pixTxId, setPixTxId] = useState<string | null>(null);
  const [pixCode, setPixCode] = useState<string>('');
  const [pixQrCodeUrl, setPixQrCodeUrl] = useState<string>('');

  // Real Stripe Card Checkout Session data
  const [cardSessionId, setCardSessionId] = useState<string | null>(null);
  const [cardCheckoutUrl, setCardCheckoutUrl] = useState<string | null>(null);

  const completionTriggeredRef = useRef(false);
  const priceValue = plan.price[billingCycle];
  const monthlyEquivalent =
    billingCycle === 'annual' ? (priceValue / 12).toFixed(2) : priceValue.toFixed(2);

  // Reset state whenever modal opens or plan/cycle changes
  useEffect(() => {
    if (!isOpen) return;
    completionTriggeredRef.current = false;
    setIsApproved(false);
    setIsProcessing(false);
    setGatewayError(null);
    setAuthRequiredError(null);
    setPixTxId(null);
    setPixCode('');
    setPixQrCodeUrl('');
    setCardSessionId(null);
    setCardCheckoutUrl(null);
    setTimeLeft(900);

    let cancelled = false;
    fetch('/api/checkout/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setGatewayConfigured(Boolean(data.configured));
        }
      })
      .catch(() => {
        if (!cancelled) setGatewayConfigured(null);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, plan.id, billingCycle]);

  const handlePaymentConfirmed = useCallback(
    async (receipt: VerifiedSubscriptionReceipt) => {
      if (completionTriggeredRef.current) return;
      completionTriggeredRef.current = true;
      setIsApproved(true);
      setIsProcessing(false);
      setIsCheckingStatus(false);

      try {
        const welcomeText = `Parabéns ${userName ? userName.split(' ')[0] : ''}! Seu plano ${plan.name} foi ativado com sucesso. Agora você tem acesso a todos os recursos de inteligência artificial sem limites!`;
        speak(welcomeText, { voice: 'Aoede', lang: resolveAutoLocale() });
      } catch {}

      try {
        await onSuccess(plan.id, billingCycle, receipt);
      } finally {
        setTimeout(() => {
          onClose();
        }, 2500);
      }
    },
    [billingCycle, onClose, onSuccess, plan.id, plan.name, userName]
  );

  // Create real PIX PaymentIntent on Stripe
  const requestStripePixCharge = useCallback(async () => {
    setGatewayError(null);
    setAuthRequiredError(null);
    const token = await getVerifiedBearerToken();
    if (!token) {
      setAuthRequiredError(
        'Faça login com sua conta Google ou e-mail antes de gerar uma cobrança real.'
      );
      return;
    }

    setIsGeneratingPix(true);
    try {
      const response = await fetch('/api/checkout/pix', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          planId: plan.id,
          billingCycle,
        }),
      });
      const data = await response.json();

      if (!response.ok || !data?.success) {
        if (data?.code === 'STRIPE_NOT_CONFIGURED') {
          setGatewayConfigured(false);
        }
        setGatewayError(data?.error || 'Não foi possível gerar o PIX no Stripe.');
        return;
      }

      setGatewayConfigured(true);
      setPixTxId(data.txid || data.paymentIntentId);
      setPixCode(data.pixCode || '');
      setPixQrCodeUrl(data.qrCodeUrl || '');
      setTimeLeft(typeof data.expiresInSeconds === 'number' ? data.expiresInSeconds : 900);
    } catch {
      setGatewayError('Erro de conexão ao gerar cobrança PIX no servidor.');
    } finally {
      setIsGeneratingPix(false);
    }
  }, [billingCycle, plan.id]);

  // Automatically initialize PIX charge when PIX tab is selected and not yet generated
  useEffect(() => {
    if (!isOpen || paymentMethod !== 'pix' || isApproved || pixTxId || isGeneratingPix) {
      return;
    }
    if (gatewayConfigured === false) return;
    requestStripePixCharge();
  }, [
    isOpen,
    paymentMethod,
    isApproved,
    pixTxId,
    isGeneratingPix,
    gatewayConfigured,
    requestStripePixCharge,
  ]);

  // Countdown timer for PIX QR expiration
  useEffect(() => {
    if (!isOpen || paymentMethod !== 'pix' || isApproved || !pixTxId) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen, paymentMethod, isApproved, pixTxId]);

  const checkTransactionStatus = useCallback(
    async (txidToCheck: string, silent = false) => {
      const token = await getVerifiedBearerToken();
      if (!token) return false;

      if (!silent) {
        setIsCheckingStatus(true);
        setGatewayError(null);
      }

      try {
        const response = await fetch(`/api/checkout/status/${encodeURIComponent(txidToCheck)}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        const data = await response.json();

        if (!response.ok) {
          if (!silent) {
            setGatewayError(data?.error || 'Não foi possível verificar o status no Stripe.');
          }
          return false;
        }

        if (data?.verified === true || data?.status === 'active' || data?.status === 'trialing') {
          await handlePaymentConfirmed({
            txid: data.txid || txidToCheck,
            provider: 'stripe',
            paymentMethod: data.paymentMethod === 'card' ? 'card' : 'pix',
            planId: data.planId === 'pro' ? 'pro' : 'premium',
            billingCycle: data.billingCycle === 'monthly' ? 'monthly' : 'annual',
            amountBrl: data.amountBrl,
            currency: 'brl',
            status: data.status,
            stripeCustomerId: data.stripeCustomerId,
            stripeSubscriptionId: data.stripeSubscriptionId,
            stripePaymentIntentId: data.stripePaymentIntentId,
            stripeSessionId: data.stripeSessionId,
            currentPeriodEnd: data.currentPeriodEnd,
          });
          return true;
        }

        if (data?.status === 'failed' || data?.status === 'expired' || data?.status === 'canceled') {
          if (!silent) {
            setGatewayError('Pagamento expirado ou não autorizado. Gere uma nova tentativa.');
          }
          return false;
        }

        if (!silent) {
          setGatewayError(
            'Pagamento ainda pendente de confirmação no Stripe. Conclua o pagamento e aguarde alguns segundos.'
          );
        }
        return false;
      } catch {
        if (!silent) {
          setGatewayError('Erro ao consultar confirmação de pagamento no servidor.');
        }
        return false;
      } finally {
        if (!silent) setIsCheckingStatus(false);
      }
    },
    [handlePaymentConfirmed]
  );

  // Automatic polling while awaiting real Stripe PIX or Checkout Session confirmation
  useEffect(() => {
    if (!isOpen || isApproved) return;
    const activeTxId = paymentMethod === 'pix' ? pixTxId : cardSessionId;
    if (!activeTxId) return;

    const pollInterval = setInterval(() => {
      checkTransactionStatus(activeTxId, true);
    }, 5000);

    return () => clearInterval(pollInterval);
  }, [isOpen, isApproved, paymentMethod, pixTxId, cardSessionId, checkTransactionStatus]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleCopyPix = () => {
    if (navigator.clipboard && pixCode) {
      navigator.clipboard.writeText(pixCode);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 3000);
    }
  };

  const handleCreateCardCheckoutSession = async () => {
    setGatewayError(null);
    setAuthRequiredError(null);

    const token = await getVerifiedBearerToken();
    if (!token) {
      setAuthRequiredError(
        'Faça login com sua conta Google ou e-mail antes de iniciar uma assinatura real.'
      );
      return;
    }

    setIsProcessing(true);
    try {
      const response = await fetch('/api/checkout/card', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          planId: plan.id,
          billingCycle,
        }),
      });

      const data = await response.json();
      if (!response.ok || !data?.success || !data?.checkoutUrl) {
        if (data?.code === 'STRIPE_NOT_CONFIGURED') {
          setGatewayConfigured(false);
        }
        setGatewayError(data?.error || 'Não foi possível iniciar o checkout no Stripe.');
        return;
      }

      setGatewayConfigured(true);
      setCardSessionId(data.sessionId);
      setCardCheckoutUrl(data.checkoutUrl);
    } catch {
      setGatewayError('Falha de comunicação com o servidor de pagamentos.');
    } finally {
      setIsProcessing(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 w-full min-h-screen h-[100dvh] z-[9998] flex items-center justify-center p-4 bg-[#020617]/85 backdrop-blur-md overflow-y-auto"
      style={{
        paddingTop: 'max(1rem, env(safe-area-inset-top, 0px))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))',
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="w-full max-w-xl rounded-3xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden relative text-white my-8"
      >
        {/* Top Header */}
        <div className="p-6 pb-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                plan.id === 'pro'
                  ? 'bg-[#D8B14A]/20 border border-[#D8B14A]/40 text-[#D8B14A]'
                  : 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-400'
              }`}
            >
              {plan.id === 'pro' ? <Crown className="w-5 h-5" /> : <Zap className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                Checkout Seguro • {plan.name}
              </h3>
              <p className="text-xs text-slate-400">
                {billingCycle === 'annual' ? 'Plano Anual com 60% de desconto' : 'Plano Mensal Flexível'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar checkout"
            className="p-2 rounded-full text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-800 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Success View */}
        {isApproved ? (
          <div className="p-8 text-center space-y-4 animate-in zoom-in-95 duration-500">
            <div className="w-20 h-20 rounded-full bg-emerald-500/20 border-2 border-emerald-500 flex items-center justify-center mx-auto text-emerald-400 shadow-xl shadow-emerald-500/20">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h3 className="text-2xl font-bold text-white">Assinatura Ativada!</h3>
            <p className="text-sm text-slate-300 max-w-sm mx-auto">
              Pagamento confirmado via Stripe. Seu acesso ao <strong>{plan.name}</strong> já está
              100% liberado com inteligência artificial, treinos e acompanhamento contínuo.
            </p>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              <span>Redirecionando para seu painel VIP...</span>
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-6">
            {/* Price Summary Banner */}
            <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/60 flex items-center justify-between">
              <div>
                <span className="text-xs text-slate-400 block font-medium">Total a pagar:</span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-sm text-slate-400">R$</span>
                  <span className="text-2xl font-black text-white">{priceValue.toFixed(2)}</span>
                  <span className="text-xs text-slate-400">
                    {billingCycle === 'annual'
                      ? '/ano (equiv. R$ ' + monthlyEquivalent + '/mês)'
                      : '/mês'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Stripe Seguro</span>
              </div>
            </div>

            {authRequiredError && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{authRequiredError}</span>
              </div>
            )}

            {gatewayConfigured === false && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-amber-100 mb-0.5">
                    Chave do Stripe pendente no servidor
                  </strong>
                  <span>
                    Configure <code className="font-mono">STRIPE_SECRET_KEY</code> (e opcionalmente{' '}
                    <code className="font-mono">STRIPE_WEBHOOK_SECRET</code>) nas variáveis de
                    ambiente para ativar cobranças reais em produção.
                  </span>
                </div>
              </div>
            )}

            {gatewayError && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{gatewayError}</span>
              </div>
            )}

            {/* Payment Method Switcher */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-800/80 border border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setGatewayError(null);
                  setPaymentMethod('pix');
                }}
                className={`py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                  paymentMethod === 'pix'
                    ? 'bg-emerald-500 text-slate-950 shadow-md'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <QrCode className="w-4 h-4" />
                <span>PIX Instantâneo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setGatewayError(null);
                  setPaymentMethod('card');
                }}
                className={`py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                  paymentMethod === 'card'
                    ? 'bg-emerald-500 text-slate-950 shadow-md'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>Cartão de Crédito</span>
              </button>
            </div>

            {/* PIX Flow (Stripe PaymentIntent PIX) */}
            {paymentMethod === 'pix' && (
              <div className="space-y-4 animate-in fade-in duration-300">
                {isGeneratingPix ? (
                  <div className="py-10 flex flex-col items-center justify-center gap-3 text-slate-300">
                    <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
                    <span className="text-xs font-medium">
                      Gerando cobrança PIX segura via Stripe...
                    </span>
                  </div>
                ) : pixTxId && pixCode ? (
                  <>
                    <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-amber-400" />
                        Tempo restante para pagamento:
                      </span>
                      <span className="font-mono font-bold text-amber-400">
                        {formatTime(timeLeft)}
                      </span>
                    </div>

                    {pixQrCodeUrl && (
                      <div className="p-4 rounded-2xl bg-white flex flex-col items-center justify-center text-center shadow-inner">
                        <div className="relative w-48 h-48 bg-slate-100 rounded-xl p-2 flex items-center justify-center border border-slate-200">
                          <img
                            src={pixQrCodeUrl}
                            alt="QR Code PIX NutriAI"
                            className="w-full h-full object-contain"
                            loading="lazy"
                          />
                        </div>
                        <span className="text-[11px] font-medium text-slate-600 mt-2">
                          Aponte a câmera do celular no aplicativo do seu banco
                        </span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-300 block">
                        Ou copie e cole o código PIX:
                      </label>
                      <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-800 border border-slate-700">
                        <input
                          type="text"
                          readOnly
                          value={pixCode}
                          className="bg-transparent text-xs font-mono text-slate-300 flex-1 outline-none truncate"
                        />
                        <button
                          type="button"
                          onClick={handleCopyPix}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                        >
                          {copiedPix ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Copiado!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isCheckingStatus}
                      onClick={() => checkTransactionStatus(pixTxId, false)}
                      className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-bold text-sm shadow-xl shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isCheckingStatus ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Verificando pagamento no Stripe...</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Já fiz o PIX • Verificar Pagamento</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={requestStripePixCharge}
                    className="w-full py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Tentar gerar PIX novamente</span>
                  </button>
                )}
              </div>
            )}

            {/* Cartão de Crédito Flow (Stripe Checkout Recurring Subscription) */}
            {paymentMethod === 'card' && (
              <div className="space-y-4 animate-in fade-in duration-300">
                <div className="p-4 rounded-2xl bg-slate-800/60 border border-slate-700/80 space-y-2.5 text-xs text-slate-300">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Plano selecionado</span>
                    <strong className="text-white">{plan.name}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Recorrência</span>
                    <strong className="text-white">
                      {billingCycle === 'annual' ? 'Anual (R$ 297,00 / 497,00)' : 'Mensal automática'}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Período de teste</span>
                    <span className="text-emerald-400 font-semibold">7 dias grátis</span>
                  </div>
                  <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-700/60">
                    Para sua segurança (PCI-DSS), os dados do cartão são inseridos diretamente no
                    ambiente criptografado do Stripe.
                  </p>
                </div>

                {!cardCheckoutUrl ? (
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={handleCreateCardCheckoutSession}
                    className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-bold text-sm shadow-xl shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Preparando sessão segura no Stripe...</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4" />
                        <span>Continuar para Pagamento Seguro ({t('stripe', 'Stripe')})</span>
                      </>
                    )}
                  </button>
                ) : (
                  <div className="space-y-3">
                    <a
                      href={cardCheckoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-bold text-sm shadow-xl shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Abrir Checkout Seguro Stripe</span>
                    </a>

                    {cardSessionId && (
                      <button
                        type="button"
                        disabled={isCheckingStatus}
                        onClick={() => checkTransactionStatus(cardSessionId, false)}
                        className="w-full py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {isCheckingStatus ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Consultando assinatura no Stripe...</span>
                          </>
                        ) : (
                          <>
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Já concluí o pagamento • Verificar Agora</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Bottom Security Seals */}
            <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500">
              <span className="flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                Pagamentos processados via Stripe SSL 256-bit
              </span>
              <span>Cancelamento a qualquer momento</span>
            </div>
          </div>
        )}
      </motion.div>
    </div>,
    document.body
  );
};
