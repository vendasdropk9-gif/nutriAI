const HEIGHT_RANGE_CM = { min: 100, max: 220 };
const WEIGHT_RANGE_KG = { min: 30, max: 300 };
const AGE_RANGE_YEARS = { min: 12, max: 120 };

function isWithinRange(value: unknown, range: { min: number; max: number }): boolean {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) && numericValue >= range.min && numericValue <= range.max;
}

export function isValidHeight(value: unknown): boolean {
  return isWithinRange(value, HEIGHT_RANGE_CM);
}

export function isValidWeight(value: unknown): boolean {
  return isWithinRange(value, WEIGHT_RANGE_KG);
}

export function isValidAge(value: unknown): boolean {
  return isWithinRange(value, AGE_RANGE_YEARS);
}

function normalizeProfileItem(value: string): string {
  return value.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function prepareProfileListsForDisplay(restrictions: string[] = [], allergies: string[] = []) {
  const seen = new Set<string>();
  const normalizeList = (items: string[]) =>
    items.filter((item) => {
      const normalized = normalizeProfileItem(item);
      if (!normalized || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });

  const visibleRestrictions = normalizeList(restrictions);
  const visibleAllergies = normalizeList(allergies);
  const allItems = [...visibleRestrictions, ...visibleAllergies].map(normalizeProfileItem);
  const hasVeganConflict =
    allItems.some((item) => /\bvegano?s?\b/.test(item)) &&
    allItems.some((item) => /\b(ovo|ovos|egg|eggs|peixe|frutos do mar|mariscos|camarao)\b/.test(item));
  const hasDuplicates =
    restrictions.length + allergies.length > visibleRestrictions.length + visibleAllergies.length;

  return {
    restrictions: visibleRestrictions,
    allergies: visibleAllergies,
    needsReview: hasDuplicates || hasVeganConflict,
  };
}
