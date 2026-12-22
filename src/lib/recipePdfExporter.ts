import { jsPDF } from 'jspdf';
import type { PrintableRecipeInput, PrintableRecipeOptions } from './recipePrinter';
import { resolveAutoLocale } from './speech';

export interface ExportRecipePdfOptions extends PrintableRecipeOptions {
  /** If false, builds and returns the jsPDF document without calling doc.save() (useful for testing). */
  download?: boolean;
  /** Optional custom filename override (must end in .pdf or will be appended). */
  filename?: string;
}

export interface ExportRecipePdfResult {
  doc: jsPDF;
  filename: string;
  pageCount: number;
}

/**
 * Removes surrogate-pair emojis and unsupported control characters so jsPDF's
 * standard Helvetica WinAnsi font renders clean Portuguese & Latin-1 text.
 */
function sanitizePdfText(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    // Remove emoji / astral symbols
    .replace(/[\u{1F000}-\u{1FFFF}]/gu, '')
    .replace(/[\u{2600}-\u{27BF}]/gu, '')
    .replace(/[\uFE00-\uFE0F\u200D]/g, '')
    // Normalize common typographic punctuation that might fall outside WinAnsi
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[•·]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function scaleRecipeIngredientText(ingredient: string, multiplier: number): string {
  if (!multiplier || multiplier === 1) return ingredient;
  const match = ingredient.match(/^([\d/.,-]+)(\s*)(.*)$/);
  if (!match) return ingredient;

  const numPart = match[1].trim();
  const spacePart = match[2] || '';
  const restPart = match[3] || '';

  let parsedVal: number | null = null;
  if (numPart.includes('/')) {
    const parts = numPart.split('/');
    if (parts.length === 2) {
      const num = parseFloat(parts[0]);
      const den = parseFloat(parts[1]);
      if (!isNaN(num) && !isNaN(den) && den !== 0) {
        parsedVal = num / den;
      }
    }
  } else {
    const cleanedNum = parseFloat(numPart.replace(',', '.'));
    if (!isNaN(cleanedNum)) {
      parsedVal = cleanedNum;
    }
  }

  if (parsedVal === null || isNaN(parsedVal)) {
    return ingredient;
  }

  const scaled = parsedVal * multiplier;
  let formattedNum = '';
  if (scaled >= 10) {
    formattedNum = Math.round(scaled).toString();
  } else if (Math.abs(scaled - Math.round(scaled)) < 0.1) {
    formattedNum = Math.round(scaled).toString();
  } else if (Math.abs(scaled - 0.5) < 0.15) {
    formattedNum = '1/2';
  } else if (Math.abs(scaled - 0.25) < 0.1) {
    formattedNum = '1/4';
  } else if (Math.abs(scaled - 0.75) < 0.1) {
    formattedNum = '3/4';
  } else if (Math.abs(scaled - 1.5) < 0.1) {
    formattedNum = '1 1/2';
  } else {
    formattedNum = scaled.toFixed(1).replace('.', ',');
  }

  return `${formattedNum}${spacePart}${restPart}`;
}

export function normalizeRecipeIngredients(
  rawIngredients: any[] | undefined,
  multiplier = 1
): string[] {
  if (!Array.isArray(rawIngredients)) return [];
  return rawIngredients
    .map((item) => {
      let text = '';
      if (typeof item === 'string') {
        text = item;
      } else if (item && typeof item === 'object') {
        if (item.amount && item.name) {
          text = `${item.amount} de ${item.name}`;
        } else if (item.name) {
          text = String(item.name);
        } else {
          text = String(item);
        }
      } else {
        text = String(item ?? '');
      }
      return scaleRecipeIngredientText(text.trim(), multiplier);
    })
    .filter(Boolean);
}

export function buildRecipePdfFilename(title: string, customFilename?: string): string {
  if (customFilename && customFilename.trim()) {
    const trimmed = customFilename.trim();
    return trimmed.toLowerCase().endsWith('.pdf') ? trimmed : `${trimmed}.pdf`;
  }
  const isEn = resolveAutoLocale().startsWith('en');
  const slug = (title || (isEn ? 'recipe-nutriai' : 'receita-nutriai'))
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${isEn ? 'recipe' : 'receita'}-${slug || 'nutriai'}.pdf`;
}

/**
 * Attempts to convert an image URL or data URI to a JPEG data URL for embedding in jsPDF.
 * Returns null gracefully on SSR, CORS restriction, or timeout so export never fails.
 */
async function loadImageForPdf(src?: string): Promise<{ dataUrl: string; format: 'JPEG' | 'PNG' } | null> {
  if (!src || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  if (src.startsWith('data:image/png')) {
    return { dataUrl: src, format: 'PNG' };
  }
  if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg')) {
    return { dataUrl: src, format: 'JPEG' };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 2200);

    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const targetW = Math.min(img.naturalWidth || 400, 600);
        const ratio = (img.naturalHeight || 300) / (img.naturalWidth || 400);
        canvas.width = targetW;
        canvas.height = Math.round(targetW * ratio);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve({ dataUrl, format: 'JPEG' });
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    };

    img.src = src;
  });
}

/**
 * Generates a cleanly formatted, printable A4 PDF document for the given recipe using jsPDF.
 */
export async function exportRecipeToPdf(
  recipe: PrintableRecipeInput,
  options: ExportRecipePdfOptions = {}
): Promise<ExportRecipePdfResult> {
  const locale = resolveAutoLocale();
  const isEn = locale.startsWith('en');
  const title = sanitizePdfText(recipe.name || recipe.title || (isEn ? 'Healthy Recipe' : 'Receita Saudável'));
  const description = sanitizePdfText(recipe.description || '');
  const prepTime = sanitizePdfText(recipe.prepTime || '30 min');
  const difficulty = sanitizePdfText(recipe.difficulty || '');
  const category = sanitizePdfText(options.category || recipe.category || '');
  const chefTip = sanitizePdfText(options.chefTip || recipe.chefTips || '');
  const servings = options.servings ?? recipe.servings;
  const multiplier =
    options.servingsMultiplier && options.servingsMultiplier > 0 ? options.servingsMultiplier : 1;

  const showPhoto = options.showPhoto !== false;
  const showNutrition = options.showNutrition !== false;
  const showChefTip = options.showChefTip !== false;
  const showIngredients = options.showIngredients !== false;
  const showInstructions = options.showInstructions !== false;

  const ingredients = normalizeRecipeIngredients(recipe.ingredients, multiplier).map(sanitizePdfText);
  const instructions = Array.isArray(recipe.instructions)
    ? recipe.instructions.map((s) => sanitizePdfText(s)).filter(Boolean)
    : [];

  const calories = Math.round((recipe.nutrition?.calories ?? recipe.calories ?? 0) * multiplier);
  const protein = Math.round((recipe.nutrition?.protein ?? recipe.protein ?? 0) * multiplier);
  const carbs = Math.round((recipe.nutrition?.carbs ?? recipe.carbs ?? 0) * multiplier);
  const fat = Math.round((recipe.nutrition?.fat ?? recipe.fat ?? 0) * multiplier);
  const fiber = Math.round((recipe.nutrition?.fiber ?? 0) * multiplier);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 15;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 18;

  let y = 14;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > bottomLimit) {
      doc.addPage();
      y = 16;
      // Subtle continuation top bar
      doc.setFillColor(5, 150, 105);
      doc.rect(0, 0, pageWidth, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`NutriAI  |  ${title}`, marginX, 10);
      doc.setDrawColor(226, 232, 240);
      doc.line(marginX, 12, pageWidth - marginX, 12);
      y = 18;
    }
  };

  // --- 1. HEADER BRANDING ---
  doc.setFillColor(5, 150, 105); // Emerald 600
  doc.rect(0, 0, pageWidth, 4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('Nutri', marginX, y);
  const nutriWidth = doc.getTextWidth('Nutri');
  doc.setTextColor(5, 150, 105);
  doc.text('AI', marginX + nutriWidth, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(isEn ? 'PRINTABLE RECIPE CARD' : 'FICHA CULINÁRIA IMPRIMÍVEL', marginX, y + 4.5);

  const dateStr = new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date());
  doc.text(`${isEn ? 'Exported on' : 'Exportado em'} ${dateStr}`, pageWidth - marginX, y + 1, { align: 'right' });

  y += 8;
  doc.setDrawColor(5, 150, 105);
  doc.setLineWidth(0.6);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  // --- 2. HERO: TITLE, DESCRIPTION, OPTIONAL PHOTO & META ---
  const imageSrc = showPhoto ? recipe.imageUrl || recipe.image : undefined;
  const loadedImage = showPhoto ? await loadImageForPdf(imageSrc) : null;

  const photoW = loadedImage ? 42 : 0;
  const photoH = loadedImage ? 30 : 0;
  const heroTextWidth = loadedImage ? contentWidth - photoW - 6 : contentWidth;

  const titleStartY = y;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(title, heroTextWidth);
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 7;

  if (description) {
    y += 1;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    const descLines = doc.splitTextToSize(description, heroTextWidth);
    doc.text(descLines, marginX, y);
    y += descLines.length * 4.4;
  }

  // Meta badges row (clean text boxes)
  const metaItems: string[] = [`${isEn ? 'Prep' : 'Tempo'}: ${prepTime}`];
  if (servings) {
    metaItems.push(`${isEn ? 'Yield' : 'Rendimento'}: ${sanitizePdfText(servings)}${multiplier !== 1 ? ` (${multiplier}x)` : ''}`);
  } else if (multiplier !== 1) {
    metaItems.push(`${isEn ? 'Scale' : 'Escala'}: ${multiplier}x`);
  }
  if (difficulty) metaItems.push(`${isEn ? 'Difficulty' : 'Dificuldade'}: ${difficulty}`);
  if (category) metaItems.push(`${isEn ? 'Category' : 'Categoria'}: ${category}`);

  y += 2.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  let metaX = marginX;
  const maxMetaX = marginX + heroTextWidth;

  for (const label of metaItems) {
    const boxW = doc.getTextWidth(label) + 5;
    if (metaX + boxW > maxMetaX && metaX > marginX) {
      metaX = marginX;
      y += 6.5;
    }
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.roundedRect(metaX, y - 3.6, boxW, 5.2, 1.2, 1.2, 'FD');
    doc.setTextColor(51, 65, 85);
    doc.text(label, metaX + 2.5, y);
    metaX += boxW + 2.5;
  }
  y += 5;

  if (loadedImage) {
    const imgX = pageWidth - marginX - photoW;
    const imgY = titleStartY - 3;
    try {
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.addImage(loadedImage.dataUrl, loadedImage.format, imgX, imgY, photoW, photoH);
      doc.rect(imgX, imgY, photoW, photoH, 'S');
    } catch {
      // Ignore image placement failure gracefully
    }
    if (y < imgY + photoH + 3) {
      y = imgY + photoH + 3;
    }
  }

  y += 2;

  // --- 3. NUTRITION STRIP ---
  if (showNutrition) {
    ensureSpace(20);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, y, contentWidth, 16, 2, 2, 'FD');

    const macros = [
      { label: isEn ? 'CALORIES' : 'CALORIAS', value: `${calories} kcal` },
      { label: isEn ? 'PROTEIN' : 'PROTEÍNAS', value: `${protein} g` },
      { label: isEn ? 'CARBS' : 'CARBOIDRATOS', value: `${carbs} g` },
      { label: isEn ? 'FAT' : 'GORDURAS', value: `${fat} g` },
      { label: isEn ? 'FIBER' : 'FIBRAS', value: `${fiber} g` },
    ];
    const colW = contentWidth / macros.length;

    macros.forEach((m, idx) => {
      const cx = marginX + colW * idx + colW / 2;
      if (idx > 0) {
        doc.setDrawColor(226, 232, 240);
        doc.line(marginX + colW * idx, y + 3, marginX + colW * idx, y + 13);
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(m.label, cx, y + 5.5, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(m.value, cx, y + 12, { align: 'center' });
    });

    y += 22;
  }

  // --- 4. INGREDIENTS SECTION ---
  if (showIngredients && ingredients.length > 0) {
    ensureSpace(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(isEn ? 'INGREDIENTS' : 'INGREDIENTES', marginX, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    const countText = `${ingredients.length} ${isEn ? (ingredients.length === 1 ? 'item' : 'items') : (ingredients.length === 1 ? 'item' : 'itens')}${multiplier !== 1 ? ` (${isEn ? 'scale' : 'escala'} ${multiplier}x)` : ''}`;
    doc.text(countText, pageWidth - marginX, y, { align: 'right' });

    y += 2;
    doc.setDrawColor(5, 150, 105);
    doc.setLineWidth(0.45);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 5.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);

    for (const ing of ingredients) {
      const lines = doc.splitTextToSize(ing, contentWidth - 8);
      const itemH = Math.max(5.5, lines.length * 4.5 + 1.5);
      ensureSpace(itemH + 1);

      // Printable checkbox
      doc.setDrawColor(100, 116, 139);
      doc.setFillColor(255, 255, 255);
      doc.setLineWidth(0.3);
      doc.rect(marginX + 0.5, y - 2.9, 3.2, 3.2, 'FD');

      doc.setTextColor(30, 41, 59);
      doc.text(lines, marginX + 6.5, y);
      y += itemH;
    }

    y += 4;
  }

  // --- 5. INSTRUCTIONS SECTION ---
  if (showInstructions && instructions.length > 0) {
    ensureSpace(16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(isEn ? 'PREPARATION' : 'MODO DE PREPARO', marginX, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${instructions.length} ${isEn ? (instructions.length === 1 ? 'step' : 'steps') : (instructions.length === 1 ? 'passo' : 'passos')}`,
      pageWidth - marginX,
      y,
      { align: 'right' }
    );

    y += 2;
    doc.setDrawColor(5, 150, 105);
    doc.setLineWidth(0.45);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 6;

    for (let idx = 0; idx < instructions.length; idx++) {
      const stepText = instructions[idx];
      const stepLines = doc.splitTextToSize(stepText, contentWidth - 10);
      const stepH = Math.max(6.5, stepLines.length * 4.6 + 2.5);
      ensureSpace(stepH + 1);

      // Step badge circle
      doc.setFillColor(5, 150, 105);
      doc.circle(marginX + 3, y - 1.3, 2.7, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      doc.text(String(idx + 1), marginX + 3, y - 0.3, { align: 'center' });

      // Step body
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      doc.text(stepLines, marginX + 8.5, y);
      y += stepH;
    }

    y += 3;
  }

  // --- 6. CHEF TIP CALLOUT ---
  if (showChefTip && chefTip) {
    const tipLines = doc.splitTextToSize(chefTip, contentWidth - 10);
    const boxH = 9 + tipLines.length * 4.4;
    ensureSpace(boxH + 4);

    doc.setFillColor(240, 253, 244); // Emerald 50
    doc.setDrawColor(5, 150, 105);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, y, contentWidth, boxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(6, 95, 70);
    doc.text(isEn ? "CHEF MALU'S TIP" : 'DICA DA CHEF MALU', marginX + 4, y + 5.5);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(22, 101, 52);
    doc.text(tipLines, marginX + 4, y + 10.5);

    y += boxH + 5;
  }

  // --- 7. TAGS LINE ---
  if (Array.isArray(recipe.tags) && recipe.tags.length > 0) {
    const tagsLine = `Tags: ${recipe.tags.map((tg) => sanitizePdfText(tg)).filter(Boolean).join(', ')}`;
    const wrappedTags = doc.splitTextToSize(tagsLine, contentWidth);
    ensureSpace(wrappedTags.length * 4.2 + 3);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(wrappedTags, marginX, y);
  }

  // --- 8. PAGE FOOTERS ---
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      isEn ? 'NutriAI - Printable kitchen-ready recipe • Enjoy!' : 'NutriAI - Receita formatada para impressão culinária • Bom apetite!',
      marginX,
      pageHeight - 8.5
    );
    doc.text(
      isEn ? `Page ${page} of ${totalPages}` : `Página ${page} de ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 8.5,
      { align: 'right' }
    );
  }

  const filename = buildRecipePdfFilename(title, options.filename);
  if (options.download !== false) {
    doc.save(filename);
  }

  return {
    doc,
    filename,
    pageCount: totalPages,
  };
}
