import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Globe, X, Heart, Search } from 'lucide-react';
import { playSfx, vibrate } from '../lib/sensory';
import { languagesList, searchLanguages, LanguageOption } from '../lib/languages';
import { UserProfile } from '../types';
import { supabase } from '../lib/supabase';
import { useLanguage } from '../contexts/LanguageContext';

interface LanguageModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile?: UserProfile | null;
  onUpdateProfile?: (profile: UserProfile | null) => void;
}

export function LanguageModal({ isOpen, onClose, profile, onUpdateProfile }: LanguageModalProps) {
  const { language: currentLanguage, changeLanguage: setAppLanguage, t } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');

  const handleLanguageChange = async (targetLng: string) => {
    playSfx('success');
    vibrate(30);
    
    // Call the centralized LanguageContext provider which updates context, i18next,
    // localStorage (nutriai_language), documentElement, window events, Supabase, and Firestore
    await setAppLanguage(targetLng, supabase, profile?.id);
    
    if (profile && onUpdateProfile) {
      onUpdateProfile({
        ...profile,
        language: targetLng,
        preferred_language: targetLng
      });
    }
    
    setTimeout(() => {
      onClose();
    }, 250);
  };

  const filtered = searchLanguages(searchQuery);
  const hasResults = filtered.length > 0;

  const renderLanguageButton = (lng: LanguageOption) => {
    const isSelected = 
      currentLanguage === lng.subtag ||
      currentLanguage === lng.code;

    const countryCode = (lng.subtag.split('-')[1] || lng.code).toUpperCase();

    return (
      <motion.button
        whileHover={{ scale: 1.01, x: 2 }}
        whileTap={{ scale: 0.99 }}
        key={lng.subtag}
        type="button"
        onClick={() => handleLanguageChange(lng.subtag || lng.code)}
        className={`w-full flex items-center gap-3.5 p-3.5 rounded-2xl border transition-all text-left outline-none cursor-pointer ${
          isSelected
            ? 'bg-emerald-950/40 border-emerald-500/50 shadow-[0_0_15px_rgba(16,185,129,0.15)] text-emerald-400 font-bold'
            : 'bg-slate-900/60 border-slate-800/80 text-slate-300 hover:bg-slate-800/60 hover:border-slate-700'
        }`}
      >
        {/* Country Flag & Code Badge */}
        <div className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center shrink-0 transition-colors ${
          isSelected
            ? 'bg-emerald-500/20 border border-emerald-500/40 shadow-[0_0_10px_rgba(16,185,129,0.3)] text-emerald-400'
            : 'bg-slate-800 text-slate-300 border border-slate-700/60'
        }`}>
          <span className="text-base select-none leading-none mb-0.5">{lng.flag}</span>
          <span className="text-[9px] font-mono font-bold leading-none">{countryCode}</span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className={`text-xs font-bold uppercase tracking-wider truncate ${
              isSelected ? 'text-emerald-400' : 'text-slate-200'
            }`}>
              {lng.originalName}
            </p>
            {lng.currency && (
              <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-md ${
                isSelected ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
              }`}>
                {lng.currencySymbol} {lng.currency}
              </span>
            )}
          </div>
          <p className="text-[11px] opacity-75 font-normal text-slate-400 truncate mt-0.5">
            {lng.translatedName} • <span className="opacity-90">{lng.country}</span>
          </p>
        </div>
        
        {/* Circular indicator radio button */}
        <div className={`shrink-0 w-4 h-4 rounded-full border-2 flex items-center justify-center transition-all ${
          isSelected
            ? 'border-emerald-400 bg-emerald-950 text-white shadow-[0_0_8px_#10b981]'
            : 'border-slate-600 bg-transparent'
        }`}>
          {isSelected && (
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-scale-up shadow-[0_0_6px_#10b981]" />
          )}
        </div>
      </motion.button>
    );
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          id="language-modal"
          className="fixed inset-0 w-full min-h-screen h-[100dvh] z-[9998] flex items-center justify-center p-4"
          style={{
            paddingTop: 'max(1rem, env(safe-area-inset-top, 0px))',
            paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))',
          }}
        >
          {/* Backdrop Blur Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 w-full h-[100dvh] bg-[#020617]/80 backdrop-blur-md"
            id="language-modal-overlay"
          />

          {/* Modal Container */}
          <motion.div
            initial={{ scale: 0.95, y: 20, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.95, y: 20, opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 350 }}
            className="relative w-full max-w-md overflow-hidden rounded-[24px] bg-white p-6 shadow-2xl dark:bg-slate-900 border border-emerald-500/10 z-10"
            id="language-modal-content"
          >
            {/* Background Accent Gradients */}
            <div className="pointer-events-none absolute -right-24 -top-24 h-48 w-48 rounded-full bg-emerald-500/10 blur-3xl animate-pulse" />
            <div className="pointer-events-none absolute -left-24 -bottom-24 h-48 w-48 rounded-full bg-teal-500/10 blur-3xl animate-pulse" />

            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800/80">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <Globe className="h-5 w-5 animate-spin-slow" />
                <h3 className="font-serif text-lg font-bold tracking-wide">
                  {currentLanguage.startsWith('en') ? 'Language & Region' : 'Idioma e Região'}
                </h3>
              </div>
              <button
                onClick={onClose}
                aria-label={currentLanguage.startsWith('en') ? 'Close language selector' : 'Fechar seletor de idioma'}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-300 transition-colors cursor-pointer"
                id="close-language-modal-btn"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Subtitle / Description */}
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-3 mb-3 leading-relaxed">
              {currentLanguage.startsWith('en')
                ? 'Choose your preferred language for the interface, AI responses, and voice.'
                : 'Escolha o idioma preferido para a interface, respostas da IA e voz.'}
            </p>

            {/* Instant Search Bar */}
            <div className="relative flex items-center mb-4">
              <Search className="absolute left-3.5 w-4 h-4 text-slate-400 dark:text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={currentLanguage.startsWith('en') ? 'Search language...' : 'Buscar idioma...'}
                className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-950/40 border border-slate-100 dark:border-slate-800/60 text-xs font-medium text-slate-700 dark:text-slate-200 placeholder-slate-450 dark:placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500/50 focus:border-emerald-500/50 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 rounded-full p-0.5 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Language Scroll Container */}
            <div className="space-y-4 max-h-[340px] overflow-y-auto pr-1.5 scrollbar-thin scrollbar-thumb-emerald-500/20 scroll-smooth">
              {!hasResults ? (
                <div className="text-center py-8 text-slate-450 dark:text-slate-500 text-xs">
                  <Globe className="w-8 h-8 mx-auto mb-2 opacity-30 animate-pulse" />
                  <p>{currentLanguage.startsWith('en') ? 'No language found.' : 'Nenhum idioma encontrado para a busca.'}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <h5 className="text-[10px] uppercase tracking-wider font-bold text-slate-400 dark:text-slate-500 pl-1">
                    {currentLanguage.startsWith('en') ? 'Available Languages' : 'Idiomas Disponíveis'}
                  </h5>
                  <div className="space-y-2">
                    {filtered.map(renderLanguageButton)}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Accent Decoration */}
            <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800/60 flex items-center justify-between text-slate-400 dark:text-slate-500">
              <span className="text-[10px] text-slate-400 dark:text-slate-500">🇧🇷 Português • 🇺🇸 English</span>
              <div className="flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
                <span className="text-[10px] uppercase tracking-widest font-mono">NutriAI</span>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
