// Evolução visual do avatar: representação de motivação baseada em séries
// concluídas e medidas informadas pela pessoa. Não é medição do corpo real
// nem garantia de resultado.
export type MuscleKey = 'peito' | 'costas' | 'ombros' | 'biceps' | 'triceps' | 'pernas' | 'gluteos' | 'core' | 'panturrilha';

export const MUSCLES: { key: MuscleKey; label: string }[] = [
  { key: 'peito', label: 'Peito' },
  { key: 'costas', label: 'Costas' },
  { key: 'ombros', label: 'Ombros' },
  { key: 'biceps', label: 'Bíceps' },
  { key: 'triceps', label: 'Tríceps' },
  { key: 'pernas', label: 'Pernas' },
  { key: 'gluteos', label: 'Glúteos' },
  { key: 'core', label: 'Abdômen' },
  { key: 'panturrilha', label: 'Panturrilha' },
];

export interface BodyMeasurement {
  date: string;
  heightCm?: number;
  weightKg?: number;
  waistCm?: number;
  chestCm?: number;
  armCm?: number;
  thighCm?: number;
  calfCm?: number;
}

export interface AvatarEvolutionData {
  setsByMuscle: Partial<Record<MuscleKey, number>>;
  measurements: BodyMeasurement[];
  updatedAt?: string;
}

export const emptyEvolution = (): AvatarEvolutionData => ({ setsByMuscle: {}, measurements: [] });

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export function normalizeEvolution(input: unknown): AvatarEvolutionData {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, any>;
  const sets: Partial<Record<MuscleKey, number>> = {};
  for (const { key } of MUSCLES) {
    const v = num(raw.setsByMuscle?.[key]);
    if (v) sets[key] = Math.floor(v);
  }
  const measurements: BodyMeasurement[] = Array.isArray(raw.measurements)
    ? raw.measurements.filter((m: any) => m && typeof m.date === 'string').map((m: any) => ({
        date: m.date,
        heightCm: num(m.heightCm), weightKg: num(m.weightKg), waistCm: num(m.waistCm),
        chestCm: num(m.chestCm), armCm: num(m.armCm), thighCm: num(m.thighCm), calfCm: num(m.calfCm),
      })).sort((a: BodyMeasurement, b: BodyMeasurement) => a.date.localeCompare(b.date))
    : [];
  return { setsByMuscle: sets, measurements, updatedAt: raw.updatedAt };
}

const LOCAL_KEY = 'nutriai_avatar_evolution_v1';

export function loadLocalEvolution(): AvatarEvolutionData {
  try { return normalizeEvolution(JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null')); }
  catch { return emptyEvolution(); }
}

export function saveLocalEvolution(data: AvatarEvolutionData) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(data)); } catch { /* sem armazenamento local */ }
}

