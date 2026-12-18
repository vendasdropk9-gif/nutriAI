import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  resolvePlanPricing,
  resolveSafeAppOrigin,
  createCardCheckoutSession,
  createPixPayment,
  verifyCheckoutStatus,
  processStripeWebhook,
  clearGatewayCachesForTest,
  GatewayAuthError,
  GatewayConfigError,
  GatewayValidationError,
} from '../lib/stripePaymentGateway';

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: {
    currentUser: {
      uid: 'uid-real-001',
      email: 'vip@nutriai.app',
      displayName: 'Maria Silva',
      getIdToken: vi.fn().mockResolvedValue('firebase-real-id-token'),
    } as any,
  },
}));

vi.mock('../lib/firebase', () => ({
  auth: mockAuth,
  db: null,
}));

vi.mock('../lib/speech', () => ({
  speak: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../contexts/LanguageContext', () => ({
  useTranslation: () => ({
    t: (_k: string, fallback?: string) => fallback || _k,
  }),
}));

import { CheckoutModal } from '../components/CheckoutModal';

describe('StripePaymentGateway (Server Logic)', () => {
  beforeEach(() => {
    clearGatewayCachesForTest();
  });

  it('resolves authoritative server-side BRL pricing for premium and pro plans', () => {
    expect(resolvePlanPricing('premium', 'monthly')).toMatchObject({
      amountCents: 3490,
      amountBrl: 34.9,
      interval: 'month',
    });
    expect(resolvePlanPricing('premium', 'annual')).toMatchObject({
      amountCents: 29700,
      amountBrl: 297,
      interval: 'year',
    });
    expect(resolvePlanPricing('pro', 'monthly')).toMatchObject({
      amountCents: 5990,
      amountBrl: 59.9,
      interval: 'month',
    });
    expect(resolvePlanPricing('pro', 'annual')).toMatchObject({
      amountCents: 49700,
      amountBrl: 497,
      interval: 'year',
    });
    expect(resolvePlanPricing('invalid', 'annual')).toBeNull();
  });

  it('rejects non-http(s) origin URLs cleanly when resolving app origin', () => {
    const prevAppUrl = process.env.APP_URL;
    delete process.env.APP_URL;
    expect(resolveSafeAppOrigin('javascript:alert(1)', 'nutri.example.com', 'https')).toBe(
      'https://nutri.example.com'
    );
    expect(resolveSafeAppOrigin('https://app.nutriai.com/path?x=1')).toBe(
      'https://app.nutriai.com'
    );
    if (prevAppUrl) process.env.APP_URL = prevAppUrl;
  });

  it('creates a real Stripe Checkout subscription session and verifies ownership/status', async () => {
    const fakeStripe: any = {
      customers: {
        list: vi.fn().mockResolvedValue({ data: [] }),
        create: vi.fn().mockResolvedValue({ id: 'cus_test_123' }),
      },
      checkout: {
        sessions: {
          create: vi.fn().mockResolvedValue({
            id: 'cs_test_session_123',
            url: 'https://checkout.stripe.com/c/pay/cs_test_session_123',
          }),
          retrieve: vi.fn().mockResolvedValue({
            id: 'cs_test_session_123',
            client_reference_id: 'uid-real-001',
            payment_status: 'paid',
            amount_total: 29700,
            customer: 'cus_test_123',
            metadata: {
              firebaseUid: 'uid-real-001',
              planId: 'premium',
              billingCycle: 'annual',
            },
            subscription: {
              id: 'sub_test_123',
              status: 'active',
              current_period_end: Math.floor(Date.now() / 1000) + 86400 * 365,
            },
          }),
        },
      },
    };

    const created = await createCardCheckoutSession({
      stripe: fakeStripe,
      caller: { uid: 'uid-real-001', email: 'vip@nutriai.app', displayName: 'Maria Silva' },
      planId: 'premium',
      billingCycle: 'annual',
      appOrigin: 'https://nutriai.app',
    });

    expect(created.sessionId).toBe('cs_test_session_123');
    expect(created.checkoutUrl).toContain('checkout.stripe.com');
    expect(created.amount).toBe(297);

    // Ownership guard blocks other users
    await expect(
      verifyCheckoutStatus({
        stripe: fakeStripe,
        txid: 'cs_test_session_123',
        caller: { uid: 'uid-attacker-999', email: 'other@nutriai.app' },
      })
    ).rejects.toBeInstanceOf(GatewayAuthError);

    // Owner gets live verified active subscription
    const verified = await verifyCheckoutStatus({
      stripe: fakeStripe,
      txid: 'cs_test_session_123',
      caller: { uid: 'uid-real-001', email: 'vip@nutriai.app' },
    });

    expect(verified.verified).toBe(true);
    expect(verified.status).toBe('active');
    expect(verified.stripeSubscriptionId).toBe('sub_test_123');
  });

  it('creates a real Stripe PIX PaymentIntent and verifies payment completion', async () => {
    const fakeStripe: any = {
      customers: {
        list: vi.fn().mockResolvedValue({
          data: [{ id: 'cus_pix_1', metadata: { firebaseUid: 'uid-real-001' } }],
        }),
      },
      paymentIntents: {
        create: vi.fn().mockResolvedValue({
          id: 'pi_pix_abc123',
          status: 'requires_action',
          amount: 49700,
          customer: 'cus_pix_1',
          next_action: {
            pix_display_qr_code: {
              data: '00020126580014br.gov.bcb.pixSTRIPE123',
              image_url_png: 'https://stripe.com/qr/pi_pix_abc123.png',
              expires_at: Math.floor(Date.now() / 1000) + 900,
            },
          },
        }),
        retrieve: vi.fn().mockResolvedValue({
          id: 'pi_pix_abc123',
          status: 'succeeded',
          amount: 49700,
          customer: 'cus_pix_1',
          metadata: {
            firebaseUid: 'uid-real-001',
            planId: 'pro',
            billingCycle: 'annual',
          },
        }),
      },
    };

    const pix = await createPixPayment({
      stripe: fakeStripe,
      caller: { uid: 'uid-real-001', email: 'vip@nutriai.app' },
      planId: 'pro',
      billingCycle: 'annual',
    });

    expect(pix.txid).toBe('pi_pix_abc123');
    expect(pix.pixCode).toBe('00020126580014br.gov.bcb.pixSTRIPE123');
    expect(pix.qrCodeUrl).toBe('https://stripe.com/qr/pi_pix_abc123.png');

    const status = await verifyCheckoutStatus({
      stripe: fakeStripe,
      txid: 'pi_pix_abc123',
      caller: { uid: 'uid-real-001', email: 'vip@nutriai.app' },
    });

    expect(status.verified).toBe(true);
    expect(status.status).toBe('active');
    expect(status.planId).toBe('pro');
  });

  it('validates webhook signatures and rejects missing signatures', () => {
    const fakeStripe: any = {
      webhooks: {
        constructEvent: vi.fn().mockReturnValue({
          type: 'payment_intent.succeeded',
          data: {
            object: {
              id: 'pi_webhook_777',
              amount: 29700,
              customer: 'cus_777',
              metadata: {
                firebaseUid: 'uid-real-001',
                planId: 'premium',
                billingCycle: 'annual',
              },
            },
          },
        }),
      },
    };

    expect(() =>
      processStripeWebhook({
        stripe: fakeStripe,
        rawBody: '{}',
        signature: undefined,
        webhookSecret: 'whsec_test_123',
      })
    ).toThrow(GatewayValidationError);

    expect(() =>
      processStripeWebhook({
        stripe: fakeStripe,
        rawBody: '{}',
        signature: 't=1,v1=sig',
        webhookSecret: '',
      })
    ).toThrow(GatewayConfigError);

    const res = processStripeWebhook({
      stripe: fakeStripe,
      rawBody: Buffer.from('{}'),
      signature: 't=1,v1=valid',
      webhookSecret: 'whsec_test_123',
    });

    expect(res).toEqual({
      received: true,
      eventType: 'payment_intent.succeeded',
      updatedTxId: 'pi_webhook_777',
    });
  });
});

