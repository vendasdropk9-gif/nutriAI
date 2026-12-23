import { safeGet, safeSet, safeRemove } from "../lib/storage";
import React, { useState, useEffect, useRef } from 'react';
import { useLanguage, useTranslation } from '../contexts/LanguageContext';
import { Recipe, RecipePreparationTips, UserProfile } from '../types';
import { RecipeStepTimer } from './RecipeStepTimer';
import { Clock, Flame, Zap, Info, ChevronDown, ChevronUp, LeafyGreen, Activity, Volume2, VolumeX, Square, Star, MessageSquare, Send, Sparkles, Mic, MicOff, HelpCircle, Check, X, ChevronLeft, ChevronRight, Beef, Wheat, Droplet, ChefHat, Utensils, Calendar, Trash2, Bell, Share2, Copy, Download, ExternalLink, BookOpen, Eye, CheckCircle2, ArrowUp, RotateCcw, ZoomIn, ZoomOut, CheckSquare, WifiOff, Printer, Video, Bookmark, Loader2, Link2, Headphones, Play, Pause, Sliders } from 'lucide-react';
import { isRecipeSavedOffline, toggleRecipeOffline, saveRecipeOffline, getOfflineRecipes } from '../lib/offlineRecipes';
import { printRecipe } from '../lib/recipePrinter';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { RecipeNutritionBreakdown } from './RecipeNutritionBreakdown';
import { RecipePlatePortionGuide } from './RecipePlatePortionGuide';
import { speak, stopSpeech, speakWithWebSpeech, resolveAutoLocale } from '../lib/speech';
import { playSfx, vibrate, vibrateVoiceCommandConfirmation } from '../lib/sensory';
import { collection, query, where, getDocs, setDoc, doc, serverTimestamp } from '../lib/firebase';
import { db, auth } from '../lib/firebase';
import { motion, AnimatePresence, Variants } from 'motion/react';
import { exportElementAsImage, downloadBlobUrl } from '../lib/cardExport';
import { AiCookingAdvisor } from './AiCookingAdvisor';
import { prefetchRecipeImages } from '../lib/recipeImagePrefetcher';
import { FoodPhotoSalesFeedback } from './FoodPhotoSalesFeedback';
import { PrintPreviewModal } from './PrintPreviewModal';
import { PrintRecipe } from './PrintRecipe';
import { ExportRecipePdfButton } from './ExportRecipePdfButton';
import { OfflineRecipesModal } from './OfflineRecipesModal';
import { ContextualRecipeAssistantModal } from './ContextualRecipeAssistantModal';
import { RecipeCollectionsModal } from './RecipeCollectionsModal';
import { SHOW_EXTRAS } from '../config/featureFlags';
import { KitchenModeModal } from './KitchenModeModal';
import { ShareMealLinkModal } from './ShareMealLinkModal';
import { HandsFreeWaveIndicator } from './HandsFreeWaveIndicator';
import { HandsFreeGestureDetector } from './HandsFreeGestureDetector';
import { HandsFreeListeningStatusBar } from './HandsFreeListeningStatusBar';
import { HandsFreeVoiceSensitivitySettings } from './HandsFreeVoiceSensitivitySettings';
import { HandsFreeVoiceCommandsPanel } from './HandsFreeVoiceCommandsPanel';
import { matchVoiceCommandKey } from '../lib/customVoiceAliases';
import { Collection } from '../types';
import { googleSignInWithCalendar, getCalendarAccessToken, syncMealToCalendar } from '../lib/googleCalendar';

function parsePrepTime(prepTime: string): number {
  if (!prepTime) return 30;
  const hourMatch = prepTime.match(/(\d+)\s*(?:hora|horas|h)/i);
  const minMatch = prepTime.match(/(\d+)\s*(?:min|minutos|m)/i);
  
  let totalMinutes = 0;
  if (hourMatch) {
    totalMinutes += parseInt(hourMatch[1], 10) * 60;
  }
  if (minMatch) {
    totalMinutes += parseInt(minMatch[1], 10);
  } else if (!hourMatch) {
    const justNum = prepTime.match(/(\d+)/);
    if (justNum) {
      totalMinutes = parseInt(justNum[1], 10);
    }
  }
  return totalMinutes || 30;
}

function calculateStartTime(targetTimeStr: string, prepMinutes: number): string {
  if (!targetTimeStr) return "";
  const [hour, min] = targetTimeStr.split(":").map(Number);
  let totalMin = hour * 60 + min;
  totalMin -= prepMinutes;
  
  if (totalMin < 0) {
    totalMin += 24 * 60;
  }
  
  const targetHour = Math.floor(totalMin / 60) % 24;
  const targetMin = totalMin % 60;
  
  const paddedHour = String(targetHour).padStart(2, '0');
  const paddedMin = String(targetMin).padStart(2, '0');
  
  return `${paddedHour}:${paddedMin}`;
}

const stepsContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.12,
      delayChildren: 0.04,
    },
  },
};

const stepItemVariants: Variants = {
  hidden: { 
    opacity: 0, 
    y: 20, 
    scale: 0.96,
    filter: 'blur(3px)',
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: 'blur(0px)',
    transition: {
      type: 'spring',
      damping: 22,
      stiffness: 280,
      mass: 0.7,
    },
  },
  exit: {
    opacity: 0,
    y: -12,
    scale: 0.96,
    filter: 'blur(2px)',
    transition: { duration: 0.2 },
  },
};

interface RecipeCardProps {
  recipe: Recipe;
  profile?: UserProfile | null;
}

