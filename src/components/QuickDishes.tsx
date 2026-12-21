import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from '../contexts/LanguageContext';
import { 
  Flame, 
  Dumbbell, 
  Zap, 
  Sparkles, 
  Clock, 
  Heart, 
  Share2, 
  ShoppingCart, 
  RotateCw, 
  Check, 
  ChevronRight, 
  ChevronLeft,
  Utensils, 
  AlertCircle, 
  X, 
  Info, 
  Leaf, 
  ChefHat,
  BookmarkCheck,
  CheckCircle2,
  ListPlus,
  Scale,
  Database,
  Sliders,
  Printer,
  Mic,
  MicOff,
  Copy
} from 'lucide-react';
import { QuickDish, QuickDishGoal, UserProfile, Recipe, IntakeLog } from '../types';
import { printRecipe } from '../lib/recipePrinter';
import { PrintRecipe } from './PrintRecipe';
import { ExportRecipePdfButton } from './ExportRecipePdfButton';
import { useAuth } from '../contexts/AuthContext';
import { db, doc, setDoc } from '../lib/firebase';
import { speak, stopSpeech, resolveAutoLocale } from '../lib/speech';
import { RecipeStepTimer } from './RecipeStepTimer';
import { RecipeNutritionBreakdown } from './RecipeNutritionBreakdown';
import { RecipePlatePortionGuide } from './RecipePlatePortionGuide';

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
import { generateQuickDishes } from '../lib/gemini';
import { getClientFallbackQuickDishes, DEFAULT_FALLBACK_IMAGE } from '../lib/quickDishesData';
import { prefetchDishes } from '../lib/recipeImagePrefetcher';
import { playSfx, vibrate } from '../lib/sensory';
import { useLocalStorage } from '../hooks/useLocalStorage';
import confetti from 'canvas-confetti';

interface QuickDishesProps {
  profile: UserProfile | null;
  onSaveRecipe?: (recipe: Recipe) => void;
  onAwardPoints?: (amount: number, reason: string) => void;
  onUpdateProfile?: (updater: (prev: UserProfile | null) => UserProfile | null) => void;
  initialGoal?: QuickDishGoal;
  isOpenAsModal?: boolean;
  onCloseModal?: () => void;
}

