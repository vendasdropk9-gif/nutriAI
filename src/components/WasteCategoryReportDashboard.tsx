import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  BarChart3,
  TrendingDown,
  DollarSign,
  Scale,
  AlertTriangle,
  CheckCircle2,
  Volume2,
  Copy,
  Check,
  RefreshCw,
  ChefHat,
  Thermometer,
  ShieldCheck,
  ArrowRight,
  Flame,
  Clock,
  Layers,
  Utensils,
  Brain
} from 'lucide-react';
import { TopWastedCategoryItem, WasteAiCategoryReport, UserProfile } from '../types';
import { generateWasteAiCategoryReport, buildHeuristicWasteAiReport } from '../lib/gemini';
import { speak, resolveAutoLocale } from '../lib/speech';
import { playSfx, vibrate } from '../lib/sensory';

interface WasteCategoryReportDashboardProps {
  topCategories: TopWastedCategoryItem[];
  recordsSummary: {
    totalLossReais: number;
    totalLossKg: number;
    totalItems: number;
  };
  profile?: UserProfile | null;
  onNavigateToCategoryStorage?: (category: string) => void;
  onCookRecipe?: (recipeName: string) => void;
}

const RANK_BADGE_STYLES = [
  { bg: 'bg-rose-500', text: 'text-white', border: 'border-rose-400', bar: 'bg-rose-500', glow: 'shadow-rose-500/20' },
  { bg: 'bg-orange-500', text: 'text-white', border: 'border-orange-400', bar: 'bg-orange-500', glow: 'shadow-orange-500/20' },
  { bg: 'bg-amber-500', text: 'text-white', border: 'border-amber-400', bar: 'bg-amber-500', glow: 'shadow-amber-500/20' },
  { bg: 'bg-teal-600', text: 'text-white', border: 'border-teal-400', bar: 'bg-teal-600', glow: 'shadow-teal-500/20' },
  { bg: 'bg-zinc-600', text: 'text-white', border: 'border-zinc-400', bar: 'bg-zinc-600', glow: 'shadow-zinc-500/20' },
];

