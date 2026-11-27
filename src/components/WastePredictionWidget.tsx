import React, { useState, useEffect, useCallback } from 'react';
import { Sparkles, RefreshCw, AlertTriangle, Bell, ShoppingBag, Loader2 } from 'lucide-react';
import {
  UserProfile,
  PurchasePatternItemSummary,
  NextWeekWasteForecastResult,
  NextWeekWastePredictionItem,
} from '../types';
import { predictNextWeekWaste } from '../lib/gemini';
import {
  PantrySpoilageInputItem,
  PantryWasteRecord,
  collectUserPurchasePatterns,
} from '../hooks/usePantrySpoilageChecker';
import { playSfx, vibrate } from '../lib/sensory';

interface WastePredictionWidgetProps {
  profile?: UserProfile | null;
  pantryItems?: PantrySpoilageInputItem[];
  wasteRecords?: PantryWasteRecord[];
  onCreateAlertFromPrediction?: (prediction: NextWeekWastePredictionItem) => void;
}

const EMPTY_PANTRY_ITEMS: PantrySpoilageInputItem[] = [];
const EMPTY_WASTE_RECORDS: PantryWasteRecord[] = [];

export const WastePredictionWidget: React.FC<WastePredictionWidgetProps> = ({
  profile,
  pantryItems = EMPTY_PANTRY_ITEMS,
  wasteRecords = EMPTY_WASTE_RECORDS,
  onCreateAlertFromPrediction,
}) => {
  const [patterns, setPatterns] = useState<PurchasePatternItemSummary[]>([]);
  const [forecast, setForecast] = useState<NextWeekWasteForecastResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const safePantryItems = pantryItems ?? EMPTY_PANTRY_ITEMS;
  const safeWasteRecords = wasteRecords ?? EMPTY_WASTE_RECORDS;

  const dataSignature = `${profile?.id || 'anon'}::${safePantryItems
    .map((i) => `${i.id || i.name}:${i.expirationDate || ''}`)
    .join('|')}::${safeWasteRecords.map((r) => r.id).join('|')}`;

  const latestPropsRef = React.useRef({
    profile,
    pantryItems: safePantryItems,
    wasteRecords: safeWasteRecords,
  });
  latestPropsRef.current = {
    profile,
    pantryItems: safePantryItems,
    wasteRecords: safeWasteRecords,
  };

  const runForecast = useCallback(async () => {
    const {
      profile: curProfile,
      pantryItems: curItems,
      wasteRecords: curRecords,
    } = latestPropsRef.current;

    setIsLoading(true);
    try {
      const collected = await collectUserPurchasePatterns(
        curProfile?.id,
        curItems,
        curRecords
      );
      setPatterns(collected);

      const res = await predictNextWeekWaste(
        collected,
        curRecords.slice(0, 15).map((r) => ({
          name: r.name,
          category: r.category,
          wastedAt: r.wastedAt,
          estimatedLossReais: r.estimatedLossReais,
          estimatedLossKg: r.estimatedLossKg,
          reason: r.reason,
        })),
        curItems,
        curProfile
      );
      setForecast(res);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void runForecast();
  }, [dataSignature, runForecast]);

  const predictions = forecast?.predictedIngredients || [];

  return (
    <div
      id="ai-next-week-waste-prediction"
      data-testid="ai-next-week-waste-prediction"
      className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Previsão de Desperdício da Próxima Semana (IA)
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              Baseado no padrão de compras e histórico · {patterns.length} ingredientes monitorados ·{' '}
              {forecast?.forecastWindowLabel || 'Próximos 7 dias'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-center">
          {forecast && predictions.length > 0 && (
            <div className="text-right tabular-nums">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Risco Geral</p>
              <p
                data-testid="ai-forecast-overall-score"
                className={`text-base font-bold ${
                  forecast.overallRiskScore >= 70
                    ? 'text-rose-600 dark:text-rose-400'
                    : forecast.overallRiskScore >= 45
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {forecast.overallRiskScore}/100
              </p>
            </div>
          )}

          <button
            type="button"
            data-testid="run-ai-waste-forecast-btn"
            onClick={() => {
              playSfx('tap');
              vibrate(12);
              void runForecast();
            }}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-60 transition flex items-center gap-1.5"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{isLoading ? 'Analisando...' : 'Atualizar Previsão'}</span>
          </button>
        </div>
      </div>

      {/* Insight Summary */}
      {forecast?.summaryInsight && (
        <p
          data-testid="ai-forecast-summary-insight"
          className="text-xs text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl px-3.5 py-2.5 border border-zinc-200/80 dark:border-zinc-800"
        >
          {forecast.summaryInsight}
        </p>
      )}

      {/* Predictions List or Honest Empty State */}
      {isLoading && predictions.length === 0 ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
          <span>Calculando previsão de desperdício com base nas suas compras...</span>
        </div>
      ) : predictions.length === 0 ? (
        <div className="p-5 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-dashed border-zinc-200 dark:border-zinc-700 flex items-start gap-3">
          <ShoppingBag className="w-5 h-5 text-zinc-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              Padrão de compras ainda insuficiente
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Escaneie notas, preencha sua lista de compras ou adicione itens à despensa para que a IA projete quais ingredientes terão maior risco de perda na semana seguinte.
            </p>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {predictions.map((pred) => {
            const barColor =
              pred.riskLevel === 'crítico'
                ? 'bg-rose-500'
                : pred.riskLevel === 'alto'
                ? 'bg-amber-500'
                : 'bg-emerald-500';
            const scoreColor =
              pred.riskLevel === 'crítico'
                ? 'text-rose-600 dark:text-rose-400'
                : pred.riskLevel === 'alto'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400';

            return (
              <div
                key={pred.ingredientName}
                data-testid={`ai-prediction-${pred.ingredientName}`}
                className="py-3.5 space-y-2"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${scoreColor}`}
                      />
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {pred.ingredientName}
                      </p>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                      {pred.category} · Risco {pred.riskLevel} · {pred.purchaseFrequencyNote} · Estimativa: R${' '}
                      {Number(pred.predictedLossReais).toFixed(2).replace('.', ',')} ({Number(pred.predictedLossKg).toFixed(2).replace('.', ',')} kg)
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="w-28">
                      <div className="flex items-center justify-between text-[11px] tabular-nums mb-1">
                        <span className="text-zinc-500 dark:text-zinc-400">Índice</span>
                        <span className={`font-bold ${scoreColor}`}>
                          {pred.predictedWasteIndex}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${Math.min(100, Math.max(4, pred.predictedWasteIndex))}%` }}
                        />
                      </div>
                    </div>

                    {onCreateAlertFromPrediction && (
                      <button
                        type="button"
                        data-testid={`create-alert-from-prediction-${pred.ingredientName}`}
                        onClick={() => {
                          playSfx('tap');
                          onCreateAlertFromPrediction(pred);
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition flex items-center gap-1"
                      >
                        <Bell className="w-3 h-3 text-amber-500" />
                        <span>Criar Alerta</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-xs text-zinc-600 dark:text-zinc-400 space-y-0.5">
                  <p>{pred.rationale}</p>
                  <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                    Ação recomendada: {pred.preventiveAction}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
