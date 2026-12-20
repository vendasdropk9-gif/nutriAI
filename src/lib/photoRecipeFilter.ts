import { Recipe, UserProfile } from '../types.js';
import {
  extractDietaryConstraints,
  isIngredientAllowedForUser,
  isRecipeAllowedForUser,
} from './weeklyMealPlanner.js';

export interface PhotoExcludedIngredient {
  name: string;
  reason: string;
}

export interface PhotoExclusiveRecipe extends Recipe {
  usedPhotoIngredients: string[];
  dietaryNotes?: string[];
  exclusiveToPhoto: true;
}

export interface PhotoIngredientRecipeAnalysis {
  detectedIngredients: string[];
  compatibleIngredients: string[];
  excludedRestrictedIngredients: PhotoExcludedIngredient[];
  activeRestrictions: string[];
  allergies: string[];
  recipes: PhotoExclusiveRecipe[];
  summaryMessage: string;
  usedFallback?: boolean;
}

const BASIC_PANTRY_STAPLES = new Set([
  'agua',
  'sal',
  'sal marinho',
  'pimenta',
  'pimenta do reino',
  'pimenta-do-reino',
  'gelo',
]);

function normalizeText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singularizeToken(token: string): string {
  if (token.length <= 3) return token;
  if (token.endsWith('oes')) return `${token.slice(0, -3)}ao`;
  if (token.endsWith('es') && token.length > 4) return token.slice(0, -1);
  if (token.endsWith('s')) return token.slice(0, -1);
  return token;
}

function extractCoreTokens(ingredientLine: string): string[] {
  const stopWords = new Set([
    'de',
    'da',
    'do',
    'das',
    'dos',
    'com',
    'em',
    'a',
    'o',
    'e',
    'para',
    'g',
    'kg',
    'ml',
    'l',
    'colher',
    'colheres',
    'sopa',
    'cha',
    'xicara',
    'xicaras',
    'unidade',
    'unidades',
    'un',
    'fatia',
    'fatias',
    'picado',
    'picada',
    'picados',
    'picadas',
    'ralado',
    'ralada',
    'cozido',
    'cozida',
    'fresco',
    'fresca',
    'gosto',
    'fio',
    'pitada',
    'pequeno',
    'pequena',
    'medio',
    'media',
    'grande',
  ]);

  return normalizeText(ingredientLine)
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !/^\d+$/.test(tok) && !stopWords.has(tok))
    .map(singularizeToken);
}

/**
 * Verifies that a recipe ingredient line ONLY uses items that were identified in the photo
 * (plus minimal universal culinary staples like water, salt, and black pepper).
 */
export function isIngredientContainedInPhotoSet(
  recipeIngredientLine: string,
  allowedPhotoItems: string[]
): boolean {
  const normLine = normalizeText(recipeIngredientLine);
  if (!normLine) return false;

  for (const staple of BASIC_PANTRY_STAPLES) {
    if (normLine === staple || normLine.includes(` ${staple}`) || normLine.startsWith(`${staple} `)) {
      // Distinguish "sal" from "salmão" or "salsicha"
      if (staple === 'sal' && !/\bsal\b/.test(normLine)) continue;
      return true;
    }
  }

  const lineTokens = extractCoreTokens(recipeIngredientLine);
  if (lineTokens.length === 0) return false;

  return allowedPhotoItems.some((photoItem) => {
    const normPhoto = normalizeText(photoItem);
    if (!normPhoto) return false;
    if (normLine.includes(normPhoto)) return true;

    const photoTokens = extractCoreTokens(photoItem);
    if (photoTokens.length === 0) return false;

    // Require every meaningful token in the photo item or a strong overlap to match
    return photoTokens.every((pt) =>
      lineTokens.some((lt) => lt === pt || (lt.length >= 4 && pt.length >= 4 && (lt.includes(pt) || pt.includes(lt))))
    );
  });
}

function resolveExclusionReason(
  item: string,
  constraints: ReturnType<typeof extractDietaryConstraints>
): string {
  const norm = normalizeText(item);

  for (const allergy of constraints.allergies) {
    if (allergy && norm.includes(allergy)) {
      return `Alergia configurada (${allergy})`;
    }
  }
  if (constraints.isVegan) return 'Restrição Vegana (origem animal)';
  if (constraints.isVegetarian) return 'Restrição Vegetariana';
  if (constraints.isGlutenFree) return 'Restrição Sem Glúten';
  if (constraints.isLactoseFree) return 'Restrição Sem Lactose';
  if (constraints.isSugarFree) return 'Restrição Sem Açúcar';
  if (constraints.isLowCarb) return 'Restrição Low Carb';
  return 'Incompatível com restrições alimentares do perfil';
}

