import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from '../contexts/LanguageContext';
import { 
  Mic, 
  Loader2, 
  Waves,
  Sparkles,
  Volume2,
  VolumeX,
  Compass,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { UserProfile } from '../types';
import { EXERCISE_DATABASE } from '../data/exerciseDatabase';
import { chatWithAssistant, textToSpeech, getLastTtsErrorCode } from '../lib/gemini';
import { speak, stopSpeech, unlockAudio, getSharedAudioContext } from '../lib/speech';
import { playSfx, vibrate } from '../lib/sensory';
import { supabase } from '../lib/supabase';
import { useLanguage } from '../contexts/LanguageContext';
import avatarGlobalStore from '../lib/avatarGlobalState';
import { detectMaluEmotionFromText } from '../lib/audioLipSync';
import { resolveUnifiedDailyGoals } from '../lib/nutritionGoals';
import { SHOW_EXTRAS, resolveAllowedTab } from '../config/featureFlags';
import { MALU_VOICE_ID, sanitizeSpeechText, sanitizeValidFirstName } from '../lib/maluVoice';

export interface LiveAssistantProps {
  profile: UserProfile | null;
  activeTab?: string;
  onNavigate?: (tab: string, payload?: any) => void;
  onOpenLanguage?: () => void;
  onOpenFeedback?: () => void;
  onAwardPoints?: (points: number, reason: string) => void;
  onUpdateProfile?: (updater: React.SetStateAction<UserProfile | null>) => void;
  onStageChange?: (stage: 'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking') => void;
  autoActivatePending?: boolean;
  onAutoActivateConsumed?: () => void;
}

// Inactivity timeout in milliseconds (12 seconds of total silence closes the continuous session)
const INACTIVITY_TIMEOUT_MS = 12000;

// Compute time-appropriate greeting in active language (pt-BR, en-US) without emojis or invalid usernames/IDs
function getTimeGreeting(profile?: UserProfile | null, lang: string = 'pt-BR'): { spoken: string; display: string } {
  const currentHour = new Date().getHours();
  const normalizedLang = (lang || 'pt-BR').toLowerCase();
  const isEn = normalizedLang.startsWith('en');
  const isAu = normalizedLang.includes('au');
  const isGb = normalizedLang.includes('gb') || normalizedLang.includes('uk');

  let timeGreeting = 'Boa noite';
  let question = 'Como você está se sentindo hoje?';

  if (isEn) {
    if (isAu) {
      question = 'How are you feeling today?';
      if (currentHour >= 5 && currentHour < 12) {
        timeGreeting = 'Good morning';
      } else if (currentHour >= 12 && currentHour < 18) {
        timeGreeting = "G'day! Good afternoon";
      } else {
        timeGreeting = 'Good evening';
      }
    } else if (isGb) {
      question = 'How are you feeling today?';
      if (currentHour >= 5 && currentHour < 12) {
        timeGreeting = 'Good morning';
      } else if (currentHour >= 12 && currentHour < 18) {
        timeGreeting = 'Good afternoon';
      } else {
        timeGreeting = 'Good evening';
      }
    } else {
      question = 'How are you feeling today?';
      if (currentHour >= 5 && currentHour < 12) {
        timeGreeting = 'Good morning';
      } else if (currentHour >= 12 && currentHour < 18) {
        timeGreeting = 'Good afternoon';
      } else {
        timeGreeting = 'Good evening';
      }
    }
  } else {
    if (currentHour >= 5 && currentHour < 12) {
      timeGreeting = 'Bom dia';
    } else if (currentHour >= 12 && currentHour < 18) {
      timeGreeting = 'Boa tarde';
    }
  }

  const firstName = sanitizeValidFirstName(profile?.name, profile?.email);
  const nameGreeting = firstName ? `, ${firstName}` : '';
  const intro = isEn ? 'This is Nuci.' : 'Aqui é a Nuci.';
  const cleanText = `${timeGreeting}${nameGreeting}! ${intro} ${question}`;

  return { spoken: cleanText, display: cleanText };
}

function getLocalizedAssistantStrings(lang: string = 'pt-BR') {
  const norm = (lang || 'pt-BR').toLowerCase();
  const isGb = norm.includes('gb') || norm.includes('uk');
  const isAu = norm.includes('au');

  if (norm.startsWith('es')) {
    return {
      listening: "Escuchando...",
      thinking: "Pensando...",
      speaking: "Hablando...",
      goodbye: "Estaré aquí cuando me necesites. ¡Hasta pronto!",
      tryAgain: "Por favor, inténtalo de nuevo.",
      micError: "No se pudo acceder al micrófono. Verifica los permisos del navegador.",
      noMic: "No se encontró ningún micrófono conectado en este dispositivo.",
      unsupported: "El reconocimiento de voz no está disponible en este navegador."
    };
  }

  if (norm.startsWith('fr')) {
    return {
      listening: "À l'écoute...",
      thinking: "Réflexion en cours...",
      speaking: "En train de parler...",
      goodbye: "Je reste à votre entière disposition. À très bientôt !",
      tryAgain: "Veuillez réessayer.",
      micError: "Impossible d'accéder au microphone. Veuillez vérifier les autorisations.",
      noMic: "Aucun microphone détecté sur cet appareil.",
      unsupported: "La reconnaissance vocale n'est pas disponible sur ce navigateur."
    };
  }

  if (norm.startsWith('en')) {
    if (isGb) {
      return {
        listening: "Listening...",
        thinking: "Thinking...",
        speaking: "Speaking...",
        goodbye: "I'll be right here whenever you need me. Cheers!",
        tryAgain: "Please try again.",
        micError: "Could not access microphone. Please check browser permissions.",
        noMic: "No microphone found on this device. Please connect a microphone to talk with Nuci.",
        unsupported: "Speech recognition is not available on this browser."
      };
    }
    if (isAu) {
      return {
        listening: "Listening...",
        thinking: "Thinking...",
        speaking: "Speaking...",
        goodbye: "I'll be right here whenever you need me. Catch you later!",
        tryAgain: "Please try again.",
        micError: "Could not access microphone. Please check browser permissions.",
        noMic: "No microphone found on this device. Please connect a microphone to talk with Nuci.",
        unsupported: "Speech recognition is not available on this browser."
      };
    }
    return {
      listening: "Listening...",
      thinking: "Thinking...",
      speaking: "Speaking...",
      goodbye: "I'll be right here whenever you need me. Just tap to talk!",
      tryAgain: "Please try again.",
      micError: "Could not access microphone. Please check browser permissions.",
      noMic: "No microphone found on this device. Please connect a microphone to talk with Nuci.",
      unsupported: "Speech recognition is not available on this browser."
    };
  }

  // pt-BR (Brazil) default
  return {
    listening: "Estou ouvindo...",
    thinking: "Pensando...",
    speaking: "Respondendo...",
    goodbye: "Vou ficar por aqui. Quando precisar, é só me chamar.",
    tryAgain: "Tente novamente.",
    micError: "Não consegui acessar seu microfone. Verifique a permissão do navegador.",
    noMic: "Nenhum microfone encontrado neste dispositivo. Conecte um microfone para falar com a Nuci.",
    unsupported: "Reconhecimento de voz indisponível neste navegador."
  };
}

// Local fast-intent classifier for zero-latency instant navigation & actions
function classifyLocalIntent(query: string, profile?: UserProfile | null): {
  text: string;
  action: 'NAVIGATE' | 'DEMO_EXERCISE' | 'OPEN_MODAL' | 'CONFIRM_ACTION' | 'CHANGE_LANGUAGE' | 'NONE';
  actionData?: { tab?: string; exerciseId?: string; exerciseName?: string; primaryMuscles?: string[]; modal?: string; filter?: string; language?: string; targetLanguage?: string };
} | null {
  const q = query.toLowerCase().trim();

  // 1. Emagrecimento / Receita rápida para emagrecer
  if (
    (q.includes('emagrecer') || q.includes('perder peso') || q.includes('secar') || q.includes('emagrecimento')) &&
    (q.includes('receita') || q.includes('prato') || q.includes('rápida') || q.includes('rapida') || q.includes('comer') || q.includes('gerar'))
  ) {
    return {
      text: "Claro! Vou abrir os pratos rápidos para emagrecimento.",
      action: "NAVIGATE",
      actionData: { tab: "quickdishes", filter: "emagrecimento" }
    };
  }

  // 2. Ganho de Massa / Hipertrofia
  if (
    q.includes('ganho de massa') || q.includes('ganhar massa') || q.includes('hipertrofia') || q.includes('mais músculo') || q.includes('musculo')
  ) {
    return {
      text: "Perfeito! Vou abrir os pratos e opções para ganho de massa muscular.",
      action: "NAVIGATE",
      actionData: { tab: "quickdishes", filter: "massa" }
    };
  }

  // 3. Receita Rápida / Pratos Rápidos
  if (
    q.includes('receita rápida') || q.includes('receita rapida') || q.includes('prato rápido') || q.includes('pratos rápidos') || q.includes('15 minutos')
  ) {
    return {
      text: "Com certeza! Abrindo pratos rápidos e práticos para você.",
      action: "NAVIGATE",
      actionData: { tab: "quickdishes" }
    };
  }

  // 4. Receitas / Gerador de Receitas
  if (
    q.includes('receita') || q.includes('receitas') || q.includes('gerador') || q.includes('cozinhar') || q.includes('ideia de almoço') || q.includes('ideia de janta')
  ) {
    return {
      text: "Claro! Abrindo o Gerador de Receitas com Inteligência Artificial.",
      action: "NAVIGATE",
      actionData: { tab: "generator" }
    };
  }

  // 5. Análise de Prato
  if (
    q.includes('analisar prato') || q.includes('análise de prato') || q.includes('analise de prato') || q.includes('foto do prato') || q.includes('avaliar prato') || q.includes('foto da comida')
  ) {
    return {
      text: "Claro! Vou abrir a Análise de Prato para você.",
      action: "NAVIGATE",
      actionData: { tab: "analyzer" }
    };
  }

  // 6. Restaurante / Comer Fora
  if (
    SHOW_EXTRAS &&
    (q.includes('restaurante') || q.includes('comer fora') || q.includes('comi fora') || q.includes('cardápio fora') || q.includes('estou no restaurante'))
  ) {
    return {
      text: "Vou abrir nosso guia de escolhas saudáveis para restaurantes e comer fora.",
      action: "NAVIGATE",
      actionData: { tab: "dining" }
    };
  }

  // 7. Geladeira Inteligente
  if (
    q.includes('geladeira') || q.includes('minha geladeira') || q.includes('o que tem na geladeira') || q.includes('ingredientes que tenho')
  ) {
    return {
      text: "Abrindo sua Geladeira Inteligente para aproveitar o que você tem em casa.",
      action: "NAVIGATE",
      actionData: { tab: "fridge" }
    };
  }

  // 8. Sucos Funcionais / Detox
  if (
    SHOW_EXTRAS &&
    (q.includes('suco') || q.includes('sucos') || q.includes('detox') || q.includes('suco funcional'))
  ) {
    return {
      text: "Preparando as melhores receitas de sucos funcionais e detox para você.",
      action: "NAVIGATE",
      actionData: { tab: "juice" }
    };
  }

  // 9. Chás / Ervas Medicinais / Plantas
  if (
    SHOW_EXTRAS &&
    (q.includes('chá') || q.includes('chas') || q.includes('erva') || q.includes('ervas') || q.includes('planta') || q.includes('medicinal'))
  ) {
    return {
      text: "Abrindo a seção de chás funcionais e ervas medicinais.",
      action: "NAVIGATE",
      actionData: { tab: "herbs" }
    };
  }

  // 10. Demonstração Inteligente de Exercícios & Personal Trainer
  const isExerciseQuery = 
    q.includes('como fazer') || 
    q.includes('me mostra') || 
    q.includes('mostra como') || 
    q.includes('demonstrar') || 
    q.includes('demonstra') || 
    q.includes('demonstração') || 
    q.includes('demonstracao') || 
    q.includes('executar') || 
    q.includes('execução') || 
    q.includes('execucao') ||
    q.includes('elevação') ||
    q.includes('elevacao') ||
    q.includes('supino') ||
    q.includes('agachamento') ||
    q.includes('puxada') ||
    q.includes('remada') ||
    q.includes('rosca') ||
    q.includes('tríceps') ||
    q.includes('triceps') ||
    q.includes('leg press') ||
    q.includes('prancha') ||
    q.includes('abdominal');

  if (isExerciseQuery) {
    // Find matching exercise in the catalog
    let matchedEx = EXERCISE_DATABASE.find(ex => {
      const nameL = ex.name.toLowerCase();
      const engL = ex.englishName.toLowerCase();
      return q.includes(nameL) || q.includes(engL);
    });

    // Substring partial matching if exact full title not typed
    if (!matchedEx) {
      if (q.includes('elevação lateral') || q.includes('elevacao lateral')) {
        matchedEx = EXERCISE_DATABASE.find(e => e.id === 'seated-lateral-raises');
      } else if (q.includes('supino')) {
        matchedEx = EXERCISE_DATABASE.find(e => e.id === 'supino-reto' || e.id === 'bench-press');
      } else if (q.includes('agachamento')) {
        matchedEx = EXERCISE_DATABASE.find(e => e.id === 'agachamento-livre' || e.id === 'barbell-squat');
      } else if (q.includes('puxada')) {
        matchedEx = EXERCISE_DATABASE.find(e => e.id === 'puxada-frontal' || e.id === 'lat-pulldown');
      } else if (q.includes('rosca direta')) {
        matchedEx = EXERCISE_DATABASE.find(e => e.id === 'rosca-direta' || e.id === 'barbell-bicep-curl');
      } else if (q.includes('desenvolvimento') || q.includes('ombro')) {
        matchedEx = EXERCISE_DATABASE.find(e => e.id === 'dumbbell-shoulder-press');
      } else if (q.includes('prancha')) {
        matchedEx = EXERCISE_DATABASE.find(e => e.id === 'prancha-isometrica' || e.id === 'plank');
      }
    }

    if (matchedEx) {
      const primaryMusclesStr = matchedEx.primaryMuscles.join(', ');
      return {
        text: `Com certeza! Posicionei o avatar anatômico em ${matchedEx.name}. O principal músculo trabalhado é ${primaryMusclesStr}. Acompanhe o movimento com atenção à postura e respiração!`,
        action: "DEMO_EXERCISE",
        actionData: { 
          tab: "trainer", 
          exerciseId: matchedEx.id, 
          exerciseName: matchedEx.name,
          primaryMuscles: matchedEx.primaryMuscles
        }
      };
    }
  }

  // 10b. Treino Geral / Exercícios / Personal
  if (
    q.includes('treino') || q.includes('treinar') || q.includes('exercício') || q.includes('exercicio') || q.includes('personal') || q.includes('academia')
  ) {
    return {
      text: "Excelente iniciativa! Abrindo a sua área de treinos e personal.",
      action: "NAVIGATE",
      actionData: { tab: "trainer" }
    };
  }

  // 11. Água / Hidratação / Hábitos
  if (
    SHOW_EXTRAS &&
    (q.includes('água') || q.includes('agua') || q.includes('beber água') || q.includes('hidratação') || q.includes('hidratacao') || q.includes('hábito') || q.includes('habitos'))
  ) {
    const waterGoal = resolveUnifiedDailyGoals(profile).waterMl;
    return {
      text: `Sua meta diária é de ${waterGoal} ml de água. Vou abrir seus hábitos para você registrar.`,
      action: "NAVIGATE",
      actionData: { tab: "habits" }
    };
  }

  // 12. Progresso / Evolução Corporal / Fotos / Peso
  if (
    q.includes('progresso') || q.includes('evolução') || q.includes('evolucao') || q.includes('minhas fotos') || q.includes('antes e depois') || q.includes('meu peso')
  ) {
    return {
      text: "Vou abrir o seu histórico e fotos de evolução corporal.",
      action: "NAVIGATE",
      actionData: { tab: "evolution" }
    };
  }

  // 13. Avatar 3D / Análise Corporal
  if (
    SHOW_EXTRAS &&
    (q.includes('avatar') || q.includes('meu corpo') || q.includes('composição corporal') || q.includes('bioimpedância'))
  ) {
    return {
      text: "Abrindo seu Avatar 3D e análise de composição corporal.",
      action: "NAVIGATE",
      actionData: { tab: "body" }
    };
  }

  // 14. Lista de Compras
  if (
    q.includes('lista de compras') || q.includes('minhas compras') || q.includes('compras') || q.includes('ingredientes para comprar')
  ) {
    return {
      text: "Abrindo sua Lista de Compras Inteligente.",
      action: "NAVIGATE",
      actionData: { tab: "shopping" }
    };
  }

  // 15. Comparador de Preços / Mercado
  if (
    SHOW_EXTRAS &&
    (q.includes('comparar preço') || q.includes('comparador') || q.includes('mercado') || q.includes('delivery') || q.includes('pedir marmita'))
  ) {
    return {
      text: "Abrindo o Mercado Saudável e comparador de preços.",
      action: "NAVIGATE",
      actionData: { tab: "market" }
    };
  }

  // 16. Horta Inteligente
  if (
    SHOW_EXTRAS &&
    (q.includes('horta') || q.includes('cultivo') || q.includes('plantar') || q.includes('temperos em casa'))
  ) {
    return {
      text: "Abrindo a sua Horta Inteligente e dicas de cultivo.",
      action: "NAVIGATE",
      actionData: { tab: "garden" }
    };
  }

  // 17. Equilíbrio Emocional / Humor / Ansiedade
  if (
    SHOW_EXTRAS &&
    (q.includes('emocional') || q.includes('ansiedade') || q.includes('estresse') || q.includes('humor') || q.includes('vontade de comer doce'))
  ) {
    return {
      text: "Cuidar da mente é fundamental. Abrindo o rastreador de Equilíbrio Emocional.",
      action: "NAVIGATE",
      actionData: { tab: "emotional" }
    };
  }

  // 18. Pressão Arterial
  if (
    SHOW_EXTRAS &&
    (q.includes('pressão') || q.includes('pressao') || q.includes('hipertensão'))
  ) {
    return {
      text: "Abrindo o monitor de Pressão Arterial para você registrar suas medições.",
      action: "NAVIGATE",
      actionData: { tab: "bloodpressure" }
    };
  }

  // 19. Glicose / Glicemia / Diabetes
  if (
    SHOW_EXTRAS &&
    (q.includes('glicose') || q.includes('glicemia') || q.includes('diabetes'))
  ) {
    return {
      text: "Abrindo o monitor de Glicemia e controle glicêmico.",
      action: "NAVIGATE",
      actionData: { tab: "glucose" }
    };
  }

  // 20. Caderno de Notas / Diário
  if (
    SHOW_EXTRAS &&
    (q.includes('notas') || q.includes('anotação') || q.includes('anotacoes') || q.includes('diário') || q.includes('diario'))
  ) {
    return {
      text: "Abrindo o seu Caderno de Notas e Diário Alimentar.",
      action: "NAVIGATE",
      actionData: { tab: "notes" }
    };
  }

  // 21. Substituições Inteligentes / Trocas
  if (
    q.includes('troca') || q.includes('trocas') || q.includes('substituição') || q.includes('substituicao') || q.includes('substituir')
  ) {
    return {
      text: "Abrindo a ferramenta de Substituições Inteligentes de Alimentos.",
      action: "NAVIGATE",
      actionData: { tab: "swaps" }
    };
  }

  // 22. Desafios / Roleta Fit
  if (
    q.includes('desafio') || q.includes('desafios') || q.includes('roleta') || q.includes('conquista') || q.includes('selos')
  ) {
    return {
      text: "Abrindo os Desafios Saudáveis e Conquistas da semana!",
      action: "NAVIGATE",
      actionData: { tab: "challenge" }
    };
  }

  // 23. Plano Alimentar / Cardápio Semanal
  if (
    q.includes('plano alimentar') || q.includes('cardápio') || q.includes('cardapio') || q.includes('minha dieta') || q.includes('planejamento') ||
    q.includes('vá para o plano alimentar') || q.includes('ir para o plano alimentar') || q.includes('abrir plano alimentar')
  ) {
    return {
      text: "Abrindo seu Plano Alimentar e Cardápio da semana.",
      action: "NAVIGATE",
      actionData: { tab: "plan" }
    };
  }

  // 23b. Despensa Inteligente / Pantry Scanner
  if (
    q.includes('despensa') || q.includes('despensa inteligente') || q.includes('abrir despensa inteligente') || q.includes('scanner de despensa') ||
    q.includes('inventário') || q.includes('inventario') || q.includes('alimentos na despensa')
  ) {
    return {
      text: "Abrindo o Scanner de Despensa Inteligente.",
      action: "NAVIGATE",
      actionData: { tab: "pantry" }
    };
  }

  // 24. Scanner de Código de Barras / Alimentos
  if (
    SHOW_EXTRAS &&
    (q.includes('scanner') || q.includes('código de barra') || q.includes('codigo de barras') || q.includes('escanear'))
  ) {
    return {
      text: "Abrindo o Scanner de Alimentos para você escanear o rótulo.",
      action: "NAVIGATE",
      actionData: { tab: "barcode" }
    };
  }

  // 25. Alergias e Alérgenos
  if (
    q.includes('alergia') || q.includes('alergias') || q.includes('alérgeno') || q.includes('intolerância')
  ) {
    return {
      text: "Abrindo o Detector de Alergias e Alérgenos Ocultos.",
      action: "NAVIGATE",
      actionData: { tab: "allergy" }
    };
  }

  // 26. Idioma
  if (
    q.includes('mudar idioma') || q.includes('trocar idioma') || q.includes('alterar idioma') || q.includes('idiomas') || q.includes('língua') || q.includes('lingua') ||
    q.includes('change language') || q.includes('cambiar idioma')
  ) {
    if (q.includes('reino unido') || q.includes('uk') || q.includes('british')) {
      return {
        text: "Switching language to British English! The entire app has been updated.",
        action: "CHANGE_LANGUAGE",
        actionData: { language: "en-GB" }
      };
    }
    if (q.includes('austrália') || q.includes('australia') || q.includes('australian')) {
      return {
        text: "Switching language to Australian English! The entire app has been updated.",
        action: "CHANGE_LANGUAGE",
        actionData: { language: "en-AU" }
      };
    }
    if (q.includes('estados unidos') || q.includes('us') || q.includes('usa') || q.includes('american') || q.includes('inglês') || q.includes('ingles') || q.includes('english')) {
      return {
        text: "Switching language to American English! The entire app has been updated.",
        action: "CHANGE_LANGUAGE",
        actionData: { language: "en-US" }
      };
    }
    if (q.includes('brasil') || q.includes('brazil') || q.includes('português') || q.includes('portugues') || q.includes('portuguese')) {
      return {
        text: "Mudando o idioma para Português do Brasil! Todo o aplicativo foi atualizado.",
        action: "CHANGE_LANGUAGE",
        actionData: { language: "pt-BR" }
      };
    }
    return {
      text: "Vou abrir as configurações de idioma para você.",
      action: "OPEN_MODAL",
      actionData: { modal: "language" }
    };
  }

  // 27. Premium / PRO / Planos / Assinatura
  if (
    q.includes('premium') || q.includes('pro') || q.includes('plano premium') || q.includes('assinar') || q.includes('assinatura') || q.includes('preço')
  ) {
    return {
      text: "Vou te mostrar todos os planos e recursos exclusivos do NutriAI Premium.",
      action: "NAVIGATE",
      actionData: { tab: "pricing" }
    };
  }

  // 28. Perfil / Configurações
  if (
    q.includes('perfil') || q.includes('minha conta') || q.includes('configurações') || q.includes('configuracoes') || q.includes('meus dados')
  ) {
    return {
      text: "Abrindo o seu Perfil e configurações pessoais.",
      action: "NAVIGATE",
      actionData: { tab: "profile" }
    };
  }

  // 29. Suporte / Feedback
  if (
    q.includes('suporte') || q.includes('ajuda') || q.includes('feedback') || q.includes('falar com atendimento') || q.includes('sugestão')
  ) {
    return {
      text: "Abrindo a central de Feedback e Suporte para você enviar sua mensagem.",
      action: "OPEN_MODAL",
      actionData: { modal: "feedback" }
    };
  }

  // 30. Início / Página Inicial / Assistente 360°
  if (
    q.includes('início') || q.includes('inicio') || q.includes('página inicial') || q.includes('pagina inicial') || q.includes('home') || (SHOW_EXTRAS && q.includes('360'))
  ) {
    return SHOW_EXTRAS
      ? {
          text: "Voltando para a tela inicial do Assistente 360°.",
          action: "NAVIGATE",
          actionData: { tab: "assistant360" }
        }
      : {
          text: "Voltando para o seu Plano Alimentar.",
          action: "NAVIGATE",
          actionData: { tab: "plan" }
        };
  }

  // 31. Confirmação de ações críticas
  if (
    q.includes('excluir conta') || q.includes('apagar conta') || q.includes('deletar conta') || q.includes('apagar histórico') || q.includes('limpar tudo')
  ) {
    return {
      text: "Essa ação é permanente. Você realmente deseja excluir sua conta ou limpar todos os seus dados?",
      action: "CONFIRM_ACTION"
    };
  }

  // 32. Piada ou conversa descontraída fora de contexto
  if (
    q.includes('piada') || q.includes('brincadeira') || q.includes('engraçado')
  ) {
    return {
      text: "Posso até brincar um pouco! 😄 Mas vamos voltar ao que pode ajudar você de verdade: seu foco hoje é emagrecer, ganhar massa ou melhorar sua alimentação?",
      action: "NONE"
    };
  }

  return null;
}

export type MaluVoiceStage = 'idle' | 'saudando' | 'ouvindo' | 'transcrevendo' | 'pensando' | 'falando';

const MAX_AUTO_TRANSCRIBE_RETRIES = 3;

function normalizeForEchoCheck(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLikelyEcho(candidate: string, lastSpokenNormalized: string, lastSpokenAt: number): boolean {
  if (!lastSpokenNormalized) return false;
  if (Date.now() - lastSpokenAt > 4000) return false;
  const norm = normalizeForEchoCheck(candidate);
  if (norm.length < 2) return false;
  if (norm === lastSpokenNormalized) return true;
  if (norm.length >= 10 && lastSpokenNormalized.includes(norm)) return true;
  return false;
}

function getSpeechRecognitionCtor(): any | null {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function getMicErrorMessage(err: any, isEn: boolean): string {
  const isSecure =
    typeof window !== 'undefined' &&
    (window.isSecureContext ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');

  if (!isSecure) {
    return isEn
      ? 'Microphone requires HTTPS. Open the app over a secure link.'
      : 'O microfone exige conexão segura (HTTPS).';
  }

  const name = String(err?.name || err?.message || '').toLowerCase();
  if (name.includes('unsupported') || (typeof navigator !== 'undefined' && !navigator.mediaDevices?.getUserMedia)) {
    return isEn
      ? 'This browser does not allow microphone access. Try updated Chrome, Safari or Edge.'
      : 'Este navegador não suporta o microfone. Use Chrome, Safari ou Edge atualizado.';
  }
  if (name.includes('notallowed') || name.includes('permissiondenied') || name.includes('permission')) {
    return isEn
      ? 'Microphone blocked. Tap the lock/site settings icon in the address bar, allow Microphone, then tap Try again.'
      : 'Microfone bloqueado. Toque no cadeado/configurações da barra de endereço, permita o microfone e toque em Tentar de novo.';
  }
  if (name.includes('notfound') || name.includes('devicesnotfound')) {
    return isEn
      ? 'No microphone found on this device.'
      : 'Nenhum microfone encontrado neste aparelho.';
  }
  if (name.includes('notreadable') || name.includes('trackstart') || name.includes('busy')) {
    return isEn
      ? 'Microphone is busy in another app. Close it and tap Try again.'
      : 'O microfone está em uso por outro app. Feche-o e toque em Tentar de novo.';
  }
  return isEn
    ? 'Could not access the microphone. Check browser permission and tap Try again.'
    : 'Não consegui acessar o microfone. Confira a permissão e toque em Tentar de novo.';
}

export function LiveAssistant({
  profile,
  activeTab = 'assistant360',
  onNavigate,
  onOpenLanguage,
  onOpenFeedback,
  onAwardPoints,
  onUpdateProfile,
  onStageChange,
  autoActivatePending = false,
  onAutoActivateConsumed
}: LiveAssistantProps) {
  const { language: currentLanguage, changeLanguage: setAppLanguage, t } = useLanguage();
  const isEn = String(currentLanguage || 'pt-BR').toLowerCase().startsWith('en');

  const [stage, setStage] = useState<MaluVoiceStage>('idle');
  const [transcript, setTranscript] = useState('');
  const [statusText, setStatusText] = useState<string | null>(null);
  const [statusType, setStatusType] = useState<'idle' | 'listening' | 'processing' | 'speaking' | 'notice' | 'success'>('idle');
  const [showRetryButton, setShowRetryButton] = useState<boolean>(false);
  const [audioVolume, setAudioVolume] = useState<number>(0);

  // Conversation history in memory
  const [conversationHistory, setConversationHistory] = useState<{ role: 'user' | 'model'; text: string }[]>([]);

  // Derived boolean state from single state machine (prevents overlapping/stuck states)
  const isSessionActive = stage !== 'idle';
  const isSpeaking = stage === 'saudando' || stage === 'falando';
  const isListening = stage === 'ouvindo';
  const isProcessing = stage === 'transcrevendo' || stage === 'pensando';

  // References
  const stageRef = useRef<MaluVoiceStage>('idle');
  const sessionTokenRef = useRef<number>(0);
  const retryCountRef = useRef<number>(0);
  const retryTimerRef = useRef<any>(null);
  const noticeFollowupTimerRef = useRef<any>(null);
  const greetingFallbackTimerRef = useRef<any>(null);
  const preserveNoticeUntilRef = useRef<number>(0);
  const recognitionRef = useRef<any>(null);
  const statusTimerRef = useRef<any>(null);
  const inactivityTimerRef = useRef<any>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const isRecordingActiveRef = useRef<boolean>(false);
  const speechRecUnsupportedRef = useRef<boolean>(false);
  const speechRecNetworkErrorCountRef = useRef<number>(0);
  const lastSpokenTextRef = useRef<string>('');
  const lastSpokenAtRef = useRef<number>(0);
  const latestTranscriptRef = useRef<string>('');
  const animFrameIdRef = useRef<number | null>(null);
  const onStageChangeRef = useRef(onStageChange);
  onStageChangeRef.current = onStageChange;
  const onAutoActivateConsumedRef = useRef(onAutoActivateConsumed);
  onAutoActivateConsumedRef.current = onAutoActivateConsumed;

  const setVoiceStage = useCallback((next: MaluVoiceStage) => {
    stageRef.current = next;
    setStage(next);
    if (onStageChangeRef.current) {
      const mapped =
        next === 'saudando' || next === 'falando'
          ? 'speaking'
          : next === 'ouvindo'
          ? 'listening'
          : next === 'transcrevendo'
          ? 'transcribing'
          : next === 'pensando'
          ? 'thinking'
          : 'idle';
      onStageChangeRef.current(mapped);
    }
  }, []);

  const stopAudioVisualizer = useCallback(() => {
    if (animFrameIdRef.current) {
      cancelAnimationFrame(animFrameIdRef.current);
      animFrameIdRef.current = null;
    }
    setAudioVolume(0);
  }, []);

  useEffect(() => {
    if (!isListening) {
      stopAudioVisualizer();
    }
    return () => {
      stopAudioVisualizer();
    };
  }, [isListening, stopAudioVisualizer]);

  const showStatus = useCallback(
    (
      text: string,
      type: 'idle' | 'listening' | 'processing' | 'speaking' | 'notice' | 'success' = 'idle',
      autoHideMs = 4000,
      options?: { showRetry?: boolean }
    ) => {
      setStatusText(text);
      setStatusType(type);
      setShowRetryButton(Boolean(options?.showRetry));
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      if (autoHideMs > 0) {
        statusTimerRef.current = setTimeout(() => {
          setStatusText(null);
          setStatusType('idle');
          setShowRetryButton(false);
        }, autoHideMs);
      }
    },
    []
  );

  const clearInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
  }, []);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (noticeFollowupTimerRef.current) {
      clearTimeout(noticeFollowupTimerRef.current);
      noticeFollowupTimerRef.current = null;
    }
    if (greetingFallbackTimerRef.current) {
      clearTimeout(greetingFallbackTimerRef.current);
      greetingFallbackTimerRef.current = null;
    }
  }, []);

  const hasLiveMicStream = useCallback((): boolean => {
    const stream = activeStreamRef.current;
    if (!stream) return false;
    return stream.getAudioTracks().some((track) => track.readyState === 'live');
  }, []);

  const setMicTracksEnabled = useCallback((enabled: boolean) => {
    const stream = activeStreamRef.current;
    if (!stream) return;
    try {
      stream.getAudioTracks().forEach((track) => {
        if (track.readyState === 'live') {
          track.enabled = enabled;
        }
      });
    } catch {}
  }, []);

  const releaseActiveMicStream = useCallback(() => {
    if (activeStreamRef.current) {
      try {
        activeStreamRef.current.getTracks().forEach((track) => {
          try { track.stop(); } catch {}
        });
      } catch {}
      activeStreamRef.current = null;
    }
  }, []);

  const abortActiveRecognition = useCallback(() => {
    if (recognitionRef.current) {
      const ctrl = recognitionRef.current;
      recognitionRef.current = null;
      try { ctrl.abort?.(); } catch {}
    }
    isRecordingActiveRef.current = false;
  }, []);

  const acquireMicStream = useCallback(
    async (token: number): Promise<MediaStream | null> => {
      if (hasLiveMicStream() && activeStreamRef.current) {
        return activeStreamRef.current;
      }

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (sessionTokenRef.current === token) {
          setVoiceStage('idle');
          showStatus(getMicErrorMessage({ name: 'unsupported' }, isEn), 'notice', 0, { showRetry: true });
        }
        return null;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          // Mobile-friendly constraints: keep anti-echo & AGC on, disable aggressive noiseSuppression that clips soft/short speech
          audio: { echoCancellation: true, autoGainControl: true, noiseSuppression: false }
        });
        if (sessionTokenRef.current !== token) {
          stream.getTracks().forEach((track) => {
            try { track.stop(); } catch {}
          });
          return null;
        }
        activeStreamRef.current = stream;
        return stream;
      } catch (err: any) {
        console.warn('[Nuci voz] Microfone bloqueado/indisponível:', err?.name || err);
        if (sessionTokenRef.current === token) {
          preserveNoticeUntilRef.current = 0;
          setVoiceStage('idle');
          showStatus(getMicErrorMessage(err, isEn), 'notice', 0, { showRetry: true });
        }
        return null;
      }
    },
    [hasLiveMicStream, isEn, setVoiceStage, showStatus]
  );

  // Stop everything immediately and settle cleanly back to idle
  const stopAll = useCallback(
    (options?: { silent?: boolean; goodbye?: boolean }) => {
      sessionTokenRef.current += 1;
      retryCountRef.current = 0;
      speechRecNetworkErrorCountRef.current = 0;
      preserveNoticeUntilRef.current = 0;
      clearInactivityTimer();
      clearRetryTimer();
      abortActiveRecognition();
      releaseActiveMicStream();
      stopSpeech();
      stopAudioVisualizer();
      setVoiceStage('idle');
      setShowRetryButton(false);

      if (!options?.silent) {
        const locStrings = getLocalizedAssistantStrings(currentLanguage);
        if (options?.goodbye) {
          const goodbyeMsg = t('malu_goodbye', locStrings.goodbye);
          showStatus(goodbyeMsg, 'idle', 2500);
        } else {
          setStatusText(null);
          setStatusType('idle');
        }
      } else {
        setStatusText(null);
        setStatusType('idle');
      }
    },
    [abortActiveRecognition, clearInactivityTimer, clearRetryTimer, currentLanguage, releaseActiveMicStream, setVoiceStage, showStatus, stopAudioVisualizer, t]
  );

  // Execute navigation or actions safely
  const executeAppAction = useCallback((action: string, actionData?: any) => {
    if (action === 'NAVIGATE' && actionData?.tab) {
      const safeTab = resolveAllowedTab(actionData.tab);
      if (onNavigate) {
        onNavigate(safeTab, { ...actionData, tab: safeTab });
      } else {
        window.dispatchEvent(new CustomEvent('app:navigate', { detail: { ...actionData, tab: safeTab } }));
      }
      playSfx('success');
      vibrate(20);
    } else if (action === 'DEMO_EXERCISE') {
      if (onNavigate) {
        onNavigate('trainer', actionData);
      } else {
        window.dispatchEvent(new CustomEvent('app:navigate', { detail: { tab: 'trainer', ...actionData } }));
      }
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('app:openExerciseDemo', { 
          detail: { 
            exerciseId: actionData?.exerciseId,
            startVoice: false // Malu is already speaking the intro
          } 
        }));
      }, 150);
      playSfx('success');
      vibrate(20);
    } else if (action === 'OPEN_MODAL') {
      if (actionData?.modal === 'language') {
        if (onOpenLanguage) onOpenLanguage();
        else window.dispatchEvent(new CustomEvent('app:openLanguageModal'));
      } else if (actionData?.modal === 'feedback') {
        if (onOpenFeedback) onOpenFeedback();
        else window.dispatchEvent(new CustomEvent('app:openFeedbackModal'));
      }
      playSfx('pop');
    } else if (action === 'CHANGE_LANGUAGE') {
      const targetLang = actionData?.language || actionData?.targetLanguage;
      if (targetLang) {
        setAppLanguage(targetLang, supabase, profile?.id);
        if (onUpdateProfile) {
          onUpdateProfile(prev => prev ? { ...prev, language: targetLang, preferred_language: targetLang } : prev);
        }
      }
      playSfx('success');
      vibrate(20);
    }
  }, [onNavigate, onOpenLanguage, onOpenFeedback, onUpdateProfile, profile?.id, setAppLanguage]);

  // Forward declaration of startListening
  const startListeningRef = useRef<(token?: number) => void>(() => {});

  // Send user query to Malu (local fast shortcut or Gemini) and automatically speak reply with Aoede voice
  const handleUserQuery = useCallback(
    async (queryText: string, activeToken?: number) => {
      const token = activeToken ?? sessionTokenRef.current;
      const cleanQuery = queryText.trim();
      if (!cleanQuery || sessionTokenRef.current !== token) return;

      latestTranscriptRef.current = '';
      setTranscript('');
      clearInactivityTimer();
      clearRetryTimer();
      abortActiveRecognition();
      setMicTracksEnabled(false);
      stopSpeech();
      setVoiceStage('pensando');

      const locStrings = getLocalizedAssistantStrings(currentLanguage);
      showStatus(
        isEn ? `Thinking… “${cleanQuery}”` : `Pensando… “${cleanQuery}”`,
        'processing',
        0
      );

      const updatedHistory = [...conversationHistory, { role: 'user' as const, text: cleanQuery }];
      setConversationHistory(updatedHistory);

      try {
        const isPt = currentLanguage.toLowerCase().startsWith('pt');
        const appQ = cleanQuery
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        const en = isEn;
        let appFaq: string | null = null;
        if (/(cancel|unsubscribe|encerrar.*assinatura)/.test(appQ))
          appFaq = en
            ? 'To cancel, open Profile, then Subscription, and confirm cancellation. You keep access until the end of the paid cycle. How else can I help with your routine today?'
            : 'Para cancelar, abra Perfil, depois Assinatura e confirme o cancelamento. Você mantém o acesso até o fim do ciclo pago. Como posso te ajudar na sua rotina hoje?';
        else if (
          /(quanto custa|preco|valor|price|cost|how much)/.test(appQ) ||
          (/(plano|plan|assinatura|subscription)/.test(appQ) &&
            /(pro|essencial|elite|mensal|anual|monthly|annual|assinar|subscribe)/.test(appQ))
        )
          appFaq = en
            ? 'Plans are Essential at 19.90, Pro at 34.90, and Elite at 54.90 reais per month, with Chef Nuci AI included from Pro onward. Which goal would you like to focus on today?'
            : 'Os planos são Essencial por 19 reais e 90, Pro por 34 reais e 90 e Elite por 54 reais e 90 ao mês, com a Chef Nuci IA a partir do Pro. Qual objetivo você quer focar hoje?';
        else if (/(prato|plate|foto da comida|meal photo|analis.*foto|scan.*meal)/.test(appQ))
          appFaq = en
            ? 'Open the Plate Analyzer tab at the top and upload a photo of your meal so I can estimate calories and macros. What are you having for your next meal?'
            : 'Abra a aba Analisador de prato no topo e envie a foto do seu prato para eu estimar calorias e macros. O que você pretende comer na próxima refeição?';
        else if (/(avatar|evolui|evolve|level up)/.test(appQ))
          appFaq = en
            ? 'Your customizable avatar evolves in Workout and Evolution as you train, log meals, and stay consistent. How has your energy felt during your workouts?'
            : 'Seu avatar personalizável evolui em Treino e Evolução conforme você treina, registra refeições e mantém sua sequência. Como tem sido sua energia nos treinos?';
        else if (/(garantia|reembolso|refund|guarantee|suporte|support|nao liberou|liberar|unlock)/.test(appQ))
          appFaq = en
            ? 'You have a 7-day guarantee, and buying with your account email unlocks access automatically. How can I support your nutrition plan today?'
            : 'Você tem 7 dias de garantia, e comprando com o mesmo e-mail da conta o acesso libera automaticamente. Como posso ajudar na sua alimentação hoje?';
        else if (/(medico|nutricionista|doctor|dietitian)/.test(appQ))
          appFaq = en
            ? 'I help you with daily nutrition, recipes, and healthy habits, though AI never replaces a doctor or dietitian. What healthy habit would you like to work on today?'
            : 'Eu te ajudo com receitas, nutrição e hábitos saudáveis, mas a IA não substitui médico nem nutricionista. Qual hábito saudável você quer cuidar hoje?';
        else if (/(abas|tabs|recursos|features|o que.*app|what.*app|desafios|challenges)/.test(appQ))
          appFaq = en
            ? 'The app brings together Plan, Chef Nuci AI, Plate Analyzer, Workout, Evolution, Challenges, and More. Which part of your routine would you like to explore first?'
            : 'O app reúne Plano, Chef Nuci IA, Analisador de prato, Treino, Evolução, Desafios e Mais. Qual parte da sua rotina você quer cuidar primeiro?';

        const localMatch: any = appFaq
          ? { text: appFaq, action: 'NONE', actionData: undefined }
          : isPt
          ? classifyLocalIntent(cleanQuery, profile)
          : null;

        let replyText = '';
        let actionToRun = 'NONE';
        let actionDataToRun: any = undefined;
        let geminiRes: any = null;

        if (localMatch) {
          const baseLocal = String(localMatch.text || '').trim();
          replyText = /\?$/.test(baseLocal)
            ? baseLocal
            : `${baseLocal} Como posso te apoiar nesse passo agora?`;
          actionToRun = localMatch.action;
          actionDataToRun = localMatch.actionData;
        } else {
          const defaultProfile: UserProfile = profile || {
            name: isPt ? 'Amigo(a)' : 'Friend',
            age: 30,
            gender: isPt ? 'Outro' : 'Other',
            weight: 70,
            height: 170,
            activityLevel: isPt ? 'Moderado' : 'Moderate',
            goals: isPt ? 'Alimentação saudável e energia' : 'Healthy eating and energy',
            routine: isPt ? 'Rotina ativa' : 'Active routine',
            restrictions: [],
            allergies: [],
            equipment: [],
            waterGoal: resolveUnifiedDailyGoals(null).waterMl,
            targetWeight: 68,
            points: 0,
            badges: []
          };

          const safeName = sanitizeValidFirstName(profile?.name, profile?.email) || (isPt ? 'Visitante' : 'Guest');
          const effectiveProfile = {
            ...defaultProfile,
            name: safeName,
            email: '',
            language: currentLanguage
          };

          geminiRes = await chatWithAssistant(
            effectiveProfile,
            conversationHistory,
            'CONTEXTO MODO VOZ (Nuci): responda curto, direto e fluido (2 a 3 frases breves, linguagem falada natural, sem listas, sem markdown, sem emojis e sem risadas). Foco estrito em nutrição, saúde, bem-estar e metas do usuário — se sair do tema, redirecione gentilmente em 1 frase. Tom caloroso, acolhedor e sem julgamentos. Termine SEMPRE com UMA pergunta simples e aberta que continue a conversa. NUNCA fale username, apelido técnico, e-mail ou ID do perfil na resposta. Responda no idioma escolhido (pt-BR ou inglês). Recursos do NutriAI: abas Plano, Chef Nuci IA, Analisador de prato, Treino com avatar Homem/Mulher personalizável e evolutivo, Evolução, Desafios e Mais. Planos: Essencial R$ 19,90/mês, Pro R$ 34,90/mês, Elite R$ 54,90/mês, primeiro mês R$ 5,90, anual R$ 199/349/549, limites mensais de IA: Essencial 4 ajustes de plano/mês; Pro até 100 mensagens Chef Nuci e 60 fotos do analisador/mês; Elite até 300 mensagens e 200 fotos/mês. Comprar com o mesmo e-mail da conta libera automático. Cancelar mantém acesso até o fim do ciclo pago. Garantia de 7 dias. Suporte vendasdropk9@gmail.com. IA não substitui médico/nutricionista. Pergunta do usuário: ' +
              cleanQuery
          );

          if (sessionTokenRef.current !== token) return;

          replyText =
            geminiRes?.text ||
            (isPt
              ? 'Estou aqui com você! Como posso te ajudar na sua alimentação hoje?'
              : "I'm right here with you! How can I help you with your nutrition today?");
          actionToRun = geminiRes?.action || 'NONE';
          actionDataToRun = geminiRes?.actionData;
        }

        if (sessionTokenRef.current !== token) return;

        const cleanReplyForSpeech = sanitizeSpeechText(replyText) || replyText;
        const detectedEmotion = geminiRes?.emotion || detectMaluEmotionFromText(cleanReplyForSpeech);
        avatarGlobalStore.setMaluEmotion(detectedEmotion);

        if (actionToRun && actionToRun !== 'NONE') {
          executeAppAction(actionToRun, actionDataToRun);
        }

        setConversationHistory([...updatedHistory, { role: 'model', text: cleanReplyForSpeech }]);

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('malu:command', {
              detail: {
                query: cleanQuery,
                response: cleanReplyForSpeech,
                action: actionToRun,
                actionData: actionDataToRun,
                emotion: detectedEmotion,
                timestamp: Date.now()
              }
            })
          );
        }

        // Transition strictly to speaking; microphone stays muted until speech finishes (no self-echo)
        lastSpokenTextRef.current = normalizeForEchoCheck(cleanReplyForSpeech);
        lastSpokenAtRef.current = Date.now();
        setMicTracksEnabled(false);
        setVoiceStage('falando');
        showStatus(cleanReplyForSpeech, 'speaking', 0);

        let replySpeechHandled = false;
        const resumeListeningAfterReply = (failed = false) => {
          if (replySpeechHandled || sessionTokenRef.current !== token) return;
          replySpeechHandled = true;
          lastSpokenAtRef.current = Date.now();
          if (greetingFallbackTimerRef.current) {
            clearTimeout(greetingFallbackTimerRef.current);
            greetingFallbackTimerRef.current = null;
          }
          if (failed) {
            preserveNoticeUntilRef.current = Date.now() + 2600;
            showStatus(
              isEn
                ? "Couldn't play voice now — go ahead, I'm listening"
                : 'Não consegui reproduzir a voz agora — pode falar que eu ouço',
              'notice',
              0
            );
          } else {
            showStatus(t('malu_listening', locStrings.listening), 'listening', 0);
          }
          retryTimerRef.current = setTimeout(() => {
            if (sessionTokenRef.current === token) {
              void startListeningRef.current(token);
            }
          }, 320);
        };

        // Safety timer so reply never gets stuck in 'falando…' on mobile networks
        greetingFallbackTimerRef.current = setTimeout(() => {
          if (!replySpeechHandled && sessionTokenRef.current === token && stageRef.current === 'falando') {
            stopSpeech();
            resumeListeningAfterReply(true);
          }
        }, Math.min(28000, Math.max(15000, cleanReplyForSpeech.length * 110 + 9000)));

        await speak(cleanReplyForSpeech, {
          lang: currentLanguage,
          voice: MALU_VOICE_ID,
          onEnded: () => resumeListeningAfterReply(false),
          onError: (err) => {
            console.warn('[Nuci voz] Falha ao reproduzir resposta falada:', err);
            resumeListeningAfterReply(true);
          }
        });
      } catch (err: any) {
        console.warn('[Nuci voz] Erro ao processar resposta:', err);
        if (sessionTokenRef.current !== token) return;
        setMicTracksEnabled(false);
        setVoiceStage('idle');
        showStatus(
          isEn
            ? 'Could not respond right now. Tap Try again to continue.'
            : 'Não consegui responder agora. Toque em Tentar de novo para continuar.',
          'notice',
          0,
          { showRetry: true }
        );
      }
    },
    [
      abortActiveRecognition,
      clearInactivityTimer,
      clearRetryTimer,
      conversationHistory,
      currentLanguage,
      executeAppAction,
      isEn,
      profile,
      setMicTracksEnabled,
      setVoiceStage,
      showStatus,
      t
    ]
  );

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onloadend = () => resolve(String(r.result || '').split(',')[1] || '');
      r.onerror = reject;
      r.readAsDataURL(blob);
    });

  const normalizeClientAudioMime = (raw?: string): string => {
    const base = String(raw || '').split(';')[0].trim().toLowerCase();
    if (!base) return 'audio/webm';
    if (base === 'audio/x-m4a' || base === 'audio/m4a' || base === 'video/mp4') return 'audio/mp4';
    if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
    if (base === 'audio/opus') return 'audio/ogg';
    return base;
  };

  const audioBlobToUploadPayload = async (
    blob: Blob,
    fallbackMime?: string
  ): Promise<{ base64: string; mimeType: string }> => {
    const cleanMime = normalizeClientAudioMime(blob.type || fallbackMime || 'audio/webm');
    const nativelySupported = new Set([
      'audio/webm',
      'audio/mp4',
      'audio/aac',
      'audio/ogg',
      'audio/wav',
      'audio/mp3',
      'audio/mpeg',
      'audio/flac'
    ]);

    // Send native compressed audio (e.g. webm/opus or mp4/aac) directly — avoids flaky WebKit decodeAudioData and keeps upload fast on 4G
    if (nativelySupported.has(cleanMime)) {
      return { base64: await blobToBase64(blob), mimeType: cleanMime };
    }

    // Only convert exotic containers to 16kHz mono WAV using the shared AudioContext
    try {
      const ctx = getSharedAudioContext();
      if (ctx) {
        const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
        const rate = 16000;
        const len = Math.max(1, Math.floor(buf.duration * rate));
        const off = new OfflineAudioContext(1, len, rate);
        const src = off.createBufferSource();
        src.buffer = buf;
        src.connect(off.destination);
        src.start();
        const rendered = await off.startRendering();
        const samples = rendered.getChannelData(0);
        const wav = new ArrayBuffer(44 + samples.length * 2);
        const v = new DataView(wav);
        const ws = (o: number, s: string) => {
          for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
        };
        ws(0, 'RIFF');
        v.setUint32(4, 36 + samples.length * 2, true);
        ws(8, 'WAVEfmt ');
        v.setUint32(16, 16, true);
        v.setUint16(20, 1, true);
        v.setUint16(22, 1, true);
        v.setUint32(24, rate, true);
        v.setUint32(28, rate * 2, true);
        v.setUint16(32, 2, true);
        v.setUint16(34, 16, true);
        ws(36, 'data');
        v.setUint32(40, samples.length * 2, true);
        for (let i = 0; i < samples.length; i++) {
          const s = Math.max(-1, Math.min(1, samples[i]));
          v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        }
        return { base64: await blobToBase64(new Blob([wav], { type: 'audio/wav' })), mimeType: 'audio/wav' };
      }
    } catch {
      // Fall back to raw blob if decodeAudioData fails
    }

    return { base64: await blobToBase64(blob), mimeType: cleanMime };
  };

  // Discreet auto-retry handler (max 2 automatic retries per turn, then shows clear notice with retry button)
  const handleRetryableCaptureFailure = useCallback(
    (token: number, reason: 'no-speech' | 'transcription-failed' = 'no-speech') => {
      if (sessionTokenRef.current !== token) return;
      clearRetryTimer();
      isRecordingActiveRef.current = false;
      setMicTracksEnabled(false);

      if (retryCountRef.current < MAX_AUTO_TRANSCRIBE_RETRIES) {
        retryCountRef.current += 1;
        setVoiceStage('transcrevendo');
        showStatus(
          reason === 'transcription-failed'
            ? isEn
              ? "Couldn't understand the audio — trying again…"
              : 'Não consegui entender o áudio — tentando de novo…'
            : isEn
            ? "Didn't hear speech — listening again…"
            : 'Não ouvi fala — tentando de novo…',
          'notice',
          0
        );
        retryTimerRef.current = setTimeout(() => {
          if (sessionTokenRef.current === token) {
            void startListeningRef.current(token);
          }
        }, 700);
      } else {
        retryCountRef.current = 0;
        setVoiceStage('idle');
        showStatus(
          reason === 'transcription-failed'
            ? isEn
              ? "Couldn't understand clearly. Tap Try again to speak."
              : 'Não consegui entender sua fala. Toque em Tentar de novo.'
            : isEn
            ? "Didn't hear speech. Tap Try again and speak close to the mic."
            : 'Não ouvi sua voz. Toque em Tentar de novo e fale perto do microfone.',
          'notice',
          0,
          { showRetry: true }
        );
      }
    },
    [clearRetryTimer, isEn, setMicTracksEnabled, setVoiceStage, showStatus]
  );

  const transcribeAndHandle = useCallback(
    async (blob: Blob, fallbackMime: string, token: number) => {
      if (sessionTokenRef.current !== token) return;

      setMicTracksEnabled(false);
      setVoiceStage('transcrevendo');
      showStatus(
        isEn ? 'Transcribing…' : 'Transcrevendo…',
        'processing',
        0
      );

      try {
        const { base64, mimeType } = await audioBlobToUploadPayload(blob, fallbackMime);
        if (sessionTokenRef.current !== token) return;
        if (!base64 || base64.length < 120) {
          handleRetryableCaptureFailure(token, 'transcription-failed');
          return;
        }

        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), 30000);
        const res = await fetch('/api/gemini', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-app-language': currentLanguage
          },
          body: JSON.stringify({
            functionName: 'transcribeAudio',
            args: [base64, mimeType, currentLanguage],
            language: currentLanguage
          }),
          signal: ctrl.signal
        });
        clearTimeout(to);

        if (sessionTokenRef.current !== token) return;

        const data = await res.json().catch(() => ({}));
        if (data?.code === 'GEMINI_API_KEY_MISSING' || res.status === 503) {
          console.warn('[Nuci voz] Chave GEMINI_API_KEY ausente no servidor:', data?.error || res.status);
          retryCountRef.current = 0;
          setMicTracksEnabled(false);
          setVoiceStage('idle');
          showStatus(
            isEn
              ? 'AI key missing on server (configure GEMINI_API_KEY).'
              : 'Chave de IA ausente no servidor (configure GEMINI_API_KEY na Vercel).',
            'notice',
            0,
            { showRetry: true }
          );
          return;
        }
        if (!res.ok || data?.error || data?.fallback) {
          console.warn('[Nuci voz] Transcrição falhou, tentando novamente:', data?.error || res.status);
          handleRetryableCaptureFailure(token, 'transcription-failed');
          return;
        }

        const text = String(data?.result?.text ?? data?.text ?? '').trim();
        if (!text || isLikelyEcho(text, lastSpokenTextRef.current, lastSpokenAtRef.current)) {
          handleRetryableCaptureFailure(token, 'no-speech');
          return;
        }

        retryCountRef.current = 0;
        setTranscript(text);
        await handleUserQuery(text, token);
      } catch (err: any) {
        console.warn('[Nuci voz] Erro na transcrição:', err?.message || err);
        handleRetryableCaptureFailure(token, 'transcription-failed');
      }
    },
    [currentLanguage, handleRetryableCaptureFailure, handleUserQuery, isEn, setMicTracksEnabled, setVoiceStage, showStatus]
  );

  // Fallback capture engine: MediaRecorder + server transcription (reuses already-open mic stream!)
  const startMediaRecorderListening = useCallback(
    async (token: number) => {
      if (sessionTokenRef.current !== token) return;
      if (isRecordingActiveRef.current || stageRef.current === 'pensando') return;

      isRecordingActiveRef.current = true;
      clearInactivityTimer();
      clearRetryTimer();
      stopSpeech();

      if (typeof MediaRecorder === 'undefined') {
        isRecordingActiveRef.current = false;
        setVoiceStage('idle');
        showStatus(
          isEn
            ? 'This browser cannot record voice. Try updated Chrome, Safari or Edge.'
            : 'Este navegador não suporta gravação de voz. Use Chrome, Safari ou Edge atualizado.',
          'notice',
          0,
          { showRetry: true }
        );
        return;
      }

      const stream = await acquireMicStream(token);
      if (!stream || sessionTokenRef.current !== token) {
        isRecordingActiveRef.current = false;
        return;
      }
      setMicTracksEnabled(true);

      const preferredMime = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
        'audio/mp4;codecs=mp4a.40.2',
        'audio/aac'
      ].find((m) => {
        try {
          return typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m);
        } catch {
          return false;
        }
      });

      let recorder: MediaRecorder;
      try {
        recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      const chunks: Blob[] = [];
      let finished = false;
      let vadTimer: any = null;
      let vadTimeoutTimer: any = null;
      let tailSendTimer: any = null;
      let sourceNode: MediaStreamAudioSourceNode | null = null;
      const startedAt = Date.now();
      let speechDetected = false;
      let loudFrameCount = 0;
      let speechDurationMs = 0;
      let nonZeroFrames = 0;
      let baselineSum = 0;
      let baselineCount = 0;
      let lastLoudAt = startedAt;

      const cleanupRecorderResources = () => {
        isRecordingActiveRef.current = false;
        if (vadTimer) {
          clearInterval(vadTimer);
          vadTimer = null;
        }
        if (vadTimeoutTimer) {
          clearTimeout(vadTimeoutTimer);
          vadTimeoutTimer = null;
        }
        if (tailSendTimer) {
          clearTimeout(tailSendTimer);
          tailSendTimer = null;
        }
        if (sourceNode) {
          try { sourceNode.disconnect(); } catch {}
          sourceNode = null;
        }
        // Keep mic permission/stream alive across turns — just mute while not listening!
        setMicTracksEnabled(false);
        setAudioVolume(0);
      };

      const finish = (mode: 'send' | 'cancel' | 'no-speech') => {
        if (finished) return;
        finished = true;
        if (vadTimer) {
          clearInterval(vadTimer);
          vadTimer = null;
        }
        if (vadTimeoutTimer) {
          clearTimeout(vadTimeoutTimer);
          vadTimeoutTimer = null;
        }
        if (tailSendTimer) {
          clearTimeout(tailSendTimer);
          tailSendTimer = null;
        }

        const onStop = async () => {
          cleanupRecorderResources();
          if (recognitionRef.current?.isCurrent) {
            recognitionRef.current = null;
          }
          if (mode === 'cancel' || sessionTokenRef.current !== token) {
            if (sessionTokenRef.current === token) {
              setVoiceStage('idle');
              setStatusText(null);
              setShowRetryButton(false);
            }
            return;
          }

          const elapsedMs = Date.now() - startedAt;
          const actualMime = recorder.mimeType || preferredMime || chunks[0]?.type || 'audio/webm';
          const blob = new Blob(chunks, { type: actualMime });

          if (mode === 'no-speech' || !speechDetected || blob.size < 1200 || elapsedMs < 260) {
            handleRetryableCaptureFailure(token, 'no-speech');
            return;
          }

          await transcribeAndHandle(blob, actualMime, token);
        };

        recorder.onstop = () => {
          void onStop();
        };

        try {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          } else {
            void onStop();
          }
        } catch {
          void onStop();
        }
      };

      recognitionRef.current = {
        isCurrent: true,
        send: () => {
          speechDetected = true;
          finish('send');
        },
        cancel: () => finish('cancel'),
        stop: () => {
          speechDetected = true;
          finish('send');
        },
        abort: () => finish('cancel')
      };

      recorder.ondataavailable = (e: BlobEvent) => {
        if (e.data && e.data.size > 0) {
          chunks.push(e.data);
        }
      };
      recorder.onerror = () => finish('no-speech');

      setTranscript('');
      latestTranscriptRef.current = '';
      setVoiceStage('ouvindo');
      const remainingNoticeMs = preserveNoticeUntilRef.current - Date.now();
      if (remainingNoticeMs > 200) {
        if (noticeFollowupTimerRef.current) clearTimeout(noticeFollowupTimerRef.current);
        noticeFollowupTimerRef.current = setTimeout(() => {
          if (sessionTokenRef.current === token && stageRef.current === 'ouvindo') {
            preserveNoticeUntilRef.current = 0;
            showStatus(isEn ? 'Listening… you can speak' : 'Ouvindo… pode falar', 'listening', 0);
          }
        }, remainingNoticeMs);
      } else {
        preserveNoticeUntilRef.current = 0;
        showStatus(isEn ? 'Listening… you can speak' : 'Ouvindo… pode falar', 'listening', 0);
      }
      playSfx('pop');
      vibrate(15);

      try {
        recorder.start(200);
      } catch {
        try {
          recorder.start();
        } catch {
          cleanupRecorderResources();
          handleRetryableCaptureFailure(token, 'no-speech');
          return;
        }
      }

      try {
        const ctx = getSharedAudioContext();
        if (ctx) {
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }
          if (finished || sessionTokenRef.current !== token) return;

          const analyser = ctx.createAnalyser();
          analyser.fftSize = 1024;
          sourceNode = ctx.createMediaStreamSource(stream);
          sourceNode.connect(analyser);
          const data = new Uint8Array(analyser.fftSize);
          let fallbackScheduled = false;

          vadTimer = setInterval(() => {
            if (finished || sessionTokenRef.current !== token) return;
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              const x = (data[i] - 128) / 128;
              sum += x * x;
            }
            const rms = Math.sqrt(sum / data.length);
            const now = Date.now();
            const elapsed = now - startedAt;

            if (rms > 0.0002) nonZeroFrames += 1;
            setAudioVolume(Math.min(1, rms * 10));

            if (elapsed < 380 && rms < 0.015) {
              baselineSum += rms;
              baselineCount += 1;
            }
            const baseline = baselineCount > 0 ? Math.min(0.011, baselineSum / baselineCount) : 0.003;
            const threshold = Math.max(0.0045, Math.min(0.016, baseline * 1.55));

            if (rms > threshold) {
              loudFrameCount += 1;
              speechDurationMs += 90;
              lastLoudAt = now;
              if (loudFrameCount >= 1 || rms > threshold * 1.35) {
                speechDetected = true;
              }
            }

            if (speechDetected && now - lastLoudAt >= 1200 && elapsed >= 500 && speechDurationMs >= 180) {
              if (!tailSendTimer) {
                clearInterval(vadTimer);
                vadTimer = null;
                tailSendTimer = setTimeout(() => finish('send'), 150);
              }
            } else if (!speechDetected && elapsed >= 2800 && nonZeroFrames === 0 && !fallbackScheduled) {
              fallbackScheduled = true;
              speechDetected = true;
              vadTimeoutTimer = setTimeout(() => finish('send'), 6000);
            } else if (!speechDetected && elapsed >= 14000) {
              finish('no-speech');
            } else if (elapsed >= 22000) {
              finish('send');
            }
          }, 90);
        } else {
          speechDetected = true;
          vadTimeoutTimer = setTimeout(() => finish('send'), 12000);
        }
      } catch {
        speechDetected = true;
        vadTimeoutTimer = setTimeout(() => finish('send'), 7000);
      }
    },
    [
      acquireMicStream,
      clearInactivityTimer,
      clearRetryTimer,
      handleRetryableCaptureFailure,
      isEn,
      setMicTracksEnabled,
      setVoiceStage,
      showStatus,
      transcribeAndHandle
    ]
  );

  // Primary capture engine: Web SpeechRecognition (live partial transcript + instant turnaround), with automatic MediaRecorder fallback
  const startListening = useCallback(
    async (explicitToken?: number) => {
      const token = explicitToken ?? sessionTokenRef.current;
      if (sessionTokenRef.current !== token) return;
      if (isRecordingActiveRef.current || stageRef.current === 'pensando') return;

      const SpeechRecCtor = !speechRecUnsupportedRef.current ? getSpeechRecognitionCtor() : null;
      if (!SpeechRecCtor) {
        await startMediaRecorderListening(token);
        return;
      }

      isRecordingActiveRef.current = true;
      clearInactivityTimer();
      clearRetryTimer();
      stopSpeech();
      // Keep mic stream alive; unmute so hardware stays warm (SpeechRecognition captures directly from OS mic)
      setMicTracksEnabled(true);

      let recognition: any;
      try {
        recognition = new SpeechRecCtor();
      } catch {
        isRecordingActiveRef.current = false;
        speechRecUnsupportedRef.current = true;
        await startMediaRecorderListening(token);
        return;
      }

      recognition.lang = isEn ? 'en-US' : 'pt-BR';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 3;

      // Parallel MediaRecorder backup so if mobile SpeechRecognition returns empty/no-speech,
      // the recorded audio is automatically sent to server transcription (/api/gemini transcribeAudio)
      let parallelRecorder: MediaRecorder | null = null;
      const parallelChunks: Blob[] = [];
      let parallelMime = 'audio/webm';
      let parallelStopPromise: Promise<Blob | null> | null = null;

      if (typeof MediaRecorder !== 'undefined' && hasLiveMicStream() && activeStreamRef.current) {
        try {
          const pickedMime = [
            'audio/webm;codecs=opus',
            'audio/webm',
            'audio/mp4',
            'audio/mp4;codecs=mp4a.40.2',
            'audio/ogg;codecs=opus',
            'audio/aac'
          ].find((m) => {
            try {
              return typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m);
            } catch {
              return false;
            }
          });
          parallelMime = pickedMime || 'audio/mp4';
          parallelRecorder = pickedMime
            ? new MediaRecorder(activeStreamRef.current, { mimeType: pickedMime })
            : new MediaRecorder(activeStreamRef.current);
          parallelRecorder.ondataavailable = (ev: BlobEvent) => {
            if (ev.data && ev.data.size > 0) parallelChunks.push(ev.data);
          };
          parallelRecorder.start(250);
        } catch {
          parallelRecorder = null;
        }
      }

      const stopParallelRecorder = (discard: boolean): Promise<Blob | null> => {
        if (!parallelRecorder) return Promise.resolve(null);
        const rec = parallelRecorder;
        parallelRecorder = null;
        if (parallelStopPromise) return parallelStopPromise;

        parallelStopPromise = new Promise<Blob | null>((resolve) => {
          const finalize = () => {
            if (discard || parallelChunks.length === 0) {
              resolve(null);
              return;
            }
            const actualType = rec.mimeType || parallelMime || parallelChunks[0]?.type || 'audio/mp4';
            resolve(new Blob(parallelChunks, { type: actualType }));
          };
          try {
            if (rec.state !== 'inactive') {
              rec.onstop = finalize;
              rec.onerror = finalize;
              rec.stop();
              setTimeout(finalize, 600);
            } else {
              finalize();
            }
          } catch {
            finalize();
          }
        });
        return parallelStopPromise;
      };

      let settled = false;
      let abortedByUser = false;
      let silenceCommitTimer: any = null;
      let maxListenTimer: any = null;
      let finalAccumulated = '';
      let latestCombined = '';
      const listenStartedAt = Date.now();

      const clearTimers = () => {
        if (silenceCommitTimer) {
          clearTimeout(silenceCommitTimer);
          silenceCommitTimer = null;
        }
        if (maxListenTimer) {
          clearTimeout(maxListenTimer);
          maxListenTimer = null;
        }
      };

      const tryServerAudioFallback = async (reason: 'no-speech' | 'fallback-recorder') => {
        const blob = await stopParallelRecorder(false);
        if (sessionTokenRef.current !== token || abortedByUser) return;
        const elapsedMs = Date.now() - listenStartedAt;

        if (blob && blob.size >= 1200 && elapsedMs >= 280) {
          const actualType = blob.type || parallelMime || 'audio/mp4';
          await transcribeAndHandle(blob, actualType, token);
          return;
        }
        if (reason === 'fallback-recorder') {
          void startMediaRecorderListening(token);
        } else {
          handleRetryableCaptureFailure(token, 'no-speech');
        }
      };

      const submitTranscript = (rawText: string) => {
        if (settled || abortedByUser || sessionTokenRef.current !== token) return;
        const clean = rawText.trim();
        settled = true;
        clearTimers();
        isRecordingActiveRef.current = false;
        if (recognitionRef.current?.isCurrent) {
          recognitionRef.current = null;
        }
        try { recognition.abort(); } catch {}
        setMicTracksEnabled(false);
        setAudioVolume(0);

        if (!clean || isLikelyEcho(clean, lastSpokenTextRef.current, lastSpokenAtRef.current)) {
          void tryServerAudioFallback('no-speech');
          return;
        }

        // Discard parallel backup recording since browser recognition succeeded
        void stopParallelRecorder(true);
        retryCountRef.current = 0;
        speechRecNetworkErrorCountRef.current = 0;
        setTranscript(clean);
        latestTranscriptRef.current = clean;
        void handleUserQuery(clean, token);
      };

      const fallbackToMediaRecorder = () => {
        if (settled || abortedByUser || sessionTokenRef.current !== token) return;
        settled = true;
        clearTimers();
        isRecordingActiveRef.current = false;
        if (recognitionRef.current?.isCurrent) {
          recognitionRef.current = null;
        }
        try { recognition.abort(); } catch {}
        void tryServerAudioFallback('fallback-recorder');
      };

      recognitionRef.current = {
        isCurrent: true,
        send: () => {
          if (latestCombined.trim()) {
            submitTranscript(latestCombined);
          } else {
            settled = true;
            clearTimers();
            isRecordingActiveRef.current = false;
            recognitionRef.current = null;
            try { recognition.abort(); } catch {}
            setMicTracksEnabled(false);
            setAudioVolume(0);
            void tryServerAudioFallback('no-speech');
          }
        },
        cancel: () => {
          abortedByUser = true;
          settled = true;
          clearTimers();
          isRecordingActiveRef.current = false;
          recognitionRef.current = null;
          try { recognition.abort(); } catch {}
          void stopParallelRecorder(true);
          setMicTracksEnabled(false);
          setAudioVolume(0);
          if (sessionTokenRef.current === token) {
            setVoiceStage('idle');
            setStatusText(null);
            setShowRetryButton(false);
          }
        },
        stop: () => {
          if (latestCombined.trim()) {
            submitTranscript(latestCombined);
          } else {
            try { recognition.stop(); } catch {}
          }
        },
        abort: () => {
          abortedByUser = true;
          settled = true;
          clearTimers();
          isRecordingActiveRef.current = false;
          try { recognition.abort(); } catch {}
          void stopParallelRecorder(true);
          setMicTracksEnabled(false);
          setAudioVolume(0);
        }
      };

      recognition.onresult = (event: any) => {
        if (settled || abortedByUser || sessionTokenRef.current !== token) return;
        // Strict echo guard while Nuci is speaking/thinking
        if (stageRef.current === 'saudando' || stageRef.current === 'falando' || stageRef.current === 'pensando') {
          return;
        }

        let interim = '';
        let finalPart = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          let text = '';
          for (let a = 0; a < res.length; a++) {
            const candidate = String(res[a]?.transcript || '').trim();
            if (candidate) {
              text = candidate;
              break;
            }
          }
          if (res.isFinal) {
            finalPart += text + ' ';
          } else {
            interim += text;
          }
        }
        if (finalPart) {
          finalAccumulated = `${finalAccumulated} ${finalPart}`.trim();
        }
        latestCombined = `${finalAccumulated} ${interim}`.trim();
        latestTranscriptRef.current = latestCombined;
        setTranscript(latestCombined);
        setAudioVolume(latestCombined ? 0.55 : 0.15);

        if (latestCombined) {
          showStatus(
            isEn ? `Listening… “${latestCombined}”` : `Ouvindo… “${latestCombined}”`,
            'listening',
            0
          );
        }

        if (finalPart.trim() && !interim.trim()) {
          submitTranscript(finalAccumulated);
          return;
        }

        if (silenceCommitTimer) clearTimeout(silenceCommitTimer);
        if (latestCombined) {
          silenceCommitTimer = setTimeout(() => {
            if (!settled && latestCombined.trim()) {
              submitTranscript(latestCombined);
            }
          }, 1250);
        }
      };

      recognition.onerror = (event: any) => {
        if (settled || abortedByUser || sessionTokenRef.current !== token) return;
        const errCode = String(event?.error || '').toLowerCase();
        console.warn('[Nuci voz] SpeechRecognition error:', errCode);

        if (errCode === 'aborted') {
          return;
        }
        if (errCode === 'not-allowed' || errCode === 'permission-denied') {
          settled = true;
          clearTimers();
          isRecordingActiveRef.current = false;
          recognitionRef.current = null;
          void stopParallelRecorder(true);
          setMicTracksEnabled(false);
          setVoiceStage('idle');
          showStatus(getMicErrorMessage({ name: 'NotAllowedError' }, isEn), 'notice', 0, { showRetry: true });
          return;
        }
        if (errCode === 'service-not-allowed' || errCode === 'language-not-supported' || errCode === 'audio-capture') {
          speechRecUnsupportedRef.current = true;
          fallbackToMediaRecorder();
          return;
        }
        if (errCode === 'network') {
          speechRecNetworkErrorCountRef.current += 1;
          if (speechRecNetworkErrorCountRef.current >= 2) {
            speechRecUnsupportedRef.current = true;
          }
          fallbackToMediaRecorder();
          return;
        }
        if (errCode === 'no-speech') {
          // Wait briefly in case parallel MediaRecorder captured low/short speech
          settled = true;
          clearTimers();
          isRecordingActiveRef.current = false;
          if (recognitionRef.current?.isCurrent) recognitionRef.current = null;
          setMicTracksEnabled(false);
          void tryServerAudioFallback('no-speech');
          return;
        }

        fallbackToMediaRecorder();
      };

      recognition.onend = () => {
        if (settled || abortedByUser || sessionTokenRef.current !== token) return;
        if (latestCombined.trim()) {
          submitTranscript(latestCombined);
          return;
        }
        settled = true;
        clearTimers();
        isRecordingActiveRef.current = false;
        if (recognitionRef.current?.isCurrent) recognitionRef.current = null;
        setMicTracksEnabled(false);
        void tryServerAudioFallback('no-speech');
      };

      setTranscript('');
      latestTranscriptRef.current = '';
      setVoiceStage('ouvindo');
      const remainingNoticeMs = preserveNoticeUntilRef.current - Date.now();
      if (remainingNoticeMs > 200) {
        if (noticeFollowupTimerRef.current) clearTimeout(noticeFollowupTimerRef.current);
        noticeFollowupTimerRef.current = setTimeout(() => {
          if (sessionTokenRef.current === token && stageRef.current === 'ouvindo' && !latestTranscriptRef.current) {
            preserveNoticeUntilRef.current = 0;
            showStatus(isEn ? 'Listening… you can speak' : 'Ouvindo… pode falar', 'listening', 0);
          }
        }, remainingNoticeMs);
      } else {
        preserveNoticeUntilRef.current = 0;
        showStatus(isEn ? 'Listening… you can speak' : 'Ouvindo… pode falar', 'listening', 0);
      }
      playSfx('pop');
      vibrate(15);

      maxListenTimer = setTimeout(() => {
        if (!settled && !abortedByUser && sessionTokenRef.current === token) {
          if (latestCombined.trim()) {
            submitTranscript(latestCombined);
          } else {
            settled = true;
            clearTimers();
            isRecordingActiveRef.current = false;
            if (recognitionRef.current?.isCurrent) recognitionRef.current = null;
            try { recognition.stop(); } catch {}
            setMicTracksEnabled(false);
            void tryServerAudioFallback('no-speech');
          }
        }
      }, 15000);

      try {
        recognition.start();
      } catch (startErr) {
        console.warn('[Nuci voz] SpeechRecognition start failed, falling back:', startErr);
        speechRecUnsupportedRef.current = true;
        fallbackToMediaRecorder();
      }
    },
    [
      clearInactivityTimer,
      clearRetryTimer,
      handleRetryableCaptureFailure,
      handleUserQuery,
      isEn,
      setMicTracksEnabled,
      setVoiceStage,
      showStatus,
      startMediaRecorderListening
    ]
  );

  const runVoiceTest = async (question: string) => {
    const token = ++sessionTokenRef.current;
    retryCountRef.current = 0;
    setVoiceStage('transcrevendo');
    showStatus(isEn ? 'Generating test audio...' : 'Gerando áudio de teste...', 'processing', 0);
    try {
      const audio: any = await textToSpeech(question, currentLanguage, { voiceName: MALU_VOICE_ID });
      if (!audio) throw new Error('tts-empty');
      const audioStr = String(audio);
      const blob =
        audioStr.startsWith('data:') || audioStr.startsWith('http') || audioStr.startsWith('blob:')
          ? await (await fetch(audioStr)).blob()
          : new Blob([Uint8Array.from(atob(audioStr.replace(/^data:[^;]+;base64,/, '')), (c) => c.charCodeAt(0))], {
              type: 'audio/wav'
            });
      await transcribeAndHandle(blob, 'audio/wav', token);
    } catch (err) {
      console.error('[Nuci voz] teste falhou', err);
      handleRetryableCaptureFailure(token);
    }
  };

  startListeningRef.current = startListening;

  // Step 1 on tap: request mic permission INSIDE the click gesture, keep stream alive (muted during greeting), speak greeting in Aoede voice, then transition straight to listening
  const activateAssistantWithGreeting = useCallback(async () => {
    if (stageRef.current === 'saudando') return;
    unlockAudio();
    clearInactivityTimer();
    clearRetryTimer();
    abortActiveRecognition();
    stopSpeech();

    const token = ++sessionTokenRef.current;
    retryCountRef.current = 0;
    speechRecNetworkErrorCountRef.current = 0;
    preserveNoticeUntilRef.current = 0;
    setShowRetryButton(false);

    // CRITICAL: Trigger getUserMedia synchronously inside the user click gesture (before awaiting TTS!)
    const needsPrompt = !hasLiveMicStream();
    if (needsPrompt) {
      setVoiceStage('saudando');
      showStatus(isEn ? 'Requesting microphone…' : 'Ativando microfone…', 'processing', 0);
    }
    const stream = await acquireMicStream(token);
    if (!stream || sessionTokenRef.current !== token) {
      // acquireMicStream already displayed the exact browser-specific error with Try again button
      return;
    }

    // Mute mic while Nuci greets so she never hears her own voice
    setMicTracksEnabled(false);
    setVoiceStage('saudando');

    const { spoken, display } = getTimeGreeting(profile, currentLanguage);
    lastSpokenTextRef.current = normalizeForEchoCheck(spoken);
    lastSpokenAtRef.current = Date.now();
    showStatus(isEn ? `Nuci speaking… ${display}` : `Nuci falando… ${display}`, 'speaking', 0);
    playSfx('crystal');
    vibrate([20, 40, 20]);

    let greetingHandled = false;
    const proceedToListening = (failed = false, err?: any) => {
      if (greetingHandled || sessionTokenRef.current !== token) return;
      greetingHandled = true;
      lastSpokenAtRef.current = Date.now();
      if (greetingFallbackTimerRef.current) {
        clearTimeout(greetingFallbackTimerRef.current);
        greetingFallbackTimerRef.current = null;
      }
      if (failed) {
        console.warn('[NutriAI LiveAssistant] Greeting voice notice:', err);
        const missingKey = getLastTtsErrorCode() === 'GEMINI_API_KEY_MISSING';
        preserveNoticeUntilRef.current = Date.now() + (missingKey ? 5500 : 2600);
        showStatus(
          missingKey
            ? isEn
              ? 'AI key missing on server (configure GEMINI_API_KEY).'
              : 'Chave de IA ausente no servidor (configure GEMINI_API_KEY na Vercel).'
            : isEn
            ? "Couldn't speak right now — go ahead, I'm listening"
            : 'Não consegui falar agora — pode falar que eu ouço',
          'notice',
          0
        );
      }
      retryTimerRef.current = setTimeout(() => {
        if (sessionTokenRef.current === token) {
          void startListening(token);
        }
      }, failed ? 260 : 320);
    };

    // Safety fallback so greeting never freezes on 'Nuci falando…' if audio stalls
    greetingFallbackTimerRef.current = setTimeout(() => {
      if (!greetingHandled && sessionTokenRef.current === token && stageRef.current === 'saudando') {
        stopSpeech();
        proceedToListening(true, 'greeting-timeout');
      }
    }, 16000);

    try {
      await speak(spoken, {
        lang: currentLanguage,
        voice: MALU_VOICE_ID,
        onEnded: () => proceedToListening(false),
        onError: (err) => proceedToListening(true, err)
      });
    } catch (err) {
      proceedToListening(true, err);
    }
  }, [
    abortActiveRecognition,
    acquireMicStream,
    clearInactivityTimer,
    clearRetryTimer,
    currentLanguage,
    hasLiveMicStream,
    isEn,
    profile,
    setMicTracksEnabled,
    setVoiceStage,
    showStatus,
    startListening
  ]);

  const activateRef = useRef(activateAssistantWithGreeting);
  activateRef.current = activateAssistantWithGreeting;
  const stopAllRef = useRef(stopAll);
  stopAllRef.current = stopAll;
  const statusTextRef = useRef(statusText);
  statusTextRef.current = statusText;
  const statusTypeRef = useRef(statusType);
  statusTypeRef.current = statusType;
  const audioVolumeRef = useRef(audioVolume);
  audioVolumeRef.current = audioVolume;

  // Toggle button click: Tap when idle -> acquire mic in click gesture, greet, then listen; Tap while active -> stop cleanly
  const handleToggleClick = () => {
    unlockAudio();
    playSfx('tap');
    vibrate(20);

    if (stageRef.current !== 'idle') {
      stopAll({ silent: true });
    } else {
      void activateAssistantWithGreeting();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleToggleClick();
    }
  };

  // Auto-activate if mounted lazily from a header tap
  useEffect(() => {
    if (autoActivatePending) {
      onAutoActivateConsumedRef.current?.();
      if (stageRef.current === 'idle') {
        void activateRef.current();
      }
    }
  }, [autoActivatePending]);

  // Listen for custom app open event (stable [] deps so state updates never trigger stopAll cleanup)
  useEffect(() => {
    const handleOpen = () => {
      unlockAudio();
      if (stageRef.current === 'idle') {
        void activateRef.current();
      }
    };
    window.addEventListener('app:openLiveAssistant', handleOpen);
    return () => {
      window.removeEventListener('app:openLiveAssistant', handleOpen);
      stopAllRef.current({ silent: true });
    };
  }, []);

  // Clean up timers/streams on unmount
  useEffect(() => {
    return () => {
      clearInactivityTimer();
      clearRetryTimer();
      releaseActiveMicStream();
      stopSpeech();
    };
  }, [clearInactivityTimer, clearRetryTimer, releaseActiveMicStream]);

  // Broadcast Malu live state globally for header & widgets
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const detail = {
      stage,
      isListening,
      isProcessing,
      isSpeaking,
      isSessionActive,
      isActive: isSessionActive,
      statusText,
      statusType,
      audioVolume,
      transcript
    };
    window.dispatchEvent(new CustomEvent('malu:live-state', { detail }));
  }, [stage, isListening, isProcessing, isSpeaking, isSessionActive, statusText, statusType, audioVolume, transcript]);

  // Support on-demand state polling and external stop controls
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleRequest = () => {
      const cur = stageRef.current;
      window.dispatchEvent(
        new CustomEvent('malu:live-state', {
          detail: {
            stage: cur,
            isListening: cur === 'ouvindo',
            isProcessing: cur === 'transcrevendo' || cur === 'pensando',
            isSpeaking: cur === 'saudando' || cur === 'falando',
            isSessionActive: cur !== 'idle',
            isActive: cur !== 'idle',
            statusText: statusTextRef.current,
            statusType: statusTypeRef.current,
            audioVolume: audioVolumeRef.current,
            transcript: latestTranscriptRef.current
          }
        })
      );
    };
    const handleStop = () => stopAllRef.current({ silent: true });
    window.addEventListener('malu:request-state', handleRequest);
    window.addEventListener('app:stopLiveAssistant', handleStop);
    return () => {
      window.removeEventListener('malu:request-state', handleRequest);
      window.removeEventListener('app:stopLiveAssistant', handleStop);
    };
  }, []);

  const isActive = isSessionActive;
  const stageAriaLabel = isEn
    ? stage === 'saudando' || stage === 'falando'
      ? 'Nuci speaking…'
      : stage === 'ouvindo'
      ? 'Listening… you can speak'
      : stage === 'transcrevendo'
      ? 'Transcribing…'
      : stage === 'pensando'
      ? 'Thinking…'
      : 'Activate Nuci'
    : stage === 'saudando' || stage === 'falando'
    ? 'Nuci falando…'
    : stage === 'ouvindo'
    ? 'Ouvindo… pode falar'
    : stage === 'transcrevendo'
    ? 'Transcrevendo…'
    : stage === 'pensando'
    ? 'Pensando…'
    : 'Ativar Nuci';

  const floatingMaluContent = (
    <div 
      id="malu-voice-floating-wrapper"
      className="fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center justify-end gap-2.5 pointer-events-none select-none px-4"
      style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
    >
      {/* Discreet Floating Status Pill centered above the circular button */}
      <AnimatePresence>
        {statusText && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className={`pointer-events-auto min-w-0 max-w-[min(88vw,21rem)] mx-auto px-3.5 py-2 rounded-2xl text-xs font-medium shadow-xl border backdrop-blur-md flex flex-wrap items-center justify-center gap-2 text-center ${
              statusType === 'speaking'
                ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-100'
                : statusType === 'processing'
                ? 'bg-cyan-950/90 border-cyan-500/50 text-cyan-100'
                : statusType === 'listening'
                ? 'bg-teal-950/90 border-teal-500/50 text-teal-100'
                : 'bg-slate-900/95 border-slate-700/70 text-slate-200'
            }`}
          >
            {statusType === 'notice' && showRetryButton && (
              <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            {statusType === 'notice' && !showRetryButton && (
              <Sparkles className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            )}
            {statusType === 'processing' && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400 shrink-0" />
            )}
            {statusType === 'speaking' && (
              <Volume2 className="w-3.5 h-3.5 animate-pulse text-emerald-400 shrink-0" />
            )}
            {statusType === 'listening' && (
              <Mic className="w-3.5 h-3.5 animate-pulse text-teal-400 shrink-0" />
            )}
            <span className="leading-snug break-words max-w-[min(78vw,19rem)]">{statusText}</span>
            {showRetryButton && !isListening && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    setShowRetryButton(false);
                    void activateAssistantWithGreeting();
                  }}
                  className="shrink-0 rounded-full bg-teal-500 hover:bg-teal-400 px-3 py-1 text-xs font-bold text-slate-950 cursor-pointer"
                >
                  {isEn ? 'Try again' : 'Tentar de novo'}
                </button>
                <button
                  type="button"
                  aria-label={isEn ? 'Dismiss notice' : 'Fechar aviso'}
                  onClick={() => {
                    setStatusText(null);
                    setStatusType('idle');
                    setShowRetryButton(false);
                  }}
                  className="shrink-0 rounded-full bg-white/15 hover:bg-white/25 px-2.5 py-1 text-xs font-bold text-white cursor-pointer"
                >
                  {isEn ? 'Close' : 'Fechar'}
                </button>
              </>
            )}
            {isListening && (
              <>
                <button
                  type="button"
                  onClick={() => recognitionRef.current?.send?.()}
                  className="shrink-0 rounded-full bg-emerald-500 px-3 py-1 text-xs font-bold text-white cursor-pointer"
                >
                  {isEn ? 'Send' : 'Enviar'}
                </button>
                <button
                  type="button"
                  onClick={() => recognitionRef.current?.cancel?.()}
                  className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Cancelar'}
                </button>
              </>
            )}
            {typeof window !== 'undefined' &&
              new URLSearchParams(window.location.search).has('maluVoiceTest') &&
              !isListening && (
                <>
                  <button
                    type="button"
                    onClick={() => void runVoiceTest('Quanto custa o plano Pro?')}
                    className="shrink-0 rounded-full bg-amber-500 px-3 py-1 text-xs font-bold text-white"
                  >
                    Testar voz: plano Pro
                  </button>
                  <button
                    type="button"
                    onClick={() => void runVoiceTest('Me passa uma receita simples de omelete proteica')}
                    className="shrink-0 rounded-full bg-amber-500 px-3 py-1 text-xs font-bold text-white"
                  >
                    Testar voz: receita
                  </button>
                </>
              )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Central Voice Button with High-Fidelity Circular Neon Halo Ring */}
      <div className="pointer-events-auto relative group p-1 flex items-center justify-center mx-auto shrink-0">
        {/* Ambient Neon Glow behind the button */}
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 7, repeat: Infinity, ease: "linear" }}
          className={`absolute inset-0 rounded-full blur-[6px] transition-all duration-500 pointer-events-none ${
            isListening
              ? 'bg-[conic-gradient(from_0deg,#00f2fe,#00ffcc,#10b981,#06b6d4,#00f2fe)] opacity-95 blur-[10px]'
              : isSpeaking
              ? 'bg-[conic-gradient(from_0deg,#00ffcc,#00ff66,#00ccff,#00ffcc)] opacity-90 blur-[8px]'
              : isProcessing
              ? 'bg-[conic-gradient(from_0deg,#06b6d4,#38bdf8,#00f2fe,#06b6d4)] opacity-90 blur-[8px]'
              : 'bg-[conic-gradient(from_0deg,#00f2fe,#4facfe,#00ff88,#00f2fe)] opacity-60 group-hover:opacity-90'
          }`}
        />

        {/* Outer Circular Neon Border Ring */}
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 7, repeat: Infinity, ease: "linear" }}
          className={`absolute inset-0 rounded-full p-[2px] transition-all duration-500 pointer-events-none ${
            isListening
              ? 'bg-[conic-gradient(from_0deg,#00f2fe,#00ffcc,#10b981,#06b6d4,#00f2fe)]'
              : isSpeaking
              ? 'bg-[conic-gradient(from_0deg,#00ffcc,#10b981,#06b6d4,#00ffcc)]'
              : isProcessing
              ? 'bg-[conic-gradient(from_0deg,#06b6d4,#38bdf8,#10b981,#06b6d4)]'
              : 'bg-[conic-gradient(from_0deg,#06b6d4,#10b981,#3b82f6,#06b6d4)]'
          }`}
        >
          <div className="w-full h-full rounded-full bg-transparent" />
        </motion.div>

        {/* Real-time Dynamic Voice Reactive Waves when listening */}
        {isListening && (
          <>
            {/* Outer dynamic voice shockwave */}
            <motion.div
              animate={{
                scale: 1.25 + audioVolume * 1.55,
                opacity: 0.15 + audioVolume * 0.75,
              }}
              transition={{
                type: "spring",
                stiffness: 260,
                damping: 18,
              }}
              className="absolute inset-0 rounded-full pointer-events-none bg-gradient-to-tr from-cyan-500/30 via-teal-400/25 to-emerald-400/20 blur-[6px]"
            />

            {/* Middle dynamic voice harmonic wave */}
            <motion.div
              animate={{
                scale: 1.12 + audioVolume * 1.05,
                opacity: 0.3 + audioVolume * 0.65,
              }}
              transition={{
                type: "spring",
                stiffness: 300,
                damping: 20,
              }}
              className="absolute inset-0 rounded-full pointer-events-none bg-gradient-to-tr from-emerald-400/35 via-cyan-400/30 to-teal-300/25 blur-[3px]"
            />

            {/* Inner dynamic voice core ring */}
            <motion.div
              animate={{
                scale: 1.04 + audioVolume * 0.6,
                opacity: 0.5 + audioVolume * 0.5,
              }}
              transition={{
                type: "spring",
                stiffness: 350,
                damping: 22,
              }}
              className="absolute inset-0 rounded-full pointer-events-none border border-cyan-300/60 bg-cyan-400/20 blur-[1px]"
            />

            {/* Radial Voice Equalizer Sound Bars on 4 Cardinal Axis */}
            {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, idx) => (
              <motion.div
                key={angle}
                style={{
                  transformOrigin: 'center center',
                  transform: `rotate(${angle}deg) translateY(-${30 + (idx % 2 === 0 ? 4 : 0)}px)`,
                }}
                animate={{
                  height: [6, Math.max(6, 6 + audioVolume * 22 * (idx % 2 === 0 ? 1.2 : 0.8)), 6],
                  opacity: Math.max(0.3, audioVolume * 1.4),
                  scaleY: 1 + audioVolume * 1.8,
                }}
                transition={{
                  duration: 0.12,
                  ease: "easeOut",
                }}
                className="absolute w-1 rounded-full bg-gradient-to-t from-emerald-400 to-cyan-300 pointer-events-none shadow-[0_0_8px_rgba(6,182,212,0.8)]"
              />
            ))}
          </>
        )}

        {/* Pulse Ripple Waves while speaking or processing */}
        {(isSpeaking || isProcessing) && (
          <motion.div
            animate={{
              scale: [1, 1.35, 1],
              opacity: [0.5, 0.15, 0.5]
            }}
            transition={{
              duration: 1.8,
              repeat: Infinity,
              ease: "easeInOut"
            }}
            className="absolute inset-0 rounded-full pointer-events-none bg-cyan-400/25 blur-[1px]"
          />
        )}

        {/* Main Floating Voice Button with Framer Motion Breathing & Real-Time Voice Volume Reaction */}
        <motion.button
          id="malu-voice-assistant-central-btn"
          data-malu-voice-id="Aoede"
          role="button"
          tabIndex={0}
          aria-label={stageAriaLabel}
          aria-pressed={isActive}
          animate={
            isListening
              ? {
                  scale: 1 + audioVolume * 0.18,
                  boxShadow: `0 10px 30px -4px rgba(6, 182, 212, ${0.5 + audioVolume * 0.5}), 0 0 ${15 + audioVolume * 35}px rgba(16, 185, 129, ${0.4 + audioVolume * 0.6})`
                }
              : isSpeaking
              ? {
                  scale: [1, 1.04, 1],
                  boxShadow: [
                    "0 10px 25px -5px rgba(16, 185, 129, 0.5)",
                    "0 14px 30px -3px rgba(16, 185, 129, 0.7)",
                    "0 10px 25px -5px rgba(16, 185, 129, 0.5)"
                  ]
                }
              : {
                  scale: 1,
                  boxShadow: "0 20px 25px -5px rgba(15, 23, 42, 0.6)"
                }
          }
          transition={
            isListening
              ? {
                  type: "spring",
                  stiffness: 350,
                  damping: 24,
                }
              : isSpeaking
              ? {
                  duration: 1.5,
                  repeat: Infinity,
                  ease: "easeInOut"
                }
              : { duration: 0.3 }
          }
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.92 }}
          onClick={handleToggleClick}
          onKeyDown={handleKeyDown}
          className={`relative z-10 w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center transition-colors duration-300 cursor-pointer outline-none focus:ring-2 focus:ring-cyan-400 focus:ring-offset-2 ${
            isListening
              ? 'bg-gradient-to-tr from-cyan-600 via-teal-500 to-emerald-400 text-white ring-2 ring-cyan-300/80'
              : isSpeaking
              ? 'bg-gradient-to-tr from-emerald-600 via-teal-600 to-cyan-500 text-white ring-2 ring-emerald-300/80'
              : isProcessing
              ? 'bg-gradient-to-tr from-teal-700 via-cyan-600 to-blue-600 text-white'
              : 'bg-gradient-to-tr from-slate-950 via-teal-950 to-slate-900 text-teal-300 border border-teal-500/40 hover:text-white hover:border-teal-300'
          }`}
          title={
            isEn
              ? (isActive
                  ? 'Tap to stop Nuci'
                  : 'Tap to talk with Nuci (Voice Assistant)')
              : (isActive
                  ? 'Toque para encerrar a Nuci'
                  : 'Toque para falar com a Nuci (Assistente de Voz)')
          }
        >
          {isProcessing ? (
            <Loader2 className="w-6 h-6 sm:w-7 sm:h-7 animate-spin text-white" />
          ) : isSpeaking ? (
            <Waves className="w-6 h-6 sm:w-7 sm:h-7 text-white animate-pulse" />
          ) : isListening ? (
            <motion.div
              animate={{
                scale: 1 + audioVolume * 0.25,
                filter: `drop-shadow(0 0 ${4 + audioVolume * 12}px rgba(255,255,255,0.95))`
              }}
              transition={{
                type: "spring",
                stiffness: 400,
                damping: 20
              }}
            >
              <Mic className="w-6 h-6 sm:w-7 sm:h-7 text-white" />
            </motion.div>
          ) : (
            <Mic className="w-6 h-6 sm:w-7 sm:h-7" />
          )}
        </motion.button>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(floatingMaluContent, document.body);
  }
  return floatingMaluContent;
}