export function QuickDishes({
  profile,
  onSaveRecipe,
  onAwardPoints,
  onUpdateProfile,
  initialGoal = 'weight_loss',
  isOpenAsModal = false,
  onCloseModal
}: QuickDishesProps) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [selectedGoal, setSelectedGoal] = useState<QuickDishGoal>(initialGoal);
  const [dishes, setDishes] = useState<QuickDish[]>(() => getClientFallbackQuickDishes(initialGoal, profile));
  const [isLoading, setIsLoading] = useState(false);
  const [activeRecipeCardId, setActiveRecipeCardId] = useState<string | null>(null);
  const [selectedDishForModal, setSelectedDishForModal] = useState<QuickDish | null>(null);
  const [modalVisibleSteps, setModalVisibleSteps] = useState<number>(1);
  const [favoriteIds, setFavoriteIds] = useState<Record<string, boolean>>({});
  const [registeredMeals, setRegisteredMeals] = useState<Record<string, boolean>>({});
  const [checkedIngredients, setCheckedIngredients] = useState<Record<string, boolean>>({});
  const [copySuccessToast, setCopySuccessToast] = useState<string | null>(null);
  const [addedToCartToast, setAddedToCartToast] = useState<string | null>(null);
  const [previousDishesHistory, setPreviousDishesHistory] = useState<string[]>([]);
  const [hasGeneratedOnce, setHasGeneratedOnce] = useState(false);
  
  // Voice control states
  const [isVoiceActive, setIsVoiceActive] = useState<boolean>(false);
  const [isAudioEnabled, setIsAudioEnabled] = useState<boolean>(true);
  const recognitionRef = useRef<any>(null);
  const isVoiceActiveRef = useRef<boolean>(false);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);

  // Firestore Global Button States (Always Enabled Now)
  const isRegisterMealEnabled = true;
  const isFavoriteEnabled = true;
  const isShoppingListEnabled = true;
  const isGenerateMoreEnabled = true;

  useEffect(() => {
    isVoiceActiveRef.current = isVoiceActive;
  }, [isVoiceActive]);

  // Active dish reference for voice navigation
  const activeDishForVoice = dishes.find(d => d.id === activeRecipeCardId) || selectedDishForModal || dishes[0];

  // Voice Command Processing with continuous dictation mode & dietary preference recognition
  useEffect(() => {
    if (isVoiceActive) {
      const SpeechRecognitionAPI = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognitionAPI) {
        const recognition = new SpeechRecognitionAPI();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = ((typeof localStorage !== 'undefined' ? localStorage.getItem('nutriai_language') : null) || 'pt-BR').toLowerCase().startsWith('en') ? 'en-US' : 'pt-BR';

        recognition.onresult = (event: any) => {
          let transcript = '';
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            transcript += event.results[i][0].transcript;
          }
          const lower = transcript.toLowerCase().trim();

          // Recognition of "suggest something healthy" / "sugerir algo saudável" and dietary preferences
          if (
            lower.includes('saudável') || 
            lower.includes('saudavel') || 
            lower.includes('healthy') || 
            lower.includes('sugerir algo') || 
            lower.includes('sugira algo') || 
            lower.includes('suggest something') ||
            lower.includes('sugere algo') ||
            lower.includes('opção saudável') ||
            lower.includes('opção saudavel')
          ) {
            const hasRestrictions = profile?.restrictions && profile.restrictions.length > 0;
            const hasAllergies = profile?.allergies && profile.allergies.length > 0;
            let restrictionNotice = '';
            
            if (hasRestrictions || hasAllergies) {
              const combinedList = [...(profile?.restrictions || []), ...(profile?.allergies || [])].join(', ');
              restrictionNotice = ` considerando suas restrições e preferências de perfil: ${combinedList}`;
            }

            speak(`Gerando sugestões de receitas saudáveis${restrictionNotice}!`, { voice: 'Aoede', lang: resolveAutoLocale() });
            handleGenerate(selectedGoal);
          } else if (lower.includes('emagrecer') || lower.includes('perder peso') || lower.includes('weight loss')) {
            setSelectedGoal('weight_loss');
            speak(`Buscando opções para emagrecimento de acordo com suas restrições de perfil!`, { voice: 'Aoede', lang: resolveAutoLocale() });
            handleGenerate('weight_loss');
          } else if (lower.includes('ganhar massa') || lower.includes('hipertrofia') || lower.includes('proteína') || lower.includes('muscle')) {
            setSelectedGoal('muscle_gain');
            speak(`Buscando opções ricas em proteína adaptadas ao seu perfil!`, { voice: 'Aoede', lang: resolveAutoLocale() });
            handleGenerate('muscle_gain');
          } else if (lower.includes('lanche') || lower.includes('snack') || lower.includes('fit')) {
            setSelectedGoal('quick_fit_snack');
            speak(`Buscando opções de lanches rápidos saudáveis do seu perfil!`, { voice: 'Aoede', lang: resolveAutoLocale() });
            handleGenerate('quick_fit_snack');
          } else if (lower.includes('próximo') || lower.includes('avançar')) {
            if (activeDishForVoice) {
              const maxLen = activeDishForVoice.instructions.length;
              const nextIdx = Math.min(currentStepIndex + 1, maxLen - 1);
              setCurrentStepIndex(nextIdx);
              setModalVisibleSteps(prev => Math.max(prev, nextIdx + 1));
              speak(`Passo ${nextIdx + 1}. ${activeDishForVoice.instructions[nextIdx]}`, { voice: 'Aoede', lang: resolveAutoLocale() });
            }
          } else if (lower.includes('anterior') || lower.includes('voltar')) {
            if (activeDishForVoice) {
              const prevIdx = Math.max(currentStepIndex - 1, 0);
              setCurrentStepIndex(prevIdx);
              speak(`Passo ${prevIdx + 1}. ${activeDishForVoice.instructions[prevIdx]}`, { voice: 'Aoede', lang: resolveAutoLocale() });
            }
          } else if (lower.includes('repetir') || lower.includes('ler')) {
            if (activeDishForVoice) {
              speak(`Passo ${currentStepIndex + 1}. ${activeDishForVoice.instructions[currentStepIndex] || activeDishForVoice.instructions[0]}`, { voice: 'Aoede', lang: resolveAutoLocale() });
            }
          } else if (lower.includes('fechar') || lower.includes('sair') || lower.includes('desativar')) {
            stopSpeech();
            setIsVoiceActive(false);
            speak('Modo de ditado desativado.', { voice: 'Aoede', lang: resolveAutoLocale() });
          }
        };

        recognition.onerror = (err: any) => {
          console.warn('Speech recognition notice:', err);
          if (isVoiceActiveRef.current) {
            setTimeout(() => {
              try { recognition.start(); } catch (e) {}
            }, 800);
          }
        };

        recognition.onend = () => {
          // Continuous dictation: auto-restart recognition if dictation mode is still enabled
          if (isVoiceActiveRef.current) {
            try {
              recognition.start();
            } catch (e) {}
          }
        };

        try {
          recognition.start();
        } catch (e) {}

        recognitionRef.current = recognition;
      } else {
        showToastMessage('Reconhecimento de voz não suportado neste navegador.');
        setIsVoiceActive(false);
      }
    } else if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (e) {}
      recognitionRef.current = null;
    }

    return () => {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (e) {}
      }
    };
  }, [isVoiceActive, activeRecipeCardId, selectedDishForModal?.id, currentStepIndex]);

  // Sync custom items to shopping list
  const [customShoppingItems, setCustomShoppingItems] = useLocalStorage<{ name: string; checked: boolean }[]>(
    'nutri-shopping-custom-items',
    []
  );

  // Load existing favorites on mount
  useEffect(() => {
    if (profile?.savedRecipes) {
      const favMap: Record<string, boolean> = {};
      profile.savedRecipes.forEach(r => {
        favMap[r.name] = true;
        favMap[r.id] = true;
      });
      setFavoriteIds(favMap);
    }
  }, [profile?.savedRecipes]);

  // Trigger initial generation once opened
  useEffect(() => {
    if (!hasGeneratedOnce) {
      handleGenerate(selectedGoal);
    }
  }, []);

  // Pré-carrega proativamente as fotos de pratos no Service Worker para acesso offline instantâneo
  useEffect(() => {
    if (dishes && dishes.length > 0) {
      prefetchDishes(dishes);
    }
  }, [dishes]);

  const handleGenerate = async (goalToUse: QuickDishGoal) => {
    if (!isGenerateMoreEnabled) {
      playSfx('pop');
      showToastMessage("O botão 'Gerar Novas Sugestões' está desabilitado na sincronização do Firestore.");
      return;
    }
    setIsLoading(true);
    playSfx('tap');
    vibrate(20);

    try {
      const generated = await generateQuickDishes(goalToUse, profile, previousDishesHistory);
      if (generated && generated.length > 0) {
        setDishes(generated);
        setHasGeneratedOnce(true);
        setPreviousDishesHistory(prev => [...prev, ...generated.map(d => d.name)].slice(-12));
        playSfx('success');
        vibrate([40, 60]);
        if (onAwardPoints) {
          onAwardPoints(15, 'Pratos rápidos gerados com IA');
        }
      } else {
        const fallback = getClientFallbackQuickDishes(goalToUse, profile, previousDishesHistory);
        setDishes(fallback);
        setHasGeneratedOnce(true);
      }
    } catch (err) {
      console.warn("Erro ao gerar pratos rápidos, aplicando seleção culinária inteligente:", err);
      const fallback = getClientFallbackQuickDishes(goalToUse, profile, previousDishesHistory);
      setDishes(fallback);
      setHasGeneratedOnce(true);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectGoal = (goal: QuickDishGoal) => {
    setSelectedGoal(goal);
    handleGenerate(goal);
  };

  const handleToggleFavorite = async (dish: QuickDish) => {
    if (!isFavoriteEnabled) {
      playSfx('pop');
      showToastMessage("O botão 'Favoritar' está desabilitado na sincronização do Firestore.");
      return;
    }
    const isCurrentlyFav = favoriteIds[dish.id] || favoriteIds[dish.name];
    const newStatus = !isCurrentlyFav;

    setFavoriteIds(prev => ({
      ...prev,
      [dish.id]: newStatus,
      [dish.name]: newStatus
    }));

    if (newStatus) {
      playSfx('success');
      vibrate(40);
      
      // Trigger confetti heart explosion
      try {
        confetti({
          particleCount: 50,
          spread: 50,
          origin: { y: 0.6 },
          colors: ['#ef4444', '#f43f5e', '#fb7185', '#fda4af']
        });
      } catch (e) {}
      
      // Convert QuickDish to standard Recipe format
      const convertedRecipe: Recipe = {
        id: dish.id,
        name: dish.name,
        description: dish.description,
        prepTime: dish.prepTime,
        ingredients: dish.ingredients.map(i => `${i.amount} de ${i.name}`.trim()),
        instructions: dish.instructions,
        nutrition: {
          calories: dish.nutrition.calories,
          protein: dish.nutrition.protein,
          carbs: dish.nutrition.carbs,
          fat: dish.nutrition.fat,
          fiber: dish.nutrition.fiber
        },
        image: dish.image
      };

      if (onSaveRecipe) {
        onSaveRecipe(convertedRecipe);
      }

      // Persist directly to Cloud Firestore
      try {
        const targetUid = user?.uid || profile?.id || 'current-user';
        await setDoc(doc(db, 'users', targetUid, 'savedRecipes', dish.id), convertedRecipe);
        await setDoc(doc(db, 'recipes', dish.id), convertedRecipe);
        console.log(`[QuickDishes] Receita salva no banco de dados com sucesso: ${dish.name}`);
      } catch (err) {
        console.warn("Aviso ao salvar receita no Firestore:", err);
      }

      showToastMessage(`"${dish.name}" foi salvo nas suas receitas favoritas no banco de dados! ❤️`);
    } else {
      playSfx('pop');
    }
  };

  const showToastMessage = (msg: string) => {
    setCopySuccessToast(msg);
    setTimeout(() => {
      setCopySuccessToast(null);
    }, 3000);
  };

  const handleRegisterMeal = async (dish: QuickDish) => {
    if (!isRegisterMealEnabled) {
      playSfx('pop');
      showToastMessage("O botão 'Registrar Almoço' está desabilitado na sincronização do Firestore.");
      return;
    }
    playSfx('success');
    vibrate([30, 40, 50]);

    const targetUid = user?.uid || profile?.id || 'current-user';
    const now = new Date();
    
    // Determine meal label
    const hour = now.getHours();
    const mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack' = 
      hour >= 5 && hour < 11 ? 'breakfast' :
      hour >= 11 && hour < 15 ? 'lunch' :
      hour >= 15 && hour < 18 ? 'snack' : 'dinner';

    const mealTypeLabel = 
      mealType === 'breakfast' ? 'Café da Manhã' :
      mealType === 'lunch' ? 'Almoço' :
      mealType === 'snack' ? 'Lanche' : 'Jantar';

    const intakeLogId = `intake_${Date.now()}_${dish.id}`;
    const nutritionInfo = {
      calories: dish.nutrition.calories,
      protein: dish.nutrition.protein,
      carbs: dish.nutrition.carbs,
      fat: dish.nutrition.fat,
      fiber: dish.nutrition.fiber
    };

    const newIntakeLog: IntakeLog = {
      id: intakeLogId,
      date: now.toISOString(),
      mealId: dish.id,
      recipeName: dish.name,
      mealType,
      planned: nutritionInfo,
      actual: nutritionInfo,
      adjusted: false
    };

    setRegisteredMeals(prev => ({
      ...prev,
      [dish.id]: true,
      [dish.name]: true
    }));

    // 1. Direct write to Cloud Firestore
    try {
      await setDoc(doc(db, 'users', targetUid, 'intakeLogs', intakeLogId), newIntakeLog);
      console.log(`[QuickDishes] Refeição gravada no Firestore com sucesso: ${dish.name}`);
    } catch (e) {
      console.warn("Aviso ao gravar refeição no Firestore:", e);
    }

    // 2. Update React profile state
    if (onUpdateProfile) {
      onUpdateProfile(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          intakeLogs: [...(prev.intakeLogs || []), newIntakeLog]
        };
      });
    }

    // 3. Award XP points
    if (onAwardPoints) {
      onAwardPoints(30, `${mealTypeLabel} registrado no banco de dados`);
    }

    // Trigger particle confetti on meal prep completion
    try {
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.5 }
      });
    } catch (e) {}

    // 4. Audio confirmation using Aoede/Malu profile
    speak(`${dish.name} registrado com sucesso no banco de dados como seu ${mealTypeLabel}!`, { lang: resolveAutoLocale(), voice: 'Aoede' });
    showToastMessage(`🎉 "${dish.name}" registrado no banco de dados como ${mealTypeLabel}! (+30 XP)`);
  };

  const handleAddAllToShoppingList = async (dish: QuickDish) => {
    if (!isShoppingListEnabled) {
      playSfx('pop');
      showToastMessage("O botão 'Lista de Compras' está desabilitado na sincronização do Firestore.");
      return;
    }
    playSfx('tap');
    vibrate(30);

    const targetUid = user?.uid || profile?.id || 'current-user';
    const newItemsToAdd = dish.ingredients.map((ing, idx) => ({
      id: `shop_${Date.now()}_${idx}`,
      name: `${ing.amount} de ${ing.name} (${dish.name})`,
      checked: false,
      addedAt: new Date().toISOString(),
      dishId: dish.id,
      dishName: dish.name,
      userId: targetUid
    }));

    setCustomShoppingItems(prev => {
      const existingNames = new Set(prev.map(i => i.name.toLowerCase()));
      const filtered = newItemsToAdd.filter(i => !existingNames.has(i.name.toLowerCase()));
      return [...prev, ...filtered];
    });

    // Persist to Cloud Firestore
    try {
      for (const item of newItemsToAdd) {
        await setDoc(doc(db, 'users', targetUid, 'shoppingList', item.id), item);
      }
      console.log(`[QuickDishes] Ingredientes salvos no Firestore shoppingList`);
    } catch (e) {
      console.warn("Aviso ao salvar shoppingList no Firestore:", e);
    }

    setAddedToCartToast(`${dish.ingredients.length} ingredientes salvos no Banco de Dados (Lista de Compras)!`);
    playSfx('success');
    vibrate([30, 50]);

    setTimeout(() => {
      setAddedToCartToast(null);
    }, 3500);
  };

  const handleShareDish = async (dish: QuickDish) => {
    playSfx('tap');
    vibrate(20);

    const shareText = `🍽️ *${dish.name}* (NutriAI - Pratos Rápidos)\n\n` +
      `⏱️ Tempo: ${dish.prepTime}\n` +
      `🔥 Calorias: ${dish.nutrition.calories} kcal | 🥩 Proteínas: ${dish.nutrition.protein}g | 🌾 Carbos: ${dish.nutrition.carbs}g | 🥑 Gorduras: ${dish.nutrition.fat}g | 🥦 Fibras: ${dish.nutrition.fiber}g\n` +
      `🥣 Porção: ${dish.portionSuggestion}\n\n` +
      `📝 *Ingredientes:*\n${dish.ingredients.map(i => `• ${i.amount} de ${i.name}`).join('\n')}\n\n` +
      `👨‍🍳 *Preparo:*\n${dish.instructions.map((step, idx) => `${idx + 1}. ${step}`).join('\n')}\n\n` +
      `💡 *Substituições:* ${dish.possibleSwaps.join('; ')}\n\n` +
      `Gerado pelo NutriAI Inteligente 💚`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: dish.name,
          text: shareText
        });
        return;
      } catch (e) {
        // Fallback to clipboard if share was cancelled or unsupported
      }
    }

    try {
      await navigator.clipboard.writeText(shareText);
      showToastMessage('Receita completa copiada para a área de transferência! 📋');
    } catch (e) {
      showToastMessage('Receita pronta para compartilhar!');
    }
  };

  const content = (
    <motion.div 
      initial={{ opacity: 0, y: 32 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="w-full space-y-6 animate-fade-in-up"
    >
      
      {/* 1. Header & Title Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-br from-emerald-500/10 via-teal-500/5 to-transparent p-6 sm:p-8 rounded-[32px] border border-emerald-500/20 backdrop-blur-md relative overflow-hidden">
        <div className="space-y-2 z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('quick_dishes_badge', 'Inteligência Culinária Instantânea')}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span>🍽️ {t('quick_dishes_title', 'Quick Dishes with AI')}</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
            {t('quick_dishes_desc', 'Select your goal to instantly receive 3 delicious, balanced suggestions with real high-definition gastronomic photos.')}
          </p>
        </div>

        <div className="flex items-center gap-2.5 z-10 shrink-0">
          {/* Modo de Ditado Toggle Button */}
          <button
            id="btn-toggle-dictation-mode"
            data-malu-voice-id="Aoede"
            onClick={() => {
              const next = !isVoiceActive;
              setIsVoiceActive(next);
              playSfx('tap');
              vibrate(20);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl font-bold text-xs sm:text-sm transition-all shadow-md select-none cursor-pointer ${
              isVoiceActive
                ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-emerald-500/30 ring-2 ring-emerald-400 animate-pulse'
                : 'bg-white/90 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
            }`}
            title="Ativar ou desativar a escuta contínua do microfone para comandos de voz durante o preparo"
          >
            {isVoiceActive ? <Mic className="w-4 h-4 text-white animate-bounce" /> : <MicOff className="w-4 h-4 text-slate-400" />}
            <span>{isVoiceActive ? 'Modo de Ditado: Ativo' : 'Modo de Ditado'}</span>
          </button>

          {isOpenAsModal && onCloseModal && (
            <button
              onClick={onCloseModal}
              className="p-2.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
              title="Fechar painel"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Dictation Mode Active Banner */}
      <AnimatePresence>
        {isVoiceActive && (
          <motion.div
            initial={{ opacity: 0, height: 0, y: -10 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -10 }}
            className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-emerald-500/15 border border-emerald-500/30 text-emerald-900 dark:text-emerald-200 text-xs sm:text-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm"
          >
            <div className="flex items-center gap-3">
              <span className="relative flex h-3.5 w-3.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500"></span>
              </span>
              <div>
                <p className="font-extrabold text-emerald-700 dark:text-emerald-300">
                  🎙️ Modo de Ditado Ativo (Escuta Contínua Ativada)
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Diga: <strong className="text-emerald-600 dark:text-emerald-400">"sugira algo saudável"</strong> para buscar receitas do seu perfil, ou <strong className="text-emerald-600 dark:text-emerald-400">"Próximo"</strong>, <strong className="text-emerald-600 dark:text-emerald-400">"Anterior"</strong>, <strong className="text-emerald-600 dark:text-emerald-400">"Repetir"</strong>.
                </p>
              </div>
            </div>
            <button
              data-malu-voice-id="Aoede"
              onClick={() => {
                setIsVoiceActive(false);
                playSfx('tap');
              }}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors shrink-0 cursor-pointer"
            >
              Desativar Ditado
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Objective Selection Pills / Compact Panel */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        
        {/* Option 1: Weight Loss */}
        <button
          id="btn-goal-weight-loss"
          onClick={() => handleSelectGoal('weight_loss')}
          disabled={isLoading}
          className={`relative flex items-center sm:flex-col sm:items-start p-4 sm:p-5 rounded-[24px] border text-left transition-all duration-300 ${
            selectedGoal === 'weight_loss'
              ? 'bg-gradient-to-br from-amber-500/15 via-orange-500/10 to-amber-500/5 border-orange-500 shadow-[0_8px_24px_rgba(249,115,22,0.15)] ring-2 ring-orange-500/30'
              : 'bg-white/80 dark:bg-[#131920] border-slate-200 dark:border-slate-800 hover:border-orange-500/40 hover:bg-orange-500/5'
          }`}
        >
          <div className="flex items-center justify-between w-full mb-1">
            <div className="flex items-center gap-2.5">
              <span className="p-2.5 rounded-xl bg-orange-500/10 text-orange-500">
                <Flame className="w-5 h-5" />
              </span>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">🔥 {t('goal_weight_loss', 'Quero Emagrecer')}</h3>
                <span className="text-xs text-orange-600 dark:text-orange-400 font-medium">{t('goal_weight_loss_sub', 'Saciedade & Fibras')}</span>
              </div>
            </div>
            {selectedGoal === 'weight_loss' && (
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500 animate-pulse hidden sm:block" />
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 hidden sm:block">
            {t('goal_weight_loss_desc', 'Opções leves (250-400 kcal) com alto volume e controle de calorias.')}
          </p>
        </button>

        {/* Option 2: Muscle Gain */}
        <button
          id="btn-goal-muscle-gain"
          onClick={() => handleSelectGoal('muscle_gain')}
          disabled={isLoading}
          className={`relative flex items-center sm:flex-col sm:items-start p-4 sm:p-5 rounded-[24px] border text-left transition-all duration-300 ${
            selectedGoal === 'muscle_gain'
              ? 'bg-gradient-to-br from-emerald-500/15 via-teal-500/10 to-emerald-500/5 border-emerald-500 shadow-[0_8px_24px_rgba(16,185,129,0.15)] ring-2 ring-emerald-500/30'
              : 'bg-white/80 dark:bg-[#131920] border-slate-200 dark:border-slate-800 hover:border-emerald-500/40 hover:bg-emerald-500/5'
          }`}
        >
          <div className="flex items-center justify-between w-full mb-1">
            <div className="flex items-center gap-2.5">
              <span className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-500">
                <Dumbbell className="w-5 h-5" />
              </span>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">💪 {t('goal_muscle_gain', 'Ganhar Massa')}</h3>
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{t('goal_muscle_gain_sub', 'Alta Proteína (35g+)')}</span>
              </div>
            </div>
            {selectedGoal === 'muscle_gain' && (
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse hidden sm:block" />
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 hidden sm:block">
            {t('goal_muscle_gain_desc', 'Densidade proteica e energia para recuperação e hipertrofia.')}
          </p>
        </button>

        {/* Option 3: Quick Fit Snacks */}
        <button
          id="btn-goal-quick-snack"
          onClick={() => handleSelectGoal('quick_fit_snack')}
          disabled={isLoading}
          className={`relative flex items-center sm:flex-col sm:items-start p-4 sm:p-5 rounded-[24px] border text-left transition-all duration-300 ${
            selectedGoal === 'quick_fit_snack'
              ? 'bg-gradient-to-br from-cyan-500/15 via-blue-500/10 to-cyan-500/5 border-cyan-500 shadow-[0_8px_24px_rgba(6,182,212,0.15)] ring-2 ring-cyan-500/30'
              : 'bg-white/80 dark:bg-[#131920] border-slate-200 dark:border-slate-800 hover:border-cyan-500/40 hover:bg-cyan-500/5'
          }`}
        >
          <div className="flex items-center justify-between w-full mb-1">
            <div className="flex items-center gap-2.5">
              <span className="p-2.5 rounded-xl bg-cyan-500/10 text-cyan-500">
                <Zap className="w-5 h-5" />
              </span>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">⚡ {t('goal_quick_fit', 'Lanches Rápidos')}</h3>
                <span className="text-xs text-cyan-600 dark:text-cyan-400 font-medium">{t('goal_quick_fit_sub', 'Preparo em 5-15 min')}</span>
              </div>
            </div>
            {selectedGoal === 'quick_fit_snack' && (
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 animate-pulse hidden sm:block" />
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 hidden sm:block">
            {t('goal_quick_fit_desc', 'Praticidade expressa com ingredientes simples e montagem rápida.')}
          </p>
        </button>

      </div>

      {/* 3. Loading Indicator State */}
      {isLoading && (
        <div className="flex flex-col items-center justify-center p-12 sm:p-16 rounded-[32px] bg-white/70 dark:bg-[#121820]/90 border border-slate-200/80 dark:border-slate-800 backdrop-blur-md text-center space-y-4">
          <div className="relative">
            <div className="w-16 h-16 rounded-full border-4 border-emerald-500/20 border-t-emerald-500 animate-spin" />
            <ChefHat className="w-7 h-7 text-emerald-500 absolute inset-0 m-auto animate-pulse" />
          </div>
          <div className="space-y-1">
            <h4 className="text-lg font-bold text-slate-900 dark:text-white">
              {t('generating_dishes', 'Preparando suas 3 opções ideais...')}
            </h4>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md">
              A IA está calibrando calorias, proteínas, fibras e selecionando fotografias gastronômicas de alta definição.
            </p>
          </div>
        </div>
      )}

      {/* 4. The 3 Dishes Cards Grid */}
      {!isLoading && dishes.length > 0 && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                3 Opções Geradas Sob Medida
              </span>
            </div>
            
            <div className="flex items-center gap-2">
              {/* Quick Regenerate Button */}
              <button
                id="btn-regenerate-quick-dishes-top"
                onClick={() => handleGenerate(selectedGoal)}
                disabled={isLoading || !isGenerateMoreEnabled}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all shadow-sm group ${
                  !isGenerateMoreEnabled 
                    ? 'bg-slate-200 text-slate-400 dark:bg-slate-800 dark:text-slate-600 cursor-not-allowed'
                    : 'bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500 hover:text-white dark:hover:bg-emerald-600 text-slate-700 dark:text-slate-300 cursor-pointer'
                }`}
                title={!isGenerateMoreEnabled ? 'Desabilitado no Firestore' : undefined}
              >
                <RotateCw className="w-3.5 h-3.5 group-hover:rotate-180 transition-transform duration-500" />
                <span>{t('regenerate_suggestions', 'Gerar Outras 3')}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {dishes.map((dish, idx) => {
              const isFav = favoriteIds[dish.id] || favoriteIds[dish.name];
              const isRegistered = registeredMeals[dish.id] || registeredMeals[dish.name];
              const isCardRecipeOpen = activeRecipeCardId === dish.id;

              return (
                <motion.div
                  key={dish.id}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: idx * 0.1 }}
                  className="relative flex flex-col bg-white dark:bg-[#131920] rounded-[28px] border border-slate-200/80 dark:border-slate-800/80 shadow-md hover:shadow-xl hover:border-emerald-500/40 transition-all duration-300 overflow-hidden group"
                >
                  {/* Photo Header */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <motion.div
                      whileHover={{ scale: 1.08 }}
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      className="w-full h-full"
                    >
                      <img 
                        src={dish.image || DEFAULT_FALLBACK_IMAGE} 
                        alt={dish.name}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (target.src !== DEFAULT_FALLBACK_IMAGE) {
                            target.src = DEFAULT_FALLBACK_IMAGE;
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                    </motion.div>
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent pointer-events-none" />

                    {/* Option Tag Badge */}
                    <div className="absolute top-3 left-3 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-xs font-bold text-white border border-white/20 shadow-sm flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>OPÇÃO {idx + 1}</span>
                    </div>

                    {/* Quick Prep Badge (< 15 min) */}
                    {parsePrepTime(dish.prepTime) < 15 && (
                      <div className="absolute top-3 right-14 px-2.5 py-1 rounded-full bg-amber-500/90 text-white text-[11px] font-extrabold shadow-md flex items-center gap-1 backdrop-blur-md animate-pulse">
                        <Zap className="w-3 h-3 fill-current" />
                        <span>⚡ Rápido &lt;15m</span>
                      </div>
                    )}

                    {/* Favorite Button on Image */}
                    <motion.button
                      whileTap={{ scale: 0.8 }}
                      whileHover={{ scale: 1.1 }}
                      onClick={() => handleToggleFavorite(dish)}
                      className={`absolute top-3 right-3 p-2.5 rounded-full backdrop-blur-md transition-all cursor-pointer ${
                        isFav 
                          ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/40' 
                          : 'bg-black/50 text-white hover:bg-rose-500 hover:text-white border border-white/20'
                      }`}
                      title={isFav ? "Remover dos favoritos" : "Salvar receita nos favoritos"}
                    >
                      <motion.div
                        animate={isFav ? { scale: [1, 1.4, 1], rotate: [0, -15, 15, 0] } : { scale: 1 }}
                        transition={{ duration: 0.4, type: 'spring', stiffness: 400 }}
                      >
                        <Heart className={`w-4 h-4 ${isFav ? 'fill-current text-white' : ''}`} />
                      </motion.div>
                    </motion.button>

                    {/* Bottom overlay: Prep time and Calories */}
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-white font-semibold">
                      <span className="flex items-center gap-1 bg-black/40 px-2.5 py-1 rounded-lg backdrop-blur-md">
                        <Clock className="w-3.5 h-3.5 text-emerald-400" />
                        {dish.prepTime}
                      </span>
                      <span className="flex items-center gap-1 bg-black/40 px-2.5 py-1 rounded-lg backdrop-blur-md">
                        <Flame className="w-3.5 h-3.5 text-orange-400" />
                        {dish.nutrition.calories} kcal
                      </span>
                    </div>
                  </div>

                  {/* Card Content Body */}
                  <div className="flex-1 p-5 flex flex-col justify-between space-y-4">
                    <div className="space-y-2">
                      <h3 className="font-extrabold text-slate-900 dark:text-white text-lg line-clamp-2 leading-tight group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                        {dish.name}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {dish.description}
                      </p>
                    </div>

                    {/* Macro Nutrition Badges */}
                    <div className="grid grid-cols-4 gap-1.5 text-center bg-slate-50 dark:bg-[#1A222C] p-2.5 rounded-2xl border border-slate-100 dark:border-slate-800/60 text-xs">
                      <div className="flex flex-col">
                        <span className="text-[10px] text-slate-400 uppercase font-semibold">Prot</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">{dish.nutrition.protein}g</span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[10px] text-slate-400 uppercase font-semibold">Carb</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">{dish.nutrition.carbs}g</span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[10px] text-slate-400 uppercase font-semibold">Gord</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">{dish.nutrition.fat}g</span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[10px] text-slate-400 uppercase font-semibold">Fibra</span>
                        <span className="font-bold text-teal-600 dark:text-teal-400">{dish.nutrition.fiber}g</span>
                      </div>
                    </div>

                    {/* Portion Suggestion tag */}
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 bg-emerald-500/5 dark:bg-emerald-500/10 px-2.5 py-1 rounded-xl border border-emerald-500/10">
                      <Scale className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                      <span className="truncate"><strong>Porção:</strong> {dish.portionSuggestion}</span>
                    </div>

                    {/* Card Actions Footer */}
                    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {/* Database Registration Button */}
                      <button
                        onClick={() => handleRegisterMeal(dish)}
                        disabled={!isRegisterMealEnabled}
                        title={!isRegisterMealEnabled ? 'Desabilitado no Firestore' : undefined}
                        className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all select-none active:scale-95 ${
                          !isRegisterMealEnabled
                            ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-300 dark:border-slate-700'
                            : isRegistered
                            ? 'bg-emerald-600 text-white shadow-emerald-600/25 cursor-pointer'
                            : 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 cursor-pointer'
                        }`}
                      >
                        {isRegistered ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 text-white" />
                            <span>Almoço Registrado no Banco!</span>
                          </>
                        ) : (
                          <>
                            <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            <span>Registrar Almoço no Banco (+30 XP)</span>
                          </>
                        )}
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => {
                            setActiveRecipeCardId(dish.id);
                            playSfx('tap');
                            vibrate(15);
                          }}
                          className="w-full py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/20 hover:shadow-emerald-500/30 transition-all cursor-pointer select-none active:scale-95"
                        >
                          <Utensils className="w-3.5 h-3.5" />
                          <span>{t('view_recipe', 'Ver Receita')}</span>
                        </button>

                        <button
                          onClick={() => handleToggleFavorite(dish)}
                          disabled={!isFavoriteEnabled}
                          title={!isFavoriteEnabled ? 'Desabilitado no Firestore' : undefined}
                          className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 border transition-all ${
                            !isFavoriteEnabled
                              ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border-transparent'
                              : isFav
                              ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400 cursor-pointer'
                              : 'bg-slate-100 dark:bg-slate-800 border-transparent hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-rose-500 text-rose-500' : ''}`} />
                          <span>{isFav ? t('saved', 'Salvo') : t('favorite', 'Favoritar')}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* IN-CARD RECIPE DIRECT OVERLAY - Appears right in front of the generated dish card */}
                  <AnimatePresence>
                    {isCardRecipeOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: '100%' }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: '100%' }}
                        transition={{ type: 'spring', damping: 26, stiffness: 280 }}
                        className="absolute inset-0 z-30 bg-white/95 dark:bg-[#11171E]/95 backdrop-blur-md flex flex-col p-4 sm:p-5 overflow-y-auto"
                      >
                        {/* Overlay Header */}
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/80 shrink-0">
                          <div className="flex items-center gap-2">
                            <div className="p-1.5 bg-emerald-500/10 rounded-lg text-emerald-600 dark:text-emerald-400">
                              <ChefHat className="w-4 h-4" />
                            </div>
                            <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                              {t('recipe_full', 'Receita Completa')}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleShareDish(dish)}
                              className="p-1.5 rounded-full bg-teal-500/10 hover:bg-teal-500/20 text-teal-600 dark:text-teal-400 transition-colors cursor-pointer flex items-center gap-1 text-xs font-bold px-2.5"
                              title="Copiar texto formatado da receita para colar em outros aplicativos"
                              id={`btn-copy-overlay-${dish.id}`}
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Copiar Texto</span>
                            </button>
                            <PrintRecipe
                              recipe={dish}
                              variant="icon"
                              className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                              title="Imprimir Receita Limpa"
                              id={`btn-print-overlay-${dish.id}`}
                            />
                            <ExportRecipePdfButton
                              recipe={dish}
                              variant="icon"
                              className="p-1.5 rounded-full bg-teal-500/10 hover:bg-teal-500/20 text-teal-600 dark:text-teal-400 border-transparent"
                              id={`btn-export-pdf-overlay-${dish.id}`}
                              testId={`quickdish-overlay-export-pdf-${dish.id}`}
                            />
                            <button
                              onClick={() => {
                                setActiveRecipeCardId(null);
                                playSfx('tap');
                              }}
                              className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                              title="Fechar Receita do Prato"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Overlay Content */}
                        <div className="space-y-4 pt-3 flex-1">
                          <h4 className="font-extrabold text-slate-900 dark:text-white text-base leading-tight">
                            {dish.name}
                          </h4>

                          {/* Quick Macros & Time */}
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            <span className="px-2 py-1 rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center gap-1">
                              <Flame className="w-3 h-3" /> {dish.nutrition.calories} kcal
                            </span>
                            <span className="px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                              <Sparkles className="w-3 h-3" /> {dish.nutrition.protein}g prot
                            </span>
                            <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center gap-1">
                              <Clock className="w-3 h-3 text-emerald-500" /> {dish.prepTime}
                            </span>
                          </div>

                          {/* Ingredients List */}
                          <div className="space-y-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <Utensils className="w-3.5 h-3.5 text-emerald-500" />
                              Ingredientes:
                            </span>
                            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                              {dish.ingredients.map((ing, iIdx) => {
                                const ingKey = `${dish.id}-card-ing-${iIdx}`;
                                const isChecked = !!checkedIngredients[ingKey];
                                return (
                                  <button
                                    key={iIdx}
                                    type="button"
                                    onClick={() => {
                                      setCheckedIngredients(prev => ({
                                        ...prev,
                                        [ingKey]: !isChecked
                                      }));
                                      playSfx('tap');
                                    }}
                                    className={`w-full flex items-center gap-2 p-2 rounded-xl text-left text-xs transition-all border ${
                                      isChecked
                                        ? 'bg-emerald-500/10 border-emerald-500/30 text-slate-400 line-through'
                                        : 'bg-slate-50 dark:bg-[#18212C] border-slate-100 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                                    }`}
                                  >
                                    <div className={`w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 ${
                                      isChecked ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 dark:border-slate-600'
                                    }`}>
                                      {isChecked && <Check className="w-3 h-3" />}
                                    </div>
                                    <span className="truncate">
                                      <strong className="text-emerald-600 dark:text-emerald-400">{ing.amount}</strong> {ing.name}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Preparation Steps */}
                          <div className="space-y-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <ChefHat className="w-3.5 h-3.5 text-emerald-500" />
                              Modo de Preparo:
                            </span>
                            <div className="space-y-2">
                              {dish.instructions.map((step, sIdx) => (
                                <div key={sIdx} className="flex flex-col items-start gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#18212C] border border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                                  <div className="flex items-start gap-2.5 w-full">
                                    <span className="shrink-0 w-5 h-5 rounded-full bg-emerald-500 text-white font-bold text-xs flex items-center justify-center mt-0.5">
                                      {sIdx + 1}
                                    </span>
                                    <p className="leading-relaxed flex-1 text-xs sm:text-sm font-medium">{step}</p>
                                  </div>
                                  <RecipeStepTimer stepText={step} stepIndex={sIdx} recipeName={dish.name} />
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Action Buttons inside Card */}
                        <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 shrink-0 mt-3">
                          <button
                            onClick={() => handleRegisterMeal(dish)}
                            disabled={!isRegisterMealEnabled}
                            title={!isRegisterMealEnabled ? 'Desabilitado no Firestore' : undefined}
                            className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all select-none active:scale-95 ${
                              !isRegisterMealEnabled
                                ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-300 dark:border-slate-700'
                                : isRegistered
                                ? 'bg-emerald-600 text-white shadow-emerald-600/25 cursor-pointer'
                                : 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-emerald-500/20 cursor-pointer'
                            }`}
                          >
                            <Database className="w-4 h-4 text-white" />
                            <span>{isRegistered ? 'Almoço Gravado no Banco de Dados!' : 'Registrar Refeição no Banco (+30 XP)'}</span>
                          </button>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              onClick={() => handleAddAllToShoppingList(dish)}
                              disabled={!isShoppingListEnabled}
                              title={!isShoppingListEnabled ? 'Desabilitado no Firestore' : undefined}
                              className={`py-2.5 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 ${
                                !isShoppingListEnabled
                                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                                  : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                              }`}
                            >
                              <ShoppingCart className="w-3.5 h-3.5" />
                              <span>Comprar</span>
                            </button>

                            <button
                              onClick={() => {
                                setSelectedDishForModal(dish);
                                playSfx('tap');
                              }}
                              className="py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer active:scale-95"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Expandir</span>
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </div>

          {/* 5. Bottom "GERAR OUTRAS 3" Big CTA */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4">
            <button
              id="btn-regenerate-quick-dishes-bottom"
              onClick={() => handleGenerate(selectedGoal)}
              disabled={isLoading || !isGenerateMoreEnabled}
              title={!isGenerateMoreEnabled ? 'Desabilitado no Firestore' : undefined}
              className={`w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-2xl font-extrabold text-sm sm:text-base shadow-lg transition-all ${
                !isGenerateMoreEnabled
                  ? 'bg-slate-300 dark:bg-slate-800 text-slate-500 dark:text-slate-500 cursor-not-allowed shadow-none'
                  : 'bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-emerald-500/25 hover:shadow-emerald-500/40 hover:scale-[1.02] active:scale-[0.98] cursor-pointer'
              }`}
            >
              <RotateCw className="w-5 h-5 animate-spin-slow" />
              <span>GERAR OUTRAS 3 OPÇÕES</span>
            </button>
          </div>
        </div>
      )}

      {/* 6. Medical / Nutritional Safety Note */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#11171E] border border-slate-200/60 dark:border-slate-800/80 text-slate-500 dark:text-slate-400 text-xs flex items-start gap-2.5">
        <Info className="w-4 h-4 text-emerald-500 flex-shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Segurança & Precisão NutriAI:</strong> Os valores nutricionais exibidos são estimativas baseadas nos ingredientes cadastrados. Alergias e restrições informadas no seu perfil são respeitadas rigorosamente pela IA culinária. Sempre consulte seu nutricionista ou médico.
        </p>
      </div>

      {/* 7. Detailed Recipe Modal ("VER RECEITA") */}
      <AnimatePresence>
        {selectedDishForModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-300">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#131920] rounded-[32px] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 sm:p-8 space-y-6"
            >
              {/* Modal Top Actions: Voice Dictation & Close Button */}
              <div className="absolute top-5 right-5 z-20 flex items-center gap-2">
                <button
                  id="btn-toggle-modal-dictation"
                  data-malu-voice-id="Aoede"
                  onClick={() => {
                    const next = !isVoiceActive;
                    setIsVoiceActive(next);
                    playSfx('tap');
                    vibrate(15);
                  }}
                  className={`px-3.5 py-2 rounded-full font-extrabold text-xs flex items-center gap-1.5 transition-all shadow-lg backdrop-blur-md cursor-pointer select-none ${
                    isVoiceActive
                      ? 'bg-emerald-500 text-white shadow-emerald-500/40 ring-2 ring-emerald-300 animate-pulse'
                      : 'bg-black/60 hover:bg-black/80 text-white border border-white/20'
                  }`}
                  title={isVoiceActive ? "Desativar Modo de Ditado" : "Ativar Modo de Ditado para ouvir os passos"}
                >
                  {isVoiceActive ? <Mic className="w-4 h-4 text-white animate-bounce" /> : <MicOff className="w-4 h-4 text-slate-300" />}
                  <span>{isVoiceActive ? 'Ditado Ativo' : 'Modo Ditado'}</span>
                </button>

                <button
                  onClick={() => {
                    setSelectedDishForModal(null);
                    playSfx('tap');
                  }}
                  className="p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white transition-all shadow-md cursor-pointer"
                  title="Fechar receita"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Photo Banner Header */}
              <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden shadow-inner">
                <img 
                  src={selectedDishForModal.image || DEFAULT_FALLBACK_IMAGE} 
                  alt={selectedDishForModal.name}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (target.src !== DEFAULT_FALLBACK_IMAGE) {
                      target.src = DEFAULT_FALLBACK_IMAGE;
                    }
                  }}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 text-white space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/80 backdrop-blur-md text-xs font-bold">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{selectedDishForModal.categoryLabel}</span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black">{selectedDishForModal.name}</h2>
                </div>
              </div>

              {/* Macro Bar Overview */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-slate-50 dark:bg-[#1A222C] p-4 rounded-2xl border border-slate-100 dark:border-slate-800 text-center">
                <div>
                  <span className="text-xs text-slate-400 uppercase font-semibold">Calorias</span>
                  <p className="text-lg font-black text-orange-500">{selectedDishForModal.nutrition.calories} kcal</p>
                </div>
                <div>
                  <span className="text-xs text-slate-400 uppercase font-semibold">Proteínas</span>
                  <p className="text-lg font-black text-emerald-500">{selectedDishForModal.nutrition.protein}g</p>
                </div>
                <div>
                  <span className="text-xs text-slate-400 uppercase font-semibold">Carboidratos</span>
                  <p className="text-lg font-black text-slate-800 dark:text-slate-100">{selectedDishForModal.nutrition.carbs}g</p>
                </div>
                <div>
                  <span className="text-xs text-slate-400 uppercase font-semibold">Gorduras</span>
                  <p className="text-lg font-black text-slate-800 dark:text-slate-100">{selectedDishForModal.nutrition.fat}g</p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <span className="text-xs text-slate-400 uppercase font-semibold">Fibras</span>
                  <p className="text-lg font-black text-teal-500">{selectedDishForModal.nutrition.fiber}g</p>
                </div>
              </div>

              <RecipeNutritionBreakdown
                nutrition={selectedDishForModal.nutrition}
                mealName={selectedDishForModal.name}
                compact
                testIdPrefix="quickdish-modal"
              />

              <RecipePlatePortionGuide
                profile={profile}
                nutrition={selectedDishForModal.nutrition}
                mealName={selectedDishForModal.name}
                compact
                testIdPrefix="quickdish-modal"
              />

              {/* Time and Portion details */}
              <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl">
                  <Clock className="w-4 h-4 text-emerald-500" />
                  <span><strong>Tempo de Preparo:</strong> {selectedDishForModal.prepTime}</span>
                </div>
                <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl">
                  <Scale className="w-4 h-4 text-emerald-500" />
                  <span><strong>Porção recomendada:</strong> {selectedDishForModal.portionSuggestion}</span>
                </div>
              </div>

              {/* Ingredients List */}
              <div className="space-y-3">
                <h4 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Utensils className="w-4 h-4 text-emerald-500" />
                  <span>Ingredientes (com quantidades)</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selectedDishForModal.ingredients.map((ing, idx) => {
                    const ingKey = `${selectedDishForModal.id}-ing-${idx}`;
                    const isChecked = !!checkedIngredients[ingKey];

                    return (
                      <button
                        key={idx}
                        onClick={() => {
                          setCheckedIngredients(prev => ({
                            ...prev,
                            [ingKey]: !isChecked
                          }));
                          playSfx('tap');
                        }}
                        className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                          isChecked
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-slate-400 line-through'
                            : 'bg-slate-50 dark:bg-[#1A222C] border-slate-100 dark:border-slate-800/80 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <div className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all ${
                          isChecked ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 dark:border-slate-600'
                        }`}>
                          {isChecked && <Check className="w-3.5 h-3.5" />}
                        </div>
                        <div className="text-xs">
                          <strong className="text-emerald-600 dark:text-emerald-400">{ing.amount}</strong> {ing.name}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Preparation Steps */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <ChefHat className="w-4 h-4 text-emerald-500" />
                    <span>Modo de Preparo Passo a Passo</span>
                  </h4>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">
                    {modalVisibleSteps} de {selectedDishForModal.instructions.length}
                  </span>
                </div>

                {/* Staggered Animated Steps List */}
                <motion.div 
                  key={`quick_steps_${modalVisibleSteps}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ staggerChildren: 0.1 }}
                  className="space-y-2.5"
                >
                  {selectedDishForModal.instructions.slice(0, modalVisibleSteps).map((step, idx) => (
                    <motion.div 
                      key={idx} 
                      initial={{ opacity: 0, y: 16, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ type: 'spring', damping: 22, stiffness: 280 }}
                      className={`flex items-start gap-3 p-3.5 rounded-2xl border text-xs sm:text-sm text-slate-700 dark:text-slate-300 transition-all ${
                        idx === modalVisibleSteps - 1 
                          ? 'bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-500/40 shadow-sm' 
                          : 'bg-slate-50 dark:bg-[#1A222C] border-slate-100 dark:border-slate-800'
                      }`}
                    >
                      <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-500 text-white font-black text-xs flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <p className="leading-relaxed pt-0.5 flex-1">{step}</p>
                    </motion.div>
                  ))}
                </motion.div>

                {/* Next Step Controls */}
                <div className="flex items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (modalVisibleSteps > 1) {
                        setModalVisibleSteps(prev => prev - 1);
                        playSfx('tap');
                      }
                    }}
                    disabled={modalVisibleSteps <= 1}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Anterior</span>
                  </button>

                  {modalVisibleSteps < selectedDishForModal.instructions.length ? (
                    <button
                      type="button"
                      data-malu-voice-id="Aoede"
                      onClick={() => {
                        const nextStep = modalVisibleSteps + 1;
                        setModalVisibleSteps(nextStep);
                        playSfx('tap');
                        vibrate(12);

                        // Trigger confetti if final step reached
                        if (nextStep === selectedDishForModal.instructions.length) {
                          try {
                            confetti({
                              particleCount: 100,
                              spread: 70,
                              origin: { y: 0.6 }
                            });
                          } catch (e) {}
                          playSfx('success');
                          speak("Parabéns! Você concluiu todas as etapas da receita com sucesso!", { lang: resolveAutoLocale(), voice: 'Aoede' });
                        }
                      }}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white shadow-md shadow-emerald-500/20 active:scale-95 transition-all cursor-pointer"
                    >
                      <span>Próximo Passo ({modalVisibleSteps + 1}/{selectedDishForModal.instructions.length})</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <span className="text-xs font-bold text-emerald-500 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Todas as etapas prontas!</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Possible Smart Swaps */}
              {selectedDishForModal.possibleSwaps && selectedDishForModal.possibleSwaps.length > 0 && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs space-y-1.5">
                  <span className="font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <Leaf className="w-4 h-4" />
                    <span>Substituições Possíveis & Dicas do Chef</span>
                  </span>
                  <ul className="list-disc list-inside text-slate-700 dark:text-slate-300 space-y-1">
                    {selectedDishForModal.possibleSwaps.map((swap, idx) => (
                      <li key={idx}>{swap}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Mandatory Action Buttons */}
              <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                {/* 0. Register Meal in Database */}
                <button
                  onClick={() => handleRegisterMeal(selectedDishForModal)}
                  disabled={!isRegisterMealEnabled}
                  title={!isRegisterMealEnabled ? 'Desabilitado no Firestore' : undefined}
                  className={`w-full py-3.5 px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all active:scale-95 ${
                    !isRegisterMealEnabled
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed shadow-none border border-slate-300 dark:border-slate-700'
                      : registeredMeals[selectedDishForModal.id] || registeredMeals[selectedDishForModal.name]
                      ? 'bg-emerald-600 text-white shadow-emerald-600/25 cursor-pointer'
                      : 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-emerald-500/20 cursor-pointer'
                  }`}
                >
                  <Database className="w-4 h-4 text-white" />
                  <span>
                    {registeredMeals[selectedDishForModal.id] || registeredMeals[selectedDishForModal.name]
                      ? 'Refeição Gravada com Sucesso no Banco de Dados!'
                      : 'Registrar Refeição no Banco de Dados (+30 XP)'}
                  </span>
                </button>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {/* 1. Add to Shopping List */}
                  <button
                    onClick={() => handleAddAllToShoppingList(selectedDishForModal)}
                    disabled={!isShoppingListEnabled}
                    title={!isShoppingListEnabled ? 'Desabilitado no Firestore' : undefined}
                    className={`py-3 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95 ${
                      !isShoppingListEnabled
                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed shadow-none'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20 cursor-pointer'
                    }`}
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>Salvar Lista</span>
                  </button>

                  {/* 2. Toggle Favorite */}
                  <button
                    onClick={() => handleToggleFavorite(selectedDishForModal)}
                    disabled={!isFavoriteEnabled}
                    title={!isFavoriteEnabled ? 'Desabilitado no Firestore' : undefined}
                    className={`py-3 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 border transition-all active:scale-95 ${
                      !isFavoriteEnabled
                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border-transparent'
                        : favoriteIds[selectedDishForModal.id] || favoriteIds[selectedDishForModal.name]
                        ? 'bg-rose-500 text-white border-rose-500 shadow-md shadow-rose-500/20 cursor-pointer'
                        : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 cursor-pointer'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${favoriteIds[selectedDishForModal.id] || favoriteIds[selectedDishForModal.name] ? 'fill-current' : ''}`} />
                    <span>{favoriteIds[selectedDishForModal.id] || favoriteIds[selectedDishForModal.name] ? 'Favoritado' : 'Favoritar'}</span>
                  </button>

                  {/* 3. Share Dish */}
                  <button
                    onClick={() => handleShareDish(selectedDishForModal)}
                    className="py-3 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-all active:scale-95 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Compartilhar</span>
                  </button>

                  {/* 4. Print Dish */}
                  <PrintRecipe
                    recipe={selectedDishForModal}
                    variant="custom"
                    className="py-3 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-all active:scale-95 cursor-pointer"
                    title="Imprimir receita do prato para cozinhar"
                    id={`btn-print-dish-${selectedDishForModal.id}`}
                    label="Imprimir"
                  />

                  {/* 5. Export Dish PDF */}
                  <ExportRecipePdfButton
                    recipe={selectedDishForModal}
                    variant="custom"
                    className="py-3 px-3 rounded-xl bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/50 dark:hover:bg-teal-900/60 text-teal-700 dark:text-teal-300 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 border border-teal-200 dark:border-teal-800/70 transition-all active:scale-95 cursor-pointer"
                    id={`btn-export-pdf-dish-${selectedDishForModal.id}`}
                    testId="quickdish-modal-export-pdf-btn"
                    label="PDF"
                  />
                </div>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Toast Notifications */}
      <AnimatePresence>
        {copySuccessToast && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-2xl bg-slate-900 text-white text-xs font-semibold shadow-2xl border border-slate-700 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>{copySuccessToast}</span>
          </motion.div>
        )}
        {addedToCartToast && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-6 left-6 z-50 px-4 py-3 rounded-2xl bg-emerald-600 text-white text-xs font-semibold shadow-2xl border border-emerald-500 flex items-center gap-2"
          >
            <ShoppingCart className="w-4 h-4 text-white" />
            <span>{addedToCartToast}</span>
          </motion.div>
        )}
      </AnimatePresence>

    </motion.div>
  );

  if (isOpenAsModal) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-md overflow-y-auto">
        <motion.div 
          initial={{ opacity: 0, y: 36, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.98 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-5xl bg-[#0F141A] rounded-[36px] border border-emerald-500/30 p-4 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.6)] my-auto max-h-[95vh] overflow-y-auto animate-fade-in-up"
        >
          {content}
        </motion.div>
      </div>
    );
  }

  return content;
}
