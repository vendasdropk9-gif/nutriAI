import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  buildExpirationIntelligenceReportHeuristic,
  predictItemSpoilageFromUsage,
} from '../lib/expirationIntelligence';
import { savePantryWasteHistory } from '../hooks/usePantrySpoilageChecker';
import { ExpirationIntelligenceView } from '../components/ExpirationIntelligenceView';
import { PantryItem } from '../types';
import * as geminiLib from '../lib/gemini';

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: null },
  db: {},
  collection: vi.fn(),
  doc: vi.fn(),
  setDoc: vi.fn().mockResolvedValue(undefined),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  getDocs: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
  OperationType: { CREATE: 'create', UPDATE: 'update', DELETE: 'delete', LIST: 'list', GET: 'get', WRITE: 'write' },
  handleFirestoreError: vi.fn(),
}));

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

vi.mock('../lib/speech', () => ({
  speak: vi.fn(),
}));

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactElement }) => (
      <div style={{ width: 640, height: 220 }}>
        {React.isValidElement(children)
          ? React.cloneElement(children as React.ReactElement<any>, { width: 640, height: 220 })
          : children}
      </div>
    ),
  };
});

function formatDaysFromNow(daysOffset: number, base = new Date()): string {
  const d = new Date(base.getTime());
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().split('T')[0];
}