export function buildPhotoExclusiveFallback(
  compatibleIngredients: string[],
  excludedRestrictedIngredients: PhotoExcludedIngredient[],
  profile?: UserProfile | null,
  extraRestrictions: string[] = []
): PhotoIngredientRecipeAnalysis {
  const constraints = extractDietaryConstraints(profile, extraRestrictions);
  const safePool = Array.from(new Set(compatibleIngredients.map((s) => s.trim()).filter(Boolean)));

  const recipes: PhotoExclusiveRecipe[] = [];

  if (safePool.length > 0) {
    const primarySlice = safePool.slice(0, Math.min(4, safePool.length));
    recipes.push({
      id: `photo-rec-1-${Date.now()}`,
      name:
        primarySlice.length >= 2
          ? `Salteado Saudável de ${primarySlice[0]} com ${primarySlice[1]}`
          : `Preparo Simples de ${primarySlice[0]}`,
      description:
        'Receita nutritiva preparada exclusivamente com os ingredientes identificados na foto e compatíveis com sua dieta.',
      prepTime: '15 min',
      ingredients: [
        ...primarySlice.map((ing) => `Porção disponível de ${ing}`),
        'Sal e água filtrada a gosto',
      ],
      instructions: [
        `Higienize e prepare: ${primarySlice.join(', ')}.`,
        'Cozinhe ou salteie em fogo médio até atingir ponto macio e dourado.',
        'Tempere apenas com sal a gosto e sirva ainda quente.',
      ],
      usedPhotoIngredients: primarySlice,
      dietaryNotes:
        constraints.restrictionsList.length > 0
          ? constraints.restrictionsList
          : ['100% Ingredientes da Foto'],
      exclusiveToPhoto: true,
      nutrition: {
        calories: Math.min(520, 140 + primarySlice.length * 65),
        protein: Math.min(38, 8 + primarySlice.length * 6),
        carbs: Math.min(42, 10 + primarySlice.length * 5),
        fat: Math.min(20, 4 + primarySlice.length * 3),
        fiber: Math.min(12, 3 + primarySlice.length * 2),
      },
    });

    if (safePool.length >= 2) {
      const secondarySlice = [...safePool].reverse().slice(0, Math.min(3, safePool.length));
      recipes.push({
        id: `photo-rec-2-${Date.now()}`,
        name: `Tigela Funcional de ${secondarySlice.join(' & ')}`,
        description:
          'Combinação equilibrada utilizando exclusivamente itens da sua foto, sem ingredientes extras.',
        prepTime: '12 min',
        ingredients: [
          ...secondarySlice.map((ing) => `1 porção de ${ing}`),
          'Água e pitada de sal',
        ],
        instructions: [
          `Corte em cubos ou tiras: ${secondarySlice.join(', ')}.`,
          'Grelhe ou cozinhe no vapor preservando nutrientes naturais.',
          'Monte em tigela equilibrada e finalize com pitada de sal.',
        ],
        usedPhotoIngredients: secondarySlice,
        dietaryNotes:
          constraints.restrictionsList.length > 0
            ? constraints.restrictionsList
            : ['100% Ingredientes da Foto'],
        exclusiveToPhoto: true,
        nutrition: {
          calories: Math.min(460, 120 + secondarySlice.length * 60),
          protein: Math.min(34, 6 + secondarySlice.length * 6),
          carbs: Math.min(36, 8 + secondarySlice.length * 5),
          fat: Math.min(18, 4 + secondarySlice.length * 2),
          fiber: Math.min(10, 2 + secondarySlice.length * 2),
        },
      });
    }
  }

  const summaryMessage =
    safePool.length === 0
      ? 'Nenhum ingrediente compatível com suas restrições alimentares restou na imagem para gerar receitas seguras.'
      : excludedRestrictedIngredients.length > 0
        ? `Identificamos ${safePool.length} ingredientes seguros na foto (${excludedRestrictedIngredients.length} removidos por restrições/alergias) e geramos receitas exclusivas.`
        : `Identificamos ${safePool.length} ingredientes na foto e criamos receitas saudáveis usando exclusivamente o que está disponível nela.`;

  return {
    detectedIngredients: [
      ...safePool,
      ...excludedRestrictedIngredients.map((e) => e.name),
    ],
    compatibleIngredients: safePool,
    excludedRestrictedIngredients,
    activeRestrictions: constraints.restrictionsList,
    allergies: profile?.allergies || [],
    recipes,
    summaryMessage,
    usedFallback: true,
  };
}

