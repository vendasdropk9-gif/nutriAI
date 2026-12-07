/**
 * Helpers for PantryScanner Recent Scans list:
 * - Smart quantity stepping (+/-) preserving Portuguese/English units
 * - Freshness expiration date resolution on quick re-add
 */

export function adjustScannedQuantity(rawQuantity: string, delta: 1 | -1): string {
  const trimmed = (rawQuantity || '').trim();
  if (!trimmed) {
    return delta > 0 ? '2 unidades' : '1 unidade';
  }

  const match = trimmed.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (!match) {
    return delta > 0 ? `2 ${trimmed}` : trimmed;
  }

  const numericStr = match[1].replace(',', '.');
  const currentVal = parseFloat(numericStr);
  const unitRaw = (match[2] || '').trim();
  const unitLower = unitRaw.toLowerCase();

  if (isNaN(currentVal)) {
    return trimmed;
  }

  // Determine smart step size based on unit & magnitude
  let step = 1;
  if (unitLower === 'g' || unitLower === 'gr' || unitLower === 'gramas' || unitLower === 'ml') {
    if (currentVal >= 100) step = 100;
    else if (currentVal >= 20) step = 10;
    else step = 5;
  } else if (unitLower === 'kg' || unitLower === 'l' || unitLower === 'litro' || unitLower === 'litros') {
    step = currentVal < 2 && currentVal % 1 !== 0 ? 0.5 : 1;
  }

  const minVal = step >= 10 ? step : unitLower === 'kg' || unitLower === 'l' ? 0.5 : 1;
  const nextRaw = currentVal + delta * step;
  const nextVal = Math.max(minVal, Math.round(nextRaw * 100) / 100);

  // Format unit pluralization cleanly for "unidade" / "unidades", "pote" / "potes", etc.
  let formattedUnit = unitRaw;
  if (unitLower === 'unidade' && nextVal > 1) {
    formattedUnit = 'unidades';
  } else if (unitLower === 'unidades' && nextVal === 1) {
    formattedUnit = 'unidade';
  } else if (unitLower === 'pote' && nextVal > 1) {
    formattedUnit = 'potes';
  } else if (unitLower === 'potes' && nextVal === 1) {
    formattedUnit = 'pote';
  } else if (unitLower === 'caixa' && nextVal > 1) {
    formattedUnit = 'caixas';
  } else if (unitLower === 'caixas' && nextVal === 1) {
    formattedUnit = 'caixa';
  } else if (unitLower === 'litro' && nextVal > 1) {
    formattedUnit = 'litros';
  } else if (unitLower === 'litros' && nextVal === 1) {
    formattedUnit = 'litro';
  }

  const formattedNum = Number.isInteger(nextVal)
    ? String(nextVal)
    : String(nextVal).replace('.', ',');

  if (!formattedUnit) {
    return `${formattedNum} ${nextVal === 1 ? 'unidade' : 'unidades'}`;
  }

  // Keep compact units like 500g, 250ml, 1L attached if originally attached
  const hadSpace = /^\d+(?:[.,]\d+)?\s+\S/.test(trimmed);
  if (!hadSpace && (unitLower === 'g' || unitLower === 'ml' || unitLower === 'kg' || unitLower === 'l')) {
    return `${formattedNum}${formattedUnit}`;
  }

  return `${formattedNum} ${formattedUnit}`;
}

export function resolveReAddExpirationDate(
  recordedExpirationDate: string,
  category: string,
  presetDaysByCategory: Record<string, number>
): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (recordedExpirationDate) {
    const parsed = new Date(recordedExpirationDate);
    parsed.setHours(0, 0, 0, 0);
    if (!isNaN(parsed.getTime()) && parsed.getTime() > today.getTime()) {
      return recordedExpirationDate;
    }
  }

  const defaultDays = presetDaysByCategory[category] ?? 10;
  const freshDate = new Date(today.getTime() + defaultDays * 86400000);
  return freshDate.toISOString().split('T')[0];
}
