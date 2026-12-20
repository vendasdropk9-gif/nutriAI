import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  computeKiwifyHmacSha1,
  getKiwifyAdminFirestore,
  handleKiwifyWebhookRequest,
  isFirebaseAdminConfigured,
  mapKiwifyPlanName,
  verifyKiwifySignature,
  type KiwifyWebhookEventRecord,
  type KiwifyWebhookStore,
} from '../lib/kiwifyWebhook.server';
import kiwifyServerlessHandler from '../../api/kiwify-webhook';
import {
  type EntitlementRecord,
  getKiwifyCheckoutUrl,
  KIWIFY_CHECKOUT_LINKS,
  PLAN_AI_LIMITS,
  resolveEffectiveEntitlement,
} from '../lib/entitlements';

const TEST_TOKEN = 'test-kiwify-hmac-token-not-real';
const FIXED_NOW = new Date('2026-06-01T12:00:00.000Z');

function createInMemoryStore(): {
  store: KiwifyWebhookStore;
  entitlements: Map<string, EntitlementRecord>;
  events: Map<string, KiwifyWebhookEventRecord>;
} {
  const entitlements = new Map<string, EntitlementRecord>();
  const events = new Map<string, KiwifyWebhookEventRecord>();

  const store: KiwifyWebhookStore = {
    async processEventAtomically({ eventKey, emailDocId, buildWrite }) {
      if (events.has(eventKey)) {
        return { duplicate: true, entitlement: null };
      }

      const existing = entitlements.get(emailDocId) ?? null;
      const { entitlement, eventRecord, ignoredReason } = buildWrite(existing);

      if (entitlement) {
        entitlements.set(emailDocId, entitlement);
      }
      events.set(eventKey, eventRecord);

      return {
        duplicate: false,
        ignoredReason,
        entitlement,
      };
    },
  };

  return { store, entitlements, events };
}

function signPayload(payload: Record<string, unknown>, token = TEST_TOKEN) {
  const rawBody = Buffer.from(JSON.stringify(payload), 'utf8');
  const signature = computeKiwifyHmacSha1(rawBody, token);
  return { rawBody, signature };
}

describe('Kiwify checkout links & entitlement resolver', () => {
  it('exposes the exact 6 Kiwify checkout links', () => {
    expect(getKiwifyCheckoutUrl('essencial', 'monthly')).toBe('https://pay.kiwify.com.br/LTp1o1Z');
    expect(getKiwifyCheckoutUrl('pro', 'monthly')).toBe('https://pay.kiwify.com.br/chcBvox');
    expect(getKiwifyCheckoutUrl('elite', 'monthly')).toBe('https://pay.kiwify.com.br/pJ4i3D5');
    expect(getKiwifyCheckoutUrl('essencial', 'annual')).toBe('https://pay.kiwify.com.br/MsFfHV6');
    expect(getKiwifyCheckoutUrl('pro', 'annual')).toBe('https://pay.kiwify.com.br/val48ly');
    expect(getKiwifyCheckoutUrl('elite', 'annual')).toBe('https://pay.kiwify.com.br/qFTSyxE');
    expect(Object.keys(KIWIFY_CHECKOUT_LINKS)).toEqual(['essencial', 'pro', 'elite']);
  });

  it('fails closed to free when entitlement is missing, expired, refunded or chargeback', () => {
    const nowMs = Date.parse('2026-06-01T12:00:00.000Z');
    expect(resolveEffectiveEntitlement(null, nowMs).planLevel).toBe('free');
    expect(resolveEffectiveEntitlement(null, nowMs).isPaidActive).toBe(false);

    expect(
      resolveEffectiveEntitlement(
        {
          email: 'user@example.com',
          planLevel: 'pro',
          billingCycle: 'monthly',
          status: 'active',
          accessUntil: '2026-05-01T12:00:00.000Z',
          updatedAt: '2026-04-01T12:00:00.000Z',
          source: 'kiwify',
        },
        nowMs
      )
    ).toMatchObject({ planLevel: 'free', isPaidActive: false, status: 'expired' });

    expect(
      resolveEffectiveEntitlement(
        {
          email: 'user@example.com',
          planLevel: 'elite',
          billingCycle: 'annual',
          status: 'refunded',
          accessUntil: '2027-06-01T12:00:00.000Z',
          updatedAt: '2026-06-01T12:00:00.000Z',
          source: 'kiwify',
        },
        nowMs
      )
    ).toMatchObject({ planLevel: 'free', isPaidActive: false, status: 'refunded' });

    expect(
      resolveEffectiveEntitlement(
        {
          email: 'user@example.com',
          planLevel: 'pro',
          billingCycle: 'monthly',
          status: 'chargeback',
          accessUntil: '2026-07-01T12:00:00.000Z',
          updatedAt: '2026-06-01T12:00:00.000Z',
          source: 'kiwify',
        },
        nowMs
      )
    ).toMatchObject({ planLevel: 'free', isPaidActive: false, status: 'chargeback' });
  });

  it('keeps access active for canceled and late entitlements while accessUntil is in the future', () => {
    const nowMs = Date.parse('2026-06-01T12:00:00.000Z');
    const canceled = resolveEffectiveEntitlement(
      {
        email: 'user@example.com',
        planLevel: 'pro',
        billingCycle: 'monthly',
        status: 'canceled',
        accessUntil: '2026-06-25T12:00:00.000Z',
        updatedAt: '2026-06-01T12:00:00.000Z',
        source: 'kiwify',
      },
      nowMs
    );
    expect(canceled.planLevel).toBe('pro');
    expect(canceled.isPaidActive).toBe(true);
    expect(canceled.limits).toEqual(PLAN_AI_LIMITS.pro);

    const late = resolveEffectiveEntitlement(
      {
        email: 'user@example.com',
        planLevel: 'elite',
        billingCycle: 'annual',
        status: 'late',
        accessUntil: '2026-06-15T12:00:00.000Z',
        updatedAt: '2026-06-01T12:00:00.000Z',
        source: 'kiwify',
      },
      nowMs
    );
    expect(late.planLevel).toBe('elite');
    expect(late.isPaidActive).toBe(true);
    expect(late.limits.chefMaluMessagesPerMonth).toBe(300);
    expect(late.limits.plateAnalyzerPhotosPerMonth).toBe(200);
  });
});

