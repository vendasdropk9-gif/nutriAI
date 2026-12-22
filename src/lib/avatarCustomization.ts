import type { BodyType, UserProfile } from '../types';

export type AvatarGender = 'male' | 'female';

export type AvatarSkinToneId =
  | 'claro_rosado'
  | 'claro_dourado'
  | 'moreno_claro'
  | 'moreno_bronze'
  | 'negro_medio'
  | 'negro_retinto';

export type AvatarHairStyleId = 'shoulder' | 'bun' | 'short';

export type AvatarHairColorId = 'black' | 'brown' | 'blonde' | 'red';

export type AvatarOutfitColorId =
  | 'emerald'
  | 'onyx'
  | 'cobalt'
  | 'ruby'
  | 'slate'
  | 'amber';

export type AvatarOutfitId = 'conjunto' | 'regata_bermuda' | 'camiseta_legging' | 'moletom'; export type AvatarBodyBuildId = 'lean' | 'athletic' | 'strong';

export interface AvatarCustomizationConfig {
  gender: AvatarGender;
  skinToneId: AvatarSkinToneId;
  hairStyle: AvatarHairStyleId;
  hairStyleCustomized?: boolean;
  hairColor: AvatarHairColorId;
  outfit: AvatarOutfitId; outfitColorId: AvatarOutfitColorId;
  bodyBuild: AvatarBodyBuildId;
}

export interface SkinTonePreset {
  id: AvatarSkinToneId;
  label: string;
  labelEn?: string;
  swatchHex: string;
  /** Calibrated target skin albedo for Mixamo PBR shader */
  shaderHex: string;
  /** Luminance contrast curve tuned per melanin depth so highlights & contours stay natural */
  contrast: number;
  /** Material roughness so deeper tones maintain soft, lifelike specular highlights */
  roughness: number;
}

export interface HairStylePreset {
  id: AvatarHairStyleId;
  label: string;
  labelEn?: string;
  shortDesc: string;
  shortDescEn?: string;
}

export interface HairColorPreset {
  id: AvatarHairColorId;
  label: string;
  labelEn?: string;
  swatchHex: string;
  /** Base tint for hair strands and native hair mesh */
  albedoHex: string;
  /** Subtle warm/cool specular highlight factor */
  highlightHex: string;
}

export interface OutfitColorPreset {
  id: AvatarOutfitColorId;
  label: string;
  labelEn?: string;
  swatchHex: string;
  /** Top garment (Ch37_Shirt / Ch28_Hoody) */
  topHex: string;
  /** Coordinated pants (Ch37_Pants / Ch28_Pants) */
  bottomHex: string;
}

export interface BodyBuildPreset {
  id: AvatarBodyBuildId;
  label: string;
  labelEn?: string;
  scaleXZ: [number, number];
  somatotype: 'ectomorph' | 'mesomorph' | 'endomorph';
  profileBodyType: BodyType;
}

export const SKIN_TONE_PRESETS: readonly SkinTonePreset[] = [
  {
    id: 'claro_rosado',
    label: 'Claro Rosado',
    labelEn: 'Fair Rosy',
    swatchHex: '#F3C8B3',
    shaderHex: '#E8B8A2',
    contrast: 1.0,
    roughness: 0.58,
  },
  {
    id: 'claro_dourado',
    label: 'Claro Dourado',
    labelEn: 'Fair Warm',
    swatchHex: '#E2AF86',
    shaderHex: '#D8A276',
    contrast: 0.98,
    roughness: 0.56,
  },
  {
    id: 'moreno_claro',
    label: 'Moreno Claro',
    labelEn: 'Light Olive',
    swatchHex: '#C5865B',
    shaderHex: '#BA784C',
    contrast: 0.94,
    roughness: 0.54,
  },
  {
    id: 'moreno_bronze',
    label: 'Bronzeado',
    labelEn: 'Tan Bronze',
    swatchHex: '#9C5E39',
    shaderHex: '#95542F',
    contrast: 0.90,
    roughness: 0.52,
  },
  {
    id: 'negro_medio',
    label: 'Pele Negra',
    labelEn: 'Deep Brown',
    swatchHex: '#6D3E24',
    shaderHex: '#683820',
    contrast: 0.84,
    roughness: 0.49,
  },
  {
    id: 'negro_retinto',
    label: 'Negro Retinto',
    labelEn: 'Rich Ebony',
    swatchHex: '#3D2114',
    shaderHex: '#3B1E12',
    contrast: 0.78,
    roughness: 0.46,
  },
] as const;

