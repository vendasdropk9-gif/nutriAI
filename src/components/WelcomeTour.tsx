import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Sparkles, Utensils, ChefHat, ArrowRight, ArrowLeft,
  Check, X, Zap, Lightbulb, HeartPulse,
  Refrigerator, Activity, BookOpen, Volume2, VolumeX, ShieldCheck,
  Scan, Camera, Droplets, Dumbbell, ShoppingCart, HelpCircle,
  Clock, Flame, Apple, Brain, Smile, Package, ExternalLink,
  RotateCcw, TrendingDown, CheckCircle, MapPin, Scale,
  Mic, MicOff
} from 'lucide-react';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, stopSpeech, resolveAutoLocale } from '../lib/speech';
import { startIntroJsTour } from '../lib/introTour';
import { useLanguage } from '../contexts/LanguageContext';
import { SHOW_EXTRAS, isTabAllowed } from '../config/featureFlags';

interface WelcomeTourProps {
  onFinish?: () => void;
  onNavigateTab?: (tab: string) => void;
}

interface FeatureHighlight {
  icon: React.ReactNode;
  title: string;
  description: string;
  badge?: string;
  tagColor?: string;
}

interface TourStep {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  targetSelector?: string;
  secondaryTargetSelector?: string;
  targetButtonName?: string;
  preferredArrowDirection?: 'up' | 'down' | 'left' | 'right' | 'auto';
  icon: React.ReactNode;
  badge: string;
  primaryActionLabel: string;
  suggestedTab?: string;
  highlights?: FeatureHighlight[];
  proTip?: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    title: 'Bem-vindo ao NutriAI!',
    subtitle: 'Seu ecossistema completo de nutrição, economia e culinária inteligente.',
    description: 'O NutriAI foi desenvolvido para simplificar sua alimentação diária com inteligência artificial de ponta, acompanhamento de saúde em tempo real, lista de compras inteligente e monitor de preços.',
    icon: <Sparkles className="w-6 h-6 text-emerald-500 animate-pulse" />,
    badge: 'Visão Geral & Início Rápido',
    primaryActionLabel: 'Ver Lista de Compras',
    highlights: [
      {
        icon: <ShoppingCart className="w-4 h-4 text-emerald-500" />,
        title: 'Lista de Compras Inteligente',
        description: 'Organize itens por categorias, estime gastos e sincronize com ingredientes da despensa e receitas.',
        tagColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      },
      {
        icon: <TrendingDown className="w-4 h-4 text-teal-500" />,
        title: 'Monitor de Preços & Mercados',
        description: 'Compare valores entre redes locais, acompanhe ofertas de hortifrúti e receba trocas econômicas.',
        tagColor: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20'
      },
      {
        icon: <ChefHat className="w-4 h-4 text-amber-500" />,
        title: 'Chef IA & Gerador Mágico',
        description: 'Crie refeições saudáveis com o que você já tem em casa com cálculo preciso de calorias e macros.',
        tagColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
      },
      {
        icon: <Package className="w-4 h-4 text-emerald-500" />,
        title: 'Scanner de Despensa & Validades',
        description: 'Cadastre alimentos por código de barras, controle validades e evite o desperdício com receitas inteligentes.',
        tagColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      }
    ],
    proTip: 'Dica: Neste tour, você pode navegar pelos tooltips interativos ou usar as setas luminosas direcionais.'
  },
  {
    id: 'shopping-list',
    title: 'Lista de Compras Inteligente',
    subtitle: 'Praticidade, estimativa de custos e zero itens esquecidos no mercado.',
    description: 'Observe a seta apontando para a aba Lista de Compras na barra de navegação. Aqui você organiza itens por corredores (hortifrúti, laticínios, carnes), sincroniza ingredientes de receitas e calcula o valor previsto do carrinho.',
    targetSelector: '#nav-item-shopping',
    secondaryTargetSelector: '#nav-item-shopping',
    targetButtonName: 'Aba Lista de Compras',
    preferredArrowDirection: 'up',
    suggestedTab: 'shopping',
    icon: <ShoppingCart className="w-6 h-6 text-emerald-500 animate-pulse" />,
    badge: 'Lista de Compras',
    primaryActionLabel: 'Ver Monitor de Preços',
    highlights: [
      {
        icon: <Sparkles className="w-4 h-4 text-emerald-500" />,
        title: 'Sincronização com Receitas',
        description: 'Adicione todos os ingredientes que faltam para preparar uma receita com um único toque.',
        tagColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      },
      {
        icon: <TrendingDown className="w-4 h-4 text-teal-500" />,
        title: 'Previsão de Gastos',
        description: 'Acompanhe a estimativa do valor total da compra em tempo real conforme adiciona produtos.',
        tagColor: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20'
      },
      {
        icon: <CheckCircle className="w-4 h-4 text-sky-500" />,
        title: 'Modo Supermercado',
        description: 'Checklist interativo com toque rápido para marcar o que já colocou no carrinho físico.',
        tagColor: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20'
      }
    ],
    proTip: 'Dica: Ao marcar um item como comprado, você pode transferi-lo diretamente para sua Despensa.'
  },
  {
    id: 'price-monitor',
    title: 'Monitor de Preços & Sacolões',
    subtitle: 'Compare preços e economize com ofertas locais.',
    description: 'Observe a seta apontando para a aba de Mercados e Preços. Acompanhe a cotação de itens da cesta básica, veja ofertas de feiras e sacolões próximos e encontre substituições mais baratas para economizar.',
    targetSelector: '#nav-item-market',
    secondaryTargetSelector: '#nav-item-comparer',
    targetButtonName: 'Aba Monitor de Preços / Mercados',
    preferredArrowDirection: 'up',
    suggestedTab: 'market',
    icon: <TrendingDown className="w-6 h-6 text-teal-500 animate-pulse" />,
    badge: 'Monitor de Preços',
    primaryActionLabel: 'Ver Gerador de Receitas',
    highlights: [
      {
        icon: <TrendingDown className="w-4 h-4 text-teal-500" />,
        title: 'Economizômetro',
        description: 'Descubra quanto você economiza ao substituir marcas ou escolher redes mais em conta.',
        tagColor: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20'
      },
      {
        icon: <MapPin className="w-4 h-4 text-emerald-500" />,
        title: 'Ofertas da Sua Região',
        description: 'Mapeamento de feiras livres, quitandas e supermercados com os melhores preços.',
        tagColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      },
      {
        icon: <Scale className="w-4 h-4 text-amber-500" />,
        title: 'Custo por Nutriente',
        description: 'Compare fontes proteicas e vegetais pelo melhor custo-benefício por porção.',
        tagColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
      }
    ],
    proTip: 'Consulte o monitor antes de montar a lista de compras para aproveitar as promoções do dia.'
  },
  {
    id: 'chef-recipes',
    title: 'Gerador de Refeições & Chef Mágico IA',
    subtitle: 'Receitas criadas em segundos com o que você tem na cozinha.',
    description: 'Observe a seta apontando para o botão flutuante com o chapéu de chef no canto inferior direito e para a aba de Receitas no menu. Basta tocar para ditar ou digitar seus ingredientes e receber refeições balanceadas instantaneamente.',
    targetSelector: '#chef-magic-fab-btn',
    secondaryTargetSelector: '#nav-item-generator',
    targetButtonName: 'Botão Chef Mágico (Flutuante)',
    preferredArrowDirection: 'right',
    suggestedTab: 'generator',
    icon: <ChefHat className="w-6 h-6 text-amber-500 animate-pulse" />,
    badge: 'Gerador de Refeições',
    primaryActionLabel: 'Ver Rastreador de Hábitos',
    highlights: [
      {
        icon: <Apple className="w-4 h-4 text-emerald-500" />,
        title: 'Filtros por Objetivo',
        description: 'Emagrecimento, Hipertrofia, Diabéticos, Low Carb, Vegetariano, Sem Glúten e Detox.',
        tagColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      },
      {
        icon: <Clock className="w-4 h-4 text-sky-500" />,
        title: 'Timers de Cozimento Integrados',
        description: 'Cada etapa possui cronômetros automáticos para você nunca queimar um prato.',
        tagColor: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20'
      },
      {
        icon: <Volume2 className="w-4 h-4 text-amber-500" />,
        title: 'Comandos de Voz Mãos-Livres',
        description: 'Peça para a Malu avançar passos enquanto você cozinha sem precisar tocar na tela.',
        tagColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
      },
      {
        icon: <Flame className="w-4 h-4 text-rose-500" />,
        title: 'Tabela Nutricional Completa',
        description: 'Calorias, proteínas, carboidratos, gorduras, fibras e micronutrientes calculados na hora.',
        tagColor: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
      }
    ],
    proTip: 'Você pode tocar no botão flutuante a qualquer momento, em qualquer tela, para gerar uma receita de emergência.'
  },
  {
    id: 'habits-tracker',
    title: 'Rastreador de Hábitos & Metas Diárias',
    subtitle: 'Hidratação, sono, passos, queima calórica e streaks de constância.',
    description: 'Observe a seta apontando para a aba de Hábitos na barra de navegação. Aqui você registra seu consumo de água copo a copo, acompanha seu jejum intermitente e monitora sua evolução diária com gráficos interativos.',
    targetSelector: '#nav-item-habits',
    secondaryTargetSelector: '#nav-item-habits',
    targetButtonName: 'Aba Rastreador de Hábitos',
    preferredArrowDirection: 'up',
    suggestedTab: 'habits',
    icon: <Activity className="w-6 h-6 text-rose-500 animate-pulse" />,
    badge: 'Rastreador de Hábitos',
    primaryActionLabel: 'Ver Scanner de Despensa',
    highlights: [
      {
        icon: <Droplets className="w-4 h-4 text-sky-500" />,
        title: 'Meta de Água & Lembretes',
        description: 'Controle em tempo real de hidratação com progresso e notificações push.',
        tagColor: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20'
      },
      {
        icon: <Flame className="w-4 h-4 text-orange-500" />,
        title: 'Streaks & Dias Consecutivos',
        description: 'Mantenha sua disciplina e acumule pontos no ranking da comunidade.',
        tagColor: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20'
      },
      {
        icon: <HeartPulse className="w-4 h-4 text-rose-500" />,
        title: 'Sono & Atividade Física',
        description: 'Registre horas dormidas e gasto calórico para balancear sua alimentação.',
        tagColor: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
      }
    ],
    proTip: 'Ative alertas push nos horários do seu perfil para ser lembrado automaticamente de beber água.'
  },
  {
    id: 'pantry-scanner',
    title: 'Scanner de Despensa & Validades',
    subtitle: 'Controle de estoque inteligente e zero desperdício de comida.',
    description: 'Observe a seta apontando para o botão da Despensa na barra de navegação. Aqui você lê códigos de barras de produtos com a câmera, registra datas de vencimento com alertas visuais e ganha sugestões de receitas para aproveitar itens que estão sobrando.',
    targetSelector: '#nav-item-pantry',
    secondaryTargetSelector: '#subtab-pantry-scanner-btn',
    targetButtonName: 'Botão Scanner de Despensa',
    preferredArrowDirection: 'up',
    suggestedTab: 'pantry',
    icon: <Package className="w-6 h-6 text-emerald-500 animate-pulse" />,
    badge: 'Scanner de Despensa',
    primaryActionLabel: 'Ver Geladeira Inteligente',
    highlights: [
      {
        icon: <Scan className="w-4 h-4 text-indigo-500" />,
        title: 'Leitor de Código de Barras',
        description: 'Aponte a câmera para a embalagem e a IA reconhece o produto, peso e nutrientes.',
        tagColor: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20'
      },
      {
        icon: <Sparkles className="w-4 h-4 text-amber-500" />,
        title: 'Receitas Anti-Desperdício',
        description: 'Descubra pratos criativos usando prioritariamente os ingredientes mais próximos do vencimento.',
        tagColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
      },
      {
        icon: <ShoppingCart className="w-4 h-4 text-emerald-500" />,
        title: 'Lista de Compras Automática',
        description: 'Envie itens em falta diretamente da despensa para a sua lista com apenas 1 clique.',
        tagColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      },
      {
        icon: <ChefHat className="w-4 h-4 text-teal-500" />,
        title: 'Chef Malu de Plantão',
        description: 'Tire dúvidas culinárias sobre ponto de cozimento, substituições de temperos e conservação.',
        tagColor: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20'
      }
    ],
    proTip: 'Toque em "Minha Despensa" para filtrar seus itens por categoria (grãos, laticínios, conservas, temperos).'
  },
  {
    id: 'fridge-camera',
    title: 'Geladeira Inteligente com Câmera IA',
    subtitle: 'Fotografe o interior da geladeira ou seu prato pronto.',
    description: 'Observe a seta apontando para a aba "Geladeira". A inteligência visual analisa fotos para inventariar o que você guardou, identifica sobras e calcula a densidade calórica e equilíbrio do seu prato em segundos.',
    targetSelector: '#nav-item-fridge',
    secondaryTargetSelector: '#nav-item-analyzer',
    targetButtonName: 'Botão Minha Geladeira',
    preferredArrowDirection: 'up',
    suggestedTab: 'fridge',
    icon: <Refrigerator className="w-6 h-6 text-sky-500 animate-pulse" />,
    badge: 'Geladeira & Visão IA',
    primaryActionLabel: 'Ver Assistente por Voz',
    highlights: [
      {
        icon: <Camera className="w-4 h-4 text-teal-500" />,
        title: 'Reconhecimento Visual Instantâneo',
        description: 'Basta uma foto rápida para a IA carregar os alimentos detectados sem precisar digitar nada.',
        tagColor: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20'
      },
      {
        icon: <Utensils className="w-4 h-4 text-emerald-500" />,
        title: 'Análise de Prato Pronto',
        description: 'Tire foto do seu almoço ou jantar e descubra a distribuição de carboidratos, proteínas e gorduras.',
        tagColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      },
      {
        icon: <Droplets className="w-4 h-4 text-blue-500" />,
        title: 'Controle de Frescor',
        description: 'Monitore quais vegetais e carnes precisam ser consumidos primeiro para preservar os nutrientes.',
        tagColor: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20'
      }
    ],
    proTip: 'Dentro da aba Geladeira você encontra os botões "Escanear Alimentos" e "Receitas Sugeridas".'
  },
  {
    id: 'voice-assistant',
    title: 'Assistente Chef Malu & Controle de Áudio',
    subtitle: 'Voz natural Aoede em português e controle de volume independente.',
    description: 'Observe a seta apontando para o botão de Feedback e Som no cabeçalho superior. A assistente Malu fala naturalmente, lê receitas passo a passo e permite regular o volume da síntese de voz de forma separada do som geral do seu aparelho.',
    targetSelector: '#header-feedback-trigger-btn',
    secondaryTargetSelector: '#header-feedback-trigger-btn',
    targetButtonName: 'Voz da Malu & Feedback',
    preferredArrowDirection: 'up',
    suggestedTab: 'assistant360',
    icon: <Volume2 className="w-6 h-6 text-teal-500 animate-pulse" />,
    badge: 'Voz Real Aoede',
    primaryActionLabel: 'Ver Modo de Leitura',
    highlights: [
      {
        icon: <Volume2 className="w-4 h-4 text-emerald-500" />,
        title: 'Voz Brasileira Humanizada',
        description: 'Pronúncia clara, expressiva e acolhedora em todas as dicas e instruções de preparo.',
        tagColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      },
      {
        icon: <Zap className="w-4 h-4 text-indigo-500" />,
        title: 'Slider de Volume Independente',
        description: 'Ajuste a voz da IA de 0% (mudo) a 100% sem afetar vídeos ou músicas em segundo plano.',
        tagColor: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20'
      },
      {
        icon: <Brain className="w-4 h-4 text-amber-500" />,
        title: 'Assistente 360°',
        description: 'Tire dúvidas nutricionais, peça planos de refeição rápidos ou solicite motivação para treinar.',
        tagColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
      }
    ],
    proTip: 'No modal de feedback você pode clicar em "Testar" para ouvir uma frase de calibração sonora.'
  },
  {
    id: 'accessibility',
    title: 'Modo de Leitura & Acessibilidade',
    subtitle: 'Conforto visual, letras grandes e alto contraste.',
    description: 'Observe a seta apontando para o botão de livro no cabeçalho. Ative o Modo de Leitura para ampliar fontes (até 30px), aplicar fundo contrastante e usar checklists ampliados para seguir qualquer receita com tranquilidade.',
    targetSelector: '#header-reading-mode-toggle-btn',
    targetButtonName: 'Modo de Leitura (Livro)',
    preferredArrowDirection: 'up',
    icon: <BookOpen className="w-6 h-6 text-emerald-500 animate-pulse" />,
    badge: 'Inclusão & Acessibilidade',
    primaryActionLabel: 'Ver Perfil & Concluir',
    highlights: [
      {
        icon: <BookOpen className="w-4 h-4 text-emerald-500" />,
        title: 'Letras Grandes & Nítidas',
        description: 'Ajuste a escala tipográfica para ler com facilidade mesmo de longe na bancada da cozinha.',
        tagColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      },
      {
        icon: <Check className="w-4 h-4 text-sky-500" />,
        title: 'Checklist com Toque Fácil',
        description: 'Marque ingredientes e passos concluídos em grandes botões táteis.',
        tagColor: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20'
      },
      {
        icon: <ShieldCheck className="w-4 h-4 text-amber-500" />,
        title: 'Contrastes Preto & Branco ou Amarelo',
        description: 'Ideal para ambientes muito claros ou usuários com sensibilidade à luz.',
        tagColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
      }
    ],
    proTip: 'O modo de leitura pode ser ativado e desativado com 1 toque no ícone de livro a qualquer hora.'
  },
  {
    id: 'user-profile',
    title: 'Perfil, Metas & Personalização',
    subtitle: 'Ajuste peso, objetivos, restrições e reveja este guia quando quiser.',
    description: 'Observe a seta apontando para o avatar de perfil no topo. No seu perfil você configura se o seu foco é perda de peso, hipertrofia, controle de glicemia, além de poder reiniciar este tour interativo a qualquer momento.',
    targetSelector: '#header-user-avatar-btn',
    secondaryTargetSelector: '#nav-item-profile',
    targetButtonName: 'Foto & Dados de Perfil',
    preferredArrowDirection: 'up',
    suggestedTab: 'profile',
    icon: <Smile className="w-6 h-6 text-amber-500 animate-bounce" />,
    badge: 'Seu Perfil & Metas',
    primaryActionLabel: 'Concluir Tour & Começar!',
    highlights: [
      {
        icon: <Activity className="w-4 h-4 text-rose-500" />,
        title: 'Metas Calóricas & Macros',
        description: 'A IA calcula automaticamente sua Taxa Metabólica Basal e gramas de proteína recomendadas.',
        tagColor: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
      },
      {
        icon: <ShieldCheck className="w-4 h-4 text-emerald-500" />,
        title: 'Restrições e Alergias',
        description: 'Cadastre intolerância a lactose, doença celíaca ou opções veganas para filtrar tudo.',
        tagColor: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
      },
      {
        icon: <RotateCcw className="w-4 h-4 text-indigo-500" />,
        title: 'Reiniciar Guia Interativo',
        description: 'Dentro do perfil você encontra o botão para rever este tour com setas a qualquer momento.',
        tagColor: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20'
      }
    ],
    proTip: 'Parabéns! Agora você conhece todos os principais atalhos do NutriAI para transformar sua saúde.'
  }
];

