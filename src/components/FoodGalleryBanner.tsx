import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronRight, Utensils, Zap, ShoppingCart, ChefHat, Flame, Salad, Soup, Sparkles } from 'lucide-react';
import { prefetchRecipeImages } from '../lib/recipeImagePrefetcher';
import { FoodPhotoSalesFeedback } from './FoodPhotoSalesFeedback';
import { useLanguage } from '../contexts/LanguageContext';

interface FoodSlide {
  id: string;
  image: string;
  name: string;
  nameEn: string;
  benefit: string;
  benefitEn: string;
  calories: string;
  assistantTip: string;
  assistantTipEn: string;
}

const FOOD_SLIDES: FoodSlide[] = [
  {
    id: '1',
    image: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&q=80&w=1200',
    name: 'Bowl Proteico Natural',
    nameEn: 'Natural Protein Bowl',
    benefit: 'Rico em proteína e fibras',
    benefitEn: 'Rich in protein and fiber',
    calories: '320 kcal',
    assistantTip: 'Que tal essa opção leve e nutritiva? 💚',
    assistantTipEn: 'How about this light and nutritious option? 💚'
  },
  {
    id: '2',
    image: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&q=80&w=1200',
    name: 'Salada Gourmet Mediterrânea',
    nameEn: 'Mediterranean Gourmet Salad',
    benefit: 'Antioxidante e refrescante',
    benefitEn: 'Antioxidant-rich and refreshing',
    calories: '280 kcal',
    assistantTip: 'Perfeita pra quem quer emagrecer com saúde.',
    assistantTipEn: 'Perfect for healthy weight loss.'
  },
  {
    id: '3',
    image: 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?auto=format&fit=crop&q=80&w=1200',
    name: 'Prato Fitness de Almoço',
    nameEn: 'Balanced Fitness Lunch Bowl',
    benefit: 'Energia duradoura para o dia',
    benefitEn: 'Sustained energy throughout the day',
    calories: '450 kcal',
    assistantTip: 'Equilíbrio perfeito de macros para seu dia!',
    assistantTipEn: 'Perfect macro balance for your day!'
  },
  {
    id: '4',
    image: 'https://images.unsplash.com/photo-1494390248081-4e55172b3c99?auto=format&fit=crop&q=80&w=1200',
    name: 'Smoothie Tropical Elegante',
    nameEn: 'Tropical Wellness Smoothie',
    benefit: 'Detox e imunidade extra',
    benefitEn: 'Detox and immune support',
    calories: '180 kcal',
    assistantTip: 'Uma delícia para começar o dia com o pé direito.',
    assistantTipEn: 'A delicious way to start your day right.'
  },
  {
    id: '5',
    image: 'https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&q=80&w=1200',
    name: 'Avocado Toast Premium',
    nameEn: 'Premium Avocado Toast',
    benefit: 'Gorduras boas e saciedade',
    benefitEn: 'Healthy fats and lasting satiety',
    calories: '290 kcal',
    assistantTip: 'O café da manhã dos campeões está aqui!',
    assistantTipEn: 'The breakfast of champions is right here!'
  },
  {
    id: '6',
    image: 'https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&q=80&w=1200',
    name: 'Salmão Grelhado com Aspargos',
    nameEn: 'Grilled Salmon with Asparagus',
    benefit: 'Ômega 3 e alto valor proteico',
    benefitEn: 'Omega-3s and high protein',
    calories: '380 kcal',
    assistantTip: 'Uma opção sofisticada para um jantar inesquecível.',
    assistantTipEn: 'A refined option for an unforgettable dinner.'
  },
  {
    id: '7',
    image: 'https://images.unsplash.com/photo-1504754524776-8f4f37790ca0?auto=format&fit=crop&q=80&w=1200',
    name: 'Bowl de Iogurte e Frutas',
    nameEn: 'Yogurt & Fresh Fruit Bowl',
    benefit: 'Probióticos e energia limpa',
    benefitEn: 'Probiotics and clean energy',
    calories: '240 kcal',
    assistantTip: 'Leveza e sabor em cada colherada.',
    assistantTipEn: 'Lightness and flavor in every spoonful.'
  }
];