export const HAIR_STYLE_PRESETS: readonly HairStylePreset[] = [
  {
    id: 'shoulder',
    label: 'Solto até o ombro',
    labelEn: 'Shoulder-Length',
    shortDesc: 'Camadas soltas na altura dos ombros',
    shortDescEn: 'Loose shoulder-length layers',
  },
  {
    id: 'bun',
    label: 'Preso / Coque',
    labelEn: 'High Bun',
    shortDesc: 'Cabelo preso atrás para treino',
    shortDescEn: 'Tied back for training',
  },
  {
    id: 'short',
    label: 'Curto',
    labelEn: 'Short Cut',
    shortDesc: 'Corte curto esportivo',
    shortDescEn: 'Sporty short haircut',
  },
] as const;

export const HAIR_COLOR_PRESETS: readonly HairColorPreset[] = [
  {
    id: 'black',
    label: 'Preto',
    labelEn: 'Black',
    swatchHex: '#17171C',
    albedoHex: '#1D1D24',
    highlightHex: '#3B3F4D',
  },
  {
    id: 'brown',
    label: 'Castanho',
    labelEn: 'Brown',
    swatchHex: '#4E3121',
    albedoHex: '#593622',
    highlightHex: '#8C5C3E',
  },
  {
    id: 'blonde',
    label: 'Loiro',
    labelEn: 'Blonde',
    swatchHex: '#D8B162',
    albedoHex: '#DCB460',
    highlightHex: '#F3D998',
  },
  {
    id: 'red',
    label: 'Ruivo',
    labelEn: 'Auburn Red',
    swatchHex: '#9E3C1E',
    albedoHex: '#A63E1E',
    highlightHex: '#D4663B',
  },
] as const;

export const AVATAR_OUTFIT_PRESETS: Array<{ id: AvatarOutfitId; labelMale: string; labelMaleEn?: string; labelFemale: string; labelFemaleEn?: string }> = [
  { id: 'conjunto', labelMale: 'Conjunto de academia', labelMaleEn: 'Gym Set', labelFemale: 'Conjunto de academia', labelFemaleEn: 'Gym Set' },
  { id: 'regata_bermuda', labelMale: 'Regata + bermuda', labelMaleEn: 'Tank + Shorts', labelFemale: 'Top + shorts', labelFemaleEn: 'Sports Bra + Shorts' },
  { id: 'camiseta_legging', labelMale: 'Camiseta + calça de treino', labelMaleEn: 'T-Shirt + Training Pants', labelFemale: 'Camiseta + legging', labelFemaleEn: 'T-Shirt + Leggings' },
  { id: 'moletom', labelMale: 'Moletom de treino', labelMaleEn: 'Training Hoodie', labelFemale: 'Moletom de treino', labelFemaleEn: 'Training Hoodie' }
];
export const OUTFIT_COLOR_PRESETS: readonly OutfitColorPreset[] = [
  {
    id: 'emerald',
    label: 'Esmeralda',
    labelEn: 'Emerald',
    swatchHex: '#10B981',
    topHex: '#10B981',
    bottomHex: '#17232E',
  },
  {
    id: 'onyx',
    label: 'Preto Ônix',
    labelEn: 'Onyx Black',
    swatchHex: '#1E293B',
    topHex: '#252F3F',
    bottomHex: '#141923',
  },
  {
    id: 'cobalt',
    label: 'Azul Cobalto',
    labelEn: 'Cobalt Blue',
    swatchHex: '#2563EB',
    topHex: '#2563EB',
    bottomHex: '#152036',
  },
  {
    id: 'ruby',
    label: 'Rubi Coral',
    labelEn: 'Coral Ruby',
    swatchHex: '#E11D48',
    topHex: '#D9264E',
    bottomHex: '#1D1B29',
  },
  {
    id: 'slate',
    label: 'Grafite Claro',
    labelEn: 'Light Slate',
    swatchHex: '#64748B',
    topHex: '#7A8699',
    bottomHex: '#222A38',
  },
  {
    id: 'amber',
    label: 'Ouro Solar',
    labelEn: 'Solar Gold',
    swatchHex: '#D97706',
    topHex: '#D97706',
    bottomHex: '#1D222B',
  },
] as const;

export const BODY_BUILD_PRESETS: readonly BodyBuildPreset[] = [
  {
    id: 'lean',
    label: 'Mais magro',
    labelEn: 'Lean',
    scaleXZ: [0.93, 0.94],
    somatotype: 'ectomorph',
    profileBodyType: 'Ectomorfo',
  },
  {
    id: 'athletic',
    label: 'Atlético',
    labelEn: 'Athletic',
    scaleXZ: [1.0, 1.0],
    somatotype: 'mesomorph',
    profileBodyType: 'Mesomorfo',
  },
  {
    id: 'strong',
    label: 'Mais forte',
    labelEn: 'Muscular',
    scaleXZ: [1.07, 1.05],
    somatotype: 'endomorph',
    profileBodyType: 'Endomorfo',
  },
] as const;

