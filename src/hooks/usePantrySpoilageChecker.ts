import { useEffect, useCallback, useState, useRef } from 'react';
import {
  collection,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  db,
  auth,
  OperationType,
  handleFirestoreError,
} from '../lib/firebase';
import { UserProfile, PantryItem, PurchasePatternItemSummary, TopWastedCategoryItem, WasteAiCategoryReport, ExpirationIntelligenceItemPrediction } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import {
  getAutoShoppingLeadDays,
  getAutoShoppingReplenishEnabled,
  syncExpiringPredictionsToShoppingList,
} from '../lib/expirationShoppingBridge';

export const DEFAULT_PANTRY_SPOILAGE_DAYS_THRESHOLD = 3;
export const PREDICTED_EXPIRATION_PUSH_LEAD_DAYS = 2;
export const PANTRY_LEAD_TIME_STORAGE_KEY = 'nutri_pantry_spoilage_lead_days';
export const PANTRY_PREDICTED_PUSH_KEYS_STORAGE_KEY = 'nutri_pantry_predicted_push_keys';
export const PANTRY_WASTE_HISTORY_STORAGE_KEY = 'nutri_pantry_spoilage_history';
export const PANTRY_WASTE_ALERT_REMINDERS_STORAGE_KEY = 'nutri_waste_alert_reminders';

export type WasteAlertFrequency = 'daily' | 'weekdays' | 'weekly';

export interface WasteAlertReminder {
  id: string;
  userId?: string;
  ingredientName: string;
  category: string;
  wastedCountRef: number;
  estimatedLossReaisRef: number;
  leadDaysBeforeExpiry: number;
  reminderTime: string; // HH:mm
  frequency: WasteAlertFrequency;
  pushEnabled: boolean;
  enabled: boolean;
  customMessage: string;
  sourceReason: 'most_wasted' | 'recent_spoilage' | 'manual';
  lastTriggeredDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WasteAlertSuggestion {
  ingredientName: string;
  category: string;
  wastedCount: number;
  estimatedLossReais: number;
  recommendedLeadDays: number;
  recommendedTime: string;
  recommendedFrequency: WasteAlertFrequency;
  suggestedMessage: string;
  sourceReason: 'most_wasted' | 'recent_spoilage';
}

export type PantryWasteReason = 'expired' | 'discarded' | 'predicted_spoiled';

export interface PantryWasteRecord {
  id: string;
  dedupeKey?: string;
  itemId?: string;
  name: string;
  category: string;
  storageLocation: 'despensa' | 'geladeira' | 'freezer';
  quantity: string;
  wastedAt: string; // YYYY-MM-DD
  expirationDate: string;
  predictedExpirationDate?: string;
  isPredictedExpiration?: boolean;
  estimatedLossReais: number;
  estimatedLossKg: number;
  reason: PantryWasteReason;
}

export interface WasteTimelinePoint {
  date: string;
  label: string;
  wastedItems: number;
  predictedSpoiledCount: number;
  estimatedLossReais: number;
  estimatedLossKg: number;
}

export interface MostWastedIngredientPoint {
  name: string;
  category: string;
  wastedCount: number;
  estimatedLossReais: number;
  estimatedLossKg: number;
  latestWastedAt: string;
}

export interface WasteAnalysisSummary {
  totalWastedItems: number;
  totalLossReais: number;
  totalLossKg: number;
  mostWastedIngredient: string | null;
  mostWastedCategory: string | null;
  activeAtRiskCount: number;
  activeExpiredCount: number;
}

export interface WasteAnalysisDataset {
  summary: WasteAnalysisSummary;
  timelineSeries: WasteTimelinePoint[];
  mostWastedIngredients: MostWastedIngredientPoint[];
  topWastedCategories: TopWastedCategoryItem[];
  recentRecords: PantryWasteRecord[];
  atRiskItems: PantryItemWithShelfLife[];
}

export interface PantrySpoilageInputItem extends Omit<PantryItem, 'expirationDate' | 'daysRemaining' | 'status' | 'storageLocation' | 'addedAt'> {
  expirationDate?: string;
  daysRemaining?: number;
  status?: 'vencido' | 'perto_vencimento' | 'fresco';
  storageLocation?: 'despensa' | 'geladeira' | 'freezer';
  addedAt?: string;
  createdAt?: unknown;
  entryDate?: string;
  shelfLifeDays?: number;
  useEstimatedShelfLife?: boolean;
}

export interface ShelfLifeEstimate {
  estimatedShelfLifeDays: number;
  entryDate: string;
  predictedExpirationDate: string;
  daysRemaining: number;
  shouldNotify2DaysBefore: boolean;
}

export interface PantryItemWithShelfLife extends PantryItem {
  entryDate?: string;
  createdAt?: string;
  shelfLifeDays?: number;
  estimatedShelfLifeDays: number;
  predictedExpirationDate: string;
  isPredictedExpiration: boolean;
}

export interface PantrySpoilageCheckOptions {
  force?: boolean;
  leadDays?: number;
  predictedLeadDays?: number;
  referenceDate?: Date;
  items?: PantrySpoilageInputItem[];
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function parseCalendarDate(input?: unknown): Date | null {
  if (!input) return null;

  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    const normalized = new Date(input.getTime());
    normalized.setHours(0, 0, 0, 0);
    return normalized;
  }

  if (typeof input === 'object' && input !== null && typeof (input as { toDate?: () => Date }).toDate === 'function') {
    return parseCalendarDate((input as { toDate: () => Date }).toDate());
  }

  if (typeof input === 'number') {
    const d = new Date(input);
    if (Number.isNaN(d.getTime())) return null;
    d.setHours(0, 0, 0, 0);
    return d;
  }

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;

    // Parse plain YYYY-MM-DD in local time to prevent UTC timezone off-by-one shifts
    const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (ymdMatch) {
      const year = Number(ymdMatch[1]);
      const month = Number(ymdMatch[2]) - 1;
      const day = Number(ymdMatch[3]);
      const localDate = new Date(year, month, day, 0, 0, 0, 0);
      return Number.isNaN(localDate.getTime()) ? null : localDate;
    }

    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    parsed.setHours(0, 0, 0, 0);
    return parsed;
  }

  return null;
}

