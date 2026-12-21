import { GoogleGenAI, Type, Schema } from "@google/genai";
import { UserProfile } from "../types.js";
import { getGeminiApiKey } from "./gemini.server.js";
import { formatHealthFocusPromptContext } from "./healthFocusEngine.js";
import { getActiveAiLanguage, getCentralizedLanguageDirective } from "./aiLanguage.server.js";

export const generateNutritionalTip = async (profile: UserProfile | null, language?: string): Promise<string> => {
  const effectiveLang = getActiveAiLanguage(language);
  const isEn = effectiveLang === "en-US";
  const fallbackTip = isEn
    ? "Mindful eating improves digestion and helps your body absorb nutrients more effectively!"
    : "Comer conscientemente melhora a digestão e ajuda seu corpo a absorver melhor os nutrientes!";

  const ai = new GoogleGenAI({
    apiKey: getGeminiApiKey(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });

  const prompt = isEn
    ? `${getCentralizedLanguageDirective(effectiveLang)}
You are a nutritionist specialized in food science.
Provide a short, fascinating, science-based fact about eating habits relevant to the user's profile.
User Profile:
Goal: ${profile?.goals || "Health"}
Lifestyle: ${profile?.activityLevel || "Moderate"}
Restrictions: ${profile?.restrictions?.join(', ') || "None"}${formatHealthFocusPromptContext(profile)}

The fact must be at most 2 sentences long, written in natural American English, motivating and informative.
Respond ONLY with the text of the fact.`
    : `${getCentralizedLanguageDirective(effectiveLang)}
Você é um nutricionista especialista em ciência dos alimentos.
Forneça uma curiosidade curta, fascinante e baseada em ciência sobre hábitos alimentares que seja relevante para o perfil do usuário.
Perfil do Usuário:
Objetivo: ${profile?.goals || "Saúde"}
Estilo de vida: ${profile?.activityLevel || "Moderado"}
Restrições: ${profile?.restrictions?.join(', ') || "Nenhuma"}${formatHealthFocusPromptContext(profile)}

A curiosidade deve ter no máximo 2 frases e ser escrita em português brasileiro, motivadora e informativa.
Responda APENAS com o texto da curiosidade.`;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.8-flash",
      contents: prompt,
      config: {
        temperature: 0.8,
      },
    });

    return response.text || fallbackTip;
  } catch (error: any) {
    if (error?.status === 429 || error?.message?.includes("RESOURCE_EXHAUSTED")) {
      console.warn("Dica nutricional: Cota gratuita do Gemini atingida. Usando fallback.");
    } else {
      console.error("Erro ao gerar dica nutricional:", error);
    }
    return fallbackTip;
  }
};
