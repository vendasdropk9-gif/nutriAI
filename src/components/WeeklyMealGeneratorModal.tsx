import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  CalendarDays,
  Sparkles,
  Check,
  Plus,
  Loader2,
  ShieldCheck,
  Leaf,
  ShoppingCart,
  Flame,
  Clock,
  Utensils,
  RefreshCw,
  Trash2,
  Home,
  RotateCcw,
  PackageCheck,
} from 'lucide-react';
import { MealPlan, UserProfile } from '../types';
import { generateWeeklyMealPlan } from '../lib/gemini';
import {
  loadAvailablePantryIngredients,
  WeeklyMealPlanResult,
} from '../lib/weeklyMealPlanner';
import {
  consolidateWeeklyMealPlanIngredients,
  normalizeConsolidationKey,
  SHOPPING_HAVE_AT_HOME_KEY,
} from '../lib/weeklyShoppingConsolidator';
import { safeGet, safeSet } from '../lib/storage';
import { playSfx, vibrate } from '../lib/sensory';
import { auth, db } from '../lib/firebase';
import { collection, getDocs } from 'firebase/firestore';
import { useLanguage } from '../contexts/LanguageContext';
import { localizeGoal, localizeWeekday } from '../lib/i18nHelpers';

interface WeeklyMealGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile?: UserProfile | null;
  onApplyWeeklyPlan: (newPlan: MealPlan) => void;
}

const QUICK_DIET_FILTERS = [
  'Vegano',
  'Vegetariano',
  'Sem Glúten',
  'Sem Lactose',
  'Low Carb',
  'Sem Açúcar',
];

const DIET_FILTER_EN: Record<string, string> = {
  'Vegano': 'Vegan',
  'Vegetariano': 'Vegetarian',
  'Sem Glúten': 'Gluten-Free',
  'Sem Lactose': 'Lactose-Free',
  'Low Carb': 'Low Carb',
  'Sem Açúcar': 'Sugar-Free',
};

