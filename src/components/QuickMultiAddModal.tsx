import React, { useState, useId } from 'react';
import { 
  PackagePlus, Plus, Trash2, X, Sparkles, Calendar, Check, 
  Layers, ClipboardPaste, ArrowRight, RefreshCw, AlertCircle,
  HelpCircle, Utensils
} from 'lucide-react';
import { PantryItem } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, resolveAutoLocale } from '../lib/speech';
import { useTranslation } from '../contexts/LanguageContext';

export interface QuickAddRowItem {
  id: string;
  name: string;
  quantity: string;
  category: string;
  storageLocation: 'despensa' | 'geladeira' | 'freezer';
  expirationDate: string; // YYYY-MM-DD
}

interface QuickMultiAddModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddBatch: (items: Array<Omit<PantryItem, 'id' | 'daysRemaining' | 'status' | 'addedAt'>>) => Promise<void> | void;
}

const CATEGORIES = [
  'Proteínas & Carnes',
  'Laticínios & Ovos',
  'Vegetais & Frutas',
  'Grãos & Massas',
  'Temperos & Molhos',
  'Bebidas',
  'Outros'
];

const CATEGORY_DEFAULT_DAYS: Record<string, number> = {
  'Proteínas & Carnes': 3,
  'Laticínios & Ovos': 7,
  'Vegetais & Frutas': 5,
  'Grãos & Massas': 180,
  'Temperos & Molhos': 90,
  'Bebidas': 30,
  'Outros': 15
};

const CATEGORY_DEFAULT_LOCATION: Record<string, 'despensa' | 'geladeira' | 'freezer'> = {
  'Proteínas & Carnes': 'geladeira',
  'Laticínios & Ovos': 'geladeira',
  'Vegetais & Frutas': 'geladeira',
  'Grãos & Massas': 'despensa',
  'Temperos & Molhos': 'despensa',
  'Bebidas': 'geladeira',
  'Outros': 'despensa'
};

const FAST_PRESET_ITEMS = [
  { name: 'Ovos Caipiras', qty: '12 un', cat: 'Laticínios & Ovos', loc: 'geladeira' as const, days: 14 },
  { name: 'Peito de Frango', qty: '500g', cat: 'Proteínas & Carnes', loc: 'geladeira' as const, days: 3 },
  { name: 'Leite Integral', qty: '1L', cat: 'Laticínios & Ovos', loc: 'geladeira' as const, days: 7 },
  { name: 'Tomate Italiano', qty: '5 un', cat: 'Vegetais & Frutas', loc: 'geladeira' as const, days: 5 },
  { name: 'Banana Prata', qty: '6 un', cat: 'Vegetais & Frutas', loc: 'despensa' as const, days: 5 },
  { name: 'Arroz Integral', qty: '1kg', cat: 'Grãos & Massas', loc: 'despensa' as const, days: 180 },
  { name: 'Feijão Carioca', qty: '1kg', cat: 'Grãos & Massas', loc: 'despensa' as const, days: 180 },
  { name: 'Azeite Extravirgem', qty: '500ml', cat: 'Temperos & Molhos', loc: 'despensa' as const, days: 180 },
  { name: 'Iogurte Natural', qty: '2 potes', cat: 'Laticínios & Ovos', loc: 'geladeira' as const, days: 7 },
  { name: 'Cenoura Fresca', qty: '3 un', cat: 'Vegetais & Frutas', loc: 'geladeira' as const, days: 10 },
  { name: 'Aveia em Flocos', qty: '1 pct', cat: 'Grãos & Massas', loc: 'despensa' as const, days: 90 },
  { name: 'Queijo Mussarela', qty: '300g', cat: 'Laticínios & Ovos', loc: 'geladeira' as const, days: 12 },
];

function computeDefaultExpiration(daysFromNow: number = 7): string {
  const target = new Date();
  target.setDate(target.getDate() + daysFromNow);
  return target.toISOString().split('T')[0];
}

