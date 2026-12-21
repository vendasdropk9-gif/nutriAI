import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, Grid, Utensils, CalendarDays, ShoppingBasket, User, Camera, 
  Sparkles, GlassWater, Barcode, Brain, Trophy, RefreshCw, 
  ChefHat, TrendingUp, Dumbbell, Store, Crown, Map as MapIcon, 
  Zap, Activity, Building2, Heart, BookOpen, Leaf, ShieldAlert, Scale, Apple, Sprout, Image as ImageIcon
} from 'lucide-react';
import { useTranslation } from '../contexts/LanguageContext';
import { playSfx, vibrate } from '../lib/sensory';

interface AllModulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTab: (tabId: string) => void;
  activeTab: string;
}

const ALL_MODULES_LIST = [
  { id: 'assistant360', label: 'Assistente 360°', icon: <Zap className="w-5 h-5 text-indigo-400" />, desc: 'Visão holística da saúde' },
  { id: 'quickdishes', label: 'Pratos Rápidos', icon: <Sparkles className="w-5 h-5 text-amber-400" />, desc: 'Sugestões express com o que você tem' },
  { id: 'coach', label: 'Coach Nutricional IA', icon: <ChefHat className="w-5 h-5 text-emerald-400" />, desc: 'Orientação personalizada em tempo real' },
  { id: 'generator', label: 'Receitas Inteligentes', icon: <Utensils className="w-5 h-5 text-teal-400" />, desc: 'Criação culinária com inteligência' },
  { id: 'plan', label: 'Plano Alimentar', icon: <CalendarDays className="w-5 h-5 text-blue-400" />, desc: 'Organização de cardápios semanais' },
  { id: 'analyzer', label: 'Analisador de Prato', icon: <Camera className="w-5 h-5 text-purple-400" />, desc: 'Fotografe e calcule calorias instantaneamente' },
  { id: 'trainer', label: 'Treino & Atividades', icon: <Dumbbell className="w-5 h-5 text-slate-200" />, desc: 'Exercícios guiados e avatar anatômico' },
  { id: 'evolution', label: 'Evolução Corporal', icon: <ImageIcon className="w-5 h-5 text-indigo-400" />, desc: 'Acompanhe fotos e medidas' },
  { id: 'challenge', label: 'Desafios & Metas', icon: <Trophy className="w-5 h-5 text-amber-500" />, desc: 'Conquiste hábitos saudáveis' },
  { id: 'shopping', label: 'Lista de Compras', icon: <ShoppingBasket className="w-5 h-5 text-emerald-500" />, desc: 'Sincronizada com o plano e preços' },
  { id: 'market', label: 'Mercados & Ofertas', icon: <Store className="w-5 h-5 text-teal-500" />, desc: 'Compare preços e sacolões próximos' },
  { id: 'fridge', label: 'Geladeira Inteligente', icon: <Apple className="w-5 h-5 text-emerald-500" />, desc: 'Gestão de ingredientes' },
  { id: 'pantry', label: 'Despensa & Validade', icon: <Building2 className="w-5 h-5 text-amber-500" />, desc: 'Controle de desperdício e estoque' },
  { id: 'garden', label: 'Horta Caseira', icon: <Sprout className="w-5 h-5 text-emerald-400" />, desc: 'Cultivo de temperos e hortaliças' },
  { id: 'herbs', label: 'Fitoterapia & Ervas', icon: <Leaf className="w-5 h-5 text-emerald-600" />, desc: 'Guia medicinal natural' },
  { id: 'juice', label: 'Sucos & Detox', icon: <GlassWater className="w-5 h-5 text-sky-400" />, desc: 'Bebidas nutritivas e refrescantes' },
  { id: 'habits', label: 'Rastreador de Hábitos', icon: <Activity className="w-5 h-5 text-blue-500" />, desc: 'Sono, água e rotina' },
  { id: 'bloodpressure', label: 'Pressão Arterial', icon: <Heart className="w-5 h-5 text-rose-500" />, desc: 'Monitoramento cardíaco residencial' },
  { id: 'glucose', label: 'Glicemia Capilar', icon: <Activity className="w-5 h-5 text-emerald-500" />, desc: 'Controle glicêmico' },
  { id: 'barcode', label: 'Leitor de Código de Barras', icon: <Barcode className="w-5 h-5 text-slate-300" />, desc: 'Cadastro rápido de alimentos' },
  { id: 'allergy', label: 'Alergias & Restrições', icon: <ShieldAlert className="w-5 h-5 text-rose-400" />, desc: 'Segurança alimentar rigorosa' },
  { id: 'comparer', label: 'Comparador de Alimentos', icon: <Scale className="w-5 h-5 text-teal-400" />, desc: 'Tabela nutricional lado a lado' },
  { id: 'emotional', label: 'Fome Emocional & Mente', icon: <Brain className="w-5 h-5 text-indigo-300" />, desc: 'Bem-estar mental e autocontrole' },
  { id: 'swaps', label: 'Substituições Saudáveis', icon: <RefreshCw className="w-5 h-5 text-amber-400" />, desc: 'Trocas inteligentes na cozinha' },
  { id: 'dining', label: 'Guia de Restaurantes', icon: <ChefHat className="w-5 h-5 text-purple-400" />, desc: 'Opções fit ao comer fora' },
  { id: 'smartplate', label: 'Mesa & Parcerias', icon: <Utensils className="w-5 h-5 text-emerald-400" />, desc: 'Rede de parceiros locais' },
  { id: 'frescor', label: 'Mapa de Sacolões', icon: <MapIcon className="w-5 h-5 text-blue-400" />, desc: 'Feiras e hortifrúti na região' },
  { id: 'wellness', label: 'Bem-Estar & Descanso', icon: <Heart className="w-5 h-5 text-rose-400" />, desc: 'Modo relaxamento noturno' },
  { id: 'academies', label: 'Academias & Studio', icon: <Building2 className="w-5 h-5 text-slate-400" />, desc: 'Parceiros de treinamento' },
  { id: 'gamification', label: 'Conquistas & Níveis', icon: <Trophy className="w-5 h-5 text-amber-500" />, desc: 'XP e status lendário' },
  { id: 'prediction', label: 'Previsão de Resultados', icon: <TrendingUp className="w-5 h-5 text-blue-400" />, desc: 'Projeção metabólica matemática' },
  { id: 'notes', label: 'Notas & Diário', icon: <BookOpen className="w-5 h-5 text-amber-300" />, desc: 'Anotações pessoais' },
  { id: 'pricing', label: 'Assinatura', icon: <Crown className="w-5 h-5 text-amber-400" />, desc: 'Planos Essencial, Pro e Elite' },
  { id: 'profile', label: 'Perfil & Metas', icon: <User className="w-5 h-5 text-slate-300" />, desc: 'Seus dados e preferências' }
];

export function AllModulesModal({ isOpen, onClose, onSelectTab, activeTab }: AllModulesModalProps) {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-fade-in">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="w-full max-w-4xl max-h-[85vh] flex flex-col rounded-3xl bg-slate-900 text-white border border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Modal Header */}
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
              onClick={() => { playSfx('tap'); vibrate(10); onClose(); }}
              className="p-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white/80 hover:text-white transition-all cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Grid of Modules */}
          <div className="p-6 overflow-y-auto flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
            {ALL_MODULES_LIST.map(mod => {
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
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mt-2 text-[11px] font-bold">
              <a href="/termos.html" target="_blank" rel="noopener noreferrer" className="underline text-emerald-400 hover:text-emerald-300">Termos de Uso</a>
              <a href="/privacidade.html" target="_blank" rel="noopener noreferrer" className="underline text-emerald-400 hover:text-emerald-300">Privacidade</a>
              <a href="/reembolso.html" target="_blank" rel="noopener noreferrer" className="underline text-emerald-400 hover:text-emerald-300">Reembolso e Cancelamento</a>
              <a href="/suporte.html" target="_blank" rel="noopener noreferrer" className="underline text-emerald-400 hover:text-emerald-300">Suporte</a>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
