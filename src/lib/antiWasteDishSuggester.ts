import { CURATED_DISHES_LIBRARY } from './quickDishesData';
import { getOfflineRecipes } from './offlineRecipes';
import { categorizeToSupermarketSection } from './weeklyShoppingConsolidator';
import { MealPlan } from '../types';

export interface AntiWasteDishSuggestion {
  id: string;
  name: string;
  prepTime: string;
  category: string;
  description: string;
  antiWasteTip: string;
  ingredients: string[];
  steps: string[];
  source: 'curated' | 'plan' | 'offline' | 'section_template';
}

export interface IngredientDishSuggestionsResult {
  ingredientName: string;
  section: string;
  storageZeroWasteTip: string;
  suggestions: AntiWasteDishSuggestion[];
}

interface CuratedAntiWasteTemplate {
  id: string;
  keywords: string[];
  name: string;
  prepTime: string;
  category: string;
  description: string;
  antiWasteTip: string;
  ingredients: string[];
  steps: string[];
}

function normalizeToken(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singularizeWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('oes')) return word.slice(0, -3) + 'ao';
  if (word.endsWith('es') && !word.endsWith('tes')) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function extractSearchRoots(ingredientName: string): string[] {
  const stopWords = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'em', 'para', 'ao', 'a', 'o', 'e', 'organico', 'organica', 'fresco', 'fresca', 'natural', 'integral']);
  const tokens = normalizeToken(ingredientName)
    .split(' ')
    .filter((w) => w.length >= 3 && !stopWords.has(w));
  const roots = new Set<string>();
  tokens.forEach((t) => {
    roots.add(t);
    roots.add(singularizeWord(t));
  });
  return Array.from(roots);
}