const TOUR_STEPS_EN: Record<string, {
  title: string;
  subtitle: string;
  description: string;
  targetButtonName?: string;
  badge: string;
  primaryActionLabel: string;
  proTip?: string;
  highlights?: Array<{ title: string; description: string }>;
}> = {
  welcome: {
    title: 'Welcome to NutriAI!',
    subtitle: 'Your complete ecosystem for nutrition, savings, and smart cooking.',
    description: 'NutriAI was built to simplify your daily eating with cutting-edge AI, real-time health tracking, a smart shopping list, and a price monitor.',
    badge: 'Overview & Quick Start',
    primaryActionLabel: 'See Shopping List',
    proTip: 'Tip: In this tour, you can browse interactive tooltips or follow the glowing directional arrows.',
    highlights: [
      { title: 'Smart Shopping List', description: 'Organize items by category, estimate spending, and sync with pantry and recipe ingredients.' },
      { title: 'Price Monitor & Markets', description: 'Compare prices across local stores, track produce deals, and get budget-friendly swaps.' },
      { title: 'AI Chef & Magic Generator', description: 'Create healthy meals with what you already have at home with precise calorie and macro calculations.' },
      { title: 'Pantry Scanner & Expiry', description: 'Add foods by barcode, track expiration dates, and cut waste with smart recipes.' },
    ],
  },
  'shopping-list': {
    title: 'Smart Shopping List',
    subtitle: 'Convenience, cost estimates, and zero forgotten items at the store.',
    description: 'Follow the arrow pointing to the Shopping List tab in the navigation bar. Organize items by aisle (produce, dairy, meats), sync recipe ingredients, and estimate your cart total.',
    targetButtonName: 'Shopping List Tab',
    badge: 'Shopping List',
    primaryActionLabel: 'See Price Monitor',
    proTip: 'Tip: When you check off an item as bought, you can move it straight to your Pantry.',
    highlights: [
      { title: 'Recipe Sync', description: 'Add every missing ingredient for a recipe in a single tap.' },
      { title: 'Spending Forecast', description: 'Track the estimated total of your shop in real time as you add products.' },
      { title: 'Supermarket Mode', description: 'Interactive quick-tap checklist to mark what is already in your cart.' },
    ],
  },
  'price-monitor': {
    title: 'Price Monitor & Local Markets',
    subtitle: 'Compare prices and save with local deals.',
    description: 'Follow the arrow pointing to the Markets & Prices tab. Track staple prices, see offers from nearby produce markets, and find cheaper swaps to save.',
    targetButtonName: 'Price Monitor / Markets Tab',
    badge: 'Price Monitor',
    primaryActionLabel: 'See Recipe Generator',
    proTip: 'Check the monitor before building your shopping list to catch today’s deals.',
    highlights: [
      { title: 'Savings Tracker', description: 'See how much you save by swapping brands or picking lower-cost stores.' },
      { title: 'Deals in Your Area', description: 'Map local farmers markets, grocers, and supermarkets with the best prices.' },
      { title: 'Cost per Nutrient', description: 'Compare protein sources and vegetables by best value per serving.' },
    ],
  },
  'chef-recipes': {
    title: 'Meal Generator & AI Magic Chef',
    subtitle: 'Recipes created in seconds from what is in your kitchen.',
    description: 'Follow the arrow pointing to the floating chef-hat button in the bottom-right corner and the Recipes tab. Tap to speak or type your ingredients and get balanced meals instantly.',
    targetButtonName: 'Magic Chef Button (Floating)',
    badge: 'Meal Generator',
    primaryActionLabel: 'See Habit Tracker',
    proTip: 'Tap the floating button anytime, on any screen, to generate a quick emergency recipe.',
    highlights: [
      { title: 'Filters by Goal', description: 'Weight loss, Hypertrophy, Diabetic-friendly, Low Carb, Vegetarian, Gluten-Free, and Detox.' },
      { title: 'Built-In Cooking Timers', description: 'Each step has automatic timers so you never burn a dish.' },
      { title: 'Hands-Free Voice Commands', description: 'Ask Malu to advance steps while you cook without touching the screen.' },
      { title: 'Full Nutrition Table', description: 'Calories, protein, carbs, fats, fiber, and micronutrients calculated live.' },
    ],
  },
  'habits-tracker': {
    title: 'Habit Tracker & Daily Goals',
    subtitle: 'Hydration, sleep, steps, calorie burn, and consistency streaks.',
    description: 'Follow the arrow pointing to the Habits tab in the navigation bar. Log water glass by glass, track intermittent fasting, and monitor your daily progress with interactive charts.',
    targetButtonName: 'Habit Tracker Tab',
    badge: 'Habit Tracker',
    primaryActionLabel: 'See Pantry Scanner',
    proTip: 'Enable push alerts in your profile schedule to be reminded automatically to drink water.',
    highlights: [
      { title: 'Water Goal & Reminders', description: 'Real-time hydration tracking with progress bars and push notifications.' },
      { title: 'Streaks & Consecutive Days', description: 'Stay consistent and earn points on the community leaderboard.' },
      { title: 'Sleep & Physical Activity', description: 'Log hours slept and calories burned to balance your nutrition.' },
    ],
  },
  'pantry-scanner': {
    title: 'Pantry Scanner & Expiry Dates',
    subtitle: 'Smart inventory control and zero food waste.',
    description: 'Follow the arrow pointing to the Pantry button in the navigation bar. Scan product barcodes with your camera, log expiry dates with visual alerts, and get recipes using leftovers.',
    targetButtonName: 'Pantry Scanner Button',
    badge: 'Pantry Scanner',
    primaryActionLabel: 'See Smart Fridge',
    proTip: 'Tap "My Pantry" to filter items by category (grains, dairy, canned goods, spices).',
    highlights: [
      { title: 'Barcode Reader', description: 'Point the camera at the package and AI identifies the product, weight, and nutrients.' },
      { title: 'Zero-Waste Recipes', description: 'Discover creative dishes prioritizing ingredients closest to expiring.' },
      { title: 'Automatic Shopping List', description: 'Send missing items straight from your pantry to your list in 1 click.' },
      { title: 'Chef Malu On Call', description: 'Ask culinary questions on doneness, seasoning swaps, and storage.' },
    ],
  },
  'fridge-camera': {
    title: 'Smart Fridge with AI Camera',
    subtitle: 'Snap your fridge interior or your plated meal.',
    description: 'Follow the arrow pointing to the "Fridge" tab. Visual AI analyzes photos to inventory what you have, spots leftovers, and calculates your plate’s calorie density and balance in seconds.',
    targetButtonName: 'My Fridge Button',
    badge: 'Fridge & AI Vision',
    primaryActionLabel: 'See Voice Assistant',
    proTip: 'Inside the Fridge tab you will find "Scan Foods" and "Suggested Recipes" buttons.',
    highlights: [
      { title: 'Instant Visual Recognition', description: 'One quick photo loads detected foods without typing a thing.' },
      { title: 'Plated Meal Analysis', description: 'Snap lunch or dinner and see the breakdown of carbs, protein, and fats.' },
      { title: 'Freshness Control', description: 'Track which vegetables and meats should be used first to keep nutrients.' },
    ],
  },
  'voice-assistant': {
    title: 'Chef Malu Assistant & Audio Controls',
    subtitle: 'Natural Aoede voice and independent volume control.',
    description: 'Follow the arrow pointing to the Feedback & Sound button in the top header. Malu speaks naturally, reads recipes step by step, and lets you adjust voice volume separately from your device volume.',
    targetButtonName: 'Malu Voice & Feedback',
    badge: 'Real Aoede Voice',
    primaryActionLabel: 'See Reading Mode',
    proTip: 'In the feedback modal you can click "Test" to hear a quick audio calibration phrase.',
    highlights: [
      { title: 'Humanized Voice', description: 'Clear, expressive, and warm pronunciation across every tip and recipe step.' },
      { title: 'Independent Volume Slider', description: 'Adjust AI voice from 0% (mute) to 100% without affecting background media.' },
      { title: '360° Assistant', description: 'Ask nutrition questions, request quick meal plans, or get workout motivation.' },
    ],
  },
  accessibility: {
    title: 'Reading Mode & Accessibility',
    subtitle: 'Visual comfort, large text, and high contrast.',
    description: 'Follow the arrow pointing to the book button in the header. Enable Reading Mode to enlarge fonts (up to 30px), apply high-contrast backgrounds, and use oversized checklists.',
    targetButtonName: 'Reading Mode (Book)',
    badge: 'Inclusion & Accessibility',
    primaryActionLabel: 'See Profile & Finish',
    proTip: 'Reading mode can be toggled on and off with one tap on the book icon anytime.',
    highlights: [
      { title: 'Large & Crisp Type', description: 'Scale typography so it is easy to read across the kitchen counter.' },
      { title: 'Easy-Tap Checklist', description: 'Check off ingredients and completed steps using large touch targets.' },
      { title: 'Black & White or Yellow Contrast', description: 'Ideal for bright rooms or users sensitive to glare.' },
    ],
  },
  'user-profile': {
    title: 'Profile, Goals & Personalization',
    subtitle: 'Set weight, goals, restrictions, and revisit this guide anytime.',
    description: 'Follow the arrow pointing to the profile avatar at the top. Configure whether your focus is weight loss, muscle gain, or blood-sugar control, and restart this interactive tour anytime.',
    targetButtonName: 'Profile Photo & Data',
    badge: 'Your Profile & Goals',
    primaryActionLabel: 'Finish Tour & Start!',
    proTip: 'Congrats! You now know the main NutriAI shortcuts to transform your health.',
    highlights: [
      { title: 'Calorie & Macro Goals', description: 'AI automatically calculates your BMR and recommended protein grams.' },
      { title: 'Restrictions & Allergies', description: 'Add lactose intolerance, celiac disease, or vegan filters everywhere.' },
      { title: 'Restart Interactive Guide', description: 'Inside your profile you can replay this guided arrow tour anytime.' },
    ],
  },
};

