import { handleKiwifyWebhookRequest } from '../src/lib/kiwifyWebhook.server.js';

const MAX_RAW_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

export const config = {
  api: {
    bodyParser: false,
  },
};

class PayloadTooLargeError extends Error {
  constructor() {
    super('payload_too_large');
    this.name = 'PayloadTooLargeError';
  }
}

function summarizeError(err: unknown): { name: string; code?: string | number } {
  if (!err || typeof err !== 'object') {
    return { name: typeof err };
  }
  const e = err as { name?: unknown; code?: unknown };
  const name = typeof e.name === 'string' && e.name.trim() ? e.name.trim() : 'Error';
  if (typeof e.code === 'string' || typeof e.code === 'number') {
    return { name, code: e.code };
  }
  return { name };
}

function extractSignatureQuery(req: any): string | undefined {
  const fromQuery = req?.query?.signature;
  if (typeof fromQuery === 'string') {
    return fromQuery;
  }
  if (Array.isArray(fromQuery)) {
    return undefined;
  }

  const rawUrl = typeof req?.url === 'string' ? req.url : '';
  if (!rawUrl) return undefined;

  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const values = parsed.searchParams.getAll('signature');
    return values.length === 1 ? values[0] : undefined;
  } catch {
    return undefined;
  }
}

async function readRawBody(req: any): Promise<Buffer> {
  if (Buffer.isBuffer(req?.body)) {
    if (req.body.length > MAX_RAW_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    return req.body;
  }
  if (req?.body instanceof Uint8Array) {
    if (req.body.byteLength > MAX_RAW_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    return Buffer.from(req.body);
  }
  if (typeof req?.body === 'string') {
    const buf = Buffer.from(req.body, 'utf8');
    if (buf.length > MAX_RAW_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    return buf;
  }
  if (req?.readableEnded) {
    return Buffer.alloc(0);
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  if (req && typeof req[Symbol.asyncIterator] === 'function') {
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk)
        ? chunk
        : chunk instanceof Uint8Array
        ? Buffer.from(chunk)
        : Buffer.from(String(chunk), 'utf8');
      totalBytes += buf.length;
      if (totalBytes > MAX_RAW_BODY_BYTES) {
        throw new PayloadTooLargeError();
      }
      chunks.push(buf);
    }
    return Buffer.concat(chunks);
  }

  return Buffer.alloc(0);
}

export default async function handler(req: any, res: any) {
  try {
    const method = typeof req?.method === 'string' ? req.method.toUpperCase() : '';
    if (method !== 'POST') {
      res.setHeader?.('Allow', 'POST');
      return res.status(405).json({ error: 'Método não permitido. Use POST.' });
    }

    let rawBody: Buffer;
    try {
      rawBody = await readRawBody(req);
    } catch (err: unknown) {
      if (err instanceof PayloadTooLargeError) {
        return res.status(413).json({ error: 'Corpo da requisição excede o limite permitido.' });
      }
      console.error('[Kiwify Webhook] Erro ao ler corpo bruto.', summarizeError(err));
      return res.status(400).json({ error: 'Não foi possível ler o corpo da requisição.' });
    }

    const signatureQuery = extractSignatureQuery(req);
    const result = await handleKiwifyWebhookRequest({
      rawBody,
      signatureQuery,
    });

    return res.status(result.statusCode).json(result.body);
  } catch (err: unknown) {
    console.error('[Kiwify Webhook] Erro não esperado na função serverless.', summarizeError(err));
    return res.status(500).json({ error: 'Erro interno ao processar webhook da Kiwify.' });
  }
}
