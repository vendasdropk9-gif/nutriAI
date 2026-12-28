import { useSyncExternalStore } from 'react';
import { UserProfile } from '../types';
import {
  AvatarBodyBuildId,
  AvatarCustomizationConfig,
  AvatarHairColorId,
  AvatarHairStyleId,
  AvatarOutfitColorId, AvatarOutfitId,
  AvatarSkinToneId,
  extractCustomizationFromProfile,
  getBodyBuildPreset,
  getDefaultCustomizationForGender,
  getOutfitColorPreset,
  normalizeAvatarCustomization,
  switchAvatarCustomizationGender,
} from './avatarCustomization';
import { isValidHeight } from './profileValidation';

export type AvatarGenderType = 'male' | 'female';
export type AvatarCameraViewType = 'front' | 'side' | 'detail' | 'back' | 'top';
export type MuscleHighlightMode = 'all' | 'primary-only' | 'secondary-only' | 'none';

export type MicroExpressionType = 'none' | 'smile' | 'wink' | 'double_blink' | 'joy_nod' | 'eyebrow_raise' | 'celebrate';
export type SomatotypeType = 'ectomorph' | 'mesomorph' | 'endomorph';

export interface AvatarGlobalState {
  gender: AvatarGenderType;
  customization: AvatarCustomizationConfig;
  cameraView: AvatarCameraViewType;
  isPlaying: boolean;
  playbackSpeed: number;
  activeExerciseId: string;
  highlightedMuscles: string[];
  highlightMode: MuscleHighlightMode;
  hoveredMuscle: string | null;
  pulsingMuscle: string | null;
  heartRate: number;
  cycle: number;
  phase: 'concentric' | 'eccentric';
  breath: 'inhale' | 'exhale';
  positiveFeedback: boolean;
  motivationalSmile: number;
  isSpeaking: boolean;
  fatigueLevel: number;
  microExpressionType: MicroExpressionType;
  microExpressionIntensity: number;
  microExpressionTimestamp: number;
  // Morphing Corporal (Biotipo & Gordura)
  bodyFatPercentage: number;
  somatotype: SomatotypeType;
  heightCm: number;
  shoulderWaistRatio: number;
  // Outfit & Accessories Studio
  outfitTop: 'tank_top' | 'compression_shirt' | 'tshirt' | 'bare_chest';
  outfitBottom: 'shorts' | 'leggings' | 'jogger';
  outfitColor: string;
  accessories: {
    smartwatch: boolean;
    wristbands: boolean;
    liftingStraps: boolean;
  };
  // Malu 3D Emotional Expression & Real-time TTS Lip-Sync
  maluEmotion: MaluEmotionType;
  maluLipSync: {
    audioVolume: number;
    mouthOpen: number;
    mouthSpread: number;
    isSpeaking: boolean;
  };
}

export type MaluEmotionType = 
  | 'alegre' | 'happy' 
  | 'focada' | 'motivating' 
  | 'calma' | 'neutral' 
  | 'pensativa' | 'thoughtful';

const STORAGE_MALU_MOOD_KEY = 'nutriai_malu_mood_pref';

const STORAGE_GENDER_KEY = 'nutriai_avatar_gender_pref';
const STORAGE_CUSTOMIZATION_KEY = 'nutriai_avatar_customization_v1';
const STORAGE_BODYFAT_KEY = 'nutriai_avatar_bodyfat';
const STORAGE_SOMATOTYPE_KEY = 'nutriai_avatar_somatotype';
const STORAGE_HEIGHT_KEY = 'nutriai_avatar_height';
const STORAGE_SW_RATIO_KEY = 'nutriai_avatar_sw_ratio';

