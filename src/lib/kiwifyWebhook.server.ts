import crypto from 'crypto';
import { initializeApp, getApps, getApp, cert, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  type BillingCycle,
  type EntitlementRecord,
  type EntitlementStatus,
  type PaidPlanLevel,
  isValidEntitlementEmail,
  normalizeEntitlementEmail,
} from './entitlements';

export const ENTITLEMENTS_COLLECTION = 'entitlements';
export const KIWIFY_EVENTS_COLLECTION = 'kiwifyWebhookEvents';

export type KiwifyCanonicalEvent =
  | 'order_approved'
  | 'subscription_renewed'
  | 'subscription_late'
  | 'subscription_canceled'
  | 'order_refunded'
  | 'chargeback';

export interface KiwifyMappedPlan {
  planLevel: PaidPlanLevel;
  billingCycle: BillingCycle;
  label: string;
}

/**
 * Explicit catalog of the 6 NutriAI Kiwify plans.
 * Matched case-insensitively and accent-insensitively against product/plan names.
 */
export const KIWIFY_PLAN_CATALOG: readonly KiwifyMappedPlan[] = [
  { planLevel: 'essencial', billingCycle: 'monthly', label: 'Essencial Mensal' },
  { planLevel: 'pro', billingCycle: 'monthly', label: 'Pro Mensal' },
  { planLevel: 'elite', billingCycle: 'monthly', label: 'Elite Mensal' },
  { planLevel: 'essencial', billingCycle: 'annual', label: 'Essencial Anual' },
  { planLevel: 'pro', billingCycle: 'annual', label: 'Pro Anual' },
  { planLevel: 'elite', billingCycle: 'annual', label: 'Elite Anual' },
] as const;

export interface KiwifyWebhookEventRecord {
  eventKey: string;
  orderId: string;
  eventType: KiwifyCanonicalEvent;
  email: string;
  planLevel: PaidPlanLevel | null;
  billingCycle: BillingCycle | null;
  processedAt: string;
  source: 'kiwify';
}

export interface KiwifyWebhookStore {
  processEventAtomically(params: {
    eventKey: string;
    emailDocId: string;
    buildWrite: (existing: EntitlementRecord | null) => {
      entitlement: EntitlementRecord | null;
      eventRecord: KiwifyWebhookEventRecord;
      ignoredReason?: string;
    };
  }): Promise<{
    duplicate: boolean;
    ignoredReason?: string;
    entitlement: EntitlementRecord | null;
  }>;
}

export interface KiwifyWebhookResult {
  statusCode: number;
  body: Record<string, unknown>;
}

