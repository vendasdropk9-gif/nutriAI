import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  CalendarDays, ChefHat, Camera, Dumbbell, ImageIcon, Trophy, Grid, X, 
  Utensils, ShoppingBasket, User, GlassWater, Barcode, Brain, RefreshCw, 
  TrendingUp, Store, Crown, Map as MapIcon, Zap, Activity, Building2, Heart, BookOpen, Leaf,
  ShieldAlert, Scale, Apple, Sprout, Package, Database, Sparkles
} from 'lucide-react';
import { playSfx, vibrate } from '../lib/sensory';

interface NavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface DraggableNavProps {
  activeTab: string;
  onTabChange: (id: any) => void;
  onOpenMore?: () => void;
}

const PRIMARY_NAV_ITEMS: NavItem[] = [
  { id: 'plan', label: 'Plano', icon: <CalendarDays className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'coach', label: 'Chef Malu IA', icon: <ChefHat className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'analyzer', label: 'Analisador de prato', icon: <Camera className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'trainer', label: 'Treino', icon: <Dumbbell className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'evolution', label: 'Evolução', icon: <ImageIcon className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'challenge', label: 'Desafios', icon: <Trophy className="w-4 h-4 sm:w-5 sm:h-5" /> },
  { id: 'more_drawer', label: 'Mais', icon: <Grid className="w-4 h-4 sm:w-5 sm:h-5" /> },
];

const ALL_MODULES_LIST = [
  { id: 'assistant360', label: 'Assistente 360°', icon: <Zap className="w-5 h-5 text-indigo-400" />, desc: 'Visão holística da saúde' },
  { id: 'quickdishes', label: 'Pratos Rápidos', icon: <Sparkles className="w-5 h-5 text-amber-400" />, desc: 'Sugestões express' },
  { id: 'coach', label: 'Chef Malu IA', icon: <ChefHat className="w-5 h-5 text-emerald-400" />, desc: 'Orientação personalizada' },
  { id: 'generator', label: 'Receitas Inteligentes', icon: <Utensils className="w-5 h-5 text-teal-400" />, desc: 'Criação culinária' },
  { id: 'plan', label: 'Plano Alimentar', icon: <CalendarDays className="w-5 h-5 text-blue-400" />, desc: 'Organização de cardápios' },
  { id: 'analyzer', label: 'Analisador de prato', icon: <Camera className="w-5 h-5 text-purple-400" />, desc: 'Cálculo por foto' },
  { id: 'trainer', label: 'Treino', icon: <Dumbbell className="w-5 h-5 text-slate-200" />, desc: 'Exercícios guiados' },
  { id: 'evolution', label: 'Evolução', icon: <ImageIcon className="w-5 h-5 text-indigo-400" />, desc: 'Fotos e medidas' },
  { id: 'challenge', label: 'Desafios', icon: <Trophy className="w-5 h-5 text-amber-500" />, desc: 'Hábitos saudáveis' },
  { id: 'shopping', label: 'Lista de Compras', icon: <ShoppingBasket className="w-5 h-5 text-emerald-500" />, desc: 'Sincronizada' },
  { id: 'market', label: 'Mercados & Ofertas', icon: <Store className="w-5 h-5 text-teal-500" />, desc: 'Sacolões e preços' },
  { id: 'fridge', label: 'Geladeira', icon: <Apple className="w-5 h-5 text-emerald-500" />, desc: 'Gestão de ingredientes' },
  { id: 'pantry', label: 'Despensa', icon: <Package className="w-5 h-5 text-amber-500" />, desc: 'Controle de estoque' },
  { id: 'garden', label: 'Horta Caseira', icon: <Sprout className="w-5 h-5 text-emerald-400" />, desc: 'Cultivo natural' },
  { id: 'herbs', label: 'Fitoterapia & Ervas', icon: <Leaf className="w-5 h-5 text-emerald-600" />, desc: 'Guia medicinal' },
  { id: 'juice', label: 'Sucos & Detox', icon: <GlassWater className="w-5 h-5 text-sky-400" />, desc: 'Bebidas nutritivas' },
  { id: 'habits', label: 'Rastreador de Hábitos', icon: <Activity className="w-5 h-5 text-blue-500" />, desc: 'Sono, água e rotina' },
  { id: 'bloodpressure', label: 'Pressão Arterial', icon: <Heart className="w-5 h-5 text-rose-500" />, desc: 'Cardíaco residencial' },
  { id: 'glucose', label: 'Glicemia Capilar', icon: <Activity className="w-5 h-5 text-emerald-500" />, desc: 'Controle glicêmico' },
  { id: 'barcode', label: 'Scanner de Código', icon: <Barcode className="w-5 h-5 text-slate-300" />, desc: 'Cadastro rápido' },
  { id: 'allergy', label: 'Alergias & Restrições', icon: <ShieldAlert className="w-5 h-5 text-rose-400" />, desc: 'Segurança alimentar' },
  { id: 'comparer', label: 'Comparador', icon: <Scale className="w-5 h-5 text-teal-400" />, desc: 'Lado a lado' },
  { id: 'emotional', label: 'Mente & Fome', icon: <Brain className="w-5 h-5 text-indigo-300" />, desc: 'Autocontrole' },
  { id: 'swaps', label: 'Substituições', icon: <RefreshCw className="w-5 h-5 text-amber-400" />, desc: 'Trocas inteligentes' },
  { id: 'dining', label: 'Restaurantes', icon: <ChefHat className="w-5 h-5 text-purple-400" />, desc: 'Comer fora' },
  { id: 'smartplate', label: 'Mesa & Parcerias', icon: <Utensils className="w-5 h-5 text-emerald-400" />, desc: 'Parceiros' },
  { id: 'frescor', label: 'Mapa de Sacolões', icon: <MapIcon className="w-5 h-5 text-blue-400" />, desc: 'Feiras na região' },
  { id: 'wellness', label: 'Bem-Estar', icon: <Heart className="w-5 h-5 text-rose-400" />, desc: 'Modo relaxamento' },
  { id: 'academies', label: 'Academias', icon: <Building2 className="w-5 h-5 text-slate-400" />, desc: 'Studio e parceiros' },
  { id: 'gamification', label: 'Conquistas', icon: <Trophy className="w-5 h-5 text-amber-500" />, desc: 'XP e status' },
  { id: 'prediction', label: 'Previsão', icon: <TrendingUp className="w-5 h-5 text-blue-400" />, desc: 'Projeção metabólica' },
  { id: 'notes', label: 'Notas', icon: <BookOpen className="w-5 h-5 text-amber-300" />, desc: 'Diário pessoal' },
  { id: 'pricing', label: 'Assinatura Premium', icon: <Crown className="w-5 h-5 text-amber-400" />, desc: 'Sem anúncios' },
  { id: 'profile', label: 'Perfil & Metas', icon: <User className="w-5 h-5 text-slate-300" />, desc: 'Configurações' }
];

