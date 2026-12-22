import { safeGet, safeSet, safeRemove } from "../lib/storage";
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Brain, Sparkles, TrendingUp, Zap, ChevronRight, Activity, Calendar, 
  CheckCircle2, AlertCircle, Volume2, Plus, Target, PieChart as pieChartIcon, 
  RefreshCw, Dumbbell, Utensils, Star, ActivitySquare, ArrowUpRight, Loader2,
  Coffee, Apple, Moon, Clock, Flame, Check, X, RotateCcw, Mic
} from 'lucide-react';
import { UserProfile, IntakeLog, Recipe, NutritionInfo, MasterPlanStrategy, AdaptiveInsight, WorkoutLog } from '../types';
import { adjustMealPlan, generateAdaptiveInsight, generateMasterStrategy, generateBehavioralIntervention, BehavioralIntervention } from '../lib/gemini';
import { speak } from '../lib/speech';
import { playSfx, vibrate } from '../lib/sensory';
import { PersonalizationWizard } from './PersonalizationWizard';
import { db } from '../lib/firebase';
import { collection, addDoc, query, where, orderBy, limit, getDocs, onSnapshot, serverTimestamp } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firebaseUtils';
import { useAuth } from '../contexts/AuthContext';
import { resolveUnifiedDailyGoals, buildLocalFallbackMasterPlan } from '../lib/nutritionGoals';
import { sanitizeMaluAvatarUrl } from '../lib/maluAvatar';
import { useLanguage } from '../contexts/LanguageContext';
import { localizeGoal, localizeBodyType, localizeMetabolism } from '../lib/i18nHelpers';

interface AdaptiveCoachProps {
  profile: UserProfile | null;
  onUpdateProfile: (profile: UserProfile) => void;
  onUpdatePlan: (day: string, mealName: string, recipeId: string | null, recipeObj?: Recipe) => void;
}