interface FoodGalleryBannerProps {
  onNavigateToMarket?: () => void;
  isGenerating?: boolean;
  recipesCount?: number;
}

export function FoodGalleryBanner({ onNavigateToMarket, isGenerating = false, recipesCount }: FoodGalleryBannerProps) {
  const { language } = useLanguage();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [prevRecipesCount, setPrevRecipesCount] = useState<number | undefined>(recipesCount);
  const [isPulsing, setIsPulsing] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Pré-carrega no Service Worker as imagens dos pratos do banner para exibição offline imediata
  useEffect(() => {
    prefetchRecipeImages(FOOD_SLIDES.map(s => s.image));
  }, []);

  useEffect(() => {
    if (recipesCount !== undefined) {
      if (prevRecipesCount !== undefined && recipesCount > prevRecipesCount) {
        setIsPulsing(true);
        const timer = setTimeout(() => {
          setIsPulsing(false);
        }, 1500);
        setPrevRecipesCount(recipesCount);
        return () => clearTimeout(timer);
      }
      setPrevRecipesCount(recipesCount);
    }
  }, [recipesCount]);

  const slide = FOOD_SLIDES[currentIndex];

  return (
    <motion.div
      animate={isPulsing ? {
        scale: [1, 1.025, 0.985, 1.01, 1],
        boxShadow: [
          "0 25px 50px -12px rgba(16, 185, 129, 0)",
          "0 0 0 10px rgba(16, 185, 129, 0.4), 0 25px 50px -12px rgba(16, 185, 129, 0.15)",
          "0 0 0 20px rgba(16, 185, 129, 0.2), 0 25px 50px -12px rgba(16, 185, 129, 0.1)",
          "0 0 0 30px rgba(16, 185, 129, 0), 0 25px 50px -12px rgba(16, 185, 129, 0)"
        ]
      } : {}}
      transition={{ duration: 1.2, ease: "easeInOut" }}
      className="relative -mx-4 sm:mx-0 w-[calc(100%+2rem)] sm:w-full h-[260px] sm:h-[360px] md:h-[460px] rounded-2xl sm:rounded-[32px] clay-card md:rounded-[40px] overflow-hidden shadow-2xl shadow-emerald-900/10 mb-8 md:mb-12 bg-white dark:bg-slate-900 transition-all box-border z-10"
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={slide.id}
          initial={{ opacity: 0, scale: 1.1 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1, ease: "easeOut" }}
          className="absolute inset-0"
        >
          {!failedImages[slide.id] ? (
            <img 
              src={slide.image} 
              alt={isEn ? slide.nameEn : slide.name}
              className="w-full h-full object-cover object-center"
              referrerPolicy="no-referrer"
              onError={() => {
                setFailedImages(prev => ({ ...prev, [slide.id]: true }));
              }}
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-indigo-950 via-slate-900 to-emerald-950 flex flex-col items-center justify-center relative overflow-hidden">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.06),transparent_50%)] animate-pulse" />
              <span className="text-4xl sm:text-6xl mb-3 filter drop-shadow-md select-none opacity-80">🥗 🥙 🥩</span>
            </div>
          )}
          {/* Subtle Overlay Gradient */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent md:bg-gradient-to-t md:from-black/80 md:via-black/20 md:to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/20 via-transparent to-transparent hidden md:block" />
        </motion.div>
      </AnimatePresence>

      {/* Content Overlay */}
      <div className="absolute inset-x-0 bottom-0 p-3 sm:p-6 md:p-12 flex flex-col justify-end items-start text-left space-y-1 sm:space-y-2 md:space-y-4 box-border">
        <div className="space-y-1 max-w-full flex flex-col items-start">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            key={`meta-${slide.id}`}
            className="flex flex-wrap items-center justify-start gap-1 pb-1 sm:gap-2 mb-0.5 sm:mb-2"
          >
            <div className="px-2 py-0.5 bg-emerald-500 rounded-full text-[8px] sm:text-[10px] font-bold text-white uppercase tracking-widest whitespace-nowrap">
              {isEn ? 'Healthy Highlight' : 'Destaque Saudável'}
            </div>
            <div className="px-2 py-0.5 bg-white/20 backdrop-blur-md rounded-full text-[8px] sm:text-[10px] font-bold text-white uppercase tracking-widest border border-white/20 whitespace-nowrap">
              {slide.calories}
            </div>
            
            <div className="ml-auto z-30">
              <FoodPhotoSalesFeedback
                productName={isEn ? slide.nameEn : slide.name}
                category="prepared_meal"
                photoUrl={slide.image}
                compact={true}
              />
            </div>
          </motion.div>
          
          <motion.h2 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            key={`title-${slide.id}`}
            className="font-serif text-sm sm:text-2xl md:text-5xl font-bold text-white tracking-tight leading-tight break-words"
          >
            {isEn ? slide.nameEn : slide.name}
          </motion.h2>
          
          <motion.p 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            key={`benefit-${slide.id}`}
            className="hidden sm:block text-white font-sans text-xs sm:text-base md:text-xl max-w-md line-clamp-1 sm:line-clamp-2 md:line-clamp-none break-words"
          >
            {isEn ? slide.benefitEn : slide.benefit}
          </motion.p>

          <motion.button
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            key={`buy-${slide.id}`}
            onClick={onNavigateToMarket}
            className="mt-1 flex items-center gap-1.5 px-2.5 py-1 bg-emerald-500/20 hover:bg-emerald-500 backdrop-blur-md border border-emerald-500/30 text-white rounded-lg sm:rounded-xl font-bold text-[9px] sm:text-xs md:text-sm active:scale-95 transition-all shadow-lg w-fit whitespace-nowrap"
          >
            <ShoppingCart className="w-3 md:w-4 h-3 md:h-4 flex-shrink-0" />
            {isEn ? 'Buy Now' : 'Comprar Agora'}
          </motion.button>
        </div>

        <div className="flex flex-wrap items-center justify-start gap-1.5 sm:gap-4 w-full">
          <button className="flex-1 min-w-[100px] sm:min-w-[120px] max-w-[180px] px-2.5 py-1.5 sm:px-6 sm:py-4 md:px-8 md:py-4 clay-btn rounded-lg md:rounded-2xl font-bold flex items-center justify-center gap-1 active:scale-95 duration-200 shadow-lg text-[9px] sm:text-sm md:text-base">
            <Utensils className="w-3 sm:w-5 h-3 sm:h-5 flex-shrink-0" />
            <span className="truncate">{isEn ? 'View Recipe' : 'Ver Receita'}</span>
            <ChevronRight className="w-3 sm:w-5 h-3 sm:h-5 flex-shrink-0" />
          </button>
        </div>
      </div>

      {/* Progress Indicators */}
      <div className="absolute bottom-3 right-3 md:bottom-8 md:right-12 flex items-center gap-1 md:gap-3">
        {FOOD_SLIDES.map((_, i) => (
          <div 
            key={i}
            onClick={() => setCurrentIndex(i)}
            className={`cursor-pointer transition-all duration-500 rounded-full h-1 md:h-1.5 ${i === currentIndex ? 'w-4 sm:w-8 md:w-10 bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]' : 'w-1.5 sm:w-3 md:w-4 bg-white/30'}`}
          />
        ))}
      </div>
      
      {/* Decorative Blur Accent */}
      <div className="absolute top-8 right-8 w-32 h-32 bg-emerald-500/20 rounded-full blur-3xl pointer-events-none" />

      {/* Culinary Animated Loading Overlay */}
      <AnimatePresence>
        {isGenerating && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="absolute inset-0 bg-slate-950/85 backdrop-blur-md flex flex-col items-center justify-center z-50 text-white p-4"
          >
            {/* Ambient glowing circles */}
            <div className="absolute top-1/4 left-1/4 w-32 h-32 bg-emerald-500/15 rounded-full blur-2xl animate-pulse" />
            <div className="absolute bottom-1/4 right-1/4 w-32 h-32 bg-amber-500/10 rounded-full blur-2xl animate-pulse" />

            <div className="relative flex flex-col items-center max-w-[280px] sm:max-w-md text-center">
              {/* Culinary Icon Carousel / Animation */}
              <div className="relative w-20 h-20 sm:w-24 sm:h-24 mb-4 sm:mb-6 flex items-center justify-center">
                {/* Outer spinning ring */}
                <motion.div 
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 4, ease: "linear" }}
                  className="absolute inset-0 border-2 border-dashed border-emerald-500/50 rounded-full"
                />
                
                {/* Inner glowing ring */}
                <motion.div 
                  animate={{ scale: [1, 1.1, 1], opacity: [0.3, 0.6, 0.3] }}
                  transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
                  className="absolute inset-2 bg-emerald-500/20 rounded-full blur-md"
                />

                {/* Animated Culinary Icons */}
                <div className="absolute inset-0 flex items-center justify-center">
                  <motion.div
                    animate={{
                      y: [-4, 4, -4],
                      rotate: [0, 5, -5, 0],
                    }}
                    transition={{
                      repeat: Infinity,
                      duration: 3,
                      ease: "easeInOut"
                    }}
                    className="relative z-10 text-emerald-400 bg-emerald-500/30 p-3.5 sm:p-4 rounded-2xl border border-emerald-500/40 shadow-lg"
                  >
                    <ChefHat className="w-8 h-8 sm:w-10 sm:h-10" />
                  </motion.div>
                </div>

                {/* Orbiting side-icons */}
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 8, ease: "linear" }}
                  className="absolute inset-0 w-full h-full"
                >
                  <div className="absolute -top-1 left-1/2 -translate-x-1/2 p-1 bg-slate-900 border border-emerald-500/30 rounded-lg text-emerald-400">
                    <Flame className="w-3.5 h-3.5" />
                  </div>
                  <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 p-1 bg-slate-900 border border-emerald-500/30 rounded-lg text-emerald-400">
                    <Salad className="w-3.5 h-3.5" />
                  </div>
                  <div className="absolute top-1/2 -left-1 -translate-y-1/2 p-1 bg-slate-900 border border-emerald-500/30 rounded-lg text-emerald-400">
                    <Soup className="w-3.5 h-3.5" />
                  </div>
                  <div className="absolute top-1/2 -right-1 -translate-y-1/2 p-1 bg-slate-900 border border-emerald-500/30 rounded-lg text-emerald-400">
                    <Utensils className="w-3.5 h-3.5" />
                  </div>
                </motion.div>
              </div>

              {/* Text */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 }}
                className="space-y-1 sm:space-y-2"
              >
                <h3 className="font-serif text-sm sm:text-xl font-bold tracking-wide flex items-center justify-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" />
                  {isEn ? 'NutriAI is Cooking...' : 'NutriAI está Cozinhando...'}
                </h3>
                <p className="text-[10px] sm:text-xs text-slate-300 dark:text-slate-400 font-sans leading-relaxed">
                  {isEn
                    ? 'Generating the best combination of ingredients and macros for your personalized plan.'
                    : 'Gerando a melhor combinação de ingredientes e macros para o seu plano personalizado.'}
                </p>
                
                {/* Chef Tip / Loading Tip ticker */}
                <div className="mt-3 px-3 py-1.5 bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[9px] sm:text-[11px] font-mono rounded-xl max-w-sm mx-auto">
                  {isEn
                    ? '💡 Did you know lemon helps preserve nutrients in leafy greens?'
                    : '💡 Sabia que o limão ajuda a preservar nutrientes de vegetais verdes?'}
                </div>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
