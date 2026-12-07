import { PantryItem } from '../types';
import { safeGet, safeSet } from './storage';
import { auth, db, doc, setDoc } from './firebase';
import { getAverageLocalItemPrice, getItemUnit } from './priceMonitor';
import { normalizeIngredientKey, SHOPPING_CUSTOM_ITEMS_KEY, ShoppingCustomItem } from './expirationShoppingBridge';
import { getPantryWasteHistory } from '../hooks/usePantrySpoilageChecker';

export interface ProactiveReplacementItem {
  id: string;
  pantryItemId: string;
  name: string;
  category: string;
  storageLocation: 'despensa' | 'geladeira' | 'freezer';
  currentStockQuantity: string;
  daysRemaining: number;
  expirationDate: string;
  suggestedReplacementQuantity: string;
  estimatedConsumptionRate: string;
  historicalFrequencyCount: number;
  replacementReason: string;
  estimatedCost: number;
  unit: string;
  urgency: 'critica' | 'alta' | 'moderada';
  isInShoppingList: boolean;
  selected: boolean;
}

export interface ProactiveShoppingListResult {
  items: ProactiveReplacementItem[];
  totalNearingExpiry: number;
  totalSuggestedCost: number;
  criticalCount: number;
  highCount: number;
}

/**
 * Standard Brazilian household consumption benchmarks and packaging units
 */
const CATEGORY_CONSUMPTION_BENCHMARKS: Record<
  string,
  { defaultQty: string; rate: string; factorMultiplier: number }
> = {
  'Proteínas & Carnes': {
    defaultQty: '1 kg',
    rate: 'Consumo regular de 3 a 5 refeições/semana (~500g a 1kg)',
    factorMultiplier: 1.0,
  },
  'Laticínios & Ovos': {
    defaultQty: '1 dúzia',
    rate: 'Consumo diário em cafés e lanches (~2 a 4 un/dia)',
    factorMultiplier: 1.0,
  },
  'Vegetais & Frutas': {
    defaultQty: '1 kg',
    rate: 'Consumo médio de 1 a 2 porções/dia para fibras e vitaminas',
    factorMultiplier: 1.0,
  },
  'Grãos & Massas': {
    defaultQty: '1 kg',
    rate: 'Base energética semanal de carboidratos complexos',
    factorMultiplier: 1.0,
  },
  'Temperos & Molhos': {
    defaultQty: '500ml',
    rate: 'Preparo diário das principais refeições',
    factorMultiplier: 1.0,
  },
  'Bebidas': {
    defaultQty: '1 Litro',
    rate: 'Consumo diário ao longo da semana',
    factorMultiplier: 1.0,
  },
  'Outros': {
    defaultQty: '1 unidade',
    rate: 'Reposição de estoque básico',
    factorMultiplier: 1.0,
  },
};

/**
 * Computes historical consumption frequency by inspecting:
 * 1. Pantry items (both current and past)
 * 2. Scan history (items scanned repeatedly)
 * 3. Fresh items marked consumed without waste
 * 4. Spoilage history
 */
export function calculateItemHistoricalFrequency(itemName: string): number {
  const normTarget = normalizeIngredientKey(itemName);
  if (!normTarget) return 1;

  let frequency = 1;

  // 1. Scan history
  try {
    const rawScans = safeGet('nutri_pantry_scan_history');
    if (rawScans) {
      const scans = JSON.parse(rawScans);
      if (Array.isArray(scans)) {
        const matches = scans.filter(
          (s) => s && s.name && normalizeIngredientKey(s.name).includes(normTarget)
        );
        frequency += matches.length;
      }
    }
  } catch {}

  // 2. Consumed history & consumed fresh count
  try {
    const rawConsumedHistory = safeGet('nutri_pantry_consumed_history');
    if (rawConsumedHistory) {
      const consumedList = JSON.parse(rawConsumedHistory);
      if (Array.isArray(consumedList)) {
        const matches = consumedList.filter(
          (c) => c && c.name && normalizeIngredientKey(c.name).includes(normTarget)
        );
        frequency += matches.length;
      }
    }
    const rawConsumed = safeGet('nutri_consumed_fresh_count');
    if (rawConsumed && Number(rawConsumed) > 0) {
      frequency += Math.min(3, Math.floor(Number(rawConsumed) / 3));
    }
  } catch {}

  // 3. Spoilage/waste records
  try {
    const wasteHistory = getPantryWasteHistory();
    const wasteMatches = wasteHistory.filter(
      (w) => w && w.name && normalizeIngredientKey(w.name).includes(normTarget)
    );
    frequency += wasteMatches.length;
  } catch {}

  return frequency;
}

