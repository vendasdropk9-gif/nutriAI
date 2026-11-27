import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  buildWasteAnalysisData,
  checkPantrySpoilage,
  getPantryWasteHistory,
  recordPantryWasteEvent,
  savePantryWasteHistory,
  getWasteAlertReminders,
  buildSuggestedWasteAlertTemplates,
  evaluateDueWasteAlertReminders,
  PantryWasteRecord,
} from '../hooks/usePantrySpoilageChecker';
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

function formatDaysAgo(daysAgo: number, baseDate = new Date()): string {
  const d = new Date(baseDate.getTime());
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

describe('WasteAnalysisView & Spoilage Waste Aggregation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('agrega histórico de desperdício ao longo do tempo e ranqueia ingredientes mais desperdiçados', () => {
    const refDate = new Date(2026, 10, 27); // 2026-11-27
    const records: PantryWasteRecord[] = [
      {
        id: 'w-1',
        name: 'Tomate Italiano',
        category: 'Vegetais & Frutas',
        storageLocation: 'geladeira',
        quantity: '500g',
        wastedAt: '2026-11-25',
        expirationDate: '2026-11-25',
        estimatedLossReais: 7.0,
        estimatedLossKg: 0.5,
        reason: 'expired',
      },
      {
        id: 'w-2',
        name: 'Tomate Italiano',
        category: 'Vegetais & Frutas',
        storageLocation: 'geladeira',
        quantity: '400g',
        wastedAt: '2026-11-20',
        expirationDate: '2026-11-20',
        estimatedLossReais: 5.6,
        estimatedLossKg: 0.4,
        reason: 'predicted_spoiled',
        isPredictedExpiration: true,
      },
      {
        id: 'w-3',
        name: 'Iogurte Natural',
        category: 'Laticínios & Ovos',
        storageLocation: 'geladeira',
        quantity: '200g',
        wastedAt: '2026-11-05',
        expirationDate: '2026-11-05',
        estimatedLossReais: 4.8,
        estimatedLossKg: 0.2,
        reason: 'discarded',
      },
    ];

    // 7 dias: apenas w-1 (2026-11-25)
    const last7d = buildWasteAnalysisData(records, [], 7, refDate);
    expect(last7d.timelineSeries).toHaveLength(7);
    expect(last7d.summary.totalWastedItems).toBe(1);
    expect(last7d.mostWastedIngredients[0].name).toBe('Tomate Italiano');
    expect(last7d.mostWastedIngredients[0].wastedCount).toBe(1);

    // 30 dias: w-1, w-2 e w-3
    const last30d = buildWasteAnalysisData(records, [], 30, refDate);
    expect(last30d.timelineSeries).toHaveLength(30);
    expect(last30d.summary.totalWastedItems).toBe(3);
    expect(last30d.summary.mostWastedIngredient).toBe('Tomate Italiano');
    expect(last30d.mostWastedIngredients).toHaveLength(2);
    expect(last30d.mostWastedIngredients[0].wastedCount).toBe(2);
    expect(last30d.mostWastedIngredients[0].estimatedLossReais).toBeCloseTo(12.6, 2);

    // 90 dias: 13 buckets semanais
    const last90d = buildWasteAnalysisData(records, [], 90, refDate);
    expect(last90d.timelineSeries).toHaveLength(13);
    expect(last90d.summary.totalWastedItems).toBe(3);
  });

  it('checkPantrySpoilage registra automaticamente itens expirados sem duplicar entradas', async () => {
    const refDate = new Date(2026, 10, 27); // 2026-11-27

    await checkPantrySpoilage({
      referenceDate: refDate,
      items: [
        {
          id: 'expired-chicken',
          name: 'Peito de Frango',
          quantity: '500g',
          category: 'Proteínas & Carnes',
          storageLocation: 'geladeira',
          addedAt: '2026-11-20', // +3d = 2026-11-23 (expirado)
        },
      ],
    });

    const afterFirstCheck = getPantryWasteHistory();
    expect(afterFirstCheck).toHaveLength(1);
    expect(afterFirstCheck[0].name).toBe('Peito de Frango');
    expect(afterFirstCheck[0].reason).toBe('predicted_spoiled');

    // Segunda execução com o mesmo item não deve duplicar
    await checkPantrySpoilage({
      referenceDate: refDate,
      items: [
        {
          id: 'expired-chicken',
          name: 'Peito de Frango',
          quantity: '500g',
          category: 'Proteínas & Carnes',
          storageLocation: 'geladeira',
          addedAt: '2026-11-20',
        },
      ],
    });

    expect(getPantryWasteHistory()).toHaveLength(1);

    // Descarte manual atualiza razão sem duplicar
    recordPantryWasteEvent(
      {
        id: 'expired-chicken',
        name: 'Peito de Frango',
        quantity: '500g',
        category: 'Proteínas & Carnes',
        storageLocation: 'geladeira',
        addedAt: '2026-11-20',
      },
      'discarded',
      refDate
    );

    const afterDiscard = getPantryWasteHistory();
    expect(afterDiscard).toHaveLength(1);
    expect(afterDiscard[0].reason).toBe('discarded');
  });

  it('renderiza WasteAnalysisView com gráfico de barras de ingredientes mais desperdiçados, evolução temporal e filtros', async () => {
    const todayStr = formatDaysAgo(0);
    const twoDaysAgoStr = formatDaysAgo(2);
    const twelveDaysAgoStr = formatDaysAgo(12);

    savePantryWasteHistory([
      {
        id: 'rec-1',
        name: 'Espinafre Fresco',
        category: 'Vegetais & Frutas',
        storageLocation: 'geladeira',
        quantity: '250g',
        wastedAt: twoDaysAgoStr,
        expirationDate: twoDaysAgoStr,
        estimatedLossReais: 6.5,
        estimatedLossKg: 0.25,
        reason: 'expired',
      },
      {
        id: 'rec-2',
        name: 'Espinafre Fresco',
        category: 'Vegetais & Frutas',
        storageLocation: 'geladeira',
        quantity: '250g',
        wastedAt: twelveDaysAgoStr,
        expirationDate: twelveDaysAgoStr,
        estimatedLossReais: 6.5,
        estimatedLossKg: 0.25,
        reason: 'predicted_spoiled',
        isPredictedExpiration: true,
      },
      {
        id: 'rec-3',
        name: 'Leite Integral',
        category: 'Laticínios & Ovos',
        storageLocation: 'geladeira',
        quantity: '1 L',
        wastedAt: todayStr,
        expirationDate: todayStr,
        estimatedLossReais: 12.0,
        estimatedLossKg: 1.0,
        reason: 'discarded',
      },
    ]);

    render(
      <WasteAnalysisView
        items={[
          {
            id: 'risk-1',
            name: 'Morango Orgânico',
            quantity: '300g',
            category: 'Vegetais & Frutas',
            storageLocation: 'geladeira',
            expirationDate: formatDaysAgo(-1), // vence amanhã
          },
        ]}
      />
    );

    expect(screen.getByText('Análise de Desperdício')).toBeTruthy();
    expect(screen.getByText('Ingredientes Mais Desperdiçados')).toBeTruthy();
    expect(screen.getByText('Evolução do Desperdício ao Longo do Tempo')).toBeTruthy();
    expect(screen.getByTestId('waste-summary-total-items').textContent).toBe('3');
    expect(screen.getByTestId('waste-summary-top-ingredient').textContent).toBe('Espinafre Fresco');

    // Troca para 7 dias (deve excluir rec-2 de 12 dias atrás -> total passa de 3 para 2)
    fireEvent.click(screen.getByTestId('waste-range-7d'));
    await waitFor(() => {
      expect(screen.getByTestId('waste-summary-total-items').textContent).toBe('2');
    });

    // Alterna métrica do gráfico de barras para R$ e kg
    fireEvent.click(screen.getByTestId('waste-metric-estimatedLossReais'));
    expect(screen.getByText(/Gráfico de barras por perda \(r\$\)/i)).toBeTruthy();

    fireEvent.click(screen.getByTestId('waste-metric-estimatedLossKg'));
    expect(screen.getByText(/Gráfico de barras por peso \(kg\)/i)).toBeTruthy();

    // Registra perda de item em risco
    fireEvent.click(screen.getByText('Registrar Perda'));
    await waitFor(() => {
      expect(screen.getByTestId('waste-summary-total-items').textContent).toBe('3');
    });
  });

  it('exibe aba Alertas de Desperdício com sugestões baseadas no histórico e criação/gerenciamento de lembretes personalizados', async () => {
    const todayStr = formatDaysAgo(0);
    const twoDaysAgoStr = formatDaysAgo(2);

    savePantryWasteHistory([
      {
        id: 'hist-1',
        name: 'Tomate Italiano',
        category: 'Vegetais & Frutas',
        storageLocation: 'geladeira',
        quantity: '500g',
        wastedAt: todayStr,
        expirationDate: todayStr,
        estimatedLossReais: 7.5,
        estimatedLossKg: 0.5,
        reason: 'expired',
      },
      {
        id: 'hist-2',
        name: 'Tomate Italiano',
        category: 'Vegetais & Frutas',
        storageLocation: 'geladeira',
        quantity: '400g',
        wastedAt: twoDaysAgoStr,
        expirationDate: twoDaysAgoStr,
        estimatedLossReais: 6.0,
        estimatedLossKg: 0.4,
        reason: 'predicted_spoiled',
        isPredictedExpiration: true,
      },
    ]);

    const dataset = buildWasteAnalysisData(getPantryWasteHistory(), [], 30);
    const suggestions = buildSuggestedWasteAlertTemplates(dataset);
    expect(suggestions.length).toBeGreaterThanOrEqual(1);
    expect(suggestions[0].ingredientName).toBe('Tomate Italiano');
    expect(suggestions[0].wastedCount).toBe(2);

    render(<WasteAnalysisView />);

    // Muda para a aba Alertas de Desperdício
    fireEvent.click(screen.getByTestId('waste-tab-alerts'));
    expect(screen.getByText('Sugestões com Base no Histórico de Desperdício')).toBeTruthy();
    expect(screen.getByTestId('waste-suggestion-Tomate Italiano')).toBeTruthy();

    // Cria alerta rápido a partir da sugestão do histórico
    fireEvent.click(screen.getByText('Criar Alerta'));
    await waitFor(() => {
      expect(getWasteAlertReminders()).toHaveLength(1);
    });
    expect(getWasteAlertReminders()[0].ingredientName).toBe('Tomate Italiano');

    // Cria um segundo lembrete personalizado manualmente
    fireEvent.change(screen.getByTestId('waste-alert-ingredient-input'), {
      target: { value: 'Abacate Madura' },
    });
    fireEvent.change(screen.getByTestId('waste-alert-time-input'), {
      target: { value: '08:30' },
    });
    fireEvent.change(screen.getByTestId('waste-alert-frequency-select'), {
      target: { value: 'weekdays' },
    });
    fireEvent.change(screen.getByTestId('waste-alert-message-input'), {
      target: { value: 'Usar abacate na vitamina da manhã' },
    });
    fireEvent.click(screen.getByTestId('save-waste-alert-btn'));

    await waitFor(() => {
      expect(getWasteAlertReminders()).toHaveLength(2);
    });
    expect(screen.getByText('Usar abacate na vitamina da manhã')).toBeTruthy();

    // Testa disparo agendado quando horário e dia conferem (sexta-feira 2026-11-27 às 10:00)
    const alertSpy = vi.fn();
    window.addEventListener('app:pantryExpiringAlert', alertSpy);
    const evalResult = await evaluateDueWasteAlertReminders(
      getWasteAlertReminders(),
      new Date(2026, 10, 27, 10, 0, 0)
    );
    expect(evalResult.triggeredIds.length).toBe(2);
    expect(alertSpy).toHaveBeenCalledTimes(2);

    // Reavaliação no mesmo dia não deve disparar novamente
    const evalSecond = await evaluateDueWasteAlertReminders(
      getWasteAlertReminders(),
      new Date(2026, 10, 27, 10, 15, 0)
    );
    expect(evalSecond.triggeredIds).toHaveLength(0);
    window.removeEventListener('app:pantryExpiringAlert', alertSpy);
  });
});