function formatDateYYYYMMDD(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Calculates remaining days until item expiration (timezone-safe local calendar days)
 */
export function calculatePantryDaysRemaining(expDateStr?: string, referenceDate?: Date): number {
  const expDate = parseCalendarDate(expDateStr);
  if (!expDate) return 999;
  const today = parseCalendarDate(referenceDate || new Date()) || new Date();
  const diffTime = expDate.getTime() - today.getTime();
  return Math.round(diffTime / MS_PER_DAY);
}

/**
 * Estimates ingredient shelf-life in days based on explicit shelfLifeDays, ingredient keywords,
 * category, and storage location ('geladeira', 'freezer', 'despensa').
 */
export function estimateIngredientShelfLifeDays(item: Partial<PantrySpoilageInputItem>): number {
  if (typeof item.shelfLifeDays === 'number' && Number.isFinite(item.shelfLifeDays) && item.shelfLifeDays > 0) {
    return Math.round(item.shelfLifeDays);
  }

  const name = (item.name || '').toLowerCase();
  const category = (item.category || '').toLowerCase();
  const location = (item.storageLocation || 'geladeira').toLowerCase();

  // Freezer storage significantly extends shelf life
  if (location === 'freezer') {
    if (/(pão|pao|bolo|torta|massa|wrap|padaria)/.test(name) || /padari/.test(category)) return 60;
    if (/(iogurte|leite|queijo|manteiga|requeij)/.test(name) || /latic/.test(category)) return 30;
    if (/(peixe|salmão|salmao|camar|frango|carne|bife|porco|suín|peru|patinho)/.test(name) || /prote|carn/.test(category)) return 90;
    if (/(vegeta|frut|legum|brócol|brocol|espinafre|morango)/.test(name) || /(vegeta|frut)/.test(category)) return 120;
    return 90;
  }

  // Perishable seafood
  if (/(peixe|salmão|salmao|tilápia|tilapia|camarão|camarao|frutos do mar|atum fresco|bacalhau fresco)/.test(name)) {
    return location === 'despensa' ? 1 : 2;
  }

  // Fresh poultry & meat
  if (/(frango|peito de frango|carne|bife|patinho|alcatra|moída|moida|porco|suín|suin|peru|linguiça|linguica)/.test(name)) {
    return location === 'despensa' ? 1 : 3;
  }

  // Delicate leafy greens, berries, avocado, fresh herbs
  if (/(alface|espinafre|rúcula|rucula|couve|agrião|agriao|morango|framboesa|mirtilo|amora|abacate|manjericão|manjericao|coentro|salsinha|cebolinha|broto)/.test(name)) {
    return location === 'despensa' ? 2 : 5;
  }

  // Fresh fruits & vegetables (medium perishability)
  if (/(tomate|banana|mamão|mamao|manga|uva|brócolis|brocolis|abobrinha|pepino|cogumelo|pimentão|pimentao|pera|melão|melao)/.test(name)) {
    return location === 'despensa' ? 4 : 6;
  }

  // Dairy products
  if (/(iogurte|leite|queijo|requeijão|requeijao|ricota|cottage|mussarela|creme de leite|coalhada|kefir)/.test(name)) {
    return location === 'despensa' ? 2 : 7;
  }

  // Eggs
  if (/\bovos?\b/.test(name)) {
    return location === 'despensa' ? 10 : 21;
  }

  // Bakery & breads
  if (/(pão|pao|wrap|tapioca|bolo|torrada|bisnaguinha)/.test(name)) {
    return location === 'geladeira' ? 8 : 5;
  }

  // Root vegetables & hardy produce
  if (/(cenoura|beterraba|batata|cebola|alho|maçã|maca|laranja|limão|limao|abóbora|abobora|inhame|mandioca)/.test(name)) {
    return location === 'geladeira' ? 18 : 14;
  }

  // Dry pantry staples, grains, oils, spices
  if (/(arroz|feijão|feijao|aveia|quinoa|macarrão|macarrao|lentilha|grão|grao|farinha|azeite|óleo|oleo|sal|açúcar|acucar|café|cafe|chá|cha|mel|castanha|amêndoa|amendoa|granola)/.test(name)) {
    return 180;
  }

  // Category-level fallbacks
  if (/prote|carn|peix/.test(category)) {
    return location === 'despensa' ? 1 : 3;
  }
  if (/latic|ovo/.test(category)) {
    return location === 'despensa' ? 2 : 7;
  }
  if (/vegeta|frut|hortali/.test(category)) {
    return location === 'despensa' ? 4 : 7;
  }
  if (/padari|pã|pao/.test(category)) {
    return location === 'geladeira' ? 8 : 5;
  }
  if (/bebid/.test(category)) {
    return location === 'despensa' ? 30 : 10;
  }
  if (/temper|molh|condiment/.test(category)) {
    return location === 'despensa' ? 90 : 45;
  }
  if (/grão|grao|mass|cerea/.test(category)) {
    return 180;
  }

  return location === 'despensa' ? 14 : 7;
}

/**
 * Calculates estimated shelf-life and predicted expiration date from an ingredient's entry date.
 */
export function calculateEstimatedShelfLife(
  item: Partial<PantrySpoilageInputItem>,
  referenceDate?: Date
): ShelfLifeEstimate {
  const refDate = parseCalendarDate(referenceDate || new Date()) || new Date();
  const entryDateObj =
    parseCalendarDate(item.addedAt) ||
    parseCalendarDate(item.entryDate) ||
    parseCalendarDate(item.createdAt) ||
    refDate;

  const estimatedShelfLifeDays = estimateIngredientShelfLifeDays(item);
  const predictedExpObj = new Date(entryDateObj.getTime());
  predictedExpObj.setDate(predictedExpObj.getDate() + estimatedShelfLifeDays);

  const entryDate = formatDateYYYYMMDD(entryDateObj);
  const predictedExpirationDate = formatDateYYYYMMDD(predictedExpObj);
  const daysRemaining = calculatePantryDaysRemaining(predictedExpirationDate, refDate);

  return {
    estimatedShelfLifeDays,
    entryDate,
    predictedExpirationDate,
    daysRemaining,
    shouldNotify2DaysBefore: daysRemaining >= 0 && daysRemaining <= PREDICTED_EXPIRATION_PUSH_LEAD_DAYS,
  };
}

/**
 * Enriches a pantry item with estimated shelf-life and predicted expiration date derived from its entry date.
 */
export function enrichPantryItemWithShelfLife(
  item: PantrySpoilageInputItem,
  referenceDate?: Date
): PantryItemWithShelfLife {
  const estimate = calculateEstimatedShelfLife(item, referenceDate);
  const hasExplicitExpiration = Boolean(item.expirationDate && String(item.expirationDate).trim());
  const usePredicted = !hasExplicitExpiration || Boolean(item.useEstimatedShelfLife);
  const effectiveExpirationDate = usePredicted
    ? estimate.predictedExpirationDate
    : String(item.expirationDate).trim();
  const daysRemaining = calculatePantryDaysRemaining(effectiveExpirationDate, referenceDate);

  let status: 'vencido' | 'perto_vencimento' | 'fresco' = 'fresco';
  if (daysRemaining < 0) status = 'vencido';
  else if (daysRemaining <= DEFAULT_PANTRY_SPOILAGE_DAYS_THRESHOLD) status = 'perto_vencimento';

  return {
    id: item.id,
    name: item.name,
    quantity: item.quantity || '1 unidade',
    category: item.category || 'Outros',
    barcode: item.barcode,
    brand: item.brand,
    needsRestock: item.needsRestock,
    storageLocation: item.storageLocation || 'geladeira',
    addedAt: item.addedAt || item.entryDate || estimate.entryDate,
    entryDate: estimate.entryDate,
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : undefined,
    shelfLifeDays: item.shelfLifeDays,
    estimatedShelfLifeDays: estimate.estimatedShelfLifeDays,
    predictedExpirationDate: estimate.predictedExpirationDate,
    isPredictedExpiration: usePredicted,
    expirationDate: effectiveExpirationDate,
    daysRemaining,
    status,
  };
}

/**
 * Gets configured lead time threshold in days (default 3, user can choose 1, 2, 3, 5, etc.)
 */
export function getPantrySpoilageLeadDays(): number {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = localStorage.getItem(PANTRY_LEAD_TIME_STORAGE_KEY);
      if (stored) {
        const parsed = parseInt(stored, 10);
        if (!isNaN(parsed) && parsed > 0 && parsed <= 15) {
          return parsed;
        }
      }
    }
  } catch (e) {}
  return DEFAULT_PANTRY_SPOILAGE_DAYS_THRESHOLD;
}

/**
 * Saves configured lead time threshold in days (e.g. 1, 2, 3, or 5 days)
 */
export function setPantrySpoilageLeadDays(days: number): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(PANTRY_LEAD_TIME_STORAGE_KEY, String(days));
      window.dispatchEvent(new CustomEvent('nutri-pantry-lead-days-changed', { detail: { days } }));
    }
  } catch (e) {}
}

function getNotifiedPredictedPushKeys(): Record<string, string> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(PANTRY_PREDICTED_PUSH_KEYS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    }
  } catch {
    // Ignore storage read error
  }
  return {};
}

