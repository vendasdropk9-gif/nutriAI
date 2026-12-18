import Stripe from 'stripe';
import firebaseConfig from '../../firebase-applet-config.json';

export type SubscriptionPlanId = 'premium' | 'pro';
export type SubscriptionBillingCycle = 'monthly' | 'annual';

export interface AuthoritativePlanSpec {
  id: SubscriptionPlanId;
  name: string;
  description: string;
  monthlyAmountCents: number;
  annualAmountCents: number;
  trialDays: number;
}

export const SUBSCRIPTION_PLAN_CATALOG: Record<SubscriptionPlanId, AuthoritativePlanSpec> = {
  premium: {
    id: 'premium',
    name: 'NutriAI Premium',
    description: 'Assinatura NutriAI Premium com IA, acompanhamento nutricional e experiência Ad-Free.',
    monthlyAmountCents: 3490,
    annualAmountCents: 29700,
    trialDays: 7,
  },
  pro: {
    id: 'pro',
    name: 'NutriAI Elite PRO',
    description: 'Assinatura NutriAI Elite PRO com bioimpedância virtual, projeções metabólicas e suporte VIP.',
    monthlyAmountCents: 5990,
    annualAmountCents: 49700,
    trialDays: 7,
  },
};

export interface VerifiedCaller {
  uid: string;
  email: string;
  displayName?: string;
}

export interface VerifiedPaymentState {
  txid: string;
  provider: 'stripe';
  paymentMethod: 'card' | 'pix';
  uid: string;
  planId: SubscriptionPlanId;
  billingCycle: SubscriptionBillingCycle;
  amountBrl: number;
  currency: 'brl';
  status: 'pending' | 'active' | 'trialing' | 'failed' | 'canceled' | 'expired';
  verified: boolean;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  stripePaymentIntentId?: string;
  stripeSessionId?: string;
  currentPeriodEnd?: string;
  updatedAt: string;
}

const verifiedTransactions = new Map<string, VerifiedPaymentState>();
const verifiedUserSubscriptions = new Map<string, VerifiedPaymentState>();

let cachedStripeKey: string | undefined;
let cachedStripeInstance: Stripe | null = null;

export function getStripeSecretKey(): string {
  return (process.env.STRIPE_SECRET_KEY || '').trim();
}

export function getStripeWebhookSecret(): string {
  return (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
}

export function isStripeConfigured(): boolean {
  const key = getStripeSecretKey();
  return Boolean(key && (key.startsWith('sk_') || key.startsWith('rk_')));
}

export function getStripeClient(): Stripe | null {
  const key = getStripeSecretKey();
  if (!key || !(key.startsWith('sk_') || key.startsWith('rk_'))) {
    return null;
  }
  if (!cachedStripeInstance || cachedStripeKey !== key) {
    cachedStripeKey = key;
    cachedStripeInstance = new Stripe(key);
  }
  return cachedStripeInstance;
}

export function resolvePlanPricing(
  planId: unknown,
  billingCycle: unknown
): {
  plan: AuthoritativePlanSpec;
  cycle: SubscriptionBillingCycle;
  amountCents: number;
  amountBrl: number;
  interval: 'month' | 'year';
} | null {
  if (planId !== 'premium' && planId !== 'pro') return null;
  if (billingCycle !== 'monthly' && billingCycle !== 'annual') return null;

  const plan = SUBSCRIPTION_PLAN_CATALOG[planId];
  const amountCents =
    billingCycle === 'annual' ? plan.annualAmountCents : plan.monthlyAmountCents;

  return {
    plan,
    cycle: billingCycle,
    amountCents,
    amountBrl: Number((amountCents / 100).toFixed(2)),
    interval: billingCycle === 'annual' ? 'year' : 'month',
  };
}

export function resolveSafeAppOrigin(requestedOrigin?: string, hostHeader?: string, protoHeader?: string): string {
  const candidates = [process.env.APP_URL, requestedOrigin];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.protocol}//${parsed.host}`;
      }
    } catch {
      // Ignore invalid origin URL
    }
  }
  if (hostHeader) {
    const safeProto = protoHeader === 'https' ? 'https' : 'http';
    const cleanHost = hostHeader.replace(/[^a-zA-Z0-9.:-]/g, '');
    if (cleanHost) {
      return `${safeProto}://${cleanHost}`;
    }
  }
  return 'http://localhost:3000';
}

