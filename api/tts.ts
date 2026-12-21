import { getGeminiApiKey, textToSpeech } from '../src/lib/tts.server.js';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '5mb',
    },
  },
};

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,POST');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ audio: null, audioBase64: null, success: false, error: 'Corpo JSON inválido.' });
      }
    }

    const { text, language, model, voiceName, emotion, style } = body || {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ audio: null, audioBase64: null, success: false, error: 'Nenhum texto informado.' });
    }

    if (!getGeminiApiKey()) {
      return res.status(503).json({
        audio: null,
        audioBase64: null,
        success: false,
        code: 'GEMINI_API_KEY_MISSING',
        error: 'GEMINI_API_KEY não configurada no servidor.',
      });
    }

    const reqLang = String(language || req.headers?.['x-app-language'] || 'pt-BR');
    const audio = await textToSpeech(text, reqLang, {
      model: model || 'gemini-3.8-flash-tts',
      voiceName: voiceName || 'Aoede',
      emotion,
      style,
    });
    return res.status(200).json({
      audio: audio || null,
      audioBase64: audio || null,
      success: Boolean(audio),
    });
  } catch (err: any) {
    console.error('Erro no TTS Serverless handler:', err);
    return res.status(200).json({
      audio: null,
      audioBase64: null,
      success: false,
      error: err?.message || 'Erro ao gerar áudio.',
    });
  }
}