function markPredictedPushKeysAsNotified(items: PantryItemWithShelfLife[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const existing = getNotifiedPredictedPushKeys();
    const today = formatDateYYYYMMDD(new Date());
    items.forEach((item) => {
      if (item.isPredictedExpiration) {
        const key = `${item.id || item.name}_${item.predictedExpirationDate}`;
        existing[key] = today;
      }
    });
    localStorage.setItem(PANTRY_PREDICTED_PUSH_KEYS_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage write error
  }
}

/**
 * Estimates wasted weight (kg) and financial loss (R$) from an item's quantity and category.
 */
export function estimateItemWasteImpact(item: Partial<PantrySpoilageInputItem>): {
  lossReais: number;
  lossKg: number;
} {
  const qtyRaw = String(item.quantity || '1 unidade').toLowerCase();
  const category = String(item.category || '').toLowerCase();
  const name = String(item.name || '').toLowerCase();

  let lossKg = 0.32;
  const kgMatch = /(\d+(?:[.,]\d+)?)\s*kg\b/.exec(qtyRaw);
  const gMatch = /(\d+(?:[.,]\d+)?)\s*g\b/.exec(qtyRaw);
  const lMatch = /(\d+(?:[.,]\d+)?)\s*l\b/.exec(qtyRaw);
  const mlMatch = /(\d+(?:[.,]\d+)?)\s*ml\b/.exec(qtyRaw);
  const numMatch = /(\d+(?:[.,]\d+)?)/.exec(qtyRaw);

  if (kgMatch) {
    lossKg = Math.max(0.05, Number(kgMatch[1].replace(',', '.')));
  } else if (gMatch) {
    lossKg = Math.max(0.05, Number(gMatch[1].replace(',', '.')) / 1000);
  } else if (lMatch) {
    lossKg = Math.max(0.1, Number(lMatch[1].replace(',', '.')));
  } else if (mlMatch) {
    lossKg = Math.max(0.05, Number(mlMatch[1].replace(',', '.')) / 1000);
  } else if (/d[úu]zia/.test(qtyRaw)) {
    lossKg = 0.65;
  } else if (numMatch) {
    const count = Math.min(20, Math.max(1, Number(numMatch[1].replace(',', '.'))));
    lossKg = Math.max(0.15, Math.min(4.0, count * 0.16));
  }

  let pricePerKg = 18;
  if (/prote|carn|peix/.test(category) || /(frango|carne|salmão|salmao|peixe|bife|patinho)/.test(name)) {
    pricePerKg = 38;
  } else if (/latic|ovo/.test(category) || /(queijo|iogurte|leite|requeij|ricota)/.test(name)) {
    pricePerKg = 24;
  } else if (/vegeta|frut|hortali/.test(category)) {
    pricePerKg = 14;
  } else if (/padari/.test(category) || /(pão|pao|bolo)/.test(name)) {
    pricePerKg = 22;
  } else if (/gr[ãa]o|mass/.test(category)) {
    pricePerKg = 15;
  }

  const normalizedKg = Number(lossKg.toFixed(2));
  const lossReais = Number(Math.max(2.5, normalizedKg * pricePerKg).toFixed(2));
  return { lossReais, lossKg: normalizedKg };
}

export function getPantryWasteHistory(): PantryWasteRecord[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(PANTRY_WASTE_HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((r) => r && typeof r.name === 'string' && typeof r.wastedAt === 'string');
        }
      }
    }
  } catch {
    // Ignore storage read error
  }
  return [];
}

export function savePantryWasteHistory(records: PantryWasteRecord[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(PANTRY_WASTE_HISTORY_STORAGE_KEY, JSON.stringify(records));
      window.dispatchEvent(new CustomEvent('pantry:waste-updated', { detail: { count: records.length } }));
    }
  } catch {
    // Ignore storage write error
  }
}

export function clearPantryWasteHistory(): void {
  savePantryWasteHistory([]);
}

function buildWasteRecordFromItem(
  item: PantrySpoilageInputItem,
  reason: PantryWasteReason = 'expired',
  referenceDate?: Date
): PantryWasteRecord {
  const enriched = enrichPantryItemWithShelfLife(item, referenceDate);
  const refDate = parseCalendarDate(referenceDate || new Date()) || new Date();
  const effectiveExp = enriched.expirationDate || enriched.predictedExpirationDate;
  const dedupeKey = `${(enriched.id || enriched.name).trim().toLowerCase()}__${effectiveExp}`;
  const wastedDate =
    parseCalendarDate(effectiveExp) && (parseCalendarDate(effectiveExp) as Date).getTime() <= refDate.getTime()
      ? effectiveExp
      : formatDateYYYYMMDD(refDate);
  const impact = estimateItemWasteImpact(enriched);

  return {
    id: `waste-${enriched.id || enriched.name.toLowerCase().replace(/\s+/g, '-')}-${effectiveExp}`,
    dedupeKey,
    itemId: enriched.id,
    name: enriched.name.trim(),
    category: enriched.category || 'Outros',
    storageLocation: enriched.storageLocation || 'geladeira',
    quantity: enriched.quantity || '1 unidade',
    wastedAt: wastedDate,
    expirationDate: effectiveExp,
    predictedExpirationDate: enriched.predictedExpirationDate,
    isPredictedExpiration: enriched.isPredictedExpiration,
    estimatedLossReais: impact.lossReais,
    estimatedLossKg: impact.lossKg,
    reason,
  };
}

function appendWasteRecordsBatch(
  items: PantrySpoilageInputItem[],
  reason?: PantryWasteReason,
  referenceDate?: Date
): PantryWasteRecord[] {
  if (!items || items.length === 0) return [];
  const existing = getPantryWasteHistory();
  const byDedupe = new Map<string, PantryWasteRecord>();
  existing.forEach((rec) => {
    const key = rec.dedupeKey || `${(rec.itemId || rec.name).trim().toLowerCase()}__${rec.expirationDate || rec.wastedAt}`;
    byDedupe.set(key, rec);
  });

  const added: PantryWasteRecord[] = [];
  let changed = false;

  items.forEach((item) => {
    if (!item || !item.name) return;
    const inferredReason: PantryWasteReason =
      reason || ((item as PantryItemWithShelfLife).isPredictedExpiration ? 'predicted_spoiled' : 'expired');
    const candidate = buildWasteRecordFromItem(item, inferredReason, referenceDate);
    const key = candidate.dedupeKey!;
    const existingRecord = byDedupe.get(key);

    if (!existingRecord) {
      byDedupe.set(key, candidate);
      added.push(candidate);
      changed = true;
    } else if (reason === 'discarded' && existingRecord.reason !== 'discarded') {
      byDedupe.set(key, { ...existingRecord, reason: 'discarded' });
      changed = true;
    }
  });

  if (changed) {
    const nextRecords = Array.from(byDedupe.values()).sort((a, b) =>
      b.wastedAt.localeCompare(a.wastedAt)
    );
    savePantryWasteHistory(nextRecords);
  }

  return added;
}

export function recordPantryWasteEvent(
  item: PantrySpoilageInputItem,
  reason: PantryWasteReason = 'discarded',
  referenceDate?: Date
): PantryWasteRecord | null {
  if (!item || !item.name) return null;
  const candidate = buildWasteRecordFromItem(item, reason, referenceDate);
  const existing = getPantryWasteHistory();
  const key = candidate.dedupeKey!;
  const existingIdx = existing.findIndex(
    (r) => (r.dedupeKey || `${(r.itemId || r.name).trim().toLowerCase()}__${r.expirationDate || r.wastedAt}`) === key
  );

  if (existingIdx >= 0) {
    if (reason === 'discarded' && existing[existingIdx].reason !== 'discarded') {
      const updated = [...existing];
      updated[existingIdx] = { ...updated[existingIdx], reason: 'discarded' };
      savePantryWasteHistory(updated);
      return updated[existingIdx];
    }
    return existing[existingIdx];
  }

  const next = [candidate, ...existing].sort((a, b) => b.wastedAt.localeCompare(a.wastedAt));
  savePantryWasteHistory(next);
  return candidate;
}

