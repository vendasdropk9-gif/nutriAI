import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { localesMap, SupportedLocale, SUPPORTED_LOCALES } from './locales';
import { RUNTIME_DICTIONARY } from './runtimeDictionary';
import { STATIC_APP_PHRASES } from './staticPhrases';
import { auth, db, doc, setDoc, serverTimestamp } from '../lib/firebase';

// Construct resources exclusively for supported locales (US, UK, AU, BR)
const resources: Record<string, { common: any; translation: any }> = {};
for (const [key, bundle] of Object.entries(localesMap)) {
  resources[key] = {
    common: { ...bundle },
    translation: { ...bundle },
  };
}

// Populate runtime dictionary translations into resource bundles for instant lookup
for (const [phraseKey, translations] of Object.entries(RUNTIME_DICTIONARY)) {
  for (const [langCode, translatedText] of Object.entries(translations)) {
    const targets: string[] = [];
    if (langCode === 'pt') {
      targets.push('pt', 'pt-BR');
    } else if (langCode === 'en') {
      targets.push('en', 'en-US', 'en-GB', 'en-AU');
    } else if (SUPPORTED_LOCALES.includes(langCode as SupportedLocale)) {
      targets.push(langCode);
    }

    for (const target of targets) {
      if (!resources[target]) {
        resources[target] = { common: {}, translation: {} };
      }
      if (!resources[target].common[phraseKey]) {
        resources[target].common[phraseKey] = translatedText;
      }
      if (!resources[target].translation[phraseKey]) {
        resources[target].translation[phraseKey] = translatedText;
      }
    }
  }
}

// Populate curated static UI phrases into resource bundles for instant lookup
for (const [phraseKey, translations] of Object.entries(STATIC_APP_PHRASES)) {
  for (const [langCode, translatedText] of Object.entries(translations)) {
    const targets: string[] = [];
    if (langCode === 'pt') {
      targets.push('pt', 'pt-BR');
    } else if (langCode === 'en') {
      targets.push('en', 'en-US', 'en-GB', 'en-AU');
    } else if (SUPPORTED_LOCALES.includes(langCode as SupportedLocale)) {
      targets.push(langCode);
    }

    for (const target of targets) {
      if (!resources[target]) {
        resources[target] = { common: {}, translation: {} };
      }
      if (!resources[target].common[phraseKey]) {
        resources[target].common[phraseKey] = translatedText;
      }
      if (!resources[target].translation[phraseKey]) {
        resources[target].translation[phraseKey] = translatedText;
      }
    }
  }
}

// Helper to normalize any incoming locale code strictly to supported options: pt-BR (Português) or en-US (English)
export const normalizeToSupportedLocale = (input?: string | null): SupportedLocale => {
  if (!input) return 'pt-BR';
  const clean = input.trim().toLowerCase();

  // 1. Portuguese
  if (clean.startsWith('pt') || clean.startsWith('portug')) {
    return 'pt-BR';
  }

  // 2. English (only when explicitly chosen)
  if (clean.startsWith('en')) {
    return 'en-US';
  }

  // Fallback strictly to Portuguese (pt-BR)
  return 'pt-BR';
};

const LOCALE_MIGRATION_FLAG = 'nutriai_locale_migrated_v3';
export const USER_SELECTED_LOCALE_KEY = 'nutriai_locale_user_selected';

// Parse valid explicit ?lang= or ?locale= URL param (returns null if absent or unrecognized)
export const getUrlLanguage = (): SupportedLocale | null => {
  try {
    if (typeof window !== 'undefined' && window.location && window.location.search) {
      const urlParams = new URLSearchParams(window.location.search);
      const urlLang = urlParams.get('lang') || urlParams.get('locale');
      if (urlLang && urlLang.trim()) {
        const clean = urlLang.trim().toLowerCase();
        if (clean.startsWith('pt') || clean.startsWith('portug')) return 'pt-BR';
        if (clean.startsWith('en')) return 'en-US';
      }
    }
  } catch (e) {
    // ignore
  }
  return null;
};

// Synchronously persist locale to all storage keys so every reader agrees on render 1
export const persistLocaleSync = (locale: SupportedLocale, markExplicit = false): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('nutriai_language', locale);
      localStorage.setItem('i18nextLng', locale);
      localStorage.setItem('language', locale);
      if (markExplicit) {
        localStorage.setItem('nutriai_locale_explicit', '1');
        localStorage.setItem(USER_SELECTED_LOCALE_KEY, '1');
      }
    }
    if (typeof document !== 'undefined') {
      document.cookie = `nutriai_language=${locale};path=/;max-age=31536000;SameSite=Lax`;
    }
  } catch (e) {
    // ignore
  }
};

// Migrate stale English values saved without explicit user selection in the app selector so pt-BR is always the default
function runOneTimeLocaleMigration(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (localStorage.getItem(LOCALE_MIGRATION_FLAG) === '1') return;

    const urlLang = getUrlLanguage();
    const userSelected = localStorage.getItem(USER_SELECTED_LOCALE_KEY) === '1';
    if (!urlLang && !userSelected) {
      persistLocaleSync('pt-BR', false);
      localStorage.removeItem('nutriai_locale_explicit');
    }
    localStorage.setItem(LOCALE_MIGRATION_FLAG, '1');
  } catch (e) {
    // ignore
  }
}