function normalizeTextForMatching(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function mapKiwifyPlanName(rawName: string | null | undefined): KiwifyMappedPlan | null {
  if (typeof rawName !== 'string' || !rawName.trim()) return null;
  const normalized = ` ${normalizeTextForMatching(rawName)} `;

  const hasMonthly = /\b(mensal|monthly|mes)\b/.test(normalized);
  const hasAnnual = /\b(anual|annual|yearly|ano)\b/.test(normalized);
  if (hasMonthly === hasAnnual) {
    // Reject missing or ambiguous billing cycle
    return null;
  }
  const billingCycle: BillingCycle = hasAnnual ? 'annual' : 'monthly';

  // Check explicit tier tokens; ensure unambiguous match across the 3 tiers
  const hasEssencial = /\bessencial\b/.test(normalized);
  const hasElite = /\belite\b/.test(normalized);
  const hasPro = /\bpro\b/.test(normalized);

  const matchedTiers: PaidPlanLevel[] = [];
  if (hasEssencial) matchedTiers.push('essencial');
  if (hasPro) matchedTiers.push('pro');
  if (hasElite) matchedTiers.push('elite');

  if (matchedTiers.length !== 1) {
    return null;
  }

  const planLevel = matchedTiers[0];
  return (
    KIWIFY_PLAN_CATALOG.find(
      (item) => item.planLevel === planLevel && item.billingCycle === billingCycle
    ) || null
  );
}

export function computeKiwifyHmacSha1(rawBody: Buffer, token: string): string {
  return crypto.createHmac('sha1', token).update(rawBody).digest('hex').toLowerCase();
}

export function verifyKiwifySignature(
  rawBody: Buffer,
  signature: string | undefined | null,
  token: string | undefined | null
): boolean {
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  if (!cleanToken) return false;
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) return false;
  if (typeof signature !== 'string') return false;

  const received = signature.trim().toLowerCase();
  if (!/^[a-f0-9]{40}$/.test(received)) {
    return false;
  }

  const expected = computeKiwifyHmacSha1(rawBody, cleanToken);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const receivedBuf = Buffer.from(received, 'utf8');

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

function getNestedValue(obj: Record<string, unknown>, path: string[]): unknown {
  let curr: unknown = obj;
  for (const key of path) {
    if (!curr || typeof curr !== 'object' || Array.isArray(curr)) return undefined;
    curr = (curr as Record<string, unknown>)[key];
  }
  return curr;
}

export function extractKiwifyEventType(
  payload: Record<string, unknown>
): KiwifyCanonicalEvent | null {
  const rawCandidates = [
    payload.webhook_event_type,
    payload.event,
    payload.event_type,
    payload.order_status,
    payload.status,
    getNestedValue(payload, ['Subscription', 'status']),
    getNestedValue(payload, ['subscription', 'status']),
  ];

  for (const candidate of rawCandidates) {
    if (typeof candidate !== 'string') continue;
    const token = candidate.trim().toLowerCase();
    if (!token) continue;

    if (token === 'order_approved' || token === 'paid' || token === 'approved') {
      return 'order_approved';
    }
    if (
      token === 'subscription_renewed' ||
      token === 'renewed' ||
      token === 'subscription_renewal'
    ) {
      return 'subscription_renewed';
    }
    if (
      token === 'subscription_late' ||
      token === 'late' ||
      token === 'past_due' ||
      token === 'overdue'
    ) {
      return 'subscription_late';
    }
    if (
      token === 'subscription_canceled' ||
      token === 'subscription_cancelled' ||
      token === 'canceled' ||
      token === 'cancelled'
    ) {
      return 'subscription_canceled';
    }
    if (
      token === 'order_refunded' ||
      token === 'refund' ||
      token === 'refunded'
    ) {
      return 'order_refunded';
    }
    if (
      token === 'chargeback' ||
      token === 'chargedback' ||
      token === 'order_chargeback'
    ) {
      return 'chargeback';
    }
  }

  return null;
}

export function extractBuyerEmail(payload: Record<string, unknown>): string {
  const candidates = [
    getNestedValue(payload, ['Customer', 'email']),
    getNestedValue(payload, ['customer', 'email']),
    getNestedValue(payload, ['buyer', 'email']),
    getNestedValue(payload, ['Buyer', 'email']),
    payload.email,
    payload.buyer_email,
    payload.customer_email,
  ];

  for (const value of candidates) {
    if (typeof value === 'string') {
      const normalized = normalizeEntitlementEmail(value);
      if (isValidEntitlementEmail(normalized)) {
        return normalized;
      }
    }
  }

  return '';
}

export function extractMappedPlan(payload: Record<string, unknown>): {
  mapped: KiwifyMappedPlan | null;
  rawPlanNames: string[];
} {
  const candidates = [
    getNestedValue(payload, ['Subscription', 'plan', 'name']),
    getNestedValue(payload, ['subscription', 'plan', 'name']),
    getNestedValue(payload, ['Product', 'product_name']),
    getNestedValue(payload, ['Product', 'name']),
    getNestedValue(payload, ['product', 'product_name']),
    getNestedValue(payload, ['product', 'name']),
    getNestedValue(payload, ['plan', 'name']),
    getNestedValue(payload, ['Plan', 'name']),
    getNestedValue(payload, ['offer', 'name']),
    payload.product_name,
    payload.plan_name,
  ];

  const rawPlanNames: string[] = [];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const trimmed = candidate.trim();
      if (!rawPlanNames.includes(trimmed)) rawPlanNames.push(trimmed);
      const mapped = mapKiwifyPlanName(trimmed);
      if (mapped) {
        return { mapped, rawPlanNames };
      }
    }
  }

  return { mapped: null, rawPlanNames };
}

export function extractOrderId(payload: Record<string, unknown>, rawBody: Buffer): string {
  const candidates = [
    payload.order_id,
    payload.order_ref,
    getNestedValue(payload, ['Subscription', 'id']),
    getNestedValue(payload, ['subscription', 'id']),
    payload.subscription_id,
    payload.id,
  ];

  for (const value of candidates) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }

  // Deterministic fallback hash so identical retries remain idempotent
  return `payload_${crypto.createHash('sha256').update(rawBody).digest('hex').slice(0, 24)}`;
}

