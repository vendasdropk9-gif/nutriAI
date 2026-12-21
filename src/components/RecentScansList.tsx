import React, { useState } from 'react';
import {
  Barcode,
  Clock,
  Plus,
  Minus,
  Check,
  RefreshCw,
  ArrowRight,
  Camera,
  PackageCheck,
} from 'lucide-react';
import { PantryItem } from '../types';
import { adjustScannedQuantity } from '../lib/recentScans';
import { useTranslation } from '../contexts/LanguageContext';
import { playSfx, vibrate } from '../lib/sensory';
import { resolveAutoLocale } from '../lib/speech';

export interface RecentScanEntry {
  id: string;
  name: string;
  quantity: string;
  category: string;
  storageLocation: 'despensa' | 'geladeira' | 'freezer';
  expirationDate: string;
  scannedAt: string;
  scanType: 'qr_code' | 'barcode' | 'receipt';
  barcode?: string;
}

interface RecentScansListProps {
  scans: RecentScanEntry[];
  pantryItems: PantryItem[];
  onAdjustQuantity: (scanId: string, nextQuantity: string) => void;
  onReAdd: (scan: RecentScanEntry, quantityToUse: string) => Promise<void> | void;
  onSyncPantryQuantity?: (pantryItemId: string, nextQuantity: string, scan: RecentScanEntry) => Promise<void> | void;
  onViewAllHistory?: () => void;
  onOpenScanner?: () => void;
  compact?: boolean;
}

