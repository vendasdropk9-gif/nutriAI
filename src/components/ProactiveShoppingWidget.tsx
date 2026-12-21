import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  ShoppingCart, Sparkles, CheckCircle2, Clock, AlertTriangle, 
  ArrowRight, RefreshCw, Check, Plus, HelpCircle, Layers,
  ExternalLink, TrendingUp, DollarSign
} from 'lucide-react';
import { PantryItem, UserProfile } from '../types';
import { 
  analyzeProactiveReplacements, 
  syncProactiveItemsToShoppingList, 
  ProactiveReplacementItem 
} from '../lib/proactiveShoppingList';
import { getShoppingListCustomItems, ShoppingCustomItem } from '../lib/expirationShoppingBridge';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, resolveAutoLocale } from '../lib/speech';
import { useTranslation } from '../contexts/LanguageContext';

interface ProactiveShoppingWidgetProps {
  pantryItems: PantryItem[];
  profile?: UserProfile | null;
  onNavigateToShopping?: () => void;
  leadDaysThreshold?: number;
}

export const ProactiveShoppingWidget: React.FC<ProactiveShoppingWidgetProps> = ({
  pantryItems,
  profile,
  onNavigateToShopping,
  leadDaysThreshold = 4,
}) => {
  const { t } = useTranslation();
  const [existingShoppingItems, setExistingShoppingItems] = useState<ShoppingCustomItem[]>(() =>
    getShoppingListCustomItems()
  );
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [isSyncing, setIsSyncing] = useState(false);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Re-sync with shopping list storage changes
  useEffect(() => {
    const handleShoppingUpdated = () => {
      setExistingShoppingItems(getShoppingListCustomItems());
    };
    window.addEventListener('nutri:shopping-list-updated', handleShoppingUpdated);
    window.addEventListener('storage', handleShoppingUpdated);
    return () => {
      window.removeEventListener('nutri:shopping-list-updated', handleShoppingUpdated);
      window.removeEventListener('storage', handleShoppingUpdated);
    };
  }, []);

  const analysis = useMemo(() => {
    return analyzeProactiveReplacements(pantryItems, {
      leadDaysThreshold,
      existingShoppingItems,
    });
  }, [pantryItems, leadDaysThreshold, existingShoppingItems]);

  // Initialize selected items (select items not yet in shopping list)
  useEffect(() => {
    const autoSelected = new Set(
      analysis.items.filter((i) => !i.isInShoppingList).map((i) => i.id)
    );
    setSelectedItemIds(autoSelected);
  }, [analysis.items]);

  const toggleSelectItem = (id: string) => {
    playSfx('tap');
    vibrate(10);
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    playSfx('tap');
    vibrate(10);
    const unadded = analysis.items.filter((i) => !i.isInShoppingList);
    if (selectedItemIds.size === unadded.length) {
      setSelectedItemIds(new Set());
    } else {
      setSelectedItemIds(new Set(unadded.map((i) => i.id)));
    }
  };

  const handleSyncSelected = async (targetItems?: ProactiveReplacementItem[]) => {
    const itemsToSync =
      targetItems || analysis.items.filter((i) => selectedItemIds.has(i.id));

    if (itemsToSync.length === 0) return;

    setIsSyncing(true);
    playSfx('success');
    vibrate([20, 50]);

    try {
      const result = await syncProactiveItemsToShoppingList(itemsToSync, {
        userId: profile?.id,
        emitNotification: true,
      });

      setExistingShoppingItems(getShoppingListCustomItems());

      const msg = `${result.addedCount} ${
        result.addedCount === 1 ? 'item adicionado' : 'itens adicionados'
      } à Lista de Compras com sucesso!`;
      setSuccessNotice(msg);
      setTimeout(() => setSuccessNotice(null), 4000);

      speak(
        `${result.addedCount} ${
          result.addedCount === 1 ? 'item de reposição adicionado' : 'itens de reposição adicionados'
        } à sua lista de compras com base no consumo histórico.`,
        { voice: 'Aoede', lang: resolveAutoLocale() }
      );
    } catch (err) {
      console.error('Erro ao sincronizar lista de compras proativa:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  const selectedCount = selectedItemIds.size;
  const selectedCost = analysis.items
    .filter((i) => selectedItemIds.has(i.id))
    .reduce((acc, i) => acc + (i.estimatedCost || 0), 0);

  return (
    <div
      id="proactive-shopping-list-widget"
      data-testid="proactive-shopping-list-widget"
      className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 sm:p-6 shadow-sm space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-100 dark:border-zinc-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-amber-500 to-emerald-500 text-white shadow-md shadow-amber-500/20 shrink-0">
            <ShoppingCart className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100">
                Lista de Compras Proativa
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300">
                Reposição Inteligente
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Itens da despensa prestes a vencer com sugestão de quantidades calculadas pelo histórico de consumo
            </p>
          </div>
        </div>

        {/* Top Actions: Go to shopping list */}
        <div className="flex items-center gap-2">
          {onNavigateToShopping && (
            <button
              type="button"
              id="btn-navigate-to-shopping-screen"
              data-testid="btn-navigate-to-shopping-screen"
              onClick={() => {
                playSfx('tap');
                onNavigateToShopping();
              }}
              className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:border-emerald-500 dark:hover:border-emerald-500 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:text-emerald-600 dark:hover:text-emerald-400 transition flex items-center gap-1.5 cursor-pointer bg-zinc-50/50 dark:bg-zinc-800/40"
              title="Abrir tela completa de Lista de Compras"
            >
              <span>Ver na Tela de Compras</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Success Notification */}
      {successNotice && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Overview Metrics Banner */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/80 dark:border-zinc-700/60">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
            Prestes a Vencer
          </span>
          <span className="text-lg font-black text-zinc-900 dark:text-zinc-100 tabular-nums">
            {analysis.totalNearingExpiry} {analysis.totalNearingExpiry === 1 ? 'item' : 'itens'}
          </span>
        </div>

        <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/80 dark:border-zinc-700/60">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500 block">
            Críticos (≤ 1 dia)
          </span>
          <span className="text-lg font-black text-rose-600 dark:text-rose-400 tabular-nums">
            {analysis.criticalCount}
          </span>
        </div>

        <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/80 dark:border-zinc-700/60">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500 block">
            Urgência Alta (≤ 3 dias)
          </span>
          <span className="text-lg font-black text-amber-600 dark:text-amber-400 tabular-nums">
            {analysis.highCount}
          </span>
        </div>

        <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200/80 dark:border-zinc-700/60">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-500 block">
            Custo Estimado
          </span>
          <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
            ~R$ {analysis.totalSuggestedCost.toFixed(2).replace('.', ',')}
          </span>
        </div>
      </div>

      {/* Content: List of Items or Empty State */}
      {analysis.items.length === 0 ? (
        <div className="py-10 text-center space-y-2 rounded-2xl bg-zinc-50/50 dark:bg-zinc-800/20 border border-dashed border-zinc-200 dark:border-zinc-800 p-6">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
          <h4 className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
            Nenhum item precisando de reposição no momento!
          </h4>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
            Todos os alimentos da sua despensa estão com validade segura. Quando algum item atingir menos de {leadDaysThreshold} dias de vencimento, a sugestão de quantidade aparecerá automaticamente aqui.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Header controls: Select all and summary */}
          <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300 pt-1">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer flex items-center gap-1.5"
            >
              <span>{selectedItemIds.size === analysis.items.filter((i) => !i.isInShoppingList).length ? 'Desmarcar Todos' : 'Selecionar Pendentes'}</span>
            </button>

            <span className="text-[11px] text-zinc-400">
              {selectedCount} de {analysis.items.length} selecionados (~R$ {selectedCost.toFixed(2).replace('.', ',')})
            </span>
          </div>

          {/* Cards List */}
          <div className="space-y-2.5">
            {analysis.items.map((item) => {
              const isChecked = selectedItemIds.has(item.id);

              return (
                <div
                  key={item.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    item.isInShoppingList
                      ? 'bg-zinc-50/60 dark:bg-zinc-800/30 border-zinc-200 dark:border-zinc-800 opacity-80'
                      : isChecked
                      ? 'bg-white dark:bg-zinc-800/80 border-emerald-400 dark:border-emerald-700/80 shadow-xs ring-1 ring-emerald-500/10'
                      : 'bg-zinc-50/50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {/* Selection checkbox */}
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={item.isInShoppingList}
                        onChange={() => toggleSelectItem(item.id)}
                        className="mt-1 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-zinc-300 dark:border-zinc-700 cursor-pointer disabled:opacity-40"
                      />

                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                            {item.name}
                          </h4>

                          {/* Expiration urgency badge */}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                              item.urgency === 'critica'
                                ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                                : item.urgency === 'alta'
                                ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'
                                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                            }`}
                          >
                            {item.daysRemaining <= 0
                              ? 'Vence hoje'
                              : `Vence em ${item.daysRemaining}d`}
                          </span>

                          <span className="text-[11px] text-zinc-400">
                            · {item.category} ({item.storageLocation})
                          </span>
                        </div>

                        {/* Stock & Suggested replacement quantity */}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="text-zinc-500 dark:text-zinc-400">
                            Estoque atual: <strong>{item.currentStockQuantity}</strong>
                          </span>

                          <span className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/40 dark:to-teal-950/30 border border-emerald-200 dark:border-emerald-800/60 font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 shadow-2xs">
                            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                            <span>Reposição Sugerida: {item.suggestedReplacementQuantity}</span>
                          </span>

                          <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                            ~R$ {item.estimatedCost.toFixed(2).replace('.', ',')}
                          </span>
                        </div>

                        {/* Historical consumption rationale note */}
                        <p className="text-[11px] text-zinc-600 dark:text-zinc-400 bg-zinc-100/70 dark:bg-zinc-900/60 p-2.5 rounded-xl border border-zinc-200/50 dark:border-zinc-800/50 leading-relaxed mt-1">
                          <strong className="text-zinc-800 dark:text-zinc-200 font-semibold">Consumo Histórico: </strong>
                          {item.replacementReason}
                        </p>
                      </div>
                    </div>

                    {/* Action button */}
                    <div className="shrink-0 self-end sm:self-center">
                      {item.isInShoppingList ? (
                        <span className="px-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-xs font-semibold flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Já na Lista</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSyncSelected([item])}
                          disabled={isSyncing}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer active:scale-95 shadow-xs"
                          title="Adicionar apenas este alimento à lista"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Adicionar</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Batch Sync Bar */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-zinc-50 to-emerald-50/40 dark:from-zinc-900 dark:to-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/60 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-zinc-600 dark:text-zinc-300 text-center sm:text-left">
              <strong>{selectedCount}</strong> {selectedCount === 1 ? 'item selecionado' : 'itens selecionados'} para compra preventiva (~R$ {selectedCost.toFixed(2).replace('.', ',')})
            </div>

            <button
              type="button"
              id="btn-sync-all-proactive-shopping"
              data-testid="btn-sync-all-proactive-shopping"
              onClick={() => handleSyncSelected()}
              disabled={isSyncing || selectedCount === 0}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold transition flex items-center gap-2 shadow-md shadow-emerald-900/20 disabled:opacity-50 cursor-pointer active:scale-95"
            >
              {isSyncing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Sincronizando...</span>
                </>
              ) : (
                <>
                  <ShoppingCart className="w-4 h-4" />
                  <span>Adicionar {selectedCount} {selectedCount === 1 ? 'Item' : 'Itens'} à Lista de Compras</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