export function WeeklyMealGeneratorModal({
  isOpen,
  onClose,
  profile,
  onApplyWeeklyPlan,
}: WeeklyMealGeneratorModalProps) {
  const { language } = useLanguage();
  const isEn = (language || '').toLowerCase().startsWith('en');

  const [availableIngredients, setAvailableIngredients] = useState<string[]>([]);
  const [selectedIngredients, setSelectedIngredients] = useState<Record<string, boolean>>({});
  const [newIngredientInput, setNewIngredientInput] = useState('');
  const [dietaryOverrides, setDietaryOverrides] = useState<string[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedResult, setGeneratedResult] = useState<WeeklyMealPlanResult | null>(null);
  const [appliedSuccess, setAppliedSuccess] = useState(false);
  const [haveAtHomeMap, setHaveAtHomeMap] = useState<Record<string, boolean>>({});
  const [showRemovedStockItems, setShowRemovedStockItems] = useState(false);

  // Load pantry ingredients (localStorage + Firestore) & saved in-stock map when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setAppliedSuccess(false);
    try {
      const rawHave = safeGet(SHOPPING_HAVE_AT_HOME_KEY);
      if (rawHave) setHaveAtHomeMap(JSON.parse(rawHave));
    } catch {
      // ignore storage parse error
    }

    const localItems = loadAvailablePantryIngredients();
    const initialSet = new Set<string>(localItems);

    const applyList = (list: string[]) => {
      setAvailableIngredients(list);
      setSelectedIngredients((prev) => {
        const next: Record<string, boolean> = { ...prev };
        list.forEach((ing) => {
          if (typeof next[ing] !== 'boolean') next[ing] = true;
        });
        return next;
      });
    };

    applyList(Array.from(initialSet));

    const uid = auth.currentUser?.uid || profile?.id;
    if (uid) {
      getDocs(collection(db, 'users', uid, 'pantryItems'))
        .then((snap) => {
          snap.forEach((d) => {
            const data = d.data() as any;
            if (data?.name && data?.status !== 'vencido') {
              initialSet.add(String(data.name).trim());
            }
          });
          applyList(Array.from(initialSet));
        })
        .catch(() => {});
    }
  }, [isOpen, profile?.id]);

  const activeIngredients = useMemo(
    () => availableIngredients.filter((ing) => selectedIngredients[ing] !== false),
    [availableIngredients, selectedIngredients]
  );

  const effectiveRestrictions = useMemo(() => {
    return Array.from(
      new Set([...(profile?.restrictions || []), ...dietaryOverrides].filter(Boolean))
    );
  }, [profile?.restrictions, dietaryOverrides]);

  const consolidatedShopping = useMemo(() => {
    if (!generatedResult?.mealPlan) return null;
    return consolidateWeeklyMealPlanIngredients(generatedResult.mealPlan, {
      haveAtHomeMap,
      autoMarkPantryAsHome: false,
    });
  }, [generatedResult, haveAtHomeMap]);

  if (!isOpen) return null;

  const handleAddIngredient = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const parts = newIngredientInput
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    if (parts.length === 0) return;

    vibrate(10);
    playSfx('pop');
    setAvailableIngredients((prev) => Array.from(new Set([...prev, ...parts])));
    setSelectedIngredients((prev) => {
      const next = { ...prev };
      parts.forEach((p) => {
        next[p] = true;
      });
      return next;
    });
    setNewIngredientInput('');
  };

  const toggleIngredient = (ing: string) => {
    vibrate(5);
    setSelectedIngredients((prev) => ({
      ...prev,
      [ing]: prev[ing] === false,
    }));
  };

  const toggleDietaryOverride = (tag: string) => {
    vibrate(5);
    setDietaryOverrides((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setAppliedSuccess(false);
    vibrate(15);
    playSfx('crystal');
    try {
      const result = await generateWeeklyMealPlan(profile || null, activeIngredients, {
        dietaryOverrides,
        prioritizeAvailable: true,
      });
      setGeneratedResult(result);
      playSfx('success');
    } catch (err) {
      console.warn('Erro ao gerar plano semanal de 7 dias:', err);
    } finally {
      setIsGenerating(false);
    }
  };

  const persistHaveAtHomeMap = (next: Record<string, boolean>) => {
    setHaveAtHomeMap(next);
    safeSet(SHOPPING_HAVE_AT_HOME_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('nutri:shopping-list-updated'));
  };

  const handleToggleItemInStock = (normalizedKey: string, itemName: string) => {
    const current = Boolean(haveAtHomeMap[normalizedKey] ?? haveAtHomeMap[itemName]);
    const nextVal = !current;
    vibrate(10);
    playSfx(nextVal ? 'success' : 'tap');
    persistHaveAtHomeMap({
      ...haveAtHomeMap,
      [normalizedKey]: nextVal,
      [itemName]: nextVal,
    });
  };

  const handleRemoveAvailableStockFromList = () => {
    if (!consolidatedShopping) return;
    const activeNorms = activeIngredients.map((i) => normalizeConsolidationKey(i)).filter(Boolean);
    const next = { ...haveAtHomeMap };
    let matchedCount = 0;

    consolidatedShopping.items.forEach((item) => {
      const matched = activeNorms.some(
        (ak) => ak === item.normalizedKey || item.normalizedKey.includes(ak) || ak.includes(item.normalizedKey)
      );
      if (matched && !next[item.normalizedKey]) {
        next[item.normalizedKey] = true;
        next[item.name] = true;
        matchedCount++;
      }
    });

    if (matchedCount > 0) {
      vibrate([12, 20]);
      playSfx('success');
      persistHaveAtHomeMap(next);
    }
  };

  const handleApply = () => {
    if (!generatedResult) return;
    vibrate([25, 40]);
    playSfx('success');
    safeSet(SHOPPING_HAVE_AT_HOME_KEY, JSON.stringify(haveAtHomeMap));
    onApplyWeeklyPlan(generatedResult.mealPlan);
    window.dispatchEvent(new CustomEvent('nutri:shopping-list-updated'));
    setAppliedSuccess(true);
    window.dispatchEvent(
      new CustomEvent('app:notification', {
        detail: {
          title: isEn ? '7-Day Schedule Applied! 📅' : 'Cronograma de 7 Dias Aplicado! 📅',
          message: isEn
            ? 'Your 7-day menu and consolidated shopping list (minus your stock) have been saved.'
            : 'Cardápio dos 7 dias e lista de compras consolidada (já descontando seu estoque) foram salvos.',
          type: 'success',
        },
      })
    );
  };

  const handleOpenConsolidatedShopping = () => {
    safeSet(SHOPPING_HAVE_AT_HOME_KEY, JSON.stringify(haveAtHomeMap));
    if (generatedResult && !appliedSuccess) {
      onApplyWeeklyPlan(generatedResult.mealPlan);
    }
    window.dispatchEvent(new CustomEvent('nutri:shopping-list-updated'));
    onClose();
    window.dispatchEvent(new CustomEvent('app:navigate', { detail: 'shopping' }));
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-md"
        data-testid="weekly-meal-generator-modal"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          className="w-full max-w-5xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-[32px] border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4 bg-gradient-to-r from-emerald-600/10 via-teal-500/5 to-transparent">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-500/20 shrink-0">
                <CalendarDays className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-serif text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-tight">
                  {isEn ? 'Healthy Weekly Planner (7 Days)' : 'Planejador Semanal Saudável (7 Dias)'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Generates Breakfast, Lunch, and Dinner for Monday through Sunday using your pantry and respecting your restrictions.'
                    : 'Gera Café da Manhã, Almoço e Jantar para Segunda a Domingo usando sua despensa e respeitando suas restrições.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close weekly planner' : 'Fechar planejador semanal'}
              className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer border-none bg-transparent"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Step 1: Ingredients & Dietary Rules */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Available Pantry Ingredients */}
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <Leaf className="w-4 h-4" />
                    {isEn ? `Available Ingredients (${activeIngredients.length})` : `Ingredientes Disponíveis (${activeIngredients.length})`}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {isEn ? 'Pantry & manual' : 'Despensa & manuais'}
                  </span>
                </div>

                <form onSubmit={handleAddIngredient} className="flex gap-2">
                  <input
                    type="text"
                    value={newIngredientInput}
                    onChange={(e) => setNewIngredientInput(e.target.value)}
                    placeholder={isEn ? 'e.g. Chicken breast, spinach, avocado...' : 'Ex: Peito de frango, espinafre, abacate...'}
                    data-testid="input-weekly-available-ingredient"
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-emerald-500 dark:text-white"
                  />
                  <button
                    type="submit"
                    data-testid="btn-add-weekly-ingredient"
                    className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer border-none shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {isEn ? 'Add' : 'Incluir'}
                  </button>
                </form>

                {availableIngredients.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                    {isEn
                      ? 'No pantry ingredients loaded yet. Add above or generate based on default healthy foods.'
                      : 'Nenhum ingrediente carregado da despensa ainda. Adicione acima ou gere com base em alimentos saudáveis padrão.'}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pt-1">
                    {availableIngredients.map((ing) => {
                      const active = selectedIngredients[ing] !== false;
                      return (
                        <button
                          key={ing}
                          type="button"
                          onClick={() => toggleIngredient(ing)}
                          className={`px-2.5 py-1 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer transition-all border ${
                            active
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-400 line-through'
                          }`}
                        >
                          {active && <Check className="w-3 h-3 text-emerald-500" />}
                          <span>{ing}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Dietary Restrictions & Allergies */}
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    {isEn ? 'Restrictions & Nutrition Profile' : 'Restrições & Perfil Nutricional'}
                  </span>
                  {profile?.goals && (
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                      {isEn ? 'Goal:' : 'Meta:'} {localizeGoal(profile.goals, isEn)}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_DIET_FILTERS.map((tag) => {
                    const fromProfile = (profile?.restrictions || []).some(
                      (r) => r.toLowerCase() === tag.toLowerCase()
                    );
                    const isActive = fromProfile || dietaryOverrides.includes(tag);
                    const displayTag = isEn ? (DIET_FILTER_EN[tag] || tag) : tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => !fromProfile && toggleDietaryOverride(tag)}
                        className={`px-2.5 py-1 rounded-xl text-xs font-semibold cursor-pointer transition-all border ${
                          isActive
                            ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                        }`}
                      >
                        {displayTag}
                        {fromProfile ? (isEn ? ' (Profile)' : ' (Perfil)') : ''}
                      </button>
                    );
                  })}
                </div>

                {(profile?.allergies && profile.allergies.length > 0) || effectiveRestrictions.length > 0 ? (
                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 pt-1">
                    {effectiveRestrictions.length > 0 && (
                      <p>
                        <span className="font-bold">{isEn ? 'Active restrictions:' : 'Restrições ativas:'}</span>{' '}
                        {effectiveRestrictions.map((r) => (isEn ? DIET_FILTER_EN[r] || r : r)).join(', ')}
                      </p>
                    )}
                    {profile?.allergies && profile.allergies.length > 0 && (
                      <p className="text-rose-600 dark:text-rose-400">
                        <span className="font-bold">{isEn ? 'Blocked allergies:' : 'Alergias bloqueadas:'}</span>{' '}
                        {profile.allergies.join(', ')}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'No restrictions or allergies registered. You can enable quick filters above before generating.'
                      : 'Nenhuma restrição ou alergia cadastrada. Você pode ativar filtros rápidos acima antes de gerar.'}
                  </p>
                )}

                <div className="pt-1">
                  <button
                    type="button"
                    data-testid="btn-generate-7day-plan"
                    onClick={handleGenerate}
                    disabled={isGenerating}
                    className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer border-none disabled:opacity-60 transition-all"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{isEn ? 'Building healthy 7-day menu...' : 'Montando cardápio saudável de 7 dias...'}</span>
                      </>
                    ) : generatedResult ? (
                      <>
                        <RefreshCw className="w-4 h-4" />
                        <span>{isEn ? 'Generate New 7-Day Schedule' : 'Gerar Novo Cronograma de 7 Dias'}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4 text-amber-300" />
                        <span>{isEn ? 'Generate Healthy 7-Day Schedule' : 'Gerar Cronograma Saudável de 7 Dias'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Generated 7-day preview */}
            {generatedResult && (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2" data-testid="weekly-plan-preview">
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h4 className="font-bold text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-600" />
                      {isEn ? 'Complete Schedule Generated (21 meals · 7 days)' : 'Cronograma Completo Gerado (21 refeições · 7 dias)'}
                    </h4>
                    <div className="flex flex-wrap gap-2 text-xs text-emerald-800 dark:text-emerald-300">
                      {generatedResult.dietaryNotes.map((note, idx) => (
                        <span key={idx} className="bg-white/70 dark:bg-slate-900/50 px-2 py-0.5 rounded-lg">
                          {note}
                        </span>
                      ))}
                    </div>
                  </div>
                  {generatedResult.utilizedIngredients.length > 0 && (
                    <div className="text-xs font-semibold text-teal-800 dark:text-teal-300 shrink-0">
                      {isEn ? 'Used:' : 'Aproveitou:'} {generatedResult.utilizedIngredients.slice(0, 4).join(', ')}
                      {generatedResult.utilizedIngredients.length > 4
                        ? ` +${generatedResult.utilizedIngredients.length - 4}`
                        : ''}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {generatedResult.days.map((dayItem) => {
                    const slots = [
                      { key: 'breakfast', label: isEn ? 'Breakfast' : 'Café da Manhã', icon: '🌅', recipe: dayItem.breakfast },
                      { key: 'lunch', label: isEn ? 'Lunch' : 'Almoço', icon: '☀️', recipe: dayItem.lunch },
                      { key: 'dinner', label: isEn ? 'Dinner' : 'Jantar', icon: '🌙', recipe: dayItem.dinner },
                    ];
                    const dayCalories = slots.reduce(
                      (acc, s) => acc + (s.recipe.nutrition?.calories || 0),
                      0
                    );
                    return (
                      <div
                        key={dayItem.day}
                        data-testid={`weekly-preview-day-${dayItem.day}`}
                        className="p-4 rounded-2xl bg-white dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 space-y-3 shadow-xs"
                      >
                        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700/60 pb-2">
                          <span className="font-serif font-bold text-base text-slate-900 dark:text-white">
                            {localizeWeekday(dayItem.day, isEn)}
                          </span>
                          <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                            <Flame className="w-3.5 h-3.5" />
                            {dayCalories} kcal
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          {slots.map((slot) => (
                            <div
                              key={slot.key}
                              className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 space-y-1"
                            >
                              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                <span>
                                  {slot.icon} {slot.label}
                                </span>
                                <span className="font-mono flex items-center gap-2">
                                  <span className="inline-flex items-center gap-0.5">
                                    <Clock className="w-3 h-3" /> {slot.recipe.prepTime}
                                  </span>
                                  <span>{slot.recipe.nutrition?.calories || 0} kcal</span>
                                </span>
                              </div>
                              <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 leading-snug">
                                {slot.recipe.name}
                              </p>
                              {slot.recipe.usedAvailableIngredients &&
                                slot.recipe.usedAvailableIngredients.length > 0 && (
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {slot.recipe.usedAvailableIngredients.map((ing) => (
                                      <span
                                        key={ing}
                                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                      >
                                        ✓ {isEn ? 'Uses' : 'Usa'} {ing}
                                      </span>
                                    ))}
                                  </div>
                                )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Automatic Consolidated Shopping List + In-Stock Removal */}
                {consolidatedShopping && (
                  <div
                    data-testid="weekly-auto-consolidated-shopping"
                    className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-teal-200/80 dark:border-teal-800/60 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                          <PackageCheck className="w-5 h-5" />
                        </div>
                        <div>
                          <h5 className="font-bold text-sm text-slate-900 dark:text-white">
                            {isEn ? 'Consolidated Weekly Shopping List (Automatic)' : 'Lista de Compras Consolidada da Semana (Automática)'}
                          </h5>
                          <p
                            data-testid="weekly-shopping-counts"
                            className="text-xs text-slate-500 dark:text-slate-400 tabular-nums"
                          >
                            {isEn
                              ? `${consolidatedShopping.toBuyCount} to buy · ${consolidatedShopping.haveAtHomeCount} removed (in stock) · Est. total R$ ${consolidatedShopping.estimatedToBuyCost.toFixed(2)}`
                              : `${consolidatedShopping.toBuyCount} a comprar · ${consolidatedShopping.haveAtHomeCount} removidos (em estoque) · Total est. R$ ${consolidatedShopping.estimatedToBuyCost.toFixed(2)}`}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {activeIngredients.length > 0 && (
                          <button
                            type="button"
                            data-testid="btn-remove-matching-stock"
                            onClick={handleRemoveAvailableStockFromList}
                            className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-emerald-50"
                          >
                            <Home className="w-3.5 h-3.5" />
                            <span>{isEn ? 'Deduct Declared Stock' : 'Descontar Estoque Declarado'}</span>
                          </button>
                        )}
                        {consolidatedShopping.haveAtHomeCount > 0 && (
                          <button
                            type="button"
                            data-testid="btn-toggle-removed-stock"
                            onClick={() => setShowRemovedStockItems((v) => !v)}
                            className="px-3 py-1.5 rounded-xl bg-slate-200/70 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer border-none"
                          >
                            {showRemovedStockItems
                              ? (isEn ? 'Hide Removed' : 'Ocultar Removidos')
                              : (isEn ? `View Removed (${consolidatedShopping.haveAtHomeCount})` : `Ver Removidos (${consolidatedShopping.haveAtHomeCount})`)}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                      {consolidatedShopping.items
                        .filter((item) => showRemovedStockItems || !item.haveAtHome)
                        .map((item) => (
                          <div
                            key={item.normalizedKey}
                            data-testid={`weekly-shopping-item-${item.normalizedKey}`}
                            className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                              item.haveAtHome
                                ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/50 opacity-75'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`font-bold truncate ${
                                    item.haveAtHome
                                      ? 'line-through text-slate-400'
                                      : 'text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {item.name}
                                </span>
                                {item.consolidatedQuantity && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                                    {item.consolidatedQuantity}
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-400 truncate">
                                {item.section} · {item.occurrences}x {isEn ? 'this week' : 'na semana'}
                              </p>
                            </div>

                            <button
                              type="button"
                              data-testid={`btn-weekly-stock-toggle-${item.normalizedKey}`}
                              onClick={() => handleToggleItemInStock(item.normalizedKey, item.name)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer border shrink-0 transition-all ${
                                item.haveAtHome
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60 hover:bg-rose-100'
                              }`}
                              title={
                                item.haveAtHome
                                  ? (isEn ? 'Restore item to shopping list' : 'Restaurar item para a lista de compras')
                                  : (isEn ? 'Remove item already in stock' : 'Remover item que já possui em estoque')
                              }
                            >
                              {item.haveAtHome ? (
                                <>
                                  <RotateCcw className="w-3 h-3" />
                                  <span>{isEn ? 'Restore' : 'Restaurar'}</span>
                                </>
                              ) : (
                                <>
                                  <Trash2 className="w-3 h-3" />
                                  <span>{isEn ? 'Have it' : 'Já tenho'}</span>
                                </>
                              )}
                            </button>
                          </div>
                        ))}

                      {!showRemovedStockItems && consolidatedShopping.toBuyCount === 0 && (
                        <div className="sm:col-span-2 text-center py-4 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          {isEn
                            ? 'All needed ingredients are already marked in your stock!'
                            : 'Todos os ingredientes necessários já estão marcados no seu estoque!'}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="p-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer border-none"
            >
              {isEn ? 'Close' : 'Fechar'}
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              {generatedResult && (
                <>
                  <button
                    type="button"
                    data-testid="btn-go-consolidated-shopping"
                    onClick={handleOpenConsolidatedShopping}
                    className="px-4 py-2.5 rounded-xl bg-teal-50 dark:bg-teal-900/40 hover:bg-teal-100 text-teal-700 dark:text-teal-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-teal-500/30"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>{isEn ? 'View Consolidated Shopping List' : 'Ver Lista de Compras Consolidada'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="btn-apply-7day-plan"
                    onClick={handleApply}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black shadow-lg shadow-emerald-600/20 flex items-center gap-2 cursor-pointer border-none"
                  >
                    {appliedSuccess ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>{isEn ? 'Schedule Applied!' : 'Cronograma Aplicado!'}</span>
                      </>
                    ) : (
                      <>
                        <Utensils className="w-4 h-4" />
                        <span>{isEn ? 'Apply 7-Day Schedule' : 'Aplicar Cronograma de 7 Dias'}</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