export const AdaptiveCoach: React.FC<AdaptiveCoachProps> = ({ profile, onUpdateProfile, onUpdatePlan }) => {
  const { user } = useAuth();
  const { language } = useLanguage();
  const isEn = (language || '').toLowerCase().startsWith('en');
  const [insight, setInsight] = useState<string>('');
  const [adaptiveInsight, setAdaptiveInsight] = useState<AdaptiveInsight | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMeal, setLoadingMeal] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false); const [voiceError, setVoiceError] = useState<string | null>(null);
  const [suggestedMeal, setSuggestedMeal] = useState<{ type: string; recipe: Omit<Recipe, 'id'> } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [behavioralIntervention, setBehavioralIntervention] = useState<BehavioralIntervention | null>(null);
  const [isCoachListening, setIsCoachListening] = useState(false);
  const [coachVoiceQuery, setCoachVoiceQuery] = useState('');
  const [actionableTasks, setActionableTasks] = useState<Array<{ id: string; title: string; category: string; completed: boolean; xp: number; description: string }>>([
    { id: '1', title: 'Hidratação Ativa (500ml de Água)', category: 'Hidratação', completed: false, xp: 30, description: 'Beba 500ml de água para manter o metabolismo acelerado.' },
    { id: '2', title: 'Ajuste Proteico Pós-Treino', category: 'Nutrição', completed: false, xp: 40, description: 'Garanta 30g de proteína de alto valor biológico.' },
    { id: '3', title: 'Caminhada Circadiana (15 min)', category: 'Atividade', completed: false, xp: 35, description: 'Caminhada leve para estabilizar a insulina e relaxar.' },
    { id: '4', title: 'Desconexão Noturna às 22h', category: 'Descanso', completed: false, xp: 30, description: 'Evite telas azuis 1h antes de dormir para pico de melatonina.' }
  ]);
  const [coachActionError, setCoachActionError] = useState<string | null>(null);
  const [lastFailedMeal, setLastFailedMeal] = useState<'Café da Manhã' | 'Almoço' | 'Lanche' | 'Jantar' | null>(null);

  const handleStartCoachMic = () => {
    playSfx('pop');
    vibrate(25);
    setIsCoachListening(true);
    setCoachVoiceQuery('');
    
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      try {
        const recognition = new SpeechRecognition();
        recognition.lang = ((typeof localStorage !== 'undefined' ? localStorage.getItem('nutriai_language') : null) || 'pt-BR').toLowerCase().startsWith('en') ? 'en-US' : 'pt-BR';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        recognition.onresult = (event: any) => {
          const speechText = event.results[0][0].transcript;
          setCoachVoiceQuery(speechText);
          handleMaluCoachReply(speechText);
          setIsCoachListening(false);
        };
        recognition.onerror = () => {
          playSfx('error');
          vibrate([60, 40, 60]);
          setIsCoachListening(false);
          simulateCoachVoiceInput();
        };
        recognition.onend = () => {
          setIsCoachListening(false);
        };
        recognition.start();
        return;
      } catch (e) {
        playSfx('error');
        vibrate([60, 40, 60]);
      }
    }
    
    setTimeout(() => {
      simulateCoachVoiceInput();
    }, 2500);
  };

  const simulateCoachVoiceInput = () => {
    const simulatedQueries = isEn
      ? [
          "Malu, I'm feeling very hungry at night, what should I adjust?",
          "How can I improve lean muscle gain without gaining fat?",
          "What's the best strategy on days when I can't make it to the gym?"
        ]
      : [
          "Malu, estou sentindo muita fome à noite, o que devo ajustar?",
          "Como posso melhorar meu ganho de massa magra sem ganhar gordura?",
          "Qual a melhor estratégia para os dias em que não consigo treinar na academia?"
        ];
    const q = simulatedQueries[Math.floor(Math.random() * simulatedQueries.length)];
    setCoachVoiceQuery(q);
    handleMaluCoachReply(q);
    setIsCoachListening(false);
  };

  const handleMaluCoachReply = async (userText: string) => {
    playSfx('success');
    vibrate([30, 50, 30]);
    const replyText = isEn
      ? `I understood your question about "${userText}". As your nutritionist Chef Malu, I prepared practical recommendations and tasks to optimize your results today!`
      : `Entendi sua dúvida sobre "${userText}". Como sua nutricionista Chef Malu, preparei recomendações e tarefas práticas para otimizar seus resultados hoje!`;
    setInsight(replyText);
    await speak(replyText, { voice: 'Aoede', lang: isEn ? 'en-US' : 'pt-BR' });
    
    const newTask = {
      id: crypto.randomUUID(),
      title: isEn ? `Custom Adjustment: ${userText.slice(0, 30)}...` : `Ajuste Personalizado: ${userText.slice(0, 30)}...`,
      category: isEn ? 'AI Coach' : 'Coach IA',
      completed: false,
      xp: 50,
      description: isEn ? 'Exclusive recommendation generated by voice by Chef Malu.' : 'Recomendação exclusiva gerada por voz pela Chef Malu.'
    };
    setActionableTasks(prev => [newTask, ...prev]);
  };

  const TASK_EN_MAP: Record<string, { title: string; category: string; description: string }> = {
    '1': { title: 'Active Hydration (500ml Water)', category: 'Hydration', description: 'Drink 500ml of water to keep your metabolism active.' },
    '2': { title: 'Post-Workout Protein Boost', category: 'Nutrition', description: 'Ensure 30g of high-bioavailability protein.' },
    '3': { title: 'Circadian Walk (15 min)', category: 'Activity', description: 'Light walk to stabilize insulin and relax.' },
    '4': { title: 'Night Wind-Down at 10 PM', category: 'Rest', description: 'Avoid blue screens 1h before bed for peak melatonin.' },
  };
  const MEAL_TYPE_EN: Record<string, string> = {
    'Café da Manhã': 'Breakfast',
    'Almoço': 'Lunch',
    'Lanche': 'Snack',
    'Jantar': 'Dinner',
  };
  const getTaskDisplay = <T extends { id: string; title: string; category: string; description: string }>(t: T): T => {
    if (!isEn) return t;
    const mapped = TASK_EN_MAP[t.id];
    return mapped ? { ...t, ...mapped } : t;
  };

  const handleToggleTask = (taskId: string) => {
    playSfx('tap');
    vibrate(15);
    setActionableTasks(prev => prev.map(t => {
      if (t.id === taskId) {
        const nextCompleted = !t.completed;
        if (nextCompleted && profile) {
          const earnedXp = t.xp || 30;
          const newPoints = (profile.points || 0) + earnedXp;
          const displayTitle = getTaskDisplay(t).title;
          onUpdateProfile({
            ...profile,
            points: newPoints,
            pointsHistory: [...(profile.pointsHistory || []), {
              id: crypto.randomUUID(),
              date: new Date().toISOString(),
              amount: earnedXp,
              reason: isEn ? `Task completed: ${displayTitle}` : `Tarefa concluída: ${t.title}`
            }]
          });
          playSfx('confetti');
          setToastMessage(isEn ? `🎉 Congrats! Task completed: ${displayTitle} (+${earnedXp} XP)` : `🎉 Parabéns! Tarefa concluída: ${t.title} (+${earnedXp} XP)`);
          setTimeout(() => setToastMessage(null), 4000);
        }
        return { ...t, completed: nextCompleted };
      }
      return t;
    }));
  };

  useEffect(() => {
    if (!profile) return;
    if (!user) return; // test mode bypasses firestore listen

    const isLocalUser = user.uid.startsWith('local-user-') || user.email?.includes('local');
    if (isLocalUser) {
      // Load local insight if any exists from localStorage
      const localInsightStr = safeGet(`nutri-local-adaptive-insight-${user.uid}`);
      if (localInsightStr) {
        try {
          setAdaptiveInsight(JSON.parse(localInsightStr));
        } catch (e) {
          console.warn(e);
        }
      }
      return;
    }

    // Load existing insights from Firestore
    const insightsRef = collection(db, `users/${user.uid}/adaptiveInsights`);
    const q = query(insightsRef, orderBy('date', 'desc'), limit(1));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        const doc = snapshot.docs[0];
        setAdaptiveInsight({ id: doc.id, ...doc.data() } as AdaptiveInsight);
      }
    }, (error) => {
      try { handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/adaptiveInsights`); } catch(e) {}
    });

    return () => unsubscribe();
  }, [user, profile]);

  useEffect(() => {
    if (profile && profile.bodyType && profile.metabolism) {
      if (!profile.masterPlan) {
        generateStrategy();
      } else {
        loadInsight();
        checkBehavioralIntervention();
      }
    }
  }, [profile?.bodyType, profile?.metabolism, profile?.routine, profile?.masterPlan]);

  const checkBehavioralIntervention = async () => {
    if (!profile) return;
    // We only trigger this if they have some logs to avoid constant spam
    const hasEnoughLogs = (profile.intakeLogs?.length || 0) > 3 || (profile.workoutLogs?.length || 0) > 1;
    if (hasEnoughLogs) {
      try {
        const intervention = await generateBehavioralIntervention(profile);
        if (intervention) {
          setBehavioralIntervention(intervention);
          setInsight(intervention.voiceMessage);
        }
      } catch (err) {
        console.warn("Failing to generate behavioral intervention:", err);
      }
    }
  };

  const generateStrategy = async () => {
    if (!profile) return;
    setLoading(true);
    setInsight(isEn ? "Leave it to me, I'll tailor everything your way 💚" : "Pode deixar comigo, vou montar tudo do seu jeito 💚");
    try {
      const strategy = await Promise.race([
        generateMasterStrategy(profile),
        new Promise<null>((_, reject) => setTimeout(() => reject(new Error(isEn ? 'Timeout while generating plan.' : 'Tempo limite ao gerar plano.')), 18000)),
      ]);
      if (strategy) {
        onUpdateProfile({ ...profile, masterPlan: strategy, personalizationCompleted: true });
      } else {
        onUpdateProfile({ ...profile, masterPlan: buildLocalFallbackMasterPlan(profile), personalizationCompleted: true });
      }
    } catch (err) {
      console.warn("Failing to generate master strategy:", err);
      const fallbackStrategy = buildLocalFallbackMasterPlan(profile);
      onUpdateProfile({ ...profile, masterPlan: fallbackStrategy, personalizationCompleted: true });
      setInsight(isEn
        ? "I created a baseline strategy aligned with your current goals. You can recalculate with AI anytime!"
        : "Montei uma estratégia base alinhada às suas metas atuais. Você pode recalcular com a IA a qualquer momento!");
    } finally {
      setLoading(false);
    }
  };

  const loadInsight = async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const data = await generateAdaptiveInsight(profile, profile.intakeLogs || [], profile.workoutLogs || []);
      if (data) {
        setInsight(data.recommendation);
        // Save to Firestore if it's high confidence/significant
        if (user) {
          const isLocalUser = user.uid.startsWith('local-user-') || user.email?.includes('local');
          if (isLocalUser) {
            const localInsightObj = {
              id: crypto.randomUUID(),
              ...data,
              status: 'pending',
              date: new Date().toISOString()
            } as any;
            safeSet(`nutri-local-adaptive-insight-${user.uid}`, JSON.stringify(localInsightObj));
            setAdaptiveInsight(localInsightObj);
          } else {
            try {
              const insightsRef = collection(db, `users/${user.uid}/adaptiveInsights`);
              await addDoc(insightsRef, {
                ...data,
                status: 'pending',
                date: new Date().toISOString(),
                userId: user.uid,
                createdAt: serverTimestamp()
              });
            } catch (error) {
              try { handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}/adaptiveInsights`); } catch(e) {}
            }
          }
        }
      }
    } catch (err) {
      console.warn("Failing to generate adaptive insight:", err);
      setInsight(isEn
        ? "I noticed you're on the right track! Keep logging your daily activities so we can build new high-performance strategies."
        : "Notei que você está no caminho certo! Continue registrando suas atividades diárias para podermos traçar novas estratégias de alta performance.");
    } finally {
      setLoading(false);
    }
  };

  const handleSpeak = async () => {
    if (!insight || isPlaying) return;
    setIsPlaying(true);
    setVoiceError(null);
    try {
      await Promise.race([
        speak(insight, { voice: 'Aoede', lang: isEn ? 'en-US' : 'pt-BR', onEnded: () => setIsPlaying(false) }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 30000))
      ]);
    } catch {
      setVoiceError(isEn
        ? 'Could not generate audio right now. Tap Listen to analysis to try again.'
        : 'Não foi possível gerar o áudio agora. Toque em Ouvir análise para tentar de novo.');
    } finally {
      setIsPlaying(false);
    }
  };

  const getDailyTotals = () => {
    const today = new Date().toDateString();
    const todayLogs = (profile?.intakeLogs || []).filter(log => new Date(log.date).toDateString() === today);
    
    return todayLogs.reduce((acc, log) => ({
      calories: acc.calories + log.actual.calories,
      protein: acc.protein + log.actual.protein,
      carbs: acc.carbs + log.actual.carbs,
      fat: acc.fat + log.actual.fat,
    }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
  };

  const handleAdjustPlan = async (mealType: 'Café da Manhã' | 'Almoço' | 'Lanche' | 'Jantar') => {
    playSfx('tap');
    vibrate(30);
    setLoading(true);
    setLoadingMeal(mealType);
    setCoachActionError(null);
    setLastFailedMeal(mealType);

    const activeProfile: UserProfile = profile || {
      name: user?.displayName || 'Usuário',
      goals: 'Emagrecimento e Saúde',
      bodyType: 'Mesomorfo',
      metabolism: 'Moderado',
      weight: 70,
      height: 175,
      age: 28,
      equipment: [],
      restrictions: [],
      allergies: [],
      favorites: [],
      cart: []
    };

    try {
      const meal = await adjustMealPlan(activeProfile, activeProfile.intakeLogs || [], mealType);
      if (meal) {
        setSuggestedMeal({ type: mealType, recipe: meal });
        playSfx('success');
      } else {
        // Fallback meal guarantee
        const fallbackOptions: Record<string, Omit<Recipe, 'id'>> = isEn
          ? {
              'Café da Manhã': {
                name: 'Functional Spinach & White Cheese Omelette',
                description: 'Breakfast rich in high-bioavailability protein and iron, ideal to keep you full.',
                prepTime: '12 min',
                ingredients: [
                  '2 whole eggs + 1 egg white',
                  '1 cup fresh chopped spinach',
                  '2 slices diced white cheese',
                  '1 slice whole-grain bread',
                  '1 tsp extra-virgin olive oil',
                  'Sea salt, oregano, and turmeric to taste'
                ],
                instructions: [
                  'Whisk the eggs with a pinch of salt, oregano, and turmeric.',
                  'Sauté the spinach in olive oil until wilted.',
                  'Add the whisked eggs and white cheese.',
                  'Cook until golden, fold in half, and serve with whole-grain toast.'
                ],
                nutrition: { calories: 340, protein: 26, carbs: 18, fat: 16 }
              },
              'Almoço': {
                name: 'Royal Quinoa Bowl with Grilled Chicken & Veggies',
                description: 'Complete and balanced lunch combining lean protein, low-GI carbs, and fiber.',
                prepTime: '20 min',
                ingredients: [
                  '150g grilled chicken breast strips',
                  '1/2 cup cooked quinoa',
                  '1 cup steamed broccoli and carrots',
                  'Mixed leafy greens',
                  '1 tbsp extra-virgin olive oil',
                  'Fresh lemon juice and fine herbs'
                ],
                instructions: [
                  'Grill the chicken seasoned with herbs and lemon.',
                  'Place the quinoa at the base of the bowl.',
                  'Top with chicken, veggies, and leafy greens.',
                  'Drizzle with olive oil and finish with lemon.'
                ],
                nutrition: { calories: 450, protein: 42, carbs: 38, fat: 14 }
              },
              'Lanche': {
                name: 'Greek Yogurt Parfait with Berries & Nuts',
                description: 'Practical protein-rich snack to curb hunger and boost energy.',
                prepTime: '5 min',
                ingredients: [
                  '1 cup (150g) plain unsweetened Greek yogurt',
                  '1/2 cup fresh strawberries and blueberries',
                  '1 tbsp chia seeds',
                  '1 dessert spoon chopped nuts',
                  'A pinch of ground cinnamon'
                ],
                instructions: [
                  'Add Greek yogurt to a bowl or glass.',
                  'Top with fresh berries and chia seeds.',
                  'Finish with chopped nuts and cinnamon.'
                ],
                nutrition: { calories: 220, protein: 18, carbs: 20, fat: 7 }
              },
              'Jantar': {
                name: 'Tilapia Fillet with Mashed Sweet Potato & Sautéed Veggies',
                description: 'Light, easy-to-digest dinner rich in omega fats and minerals for restful sleep.',
                prepTime: '20 min',
                ingredients: [
                  '1 large grilled tilapia fillet (160g)',
                  '1 medium boiled and mashed sweet potato',
                  '1 cup sautéed zucchini and cherry tomatoes',
                  '1 tsp extra-virgin olive oil',
                  'Fresh herbs and lemon to taste'
                ],
                instructions: [
                  'Grill the fish seasoned with lemon, salt, and herbs.',
                  'Mash the warm sweet potato into a smooth purée.',
                  'Sauté zucchini and cherry tomatoes in olive oil.',
                  'Serve the fish alongside the purée and veggies.'
                ],
                nutrition: { calories: 380, protein: 36, carbs: 28, fat: 11 }
              }
            }
          : {
              'Café da Manhã': {
                name: 'Omelete Funcional com Espinafre e Queijo Branco',
                description: 'Café da manhã rico em proteínas de alto valor biológico e ferro, ideal para manter a saciedade.',
                prepTime: '12 min',
                ingredients: [
                  '2 ovos caipiras inteiros + 1 clara',
                  '1 xícara de folhas de espinafre fresco picado',
                  '2 fatias de queijo branco em cubos',
                  '1 fatia de pão integral',
                  '1 colher de chá de azeite extra virgem',
                  'Sal marinho, orégano e cúrcuma a gosto'
                ],
                instructions: [
                  'Bata os ovos com uma pitada de sal, orégano e cúrcuma.',
                  'Refogue o espinafre no azeite até murchar.',
                  'Adicione os ovos batidos e o queijo branco.',
                  'Deixe dourar, dobre ao meio e sirva com a torrada integral.'
                ],
                nutrition: { calories: 340, protein: 26, carbs: 18, fat: 16 }
              },
              'Almoço': {
                name: 'Bowl de Quinoa Real com Frango Grelhado e Legumes',
                description: 'Almoço completo e balanceado, combinando proteínas magras, carboidratos de baixo índice glicêmico e fibras.',
                prepTime: '20 min',
                ingredients: [
                  '150g de peito de frango grelhado em tiras',
                  '1/2 xícara de quinoa cozida',
                  '1 xícara de brócolis e cenoura no vapor',
                  'Mix de folhas verdes',
                  '1 colher de sopa de azeite extra virgem',
                  'Gotas de limão siciliano e ervas finas'
                ],
                instructions: [
                  'Grelhe o frango temperado com ervas e limão.',
                  'Disponha a quinoa na base do prato/bowl.',
                  'Adicione o frango, os legumes e o mix de folhas.',
                  'Regue com o azeite de oliva e finalize com limão.'
                ],
                nutrition: { calories: 450, protein: 42, carbs: 38, fat: 14 }
              },
              'Lanche': {
                name: 'Parfait de Iogurte Grego com Frutas Vermelhas e Castanhas',
                description: 'Lanche proteico e prático para controlar a fome e otimizar os níveis de energia.',
                prepTime: '5 min',
                ingredients: [
                  '1 pote (150g) de iogurte grego natural sem açúcar',
                  '1/2 xícara de morangos e mirtilos frescos',
                  '1 colher de sopa de sementes de chia',
                  '1 colher de sobremesa de castanhas picadas',
                  '1 pitada de canela em pó'
                ],
                instructions: [
                  'Coloque o iogurte grego em um bowl ou taça.',
                  'Adicione as frutas vermelhas e as sementes de chia.',
                  'Finalize com as castanhas picadas e a canela em pó.'
                ],
                nutrition: { calories: 220, protein: 18, carbs: 20, fat: 7 }
              },
              'Jantar': {
                name: 'Filé de Tilápia com Purê de Mandioquinha e Legumes Salteados',
                description: 'Jantar leve de fácil digestão rico em ômega e minerais, ideal para um descanso tranquilo.',
                prepTime: '20 min',
                ingredients: [
                  '1 filé grande (160g) de tilápia grelhada',
                  '1 mandioquinha média cozida e amassada com sal',
                  '1 xícara de abobrinha e tomates cereja salteados',
                  '1 colher de chá de azeite extra virgem',
                  'Ervas frescas e limão a gosto'
                ],
                instructions: [
                  'Grelhe o peixe temperado com limão, sal e ervas.',
                  'Amasse a mandioquinha ainda quente para formar o purê suave.',
                  'Salteie a abobrinha com os tomatinhos cereja no azeite.',
                  'Sirva o peixe ao lado do purê e dos legumes.'
                ],
                nutrition: { calories: 380, protein: 36, carbs: 28, fat: 11 }
              }
            };
        setSuggestedMeal({ type: mealType, recipe: fallbackOptions[mealType] || fallbackOptions['Almoço'] });
        playSfx('success');
      }
    } catch (err) {
      console.warn("Erro ao ajustar plano:", err);
      setCoachActionError(isEn
        ? 'Could not generate the meal adjustment right now. Check your connection and try again.'
        : 'Não foi possível gerar a adaptação da refeição no momento. Verifique sua conexão e tente novamente.');
    } finally {
      setLoading(false);
      setLoadingMeal(null);
    }
  };

  const applyAdjustment = () => {
    if (!suggestedMeal) return;
    const rId = crypto.randomUUID();
    const recipe: Recipe = { ...suggestedMeal.recipe, id: rId };
    
    const mealKeyMap: Record<string, string> = {
      'Café da Manhã': 'breakfast',
      'Almoço': 'lunch',
      'Lanche': 'snack',
      'Jantar': 'dinner'
    };
    
    const day = new Date().toISOString().split('T')[0];
    const key = mealKeyMap[suggestedMeal.type] || 'lunch';
    onUpdatePlan(day, key, recipe.id, recipe);
    
    // Add point for adjusting
    if (profile) {
      const newPoints = (profile.points || 0) + 50;
      onUpdateProfile({ 
        ...profile, 
        points: newPoints,
        pointsHistory: [...(profile.pointsHistory || []), {
          id: crypto.randomUUID(),
          date: new Date().toISOString(),
          amount: 50,
          reason: isEn
            ? `Meal adapted by AI (${MEAL_TYPE_EN[suggestedMeal.type] || suggestedMeal.type})`
            : `Refeição adaptada pela IA (${suggestedMeal.type})`
        }]
      });
    }

    playSfx('confetti');
    vibrate([50, 50, 100]);
    setToastMessage(isEn
      ? `🎉 ${MEAL_TYPE_EN[suggestedMeal.type] || suggestedMeal.type} adjusted and saved to today's plan! (+50 XP)`
      : `🎉 ${suggestedMeal.type} ajustado e salvo com sucesso no seu plano de hoje! (+50 XP)`);
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);

    setSuggestedMeal(null);
  };

  const handleWizardComplete = async (
    data: Partial<UserProfile>,
    options?: { skipAi?: boolean }
  ) => {
    const mergedProfile: UserProfile = profile
      ? { ...profile, ...data, personalizationCompleted: true }
      : ({
          name: 'Usuário NutriAI',
          restrictions: data.restrictions || [],
          allergies: data.restrictions || [],
          favorites: [],
          cart: [],
          weight: 70,
          height: 170,
          age: 30,
          goals: 'Ser Saudável',
          ...data,
          personalizationCompleted: true,
        } as any);

    if (options?.skipAi) {
      const fallbackPlan = mergedProfile.masterPlan || buildLocalFallbackMasterPlan(mergedProfile);
      onUpdateProfile({
        ...mergedProfile,
        masterPlan: fallbackPlan,
        personalizationCompleted: true,
      });
      return;
    }

    const aiStrategy = await generateMasterStrategy(mergedProfile);
    if (!aiStrategy) {
      throw new Error('A IA não retornou o plano personalizado a tempo. Tente novamente ou continue sem gerar agora.');
    }

    onUpdateProfile({
      ...mergedProfile,
      masterPlan: aiStrategy,
      personalizationCompleted: true,
    });
    setTimeout(() => {
      loadInsight();
    }, 1200);
  };

  const hasFinishedPersonalization =
    Boolean(profile?.personalizationCompleted) ||
    Boolean(profile?.bodyType && profile?.metabolism && profile?.routine);

  if (!hasFinishedPersonalization) {
    return <PersonalizationWizard profile={profile} onComplete={handleWizardComplete} />;
  }

  const totals = getDailyTotals();

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 flex flex-col items-stretch">
      {/* Header Insight */}
      <div className="relative overflow-hidden rounded-[32px] sm:rounded-[40px] clay-card bg-gradient-to-br from-emerald-600 to-teal-800 p-6 sm:p-8 text-white shadow-2xl w-full">
        <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl pointer-events-none" />
        
        <div className="relative z-10 space-y-5 sm:space-y-6">
          <div className="flex items-center gap-2 px-3.5 py-1.5 bg-white/20 rounded-full w-max text-[11px] sm:text-xs font-black uppercase tracking-widest backdrop-blur-md">
            <Zap className="w-3 h-3 fill-current" />
            {isEn ? 'Active Digital Nutritionist' : 'Nutricionista Digital Ativo'}
          </div>

          <div className="flex flex-col sm:flex-row items-start justify-between gap-5 sm:gap-6">
            <div className="space-y-2.5 flex-1 min-w-0">
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight leading-tight">
                {loading
                  ? (isEn ? 'Analyzing your day...' : 'Analisando seu dia...')
                  : (isEn ? 'Real Adaptive Analysis' : 'Análise Adaptativa Real')}
              </h1>
              <p className="text-emerald-50/90 text-sm sm:text-base md:text-lg font-medium leading-relaxed max-w-2xl">
                {loading
                  ? (isEn ? 'Monitoring your micronutrients and body type to optimize your next step...' : 'Monitorando seus micronutrientes e biotipo para otimizar o próximo passo...')
                  : insight || (isEn ? 'I am ready to adjust your day based on your real choices.' : 'Estou pronta para ajustar seu dia conforme suas escolhas reais.')}
              </p>
              {!loading && (
                <div className="pt-2">
                  <button
                    onClick={loadInsight}
                    className="px-4 sm:px-5 py-2 sm:py-2.5 bg-white/15 hover:bg-white/25 text-white rounded-2xl text-xs sm:text-sm font-bold tracking-wide transition-all border border-white/25 shadow-sm flex items-center gap-2 cursor-pointer active:scale-95"
                  >
                    <Zap className="w-4 h-4 fill-current" /> {isEn ? 'Refresh Analysis' : 'Atualizar Análise'}
                  </button>
                </div>
              )}
            </div>
            
            <button 
              data-malu-voice-id="Aoede"
              onClick={handleSpeak}
              disabled={isPlaying || loading}
              className={`w-12 h-12 sm:w-16 sm:h-16 rounded-2xl sm:rounded-[24px] flex items-center justify-center shrink-0 transition-all cursor-pointer shadow-lg ${
                isPlaying ? 'bg-white text-emerald-600 animate-pulse ring-4 ring-white/30' : 'bg-white/20 hover:bg-white text-white hover:text-emerald-700'
              }`}
              title={isEn ? 'Listen to analysis' : 'Ouvir análise'}
            >
              <Volume2 className="w-6 h-6 sm:w-8 sm:h-8" /></button>{voiceError && <p role="alert" className="max-w-[220px] text-xs font-bold text-white bg-red-600/80 rounded-xl px-3 py-2">{voiceError}</p>}
          </div>
        </div>
      </div>

      {/* Grid Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: isEn ? 'Calories' : 'Calorias', value: totals.calories, unit: 'kcal', color: 'emerald', icon: Activity },
          { label: isEn ? 'Protein' : 'Proteínas', value: totals.protein, unit: 'g', color: 'blue', icon: Zap },
          { label: isEn ? 'Carbs' : 'Carbos', value: totals.carbs, unit: 'g', color: 'amber', icon: TrendingUp },
          { label: isEn ? 'Fats' : 'Gorduras', value: totals.fat, unit: 'g', color: 'rose', icon: pieChartIcon }
        ].map((stat, i) => (
          <div key={i} className="clay-card p-6 shadow-xl shadow-slate-200/50 dark:shadow-none">
            <div className="flex items-center justify-between mb-2">
                <div className={`p-2 rounded-xl bg-${stat.color}-500/10 text-${stat.color}-500`}>
                    <stat.icon className="w-4 h-4" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{isEn ? 'Consumed' : 'Consumido'}</span>
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-2xl font-black text-slate-900 dark:text-white">{stat.value.toFixed(0)}</span>
              <span className="text-xs font-bold text-slate-400">{stat.unit}</span>
            </div>
            <p className="text-xs font-medium text-slate-500 mt-1">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Adaptive Insights Section */}
      {adaptiveInsight && adaptiveInsight.status === 'pending' && (
        <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-emerald-950 rounded-[40px] clay-card p-8 text-white border border-emerald-500/30 shadow-2xl relative overflow-hidden"
        >
            <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl" />
            
            <div className="relative z-10 space-y-6">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 px-3 py-1 bg-emerald-500/20 rounded-full text-[10px] font-black uppercase tracking-widest text-emerald-400 border border-emerald-500/20">
                        <Sparkles className="w-3 h-3" />
                        {isEn ? 'Optimization Available' : 'Otimização Disponível'}
                    </div>
                    <span className="text-[10px] font-bold text-emerald-500/60 uppercase">{isEn ? 'Machine Learning Active' : 'Aprendizado de Máquina Ativo'}</span>
                </div>

                <div className="space-y-2">
                    <h3 className="text-2xl font-black">
                      {adaptiveInsight.type === 'macro_adjustment'
                        ? (isEn ? 'Macro Adjustment Detected' : 'Ajuste de Macros Detectado')
                        : (isEn ? 'Routine Adaptation' : 'Adaptação de Rotina')}
                    </h3>
                    <p className="text-emerald-100/80 leading-relaxed font-medium">
                        {adaptiveInsight.recommendation}
                    </p>
                </div>

                <div className="bg-white/5 rounded-3xl p-6 border border-white/10 space-y-4">
                    <div className="flex items-start gap-4">
                        <div className="p-2 bg-emerald-500/20 rounded-xl">
                            <Brain className="w-5 h-5 text-emerald-400" />
                        </div>
                        <div>
                            <p className="text-xs font-black uppercase tracking-widest text-emerald-500 mb-1">{isEn ? 'AI Reasoning' : 'Raciocínio da IA'}</p>
                            <p className="text-sm text-slate-300 leading-relaxed">{adaptiveInsight.reasoning}</p>
                        </div>
                    </div>

                    {adaptiveInsight.changes && (
                        <div className="pt-4 border-t border-white/5 flex items-center justify-between">
                            <div className="flex gap-4">
                                <div>
                                    <p className="text-[10px] font-black uppercase text-slate-500">{isEn ? 'New Calorie Target' : 'Novo Alvo Calórico'}</p>
                                    <p className="text-lg font-bold text-white">{adaptiveInsight.changes.dailyCalories} kcal</p>
                                </div>
                            </div>
                            <button
                                onClick={async () => {
                                    if (adaptiveInsight.changes && profile) {
                                      // Update local profile
                                      const newProfile = { 
                                        ...profile, 
                                        masterPlan: { 
                                          ...profile.masterPlan!, 
                                          ...adaptiveInsight.changes,
                                          macros: { ...profile.masterPlan!.macros, ...adaptiveInsight.changes.macros }
                                        } 
                                      };
                                      onUpdateProfile(newProfile);
                                      
                                      // Mark as applied in Firestore
                                      if (user) {
                                        const isLocalUser = user.uid.startsWith('local-user-') || user.email?.includes('local');
                                        if (isLocalUser) {
                                          const localInsightObj = { ...adaptiveInsight, status: 'applied' };
                                          safeSet(`nutri-local-adaptive-insight-${user.uid}`, JSON.stringify(localInsightObj));
                                        } else {
                                          try {
                                              const { doc, updateDoc } = await import('../lib/firebase');
                                              await updateDoc(doc(db, `users/${user.uid}/adaptiveInsights`, adaptiveInsight.id), { status: 'applied' });
                                          } catch (e) { console.warn(e); }
                                        }
                                      }
                                      setAdaptiveInsight(null);
                                    }
                                }}
                                className="px-6 py-3 bg-emerald-500 hover:clay-primary px-6 py-3 font-black text-xs uppercase tracking-widest transition-all shadow-lg shadow-emerald-500/20"
                            >
                                {isEn ? 'Apply Adjustments' : 'Aplicar Ajustes'}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </motion.div>
      )}

      {/* INTERACTIVE COACH MODE & ACTIONABLE TASK CARDS SUMMARY */}
      <div className="bg-gradient-to-br from-[#151B23] via-[#1a2332] to-[#0d131b] border border-emerald-500/30 rounded-[32px] p-6 sm:p-8 shadow-2xl relative overflow-hidden space-y-6">
        <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 blur-[90px] pointer-events-none" />
        
        <div className="flex flex-col sm:flex-row items-center justify-between gap-6 relative z-10">
          <div className="flex items-center gap-4 text-center sm:text-left">
            <div className="relative">
              <div className="absolute inset-0 rounded-full bg-emerald-500/30 animate-pulse blur-md" />
              <div className="relative w-16 h-16 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-400 p-0.5 shadow-lg overflow-hidden flex items-center justify-center">
                <img
                  src={sanitizeMaluAvatarUrl(profile?.maluAvatarConfig?.url)}
                  alt="Chef Malu NutriAI"
                  className="w-full h-full object-cover object-[50%_18%] rounded-full"
                />
              </div>
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/20 text-emerald-400 rounded-full text-[10px] font-black uppercase tracking-wider mb-1">
                <Sparkles className="w-3 h-3" />
                {isEn ? 'Interactive Coach Mode with Aoede Voice' : 'Modo Coach Interativo com Voz Aoede'}
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-white">{isEn ? 'Talk to Chef Malu' : 'Fale com a Chef Malu'}</h3>
              <p className="text-xs sm:text-sm text-slate-300">
                {isEn ? 'Use your microphone to ask questions or request real-time nutrition advice.' : 'Use seu microfone para tirar dúvidas ou peça um conselho nutricional em tempo real.'}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
            <button
              data-malu-voice-id="Aoede"
              onClick={handleStartCoachMic}
              disabled={isCoachListening}
              className={`w-full sm:w-auto flex items-center justify-center gap-3 px-6 py-4 rounded-2xl font-black text-sm uppercase tracking-wider shadow-xl transition-all cursor-pointer border ${
                isCoachListening 
                  ? 'bg-red-500 text-white animate-pulse border-red-400' 
                  : 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 border-emerald-300 shadow-emerald-500/30'
              }`}
            >
              <Mic className={`w-5 h-5 ${isCoachListening ? 'animate-bounce' : ''}`} />
              <span>{isCoachListening ? (isEn ? 'Listening to your voice...' : 'Ouvindo sua voz...') : (isEn ? 'Talk to Malu (Mic)' : 'Falar com a Malu (Mic)')}</span>
            </button>
          </div>
        </div>

        {coachVoiceQuery && (
          <div className="bg-black/30 p-4 rounded-2xl border border-emerald-500/20 text-xs sm:text-sm text-emerald-300 font-medium flex items-center gap-3">
            <Volume2 className="w-5 h-5 shrink-0 text-emerald-400 animate-pulse" />
            <div>
              <span className="font-bold text-white">{isEn ? 'You said:' : 'Sua fala:'}</span> "{coachVoiceQuery}"
            </div>
          </div>
        )}

        {/* Actionable Task Cards Summary View */}
        <div className="space-y-4 pt-2 border-t border-slate-800">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              <h4 className="font-display font-bold text-sm sm:text-base text-white">
                {isEn ? 'Actionable Advice Cards Summary' : 'Resumo de Conselhos em Cartões de Tarefas'}
              </h4>
            </div>
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
              {isEn
                ? `${actionableTasks.filter(t => t.completed).length} of ${actionableTasks.length} completed`
                : `${actionableTasks.filter(t => t.completed).length} de ${actionableTasks.length} concluídas`}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {actionableTasks.map((rawTask) => {
              const task = getTaskDisplay(rawTask);
              return (
              <motion.div
                key={task.id}
                whileHover={{ scale: 1.01 }}
                className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                  task.completed 
                    ? 'bg-emerald-950/20 border-emerald-500/40 opacity-75' 
                    : 'bg-[#1b2535] border-slate-700/80 shadow-lg'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-block px-2.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-black uppercase tracking-wider mb-1.5">
                      {task.category}
                    </span>
                    <h5 className={`font-bold text-sm sm:text-base leading-snug ${task.completed ? 'line-through text-slate-400' : 'text-white'}`}>
                      {task.title}
                    </h5>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      {task.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-700/50">
                  <span className="text-[11px] font-black text-amber-400 flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 fill-amber-400" />
                    +{task.xp} XP
                  </span>

                  <button
                    onClick={() => handleToggleTask(task.id)}
                    className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      task.completed
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white border border-slate-700'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{task.completed ? (isEn ? 'Completed' : 'Concluída') : (isEn ? 'Complete Task' : 'Concluir Tarefa')}</span>
                  </button>
                </div>
              </motion.div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Behavioral Intervention Display */}
      {behavioralIntervention && (
        <AnimatePresence>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-800 rounded-[32px] clay-card p-8 shadow-xl relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/10 rounded-full blur-2xl" />
            <div className="flex items-start gap-4 relative z-10">
              <div className="p-3 bg-indigo-500 text-white rounded-2xl shrink-0 shadow-lg shadow-indigo-500/30">
                <Brain className="w-6 h-6" />
              </div>
              <div className="space-y-3">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/50 dark:bg-black/20 rounded-full text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                  <ActivitySquare className="w-3 h-3" />
                  {isEn ? 'Continuous AI Learning' : 'Aprendizado Contínuo IA'}
                </div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">{isEn ? 'Behavior Analysis' : 'Análise de Comportamento'}</h3>
                
                {behavioralIntervention.suggestedAction && (
                  <div className="bg-white dark:bg-slate-800 p-4 rounded-2xl border border-indigo-100 dark:border-indigo-800/50">
                    <p className="text-sm font-bold text-indigo-700 dark:text-indigo-400 mb-1">
                      {isEn ? 'Suggested adjustment: ' : 'Ajuste sugerido: '}
                      {(isEn
                        ? {
                            INCREASE_WORKOUT: 'Increase workout',
                            REDUCE_WORKOUT: 'Reduce workout',
                            SIMPLIFY_MEALS: 'Simplify meals',
                            ADJUST_MACROS: 'Adjust macros',
                          }
                        : {
                            INCREASE_WORKOUT: 'Aumentar o treino',
                            REDUCE_WORKOUT: 'Reduzir o treino',
                            SIMPLIFY_MEALS: 'Simplificar as refeições',
                            ADJUST_MACROS: 'Ajustar os macros',
                          } as Record<string, string>)[behavioralIntervention.suggestedAction.type] || behavioralIntervention.suggestedAction.type.replace(/_/g, ' ')}
                    </p>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      {behavioralIntervention.suggestedAction.description}
                    </p>
                  </div>
                )}
                
                <div className="flex items-center gap-3 bg-indigo-100 dark:bg-indigo-900/50 p-4 rounded-2xl text-indigo-800 dark:text-indigo-300">
                  <TrendingUp className="w-5 h-5 shrink-0" />
                  <p className="text-sm font-medium">{behavioralIntervention.predictionText}</p>
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      )}

      {/* Master Plan Presentation */}
      {profile.masterPlan && (() => {
        const unifiedGoals = resolveUnifiedDailyGoals(profile);
        const rawNotes = profile.masterPlan.adaptiveNotes || '';
        const cleanNotes = isEn
          ? rawNotes
          : rawNotes
              .replace(/Since you train at 7 AM.*?prioritize a high-protein dinner.*?/gi, 'Como você treina pela manhã, priorize uma refeição proteica e rica em nutrientes na noite anterior para recuperação otimizada.')
              .replace(/Lactose-free, high-protein diet.*?/gi, 'Dieta rica em proteínas de alto valor biológico, frango, ovos e fontes leves para máxima saciedade e energia.')
              .replace(/Hypertrophy-oriented strength training.*?/gi, 'Treinamento de força focado em hipertrofia e progressão de carga.')
              .replace(/Your AI Cooking Assistant/gi, 'Sua Nutricionista e Chef IA Malu')
              .replace(/Goal:\s*Lose Weight/gi, 'Objetivo: Perder peso')
              .replace(/Goal:\s*Gain Muscle/gi, 'Objetivo: Ganhar massa')
              .replace(/PROTEIN TARGET:\s*\d+g/gi, `Meta de Proteína: ${unifiedGoals.proteinG}g`)
              .replace(/PROTEIN GOAL:\s*\d+g/gi, `Meta de Proteína: ${unifiedGoals.proteinG}g`)
              .replace(/STRATEGY:/gi, 'Estratégia:');

        const finalNotes = isEn
          ? (cleanNotes.trim() || `Your High-Performance Route adjusted for ${localizeGoal(profile.goals, true) || 'your goals'}. Focus on consistency and your recommended macros.`)
          : (cleanNotes.trim() && !cleanNotes.includes('Since you train') ? cleanNotes : `Sua Rota de Alta Performance ajustada para ${profile.goals || 'Seus objetivos'}. Foque em consistência e nos macros recomendados.`);
        const displayProtein = unifiedGoals.proteinG || profile.masterPlan.macros?.protein || 160;

        return (
          <div className="bg-slate-900 rounded-[40px] clay-card p-8 md:p-10 text-white shadow-2xl relative overflow-hidden">
            <div className="absolute -right-20 -top-20 w-64 h-64 bg-emerald-500/20 blur-[100px] rounded-full pointer-events-none" />
            
            <div className="flex flex-col md:flex-row gap-8 relative z-10">
              <div className="flex-1 space-y-6">
                 <div className="inline-flex items-center gap-2 px-4 py-2 bg-white/10 rounded-full text-xs font-black uppercase tracking-widest text-emerald-400">
                    <Star className="w-4 h-4" />
                    {isEn ? 'Master Strategy' : 'Estratégia Mestra'}
                 </div>
                 <h2 className="text-3xl font-black leading-tight">
                    {isEn ? 'Your High-Performance Route' : 'Sua Rota de Alta Performance'}
                 </h2>
                 <p className="text-slate-300 font-medium leading-relaxed">
                    {finalNotes}
                 </p>

                 <div className="grid grid-cols-3 gap-2.5 sm:gap-4 pt-4">
                    <div className="bg-white/5 p-3 sm:p-4 rounded-2xl sm:rounded-3xl border border-white/10 text-center flex flex-col items-center justify-center min-w-0">
                       <p className="text-[10px] sm:text-xs uppercase font-bold tracking-normal text-slate-400 mb-1 whitespace-nowrap overflow-hidden text-ellipsis w-full">{isEn ? 'Protein' : 'Proteína'}</p>
                       <p className="text-lg sm:text-2xl font-black text-white tracking-tight">{displayProtein}g</p>
                    </div>
                    <div className="bg-white/5 p-3 sm:p-4 rounded-2xl sm:rounded-3xl border border-white/10 text-center flex flex-col items-center justify-center min-w-0">
                       <p className="text-[10px] sm:text-xs uppercase font-bold tracking-normal text-slate-400 mb-1 whitespace-nowrap overflow-hidden text-ellipsis w-full">{isEn ? 'Carbs' : 'Carbos'}</p>
                       <p className="text-lg sm:text-2xl font-black text-white tracking-tight">{profile.masterPlan.macros?.carbs || unifiedGoals.carbsG}g</p>
                    </div>
                    <div className="bg-white/5 p-3 sm:p-4 rounded-2xl sm:rounded-3xl border border-white/10 text-center flex flex-col items-center justify-center min-w-0">
                       <p className="text-[10px] sm:text-xs uppercase font-bold tracking-normal text-slate-400 mb-1 whitespace-nowrap overflow-hidden text-ellipsis w-full">{isEn ? 'Fats' : 'Gorduras'}</p>
                       <p className="text-lg sm:text-2xl font-black text-white tracking-tight">{profile.masterPlan.macros?.fat || unifiedGoals.fatG}g</p>
                    </div>
                 </div>
              </div>

              <div className="w-full md:w-80 space-y-4">
                 <div className="bg-white/5 p-6 rounded-[32px] clay-card border border-white/10 space-y-4">
                    <div className="flex items-center gap-3">
                       <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl">
                          <Utensils className="w-5 h-5" />
                       </div>
                       <h3 className="font-bold">{isEn ? 'Nutrition Focus' : 'Foco Nutricional'}</h3>
                    </div>
                    <p className="text-sm text-slate-300 leading-relaxed">
                       {(() => {
                         const raw = profile.masterPlan.nutritionFocus || '';
                         if (isEn) return raw.trim() ? localizeGoal(raw, true) : 'Balanced nutrition focused on high-quality protein and glycemic control.';
                         const clean = raw
                           .replace(/Lactose-free, high-protein diet prioritizing lean chicken and eggs.*?/gi, 'Dieta rica em proteínas de alto valor biológico com frango magro e ovos para ganho de massa e definição.')
                           .replace(/High-protein diet prioritizing lean meats.*?/gi, 'Dieta hiperproteica com carnes magras e vegetais frescos.')
                           .replace(/Weight loss and calorie deficit.*?/gi, 'Déficit calórico controlado com foco em saciedade e preservação muscular.');
                         return clean.trim() && !clean.includes('Lactose-free') ? clean : 'Nutrição balanceada focada em proteínas de alta qualidade e controle glicêmico.';
                       })()}
                    </p>
                 </div>

                 <div className="bg-white/5 p-6 rounded-[32px] clay-card border border-white/10 space-y-4">
                    <div className="flex items-center gap-3">
                       <div className="p-2 bg-blue-500/20 text-blue-400 rounded-xl">
                          <Dumbbell className="w-5 h-5" />
                       </div>
                       <h3 className="font-bold">{isEn ? 'Workout Guideline' : 'Diretriz de Treino'}</h3>
                    </div>
                    <p className="text-sm text-slate-300 leading-relaxed">
                       {(() => {
                         const raw = profile.masterPlan.workoutFocus || '';
                         if (isEn) return raw.trim() ? localizeGoal(raw, true) : 'Structured training for peak performance and lean mass preservation.';
                         const clean = raw
                           .replace(/Hypertrophy-oriented strength training 4x per week.*?/gi, 'Treinamento de força focado em hipertrofia, realizado 4 vezes por semana com progressão de carga.')
                           .replace(/Strength training 4x per week.*?/gi, 'Treinamento de força 4x por semana.')
                           .replace(/Cardio and resistance training.*?/gi, 'Treino combinado de resistência e cardio.');
                         return clean.trim() && !clean.includes('Hypertrophy-oriented') ? clean : 'Treinamento estruturado para máxima performance e preservação de massa magra.';
                       })()}
                    </p>
                 </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Adjustment Console */}
      <div className="bg-white dark:bg-slate-900 rounded-[32px] sm:rounded-[40px] clay-card p-6 sm:p-8 border border-slate-100 dark:border-slate-800 shadow-2xl w-full">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 sm:mb-8">
            <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-[11px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">{isEn ? 'Adaptive Engine Active' : 'Motor Adaptativo Ativo'}</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">{isEn ? 'Real-Time Adjustment' : 'Ajuste em Tempo Real'}</h2>
                <p className="text-xs sm:text-sm font-medium text-slate-500">
                  {isEn ? 'Select which meal you want the AI to adapt right now based on your day.' : 'Selecione qual refeição você quer que a IA adapte agora com base no seu dia.'}
                </p>
            </div>
            <div className="p-3 bg-amber-500/10 text-amber-500 rounded-2xl w-max self-start sm:self-auto">
                <Brain className="w-6 h-6" />
            </div>
        </div>

        {coachActionError && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
              <span>{coachActionError}</span>
            </div>
            {lastFailedMeal && (
              <button
                type="button"
                onClick={() => handleAdjustPlan(lastFailedMeal)}
                disabled={!!loadingMeal}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shrink-0 transition-all cursor-pointer shadow-xs active:scale-95 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMeal ? 'animate-spin' : ''}`} />
                <span>{isEn ? `Try again (${MEAL_TYPE_EN[lastFailedMeal] || lastFailedMeal})` : `Tentar novamente (${lastFailedMeal})`}</span>
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            {[
              { type: 'Café da Manhã', label: isEn ? 'Breakfast' : 'Café da Manhã', icon: Coffee, color: 'from-amber-500/10 to-orange-500/10 text-amber-500 border-amber-500/30 hover:border-amber-500', desc: isEn ? 'Morning energy' : 'Energia matinal' },
              { type: 'Almoço', label: isEn ? 'Lunch' : 'Almoço', icon: Utensils, color: 'from-emerald-500/10 to-teal-500/10 text-emerald-500 border-emerald-500/30 hover:border-emerald-500', desc: isEn ? 'Main nutrition' : 'Nutrição principal' },
              { type: 'Lanche', label: isEn ? 'Snack' : 'Lanche', icon: Apple, color: 'from-purple-500/10 to-pink-500/10 text-purple-500 border-purple-500/30 hover:border-purple-500', desc: isEn ? 'Protein break' : 'Pausa proteica' },
              { type: 'Jantar', label: isEn ? 'Dinner' : 'Jantar', icon: Moon, color: 'from-blue-500/10 to-indigo-500/10 text-blue-500 border-blue-500/30 hover:border-blue-500', desc: isEn ? 'Light digestion' : 'Digestão leve' },
            ].map((item) => {
              const Icon = item.icon;
              const isCurrentLoading = loadingMeal === item.type;
              return (
                <button
                    key={item.type}
                    disabled={!!loadingMeal}
                    onClick={() => handleAdjustPlan(item.type as any)}
                    className={`group relative min-h-[140px] p-5 rounded-[28px] border-2 transition-all flex flex-col items-center justify-between text-center overflow-hidden disabled:opacity-60 disabled:cursor-not-allowed bg-gradient-to-b ${item.color} shadow-sm hover:shadow-lg active:scale-95`}
                >
                    <div className="w-12 h-12 rounded-2xl bg-white dark:bg-slate-800 shadow-md flex items-center justify-center transition-transform group-hover:scale-110">
                        {isCurrentLoading ? (
                            <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
                        ) : (
                            <Icon className="w-6 h-6 transition-colors" />
                        )}
                    </div>
                    
                    <div className="space-y-0.5">
                        <span className="block text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                          {isCurrentLoading ? (isEn ? 'Adjusting...' : 'Ajustando...') : item.label}
                        </span>
                        <span className="block text-[10px] font-semibold text-slate-400 dark:text-slate-400">
                          {isCurrentLoading ? (isEn ? 'Calculating nutrients...' : 'Calculando nutrientes...') : item.desc}
                        </span>
                    </div>

                    <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 opacity-90 group-hover:opacity-100">
                        <Sparkles className="w-3 h-3" />
                        <span>{isEn ? 'Adapt AI' : 'Adaptar IA'}</span>
                    </div>
                </button>
              );
            })}
        </div>
      </div>

      {/* Suggested Adjustment Centered Modal with createPortal for top-level overlay */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {suggestedMeal && (
            <div className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md overflow-hidden">
              <motion.div
                initial={{ opacity: 0, scale: 0.92, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: 15 }}
                transition={{ type: "spring", duration: 0.3 }}
                className="bg-[#0b131f] text-slate-100 rounded-[28px] sm:rounded-[36px] shadow-2xl border-2 border-emerald-500/40 ring-4 ring-emerald-500/10 max-w-lg w-full max-h-[88vh] flex flex-col overflow-hidden my-auto relative"
              >
                {/* Header (Fixed) */}
                <div className="shrink-0 p-4 sm:p-5 border-b border-emerald-500/20 flex items-start justify-between gap-3 bg-gradient-to-r from-[#0d1c2c] via-[#0f242d] to-[#0d1c2c] relative overflow-hidden">
                  <div className="absolute -right-8 -top-8 w-32 h-32 bg-emerald-500/15 blur-2xl rounded-full pointer-events-none" />
                  
                  <div className="flex items-center gap-3 min-w-0 relative z-10">
                    <div className="p-2.5 sm:p-3 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-2xl text-white shadow-lg shadow-emerald-500/30 shrink-0">
                      <Sparkles className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                      <span className="inline-block text-[10px] font-black uppercase tracking-wider text-emerald-300 bg-emerald-950/80 border border-emerald-500/30 px-2.5 py-0.5 rounded-full mb-1 shadow-xs">
                        {isEn ? 'AI Nutrition Compensation' : 'Compensação Nutricional IA'}
                      </span>
                      <h4 className="text-base sm:text-lg font-black text-white truncate">
                        {isEn ? `Adjustment: ${MEAL_TYPE_EN[suggestedMeal.type] || suggestedMeal.type}` : `Ajuste: ${suggestedMeal.type}`}
                      </h4>
                    </div>
                  </div>
                  <button 
                    onClick={() => setSuggestedMeal(null)} 
                    className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 relative z-10"
                    aria-label={isEn ? 'Close' : 'Fechar'}
                  >
                    <X className="w-5 h-5 sm:w-6 sm:h-6" />
                  </button>
                </div>

                {/* Scrollable Content Body */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-[#0b131f]">
                  <div className="bg-gradient-to-b from-[#111d2e] to-[#0e1726] p-4 sm:p-5 rounded-2xl border border-emerald-500/20 shadow-md space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h5 className="text-base sm:text-lg font-black text-white leading-snug">
                        {suggestedMeal.recipe.name}
                      </h5>
                      {suggestedMeal.recipe.prepTime && (
                        <span className="flex items-center gap-1 text-[11px] sm:text-xs font-bold text-emerald-300 bg-emerald-950/80 px-2.5 py-1 rounded-lg shrink-0 border border-emerald-500/30 shadow-xs">
                          <Clock className="w-3.5 h-3.5 text-amber-400" />
                          {suggestedMeal.recipe.prepTime}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-normal">
                      {suggestedMeal.recipe.description}
                    </p>

                    {/* Macronutrient Grid (Responsive 2x2 on mobile, 4 cols on larger) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 pt-1">
                      <div className="bg-emerald-950/60 p-2.5 sm:p-3 rounded-2xl text-center border border-emerald-500/30 shadow-xs flex flex-col items-center justify-center">
                        <span className="block text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-emerald-400 whitespace-nowrap">
                          {isEn ? 'Protein' : 'Proteína'}
                        </span>
                        <span className="text-base sm:text-lg font-black text-emerald-200 mt-0.5">
                          {suggestedMeal.recipe.nutrition?.protein || 0}g
                        </span>
                      </div>
                      <div className="bg-amber-950/60 p-2.5 sm:p-3 rounded-2xl text-center border border-amber-500/30 shadow-xs flex flex-col items-center justify-center">
                        <span className="block text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-amber-400 whitespace-nowrap">
                          {isEn ? 'Calories' : 'Calorias'}
                        </span>
                        <span className="text-base sm:text-lg font-black text-amber-200 mt-0.5">
                          {suggestedMeal.recipe.nutrition?.calories || 0} <span className="text-[11px] font-bold">kcal</span>
                        </span>
                      </div>
                      <div className="bg-blue-950/60 p-2.5 sm:p-3 rounded-2xl text-center border border-blue-500/30 shadow-xs flex flex-col items-center justify-center">
                        <span className="block text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-blue-400 whitespace-nowrap">
                          {isEn ? 'Carbs' : 'Carbos'}
                        </span>
                        <span className="text-base sm:text-lg font-black text-blue-200 mt-0.5">
                          {suggestedMeal.recipe.nutrition?.carbs || 0}g
                        </span>
                      </div>
                      <div className="bg-purple-950/60 p-2.5 sm:p-3 rounded-2xl text-center border border-purple-500/30 shadow-xs flex flex-col items-center justify-center">
                        <span className="block text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-purple-400 whitespace-nowrap">
                          {isEn ? 'Fats' : 'Gorduras'}
                        </span>
                        <span className="text-base sm:text-lg font-black text-purple-200 mt-0.5">
                          {suggestedMeal.recipe.nutrition?.fat || 0}g
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Ingredients snippet */}
                  {suggestedMeal.recipe.ingredients && suggestedMeal.recipe.ingredients.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                        <Utensils className="w-3.5 h-3.5" />
                        {isEn ? 'Main Ingredients' : 'Ingredientes Principais'}
                      </span>
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                        {suggestedMeal.recipe.ingredients.map((ing, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-xs text-slate-200 bg-[#121f31] p-2 rounded-xl border border-slate-700/60">
                            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                            <span className="leading-snug">{ing}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Preparation steps (if available) */}
                  {suggestedMeal.recipe.instructions && suggestedMeal.recipe.instructions.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        {isEn ? 'Preparation Method' : 'Modo de Preparo'}
                      </span>
                      <ol className="space-y-2 max-h-36 overflow-y-auto pr-1">
                        {suggestedMeal.recipe.instructions.map((step, idx) => (
                          <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-200 bg-[#121f31] p-2.5 rounded-xl border border-slate-700/60">
                            <span className="w-4 h-4 rounded-full bg-emerald-900/80 border border-emerald-500/40 text-emerald-300 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                              {idx + 1}
                            </span>
                            <span className="leading-relaxed">{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>

                {/* Fixed Footer Action Buttons */}
                <div className="shrink-0 p-4 sm:p-5 border-t border-emerald-500/20 bg-[#0d1726]/95 backdrop-blur-md flex flex-col-reverse sm:flex-row gap-2.5">
                  <button 
                    onClick={() => handleAdjustPlan(suggestedMeal.type as any)}
                    disabled={!!loadingMeal}
                    className="flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 font-bold text-xs sm:text-sm border border-slate-700 transition-colors active:scale-95 disabled:opacity-50"
                  >
                    <RotateCcw className={`w-4 h-4 ${loadingMeal ? 'animate-spin' : ''}`} />
                    <span>{isEn ? 'Another Suggestion' : 'Outra Sugestão'}</span>
                  </button>

                  <button 
                    onClick={applyAdjustment}
                    className="flex-1 flex items-center justify-center gap-2 py-3.5 px-5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg shadow-emerald-600/30 active:scale-98 transition-all border border-emerald-400/30"
                  >
                    <Check className="w-4 h-4 sm:w-5 sm:h-5" />
                    <span>{isEn ? 'Swap in Plan (+50 XP)' : 'Trocar no plano (+50 XP)'}</span>
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Toast Notification with createPortal */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {toastMessage && (
            <motion.div
              initial={{ opacity: 0, y: -20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 0.95 }}
              className="fixed top-5 left-1/2 -translate-x-1/2 z-[100000] max-w-md w-full px-4 pointer-events-none"
            >
              <div className="bg-emerald-600 text-white p-4 rounded-2xl shadow-2xl flex items-center gap-3 border border-emerald-400 pointer-events-auto">
                <Sparkles className="w-5 h-5 shrink-0 text-amber-300 animate-pulse" />
                <p className="text-xs font-bold leading-tight">{toastMessage}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Body Stats & Biotype Info */}
      <div className="grid md:grid-cols-2 gap-8">
          <div className="bg-slate-50 dark:bg-slate-900/40 p-8 rounded-[40px] clay-card space-y-6">
              <div className="flex items-center gap-3">
                  <div className="p-3 bg-blue-500/10 text-blue-500 rounded-2xl">
                      <Target className="w-6 h-6" />
                  </div>
                  <h3 className="text-xl font-black text-slate-900 dark:text-white">{isEn ? 'Metabolic Profile' : 'Perfil Metabólico'}</h3>
              </div>
              
              <div className="space-y-4">
                  <div className="flex justify-between items-center p-4 bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-white dark:border-slate-700">
                      <span className="text-sm font-bold text-slate-500">{isEn ? 'Dominant Body Type' : 'Biotipo Dominante'}</span>
                      <span className="px-3 py-1 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 rounded-lg text-xs font-black uppercase tracking-widest">
                        {localizeBodyType(profile.bodyType, isEn)}
                      </span>
                  </div>
                  <div className="flex justify-between items-center p-4 bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-white dark:border-slate-700">
                      <span className="text-sm font-bold text-slate-500">{isEn ? 'Metabolism' : 'Metabolismo'}</span>
                      <span className="px-3 py-1 bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 rounded-lg text-xs font-black uppercase tracking-widest">
                        {localizeMetabolism(profile.metabolism, isEn)}
                      </span>
                  </div>
              </div>

              <div className="p-4 bg-blue-500/5 rounded-2xl border border-blue-500/10">
                <p className="text-xs text-blue-600 dark:text-blue-400 font-medium leading-relaxed">
                    {isEn
                      ? 'Your AI personalizes macronutrients based on this data. If you eat more fat, your next meal adjusts to balance it out.'
                      : 'Sua IA personaliza os macronutrientes com base nessas informações. Se você comeu mais gordura, a próxima refeição será ajustada para compensar.'}
                </p>
              </div>
          </div>

          <div className="bg-emerald-50 dark:bg-emerald-950/20 p-8 rounded-[40px] clay-card space-y-6">
            <div className="flex items-center gap-3">
                <div className="p-3 bg-emerald-500/10 text-emerald-500 rounded-2xl">
                    <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white">{isEn ? 'Nutritionist Tips' : 'Dicas do Nutricionista'}</h3>
            </div>

            <div className="space-y-4 text-sm font-medium text-slate-600 dark:text-slate-300">
                <div className="flex gap-3">
                    <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] shrink-0 mt-1">1</div>
                    <p>{isEn ? 'Keep your food logs always up to date.' : 'Mantenha seus logs de alimentação sempre atualizados.'}</p>
                </div>
                <div className="flex gap-3">
                    <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] shrink-0 mt-1">2</div>
                    <p>{isEn ? 'When eating off-plan, use "Ate Out" so the AI can analyze and compensate.' : 'Ao comer algo fora do plano, use a função "Comi Fora" para que a IA possa analisar e compensar.'}</p>
                </div>
                <div className="flex gap-3">
                    <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] shrink-0 mt-1">3</div>
                    <p>{isEn ? 'Follow the smart swaps suggested when you are in a rush or short on time.' : 'Siga as trocas inteligentes sugeridas quando estiver com pressa ou falta de tempo.'}</p>
                </div>
            </div>
          </div>
      </div>
    </div>
  );
};