const ANTI_WASTE_DISH_TEMPLATES: CuratedAntiWasteTemplate[] = [
  {
    id: 'aw-omelete-folhas',
    keywords: ['ovo', 'ovos', 'espinafre', 'rucula', 'couve', 'tomate', 'cebola', 'queijo', 'brocolis'],
    name: 'Omelete Rústica de Aproveitamento',
    prepTime: '10 min',
    category: 'Café ou Jantar Rápido',
    description: 'Receita versátil para usar ovos, folhas murchando ou sobras de legumes picados.',
    antiWasteTip: 'Talos finos de espinafre e sobras de vegetais assados ficam deliciosos incorporados aos ovos batidos.',
    ingredients: ['2 ovos', '1 punhado de folhas ou legumes picados', '1 fio de azeite', 'Sal e orégano'],
    steps: [
      'Refogue rapidamente os vegetais ou folhas picadas com um fio de azeite por 2 minutos.',
      'Despeje os ovos batidos temperados por cima e cozinhe em fogo baixo até firmar.',
      'Dobre ao meio e sirva imediatamente.'
    ],
  },
  {
    id: 'aw-fritada-legumes',
    keywords: ['ovo', 'ovos', 'cenoura', 'abobrinha', 'brocolis', 'tomate', 'espinafre', 'pimentao', 'batata'],
    name: 'Fritada Colorida de Forno',
    prepTime: '20 min',
    category: 'Aproveitamento Integral',
    description: 'Excelente forma de reunir múltiplos vegetais próximos do vencimento em uma única assadeira.',
    antiWasteTip: 'Rale cenoura ou abobrinha com casca bem lavada para aproveitar todas as fibras sem desperdício.',
    ingredients: ['3 ovos', '1 xícara de legumes picados ou ralados', '2 colheres de queijo ralado ou ricota', 'Ervas secas'],
    steps: [
      'Bata os ovos com temperos e misture os legumes já picados ou levemente salteados.',
      'Despeje em refratário untado e asse a 190°C por cerca de 15 minutos até dourar.'
    ],
  },
  {
    id: 'aw-frango-desfiado-bowls',
    keywords: ['frango', 'peito de frango', 'file de frango', 'alface', 'tomate', 'cenoura', 'arroz', 'quinoa', 'milho'],
    name: 'Bowl Proteico com Frango Desfiado e Legumes',
    prepTime: '15 min',
    category: 'Almoço & Marmita',
    description: 'Aproveita sobras de frango grelhado ou desfiado com vegetais crocantes e base de grãos.',
    antiWasteTip: 'Se sobrou frango cozido, desfie ainda morno e congele porções individuais ou monte bowls frios.',
    ingredients: ['150g de peito de frango desfiado', 'Folhas verdes e tomate picado', 'Base de arroz ou quinoa', 'Azeite e limão'],
    steps: [
      'Tempere o frango desfiado com limão, páprica ou ervas para renovar o sabor.',
      'Monte no bowl com folhas rasgadas, legumes ralados e grãos cozidos.'
    ],
  },
  {
    id: 'aw-caldo-legumes-frango',
    keywords: ['frango', 'cenoura', 'abobora', 'cebola', 'alho', 'batata', 'chuchu', 'espinafre', 'couve'],
    name: 'Creme Aveludado de Legumes & Ervas',
    prepTime: '25 min',
    category: 'Aproveitamento Integral',
    description: 'Transforma legumes variados (inclusive partes macias) em uma sopa nutritiva e reconfortante.',
    antiWasteTip: 'Use cascas de cenoura bem higienizadas, folhas externas e talos no cozimento antes de bater.',
    ingredients: ['Legumes variados picados', 'Alho e cebola', 'Água ou caldo caseiro', 'Fio de azeite'],
    steps: [
      'Refogue alho e cebola no azeite e adicione os legumes em cubos com água até cobrir.',
      'Cozinhe até ficarem bem macios e bata tudo até formar um creme uniforme.'
    ],
  },
  {
    id: 'aw-panqueca-banana-aveia',
    keywords: ['banana', 'aveia', 'ovo', 'ovos', 'canela', 'chia', 'mel'],
    name: 'Panqueca Natural de Banana e Aveia',
    prepTime: '8 min',
    category: 'Café & Lanche',
    description: 'Aproveita bananas bem maduras dispensando açúcar adicionado na massa.',
    antiWasteTip: 'Bananas com casca bem pintada ficam ainda mais doces — amasse ou congele em rodelas para vitaminas.',
    ingredients: ['1 banana madura', '1 ovo', '2 colheres de sopa de aveia em flocos', 'Canela a gosto'],
    steps: [
      'Amasse a banana com um garfo e misture bem com o ovo, a aveia e a canela.',
      'Doure pequenas porções em frigideira antiaderente por cerca de 2 minutos de cada lado.'
    ],
  },
  {
    id: 'aw-overnight-iogurte-frutas',
    keywords: ['iogurte', 'aveia', 'chia', 'morango', 'banana', 'maca', 'mamao', 'mel', 'granola'],
    name: 'Overnight Oats com Frutas da Estação',
    prepTime: '5 min',
    category: 'Sem Fogão',
    description: 'Prepara em minutos usando potes de iogurte abertos, aveia e frutas frescas picadas.',
    antiWasteTip: 'Pedaços de morango ou maçã mais maduros liberam suco doce quando descansam com a aveia e a chia.',
    ingredients: ['1 pote de iogurte natural', '3 colheres de aveia', '1 colher de chá de chia', 'Frutas picadas'],
    steps: [
      'Misture o iogurte, a aveia e a chia em um pote com tampa.',
      'Cubra com as frutas picadas e leve à geladeira por pelo menos 2 horas ou durante a noite.'
    ],
  },
  {
    id: 'aw-smoothie-resgate-frutas',
    keywords: ['morango', 'banana', 'abacaxi', 'manga', 'mamao', 'iogurte', 'leite', 'espinafre', 'couve', 'hortela'],
    name: 'Smoothie Refrescante Zero Desperdício',
    prepTime: '4 min',
    category: 'Bebida & Lanche',
    description: 'Bata frutas maduras (ou congeladas em cubos) com iogurte ou bebida vegetal.',
    antiWasteTip: 'Folhas de couve ou hortelã extras podem ser congeladas em forminhas e batidas direto no liquidificador.',
    ingredients: ['1 xícara de frutas picadas', '200ml de iogurte natural ou leite', 'Gelo ou hortelã opcional'],
    steps: [
      'Coloque todos os ingredientes no liquidificador.',
      'Bata por 40 segundos até ficar cremoso e sirva gelado.'
    ],
  },
  {
    id: 'aw-salada-morna-graos',
    keywords: ['arroz', 'quinoa', 'lentilha', 'grao de bico', 'tomate', 'cenoura', 'pepino', 'azeite', 'limao', 'cebola'],
    name: 'Salada Mediterrânea de Grãos e Vegetais',
    prepTime: '12 min',
    category: 'Almoço Leve',
    description: 'Reaproveita arroz ou quinoa já cozidos adicionando frescor com vegetais crus e tempero cítrico.',
    antiWasteTip: 'Sementes do tomate e caldo do limão formam um molho rápido junto com o azeite sem precisar de molhos prontos.',
    ingredients: ['1 xícara de arroz ou quinoa cozida', 'Tomate e pepino em cubos', 'Azeite extra virgem e limão'],
    steps: [
      'Misture os grãos já frios com os vegetais bem picadinhos.',
      'Finalize com azeite, suco de limão, sal e ervas frescas.'
    ],
  },
  {
    id: 'aw-peixe-ervas-limao',
    keywords: ['salmao', 'tilapia', 'peixe', 'atum', 'sardinha', 'limao', 'azeite', 'alho', 'tomate', 'batata'],
    name: 'Filé de Peixe Assado com Tomate e Ervas',
    prepTime: '18 min',
    category: 'Almoço & Jantar',
    description: 'Preparo rápido na airfryer ou forno mantendo suculência com rodelas de tomate e limão.',
    antiWasteTip: 'Congele filés separados por papel manteiga caso não vá preparar todos nos próximos 2 dias.',
    ingredients: ['1 filé de peixe', 'Tomates fatiados', 'Suco de limão, alho e azeite'],
    steps: [
      'Tempere o filé com limão, alho amassado, sal e azeite.',
      'Cubra com rodelas de tomate e asse a 200°C por 12 a 15 minutos.'
    ],
  },
  {
    id: 'aw-arroz-refogado-integral',
    keywords: ['arroz', 'brocolis', 'cenoura', 'alho', 'cebola', 'ovo', 'ovos', 'ervilha'],
    name: 'Arroz Salteado Colorido na Frigideira',
    prepTime: '10 min',
    category: 'Prato Único',
    description: 'Renova arroz cozido da geladeira com brócolis, cenoura ralada e ovo mexido estilo oriental.',
    antiWasteTip: 'Talos fininhos de brócolis fatiados em rodelas finas ficam crocantes e saborosos no refogado.',
    ingredients: ['1 xícara de arroz cozido', 'Brócolis ou cenoura picados', '1 ovo', 'Alho e fio de azeite'],
    steps: [
      'Salteie os legumes picados com alho no azeite até ficarem al dente.',
      'Empurre para o canto, mexa o ovo rapidamente, misture o arroz e ajuste o sal.'
    ],
  },
  {
    id: 'aw-pasta-abacate-toast',
    keywords: ['abacate', 'avocado', 'pao', 'torrada', 'tomate', 'limao', 'ovo', 'azeite'],
    name: 'Toast Crocante com Creme de Abacate e Tomate',
    prepTime: '6 min',
    category: 'Café & Lanche',
    description: 'Combinação nutritiva para aproveitar pão amanhecido tostado e abacate no ponto.',
    antiWasteTip: 'Pincele gotas de limão na metade restante do abacate e guarde com o caroço para evitar escurecimento.',
    ingredients: ['2 fatias de pão integral', '1/2 abacate maduro', 'Tomate picado e gotas de limão'],
    steps: [
      'Toste as fatias de pão na frigideira ou torradeira.',
      'Amasse o abacate com limão e sal, espalhe no pão e finalize com tomate picado.'
    ],
  },
  {
    id: 'aw-carne-acebolada-legumes',
    keywords: ['carne', 'patinho', 'acem', 'musculo', 'alcatra', 'bife', 'cebola', 'tomate', 'pimentao', 'mandioca', 'batata'],
    name: 'Picadinho Suculento com Legumes da Despensa',
    prepTime: '22 min',
    category: 'Almoço & Jantar',
    description: 'Tirinhas ou cubos de carne refogados com cebola, tomate maduro e tubérculos em cubinhos.',
    antiWasteTip: 'Tomates muito maduros derretem rápido e criam um molho encorpado natural sem precisar de extrato pronto.',
    ingredients: ['180g de carne em cubos ou tiras', 'Cebola fatiada e tomates picados', 'Batata ou cenoura opcional', 'Alho'],
    steps: [
      'Sele a carne em panela bem quente com alho até dourar.',
      'Junte cebola e tomate picado, tampe por alguns minutos para formar molho natural e sirva.'
    ],
  },
  {
    id: 'aw-chips-assados-raizes',
    keywords: ['batata', 'batata doce', 'abobora', 'mandioca', 'cenoura', 'azeite', 'alecrim', 'paprica'],
    name: 'Cubos ou Chips Assados Crocantes',
    prepTime: '20 min',
    category: 'Acompanhamento',
    description: 'Aproveita raízes e abóboras com casca bem lavada na airfryer ou forno com ervas.',
    antiWasteTip: 'Mantenha a casca de batatas e cenouras bem escovadas para preservar nutrientes e dobrar a crocância.',
    ingredients: ['250g de batata, cenoura ou abóbora fatiada', '1 colher de chá de azeite', 'Páprica ou alecrim'],
    steps: [
      'Misture os cubos secos com azeite e temperos secos.',
      'Asse a 200°C na airfryer ou forno por 18 minutos, sacudindo na metade do tempo.'
    ],
  },
  {
    id: 'aw-pate-ricota-iogurte-ervas',
    keywords: ['ricota', 'queijo', 'cottage', 'iogurte', 'cebolinha', 'salsa', 'azeite', 'alho', 'oregano'],
    name: 'Patê Cremoso de Ervas para Lanches',
    prepTime: '5 min',
    category: 'Sem Fogão',
    description: 'Transforma sobras de queijo branco, iogurte e ervas frescas em pasta proteica.',
    antiWasteTip: 'Use talinhos tenros de salsa e cebolinha bem picados para dar aroma intenso sem jogar nada fora.',
    ingredients: ['100g de ricota ou queijo branco', '2 colheres de iogurte natural', 'Ervas frescas e azeite'],
    steps: [
      'Amasse ou processe a ricota com o iogurte e o azeite até obter creme liso.',
      'Incorpore as ervas picadas, ajuste o sal e conserve em pote fechado na geladeira por até 4 dias.'
    ],
  },
];

