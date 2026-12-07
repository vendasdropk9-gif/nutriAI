import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  getAutoShoppingReplenishEnabled,
  getShoppingListCustomItems,
  setAutoShoppingLeadDays,
  setAutoShoppingReplenishEnabled,
  SHOPPING_CUSTOM_ITEMS_KEY,
  SHOPPING_LIST_UPDATED_EVENT,
  syncExpiringPredictionsToShoppingList,
} from '../lib/expirationShoppingBridge';
import { ExpirationIntelligenceView } from '../components/ExpirationIntelligenceView';
import { ExpirationIntelligenceItemPrediction, PantryItem } from '../types';
import * as firebaseLib from '../lib/firebase';

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: null },
  db: {},
  collection: vi.fn(),
  doc: vi.fn((_db, ...segments: string[]) => ({ path: segments.join('/') })),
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
  stopSpeech: vi.fn(),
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

function formatDaysFromNow(daysOffset: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + daysOffset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

describe('Expiration Intelligence -> Shopping List Replenishment Bridge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    (firebaseLib.auth as any).currentUser = null;
  });

  it('adiciona automaticamente itens próximos ao vencimento à Lista de Compras, persiste no Firestore e evita duplicatas', async () => {
    (firebaseLib.auth as any).currentUser = { uid: 'user-123' };

    const updatedEventSpy = vi.fn();
    const notifyEventSpy = vi.fn();
    window.addEventListener(SHOPPING_LIST_UPDATED_EVENT, updatedEventSpy);
    window.addEventListener('app:notification', notifyEventSpy);

    const predictions: ExpirationIntelligenceItemPrediction[] = [
      {
        itemId: 'item-spinach',
        itemName: 'Espinafre Orgânico',
        category: 'Vegetais & Frutas',
        quantity: '1 maço',
        storageLocation: 'geladeira',
        listedExpirationDate: formatDaysFromNow(3),
        predictedSpoilDate: formatDaysFromNow(2),
        predictedDaysUntilSpoil: 2,
        listedDaysRemaining: 3,
        usageVelocityLabel: 'Consumo lento',
        usageRatePerWeek: 0.45,
        spoilageRiskScore: 86,
        spoilageRiskLevel: 'crítico',
        predictionReason: 'Baixo consumo recente.',
        actionWindowLabel: 'Usar em até 48h',
      },
      {
        itemId: 'item-rice',
        itemName: 'Arroz Integral',
        category: 'Grãos & Massas',
        quantity: '1 kg',
        storageLocation: 'despensa',
        listedExpirationDate: formatDaysFromNow(60),
        predictedSpoilDate: formatDaysFromNow(60),
        predictedDaysUntilSpoil: 60,
        listedDaysRemaining: 60,
        usageVelocityLabel: 'Uso moderado',
        usageRatePerWeek: 0.85,
        spoilageRiskScore: 20,
        spoilageRiskLevel: 'baixo',
        predictionReason: 'Estoque estável.',
        actionWindowLabel: 'Estoque estável',
      },
    ];

    const firstSync = await syncExpiringPredictionsToShoppingList(predictions, {
      leadDays: 3,
      autoOnly: true,
    });

    expect(firstSync.addedItems).toHaveLength(1);
    expect(firstSync.addedItems[0].name).toBe('Espinafre Orgânico');
    expect(firstSync.addedItems[0].source).toBe('expiration-intelligence');
    expect(firstSync.addedItems[0].daysUntilSpoil).toBe(2);

    const stored = getShoppingListCustomItems();
    expect(stored).toHaveLength(1);
    expect(stored[0].name).toBe('Espinafre Orgânico');

    expect(updatedEventSpy).toHaveBeenCalledTimes(1);
    expect(notifyEventSpy).toHaveBeenCalledTimes(1);
    expect(firebaseLib.setDoc).toHaveBeenCalledWith(
      expect.objectContaining({
        path: expect.stringMatching(/^users\/user-123\/shoppingList\/shop_exp_intel_item-spinach_/),
      }),
      expect.objectContaining({
        name: 'Espinafre Orgânico',
        source: 'expiration-intelligence',
      }),
      { merge: true }
    );

    // Segundo sync com o mesmo item (e grafia diferente/sem acento): não duplica
    const duplicateVariant: ExpirationIntelligenceItemPrediction[] = [
      { ...predictions[0], itemId: 'item-spinach-dup', itemName: 'espinafre organico' },
    ];
    const secondSync = await syncExpiringPredictionsToShoppingList(duplicateVariant, {
      leadDays: 3,
      autoOnly: true,
    });
    expect(secondSync.addedItems).toHaveLength(0);
    expect(secondSync.alreadyInListCount).toBe(1);
    expect(getShoppingListCustomItems()).toHaveLength(1);

    // Se o usuário apagar o item da Lista de Compras no mesmo ciclo, o auto-sync não re-adiciona sozinho
    localStorage.setItem(SHOPPING_CUSTOM_ITEMS_KEY, JSON.stringify([]));
    const postDeleteAutoSync = await syncExpiringPredictionsToShoppingList([predictions[0]], {
      leadDays: 3,
      autoOnly: true,
    });
    expect(postDeleteAutoSync.addedItems).toHaveLength(0);
    expect(postDeleteAutoSync.skippedCount).toBe(1);

    // Porém o usuário pode forçar a re-adição manual
    const manualReAdd = await syncExpiringPredictionsToShoppingList([predictions[0]], {
      forceItemIds: ['item-spinach'],
    });
    expect(manualReAdd.addedItems).toHaveLength(1);

    window.removeEventListener(SHOPPING_LIST_UPDATED_EVENT, updatedEventSpy);
    window.removeEventListener('app:notification', notifyEventSpy);
  });

  it('sincroniza automaticamente itens próximos ao vencimento na UI da Inteligência de Validade e permite envio manual / em lote', async () => {
    const items: PantryItem[] = [
      {
        id: 'p-urgent',
        name: 'Peito de Frango',
        quantity: '500g',
        category: 'Proteínas & Carnes',
        storageLocation: 'geladeira',
        expirationDate: formatDaysFromNow(2),
        daysRemaining: 2,
        status: 'perto_vencimento',
        addedAt: formatDaysFromNow(-1),
      },
      {
        id: 'p-stable',
        name: 'Aveia em Flocos',
        quantity: '400g',
        category: 'Grãos & Massas',
        storageLocation: 'despensa',
        expirationDate: formatDaysFromNow(45),
        daysRemaining: 45,
        status: 'fresco',
        addedAt: formatDaysFromNow(-3),
      },
    ];

    render(<ExpirationIntelligenceView items={items} />);

    // Auto-reposição ativa por padrão -> Peito de Frango (2d <= 3d) entra automaticamente na lista
    await waitFor(() => {
      const list = getShoppingListCustomItems();
      expect(list.some((i) => i.name === 'Peito de Frango')).toBe(true);
    });

    expect(screen.getByTestId('exp-intel-shopping-bridge-bar')).toBeTruthy();
    expect(await screen.findByTestId('exp-intel-in-shopping-0')).toBeTruthy();
    expect(screen.queryByTestId('exp-intel-add-shopping-0')).toBeNull();

    // Item estável (Aveia em Flocos) NÃO é adicionado automaticamente, mas pode ser adicionado manualmente
    expect(getShoppingListCustomItems().some((i) => i.name === 'Aveia em Flocos')).toBe(false);
    const addStableBtn = screen.getByTestId('exp-intel-add-shopping-1');
    fireEvent.click(addStableBtn);

    await waitFor(() => {
      expect(getShoppingListCustomItems().some((i) => i.name === 'Aveia em Flocos')).toBe(true);
    });
    expect(await screen.findByTestId('exp-intel-in-shopping-1')).toBeTruthy();
  });

  it('permite pausar a auto-reposição, ajustar a janela para 5d e enviar pendências em lote', async () => {
    setAutoShoppingReplenishEnabled(false);
    setAutoShoppingLeadDays(3);
    expect(getAutoShoppingReplenishEnabled()).toBe(false);

    const items: PantryItem[] = [
      {
        id: 'p-4d',
        name: 'Iogurte Grego',
        quantity: '2 potes',
        category: 'Laticínios & Ovos',
        storageLocation: 'geladeira',
        expirationDate: formatDaysFromNow(4),
        daysRemaining: 4,
        status: 'fresco',
        addedAt: formatDaysFromNow(-1),
      },
    ];

    render(<ExpirationIntelligenceView items={items} />);

    // Com auto-reposição pausada, nada deve ser adicionado automaticamente
    expect(getShoppingListCustomItems()).toHaveLength(0);

    // Muda limite de antecipação para 5d -> Iogurte Grego (4d) passa a ser candidato
    fireEvent.click(screen.getByTestId('exp-intel-shopping-lead-5'));

    const batchBtn = await screen.findByTestId('exp-intel-batch-shopping-btn');
    expect((batchBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(batchBtn);

    await waitFor(() => {
      const list = getShoppingListCustomItems();
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe('Iogurte Grego');
      expect(list[0].source).toBe('expiration-intelligence');
    });

    // Reativar toggle
    const toggleBtn = screen.getByTestId('exp-intel-auto-shopping-toggle');
    fireEvent.click(toggleBtn);
    expect(getAutoShoppingReplenishEnabled()).toBe(true);
  });
});
