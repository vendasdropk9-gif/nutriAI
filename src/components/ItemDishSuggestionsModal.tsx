import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  BookmarkCheck,
  BookmarkPlus,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  Leaf,
  X,
} from 'lucide-react';
import { MealPlan, Recipe } from '../types';
import {
  AntiWasteDishSuggestion,
  getAntiWasteDishSuggestionsForItem,
} from '../lib/antiWasteDishSuggester';
import { isRecipeSavedOffline, saveRecipeOffline } from '../lib/offlineRecipes';
import { playSfx, vibrate } from '../lib/sensory';
import { useTranslation } from '../contexts/LanguageContext';

export interface SelectedShoppingDishTarget {
  name: string;
  normalizedKey: string;
  section?: string;
  quantity?: string;
  recipesUsed?: Array<{ recipeName: string; day: string; mealType: string }>;
}

interface ItemDishSuggestionsModalProps {
  item: SelectedShoppingDishTarget | null;
  mealPlan?: MealPlan;
  onClose: () => void;
}

export const ItemDishSuggestionsModal: React.FC<ItemDishSuggestionsModalProps> = ({
  item,
  mealPlan,
  onClose,
}) => {
  const { t } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  const [expandedDishId, setExpandedDishId] = useState<string | null>(null);
  const [savedDishIds, setSavedDishIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!item) return;
    setExpandedDishId(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, onClose]);

  const result = useMemo(() => {
    if (!item) return null;
    return getAntiWasteDishSuggestionsForItem(item.name, {
      section: item.section,
      mealPlan,
      recipesUsed: item.recipesUsed,
      maxResults: 4,
    });
  }, [item, mealPlan]);

  useEffect(() => {
    if (!result) return;
    const savedState: Record<string, boolean> = {};
    result.suggestions.forEach((dish) => {
      savedState[dish.id] = isRecipeSavedOffline(dish.id, dish.name);
    });
    setSavedDishIds(savedState);
  }, [result]);

  const handleSaveDish = (dish: AntiWasteDishSuggestion) => {
    const recipePayload: Recipe = {
      id: dish.id,
      name: dish.name,
      description: `${dish.description} (${dish.antiWasteTip})`,
      prepTime: dish.prepTime,
      ingredients: dish.ingredients,
      instructions: dish.steps,
      nutrition: { calories: 320, protein: 18, carbs: 28, fat: 12 },
    };
    const ok = saveRecipeOffline(recipePayload);
    if (ok) {
      playSfx('success');
      vibrate(15);
      setSavedDishIds((prev) => ({ ...prev, [dish.id]: true }));
    }
  };

  return (
    <AnimatePresence>
      {item && result && (
        <motion.div
          key="dish-suggestions-backdrop"
          data-testid="item-dish-suggestions-backdrop"
          initial={shouldReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-[9995] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            key="dish-suggestions-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="item-dish-suggestions-title"
            data-testid="item-dish-suggestions-modal"
            initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[85vh] flex flex-col bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  {t('anti_waste_kicker', 'Aproveitamento imediato · Combate ao desperdício')}
                </p>
                <h3
                  id="item-dish-suggestions-title"
                  className="font-serif text-xl font-bold text-slate-900 dark:text-white leading-snug"
                >
                  {t('dishes_with_item_title', 'Pratos com {{item}}', { item: item.name })}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {result.section}
                  {item.quantity ? ` · ${item.quantity}` : ''}
                </p>
              </div>

              <button
                type="button"
                data-testid="btn-close-dish-suggestions"
                aria-label={t('close_modal', 'Fechar janela')}
                onClick={() => {
                  playSfx('tap');
                  onClose();
                }}
                className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 transition-colors border-none cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto space-y-4">
              {/* Storage & Zero-Waste Tip */}
              <div className="p-4 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 flex items-start gap-3">
                <Leaf className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    {t('anti_waste_storage_tip_title', 'Dica imediata de conservação e uso total')}
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {result.storageZeroWasteTip}
                  </p>
                </div>
              </div>

              {/* Suggestions List */}
              <div className="space-y-3" data-testid="dish-suggestions-list">
                {result.suggestions.map((dish) => {
                  const isExpanded = expandedDishId === dish.id;
                  const isSaved = !!savedDishIds[dish.id];
                  return (
                    <div
                      key={dish.id}
                      data-testid={`dish-suggestion-card-${dish.id}`}
                      className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-4 space-y-2.5 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <h4 className="font-bold text-sm text-slate-900 dark:text-white leading-snug flex items-center gap-1.5">
                            <ChefHat className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>{dish.name}</span>
                          </h4>
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {dish.prepTime}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{dish.category}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid={`btn-save-dish-${dish.id}`}
                          onClick={() => handleSaveDish(dish)}
                          disabled={isSaved}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors border cursor-pointer min-h-[36px] ${
                            isSaved
                              ? 'bg-emerald-600 text-white border-emerald-600 cursor-default'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-500 hover:text-emerald-600'
                          }`}
                        >
                          {isSaved ? (
                            <>
                              <BookmarkCheck className="w-3.5 h-3.5" />
                              <span>{t('dish_saved', 'Salva')}</span>
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="w-3.5 h-3.5" />
                              <span>{t('dish_save_offline', 'Salvar')}</span>
                            </>
                          )}
                        </button>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {dish.description}
                      </p>

                      <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 leading-relaxed">
                        {t('dish_anti_waste_prefix', 'Zero desperdício:')} {dish.antiWasteTip}
                      </p>

                      <button
                        type="button"
                        data-testid={`btn-expand-dish-${dish.id}`}
                        aria-expanded={isExpanded}
                        onClick={() => {
                          playSfx('tap');
                          setExpandedDishId(isExpanded ? null : dish.id);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 bg-transparent border-none p-0 cursor-pointer min-h-[32px]"
                      >
                        <span>
                          {isExpanded
                            ? t('hide_quick_prep', 'Ocultar preparo rápido')
                            : t('show_quick_prep', 'Ver ingredientes e preparo rápido')}
                        </span>
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      {isExpanded && (
                        <div
                          data-testid={`dish-steps-panel-${dish.id}`}
                          className="pt-2.5 border-t border-slate-200/80 dark:border-slate-700/70 space-y-2.5 text-xs"
                        >
                          <div>
                            <p className="font-bold text-slate-700 dark:text-slate-200 mb-1">
                              {t('dish_ingredients_label', 'Ingredientes sugeridos:')}
                            </p>
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                              {dish.ingredients.join(' · ')}
                            </p>
                          </div>
                          <div>
                            <p className="font-bold text-slate-700 dark:text-slate-200 mb-1">
                              {t('dish_steps_label', 'Modo de preparo rápido:')}
                            </p>
                            <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                              {dish.steps.map((step, idx) => (
                                <li key={idx}>{step}</li>
                              ))}
                            </ol>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end bg-slate-50/50 dark:bg-slate-900">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white text-xs font-bold transition-colors border-none cursor-pointer min-h-[40px]"
              >
                {t('close_btn', 'Fechar')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
