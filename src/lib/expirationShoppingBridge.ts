import { ExpirationIntelligenceItemPrediction } from '../types';
import { auth, db, doc, setDoc } from './firebase';
import { safeGet, safeSet } from './storage';

export const EXP_INTEL_AUTO_SHOPPING_ENABLED_KEY = 'nutri_exp_intel_auto_shopping_enabled';
export const EXP_INTEL_SHOPPING_LEAD_DAYS_KEY = 'nutri_exp_intel_shopping_lead_days';
export const EXP_INTEL_BRIDGED_KEYS_KEY = 'nutri_exp_intel_bridged_keys';
export const SHOPPING_CUSTOM_ITEMS_KEY = 'nutri-shopping-custom-items';
export const SHOPPING_CHECKED_ITEMS_KEY = 'nutri-shopping-checked';
export const SHOPPING_LIST_UPDATED_EVENT = 'nutri:shopping-list-updated';
export const DEFAULT_EXP_INTEL_SHOPPING_LEAD_DAYS = 3;

export interface ShoppingCustomItem {
  id?: string;
  name: string;
  quantity?: string;
  category?: string;
  checked: boolean;
  addedAt?: string;
  source?: string;
  predictedSpoilDate?: string;
  daysUntilSpoil?: number;
  spoilageRiskLevel?: ExpirationIntelligenceItemPrediction['spoilageRiskLevel'];
}

export interface BridgedExpirationRecord {
  addedAt: string;
  predictedSpoilDate: string;
  shoppingItemId: string;
}

export interface SyncExpirationShoppingOptions {
  leadDays?: number;
  autoOnly?: boolean;
  userId?: string | null;
  forceItemIds?: string[];
  emitNotification?: boolean;
}

export interface SyncExpirationShoppingResult {
  addedItems: ShoppingCustomItem[];
  skippedCount: number;
  alreadyInListCount: number;
}

export function normalizeIngredientKey(value: string): string {
  return (value || '')
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getAutoShoppingReplenishEnabled(): boolean {
  try {
    const raw = safeGet(EXP_INTEL_AUTO_SHOPPING_ENABLED_KEY);
    if (raw === null || raw === '') return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function setAutoShoppingReplenishEnabled(enabled: boolean): void {
  try {
    safeSet(EXP_INTEL_AUTO_SHOPPING_ENABLED_KEY, enabled ? 'true' : 'false');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('nutri:exp-intel-shopping-config-changed', {
          detail: { autoReplenishEnabled: enabled },
        })
      );
    }
  } catch {
    // ignore storage errors
  }
}

export function getAutoShoppingLeadDays(): number {
  try {
    const raw = safeGet(EXP_INTEL_SHOPPING_LEAD_DAYS_KEY);
    const parsed = raw ? Number(raw) : DEFAULT_EXP_INTEL_SHOPPING_LEAD_DAYS;
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 14) {
      return Math.round(parsed);
    }
    return DEFAULT_EXP_INTEL_SHOPPING_LEAD_DAYS;
  } catch {
    return DEFAULT_EXP_INTEL_SHOPPING_LEAD_DAYS;
  }
}

export function setAutoShoppingLeadDays(days: number): void {
  const clamped = Math.max(1, Math.min(14, Math.round(days)));
  try {
    safeSet(EXP_INTEL_SHOPPING_LEAD_DAYS_KEY, String(clamped));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('nutri:exp-intel-shopping-config-changed', {
          detail: { leadDays: clamped },
        })
      );
    }
  } catch {
    // ignore storage errors
  }
}