const STORAGE_KEY = 'nutri-welcome-tour-completed';

export function WelcomeTour({ onFinish, onNavigateTab }: WelcomeTourProps) {
  const { language } = useLanguage();
  const isEn = String(language || 'pt-BR').toLowerCase().startsWith('en');
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [targetFound, setTargetFound] = useState<boolean>(false);
  const [activeArrowDirection, setActiveArrowDirection] = useState<'up' | 'down' | 'left' | 'right' | 'none'>('none');
  const [arrowPosition, setArrowPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [popoverPositionStyle, setPopoverPositionStyle] = useState<React.CSSProperties>({});
  
  // Web Speech API states
  const [isAudioEnabled, setIsAudioEnabled] = useState<boolean>(true);
  const [isVoiceActive, setIsVoiceActive] = useState<boolean>(false);
  const recognitionRef = useRef<any>(null);

  const visibleSteps = React.useMemo(() => {
    if (SHOW_EXTRAS) return TOUR_STEPS;
    return TOUR_STEPS.filter((s) => !s.suggestedTab || isTabAllowed(s.suggestedTab)).map((s) => {
      if (s.id === 'welcome') {
        return {
          ...s,
          description: 'O NutriAI foi desenvolvido para simplificar sua alimentação diária com inteligência artificial de ponta, acompanhamento nutricional e lista de compras inteligente.',
          highlights: s.highlights?.filter((h) => !/monitor de preços|mercados/i.test(h.title)),
        };
      }
      if (s.id === 'shopping-list') {
        return { ...s, primaryActionLabel: 'Ver Gerador de Receitas' };
      }
      if (s.id === 'chef-recipes') {
        return { ...s, primaryActionLabel: 'Ver Scanner de Despensa' };
      }
      if (s.id === 'fridge-camera') {
        return { ...s, primaryActionLabel: 'Ver Modo de Leitura' };
      }
      return s;
    });
  }, []);

  const rawStep = visibleSteps[currentStepIndex] || visibleSteps[0];
  const enStep = isEn ? TOUR_STEPS_EN[rawStep.id] : undefined;
  const enFilteredHighlights = React.useMemo(() => {
    if (!enStep?.highlights) return undefined;
    if (SHOW_EXTRAS) return enStep.highlights;
    if (rawStep.id === 'welcome') {
      return enStep.highlights.filter((h) => !/price monitor|markets/i.test(h.title));
    }
    return enStep.highlights;
  }, [enStep, rawStep.id]);
  const enDescription = !SHOW_EXTRAS && rawStep.id === 'welcome' && enStep
    ? 'NutriAI was built to simplify your daily eating with cutting-edge AI, nutrition tracking, and a smart shopping list.'
    : enStep?.description;
  const enPrimaryActionLabel = !SHOW_EXTRAS && enStep
    ? (rawStep.id === 'shopping-list'
        ? 'See Recipe Generator'
        : rawStep.id === 'chef-recipes'
        ? 'See Pantry Scanner'
        : rawStep.id === 'fridge-camera'
        ? 'See Reading Mode'
        : enStep.primaryActionLabel)
    : enStep?.primaryActionLabel;

  const step: TourStep = enStep
    ? {
        ...rawStep,
        title: enStep.title,
        subtitle: enStep.subtitle,
        description: enDescription || enStep.description,
        targetButtonName: enStep.targetButtonName ?? rawStep.targetButtonName,
        badge: enStep.badge,
        primaryActionLabel: enPrimaryActionLabel || enStep.primaryActionLabel,
        proTip: enStep.proTip ?? rawStep.proTip,
        highlights: rawStep.highlights?.map((h, i) => ({
          ...h,
          title: enFilteredHighlights?.[i]?.title ?? h.title,
          description: enFilteredHighlights?.[i]?.description ?? h.description,
        })),
      }
    : rawStep;
  const isLastStep = currentStepIndex === visibleSteps.length - 1;

  // Speak step title and description when step changes or opened
  useEffect(() => {
    if (isOpen && isAudioEnabled && step) {
      const tourLang = resolveAutoLocale();
      const textToSpeak = `${step.title}. ${step.description}`;
      speak(textToSpeak, { voice: 'Aoede', lang: tourLang });
    }
    return () => {
      if (!isOpen) {
        stopSpeech();
      }
    };
  }, [isOpen, currentStepIndex, isAudioEnabled]);

  // Speech Recognition setup for voice commands ("próximo", "anterior", "fechar", "repetir")
  useEffect(() => {
    const SpeechRecognitionAPI = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognitionAPI) {
      const tourLang = resolveAutoLocale();
      const isTourEn = tourLang === 'en-US';
      const recognition = new SpeechRecognitionAPI();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = tourLang;

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          transcript += event.results[i][0].transcript;
        }
        const lower = transcript.toLowerCase().trim();

        if (lower.includes('próximo') || lower.includes('next') || lower.includes('avançar')) {
          speak(isTourEn ? 'Next step.' : 'Próximo passo.', { voice: 'Aoede', lang: tourLang });
          handleNext();
        } else if (lower.includes('anterior') || lower.includes('voltar') || lower.includes('back')) {
          speak(isTourEn ? 'Previous step.' : 'Passo anterior.', { voice: 'Aoede', lang: tourLang });
          handlePrev();
        } else if (lower.includes('fechar') || lower.includes('sair') || lower.includes('close')) {
          speak(isTourEn ? 'Closing guide.' : 'Fechando guia.', { voice: 'Aoede', lang: tourLang });
          handleClose(true);
        } else if (lower.includes('repetir') || lower.includes('repeat')) {
          speak(`${step.title}. ${step.description}`, { voice: 'Aoede', lang: tourLang });
        }
      };

      recognition.onerror = () => { setIsVoiceActive(false); };
      recognition.onend = () => { setIsVoiceActive(false); };
      recognitionRef.current = recognition;
    }

    return () => {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (e) {}
      }
    };
  }, [currentStepIndex, step]);

  const toggleVoiceListening = () => {
    const tourLang = resolveAutoLocale();
    const isTourEn = tourLang === 'en-US';
    if (isVoiceActive) {
      recognitionRef.current?.stop();
      setIsVoiceActive(false);
      speak(isTourEn ? 'Tour voice commands disabled.' : 'Comando de voz do tour desativado.', { voice: 'Aoede', lang: tourLang });
    } else {
      try {
        recognitionRef.current?.start();
        setIsVoiceActive(true);
        speak(
          isTourEn
            ? 'Listening for commands. Say next, back, repeat, or close.'
            : 'Ouvindo comandos. Diga próximo, anterior, repetir ou fechar.',
          { voice: 'Aoede', lang: tourLang }
        );
      } catch (e) {
        console.warn("Failed to start tour speech recognition:", e);
      }
    }
  };


  // Auto show tour for new users using Intro.js interactive tooltips
  useEffect(() => {
    try {
      const isCompleted = window.localStorage.getItem(STORAGE_KEY);
      if (!isCompleted) {
        const timer = setTimeout(() => {
          startIntroJsTour({
            forceStart: false,
            onNavigateTab,
            onComplete: () => {
              if (onFinish) onFinish();
            }
          });
        }, 1100);
        return () => clearTimeout(timer);
      }
    } catch (err) {
      console.warn('Could not check tour status:', err);
    }
  }, [onNavigateTab, onFinish]);

  // Allow reopening tour via custom event 'app:openWelcomeTour'
  useEffect(() => {
    const handleReopenTour = (e: Event) => {
      const customEvent = e as CustomEvent<{ mode?: 'introjs' | 'spotlight' }>;
      if (customEvent.detail?.mode === 'introjs') {
        setIsOpen(false);
        setTimeout(() => {
          startIntroJsTour({
            forceStart: true,
            onNavigateTab,
            onComplete: onFinish
          });
        }, 80);
      } else {
        setCurrentStepIndex(0);
        setIsOpen(true);
        playSfx('pop');
        vibrate(20);
      }
    };
    window.addEventListener('app:openWelcomeTour', handleReopenTour as EventListener);
    return () => window.removeEventListener('app:openWelcomeTour', handleReopenTour as EventListener);
  }, [onNavigateTab, onFinish]);

  // Keyboard navigation (Escape to close, Arrow keys to navigate)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose(true);
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, currentStepIndex, visibleSteps]);

  // Dynamic positioning & target calculation
  const recalculateTargetPosition = useCallback(() => {
    if (!isOpen) return;

    const current = visibleSteps[currentStepIndex];
    if (!current || !current.targetSelector) {
      setTargetRect(null);
      setTargetFound(false);
      setActiveArrowDirection('none');
      setPopoverPositionStyle({});
      return;
    }

    // Try primary selector, then fallback to secondary selector
    let el = document.querySelector(current.targetSelector) as HTMLElement | null;
    if (!el && current.secondaryTargetSelector) {
      el = document.querySelector(current.secondaryTargetSelector) as HTMLElement | null;
    }

    if (!el) {
      setTargetRect(null);
      setTargetFound(false);
      setActiveArrowDirection('none');
      setPopoverPositionStyle({});
      return;
    }

    // Measure target bounding rect
    const rect = el.getBoundingClientRect();
    setTargetRect(rect);
    setTargetFound(true);

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw < 768;

    // Determine optimal direction and coordinates
    const targetCenterX = rect.left + rect.width / 2;
    const targetCenterY = rect.top + rect.height / 2;

    // Case 1: FAB Button (Bottom Right)
    if (current.targetSelector === '#chef-magic-fab-btn' || (rect.bottom > vh - 130 && rect.right > vw - 140)) {
      if (isMobile) {
        // Position above the FAB button on mobile
        setActiveArrowDirection('down');
        const popoverBottom = Math.max(16, vh - rect.top + 18);
        setPopoverPositionStyle({
          position: 'fixed',
          left: 16,
          right: 16,
          bottom: `${popoverBottom}px`,
          maxWidth: 'calc(100vw - 32px)',
          margin: '0 auto',
        });
        // Arrow aligned with target horizontally, constrained inside popover
        const clampedArrowX = Math.min(Math.max(36, targetCenterX - 16), vw - 60);
        setArrowPosition({ x: clampedArrowX, y: 0 });
      } else {
        // Position to the left of the FAB button on desktop
        setActiveArrowDirection('right');
        const popoverRight = Math.max(16, vw - rect.left + 24);
        const popoverBottom = Math.max(20, vh - rect.bottom - 10);
        setPopoverPositionStyle({
          position: 'fixed',
          right: `${popoverRight}px`,
          bottom: `${popoverBottom}px`,
          maxWidth: '520px',
        });
        setArrowPosition({ x: 0, y: Math.min(Math.max(40, targetCenterY), vh - 120) });
      }
      return;
    }

    // Case 2: Header Buttons or Top Navigation Items (Top area of screen)
    if (rect.top < vh * 0.45) {
      setActiveArrowDirection('up');
      const popoverTop = Math.min(vh - 280, Math.max(70, rect.bottom + 20));

      if (isMobile) {
        setPopoverPositionStyle({
          position: 'fixed',
          left: 16,
          right: 16,
          top: `${popoverTop}px`,
          maxWidth: 'calc(100vw - 32px)',
          margin: '0 auto',
        });
        const clampedArrowX = Math.min(Math.max(36, targetCenterX - 16), vw - 50);
        setArrowPosition({ x: clampedArrowX, y: 0 });
      } else {
        const popoverWidth = Math.min(540, vw - 40);
        const idealLeft = targetCenterX - popoverWidth / 2;
        const clampedLeft = Math.min(Math.max(20, idealLeft), vw - popoverWidth - 20);

        setPopoverPositionStyle({
          position: 'fixed',
          left: `${clampedLeft}px`,
          top: `${popoverTop}px`,
          maxWidth: `${popoverWidth}px`,
        });
        const relativeArrowX = Math.min(Math.max(36, targetCenterX - clampedLeft), popoverWidth - 36);
        setArrowPosition({ x: relativeArrowX, y: 0 });
      }
      return;
    }

    // Case 3: Middle or Lower Area (Position Above Target)
    setActiveArrowDirection('down');
    const popoverBottom = Math.max(16, vh - rect.top + 20);

    if (isMobile) {
      setPopoverPositionStyle({
        position: 'fixed',
        left: 16,
        right: 16,
        bottom: `${popoverBottom}px`,
        maxWidth: 'calc(100vw - 32px)',
        margin: '0 auto',
      });
      const clampedArrowX = Math.min(Math.max(36, targetCenterX - 16), vw - 50);
      setArrowPosition({ x: clampedArrowX, y: 0 });
    } else {
      const popoverWidth = Math.min(540, vw - 40);
      const idealLeft = targetCenterX - popoverWidth / 2;
      const clampedLeft = Math.min(Math.max(20, idealLeft), vw - popoverWidth - 20);

      setPopoverPositionStyle({
        position: 'fixed',
        left: `${clampedLeft}px`,
        bottom: `${popoverBottom}px`,
        maxWidth: `${popoverWidth}px`,
      });
      const relativeArrowX = Math.min(Math.max(36, targetCenterX - clampedLeft), popoverWidth - 36);
      setArrowPosition({ x: relativeArrowX, y: 0 });
    }
  }, [isOpen, currentStepIndex]);

  // Recalculate position on resize, scroll, and step change
  useEffect(() => {
    if (!isOpen) return;

    recalculateTargetPosition();

    // Re-check after animations and tab transitions settle
    const t1 = setTimeout(recalculateTargetPosition, 60);
    const t2 = setTimeout(recalculateTargetPosition, 200);
    const t3 = setTimeout(recalculateTargetPosition, 450);

    window.addEventListener('resize', recalculateTargetPosition);
    window.addEventListener('scroll', recalculateTargetPosition, { capture: true, passive: true });

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      window.removeEventListener('resize', recalculateTargetPosition);
      window.removeEventListener('scroll', recalculateTargetPosition, { capture: true });
    };
  }, [isOpen, currentStepIndex, recalculateTargetPosition]);

  const handleClose = (markCompleted = true) => {
    if (markCompleted) {
      try {
        window.localStorage.setItem(STORAGE_KEY, 'true');
      } catch (e) {}
    }
    setIsOpen(false);
    playSfx('tap');
    vibrate(10);
    if (onFinish) onFinish();
  };

  const handleStepTransition = (nextIndex: number) => {
    setCurrentStepIndex(nextIndex);
    const nextStep = visibleSteps[nextIndex];

    // Navigate to suggested tab so target button appears
    if (nextStep?.suggestedTab && onNavigateTab) {
      onNavigateTab(nextStep.suggestedTab);
    }

    // Scroll element smoothly if it exists
    setTimeout(() => {
      if (nextStep?.targetSelector) {
        const el = document.querySelector(nextStep.targetSelector) as HTMLElement | null;
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        }
      }
    }, 80);
  };

  const handleNext = () => {
    playSfx('tap');
    vibrate(15);
    if (currentStepIndex < visibleSteps.length - 1) {
      handleStepTransition(currentStepIndex + 1);
    } else {
      // Completed last step
      handleClose(true);
      playSfx('success');
      vibrate([30, 40, 50]);
    }
  };

  const handlePrev = () => {
    playSfx('tap');
    vibrate(10);
    if (currentStepIndex > 0) {
      handleStepTransition(currentStepIndex - 1);
    }
  };

  // Allow clicking "Testar Botão / Abrir Recurso"
  const handleTestTargetButton = () => {
    playSfx('crystal');
    vibrate(20);
    if (step.suggestedTab && onNavigateTab) {
      onNavigateTab(step.suggestedTab);
    }
    if (step.targetSelector) {
      const el = document.querySelector(step.targetSelector) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
        // Visual feedback ping
        el.classList.add('ring-4', 'ring-amber-400');
        setTimeout(() => el.classList.remove('ring-4', 'ring-amber-400'), 1200);
      }
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div 
          id="welcome-tour-container"
          className="fixed inset-0 z-[99999] overflow-hidden select-none"
        >
          {/* Backdrop with dynamic spotlight cut-out */}
          {targetRect && targetFound ? (
            <svg 
              className="fixed inset-0 w-full h-full pointer-events-none z-[99996]"
              aria-hidden="true"
            >
              <defs>
                <mask id="welcome-tour-spotlight-mask">
                  <rect width="100%" height="100%" fill="white" />
                  <rect
                    x={targetRect.left - 7}
                    y={targetRect.top - 7}
                    width={targetRect.width + 14}
                    height={targetRect.height + 14}
                    rx={targetRect.width === targetRect.height ? 9999 : 18}
                    fill="black"
                  />
                </mask>
              </defs>
              <rect
                width="100%"
                height="100%"
                fill="rgba(11, 17, 29, 0.82)"
                mask="url(#welcome-tour-spotlight-mask)"
                className="pointer-events-auto cursor-pointer backdrop-blur-[2px]"
                onClick={() => handleClose(true)}
              />
            </svg>
          ) : (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              onClick={() => handleClose(true)}
              className="fixed inset-0 bg-slate-950/80 backdrop-blur-md cursor-pointer transition-opacity z-[99996]"
            />
          )}

          {/* Glowing halo & locator tag around the live targeted button */}
          {targetRect && targetFound && (
            <div
              style={{
                position: 'fixed',
                top: targetRect.top - 7,
                left: targetRect.left - 7,
                width: targetRect.width + 14,
                height: targetRect.height + 14,
                borderRadius: targetRect.width === targetRect.height ? '9999px' : '18px',
              }}
              className="pointer-events-none z-[99997] border-2 border-amber-400 dark:border-emerald-400 shadow-[0_0_35px_rgba(245,158,11,0.85)] dark:shadow-[0_0_35px_rgba(16,185,129,0.85)] transition-all duration-300"
            >
              {/* Outer pulsing ring */}
              <div className="absolute -inset-2 rounded-[inherit] border border-amber-400/80 dark:border-emerald-400/80 animate-ping opacity-75" />
              
              {/* Mini locator tag right over the button */}
              <div className="absolute -top-7 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-emerald-500 text-slate-950 font-black text-[10px] tracking-wider uppercase shadow-lg whitespace-nowrap flex items-center gap-1 animate-bounce">
                <Sparkles className="w-2.5 h-2.5" />
                <span>{step.targetButtonName || (isEn ? 'Button Here' : 'Botão Aqui')}</span>
              </div>
            </div>
          )}

          {/* Modal Popover Card */}
          <div 
            className={`fixed inset-0 z-[99998] pointer-events-none ${
              !targetRect || !targetFound ? 'flex items-center justify-center p-4 sm:p-6' : ''
            }`}
          >
            <motion.div
              key={step.id}
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ 
                type: 'spring', 
                damping: 27, 
                stiffness: 300, 
                mass: 0.8 
              }}
              style={targetRect && targetFound ? popoverPositionStyle : { maxWidth: '580px', width: '100%' }}
              className="relative pointer-events-auto flex flex-col bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-100 z-[99998] overflow-visible max-h-[90vh]"
              onClick={(e) => e.stopPropagation()}
              id="welcome-tour-popover-card"
            >
              {/* Ambient Glows */}
              <div className="absolute -top-20 -right-20 w-48 h-48 bg-gradient-to-br from-emerald-500/20 via-teal-500/10 to-transparent rounded-full blur-2xl pointer-events-none" />
              <div className="absolute -bottom-20 -left-20 w-48 h-48 bg-gradient-to-tr from-amber-500/15 via-emerald-500/10 to-transparent rounded-full blur-2xl pointer-events-none" />

              {/* Dynamic Pointing Arrows with Oscillation & High-Contrast Glowing Styling */}
              {targetRect && targetFound && activeArrowDirection === 'up' && (
                <motion.div
                  style={{ left: arrowPosition.x }}
                  animate={{ y: [0, -8, 0] }}
                  transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut" }}
                  className="absolute -top-12 -translate-x-1/2 flex flex-col items-center pointer-events-none z-30"
                  id="tour-pointing-arrow-up"
                >
                  <div className="px-2 py-0.5 mb-1 rounded-md bg-emerald-500 text-slate-950 font-black text-[10px] uppercase tracking-wider shadow-lg whitespace-nowrap">
                    {isEn ? 'Look at Button Above' : 'Olhe o Botão Acima'}
                  </div>
                  <svg width="34" height="34" viewBox="0 0 34 34" fill="none" className="text-emerald-400 drop-shadow-[0_0_14px_rgba(16,185,129,0.95)]">
                    <path d="M17 30V4M17 4L6 15M17 4L28 15" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </motion.div>
              )}

              {targetRect && targetFound && activeArrowDirection === 'down' && (
                <motion.div
                  style={{ left: arrowPosition.x }}
                  animate={{ y: [0, 8, 0] }}
                  transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut" }}
                  className="absolute -bottom-12 -translate-x-1/2 flex flex-col items-center pointer-events-none z-30"
                  id="tour-pointing-arrow-down"
                >
                  <svg width="34" height="34" viewBox="0 0 34 34" fill="none" className="text-amber-400 drop-shadow-[0_0_14px_rgba(245,158,11,0.95)]">
                    <path d="M17 4V30M17 30L6 19M17 30L28 19" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <div className="px-2 py-0.5 mt-1 rounded-md bg-amber-400 text-slate-950 font-black text-[10px] uppercase tracking-wider shadow-lg whitespace-nowrap">
                    {isEn ? 'Look at Button Below' : 'Olhe o Botão Abaixo'}
                  </div>
                </motion.div>
              )}

              {targetRect && targetFound && activeArrowDirection === 'right' && (
                <motion.div
                  animate={{ x: [0, 8, 0] }}
                  transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut" }}
                  className="absolute -right-16 top-1/2 -translate-y-1/2 flex items-center pointer-events-none z-30"
                  id="tour-pointing-arrow-right"
                >
                  <div className="hidden sm:inline-block px-2.5 py-1 mr-1 rounded-md bg-amber-400 text-slate-950 font-black text-[10px] uppercase tracking-wider shadow-lg whitespace-nowrap">
                    {isEn ? 'Button Here' : 'Botão Aqui'}
                  </div>
                  <svg width="38" height="38" viewBox="0 0 38 38" fill="none" className="text-amber-400 drop-shadow-[0_0_14px_rgba(245,158,11,0.95)]">
                    <path d="M4 19H34M34 19L19 4M34 19L19 34" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </motion.div>
              )}

              {/* Header Bar */}
              <div className="flex items-center justify-between gap-3 mb-3.5 shrink-0">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold tracking-wide uppercase bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800/50 shadow-xs">
                  <Lightbulb className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{step.badge}</span>
                </div>

                <div className="flex items-center gap-2">
                  {/* Speech Narration Toggle Button */}
                  <button
                    type="button"
                    data-malu-voice-id="Aoede"
                    onClick={() => {
                      setIsAudioEnabled(!isAudioEnabled);
                      if (isAudioEnabled) {
                        stopSpeech();
                      } else {
                        speak(`${step.title}. ${step.description}`, { voice: 'Aoede', lang: resolveAutoLocale() });
                      }
                      playSfx('tap');
                      vibrate(5);
                    }}
                    className={`p-1.5 rounded-full transition-colors cursor-pointer flex items-center justify-center ${
                      isAudioEnabled 
                        ? 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30' 
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                    title={isAudioEnabled
                      ? (isEn ? "Malu's audio enabled (Click to mute)" : "Áudio da Malu Ativado (Clique para mutar)")
                      : (isEn ? "Malu's audio muted (Click to enable)" : "Áudio da Malu Desativado (Clique para ativar)")}
                  >
                    {isAudioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </button>

                  {/* Voice Commands Listening Toggle Button */}
                  <button
                    type="button"
                    data-malu-voice-id="Aoede"
                    onClick={() => {
                      toggleVoiceListening();
                      playSfx('tap');
                      vibrate(10);
                    }}
                    className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                      isVoiceActive
                        ? 'bg-red-500 text-white animate-pulse shadow-lg shadow-red-500/40'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                    title={isEn ? 'Voice commands: Next, Back, Repeat, Close' : 'Comandos de voz: Próximo, Anterior, Repetir, Fechar'}
                  >
                    {isVoiceActive ? <Mic className="w-3.5 h-3.5 animate-bounce" /> : <MicOff className="w-3.5 h-3.5 text-emerald-500" />}
                    <span className="hidden sm:inline">{isVoiceActive ? (isEn ? 'Listening...' : 'Ouvindo...') : (isEn ? 'Voice' : 'Voz')}</span>
                  </button>

                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                    {isEn ? `${currentStepIndex + 1} of ${visibleSteps.length}` : `${currentStepIndex + 1} de ${visibleSteps.length}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleClose(true)}
                    className="p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    title={isEn ? 'Close Guide' : 'Fechar Guia'}
                    id="btn-close-welcome-tour"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Scrollable Content Body */}
              <div className="overflow-y-auto max-h-[58vh] pr-1 space-y-3.5 custom-scrollbar">
                {/* Title & Icon Header */}
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-2xl bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-800/90 dark:to-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 shadow-xs shrink-0">
                    {step.icon}
                  </div>
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <h3 className="text-lg sm:text-xl font-bold font-serif text-slate-900 dark:text-white leading-tight">
                      {step.title}
                    </h3>
                    <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      {step.subtitle}
                    </p>
                  </div>
                </div>

                {/* Description */}
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-normal">
                  {step.description}
                </p>

                {/* Target Button Quick Action Bar */}
                {step.targetButtonName && (
                  <div className="p-2.5 rounded-2xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/30 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping shrink-0" />
                      <span className="text-xs font-bold text-amber-900 dark:text-amber-200 truncate">
                        {isEn ? 'Target:' : 'Alvo:'} <span className="underline decoration-amber-400 font-extrabold">{step.targetButtonName}</span>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleTestTargetButton}
                      className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 active:scale-95 text-slate-950 font-extrabold text-[11px] transition shadow-xs cursor-pointer shrink-0 flex items-center gap-1"
                      title={isEn ? 'Highlight and focus on button now' : 'Destacar e focar no botão agora'}
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>{isEn ? 'Focus Button' : 'Focar no Botão'}</span>
                    </button>
                  </div>
                )}

                {/* Feature Highlights Grid */}
                {step.highlights && step.highlights.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {isEn ? 'Key Advantages:' : 'Principais Vantagens:'}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {step.highlights.map((h, i) => (
                        <div 
                          key={i} 
                          className="p-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800/80 hover:border-slate-200 dark:hover:border-slate-700 transition-all flex items-start gap-2"
                        >
                          <div className="p-1.5 rounded-lg bg-white dark:bg-slate-800 shadow-xs shrink-0 mt-0.5">
                            {h.icon}
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
                              {h.title}
                            </h4>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                              {h.description}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Pro Tip Box */}
                {step.proTip && (
                  <div className="p-2.5 rounded-xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-transparent border border-emerald-500/20 text-emerald-800 dark:text-emerald-300 flex items-start gap-2 text-xs">
                    <Zap className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span className="leading-relaxed font-medium text-[11px] sm:text-xs">{step.proTip}</span>
                  </div>
                )}
              </div>

              {/* Footer Controls & Navigation */}
              <div className="flex items-center justify-between pt-3.5 mt-2 border-t border-slate-100 dark:border-slate-800 shrink-0">
                {/* Step Indicators & Intro.js switch */}
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    {visibleSteps.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          playSfx('tap');
                          handleStepTransition(idx);
                        }}
                        className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                          idx === currentStepIndex
                            ? 'w-6 bg-emerald-500 dark:bg-emerald-400 shadow-xs'
                            : 'w-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600'
                        }`}
                        aria-label={isEn ? `Go to step ${idx + 1}` : `Ir para passo ${idx + 1}`}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      handleClose(false);
                      setTimeout(() => {
                        startIntroJsTour({
                          forceStart: true,
                          onNavigateTab,
                          onComplete: onFinish
                        });
                      }, 100);
                    }}
                    className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                    title={isEn ? 'Switch to Intro.js mode' : 'Alternar para o modo Intro.js'}
                    id="btn-switch-to-introjs-tour"
                  >
                    <Sparkles className="w-3 h-3 text-amber-500" />
                    <span>{isEn ? 'Intro.js Mode' : 'Modo Intro.js'}</span>
                  </button>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-2">
                  {currentStepIndex > 0 && (
                    <button
                      type="button"
                      onClick={handlePrev}
                      className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer flex items-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Back' : 'Voltar'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleNext}
                    id="btn-next-welcome-tour-step"
                    className="inline-flex items-center gap-1.5 px-4 py-2 sm:py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-600 hover:to-teal-600 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-500/25 active:scale-[0.98] transition-all cursor-pointer select-none"
                  >
                    <span>{step.primaryActionLabel}</span>
                    {isLastStep ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <ArrowRight className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
