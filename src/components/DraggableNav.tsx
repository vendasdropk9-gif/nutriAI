import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  CalendarDays, ChefHat, Camera, Dumbbell, ImageIcon, Trophy, Grid, X, 
  Utensils, ShoppingBasket, User, GlassWater, Barcode, Brain, RefreshCw, 
  TrendingUp, Store, Crown, Map as MapIcon, Zap, Activity, Building2, Heart, BookOpen, Leaf,
  ShieldAlert, Scale, Apple, Sprout, Sparkles, Package, ChevronLeft, ChevronRight
} from 'lucide-react';
import { playSfx, vibrate } from '../lib/sensory';
import { useLanguage } from '../contexts/LanguageContext';
import { isTabAllowed } from '../config/featureFlags';

interface NavItem {
  id: string;
  label: string;
  labelEn: string;
  icon: React.ReactNode;
}

interface DraggableNavProps {
  activeTab: string;
  onTabChange: (id: any) => void;
  onOpenMore?: () => void;
}

const PRIMARY_NAV_ITEMS: NavItem[] = [
  { id: 'plan', label: 'Plano', labelEn: 'Plan', icon: <CalendarDays className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'coach', label: 'Chef Malu IA', labelEn: 'Chef Malu AI', icon: <ChefHat className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'analyzer', label: 'Analisador de prato', labelEn: 'Plate Analyzer', icon: <Camera className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'trainer', label: 'Treino', labelEn: 'Workout', icon: <Dumbbell className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'evolution', label: 'Evolução', labelEn: 'Progress', icon: <ImageIcon className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'challenge', label: 'Desafios', labelEn: 'Challenges', icon: <Trophy className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'more_drawer', label: 'Mais', labelEn: 'More', icon: <Grid className="w-4 h-4 sm:w-5 sm:h-5" /> },
];

