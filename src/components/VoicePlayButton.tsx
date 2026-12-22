import React, { useState, useEffect } from 'react';
import { Play, Volume2, Loader2 } from 'lucide-react';
import { speak, stopSpeech } from '../lib/speech';
import { MALU_VOICE_ID } from '../lib/maluVoice';
import { playSfx, vibrate } from '../lib/sensory';
import { useLanguage } from '../contexts/LanguageContext';
import { translateSpeechText } from '../lib/speechTranslator';

interface VoicePlayButtonProps {
  text: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  title?: string;
  lang?: string;
  onPlayStart?: () => void;
  onPlayEnd?: () => void;
}

export function VoicePlayButton({
  text,
  size = 'md',
  className = '',
  title,
  lang,
  onPlayStart,
  onPlayEnd,
}: VoicePlayButtonProps) {
  const { language } = useLanguage();
  const isEn = language?.startsWith('en');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const defaultTitle = isEn ? "Listen with Malu's voice" : 'Ouvir com a voz da Malu';
  const effectiveTitle = title && title !== 'Ouvir com a voz da Malu' ? title : defaultTitle;

  const activeLang =
    lang ||
    language ||
    (typeof window !== 'undefined' && window.location?.search
      ? new URLSearchParams(window.location.search).get('lang')
      : null) ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('nutriai_language') : null) ||
    'pt-BR';

  useEffect(() => {
    return () => {
      // Cleanup on unmount
      if (isPlaying) {
        stopSpeech();
      }
    };
  }, [isPlaying]);

  const handleToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();

    if (isPlaying) {
      stopSpeech();
      setIsPlaying(false);
      setIsLoading(false);
      onPlayEnd?.();
      playSfx('tap');
      vibrate(10);
      return;
    }

    if (!text || !text.trim()) return;

    setIsLoading(true);
    playSfx('tap');
    vibrate(15);
    onPlayStart?.();

    try {
      setIsPlaying(true);
      const textToSpeak = translateSpeechText(text, activeLang);
      await speak(textToSpeak, {
        voice: MALU_VOICE_ID,
        lang: activeLang,
        onEnded: () => {
          setIsPlaying(false);
          setIsLoading(false);
          onPlayEnd?.();
        },
        onError: () => {
          setIsPlaying(false);
          setIsLoading(false);
          onPlayEnd?.();
        },
      });
    } catch (err) {
      console.warn('Voice play error:', err);
      setIsPlaying(false);
      onPlayEnd?.();
    } finally {
      setIsLoading(false);
    }
  };

  const sizeClasses = {
    sm: 'w-9 h-9 text-xs',
    md: 'w-12 h-12 text-sm',
    lg: 'w-14 h-14 text-base',
  }[size];

  const iconSizes = {
    sm: 'w-4 h-4',
    md: 'w-5 h-5',
    lg: 'w-6 h-6',
  }[size];

  return (
    <button
      type="button"
      data-malu-voice-id={MALU_VOICE_ID}
      onClick={handleToggle}
      title={isPlaying ? (isEn ? 'Pause playback' : 'Pausar reprodução') : effectiveTitle}
      aria-label={effectiveTitle}
      className={`relative shrink-0 rounded-full flex items-center justify-center text-white bg-emerald-500 hover:bg-emerald-600 active:scale-95 transition-all shadow-md shadow-emerald-500/25 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:ring-offset-2 dark:focus:ring-offset-slate-900 cursor-pointer ${
        isPlaying ? 'animate-pulse ring-4 ring-emerald-500/40 bg-emerald-600' : 'hover:scale-105'
      } ${sizeClasses} ${className}`}
    >
      {isLoading ? (
        <Loader2 className={`${iconSizes} animate-spin`} />
      ) : isPlaying ? (
        <Volume2 className={`${iconSizes} animate-pulse`} />
      ) : (
        <Play className={`${iconSizes} ml-0.5 fill-current`} />
      )}
    </button>
  );
}
