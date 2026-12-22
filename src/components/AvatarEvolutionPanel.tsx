import React, { useMemo, useState } from 'react';
import { UserProfile } from '../types';
import AvatarAnatomico from './AvatarAnatomico';
import { useLanguage } from '../contexts/LanguageContext';
import {
  MUSCLES, BodyMeasurement, addMeasurement, levelForSets,
  mergeEvolution, progressToNextLevel, saveLocalEvolution, trainingScale,
} from '../lib/avatarEvolution';

interface Props {
  profile: UserProfile;
  onUpdateProfile: (p: UserProfile) => void;
}

const FIELDS: { key: keyof BodyMeasurement; label: string; labelEn: string; unit: string }[] = [
  { key: 'heightCm', label: 'Altura', labelEn: 'Height', unit: 'cm' },
  { key: 'weightKg', label: 'Peso', labelEn: 'Weight', unit: 'kg' },
  { key: 'waistCm', label: 'Cintura', labelEn: 'Waist', unit: 'cm' },
  { key: 'chestCm', label: 'Peito', labelEn: 'Chest', unit: 'cm' },
  { key: 'armCm', label: 'Braço', labelEn: 'Arm', unit: 'cm' },
  { key: 'thighCm', label: 'Coxa', labelEn: 'Thigh', unit: 'cm' },
  { key: 'calfCm', label: 'Panturrilha', labelEn: 'Calf', unit: 'cm' },
];

const MUSCLE_LABELS_EN: Record<string, string> = {
  peito: 'Chest',
  costas: 'Back',
  ombros: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  pernas: 'Legs',
  gluteos: 'Glutes',
  core: 'Abs',
  panturrilha: 'Calves',
};

const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (iso: string, isEn: boolean) => {
  const [y, m, d] = iso.split('-');
  return isEn ? `${m}/${d}/${y}` : `${d}/${m}/${y}`;
};

const latestMeasurementToValues = (m?: BodyMeasurement): Record<string, string> => {
  if (!m) return {};
  const out: Record<string, string> = {};
  for (const f of FIELDS) {
    const val = m[f.key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      out[f.key] = String(val);
    }
  }
  return out;
};