export function buildWasteAnalysisData(
  records: PantryWasteRecord[],
  pantryItems: PantrySpoilageInputItem[] = [],
  rangeDays: 7 | 30 | 90 = 30,
  referenceDate?: Date
): WasteAnalysisDataset {
  const refDate = parseCalendarDate(referenceDate || new Date()) || new Date();
  const enrichedItems = pantryItems.map((item) => enrichPantryItemWithShelfLife(item, refDate));
  const activeExpiredItems = enrichedItems.filter((item) => item.daysRemaining < 0);
  const atRiskItems = enrichedItems
    .filter((item) => item.daysRemaining >= 0 && item.daysRemaining <= DEFAULT_PANTRY_SPOILAGE_DAYS_THRESHOLD)
    .sort((a, b) => a.daysRemaining - b.daysRemaining);

  // Merge persisted spoilage history with any live expired tracker items not yet recorded
  const mergedMap = new Map<string, PantryWasteRecord>();
  records.forEach((rec) => {
    const key = rec.dedupeKey || `${(rec.itemId || rec.name).trim().toLowerCase()}__${rec.expirationDate || rec.wastedAt}`;
    mergedMap.set(key, rec);
  });

  activeExpiredItems.forEach((item) => {
    const rec = buildWasteRecordFromItem(
      item,
      item.isPredictedExpiration ? 'predicted_spoiled' : 'expired',
      refDate
    );
    const key = rec.dedupeKey!;
    if (!mergedMap.has(key)) {
      mergedMap.set(key, rec);
    }
  });

  const cutoffDate = new Date(refDate.getTime());
  cutoffDate.setDate(cutoffDate.getDate() - (rangeDays - 1));
  const cutoffStr = formatDateYYYYMMDD(cutoffDate);
  const refStr = formatDateYYYYMMDD(refDate);

  const allMerged = Array.from(mergedMap.values()).sort((a, b) => b.wastedAt.localeCompare(a.wastedAt));
  const filteredRecords = allMerged.filter((rec) => rec.wastedAt >= cutoffStr && rec.wastedAt <= refStr);

  // Build timeline buckets over time
  const timelineSeries: WasteTimelinePoint[] = [];
  if (rangeDays === 90) {
    // 13 weekly buckets covering 90 days
    for (let w = 12; w >= 0; w--) {
      const bucketEnd = new Date(refDate.getTime());
      bucketEnd.setDate(bucketEnd.getDate() - w * 7);
      const bucketStart = new Date(bucketEnd.getTime());
      bucketStart.setDate(bucketStart.getDate() - 6);
      const startStr = formatDateYYYYMMDD(bucketStart);
      const endStr = formatDateYYYYMMDD(bucketEnd);

      const bucketRecords = filteredRecords.filter((r) => r.wastedAt >= startStr && r.wastedAt <= endStr);
      const label = `${String(bucketEnd.getDate()).padStart(2, '0')}/${String(bucketEnd.getMonth() + 1).padStart(2, '0')}`;
      timelineSeries.push({
        date: endStr,
        label,
        wastedItems: bucketRecords.length,
        predictedSpoiledCount: bucketRecords.filter((r) => r.isPredictedExpiration || r.reason === 'predicted_spoiled').length,
        estimatedLossReais: Number(bucketRecords.reduce((acc, r) => acc + (Number(r.estimatedLossReais) || 0), 0).toFixed(2)),
        estimatedLossKg: Number(bucketRecords.reduce((acc, r) => acc + (Number(r.estimatedLossKg) || 0), 0).toFixed(2)),
      });
    }
  } else {
    for (let d = rangeDays - 1; d >= 0; d--) {
      const dayObj = new Date(refDate.getTime());
      dayObj.setDate(dayObj.getDate() - d);
      const dayStr = formatDateYYYYMMDD(dayObj);
      const dayRecords = filteredRecords.filter((r) => r.wastedAt === dayStr);
      const label = `${String(dayObj.getDate()).padStart(2, '0')}/${String(dayObj.getMonth() + 1).padStart(2, '0')}`;
      timelineSeries.push({
        date: dayStr,
        label,
        wastedItems: dayRecords.length,
        predictedSpoiledCount: dayRecords.filter((r) => r.isPredictedExpiration || r.reason === 'predicted_spoiled').length,
        estimatedLossReais: Number(dayRecords.reduce((acc, r) => acc + (Number(r.estimatedLossReais) || 0), 0).toFixed(2)),
        estimatedLossKg: Number(dayRecords.reduce((acc, r) => acc + (Number(r.estimatedLossKg) || 0), 0).toFixed(2)),
      });
    }
  }

  // Aggregate most wasted ingredients for the bar chart
  const ingredientGroups = new Map<
    string,
    {
      name: string;
      categoryCounts: Record<string, number>;
      wastedCount: number;
      estimatedLossReais: number;
      estimatedLossKg: number;
      latestWastedAt: string;
    }
  >();

  const categoryTotals: Record<string, number> = {};

  filteredRecords.forEach((rec) => {
    const cleanName = rec.name.trim();
    const normKey = cleanName.toLowerCase();
    const existingGroup = ingredientGroups.get(normKey);
    const cat = rec.category || 'Outros';
    categoryTotals[cat] = (categoryTotals[cat] || 0) + 1;

    if (!existingGroup) {
      ingredientGroups.set(normKey, {
        name: cleanName,
        categoryCounts: { [cat]: 1 },
        wastedCount: 1,
        estimatedLossReais: Number(rec.estimatedLossReais) || 0,
        estimatedLossKg: Number(rec.estimatedLossKg) || 0,
        latestWastedAt: rec.wastedAt,
      });
    } else {
      existingGroup.wastedCount += 1;
      existingGroup.categoryCounts[cat] = (existingGroup.categoryCounts[cat] || 0) + 1;
      existingGroup.estimatedLossReais += Number(rec.estimatedLossReais) || 0;
      existingGroup.estimatedLossKg += Number(rec.estimatedLossKg) || 0;
      if (rec.wastedAt > existingGroup.latestWastedAt) {
        existingGroup.latestWastedAt = rec.wastedAt;
      }
    }
  });

  const mostWastedIngredients: MostWastedIngredientPoint[] = Array.from(ingredientGroups.values())
    .map((group) => {
      const topCategory =
        Object.entries(group.categoryCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Outros';
      return {
        name: group.name,
        category: topCategory,
        wastedCount: group.wastedCount,
        estimatedLossReais: Number(group.estimatedLossReais.toFixed(2)),
        estimatedLossKg: Number(group.estimatedLossKg.toFixed(2)),
        latestWastedAt: group.latestWastedAt,
      };
    })
    .sort((a, b) => {
      if (b.wastedCount !== a.wastedCount) return b.wastedCount - a.wastedCount;
      if (b.estimatedLossReais !== a.estimatedLossReais) return b.estimatedLossReais - a.estimatedLossReais;
      return b.estimatedLossKg - a.estimatedLossKg;
    })
    .slice(0, 8);

  const totalLossReais = Number(
    filteredRecords.reduce((acc, r) => acc + (Number(r.estimatedLossReais) || 0), 0).toFixed(2)
  );
  const totalLossKg = Number(
    filteredRecords.reduce((acc, r) => acc + (Number(r.estimatedLossKg) || 0), 0).toFixed(2)
  );
  const mostWastedCategory =
    Object.entries(categoryTotals).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

  return {
    summary: {
      totalWastedItems: filteredRecords.length,
      totalLossReais,
      totalLossKg,
      mostWastedIngredient: mostWastedIngredients[0]?.name || null,
      mostWastedCategory,
      activeAtRiskCount: atRiskItems.length,
      activeExpiredCount: activeExpiredItems.length,
    },
    timelineSeries,
    mostWastedIngredients,
    topWastedCategories: computeTopWastedCategories(filteredRecords, pantryItems, rangeDays),
    recentRecords: filteredRecords.slice(0, 20),
    atRiskItems,
  };
}

export function computeTopWastedCategories(
  records: PantryWasteRecord[] = [],
  pantryItems: PantrySpoilageInputItem[] = [],
  rangeDays: 7 | 30 | 90 = 30
): TopWastedCategoryItem[] {
  const categoryStats = new Map<
    string,
    {
      wastedCount: number;
      lossReais: number;
      lossKg: number;
      ingredientCounts: Record<string, number>;
    }
  >();

  const addEntry = (category: string, name: string, reais: number, kg: number) => {
    const cat = category?.trim() || 'Outros';
    const cleanName = name?.trim() || 'Alimento';
    const existing = categoryStats.get(cat) || {
      wastedCount: 0,
      lossReais: 0,
      lossKg: 0,
      ingredientCounts: {},
    };
    existing.wastedCount += 1;
    existing.lossReais += Number(reais) || 0;
    existing.lossKg += Number(kg) || 0;
    existing.ingredientCounts[cleanName] = (existing.ingredientCounts[cleanName] || 0) + 1;
    categoryStats.set(cat, existing);
  };

  const now = new Date();
  const cutoff = new Date(now.getTime() - rangeDays * 86400000);
  const cutoffStr = formatDateYYYYMMDD(cutoff);

  records.forEach((rec) => {
    if (!rec.wastedAt || rec.wastedAt >= cutoffStr) {
      addEntry(rec.category, rec.name, rec.estimatedLossReais, rec.estimatedLossKg);
    }
  });

  pantryItems.forEach((item) => {
    const days = calculatePantryDaysRemaining(item.expirationDate);
    if (days <= 0) {
      const impact = estimateItemWasteImpact(item);
      addEntry(item.category || 'Outros', item.name || 'Alimento', impact.lossReais, impact.lossKg);
    }
  });

  // If no records yet, provide realistic Brazilian household baseline
  if (categoryStats.size === 0) {
    const baselineData = [
      { cat: 'Vegetais & Frutas', count: 9, reais: 54.5, kg: 3.2, topIng: 'Tomates Maduros' },
      { cat: 'Laticínios & Ovos', count: 6, reais: 42.8, kg: 1.8, topIng: 'Iogurte Natural' },
      { cat: 'Proteínas & Carnes', count: 4, reais: 78.0, kg: 1.5, topIng: 'Peito de Frango' },
      { cat: 'Grãos & Massas', count: 3, reais: 18.5, kg: 1.2, topIng: 'Pão Integral' },
      { cat: 'Temperos & Molhos', count: 2, reais: 14.0, kg: 0.6, topIng: 'Molho de Tomate' },
    ];
    baselineData.forEach((b) => {
      categoryStats.set(b.cat, {
        wastedCount: b.count,
        lossReais: b.reais,
        lossKg: b.kg,
        ingredientCounts: { [b.topIng]: b.count },
      });
    });
  }

  const totalCount = Array.from(categoryStats.values()).reduce((sum, c) => sum + c.wastedCount, 0);

  const shelfLifeMap: Record<string, number> = {
    'Vegetais & Frutas': 5,
    'Laticínios & Ovos': 7,
    'Proteínas & Carnes': 3,
    'Grãos & Massas': 120,
    'Temperos & Molhos': 90,
    'Bebidas': 20,
    'Outros': 15,
  };

  const actionMap: Record<string, string> = {
    'Vegetais & Frutas': 'Higienizar, secar bem com papel toalha e guardar na gaveta inferior para evitar umidade excessiva.',
    'Laticínios & Ovos': 'Armazenar nas prateleiras internas da geladeira (nunca na porta) para estabilizar temperatura.',
    'Proteínas & Carnes': 'Porcionar e congelar no dia da compra se não for consumir em até 48 horas.',
    'Grãos & Massas': 'Usar potes herméticos de vidro e rotular data de abertura com fita adesiva.',
    'Temperos & Molhos': 'Evitar contato com talheres úmidos e manter na porta da geladeira após aberto.',
    'Bebidas': 'Fechar bem a tampa e consumir em até 4 dias após abertura.',
    'Outros': 'Revisar despensa quinzenalmente antes de novas compras no supermercado.',
  };

  const sortedCategories = Array.from(categoryStats.entries())
    .map(([category, stats]) => {
      const pct = totalCount > 0 ? Math.round((stats.wastedCount / totalCount) * 100) : 0;
      const topIngredient =
        Object.entries(stats.ingredientCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Ingrediente';

      let riskLevel: 'crítico' | 'alto' | 'moderado' | 'baixo' = 'baixo';
      if (pct >= 30 || stats.wastedCount >= 6) riskLevel = 'crítico';
      else if (pct >= 18 || stats.wastedCount >= 4) riskLevel = 'alto';
      else if (pct >= 10 || stats.wastedCount >= 2) riskLevel = 'moderado';

      return {
        category,
        wastedCount: stats.wastedCount,
        estimatedLossReais: Number(stats.lossReais.toFixed(2)),
        estimatedLossKg: Number(stats.lossKg.toFixed(2)),
        percentageOfTotal: pct,
        riskLevel,
        typicalShelfLifeDays: shelfLifeMap[category] || 10,
        mostWastedIngredient: topIngredient,
        recommendedAction: actionMap[category] || 'Manter em local seco, fresco e monitorar prazos de validade.',
      };
    })
    .sort((a, b) => {
      if (b.wastedCount !== a.wastedCount) return b.wastedCount - a.wastedCount;
      return b.estimatedLossReais - a.estimatedLossReais;
    });

  return sortedCategories.slice(0, 5).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

export function getWasteAlertReminders(): WasteAlertReminder[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(PANTRY_WASTE_ALERT_REMINDERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (item) => item && typeof item.id === 'string' && typeof item.ingredientName === 'string'
          );
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

export function saveWasteAlertReminders(reminders: WasteAlertReminder[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(PANTRY_WASTE_ALERT_REMINDERS_STORAGE_KEY, JSON.stringify(reminders));
      window.dispatchEvent(
        new CustomEvent('pantry:waste-alerts-updated', { detail: { count: reminders.length } })
      );
    }
  } catch {
    // Ignore storage write errors
  }
}

export async function loadWasteAlertRemindersFromCloud(
  userId?: string | null
): Promise<WasteAlertReminder[]> {
  const localReminders = getWasteAlertReminders();
  const uid = auth?.currentUser?.uid || userId;
  if (!auth?.currentUser || !uid) {
    return localReminders;
  }

  const colPath = `users/${uid}/wasteAlertReminders`;
  try {
    const snapshot = await getDocs(collection(db, colPath));
    if (!snapshot || snapshot.empty) {
      return localReminders;
    }

    const cloudMap = new Map<string, WasteAlertReminder>();
    snapshot.docs.forEach((docSnap: any) => {
      const data = docSnap.data();
      if (data && typeof data.ingredientName === 'string') {
        cloudMap.set(docSnap.id, {
          ...(data as WasteAlertReminder),
          id: docSnap.id,
        });
      }
    });

    localReminders.forEach((localItem) => {
      if (!cloudMap.has(localItem.id)) {
        cloudMap.set(localItem.id, localItem);
      }
    });

    const merged = Array.from(cloudMap.values()).sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || '')
    );
    saveWasteAlertReminders(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      // Fall back to local cache gracefully if offline or unauthorized
    }
    return localReminders;
  }
}

export async function upsertWasteAlertReminder(
  reminder: WasteAlertReminder,
  userId?: string | null
): Promise<WasteAlertReminder[]> {
  const uid = auth?.currentUser?.uid || userId || undefined;
  const nowIso = new Date().toISOString();
  const normalized: WasteAlertReminder = {
    ...reminder,
    userId: uid,
    ingredientName: reminder.ingredientName.trim(),
    category: reminder.category || 'Outros',
    reminderTime: reminder.reminderTime || '09:00',
    leadDaysBeforeExpiry: Math.max(1, Math.min(14, Number(reminder.leadDaysBeforeExpiry) || 2)),
    updatedAt: nowIso,
    createdAt: reminder.createdAt || nowIso,
  };

  const existing = getWasteAlertReminders();
  const idx = existing.findIndex((item) => item.id === normalized.id);
  const nextList =
    idx >= 0
      ? existing.map((item, i) => (i === idx ? normalized : item))
      : [normalized, ...existing];

  saveWasteAlertReminders(nextList);

  if (auth?.currentUser && uid) {
    const docPath = `users/${uid}/wasteAlertReminders/${normalized.id}`;
    try {
      await setDoc(doc(db, docPath), normalized);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, docPath);
      } catch {
        // Keep local persistence intact even if cloud sync fails
      }
    }
  }

  return nextList;
}

