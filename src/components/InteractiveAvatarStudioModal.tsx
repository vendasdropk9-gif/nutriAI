import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  RotateCcw,
  Sparkles,
  Zap,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Compass,
  Eye,
  ZoomIn,
  Camera,
  Layers,
  ChevronDown,
  ChevronUp,
  Activity,
  Sliders,
  Check,
  Dumbbell,
  ShieldCheck,
  Maximize2,
  Share2,
  Flame,
  Scale,
  Ruler,
  SlidersHorizontal
} from 'lucide-react';
import { AvatarAnatomico } from './AvatarAnatomico';
import { Evolution3DTimelapseModal } from './Evolution3DTimelapseModal';
import {
  EXERCISE_DATABASE,
  DetailedExercise,
  getExerciseById,
  MUSCLE_GROUPS_CONFIG
} from '../data/exerciseDatabase';
import { UserProfile } from '../types';
import { playSfx, vibrate } from '../lib/sensory';
import { speak, stopSpeech } from '../lib/speech';
import { avatarGlobalStore, useAvatarGlobalState, SomatotypeType } from '../lib/avatarGlobalState';
import {
  AvatarCustomizationPanel,
  persistAvatarCustomizationToProfile,
} from './AvatarCustomizationPanel';
import { useLanguage, useTranslation } from '../contexts/LanguageContext';
export interface InteractiveAvatarStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile?: UserProfile | null;
  onUpdateProfile?: (
    profile: UserProfile | null | ((prev: UserProfile | null) => UserProfile | null)
  ) => void;
  initialExerciseId?: string;
}

export interface AvatarPoseItem {
  id: string;
  name: string;
  nameEn?: string;
  category: 'pose' | 'exercise';
  icon: string;
  targetMuscles: string[];
  targetMusclesEn?: string[];
  description: string;
  descriptionEn?: string;
  maluTip: string;
  maluTipEn?: string;
}

export const AVATAR_SPECIAL_POSES: AvatarPoseItem[] = [
  {
    id: 'pose-flex-biceps',
    name: 'Duplo Bíceps Frontal',
    nameEn: 'Front Double Biceps',
    category: 'pose',
    icon: '💪',
    targetMuscles: ['Bíceps', 'Deltóides', 'Peitoral'],
    targetMusclesEn: ['Biceps', 'Deltoids', 'Chest'],
    description: 'Pose clássica do fisiculturismo que contrai intensamente os picos dos bíceps, antebraços e deltóides com expansão da caixa torácica.',
    descriptionEn: 'Classic bodybuilding pose that intensely contracts biceps peaks, forearms, and deltoids with ribcage expansion.',
    maluTip: 'Contração máxima nos bíceps e deltóides! Mantenha os cotovelos alinhados aos ombros e o abdômen travado.',
    maluTipEn: 'Maximum contraction in your biceps and deltoids! Keep your elbows aligned with your shoulders and engage your core.'
  },
  {
    id: 'pose-victory',
    name: 'Pose de Vitória',
    nameEn: 'Victory Pose',
    category: 'pose',
    icon: '🏆',
    targetMuscles: ['Deltóides', 'Trapézio', 'Dorsais'],
    targetMusclesEn: ['Deltoids', 'Trapezius', 'Lats'],
    description: 'Braços erguidos em celebração de vitória com expansão torácica e ativação da cadeia posterior.',
    descriptionEn: 'Arms raised in victory celebration with chest expansion and posterior chain activation.',
    maluTip: 'Comemoração de vitória! Parabéns pelo foco. Essa postura eleva a energia e expande a capacidade pulmonar.',
    maluTipEn: 'Victory celebration! Great job staying focused. This posture boosts energy and expands lung capacity.'
  },
  {
    id: 'pose-stretch',
    name: 'Alongamento Dinâmico',
    nameEn: 'Dynamic Stretch',
    category: 'pose',
    icon: '🧘',
    targetMuscles: ['Dorsais', 'Oblíquos', 'Intercostais'],
    targetMusclesEn: ['Lats', 'Obliques', 'Intercostals'],
    description: 'Alongamento lateral dos braços e cadeia lateral do tronco para aumentar flexibilidade e alívio articular.',
    descriptionEn: 'Lateral stretch of the arms and side torso chain to increase flexibility and joint relief.',
    maluTip: 'Alongamento dinâmico: respire fundo e sinta o alívio nas fáscias musculares e na coluna vertebral.',
    maluTipEn: 'Dynamic stretch: breathe deeply and feel the release along your muscle fascia and spine.'
  },
  {
    id: 'pose-guard',
    name: 'Postura de Guarda & Foco',
    nameEn: 'Guard & Focus Stance',
    category: 'pose',
    icon: '🥊',
    targetMuscles: ['Abdômen', 'Deltóides', 'Antebraço'],
    targetMusclesEn: ['Abs', 'Deltoids', 'Forearms'],
    description: 'Postura atlética com queixo protegido, cotovelos fechados e core sob tensão contínua.',
    descriptionEn: 'Athletic stance with chin tucked, elbows close, and core under continuous tension.',
    maluTip: 'Postura de guarda ativa: queixo protegido, abdômen firme e pés bem apoiados para rápida resposta motora.',
    maluTipEn: 'Active guard stance: chin tucked, core tight, and feet grounded for fast motor response.'
  },
  {
    id: 'pose-breathe',
    name: 'Respiração Diafragmática',
    nameEn: 'Diaphragmatic Breathing',
    category: 'pose',
    icon: '🌬️',
    targetMuscles: ['Diafragma', 'Transverso Abdominal'],
    targetMusclesEn: ['Diaphragm', 'Transverse Abdominis'],
    description: 'Exercício de regulação respiratória e expansão torácica para oxigenação muscular e foco mental.',
    descriptionEn: 'Breathing regulation and chest expansion exercise for muscle oxygenation and mental focus.',
    maluTip: 'Puxe o ar pelo nariz expandindo a caixa torácica por 4 segundos, segure por 2 e solte lentamente.',
    maluTipEn: 'Inhale through your nose expanding your ribcage for 4 seconds, hold for 2, and exhale slowly.'
  },
  {
    id: 'pose-wave',
    name: 'Aceno Amigável da Malu',
    nameEn: "Malu's Friendly Wave",
    category: 'pose',
    icon: '👋',
    targetMuscles: ['Deltóides', 'Antebraço'],
    targetMusclesEn: ['Deltoids', 'Forearms'],
    description: 'Aceno amigável da assistente virtual com movimento biomecânico natural do membro superior.',
    descriptionEn: 'Friendly wave from your virtual assistant with natural upper-limb biomechanical motion.',
    maluTip: 'Olá! Sou a Malu, sua nutricionista e treinadora inteligente. Estou aqui para guiar cada movimento seu!',
    maluTipEn: 'Hi! I am Malu, your smart nutritionist and coach. I am here to guide every move you make!'
  }
];