const SECTION_STORAGE_TIPS: Record<string, string> = {
  'Hortifrúti':
    'Lave folhas e legumes apenas perto do preparo ou seque-os bem antes de guardar; talos, folhas e cascas limpas rendem caldos, refogados e bolinhos.',
  'Laticínios & Ovos':
    'Mantenha nas prateleiras internas da geladeira (nunca na porta) e congele porções extras de queijo ralado ou claras para usar em omeletes e cremes.',
  'Carnes, Aves & Peixes':
    'Divida em porções individuais antes de congelar e prepare ensopados, desfiados ou grelhados rápidos com o que estiver descongelado.',
  'Grãos, Cereais & Padaria':
    'Armazene em potes herméticos longe da umidade; sobras cozidas de arroz ou aveia se transformam em bolinhos, bowls salteados ou panquecas em minutos.',
  'Mercearia & Temperos':
    'Combine temperos, azeite e sementes em marinadas, molhos caseiros e granolas salgadas para finalizar vegetais e proteínas sem desperdício.',
  'Bebidas & Outros':
    'Use leites, bebidas vegetais ou chás abertos em vitaminas, overnight oats ou cubos de gelo aromatizados para evitar perdas.',
};

function buildSectionFallbackSuggestions(ingredientName: string, section: string): AntiWasteDishSuggestion[] {
  const safeName = ingredientName.trim() || 'Ingrediente';
  const idPrefix = normalizeToken(safeName).replace(/\s+/g, '-') || 'item';

  switch (section) {
    case 'Hortifrúti':
      return [
        {
          id: `tpl-${idPrefix}-1`,
          name: `Salteado Rápido com ${safeName} e Alho`,
          prepTime: '10 min',
          category: 'Aproveitamento Rápido',
          description: `Preparo leve para consumir ${safeName} mantendo textura, cor e nutrientes.`,
          antiWasteTip: `Aproveite partes íntegras e talos bem fatiados de ${safeName} no mesmo refogado.`,
          ingredients: [safeName, 'Alho picado', '1 fio de azeite', 'Sal e pimenta'],
          steps: [
            `Higienize e corte ${safeName} em pedaços uniformes.`,
            'Refogue o alho no azeite e salteie em fogo médio-alto por 5 minutos.',
          ],
          source: 'section_template',
        },
        {
          id: `tpl-${idPrefix}-2`,
          name: `Bowl Nutritivo com ${safeName} Assado`,
          prepTime: '20 min',
          category: 'Almoço & Jantar',
          description: `Realça o sabor natural de ${safeName} no forno ou airfryer com ervas.`,
          antiWasteTip: `Assar concentra o sabor de itens que já estão mais macios, evitando descarte.`,
          ingredients: [safeName, 'Ervas secas ou frescas', 'Azeite', 'Grãos ou proteína à escolha'],
          steps: [
            `Tempere ${safeName} fatiado com azeite e ervas.`,
            'Asse a 200°C até dourar levemente nas bordas e sirva com sua proteína favorita.',
          ],
          source: 'section_template',
        },
        {
          id: `tpl-${idPrefix}-3`,
          name: `Omelete ou Torta de Frigideira com ${safeName}`,
          prepTime: '12 min',
          category: 'Refeição Prática',
          description: `Integra ${safeName} picado em uma base simples de ovos para café, lanche ou jantar.`,
          antiWasteTip: `Pequenas sobras de ${safeName} bastam para rechear uma porção individual sem sobrar nada.`,
          ingredients: [safeName, '2 ovos', 'Queijo ou ervas opcionais'],
          steps: [
            `Pique ${safeName} em cubinhos e refogue por 2 minutos.`,
            'Adicione os ovos batidos, tampe em fogo baixo até firmar e sirva.',
          ],
          source: 'section_template',
        },
      ];
    case 'Carnes, Aves & Peixes':
      return [
        {
          id: `tpl-${idPrefix}-1`,
          name: `${safeName} Grelhado com Limão e Ervas`,
          prepTime: '15 min',
          category: 'Prato Principal',
          description: `Preparo direto na frigideira para consumir ${safeName} fresco sem acumular sobras.`,
          antiWasteTip: `Marine apenas a porção da refeição e congele o restante já porcionado e etiquetado.`,
          ingredients: [safeName, 'Alho e limão', 'Azeite', 'Sal e ervas'],
          steps: [
            `Tempere ${safeName} com limão, alho e sal por 5 minutos.`,
            'Grelhe em frigideira quente até dourar dos dois lados e atingir o ponto desejado.',
          ],
          source: 'section_template',
        },
        {
          id: `tpl-${idPrefix}-2`,
          name: `Ensopado Express de ${safeName} com Legumes`,
          prepTime: '22 min',
          category: 'Aproveitamento Integral',
          description: `Combina ${safeName} com tomates, cebola e vegetais da geladeira em panela única.`,
          antiWasteTip: `Se houver sobras cozidas de ${safeName}, desfie para rechear wraps ou omeletes no dia seguinte.`,
          ingredients: [safeName, 'Cebola e tomate picados', 'Legumes disponíveis', 'Temperos naturais'],
          steps: [
            `Sele ${safeName} em cubos ou tiras e adicione tomate e cebola para formar molho.`,
            'Cozinhe tampado até incorporar os sabores.',
          ],
          source: 'section_template',
        },
      ];
    case 'Laticínios & Ovos':
      return [
        {
          id: `tpl-${idPrefix}-1`,
          name: `Creme Salgado ou Doce com ${safeName}`,
          prepTime: '5 min',
          category: 'Sem Fogão',
          description: `Forma rápida de consumir ${safeName} antes do vencimento em torradas, frutas ou saladas.`,
          antiWasteTip: `Porções próximas da validade rendem molhos cremosos batidos com ervas ou frutas frescas.`,
          ingredients: [safeName, 'Ervas frescas ou frutas picadas', 'Azeite ou canela'],
          steps: [
            `Misture ${safeName} com ervas e azeite (versão salgada) ou frutas e canela (versão doce).`,
            'Sirva com pães, legumes palito ou aveia.',
          ],
          source: 'section_template',
        },
        {
          id: `tpl-${idPrefix}-2`,
          name: `Massa Leve de Frigideira com ${safeName}`,
          prepTime: '10 min',
          category: 'Café & Lanche',
          description: `Incorpora ${safeName} em crepiocas, panquecas ou suflês rápidos de frigideira.`,
          antiWasteTip: `Texturas cremosas garantem umidade natural sem desperdício.`,
          ingredients: [safeName, '1 ovo', '2 colheres de aveia ou tapioca'],
          steps: [
            `Misture ${safeName} com o ovo e a farinha/aveia escolhida.`,
            'Asse em frigideira antiaderente por 2 a 3 minutos de cada lado.',
          ],
          source: 'section_template',
        },
      ];
    default:
      return [
        {
          id: `tpl-${idPrefix}-1`,
          name: `Bowl Equilibrado com ${safeName}`,
          prepTime: '10 min',
          category: 'Aproveitamento Prático',
          description: `Combina ${safeName} com vegetais frescos e proteína para uma refeição completa.`,
          antiWasteTip: `Meça apenas a quantidade necessária e mantenha o restante de ${safeName} bem vedado.`,
          ingredients: [safeName, 'Vegetais ou frutas disponíveis', 'Proteína de preferência'],
          steps: [
            `Prepare ou porcione ${safeName} conforme a embalagem.`,
            'Combine no prato com vegetais coloridos e tempere a gosto.',
          ],
          source: 'section_template',
        },
        {
          id: `tpl-${idPrefix}-2`,
          name: `Receita Express de Frigideira com ${safeName}`,
          prepTime: '12 min',
          category: 'Refeição Rápida',
          description: `Integra ${safeName} em preparos rápidos do dia a dia evitando sobras paradas na despensa.`,
          antiWasteTip: `Use a regra do "primeiro que entra, primeiro que sai" posicionando itens abertos na frente.`,
          ingredients: [safeName, 'Temperos naturais ou fruta madura', 'Fio de azeite'],
          steps: [
            `Combine ${safeName} com os acompanhamentos selecionados em fogo médio.`,
            'Finalize com ervas frescas ou sementes.',
          ],
          source: 'section_template',
        },
      ];
  }
}

