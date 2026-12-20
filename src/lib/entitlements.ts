export type PaidPlanLevel = 'essencial' | 'pro' | 'elite';
export type EffectivePlanLevel = 'free' | PaidPlanLevel;
export type BillingCycle = 'monthly' | 'annual';
export type EntitlementStatus =
  | 'active'
  | 'late'
  | 'canceled'
  | 'refunded'
  | 'chargeback'
  | 'revoked';

export interface KiwifyCheckoutLinks {
  monthly: string;
  annual: string;
}

export const KIWIFY_CHECKOUT_LINKS: Record<PaidPlanLevel, KiwifyCheckoutLinks> = {
  essencial: {
    monthly: 'https://pay.kiwify.com.br/LTp1o1Z',
    annual: 'https://pay.kiwify.com.br/MsFfHV6',
  },
  pro: {
    monthly: 'https://pay.kiwify.com.br/chcBvox',
    annual: 'https://pay.kiwify.com.br/val48ly',
  },
  elite: {
    monthly: 'https://pay.kiwify.com.br/pJ4i3D5',
    annual: 'https://pay.kiwify.com.br/qFTSyxE',
  },
};

export interface PlanAiLimits {
  isPaid: boolean;
  label: string;
  mealPlanAdjustmentsPerMonth: number;
  chefMaluMessagesPerMonth: number;
  plateAnalyzerPhotosPerMonth: number;
  hasChefMalu: boolean;
  hasPlateAnalyzer: boolean;
  hasWeeklyAdjustments: boolean;
  hasChallenges: boolean;
  hasEvolutionReports: boolean;
  hasPrioritySupport: boolean;
}

export const PLAN_AI_LIMITS: Record<EffectivePlanLevel, PlanAiLimits> = {
  free: {
    isPaid: false,
    label: 'Gratuito',
    mealPlanAdjustmentsPerMonth: 0,
    chefMaluMessagesPerMonth: 0,
    plateAnalyzerPhotosPerMonth: 0,
    hasChefMalu: false,
    hasPlateAnalyzer: false,
    hasWeeklyAdjustments: false,
    hasChallenges: false,
    hasEvolutionReports: false,
    hasPrioritySupport: false,
  },
  essencial: {
    isPaid: true,
    label: 'Essencial',
    mealPlanAdjustmentsPerMonth: 4,
    chefMaluMessagesPerMonth: 0,
    plateAnalyzerPhotosPerMonth: 0,
    hasChefMalu: false,
    hasPlateAnalyzer: false,
    hasWeeklyAdjustments: false,
    hasChallenges: false,
    hasEvolutionReports: false,
    hasPrioritySupport: false,
  },
  pro: {
    isPaid: true,
    label: 'Pro',
    mealPlanAdjustmentsPerMonth: 4,
    chefMaluMessagesPerMonth: 100,
    plateAnalyzerPhotosPerMonth: 60,
    hasChefMalu: true,
    hasPlateAnalyzer: true,
    hasWeeklyAdjustments: true,
    hasChallenges: true,
    hasEvolutionReports: false,
    hasPrioritySupport: false,
  },
  elite: {
    isPaid: true,
    label: 'Elite',
    mealPlanAdjustmentsPerMonth: 12,
    chefMaluMessagesPerMonth: 300,
    plateAnalyzerPhotosPerMonth: 200,
    hasChefMalu: true,
    hasPlateAnalyzer: true,
    hasWeeklyAdjustments: true,
    hasChallenges: true,
    hasEvolutionReports: true,
    hasPrioritySupport: true,
  },
};

export interface EntitlementRecord {
  email: string;
  planLevel: PaidPlanLevel;
  billingCycle: BillingCycle;
  status: EntitlementStatus;
  accessUntil: string | null;
  updatedAt: string;
  source: 'kiwify';
  orderId?: string | null;
  lastEventType?: string | null;
  lastEventAt?: string | null;
}

export interface EffectiveEntitlement {
  planLevel: EffectivePlanLevel;
  billingCycle: BillingCycle | null;
  status: EntitlementStatus | 'none' | 'expired';
  accessUntil: string | null;
  isPaidActive: boolean;
  limits: PlanAiLimits;
  source: 'kiwify' | null;
}

export function normalizeEntitlementEmail(email: string | null | undefined): string {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

export function isValidEntitlementEmail(email: string): boolean {
  if (!email || email.length > 254 || email.includes('/')) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function getKiwifyCheckoutUrl(planId: PaidPlanLevel, cycle: BillingCycle): string {
  return KIWIFY_CHECKOUT_LINKS[planId][cycle];
}

export function isPaidPlanLevel(value: unknown): value is PaidPlanLevel {
  return value === 'essencial' || value === 'pro' || value === 'elite';
}

export function isBillingCycle(value: unknown): value is BillingCycle {
  return value === 'monthly' || value === 'annual';
}

const ACCESS_ALLOWING_STATUSES: ReadonlySet<string> = new Set([
  'active',
  'late',
  'canceled',
]);

export function resolveEffectiveEntitlement(
  record: Partial<EntitlementRecord> | null | undefined,
  nowMs: number = Date.now()
): EffectiveEntitlement {
  const freeResult: EffectiveEntitlement = {
    planLevel: 'free',
    billingCycle: null,
    status: 'none',
    accessUntil: null,
    isPaidActive: false,
    limits: PLAN_AI_LIMITS.free,
    source: null,
  };

  if (!record || typeof record !== 'object') {
    return freeResult;
  }

  const rawStatus = String(record.status || '').toLowerCase() as EntitlementStatus;
  if (rawStatus === 'refunded' || rawStatus === 'chargeback' || rawStatus === 'revoked') {
    return {
      ...freeResult,
      status: rawStatus,
      source: record.source === 'kiwify' ? 'kiwify' : null,
    };
  }

  if (!ACCESS_ALLOWING_STATUSES.has(rawStatus) || !isPaidPlanLevel(record.planLevel)) {
    return freeResult;
  }

  const accessUntil = typeof record.accessUntil === 'string' && record.accessUntil.trim()
    ? record.accessUntil.trim()
    : null;

  if (!accessUntil) {
    return {
      ...freeResult,
      status: 'expired',
      source: record.source === 'kiwify' ? 'kiwify' : null,
    };
  }

  const accessUntilMs = Date.parse(accessUntil);
  if (!Number.isFinite(accessUntilMs) || accessUntilMs <= nowMs) {
    return {
      ...freeResult,
      status: 'expired',
      accessUntil,
      source: record.source === 'kiwify' ? 'kiwify' : null,
    };
  }

  const billingCycle = isBillingCycle(record.billingCycle) ? record.billingCycle : null;

  return {
    planLevel: record.planLevel,
    billingCycle,
    status: rawStatus,
    accessUntil,
    isPaidActive: true,
    limits: PLAN_AI_LIMITS[record.planLevel],
    source: record.source === 'kiwify' ? 'kiwify' : null,
  };
}

export function formatEntitlementDateBr(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return null;
  }
}

export function getCurrentMonthUsageKey(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}
