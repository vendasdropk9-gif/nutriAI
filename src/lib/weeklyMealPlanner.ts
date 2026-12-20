import { MealPlan, PantryItem, Recipe, UserProfile } from '../types.js';
import { resolveUnifiedDailyGoals } from './nutritionGoals.js';

export const WEEKLY_DAYS = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo',
] as const;

export interface WeeklyPlannedRecipe extends Recipe {
  usedAvailableIngredients?: string[];
  dietaryTags?: string[];
}

export interface WeeklyDaySchedule {
  day: string;
  breakfast: WeeklyPlannedRecipe;
  lunch: WeeklyPlannedRecipe;
  dinner: WeeklyPlannedRecipe;
  summaryNote?: string;
}

export interface WeeklyMealPlanResult {
  generatedAt: string;
  sourceMode: 'ai' | 'smart_fallback';
  days: WeeklyDaySchedule[];
  dietaryNotes: string[];
  utilizedIngredients: string[];
  mealPlan: MealPlan;
}

function stripAccents(str: string): string {
  return (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function extractDietaryConstraints(
  profile?: UserProfile | null,
  extraRestrictions: string[] = []
): {
  isVegan: boolean;
  isVegetarian: boolean;
  isGlutenFree: boolean;
  isLactoseFree: boolean;
  isLowCarb: boolean;
  isSugarFree: boolean;
  isPescatarian: boolean;
  allergies: string[];
  restrictionsList: string[];
} {
  const restrictionsList = [
    ...(profile?.restrictions || []),
    ...extraRestrictions,
  ].filter(Boolean);

  const normalizedRes = restrictionsList.map((r) => stripAccents(r));
  const joined = normalizedRes.join(' ');

  const isVegan = /vegan|vegano|estritamente vegetal/.test(joined);
  const isVegetarian = isVegan || /vegetarian|vegetariano|sem carne/.test(joined);
  const isPescatarian = !isVegetarian && /pescatarian|pescetarian/.test(joined);
  const isGlutenFree = /sem gluten|gluten[- ]free|celiac/.test(joined);
  const isLactoseFree = isVegan || /sem lactose|lactose[- ]free|intolerancia a lactose|aplv/.test(joined);
  const isLowCarb = /low[- ]?carb|cetogen|keto/.test(joined);
  const isSugarFree = /sem acucar|sugar[- ]free|diabet/.test(joined);

  const allergies = (profile?.allergies || [])
    .map((a) => stripAccents(a).trim())
    .filter(Boolean);

  return {
    isVegan,
    isVegetarian,
    isGlutenFree,
    isLactoseFree,
    isLowCarb,
    isSugarFree,
    isPescatarian,
    allergies,
    restrictionsList,
  };
}

const MEAT_PATTERN = /\b(frango|peito de frango|carne|patinho|alcatra|bife|porco|suino|lombo|bacon|presunto|peru|peru defumado)\b/;
const FISH_PATTERN = /\b(peixe|salmao|tilapia|atum|sardinha|bacalhau|camarao|frutos do mar)\b/;
const EGG_PATTERN = /\b(ovo|ovos|clara|claras|gema|omelete|crepioca)\b/;
const DAIRY_PATTERN = /\b(leite|iogurte|queijo|ricota|cottage|mussarela|mucarela|parmesao|requeijao|manteiga|creme de leite|whey)\b/;
const GLUTEN_PATTERN = /\b(trigo|farinha de trigo|pao integral|pao frances|macarrao|espaguete|penne|cevada|centeio|gluten|torrada)\b/;
const HIGH_CARB_PATTERN = /\b(arroz|macarrao|espaguete|batata doce|batata|mandioca|tapioca|pao|mel|banana|aveia)\b/;
const SUGAR_PATTERN = /\b(acucar|mel|melado|xarope|geleia com acucar|chocolate ao leite)\b/;

export function isIngredientAllowedForUser(
  ingredient: string,
  constraints: ReturnType<typeof extractDietaryConstraints>
): boolean {
  const norm = stripAccents(ingredient);
  // Vegetable milk is allowed even with lactose-free / vegan
  const isPlantMilk = /leite de (coco|amendoa|aveia|soja|castanha|arroz)|leite vegetal/.test(norm);

  if (constraints.isVegan) {
    if (MEAT_PATTERN.test(norm) || FISH_PATTERN.test(norm) || EGG_PATTERN.test(norm)) return false;
    if (!isPlantMilk && DAIRY_PATTERN.test(norm)) return false;
    if (/\bmel\b/.test(norm)) return false;
  } else if (constraints.isVegetarian) {
    if (MEAT_PATTERN.test(norm) || FISH_PATTERN.test(norm)) return false;
  } else if (constraints.isPescatarian) {
    if (MEAT_PATTERN.test(norm)) return false;
  }

  if (constraints.isLactoseFree && !isPlantMilk) {
    if (DAIRY_PATTERN.test(norm) && !/sem lactose|zero lactose|vegetal/.test(norm)) return false;
  }

  if (constraints.isGlutenFree) {
    if (GLUTEN_PATTERN.test(norm) && !/sem gluten/.test(norm)) return false;
  }

  if (constraints.isSugarFree) {
    if (SUGAR_PATTERN.test(norm)) return false;
  }

  for (const allergy of constraints.allergies) {
    if (!allergy) continue;
    // Expand common synonyms
    const terms = [allergy];
    if (allergy.includes('leite') || allergy.includes('lact')) {
      terms.push('queijo', 'iogurte', 'requeijao', 'ricota', 'manteiga', 'cottage');
    }
    if (allergy.includes('ovo')) terms.push('ovo', 'ovos', 'clara', 'gema');
    if (allergy.includes('gluten') || allergy.includes('trigo')) {
      terms.push('trigo', 'pao', 'macarrao', 'torrada');
    }
    if (allergy.includes('amendoim')) terms.push('amendoim', 'pasta de amendoim');
    if (allergy.includes('castanha') || allergy.includes('oleaginosa') || allergy.includes('nozes')) {
      terms.push('castanha', 'amendoa', 'nozes', 'avela');
    }
    if (allergy.includes('peixe') || allergy.includes('frutos do mar') || allergy.includes('camarao')) {
      terms.push('salmao', 'tilapia', 'atum', 'sardinha', 'peixe', 'camarao');
    }

    for (const term of terms) {
      if (term.length >= 3 && norm.includes(term) && !isPlantMilk) {
        return false;
      }
      if (term.length >= 3 && isPlantMilk && norm.includes(term) && (term === 'amendoa' || term === 'soja' || term === 'castanha')) {
        return false;
      }
    }
  }

  return true;
}

export function isRecipeAllowedForUser(
  recipe: { name: string; ingredients: string[] },
  constraints: ReturnType<typeof extractDietaryConstraints>
): boolean {
  const combinedText = `${recipe.name} ${recipe.ingredients.join(' ')}`;
  if (!isIngredientAllowedForUser(recipe.name, constraints)) return false;
  for (const ing of recipe.ingredients) {
    if (!isIngredientAllowedForUser(ing, constraints)) return false;
  }
  if (constraints.isLowCarb) {
    const norm = stripAccents(combinedText);
    if (/\b(macarrao|espaguete|arroz branco|pao frances|tapioca)\b/.test(norm)) return false;
  }
  return true;
}

interface PoolCandidate {
  idBase: string;
  mealType: 'breakfast' | 'lunch' | 'dinner';
  name: string;
  description: string;
  prepTime: string;
  ingredients: string[];
  instructions: string[];
  nutrition: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    vitamins: string[];
    minerals: string[];
  };
  tags: string[];
}

const HEALTHY_RECIPE_POOL: PoolCandidate[] = [
  // ================= BREAKFASTS =================
  {
    idBase: 'bf-eggs-spinach',
    mealType: 'breakfast',
    name: 'Omelete Proteico com Espinafre e Tomate-Cereja',
    description: 'Café da manhã rico em proteínas e antioxidantes para saciedade prolongada.',
    prepTime: '12 min',
    ingredients: ['3 ovos', '1 xícara de espinafre', '6 tomates-cereja', '1 colher de sopa de azeite de oliva', '1 pitada de cúrcuma'],
    instructions: ['Bata os ovos com a cúrcuma e uma pitada de sal.', 'Refogue rapidamente o espinafre e os tomates no azeite.', 'Despeje os ovos e cozinhe em fogo baixo até firmar.'],
    nutrition: { calories: 320, protein: 22, carbs: 8, fat: 22, fiber: 3, vitamins: ['Vitamina A', 'Vitamina K'], minerals: ['Ferro', 'Selênio'] },
    tags: ['Low Carb', 'Sem Glúten', 'Sem Lactose', 'Rico em Proteína'],
  },
  {
    idBase: 'bf-oats-banana',
    mealType: 'breakfast',
    name: 'Overnight Oats com Banana, Chia e Leite Vegetal',
    description: 'Aveia cremosa hidratada com sementes de chia, frutas frescas e fibras solúveis.',
    prepTime: '10 min',
    ingredients: ['40g de aveia em flocos', '200ml de leite de amêndoas', '1 banana madura', '1 colher de sopa de chia', 'Canela em pó a gosto'],
    instructions: ['Misture a aveia, a chia e o leite vegetal em um pote.', 'Deixe descansar na geladeira por pelo menos 4 horas.', 'Finalize com a banana fatiada e canela antes de servir.'],
    nutrition: { calories: 350, protein: 11, carbs: 52, fat: 10, fiber: 10, vitamins: ['Complexo B', 'Vitamina C'], minerals: ['Magnésio', 'Potássio'] },
    tags: ['Vegano', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'bf-tofu-scramble',
    mealType: 'breakfast',
    name: 'Tofu Mexido com Cúrcuma, Tomate e Espinafre',
    description: 'Alternativa 100% vegetal, leve e proteica com vegetais frescos e especiarias.',
    prepTime: '15 min',
    ingredients: ['180g de tofu firme', '1 xícara de espinafre', '1 tomate picado', '1 colher de sopa de azeite de oliva', '1 colher de chá de cúrcuma'],
    instructions: ['Esfarele o tofu com um garfo e tempere com cúrcuma e sal.', 'Refogue o tomate e o espinafre no azeite.', 'Adicione o tofu e salteie por 5 minutos até aquecer por completo.'],
    nutrition: { calories: 290, protein: 21, carbs: 10, fat: 18, fiber: 4, vitamins: ['Vitamina A', 'Vitamina K'], minerals: ['Cálcio', 'Ferro'] },
    tags: ['Vegano', 'Sem Glúten', 'Sem Lactose', 'Low Carb', 'Sem Açúcar'],
  },
  {
    idBase: 'bf-yogurt-berries',
    mealType: 'breakfast',
    name: 'Bowl de Iogurte Natural com Morangos e Chia',
    description: 'Combinação probiótica refrescante rica em fibras, cálcio e antioxidantes.',
    prepTime: '5 min',
    ingredients: ['170g de iogurte natural', '100g de morangos frescos', '1 colher de sopa de sementes de chia', '20g de aveia em flocos'],
    instructions: ['Coloque o iogurte em uma tigela.', 'Cubra com os morangos fatiados, chia e aveia.', 'Sirva imediatamente bem fresco.'],
    nutrition: { calories: 280, protein: 14, carbs: 32, fat: 9, fiber: 7, vitamins: ['Vitamina C', 'Vitamina B12'], minerals: ['Cálcio', 'Magnésio'] },
    tags: ['Vegetariano', 'Sem Açúcar'],
  },
  {
    idBase: 'bf-avocado-eggs',
    mealType: 'breakfast',
    name: 'Ovos Pochê com Abacate Temperado e Limão',
    description: 'Café da manhã cetogênico / low carb com gorduras boas e proteína de alto valor biológico.',
    prepTime: '12 min',
    ingredients: ['2 ovos', '1/2 abacate maduro', '1/2 limão', '1 colher de chá de azeite de oliva', 'Salsinha fresca picada'],
    instructions: ['Amasse o abacate com suco de limão, sal e salsinha.', 'Prepare os ovos pochê em água quente por 3 minutos.', 'Sirva os ovos sobre o creme de abacate.'],
    nutrition: { calories: 340, protein: 16, carbs: 9, fat: 27, fiber: 6, vitamins: ['Vitamina E', 'Vitamina C'], minerals: ['Potássio', 'Selênio'] },
    tags: ['Low Carb', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'bf-smoothie-green',
    mealType: 'breakfast',
    name: 'Smoothie Verde Funcional de Abacate, Maçã e Gengibre',
    description: 'Vitamina antioxidante sem glúten e sem lactose, ideal para manhãs dinâmicas.',
    prepTime: '6 min',
    ingredients: ['1/2 abacate', '1 maçã verde', '200ml de água de coco', '1 folha de couve', '1 colher de sopa de sementes de linhaça', 'Gengibre fresco a gosto'],
    instructions: ['Higienize bem a couve e corte a maçã em cubos.', 'Bata todos os ingredientes no liquidificador até ficar homogêneo.', 'Beba gelado sem coar para preservar as fibras.'],
    nutrition: { calories: 265, protein: 5, carbs: 30, fat: 14, fiber: 9, vitamins: ['Vitamina C', 'Vitamina K'], minerals: ['Potássio', 'Magnésio'] },
    tags: ['Vegano', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'bf-pancake-banana-oats',
    mealType: 'breakfast',
    name: 'Panqueca Fit de Banana, Aveia e Ovos',
    description: 'Receita prática naturalmente adocicada pela fruta, rica em fibras e energia limpa.',
    prepTime: '10 min',
    ingredients: ['1 banana madura', '2 ovos', '30g de aveia em flocos', 'Canela em pó a gosto', '1 colher de chá de azeite'],
    instructions: ['Amasse a banana e misture com os ovos, a aveia e a canela.', 'Aqueça uma frigideira antiaderente untada com azeite.', 'Doure dos dois lados em fogo baixo e sirva.'],
    nutrition: { calories: 335, protein: 17, carbs: 40, fat: 12, fiber: 5, vitamins: ['Vitamina B6'], minerals: ['Potássio', 'Ferro'] },
    tags: ['Vegetariano', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'bf-chia-pudding-coconut',
    mealType: 'breakfast',
    name: 'Pudim de Chia com Leite de Coco e Morangos',
    description: 'Café da manhã anti-inflamatório, vegano, sem glúten e zero açúcar adicionado.',
    prepTime: '8 min',
    ingredients: ['3 colheres de sopa de chia', '200ml de leite de coco', '100g de morangos frescos', '1 colher de café de canela'],
    instructions: ['Misture a chia com leite de coco e canela.', 'Leve à geladeira por 3 horas até ganhar textura cremosa.', 'Sirva com morangos frescos picados por cima.'],
    nutrition: { calories: 310, protein: 8, carbs: 18, fat: 22, fiber: 11, vitamins: ['Vitamina C'], minerals: ['Manganês', 'Cálcio'] },
    tags: ['Vegano', 'Sem Glúten', 'Sem Lactose', 'Low Carb', 'Sem Açúcar'],
  },

  // ================= LUNCHES =================
  {
    idBase: 'ln-chicken-quinoa',
    mealType: 'lunch',
    name: 'Filé de Frango Grelhado com Quinoa e Brócolis no Vapor',
    description: 'Almoço clássico de alta densidade nutricional com proteína magra e carboidrato complexo.',
    prepTime: '25 min',
    ingredients: ['180g de peito de frango', '100g de quinoa cozida', '150g de brócolis', '1 colher de sopa de azeite de oliva', '1 dente de alho', 'Suco de 1/2 limão'],
    instructions: ['Tempere o frango com limão, alho e sal e grelhe até dourar.', 'Cozinhe o brócolis no vapor por 5 minutos.', 'Sirva o frango com a quinoa e o brócolis regado com azeite.'],
    nutrition: { calories: 470, protein: 44, carbs: 36, fat: 15, fiber: 7, vitamins: ['Vitamina C', 'Vitamina B6'], minerals: ['Ferro', 'Fósforo'] },
    tags: ['Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'ln-salmon-sweetpotato',
    mealType: 'lunch',
    name: 'Salmão Assado com Ervas, Batata-Doce e Aspargos',
    description: 'Rico em ômega-3 anti-inflamatório com vegetais assados e energia sustentável.',
    prepTime: '30 min',
    ingredients: ['160g de salmão', '150g de batata-doce', '100g de abobrinha', '1 colher de sopa de azeite de oliva', 'Alecrim e limão a gosto'],
    instructions: ['Tempere o salmão com limão e alecrim.', 'Asse o salmão com a batata-doce e a abobrinha regados com azeite a 200°C por 20 min.', 'Sirva quente com folhas verdes.'],
    nutrition: { calories: 510, protein: 36, carbs: 38, fat: 23, fiber: 6, vitamins: ['Vitamina D', 'Vitamina A'], minerals: ['Selênio', 'Potássio'] },
    tags: ['Pescatariano', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'ln-chickpea-bowl',
    mealType: 'lunch',
    name: 'Bowl Mediterrâneo de Grão-de-Bico, Quinoa e Legumes Assados',
    description: 'Refeição 100% vegetal completa em aminoácidos, fibras e antioxidantes.',
    prepTime: '25 min',
    ingredients: ['150g de grão-de-bico cozido', '90g de quinoa cozida', '100g de abobrinha', '1 tomate picado', '1/2 abacate', '1 colher de sopa de azeite de oliva'],
    instructions: ['Salteie o grão-de-bico e a abobrinha no azeite com páprica.', 'Monte o bowl com quinoa na base e legumes por cima.', 'Finalize com tomate fresco e cubos de abacate.'],
    nutrition: { calories: 460, protein: 18, carbs: 54, fat: 18, fiber: 13, vitamins: ['Vitamina E', 'Folato'], minerals: ['Ferro', 'Magnésio'] },
    tags: ['Vegano', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'ln-tilapia-salad',
    mealType: 'lunch',
    name: 'Filé de Tilápia Grelhado com Salada Colorida e Abóbora',
    description: 'Almoço leve, de fácil digestão, rico em proteína magra e betacaroteno.',
    prepTime: '22 min',
    ingredients: ['180g de tilápia', '150g de abóbora cabotiá', '2 xícaras de alface e rúcula', '1 tomate fatiado', '1 colher de sopa de azeite de oliva'],
    instructions: ['Asse ou cozinhe a abóbora em cubos até ficar macia.', 'Grelhe a tilápia temperada com limão e ervas por 4 minutos de cada lado.', 'Sirva com salada verde fresca e tomate.'],
    nutrition: { calories: 390, protein: 38, carbs: 24, fat: 14, fiber: 6, vitamins: ['Vitamina A', 'Vitamina C'], minerals: ['Fósforo', 'Potássio'] },
    tags: ['Pescatariano', 'Sem Glúten', 'Sem Lactose', 'Low Carb', 'Sem Açúcar'],
  },
  {
    idBase: 'ln-beef-brownrice',
    mealType: 'lunch',
    name: 'Patinho Moído Refogado com Arroz Integral, Feijão e Couve',
    description: 'Prato brasileiro equilibrado em ferro, zinco e combinação clássica de aminoácidos.',
    prepTime: '30 min',
    ingredients: ['160g de carne moída (patinho)', '100g de arroz integral cozido', '80g de feijão cozido', '1 xícara de couve fatiada', '1/2 cebola e 1 dente de alho', '1 colher de chá de azeite'],
    instructions: ['Refogue alho e cebola no azeite e doure o patinho moído.', 'Aqueça o feijão e o arroz integral.', 'Salteie rapidamente a couve na frigideira e monte o prato.'],
    nutrition: { calories: 520, protein: 42, carbs: 50, fat: 14, fiber: 9, vitamins: ['Complexo B', 'Vitamina K'], minerals: ['Ferro', 'Zinco'] },
    tags: ['Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'ln-lentil-tofu-curry',
    mealType: 'lunch',
    name: 'Ensopado Nutritivo de Lentilha com Tofu e Espinafre',
    description: 'Prato vegano reconfortante, rico em proteínas vegetais e especiarias termogênicas.',
    prepTime: '25 min',
    ingredients: ['160g de lentilha cozida', '140g de tofu em cubos', '1 xícara de espinafre', '1 cenoura em rodelas', '1 colher de chá de cúrcuma', '1 colher de sopa de azeite de oliva'],
    instructions: ['Doure os cubos de tofu no azeite com cúrcuma.', 'Junte a cenoura e a lentilha cozida e deixe apurar por 10 min.', 'Acrescente o espinafre ao final apenas para murchar.'],
    nutrition: { calories: 430, protein: 27, carbs: 44, fat: 15, fiber: 14, vitamins: ['Vitamina A', 'Folato'], minerals: ['Ferro', 'Zinco'] },
    tags: ['Vegano', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'ln-chicken-lowcarb-salad',
    mealType: 'lunch',
    name: 'Salada Caesar Fit com Tiras de Frango, Abacate e Pepino',
    description: 'Almoço refrescante e low carb para dias quentes, sem perder o aporte proteico.',
    prepTime: '15 min',
    ingredients: ['180g de peito de frango', '2 xícaras de alface americana', '1/2 abacate', '1/2 pepino em rodelas', '1 colher de sopa de azeite de oliva', 'Limão e orégano a gosto'],
    instructions: ['Grelhe as tiras de frango temperadas com orégano.', 'Misture a alface, o pepino e o abacate em cubos.', 'Tempere com azeite e limão e disponha o frango morno por cima.'],
    nutrition: { calories: 420, protein: 40, carbs: 12, fat: 23, fiber: 7, vitamins: ['Vitamina E', 'Vitamina K'], minerals: ['Potássio', 'Magnésio'] },
    tags: ['Low Carb', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'ln-quinoa-egg-veggie',
    mealType: 'lunch',
    name: 'Bowl Vegetariano de Quinoa, Ovos Cozidos e Brócolis Tostado',
    description: 'Refeição vegetariana balanceada com proteínas completas e alta saciedade.',
    prepTime: '20 min',
    ingredients: ['100g de quinoa cozida', '2 ovos cozidos', '150g de brócolis', '1 cenoura ralada', '1 colher de sopa de azeite de oliva'],
    instructions: ['Asse ou refogue o brócolis com azeite até ficar macio e levemente tostado.', 'Cozinhe os ovos por 7 minutos.', 'Monte o bowl com quinoa, cenoura, brócolis e ovos partidos ao meio.'],
    nutrition: { calories: 415, protein: 22, carbs: 42, fat: 17, fiber: 8, vitamins: ['Vitamina A', 'Vitamina C'], minerals: ['Ferro', 'Selênio'] },
    tags: ['Vegetariano', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },

  // ================= DINNERS =================
  {
    idBase: 'dn-pumpkin-ginger-soup',
    mealType: 'dinner',
    name: 'Creme Aveludado de Abóbora com Gengibre e Frango Desfiado',
    description: 'Jantar leve, termogênico e rico em proteínas para excelente recuperação noturna.',
    prepTime: '25 min',
    ingredients: ['250g de abóbora cabotiá', '140g de peito de frango desfiado', '1 dente de alho', '1 colher de café de gengibre ralado', '1 colher de chá de azeite de oliva'],
    instructions: ['Cozinhe a abóbora com alho e gengibre e bata no liquidificador até formar um creme.', 'Refogue rapidamente o frango desfiado no azeite.', 'Sirva o creme quente com o frango por cima.'],
    nutrition: { calories: 330, protein: 32, carbs: 26, fat: 9, fiber: 5, vitamins: ['Vitamina A', 'Vitamina C'], minerals: ['Potássio', 'Fósforo'] },
    tags: ['Sem Glúten', 'Sem Lactose', 'Low Carb', 'Sem Açúcar'],
  },
  {
    idBase: 'dn-zucchini-meat-lowcarb',
    mealType: 'dinner',
    name: 'Abobrinha Recheada com Patinho Moído e Tomate Fresco',
    description: 'Jantar baixo em carboidratos, saboroso e fácil de digerir antes de dormir.',
    prepTime: '28 min',
    ingredients: ['2 abobrinhas médias', '140g de patinho moído', '2 tomates picados', '1/2 cebola picada', '1 colher de chá de azeite de oliva', 'Orégano a gosto'],
    instructions: ['Corte as abobrinhas ao meio e retire parte da polpa.', 'Refogue o patinho com cebola, tomate, polpa de abobrinha e orégano.', 'Recheie as abobrinhas e leve ao forno por 15 minutos.'],
    nutrition: { calories: 345, protein: 33, carbs: 14, fat: 16, fiber: 4, vitamins: ['Vitamina C', 'Licopeno'], minerals: ['Ferro', 'Zinco'] },
    tags: ['Low Carb', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'dn-chickpea-vegetable-soup',
    mealType: 'dinner',
    name: 'Sopa Funcional de Legumes com Grão-de-Bico e Couve',
    description: 'Jantar vegano leve, hidratante e rico em fibras prebióticas.',
    prepTime: '25 min',
    ingredients: ['120g de grão-de-bico cozido', '150g de abóbora cabotiá', '1 cenoura picada', '1 xícara de couve fatiada', '1 dente de alho', '1 colher de sopa de azeite de oliva'],
    instructions: ['Refogue o alho no azeite, adicione abóbora, cenoura e água.', 'Cozinhe até ficarem macios, junte o grão-de-bico.', 'Adicione a couve no último minuto de cozimento e sirva.'],
    nutrition: { calories: 310, protein: 13, carbs: 42, fat: 10, fiber: 10, vitamins: ['Vitamina A', 'Vitamina K'], minerals: ['Potássio', 'Magnésio'] },
    tags: ['Vegano', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'dn-tuna-avocado-wrap',
    mealType: 'dinner',
    name: 'Trouxinhas de Couve com Atum, Abacate e Pepino',
    description: 'Jantar rápido de preparo em 10 minutos, rico em ômega-3 e sem fogão.',
    prepTime: '10 min',
    ingredients: ['1 lata de atum em água (120g)', '1/2 abacate', '4 folhas de couve ou alface americana', '1/2 pepino picado', '1/2 limão'],
    instructions: ['Misture o atum escorrido com o abacate amassado, pepino e suco de limão.', 'Disponha o recheio sobre as folhas higienizadas.', 'Enrole em formato de wrap natural e sirva.'],
    nutrition: { calories: 325, protein: 30, carbs: 10, fat: 18, fiber: 6, vitamins: ['Vitamina K', 'Vitamina B12'], minerals: ['Selênio', 'Potássio'] },
    tags: ['Pescatariano', 'Low Carb', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'dn-egg-veggie-frittata',
    mealType: 'dinner',
    name: 'Frittata de Forno com Brócolis, Espinafre e Tomate',
    description: 'Jantar vegetariano prático rico em proteínas de digestão equilibrada.',
    prepTime: '20 min',
    ingredients: ['3 ovos', '100g de brócolis picado', '1 xícara de espinafre', '1 tomate picado', '1 colher de chá de azeite de oliva'],
    instructions: ['Bata os ovos com sal e pimenta.', 'Misture os vegetais picados e despeje em refratário untado com azeite.', 'Asse por 15 minutos a 190°C até dourar levemente.'],
    nutrition: { calories: 295, protein: 22, carbs: 10, fat: 18, fiber: 4, vitamins: ['Vitamina C', 'Vitamina K'], minerals: ['Ferro', 'Cálcio'] },
    tags: ['Vegetariano', 'Low Carb', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'dn-tilapia-vegetables-sheet',
    mealType: 'dinner',
    name: 'Tilápia ao Papelote com Abobrinha, Cenoura e Tomate',
    description: 'Preparo limpo que preserva todos os nutrientes dos vegetais e do peixe.',
    prepTime: '22 min',
    ingredients: ['160g de filé de tilápia', '100g de abobrinha em rodelas', '1 cenoura em tiras', '1 tomate fatiado', '1 colher de chá de azeite de oliva', 'Limão e ervas'],
    instructions: ['Disponha os vegetais e o peixe sobre papel manteiga ou assadeira.', 'Tempere com limão, azeite e ervas.', 'Asse por 18 minutos a 200°C e sirva imediatamente.'],
    nutrition: { calories: 315, protein: 34, carbs: 14, fat: 13, fiber: 4, vitamins: ['Vitamina A', 'Vitamina C'], minerals: ['Fósforo', 'Potássio'] },
    tags: ['Pescatariano', 'Low Carb', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'dn-tofu-stirfry-veggies',
    mealType: 'dinner',
    name: 'Salteado Oriental de Tofu Grelhado com Brócolis e Cenoura',
    description: 'Jantar leve à base de plantas, rico em proteínas e vegetais crocantes.',
    prepTime: '18 min',
    ingredients: ['160g de tofu firme em cubos', '120g de brócolis', '1 cenoura em tiras', '1 dente de alho e gengibre', '1 colher de chá de gergelim', '1 colher de sopa de azeite de oliva'],
    instructions: ['Doure o tofu no azeite até formar crosta.', 'Adicione brócolis, cenoura, alho e gengibre e salteie por 5 minutos.', 'Finalize com gergelim torrado.'],
    nutrition: { calories: 320, protein: 21, carbs: 16, fat: 18, fiber: 6, vitamins: ['Vitamina A', 'Vitamina C'], minerals: ['Cálcio', 'Magnésio'] },
    tags: ['Vegano', 'Low Carb', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'dn-chicken-salad-sweetpotato',
    mealType: 'dinner',
    name: 'Iscas de Frango com Ervas, Rúcula e Tomate',
    description: 'Jantar enxuto em calorias, perfeito para manter a saciedade noturna leve.',
    prepTime: '15 min',
    ingredients: ['160g de peito de frango', '2 xícaras de rúcula', '8 tomates-cereja', '1 colher de sopa de azeite de oliva', 'Orégano e limão'],
    instructions: ['Corte o frango em tiras e grelhe com orégano e sal.', 'Prepare a base de rúcula com os tomates-cereja.', 'Sirva o frango sobre as folhas e finalize com azeite e limão.'],
    nutrition: { calories: 305, protein: 36, carbs: 7, fat: 14, fiber: 3, vitamins: ['Vitamina K', 'Vitamina C'], minerals: ['Fósforo', 'Potássio'] },
    tags: ['Low Carb', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
];

function matchAvailableIngredientsForCandidate(
  ingredients: string[],
  availableIngredients: string[]
): string[] {
  if (!availableIngredients || availableIngredients.length === 0) return [];
  const matched: string[] = [];
  const ingJoined = stripAccents(ingredients.join(' '));
  availableIngredients.forEach((avail) => {
    const cleanAvail = avail.trim();
    if (!cleanAvail) return;
    const normAvail = stripAccents(cleanAvail);
    // Split tokens > 3 chars for robust partial match
    const tokens = normAvail.split(/\s+/).filter((t) => t.length >= 4);
    if (
      ingJoined.includes(normAvail) ||
      tokens.some((tok) => ingJoined.includes(tok))
    ) {
      if (!matched.includes(cleanAvail)) matched.push(cleanAvail);
    }
  });
  return matched;
}

/**
 * Generates a healthy, diverse, dietary-safe 7-day meal plan utilizing available ingredients.
 * Used as offline/resilient fallback when Gemini API is unavailable or in automated tests.
 */
export function buildWeeklyMealPlanFallback(
  profile?: UserProfile | null,
  availableIngredients: string[] = [],
  options?: {
    dietaryOverrides?: string[];
  }
): WeeklyMealPlanResult {
  const constraints = extractDietaryConstraints(profile, options?.dietaryOverrides || []);
  const cleanAvailable = Array.from(
    new Set(
      (availableIngredients || [])
        .map((s) => s.trim())
        .filter((s) => s.length >= 2)
    )
  ).filter((ing) => isIngredientAllowedForUser(ing, constraints));

  const safePool = HEALTHY_RECIPE_POOL.filter((cand) =>
    isRecipeAllowedForUser({ name: cand.name, ingredients: cand.ingredients }, constraints)
  );

  const scoreCandidate = (cand: PoolCandidate): number => {
    let score = 0;
    const matched = matchAvailableIngredientsForCandidate(cand.ingredients, cleanAvailable);
    score += matched.length * 10;

    const goal = stripAccents(profile?.goals || '');
    if (goal.includes('massa') || goal.includes('hipertrof')) {
      score += cand.nutrition.protein * 0.25;
    } else if (goal.includes('emagrec') || goal.includes('perda')) {
      score += cand.nutrition.calories <= 420 ? 5 : 0;
      score += cand.nutrition.fiber * 0.4;
    }

    return score;
  };

  const pickOrdered = (mealType: 'breakfast' | 'lunch' | 'dinner'): PoolCandidate[] => {
    const filtered = safePool.filter((c) => c.mealType === mealType);
    if (filtered.length > 0) {
      return [...filtered].sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
    }
    // Ultimate universal ultra-safe recipe if extreme allergies filter everything out
    const safeVeggie = cleanAvailable[0] || 'Abobrinha';
    const safeFruit = cleanAvailable[1] || 'Maçã';
    const mealLabel =
      mealType === 'breakfast'
        ? `Tigela Funcional de ${safeFruit} e Sementes`
        : mealType === 'lunch'
        ? `Bowl Nutritivo com Quinoa e ${safeVeggie}`
        : `Sopa Leve de ${safeVeggie} com Ervas Frescas`;
    return [
      {
        idBase: `universal-${mealType}`,
        mealType,
        name: mealLabel,
        description: 'Sugestão segura e adaptada integralmente às suas restrições e alergias alimentares.',
        prepTime: '15 min',
        ingredients: [
          mealType === 'breakfast' ? `1 ${safeFruit} picada` : `150g de ${safeVeggie}`,
          mealType === 'breakfast' ? '1 colher de sopa de sementes de chia' : '100g de quinoa cozida',
          '1 colher de chá de azeite de oliva',
          'Ervas frescas a gosto',
        ],
        instructions: ['Higienize e prepare os ingredientes frescos.', 'Tempere suavemente com azeite e ervas naturais.', 'Sirva em porção equilibrada.'],
        nutrition: {
          calories: mealType === 'lunch' ? 410 : 300,
          protein: 14,
          carbs: 38,
          fat: 12,
          fiber: 7,
          vitamins: ['Vitamina C'],
          minerals: ['Magnésio', 'Potássio'],
        },
        tags: ['Personalizado', 'Hipoalergênico'],
      },
    ];
  };

  const breakfasts = pickOrdered('breakfast');
  const lunches = pickOrdered('lunch');
  const dinners = pickOrdered('dinner');

  const utilizedSet = new Set<string>();
  const days: WeeklyDaySchedule[] = [];
  const mealPlan: MealPlan = {};

  WEEKLY_DAYS.forEach((day, idx) => {
    const bCand = breakfasts[idx % breakfasts.length];
    const lCand = lunches[idx % lunches.length];
    const dCand = dinners[idx % dinners.length];

    const toRecipe = (cand: PoolCandidate, slotIdx: number): WeeklyPlannedRecipe => {
      const usedAvail = matchAvailableIngredientsForCandidate(cand.ingredients, cleanAvailable);
      // If user supplied pantry/available ingredients that didn't appear directly, weave a compatible one into a lunch/dinner garnish if safe
      const ingredientsCopy = [...cand.ingredients];
      if (usedAvail.length === 0 && cleanAvailable.length > 0 && (cand.mealType === 'lunch' || cand.mealType === 'dinner')) {
        const bonusIng = cleanAvailable[(idx + slotIdx) % cleanAvailable.length];
        if (bonusIng && isIngredientAllowedForUser(bonusIng, constraints)) {
          ingredientsCopy.push(`1 porção de ${bonusIng} (da sua despensa)`);
          usedAvail.push(bonusIng);
        }
      }
      usedAvail.forEach((u) => utilizedSet.add(u));

      return {
        id: `weekly-${cand.idBase}-${idx + 1}-${slotIdx}`,
        name: cand.name,
        title: cand.name,
        description: cand.description,
        prepTime: cand.prepTime,
        ingredients: ingredientsCopy,
        instructions: cand.instructions,
        calories: cand.nutrition.calories,
        protein: cand.nutrition.protein,
        carbs: cand.nutrition.carbs,
        fat: cand.nutrition.fat,
        nutrition: {
          calories: cand.nutrition.calories,
          protein: cand.nutrition.protein,
          carbs: cand.nutrition.carbs,
          fat: cand.nutrition.fat,
          fiber: cand.nutrition.fiber,
          vitamins: cand.nutrition.vitamins,
          minerals: cand.nutrition.minerals,
        },
        tags: cand.tags,
        dietaryTags: cand.tags,
        usedAvailableIngredients: usedAvail,
      };
    };

    const baseDayMeals: Record<string, Recipe> = {
      breakfast: toRecipe(bCand, 1),
      lunch: toRecipe(lCand, 2),
      dinner: toRecipe(dCand, 3),
    };

    const adjustedDayMeals = adjustDayPlanToGoals(baseDayMeals, profile, {
      availableIngredients: cleanAvailable,
      dietaryOverrides: options?.dietaryOverrides,
      daySeed: idx,
    });

    const breakfast = (adjustedDayMeals.breakfast || baseDayMeals.breakfast) as WeeklyPlannedRecipe;
    const lunch = (adjustedDayMeals.lunch || baseDayMeals.lunch) as WeeklyPlannedRecipe;
    const dinner = (adjustedDayMeals.dinner || baseDayMeals.dinner) as WeeklyPlannedRecipe;
    const adjustedTotals = calculateDayMealTotals(adjustedDayMeals);

    days.push({
      day,
      breakfast,
      lunch,
      dinner,
      summaryNote: `~${adjustedTotals.calories} kcal · ${adjustedTotals.protein}g proteína · Ajustado à sua meta diária`,
    });

    mealPlan[day] = {
      date: day,
      meals: adjustedDayMeals as any,
    };
  });

  const dietaryNotes: string[] = [];
  if (constraints.restrictionsList.length > 0) {
    dietaryNotes.push(`Restrições respeitadas: ${constraints.restrictionsList.join(', ')}`);
  }
  if (constraints.allergies.length > 0) {
    dietaryNotes.push(`Alergias evitadas rigorosamente: ${profile?.allergies?.join(', ')}`);
  }
  if (cleanAvailable.length > 0) {
    dietaryNotes.push(
      `Ingredientes da sua despensa priorizados em ${utilizedSet.size > 0 ? utilizedSet.size : cleanAvailable.length} aproveitamento(s).`
    );
  }
  if (dietaryNotes.length === 0) {
    dietaryNotes.push('Cardápio equilibrado de 7 dias com foco em alimentos in natura, fibras e proteínas magras.');
  }

  return {
    generatedAt: new Date().toISOString(),
    sourceMode: 'smart_fallback',
    days,
    dietaryNotes,
    utilizedIngredients: Array.from(utilizedSet),
    mealPlan,
  };
}

export function loadAvailablePantryIngredients(): string[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  const names = new Set<string>();
  try {
    const rawPantry = window.localStorage.getItem('nutri_pantry_items');
    if (rawPantry) {
      const parsed: PantryItem[] = JSON.parse(rawPantry);
      if (Array.isArray(parsed)) {
        parsed.forEach((p) => {
          const isExpired =
            typeof p.daysRemaining === 'number' ? p.daysRemaining < 0 : p.status === 'vencido';
          if (!isExpired && p.name) {
            names.add(p.name.trim());
          }
        });
      }
    }
  } catch {}
  try {
    const rawFridge = window.localStorage.getItem('nutri_fridge_items');
    if (rawFridge) {
      const parsed = JSON.parse(rawFridge);
      if (Array.isArray(parsed)) {
        parsed.forEach((item) => {
          if (typeof item === 'string' && item.trim()) names.add(item.trim());
          else if (item?.name) names.add(String(item.name).trim());
        });
      }
    }
  } catch {}
  return Array.from(names);
}

export const HEALTHY_SNACK_POOL: PoolCandidate[] = [
  {
    idBase: 'sn-yogurt-chia-berries',
    mealType: 'breakfast',
    name: 'Iogurte Natural com Frutas Vermelhas e Sementes de Chia',
    description: 'Lanche proteico intermediário rico em antioxidantes e probióticos.',
    prepTime: '5 min',
    ingredients: ['170g de iogurte natural', '80g de morangos picados', '1 colher de sopa de sementes de chia', '1 pitada de canela'],
    instructions: ['Misture o iogurte com as frutas frescas picadas.', 'Polvilhe as sementes de chia e a canela e sirva gelado.'],
    nutrition: { calories: 230, protein: 18, carbs: 22, fat: 8, fiber: 5, vitamins: ['Vitamina C', 'Cálcio'], minerals: ['Cálcio', 'Magnésio'] },
    tags: ['Vegetariano', 'Sem Glúten', 'Sem Açúcar'],
  },
  {
    idBase: 'sn-eggs-cherry-tomatoes',
    mealType: 'breakfast',
    name: 'Ovos Cozidos com Tomates-Cereja e Fio de Azeite',
    description: 'Lanche cetogênico e de baixo carboidrato com saciedade duradoura.',
    prepTime: '8 min',
    ingredients: ['2 ovos cozidos', '6 tomates-cereja', '1 colher de chá de azeite extravirgem', 'Orégano e sal a gosto'],
    instructions: ['Corte os ovos ao meio e disponha os tomates-cereja.', 'Tempere com azeite, orégano e sal marinho.'],
    nutrition: { calories: 210, protein: 16, carbs: 4, fat: 15, fiber: 1, vitamins: ['Vitamina A', 'Licopeno'], minerals: ['Ferro', 'Selênio'] },
    tags: ['Low Carb', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'sn-homus-veggie-sticks',
    mealType: 'breakfast',
    name: 'Homus Artesanal com Palitos de Cenoura e Pepino',
    description: 'Snack 100% vegetal crocante, rico em fibras prebióticas e baixo índice glicêmico.',
    prepTime: '6 min',
    ingredients: ['4 colheres de sopa de homus de grão-de-bico', '1 cenoura média em palitos', '1 pepino em palitos', 'Fio de azeite de oliva'],
    instructions: ['Corte os vegetais em palitos uniformes.', 'Sirva acompanhados do homus com azeite extravirgem.'],
    nutrition: { calories: 195, protein: 7, carbs: 24, fat: 9, fiber: 7, vitamins: ['Vitamina A', 'Vitamina K'], minerals: ['Potássio', 'Ferro'] },
    tags: ['Vegano', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
  {
    idBase: 'sn-protein-smoothie-vegan',
    mealType: 'breakfast',
    name: 'Smoothie Proteico de Frutas Vermelhas com Leite Vegetal',
    description: 'Vitamina vegetal densa em nutrientes e proteínas sem glúten e sem lactose.',
    prepTime: '5 min',
    ingredients: ['200ml de leite vegetal', '100g de frutas vermelhas', '2 colheres de sopa de proteína vegetal ou sementes de abóbora', '1 colher de sopa de farelo de aveia'],
    instructions: ['Bata todos os ingredientes no liquidificador até obter textura sedosa.', 'Sirva imediatamente com cubos de gelo.'],
    nutrition: { calories: 240, protein: 20, carbs: 26, fat: 6, fiber: 6, vitamins: ['Vitamina C', 'Complexo B'], minerals: ['Magnésio', 'Zinco'] },
    tags: ['Vegano', 'Sem Lactose', 'Sem Glúten', 'Sem Açúcar'],
  },
  {
    idBase: 'sn-nuts-apple-cinnamon',
    mealType: 'breakfast',
    name: 'Mix de Castanhas com Maçã e Canela',
    description: 'Combinação energética de gorduras nobres e fibras solúveis.',
    prepTime: '3 min',
    ingredients: ['1 maçã média fatiada', '30g de castanhas-do-pará ou nozes', 'Canela em pó a gosto'],
    instructions: ['Fatie a maçã em lâminas finas.', 'Polvilhe canela em pó e acompanhe com as castanhas in natura.'],
    nutrition: { calories: 235, protein: 5, carbs: 25, fat: 14, fiber: 5, vitamins: ['Vitamina E'], minerals: ['Selênio', 'Magnésio'] },
    tags: ['Vegano', 'Sem Glúten', 'Sem Lactose', 'Sem Açúcar'],
  },
];

export function calculateDayMealTotals(meals: Record<string, any>): {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
} {
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let fiber = 0;

  if (!meals || typeof meals !== 'object') {
    return { calories, protein, carbs, fat, fiber };
  }

  ['breakfast', 'lunch', 'snack', 'dinner'].forEach((key) => {
    const meal = meals[key];
    if (meal) {
      const nut = meal.nutrition || meal;
      calories += Number(nut.calories || meal.calories || 0);
      protein += Number(nut.protein || meal.protein || 0);
      carbs += Number(nut.carbs || meal.carbs || 0);
      fat += Number(nut.fat || meal.fat || 0);
      fiber += Number(nut.fiber || meal.fiber || 0);
    }
  });

  return {
    calories: Math.round(calories),
    protein: Math.round(protein),
    carbs: Math.round(carbs),
    fat: Math.round(fat),
    fiber: Math.round(fiber),
  };
}

export function adjustDayPlanToGoals(
  mealsInput: Record<string, any>,
  profile?: UserProfile | null,
  options?: {
    availableIngredients?: string[];
    dietaryOverrides?: string[];
    daySeed?: number;
  }
): Record<'breakfast' | 'lunch' | 'snack' | 'dinner', WeeklyPlannedRecipe> {
  const goals = resolveUnifiedDailyGoals(profile);
  const targetKcal = Math.max(1200, Math.round(goals.kcal));
  const targetProtein = Math.max(50, Math.round(goals.proteinG));

  const constraints = extractDietaryConstraints(profile, options?.dietaryOverrides);

  const safeBreakfastPool = HEALTHY_RECIPE_POOL.filter(
    (c) => c.mealType === 'breakfast' && isRecipeAllowedForUser({ name: c.name, ingredients: c.ingredients }, constraints)
  );
  const safeLunchPool = HEALTHY_RECIPE_POOL.filter(
    (c) => c.mealType === 'lunch' && isRecipeAllowedForUser({ name: c.name, ingredients: c.ingredients }, constraints)
  );
  const safeDinnerPool = HEALTHY_RECIPE_POOL.filter(
    (c) => c.mealType === 'dinner' && isRecipeAllowedForUser({ name: c.name, ingredients: c.ingredients }, constraints)
  );
  const safeSnackPool = HEALTHY_SNACK_POOL.filter(
    (c) => isRecipeAllowedForUser({ name: c.name, ingredients: c.ingredients }, constraints)
  );

  const seed = options?.daySeed ?? 0;

  const fallbackFromCandidate = (cand: PoolCandidate, slot: string): WeeklyPlannedRecipe => ({
    id: `auto-${cand.idBase}-${seed}-${slot}`,
    name: cand.name,
    title: cand.name,
    description: cand.description,
    prepTime: cand.prepTime,
    ingredients: [...cand.ingredients],
    instructions: [...cand.instructions],
    calories: cand.nutrition.calories,
    protein: cand.nutrition.protein,
    carbs: cand.nutrition.carbs,
    fat: cand.nutrition.fat,
    nutrition: { ...cand.nutrition },
    tags: cand.tags,
    dietaryTags: cand.tags,
  });

  const rawBreakfast: WeeklyPlannedRecipe =
    mealsInput?.breakfast && (mealsInput.breakfast.calories || mealsInput.breakfast.nutrition?.calories)
      ? { ...mealsInput.breakfast }
      : fallbackFromCandidate(safeBreakfastPool[seed % Math.max(1, safeBreakfastPool.length)] || HEALTHY_RECIPE_POOL[0], 'breakfast');

  const rawLunch: WeeklyPlannedRecipe =
    mealsInput?.lunch && (mealsInput.lunch.calories || mealsInput.lunch.nutrition?.calories)
      ? { ...mealsInput.lunch }
      : fallbackFromCandidate(safeLunchPool[seed % Math.max(1, safeLunchPool.length)] || HEALTHY_RECIPE_POOL[1], 'lunch');

  const rawSnack: WeeklyPlannedRecipe =
    mealsInput?.snack && (mealsInput.snack.calories || mealsInput.snack.nutrition?.calories)
      ? { ...mealsInput.snack }
      : fallbackFromCandidate(safeSnackPool[seed % Math.max(1, safeSnackPool.length)] || HEALTHY_SNACK_POOL[0], 'snack');

  const rawDinner: WeeklyPlannedRecipe =
    mealsInput?.dinner && (mealsInput.dinner.calories || mealsInput.dinner.nutrition?.calories)
      ? { ...mealsInput.dinner }
      : fallbackFromCandidate(safeDinnerPool[seed % Math.max(1, safeDinnerPool.length)] || HEALTHY_RECIPE_POOL[2], 'dinner');

  // Proportionally allocate daily calories:
  // Breakfast: 25%, Lunch: 35%, Snack: 15%, Dinner: 25% (total 100%)
  const slotRatios = {
    breakfast: 0.25,
    lunch: 0.35,
    snack: 0.15,
    dinner: 0.25,
  };

  const slotKcalTargets = {
    breakfast: Math.round(targetKcal * slotRatios.breakfast),
    lunch: Math.round(targetKcal * slotRatios.lunch),
    snack: Math.round(targetKcal * slotRatios.snack),
    dinner: Math.round(targetKcal * slotRatios.dinner),
  };

  // Reconcile rounding diff onto lunch so sum is strictly targetKcal
  const sumAllocated = slotKcalTargets.breakfast + slotKcalTargets.lunch + slotKcalTargets.snack + slotKcalTargets.dinner;
  slotKcalTargets.lunch += targetKcal - sumAllocated;

  const scaleRecipe = (recipe: WeeklyPlannedRecipe, slotTargetKcal: number): WeeklyPlannedRecipe => {
    const curKcal = Number(recipe.nutrition?.calories || recipe.calories || 350);
    const factor = curKcal > 0 ? slotTargetKcal / curKcal : 1;

    const curProtein = Number(recipe.nutrition?.protein || recipe.protein || 20);
    const curCarbs = Number(recipe.nutrition?.carbs || recipe.carbs || 30);
    const curFat = Number(recipe.nutrition?.fat || recipe.fat || 10);
    const curFiber = Number(recipe.nutrition?.fiber || 4);

    const scaledProtein = Math.max(4, Math.round(curProtein * factor));
    const scaledCarbs = Math.max(5, Math.round(curCarbs * factor));
    const scaledFat = Math.max(2, Math.round(curFat * factor));
    const scaledFiber = Math.max(1, Math.round(curFiber * factor));

    return {
      ...recipe,
      calories: slotTargetKcal,
      protein: scaledProtein,
      carbs: scaledCarbs,
      fat: scaledFat,
      nutrition: {
        ...(recipe.nutrition || {}),
        calories: slotTargetKcal,
        protein: scaledProtein,
        carbs: scaledCarbs,
        fat: scaledFat,
        fiber: scaledFiber,
      },
    };
  };

  const scaledBreakfast = scaleRecipe(rawBreakfast, slotKcalTargets.breakfast);
  const scaledLunch = scaleRecipe(rawLunch, slotKcalTargets.lunch);
  const scaledSnack = scaleRecipe(rawSnack, slotKcalTargets.snack);
  const scaledDinner = scaleRecipe(rawDinner, slotKcalTargets.dinner);

  // Check protein requirement
  const currentProteinTotal =
    scaledBreakfast.protein + scaledLunch.protein + scaledSnack.protein + scaledDinner.protein;

  if (currentProteinTotal < targetProtein) {
    const proteinDeficit = targetProtein - currentProteinTotal;
    // Distribute deficit between lunch (60%) and dinner (40%)
    const lunchAdd = Math.ceil(proteinDeficit * 0.6);
    const dinnerAdd = proteinDeficit - lunchAdd;

    // 1g protein = 4 kcal, 1g carb = 4 kcal. Trade carbs for protein to maintain EXACT calories!
    scaledLunch.protein += lunchAdd;
    scaledLunch.carbs = Math.max(5, scaledLunch.carbs - lunchAdd);
    scaledLunch.nutrition = {
      ...(scaledLunch.nutrition || {}),
      calories: scaledLunch.calories,
      protein: scaledLunch.protein,
      carbs: scaledLunch.carbs,
      fat: scaledLunch.fat,
      fiber: scaledLunch.nutrition?.fiber || 5,
    };

    scaledDinner.protein += dinnerAdd;
    scaledDinner.carbs = Math.max(5, scaledDinner.carbs - dinnerAdd);
    scaledDinner.nutrition = {
      ...(scaledDinner.nutrition || {}),
      calories: scaledDinner.calories,
      protein: scaledDinner.protein,
      carbs: scaledDinner.carbs,
      fat: scaledDinner.fat,
      fiber: scaledDinner.nutrition?.fiber || 5,
    };

    const boosterLabel = constraints.isVegan
      ? `Ajustado à meta: +porção de tofu/quinoa (${proteinDeficit}g proteína total compensada)`
      : `Ajustado à meta: +porção proteica magra (${proteinDeficit}g proteína total compensada)`;

    if (!scaledLunch.description?.includes('Ajustado à meta')) {
      scaledLunch.description = `${scaledLunch.description || ''} • ${boosterLabel}`.trim();
    }
  }

  return {
    breakfast: scaledBreakfast,
    lunch: scaledLunch,
    snack: scaledSnack,
    dinner: scaledDinner,
  };
}