/**
 * Calculates optimal replacement quantity based on item name, category,
 * current stock, and user historical frequency.
 */
export function computeReplacementQuantity(
  name: string,
  category: string,
  currentQty: string = '',
  historicalFreq: number = 1
): { replacementQty: string; consumptionRate: string; reason: string } {
  const lowerName = name.toLowerCase();
  const lowerQty = currentQty.toLowerCase();

  // 1. Ovos
  if (/(ovos?|gema|clara)/.test(lowerName)) {
    const qty = historicalFreq >= 3 ? '1 cartela (30 un)' : '1 dúzia';
    return {
      replacementQty: qty,
      consumptionRate: 'Consumo diário de ~2 a 4 ovos/dia para atingir meta de proteína',
      reason: `Consumo frequente identificado (${historicalFreq}x no histórico). Sugerimos repor ${qty} para manter sua meta diária de macronutrientes.`,
    };
  }

  // 2. Peito de Frango & Carnes
  if (/(frango|peito de frango|filé de frango)/.test(lowerName)) {
    const qty = historicalFreq >= 3 ? '1.5 kg' : '1 kg';
    return {
      replacementQty: qty,
      consumptionRate: 'Consumo regular de 4 a 6 refeições proteicas por semana (~200g/porção)',
      reason: `Item base da sua dieta. Com base no histórico de refeições, sugerimos ${qty} para abastecer a semana inteira.`,
    };
  }

  if (/(carne|bife|patinho|alcatra|moída|moida)/.test(lowerName)) {
    return {
      replacementQty: '1 kg',
      consumptionRate: 'Consumo médio de 2 a 3 porções/semana de carne magra',
      reason: 'Reposição recomendada de 1 kg para cobrir os almoços planejados da semana.',
    };
  }

  if (/(peixe|salmão|salmao|tilápia|tilapia|atum)/.test(lowerName)) {
    return {
      replacementQty: '500g a 1 kg',
      consumptionRate: 'Consumo de peixes ricos em ômega-3 (1 a 2x por semana)',
      reason: 'Porção ideal para preparo fresco no dia seguinte à compra.',
    };
  }

  // 3. Laticínios
  if (/(leite|desnatado|integral|vegetal)/.test(lowerName)) {
    const qty = historicalFreq >= 2 ? '2 Litros' : '1 Litro';
    return {
      replacementQty: qty,
      consumptionRate: 'Consumo médio matinal de ~250ml/dia',
      reason: `Giro rápido no café da manhã e shakes. Sugerimos repor ${qty}.`,
    };
  }

  if (/(iogurte|grego|natural|kefir)/.test(lowerName)) {
    const qty = historicalFreq >= 3 ? '4 potes (bandeja)' : '2 potes';
    return {
      replacementQty: qty,
      consumptionRate: 'Consumo de 1 pote/dia em lanches intermediários',
      reason: `Probiótico essencial. Sugerimos ${qty} para suprir os lanches planejados.`,
    };
  }

  if (/(queijo|mussarela|ricota|cottage|minas)/.test(lowerName)) {
    return {
      replacementQty: '300g',
      consumptionRate: 'Consumo diário em tapiocas, torradas e omeletes',
      reason: 'Quantidade fresca recomendada para evitar ressecamento e perdas.',
    };
  }

  // 4. Vegetais & Frutas
  if (/(banana|maçã|maca|manga|laranja)/.test(lowerName)) {
    return {
      replacementQty: '1 dúzia (~1 kg)',
      consumptionRate: 'Consumo diário de frutas in natura pré/pós-treino',
      reason: 'Fruta com alta velocidade de giro no seu plano alimentar.',
    };
  }

  if (/(tomate|abobrinha|cenoura|cebola|batata)/.test(lowerName)) {
    return {
      replacementQty: '6 unidades (~1 kg)',
      consumptionRate: 'Base de saladas e cozidos das principais refeições',
      reason: 'Reposição de vegetais frescos para manter o consumo de micronutrientes.',
    };
  }

  if (/(alface|espinafre|couve|rúcula|rucula|folhas)/.test(lowerName)) {
    return {
      replacementQty: '1 maço fresco',
      consumptionRate: 'Consumo rápido em até 4 dias para preservar crocância e clorofila',
      reason: 'Alimento delicado: compre 1 maço para consumo imediato nos primeiros dias da semana.',
    };
  }

  // 5. Grãos & Massas
  if (/(arroz|feijão|feijao|lentilha|grão)/.test(lowerName)) {
    return {
      replacementQty: '1 kg',
      consumptionRate: 'Consumo diário nas refeições principais',
      reason: 'Pacote padrão de 1kg para suprir seu estoque seco por 1 a 2 semanas.',
    };
  }

  if (/(aveia|quinoa|granola)/.test(lowerName)) {
    return {
      replacementQty: '1 pacote (400g)',
      consumptionRate: 'Consumo diário matinal de fibras beta-glucanas (~40g/dia)',
      reason: 'Mantém sua rotina matinal sacietógena e índice glicêmico estável.',
    };
  }

  // 6. Temperos & Molhos
  if (/(azeite|óleo|oleo)/.test(lowerName)) {
    return {
      replacementQty: '1 garrafa (500ml)',
      consumptionRate: 'Uso diário para temperar e saltear (~15ml/dia)',
      reason: 'Gordura saudável monoinsaturada indispensável na sua culinária.',
    };
  }

  // Category fallback
  const catBenchmark = CATEGORY_CONSUMPTION_BENCHMARKS[category] || CATEGORY_CONSUMPTION_BENCHMARKS['Outros'];
  
  // If current quantity had a number, scale smartly
  const numMatch = /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l|unidades?|un|pct|caixas?|potes?)/i.exec(lowerQty);
  if (numMatch) {
    const val = Number(numMatch[1].replace(',', '.'));
    const unit = numMatch[2];
    const scaledVal = Math.round(val * (historicalFreq >= 2 ? 1.5 : 1.0) * 10) / 10;
    return {
      replacementQty: `${scaledVal} ${unit}`,
      consumptionRate: catBenchmark.rate,
      reason: `Calculado com base na quantidade consumida anteriormente (${currentQty}) e frequência histórica (${historicalFreq}x).`,
    };
  }

  return {
    replacementQty: catBenchmark.defaultQty,
    consumptionRate: catBenchmark.rate,
    reason: `Reposição recomendada para a categoria ${category} conforme seu histórico de consumo.`,
  };
}