export const DEFAULT_FEMALE_AVATAR_CUSTOMIZATION: AvatarCustomizationConfig = {
  gender: 'female',
  skinToneId: 'claro_dourado',
  hairStyle: 'shoulder',
  hairStyleCustomized: false,
  hairColor: 'brown',
  outfit: 'conjunto', outfitColorId: 'emerald',
  bodyBuild: 'athletic',
};

export const DEFAULT_MALE_AVATAR_CUSTOMIZATION: AvatarCustomizationConfig = {
  gender: 'male',
  skinToneId: 'claro_dourado',
  hairStyle: 'short',
  hairStyleCustomized: false,
  hairColor: 'brown',
  outfit: 'conjunto', outfitColorId: 'emerald',
  bodyBuild: 'athletic',
};

export function normalizeAvatarGender(raw?: string | null): AvatarGender {
  const g = (raw || '').toLowerCase();
  if (g.includes('fem') || g.includes('mulher') || g === 'f') return 'female';
  return 'male';
}

export function getSkinTonePreset(id?: string | null): SkinTonePreset {
  if (!id) return SKIN_TONE_PRESETS[1];
  const direct = SKIN_TONE_PRESETS.find((p) => p.id === id);
  if (direct) return direct;
  const lower = id.toLowerCase();
  const byHex = SKIN_TONE_PRESETS.find(
    (p) => p.swatchHex.toLowerCase() === lower || p.shaderHex.toLowerCase() === lower
  );
  if (byHex) return byHex;
  if (lower.includes('retinto') || lower.includes('escuro') || lower === '#684534' || lower === '#3f2316') {
    return SKIN_TONE_PRESETS[5];
  }
  if (lower.includes('negro')) return SKIN_TONE_PRESETS[4];
  if (lower.includes('bronze') || lower.includes('quente')) return SKIN_TONE_PRESETS[3];
  if (lower.includes('moren')) return SKIN_TONE_PRESETS[2];
  if (lower.includes('rosad') || lower === '#dfb39a') return SKIN_TONE_PRESETS[0];
  return SKIN_TONE_PRESETS[1];
}

export function getHairStylePreset(id?: string | null, gender: AvatarGender = 'female'): HairStylePreset {
  const found = HAIR_STYLE_PRESETS.find((p) => p.id === id);
  if (found) return found;
  return gender === 'female' ? HAIR_STYLE_PRESETS[0] : HAIR_STYLE_PRESETS[2];
}

export function getHairColorPreset(id?: string | null): HairColorPreset {
  if (!id) return HAIR_COLOR_PRESETS[1];
  const direct = HAIR_COLOR_PRESETS.find((p) => p.id === id);
  if (direct) return direct;
  const lower = id.toLowerCase();
  if (lower.includes('pret') || lower.includes('black')) return HAIR_COLOR_PRESETS[0];
  if (lower.includes('loir') || lower.includes('blond')) return HAIR_COLOR_PRESETS[2];
  if (lower.includes('ruiv') || lower.includes('red') || lower.includes('auburn')) return HAIR_COLOR_PRESETS[3];
  return HAIR_COLOR_PRESETS[1];
}

export function getOutfitColorPreset(idOrHex?: string | null): OutfitColorPreset {
  if (!idOrHex) return OUTFIT_COLOR_PRESETS[0];
  const direct = OUTFIT_COLOR_PRESETS.find((p) => p.id === idOrHex);
  if (direct) return direct;
  const lower = idOrHex.toLowerCase();
  const byHex = OUTFIT_COLOR_PRESETS.find(
    (p) => p.swatchHex.toLowerCase() === lower || p.topHex.toLowerCase() === lower
  );
  if (byHex) return byHex;
  if (lower.includes('#3b82f6') || lower.includes('azul') || lower.includes('cobalt')) return OUTFIT_COLOR_PRESETS[2];
  if (lower.includes('#ef4444') || lower.includes('#e11d48') || lower.includes('ruby') || lower.includes('vermelh')) {
    return OUTFIT_COLOR_PRESETS[3];
  }
  if (lower.includes('#334155') || lower.includes('#64748b') || lower.includes('grafite')) return OUTFIT_COLOR_PRESETS[4];
  if (lower.includes('#1e293b') || lower.includes('onyx') || lower.includes('pret')) return OUTFIT_COLOR_PRESETS[1];
  if (lower.includes('#f59e0b') || lower.includes('#d97706') || lower.includes('ambar')) return OUTFIT_COLOR_PRESETS[5];
  return OUTFIT_COLOR_PRESETS[0];
}

