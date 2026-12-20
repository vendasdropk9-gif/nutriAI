import { doc as fsDoc, getDoc as fsGetDoc, getDocFromServer as fsGetDocFromServer } from 'firebase/firestore';
import { db } from './firebase';
import {
  type EffectiveEntitlement,
  type EntitlementRecord,
  getCurrentMonthUsageKey,
  isValidEntitlementEmail,
  normalizeEntitlementEmail,
  resolveEffectiveEntitlement,
} from './entitlements';

export type AiQuotaFeature = 'chef_malu' | 'plate_analyzer' | 'meal_plan_adjust';

export const ENTITLEMENTS_COLLECTION_CLIENT = 'entitlements';

/**
 * Fetches the authenticated user's own entitlement document directly from Firestore.
 * Fails closed to 'free' when email is unverified, missing, expired, revoked, or unreadable.
 * Never reads from or writes to localStorage so entitlement cannot be spoofed client-side.
 */
export async function fetchUserEntitlement(params: {
  email: string | null | undefined;
  emailVerified?: boolean | null;
}): Promise<EffectiveEntitlement> {
  if (!params.emailVerified) {
    return resolveEffectiveEntitlement(null);
  }

  const normalizedEmail = normalizeEntitlementEmail(params.email);
  if (!isValidEntitlementEmail(normalizedEmail)) {
    return resolveEffectiveEntitlement(null);
  }

  try {
    const ref = fsDoc(db, ENTITLEMENTS_COLLECTION_CLIENT, normalizedEmail);
    let snap;
    try {
      snap = await fsGetDocFromServer(ref);
    } catch {
      // Fallback to Firestore SDK cached read (still backed by authenticated server rules)
      snap = await fsGetDoc(ref);
    }

    if (!snap.exists()) {
      return resolveEffectiveEntitlement(null);
    }

    const data = snap.data() as Partial<EntitlementRecord>;
    // Ensure document email matches the authenticated user's email
    if (data.email && normalizeEntitlementEmail(data.email) !== normalizedEmail) {
      return resolveEffectiveEntitlement(null);
    }

    return resolveEffectiveEntitlement(data);
  } catch {
    return resolveEffectiveEntitlement(null);
  }
}

function getUsageStorageKey(userId: string | undefined, feature: AiQuotaFeature): string {
  const safeUser = (userId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `nutriai_ai_usage_${safeUser}_${feature}_${getCurrentMonthUsageKey()}`;
}

export function getMonthlyAiUsageCount(
  userId: string | undefined,
  feature: AiQuotaFeature
): number {
  if (typeof window === 'undefined' || !window.localStorage) return 0;
  try {
    const raw = window.localStorage.getItem(getUsageStorageKey(userId, feature));
    const parsed = Number.parseInt(raw || '0', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function incrementMonthlyAiUsageCount(
  userId: string | undefined,
  feature: AiQuotaFeature
): number {
  const next = getMonthlyAiUsageCount(userId, feature) + 1;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(getUsageStorageKey(userId, feature), String(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