const ALL_MODULES_LIST = [
  { id: 'assistant360', label: 'Assistente 360°', labelEn: '360° Assistant', icon: <Zap className="w-5 h-5 text-indigo-400" />, desc: 'Visão holística da saúde', descEn: 'Holistic health overview' },
  { id: 'quickdishes', label: 'Pratos Rápidos', labelEn: 'Quick Recipes', icon: <Sparkles className="w-5 h-5 text-amber-400" />, desc: 'Sugestões rápidas', descEn: 'Express meal ideas' },
  { id: 'coach', label: 'Chef Malu IA', labelEn: 'Chef Malu AI', icon: <ChefHat className="w-5 h-5 text-emerald-400" />, desc: 'Orientação personalizada', descEn: 'Personalized guidance' },
  { id: 'generator', label: 'Receitas Inteligentes', labelEn: 'Smart Recipes', icon: <Utensils className="w-5 h-5 text-teal-400" />, desc: 'Criação culinária', descEn: 'AI culinary creation' },
  { id: 'plan', label: 'Plano Alimentar', labelEn: 'Meal Plan', icon: <CalendarDays className="w-5 h-5 text-blue-400" />, desc: 'Organização de cardápios', descEn: 'Weekly menu planning' },
  { id: 'analyzer', label: 'Analisador de prato', labelEn: 'Plate Analyzer', icon: <Camera className="w-5 h-5 text-purple-400" />, desc: 'Cálculo por foto', descEn: 'Photo calorie analysis' },
  { id: 'trainer', label: 'Treino', labelEn: 'Workout', icon: <Dumbbell className="w-5 h-5 text-slate-200" />, desc: 'Exercícios guiados', descEn: 'Guided exercises' },
  { id: 'evolution', label: 'Evolução', labelEn: 'Progress', icon: <ImageIcon className="w-5 h-5 text-indigo-400" />, desc: 'Fotos e medidas', descEn: 'Photos & measurements' },
  { id: 'challenge', label: 'Desafios', labelEn: 'Challenges', icon: <Trophy className="w-5 h-5 text-amber-500" />, desc: 'Hábitos saudáveis', descEn: 'Healthy habits' },
  { id: 'shopping', label: 'Lista de Compras', labelEn: 'Shopping List', icon: <ShoppingBasket className="w-5 h-5 text-emerald-500" />, desc: 'Sincronizada', descEn: 'Synced with your plan' },
  { id: 'market', label: 'Mercados & Ofertas', labelEn: 'Markets & Deals', icon: <Store className="w-5 h-5 text-teal-500" />, desc: 'Sacolões e preços', descEn: 'Produce & prices' },
  { id: 'fridge', label: 'Geladeira', labelEn: 'Fridge', icon: <Apple className="w-5 h-5 text-emerald-500" />, desc: 'Gestão de ingredientes', descEn: 'Ingredient tracking' },
  { id: 'pantry', label: 'Despensa', labelEn: 'Pantry', icon: <Package className="w-5 h-5 text-amber-500" />, desc: 'Controle de estoque', descEn: 'Inventory & expiry' },
  { id: 'garden', label: 'Horta Caseira', labelEn: 'Home Garden', icon: <Sprout className="w-5 h-5 text-emerald-400" />, desc: 'Cultivo natural', descEn: 'Grow herbs naturally' },
  { id: 'herbs', label: 'Fitoterapia & Ervas', labelEn: 'Herbs & Teas', icon: <Leaf className="w-5 h-5 text-emerald-600" />, desc: 'Guia medicinal', descEn: 'Medicinal plant guide' },
  { id: 'juice', label: 'Sucos Naturais', labelEn: 'Juices & Detox', icon: <GlassWater className="w-5 h-5 text-sky-400" />, desc: 'Bebidas nutritivas', descEn: 'Nutrient-rich drinks' },
  { id: 'habits', label: 'Rastreador de Hábitos', labelEn: 'Habit Tracker', icon: <Activity className="w-5 h-5 text-blue-500" />, desc: 'Sono, água e rotina', descEn: 'Sleep, water & routine' },
  { id: 'bloodpressure', label: 'Pressão Arterial', labelEn: 'Blood Pressure', icon: <Heart className="w-5 h-5 text-rose-500" />, desc: 'Cardíaco residencial', descEn: 'Home heart log' },
  { id: 'glucose', label: 'Glicemia Capilar', labelEn: 'Blood Glucose', icon: <Activity className="w-5 h-5 text-emerald-500" />, desc: 'Controle glicêmico', descEn: 'Glucose monitoring' },
  { id: 'barcode', label: 'Leitor de Código', labelEn: 'Barcode Scanner', icon: <Barcode className="w-5 h-5 text-slate-300" />, desc: 'Cadastro rápido', descEn: 'Quick food lookup' },
  { id: 'allergy', label: 'Alergias & Restrições', labelEn: 'Allergies & Restrictions', icon: <ShieldAlert className="w-5 h-5 text-rose-400" />, desc: 'Segurança alimentar', descEn: 'Food safety checks' },
  { id: 'comparer', label: 'Comparador', labelEn: 'Food Comparer', icon: <Scale className="w-5 h-5 text-teal-400" />, desc: 'Lado a lado', descEn: 'Side-by-side nutrition' },
  { id: 'emotional', label: 'Mente & Fome', labelEn: 'Mind & Hunger', icon: <Brain className="w-5 h-5 text-indigo-300" />, desc: 'Autocontrole', descEn: 'Mindful eating' },
  { id: 'swaps', label: 'Substituições', labelEn: 'Smart Swaps', icon: <RefreshCw className="w-5 h-5 text-amber-400" />, desc: 'Trocas inteligentes', descEn: 'Healthier alternatives' },
  { id: 'dining', label: 'Restaurantes', labelEn: 'Dining Out', icon: <ChefHat className="w-5 h-5 text-purple-400" />, desc: 'Comer fora', descEn: 'Eating out guide' },
  { id: 'smartplate', label: 'Mesa & Parcerias', labelEn: 'Smart Table & Partners', icon: <Utensils className="w-5 h-5 text-emerald-400" />, desc: 'Parceiros', descEn: 'Partner network' },
  { id: 'frescor', label: 'Mapa de Sacolões', labelEn: 'Produce Map', icon: <MapIcon className="w-5 h-5 text-blue-400" />, desc: 'Feiras na região', descEn: 'Local farmers markets' },
  { id: 'wellness', label: 'Bem-Estar', labelEn: 'Wellness', icon: <Heart className="w-5 h-5 text-rose-400" />, desc: 'Modo relaxamento', descEn: 'Relaxation mode' },
  { id: 'academies', label: 'Academias', labelEn: 'Gyms & Studios', icon: <Building2 className="w-5 h-5 text-slate-400" />, desc: 'Estúdios e parceiros', descEn: 'Studios & partners' },
  { id: 'gamification', label: 'Conquistas', labelEn: 'Achievements', icon: <Trophy className="w-5 h-5 text-amber-500" />, desc: 'XP e status', descEn: 'XP & milestones' },
  { id: 'prediction', label: 'Previsão', labelEn: 'Forecast', icon: <TrendingUp className="w-5 h-5 text-blue-400" />, desc: 'Projeção metabólica', descEn: 'Metabolic projection' },
  { id: 'notes', label: 'Notas', labelEn: 'Notes', icon: <BookOpen className="w-5 h-5 text-amber-300" />, desc: 'Diário pessoal', descEn: 'Personal journal' },
  { id: 'pricing', label: 'Assinatura', labelEn: 'Subscription', icon: <Crown className="w-5 h-5 text-amber-400" />, desc: 'Planos Essencial, Pro e Elite', descEn: 'Essential, Pro & Elite plans' },
  { id: 'profile', label: 'Perfil & Metas', labelEn: 'Profile & Settings', icon: <User className="w-5 h-5 text-slate-300" />, desc: 'Configurações', descEn: 'Account & goals' }
];