export function buildIdempotencyKey(orderId: string, eventType: KiwifyCanonicalEvent): string {
  const safeOrderId = orderId
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 96);
  const hashSuffix =
    safeOrderId !== orderId.trim()
      ? `_${crypto.createHash('sha256').update(orderId).digest('hex').slice(0, 8)}`
      : '';
  return `${safeOrderId || 'order'}${hashSuffix}__${eventType}`;
}

export function normalizeIsoTimestamp(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) return null;
  return new Date(parsedMs).toISOString();
}

export function extractAccessUntil(payload: Record<string, unknown>): string | null {
  const candidates = [
    getNestedValue(payload, ['Subscription', 'customer_access', 'access_until']),
    getNestedValue(payload, ['subscription', 'customer_access', 'access_until']),
    getNestedValue(payload, ['customer_access', 'access_until']),
    payload.access_until,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeIsoTimestamp(candidate);
    if (normalized) return normalized;
  }

  return null;
}

function addDaysIso(baseMs: number, days: number): string {
  return new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();
}

export function computeNextEntitlement(params: {
  existing: EntitlementRecord | null;
  email: string;
  eventType: KiwifyCanonicalEvent;
  mappedPlan: KiwifyMappedPlan | null;
  payloadAccessUntil: string | null;
  orderId: string;
  nowIso: string;
}): {
  entitlement: EntitlementRecord | null;
  ignoredReason?: string;
} {
  const { existing, email, eventType, mappedPlan, payloadAccessUntil, orderId, nowIso } = params;
  const nowMs = Date.parse(nowIso);

  if (eventType === 'order_approved' || eventType === 'subscription_renewed') {
    if (!mappedPlan) {
      return { entitlement: null, ignoredReason: 'unknown_plan' };
    }

    const cycleDays = mappedPlan.billingCycle === 'annual' ? 366 : 31;
    let nextAccessUntil = payloadAccessUntil;

    if (!nextAccessUntil) {
      const existingMs = existing?.accessUntil ? Date.parse(existing.accessUntil) : NaN;
      const baseMs = Number.isFinite(existingMs) && existingMs > nowMs ? existingMs : nowMs;
      nextAccessUntil = addDaysIso(baseMs, cycleDays);
    } else if (existing?.accessUntil) {
      const existingMs = Date.parse(existing.accessUntil);
      const payloadMs = Date.parse(nextAccessUntil);
      // Never shorten an already longer paid period on approval/renewal
      if (Number.isFinite(existingMs) && Number.isFinite(payloadMs) && existingMs > payloadMs) {
        nextAccessUntil = existing.accessUntil;
      }
    }

    return {
      entitlement: {
        email,
        planLevel: mappedPlan.planLevel,
        billingCycle: mappedPlan.billingCycle,
        status: 'active',
        accessUntil: nextAccessUntil,
        updatedAt: nowIso,
        source: 'kiwify',
        orderId,
        lastEventType: eventType,
        lastEventAt: nowIso,
      },
    };
  }

  if (eventType === 'subscription_late' || eventType === 'subscription_canceled') {
    const planLevel = mappedPlan?.planLevel ?? existing?.planLevel ?? null;
    const billingCycle = mappedPlan?.billingCycle ?? existing?.billingCycle ?? null;

    if (!planLevel || !billingCycle) {
      return { entitlement: null, ignoredReason: 'unknown_plan_no_existing_entitlement' };
    }

    // Preserve access until the end of the already-paid cycle (never cut early)
    const status: EntitlementStatus =
      eventType === 'subscription_canceled' ? 'canceled' : 'late';
    const nextAccessUntil = payloadAccessUntil ?? existing?.accessUntil ?? null;

    return {
      entitlement: {
        email,
        planLevel,
        billingCycle,
        status,
        accessUntil: nextAccessUntil,
        updatedAt: nowIso,
        source: 'kiwify',
        orderId,
        lastEventType: eventType,
        lastEventAt: nowIso,
      },
    };
  }

  // Refund or chargeback cuts access immediately
  const status: EntitlementStatus =
    eventType === 'chargeback' ? 'chargeback' : 'refunded';
  const planLevel = mappedPlan?.planLevel ?? existing?.planLevel ?? null;
  const billingCycle = mappedPlan?.billingCycle ?? existing?.billingCycle ?? null;

  if (!planLevel || !billingCycle) {
    return { entitlement: null, ignoredReason: 'unknown_plan_no_existing_entitlement' };
  }

  return {
    entitlement: {
      email,
      planLevel,
      billingCycle,
      status,
      accessUntil: null,
      updatedAt: nowIso,
      source: 'kiwify',
      orderId,
      lastEventType: eventType,
      lastEventAt: nowIso,
    },
  };
}

