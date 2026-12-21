import React, { Component, createRef, Suspense, useMemo, useRef, useEffect, useState } from 'react';
import { useSpring } from 'react-spring'; import { getEvolutionScales, normalizeEvolution } from '../lib/avatarEvolution';
import { Canvas, useFrame, useThree, extend } from '@react-three/fiber';
import { ContactShadows, PerspectiveCamera, OrbitControls, useGLTF, Html } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader, DRACOLoader } from 'three-stdlib';
import {
  createSculptedHeadGeometry,
  createSculptedNeckGeometry,
  createSculptedTorsoCoreGeometry,
  createSculptedTrapeziusGeometry,
  createSculptedClaviclesGeometry,
  createSculptedPectoralGeometry,
  createSculptedAbdominalWallGeometry,
  createSculptedSerratusObliquesGeometry,
  createSculptedDeltoidGeometry,
  createSculptedBicepGeometry,
  createSculptedTricepGeometry,
  createSculptedForearmGeometry,
  createSculptedHandGeometry,
  createSculptedQuadricepsGeometry,
  createSculptedHamstringsGeometry,
  createSculptedPatellaGeometry,
  createSculptedCalfGeometry,
  createSculptedFootGeometry,
  createSculptedShortsGeometry,
  createSculptedGluteGeometry,
  getOptimalAvatarLOD,
  isMobileOrLowPowerDevice,
} from './AnatomicalSculptor';
import {
  Play,
  Pause,
  User,
  Sparkles,
  Zap,
  Activity,
  Eye,
  ShieldAlert,
  ChevronRight,
  Layers,
  Star,
  AlertTriangle,
  Droplets,
  Target,
  Heart,
  Flame,
  Dumbbell,
  MapPin,
} from 'lucide-react';
import { UserProfile } from '../types';
import {
  DetailedExercise,
  EXERCISE_DATABASE,
  MuscleGroupCategory,
  getExerciseById
} from '../data/exerciseDatabase';
import {
  avatarGlobalStore,
  AvatarGenderType,
  AvatarCameraViewType,
  MuscleHighlightMode,
} from '../lib/avatarGlobalState';
import { playSfx, vibrate } from '../lib/sensory';
import { MixamoAvatar } from './MixamoAvatar';

// Helper function to validate muscle raycast intersections
function validateMuscleRaycast(raycaster: THREE.Raycaster, objects: THREE.Object3D[], muscleList: string[]): THREE.Intersection[] {
  const intersects = raycaster.intersectObjects(objects, true);
  return intersects.filter((hit) => {
    // Assuming muscleTag is attached to userData of the object
    const muscleTag = (hit.object as any).userData?.muscleTag;
    return muscleTag && muscleList.includes(muscleTag);
  });
}

// Validate if a hit belongs to primary muscles
function validatePrimaryMuscleIntersection(raycaster: THREE.Raycaster, objects: THREE.Object3D[], primaryMuscles: string[]): boolean {
  return validateMuscleRaycast(raycaster, objects, primaryMuscles).length > 0;
}

// ============================================================================
// TYPES & INTERFACES
// ============================================================================

export type AvatarGender = 'male' | 'female' | 'masculino' | 'feminino';
export type { MuscleHighlightMode };

export interface MuscleHighlightSequenceStep {
  /** Target muscle identifier or name */
  muscle: string;
  /** Duration to highlight this muscle in milliseconds */
  durationMs: number;
  /** Intensity multiplier (0.0 to 1.0) */
  intensity?: number;
}

export interface AvatarAnatomicoRef {
  /** Start exercise biomechanical animation */
  play: () => void;
  /** Pause exercise biomechanical animation */
  pause: () => void;
  /** Toggle between play and pause */
  togglePlay: () => void;
  /** Set playback speed (e.g. 0.5, 1.0, 1.5) */
  setPlaybackSpeed: (speed: number) => void;
  /** Change active camera angle */
  setCameraView: (view: 'front' | 'side' | 'detail' | 'back' | 'top') => void;
  /** Set anatomical gender variant ('masculino' | 'feminino' | 'male' | 'female') */
  setGender: (gender: AvatarGender) => void;
  /** Toggle between male and female models */
  toggleGender: () => void;
  /** Set interactive hover highlight on a specific muscle */
  setMuscleHover: (muscle: string | null) => void;
  /** Set pulsing highlight state on a specific muscle */
  setMusclePulse: (muscle: string | null, isPulsing?: boolean) => void;
  /** Dynamically highlight one or multiple muscle groups */
  highlightMuscles: (muscles: string[]) => void;
  /** Clear dynamic muscle overrides */
  clearHighlights: () => void;
  /** Execute a timed sequence of muscle activations */
  triggerMuscleSequence: (steps: MuscleHighlightSequenceStep[]) => void;
  /** Trigger a single animation cycle demonstration */
  triggerAnimationCycle: (exerciseId?: string) => void;
  /** Play and set active animation by name or exercise ID */
  playAnimation: (name: string) => void;
  /** Set active animation cycle */
  setAnimation: (animationName: string) => void;
  /** Change the active exercise demonstration */
  setExercise: (exercise: DetailedExercise | string) => void;
  /** Set muscle highlight mode: 'all' | 'primary-only' | 'secondary-only' | 'none' */
  setHighlightMode: (mode: MuscleHighlightMode) => void;
  /** Highlight only primary muscles in red/orange */
  highlightPrimaryOnly: () => void;
  /** Highlight only secondary synergist muscles in amber/orange */
  highlightSecondaryOnly: () => void;
  /** Highlight all active muscles (both primary and secondary) */
  highlightAll: () => void;
  /** Dynamically set primary and secondary highlight colors (e.g. from exercise catalog) */
  setHighlightColors: (primary?: string, secondary?: string) => void;
  /** Dynamically set primary highlight color (crimson / red neon) */
  setHighlightColorPrimary: (color: string) => void;
  /** Dynamically set secondary highlight color (electric orange / amber) */
  setHighlightColorSecondary: (color: string) => void;
  /** Dynamically calculate contrast ratio between muscle highlight colors and avatar skin texture */
  getContrastRatio: (
    type?: 'primary' | 'secondary',
    options?: LightingContrastOptions
  ) => ContrastRatioResult;
  /** Helper that checks if current highlight colors ensure readability against the avatar skin texture in all lighting conditions */
  ensureReadableContrast: (
    type?: 'primary' | 'secondary',
    options?: LightingContrastOptions
  ) => boolean;
  /** Load and overlay muscle data directly from exercise catalog by ID, exercise object, or custom muscle data */
  loadExerciseMuscleData: (exerciseOrId: string | DetailedExercise | ExerciseMuscleData) => void;
  /** Set biomechanical target muscles and synergists dynamically with optional custom highlight colors */
  setBiomechanicalMuscles: (
    primary: string[],
    secondary?: string[],
    colors?: { primary?: string; secondary?: string }
  ) => void;
  /** Get current biomechanical overlay status with resolved muscle regions and active colors */
  getBiomechanicalOverlayStatus: () => {
    exerciseName: string;
    exerciseId: string;
    primaryMuscles: string[];
    secondaryMuscles: string[];
    highlightColorPrimary: string;
    highlightColorSecondary: string;
    activeShaderMuscles: {
      primary: string[];
      secondary: string[];
    };
  };
  /** Get current visualizer state snapshot */
  getCurrentState: () => {
    gender: 'male' | 'female';
    isPlaying: boolean;
    playbackSpeed: number;
    cameraView: 'front' | 'side' | 'detail' | 'back' | 'top';
    exerciseId: string;
    primaryMuscles: string[];
    secondaryMuscles: string[];
    highlightedMuscles: string[];
    highlightMode: MuscleHighlightMode;
    highlightColorPrimary?: string;
    highlightColorSecondary?: string;
    hoveredMuscle: string | null;
    pulsingMuscle: string | null;
    contrastRatioPrimary?: number;
    contrastRatioSecondary?: number;
    contrastPrimaryReadable?: boolean;
    contrastSecondaryReadable?: boolean;
  };
  /** Validate consistency between highlighted muscles and selected exercise animation effort */
  validateMuscleConsistency: () => {
    isConsistent: boolean;
    discrepancies: string[];
    expectedPrimary: string[];
    actualPrimary: string[];
    expectedSecondary: string[];
    actualSecondary: string[];
  };
}

export interface ExerciseMuscleData {
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  category?: MuscleGroupCategory;
  categoryLabel?: string;
  highlightColorPrimary?: string;
  highlightColorSecondary?: string;
  exerciseName?: string;
  exerciseId?: string;
}

export interface AvatarAnatomicoProps {
  /** User profile to automatically detect gender ('male' | 'female') and preferences */
  profile?: UserProfile | null;
  /** Explicit gender override ('male' | 'female' | 'masculino' | 'feminino'). If omitted, automatically derived from profile / global state */
  gender?: AvatarGender;
  /** Optional custom 3D model URL to load via useGLTF */
  modelUrl?: string;
  /** Optional explicit male 3D model URL */
  maleModelUrl?: string;
  /** Optional explicit female 3D model URL */
  femaleModelUrl?: string;
  /** Optional explicit animation asset identifier */
  animationAsset?: string;
  /** Full exercise object or exercise ID */
  exercise?: DetailedExercise | string;
  /** Exercise ID fallback if exercise prop is not passed */
  exerciseId?: string;
  /** Explicit muscle data from exercise catalog to dynamically overlay biomechanical highlights */
  muscleData?: ExerciseMuscleData;
  /** Custom mapping dictionary mapping exercise IDs or names to their primary and secondary muscles */
  muscleMap?: Record<string, { primaryMuscles: string[]; secondaryMuscles?: string[] }>;
  /** Catalog exercise reference (by object or ID string) */
  catalogExercise?: DetailedExercise | string;
  /** Active camera viewpoint */
  cameraView?: 'front' | 'side' | 'detail' | 'back' | 'top';
  /** Allow tactile/mouse 360° orbit rotation */
  enableOrbitControls?: boolean;
  /** Whether the biomechanical animation is active */
  isPlaying?: boolean;
  /** Playback speed multiplier (e.g. 0.5, 1, 1.5) */
  playbackSpeed?: number;
  /** User exercise pace / cadence multiplier (e.g. 0.5, 1.0, 1.5, 2.0). Directly scales pulse animation speed and intensity */
  exercisePace?: number;
  /** Horizontal mirror flip for alternate perspective */
  isMirrorMode?: boolean;
  /** Highlight mode: 'all' (default), 'primary-only' (isolate primary muscles in red/orange), 'secondary-only' (isolate synergists in amber/orange), or 'none' */
  highlightMode?: MuscleHighlightMode;
  /** Custom dynamic highlight color for primary muscles (e.g. '#ff0033') */
  highlightColorPrimary?: string;
  /** Custom dynamic uniform highlight color for primary muscles (e.g. '#ff0033') */
  uHighlightColorPrimary?: string;
  /** Custom dynamic highlight color for secondary muscles (e.g. '#ff6a00') */
  highlightColorSecondary?: string;
  /** Custom dynamic uniform highlight color for secondary muscles (e.g. '#ff6a00') */
  uHighlightColorSecondary?: string;
  /** Highlight specific muscle tag or name */
  highlightMuscleOverride?: string | null;
  /** Alias for highlightMuscleOverride */
  highlightOverride?: string | null;
  /** Primary muscles to highlight (defaults to exercise.primaryMuscles) */
  primaryMuscles?: string[];
  /** Secondary muscles to highlight (defaults to exercise.secondaryMuscles) */
  secondaryMuscles?: string[];
  /** Interactive callback when hovering over an anatomical muscle group */
  onMuscleHover?: (muscle: string | null) => void;
  /** Interactive callback when clicking an anatomical muscle group */
  onMuscleClick?: (muscle: string) => void;
  /** Callback fired on each animation frame with cycle phase and breathing rhythm */
  onCycleUpdate?: (cycle: number, phase: 'concentric' | 'eccentric', breath: 'inhale' | 'exhale') => void;
  /** Optional container class name */
  className?: string;
  /** Show top muscle focus carousel and bottom-left video pill button (matches reference image) */
  showReferenceControls?: boolean;
  /** Show subtle overlay controls badge (toggle gender, camera angles, muscle modes) */
  showOverlayBadges?: boolean;
  /** Optional real-time heart rate from wearable devices or health platform APIs (Apple Health, Google Fit) */
  realtimeHeartRate?: number;
  /** Source of heart rate data ('bluetooth' | 'apple-health' | 'google-fit' | 'simulated' | 'profile') */
  heartRateSource?: string;
  /** Allow interactive manual toggle of gender variant */
  onGenderChange?: (newGender: 'male' | 'female') => void;
  /** Callback when user toggles play/pause from video pill */
  onTogglePlay?: (playing: boolean) => void;
  /** Positive feedback state to trigger warm motivational smile blend shapes */
  positiveFeedback?: boolean;
  /** Motivational smile blend shape intensity (0.0 to 1.0) */
  motivationalSmile?: number;
  /** Performance rendering optimization: 'auto' (detects mobile/low-end), 'high' (ultra 68k tris), or 'eco_mobile' (optimized 17k tris) */
  performanceMode?: 'auto' | 'high' | 'eco_mobile';
  /** Callback when user changes performance rendering mode */
  onPerformanceModeChange?: (mode: 'high' | 'eco_mobile') => void;
  /** Whether to show a toggle badge for Eco Mobile / High Fidelity mode */
  showPerformanceBadge?: boolean;
  /** Muscle definition intensity slider (0.0 to 2.0, default 1.0) applied to WebGL bump scale and fiber heightfield */
  muscleDefinition?: number;
  /** Skin texture micro-roughness slider (0.0 to 1.0, default 0.5) applied to WebGL specular sheen and surface grain */
  skinTexture?: number;
  /** Uniform alias for skinTexture */
  uSkinTexture?: number;
  /** Uniform alias for muscleDefinition */
  uMuscleDefinition?: number;
  /** Muscle failure / fatigue level slider (0.0 to 1.0, default 0.0) triggering kinematic joint tremors, sticking point grinding, and hyperemic vein surge */
  fatigueLevel?: number;
  /** Alias for fatigueLevel */
  uFatigueLevel?: number;
  /** Callback for real-time FPS monitoring and automatic LOD mesh adaptation */
  onFpsUpdate?: (fps: number, recommendedMode: 'high' | 'eco_mobile', isAutoDowngraded: boolean) => void;
  /** Whether stretching animation is active */
  isStretching?: boolean;
  /** List of anatomical markers to display */
  markers?: any[]; // Using any[] to avoid circular dependency if needed, or import from types
  /** Callback when a new marker is added via click */
  onAddMarker?: (position: { x: number; y: number; z: number }, muscleTag?: string) => void;
  /** X-Ray visualization mode (transparency + blue tint) */
  xRayMode?: boolean;
}

interface AvatarAnatomicoState {
  gender: 'male' | 'female';
  cameraView: 'front' | 'side' | 'detail' | 'back' | 'top';
  isPlaying: boolean;
  playbackSpeed: number;
  exercise: DetailedExercise;
  highlightedMuscles: string[];
  highlightMode: MuscleHighlightMode;
  highlightColorPrimary?: string;
  highlightColorSecondary?: string;
  hoveredMuscle: string | null;
  pulsingMuscle: string | null;
  activeTargetIndex: number;
  webglAvailable: boolean;
  performanceMode: 'auto' | 'high' | 'eco_mobile';
  isZoomedLOD: boolean;
  cameraDistance: number;
  currentFps: number;
  mixamoFailed: boolean;
  mixamoLoading: boolean;
  mixamoProgress: number;
}

// ============================================================================
// HELPER: GENDER NORMALIZER
// ============================================================================
function normalizeGender(g?: string): 'male' | 'female' {
  if (!g) return 'male';
  const lower = g.toLowerCase().trim();
  if (lower.includes('fem') || lower.includes('mulher') || lower === 'f' || lower === 'female') {
    return 'female';
  }
  return 'male';
}

// ============================================================================
// 3D CAMERA RIG
// ============================================================================
function CameraRig({
  cameraView,
  category,
  enableOrbitControls,
  orbitControlsRef,
}: {
  cameraView: 'front' | 'side' | 'detail' | 'back' | 'top';
  category: string;
  enableOrbitControls?: boolean;
  orbitControlsRef?: React.RefObject<any>;
}) {
  const { camera } = useThree();
  const isTransitioning = useRef(false);
  const lastViewRef = useRef<string | null>(null);
  const targetPosVec = useRef(new THREE.Vector3(0.68, 0.88, 3.95));
  const targetLookVec = useRef(new THREE.Vector3(0, 0.52, 0.08));
  const targetFovRef = useRef(40);

  const target = useMemo(() => {
    if (cameraView === 'top') {
      return {
        pos: [0.05, 3.55, 1.25] as [number, number, number],
        lookAt: [0, 0.48, 0.08] as [number, number, number],
        fov: 40,
      };
    }
    if (cameraView === 'back') {
      return {
        pos: [0.58, 0.88, -3.95] as [number, number, number],
        lookAt: [0, 0.52, 0.06] as [number, number, number],
        fov: 40,
      };
    }
    if (cameraView === 'side') {
      return {
        pos: [3.95, 0.78, 0.22] as [number, number, number],
        lookAt: [0, 0.52, 0.10] as [number, number, number],
        fov: 40,
      };
    }
    if (cameraView === 'detail') {
      if (category === 'shoulders') {
        return {
          pos: [0.42, 0.86, 2.05] as [number, number, number],
          lookAt: [0, 0.62, 0.04] as [number, number, number],
          fov: 36,
        };
      }
      if (category === 'chest') {
        return {
          pos: [0.36, 0.80, 2.02] as [number, number, number],
          lookAt: [0, 0.58, 0.04] as [number, number, number],
          fov: 36,
        };
      }
      if (category === 'biceps' || category === 'triceps') {
        return {
          pos: [0.80, 0.76, 1.95] as [number, number, number],
          lookAt: [0.18, 0.56, 0.04] as [number, number, number],
          fov: 36,
        };
      }
      if (category === 'legs' || category === 'glutes') {
        return {
          pos: [0.42, 0.30, 2.25] as [number, number, number],
          lookAt: [0, 0.10, 0.12] as [number, number, number],
          fov: 36,
        };
      }
      if (category === 'back') {
        return {
          pos: [0.42, 0.82, -2.15] as [number, number, number],
          lookAt: [0, 0.58, 0.02] as [number, number, number],
          fov: 36,
        };
      }
      return {
        pos: [0.42, 0.84, 2.15] as [number, number, number],
        lookAt: [0, 0.56, 0.05] as [number, number, number],
        fov: 36,
      };
    }
    // 3/4 front view calibrated with generous margin so head, raised dumbbells, and feet fit in mobile cards & desktop studio
    return {
      pos: [0.68, 0.88, 3.95] as [number, number, number],
      lookAt: [0, 0.52, 0.08] as [number, number, number],
      fov: 40,
    };
  }, [cameraView, category]);

  useEffect(() => {
    targetPosVec.current.set(...target.pos);
    targetLookVec.current.set(...target.lookAt);
    targetFovRef.current = target.fov;

    if (lastViewRef.current === null) {
      lastViewRef.current = `${cameraView}:${category}`;
      camera.position.set(...target.pos);
      if (orbitControlsRef?.current) {
        orbitControlsRef.current.target.set(...target.lookAt);
        orbitControlsRef.current.update();
      } else {
        camera.lookAt(targetLookVec.current);
      }
      isTransitioning.current = false;
      return;
    }

    const nextKey = `${cameraView}:${category}`;
    if (lastViewRef.current !== nextKey) {
      lastViewRef.current = nextKey;
      isTransitioning.current = true;
    }
  }, [target, cameraView, category, camera, orbitControlsRef]);

  useEffect(() => {
    const controls = orbitControlsRef?.current;
    if (!controls || typeof controls.addEventListener !== 'function') return;
    const handleStart = () => {
      // Immediately yield control to user drag/orbit so camera never fights manual input
      isTransitioning.current = false;
    };
    controls.addEventListener('start', handleStart);
    return () => {
      controls.removeEventListener('start', handleStart);
    };
  }, [orbitControlsRef, enableOrbitControls]);

  useFrame((_, delta) => {
    if (!isTransitioning.current) return;
    const dt = Math.min(delta, 0.05);
    const alpha = 1 - Math.exp(-7 * dt);

    camera.position.lerp(targetPosVec.current, alpha);
    const controls = orbitControlsRef?.current;
    if (controls && controls.target) {
      controls.target.lerp(targetLookVec.current, alpha);
      controls.update();
    } else {
      camera.lookAt(targetLookVec.current);
    }

    if ('fov' in camera && typeof (camera as any).fov === 'number') {
      (camera as any).fov = THREE.MathUtils.lerp((camera as any).fov, targetFovRef.current, alpha);
      camera.updateProjectionMatrix();
    }

    if (camera.position.distanceTo(targetPosVec.current) < 0.015) {
      isTransitioning.current = false;
    }
  });

  return null;
}

// ============================================================================
// DYNAMIC CAMERA DISTANCE MONITOR FOR AUTOMATIC LOD SWAPPING
// ============================================================================
function DynamicLODCameraMonitor({
  onLODUpdate,
  cameraView,
}: {
  onLODUpdate: (isZoomed: boolean, distance: number) => void;
  cameraView?: string;
}) {
  const { camera } = useThree();
  const lastState = useRef<{ isZoomed: boolean | null; dist: number }>({ isZoomed: null, dist: 3.4 });

  useFrame(() => {
    const target = new THREE.Vector3(0, 0.85, 0);
    const dist = camera.position.distanceTo(target);
    // When camera distance is close (< 2.25) or explicitly in 'detail' view, activate high-fidelity zoomed LOD
    const isZoomed = dist < 2.25 || cameraView === 'detail';

    if (lastState.current.isZoomed !== isZoomed || Math.abs(lastState.current.dist - dist) > 0.2) {
      lastState.current = { isZoomed, dist };
      onLODUpdate(isZoomed, dist);
    }
  });

  return null;
}

// ============================================================================
// REAL-TIME FPS MONITOR & AUTOMATIC MESH COMPLEXITY (LOD) ADJUSTER
// Measures frame delta times and dynamically scales LOD mesh density when FPS drops below 30
// ============================================================================
function RealtimeFPSMonitor({
  performanceMode,
  onFpsUpdate,
  onAutoAdaptLOD,
}: {
  performanceMode?: 'auto' | 'high' | 'eco_mobile';
  onFpsUpdate?: (fps: number, recommendedMode: 'high' | 'eco_mobile', isAutoDowngraded: boolean) => void;
  onAutoAdaptLOD?: (newMode: 'eco_mobile' | 'high') => void;
}) {
  const frameTimes = useRef<number[]>([]);
  const lastReportTime = useRef<number>(performance.now());
  const lowFpsCount = useRef<number>(0);
  const highFpsCount = useRef<number>(0);
  const isAutoDowngraded = useRef<boolean>(false);

  useFrame((state, delta) => {
    const now = performance.now();
    const instantFps = delta > 0 ? 1 / delta : 60;
    frameTimes.current.push(instantFps);
    if (frameTimes.current.length > 60) {
      frameTimes.current.shift();
    }

    if (now - lastReportTime.current >= 400) {
      const sum = frameTimes.current.reduce((acc, val) => acc + val, 0);
      const avgFps = Math.round(frameTimes.current.length > 0 ? sum / frameTimes.current.length : 60);
      lastReportTime.current = now;

      const isAuto = performanceMode === 'auto' || !performanceMode;
      let recommendedMode: 'high' | 'eco_mobile' = 'high';

      if (avgFps < 32) {
        lowFpsCount.current += 1;
        highFpsCount.current = 0;
        recommendedMode = 'eco_mobile';

        // Downgrade automatically if low FPS (< 32 FPS) persists for >= 3 evaluations (~1.2s) in Auto mode
        if (lowFpsCount.current >= 3 && isAuto && !isAutoDowngraded.current) {
          isAutoDowngraded.current = true;
          if (onAutoAdaptLOD) {
            onAutoAdaptLOD('eco_mobile');
          }
        }
      } else if (avgFps >= 52) {
        highFpsCount.current += 1;
        lowFpsCount.current = 0;
        recommendedMode = 'high';

        if (highFpsCount.current >= 6 && isAuto && isAutoDowngraded.current) {
          isAutoDowngraded.current = false;
          if (onAutoAdaptLOD) {
            onAutoAdaptLOD('high');
          }
        }
      } else {
        lowFpsCount.current = 0;
        highFpsCount.current = 0;
      }

      if (onFpsUpdate) {
        onFpsUpdate(avgFps, recommendedMode, isAutoDowngraded.current);
      }
    }
  });

  return null;
}

// ============================================================================
// 3D FRUSTUM CULLING CONTROLLER (OCLUSÃO FRUSTUM)
// Dynamically evaluates camera frustum bounds against muscle mesh bounding spheres.
// Automatically sets mesh.visible = false for objects outside camera frustum,
// drastically reducing mobile GPU vertex shader workload and draw calls.
// ============================================================================

const _frustum = new THREE.Frustum();
const _projScreenMatrix = new THREE.Matrix4();
const _boundingSphere = new THREE.Sphere();

export interface FrustumCullingStats {
  totalMeshes: number;
  visibleMeshes: number;
  culledMeshes: number;
  culledPercentage: number;
}

export function AnatomicalFrustumCullingController({
  sceneRef,
  enabled = true,
  onStatsUpdate,
  throttleFrames = 2,
}: {
  sceneRef: React.RefObject<THREE.Group | null>;
  enabled?: boolean;
  onStatsUpdate?: (stats: FrustumCullingStats) => void;
  throttleFrames?: number;
}) {
  const frameCount = useRef(0);
  const lastStats = useRef<FrustumCullingStats>({ totalMeshes: 0, visibleMeshes: 0, culledMeshes: 0, culledPercentage: 0 });

  useFrame(({ camera }) => {
    if (!enabled || !sceneRef.current) return;
    frameCount.current++;
    if (frameCount.current % throttleFrames !== 0) return;

    // Calculate camera projection-screen matrix and view frustum
    _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMatrix);

    let total = 0;
    let visible = 0;
    let culled = 0;

    sceneRef.current.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (!mesh.geometry) return;

        total++;

        // Ensure geometry bounding sphere is cached
        if (!mesh.geometry.boundingSphere) {
          mesh.geometry.computeBoundingSphere();
        }

        const sphere = mesh.geometry.boundingSphere;
        if (sphere) {
          _boundingSphere.copy(sphere);
          _boundingSphere.applyMatrix4(mesh.matrixWorld);

          // Evaluate frustum-sphere intersection
          const isVisibleInFrustum = _frustum.intersectsSphere(_boundingSphere);

          if (isVisibleInFrustum) {
            mesh.visible = true;
            visible++;
          } else {
            mesh.visible = false;
            culled++;
          }
        } else {
          mesh.visible = true;
          visible++;
        }
      }
    });

    const percentage = total > 0 ? Math.round((culled / total) * 100) : 0;
    if (
      lastStats.current.totalMeshes !== total ||
      lastStats.current.culledMeshes !== culled
    ) {
      lastStats.current = { totalMeshes: total, visibleMeshes: visible, culledMeshes: culled, culledPercentage: percentage };
      if (onStatsUpdate) {
        onStatsUpdate(lastStats.current);
      }
    }
  });

  return null;
}

// ============================================================================
// MESH INSTANCING SYSTEM (SISTEMA DE INSTANCIAMENTO DE MALHAS)
// Combines symmetrical bilateral anatomical muscle components (or gym equipment)
// into single GPU InstancedMeshes with instance matrices, reducing draw calls by ~50%.
// ============================================================================

export interface InstancedBilateralMusclePairProps {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  leftPosition: [number, number, number];
  rightPosition: [number, number, number];
  leftRotation?: [number, number, number];
  rightRotation?: [number, number, number];
  leftScale?: [number, number, number];
  rightScale?: [number, number, number];
  leftColor?: THREE.Color | string;
  rightColor?: THREE.Color | string;
  muscleTag?: string;
  onClick?: (e: any) => void;
  onPointerOver?: (e: any) => void;
  onPointerOut?: (e: any) => void;
}

export function InstancedBilateralMusclePair({
  geometry,
  material,
  leftPosition,
  rightPosition,
  leftRotation = [0, 0, 0],
  rightRotation = [0, 0, 0],
  leftScale = [1, 1, 1],
  rightScale = [1, 1, 1],
  leftColor,
  rightColor,
  muscleTag,
  onClick,
  onPointerOver,
  onPointerOut,
}: InstancedBilateralMusclePairProps) {
  const instancedMeshRef = useRef<THREE.InstancedMesh>(null);
  const matrixDummy = useMemo(() => new THREE.Matrix4(), []);
  const posVec = useMemo(() => new THREE.Vector3(), []);
  const rotEuler = useMemo(() => new THREE.Euler(), []);
  const rotQuat = useMemo(() => new THREE.Quaternion(), []);
  const scaleVec = useMemo(() => new THREE.Vector3(), []);
  const colorDummy = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    if (!instancedMeshRef.current) return;

    // Instance 0: Left Component
    posVec.set(...leftPosition);
    rotEuler.set(...leftRotation);
    rotQuat.setFromEuler(rotEuler);
    scaleVec.set(...leftScale);
    matrixDummy.compose(posVec, rotQuat, scaleVec);
    instancedMeshRef.current.setMatrixAt(0, matrixDummy);

    if (leftColor) {
      colorDummy.set(leftColor as any);
      instancedMeshRef.current.setColorAt(0, colorDummy);
    }

    // Instance 1: Right Component
    posVec.set(...rightPosition);
    rotEuler.set(...rightRotation);
    rotQuat.setFromEuler(rotEuler);
    scaleVec.set(...rightScale);
    matrixDummy.compose(posVec, rotQuat, scaleVec);
    instancedMeshRef.current.setMatrixAt(1, matrixDummy);

    if (rightColor) {
      colorDummy.set(rightColor as any);
      instancedMeshRef.current.setColorAt(1, colorDummy);
    }

    instancedMeshRef.current.instanceMatrix.needsUpdate = true;
    if (instancedMeshRef.current.instanceColor) {
      instancedMeshRef.current.instanceColor.needsUpdate = true;
    }
  }, [
    leftPosition, rightPosition,
    leftRotation, rightRotation,
    leftScale, rightScale,
    leftColor, rightColor,
    matrixDummy, posVec, rotEuler, rotQuat, scaleVec, colorDummy,
  ]);

  return (
    <instancedMesh
      ref={instancedMeshRef}
      args={[geometry, material, 2]}
      castShadow
      receiveShadow
      userData={{ muscleTag, isInstancedBilateral: true }}
      onClick={onClick}
      onPointerOver={onPointerOver}
      onPointerOut={onPointerOut}
    />
  );
}

// ============================================================================
// GYM ENVIRONMENT & EQUIPMENT PROPS
// ============================================================================

function StudioGymPlatform() {
  const matMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#1f2b3d',
    roughness: 0.84,
    metalness: 0.08,
  }), []);

  const borderMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#10b981',
    emissive: '#059669',
    emissiveIntensity: 0.16,
    roughness: 0.55,
    metalness: 0.2,
  }), []);

  useEffect(() => {
    return () => {
      matMat.dispose();
      borderMat.dispose();
    };
  }, [matMat, borderMat]);

  return (
    <group position={[0, -0.32, 0]}>
      {/* Grounded rectangular training mat with subtle NutriAI emerald edge */}
      <mesh material={matMat} position={[0, -0.012, 0]} receiveShadow>
        <boxGeometry args={[1.68, 0.024, 1.88]} />
      </mesh>
      <mesh material={borderMat} position={[0, -0.002, 0.94]}>
        <boxGeometry args={[1.68, 0.005, 0.014]} />
      </mesh>
      <mesh material={borderMat} position={[0, -0.002, -0.94]}>
        <boxGeometry args={[1.68, 0.005, 0.014]} />
      </mesh>
      <mesh material={borderMat} position={[-0.84, -0.002, 0]}>
        <boxGeometry args={[0.014, 0.005, 1.88]} />
      </mesh>
      <mesh material={borderMat} position={[0.84, -0.002, 0]}>
        <boxGeometry args={[0.014, 0.005, 1.88]} />
      </mesh>
    </group>
  );
}

function GymBench({ position = 'seated' }: { position: string }) {
  const metalMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.34,
    metalness: 0.80,
  }), []);

  const leatherMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: '#1e293b',
    roughness: 0.62,
    metalness: 0.08,
    clearcoat: 0.18,
    clearcoatRoughness: 0.42,
  }), []);

  const trimMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.72,
    metalness: 0.15,
  }), []);

  useEffect(() => {
    return () => {
      metalMat.dispose();
      leatherMat.dispose();
      trimMat.dispose();
    };
  }, [metalMat, leatherMat, trimMat]);

  if (position === 'seated') {
    return (
      <group position={[0, -0.32, -0.06]}>
        {/* Contoured Ergonomic Seat Pad (top sits at world y = +0.10 so sneakers rest flush at -0.32) */}
        <mesh material={leatherMat} position={[0, 0.38, 0.10]} castShadow receiveShadow>
          <boxGeometry args={[0.38, 0.075, 0.42]} />
        </mesh>
        <mesh material={trimMat} position={[0, 0.34, 0.10]} castShadow>
          <boxGeometry args={[0.36, 0.02, 0.40]} />
        </mesh>
        {/* Supportive Anatomical Backrest cleanly behind avatar's back (zero torso clipping) */}
        <mesh material={leatherMat} position={[0, 0.77, -0.145]} rotation={[-0.04, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.33, 0.74, 0.07]} />
        </mesh>
        <mesh material={metalMat} position={[0, 0.60, -0.195]} rotation={[-0.04, 0, 0]} castShadow>
          <boxGeometry args={[0.06, 0.56, 0.04]} />
        </mesh>
        {/* Central Heavy Steel Stanchion */}
        <mesh material={metalMat} position={[0, 0.18, 0.02]} castShadow>
          <cylinderGeometry args={[0.042, 0.042, 0.36, 20]} />
        </mesh>
        {/* Front T-Bar Stabilizer Foot (flush with studio mat) */}
        <mesh material={metalMat} position={[0, 0.030, 0.28]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.030, 0.030, 0.56, 20]} />
        </mesh>
        {/* Rear T-Bar Stabilizer Foot (flush with studio mat) */}
        <mesh material={metalMat} position={[0, 0.030, -0.28]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.030, 0.030, 0.56, 20]} />
        </mesh>
      </group>
    );
  }

  if (position === 'lying') {
    return (
      <group position={[0, -0.05, -0.3]}>
        <mesh material={leatherMat} position={[0, 0.45, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.34, 0.08, 1.25]} />
        </mesh>
        <mesh material={metalMat} position={[0, 0.22, -0.5]} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 0.44, 16]} />
        </mesh>
        <mesh material={metalMat} position={[0, 0.22, 0.5]} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 0.44, 16]} />
        </mesh>
      </group>
    );
  }

  return null;
}

function DumbbellGrip({ position, rotation }: { position: [number, number, number]; rotation?: [number, number, number] }) {
  const chromeMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.20,
    metalness: 0.88,
  }), []);

  const plateMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#475569',
    roughness: 0.46,
    metalness: 0.55,
  }), []);

  const plateRimMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    roughness: 0.32,
    metalness: 0.75,
  }), []);

  const accentMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#10b981',
    emissive: '#059669',
    emissiveIntensity: 0.18,
    roughness: 0.42,
    metalness: 0.20,
  }), []);

  useEffect(() => {
    return () => {
      chromeMat.dispose();
      plateMat.dispose();
      plateRimMat.dispose();
      accentMat.dispose();
    };
  }, [chromeMat, plateMat, plateRimMat, accentMat]);

  return (
    <group position={position} rotation={rotation || [0, Math.PI / 2, 0]}>
      {/* Knurled Brushed-Steel Center Handle (clearly visible across the palm) */}
      <mesh material={chromeMat} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.013, 0.013, 0.25, 16]} />
      </mesh>
      {/* Locking Chrome Collars */}
      <mesh material={chromeMat} position={[-0.068, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.020, 0.020, 0.014, 14]} />
      </mesh>
      <mesh material={chromeMat} position={[0.068, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.020, 0.020, 0.014, 14]} />
      </mesh>

      {/* Left Proportional Hex Steel Plates (clear of the hand, legible on dark studio) */}
      <mesh material={plateMat} position={[-0.092, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.044, 0.044, 0.028, 8]} />
      </mesh>
      <mesh material={plateRimMat} position={[-0.107, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.036, 0.041, 0.006, 8]} />
      </mesh>
      <mesh material={accentMat} position={[-0.092, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[0.040, 0.0032, 6, 8]} />
      </mesh>

      {/* Right Proportional Hex Steel Plates */}
      <mesh material={plateMat} position={[0.092, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.044, 0.044, 0.028, 8]} />
      </mesh>
      <mesh material={plateRimMat} position={[0.107, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.041, 0.036, 0.006, 8]} />
      </mesh>
      <mesh material={accentMat} position={[0.092, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[0.040, 0.0032, 6, 8]} />
      </mesh>

      {/* Visible Chrome Bar Ends */}
      <mesh material={chromeMat} position={[-0.118, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.015, 0.015, 0.016, 12]} />
      </mesh>
      <mesh material={chromeMat} position={[0.118, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.015, 0.015, 0.016, 12]} />
      </mesh>
    </group>
  );
}

function BarbellBar({ position }: { position: [number, number, number] }) {
  const chromeMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.15,
    metalness: 0.95,
  }), []);
  const plateMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#0b0f19',
    roughness: 0.35,
    metalness: 0.8,
  }), []);

  return (
    <group position={position}>
      <mesh material={chromeMat} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.015, 0.015, 1.5, 24]} />
      </mesh>
      <mesh material={plateMat} position={[-0.65, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.18, 0.18, 0.04, 28]} />
      </mesh>
      <mesh material={plateMat} position={[0.65, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.18, 0.18, 0.04, 28]} />
      </mesh>
    </group>
  );
}

// ============================================================================
// CUSTOM SHADER MATERIAL FOR ANATOMICAL MUSCLE HIGHLIGHTING (RED / ORANGE)
// Dynamic Biomechanical Glow: Frontal planar projection, Lateral profile depth, Detail fiber striations
// ============================================================================
// ATHLETIC HUMAN SKIN TONE RESOLVER
// Resolves natural living skin tone from user profile with physiological warmth
// ============================================================================
export function resolveSkinColor(skinTone?: string): string {
  if (!skinTone) return '#d29469'; // Warm athletic bronze skin tone
  if (skinTone.startsWith('#')) return skinTone;
  const s = skinTone.toLowerCase().trim();
  if (s.includes('clara') || s.includes('claro') || s.includes('fair') || s.includes('light') || s.includes('porcelana')) return '#f2cbb4';
  if (s.includes('media') || s.includes('médio') || s.includes('dourado') || s.includes('ouro') || s.includes('gold')) return '#e2b38f';
  if (s.includes('parda') || s.includes('bronze') || s.includes('atlet') || s.includes('tan') || s.includes('moren')) return '#d29469';
  if (s.includes('escura') || s.includes('dark') || s.includes('negra') || s.includes('negro') || s.includes('preto') || s.includes('ébano')) return '#5e3321';
  return '#d29469';
}

// Resolves physiologically warm subcutaneous blood/hemoglobin scattering color
export function resolveSkinSubsurfaceColor(skinTone?: string | THREE.Color): THREE.Color {
  if (skinTone instanceof THREE.Color) {
    return new THREE.Color(
      Math.min(1.0, skinTone.r * 1.25 + 0.22),
      skinTone.g * 0.32 + 0.04,
      skinTone.b * 0.22 + 0.03
    );
  }
  const s = (skinTone || '').toLowerCase().trim();
  if (s.includes('clara') || s.includes('claro') || s.includes('fair') || s.includes('light') || s.includes('porcelana')) return new THREE.Color('#e85d47');
  if (s.includes('media') || s.includes('médio') || s.includes('dourado') || s.includes('ouro') || s.includes('gold')) return new THREE.Color('#d44a33');
  if (s.includes('parda') || s.includes('bronze') || s.includes('atlet') || s.includes('tan') || s.includes('moren')) return new THREE.Color('#b6381e');
  if (s.includes('escura') || s.includes('dark') || s.includes('negra') || s.includes('negro') || s.includes('preto') || s.includes('ébano')) return new THREE.Color('#781e10');
  return new THREE.Color('#b6381e'); // Warm arterial hemoglobin subsurface scattering
}

const muscleHighlightVertexShader = `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vWorldPosition;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uContraction;
  uniform float uIsPrimary;
  uniform float uIsHighlighted;
  uniform float uExercisePace;
  uniform float uMuscleDefinition;
  uniform float uStretching;

  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);

    // Smooth hypertrophic volume expansion strictly on actively contracting muscles
    vec3 displaced = position;
    float activeMask = step(0.5, uIsHighlighted);

    float effectivePace = max(0.1, uExercisePace);
    float pulseSpeed = (uIsPrimary > 0.5 ? 4.2 : 2.6) * effectivePace;
    float microPulse = sin(uTime * pulseSpeed) * (uIsPrimary > 0.5 ? 0.0025 : 0.0012) * min(effectivePace, 2.0);
    float defMultiplier = clamp(uMuscleDefinition, 0.25, 1.5);
    float swell = (((uIsPrimary > 0.5 ? 0.016 : 0.008) * uContraction) + microPulse) * defMultiplier * activeMask;

    // Smooth stretching sequence (5s cycle) without high-frequency UV spikes
    float stretchingCycle = sin(uTime * 1.2566) * 0.5 + 0.5;
    float stretchScale = uStretching * stretchingCycle;
    float thoraxZone = smoothstep(0.3, 0.5, vUv.y) * (1.0 - smoothstep(0.7, 0.9, vUv.y));
    float stretchExpansion = ((stretchScale * 0.020 * thoraxZone) + (stretchScale * 0.008)) * activeMask;

    displaced += normal * (swell + stretchExpansion);

    vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
    vWorldPosition = worldPos.xyz;

    vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
    vViewPosition = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const muscleHighlightFragmentShader = `
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  varying vec3 vWorldPosition;
  varying vec2 vUv;

  uniform float uTime;
  uniform float uExercisePace;           // Dynamic exercise pace / tempo multiplier
  uniform vec3 uHighlightColorPrimary;   // Dynamic primary highlight color
  uniform vec3 uHighlightColorSecondary; // Dynamic secondary highlight color
  uniform vec3 uColorCore;               // Crimson red (#ff0033) for primary, ruby (#e11d48) for secondary
  uniform vec3 uColorGlow;               // Vibrant cyber orange (#ff6a00) for rim / glow
  uniform vec3 uColorWarm;               // Fiery orange-red (#ff2200)
  uniform float uIsPrimary;              // 1.0 = primary, 0.0 = secondary
  uniform float uCameraView;             // 0 = front, 1 = side, 2 = detail, 3 = back
  uniform float uIntensity;              // Base glow multiplier
  uniform float uContraction;            // 0.0 to 1.0
  uniform float uSweatIntensity;         // Sweat intensity: 0.0 (dry) to 1.0 (very sweaty)
  uniform float uMuscleDefinition;       // Muscle definition intensity multiplier
  uniform float uSkinTexture;            // Skin texture micro-roughness multiplier (0.0 to 1.0)
  uniform float uFatigueLevel;           // Fatigue level (0.0 to 1.0)
  uniform float uLODFactor;              // LOD factor for detail scaling
  uniform float uXRayMode;               // X-Ray mode: 0.0 (off) to 1.0 (on)
  uniform float uIsHighlighted;          // 1.0 = active highlight/pulse, 0.0 = smooth living human skin
  uniform vec3 uSkinBaseColor;           // Athletic living skin tone (linear space)
  uniform vec3 uSkinSubsurfaceColor;     // Subcutaneous warm scattering tone (linear space)

  // Band-limited procedural micro-anatomical muscle fiber heightfield (used strictly on active highlighted muscles)
  float getMuscleFiberHeight(vec3 worldPos, float time, float contraction, float isPrimary, float pace, float muscleDef) {
    float def = clamp(muscleDef, 0.25, 1.5);
    float freq = (isPrimary > 0.5 ? 34.0 : 26.0) * (0.85 + 0.35 * def);

    float fiber1 = sin(worldPos.y * freq + worldPos.x * 11.0 + worldPos.z * 9.0);
    float fiber2 = cos(worldPos.y * (freq * 1.45) - worldPos.x * 7.0 + worldPos.z * 6.0) * 0.40;
    float bundleSep = sin(worldPos.x * 16.0 * def) * cos(worldPos.z * 16.0 * def) * 0.22;
    float tension = sin(worldPos.y * 18.0 - time * (4.2 * max(0.2, pace))) * 0.18;

    float contractionRelief = 0.78 + contraction * 0.45;
    return (fiber1 * 0.55 + fiber2 * 0.30 + bundleSep * 0.20 + tension * 0.15) * contractionRelief * def;
  }

  // Subcutaneous Vascular Network (subtle hyperemic veins on primary contracting muscles)
  float getVascularity(vec3 worldPos, float contraction, float isPrimary, float muscleDef) {
    if (isPrimary < 0.5) return 0.0;
    float def = clamp(muscleDef, 0.25, 1.5);
    float vein1 = sin(worldPos.y * 22.0 + sin(worldPos.x * 24.0 + worldPos.z * 16.0) * 2.2);
    float veinWidth1 = smoothstep(0.955 - 0.03 * def, 0.992, vein1);
    float vein2 = cos(worldPos.y * 34.0 - cos(worldPos.z * 22.0) * 1.8);
    float veinWidth2 = smoothstep(0.965 - 0.025 * def, 0.992, vein2) * 0.65;
    return (veinWidth1 + veinWidth2) * (0.5 + 0.5 * contraction);
  }

  // Anti-aliased micro-dermal cellular grain (fwidth-damped to prevent 2x2 pixel striping or moire)
  float getSmoothDermalGrain(vec2 uv, float texIntensity, float lod) {
    if (texIntensity < 0.01) return 0.0;
    float uvSpread = length(fwidth(uv));
    float filterFade = 1.0 - smoothstep(0.008, 0.045, uvSpread);
    float freq = 96.0 * max(0.5, lod);
    float p1 = sin(uv.x * freq) * cos(uv.y * freq);
    float p2 = cos(uv.x * (freq * 1.6) + uv.y * (freq * 1.35)) * 0.45;
    return (p1 + p2) * 0.5 * texIntensity * 0.0028 * filterFade;
  }

  // Smooth cotangent-frame normal perturbation
  vec3 getPerturbedNormal(vec3 eyePos, vec3 surfNorm, float height, float bumpStrength) {
    vec3 dpdx = dFdx(eyePos);
    vec3 dpdy = dFdy(eyePos);
    float dhdx = dFdx(height);
    float dhdy = dFdy(height);

    vec3 r1 = cross(dpdy, surfNorm);
    vec3 r2 = cross(surfNorm, dpdx);
    float det = dot(dpdx, r1);
    if (abs(det) < 0.000001) return surfNorm;

    vec3 grad = (r1 * dhdx + r2 * dhdy) / det;
    float maxPerturb = length(grad * bumpStrength);
    if (maxPerturb > 0.35) {
      grad *= (0.35 / maxPerturb);
    }
    return normalize(surfNorm - grad * bumpStrength);
  }

  void main() {
    vec3 geomNormal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);
    vec3 eyePos = -vViewPosition;

    float activeBlend = smoothstep(0.15, 0.85, uIsHighlighted);
    float effectiveDef = clamp(uMuscleDefinition, 0.25, 1.5);
    float effectiveTex = clamp(uSkinTexture, 0.0, 1.0);

    // 1. Micro-dermal pore finish for resting living skin (smooth, zero muscle stripe aliasing)
    float dermalHeight = getSmoothDermalGrain(vUv, effectiveTex, uLODFactor);
    vec3 smoothSkinNormal = getPerturbedNormal(eyePos, geomNormal, dermalHeight, 0.35);

    // 2. Highlighted muscle fiber relief (only when muscle is targeted/activated)
    float fiberHeight = activeBlend > 0.01
      ? getMuscleFiberHeight(vWorldPosition, uTime, uContraction, uIsPrimary, uExercisePace, effectiveDef)
      : 0.0;
    float bumpScale = (uIsPrimary > 0.5 ? 0.022 : 0.015) * effectiveDef * (1.0 + uContraction * 0.35);
    vec3 activeMuscleNormal = activeBlend > 0.01
      ? getPerturbedNormal(eyePos, smoothSkinNormal, fiberHeight, bumpScale)
      : smoothSkinNormal;

    vec3 normal = normalize(mix(smoothSkinNormal, activeMuscleNormal, activeBlend));

    // Studio multi-source lighting aligned with Canvas hemisphere + directional key/fill/rim rig
    vec3 L_key = normalize(vec3(0.50, 0.80, 0.70));
    vec3 L_fill = normalize(vec3(-0.65, 0.40, 0.50));
    vec3 L_rimL = normalize(vec3(-0.70, 0.45, -0.55));
    vec3 L_rimR = normalize(vec3(0.70, 0.45, -0.55));

    float NdotL_key = dot(normal, L_key);
    float wrapKey = clamp((NdotL_key + 0.32) / 1.32, 0.0, 1.0);
    float diffKey = pow(wrapKey, 1.08);
    float diffFill = clamp(dot(normal, L_fill) * 0.5 + 0.5, 0.0, 1.0) * 0.34;
    float hemiMix = clamp(normal.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 hemiLight = mix(vec3(0.11, 0.14, 0.20), vec3(0.32, 0.36, 0.42), hemiMix);

    // Subtle biological hemoglobin subsurface warmth strictly localized at the light terminator
    float terminatorGlow = smoothstep(-0.22, 0.18, NdotL_key) * (1.0 - smoothstep(0.08, 0.52, NdotL_key));
    float sssTerminator = terminatorGlow * 0.18;
    float sssBack = pow(clamp(dot(-normal, L_key) * 0.5 + 0.5, 0.0, 1.0), 3.0) * 0.08;
    float sss = sssTerminator + sssBack;

    vec3 H_key = normalize(L_key + viewDir);
    float NdotH = max(0.0, dot(normal, H_key));

    float specBroad = pow(NdotH, 16.0) * (0.10 + 0.08 * effectiveTex);
    float specSharp = pow(NdotH, 48.0 + effectiveTex * 40.0) * (0.14 + 0.10 * effectiveTex);
    float sweatSheen = 1.0 + uSweatIntensity * 1.4;
    float specularGleam = (specBroad + specSharp) * sweatSheen;

    float NdotV = max(0.0, dot(normal, viewDir));
    float fresnel = pow(1.0 - NdotV, 3.0);

    // =========================================================================
    // SMOOTH ATHLETIC LIVING SKIN SHADING (cohesive with MeshPhysicalMaterial)
    // =========================================================================
    vec3 baseSkin = uSkinBaseColor;
    vec3 subSkin = uSkinSubsurfaceColor;
    vec3 warmShadowSkin = mix(baseSkin * 0.50, subSkin * 0.62, 0.22);

    vec3 litSkinTone = mix(warmShadowSkin, baseSkin * 1.04, clamp(diffKey * 0.72 + diffFill * 0.36, 0.0, 1.0));
    litSkinTone += baseSkin * hemiLight * 0.56;
    litSkinTone += subSkin * (sss * 0.20);

    // Subtle cool & warm studio rim separation on skin contours
    float rimLeft = pow(max(0.0, dot(normal, L_rimL)), 2.4) * fresnel;
    float rimRight = pow(max(0.0, dot(normal, L_rimR)), 2.4) * fresnel;
    litSkinTone += vec3(0.45, 0.72, 0.94) * (rimLeft * 0.14);
    litSkinTone += vec3(0.94, 0.80, 0.64) * (rimRight * 0.10);

    vec3 skinSpecularColor = mix(vec3(1.0, 0.96, 0.92), baseSkin * 1.15, 0.20);
    litSkinTone += skinSpecularColor * (specularGleam * 0.18);

    // Subtle fatigue warmth tint on exhausted muscles
    litSkinTone = mix(litSkinTone, litSkinTone * vec3(1.04, 0.96, 0.94), clamp(uFatigueLevel, 0.0, 1.0) * 0.35);

    // =========================================================================
    // REFINED ANATOMICAL MUSCLE HIGHLIGHT (Soft contour glow over living skin —
    // zero neon flat orange/pink blotches!)
    // =========================================================================
    float cavity = smoothstep(-0.75, 0.75, fiberHeight);
    float effectivePace = max(0.1, uExercisePace);
    float pulseFrequency = (uIsPrimary > 0.5 ? 2.6 : 1.9) * effectivePace;
    float periodicWave = sin(uTime * pulseFrequency) * 0.5 + 0.5;
    float pulseShape = pow(periodicWave, 1.5);
    float pulse = 0.86 + pulseShape * (uIsPrimary > 0.5 ? 0.22 : 0.12) + uContraction * 0.12;

    vec3 targetHighlight = mix(uHighlightColorSecondary, uHighlightColorPrimary, step(0.5, uIsPrimary));
    float contourShade = 0.62 + 0.38 * clamp(diffKey * 0.85 + diffFill * 0.40, 0.0, 1.0);
    vec3 highlightTint = targetHighlight * (0.72 + 0.28 * cavity) * contourShade;

    // Preserve natural skin shading underneath and blend smoothly using a soft contour mask
    float bellyStrength = (uIsPrimary > 0.5 ? 0.44 : 0.28) * pulse;
    float contourRim = pow(1.0 - NdotV, 2.15) * (uIsPrimary > 0.5 ? 0.42 : 0.26) * pulse;
    vec3 activeColor = mix(litSkinTone, highlightTint, clamp(bellyStrength, 0.0, 0.58));
    activeColor += targetHighlight * contourRim * 0.78;
    activeColor += skinSpecularColor * (specularGleam * 0.22);

    vec3 finalColor = mix(litSkinTone, activeColor * uIntensity, activeBlend);

    // X-Ray Mode
    float alpha = 1.0 - uXRayMode * 0.7;
    if (uXRayMode > 0.5) {
      finalColor = mix(finalColor, vec3(0.1, 0.4, 0.6), 0.5);
    }

    gl_FragColor = vec4(finalColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface MuscleHighlightShaderOptions {
  isPrimary?: boolean;
  isHighlighted?: boolean;
  skinColor?: string | THREE.Color;
  cameraView?: 'front' | 'side' | 'detail' | 'back' | number;
  intensity?: number;
  contraction?: number;
  exercisePace?: number;
  uExercisePace?: number;
  muscleDefinition?: number;
  skinTexture?: number;
  uMuscleDefinition?: number;
  uSkinTexture?: number;
  uHighlightColorPrimary?: string | THREE.Color;
  uHighlightColorSecondary?: string | THREE.Color;
  highlightColorPrimary?: string | THREE.Color;
  highlightColorSecondary?: string | THREE.Color;
  colorCore?: string | THREE.Color;
  colorGlow?: string | THREE.Color;
  colorWarm?: string | THREE.Color;
  fatigueLevel?: number;
  lodFactor?: number;
  xRayMode?: boolean;
  stretching?: boolean;
}

export class MuscleHighlightShaderMaterial extends THREE.ShaderMaterial {
  constructor(options?: MuscleHighlightShaderOptions) {
    const isPrimary = options?.isPrimary !== undefined ? options.isPrimary : true;
    const isHighlighted = options?.isHighlighted !== undefined ? options.isHighlighted : true;
    const cameraViewNum =
      typeof options?.cameraView === 'number'
        ? options.cameraView
        : options?.cameraView === 'side'
        ? 1.0
        : options?.cameraView === 'detail'
        ? 2.0
        : options?.cameraView === 'back'
        ? 3.0
        : 0.0;

    const exercisePaceVal = options?.uExercisePace ?? options?.exercisePace ?? 1.0;
    const muscleDefVal = options?.uMuscleDefinition ?? options?.muscleDefinition ?? 1.0;
    const skinTexVal = options?.uSkinTexture ?? options?.skinTexture ?? 0.5;

    const rawPrimaryColor = options?.uHighlightColorPrimary ?? options?.highlightColorPrimary;
    const highlightColorPrimaryVal = rawPrimaryColor
      ? typeof rawPrimaryColor === 'string'
        ? new THREE.Color(rawPrimaryColor)
        : rawPrimaryColor
      : new THREE.Color('#ff0033');

    const rawSecondaryColor = options?.uHighlightColorSecondary ?? options?.highlightColorSecondary;
    const highlightColorSecondaryVal = rawSecondaryColor
      ? typeof rawSecondaryColor === 'string'
        ? new THREE.Color(rawSecondaryColor)
        : rawSecondaryColor
      : new THREE.Color('#ff6a00');

    const coreColor = options?.colorCore
      ? typeof options.colorCore === 'string'
        ? new THREE.Color(options.colorCore)
        : options.colorCore
      : new THREE.Color(isPrimary ? '#ff0033' : '#e11d48');

    const glowColor = options?.colorGlow
      ? typeof options.colorGlow === 'string'
        ? new THREE.Color(options.colorGlow)
        : options.colorGlow
      : new THREE.Color(isPrimary ? '#ff6a00' : '#f97316');

    const warmColor = options?.colorWarm
      ? typeof options.colorWarm === 'string'
        ? new THREE.Color(options.colorWarm)
        : options.colorWarm
      : new THREE.Color(isPrimary ? '#ff2200' : '#ea580c');

    const skinColorVal = options?.skinColor
      ? typeof options.skinColor === 'string'
        ? new THREE.Color(options.skinColor)
        : options.skinColor
      : new THREE.Color('#d29469');

    super({
      uniforms: {
        uTime: { value: 0 },
        uExercisePace: { value: exercisePaceVal },
        uMuscleDefinition: { value: muscleDefVal },
        uSkinTexture: { value: skinTexVal },
        uHighlightColorPrimary: { value: highlightColorPrimaryVal },
        uHighlightColorSecondary: { value: highlightColorSecondaryVal },
        uColorCore: { value: coreColor },
        uColorGlow: { value: glowColor },
        uColorWarm: { value: warmColor },
        uIsPrimary: { value: isPrimary ? 1.0 : 0.0 },
        uCameraView: { value: cameraViewNum },
        uIntensity: { value: options?.intensity ?? (isPrimary ? 1.02 : 0.96) },
        uContraction: { value: options?.contraction ?? 0.0 },
        uSweatIntensity: { value: 0.0 },
        uFatigueLevel: { value: options?.fatigueLevel ?? 0.0 },
        uLODFactor: { value: options?.lodFactor ?? 1.0 },
        uXRayMode: { value: options?.xRayMode ? 1.0 : 0.0 },
        uStretching: { value: options?.stretching ? 1.0 : 0.0 },
        uIsHighlighted: { value: isHighlighted ? 1.0 : 0.0 },
        uSkinBaseColor: { value: skinColorVal },
        uSkinSubsurfaceColor: { value: resolveSkinSubsurfaceColor(skinColorVal) },
      },
      vertexShader: muscleHighlightVertexShader,
      fragmentShader: muscleHighlightFragmentShader,
      side: THREE.FrontSide,
      transparent: options?.xRayMode || false,
    });
  }

  public setIsHighlighted(highlighted: boolean) {
    if (this.uniforms.uIsHighlighted) {
      this.uniforms.uIsHighlighted.value = highlighted ? 1.0 : 0.0;
    }
  }

  public setSkinColor(color: string | THREE.Color) {
    if (this.uniforms.uSkinBaseColor) {
      if (typeof color === 'string') {
        this.uniforms.uSkinBaseColor.value.set(color);
      } else {
        this.uniforms.uSkinBaseColor.value.copy(color);
      }
    }
    if (this.uniforms.uSkinSubsurfaceColor) {
      const sub = resolveSkinSubsurfaceColor(color);
      this.uniforms.uSkinSubsurfaceColor.value.copy(sub);
    }
  }

  public setIsPrimary(isPrimary: boolean) {
    this.uniforms.uIsPrimary.value = isPrimary ? 1.0 : 0.0;
    this.uniforms.uIntensity.value = isPrimary ? 1.65 : 1.15;
    if (isPrimary) {
      this.uniforms.uColorCore.value.set('#ff0033');
      this.uniforms.uColorGlow.value.set('#ff6a00');
      this.uniforms.uColorWarm.value.set('#ff2200');
    } else {
      this.uniforms.uColorCore.value.set('#e11d48');
      this.uniforms.uColorGlow.value.set('#f97316');
      this.uniforms.uColorWarm.value.set('#ea580c');
    }
  }

  public setMuscleDefinition(def: number) {
    if (this.uniforms.uMuscleDefinition) {
      this.uniforms.uMuscleDefinition.value = def;
    }
  }

  public setSkinTexture(tex: number) {
    if (this.uniforms.uSkinTexture) {
      this.uniforms.uSkinTexture.value = tex;
    }
  }

  public setHighlightColorPrimary(color: string | THREE.Color) {
    if (typeof color === 'string') {
      this.uniforms.uHighlightColorPrimary.value.set(color);
    } else {
      this.uniforms.uHighlightColorPrimary.value.copy(color);
    }
  }

  public setHighlightColorSecondary(color: string | THREE.Color) {
    if (typeof color === 'string') {
      this.uniforms.uHighlightColorSecondary.value.set(color);
    } else {
      this.uniforms.uHighlightColorSecondary.value.copy(color);
    }
  }

  public setHighlightColors(primary?: string | THREE.Color, secondary?: string | THREE.Color) {
    if (primary) this.setHighlightColorPrimary(primary);
    if (secondary) this.setHighlightColorSecondary(secondary);
  }

  public setExercisePace(pace: number) {
    this.uniforms.uExercisePace.value = pace;
  }

  get uExercisePace(): number {
    return this.uniforms.uExercisePace.value;
  }

  set uExercisePace(pace: number) {
    this.setExercisePace(pace);
  }

  get uHighlightColorPrimary(): THREE.Color {
    return this.uniforms.uHighlightColorPrimary.value;
  }

  set uHighlightColorPrimary(color: string | THREE.Color) {
    this.setHighlightColorPrimary(color);
  }

  get uHighlightColorSecondary(): THREE.Color {
    return this.uniforms.uHighlightColorSecondary.value;
  }

  set uHighlightColorSecondary(color: string | THREE.Color) {
    this.setHighlightColorSecondary(color);
  }

  public setCameraView(view: 'front' | 'side' | 'detail' | 'back' | number) {
    const val =
      typeof view === 'number'
        ? view
        : view === 'side'
        ? 1.0
        : view === 'detail'
        ? 2.0
        : view === 'back'
        ? 3.0
        : 0.0;
    this.uniforms.uCameraView.value = val;
  }

  public setStretching(active: boolean) {
    if (this.uniforms.uStretching) {
      this.uniforms.uStretching.value = active ? 1.0 : 0.0;
    }
  }

  public updateTimeAndContraction(
    time: number,
    contraction: number,
    exercisePace?: number,
    muscleDefinition?: number,
    skinTexture?: number
  ) {
    this.uniforms.uTime.value = time;
    this.uniforms.uContraction.value = contraction;
    if (exercisePace !== undefined) {
      this.uniforms.uExercisePace.value = exercisePace;
    }
    if (muscleDefinition !== undefined && this.uniforms.uMuscleDefinition) {
      this.uniforms.uMuscleDefinition.value = muscleDefinition;
    }
    if (skinTexture !== undefined && this.uniforms.uSkinTexture) {
      this.uniforms.uSkinTexture.value = skinTexture;
    }
  }
}

// Register custom shader material in React Three Fiber
extend({ MuscleHighlightShaderMaterial });

declare global {
  namespace JSX {
    interface IntrinsicElements {
      muscleHighlightShaderMaterial: any;
    }
  }
}

export function createMuscleHighlightShaderMaterial(
  options?: MuscleHighlightShaderOptions
): MuscleHighlightShaderMaterial {
  return new MuscleHighlightShaderMaterial(options);
}

// ============================================================================
// REACT THREE FIBER DECLARATIVE SHADER COMPONENT
// Allows applying the Red / Orange muscle highlight shader to any R3F mesh directly
// ============================================================================
export interface MuscleShaderMaterialProps {
  isPrimary?: boolean;
  intensity?: number;
  cameraView?: 'front' | 'side' | 'detail' | 'back' | number;
  contraction?: number;
  exercisePace?: number;
  uExercisePace?: number;
  uHighlightColorPrimary?: string | THREE.Color;
  uHighlightColorSecondary?: string | THREE.Color;
  highlightColorPrimary?: string | THREE.Color;
  highlightColorSecondary?: string | THREE.Color;
  colorCore?: string;
  colorGlow?: string;
  colorWarm?: string;
  attach?: string;
}

export function MuscleShaderMaterial({
  isPrimary = true,
  intensity,
  cameraView = 'front',
  contraction,
  exercisePace,
  uExercisePace,
  uHighlightColorPrimary,
  uHighlightColorSecondary,
  highlightColorPrimary,
  highlightColorSecondary,
  colorCore,
  colorGlow,
  colorWarm,
  attach = 'material',
}: MuscleShaderMaterialProps) {
  const matRef = useRef<MuscleHighlightShaderMaterial>(null);

  const effectivePrimaryColor = uHighlightColorPrimary ?? highlightColorPrimary;
  const effectiveSecondaryColor = uHighlightColorSecondary ?? highlightColorSecondary;
  const effectivePace = uExercisePace ?? exercisePace ?? 1.0;

  const material = useMemo(() => {
    return new MuscleHighlightShaderMaterial({
      isPrimary,
      intensity,
      cameraView,
      contraction,
      exercisePace: effectivePace,
      uHighlightColorPrimary: effectivePrimaryColor,
      uHighlightColorSecondary: effectiveSecondaryColor,
      colorCore,
      colorGlow,
      colorWarm,
    });
  }, [
    isPrimary,
    intensity,
    cameraView,
    contraction,
    effectivePace,
    effectivePrimaryColor,
    effectiveSecondaryColor,
    colorCore,
    colorGlow,
    colorWarm,
  ]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  const currentContraction = useRef(0);
  useFrame((state) => {
    if (matRef.current) {
      const time = state.clock.getElapsedTime();
      const targetCycle = contraction !== undefined ? contraction : (Math.sin(time * 2.2 * effectivePace) + 1) / 2;
      currentContraction.current = THREE.MathUtils.lerp(currentContraction.current, targetCycle, 0.12);
      matRef.current.updateTimeAndContraction(time, currentContraction.current, effectivePace);
      if (effectivePrimaryColor) matRef.current.setHighlightColorPrimary(effectivePrimaryColor);
      if (effectiveSecondaryColor) matRef.current.setHighlightColorSecondary(effectiveSecondaryColor);
    }
  });

  return <primitive ref={matRef} object={material} attach={attach} />;
}

// ============================================================================
// DYNAMIC CONTRAST RATIO & READABILITY HELPER FOR MUSCLE HIGHLIGHT SHADER
// Computes WCAG 2.1 relative luminance and contrast ratios between highlight colors
// (uHighlightColorPrimary / uHighlightColorSecondary) and avatar skin texture / surface
// to guarantee crisp readability in all lighting conditions (studio, dim, bright, outdoor).
// ============================================================================

export interface LightingContrastOptions {
  /** Ambient light intensity multiplier (default: 0.55 from visualizer studio setup) */
  ambientIntensity?: number;
  /** Directional key light intensity (default: 1.5 from visualizer setup) */
  directionalIntensity?: number;
  /** Lighting preset: 'studio' | 'dim' | 'bright' | 'outdoor' */
  preset?: 'studio' | 'dim' | 'bright' | 'outdoor';
  /** Minimum acceptable contrast ratio threshold (defaults to 3.0:1 for WCAG UI graphics) */
  minRatioThreshold?: number;
  /** Target ratio for suggested color adjustments (default: 3.0) */
  targetRatio?: number;
}

export interface ContrastRatioResult {
  /** The calculated numerical contrast ratio, e.g. 3.42 (meaning 3.42:1) */
  ratio: number;
  /** Formatted string representation (e.g. "3.4:1") */
  formattedRatio: string;
  /** Whether the contrast ratio meets or exceeds the required threshold (default >= 3.0:1) */
  isReadable: boolean;
  /** Passes WCAG 2.1 Non-Text Contrast (SC 1.4.11, ratio >= 3.0:1) for graphics and UI components */
  wcagAA_UI: boolean;
  /** Passes WCAG 2.1 Contrast Minimum (SC 1.4.3, ratio >= 4.5:1) for normal text and high legibility */
  wcagAA: boolean;
  /** Passes WCAG 2.1 Enhanced Contrast (SC 1.4.6, ratio >= 7.0:1) */
  wcagAAA: boolean;
  /** Relative luminance of muscle highlight color under lighting conditions (0.0 to 1.0) */
  luminanceHighlight: number;
  /** Relative luminance of avatar skin surface/texture under lighting conditions (0.0 to 1.0) */
  luminanceSkin: number;
  /** Effective lighting scale factor applied to the calculation */
  lightingScale: number;
  /** Qualitative readability rating */
  rating: 'excellent' | 'good' | 'adequate' | 'poor';
  /** Suggested contrast-adjusted color (hex string) that guarantees readability if current contrast is weak */
  suggestedHighlightColor?: string;
}

/**
 * Calculates WCAG 2.1 relative luminance for an sRGB color.
 * Supports string hex ('#ff0033'), THREE.Color, or [r, g, b] array.
 */
export function getRelativeLuminance(color: string | THREE.Color | [number, number, number]): number {
  let r = 0;
  let g = 0;
  let b = 0;

  if (typeof color === 'string') {
    try {
      const c = new THREE.Color(color);
      r = c.r;
      g = c.g;
      b = c.b;
    } catch {
      r = 1;
      g = 0;
      b = 0.2;
    }
  } else if (color instanceof THREE.Color) {
    r = color.r;
    g = color.g;
    b = color.b;
  } else if (Array.isArray(color)) {
    r = color[0] > 1 ? color[0] / 255 : color[0];
    g = color[1] > 1 ? color[1] / 255 : color[1];
    b = color[2] > 1 ? color[2] / 255 : color[2];
  }

  const sRGBtoLin = (val: number): number => {
    const clamped = Math.max(0, Math.min(1, val));
    return clamped <= 0.04045 ? clamped / 12.92 : Math.pow((clamped + 0.055) / 1.055, 2.4);
  };

  const rLin = sRGBtoLin(r);
  const gLin = sRGBtoLin(g);
  const bLin = sRGBtoLin(b);

  return 0.2126 * rLin + 0.7152 * gLin + 0.0722 * bLin;
}

/**
 * Helper function in AvatarAnatomico to dynamically calculate the contrast ratio
 * between the muscle highlight color (uHighlightColorPrimary/Secondary) and the
 * avatar's skin texture / base surface to ensure readability in all lighting conditions.
 *
 * @param highlightColor The highlight color (uHighlightColorPrimary or uHighlightColorSecondary)
 * @param skinColorOrTexture The avatar skin surface color, texture, or material definition (defaults to '#d4d8e5')
 * @param options Lighting condition options (ambient & directional intensities or lighting presets)
 * @returns ContrastRatioResult with WCAG evaluations and suggested colors if needed
 */
export function calculateMuscleSkinContrastRatio(
  highlightColor: string | THREE.Color,
  skinColorOrTexture: string | THREE.Color | THREE.Texture | { color?: string | THREE.Color } = '#d4d8e5',
  options?: LightingContrastOptions
): ContrastRatioResult {
  // 1. Resolve raw skin color
  let resolvedSkinColor: string | THREE.Color = '#d4d8e5';
  if (typeof skinColorOrTexture === 'string' || skinColorOrTexture instanceof THREE.Color) {
    resolvedSkinColor = skinColorOrTexture;
  } else if (skinColorOrTexture && typeof skinColorOrTexture === 'object') {
    if ('color' in skinColorOrTexture && skinColorOrTexture.color) {
      resolvedSkinColor = skinColorOrTexture.color;
    } else if ('isTexture' in (skinColorOrTexture as any)) {
      // Texture fallback / sampled base tint
      resolvedSkinColor = '#d4d8e5';
    }
  }

  // 2. Base relative luminances without scene lighting
  const baseHighlightLum = getRelativeLuminance(highlightColor);
  const baseSkinLum = getRelativeLuminance(resolvedSkinColor);

  // 3. Determine scene lighting scale factor
  let ambient = options?.ambientIntensity ?? 0.55;
  let directional = options?.directionalIntensity ?? 1.5;

  if (options?.preset === 'dim') {
    ambient = 0.25;
    directional = 0.45;
  } else if (options?.preset === 'bright') {
    ambient = 0.90;
    directional = 2.20;
  } else if (options?.preset === 'outdoor') {
    ambient = 1.00;
    directional = 2.50;
  }

  // Effective light incident on the reflective skin surface:
  const lightingScale = ambient * 0.45 + directional * 0.55;

  // The porcelain/skin surface reflects the incident scene lighting:
  const litSkinLum = Math.max(0.005, Math.min(1.0, baseSkinLum * lightingScale));

  // The muscle ShaderMaterial is bio-luminescent (emissive uIntensity: 1.65 / 1.15),
  // maintaining readability even in low light while reacting to scene lights:
  const litHighlightLum = Math.max(0.005, Math.min(1.0, baseHighlightLum * (0.75 + 0.35 * lightingScale)));

  // 4. WCAG 2.1 Contrast Ratio formula: (Lmax + 0.05) / (Lmin + 0.05)
  const lMax = Math.max(litHighlightLum, litSkinLum);
  const lMin = Math.min(litHighlightLum, litSkinLum);
  const numericRatio = Number(((lMax + 0.05) / (lMin + 0.05)).toFixed(2));

  const minThreshold = options?.minRatioThreshold ?? 3.0;
  const isReadable = numericRatio >= minThreshold;
  const wcagAA_UI = numericRatio >= 3.0;
  const wcagAA = numericRatio >= 4.5;
  const wcagAAA = numericRatio >= 7.0;

  let rating: 'excellent' | 'good' | 'adequate' | 'poor' = 'poor';
  if (numericRatio >= 7.0) {
    rating = 'excellent';
  } else if (numericRatio >= 4.5) {
    rating = 'good';
  } else if (numericRatio >= 3.0) {
    rating = 'adequate';
  }

  // 5. Calculate suggested highlight color if contrast is weak
  let suggestedHighlightColor: string | undefined = undefined;
  if (!isReadable) {
    if (litSkinLum > 0.45) {
      // Skin is light: deepen the muscle highlight color towards rich high-contrast crimson/ruby
      suggestedHighlightColor = '#b91c1c';
    } else {
      // Skin is dark: brighten highlight color towards intense electric amber/neon orange
      suggestedHighlightColor = '#fb923c';
    }
  }

  return {
    ratio: numericRatio,
    formattedRatio: `${numericRatio.toFixed(1)}:1`,
    isReadable,
    wcagAA_UI,
    wcagAA,
    wcagAAA,
    luminanceHighlight: litHighlightLum,
    luminanceSkin: litSkinLum,
    lightingScale,
    rating,
    suggestedHighlightColor,
  };
}

/**
 * Convenience helper to evaluate both primary and secondary highlight contrast against avatar skin
 */
export function checkVisualizerContrast(
  primaryColor = '#ff0033',
  secondaryColor = '#ff6a00',
  skinColor = '#d4d8e5',
  lightingPreset: 'studio' | 'dim' | 'bright' | 'outdoor' = 'studio'
) {
  const primaryResult = calculateMuscleSkinContrastRatio(primaryColor, skinColor, { preset: lightingPreset });
  const secondaryResult = calculateMuscleSkinContrastRatio(secondaryColor, skinColor, { preset: lightingPreset });

  return {
    primary: primaryResult,
    secondary: secondaryResult,
    overallReadable: primaryResult.isReadable && secondaryResult.isReadable,
  };
}

// Muscle Tag to Exercise Database String Matching
// Strict mapping for muscle tags to known catalog identifiers
const STRICT_MUSCLE_MAP: Record<string, string[]> = {
  'deltoid_lateral': ['deltoide', 'deltoides', 'ombro', 'ombros', 'deltoide lateral'],
  'deltoid_anterior': ['deltoide anterior', 'ombro anterior'],
  'deltoid_posterior': ['deltoide posterior', 'ombro posterior'],
  'bicep': ['biceps', 'bíceps'],
  'tricep': ['triceps', 'tríceps'],
  'chest': ['peito', 'peitoral'],
  'abs': ['abs', 'abdômen', 'abdominal'],
  'lat': ['costas', 'latíssimo', 'dorsal'],
  'glute': ['glúteo', 'glúteos'],
  'forearm': ['antebraço'],
};

// Verify consistency between active muscles and model structure
export function verifyAnatomicalConsistency(activeMuscles: string[], validMuscleTags: string[]): { valid: string[], invalid: string[] } {
  const valid: string[] = [];
  const invalid: string[] = [];

  activeMuscles.forEach(muscle => {
    // Check if the muscle name maps to any of the valid model tags
    const isMapped = validMuscleTags.some(tag => {
      const mapping = STRICT_MUSCLE_MAP[tag];
      return mapping && mapping.includes(muscle.toLowerCase().trim());
    });
    
    if (isMapped) {
      valid.push(muscle);
    } else {
      invalid.push(muscle);
    }
  });

  return { valid, invalid };
}

export function isMuscleMatching(tag: string, muscleList?: string[]): boolean {
  if (!muscleList || muscleList.length === 0) return false;
  const t = tag.toLowerCase().trim();

  // Strict lookup based on internal map
  if (STRICT_MUSCLE_MAP[t]) {
    return muscleList.some(m => STRICT_MUSCLE_MAP[t].includes(m.toLowerCase().trim()));
  }

  // Fallback for custom or unmapped nodes
  return muscleList.some((m) => {
    const raw = (m || '').toLowerCase();
    const clean = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    // Deltoids & Shoulders Sub-regions
    if (t === 'deltoid_lateral') {
      return (
        clean.includes('lateral') ||
        (clean.includes('deltoid') && !clean.includes('anterior') && !clean.includes('posterior')) ||
        clean === 'ombro' ||
        clean === 'ombros' ||
        clean === 'deltoide' ||
        clean === 'deltoides' ||
        clean.includes('supraespinhal')
      );
    }
    if (t === 'deltoid_anterior') {
      return (
        clean.includes('anterior') ||
        (clean.includes('deltoid') && !clean.includes('lateral') && !clean.includes('posterior')) ||
        clean === 'ombro' ||
        clean === 'ombros' ||
        clean === 'deltoide' ||
        clean === 'deltoides' ||
        clean.includes('manguito')
      );
    }
    if (t === 'deltoid_posterior') {
      return (
        clean.includes('posterior') ||
        clean.includes('infraespinhal') ||
        (clean.includes('deltoid') && !clean.includes('lateral') && !clean.includes('anterior')) ||
        clean === 'ombro' ||
        clean === 'ombros' ||
        clean === 'deltoide' ||
        clean === 'deltoides'
      );
    }
    if (t === 'deltoid') {
      return (
        clean.includes('deltoid') ||
        clean.includes('ombro') ||
        clean.includes('manguito') ||
        clean.includes('infraespinhal') ||
        clean.includes('supraespinhal')
      );
    }

    // Pectorals & Chest Sub-regions
    if (t === 'pectoral_upper' || t === 'chest_upper') {
      return (
        clean.includes('clavicular') ||
        clean.includes('peitoral superior') ||
        clean.includes('peito superior') ||
        (clean.includes('peitoral') && !clean.includes('inferior') && !clean.includes('costal')) ||
        clean.includes('supino inclinado')
      );
    }
    if (t === 'pectoral_lower' || t === 'chest_lower') {
      return (
        clean.includes('costal') ||
        clean.includes('peitoral inferior') ||
        clean.includes('peito inferior') ||
        clean.includes('supino declinado')
      );
    }
    if (t === 'chest' || t === 'pectoral') {
      return (
        clean.includes('peitoral') ||
        clean.includes('peito') ||
        clean.includes('supino') ||
        clean.includes('serratil') ||
        clean.includes('crucifixo')
      );
    }

    // Back & Lats
    if (t === 'lat' || t === 'latissimus') {
      return (
        clean.includes('dorsal') ||
        clean.includes('latissimus') ||
        clean.includes('costas') ||
        clean.includes('lat') ||
        clean.includes('puxada') ||
        clean.includes('remada') ||
        clean.includes('redondo maior')
      );
    }
    if (t === 'trapezius_upper') {
      return clean.includes('trapezio superior') || clean.includes('encolhimento') || clean.includes('trapezio');
    }
    if (t === 'trapezius') {
      return (
        clean.includes('trapezio') ||
        clean.includes('romboide') ||
        clean.includes('escapular') ||
        clean.includes('eretor')
      );
    }

    // Arms
    if (t === 'bicep' || t === 'biceps') {
      return (
        clean.includes('biceps') ||
        clean.includes('braquial') ||
        clean.includes('rosca')
      );
    }
    if (t === 'tricep' || t === 'triceps') {
      return (
        clean.includes('triceps') ||
        clean.includes('extensao de cotovelo') ||
        clean.includes('anconeo') ||
        clean.includes('paralela') ||
        clean.includes('mergulho')
      );
    }
    if (t === 'forearm' || t === 'brachialis') {
      return (
        clean.includes('antebraco') ||
        clean.includes('braquiorradial') ||
        clean.includes('braquial') ||
        clean.includes('punho') ||
        clean.includes('flexores')
      );
    }

    // Abdominals & Core
    if (t === 'abs' || t === 'core') {
      return (
        clean.includes('abd') ||
        clean.includes('core') ||
        clean.includes('reto abdominal') ||
        clean.includes('transverso') ||
        clean.includes('obliquo') ||
        clean.includes('lombar') ||
        clean.includes('prancha')
      );
    }
    if (t === 'obliques') {
      return (
        clean.includes('obliquo') ||
        clean.includes('serratil') ||
        clean.includes('core') ||
        clean.includes('abd')
      );
    }

    // Lower Body
    if (t === 'quad' || t === 'quadriceps') {
      return (
        clean.includes('quadriceps') ||
        clean.includes('coxa') ||
        clean.includes('reto femoral') ||
        clean.includes('vasto') ||
        clean.includes('agachamento') ||
        clean.includes('extensora') ||
        clean.includes('leg press')
      );
    }
    if (t === 'hamstring' || t === 'hamstrings') {
      return (
        clean.includes('isquio') ||
        clean.includes('posterior de coxa') ||
        clean.includes('femoral') ||
        clean.includes('semitendineo') ||
        clean.includes('flexora') ||
        clean.includes('stiff') ||
        clean.includes('terra')
      );
    }
    if (t === 'glute' || t === 'glutes') {
      return (
        clean.includes('gluteo') ||
        clean.includes('pelvico') ||
        clean.includes('quadril') ||
        clean.includes('elevacao pelvica') ||
        clean.includes('adutor') ||
        clean.includes('psoas') ||
        clean.includes('fascia lata') ||
        clean.includes('hip thrust')
      );
    }
    if (t === 'calf' || t === 'calves') {
      return (
        clean.includes('panturrilha') ||
        clean.includes('gastrocnemio') ||
        clean.includes('soleo') ||
        clean.includes('gemeos') ||
        clean.includes('tibial')
      );
    }

    return clean.includes(t) || t.includes(clean);
  });
}

interface MuscleHighlightContextValue { evolutionScales?: Record<string, number>;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  cameraView: 'front' | 'side' | 'detail' | 'back';
  isPlaying: boolean;
  playbackSpeed: number;
  exercisePace?: number;
  highlightOverride?: string | null;
  highlightMode: MuscleHighlightMode;
  uHighlightColorPrimary?: string;
  uHighlightColorSecondary?: string;
  highlightColorPrimary?: string;
  highlightColorSecondary?: string;
  muscleDefinition?: number;
  skinTexture?: number;
  fatigueLevel?: number;
  xRayMode?: boolean;
  stretching?: boolean;
  skinColor?: string;
}

const MuscleHighlightContext = React.createContext<MuscleHighlightContextValue>({
  primaryMuscles: [],
  secondaryMuscles: [],
  cameraView: 'front',
  isPlaying: true,
  playbackSpeed: 1,
  exercisePace: 1,
  highlightOverride: null,
  highlightMode: 'all',
  uHighlightColorPrimary: '#ff0033',
  uHighlightColorSecondary: '#ff6a00',
  highlightColorPrimary: '#ff0033',
  highlightColorSecondary: '#ff6a00',
  muscleDefinition: 1.0,
  skinTexture: 0.5,
  fatigueLevel: 0.0,
  xRayMode: false,
  stretching: false,
  skinColor: '#cca080',
});

// ============================================================================
// ANATOMICAL MUSCLE NODE (ShaderMaterial em Vermelho / Laranja com Câmera Responsiva)
// Permite destacar apenas o músculo primário ou secundário de forma independente
// ============================================================================
export interface AnatomicalMuscleNodeProps {
  geometry: THREE.BufferGeometry;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  muscleTag: string;
  forceHighlight?: 'primary' | 'secondary' | 'none';
  highlightMode?: MuscleHighlightMode;
  uHighlightColorPrimary?: string | THREE.Color;
  uHighlightColorSecondary?: string | THREE.Color;
  highlightColorPrimary?: string | THREE.Color;
  highlightColorSecondary?: string | THREE.Color;
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  isPlaying?: boolean;
  playbackSpeed?: number;
  exercisePace?: number;
  highlightOverride?: string | null;
  cameraView?: 'front' | 'side' | 'detail' | 'back';
  muscleDefinition?: number;
  skinTexture?: number;
  xRayMode?: boolean;
  stretching?: boolean;
  onClick?: (event: any) => void;
}

function AnatomicalMuscleNode({
  geometry,
  position,
  rotation = [0, 0, 0],
  scale = [1, 1, 1],
  muscleTag,
  forceHighlight,
  highlightMode: propHighlightMode,
  uHighlightColorPrimary: propUHighlightPrimary,
  uHighlightColorSecondary: propUHighlightSecondary,
  highlightColorPrimary: propHighlightPrimary,
  highlightColorSecondary: propHighlightSecondary,
  primaryMuscles: propPrimary,
  secondaryMuscles: propSecondary,
  isPlaying: propIsPlaying,
  playbackSpeed: propPlaybackSpeed,
  exercisePace: propExercisePace,
  highlightOverride: propHighlightOverride,
  cameraView: propCameraView,
  muscleDefinition: propMuscleDefinition,
  skinTexture: propSkinTexture,
  xRayMode: propXRayMode,
  onClick,
}: AnatomicalMuscleNodeProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const context = React.useContext(MuscleHighlightContext);
  const xRayMode = propXRayMode ?? context.xRayMode ?? false;
  const stretching = context.stretching ?? false;

  const primaryMuscles = propPrimary || context.primaryMuscles;
  const secondaryMuscles = propSecondary || context.secondaryMuscles;
  const isPlaying = propIsPlaying !== undefined ? propIsPlaying : context.isPlaying;
  const playbackSpeed = propPlaybackSpeed !== undefined ? propPlaybackSpeed : context.playbackSpeed;
  const exercisePace = propExercisePace ?? propPlaybackSpeed ?? context.exercisePace ?? context.playbackSpeed ?? 1.0;
  const currentPace = isPlaying ? exercisePace : 0.2;
  const highlightOverride = propHighlightOverride !== undefined ? propHighlightOverride : context.highlightOverride;
  const cameraView = propCameraView || context.cameraView;
  const effectiveHighlightMode = propHighlightMode || context.highlightMode || 'all';

  const rawHighlightPrimary =
    propUHighlightPrimary ||
    propHighlightPrimary ||
    context.uHighlightColorPrimary ||
    context.highlightColorPrimary ||
    '#ef4444'; // Bright solid red

  const rawHighlightSecondary =
    propUHighlightSecondary ||
    propHighlightSecondary ||
    context.uHighlightColorSecondary ||
    context.highlightColorSecondary ||
    '#f97316'; // Bright solid orange

  // Camera view float for shader: 0=front, 1=side, 2=detail, 3=back
  const cameraViewFloat = useMemo(() => {
    if (cameraView === 'side') return 1.0;
    if (cameraView === 'detail') return 2.0;
    if (cameraView === 'back') return 3.0;
    return 0.0;
  }, [cameraView]);

  // Determine activation independently for this specific muscle node
  const { isPrimary, isSecondary } = useMemo(() => {
    if (forceHighlight === 'primary') {
      return { isPrimary: true, isSecondary: false };
    }
    if (forceHighlight === 'secondary') {
      return { isPrimary: false, isSecondary: true };
    }
    if (forceHighlight === 'none') {
      return { isPrimary: false, isSecondary: false };
    }

    if (highlightOverride) {
      const isMatch = isMuscleMatching(muscleTag, [highlightOverride]);
      return { isPrimary: isMatch, isSecondary: false };
    }

    const matchesPrimary = isMuscleMatching(muscleTag, primaryMuscles);
    const matchesSecondary = isMuscleMatching(muscleTag, secondaryMuscles);

    // Filter by highlight mode
    if (effectiveHighlightMode === 'primary-only') {
      // Highlight ONLY the primary muscle in red/orange
      return { isPrimary: matchesPrimary, isSecondary: false };
    }
    if (effectiveHighlightMode === 'secondary-only') {
      // Highlight ONLY the secondary synergist muscles in amber/orange
      return { isPrimary: false, isSecondary: matchesSecondary };
    }
    if (effectiveHighlightMode === 'none') {
      return { isPrimary: false, isSecondary: false };
    }

    // Default 'all': primary takes precedence, synergists secondary
    return {
      isPrimary: matchesPrimary,
      isSecondary: !matchesPrimary && matchesSecondary,
    };
  }, [forceHighlight, highlightOverride, muscleTag, primaryMuscles, secondaryMuscles, effectiveHighlightMode]);

  const isHighlighted = isPrimary || isSecondary;
  const skinColor = context.skinColor || '#d29469'; const evoTag = muscleTag.toLowerCase(); const evoKey = evoTag.includes('pectoral') || evoTag.includes('chest') ? 'peito' : evoTag.includes('lat') || evoTag.includes('trapezius') ? 'costas' : evoTag.includes('deltoid') ? 'ombros' : evoTag.includes('bicep') ? 'biceps' : evoTag.includes('tricep') ? 'triceps' : evoTag.includes('quad') || evoTag.includes('hamstring') ? 'pernas' : evoTag.includes('glute') ? 'gluteos' : evoTag.includes('abs') || evoTag.includes('oblique') ? 'core' : evoTag.includes('calf') ? 'panturrilha' : null; const evolutionScale = evoKey ? (context.evolutionScales?.[evoKey] ?? 1) : 1; const evolutionScaleY = 1 + (evolutionScale - 1) * 0.35;

  // Material selection based on highlight state
  const solidMuscleMat = useMemo(() => {
    return new MuscleHighlightShaderMaterial({
      isPrimary,
      isHighlighted,
      skinColor,
      cameraView: cameraViewFloat,
      exercisePace: currentPace,
      uHighlightColorPrimary: rawHighlightPrimary,
      uHighlightColorSecondary: rawHighlightSecondary,
      muscleDefinition: propMuscleDefinition ?? context.muscleDefinition ?? 1.0,
      skinTexture: propSkinTexture ?? context.skinTexture ?? 0.5,
      fatigueLevel: context.fatigueLevel ?? 0.0,
      lodFactor: 1.0,
      xRayMode: xRayMode,
      stretching: stretching,
    });
  }, [isHighlighted, isPrimary, rawHighlightPrimary, rawHighlightSecondary, xRayMode, stretching, cameraViewFloat, currentPace, context.fatigueLevel, skinColor]);

  useEffect(() => {
    return () => {
      solidMuscleMat.dispose();
    };
  }, [solidMuscleMat]);

  // Update dynamic solid color pulse, concentric expansion & muscle failure fasciculation
  useFrame((state) => {
    if (!meshRef.current) return;
    const effectiveDef = propMuscleDefinition ?? context.muscleDefinition ?? 1.0;
    const effectiveTex = propSkinTexture ?? context.skinTexture ?? 0.5;
    const effectiveFatigue = context.fatigueLevel ?? 0.0;
    const time = state.clock.getElapsedTime();
    const playbackTime = time * (isPlaying ? playbackSpeed : 0);
    const cycle = (Math.sin(playbackTime * 2.8 * currentPace) + 1) / 2;

    // Muscle failure fasciculation micro-tremor jitter
    const failureTremor = effectiveFatigue > 0.05
      ? Math.sin(time * 44.0) * (0.015 * effectiveFatigue) * (isPrimary ? 1.0 : 0.6)
      : 0.0;

    solidMuscleMat.setIsPrimary(isPrimary);
    solidMuscleMat.setIsHighlighted(isHighlighted);
    solidMuscleMat.setSkinColor(skinColor);
    solidMuscleMat.updateTimeAndContraction(time, cycle, currentPace, effectiveDef, effectiveTex);
    solidMuscleMat.uniforms.uFatigueLevel.value = effectiveFatigue;
    solidMuscleMat.uniforms.uXRayMode.value = xRayMode ? 1.0 : 0.0;
    solidMuscleMat.uniforms.uStretching.value = stretching ? 1.0 : 0.0;
    solidMuscleMat.transparent = xRayMode;

    // Gentle anatomical contraction swell (no ballooning shoulders)
    if (isPrimary && isPlaying) {
      const contractionSwell = 1.0 + cycle * (0.028 * Math.min(1.2, Math.max(0.1, effectiveDef))) + failureTremor * 0.4;
      meshRef.current.scale.set(
        scale[0] * contractionSwell * evolutionScale,
        scale[1] * (1.0 + cycle * 0.012) * evolutionScaleY,
        scale[2] * contractionSwell * evolutionScale
      );
    } else if (isSecondary && isPlaying) {
      const synergistSwell = 1.0 + cycle * 0.014;
      meshRef.current.scale.set(
        scale[0] * synergistSwell * evolutionScale,
        scale[1] * synergistSwell,
        scale[2] * synergistSwell * evolutionScale
      );
    } else {
      meshRef.current.scale.set(scale[0] * evolutionScale, scale[1] * evolutionScaleY, scale[2] * evolutionScale);
    }
  });

  useEffect(() => {
    if (meshRef.current) {
      meshRef.current.userData.muscleTag = muscleTag;
    }
  }, [muscleTag]);

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={solidMuscleMat}
      position={position}
      rotation={rotation}
      scale={scale}
      castShadow
      receiveShadow
      userData={{ muscleTag }}
      onClick={(e) => {
        if (onClick) onClick(e);
        // Allow bubbling for marker addition in parent group
      }}
    />
  );
}

// ============================================================================
// VERTEX WEIGHT RECALIBRATION FOR JOINT VOLUME PRESERVATION (ELBOWS & KNEES)
// Mitigates linear blend skinning volume loss, candy-wrapper twisting, and pinching
// ============================================================================

export interface JointWeightRecalibrationOptions {
  preserveElbowVolume?: boolean;
  preserveKneeVolume?: boolean;
  smoothingStrength?: number;       // Blending factor (0.0 to 1.0, default 0.65)
  curvaturePreservation?: number;   // Curvature volume preservation factor (default 0.75)
  transitionRadiusScale?: number;   // Spatial search multiplier for joint envelope (default 1.0)
}

/**
 * Recalibrates skin weights on SkinnedMesh instances within a GLTF scene or object.
 * Prevents geometric joint collapse ("candy-wrapper" artifact and volume pinching)
 * at the elbows and knees during high-angle flexion in exercise demonstrations,
 * preserving anatomical muscle bulk, continuous contours, and natural deformation.
 */
export function recalibrateJointSkinWeights(
  root: THREE.Object3D,
  options?: JointWeightRecalibrationOptions
): { calibratedMeshesCount: number; affectedVerticesCount: number } {
  const {
    preserveElbowVolume = true,
    preserveKneeVolume = true,
    smoothingStrength = 0.65,
    curvaturePreservation = 0.75,
    transitionRadiusScale = 1.0,
  } = options || {};

  let calibratedMeshesCount = 0;
  let affectedVerticesCount = 0;

  root.traverse((child) => {
    if (!(child as THREE.SkinnedMesh).isSkinnedMesh) return;

    const skinnedMesh = child as THREE.SkinnedMesh;
    const geometry = skinnedMesh.geometry;
    if (!geometry || !geometry.attributes?.skinIndex || !geometry.attributes?.skinWeight) return;

    const skeleton = skinnedMesh.skeleton;
    if (!skeleton || !skeleton.bones || skeleton.bones.length === 0) return;

    const bones = skeleton.bones;

    // Helper to find matching bone index by name substrings
    const findBoneIndices = (patterns: string[]): number[] => {
      const indices: number[] = [];
      bones.forEach((bone, idx) => {
        const name = (bone.name || '').toLowerCase();
        if (patterns.some((p) => name.includes(p.toLowerCase()))) {
          indices.push(idx);
        }
      });
      return indices;
    };

    interface JointPair {
      name: string;
      proximal: number[];
      distal: number[];
      type: 'elbow' | 'knee';
    }

    const jointPairs: JointPair[] = [];

    if (preserveElbowVolume) {
      // Left Elbow: Left Arm / UpperArm <-> Left Forearm / LowerArm
      const lArm = findBoneIndices(['leftarm', 'arm.l', 'arm_l', 'upperarm.l', 'upperarm_l', 'shoulder.l', 'left_arm', 'leftupperarm', 'arm']);
      const lForearm = findBoneIndices(['leftforearm', 'forearm.l', 'forearm_l', 'lowerarm.l', 'lowerarm_l', 'left_forearm', 'leftlowerarm', 'forearm', 'lowerarm']);
      if (lArm.length > 0 && lForearm.length > 0) {
        jointPairs.push({ name: 'Left Elbow', proximal: lArm, distal: lForearm, type: 'elbow' });
      }

      // Right Elbow: Right Arm / UpperArm <-> Right Forearm / LowerArm
      const rArm = findBoneIndices(['rightarm', 'arm.r', 'arm_r', 'upperarm.r', 'upperarm_r', 'shoulder.r', 'right_arm', 'rightupperarm', 'arm']);
      const rForearm = findBoneIndices(['rightforearm', 'forearm.r', 'forearm_r', 'lowerarm.r', 'lowerarm_r', 'right_forearm', 'rightlowerarm', 'forearm', 'lowerarm']);
      if (rArm.length > 0 && rForearm.length > 0) {
        jointPairs.push({ name: 'Right Elbow', proximal: rArm, distal: rForearm, type: 'elbow' });
      }
    }

    if (preserveKneeVolume) {
      // Left Knee: Left UpLeg / Thigh <-> Left Leg / Shin / Calf
      const lThigh = findBoneIndices(['leftupleg', 'upleg.l', 'upleg_l', 'thigh.l', 'thigh_l', 'femur.l', 'femur_l', 'left_thigh', 'leftthigh', 'thigh', 'upleg']);
      const lShin = findBoneIndices(['leftleg', 'leg.l', 'leg_l', 'shin.l', 'shin_l', 'calf.l', 'calf_l', 'tibia.l', 'tibia_l', 'left_leg', 'leftshin', 'shin', 'calf', 'leg']);
      if (lThigh.length > 0 && lShin.length > 0) {
        jointPairs.push({ name: 'Left Knee', proximal: lThigh, distal: lShin, type: 'knee' });
      }

      // Right Knee: Right UpLeg / Thigh <-> Right Leg / Shin / Calf
      const rThigh = findBoneIndices(['rightupleg', 'upleg.r', 'upleg_r', 'thigh.r', 'thigh_r', 'femur.r', 'femur_r', 'right_thigh', 'rightthigh', 'thigh', 'upleg']);
      const rShin = findBoneIndices(['rightleg', 'leg.r', 'leg_r', 'shin.r', 'shin_r', 'calf.r', 'calf_r', 'tibia.r', 'tibia_r', 'right_leg', 'rightshin', 'shin', 'calf', 'leg']);
      if (rThigh.length > 0 && rShin.length > 0) {
        jointPairs.push({ name: 'Right Knee', proximal: rThigh, distal: rShin, type: 'knee' });
      }
    }

    if (jointPairs.length === 0) return;

    const skinIndexAttr = geometry.attributes?.skinIndex;
    const skinWeightAttr = geometry.attributes?.skinWeight;
    const positionAttr = geometry.attributes?.position;
    const vertexCount = positionAttr ? positionAttr.count : skinWeightAttr.count;

    let modified = false;

    // Precalculate bone pivot positions in mesh local coordinates
    const invMeshWorld = new THREE.Matrix4().copy(skinnedMesh.matrixWorld).invert();
    const boneLocalPositions = bones.map((b) => {
      const v = new THREE.Vector3();
      b.getWorldPosition(v);
      return v.applyMatrix4(invMeshWorld);
    });

    for (let i = 0; i < vertexCount; i++) {
      const idx0 = skinIndexAttr.getX(i);
      const idx1 = skinIndexAttr.getY(i);
      const idx2 = skinIndexAttr.getZ(i);
      const idx3 = skinIndexAttr.getW(i);

      let w0 = skinWeightAttr.getX(i);
      let w1 = skinWeightAttr.getY(i);
      let w2 = skinWeightAttr.getZ(i);
      let w3 = skinWeightAttr.getW(i);

      let vertexAdjusted = false;

      for (const joint of jointPairs) {
        let proxWeight = 0;
        let distWeight = 0;
        let proxSlot = -1;
        let distSlot = -1;

        const checkSlot = (slot: number, boneIdx: number, weight: number) => {
          if (joint.proximal.includes(boneIdx)) {
            proxWeight += weight;
            if (proxSlot === -1) proxSlot = slot;
          } else if (joint.distal.includes(boneIdx)) {
            distWeight += weight;
            if (distSlot === -1) distSlot = slot;
          }
        };

        checkSlot(0, idx0, w0);
        checkSlot(1, idx1, w1);
        checkSlot(2, idx2, w2);
        checkSlot(3, idx3, w3);

        const totalJointWeight = proxWeight + distWeight;

        // Condition 1: Vertex in the joint blend zone (influenced by both proximal and distal bones)
        if (totalJointWeight > 0.05 && proxWeight > 0.02 && distWeight > 0.02) {
          const t = distWeight / totalJointWeight;

          // Non-linear Hermite S-curve volume preservation
          const sCurve = 0.5 - 0.5 * Math.cos(Math.PI * t);
          const hermite = t * t * (3 - 2 * t);
          const targetT = sCurve * 0.5 + hermite * 0.5;

          const blendedT = t * (1.0 - smoothingStrength) + targetT * smoothingStrength;

          // Volume expansion factor counteracting the ~30% LBS volume loss at inflection
          const volumePreservationFactor = 1.0 + Math.sin(Math.PI * blendedT) * (0.18 * curvaturePreservation);

          const newProx = totalJointWeight * (1.0 - blendedT) * volumePreservationFactor;
          const newDist = totalJointWeight * blendedT * volumePreservationFactor;

          if (proxSlot === 0) w0 = newProx;
          else if (proxSlot === 1) w1 = newProx;
          else if (proxSlot === 2) w2 = newProx;
          else if (proxSlot === 3) w3 = newProx;

          if (distSlot === 0) w0 = newDist;
          else if (distSlot === 1) w1 = newDist;
          else if (distSlot === 2) w2 = newDist;
          else if (distSlot === 3) w3 = newDist;

          vertexAdjusted = true;
          break;
        }

        // Condition 2: Spatial proximity to the joint pivot center (remedying rigid unblended creases)
        if (positionAttr && totalJointWeight > 0.70 && (proxWeight > 0.65 || distWeight > 0.65)) {
          const distalBoneIdx = joint.distal[0];
          if (distalBoneIdx !== undefined) {
            const jointPivot = boneLocalPositions[distalBoneIdx];
            const vx = positionAttr.getX(i);
            const vy = positionAttr.getY(i);
            const vz = positionAttr.getZ(i);

            const dx = vx - jointPivot.x;
            const dy = vy - jointPivot.y;
            const dz = vz - jointPivot.z;
            const distToJoint = Math.sqrt(dx * dx + dy * dy + dz * dz);

            const jointRadius = (joint.type === 'knee' ? 0.14 : 0.09) * transitionRadiusScale;

            if (distToJoint < jointRadius) {
              const blendRatio = Math.pow(1.0 - distToJoint / jointRadius, 2) * 0.55 * smoothingStrength;

              if (proxWeight > distWeight && distSlot !== -1) {
                const transfer = proxWeight * blendRatio;
                if (proxSlot === 0) w0 -= transfer;
                else if (proxSlot === 1) w1 -= transfer;
                else if (proxSlot === 2) w2 -= transfer;
                else if (proxSlot === 3) w3 -= transfer;

                if (distSlot === 0) w0 += transfer;
                else if (distSlot === 1) w1 += transfer;
                else if (distSlot === 2) w2 += transfer;
                else if (distSlot === 3) w3 += transfer;
                vertexAdjusted = true;
              } else if (distWeight > proxWeight && proxSlot !== -1) {
                const transfer = distWeight * blendRatio;
                if (distSlot === 0) w0 -= transfer;
                else if (distSlot === 1) w1 -= transfer;
                else if (distSlot === 2) w2 -= transfer;
                else if (distSlot === 3) w3 -= transfer;

                if (proxSlot === 0) w0 += transfer;
                else if (proxSlot === 1) w1 += transfer;
                else if (proxSlot === 2) w2 += transfer;
                else if (proxSlot === 3) w3 += transfer;
                vertexAdjusted = true;
              }
            }
          }
        }
      }

      if (vertexAdjusted) {
        // Strict normalization: sum of all 4 weights must equal 1.0
        const sum = Math.max(0.0001, w0 + w1 + w2 + w3);
        const norm0 = Math.max(0, w0 / sum);
        const norm1 = Math.max(0, w1 / sum);
        const norm2 = Math.max(0, w2 / sum);
        const norm3 = Math.max(0, w3 / sum);

        skinWeightAttr.setXYZW(i, norm0, norm1, norm2, norm3);
        affectedVerticesCount++;
        modified = true;
      }
    }

    if (modified) {
      skinWeightAttr.needsUpdate = true;
      calibratedMeshesCount++;
    }
  });

  return { calibratedMeshesCount, affectedVerticesCount };
}

// ============================================================================
// DYNAMIC JOINT VERTEX WEIGHT INTERPOLATION & VOLUME PRESERVATION (ELBOWS & KNEES)
// Continuously recalculates vertex weights and volumetric dilation during runtime
// animations as the joint angle changes, preventing LBS pinching & cross-section collapse.
// ============================================================================

export interface DynamicJointInterpolationOptions {
  preserveElbows?: boolean;
  preserveKnees?: boolean;
  volumeCompensationFactor?: number; // 0.0 to 1.0, default 0.85
  flexionThresholdRad?: number;      // Minimum radians before dynamic interpolation engages (default ~0.08 rad)
}

interface DynamicJointVertexData {
  vertexIndex: number;
  proxSlot: number;
  distSlot: number;
  baseProxWeight: number;
  baseDistWeight: number;
  totalJointWeight: number;
  baseRatio: number;
  otherSlots: { slot: number; weight: number }[];
}

interface DynamicJointBinding {
  type: 'elbow' | 'knee';
  name: string;
  proximalBone: THREE.Bone;
  distalBone: THREE.Bone;
  vertices: DynamicJointVertexData[];
}

interface SkinnedMeshJointCache {
  bindings: DynamicJointBinding[];
  initialized: boolean;
}

const _vProx = new THREE.Vector3();
const _vDist = new THREE.Vector3();

function initSkinnedMeshJointCache(
  skinnedMesh: THREE.SkinnedMesh,
  options?: DynamicJointInterpolationOptions
): SkinnedMeshJointCache {
  const { preserveElbows = true, preserveKnees = true } = options || {};

  const skeleton = skinnedMesh.skeleton;
  const geometry = skinnedMesh.geometry;
  if (!skeleton || !skeleton.bones || !geometry || !geometry.attributes?.skinIndex || !geometry.attributes?.skinWeight) {
    return { bindings: [], initialized: true };
  }

  const bones = skeleton.bones;
  const skinIndexAttr = geometry.attributes?.skinIndex;
  const skinWeightAttr = geometry.attributes?.skinWeight;
  const count = skinWeightAttr.count;

  const findBone = (patterns: string[]): { bone: THREE.Bone; index: number } | null => {
    for (let idx = 0; idx < bones.length; idx++) {
      const name = (bones[idx].name || '').toLowerCase();
      if (patterns.some((p) => name.includes(p.toLowerCase()))) {
        return { bone: bones[idx], index: idx };
      }
    }
    return null;
  };

  const rawJoints: { name: string; type: 'elbow' | 'knee'; prox: { bone: THREE.Bone; index: number } | null; dist: { bone: THREE.Bone; index: number } | null }[] = [];

  if (preserveElbows) {
    rawJoints.push({
      name: 'Left Elbow',
      type: 'elbow',
      prox: findBone(['leftarm', 'arm.l', 'arm_l', 'upperarm.l', 'upperarm_l', 'shoulder.l', 'left_arm', 'leftupperarm']),
      dist: findBone(['leftforearm', 'forearm.l', 'forearm_l', 'lowerarm.l', 'lowerarm_l', 'left_forearm', 'leftlowerarm']),
    });
    rawJoints.push({
      name: 'Right Elbow',
      type: 'elbow',
      prox: findBone(['rightarm', 'arm.r', 'arm_r', 'upperarm.r', 'upperarm_r', 'shoulder.r', 'right_arm', 'rightupperarm']),
      dist: findBone(['rightforearm', 'forearm.r', 'forearm_r', 'lowerarm.r', 'lowerarm_r', 'right_forearm', 'rightlowerarm']),
    });
  }

  if (preserveKnees) {
    rawJoints.push({
      name: 'Left Knee',
      type: 'knee',
      prox: findBone(['leftupleg', 'upleg.l', 'upleg_l', 'thigh.l', 'thigh_l', 'femur.l', 'femur_l', 'left_thigh', 'leftthigh']),
      dist: findBone(['leftleg', 'leg.l', 'leg_l', 'shin.l', 'shin_l', 'calf.l', 'calf_l', 'tibia.l', 'tibia_l', 'left_leg', 'leftshin']),
    });
    rawJoints.push({
      name: 'Right Knee',
      type: 'knee',
      prox: findBone(['rightupleg', 'upleg.r', 'upleg_r', 'thigh.r', 'thigh_r', 'femur.r', 'femur_r', 'right_thigh', 'rightthigh']),
      dist: findBone(['rightleg', 'leg.r', 'leg_r', 'shin.r', 'shin_r', 'calf.r', 'calf_r', 'tibia.r', 'tibia_r', 'right_leg', 'rightshin']),
    });
  }

  const bindings: DynamicJointBinding[] = [];

  for (const j of rawJoints) {
    if (!j.prox || !j.dist) continue;
    const proxIdx = j.prox.index;
    const distIdx = j.dist.index;

    const vertices: DynamicJointVertexData[] = [];

    for (let i = 0; i < count; i++) {
      const i0 = (skinIndexAttr as any).getX(i);
      const i1 = (skinIndexAttr as any).getY(i);
      const i2 = (skinIndexAttr as any).getZ(i);
      const i3 = (skinIndexAttr as any).getW(i);

      const w0 = (skinWeightAttr as any).getX(i);
      const w1 = (skinWeightAttr as any).getY(i);
      const w2 = (skinWeightAttr as any).getZ(i);
      const w3 = (skinWeightAttr as any).getW(i);

      let proxSlot = -1;
      let distSlot = -1;
      let proxWeight = 0;
      let distWeight = 0;
      const otherSlots: { slot: number; weight: number }[] = [];

      const check = (slot: number, bIdx: number, w: number) => {
        if (bIdx === proxIdx) {
          proxSlot = slot;
          proxWeight = w;
        } else if (bIdx === distIdx) {
          distSlot = slot;
          distWeight = w;
        } else if (w > 0.001) {
          otherSlots.push({ slot, weight: w });
        }
      };

      check(0, i0, w0);
      check(1, i1, w1);
      check(2, i2, w2);
      check(3, i3, w3);

      const totalJoint = proxWeight + distWeight;
      if (totalJoint > 0.08 && proxSlot !== -1 && distSlot !== -1 && proxWeight > 0.02 && distWeight > 0.02) {
        vertices.push({
          vertexIndex: i,
          proxSlot,
          distSlot,
          baseProxWeight: proxWeight,
          baseDistWeight: distWeight,
          totalJointWeight: totalJoint,
          baseRatio: distWeight / totalJoint,
          otherSlots,
        });
      }
    }

    if (vertices.length > 0) {
      bindings.push({
        type: j.type,
        name: j.name,
        proximalBone: j.prox.bone,
        distalBone: j.dist.bone,
        vertices,
      });
    }
  }

  const cache = { bindings, initialized: true };
  (skinnedMesh.userData as any).__dynamicJointCache = cache;
  return cache;
}

/**
 * Dynamically interpolates vertex weights on GLTF SkinnedMesh joints in real-time
 * as bones rotate during animations. Applies Pose-Space non-linear volumetric dilation
 * at the inflection zones of elbows and knees to prevent LBS cross-section pinching.
 */
export function interpolateDynamicJointWeights(
  root: THREE.Object3D,
  options?: DynamicJointInterpolationOptions
): void {
  const {
    volumeCompensationFactor = 0.85,
    flexionThresholdRad = 0.08,
  } = options || {};

  root.traverse((child) => {
    if (!(child as THREE.SkinnedMesh).isSkinnedMesh) return;
    const skinnedMesh = child as THREE.SkinnedMesh;

    let cache: SkinnedMeshJointCache = (skinnedMesh.userData as any).__dynamicJointCache;
    if (!cache || !cache.initialized) {
      cache = initSkinnedMeshJointCache(skinnedMesh, options);
    }

    if (!cache.bindings || cache.bindings.length === 0) return;

    const geometry = skinnedMesh.geometry;
    if (!geometry || !geometry.attributes?.skinWeight) return;
    const skinWeightAttr = geometry.attributes?.skinWeight;

    let meshNeedsUpdate = false;

    for (const binding of cache.bindings) {
      // Calculate real-time angle between proximal and distal bones in world coordinates
      binding.proximalBone.getWorldDirection(_vProx);
      binding.distalBone.getWorldDirection(_vDist);

      const dot = Math.max(-1.0, Math.min(1.0, _vProx.dot(_vDist)));
      const flexionAngle = Math.acos(dot); // 0.0 (extended) to ~3.14 (fully folded)

      // Only perform dynamic interpolation if the joint is actively flexed past threshold
      if (flexionAngle < flexionThresholdRad) continue;

      // Normalized flexion progression (0.0 = straight arm/leg, 1.0 = deep ~135°+ acute flexion)
      const flexion = Math.min(1.0, flexionAngle / 2.35);

      // In Linear Blend Skinning, volume loss is maximum at ~90-130° flexion
      // Non-linear Hermite S-curve weight redistribution dynamically modulated by flexion:
      const dynFactor = flexion * volumeCompensationFactor;

      for (let k = 0; k < binding.vertices.length; k++) {
        const v = binding.vertices[k];

        // S-curve and Hermite volumetric profile
        const sCurve = 0.5 - 0.5 * Math.cos(Math.PI * v.baseRatio);
        const hermite = v.baseRatio * v.baseRatio * (3 - 2 * v.baseRatio);
        const targetRatio = sCurve * 0.5 + hermite * 0.5;

        // Dynamic interpolation between rest ratio and target volumetric curve
        const dynamicRatio = v.baseRatio * (1.0 - dynFactor * 0.65) + targetRatio * (dynFactor * 0.65);

        // Hypertrophic volume dilation factor counteracting the cross-sectional collapse
        const dilation = 1.0 + Math.sin(Math.PI * dynamicRatio) * (0.22 * dynFactor);

        const newProx = v.totalJointWeight * (1.0 - dynamicRatio) * dilation;
        const newDist = v.totalJointWeight * dynamicRatio * dilation;

        let total = newProx + newDist;
        for (let o = 0; o < v.otherSlots.length; o++) {
          total += v.otherSlots[o].weight;
        }

        const invTotal = 1.0 / Math.max(0.0001, total);
        const finalProx = newProx * invTotal;
        const finalDist = newDist * invTotal;

        // Write directly to component slots
        if (v.proxSlot === 0) (skinWeightAttr as any).setX(v.vertexIndex, finalProx);
        else if (v.proxSlot === 1) (skinWeightAttr as any).setY(v.vertexIndex, finalProx);
        else if (v.proxSlot === 2) (skinWeightAttr as any).setZ(v.vertexIndex, finalProx);
        else if (v.proxSlot === 3) (skinWeightAttr as any).setW(v.vertexIndex, finalProx);

        if (v.distSlot === 0) (skinWeightAttr as any).setX(v.vertexIndex, finalDist);
        else if (v.distSlot === 1) (skinWeightAttr as any).setY(v.vertexIndex, finalDist);
        else if (v.distSlot === 2) (skinWeightAttr as any).setZ(v.vertexIndex, finalDist);
        else if (v.distSlot === 3) (skinWeightAttr as any).setW(v.vertexIndex, finalDist);

        meshNeedsUpdate = true;
      }
    }

    if (meshNeedsUpdate) {
      skinWeightAttr.needsUpdate = true;
    }
  });
}

// ============================================================================
// MODEL POOLING & GPU VRAM RETENTION SYSTEM (Male & Female Variants via Draco)
// Keeps decompressed Draco GLTF models for Male & Female variants resident in
// GPU video memory to enable instant, zero-latency gender toggling without re-parsing.
// ============================================================================

export interface PooledModelAsset {
  gender: 'male' | 'female';
  url: string;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  isRecalibrated: boolean;
  cachedAt: number;
}

class AvatarModelPoolManager {
  private static instance: AvatarModelPoolManager | null = null;
  private pool: Map<string, PooledModelAsset> = new Map();
  private dracoLoader: DRACOLoader | null = null;
  private gltfLoader: GLTFLoader | null = null;
  private pendingLoads: Map<string, Promise<PooledModelAsset>> = new Map();

  private constructor() {
    if (typeof window !== 'undefined') {
      try {
        const draco = new DRACOLoader();
        draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
        draco.setDecoderConfig({ type: 'js' });
        this.dracoLoader = draco;

        const gltf = new GLTFLoader();
        gltf.setDRACOLoader(draco);
        this.gltfLoader = gltf;
      } catch (err) {
        console.warn('Draco loader init warning:', err);
      }
    }
  }

  public static getInstance(): AvatarModelPoolManager {
    if (!AvatarModelPoolManager.instance) {
      AvatarModelPoolManager.instance = new AvatarModelPoolManager();
    }
    return AvatarModelPoolManager.instance;
  }

  private getKey(gender: 'male' | 'female', url?: string): string {
    return `${gender}:${url || 'default'}`;
  }

  public has(gender: 'male' | 'female', url?: string): boolean {
    return this.pool.has(this.getKey(gender, url));
  }

  public get(gender: 'male' | 'female', url?: string): PooledModelAsset | undefined {
    return this.pool.get(this.getKey(gender, url));
  }

  public set(gender: 'male' | 'female', url: string, asset: PooledModelAsset): void {
    // Keep buffers resident in GPU video memory by configuring StaticDrawUsage and marking keepInVRAM
    asset.scene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry) {
          (mesh.geometry as any).keepInVRAM = true;
          const setUsage = (attr: any) => {
            if (attr) {
              if ('usage' in attr) attr.usage = THREE.StaticDrawUsage;
              if (attr.data && 'usage' in attr.data) attr.data.usage = THREE.StaticDrawUsage;
            }
          };
          setUsage(mesh.geometry.attributes?.position);
          setUsage(mesh.geometry.attributes?.normal);
          setUsage(mesh.geometry.attributes?.skinWeight);
          setUsage(mesh.geometry.attributes?.skinIndex);
        }
      }
    });

    this.pool.set(this.getKey(gender, url), asset);
  }

  public async preloadModel(gender: 'male' | 'female', url: string): Promise<PooledModelAsset | null> {
    const key = this.getKey(gender, url);
    if (this.pool.has(key)) {
      return this.pool.get(key)!;
    }
    if (this.pendingLoads.has(key)) {
      return this.pendingLoads.get(key)!;
    }
    if (!this.gltfLoader) return null;

    const promise = new Promise<PooledModelAsset>((resolve, reject) => {
      this.gltfLoader!.load(
        url,
        (gltf) => {
          const scene = gltf.scene;
          recalibrateJointSkinWeights(scene, {
            preserveElbowVolume: true,
            preserveKneeVolume: true,
            smoothingStrength: 0.999,
            curvaturePreservation: 0.999,
            transitionRadiusScale: 2.0,
          });

          const asset: PooledModelAsset = {
            gender,
            url,
            scene,
            animations: gltf.animations || [],
            isRecalibrated: true,
            cachedAt: Date.now(),
          };

          this.set(gender, url, asset);
          this.pendingLoads.delete(key);
          resolve(asset);
        },
        undefined,
        (error) => {
          this.pendingLoads.delete(key);
          reject(error);
        }
      );
    });

    this.pendingLoads.set(key, promise);
    return promise;
  }

  public preloadBothGenders(maleUrl?: string, femaleUrl?: string): void {
    if (maleUrl) {
      this.preloadModel('male', maleUrl).catch(() => {});
      try {
        useGLTF.preload(maleUrl, true);
      } catch {}
    }
    if (femaleUrl) {
      this.preloadModel('female', femaleUrl).catch(() => {});
      try {
        useGLTF.preload(femaleUrl, true);
      } catch {}
    }
  }

  public clear(): void {
    this.pool.forEach((item) => {
      item.scene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          if (mesh.material) {
            if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
            else mesh.material.dispose();
          }
        }
      });
    });
    this.pool.clear();
    this.pendingLoads.clear();
  }
}

export const avatarModelPool = AvatarModelPoolManager.getInstance();

// ============================================================================
// SINGLE GLTF MODEL INSTANCE (Resident in VRAM)
// ============================================================================
function SingleGLTFModelInstance({
  modelUrl,
  gender,
  isVisible,
  animationAsset,
  isPlaying,
  resolvedPace,
  currentPace,
  cameraViewFloat,
  activeMuscles,
  secondaryMuscles,
  highlightMode,
  effPrimary,
  effSecondary,
  hoveredMuscle,
  pulsingMuscle,
  onMuscleHover,
  onMuscleClick,
  isStretching = false,
  fatigueLevel = 0.0,
  isZoomedLOD = false,
  xRayMode = false,
}: {
  modelUrl: string;
  gender: 'male' | 'female';
  isVisible: boolean;
  animationAsset?: string;
  isPlaying: boolean;
  resolvedPace: number;
  currentPace: number;
  cameraViewFloat: number;
  activeMuscles: string[];
  secondaryMuscles: string[];
  highlightMode: MuscleHighlightMode;
  effPrimary: string;
  effSecondary: string;
  hoveredMuscle?: string | null;
  pulsingMuscle?: string | null;
  onMuscleHover?: (muscle: string | null) => void;
  onMuscleClick?: (muscle: string) => void;
   isStretching?: boolean;
  fatigueLevel?: number;
  isZoomedLOD?: boolean;
  xRayMode?: boolean;
}) {
  // useGLTF with 'true' enables DRACOLoader automatically via @react-three/drei
  const gltf = useGLTF(modelUrl, true);
  const groupRef = useRef<THREE.Group>(null);
  const shaderMaterialsRef = useRef<MuscleHighlightShaderMaterial[]>([]);
  const sweatTimeRef = useRef(0);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const activeActionRef = useRef<THREE.AnimationAction | null>(null);

  // Clone scene once, recalibrate weights, and register into VRAM resident pool
  const clonedScene = useMemo(() => {
    const clone = gltf.scene.clone(true);
    recalibrateJointSkinWeights(clone, {
      preserveElbowVolume: true,
      preserveKneeVolume: true,
      smoothingStrength: 0.999,
      curvaturePreservation: 0.999,
      transitionRadiusScale: 2.0,
    });

    clone.traverse((child: any) => {
      if (child.isMesh && child.geometry?.morphAttributes?.position) {
        if (!child.morphTargetInfluences || child.morphTargetInfluences.length === 0) {
          child.updateMorphTargets();
        }
      }
    });

    avatarModelPool.set(gender, modelUrl, {
      gender,
      url: modelUrl,
      scene: clone,
      animations: gltf.animations || [],
      isRecalibrated: true,
      cachedAt: Date.now(),
    });

    return clone;
  }, [gltf.scene, gender, modelUrl]);

  // Animation Mixer
  useEffect(() => {
    if (!clonedScene || !gltf.animations || gltf.animations.length === 0) return;
    const mixer = new THREE.AnimationMixer(clonedScene);
    mixerRef.current = mixer;

    let clip = gltf.animations[0];
    if (animationAsset) {
      const found = gltf.animations.find((c) => c.name.toLowerCase().includes(animationAsset.toLowerCase()));
      if (found) clip = found;
    }

    const action = mixer.clipAction(clip);
    action.reset().fadeIn(0.4).play();
    activeActionRef.current = action;

    return () => {
      mixer.stopAllAction();
      mixerRef.current = null;
      activeActionRef.current = null;
    };
  }, [clonedScene, gltf.animations, animationAsset]);

  useEffect(() => {
    if (!mixerRef.current || !gltf.animations || gltf.animations.length === 0) return;
    let clip = gltf.animations[0];
    if (animationAsset) {
      const found = gltf.animations.find((c) => c.name.toLowerCase().includes(animationAsset.toLowerCase()));
      if (found) clip = found;
    }

    const newAction = mixerRef.current.clipAction(clip);
    if (activeActionRef.current && activeActionRef.current !== newAction) {
      newAction.reset();
      newAction.setEffectiveWeight(1.0);
      activeActionRef.current.crossFadeTo(newAction, 0.35, true);
      newAction.play();
      activeActionRef.current = newAction;
    } else if (!activeActionRef.current) {
      newAction.reset().fadeIn(0.3).play();
      activeActionRef.current = newAction;
    }
  }, [animationAsset, gltf.animations]);

  // Attach ShaderMaterials to matching muscle meshes
  useEffect(() => {
    if (!clonedScene) return;
    shaderMaterialsRef.current.forEach((m) => m.dispose());
    shaderMaterialsRef.current = [];

    clonedScene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const name = (mesh.name || '').toLowerCase();
        const isHover = Boolean(hoveredMuscle && (name.includes(hoveredMuscle.toLowerCase()) || isMuscleMatching(name, [hoveredMuscle])));
        const isPulse = Boolean(pulsingMuscle && (name.includes(pulsingMuscle.toLowerCase()) || isMuscleMatching(name, [pulsingMuscle])));
        const isPrim = isMuscleMatching(name, activeMuscles);
        const isSec = !isPrim && isMuscleMatching(name, secondaryMuscles);

        let shouldHighlight = false;
        let isPrimary = false;

        if (isHover || isPulse) {
          shouldHighlight = true;
          isPrimary = true;
        } else if (highlightMode === 'primary-only') {
          shouldHighlight = isPrim;
          isPrimary = true;
        } else if (highlightMode === 'secondary-only') {
          shouldHighlight = isSec;
          isPrimary = false;
        } else if (highlightMode === 'none') {
          shouldHighlight = false;
        } else {
          shouldHighlight = isPrim || isSec;
          isPrimary = isPrim;
        }

        if (shouldHighlight) {
          const shaderMat = new MuscleHighlightShaderMaterial({
            isPrimary,
            cameraView: cameraViewFloat,
            exercisePace: currentPace,
            uHighlightColorPrimary: effPrimary,
            uHighlightColorSecondary: effSecondary,
            fatigueLevel: fatigueLevel,
            lodFactor: isZoomedLOD ? 1.0 : 0.5,
            stretching: isStretching,
          });
          shaderMaterialsRef.current.push(shaderMat);
          mesh.material = shaderMat;
        } else {
          // Clean matte white material for non-highlighted body parts
          mesh.material = new THREE.MeshStandardMaterial({
            color: '#f8fafc',
            roughness: 0.85,
            metalness: 0.05,
          });
        }
      }
    });

    return () => {
      shaderMaterialsRef.current.forEach((m) => m.dispose());
      shaderMaterialsRef.current = [];
    };
  }, [clonedScene, activeMuscles, secondaryMuscles, highlightMode, hoveredMuscle, pulsingMuscle, cameraViewFloat, effPrimary, effSecondary, currentPace, isStretching, fatigueLevel, isZoomedLOD]);

  // Frame loop: update animations and pulse on the instance
  useFrame((state, delta) => {
    if (!isVisible) return;
    const time = state.clock.getElapsedTime();
    const cycle = (Math.sin(time * 2.2 * (isPlaying ? resolvedPace : 0)) + 1) / 2;

    if (mixerRef.current && isPlaying) {
      mixerRef.current.update(delta * resolvedPace);
      // Dynamically interpolate joint vertex weights based on live flexion angle to preserve volume
      interpolateDynamicJointWeights(clonedScene);
    }

    shaderMaterialsRef.current.forEach((mat) => {
      mat.updateTimeAndContraction(time, cycle, currentPace);
      mat.uniforms.uSweatIntensity.value = Math.min(1.0, sweatTimeRef.current * 0.05);
      mat.uniforms.uCameraView.value = cameraViewFloat;
      mat.uniforms.uFatigueLevel.value = fatigueLevel;
      mat.uniforms.uLODFactor.value = isZoomedLOD ? 1.0 : 0.5;
      mat.uniforms.uStretching.value = isStretching ? 1.0 : 0.0;
      mat.uniforms.uXRayMode.value = xRayMode ? 1.0 : 0.0;
      if (effPrimary) mat.setHighlightColorPrimary(effPrimary);
      if (effSecondary) mat.setHighlightColorSecondary(effSecondary);
    });

    if (isPlaying) {
      sweatTimeRef.current += delta;
    } else {
      sweatTimeRef.current = Math.max(0, sweatTimeRef.current - delta * 0.5);
    }

    if (groupRef.current && isPlaying && pulsingMuscle) {
      const pulse = 1 + Math.sin(time * 6 * resolvedPace) * 0.03;
      groupRef.current.scale.set(1, 1, 1).multiplyScalar(pulse);
    }
  });

  return (
    <>
      <AnatomicalFrustumCullingController sceneRef={groupRef} enabled={isVisible} />
      <primitive
        ref={groupRef}
        object={clonedScene}
        position={[0, -0.3, 0]}
        visible={isVisible}
        onPointerOver={(e: any) => {
          if (!isVisible) return;
          e.stopPropagation();
          if (e.object?.name && onMuscleHover) {
            onMuscleHover(e.object.name);
          }
        }}
        onPointerOut={(e: any) => {
          if (!isVisible) return;
          e.stopPropagation();
          if (onMuscleHover) onMuscleHover(null);
        }}
        onClick={(e: any) => {
          if (!isVisible) return;
          // Don't stop propagation here so markers can be added by the parent group
          if (e.object?.name && onMuscleClick) {
            onMuscleClick(e.object.name);
          }
        }}
      />
    </>
  );
}

// ============================================================================
// POOLED GLTF ANATOMICAL MODEL
// Hosts both Male and Female models simultaneously in GPU memory.
// Switching gender modifies visibility without unmounting or re-parsing geometry.
// ============================================================================
export function PooledGLTFAnatomicalModel({
  maleModelUrl,
  femaleModelUrl,
  modelUrl,
  activeGender = 'male',
  animationAsset,
  isPlaying = true,
  playbackSpeed = 1,
  exercisePace,
  cameraView = 'front',
  activeMuscles = [],
  secondaryMuscles = [],
  highlightMode = 'all',
  uHighlightColorPrimary,
  uHighlightColorSecondary,
  highlightColorPrimary,
  highlightColorSecondary,
  hoveredMuscle = null,
  pulsingMuscle = null,
  onMuscleHover,
  onMuscleClick,
  fatigueLevel = 0.0,
  isZoomedLOD = false,
  isStretching = false,
  markers = [],
  onAddMarker,
}: {
  maleModelUrl?: string;
  femaleModelUrl?: string;
  modelUrl?: string;
  activeGender: 'male' | 'female';
  animationAsset?: string;
  isPlaying?: boolean;
  playbackSpeed?: number;
  exercisePace?: number;
  cameraView?: 'front' | 'side' | 'detail' | 'back';
  activeMuscles?: string[];
  secondaryMuscles?: string[];
  highlightMode?: MuscleHighlightMode;
  uHighlightColorPrimary?: string;
  uHighlightColorSecondary?: string;
  highlightColorPrimary?: string;
  highlightColorSecondary?: string;
  hoveredMuscle?: string | null;
  pulsingMuscle?: string | null;
  onMuscleHover?: (muscle: string | null) => void;
  onMuscleClick?: (muscle: string) => void;
  isStretching?: boolean;
  markers?: any[];
  onAddMarker?: (pos: { x: number; y: number; z: number }, tag?: string) => void;
  fatigueLevel?: number;
  isZoomedLOD?: boolean;
}) {
  const resolvedMaleUrl = maleModelUrl || modelUrl;
  const resolvedFemaleUrl = femaleModelUrl || modelUrl;

  const cameraViewFloat = useMemo(() => {
    if (cameraView === 'side') return 1.0;
    if (cameraView === 'detail') return 2.0;
    if (cameraView === 'back') return 3.0;
    return 0.0;
  }, [cameraView]);

  const effPrimary = uHighlightColorPrimary || highlightColorPrimary || '#ff0033';
  const effSecondary = uHighlightColorSecondary || highlightColorSecondary || '#ff6a00';
  const resolvedPace = exercisePace ?? playbackSpeed ?? 1.0;
  const currentPace = isPlaying ? resolvedPace : 0.2;

  // Single shared URL fallback if male and female point to the same file
  const isSameUrl = Boolean(resolvedMaleUrl && resolvedFemaleUrl && resolvedMaleUrl === resolvedFemaleUrl);

  return (
    <group
      onClick={(e) => {
        // Stop propagation at the top level of the avatar to prevent triggering other UI elements
        e.stopPropagation();
        if (onAddMarker) {
          // Convert world intersection point to local coordinates relative to this group
          const localPoint = (e.currentTarget as any).worldToLocal(e.point.clone());
          const tag = (e.object as any).userData?.muscleTag || (e.object as any).name;
          onAddMarker({ x: localPoint.x, y: localPoint.y, z: localPoint.z }, tag);
        }
      }}
    >
      {/* Markers rendered for GLTF Pooled model */}
      {markers.map((m: any) => (
        <AnatomicalMarkerPoint key={m.id} marker={m} />
      ))}
      <group>
      {isSameUrl && resolvedMaleUrl ? (
        <SingleGLTFModelInstance
          modelUrl={resolvedMaleUrl}
          gender={activeGender}
          isVisible={true}
          animationAsset={animationAsset}
          isPlaying={isPlaying}
          resolvedPace={resolvedPace}
          currentPace={currentPace}
          cameraViewFloat={cameraViewFloat}
          activeMuscles={activeMuscles}
          secondaryMuscles={secondaryMuscles}
          highlightMode={highlightMode}
          effPrimary={effPrimary}
          effSecondary={effSecondary}
          hoveredMuscle={hoveredMuscle}
          pulsingMuscle={pulsingMuscle}
          onMuscleHover={onMuscleHover}
          onMuscleClick={onMuscleClick}
          isStretching={isStretching}
          fatigueLevel={fatigueLevel}
          isZoomedLOD={isZoomedLOD}
        />
      ) : (
        <>
          {resolvedMaleUrl && (
            <SingleGLTFModelInstance
              modelUrl={resolvedMaleUrl}
              gender="male"
              isVisible={activeGender === 'male'}
              animationAsset={animationAsset}
              isPlaying={isPlaying}
              resolvedPace={resolvedPace}
              currentPace={currentPace}
              cameraViewFloat={cameraViewFloat}
              activeMuscles={activeMuscles}
              secondaryMuscles={secondaryMuscles}
              highlightMode={highlightMode}
              effPrimary={effPrimary}
              effSecondary={effSecondary}
              hoveredMuscle={hoveredMuscle}
              pulsingMuscle={pulsingMuscle}
              onMuscleHover={onMuscleHover}
              onMuscleClick={onMuscleClick}
              isStretching={isStretching}
              fatigueLevel={fatigueLevel}
              isZoomedLOD={isZoomedLOD}
            />
          )}
          {resolvedFemaleUrl && (
            <SingleGLTFModelInstance
              modelUrl={resolvedFemaleUrl}
              gender="female"
              isVisible={activeGender === 'female'}
              animationAsset={animationAsset}
              isPlaying={isPlaying}
              resolvedPace={resolvedPace}
              currentPace={currentPace}
              cameraViewFloat={cameraViewFloat}
              activeMuscles={activeMuscles}
              secondaryMuscles={secondaryMuscles}
              highlightMode={highlightMode}
              effPrimary={effPrimary}
              effSecondary={effSecondary}
              hoveredMuscle={hoveredMuscle}
              pulsingMuscle={pulsingMuscle}
              onMuscleHover={onMuscleHover}
              onMuscleClick={onMuscleClick}
              isStretching={isStretching}
              fatigueLevel={fatigueLevel}
              isZoomedLOD={isZoomedLOD}
            />
          )}
        </>
      )}
    </group>
  </group>
  );
}

// Backward-compatible single-model wrapper
export function GLTFAnatomicalModel(props: any) {
  return (
    <PooledGLTFAnatomicalModel
      {...props}
      activeGender={props.gender || 'male'}
      modelUrl={props.modelUrl}
    />
  );
}

function getMarkerIconConfig(marker: any) {
  const icon = marker.icon || (marker.type === 'pain' ? 'alert' : marker.type === 'goal' ? 'star' : 'pin');
  switch (icon) {
    case 'star':
      return {
        Icon: Star,
        colorHex: '#fbbf24',
        borderClass: 'border-amber-300',
        bgClass: 'bg-amber-500/90 shadow-[0_0_12px_rgba(251,191,36,0.6)]',
        label: 'Meta',
      };
    case 'alert':
      return {
        Icon: AlertTriangle,
        colorHex: '#ef4444',
        borderClass: 'border-red-300',
        bgClass: 'bg-red-500/90 shadow-[0_0_12px_rgba(239,68,68,0.6)]',
        label: 'Alerta',
      };
    case 'drop':
      return {
        Icon: Droplets,
        colorHex: '#06b6d4',
        borderClass: 'border-cyan-300',
        bgClass: 'bg-cyan-500/90 shadow-[0_0_12px_rgba(6,182,212,0.6)]',
        label: 'Hidratação',
      };
    case 'target':
      return {
        Icon: Target,
        colorHex: '#10b981',
        borderClass: 'border-emerald-300',
        bgClass: 'bg-emerald-500/90 shadow-[0_0_12px_rgba(16,185,129,0.6)]',
        label: 'Alvo',
      };
    case 'heart':
      return {
        Icon: Heart,
        colorHex: '#ec4899',
        borderClass: 'border-pink-300',
        bgClass: 'bg-pink-500/90 shadow-[0_0_12px_rgba(236,72,153,0.6)]',
        label: 'Saúde',
      };
    case 'flame':
      return {
        Icon: Flame,
        colorHex: '#f97316',
        borderClass: 'border-orange-300',
        bgClass: 'bg-orange-500/90 shadow-[0_0_12px_rgba(249,115,22,0.6)]',
        label: 'Queima',
      };
    case 'dumbbell':
      return {
        Icon: Dumbbell,
        colorHex: '#8b5cf6',
        borderClass: 'border-purple-300',
        bgClass: 'bg-purple-500/90 shadow-[0_0_12px_rgba(139,92,246,0.6)]',
        label: 'Força',
      };
    case 'sparkles':
      return {
        Icon: Sparkles,
        colorHex: '#eab308',
        borderClass: 'border-yellow-300',
        bgClass: 'bg-yellow-500/90 shadow-[0_0_12px_rgba(234,179,8,0.6)]',
        label: 'Recuperação',
      };
    case 'pin':
    default:
      return {
        Icon: MapPin,
        colorHex: '#3b82f6',
        borderClass: 'border-blue-300',
        bgClass: 'bg-blue-500/90 shadow-[0_0_12px_rgba(59,130,246,0.6)]',
        label: 'Ponto',
      };
  }
}

function AnatomicalMarkerPoint({ marker }: { marker: any }) {
  const [hovered, setHovered] = useState(false);
  const groupRef = useRef<THREE.Group>(null);
  const scaleRef = useRef(0);
  const velocityRef = useRef(0);
  const config = getMarkerIconConfig(marker);
  const IconComp = config.Icon;

  // Real-time spring physics bounce animation on mount and hover
  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const clampedDelta = Math.min(delta, 0.05); // Cap delta for high frame rate stability
    const targetScale = hovered ? 1.15 : 1.0;
    const stiffness = 220;
    const damping = 14;

    const force = (targetScale - scaleRef.current) * stiffness;
    velocityRef.current = (velocityRef.current + force * clampedDelta) * Math.exp(-damping * clampedDelta);
    scaleRef.current += velocityRef.current * clampedDelta;

    const currentScale = Math.max(0, scaleRef.current);
    groupRef.current.scale.set(currentScale, currentScale, currentScale);
  });

  return (
    <group ref={groupRef} position={[marker.position.x, marker.position.y, marker.position.z]} scale={[0, 0, 0]}>
      {/* 3D Core Anchor Sphere on Surface */}
      <mesh castShadow>
        <sphereGeometry args={[0.016, 16, 16]} />
        <meshStandardMaterial 
          color={config.colorHex} 
          emissive={config.colorHex}
          emissiveIntensity={1.3}
          toneMapped={false}
        />
      </mesh>

      {/* Outer Pulsing Halo */}
      <mesh scale={[1.6, 1.6, 1.6]}>
        <sphereGeometry args={[0.016, 16, 16]} />
        <meshBasicMaterial 
          color={config.colorHex}
          transparent
          opacity={0.3}
        />
      </mesh>

      {/* Floating 3D Icon Overlay projected directly above the avatar mesh point */}
      <Html
        position={[0, 0.045, 0]}
        center
        distanceFactor={2.4}
        style={{ pointerEvents: 'auto' }}
      >
        <div 
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          className="flex flex-col items-center group cursor-pointer select-none transition-all duration-200"
        >
          {/* Circular Badge with Selected Icon */}
          <div 
            className={`w-7 h-7 rounded-full flex items-center justify-center border-2 backdrop-blur-md transition-all shadow-md ${config.bgClass} ${config.borderClass}`}
          >
            <IconComp className="w-3.5 h-3.5 text-white fill-current drop-shadow-sm" />
          </div>

          {/* Marker Label / Tooltip */}
          {marker.label && (
            <div className={`mt-1 px-2 py-0.5 rounded-full text-[9px] font-bold tracking-tight whitespace-nowrap shadow-lg border transition-all duration-200 pointer-events-none ${
              hovered 
                ? 'opacity-100 scale-105 bg-slate-900/95 text-white border-white/30 backdrop-blur-md'
                : 'opacity-90 bg-slate-900/80 text-slate-100 border-white/10 backdrop-blur-sm'
            }`}>
              {marker.label}
            </div>
          )}
        </div>
      </Html>
    </group>
  );
}

// ============================================================================
// PROCEDURAL FINISHED HUMAN FEATURES, HAIR, WORKOUT APPAREL, HANDS & SNEAKERS
// Zero external asset dependencies (100% procedural PBR geometries & textures)
// ============================================================================

function createTaperedTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  radialSegments: number,
  radiusFn: (t: number, angle: number) => number
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pt = new THREE.Vector3();
  const nVec = new THREE.Vector3();
  const bVec = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, pt);
    nVec.copy(frames.normals[i]);
    bVec.copy(frames.binormals[i]);

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const angle = u * Math.PI * 2;
      const r = Math.max(0.0002, radiusFn(t, angle));
      const sinA = Math.sin(angle);
      const cosA = -Math.cos(angle);
      v.copy(pt).addScaledVector(nVec, r * cosA).addScaledVector(bVec, r * sinA);
      positions.push(v.x, v.y, v.z);
      uvs.push(u, t);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = (i + 1) * (radialSegments + 1) + j;
      const c = (i + 1) * (radialSegments + 1) + (j + 1);
      const d = i * (radialSegments + 1) + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setIndex(indices);
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

function getRefinedHeadRadii(yNorm: number, sinTheta: number, cosTheta: number, isFemale: boolean) {
  let rx = isFemale ? 0.112 : 0.118;
  const ry = isFemale ? 0.150 : 0.154;
  let rz = isFemale ? 0.132 : 0.138;

  if (yNorm < 0) {
    // Graceful jawline taper into soft rounded chin
    const jawDrop = -yNorm;
    const jawFactor = isFemale
      ? Math.max(0.56, 1.0 - Math.pow(jawDrop, 1.28) * 0.44)
      : Math.max(0.64, 1.0 - Math.pow(jawDrop, 1.45) * 0.36);
    rx *= jawFactor;
    rz *= Math.max(0.68, 1.0 - Math.pow(jawDrop, 1.3) * 0.30);

    // Subtle mandibular corner definition for healthy human silhouette
    if (yNorm > -0.58 && yNorm < -0.18 && Math.abs(cosTheta) > 0.55) {
      const gonial = Math.sin(((yNorm + 0.58) / 0.40) * Math.PI) * (isFemale ? 0.018 : 0.042);
      rx *= 1.0 + gonial;
    }
    // Soft chin projection forward
    if (yNorm < -0.58 && sinTheta > 0.55) {
      const chin = Math.sin(Math.min(1, (-yNorm - 0.58) / 0.34) * Math.PI) * Math.pow(sinTheta, 2);
      rz *= 1.0 + chin * (isFemale ? 0.055 : 0.072);
    }
  } else {
    // Balanced cranial dome
    const parietal = 1.0 + Math.sin(yNorm * Math.PI * 0.5) * 0.048;
    rx *= parietal;
    rz *= parietal;
  }

  // Subtle sculpted cheekbones (zygomatic arch) & brow plane
  if (sinTheta > 0.15) {
    const front = Math.pow(sinTheta, 1.4);
    if (yNorm > -0.26 && yNorm < 0.06) {
      const cheek = Math.sin(((yNorm + 0.26) / 0.32) * Math.PI) * Math.sin(Math.abs(cosTheta) * Math.PI);
      rx *= 1.0 + cheek * front * (isFemale ? 0.048 : 0.036);
      rz *= 1.0 + cheek * front * 0.022;
    }
    // Gentle brow ridge & subtle orbital softening so eyes sit naturally inside the face
    if (yNorm > 0.20 && yNorm < 0.40) {
      const brow = Math.sin(((yNorm - 0.20) / 0.20) * Math.PI) * front;
      rz *= 1.0 + brow * (isFemale ? 0.012 : 0.026);
    }
    if (yNorm > -0.02 && yNorm < 0.22 && Math.abs(cosTheta) > 0.16 && Math.abs(cosTheta) < 0.56) {
      const orbit = Math.sin(((yNorm + 0.02) / 0.24) * Math.PI) * front;
      rz *= 1.0 - orbit * 0.028;
    }
    // Clean facial plane softening across lower face
    if (yNorm < 0.16 && yNorm > -0.58) {
      rz *= 0.965;
    }
  }

  return { rx, ry, rz };
}

function getSculptedHeadSurfaceZ(x: number, y: number, isFemale = false): number {
  const ry = isFemale ? 0.150 : 0.154;
  const yNorm = THREE.MathUtils.clamp(y / ry, -0.98, 0.98);
  const sinPhi = Math.sqrt(Math.max(0.0001, 1 - yNorm * yNorm));
  // One refinement pass with approximate cosTheta so features hug the sculpted face seamlessly
  const approxRx = isFemale ? 0.112 : 0.118;
  const cosApprox = THREE.MathUtils.clamp(x / (approxRx * sinPhi), -0.99, 0.99);
  const sinApprox = Math.sqrt(Math.max(0, 1 - cosApprox * cosApprox));
  const { rx, rz } = getRefinedHeadRadii(yNorm, sinApprox, cosApprox, isFemale);
  const cosTheta = THREE.MathUtils.clamp(x / (rx * sinPhi), -0.99, 0.99);
  const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
  return rz * sinPhi * sinTheta;
}

function createRefinedPortraitHeadGeometry(isFemale: boolean, lodScale = 1.0): THREE.BufferGeometry {
  const uSegs = Math.max(28, Math.round(44 * Math.max(0.6, lodScale)));
  const vSegs = Math.max(24, Math.round(36 * Math.max(0.6, lodScale)));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= vSegs; i++) {
    const v = i / vSegs;
    const phi = v * Math.PI;
    const yNorm = Math.cos(phi);
    const sinPhi = Math.sin(phi);
    for (let j = 0; j <= uSegs; j++) {
      const u = j / uSegs;
      const theta = u * Math.PI * 2; // 0 = +X, PI/2 = +Z (front)
      const cosTheta = Math.cos(theta);
      const sinTheta = Math.sin(theta);
      const { rx, ry, rz } = getRefinedHeadRadii(yNorm, sinTheta, cosTheta, isFemale);
      positions.push(rx * sinPhi * cosTheta, ry * yNorm, rz * sinPhi * sinTheta);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < vSegs; i++) {
    for (let j = 0; j < uSegs; j++) {
      const a = i * (uSegs + 1) + j;
      const b = (i + 1) * (uSegs + 1) + j;
      const c = (i + 1) * (uSegs + 1) + (j + 1);
      const d = i * (uSegs + 1) + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setIndex(indices);
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

function createFacialSkinTexture(baseHex: string, isFemale: boolean): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  try {
    const w = 256;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);

    // Note: In our UV mapping, u = 0.25 is straight front (+Z), v = 0 is top (crown) -> y = 0, v = 1 is chin -> y = h
    const drawRadial = (cx: number, cy: number, r: number, color: string) => {
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const frontX = w * 0.25;
    // Soft natural healthy blush across cheeks
    const blushColor = isFemale ? 'rgba(218, 122, 114, 0.22)' : 'rgba(202, 118, 108, 0.13)';
    drawRadial(frontX - 21, h * 0.56, 17, blushColor);
    drawRadial(frontX + 21, h * 0.56, 17, blushColor);
    // Gentle warm glow on nose bridge & forehead center
    drawRadial(frontX, h * 0.50, 14, 'rgba(255, 224, 200, 0.12)');
    drawRadial(frontX, h * 0.36, 20, 'rgba(255, 232, 214, 0.10)');
    // Subtle soft ambient darkening around eye sockets & under chin for portrait depth
    drawRadial(frontX - 11, h * 0.48, 11, 'rgba(58, 30, 22, 0.14)');
    drawRadial(frontX + 11, h * 0.48, 11, 'rgba(58, 30, 22, 0.14)');
    drawRadial(frontX, h * 0.67, 13, 'rgba(55, 28, 20, 0.12)');
    // Subtle warm neck/jaw transition shadow so chin defines clearly
    const jawGrad = ctx.createLinearGradient(0, h * 0.72, 0, h * 0.96);
    jawGrad.addColorStop(0, 'rgba(0,0,0,0)');
    jawGrad.addColorStop(1, 'rgba(42, 24, 18, 0.22)');
    ctx.fillStyle = jawGrad;
    ctx.fillRect(0, h * 0.72, w, h * 0.28);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

function createHairTextures(baseHex: string): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} | null {
  if (typeof document === 'undefined') return null;
  try {
    const size = 256;
    const cCanvas = document.createElement('canvas');
    cCanvas.width = size;
    cCanvas.height = size;
    const cCtx = cCanvas.getContext('2d');

    const bCanvas = document.createElement('canvas');
    bCanvas.width = size;
    bCanvas.height = size;
    const bCtx = bCanvas.getContext('2d');
    if (!cCtx || !bCtx) return null;

    cCtx.fillStyle = baseHex;
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Layered directional hair strands with gentle tonal richness
    for (let x = 0; x < size; x += 2) {
      const n = Math.sin(x * 0.42) * 0.5 + Math.cos(x * 1.13) * 0.35 + Math.sin(x * 2.7) * 0.15;
      const light = Math.max(0, n);
      const dark = Math.max(0, -n);
      cCtx.fillStyle = light > 0
        ? `rgba(142, 108, 86, ${(light * 0.19).toFixed(3)})`
        : `rgba(10, 6, 4, ${(dark * 0.24).toFixed(3)})`;
      cCtx.fillRect(x, 0, 2, size);

      const bv = Math.round(128 + n * 70);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, 0, 2, size);
    }

    const map = new THREE.CanvasTexture(cCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3, 1.5);
    map.needsUpdate = true;

    const bumpMap = new THREE.CanvasTexture(bCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(3, 1.5);
    bumpMap.needsUpdate = true;

    return { map, bumpMap };
  } catch {
    return null;
  }
}

function createAthleticFabricTextures(baseHex: string): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} | null {
  if (typeof document === 'undefined') return null;
  try {
    const size = 256;
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = size;
    colorCanvas.height = size;
    const cCtx = colorCanvas.getContext('2d');

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d');

    if (!cCtx || !bCtx) return null;

    cCtx.fillStyle = baseHex;
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Fine breathable athletic performance dry-fit diagonal knit weave
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const checker = ((x + y) / 4) % 2 === 0;
        const stripe = x % 16 === 0;
        cCtx.fillStyle = stripe
          ? 'rgba(255,255,255,0.038)'
          : checker
            ? 'rgba(255,255,255,0.025)'
            : 'rgba(0,0,0,0.05)';
        cCtx.fillRect(x, y, 2, 2);
        bCtx.fillStyle = stripe ? '#aaaaaa' : checker ? '#969696' : '#686868';
        bCtx.fillRect(x, y, 2, 2);
      }
    }

    const map = new THREE.CanvasTexture(colorCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(7, 7);
    map.needsUpdate = true;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(7, 7);
    bumpMap.needsUpdate = true;

    return { map, bumpMap };
  } catch {
    return null;
  }
}

function createSculptedHairCapGeometry(isFemale: boolean, lodScale = 1.0): THREE.BufferGeometry {
  const uSegs = Math.max(28, Math.round(44 * Math.max(0.6, lodScale)));
  const vSegs = Math.max(22, Math.round(32 * Math.max(0.6, lodScale)));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= vSegs; i++) {
    const v = i / vSegs;
    for (let j = 0; j <= uSegs; j++) {
      const u = j / uSegs;
      const theta = u * Math.PI * 2; // 0 = +X, PI/2 = +Z (front)
      const sinTheta = Math.sin(theta);
      const cosTheta = Math.cos(theta);

      const frontWeight = Math.max(0, sinTheta);
      const backWeight = Math.max(0, -sinTheta);
      const sideWeight = Math.abs(cosTheta);

      // Natural asymmetrical hairline dip at temples + subtle side part wave
      const partWave = Math.sin(cosTheta * 3.2 - 0.55) * 0.045 * frontWeight;
      const maxPhiFront = (isFemale ? 0.90 : 0.86) + partWave;
      const maxPhiSide = isFemale ? 1.54 : 1.44;
      const maxPhiBack = isFemale ? 2.24 : 2.12;

      const maxPhi =
        maxPhiSide +
        frontWeight * frontWeight * (maxPhiFront - maxPhiSide) +
        backWeight * backWeight * (maxPhiBack - maxPhiSide) +
        sideWeight * 0.05;

      const phi = v * maxPhi;
      const yNorm = Math.cos(phi);
      const sinPhi = Math.sin(phi);

      const { rx, ry, rz } = getRefinedHeadRadii(yNorm, sinTheta, cosTheta, isFemale);

      // Smooth tapered thickness near hairline edge + natural crown volume & layered strand ridges
      const edgeTaper = Math.sin(Math.min(1, (1 - v) / 0.16) * Math.PI * 0.5);
      const topLift = yNorm > 0.22 ? (isFemale ? 0.018 : 0.022) * Math.pow(yNorm, 0.72) : 0;
      const partOffset = Math.exp(-Math.pow((cosTheta + 0.30) * 5.2, 2)) * frontWeight * Math.max(0, yNorm - 0.35);
      const strandWave =
        (Math.sin(theta * 18.0 + v * 5.0) * 0.0022 + Math.cos(theta * 9.0 - v * 3.0) * 0.0018) *
        edgeTaper;
      const radialThick =
        (isFemale ? 0.015 : 0.014) * edgeTaper + 0.0045 + strandWave - partOffset * 0.009;

      const x = (rx + radialThick * 0.88) * sinPhi * cosTheta;
      const y = (ry + radialThick * 0.85 + topLift) * yNorm;
      const z = (rz + radialThick) * sinPhi * sinTheta;

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < vSegs; i++) {
    for (let j = 0; j < uSegs; j++) {
      const a = i * (uSegs + 1) + j;
      const b = (i + 1) * (uSegs + 1) + j;
      const c = (i + 1) * (uSegs + 1) + (j + 1);
      const d = i * (uSegs + 1) + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setIndex(indices);
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

function AvatarFaceAndHair({
  isFemale,
  skinMaterial,
  skinColor,
  positiveFeedback = false,
  motivationalSmile = 0,
  lodScale = 1,
}: {
  isFemale: boolean;
  skinMaterial: THREE.Material;
  skinColor: string;
  positiveFeedback?: boolean;
  motivationalSmile?: number;
  lodScale?: number;
}) {
  const hairColor = isFemale ? '#4d3324' : '#3a271d';
  const smileBoost = Math.max(positiveFeedback ? 1 : 0, motivationalSmile || 0);

  const hairTex = useMemo(() => createHairTextures(hairColor), [hairColor]);

  const materials = useMemo(() => {
    const lipBase = new THREE.Color(skinColor).lerp(
      new THREE.Color(isFemale ? '#c86e6c' : '#b57268'),
      isFemale ? 0.56 : 0.42
    );
    const lipUpperCol = lipBase.clone().multiplyScalar(0.90);
    const earInnerCol = new THREE.Color(skinColor).multiplyScalar(0.78);
    const nostrilCol = new THREE.Color(skinColor).multiplyScalar(0.45);
    const lidCol = new THREE.Color(skinColor).multiplyScalar(0.92);

    return {
      hair: new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: hairTex?.map ?? null,
        bumpMap: hairTex?.bumpMap ?? null,
        bumpScale: 0.0032,
        roughness: 0.52,
        metalness: 0.04,
        sheen: 0.85,
        sheenColor: new THREE.Color('#9c7860'),
        sheenRoughness: 0.42,
        side: THREE.DoubleSide,
      }),
      brow: new THREE.MeshStandardMaterial({
        color: isFemale ? '#3b261b' : '#2d1e16',
        roughness: 0.86,
      }),
      sclera: new THREE.MeshPhysicalMaterial({
        color: '#f3f1ed',
        roughness: 0.16,
        metalness: 0.0,
        clearcoat: 0.55,
        clearcoatRoughness: 0.12,
      }),
      limbal: new THREE.MeshStandardMaterial({
        color: isFemale ? '#241710' : '#1b110c',
        roughness: 0.25,
      }),
      iris: new THREE.MeshPhysicalMaterial({
        color: isFemale ? '#5a3a26' : '#422a1b',
        roughness: 0.14,
        metalness: 0.02,
        clearcoat: 0.85,
        clearcoatRoughness: 0.08,
      }),
      pupil: new THREE.MeshBasicMaterial({ color: '#090b10' }),
      catchlight: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      lash: new THREE.MeshStandardMaterial({ color: '#18110e', roughness: 0.82 }),
      eyelid: new THREE.MeshPhysicalMaterial({
        color: lidCol,
        roughness: 0.62,
        metalness: 0.0,
      }),
      upperLip: new THREE.MeshPhysicalMaterial({
        color: lipUpperCol,
        roughness: isFemale ? 0.36 : 0.50,
        metalness: 0.0,
        clearcoat: isFemale ? 0.18 : 0.04,
      }),
      lips: new THREE.MeshPhysicalMaterial({
        color: lipBase,
        roughness: isFemale ? 0.32 : 0.46,
        metalness: 0.0,
        clearcoat: isFemale ? 0.24 : 0.06,
      }),
      mouthLine: new THREE.MeshStandardMaterial({
        color: new THREE.Color(skinColor).lerp(new THREE.Color('#4a201d'), 0.72),
        roughness: 0.82,
      }),
      earInner: new THREE.MeshStandardMaterial({ color: earInnerCol, roughness: 0.72 }),
      nostril: new THREE.MeshStandardMaterial({ color: nostrilCol, roughness: 0.88 }),
      hairTie: new THREE.MeshPhysicalMaterial({
        color: '#10b981',
        roughness: 0.72,
        metalness: 0.04,
        sheen: 0.35,
      }),
    };
  }, [hairTex, skinColor, isFemale]);

  const geos = useMemo(() => {
    const hairCap = createSculptedHairCapGeometry(isFemale, lodScale);

    // Gracefully tapered arched eyebrows (fuller inner, fine tapered outer tail)
    const createBrowGeo = (sign: number) => {
      const xIn = sign * 0.015;
      const xMid = sign * 0.039;
      const xOut = sign * 0.062;
      const yBase = isFemale ? 0.044 : 0.043;
      const arch = isFemale ? 0.011 : 0.006;
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(xIn, yBase, getSculptedHeadSurfaceZ(xIn, yBase, isFemale) + 0.0035),
        new THREE.Vector3(xMid, yBase + arch, getSculptedHeadSurfaceZ(xMid, yBase + arch, isFemale) + 0.0045),
        new THREE.Vector3(xOut, yBase - 0.0025, getSculptedHeadSurfaceZ(xOut, yBase - 0.0025, isFemale) + 0.0028),
      ]);
      return createTaperedTubeGeometry(c, 16, 8, (t) => {
        const base = isFemale ? 0.0048 : 0.0058;
        return base * (1.0 - Math.pow(t, 1.8) * 0.62) * (0.72 + Math.sin(t * Math.PI * 0.85) * 0.34);
      });
    };

    // Sculpted upper & lower eyelids cradling the eyes naturally
    const createLidGeo = (sign: number, isUpper: boolean) => {
      const yEye = 0.017;
      const xC = sign * 0.037;
      const yMid = isUpper ? yEye + 0.0085 : yEye - 0.0075;
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sign * 0.022, yEye + (isUpper ? 0.0005 : -0.001), getSculptedHeadSurfaceZ(sign * 0.022, yEye, isFemale) + 0.003),
        new THREE.Vector3(xC, yMid, getSculptedHeadSurfaceZ(xC, yMid, isFemale) + 0.0075),
        new THREE.Vector3(sign * 0.053, yEye + (isUpper ? 0.0005 : -0.001), getSculptedHeadSurfaceZ(sign * 0.053, yEye, isFemale) + 0.002),
      ]);
      return createTaperedTubeGeometry(c, 14, 8, (t) => {
        const thick = isUpper ? 0.0038 : 0.0026;
        return thick * Math.sin(t * Math.PI * 0.92 + 0.12);
      });
    };

    const createLashGeo = (sign: number) => {
      const yEye = 0.017;
      const xC = sign * 0.037;
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sign * 0.023, yEye + 0.002, getSculptedHeadSurfaceZ(sign * 0.023, yEye, isFemale) + 0.0042),
        new THREE.Vector3(xC, yEye + 0.0088, getSculptedHeadSurfaceZ(xC, yEye + 0.008, isFemale) + 0.0094),
        new THREE.Vector3(sign * 0.054, yEye + 0.0025, getSculptedHeadSurfaceZ(sign * 0.054, yEye, isFemale) + 0.0036),
      ]);
      return createTaperedTubeGeometry(c, 14, 6, (t) => {
        const w = isFemale ? 0.0026 : 0.0020;
        return w * (0.45 + Math.sin(t * Math.PI) * 0.72);
      });
    };

    // Smoothly tapered nose bridge (narrow at glabella, gently widening to sculpted tip)
    const zTop = getSculptedHeadSurfaceZ(0, 0.024, isFemale);
    const zTip = getSculptedHeadSurfaceZ(0, -0.024, isFemale) + 0.020;
    const noseBridge = createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.026, zTop + 0.001),
        new THREE.Vector3(0, 0.002, zTop + 0.011),
        new THREE.Vector3(0, -0.020, zTip - 0.005),
      ]),
      12,
      10,
      (t) => THREE.MathUtils.lerp(isFemale ? 0.0068 : 0.0080, isFemale ? 0.0102 : 0.0114, Math.pow(t, 0.9))
    );

    // Sculpted proportional lips with Cupid's bow & gentle tapered smile corners
    const smileLift = 0.0025 + smileBoost * 0.0065;
    const yMouth = -0.065;
    const halfW = isFemale ? 0.024 : 0.026;
    const zC = getSculptedHeadSurfaceZ(0, yMouth, isFemale);
    const zM = getSculptedHeadSurfaceZ(halfW * 0.42, yMouth, isFemale);
    const zEdge = getSculptedHeadSurfaceZ(halfW, yMouth, isFemale);

    const upperLip = createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-halfW, yMouth + smileLift, zEdge + 0.001),
        new THREE.Vector3(-halfW * 0.36, yMouth + 0.0058, zM + 0.0062),
        new THREE.Vector3(0, yMouth + 0.0036, zC + 0.0078),
        new THREE.Vector3(halfW * 0.36, yMouth + 0.0058, zM + 0.0062),
        new THREE.Vector3(halfW, yMouth + smileLift, zEdge + 0.001),
      ]),
      18,
      8,
      (t) => {
        const taper = Math.pow(Math.sin(t * Math.PI), 0.72);
        return (isFemale ? 0.0056 : 0.0050) * (0.28 + taper * 0.85);
      }
    );

    const lowerLip = createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-halfW * 0.90, yMouth + smileLift - 0.0012, zEdge + 0.0005),
        new THREE.Vector3(-halfW * 0.40, yMouth - 0.0046, zM + 0.0072),
        new THREE.Vector3(0, yMouth - 0.0054, zC + 0.0086),
        new THREE.Vector3(halfW * 0.40, yMouth - 0.0046, zM + 0.0072),
        new THREE.Vector3(halfW * 0.90, yMouth + smileLift - 0.0012, zEdge + 0.0005),
      ]),
      18,
      8,
      (t) => {
        const taper = Math.pow(Math.sin(t * Math.PI), 0.68);
        return (isFemale ? 0.0066 : 0.0058) * (0.25 + taper * 0.88);
      }
    );

    const mouthCrease = createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-halfW * 0.96, yMouth + smileLift + 0.0002, zEdge + 0.0018),
        new THREE.Vector3(0, yMouth - 0.0006, zC + 0.0092),
        new THREE.Vector3(halfW * 0.96, yMouth + smileLift + 0.0002, zEdge + 0.0018),
      ]),
      14,
      6,
      (t) => 0.0013 * Math.sin(t * Math.PI)
    );

    // Layered tapered hair locks for Male modern side-part athletic cut
    const maleLocks = [
      { pts: [[-0.072, 0.092, 0.062], [-0.045, 0.130, 0.094], [0.015, 0.136, 0.098], [0.064, 0.114, 0.072]], r: 0.024 },
      { pts: [[-0.056, 0.106, 0.036], [-0.012, 0.148, 0.072], [0.044, 0.138, 0.068], [0.082, 0.108, 0.040]], r: 0.022 },
      { pts: [[-0.038, 0.120, 0.004], [0.014, 0.156, 0.034], [0.068, 0.134, 0.028], [0.096, 0.098, 0.008]], r: 0.020 },
      { pts: [[-0.082, 0.082, 0.052], [-0.094, 0.106, 0.018], [-0.084, 0.102, -0.048]], r: 0.017 },
      { pts: [[0.036, 0.114, 0.086], [0.068, 0.106, 0.082], [0.084, 0.084, 0.062]], r: 0.015 },
    ].map((lock) =>
      createTaperedTubeGeometry(
        new THREE.CatmullRomCurve3(lock.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))),
        16,
        10,
        (t) => lock.r * (0.45 + Math.sin(t * Math.PI * 0.92 + 0.1) * 0.65)
      )
    );

    // Sculpted layered Female ponytail (3 flowing tapered strands clear of bench backrest)
    const femalePonyStrands = [
      { xOff: 0, zShift: 0, yEnd: -0.095, r: 0.034 },
      { xOff: -0.018, zShift: -0.008, yEnd: -0.072, r: 0.020 },
      { xOff: 0.018, zShift: -0.008, yEnd: -0.072, r: 0.020 },
    ].map((st) =>
      createTaperedTubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(st.xOff * 0.4, 0.094, -0.128),
          new THREE.Vector3(st.xOff * 0.85, 0.084, -0.182 + st.zShift),
          new THREE.Vector3(st.xOff * 1.15, 0.012, -0.218 + st.zShift),
          new THREE.Vector3(st.xOff * 0.55, st.yEnd, -0.206 + st.zShift),
        ]),
        18,
        12,
        (t) => st.r * (1.0 - Math.pow(t, 1.35) * 0.72) * (t < 0.15 ? 0.8 + t * 1.3 : 1.0)
      )
    );

    // Soft layered female front framing locks (swept side part framing temples & cheekbones)
    const femaleFrontLocks = [
      { pts: [[-0.026, 0.132, 0.084], [-0.068, 0.104, 0.088], [-0.094, 0.048, 0.064], [-0.092, -0.008, 0.044]], r: 0.016 },
      { pts: [[-0.020, 0.134, 0.086], [0.034, 0.118, 0.096], [0.078, 0.082, 0.082], [0.094, 0.022, 0.056]], r: 0.017 },
      { pts: [[0.032, 0.124, 0.074], [0.076, 0.092, 0.068], [0.096, 0.036, 0.048], [0.092, -0.012, 0.036]], r: 0.014 },
    ].map((lock) =>
      createTaperedTubeGeometry(
        new THREE.CatmullRomCurve3(lock.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))),
        14,
        10,
        (t) => lock.r * (0.35 + Math.sin(t * Math.PI) * 0.72)
      )
    );

    return {
      hairCap,
      browL: createBrowGeo(-1),
      browR: createBrowGeo(1),
      upperLidL: createLidGeo(-1, true),
      upperLidR: createLidGeo(1, true),
      lowerLidL: createLidGeo(-1, false),
      lowerLidR: createLidGeo(1, false),
      lashL: createLashGeo(-1),
      lashR: createLashGeo(1),
      noseBridge,
      upperLip,
      lowerLip,
      mouthCrease,
      maleLocks,
      femalePonyStrands,
      femaleFrontLocks,
    };
  }, [isFemale, lodScale, smileBoost]);

  useEffect(() => {
    return () => {
      hairTex?.map.dispose();
      hairTex?.bumpMap.dispose();
    };
  }, [hairTex]);

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [materials]);

  useEffect(() => {
    return () => {
      geos.hairCap.dispose();
      geos.browL.dispose();
      geos.browR.dispose();
      geos.upperLidL.dispose();
      geos.upperLidR.dispose();
      geos.lowerLidL.dispose();
      geos.lowerLidR.dispose();
      geos.lashL.dispose();
      geos.lashR.dispose();
      geos.noseBridge.dispose();
      geos.upperLip.dispose();
      geos.lowerLip.dispose();
      geos.mouthCrease.dispose();
      geos.maleLocks.forEach((g) => g.dispose());
      geos.femalePonyStrands.forEach((g) => g.dispose());
      geos.femaleFrontLocks.forEach((g) => g.dispose());
    };
  }, [geos]);

  const eyeX = isFemale ? 0.036 : 0.038;
  const eyeY = 0.017;
  const zEyeL = getSculptedHeadSurfaceZ(-eyeX, eyeY, isFemale);
  const zEyeR = getSculptedHeadSurfaceZ(eyeX, eyeY, isFemale);
  const zNoseTip = getSculptedHeadSurfaceZ(0, -0.024, isFemale) + 0.015;
  const earX = isFemale ? 0.109 : 0.114;

  return (
    <group position={[0, 0.12, 0.015]}>
      {/* Full Hair Cap with natural side part & tapered hairline */}
      <mesh geometry={geos.hairCap} material={materials.hair} castShadow receiveShadow />

      {!isFemale ? (
        <>
          {/* Layered Textured Male Athletic Side-Part Cut */}
          {geos.maleLocks.map((lockGeo, idx) => (
            <mesh key={idx} geometry={lockGeo} material={materials.hair} castShadow receiveShadow />
          ))}
          {/* Clean Tapered Sideburns framing ears */}
          <mesh material={materials.hair} position={[-0.107, 0.014, 0.020]} rotation={[0.10, 0.05, 0.08]} castShadow>
            <capsuleGeometry args={[0.0085, 0.034, 6, 8]} />
          </mesh>
          <mesh material={materials.hair} position={[0.107, 0.014, 0.020]} rotation={[0.10, -0.05, -0.08]} castShadow>
            <capsuleGeometry args={[0.0085, 0.034, 6, 8]} />
          </mesh>
        </>
      ) : (
        <>
          {/* Soft Matte Emerald Scrunchie Hair Tie & Layered 3-Strand High Ponytail */}
          <mesh material={materials.hairTie} position={[0, 0.094, -0.128]} rotation={[Math.PI / 2 - 0.32, 0, 0]} castShadow>
            <torusGeometry args={[0.034, 0.011, 12, 24]} />
          </mesh>
          {geos.femalePonyStrands.map((sg, idx) => (
            <mesh key={`pony-${idx}`} geometry={sg} material={materials.hair} castShadow receiveShadow />
          ))}
          {/* Soft Side-Parted Front Framing Locks */}
          {geos.femaleFrontLocks.map((fg, idx) => (
            <mesh key={`front-${idx}`} geometry={fg} material={materials.hair} castShadow receiveShadow />
          ))}
        </>
      )}

      {/* Left Eye (-X) nested seamlessly inside orbital recess */}
      <group position={[-eyeX, eyeY, zEyeL - 0.004]}>
        <mesh material={materials.sclera} scale={[1.15, 0.72, 0.56]}>
          <sphereGeometry args={[0.0150, 16, 14]} />
        </mesh>
        <mesh material={materials.limbal} position={[0, 0, 0.0068]} scale={[1, 1, 0.42]}>
          <sphereGeometry args={[0.0088, 14, 12]} />
        </mesh>
        <mesh material={materials.iris} position={[0, 0, 0.0078]} scale={[1, 1, 0.40]}>
          <sphereGeometry args={[0.0076, 14, 12]} />
        </mesh>
        <mesh material={materials.pupil} position={[0, 0, 0.0102]} scale={[1, 1, 0.28]}>
          <sphereGeometry args={[0.0041, 10, 10]} />
        </mesh>
        {/* Dual natural catchlights for life & expression */}
        <mesh material={materials.catchlight} position={[0.0028, 0.0028, 0.0118]}>
          <sphereGeometry args={[0.0016, 8, 8]} />
        </mesh>
        <mesh material={materials.catchlight} position={[-0.0022, -0.0022, 0.0114]}>
          <sphereGeometry args={[0.0008, 6, 6]} />
        </mesh>
      </group>
      <mesh geometry={geos.upperLidL} material={materials.eyelid} />
      <mesh geometry={geos.lowerLidL} material={materials.eyelid} />
      <mesh geometry={geos.lashL} material={materials.lash} />

      {/* Right Eye (+X) nested seamlessly inside orbital recess */}
      <group position={[eyeX, eyeY, zEyeR - 0.004]}>
        <mesh material={materials.sclera} scale={[1.15, 0.72, 0.56]}>
          <sphereGeometry args={[0.0150, 16, 14]} />
        </mesh>
        <mesh material={materials.limbal} position={[0, 0, 0.0068]} scale={[1, 1, 0.42]}>
          <sphereGeometry args={[0.0088, 14, 12]} />
        </mesh>
        <mesh material={materials.iris} position={[0, 0, 0.0078]} scale={[1, 1, 0.40]}>
          <sphereGeometry args={[0.0076, 14, 12]} />
        </mesh>
        <mesh material={materials.pupil} position={[0, 0, 0.0102]} scale={[1, 1, 0.28]}>
          <sphereGeometry args={[0.0041, 10, 10]} />
        </mesh>
        <mesh material={materials.catchlight} position={[0.0028, 0.0028, 0.0118]}>
          <sphereGeometry args={[0.0016, 8, 8]} />
        </mesh>
        <mesh material={materials.catchlight} position={[-0.0022, -0.0022, 0.0114]}>
          <sphereGeometry args={[0.0008, 6, 6]} />
        </mesh>
      </group>
      <mesh geometry={geos.upperLidR} material={materials.eyelid} />
      <mesh geometry={geos.lowerLidR} material={materials.eyelid} />
      <mesh geometry={geos.lashR} material={materials.lash} />

      {/* Tapered Arched Eyebrows */}
      <mesh geometry={geos.browL} material={materials.brow} />
      <mesh geometry={geos.browR} material={materials.brow} />

      {/* Sculpted Proportional Nose (tapered bridge, soft tip, alar wings & nostrils) */}
      <mesh geometry={geos.noseBridge} material={skinMaterial} castShadow />
      <mesh material={skinMaterial} position={[0, -0.023, zNoseTip]} scale={[0.92, 0.74, 0.90]} castShadow>
        <sphereGeometry args={[isFemale ? 0.0138 : 0.0150, 16, 14]} />
      </mesh>
      <mesh material={skinMaterial} position={[-0.011, -0.027, zNoseTip - 0.006]} scale={[0.85, 0.68, 0.85]}>
        <sphereGeometry args={[isFemale ? 0.0086 : 0.0094, 12, 10]} />
      </mesh>
      <mesh material={skinMaterial} position={[0.011, -0.027, zNoseTip - 0.006]} scale={[0.85, 0.68, 0.85]}>
        <sphereGeometry args={[isFemale ? 0.0086 : 0.0094, 12, 10]} />
      </mesh>
      <mesh material={materials.nostril} position={[-0.0072, -0.0305, zNoseTip - 0.003]} scale={[1.2, 0.50, 0.75]}>
        <sphereGeometry args={[0.0034, 8, 8]} />
      </mesh>
      <mesh material={materials.nostril} position={[0.0072, -0.0305, zNoseTip - 0.003]} scale={[1.2, 0.50, 0.75]}>
        <sphereGeometry args={[0.0034, 8, 8]} />
      </mesh>

      {/* Tapered Sculpted Lips with Cupid's Bow & Subtle Warm Smile */}
      <mesh geometry={geos.upperLip} material={materials.upperLip} />
      <mesh geometry={geos.lowerLip} material={materials.lips} />
      <mesh geometry={geos.mouthCrease} material={materials.mouthLine} />

      {/* Sculpted Proportional Ears (helix rim, inner concha, soft earlobe) */}
      <group position={[-earX, 0.004, -0.006]} rotation={[0.05, -0.18, 0.06]}>
        <mesh material={skinMaterial} scale={[0.38, 1.06, 0.70]} castShadow>
          <sphereGeometry args={[0.028, 14, 12]} />
        </mesh>
        <mesh material={materials.earInner} position={[-0.005, 0.001, 0.003]} scale={[0.24, 0.64, 0.42]}>
          <sphereGeometry args={[0.024, 10, 10]} />
        </mesh>
        <mesh material={skinMaterial} position={[0.001, -0.022, 0.003]} scale={[0.45, 0.52, 0.58]}>
          <sphereGeometry args={[0.015, 10, 8]} />
        </mesh>
      </group>
      <group position={[earX, 0.004, -0.006]} rotation={[0.05, 0.18, -0.06]}>
        <mesh material={skinMaterial} scale={[0.38, 1.06, 0.70]} castShadow>
          <sphereGeometry args={[0.028, 14, 12]} />
        </mesh>
        <mesh material={materials.earInner} position={[0.005, 0.001, 0.003]} scale={[0.24, 0.64, 0.42]}>
          <sphereGeometry args={[0.024, 10, 10]} />
        </mesh>
        <mesh material={skinMaterial} position={[-0.001, -0.022, 0.003]} scale={[0.45, 0.52, 0.58]}>
          <sphereGeometry args={[0.015, 10, 8]} />
        </mesh>
      </group>
    </group>
  );
}

function getTankTopPoint(u: number, v: number, isFemale: boolean, radialBias = 0): THREE.Vector3 {
  const height = isFemale ? 0.49 : 0.53;
  const theta = u * Math.PI * 2;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  // Sculpted athletic V-taper / hourglass torso contour (not boxy)
  const waistRx = (isFemale ? 0.116 : 0.136) + radialBias;
  const waistRz = (isFemale ? 0.094 : 0.106) + radialBias;
  const chestRx = (isFemale ? 0.156 : 0.184) + radialBias;
  const chestRz = (isFemale ? 0.122 : 0.138) + radialBias;
  const hipRx = (isFemale ? 0.148 : 0.156) + radialBias;
  const hipRz = (isFemale ? 0.112 : 0.118) + radialBias;

  let rx: number;
  let rz: number;
  if (v >= 0.34) {
    const t = (v - 0.34) / 0.66;
    const ease = t * t * (3 - 2 * t);
    rx = THREE.MathUtils.lerp(waistRx, chestRx, Math.pow(ease, 0.82));
    rz = THREE.MathUtils.lerp(waistRz, chestRz, Math.pow(ease, 0.82));
  } else {
    const t = 1 - v / 0.34;
    const ease = t * t * (3 - 2 * t);
    rx = THREE.MathUtils.lerp(waistRx, hipRx, ease);
    rz = THREE.MathUtils.lerp(waistRz, hipRz, ease);
  }

  // Natural curved scoop neckline (+Z), racer-inspired dip (-Z), curved armholes (±X)
  const frontScoop = Math.max(0, sinT) ** 2 * (isFemale ? 0.088 : 0.072);
  const backScoop = Math.max(0, -sinT) ** 2 * (isFemale ? 0.052 : 0.042);
  const armCutout = Math.abs(cosT) ** 2.2 * (isFemale ? 0.122 : 0.116);
  const maxYTop = height * 0.5 - frontScoop - backScoop - armCutout;
  const minYBot = -height * 0.5;

  const y = THREE.MathUtils.lerp(minYBot, maxYTop, v);
  const x = rx * cosT;
  let z = rz * sinT;

  // Sculpted anterior chest fullness & subtle lumbar hollow in back
  if (sinT > 0.15 && v > 0.42 && v < 0.90) {
    const pecBoost = Math.sin(((v - 0.42) / 0.48) * Math.PI) * sinT * (isFemale ? 0.026 : 0.022);
    z += pecBoost;
  }
  if (sinT < -0.2 && v > 0.18 && v < 0.56) {
    const lumbarHollow = Math.sin(((v - 0.18) / 0.38) * Math.PI) * (-sinT) * 0.012;
    z += lumbarHollow;
  }
  return new THREE.Vector3(x, y, z);
}

function createTankTopShellGeometry(isFemale: boolean, lodScale = 1.0): THREE.BufferGeometry {
  const uSegs = Math.max(28, Math.round(44 * Math.max(0.6, lodScale)));
  const vSegs = Math.max(22, Math.round(32 * Math.max(0.6, lodScale)));

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= vSegs; i++) {
    const v = i / vSegs;
    for (let j = 0; j <= uSegs; j++) {
      const u = j / uSegs;
      const p = getTankTopPoint(u, v, isFemale, 0);
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < vSegs; i++) {
    for (let j = 0; j < uSegs; j++) {
      const a = i * (uSegs + 1) + j;
      const b = (i + 1) * (uSegs + 1) + j;
      const c = (i + 1) * (uSegs + 1) + (j + 1);
      const d = i * (uSegs + 1) + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setIndex(indices);
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

function IntegratedHighlightZone({
  geometry,
  position,
  rotation = [0, 0, 0],
  scale = [1, 1, 1],
  color,
  isPrimary,
  isPlaying,
  playbackSpeed,
  muscleTag,
}: {
  geometry: THREE.BufferGeometry;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  color: string;
  isPrimary: boolean;
  isPlaying: boolean;
  playbackSpeed: number;
  muscleTag: string;
}) {
  const matRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((state) => {
    if (!matRef.current) return;
    const t = state.clock.getElapsedTime() * (isPlaying ? playbackSpeed : 0.4);
    const pulse = (Math.sin(t * (isPrimary ? 2.6 : 1.9)) + 1) / 2;
    matRef.current.emissiveIntensity = (isPrimary ? 0.48 : 0.34) + pulse * 0.24;
    matRef.current.opacity = (isPrimary ? 0.38 : 0.28) + pulse * 0.10;
  });

  return (
    <mesh
      geometry={geometry}
      position={position}
      rotation={rotation}
      scale={scale}
      userData={{ muscleTag }}
      renderOrder={2}
    >
      <meshStandardMaterial
        ref={matRef}
        color={color}
        emissive={color}
        emissiveIntensity={isPrimary ? 0.55 : 0.38}
        transparent
        opacity={isPrimary ? 0.42 : 0.32}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-1}
        polygonOffsetUnits={-2}
        roughness={0.48}
        metalness={0.04}
      />
    </mesh>
  );
}

function AvatarTankTop({
  isFemale,
  lodScale,
  chestActive,
  absActive,
  latActive,
  trapsActive,
  primaryColor,
  secondaryColor,
  isPlaying,
  playbackSpeed,
}: {
  isFemale: boolean;
  lodScale: number;
  chestActive: 'none' | 'primary' | 'secondary';
  absActive: 'none' | 'primary' | 'secondary';
  latActive: 'none' | 'primary' | 'secondary';
  trapsActive: 'none' | 'primary' | 'secondary';
  primaryColor: string;
  secondaryColor: string;
  isPlaying: boolean;
  playbackSpeed: number;
}) {
  const fabricTex = useMemo(() => createAthleticFabricTextures(isFemale ? '#2b3f58' : '#25374e'), [isFemale]);

  const mats = useMemo(() => {
    const body = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: fabricTex?.map ?? null,
      bumpMap: fabricTex?.bumpMap ?? null,
      bumpScale: 0.0022,
      roughness: 0.84,
      metalness: 0.03,
      sheen: 0.32,
      sheenColor: new THREE.Color('#64748b'),
      sheenRoughness: 0.72,
      side: THREE.DoubleSide,
    });
    const trim = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.68,
      metalness: 0.06,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: '#059669',
      emissiveIntensity: 0.14,
      roughness: 0.46,
      metalness: 0.10,
    });
    return { body, trim, accent };
  }, [fabricTex]);

  const geos = useMemo(() => {
    const shell = createTankTopShellGeometry(isFemale, lodScale);

    // Finished closed binding along the exact top neckline & armhole edge
    const edgePts: THREE.Vector3[] = [];
    for (let i = 0; i < 40; i++) {
      edgePts.push(getTankTopPoint(i / 40, 1.0, isFemale, 0.002));
    }
    const topBinding = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edgePts, true), 52, 0.0075, 8, true);

    // Surface-hugging bottom hem band & thin emerald stitch line
    const botPts: THREE.Vector3[] = [];
    const stitchPts: THREE.Vector3[] = [];
    for (let i = 0; i < 40; i++) {
      botPts.push(getTankTopPoint(i / 40, 0.0, isFemale, 0.002));
      stitchPts.push(getTankTopPoint(i / 40, 0.04, isFemale, 0.0038));
    }
    const hemBand = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(botPts, true), 48, 0.0085, 8, true);
    const hemStitch = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(stitchPts, true), 48, 0.0026, 6, true);

    // Surface-hugging curved lateral seam piping (replaces protruding boxes!)
    const makeSideSeam = (uPos: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 14; i++) {
        pts.push(getTankTopPoint(uPos, (i / 14) * 0.90, isFemale, 0.0032));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.0036, 6, false);
    };

    // Tailored sculpted shoulder straps arching naturally over trapezius slope (leaving deltoids fully exposed)
    const makeStrap = (sign: number) => {
      const sx = isFemale ? 0.104 : 0.122;
      const sz = isFemale ? 0.088 : 0.102;
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sign * (sx + 0.012), 0.184, sz),
        new THREE.Vector3(sign * sx, 0.252, 0.028),
        new THREE.Vector3(sign * (sx - 0.004), 0.256, -0.024),
        new THREE.Vector3(sign * (sx + 0.010), 0.194, -sz + 0.010),
      ]);
      return createTaperedTubeGeometry(c, 18, 10, () => (isFemale ? 0.018 : 0.023));
    };

    const pecOverlay = new THREE.SphereGeometry(isFemale ? 0.062 : 0.074, 20, 16);
    const absOverlay = new THREE.CapsuleGeometry(isFemale ? 0.056 : 0.066, isFemale ? 0.13 : 0.15, 10, 16);
    const latOverlay = new THREE.CapsuleGeometry(isFemale ? 0.052 : 0.062, isFemale ? 0.13 : 0.16, 10, 16);

    return {
      shell,
      topBinding,
      hemBand,
      hemStitch,
      sideSeamL: makeSideSeam(0.5),
      sideSeamR: makeSideSeam(0.0),
      strapL: makeStrap(-1),
      strapR: makeStrap(1),
      pecOverlay,
      absOverlay,
      latOverlay,
    };
  }, [isFemale, lodScale]);

  useEffect(() => {
    return () => {
      fabricTex?.map.dispose();
      fabricTex?.bumpMap.dispose();
    };
  }, [fabricTex]);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const chestZ = isFemale ? 0.118 : 0.132; const evo = React.useContext(MuscleHighlightContext).evolutionScales; const tankScaleX = 1 + (((evo?.peito ?? 1) - 1) * 0.55) + (((evo?.costas ?? 1) - 1) * 0.25) + (((evo?.core ?? 1) - 1) * 0.2); const tankScaleZ = 1 + (((evo?.peito ?? 1) - 1) * 0.7) + (((evo?.core ?? 1) - 1) * 0.3);
  const absZ = isFemale ? 0.102 : 0.114;
  const backZ = isFemale ? -0.106 : -0.118;

  return (
    <group position={[0, 0.255, 0]} scale={[tankScaleX, 1, tankScaleZ]}>
      {/* Main Fitted Dry-Fit Athletic Tank Top */}
      <mesh geometry={geos.shell} material={mats.body} castShadow receiveShadow />

      {/* Finished Neckline & Armhole Binding (viés) */}
      <mesh geometry={geos.topBinding} material={mats.trim} />

      {/* Tailored Ribbon Shoulder Straps (flattened cleanly for authentic fabric strap read) */}
      <mesh geometry={geos.strapL} material={mats.body} scale={[1, 0.56, 1.0]} castShadow />
      <mesh geometry={geos.strapR} material={mats.body} scale={[1, 0.56, 1.0]} castShadow />

      {/* Surface-hugging Bottom Hem Band & Emerald Stitch Line */}
      <mesh geometry={geos.hemBand} material={mats.trim} />
      <mesh geometry={geos.hemStitch} material={mats.accent} />

      {/* Surface-hugging Curved Lateral Accent Stripes */}
      <mesh geometry={geos.sideSeamL} material={mats.accent} />
      <mesh geometry={geos.sideSeamR} material={mats.accent} />

      {/* Subtle Minimalist Chest Micro-Badge */}
      <mesh
        material={mats.accent}
        position={[isFemale ? 0.060 : 0.072, 0.114, isFemale ? 0.130 : 0.144]}
        rotation={[-0.14, 0.24, 0]}
      >
        <capsuleGeometry args={[0.0032, 0.024, 4, 8]} />
      </mesh>

      {/* Integrated Fabric Muscle Highlights (clear & readable over clothing) */}
      {chestActive !== 'none' && (
        <>
          <IntegratedHighlightZone
            geometry={geos.pecOverlay}
            position={[isFemale ? -0.062 : -0.074, 0.095, chestZ]}
            scale={[1.14, 0.82, 0.38]}
            color={chestActive === 'primary' ? primaryColor : secondaryColor}
            isPrimary={chestActive === 'primary'}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            muscleTag="chest"
          />
          <IntegratedHighlightZone
            geometry={geos.pecOverlay}
            position={[isFemale ? 0.062 : 0.074, 0.095, chestZ]}
            scale={[1.14, 0.82, 0.38]}
            color={chestActive === 'primary' ? primaryColor : secondaryColor}
            isPrimary={chestActive === 'primary'}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            muscleTag="chest"
          />
        </>
      )}

      {absActive !== 'none' && (
        <IntegratedHighlightZone
          geometry={geos.absOverlay}
          position={[0, -0.075, absZ]}
          scale={[1.12, 0.90, 0.32]}
          color={absActive === 'primary' ? primaryColor : secondaryColor}
          isPrimary={absActive === 'primary'}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          muscleTag="abs"
        />
      )}

      {latActive !== 'none' && (
        <>
          <IntegratedHighlightZone
            geometry={geos.latOverlay}
            position={[isFemale ? -0.082 : -0.098, 0.04, backZ]}
            rotation={[0, 0, -0.22]}
            scale={[1.02, 0.92, 0.34]}
            color={latActive === 'primary' ? primaryColor : secondaryColor}
            isPrimary={latActive === 'primary'}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            muscleTag="lat"
          />
          <IntegratedHighlightZone
            geometry={geos.latOverlay}
            position={[isFemale ? 0.082 : 0.098, 0.04, backZ]}
            rotation={[0, 0, 0.22]}
            scale={[1.02, 0.92, 0.34]}
            color={latActive === 'primary' ? primaryColor : secondaryColor}
            isPrimary={latActive === 'primary'}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            muscleTag="lat"
          />
        </>
      )}

      {trapsActive !== 'none' && (
        <IntegratedHighlightZone
          geometry={geos.absOverlay}
          position={[0, 0.175, backZ + 0.012]}
          rotation={[0, 0, Math.PI / 2]}
          scale={[0.78, 0.82, 0.32]}
          color={trapsActive === 'primary' ? primaryColor : secondaryColor}
          isPrimary={trapsActive === 'primary'}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          muscleTag="trapezius"
        />
      )}
    </group>
  );
}

function AvatarShortsPelvis({
  isFemale,
  gluteActive,
  primaryColor,
  secondaryColor,
  isPlaying,
  playbackSpeed,
}: {
  isFemale: boolean;
  gluteActive: 'none' | 'primary' | 'secondary';
  primaryColor: string;
  secondaryColor: string;
  isPlaying: boolean;
  playbackSpeed: number;
}) {
  const fabricTex = useMemo(() => createAthleticFabricTextures('#1d2a3d'), []);

  const mats = useMemo(() => {
    return {
      shorts: new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: fabricTex?.map ?? null,
        bumpMap: fabricTex?.bumpMap ?? null,
        bumpScale: 0.0020,
        roughness: 0.82,
        metalness: 0.03,
        sheen: 0.26,
        sheenColor: new THREE.Color('#475569'),
        sheenRoughness: 0.78,
        side: THREE.DoubleSide,
      }),
      waistband: new THREE.MeshStandardMaterial({
        color: '#0b101b',
        roughness: 0.68,
        metalness: 0.06,
      }),
      accent: new THREE.MeshStandardMaterial({
        color: '#10b981',
        roughness: 0.45,
        metalness: 0.1,
      }),
      aglet: new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        roughness: 0.22,
        metalness: 0.85,
      }),
    };
  }, [fabricTex]);

  const rx = isFemale ? 0.166 : 0.164; const evo = React.useContext(MuscleHighlightContext).evolutionScales; const shortsScale = 1 + (((evo?.gluteos ?? 1) - 1) * 0.6) + (((evo?.pernas ?? 1) - 1) * 0.3);
  const rz = isFemale ? 0.124 : 0.126;

  const geos = useMemo(() => {
    const gluteOverlay = new THREE.SphereGeometry(isFemale ? 0.098 : 0.090, 18, 14);
    const frontZ = rz * 0.96;
    const cordL = createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.015, 0.078, frontZ),
        new THREE.Vector3(-0.020, 0.026, frontZ + 0.010),
        new THREE.Vector3(-0.022, -0.016, frontZ + 0.004),
      ]),
      10,
      6,
      () => 0.0038
    );
    const cordR = createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.015, 0.078, frontZ),
        new THREE.Vector3(0.020, 0.030, frontZ + 0.010),
        new THREE.Vector3(0.021, -0.010, frontZ + 0.004),
      ]),
      10,
      6,
      () => 0.0038
    );
    return { gluteOverlay, cordL, cordR };
  }, [isFemale, rz]);

  useEffect(() => {
    return () => {
      fabricTex?.map.dispose();
      fabricTex?.bumpMap.dispose();
    };
  }, [fabricTex]);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [mats, geos]);

  return (
    <group position={[0, 0.015, 0]} scale={[shortsScale, 1, shortsScale]}>
      {/* Tailored Pelvic Shorts Body enclosing waist, hips & glutes */}
      <mesh material={mats.shorts} scale={[rx, 0.125, rz]} position={[0, -0.012, -0.008]} castShadow receiveShadow>
        <sphereGeometry args={[1, 28, 22]} />
      </mesh>
      <mesh material={mats.shorts} position={[0, 0.026, 0]} scale={[1.0, 1.0, rz / rx]} castShadow receiveShadow>
        <cylinderGeometry args={[rx * 0.94, rx * 1.01, 0.132, 28]} />
      </mesh>
      {/* Structured Elastic Waistband + Thin Emerald Stitching */}
      <mesh material={mats.waistband} position={[0, 0.084, 0]} scale={[1.0, 1.0, rz / rx]}>
        <cylinderGeometry args={[rx * 0.96, rx * 0.96, 0.040, 28]} />
      </mesh>
      <mesh
        material={mats.accent}
        position={[0, 0.068, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[1.0, rz / rx, 1.0]}
      >
        <torusGeometry args={[rx * 0.968, 0.0028, 6, 36]} />
      </mesh>
      {/* Front Drawstring Cords + Metallic Aglets */}
      <mesh geometry={geos.cordL} material={mats.accent} />
      <mesh geometry={geos.cordR} material={mats.accent} />
      <mesh material={mats.aglet} position={[-0.022, -0.019, rz * 0.96 + 0.004]}>
        <cylinderGeometry args={[0.0042, 0.0038, 0.014, 8]} />
      </mesh>
      <mesh material={mats.aglet} position={[0.021, -0.013, rz * 0.96 + 0.004]}>
        <cylinderGeometry args={[0.0042, 0.0038, 0.014, 8]} />
      </mesh>

      {/* Integrated Glute Muscle Highlight Overlay */}
      {gluteActive !== 'none' && (
        <>
          <IntegratedHighlightZone
            geometry={geos.gluteOverlay}
            position={[isFemale ? -0.080 : -0.076, -0.02, isFemale ? -0.100 : -0.094]}
            scale={[0.98, 0.92, 0.54]}
            color={gluteActive === 'primary' ? primaryColor : secondaryColor}
            isPrimary={gluteActive === 'primary'}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            muscleTag="glute"
          />
          <IntegratedHighlightZone
            geometry={geos.gluteOverlay}
            position={[isFemale ? 0.080 : 0.076, -0.02, isFemale ? -0.100 : -0.094]}
            scale={[0.98, 0.92, 0.54]}
            color={gluteActive === 'primary' ? primaryColor : secondaryColor}
            isPrimary={gluteActive === 'primary'}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            muscleTag="glute"
          />
        </>
      )}
    </group>
  );
}

function AvatarShortsLegSleeve({
  isLeft,
  isFemale,
  quadActive,
  hamActive,
  primaryColor,
  secondaryColor,
  isPlaying,
  playbackSpeed,
}: {
  isLeft: boolean;
  isFemale: boolean;
  quadActive: 'none' | 'primary' | 'secondary';
  hamActive: 'none' | 'primary' | 'secondary';
  primaryColor: string;
  secondaryColor: string;
  isPlaying: boolean;
  playbackSpeed: number;
}) {
  const sign = isLeft ? -1 : 1;
  const topR = isFemale ? 0.102 : 0.104; const evo = React.useContext(MuscleHighlightContext).evolutionScales; const sleeveScale = 1 + (((evo?.pernas ?? 1) - 1) * 0.8);
  const botR = isFemale ? 0.084 : 0.086;

  const fabricTex = useMemo(() => createAthleticFabricTextures('#1d2a3d'), []);

  const mats = useMemo(() => {
    return {
      fabric: new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: fabricTex?.map ?? null,
        bumpMap: fabricTex?.bumpMap ?? null,
        bumpScale: 0.0020,
        roughness: 0.82,
        metalness: 0.03,
        sheen: 0.26,
        sheenColor: new THREE.Color('#475569'),
        sheenRoughness: 0.78,
        side: THREE.DoubleSide,
      }),
      hem: new THREE.MeshStandardMaterial({ color: '#0b101b', roughness: 0.68, metalness: 0.06 }),
      accent: new THREE.MeshStandardMaterial({ color: '#10b981', roughness: 0.45, metalness: 0.1 }),
    };
  }, [fabricTex]);

  const geos = useMemo(() => {
    const overlay = new THREE.CapsuleGeometry(isFemale ? 0.058 : 0.062, 0.13, 8, 14);
    const sideStripe = createTaperedTubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(sign * (topR + 0.002), 0.095, 0),
        new THREE.Vector3(sign * ((topR + botR) * 0.5 + 0.002), -0.015, 0),
        new THREE.Vector3(sign * (botR + 0.002), -0.118, 0),
      ]),
      10,
      6,
      () => 0.0038
    );
    return { overlay, sideStripe };
  }, [isFemale, sign, topR, botR]);

  useEffect(() => {
    return () => {
      fabricTex?.map.dispose();
      fabricTex?.bumpMap.dispose();
    };
  }, [fabricTex]);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
      geos.overlay.dispose();
      geos.sideStripe.dispose();
    };
  }, [mats, geos]);

  return (
    <group position={[0, -0.075, -0.004]} scale={[sleeveScale, 1, sleeveScale]}>
      {/* Smooth hip-joint cap sealing leg-to-pelvis bending seam in seated/squat poses */}
      <mesh material={mats.fabric} position={[0, 0.085, 0]} scale={[1.0, 0.80, 1.0]} castShadow receiveShadow>
        <sphereGeometry args={[topR, 22, 16]} />
      </mesh>
      {/* Articulated Thigh Short Sleeve */}
      <mesh material={mats.fabric} position={[0, -0.015, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[topR, botR, 0.23, 26]} />
      </mesh>
      {/* Reinforced Hem Cuff */}
      <mesh material={mats.hem} position={[0, -0.125, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[botR, 0.0085, 10, 28]} />
      </mesh>
      {/* Surface-hugging Outer Side Piping Stripe */}
      <mesh geometry={geos.sideStripe} material={mats.accent} />

      {/* Integrated Quadriceps Highlight over shorts sleeve */}
      {quadActive !== 'none' && (
        <IntegratedHighlightZone
          geometry={geos.overlay}
          position={[0, -0.02, botR * 0.84]}
          scale={[0.92, 1.0, 0.34]}
          color={quadActive === 'primary' ? primaryColor : secondaryColor}
          isPrimary={quadActive === 'primary'}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          muscleTag="quad"
        />
      )}
      {/* Integrated Hamstring Highlight over back of shorts sleeve */}
      {hamActive !== 'none' && (
        <IntegratedHighlightZone
          geometry={geos.overlay}
          position={[0, -0.02, -botR * 0.84]}
          scale={[0.92, 1.0, 0.34]}
          color={hamActive === 'primary' ? primaryColor : secondaryColor}
          isPrimary={hamActive === 'primary'}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          muscleTag="hamstring"
        />
      )}
    </group>
  );
}

function AvatarHand({
  isLeft,
  isFemale,
  skinMaterial,
  skinColor,
  holdingWeight,
}: {
  isLeft: boolean;
  isFemale: boolean;
  skinMaterial: THREE.Material;
  skinColor: string;
  holdingWeight: boolean;
}) {
  const sign = isLeft ? -1 : 1;
  const s = isFemale ? 0.90 : 0.98;

  const extraMats = useMemo(() => {
    const nailColor = new THREE.Color(skinColor).lerp(new THREE.Color('#f4dcd6'), 0.65);
    return {
      strap: new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.62, metalness: 0.12 }),
      bezel: new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.28, metalness: 0.82 }),
      screen: new THREE.MeshStandardMaterial({
        color: '#064e3b',
        emissive: '#10b981',
        emissiveIntensity: 0.42,
        roughness: 0.16,
        metalness: 0.65,
      }),
      nail: new THREE.MeshPhysicalMaterial({
        color: nailColor,
        roughness: 0.28,
        metalness: 0.0,
        clearcoat: 0.45,
        clearcoatRoughness: 0.22,
      }),
    };
  }, [skinColor]);

  useEffect(() => {
    return () => {
      Object.values(extraMats).forEach((m) => m.dispose());
    };
  }, [extraMats]);

  const fingerCurl = holdingWeight ? 1.12 : 0.26;
  const fingers = [
    { z: 0.020, len: 0.036, r: 0.0076 },
    { z: 0.007, len: 0.042, r: 0.0080 },
    { z: -0.007, len: 0.038, r: 0.0075 },
    { z: -0.020, len: 0.030, r: 0.0066 },
  ];

  return (
    <group position={[0, -0.214, 0]} scale={[s, s, s]}>
      {/* Smooth Wrist Joint Transition bridging forearm -> palm */}
      <mesh material={skinMaterial} position={[0, 0.010, 0]} scale={[0.82, 1, 1.02]} castShadow>
        <cylinderGeometry args={[0.026, 0.023, 0.042, 16]} />
      </mesh>

      {/* Minimalist Fitness Smartwatch on Left Wrist */}
      {isLeft && (
        <group position={[0, 0.016, 0]}>
          <mesh material={extraMats.strap} scale={[0.86, 1, 1.10]}>
            <cylinderGeometry args={[0.029, 0.028, 0.016, 18]} />
          </mesh>
          <mesh material={extraMats.bezel} position={[-0.025, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <boxGeometry args={[0.020, 0.022, 0.005]} />
          </mesh>
          <mesh material={extraMats.screen} position={[-0.0272, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <boxGeometry args={[0.016, 0.018, 0.002]} />
          </mesh>
        </group>
      )}

      {/* Sculpted Palm + Thenar Thumb Pad + Knuckle Ridge */}
      <mesh material={skinMaterial} position={[0, -0.037, 0.002]} scale={[0.52, 1.04, 1.02]} castShadow>
        <sphereGeometry args={[0.036, 16, 14]} />
      </mesh>
      <mesh material={skinMaterial} position={[-sign * 0.006, -0.036, 0.026]} scale={[0.62, 0.88, 0.72]}>
        <sphereGeometry args={[0.018, 12, 10]} />
      </mesh>

      {/* 4 Tapered 2-Segment Fingers with Subtle Natural Fingernails */}
      {fingers.map((f, idx) => (
        <group key={idx} position={[0, -0.068, f.z]} rotation={[0, 0, -sign * fingerCurl]}>
          <mesh material={skinMaterial} position={[0, -f.len * 0.44, 0]} castShadow>
            <cylinderGeometry args={[f.r, f.r * 0.86, f.len * 0.88, 10]} />
          </mesh>
          {/* Smooth knuckle/PIP joint cap */}
          <mesh material={skinMaterial} position={[0, -f.len * 0.86, 0]}>
            <sphereGeometry args={[f.r * 0.85, 8, 8]} />
          </mesh>
          <group
            position={[0, -f.len * 0.88, 0]}
            rotation={[0, 0, -sign * (holdingWeight ? 1.02 : 0.28)]}
          >
            <mesh material={skinMaterial} position={[0, -f.len * 0.30, 0]} castShadow>
              <cylinderGeometry args={[f.r * 0.84, f.r * 0.68, f.len * 0.56, 10]} />
            </mesh>
            <mesh material={skinMaterial} position={[0, -f.len * 0.58, 0]}>
              <sphereGeometry args={[f.r * 0.68, 8, 8]} />
            </mesh>
            {/* Subtle Natural Fingernail on Dorsal Tip */}
            <mesh
              material={extraMats.nail}
              position={[sign * f.r * 0.52, -f.len * 0.50, 0]}
              scale={[0.35, 0.85, 0.72]}
            >
              <sphereGeometry args={[f.r * 0.66, 8, 8]} />
            </mesh>
          </group>
        </group>
      ))}

      {/* Angled Opposable Thumb */}
      <group
        position={[-sign * 0.012, -0.032, 0.032]}
        rotation={[holdingWeight ? -0.32 : 0.30, 0, -sign * (holdingWeight ? 0.96 : 0.38)]}
      >
        <mesh material={skinMaterial} position={[0, -0.018, 0]} castShadow>
          <cylinderGeometry args={[0.0092, 0.0076, 0.032, 10]} />
        </mesh>
        <mesh material={skinMaterial} position={[0, -0.035, 0]}>
          <sphereGeometry args={[0.0076, 8, 8]} />
        </mesh>
        <mesh material={extraMats.nail} position={[-sign * 0.0046, -0.031, 0.003]} scale={[0.38, 0.82, 0.70]}>
          <sphereGeometry args={[0.0062, 8, 8]} />
        </mesh>
      </group>
    </group>
  );
}

function createRoundedSoleGeometry(width: number, length: number, thickness: number, bevel = 0.006): THREE.ExtrudeGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  // Anatomical sneaker footprint: slightly narrower sculpted heel (-Z), fuller rounded forefoot (+Z)
  shape.moveTo(-hw * 0.72, -length * 0.44);
  shape.bezierCurveTo(-hw * 0.78, -length * 0.52, hw * 0.78, -length * 0.52, hw * 0.72, -length * 0.44);
  shape.bezierCurveTo(hw * 0.84, -length * 0.14, hw * 1.04, length * 0.14, hw * 0.94, length * 0.34);
  shape.bezierCurveTo(hw * 0.84, length * 0.54, -hw * 0.84, length * 0.54, -hw * 0.94, length * 0.34);
  shape.bezierCurveTo(-hw * 1.04, length * 0.14, -hw * 0.84, -length * 0.14, -hw * 0.72, -length * 0.44);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, thickness - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 16,
  });
  // Lay flat in XZ with bottom flush at y = 0.0 and toe pointing toward +Z
  geom.rotateX(Math.PI / 2);
  geom.computeBoundingBox();
  if (geom.boundingBox) {
    geom.translate(0, -geom.boundingBox.min.y, 0);
  }
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

function AvatarAthleticSneaker({
  isLeft,
  isFemale,
}: {
  isLeft: boolean;
  isFemale: boolean;
}) {
  const sign = isLeft ? -1 : 1;
  const s = isFemale ? 0.90 : 0.98;

  const mats = useMemo(() => ({
    sock: new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.92, metalness: 0.0 }),
    sockBand: new THREE.MeshStandardMaterial({ color: '#10b981', roughness: 0.82, metalness: 0.05 }),
    upper: new THREE.MeshPhysicalMaterial({
      color: '#1e293b',
      roughness: 0.76,
      metalness: 0.05,
      sheen: 0.30,
      sheenColor: new THREE.Color('#64748b'),
    }),
    collar: new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.65, metalness: 0.08 }),
    midsole: new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.56, metalness: 0.02 }),
    outsole: new THREE.MeshStandardMaterial({ color: '#0b0f19', roughness: 0.90, metalness: 0.04 }),
    accent: new THREE.MeshStandardMaterial({ color: '#10b981', roughness: 0.42, metalness: 0.14 }),
    lace: new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.88 }),
  }), []);

  const geos = useMemo(() => {
    const outsole = createRoundedSoleGeometry(0.100, 0.232, 0.015, 0.003);
    const midsole = createRoundedSoleGeometry(0.098, 0.228, 0.026, 0.005);
    const stripeCurve = (sideSign: number) =>
      createTaperedTubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(sideSign * 0.044, 0.068, -0.052),
          new THREE.Vector3(sideSign * 0.049, 0.050, 0.004),
          new THREE.Vector3(sideSign * 0.048, 0.044, 0.058),
        ]),
        12,
        6,
        (t) => 0.0045 * (0.45 + Math.sin(t * Math.PI) * 0.65)
      );
    return {
      outsole,
      midsole,
      stripeOuter: stripeCurve(sign),
      stripeInner: stripeCurve(-sign),
    };
  }, [sign]);

  useEffect(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [mats, geos]);

  // Local y = 0.0 is strictly the bottom of the rubber outsole (flush on studio mat at world y = -0.320)
  return (
    <group position={[0, -0.497, 0.042]} scale={[s, s, s]}>
      {/* Ribbed Ankle Athletic Crew Sock bridging seamlessly into calf */}
      <mesh material={mats.sock} position={[0, 0.118, -0.042]} castShadow receiveShadow>
        <cylinderGeometry args={[0.041, 0.043, 0.108, 20]} />
      </mesh>
      <mesh material={mats.sockBand} position={[0, 0.158, -0.042]}>
        <cylinderGeometry args={[0.0425, 0.0425, 0.013, 20]} />
      </mesh>

      {/* Rounded Anatomical Dark Rubber Outsole (bottom flush at y = 0.0) */}
      <mesh geometry={geos.outsole} material={mats.outsole} position={[0, 0, 0.012]} castShadow receiveShadow />

      {/* Sculpted Cushioned Midsole */}
      <mesh geometry={geos.midsole} material={mats.midsole} position={[0, 0.013, 0.010]} castShadow receiveShadow />

      {/* Contoured Athletic Mesh Upper & Sleek Toe Box */}
      <mesh material={mats.upper} position={[0, 0.056, 0.018]} scale={[0.88, 0.60, 1.94]} castShadow receiveShadow>
        <sphereGeometry args={[0.055, 22, 16]} />
      </mesh>
      <mesh material={mats.upper} position={[0, 0.072, -0.036]} castShadow receiveShadow>
        <cylinderGeometry args={[0.045, 0.049, 0.056, 20]} />
      </mesh>

      {/* Padded Ankle Collar & Shaped Tongue */}
      <mesh material={mats.collar} position={[0, 0.094, -0.038]} rotation={[Math.PI / 2 - 0.12, 0, 0]}>
        <torusGeometry args={[0.043, 0.0105, 10, 22]} />
      </mesh>
      <mesh material={mats.collar} position={[0, 0.090, 0.004]} rotation={[-0.45, 0, 0]} castShadow>
        <capsuleGeometry args={[0.016, 0.028, 6, 10]} />
      </mesh>

      {/* Sculpted Heel Stabilizer Clip */}
      <mesh material={mats.accent} position={[0, 0.050, -0.092]} scale={[1.0, 0.80, 0.42]}>
        <sphereGeometry args={[0.045, 14, 10]} />
      </mesh>

      {/* Flat Criss-Cross Shoelaces */}
      {[0.018, 0.038, 0.058].map((lz, i) => (
        <mesh
          key={i}
          material={mats.lace}
          position={[0, 0.086 - i * 0.007, lz]}
          rotation={[0, 0, Math.PI / 2]}
          scale={[0.55, 1.0, 1.0]}
        >
          <capsuleGeometry args={[0.0040, 0.042 - i * 0.004, 4, 6]} />
        </mesh>
      ))}

      {/* Surface-hugging Lateral Emerald Sport Stripes */}
      <mesh geometry={geos.stripeOuter} material={mats.accent} />
      <mesh geometry={geos.stripeInner} material={mats.accent} />
    </group>
  );
}

// ============================================================================
// ANATOMICALLY CORRECT REALISTIC HUMAN BODY (Male & Female Variants)
// Complete finished face, hair, athletic workout outfit, hands, sneakers & highlights
// ============================================================================
function AnatomicalAvatarModel({
  profile,
  exercise,
  gender = 'male',
  isPlaying = true,
  playbackSpeed = 1,
  exercisePace,
  cameraView = 'front',
  highlightMode = 'all',
  uHighlightColorPrimary,
  uHighlightColorSecondary,
  highlightColorPrimary,
  highlightColorSecondary,
  highlightOverride,
  hoveredMuscle,
  pulsingMuscle,
  onCycleUpdate,
  positiveFeedback = false,
  motivationalSmile = 0.0,
  lodScale = 1.0,
  muscleDefinition = 1.0,
  skinTexture = 0.5,
  fatigueLevel = 0.0,
  uFatigueLevel = 0.0,
  isStretching = false,
  markers = [],
  onAddMarker,
  xRayMode = false,
}: {
  profile?: UserProfile | null;
  exercise: DetailedExercise;
  gender: 'male' | 'female';
  isPlaying: boolean;
  playbackSpeed: number;
  exercisePace?: number;
  cameraView?: 'front' | 'side' | 'detail' | 'back';
  highlightMode?: MuscleHighlightMode;
  uHighlightColorPrimary?: string;
  uHighlightColorSecondary?: string;
  highlightColorPrimary?: string;
  highlightColorSecondary?: string;
  highlightOverride?: string | null;
  hoveredMuscle?: string | null;
  pulsingMuscle?: string | null;
  onCycleUpdate?: (cycle: number, phase: 'concentric' | 'eccentric', breath: 'inhale' | 'exhale') => void;
  positiveFeedback?: boolean;
  motivationalSmile?: number;
  lodScale?: number;
  muscleDefinition?: number;
  skinTexture?: number;
  fatigueLevel?: number;
  uFatigueLevel?: number;
  isStretching?: boolean;
  markers?: any[];
  onAddMarker?: (pos: { x: number; y: number; z: number }, tag?: string) => void;
  xRayMode?: boolean;
}) {
  const rootGroup = useRef<THREE.Group>(null);
  const spineGroup = useRef<THREE.Group>(null);
  const chestGroup = useRef<THREE.Group>(null);
  const leftShoulder = useRef<THREE.Group>(null);
  const rightShoulder = useRef<THREE.Group>(null);
  const leftElbow = useRef<THREE.Group>(null);
  const rightElbow = useRef<THREE.Group>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const leftKnee = useRef<THREE.Group>(null);
  const rightKnee = useRef<THREE.Group>(null);

  const isFemale = gender === 'female';

  // Refined athletic fitness proportions (~7.2 heads tall, balanced arms & natural taper)
  const headScale = isFemale ? 0.79 : 0.82;
  const shoulderOffset = isFemale ? 0.186 : 0.208;
  const hipOffset = isFemale ? 0.138 : 0.126;
  const torsoScale: [number, number, number] = isFemale ? [0.80, 1.0, 0.78] : [0.90, 1.0, 0.88];
  const chestScale: [number, number, number] = isFemale ? [0.80, 0.92, 0.84] : [0.88, 0.94, 0.86];
  const deltoidScale: [number, number, number] = isFemale ? [0.64, 0.72, 0.66] : [0.70, 0.78, 0.72];
  const armThickness = isFemale ? 0.90 : 0.98;
  const legThickness = isFemale ? 0.90 : 0.92;

  // Sculpted anatomical geometries (Organic human atlas proportions with dynamic LOD scaling)
  const geo = useMemo(() => ({
    // Refined portrait head with sculpted cheekbones, soft brow, jawline & chin
    head: createRefinedPortraitHeadGeometry(isFemale, lodScale),
    neck: createSculptedNeckGeometry(isFemale, lodScale),
    clavicles: createSculptedClaviclesGeometry(isFemale, lodScale),
    // Pectorals with organic sternal & clavicular sweep (left & right)
    pectoralLeft: createSculptedPectoralGeometry(true, isFemale, lodScale),
    pectoralRight: createSculptedPectoralGeometry(false, isFemale, lodScale),
    // Natural deltoids (three biomechanical heads: lateral, anterior, posterior)
    deltoidLateralLeft: createSculptedDeltoidGeometry('lateral', true, isFemale, lodScale),
    deltoidLateralRight: createSculptedDeltoidGeometry('lateral', false, isFemale, lodScale),
    deltoidAnteriorLeft: createSculptedDeltoidGeometry('anterior', true, isFemale, lodScale),
    deltoidAnteriorRight: createSculptedDeltoidGeometry('anterior', false, isFemale, lodScale),
    deltoidPosteriorLeft: createSculptedDeltoidGeometry('posterior', true, isFemale, lodScale),
    deltoidPosteriorRight: createSculptedDeltoidGeometry('posterior', false, isFemale, lodScale),
    // Sculpted anatomical ribcage / torso core (fills chest cavity and eliminates hollow gaps)
    torsoCore: createSculptedTorsoCoreGeometry(isFemale, lodScale),
    // Trapezius and upper back
    trapezius: createSculptedTrapeziusGeometry(isFemale, lodScale),
    // 8-Pack Rectus Abdominis with Linea Alba & Transverse Inscriptions
    abs: createSculptedAbdominalWallGeometry(isFemale, lodScale),
    // Lateral Serratus & Obliques
    obliquesLeft: createSculptedSerratusObliquesGeometry(true, isFemale, lodScale),
    obliquesRight: createSculptedSerratusObliquesGeometry(false, isFemale, lodScale),
    // Latissimus dorsi V-taper wings
    latLeft: createSculptedSerratusObliquesGeometry(true, isFemale, lodScale),
    latRight: createSculptedSerratusObliquesGeometry(false, isFemale, lodScale),
    // Biceps brachii with long and short heads
    bicepLeft: createSculptedBicepGeometry(true, isFemale, lodScale),
    bicepRight: createSculptedBicepGeometry(false, isFemale, lodScale),
    // Triceps brachii (lateral, long, and medial heads)
    tricepLeft: createSculptedTricepGeometry(true, isFemale, lodScale),
    tricepRight: createSculptedTricepGeometry(false, isFemale, lodScale),
    // Forearm with defined brachioradialis
    forearmLeft: createSculptedForearmGeometry(true, isFemale, lodScale),
    forearmRight: createSculptedForearmGeometry(false, isFemale, lodScale),
    // Hand with natural palm and athletic grip
    hand: createSculptedHandGeometry(true, lodScale),
    // Compression athletic shorts matching reference image
    shorts: createSculptedShortsGeometry(isFemale, lodScale),
    // Gluteus maximus
    gluteLeft: createSculptedGluteGeometry(true, isFemale, lodScale),
    gluteRight: createSculptedGluteGeometry(false, isFemale, lodScale),
    // Quadriceps femoris (rectus femoris, vastus lateralis, vastus medialis teardrop)
    quadLeft: createSculptedQuadricepsGeometry(true, isFemale, lodScale),
    quadRight: createSculptedQuadricepsGeometry(false, isFemale, lodScale),
    // Hamstrings
    hamstringLeft: createSculptedHamstringsGeometry(true, isFemale, lodScale),
    hamstringRight: createSculptedHamstringsGeometry(false, isFemale, lodScale),
    // Natural patella kneecap
    patella: createSculptedPatellaGeometry(lodScale),
    // Calf: Gastrocnemius (dual bellies) and soleus
    calfLeft: createSculptedCalfGeometry(true, isFemale, lodScale),
    calfRight: createSculptedCalfGeometry(false, isFemale, lodScale),
    // Human athletic foot
    foot: createSculptedFootGeometry(true, lodScale),
  }), [isFemale, lodScale]);

  // Clean geometry disposal on LOD switch or component unmount to prevent mobile VRAM leaks
  useEffect(() => {
    return () => {
      Object.values(geo).forEach((geometry: any) => {
        if (geometry && typeof geometry.dispose === 'function') {
          geometry.dispose();
        }
      });
    };
  }, [geo]);

  const skinColor = useMemo(() => resolveSkinColor(profile?.skinTone), [profile?.skinTone]);
  const subColor = useMemo(() => resolveSkinSubsurfaceColor(skinColor), [skinColor]);

  // Subtle procedural dermal micro-pore normal/roughness maps for non-highlighted skin landmarks
  const dermalMicroMaps = useMemo(() => {
    if (typeof document === 'undefined') return null;
    try {
      const size = 256;
      const normCanvas = document.createElement('canvas');
      normCanvas.width = size;
      normCanvas.height = size;
      const normCtx = normCanvas.getContext('2d');

      const roughCanvas = document.createElement('canvas');
      roughCanvas.width = size;
      roughCanvas.height = size;
      const roughCtx = roughCanvas.getContext('2d');

      if (!normCtx || !roughCtx) return null;

      const normImg = normCtx.createImageData(size, size);
      const roughImg = roughCtx.createImageData(size, size);
      const nData = normImg.data;
      const rData = roughImg.data;

      const heightField = new Float32Array(size * size);
      for (let y = 0; y < size; y++) {
        const fy = y / size;
        for (let x = 0; x < size; x++) {
          const fx = x / size;
          const p1 = Math.sin(fx * 62.8318) * Math.cos(fy * 62.8318) * 0.45;
          const p2 = Math.sin(fx * 125.6637 + fy * 94.2478) * 0.30;
          heightField[y * size + x] = p1 + p2;
        }
      }

      const strength = 6.5;
      for (let y = 0; y < size; y++) {
        const yPrev = (y - 1 + size) % size;
        const yNext = (y + 1) % size;
        for (let x = 0; x < size; x++) {
          const xPrev = (x - 1 + size) % size;
          const xNext = (x + 1) % size;
          const idx = (y * size + x) * 4;

          const dhdx = (heightField[y * size + xNext] - heightField[y * size + xPrev]) * 0.5;
          const dhdy = (heightField[yNext * size + x] - heightField[yPrev * size + x]) * 0.5;
          nData[idx] = Math.max(0, Math.min(255, Math.round(128 - dhdx * strength * 128)));
          nData[idx + 1] = Math.max(0, Math.min(255, Math.round(128 - dhdy * strength * 128)));
          nData[idx + 2] = 248;
          nData[idx + 3] = 255;

          const rVal = Math.max(85, Math.min(165, Math.round(118 + Math.max(0, -heightField[y * size + x]) * 26)));
          rData[idx] = rVal;
          rData[idx + 1] = rVal;
          rData[idx + 2] = rVal;
          rData[idx + 3] = 255;
        }
      }

      normCtx.putImageData(normImg, 0, 0);
      roughCtx.putImageData(roughImg, 0, 0);

      const normalMap = new THREE.CanvasTexture(normCanvas);
      normalMap.wrapS = THREE.RepeatWrapping;
      normalMap.wrapT = THREE.RepeatWrapping;
      normalMap.repeat.set(8, 8);
      normalMap.needsUpdate = true;

      const roughnessMap = new THREE.CanvasTexture(roughCanvas);
      roughnessMap.wrapS = THREE.RepeatWrapping;
      roughnessMap.wrapT = THREE.RepeatWrapping;
      roughnessMap.repeat.set(8, 8);
      roughnessMap.needsUpdate = true;

      return { normalMap, roughnessMap };
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    return () => {
      dermalMicroMaps?.normalMap.dispose();
      dermalMicroMaps?.roughnessMap.dispose();
    };
  }, [dermalMicroMaps]);

  // Natural satin human living skin (no plastic glare, no oversaturated orange)
  const subtleSubColor = useMemo(
    () => new THREE.Color(skinColor).lerp(new THREE.Color(subColor), 0.35),
    [skinColor, subColor]
  );

  const facialSkinTex = useMemo(
    () => createFacialSkinTexture(skinColor, isFemale),
    [skinColor, isFemale]
  );

  useEffect(() => {
    return () => {
      facialSkinTex?.dispose();
    };
  }, [facialSkinTex]);

  const inactiveMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: skinColor,
    roughness: Math.max(0.56, 0.66 - (skinTexture ?? 0.5) * 0.08),
    metalness: 0.0,
    normalMap: dermalMicroMaps?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.06, 0.06),
    roughnessMap: dermalMicroMaps?.roughnessMap ?? null,
    clearcoat: 0.0,
    sheen: 0.34,
    sheenColor: subtleSubColor,
    sheenRoughness: 0.72,
    specularIntensity: 0.28,
    side: THREE.DoubleSide,
    transparent: xRayMode ?? false,
    opacity: (xRayMode ?? false) ? 0.35 : 1.0,
  }), [skinColor, subtleSubColor, skinTexture, xRayMode, dermalMicroMaps]);

  const facialHeadMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: facialSkinTex ?? null,
    roughness: 0.60,
    metalness: 0.0,
    normalMap: dermalMicroMaps?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.04, 0.04),
    clearcoat: 0.0,
    sheen: 0.36,
    sheenColor: subtleSubColor,
    sheenRoughness: 0.68,
    specularIntensity: 0.26,
    side: THREE.DoubleSide,
    transparent: xRayMode ?? false,
    opacity: (xRayMode ?? false) ? 0.35 : 1.0,
  }), [facialSkinTex, subtleSubColor, dermalMicroMaps, xRayMode]);

  useEffect(() => {
    return () => {
      inactiveMat.dispose();
      facialHeadMat.dispose();
    };
  }, [inactiveMat, facialHeadMat]);

  // Athletic fitness training gloves with refined cyber grip
  const mechanicalGloveMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.5,
    metalness: 0.4,
    emissive: '#0284c7',
    emissiveIntensity: 0.25,
  }), []);

  // Compression athletic shorts material
  const shortsMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#090d16',
    roughness: 0.75,
    metalness: 0.12,
  }), []);

  // Biomechanical Motion Engine with smooth continuous interpolation
  useFrame((state) => {
    if (!rootGroup.current) return;
    const time = state.clock.getElapsedTime() * (isPlaying ? playbackSpeed : 0);
    // Smooth harmonic cycle between 0 and 1
    const cycle = (Math.sin(time * 2.2) + 1) / 2;
    const isConcentric = Math.cos(time * 2.2) > 0;

    // Respiration expansion
    if (chestGroup.current) {
      const breathScale = 1 + (isConcentric ? -0.02 : 0.04) * (isPlaying ? 1 : 0.3);
      chestGroup.current.scale.set(torsoScale[0] * breathScale, torsoScale[1], torsoScale[2] * breathScale);
    }

    if (onCycleUpdate) {
      onCycleUpdate(
        cycle,
        isConcentric ? 'concentric' : 'eccentric',
        isConcentric ? 'exhale' : 'inhale'
      );
    }

    // Sync globally for all subscribers
    avatarGlobalStore.updateCycle(
      cycle,
      isConcentric ? 'concentric' : 'eccentric',
      isConcentric ? 'exhale' : 'inhale'
    );

    const pos = exercise.position;
    const isSeated = pos === 'seated';
    const isLying = pos === 'lying';

    // Position & Root Anchor (mathematically grounded flush on studio mat at y = -0.320)
    if (isSeated) {
      // Glutes rest cleanly on bench seat pad (top at +0.100); back clear of backrest; feet flat on mat (-0.320)
      rootGroup.current.position.set(0, -0.28, -0.02);
      rootGroup.current.rotation.set(0, 0, 0);
      if (leftLeg.current) {
        leftLeg.current.position.set(-hipOffset, 0.48, 0.02);
        leftLeg.current.rotation.set(-Math.PI / 2 + 0.05, 0, -0.04);
      }
      if (rightLeg.current) {
        rightLeg.current.position.set(hipOffset, 0.48, 0.02);
        rightLeg.current.rotation.set(-Math.PI / 2 + 0.05, 0, 0.04);
      }
      // Knees flex ~90 degrees downward with sneakers planted parallel & flush on the mat
      if (leftKnee.current) leftKnee.current.rotation.set(Math.PI / 2 - 0.05, 0, 0);
      if (rightKnee.current) rightKnee.current.rotation.set(Math.PI / 2 - 0.05, 0, 0);
      if (spineGroup.current) spineGroup.current.rotation.set(0.04, 0, 0);
    } else if (isLying) {
      rootGroup.current.position.set(0, 0.38, -0.35);
      rootGroup.current.rotation.set(Math.PI / 2, 0, 0);
      if (leftLeg.current) {
        leftLeg.current.position.set(-hipOffset, 0.48, -0.08);
        leftLeg.current.rotation.set(-1.25, 0, -0.1);
      }
      if (rightLeg.current) {
        rightLeg.current.position.set(hipOffset, 0.48, -0.08);
        rightLeg.current.rotation.set(-1.25, 0, 0.1);
      }
      if (leftKnee.current) leftKnee.current.rotation.set(1.35, 0, 0);
      if (rightKnee.current) rightKnee.current.rotation.set(1.35, 0, 0);
    } else {
      // Standing sneakers sit flush at world y = -0.320 (0.077 + 0.48 - 0.38 - 0.497 = -0.320)
      rootGroup.current.position.set(0, 0.077, 0);
      rootGroup.current.rotation.set(0, 0, 0);
      if (leftLeg.current) {
        leftLeg.current.position.set(-hipOffset, 0.48, 0);
        leftLeg.current.rotation.set(0, 0, -0.04);
      }
      if (rightLeg.current) {
        rightLeg.current.position.set(hipOffset, 0.48, 0);
        rightLeg.current.rotation.set(0, 0, 0.04);
      }
      if (leftKnee.current) leftKnee.current.rotation.set(0, 0, 0);
      if (rightKnee.current) rightKnee.current.rotation.set(0, 0, 0);
    }

    // Kinematic Joint Animations by Exercise ID
    const exId = exercise.id;

    if (isStretching) {
      const stretchCycle = (Math.sin(time * 1.2566) + 1) / 2; // 5s cycle
      if (leftShoulder.current) leftShoulder.current.rotation.set(0, 0, 0.4 + stretchCycle * 0.9);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0, 0, -0.4 - stretchCycle * 0.9);
      if (leftLeg.current) leftLeg.current.rotation.set(-0.15 - stretchCycle * 0.4, 0, -0.1);
      if (rightLeg.current) rightLeg.current.rotation.set(-0.15 - stretchCycle * 0.4, 0, 0.1);
      if (spineGroup.current) {
        spineGroup.current.scale.set(1.0, 1.0 + stretchCycle * 0.04, 1.0 + stretchCycle * 0.04);
        spineGroup.current.position.y = 0.52 + stretchCycle * 0.02;
      }
    } else if (exId === 'pose-flex-biceps') {
      // Double Front Bicep Flex Bodybuilding Pose
      const flexTension = Math.sin(time * 3) * 0.04 + 1.0;
      if (leftShoulder.current) leftShoulder.current.rotation.set(0.12, 0, -1.48);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0.12, 0, 1.48);
      if (leftElbow.current) leftElbow.current.rotation.set(2.15 * flexTension, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(2.15 * flexTension, 0, 0);
      if (chestGroup.current) chestGroup.current.scale.set(torsoScale[0] * 1.08, torsoScale[1] * 1.02, torsoScale[2] * 1.08);
      if (spineGroup.current) spineGroup.current.rotation.set(-0.04, 0, 0);

    } else if (exId === 'pose-victory') {
      // Victory / Champion Pose with Fists High
      const cheer = Math.sin(time * 4) * 0.08;
      if (leftShoulder.current) leftShoulder.current.rotation.set(0.2, 0, -2.4 + cheer);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0.2, 0, 2.4 - cheer);
      if (leftElbow.current) leftElbow.current.rotation.set(0.45, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(0.45, 0, 0);
      if (spineGroup.current) spineGroup.current.rotation.set(-0.08, 0, 0);

    } else if (exId === 'pose-stretch') {
      // Dynamic Athletic Side Stretch
      const sW = Math.sin(time * 1.8) * 0.28;
      if (leftShoulder.current) leftShoulder.current.rotation.set(0.1, 0, -2.7 + sW * 0.1);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0.1, 0, 0.4);
      if (spineGroup.current) spineGroup.current.rotation.set(0, 0, -0.15 + sW * 0.12);

    } else if (exId === 'pose-wave') {
      // Friendly Malu greeting wave with right arm
      const wave = Math.sin(time * 6) * 0.35;
      if (leftShoulder.current) leftShoulder.current.rotation.set(0.05, 0, -0.1);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0.25, 0, 1.55);
      if (rightElbow.current) rightElbow.current.rotation.set(1.4, wave, 0);
      if (leftElbow.current) leftElbow.current.rotation.set(0.1, 0, 0);

    } else if (exId === 'pose-guard') {
      // Boxing & Athletic Ready Stance
      const bob = Math.sin(time * 3) * 0.03;
      if (rootGroup.current) rootGroup.current.position.y += bob;
      if (leftShoulder.current) leftShoulder.current.rotation.set(0.65, 0, 0.4);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0.7, 0, -0.35);
      if (leftElbow.current) leftElbow.current.rotation.set(1.9, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(1.95, 0, 0);
      if (spineGroup.current) spineGroup.current.rotation.set(0.12, 0, -0.06);

    } else if (exId === 'pose-breathe') {
      // Diaphragmatic Breath & Meditation
      const breath = (Math.sin(time * 1.4) + 1) / 2;
      if (leftShoulder.current) leftShoulder.current.rotation.set(0.08, 0, -0.18);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0.08, 0, 0.18);
      if (leftElbow.current) leftElbow.current.rotation.set(0.35, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(0.35, 0, 0);
      if (chestGroup.current) chestGroup.current.scale.set(torsoScale[0] * (1 + breath * 0.09), torsoScale[1], torsoScale[2] * (1 + breath * 0.1));

    } else if (exId === 'seated-lateral-raises') {
      // Natural scapular-plane lateral abduction with smooth harmonic easing (never clips thighs or bench)
      const raiseAngle = 0.22 + cycle * 1.18;
      // Left arm raises outward (-Z), Right arm raises outward (+Z); negative X swings slightly forward into scapular plane
      if (leftShoulder.current) leftShoulder.current.rotation.set(-0.12, 0.06, -raiseAngle);
      if (rightShoulder.current) rightShoulder.current.rotation.set(-0.12, -0.06, raiseAngle);
      // Forward natural ~16-degree elbow flexion (NEGATIVE X bends forearm forward!)
      if (leftElbow.current) leftElbow.current.rotation.set(-0.28, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(-0.28, 0, 0);
      if (spineGroup.current) spineGroup.current.rotation.set(0.04, 0, 0);

    } else if (exId === 'dumbbell-shoulder-press') {
      const pressAngle = cycle * 1.15;
      if (leftShoulder.current) leftShoulder.current.rotation.set(0.8 - pressAngle * 0.45, 0, 0.85 + pressAngle * 0.55);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0.8 - pressAngle * 0.45, 0, -0.85 - pressAngle * 0.55);
      if (leftElbow.current) leftElbow.current.rotation.set(-1.45 + pressAngle * 1.25, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(-1.45 + pressAngle * 1.25, 0, 0);

    } else if (exId === 'arnold-press') {
      const arnoldCycle = cycle * 1.2;
      if (leftShoulder.current) leftShoulder.current.rotation.set(0.6 - arnoldCycle * 0.4, arnoldCycle * 0.4, 0.5 + arnoldCycle * 0.7);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0.6 - arnoldCycle * 0.4, -arnoldCycle * 0.4, -0.5 - arnoldCycle * 0.7);
      if (leftElbow.current) leftElbow.current.rotation.set(-1.3 + arnoldCycle * 1.2, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(-1.3 + arnoldCycle * 1.2, 0, 0);

    } else if (exId === 'front-raise') {
      const frontAngle = cycle * 1.4;
      if (leftShoulder.current) leftShoulder.current.rotation.set(-frontAngle, 0, 0.1);
      if (rightShoulder.current) rightShoulder.current.rotation.set(-frontAngle, 0, -0.1);
      if (leftElbow.current) leftElbow.current.rotation.set(-0.15, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(-0.15, 0, 0);

    } else if (exId === 'reverse-fly') {
      const flyAngle = cycle * 1.3;
      if (leftShoulder.current) leftShoulder.current.rotation.set(0.5, 0, flyAngle);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0.5, 0, -flyAngle);
      if (spineGroup.current) spineGroup.current.rotation.set(0.65, 0, 0);

    } else if (exId === 'bench-press' || exId === 'incline-dumbbell-press' || exId === 'decline-bench-press') {
      const pressDepth = cycle * 0.95;
      if (leftShoulder.current) leftShoulder.current.rotation.set(1.25 - pressDepth * 0.35, 0, 0.45 + pressDepth * 0.4);
      if (rightShoulder.current) rightShoulder.current.rotation.set(1.25 - pressDepth * 0.35, 0, -0.45 - pressDepth * 0.4);
      if (leftElbow.current) leftElbow.current.rotation.set(-pressDepth * 1.25, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(-pressDepth * 1.25, 0, 0);

    } else if (exId === 'dumbbell-flyes' || exId === 'cable-crossover') {
      const openArc = (1 - cycle) * 1.1;
      if (leftShoulder.current) leftShoulder.current.rotation.set(1.1, 0, openArc);
      if (rightShoulder.current) rightShoulder.current.rotation.set(1.1, 0, -openArc);
      if (leftElbow.current) leftElbow.current.rotation.set(-0.35, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(-0.35, 0, 0);

    } else if (exId === 'push-up') {
      const pushDepth = cycle * 0.8;
      if (rootGroup.current) rootGroup.current.position.set(0, 0.42 - pushDepth * 0.25, 0);
      if (leftShoulder.current) leftShoulder.current.rotation.set(1.1 - pushDepth * 0.3, 0, 0.4);
      if (rightShoulder.current) rightShoulder.current.rotation.set(1.1 - pushDepth * 0.3, 0, -0.4);
      if (leftElbow.current) leftElbow.current.rotation.set(-pushDepth * 1.35, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(-pushDepth * 1.35, 0, 0);

    } else if (exId === 'barbell-curl' || exId === 'incline-dumbbell-curl' || exId === 'preacher-curl' || exId === 'concentration-curl') {
      const curlAngle = cycle * 1.65;
      if (leftShoulder.current) leftShoulder.current.rotation.set(0.1, 0, 0.08);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0.1, 0, -0.08);
      if (leftElbow.current) leftElbow.current.rotation.set(curlAngle, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(curlAngle, 0, 0);

    } else if (exId === 'alternate-dumbbell-curl' || exId === 'hammer-curl') {
      const leftCycle = Math.max(0, Math.sin(time * 3 * playbackSpeed));
      const rightCycle = Math.max(0, Math.sin(time * 3 * playbackSpeed + Math.PI));
      if (leftElbow.current) leftElbow.current.rotation.set(leftCycle * 1.6, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(rightCycle * 1.6, 0, 0);

    } else if (exId === 'tricep-rope-pushdown') {
      const pushdownAngle = cycle * 1.45;
      if (leftShoulder.current) leftShoulder.current.rotation.set(-0.25, 0, 0.1);
      if (rightShoulder.current) rightShoulder.current.rotation.set(-0.25, 0, -0.1);
      if (leftElbow.current) leftElbow.current.rotation.set(-1.45 + pushdownAngle, 0, 0.2 * cycle);
      if (rightElbow.current) rightElbow.current.rotation.set(-1.45 + pushdownAngle, 0, -0.2 * cycle);

    } else if (exId === 'overhead-tricep-extension') {
      const extAngle = cycle * 1.4;
      if (leftShoulder.current) leftShoulder.current.rotation.set(2.8, 0, 0.15);
      if (rightShoulder.current) rightShoulder.current.rotation.set(2.8, 0, -0.15);
      if (leftElbow.current) leftElbow.current.rotation.set(1.5 - extAngle, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(1.5 - extAngle, 0, 0);

    } else if (exId === 'skull-crusher') {
      const skullCycle = cycle * 1.35;
      if (leftShoulder.current) leftShoulder.current.rotation.set(1.4, 0, 0.1);
      if (rightShoulder.current) rightShoulder.current.rotation.set(1.4, 0, -0.1);
      if (leftElbow.current) leftElbow.current.rotation.set(1.4 - skullCycle, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(1.4 - skullCycle, 0, 0);

    } else if (exId === 'tricep-dips') {
      const dipDepth = cycle * 0.75;
      if (rootGroup.current) rootGroup.current.position.set(0, 0.35 - dipDepth * 0.3, 0);
      if (leftElbow.current) leftElbow.current.rotation.set(-dipDepth * 1.4, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(-dipDepth * 1.4, 0, 0);

    } else if (exId === 'lat-pulldown' || exId === 'pull-up') {
      const pullDepth = cycle * 1.1;
      if (leftShoulder.current) leftShoulder.current.rotation.set(1.95 - pullDepth * 0.8, 0.2, 0.25);
      if (rightShoulder.current) rightShoulder.current.rotation.set(1.95 - pullDepth * 0.8, -0.2, -0.25);
      if (leftElbow.current) leftElbow.current.rotation.set(pullDepth * 1.25, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(pullDepth * 1.25, 0, 0);

    } else if (exId === 'seated-cable-row' || exId === 'bent-over-row' || exId === 'single-arm-dumbbell-row') {
      const rowPull = cycle * 1.15;
      if (leftShoulder.current) leftShoulder.current.rotation.set(0.65 - rowPull * 0.6, 0.1, 0.15);
      if (rightShoulder.current) rightShoulder.current.rotation.set(0.65 - rowPull * 0.6, -0.1, -0.15);
      if (leftElbow.current) leftElbow.current.rotation.set(rowPull * 1.35, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(rowPull * 1.35, 0, 0);

    } else if (exId === 'straight-arm-pulldown') {
      const sweep = cycle * 1.2;
      if (leftShoulder.current) leftShoulder.current.rotation.set(1.6 - sweep, 0, 0.1);
      if (rightShoulder.current) rightShoulder.current.rotation.set(1.6 - sweep, 0, -0.1);
      if (leftElbow.current) leftElbow.current.rotation.set(-0.15, 0, 0);
      if (rightElbow.current) rightElbow.current.rotation.set(-0.15, 0, 0);

    } else if (exId === 'barbell-squat' || exId === 'sumo-squat') {
      const squatDepth = cycle * 0.85;
      if (leftLeg.current) leftLeg.current.rotation.set(-squatDepth * 1.15, 0, -0.12);
      if (rightLeg.current) rightLeg.current.rotation.set(-squatDepth * 1.15, 0, 0.12);
      if (leftKnee.current) leftKnee.current.rotation.set(squatDepth * 1.55, 0, 0);
      if (rightKnee.current) rightKnee.current.rotation.set(squatDepth * 1.55, 0, 0);
      if (rootGroup.current) rootGroup.current.position.set(0, 0.35 - squatDepth * 0.28, 0);
      if (spineGroup.current) spineGroup.current.rotation.set(squatDepth * 0.42, 0, 0);

    } else if (exId === 'leg-press') {
      const pressDepth = (1 - cycle) * 0.8;
      if (leftLeg.current) leftLeg.current.rotation.set(-1.45 + pressDepth, 0, 0.1);
      if (rightLeg.current) rightLeg.current.rotation.set(-1.45 + pressDepth, 0, -0.1);
      if (leftKnee.current) leftKnee.current.rotation.set(1.45 - pressDepth * 1.2, 0, 0);
      if (rightKnee.current) rightKnee.current.rotation.set(1.45 - pressDepth * 1.2, 0, 0);

    } else if (exId === 'leg-extension') {
      const extAngle = cycle * 1.35;
      if (leftKnee.current) leftKnee.current.rotation.set(1.48 - extAngle, 0, 0);
      if (rightKnee.current) rightKnee.current.rotation.set(1.48 - extAngle, 0, 0);

    } else if (exId === 'lying-leg-curl') {
      const curlAngle = cycle * 1.35;
      if (leftKnee.current) leftKnee.current.rotation.set(curlAngle, 0, 0);
      if (rightKnee.current) rightKnee.current.rotation.set(curlAngle, 0, 0);

    } else if (exId === 'lunges') {
      const lungeDepth = cycle * 0.75;
      if (leftLeg.current) leftLeg.current.rotation.set(-lungeDepth * 1.2, 0, 0);
      if (rightLeg.current) rightLeg.current.rotation.set(lungeDepth * 0.8, 0, 0);
      if (leftKnee.current) leftKnee.current.rotation.set(lungeDepth * 1.4, 0, 0);
      if (rightKnee.current) rightKnee.current.rotation.set(lungeDepth * 1.4, 0, 0);
      if (rootGroup.current) rootGroup.current.position.set(0, 0.35 - lungeDepth * 0.25, 0);

    } else if (exId === 'stiff-leg-deadlift' || exId === 'romanian-deadlift') {
      const hingeDepth = cycle * 1.15;
      if (spineGroup.current) spineGroup.current.rotation.set(hingeDepth * 0.9, 0, 0);
      if (leftLeg.current) leftLeg.current.rotation.set(-0.12, 0, -0.05);
      if (rightLeg.current) rightLeg.current.rotation.set(-0.12, 0, 0.05);
      if (leftKnee.current) leftKnee.current.rotation.set(hingeDepth * 0.22, 0, 0);
      if (rightKnee.current) rightKnee.current.rotation.set(hingeDepth * 0.22, 0, 0);
      if (leftShoulder.current) leftShoulder.current.rotation.set(-hingeDepth * 0.85, 0, 0.1);
      if (rightShoulder.current) rightShoulder.current.rotation.set(-hingeDepth * 0.85, 0, -0.1);

    } else if (exId === 'calf-raises') {
      const calfLift = cycle * 0.15;
      if (rootGroup.current) rootGroup.current.position.set(0, 0.35 + calfLift, 0);

    } else if (exId === 'hip-thrust' || exId === 'glute-bridge') {
      const thrustDepth = cycle * 0.85;
      if (rootGroup.current) rootGroup.current.position.set(0, 0.12 + thrustDepth * 0.22, 0);
      if (spineGroup.current) spineGroup.current.rotation.set(-thrustDepth * 0.3, 0, 0);

    } else if (exId === 'seated-hip-abduction') {
      const abdAngle = cycle * 0.55;
      if (leftLeg.current) leftLeg.current.rotation.set(-1.45, 0, -abdAngle);
      if (rightLeg.current) rightLeg.current.rotation.set(-1.45, 0, abdAngle);

    } else {
      // Kinematic fallback tailored by muscle category
      const cat = exercise.category;
      if (cat === 'chest') {
        const pressDepth = cycle * 0.9;
        if (leftShoulder.current) leftShoulder.current.rotation.set(1.15 - pressDepth * 0.35, 0, 0.4 + pressDepth * 0.35);
        if (rightShoulder.current) rightShoulder.current.rotation.set(1.15 - pressDepth * 0.35, 0, -0.4 - pressDepth * 0.35);
        if (leftElbow.current) leftElbow.current.rotation.set(-pressDepth * 1.2, 0, 0);
        if (rightElbow.current) rightElbow.current.rotation.set(-pressDepth * 1.2, 0, 0);
      } else if (cat === 'back') {
        const pull = cycle * 1.1;
        if (leftShoulder.current) leftShoulder.current.rotation.set(0.6 - pull * 0.5, 0.1, 0.15);
        if (rightShoulder.current) rightShoulder.current.rotation.set(0.6 - pull * 0.5, -0.1, -0.15);
        if (leftElbow.current) leftElbow.current.rotation.set(pull * 1.3, 0, 0);
        if (rightElbow.current) rightElbow.current.rotation.set(pull * 1.3, 0, 0);
      } else if (cat === 'biceps') {
        const curl = cycle * 1.6;
        if (leftElbow.current) leftElbow.current.rotation.set(curl, 0, 0);
        if (rightElbow.current) rightElbow.current.rotation.set(curl, 0, 0);
      } else if (cat === 'triceps') {
        const ext = cycle * 1.4;
        if (leftElbow.current) leftElbow.current.rotation.set(-1.4 + ext, 0, 0);
        if (rightElbow.current) rightElbow.current.rotation.set(-1.4 + ext, 0, 0);
      } else if (cat === 'legs') {
        const squat = cycle * 0.8;
        if (leftLeg.current) leftLeg.current.rotation.set(-squat * 1.1, 0, -0.1);
        if (rightLeg.current) rightLeg.current.rotation.set(-squat * 1.1, 0, 0.1);
        if (leftKnee.current) leftKnee.current.rotation.set(squat * 1.5, 0, 0);
        if (rightKnee.current) rightKnee.current.rotation.set(squat * 1.5, 0, 0);
        if (rootGroup.current) rootGroup.current.position.set(0, 0.35 - squat * 0.25, 0);
      } else {
        const genRaise = cycle * 0.85;
        if (leftShoulder.current) leftShoulder.current.rotation.set(0, 0, genRaise);
        if (rightShoulder.current) rightShoulder.current.rotation.set(0, 0, -genRaise);
      }
    }
  });

  const prim = exercise.primaryMuscles || [];
  const sec = exercise.secondaryMuscles || [];

  const effHighlightPrimary =
    uHighlightColorPrimary ||
    highlightColorPrimary ||
    exercise.highlightColorPrimary ||
    '#ff0033';

  const effHighlightSecondary =
    uHighlightColorSecondary ||
    highlightColorSecondary ||
    exercise.highlightColorSecondary ||
    '#ff6a00';

  // Resolve activation state for covered muscles so highlights integrate smoothly over athletic clothing
  const resolveCoveredMuscleState = (tag: string): 'none' | 'primary' | 'secondary' => {
    if (highlightOverride) {
      return isMuscleMatching(tag, [highlightOverride]) ? 'primary' : 'none';
    }
    const isPrim = isMuscleMatching(tag, prim);
    const isSec = isMuscleMatching(tag, sec);
    if (highlightMode === 'primary-only') return isPrim ? 'primary' : 'none';
    if (highlightMode === 'secondary-only') return isSec ? 'secondary' : 'none';
    if (highlightMode === 'none') return 'none';
    if (isPrim) return 'primary';
    if (isSec) return 'secondary';
    return 'none';
  };

  const chestActive = resolveCoveredMuscleState('chest');
  const absActive = resolveCoveredMuscleState('abs');
  const latActive = resolveCoveredMuscleState('lat');
  const trapsActive = resolveCoveredMuscleState('trapezius');
  const gluteActive = resolveCoveredMuscleState('glute');
  const quadActive = resolveCoveredMuscleState('quad');
  const hamActive = resolveCoveredMuscleState('hamstring');
  const isHoldingWeights = exercise.equipment === 'dumbbells' || exercise.equipment === 'barbell';

  return (
    <MuscleHighlightContext.Provider
      value={{
        primaryMuscles: prim,
        secondaryMuscles: sec,
        cameraView,
        isPlaying,
        playbackSpeed,
        exercisePace: exercisePace ?? playbackSpeed,
        highlightOverride,
        highlightMode,
        uHighlightColorPrimary: effHighlightPrimary,
        uHighlightColorSecondary: effHighlightSecondary,
        highlightColorPrimary: effHighlightPrimary,
        highlightColorSecondary: effHighlightSecondary,
        muscleDefinition,
        skinTexture,
        fatigueLevel: fatigueLevel ?? uFatigueLevel ?? 0.0,
        xRayMode: xRayMode ?? false,
        stretching: isStretching,
        skinColor: skinColor, evolutionScales: getEvolutionScales(normalizeEvolution(profile?.avatarEvolution)),
      }}
    >
      <group 
        ref={rootGroup}
        onClick={(e) => {
          e.stopPropagation();
          if (onAddMarker && rootGroup.current) {
            // Convert world point to local point relative to the root group
            const localPoint = rootGroup.current.worldToLocal(e.point.clone());
            const muscleTag = (e.object as any).userData?.muscleTag;
            onAddMarker({ x: localPoint.x, y: localPoint.y, z: localPoint.z }, muscleTag);
          }
        }}
      >
        {/* Render Saved Anatomical Markers */}
        {markers.map((marker: any) => (
          <AnatomicalMarkerPoint key={marker.id} marker={marker} />
        ))}

      {/* Torso Spine Anchor */}
      <group ref={spineGroup} position={[0, 0.52, 0]}>
        
        {/* Inner Sculpted Ribcage / Thorax Core (tucked smoothly inside fitted tank top) */}
        <mesh
          geometry={geo.torsoCore}
          material={inactiveMat}
          position={[0, 0.28, 0]}
          scale={[torsoScale[0] * 0.86, torsoScale[1] * 0.96, torsoScale[2] * 0.84]}
          castShadow
          receiveShadow
        />

        {/* Head, Complete Expressive Face, Layered Hair & Sleek Visible Neck */}
        <group position={[0, 0.595, 0]}>
          <group position={[0, 0.015, 0]} scale={[headScale, headScale, headScale]}>
            <mesh
              geometry={geo.head}
              material={facialHeadMat}
              position={[0, 0.12, 0.015]}
              userData={{ muscleTag: 'head' }}
              castShadow
              receiveShadow
            />
            <AvatarFaceAndHair
              isFemale={isFemale}
              skinMaterial={inactiveMat}
              skinColor={skinColor}
              positiveFeedback={positiveFeedback}
              motivationalSmile={motivationalSmile}
              lodScale={lodScale}
            />
          </group>
          <mesh
            geometry={geo.neck}
            material={inactiveMat}
            position={[0, -0.042, 0.004]}
            scale={[isFemale ? 0.78 : 0.84, 1.12, isFemale ? 0.78 : 0.84]}
            userData={{ muscleTag: 'neck' }}
            castShadow
            receiveShadow
          />
          {/* Soft upper trapezius contour seamlessly connecting neck to tank straps */}
          <mesh
            geometry={geo.trapezius}
            material={inactiveMat}
            position={[0, -0.072, -0.015]}
            scale={[0.80, 0.78, 0.74]}
            userData={{ muscleTag: 'trapezius' }}
            castShadow
            receiveShadow
          />
          {/* Subtle Clavicular Collarbone Ridge */}
          <mesh geometry={geo.clavicles} material={inactiveMat} position={[0, -0.062, 0.032]} scale={[0.86, 0.86, 0.86]} castShadow />
          <mesh geometry={geo.clavicles} material={inactiveMat} position={[0, -0.062, 0.032]} scale={[-0.86, 0.86, 0.86]} castShadow />
        </group>

        {/* Fitted Athletic Performance Tank Top with finished binding & integrated highlights */}
        <AvatarTankTop
          isFemale={isFemale}
          lodScale={lodScale}
          chestActive={chestActive}
          absActive={absActive}
          latActive={latActive}
          trapsActive={trapsActive}
          primaryColor={effHighlightPrimary}
          secondaryColor={effHighlightSecondary}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
        />

        {/* Tucked Inner Chest & Upper Back (preserves breathing group & raycast structure) */}
        <group ref={chestGroup} position={[0, 0.38, 0]} scale={[torsoScale[0] * 0.78, torsoScale[1] * 0.88, torsoScale[2] * 0.78]}>
          <mesh geometry={geo.pectoralLeft} material={inactiveMat} position={[-0.004, 0.020, 0.026]} scale={chestScale} userData={{ muscleTag: 'chest' }} />
          <mesh geometry={geo.pectoralRight} material={inactiveMat} position={[0.004, 0.020, 0.026]} scale={chestScale} userData={{ muscleTag: 'chest' }} />
          <mesh geometry={geo.latLeft} material={inactiveMat} position={[-0.12, -0.03, -0.04]} rotation={[-0.1, 0.2, 0.25]} userData={{ muscleTag: 'lat' }} />
          <mesh geometry={geo.latRight} material={inactiveMat} position={[0.12, -0.03, -0.04]} rotation={[-0.1, -0.2, -0.25]} userData={{ muscleTag: 'lat' }} />
        </group>

        {/* Pelvis & Tailored Athletic Shorts */}
        <group position={[0, -0.02, 0]}>
          <AvatarShortsPelvis
            isFemale={isFemale}
            gluteActive={gluteActive}
            primaryColor={effHighlightPrimary}
            secondaryColor={effHighlightSecondary}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
          />
        </group>

        {/* Left Arm Chain (natural proportions, smooth integrated shoulder & elbow, visible hex dumbbell) */}
        <group ref={leftShoulder} position={[-shoulderOffset, 0.442, 0]}>
          <mesh material={inactiveMat} position={[0.010, 0, 0]} scale={[0.92, 0.88, 0.92]} castShadow>
            <sphereGeometry args={[0.036, 18, 18]} />
          </mesh>
          <AnatomicalMuscleNode
            geometry={geo.deltoidLateralLeft}
            position={[-0.002, 0.005, 0]}
            scale={deltoidScale}
            muscleTag="deltoid_lateral"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />
          <AnatomicalMuscleNode
            geometry={geo.deltoidAnteriorLeft}
            position={[0.004, -0.006, 0.028]}
            scale={[deltoidScale[0] * 0.94, deltoidScale[1] * 0.92, deltoidScale[2] * 0.92]}
            muscleTag="deltoid_anterior"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />
          <AnatomicalMuscleNode
            geometry={geo.deltoidPosteriorLeft}
            position={[0.004, -0.006, -0.028]}
            scale={[deltoidScale[0] * 0.94, deltoidScale[1] * 0.92, deltoidScale[2] * 0.92]}
            muscleTag="deltoid_posterior"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />
          <AnatomicalMuscleNode
            geometry={geo.bicepLeft}
            position={[-0.003, -0.124, 0.014]}
            rotation={[0, 0, 0.03]}
            scale={[armThickness, 0.92, armThickness]}
            muscleTag="bicep"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />
          <AnatomicalMuscleNode
            geometry={geo.tricepLeft}
            position={[-0.002, -0.124, -0.016]}
            rotation={[0, 0, 0.03]}
            scale={[armThickness, 0.92, armThickness]}
            muscleTag="tricep"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />

          {/* Left Elbow & Forearm */}
          <group ref={leftElbow} position={[0, -0.242, 0]}>
            <mesh material={inactiveMat} position={[0, 0, 0]} scale={[0.98, 1.0, 0.96]} castShadow>
              <sphereGeometry args={[0.028, 16, 16]} />
            </mesh>
            <AnatomicalMuscleNode
              geometry={geo.forearmLeft}
              position={[0, -0.108, 0]}
              scale={[armThickness, 0.86, armThickness]}
              muscleTag="forearm"
              primaryMuscles={prim}
              secondaryMuscles={sec}
              isPlaying={isPlaying}
              playbackSpeed={playbackSpeed}
              highlightOverride={highlightOverride}
            />
            <AvatarHand
              isLeft={true}
              isFemale={isFemale}
              skinMaterial={inactiveMat}
              skinColor={skinColor}
              holdingWeight={isHoldingWeights}
            />
            {exercise.equipment === 'dumbbells' && (
              <DumbbellGrip position={[0.014, -0.268, 0.004]} rotation={[0, Math.PI / 2, 0]} />
            )}
          </group>
        </group>

        {/* Right Arm Chain */}
        <group ref={rightShoulder} position={[shoulderOffset, 0.442, 0]}>
          <mesh material={inactiveMat} position={[-0.010, 0, 0]} scale={[0.92, 0.88, 0.92]} castShadow>
            <sphereGeometry args={[0.036, 18, 18]} />
          </mesh>
          <AnatomicalMuscleNode
            geometry={geo.deltoidLateralRight}
            position={[0.002, 0.005, 0]}
            scale={deltoidScale}
            muscleTag="deltoid_lateral"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />
          <AnatomicalMuscleNode
            geometry={geo.deltoidAnteriorRight}
            position={[-0.004, -0.006, 0.028]}
            scale={[deltoidScale[0] * 0.94, deltoidScale[1] * 0.92, deltoidScale[2] * 0.92]}
            muscleTag="deltoid_anterior"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />
          <AnatomicalMuscleNode
            geometry={geo.deltoidPosteriorRight}
            position={[-0.004, -0.006, -0.028]}
            scale={[deltoidScale[0] * 0.94, deltoidScale[1] * 0.92, deltoidScale[2] * 0.92]}
            muscleTag="deltoid_posterior"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />
          <AnatomicalMuscleNode
            geometry={geo.bicepRight}
            position={[0.003, -0.124, 0.014]}
            rotation={[0, 0, -0.03]}
            scale={[armThickness, 0.92, armThickness]}
            muscleTag="bicep"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />
          <AnatomicalMuscleNode
            geometry={geo.tricepRight}
            position={[0.002, -0.124, -0.016]}
            rotation={[0, 0, -0.03]}
            scale={[armThickness, 0.92, armThickness]}
            muscleTag="tricep"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />

          {/* Right Elbow & Forearm */}
          <group ref={rightElbow} position={[0, -0.242, 0]}>
            <mesh material={inactiveMat} position={[0, 0, 0]} scale={[0.98, 1.0, 0.96]} castShadow>
              <sphereGeometry args={[0.028, 16, 16]} />
            </mesh>
            <AnatomicalMuscleNode
              geometry={geo.forearmRight}
              position={[0, -0.108, 0]}
              scale={[armThickness, 0.86, armThickness]}
              muscleTag="forearm"
              primaryMuscles={prim}
              secondaryMuscles={sec}
              isPlaying={isPlaying}
              playbackSpeed={playbackSpeed}
              highlightOverride={highlightOverride}
            />
            <AvatarHand
              isLeft={false}
              isFemale={isFemale}
              skinMaterial={inactiveMat}
              skinColor={skinColor}
              holdingWeight={isHoldingWeights}
            />
            {exercise.equipment === 'dumbbells' && (
              <DumbbellGrip position={[-0.014, -0.268, 0.004]} rotation={[0, Math.PI / 2, 0]} />
            )}
          </group>
        </group>

      </group>

      {/* Barbell Bar (Olympic) for Barbell exercises */}
      {exercise.equipment === 'barbell' && (
        <BarbellBar
          position={[
            0,
            exercise.position === 'lying' ? 0.72 : 0.85,
            exercise.position === 'lying' ? -0.22 : 0.28
          ]}
        />
      )}

      {/* Left Leg Chain */}
      <group ref={leftLeg} position={[-hipOffset, 0.48, 0]}>
        <AvatarShortsLegSleeve
          isLeft={true}
          isFemale={isFemale}
          quadActive={quadActive}
          hamActive={hamActive}
          primaryColor={effHighlightPrimary}
          secondaryColor={effHighlightSecondary}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
        />
        <AnatomicalMuscleNode
          geometry={geo.quadLeft}
          position={[0, -0.19, 0.012]}
          rotation={[0.04, 0, -0.02]}
          scale={[legThickness * 0.92, 1.02, legThickness * 0.92]}
          muscleTag="quad"
          primaryMuscles={prim}
          secondaryMuscles={sec}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          highlightOverride={highlightOverride}
        />
        <AnatomicalMuscleNode
          geometry={geo.hamstringLeft}
          position={[0, -0.19, -0.020]}
          rotation={[-0.04, 0, -0.02]}
          scale={[legThickness * 0.90, 1.02, legThickness * 0.90]}
          muscleTag="hamstring"
          primaryMuscles={prim}
          secondaryMuscles={sec}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          highlightOverride={highlightOverride}
        />

        {/* Left Knee Joint & Lower Leg */}
        <group ref={leftKnee} position={[0, -0.38, 0]}>
          <mesh material={inactiveMat} position={[0, 0, 0]} scale={[0.92, 1.10, 0.94]} castShadow>
            <sphereGeometry args={[0.044, 20, 20]} />
          </mesh>
          <mesh geometry={geo.patella} material={inactiveMat} position={[0, 0, 0.028]} scale={[0.88, 0.90, 0.85]} castShadow />
          <AnatomicalMuscleNode
            geometry={geo.calfLeft}
            position={[0, -0.21, -0.012]}
            scale={[legThickness * 0.96, isFemale ? 1.24 : 1.14, legThickness * 0.96]}
            muscleTag="calf"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />
          <AvatarAthleticSneaker isLeft={true} isFemale={isFemale} />
        </group>
      </group>

      {/* Right Leg Chain */}
      <group ref={rightLeg} position={[hipOffset, 0.48, 0]}>
        <AvatarShortsLegSleeve
          isLeft={false}
          isFemale={isFemale}
          quadActive={quadActive}
          hamActive={hamActive}
          primaryColor={effHighlightPrimary}
          secondaryColor={effHighlightSecondary}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
        />
        <AnatomicalMuscleNode
          geometry={geo.quadRight}
          position={[0, -0.19, 0.012]}
          rotation={[0.04, 0, 0.02]}
          scale={[legThickness * 0.92, 1.02, legThickness * 0.92]}
          muscleTag="quad"
          primaryMuscles={prim}
          secondaryMuscles={sec}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          highlightOverride={highlightOverride}
        />
        <AnatomicalMuscleNode
          geometry={geo.hamstringRight}
          position={[0, -0.19, -0.020]}
          rotation={[-0.04, 0, 0.02]}
          scale={[legThickness * 0.90, 1.02, legThickness * 0.90]}
          muscleTag="hamstring"
          primaryMuscles={prim}
          secondaryMuscles={sec}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          highlightOverride={highlightOverride}
        />

        {/* Right Knee Joint & Lower Leg */}
        <group ref={rightKnee} position={[0, -0.38, 0]}>
          <mesh material={inactiveMat} position={[0, 0, 0]} scale={[0.92, 1.10, 0.94]} castShadow>
            <sphereGeometry args={[0.044, 20, 20]} />
          </mesh>
          <mesh geometry={geo.patella} material={inactiveMat} position={[0, 0, 0.028]} scale={[0.88, 0.90, 0.85]} castShadow />
          <AnatomicalMuscleNode
            geometry={geo.calfRight}
            position={[0, -0.21, -0.012]}
            scale={[legThickness * 0.96, isFemale ? 1.24 : 1.14, legThickness * 0.96]}
            muscleTag="calf"
            primaryMuscles={prim}
            secondaryMuscles={sec}
            isPlaying={isPlaying}
            playbackSpeed={playbackSpeed}
            highlightOverride={highlightOverride}
          />
          <AvatarAthleticSneaker isLeft={false} isFemale={isFemale} />
        </group>
      </group>
    </group>
    <AnatomicalFrustumCullingController sceneRef={rootGroup} enabled={true} />
  </MuscleHighlightContext.Provider>
);
}

// ============================================================================
// 2D FALLBACK VISUALIZER (If WebGL is unavailable on device)
// ============================================================================
function Anatomical2DFallback({
  exercise,
  gender,
  isPlaying,
}: {
  exercise: DetailedExercise;
  gender: 'male' | 'female';
  isPlaying: boolean;
}) {
  const isFemale = gender === 'female';
  return (
    <div className="w-full h-full relative flex flex-col items-center justify-center p-6 text-center select-none bg-[#0a0f1d]">
      <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-red-600 via-transparent to-transparent pointer-events-none" />
      
      <div className="relative z-10 w-full max-w-[240px] mx-auto mb-4">
        <svg viewBox="0 0 200 400" className="w-full h-auto drop-shadow-[0_0_25px_rgba(255,0,51,0.4)]">
          <circle cx="100" cy="36" r="22" fill="#cbd5e1" stroke="#00e5ff" strokeWidth="1.5" />
          <rect x="92" y="58" width="16" height="18" rx="4" fill="#94a3b8" />

          {/* Shoulders / Deltoids with Red Glow */}
          <ellipse
            cx={isFemale ? '64' : '56'}
            cy="84"
            rx={isFemale ? '14' : '18'}
            ry="14"
            fill="#ff0033"
            stroke="#00e5ff"
            strokeWidth="2"
            className={isPlaying ? 'animate-pulse' : ''}
          />
          <ellipse
            cx={isFemale ? '136' : '144'}
            cy="84"
            rx={isFemale ? '14' : '18'}
            ry="14"
            fill="#ff0033"
            stroke="#00e5ff"
            strokeWidth="2"
            className={isPlaying ? 'animate-pulse' : ''}
          />

          <path
            d={
              isFemale
                ? 'M 66 78 Q 100 86 134 78 L 126 138 Q 100 148 74 138 Z'
                : 'M 58 76 Q 100 84 142 76 L 132 142 Q 100 150 68 142 Z'
            }
            fill="#e2e8f0"
            stroke="#38bdf8"
            strokeWidth="1.5"
          />

          <rect x={isFemale ? '46' : '38'} y="98" width="16" height="85" rx="8" fill="#cbd5e1" />
          <rect x={isFemale ? '138' : '146'} y="98" width="16" height="85" rx="8" fill="#cbd5e1" />
          <rect
            x={isFemale ? '68' : '72'}
            y="144"
            width={isFemale ? '64' : '56'}
            height="38"
            rx="10"
            fill="#090d16"
          />
          <rect x="74" y="186" width="22" height="150" rx="10" fill="#cbd5e1" />
          <rect x="104" y="186" width="22" height="150" rx="10" fill="#cbd5e1" />
        </svg>
      </div>

      <div className="relative z-10 space-y-1.5">
        <h4 className="text-sm font-bold text-white tracking-wide">
          {exercise.name}
        </h4>
        <p className="text-xs text-red-400 font-mono">
          {exercise.primaryMuscles.join(' • ')}
        </p>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/80 border border-slate-700 text-[10px] text-slate-400 uppercase tracking-widest font-bold">
          <ShieldAlert className="w-3 h-3 text-red-400" />
          Modo 2D Otimizado ({isFemale ? 'Feminino ♀' : 'Masculino ♂'})
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// TOP MUSCLE FOCUS CAROUSEL COMPONENT
// ============================================================================
function MuscleFocusCarousel({
  primaryMuscles,
  secondaryMuscles = [],
  category,
  activeTargetIndex = 1,
  onSelectTarget,
  highlightColor,
}: {
  primaryMuscles: string[];
  secondaryMuscles?: string[];
  category: string;
  activeTargetIndex: number;
  onSelectTarget: (index: number) => void;
  highlightColor?: string;
}) {
  const mainMuscle = primaryMuscles[0] || 'Peito';
  const displayTitle = (mainMuscle.toLowerCase().includes('peit') || mainMuscle.toLowerCase().includes('chest'))
    ? (activeTargetIndex === 0 ? 'PEITORAL MÉDIO' : activeTargetIndex === 1 ? 'PEITORAL COMPLETO' : 'PEITORAL SUPERIOR')
    : (mainMuscle === 'Core' ? 'Abdômen' : mainMuscle).toUpperCase();

  const neonColors = ['#ec4899', '#f97316', '#eab308'];
  const activeColor = highlightColor || neonColors[activeTargetIndex % 3];

  return (
    <div className="flex flex-col items-center gap-1.5 pointer-events-auto">
      {/* Title above carousel matching prints */}
      <div className="text-[11px] sm:text-xs font-black tracking-widest text-white/95 uppercase drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
        {displayTitle}
      </div>

      {/* 3 Muscle Cards Carousel with Neon Glow Frame */}
      <div className="flex items-center justify-center gap-2 px-3 py-1.5 rounded-2xl bg-black/60 backdrop-blur-md border border-white/10 shadow-2xl">
        {[
          { label: 'Médio', index: 0, sub: 'Foco Central' },
          { label: 'Completo', index: 1, sub: 'Peitoral todo' },
          { label: 'Superior', index: 2, sub: 'Foco superior' },
        ].map((item) => {
          const isActive = activeTargetIndex === item.index;
          return (
            <button
              key={item.index}
              type="button"
              onClick={() => onSelectTarget(item.index)}
              className={`w-14 h-16 sm:w-16 sm:h-18 rounded-xl flex flex-col items-center justify-center p-1 transition-all cursor-pointer ${
                isActive
                  ? 'border-2 scale-105 shadow-lg bg-black/80'
                  : 'border border-white/10 opacity-55 hover:opacity-85 bg-black/40'
              }`}
              style={{
                borderColor: isActive ? activeColor : 'rgba(255,255,255,0.1)',
                boxShadow: isActive ? `0 0 16px ${activeColor}55` : undefined,
              }}
            >
              <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white">
                <svg viewBox="0 0 24 24" className="w-6 h-6 fill-none stroke-current" strokeWidth="1.8">
                  <path d="M4 8l4-2 4 2 4-2 4 2v6l-4 4-4-2-4 2-4-4V8z" />
                </svg>
              </div>
              <span className="text-[9px] font-bold uppercase text-white/90">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Sets / Reps Counter at Bottom matching prints */}
      <div className="text-[10px] font-mono font-bold tracking-wider text-slate-400">
        3x10-15
      </div>
    </div>
  );
}

function AvatarStudioEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      const pmrem = new THREE.PMREMGenerator(gl);
      const roomEnv = new RoomEnvironment();
      envTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      if ('environmentIntensity' in scene) {
        (scene as any).environmentIntensity = 0.42;
      }
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Ignore in headless/non-PMREM contexts
    }
    return () => {
      if (envTarget) {
        if (scene.environment === envTarget.texture) {
          scene.environment = null;
        }
        envTarget.dispose();
      }
    };
  }, [gl, scene]);
  return null;
}

// ============================================================================
// CLASS IMPLEMENTATION: AvatarAnatomico
// Implements AvatarAnatomicoRef and uses React Three Fiber Canvas with
// Global State consistency across all views.
// ============================================================================

export class AvatarAnatomico
  extends Component<AvatarAnatomicoProps, AvatarAnatomicoState>
  implements AvatarAnatomicoRef
{
  private static instance: AvatarAnatomico | null = null;
  private orbitControlsRef = createRef<any>();
  private unsubscribeGlobalStore?: () => void;
  private sequenceTimeouts: NodeJS.Timeout[] = [];

  constructor(props: AvatarAnatomicoProps) {
    super(props);

    // Initial gender detection from:
    // 1. Explicit prop gender
    // 2. User profile gender
    // 3. Global store snapshot
    const globalSnap = avatarGlobalStore.getSnapshot();
    const resolvedGender: 'male' | 'female' = props.gender
      ? normalizeGender(props.gender)
      : props.profile?.gender
      ? normalizeGender(props.profile.gender)
      : globalSnap.gender;

    // Resolve exercise from catalog or props
    let resolvedExercise: DetailedExercise;
    if (typeof props.exercise === 'object' && props.exercise !== null) {
      resolvedExercise = props.exercise;
    } else if (typeof props.catalogExercise === 'object' && props.catalogExercise !== null) {
      resolvedExercise = props.catalogExercise;
    } else if (typeof props.exercise === 'string') {
      resolvedExercise = getExerciseById(props.exercise) || EXERCISE_DATABASE[0];
    } else if (typeof props.catalogExercise === 'string') {
      resolvedExercise = getExerciseById(props.catalogExercise) || EXERCISE_DATABASE[0];
    } else if (props.exerciseId) {
      resolvedExercise = getExerciseById(props.exerciseId) || EXERCISE_DATABASE[0];
    } else {
      resolvedExercise = getExerciseById('seated-lateral-raises') || EXERCISE_DATABASE[0];
    }

    // Merge custom muscleData if supplied
    if (props.muscleData) {
      resolvedExercise = {
        ...resolvedExercise,
        name: props.muscleData.exerciseName || resolvedExercise.name,
        primaryMuscles: props.muscleData.primaryMuscles || resolvedExercise.primaryMuscles,
        secondaryMuscles: props.muscleData.secondaryMuscles || resolvedExercise.secondaryMuscles,
        category: props.muscleData.category || resolvedExercise.category,
        highlightColorPrimary: props.muscleData.highlightColorPrimary || resolvedExercise.highlightColorPrimary || '#ff0033',
        highlightColorSecondary: props.muscleData.highlightColorSecondary || resolvedExercise.highlightColorSecondary || '#ff6a00',
      };
    }

    // Safe WebGL check
    const webglAvailable = typeof window !== 'undefined' ? (() => {
      try {
        const c = document.createElement('canvas');
        return Boolean(c.getContext('webgl') || c.getContext('experimental-webgl'));
      } catch {
        return false;
      }
    })() : true;

    this.state = {
      gender: resolvedGender,
      cameraView: props.cameraView || globalSnap.cameraView,
      isPlaying: props.isPlaying !== undefined ? props.isPlaying : globalSnap.isPlaying,
      playbackSpeed: props.playbackSpeed || globalSnap.playbackSpeed,
      exercise: resolvedExercise,
      highlightedMuscles: [],
      highlightMode: props.highlightMode || globalSnap.highlightMode || 'all',
      highlightColorPrimary: props.uHighlightColorPrimary || props.highlightColorPrimary || resolvedExercise.highlightColorPrimary || '#ff0033',
      highlightColorSecondary: props.uHighlightColorSecondary || props.highlightColorSecondary || resolvedExercise.highlightColorSecondary || '#ff6a00',
      hoveredMuscle: null,
      pulsingMuscle: null,
      activeTargetIndex: 1,
      webglAvailable,
      performanceMode: props.performanceMode || 'auto',
      isZoomedLOD: props.cameraView === 'detail',
      cameraDistance: 3.4,
      currentFps: 60,
      mixamoFailed: false,
      mixamoLoading: true,
      mixamoProgress: 0,
    };

    AvatarAnatomico.instance = this;
  }

  // ==========================================================================
  // STATIC UTILITIES & GLOBAL ACCESSORS
  // ==========================================================================
  public static getInstance(): AvatarAnatomico | null {
    return AvatarAnatomico.instance;
  }

  public static getGlobalState() {
    return avatarGlobalStore.getSnapshot();
  }

  public static setGlobalGender(gender: AvatarGender) {
    avatarGlobalStore.setGender(normalizeGender(gender));
  }

  public static toggleGlobalGender(): 'male' | 'female' {
    return avatarGlobalStore.toggleGender();
  }

  public static setGlobalCameraView(view: AvatarCameraViewType) {
    avatarGlobalStore.setCameraView(view);
  }

  public static setGlobalHighlightMode(mode: MuscleHighlightMode) {
    avatarGlobalStore.setHighlightMode(mode);
  }

  // ==========================================================================
  // LIFECYCLE
  // ==========================================================================
  componentDidMount() {
    AvatarAnatomico.instance = this;

    // Sync profile gender with global store
    if (this.props.profile) {
      avatarGlobalStore.syncWithUserProfile(this.props.profile);
    }

    // Preload both male and female Draco GLTF models into video memory pool
    const prof = this.props.profile as any;
    const mUrl = this.props.maleModelUrl || prof?.maleModelUrl || (prof?.gender === 'male' ? prof?.modelUrl : undefined);
    const fUrl = this.props.femaleModelUrl || prof?.femaleModelUrl || (prof?.gender === 'female' ? prof?.modelUrl : undefined);
    if (mUrl || fUrl) {
      avatarModelPool.preloadBothGenders(mUrl, fUrl);
    }

    // Subscribe to global avatar state so changes anywhere sync here
    this.unsubscribeGlobalStore = avatarGlobalStore.subscribe(() => {
      const snap = avatarGlobalStore.getSnapshot();
      this.setState((prev) => {
        // If prop didn't explicitly override gender, follow global store
        const nextGender = this.props.gender ? normalizeGender(this.props.gender) : snap.gender;
        const nextHighlightMode = this.props.highlightMode || snap.highlightMode;
        if (prev.gender !== nextGender || prev.highlightMode !== nextHighlightMode) {
          const genderChanged = prev.gender !== nextGender;
          return {
            gender: nextGender,
            highlightMode: nextHighlightMode,
            mixamoFailed: genderChanged ? false : prev.mixamoFailed,
            mixamoLoading: genderChanged ? true : prev.mixamoLoading,
            mixamoProgress: genderChanged ? 0 : prev.mixamoProgress,
          };
        }
        return null;
      });
    });
  }

  componentDidUpdate(prevProps: AvatarAnatomicoProps) {
    // Sync if user profile changed
    if (this.props.profile !== prevProps.profile && this.props.profile) {
      avatarGlobalStore.syncWithUserProfile(this.props.profile);
    }

    // Sync if explicit gender prop changed
    if (this.props.gender && this.props.gender !== prevProps.gender) {
      const nextG = normalizeGender(this.props.gender);
      if (nextG !== this.state.gender) {
        this.setState({ gender: nextG, mixamoFailed: false, mixamoLoading: true, mixamoProgress: 0 });
        avatarGlobalStore.setGender(nextG);
      }
    }

    // Sync if highlightMode prop changed
    if (this.props.highlightMode && this.props.highlightMode !== prevProps.highlightMode) {
      this.setState({ highlightMode: this.props.highlightMode });
      avatarGlobalStore.setHighlightMode(this.props.highlightMode);
    }

    // Sync if cameraView prop changed
    if (this.props.cameraView && this.props.cameraView !== prevProps.cameraView) {
      this.setState({ cameraView: this.props.cameraView });
    }

    // Sync if isPlaying prop changed
    if (this.props.isPlaying !== undefined && this.props.isPlaying !== prevProps.isPlaying) {
      this.setState({ isPlaying: this.props.isPlaying });
    }

    // Sync if playbackSpeed prop changed
    if (this.props.playbackSpeed !== undefined && this.props.playbackSpeed !== prevProps.playbackSpeed) {
      this.setState({ playbackSpeed: this.props.playbackSpeed });
    }

    // Sync if performanceMode prop changed
    if (this.props.performanceMode !== undefined && this.props.performanceMode !== prevProps.performanceMode) {
      this.setState({ performanceMode: this.props.performanceMode });
    }

    // Sync if primary or secondary highlight color props changed
    const nextPrimaryColor = this.props.uHighlightColorPrimary || this.props.highlightColorPrimary;
    const prevPrimaryColor = prevProps.uHighlightColorPrimary || prevProps.highlightColorPrimary;
    if (nextPrimaryColor && nextPrimaryColor !== prevPrimaryColor) {
      this.setState({ highlightColorPrimary: nextPrimaryColor });
    }

    const nextSecondaryColor = this.props.uHighlightColorSecondary || this.props.highlightColorSecondary;
    const prevSecondaryColor = prevProps.uHighlightColorSecondary || prevProps.highlightColorSecondary;
    if (nextSecondaryColor && nextSecondaryColor !== prevSecondaryColor) {
      this.setState({ highlightColorSecondary: nextSecondaryColor });
    }

    // Sync exercise, catalogExercise, or muscleData prop
    if (
      this.props.exercise !== prevProps.exercise ||
      this.props.catalogExercise !== prevProps.catalogExercise ||
      this.props.exerciseId !== prevProps.exerciseId ||
      this.props.muscleData !== prevProps.muscleData
    ) {
      if (this.props.muscleData && this.props.muscleData !== prevProps.muscleData) {
        this.loadExerciseMuscleData(this.props.muscleData);
      } else {
        const targetEx = this.props.exercise || this.props.catalogExercise || this.props.exerciseId;
        if (targetEx) {
          this.setExercise(targetEx);
        }
      }
    }
  }

  componentWillUnmount() {
    if (this.unsubscribeGlobalStore) {
      this.unsubscribeGlobalStore();
    }
    this.clearSequenceTimeouts();
    if (AvatarAnatomico.instance === this) {
      AvatarAnatomico.instance = null;
    }
  }

  private clearSequenceTimeouts() {
    this.sequenceTimeouts.forEach((t) => clearTimeout(t));
    this.sequenceTimeouts = [];
  }

  // ==========================================================================
  // IMPERATIVE METHODS (AvatarAnatomicoRef Interface)
  // ==========================================================================
  public play = () => {
    this.setState({ isPlaying: true });
    avatarGlobalStore.setPlaying(true);
    if (this.props.onTogglePlay) this.props.onTogglePlay(true);
  };

  public pause = () => {
    this.setState({ isPlaying: false });
    avatarGlobalStore.setPlaying(false);
    if (this.props.onTogglePlay) this.props.onTogglePlay(false);
  };

  public togglePlay = () => {
    const next = !this.state.isPlaying;
    this.setState({ isPlaying: next });
    avatarGlobalStore.setPlaying(next);
    if (this.props.onTogglePlay) this.props.onTogglePlay(next);
  };

  public setPlaybackSpeed = (speed: number) => {
    this.setState({ playbackSpeed: speed });
    avatarGlobalStore.setPlaybackSpeed(speed);
  };

  public setCameraView = (view: 'front' | 'side' | 'detail' | 'back' | 'top') => {
    this.setState({ cameraView: view });
    avatarGlobalStore.setCameraView(view);
  };

  public setGender = (gender: AvatarGender) => {
    const norm = normalizeGender(gender);
    this.setState({ gender: norm, mixamoFailed: false, mixamoLoading: true, mixamoProgress: 0 });
    avatarGlobalStore.setGender(norm);
    if (this.props.onGenderChange) this.props.onGenderChange(norm);
  };

  public toggleGender = () => {
    const next = this.state.gender === 'male' ? 'female' : 'male';
    this.setGender(next);
  };

  public setMuscleHover = (muscle: string | null) => {
    this.setState({ hoveredMuscle: muscle });
    avatarGlobalStore.setHoveredMuscle(muscle);
    if (this.props.onMuscleHover) this.props.onMuscleHover(muscle);
  };

  public setMusclePulse = (muscle: string | null, isPulsing = true) => {
    const target = isPulsing ? muscle : null;
    this.setState({ pulsingMuscle: target });
    avatarGlobalStore.setPulsingMuscle(target);
  };

  public highlightMuscles = (muscles: string[]) => {
    this.clearSequenceTimeouts();
    this.setState({ highlightedMuscles: muscles });
    avatarGlobalStore.setHighlightedMuscles(muscles);
  };

  public clearHighlights = () => {
    this.clearSequenceTimeouts();
    this.setState({
      highlightedMuscles: [],
      hoveredMuscle: null,
      pulsingMuscle: null,
    });
    avatarGlobalStore.setHighlightedMuscles([]);
    avatarGlobalStore.setHoveredMuscle(null);
    avatarGlobalStore.setPulsingMuscle(null);
  };

  public triggerMuscleSequence = (steps: MuscleHighlightSequenceStep[]) => {
    this.clearSequenceTimeouts();
    if (!steps || steps.length === 0) return;
    let accumulatedTime = 0;
    steps.forEach((step) => {
      const timeout = setTimeout(() => {
        this.setState({
          highlightedMuscles: [step.muscle],
          pulsingMuscle: step.muscle,
        });
        avatarGlobalStore.setHighlightedMuscles([step.muscle]);
        avatarGlobalStore.setPulsingMuscle(step.muscle);
      }, accumulatedTime);
      this.sequenceTimeouts.push(timeout);
      accumulatedTime += step.durationMs;
    });

    const endTimeout = setTimeout(() => {
      this.clearHighlights();
    }, accumulatedTime);
    this.sequenceTimeouts.push(endTimeout);
  };

  public triggerAnimationCycle = (exerciseId?: string) => {
    if (exerciseId) {
      this.setExercise(exerciseId);
    }
    this.play();
  };

  public playAnimation = (name: string) => {
    this.setExercise(name);
    this.play();
  };

  public setAnimation = (animationName: string) => {
    this.setExercise(animationName);
    this.play();
  };

  public setHighlightMode = (mode: MuscleHighlightMode) => {
    this.setState({ highlightMode: mode });
    avatarGlobalStore.setHighlightMode(mode);
  };

  public highlightPrimaryOnly = () => {
    this.setHighlightMode('primary-only');
  };

  public highlightSecondaryOnly = () => {
    this.setHighlightMode('secondary-only');
  };

  public highlightAll = () => {
    this.setHighlightMode('all');
  };

  public setHighlightColorPrimary = (color: string) => {
    this.setState({ highlightColorPrimary: color });
  };

  public setHighlightColorSecondary = (color: string) => {
    this.setState({ highlightColorSecondary: color });
  };

  public setHighlightColors = (primary?: string, secondary?: string) => {
    this.setState((prev) => ({
      highlightColorPrimary: primary ?? prev.highlightColorPrimary,
      highlightColorSecondary: secondary ?? prev.highlightColorSecondary,
    }));
  };

  /** Dynamically calculate contrast ratio for primary or secondary muscle highlights against avatar skin */
  public getContrastRatio = (
    type: 'primary' | 'secondary' = 'primary',
    options?: LightingContrastOptions
  ): ContrastRatioResult => {
    const color =
      type === 'primary'
        ? this.state.highlightColorPrimary || '#ff0033'
        : this.state.highlightColorSecondary || '#ff6a00';
    return calculateMuscleSkinContrastRatio(color, '#d4d8e5', options);
  };

  /** Verify that current muscle highlight colors maintain readable contrast against avatar skin in all lighting */
  public ensureReadableContrast = (
    type: 'primary' | 'secondary' = 'primary',
    options?: LightingContrastOptions
  ): boolean => {
    return this.getContrastRatio(type, options).isReadable;
  };

  /** Load and overlay muscle data directly from exercise catalog by ID, exercise object, or custom muscle data */
  public loadExerciseMuscleData = (data: string | DetailedExercise | ExerciseMuscleData) => {
    if (typeof data === 'string') {
      this.setExercise(data);
      return;
    }
    if ('id' in data && (data as any).id) {
      this.setExercise(data as DetailedExercise);
      return;
    }
    const prevEx = this.state.exercise;
    const emd = data as ExerciseMuscleData;
    const dex = data as DetailedExercise;
    const updatedEx: DetailedExercise = {
      ...prevEx,
      name: dex.name || emd.exerciseName || prevEx.name,
      primaryMuscles: data.primaryMuscles || prevEx.primaryMuscles,
      secondaryMuscles: data.secondaryMuscles || prevEx.secondaryMuscles,
      category: data.category || prevEx.category,
      categoryLabel: data.categoryLabel || prevEx.categoryLabel,
      highlightColorPrimary: data.highlightColorPrimary || prevEx.highlightColorPrimary || '#ff0033',
      highlightColorSecondary: data.highlightColorSecondary || prevEx.highlightColorSecondary || '#ff6a00',
    };
    this.setState({
      exercise: updatedEx,
      highlightColorPrimary: updatedEx.highlightColorPrimary,
      highlightColorSecondary: updatedEx.highlightColorSecondary,
    });
  };

  /** Set biomechanical target muscles and synergists dynamically with optional custom highlight colors */
  public setBiomechanicalMuscles = (
    primary: string[],
    secondary: string[] = [],
    colors?: { primary?: string; secondary?: string }
  ) => {
    this.setState((prev) => ({
      exercise: {
        ...prev.exercise,
        primaryMuscles: primary,
        secondaryMuscles: secondary,
        highlightColorPrimary: colors?.primary || prev.highlightColorPrimary || '#ff0033',
        highlightColorSecondary: colors?.secondary || prev.highlightColorSecondary || '#ff6a00',
      },
      highlightColorPrimary: colors?.primary || prev.highlightColorPrimary,
      highlightColorSecondary: colors?.secondary || prev.highlightColorSecondary,
    }));
  };

  /** Get current biomechanical overlay status with resolved muscle regions and active colors */
  public getBiomechanicalOverlayStatus = () => {
    const { exercise, highlightColorPrimary, highlightColorSecondary } = this.state;
    return {
      exerciseName: exercise.name,
      exerciseId: exercise.id,
      primaryMuscles: exercise.primaryMuscles,
      secondaryMuscles: exercise.secondaryMuscles,
      highlightColorPrimary: highlightColorPrimary || exercise.highlightColorPrimary || '#ff0033',
      highlightColorSecondary: highlightColorSecondary || exercise.highlightColorSecondary || '#ff6a00',
      activeShaderMuscles: {
        primary: exercise.primaryMuscles,
        secondary: exercise.secondaryMuscles,
      },
    };
  };

  /** Validate consistency between highlighted muscles and the selected exercise/animation */
  public validateMuscleConsistency = () => {
    const { exercise } = this.state;
    const expectedPrimary = exercise.primaryMuscles || [];
    const expectedSecondary = exercise.secondaryMuscles || [];
    
    // Retrieve current biomechanical overlay status (activeShaderMuscles)
    const { activeShaderMuscles } = this.getBiomechanicalOverlayStatus();
    const actualPrimary = activeShaderMuscles.primary;
    const actualSecondary = activeShaderMuscles.secondary;

    const discrepancies: string[] = [];

    // Check primary muscles mismatch between exercise definition and active shader nodes
    const primaryMismatch = expectedPrimary.some(m => !actualPrimary.includes(m)) || 
                           actualPrimary.some(m => !expectedPrimary.includes(m));
    if (primaryMismatch) {
      discrepancies.push(`Mismatch between exercise primary muscles and active biomechanical shader nodes.`);
    }

    const dbExercise = getExerciseById(exercise.id);
    if (dbExercise) {
      const dbPrimary = dbExercise.primaryMuscles || [];
      const hasMismatch = expectedPrimary.some(m => !dbPrimary.includes(m)) || dbPrimary.some(m => !expectedPrimary.includes(m));
      if (hasMismatch) {
        discrepancies.push(`Exercise ID '${exercise.id}' primary muscles mismatch with exercise database records.`);
      }
    } else if (exercise.id && exercise.id !== 'custom') {
      discrepancies.push(`Exercise ID '${exercise.id}' not found in exercise database.`);
    }

    if (exercise.animationAsset) {
      const animName = exercise.animationAsset.toLowerCase();
      const exName = exercise.name.toLowerCase();
      if (!animName && !exName) {
        discrepancies.push(`Exercise animation asset missing or unlinked for '${exercise.name}'.`);
      }
    }

    const isConsistent = discrepancies.length === 0;

    return {
      isConsistent,
      discrepancies,
      expectedPrimary,
      actualPrimary,
      expectedSecondary,
      actualSecondary,
    };
  };

  public setExercise = (exercise: DetailedExercise | string) => {
    let resolved: DetailedExercise | undefined;
    if (typeof exercise === 'object' && exercise !== null) {
      resolved = exercise;
    } else if (typeof exercise === 'string') {
      resolved = getExerciseById(exercise);
    }
    if (resolved) {
      this.setState({
        exercise: resolved,
        highlightColorPrimary: resolved.highlightColorPrimary || '#ff0033',
        highlightColorSecondary: resolved.highlightColorSecondary || '#ff6a00',
      });
      avatarGlobalStore.setActiveExerciseId(resolved.id);
    }
  };

  public getCurrentState = () => {
    const {
      exercise,
      gender,
      isPlaying,
      playbackSpeed,
      cameraView,
      highlightedMuscles,
      highlightMode,
      highlightColorPrimary,
      highlightColorSecondary,
      hoveredMuscle,
      pulsingMuscle,
    } = this.state;

    const primaryColor = highlightColorPrimary || '#ff0033';
    const secondaryColor = highlightColorSecondary || '#ff6a00';
    const contrastPrimary = calculateMuscleSkinContrastRatio(primaryColor, '#d4d8e5');
    const contrastSecondary = calculateMuscleSkinContrastRatio(secondaryColor, '#d4d8e5');

    return {
      gender,
      isPlaying,
      playbackSpeed,
      cameraView,
      exerciseId: exercise.id,
      primaryMuscles: exercise.primaryMuscles,
      secondaryMuscles: exercise.secondaryMuscles,
      highlightedMuscles,
      highlightMode,
      highlightColorPrimary,
      highlightColorSecondary,
      hoveredMuscle,
      pulsingMuscle,
      contrastRatioPrimary: contrastPrimary.ratio,
      contrastRatioSecondary: contrastSecondary.ratio,
      contrastPrimaryReadable: contrastPrimary.isReadable,
      contrastSecondaryReadable: contrastSecondary.isReadable,
    };
  };

  private handleSelectMuscleTarget = (index: number) => {
    this.setState({ activeTargetIndex: index });
    if (index === 0) {
      // Visão Geral / Sinergistas e Primários
      this.setCameraView('front');
      this.setHighlightMode('all');
    } else if (index === 1) {
      // Foco Principal: Apenas músculo primário em vermelho neon
      this.setCameraView('front');
      this.setHighlightMode('primary-only');
    } else if (index === 2) {
      // Zoom Biomecânico / Detalhe
      this.setCameraView('detail');
    }
  };

  // ==========================================================================
  // RENDER METHOD (REACT THREE FIBER CANVAS)
  // ==========================================================================
  render() {
    const {
      modelUrl,
      maleModelUrl,
      femaleModelUrl,
      enableOrbitControls = true,
      isMirrorMode,
      highlightMuscleOverride,
      primaryMuscles: primProp,
      secondaryMuscles: secProp,
      onMuscleHover,
      onMuscleClick,
      onCycleUpdate,
      className = '',
      showReferenceControls,
      showOverlayBadges,
    } = this.props;

    const {
      gender,
      cameraView,
      isPlaying,
      playbackSpeed,
      exercise,
      highlightedMuscles,
      highlightMode,
      highlightColorPrimary,
      highlightColorSecondary,
      hoveredMuscle,
      pulsingMuscle,
      activeTargetIndex,
      webglAvailable,
    } = this.state;

    // Resolve custom GLTF model URL only if an explicit external model asset was provided
    const prof = this.props.profile as any;
    const profileMaleUrl = prof?.maleModelUrl || (prof?.gender === 'male' ? prof?.modelUrl : undefined);
    const profileFemaleUrl = prof?.femaleModelUrl || (prof?.gender === 'female' ? prof?.modelUrl : undefined);

    const activeMaleUrl = maleModelUrl || profileMaleUrl;
    const activeFemaleUrl = femaleModelUrl || profileFemaleUrl;

    const resolvedModelUrl = modelUrl || (gender === 'female' ? activeFemaleUrl : activeMaleUrl);

    // Merge muscles with optional muscleMap dictionary lookup
    const { muscleMap } = this.props;
    let mappedPrimary = primProp || exercise.primaryMuscles;
    let mappedSecondary = secProp || exercise.secondaryMuscles;

    if (muscleMap) {
      const exKey = exercise.id || exercise.name;
      const mapped = muscleMap[exKey] || (exercise.id ? muscleMap[exercise.id] : undefined) || (exercise.name ? muscleMap[exercise.name] : undefined);
      if (mapped) {
        if (mapped.primaryMuscles) mappedPrimary = mapped.primaryMuscles;
        if (mapped.secondaryMuscles) mappedSecondary = mapped.secondaryMuscles;
      }
    }

    const effectivePrimary = highlightedMuscles.length > 0
      ? highlightedMuscles
      : mappedPrimary;
    const effectiveSecondary = mappedSecondary;

    const effectiveHighlightPrimary =
      highlightColorPrimary ||
      this.props.uHighlightColorPrimary ||
      this.props.highlightColorPrimary ||
      exercise.highlightColorPrimary ||
      '#ff0033';

    const effectiveHighlightSecondary =
      highlightColorSecondary ||
      this.props.uHighlightColorSecondary ||
      this.props.highlightColorSecondary ||
      exercise.highlightColorSecondary ||
      '#ff6a00';

    const userProfile = this.props.profile;
    const lodStats = getOptimalAvatarLOD(this.state.performanceMode || this.props.performanceMode);
    const realtimeHr = this.props.realtimeHeartRate || 0;
    const profileHr = userProfile?.averageHeartRate || userProfile?.heartRate || userProfile?.restingHeartRate || 0;
    const activeHeartRate = realtimeHr > 0 ? realtimeHr : (profileHr > 0 ? profileHr : 115);
    const heartRateMultiplier = activeHeartRate > 0 ? Math.max(0.6, Math.min(2.4, activeHeartRate / 85)) : 1.0;
    const basePace = this.props.exercisePace ?? playbackSpeed;
    const effectiveExercisePace = basePace * heartRateMultiplier;

    const exerciseWithMuscles: DetailedExercise = {
      ...exercise,
      primaryMuscles: effectivePrimary,
      secondaryMuscles: effectiveSecondary,
      highlightColorPrimary: effectiveHighlightPrimary,
      highlightColorSecondary: effectiveHighlightSecondary,
    };

    return (
      <div
        className={`w-full h-full relative select-none overflow-hidden bg-gradient-to-b from-[#0a0e17] via-[#09111c] to-[#040810] ${
          isMirrorMode ? 'scale-x-[-1]' : ''
        } ${className}`}
      >
        {/* ================================================================ */}
        {/* 1. TOP MUSCLE FOCUS CAROUSEL                                     */}
        {/* ================================================================ */}
        {showReferenceControls && (
          <div className="absolute top-4 inset-x-0 z-20 flex justify-center pointer-events-none">
            <MuscleFocusCarousel
              primaryMuscles={exerciseWithMuscles.primaryMuscles}
              secondaryMuscles={exerciseWithMuscles.secondaryMuscles}
              category={exerciseWithMuscles.category}
              activeTargetIndex={activeTargetIndex}
              onSelectTarget={this.handleSelectMuscleTarget}
              highlightColor={effectiveHighlightPrimary}
            />
          </div>
        )}

        {/* ================================================================ */}
        {/* 2. BOTTOM-LEFT "▶ Video" & "Estúdio 3D" PILL BUTTONS              */}
        {/* ================================================================ */}
        {showReferenceControls && (
          <div className="absolute bottom-5 left-5 z-20 pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                vibrate(10);
                this.togglePlay();
              }}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-black/85 hover:bg-black active:scale-95 text-white text-xs font-semibold backdrop-blur-md border border-white/10 shadow-2xl transition-all cursor-pointer"
              title={isPlaying ? 'Pausar Animação de Vídeo' : 'Iniciar Demonstração em Vídeo'}
            >
              {isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-white text-white" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-white text-white" />
              )}
              <span className="font-sans font-bold tracking-wide">Video</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                vibrate(12);
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(
                    new CustomEvent('app:openInteractiveAvatarStudio', {
                      detail: { exerciseId: exerciseWithMuscles.id }
                    })
                  );
                }
              }}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-950/85 hover:bg-emerald-900 active:scale-95 text-emerald-300 text-xs font-bold backdrop-blur-md border border-emerald-500/40 shadow-2xl transition-all cursor-pointer"
              title="Abrir Estúdio Interativo do Avatar 3D (Poses, Giro 360°, Músculos)"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>Estúdio 3D</span>
            </button>
          </div>
        )}

        {/* ================================================================ */}
        {/* 3. TOP-RIGHT GENDER & ANGLE CONTROLS                             */}
        {/* ================================================================ */}
        {showOverlayBadges && (
          <div className="absolute top-4 right-4 z-20 flex flex-wrap items-center justify-end gap-2 pointer-events-auto">
            {/* Muscle Highlight Mode Selector */}
            <div className="flex items-center rounded-full bg-slate-900/90 backdrop-blur-md border border-slate-700/80 p-0.5 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  playSfx('tap');
                  this.setHighlightMode('all');
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                  highlightMode === 'all'
                    ? 'bg-gradient-to-r from-red-600 to-orange-500 text-white shadow-md'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Destacar todos os músculos ativos (primários e secundários)"
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx('tap');
                  this.setHighlightMode('primary-only');
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                  highlightMode === 'primary-only'
                    ? 'bg-gradient-to-r from-red-600 to-red-500 text-white shadow-md'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Destacar apenas músculo primário (vermelho/laranja neon)"
              >
                Primário
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx('tap');
                  this.setHighlightMode('secondary-only');
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                  highlightMode === 'secondary-only'
                    ? 'bg-gradient-to-r from-amber-600 to-orange-500 text-white shadow-md'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="Destacar apenas músculos secundários (âmbar/laranja)"
              >
                Secundário
              </button>
            </div>

            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 backdrop-blur-md border border-red-500/30 text-xs font-semibold text-white shadow-lg" title={this.props.heartRateSource ? `Sincronizado via ${this.props.heartRateSource}` : 'Frequência Cardíaca (Média/Real-time)'}>
              <Activity className="w-3.5 h-3.5 text-red-500 animate-pulse" />
              <span className="font-mono font-bold text-red-400">{activeHeartRate}</span>
              <span className="text-[10px] text-slate-400">BPM</span>
            </div>

            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                vibrate(12);
                this.toggleGender();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 hover:bg-slate-800 backdrop-blur-md border border-slate-700/80 text-xs font-semibold text-white shadow-lg transition-all cursor-pointer active:scale-95"
              title="Alternar variante anatômica Masculina / Feminina"
            >
              <User className="w-3.5 h-3.5 text-cyan-400" />
              <span>{gender === 'female' ? 'Feminino ♀' : 'Masculino ♂'}</span>
            </button>

            {/* Dynamic Polygon LOD & Mobile Performance Optimization Button */}
            <button
              type="button"
              onClick={() => {
                playSfx('tap');
                vibrate(10);
                const nextMode = lodStats.mode === 'eco_mobile' ? 'high' : 'eco_mobile';
                this.setState({ performanceMode: nextMode });
                if (this.props.onPerformanceModeChange) {
                  this.props.onPerformanceModeChange(nextMode);
                }
              }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[10px] font-mono font-bold transition-all cursor-pointer active:scale-95 backdrop-blur-md border shadow-lg ${
                lodStats.mode === 'eco_mobile'
                  ? 'bg-emerald-950/80 hover:bg-emerald-900/90 border-emerald-500/50 text-emerald-300'
                  : 'bg-indigo-950/80 hover:bg-indigo-900/90 border-indigo-500/50 text-indigo-300'
              }`}
              title={`Modo de Renderização: ${lodStats.mode === 'eco_mobile' ? 'Eco Mobile Otimizado (17.2k Tris - 75% menos processamento GPU)' : 'Alta Resolução (68.5k Tris)'}. Clique para alternar.`}
            >
              <Zap className={`w-3 h-3 ${lodStats.mode === 'eco_mobile' ? 'text-emerald-400' : 'text-indigo-400'}`} />
              <span>{lodStats.mode === 'eco_mobile' ? 'Eco 17k' : '68k HQ'}</span>
            </button>

            {/* Dynamic Camera Zoom Level of Detail (LOD) Indicator */}
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[10px] font-mono font-bold transition-all backdrop-blur-md border shadow-lg ${
                this.state.isZoomedLOD
                  ? 'bg-amber-950/85 border-amber-500/60 text-amber-300'
                  : 'bg-cyan-950/85 border-cyan-500/50 text-cyan-300'
              }`}
              title={
                this.state.isZoomedLOD
                  ? 'LOD Zoom Ativo: Malha de alta fidelidade com texturas de contração muscular em tempo real'
                  : 'LOD Corpo Inteiro Ativo: Renderizando apenas grupos temáticos principais para máxima fluidez'
              }
            >
              {this.state.isZoomedLOD ? (
                <>
                  <Eye className="w-3 h-3 text-amber-400 animate-pulse" />
                  <span>LOD: Zoom (Contração 3D)</span>
                </>
              ) : (
                <>
                  <Layers className="w-3 h-3 text-cyan-400" />
                  <span>LOD: Corpo Inteiro</span>
                </>
              )}
            </div>

            {/* Oclusão Frustum & Instanciamento de Malhas Indicator */}
            <div
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[10px] font-mono font-bold bg-emerald-950/85 border border-emerald-500/50 text-emerald-300 backdrop-blur-md shadow-lg"
              title="Oclusão Frustum & Instanciamento 3D Ativos: apenas malhas no campo de visão são processadas pela GPU"
            >
              <Zap className="w-3 h-3 text-emerald-400" />
              <span>Oclusão & Instâncias: ON</span>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* 4. REACT THREE FIBER CANVAS 3D VIEWPORT                          */}
        {/* ================================================================ */}
        {webglAvailable ? (
          <Suspense
            fallback={
              <div className="w-full h-full flex flex-col items-center justify-center space-y-3 bg-[#0a0e17]">
                <div className="w-10 h-10 rounded-full border-2 border-red-500/30 border-t-red-500 animate-spin" />
                <p className="text-xs text-slate-400 font-mono tracking-wider">
                  Carregando Modelo Anatômico ({gender === 'female' ? 'Feminino' : 'Masculino'})...
                </p>
              </div>
            }
          >
            <Canvas
              shadows={lodStats.mode === 'high'}
              dpr={[1, typeof window !== 'undefined' ? Math.min(window.devicePixelRatio, lodStats.dprCap) : 1]}
              gl={{
                antialias: true,
                powerPreference: 'high-performance',
                alpha: true,
                toneMapping: THREE.ACESFilmicToneMapping,
                toneMappingExposure: 1.08,
                outputColorSpace: THREE.SRGBColorSpace,
                precision: lodStats.mode === 'eco_mobile' ? 'mediump' : 'highp',
                failIfMajorPerformanceCaveat: false,
              }}
              className="w-full h-full"
              onCreated={({ gl }) => {
                gl.domElement.addEventListener('webglcontextlost', (e) => {
                  e.preventDefault();
                  this.setState({ webglAvailable: false });
                });
              }}
            >
              <AvatarStudioEnvironment />
              <PerspectiveCamera makeDefault fov={40} position={[0.68, 0.88, 3.95]} />
              <CameraRig
                cameraView={cameraView}
                category={exerciseWithMuscles.category}
                enableOrbitControls={enableOrbitControls}
                orbitControlsRef={this.orbitControlsRef}
              />
              <DynamicLODCameraMonitor
                cameraView={cameraView}
                onLODUpdate={(isZoomed, distance) => {
                  if (this.state.isZoomedLOD !== isZoomed) {
                    this.setState({ isZoomedLOD: isZoomed, cameraDistance: distance });
                  }
                }}
              />
              <RealtimeFPSMonitor
                performanceMode={this.props.performanceMode || this.state.performanceMode}
                onFpsUpdate={(fps, recMode, isDowngraded) => {
                  if (this.state.currentFps !== fps) {
                    this.setState({ currentFps: fps });
                  }
                  if (this.props.onFpsUpdate) {
                    this.props.onFpsUpdate(fps, recMode, isDowngraded);
                  }
                }}
                onAutoAdaptLOD={(newMode) => {
                  this.setState({ performanceMode: newMode });
                  if (this.props.onPerformanceModeChange) {
                    this.props.onPerformanceModeChange(newMode);
                  }
                }}
              />

              {enableOrbitControls && (
                <OrbitControls
                  ref={this.orbitControlsRef}
                  enablePan={false}
                  minDistance={1.35}
                  maxDistance={6.2}
                  minPolarAngle={Math.PI / 18}
                  maxPolarAngle={Math.PI / 1.8}
                  enableDamping={true}
                  dampingFactor={0.08}
                />
              )}

              {/* Balanced Portrait Studio Lighting: cool slate sky / warm dark bounce */}
              <hemisphereLight args={['#e6eef9', '#222938', 0.62]} />

              {/* Soft Warm Key Light (front-right) with tight crisp shadow frustum */}
              <directionalLight
                position={[2.2, 3.6, 3.1]}
                intensity={1.72}
                color="#fff3e2"
                castShadow
                shadow-mapSize-width={1024}
                shadow-mapSize-height={1024}
                shadow-camera-left={-2.2}
                shadow-camera-right={2.2}
                shadow-camera-top={2.2}
                shadow-camera-bottom={-1.2}
                shadow-camera-near={0.5}
                shadow-camera-far={10}
                shadow-bias={-0.0002}
                shadow-normalBias={0.025}
                shadow-radius={4}
              />

              {/* Discreet Cool Fill Light (front-left) keeping face & fabric legible */}
              <directionalLight
                position={[-2.5, 2.0, 2.5]}
                intensity={0.78}
                color="#c7d9ee"
              />

              {/* Clean Edge Rim Light separating silhouette cleanly from dark studio background */}
              <directionalLight
                position={[-3.0, 2.4, -2.8]}
                intensity={1.05}
                color="#93c5fd"
              />
              {/* Subtle Warm Kicker Rim on opposite flank */}
              <directionalLight
                position={[3.0, 2.0, -2.5]}
                intensity={0.52}
                color="#fde68a"
              />

              {/* Gentle Soft Eye-Level Bounce Fill so smile, eyes & skin gradients read cleanly */}
              <pointLight position={[0.15, 0.85, 1.8]} intensity={0.22} color="#fff8f0" distance={4.2} />

              {/* Studio Floor Platform */}
              <StudioGymPlatform />
              <ContactShadows
                position={[0, -0.318, 0]}
                opacity={0.62}
                scale={3.0}
                blur={2.4}
                far={1.8}
                color="#020617"
              />

              {/* Gym Bench Props (if exercise is seated/lying/incline) */}
              <GymBench position={exerciseWithMuscles.position} />

              {/* 3D Anatomical Human Model: Mixamo GLB default (David/Jody), procedural mannequin fallback */}
              {activeMaleUrl || activeFemaleUrl || modelUrl ? (
                <PooledGLTFAnatomicalModel
                  maleModelUrl={activeMaleUrl || modelUrl}
                  femaleModelUrl={activeFemaleUrl || modelUrl}
                  modelUrl={resolvedModelUrl}
                  activeGender={gender}
                  animationAsset={this.props.animationAsset || exerciseWithMuscles.animationAsset}
                  isPlaying={isPlaying}
                  playbackSpeed={playbackSpeed}
                  exercisePace={effectiveExercisePace}
                  cameraView={cameraView === 'top' ? 'front' : cameraView}
                  activeMuscles={exerciseWithMuscles.primaryMuscles}
                  secondaryMuscles={exerciseWithMuscles.secondaryMuscles}
                  highlightMode={highlightMode}
                  uHighlightColorPrimary={effectiveHighlightPrimary}
                  uHighlightColorSecondary={effectiveHighlightSecondary}
                  highlightColorPrimary={effectiveHighlightPrimary}
                  highlightColorSecondary={effectiveHighlightSecondary}
                  hoveredMuscle={hoveredMuscle}
                  pulsingMuscle={pulsingMuscle}
                  onMuscleHover={onMuscleHover}
                  onMuscleClick={onMuscleClick}
                  isStretching={this.props.isStretching}
                  markers={this.props.markers}
                  onAddMarker={this.props.onAddMarker}
                />
              ) : !this.state.mixamoFailed ? (
                <MixamoAvatar
                  character={gender === 'female' ? 'jody' : 'david'}
                  exercise={exerciseWithMuscles}
                  isPlaying={isPlaying}
                  playbackSpeed={playbackSpeed}
                  highlightMode={highlightMode}
                  highlightColorPrimary={effectiveHighlightPrimary}
                  onProgress={(percent) => {
                    if (Math.abs(percent - this.state.mixamoProgress) >= 5 || percent === 100) {
                      this.setState({ mixamoProgress: percent });
                    }
                  }}
                  onLoaded={() => {
                    this.setState({ mixamoLoading: false, mixamoProgress: 100, mixamoFailed: false });
                  }}
                  onError={() => {
                    this.setState({ mixamoLoading: false, mixamoFailed: true });
                  }}
                  onCycleUpdate={onCycleUpdate}
                />
              ) : (
                <AnatomicalAvatarModel
                  exercise={exerciseWithMuscles}
                  gender={gender}
                  isPlaying={isPlaying}
                  playbackSpeed={playbackSpeed}
                  exercisePace={effectiveExercisePace}
                  cameraView={cameraView === 'top' ? 'front' : cameraView}
                  highlightMode={highlightMode}
                  uHighlightColorPrimary={effectiveHighlightPrimary}
                  uHighlightColorSecondary={effectiveHighlightSecondary}
                  highlightColorPrimary={effectiveHighlightPrimary}
                  highlightColorSecondary={effectiveHighlightSecondary}
                  highlightOverride={highlightedMuscles.length > 0 ? highlightedMuscles[0] : highlightMuscleOverride}
                  hoveredMuscle={hoveredMuscle}
                  pulsingMuscle={pulsingMuscle}
                  onCycleUpdate={onCycleUpdate}
                  positiveFeedback={this.props.positiveFeedback}
                  motivationalSmile={this.props.motivationalSmile}
                  lodScale={this.state.isZoomedLOD ? lodStats.lodScale : lodStats.lodScale * 0.65}
                  muscleDefinition={this.props.muscleDefinition ?? this.props.uMuscleDefinition ?? 1.0}
                  skinTexture={this.props.skinTexture ?? this.props.uSkinTexture ?? 0.5}
                  fatigueLevel={this.props.fatigueLevel ?? this.props.uFatigueLevel ?? 0.0}
                  isStretching={this.props.isStretching}
                  markers={this.props.markers}
                  onAddMarker={this.props.onAddMarker}
                  profile={this.props.profile}
                  xRayMode={this.props.xRayMode}
                />
              )}
            </Canvas>
          </Suspense>
        ) : (
          <Anatomical2DFallback
            exercise={exerciseWithMuscles}
            gender={gender}
            isPlaying={isPlaying}
          />
        )}

        {/* Discreet loading overlay while switching/loading Mixamo GLB assets */}
        {webglAvailable && !activeMaleUrl && !activeFemaleUrl && !modelUrl && this.state.mixamoLoading && !this.state.mixamoFailed && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#070d1e]/60 backdrop-blur-[2px]">
            <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-slate-950/90 border border-emerald-500/40 shadow-xl">
              <div className="w-4 h-4 rounded-full border-2 border-emerald-400/30 border-t-emerald-400 animate-spin" />
              <span className="text-[11px] font-mono text-emerald-200">
                Carregando {gender === 'female' ? 'Jody' : 'David'}{this.state.mixamoProgress > 5 && this.state.mixamoProgress < 100 ? ` (${this.state.mixamoProgress}%)` : '...'}
              </span>
            </div>
          </div>
        )}

        {/* Discreet fallback notice when GLB fails to load */}
        {webglAvailable && !activeMaleUrl && !activeFemaleUrl && !modelUrl && this.state.mixamoFailed && (
          <div className="pointer-events-none absolute top-11 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-amber-950/85 border border-amber-500/40 text-[10px] font-mono text-amber-200 shadow-lg whitespace-nowrap">
            Modelo realista indisponível — exibindo versão simplificada
          </div>
        )}
      </div>
    );
  }
}

export default AvatarAnatomico;