export default function AvatarEvolutionPanel({ profile, onUpdateProfile }: Props) {
  const { language } = useLanguage();
  const isEn = (language || '').toLowerCase().startsWith('en');
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today());
  const [values, setValues] = useState<Record<string, string>>({});
  const [savedMsg, setSavedMsg] = useState('');

  const data = useMemo(() => mergeEvolution((profile as any).avatarEvolution), [profile]);
  const totalSets = MUSCLES.reduce((sum, m) => sum + (data.setsByMuscle[m.key] || 0), 0);
  const beforeProfile = { ...profile, avatarEvolution: { setsByMuscle: {}, measurements: data.measurements.slice(0, 1) } } as UserProfile;
  const nowProfile = { ...profile, avatarEvolution: data } as UserProfile;

  const handleToggleOpen = () => {
    const nextOpen = !open;
    if (nextOpen) {
      const latest = data.measurements[data.measurements.length - 1];
      setValues(latestMeasurementToValues(latest));
      setDate(today());
      setSavedMsg('');
    }
    setOpen(nextOpen);
  };

  const saveMeasurement = () => {
    const measurement: BodyMeasurement = { date: date || today() };
    let hasValue = false;
    for (const f of FIELDS) {
      const v = parseFloat((values[f.key] || '').replace(',', '.'));
      if (Number.isFinite(v) && v > 0) { (measurement as any)[f.key] = v; hasValue = true; }
    }
    if (!hasValue) {
      setSavedMsg(isEn ? 'Enter at least one measurement to save.' : 'Preencha pelo menos uma medida para salvar.');
      return;
    }
    const next = addMeasurement(data, measurement);
    saveLocalEvolution(next);
    onUpdateProfile({
      ...profile,
      avatarEvolution: next,
      ...(measurement.heightCm ? { height: measurement.heightCm } : {}),
      ...(measurement.weightKg ? { weight: measurement.weightKg } : {}),
    } as UserProfile);
    setSavedMsg(
      isEn
        ? `Measurements for ${fmtDate(measurement.date, true)} saved. Your avatar proportions have been updated.`
        : `Medidas de ${fmtDate(measurement.date, false)} salvas. O avatar já ajustou as proporções.`
    );
  };

  return (
    <section className="rounded-3xl border border-emerald-500/30 bg-slate-900 text-white p-5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-black">{isEn ? 'Avatar evolution' : 'Evolução do avatar'}</h3>
          <p className="text-sm text-slate-300">
            {isEn
              ? `${totalSets} ${totalSets === 1 ? 'set completed' : 'sets completed'} adding progress to trained muscles.`
              : `${totalSets} ${totalSets === 1 ? 'série concluída' : 'séries concluídas'} somando progresso nos músculos treinados.`}
          </p>
        </div>
        <button type="button" onClick={handleToggleOpen} className="rounded-full bg-emerald-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-emerald-400">
          {open
            ? (isEn ? 'Close evolution' : 'Fechar evolução')
            : (isEn ? 'View avatar evolution' : 'Ver evolução do avatar')}
        </button>
      </div>

      {open && (
        <div className="mt-5 space-y-6">
          <p className="rounded-2xl bg-white/5 p-3 text-xs leading-relaxed text-slate-300">
            {isEn
              ? 'Visual motivation representation: the avatar gradually grows as you complete workout sets and adjusts proportions based on the measurements you enter. It is not a real-body scan or a guarantee of results.'
              : 'Representação visual de motivação: o avatar cresce aos poucos conforme você conclui séries no treino e ajusta as proporções pelas medidas que você informa. Não é medição do seu corpo real nem garantia de resultado.'}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <figure className="rounded-2xl bg-white/5 p-2 text-center">
              <div className="h-64 overflow-hidden rounded-xl">
                <AvatarAnatomico profile={beforeProfile} exerciseId="barbell-curl" isPlaying={false} />
              </div>
              <figcaption className="py-2 text-sm font-bold">{isEn ? 'Before' : 'Antes'}</figcaption>
            </figure>
            <figure className="rounded-2xl bg-emerald-500/10 p-2 text-center ring-1 ring-emerald-500/40">
              <div className="h-64 overflow-hidden rounded-xl">
                <AvatarAnatomico profile={nowProfile} exerciseId="barbell-curl" isPlaying={false} />
              </div>
              <figcaption className="py-2 text-sm font-bold text-emerald-300">{isEn ? 'Now' : 'Agora'}</figcaption>
            </figure>
          </div>

          <div className="space-y-3">
            <h4 className="font-black">{isEn ? 'Level by muscle' : 'Nível por músculo'}</h4>
            {MUSCLES.map(({ key, label }) => {
              const sets = data.setsByMuscle[key] || 0;
              const growth = Math.round((trainingScale(sets) - 1) * 100);
              const muscleLabel = isEn ? (MUSCLE_LABELS_EN[key] || label) : label;
              return (
                <div key={key}>
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold">{muscleLabel}</span>
                    <span className="text-slate-300">
                      {isEn
                        ? `Level ${levelForSets(sets)} · ${sets} ${sets === 1 ? 'set' : 'sets'} · +${growth}% on avatar`
                        : `Nível ${levelForSets(sets)} · ${sets} ${sets === 1 ? 'série' : 'séries'} · +${growth}% no avatar`}
                    </span>
                  </div>
                  <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${sets === 0 ? 0 : Math.max(8, progressToNextLevel(sets))}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-3">
            <h4 className="font-black">{isEn ? 'My measurements (optional)' : 'Minhas medidas (opcional)'}</h4>
            <p className="text-sm text-slate-300">
              {isEn
                ? 'Enter whatever you like: the starting avatar will better match your proportions. You can update them over time.'
                : 'Informe o que quiser: o avatar inicial fica mais parecido com suas proporções. Você pode atualizar com o tempo.'}
            </p>
            <label className="block text-sm">
              {isEn ? 'Measurement date' : 'Data da medição'}
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 w-full rounded-xl border border-white/15 bg-slate-800 px-3 py-2 text-white" />
            </label>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {FIELDS.map((f) => (
                <label key={f.key} className="block text-sm">
                  {isEn ? f.labelEn : f.label} ({f.unit})
                  <input inputMode="decimal" placeholder="—" value={values[f.key] || ''}
                    onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-white/15 bg-slate-800 px-3 py-2 text-white" />
                </label>
              ))}
            </div>
            <button type="button" onClick={saveMeasurement} className="rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400">
              {isEn ? 'Save measurements' : 'Salvar medidas'}
            </button>
            {savedMsg && <p className="text-sm font-semibold text-emerald-300" role="status">{savedMsg}</p>}
          </div>

          {data.measurements.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-black">{isEn ? 'Measurements over time' : 'Medidas ao longo do tempo'}</h4>
              {[...data.measurements].reverse().map((m) => (
                <div key={m.date} className="rounded-2xl bg-white/5 p-3 text-sm text-slate-200">
                  <strong>{fmtDate(m.date, isEn)}</strong>{' — '}
                  {FIELDS.filter((f) => (m as any)[f.key]).map((f) => `${isEn ? f.labelEn : f.label} ${(m as any)[f.key]} ${f.unit}`).join(' · ')}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