/**
 * Analyzes items nearing expiration in the pantry and builds the Proactive Shopping List.
 */
export function analyzeProactiveReplacements(
  pantryItems: PantryItem[],
  options: {
    leadDaysThreshold?: number;
    existingShoppingItems?: ShoppingCustomItem[];
  } = {}
): ProactiveShoppingListResult {
  if (!Array.isArray(pantryItems) || pantryItems.length === 0) {
    return {
      items: [],
      totalNearingExpiry: 0,
      totalSuggestedCost: 0,
      criticalCount: 0,
      highCount: 0,
    };
  }

  const threshold = options.leadDaysThreshold ?? 4;
  const existingList = options.existingShoppingItems || [];
  const existingNamesSet = new Set(
    existingList.map((item) => normalizeIngredientKey(item.name))
  );

  // Filter items expiring soon or already expired
  const nearingItems = pantryItems.filter((item) => {
    const days = typeof item.daysRemaining === 'number' ? item.daysRemaining : 99;
    return days <= threshold || item.status === 'perto_vencimento' || item.status === 'vencido';
  });

  const proactiveItems: ProactiveReplacementItem[] = nearingItems.map((item, idx) => {
    const days = typeof item.daysRemaining === 'number' ? item.daysRemaining : 0;
    const historicalFreq = calculateItemHistoricalFrequency(item.name);
    const replacementInfo = computeReplacementQuantity(
      item.name,
      item.category || 'Outros',
      item.quantity,
      historicalFreq
    );

    const price = getAverageLocalItemPrice(item.name);
    const unit = getItemUnit(item.name);

    let urgency: 'critica' | 'alta' | 'moderada' = 'moderada';
    if (days <= 1) urgency = 'critica';
    else if (days <= 3) urgency = 'alta';

    const normName = normalizeIngredientKey(item.name);
    const isInShoppingList = existingNamesSet.has(normName);

    return {
      id: `proactive-repl-${item.id || idx}-${Date.now()}`,
      pantryItemId: item.id,
      name: item.name,
      category: item.category || 'Outros',
      storageLocation: item.storageLocation || 'geladeira',
      currentStockQuantity: item.quantity || '1 unidade',
      daysRemaining: days,
      expirationDate: item.expirationDate || new Date().toISOString().split('T')[0],
      suggestedReplacementQuantity: replacementInfo.replacementQty,
      estimatedConsumptionRate: replacementInfo.consumptionRate,
      historicalFrequencyCount: historicalFreq,
      replacementReason: replacementInfo.reason,
      estimatedCost: price,
      unit,
      urgency,
      isInShoppingList,
      selected: !isInShoppingList, // Auto-select items not yet on the shopping list
    };
  });

  // Sort by urgency: crítica first, then alta, then moderada
  proactiveItems.sort((a, b) => {
    const urgencyOrder = { critica: 0, alta: 1, moderada: 2 };
    if (urgencyOrder[a.urgency] !== urgencyOrder[b.urgency]) {
      return urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
    }
    return a.daysRemaining - b.daysRemaining;
  });

  const totalSuggestedCost = Number(
    proactiveItems
      .filter((i) => i.selected)
      .reduce((acc, i) => acc + (i.estimatedCost || 0), 0)
      .toFixed(2)
  );

  const criticalCount = proactiveItems.filter((i) => i.urgency === 'critica').length;
  const highCount = proactiveItems.filter((i) => i.urgency === 'alta').length;

  return {
    items: proactiveItems,
    totalNearingExpiry: proactiveItems.length,
    totalSuggestedCost,
    criticalCount,
    highCount,
  };
}

