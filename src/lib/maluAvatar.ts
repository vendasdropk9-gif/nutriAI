export type MaluAvatarStyle = 'icon' | 'photo';

export interface MaluAvatarConfig {
  style: MaluAvatarStyle;
  url?: string;
}

export const DEFAULT_MALU_AVATAR_URL = '/assets/coach.webp';
export const DEFAULT_MALU_AVATAR_STYLE: MaluAvatarStyle = 'photo';

const LEGACY_MASCOT_URL_PATTERNS = [
  'photo-1534528741775-53994a69daeb',
  'photo-1577219491135-ce391730fb2c',
  'robot_avatar_portrait',
  'malu-nutrition-avatar',
];

export function isLegacyMascotUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return LEGACY_MASCOT_URL_PATTERNS.some((pattern) => trimmed.includes(pattern));
}

export function sanitizeMaluAvatarUrl(url?: string | null): string {
  if (!url || typeof url !== 'string') return DEFAULT_MALU_AVATAR_URL;
  const trimmed = url.trim();
  if (!trimmed || isLegacyMascotUrl(trimmed)) {
    return DEFAULT_MALU_AVATAR_URL;
  }
  return trimmed;
}

export function sanitizeMaluAvatarStyle(style?: string | null): MaluAvatarStyle {
  return style === 'photo' ? 'photo' : 'icon';
}

export function sanitizeMaluAvatarConfig(
  config?: { style?: string; url?: string } | null
): MaluAvatarConfig {
  return {
    style: sanitizeMaluAvatarStyle(config?.style),
    url: sanitizeMaluAvatarUrl(config?.url),
  };
}

export function sanitizeUserAvatarUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || isLegacyMascotUrl(trimmed)) {
    return null;
  }
  return trimmed;
}

export function getUserInitials(name?: string | null): string {
  const cleaned = String(name || '').trim();
  if (!cleaned) return 'U';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].charAt(0).toUpperCase() || 'U';
  }
  const first = parts[0].charAt(0).toUpperCase();
  const last = parts[parts.length - 1].charAt(0).toUpperCase();
  return `${first}${last}` || 'U';
}

export const MALU_CLEAN_PRESET_AVATARS = [
  { id: 'nutri-icon', label: 'NutriAI Clássico', url: DEFAULT_MALU_AVATAR_URL },
  {
    id: 'healthy-bowl',
    label: 'Culinária Saudável',
    url: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&q=80&w=300&h=300',
  },
  {
    id: 'fresh-kitchen',
    label: 'Mesa Equilibrada',
    url: 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?auto=format&fit=crop&q=80&w=300&h=300',
  },
  {
    id: 'green-vitality',
    label: 'Nutrição Verde',
    url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&q=80&w=300&h=300',
  },
  {
    id: 'mediterranean',
    label: 'Prato Mediterrâneo',
    url: 'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&q=80&w=300&h=300',
  },
  {
    id: 'natural-harvest',
    label: 'Energia Natural',
    url: 'https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&q=80&w=300&h=300',
  },
];

export const USER_CLEAN_PRESET_AVATARS = [
  {
    id: 'healthy-bowl',
    label: 'Culinária Saudável',
    url: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&q=80&w=300&h=300',
  },
  {
    id: 'fresh-kitchen',
    label: 'Mesa Equilibrada',
    url: 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?auto=format&fit=crop&q=80&w=300&h=300',
  },
  {
    id: 'green-vitality',
    label: 'Nutrição Verde',
    url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&q=80&w=300&h=300',
  },
  {
    id: 'mediterranean',
    label: 'Prato Mediterrâneo',
    url: 'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&q=80&w=300&h=300',
  },
  {
    id: 'natural-harvest',
    label: 'Energia Natural',
    url: 'https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&q=80&w=300&h=300',
  },
  {
    id: 'nutri-emblem',
    label: 'Emblema NutriAI',
    url: DEFAULT_MALU_AVATAR_URL,
  },
];