export function DraggableNav({ activeTab, onTabChange, onOpenMore }: DraggableNavProps) {
  const [showMoreModal, setShowMoreModal] = useState(false);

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
        aria-label="Barra de Navegação Principal"
        className="w-full relative h-14 md:h-16 flex items-center justify-center bg-white/90 dark:bg-[#0E1520]/95 backdrop-blur-xl border-b border-slate-200/70 dark:border-[#1E293B] shadow-sm shrink-0 transition-all duration-300 overflow-hidden select-none"
      >
        <div
          className="relative flex items-center justify-center gap-2 sm:gap-3 h-full px-4 overflow-x-auto overflow-y-hidden scrollbar-none no-scrollbar w-full max-w-5xl mx-auto"
        >
          {PRIMARY_NAV_ITEMS.map((item) => {
            const isMore = item.id === 'more_drawer';
            const isActive = !isMore && activeTab === item.id;

            return (
              <motion.button
                key={item.id}
                data-id={item.id}
                id={`nav-item-${item.id}`}
                onClick={() => {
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
                <span className="tracking-wide">{item.label}</span>
              </motion.button>
            );
          })}
        </div>
      </nav>

      {/* Internal Self-Contained More Modules Modal */}
      <AnimatePresence>
        {showMoreModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-fade-in">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="w-full max-w-4xl max-h-[85vh] rounded-3xl bg-slate-900 text-white border border-slate-800 shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    <Grid className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-xl font-serif font-bold text-white">Todos os Módulos NutriAI</h3>
                    <p className="text-xs text-slate-400">Acesse qualquer ferramenta, rastreador ou assistente especializado</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => { playSfx('tap'); vibrate(10); setShowMoreModal(false); }}
                  className="p-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white/80 hover:text-white transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Grid */}
              <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                {ALL_MODULES_LIST.map(mod => {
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
                          <span>{mod.label}</span>
                          {isActive && (
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                          )}
                        </h4>
                        <p className="text-[11px] text-slate-400 leading-snug mt-0.5 line-clamp-2">
                          {mod.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-slate-800 bg-slate-950/60 text-center text-xs text-slate-500">
                NutriAI • Plataforma Completa de Saúde e Nutrição Personalizada
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