export async function verifyFirebaseIdToken(authHeader?: string): Promise<VerifiedCaller> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new GatewayAuthError('Autenticação necessária. Faça login com sua conta Google ou e-mail para assinar.');
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken === 'mock-guest-token') {
    throw new GatewayAuthError('Modo visitante não permite pagamentos reais. Entre com uma conta autenticada.');
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );

  if (!response.ok) {
    throw new GatewayAuthError('Sessão expirada ou token inválido. Faça login novamente para continuar.');
  }

  const data = (await response.json()) as {
    users?: Array<{ localId?: string; email?: string; displayName?: string }>;
  };

  const account = data.users?.[0];
  if (!account?.localId) {
    throw new GatewayAuthError('Não foi possível validar sua identidade no Firebase Auth.');
  }

  return {
    uid: account.localId,
    email: account.email || 'assinante@nutriai.app',
    displayName: account.displayName,
  };
}

export class GatewayAuthError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 401) {
    super(message);
    this.name = 'GatewayAuthError';
    this.statusCode = statusCode;
  }
}

export class GatewayConfigError extends Error {
  statusCode: number;
  code: string;
  constructor(message: string, code = 'STRIPE_NOT_CONFIGURED') {
    super(message);
    this.name = 'GatewayConfigError';
    this.statusCode = 503;
    this.code = code;
  }
}

export class GatewayValidationError extends Error {
  statusCode: number;
  constructor(message: string) {
    super(message);
    this.name = 'GatewayValidationError';
    this.statusCode = 400;
  }
}

async function findOrCreateStripeCustomer(
  stripe: Stripe,
  caller: VerifiedCaller
): Promise<Stripe.Customer> {
  const existing = await stripe.customers.list({
    email: caller.email,
    limit: 5,
  });

  const isActiveCustomer = (
    c: Stripe.Customer | Stripe.DeletedCustomer
  ): c is Stripe.Customer => !('deleted' in c && c.deleted === true);

  const matched =
    existing.data.find((c) => isActiveCustomer(c) && c.metadata?.firebaseUid === caller.uid) ||
    existing.data.find(isActiveCustomer);

  if (matched) {
    if (matched.metadata?.firebaseUid !== caller.uid) {
      return stripe.customers.update(matched.id, {
        metadata: { ...matched.metadata, firebaseUid: caller.uid },
      });
    }
    return matched;
  }

  return stripe.customers.create({
    email: caller.email,
    name: caller.displayName || undefined,
    metadata: {
      firebaseUid: caller.uid,
      source: 'nutriai',
    },
  });
}

export async function createCardCheckoutSession(params: {
  stripe?: Stripe | null;
  caller: VerifiedCaller;
  planId: unknown;
  billingCycle: unknown;
  appOrigin: string;
}) {
  const stripe = params.stripe ?? getStripeClient();
  if (!stripe) {
    throw new GatewayConfigError(
      'Gateway Stripe não configurado no servidor. Defina STRIPE_SECRET_KEY nas variáveis de ambiente.'
    );
  }

  const pricing = resolvePlanPricing(params.planId, params.billingCycle);
  if (!pricing) {
    throw new GatewayValidationError('Plano ou ciclo de cobrança inválido.');
  }

  const customer = await findOrCreateStripeCustomer(stripe, params.caller);

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customer.id,
    client_reference_id: params.caller.uid,
    allowed_payment_method_types: ['card'],
    allow_promotion_codes: true,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'brl',
          unit_amount: pricing.amountCents,
          recurring: {
            interval: pricing.interval,
          },
          product_data: {
            name: `${pricing.plan.name} (${pricing.cycle === 'annual' ? 'Anual' : 'Mensal'})`,
            description: pricing.plan.description,
          },
        },
      },
    ],
    subscription_data: {
      trial_period_days: pricing.plan.trialDays,
      metadata: {
        firebaseUid: params.caller.uid,
        planId: pricing.plan.id,
        billingCycle: pricing.cycle,
      },
    },
    metadata: {
      firebaseUid: params.caller.uid,
      planId: pricing.plan.id,
      billingCycle: pricing.cycle,
      source: 'nutriai_web',
    },
    success_url: `${params.appOrigin}/?tab=pricing&checkout_status=success&session_id={CHECKOUT_SESSION_ID}&plan_id=${pricing.plan.id}&cycle=${pricing.cycle}`,
    cancel_url: `${params.appOrigin}/?tab=pricing&checkout_status=cancelled`,
  });

  if (!session.url) {
    throw new Error('Stripe não retornou a URL de checkout.');
  }

  const state: VerifiedPaymentState = {
    txid: session.id,
    provider: 'stripe',
    paymentMethod: 'card',
    uid: params.caller.uid,
    planId: pricing.plan.id,
    billingCycle: pricing.cycle,
    amountBrl: pricing.amountBrl,
    currency: 'brl',
    status: 'pending',
    verified: false,
    stripeCustomerId: customer.id,
    stripeSessionId: session.id,
    updatedAt: new Date().toISOString(),
  };
  verifiedTransactions.set(session.id, state);

  return {
    success: true,
    provider: 'stripe' as const,
    sessionId: session.id,
    checkoutUrl: session.url,
    amount: pricing.amountBrl,
    currency: 'brl' as const,
    planId: pricing.plan.id,
    billingCycle: pricing.cycle,
  };
}

