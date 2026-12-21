import React, { useState } from 'react';
import { Calendar, TrendingUp, Sparkles, ArrowRight, Target, Clock, ShieldCheck, Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { UserProfile, GoalPrediction } from '../types';
import { generateGoalPrediction } from '../lib/gemini';
import { Skeleton } from './Skeleton';
import { VoicePlayButton } from './VoicePlayButton';
import { resolveAutoLocale } from '../lib/speech';

interface ResultPredictionProps {
  profile: UserProfile | null;
  onUpdatePrediction: (prediction: GoalPrediction) => void;
}

export function ResultPrediction({ profile, onUpdatePrediction }: ResultPredictionProps) {
  const [isCalculating, setIsCalculating] = useState(false);
  const [predictionError, setPredictionError] = useState<string | null>(null);

  const prediction = profile?.prediction;

  const handleCalculate = async () => {
    if (!profile) return;
    
    setIsCalculating(true);
    setPredictionError(null);

    try {
      const result = await generateGoalPrediction(profile);
      if (result) {
        onUpdatePrediction(result);
      } else {
        setPredictionError('Não foi possível gerar a previsão com IA no momento. Tente novamente.');
      }
    } catch (error: any) {
      console.warn(error);
      setPredictionError(error?.message || 'Falha ao comunicar com o serviço de previsão. Tente novamente.');
    } finally {
      setIsCalculating(false);
    }
  };

  if (!profile) return null;

  return (
    <div className="max-w-4xl mx-auto space-y-12 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-20">
      <div className="text-center space-y-4">
        <h2 className="font-serif text-4xl md:text-5xl font-medium tracking-tight text-emerald-700 dark:text-emerald-400">
          Previsão de Resultados
        </h2>
        <p className="font-sans text-slate-500 dark:text-slate-400 max-w-xl mx-auto text-lg leading-relaxed">
          Baseado no seu perfil e hábitos, nossa IA calcula quando você deve atingir seu objetivo principal.
        </p>
      </div>

      {isCalculating && !prediction ? (
        <Skeleton type="card" />
      ) : !prediction ? (
        <div className="clay-card p-8 text-center space-y-8">
            <div className="w-24 h-24 bg-emerald-100 dark:bg-emerald-900/30 rounded-full flex items-center justify-center mx-auto text-emerald-600">
               <TrendingUp className="w-12 h-12" />
            </div>
            <div className="space-y-4">
               <h3 className="font-serif text-3xl font-medium text-slate-800 dark:text-slate-100">Pronta para ver o futuro?</h3>
               <p className="text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                 Vou analisar seus dados e te dar uma data estimada para sua transformação.
               </p>
            </div>
            <button
               onClick={handleCalculate}
               disabled={isCalculating}
               className="px-12 py-5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white rounded-2xl font-bold text-lg shadow-xl shadow-emerald-500/20 transition-all flex items-center justify-center gap-3 mx-auto disabled:opacity-50 cursor-pointer"
            >
               {isCalculating ? (
                 <>
                   <Loader2 className="w-6 h-6 animate-spin" />
                   <span>Gerando previsão com IA...</span>
                 </>
               ) : (
                 <>
                   <Sparkles className="w-6 h-6" />
                   <span>Gerar Previsão Inteligente</span>
                 </>
               )}
            </button>

            {predictionError && (
              <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-300 text-sm font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-3 max-w-lg mx-auto text-left animate-in fade-in">
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
                  <span>{predictionError}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCalculate}
                  disabled={isCalculating}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 transition-all cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isCalculating ? 'animate-spin' : ''}`} />
                  <span>Tentar novamente</span>
                </button>
              </div>
            )}
        </div>
      ) : (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-8 duration-700">
          <div className="grid md:grid-cols-2 gap-8">
             {/* Big Date Card */}
             <div className="bg-slate-900 text-white p-10 rounded-[40px] clay-card shadow-2xl relative overflow-hidden flex flex-col justify-between min-h-[350px]">
                <div className="absolute top-0 right-0 p-8 opacity-10">
                   <Calendar className="w-48 h-48" />
                </div>
                
                <div className="space-y-2 relative z-10">
                   <p className="text-emerald-400 font-bold uppercase tracking-widest text-sm">Data Estimada</p>
                   <h3 className="font-serif text-5xl font-bold">
                      {new Date(prediction.estimatedDate).toLocaleDateString(resolveAutoLocale(), { day: '2-digit', month: 'long', year: 'numeric' })}
                   </h3>
                </div>

                <div className="space-y-6 relative z-10">
                   <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center">
                         <Clock className="w-6 h-6 text-emerald-400" />
                      </div>
                      <div>
                         <p className="text-2xl font-bold">Em {prediction.estimatedDays} dias</p>
                         <p className="text-xs text-slate-400 font-bold uppercase">Contagem Regressiva</p>
                      </div>
                   </div>

                   <button
                      onClick={handleCalculate}
                      disabled={isCalculating}
                      className="flex items-center gap-2 text-emerald-400 text-sm font-bold hover:text-emerald-300 transition-colors cursor-pointer"
                   >
                      {isCalculating ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Recalcular Previsão'}
                      <ArrowRight className="w-4 h-4" />
                   </button>

                   {predictionError && (
                     <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2">
                       <span>{predictionError}</span>
                       <button
                         type="button"
                         onClick={handleCalculate}
                         className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold text-[11px] shrink-0"
                       >
                         Tentar novamente
                       </button>
                     </div>
                   )}
                </div>
             </div>

             {/* Motivation & Confidence Card */}
             <div className="space-y-8">
                <div className="clay-card p-6 shadow-sm relative overflow-hidden space-y-4">
                    {prediction.motivationalMessage && (
                      <VoicePlayButton
                        text={prediction.motivationalMessage}
                        size="lg"
                        title="Ouvir mensagem com a voz da Malu"
                      />
                    )}
                    <div className="space-y-2">
                        <h4 className="font-serif text-2xl text-emerald-800 dark:text-emerald-400 font-medium italic">Mensagem da Nutri IA:</h4>
                        <p className="font-sans text-slate-700 dark:text-slate-300 text-xl leading-relaxed italic">
                            "{prediction.motivationalMessage}"
                        </p>
                    </div>
                </div>

                <div className="clay-card p-6 flex items-center gap-6">
                    <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center shrink-0">
                       <ShieldCheck className="w-8 h-8 text-emerald-600" />
                    </div>
                    <div className="space-y-2 flex-1">
                        <div className="flex justify-between items-center">
                           <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Confiança no Resultado</p>
                           <span className="text-emerald-500 font-bold">{(prediction.confidenceScore * 100).toFixed(0)}%</span>
                        </div>
                        <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                           <div 
                             className="h-full bg-emerald-500 transition-all duration-1000"
                             style={{ width: `${prediction.confidenceScore * 100}%` }}
                           />
                        </div>
                    </div>
                </div>
             </div>
          </div>

          {/* Goal Visualizer */}
          <div className="clay-card p-6 shadow-xl space-y-10">
              <div className="flex items-center gap-3">
                 <Target className="w-6 h-6 text-emerald-500" />
                 <h3 className="font-serif text-2xl font-medium text-slate-800 dark:text-slate-100">Trajeto Final</h3>
              </div>

              <div className="space-y-6">
                {/* Labels of Today and Goal placed above and offset */}
                <div className="flex justify-between items-end border-b border-slate-100 dark:border-slate-800/60 pb-3 font-sans">
                   <div>
                      <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-1 font-sans">Hoje</p>
                      <p className="text-3xl font-serif font-extrabold text-emerald-600 dark:text-emerald-400">{profile.weight} <span className="text-sm font-sans font-medium text-slate-500 dark:text-slate-400 font-sans">kg</span></p>
                   </div>
                   <div className="text-right">
                      <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-1 font-sans">Objetivo</p>
                      <p className="text-3xl font-serif font-extrabold text-purple-600 dark:text-purple-400">{profile.targetWeight} <span className="text-sm font-sans font-medium text-slate-500 dark:text-slate-400 font-sans">kg</span></p>
                   </div>
                </div>

                {/* Progress Visual Track container */}
                <div className="relative pt-8 pb-4 px-2">
                  {/* Track line connector background */}
                  <div className="absolute top-[44px] left-0 right-0 h-3 bg-slate-100 dark:bg-slate-800/80 rounded-full border border-slate-200/40 dark:border-slate-700/40 shadow-inner overflow-hidden">
                     {/* Safe progress fill indicator */}
                     <div 
                       className="h-full bg-gradient-to-r from-emerald-500 via-teal-500 to-purple-500 rounded-full"
                       style={{ width: `${Math.min(Math.max((Math.abs(profile.weight - profile.targetWeight) / 10) * 10, 10), 90)}%` }}
                     />
                  </div>

                  {/* Left node (Start point circle) */}
                  <div className="absolute left-0 top-[40px] w-5 h-5 rounded-full bg-emerald-500 ring-4 ring-emerald-500/20 shadow-md flex items-center justify-center z-10">
                     <div className="w-1.5 h-1.5 rounded-full bg-white" />
                  </div>

                  {/* Right node (End point circle) */}
                  <div className="absolute right-0 top-[40px] w-5 h-5 rounded-full bg-purple-500 ring-4 ring-purple-500/20 shadow-md flex items-center justify-center z-10">
                     <div className="w-1.5 h-1.5 rounded-full bg-white" />
                  </div>

                  {/* Moving Pin Indicator sliding without any text collisions */}
                  <div 
                    className="absolute top-0 transition-all duration-1000 ease-out z-20"
                    style={{ left: `calc(${Math.min(Math.max((Math.abs(profile.weight - profile.targetWeight) / 10) * 10, 10), 90)}% - 20px)` }}
                  >
                     <div className="flex flex-col items-center">
                        <div className="bg-emerald-500 dark:bg-emerald-600 text-[10px] font-bold text-white px-2 py-0.5 rounded-md shadow-md animate-bounce mb-1 tracking-wider whitespace-nowrap font-sans">
                           Rumo ao foco!
                        </div>
                        <div className="w-10 h-10 bg-gradient-to-br from-emerald-400 to-emerald-600 rounded-full flex items-center justify-center shadow-lg border-2 border-white ring-4 ring-emerald-500/10 text-white">
                           <Sparkles className="w-4 h-4" />
                        </div>
                     </div>
                  </div>
                </div>
              </div>

              <div className="p-6 bg-amber-50 dark:bg-amber-900/10 rounded-2xl border border-amber-100 dark:border-amber-800/30 flex items-start gap-4">
                 <Info className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
                 <p className="text-sm text-amber-800 dark:text-amber-200 leading-relaxed font-sans">
                    <strong>Importante:</strong> Esta previsão é baseada em modelos matemáticos de perda/ganho de peso saudável. Resultados reais podem variar dependendo da sua consistência e metabolismo. Mantenha seus registros atualizados para maior precisão!
                 </p>
              </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Info({ className }: { className?: string }) {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>
    );
}