export const MUSCLE_ANATOMY_GUIDE: {
  id: string;
  name: string;
  nameEn: string;
  role: string;
  roleEn: string;
  bestExercises: string[];
  primaryTone: string;
}[] = [
  {
    id: 'peitoral',
    name: 'Peitoral Maior & Menor',
    nameEn: 'Pectoralis Major & Minor',
    role: 'Adução e flexão horizontal do ombro. Fundamental para empurrar, estabilizar os membros superiores e proteger a articulação gleno-umeral.',
    roleEn: 'Horizontal shoulder adduction and flexion. Essential for pushing, upper-limb stabilization, and protecting the shoulder joint.',
    bestExercises: ['Supino Reto', 'Flexão de Braço', 'Crucifixo'],
    primaryTone: '#ef4444'
  },
  {
    id: 'biceps',
    name: 'Bíceps Braquial',
    nameEn: 'Biceps Brachii',
    role: 'Flexão do cotovelo e supinação potente do antebraço. Composto por cabeça longa e curta.',
    roleEn: 'Elbow flexion and strong forearm supination. Composed of the long and short heads.',
    bestExercises: ['Rosca Direta', 'Rosca Martelo', 'Rosca Scott'],
    primaryTone: '#f97316'
  },
  {
    id: 'triceps',
    name: 'Tríceps Braquial',
    nameEn: 'Triceps Brachii',
    role: 'Extensão completa do cotovelo. Representa aproximadamente 60% do volume total do braço.',
    roleEn: 'Full elbow extension. Accounts for roughly 60% of total upper-arm mass.',
    bestExercises: ['Tríceps Testa', 'Tríceps Corda', 'Mergulho'],
    primaryTone: '#38bdf8'
  },
  {
    id: 'deltoides',
    name: 'Deltóides (Ombros)',
    nameEn: 'Deltoids (Shoulders)',
    role: 'Abdução, flexão e rotação do braço. Proporciona largura escapular e proteção do manguito rotador.',
    roleEn: 'Arm abduction, flexion, and rotation. Provides shoulder width and rotator cuff protection.',
    bestExercises: ['Elevação Lateral', 'Desenvolvimento Militar', 'Elevação Frontal'],
    primaryTone: '#eab308'
  },
  {
    id: 'abdomen',
    name: 'Abdômen',
    nameEn: 'Abdominals (Core)',
    role: 'Estabilização central da coluna vertebral, controle intra-abdominal e sustentação de cargas axiais.',
    roleEn: 'Central spinal stabilization, intra-abdominal pressure control, and axial load support.',
    bestExercises: ['Prancha Isométrica', 'Crunch Abdominal', 'Elevação de Pernas'],
    primaryTone: '#10b981'
  },
  {
    id: 'costas',
    name: 'Dorsais & Trapézio',
    nameEn: 'Lats & Trapezius',
    role: 'Puxadas verticais e horizontais, retração escapular e suporte da postura bípede ereta.',
    roleEn: 'Vertical and horizontal pulling, scapular retraction, and upright posture support.',
    bestExercises: ['Puxada Alta', 'Remada Curvada', 'Barra Fixa'],
    primaryTone: '#8b5cf6'
  },
  {
    id: 'quadriceps',
    name: 'Quadríceps Femoral',
    nameEn: 'Quadriceps Femoris',
    role: 'Extensão potente dos joelhos e absorção de impacto na marcha, salto e agachamento.',
    roleEn: 'Powerful knee extension and impact absorption during walking, jumping, and squats.',
    bestExercises: ['Agachamento Livre', 'Leg Press 45°', 'Cadeira Extensora'],
    primaryTone: '#ec4899'
  },
  {
    id: 'gluteos',
    name: 'Glúteos (Máximo e Médio)',
    nameEn: 'Glutes (Maximus & Medius)',
    role: 'Maior grupo muscular propulsor do corpo humano. Responsável pela extensão e abdução do quadril.',
    roleEn: 'The largest propulsive muscle group in the human body. Drives hip extension and abduction.',
    bestExercises: ['Agachamento', 'Elevação Pélvica', 'Passada'],
    primaryTone: '#f43f5e'
  },
  {
    id: 'panturrilha',
    name: 'Panturrilhas (Tríceps Sural)',
    nameEn: 'Calves (Gastrocnemius & Soleus)',
    role: 'Flexão plantar do tornozelo e bombeamento do sangue venoso de volta ao coração.',
    roleEn: 'Ankle plantarflexion and assisting venous blood return from the lower limbs.',
    bestExercises: ['Gêmeos em Pé', 'Gêmeos Sentado', 'Pulos de Corda'],
    primaryTone: '#06b6d4'
  }
];

