import React, { useState, useEffect, useRef, useContext, useCallback, useMemo, Suspense, lazy } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useLocalStorage } from './hooks/useLocalStorage';
import { Recipe, MealPlan, UserProfile } from './types';
import { useAuth } from './contexts/AuthContext';
import { type EffectiveEntitlement, resolveEffectiveEntitlement } from './lib/entitlements';
import { fetchUserEntitlement } from './lib/entitlementClient';
import { Login } from './components/Login';
import { LockScreen } from './components/LockScreen';
import { VerifyEmailScreen } from './components/VerifyEmailScreen';
import { useProfileSync } from './lib/profileSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LazyTabLoader } from './components/LazyTabLoader';
import { SplashScreen } from './components/SplashScreen';
import { DraggableNav } from './components/DraggableNav';
import { prefetchCuratedRecipeCatalog } from './lib/recipeImagePrefetcher';
import { NotificationSystem, AppNotification } from './components/NotificationSystem';
import { saveProfileToIndexedDB, loadProfileFromIndexedDB } from './lib/profileStorageIDB';
import { calculateLevelFromPoints } from './lib/gamificationUtils';
import { initPeriodicBackupScheduler } from './lib/backupService';
import { presenceManager } from './lib/presenceService';
import { prefetchMealImages } from './lib/mealImagePrefetcher';
import { CalendarDays, ShoppingBasket, User, Camera, Sparkles, Moon, Sun, GlassWater, Barcode, Brain, Trophy, Droplet, RefreshCw, ChefHat, Medal, TrendingUp, Dumbbell, Store, Crown, Map as MapIcon, Zap, MessageSquare, Globe, BookOpen, Sliders, HelpCircle, Database, BedDouble, Mic, MicOff } from 'lucide-react';
import { ManualBackupSchedulerModal } from './components/ManualBackupSchedulerModal';
import {
  isLegacyMascotUrl,
  sanitizeMaluAvatarConfig,
  sanitizeUserAvatarUrl,
} from './lib/maluAvatar';
import { avatarGlobalStore } from './lib/avatarGlobalState';
import { unlockAudio } from './lib/speech';

function safeLazy<T extends React.ComponentType<any>>(
  importFn: () => Promise<{ default: T } | { [key: string]: T }>,
  exportName?: string
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      const module = await importFn();
      if (exportName && 'default' in module === false && exportName in module) {
        return { default: (module as any)[exportName] };
      }
      return module as { default: T };
    } catch (error) {
      console.warn('Failed to load dynamic chunk, reloading application...', error);
      const reloadFlagKey = 'app_chunk_reload_attempted';
      if (!sessionStorage.getItem(reloadFlagKey)) {
        sessionStorage.setItem(reloadFlagKey, 'true');
        window.location.reload();
      }
      return {
        default: (() => null) as unknown as T
      };
    }
  });
}


// Aggressive Code Splitting (safeLazy) to minimize main bundle & handle chunk errors gracefully
const Generator = safeLazy(() => import('./components/Generator').then(m => ({ default: m.Generator })));
const Profile = safeLazy(() => import('./components/Profile').then(m => ({ default: m.Profile })));
const FoodGalleryBanner = safeLazy(() => import('./components/FoodGalleryBanner').then(m => ({ default: m.FoodGalleryBanner })));
const LiveAssistant = safeLazy(() => import('./components/LiveAssistant').then(m => ({ default: m.LiveAssistant })));
const FeedbackSystem = safeLazy(() => import('./components/FeedbackSystem').then(m => ({ default: m.FeedbackSystem })));
const WelcomeTour = safeLazy(() => import('./components/WelcomeTour').then(m => ({ default: m.WelcomeTour })));
const MagicRecipeFAB = safeLazy(() => import('./components/MagicRecipeFAB').then(m => ({ default: m.MagicRecipeFAB })));
const LanguageModal = safeLazy(() => import('./components/LanguageModal').then(m => ({ default: m.LanguageModal })));
const AutoTranslator = safeLazy(() => import('./components/AutoTranslator').then(m => ({ default: m.AutoTranslator })));
const GlobalSearch = safeLazy(() => import('./components/GlobalSearch').then(m => ({ default: m.GlobalSearch })));
const PWAInstallButton = safeLazy(() => import('./components/PWAInstallButton').then(m => ({ default: m.PWAInstallButton })));
const OfflineSyncResolver = safeLazy(() => import('./components/OfflineSyncResolver').then(m => ({ default: m.OfflineSyncResolver })));
const SmartHydrationBanner = safeLazy(() => import('./components/SmartHydrationBanner').then(m => ({ default: m.SmartHydrationBanner })));
const AdPlacement = safeLazy(() => import('./components/AdPlacement').then(m => ({ default: m.AdPlacement })));

