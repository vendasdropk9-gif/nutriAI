import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import {
  estimateIngredientShelfLifeDays,
  calculateEstimatedShelfLife,
  checkPantrySpoilage,
  usePantrySpoilageChecker,
  PREDICTED_EXPIRATION_PUSH_LEAD_DAYS,
} from '../hooks/usePantrySpoilageChecker';

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: null },
  db: {},
  collection: vi.fn(),
  getDocs: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
}));

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

describe('usePantrySpoilageChecker - Estimated Shelf-Life & 2-Day Pre-Expiration Push', () => {
  const originalNotification = globalThis.Notification;
  const originalServiceWorker = navigator.serviceWorker;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'Notification', {
      value: originalNotification,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: originalServiceWorker,
      configurable: true,
      writable: true,
    });
  });

  it('estima vida útil (shelf-life) realista por ingrediente, categoria e local de armazenamento', () => {
    expect(
      estimateIngredientShelfLifeDays({
        name: 'Peito de Frango Resfriado',
        category: 'Proteínas & Carnes',
        storageLocation: 'geladeira',
      })
    ).toBe(3);

    expect(
      estimateIngredientShelfLifeDays({
        name: 'Peito de Frango Resfriado',
        category: 'Proteínas & Carnes',
        storageLocation: 'freezer',
      })
    ).toBe(90);

    expect(
      estimateIngredientShelfLifeDays({
        name: 'Iogurte Natural',
        category: 'Laticínios & Ovos',
        storageLocation: 'geladeira',
      })
    ).toBe(7);

    expect(
      estimateIngredientShelfLifeDays({
        name: 'Arroz Integral',
        category: 'Grãos & Massas',
        storageLocation: 'despensa',
      })
    ).toBe(180);

    expect(
      estimateIngredientShelfLifeDays({
        name: 'Molho Caseiro',
        shelfLifeDays: 4,
      })
    ).toBe(4);
  });

  it('calcula validade prevista a partir da data de entrada e sinaliza notificação exata com 2 dias de antecedência', () => {
    const referenceDate = new Date(2026, 10, 27); // 2026-11-27

    // Iogurte (7 dias) entrou em 2026-11-22 -> vence 2026-11-29 (faltam 2 dias)
    const twoDaysBefore = calculateEstimatedShelfLife(
      {
        name: 'Iogurte Natural',
        category: 'Laticínios & Ovos',
        storageLocation: 'geladeira',
        addedAt: '2026-11-22T09:00:00',
      },
      referenceDate
    );

    expect(twoDaysBefore.estimatedShelfLifeDays).toBe(7);
    expect(twoDaysBefore.entryDate).toBe('2026-11-22');
    expect(twoDaysBefore.predictedExpirationDate).toBe('2026-11-29');
    expect(twoDaysBefore.daysRemaining).toBe(2);
    expect(twoDaysBefore.shouldNotify2DaysBefore).toBe(true);

    // Iogurte (7 dias) entrou em 2026-11-23 -> vence 2026-11-30 (faltam 3 dias)
    const threeDaysBefore = calculateEstimatedShelfLife(
      {
        name: 'Iogurte Natural',
        category: 'Laticínios & Ovos',
        storageLocation: 'geladeira',
        addedAt: '2026-11-23T09:00:00',
      },
      referenceDate
    );

    expect(threeDaysBefore.daysRemaining).toBe(3);
    expect(threeDaysBefore.shouldNotify2DaysBefore).toBe(false);
  });

  it('dispara push notification 2 dias antes da expiração prevista e não dispara quando faltam 3 dias', async () => {
    const referenceDate = new Date(2026, 10, 27); // 2026-11-27
    const showNotificationMock = vi.fn().mockResolvedValue(undefined);
    const postMessageMock = vi.fn();
    const nativeNotificationSpy = vi.fn();

    Object.defineProperty(globalThis, 'Notification', {
      value: Object.assign(nativeNotificationSpy, { permission: 'granted' }),
      configurable: true,
      writable: true,
    });

    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        ready: Promise.resolve({
          active: { postMessage: postMessageMock },
          showNotification: showNotificationMock,
        }),
      },
      configurable: true,
      writable: true,
    });

    expect(PREDICTED_EXPIRATION_PUSH_LEAD_DAYS).toBe(2);

    // Item previsto para vencer em 3 dias -> NÃO deve notificar
    const notYetDue = await checkPantrySpoilage({
      referenceDate,
      items: [
        {
          id: 'item-3d',
          name: 'Iogurte Grego',
          quantity: '2 potes',
          category: 'Laticínios & Ovos',
          storageLocation: 'geladeira',
          addedAt: '2026-11-23', // +7d = 2026-11-30 (3 dias restantes)
        },
      ],
    });
    expect(notYetDue).toHaveLength(0);
    expect(showNotificationMock).not.toHaveBeenCalled();

    // Item previsto para vencer em 2 dias -> DEVE disparar push notification
    const alertSpy = vi.fn();
    window.addEventListener('app:pantryExpiringAlert', alertSpy);

    const dueIn2Days = await checkPantrySpoilage({
      referenceDate,
      items: [
        {
          id: 'item-2d',
          name: 'Peito de Frango',
          quantity: '500g',
          category: 'Proteínas & Carnes',
          storageLocation: 'geladeira',
          addedAt: '2026-11-26', // +3d = 2026-11-29 (2 dias restantes)
        },
      ],
    });

    expect(dueIn2Days).toHaveLength(1);
    expect(dueIn2Days[0].estimatedShelfLifeDays).toBe(3);
    expect(dueIn2Days[0].predictedExpirationDate).toBe('2026-11-29');
    expect(dueIn2Days[0].daysRemaining).toBe(2);
    expect(dueIn2Days[0].isPredictedExpiration).toBe(true);
    expect(showNotificationMock).toHaveBeenCalledTimes(1);
    expect(showNotificationMock.mock.calls[0][0]).toContain('Peito de Frango');
    expect(showNotificationMock.mock.calls[0][0]).toContain('2 dias');
    expect(postMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'SCHEDULE_PANTRY_NOTIFICATIONS' })
    );
    expect(alertSpy).toHaveBeenCalledTimes(1);

    window.removeEventListener('app:pantryExpiringAlert', alertSpy);
  });

  it('hook usePantrySpoilageChecker avalia localStorage com base na data de entrada e atualiza via evento pantry:updated', async () => {
    const showNotificationMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis, 'Notification', {
      value: Object.assign(vi.fn(), { permission: 'granted' }),
      configurable: true,
      writable: true,
    });
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        ready: Promise.resolve({
          active: { postMessage: vi.fn() },
          showNotification: showNotificationMock,
        }),
      },
      configurable: true,
      writable: true,
    });

    // Coloca um item adicionado ontem com vida útil estimada de 3 dias (vence em 2 dias)
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;

    localStorage.setItem(
      'nutri_pantry_items',
      JSON.stringify([
        {
          id: 'chicken-yesterday',
          name: 'Peito de Frango Fresco',
          quantity: '400g',
          category: 'Proteínas & Carnes',
          storageLocation: 'geladeira',
          addedAt: yesterdayStr,
        },
      ])
    );

    const { result } = renderHook(() => usePantrySpoilageChecker(null));

    await waitFor(() => {
      expect(result.current.expiringItems).toHaveLength(1);
    });

    expect(result.current.expiringItems[0].daysRemaining).toBe(2);
    expect(result.current.expiringItems[0].isPredictedExpiration).toBe(true);
    expect(showNotificationMock).toHaveBeenCalledTimes(1);

    // Nova verificação sem alteração de data prevista não deve duplicar push
    await act(async () => {
      window.dispatchEvent(new CustomEvent('pantry:updated'));
    });

    await waitFor(() => {
      expect(result.current.lastCheckedAt).not.toBeNull();
    });
    expect(showNotificationMock).toHaveBeenCalledTimes(1);
  });
});