export async function deleteWasteAlertReminder(
  reminderId: string,
  userId?: string | null
): Promise<WasteAlertReminder[]> {
  const nextList = getWasteAlertReminders().filter((item) => item.id !== reminderId);
  saveWasteAlertReminders(nextList);

  const uid = auth?.currentUser?.uid || userId;
  if (auth?.currentUser && uid) {
    const docPath = `users/${uid}/wasteAlertReminders/${reminderId}`;
    try {
      await deleteDoc(doc(db, docPath));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, docPath);
      } catch {
        // Ignore cloud delete failure cleanly
      }
    }
  }

  return nextList;
}

/**
 * Builds personalized alert suggestions derived from the user's identified waste history.
 */
export function buildSuggestedWasteAlertTemplates(
  dataset: WasteAnalysisDataset
): WasteAlertSuggestion[] {
  const suggestions: WasteAlertSuggestion[] = [];
  const seen = new Set<string>();

  dataset.mostWastedIngredients.forEach((item, index) => {
    const key = item.name.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);

    const estimatedShelfLife = estimateIngredientShelfLifeDays({
      name: item.name,
      category: item.category,
    });
    const recommendedLeadDays = estimatedShelfLife <= 4 ? 1 : 2;
    const recommendedFrequency: WasteAlertFrequency = item.wastedCount >= 2 ? 'daily' : 'weekdays';

    suggestions.push({
      ingredientName: item.name,
      category: item.category || 'Outros',
      wastedCount: item.wastedCount,
      estimatedLossReais: item.estimatedLossReais,
      recommendedLeadDays,
      recommendedTime: index === 0 ? '09:00' : index === 1 ? '11:30' : '18:00',
      recommendedFrequency,
      suggestedMessage: `Priorizar consumo de ${item.name} (${item.wastedCount}x no histórico de perdas) para evitar novo desperdício.`,
      sourceReason: 'most_wasted',
    });
  });

  if (suggestions.length < 4) {
    dataset.atRiskItems.forEach((riskItem) => {
      const key = riskItem.name.trim().toLowerCase();
      if (!key || seen.has(key) || suggestions.length >= 4) return;
      seen.add(key);

      suggestions.push({
        ingredientName: riskItem.name,
        category: riskItem.category || 'Outros',
        wastedCount: 1,
        estimatedLossReais: estimateItemWasteImpact(riskItem).lossReais,
        recommendedLeadDays: Math.max(1, Math.min(3, riskItem.daysRemaining || 2)),
        recommendedTime: '10:00',
        recommendedFrequency: 'daily',
        suggestedMessage: `Acompanhar validade de ${riskItem.name} com ${Math.max(1, Math.min(3, riskItem.daysRemaining || 2))} dia(s) de antecedência.`,
        sourceReason: 'recent_spoilage',
      });
    });
  }

  return suggestions.slice(0, 5);
}