export function getAntiWasteDishSuggestionsForItem(
  ingredientName: string,
  options?: {
    section?: string;
    mealPlan?: MealPlan;
    recipesUsed?: Array<{ recipeName: string; day: string; mealType: string }>;
    maxResults?: number;
  }
): IngredientDishSuggestionsResult {
  const section = options?.section || categorizeToSupermarketSection(ingredientName);
  const roots = extractSearchRoots(ingredientName);
  const maxResults = options?.maxResults ?? 4;

  const suggestions: AntiWasteDishSuggestion[] = [];
  const seenTitles = new Set<string>();

  const pushSuggestion = (dish: AntiWasteDishSuggestion) => {
    const normTitle = normalizeToken(dish.name);
    if (!normTitle || seenTitles.has(normTitle)) return;
    seenTitles.add(normTitle);
    suggestions.push(dish);
  };

  // 1. Check recipes from user's own mealPlan that already use this ingredient
  if (options?.mealPlan) {
    Object.values(options.mealPlan).forEach((dayPlan) => {
      if (!dayPlan?.meals) return;
      Object.values(dayPlan.meals).forEach((recipe) => {
        if (!recipe || !Array.isArray(recipe.ingredients)) return;
        const haystack = normalizeToken(`${recipe.name} ${recipe.ingredients.join(' ')}`);
        const matches = roots.some((r) => haystack.includes(r));
        if (matches) {
          pushSuggestion({
            id: `plan-${recipe.id}`,
            name: recipe.name,
            prepTime: recipe.prepTime || '15 min',
            category: 'No seu Plano Semanal',
            description: recipe.description || `Receita do seu cardápio semanal que utiliza ${ingredientName}.`,
            antiWasteTip: `Já está programada no seu plano — compre ou separe a quantia exata para evitar sobras.`,
            ingredients: recipe.ingredients.slice(0, 6),
            steps: Array.isArray(recipe.instructions) && recipe.instructions.length > 0
              ? recipe.instructions.slice(0, 4)
              : ['Separe os ingredientes nas quantidades do plano e prepare normalmente.'],
            source: 'plan',
          });
        }
      });
    });
  }

  // 2. Match curated anti-waste culinary templates directly by ingredient keyword
  for (const tpl of ANTI_WASTE_DISH_TEMPLATES) {
    const matched = tpl.keywords.some((kw) => {
      const normKw = normalizeToken(kw);
      return roots.some((r) => normKw === r || normKw.includes(r) || r.includes(normKw));
    });
    if (matched) {
      pushSuggestion({
        id: tpl.id,
        name: tpl.name,
        prepTime: tpl.prepTime,
        category: tpl.category,
        description: tpl.description,
        antiWasteTip: tpl.antiWasteTip,
        ingredients: tpl.ingredients,
        steps: tpl.steps,
        source: 'curated',
      });
    }
  }

  // 3. Match QuickDishes catalog
  const allQuickDishes = Object.values(CURATED_DISHES_LIBRARY).flat();
  for (const qd of allQuickDishes) {
    if (suggestions.length >= maxResults + 2) break;
    const formattedIngredients = (qd.ingredients || []).map((ing) =>
      typeof ing === 'string'
        ? ing
        : `${ing.amount ? `${ing.amount} de ` : ''}${ing.name}`.trim()
    );
    const haystack = normalizeToken(`${qd.name} ${qd.description} ${formattedIngredients.join(' ')}`);
    if (roots.length > 0 && roots.some((r) => haystack.includes(r))) {
      pushSuggestion({
        id: `qd-${qd.id}`,
        name: qd.name,
        prepTime: qd.prepTime || '12 min',
        category: qd.categoryLabel || 'Prato Rápido Saudável',
        description: qd.description,
        antiWasteTip: `Preparo ágil que utiliza ${ingredientName} em porção equilibrada para evitar desperdício.`,
        ingredients: formattedIngredients.slice(0, 6),
        steps: Array.isArray(qd.instructions) && qd.instructions.length > 0
          ? qd.instructions.slice(0, 4)
          : ['Combine os ingredientes listados e finalize conforme orientação do prato.'],
        source: 'curated',
      });
    }
  }

  // 4. Match user's saved offline recipes
  const offlineRecipes = getOfflineRecipes();
  for (const off of offlineRecipes) {
    const haystack = normalizeToken(`${off.name} ${(off.ingredients || []).join(' ')}`);
    if (roots.length > 0 && roots.some((r) => haystack.includes(r))) {
      pushSuggestion({
        id: `offline-${off.id}`,
        name: off.name,
        prepTime: off.prepTime || '15 min',
        category: 'Receita Salva',
        description: off.description || `Receita salva que aproveita ${ingredientName}.`,
        antiWasteTip: 'Receita já testada ou salva por você para consumo imediato.',
        ingredients: (off.ingredients || []).slice(0, 6),
        steps: (off.instructions || []).slice(0, 4),
        source: 'offline',
      });
    }
  }

  // 5. Fallback section templates if fewer than 2 matches
  if (suggestions.length < 2) {
    const fallbacks = buildSectionFallbackSuggestions(ingredientName, section);
    fallbacks.forEach(pushSuggestion);
  }

  return {
    ingredientName,
    section,
    storageZeroWasteTip:
      SECTION_STORAGE_TIPS[section] ||
      SECTION_STORAGE_TIPS['Hortifrúti'],
    suggestions: suggestions.slice(0, maxResults),
  };
}