const Assistant360 = safeLazy(() => import('./components/Assistant360').then(m => ({ default: m.Assistant360 })));
const MealPlanView = safeLazy(() => import('./components/MealPlanCalendar').then(m => ({ default: m.MealPlanView })));
const Marketplace = safeLazy(() => import('./components/Marketplace').then(m => ({ default: m.Marketplace })));
const PersonalTrainer = safeLazy(() => import('./components/PersonalTrainer').then(m => ({ default: m.PersonalTrainer })));
const AcademyPortal = safeLazy(() => import('./components/AcademyPortal').then(m => ({ default: m.AcademyPortal })));
const ScientificLibraryAdmin = safeLazy(() => import('./components/ScientificLibraryAdmin').then(m => ({ default: m.ScientificLibraryAdmin })));
const BodyAnalyzer = safeLazy(() => import('./components/BodyAnalyzer').then(m => ({ default: m.BodyAnalyzer })));
const PlateAnalyzer = safeLazy(() => import('./components/PlateAnalyzer').then(m => ({ default: m.PlateAnalyzer })));
const SmartFridge = safeLazy(() => import('./components/SmartFridge').then(m => ({ default: m.SmartFridge })));
const PantryScanner = safeLazy(() => import('./components/PantryScanner').then(m => ({ default: m.PantryScanner })));
const AiCookingAdvisor = safeLazy(() => import('./components/AiCookingAdvisor').then(m => ({ default: m.AiCookingAdvisor })));
const SmartGarden = safeLazy(() => import('./components/SmartGarden').then(m => ({ default: m.SmartGarden })));
const SmartSwaps = safeLazy(() => import('./components/SmartSwaps').then(m => ({ default: m.SmartSwaps })));
const MedicinalHerbs = safeLazy(() => import('./components/MedicinalHerbs').then(m => ({ default: m.MedicinalHerbs })));
const GamificationCenter = safeLazy(() => import('./components/GamificationCenter').then(m => ({ default: m.GamificationCenter })));
const RankingView = safeLazy(() => import('./components/RankingView').then(m => ({ default: m.RankingView })));
const FreshnessMap = safeLazy(() => import('./components/FreshnessMap').then(m => ({ default: m.FreshnessMap })));
const PartnerPortal = safeLazy(() => import('./components/PartnerPortal').then(m => ({ default: m.PartnerPortal })));
const DeliveryPartnerPortal = safeLazy(() => import('./components/DeliveryPartnerPortal').then(m => ({ default: m.DeliveryPartnerPortal })));
const AdminDashboard = safeLazy(() => import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const BloodPressureTracker = safeLazy(() => import('./components/BloodPressureTracker').then(m => ({ default: m.BloodPressureTracker })));
const GlucoseTracker = safeLazy(() => import('./components/GlucoseTracker').then(m => ({ default: m.GlucoseTracker })));
const BarcodeScanner = safeLazy(() => import('./components/BarcodeScanner').then(m => ({ default: m.BarcodeScanner })));
const FoodAllergyDetector = safeLazy(() => import('./components/FoodAllergyDetector').then(m => ({ default: m.FoodAllergyDetector })));
const ProductComparer = safeLazy(() => import('./components/ProductComparer').then(m => ({ default: m.ProductComparer })));
const EmotionalTracker = safeLazy(() => import('./components/EmotionalTracker').then(m => ({ default: m.EmotionalTracker })));
const HabitTracker = safeLazy(() => import('./components/HabitTracker').then(m => ({ default: m.HabitTracker })));
const PhotoEvolution = safeLazy(() => import('./components/PhotoEvolution').then(m => ({ default: m.PhotoEvolution })));
const ChallengeView = safeLazy(() => import('./components/ChallengeView').then(m => ({ default: m.ChallengeView })));
const DiningOut = safeLazy(() => import('./components/DiningOut').then(m => ({ default: m.DiningOut })));
const Pricing = safeLazy(() => import('./components/Pricing').then(m => ({ default: m.Pricing })));
const PublicLandingPage = safeLazy(() => import('./components/PublicLandingPage').then(m => ({ default: m.PublicLandingPage })));
const AdaptiveCoach = safeLazy(() => import('./components/AdaptiveCoach').then(m => ({ default: m.AdaptiveCoach })));
const WellnessHub = safeLazy(() => import('./components/WellnessHub').then(m => ({ default: m.WellnessHub })));
const SmartPlateCombiner = safeLazy(() => import('./components/SmartPlateCombiner').then(m => ({ default: m.SmartPlateCombiner })));
const JuiceGenerator = safeLazy(() => import('./components/JuiceGenerator').then(m => ({ default: m.JuiceGenerator })));
const Notebook = safeLazy(() => import('./components/Notebook').then(m => ({ default: m.Notebook })));
const ResultPrediction = safeLazy(() => import('./components/ResultPrediction').then(m => ({ default: m.ResultPrediction })));
const QuickDishes = safeLazy(() => import('./components/QuickDishes').then(m => ({ default: m.QuickDishes })));
const ShoppingListView = safeLazy(() => import('./components/ShoppingListView').then(m => ({ default: m.ShoppingListView })));
import { IntakeLog } from './types';
import { playSfx, vibrate } from './lib/sensory';
import { changeLanguage as changeAppLanguage, normalizeToSupportedLocale, getUrlLanguage } from './i18n';
import { LanguageProvider, useLanguage, LanguageContext } from './contexts/LanguageContext';

import { OfflineIndicator } from './components/OfflineIndicator';
import { OfflineSyncBanner } from './components/OfflineSyncBanner';
import { usePantrySpoilageChecker } from './hooks/usePantrySpoilageChecker';

import { useMealPushNotifications } from './hooks/useMealPushNotifications';
import { useMealReminders } from './hooks/useMealReminders';
import { useSolarCircadianNotification } from './hooks/useSolarCircadianNotification';
import { useRestModeScheduler } from './hooks/useRestModeScheduler';
import { saveLocalRestModeConfig } from './lib/restModeScheduler';
import { LayoutAnimationProvider } from './components/LayoutAnimationProvider';

import { bootManager } from './lib/bootManager';
import { decodeRecipeFromShareLink } from './lib/recipeShareLink';
import { ImportRecipeModal } from './components/ImportRecipeModal';
import { OnboardingModal } from './components/OnboardingModal';
import { NutritionGoalsProvider } from './contexts/NutritionGoalsContext';
import { isOnboardingCompleted } from './lib/nutritionGoals';
import { getActiveLocale } from './lib/formatters';
import {
  SHOW_EXTRAS,
  SHOW_CHEF_FAB,
  DEFAULT_LANDING_TAB,
  isTabAllowed,
  resolveAllowedTab,
} from './config/featureFlags';

const TAB_ORDER = [
  "admin_library",
  'admin',
  'assistant360', 'quickdishes', 'coach', 'smartplate', 'generator', 'fridge', 'pantry', 'cooking_advisor', 'garden', 'herbs', 'juice', 
  'habits', 'notes', 'bloodpressure', 'glucose', 'barcode', 'allergy', 'comparer', 
  'emotional', 'analyzer', 'body', 'plan', 'shopping', 'evolution', 
  'challenge', 'swaps', 'dining', 'market', 'frescor', 'trainer', 'wellness', 
  'academies', 'gamification', 'prediction', 'profile', 'pricing', 'partner', 'delivery'
];

function AppContent() {  const [quickRecipeIngredient, setQuickRecipeIngredient] = useState('');
  const { user, loading: authLoading, emailVerified, refreshUser } = useAuth();
  const { language, changeLanguage, t, renderKey } = useLanguage();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  const currentAppLang = language;
  const [showSplash, setShowSplash] = useState(true);
  const [isIdleMounted, setIsIdleMounted] = useState(false);
  const [isMaluActive, setIsMaluActive] = useState(false);
  const [maluStage, setMaluStage] = useState<'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking'>('idle');
  const [pendingMaluActivation, setPendingMaluActivation] = useState(false);
  const [showLogin, setShowLogin] = useState(false);

  useEffect(() => {
    if (user) setShowLogin(false);
  }, [user]);

  // Defer mounting secondary background/floating widgets until after splash screen completes
  useEffect(() => {
    if (!showSplash) {
      const timer = setTimeout(() => {
        setIsIdleMounted(true);
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [showSplash]);

  useEffect(() => {
    const handleMaluState = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail && typeof detail.isActive === 'boolean') {
        setIsMaluActive(detail.isActive);
      }
      if (detail?.stage) {
        const s = detail.stage;
        setMaluStage(
          s === 'saudando' || s === 'falando'
            ? 'speaking'
            : s === 'ouvindo'
            ? 'listening'
            : s === 'transcrevendo'
            ? 'transcribing'
            : s === 'pensando'
            ? 'thinking'
            : 'idle'
        );
      }
    };
    window.addEventListener('malu:live-state', handleMaluState);
    window.dispatchEvent(new CustomEvent('malu:request-state'));
    return () => window.removeEventListener('malu:live-state', handleMaluState);
  }, []);

  const handleToggleMaluVoice = useCallback(() => {
    unlockAudio();
    playSfx('crystal');
    vibrate(15);
    if (!isIdleMounted) {
      setPendingMaluActivation(true);
      setIsIdleMounted(true);
      return;
    }
    if (isMaluActive) {
      window.dispatchEvent(new CustomEvent('app:stopLiveAssistant'));
    } else {
      window.dispatchEvent(new CustomEvent('app:openLiveAssistant'));
    }
  }, [isIdleMounted, isMaluActive]);

  // Pre-warm default tab modules in background while splash screen displays
  useEffect(() => {
    if (showSplash) {
      if (SHOW_EXTRAS) {
        import('./components/Assistant360');
      } else {
        import('./components/MealPlanCalendar');
      }
      import('./components/QuickDishes');
    }
  }, [showSplash]);

  // Strict fallback timer to guarantee splash screen never hangs more than 2.2 seconds
  useEffect(() => {
    const splashTimer = setTimeout(() => {
      setShowSplash(false);
      bootManager.dismissHtmlLoader();
    }, 2200);
    return () => clearTimeout(splashTimer);
  }, []);

  const [isDarkMode, setIsDarkMode] = useLocalStorage<boolean>('nutri-dark-mode', true);
  const [isReadingMode, setIsReadingMode] = useLocalStorage<boolean>('nutri-reading-mode', false);
  const profileStorageKey = user?.uid ? `nutri-profile-${user.uid}` : 'nutri-profile-anon';
  const [rawProfile, setProfile] = useLocalStorage<UserProfile | null>(profileStorageKey, null);
  const [effectiveEntitlement, setEffectiveEntitlement] = useState<EffectiveEntitlement>(() =>
    resolveEffectiveEntitlement(null)
  );
  const lastEntitlementFetchRef = useRef<number>(0);

  const refreshEntitlement = useCallback(async () => {
    if (!user?.uid || !user?.email) {
      setEffectiveEntitlement(resolveEffectiveEntitlement(null));
      return;
    }
    lastEntitlementFetchRef.current = Date.now();
    const resolved = await fetchUserEntitlement({
      email: user.email,
      emailVerified,
    });
    setEffectiveEntitlement(resolved);
  }, [user?.uid, user?.email, emailVerified]);

  useEffect(() => {
    refreshEntitlement();
  }, [refreshEntitlement]);

  useEffect(() => {
    if (!user?.uid || !user?.email) return;
    const handleFocus = () => {
      if (Date.now() - lastEntitlementFetchRef.current > 5000) {
        refreshEntitlement();
      }
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [user?.uid, user?.email, refreshEntitlement]);

  // Authoritative in-memory profile: plan/limits strictly reflect verified Firestore entitlement (never localStorage/users.isPremium)
  const profile = useMemo<UserProfile | null>(() => {
    if (!rawProfile) return null;
    return {
      ...rawProfile,
      plan: effectiveEntitlement.isPaidActive ? 'Premium' : 'Free',
      isPremium: effectiveEntitlement.isPaidActive,
      planLevel: effectiveEntitlement.planLevel,
      billingCycle: effectiveEntitlement.billingCycle,
      entitlementStatus: effectiveEntitlement.status,
      accessUntil: effectiveEntitlement.accessUntil,
      entitlementSource: effectiveEntitlement.source,
      subscriptionStatus: effectiveEntitlement.isPaidActive ? 'active' : 'inactive',
    };
  }, [rawProfile, effectiveEntitlement]);

  // Dark Mode based on sun
  useEffect(() => {
    if (profile?.themePreference === 'dark') {
      setIsDarkMode(true);
      window.localStorage.setItem('nutri-dark-mode-manual', 'true');
      return;
    } else if (profile?.themePreference === 'light') {
      setIsDarkMode(false);
      window.localStorage.setItem('nutri-dark-mode-manual', 'true');
      return;
    }

    const applyAutoDarkMode = async () => {
      // Check if user has already set a preference manually
      if (window.localStorage.getItem('nutri-dark-mode-manual') === 'true') return;

      if (!navigator.geolocation) return;

      navigator.geolocation.getCurrentPosition(async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          const response = await fetch(`https://api.sunrise-sunset.org/json?lat=${latitude}&lng=${longitude}&formatted=0`);
          const data = await response.json();
          if (data.status === 'OK') {
            const sunrise = new Date(data.results.sunrise);
            const sunset = new Date(data.results.sunset);
            const now = new Date();
            
            const isNight = now < sunrise || now > sunset;
            setIsDarkMode(isNight);
          }
        } catch (error) {
          console.warn("Failed to fetch sun times:", error);
        }
      });
    };

    applyAutoDarkMode();
  }, [profile?.themePreference]);


  const hadAuthenticatedUserRef = useRef(false);

  // Clear mismatched profile immediately when authenticated UID changes
  useEffect(() => {
    if (!user) {
      if (hadAuthenticatedUserRef.current) {
        hadAuthenticatedUserRef.current = false;
        avatarGlobalStore.clearForLogout();
      }
      if (profile !== null) {
        setProfile(null);
      }
      return;
    }
    hadAuthenticatedUserRef.current = true;
    if (profile && profile.id && user.uid && profile.id !== user.uid) {
      setProfile(null);
    }
  }, [user?.uid]);

  // Hydrate avatar customization from authenticated profile
  useEffect(() => {
    if (user?.uid && profile && profile.id === user.uid) {
      avatarGlobalStore.syncWithUserProfile(profile);
    }
  }, [user?.uid, profile]);

  // Load profile, goals, mealPlan & Weekly Report history from IndexedDB on startup/user change for robust offline access
  useEffect(() => {
    if (!user?.uid) return;
    const targetUid = user.uid;
    loadProfileFromIndexedDB(targetUid).then(savedProfile => {
      if (
        savedProfile &&
        savedProfile.id === targetUid &&
        (!profile ||
          profile.id !== targetUid ||
          (!profile.mealPlan && savedProfile.mealPlan) ||
          (savedProfile.intakeLogs?.length || 0) > (profile.intakeLogs?.length || 0) ||
          (savedProfile.hydrationLogs?.length || 0) > (profile.hydrationLogs?.length || 0))
      ) {
        setProfile(savedProfile);
      }
    });
  }, [user?.uid]);

  // Save profile, goals, mealPlan & Weekly Report history to IndexedDB whenever profile updates
  useEffect(() => {
    if (profile && (!user?.uid || profile.id === user.uid)) {
      saveProfileToIndexedDB(profile, user?.uid || profile.id);
    }
  }, [profile, user?.uid]);

  const { syncToFirestore, logIntakeToFirestore, isSyncing } = useProfileSync(user, profile, setProfile);

  // Automatically migrate any cached/remote profile still carrying legacy 3D/chopstick mascot URLs or deprecated styles
  useEffect(() => {
    if (!profile) return;
    const rawPhoto = profile.photoURL;
    const rawMaluStyle = (profile as any)?.maluAvatarConfig?.style;
    const rawMaluUrl = (profile as any)?.maluAvatarConfig?.url;
    const needsPhotoMigration = isLegacyMascotUrl(rawPhoto);
    const needsMaluMigration =
      !rawMaluUrl ||
      isLegacyMascotUrl(rawMaluUrl) ||
      rawMaluStyle === 'artistic' ||
      rawMaluStyle === 'cyber';

    if (!needsPhotoMigration && !needsMaluMigration) return;

    const sanitizedPhoto = sanitizeUserAvatarUrl(rawPhoto);
    const sanitizedMalu = sanitizeMaluAvatarConfig(profile.maluAvatarConfig);
    const migrated: UserProfile = {
      ...profile,
      ...(sanitizedPhoto ? { photoURL: sanitizedPhoto } : { photoURL: undefined }),
      maluAvatarConfig: sanitizedMalu,
      updatedAt: new Date().toISOString(),
    };
    setProfile(migrated);
    if (user?.uid) {
      syncToFirestore(migrated);
    }
  }, [profile, user?.uid, syncToFirestore, setProfile]);

  // Auto-detect navigation events (guarded later via resolveAllowedTab in navigateToTab)
  useEffect(() => {
    const handleNav = (e: any) => setActiveTab(resolveAllowedTab(e.detail) as any);
    window.addEventListener("navigate", handleNav);
    return () => window.removeEventListener("navigate", handleNav);
  }, []);

  // Silently update user's Health Focus profile asynchronously when ads are muted or hidden
  useEffect(() => {
    const handleHealthFocusUpdate = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.healthFocus) return;
      Promise.resolve().then(() => {
        setProfile((prev) => {
          if (!prev) return prev;
          const updated: UserProfile = {
            ...prev,
            healthFocus: detail.healthFocus,
            mutedAdCategories: Array.isArray(detail.mutedAdCategories)
              ? detail.mutedAdCategories
              : prev.mutedAdCategories,
            updatedAt: new Date().toISOString(),
          };
          if (user) {
            setTimeout(() => syncToFirestore(updated), 0);
          }
          return updated;
        });
      });
    };
    window.addEventListener('nutri-health-focus-updated', handleHealthFocusUpdate);
    return () => window.removeEventListener('nutri-health-focus-updated', handleHealthFocusUpdate);
  }, [user, syncToFirestore, setProfile]);

  // Synchronize language changes seamlessly with Profile & Firestore from Context
  const prevLangRef = useRef(language);
  useEffect(() => {
    if (prevLangRef.current !== language) {
      prevLangRef.current = language;
      setProfile((prev) => {
        if (!prev) return prev;
        if (prev.language === language && prev.preferred_language === language) return prev;
        const updated = { ...prev, language, preferred_language: language };
        if (user) {
          syncToFirestore(updated);
        }
        return updated;
      });
    }
  }, [language, user, syncToFirestore, setProfile]);

  // Default language is pt-BR (Portuguese)

  // Initial language check & synchronization from profile (explicit URL ?lang= ALWAYS wins)
  const hasInitProfileLangRef = useRef(false);
  useEffect(() => {
    if (hasInitProfileLangRef.current) return;
    const urlLang = getUrlLanguage();
    if (urlLang) {
      hasInitProfileLangRef.current = true;
      if (language !== urlLang) {
        changeLanguage(urlLang);
      }
      return;
    }
    const rawProfileLang = profile?.preferred_language || profile?.language;
    const hasUserSelectedLocale = typeof localStorage !== 'undefined' && localStorage.getItem('nutriai_locale_user_selected') === '1';
    if (rawProfileLang && rawProfileLang !== 'pt-BR' && hasUserSelectedLocale) {
      hasInitProfileLangRef.current = true;
      const targetLng = normalizeToSupportedLocale(rawProfileLang);
      if (targetLng !== language) {
        changeLanguage(targetLng);
      }
    } else if (rawProfileLang && rawProfileLang !== 'pt-BR' && !hasUserSelectedLocale) {
      hasInitProfileLangRef.current = true;
    }
  }, [profile?.preferred_language, profile?.language, language, changeLanguage]);

  const [isLocked, setIsLocked] = useState(false);
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage.getItem('nutri-biometric-enabled') === 'true') {
        setIsLocked(true);
      }
    } catch (e) {}
  }, []);

  const userRef = useRef(user);
  userRef.current = user;
  const syncToFirestoreRef = useRef(syncToFirestore);
  syncToFirestoreRef.current = syncToFirestore;

  // Wrapper for setProfile to also sync (stable identity across renders)
  const updateProfile = useCallback((value: React.SetStateAction<UserProfile | null>) => {
    setProfile(prev => {
      const newValue = typeof value === 'function' ? (value as any)(prev) : value;
      if (newValue && userRef.current) {
        setTimeout(() => syncToFirestoreRef.current(newValue), 0);
      }
      return newValue;
    });
  }, [setProfile]);

  type AppTab = 'generator' | 'quickdishes' | 'plan' | 'shopping' | 'profile' | 'admin' | 'analyzer' | 'body' | 'evolution' | 'juice' | 'barcode' | 'allergy' | 'comparer' | 'emotional' | 'challenge' | 'habits' | 'notes' | 'bloodpressure' | 'glucose' | 'swaps' | 'dining' | 'ranking' | 'prediction' | 'trainer' | 'market' | 'pricing' | 'partner' | 'delivery' | 'frescor' | 'coach' | 'gamification' | 'academies' | 'herbs' | 'fridge' | 'pantry' | 'cooking_advisor' | 'garden' | 'wellness' | 'smartplate' | 'assistant360' | 'admin_library';
  const [activeTab, setActiveTab] = useState<AppTab>(DEFAULT_LANDING_TAB as AppTab);

  const navigateToTab = useCallback((nextTab: string | null | undefined) => {
    setActiveTab(resolveAllowedTab<AppTab>(nextTab, 'plan'));
  }, []);

  // Safety guard: redirect any blocked extra route safely to 'plan' when SHOW_EXTRAS is false
  useEffect(() => {
    if (!isTabAllowed(activeTab)) {
      setActiveTab('plan');
    }
  }, [activeTab]);

  // Real-time user presence tracking in NutriAI
  useEffect(() => {
    presenceManager.setUser(user, profile, activeTab);
  }, [user, profile]);

  useEffect(() => {
    presenceManager.setCurrentTab(activeTab);
  }, [activeTab]);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isRecipesGenerating, setIsRecipesGenerating] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [isLanguageOpen, setIsLanguageOpen] = useState(false);
  const [recipeToImport, setRecipeToImport] = useState<Recipe | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isOnboardingModalForced, setIsOnboardingModalForced] = useState(false);

  useEffect(() => {
    const handleOpenOnboarding = () => setIsOnboardingModalForced(true);
    window.addEventListener('app:openOnboarding', handleOpenOnboarding);
    return () => window.removeEventListener('app:openOnboarding', handleOpenOnboarding);
  }, []);

  const addNotification = useCallback((notif: Omit<AppNotification, 'id'>) => {
    const id = Math.random().toString(36).substring(7);
    setNotifications(prev => [...prev, { ...notif, id }]);
    playSfx('notification');
    vibrate([50, 50, 50]);
    setTimeout(() => {
      setNotifications(prev => prev.filter(n => n.id !== id));
    }, 5000);
  }, []);

  useEffect(() => {
    const handleNav = (e: any) => navigateToTab(e.detail);
    window.addEventListener("navigate", handleNav);
    return () => window.removeEventListener("navigate", handleNav);
  }, [navigateToTab]);

  useEffect(() => {
    const handleNavigate = (e: any) => {
      const tabTarget = e.detail?.tab || (typeof e.detail === 'string' ? e.detail : null);
      if (tabTarget) {
        navigateToTab(tabTarget);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };
    window.addEventListener('app:navigate', handleNavigate);
    window.addEventListener('app:changeTab', handleNavigate);

    const handleOpenQuickDishes = () => {
      navigateToTab('quickdishes');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('app:openQuickDishes', handleOpenQuickDishes);

    const handleNotification = (e: any) => {
      if (e.detail?.title && e.detail?.message) {
        addNotification({
          title: e.detail.title,
          message: e.detail.message,
          type: e.detail.type || 'info'
        });
      }
    };
    window.addEventListener('app:notification', handleNotification);

    const handleOpenLanguage = () => {
      setIsLanguageOpen(true);
    };
    window.addEventListener('app:openLanguageModal', handleOpenLanguage);
    window.addEventListener('app:openLanguage', handleOpenLanguage);

    const handlePantryAlert = (e: any) => {
      if (e.detail?.title && e.detail?.body) {
        const activeIsEn = getActiveLocale().startsWith('en');
        addNotification({
          title: e.detail.title,
          message: e.detail.body,
          type: 'warning',
          actionLabel: e.detail.actionLabel || (activeIsEn ? 'View Quick Dish 🍳' : 'Ver Prato Rápido 🍳'),
          onAction: () => {
            setActiveTab('quickdishes');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        });
      }
    };
    window.addEventListener('app:pantryExpiringAlert', handlePantryAlert);

    // Automatic detection and modal prompt for recipe shared via link or Stripe Checkout return
    try {
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        const tabParam = urlParams.get('tab');
        const checkoutStatus = urlParams.get('checkout_status');
        if (tabParam === 'pricing' || checkoutStatus) {
          navigateToTab('pricing');
        } else if (tabParam) {
          navigateToTab(tabParam);
        }
        const importB64 = urlParams.get('import_recipe');
        if (importB64) {
          const imported = decodeRecipeFromShareLink(importB64);
          if (imported && (imported.name || imported.title)) {
            setRecipeToImport(imported);
            setIsImportModalOpen(true);

            // Clean the query param from URL without refreshing the page
            const cleanUrl = window.location.pathname;
            window.history.replaceState({}, '', cleanUrl);
          }
        }
      }
    } catch (e) {
      console.warn('Erro ao processar parâmetros da URL:', e);
    }

    // Checker for scheduled recipe preparation reminders
    const checkRemindersInterval = setInterval(() => {
      try {
        const stored = window.localStorage.getItem('nutri-prep-reminders');
        if (!stored) return;
        
        const reminders = JSON.parse(stored);
        if (!Array.isArray(reminders) || reminders.length === 0) return;
        
        const now = new Date();
        const dateStr = now.toISOString().split('T')[0];
        const currentHour = now.getHours();
        const currentMinute = now.getMinutes();
        
        let updated = false;
        const remainingReminders = reminders.filter(reminder => {
          if (reminder.notified) return false;
          
          const [startHour, startMin] = reminder.startTime.split(':').map(Number);
          
          // Check if it matches the scheduled date and time has come
          const isToday = reminder.dateStr === dateStr;
          const hasTimeCome = currentHour > startHour || (currentHour === startHour && currentMinute >= startMin);
          
          if (isToday && hasTimeCome) {
            const activeIsEn = getActiveLocale().startsWith('en');
            // Trigger notification
            addNotification({
              title: activeIsEn ? 'Time to cook! 🍳' : `Hora de cozinhar! 🍳`,
              message: activeIsEn
                ? `Start preparing "${reminder.recipeName}". Estimated time: ${reminder.prepTime}. Planned serving time: ${reminder.targetTime}.`
                : `Inicie o preparo de "${reminder.recipeName}". Tempo estimado: ${reminder.prepTime}. Horário planejado para servir: ${reminder.targetTime}.`,
              type: 'info'
            });
            
            // Try to trigger standard browser notification
            try {
              if ('Notification' in window && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                new Notification(activeIsEn ? 'Time to cook! 🍳' : `Hora de cozinhar! 🍳`, {
                  body: activeIsEn
                    ? `Start preparing "${reminder.recipeName}" to eat at ${reminder.targetTime}.`
                    : `Inicie o preparo de "${reminder.recipeName}" para comer às ${reminder.targetTime}.`,
                  icon: '/icon.png'
                });
              }
            } catch (err) {
              console.warn("Could not trigger system push notification:", err);
            }
            
            updated = true;
            return false; // remove from list since it has fired
          }
          
          return true; // keep in list
        });
        
        if (updated) {
          window.localStorage.setItem('nutri-prep-reminders', JSON.stringify(remainingReminders));
          // Dispatch custom event to notify components that reminders changed
          window.dispatchEvent(new CustomEvent('app:prep-reminders-updated'));
        }
      } catch (err) {
        console.warn("Error checking prep reminders:", err);
      }
    }, 10000); // Check every 10 seconds for precise triggers

    return () => {
      window.removeEventListener('app:navigate', handleNavigate);
      window.removeEventListener('app:changeTab', handleNavigate);
      window.removeEventListener('app:openQuickDishes', handleOpenQuickDishes);
      window.removeEventListener('app:notification', handleNotification);
      window.removeEventListener('app:openLanguageModal', handleOpenLanguage);
      window.removeEventListener('app:openLanguage', handleOpenLanguage);
      window.removeEventListener('app:pantryExpiringAlert', handlePantryAlert);
      clearInterval(checkRemindersInterval);
    };
  }, []);

  useMealPushNotifications(profile, addNotification);
  useMealReminders(profile);
  useSolarCircadianNotification(profile, addNotification, updateProfile);
  usePantrySpoilageChecker(profile);

  const [isRestMenuOpen, setIsRestMenuOpen] = useState(false);
  const {
    config: restModeConfig,
    evaluation: restModeEval,
    isPreviewActive: isRestPreview,
    togglePreview: toggleRestPreview,
    markManualDarkOverride,
  } = useRestModeScheduler({
    profile,
    isDarkMode,
    setIsDarkMode,
    addNotification,
  });

  // Pré-aquecimento em segundo plano de imagens do catálogo para suporte offline robusto
  useEffect(() => {
    const timer = setTimeout(() => {
      prefetchCuratedRecipeCatalog();
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  // Rotina periódica em segundo plano de backup de dados críticos para storage/Firestore
  useEffect(() => {
    const cleanupBackupScheduler = initPeriodicBackupScheduler();
    return () => {
      cleanupBackupScheduler();
    };
  }, []);

  useEffect(() => {
    if (!SHOW_EXTRAS || !profile) return;
    const today = new Date().toISOString().split('T')[0];
    const hasSleepToday = profile.sleepLogs?.some(log => log.date.startsWith(today));
    
    // Using sessionStorage so we only nudge once per day/session
    try {
      if (!hasSleepToday && !window.sessionStorage.getItem('habits_nudge')) {
        window.sessionStorage.setItem('habits_nudge', 'true');
        setTimeout(() => {
          const activeIsEn = getActiveLocale().startsWith('en');
          addNotification({
            title: activeIsEn ? 'Smart Tip' : 'Dica Inteligente',
            message: activeIsEn
              ? 'How did you sleep and hydrate today? Log your habits for more accurate AI insights.'
              : 'Como você dormiu e se hidratou hoje? Registre seus hábitos para análises mais precisas da IA.',
            type: 'info'
          });
        }, 6000);
      }
    } catch(e) {
      console.warn('Storage blocked:', e);
    }
  }, [profile?.sleepLogs]);

  const handleLogIntake = (log: IntakeLog) => {
    const logWithId: IntakeLog = {
      ...log,
      id: log.id || `intake_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
    };
    const newProfile = profile ? {
      ...profile,
      intakeLogs: [...(profile.intakeLogs || []).filter(l => l.id !== logWithId.id), logWithId]
    } : null;
    
    if (newProfile) {
      updateProfile(newProfile);
      awardPoints(15, isEn ? 'Meal logged in plan' : 'Refeição registrada no plano');
    }

    if (user) {
      logIntakeToFirestore(logWithId).catch(err => {
        console.warn('Syncing intake log directly to Firestore warning:', err);
      });
    }
  };

  useEffect(() => {
    const themeColor = isDarkMode ? '#0B0F14' : '#f4f9f6';
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
      document.documentElement.style.colorScheme = 'dark';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.documentElement.style.colorScheme = 'light';
    }
    document.documentElement.style.backgroundColor = themeColor;
    document.body.style.backgroundColor = themeColor;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', themeColor);
    }
    const appleMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (appleMeta) {
      appleMeta.setAttribute('content', isDarkMode ? 'black-translucent' : 'default');
    }
  }, [isDarkMode]);

  useEffect(() => {
    const storedContrast = window.localStorage.getItem('nutri-high-contrast') === 'true';
    const isHighContrast = profile?.highContrast !== undefined ? profile.highContrast : storedContrast;
    if (isHighContrast) {
      document.documentElement.classList.add('high-contrast');
    } else {
      document.documentElement.classList.remove('high-contrast');
    }
  }, [profile?.highContrast]);

  const mealPlan = profile?.mealPlan || {};
  const savedRecipes = profile?.savedRecipes || [];

  const handleSaveRecipe = (recipe: Recipe) => {
    updateProfile(prev => {
      if (!prev) return prev;
      const prevRecipes = prev.savedRecipes || [];
      if (prevRecipes.find(r => r.id === recipe.id)) return prev;
      awardPoints(20, isEn ? 'New recipe generated' : 'Nova receita gerada');
      return { ...prev, savedRecipes: [recipe, ...prevRecipes] };
    });
  };

  useEffect(() => {
    prefetchMealImages(profile?.mealPlan);
  }, [profile?.mealPlan]);

  const awardPoints = (amount: number, reason: string) => {
    updateProfile(prev => {
      if (!prev) return prev;
      const newPoints = (prev.points || 0) + amount;
      const newEntry = {
        id: crypto.randomUUID(),
        date: new Date().toISOString(),
        amount,
        reason
      };
      const updatedProfile = {
        ...prev,
        points: newPoints,
        level: calculateLevelFromPoints(newPoints),
        pointsHistory: [...(prev.pointsHistory || []), newEntry]
      };
      
      addNotification({
        title: t('points_acquired', 'Pontos Adquiridos!'),
        message: `${reason} (+${amount} XP)`,
        type: 'point'
      });

      return updatedProfile;
    });
  };

  const handleUpdatePlan = (day: string, mealName: string, recipeId: string | null, recipeObj?: Recipe) => {
    updateProfile(prev => {
      if (!prev) return prev;
      const prevPlan = prev.mealPlan || {};
      const newPlan = { ...prevPlan };
      if (!newPlan[day]) {
        newPlan[day] = { date: day, meals: {} };
      }
      
      let newRecipes = prev.savedRecipes || [];

      if (recipeObj) {
        newPlan[day].meals[mealName as 'breakfast' | 'lunch' | 'snack' | 'dinner'] = recipeObj;
        const isAutoPlaceholder = typeof recipeObj.id === 'string' && recipeObj.id.startsWith('auto-');
        if (!isAutoPlaceholder && !newRecipes.find(r => r.id === recipeObj.id)) {
          newRecipes = [recipeObj, ...newRecipes];
        }
      } else if (recipeId) {
        const recipe = newRecipes.find(r => r.id === recipeId);
        if (recipe) {
          newPlan[day].meals[mealName as 'breakfast' | 'lunch' | 'snack' | 'dinner'] = recipe;
        }
      } else {
        delete newPlan[day].meals[mealName as 'breakfast' | 'lunch' | 'snack' | 'dinner'];
      }
      
      return { ...prev, mealPlan: newPlan, savedRecipes: newRecipes };
    });
  };

  const handleApplyWeeklyPlan = (generatedPlan: MealPlan) => {
    updateProfile(prev => {
      if (!prev) return prev;
      const mergedPlan: MealPlan = { ...(prev.mealPlan || {}) };
      let updatedRecipes = [...(prev.savedRecipes || [])];
      const existingIds = new Set(updatedRecipes.map(r => r.id));

      Object.entries(generatedPlan || {}).forEach(([day, dayObj]) => {
        if (!dayObj || !dayObj.meals) return;
        mergedPlan[day] = {
          date: day,
          meals: {
            ...(mergedPlan[day]?.meals || {}),
            ...dayObj.meals,
          },
        };
        Object.values(dayObj.meals).forEach(rec => {
          const isAutoPlaceholder = typeof rec?.id === 'string' && rec.id.startsWith('auto-');
          if (rec && rec.id && !isAutoPlaceholder && !existingIds.has(rec.id)) {
            updatedRecipes.unshift(rec);
            existingIds.add(rec.id);
          }
        });
      });

      return { ...prev, mealPlan: mergedPlan, savedRecipes: updatedRecipes };
    });
  };

  // Safety timer to prevent authLoading from stalling renderContent indefinitely
  const [authTimedOut, setAuthTimedOut] = useState(false);
  useEffect(() => {
    if (authLoading) {
      const timer = setTimeout(() => {
        console.warn('[NutriAI Boot] authLoading demorando mais de 1.8s, forçando liberação de tela.');
        setAuthTimedOut(true);
      }, 1800);
      return () => clearTimeout(timer);
    } else {
      setAuthTimedOut(false);
    }
  }, [authLoading]);

  const effectiveAuthLoading = authLoading && !authTimedOut;

  // Track boot state transitions
  useEffect(() => {
    if (!effectiveAuthLoading) {
      bootManager.setStage('READY', 'Autenticação resolvida, aplicação pronta para exibição.');
      bootManager.dismissHtmlLoader();
    }
  }, [effectiveAuthLoading]);

  // Safety timeout while waiting for initial profile hydration of authenticated UID
  const [profileWaitTimedOut, setProfileWaitTimedOut] = useState(false);
  useEffect(() => {
    if (!user?.uid || (profile && profile.id === user.uid)) {
      setProfileWaitTimedOut(false);
      return;
    }
    const timer = setTimeout(() => {
      setProfileWaitTimedOut(true);
    }, 2800);
    return () => clearTimeout(timer);
  }, [user?.uid, profile?.id]);

  const renderContent = () => {
    if (effectiveAuthLoading) {
      return (
        <div className="w-full min-h-screen min-h-[100dvh] pb-[env(safe-area-inset-bottom,0px)] bg-[#f4f9f6] dark:bg-[#0B0F14] flex flex-col items-center justify-center px-4 box-border overflow-x-clip">
          {!showSplash && <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500"></div>}
        </div>
      );
    }

    if (!user) {
      return showLogin
        ? <Login onBackToLanding={() => setShowLogin(false)} />
        : <PublicLandingPage onLogin={() => setShowLogin(true)} />;
    }

    // Strict email verification enforcement across all environments
    if (!emailVerified && !user.emailVerified) {
      return (
        <VerifyEmailScreen
          user={user}
          onVerified={async () => {
            await refreshUser();
          }}
        />
      );
    }

    if (isLocked) {
      return (
        <LockScreen 
          onUnlock={() => setIsLocked(false)} 
          userEmail={user.email} 
          onDisableBiometric={() => {
            try {
              window.localStorage.removeItem('nutri-biometric-enabled');
            } catch(e) {}
            setIsLocked(false);
          }}
          isDarkMode={isDarkMode}
          onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
        />
      );
    }

    const isProfileReadyForUser = Boolean(profile && (!user.uid || profile.id === user.uid));
    if (!isProfileReadyForUser && (!profileWaitTimedOut || isSyncing)) {
      return (
        <div className="w-full min-h-screen min-h-[100dvh] pb-[env(safe-area-inset-bottom,0px)] bg-[#f4f9f6] dark:bg-[#0B0F14] flex flex-col items-center justify-center gap-3 px-4 box-border overflow-x-clip text-center">
          <div className="animate-spin rounded-full h-9 w-9 border-b-2 border-emerald-500"></div>
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {isEn ? 'Loading your profile...' : 'Carregando seu perfil...'}
          </p>
        </div>
      );
    }

    const activeProfileForUser = isProfileReadyForUser ? profile : null;
    const needsOnboarding = !activeProfileForUser || !isOnboardingCompleted(activeProfileForUser);

    if (needsOnboarding || isOnboardingModalForced) {
      const zeroedDraftProfile: UserProfile = activeProfileForUser || {
        id: user.uid,
        name: user.displayName || '',
        email: user.email || '',
        restrictions: [],
        allergies: [],
        equipment: [],
        goals: '',
        onboardingCompleted: false,
        plan: 'Free',
        isPremium: false,
        subscriptionStatus: 'inactive',
        points: 0,
        streak: 0,
        level: 1,
        badges: [],
        intakeLogs: [],
        hydrationLogs: [],
        progressLogs: [],
        workoutLogs: [],
        sleepLogs: [],
        emotionalLogs: [],
        fastingLogs: [],
        bloodPressureLogs: [],
        bodyMonitorLogs: [],
        notes: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      return (
        <div className="w-full min-h-screen min-h-[100dvh] pb-[env(safe-area-inset-bottom,0px)] bg-[#f4f9f6] dark:bg-[#0B0F14] flex flex-col items-center justify-center px-4 box-border overflow-x-clip">
          <OnboardingModal
            isOpen={true}
            initialProfile={zeroedDraftProfile}
            onClose={needsOnboarding ? undefined : () => setIsOnboardingModalForced(false)}
            onComplete={(completedProfile) => {
              const mergedProfile: UserProfile = {
                ...completedProfile,
                id: user?.uid || completedProfile.id,
                email: activeProfileForUser?.email || user?.email || completedProfile.email || '',
                onboardingCompleted: true,
              };
              updateProfile(mergedProfile);
              setIsOnboardingModalForced(false);
              addNotification({
                title: isEn ? 'Profile & Goals Calculated!' : 'Perfil e Metas Calculados!',
                message: isEn
                  ? `Your daily goal has been set: ${mergedProfile.dailyGoals?.kcal} kcal, ${mergedProfile.dailyGoals?.proteinG} g protein, and ${mergedProfile.dailyGoals?.waterMl} ml water.`
                  : `Sua meta diária foi definida: ${mergedProfile.dailyGoals?.kcal} kcal, ${mergedProfile.dailyGoals?.proteinG} g de proteína e ${mergedProfile.dailyGoals?.waterMl} ml de água.`,
                type: 'success',
              });
            }}
          />
        </div>
      );
    }

    return (
      <div className="w-full min-h-screen min-h-[100dvh] flex flex-col bg-[#f4f9f6] dark:bg-[#0B0F14] overflow-x-clip box-border text-slate-800 dark:text-slate-100 font-sans relative selection:bg-emerald-500/20 selection:text-emerald-400 transition-colors duration-500">
        <motion.div 
          className="flex-1 flex flex-col w-full min-h-0 min-w-0 max-w-full"
          initial={{ opacity: 0 }}
          animate={{ opacity: showSplash ? 0 : 1 }}
          transition={{ duration: 1, ease: "easeOut" }}
        >
          {/* Mesh Background */}
        <div className="fixed inset-0 z-0 pointer-events-none">
          <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] rounded-full bg-teal-200/30 dark:bg-teal-900/30 blur-[100px] transition-colors duration-1000"></div>
          <div className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] rounded-full bg-emerald-100/40 dark:bg-emerald-900/20 blur-[120px] transition-colors duration-1000"></div>
          <div className="absolute top-[20%] right-[10%] w-[40%] h-[40%] rounded-full bg-slate-200/50 dark:bg-slate-800/40 blur-[100px] transition-colors duration-1000"></div>
        </div>

        <Suspense fallback={null}>
          <SmartHydrationBanner 
            profile={profile} 
            onUpdateProfile={(updatedOrFn) =>
              updateProfile(prev =>
                typeof updatedOrFn === 'function'
                  ? updatedOrFn(prev)
                  : prev
                  ? { ...prev, ...updatedOrFn }
                  : null
              )
            }
            onAwardPoints={awardPoints}
            onNavigateToHabits={SHOW_EXTRAS ? () => navigateToTab('habits') : undefined}
          />
        </Suspense>

        <div className="sticky top-0 z-20 w-full">
        <header className="relative z-30 clay-panel !rounded-none backdrop-blur-md border-b border-white/60 dark:border-slate-800/50 transition-colors duration-500 w-full flex items-center justify-center">
          <div className="w-full max-w-full md:max-w-[780px] lg:max-w-[1040px] xl:max-w-[1160px] mx-auto px-3 sm:px-6 py-2.5 md:py-0 md:h-[64px] flex flex-col md:flex-row md:items-center md:justify-between gap-2 md:gap-3 min-w-0">
            {/* Mobile Row 1 (Logo + Idioma & Tema) / Desktop Left (Logo) */}
            <div className="flex items-center justify-between gap-2 w-full md:w-auto md:shrink-0 min-w-0">
              <motion.div
                className="flex items-center gap-1.5 sm:gap-2.5 text-emerald-600 dark:text-emerald-400 shrink-0 cursor-pointer select-none"
                animate={{
                  rotate: [0, 0, -4, 4, -3, 3, 0, 0],
                  y: [0, 0, -3, 1, -2, 0, 0, 0],
                  scale: [1, 1, 1.05, 0.98, 1.02, 1, 1, 1]
                }}
                transition={{
                  duration: 5,
                  repeat: Infinity,
                  ease: "easeInOut",
                  times: [0, 0.72, 0.76, 0.81, 0.86, 0.91, 0.96, 1]
                }}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => {
                  playSfx('tap');
                  navigateToTab(DEFAULT_LANDING_TAB);
                }}
              >
                <motion.div
                  animate={{
                    scale: [1, 1, 1.06, 0.98, 1.03, 1, 1, 1]
                  }}
                  transition={{
                    duration: 5,
                    repeat: Infinity,
                    ease: "easeInOut",
                    times: [0, 0.72, 0.76, 0.81, 0.86, 0.91, 0.96, 1]
                  }}
                  className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl overflow-hidden ring-1 ring-emerald-500/60 bg-[#061313] shadow-sm shrink-0"
                >
                  <img
                    src="/assets/nutriai-symbol.png"
                    alt="NutriAI"
                    className="w-full h-full object-contain"
                  />
                </motion.div>
                <span className="font-serif text-lg sm:text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400 leading-none whitespace-nowrap">NutriAI</span>
              </motion.div>

              {/* Mobile Row 1 Quick Controls: Idioma & Tema */}
              <div className="flex md:hidden items-center gap-1.5 shrink-0">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    playSfx('tap');
                    vibrate(10);
                    setIsLanguageOpen(true);
                  }}
                  className="h-8 px-2.5 rounded-full border border-slate-200 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/75 text-slate-700 dark:text-slate-200 hover:text-emerald-600 hover:border-emerald-500/60 dark:hover:text-emerald-400 transition-colors shrink-0 cursor-pointer flex items-center gap-1.5 text-xs font-semibold shadow-sm whitespace-nowrap"
                  aria-label={isEn ? 'Language: switch app language' : 'Idioma: mudar idioma do aplicativo'}
                  title={isEn ? 'Language: switch app language' : 'Idioma: mudar idioma do aplicativo'}
                  id="header-language-trigger-btn-mobile"
                >
                  <Globe className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>{isEn ? 'Language' : 'Idioma'}</span>
                </motion.button>

                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    window.localStorage.setItem('nutri-dark-mode-manual', 'true');
                    markManualDarkOverride();
                    setIsDarkMode(!isDarkMode);
                  }}
                  className="h-8 px-2.5 rounded-full border border-slate-200 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/75 text-slate-700 dark:text-slate-200 hover:text-amber-600 hover:border-amber-400/70 dark:hover:text-amber-300 transition-colors shrink-0 flex items-center gap-1.5 text-xs font-semibold shadow-sm cursor-pointer whitespace-nowrap"
                  aria-label={
                    isDarkMode
                      ? (isEn ? 'Theme: switch to light mode' : 'Tema: alternar para modo claro')
                      : (isEn ? 'Theme: switch to dark mode' : 'Tema: alternar para modo escuro')
                  }
                  title={
                    isDarkMode
                      ? (isEn ? 'Theme: switch to light mode' : 'Tema: alternar para modo claro')
                      : (isEn ? 'Theme: switch to dark mode' : 'Tema: alternar para modo escuro')
                  }
                  id="header-theme-toggle-btn-mobile"
                >
                  {isDarkMode ? (
                    <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-slate-700 dark:text-slate-200 shrink-0" />
                  )}
                  <span>{isEn ? 'Theme' : 'Tema'}</span>
                </motion.button>
              </div>
            </div>

            {/* Global Search Bar (Tablet & Desktop single-row center) */}
            <div className="hidden md:flex flex-1 min-w-[170px] max-w-[360px] mx-1 lg:mx-3 justify-center">
              <Suspense fallback={null}>
                <GlobalSearch
                  variant="desktop"
                  showDesktopVoiceBtn={false}
                  activeTab={activeTab}
                  onNavigate={navigateToTab}
                  isDarkMode={isDarkMode}
                />
              </Suspense>
            </div>

            {/* Mobile Row 2 (Buscar + Falar com a Malu) / Desktop Right Action Pills */}
            <div className="grid grid-cols-2 gap-2 w-full md:w-auto md:flex md:items-center md:gap-2 shrink-0 min-w-0">
              {/* Mobile Labeled Search Pill */}
              <div className="md:hidden min-w-0 w-full">
                <Suspense fallback={null}>
                  <GlobalSearch
                    variant="mobile"
                    showMobileVoiceBtn={false}
                    activeTab={activeTab}
                    onNavigate={navigateToTab}
                    isDarkMode={isDarkMode}
                  />
                </Suspense>
              </div>

              {/* Falar com a Nuci (Voice / Nuci Assistant Trigger) */}
              <motion.button
                type="button"
                data-testid="header-malu-voice-btn"
                data-malu-voice-id="Aoede"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={handleToggleMaluVoice}
                aria-pressed={isMaluActive}
                aria-label={
                  isMaluActive
                    ? (isEn ? 'Talk to Nuci: stop voice assistant' : 'Falar com a Nuci: encerrar assistente de voz')
                    : (isEn ? 'Talk to Nuci: activate voice assistant' : 'Falar com a Nuci: ativar assistente de voz')
                }
                title={
                  isMaluActive
                    ? (isEn ? 'Talk to Nuci: click to stop voice assistant' : 'Falar com a Nuci: clique para encerrar a assistente de voz')
                    : (isEn ? 'Talk to Nuci: activate voice command and nutrition assistant' : 'Falar com a Nuci: abrir comando de voz e assistente nutricional')
                }
                id="header-malu-voice-btn"
                className={`w-full md:w-auto h-10 px-3 md:px-3.5 rounded-full border transition-all shrink-0 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold shadow-sm cursor-pointer min-w-0 whitespace-nowrap ${
                  isMaluActive
                    ? 'bg-gradient-to-r from-[#16C784] to-[#10B981] text-slate-950 border-emerald-400 ring-2 ring-emerald-400/40'
                    : 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 hover:border-emerald-400'
                }`}
              >
                {isMaluActive ? (
                  <MicOff className="w-4 h-4 shrink-0 animate-pulse" />
                ) : (
                  <Mic className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                <span className="truncate">
                  {maluStage === 'speaking'
                    ? (isEn ? 'Nuci speaking…' : 'Nuci falando…')
                    : maluStage === 'transcribing' || maluStage === 'thinking'
                    ? (isEn ? 'Thinking…' : 'Pensando…')
                    : isMaluActive || maluStage === 'listening'
                    ? (isEn ? 'Listening…' : 'Ouvindo Nuci')
                    : (isEn ? 'Talk to Nuci' : 'Falar com a Nuci')}
                </span>
              </motion.button>

              {/* Desktop Language Switcher Pill */}
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  playSfx('tap');
                  vibrate(10);
                  setIsLanguageOpen(true);
                }}
                className="hidden md:inline-flex h-10 px-3.5 rounded-full border border-slate-200 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/75 text-slate-700 hover:text-emerald-600 hover:border-emerald-500/60 dark:text-slate-200 dark:hover:text-emerald-400 transition-colors shrink-0 cursor-pointer items-center gap-1.5 text-xs sm:text-sm font-semibold shadow-sm whitespace-nowrap"
                aria-label={isEn ? 'Language: switch app language' : 'Idioma: mudar idioma do aplicativo'}
                title={isEn ? 'Language: switch app language' : 'Idioma: mudar idioma do aplicativo'}
                id="header-language-trigger-btn"
              >
                <Globe className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{isEn ? 'Language' : 'Idioma'}</span>
              </motion.button>

              {/* Desktop Dark/Light Theme Toggle Pill */}
              <motion.button
                type="button"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  window.localStorage.setItem('nutri-dark-mode-manual', 'true');
                  markManualDarkOverride();
                  setIsDarkMode(!isDarkMode);
                }}
                className="hidden md:inline-flex h-10 px-3.5 rounded-full border border-slate-200 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/75 text-slate-700 hover:text-amber-600 hover:border-amber-400/70 dark:text-slate-200 dark:hover:text-amber-300 transition-colors shrink-0 items-center gap-1.5 text-xs sm:text-sm font-semibold shadow-sm cursor-pointer whitespace-nowrap"
                aria-label={
                  isDarkMode
                    ? (isEn ? 'Theme: switch to light mode' : 'Tema: alternar para modo claro')
                    : (isEn ? 'Theme: switch to dark mode' : 'Tema: alternar para modo escuro')
                }
                title={
                  isDarkMode
                    ? (isEn ? 'Theme: switch to light mode' : 'Tema: alternar para modo claro')
                    : (isEn ? 'Theme: switch to dark mode' : 'Tema: alternar para modo escuro')
                }
                id="header-theme-toggle-btn"
              >
                {isDarkMode ? (
                  <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-700 dark:text-slate-200 shrink-0" />
                )}
                <span>{isEn ? 'Theme' : 'Tema'}</span>
              </motion.button>

              {/* Extra topbar controls hidden cleanly when SHOW_EXTRAS is false */}
              {SHOW_EXTRAS && (
                <>
                  {/* Feedback Button */}
                  <motion.button
                    whileHover={{ scale: 1.06, y: -0.5 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => {
                      playSfx('tap');
                      setIsFeedbackOpen(true);
                    }}
                    className="relative w-8 h-8 sm:w-10 sm:h-10 rounded-full p-[1.5px] overflow-hidden shrink-0 shadow-[0_0_12px_rgba(16,185,129,0.3)] dark:shadow-[0_0_15px_rgba(255,255,255,0.12)] focus:outline-none cursor-pointer flex items-center justify-center"
                    title={t('leave_feedback', 'Deixe sua opinião')}
                    id="header-feedback-trigger-btn"
                  >
                    <div className="absolute inset-0 bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 dark:from-emerald-500 dark:via-teal-400 dark:to-emerald-500 animate-pulse" />
                    <div className="relative flex items-center justify-center rounded-full bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 w-full h-full">
                      <MessageSquare className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 shrink-0" />
                    </div>
                  </motion.button>

                  {/* Reading Mode */}
                  <motion.button
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => {
                      playSfx('crystal');
                      vibrate(15);
                      const next = !isReadingMode;
                      setIsReadingMode(next);
                      window.dispatchEvent(new CustomEvent('app:reading-mode-changed', { detail: next }));
                    }}
                    className={`relative w-8 h-8 sm:w-10 sm:h-10 rounded-full transition-all shrink-0 flex items-center justify-center cursor-pointer ${
                      isReadingMode
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 ring-2 ring-emerald-400'
                        : 'text-slate-600 hover:text-emerald-500 hover:bg-emerald-50 dark:text-slate-300 dark:hover:text-emerald-400 dark:hover:bg-slate-800'
                    }`}
                    title={isReadingMode ? t('reading_mode_disable', 'Desativar Modo de Leitura') : t('reading_mode_enable', 'Ativar Modo de Leitura')}
                    id="header-reading-mode-toggle-btn"
                  >
                    <BookOpen className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                    {isReadingMode && (
                      <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-amber-400 rounded-full border-2 border-white dark:border-slate-900" />
                    )}
                  </motion.button>

                  {/* PWA Install Button */}
                  <Suspense fallback={null}>
                    <PWAInstallButton variant="header" />
                  </Suspense>

                  {/* Interactive Tour Button */}
                  <motion.button
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => {
                      playSfx('crystal');
                      vibrate(15);
                      window.dispatchEvent(new CustomEvent('app:openWelcomeTour', { detail: { mode: 'introjs' } }));
                    }}
                    className="w-8 h-8 sm:w-10 sm:h-10 rounded-full text-slate-600 hover:text-emerald-500 hover:bg-emerald-50 dark:text-slate-300 dark:hover:text-emerald-400 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer flex items-center justify-center"
                    title={t('start_tour', 'Iniciar Tour Interativo')}
                    id="header-tour-trigger-btn"
                  >
                    <HelpCircle className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-emerald-500" />
                  </motion.button>

                  {/* Rest Mode */}
                  <div className="relative">
                    <motion.button
                      whileHover={{ scale: 1.06 }}
                      whileTap={{ scale: 0.94 }}
                      type="button"
                      id="header-rest-mode-btn"
                      data-testid="header-rest-mode-btn"
                      onClick={() => {
                        playSfx('tap');
                        vibrate(10);
                        setIsRestMenuOpen((prev) => !prev);
                      }}
                      className={`relative w-8 h-8 sm:w-10 sm:h-10 rounded-full transition-all shrink-0 flex items-center justify-center cursor-pointer ${
                        restModeEval.isEffectiveActive
                          ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30 ring-2 ring-indigo-400'
                          : restModeConfig.enabled
                          ? 'text-indigo-600 bg-indigo-50 hover:bg-indigo-100 dark:text-indigo-400 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/60'
                          : 'text-slate-600 hover:text-indigo-500 hover:bg-indigo-50 dark:text-slate-300 dark:hover:text-indigo-400 dark:hover:bg-slate-800'
                      }`}
                      title={t('rest_mode_header_title', 'Modo Descanso Agendado')}
                    >
                      <BedDouble className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                      {(restModeConfig.enabled || restModeEval.isEffectiveActive) && (
                        <span
                          className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-slate-900 ${
                            restModeEval.isEffectiveActive ? 'bg-amber-400 animate-pulse' : 'bg-indigo-500'
                          }`}
                        />
                      )}
                    </motion.button>

                    {isRestMenuOpen && (
                      <div
                        data-testid="header-rest-mode-popover"
                        className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-4 z-50 space-y-3 text-left"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <BedDouble className="w-4 h-4 text-indigo-500" />
                            <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                              {t('rest_mode_title', 'Modo Descanso')}
                            </span>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300">
                            {restModeEval.isEffectiveActive
                              ? `${t('rest_mode_active_short', 'Ativo')} • ${restModeEval.brightnessPercent}%`
                              : restModeConfig.enabled
                              ? `${restModeConfig.startTime} – ${restModeConfig.endTime}`
                              : t('rest_mode_off_short', 'Desativado')}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-100 dark:border-slate-800">
                          <span>{t('rest_mode_auto_schedule', 'Agendamento automático')}</span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = saveLocalRestModeConfig({
                                ...restModeConfig,
                                enabled: !restModeConfig.enabled,
                                pausedCycleKey: undefined,
                                updatedAt: new Date().toISOString(),
                              });
                              window.dispatchEvent(new CustomEvent('nutri:rest-mode-updated', { detail: next }));
                              updateProfile((prev) => (prev ? { ...prev, restModeConfig: next } : prev));
                            }}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                              restModeConfig.enabled ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-600'
                            }`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                                restModeConfig.enabled ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="flex flex-col gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              toggleRestPreview();
                            }}
                            className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors cursor-pointer border border-indigo-200/70 dark:border-indigo-800/60"
                          >
                            {isRestPreview
                              ? t('rest_mode_stop_preview', 'Encerrar Prévia')
                              : t('rest_mode_test_now', 'Testar Modo Descanso Agora')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsRestMenuOpen(false);
                              setActiveTab('profile');
                            }}
                            className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer border-none"
                          >
                            {t('rest_mode_configure_hours', 'Configurar Horários e Brilho')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <div className="relative z-[15] w-full">
          <DraggableNav activeTab={activeTab} onTabChange={navigateToTab} />
        </div>
        </div>

      {/* PartnerBanner removed */}

      <main className={`relative z-10 flex-1 flex flex-col min-h-0 min-w-0 w-full mx-auto transition-all duration-500 ${
        activeTab === 'frescor' 
        ? 'max-w-none px-0 py-0 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))]' 
        : activeTab === 'partner'
        ? 'w-full max-w-full md:max-w-[780px] lg:max-w-[1040px] xl:max-w-[1160px] px-4 sm:px-6 py-0 md:py-12 pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))]'
        : 'w-full max-w-full md:max-w-[780px] lg:max-w-[1040px] xl:max-w-[1160px] px-4 sm:px-6 py-6 md:py-10 pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))]'
      }`}>
        <LayoutAnimationProvider animationKey={`${activeTab}-${currentAppLang}`}>
          <ErrorBoundary>
            <Suspense fallback={<LazyTabLoader label={t('loading_module', 'Carregando módulo inteligente...')} />}>
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 12, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                className="w-full max-w-full min-w-0 flex flex-col gap-6"
              >
              {SHOW_EXTRAS && (activeTab === 'generator' || activeTab === 'plan') && (
                <FoodGalleryBanner 
                  onNavigateToMarket={() => navigateToTab('market')} 
                  isGenerating={isRecipesGenerating} 
                  recipesCount={savedRecipes.length}
                />
              )}
              {SHOW_EXTRAS && activeTab === 'assistant360' && (
                <Assistant360 
                  profile={profile} 
                  onNavigate={(tab) => {
                    if (tab === 'live') {
                      unlockAudio();
                      if (!isIdleMounted) {
                        setPendingMaluActivation(true);
                        setIsIdleMounted(true);
                      } else {
                        window.dispatchEvent(new CustomEvent('app:openLiveAssistant'));
                      }
                    } else {
                      navigateToTab(tab);
                    }
                  }} 
                  onLogIntake={handleLogIntake}
                  onUpdateProfile={updateProfile}
                  activeTab={activeTab}
                  addNotification={addNotification}
                />
              )}
              {activeTab === 'quickdishes' && (
                <QuickDishes
                  profile={profile}
                  onSaveRecipe={handleSaveRecipe}
                  onAwardPoints={awardPoints}
                  onUpdateProfile={updateProfile}
                />
              )}
                {activeTab === 'generator' && (
                  <Generator initialIngredients={quickRecipeIngredient} 
                    onSaveRecipe={handleSaveRecipe} 
                    profile={profile} 
                    onAwardPoints={awardPoints} 
                    onGeneratingChange={setIsRecipesGenerating}
                  />
                )}
                {SHOW_EXTRAS && activeTab === 'juice' && (
                  <JuiceGenerator profile={profile} onAwardPoints={awardPoints} />
                )}
                {SHOW_EXTRAS && activeTab === 'habits' && (
                  <HabitTracker 
                    profile={profile} 
                    onUpdateProfile={(updated) => updateProfile(prev => prev ? { ...prev, ...updated } : null)} 
                    onAwardPoints={awardPoints}
                    addNotification={addNotification}
                  />
                )}
                {SHOW_EXTRAS && activeTab === 'notes' && (
                  <Notebook 
                    profile={profile} 
                    onUpdateProfile={(updated) => updateProfile(prev => prev ? { ...prev, ...updated } : null)} 
                    onAwardPoints={awardPoints}
                  />
                )}
                {SHOW_EXTRAS && activeTab === 'bloodpressure' && (
                  <BloodPressureTracker 
                    profile={profile} 
                    onUpdateProfile={(updated) => updateProfile(prev => prev ? { ...prev, ...updated } : null)} 
                    onAwardPoints={awardPoints}
                  />
                )}
                {SHOW_EXTRAS && activeTab === 'glucose' && (
                  <GlucoseTracker />
                )}
                {SHOW_EXTRAS && activeTab === 'barcode' && (
                  <BarcodeScanner profile={profile} />
                )}
                {activeTab === 'allergy' && (
                  <FoodAllergyDetector />
                )}
                {SHOW_EXTRAS && activeTab === 'comparer' && (
                  <ProductComparer />
                )}
                {SHOW_EXTRAS && activeTab === 'emotional' && (
                  <EmotionalTracker 
                    profile={profile} 
                    onUpdateLogs={(newLogs) => updateProfile(prev => prev ? { ...prev, emotionalLogs: newLogs } : null)} 
                  />
                )}
                {activeTab === 'plan' && (
                  <MealPlanView 
                    mealPlan={mealPlan} 
                    savedRecipes={savedRecipes} 
                    onUpdatePlan={handleUpdatePlan}
                    onApplyWeeklyPlan={handleApplyWeeklyPlan}
                    onLogIntake={handleLogIntake}
                    profile={profile}
                    onGeneratingChange={setIsRecipesGenerating}
                    onUpdateProfile={updateProfile}
                  />
                )}
                {activeTab === 'coach' && (
                  <AdaptiveCoach 
                    profile={profile} 
                    onUpdateProfile={updateProfile}
                    onUpdatePlan={handleUpdatePlan}
                  />
                )}
                {activeTab === 'shopping' && (
                  <ShoppingListView mealPlan={mealPlan} />
                )}
                {activeTab === 'profile' && (
                  <Profile profile={profile} onSaveProfile={updateProfile} addNotification={addNotification} />
                )}
                {activeTab === 'admin' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('admin') === '1' && (
                  <AdminDashboard 
                    profile={profile} 
                    onNavigateTab={(tab) => setActiveTab(tab as any)} 
                  />
                )}
                {activeTab === 'gamification' && (
                  <GamificationCenter profile={profile} onUpdateProfile={updateProfile} />
                )}
                {activeTab === 'ranking' && (
                  <RankingView profile={profile} />
                )}
                {activeTab === 'market' && (
                  <Marketplace 
                    profile={profile} 
                    onUpdateCart={(cart) => updateProfile(prev => prev ? { ...prev, cart } : null)} 
                    onUpdateFavorites={(favorites) => updateProfile(prev => prev ? { ...prev, favorites } : null)}
                    onOpenPartner={() => setActiveTab('partner')}
                    onOpenMap={() => setActiveTab('frescor')}
                    addNotification={addNotification}
                  />
                )}
                {activeTab === 'frescor' && (
                  <FreshnessMap onBack={() => setActiveTab('market')} />
                )}
                {activeTab === 'trainer' && (
                  <PersonalTrainer profile={profile} onAwardPoints={awardPoints} onUpdateProfile={updateProfile} />
                )}
                {activeTab === 'wellness' && (
                  <WellnessHub profile={profile} onUpdateProfile={updateProfile} />
                )}
                {activeTab === 'prediction' && (
                  <ResultPrediction 
                    profile={profile} 
                    onUpdatePrediction={(prediction) => updateProfile(prev => prev ? { ...prev, prediction } : null)} 
                  />
                )}
                {activeTab === 'analyzer' && (
                  <PlateAnalyzer 
                    profile={profile} 
                    onUpdateProfile={(updated) => updateProfile(prev => prev ? { ...prev, ...updated } : null)}
                    onAwardPoints={awardPoints} 
                  />
                )}
                {activeTab === 'body' && (
                  <BodyAnalyzer 
                    profile={profile} 
                    onUpdateProfile={(updated) => updateProfile(prev => prev ? { ...prev, ...updated } : null)}
                    onAwardPoints={awardPoints} 
                  />
                )}
                {activeTab === 'evolution' && (
                  <PhotoEvolution profile={profile} onAwardPoints={awardPoints} />
                )}
                {activeTab === 'challenge' && (
                  <ChallengeView 
                    profile={profile} 
                    onUpdateProfile={updateProfile}
                    onUpdateChallenge={(challenge) => updateProfile(prev => prev ? { ...prev, currentChallenge: challenge } : null)} 
                    onAwardPoints={awardPoints}
                    onNavigate={(tab) => setActiveTab(tab as any)}
                    onSaveRecipe={handleSaveRecipe}
                  />
                )}
                {activeTab === 'swaps' && (
                  <SmartSwaps
                    profile={profile}
                    mealPlan={mealPlan}
                    onUpdatePlan={handleUpdatePlan}
                    onAwardPoints={awardPoints}
                  />
                )}
                {activeTab === 'dining' && (
                  <DiningOut profile={profile} onAwardPoints={awardPoints} />
                )}
                {activeTab === 'pricing' && (
                  <Pricing
                    profile={profile}
                    effectiveEntitlement={effectiveEntitlement}
                    onRefreshEntitlement={refreshEntitlement}
                  />
                )}
                {activeTab === 'partner' && (
                  <PartnerPortal onAwardPoints={awardPoints} />
                )}
                {activeTab === 'delivery' && (
                  <DeliveryPartnerPortal onBack={() => setActiveTab('market')} addNotification={addNotification} />
                )}
                {activeTab === 'academies' && (
                  <AcademyPortal />
                )}
                {activeTab === 'herbs' && (
                  <MedicinalHerbs />
                )}
                {activeTab === 'smartplate' && (
                  <SmartPlateCombiner onClose={() => setActiveTab('assistant360')} profile={profile} />
                )}
                {activeTab === 'fridge' && (
                  <SmartFridge onGenerateRecipeWithIngredient={(ing) => { setQuickRecipeIngredient(ing); setActiveTab('generator'); }} />
                )}
                {activeTab === 'pantry' && (
                  <div className="max-w-6xl mx-auto px-4 py-6">
                    <PantryScanner 
                      profile={profile} 
                      onCookRecipe={(recipe) => {
                        handleSaveRecipe(recipe);
                        setActiveTab('generator');
                      }}
                      onNavigateToShopping={() => setActiveTab('shopping')}
                    />
                  </div>
                )}
                {activeTab === 'cooking_advisor' && (
                  <div className="max-w-4xl mx-auto px-4 py-6">
                    <AiCookingAdvisor profile={profile} />
                  </div>
                )}
                {activeTab === 'garden' && (
                  <SmartGarden />
                )}

                {/* Non-intrusive Sponsored Wellness Ad Unit (Google AdSense / AdMob & Resilient Fallback) */}
                {['market', 'generator', 'plan', 'feed', 'habits'].includes(activeTab) && (
                  <div className="max-w-6xl mx-auto w-full px-2 sm:px-4 mt-6">
                    <AdPlacement 
                      placementId={`nutri-tab-${activeTab}`}
                      format={activeTab === 'market' ? 'video' : 'banner'}
                      profile={profile}
                      conversionContext={activeTab}
                      experimentId="nutri_feed_ab_v1"
                      abTestMode="both"
                    />
                  </div>
                )}
              </motion.div>
            </Suspense>
            </ErrorBoundary>
        </LayoutAnimationProvider>
      </main>

      {isIdleMounted && (
        <Suspense fallback={null}>
          <LiveAssistant 
            profile={profile} 
            activeTab={activeTab}
            onNavigate={(tab) => setActiveTab(tab as any)}
            onOpenLanguage={() => setIsLanguageOpen(true)}
            onOpenFeedback={() => setIsFeedbackOpen(true)}
            onAwardPoints={awardPoints}
            onUpdateProfile={updateProfile}
            onStageChange={setMaluStage}
            autoActivatePending={pendingMaluActivation}
            onAutoActivateConsumed={() => setPendingMaluActivation(false)}
          />
          {/* Flag para exibir ou ocultar o botão flutuante de receitas mágicas (Chef FAB). Mude para true para reativar facilmente. */}
          {SHOW_CHEF_FAB && <MagicRecipeFAB profile={profile} />}
          
          <FeedbackSystem 
            profile={profile} 
            isOpen={isFeedbackOpen} 
            onClose={() => setIsFeedbackOpen(false)} 
            addNotification={addNotification} 
          />

          <LanguageModal
            isOpen={isLanguageOpen}
            onClose={() => setIsLanguageOpen(false)}
            profile={profile}
            onUpdateProfile={updateProfile}
          />

          <WelcomeTour 
            onNavigateTab={(tab) => {
              setActiveTab(tab as any);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </Suspense>
      )}

      <NotificationSystem 
        notifications={notifications} 
        onDismiss={(id) => setNotifications(prev => prev.filter(n => n.id !== id))} 
      />

      <ImportRecipeModal
        recipe={recipeToImport}
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onRecipeImported={(imported) => {
          addNotification({
            title: isEn ? 'Recipe Imported! 🍽️' : 'Receita Importada! 🍽️',
            message: isEn
              ? `"${imported.name}" was imported and saved to your NutriAI.`
              : `"${imported.name}" foi importada e salva com sucesso no seu NutriAI.`,
            type: 'success'
          });
          setActiveTab('generator');
        }}
      />

      <ManualBackupSchedulerModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
        profile={profile}
        addNotification={addNotification}
      />
      </motion.div>
    </div>
    );
  };

  return (
    <NutritionGoalsProvider profile={profile} onUpdateProfile={updateProfile}>
      <div key={renderKey} className="contents">
        {isIdleMounted && (
          <Suspense fallback={null}>
            <AutoTranslator />
            <OfflineSyncResolver />
          </Suspense>
        )}
        <OfflineIndicator />
        <OfflineSyncBanner />
        {restModeEval.isEffectiveActive && restModeConfig.warmFilterEnabled && (
          <div
            data-testid="rest-mode-warm-overlay"
            aria-hidden="true"
            className="rest-warm-overlay fixed inset-0 z-[9990] pointer-events-none"
          />
        )}
        {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}
        {renderContent()}
      </div>
    </NutritionGoalsProvider>
  );
}

export default function App() {
  const existing = useContext(LanguageContext);
  if (existing && existing._isProviderActive) {
    return <AppContent />;
  }
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
}
