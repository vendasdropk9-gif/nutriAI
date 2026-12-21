import { AsyncLocalStorage } from 'node:async_hooks';

export type AiLocale = 'pt-BR' | 'en-US';

const aiLanguageStorage = new AsyncLocalStorage<AiLocale>();

export function normalizeAiLocale(lang?: unknown): AiLocale {
  if (typeof lang === 'string' && lang.trim().toLowerCase().startsWith('en')) {
    return 'en-US';
  }
  return 'pt-BR';
}

export function runWithAiLanguage<T>(lang: unknown, fn: () => Promise<T>): Promise<T> {
  return aiLanguageStorage.run(normalizeAiLocale(lang), fn);
}

export function getActiveAiLanguage(fallback?: string): AiLocale {
  const fromContext = aiLanguageStorage.getStore();
  if (fromContext) return fromContext;
  return normalizeAiLocale(fallback);
}

export function getCentralizedLanguageDirective(lang?: string): string {
  const effective = getActiveAiLanguage(lang);
  if (effective === 'en-US') {
    return [
      'CURRENT_APPLICATION_LANGUAGE: en-US',
      'STRICT LANGUAGE DIRECTIVE: Respond ONLY in fluent, natural American English.',
      'Translate all dish names, recipe titles, ingredients, preparation steps, tips, labels, workout instructions, and explanations into natural English.',
      'Do NOT include Portuguese words or sentences anywhere in your output (except brand/proper names such as NutriAI or Malu).',
      'Keep JSON keys exactly as requested by the schema, translating ONLY human-readable string values.',
    ].join('\n');
  }
  return [
    'CURRENT_APPLICATION_LANGUAGE: pt-BR',
    'DIRETIVA ESTRITA DE IDIOMA: Responda SOMENTE em português brasileiro natural, acolhedor e fluente.',
    'Todos os títulos de pratos, ingredientes, modos de preparo, dicas, rótulos, treinos e explicações devem estar em português.',
    'Mantenha as chaves JSON exatamente como solicitado pelo esquema, traduzindo apenas os valores legíveis.',
  ].join('\n');
}