let cachedAdminApp: App | null = null;
let cachedAdminDb: Firestore | null = null;
let cachedServiceAccountHash: string | null = null;

const KIWIFY_ADMIN_APP_NAME = 'nutriai-kiwify-admin';

export function isFirebaseAdminConfigured(): boolean {
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!rawJson) return false;
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    return Boolean(
      typeof parsed.project_id === 'string' &&
      parsed.project_id.trim() &&
      typeof parsed.client_email === 'string' &&
      parsed.client_email.trim() &&
      typeof parsed.private_key === 'string' &&
      parsed.private_key.trim()
    );
  } catch {
    return false;
  }
}

export function getKiwifyAdminFirestore(): Firestore | null {
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!rawJson) return null;

  const jsonHash = crypto.createHash('sha256').update(rawJson).digest('hex');
  if (cachedAdminDb && cachedServiceAccountHash === jsonHash) {
    return cachedAdminDb;
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJson) as Record<string, unknown>;
  } catch {
    return null;
  }

  if (
    typeof parsed.project_id !== 'string' ||
    typeof parsed.client_email !== 'string' ||
    typeof parsed.private_key !== 'string'
  ) {
    return null;
  }

  const normalizedKey = parsed.private_key.replace(/\\n/g, '\n');

  const existingNamedApp = getApps().find((a) => a.name === KIWIFY_ADMIN_APP_NAME);
  if (existingNamedApp && cachedServiceAccountHash === jsonHash) {
    cachedAdminApp = existingNamedApp;
  } else {
    const appInstance =
      existingNamedApp ||
      getApps().find((a) => a.name === '[DEFAULT]' && cachedServiceAccountHash === jsonHash);
    cachedAdminApp =
      appInstance ||
      initializeApp(
        {
          credential: cert({
            projectId: parsed.project_id,
            clientEmail: parsed.client_email,
            privateKey: normalizedKey,
          }),
          projectId: parsed.project_id,
        },
        KIWIFY_ADMIN_APP_NAME
      );
  }

  const databaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
  cachedAdminDb =
    databaseId && databaseId !== '(default)'
      ? getFirestore(cachedAdminApp, databaseId)
      : getFirestore(cachedAdminApp);
  cachedServiceAccountHash = jsonHash;

  return cachedAdminDb;
}

export function createFirestoreKiwifyStore(adminDb: Firestore): KiwifyWebhookStore {
  return {
    async processEventAtomically({ eventKey, emailDocId, buildWrite }) {
      const eventRef = adminDb.collection(KIWIFY_EVENTS_COLLECTION).doc(eventKey);
      const entitlementRef = adminDb.collection(ENTITLEMENTS_COLLECTION).doc(emailDocId);

      try {
        return await adminDb.runTransaction(async (tx) => {
          const eventSnap = await tx.get(eventRef);
          if (eventSnap.exists) {
            return { duplicate: true, entitlement: null };
          }

          const existingEntSnap = await tx.get(entitlementRef);
          const existing = existingEntSnap.exists
            ? (existingEntSnap.data() as EntitlementRecord)
            : null;

          const { entitlement, eventRecord, ignoredReason } = buildWrite(existing);

          if (entitlement) {
            tx.set(entitlementRef, entitlement, { merge: false });
          }

          tx.create(eventRef, eventRecord);

          return {
            duplicate: false,
            ignoredReason,
            entitlement,
          };
        });
      } catch (err: unknown) {
        const code = (err as { code?: unknown })?.code;
        if (code === 6 || code === 'already-exists' || code === 'ALREADY_EXISTS') {
          return { duplicate: true, entitlement: null };
        }
        throw err;
      }
    },
  };
}

