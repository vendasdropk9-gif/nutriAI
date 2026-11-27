import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PantryScanner } from '../components/PantryScanner';
import * as geminiLib from '../lib/gemini';
import { buildHeuristicStorageTechniques } from '../lib/gemini';
import type { PantryItem } from '../types';

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: null },
  db: {},
  collection: vi.fn(),
  doc: vi.fn(),
  setDoc: vi.fn().mockResolvedValue(undefined),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false }),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  getDocs: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
  OperationType: { CREATE: 'create', UPDATE: 'update', DELETE: 'delete', LIST: 'list', GET: 'get', WRITE: 'write' },
  handleFirestoreError: vi.fn(),
}));

vi.mock('../contexts/LanguageContext', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    language: 'pt-BR',
    setLanguage: vi.fn(),
  }),
}));

vi.mock('../lib/speech', () => ({
  speak: vi.fn(),
}));

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

vi.mock('html5-qrcode', () => ({
  Html5QrcodeScanner: vi.fn(),
}));

describe('PantryScanner AI Storage Optimization (Temperature & Humidity)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('buildHeuristicStorageTechniques gera faixas de temperatura e umidade adequadas por categoria', () => {
    const greens = buildHeuristicStorageTechniques({
      name: 'Rúcula Orgânica',
      category: 'Vegetais & Frutas',
      storageLocation: 'geladeira',
      daysRemaining: 2,
    });
    expect(greens.optimalTemperatureRange).toContain('°C');
    expect(greens.optimalHumidityRange).toContain('UR');
    expect(greens.storageTechniques.length).toBeGreaterThanOrEqual(2);
    expect(greens.estimatedExtendedDays).toBeGreaterThan(0);

    const chicken = buildHeuristicStorageTechniques({
      name: 'Peito de Frango',
      category: 'Proteínas & Carnes',
      storageLocation: 'geladeira',
      daysRemaining: 1,
    });
    expect(chicken.recommendedLocation).toBe('freezer');
    expect(chicken.optimalTemperatureRange).toContain('-18°C');
  });

  it('abre modal de Conservação IA ao clicar no botão do item, exibe temperatura/umidade e aplica recomendação no localStorage', async () => {
    const futureExp = new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0];
    const seededItems: PantryItem[] = [
      {
        id: 'pantry-spinach-1',
        name: 'Espinafre Fresco',
        quantity: '1 maço',
        category: 'Vegetais & Frutas',
        expirationDate: futureExp,
        daysRemaining: 2,
        status: 'perto_vencimento',
        storageLocation: 'despensa',
        addedAt: new Date().toISOString(),
      },
    ];
    localStorage.setItem('nutri_pantry_items', JSON.stringify(seededItems));

    const spyStorage = vi
      .spyOn(geminiLib, 'suggestPantryItemStorageTechniques')
      .mockResolvedValue({
        ingredientName: 'Espinafre Fresco',
        recommendedLocation: 'geladeira',
        optimalTemperatureRange: '1°C a 3°C',
        optimalHumidityRange: '90% a 95% UR',
        expectedShelfLifeGain: '+5 dias de frescor',
        estimatedExtendedDays: 5,
        packagingMethod: 'Pote hermético com papel-toalha absorvente',
        storageTechniques: [
          'Secar bem as folhas antes de vedar.',
          'Manter na gaveta de vegetais com controle de umidade alto.',
        ],
        warningSignsToWatch: ['Folhas escurecidas', 'Umidade excessiva no pote'],
        aiSummary: 'Folhosos mantêm turgor por mais tempo entre 1°C e 3°C com alta umidade controlada.',
        sourceMode: 'ai',
      });

    render(<PantryScanner />);

    await waitFor(() => {
      expect(screen.getByTestId('storage-tips-btn-pantry-spinach-1')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('storage-tips-btn-pantry-spinach-1'));

    await waitFor(() => {
      expect(spyStorage).toHaveBeenCalledTimes(1);
      expect(screen.getByText('1°C a 3°C')).toBeTruthy();
      expect(screen.getByText('90% a 95% UR')).toBeTruthy();
      expect(screen.getByText(/Secar bem as folhas antes de vedar/i)).toBeTruthy();
    });

    fireEvent.click(document.getElementById('btn-apply-storage-recommendation')!);

    await waitFor(() => {
      expect(document.getElementById('storage-applied-notice')).toBeTruthy();
    });

    const updatedRaw = localStorage.getItem('nutri_pantry_items');
    expect(updatedRaw).toBeTruthy();
    const updatedList: PantryItem[] = JSON.parse(updatedRaw!);
    const updatedSpinach = updatedList.find((it) => it.id === 'pantry-spinach-1');
    expect(updatedSpinach).toBeTruthy();
    expect(updatedSpinach!.storageLocation).toBe('geladeira');
    expect(updatedSpinach!.daysRemaining).toBeGreaterThanOrEqual(6);
  });
});
