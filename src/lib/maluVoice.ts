export const MALU_VOICE_ID = 'Aoede' as const;

export const MALU_VOICE_ATTR = {
  'data-malu-voice-id': MALU_VOICE_ID,
} as const;

export const MALU_TTS_NEUTRAL_STYLE_PT =
  'Fale em português brasileiro com voz feminina natural, calma, clara e acolhedora, sem risadas, sem suspiros, sem encenação e sem efeitos.';

export const MALU_TTS_NEUTRAL_STYLE_EN =
  'Speak naturally, calmly, and clearly in a steady warm female voice, with no laughter, no sighs, no acting, and no sound effects.';

const PLACEHOLDER_OR_GENERIC_NAMES = new Set([
  'usuario',
  'usuário',
  'user',
  'nutriai',
  'nutri',
  'admin',
  'administrador',
  'cliente',
  'visitante',
  'guest',
  'convidado',
  'convidada',
  'demo',
  'anon',
  'anonimo',
  'anônimo',
  'test',
  'teste',
  'amigo',
  'amiga',
  'amigo(a)',
  'semnome',
  'noname',
  'unknown',
  'null',
  'undefined',
]);

const VALID_THREE_CONSONANT_CLUSTERS =
  /^(str|spr|scr|sch|chr|ntr|ndr|mpl|mbr|lch|nch|rth|nth|sth|tch|ght|ckl|ngl|nfr|nst|nsp|ncl|ncr|lfr|lbr|rbr|rtr|ndr|mph|rph)$/i;

/**
 * Validates whether a user profile name looks like a real human first name.
 * Rejects emails, usernames, IDs, digits, symbols, and keyboard-mash consonant runs (e.g. "variasjjafk").
 */
export function sanitizeValidFirstName(rawName?: string | null, email?: string | null): string | null {
  const trimmed = String(rawName || '').trim();
  if (!trimmed) return null;

  // Reject entire string if it looks like an email, handle, or ID
  if (/[@\d_/#$%^&*+=~`|\\<>[\]{}]/.test(trimmed)) {
    return null;
  }

  const firstToken = trimmed.split(/\s+/)[0]?.trim() || '';
  if (!firstToken) return null;

  // Must be strictly letters only (2..20 chars, supporting Latin accents)
  if (!/^[\p{L}]{2,20}$/u.test(firstToken)) {
    return null;
  }

  const lower = firstToken.toLowerCase();
  const normalizedAscii = lower.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  if (PLACEHOLDER_OR_GENERIC_NAMES.has(lower) || PLACEHOLDER_OR_GENERIC_NAMES.has(normalizedAscii)) {
    return null;
  }

  // Reject if identical to email local-part when email looks like an arbitrary handle (digits, symbols, or long mashed lowercase)
  const emailLocal = String(email || '').split('@')[0]?.trim().toLowerCase() || '';
  if (emailLocal && lower === emailLocal) {
    if (trimmed === firstToken && (normalizedAscii.length > 9 || /[^a-z]/i.test(emailLocal))) {
      return null;
    }
  }

  // Reject 3+ repeated identical letters (e.g. "aaa", "jjj") or unnatural double consonants
  if (/(.)\1\1/iu.test(normalizedAscii) || /(jj|kk|qq|vv|ww|xx|zz)/iu.test(normalizedAscii)) {
    return null;
  }

  // Must contain at least one vowel and reasonable vowel ratio (>= 25%)
  const vowelMatches = normalizedAscii.match(/[aeiouy]/gi) || [];
  if (vowelMatches.length === 0 || vowelMatches.length / normalizedAscii.length < 0.25) {
    return null;
  }

  // Reject 4+ consecutive consonants anywhere
  if (/[bcdfghjklmnpqrstvwxyz]{4,}/i.test(normalizedAscii)) {
    return null;
  }

  // Check any 3-consonant sequence against valid phonetic clusters (blocks e.g. "sjj" in "variasjjafk")
  const threeConsonantMatches = normalizedAscii.match(/[bcdfghjklmnpqrstvwxyz]{3}/gi) || [];
  for (const cluster of threeConsonantMatches) {
    if (!VALID_THREE_CONSONANT_CLUSTERS.test(cluster)) {
      return null;
    }
  }

  // Reject unusual trailing consonant pairs at word end (e.g. "fk", "jk", "xq")
  if (/[bcdfghjklmnpqrstvwxyz]{2}$/i.test(normalizedAscii)) {
    const ending = normalizedAscii.slice(-2);
    const validEndings = new Set([
      'ch', 'sh', 'th', 'ph', 'ck', 'ng', 'nk', 'nd', 'nt', 'rd', 'rt', 'rk', 'rn', 'rm', 'rl',
      'ld', 'lf', 'lk', 'lm', 'lp', 'lt', 'st', 'sk', 'sp', 'ft', 'ct', 'pt', 'ns', 'rs', 'ls',
      'ss', 'll', 'tt', 'nn', 'ff', 'dd', 'zz'
    ]);
    if (!validEndings.has(ending)) {
      return null;
    }
  }

  return firstToken.charAt(0).toUpperCase() + firstToken.slice(1);
}

/**
 * Strips emojis, pictographs, variation selectors, markdown, URLs, and acting stage cues
 * so Gemini TTS never laughs, sighs, or vocalizes symbols.
 */
export function sanitizeSpeechText(raw: string): string {
  if (!raw) return '';
  let clean = String(raw)
    // Remove URLs
    .replace(/https?:\/\/\S+/gi, ' ')
    // Remove bracketed/parenthetical acting directions like [risos], (risada), [laughs], [sighs]
    .replace(/\[(?:risos?|risadas?|risadinhas?|laughs?|laughter|giggles?|chuckles?|sighs?|suspiros?|efeito[^\]]*|sfx[^\]]*)\]/gi, ' ')
    .replace(/\((?:risos?|risadas?|risadinhas?|laughs?|laughter|giggles?|chuckles?|sighs?|suspiros?)\)/gi, ' ')
    // Remove standalone laugh tokens (haha, hehe, hihi, kkk, rsrs)
    .replace(/\b(?:ha){2,}\b|\b(?:he){2,}\b|\b(?:hi){2,}\b|\b(?:k){3,}\b|\b(?:rs){2,}\b/gi, ' ')
    // Ensure old assistant name never leaks into spoken audio
    .replace(/\bMalu\b/gi, 'Nuci')
    // Remove markdown formatting tokens
    .replace(/[*#_~`>[\](){}]/g, ' ')
    // Remove all Unicode emojis, pictographs, dingbats, variation selectors, and ZWJ
    .replace(/[\p{Extended_Pictographic}\uFE0E\uFE0F\u200D\u200B\u20E3]/gu, '')
    .replace(
      /[\u{1F000}-\u{1FAFF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/gu,
      ''
    )
    // Avoid excessive exclamation/question chains that induce overly theatrical TTS inflection
    .replace(/([!?]){2,}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  // Remove stray punctuation left right before punctuation
  clean = clean.replace(/\s+([,.;!?])/g, '$1').trim();
  return clean;
}
