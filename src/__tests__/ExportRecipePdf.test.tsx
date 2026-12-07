import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  exportRecipeToPdf,
  buildRecipePdfFilename,
  scaleRecipeIngredientText,
  normalizeRecipeIngredients,
} from '../lib/recipePdfExporter';
import { ExportRecipePdfButton } from '../components/ExportRecipePdfButton';
import { PrintPreviewModal } from '../components/PrintPreviewModal';
import { Recipe } from '../types';

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

const sampleRecipe: Recipe & { category?: string; chefTips?: string } = {
  id: 'recipe-pdf-1',
  name: 'Tigela Proteica de Salmão e Quinoa',
  title: 'Tigela Proteica de Salmão e Quinoa',
  description: 'Refeição balanceada rica em ômega-3 e fibras.',
  prepTime: '25 min',
  difficulty: 'Fácil',
  category: 'Almoço Fit',
  calories: 520,
  protein: 42,
  carbs: 38,
  fat: 20,
  ingredients: [
    '200g de filé de salmão fresco',
    '1 xícara de quinoa cozida',
    '1/2 abacate fatiado',
    '2 colheres de sopa de azeite de oliva',
  ],
  instructions: [
    'Tempere o salmão com sal, limão e ervas.',
    'Grelhe em fogo médio por 4 minutos de cada lado.',
    'Monte a tigela com a quinoa, o salmão e o abacate.',
  ],
  nutrition: {
    calories: 520,
    protein: 42,
    carbs: 38,
    fat: 20,
    fiber: 7,
  },
  chefTips: 'Finalize com gergelim torrado para crocância extra.',
  tags: ['Low Carb', 'Rica em Ômega-3'],
};

describe('Recipe PDF Exporter (jsPDF)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sanitizes filenames and scales ingredient quantities properly', () => {
    expect(buildRecipePdfFilename('Tigela Proteica de Salmão & Limão!')).toBe(
      'receita-tigela-proteica-de-salmao-limao.pdf'
    );
    expect(scaleRecipeIngredientText('200g de filé de salmão', 2)).toBe('400g de filé de salmão');
    expect(scaleRecipeIngredientText('1/2 abacate fatiado', 2)).toBe('1 abacate fatiado');
    expect(
      normalizeRecipeIngredients(
        [{ amount: '150g', name: 'Peito de Frango' }, '1 colher de azeite'],
        2
      )
    ).toEqual(['300g de Peito de Frango', '2 colher de azeite']);
  });

  it('generates a printable A4 jsPDF document with single and multi-page recipes', async () => {
    const result = await exportRecipeToPdf(sampleRecipe, {
      download: false,
      showPhoto: false,
      servingsMultiplier: 2,
    });

    expect(result.filename).toBe('receita-tigela-proteica-de-salmao-e-quinoa.pdf');
    expect(result.pageCount).toBe(1);
    const pdfArrayBuffer = result.doc.output('arraybuffer');
    expect(pdfArrayBuffer.byteLength).toBeGreaterThan(1000);

    // Multi-page test with many ingredients & steps
    const longRecipe: Recipe = {
      ...sampleRecipe,
      ingredients: Array.from({ length: 35 }, (_, i) => `${i + 1}00g de ingrediente especial número ${i + 1}`),
      instructions: Array.from(
        { length: 25 },
        (_, i) =>
          `Passo ${i + 1}: Misture cuidadosamente os ingredientes em fogo brando por alguns minutos até atingir a textura ideal.`
      ),
    };
    const multiPageResult = await exportRecipeToPdf(longRecipe, {
      download: false,
      showPhoto: false,
    });
    expect(multiPageResult.pageCount).toBeGreaterThan(1);
  });

  it('renders ExportRecipePdfButton and triggers PDF export on click', async () => {
    const notifySpy = vi.fn();
    const onExportedSpy = vi.fn();
    window.addEventListener('app:notification', notifySpy);

    const saveProtoSpy = vi.fn();
    // Stub jsPDF save indirectly by mocking anchor click or passing pdfOptions download: false
    render(
      <ExportRecipePdfButton
        recipe={sampleRecipe}
        servingsMultiplier={1.5}
        pdfOptions={{ download: false, showPhoto: false }}
        onExported={onExportedSpy}
      />
    );

    const btn = screen.getByTestId('export-recipe-pdf-btn');
    expect(btn.textContent).toContain('Exportar para PDF');

    fireEvent.click(btn);

    await waitFor(() => {
      expect(onExportedSpy).toHaveBeenCalledWith(
        'receita-tigela-proteica-de-salmao-e-quinoa.pdf'
      );
    });
    expect(notifySpy).toHaveBeenCalled();
    expect(btn.textContent).toContain('PDF Baixado!');

    window.removeEventListener('app:notification', notifySpy);
    void saveProtoSpy;
  });

  it('includes Exportar para PDF button inside PrintPreviewModal respecting toggles', () => {
    render(
      <PrintPreviewModal isOpen={true} onClose={vi.fn()} recipe={sampleRecipe} />
    );

    const exportBtn = screen.getByTestId('preview-export-pdf-btn');
    expect(exportBtn).toBeDefined();
    expect(exportBtn.textContent).toContain('Exportar para PDF');
  });
});