export function mergeEvolution(profileData: unknown): AvatarEvolutionData {
  const fromProfile = normalizeEvolution(profileData);
  const local = loadLocalEvolution();
  const sets: Partial<Record<MuscleKey, number>> = {};
  for (const { key } of MUSCLES) {
    const v = Math.max(fromProfile.setsByMuscle[key] || 0, local.setsByMuscle[key] || 0);
    if (v) sets[key] = v;
  }
  const seen = new Set<string>();
  const measurements = [...fromProfile.measurements, ...local.measurements]
    .filter((m) => { const k = JSON.stringify(m); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.date.localeCompare(b.date));
  return { setsByMuscle: sets, measurements, updatedAt: fromProfile.updatedAt || local.updatedAt };
}

export function addSet(data: AvatarEvolutionData, muscle: MuscleKey): AvatarEvolutionData {
  return {
    ...data,
    setsByMuscle: { ...data.setsByMuscle, [muscle]: (data.setsByMuscle[muscle] || 0) + 1 },
    updatedAt: new Date().toISOString(),
  };
}

export function addMeasurement(data: AvatarEvolutionData, m: BodyMeasurement): AvatarEvolutionData {
  const rest = data.measurements.filter((x) => x.date !== m.date);
  return { ...data, measurements: [...rest, m].sort((a, b) => a.date.localeCompare(b.date)), updatedAt: new Date().toISOString() };
}

export const levelForSets = (sets: number) => Math.floor(Math.sqrt(Math.max(0, sets)));

export function progressToNextLevel(sets: number): number {
  const level = levelForSets(sets);
  const start = level * level;
  const end = (level + 1) * (level + 1);
  return Math.min(100, Math.round(((sets - start) / (end - start)) * 100));
}

export const trainingScale = (sets: number) => 1 + Math.min(0.35, Math.sqrt(Math.max(0, sets)) * 0.10);

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function measurementScales(m?: BodyMeasurement): Record<MuscleKey, number> {
  const base = Object.fromEntries(MUSCLES.map(({ key }) => [key, 1])) as Record<MuscleKey, number>;
  if (!m) return base;
  if (m.chestCm) { const s = clamp(m.chestCm / 95, 0.9, 1.18); base.peito = s; base.costas = clamp(1 + (s - 1) * 0.8, 0.92, 1.15); }
  if (m.armCm) { const s = clamp(m.armCm / 32, 0.88, 1.22); base.biceps = s; base.triceps = s; base.ombros = clamp(1 + (s - 1) * 0.6, 0.94, 1.14); }
  if (m.thighCm) { const s = clamp(m.thighCm / 55, 0.88, 1.22); base.pernas = s; base.gluteos = clamp(1 + (s - 1) * 0.8, 0.92, 1.18); }
  if (m.calfCm) base.panturrilha = clamp(m.calfCm / 36, 0.88, 1.22);
  if (m.waistCm) base.core = clamp(m.waistCm / 82, 0.9, 1.14);
  return base;
}

export interface EvolutionScaleOptions { training?: boolean; measurement?: 'latest' | 'first' | 'none'; }

export function getEvolutionScales(data: AvatarEvolutionData, opts: EvolutionScaleOptions = {}): Record<MuscleKey, number> {
  const training = opts.training !== false;
  const which = opts.measurement || 'latest';
  const m = which === 'none' ? undefined : which === 'first' ? data.measurements[0] : data.measurements[data.measurements.length - 1];
  const fromMeasure = measurementScales(m);
  const out = {} as Record<MuscleKey, number>;
  for (const { key } of MUSCLES) {
    const t = training ? trainingScale(data.setsByMuscle[key] || 0) : 1;
    out[key] = clamp(fromMeasure[key] * t, 0.85, 1.45);
  }
  return out;
}

const KEYWORDS: [MuscleKey, string[]][] = [
  // Exercícios específicos primeiro: o nome manda sobre músculos secundários.
  ['ombros', ['elevação lateral', 'elevacao lateral', 'elevação frontal', 'elevacao frontal', 'crucifixo inverso', 'crucifixo invertido', 'voador inverso', 'remada alta', 'face pull', 'arnold', 'desenvolvimento']],
  ['peito', ['crossover', 'cross over', 'peck deck', 'supino', 'crucifixo']],
  ['costas', ['puxada', 'remada', 'barra fixa', 'pullover', 'levantamento terra']],
  ['gluteos', ['cadeira abdutora', 'abdutora', 'mobilidade de quadril', 'elevação pélvica', 'elevacao pelvica', 'hip thrust']],
  ['pernas', ['agachamento', 'leg press', 'cadeira extensora', 'mesa flexora', 'adutora', 'avanço', 'avanco', 'passada', 'búlgaro', 'bulgaro', 'corrida', 'polichinelo', 'caminhada', 'esteira', 'mesa flexora', 'cadeira flexora', 'afundo', 'stiff', 'corrida', 'polichinelo']],
  ['panturrilha', ['panturrilha', 'gemeos', 'gêmeos', 'calf', 'solear']],
  ['gluteos', ['gluteo', 'glúteo', 'glute', 'hip thrust', 'abdutora', 'quadril', 'extensao de quadril', 'extensão de quadril', 'elevacao pelvica', 'elevação pélvica', 'ponte']],
  ['triceps', ['triceps', 'tríceps', 'rosca francesa', 'testa', 'mergulho', 'kickback', 'coice de triceps', 'coice de tríceps', 'paralela', 'kickback']],
  ['biceps', ['biceps', 'bíceps', 'rosca', 'bicep curl', 'arm curl']],
  ['core', ['abdominal', 'prancha', 'elevacao de pernas', 'elevação de pernas', 'abdomen', 'abdômen', 'obliquo', 'oblíquo']],
  ['peito', ['peito', 'peitoral', 'supino', 'crucifixo', 'crossover', 'cross over', 'voador', 'peck deck', 'chest', 'pectoral', 'flexao', 'flexão']],
  ['costas', ['costas', 'dorsal', 'puxada', 'latissimo', 'latíssimo', 'pullover', 'levantamento terra', 'remada', 'trapezio', 'trapézio', 'barra fixa', 'back']],
  ['ombros', ['ombro', 'deltoid', 'desenvolvimento', 'elevacao lateral', 'elevação lateral', 'shoulder']],
  ['pernas', ['perna', 'agachamento', 'leg press', 'cadeira extensora', 'mesa flexora', 'adutora', 'avanço', 'avanco', 'passada', 'búlgaro', 'bulgaro', 'corrida', 'polichinelo', 'caminhada', 'esteira', 'cadeira flexora', 'quadriceps', 'quadríceps', 'posterior', 'afundo', 'lunge', 'stiff', 'hack']],
];

export function mapExerciseToMuscle(name?: string, targetMuscles?: string[], group?: string): MuscleKey {
  const candidates = [name || '', ...(targetMuscles || []), group || ''].map((s) => s.toLowerCase()); for (const text of candidates) {
  for (const [key, words] of KEYWORDS) if (words.some((w) => text.includes(w))) return key;
  } return 'core';
}

export const muscleLabel = (key: MuscleKey) => MUSCLES.find((m) => m.key === key)?.label || key;