runOneTimeLocaleMigration();

// Safe single source of truth for active locale:
// 1. Valid explicit URL param (?lang=... or ?locale=...)
// 2. Saved localStorage ONLY when explicitly selected by the user in the app selector
// 3. Default strictly to pt-BR (both logged-out and logged-in)
export const resolveActiveLocale = (): SupportedLocale => {
  const urlLang = getUrlLanguage();
  if (urlLang) return urlLang;
  try {
    if (typeof localStorage !== 'undefined') {
      const userSelected = localStorage.getItem(USER_SELECTED_LOCALE_KEY) === '1';
      if (userSelected) {
        const saved =
          localStorage.getItem('nutriai_language') ||
          localStorage.getItem('i18nextLng') ||
          localStorage.getItem('language');
        if (saved && saved.trim()) {
          return normalizeToSupportedLocale(saved);
        }
      }
    }
  } catch (e) {
    // ignore
  }
  return 'pt-BR';
};

export const getInitialLanguage = (): SupportedLocale => {
  const urlLang = getUrlLanguage();
  if (urlLang) {
    persistLocaleSync(urlLang, false);
    return urlLang;
  }
  return resolveActiveLocale();
};

const initialLanguage = getInitialLanguage();

// Initialize i18n synchronously with all bundled resources
i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: initialLanguage,
    fallbackLng: {
      'en-US': ['en'],
      'en': ['en-US'],
      'pt-BR': ['pt'],
      'pt': ['pt-BR'],
      'default': ['pt-BR']
    },
    ns: ['common', 'translation'],
    defaultNS: 'common',
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
      bindI18n: 'languageChanged loaded',
      bindI18nStore: 'added removed',
    },
  });

// Apply document attributes for initial language
if (typeof document !== 'undefined') {
  const isRtl = initialLanguage.startsWith('ar');
  document.documentElement.lang = initialLanguage;
  document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  if (document.body) {
    if (isRtl) {
      document.body.classList.add('rtl-layout');
      document.body.classList.remove('ltr-layout');
    } else {
      document.body.classList.remove('rtl-layout');
      document.body.classList.add('ltr-layout');
    }
  }
}

// Function to change language globally in real-time with state, Firestore, Supabase, and LocalStorage
export async function changeLanguage(lng: string, supabaseClient?: any, userId?: string) {
  const targetLng = normalizeToSupportedLocale(lng);
  const isRtl = targetLng.startsWith('ar');

  // 1. Apply language in i18next
  await i18n.changeLanguage(targetLng);
  
  // 2. Save preference in localStorage & cookies with nutriai_language and backward compatibility keys
  try {
    localStorage.setItem('nutriai_language', targetLng);
    localStorage.setItem('language', targetLng);
    localStorage.setItem('i18nextLng', targetLng);
    if (typeof document !== 'undefined') {
      document.cookie = `nutriai_language=${targetLng};path=/;max-age=31536000;SameSite=Lax`;
    }
  } catch (e) {}

  // 2.1 Sync URL search parameters dynamically (Next.js route pattern without reload)
  if (typeof window !== 'undefined' && window.history && window.location) {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('lang') !== targetLng) {
        url.searchParams.set('lang', targetLng);
        window.history.replaceState(window.history.state, '', url.toString());
      }
    } catch (e) {}
  }
  
  // 3. Update documentElement lang & dir
  if (typeof document !== 'undefined') {
    document.documentElement.lang = targetLng;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    if (document.body) {
      if (isRtl) {
        document.body.classList.add('rtl-layout');
        document.body.classList.remove('ltr-layout');
      } else {
        document.body.classList.remove('rtl-layout');
        document.body.classList.add('ltr-layout');
      }
    }
  }

  // 4. Dispatch custom window events for immediate global UI re-rendering
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('nutri:language-changed', { detail: targetLng }));
    window.dispatchEvent(new CustomEvent('languageChanged', { detail: targetLng }));
  }

  // 5. Update in Supabase profiles if credentials exist
  if (supabaseClient && userId) {
    try {
      await supabaseClient
        .from('profiles')
        .update({ preferred_language: targetLng, language: targetLng })
        .eq('id', userId);
    } catch (err) {
      console.warn('Could not sync language preference to Supabase:', err);
    }
  }

  // 6. Update in Firestore users profile if logged in
  try {
    const authUser = auth?.currentUser;
    const targetUserId = userId || authUser?.uid;
    if (targetUserId && db) {
      const userDocRef = doc(db, 'users', targetUserId);
      await setDoc(userDocRef, {
        preferred_language: targetLng,
        language: targetLng,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }
  } catch (err) {
    console.warn('Could not sync language preference to Firestore:', err);
  }

  return targetLng;
}

export default i18n;
