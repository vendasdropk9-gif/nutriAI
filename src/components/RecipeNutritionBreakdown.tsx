import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LabelList,
} from 'recharts';
import { useReducedMotion } from 'motion/react';
import { BarChart3 } from 'lucide-react';
import { useTranslation } from '../contexts/LanguageContext';
import { playSfx } from '../lib/sensory';

export interface RecipeNutritionData {
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
}

export interface MacroBarDatum {
  key: 'protein' | 'carbs' | 'fat';
  name: string;
  shortName: string;
  grams: number;
  kcal: number;
  kcalPercent: number;
  gramPercent: number;
  color: string;
}

export interface RecipeNutritionBreakdownProps {
  nutrition?: RecipeNutritionData | null;
  mealName?: string;
  caloriesFallback?: number;
  proteinFallback?: number;
  carbsFallback?: number;
  fatFallback?: number;
  compact?: boolean;
  className?: string;
  testIdPrefix?: string;
}

export function buildMacroBreakdownData(
  nutrition?: RecipeNutritionData | null,
  fallbacks?: {
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
  },
  labels?: {
    protein?: string;
    carbs?: string;
    fat?: string;
  }
): {
  items: MacroBarDatum[];
  totalGrams: number;
  totalMacroKcal: number;
  displayCalories: number;
  fiber: number | null;
} {
  const toSafeNumber = (val: unknown): number => {
    const num = typeof val === 'number' ? val : Number(val);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 10) / 10 : 0;
  };

  const protein = toSafeNumber(nutrition?.protein ?? fallbacks?.protein);
  const carbs = toSafeNumber(nutrition?.carbs ?? fallbacks?.carbs);
  const fat = toSafeNumber(nutrition?.fat ?? fallbacks?.fat);
  const rawCalories = toSafeNumber(nutrition?.calories ?? fallbacks?.calories);
  const fiber =
    nutrition?.fiber !== undefined && nutrition?.fiber !== null
      ? toSafeNumber(nutrition.fiber)
      : null;

  const proteinKcal = Math.round(protein * 4);
  const carbsKcal = Math.round(carbs * 4);
  const fatKcal = Math.round(fat * 9);

  const totalGrams = Math.round((protein + carbs + fat) * 10) / 10;
  const totalMacroKcal = proteinKcal + carbsKcal + fatKcal;
  const displayCalories = rawCalories > 0 ? Math.round(rawCalories) : totalMacroKcal;

  const pct = (part: number, total: number): number =>
    total > 0 ? Math.round((part / total) * 100) : 0;

  const items: MacroBarDatum[] = [
    {
      key: 'protein',
      name: labels?.protein || 'Proteínas',
      shortName: 'Prot',
      grams: protein,
      kcal: proteinKcal,
      kcalPercent: pct(proteinKcal, totalMacroKcal),
      gramPercent: pct(protein, totalGrams),
      color: '#10b981',
    },
    {
      key: 'carbs',
      name: labels?.carbs || 'Carboidratos',
      shortName: 'Carbos',
      grams: carbs,
      kcal: carbsKcal,
      kcalPercent: pct(carbsKcal, totalMacroKcal),
      gramPercent: pct(carbs, totalGrams),
      color: '#f59e0b',
    },
    {
      key: 'fat',
      name: labels?.fat || 'Gorduras',
      shortName: 'Gord',
      grams: fat,
      kcal: fatKcal,
      kcalPercent: pct(fatKcal, totalMacroKcal),
      gramPercent: pct(fat, totalGrams),
      color: '#f43f5e',
    },
  ];

  return { items, totalGrams, totalMacroKcal, displayCalories, fiber };
}