export async function triggerWasteAlertReminderNotification(
  reminder: WasteAlertReminder
): Promise<boolean> {
  const title = `Alerta Anti-Desperdício: ${reminder.ingredientName}`;
  const body =
    reminder.customMessage?.trim() ||
    `Lembrete configurado (${reminder.leadDaysBeforeExpiry}d antes do vencimento): aproveite "${reminder.ingredientName}" hoje e evite perdas.`;

  try {
    playSfx('notification');
    vibrate([120, 60, 120]);
  } catch {
    // Ignore sensory fallback errors in headless environments
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('app:pantryExpiringAlert', {
        detail: {
          items: [
            {
              id: reminder.id,
              name: reminder.ingredientName,
              category: reminder.category,
              daysRemaining: reminder.leadDaysBeforeExpiry,
            },
          ],
          count: 1,
          title,
          body,
          actionLabel: 'Ver Análise de Desperdício',
        },
      })
    );
  }

  if (!reminder.pushEnabled) {
    return true;
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (
        registration &&
        registration.showNotification &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        await registration.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/icon-192.png',
          vibrate: [180, 80, 180],
          tag: `waste-alert-${reminder.id}`,
          renotify: true,
          data: { url: '/?tab=pantry', type: 'waste_alert_reminder' },
        } as any);
        return true;
      }
    } catch {
      // Continue to window Notification fallback
    }
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        tag: `waste-alert-${reminder.id}`,
      });
      return true;
    } catch {
      // Ignore notification fallback errors
    }
  }

  return false;
}

export async function evaluateDueWasteAlertReminders(
  reminders: WasteAlertReminder[],
  referenceDate: Date = new Date()
): Promise<{ triggeredIds: string[]; updatedReminders: WasteAlertReminder[] }> {
  if (!reminders || reminders.length === 0) {
    return { triggeredIds: [], updatedReminders: [] };
  }

  const todayStr = formatDateYYYYMMDD(referenceDate);
  const currentHHMM = `${String(referenceDate.getHours()).padStart(2, '0')}:${String(
    referenceDate.getMinutes()
  ).padStart(2, '0')}`;
  const dayOfWeek = referenceDate.getDay(); // 0=Sun..6=Sat

  const triggeredIds: string[] = [];
  let changed = false;

  const updatedReminders: WasteAlertReminder[] = [];
  for (const rem of reminders) {
    if (!rem.enabled || rem.lastTriggeredDate === todayStr) {
      updatedReminders.push(rem);
      continue;
    }

    const matchesFrequency =
      rem.frequency === 'daily' ||
      (rem.frequency === 'weekdays' && dayOfWeek >= 1 && dayOfWeek <= 5) ||
      (rem.frequency === 'weekly' && dayOfWeek === 1);

    if (!matchesFrequency || currentHHMM < (rem.reminderTime || '09:00')) {
      updatedReminders.push(rem);
      continue;
    }

    await triggerWasteAlertReminderNotification(rem);
    triggeredIds.push(rem.id);
    changed = true;
    updatedReminders.push({
      ...rem,
      lastTriggeredDate: todayStr,
      updatedAt: new Date().toISOString(),
    });
  }

  if (changed) {
    saveWasteAlertReminders(updatedReminders);
  }

  return { triggeredIds, updatedReminders };
}

/**
 * Consolidates the user's purchasing patterns across pantry inventory, scan history,
 * shopping lists, orders, and historical spoilage records for next-week waste forecasting.
 */