export function DraggableNav({ activeTab, onTabChange, onOpenMore }: DraggableNavProps) {
  const { language } = useLanguage();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  const [showMoreModal, setShowMoreModal] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{ isDown: boolean; startX: number; scrollLeft: number; didDrag: boolean }>({
    isDown: false,
    startX: 0,
    scrollLeft: 0,
    didDrag: false,
  });

  const updateScrollIndicators = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const maxScroll = Math.max(0, scrollWidth - clientWidth);
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(maxScroll - scrollLeft > 4);
  }, []);

  // Observe container resize & initial mount to reflect horizontal overflow accurately
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    updateScrollIndicators();
    const rafId = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(updateScrollIndicators)
      : 0;

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateScrollIndicators();
      });
      resizeObserver.observe(el);
      if (el.firstElementChild) {
        resizeObserver.observe(el.firstElementChild);
      }
    }

    window.addEventListener('resize', updateScrollIndicators);
    return () => {
      if (rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      window.removeEventListener('resize', updateScrollIndicators);
    };
  }, [updateScrollIndicators]);

  // Support mouse-wheel vertical delta to scroll horizontally when overflowing
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta === 0) return;

      const atLeft = el.scrollLeft <= 0 && delta < 0;
      const atRight = el.scrollLeft >= el.scrollWidth - el.clientWidth - 1 && delta > 0;
      if (!atLeft && !atRight) {
        e.preventDefault();
        el.scrollLeft += delta;
        updateScrollIndicators();
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [updateScrollIndicators]);

  // Automatically scroll active tab into view when activeTab changes
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const activeBtn = Array.from(el.querySelectorAll<HTMLElement>('[data-id]')).find(
      (node) => node.dataset.id === activeTab
    );
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      const timer = setTimeout(updateScrollIndicators, 320);
      return () => clearTimeout(timer);
    }
  }, [activeTab, updateScrollIndicators]);

  const scrollByDirection = (direction: 'left' | 'right') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const step = Math.max(160, Math.round(el.clientWidth * 0.55));
    const delta = direction === 'left' ? -step : step;
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: delta, behavior: 'smooth' });
    } else {
      el.scrollLeft += delta;
    }
    playSfx('tap');
    setTimeout(updateScrollIndicators, 280);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollContainerRef.current;
    if (!el || e.button !== 0) return;
    dragStateRef.current = {
      isDown: true,
      startX: e.pageX,
      scrollLeft: el.scrollLeft,
      didDrag: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    const el = scrollContainerRef.current;
    if (!state.isDown || !el) return;
    const dx = e.pageX - state.startX;
    if (Math.abs(dx) > 5) {
      state.didDrag = true;
    }
    if (state.didDrag) {
      el.scrollLeft = state.scrollLeft - dx;
      updateScrollIndicators();
    }
  };

  const handleMouseUpOrLeave = () => {
    dragStateRef.current.isDown = false;
    setTimeout(() => {
      dragStateRef.current.didDrag = false;
    }, 0);
  };

  useEffect(() => {
    if (!showMoreModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowMoreModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showMoreModal]);

  const handleMoreClick = () => {
    playSfx('tap');
    vibrate(15);
    if (typeof onOpenMore === 'function') {
      try {
        onOpenMore();
      } catch (e) {
        // fallback
      }
    }
    setShowMoreModal(true);
  };

  return (
    <>
      <nav
        id="main-draggable-nav"
        aria-label={isEn ? 'Main Navigation Bar' : 'Barra de Navegação Principal'}
        className="w-full relative h-14 md:h-16 flex items-center bg-white/90 dark:bg-[#0E1520]/95 backdrop-blur-xl border-b border-slate-200/70 dark:border-[#1E293B] shadow-sm shrink-0 transition-all duration-300 overflow-hidden select-none"
      >
        <div className="relative w-full min-w-0 max-w-full md:max-w-[780px] lg:max-w-[1040px] xl:max-w-[1160px] mx-auto h-full flex items-center">
          {/* Left Fade Gradient + Subtle Scroll Arrow */}
          {canScrollLeft && (
            <>
              <div
                aria-hidden="true"
                data-testid="nav-fade-left"
                className="pointer-events-none absolute left-0 top-0 bottom-0 w-10 sm:w-12 bg-gradient-to-r from-white via-white/90 to-transparent dark:from-[#0E1520] dark:via-[#0E1520]/90 dark:to-transparent z-10"
              />
              <button
                type="button"
                aria-label={isEn ? 'Scroll navigation left' : 'Rolar navegação para a esquerda'}
                onClick={() => scrollByDirection('left')}
                className="absolute left-1 z-20 w-7 h-7 rounded-full flex items-center justify-center bg-white/95 dark:bg-slate-800/95 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-sm hover:text-emerald-600 dark:hover:text-emerald-400 active:scale-90 transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Horizontal Scrollable Container (starts at scrollLeft=0 without flex clipping) */}
          <div
            ref={scrollContainerRef}
            data-testid="nav-scroll-container"
            onScroll={updateScrollIndicators}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUpOrLeave}
            onMouseLeave={handleMouseUpOrLeave}
            className="w-full min-w-0 h-full overflow-x-auto overflow-y-hidden flex items-center touch-pan-x scroll-smooth nav-thin-scrollbar cursor-grab active:cursor-grabbing"
          >
            <div className="flex items-center justify-center gap-2 sm:gap-3 w-max min-w-full px-4 sm:px-6 mx-auto">
              {PRIMARY_NAV_ITEMS.filter(item => item.id === 'more_drawer' || isTabAllowed(item.id)).map((item) => {
                const isMore = item.id === 'more_drawer';
                const isActive = !isMore && activeTab === item.id;

                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    data-id={item.id}
                    id={`nav-item-${item.id}`}
                    onClick={() => {
                      if (dragStateRef.current.didDrag) return;
                      if (isMore) {
                        handleMoreClick();
                      } else {
                        onTabChange(item.id);
                        playSfx('tap');
                        vibrate(12);
                      }
                    }}
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.95 }}
                    className={`
                      group flex items-center justify-center gap-2 px-3.5 sm:px-5 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all duration-300 whitespace-nowrap shrink-0 cursor-pointer select-none text-center
                      ${isActive
                        ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 text-white font-bold shadow-md ring-1 ring-emerald-300/40 scale-[1.02]'
                        : isMore
                          ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 font-bold'
                          : 'bg-slate-100/80 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-[#1E293B] border border-slate-200/60 dark:border-slate-800/80'
                      }
                    `}
                  >
                    <span className={`inline-flex items-center justify-center transition-all duration-300 group-hover:scale-110 ${
                      isActive || isMore ? 'text-current scale-110' : 'text-slate-500 dark:text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
                    }`}>
                      {item.icon}
                    </span>
                    <span className="tracking-wide">{isEn ? item.labelEn : item.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Right Fade Gradient + Subtle Scroll Arrow */}
          {canScrollRight && (
            <>
              <div
                aria-hidden="true"
                data-testid="nav-fade-right"
                className="pointer-events-none absolute right-0 top-0 bottom-0 w-10 sm:w-12 bg-gradient-to-l from-white via-white/90 to-transparent dark:from-[#0E1520] dark:via-[#0E1520]/90 dark:to-transparent z-10"
              />
              <button
                type="button"
                aria-label={isEn ? 'Scroll navigation right' : 'Rolar navegação para a direita'}
                onClick={() => scrollByDirection('right')}
                className="absolute right-1 z-20 w-7 h-7 rounded-full flex items-center justify-center bg-white/95 dark:bg-slate-800/95 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-sm hover:text-emerald-600 dark:hover:text-emerald-400 active:scale-90 transition cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </nav>

      {/* Internal Self-Contained More Modules Modal (Portaled to body to escape sticky/backdrop ancestors) */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showMoreModal && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={isEn ? 'All NutriAI Modules' : 'Todos os Módulos NutriAI'}
              onClick={() => { playSfx('tap'); vibrate(10); setShowMoreModal(false); }}
              style={{
                paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))',
                paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
                paddingLeft: 'max(0.75rem, env(safe-area-inset-left, 0px))',
                paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
              }}
              className="fixed inset-0 w-full min-h-screen h-[100dvh] z-[9998] flex items-center justify-center bg-[#020617]/85 backdrop-blur-md animate-fade-in"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-2xl lg:max-w-4xl max-h-[85dvh] rounded-3xl bg-slate-900 text-white border border-slate-800 shadow-2xl flex flex-col overflow-hidden mx-auto"
              >
                {/* Header */}
                <div className="p-4 sm:p-6 border-b border-slate-800 flex items-center justify-between gap-3 bg-slate-950/60">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2.5 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                      <Grid className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-lg sm:text-xl font-serif font-bold text-white">
                        {isEn ? 'All NutriAI Modules' : 'Todos os Módulos NutriAI'}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {isEn ? 'Access any tool, tracker, or specialized assistant' : 'Acesse qualquer ferramenta, rastreador ou assistente especializado'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label={isEn ? 'Close' : 'Fechar'}
                    onClick={() => { playSfx('tap'); vibrate(10); setShowMoreModal(false); }}
                    className="p-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white/80 hover:text-white transition-all cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Grid */}
                <div className="p-4 sm:p-6 overflow-y-auto flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {ALL_MODULES_LIST.filter(mod => isTabAllowed(mod.id)).map(mod => {
                    const isActive = activeTab === mod.id;
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => {
                          playSfx('tap');
                          vibrate(12);
                          onTabChange(mod.id);
                          setShowMoreModal(false);
                        }}
                        className={`p-4 rounded-2xl border text-left flex items-start gap-3.5 transition-all cursor-pointer ${
                          isActive 
                            ? 'bg-emerald-500/20 border-emerald-500 ring-2 ring-emerald-500/30 shadow-lg' 
                            : 'bg-slate-800/60 hover:bg-slate-800 border-slate-700/80 hover:border-slate-600'
                        }`}
                      >
                        <div className="p-2.5 rounded-xl bg-slate-900 shadow-inner shrink-0 mt-0.5">
                          {mod.icon}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="font-bold text-sm text-slate-100 truncate flex items-center gap-2">
                            <span>{isEn ? mod.labelEn : mod.label}</span>
                            {isActive && (
                              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                            )}
                          </h4>
                          <p className="text-[11px] text-slate-400 leading-snug mt-0.5 line-clamp-2">
                            {isEn ? mod.descEn : mod.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Footer */}
                <div className="p-4 border-t border-slate-800 bg-slate-950/60 text-center text-xs text-slate-500">
                  {isEn ? 'NutriAI • Complete Personalized Health & Nutrition Platform' : 'NutriAI • Plataforma Completa de Saúde e Nutrição Personalizada'}
                  <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mt-2 text-[11px] font-bold">
                    <a href="/termos.html" target="_blank" rel="noopener noreferrer" className="underline text-emerald-400 hover:text-emerald-300">
                      {isEn ? 'Terms of Use' : 'Termos de Uso'}
                    </a>
                    <a href="/privacidade.html" target="_blank" rel="noopener noreferrer" className="underline text-emerald-400 hover:text-emerald-300">
                      {isEn ? 'Privacy' : 'Privacidade'}
                    </a>
                    <a href="/reembolso.html" target="_blank" rel="noopener noreferrer" className="underline text-emerald-400 hover:text-emerald-300">
                      {isEn ? 'Refund & Cancellation' : 'Reembolso e Cancelamento'}
                    </a>
                    <a href="/suporte.html" target="_blank" rel="noopener noreferrer" className="underline text-emerald-400 hover:text-emerald-300">
                      {isEn ? 'Support' : 'Suporte'}
                    </a>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
