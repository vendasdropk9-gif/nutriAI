import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  ChefHat,
  Clock,
  Flame,
  Check,
  BookmarkPlus,
  Loader2,
  X,
} from 'lucide-react';
import { Recipe, UserProfile } from '../types';
import {
  analyzeIngredientsPhotoForExclusiveRecipes,
  PhotoExclusiveRecipe,
  PhotoIngredientRecipeAnalysis,
} from '../lib/gemini';
import { playSfx, vibrate } from '../lib/sensory';

interface PhotoIngredientRecipeAnalyzerProps {
  profile: UserProfile | null;
  onSaveRecipe?: (recipe: Recipe) => void;
  onAwardPoints?: (amount: number, reason: string) => void;
  onApplyIngredients?: (ingredients: string[]) => void;
}

const DIETARY_QUICK_TOGGLES = [
  'Vegano',
  'Vegetariano',
  'Sem Glúten',
  'Sem Lactose',
  'Low Carb',
  'Sem Açúcar',
];

export function PhotoIngredientRecipeAnalyzer({
  profile,
  onSaveRecipe,
  onAwardPoints,
  onApplyIngredients,
}: PhotoIngredientRecipeAnalyzerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [extraRestrictions, setExtraRestrictions] = useState<string[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<PhotoIngredientRecipeAnalysis | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedRecipeIds, setSavedRecipeIds] = useState<Record<string, boolean>>({});

  const activeRestrictions = useMemo(
    () => Array.from(new Set([...(profile?.restrictions || []), ...extraRestrictions].filter(Boolean))),
    [profile?.restrictions, extraRestrictions]
  );

  const activeAllergies = useMemo(
    () => (profile?.allergies || []).filter(Boolean),
    [profile?.allergies]
  );

  const handleToggleRestriction = (tag: string) => {
    vibrate(8);
    playSfx('tap');
    setExtraRestrictions((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleFileSelected = async (file?: File) => {
    if (!file) return;
    setErrorMsg(null);
    const mime = file.type || 'image/jpeg';
    setImageMime(mime);

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      setPreviewUrl(dataUrl);
      setImageBase64(dataUrl);
      await runAnalysis(dataUrl, mime);
    };
    reader.readAsDataURL(file);
  };

  const runAnalysis = async (imgData = imageBase64, mime = imageMime) => {
    if (!imgData) return;
    setIsAnalyzing(true);
    setErrorMsg(null);
    vibrate(15);
    playSfx('crystal');
    try {
      const result = await analyzeIngredientsPhotoForExclusiveRecipes(
        imgData,
        mime,
        profile,
        extraRestrictions
      );
      setAnalysis(result);
      if (onApplyIngredients && result.compatibleIngredients.length > 0) {
        onApplyIngredients(result.compatibleIngredients);
      }
      if (onAwardPoints && result.recipes.length > 0) {
        onAwardPoints(15, 'Receitas exclusivas geradas pela análise da foto');
      }
      playSfx('success');
    } catch (err) {
      console.warn('Erro na análise exclusiva por foto:', err);
      setErrorMsg('Não foi possível analisar a foto agora. Tente outra imagem mais nítida.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveSuggestedRecipe = (rec: PhotoExclusiveRecipe) => {
    vibrate(12);
    playSfx('success');
    setSavedRecipeIds((prev) => ({ ...prev, [rec.id]: true }));
    if (onSaveRecipe) {
      onSaveRecipe(rec);
    }
    if (onAwardPoints) {
      onAwardPoints(10, `Receita da foto salva: ${rec.name}`);
    }
  };

  const handleClearImage = () => {
    setPreviewUrl(null);
    setImageBase64(null);
    setAnalysis(null);
    setErrorMsg(null);
  };

  return (
    <section
      id="photo-exclusive-recipe-analyzer"
      data-testid="photo-exclusive-recipe-analyzer"
      className="w-full clay-card p-6 sm:p-8 rounded-[32px] border border-emerald-200/70 dark:border-emerald-900/40 bg-white/85 dark:bg-slate-900/75 shadow-sm space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
            <Camera className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-serif text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-tight">
              Receitas Exclusivas pela Foto dos Ingredientes
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Envie uma foto da bancada ou geladeira: a IA identifica os alimentos e cria pratos saudáveis usando{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">exclusivamente</strong> o que aparece na imagem.
            </p>
          </div>
        </div>
      </div>

      {/* Configured Restrictions & Quick Filters */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-black uppercase tracking-wider text-teal-700 dark:text-teal-400 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            Restrições Alimentares & Alergias Respeitadas
          </span>
          {activeAllergies.length > 0 && (
            <span
              data-testid="photo-analyzer-active-allergies"
              className="text-xs font-bold text-rose-600 dark:text-rose-400"
            >
              Alergias bloqueadas: {activeAllergies.join(', ')}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {DIETARY_QUICK_TOGGLES.map((tag) => {
            const fromProfile = (profile?.restrictions || []).some(
              (r) => r.toLowerCase() === tag.toLowerCase()
            );
            const active = fromProfile || extraRestrictions.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                data-testid={`btn-photo-restriction-${tag}`}
                onClick={() => !fromProfile && handleToggleRestriction(tag)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-all ${
                  active
                    ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                }`}
              >
                {tag}
                {fromProfile ? ' (Perfil)' : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* Upload / Camera Controls + Preview */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        <div className="md:col-span-5 space-y-3">
          {previewUrl ? (
            <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 aspect-[4/3]">
              <img
                src={previewUrl}
                alt="Ingredientes enviados para análise"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={handleClearImage}
                aria-label="Remover foto"
                className="absolute top-2 right-2 p-1.5 rounded-full bg-slate-900/75 text-white hover:bg-rose-600 border-none cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/40 dark:bg-emerald-950/20 p-6 text-center space-y-2 aspect-[4/3] flex flex-col items-center justify-center">
              <Camera className="w-8 h-8 text-emerald-500" />
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Selecione uma foto com os ingredientes disponíveis
              </p>
              <span className="text-[11px] text-slate-400">JPG, PNG ou captura direta da câmera</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing}
              className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer border-none disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Enviar Foto</span>
            </button>

            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={isAnalyzing}
              className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer border-none disabled:opacity-60"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Usar Câmera</span>
            </button>

            <input
              ref={fileInputRef}
              data-testid="input-photo-ingredients-file"
              type="file"
              accept="image/*"
              onChange={(e) => {
                handleFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                handleFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>

          {imageBase64 && (
            <button
              type="button"
              data-testid="btn-reanalyze-photo-ingredients"
              onClick={() => runAnalysis()}
              disabled={isAnalyzing}
              className="w-full py-2.5 rounded-xl bg-teal-50 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Analisando foto e restrições...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Reanalisar Foto com Filtros Atuais</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Results Pane */}
        <div className="md:col-span-7 space-y-4">
          {isAnalyzing && (
            <div className="p-6 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 flex items-center gap-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              <span>Identificando ingredientes da foto e validando contra suas restrições...</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {analysis && !isAnalyzing && (
            <div className="space-y-4" data-testid="photo-analysis-results">
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-2">
                <p className="text-xs sm:text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  {analysis.summaryMessage}
                </p>

                {analysis.compatibleIngredients.length > 0 && (
                  <div className="flex flex-wrap gap-1.5" data-testid="photo-compatible-ingredients">
                    {analysis.compatibleIngredients.map((item) => (
                      <span
                        key={item}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold flex items-center gap-1"
                      >
                        <Check className="w-3 h-3 text-emerald-500" />
                        {item}
                      </span>
                    ))}
                  </div>
                )}

                {analysis.excludedRestrictedIngredients.length > 0 && (
                  <div
                    data-testid="photo-excluded-ingredients"
                    className="pt-2 border-t border-emerald-500/20 space-y-1.5"
                  >
                    <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Itens da foto ignorados por restrições/alergias:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.excludedRestrictedIngredients.map((ex) => (
                        <span
                          key={ex.name}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 text-[11px] font-semibold"
                        >
                          {ex.name} · {ex.reason}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Exclusive Recipes List */}
              {analysis.recipes.length > 0 && (
                <div className="space-y-3" data-testid="photo-exclusive-recipes-list">
                  {analysis.recipes.map((rec) => {
                    const isSaved = Boolean(savedRecipeIds[rec.id]);
                    return (
                      <div
                        key={rec.id}
                        data-testid={`photo-recipe-card-${rec.id}`}
                        className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                              <span className="flex items-center gap-1">
                                <ChefHat className="w-3.5 h-3.5" />
                                100% Ingredientes da Foto
                              </span>
                              <span>·</span>
                              <span className="flex items-center gap-1 tabular-nums">
                                <Clock className="w-3 h-3" /> {rec.prepTime}
                              </span>
                              <span>·</span>
                              <span className="flex items-center gap-1 tabular-nums">
                                <Flame className="w-3 h-3" /> {rec.nutrition.calories} kcal
                              </span>
                            </div>
                            <h4 className="font-serif text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                              {rec.name}
                            </h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {rec.description}
                            </p>
                          </div>

                          <button
                            type="button"
                            data-testid={`btn-save-photo-recipe-${rec.id}`}
                            onClick={() => handleSaveSuggestedRecipe(rec)}
                            disabled={isSaved}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 border transition-all ${
                              isSaved
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {isSaved ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                            <span>{isSaved ? 'Salva' : 'Salvar Receita'}</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div>
                            <p className="font-bold text-slate-700 dark:text-slate-200 mb-1">
                              Ingredientes usados da foto:
                            </p>
                            <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                              {rec.ingredients.map((line, i) => (
                                <li key={i}>{line}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="font-bold text-slate-700 dark:text-slate-200 mb-1">
                              Modo de Preparo:
                            </p>
                            <ol className="list-decimal pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                              {rec.instructions.map((step, i) => (
                                <li key={i}>{step}</li>
                              ))}
                            </ol>
                          </div>
                        </div>

                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/60 dark:border-slate-700/60 tabular-nums">
                          Macros: {rec.nutrition.protein}g proteína · {rec.nutrition.carbs}g carbs · {rec.nutrition.fat}g gorduras
                          {activeRestrictions.length > 0 ? ` · Compatível: ${activeRestrictions.join(', ')}` : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {!analysis && !isAnalyzing && !errorMsg && (
            <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/50 text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
              <p className="font-bold text-slate-700 dark:text-slate-200">Como funciona:</p>
              <p>1. Envie ou fotografe os ingredientes disponíveis na sua cozinha.</p>
              <p>2. A IA identifica os alimentos visíveis e filtra automaticamente o que conflita com suas restrições e alergias.</p>
              <p>3. Você recebe receitas saudáveis prontas usando apenas o que está na foto — sem ingredientes surpresa.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