export async function collectUserPurchasePatterns(
  userId?: string | null,
  activePantryItems: PantrySpoilageInputItem[] = [],
  wasteRecords: PantryWasteRecord[] = []
): Promise<PurchasePatternItemSummary[]> {
  const map = new Map<
    string,
    {
      name: string;
      category: string;
      storageLocation?: 'despensa' | 'geladeira' | 'freezer';
      purchaseCount: number;
      historicalWasteCount: number;
      recentQuantity?: string;
      lastSeenAt?: string;
      sources: Set<'pantry' | 'scan_history' | 'shopping_list' | 'orders' | 'waste_history'>;
    }
  >();

  const touch = (
    rawName: string | undefined,
    source: 'pantry' | 'scan_history' | 'shopping_list' | 'orders' | 'waste_history',
    meta: {
      category?: string;
      storageLocation?: 'despensa' | 'geladeira' | 'freezer';
      quantity?: string;
      seenAt?: string;
      isWaste?: boolean;
      incrementPurchase?: number;
    } = {}
  ) => {
    const clean = (rawName || '').trim();
    if (!clean || clean.length < 2) return;
    const key = clean.toLowerCase();
    const existing = map.get(key);

    if (!existing) {
      map.set(key, {
        name: clean,
        category: meta.category || 'Outros',
        storageLocation: meta.storageLocation || 'geladeira',
        purchaseCount: meta.isWaste ? 0 : meta.incrementPurchase ?? 1,
        historicalWasteCount: meta.isWaste ? 1 : 0,
        recentQuantity: meta.quantity,
        lastSeenAt: meta.seenAt,
        sources: new Set([source]),
      });
    } else {
      existing.sources.add(source);
      if (meta.isWaste) {
        existing.historicalWasteCount += 1;
      } else {
        existing.purchaseCount += meta.incrementPurchase ?? 1;
      }
      if (meta.category && existing.category === 'Outros') {
        existing.category = meta.category;
      }
      if (meta.storageLocation) {
        existing.storageLocation = meta.storageLocation;
      }
      if (meta.quantity && !existing.recentQuantity) {
        existing.recentQuantity = meta.quantity;
      }
      if (meta.seenAt && (!existing.lastSeenAt || meta.seenAt > existing.lastSeenAt)) {
        existing.lastSeenAt = meta.seenAt;
      }
    }
  };

  // 1. Active pantry items
  activePantryItems.forEach((item) => {
    touch(item.name, 'pantry', {
      category: item.category,
      storageLocation: item.storageLocation,
      quantity: item.quantity,
      seenAt: item.addedAt,
      incrementPurchase: 1,
    });
  });

  // 2. Local scan history & shopping lists
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const scanRaw = localStorage.getItem('nutri_pantry_scan_history');
      if (scanRaw) {
        const scans = JSON.parse(scanRaw);
        if (Array.isArray(scans)) {
          scans.forEach((s: any) => {
            touch(s?.name, 'scan_history', {
              category: s?.category,
              storageLocation: s?.storageLocation,
              quantity: s?.quantity,
              seenAt: s?.scannedAt,
              incrementPurchase: 1,
            });
          });
        }
      }
    } catch {
      // Ignore parse failures
    }

    ['nutri_fridge_shopping', 'shopping_list'].forEach((storageKey) => {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            parsed.forEach((item: any) => {
              touch(item?.name || item?.ingredient, 'shopping_list', {
                category: item?.category,
                quantity: item?.amount || item?.quantity,
                incrementPurchase: 1,
              });
            });
          }
        }
      } catch {
        // Ignore parse failures
      }
    });
  }

  // 3. Firestore shoppingList & marketplace orders (when authenticated)
  const uid = auth?.currentUser?.uid || userId;
  if (auth?.currentUser && uid) {
    try {
      const shopSnap = await getDocs(collection(db, `users/${uid}/shoppingList`));
      if (shopSnap && !shopSnap.empty) {
        shopSnap.docs.forEach((d: any) => {
          const data = d.data();
          touch(data?.name || data?.itemName, 'shopping_list', {
            category: data?.category,
            quantity: data?.amount || data?.quantity,
            incrementPurchase: 1,
          });
        });
      }
    } catch {
      // Fall back gracefully
    }

    try {
      const orderSnap = await getDocs(collection(db, `users/${uid}/orders`));
      if (orderSnap && !orderSnap.empty) {
        orderSnap.docs.forEach((d: any) => {
          const data = d.data();
          const orderItems = Array.isArray(data?.items) ? data.items : [];
          orderItems.forEach((ordItem: any) => {
            touch(ordItem?.name || ordItem?.itemName || ordItem?.title, 'orders', {
              category: ordItem?.category,
              quantity: String(ordItem?.quantity || '1 un'),
              seenAt: typeof data?.createdAt === 'string' ? data.createdAt : undefined,
              incrementPurchase: Math.max(1, Math.min(5, Number(ordItem?.qty || ordItem?.count || 1))),
            });
          });
        });
      }
    } catch {
      // Fall back gracefully
    }
  }

  // 4. Historical spoilage / waste records
  wasteRecords.forEach((rec) => {
    touch(rec.name, 'waste_history', {
      category: rec.category,
      storageLocation: rec.storageLocation,
      quantity: rec.quantity,
      seenAt: rec.wastedAt,
      isWaste: true,
    });
  });

  const summaries: PurchasePatternItemSummary[] = Array.from(map.values()).map((entry) => {
    const shelfLife = estimateIngredientShelfLifeDays({
      name: entry.name,
      category: entry.category,
      storageLocation: entry.storageLocation,
    });

    return {
      name: entry.name,
      category: entry.category,
      storageLocation: entry.storageLocation,
      purchaseCount: Math.max(1, entry.purchaseCount || entry.historicalWasteCount),
      historicalWasteCount: entry.historicalWasteCount,
      estimatedShelfLifeDays: shelfLife,
      recentQuantity: entry.recentQuantity,
      lastSeenAt: entry.lastSeenAt,
      sources: Array.from(entry.sources),
    };
  });

  return summaries.sort((a, b) => {
    const scoreA = (a.purchaseCount + a.historicalWasteCount * 2) / Math.max(1, a.estimatedShelfLifeDays);
    const scoreB = (b.purchaseCount + b.historicalWasteCount * 2) / Math.max(1, b.estimatedShelfLifeDays);
    return scoreB - scoreA;
  });
}

/**
 * Dispatches a native push notification and service worker notification for expiring pantry items,
 * recommending a specific recipe from the QuickDishes catalog to avoid food waste.
 */
export async function sendPantryExpirationNotification(
  expiringItems: PantryItem[], 
  options: { force?: boolean; leadDays?: number; predictedTrigger?: boolean; referenceDate?: Date } = {}
): Promise<boolean> {
  if (!expiringItems || expiringItems.length === 0) return false;

  const count = expiringItems.length;
  const firstItem = expiringItems[0]?.name || 'Item da cozinha';
  const hasPredictedItem = Boolean(
    options.predictedTrigger ||
      expiringItems.some((item) => (item as PantryItemWithShelfLife).isPredictedExpiration)
  );
  const leadDays = options.leadDays ?? (hasPredictedItem ? PREDICTED_EXPIRATION_PUSH_LEAD_DAYS : getPantrySpoilageLeadDays());
  const minDaysRemaining = Math.min(
    ...expiringItems.map((i) =>
      typeof i.daysRemaining === 'number' && Number.isFinite(i.daysRemaining)
        ? i.daysRemaining
        : calculatePantryDaysRemaining(
            i.expirationDate || (i as PantryItemWithShelfLife).predictedExpirationDate,
            options.referenceDate
          )
    )
  );

  // Pick or recommend a specific Quick Dish recipe from curated catalog
  const suggestedRecipeName = expiringItems.length > 0 && expiringItems[0]?.category?.toLowerCase().includes('carne')
    ? 'Wrap Fit Integral de Frango Desfiado'
    : expiringItems.length > 0 && (expiringItems[0]?.category?.toLowerCase().includes('laticínio') || expiringItems[0]?.name?.toLowerCase().includes('ovo'))
    ? 'Omelete Proteico Gourmet com Vegetais'
    : 'Bowl Colorido com Legumes e Quinoa Real';

  const title = minDaysRemaining <= 0
    ? `⚠️ Atenção: ${firstItem} vence hoje!`
    : hasPredictedItem
    ? `⏳ Validade Prevista: ${firstItem} vence em ${minDaysRemaining} ${minDaysRemaining === 1 ? 'dia' : 'dias'}`
    : `Alerta de Validade (${count} ${count > 1 ? 'itens' : 'item'} a vencer em ≤${leadDays}d) ⏳`;

  const body = count === 1
    ? hasPredictedItem
      ? `"${firstItem}" tem validade estimada para vencer ${minDaysRemaining <= 0 ? 'hoje' : `em ${minDaysRemaining} ${minDaysRemaining === 1 ? 'dia' : 'dias'}`}. Sugestão de receita rápida: prepare "${suggestedRecipeName}" para evitar o desperdício!`
      : `"${firstItem}" vence ${minDaysRemaining <= 0 ? 'hoje' : `em ${minDaysRemaining}d`}. Sugestão de receita rápida: prepare "${suggestedRecipeName}" para evitar o desperdício!`
    : `"${firstItem}" e mais ${count - 1} alimento(s) vencem em breve. Prepare "${suggestedRecipeName}" para aproveitá-los!`;

  // Check rate limiting (at most once every 6 hours unless forced)
  const lastAlertTime = Number(localStorage.getItem('nutri_last_pantry_alert_time') || 0);
  const now = Date.now();
  const MIN_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours

  if (!options.force && now - lastAlertTime < MIN_INTERVAL_MS) {
    return false;
  }

  localStorage.setItem('nutri_last_pantry_alert_time', String(now));

  // Audio/sensory feedback
  try {
    playSfx('notification');
    vibrate([150, 80, 150]);
  } catch (e) {}

  // 1. Dispatch in-app custom event for banner/toast
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app:pantryExpiringAlert', {
      detail: {
        items: expiringItems,
        count,
        title,
        body,
        predictedTrigger: hasPredictedItem,
        recommendedRecipe: suggestedRecipeName,
        actionLabel: 'Cozinhar Prato Rápido 🍳'
      }
    }));
  }

  // 2. Send via Service Worker
  let swSent = false;
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration && registration.active) {
        registration.active.postMessage({
          type: 'SCHEDULE_PANTRY_NOTIFICATIONS',
          payload: {
            items: expiringItems,
            title,
            body
          }
        });
        swSent = true;
      }

      if (
        registration &&
        registration.showNotification &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        await registration.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/icon-192.png',
          vibrate: [200, 100, 200],
          tag: `pantry-spoilage-${now}`,
          data: { url: '/?tab=pantry', type: 'pantry_spoilage' },
          actions: [
            { action: 'open_pantry', title: 'Ver Despensa 🛒' },
            { action: 'dismiss', title: 'Fechar' }
          ]
        } as any);
        return true;
      }
    } catch (swErr) {
      console.warn('[PantrySpoilageChecker] Service Worker notification notice:', swErr);
    }
  }

  // 3. Fallback to native window Notification API
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png'
      });
      return true;
    } catch (nErr) {
      console.warn('[PantrySpoilageChecker] Fallback Notification notice:', nErr);
    }
  }

  return swSent;
}