export const RecipeNutritionBreakdown: React.FC<RecipeNutritionBreakdownProps> = ({
  nutrition,
  mealName,
  caloriesFallback,
  proteinFallback,
  carbsFallback,
  fatFallback,
  compact = false,
  className = '',
  testIdPrefix = 'recipe',
}) => {
  const { t } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  const [metricMode, setMetricMode] = useState<'grams' | 'kcal'>('grams');

  const labels = useMemo(
    () => ({
      protein: t('macro_protein', 'Proteínas'),
      carbs: t('macro_carbs', 'Carboidratos'),
      fat: t('macro_fat', 'Gorduras'),
    }),
    [t]
  );

  const summary = useMemo(
    () =>
      buildMacroBreakdownData(
        nutrition,
        {
          calories: caloriesFallback,
          protein: proteinFallback,
          carbs: carbsFallback,
          fat: fatFallback,
        },
        labels
      ),
    [nutrition, caloriesFallback, proteinFallback, carbsFallback, fatFallback, labels]
  );

  const hasMacros = summary.totalGrams > 0;
  const chartHeight = compact ? 185 : 220;

  return (
    <section
      aria-label={t('nutritional_breakdown_title', 'Detalhamento Nutricional')}
      data-testid={`${testIdPrefix}-nutrition-breakdown`}
      className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 ${
        compact ? 'p-4 space-y-4' : 'p-5 sm:p-6 space-y-5'
      } ${className}`}
    >
      {/* Header row with unboxed metadata & segmented metric control */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white">
            <BarChart3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h4 className="font-serif text-base sm:text-lg font-bold leading-snug">
              {t('nutritional_breakdown_title', 'Detalhamento Nutricional')}
            </h4>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
            {mealName ? `${mealName} · ` : ''}
            <span>{`${summary.displayCalories} kcal`}</span>
            <span aria-hidden="true">{' · '}</span>
            <span>{`${summary.totalGrams}g ${t('total_macros_label', 'em macronutrientes')}`}</span>
            {summary.fiber !== null && summary.fiber > 0 && (
              <>
                <span aria-hidden="true">{' · '}</span>
                <span>{`${summary.fiber}g ${t('macro_fiber_lower', 'fibras')}`}</span>
              </>
            )}
          </p>
        </div>

        {/* Interactive metric switcher */}
        <div
          role="group"
          aria-label={t('macro_chart_unit_label', 'Unidade do gráfico de macronutrientes')}
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 self-start sm:self-auto shrink-0"
        >
          <button
            type="button"
            data-testid={`${testIdPrefix}-btn-macro-grams`}
            onClick={() => {
              playSfx('tap');
              setMetricMode('grams');
            }}
            aria-pressed={metricMode === 'grams'}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border-none min-h-[32px] ${
              metricMode === 'grams'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'bg-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('macro_unit_grams', 'Gramas (g)')}
          </button>
          <button
            type="button"
            data-testid={`${testIdPrefix}-btn-macro-kcal`}
            onClick={() => {
              playSfx('tap');
              setMetricMode('kcal');
            }}
            aria-pressed={metricMode === 'kcal'}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border-none min-h-[32px] ${
              metricMode === 'kcal'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'bg-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('macro_unit_kcal', 'Calorias (kcal)')}
          </button>
        </div>
      </div>

      {hasMacros ? (
        <div className="space-y-4">
          {/* Recharts BarChart */}
          <div
            data-testid={`${testIdPrefix}-macro-bar-chart`}
            className="w-full"
            style={{ height: chartHeight }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={summary.items}
                margin={{ top: 20, right: 16, left: -8, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(148, 163, 184, 0.2)"
                />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12, fontWeight: 600 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={44}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickFormatter={(val: number) =>
                    metricMode === 'grams' ? `${val}g` : `${val}`
                  }
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const row = payload[0].payload as MacroBarDatum;
                    return (
                      <div className="rounded-xl bg-slate-900 text-white px-3.5 py-2.5 text-xs shadow-lg border border-slate-700/80 space-y-1 tabular-nums">
                        <p className="font-bold flex items-center gap-2">
                          <span
                            className="inline-block w-2 h-2 rounded-xs"
                            style={{ backgroundColor: row.color }}
                          />
                          <span>{row.name}</span>
                        </p>
                        <p className="text-slate-200">
                          {`${row.grams}g · ${row.kcal} kcal · ${row.kcalPercent}% ${t('macro_of_energy', 'da energia')}`}
                        </p>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey={metricMode}
                  radius={[8, 8, 0, 0]}
                  maxBarSize={64}
                  isAnimationActive={!shouldReduceMotion}
                  animationDuration={500}
                >
                  {summary.items.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                  <LabelList
                    dataKey={metricMode}
                    position="top"
                    formatter={(val: unknown) =>
                      metricMode === 'grams' ? `${val ?? 0}g` : `${val ?? 0} kcal`
                    }
                    style={{
                      fill: '#64748b',
                      fontSize: 11,
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Numeric distribution summary row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200/70 dark:border-slate-800">
            {summary.items.map((macro) => (
              <div
                key={macro.key}
                data-testid={`${testIdPrefix}-macro-stat-${macro.key}`}
                className="flex items-center justify-between sm:flex-col sm:items-start gap-1 px-3 py-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800"
              >
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-2">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: macro.color }}
                    aria-hidden="true"
                  />
                  <span>{macro.name}</span>
                </span>
                <div className="flex items-baseline gap-2 tabular-nums">
                  <span className="text-base font-bold text-slate-900 dark:text-white font-mono">
                    {`${macro.grams}g`}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {`${macro.kcal} kcal · ${macro.kcalPercent}%`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div
          data-testid={`${testIdPrefix}-nutrition-breakdown-empty`}
          className="py-6 text-center text-xs text-slate-500 dark:text-slate-400"
        >
          {t(
            'nutritional_breakdown_empty',
            'Nenhum dado de macronutrientes disponível para esta refeição.'
          )}
        </div>
      )}
    </section>
  );
};