describe('Kiwify plan mapping', () => {
  it('maps all 6 plans case-insensitively', () => {
    expect(mapKiwifyPlanName('NutriAI Essencial Mensal')).toEqual({
      planLevel: 'essencial',
      billingCycle: 'monthly',
      label: 'Essencial Mensal',
    });
    expect(mapKiwifyPlanName('PRO MENSAL')).toEqual({
      planLevel: 'pro',
      billingCycle: 'monthly',
      label: 'Pro Mensal',
    });
    expect(mapKiwifyPlanName('nutriai elite mensal')).toEqual({
      planLevel: 'elite',
      billingCycle: 'monthly',
      label: 'Elite Mensal',
    });
    expect(mapKiwifyPlanName('Plano Essencial Anual')).toEqual({
      planLevel: 'essencial',
      billingCycle: 'annual',
      label: 'Essencial Anual',
    });
    expect(mapKiwifyPlanName('NutriAI Pro — Anual')).toEqual({
      planLevel: 'pro',
      billingCycle: 'annual',
      label: 'Pro Anual',
    });
    expect(mapKiwifyPlanName('ELITE ANUAL')).toEqual({
      planLevel: 'elite',
      billingCycle: 'annual',
      label: 'Elite Anual',
    });
  });

  it('rejects unknown or ambiguous plan names', () => {
    expect(mapKiwifyPlanName('Curso de Receitas')).toBeNull();
    expect(mapKiwifyPlanName('NutriAI Pro')).toBeNull();
    expect(mapKiwifyPlanName('Essencial Pro Mensal')).toBeNull();
    expect(mapKiwifyPlanName('Pro Mensal Anual')).toBeNull();
    expect(mapKiwifyPlanName('')).toBeNull();
  });
});