function inferCategoryAndLocation(name: string): { category: string; location: 'despensa' | 'geladeira' | 'freezer'; days: number } {
  const lower = name.toLowerCase();
  if (/(frango|carne|bife|peixe|salmão|salmao|moída|patinho|tilápia|camarão|suíno|porco)/.test(lower)) {
    return { category: 'Proteínas & Carnes', location: 'geladeira', days: 3 };
  }
  if (/(leite|iogurte|queijo|requeijão|requeijao|manteiga|ovo|ovos|ricota|cottage)/.test(lower)) {
    return { category: 'Laticínios & Ovos', location: 'geladeira', days: 7 };
  }
  if (/(tomate|alface|cebola|cenoura|banana|maçã|maca|manga|laranja|limão|limao|batata|brócolis|brocolis|espinafre|couve|fruta|vegetal|legume)/.test(lower)) {
    const isDespensa = /(banana|batata|cebola|alho)/.test(lower);
    return { category: 'Vegetais & Frutas', location: isDespensa ? 'despensa' : 'geladeira', days: 5 };
  }
  if (/(arroz|feijão|feijao|macarrão|macarrao|aveia|quinoa|farinha|massa|pão|pao|torrada)/.test(lower)) {
    return { category: 'Grãos & Massas', location: 'despensa', days: 180 };
  }
  if (/(azeite|óleo|oleo|sal|pimenta|orégano|molho|vinagre|shoyu|tempero)/.test(lower)) {
    return { category: 'Temperos & Molhos', location: 'despensa', days: 90 };
  }
  if (/(suco|água|agua|refrigerante|chá|cha|café|cafe|cerveja|vinho|bebida)/.test(lower)) {
    return { category: 'Bebidas', location: 'geladeira', days: 30 };
  }
  return { category: 'Outros', location: 'despensa', days: 15 };
}