function getInitialGender(): AvatarGenderType {
  if (typeof window !== 'undefined') {
    try {
      const customStr = localStorage.getItem(STORAGE_CUSTOMIZATION_KEY);
      if (customStr) {
        const parsed = JSON.parse(customStr);
        if (parsed?.gender === 'male' || parsed?.gender === 'female') return parsed.gender;
      }
      const stored = localStorage.getItem(STORAGE_GENDER_KEY);
      if (stored === 'male' || stored === 'female') return stored;
      
      const profileStr = localStorage.getItem('nutri-profile');
      if (profileStr) {
        const p = JSON.parse(profileStr);
        const g = (p.gender || '').toLowerCase();
        if (g.includes('fem') || g.includes('mulher') || g === 'female' || g === 'f') {
          return 'female';
        }
      }
    } catch {
      // fallback
    }
  }
  return 'male';
}

function getInitialCustomization(gender: AvatarGenderType): AvatarCustomizationConfig {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(STORAGE_CUSTOMIZATION_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        return normalizeAvatarCustomization(parsed, gender);
      }
      const profileStr = localStorage.getItem('nutri-profile');
      if (profileStr) {
        const p = JSON.parse(profileStr) as UserProfile;
        const fromProfile = extractCustomizationFromProfile(p, gender);
        if (fromProfile) return fromProfile;
      }
    } catch {
      // fallback
    }
  }
  return getDefaultCustomizationForGender(gender);
}

function getInitialBodyFat(gender: AvatarGenderType): number {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(STORAGE_BODYFAT_KEY);
      if (stored) {
        const num = Number(stored);
        if (!isNaN(num) && num >= 5 && num <= 45) return num;
      }
    } catch {}
  }
  return gender === 'female' ? 20 : 14;
}

function getInitialSomatotype(): SomatotypeType {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(STORAGE_SOMATOTYPE_KEY) as SomatotypeType;
      if (stored === 'ectomorph' || stored === 'mesomorph' || stored === 'endomorph') return stored;
    } catch {}
  }
  return 'mesomorph';
}

function getInitialHeight(): number {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(STORAGE_HEIGHT_KEY);
      if (stored) {
        const num = Number(stored);
        if (!isNaN(num) && num >= 130 && num <= 220) return num;
      }
      const profileStr = localStorage.getItem('nutri-profile');
      if (profileStr) {
        const p = JSON.parse(profileStr);
        if (isValidHeight(p.height)) return Number(p.height);
      }
    } catch {}
  }
  return 175;
}

function getInitialSWRatio(): number {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(STORAGE_SW_RATIO_KEY);
      if (stored) {
        const num = Number(stored);
        if (!isNaN(num) && num >= 0.7 && num <= 1.8) return num;
      }
    } catch {}
  }
  return 1.2;
}

class AvatarGlobalStateStore {
  private initialGender = getInitialGender();
  private initialCustomization = getInitialCustomization(this.initialGender);
  private lastSyncedProfileUid: string | null = null;
  private lastSyncedCustomizationJson: string | null = null;
  private state: AvatarGlobalState = {
    gender: this.initialCustomization.gender,
    customization: this.initialCustomization,
    cameraView: 'front',
    isPlaying: true,
    playbackSpeed: 1,
    activeExerciseId: 'seated-lateral-raises',
    highlightedMuscles: [],
    highlightMode: 'all',
    hoveredMuscle: null,
    pulsingMuscle: null,
    heartRate: 72,
    cycle: 0,
    phase: 'concentric',
    breath: 'exhale',
    positiveFeedback: false,
    motivationalSmile: 0,
    isSpeaking: false,
    fatigueLevel: 0,
    microExpressionType: 'none',
    microExpressionIntensity: 0,
    microExpressionTimestamp: 0,
    bodyFatPercentage: getInitialBodyFat(this.initialCustomization.gender),
    somatotype: getBodyBuildPreset(this.initialCustomization.bodyBuild).somatotype || getInitialSomatotype(),
    heightCm: getInitialHeight(),
    shoulderWaistRatio: getInitialSWRatio(),
    outfitTop: 'tank_top',
    outfitBottom: 'shorts',
    outfitColor: getOutfitColorPreset(this.initialCustomization.outfitColorId).swatchHex,
    accessories: {
      smartwatch: true,
      wristbands: false,
      liftingStraps: false
    },
    maluEmotion: (() => {
      if (typeof window !== 'undefined') {
        try {
          const saved = localStorage.getItem(STORAGE_MALU_MOOD_KEY) as MaluEmotionType;
          if (saved) return saved;
        } catch {}
      }
      return 'alegre';
    })(),
    maluLipSync: {
      audioVolume: 0,
      mouthOpen: 0,
      mouthSpread: 0.1,
      isSpeaking: false
    }
  };