export function getShoppingListCustomItems(): ShoppingCustomItem[] {
  try {
    const raw = safeGet(SHOPPING_CUSTOM_ITEMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getBridgedExpirationKeys(): Record<string, BridgedExpirationRecord> {
  try {
    const raw = safeGet(EXP_INTEL_BRIDGED_KEYS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function isPredictionInShoppingList(
  prediction: Pick<ExpirationIntelligenceItemPrediction, 'itemName'>,
  existingItems?: ShoppingCustomItem[]
): boolean {
  const list = existingItems ?? getShoppingListCustomItems();
  const targetKey = normalizeIngredientKey(prediction.itemName);
  if (!targetKey) return false;
  return list.some((item) => normalizeIngredientKey(item.name) === targetKey);
}

export async function syncExpiringPredictionsToShoppingList(
  predictions: ExpirationIntelligenceItemPrediction[],
  options: SyncExpirationShoppingOptions = {}
): Promise<SyncExpirationShoppingResult> {
  if (!Array.isArray(predictions) || predictions.length === 0) {
    return { addedItems: [], skippedCount: 0, alreadyInListCount: 0 };
  }

  const leadDays = options.leadDays ?? getAutoShoppingLeadDays();
  const forceSet = new Set(options.forceItemIds || []);
  const isManualForced = forceSet.size > 0;

  if (options.autoOnly && !isManualForced && !getAutoShoppingReplenishEnabled()) {
    return { addedItems: [], skippedCount: 0, alreadyInListCount: 0 };
  }

  const candidates = isManualForced
    ? predictions.filter((p) => forceSet.has(p.itemId))
    : predictions.filter((p) => p.predictedDaysUntilSpoil <= leadDays);

  if (candidates.length === 0) {
    return { addedItems: [], skippedCount: 0, alreadyInListCount: 0 };
  }

  const existingCustom = getShoppingListCustomItems();
  const existingNames = new Set(existingCustom.map((item) => normalizeIngredientKey(item.name)));
  const bridgedKeys = getBridgedExpirationKeys();

  let checkedMap: Record<string, boolean> = {};
  try {
    const rawChecked = safeGet(SHOPPING_CHECKED_ITEMS_KEY);
    if (rawChecked) {
      const parsedChecked = JSON.parse(rawChecked);
      if (parsedChecked && typeof parsedChecked === 'object') {
        checkedMap = parsedChecked;
      }
    }
  } catch {
    checkedMap = {};
  }

  const addedItems: ShoppingCustomItem[] = [];
  let skippedCount = 0;
  let alreadyInListCount = 0;
  const nowIso = new Date().toISOString();
  const nowTs = Date.now();

  candidates.forEach((pred, idx) => {
    const cleanName = (pred.itemName || '').trim();
    const normalizedName = normalizeIngredientKey(cleanName);
    if (!normalizedName) {
      skippedCount += 1;
      return;
    }

    if (existingNames.has(normalizedName)) {
      alreadyInListCount += 1;
      return;
    }

    const cycleKey = `${pred.itemId}_${pred.predictedSpoilDate}`;
    if (options.autoOnly && !forceSet.has(pred.itemId) && bridgedKeys[cycleKey]) {
      skippedCount += 1;
      return;
    }

    const safeSlug = pred.itemId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || `item_${idx}`;
    const newId = `shop_exp_intel_${safeSlug}_${nowTs}_${idx}`;

    const newItem: ShoppingCustomItem = {
      id: newId,
      name: cleanName,
      quantity: pred.quantity,
      category: pred.category,
      checked: false,
      addedAt: nowIso,
      source: 'expiration-intelligence',
      predictedSpoilDate: pred.predictedSpoilDate,
      daysUntilSpoil: pred.predictedDaysUntilSpoil,
      spoilageRiskLevel: pred.spoilageRiskLevel,
    };

    addedItems.push(newItem);
    existingNames.add(normalizedName);
    checkedMap[cleanName] = false;
    bridgedKeys[cycleKey] = {
      addedAt: nowIso,
      predictedSpoilDate: pred.predictedSpoilDate,
      shoppingItemId: newId,
    };
  });

  if (addedItems.length === 0) {
    return { addedItems: [], skippedCount, alreadyInListCount };
  }

  const updatedList = [...existingCustom, ...addedItems];
  safeSet(SHOPPING_CUSTOM_ITEMS_KEY, JSON.stringify(updatedList));
  safeSet(SHOPPING_CHECKED_ITEMS_KEY, JSON.stringify(checkedMap));
  safeSet(EXP_INTEL_BRIDGED_KEYS_KEY, JSON.stringify(bridgedKeys));

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(SHOPPING_LIST_UPDATED_EVENT, {
        detail: {
          source: 'expiration-intelligence',
          addedCount: addedItems.length,
          items: addedItems,
        },
      })
    );

    if (options.emitNotification !== false) {
      const namesPreview = addedItems
        .slice(0, 3)
        .map((i) => i.name)
        .join(', ');
      const extraSuffix = addedItems.length > 3 ? ` +${addedItems.length - 3}` : '';
      window.dispatchEvent(
        new CustomEvent('app:notification', {
          detail: {
            id: `exp-intel-shop-${nowTs}`,
            title: 'Reposição Adicionada à Lista de Compras',
            message: `${namesPreview}${extraSuffix} ${
              addedItems.length === 1 ? 'foi adicionado' : 'foram adicionados'
            } para reposição antes do vencimento previsto.`,
            type: 'info',
          },
        })
      );
    }
  }

  const targetUid = options.userId || auth?.currentUser?.uid;
  if (targetUid && typeof setDoc === 'function' && typeof doc === 'function' && db) {
    for (const item of addedItems) {
      if (!item.id) continue;
      try {
        await setDoc(doc(db, 'users', targetUid, 'shoppingList', item.id), item, { merge: true });
      } catch (err) {
        console.warn('[ExpirationShoppingBridge] Firestore shoppingList sync warning:', err);
      }
    }
  }

  return {
    addedItems,
    skippedCount,
    alreadyInListCount,
  };
}
