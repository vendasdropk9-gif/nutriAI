import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { adjustScannedQuantity, resolveReAddExpirationDate } from '../lib/recentScans';
import { RecentScansList, RecentScanEntry } from '../components/RecentScansList';
import { PantryItem } from '../types';

vi.mock('../lib/sensory', () => ({
  playSfx: vi.fn(),
  vibrate: vi.fn(),
}));

const makeScan = (index: number, overrides: Partial<RecentScanEntry> = {}): RecentScanEntry => ({
  id: `scan-${index}`,
  name: `Produto ${index}`,
  quantity: '1 unidade',
  category: 'Vegetais & Frutas',
  storageLocation: 'geladeira',
  expirationDate: '2026-12-20',
  scannedAt: new Date(Date.now() - index * 60000).toISOString(),
  scanType: 'barcode',
  barcode: `78900000000${index}`,
  ...overrides,
});

describe('recentScans helpers & RecentScansList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('ajusta quantidades preservando unidades e pluralização', () => {
    expect(adjustScannedQuantity('1 unidade', 1)).toBe('2 unidades');
    expect(adjustScannedQuantity('2 unidades', -1)).toBe('1 unidade');
    expect(adjustScannedQuantity('1 unidade', -1)).toBe('1 unidade');
    expect(adjustScannedQuantity('500g', 1)).toBe('600g');
    expect(adjustScannedQuantity('500g', -1)).toBe('400g');
    expect(adjustScannedQuantity('250ml', 1)).toBe('350ml');
    expect(adjustScannedQuantity('1 kg', 1)).toBe('2 kg');
    expect(adjustScannedQuantity('1L', 1)).toBe('2L');
    expect(adjustScannedQuantity('2 potes', -1)).toBe('1 pote');
    expect(adjustScannedQuantity('', 1)).toBe('2 unidades');
  });

  it('mantém datas futuras e renova datas expiradas em resolveReAddExpirationDate', () => {
    const presets = { 'Laticínios & Ovos': 7 };
    const futureDate = new Date(Date.now() + 5 * 86400000).toISOString().split('T')[0];
    expect(resolveReAddExpirationDate(futureDate, 'Laticínios & Ovos', presets)).toBe(futureDate);

    const pastDate = '2020-01-01';
    const refreshed = resolveReAddExpirationDate(pastDate, 'Laticínios & Ovos', presets);
    expect(new Date(refreshed).getTime()).toBeGreaterThan(Date.now());
  });

  it('exibe no máximo os últimos 5 scans e botão Ver histórico completo quando houver mais', () => {
    const sevenScans = Array.from({ length: 7 }, (_, idx) => makeScan(idx + 1));
    const onViewAll = vi.fn();

    render(
      <RecentScansList
        scans={sevenScans}
        pantryItems={[]}
        onAdjustQuantity={vi.fn()}
        onReAdd={vi.fn()}
        onViewAllHistory={onViewAll}
      />
    );

    expect(screen.getByText('Produto 1')).toBeTruthy();
    expect(screen.getByText('Produto 5')).toBeTruthy();
    expect(screen.queryByText('Produto 6')).toBeNull();
    expect(screen.queryByText('Produto 7')).toBeNull();

    const viewAllBtn = screen.getByTestId('recent-scans-view-all-btn');
    expect(viewAllBtn.textContent).toContain('(7)');
    fireEvent.click(viewAllBtn);
    expect(onViewAll).toHaveBeenCalledTimes(1);
  });

  it('permite ajustar quantidade (+/-/input), re-adicionar e sincronizar estoque com item existente na despensa', async () => {
    const initialScan = makeScan(1, {
      name: 'Iogurte Grego',
      quantity: '2 potes',
      barcode: '7891000100103',
    });

    const matchingPantryItem: PantryItem = {
      id: 'pantry-1',
      name: 'Iogurte Grego',
      quantity: '2 potes',
      category: 'Laticínios & Ovos',
      storageLocation: 'geladeira',
      expirationDate: '2026-12-20',
      daysRemaining: 10,
      status: 'fresco',
      barcode: '7891000100103',
      addedAt: '2026-11-30T10:00:00.000Z',
    };

    const onReAdd = vi.fn().mockResolvedValue(undefined);
    const onSync = vi.fn().mockResolvedValue(undefined);

    const StatefulWrapper: React.FC = () => {
      const [scans, setScans] = React.useState<RecentScanEntry[]>([initialScan]);
      return (
        <RecentScansList
          scans={scans}
          pantryItems={[matchingPantryItem]}
          onAdjustQuantity={(scanId, nextQty) =>
            setScans((prev) => prev.map((s) => (s.id === scanId ? { ...s, quantity: nextQty } : s)))
          }
          onReAdd={onReAdd}
          onSyncPantryQuantity={onSync}
        />
      );
    };

    render(<StatefulWrapper />);

    expect(screen.getByTestId('recent-scan-in-pantry-0').textContent).toContain('2 potes');

    // Increment quantity via +
    fireEvent.click(screen.getByTestId('recent-scan-inc-0'));
    const input = screen.getByTestId('recent-scan-qty-input-0') as HTMLInputElement;
    expect(input.value).toBe('3 potes');

    // Decrement quantity via -
    fireEvent.click(screen.getByTestId('recent-scan-dec-0'));
    expect(input.value).toBe('2 potes');

    // Direct input edit
    fireEvent.change(input, { target: { value: '4 potes' } });
    expect(input.value).toBe('4 potes');

    // Trigger Re-add with adjusted quantity
    fireEvent.click(screen.getByTestId('recent-scan-readd-0'));
    await waitFor(() => {
      expect(onReAdd).toHaveBeenCalledWith(expect.objectContaining({ id: 'scan-1' }), '4 potes');
    });

    // Trigger Sync Stock with matching pantry item
    fireEvent.click(screen.getByTestId('recent-scan-sync-0'));
    await waitFor(() => {
      expect(onSync).toHaveBeenCalledWith('pantry-1', '4 potes', expect.objectContaining({ id: 'scan-1' }));
    });
  });

  it('exibe estado vazio com CTA para escanear quando não houver histórico', () => {
    const onOpenScanner = vi.fn();
    render(
      <RecentScansList
        scans={[]}
        pantryItems={[]}
        onAdjustQuantity={vi.fn()}
        onReAdd={vi.fn()}
        onOpenScanner={onOpenScanner}
      />
    );

    expect(screen.getByTestId('recent-scans-empty')).toBeTruthy();
    fireEvent.click(screen.getByText('Escanear Código'));
    expect(onOpenScanner).toHaveBeenCalledTimes(1);
  });
});