export const WasteCategoryReportDashboard: React.FC<WasteCategoryReportDashboardProps> = ({
  topCategories,
  recordsSummary,
  profile,
  onNavigateToCategoryStorage,
  onCookRecipe,
}) => {
  const [report, setReport] = useState<WasteAiCategoryReport | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<TopWastedCategoryItem | null>(null);

  // Auto-seed baseline report if none exists on mount
  useEffect(() => {
    if (!report && topCategories.length > 0) {
      const initialReport = buildHeuristicWasteAiReport(topCategories, recordsSummary, profile);
      setReport(initialReport);
    }
  }, [topCategories, recordsSummary, profile]);

  const handleGenerateAiReport = async () => {
    setLoadingAi(true);
    playSfx('crystal');
    vibrate([30, 60, 30]);

    try {
      const generated = await generateWasteAiCategoryReport(
        topCategories,
        recordsSummary,
        profile
      );
      setReport(generated);
      playSfx('success');
      vibrate(40);
      speak(
        `Relatório visual da IA de Desperdício gerado com sucesso. As 5 categorias com maior histórico de perdas foram mapeadas com potencial de economia de R$ ${generated.potentialMonthlySavingsReais.toFixed(2)}.`,
        { voice: 'Aoede', lang: resolveAutoLocale() }
      );
    } catch (err) {
      console.warn('Erro ao gerar relatório visual com IA de Desperdício:', err);
    } finally {
      setLoadingAi(false);
    }
  };

  const handleSpeakReport = () => {
    if (!report) return;
    playSfx('tap');
    vibrate(20);
    const spokenSummary = `${report.executiveSummary} As cinco categorias identificadas são: ${report.topCategories.map((c) => `${c.category}, responsável por ${c.percentageOfTotal} por cento dos descartes`).join('; ')}. Economia mensal projetada: ${report.potentialMonthlySavingsReais.toFixed(2)} reais.`;
    speak(spokenSummary, { voice: 'Aoede', lang: resolveAutoLocale() });
  };

  const handleCopyReport = () => {
    if (!report) return;
    playSfx('pop');
    vibrate(15);
    const text = `📊 RELATÓRIO VISUAL DA IA DE DESPERDÍCIO - NUTRIAI
Data: ${new Date(report.generatedAt).toLocaleDateString(resolveAutoLocale())}

${report.executiveSummary}

🏆 TOP 5 CATEGORIAS DE ALIMENTOS MAIS DESPERDIÇADAS:
${report.topCategories.map((c) => `#${c.rank} ${c.category}: ${c.wastedCount} descartes (${c.percentageOfTotal}% do total) | Perda estimada: R$ ${c.estimatedLossReais.toFixed(2)} (${c.estimatedLossKg.toFixed(2)} kg) | Item crítico: ${c.mostWastedIngredient}`).join('\n')}

💡 POTENCIAL DE ECONOMIA MENSAL: R$ ${report.potentialMonthlySavingsReais.toFixed(2)}

📌 INSIGHTS ESTRATÉGICOS DA IA:
${report.aiKeyInsights.map((ins, idx) => `${idx + 1}. ${ins}`).join('\n')}
`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const totalCalculatedLoss = recordsSummary.totalLossReais > 0
    ? recordsSummary.totalLossReais
    : topCategories.reduce((acc, c) => acc + c.estimatedLossReais, 0);

  return (
    <div
      id="waste-category-report-dashboard"
      className="space-y-6 bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 p-6 shadow-sm"
    >
      {/* Dashboard Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-zinc-100 dark:border-zinc-800 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="p-2.5 rounded-2xl bg-gradient-to-tr from-rose-500 to-amber-500 text-white shadow-md shadow-rose-500/20">
              <Sparkles className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <span>Dashboard de Análise de Desperdício</span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                  Top 5 Categorias
                </span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Identificação preditiva e histórica das categorias de alimentos com maior taxa de descarte
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons: Generate with Waste AI, Malu Speech, Copy */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            id="btn-generate-waste-ai-report"
            onClick={handleGenerateAiReport}
            disabled={loadingAi}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 via-rose-500 to-amber-500 hover:from-rose-500 hover:to-amber-400 text-white text-xs font-bold transition flex items-center gap-2 shadow-md shadow-rose-900/20 disabled:opacity-60 cursor-pointer active:scale-95"
            title="Utiliza a 'IA de Desperdício' para gerar relatório visual detalhado com os dados históricos"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingAi ? 'animate-spin' : ''}`} />
            <span>{loadingAi ? 'IA Analisando Dados...' : 'Gerar com IA de Desperdício'}</span>
          </button>

          {report && (
            <>
              <button
                type="button"
                id="btn-speak-waste-ai-report"
                data-malu-voice-id="Aoede"
                onClick={handleSpeakReport}
                className="px-3 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                title="Ouvir resumo do relatório com a voz de Malu (Aoede)"
              >
                <Volume2 className="w-3.5 h-3.5 text-amber-500" />
                <span>Ouvir com Malu</span>
              </button>

              <button
                type="button"
                id="btn-copy-waste-ai-report"
                onClick={handleCopyReport}
                className="px-3 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                title="Copiar relatório em texto"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copiado!' : 'Copiar Relatório'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* TOP 5 CATEGORIES CARDS GRID */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-rose-500" />
            <span>As 5 Categorias de Alimentos Mais Desperdiçadas</span>
          </h4>
          <span className="text-[11px] text-zinc-400">
            Total analisado: {recordsSummary.totalItems > 0 ? recordsSummary.totalItems : topCategories.reduce((a, b) => a + b.wastedCount, 0)} itens
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          {topCategories.map((item, idx) => {
            const style = RANK_BADGE_STYLES[idx % RANK_BADGE_STYLES.length];
            const isSelected = selectedCategory?.category === item.category;

            return (
              <div
                key={item.category}
                id={`top-waste-category-card-${idx + 1}`}
                onClick={() => {
                  setSelectedCategory(isSelected ? null : item);
                  playSfx('tap');
                }}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between relative overflow-hidden ${
                  isSelected
                    ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/20 shadow-md ring-2 ring-rose-500/20'
                    : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 bg-zinc-50/50 dark:bg-zinc-800/40'
                }`}
              >
                {/* Rank Badge & Category */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className={`w-7 h-7 rounded-xl ${style.bg} ${style.text} flex items-center justify-center text-xs font-black shadow-sm ${style.glow}`}
                    >
                      #{item.rank}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        item.riskLevel === 'crítico'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          : item.riskLevel === 'alto'
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
                      }`}
                    >
                      {item.riskLevel}
                    </span>
                  </div>

                  <h5 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 leading-snug">
                    {item.category}
                  </h5>

                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Item crítico: <strong>{item.mostWastedIngredient}</strong>
                  </p>

                  {/* Visual Progress Bar */}
                  <div className="mt-3 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums">
                      <span className="text-zinc-500 dark:text-zinc-400">Participação:</span>
                      <span className="text-zinc-900 dark:text-zinc-100 font-bold">{item.percentageOfTotal}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-700 ${style.bar}`}
                        style={{ width: `${Math.max(8, item.percentageOfTotal)}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Metrics Breakdown */}
                <div className="mt-4 pt-3 border-t border-zinc-200/60 dark:border-zinc-700/60 grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                  <div>
                    <span className="text-zinc-400 block text-[10px]">Ocorrências</span>
                    <span className="font-bold text-zinc-800 dark:text-zinc-200">
                      {item.wastedCount} descartes
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-400 block text-[10px]">Perda Estimada</span>
                    <span className="font-bold text-rose-600 dark:text-rose-400">
                      R$ {item.estimatedLossReais.toFixed(2).replace('.', ',')}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SELECTED CATEGORY STRATEGY DRAWER / POPUP */}
      {selectedCategory && (
        <div className="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 space-y-3 animate-fadeIn">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-rose-600 text-white font-black text-xs">
                #{selectedCategory.rank}
              </span>
              <div>
                <h5 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                  Estratégia de Conservação: {selectedCategory.category}
                </h5>
                <p className="text-xs text-zinc-600 dark:text-zinc-300">
                  Item crítico: <strong>{selectedCategory.mostWastedIngredient}</strong> · Validade típica: <strong>{selectedCategory.typicalShelfLifeDays} dias</strong>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              className="text-xs text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 px-2 py-1"
            >
              Fechar
            </button>
          </div>

          <p className="text-xs text-zinc-700 dark:text-zinc-200 bg-white/80 dark:bg-zinc-900/60 p-3 rounded-xl border border-rose-200/60 dark:border-rose-800/40 leading-relaxed">
            <span className="font-bold text-rose-700 dark:text-rose-400">Técnica Recomendada: </span>
            {selectedCategory.recommendedAction}
          </p>

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Deseja aproveitar este ingrediente antes que expire?
            </span>
            <button
              type="button"
              id="btn-suggest-quick-recipe-category"
              onClick={() => {
                playSfx('success');
                vibrate(25);
                const recipeTitle = `Receita de Aproveitamento com ${selectedCategory.mostWastedIngredient}`;
                speak(`Sugerindo receita rápida utilizando ${selectedCategory.mostWastedIngredient} da categoria ${selectedCategory.category}.`, { voice: 'Aoede', lang: resolveAutoLocale() });
                onCookRecipe?.(recipeTitle);
              }}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <ChefHat className="w-3.5 h-3.5" />
              <span>Sugerir Receita Rápida ({selectedCategory.mostWastedIngredient})</span>
            </button>
          </div>
        </div>
      )}

      {/* VISUAL REPORT: 'IA DE DESPERDÍCIO' */}
      {report && (
        <div
          id="waste-ai-visual-report-panel"
          className="rounded-3xl p-5 bg-gradient-to-br from-zinc-900 via-zinc-900 to-zinc-950 text-white border border-zinc-800 shadow-xl space-y-5"
        >
          {/* Executive Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="p-2 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/30">
                <Brain className="w-5 h-5" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="font-bold text-base text-white">Relatório Visual da 'IA de Desperdício'</h4>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Diagnóstico Inteligente
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Mapeamento cognitivo de desperdício baseado no seu consumo e hábitos de compras
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 tabular-nums">
              <span className="text-xs text-zinc-400">Economia Projetada:</span>
              <span className="px-3 py-1 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-black shadow-sm">
                +R$ {report.potentialMonthlySavingsReais.toFixed(2).replace('.', ',')} /mês
              </span>
            </div>
          </div>

          {/* Executive Summary */}
          <div className="p-4 rounded-2xl bg-zinc-800/60 border border-zinc-700/60 space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 block">
              Síntese Executiva
            </span>
            <p className="text-xs text-zinc-200 leading-relaxed font-medium">
              {report.executiveSummary}
            </p>
          </div>

          {/* Key Insights Pills */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 block">
              Insights Estratégicos Identificados pela IA:
            </span>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {report.aiKeyInsights.map((insight, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-zinc-800/40 border border-zinc-700/40 flex items-start gap-2.5 text-xs text-zinc-300"
                >
                  <span className="w-5 h-5 rounded-md bg-amber-500/20 text-amber-300 flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span className="leading-snug">{insight}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Tailored Category Strategies & Recipe Pairings */}
          {report.tailoredCategoryStrategies?.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-zinc-800">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 block">
                Planos de Ação e Receitas de Resgate por Categoria:
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {report.tailoredCategoryStrategies.map((strat, idx) => (
                  <div
                    key={strat.category || idx}
                    className="p-3.5 rounded-2xl bg-zinc-800/50 border border-zinc-700/60 space-y-2 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-xs text-white flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          {strat.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        <strong className="text-zinc-300">Causa:</strong> {strat.primaryCause}
                      </p>
                      <p className="text-[11px] text-zinc-300 mt-1">
                        <strong className="text-emerald-400">Preservação:</strong> {strat.preservationTechnique}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-1">
                        <strong className="text-amber-300">Compra:</strong> {strat.smartShoppingTip}
                      </p>
                    </div>

                    {strat.suggestedRecipes?.length > 0 && (
                      <div className="pt-2 border-t border-zinc-700/50 text-[10px]">
                        <span className="text-zinc-400 block mb-1 font-semibold flex items-center gap-1">
                          <Utensils className="w-3 h-3 text-amber-400" />
                          Pratos Rápidos sugeridos:
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {strat.suggestedRecipes.map((r, rIdx) => (
                            <span
                              key={rIdx}
                              onClick={() => onCookRecipe?.(r)}
                              className="px-2 py-0.5 rounded-md bg-zinc-700/60 hover:bg-zinc-600 text-zinc-200 transition cursor-pointer"
                            >
                              {r}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
