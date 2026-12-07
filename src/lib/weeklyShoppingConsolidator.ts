import { MealPlan, PantryItem } from '../types';
import { getAverageLocalItemPrice, getItemUnit } from './priceMonitor';
import { safeGet, safeSet } from './storage';

export type SupermarketSection =
  | 'Hortifrúti'
  | 'Laticínios & Ovos'
  | 'Carnes, Aves & Peixes'
  | 'Grãos, Cereais & Padaria'
  | 'Mercearia & Temperos'
  | 'Bebidas & Outros';

export interface SupermarketSectionMeta {
  id: SupermarketSection;
  label: string;
  icon: string;
  color: string;
  order: number;
}

export const SUPERMARKET_SECTIONS: SupermarketSectionMeta[] = [
  { id: 'Hortifrúti', label: 'Hortifrúti', icon: '🥬', color: '#10B981', order: 1 },
  { id: 'Laticínios & Ovos', label: 'Laticínios & Ovos', icon: '🥛', color: '#3B82F6', order: 2 },
  { id: 'Carnes, Aves & Peixes', label: 'Carnes, Aves & Peixes', icon: '🥩', color: '#F43F5E', order: 3 },
  { id: 'Grãos, Cereais & Padaria', label: 'Grãos, Cereais & Padaria', icon: '🌾', color: '#8B5CF6', order: 4 },
  { id: 'Mercearia & Temperos', label: 'Mercearia & Temperos', icon: '🥫', color: '#F59E0B', order: 5 },
  { id: 'Bebidas & Outros', label: 'Bebidas & Outros', icon: '🥤', color: '#64748B', order: 6 },
];

export const SHOPPING_HAVE_AT_HOME_KEY = 'nutri-shopping-have-at-home';

export interface ParsedIngredient {
  quantity: number | null;
  unit: string;
  cleanName: string;
  normalizedKey: string;
  originalRaw: string;
}

export interface ConsolidatedRecipeUsage {
  day: string;
  mealType: string;
  recipeName: string;
  rawIngredient: string;
}

export interface ConsolidatedShoppingItem {
  id: string;
  normalizedKey: string;
  name: string;
  section: SupermarketSection;
  consolidatedQuantity: string;
  totalEstimatedPrice: number;
  unitLabel: string;
  occurrences: number;
  recipesUsed: ConsolidatedRecipeUsage[];
  inPantry: boolean;
  pantryMatchName?: string;
  pantryMatchQuantity?: string;
  haveAtHome: boolean;
}

export interface WeeklyConsolidatedResult {
  items: ConsolidatedShoppingItem[];
  bySection: Record<SupermarketSection, ConsolidatedShoppingItem[]>;
  totalUniqueItems: number;
  totalRecipesScanned: number;
  toBuyCount: number;
  haveAtHomeCount: number;
  estimatedToBuyCost: number;
  estimatedFullCost: number;
}