export function RecipeCard({ recipe, profile }: RecipeCardProps) {
  const { language } = useLanguage();
  const { t } = useTranslation();
  const isEn = (language || '').toLowerCase().startsWith('en');
  const langCode = isEn ? 'en-US' : 'pt-BR';
  const getGcalMealTypeLabel = (val: string) => {
    if (!isEn) return val;
    const map: Record<string, string> = {
      'Café da Manhã': 'Breakfast',
      'Almoço': 'Lunch',
      'Lanche': 'Snack',
      'Jantar': 'Dinner',
      'Ceia': 'Supper',
    };
    return map[val] || val;
  };
  const [isNutritionExpanded, setIsNutritionExpanded] = useState(false);
  const [prepTips, setPrepTips] = useState<RecipePreparationTips | null>(null);
  const [loadingPrepTips, setLoadingPrepTips] = useState(false);
  const [prepTipsError, setPrepTipsError] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isAutoReadEnabled, setIsAutoReadEnabled] = useState<boolean>(true);
  const [showAiAdvisor, setShowAiAdvisor] = useState(false);
  const [showContextualAssistant, setShowContextualAssistant] = useState(false);
  const [servings, setServings] = useState<number>(2);
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoOpName, setVideoOpName] = useState<string | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [showCollectionsModal, setShowCollectionsModal] = useState(false);
  const [isKitchenModalOpen, setIsKitchenModalOpen] = useState(false);
  const [isShareMealLinkOpen, setIsShareMealLinkOpen] = useState(false);

  // Google Calendar Meal Notification Modal State
  const [isGCalModalOpen, setIsGCalModalOpen] = useState(false);
  const [gcalMealDate, setGcalMealDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [gcalMealTime, setGcalMealTime] = useState<string>('12:30');
  const [gcalReminderMins, setGcalReminderMins] = useState<number>(15);
  const [gcalMealType, setGcalMealType] = useState<string>('Almoço');
  const [isSyncingGCal, setIsSyncingGCal] = useState(false);
  const [gcalConfirmed, setGcalConfirmed] = useState(false);
  const [gcalSuccessLink, setGcalSuccessLink] = useState<string | null>(null);

  const handleOpenGCalModal = () => {
    setGcalConfirmed(false);
    setGcalSuccessLink(null);
    setIsGCalModalOpen(true);
  };

  const handleSyncSingleMealGCal = async () => {
    if (!gcalConfirmed) {
      alert(isEn ? "Please check the box authorizing Google Calendar scheduling." : "Por favor, marque a caixa autorizando o agendamento no Google Calendar.");
      return;
    }

    setIsSyncingGCal(true);
    try {
      let token = getCalendarAccessToken();
      if (!token) {
        token = await googleSignInWithCalendar();
      }

      if (!token) {
        throw new Error(isEn ? "Could not authenticate with Google." : "Não foi possível autenticar no Google.");
      }

      const res = await syncMealToCalendar({
        dateStr: gcalMealDate,
        timeStr: gcalMealTime,
        mealTypeLabel: getGcalMealTypeLabel(gcalMealType),
        recipe,
        reminderMinutes: gcalReminderMins
      }, token);

      if (res.success) {
        playSfx('crystal');
        vibrate([30, 50]);
        setGcalSuccessLink(res.htmlLink || 'https://calendar.google.com');
      } else {
        throw new Error(res.error || (isEn ? "Failed to schedule on Google Calendar." : "Falha ao agendar no Google Calendar."));
      }
    } catch (err: any) {
      console.error("Erro no agendamento do Google Calendar:", err);
      window.dispatchEvent(new CustomEvent('app:notification', {
        detail: {
          title: isEn ? "Google Calendar Scheduling Error" : "Erro ao Agendar no Google Calendar",
          message: err.message || (isEn ? "Please try again later." : "Tente novamente mais tarde."),
          type: "error"
        }
      }));
    } finally {
      setIsSyncingGCal(false);
    }
  };
  
  const [tags, setTags] = useState<string[]>(recipe.tags || []);
  const [tagInput, setTagInput] = useState('');

  const updateTagsInDb = async (newTags: string[]) => {
    try {
      await setDoc(doc(db, 'recipes', recipe.id), { tags: newTags }, { merge: true });
    } catch (e) {
      console.error("Error updating tags:", e);
    }
  };

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && tagInput.trim()) {
      const newTags = [...tags, tagInput.trim()];
      setTags(newTags);
      setTagInput('');
      updateTagsInDb(newTags);
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const newTags = tags.filter(t => t !== tagToRemove);
    setTags(newTags);
    updateTagsInDb(newTags);
  };

  function scaleIngredient(ingredient: string, multiplier: number): string {
    if (multiplier === 1) return ingredient;
    const match = ingredient.match(/^([\d\/.,\s-]+)(.*)$/);
    if (!match) return ingredient;
    
    const numPart = match[1].trim();
    const restPart = match[2];

    let parsedVal: number | null = null;
    if (numPart.includes('/')) {
      const parts = numPart.split('/');
      if (parts.length === 2) {
        parsedVal = parseFloat(parts[0]) / parseFloat(parts[1]);
      }
    } else {
      const cleanedNum = parseFloat(numPart.replace(',', '.'));
      if (!isNaN(cleanedNum)) {
        parsedVal = cleanedNum;
      }
    }

    if (parsedVal === null || isNaN(parsedVal)) {
      return ingredient;
    }

    const scaled = parsedVal * multiplier;
    let formattedNum = '';
    if (scaled >= 10) {
      formattedNum = Math.round(scaled).toString();
    } else if (Math.abs(scaled - Math.round(scaled)) < 0.1) {
      formattedNum = Math.round(scaled).toString();
    } else if (Math.abs(scaled - 0.5) < 0.15) {
      formattedNum = '1/2';
    } else if (Math.abs(scaled - 0.25) < 0.1) {
      formattedNum = '1/4';
    } else if (Math.abs(scaled - 0.75) < 0.1) {
      formattedNum = '3/4';
    } else if (Math.abs(scaled - 1.5) < 0.1) {
      formattedNum = '1 1/2';
    } else {
      formattedNum = scaled.toFixed(1).replace('.', ',');
    }

    return `${formattedNum}${restPart}`;
  }

  const baseServings = 2;
  const multiplier = servings / baseServings;
  const ingredients = recipe.ingredients.map(ing => scaleIngredient(ing, multiplier));
  const nutrition = {
    calories: Math.round((recipe.nutrition.calories || 0) * multiplier),
    protein: Math.round(((recipe.nutrition.protein || 0) * multiplier) * 10) / 10,
    carbs: Math.round(((recipe.nutrition.carbs || 0) * multiplier) * 10) / 10,
    fat: Math.round(((recipe.nutrition.fat || 0) * multiplier) * 10) / 10,
    fiber: recipe.nutrition.fiber !== undefined ? Math.round(((recipe.nutrition.fiber || 0) * multiplier) * 10) / 10 : undefined,
    sugar: recipe.nutrition.sugar !== undefined ? Math.round(((recipe.nutrition.sugar || 0) * multiplier) * 10) / 10 : undefined,
    vitamins: recipe.nutrition.vitamins,
    minerals: recipe.nutrition.minerals,
  };
  
  const isPlayingRef = useRef(false);
  const currentStepIndexRef = useRef(0);
  const isContinuousRef = useRef(false);

  // States for Coleta por voz (microphone / voice-navigation helper)
  const [isVoiceModeActive, setIsVoiceModeActive] = useState(false);
  const isVoiceModeActiveRef = useRef(false);
  const [isListening, setIsListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState<string>('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceHelpOpen, setVoiceHelpOpen] = useState(false);
  const [recognizedCommand, setRecognizedCommand] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  // States for Modo de Leitura (Accessibility / High-Contrast Reading Mode)
  const [isReadingModeActive, setIsReadingModeActive] = useState<boolean>(false);
  const [readingFontSize, setReadingFontSize] = useState<'normal' | 'large' | 'xlarge' | 'xxlarge'>('large');
  const [readingContrast, setReadingContrast] = useState<'contrast-max' | 'contrast-yellow' | 'contrast-soft'>('contrast-max');

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        setIsReadingModeActive(window.localStorage.getItem('nutri-reading-mode') === 'true');
        const font = window.localStorage.getItem('nutri-reading-font-size') as any;
        if (font) setReadingFontSize(font);
        const contrast = window.localStorage.getItem('nutri-reading-contrast') as any;
        if (contrast) setReadingContrast(contrast);
      }
    } catch (e) {}
  }, []);
  const [checkedIngredients, setCheckedIngredients] = useState<Record<number, boolean>>({});
  const [completedSteps, setCompletedSteps] = useState<Record<number, boolean>>({});
  const [isNarratingIngredients, setIsNarratingIngredients] = useState(false);
  const [isNarratingFull, setIsNarratingFull] = useState(false);

  // Modo Hands-Free (Leitura por Síntese de Fala do Navegador)
  const [isHandsFreeActive, setIsHandsFreeActive] = useState<boolean>(false);
  const [handsFreeStepIndex, setHandsFreeStepIndex] = useState<number>(0);
  const [handsFreeSpeaking, setHandsFreeSpeaking] = useState<boolean>(false);
  const [handsFreeRate, setHandsFreeRate] = useState<number>(1.0);
  const [handsFreeAutoAdvance, setHandsFreeAutoAdvance] = useState<boolean>(true);
  const [isGestureSensorEnabled, setIsGestureSensorEnabled] = useState<boolean>(true);
  const [handsFreePauseReason, setHandsFreePauseReason] = useState<'keyword' | 'gesture' | 'manual' | null>(null);
  const [lastGestureTrigger, setLastGestureTrigger] = useState<{ type: 'wave' | 'palm'; timestamp: number } | null>(null);
  const [autoAdvanceCountdown, setAutoAdvanceCountdown] = useState<number | null>(null);
  const handsFreeAutoAdvanceTimeoutRef = useRef<any>(null);
  const countdownIntervalRef = useRef<any>(null);
  const isHandsFreeActiveRef = useRef(false);
  const handsFreeStepIndexRef = useRef(0);
  const handsFreeRateRef = useRef(1.0);
  const handsFreeAutoAdvanceRef = useRef(true);

  useEffect(() => {
    isHandsFreeActiveRef.current = isHandsFreeActive;
  }, [isHandsFreeActive]);
  useEffect(() => {
    handsFreeStepIndexRef.current = handsFreeStepIndex;
  }, [handsFreeStepIndex]);
  useEffect(() => {
    handsFreeRateRef.current = handsFreeRate;
  }, [handsFreeRate]);
  useEffect(() => {
    handsFreeAutoAdvanceRef.current = handsFreeAutoAdvance;
  }, [handsFreeAutoAdvance]);

  // Voice Detection Sensitivity & Kitchen Noise Gate State
  const [voiceSensitivity, setVoiceSensitivity] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('nutri_handsfree_voice_sensitivity');
      return saved ? Number(saved) : 35;
    } catch {
      return 35;
    }
  });
  const [currentAudioLevel, setCurrentAudioLevel] = useState<number>(0);
  const [isVoiceSettingsOpen, setIsVoiceSettingsOpen] = useState<boolean>(false);
  const [isCommandsPanelOpen, setIsCommandsPanelOpen] = useState<boolean>(false);
  const voiceSensitivityRef = useRef(35);
  const currentAudioLevelRef = useRef(0);
  const recentPeakVolumeRef = useRef(0);
  const audioContextRef = useRef<any>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioAnimFrameRef = useRef<number | null>(null);

  useEffect(() => {
    voiceSensitivityRef.current = voiceSensitivity;
    try {
      localStorage.setItem('nutri_handsfree_voice_sensitivity', String(voiceSensitivity));
    } catch (e) {
      // storage unavailable
    }
  }, [voiceSensitivity]);

  useEffect(() => {
    currentAudioLevelRef.current = currentAudioLevel;
  }, [currentAudioLevel]);

  // Real-time Audio Level & Microphone Volume Monitoring via Web Audio API
  useEffect(() => {
    if (!isHandsFreeActive) {
      if (audioAnimFrameRef.current) {
        cancelAnimationFrame(audioAnimFrameRef.current);
        audioAnimFrameRef.current = null;
      }
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach((track) => track.stop());
        audioStreamRef.current = null;
      }
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
      setCurrentAudioLevel(0);
      currentAudioLevelRef.current = 0;
      return;
    }

    let isCancelled = false;

    const initAudioMeter = async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: false, // keep measurable for kitchen threshold comparison
            autoGainControl: false
          }
        });

        if (isCancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        audioStreamRef.current = stream;
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioContextClass) return;

        const audioCtx = new AudioContextClass();
        audioContextRef.current = audioCtx;
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.25;

        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let peakDecay = 0;

        const updateMeter = () => {
          if (isCancelled) return;
          analyser.getByteFrequencyData(dataArray);

          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const average = sum / dataArray.length;
          // Scale smoothly to 0 - 100 percentage
          const rawPercentage = Math.min(100, Math.round((average / 110) * 100));

          // Smooth tracking with gradual peak decay
          peakDecay = Math.max(rawPercentage, peakDecay * 0.85);
          recentPeakVolumeRef.current = peakDecay;
          currentAudioLevelRef.current = rawPercentage;
          setCurrentAudioLevel(rawPercentage);

          audioAnimFrameRef.current = requestAnimationFrame(updateMeter);
        };

        audioAnimFrameRef.current = requestAnimationFrame(updateMeter);
      } catch (err) {
        console.warn("Hands-Free Web Audio meter init note:", err);
      }
    };

    initAudioMeter();

    return () => {
      isCancelled = true;
      if (audioAnimFrameRef.current) {
        cancelAnimationFrame(audioAnimFrameRef.current);
        audioAnimFrameRef.current = null;
      }
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach((track) => track.stop());
        audioStreamRef.current = null;
      }
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
    };
  }, [isHandsFreeActive]);

  // Progressive Step-by-Step Staggered Reveal State
  const [isGuidedStepMode, setIsGuidedStepMode] = useState<boolean>(true);
  const [visibleStepsCount, setVisibleStepsCount] = useState<number>(1);
  const totalSteps = recipe.instructions?.length || 0;

  const handleNextStep = () => {
    if (visibleStepsCount < totalSteps) {
      const nextCount = visibleStepsCount + 1;
      setVisibleStepsCount(nextCount);
      const nextIndex = nextCount - 1;
      setActiveStep(nextIndex);
      playSfx('tap');
      vibrate(15);

      // Read newly revealed step aloud in the user's selected language
      if (isAutoReadEnabled) {
        isPlayingRef.current = true;
        isContinuousRef.current = false;
        playStep(nextIndex);
      }
    }
  };

  const handlePreviousStep = () => {
    if (visibleStepsCount > 1) {
      const prevCount = visibleStepsCount - 1;
      setVisibleStepsCount(prevCount);
      const prevIndex = prevCount - 1;
      setActiveStep(prevIndex);
      playSfx('tap');
      vibrate(12);

      if (isAutoReadEnabled) {
        isPlayingRef.current = true;
        isContinuousRef.current = false;
        playStep(prevIndex);
      }
    }
  };

  const handleResetSteps = () => {
    setVisibleStepsCount(1);
    setActiveStep(0);
    playSfx('pop');
    vibrate(15);

    if (isAutoReadEnabled) {
      isPlayingRef.current = true;
      isContinuousRef.current = false;
      playStep(0);
    }
  };

  // Sync Reading Mode globally with app event
  useEffect(() => {
    const handleReadingModeSync = (e: any) => {
      if (e && typeof e.detail === 'boolean') {
        setIsReadingModeActive(e.detail);
      } else {
        try {
          setIsReadingModeActive(window.localStorage.getItem('nutri-reading-mode') === 'true');
        } catch (err) {}
      }
    };
    window.addEventListener('app:reading-mode-changed', handleReadingModeSync);
    return () => window.removeEventListener('app:reading-mode-changed', handleReadingModeSync);
  }, []);

  const handleToggleReadingMode = (value?: boolean) => {
    const nextVal = typeof value === 'boolean' ? value : !isReadingModeActive;
    setIsReadingModeActive(nextVal);
    try {
      window.localStorage.setItem('nutri-reading-mode', String(nextVal));
    } catch (e) {}
    window.dispatchEvent(new CustomEvent('app:reading-mode-changed', { detail: nextVal }));
    playSfx('crystal');
    vibrate(20);
  };

  const handleFontSizeChange = (size: 'normal' | 'large' | 'xlarge' | 'xxlarge') => {
    setReadingFontSize(size);
    try {
      window.localStorage.setItem('nutri-reading-font-size', size);
    } catch (e) {}
    playSfx('tap');
    vibrate(10);
  };

  const handleContrastChange = (theme: 'contrast-max' | 'contrast-yellow' | 'contrast-soft') => {
    setReadingContrast(theme);
    try {
      window.localStorage.setItem('nutri-reading-contrast', theme);
    } catch (e) {}
    playSfx('tap');
    vibrate(10);
  };

  const handleToggleNarrateIngredients = () => {
    if (isNarratingIngredients) {
      stopSpeech();
      setIsNarratingIngredients(false);
      return;
    }
    stopSpeech();
    setIsNarratingFull(false);
    setIsPlaying(false);
    setIsNarratingIngredients(true);
    const text = isEn
      ? `Ingredient list for ${recipe.name}: ` + ingredients.map((ing, i) => `Item ${i + 1}: ${ing}`).join('. ')
      : `Lista de ingredientes para ${recipe.name}: ` + ingredients.map((ing, i) => `Item ${i + 1}: ${ing}`).join('. ');
    speak(text, {
      voice: 'Aoede',
      lang: langCode,
      onEnded: () => setIsNarratingIngredients(false),
      onError: () => setIsNarratingIngredients(false)
    });
  };

  const handleToggleNarrateFullRecipe = () => {
    if (isNarratingFull) {
      stopSpeech();
      setIsNarratingFull(false);
      return;
    }
    stopSpeech();
    setIsNarratingIngredients(false);
    setIsPlaying(false);
    setIsNarratingFull(true);
    
    const text = isEn
      ? `Recipe: ${recipe.name}. ${recipe.description}. Prep time: ${recipe.prepTime}. Calories: ${nutrition.calories} calories. Ingredients: ${ingredients.join(', ')}. Instructions: ` + recipe.instructions.map((step, idx) => `Step ${idx + 1}: ${step}`).join('. ')
      : `Receita: ${recipe.name}. ${recipe.description}. Tempo de preparo: ${recipe.prepTime}. Calorias: ${nutrition.calories} calorias. Ingredientes: ${ingredients.join(', ')}. Modo de preparo: ` + recipe.instructions.map((step, idx) => `Passo ${idx + 1}: ${step}`).join('. ');
    
    speak(text, {
      voice: 'Aoede',
      lang: langCode,
      onEnded: () => setIsNarratingFull(false),
      onError: () => setIsNarratingFull(false)
    });
  };

  const handleToggleAllIngredients = () => {
    const allChecked = ingredients.every((_, i) => !!checkedIngredients[i]);
    const next: Record<number, boolean> = {};
    if (!allChecked) {
      ingredients.forEach((_, i) => { next[i] = true; });
    }
    setCheckedIngredients(next);
    playSfx(allChecked ? 'pop' : 'success');
  };

  // Pre-calculate default target meal time (1 hour from now + preparation time)
  const [isSchedulingOpen, setIsSchedulingOpen] = useState(false);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [targetEatTime, setTargetEatTime] = useState(() => {
    const now = new Date();
    const prepMinutes = parsePrepTime(recipe.prepTime);
    now.setMinutes(now.getMinutes() + 60 + prepMinutes);
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  });
  const [scheduledReminder, setScheduledReminder] = useState<any | null>(null);

  const checkScheduledReminder = () => {
    try {
      const stored = window.localStorage.getItem('nutri-prep-reminders');
      if (stored) {
        const reminders = JSON.parse(stored);
        if (Array.isArray(reminders)) {
          const found = reminders.find((r: any) => r.recipeId === recipe.id && !r.notified);
          setScheduledReminder(found || null);
          return;
        }
      }
      setScheduledReminder(null);
    } catch (e) {
      console.warn(e);
    }
  };

  // Offline Recipe Storage State & Auto-Caching
  const [isSavedOffline, setIsSavedOffline] = useState<boolean>(() => {
    return isRecipeSavedOffline(recipe.id, recipe.name);
  });
  const [isNetworkOnline, setIsNetworkOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });
  const [isOfflineModeActive, setIsOfflineModeActive] = useState<boolean>(false);
  const [isOfflineModalOpen, setIsOfflineModalOpen] = useState<boolean>(false);

  // Automatically cache recipe details (instructions and ingredients) when viewed
  useEffect(() => {
    if (recipe && recipe.id && recipe.name && recipe.ingredients && recipe.instructions) {
      saveRecipeOffline(recipe);
      setIsSavedOffline(true);
    }
  }, [recipe]);

  useEffect(() => {
    const handleOnlineStatus = () => setIsNetworkOnline(true);
    const handleOfflineStatus = () => {
      setIsNetworkOnline(false);
      setIsOfflineModeActive(true);
    };

    window.addEventListener('online', handleOnlineStatus);
    window.addEventListener('offline', handleOfflineStatus);

    // Load collections scoped per authenticated UID
    try {
      const collectionsKey = auth.currentUser?.uid
        ? `nutriai_recipe_collections_${auth.currentUser.uid}`
        : 'nutriai_recipe_collections_anon';
      const savedCollections = localStorage.getItem(collectionsKey);
      if (savedCollections) {
        const parsed = JSON.parse(savedCollections);
        if (Array.isArray(parsed)) setCollections(parsed);
      }
    } catch {}

    return () => {
      window.removeEventListener('online', handleOnlineStatus);
      window.removeEventListener('offline', handleOfflineStatus);
    };
  }, []);

  useEffect(() => {
    const handleOfflineSync = () => {
      setIsSavedOffline(isRecipeSavedOffline(recipe.id, recipe.name));
    };
    handleOfflineSync();
    window.addEventListener('app:offline-recipes-updated', handleOfflineSync);
    return () => {
      window.removeEventListener('app:offline-recipes-updated', handleOfflineSync);
    };
  }, [recipe.id, recipe.name]);

  const handleToggleOffline = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    playSfx('tap');
    vibrate(15);
    const nowSaved = toggleRecipeOffline(recipe);
    setIsSavedOffline(nowSaved);
    if (nowSaved) {
      playSfx('crystal');
    }
  };

  const handleToggleRecipeInCollection = (collectionId: string, recipeId: string) => {
    playSfx('tap');
    vibrate(15);
    setCollections(prev => {
      const updated = prev.map(col => {
        if (col.id === collectionId) {
          const exists = col.recipeIds.includes(recipeId);
          return {
            ...col,
            recipeIds: exists ? col.recipeIds.filter(id => id !== recipeId) : [...col.recipeIds, recipeId]
          };
        }
        return col;
      });
      const collectionsKey = auth.currentUser?.uid
        ? `nutriai_recipe_collections_${auth.currentUser.uid}`
        : 'nutriai_recipe_collections_anon';
      try {
        localStorage.setItem(collectionsKey, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const handlePrintRecipe = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    playSfx('tap');
    vibrate(15);
    setIsPreviewModalOpen(true);
  };

  useEffect(() => {
    checkScheduledReminder();
    window.addEventListener('app:prep-reminders-updated', checkScheduledReminder);
    return () => {
      window.removeEventListener('app:prep-reminders-updated', checkScheduledReminder);
    };
  }, [recipe.id]);

  const handleSchedulePrep = () => {
    try {
      const prepMinutes = parsePrepTime(recipe.prepTime);
      const startTimeStr = calculateStartTime(targetEatTime, prepMinutes);
      const now = new Date();
      const dateStr = now.toISOString().split('T')[0];

      const newReminder = {
        id: crypto.randomUUID(),
        recipeId: recipe.id,
        recipeName: recipe.name,
        targetTime: targetEatTime,
        startTime: startTimeStr,
        prepTime: recipe.prepTime,
        dateStr,
        notified: false
      };

      const stored = window.localStorage.getItem('nutri-prep-reminders');
      let reminders = [];
      if (stored) {
        reminders = JSON.parse(stored);
        if (!Array.isArray(reminders)) reminders = [];
      }

      // Remove existing active reminders for this recipe
      reminders = reminders.filter((r: any) => r.recipeId !== recipe.id);
      reminders.push(newReminder);
      
      window.localStorage.setItem('nutri-prep-reminders', JSON.stringify(reminders));
      setScheduledReminder(newReminder);
      
      window.dispatchEvent(new CustomEvent('app:prep-reminders-updated'));
      window.dispatchEvent(new CustomEvent('app:notification', {
        detail: {
          title: isEn ? "Prep Scheduled! 📅" : "Preparo Agendado! 📅",
          message: isEn
            ? `Reminder set to start at ${startTimeStr} (serve at ${targetEatTime}).`
            : `Lembrete definido para iniciar às ${startTimeStr} (servir às ${targetEatTime}).`,
          type: "info"
        }
      }));
      setIsSchedulingOpen(false);
    } catch (err) {
      console.warn("Error scheduling prep:", err);
    }
  };

  const [isCopied, setIsCopied] = useState(false);

  const handleCopyToClipboard = async () => {
    playSfx('crystal');
    vibrate([30, 50]);

    const name = recipe.name || recipe.title || (isEn ? 'NutriAI Recipe' : 'Receita NutriAI');
    const desc = recipe.description ? `\n\n${recipe.description}` : '';
    const prep = recipe.prepTime ? (isEn ? `\n\n⏱️ Prep Time: ${recipe.prepTime}` : `\n\n⏱️ Tempo de Preparo: ${recipe.prepTime}`) : '';
    
    let macros = '';
    if (recipe.nutrition) {
      const c = recipe.nutrition.calories || 0;
      const p = recipe.nutrition.protein || 0;
      const cb = recipe.nutrition.carbs || 0;
      const f = recipe.nutrition.fat || 0;
      const fb = recipe.nutrition.fiber ? (isEn ? ` | 🥦 Fiber: ${recipe.nutrition.fiber}g` : ` | 🥦 Fibras: ${recipe.nutrition.fiber}g`) : '';
      macros = isEn
        ? `\n🔥 Calories: ${c} kcal | 🥩 Protein: ${p}g | 🌾 Carbs: ${cb}g | 🥑 Fat: ${f}g${fb}`
        : `\n🔥 Calorias: ${c} kcal | 🥩 Proteínas: ${p}g | 🌾 Carbos: ${cb}g | 🥑 Gorduras: ${f}g${fb}`;
    }

    let ingSection = '';
    if (recipe.ingredients && recipe.ingredients.length > 0) {
      ingSection = (isEn ? `\n\n🛒 **INGREDIENTS:**\n` : `\n\n🛒 **INGREDIENTES:**\n`) + recipe.ingredients.map(ing => `• ${ing}`).join('\n');
    }

    let instSection = '';
    if (recipe.instructions && recipe.instructions.length > 0) {
      instSection = (isEn ? `\n\n👨‍🍳 **INSTRUCTIONS:**\n` : `\n\n👨‍🍳 **MODO DE PREPARO:**\n`) + recipe.instructions.map((step, idx) => `${idx + 1}. ${step}`).join('\n');
    }

    const formattedText = isEn
      ? `🍽️ **${name}**${desc}${prep}${macros}${ingSection}${instSection}\n\n---\nGenerated by Smart NutriAI 💚`
      : `🍽️ **${name}**${desc}${prep}${macros}${ingSection}${instSection}\n\n---\nGerado pelo NutriAI Inteligente 💚`;

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(formattedText);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = formattedText;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }

      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 3000);

      window.dispatchEvent(new CustomEvent('app:notification', {
        detail: {
          title: isEn ? "Recipe Copied! 📋" : "Receita Copiada! 📋",
          message: isEn ? "The formatted recipe text was copied to your clipboard." : "O texto formatado da receita foi copiado para a sua área de transferência.",
          type: "success"
        }
      }));
    } catch (err) {
      console.warn("Erro ao copiar receita:", err);
    }
  };

  const handleCancelReminder = () => {
    try {
      const stored = window.localStorage.getItem('nutri-prep-reminders');
      if (stored) {
        let reminders = JSON.parse(stored);
        if (Array.isArray(reminders)) {
          reminders = reminders.filter((r: any) => r.recipeId !== recipe.id);
          window.localStorage.setItem('nutri-prep-reminders', JSON.stringify(reminders));
        }
      }
      setScheduledReminder(null);
      window.dispatchEvent(new CustomEvent('app:prep-reminders-updated'));
      window.dispatchEvent(new CustomEvent('app:notification', {
        detail: {
          title: isEn ? "Reminder Canceled" : "Agendamento Cancelado",
          message: isEn ? `The prep reminder for "${recipe.name}" was removed.` : `O lembrete de preparo para "${recipe.name}" foi removido.`,
          type: "info"
        }
      }));
    } catch (err) {
      console.warn("Error cancelling reminder:", err);
    }
  };

  const recipeId = recipe.id || recipe.name.toLowerCase().replace(/[^a-z0-9]/g, '-');
  
  const [recipeImage, setRecipeImage] = useState<string | null>(() => {
    if (recipe.image) return recipe.image;
    try {
      return safeGet(`recipe-image-${recipeId}`) || null;
    } catch (e) {
      return null;
    }
  });
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  // Pré-carrega no Service Worker a imagem da receita para garantir visualização offline imediata
  useEffect(() => {
    if (recipeImage && typeof recipeImage === 'string' && recipeImage.startsWith('http')) {
      prefetchRecipeImages([recipeImage]);
    }
  }, [recipeImage]);

  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isExportingCard, setIsExportingCard] = useState(false);
  const [exportedCardUrl, setExportedCardUrl] = useState<string | null>(null);
  const [exportedBlobUrl, setExportedBlobUrl] = useState<string | null>(null);
  const [isTextCopied, setIsTextCopied] = useState(false);
  const shareCardRef = useRef<HTMLDivElement>(null);

  const handleExportCard = async () => {
    if (!shareCardRef.current) return;
    setIsExportingCard(true);
    try {
      const fileName = `receita-${recipe.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}.png`;
      const result = await exportElementAsImage(
        shareCardRef.current,
        fileName,
        isEn ? `NutriAI - Recipe: ${recipe.name}` : `NutriAI - Receita: ${recipe.name}`
      );

      if (result.success && result.dataUrl) {
        setExportedCardUrl(result.dataUrl);
        if (result.blobUrl) {
          setExportedBlobUrl(result.blobUrl);
        }

        window.dispatchEvent(new CustomEvent('app:notification', {
          detail: {
            title: result.shared ? (isEn ? "Shared! 📸" : "Compartilhado! 📸") : (isEn ? "Card Generated! 📸" : "Card Gerado! 📸"),
            message: result.shared 
              ? (isEn ? `Recipe ${recipe.name} shared.` : `Receita ${recipe.name} compartilhada.`)
              : (isEn ? "Tap Download or press and hold the image to save." : "Toque em Baixar ou segure o dedo na imagem para salvar."),
            type: "success"
          }
        }));
      } else {
        throw new Error(result.error || (isEn ? "Failed to export image." : "Falha ao exportar imagem."));
      }
    } catch (err: any) {
      console.warn("Erro ao gerar imagem do card:", err);
      window.dispatchEvent(new CustomEvent('app:notification', {
        detail: {
          title: isEn ? "Export Notice" : "Aviso de Exportação",
          message: isEn ? "You can take a screenshot or try again." : "Você pode tirar um print da tela ou tentar novamente.",
          type: "info"
        }
      }));
    } finally {
      setIsExportingCard(false);
    }
  };

  const handleCopyText = () => {
    const text = isEn
      ? `🍽️ *${recipe.name}* on NutriPlate!

📝 *Description:* ${recipe.description}
⏱️ *Time:* ${recipe.prepTime}
🔥 *Calories:* ${recipe.nutrition.calories} kcal

*Nutrients:*
• Protein: ${recipe.nutrition.protein}g
• Carbs: ${recipe.nutrition.carbs}g
• Fat: ${recipe.nutrition.fat}g

*Ingredients:*
${recipe.ingredients.map(i => `• ${i}`).join('\n')}

_Generated with NutriPlate App - Your Healthy Guide_ 💚`
      : `🍽️ *${recipe.name}* no NutriPlate!

📝 *Descrição:* ${recipe.description}
⏱️ *Tempo:* ${recipe.prepTime}
🔥 *Calorias:* ${recipe.nutrition.calories} kcal

*Nutrientes:*
• Proteínas: ${recipe.nutrition.protein}g
• Carboidratos: ${recipe.nutrition.carbs}g
• Gorduras: ${recipe.nutrition.fat}g

*Ingredientes:*
${recipe.ingredients.map(i => `• ${i}`).join('\n')}

_Gerado com NutriPlate App - Seu Guia Saudável_ 💚`;

    navigator.clipboard.writeText(text);
    setIsTextCopied(true);
    setTimeout(() => setIsTextCopied(false), 2000);
    
    window.dispatchEvent(new CustomEvent('app:notification', {
      detail: {
        title: isEn ? "Text Copied! 📋" : "Texto Copiado! 📋",
        message: isEn ? "The recipe summary was copied to your clipboard." : "O resumo da receita foi copiado para sua área de transferência.",
        type: "info"
      }
    }));
  };

  const handleGenerateImage = async () => {
    setIsGeneratingImage(true);
    setImageError(null);
    try {
      const prompt = `Foto gastronômica profissional realista de: ${recipe.name}. ${recipe.description}. Apresentação excepcional de prato contemporâneo, cores ricas, iluminação suave culinária, alta definição culinary studio photography, apetitoso.`;
      
      const { generateRecipeImage } = await import('../lib/gemini');
      const base64Image = await generateRecipeImage(prompt);
      
      if (base64Image) {
        setRecipeImage(base64Image);
        try {
          safeSet(`recipe-image-${recipeId}`, base64Image);
        } catch (e2) {
          console.warn("Could not save generated image to localStorage:", e2);
        }
      } else {
        setImageError(isEn ? "AI did not return an image for this recipe. Please try again." : "A IA não retornou uma imagem para esta receita. Tente novamente.");
      }
    } catch (err: any) {
      console.warn("Error generating recipe image:", err);
      setImageError(isEn ? "Could not generate image. Check your settings or try again." : "Não foi possível gerar a imagem. Verifique suas configurações ou tente novamente.");
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const [reviews, setReviews] = useState<any[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [newRating, setNewRating] = useState<number>(5);
  const [newComment, setNewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewSuccessMessage, setReviewSuccessMessage] = useState('');
  const [reviewErrorMessage, setReviewErrorMessage] = useState('');

  const getPresetReviews = () => {
    const name = recipe.name;
    return [
      {
        id: `preset-1-${recipeId}`,
        recipeId,
        userName: 'Ana Souza',
        rating: 5,
        comment: isEn
          ? `Amazing! Made "${name}" today and loved it. Super practical and well balanced.`
          : `Incrível! Fiz esse prato de "${name}" hoje e amei. Super prático e equilibrado.`,
        createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
      },
      {
        id: `preset-2-${recipeId}`,
        recipeId,
        userName: 'Rodrigo M.',
        rating: 4,
        comment: isEn
          ? `Wonderful recipe for my muscle-gain plan. Adjusted the macros as AI suggested and the flavor was 10/10.`
          : `Receita maravilhosa para a minha dieta de hipertrofia. Ajustei os macros conforme a IA sugeriu e o sabor ficou 10.`,
        createdAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString()
      },
      {
        id: `preset-3-${recipeId}`,
        recipeId,
        userName: 'Fernanda R.',
        rating: 5,
        comment: isEn
          ? `So good! The step-by-step audio guide made cooking much easier, great job on the app!`
          : `Muito bom! O guia passo a passo por áudio facilitou muito todo o preparo, parabéns ao aplicativo!`,
        createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
      }
    ];
  };

  useEffect(() => {
    let active = true;
    const fetchReviews = async () => {
      setLoadingReviews(true);
      try {
        const reviewsRef = collection(db, 'recipeReviews');
        const q = query(reviewsRef, where('recipeId', '==', recipeId));
        const snapshot = await getDocs(q);
        
        if (!active) return;
        
        const fetchedList = snapshot.docs.map(doc => {
          const data = doc.data();
          return {
            id: doc.id,
            ...data,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : data.createdAt || new Date().toISOString()
          };
        });

        const localSavedKey = `local-reviews-${recipeId}`;
        const localSaved = safeGet(localSavedKey);
        const localReviews = localSaved ? JSON.parse(localSaved) : [];

        const combined = [...fetchedList, ...localReviews];
        const unique = combined.filter((v, i, a) => a.findIndex(t => t.id === v.id) === i);

        unique.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

        setReviews(unique);
      } catch (err) {
        console.warn('Erro ao buscar avaliações, usando locais:', err);
        const localSavedKey = `local-reviews-${recipeId}`;
        const localSaved = safeGet(localSavedKey);
        const localReviews = localSaved ? JSON.parse(localSaved) : [];
        setReviews(localReviews);
      } finally {
        if (active) {
          setLoadingReviews(false);
        }
      }
    };

    fetchReviews();
    return () => {
      active = false;
    };
  }, [recipeId]);

  useEffect(() => {
    if (isNutritionExpanded && !prepTips && !loadingPrepTips) {
      const fetchPrepTips = async () => {
        setLoadingPrepTips(true);
        setPrepTipsError(null);
        try {
          const { generateRecipePreparationTips } = await import('../lib/gemini');
          const tips = await generateRecipePreparationTips(recipe.name, recipe.ingredients);
          if (tips) {
            setPrepTips(tips);
          } else {
            setPrepTipsError(isEn ? "Could not load preparation tips." : "Não foi possível carregar as dicas de preparo.");
          }
        } catch (err) {
          console.warn("Error fetching prep tips:", err);
          setPrepTipsError(isEn ? "Error loading AI preparation tips." : "Erro ao carregar as dicas de preparo com a IA.");
        } finally {
          setLoadingPrepTips(false);
        }
      };
      fetchPrepTips();
    }
  }, [isNutritionExpanded, recipe.name, recipe.ingredients, prepTips, loadingPrepTips]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim()) return;

    setSubmittingReview(true);
    setReviewSuccessMessage('');
    setReviewErrorMessage('');

    let finalProfileName = isEn ? 'App User' : 'Usuário do App';
    try {
      const uid = auth.currentUser?.uid;
      const profileStr = uid ? safeGet(`nutri-profile-${uid}`) : null;
      if (profileStr) {
        const profileObj = JSON.parse(profileStr);
        if (profileObj && profileObj.name) {
          finalProfileName = profileObj.name;
        }
      }
    } catch (e) {}

    const reviewPayload = {
      recipeId,
      rating: newRating,
      comment: newComment.trim(),
      userName: auth.currentUser?.displayName || auth.currentUser?.email?.split('@')[0] || finalProfileName,
      userId: auth.currentUser?.uid || 'guest-user',
      createdAt: new Date().toISOString()
    };

    try {
      const localSavedKey = `local-reviews-${recipeId}`;
      const localSaved = safeGet(localSavedKey);
      const localReviews = localSaved ? JSON.parse(localSaved) : [];
      const tempId = `local-review-${Date.now()}`;
      const newLocalReviewObj = { id: tempId, ...reviewPayload };
      safeSet(localSavedKey, JSON.stringify([newLocalReviewObj, ...localReviews]));

      if (auth.currentUser && !auth.currentUser.uid.startsWith('local-user-')) {
        const reviewsRef = collection(db, 'recipeReviews');
        const reviewDocId = `rev-${recipeId}-${auth.currentUser.uid}-${Date.now()}`;
        
        await setDoc(doc(reviewsRef, reviewDocId), {
          ...reviewPayload,
          createdAt: serverTimestamp()
        });
      }

      setReviewSuccessMessage(isEn ? 'Review submitted successfully! Thank you for your feedback.' : 'Avaliação enviada com sucesso! Obrigado pela colaboração.');
      setNewComment('');
      setNewRating(5);
      setReviews(prev => [newLocalReviewObj, ...prev]);
    } catch (err) {
      console.warn('Erro ao salvar avaliação:', err);
      setReviewSuccessMessage(isEn ? 'Review saved!' : 'Avaliação salva!');
      setNewComment('');
      setNewRating(5);
    } finally {
      setSubmittingReview(false);
    }
  };

  const getAverageRating = () => {
    const combinedReviews = reviews.length > 0 ? reviews : getPresetReviews();
    const sum = combinedReviews.reduce((acc, r) => acc + r.rating, 0);
    return (sum / combinedReviews.length).toFixed(1);
  };

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  const playStep = (index: number) => {
    if (index < 0 || index >= recipe.instructions.length) {
      setIsPlaying(false);
      isPlayingRef.current = false;
      setActiveStep(null);
      return;
    }
    
    setActiveStep(index);
    currentStepIndexRef.current = index;
    setIsPlaying(true);
    isPlayingRef.current = true;
    
    const isPt = (language || 'pt-BR').toLowerCase().startsWith('pt');
    const stepLabel = isPt ? `Passo ${index + 1}` : `Step ${index + 1}`;
    const stepContent = recipe.instructions[index];
    const stepText = `${stepLabel}: ${stepContent}`;

    speakWithWebSpeech(stepText, {
      lang: language || 'pt-BR',
      onEnded: () => {
        if (isPlayingRef.current && currentStepIndexRef.current === index && isContinuousRef.current) {
          setTimeout(() => {
            playStep(index + 1);
          }, 800);
        } else if (isPlayingRef.current && currentStepIndexRef.current === index && !isContinuousRef.current) {
          setIsPlaying(false);
          isPlayingRef.current = false;
        }
      },
      onError: () => {
        setIsPlaying(false);
        isPlayingRef.current = false;
      }
    });
  };

  const handleToggleSpeak = () => {
    if (isPlaying) {
      stopSpeech();
      setIsPlaying(false);
      isPlayingRef.current = false;
      setActiveStep(null);
    } else {
      stopSpeech();
      setIsPlaying(true);
      isPlayingRef.current = true;
      isContinuousRef.current = true;
      playStep(activeStep !== null ? activeStep : 0);
    }
  };

  const handlePlaySingleStep = (index: number) => {
    if (isPlaying && activeStep === index) {
      stopSpeech();
      setIsPlaying(false);
      isPlayingRef.current = false;
      setActiveStep(null);
    } else {
      stopSpeech();
      setIsPlaying(true);
      isPlayingRef.current = true;
      isContinuousRef.current = false;
      playStep(index);
    }
  };

  const playHandsFreeStep = (index: number, rate = handsFreeRateRef.current) => {
    if (index < 0 || index >= recipe.instructions.length) {
      setHandsFreeSpeaking(false);
      return;
    }

    if (handsFreeAutoAdvanceTimeoutRef.current) {
      clearTimeout(handsFreeAutoAdvanceTimeoutRef.current);
      handsFreeAutoAdvanceTimeoutRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setAutoAdvanceCountdown(null);

    setHandsFreeStepIndex(index);
    handsFreeStepIndexRef.current = index;
    setActiveStep(index);
    setHandsFreeSpeaking(true);

    const isPt = (language || 'pt-BR').toLowerCase().startsWith('pt');
    const stepLabel = isPt 
      ? `Passo ${index + 1} de ${recipe.instructions.length}` 
      : `Step ${index + 1} of ${recipe.instructions.length}`;
    const stepContent = recipe.instructions[index];
    const textToSpeak = `${stepLabel}: ${stepContent}`;

    speakWithWebSpeech(textToSpeak, {
      lang: language || 'pt-BR',
      rate: rate,
      onEnded: () => {
        setHandsFreeSpeaking(false);
        if (isHandsFreeActiveRef.current && handsFreeAutoAdvanceRef.current && index < recipe.instructions.length - 1) {
          let count = 5;
          setAutoAdvanceCountdown(count);
          countdownIntervalRef.current = setInterval(() => {
            count -= 1;
            if (count <= 0) {
              clearInterval(countdownIntervalRef.current);
              countdownIntervalRef.current = null;
              setAutoAdvanceCountdown(null);
              if (isHandsFreeActiveRef.current) {
                playHandsFreeStep(index + 1, handsFreeRateRef.current);
              }
            } else {
              setAutoAdvanceCountdown(count);
            }
          }, 1000);
        } else if (index >= recipe.instructions.length - 1) {
          const congratsText = isPt 
            ? "Parabéns! Você concluiu todos os passos da receita. Bom apetite!" 
            : "Congratulations! You completed all the steps of the recipe. Enjoy your meal!";
          setTimeout(() => {
            if (isHandsFreeActiveRef.current) {
              speakWithWebSpeech(congratsText, { lang: language || 'pt-BR', rate: rate });
            }
          }, 700);
        }
      },
      onError: (err) => {
        console.warn("Hands-Free Speech error:", err);
        setHandsFreeSpeaking(false);
      }
    });
  };

  const handleToggleHandsFree = (stepToStart?: number) => {
    if (isHandsFreeActive) {
      stopSpeech();
      if (handsFreeAutoAdvanceTimeoutRef.current) clearTimeout(handsFreeAutoAdvanceTimeoutRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      setIsHandsFreeActive(false);
      isHandsFreeActiveRef.current = false;
      setHandsFreeSpeaking(false);
      setAutoAdvanceCountdown(null);
      playSfx('pop');
      vibrate(15);
      const isPt = (language || 'pt-BR').toLowerCase().startsWith('pt');
      speakWithWebSpeech(isPt ? "Modo Hands-Free desativado." : "Hands-Free Mode deactivated.", { lang: language || 'pt-BR' });
    } else {
      stopSpeech();
      setIsHandsFreeActive(true);
      isHandsFreeActiveRef.current = true;
      const startIdx = typeof stepToStart === 'number' ? stepToStart : (activeStep !== null ? activeStep : 0);
      setHandsFreeStepIndex(startIdx);
      handsFreeStepIndexRef.current = startIdx;
      playSfx('crystal');
      vibrate([25, 45]);
      setIsVoiceModeActive(true);

      const isPt = (language || 'pt-BR').toLowerCase().startsWith('pt');
      const introText = isPt
        ? `Modo Hands-Free ativado para ${recipe.name}. Lendo o passo ${startIdx + 1} de ${recipe.instructions.length}. Você também pode falar próximo ou voltar para navegar sem as mãos.`
        : `Hands-Free mode activated for ${recipe.name}. Reading step ${startIdx + 1} of ${recipe.instructions.length}. You can also say next or back to navigate hands-free.`;

      speakWithWebSpeech(introText, {
        lang: language || 'pt-BR',
        rate: handsFreeRateRef.current,
        onEnded: () => {
          if (isHandsFreeActiveRef.current) {
            playHandsFreeStep(startIdx, handsFreeRateRef.current);
          }
        }
      });
    }
  };

  const handlePauseHandsFree = (reason: 'keyword' | 'gesture' | 'manual' = 'manual', triggerWord?: string) => {
    stopSpeech();
    setHandsFreeSpeaking(false);
    setHandsFreePauseReason(reason);
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (handsFreeAutoAdvanceTimeoutRef.current) {
      clearTimeout(handsFreeAutoAdvanceTimeoutRef.current);
      handsFreeAutoAdvanceTimeoutRef.current = null;
    }
    setAutoAdvanceCountdown(null);
    playSfx('pop');
    vibrateVoiceCommandConfirmation('pause');

    const isPt = (language || 'pt-BR').toLowerCase().startsWith('pt');
    if (reason === 'gesture') {
      setRecognizedCommand(isPt ? "pausa (gesto ✋)" : "pause (gesture ✋)");
    } else if (reason === 'keyword') {
      setRecognizedCommand(isPt ? `pausa ("${triggerWord || 'pausa'}")` : `pause ("${triggerWord || 'pause'}")`);
    } else {
      setRecognizedCommand(isPt ? "pausa" : "pause");
    }
    setTimeout(() => setRecognizedCommand(null), 2500);
  };

  const handleGestureDetected = (type: 'wave' | 'palm') => {
    if (!isHandsFreeActiveRef.current) return;
    setLastGestureTrigger({ type, timestamp: Date.now() });
    handlePauseHandsFree('gesture');
  };

  const handlePauseResumeHandsFree = () => {
    if (handsFreeSpeaking) {
      handlePauseHandsFree('manual');
    } else {
      setHandsFreePauseReason(null);
      playHandsFreeStep(handsFreeStepIndexRef.current, handsFreeRateRef.current);
      playSfx('tap');
      vibrateVoiceCommandConfirmation('resume');
    }
  };

  const handleHandsFreePrev = () => {
    if (handsFreeStepIndexRef.current > 0) {
      stopSpeech();
      playSfx('tap');
      vibrateVoiceCommandConfirmation('prev');
      setHandsFreePauseReason(null);
      playHandsFreeStep(handsFreeStepIndexRef.current - 1, handsFreeRateRef.current);
    }
  };

  const handleHandsFreeNext = () => {
    if (handsFreeStepIndexRef.current < recipe.instructions.length - 1) {
      stopSpeech();
      playSfx('tap');
      vibrateVoiceCommandConfirmation('next');
      setHandsFreePauseReason(null);
      playHandsFreeStep(handsFreeStepIndexRef.current + 1, handsFreeRateRef.current);
    }
  };

  const handleHandsFreeRepeat = () => {
    stopSpeech();
    playSfx('pop');
    vibrateVoiceCommandConfirmation('repeat');
    setHandsFreePauseReason(null);
    playHandsFreeStep(handsFreeStepIndexRef.current, handsFreeRateRef.current);
  };

  const handleChangeSpeechRate = (newRate: number) => {
    setHandsFreeRate(newRate);
    handsFreeRateRef.current = newRate;
    playSfx('tap');
    if (handsFreeSpeaking) {
      playHandsFreeStep(handsFreeStepIndexRef.current, newRate);
    }
  };

  const handleReadIngredients = () => {
    stopSpeech();
    setHandsFreeSpeaking(true);
    setHandsFreePauseReason(null);
    playSfx('crystal');
    vibrateVoiceCommandConfirmation('ingredients');
    const isPt = (language || 'pt-BR').toLowerCase().startsWith('pt');
    const ingredientList = recipe.ingredients && recipe.ingredients.length > 0
      ? recipe.ingredients.join(". ")
      : (isPt ? "Nenhum ingrediente listado." : "No ingredients listed.");
    
    const intro = isPt 
      ? `Ingredientes de ${recipe.name}: ${ingredientList}. Diga "continuar" para retomar o passo a passo.`
      : `Ingredients for ${recipe.name}: ${ingredientList}. Say "resume" to continue the steps.`;

    speakWithWebSpeech(intro, {
      lang: language || 'pt-BR',
      rate: handsFreeRateRef.current,
      onEnded: () => {
        setHandsFreeSpeaking(false);
      },
      onError: () => {
        setHandsFreeSpeaking(false);
      }
    });
  };

  const handleVoiceCommand = (command: string) => {
    const trimmed = command.toLowerCase().trim();
    const isPt = (language || 'pt-BR').toLowerCase().startsWith('pt');
    const currentIdx = currentStepIndexRef.current !== null && currentStepIndexRef.current !== undefined
      ? currentStepIndexRef.current 
      : (activeStep !== null ? activeStep : 0);

    // Match custom user-defined aliases and built-in synonyms first
    const { matchedKey, matchedPhrase } = matchVoiceCommandKey(trimmed);

    // Dedicated Hands-Free routing
    if (isHandsFreeActiveRef.current) {
      if (matchedKey === 'pause') {
        handlePauseHandsFree('keyword', matchedPhrase ? matchedPhrase.toUpperCase() : 'PAUSA');
        return;
      }

      if (matchedKey === 'resume') {
        setRecognizedCommand(isPt ? "retomar" : "resume");
        setTimeout(() => setRecognizedCommand(null), 1500);
        setHandsFreePauseReason(null);
        vibrateVoiceCommandConfirmation('resume');
        playHandsFreeStep(handsFreeStepIndexRef.current, handsFreeRateRef.current);
        return;
      }

      if (matchedKey === 'next') {
        setRecognizedCommand(isPt ? "próximo" : "next");
        setTimeout(() => setRecognizedCommand(null), 1500);
        handleHandsFreeNext();
        return;
      }

      if (matchedKey === 'prev') {
        setRecognizedCommand(isPt ? "voltar" : "back");
        setTimeout(() => setRecognizedCommand(null), 1500);
        handleHandsFreePrev();
        return;
      }

      if (matchedKey === 'repeat') {
        setRecognizedCommand(isPt ? "repetir" : "repeat");
        setTimeout(() => setRecognizedCommand(null), 1500);
        handleHandsFreeRepeat();
        return;
      }

      if (matchedKey === 'ingredients') {
        setRecognizedCommand(isPt ? "repetir ingredientes" : "read ingredients");
        setTimeout(() => setRecognizedCommand(null), 2500);
        handleReadIngredients();
        return;
      }

      if (matchedKey === 'exit') {
        setRecognizedCommand(isPt ? "sair" : "exit");
        setTimeout(() => setRecognizedCommand(null), 1500);
        vibrateVoiceCommandConfirmation('general');
        handleToggleHandsFree();
        return;
      }

      // Fallback Keyword Pause Detection
      const isPauseKeyword = 
        trimmed.includes("pausa") ||
        trimmed.includes("pausar") ||
        trimmed.includes("pare") ||
        trimmed.includes("parar") ||
        trimmed.includes("espera") ||
        trimmed.includes("aguarde") ||
        trimmed.includes("silêncio") ||
        trimmed.includes("silencio") ||
        trimmed.includes("calma") ||
        trimmed.includes("parou") ||
        trimmed.includes("stop") ||
        trimmed.includes("pause") ||
        trimmed.includes("wait") ||
        trimmed.includes("hold") ||
        trimmed.includes("quiet") ||
        trimmed.includes("silenciar");

      if (isPauseKeyword) {
        const keywordMatched = trimmed.includes("pausa") ? "PAUSA" : trimmed.includes("pare") ? "PARE" : "PARAR";
        handlePauseHandsFree('keyword', keywordMatched);
        return;
      }

      // Command: Repeat / Read Ingredients
      if (
        trimmed.includes("ingrediente") ||
        trimmed.includes("ingredientes") ||
        trimmed.includes("repetir ingrediente") ||
        trimmed.includes("quais ingredientes") ||
        trimmed.includes("ler ingredientes") ||
        trimmed.includes("listar ingredientes")
      ) {
        setRecognizedCommand(isPt ? "repetir ingredientes" : "read ingredients");
        setTimeout(() => setRecognizedCommand(null), 2500);
        handleReadIngredients();
        return;
      }

      // Command: Voice Guide / Lista de Comandos / Ajuda
      if (
        trimmed.includes("comandos") ||
        trimmed.includes("comando") ||
        trimmed.includes("guia de voz") ||
        trimmed.includes("ajuda") ||
        trimmed.includes("quais comandos") ||
        trimmed.includes("help") ||
        trimmed.includes("commands")
      ) {
        setRecognizedCommand(isPt ? "guia de comandos" : "commands guide");
        setTimeout(() => setRecognizedCommand(null), 2000);
        setIsCommandsPanelOpen(true);
        playSfx('pop');
        vibrateVoiceCommandConfirmation('general');
        return;
      }

      if (trimmed.includes("próximo") || trimmed.includes("proximo") || trimmed.includes("avançar") || trimmed.includes("avancar") || trimmed.includes("next") || trimmed.includes("vai para a frente")) {
        setRecognizedCommand(isPt ? "próximo" : "next");
        setTimeout(() => setRecognizedCommand(null), 1500);
        handleHandsFreeNext();
        return;
      }
      if (trimmed.includes("voltar") || trimmed.includes("anterior") || trimmed.includes("back") || trimmed.includes("previous")) {
        setRecognizedCommand(isPt ? "voltar" : "back");
        setTimeout(() => setRecognizedCommand(null), 1500);
        handleHandsFreePrev();
        return;
      }
      if (trimmed.includes("repetir") || trimmed.includes("de novo") || trimmed.includes("repeat") || trimmed.includes("ouvir")) {
        setRecognizedCommand(isPt ? "repetir" : "repeat");
        setTimeout(() => setRecognizedCommand(null), 1500);
        handleHandsFreeRepeat();
        return;
      }
      if (trimmed.includes("continuar") || trimmed.includes("retomar") || trimmed.includes("ler") || trimmed.includes("play") || trimmed.includes("resume") || trimmed.includes("prosseguir")) {
        setRecognizedCommand(isPt ? "retomar" : "resume");
        setTimeout(() => setRecognizedCommand(null), 1500);
        setHandsFreePauseReason(null);
        vibrateVoiceCommandConfirmation('resume');
        playHandsFreeStep(handsFreeStepIndexRef.current, handsFreeRateRef.current);
        return;
      }
      if (trimmed.includes("fechar") || trimmed.includes("sair") || trimmed.includes("exit") || trimmed.includes("close")) {
        setRecognizedCommand(isPt ? "sair" : "exit");
        setTimeout(() => setRecognizedCommand(null), 1500);
        vibrateVoiceCommandConfirmation('general');
        handleToggleHandsFree();
        return;
      }
    }
    
    // Command: Next / Próximo
    if (trimmed.includes("próximo") || trimmed.includes("proximo") || trimmed.includes("avançar") || trimmed.includes("avancar") || trimmed.includes("seguinte") || trimmed.includes("next") || trimmed.includes("forward")) {
      setRecognizedCommand(isPt ? "próximo" : "next");
      setTimeout(() => setRecognizedCommand(null), 1500);

      const nextIdx = currentIdx + 1;
      if (nextIdx < recipe.instructions.length) {
        stopSpeech();
        setIsPlaying(true);
        isPlayingRef.current = true;
        isContinuousRef.current = false;
        playStep(nextIdx);
      } else {
        speakWithWebSpeech(isPt ? "Você chegou ao final do modo de preparo." : "You have reached the end of the recipe instructions.", { lang: language || 'pt-BR' });
      }
    } 
    // Command: Back / Voltar
    else if (trimmed.includes("voltar") || trimmed.includes("anterior") || trimmed.includes("atrás") || trimmed.includes("atras") || trimmed.includes("back") || trimmed.includes("previous")) {
      setRecognizedCommand(isPt ? "voltar" : "back");
      setTimeout(() => setRecognizedCommand(null), 1500);

      const prevIdx = currentIdx - 1;
      if (prevIdx >= 0) {
        stopSpeech();
        setIsPlaying(true);
        isPlayingRef.current = true;
        isContinuousRef.current = false;
        playStep(prevIdx);
      } else {
        speakWithWebSpeech(isPt ? "Este é o primeiro passo da receita." : "This is the first step of the recipe.", { lang: language || 'pt-BR' });
      }
    } 
    // Command: Repeat / Repetir
    else if (trimmed.includes("repetir") || trimmed.includes("repitir") || trimmed.includes("ouvir") || trimmed.includes("falar") || trimmed.includes("ler") || trimmed.includes("reproduzir") || trimmed.includes("repeat") || trimmed.includes("again")) {
      setRecognizedCommand(isPt ? "repetir" : "repeat");
      setTimeout(() => setRecognizedCommand(null), 1500);

      stopSpeech();
      setIsPlaying(true);
      isPlayingRef.current = true;
      isContinuousRef.current = false;
      playStep(currentIdx);
    } 
    // Command: Stop / Parar
    else if (trimmed.includes("parar") || trimmed.includes("silenciar") || trimmed.includes("pausar") || trimmed.includes("mudo") || trimmed.includes("cancelar") || trimmed.includes("stop") || trimmed.includes("pause") || trimmed.includes("quiet")) {
      setRecognizedCommand(isPt ? "parar" : "stop");
      setTimeout(() => setRecognizedCommand(null), 1500);

      stopSpeech();
      setIsPlaying(false);
      isPlayingRef.current = false;
    } 
    // Command: Help / Ajuda
    else if (trimmed.includes("ajuda") || trimmed.includes("comandos") || trimmed.includes("manual") || trimmed.includes("instruções") || trimmed.includes("instrucoes") || trimmed.includes("help") || trimmed.includes("commands")) {
      setRecognizedCommand(isPt ? "ajuda" : "help");
      setTimeout(() => setRecognizedCommand(null), 1500);
      
      stopSpeech();
      speakWithWebSpeech(isPt ? "Os comandos disponíveis são: próximo, voltar, repetir, parar ou sair." : "Available commands are: next, back, repeat, stop, or exit.", { lang: language || 'pt-BR' });
      setVoiceHelpOpen(true);
    }
    // Command: Exit / Sair
    else if (trimmed.includes("fechar") || trimmed.includes("sair") || trimmed.includes("encerrar") || trimmed.includes("exit") || trimmed.includes("close")) {
      setRecognizedCommand(isPt ? "sair" : "exit");
      setTimeout(() => setRecognizedCommand(null), 1500);

      setIsVoiceModeActive(false);
      stopSpeech();
    }
  };

  // Start/Stop voice recognition based on isVoiceModeActive
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
      if (isVoiceModeActive) {
        setVoiceError(isEn
          ? "Your browser does not support the native Speech Recognition API. Use the interactive test buttons below to try commands."
          : "Seu navegador não tem suporte à API de Reconhecimento de Voz nativa. Use os botões interativos de teste abaixo para validar os comandos.");
      }
      return;
    }

    let recognition: any = null;

    const startRecognition = () => {
      try {
        recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = language || 'pt-BR';

        recognition.onstart = () => {
          setIsListening(true);
          setVoiceError(null);
        };

        recognition.onresult = (event: any) => {
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];
            const transcript = result[0].transcript.trim().toLowerCase();
            setVoiceTranscript(transcript);

            // Check voice detection sensitivity against kitchen ambient noise
            const measuredVolume = Math.max(recentPeakVolumeRef.current, currentAudioLevelRef.current);
            const sensitivityCutoff = voiceSensitivityRef.current;
            // When audio level is actively tracked (> 0), filter out sounds quieter than the sensitivity threshold (with 0.7 margin)
            const isBelowThreshold = isHandsFreeActiveRef.current && measuredVolume > 0 && measuredVolume < (sensitivityCutoff * 0.7);

            if (isBelowThreshold) {
              // Ignore accidental noise triggers (frying pan, water running, clattering cutlery)
              console.log(`[Hands-Free Sensitivity] Ruído de cozinha filtrado: ${measuredVolume}% < limiar ${sensitivityCutoff}%`);
              setVoiceTranscript(isEn ? `Ambient noise filtered (${measuredVolume}% < ${sensitivityCutoff}%)` : `Ruído ambiente filtrado (${measuredVolume}% < ${sensitivityCutoff}%)`);
              return;
            }

            // Fast-path immediate keyword pause: halts speech in <150ms before end-of-speech pause!
            const isImmediatePauseWord =
              transcript.includes("pausa") ||
              transcript.includes("pausar") ||
              transcript.includes("pare") ||
              transcript.includes("parar") ||
              transcript.includes("espera") ||
              transcript.includes("aguarde") ||
              transcript.includes("silêncio") ||
              transcript.includes("silencio") ||
              transcript.includes("calma") ||
              transcript.includes("stop") ||
              transcript.includes("pause");

            if (isImmediatePauseWord) {
              if (isHandsFreeActiveRef.current) {
                const keywordMatched = transcript.includes("pausa") ? "PAUSA" : transcript.includes("pare") ? "PARE" : "PARAR";
                handlePauseHandsFree('keyword', keywordMatched);
              } else {
                stopSpeech();
                setIsPlaying(false);
                isPlayingRef.current = false;
              }
              return;
            }

            // Route standard navigation commands on final results
            if (result.isFinal) {
              handleVoiceCommand(transcript);
            }
          }
        };

        recognition.onerror = (errEvent: any) => {
          console.warn("Speech Recognition Error:", errEvent);
          if (errEvent.error === 'not-allowed') {
            setVoiceError(isEn
              ? "Microphone access was denied or is unavailable. Browser security policies (iframe) may restrict audio capture. You can still test features using the interactive simulator below."
              : "Acesso ao microfone foi negado ou indisponível. Fórmulas de visualização de segurança (iframe) podem limitar o uso direto da captura de áudio. Sinta-se à vontade para utilizar e testar as ricas funcionalidades utilizando o simulador interativo abaixo.");
            setIsListening(false);
          } else if (errEvent.error === 'no-speech') {
            // Keep going, non-fatal
          } else {
            console.warn("Speech recognition non-fatal error:", errEvent.error);
          }
        };

        recognition.onend = () => {
          setIsListening(false);
          if (isVoiceModeActiveRef.current) {
            setTimeout(() => {
              if (isVoiceModeActiveRef.current) {
                try {
                  recognition.start();
                } catch (e) {
                  console.warn("Failed to auto-restart recognition:", e);
                }
              }
            }, 600);
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch (err: any) {
        console.warn("Failed to start SpeechRecognition:", err);
        setVoiceError(isEn ? "Failed to start audio capture. Try using the simulation buttons below." : "Erro ao iniciar captura de áudio. Experimente utilizar os botões de simulação abaixo.");
      }
    };

    isVoiceModeActiveRef.current = isVoiceModeActive;

    if (isVoiceModeActive) {
      setVoiceError(null);
      const isPt = (language || 'pt-BR').toLowerCase().startsWith('pt');
      setVoiceTranscript(isPt ? "Modo Guiado por Voz ativo! Diga 'próximo', 'voltar', 'repetir' ou simule abaixo." : "Voice Guided Mode active! Say 'Next' or 'Repeat' to navigate.");
      startRecognition();
      // Read current/first step aloud via Web Speech API
      const initialIdx = activeStep !== null ? activeStep : 0;
      playStep(initialIdx);
    } else {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch (e) {}
         recognitionRef.current = null;
      }
      setIsListening(false);
      setVoiceTranscript('');
    }

    return () => {
      isVoiceModeActiveRef.current = false;
      if (recognition) {
        try {
          recognition.onend = null;
          recognition.stop();
        } catch (e) {}
      }
    };
  }, [isVoiceModeActive, language]);

  const contrastClasses = {
    'contrast-max': {
      container: 'bg-white dark:bg-black text-black dark:text-white border-4 border-black dark:border-white shadow-2xl',
      card: 'bg-slate-100 dark:bg-[#121212] border-2 border-black dark:border-white text-black dark:text-white',
      badge: 'bg-emerald-700 dark:bg-emerald-500 text-white font-black',
      accentText: 'text-emerald-800 dark:text-emerald-300 font-black',
      buttonPrimary: 'bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white border-2 border-black dark:border-white font-black',
      buttonSecondary: 'bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border-2 border-black dark:border-white font-bold',
      divider: 'border-black dark:border-white',
      checkboxChecked: 'bg-emerald-700 dark:bg-emerald-500 text-white border-black dark:border-white',
      stepNumber: 'bg-emerald-700 dark:bg-emerald-500 text-white font-black',
      stepNumberCompleted: 'bg-slate-700 dark:bg-slate-300 text-white dark:text-black font-black'
    },
    'contrast-yellow': {
      container: 'bg-black text-[#ffff00] border-4 border-[#ffff00] shadow-2xl',
      card: 'bg-[#0a0a0a] border-2 border-[#ffff00] text-[#ffff00]',
      badge: 'bg-[#ffff00] text-black font-black',
      accentText: 'text-[#ffff00] font-black underline',
      buttonPrimary: 'bg-[#ffff00] hover:bg-[#e6e600] text-black border-2 border-[#ffff00] font-black',
      buttonSecondary: 'bg-[#181818] hover:bg-[#282828] text-[#ffff00] border-2 border-[#ffff00] font-bold',
      divider: 'border-[#ffff00]',
      checkboxChecked: 'bg-[#ffff00] text-black border-[#ffff00]',
      stepNumber: 'bg-[#ffff00] text-black font-black',
      stepNumberCompleted: 'bg-[#333333] text-[#ffff00] border-2 border-[#ffff00] font-black'
    },
    'contrast-soft': {
      container: 'bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-50 border-2 border-emerald-600 dark:border-emerald-500 shadow-xl',
      card: 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100',
      badge: 'bg-emerald-600 text-white font-bold',
      accentText: 'text-emerald-600 dark:text-emerald-400 font-bold',
      buttonPrimary: 'bg-emerald-600 hover:bg-emerald-700 text-white font-bold',
      buttonSecondary: 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-700 font-bold',
      divider: 'border-slate-200 dark:border-slate-800',
      checkboxChecked: 'bg-emerald-600 text-white border-emerald-600',
      stepNumber: 'bg-emerald-600 text-white font-bold',
      stepNumberCompleted: 'bg-slate-700 text-white font-bold'
    }
  };

  const fontSizeClasses = {
    normal: {
      body: 'text-lg leading-relaxed',
      title: 'text-2xl sm:text-3xl font-extrabold',
      sectionTitle: 'text-xl font-black tracking-wide',
      statValue: 'text-2xl font-black',
      statLabel: 'text-xs font-bold uppercase tracking-wider',
      stepText: 'text-lg leading-relaxed font-normal',
      ingText: 'text-lg font-medium'
    },
    large: {
      body: 'text-xl leading-loose',
      title: 'text-3xl sm:text-4xl font-extrabold',
      sectionTitle: 'text-2xl font-black tracking-wide',
      statValue: 'text-3xl font-black',
      statLabel: 'text-sm font-bold uppercase tracking-wider',
      stepText: 'text-xl leading-loose font-medium',
      ingText: 'text-xl font-semibold'
    },
    xlarge: {
      body: 'text-2xl leading-loose',
      title: 'text-4xl sm:text-5xl font-black',
      sectionTitle: 'text-3xl font-black tracking-wide',
      statValue: 'text-4xl font-black',
      statLabel: 'text-base font-black uppercase tracking-wider',
      stepText: 'text-2xl leading-loose font-medium',
      ingText: 'text-2xl font-semibold'
    },
    xxlarge: {
      body: 'text-3xl leading-loose',
      title: 'text-5xl sm:text-6xl font-black',
      sectionTitle: 'text-4xl font-black tracking-wide',
      statValue: 'text-5xl font-black',
      statLabel: 'text-lg font-black uppercase tracking-wider',
      stepText: 'text-3xl leading-loose font-semibold',
      ingText: 'text-3xl font-bold'
    }
  };

  if (isReadingModeActive) {
    const activeContrast = contrastClasses[readingContrast];
    const activeFont = fontSizeClasses[readingFontSize];
    const checkedIngCount = Object.values(checkedIngredients).filter(Boolean).length;
    const completedStepCount = Object.values(completedSteps).filter(Boolean).length;
    const progressPercent = Math.round((completedStepCount / (recipe.instructions.length || 1)) * 100);

    return (
      <div 
        id={`recipe-reading-mode-${recipe.id}`}
        className={`rounded-[28px] overflow-hidden transition-all duration-300 p-6 sm:p-10 space-y-8 ${activeContrast.container}`}
      >
        {/* Top Control Bar for Accessibility */}
        <div className={`flex flex-wrap items-center justify-between gap-4 pb-6 border-b ${activeContrast.divider}`}>
          <div className="flex items-center gap-3">
            <span className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm ${activeContrast.badge}`}>
              <BookOpen className="w-5 h-5" />
              <span>{t('recipe_accessible_reading', 'Modo de Leitura Acessível')}</span>
            </span>
            <span className="hidden sm:inline-block text-xs font-bold opacity-80">
              {isEn ? 'Large fonts • High contrast' : 'Fontes ampliadas • Alto contraste'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Font Sizer Controls */}
            <div className={`flex items-center p-1 rounded-xl border ${activeContrast.divider} ${activeContrast.card}`}>
              <span className="text-[11px] font-black uppercase px-2 opacity-70">{isEn ? 'Font:' : 'Fonte:'}</span>
              <button
                type="button"
                onClick={() => handleFontSizeChange('normal')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  readingFontSize === 'normal' ? activeContrast.badge : 'hover:opacity-80'
                }`}
                title={isEn ? 'Normal Font (18px)' : 'Fonte Normal (18px)'}
              >
                A
              </button>
              <button
                type="button"
                onClick={() => handleFontSizeChange('large')}
                className={`px-2.5 py-1.5 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                  readingFontSize === 'large' ? activeContrast.badge : 'hover:opacity-80'
                }`}
                title={isEn ? 'Large Font (20px)' : 'Fonte Grande (20px)'}
              >
                A+
              </button>
              <button
                type="button"
                onClick={() => handleFontSizeChange('xlarge')}
                className={`px-2.5 py-1.5 rounded-lg text-base font-black transition-all cursor-pointer ${
                  readingFontSize === 'xlarge' ? activeContrast.badge : 'hover:opacity-80'
                }`}
                title={isEn ? 'Extra Large Font (24px)' : 'Fonte Extra Grande (24px)'}
              >
                A++
              </button>
              <button
                type="button"
                onClick={() => handleFontSizeChange('xxlarge')}
                className={`px-2.5 py-1.5 rounded-lg text-lg font-black transition-all cursor-pointer ${
                  readingFontSize === 'xxlarge' ? activeContrast.badge : 'hover:opacity-80'
                }`}
                title={isEn ? 'Giant Font (30px)' : 'Fonte Gigante (30px)'}
              >
                A+++
              </button>
            </div>

            {/* Contrast Mode Selector */}
            <div className={`flex items-center p-1 rounded-xl border ${activeContrast.divider} ${activeContrast.card}`}>
              <button
                type="button"
                onClick={() => handleContrastChange('contrast-max')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  readingContrast === 'contrast-max' ? activeContrast.badge : 'hover:opacity-80'
                }`}
                title={isEn ? 'Black & White / High Contrast' : 'Preto e Branco / Alto Contraste'}
              >
                {isEn ? 'B&W' : 'P&B'}
              </button>
              <button
                type="button"
                onClick={() => handleContrastChange('contrast-yellow')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  readingContrast === 'contrast-yellow' ? activeContrast.badge : 'hover:opacity-80'
                }`}
                title={isEn ? 'Yellow on Black (Low Vision)' : 'Amarelo sobre Preto (Baixa Visão)'}
              >
                {isEn ? '🟡 Yellow' : '🟡 Amarelo'}
              </button>
              <button
                type="button"
                onClick={() => handleContrastChange('contrast-soft')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  readingContrast === 'contrast-soft' ? activeContrast.badge : 'hover:opacity-80'
                }`}
                title={isEn ? 'Soft Emerald' : 'Suave Esmeralda'}
              >
                {isEn ? '🟢 Soft' : '🟢 Suave'}
              </button>
            </div>

            {/* Save Offline Button in Reading Mode */}
            <button
              type="button"
              onClick={handleToggleOffline}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm transition-all cursor-pointer ${
                isSavedOffline
                  ? 'bg-emerald-600 text-white font-black'
                  : activeContrast.buttonSecondary
              }`}
              title={
                isSavedOffline
                  ? (isEn ? "Recipe saved on device (offline access)" : "Receita salva no dispositivo (acesso offline)")
                  : (isEn ? "Save recipe to read even without internet connection" : "Salvar receita para ler mesmo sem conexão à internet")
              }
              id={`btn-save-offline-reading-${recipe.id}`}
            >
              {isSavedOffline ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-white" />
                  <span>{isEn ? 'Saved Offline' : 'Salvo Offline'}</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-4 h-4" />
                  <span>{isEn ? 'Save Offline' : 'Salvar para Offline'}</span>
                </>
              )}
            </button>

            {/* Print Recipe Button in Reading Mode */}
            <PrintRecipe
              recipe={recipe}
              variant="custom"
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeContrast.buttonSecondary}`}
              title={isEn ? "Print recipe for the kitchen (clean sheet layout)" : "Imprimir receita para cozinha (formato limpo de folha)"}
              id={`btn-print-reading-${recipe.id}`}
              label={isEn ? "Print" : "Imprimir"}
              servingsMultiplier={multiplier}
            />

            {/* Export to PDF Button in Reading Mode */}
            <ExportRecipePdfButton
              recipe={recipe}
              variant="custom"
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeContrast.buttonSecondary}`}
              id={`btn-export-pdf-reading-${recipe.id}`}
              testId="recipe-reading-export-pdf-btn"
              servingsMultiplier={multiplier}
            />

            {/* Hands-Free Button in Reading Mode */}
            <button
              type="button"
              data-malu-voice-id="Aoede"
              onClick={() => handleToggleHandsFree()}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm transition-all cursor-pointer font-bold ${
                isHandsFreeActive
                  ? 'bg-amber-500 text-slate-950 font-black shadow-lg shadow-amber-500/30'
                  : activeContrast.buttonSecondary
              }`}
              title={isEn ? "Hands-Free Mode: browser speech synthesis reads the step-by-step recipe aloud while you cook" : "Modo Hands-Free: a síntese de fala do navegador lê o passo a passo da receita em voz alta enquanto você cozinha"}
              id={`btn-hands-free-reading-${recipe.id}`}
            >
              <Headphones className="w-4 h-4" />
              <span>{isHandsFreeActive ? (isEn ? 'Hands-Free Active' : 'Hands-Free Ativo') : (isEn ? 'Hands-Free Mode' : 'Modo Hands-Free')}</span>
            </button>

            {/* Exit Reading Mode Button */}
            <button
              type="button"
              onClick={() => handleToggleReadingMode(false)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm transition-all cursor-pointer ${activeContrast.buttonSecondary}`}
              title={isEn ? "Return to normal layout" : "Voltar ao layout normal"}
            >
              <X className="w-4 h-4" />
              <span>{isEn ? 'Exit Reading' : 'Sair da Leitura'}</span>
            </button>
          </div>
        </div>

        {/* Header Section: Title and Big Stats */}
        <div className="space-y-4">
          <h2 className={`${activeFont.title} leading-tight`}>
            {recipe.name}
          </h2>
          <p className={`${activeFont.body} opacity-90 font-normal max-w-4xl`}>
            {recipe.description}
          </p>

          {/* Big High-Contrast Stats Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div className={`p-4 rounded-2xl border ${activeContrast.card} flex items-center gap-4`}>
              <div className={`p-3 rounded-xl ${activeContrast.badge}`}>
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <span className={activeFont.statLabel}>{isEn ? 'Prep Time' : 'Tempo de Preparo'}</span>
                <div className={`${activeFont.statValue} leading-none mt-1`}>{recipe.prepTime}</div>
              </div>
            </div>

            <div className={`p-4 rounded-2xl border ${activeContrast.card} flex items-center gap-4`}>
              <div className={`p-3 rounded-xl ${activeContrast.badge}`}>
                <Flame className="w-6 h-6" />
              </div>
              <div>
                <span className={activeFont.statLabel}>{isEn ? 'Calories' : 'Calorias'}</span>
                <div className={`${activeFont.statValue} leading-none mt-1`}>{nutrition.calories} kcal</div>
              </div>
            </div>

            <div className={`p-4 rounded-2xl border ${activeContrast.card} flex items-center gap-4`}>
              <div className={`p-3 rounded-xl ${activeContrast.badge}`}>
                <Utensils className="w-6 h-6" />
              </div>
              <div className="w-full">
                <span className={activeFont.statLabel}>{t('recipe_proteins_macros', 'Proteínas & Macros')}</span>
                <div className="space-y-2 mt-2">
                  {[
                    { label: 'Prot', value: nutrition.protein, max: 100, color: 'bg-blue-500' },
                    { label: 'Carb', value: nutrition.carbs, max: 100, color: 'bg-amber-500' },
                    { label: isEn ? 'Fat' : 'Gord', value: nutrition.fat, max: 100, color: 'bg-pink-500' }
                  ].map(macro => (
                    <div key={macro.label} className="text-xs">
                      <div className="flex justify-between mb-1">
                        <span>{macro.label}</span>
                        <span>{macro.value}g</span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.min(100, (macro.value / macro.max) * 100)}%` }}
                          transition={{ duration: 1, ease: "easeOut" }}
                          className={`h-full ${macro.color}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Serving Size Adjuster */}
          <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-4 ${activeContrast.card}`}>
            <div className="flex items-center gap-3">
              <span className={`p-2.5 rounded-xl ${activeContrast.badge}`}>
                <Utensils className="w-5 h-5 text-emerald-500" />
              </span>
              <div>
                <h4 className="font-bold text-sm sm:text-base leading-tight">
                  {isEn
                    ? `Serving Size Adjuster (${servings} ${servings === 1 ? 'serving' : 'servings'})`
                    : `Ajustador de Porções (${servings} ${servings === 1 ? 'porção' : 'porções'}) - TEST`}
                </h4>
                <p className="text-xs opacity-75">
                  {isEn ? 'Automatically recalculates ingredients and nutritional macros' : 'Recalcula automaticamente os ingredientes e os macros nutricionais'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {[1, 2, 4, 6, 8].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setServings(s);
                    playSfx('tap');
                    vibrate(10);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    servings === s
                      ? 'bg-emerald-600 text-white shadow-md'
                      : activeContrast.buttonSecondary
                  }`}
                >
                  {s} {isEn ? (s === 1 ? 'serving' : 'servings') : (s === 1 ? 'porção' : 'porções')}
                </button>
              ))}

              <div className="flex items-center ml-2 border rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    if (servings > 1) {
                      setServings(servings - 1);
                      playSfx('tap');
                      vibrate(10);
                    }
                  }}
                  className="px-3 py-1.5 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors text-sm font-bold cursor-pointer"
                >
                  -
                </button>
                <span className="px-3 py-1.5 text-xs sm:text-sm font-black min-w-[2.5rem] text-center bg-slate-100 dark:bg-slate-800">
                  {servings}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (servings < 20) {
                      setServings(servings + 1);
                      playSfx('tap');
                      vibrate(10);
                    }
                  }}
                  className="px-3 py-1.5 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors text-sm font-bold cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Full Narration Audio Controls Bar */}
          <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-4 ${activeContrast.card}`}>
            <div className="flex items-center gap-3">
              <span className={`p-2 rounded-xl ${activeContrast.badge}`}>
                <Volume2 className="w-5 h-5" />
              </span>
              <div>
                <h4 className="font-bold text-sm sm:text-base leading-tight">{t('recipe_full_audio_narration', 'Narração em Áudio Completa')}</h4>
                <p className="text-xs opacity-80 mt-0.5">{t('recipe_audio_hint', 'Ouça toda a receita narrada pela voz da NutriAI Malu')}</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                data-malu-voice-id="Aoede"
                onClick={handleToggleNarrateFullRecipe}
                className={`flex items-center gap-2 px-5 py-3 rounded-xl text-sm transition-all cursor-pointer ${
                  isNarratingFull ? 'bg-rose-600 text-white font-black animate-pulse' : activeContrast.buttonPrimary
                }`}
              >
                {isNarratingFull ? (
                  <>
                    <Square className="w-4 h-4 fill-current" />
                    <span>{t('recipe_pause_audio', 'Pausar Áudio da Receita')}</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4" />
                    <span>{isEn ? 'Listen to Full Recipe' : 'Ouvir Receita Inteira'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Section 1: Ingredients Checklist */}
        <div className="space-y-4 pt-2">
          <div className={`flex flex-wrap items-center justify-between gap-4 pb-3 border-b ${activeContrast.divider}`}>
            <div>
              <h3 className={`${activeFont.sectionTitle} flex items-center gap-3`}>
                <span>{isEn ? '1. Ingredients List' : '1. Lista de Ingredientes'}</span>
                <span className={`text-xs px-2.5 py-1 rounded-full ${activeContrast.badge}`}>
                  {isEn ? `${checkedIngCount} of ${recipe.ingredients.length} ready` : `${checkedIngCount} de ${recipe.ingredients.length} separados`}
                </span>
              </h3>
              <p className="text-xs sm:text-sm opacity-75 mt-1">
                {isEn ? 'Tap ingredients to check them off as you gather them' : 'Toque nos ingredientes para marcá-los conforme for separando'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-malu-voice-id="Aoede"
                onClick={handleToggleNarrateIngredients}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm transition-all cursor-pointer ${
                  isNarratingIngredients ? 'bg-rose-600 text-white font-bold' : activeContrast.buttonSecondary
                }`}
                title={isEn ? "Listen to ingredients only" : "Ouvir apenas os ingredientes"}
              >
                {isNarratingIngredients ? <Square className="w-4 h-4 fill-current" /> : <Volume2 className="w-4 h-4" />}
                <span>{isNarratingIngredients ? (isEn ? 'Stop Reading' : 'Parar Leitura') : (isEn ? 'Listen Ingredients' : 'Ouvir Ingredientes')}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleAllIngredients}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${activeContrast.buttonSecondary}`}
              >
                {checkedIngCount === recipe.ingredients.length ? (isEn ? 'Uncheck All' : 'Desmarcar Todos') : (isEn ? 'Check All' : 'Marcar Todos')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {recipe.ingredients.map((ing, idx) => {
              const isChecked = !!checkedIngredients[idx];
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setCheckedIngredients(prev => ({ ...prev, [idx]: !isChecked }));
                    playSfx(isChecked ? 'pop' : 'tap');
                    vibrate(12);
                  }}
                  className={`w-full flex items-start gap-4 p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                    isChecked
                      ? 'opacity-60 bg-emerald-950/20 border-emerald-500/30'
                      : activeContrast.card
                  }`}
                >
                  <div className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 mt-0.5 transition-all ${
                    isChecked
                      ? activeContrast.checkboxChecked
                      : 'border-current'
                  }`}>
                    {isChecked && <Check className="w-5 h-5 stroke-[3]" />}
                  </div>
                  <span className={`${activeFont.ingText} ${isChecked ? 'line-through' : ''}`}>
                    {ing}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Section 2: Step-by-Step Instructions */}
        <div className="space-y-6 pt-4">
          <div className={`flex flex-wrap items-center justify-between gap-4 pb-3 border-b ${activeContrast.divider}`}>
            <div>
              <h3 className={`${activeFont.sectionTitle} flex items-center gap-3`}>
                <span>{isEn ? '2. Step-by-Step Instructions' : '2. Modo de Preparo Passo a Passo'}</span>
                <span className={`text-xs px-2.5 py-1 rounded-full ${activeContrast.badge}`}>
                  {isGuidedStepMode
                    ? (isEn ? `${visibleStepsCount} of ${totalSteps} revealed` : `${visibleStepsCount} de ${totalSteps} revelados`)
                    : (isEn ? `${completedStepCount} of ${totalSteps} completed (${progressPercent}%)` : `${completedStepCount} de ${totalSteps} concluídos (${progressPercent}%)`)}
                </span>
              </h3>
              <p className="text-xs sm:text-sm opacity-75 mt-1">
                {isGuidedStepMode 
                  ? (isEn ? 'Guided Mode active: reveal each step one by one by tapping "Next Step".' : 'Modo Guiado ativo: revele cada etapa uma a uma tocando em "Próximo Passo".')
                  : (isEn ? 'Follow the instructions at your pace. Tap "Listen to this Step" for isolated narration.' : 'Siga as instruções com calma. Toque em "Ouvir este passo" para narração isolada.')}
              </p>
            </div>

            {/* Mode Switcher and Voice Reading Trigger */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                data-malu-voice-id="Aoede"
                onClick={() => {
                  const next = !isAutoReadEnabled;
                  setIsAutoReadEnabled(next);
                  playSfx('tap');
                  vibrate(12);
                  if (next) {
                    isPlayingRef.current = true;
                    isContinuousRef.current = false;
                    playStep(activeStep !== null ? activeStep : (visibleStepsCount - 1));
                  } else {
                    stopSpeech();
                    setIsPlaying(false);
                    isPlayingRef.current = false;
                  }
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                  isAutoReadEnabled
                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 shadow-sm'
                    : 'opacity-70 hover:opacity-100 border-white/20'
                }`}
                title={
                  (language || 'pt-BR').toLowerCase().startsWith('pt')
                    ? "Ouvir cada passo lido em voz alta (Web Speech API) ao avançar"
                    : "Listen to each step read aloud (Web Speech API) when advancing"
                }
              >
                {isAutoReadEnabled && isPlaying ? (
                  <Volume2 className="w-4 h-4 text-emerald-400 animate-pulse" />
                ) : isAutoReadEnabled ? (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <VolumeX className="w-4 h-4 opacity-60" />
                )}
                <span>
                  {(language || 'pt-BR').toLowerCase().startsWith('pt')
                    ? (isAutoReadEnabled ? 'Voz Ativa' : 'Ouvir Instruções')
                    : (isAutoReadEnabled ? 'Voice Active' : 'Listen')}
                </span>
              </button>

              <div className="flex items-center gap-1.5 p-1 rounded-xl border border-emerald-500/20 bg-emerald-950/20 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setIsGuidedStepMode(true);
                    if (visibleStepsCount === totalSteps) setVisibleStepsCount(1);
                    playSfx('tap');
                  }}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                    isGuidedStepMode
                      ? 'bg-emerald-500 text-white shadow-sm'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  {isEn ? 'Step by Step' : 'Passo a Passo'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsGuidedStepMode(false);
                    setVisibleStepsCount(totalSteps);
                    playSfx('tap');
                  }}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                    !isGuidedStepMode
                      ? 'bg-emerald-500 text-white shadow-sm'
                      : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  {isEn ? `View All (${totalSteps})` : `Ver Todos (${totalSteps})`}
                </button>
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          <div className={`w-full h-3 rounded-full border overflow-hidden ${activeContrast.divider} ${activeContrast.card}`}>
            <div 
              className={`h-full transition-all duration-500 ${activeContrast.badge}`}
              style={{ width: `${isGuidedStepMode ? Math.round((visibleStepsCount / (totalSteps || 1)) * 100) : progressPercent}%` }}
            />
          </div>

          {/* Staggered Animated Steps List */}
          <motion.div 
            key={`modal_steps_${isGuidedStepMode ? 'guided_' + visibleStepsCount : 'all'}`}
            variants={stepsContainerVariants}
            initial="hidden"
            animate="visible"
            className="space-y-4"
          >
            {(isGuidedStepMode ? recipe.instructions.slice(0, visibleStepsCount) : recipe.instructions).map((step, idx) => {
              const isCompleted = !!completedSteps[idx];
              const isSpeakingThis = isPlaying && activeStep === idx;
              const isNewlyRevealed = isGuidedStepMode && idx === visibleStepsCount - 1;
              return (
                <motion.div
                  key={idx}
                  variants={stepItemVariants}
                  layout
                  className={`p-5 sm:p-6 rounded-2xl border transition-all space-y-4 ${
                    isCompleted
                      ? 'opacity-70 bg-emerald-950/15 border-emerald-500/40'
                      : isSpeakingThis
                      ? 'ring-4 ring-emerald-500/50 shadow-xl ' + activeContrast.card
                      : isNewlyRevealed
                      ? 'border-emerald-500/50 shadow-lg ' + activeContrast.card
                      : activeContrast.card
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4 flex-1">
                      <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 text-lg font-bold ${
                        isCompleted ? activeContrast.stepNumberCompleted : activeContrast.stepNumber
                      }`}>
                        {idx + 1}
                      </div>
                      <div className="flex-1 space-y-3">
                        <p className={`${activeFont.stepText} ${isCompleted ? 'line-through' : ''}`}>
                          {step}
                        </p>
                        <RecipeStepTimer stepText={step} stepIndex={idx} recipeName={recipe.name} />
                      </div>
                    </div>
                  </div>

                  {/* Actions for Step */}
                  <div className={`flex flex-wrap items-center justify-between gap-3 pt-3 border-t ${activeContrast.divider}`}>
                    <button
                      type="button"
                      data-malu-voice-id="Aoede"
                      onClick={() => handlePlaySingleStep(idx)}
                      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                        isSpeakingThis
                          ? 'bg-rose-600 text-white animate-pulse'
                          : activeContrast.buttonSecondary
                      }`}
                    >
                      {isSpeakingThis ? <Square className="w-4 h-4 fill-current" /> : <Volume2 className="w-4 h-4" />}
                      <span>{isSpeakingThis ? (isEn ? 'Stop Step Reading' : 'Parar Leitura do Passo') : (isEn ? 'Listen to this Step' : 'Ouvir este Passo')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCompletedSteps(prev => ({ ...prev, [idx]: !isCompleted }));
                        playSfx(isCompleted ? 'pop' : 'success');
                        vibrate(15);
                      }}
                      className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                        isCompleted
                          ? activeContrast.buttonPrimary
                          : activeContrast.buttonSecondary
                      }`}
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>{isCompleted ? (isEn ? 'Step Completed!' : 'Passo Concluído!') : (isEn ? 'Mark as Completed' : 'Marcar como Concluído')}</span>
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>

          {/* Interactive Step-by-Step 'Next Step' Control Bar */}
          {isGuidedStepMode && (
            <div className={`flex flex-wrap items-center justify-between gap-3 pt-4 border-t ${activeContrast.divider}`}>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePreviousStep}
                  disabled={visibleStepsCount <= 1}
                  className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${activeContrast.buttonSecondary}`}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{isEn ? 'Previous Step' : 'Passo Anterior'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetSteps}
                  title={isEn ? "Restart from first step" : "Recomeçar do primeiro passo"}
                  className={`p-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${activeContrast.buttonSecondary}`}
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              {visibleStepsCount < totalSteps ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="flex items-center gap-2 px-6 py-3 rounded-xl text-xs sm:text-sm font-bold bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 hover:scale-[1.02] active:scale-95 transition-all cursor-pointer"
                >
                  <span>{isEn ? `Next Step (${visibleStepsCount + 1} of ${totalSteps})` : `Próximo Passo (${visibleStepsCount + 1} de ${totalSteps})`}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="flex items-center gap-2 px-5 py-2.5 bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 rounded-xl text-xs sm:text-sm font-bold"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>{isEn ? 'All steps revealed! Enjoy cooking! 🎉' : 'Todas as etapas reveladas! Bom preparo! 🎉'}</span>
                </motion.div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Exit & Return Actions */}
        <div className={`flex flex-wrap items-center justify-between gap-4 pt-6 border-t ${activeContrast.divider}`}>
          <button
            type="button"
            onClick={() => handleToggleReadingMode(false)}
            className={`flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold transition-all cursor-pointer ${activeContrast.buttonSecondary}`}
          >
            <X className="w-4 h-4" />
            <span>{isEn ? 'Back to Normal Mode' : 'Voltar ao Modo Normal'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const el = document.getElementById(`recipe-reading-mode-${recipe.id}`);
              el?.scrollIntoView({ behavior: 'smooth' });
              playSfx('tap');
            }}
            className={`flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold transition-all cursor-pointer ${activeContrast.buttonSecondary}`}
          >
            <ArrowUp className="w-4 h-4" />
            <span>{isEn ? 'Back to Top' : 'Subir ao Topo'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white/40 dark:bg-slate-800/40 backdrop-blur-xl rounded-[32px] clay-card overflow-hidden shadow-xl border border-white/60 dark:border-slate-700/50">
      {/* Visual representation of the recipe with AI generator */}
      {recipeImage ? (
        <div className="relative w-full h-[250px] md:h-[350px] overflow-hidden group/image border-b border-white/60 dark:border-slate-700/50">
          <img 
            src={recipeImage}
            alt={recipe.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-700 group-hover/image:scale-[1.02]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/20 pointer-events-none" />
          <div className="absolute top-4 right-4 z-20">
            <FoodPhotoSalesFeedback
              productName={recipe.name}
              category="prepared_meal"
              photoUrl={recipeImage}
              compact={true}
            />
          </div>

          <button
            onClick={handleGenerateImage}
            disabled={isGeneratingImage}
            className="absolute bottom-4 right-4 flex items-center gap-2 bg-black/60 hover:bg-black/80 backdrop-blur-md text-white text-xs font-semibold px-4 py-2.5 rounded-full border border-white/20 transition-all shadow-lg active:scale-95 disabled:opacity-50 z-10"
          >
            {isGeneratingImage ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                {isEn ? 'Regenerating Image...' : 'Regerando Imagem...'}
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
                {isEn ? 'Regenerate AI Image' : 'Regerar Imagem com IA'}
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="relative w-full h-[200px] md:h-[260px] bg-gradient-to-br from-emerald-50/50 to-teal-50/50 dark:from-slate-800/25 dark:to-emerald-950/15 flex flex-col items-center justify-center text-center p-6 border-b border-white/60 dark:border-slate-700/50 group/placeholder overflow-hidden">
          {/* Ambient glowing fields */}
          <div className="absolute top-1/4 left-1/4 w-20 h-20 bg-emerald-500/5 rounded-full blur-xl pointer-events-none animate-pulse" />
          <div className="absolute bottom-1/4 right-1/4 w-20 h-20 bg-amber-500/5 rounded-full blur-xl pointer-events-none animate-pulse" />

          <div className="relative z-10 flex flex-col items-center max-w-sm">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500 dark:text-emerald-400 mb-4 shadow-sm group-hover/placeholder:scale-110 transition-transform duration-300">
              <Sparkles className="w-6 h-6 animate-pulse text-emerald-500" />
            </div>
            <h4 className="font-serif text-lg font-bold text-slate-700 dark:text-slate-200 mb-1">
              {isEn ? 'Recipe Preview' : 'Visualização da Receita'}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 leading-relaxed">
              {isEn ? 'Want to see how your dish will look? Generate a realistic premium preview with our AI.' : 'Deseja ver como seu prato ficará? Gere uma visualização premium e realista com nossa IA.'}
            </p>
            <button
              onClick={handleGenerateImage}
              disabled={isGeneratingImage}
              className="flex items-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-xs font-semibold px-5 py-2.5 rounded-full shadow-md hover:shadow-lg hover:shadow-emerald-500/10 active:scale-95 transition-all disabled:opacity-50 disabled:pointer-events-none"
            >
              {isGeneratingImage ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  {isEn ? 'Cooking Image...' : 'Cozinhando Imagem...'}
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  {isEn ? 'Generate Realistic Dish Photo' : 'Gerar Foto Realista do Prato'}
                </>
              )}
            </button>
            {imageError && (
              <p className="text-[10px] text-rose-500 dark:text-rose-400 mt-2 font-medium">
                ⚠️ {imageError}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="bg-white/30 dark:bg-slate-800/30 p-8 md:p-12 border-b border-white/60 dark:border-slate-700/50">
        {/* Dedicated Offline Mode Card Banner */}
        <div className="w-full mb-6 p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-950/80 via-slate-900/90 to-teal-950/80 border border-emerald-500/30 shadow-lg backdrop-blur-md space-y-3 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0 shadow-inner">
                <WifiOff className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="font-serif text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    {isEn ? 'Dedicated Offline Mode' : 'Modo Offline Dedicado'}
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 uppercase tracking-wider">
                    {isNetworkOnline ? (isEn ? '✓ Saved Locally' : '✓ Salvo Localmente') : (isEn ? '📶 No Connection' : '📶 Sem Conexão')}
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  {isEn
                    ? `Instructions (${recipe.instructions?.length || 0} steps) and ingredients (${recipe.ingredients?.length || 0} items) cached on your device.`
                    : `Instruções (${recipe.instructions?.length || 0} passos) e ingredientes (${recipe.ingredients?.length || 0} itens) armazenados em cache no seu dispositivo.`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsOfflineModeActive(!isOfflineModeActive);
                  playSfx('tap');
                  vibrate(15);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border shadow-sm ${
                  isOfflineModeActive
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-extrabold shadow-emerald-500/20'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                }`}
                title={isEn ? "Toggle dedicated offline mode for this dish" : "Alternar modo offline dedicado no prato"}
              >
                {isOfflineModeActive ? (isEn ? 'Offline Mode Active' : 'Modo Offline Ativo') : (isEn ? 'Simulate Offline' : 'Simular Offline')}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsOfflineModalOpen(true);
                  playSfx('crystal');
                  vibrate(15);
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
              >
                <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isEn ? 'Offline Hub' : 'Central Offline'}</span>
              </button>
            </div>
          </div>

          {/* Guarantee Badges */}
          <div className="pt-2.5 border-t border-emerald-500/15 flex flex-wrap items-center gap-4 text-[11px] text-emerald-300/90 font-medium">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              {isEn ? 'Ingredients Cached Locally' : 'Ingredientes em Cache Nativo'}
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              {isEn ? 'Step-by-Step Preserved Offline' : 'Passo a Passo Preservado Sem Rede'}
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              {isEn ? 'Step Timers Working' : 'Cronômetro de Etapas Funcionando'}
            </span>
          </div>
        </div>

        {parsePrepTime(recipe.prepTime) < 15 && (
          <div className="flex justify-center mb-3">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-500/10 dark:bg-amber-950/40 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-extrabold shadow-xs animate-pulse">
              <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              <span>{isEn ? '⚡ Quick Prep (< 15 min)' : '⚡ Preparo Rápido (< 15 min)'}</span>
            </div>
          </div>
        )}
        <h3 className="font-serif text-3xl md:text-4xl leading-tight mb-4 text-slate-800 dark:text-slate-100 text-center">
          {recipe.name}
        </h3>
        <p className="font-sans text-slate-500 dark:text-slate-400 text-lg max-w-2xl text-center mx-auto">
          {recipe.description}
        </p>

        {/* Tag Selector UI */}
        <div className="mt-6 space-y-3">
          <div className="flex flex-wrap gap-2">
            {tags.map(tag => (
              <span key={tag} className="px-3 py-1 bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 rounded-full text-xs font-bold flex items-center gap-1">
                {tag}
                <button onClick={() => handleRemoveTag(tag)} className="hover:text-emerald-900 dark:hover:text-emerald-100">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <input
            type="text"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={handleAddTag}
            placeholder={isEn ? "Add tag and press Enter..." : "Adicionar tag e pressionar Enter..."}
            className="w-full sm:w-64 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
          />
        </div>
        
        <div className="flex flex-wrap gap-4 mt-8">
          <div className="flex items-center gap-2 bg-white/60 dark:bg-slate-800/60 px-4 py-2 rounded-full border border-white/60 dark:border-slate-600/50 shadow-sm text-sm font-medium text-slate-600 dark:text-slate-300">
            <Clock className="w-4 h-4 text-emerald-500" />
            {recipe.prepTime}
          </div>
          <div className="flex items-center gap-2 bg-white/60 dark:bg-slate-800/60 px-4 py-2 rounded-full border border-white/60 dark:border-slate-600/50 shadow-sm text-sm font-medium text-slate-600 dark:text-slate-300">
            <Flame className="w-4 h-4 text-orange-500" />
            {recipe.nutrition.calories} kcal
          </div>
          <div className="flex items-center gap-2 bg-white/60 dark:bg-slate-800/60 px-4 py-2 rounded-full border border-white/60 dark:border-slate-600/50 shadow-sm text-sm font-medium text-slate-600 dark:text-slate-300 lg:ml-auto">
            <Info className="w-4 h-4 text-sky-500" />
            P: {recipe.nutrition.protein}g • C: {recipe.nutrition.carbs}g • {isEn ? 'F' : 'G'}: {recipe.nutrition.fat}g
          </div>
        </div>

        {/* Actions Row */}
        <div className="flex flex-wrap items-center gap-3 mt-6">
          {scheduledReminder ? (
            <div className="w-full p-4 bg-emerald-500/5 dark:bg-emerald-400/5 border border-emerald-500/25 rounded-2xl flex flex-wrap gap-4 items-center justify-between shadow-sm">
              <div className="flex items-center gap-3">
                <span className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Bell className="w-5 h-5 animate-bounce" />
                </span>
                <div>
                  <h5 className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">{isEn ? 'Prep Scheduled!' : 'Preparo Agendado!'}</h5>
                  <p className="text-xs text-slate-600 dark:text-slate-300 font-medium mt-0.5">
                    {isEn ? (
                      <>Reminder set to start at <span className="font-bold text-slate-900 dark:text-white font-mono bg-emerald-500/10 px-1.5 py-0.5 rounded">{scheduledReminder.startTime}</span> (Meal ready at {scheduledReminder.targetTime})</>
                    ) : (
                      <>Lembrete definido para iniciar às <span className="font-bold text-slate-900 dark:text-white font-mono bg-emerald-500/10 px-1.5 py-0.5 rounded">{scheduledReminder.startTime}</span> (Refeição pronta às {scheduledReminder.targetTime})</>
                    )}
                  </p>
                </div>
              </div>
              <button
                onClick={handleCancelReminder}
                className="flex items-center gap-1.5 text-[11px] font-bold text-rose-600 hover:text-rose-700 dark:text-rose-450 dark:hover:text-rose-400 bg-rose-500/5 hover:bg-rose-500/10 px-3 py-1.5 rounded-xl border border-rose-500/20 hover:border-rose-500/30 transition-all active:scale-95 cursor-pointer"
                title={isEn ? "Cancel scheduled reminder" : "Cancelar lembrete agendado"}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isEn ? 'Cancel Reminder' : 'Cancelar Lembrete'}
              </button>
            </div>
          ) : isSchedulingOpen ? (
            <div className="w-full p-4 bg-emerald-50/40 dark:bg-emerald-950/10 border border-emerald-500/20 rounded-2xl space-y-4 shadow-sm animate-fadeIn">
              <div className="flex items-center justify-between border-b border-emerald-500/10 pb-2.5">
                <span className="flex items-center gap-2 text-xs uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-bold">
                  <Calendar className="w-4 h-4 text-emerald-500" />
                  {isEn ? 'Schedule Prep Reminder' : 'Configurar Lembrete de Preparo'}
                </span>
                <button
                  onClick={() => setIsSchedulingOpen(false)}
                  className="text-xs font-bold text-slate-400 hover:text-slate-500 dark:hover:text-slate-300 border-none bg-transparent cursor-pointer"
                >
                  {isEn ? 'Back' : 'Voltar'}
                </button>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                    {isEn ? 'What time would you like the meal to be ready?' : 'Que horas deseja que a refeição esteja pronta?'}
                  </label>
                  <input
                    type="time"
                    value={targetEatTime}
                    onChange={(e) => setTargetEatTime(e.target.value)}
                    className="w-full px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                
                <div className="flex flex-col justify-center bg-white/40 dark:bg-slate-900/40 p-3 rounded-xl border border-slate-100 dark:border-slate-800/60">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                    {isEn ? 'Average duration:' : 'Duração média:'} <span className="font-bold text-slate-700 dark:text-slate-200">{recipe.prepTime}</span>
                  </div>
                  <div className="text-xs text-emerald-600 dark:text-emerald-400 font-bold mt-1 leading-relaxed">
                    {isEn ? 'Ideal time to start cooking:' : 'Horário ideal para começar a cozinhar:'} <span className="text-sm bg-emerald-500/10 px-1.5 py-0.5 rounded ml-1 font-mono">{calculateStartTime(targetEatTime, parsePrepTime(recipe.prepTime))}</span>
                  </div>
                </div>
              </div>
              
              <div className="flex justify-end gap-2 border-t border-emerald-500/10 pt-3">
                <button
                  onClick={() => setIsSchedulingOpen(false)}
                  className="px-3.5 py-2 text-xs font-bold text-slate-500 hover:text-slate-600 dark:text-slate-400 dark:hover:text-slate-300 border-none bg-transparent cursor-pointer"
                >
                  {isEn ? 'Close' : 'Fechar'}
                </button>
                <button
                  onClick={handleSchedulePrep}
                  className="bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-md shadow-emerald-500/10 active:scale-95 transition-all border-none cursor-pointer"
                >
                  {isEn ? 'Confirm Schedule' : 'Confirmar Agendamento'}
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setIsSchedulingOpen(true)}
              className="flex items-center gap-2 bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/20 hover:border-emerald-500/35 text-emerald-600 dark:text-emerald-400 text-xs font-bold px-4 py-2 rounded-xl transition-all duration-300 active:scale-95 cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-emerald-500" />
              {isEn ? 'Schedule Prep' : 'Agendar Preparo'}
            </button>
          )}

          {!isSchedulingOpen && (
            <button
              data-malu-voice-id="Aoede"
              onClick={() => handleToggleHandsFree()}
              className={`flex items-center gap-2 text-xs font-bold px-4 py-2 rounded-xl transition-all duration-300 active:scale-95 cursor-pointer border shadow-sm ${
                isHandsFreeActive
                  ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white border-amber-400 font-extrabold shadow-amber-500/25 ring-2 ring-amber-400/50'
                  : 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 hover:border-amber-500/40 text-amber-700 dark:text-amber-400'
              }`}
              title={isEn ? "Enable Hands-Free Mode: browser speech synthesis reads the recipe steps aloud while you cook" : "Ativar Modo Hands-Free: a síntese de fala do navegador lê o passo a passo da receita em voz alta enquanto você cozinha"}
              id={`btn-hands-free-mode-${recipe.id}`}
            >
              <Headphones className={`w-4 h-4 ${isHandsFreeActive ? 'animate-bounce text-white' : 'text-amber-500'}`} />
              <span>{isHandsFreeActive ? (isEn ? 'Hands-Free Active 🔊' : 'Hands-Free Ativo 🔊') : (isEn ? 'Hands-Free Mode' : 'Modo Hands-Free')}</span>
              {isHandsFreeActive && (
                <span className="w-2 h-2 rounded-full bg-white animate-ping ml-0.5" />
              )}
            </button>
          )}

          {!isSchedulingOpen && (
            <button
              onClick={() => handleToggleReadingMode(true)}
              className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-xl transition-all duration-300 active:scale-95 shadow-md shadow-emerald-600/20 cursor-pointer"
              title={isEn ? "Enable accessible Reading Mode (high contrast & larger fonts)" : "Ativar Modo de Leitura acessível (alto contraste e fontes ampliadas)"}
              id={`btn-open-reading-mode-${recipe.id}`}
            >
              <BookOpen className="w-4 h-4" />
              <span>{isEn ? 'Reading Mode' : 'Modo de Leitura'}</span>
            </button>
          )}

          {!isSchedulingOpen && (
            <button
              onClick={() => setShowContextualAssistant(true)}
              className="flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold px-4 py-2 rounded-xl transition-all duration-300 active:scale-95 shadow-md shadow-emerald-600/20 cursor-pointer border border-emerald-400/30"
              title={isEn ? "Cooking technique tips & pantry ingredient swaps powered by Gemini AI" : "Explicações de técnicas culinárias e substituições por itens da sua despensa com IA Gemini"}
              id={`btn-contextual-assistant-${recipe.id}`}
            >
              <ChefHat className="w-4 h-4 text-emerald-200" />
              <span>{isEn ? 'Contextual Cooking Assistant' : 'Assistente Culinário Contextual'}</span>
              <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
            </button>
          )}

          {!isSchedulingOpen && (
            <PrintRecipe
              recipe={recipe}
              servingsMultiplier={multiplier}
              id={`btn-print-recipe-${recipe.id}`}
            />
          )}

          {!isSchedulingOpen && (
            <ExportRecipePdfButton
              recipe={recipe}
              servingsMultiplier={multiplier}
              id={`btn-export-pdf-recipe-${recipe.id}`}
              testId="recipe-export-pdf-btn"
            />
          )}

          {!isSchedulingOpen && (
            <button
              onClick={handleToggleOffline}
              className={`flex items-center gap-2 text-xs font-bold px-4 py-2 rounded-xl transition-all duration-300 active:scale-95 cursor-pointer border ${
                isSavedOffline
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 shadow-sm'
                  : 'bg-slate-500/10 hover:bg-slate-500/15 border-slate-400/20 hover:border-slate-400/35 text-slate-700 dark:text-slate-300'
              }`}
              title={
                isSavedOffline
                  ? (isEn ? "Recipe saved on device for offline access (click to manage)" : "Receita salva no dispositivo para acesso offline (clique para gerenciar)")
                  : (isEn ? "Save this recipe to access steps without internet" : "Salvar esta receita para acessar o passo a passo sem internet")
              }
              id={`btn-save-offline-${recipe.id}`}
            >
              {isSavedOffline ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span>{isEn ? 'Saved Offline' : 'Salvo para Offline'}</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  <span>{isEn ? 'Save Offline' : 'Salvar para Offline'}</span>
                </>
              )}
            </button>
          )}

          {!isSchedulingOpen && (
            <button
              onClick={() => setIsShareMealLinkOpen(true)}
              className="flex items-center gap-2 bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/20 hover:border-emerald-500/35 text-emerald-600 dark:text-emerald-400 text-xs font-bold px-4 py-2 rounded-xl transition-all duration-300 active:scale-95 cursor-pointer shadow-sm hover:shadow"
              title={isEn ? "Generate unique link to import this meal into NutriAI" : "Gerar link exclusivo com dados em base64 para importar esta refeição no NutriAI"}
            >
              <Link2 className="w-4 h-4 text-emerald-500" />
              <span>{isEn ? 'Share Meal' : 'Compartilhar Refeição'}</span>
            </button>
          )}

          {!isSchedulingOpen && (
            <button
              id={`btn-copy-formatted-recipe-${recipe.id}`}
              onClick={handleCopyToClipboard}
              className={`flex items-center gap-2 text-xs font-bold px-4 py-2 rounded-xl transition-all duration-300 active:scale-95 cursor-pointer border shadow-sm ${
                isCopied
                  ? 'bg-emerald-600 text-white border-emerald-500 font-extrabold shadow-emerald-600/30'
                  : 'bg-teal-500/10 hover:bg-teal-500/15 border-teal-500/20 hover:border-teal-500/35 text-teal-600 dark:text-teal-400'
              }`}
              title={isEn ? "Copy formatted recipe text to paste into other apps (WhatsApp, Notes, etc.)" : "Copiar texto formatado da receita para colar em outros aplicativos (WhatsApp, Bloco de Notas, etc.)"}
            >
              {isCopied ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-white animate-bounce" />
                  <span>{isEn ? 'Copied!' : 'Copiado!'}</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-teal-500" />
                  <span>{isEn ? 'Copy Text' : 'Copiar Texto'}</span>
                </>
              )}
            </button>
          )}

          {!isSchedulingOpen && (
            <button
              onClick={() => setIsShareModalOpen(true)}
              className="flex items-center gap-2 bg-indigo-500/10 hover:bg-indigo-500/15 border border-indigo-500/20 hover:border-indigo-500/35 text-indigo-600 dark:text-indigo-400 text-xs font-bold px-4 py-2 rounded-xl transition-all duration-300 active:scale-95 cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-indigo-500" />
              {isEn ? 'Share Recipe' : 'Compartilhar Receita'}
            </button>
          )}

          {SHOW_EXTRAS && !isSchedulingOpen && (
            <button
              onClick={() => setShowCollectionsModal(true)}
              className="flex items-center gap-2 bg-purple-500/10 hover:bg-purple-500/15 border border-purple-500/20 hover:border-purple-500/35 text-purple-600 dark:text-purple-400 text-xs font-bold px-4 py-2 rounded-xl transition-all duration-300 active:scale-95 cursor-pointer"
            >
              <Bookmark className="w-4 h-4 text-purple-500" />
              {isEn ? 'Save to Collection' : 'Salvar em Coleção'}
            </button>
          )}

          {!isSchedulingOpen && (
            <button
              onClick={handleOpenGCalModal}
              className="flex items-center gap-2 bg-sky-500/10 hover:bg-sky-500/15 border border-sky-500/20 hover:border-sky-500/35 text-sky-600 dark:text-sky-400 text-xs font-bold px-4 py-2 rounded-xl transition-all duration-300 active:scale-95 cursor-pointer"
              title={isEn ? "Set Google Calendar notification for this meal" : "Configurar notificação no Google Calendar para esta refeição"}
            >
              <Calendar className="w-4 h-4 text-sky-500" />
              <span>{isEn ? 'Google Calendar Alert 📅' : 'Notificação Google Calendar 📅'}</span>
            </button>
          )}

          {SHOW_EXTRAS && showCollectionsModal && (
            <RecipeCollectionsModal
              collections={collections}
              recipe={recipe}
              onToggleRecipe={handleToggleRecipeInCollection}
              onClose={() => setShowCollectionsModal(false)}
            />
          )}
        </div>
      </div>

      <div className="p-8 md:p-12 grid grid-cols-1 md:grid-cols-3 gap-12 bg-white/20 dark:bg-slate-900/20">
        <div className="md:col-span-1 space-y-6">
          <h4 className="font-sans text-xs font-bold tracking-widest uppercase text-slate-400 dark:text-slate-500 border-b border-white/40 dark:border-slate-700/50 pb-4">
            {isEn ? 'Ingredients' : 'Ingredientes'}
          </h4>
          <ul className="space-y-4">
            {recipe.ingredients.map((ing, idx) => (
              <li key={idx} className="flex gap-3 text-slate-600 dark:text-slate-300 font-medium">
                <span className="text-emerald-500">▹</span>
                <span className="leading-relaxed">{ing}</span>
              </li>
            ))}
          </ul>
        </div>
        
        <div className="md:col-span-2 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/40 dark:border-slate-700/50 pb-4">
            <h4 className="font-sans text-xs font-bold tracking-widest uppercase text-slate-400 dark:text-slate-500">
              {isEn ? 'Instructions' : 'Modo de Preparo'}
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              <button
                id="toggle-hands-free-recipe-btn"
                data-malu-voice-id="Aoede"
                onClick={() => handleToggleHandsFree()}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold tracking-wide transition-all duration-300 border shadow-sm cursor-pointer ${
                  isHandsFreeActive
                    ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white border-amber-400 shadow-md shadow-amber-500/30'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20'
                }`}
                title={isEn ? "Hands-Free Mode: browser speech synthesis reads the steps aloud while you cook" : "Modo Hands-Free: a síntese de fala do navegador lê o passo a passo em voz alta enquanto você cozinha"}
              >
                <Headphones className={`w-4 h-4 ${isHandsFreeActive ? 'animate-bounce text-white' : 'text-amber-500'}`} />
                <span>{isHandsFreeActive ? (isEn ? 'Hands-Free On 🎙️' : 'Hands-Free Ligado 🎙️') : (isEn ? 'Hands-Free Mode' : 'Modo Hands-Free')}</span>
              </button>

              <button
                id="toggle-kitchen-mode-maximized-btn"
                data-malu-voice-id="Aoede"
                onClick={() => {
                  stopSpeech();
                  setIsKitchenModalOpen(true);
                  playSfx('pop');
                  vibrate(20);
                }}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-black tracking-wide transition-all duration-300 border bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-600 hover:to-orange-600 text-white shadow-lg shadow-amber-500/25 active:scale-95 cursor-pointer"
              >
                <ChefHat className="w-4 h-4 text-white animate-bounce" />
                <span>{t('kitchen_mode', 'Modo Cozinha')} 🍳</span>
              </button>

              <button
                id="toggle-voice-guided-mode-btn"
                data-malu-voice-id="Aoede"
                aria-label="Voice Guided Mode"
                onClick={() => {
                  stopSpeech();
                  setIsVoiceModeActive(!isVoiceModeActive);
                }}
                className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold tracking-wide transition-all duration-300 border ${
                  isVoiceModeActive
                    ? 'bg-amber-500 border-amber-500 text-white hover:bg-amber-600 shadow-md shadow-amber-500/20'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20'
                }`}
              >
                {isVoiceModeActive ? <Mic className="w-3.5 h-3.5 text-white animate-pulse" /> : <ChefHat className="w-3.5 h-3.5" />}
                <span>
                  {isVoiceModeActive 
                    ? ((language || 'pt-BR').toLowerCase().startsWith('pt') ? 'Comandos de Voz' : 'Voice Commands')
                    : ((language || 'pt-BR').toLowerCase().startsWith('pt') ? 'Comandos de Voz' : 'Voice Commands')}
                </span>
              </button>

              <button
                data-malu-voice-id="Aoede"
                onClick={handleToggleSpeak}
                className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold tracking-wide transition-all duration-300 border ${
                  isPlaying
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-450 hover:bg-rose-500/20'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
                }`}
              >
                {isPlaying ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    {isEn ? 'Stop Audio' : 'Parar Áudio'}
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    {isEn ? 'Listen Step by Step' : 'Ouvir Passo a Passo'}
                  </>
                )}
              </button>

              <button
                id="toggle-chef-advisor-recipe-btn"
                onClick={() => setShowAiAdvisor(!showAiAdvisor)}
                className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold tracking-wide transition-all duration-300 border ${
                  showAiAdvisor
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-md shadow-emerald-600/20'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                <span>{showAiAdvisor ? (isEn ? 'Close Chef Q&A' : 'Fechar Dúvidas Chef') : (isEn ? 'Ask Chef Malu' : 'Dúvidas com Chef Malu')}</span>
              </button>
            </div>
          </div>

          {showAiAdvisor && (
            <div className="mb-6 animate-in fade-in duration-300">
              <AiCookingAdvisor
                profile={null}
                recipeContext={{
                  recipeTitle: recipe.title,
                  ingredients: recipe.ingredients,
                  currentStep: (activeStep !== null && recipe.instructions?.[activeStep]) ? recipe.instructions[activeStep] : undefined
                }}
                onClose={() => setShowAiAdvisor(false)}
              />
            </div>
          )}

          {/* Dedicated Hands-Free Cooking Mode Active Panel */}
          <AnimatePresence>
            {isHandsFreeActive && (
              <motion.div
                initial={{ opacity: 0, height: 0, scale: 0.98 }}
                animate={{ opacity: 1, height: 'auto', scale: 1 }}
                exit={{ opacity: 0, height: 0, scale: 0.98 }}
                transition={{ duration: 0.3 }}
                className="overflow-hidden mb-6"
                id={`hands-free-active-panel-${recipe.id}`}
              >
                <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-amber-950/40 to-slate-950 border-2 border-amber-500/50 p-6 sm:p-8 text-white shadow-2xl relative overflow-hidden ring-1 ring-amber-500/30">
                  {/* Subtle Ambient Background Lighting */}
                  <div className="absolute -top-16 -right-16 w-56 h-56 bg-amber-500/15 rounded-full blur-3xl pointer-events-none" />
                  <div className="absolute -bottom-16 -left-16 w-56 h-56 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

                  {/* Header Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10 relative z-10">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shrink-0 shadow-lg shadow-amber-500/30">
                        <Headphones className="w-6 h-6 animate-pulse" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black uppercase tracking-wider text-amber-400 bg-amber-500/20 px-2.5 py-0.5 rounded-full border border-amber-500/30">
                            {isEn ? 'Hands-Free Mode' : 'Modo Hands-Free'}
                          </span>
                          <span className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-400 bg-emerald-500/15 px-2.5 py-0.5 rounded-full border border-emerald-500/25">
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                            {isEn ? 'Speech Synthesis (Web Speech API)' : 'Síntese de Fala (Web Speech API)'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-0.5 font-medium">
                          {isEn ? 'Listening for voice commands and reading steps aloud so you can cook hands-free.' : 'Ouvindo comandos de voz e lendo o passo a passo em voz alta para você cozinhar livremente.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        data-malu-voice-id="Aoede"
                        onClick={() => {
                          setIsCommandsPanelOpen((prev) => !prev);
                          playSfx('tap');
                        }}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 ${
                          isCommandsPanelOpen
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-black shadow-md shadow-emerald-500/20'
                            : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/30 text-emerald-300'
                        }`}
                        title={isEn ? "View list of recognized voice commands" : "Ver lista de comandos de voz reconhecidos"}
                      >
                        <BookOpen className="w-4 h-4 text-emerald-400" />
                        <span>{isEn ? 'Voice Commands' : 'Comandos de Voz'}</span>
                      </button>

                      <button
                        data-malu-voice-id="Aoede"
                        onClick={() => handleToggleHandsFree()}
                        className="px-3.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95"
                        title={isEn ? "Exit Hands-Free Mode" : "Encerrar Modo Hands-Free"}
                      >
                        <X className="w-4 h-4" />
                        <span>{isEn ? 'Exit Hands-Free' : 'Sair do Hands-Free'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Real-time Hands-Free Active Listening Status Bar */}
                  <HandsFreeListeningStatusBar
                    isListening={isListening || isHandsFreeActive}
                    isSpeaking={handsFreeSpeaking}
                    isPaused={!handsFreeSpeaking && handsFreePauseReason !== null}
                    pauseReason={handsFreePauseReason}
                    currentAudioLevel={currentAudioLevel}
                    voiceSensitivity={voiceSensitivity}
                    onOpenSettings={() => {
                      setIsVoiceSettingsOpen((prev) => !prev);
                      playSfx('tap');
                    }}
                    isSettingsOpen={isVoiceSettingsOpen}
                    onOpenCommandsGuide={() => {
                      setIsCommandsPanelOpen((prev) => !prev);
                      playSfx('tap');
                    }}
                    isCommandsGuideOpen={isCommandsPanelOpen}
                    className="mt-4 relative z-10"
                  />

                  {/* Expandable Voice Detection Sensitivity & Kitchen Noise Gate Settings */}
                  <AnimatePresence>
                    {isVoiceSettingsOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0, y: -8 }}
                        animate={{ opacity: 1, height: 'auto', y: 0 }}
                        exit={{ opacity: 0, height: 0, y: -8 }}
                        transition={{ duration: 0.25 }}
                        className="overflow-hidden mt-3 relative z-20"
                      >
                        <HandsFreeVoiceSensitivitySettings
                          voiceSensitivity={voiceSensitivity}
                          onSensitivityChange={(val) => {
                            setVoiceSensitivity(val);
                            voiceSensitivityRef.current = val;
                          }}
                          currentAudioLevel={currentAudioLevel}
                          onSimulateCommand={(cmd) => {
                            setVoiceTranscript(`${isEn ? 'Simulated' : 'Simulado'}: "${cmd}"`);
                            handleVoiceCommand(cmd);
                          }}
                          onClose={() => setIsVoiceSettingsOpen(false)}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Expandable Voice Commands Recognized Guide Panel */}
                  <AnimatePresence>
                    {isCommandsPanelOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0, y: -8 }}
                        animate={{ opacity: 1, height: 'auto', y: 0 }}
                        exit={{ opacity: 0, height: 0, y: -8 }}
                        transition={{ duration: 0.25 }}
                        className="overflow-hidden mt-3 relative z-20"
                      >
                        <HandsFreeVoiceCommandsPanel
                          isOpen={isCommandsPanelOpen}
                          onClose={() => setIsCommandsPanelOpen(false)}
                          onSimulateCommand={(cmd) => {
                            setVoiceTranscript(`${isEn ? 'Simulated' : 'Simulado'}: "${cmd}"`);
                            handleVoiceCommand(cmd);
                          }}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Step Card with Giant High-Legibility Text */}
                  <div className="py-6 space-y-4 relative z-10">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold uppercase tracking-widest text-amber-400 flex items-center gap-1.5 bg-black/40 px-3 py-1 rounded-full border border-white/10">
                          <ChefHat className="w-4 h-4 text-amber-400" />
                          {isEn ? `Step ${handsFreeStepIndex + 1} of ${recipe.instructions.length}` : `Passo ${handsFreeStepIndex + 1} de ${recipe.instructions.length}`}
                        </span>
                        <span className="text-xs text-slate-400 font-mono">
                          ({Math.round(((handsFreeStepIndex + 1) / recipe.instructions.length) * 100)}% {isEn ? 'completed' : 'concluído'})
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {handsFreeSpeaking && (
                          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold shadow-sm">
                            <Volume2 className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                            <span>{isEn ? 'Reading now...' : 'Lendo agora...'}</span>
                            <span className="flex items-center gap-0.5 ml-1">
                              <span className="w-1 h-3 bg-emerald-400 rounded-full animate-bounce [animation-delay:0ms]" />
                              <span className="w-1 h-4 bg-emerald-400 rounded-full animate-bounce [animation-delay:150ms]" />
                              <span className="w-1 h-2 bg-emerald-400 rounded-full animate-bounce [animation-delay:300ms]" />
                            </span>
                          </div>
                        )}
                        {autoAdvanceCountdown !== null && (
                          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold animate-pulse">
                            <Clock className="w-3.5 h-3.5 animate-spin" />
                            <span>{isEn ? `Next step in ${autoAdvanceCountdown}s...` : `Próximo passo em ${autoAdvanceCountdown}s...`}</span>
                            <button
                              data-malu-voice-id="Aoede"
                              onClick={handleHandsFreeNext}
                              className="underline text-white font-bold ml-1 hover:text-amber-200 cursor-pointer"
                            >
                              {isEn ? 'Advance now' : 'Avançar já'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Visual Wave Animation Indicator (Speaking / Listening Real-Time Feedback) */}
                    <HandsFreeWaveIndicator
                      isSpeaking={handsFreeSpeaking}
                      isListening={isListening}
                      isVoiceModeActive={isVoiceModeActive}
                      isPaused={!handsFreeSpeaking && handsFreePauseReason !== null}
                      pauseReason={handsFreePauseReason}
                      currentStepIndex={handsFreeStepIndex}
                      totalSteps={recipe.instructions.length}
                      recognizedCommand={recognizedCommand}
                      voiceTranscript={voiceTranscript}
                      voiceSensitivity={voiceSensitivity}
                      currentAudioLevel={currentAudioLevel}
                      onOpenVoiceSettings={() => {
                        setIsVoiceSettingsOpen((prev) => !prev);
                        playSfx('tap');
                      }}
                      onSimulateCommand={(cmd) => {
                        setVoiceTranscript(`${isEn ? 'Simulated' : 'Simulado'}: "${cmd}"`);
                        handleVoiceCommand(cmd);
                      }}
                      onSimulateGesture={() => {
                        setVoiceTranscript(isEn ? 'Simulated gesture: Hand Wave ✋' : 'Gesto simulado: Aceno de Mão ✋');
                        handleGestureDetected('wave');
                      }}
                      className="my-1"
                    />

                    {/* Sensor de Gesto por Câmera (Wave / Palm Gesture Instant Pause) */}
                    <HandsFreeGestureDetector
                      isActive={isHandsFreeActive}
                      isEnabled={isGestureSensorEnabled}
                      isSpeaking={handsFreeSpeaking}
                      onToggleEnabled={(enabled) => {
                        setIsGestureSensorEnabled(enabled);
                        playSfx('tap');
                      }}
                      onGestureDetected={handleGestureDetected}
                      lastGestureTrigger={lastGestureTrigger}
                      className="my-1"
                    />

                    {/* Step Content */}
                    <div className="p-6 sm:p-8 rounded-2xl bg-black/50 border border-white/10 relative shadow-inner">
                      <p className="text-xl sm:text-2xl md:text-3xl font-medium leading-relaxed text-slate-100 tracking-tight">
                        {recipe.instructions[handsFreeStepIndex]}
                      </p>

                      {/* Progress bar */}
                      <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden mt-6 border border-white/10">
                        <div
                          className="h-full bg-gradient-to-r from-amber-400 via-orange-400 to-emerald-400 transition-all duration-300 shadow-[0_0_10px_rgba(245,158,11,0.5)]"
                          style={{ width: `${Math.round(((handsFreeStepIndex + 1) / recipe.instructions.length) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Primary Hands-Free Action Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/10 relative z-10">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <button
                        data-malu-voice-id="Aoede"
                        onClick={handleHandsFreePrev}
                        disabled={handsFreeStepIndex === 0}
                        className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed border border-white/10 text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer transition-all active:scale-95"
                        title={isEn ? "Go to previous step" : "Ir para o passo anterior"}
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>{isEn ? 'Previous Step' : 'Passo Anterior'}</span>
                      </button>

                      <button
                        data-malu-voice-id="Aoede"
                        onClick={handlePauseResumeHandsFree}
                        className={`px-5 py-3 rounded-2xl text-xs sm:text-sm font-black flex items-center gap-2.5 cursor-pointer transition-all active:scale-95 border shadow-lg ${
                          handsFreeSpeaking
                            ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/40 text-amber-300 shadow-amber-500/10'
                            : 'bg-emerald-500 hover:bg-emerald-600 text-slate-950 border-emerald-400 shadow-emerald-500/20'
                        }`}
                        title={handsFreeSpeaking ? (isEn ? "Pause voice reading" : "Pausar leitura em voz alta") : (isEn ? "Read step aloud" : "Ler passo em voz alta")}
                      >
                        {handsFreeSpeaking ? (
                          <>
                            <Pause className="w-4 h-4 fill-current" />
                            <span>{isEn ? 'Pause Reading' : 'Pausar Leitura'}</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4 fill-current" />
                            <span>{isEn ? 'Listen Step' : 'Ouvir Passo'}</span>
                          </>
                        )}
                      </button>

                      <button
                        data-malu-voice-id="Aoede"
                        onClick={handleHandsFreeRepeat}
                        className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs sm:text-sm font-bold text-slate-200 flex items-center gap-2 cursor-pointer transition-all active:scale-95"
                        title={isEn ? "Repeat current step" : "Repetir o passo atual"}
                      >
                        <RotateCcw className="w-4 h-4 text-amber-400" />
                        <span>{isEn ? 'Repeat' : 'Repetir'}</span>
                      </button>

                      <button
                        data-malu-voice-id="Aoede"
                        onClick={handleReadIngredients}
                        className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs sm:text-sm font-bold text-slate-200 flex items-center gap-2 cursor-pointer transition-all active:scale-95"
                        title={isEn ? "Malu reads the complete ingredients list aloud" : "Malu lê em voz alta a lista completa de ingredientes"}
                      >
                        <Utensils className="w-4 h-4 text-emerald-400" />
                        <span>{isEn ? 'Ingredients' : 'Ingredientes'}</span>
                      </button>

                      <button
                        data-malu-voice-id="Aoede"
                        onClick={handleHandsFreeNext}
                        disabled={handsFreeStepIndex === recipe.instructions.length - 1}
                        className="px-5 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 disabled:opacity-30 disabled:cursor-not-allowed text-white font-black text-xs sm:text-sm flex items-center gap-2 cursor-pointer transition-all active:scale-95 shadow-lg shadow-amber-500/20 border border-amber-400/30"
                        title={isEn ? "Go to next step" : "Ir para o próximo passo"}
                      >
                        <span>{isEn ? 'Next Step' : 'Próximo Passo'}</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Speed & Auto-Advance & Voice Sensitivity Settings & Commands Guide */}
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <div className="flex items-center gap-1 bg-black/40 p-1.5 rounded-2xl border border-white/10 text-xs">
                        <span className="text-[10px] uppercase font-mono font-bold text-slate-400 px-2">{isEn ? 'Speed:' : 'Velocidade:'}</span>
                        {[0.8, 1.0, 1.2].map((r) => (
                          <button
                            key={r}
                            data-malu-voice-id="Aoede"
                            onClick={() => handleChangeSpeechRate(r)}
                            className={`px-2.5 py-1 rounded-xl font-mono text-xs font-bold cursor-pointer transition-all ${
                              handsFreeRate === r ? 'bg-amber-500 text-slate-950 font-black shadow-sm' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {r}x
                          </button>
                        ))}
                      </div>

                      <button
                        data-malu-voice-id="Aoede"
                        onClick={() => {
                          const next = !handsFreeAutoAdvance;
                          setHandsFreeAutoAdvance(next);
                          handsFreeAutoAdvanceRef.current = next;
                          playSfx('tap');
                        }}
                        className={`px-3.5 py-2 rounded-2xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                          handsFreeAutoAdvance
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 shadow-sm'
                            : 'bg-slate-800 border-white/10 text-slate-400'
                        }`}
                        title={isEn ? "Automatically advances after reading each step" : "Avança automaticamente após a leitura de cada passo"}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full ${handsFreeAutoAdvance ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
                        <span>{isEn ? 'Auto-Advance' : 'Auto-Avanço'}</span>
                      </button>

                      {/* Voice Sensitivity Slider / Settings Button */}
                      <button
                        data-malu-voice-id="Aoede"
                        onClick={() => {
                          setIsVoiceSettingsOpen((prev) => !prev);
                          playSfx('tap');
                        }}
                        className={`px-3.5 py-2 rounded-2xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                          isVoiceSettingsOpen
                            ? 'bg-amber-500 text-slate-950 border-amber-300 font-black shadow-md shadow-amber-500/20'
                            : 'bg-slate-800 hover:bg-slate-700/80 border-white/10 text-slate-200'
                        }`}
                        title={isEn ? "Adjust voice sensitivity and kitchen noise control" : "Ajustar sensibilidade de voz e controle de ruído de cozinha"}
                      >
                        <Sliders className="w-3.5 h-3.5 text-amber-400" />
                        <span>{isEn ? `Sensitivity (${voiceSensitivity}%)` : `Sensibilidade (${voiceSensitivity}%)`}</span>
                      </button>

                      {/* Voice Commands Guide Button */}
                      <button
                        data-malu-voice-id="Aoede"
                        onClick={() => {
                          setIsCommandsPanelOpen((prev) => !prev);
                          playSfx('tap');
                        }}
                        className={`px-3.5 py-2 rounded-2xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                          isCommandsPanelOpen
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-black shadow-md shadow-emerald-500/20'
                            : 'bg-slate-800 hover:bg-slate-700/80 border-white/10 text-emerald-300'
                        }`}
                        title={isEn ? "View panel with all recognized voice commands" : "Ver painel com todos os comandos de voz reconhecidos"}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Commands 📖' : 'Comandos 📖'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Hands-Free Voice Tips Footer */}
                  <div className="mt-4 pt-3 border-t border-white/5 flex flex-wrap items-center justify-between text-[11px] text-slate-400">
                    <span className="flex items-center gap-1.5 text-amber-300/90 font-medium">
                      <Mic className="w-3.5 h-3.5 text-amber-400" />
                      {isEn ? (
                        <>Say <strong>"PAUSE"</strong> or wave your hand ✋ to stop immediately. Say <strong>"repeat ingredient"</strong>, <strong>"next"</strong> or <strong>"continue"</strong>.</>
                      ) : (
                        <>Diga <strong>"PAUSA"</strong> ou acene a mão ✋ para parar imediatamente. Diga <strong>"repetir ingrediente"</strong>, <strong>"próximo"</strong> ou <strong>"continuar"</strong>.</>
                      )}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {isEn ? 'Browser speech synthesis' : 'Síntese de voz do navegador'}
                    </span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {isVoiceModeActive && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.3 }}
                className="overflow-hidden"
              >
                <div className="bg-gradient-to-br from-indigo-500/5 to-purple-500/5 dark:from-slate-900/40 dark:to-indigo-950/20 border border-indigo-500/15 rounded-2xl p-5 space-y-4 shadow-sm relative">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <div className="relative flex items-center justify-center w-3 h-3">
                        <span className={`absolute inline-flex h-2.5 w-2.5 rounded-full bg-indigo-500 ${isListening ? 'animate-ping' : 'opacity-40'}`} />
                        <span className={`relative inline-flex rounded-full h-2 w-2 ${isListening ? 'bg-indigo-500 font-bold' : 'bg-slate-400'}`} />
                      </div>
                      <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                        {isListening ? (isEn ? '🎙️ Listening for Commands' : '🎙️ Escutando Comandos') : (isEn ? 'Hands-Free • Standby' : 'Mãos Livres • Aguardando')}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        data-malu-voice-id="Aoede"
                        onClick={() => setVoiceHelpOpen(!voiceHelpOpen)}
                        className="p-1 hover:bg-indigo-500/10 dark:hover:bg-slate-800 rounded-lg transition-all text-slate-500 hover:text-indigo-600 dark:text-slate-400"
                        title={isEn ? "Command help" : "Ajuda de comandos"}
                      >
                        <HelpCircle className="w-4 h-4" />
                      </button>
                      <button
                        data-malu-voice-id="Aoede"
                        onClick={() => {
                          setIsVoiceModeActive(false);
                          stopSpeech();
                        }}
                        className="p-1 hover:bg-rose-500/20 rounded-lg transition-all text-slate-400 hover:text-rose-500"
                        title={isEn ? "Exit kitchen mode" : "Sair do modo cozinha"}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Visual representation of last speech heard */}
                  <div className="bg-white/70 dark:bg-slate-900/50 rounded-xl p-3.5 border border-indigo-500/10 min-h-[52px] flex items-center justify-between gap-4 shadow-sm">
                    <div className="flex-1">
                      <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 block uppercase tracking-wide mb-1">{isEn ? 'Kitchen Mode Feedback' : 'Feedback do Modo Cozinha'}</span>
                      <p className="text-sm font-sans font-medium text-slate-700 dark:text-slate-200 leading-relaxed italic">
                        "{voiceTranscript || (isEn ? 'Start speaking or say "Next" to advance...' : 'Inicie a fala ou diga "Próximo" para avançar...')}"
                      </p>
                    </div>
                    {recognizedCommand && (
                      <span className="bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 px-3 py-1.5 rounded-lg text-xs font-bold font-mono uppercase tracking-widest animate-pulse border border-indigo-500/20">
                        {recognizedCommand}
                      </span>
                    )}
                  </div>

                  {voiceError && (
                    <div className="bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 rounded-xl p-3 text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                      ⚠️ {voiceError}
                    </div>
                  )}

                  {voiceHelpOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="grid grid-cols-2 gap-2 bg-indigo-500/5 dark:bg-slate-900/80 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <div className="p-2 space-y-0.5 border border-transparent hover:bg-white/40 dark:hover:bg-slate-800/40 rounded-lg">
                        <span className="font-bold text-slate-800 dark:text-slate-200 block text-indigo-600 dark:text-indigo-400">"Next" / "Próximo"</span>
                        <span className="text-slate-500 dark:text-slate-400 text-[10px]">{isEn ? 'Advances to next step' : 'Avança ao próximo passo'}</span>
                      </div>
                      <div className="p-2 space-y-0.5 border border-transparent hover:bg-white/40 dark:hover:bg-slate-800/40 rounded-lg">
                        <span className="font-bold text-slate-800 dark:text-slate-200 block text-indigo-600 dark:text-indigo-400">"Back" / "Voltar"</span>
                        <span className="text-slate-500 dark:text-slate-400 text-[10px]">{isEn ? 'Returns to previous step' : 'Retorna ao passo anterior'}</span>
                      </div>
                      <div className="p-2 space-y-0.5 border border-transparent hover:bg-white/40 dark:hover:bg-slate-800/40 rounded-lg">
                        <span className="font-bold text-slate-800 dark:text-slate-200 block text-indigo-600 dark:text-indigo-400">"Repeat" / "Repetir"</span>
                        <span className="text-slate-500 dark:text-slate-400 text-[10px]">{isEn ? 'Listens to current step again' : 'Ouve o passo atual de novo'}</span>
                      </div>
                      <div className="p-2 space-y-0.5 border border-transparent hover:bg-white/40 dark:hover:bg-slate-800/40 rounded-lg">
                        <span className="font-bold text-slate-800 dark:text-slate-200 block text-indigo-600 dark:text-indigo-400">"Stop" / "Parar"</span>
                        <span className="text-slate-500 dark:text-slate-400 text-[10px]">{isEn ? 'Silences current audio' : 'Silencia o áudio atual'}</span>
                      </div>
                    </motion.div>
                  )}

                  <div className="space-y-2">
                    <span className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 block uppercase">{isEn ? 'Culinary Command Simulator (Hands-Free)' : 'Simulador de Comando Culinário (Mãos Livres)'}</span>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                      <button
                        data-malu-voice-id="Aoede"
                        onClick={() => {
                          setVoiceTranscript(isEn ? 'Simulated: Next' : 'Simulado: Next / Próximo');
                          handleVoiceCommand('next');
                        }}
                        className="flex items-center justify-between px-3 py-2 bg-indigo-500/5 hover:bg-indigo-500/10 border border-indigo-500/20 hover:border-indigo-500/40 text-indigo-600 dark:text-indigo-400 font-semibold text-xs rounded-xl transition-all active:scale-95 text-left animate-pulse"
                      >
                        <span>{isEn ? 'Next' : 'Próximo / Next'}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        data-malu-voice-id="Aoede"
                        onClick={() => {
                          setVoiceTranscript(isEn ? 'Simulated: Back' : 'Simulado: Back / Voltar');
                          handleVoiceCommand('back');
                        }}
                        className="flex items-center justify-between px-3 py-2 bg-indigo-500/5 hover:bg-indigo-500/10 border border-indigo-500/20 hover:border-indigo-500/40 text-indigo-600 dark:text-indigo-400 font-semibold text-xs rounded-xl transition-all active:scale-95 text-left"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Back' : 'Voltar / Back'}</span>
                      </button>
                      <button
                        data-malu-voice-id="Aoede"
                        onClick={() => {
                          setVoiceTranscript(isEn ? 'Simulated: Repeat' : 'Simulado: Repeat / Repetir');
                          handleVoiceCommand('repeat');
                        }}
                        className="flex items-center justify-between px-3 py-2 bg-emerald-500/5 hover:bg-emerald-500/10 border border-emerald-500/20 hover:border-emerald-500/40 text-emerald-600 dark:text-emerald-400 font-semibold text-xs rounded-xl transition-all active:scale-95 text-left"
                      >
                        <span>{isEn ? 'Repeat' : 'Repetir / Repeat'}</span>
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        data-malu-voice-id="Aoede"
                        onClick={() => {
                          setVoiceTranscript(isEn ? 'Simulated: Stop' : 'Simulado: Stop / Silenciar');
                          handleVoiceCommand('stop');
                        }}
                        className="flex items-center justify-between px-3 py-2 bg-rose-500/5 hover:bg-rose-500/10 border border-rose-500/20 hover:border-rose-500/40 text-rose-600 dark:text-rose-450 font-semibold text-xs rounded-xl transition-all active:scale-95 text-left"
                      >
                        <span>{isEn ? 'Mute / Stop' : 'Silenciar / Stop'}</span>
                        <Square className="w-3 h-3 fill-current" />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          
          {/* Header for Step-by-Step Instructions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 mb-2">
            <div className="flex items-center gap-2">
              <ChefHat className="w-5 h-5 text-emerald-500" />
              <h4 className="font-serif text-base font-bold text-slate-800 dark:text-slate-100">
                {isEn ? 'Instructions' : 'Modo de Preparo'}
              </h4>
            </div>

            {/* Mode Switcher and Voice Reading Trigger */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Listen to Instructions Voice Toggle */}
              <button
                type="button"
                data-malu-voice-id="Aoede"
                onClick={() => {
                  const next = !isAutoReadEnabled;
                  setIsAutoReadEnabled(next);
                  playSfx('tap');
                  vibrate(12);
                  if (next) {
                    isPlayingRef.current = true;
                    isContinuousRef.current = false;
                    playStep(activeStep !== null ? activeStep : (visibleStepsCount - 1));
                  } else {
                    stopSpeech();
                    setIsPlaying(false);
                    isPlayingRef.current = false;
                  }
                }}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                  isAutoReadEnabled
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 border-slate-200/60 dark:border-slate-700/60'
                }`}
                title={
                  (language || 'pt-BR').toLowerCase().startsWith('pt')
                    ? "Ouvir cada passo lido em voz alta (Web Speech API) conforme você avança"
                    : "Listen to each step read aloud (Web Speech API) as you advance"
                }
              >
                {isAutoReadEnabled && isPlaying ? (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
                ) : isAutoReadEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 opacity-60" />
                )}
                <span>
                  {(language || 'pt-BR').toLowerCase().startsWith('pt')
                    ? (isAutoReadEnabled ? 'Leitura em Voz Ativa' : 'Ouvir Instruções')
                    : (isAutoReadEnabled ? 'Voice Active' : 'Listen to Instructions')}
                </span>
              </button>

              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200/60 dark:border-slate-700/60 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setIsGuidedStepMode(true);
                    if (visibleStepsCount === totalSteps) setVisibleStepsCount(1);
                    playSfx('tap');
                  }}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    isGuidedStepMode
                      ? 'bg-emerald-500 text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Step by Step' : 'Passo a Passo'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsGuidedStepMode(false);
                    setVisibleStepsCount(totalSteps);
                    playSfx('tap');
                  }}
                  className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    !isGuidedStepMode
                      ? 'bg-emerald-500 text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  {isEn ? `View All (${totalSteps})` : `Ver Todos (${totalSteps})`}
                </button>
              </div>
            </div>
          </div>

          {/* Staggered Animated Steps List */}
          <motion.div 
            key={`card_steps_${isGuidedStepMode ? 'guided_' + visibleStepsCount : 'all'}`}
            variants={stepsContainerVariants}
            initial="hidden"
            animate="visible"
            className="space-y-4"
          >
            {(isGuidedStepMode ? recipe.instructions.slice(0, visibleStepsCount) : recipe.instructions).map((step, idx) => {
              const isActive = activeStep === idx;
              const isNewlyRevealed = isGuidedStepMode && idx === visibleStepsCount - 1;
              return (
                <motion.div 
                  key={idx} 
                  variants={stepItemVariants}
                  layout
                  className={`flex gap-4 group p-3.5 rounded-2xl transition-all duration-300 border ${
                    isActive || isNewlyRevealed
                      ? 'bg-emerald-500/10 dark:bg-emerald-500/20 shadow-md border-emerald-500/30 scale-[1.01]' 
                      : 'border-slate-100 dark:border-slate-800/60 hover:bg-slate-50/50 dark:hover:bg-slate-800/20'
                  }`}
                >
                  <button
                    data-malu-voice-id="Aoede"
                    onClick={() => handlePlaySingleStep(idx)}
                    title={isEn ? "Listen to this step" : "Ouvir este passo"}
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-serif text-sm flex-shrink-0 transition-all cursor-pointer ${
                      isActive
                        ? 'bg-emerald-500 text-white border-emerald-500 shadow-md shadow-emerald-500/20 scale-105'
                        : 'bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 group-hover:bg-emerald-500 group-hover:text-white group-hover:border-emerald-500'
                    }`}
                  >
                    {isActive ? <Volume2 className="w-4 h-4 text-white animate-pulse" /> : idx + 1}
                  </button>
                  <div className="flex-1 space-y-2">
                    <p className={`text-slate-700 dark:text-slate-200 text-sm leading-relaxed transition-all ${
                      isActive ? 'text-slate-900 dark:text-white font-medium' : ''
                    }`}>
                      {step}
                    </p>
                    <RecipeStepTimer stepText={step} stepIndex={idx} recipeName={recipe.name} />
                  </div>
                </motion.div>
              );
            })}
          </motion.div>

          {/* Interactive Step-by-Step 'Next Step' Control Bar */}
          {isGuidedStepMode && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-2 border-t border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePreviousStep}
                  disabled={visibleStepsCount <= 1}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-slate-100 dark:bg-slate-800/90 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer active:scale-95"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{isEn ? 'Previous Step' : 'Passo Anterior'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetSteps}
                  title={isEn ? "Restart from first step" : "Recomeçar do primeiro passo"}
                  className="p-2 rounded-xl text-xs font-bold transition-all bg-slate-100 dark:bg-slate-800/90 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer active:scale-95"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              {visibleStepsCount < totalSteps ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 hover:scale-[1.02] active:scale-95 transition-all cursor-pointer"
                >
                  <span>{isEn ? `Next Step (${visibleStepsCount + 1} of ${totalSteps})` : `Próximo Passo (${visibleStepsCount + 1} de ${totalSteps})`}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 rounded-xl text-xs font-bold"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>{isEn ? 'All steps revealed! Enjoy your meal! 🎉' : 'Todas as etapas reveladas! Bom apetite! 🎉'}</span>
                </motion.div>
              )}
            </div>
          )}

          <RecipeNutritionBreakdown
            nutrition={nutrition}
            mealName={recipe.name}
            testIdPrefix="recipe-card"
            className="mt-8"
          />

          <RecipePlatePortionGuide
            profile={profile}
            nutrition={nutrition}
            mealName={recipe.name}
            testIdPrefix="recipe-card"
            className="mt-6"
          />

          <div className="mt-6 border-t border-white/40 dark:border-slate-700/50 pt-6">
            <button
              onClick={() => setIsNutritionExpanded(!isNutritionExpanded)}
              className="flex items-center gap-2 text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 font-medium text-sm uppercase tracking-wide transition-colors"
            >
              <Activity className="w-4 h-4" />
              {isEn ? 'Nutritional Details' : 'Detalhes Nutricionais'}
              {isNutritionExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
                  {isNutritionExpanded && (
              <motion.div 
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: "easeOut" }}
                className="relative overflow-hidden mt-6 bg-white/40 dark:bg-slate-800/40 border border-white/60 dark:border-slate-700/50 rounded-2xl p-6 shadow-sm space-y-6"
              >
                {/* Shimmer Ambient Glow Sheen */}
                <motion.div
                  initial={{ x: '-150%' }}
                  animate={{ x: '150%' }}
                  transition={{ 
                    repeat: Infinity, 
                    repeatDelay: 4.5, 
                    duration: 1.8, 
                    ease: "easeInOut" 
                  }}
                  className="absolute top-0 bottom-0 left-0 w-[40%] bg-gradient-to-r from-transparent via-emerald-500/[0.08] dark:via-emerald-400/[0.12] to-transparent -skew-x-12 pointer-events-none z-10"
                />
                <motion.div
                  initial={{ x: '-150%' }}
                  animate={{ x: '150%' }}
                  transition={{ 
                    repeat: Infinity, 
                    repeatDelay: 4.5, 
                    duration: 1.8, 
                    ease: "easeInOut",
                    delay: 0.15
                  }}
                  className="absolute top-0 bottom-0 left-0 w-[20%] bg-gradient-to-r from-transparent via-white/20 dark:via-white/5 to-transparent -skew-x-12 pointer-events-none z-10"
                />
                <div>
                  <h5 className="text-xs uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold mb-4">{isEn ? 'Macronutrients (Energy Distribution)' : 'Macronutrientes (Distribuição Energética)'}</h5>
                  
                  {(() => {
                    const totalGrams = (nutrition.protein || 0) + (nutrition.carbs || 0) + (nutrition.fat || 0);
                    const macroData = [
                      { name: isEn ? 'Protein' : 'Proteínas', value: nutrition.protein || 0, color: '#10b981', calories: (nutrition.protein || 0) * 4 },
                      { name: isEn ? 'Carbs' : 'Carboidratos', value: nutrition.carbs || 0, color: '#f59e0b', calories: (nutrition.carbs || 0) * 4 },
                      { name: isEn ? 'Fats' : 'Gorduras', value: nutrition.fat || 0, color: '#f43f5e', calories: (nutrition.fat || 0) * 9 }
                    ];
                    const hasMacroData = totalGrams > 0;

                    return hasMacroData ? (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                        {/* Donut Chart (5 columns) */}
                        <motion.div 
                          initial={{ opacity: 0, scale: 0.92, y: 10 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                          className="lg:col-span-5 flex flex-col items-center justify-center bg-slate-50/30 dark:bg-slate-900/30 rounded-2xl p-4 border border-slate-200/40 dark:border-slate-800/40 h-[240px] relative"
                        >
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={macroData}
                                cx="50%"
                                cy="50%"
                                innerRadius={65}
                                outerRadius={85}
                                paddingAngle={4}
                                dataKey="value"
                                isAnimationActive={true}
                                animationBegin={200}
                                animationDuration={1200}
                                animationEasing="ease-out"
                              >
                                {macroData.map((entry, index) => (
                                  <Cell key={`cell-${index}`} fill={entry.color} className="outline-none" />
                                ))}
                              </Pie>
                              <Tooltip
                                formatter={(value: any, name: any, props: any) => [
                                  `${value}g (${props.payload.calories} kcal)`,
                                  name
                                ]}
                                contentStyle={{
                                  backgroundColor: 'rgba(15, 23, 42, 0.95)',
                                  border: '1px solid rgba(255, 255, 255, 0.1)',
                                  borderRadius: '12px',
                                  color: '#fff',
                                  fontSize: '12px',
                                  boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.3)'
                                }}
                              />
                            </PieChart>
                          </ResponsiveContainer>
                          
                          {/* Center Absolute Badge */}
                          <motion.div 
                            initial={{ opacity: 0, scale: 0.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: 0.4, duration: 0.4 }}
                            className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
                          >
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-widest">{isEn ? 'Energy' : 'Energia'}</span>
                            <span className="text-2xl font-black font-serif text-slate-800 dark:text-slate-100 leading-none my-0.5">{nutrition.calories}</span>
                            <span className="text-[10px] text-emerald-500 dark:text-emerald-400 font-bold font-mono">kcal</span>
                          </motion.div>
                        </motion.div>

                        {/* Detailed Cards (7 columns) */}
                        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3 w-full">
                          {/* Protein */}
                          <div className="bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/10 rounded-xl p-3 flex flex-col justify-between">
                            <div className="flex justify-between items-center mb-1">
                              <span className="text-sm font-semibold text-emerald-800 dark:text-emerald-400 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                {isEn ? 'Protein' : 'Proteínas'}
                              </span>
                              <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                {Math.round(((nutrition.protein || 0) * 4) / (((nutrition.protein || 0) * 4) + ((nutrition.carbs || 0) * 4) + ((nutrition.fat || 0) * 9) || 1) * 100)}%
                              </span>
                            </div>
                            <div className="text-2xl font-bold font-serif text-emerald-900 dark:text-emerald-100 mb-2">
                              {nutrition.protein || 0}g <span className="text-xs text-slate-400 dark:text-slate-500 font-sans font-normal">({(nutrition.protein || 0) * 4} kcal)</span>
                            </div>
                            <div className="w-full bg-emerald-500/10 dark:bg-emerald-500/20 rounded-full h-1.5 overflow-hidden">
                              <div 
                                className="bg-emerald-500 h-full rounded-full transition-all duration-500 bg-gradient-to-r from-emerald-400 to-emerald-500" 
                                style={{ width: `${Math.min(100, Math.round((((nutrition.protein || 0) * 4) / (((nutrition.protein || 0) * 4) + ((nutrition.carbs || 0) * 4) + ((nutrition.fat || 0) * 9) || 1)) * 100))}%` }}
                              />
                            </div>
                          </div>

                          {/* Carbs */}
                          <div className="bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/10 rounded-xl p-3 flex flex-col justify-between">
                            <div className="flex justify-between items-center mb-1">
                              <span className="text-sm font-semibold text-amber-800 dark:text-amber-400 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-amber-500" />
                                {isEn ? 'Carbs' : 'Carboidratos'}
                              </span>
                              <span className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400">
                                {Math.round(((nutrition.carbs || 0) * 4) / (((nutrition.protein || 0) * 4) + ((nutrition.carbs || 0) * 4) + ((nutrition.fat || 0) * 9) || 1) * 100)}%
                              </span>
                            </div>
                            <div className="text-2xl font-bold font-serif text-amber-900 dark:text-amber-100 mb-2">
                              {nutrition.carbs || 0}g <span className="text-xs text-slate-400 dark:text-slate-500 font-sans font-normal">({(nutrition.carbs || 0) * 4} kcal)</span>
                            </div>
                            <div className="w-full bg-amber-500/10 dark:bg-amber-500/20 rounded-full h-1.5 overflow-hidden">
                              <div 
                                className="bg-amber-500 h-full rounded-full transition-all duration-500 bg-gradient-to-r from-amber-400 to-amber-500" 
                                style={{ width: `${Math.min(100, Math.round((((nutrition.carbs || 0) * 4) / (((nutrition.protein || 0) * 4) + ((nutrition.carbs || 0) * 4) + ((nutrition.fat || 0) * 9) || 1)) * 100))}%` }}
                              />
                            </div>
                          </div>

                          {/* Fats */}
                          <div className="bg-rose-500/5 dark:bg-rose-500/10 border border-rose-500/10 rounded-xl p-3 flex flex-col justify-between">
                            <div className="flex justify-between items-center mb-1">
                              <span className="text-sm font-semibold text-rose-800 dark:text-rose-400 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-rose-500" />
                                {isEn ? 'Fats' : 'Gorduras'}
                              </span>
                              <span className="text-xs font-mono font-bold text-rose-600 dark:text-rose-400">
                                {Math.round(((nutrition.fat || 0) * 9) / (((nutrition.protein || 0) * 4) + ((nutrition.carbs || 0) * 4) + ((nutrition.fat || 0) * 9) || 1) * 100)}%
                              </span>
                            </div>
                            <div className="text-2xl font-bold font-serif text-rose-900 dark:text-rose-100 mb-2">
                              {nutrition.fat || 0}g <span className="text-xs text-slate-400 dark:text-slate-500 font-sans font-normal">({(nutrition.fat || 0) * 9} kcal)</span>
                            </div>
                            <div className="w-full bg-rose-500/10 dark:bg-rose-500/20 rounded-full h-1.5 overflow-hidden">
                              <div 
                                className="bg-rose-500 h-full rounded-full transition-all duration-500 bg-gradient-to-r from-rose-400 to-rose-500" 
                                style={{ width: `${Math.min(100, Math.round((((nutrition.fat || 0) * 9) / (((nutrition.protein || 0) * 4) + ((nutrition.carbs || 0) * 4) + ((nutrition.fat || 0) * 9) || 1)) * 100))}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        {/* Quick Summary Table */}
                        <div className="lg:col-span-12 mt-2 bg-white/30 dark:bg-slate-900/40 rounded-xl p-4 border border-slate-200/40 dark:border-slate-800/40">
                          <h6 className="text-[11px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold mb-2.5">{isEn ? 'Quick Nutrient Reference' : 'Consulta Rápida de Nutrientes'}</h6>
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="border-b border-slate-200/60 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500 font-semibold">
                                  <th className="pb-2 font-semibold">Macro</th>
                                  <th className="pb-2 font-semibold text-center">{isEn ? 'Ratio' : 'Proporção'}</th>
                                  <th className="pb-2 font-semibold text-right">{isEn ? 'Weight (g)' : 'Peso (g)'}</th>
                                  <th className="pb-2 font-semibold text-right">{isEn ? 'Energy' : 'Energia'}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100/60 dark:divide-slate-800/50">
                                <tr className="text-slate-700 dark:text-slate-200 font-sans">
                                  <td className="py-2.5 flex items-center gap-2 font-medium">
                                    <span className="p-1 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                      <Beef className="w-3.5 h-3.5" />
                                    </span>
                                    {isEn ? 'Protein' : 'Proteínas'}
                                  </td>
                                  <td className="py-2.5 text-center font-bold font-mono text-emerald-600 dark:text-emerald-400">
                                    {Math.round(((nutrition.protein || 0) * 4) / (((nutrition.protein || 0) * 4) + ((nutrition.carbs || 0) * 4) + ((nutrition.fat || 0) * 9) || 1) * 100)}%
                                  </td>
                                  <td className="py-2.5 text-right font-mono font-medium">
                                    {nutrition.protein || 0}g
                                  </td>
                                  <td className="py-2.5 text-right font-mono text-slate-500 dark:text-slate-400">
                                    {(nutrition.protein || 0) * 4} kcal
                                  </td>
                                </tr>
                                <tr className="text-slate-700 dark:text-slate-200 font-sans">
                                  <td className="py-2.5 flex items-center gap-2 font-medium">
                                    <span className="p-1 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                      <Wheat className="w-3.5 h-3.5" />
                                    </span>
                                    {isEn ? 'Carbs' : 'Carboidratos'}
                                  </td>
                                  <td className="py-2.5 text-center font-bold font-mono text-amber-600 dark:text-amber-400">
                                    {Math.round(((nutrition.carbs || 0) * 4) / (((nutrition.protein || 0) * 4) + ((nutrition.carbs || 0) * 4) + ((nutrition.fat || 0) * 9) || 1) * 100)}%
                                  </td>
                                  <td className="py-2.5 text-right font-mono font-medium">
                                    {nutrition.carbs || 0}g
                                  </td>
                                  <td className="py-2.5 text-right font-mono text-slate-500 dark:text-slate-400">
                                    {(nutrition.carbs || 0) * 4} kcal
                                  </td>
                                </tr>
                                <tr className="text-slate-700 dark:text-slate-200 font-sans">
                                  <td className="py-2.5 flex items-center gap-2 font-medium">
                                    <span className="p-1 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400">
                                      <Droplet className="w-3.5 h-3.5" />
                                    </span>
                                    {isEn ? 'Fats' : 'Gorduras'}
                                  </td>
                                  <td className="py-2.5 text-center font-bold font-mono text-rose-600 dark:text-rose-400">
                                    {Math.round(((nutrition.fat || 0) * 9) / (((nutrition.protein || 0) * 4) + ((nutrition.carbs || 0) * 4) + ((nutrition.fat || 0) * 9) || 1) * 100)}%
                                  </td>
                                  <td className="py-2.5 text-right font-mono font-medium">
                                    {nutrition.fat || 0}g
                                  </td>
                                  <td className="py-2.5 text-right font-mono text-slate-500 dark:text-slate-400">
                                    {(nutrition.fat || 0) * 9} kcal
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {/* Dicas de Preparo Section */}
                        <div className="lg:col-span-12 mt-4 bg-emerald-50/20 dark:bg-emerald-950/10 border border-emerald-500/15 rounded-xl p-4">
                          <div className="flex items-center justify-between border-b border-emerald-500/10 pb-2.5 mb-3">
                            <span className="flex items-center gap-2 text-xs uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-bold">
                              <ChefHat className="w-4 h-4" />
                              {isEn ? "Chef Malu's Prep Tips" : 'Dicas de Preparo da Chef Malu'}
                            </span>
                            <span className="flex items-center gap-1 text-[10px] bg-emerald-500/10 dark:bg-emerald-400/10 text-emerald-600 dark:text-emerald-400 font-bold font-sans uppercase tracking-wider px-2 py-0.5 rounded-full border border-emerald-500/20">
                              <Sparkles className="w-2.5 h-2.5" />
                              {isEn ? 'Artificial Intelligence' : 'Inteligência Artificial'}
                            </span>
                          </div>

                          {loadingPrepTips ? (
                            <div className="space-y-3 py-1">
                              <div className="h-4 bg-slate-200/50 dark:bg-slate-800/50 rounded animate-pulse w-[75%]" />
                              <div className="h-4 bg-slate-200/50 dark:bg-slate-800/50 rounded animate-pulse w-[60%]" />
                              <div className="h-4 bg-slate-200/50 dark:bg-slate-800/50 rounded animate-pulse w-[85%]" />
                            </div>
                          ) : prepTipsError ? (
                            <div className="flex flex-col items-center justify-center py-4 text-center">
                              <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">{prepTipsError}</p>
                              <button
                                onClick={async () => {
                                  setLoadingPrepTips(true);
                                  setPrepTipsError(null);
                                  try {
                                    const { generateRecipePreparationTips } = await import('../lib/gemini');
                                    const tips = await generateRecipePreparationTips(recipe.name, recipe.ingredients);
                                    if (tips) setPrepTips(tips);
                                    else setPrepTipsError(isEn ? "Could not load preparation tips." : "Não foi possível carregar as dicas de preparo.");
                                  } catch (err) {
                                    setPrepTipsError(isEn ? "Error loading AI preparation tips." : "Erro ao carregar as dicas de preparo com a IA.");
                                  } finally {
                                    setLoadingPrepTips(false);
                                  }
                                }}
                                className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                              >
                                {isEn ? 'Try again' : 'Tentar novamente'}
                              </button>
                            </div>
                          ) : prepTips ? (
                            <div className="space-y-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                                {/* Texture Tips */}
                                <div className="bg-white/40 dark:bg-slate-900/40 rounded-lg p-3 border border-slate-100 dark:border-slate-800">
                                  <h6 className="text-[11px] uppercase tracking-wider text-emerald-700 dark:text-emerald-400 font-bold mb-2 flex items-center gap-1.5">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                    {isEn ? 'How to improve Texture' : 'Como melhorar a Textura'}
                                  </h6>
                                  <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed font-medium">
                                    {prepTips.textureTips.map((tip, i) => (
                                      <li key={i} className="flex gap-1.5">
                                        <span className="text-emerald-500 flex-shrink-0">•</span>
                                        <span>{tip}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>

                                {/* Flavor Tips */}
                                <div className="bg-white/40 dark:bg-slate-900/40 rounded-lg p-3 border border-slate-100 dark:border-slate-800">
                                  <h6 className="text-[11px] uppercase tracking-wider text-amber-700 dark:text-amber-400 font-bold mb-2 flex items-center gap-1.5">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                    {isEn ? 'How to enhance Flavor' : 'Como realçar o Sabor'}
                                  </h6>
                                  <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed font-medium">
                                    {prepTips.flavorTips.map((tip, i) => (
                                      <li key={i} className="flex gap-1.5">
                                        <span className="text-amber-500 flex-shrink-0">•</span>
                                        <span>{tip}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              </div>

                              {/* Chef Secret */}
                              <div className="bg-indigo-500/[0.04] dark:bg-indigo-400/[0.03] border border-indigo-500/15 rounded-lg p-3 flex gap-3 items-start">
                                <span className="p-1.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex-shrink-0 mt-0.5">
                                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                </span>
                                <div>
                                  <h6 className="text-[11px] uppercase tracking-wider text-indigo-700 dark:text-indigo-400 font-bold mb-0.5">{isEn ? "The Chef's Secret" : 'O Segredo do Chef'}</h6>
                                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-medium">{prepTips.chefSecret}</p>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="py-2 flex items-center justify-center">
                              <button
                                onClick={async () => {
                                  setLoadingPrepTips(true);
                                  setPrepTipsError(null);
                                  try {
                                    const { generateRecipePreparationTips } = await import('../lib/gemini');
                                    const tips = await generateRecipePreparationTips(recipe.name, recipe.ingredients);
                                    if (tips) setPrepTips(tips);
                                    else setPrepTipsError(isEn ? "Could not load preparation tips." : "Não foi possível carregar as dicas de preparo.");
                                  } catch (err) {
                                    setPrepTipsError(isEn ? "Error loading AI preparation tips." : "Erro ao carregar as dicas de preparo com a IA.");
                                  } finally {
                                    setLoadingPrepTips(false);
                                  }
                                }}
                                className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1.5"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                {isEn ? "Load Chef Malu's Prep Tips" : 'Carregar Dicas de Preparo da Chef Malu'}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="bg-slate-500/5 dark:bg-slate-500/10 border border-slate-500/10 rounded-xl p-4 text-center text-sm text-slate-400">
                        {isEn ? 'No macronutrients available for chart display.' : 'Nenhum macronutriente disponível para exibição gráfica.'}
                      </div>
                    );
                  })()}
                </div>

                <div className="border-t border-white/40 dark:border-slate-700/50 pt-4">
                  <h5 className="text-xs uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold mb-3">{isEn ? 'Fiber & Sugars' : 'Fibras e Açúcares'}</h5>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                    {nutrition.fiber !== undefined && (
                      <div className="flex flex-col">
                        <span className="text-xs uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold mb-1">{isEn ? 'Fiber' : 'Fibras'}</span>
                        <span className="text-slate-700 dark:text-slate-200 font-medium text-lg">{nutrition.fiber}g</span>
                      </div>
                    )}
                    {nutrition.sugar !== undefined && (
                      <div className="flex flex-col">
                        <span className="text-xs uppercase tracking-wider text-slate-400 dark:text-slate-500 font-bold mb-1">{isEn ? 'Sugars' : 'Açúcares'}</span>
                        <span className="text-slate-700 dark:text-slate-200 font-medium text-lg">{nutrition.sugar}g</span>
                      </div>
                    )}
                  </div>
                </div>

                {(nutrition.vitamins || nutrition.minerals) && (
                  <div className="mt-6 flex flex-col md:flex-row gap-8 border-t border-white/40 dark:border-slate-700/50 pt-4">
                    {nutrition.vitamins && nutrition.vitamins.length > 0 && (
                      <div className="flex-1">
                         <span className="flex items-center gap-2 text-xs uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-bold mb-3">
                           <LeafyGreen className="w-3 h-3" />
                           {isEn ? 'Key Vitamins' : 'Vitaminas Principais'}
                         </span>
                         <ul className="text-slate-600 dark:text-slate-300 space-y-1 text-sm font-medium">
                           {nutrition.vitamins.map((v, i) => <li key={i}>• {v}</li>)}
                         </ul>
                      </div>
                    )}
                    {nutrition.minerals && nutrition.minerals.length > 0 && (
                      <div className="flex-1">
                         <span className="flex items-center gap-2 text-xs uppercase tracking-wider text-sky-600 dark:text-sky-400 font-bold mb-3">
                           <Activity className="w-3 h-3" />
                           {isEn ? 'Key Minerals' : 'Minerais Principais'}
                         </span>
                         <ul className="text-slate-600 dark:text-slate-300 space-y-1 text-sm font-medium">
                           {nutrition.minerals.map((m, i) => <li key={i}>• {m}</li>)}
                         </ul>
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </div>
        </div>

        {/* Sistema de Avaliação e Comentários */}
        <div className="border-t border-white/60 dark:border-slate-700/50 bg-white/20 dark:bg-slate-800/10 p-8 md:p-12 space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-white/40 dark:border-slate-700/30 pb-6">
            <div className="space-y-2">
              <h4 className="font-serif text-2xl text-slate-800 dark:text-slate-100 flex items-center gap-2.5">
                <MessageSquare className="w-6 h-6 text-emerald-500" />
                {isEn ? 'Reviews & Comments' : 'Avaliações e Comentários'}
              </h4>
              <p className="font-sans text-sm text-slate-500 dark:text-slate-400">
                {isEn ? 'See what other users thought or leave your own review for this recipe!' : 'Veja o que outros usuários acharam ou deixe sua própria avaliação desta receita!'}
              </p>
            </div>

            {/* Resumo da Classificação */}
            <div className="flex items-center gap-4 bg-white/60 dark:bg-slate-800/60 border border-white/60 dark:border-slate-700/40 px-5 py-3.5 rounded-2xl shadow-sm">
              <div className="text-center">
                <span className="font-serif text-3xl font-extrabold text-slate-800 dark:text-slate-100 block leading-none">
                  {getAverageRating()}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-300 font-bold">
                  {isEn ? 'Average' : 'Média'}
                </span>
              </div>
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-700" />
              <div>
                <div className="flex gap-0.5 mb-1">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const avg = parseFloat(getAverageRating());
                    return (
                      <Star
                        key={star}
                        className={`w-4 h-4 ${
                          star <= Math.round(avg)
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-200 font-mono">
                  {(reviews.length > 0 ? reviews : getPresetReviews()).length} {isEn ? 'reviews' : 'avaliações'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Formulário de Envio */}
            <div className="lg:col-span-1 bg-white/40 dark:bg-slate-800/20 border border-white/60 dark:border-slate-700/50 p-6 rounded-[24px] shadow-sm space-y-6">
              <div>
                <h5 className="font-sans text-base font-bold tracking-tight text-slate-800 dark:text-slate-100 mb-1">
                  {isEn ? 'Rate this recipe' : 'Avalie esta receita'}
                </h5>
                <p className="font-sans text-xs text-slate-400 dark:text-slate-500">
                  {isEn ? 'Have you made this dish? Share what you thought!' : 'Você já preparou este prato? Diga o que achou!'}
                </p>
              </div>

              <form onSubmit={handleSubmitReview} className="space-y-4">
                {/* Seleção de Estrelas */}
                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    {isEn ? 'Your Rating' : 'Sua Classificação'}
                  </span>
                  <div className="flex gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        type="button"
                        key={star}
                        onClick={() => setNewRating(star)}
                        className="transition-transform active:scale-90 hover:scale-110 focus:outline-none"
                      >
                        <Star
                          className={`w-7 h-7 cursor-pointer transition-all duration-200 ${
                            star <= newRating
                              ? 'text-amber-400 fill-amber-400 drop-shadow-[0_2px_4px_rgba(251,191,36,0.15)]'
                              : 'text-slate-300 dark:text-slate-600'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Comentário */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    <span>{isEn ? 'Your Comment' : 'Seu Comentário'}</span>
                    <span className="text-[10px] font-normal font-mono text-slate-400/70">
                      {newComment.length}/350
                    </span>
                  </div>
                  <textarea
                    required
                    maxLength={350}
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder={isEn ? "Excellent dish! Highly recommend making it..." : "Excelente prato! Recomendo fazer..."}
                    rows={4}
                    className="w-full text-sm rounded-xl px-4 py-3 bg-white/50 dark:bg-slate-900/40 border border-white/60 dark:border-slate-700/50 text-slate-700 dark:text-slate-250 placeholder:text-slate-400 dark:placeholder:text-slate-550 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-sans leading-relaxed resize-none"
                  />
                </div>

                {/* Mensagens */}
                {reviewSuccessMessage && (
                  <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-xl text-xs font-medium text-center animate-in fade-in duration-200">
                    {reviewSuccessMessage}
                  </div>
                )}
                {reviewErrorMessage && (
                  <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 rounded-xl text-xs font-medium text-center animate-in fade-in duration-200">
                    {reviewErrorMessage}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingReview || !newComment.trim()}
                  className="w-full py-2.5 px-4 bg-emerald-500 hover:bg-emerald-600 disabled:bg-slate-200 dark:disabled:bg-slate-700/50 disabled:text-slate-450 text-white font-semibold rounded-xl tracking-wide shadow-md shadow-emerald-500/5 hover:shadow-emerald-500/15 transition-all duration-300 flex items-center justify-center gap-2 active:scale-[0.98]"
                >
                  {submittingReview ? (
                    <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      {isEn ? 'Submit Review' : 'Enviar Avaliação'}
                    </>
                  )}
                </button>
              </form>
            </div>

            {/* Lista de Avaliações */}
            <div className="lg:col-span-2 space-y-4 max-h-[460px] overflow-y-auto pr-2 custom-scrollbar">
              {loadingReviews ? (
                <div className="flex items-center justify-center py-12">
                  <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : (reviews.length > 0 ? reviews : getPresetReviews()).map((rev: any) => (
                <div
                  key={rev.id}
                  className="bg-white/30 dark:bg-slate-800/10 border border-white/50 dark:border-slate-700/30 p-5 rounded-2xl shadow-xs flex gap-4 animate-in fade-in-50 duration-300 hover:bg-white/50 dark:hover:bg-slate-800/15 transition-all"
                >
                  <div className="w-10 h-10 rounded-full bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-600 dark:text-emerald-400 font-serif font-bold text-base flex-shrink-0 shadow-xs">
                    {rev.userName ? rev.userName.charAt(0).toUpperCase() : 'U'}
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-sans text-sm font-bold text-slate-700 dark:text-slate-200">
                        {rev.userName || (isEn ? 'User' : 'Usuário')}
                      </span>
                      <span className="text-[10px] font-mono font-medium text-slate-400 dark:text-slate-500">
                        {new Date(rev.createdAt).toLocaleDateString(resolveAutoLocale())}
                      </span>
                    </div>

                    <div className="flex gap-0.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`w-3.5 h-3.5 ${
                            star <= rev.rating
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-slate-250 dark:text-slate-700'
                          }`}
                        />
                      ))}
                    </div>

                    <p className="font-sans text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {rev.comment}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>

      {/* Modal de Compartilhamento de Receita */}
      {typeof document !== 'undefined' && (
        <AnimatePresence>
          {isShareModalOpen && (
            <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[99999] flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 15 }}
                className="bg-[#0b131f] text-slate-100 rounded-[28px] sm:rounded-[36px] max-w-lg w-full p-5 sm:p-7 shadow-2xl relative border border-emerald-500/30 max-h-[92vh] flex flex-col my-auto"
              >
                {/* Header */}
                <div className="flex items-center justify-between mb-4 shrink-0 pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30">
                      <Share2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-serif text-lg sm:text-xl font-bold text-white leading-tight">
                        {isEn ? 'Share Recipe' : 'Compartilhar Receita'}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {isEn ? 'High-Resolution Card' : 'Card de Alta Resolução'} • {recipe.name}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setIsShareModalOpen(false);
                      setExportedCardUrl(null);
                      setExportedBlobUrl(null);
                    }}
                    className="p-2 hover:bg-slate-800 rounded-full transition-all text-slate-400 hover:text-white"
                    aria-label={isEn ? "Close" : "Fechar"}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Viewport Card wrapper to download */}
                <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center p-2 rounded-2xl bg-slate-950/60 border border-slate-800/80 my-2">
                  {exportedCardUrl ? (
                    <div className="flex flex-col items-center justify-center p-2 space-y-3 w-full">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 bg-emerald-950/80 px-3 py-1 rounded-full border border-emerald-500/30">
                        <Sparkles className="w-3.5 h-3.5" />
                        {isEn ? 'Recipe Card Generated!' : 'Card de Receita Gerado!'}
                      </div>
                      <img 
                        src={exportedCardUrl} 
                        alt={isEn ? "Exported Card" : "Card Exportado"} 
                        className="max-w-[260px] sm:max-w-[290px] rounded-2xl shadow-2xl border-2 border-emerald-500/30 object-contain" 
                      />
                      <p className="text-slate-300 text-center text-[11px] max-w-xs font-medium leading-relaxed bg-slate-900/80 p-2.5 rounded-xl border border-slate-800">
                        {isEn ? (
                          <>💡 <strong>Tip:</strong> Tap the download button or <strong>press and hold</strong> the image to save it to your gallery.</>
                        ) : (
                          <>💡 <strong>Dica:</strong> Toque no botão de baixar ou <strong>segure o dedo</strong> sobre a imagem para salvar na galeria.</>
                        )}
                      </p>
                    </div>
                  ) : (
                    <div 
                      ref={shareCardRef}
                      id="recipe-social-share-card"
                      className="w-[320px] sm:w-[340px] bg-[#0c1626] p-5 rounded-[24px] relative overflow-hidden flex flex-col justify-between text-white shadow-2xl border border-emerald-500/30"
                    >
                      {/* Header Branding */}
                      <div className="flex items-center justify-between border-b border-emerald-500/20 pb-3">
                        <div className="flex items-center gap-2">
                          <span className="text-base">🥗</span>
                          <span className="font-serif text-sm font-black tracking-widest text-emerald-400 uppercase">
                            NutriAI
                          </span>
                        </div>
                        <span className="text-[9px] uppercase tracking-widest font-black text-emerald-300 bg-emerald-950 px-2.5 py-0.5 rounded-full border border-emerald-500/30">
                          {isEn ? 'Recipe of the Day' : 'Receita do Dia'}
                        </span>
                      </div>

                      {/* Recipe Image & Overlay details */}
                      <div className="my-3 relative h-36 rounded-[18px] overflow-hidden shadow-inner border border-emerald-500/20">
                        {recipeImage ? (
                          <img 
                            src={recipeImage} 
                            alt={recipe.name} 
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover" 
                          />
                        ) : (
                          <div className="w-full h-full bg-[#112033] flex flex-col items-center justify-center text-center p-3">
                            <span className="text-3xl mb-1">🍽️</span>
                            <span className="text-xs text-slate-400 font-bold font-mono">NutriAI Recipe</span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none" />
                        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between">
                          <span className="text-[10px] font-bold text-white bg-black/60 backdrop-blur-md px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Clock className="w-3 h-3 text-emerald-400" />
                            {recipe.prepTime}
                          </span>
                          <span className="text-[10px] font-black text-amber-300 bg-black/60 backdrop-blur-md px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Flame className="w-3 h-3" />
                            {recipe.nutrition.calories} kcal
                          </span>
                        </div>
                      </div>

                      {/* Title & Description */}
                      <div className="space-y-1 text-left">
                        <h4 className="font-serif text-lg font-bold tracking-tight text-white line-clamp-1">
                          {recipe.name}
                        </h4>
                        <p className="text-[11px] text-slate-300 leading-relaxed line-clamp-2 italic">
                          {recipe.description}
                        </p>
                      </div>

                      {/* Macro Nutrients Grid */}
                      <div className="grid grid-cols-3 gap-1.5 my-3">
                        <div className="bg-[#112033] border border-blue-500/30 p-1.5 rounded-xl text-center flex flex-col justify-center">
                          <span className="text-[8px] font-bold uppercase text-blue-400 block tracking-tight">{isEn ? 'Protein' : 'Proteína'}</span>
                          <span className="text-xs font-black text-blue-300">{recipe.nutrition.protein}g</span>
                        </div>
                        <div className="bg-[#112033] border border-amber-500/30 p-1.5 rounded-xl text-center flex flex-col justify-center">
                          <span className="text-[8px] font-bold uppercase text-amber-400 block tracking-tight">{isEn ? 'Carbs' : 'Carboidrato'}</span>
                          <span className="text-xs font-black text-amber-300">{recipe.nutrition.carbs}g</span>
                        </div>
                        <div className="bg-[#112033] border border-pink-500/30 p-1.5 rounded-xl text-center flex flex-col justify-center">
                          <span className="text-[8px] font-bold uppercase text-pink-400 block tracking-tight">{isEn ? 'Fat' : 'Gordura'}</span>
                          <span className="text-xs font-black text-pink-300">{recipe.nutrition.fat}g</span>
                        </div>
                      </div>

                      {/* Footer Brand Info */}
                      <div className="flex items-center justify-between border-t border-slate-800 pt-2 text-[9px] text-slate-400 font-mono">
                        <span className="flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          NutriAI
                        </span>
                        <span>{isEn ? 'Healthy Eating' : 'Alimentação Saudável'}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-col sm:flex-row gap-2.5 shrink-0 pt-2">
                  {exportedCardUrl ? (
                    <>
                      <button
                        onClick={() => {
                          const fileName = `receita-${recipe.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}.png`;
                          if (exportedBlobUrl) {
                            downloadBlobUrl(exportedBlobUrl, fileName);
                          } else if (exportedCardUrl) {
                            downloadBlobUrl(exportedCardUrl, fileName);
                          }
                        }}
                        className="flex-1 py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-black text-xs sm:text-sm transition-all shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 border border-emerald-400/30"
                      >
                        <Download className="w-4 h-4" />
                        <span>{isEn ? 'Download File' : 'Baixar Arquivo'}</span>
                      </button>

                      {exportedBlobUrl && (
                        <button
                          onClick={() => window.open(exportedBlobUrl, '_blank')}
                          className="py-3 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-2xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 border border-slate-700"
                        >
                          <ExternalLink className="w-4 h-4" />
                          <span>{isEn ? 'Open' : 'Abrir'}</span>
                        </button>
                      )}

                      <button
                        onClick={() => setExportedCardUrl(null)}
                        className="py-3 px-4 bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white rounded-2xl font-bold text-xs transition-all border border-slate-700"
                      >
                        {isEn ? 'Back' : 'Voltar'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={async () => {
                          setIsGeneratingVideo(true);
                          try {
                            const res = await fetch("/api/generate-video", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ prompt: `A 15-second visual demonstration of: ${recipe.name}. ${recipe.description}` }),
                            });
                            const { operationName } = await res.json();
                            setVideoOpName(operationName);

                            // Polling
                            let done = false;
                            while (!done) {
                              await new Promise(r => setTimeout(r, 5000));
                              const statusRes = await fetch("/api/video-status", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ operationName }),
                              });
                              const status = await statusRes.json();
                              done = status.done;
                            }

                            // Download
                            const downloadRes = await fetch("/api/video-download", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ operationName }),
                            });
                            const blob = await downloadRes.blob();
                            setVideoUrl(URL.createObjectURL(blob));
                          } catch (e) {
                            console.error("Video generation failed:", e);
                          } finally {
                            setIsGeneratingVideo(false);
                          }
                        }}
                        disabled={isGeneratingVideo}
                        className="flex-1 py-3 px-4 bg-purple-800 hover:bg-purple-700 text-purple-200 rounded-2xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 border border-purple-700"
                      >
                        {isGeneratingVideo ? (
                          <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> {isEn ? 'Generating...' : 'Gerando...'}</>
                        ) : (
                          <><Video className="w-4 h-4" /> {isEn ? 'Generate Video' : 'Gerar Vídeo'}</>
                        )}
                      </button>

                      <button
                        onClick={handleCopyText}
                        className="flex-1 py-3 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-2xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 border border-slate-700"
                      >
                        {isTextCopied ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-400" />
                            <span>{isEn ? 'Copied!' : 'Copiado!'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" />
                            <span>{isEn ? 'Copy Text' : 'Copiar Texto'}</span>
                          </>
                        )}
                      </button>

                      <PrintRecipe
                        recipe={recipe}
                        variant="custom"
                        className="py-3 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-2xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 border border-slate-700 active:scale-95 cursor-pointer"
                        title={isEn ? "Print recipe on a clean sheet for cooking" : "Imprimir receita em folha limpa para cozinhar"}
                        label={isEn ? "Print" : "Imprimir"}
                        servingsMultiplier={multiplier}
                      />

                      <ExportRecipePdfButton
                        recipe={recipe}
                        variant="custom"
                        className="py-3 px-4 bg-slate-800 hover:bg-slate-700 text-teal-300 rounded-2xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 border border-slate-700 active:scale-95 cursor-pointer"
                        id={`btn-modal-export-pdf-${recipe.id}`}
                        testId="recipe-modal-export-pdf-btn"
                        servingsMultiplier={multiplier}
                      />

                      <button
                        onClick={handleExportCard}
                        disabled={isExportingCard}
                        className="flex-1 py-3 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-2xl font-black text-xs sm:text-sm transition-all shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed border border-emerald-400/30"
                      >
                        {isExportingCard ? (
                          <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> {isEn ? 'Generating...' : 'Gerando...'}</>
                        ) : (
                          <><Download className="w-4 h-4" /> {isEn ? 'Download Image' : 'Baixar Imagem'}</>
                        )}
                      </button>
                    </>
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      )}
      <ContextualRecipeAssistantModal
        recipe={recipe}
        isOpen={showContextualAssistant}
        onClose={() => setShowContextualAssistant(false)}
      />
      <PrintPreviewModal 
        isOpen={isPreviewModalOpen} 
        onClose={() => setIsPreviewModalOpen(false)} 
        recipe={recipe} 
      />
      <OfflineRecipesModal
        isOpen={isOfflineModalOpen}
        onClose={() => setIsOfflineModalOpen(false)}
        initialRecipeId={recipe.id}
      />
      <KitchenModeModal
        isOpen={isKitchenModalOpen}
        onClose={() => setIsKitchenModalOpen(false)}
        recipeTitle={recipe.title}
        instructions={recipe.instructions || []}
        ingredients={ingredients}
        prepTime={recipe.prepTime}
        calories={nutrition.calories}
      />
      <ShareMealLinkModal
        recipe={recipe}
        isOpen={isShareMealLinkOpen}
        onClose={() => setIsShareMealLinkOpen(false)}
      />

      {/* Modal de Notificação do Google Calendar no Horário Exato */}
      <AnimatePresence>
        {isGCalModalOpen && (
          <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white dark:bg-slate-900 border border-sky-500/30 rounded-[32px] shadow-2xl w-full max-w-lg p-6 space-y-5 text-slate-800 dark:text-slate-100"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-sky-500/10 text-sky-500 rounded-2xl border border-sky-500/20">
                    <Calendar className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-serif text-lg font-bold leading-tight">{isEn ? 'Google Calendar Notification' : 'Notificação no Google Calendar'}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate max-w-[220px]">{recipe.name}</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsGCalModalOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {gcalSuccessLink ? (
                <div className="py-6 text-center space-y-4">
                  <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center mx-auto border border-emerald-500/40">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <h4 className="font-serif text-xl font-bold">{isEn ? 'Notification Scheduled!' : 'Notificação Agendada!'}</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                    {isEn ? (
                      <>Meal <strong>{recipe.name}</strong> has been scheduled for <strong>{gcalMealDate}</strong> at <strong>{gcalMealTime}</strong> on your Google Calendar.</>
                    ) : (
                      <>A refeição <strong>{recipe.name}</strong> foi agendada para <strong>{gcalMealDate}</strong> às <strong>{gcalMealTime}</strong> no seu Google Calendar.</>
                    )}
                  </p>
                  <div className="flex justify-center gap-3 pt-2">
                    <a
                      href={gcalSuccessLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-5 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs rounded-xl transition-all shadow-md flex items-center gap-2"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>{isEn ? 'Open in Google Calendar' : 'Abrir no Google Calendar'}</span>
                    </a>
                    <button
                      onClick={() => setIsGCalModalOpen(false)}
                      className="px-4 py-2.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
                    >
                      {isEn ? 'Close' : 'Fechar'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">
                        {isEn ? 'Meal Type' : 'Tipo da Refeição'}
                      </label>
                      <select
                        value={gcalMealType}
                        onChange={(e) => setGcalMealType(e.target.value)}
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-sky-500/30"
                      >
                        <option value="Café da Manhã">{isEn ? 'Breakfast' : 'Café da Manhã'}</option>
                        <option value="Almoço">{isEn ? 'Lunch' : 'Almoço'}</option>
                        <option value="Lanche">{isEn ? 'Snack' : 'Lanche'}</option>
                        <option value="Jantar">{isEn ? 'Dinner' : 'Jantar'}</option>
                        <option value="Ceia">{isEn ? 'Supper' : 'Ceia'}</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">
                        {isEn ? 'Exact Time' : 'Horário Exato'}
                      </label>
                      <input
                        type="time"
                        value={gcalMealTime}
                        onChange={(e) => setGcalMealTime(e.target.value)}
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold font-mono outline-none focus:ring-2 focus:ring-sky-500/30"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">
                        {isEn ? 'Date' : 'Data'}
                      </label>
                      <input
                        type="date"
                        value={gcalMealDate}
                        onChange={(e) => setGcalMealDate(e.target.value)}
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-sky-500/30"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">
                        {isEn ? 'Advance Reminder' : 'Lembrete Prévio'}
                      </label>
                      <select
                        value={gcalReminderMins}
                        onChange={(e) => setGcalReminderMins(Number(e.target.value))}
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-sky-500/30"
                      >
                        <option value={0}>{isEn ? 'At exact time' : 'No horário exato'}</option>
                        <option value={10}>{isEn ? '10 min before' : '10 min antes'}</option>
                        <option value={15}>{isEn ? '15 min before (Recommended)' : '15 min antes (Recomendado)'}</option>
                        <option value={30}>{isEn ? '30 min before' : '30 min antes'}</option>
                      </select>
                    </div>
                  </div>

                  {/* Mandatory Authorization Confirmation Checkbox */}
                  <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                    <p className="text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed font-medium">
                      {isEn
                        ? `NutriAI will add the event "🍽️ NutriAI: ${getGcalMealTypeLabel(gcalMealType)} - ${recipe.name}" to your official Google Calendar.`
                        : `O NutriAI incluirá o evento "🍽️ NutriAI: ${gcalMealType} - ${recipe.name}" no seu Google Calendar oficial.`}
                    </p>
                    <label className="flex items-center gap-2 cursor-pointer pt-1 border-t border-amber-500/20">
                      <input
                        type="checkbox"
                        checked={gcalConfirmed}
                        onChange={(e) => setGcalConfirmed(e.target.checked)}
                        className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                      />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        {isEn ? 'I authorize creating this notification on my Google Calendar.' : 'Autorizo criar esta notificação na minha agenda do Google.'}
                      </span>
                    </label>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      onClick={() => setIsGCalModalOpen(false)}
                      disabled={isSyncingGCal}
                      className="px-4 py-2.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl cursor-pointer"
                    >
                      {isEn ? 'Cancel' : 'Cancelar'}
                    </button>
                    <button
                      onClick={handleSyncSingleMealGCal}
                      disabled={isSyncingGCal || !gcalConfirmed}
                      className="px-5 py-2.5 bg-gradient-to-r from-sky-600 to-emerald-600 hover:from-sky-500 hover:to-emerald-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-sky-600/30 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {isSyncingGCal ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{isEn ? 'Scheduling...' : 'Agendando...'}</span>
                        </>
                      ) : (
                        <>
                          <Calendar className="w-4 h-4" />
                          <span>{isEn ? 'Schedule on Google Calendar' : 'Agendar no Google Calendar'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