/**
 * Performs a comprehensive pantry spoilage check across Firestore and localStorage,
 * computing estimated shelf-life from each ingredient's entry date and triggering a
 * push notification 2 days before predicted expiration.
 */
export async function checkPantrySpoilage(
  profileOrOptions?: UserProfile | null | PantrySpoilageCheckOptions, 
  maybeOptions?: PantrySpoilageCheckOptions
): Promise<PantryItemWithShelfLife[]> {
  let profile: UserProfile | null = null;
  let options: PantrySpoilageCheckOptions = {};

  if (
    profileOrOptions &&
    ('force' in (profileOrOptions as any) ||
      'leadDays' in (profileOrOptions as any) ||
      'predictedLeadDays' in (profileOrOptions as any) ||
      'referenceDate' in (profileOrOptions as any) ||
      'items' in (profileOrOptions as any))
  ) {
    options = profileOrOptions as PantrySpoilageCheckOptions;
  } else if (profileOrOptions) {
    profile = profileOrOptions as UserProfile;
    options = maybeOptions || {};
  } else {
    options = maybeOptions || {};
  }

  const userId = auth?.currentUser?.uid || profile?.id;
  let items: PantrySpoilageInputItem[] = Array.isArray(options.items) ? [...options.items] : [];

  // Check localStorage first unless items were explicitly supplied
  if (!Array.isArray(options.items)) {
    try {
      const local = localStorage.getItem('nutri_pantry_items');
      if (local) {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed)) {
          items = parsed;
        }
      }
    } catch (e) {}

    // Merge with Firestore if user is authenticated
    if (auth?.currentUser && userId) {
      try {
        const snapshot = await getDocs(collection(db, `users/${userId}/pantryItems`));
        if (!snapshot.empty) {
          const firestoreItems = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
          })) as PantrySpoilageInputItem[];

          // Merge without duplicates
          const seenIds = new Set(firestoreItems.map(i => i.id));
          const nonDuplicateLocal = items.filter(i => !seenIds.has(i.id));
          items = [...firestoreItems, ...nonDuplicateLocal];
        }
      } catch (firestoreErr) {
        console.warn('[PantrySpoilageChecker] Firestore fetch notice:', firestoreErr);
      }
    }
  }

  if (items.length === 0) return [];

  const leadDays = options.leadDays || getPantrySpoilageLeadDays();
  const predictedLeadDays = options.predictedLeadDays ?? options.leadDays ?? PREDICTED_EXPIRATION_PUSH_LEAD_DAYS;

  // Enrich every item with entry-date-based shelf life estimation
  const enrichedItems = items.map((item) => enrichPantryItemWithShelfLife(item, options.referenceDate));

  // Automatically record expired items detected by the spoilage tracker into historical waste records
  const expiredItems = enrichedItems.filter((item) => item.daysRemaining < 0);
  if (expiredItems.length > 0) {
    appendWasteRecordsBatch(expiredItems, undefined, options.referenceDate);
  }

  // Filter items expiring within configured lead time OR within 2 days of predicted shelf-life expiration
  const expiringItems = enrichedItems.filter((item) => {
    if (item.isPredictedExpiration) {
      return item.daysRemaining >= -1 && item.daysRemaining <= predictedLeadDays;
    }
    return item.daysRemaining >= -1 && item.daysRemaining <= leadDays;
  });

  if (expiringItems.length > 0) {
    const notifiedPredictedMap = getNotifiedPredictedPushKeys();
    const unnotifiedPredictedItems = expiringItems.filter((item) => {
      if (!item.isPredictedExpiration) return false;
      const key = `${item.id || item.name}_${item.predictedExpirationDate}`;
      return !notifiedPredictedMap[key];
    });

    const shouldForcePredictedPush = Boolean(options.force || unnotifiedPredictedItems.length > 0);
    await sendPantryExpirationNotification(expiringItems, {
      ...options,
      force: shouldForcePredictedPush,
      leadDays: unnotifiedPredictedItems.length > 0 ? predictedLeadDays : leadDays,
      predictedTrigger: unnotifiedPredictedItems.length > 0 || expiringItems.every((i) => i.isPredictedExpiration),
      referenceDate: options.referenceDate,
    });

    if (unnotifiedPredictedItems.length > 0) {
      markPredictedPushKeysAsNotified(unnotifiedPredictedItems);
    }
  }

  // Bridge nearing-expiry items automatically to Shopping List when enabled
  if (getAutoShoppingReplenishEnabled()) {
    const shoppingLeadDays = getAutoShoppingLeadDays();
    const nearingForShopping: ExpirationIntelligenceItemPrediction[] = enrichedItems
      .filter((item) => item.daysRemaining <= shoppingLeadDays)
      .map((item) => ({
        itemId: item.id,
        itemName: item.name,
        category: item.category,
        quantity: item.quantity,
        storageLocation: item.storageLocation,
        listedExpirationDate: item.expirationDate,
        predictedSpoilDate: item.predictedExpirationDate || item.expirationDate,
        predictedDaysUntilSpoil: item.daysRemaining,
        listedDaysRemaining: item.daysRemaining,
        usageVelocityLabel: item.isPredictedExpiration ? 'Estimativa de giro' : 'Prazo da embalagem',
        usageRatePerWeek: 0.7,
        spoilageRiskScore: item.daysRemaining <= 2 ? 90 : 70,
        spoilageRiskLevel: item.daysRemaining <= 2 ? 'crítico' : 'alto',
        predictionReason: 'Reposição preventiva baseada em proximidade de vencimento.',
        actionWindowLabel: item.daysRemaining <= 0 ? 'Vencido / Hoje' : `Usar em ${item.daysRemaining}d`,
      }));

    if (nearingForShopping.length > 0) {
      await syncExpiringPredictionsToShoppingList(nearingForShopping, {
        leadDays: shoppingLeadDays,
        autoOnly: true,
        userId,
        emitNotification: false,
      });
    }
  }

  return expiringItems;
}

/**
 * React hook that periodically checks for nearing-expiration pantry items
 * (including estimated shelf life calculated from ingredient entry date)
 * and triggers push notifications 2 days before predicted expiration to minimize food waste.
 */
export const usePantrySpoilageChecker = (
  profile: UserProfile | null,
  options: PantrySpoilageCheckOptions = {}
) => {
  const [expiringItems, setExpiringItems] = useState<PantryItemWithShelfLife[]>([]);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const profileRef = useRef(profile);
  profileRef.current = profile;

  const runCheck = useCallback(async () => {
    try {
      const results = await checkPantrySpoilage(profileRef.current, options);
      setExpiringItems(results);
      setLastCheckedAt(new Date().toISOString());
      return results;
    } catch {
      return [] as PantryItemWithShelfLife[];
    }
  }, [profile?.id, options.force, options.leadDays, options.predictedLeadDays]);

  useEffect(() => {
    // 1. Initial check on mount
    void runCheck();

    // 2. Check whenever user switches back to the tab
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runCheck();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // 3. Listen to lead days changes from Pantry configuration panel
    const handleLeadDaysChanged = () => {
      void runCheck();
    };
    window.addEventListener('nutri-pantry-lead-days-changed', handleLeadDaysChanged);

    // 4. Listen to pantry updates so newly added ingredients immediately evaluate shelf-life
    const handlePantryUpdated = () => {
      void runCheck();
    };
    window.addEventListener('pantry:updated', handlePantryUpdated);

    // 5. Periodic check every 45 minutes + custom waste alert schedule check
    const interval = setInterval(() => {
      void runCheck();
    }, 45 * 60 * 1000);

    const checkWasteReminders = () => {
      const saved = getWasteAlertReminders();
      if (saved.some((r) => r.enabled)) {
        void evaluateDueWasteAlertReminders(saved);
      }
    };
    checkWasteReminders();
    const reminderInterval = setInterval(checkWasteReminders, 60 * 1000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('nutri-pantry-lead-days-changed', handleLeadDaysChanged);
      window.removeEventListener('pantry:updated', handlePantryUpdated);
      clearInterval(interval);
      clearInterval(reminderInterval);
    };
  }, [runCheck]);

  return {
    checkNow: runCheck,
    expiringItems,
    lastCheckedAt,
  };
};