export function filterPhotoAnalysisByRestrictions(
  rawDetected: string[],
  rawRecipes: Array<Partial<PhotoExclusiveRecipe>> = [],
  profile?: UserProfile | null,
  extraRestrictions: string[] = []
): PhotoIngredientRecipeAnalysis {
  const constraints = extractDietaryConstraints(profile, extraRestrictions);

  const uniqueDetected = Array.from(
    new Set(
      (rawDetected || [])
        .map((item) => String(item || '').trim())
        .filter((item) => item.length >= 2)
    )
  );

  const compatibleIngredients: string[] = [];
  const excludedRestrictedIngredients: PhotoExcludedIngredient[] = [];

  for (const item of uniqueDetected) {
    if (isIngredientAllowedForUser(item, constraints)) {
      compatibleIngredients.push(item);
    } else {
      excludedRestrictedIngredients.push({
        name: item,
        reason: resolveExclusionReason(item, constraints),
      });
    }
  }

  const validRecipes: PhotoExclusiveRecipe[] = [];

  for (let idx = 0; idx < (rawRecipes || []).length; idx++) {
    const candidate = rawRecipes[idx];
    if (!candidate?.name || !Array.isArray(candidate.ingredients) || candidate.ingredients.length === 0) {
      continue;
    }

    // 1. Check strict dietary restrictions & allergies on the whole recipe
    if (!isRecipeAllowedForUser({ name: candidate.name, ingredients: candidate.ingredients }, constraints)) {
      continue;
    }

    // 2. Enforce exclusive use of compatible photo ingredients (no unverified external food items)
    const allowedLines = candidate.ingredients.filter((line) =>
      isIngredientContainedInPhotoSet(line, compatibleIngredients)
    );

    // Reject recipe if it depends on non-photo ingredients (more than 0 missing food items, or all lines stripped)
    const nonStapleOriginalCount = candidate.ingredients.length;
    if (allowedLines.length === 0 || allowedLines.length < nonStapleOriginalCount) {
      continue;
    }

    const usedPhotoIngredients = compatibleIngredients.filter((photoItem) =>
      allowedLines.some((line) => isIngredientContainedInPhotoSet(line, [photoItem]))
    );

    validRecipes.push({
      id: candidate.id || `photo-recipe-${idx + 1}-${Date.now()}`,
      name: String(candidate.name).trim(),
      description: String(
        candidate.description ||
          'Receita saudável gerada exclusivamente a partir dos ingredientes da imagem.'
      ).trim(),
      prepTime: String(candidate.prepTime || '20 min'),
      ingredients: allowedLines,
      instructions:
        Array.isArray(candidate.instructions) && candidate.instructions.length > 0
          ? candidate.instructions.map((s) => String(s).trim()).filter(Boolean)
          : ['Prepare os ingredientes identificados na foto e tempere com moderação.'],
      usedPhotoIngredients:
        usedPhotoIngredients.length > 0 ? usedPhotoIngredients : compatibleIngredients.slice(0, 3),
      dietaryNotes:
        Array.isArray(candidate.dietaryNotes) && candidate.dietaryNotes.length > 0
          ? candidate.dietaryNotes
          : constraints.restrictionsList,
      exclusiveToPhoto: true,
      nutrition: {
        calories: Number(candidate.nutrition?.calories || 320),
        protein: Number(candidate.nutrition?.protein || 22),
        carbs: Number(candidate.nutrition?.carbs || 24),
        fat: Number(candidate.nutrition?.fat || 12),
        fiber: candidate.nutrition?.fiber ? Number(candidate.nutrition.fiber) : 5,
      },
    });
  }

  if (validRecipes.length === 0) {
    return buildPhotoExclusiveFallback(
      compatibleIngredients,
      excludedRestrictedIngredients,
      profile,
      extraRestrictions
    );
  }

  return {
    detectedIngredients: uniqueDetected,
    compatibleIngredients,
    excludedRestrictedIngredients,
    activeRestrictions: constraints.restrictionsList,
    allergies: profile?.allergies || [],
    recipes: validRecipes,
    summaryMessage:
      excludedRestrictedIngredients.length > 0
        ? `Identificamos ${compatibleIngredients.length} ingredientes compatíveis na foto (${excludedRestrictedIngredients.length} filtrados por restrições) e geramos ${validRecipes.length} receitas exclusivas.`
        : `Identificamos ${compatibleIngredients.length} ingredientes na foto e sugerimos ${validRecipes.length} receitas saudáveis com uso exclusivo do que está na imagem.`,
    usedFallback: false,
  };
}