  private listeners = new Set<() => void>();

  public getSnapshot = (): AvatarGlobalState => {
    return this.state;
  };

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emitChange() {
    this.state = { ...this.state };
    this.listeners.forEach((listener) => listener());
  }

  public setHeartRate(bpm: number) {
    if (this.state.heartRate !== bpm) {
      this.state.heartRate = bpm;
      this.emitChange();
    }
  }

  private persistCustomization(next: AvatarCustomizationConfig) {
    this.state.customization = next;
    this.state.gender = next.gender;
    this.state.outfitColor = getOutfitColorPreset(next.outfitColorId).swatchHex;
    this.state.somatotype = getBodyBuildPreset(next.bodyBuild).somatotype;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_GENDER_KEY, next.gender);
        localStorage.setItem(STORAGE_CUSTOMIZATION_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    }
  }

  public setGender(gender: AvatarGenderType | string): AvatarCustomizationConfig {
    const normalized: AvatarGenderType =
      gender.toLowerCase().includes('fem') ||
      gender.toLowerCase().includes('mulher') ||
      gender.toLowerCase() === 'f'
        ? 'female'
        : 'male';

    const nextCustom = switchAvatarCustomizationGender(this.state.customization, normalized);
    if (
      this.state.gender !== normalized ||
      this.state.customization.gender !== normalized ||
      this.state.customization.hairStyle !== nextCustom.hairStyle
    ) {
      this.persistCustomization(nextCustom);
      this.emitChange();
    }
    return this.state.customization;
  }

  public toggleGender(): AvatarGenderType {
    const next = this.state.gender === 'male' ? 'female' : 'male';
    this.setGender(next);
    return next;
  }

  public setSkinTone(skinToneId: AvatarSkinToneId): AvatarCustomizationConfig {
    const next = normalizeAvatarCustomization(
      { ...this.state.customization, skinToneId },
      this.state.gender
    );
    this.persistCustomization(next);
    this.emitChange();
    return next;
  }

  public setHairStyle(hairStyle: AvatarHairStyleId): AvatarCustomizationConfig {
    const next = normalizeAvatarCustomization(
      { ...this.state.customization, hairStyle, hairStyleCustomized: true },
      this.state.gender
    );
    this.persistCustomization(next);
    this.emitChange();
    return next;
  }

  public setHairColor(hairColor: AvatarHairColorId): AvatarCustomizationConfig {
    const next = normalizeAvatarCustomization(
      { ...this.state.customization, hairColor },
      this.state.gender
    );
    this.persistCustomization(next);
    this.emitChange();
    return next;
  }

  public setOutfitColorId(outfitColorId: AvatarOutfitColorId): AvatarCustomizationConfig {
    const next = normalizeAvatarCustomization(
      { ...this.state.customization, outfitColorId },
      this.state.gender
    );
    this.persistCustomization(next);
    this.emitChange();
    return next;
  }

  public setOutfit(o: any) { return this.updateCustomization({ outfit: o }); } public setBodyBuild(bodyBuild: AvatarBodyBuildId): AvatarCustomizationConfig {
    const next = normalizeAvatarCustomization(
      { ...this.state.customization, bodyBuild },
      this.state.gender
    );
    this.persistCustomization(next);
    try {
      localStorage.setItem(STORAGE_SOMATOTYPE_KEY, getBodyBuildPreset(bodyBuild).somatotype);
    } catch {}
    this.emitChange();
    return next;
  }

  public updateCustomization(partial: Partial<AvatarCustomizationConfig>): AvatarCustomizationConfig {
    const base = partial.gender && partial.gender !== this.state.customization.gender
      ? switchAvatarCustomizationGender(this.state.customization, partial.gender)
      : this.state.customization;
    const next = normalizeAvatarCustomization({ ...base, ...partial }, base.gender);
    this.persistCustomization(next);
    this.emitChange();
    return next;
  }

  public resetCustomization(): AvatarCustomizationConfig {
    const next = getDefaultCustomizationForGender(this.state.gender);
    this.persistCustomization(next);
    this.emitChange();
    return next;
  }

  public clearForLogout() {
    this.lastSyncedProfileUid = null;
    this.lastSyncedCustomizationJson = null;
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(STORAGE_CUSTOMIZATION_KEY);
        localStorage.removeItem(STORAGE_GENDER_KEY);
      } catch {}
    }
    const next = getDefaultCustomizationForGender('male');
    this.state.customization = next;
    this.state.gender = 'male';
    this.state.outfitColor = getOutfitColorPreset(next.outfitColorId).swatchHex;
    this.emitChange();
  }

  public syncWithUserProfile(profile?: UserProfile | null) {
    if (!profile) return;
    const uid = profile.id || null;
    const uidChanged = uid !== null && this.lastSyncedProfileUid !== uid;
    const extracted = extractCustomizationFromProfile(profile, this.state.gender);
    const hasExplicitSaved = Boolean(profile.avatarCustomization);
    const extractedJson = extracted ? JSON.stringify(extracted) : null;

    if (hasExplicitSaved && extracted && (uidChanged || extractedJson !== this.lastSyncedCustomizationJson)) {
      this.lastSyncedProfileUid = uid;
      this.lastSyncedCustomizationJson = extractedJson;
      if (JSON.stringify(this.state.customization) !== extractedJson) {
        this.persistCustomization(extracted);
        this.emitChange();
      }
      return;
    }

    if (uidChanged) {
      this.lastSyncedProfileUid = uid;
      this.lastSyncedCustomizationJson = extractedJson;
      // New account without saved avatarCustomization: apply coherent profile gender defaults (female -> shoulder hair)
      if (!hasExplicitSaved) {
        const hasLocal =
          typeof window !== 'undefined' && Boolean(localStorage.getItem(STORAGE_CUSTOMIZATION_KEY));
        if (!hasLocal && extracted) {
          this.persistCustomization(extracted);
          this.emitChange();
          return;
        }
      }
    }

    // Respect explicit user choice already saved via the Homem / Mulher selector when no profile avatarCustomization exists
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(STORAGE_GENDER_KEY);
        if (stored === 'male' || stored === 'female') return;
      } catch {
        // ignore storage errors
      }
    }
    const g = (profile.gender || '').toLowerCase();
    if (g) {
      const norm: AvatarGenderType =
        g.includes('fem') || g.includes('mulher') || g === 'female' || g === 'f'
          ? 'female'
          : 'male';
      if (this.state.gender !== norm) {
        this.setGender(norm);
      }
    }
  }

  public setCameraView(view: AvatarCameraViewType) {
    if (this.state.cameraView !== view) {
      this.state.cameraView = view;
      this.emitChange();
    }
  }

  public setPlaying(isPlaying: boolean) {
    if (this.state.isPlaying !== isPlaying) {
      this.state.isPlaying = isPlaying;
      this.emitChange();
    }
  }

  public togglePlaying(): boolean {
    const next = !this.state.isPlaying;
    this.setPlaying(next);
    return next;
  }

  public setPlaybackSpeed(speed: number) {
    if (this.state.playbackSpeed !== speed) {
      this.state.playbackSpeed = speed;
      this.emitChange();
    }
  }

  public setActiveExerciseId(id: string) {
    if (this.state.activeExerciseId !== id) {
      this.state.activeExerciseId = id;
      this.emitChange();
    }
  }

  public setHighlightedMuscles(muscles: string[]) {
    this.state.highlightedMuscles = muscles;
    this.emitChange();
  }

  public setHighlightMode(mode: MuscleHighlightMode) {
    if (this.state.highlightMode !== mode) {
      this.state.highlightMode = mode;
      this.emitChange();
    }
  }

  public setHoveredMuscle(muscle: string | null) {
    if (this.state.hoveredMuscle !== muscle) {
      this.state.hoveredMuscle = muscle;
      this.emitChange();
    }
  }

  public setPulsingMuscle(muscle: string | null) {
    if (this.state.pulsingMuscle !== muscle) {
      this.state.pulsingMuscle = muscle;
      this.emitChange();
    }
  }

  public updateCycle(
    cycle: number,
    phase: 'concentric' | 'eccentric',
    breath: 'inhale' | 'exhale'
  ) {
    this.state.cycle = cycle;
    this.state.phase = phase;
    this.state.breath = breath;
    // Don't trigger full React re-render per frame for performance unless needed
  }

  public triggerMotivationalSmile(durationMs: number = 4200) {
    this.state.positiveFeedback = true;
    this.state.motivationalSmile = 1.0;
    this.emitChange();

    setTimeout(() => {
      this.state.positiveFeedback = false;
      this.state.motivationalSmile = 0.0;
      this.emitChange();
    }, durationMs);
  }

  public setPositiveFeedback(active: boolean) {
    if (this.state.positiveFeedback !== active) {
      this.state.positiveFeedback = active;
      this.state.motivationalSmile = active ? 1.0 : 0.0;
      this.emitChange();
    }
  }

  public setSpeaking(isSpeaking: boolean) {
    if (this.state.isSpeaking !== isSpeaking) {
      this.state.isSpeaking = isSpeaking;
      this.emitChange();
    }
  }

  public setFatigueLevel(level: number) {
    if (this.state.fatigueLevel !== level) {
      this.state.fatigueLevel = level;
      this.emitChange();
    }
  }

  public triggerMicroExpression(
    type: MicroExpressionType,
    durationMs: number = 3800,
    intensity: number = 1.0
  ) {
    this.state.microExpressionType = type;
    this.state.microExpressionIntensity = intensity;
    this.state.microExpressionTimestamp = Date.now();
    this.state.positiveFeedback = true;
    this.state.motivationalSmile = type === 'smile' || type === 'celebrate' || type === 'wink' ? 1.0 : 0.6;
    this.emitChange();

    setTimeout(() => {
      if (this.state.microExpressionTimestamp <= Date.now() - (durationMs - 150)) {
        this.state.microExpressionType = 'none';
        this.state.microExpressionIntensity = 0;
        this.state.positiveFeedback = false;
        this.state.motivationalSmile = 0.0;
        this.emitChange();
      }
    }, durationMs);
  }

  public setBodyFatPercentage(bf: number) {
    const clamped = Math.min(45, Math.max(5, Math.round(bf)));
    if (this.state.bodyFatPercentage !== clamped) {
      this.state.bodyFatPercentage = clamped;
      try {
        localStorage.setItem(STORAGE_BODYFAT_KEY, String(clamped));
      } catch {}
      this.emitChange();
    }
  }

  public setSomatotype(somatotype: SomatotypeType) {
    if (this.state.somatotype !== somatotype) {
      this.state.somatotype = somatotype;
      try {
        localStorage.setItem(STORAGE_SOMATOTYPE_KEY, somatotype);
      } catch {}
      this.emitChange();
    }
  }

  public setHeightCm(heightCm: number) {
    const clamped = Math.min(220, Math.max(130, Math.round(heightCm)));
    if (this.state.heightCm !== clamped) {
      this.state.heightCm = clamped;
      try {
        localStorage.setItem(STORAGE_HEIGHT_KEY, String(clamped));
      } catch {}
      this.emitChange();
    }
  }

  public setShoulderWaistRatio(swRatio: number) {
    const clamped = Math.min(1.8, Math.max(0.7, Number(swRatio.toFixed(2))));
    if (this.state.shoulderWaistRatio !== clamped) {
      this.state.shoulderWaistRatio = clamped;
      try {
        localStorage.setItem(STORAGE_SW_RATIO_KEY, String(clamped));
      } catch {}
      this.emitChange();
    }
  }

  public setOutfitTop(top: 'tank_top' | 'compression_shirt' | 'tshirt' | 'bare_chest') {
    if (this.state.outfitTop !== top) {
      this.state.outfitTop = top;
      this.emitChange();
    }
  }

  public setOutfitBottom(bottom: 'shorts' | 'leggings' | 'jogger') {
    if (this.state.outfitBottom !== bottom) {
      this.state.outfitBottom = bottom;
      this.emitChange();
    }
  }

  public setOutfitColor(color: string) {
    const preset = getOutfitColorPreset(color);
    const next = normalizeAvatarCustomization(
      { ...this.state.customization, outfitColorId: preset.id },
      this.state.gender
    );
    if (this.state.outfitColor !== color || this.state.customization.outfitColorId !== preset.id) {
      this.persistCustomization(next);
      this.state.outfitColor = color;
      this.emitChange();
    }
  }

  public setAccessory(key: 'smartwatch' | 'wristbands' | 'liftingStraps', val: boolean) {
    if (this.state.accessories[key] !== val) {
      this.state.accessories = {
        ...this.state.accessories,
        [key]: val
      };
      this.emitChange();
    }
  }

  public resetBodyMorphing() {
    const defaultBf = this.state.gender === 'female' ? 20 : 14;
    const defaultSomato: SomatotypeType = 'mesomorph';
    const defaultHeight = 175;
    const defaultSw = 1.2;

    this.state.bodyFatPercentage = defaultBf;
    this.state.somatotype = defaultSomato;
    this.state.heightCm = defaultHeight;
    this.state.shoulderWaistRatio = defaultSw;

    try {
      localStorage.removeItem(STORAGE_BODYFAT_KEY);
      localStorage.removeItem(STORAGE_SOMATOTYPE_KEY);
      localStorage.removeItem(STORAGE_HEIGHT_KEY);
      localStorage.removeItem(STORAGE_SW_RATIO_KEY);
    } catch {}

    this.emitChange();
  }

  public triggerGamificationReaction(
    eventType: 'goal_completed' | 'level_up' | 'points_awarded' | 'badge_unlocked' | 'streak_milestone',
    options?: { durationMs?: number }
  ) {
    const duration = options?.durationMs || (eventType === 'level_up' ? 5500 : eventType === 'badge_unlocked' ? 4500 : 3800);
    const exprType: MicroExpressionType = 
      eventType === 'level_up' ? 'celebrate' :
      eventType === 'badge_unlocked' ? 'wink' :
      eventType === 'goal_completed' ? 'smile' : 'joy_nod';

    this.triggerMicroExpression(exprType, duration, 1.0);
  }

  public setMaluEmotion(emotion: MaluEmotionType) {
    if (this.state.maluEmotion !== emotion) {
      this.state.maluEmotion = emotion;
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(STORAGE_MALU_MOOD_KEY, emotion);
        } catch {}
      }
      this.emitChange();
    }
  }

  public setMaluLipSync(data: Partial<AvatarGlobalState['maluLipSync']>) {
    this.state.maluLipSync = {
      ...this.state.maluLipSync,
      ...data
    };
    if (data.isSpeaking !== undefined && this.state.isSpeaking !== data.isSpeaking) {
      this.state.isSpeaking = data.isSpeaking;
    }
    this.emitChange();
  }
}

export const avatarGlobalStore = new AvatarGlobalStateStore();

export function useAvatarGlobalState(): AvatarGlobalState {
  return useSyncExternalStore(
    avatarGlobalStore.subscribe,
    avatarGlobalStore.getSnapshot,
    avatarGlobalStore.getSnapshot
  );
}

export default avatarGlobalStore;