/**
 * Synchronizes selected proactive replenishment items directly into the user's shopping list.
 */
export async function syncProactiveItemsToShoppingList(
  itemsToSync: ProactiveReplacementItem[],
  options: { userId?: string | null; emitNotification?: boolean } = {}
): Promise<{ addedCount: number; addedItems: ShoppingCustomItem[] }> {
  if (!Array.isArray(itemsToSync) || itemsToSync.length === 0) {
    return { addedCount: 0, addedItems: [] };
  }

  let existingCustom: ShoppingCustomItem[] = [];
  try {
    const raw = safeGet(SHOPPING_CUSTOM_ITEMS_KEY);
    if (raw) existingCustom = JSON.parse(raw);
  } catch {}

  const existingNames = new Set(existingCustom.map((i) => normalizeIngredientKey(i.name)));
  const addedItems: ShoppingCustomItem[] = [];
  const nowIso = new Date().toISOString();
  const nowTs = Date.now();

  itemsToSync.forEach((item, idx) => {
    const norm = normalizeIngredientKey(item.name);
    if (!norm || existingNames.has(norm)) return;

    const newItem: ShoppingCustomItem = {
      id: `shop_proactive_${item.pantryItemId.replace(/[^a-zA-Z0-9_-]/g, '_')}_${nowTs}_${idx}`,
      name: item.name,
      quantity: item.suggestedReplacementQuantity,
      category: item.category,
      checked: false,
      addedAt: nowIso,
      source: 'proactive-replenishment',
      predictedSpoilDate: item.expirationDate,
      daysUntilSpoil: item.daysRemaining,
    };

    addedItems.push(newItem);
    existingNames.add(norm);
  });

  if (addedItems.length === 0) {
    return { addedCount: 0, addedItems: [] };
  }

  const updatedList = [...existingCustom, ...addedItems];
  safeSet(SHOPPING_CUSTOM_ITEMS_KEY, JSON.stringify(updatedList));

  // Dispatch custom events to inform React components
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('nutri:shopping-list-updated', {
        detail: {
          source: 'proactive-replenishment',
          addedCount: addedItems.length,
          items: addedItems,
        },
      })
    );

    if (options.emitNotification !== false) {
      const namesStr = addedItems
        .slice(0, 3)
        .map((i) => `${i.name} (${i.quantity || '1 un'})`)
        .join(', ');
      const extra = addedItems.length > 3 ? ` e mais ${addedItems.length - 3}` : '';

      window.dispatchEvent(
        new CustomEvent('app:notification', {
          detail: {
            id: `proactive-shop-${nowTs}`,
            title: 'Lista de Compras Proativa Atualizada! 🛒',
            message: `${namesStr}${extra} adicionados para reposição preventiva com base no seu consumo histórico.`,
            type: 'success',
          },
        })
      );
    }
  }

  // Persist to Firestore if authenticated
  const targetUid = options.userId || auth?.currentUser?.uid;
  if (targetUid && typeof setDoc === 'function' && typeof doc === 'function' && db) {
    for (const it of addedItems) {
      if (!it.id) continue;
      try {
        await setDoc(doc(db, 'users', targetUid, 'shoppingList', it.id), it, { merge: true });
      } catch (e) {
        console.warn('Aviso ao sincronizar item proativo no Firestore:', e);
      }
    }
  }

  return {
    addedCount: addedItems.length,
    addedItems,
  };
}
