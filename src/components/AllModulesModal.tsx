import React from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, Grid, Utensils, CalendarDays, ShoppingBasket, User, Camera, 
  Sparkles, GlassWater, Barcode, Brain, Trophy, RefreshCw, 
  ChefHat, TrendingUp, Dumbbell, Store, Crown, Map as MapIcon, 
  Zap, Activity, Building2, Heart, BookOpen, Leaf, ShieldAlert, Scale, Apple, Sprout, Image as ImageIcon
} from 'lucide-react';
import { useTranslation } from '../contexts/LanguageContext';
import { playSfx, vibrate } from '../lib/sensory';
import { isTabAllowed } from '../config/featureFlags';

interface AllModulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTab: (tabId: string) => void;
  activeTab: string;
}

const ALL_MODULES_LIST = [
  { id: 'assistant360', label: 'Assistente 360°', labelEn: '360° Assistant', icon: <Zap className="w-5 h-5 text-indigo-400" />, desc: 'Visão holística da saúde', descEn: 'Holistic health overview' },
  { id: 'quickdishes', label: 'Pratos Rápidos', labelEn: 'Quick Recipes', icon: <Sparkles className="w-5 h-5 text-amber-400" />, desc: 'Sugestões express com o que você tem', descEn: 'Express meal ideas with what you have' },
  { id: 'coach', label: 'Coach Nutricional IA', labelEn: 'AI Nutrition Coach', icon: <ChefHat className="w-5 h-5 text-emerald-400" />, desc: 'Orientação personalizada em tempo real', descEn: 'Personalized real-time guidance' },
  { id: 'generator', label: 'Receitas Inteligentes', labelEn: 'Smart Recipes', icon: <Utensils className="w-5 h-5 text-teal-400" />, desc: 'Criação culinária com inteligência', descEn: 'AI-powered culinary creation' },
  { id: 'plan', label: 'Plano Alimentar', labelEn: 'Meal Plan', icon: <CalendarDays className="w-5 h-5 text-blue-400" />, desc: 'Organização de cardápios semanais', descEn: 'Weekly meal planning' },
  { id: 'analyzer', label: 'Analisador de Prato', labelEn: 'Plate Analyzer', icon: <Camera className="w-5 h-5 text-purple-400" />, desc: 'Fotografe e calcule calorias instantaneamente', descEn: 'Snap a photo to calculate calories instantly' },
  { id: 'trainer', label: 'Treino & Atividades', labelEn: 'Workout & Activity', icon: <Dumbbell className="w-5 h-5 text-slate-200" />, desc: 'Exercícios guiados e avatar anatômico', descEn: 'Guided exercises & anatomical avatar' },
  { id: 'evolution', label: 'Evolução Corporal', labelEn: 'Progress', icon: <ImageIcon className="w-5 h-5 text-indigo-400" />, desc: 'Acompanhe fotos e medidas', descEn: 'Track photos and measurements' },
  { id: 'challenge', label: 'Desafios & Metas', labelEn: 'Challenges & Goals', icon: <Trophy className="w-5 h-5 text-amber-500" />, desc: 'Conquiste hábitos saudáveis', descEn: 'Build healthy habits' },
  { id: 'shopping', label: 'Lista de Compras', labelEn: 'Shopping List', icon: <ShoppingBasket className="w-5 h-5 text-emerald-500" />, desc: 'Sincronizada com o plano e preços', descEn: 'Synced with your meal plan' },
  { id: 'market', label: 'Mercados & Ofertas', labelEn: 'Markets & Deals', icon: <Store className="w-5 h-5 text-teal-500" />, desc: 'Compare preços e sacolões próximos', descEn: 'Compare nearby store prices' },
  { id: 'fridge', label: 'Geladeira Inteligente', labelEn: 'Smart Fridge', icon: <Apple className="w-5 h-5 text-emerald-500" />, desc: 'Gestão de ingredientes', descEn: 'Ingredient tracking' },
  { id: 'pantry', label: 'Despensa & Validade', labelEn: 'Pantry & Expiry', icon: <Building2 className="w-5 h-5 text-amber-500" />, desc: 'Controle de desperdício e estoque', descEn: 'Inventory & waste prevention' },
  { id: 'garden', label: 'Horta Caseira', labelEn: 'Home Garden', icon: <Sprout className="w-5 h-5 text-emerald-400" />, desc: 'Cultivo de temperos e hortaliças', descEn: 'Grow herbs and vegetables at home' },
  { id: 'herbs', label: 'Fitoterapia & Ervas', labelEn: 'Herbs & Teas', icon: <Leaf className="w-5 h-5 text-emerald-600" />, desc: 'Guia medicinal natural', descEn: 'Natural medicinal guide' },
  { id: 'juice', label: 'Sucos & Detox', labelEn: 'Juices & Detox', icon: <GlassWater className="w-5 h-5 text-sky-400" />, desc: 'Bebidas nutritivas e refrescantes', descEn: 'Refreshing nutrient-rich drinks' },
  { id: 'habits', label: 'Rastreador de Hábitos', labelEn: 'Habit Tracker', icon: <Activity className="w-5 h-5 text-blue-500" />, desc: 'Sono, água e rotina', descEn: 'Sleep, water & routine' },
  { id: 'bloodpressure', label: 'Pressão Arterial', labelEn: 'Blood Pressure', icon: <Heart className="w-5 h-5 text-rose-500" />, desc: 'Monitoramento cardíaco residencial', descEn: 'Home heart rate monitoring' },
  { id: 'glucose', label: 'Glicemia Capilar', labelEn: 'Blood Glucose', icon: <Activity className="w-5 h-5 text-emerald-500" />, desc: 'Controle glicêmico', descEn: 'Blood sugar tracking' },
  { id: 'barcode', label: 'Leitor de Código de Barras', labelEn: 'Barcode Scanner', icon: <Barcode className="w-5 h-5 text-slate-300" />, desc: 'Cadastro rápido de alimentos', descEn: 'Quick food lookup' },
  { id: 'allergy', label: 'Alergias & Restrições', labelEn: 'Allergies & Restrictions', icon: <ShieldAlert className="w-5 h-5 text-rose-400" />, desc: 'Segurança alimentar rigorosa', descEn: 'Food safety checks' },
  { id: 'comparer', label: 'Comparador de Alimentos', labelEn: 'Food Comparer', icon: <Scale className="w-5 h-5 text-teal-400" />, desc: 'Tabela nutricional lado a lado', descEn: 'Side-by-side nutrition facts' },
  { id: 'emotional', label: 'Fome Emocional & Mente', labelEn: 'Emotional Hunger & Mind', icon: <Brain className="w-5 h-5 text-indigo-300" />, desc: 'Bem-estar mental e autocontrole', descEn: 'Mental wellness & mindful eating' },
  { id: 'swaps', label: 'Substituições Saudáveis', labelEn: 'Healthy Swaps', icon: <RefreshCw className="w-5 h-5 text-amber-400" />, desc: 'Trocas inteligentes na cozinha', descEn: 'Smart kitchen alternatives' },
  { id: 'dining', label: 'Guia de Restaurantes', labelEn: 'Dining Out Guide', icon: <ChefHat className="w-5 h-5 text-purple-400" />, desc: 'Opções fit ao comer fora', descEn: 'Healthy options when eating out' },
  { id: 'smartplate', label: 'Mesa & Parcerias', labelEn: 'Smart Table & Partners', icon: <Utensils className="w-5 h-5 text-emerald-400" />, desc: 'Rede de parceiros locais', descEn: 'Local partner network' },
  { id: 'frescor', label: 'Mapa de Sacolões', labelEn: 'Produce Map', icon: <MapIcon className="w-5 h-5 text-blue-400" />, desc: 'Feiras e hortifrúti na região', descEn: 'Local farmers markets' },
  { id: 'wellness', label: 'Bem-Estar & Descanso', labelEn: 'Wellness & Rest', icon: <Heart className="w-5 h-5 text-rose-400" />, desc: 'Modo relaxamento noturno', descEn: 'Evening relaxation mode' },
  { id: 'academies', label: 'Academias & Studio', labelEn: 'Gyms & Studios', icon: <Building2 className="w-5 h-5 text-slate-400" />, desc: 'Parceiros de treinamento', descEn: 'Training partners' },
  { id: 'gamification', label: 'Conquistas & Níveis', labelEn: 'Achievements & Levels', icon: <Trophy className="w-5 h-5 text-amber-500" />, desc: 'XP e status lendário', descEn: 'XP & milestones' },
  { id: 'prediction', label: 'Previsão de Resultados', labelEn: 'Results Forecast', icon: <TrendingUp className="w-5 h-5 text-blue-400" />, desc: 'Projeção metabólica matemática', descEn: 'Metabolic projection' },
  { id: 'notes', label: 'Notas & Diário', labelEn: 'Notes & Journal', icon: <BookOpen className="w-5 h-5 text-amber-300" />, desc: 'Anotações pessoais', descEn: 'Personal notes' },
  { id: 'pricing', label: 'Assinatura', labelEn: 'Subscription', icon: <Crown className="w-5 h-5 text-amber-400" />, desc: 'Planos Essencial, Pro e Elite', descEn: 'Essential, Pro & Elite plans' },
  { id: 'profile', label: 'Perfil & Metas', labelEn: 'Profile & Settings', icon: <User className="w-5 h-5 text-slate-300" />, desc: 'Seus dados e preferências', descEn: 'Your data and preferences' }
];

export function AllModulesModal({ isOpen, onClose, onSelectTab, activeTab }: AllModulesModalProps) {
  const { language } = useTranslation();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        onClick={() => { playSfx('tap'); vibrate(10); onClose(); }}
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
          className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-2xl lg:max-w-4xl max-h-[85dvh] flex flex-col rounded-3xl bg-slate-900 text-white border border-slate-800 shadow-2xl overflow-hidden mx-auto"
        >
          {/* Modal Header */}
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
              onClick={() => { playSfx('tap'); vibrate(10); onClose(); }}
              aria-label={isEn ? 'Close' : 'Fechar'}
              className="p-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white/80 hover:text-white transition-all cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Grid of Modules */}
          <div className="p-4 sm:p-6 overflow-y-auto flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {ALL_MODULES_LIST.filter(mod => isTabAllowed(mod.id)).map(mod => {
              const isActive = activeTab === mod.id;
              return (
                <button
                  key={mod.id}
                  onClick={() => {
                    playSfx('tap');
                    vibrate(12);
                    onSelectTab(mod.id);
                    onClose();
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
    </AnimatePresence>,
    document.body
  );
}