export const RecentScansList: React.FC<RecentScansListProps> = ({
  scans,
  pantryItems,
  onAdjustQuantity,
  onReAdd,
  onSyncPantryQuantity,
  onViewAllHistory,
  onOpenScanner,
  compact = false,
}) => {
  const { t } = useTranslation();
  const [recentReAddedId, setRecentReAddedId] = useState<string | null>(null);
  const [recentSyncedId, setRecentSyncedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const lastFiveScans = scans.slice(0, 5);

  const findMatchingPantryItem = (scan: RecentScanEntry): PantryItem | undefined => {
    const normalizedName = scan.name.trim().toLowerCase();
    return pantryItems.find((p) => {
      if (scan.barcode && p.barcode && scan.barcode === p.barcode) return true;
      return p.name.trim().toLowerCase() === normalizedName;
    });
  };

  const handleStepQuantity = (scan: RecentScanEntry, delta: 1 | -1) => {
    playSfx('tap');
    vibrate(10);
    const nextQty = adjustScannedQuantity(scan.quantity, delta);
    onAdjustQuantity(scan.id, nextQty);
  };

  const handleTriggerReAdd = async (scan: RecentScanEntry) => {
    setBusyId(scan.id);
    playSfx('pop');
    vibrate(15);
    try {
      await onReAdd(scan, scan.quantity);
      setRecentReAddedId(scan.id);
      setTimeout(() => {
        setRecentReAddedId((prev) => (prev === scan.id ? null : prev));
      }, 2200);
    } finally {
      setBusyId(null);
    }
  };

  const handleTriggerSyncPantry = async (
    pantryItem: PantryItem,
    scan: RecentScanEntry
  ) => {
    if (!onSyncPantryQuantity) return;
    setBusyId(scan.id);
    playSfx('success');
    vibrate(15);
    try {
      await onSyncPantryQuantity(pantryItem.id, scan.quantity, scan);
      setRecentSyncedId(scan.id);
      setTimeout(() => {
        setRecentSyncedId((prev) => (prev === scan.id ? null : prev));
      }, 2200);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      id={compact ? 'recent-scans-panel-compact' : 'recent-scans-panel'}
      data-testid="recent-scans-section"
      className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 shadow-xs space-y-3.5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-zinc-100 dark:border-zinc-800">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
            <Barcode className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {t('recent_scans_title', 'Scans Recentes')}
              </h3>
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
                {t('recent_scans_limit_label', 'Últimos 5 itens')}
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t(
                'recent_scans_subtitle',
                'Re-adicione rapidamente ou ajuste as quantidades dos últimos produtos escaneados.'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          {scans.length > 5 && onViewAllHistory && (
            <button
              type="button"
              data-testid="recent-scans-view-all-btn"
              onClick={() => {
                playSfx('tap');
                onViewAllHistory();
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition flex items-center gap-1 cursor-pointer tabular-nums"
            >
              <span>{t('view_full_history', 'Ver histórico completo')}</span>
              <span>({scans.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onOpenScanner && (
            <button
              type="button"
              data-testid="recent-scans-open-camera-btn"
              onClick={() => {
                playSfx('tap');
                onOpenScanner();
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t('scan_item_cta', 'Escanear')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Empty State or Last 5 Items */}
      {lastFiveScans.length === 0 ? (
        <div
          data-testid="recent-scans-empty"
          className="py-6 px-4 rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/30 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left"
        >
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              {t('no_recent_scans_yet', 'Nenhum scan recente registrado ainda.')}
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {t(
                'no_recent_scans_desc',
                'Quando você escanear códigos de barras ou QR codes, os 5 itens mais recentes aparecerão aqui.'
              )}
            </p>
          </div>
          {onOpenScanner && (
            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                onOpenScanner();
              }}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition shrink-0 cursor-pointer"
            >
              <Barcode className="w-3.5 h-3.5" />
              <span>{t('scan_first_item_btn', 'Escanear Código')}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {lastFiveScans.map((scan, index) => {
            const matchingPantry = findMatchingPantryItem(scan);
            const isReAdded = recentReAddedId === scan.id;
            const isSynced = recentSyncedId === scan.id;
            const isBusy = busyId === scan.id;

            return (
              <div
                key={scan.id}
                data-testid={`recent-scan-row-${index}`}
                className="py-3 first:pt-1 last:pb-1 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                {/* Left: Item metadata */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-zinc-400 tabular-nums">
                      #{index + 1}
                    </span>
                    <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {scan.name}
                    </span>
                    {matchingPantry && (
                      <span
                        data-testid={`recent-scan-in-pantry-${index}`}
                        className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1 tabular-nums"
                      >
                        <PackageCheck className="w-3 h-3" />
                        <span>
                          {t('in_pantry_label', 'Na despensa')}: {matchingPantry.quantity}
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    <span>{scan.category}</span>
                    <span>·</span>
                    <span className="capitalize">{scan.storageLocation}</span>
                    <span>·</span>
                    <span>
                      {scan.scanType === 'qr_code'
                        ? t('scan_type_qr', 'QR Code')
                        : scan.scanType === 'receipt'
                        ? t('scan_type_receipt', 'Cupom')
                        : t('scan_type_barcode', 'Código de Barras')}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(scan.scannedAt).toLocaleDateString(resolveAutoLocale(), {
                        day: '2-digit',
                        month: '2-digit',
                      })}{' '}
                      {new Date(scan.scannedAt).toLocaleTimeString(resolveAutoLocale(), {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>

                {/* Right: Quantity Adjuster + Quick Re-add / Pantry Update */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="inline-flex items-center rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 p-0.5">
                    <button
                      type="button"
                      data-testid={`recent-scan-dec-${index}`}
                      onClick={() => handleStepQuantity(scan, -1)}
                      aria-label={t('decrease_quantity', 'Diminuir quantidade')}
                      title={t('decrease_quantity', 'Diminuir quantidade')}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-700 transition cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="text"
                      data-testid={`recent-scan-qty-input-${index}`}
                      aria-label={`${t('quantity_for', 'Quantidade de')} ${scan.name}`}
                      value={scan.quantity}
                      onChange={(e) => onAdjustQuantity(scan.id, e.target.value)}
                      className="w-24 sm:w-28 px-2 py-1 text-center text-xs font-semibold bg-transparent text-zinc-900 dark:text-zinc-100 focus:outline-none tabular-nums"
                    />
                    <button
                      type="button"
                      data-testid={`recent-scan-inc-${index}`}
                      onClick={() => handleStepQuantity(scan, 1)}
                      aria-label={t('increase_quantity', 'Aumentar quantidade')}
                      title={t('increase_quantity', 'Aumentar quantidade')}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-700 transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {matchingPantry && onSyncPantryQuantity && (
                    <button
                      type="button"
                      data-testid={`recent-scan-sync-${index}`}
                      disabled={isBusy}
                      onClick={() => void handleTriggerSyncPantry(matchingPantry, scan)}
                      title={t(
                        'update_existing_pantry_qty_tooltip',
                        'Atualizar quantidade do item já salvo na despensa'
                      )}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1 cursor-pointer disabled:opacity-60 ${
                        isSynced
                          ? 'bg-teal-600 border-teal-600 text-white'
                          : 'bg-white dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {isSynced ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>{t('updated_short', 'Atualizado!')}</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          <span>{t('adjust_in_pantry', 'Ajustar Estoque')}</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid={`recent-scan-readd-${index}`}
                    disabled={isBusy}
                    onClick={() => void handleTriggerReAdd(scan)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs ${
                      isReAdded
                        ? 'bg-emerald-700 text-white'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                    title={t(
                      'quick_readd_tooltip',
                      'Adicionar novamente à despensa com a quantidade selecionada'
                    )}
                  >
                    {isReAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{t('readded_short', 'Adicionado!')}</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('quick_readd_btn', 'Re-adicionar')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default RecentScansList;
