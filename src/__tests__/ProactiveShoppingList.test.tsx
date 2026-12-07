import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { 
  calculateItemHistoricalFrequency, 
  computeReplacementQuantity, 
  analyzeProactiveReplacements, 
  syncProactiveItemsToShoppingList 
} from '../lib/proactiveShoppingList';
import { ProactiveShoppingWidget } from '../components/ProactiveShoppingWidget';
import { SHOPPING_CUSTOM_ITEMS_KEY } from '../lib/expirationShoppingBridge';
import { PantryItem } from '../types';

describe('Proactive Shopping List Engine & Replenishment Logic', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  describe('calculateItemHistoricalFrequency', () => {
    it('returns default 1 when no history exists', () => {
      const freq = calculateItemHistoricalFrequency('Abobrinha Italiana');
      expect(freq).toBe(1);
    });

    it('calculates increased frequency when item appears in scan history', () => {
      const mockScans = [
        { id: '1', name: 'Leite Desnatado 1L' },
        { id: '2', name: 'Leite Desnatado 1L' },
        { id: '3', name: 'Ovos Caipiras' },
      ];
      localStorage.setItem('nutri_pantry_scan_history', JSON.stringify(mockScans));

      const milkFreq = calculateItemHistoricalFrequency('Leite Desnatado');
      expect(milkFreq).toBeGreaterThanOrEqual(3); // base 1 + 2 scans
    });

    it('considers consumed items without waste in frequency calculation', () => {
      const mockConsumed = [
        { id: 'c1', name: 'Banana Nanica' },
        { id: 'c2', name: 'Banana Nanica' },
        { id: 'c3', name: 'Banana Nanica' },
      ];
      localStorage.setItem('nutri_pantry_consumed_history', JSON.stringify(mockConsumed));

      const bananaFreq = calculateItemHistoricalFrequency('Banana Nanica');
      expect(bananaFreq).toBeGreaterThanOrEqual(4); // base 1 + 3 consumed
    });
  });

  describe('computeReplacementQuantity', () => {
    it('scales replacement quantity based on high historical frequency', () => {
      const lowFreqResult = computeReplacementQuantity('Ovos Caipiras', 'Laticínios & Ovos', '1 dúzia', 1);
      const highFreqResult = computeReplacementQuantity('Ovos Caipiras', 'Laticínios & Ovos', '1 dúzia', 3);

      expect(lowFreqResult.replacementQty).toBe('1 dúzia');
      expect(highFreqResult.replacementQty).toBe('1 cartela (30 un)');
      expect(highFreqResult.reason).toContain('Consumo frequente identificado');
    });

    it('correctly scales numeric quantities such as kg and g', () => {
      const result = computeReplacementQuantity('Peito de Frango', 'Proteínas & Carnes', '1 kg', 3);
      expect(result.replacementQty).toBe('1.5 kg');
      expect(result.reason).toContain('histórico de refeições');
    });

    it('provides standard category fallback when quantity is unparsed', () => {
      const result = computeReplacementQuantity('Iogurte Grego', 'Laticínios & Ovos', 'pouco', 1);
      expect(result.replacementQty).toBe('2 potes');
      expect(result.consumptionRate).toBeDefined();
    });
  });

  describe('analyzeProactiveReplacements', () => {
    const mockPantryItems: PantryItem[] = [
      {
        id: 'p1',
        name: 'Leite Desnatado',
        category: 'Laticínios & Ovos',
        quantity: '1 litro',
        expirationDate: new Date(Date.now() + 1 * 86400000).toISOString().split('T')[0],
        daysRemaining: 1,
        status: 'perto_vencimento',
        storageLocation: 'geladeira',
        addedAt: new Date().toISOString(),
      },
      {
        id: 'p2',
        name: 'Espinafre Fresco',
        category: 'Vegetais & Frutas',
        quantity: '1 maço',
        expirationDate: new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0],
        daysRemaining: 3,
        status: 'perto_vencimento',
        storageLocation: 'geladeira',
        addedAt: new Date().toISOString(),
      },
      {
        id: 'p3',
        name: 'Arroz Integral 1kg',
        category: 'Grãos & Massas',
        quantity: '1 kg',
        expirationDate: new Date(Date.now() + 45 * 86400000).toISOString().split('T')[0],
        daysRemaining: 45,
        status: 'fresco',
        storageLocation: 'despensa',
        addedAt: new Date().toISOString(),
      },
    ];

    it('identifies items nearing expiration within threshold and excludes long-term items', () => {
      const analysis = analyzeProactiveReplacements(mockPantryItems, { leadDaysThreshold: 4 });
      expect(analysis.totalNearingExpiry).toBe(2);
      expect(analysis.items.map((i) => i.name)).toContain('Leite Desnatado');
      expect(analysis.items.map((i) => i.name)).toContain('Espinafre Fresco');
      expect(analysis.items.map((i) => i.name)).not.toContain('Arroz Integral 1kg');
    });

    it('sorts items by urgency (critica before alta)', () => {
      const analysis = analyzeProactiveReplacements(mockPantryItems, { leadDaysThreshold: 4 });
      expect(analysis.items[0].urgency).toBe('critica'); // 1 day remaining
      expect(analysis.items[1].urgency).toBe('alta'); // 3 days remaining
    });

    it('marks items already in the shopping list as isInShoppingList: true', () => {
      const existingShopping = [
        {
          id: 's1',
          name: 'Leite Desnatado',
          checked: false,
          source: 'manual',
        },
      ];
      const analysis = analyzeProactiveReplacements(mockPantryItems, {
        leadDaysThreshold: 4,
        existingShoppingItems: existingShopping,
      });

      const milk = analysis.items.find((i) => i.name === 'Leite Desnatado');
      expect(milk?.isInShoppingList).toBe(true);
      expect(milk?.selected).toBe(false); // unselected by default if already present
    });
  });

  describe('syncProactiveItemsToShoppingList', () => {
    it('saves proactive replenishment items to localStorage with source proactive-replenishment', async () => {
      const itemsToSync = [
        {
          id: 'test-1',
          pantryItemId: 'p-milk',
          name: 'Leite Integral',
          category: 'Laticínios & Ovos',
          storageLocation: 'geladeira' as const,
          currentStockQuantity: '1 litro',
          daysRemaining: 2,
          expirationDate: '2026-12-05',
          suggestedReplacementQuantity: '2 litros',
          estimatedConsumptionRate: 'Consumo diário',
          historicalFrequencyCount: 2,
          replacementReason: 'Alto consumo',
          estimatedCost: 10.5,
          unit: 'l',
          urgency: 'alta' as const,
          isInShoppingList: false,
          selected: true,
        },
      ];

      const listener = vi.fn();
      window.addEventListener('nutri:shopping-list-updated', listener);

      const result = await syncProactiveItemsToShoppingList(itemsToSync, { emitNotification: false });
      expect(result.addedCount).toBe(1);

      const raw = localStorage.getItem(SHOPPING_CUSTOM_ITEMS_KEY);
      expect(raw).toBeTruthy();
      const parsed = JSON.parse(raw!);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].name).toBe('Leite Integral');
      expect(parsed[0].quantity).toBe('2 litros');
      expect(parsed[0].source).toBe('proactive-replenishment');
      expect(parsed[0].daysUntilSpoil).toBe(2);

      expect(listener).toHaveBeenCalled();
      window.removeEventListener('nutri:shopping-list-updated', listener);
    });

    it('prevents adding duplicates if item is already in shopping list', async () => {
      localStorage.setItem(
        SHOPPING_CUSTOM_ITEMS_KEY,
        JSON.stringify([
          {
            id: 'exist-1',
            name: 'Ovos Caipiras',
            quantity: '1 dúzia',
            checked: false,
          },
        ])
      );

      const itemsToSync = [
        {
          id: 'test-2',
          pantryItemId: 'p-eggs',
          name: 'Ovos Caipiras',
          category: 'Laticínios & Ovos',
          storageLocation: 'geladeira' as const,
          currentStockQuantity: '6 unidades',
          daysRemaining: 1,
          expirationDate: '2026-12-02',
          suggestedReplacementQuantity: '1 dúzia',
          estimatedConsumptionRate: 'Consumo diário',
          historicalFrequencyCount: 3,
          replacementReason: 'Essencial',
          estimatedCost: 14.0,
          unit: 'dz',
          urgency: 'critica' as const,
          isInShoppingList: true,
          selected: true,
        },
      ];

      const result = await syncProactiveItemsToShoppingList(itemsToSync, { emitNotification: false });
      expect(result.addedCount).toBe(0);
    });
  });

  describe('ProactiveShoppingWidget Component', () => {
    const mockPantryItems: PantryItem[] = [
      {
        id: 'pantry-1',
        name: 'Iogurte Natural',
        category: 'Laticínios & Ovos',
        quantity: '2 potes',
        expirationDate: new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0],
        daysRemaining: 2,
        status: 'perto_vencimento',
        storageLocation: 'geladeira',
        addedAt: new Date().toISOString(),
      },
    ];

    it('renders proactive shopping widget with items and replacement suggestion', () => {
      render(
        <ProactiveShoppingWidget
          pantryItems={mockPantryItems}
          leadDaysThreshold={4}
        />
      );

      expect(screen.getByText('Lista de Compras Proativa')).toBeTruthy();
      expect(screen.getByText('Iogurte Natural')).toBeTruthy();
      expect(screen.getByTestId('btn-sync-all-proactive-shopping')).toBeTruthy();
    });

    it('allows toggling item selection and syncing to shopping list', async () => {
      const onNavigate = vi.fn();
      render(
        <ProactiveShoppingWidget
          pantryItems={mockPantryItems}
          leadDaysThreshold={4}
          onNavigateToShopping={onNavigate}
        />
      );

      const syncAllBtn = screen.getByTestId('btn-sync-all-proactive-shopping');
      fireEvent.click(syncAllBtn);

      await waitFor(() => {
        expect(screen.getByText(/adicionados? à Lista de Compras/i)).toBeTruthy();
      });

      // Navigate button should work
      const navBtn = screen.getByTestId('btn-navigate-to-shopping-screen');
      fireEvent.click(navBtn);
      expect(onNavigate).toHaveBeenCalled();
    });
  });
});