export function getBodyBuildPreset(id?: string | null): BodyBuildPreset {
  if (!id) return BODY_BUILD_PRESETS[1];
  const direct = BODY_BUILD_PRESETS.find((p) => p.id === id);
  if (direct) return direct;
  const lower = id.toLowerCase();
  if (lower === 'ectomorph' || lower === 'ectomorfo' || lower === 'lean') return BODY_BUILD_PRESETS[0];
  if (lower === 'endomorph' || lower === 'endomorfo' || lower === 'strong') return BODY_BUILD_PRESETS[2];
  return BODY_BUILD_PRESETS[1];
}

export function getDefaultCustomizationForGender(gender: AvatarGender): AvatarCustomizationConfig {
  return gender === 'female'
    ? { ...DEFAULT_FEMALE_AVATAR_CUSTOMIZATION }
    : { ...DEFAULT_MALE_AVATAR_CUSTOMIZATION };
}

export function normalizeAvatarCustomization(
  raw?: Partial<AvatarCustomizationConfig> | null,
  fallbackGender: AvatarGender = 'male'
): AvatarCustomizationConfig {
  const gender = raw?.gender ? normalizeAvatarGender(raw.gender) : fallbackGender;
  const base = getDefaultCustomizationForGender(gender);
  return {
    gender,
    skinToneId: getSkinTonePreset(raw?.skinToneId).id,
    hairStyle: getHairStylePreset(raw?.hairStyle, gender).id,
    hairStyleCustomized: Boolean(raw?.hairStyleCustomized),
    hairColor: getHairColorPreset(raw?.hairColor).id,
    outfitColorId: getOutfitColorPreset(raw?.outfitColorId).id,
    bodyBuild: getBodyBuildPreset(raw?.bodyBuild).id, outfit: (AVATAR_OUTFIT_PRESETS.find((p) => p.id === raw?.outfit)?.id ?? base.outfit) as AvatarOutfitId,
  };
}

/**
 * Switches Homem <-> Mulher while preserving skin tone, outfit color, hair color, and body build.
 * If the user has not locked a custom hairstyle override, female uses 'shoulder' (solto até o ombro)
 * and male uses 'short' (curto).
 */
export function switchAvatarCustomizationGender(
  current: AvatarCustomizationConfig,
  nextGender: AvatarGender
): AvatarCustomizationConfig {
  if (current.gender === nextGender) return current;
  const nextHairStyle: AvatarHairStyleId = current.hairStyleCustomized
    ? current.hairStyle
    : nextGender === 'female'
    ? 'shoulder'
    : 'short';
  return {
    ...current,
    gender: nextGender,
    hairStyle: nextHairStyle,
  };
}

export function extractCustomizationFromProfile(
  profile?: UserProfile | null,
  fallbackGender: AvatarGender = 'male'
): AvatarCustomizationConfig | null {
  if (!profile) return null;
  const saved = profile.avatarCustomization;
  const profileGender: AvatarGender = saved?.gender
    ? normalizeAvatarGender(saved.gender)
    : profile.gender && profile.gender !== 'Não informado'
    ? normalizeAvatarGender(profile.gender)
    : fallbackGender;

  if (!saved && !profile.skinTone && !profile.hairColor && !profile.bodyType) {
    if (profile.gender && profile.gender !== 'Não informado') {
      return getDefaultCustomizationForGender(profileGender);
    }
    return null;
  }

  const base = getDefaultCustomizationForGender(profileGender);
  return normalizeAvatarCustomization(
    {
      gender: profileGender,
      skinToneId: saved?.skinToneId || (profile.skinTone ? getSkinTonePreset(profile.skinTone).id : base.skinToneId),
      hairStyle: saved?.hairStyle || base.hairStyle,
      hairStyleCustomized: Boolean(saved?.hairStyleCustomized),
      hairColor: saved?.hairColor || (profile.hairColor ? getHairColorPreset(profile.hairColor).id : base.hairColor),
      outfit: saved?.outfit || base.outfit, outfitColorId: saved?.outfitColorId || (profile.avatarAccentColor ? getOutfitColorPreset(profile.avatarAccentColor).id : base.outfitColorId),
      bodyBuild: saved?.bodyBuild || (profile.bodyType ? getBodyBuildPreset(profile.bodyType).id : base.bodyBuild),
    },
    profileGender
  );
}

export function buildProfileAvatarPatch(config: AvatarCustomizationConfig): Partial<UserProfile> {
  const skin = getSkinTonePreset(config.skinToneId);
  const outfit = getOutfitColorPreset(config.outfitColorId);
  const build = getBodyBuildPreset(config.bodyBuild);
  return {
    avatarCustomization: { ...config },
    skinTone: skin.id,
    hairColor: config.hairColor,
    avatarAccentColor: outfit.swatchHex,
    bodyType: build.profileBodyType,
    updatedAt: new Date().toISOString(),
  };
}