export async function createPixPayment(params: {
  stripe?: Stripe | null;
  caller: VerifiedCaller;
  planId: unknown;
  billingCycle: unknown;
}) {
  const stripe = params.stripe ?? getStripeClient();
  if (!stripe) {
    throw new GatewayConfigError(
      'Gateway Stripe não configurado no servidor. Defina STRIPE_SECRET_KEY nas variáveis de ambiente.'
    );
  }

  const pricing = resolvePlanPricing(params.planId, params.billingCycle);
  if (!pricing) {
    throw new GatewayValidationError('Plano ou ciclo de cobrança inválido.');
  }

  const customer = await findOrCreateStripeCustomer(stripe, params.caller);

  const paymentIntent = await stripe.paymentIntents.create({
    amount: pricing.amountCents,
    currency: 'brl',
    customer: customer.id,
    allowed_payment_method_types: ['pix'],
    payment_method_data: {
      type: 'pix',
    } as any,
    confirm: true,
    description: `${pricing.plan.name} - ${pricing.cycle === 'annual' ? 'Anual' : 'Mensal'}`,
    metadata: {
      firebaseUid: params.caller.uid,
      planId: pricing.plan.id,
      billingCycle: pricing.cycle,
      paymentType: 'pix_subscription',
    },
  });

  const pixData = (paymentIntent.next_action as any)?.pix_display_qr_code;
  const pixCode: string = pixData?.data || '';
  const qrCodeUrl: string = pixData?.image_url_png || pixData?.image_url_svg || '';
  const expiresAtEpoch: number | undefined = pixData?.expires_at;
  const expiresInSeconds = expiresAtEpoch
    ? Math.max(60, expiresAtEpoch - Math.floor(Date.now() / 1000))
    : 900;

  if (!pixCode) {
    throw new Error('Stripe não retornou o QR Code PIX. Verifique se o método PIX está ativo na conta Stripe.');
  }

  const state: VerifiedPaymentState = {
    txid: paymentIntent.id,
    provider: 'stripe',
    paymentMethod: 'pix',
    uid: params.caller.uid,
    planId: pricing.plan.id,
    billingCycle: pricing.cycle,
    amountBrl: pricing.amountBrl,
    currency: 'brl',
    status: paymentIntent.status === 'succeeded' ? 'active' : 'pending',
    verified: paymentIntent.status === 'succeeded',
    stripeCustomerId: customer.id,
    stripePaymentIntentId: paymentIntent.id,
    updatedAt: new Date().toISOString(),
  };
  verifiedTransactions.set(paymentIntent.id, state);

  return {
    success: true,
    provider: 'stripe' as const,
    txid: paymentIntent.id,
    paymentIntentId: paymentIntent.id,
    amount: pricing.amountBrl,
    currency: 'brl' as const,
    pixCode,
    qrCodeUrl,
    expiresInSeconds,
    status: state.status,
  };
}