function stripAccents(str: string): string {
  return (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function normalizeConsolidationKey(name: string): string {
  let s = stripAccents(name).toLowerCase().trim();
  // Remove punctuation & descriptors
  s = s
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[.,;:!?/]+/g, ' ')
    .replace(/\b(a gosto|picado|picada|picados|picadas|fatiado|fatiada|fatiados|cozido|cozida|grelhado|grelhada|assado|assada|ralado|ralada|moido|moida|em cubos|fresco|fresca|organico|organica|natural|integral|desnatado|light|maduro|madura|maduros|inteiros?|finos?|grossos?)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Basic singularization for Portuguese words so "ovo" and "ovos" or "tomate" and "tomates" merge
  s = s
    .split(' ')
    .map((word) => {
      if (word.length > 3 && word.endsWith('es') && !/(mes|res)$/.test(word)) {
        if (word.endsWith('oes')) return word.slice(0, -3) + 'ao';
        if (word.endsWith('aes')) return word.slice(0, -3) + 'ao';
        return word.slice(0, -1); // tomates -> tomate, legum -> leave alone
      }
      if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('as')) {
        return word.slice(0, -1);
      }
      if (word.length > 4 && word.endsWith('s')) {
        return word.slice(0, -1);
      }
      return word;
    })
    .filter((w) => !['de', 'da', 'do', 'das', 'dos', 'em', 'com', 'para', 'e', 'ou'].includes(w))
    .join(' ')
    .trim();

  return s || stripAccents(name).toLowerCase().trim();
}

export function categorizeToSupermarketSection(name: string): SupermarketSection {
  const n = stripAccents(name).toLowerCase();

  // Bebidas vegetais check before Laticínios
  if (
    /(leite\s+de\s+(coco|amendoa|aveia|soja|castanha|arroz)|leite\s+vegetal|agua\s+de\s+coco|cha\s|kombucha|whey|proteina\s+em\s+po|suco\s)/.test(
      n
    )
  ) {
    return 'Bebidas & Outros';
  }

  // Laticínios & Ovos
  if (
    /(ovo|ovos|clara|gema|leite|iogurte|yogurt|queijo|mussarela|mucarela|ricota|cottage|minas|parmesao|cheddar|requeijao|cream cheese|manteiga|creme de leite|coalhada|kefir)/.test(
      n
    )
  ) {
    return 'Laticínios & Ovos';
  }

  // Carnes, Aves & Peixes
  if (
    /(frango|peito de frango|file de frango|sobrecoxa|carne|bife|patinho|alcatra|acem|picanha|file mignon|musculo|moida|porco|suino|lombo|peru|peixe|salmao|tilapia|atum|sardinha|bacalhau|camarao|presunto|peito de peru)/.test(
      n
    )
  ) {
    return 'Carnes, Aves & Peixes';
  }

  // Hortifrúti
  if (
    /(banana|morango|maca|laranja|abacate|limao|mamao|melancia|melao|uva|abacaxi|manga|kiwi|pera|pessego|ameixa|maracuja|goiaba|framboesa|mirtilo|blueberry|fruta|tomate|alface|espinafre|rucula|agriao|acelga|couve|repolho|brocolis|couve-flor|abobora|cenoura|abobrinha|chuchu|berinjela|batata|mandioca|aipim|inhame|beterraba|cebola|alho|pimentao|pepino|vagem|milho|quiabo|cogumelo|shimeji|shitake|champignon|salsa|salsinha|coentro|cebolinha|hortela|manjericao|alecrim|gengibre|cheiro verde|folha|salada|verdura|legume)/.test(
      n
    )
  ) {
    return 'Hortifrúti';
  }

  // Grãos, Cereais & Padaria
  if (
    /(aveia|arroz|feijao|lentilha|grao de bico|ervilha|quinoa|chia|linhaca|granola|castanha|amendoa|nozes|amendoim|pasta de amendoim|pao|torrada|tapioca|cuscuz|macarrao|espaguete|penne|massa|farinha|polvilho|semente|gergelim|trigo|cereal|bisc)/.test(
      n
    )
  ) {
    return 'Grãos, Cereais & Padaria';
  }

  // Mercearia & Temperos
  if (
    /(azeite|oleo|sal|pimenta|oregano|acafrao|curcuma|paprica|canela|cominho|vinagre|shoyu|mostarda|molho|extrato de tomate|passata|mel|melado|acucar|adocante|xilitol|stevia|cacau|chocolate|cafe|fermento|azeitona|tofu)/.test(
      n
    )
  ) {
    return 'Mercearia & Temperos';
  }

  return 'Bebidas & Outros';
}

function parseFractionOrNumber(token: string): number | null {
  const trimmed = token.trim().replace(',', '.');
  if (/^\d+\/\d+$/.test(trimmed)) {
    const [num, den] = trimmed.split('/').map(Number);
    return den > 0 ? num / den : null;
  }
  const n = Number(trimmed);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function normalizeUnit(rawUnit: string): string {
  const u = stripAccents(rawUnit || '').toLowerCase().trim();
  if (!u) return 'un';
  if (/^(g|gr|grama|gramas)$/.test(u)) return 'g';
  if (/^(kg|quilo|quilos|kilo|kilos)$/.test(u)) return 'kg';
  if (/^(ml|mililitro|mililitros)$/.test(u)) return 'ml';
  if (/^(l|litro|litros)$/.test(u)) return 'L';
  if (/^(un|unid|unidade|unidades)$/.test(u)) return 'un';
  if (/^(maco|macos)$/.test(u)) return 'maço';
  if (/^(xicara|xicaras)$/.test(u)) return 'xícara';
  if (/^(fatia|fatias)$/.test(u)) return 'fatia';
  if (/^(dente|dentes)$/.test(u)) return 'dente';
  if (/^(pote|potes)$/.test(u)) return 'pote';
  if (/^(lata|latas)$/.test(u)) return 'lata';
  if (/^(pct|pacote|pacotes)$/.test(u)) return 'pacote';
  if (/^(duzia|duzias)$/.test(u)) return 'dúzia';
  if (/^colher(es)?\s*(de\s*sopa)?$/.test(u)) return 'colher(es) de sopa';
  if (/^colher(es)?\s*de\s*cha$/.test(u)) return 'colher(es) de chá';
  if (/^colher(es)?\s*de\s*cafe$/.test(u)) return 'colher(es) de café';
  if (/^pitada(s)?$/.test(u)) return 'pitada';
  if (/^copo(s)?$/.test(u)) return 'copo';
  return rawUnit.trim();
}

export function parseIngredientEntry(raw: string): ParsedIngredient {
  const originalRaw = (raw || '').trim();
  let working = originalRaw.replace(/^[-•*]\s*/, '').trim();

  let quantity: number | null = null;
  let unit = 'un';

  // Pattern 1: Leading quantity + optional unit: e.g., "200g de frango", "1,5 kg de batata", "2 colheres de sopa de azeite", "1/2 abacate"
  const leadingMatch = working.match(
    /^(\d+(?:[.,]\d+)?|\d+\/\d+)\s*(kg|quilos?|kilos?|g|gr|gramas?|ml|l|litros?|colheres?\s*(?:de\s*sopa|de\s*ch[aá]|de\s*caf[eé])?|x[ií]caras?(?:\s*de\s*ch[aá])?|fatias?|unidades?|unid\.?|un|copos?|dentes?|pitadas?|latas?|potes?|ma[çc]os?|ramos?|pacotes?|pct|d[uú]zias?|garrafas?)?\s*(?:de\s+)?(.+)$/i
  );

  if (leadingMatch) {
    quantity = parseFractionOrNumber(leadingMatch[1]);
    unit = leadingMatch[2] ? normalizeUnit(leadingMatch[2]) : 'un';
    working = leadingMatch[3].trim();
  } else {
    // Pattern 2: Parenthetical quantity at end: "Ovos Caipiras (3 un)", "Espinafre (200g)"
    const parenMatch = working.match(
      /^(.+?)\s*\(\s*(\d+(?:[.,]\d+)?|\d+\/\d+)\s*(kg|g|gr|ml|l|un|unid|unidades?|ma[çc]os?|potes?|colheres?(?:\s*de\s*sopa)?|x[ií]caras?)?\s*\)\s*$/i
    );
    if (parenMatch) {
      working = parenMatch[1].trim();
      quantity = parseFractionOrNumber(parenMatch[2]);
      unit = parenMatch[3] ? normalizeUnit(parenMatch[3]) : 'un';
    }
  }

  // Clean trailing descriptors for display name
  let cleanName = working
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*,\s*(a gosto|picad[oa]s?|fatiad[oa]s?|cozid[oa]s?|grelhad[oa]s?|ralad[oa]s?|mo[ií]d[oa]s?|em cubos).*$/i, '')
    .replace(/\s+a gosto.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanName.length < 2) {
    cleanName = originalRaw;
  } else {
    cleanName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
  }

  return {
    quantity,
    unit,
    cleanName,
    normalizedKey: normalizeConsolidationKey(cleanName),
    originalRaw,
  };
}

function formatAggregatedQuantities(unitTotals: Record<string, number>, fallbackCount: number): string {
  const entries = Object.entries(unitTotals).filter(([, v]) => v > 0);
  if (entries.length === 0) {
    return fallbackCount > 1 ? `${fallbackCount} porções` : '1 porção';
  }

  // Convert g <-> kg and ml <-> L if mixed or >= 1000
  const adjusted: Record<string, number> = { ...unitTotals };
  if (adjusted.g && adjusted.kg) {
    adjusted.kg += adjusted.g / 1000;
    delete adjusted.g;
  } else if (adjusted.g && adjusted.g >= 1000) {
    adjusted.kg = (adjusted.kg || 0) + adjusted.g / 1000;
    delete adjusted.g;
  }

  if (adjusted.ml && adjusted.L) {
    adjusted.L += adjusted.ml / 1000;
    delete adjusted.ml;
  } else if (adjusted.ml && adjusted.ml >= 1000) {
    adjusted.L = (adjusted.L || 0) + adjusted.ml / 1000;
    delete adjusted.ml;
  }

  return Object.entries(adjusted)
    .filter(([, val]) => val > 0)
    .map(([unit, val]) => {
      const rounded = Math.round(val * 100) / 100;
      if (unit === 'g' || unit === 'kg' || unit === 'ml' || unit === 'L') {
        return `${rounded}${unit}`;
      }
      if (unit === 'un') {
        return `${rounded} un`;
      }
      return `${rounded} ${unit}`;
    })
    .join(' + ');
}

function matchPantryForIngredient(
  cleanName: string,
  normalizedKey: string,
  pantryItems: PantryItem[]
): PantryItem | null {
  if (!pantryItems || pantryItems.length === 0) return null;

  for (const p of pantryItems) {
    const isExpired =
      typeof p.daysRemaining === 'number' ? p.daysRemaining < 0 : p.status === 'vencido';
    if (isExpired) continue;

    const pKey = normalizeConsolidationKey(p.name || '');
    if (!pKey) continue;

    if (pKey === normalizedKey || pKey.includes(normalizedKey) || normalizedKey.includes(pKey)) {
      return p;
    }

    const keyTokens = normalizedKey.split(/\s+/).filter((t) => t.length >= 4);
    const pTokens = pKey.split(/\s+/).filter((t) => t.length >= 4);
    if (keyTokens.some((t) => pTokens.includes(t))) {
      return p;
    }
  }

  return null;
}

export function loadHaveAtHomeMap(): Record<string, boolean> {
  try {
    const raw = safeGet(SHOPPING_HAVE_AT_HOME_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {};
}

export function saveHaveAtHomeMap(map: Record<string, boolean>): void {
  try {
    safeSet(SHOPPING_HAVE_AT_HOME_KEY, JSON.stringify(map));
  } catch {}
}

export function consolidateWeeklyMealPlanIngredients(
  mealPlan: MealPlan | null | undefined,
  options: {
    pantryItems?: PantryItem[];
    haveAtHomeMap?: Record<string, boolean>;
    autoMarkPantryAsHome?: boolean;
    substitutedItemsMap?: Record<string, string>;
  } = {}
): WeeklyConsolidatedResult {
  const pantryItems = options.pantryItems || [];
  const haveAtHomeMap = options.haveAtHomeMap || {};
  const autoMarkPantryAsHome = options.autoMarkPantryAsHome ?? false;
  const substitutedItemsMap = options.substitutedItemsMap || {};

  const buckets = new Map<
    string,
    {
      normalizedKey: string;
      displayName: string;
      section: SupermarketSection;
      unitTotals: Record<string, number>;
      unquantifiedCount: number;
      occurrences: number;
      recipesUsed: ConsolidatedRecipeUsage[];
    }
  >();

  let totalRecipesScanned = 0;

  if (mealPlan && typeof mealPlan === 'object') {
    Object.entries(mealPlan).forEach(([dayKey, dayObj]) => {
      if (!dayObj || !dayObj.meals) return;

      Object.entries(dayObj.meals).forEach(([mealType, recipe]) => {
        if (!recipe || !Array.isArray(recipe.ingredients)) return;
        totalRecipesScanned += 1;
        const recipeName = recipe.name || recipe.title || 'Receita do Plano';

        recipe.ingredients.forEach((rawIng) => {
          if (!rawIng || typeof rawIng !== 'string') return;
          const parsed = parseIngredientEntry(rawIng);
          if (!parsed.normalizedKey || parsed.cleanName.length < 2) return;

          const substitutedName = substitutedItemsMap[parsed.cleanName] || parsed.cleanName;
          const effectiveKey = substitutedItemsMap[parsed.cleanName]
            ? normalizeConsolidationKey(substitutedName)
            : parsed.normalizedKey;

          let bucket = buckets.get(effectiveKey);
          if (!bucket) {
            bucket = {
              normalizedKey: effectiveKey,
              displayName: substitutedName,
              section: categorizeToSupermarketSection(substitutedName),
              unitTotals: {},
              unquantifiedCount: 0,
              occurrences: 0,
              recipesUsed: [],
            };
            buckets.set(effectiveKey, bucket);
          }

          // Prefer shorter/cleaner canonical name if multiple variants match same key
          if (substitutedName.length < bucket.displayName.length) {
            bucket.displayName = substitutedName;
          }

          if (parsed.quantity !== null && parsed.quantity > 0) {
            bucket.unitTotals[parsed.unit] = (bucket.unitTotals[parsed.unit] || 0) + parsed.quantity;
          } else {
            bucket.unquantifiedCount += 1;
          }

          bucket.occurrences += 1;
          bucket.recipesUsed.push({
            day: dayKey,
            mealType,
            recipeName,
            rawIngredient: rawIng,
          });
        });
      });
    });
  }

  const bySection: Record<SupermarketSection, ConsolidatedShoppingItem[]> = {
    'Hortifrúti': [],
    'Laticínios & Ovos': [],
    'Carnes, Aves & Peixes': [],
    'Grãos, Cereais & Padaria': [],
    'Mercearia & Temperos': [],
    'Bebidas & Outros': [],
  };

  const items: ConsolidatedShoppingItem[] = [];

  buckets.forEach((bucket) => {
    const pantryMatch = matchPantryForIngredient(
      bucket.displayName,
      bucket.normalizedKey,
      pantryItems
    );
    const inPantry = !!pantryMatch;

    // Determine haveAtHome state:
    // Priority: explicit user toggle in haveAtHomeMap (by normalizedKey or displayName),
    // otherwise autoMarkPantryAsHome if inPantry.
    const explicitToggle =
      typeof haveAtHomeMap[bucket.normalizedKey] === 'boolean'
        ? haveAtHomeMap[bucket.normalizedKey]
        : typeof haveAtHomeMap[bucket.displayName] === 'boolean'
        ? haveAtHomeMap[bucket.displayName]
        : undefined;

    const haveAtHome = explicitToggle !== undefined ? explicitToggle : (autoMarkPantryAsHome && inPantry);

    const avgPrice = getAverageLocalItemPrice(bucket.displayName);
    const unitLabel = getItemUnit(bucket.displayName);

    const item: ConsolidatedShoppingItem = {
      id: `cons_${bucket.normalizedKey.replace(/\s+/g, '_')}`,
      normalizedKey: bucket.normalizedKey,
      name: bucket.displayName,
      section: bucket.section,
      consolidatedQuantity: formatAggregatedQuantities(
        bucket.unitTotals,
        bucket.unquantifiedCount || bucket.occurrences
      ),
      totalEstimatedPrice: avgPrice,
      unitLabel,
      occurrences: bucket.occurrences,
      recipesUsed: bucket.recipesUsed,
      inPantry,
      pantryMatchName: pantryMatch?.name,
      pantryMatchQuantity: pantryMatch?.quantity,
      haveAtHome,
    };

    items.push(item);
    bySection[bucket.section].push(item);
  });

  // Sort items alphabetically within each section
  (Object.keys(bySection) as SupermarketSection[]).forEach((sec) => {
    bySection[sec].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  });

  items.sort((a, b) => {
    const orderA = SUPERMARKET_SECTIONS.find((s) => s.id === a.section)?.order ?? 99;
    const orderB = SUPERMARKET_SECTIONS.find((s) => s.id === b.section)?.order ?? 99;
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name, 'pt-BR');
  });

  const toBuyItems = items.filter((i) => !i.haveAtHome);
  const haveAtHomeItems = items.filter((i) => i.haveAtHome);

  const estimatedFullCost = Number(
    items.reduce((sum, i) => sum + (i.totalEstimatedPrice || 0), 0).toFixed(2)
  );
  const estimatedToBuyCost = Number(
    toBuyItems.reduce((sum, i) => sum + (i.totalEstimatedPrice || 0), 0).toFixed(2)
  );

  return {
    items,
    bySection,
    totalUniqueItems: items.length,
    totalRecipesScanned,
    toBuyCount: toBuyItems.length,
    haveAtHomeCount: haveAtHomeItems.length,
    estimatedToBuyCost,
    estimatedFullCost,
  };
}
