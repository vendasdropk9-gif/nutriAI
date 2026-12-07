export const PANTRY_PACKAGING_CATEGORIES = [
  'Proteínas & Carnes',
  'Laticínios & Ovos',
  'Vegetais & Frutas',
  'Grãos & Massas',
  'Temperos & Molhos',
  'Bebidas',
  'Outros',
] as const;

export type PantryPackagingCategory = (typeof PANTRY_PACKAGING_CATEGORIES)[number];

export const PANTRY_CATEGORY_SHELF_LIFE_DAYS: Record<string, number> = {
  'Laticínios & Ovos': 7,
  'Proteínas & Carnes': 4,
  'Vegetais & Frutas': 6,
  'Grãos & Massas': 180,
  'Temperos & Molhos': 90,
  Bebidas: 45,
  Outros: 15,
};

export interface PantryPackagingAnalysisResult {
  identified: boolean;
  name: string;
  brand: string;
  barcode: string;
  quantity: string;
  category: string;
  storageLocation: 'despensa' | 'geladeira' | 'freezer';
  expirationDate: string;
  estimatedShelfLifeDays: number;
  expirationSource: 'printed' | 'estimated';
  confidenceNote: string;
}

function toIsoDate(year: number, month: number, day: number): string | null {
  if (year < 2020 || year > 2045 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function addDaysToIsoDate(days: number, now: Date = new Date()): string {
  const safeDays = Number.isFinite(days) && days > 0 ? Math.min(Math.round(days), 3650) : 10;
  const target = new Date(now.getTime() + safeDays * 86400000);
  return target.toISOString().split('T')[0];
}

export function normalizeExpirationDateInput(
  rawDate?: string | null,
  fallbackDays: number = 10,
  now: Date = new Date()
): { expirationDate: string; expirationSource: 'printed' | 'estimated' } {
  const cleaned = (rawDate || '').trim();
  if (cleaned) {
    const isoMatch = cleaned.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (isoMatch) {
      const iso = toIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
      if (iso) return { expirationDate: iso, expirationSource: 'printed' };
    }

    const brFullMatch = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (brFullMatch) {
      const rawYear = Number(brFullMatch[3]);
      const year = brFullMatch[3].length === 2 ? 2000 + rawYear : rawYear;
      const iso = toIsoDate(year, Number(brFullMatch[2]), Number(brFullMatch[1]));
      if (iso) return { expirationDate: iso, expirationSource: 'printed' };
    }

    const monthYearMatch = cleaned.match(/^(\d{1,2})[-/.](\d{2,4})$/);
    if (monthYearMatch) {
      const month = Number(monthYearMatch[1]);
      const rawYear = Number(monthYearMatch[2]);
      const year = monthYearMatch[2].length === 2 ? 2000 + rawYear : rawYear;
      if (month >= 1 && month <= 12 && year >= 2020 && year <= 2045) {
        const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const iso = toIsoDate(year, month, lastDay);
        if (iso) return { expirationDate: iso, expirationSource: 'printed' };
      }
    }
  }

  return {
    expirationDate: addDaysToIsoDate(fallbackDays, now),
    expirationSource: 'estimated',
  };
}

export function normalizePantryCategory(rawCategory?: string | null, nameHint?: string | null): string {
  const exact = PANTRY_PACKAGING_CATEGORIES.find(
    (c) => c.toLowerCase() === (rawCategory || '').trim().toLowerCase()
  );
  if (exact) return exact;

  const text = `${rawCategory || ''} ${nameHint || ''}`.toLowerCase();
  if (/leite|iogurte|queijo|ovo|manteiga|requeij|creme de leite|latic/.test(text)) {
    return 'Laticínios & Ovos';
  }
  if (/carne|frango|peixe|atum|sardinha|bacon|presunto|bife|prote/.test(text)) {
    return 'Proteínas & Carnes';
  }
  if (/fruta|legume|verdura|tomate|cebola|alface|cenoura|batata|ma[cç][aã]|banana|vegeta/.test(text)) {
    return 'Vegetais & Frutas';
  }
  if (/arroz|feij|macarr|massa|aveia|farinha|p[aã]o|cereal|granola|gr[aã]o|biscoito/.test(text)) {
    return 'Grãos & Massas';
  }
  if (/azeite|molho|tempero|sal|pimenta|vinagre|shoyu|ketchup|mostarda|extrato/.test(text)) {
    return 'Temperos & Molhos';
  }
  if (/suco|agua|[áa]gua|caf[eé]|ch[aá]|refri|bebida|vinho|cerveja/.test(text)) {
    return 'Bebidas';
  }
  return 'Outros';
}

export function inferStorageLocation(
  category: string,
  rawLocation?: string | null
): 'despensa' | 'geladeira' | 'freezer' {
  const loc = (rawLocation || '').trim().toLowerCase();
  if (loc === 'freezer' || loc === 'congelador') return 'freezer';
  if (loc === 'geladeira' || loc === 'refrigerador') return 'geladeira';
  if (loc === 'despensa') return 'despensa';

  if (category === 'Laticínios & Ovos' || category === 'Proteínas & Carnes' || category === 'Vegetais & Frutas') {
    return 'geladeira';
  }
  return 'despensa';
}