describe('handleKiwifyWebhookRequest', () => {
  it('returns 503 when KIWIFY_WEBHOOK_TOKEN is not configured', async () => {
    const { store, entitlements } = createInMemoryStore();
    const { rawBody, signature } = signPayload({ webhook_event_type: 'order_approved' });

    const res = await handleKiwifyWebhookRequest({
      rawBody,
      signatureQuery: signature,
      envToken: '',
      store,
      now: FIXED_NOW,
    });

    expect(res.statusCode).toBe(503);
    expect(entitlements.size).toBe(0);
  });

  it('returns 401 when signature is missing or invalid without writing anything', async () => {
    const { store, entitlements, events } = createInMemoryStore();
    const { rawBody } = signPayload({
      webhook_event_type: 'order_approved',
      order_id: 'ord_bad_sig',
      Customer: { email: 'buyer@example.com' },
      Product: { product_name: 'NutriAI Pro Mensal' },
    });

    const missing = await handleKiwifyWebhookRequest({
      rawBody,
      signatureQuery: undefined,
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
    });
    expect(missing.statusCode).toBe(401);

    const wrong = await handleKiwifyWebhookRequest({
      rawBody,
      signatureQuery: 'a'.repeat(40),
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
    });
    expect(wrong.statusCode).toBe(401);

    expect(entitlements.size).toBe(0);
    expect(events.size).toBe(0);
  });

  it('returns 503 when Firebase Admin store is unavailable (missing service account JSON)', async () => {
    const { rawBody, signature } = signPayload({
      webhook_event_type: 'order_approved',
      order_id: 'ord_no_admin',
      Customer: { email: 'buyer@example.com' },
      Product: { product_name: 'NutriAI Pro Mensal' },
    });

    const res = await handleKiwifyWebhookRequest({
      rawBody,
      signatureQuery: signature,
      envToken: TEST_TOKEN,
      store: null,
      now: FIXED_NOW,
    });

    expect(res.statusCode).toBe(503);
  });

  it('approves purchase, normalizes email, maps plan, and enforces idempotency on duplicate delivery', async () => {
    const { store, entitlements, events } = createInMemoryStore();
    const payload = {
      webhook_event_type: 'order_approved',
      order_id: 'ORD-1001',
      Customer: { email: '  Buyer@Example.COM  ' },
      Subscription: {
        plan: { name: 'NutriAI Pro Anual' },
        customer_access: { access_until: '2027-06-01T12:00:00.000Z' },
      },
    };
    const { rawBody, signature } = signPayload(payload);

    const first = await handleKiwifyWebhookRequest({
      rawBody,
      signatureQuery: signature,
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
    });
    expect(first.statusCode).toBe(200);
    expect(first.body).toMatchObject({
      ok: true,
      duplicate: false,
      planLevel: 'pro',
      billingCycle: 'annual',
      status: 'active',
      accessUntil: '2027-06-01T12:00:00.000Z',
    });

    const saved = entitlements.get('buyer@example.com');
    expect(saved).toMatchObject({
      email: 'buyer@example.com',
      planLevel: 'pro',
      billingCycle: 'annual',
      status: 'active',
      source: 'kiwify',
    });
    expect(events.size).toBe(1);

    // Replay identical webhook event
    const second = await handleKiwifyWebhookRequest({
      rawBody,
      signatureQuery: signature,
      envToken: TEST_TOKEN,
      store,
      now: new Date('2026-06-02T12:00:00.000Z'),
    });
    expect(second.statusCode).toBe(200);
    expect(second.body).toMatchObject({ ok: true, duplicate: true });
    expect(events.size).toBe(1);
    expect(entitlements.get('buyer@example.com')?.updatedAt).toBe('2026-06-01T12:00:00.000Z');
  });

  it('logs and does not grant access for an unknown plan name', async () => {
    const { store, entitlements } = createInMemoryStore();
    const warnSpy = vi.fn();
    const payload = {
      webhook_event_type: 'order_approved',
      order_id: 'ORD-UNKNOWN',
      Customer: { email: 'buyer@example.com' },
      Product: { product_name: 'Ebook Avulso' },
    };
    const { rawBody, signature } = signPayload(payload);

    const res = await handleKiwifyWebhookRequest({
      rawBody,
      signatureQuery: signature,
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
      logger: { warn: warnSpy, error: vi.fn() },
    });

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, ignored: true, reason: 'unknown_plan' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(entitlements.size).toBe(0);
  });

  it('keeps access until end of paid cycle on subscription_canceled and subscription_late', async () => {
    const { store, entitlements } = createInMemoryStore();
    const accessUntil = '2026-07-15T12:00:00.000Z';

    // Initial approval
    const approve = signPayload({
      webhook_event_type: 'order_approved',
      order_id: 'ORD-2001',
      Customer: { email: 'member@example.com' },
      Subscription: {
        plan: { name: 'NutriAI Elite Mensal' },
        customer_access: { access_until: accessUntil },
      },
    });
    await handleKiwifyWebhookRequest({
      rawBody: approve.rawBody,
      signatureQuery: approve.signature,
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
    });

    // Late payment keeps accessUntil
    const late = signPayload({
      webhook_event_type: 'subscription_late',
      order_id: 'ORD-2001',
      Customer: { email: 'member@example.com' },
      Product: { product_name: 'NutriAI Elite Mensal' },
    });
    const lateRes = await handleKiwifyWebhookRequest({
      rawBody: late.rawBody,
      signatureQuery: late.signature,
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
    });
    expect(lateRes.statusCode).toBe(200);
    expect(entitlements.get('member@example.com')).toMatchObject({
      status: 'late',
      accessUntil,
      planLevel: 'elite',
    });

    // Cancellation keeps access until accessUntil
    const cancel = signPayload({
      webhook_event_type: 'subscription_canceled',
      order_id: 'ORD-2001',
      Customer: { email: 'member@example.com' },
      Subscription: {
        plan: { name: 'NutriAI Elite Mensal' },
        customer_access: { access_until: accessUntil },
      },
    });
    const cancelRes = await handleKiwifyWebhookRequest({
      rawBody: cancel.rawBody,
      signatureQuery: cancel.signature,
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(entitlements.get('member@example.com')).toMatchObject({
      status: 'canceled',
      accessUntil,
      planLevel: 'elite',
    });

    const effective = resolveEffectiveEntitlement(
      entitlements.get('member@example.com'),
      Date.parse('2026-06-20T12:00:00.000Z')
    );
    expect(effective.isPaidActive).toBe(true);
    expect(effective.planLevel).toBe('elite');
  });

  it('cuts access immediately on refund and chargeback', async () => {
    const { store, entitlements } = createInMemoryStore();

    const approve = signPayload({
      webhook_event_type: 'order_approved',
      order_id: 'ORD-3001',
      Customer: { email: 'refund@example.com' },
      Subscription: {
        plan: { name: 'NutriAI Essencial Mensal' },
        customer_access: { access_until: '2026-07-01T12:00:00.000Z' },
      },
    });
    await handleKiwifyWebhookRequest({
      rawBody: approve.rawBody,
      signatureQuery: approve.signature,
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
    });

    const refund = signPayload({
      event: 'order_refunded',
      order_id: 'ORD-3001',
      Customer: { email: 'refund@example.com' },
      Product: { product_name: 'NutriAI Essencial Mensal' },
    });
    const refundRes = await handleKiwifyWebhookRequest({
      rawBody: refund.rawBody,
      signatureQuery: refund.signature,
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
    });
    expect(refundRes.statusCode).toBe(200);
    expect(entitlements.get('refund@example.com')).toMatchObject({
      status: 'refunded',
      accessUntil: null,
    });
    expect(
      resolveEffectiveEntitlement(entitlements.get('refund@example.com'), FIXED_NOW.getTime())
        .isPaidActive
    ).toBe(false);

    // Chargeback also cuts access immediately
    const approve2 = signPayload({
      webhook_event_type: 'order_approved',
      order_id: 'ORD-3002',
      Customer: { email: 'cb@example.com' },
      Subscription: {
        plan: { name: 'NutriAI Pro Mensal' },
        customer_access: { access_until: '2026-07-01T12:00:00.000Z' },
      },
    });
    await handleKiwifyWebhookRequest({
      rawBody: approve2.rawBody,
      signatureQuery: approve2.signature,
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
    });

    const chargeback = signPayload({
      order_status: 'chargeback',
      order_id: 'ORD-3002',
      Customer: { email: 'cb@example.com' },
      Product: { product_name: 'NutriAI Pro Mensal' },
    });
    const cbRes = await handleKiwifyWebhookRequest({
      rawBody: chargeback.rawBody,
      signatureQuery: chargeback.signature,
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
    });
    expect(cbRes.statusCode).toBe(200);
    expect(entitlements.get('cb@example.com')).toMatchObject({
      status: 'chargeback',
      accessUntil: null,
    });
    expect(
      resolveEffectiveEntitlement(entitlements.get('cb@example.com'), FIXED_NOW.getTime())
        .isPaidActive
    ).toBe(false);
  });
});

describe('Kiwify webhook robustness & serverless handler', () => {
  const originalServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const originalToken = process.env.KIWIFY_WEBHOOK_TOKEN;

  afterEach(() => {
    if (originalServiceAccount === undefined) {
      delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    } else {
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON = originalServiceAccount;
    }
    if (originalToken === undefined) {
      delete process.env.KIWIFY_WEBHOOK_TOKEN;
    } else {
      process.env.KIWIFY_WEBHOOK_TOKEN = originalToken;
    }
  });

  it('returns 401 on POST without signature (even empty or without token) and writes nothing', async () => {
    const { store, entitlements, events } = createInMemoryStore();

    for (const rawBody of [Buffer.alloc(0), '', undefined, {}]) {
      const res = await handleKiwifyWebhookRequest({
        rawBody,
        signatureQuery: undefined,
        envToken: TEST_TOKEN,
        store,
        now: FIXED_NOW,
      });
      expect(res.statusCode).toBe(401);
      expect(typeof res.body.error).toBe('string');
    }

    // Even when KIWIFY_WEBHOOK_TOKEN is unset, missing signature returns 401 cleanly
    const noTokenNoSig = await handleKiwifyWebhookRequest({
      rawBody: Buffer.alloc(0),
      signatureQuery: undefined,
      envToken: '',
      store,
      now: FIXED_NOW,
    });
    expect(noTokenNoSig.statusCode).toBe(401);

    // Empty body WITH a signature still returns 400
    const emptyWithSig = await handleKiwifyWebhookRequest({
      rawBody: Buffer.alloc(0),
      signatureQuery: 'a'.repeat(40),
      envToken: TEST_TOKEN,
      store,
      now: FIXED_NOW,
    });
    expect(emptyWithSig.statusCode).toBe(400);

    expect(entitlements.size).toBe(0);
    expect(events.size).toBe(0);
  });

  it('returns 400 on invalid or non-object JSON payload with valid signature', async () => {
    const { store, entitlements, events } = createInMemoryStore();

    for (const rawStr of ['{invalid-json', 'null', '[1,2,3]', '"string"']) {
      const rawBody = Buffer.from(rawStr, 'utf8');
      const signature = computeKiwifyHmacSha1(rawBody, TEST_TOKEN);

      const res = await handleKiwifyWebhookRequest({
        rawBody,
        signatureQuery: signature,
        envToken: TEST_TOKEN,
        store,
        now: FIXED_NOW,
      });
      expect(res.statusCode).toBe(400);
      expect(typeof res.body.error).toBe('string');
    }

    expect(entitlements.size).toBe(0);
    expect(events.size).toBe(0);
  });

  it('never throws in verifyKiwifySignature on mismatched lengths or malformed inputs', () => {
    const body = Buffer.from('{"test":true}', 'utf8');
    expect(verifyKiwifySignature(body, '', TEST_TOKEN)).toBe(false);
    expect(verifyKiwifySignature(body, 'abc', TEST_TOKEN)).toBe(false);
    expect(verifyKiwifySignature(body, 'a'.repeat(39), TEST_TOKEN)).toBe(false);
    expect(verifyKiwifySignature(body, 'a'.repeat(41), TEST_TOKEN)).toBe(false);
    expect(verifyKiwifySignature(body, 'z'.repeat(40), TEST_TOKEN)).toBe(false);
    expect(verifyKiwifySignature(body, null, TEST_TOKEN)).toBe(false);
    expect(verifyKiwifySignature(Buffer.alloc(0), 'a'.repeat(40), TEST_TOKEN)).toBe(false);
  });

  it('returns controlled 503 when FIREBASE_SERVICE_ACCOUNT_JSON is invalid and never leaks secrets', async () => {
    const errorSpy = vi.fn();
    const logger = { warn: vi.fn(), error: errorSpy };
    const fakeSecretMarker = 'SUPER_FAKE_PRIVATE_KEY_MARKER_DO_NOT_LOG';
    const invalidValues = [
      '',
      'not-json-' + fakeSecretMarker,
      'null',
      '[]',
      JSON.stringify({ project_id: 'demo', client_email: 'a@b.c' }),
      JSON.stringify({
        project_id: 'demo-project',
        client_email: 'bot@demo-project.iam.gserviceaccount.com',
        private_key: `-----BEGIN PRIVATE KEY-----\n${fakeSecretMarker}\n-----END PRIVATE KEY-----\n`,
      }),
    ];

    const { rawBody, signature } = signPayload({
      webhook_event_type: 'order_approved',
      order_id: 'ord_bad_sa',
      Customer: { email: 'buyer@example.com' },
      Product: { product_name: 'NutriAI Pro Mensal' },
    });

    for (const badValue of invalidValues) {
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON = badValue;

      if (badValue !== invalidValues[invalidValues.length - 1]) {
        expect(isFirebaseAdminConfigured()).toBe(false);
      }
      expect(getKiwifyAdminFirestore(logger)).toBeNull();

      const res = await handleKiwifyWebhookRequest({
        rawBody,
        signatureQuery: signature,
        envToken: TEST_TOKEN,
        now: FIXED_NOW,
        logger,
      });

      expect(res.statusCode).toBe(503);
      expect(JSON.stringify(res.body)).not.toContain(fakeSecretMarker);
    }

    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(fakeSecretMarker);
  });

  it('returns controlled 500 JSON without stack or secret when store throws unexpectedly', async () => {
    const errorSpy = vi.fn();
    const secretDetail = 'internal-secret-db-token-123';
    const failingStore: KiwifyWebhookStore = {
      async processEventAtomically() {
        const err = new Error(`DB crash with ${secretDetail}`);
        err.name = 'SimulatedDbError';
        throw err;
      },
    };

    const { rawBody, signature } = signPayload({
      webhook_event_type: 'order_approved',
      order_id: 'ord_crash',
      Customer: { email: 'buyer@example.com' },
      Product: { product_name: 'NutriAI Pro Mensal' },
    });

    const res = await handleKiwifyWebhookRequest({
      rawBody,
      signatureQuery: signature,
      envToken: TEST_TOKEN,
      store: failingStore,
      now: FIXED_NOW,
      logger: { warn: vi.fn(), error: errorSpy },
    });

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Erro interno ao processar webhook da Kiwify.' });
    expect(JSON.stringify(res.body)).not.toContain(secretDetail);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(secretDetail);
  });

  it('handles requests cleanly in the Vercel serverless handler (405, 503, 400, 401)', async () => {
    function createMockRes() {
      const headers = new Map<string, string>();
      let statusCode = 0;
      let jsonBody: unknown = null;
      return {
        setHeader(k: string, v: string) {
          headers.set(k, v);
        },
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(payload: unknown) {
          jsonBody = payload;
          return this;
        },
        get result() {
          return { statusCode, jsonBody, headers };
        },
      };
    }

    // Non-POST rejected cleanly
    const getRes = createMockRes();
    await kiwifyServerlessHandler({ method: 'GET', url: '/api/kiwify-webhook' }, getRes);
    expect(getRes.result.statusCode).toBe(405);
    expect(getRes.result.headers.get('Allow')).toBe('POST');

    // Missing signature without token -> 401 (never 500, no Firebase Admin init)
    delete process.env.KIWIFY_WEBHOOK_TOKEN;
    const noSigRes = createMockRes();
    await kiwifyServerlessHandler(
      { method: 'POST', url: '/api/kiwify-webhook', body: Buffer.alloc(0) },
      noSigRes
    );
    expect(noSigRes.result.statusCode).toBe(401);

    // Signature present without token -> 503
    const noTokenRes = createMockRes();
    await kiwifyServerlessHandler(
      { method: 'POST', url: '/api/kiwify-webhook?signature=deadbeef', body: Buffer.alloc(0) },
      noTokenRes
    );
    expect(noTokenRes.result.statusCode).toBe(503);

    // Token present, empty body WITH signature -> 400
    process.env.KIWIFY_WEBHOOK_TOKEN = TEST_TOKEN;
    const emptyRes = createMockRes();
    await kiwifyServerlessHandler(
      { method: 'POST', url: '/api/kiwify-webhook?signature=deadbeef', body: Buffer.alloc(0) },
      emptyRes
    );
    expect(emptyRes.result.statusCode).toBe(400);

    // Token present, non-empty body with wrong signature -> 401
    const badSigRes = createMockRes();
    await kiwifyServerlessHandler(
      {
        method: 'POST',
        url: '/api/kiwify-webhook?signature=deadbeef',
        body: Buffer.from('{"hello":"world"}', 'utf8'),
      },
      badSigRes
    );
    expect(badSigRes.result.statusCode).toBe(401);
  });
});