describe('CheckoutModal (Real Stripe Integration UI)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.currentUser = {
      uid: 'uid-real-001',
      email: 'vip@nutriai.app',
      displayName: 'Maria Silva',
      getIdToken: vi.fn().mockResolvedValue('firebase-real-id-token'),
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  const samplePlan = {
    id: 'premium',
    name: 'NutriAI Premium',
    description: 'Plano completo',
    price: { monthly: 34.9, annual: 297 },
  };

  it('loads real Stripe PIX QR code and activates subscription only after server verification', async () => {
    const onSuccess = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/checkout/config')) {
        return new Response(JSON.stringify({ configured: true, provider: 'stripe' }), { status: 200 });
      }
      if (url.includes('/api/checkout/pix')) {
        return new Response(
          JSON.stringify({
            success: true,
            txid: 'pi_live_pix_999',
            amount: 297,
            pixCode: '000201STRIPE_REAL_PIX_PAYLOAD',
            qrCodeUrl: 'https://stripe.com/qr/pi_live_pix_999.png',
            expiresInSeconds: 900,
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/checkout/status/pi_live_pix_999')) {
        return new Response(
          JSON.stringify({
            success: true,
            txid: 'pi_live_pix_999',
            provider: 'stripe',
            paymentMethod: 'pix',
            planId: 'premium',
            billingCycle: 'annual',
            amountBrl: 297,
            currency: 'brl',
            status: 'active',
            verified: true,
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    }) as any;

    render(
      <CheckoutModal
        isOpen={true}
        onClose={onClose}
        plan={samplePlan}
        billingCycle="annual"
        userEmail="vip@nutriai.app"
        userName="Maria Silva"
        onSuccess={onSuccess}
      />
    );

    const pixInput = await screen.findByDisplayValue('000201STRIPE_REAL_PIX_PAYLOAD');
    expect(pixInput).toBeTruthy();

    const verifyBtn = screen.getByRole('button', { name: /Já fiz o PIX/i });
    await act(async () => {
      fireEvent.click(verifyBtn);
    });

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(
        'premium',
        'annual',
        expect.objectContaining({
          txid: 'pi_live_pix_999',
          provider: 'stripe',
          paymentMethod: 'pix',
          status: 'active',
        })
      );
    });
    expect(screen.getByText('Assinatura Ativada!')).toBeTruthy();
  });

  it('creates a real Stripe Checkout Session link for credit card subscriptions without collecting raw PAN/CVV', async () => {
    const onSuccess = vi.fn();
    const onClose = vi.fn();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/checkout/config')) {
        return new Response(JSON.stringify({ configured: true, provider: 'stripe' }), { status: 200 });
      }
      if (url.includes('/api/checkout/pix')) {
        return new Response(
          JSON.stringify({
            success: true,
            txid: 'pi_temp',
            pixCode: '000201TEMP',
            qrCodeUrl: 'https://stripe.com/qr/temp.png',
            expiresInSeconds: 900,
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/checkout/card')) {
        return new Response(
          JSON.stringify({
            success: true,
            sessionId: 'cs_live_card_123',
            checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_live_card_123',
            amount: 297,
            planId: 'premium',
            billingCycle: 'annual',
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    }) as any;

    render(
      <CheckoutModal
        isOpen={true}
        onClose={onClose}
        plan={samplePlan}
        billingCycle="annual"
        userEmail="vip@nutriai.app"
        userName="Maria Silva"
        onSuccess={onSuccess}
      />
    );

    const cardTab = screen.getByRole('button', { name: /Cartão de Crédito/i });
    fireEvent.click(cardTab);

    // Raw CVV / card PAN fields must not be rendered in client form
    expect(screen.queryByPlaceholderText(/0000 0000/i)).toBeNull();

    const startCheckoutBtn = await screen.findByRole('button', {
      name: /Continuar para Pagamento Seguro/i,
    });
    await act(async () => {
      fireEvent.click(startCheckoutBtn);
    });

    const stripeLink = await screen.findByRole('link', { name: /Abrir Checkout Seguro Stripe/i });
    expect(stripeLink.getAttribute('href')).toBe('https://checkout.stripe.com/c/pay/cs_live_card_123');
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('shows clear warning when user is in guest mode or not authenticated', async () => {
    mockAuth.currentUser = {
      uid: 'guest-test-user-nutri-ai',
      getIdToken: vi.fn().mockResolvedValue('mock-guest-token'),
    };

    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ configured: true }), { status: 200 })
    ) as any;

    render(
      <CheckoutModal
        isOpen={true}
        onClose={vi.fn()}
        plan={samplePlan}
        billingCycle="annual"
        onSuccess={vi.fn()}
      />
    );

    expect(
      await screen.findByText(/Faça login com sua conta Google ou e-mail antes de gerar/i)
    ).toBeTruthy();
  });
});