export const GLOW_PRESETS = [
  { id: 'fire', label: 'Fogo Neon', labelEn: 'Neon Fire', primary: '#ef4444', secondary: '#f97316' },
  { id: 'emerald', label: 'NutriAI Bio', labelEn: 'NutriAI Bio', primary: '#10b981', secondary: '#34d399' },
  { id: 'cyan', label: 'Cyber Tech', labelEn: 'Cyber Tech', primary: '#06b6d4', secondary: '#38bdf8' },
  { id: 'purple', label: 'Ametista VIP', labelEn: 'VIP Amethyst', primary: '#a855f7', secondary: '#c084fc' },
  { id: 'amber', label: 'Âmbar Solar', labelEn: 'Solar Amber', primary: '#f59e0b', secondary: '#fbbf24' }
];

export function InteractiveAvatarStudioModal({
  isOpen,
  onClose,
  profile,
  onUpdateProfile,
  initialExerciseId = 'seated-lateral-raises'
}: InteractiveAvatarStudioModalProps) {
  const { language } = useLanguage();
  const { t } = useTranslation();
  const isEn = (language || '').toLowerCase().startsWith('en');
  const langCode = isEn ? 'en-US' : 'pt-BR';

  // Global Avatar Morphing State
  const globalAvatarState = useAvatarGlobalState();
  const { bodyFatPercentage, somatotype, heightCm, shoulderWaistRatio } = globalAvatarState;

  // Navigation & Tool State
  const [activeTab, setActiveTab] = useState<'poses' | 'exercises' | 'anatomy' | 'style' | 'morphing' | 'outfit'>('poses');
  const [isDockCollapsed, setIsDockCollapsed] = useState(false);

  // Active Pose / Exercise Selection
  const [selectedPoseId, setSelectedPoseId] = useState<string>('pose-flex-biceps');
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>(initialExerciseId);
  const [exerciseCategoryFilter, setExerciseCategoryFilter] = useState<string>('all');
  const [isSpecialPoseActive, setIsSpecialPoseActive] = useState(true);

  // 3D Viewport Controls (gender synced & persisted via avatarGlobalStore)
  const [cameraView, setCameraView] = useState<'front' | 'side' | 'back' | 'detail' | 'top'>('front');
  const gender = globalAvatarState.gender;
  const setGender = (next: 'male' | 'female' | ((prev: 'male' | 'female') => 'male' | 'female')) => {
    const resolved = typeof next === 'function' ? next(globalAvatarState.gender) : next;
    const updated = avatarGlobalStore.setGender(resolved);
    persistAvatarCustomizationToProfile(updated, profile, onUpdateProfile);
  };
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [activeGlowPreset, setActiveGlowPreset] = useState(GLOW_PRESETS[1]); // Emerald
  const [selectedMuscle, setSelectedMuscle] = useState<string | null>(null);
  const muscleDefinition = 1.35;
  const skinTexture = 0.65;

  // Audio & Speech & Modals
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [screenshotSuccess, setScreenshotSuccess] = useState<boolean>(false);
  const [isTimelapseOpen, setIsTimelapseOpen] = useState<boolean>(false);

  // Sync initial exercise if provided
  useEffect(() => {
    if (initialExerciseId) {
      setSelectedExerciseId(initialExerciseId);
    }
  }, [initialExerciseId]);

  // Construct active exercise representation for 3D engine
  const activeExerciseFor3D = useMemo<DetailedExercise>(() => {
    if (isSpecialPoseActive) {
      const pose = AVATAR_SPECIAL_POSES.find(p => p.id === selectedPoseId) || AVATAR_SPECIAL_POSES[0];
      return {
        id: pose.id,
        name: isEn ? (pose.nameEn || pose.name) : pose.name,
        category: 'shoulders',
        categoryLabel: isEn ? 'Interactive Pose' : 'Pose Interativa',
        position: 'standing',
        primaryMuscles: isEn ? (pose.targetMusclesEn || pose.targetMuscles) : pose.targetMuscles,
        secondaryMuscles: isEn ? ['Abs', 'Stabilizers'] : ['Abdômen', 'Estabilizadores'],
        suggestedSets: 3,
        suggestedReps: isEn ? 'Isometric hold' : 'Contração isométrica',
        restSeconds: 30,
        description: isEn ? (pose.descriptionEn || pose.description) : pose.description,
        executionTips: [isEn ? (pose.maluTipEn || pose.maluTip) : pose.maluTip],
        audioExplanation: isEn ? (pose.maluTipEn || pose.maluTip) : pose.maluTip,
        highlightColorPrimary: activeGlowPreset.primary,
        highlightColorSecondary: activeGlowPreset.secondary
      } as unknown as DetailedExercise;
    }

    const ex = getExerciseById(selectedExerciseId) || EXERCISE_DATABASE[0];
    return {
      ...ex,
      highlightColorPrimary: activeGlowPreset.primary,
      highlightColorSecondary: activeGlowPreset.secondary
    };
  }, [isSpecialPoseActive, selectedPoseId, selectedExerciseId, activeGlowPreset, isEn]);

  // Handle Speech with Malu Aoede
  const speakWithMalu = async (text: string) => {
    if (!text) return;
    playSfx('tap');
    vibrate(10);
    stopSpeech();
    setIsSpeaking(true);
    try {
      await speak(text, {
        voice: 'Aoede',
        lang: langCode,
        onEnded: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false)
      });
    } catch {
      setIsSpeaking(false);
    }
  };

  // Trigger pose selection
  const handleSelectPose = (pose: AvatarPoseItem) => {
    playSfx('tap');
    vibrate(12);
    setSelectedPoseId(pose.id);
    setIsSpecialPoseActive(true);
    speakWithMalu(isEn ? (pose.maluTipEn || pose.maluTip) : pose.maluTip);
  };

  // Trigger exercise selection
  const handleSelectExercise = (exercise: DetailedExercise) => {
    playSfx('tap');
    vibrate(12);
    setSelectedExerciseId(exercise.id);
    setIsSpecialPoseActive(false);
    const exSpeech = isEn
      ? `${exercise.englishName || exercise.name}. Target muscles: ${(exercise.primaryMuscles || []).map(m => t(m)).join(', ')}. ${exercise.suggestedSets || 3} sets of ${exercise.suggestedReps || '10 reps'}.`
      : (exercise.audioExplanation || exercise.description || exercise.name);
    speakWithMalu(exSpeech);
  };

  // Trigger muscle inspection
  const handleInspectMuscle = (m: typeof MUSCLE_ANATOMY_GUIDE[0]) => {
    playSfx('tap');
    vibrate(14);
    setSelectedMuscle(m.id);
    speakWithMalu(isEn ? `${m.nameEn}: ${m.roleEn}` : `${m.name}: ${m.role}`);
  };

  // Screenshot / Snapshot feature
  const handleCaptureSnapshot = () => {
    playSfx('crystal');
    vibrate(25);
    try {
      const canvases = document.querySelectorAll('canvas');
      if (canvases.length > 0) {
        const lastCanvas = canvases[canvases.length - 1];
        const dataUrl = lastCanvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = `nutriai-avatar-${isSpecialPoseActive ? selectedPoseId : selectedExerciseId}.png`;
        link.href = dataUrl;
        link.click();
        setScreenshotSuccess(true);
        setTimeout(() => setScreenshotSuccess(false), 3000);
      }
    } catch (e) {
      console.warn('Could not export canvas directly:', e);
    }
  };

  // Keyboard shortcut 'H' to toggle dock per Skill directives
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') {
        setIsDockCollapsed(prev => !prev);
      }
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md overflow-hidden select-none animate-in fade-in duration-300">
        
        {/* ================================================================ */}
        {/* TOP BAR: Title, Spec Badge, Close Button                         */}
        {/* ================================================================ */}
        <div className="absolute top-4 inset-x-4 md:inset-x-8 z-30 flex items-center justify-between pointer-events-auto">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/90 border border-emerald-500/30 shadow-xl backdrop-blur-md">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              <h2 className="text-xs md:text-sm font-serif font-bold text-white tracking-wide flex items-center gap-1.5">
                <span>{isEn ? '3D Interactive Avatar Studio' : 'Estúdio Interativo do Avatar 3D'}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  {isEn ? '360° FREE' : '360° LIVRE'}
                </span>
              </h2>
            </div>

            {/* Gesture Tip Badge */}
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/80 border border-slate-700/60 text-[11px] text-slate-300 backdrop-blur-md">
              <Compass className="w-3.5 h-3.5 text-cyan-400" />
              <span>{isEn ? 'Drag to rotate at any angle • Pinch to zoom' : 'Arraste para girar em qualquer ângulo • Pinça para zoom'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Timelapse 3D Button */}
            <button
              type="button"
              onClick={() => {
                playSfx('crystal');
                vibrate(15);
                setIsTimelapseOpen(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white border border-purple-400/40 text-xs font-bold shadow-lg transition-all active:scale-95 cursor-pointer"
              title={isEn ? 'Open 3D Evolution Comparison & Body Timelapse' : 'Abrir Comparativo 3D de Evolução e Timelapse Corporal'}
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-200" />
              <span className="hidden sm:inline">{isEn ? '3D Timelapse' : 'Timelapse 3D'}</span>
            </button>

            {/* Snapshot Button */}
            <button
              type="button"
              onClick={handleCaptureSnapshot}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700/80 text-xs font-bold shadow-lg transition-all active:scale-95 cursor-pointer"
              title={isEn ? 'Save high-definition avatar photo' : 'Salvar foto do avatar em alta definição'}
            >
              <Camera className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">{screenshotSuccess ? (isEn ? 'Saved!' : 'Salvo!') : (isEn ? 'Capture Photo' : 'Capturar Foto')}</span>
            </button>

            {/* Malu Voice Guide Button */}
            <button
              type="button"
              data-malu-voice-id="Aoede"
              onClick={() => {
                if (isSpeaking) {
                  stopSpeech();
                  setIsSpeaking(false);
                } else {
                  const exForSpeech = isSpecialPoseActive
                    ? activeExerciseFor3D.executionTips?.[0] || activeExerciseFor3D.description
                    : isEn
                      ? `${activeExerciseFor3D.englishName || activeExerciseFor3D.name}. Target muscles: ${(activeExerciseFor3D.primaryMuscles || []).map(m => t(m)).join(', ')}.`
                      : activeExerciseFor3D.audioExplanation || activeExerciseFor3D.description;
                  speakWithMalu(exForSpeech || '');
                }
              }}
              className={`p-2.5 rounded-xl border text-xs font-bold shadow-lg transition-all active:scale-95 cursor-pointer flex items-center justify-center ${
                isSpeaking
                  ? 'bg-emerald-500 text-white border-emerald-400 animate-pulse'
                  : 'bg-slate-900/90 text-slate-300 border-slate-700/80 hover:bg-slate-800'
              }`}
              title={isEn ? 'Listen to voice guidance with Malu (Aoede Voice)' : 'Ouvir instrução de voz com a Malu (Voz Aoede)'}
            >
              {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
            </button>

            {/* Close Button */}
            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                stopSpeech();
                onClose();
              }}
              className="p-2.5 rounded-xl bg-slate-900/90 hover:bg-red-500/20 text-slate-300 hover:text-white border border-slate-700/80 hover:border-red-500/40 transition-all active:scale-95 cursor-pointer"
              title={isEn ? 'Close Avatar Studio' : 'Fechar Estúdio do Avatar'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ================================================================ */}
        {/* CENTER 3D VIEWPORT (100% UNOBSTRUCTED)                           */}
        {/* ================================================================ */}
        <div className="w-full h-full relative cursor-grab active:cursor-grabbing flex items-center justify-center">
          <AvatarAnatomico
            profile={profile}
            exercise={activeExerciseFor3D}
            gender={gender}
            cameraView={cameraView}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            enableOrbitControls={true}
            showReferenceControls={false}
            showOverlayBadges={false}
            muscleDefinition={muscleDefinition}
            skinTexture={skinTexture}
            uHighlightColorPrimary={activeGlowPreset.primary}
            uHighlightColorSecondary={activeGlowPreset.secondary}
            highlightColorPrimary={activeGlowPreset.primary}
            highlightColorSecondary={activeGlowPreset.secondary}
            highlightOverride={selectedMuscle}
          />
        </div>

        {/* Floating Perspective Angles & Character Pill Overlay (Top Right) */}
        <div className="absolute top-20 right-4 md:right-8 z-20 flex flex-col items-end gap-1.5 pointer-events-auto">
          {/* Homem / Mulher quick switch (David / Jody) */}
          <div className="bg-slate-950/85 backdrop-blur-md p-1 rounded-2xl border border-emerald-500/35 shadow-2xl flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                vibrate(10);
                setGender('male');
              }}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                gender === 'male'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
              title={isEn ? 'Select male model (David)' : 'Selecionar modelo masculino (David)'}
            >
              {isEn ? 'Men' : 'Homem'}
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                vibrate(10);
                setGender('female');
              }}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                gender === 'female'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
              title={isEn ? 'Select female model (Jody)' : 'Selecionar modelo feminino (Jody)'}
            >
              {isEn ? 'Women' : 'Mulher'}
            </button>
          </div>

          <div className="bg-slate-950/85 backdrop-blur-md p-1.5 rounded-2xl border border-slate-700/60 shadow-2xl flex flex-col gap-1">
            {([
              { id: 'front' as const, label: isEn ? 'Front' : 'Frente', icon: Eye },
              { id: 'side' as const, label: isEn ? 'Side' : 'Lado', icon: Compass },
              { id: 'back' as const, label: isEn ? 'Back' : 'Costas', icon: RotateCcw },
              { id: 'top' as const, label: isEn ? 'Top' : 'Cima', icon: Maximize2 },
              { id: 'detail' as const, label: 'Zoom', icon: ZoomIn },
            ]).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  playSfx('tap');
                  vibrate(10);
                  setCameraView(id);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  cameraView === id
                    ? 'bg-emerald-500 text-white shadow-md'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                }`}
                title={isEn ? `Switch to ${label} view` : `Mudar para visão de ${label}`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Quick Play/Pause & Speed */}
          <div className="bg-slate-950/85 backdrop-blur-md p-1.5 rounded-2xl border border-slate-700/60 shadow-2xl flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                vibrate(10);
                setIsPlaying(!isPlaying);
              }}
              className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-all cursor-pointer"
              title={isPlaying ? (isEn ? 'Pause Animation' : 'Pausar Animação') : (isEn ? 'Resume Animation' : 'Continuar Animação')}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-emerald-400 text-emerald-400" />}
            </button>
            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                vibrate(10);
                setPlaybackSpeed(prev => prev === 1 ? 1.5 : prev === 1.5 ? 0.5 : 1);
              }}
              className="px-2.5 py-1 rounded-xl text-[11px] font-mono font-bold bg-slate-800/80 hover:bg-slate-700 text-emerald-400 transition-all cursor-pointer"
              title={isEn ? 'Animation Speed (0.5x, 1x, 1.5x)' : 'Velocidade da Animação (0.5x, 1x, 1.5x)'}
            >
              {playbackSpeed}x
            </button>
          </div>
        </div>

        {/* ================================================================ */}
        {/* ERGONOMIC COLLAPSIBLE BOTTOM CONTROL DOCK                        */}
        {/* Strictly compliant with Three.js Skill Section 5 directives       */}
        {/* ================================================================ */}
        <div
          className={`absolute left-1/2 -translate-x-1/2 z-30 w-full max-w-4xl px-3 sm:px-6 transition-all duration-300 ease-out pointer-events-auto ${
            isDockCollapsed ? 'bottom-2' : 'bottom-4'
          }`}
        >
          {/* Collapse / Expand Toggle Button */}
          <div className="flex justify-center mb-1.5">
            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                vibrate(10);
                setIsDockCollapsed(!isDockCollapsed);
              }}
              className="flex items-center gap-1.5 px-4 py-1 rounded-full bg-slate-950/90 hover:bg-slate-900 border border-slate-700/80 text-[11px] font-bold text-slate-300 hover:text-white backdrop-blur-md shadow-xl transition-all cursor-pointer active:scale-95"
              title={isEn ? 'Show or Hide Interactive Control Panel (Key H)' : 'Ocultar ou Exibir Painel de Controle Interativo (Tecla H)'}
            >
              {isDockCollapsed ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{isEn ? 'Show Avatar Controls' : 'Exibir Controles do Avatar'}</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  <span>{isEn ? 'Hide Controls (Cinema Mode)' : 'Ocultar Controles (Modo Cinema)'}</span>
                </>
              )}
            </button>
          </div>

          {/* Main Dock Container */}
          {!isDockCollapsed && (
            <motion.div
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 15 }}
              className="rounded-3xl bg-slate-950/95 border border-slate-700/80 shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-xl p-3 md:p-4 space-y-3"
            >
              {/* Category Tab Switcher */}
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar">
                  {[
                    { id: 'poses' as const, label: isEn ? 'Special Poses' : 'Poses Especiais', icon: Sparkles },
                    { id: 'exercises' as const, label: isEn ? '3D Exercises' : 'Exercícios 3D', icon: Dumbbell },
                    { id: 'anatomy' as const, label: isEn ? 'Muscle Atlas' : 'Atlas Muscular', icon: Activity },
                    { id: 'morphing' as const, label: isEn ? 'Body Type & Morphing' : 'Biotipo & Morphing', icon: SlidersHorizontal },
                    { id: 'outfit' as const, label: 'Outfit Studio', icon: Layers },
                    { id: 'style' as const, label: isEn ? 'Style & Gender' : 'Estilo & Gênero', icon: Sliders }
                  ].map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        playSfx('tap');
                        vibrate(10);
                        setActiveTab(id);
                      }}
                      className={`px-3 sm:px-4 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        activeTab === id
                          ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/25'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                {/* Gender Switch */}
                <button
                  type="button"
                  onClick={() => {
                    playSfx('tap');
                    vibrate(12);
                    setGender(prev => prev === 'female' ? 'male' : 'female');
                  }}
                  className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold text-cyan-300 border border-slate-700 transition-all cursor-pointer active:scale-95"
                  title={isEn ? 'Switch between Male and Female models' : 'Alternar entre variante Masculina e Feminina'}
                >
                  <span>{gender === 'female' ? (isEn ? 'Female ♀' : 'Feminino ♀') : (isEn ? 'Male ♂' : 'Masculino ♂')}</span>
                </button>
              </div>

              {/* TAB CONTENT 1: SPECIAL POSES */}
              {activeTab === 'poses' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 pt-1">
                  {AVATAR_SPECIAL_POSES.map((pose) => {
                    const isSelected = isSpecialPoseActive && selectedPoseId === pose.id;
                    const displayName = isEn ? (pose.nameEn || pose.name) : pose.name;
                    const displayMuscle = isEn ? (pose.targetMusclesEn?.[0] || pose.targetMuscles[0]) : pose.targetMuscles[0];
                    return (
                      <button
                        key={pose.id}
                        type="button"
                        onClick={() => handleSelectPose(pose)}
                        className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                          isSelected
                            ? 'bg-emerald-950/60 border-emerald-400 text-white shadow-[0_0_15px_rgba(16,185,129,0.2)]'
                            : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:bg-slate-900 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="text-xl">{pose.icon}</span>
                          {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />}
                        </div>
                        <div>
                          <p className="text-xs font-bold truncate leading-snug">{displayName}</p>
                          <p className="text-[10px] text-slate-400 truncate">{displayMuscle}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* TAB CONTENT 2: EXERCISES 3D */}
              {activeTab === 'exercises' && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    <button
                      type="button"
                      onClick={() => setExerciseCategoryFilter('all')}
                      className={`shrink-0 px-2.5 py-1 rounded-xl border text-[11px] font-bold transition-all cursor-pointer ${
                        exerciseCategoryFilter === 'all'
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50'
                          : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {isEn ? `All (${EXERCISE_DATABASE.length})` : `Todos (${EXERCISE_DATABASE.length})`}
                    </button>
                    {MUSCLE_GROUPS_CONFIG.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          playSfx('tap');
                          setExerciseCategoryFilter(g.id);
                          const firstMatch = EXERCISE_DATABASE.find((ex) => ex.category === g.id);
                          if (firstMatch) handleSelectExercise(firstMatch);
                        }}
                        className={`shrink-0 px-2.5 py-1 rounded-xl border text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                          exerciseCategoryFilter === g.id
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50'
                            : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: g.color }} />
                        <span>{t(g.label)}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    {(exerciseCategoryFilter === 'all'
                      ? EXERCISE_DATABASE
                      : EXERCISE_DATABASE.filter((ex) => ex.category === exerciseCategoryFilter)
                    ).map((ex) => {
                      const isSelected = !isSpecialPoseActive && selectedExerciseId === ex.id;
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => handleSelectExercise(ex)}
                          className={`shrink-0 px-3 py-2 rounded-2xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                            isSelected
                              ? 'bg-emerald-500 text-white border-emerald-400 shadow-md'
                              : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:bg-slate-900'
                          }`}
                        >
                          <Dumbbell className="w-3.5 h-3.5" />
                          <span>{isEn && ex.englishName ? ex.englishName : ex.name}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-400 px-1">
                    {isEn
                      ? 'Select a muscle group and exercise to watch the avatar perform the full movement with real-time biomechanics and muscle activation.'
                      : 'Selecione um grupo muscular e exercício para ver o avatar executando o movimento completo com biomecânica e ativação em tempo real.'}
                  </p>
                </div>
              )}

              {/* TAB CONTENT 3: ATLAS MUSCULAR (TAP TO INSPECT) */}
              {activeTab === 'anatomy' && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-9 gap-1.5">
                    {MUSCLE_ANATOMY_GUIDE.map((m) => {
                      const isSelected = selectedMuscle === m.id;
                      const mLabel = isEn ? m.nameEn : m.name;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleInspectMuscle(m)}
                          className={`p-2 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-1 ${
                            isSelected
                              ? 'bg-emerald-500 text-white border-emerald-400 shadow-md'
                              : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-900'
                          }`}
                        >
                          <Activity className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-[10px] font-bold truncate w-full">{mLabel.split(' ')[0]}</span>
                        </button>
                      );
                    })}
                  </div>
                  {selectedMuscle && (() => {
                    const activeAnatomy = MUSCLE_ANATOMY_GUIDE.find(m => m.id === selectedMuscle);
                    return (
                      <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs text-slate-300">
                        <p className="line-clamp-1">
                          <strong className="text-emerald-300">
                            {isEn ? activeAnatomy?.nameEn : activeAnatomy?.name}:
                          </strong>{' '}
                          {isEn ? activeAnatomy?.roleEn : activeAnatomy?.role}
                        </p>
                        <button
                          type="button"
                          onClick={() => setSelectedMuscle(null)}
                          className="text-[10px] font-bold text-slate-400 hover:text-white shrink-0 ml-2"
                        >
                          {isEn ? 'Clear' : 'Limpar'}
                        </button>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* TAB CONTENT 4: PERSONALIZAR AVATAR & STYLE */}
              {activeTab === 'style' && (
                <div className="space-y-3 pt-1 max-h-[300px] overflow-y-auto pr-1">
                  <AvatarCustomizationPanel
                    compact
                    profile={profile}
                    onUpdateProfile={onUpdateProfile}
                  />

                  {/* Glow Color Palettes & Playback speed */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400 font-bold">{isEn ? 'Muscle Glow:' : 'Brilho Muscular:'}</span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {GLOW_PRESETS.map((p) => {
                          const isSelected = activeGlowPreset.id === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                playSfx('tap');
                                vibrate(8);
                                setActiveGlowPreset(p);
                              }}
                              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                                isSelected
                                  ? 'bg-slate-800 text-white border-emerald-400 shadow-md'
                                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: p.primary }}
                              />
                              <span>{isEn ? p.labelEn : p.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-slate-400 font-bold">{isEn ? 'Speed:' : 'Velocidade:'}</span>
                      {[0.5, 1.0, 1.5, 2.0].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            playSfx('tap');
                            vibrate(8);
                            setPlaybackSpeed(s);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                            playbackSpeed === s
                              ? 'bg-emerald-500 text-white'
                              : 'bg-slate-900 text-slate-400 hover:text-white'
                          }`}
                        >
                          {s}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB CONTENT 5: BIOTIPO & MORPHING CORPORAL */}
              {activeTab === 'morphing' && (
                <div className="space-y-3 pt-1">
                  {/* Body Fat Percentage Slider */}
                  <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-200 font-bold flex items-center gap-1.5">
                        <Flame className="w-4 h-4 text-amber-400" />
                        <span>{isEn ? 'Estimated Body Fat Percentage:' : 'Percentual de Gordura Corporal Estimado:'}</span>
                      </span>
                      <span className="text-xs font-mono font-black text-amber-300 bg-amber-500/20 px-2.5 py-0.5 rounded-lg border border-amber-500/30">
                        {bodyFatPercentage}%
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min="8"
                        max="35"
                        step="1"
                        value={bodyFatPercentage}
                        onChange={(e) => {
                          avatarGlobalStore.setBodyFatPercentage(Number(e.target.value));
                        }}
                        className="flex-1 h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
                      />
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-white/10 shrink-0">
                        {bodyFatPercentage <= 11
                          ? (isEn ? '🔥 Shredded Athlete' : '🔥 Trincado Atleta')
                          : bodyFatPercentage <= 16
                          ? (isEn ? '⚡ Defined Athletic' : '⚡ Atlético Definido')
                          : bodyFatPercentage <= 21
                          ? (isEn ? '🌱 Natural Solid' : '🌱 Natural Encorpado')
                          : (isEn ? '🏋️ Soft / Endomorph' : '🏋️ Suave / Endomorfo')}
                      </span>
                    </div>
                  </div>

                  {/* Somatotype Selector */}
                  <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-200 font-bold flex items-center gap-1.5">
                        <Scale className="w-4 h-4 text-emerald-400" />
                        <span>{isEn ? 'Somatotype Body Build:' : 'Biotipo Somatotópico:'}</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {somatotype === 'ectomorph'
                          ? (isEn ? '⚡ Ectomorph (Long & Lean)' : '⚡ Ectomorfo (Longilíneo & Magro)')
                          : somatotype === 'endomorph'
                          ? (isEn ? '🔥 Endomorph (Robust & Strong)' : '🔥 Endomorfo (Robusto & Força)')
                          : (isEn ? '💪 Mesomorph (Athletic & V-Taper)' : '💪 Mesomorfo (Atlético & V-Taper)')}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'ectomorph' as const, build: 'lean' as const, label: isEn ? '⚡ Leaner (Ectomorph)' : '⚡ Mais magro (Ectomorfo)', bf: 10, sw: 1.1, desc: isEn ? 'Slender silhouette' : 'Silhueta esbelta' },
                        { id: 'mesomorph' as const, build: 'athletic' as const, label: isEn ? '💪 Athletic (Mesomorph)' : '💪 Atlético (Mesomorfo)', bf: 14, sw: 1.3, desc: isEn ? 'Balanced proportion' : 'Proporção equilibrada' },
                        { id: 'endomorph' as const, build: 'strong' as const, label: isEn ? '🔥 Stronger (Endomorph)' : '🔥 Mais forte (Endomorfo)', bf: 22, sw: 1.0, desc: isEn ? 'More robust frame' : 'Estrutura mais robusta' },
                      ].map((s) => {
                        const isSelected = somatotype === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              playSfx('tap');
                              vibrate(12);
                              avatarGlobalStore.setSomatotype(s.id);
                              avatarGlobalStore.setBodyFatPercentage(s.bf);
                              avatarGlobalStore.setShoulderWaistRatio(s.sw);
                              const next = avatarGlobalStore.setBodyBuild(s.build);
                              persistAvatarCustomizationToProfile(next, profile, onUpdateProfile);
                            }}
                            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1 active:scale-95 ${
                              isSelected
                                ? 'bg-emerald-500 text-slate-950 font-black border-emerald-300 shadow-lg shadow-emerald-500/20'
                                : 'bg-slate-950/80 text-slate-300 border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="text-xs font-bold">{s.label}</div>
                            <div className={`text-[9px] ${isSelected ? 'text-slate-900 font-medium' : 'text-slate-400'}`}>
                              {s.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Height & V-Taper Sliders Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Height Slider */}
                    <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-200 font-bold flex items-center gap-1.5">
                          <Ruler className="w-3.5 h-3.5 text-cyan-400" /> {isEn ? 'Estimated Height:' : 'Altura Estimada:'}
                        </span>
                        <span className="font-mono font-bold text-cyan-300">{heightCm} cm</span>
                      </div>
                      <input
                        type="range"
                        min="145"
                        max="210"
                        step="1"
                        value={heightCm}
                        onChange={(e) => avatarGlobalStore.setHeightCm(Number(e.target.value))}
                        className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                      />
                    </div>

                    {/* Shoulder-Waist V-Taper Ratio Slider */}
                    <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-200 font-bold flex items-center gap-1.5">
                          <SlidersHorizontal className="w-3.5 h-3.5 text-rose-400" /> {isEn ? 'V-Taper Ratio:' : 'Proporção V-Taper:'}
                        </span>
                        <span className="font-mono font-bold text-rose-300">{shoulderWaistRatio.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min="0.80"
                        max="1.60"
                        step="0.05"
                        value={shoulderWaistRatio}
                        onChange={(e) => avatarGlobalStore.setShoulderWaistRatio(Number(e.target.value))}
                        className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-rose-400"
                      />
                    </div>
                  </div>

                  {/* Reset Button */}
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        playSfx('tap');
                        vibrate(10);
                        avatarGlobalStore.resetBodyMorphing();
                      }}
                      className="text-[11px] text-slate-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isEn ? 'Reset Default Body Type' : 'Restaurar Biotipo Padrão'}</span>
                    </button>

                    <span className="text-[10px] text-emerald-400/80 font-mono">
                      {isEn ? '✓ Changes applied in real time to 3D model' : '✓ Alterações aplicadas em tempo real ao modelo 3D'}
                    </span>
                  </div>
                </div>
              )}

              {/* TAB CONTENT 6: OUTFIT STUDIO */}
              {activeTab === 'outfit' && (
                <div className="space-y-3 pt-1 max-h-[280px] overflow-y-auto pr-1">
                  <AvatarCustomizationPanel
                    compact
                    profile={profile}
                    onUpdateProfile={onUpdateProfile}
                  />
                </div>
              )}
            </motion.div>
          )}
        </div>

        {/* Evolution 3D Timelapse Modal */}
        {isTimelapseOpen && (
          <Evolution3DTimelapseModal
            isOpen={isTimelapseOpen}
            onClose={() => setIsTimelapseOpen(false)}
            profile={profile || null}
          />
        )}

      </div>
    </AnimatePresence>
  );
}

export default InteractiveAvatarStudioModal;
