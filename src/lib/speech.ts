import { textToSpeech } from './gemini';
import { translateSpeechText } from './speechTranslator';
import avatarGlobalStore from './avatarGlobalState';
import {
  attachAudioLipSync,
  detachAudioLipSync,
  startSpeechUtteranceLipSync,
  detectMaluEmotionFromText
} from './audioLipSync';
import {
  MALU_VOICE_ID,
  MALU_VOICE_ATTR,
  MALU_TTS_NEUTRAL_STYLE_PT,
  MALU_TTS_NEUTRAL_STYLE_EN,
  sanitizeSpeechText,
} from './maluVoice';

export { MALU_VOICE_ID, MALU_VOICE_ATTR };

export interface SpeechOptions {
  voice?: string;
  lang?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  model?: string;
  emotion?: string; instant?: boolean;
  style?: string;
  onEnded?: () => void;
  onError?: (error: any) => void;
}

const VOLUME_STORAGE_KEY = 'nutri_ai_voice_volume';

export const getVoiceVolume = (): number => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return 1.0;
  try {
    const saved = localStorage.getItem(VOLUME_STORAGE_KEY);
    if (saved !== null) {
      const parsed = parseFloat(saved);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 1) {
        return parsed;
      }
    }
  } catch (e) {}
  return 1.0;
};

export const setVoiceVolume = (volume: number): void => {
  const clamped = Math.max(0, Math.min(1, volume));
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, clamped.toString());
    } catch (e) {}
  }
  if (activeAudio) {
    try {
      activeAudio.volume = clamped;
    } catch (e) {}
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app:voice-volume-changed', { detail: clamped }));
  }
};

/**
 * Automatically detects and resolves the active locale based on:
 * 1. Explicitly requested lang parameter
 * 2. Stored user language preference (localStorage / i18n)
 * 3. Browser locale (navigator.language / navigator.languages)
 * 4. Fallback default ('pt-BR')
 */
export const resolveAutoLocale = (requestedLang?: string): string => {
  let raw = '';
  if (requestedLang && requestedLang.trim()) {
    raw = requestedLang.trim();
  }
  if (!raw && typeof window !== 'undefined' && window.location && window.location.search) {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlLang = params.get('lang') || params.get('locale');
      if (urlLang && urlLang.trim()) {
        const cleanUrl = urlLang.trim().toLowerCase();
        if (cleanUrl.startsWith('en')) return 'en-US';
        if (cleanUrl.startsWith('pt') || cleanUrl.startsWith('portug')) return 'pt-BR';
      }
    } catch (e) {}
  }
  if (!raw && typeof localStorage !== 'undefined') {
    try {
      const saved =
        localStorage.getItem('nutriai_language') ||
        localStorage.getItem('i18nextLng') ||
        localStorage.getItem('language');
      if (saved && saved.trim()) {
        raw = saved.trim();
      }
    } catch (e) {}
  }

  if (!raw) return 'pt-BR';
  const clean = raw.toLowerCase();
  if (clean.startsWith('en')) return 'en-US';
  if (clean.startsWith('pt')) return 'pt-BR';
  return 'pt-BR';
};

let activeAudio: HTMLAudioElement | null = null;
let persistentAudioEl: HTMLAudioElement | null = null;
let sharedAudioContext: AudioContext | null = null;
let isPrimingSilentAudio = false;
let currentSpeechId = 0;
const sessionTtsMemoryCache = new Map<string, string>();
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export const getSharedAudioContext = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    try {
      sharedAudioContext = new AudioContextClass();
    } catch {
      return null;
    }
  }
  if (sharedAudioContext.state === 'suspended') {
    sharedAudioContext.resume().catch(() => {});
  }
  return sharedAudioContext;
};

const getOrCreatePersistentAudio = (): HTMLAudioElement | null => {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!persistentAudioEl) {
    persistentAudioEl = new Audio();
    persistentAudioEl.preload = 'auto';
    try {
      (persistentAudioEl as any).playsInline = true;
      persistentAudioEl.setAttribute('playsinline', '');
      persistentAudioEl.setAttribute('webkit-playsinline', '');
    } catch {}
  }
  return persistentAudioEl;
};