export async function verifyCheckoutStatus(params: {
  stripe?: Stripe | null;
  txid: string;
  caller: VerifiedCaller;
}): Promise<VerifiedPaymentState> {
  const { txid, caller } = params;
  if (!txid || !/^[a-zA-Z0-9_-]{6,128}$/.test(txid)) {
    throw new GatewayValidationError('Identificador de transação inválido.');
  }

  const cached = verifiedTransactions.get(txid);
  if (cached && cached.uid && cached.uid !== caller.uid) {
    throw new GatewayAuthError('Você não tem permissão para consultar esta transação.', 403);
  }

  const stripe = params.stripe ?? getStripeClient();
  if (!stripe) {
    throw new GatewayConfigError(
      'Gateway Stripe não configurado no servidor. Defina STRIPE_SECRET_KEY nas variáveis de ambiente.'
    );
  }

  if (txid.startsWith('cs_')) {
    const session = await stripe.checkout.sessions.retrieve(txid, {
      expand: ['subscription'],
    });

    const ownerUid = session.client_reference_id || session.metadata?.firebaseUid;
    if (ownerUid && ownerUid !== caller.uid) {
      throw new GatewayAuthError('Sessão de checkout pertence a outro usuário.', 403);
    }

    const planId = (session.metadata?.planId === 'pro' ? 'pro' : 'premium') as SubscriptionPlanId;
    const billingCycle = (session.metadata?.billingCycle === 'monthly' ? 'monthly' : 'annual') as SubscriptionBillingCycle;
    const subObj = typeof session.subscription === 'object' && session.subscription ? session.subscription : null;
    const subStatus = subObj?.status;

    const isPaidOrTrial =
      session.payment_status === 'paid' ||
      session.payment_status === 'no_payment_required' ||
      subStatus === 'active' ||
      subStatus === 'trialing';

    const resolvedStatus: VerifiedPaymentState['status'] =
      subStatus === 'trialing'
        ? 'trialing'
        : isPaidOrTrial
          ? 'active'
          : session.status === 'expired'
            ? 'expired'
            : 'pending';

    const periodEndEpoch = (subObj as any)?.current_period_end;
    const nextState: VerifiedPaymentState = {
      txid: session.id,
      provider: 'stripe',
      paymentMethod: 'card',
      uid: caller.uid,
      planId,
      billingCycle,
      amountBrl: Number(((session.amount_total ?? 0) / 100).toFixed(2)) || resolvePlanPricing(planId, billingCycle)!.amountBrl,
      currency: 'brl',
      status: resolvedStatus,
      verified: isPaidOrTrial,
      stripeCustomerId: typeof session.customer === 'string' ? session.customer : session.customer?.id,
      stripeSubscriptionId: subObj?.id || (typeof session.subscription === 'string' ? session.subscription : undefined),
      stripeSessionId: session.id,
      currentPeriodEnd: periodEndEpoch
        ? new Date(periodEndEpoch * 1000).toISOString()
        : new Date(Date.now() + (billingCycle === 'annual' ? 365 : 30) * 86400000).toISOString(),
      updatedAt: new Date().toISOString(),
    };

    verifiedTransactions.set(session.id, nextState);
    if (nextState.verified) {
      verifiedUserSubscriptions.set(caller.uid, nextState);
    }
    return nextState;
  }

  if (txid.startsWith('pi_')) {
    const pi = await stripe.paymentIntents.retrieve(txid);
    const ownerUid = pi.metadata?.firebaseUid;
    if (ownerUid && ownerUid !== caller.uid) {
      throw new GatewayAuthError('Pagamento PIX pertence a outro usuário.', 403);
    }

    const planId = (pi.metadata?.planId === 'pro' ? 'pro' : 'premium') as SubscriptionPlanId;
    const billingCycle = (pi.metadata?.billingCycle === 'monthly' ? 'monthly' : 'annual') as SubscriptionBillingCycle;
    const isSucceeded = pi.status === 'succeeded';

    const resolvedStatus: VerifiedPaymentState['status'] = isSucceeded
      ? 'active'
      : pi.status === 'canceled'
        ? 'canceled'
        : pi.last_payment_error
          ? 'failed'
          : 'pending';

    const nextState: VerifiedPaymentState = {
      txid: pi.id,
      provider: 'stripe',
      paymentMethod: 'pix',
      uid: caller.uid,
      planId,
      billingCycle,
      amountBrl: Number(((pi.amount || 0) / 100).toFixed(2)),
      currency: 'brl',
      status: resolvedStatus,
      verified: isSucceeded,
      stripeCustomerId: typeof pi.customer === 'string' ? pi.customer : pi.customer?.id,
      stripePaymentIntentId: pi.id,
      currentPeriodEnd: new Date(
        Date.now() + (billingCycle === 'annual' ? 365 : 30) * 86400000
      ).toISOString(),
      updatedAt: new Date().toISOString(),
    };

    verifiedTransactions.set(pi.id, nextState);
    if (nextState.verified) {
      verifiedUserSubscriptions.set(caller.uid, nextState);
    }
    return nextState;
  }

  if (cached) {
    return cached;
  }

  throw new GatewayValidationError('Formato de ID de transação Stripe desconhecido (esperado cs_... ou pi_...).');
}

export async function createBillingPortalSession(params: {
  stripe?: Stripe | null;
  caller: VerifiedCaller;
  appOrigin: string;
}) {
  const stripe = params.stripe ?? getStripeClient();
  if (!stripe) {
    throw new GatewayConfigError(
      'Gateway Stripe não configurado no servidor. Defina STRIPE_SECRET_KEY nas variáveis de ambiente.'
    );
  }

  const customer = await findOrCreateStripeCustomer(stripe, params.caller);
  const portal = await stripe.billingPortal.sessions.create({
    customer: customer.id,
    return_url: `${params.appOrigin}/?tab=pricing`,
  });

  return {
    success: true,
    portalUrl: portal.url,
  };
}

