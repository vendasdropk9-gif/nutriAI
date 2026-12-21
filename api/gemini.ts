import * as geminiServer from '../src/lib/gemini.server.js';
import { runWithAiLanguage } from '../src/lib/aiLanguage.server.js';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '50mb',
    },
  },
};

export default async function handler(req: any, res: any) {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, X-App-Language'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido. Use POST.' });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ error: 'Corpo JSON inválido.', fallback: true });
      }
    }

    const { functionName, args, language } = body || {};
    const reqLang = language || req.headers?.['x-app-language'] || 'pt-BR';

    if (!functionName || typeof functionName !== 'string') {
      return res.status(400).json({ error: 'Nome de função Gemini inválido ou ausente.' });
    }

    const func = (geminiServer as any)[functionName];
    if (!func || typeof func !== 'function') {
      return res.status(404).json({ error: `Função '${functionName}' não localizada no backend do Gemini.` });
    }

    if (!geminiServer.getGeminiApiKey()) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY não configurada no servidor.',
        code: 'GEMINI_API_KEY_MISSING',
        fallback: true,
      });
    }

    const explicitReqLang = language || req.headers?.['x-app-language'];
    const finalArgs = (args || []).map((arg: any) => {
      if (arg && typeof arg === 'object' && !Array.isArray(arg) && ('goals' in arg || 'restrictions' in arg || 'name' in arg || 'bodyType' in arg || 'language' in arg)) {
        return {
          ...arg,
          language: explicitReqLang || arg.language || reqLang,
        };
      }
      return arg;
    });

    const result = await runWithAiLanguage(reqLang, () => func(...finalArgs));
    return res.status(200).json(result !== undefined ? result : null);
  } catch (err: any) {
    console.error('Erro na execução da API Gemini Serverless Function:', err);
    return res.status(200).json({
      error: err?.message || 'Erro interno ao processar a requisição no servidor.',
      fallback: true
    });
  }
}