// Pre-unlock shared AudioContext + persistent HTMLAudioElement synchronously inside user tap gesture for iOS Safari / Android Chrome
export const unlockAudio = () => {
  try {
    if (typeof window === 'undefined') return;
    getSharedAudioContext();

    const audio = getOrCreatePersistentAudio();
    if (!audio) return;

    // Do not interrupt active Malu speech if already playing real audio
    if (activeAudio === audio && !audio.paused && !isPrimingSilentAudio) {
      return;
    }

    isPrimingSilentAudio = true;
    audio.volume = 0.01;
    audio.src = SILENT_WAV_DATA_URI;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          if (isPrimingSilentAudio && audio.src.startsWith('data:audio/wav;base64,UklGRig')) {
            audio.pause();
            audio.currentTime = 0;
          }
          isPrimingSilentAudio = false;
        })
        .catch(() => {
          isPrimingSilentAudio = false;
        });
    } else {
      isPrimingSilentAudio = false;
    }
  } catch {}
};

/**
 * Instantly interrupts and stops any active speech or audio playback.
 */
export const stopSpeech = () => {
  currentSpeechId++;
  isPrimingSilentAudio = false;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch (e) {}
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio = null;
    } catch (e) {}
  }
  detachAudioLipSync();
  avatarGlobalStore.setSpeaking(false);
};

/**
 * Web Speech API browser-native speech synthesis engine.
 * Kept only for utility callers; Malu primary voice always uses Gemini Aoede TTS.
 */
export const speakWithWebSpeech = (text: string, options?: SpeechOptions): boolean => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text || !text.trim()) {
    options?.onEnded?.();
    return false;
  }

  try {
    stopSpeech();
    currentSpeechId++;
    const speechId = currentSpeechId;

    const trimmedText = text.trim();
    const activeLang = resolveAutoLocale(options?.lang);
    const isPt = activeLang.toLowerCase().startsWith('pt');
    const textToSpeak = isPt ? trimmedText : (translateSpeechText(trimmedText, activeLang) || trimmedText);

    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.lang = activeLang;

    const voices = window.speechSynthesis.getVoices();
    if (voices && voices.length > 0) {
      if (isPt) {
        const femalePt = voices.find(v => (v.lang.toLowerCase().includes('pt') || v.lang.toLowerCase().includes('br')) && /luciana|maria|leticia|fernanda|helena|francisca|female|mulher|google português/i.test(v.name));
        const ptBr = voices.find(v => v.lang.replace('_', '-').toLowerCase() === 'pt-br');
        const anyPt = voices.find(v => v.lang.toLowerCase().startsWith('pt'));
        utterance.voice = femalePt || ptBr || anyPt || null;
      } else {
        const exactMatch = voices.find(v => v.lang.replace('_', '-').toLowerCase() === activeLang.toLowerCase());
        const prefixMatch = voices.find(v => v.lang.toLowerCase().startsWith(activeLang.slice(0, 2).toLowerCase()));
        if (exactMatch) {
          utterance.voice = exactMatch;
        } else if (prefixMatch) {
          utterance.voice = prefixMatch;
        }
      }
    }

    const targetVolume = typeof options?.volume === 'number'
      ? Math.max(0, Math.min(1, options.volume))
      : getVoiceVolume();
    utterance.volume = targetVolume;
    utterance.rate = options?.rate || 1.0;
    utterance.pitch = options?.pitch || 1.0;

    utterance.onend = () => {
      if (speechId === currentSpeechId) {
        options?.onEnded?.();
      }
    };

    utterance.onerror = (e) => {
      console.warn("Web Speech API synthesis error:", e);
      if (speechId === currentSpeechId) {
        if (options?.onError) options.onError(e);
        else options?.onEnded?.();
      }
    };

    startSpeechUtteranceLipSync(utterance);
    window.speechSynthesis.speak(utterance);
    try { window.speechSynthesis.resume(); } catch {}
    setTimeout(() => {
      if (speechId === currentSpeechId) {
        try { window.speechSynthesis.cancel(); } catch {}
        options?.onEnded?.();
      }
    }, Math.min(30000, 4000 + text.length * 140));
    return true;
  } catch (err) {
    detachAudioLipSync();
    console.warn("Web Speech API speak exception:", err);
    if (options?.onError) options.onError(err);
    else options?.onEnded?.();
    return false;
  }
};