describe('ExpirationIntelligenceView & Usage-Pattern Spoilage Prediction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('prevê deterioração antecipada quando há histórico de desperdício e baixo uso nas refeições', () => {
    const refDate = new Date(2026, 10, 30);

    savePantryWasteHistory([
      {
        id: 'w-spinach',
        name: 'Espinafre Orgânico',
        category: 'Vegetais & Frutas',
        storageLocation: 'geladeira',
        quantity: '250g',
        wastedAt: '2026-11-24',
        expirationDate: '2026-11-24',
        estimatedLossReais: 8.5,
        estimatedLossKg: 0.25,
        reason: 'expired',
      },
      {
        id: 'w-spinach-2',
        name: 'Espinafre Orgânico',
        category: 'Vegetais & Frutas',
        storageLocation: 'geladeira',
        quantity: '250g',
        wastedAt: '2026-11-18',
        expirationDate: '2026-11-18',
        estimatedLossReais: 8.5,
        estimatedLossKg: 0.25,
        reason: 'predicted_spoiled',
      },
    ]);

    localStorage.setItem(
      'nutri_intake_logs',
      JSON.stringify([
        { id: 'l-1', recipeName: 'Omelete com Frango Grelhado', date: '2026-11-29' },
        { id: 'l-2', recipeName: 'Frango Desfiado com Arroz', date: '2026-11-28' },
      ])
    );

    const spinach: PantryItem = {
      id: 'item-spinach',
      name: 'Espinafre Orgânico',
      quantity: '1 maço',
      category: 'Vegetais & Frutas',
      storageLocation: 'geladeira',
      expirationDate: formatDaysFromNow(5, refDate),
      daysRemaining: 5,
      status: 'fresco',
      addedAt: formatDaysFromNow(-3, refDate),
    };

    const chicken: PantryItem = {
      id: 'item-chicken',
      name: 'Frango Grelhado',
      quantity: '500g',
      category: 'Proteínas & Carnes',
      storageLocation: 'geladeira',
      expirationDate: formatDaysFromNow(4, refDate),
      daysRemaining: 4,
      status: 'fresco',
      addedAt: formatDaysFromNow(0, refDate),
    };

    const spinachPred = predictItemSpoilageFromUsage(spinach, { referenceDate: refDate });
    const chickenPred = predictItemSpoilageFromUsage(chicken, { referenceDate: refDate });

    expect(spinachPred.predictedDaysUntilSpoil).toBeLessThan(spinachPred.listedDaysRemaining);
    expect(spinachPred.spoilageRiskScore).toBeGreaterThan(chickenPred.spoilageRiskScore);
    expect(spinachPred.usageRatePerWeek).toBeLessThan(chickenPred.usageRatePerWeek);
  });

  it('gera receitas proativas usando especificamente os ingredientes de maior risco de deterioração', () => {
    const items: PantryItem[] = [
      {
        id: 'p-1',
        name: 'Tomate Italiano',
        quantity: '4 unidades',
        category: 'Vegetais & Frutas',
        storageLocation: 'geladeira',
        expirationDate: formatDaysFromNow(2),
        daysRemaining: 2,
        status: 'perto_vencimento',
        addedAt: formatDaysFromNow(-3),
      },
      {
        id: 'p-2',
        name: 'Iogurte Grego',
        quantity: '2 potes',
        category: 'Laticínios & Ovos',
        storageLocation: 'geladeira',
        expirationDate: formatDaysFromNow(3),
        daysRemaining: 3,
        status: 'perto_vencimento',
        addedAt: formatDaysFromNow(-4),
      },
    ];

    const report = buildExpirationIntelligenceReportHeuristic(items);
    expect(report.itemPredictions).toHaveLength(2);
    expect(report.proactiveRecipes.length).toBeGreaterThanOrEqual(2);
    expect(report.proactiveRecipes[0].targetSpoilingIngredients).toContain('Tomate Italiano');
  });

  it('renderiza ExpirationIntelligenceView, filtra previsões, gera receitas com foco via IA e dispara Modo Cozinha / Consumir', async () => {
    const items: PantryItem[] = [
      {
        id: 'p-1',
        name: 'Peito de Frango',
        quantity: '500g',
        category: 'Proteínas & Carnes',
        storageLocation: 'geladeira',
        expirationDate: formatDaysFromNow(1),
        daysRemaining: 1,
        status: 'perto_vencimento',
        addedAt: formatDaysFromNow(-2),
      },
      {
        id: 'p-2',
        name: 'Arroz Integral',
        quantity: '1 kg',
        category: 'Grãos & Massas',
        storageLocation: 'despensa',
        expirationDate: formatDaysFromNow(60),
        daysRemaining: 60,
        status: 'fresco',
        addedAt: formatDaysFromNow(-5),
      },
    ];

    const aiSpy = vi.spyOn(geminiLib, 'generateExpirationIntelligence').mockResolvedValue({
      generatedAt: new Date().toISOString(),
      sourceMode: 'ai',
      usageSummaryInsight: 'Peito de Frango requer uso nas próximas 24h pelo padrão recente.',
      itemPredictions: buildExpirationIntelligenceReportHeuristic(items).itemPredictions,
      proactiveRecipes: [
        {
          id: 'ai-rec-1',
          title: 'Tiras de Frango com Arroz Integral Aromático',
          description: 'Receita proativa focada no aproveitamento imediato de Peito de Frango.',
          prepTime: '20 min',
          difficulty: 'Fácil',
          targetSpoilingIngredients: ['Peito de Frango'],
          urgentExpiringIngredientsUsed: ['Peito de Frango'],
          otherPantryIngredientsUsed: ['Arroz Integral'],
          staplesNeeded: ['Azeite', 'Alho'],
          urgencyWindow: 'Preparar em até 24h',
          estimatedSavingsReais: 19.5,
          calories: 410,
          protein: 38,
          carbs: 34,
          fat: 11,
          ingredients: ['500g de Peito de Frango', '1 xícara de Arroz Integral'],
          instructions: ['Tempere e grelhe o frango.', 'Sirva com o arroz integral.'],
          chefTip: 'Aproveite o fundo da frigideira com um fio de limão.',
          zeroWasteScore: 98,
        },
      ],
    });

    const onCookRecipe = vi.fn();
    const onConsumeRecipe = vi.fn();
    const onMarkItemConsumed = vi.fn();

    render(
      <ExpirationIntelligenceView
        items={items}
        onCookRecipe={onCookRecipe}
        onConsumeRecipeIngredients={onConsumeRecipe}
        onMarkItemConsumed={onMarkItemConsumed}
      />
    );

    expect(screen.getByTestId('expiration-intelligence-view')).toBeTruthy();
    expect(screen.getByTestId('exp-intel-kpi-total').textContent).toBe('2');

    // Filter by despensa location -> shows Arroz Integral only
    fireEvent.click(screen.getByTestId('exp-intel-loc-filter-despensa'));
    expect(screen.queryByTestId('exp-intel-item-row-1')).toBeNull();
    expect(screen.getByTestId('exp-intel-item-row-0').textContent).toContain('Arroz Integral');

    // Reset location filter
    fireEvent.click(screen.getByTestId('exp-intel-loc-filter-todos'));

    // Click Receita Proativa on first row (Peito de Frango)
    fireEvent.click(screen.getByTestId('exp-intel-focus-recipe-0'));
    await waitFor(() => {
      expect(aiSpy).toHaveBeenCalledWith(items, expect.objectContaining({ focusItemName: 'Peito de Frango' }));
    });
    expect(await screen.findByText('Tiras de Frango com Arroz Integral Aromático')).toBeTruthy();

    // Trigger cook & consume buttons
    fireEvent.click(screen.getByTestId('exp-intel-cook-btn-0'));
    expect(onCookRecipe).toHaveBeenCalledWith(expect.objectContaining({ title: 'Tiras de Frango com Arroz Integral Aromático' }));

    fireEvent.click(screen.getByTestId('exp-intel-consume-recipe-btn-0'));
    expect(onConsumeRecipe).toHaveBeenCalledWith(expect.objectContaining({ id: 'ai-rec-1' }));

    // Mark single item consumed
    fireEvent.click(screen.getByTestId('exp-intel-consume-item-0'));
    expect(onMarkItemConsumed).toHaveBeenCalledWith(expect.objectContaining({ id: 'p-1' }));
  });

  it('exibe estado vazio com CTA quando não há itens na despensa', () => {
    const onOpenScanTab = vi.fn();
    render(<ExpirationIntelligenceView items={[]} onOpenScanTab={onOpenScanTab} />);

    expect(screen.getByTestId('expiration-intelligence-empty')).toBeTruthy();
    fireEvent.click(screen.getByText('Escanear Código'));
    expect(onOpenScanTab).toHaveBeenCalledTimes(1);
  });
});
