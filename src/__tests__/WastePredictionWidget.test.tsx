import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  collectUserPurchasePatterns,
  savePantryWasteHistory,
} from '../hooks/usePantrySpoilageChecker';
import * as geminiLib from '../lib/gemini';
import { WastePredictionWidget } from '../components/WastePredictionWidget';
import { WasteAnalysisView } from '../components/WasteAnalysisView';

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

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactElement }) => (
      <div style={{ width: 640, height: 280 }}>
        {React.isValidElement(children)
          ? React.cloneElement(children as React.ReactElement<any>, { width: 640, height: 280 })
          : children}
      </div>
    ),
  };
});

describe('WastePredictionWidget & AI Next-Week Purchase Pattern Forecast', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('collectUserPurchasePatterns consolida histórico de compras, scanner, despensa e perdas', async () => {
    localStorage.setItem(
      'nutri_pantry_scan_history',
      JSON.stringify([
        {
          id: 'scan-1',
          name: 'Espinafre Fresco',
          category: 'Vegetais & Frutas',
          storageLocation: 'geladeira',
          quantity: '1 maço',
          scannedAt: '2026-11-24',
        },
        {
          id: 'scan-2',
          name: 'Espinafre Fresco',
          category: 'Vegetais & Frutas',
          storageLocation: 'geladeira',
          quantity: '1 maço',
          scannedAt: '2026-11-26',
        },
      ])
    );

    localStorage.setItem(
      'shopping_list',
      JSON.stringify([
        { name: 'Espinafre Fresco', category: 'Vegetais & Frutas', amount: '2 maços' },
        { name: 'Arroz Integral', category: 'Grãos & Massas', amount: '1 kg' },
      ])
    );

    const patterns = await collectUserPurchasePatterns(
      null,
      [
        {
          id: 'p-1',
          name: 'Peito de Frango',
          quantity: '500g',
          category: 'Proteínas & Carnes',
          storageLocation: 'geladeira',
          addedAt: '2026-11-26',
        },
      ],
      [
        {
          id: 'w-1',
          name: 'Espinafre Fresco',
          category: 'Vegetais & Frutas',
          storageLocation: 'geladeira',
          quantity: '1 maço',
          wastedAt: '2026-11-22',
          expirationDate: '2026-11-22',
          estimatedLossReais: 8.5,
          estimatedLossKg: 0.25,
          reason: 'expired',
        },
      ]
    );

    expect(patterns.length).toBeGreaterThanOrEqual(3);
    const spinach = patterns.find((p) => p.name === 'Espinafre Fresco');
    expect(spinach).toBeTruthy();
    expect(spinach!.purchaseCount).toBe(3); // 2 scans + 1 shopping_list
    expect(spinach!.historicalWasteCount).toBe(1);
    expect(spinach!.sources).toEqual(
      expect.arrayContaining(['scan_history', 'shopping_list', 'waste_history'])
    );
    expect(patterns[0].name).toBe('Espinafre Fresco');
  });

  it('renderiza previsão da IA NutriAI para próxima semana e permite criar alerta diretamente no WasteAnalysisView', async () => {
    const forecastSpy = vi.spyOn(geminiLib, 'predictNextWeekWaste').mockResolvedValue({
      generatedAt: '2026-11-27T15:50:00.000Z',
      forecastWindowLabel: 'Próximos 7 dias',
      sourceMode: 'ai',
      overallRiskScore: 82,
      summaryInsight:
        'Suas compras semanais recorrentes de Espinafre Fresco e Morango Orgânico superam a janela de consumo em 5 dias.',
      predictedIngredients: [
        {
          ingredientName: 'Espinafre Fresco',
          category: 'Vegetais & Frutas',
          predictedWasteIndex: 88,
          riskLevel: 'crítico',
          predictedLossReais: 14.5,
          predictedLossKg: 0.5,
          purchaseFrequencyNote: '3 compras nas últimas 2 semanas',
          rationale: 'Alta perecibilidade foliar com histórico de sobra na geladeira.',
          preventiveAction: 'Branquear e congelar metade do maço no dia da compra.',
        },
        {
          ingredientName: 'Morango Orgânico',
          category: 'Vegetais & Frutas',
          predictedWasteIndex: 74,
          riskLevel: 'crítico',
          predictedLossReais: 19.0,
          predictedLossKg: 0.4,
          purchaseFrequencyNote: '2 compras seguidas no carrinho',
          rationale: 'Sensibilidade à umidade acima de 4 dias refrigerado.',
          preventiveAction: 'Consumir nos próximos 2 dias em smoothies ou congelar.',
        },
      ],
    });

    savePantryWasteHistory([
      {
        id: 'rec-ai-1',
        name: 'Espinafre Fresco',
        category: 'Vegetais & Frutas',
        storageLocation: 'geladeira',
        quantity: '250g',
        wastedAt: '2026-11-26',
        expirationDate: '2026-11-26',
        estimatedLossReais: 7.0,
        estimatedLossKg: 0.25,
        reason: 'expired',
      },
    ]);

    render(<WasteAnalysisView />);

    await waitFor(() => {
      expect(screen.getByTestId('ai-next-week-waste-prediction')).toBeTruthy();
      expect(screen.getByTestId('ai-forecast-overall-score').textContent).toBe('82/100');
    });

    expect(forecastSpy).toHaveBeenCalled();
    expect(screen.getByTestId('ai-prediction-Espinafre Fresco')).toBeTruthy();
    expect(screen.getByTestId('ai-prediction-Morango Orgânico')).toBeTruthy();
    expect(screen.getByText(/Branquear e congelar metade do maço/i)).toBeTruthy();

    // Clica em "Criar Alerta" na previsão de Morango Orgânico e confirma transição para a aba Alertas de Desperdício preenchida
    fireEvent.click(screen.getByTestId('create-alert-from-prediction-Morango Orgânico'));

    await waitFor(() => {
      expect(screen.getByTestId('waste-alert-ingredient-input')).toBeTruthy();
    });

    const ingredientInput = screen.getByTestId('waste-alert-ingredient-input') as HTMLInputElement;
    const messageInput = screen.getByTestId('waste-alert-message-input') as HTMLTextAreaElement;
    expect(ingredientInput.value).toBe('Morango Orgânico');
    expect(messageInput.value).toContain('Consumir nos próximos 2 dias');
  });

  it('WastePredictionWidget exibe estado vazio honesto quando não há padrão de compras ou histórico', async () => {
    vi.spyOn(geminiLib, 'predictNextWeekWaste').mockResolvedValue({
      generatedAt: '2026-11-27T15:50:00.000Z',
      forecastWindowLabel: 'Próximos 7 dias',
      sourceMode: 'heuristic',
      overallRiskScore: 0,
      summaryInsight:
        'Adicione compras recentes, listas ou itens na despensa para gerar a previsão de desperdício da próxima semana.',
      predictedIngredients: [],
    });

    render(<WastePredictionWidget />);

    await waitFor(() => {
      expect(screen.getByText('Padrão de compras ainda insuficiente')).toBeTruthy();
    });
  });
});