/**
 * Centralized Voice Synthesis engine powered exclusively by Gemini Aoede TTS.
 * Automatically resolves locale, synthesizes high-fidelity audio, and reuses the gesture-unlocked HTMLAudioElement.
 */
export const speak = async (text: string, options?: SpeechOptions) => {
  if (!text || !text.trim()) {
    options?.onEnded?.();
    return { method: 'none' as const };
  }

  const trimmedText = text.trim();
  const lower = trimmedText.toLowerCase();

  // Automatic Browser Locale Resolution
  const activeLang = resolveAutoLocale(options?.lang);
  const isPt = activeLang.toLowerCase().startsWith('pt');

  // Translate text to target language if not Portuguese, then sanitize emojis/markdown/stage cues
  const translatedText = isPt ? trimmedText : (translateSpeechText(trimmedText, activeLang) || trimmedText);
  const textToSpeak = sanitizeSpeechText(translatedText);
  if (!textToSpeak) {
    options?.onEnded?.();
    return { method: 'none' as const };
  }

  // Stop any previous speech immediately for instant interruption
  stopSpeech();

  // Resolve and set Malu's visual avatar state (kept visual-only, never passed as TTS acting style)
  const detectedEmotion = (options?.emotion as any) || detectMaluEmotionFromText(textToSpeak);
  avatarGlobalStore.setMaluEmotion(detectedEmotion);

  currentSpeechId++;
  const speechId = currentSpeechId;
  const voiceToUse = MALU_VOICE_ID;
  const neutralStyle = isPt ? MALU_TTS_NEUTRAL_STYLE_PT : MALU_TTS_NEUTRAL_STYLE_EN;

  try {
    let audioUrl: string | null = null;
    const cleanLower = textToSpeak.toLowerCase().replace(/[!.,?]/g, '').trim();
    const memCacheKey = `v7::${activeLang}::${voiceToUse}::${textToSpeak}`;

    // Standalone brand sound audio
    if (isPt && (cleanLower === 'nutri ai' || cleanLower === 'nutriai')) {
      audioUrl = '/audio/nutri_ai_malu.wav';
    } else if (sessionTtsMemoryCache.has(memCacheKey)) {
      audioUrl = sessionTtsMemoryCache.get(memCacheKey)!;
    } else {
      audioUrl = await Promise.race([
        textToSpeech(textToSpeak, activeLang, {
          model: options?.model || 'gemini-3.8-flash-tts',
          voiceName: voiceToUse,
          isElevenLabs: false,
          style: neutralStyle,
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 14000)),
      ]);

      if (audioUrl && textToSpeak.length <= 180) {
        if (sessionTtsMemoryCache.size >= 25) {
          const firstKey = sessionTtsMemoryCache.keys().next().value;
          if (firstKey) sessionTtsMemoryCache.delete(firstKey);
        }
        sessionTtsMemoryCache.set(memCacheKey, audioUrl);
      }
    }

    // Abort if another speech request or stopSpeech arrived in the meantime
    if (speechId !== currentSpeechId) return { method: 'none' as const };

    if (audioUrl) {
      let url = audioUrl;
      const isBase64 = !url.startsWith('data:') && !url.startsWith('blob:') && !url.startsWith('http') && !(url.startsWith('/') && url.length < 200);

      if (isBase64) {
        if (url.startsWith('SUQz') || url.startsWith('//') || url.startsWith('/+')) {
          url = `data:audio/mp3;base64,${url}`;
        } else {
          url = `data:audio/wav;base64,${url}`;
        }
      }

      isPrimingSilentAudio = false;
      const audio = getOrCreatePersistentAudio() || new Audio();
      audio.onended = null;
      audio.onerror = null;
      audio.src = url;
      try { audio.currentTime = 0; } catch {}
      activeAudio = audio;

      const targetVolume = typeof options?.volume === 'number'
        ? Math.max(0, Math.min(1, options.volume))
        : getVoiceVolume();
      audio.volume = targetVolume;

      if (options?.rate) {
        audio.playbackRate = options.rate;
      } else {
        audio.playbackRate = 1;
      }

      let settled = false;
      let safetyTimer: any = null;

      const cleanupWatchers = () => {
        if (safetyTimer) {
          clearTimeout(safetyTimer);
          safetyTimer = null;
        }
        detachAudioLipSync();
        if (activeAudio === audio) {
          activeAudio = null;
        }
        audio.onended = null;
        audio.onerror = null;
      };

      const finishSuccess = () => {
        if (settled || speechId !== currentSpeechId) return;
        settled = true;
        cleanupWatchers();
        options?.onEnded?.();
      };

      const finishError = (err: any) => {
        if (settled || speechId !== currentSpeechId) return;
        settled = true;
        cleanupWatchers();
        if (options?.onError) {
          options.onError(err);
        } else {
          options?.onEnded?.();
        }
      };

      audio.onended = finishSuccess;
      audio.onerror = (e) => {
        console.warn("Gemini Aoede TTS audio playback error:", e);
        finishError(e);
      };

      // Safety timeout in case mobile OS drops 'ended' event
      const estimatedMaxMs = Math.min(45000, Math.max(10000, textToSpeak.length * 140 + 4000));
      safetyTimer = setTimeout(() => {
        finishSuccess();
      }, estimatedMaxMs);

      try {
        attachAudioLipSync(audio);
        await audio.play();
        if (speechId !== currentSpeechId) {
          try { audio.pause(); } catch {}
          cleanupWatchers();
          return { method: 'none' as const };
        }
        return { method: 'gemini' as const, audio };
      } catch (playErr) {
        console.warn("Gemini Aoede audio play blocked or interrupted:", playErr);
        finishError(playErr);
        return { method: 'none' as const };
      }
    } else {
      console.warn("Centralized Gemini Aoede TTS returned no audio");
      if (options?.onError) {
        options.onError("TTS generation failed");
      } else {
        options?.onEnded?.();
      }
      return { method: 'none' as const };
    }
  } catch (error) {
    detachAudioLipSync();
    if (speechId !== currentSpeechId) return { method: 'none' as const };
    console.warn("TTS playback encountered error:", error);
    if (options?.onError) {
      options.onError(error);
    } else {
      options?.onEnded?.();
    }
    return { method: 'none' as const };
  }
};