export function processStripeWebhook(params: {
  stripe?: Stripe | null;
  rawBody: Buffer | string;
  signature: string | undefined;
  webhookSecret?: string;
}): { received: boolean; eventType: string; updatedTxId?: string } {
  const stripe = params.stripe ?? getStripeClient();
  if (!stripe) {
    throw new GatewayConfigError('Stripe não configurado.');
  }

  const secret = params.webhookSecret ?? getStripeWebhookSecret();
  if (!secret) {
    throw new GatewayConfigError('STRIPE_WEBHOOK_SECRET não configurado no servidor.', 'WEBHOOK_SECRET_MISSING');
  }

  if (!params.signature) {
    throw new GatewayValidationError('Cabeçalho stripe-signature ausente.');
  }

  const event = stripe.webhooks.constructEvent(params.rawBody, params.signature, secret);

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      const uid = session.client_reference_id || session.metadata?.firebaseUid || '';
      const planId = (session.metadata?.planId === 'pro' ? 'pro' : 'premium') as SubscriptionPlanId;
      const billingCycle = (session.metadata?.billingCycle === 'monthly' ? 'monthly' : 'annual') as SubscriptionBillingCycle;
      const isPaid = session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
      const state: VerifiedPaymentState = {
        txid: session.id,
        provider: 'stripe',
        paymentMethod: 'card',
        uid,
        planId,
        billingCycle,
        amountBrl: Number(((session.amount_total ?? 0) / 100).toFixed(2)),
        currency: 'brl',
        status: isPaid ? 'active' : 'pending',
        verified: isPaid,
        stripeCustomerId: typeof session.customer === 'string' ? session.customer : undefined,
        stripeSubscriptionId: typeof session.subscription === 'string' ? session.subscription : undefined,
        stripeSessionId: session.id,
        updatedAt: new Date().toISOString(),
      };
      verifiedTransactions.set(session.id, state);
      if (uid && isPaid) verifiedUserSubscriptions.set(uid, state);
      return { received: true, eventType: event.type, updatedTxId: session.id };
    }

    case 'payment_intent.succeeded': {
      const pi = event.data.object as Stripe.PaymentIntent;
      const uid = pi.metadata?.firebaseUid || '';
      const planId = (pi.metadata?.planId === 'pro' ? 'pro' : 'premium') as SubscriptionPlanId;
      const billingCycle = (pi.metadata?.billingCycle === 'monthly' ? 'monthly' : 'annual') as SubscriptionBillingCycle;
      const state: VerifiedPaymentState = {
        txid: pi.id,
        provider: 'stripe',
        paymentMethod: 'pix',
        uid,
        planId,
        billingCycle,
        amountBrl: Number(((pi.amount || 0) / 100).toFixed(2)),
        currency: 'brl',
        status: 'active',
        verified: true,
        stripeCustomerId: typeof pi.customer === 'string' ? pi.customer : undefined,
        stripePaymentIntentId: pi.id,
        currentPeriodEnd: new Date(
          Date.now() + (billingCycle === 'annual' ? 365 : 30) * 86400000
        ).toISOString(),
        updatedAt: new Date().toISOString(),
      };
      verifiedTransactions.set(pi.id, state);
      if (uid) verifiedUserSubscriptions.set(uid, state);
      return { received: true, eventType: event.type, updatedTxId: pi.id };
    }

    case 'payment_intent.payment_failed': {
      const pi = event.data.object as Stripe.PaymentIntent;
      const existing = verifiedTransactions.get(pi.id);
      if (existing) {
        verifiedTransactions.set(pi.id, {
          ...existing,
          status: 'failed',
          verified: false,
          updatedAt: new Date().toISOString(),
        });
      }
      return { received: true, eventType: event.type, updatedTxId: pi.id };
    }

    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription;
      const uid = sub.metadata?.firebaseUid || '';
      if (uid) {
        const existingUserSub = verifiedUserSubscriptions.get(uid);
        if (existingUserSub) {
          verifiedUserSubscriptions.set(uid, {
            ...existingUserSub,
            status: 'canceled',
            verified: false,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      return { received: true, eventType: event.type, updatedTxId: sub.id };
    }

    default:
      return { received: true, eventType: event.type };
  }
}

export function getCachedVerifiedSubscriptionForUser(uid: string): VerifiedPaymentState | null {
  return verifiedUserSubscriptions.get(uid) || null;
}

export function clearGatewayCachesForTest(): void {
  verifiedTransactions.clear();
  verifiedUserSubscriptions.clear();
}