export async function handleKiwifyWebhookRequest(params: {
  rawBody: unknown;
  signatureQuery: unknown;
  envToken?: string;
  store?: KiwifyWebhookStore | null;
  now?: Date;
  logger?: Pick<typeof console, 'warn' | 'error'>;
}): Promise<KiwifyWebhookResult> {
  const logger = params.logger ?? console;
  const envToken = (params.envToken ?? process.env.KIWIFY_WEBHOOK_TOKEN ?? '').trim();

  if (!envToken) {
    return {
      statusCode: 503,
      body: { error: 'KIWIFY_WEBHOOK_TOKEN não configurado no servidor.' },
    };
  }

  const rawBodyBuf = Buffer.isBuffer(params.rawBody)
    ? params.rawBody
    : typeof params.rawBody === 'string'
    ? Buffer.from(params.rawBody, 'utf8')
    : null;

  const signature =
    typeof params.signatureQuery === 'string' ? params.signatureQuery : undefined;

  if (!rawBodyBuf || !verifyKiwifySignature(rawBodyBuf, signature, envToken)) {
    return {
      statusCode: 401,
      body: { error: 'Assinatura Kiwify inválida ou ausente.' },
    };
  }

  let payload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawBodyBuf.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { statusCode: 400, body: { error: 'Payload JSON inválido.' } };
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return { statusCode: 400, body: { error: 'Corpo JSON malformado.' } };
  }

  let activeStore: KiwifyWebhookStore | null = params.store ?? null;
  if (params.store === undefined) {
    const adminDb = getKiwifyAdminFirestore();
    if (!adminDb) {
      return {
        statusCode: 503,
        body: { error: 'FIREBASE_SERVICE_ACCOUNT_JSON não configurado ou inválido no servidor.' },
      };
    }
    activeStore = createFirestoreKiwifyStore(adminDb);
  } else if (!activeStore) {
    return {
      statusCode: 503,
      body: { error: 'FIREBASE_SERVICE_ACCOUNT_JSON não configurado ou inválido no servidor.' },
    };
  }

  const eventType = extractKiwifyEventType(payload);
  if (!eventType) {
    logger.warn('[Kiwify Webhook] Evento ignorado: tipo não reconhecido.');
    return {
      statusCode: 200,
      body: { ok: true, ignored: true, reason: 'unhandled_event' },
    };
  }

  const email = extractBuyerEmail(payload);
  if (!email) {
    return {
      statusCode: 400,
      body: { error: 'E-mail do comprador ausente ou inválido no payload.' },
    };
  }

  const { mapped: mappedPlan, rawPlanNames } = extractMappedPlan(payload);
  const orderId = extractOrderId(payload, rawBodyBuf);
  const payloadAccessUntil = extractAccessUntil(payload);
  const eventKey = buildIdempotencyKey(orderId, eventType);
  const nowIso = (params.now ?? new Date()).toISOString();

  if ((eventType === 'order_approved' || eventType === 'subscription_renewed') && !mappedPlan) {
    logger.warn('[Kiwify Webhook] Plano desconhecido; acesso não concedido.', {
      orderId,
      eventType,
      planNames: rawPlanNames,
    });
    return {
      statusCode: 200,
      body: { ok: true, ignored: true, reason: 'unknown_plan' },
    };
  }

  try {
    const result = await activeStore.processEventAtomically({
      eventKey,
      emailDocId: email,
      buildWrite: (existing) => {
        const { entitlement, ignoredReason } = computeNextEntitlement({
          existing,
          email,
          eventType,
          mappedPlan,
          payloadAccessUntil,
          orderId,
          nowIso,
        });

        if (ignoredReason) {
          logger.warn('[Kiwify Webhook] Evento sem plano mapeado nem assinatura existente.', {
            orderId,
            eventType,
            planNames: rawPlanNames,
          });
        }

        const eventRecord: KiwifyWebhookEventRecord = {
          eventKey,
          orderId,
          eventType,
          email,
          planLevel: entitlement?.planLevel ?? mappedPlan?.planLevel ?? null,
          billingCycle: entitlement?.billingCycle ?? mappedPlan?.billingCycle ?? null,
          processedAt: nowIso,
          source: 'kiwify',
        };

        return { entitlement, eventRecord, ignoredReason };
      },
    });

    if (result.duplicate) {
      return {
        statusCode: 200,
        body: { ok: true, duplicate: true, eventKey },
      };
    }

    if (result.ignoredReason) {
      return {
        statusCode: 200,
        body: { ok: true, ignored: true, reason: result.ignoredReason, eventKey },
      };
    }

    return {
      statusCode: 200,
      body: {
        ok: true,
        duplicate: false,
        eventKey,
        eventType,
        planLevel: result.entitlement?.planLevel ?? null,
        billingCycle: result.entitlement?.billingCycle ?? null,
        status: result.entitlement?.status ?? null,
        accessUntil: result.entitlement?.accessUntil ?? null,
      },
    };
  } catch (err: unknown) {
    logger.error('[Kiwify Webhook] Erro ao persistir entitlement:', err instanceof Error ? err.message : String(err));
    return {
      statusCode: 500,
      body: { error: 'Erro interno ao processar webhook da Kiwify.' },
    };
  }
}

// Keep getApp referenced cleanly for type soundness if needed
export { getApp };