export const playAudioUrl = async (urlOrBase64: string, options?: SpeechOptions) => {
  if (!urlOrBase64) return null;
  stopSpeech();
  
  try {
    let validUrl = urlOrBase64;
    const isBase64 = !validUrl.startsWith('data:') && !validUrl.startsWith('blob:') && !validUrl.startsWith('http') && !(validUrl.startsWith('/') && validUrl.length < 200);
    
    if (isBase64) {
      if (validUrl.startsWith('SUQz') || validUrl.startsWith('//') || validUrl.startsWith('/+')) {
        validUrl = `data:audio/mp3;base64,${validUrl}`;
      } else {
        validUrl = `data:audio/wav;base64,${validUrl}`;
      }
    }

    const audio = new Audio(validUrl);
    activeAudio = audio;

    const targetVolume = typeof options?.volume === 'number' 
      ? Math.max(0, Math.min(1, options.volume)) 
      : getVoiceVolume();
    audio.volume = targetVolume;
    
    if (options?.rate) {
      audio.playbackRate = options.rate;
    }

    audio.onended = () => {
      detachAudioLipSync();
      if (activeAudio === audio) {
        activeAudio = null;
      }
      options?.onEnded?.();
    };

    audio.onerror = (err) => {
      detachAudioLipSync();
      console.warn("playAudioUrl error:", err);
      if (activeAudio === audio) {
        activeAudio = null;
      }
      options?.onEnded?.();
    };
    
    attachAudioLipSync(audio);
    await audio.play();
    return audio;
  } catch(e) {
    console.error("Failed to play audio url:", e);
    options?.onEnded?.();
    return null;
  }
};
