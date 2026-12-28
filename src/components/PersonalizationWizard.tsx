import React, { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { UserProfile } from "../types";
import {
  Brain,
  CheckCircle2,
  Activity,
  Clock,
  Heart,
  Sparkles,
  ChevronLeft,
  Zap,
  AlertCircle,
  Loader2,
  RefreshCw,
  ArrowRight,
} from "lucide-react";
import { useLanguage } from "../contexts/LanguageContext";
import { localizeBodyType, localizeMetabolism } from "../lib/i18nHelpers";

interface PersonalizationWizardProps {
  profile: UserProfile | null;
  onComplete: (data: Partial<UserProfile>, options?: { skipAi?: boolean }) => Promise<void> | void;
}

export function PersonalizationWizard({ profile, onComplete }: PersonalizationWizardProps) {
  const { language } = useLanguage();
  const isEn = Boolean(language?.toLowerCase().startsWith("en"));
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    bodyType: profile?.bodyType || "",
    metabolism: profile?.metabolism || "",
    routine: profile?.routine || "",
    restrictions: profile?.restrictions?.join(", ") || "",
  });
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const updateForm = (key: string, value: string) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
    if (validationError) setValidationError(null);
    if (submitError) setSubmitError(null);
  };

  const handleNext = () => {
    setValidationError(null);
    if (step === 1 && !formData.bodyType) {
      setValidationError(isEn ? "Select your body type to continue." : "Selecione seu tipo de corpo para continuar.");
      return;
    }
    if (step === 2 && !formData.metabolism) {
      setValidationError(isEn ? "Select how your metabolism works to continue." : "Selecione como funciona o seu metabolismo para continuar.");
      return;
    }
    setStep((s) => Math.min(4, s + 1));
  };

  const handleBack = () => {
    setValidationError(null);
    setSubmitError(null);
    setStep((s) => Math.max(1, s - 1));
  };

  const buildPayload = (): Partial<UserProfile> => ({
    bodyType: formData.bodyType as any,
    metabolism: formData.metabolism as any,
    routine: formData.routine.trim(),
    restrictions: formData.restrictions
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean),
    personalizationCompleted: true,
  });

  const handleFinish = async (skipAi: boolean = false) => {
    if (isSubmitting) return;
    setValidationError(null);
    setSubmitError(null);
    if (!formData.bodyType || !formData.metabolism) {
      setValidationError(
        isEn
          ? "Select your body type and metabolism before continuing."
          : "Selecione seu tipo de corpo e metabolismo antes de continuar."
      );
      return;
    }
    setIsSubmitting(true);

    const payload = buildPayload();

    try {
      const timeoutMs = skipAi ? 5000 : 18000;
      await Promise.race([
        Promise.resolve(onComplete(payload, { skipAi })),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error(isEn ? "Generation took longer than expected." : "A geração demorou mais que o esperado.")),
            timeoutMs
          )
        ),
      ]);
      setStep(5);
    } catch (err: any) {
      setSubmitError(
        err?.message ||
          (isEn
            ? "Could not generate the plan with AI right now. You can try again or continue without generating now."
            : "Não foi possível gerar o plano com a IA agora. Você pode tentar de novo ou continuar sem gerar agora.")
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full min-h-[75dvh] flex flex-col items-center justify-between px-4 py-6 md:py-10 pb-[calc(6rem+env(safe-area-inset-bottom))] bg-white dark:bg-slate-900 shadow-xl border border-slate-100 dark:border-slate-800 rounded-[32px] sm:rounded-[40px] my-4 sm:my-8 relative z-20">
      <div className="w-full max-w-lg mb-6 flex flex-col items-center justify-center gap-3 text-center mt-2">
        <div className="flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shadow-sm">
          <Brain className="w-8 h-8 sm:w-10 sm:h-10" />
        </div>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
          {isEn ? "Your personalized plan" : "Seu plano personalizado"}
        </h1>
        <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 font-medium max-w-md mx-auto leading-relaxed">
          {isEn
            ? "Set up in a few steps to calibrate your nutrition and workouts. You can skip optional fields anytime."
            : "Configure em poucos passos para calibrar sua nutrição e treino. Você pode pular textos opcionais a qualquer momento."}
        </p>
      </div>

      <div className="w-full max-w-lg relative flex-1 flex flex-col justify-center">
        <AnimatePresence mode="wait">
          {step === 1 && (
            <motion.div
              key="step1"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="bg-white dark:bg-slate-900 rounded-[28px] p-5 sm:p-7 shadow-xl border border-slate-200 dark:border-slate-800"
            >
              <div className="flex flex-col items-center justify-center text-center gap-2 mb-5">
                <div className="p-2.5 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 rounded-2xl">
                  <Activity className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {isEn ? "What is your body type?" : "Qual seu tipo de corpo?"}
                </h2>
              </div>

              <div className="grid gap-3 mb-4">
                {["Ectomorfo", "Mesomorfo", "Endomorfo"].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      updateForm("bodyType", type);
                      setStep(2);
                    }}
                    className={`p-4 rounded-2xl border-2 text-center transition-all cursor-pointer ${
                      formData.bodyType === type
                        ? "border-emerald-500 bg-emerald-50/80 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 shadow-sm"
                        : "border-slate-100 dark:border-slate-800 hover:border-emerald-200 dark:hover:border-emerald-800 text-slate-600 dark:text-slate-300 bg-slate-50/50 dark:bg-slate-900/50"
                    }`}
                  >
                    <div className="font-bold text-base">{localizeBodyType(type, isEn)}</div>
                    <div className="text-xs mt-1 opacity-75 leading-relaxed">
                      {type === "Ectomorfo" && (isEn ? "Lean build, difficulty gaining muscle weight." : "Magro, dificuldade em ganhar peso muscular.")}
                      {type === "Mesomorfo" && (isEn ? "Athletic build, gains muscle and loses fat easily." : "Atlético, facilidade em ganhar massa e perder gordura.")}
                      {type === "Endomorfo" && (isEn ? "Broader frame, tends to store fat more easily." : "Estrutura mais larga, tendência a acumular gordura.")}
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step2"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="bg-white dark:bg-slate-900 rounded-[28px] p-5 sm:p-7 shadow-xl border border-slate-200 dark:border-slate-800"
            >
              <div className="flex flex-col items-center justify-center text-center gap-2 mb-5">
                <div className="p-2.5 bg-amber-50 dark:bg-amber-900/30 text-amber-600 rounded-2xl">
                  <Zap className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {isEn ? "How is your metabolism?" : "Como é o seu metabolismo?"}
                </h2>
              </div>

              <div className="grid gap-3 mb-4">
                {["Lento", "Moderado", "Acelerado"].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      updateForm("metabolism", type);
                      setStep(3);
                    }}
                    className={`p-4 rounded-2xl border-2 text-center transition-all cursor-pointer ${
                      formData.metabolism === type
                        ? "border-emerald-500 bg-emerald-50/80 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 shadow-sm"
                        : "border-slate-100 dark:border-slate-800 hover:border-emerald-200 dark:hover:border-emerald-800 text-slate-600 dark:text-slate-300 bg-slate-50/50 dark:bg-slate-900/50"
                    }`}
                  >
                    <div className="font-bold text-base">{localizeMetabolism(type, isEn)}</div>
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step3"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="bg-white dark:bg-slate-900 rounded-[28px] p-5 sm:p-7 shadow-xl border border-slate-200 dark:border-slate-800"
            >
              <div className="flex flex-col items-center justify-center text-center gap-2 mb-5">
                <div className="p-2.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 rounded-2xl">
                  <Clock className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {isEn ? "What is your real daily routine?" : "Qual a sua rotina real?"}{" "}
                  <span className="text-xs font-semibold text-slate-400">{isEn ? "(optional)" : "(opcional)"}</span>
                </h2>
              </div>

              <div className="space-y-3">
                <textarea
                  value={formData.routine}
                  onChange={(e) => updateForm("routine", e.target.value)}
                  placeholder={isEn ? "E.g., Work 8 AM to 6 PM, lift weights at 6 AM, 30-min lunch break." : "Ex: Trabalho das 8h às 18h, treino musculação às 6h, almoço em 30 min."}
                  className="w-full p-4 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 focus:border-emerald-500 outline-none transition-colors min-h-[120px] resize-none text-slate-700 dark:text-slate-200 text-sm"
                />
                <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                  {isEn ? (
                    <>If you prefer, tap <strong>Skip</strong> or <strong>Next</strong> without filling it in now.</>
                  ) : (
                    <>Se preferir, toque em <strong>Pular</strong> ou <strong>Próximo</strong> sem preencher agora.</>
                  )}
                </p>
              </div>
            </motion.div>
          )}

          {step === 4 && (
            <motion.div
              key="step4"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="bg-white dark:bg-slate-900 rounded-[28px] p-5 sm:p-7 shadow-xl border border-slate-200 dark:border-slate-800"
            >
              <div className="flex flex-col items-center justify-center text-center gap-2 mb-5">
                <div className="p-2.5 bg-rose-50 dark:bg-rose-900/30 text-rose-600 rounded-2xl">
                  <Heart className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {isEn ? "Preferences & Restrictions" : "Preferências e Restrições"}{" "}
                  <span className="text-xs font-semibold text-slate-400">{isEn ? "(optional)" : "(opcional)"}</span>
                </h2>
              </div>

              <div className="space-y-4">
                <textarea
                  value={formData.restrictions}
                  onChange={(e) => updateForm("restrictions", e.target.value)}
                  placeholder={isEn ? "E.g., Lactose intolerant, dislike fish, prefer chicken." : "Ex: Intolerante a lactose, não gosto de peixe, prefiro frango."}
                  className="w-full p-4 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 focus:border-emerald-500 outline-none transition-colors min-h-[120px] resize-none text-slate-700 dark:text-slate-200 text-sm"
                />

                {submitError && (
                  <div
                    role="alert"
                    className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs sm:text-sm space-y-3"
                  >
                    <div className="flex items-start gap-2 font-semibold">
                      <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>{submitError}</span>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        onClick={() => handleFinish(false)}
                        disabled={isSubmitting}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{isEn ? "Try again" : "Tentar de novo"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFinish(true)}
                        disabled={isSubmitting}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs cursor-pointer"
                      >
                        {isEn ? "Continue without generating now" : "Continuar sem gerar agora"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {step === 5 && (
            <motion.div
              key="step5"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-gradient-to-br from-emerald-500 to-teal-600 rounded-[28px] p-7 sm:p-10 shadow-2xl text-white text-center space-y-6"
            >
              <div className="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center mx-auto backdrop-blur-md shadow-inner">
                <CheckCircle2 className="w-10 h-10 text-white" />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-black mb-2">
                  {isEn ? "Plan created successfully 💚" : "Plano criado com sucesso 💚"}
                </h2>
                <p className="text-emerald-50 font-medium text-sm sm:text-base leading-relaxed">
                  {isEn
                    ? "Your profile has been calibrated and your goals are ready to use on NutriAI."
                    : "Seu perfil foi calibrado e suas metas já estão prontas para uso no NutriAI."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleFinish(true)}
                className="w-full py-4 rounded-2xl bg-white text-emerald-700 font-black uppercase tracking-wider text-xs sm:text-sm shadow-lg hover:bg-emerald-50 transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <span>{isEn ? "Go to app" : "Ir para o aplicativo"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {validationError && step < 5 && (
          <div
            role="alert"
            className="mt-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {step < 5 && (
          <div className="mt-5 flex justify-center gap-2">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className={`h-2 rounded-full transition-all duration-500 ${
                  step >= i ? "w-8 bg-emerald-500" : "w-2 bg-slate-200 dark:bg-slate-800"
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Sticky Bottom Action Bar (always visible above mobile bottom nav & keyboard) */}
      {step < 5 && (
        <div className="sticky bottom-2 z-30 w-full max-w-lg mt-6 p-3 rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-lg flex flex-wrap items-center justify-between gap-2">
          {step > 1 ? (
            <button
              type="button"
              onClick={handleBack}
              disabled={isSubmitting}
              className="px-4 py-3 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 text-xs sm:text-sm font-bold cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{isEn ? "Back" : "Voltar"}</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2 flex-1 justify-end">
            {(step === 3 || step === 4) && (
              <button
                type="button"
                onClick={() => {
                  if (step === 3) {
                    setStep(4);
                  } else {
                    handleFinish(true);
                  }
                }}
                disabled={isSubmitting}
                className="px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs sm:text-sm font-bold cursor-pointer"
              >
                {step === 4
                  ? (isEn ? "Continue without generating now" : "Continuar sem gerar agora")
                  : (isEn ? "Skip" : "Pular")}
              </button>
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={handleNext}
                className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer flex items-center gap-1.5"
              >
                <span>{isEn ? "Next" : "Próximo"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleFinish(false)}
                disabled={isSubmitting}
                className="px-5 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-xs sm:text-sm uppercase tracking-wider shadow-xl shadow-emerald-500/20 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-75"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isEn ? "Generating..." : "Gerando..."}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{isEn ? "Generate My Plan" : "Gerar Meu Plano"}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