export const QuickMultiAddModal: React.FC<QuickMultiAddModalProps> = ({
  isOpen,
  onClose,
  onAddBatch
}) => {
  const { t } = useTranslation();
  const idPrefix = useId();

  const [rows, setRows] = useState<QuickAddRowItem[]>(() => [
    {
      id: `row-1`,
      name: '',
      quantity: '1 unidade',
      category: 'Vegetais & Frutas',
      storageLocation: 'geladeira',
      expirationDate: computeDefaultExpiration(5),
    },
    {
      id: `row-2`,
      name: '',
      quantity: '1 unidade',
      category: 'Proteínas & Carnes',
      storageLocation: 'geladeira',
      expirationDate: computeDefaultExpiration(3),
    },
    {
      id: `row-3`,
      name: '',
      quantity: '1 unidade',
      category: 'Laticínios & Ovos',
      storageLocation: 'geladeira',
      expirationDate: computeDefaultExpiration(7),
    }
  ]);

  const [inputMode, setInputMode] = useState<'rows' | 'paste'>('rows');
  const [pasteText, setPasteText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleAddEmptyRow = () => {
    playSfx('tap');
    vibrate(10);
    const newId = `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setRows(prev => [
      ...prev,
      {
        id: newId,
        name: '',
        quantity: '1 unidade',
        category: 'Vegetais & Frutas',
        storageLocation: 'geladeira',
        expirationDate: computeDefaultExpiration(5),
      }
    ]);
  };

  const handleRemoveRow = (id: string) => {
    playSfx('pop');
    vibrate(12);
    setRows(prev => {
      if (prev.length <= 1) {
        return [{
          id: `row-${Date.now()}`,
          name: '',
          quantity: '1 unidade',
          category: 'Vegetais & Frutas',
          storageLocation: 'geladeira',
          expirationDate: computeDefaultExpiration(5),
        }];
      }
      return prev.filter(r => r.id !== id);
    });
  };

  const handleUpdateRow = (id: string, field: keyof QuickAddRowItem, value: any) => {
    setRows(prev => prev.map(row => {
      if (row.id !== id) return row;

      const updated = { ...row, [field]: value };

      // If user typed a recognized name, auto-suggest category & location if category is still default
      if (field === 'name' && value.trim().length >= 3) {
        const inferred = inferCategoryAndLocation(value);
        if (row.category === 'Vegetais & Frutas' || row.category === 'Outros') {
          updated.category = inferred.category;
          updated.storageLocation = inferred.location;
          updated.expirationDate = computeDefaultExpiration(inferred.days);
        }
      }

      // If user changed category, auto-update location and default expiration
      if (field === 'category') {
        const cat = value as string;
        updated.storageLocation = CATEGORY_DEFAULT_LOCATION[cat] || 'despensa';
        const days = CATEGORY_DEFAULT_DAYS[cat] || 7;
        updated.expirationDate = computeDefaultExpiration(days);
      }

      return updated;
    }));
  };

  const handleAddPresetChip = (preset: typeof FAST_PRESET_ITEMS[0]) => {
    playSfx('success');
    vibrate(15);
    const newId = `row-preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    
    // If first row is empty, fill it instead of appending
    if (rows.length === 1 && !rows[0].name.trim()) {
      setRows([{
        id: rows[0].id,
        name: preset.name,
        quantity: preset.qty,
        category: preset.cat,
        storageLocation: preset.loc,
        expirationDate: computeDefaultExpiration(preset.days),
      }]);
      return;
    }

    setRows(prev => [
      ...prev,
      {
        id: newId,
        name: preset.name,
        quantity: preset.qty,
        category: preset.cat,
        storageLocation: preset.loc,
        expirationDate: computeDefaultExpiration(preset.days),
      }
    ]);
  };

  const handleSetQuickDays = (rowId: string, days: number) => {
    playSfx('tap');
    vibrate(8);
    handleUpdateRow(rowId, 'expirationDate', computeDefaultExpiration(days));
  };

  const handleParsePasteText = () => {
    if (!pasteText.trim()) return;
    playSfx('crystal');
    vibrate([20, 40]);

    // Split by newlines, semicolons or commas
    const rawLines = pasteText
      .split(/[\n,;]+/)
      .map(line => line.trim())
      .filter(line => line.length > 0);

    if (rawLines.length === 0) return;

    const parsedRows: QuickAddRowItem[] = rawLines.map((line, idx) => {
      // Regex check if line starts with quantity, e.g. "500g Peito de frango" or "2 caixas de leite"
      const qtyMatch = /^(\d+[\s]*(?:kg|g|ml|l|unidades?|un|pct|pacotes?|caixas?|dúzias?|duzias?|latas?|potes?))\s*(?:de\s+)?(.+)$/i.exec(line);
      let qty = '1 unidade';
      let name = line;

      if (qtyMatch) {
        qty = qtyMatch[1].trim();
        name = qtyMatch[2].trim();
      } else {
        // Check trailing quantity, e.g. "Peito de frango 500g"
        const trailingQty = /^(.+?)\s+(\d+[\s]*(?:kg|g|ml|l|unidades?|un|pct|pacotes?|caixas?|latas?|potes?))$/i.exec(line);
        if (trailingQty) {
          name = trailingQty[1].trim();
          qty = trailingQty[2].trim();
        }
      }

      const inferred = inferCategoryAndLocation(name);
      return {
        id: `paste-row-${Date.now()}-${idx}`,
        name: name,
        quantity: qty,
        category: inferred.category,
        storageLocation: inferred.location,
        expirationDate: computeDefaultExpiration(inferred.days),
      };
    });

    setRows(parsedRows);
    setInputMode('rows');
    setPasteText('');
  };

  const validRows = rows.filter(r => r.name.trim().length > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (validRows.length === 0) {
      setErrorMessage('Por favor, informe o nome de pelo menos um ingrediente.');
      playSfx('error');
      vibrate(30);
      return;
    }

    setIsSubmitting(true);
    playSfx('success');
    vibrate([30, 60]);

    try {
      const itemsToAdd = validRows.map(r => ({
        name: r.name.trim(),
        quantity: r.quantity.trim() || '1 unidade',
        category: r.category || 'Outros',
        storageLocation: r.storageLocation || 'geladeira',
        expirationDate: r.expirationDate || computeDefaultExpiration(7),
      }));

      await onAddBatch(itemsToAdd);

      speak(
        `${itemsToAdd.length} ${itemsToAdd.length === 1 ? 'ingrediente adicionado' : 'ingredientes adicionados'} à sua despensa com sucesso!`,
        { voice: 'Aoede', lang: resolveAutoLocale() }
      );

      onClose();
    } catch (err: any) {
      console.error('Erro ao adicionar múltiplos ingredientes:', err);
      setErrorMessage(err?.message || 'Erro ao salvar ingredientes. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div 
      id="quick-multi-add-modal-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div 
        id="quick-multi-add-modal"
        className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${idPrefix}-title`}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-4 bg-zinc-50/70 dark:bg-zinc-900/80">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
              <PackagePlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 id={`${idPrefix}-title`} className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-100 truncate">
                  Adição Rápida de Ingredientes
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 shrink-0">
                  {validRows.length} {validRows.length === 1 ? 'item' : 'itens'}
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                Cadastre múltiplos itens na despensa e geladeira de forma acelerada
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* View Mode Toggle */}
            <div className="inline-flex rounded-xl bg-zinc-200/60 dark:bg-zinc-800 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setInputMode('rows')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  inputMode === 'rows'
                    ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900'
                }`}
              >
                Linhas
              </button>
              <button
                type="button"
                onClick={() => setInputMode('paste')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                  inputMode === 'paste'
                    ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Colar Texto</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
              aria-label="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {errorMessage && (
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Quick Preset Chips */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Adição Expressa com 1 Toque:</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {FAST_PRESET_ITEMS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => handleAddPresetChip(preset)}
                  className="px-2.5 py-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-700 dark:hover:text-emerald-300 border border-zinc-200/80 dark:border-zinc-700/60 text-xs font-medium text-zinc-700 dark:text-zinc-300 transition-all active:scale-95 cursor-pointer flex items-center gap-1"
                >
                  <Plus className="w-3 h-3 text-emerald-500" />
                  <span>{preset.name}</span>
                  <span className="text-[10px] text-zinc-400">({preset.qty})</span>
                </button>
              ))}
            </div>
          </div>

          {/* Tab 1: Interactive Rows Mode */}
          {inputMode === 'rows' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-zinc-600 dark:text-zinc-300">
                <span>Lista de Alimentos ({rows.length} {rows.length === 1 ? 'linha' : 'linhas'}):</span>
                <span className="text-[11px] font-normal text-zinc-400">
                  Preencha o nome para habilitar a inclusão
                </span>
              </div>

              <div className="space-y-2.5">
                {rows.map((row, idx) => (
                  <div
                    key={row.id}
                    className={`p-3 sm:p-3.5 rounded-2xl border transition-all ${
                      row.name.trim()
                        ? 'bg-white dark:bg-zinc-800/80 border-emerald-300 dark:border-emerald-800/70 shadow-xs'
                        : 'bg-zinc-50/70 dark:bg-zinc-800/30 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      {/* Row Number Badge & Name */}
                      <div className="sm:col-span-5 flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {idx + 1}
                        </span>
                        <div className="flex-1">
                          <input
                            type="text"
                            placeholder="Nome do alimento (ex: Peito de Frango)"
                            value={row.name}
                            onChange={(e) => handleUpdateRow(row.id, 'name', e.target.value)}
                            className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>

                      {/* Quantity */}
                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          placeholder="Qtd (ex: 500g)"
                          value={row.quantity}
                          onChange={(e) => handleUpdateRow(row.id, 'quantity', e.target.value)}
                          className="w-full px-2.5 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-center font-medium"
                        />
                      </div>

                      {/* Category */}
                      <div className="sm:col-span-2">
                        <select
                          value={row.category}
                          onChange={(e) => handleUpdateRow(row.id, 'category', e.target.value)}
                          className="w-full px-2 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                        >
                          {CATEGORIES.map(c => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </div>

                      {/* Storage Location Segmented */}
                      <div className="sm:col-span-2">
                        <select
                          value={row.storageLocation}
                          onChange={(e) => handleUpdateRow(row.id, 'storageLocation', e.target.value as any)}
                          className="w-full px-2 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                        >
                          <option value="geladeira">Geladeira</option>
                          <option value="despensa">Despensa</option>
                          <option value="freezer">Freezer</option>
                        </select>
                      </div>

                      {/* Remove Button */}
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.id)}
                          className="p-2 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition cursor-pointer"
                          title="Remover linha"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Expiration Controls Row */}
                    <div className="mt-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
                        <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                        <span className="text-[11px] font-semibold">Validade:</span>
                        <input
                          type="date"
                          value={row.expirationDate}
                          onChange={(e) => handleUpdateRow(row.id, 'expirationDate', e.target.value)}
                          className="px-2 py-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-xs font-semibold text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>

                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="text-[10px] text-zinc-400 uppercase tracking-wider font-bold mr-0.5">
                          Atalhos:
                        </span>
                        {[
                          { label: '+3d', days: 3 },
                          { label: '+7d', days: 7 },
                          { label: '+15d', days: 15 },
                          { label: '+30d', days: 30 },
                          { label: '+180d', days: 180 },
                        ].map((btn) => (
                          <button
                            key={btn.label}
                            type="button"
                            onClick={() => handleSetQuickDays(row.id, btn.days)}
                            className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-700/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-zinc-600 dark:text-zinc-300 hover:text-emerald-700 dark:hover:text-emerald-300 text-[10px] font-bold transition cursor-pointer"
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Add More Rows Button */}
              <button
                type="button"
                id="btn-add-more-row"
                onClick={handleAddEmptyRow}
                className="w-full py-2.5 rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-emerald-500 dark:hover:border-emerald-600 text-zinc-600 dark:text-zinc-300 hover:text-emerald-700 dark:hover:text-emerald-400 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer bg-zinc-50/40 dark:bg-zinc-800/20"
              >
                <Plus className="w-4 h-4" />
                <span>Adicionar Mais uma Linha de Ingrediente</span>
              </button>
            </div>
          )}

          {/* Tab 2: Paste List / Text Mode */}
          {inputMode === 'paste' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-200 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <ClipboardPaste className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Importação de Lista por Texto</span>
                </p>
                <p className="text-[11px] leading-relaxed">
                  Cole uma lista de compras, ingredientes de um recibo ou digite um por linha. O sistema detectará automaticamente as quantidades e categorias.
                </p>
              </div>

              <textarea
                rows={7}
                placeholder={`Exemplo de colagem:\n1kg Peito de Frango\n12 Ovos Caipiras\n1L Leite Desnatado\n5 Tomates Italianos\n1kg Arroz Integral\n2 potes Iogurte Natural`}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                className="w-full p-3.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-2xl text-xs font-mono text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />

              <div className="flex items-center justify-between">
                <span className="text-[11px] text-zinc-400">
                  {pasteText.trim().split(/[\n,;]+/).filter(Boolean).length} itens detectados no texto
                </span>
                <button
                  type="button"
                  onClick={handleParsePasteText}
                  disabled={!pasteText.trim()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  <span>Converter para Linhas</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-zinc-100 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-3 bg-zinc-50/80 dark:bg-zinc-900/80">
          <div className="text-xs text-zinc-500 dark:text-zinc-400 text-center sm:text-left">
            <strong>{validRows.length}</strong> {validRows.length === 1 ? 'alimento pronto' : 'alimentos prontos'} para salvar na despensa.
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold transition cursor-pointer"
            >
              Cancelar
            </button>

            <button
              type="button"
              id="btn-confirm-quick-multi-add"
              onClick={handleSubmit}
              disabled={isSubmitting || validRows.length === 0}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold transition flex items-center gap-2 shadow-md shadow-emerald-900/20 disabled:opacity-50 cursor-pointer active:scale-95"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Salvando Itens...</span>
                </>
              ) : (
                <>
                  <PackagePlus className="w-4 h-4" />
                  <span>Cadastrar {validRows.length} {validRows.length === 1 ? 'Ingrediente' : 'Ingredientes'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
