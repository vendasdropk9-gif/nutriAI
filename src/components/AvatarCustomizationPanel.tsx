import React from 'react';
import { Palette, RotateCcw, Scissors, Shirt, Sparkles, User, Check } from 'lucide-react';
import { UserProfile } from '../types';
import {
  BODY_BUILD_PRESETS,
  HAIR_COLOR_PRESETS,
  HAIR_STYLE_PRESETS,
  AVATAR_OUTFIT_PRESETS, OUTFIT_COLOR_PRESETS, type AvatarOutfitId,
  SKIN_TONE_PRESETS,
  type AvatarBodyBuildId,
  type AvatarCustomizationConfig,
  type AvatarGender,
  type AvatarHairColorId,
  type AvatarHairStyleId,
  type AvatarOutfitColorId,
  type AvatarSkinToneId,
  buildProfileAvatarPatch,
  getBodyBuildPreset,
  getHairColorPreset,
  getOutfitColorPreset,
  getSkinTonePreset,
} from '../lib/avatarCustomization';
import { avatarGlobalStore, useAvatarGlobalState } from '../lib/avatarGlobalState';
import { playSfx, vibrate } from '../lib/sensory';
import { useLanguage } from '../contexts/LanguageContext';

export interface AvatarCustomizationPanelProps {
  profile?: UserProfile | null;
  onUpdateProfile?: (
    value: UserProfile | null | ((prev: UserProfile | null) => UserProfile | null)
  ) => void;
  compact?: boolean;
  className?: string;
}

export function persistAvatarCustomizationToProfile(
  next: AvatarCustomizationConfig,
  profile?: UserProfile | null,
  onUpdateProfile?: (
    value: UserProfile | null | ((prev: UserProfile | null) => UserProfile | null)
  ) => void
) {
  if (!onUpdateProfile) return;
  const patch = buildProfileAvatarPatch(next);
  onUpdateProfile((prev) => {
    const base = prev || profile;
    if (!base) return prev;
    return {
      ...base,
      ...patch,
    };
  });
}

export function AvatarCustomizationPanel({
  profile,
  onUpdateProfile,
  compact = false,
  className = '',
}: AvatarCustomizationPanelProps) {
  const { language } = useLanguage();
  const isEn = language.startsWith('en');
  const globalState = useAvatarGlobalState();
  const customization = globalState.customization;

  const activeSkin = getSkinTonePreset(customization.skinToneId);
  const activeHairColor = getHairColorPreset(customization.hairColor);
  const activeOutfit = getOutfitColorPreset(customization.outfitColorId);
  const activeBuild = getBodyBuildPreset(customization.bodyBuild);

  const commit = (next: AvatarCustomizationConfig) => {
    persistAvatarCustomizationToProfile(next, profile, onUpdateProfile);
  };

  const handleGender = (gender: AvatarGender) => {
    playSfx('tap');
    vibrate(10);
    const next = avatarGlobalStore.setGender(gender);
    commit(next);
  };

  const handleSkinTone = (id: AvatarSkinToneId) => {
    playSfx('tap');
    vibrate(10);
    const next = avatarGlobalStore.setSkinTone(id);
    commit(next);
  };

  const handleHairStyle = (id: AvatarHairStyleId) => {
    playSfx('tap');
    vibrate(10);
    const next = avatarGlobalStore.setHairStyle(id);
    commit(next);
  };

  const handleHairColor = (id: AvatarHairColorId) => {
    playSfx('tap');
    vibrate(10);
    const next = avatarGlobalStore.setHairColor(id);
    commit(next);
  };

  const handleOutfit = (id: AvatarOutfitId) => { playSfx('tap'); vibrate(10); const next = avatarGlobalStore.setOutfit(id); commit(next); }; const handleOutfitColor = (id: AvatarOutfitColorId) => {
    playSfx('tap');
    vibrate(10);
    const next = avatarGlobalStore.setOutfitColorId(id);
    commit(next);
  };

  const handleBodyBuild = (id: AvatarBodyBuildId) => {
    playSfx('tap');
    vibrate(10);
    const next = avatarGlobalStore.setBodyBuild(id);
    commit(next);
  };

  const [panelOpen, setPanelOpen] = React.useState(false); const handleReset = () => {
    playSfx('tap');
    vibrate(12);
    const next = avatarGlobalStore.resetCustomization();
    commit(next);
  };

  return (
    <section
      aria-label={isEn ? 'Customize avatar' : 'Personalizar avatar'}
      data-testid="avatar-customization-panel"
      className={`w-full rounded-3xl bg-[#070f23] border border-sky-500/35 shadow-[0_14px_40px_rgba(0,0,0,0.55)] text-white ${
        compact ? 'p-3.5 space-y-3.5' : 'p-4 sm:p-5 space-y-4'
      } ${className}`}
    >
      <button type="button" aria-expanded={panelOpen} onClick={() => setPanelOpen((v) => !v)} className="w-full min-h-11 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-sm font-bold text-white">{panelOpen ? (isEn ? 'Close customization' : 'Fechar personalização') : (isEn ? 'Customize avatar' : 'Personalizar avatar')}</button>{panelOpen && (<>{/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-sky-500/20">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-left">
            <h3 className="text-sm sm:text-base font-bold tracking-tight text-white">
              {isEn ? 'Customize avatar' : 'Personalizar avatar'}
            </h3>
            <p className="text-[11px] text-slate-400 leading-tight">
              {isEn ? 'Real-time 3D preview saved to your profile' : 'Visualização 3D em tempo real e salva no seu perfil'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
          title={isEn ? 'Restore recommended default' : 'Restaurar padrão recomendado'}
        >
          <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
          <span>{isEn ? 'Default' : 'Padrão'}</span>
        </button>
      </div>

      {/* 1. Modelo: Homem / Mulher */}
      <div className="space-y-1.5 text-left">
        <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
          <User className="w-3.5 h-3.5 text-emerald-400" />
          <span>{isEn ? 'Model' : 'Modelo'}</span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          {[
            { id: 'female' as const, label: isEn ? 'Women' : 'Mulher' },
            { id: 'male' as const, label: isEn ? 'Men' : 'Homem' },
          ].map((opt) => {
            const active = customization.gender === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                data-avatar-gender={opt.id}
                onClick={() => handleGender(opt.id)}
                className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer active:scale-[0.98] ${
                  active
                    ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.3)]'
                    : 'bg-[#0b1630] text-slate-300 border-slate-700/80 hover:border-sky-400/50 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Tonalidade de Pele */}
      <div className="space-y-2 text-left">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5 text-amber-400" />
            <span>{isEn ? 'Skin tone' : 'Tonalidade de pele'}</span>
          </label>
          <span className="text-[11px] font-semibold text-sky-300">{isEn ? (activeSkin.labelEn || activeSkin.label) : activeSkin.label}</span>
        </div>

        <div className="grid grid-cols-6 gap-2">
          {SKIN_TONE_PRESETS.map((tone) => {
            const active = customization.skinToneId === tone.id;
            const toneLabel = isEn ? (tone.labelEn || tone.label) : tone.label;
            return (
              <button
                key={tone.id}
                type="button"
                aria-pressed={active}
                aria-label={isEn ? `Skin tone ${toneLabel}` : `Tom de pele ${toneLabel}`}
                data-skin-tone={tone.id}
                onClick={() => handleSkinTone(tone.id)}
                className={`group flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-all cursor-pointer active:scale-95 ${
                  active
                    ? 'bg-slate-800/90 border-emerald-400 shadow-md ring-1 ring-emerald-400/40'
                    : 'bg-[#0b1630]/80 border-slate-800 hover:border-slate-600'
                }`}
                title={toneLabel}
              >
                <span
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-white/25 flex items-center justify-center shadow-inner"
                  style={{ backgroundColor: tone.swatchHex }}
                >
                  {active && (
                    <Check
                      className={`w-3.5 h-3.5 drop-shadow ${
                        tone.id === 'claro_rosado' || tone.id === 'claro_dourado'
                          ? 'text-slate-900'
                          : 'text-white'
                      }`}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Estilo & Cor do Cabelo */}
      <div className="space-y-2.5 text-left">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5 text-sky-400" />
            <span>{isEn ? 'Hairstyle' : 'Estilo de cabelo'}</span>
          </label>
          <span className="text-[11px] font-semibold text-slate-400">{isEn ? (activeHairColor.labelEn || activeHairColor.label) : activeHairColor.label}</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {HAIR_STYLE_PRESETS.map((style) => {
            const active = customization.hairStyle === style.id;
            return (
              <button
                key={style.id}
                type="button"
                aria-pressed={active}
                data-hair-style={style.id}
                onClick={() => handleHairStyle(style.id)}
                className={`min-h-[44px] px-2 py-2 rounded-xl border text-[11px] font-bold leading-tight transition-all cursor-pointer active:scale-[0.98] ${
                  active
                    ? 'bg-sky-500 text-white border-sky-300 shadow-md shadow-sky-500/25'
                    : 'bg-[#0b1630] text-slate-300 border-slate-700/80 hover:border-sky-400/50 hover:text-white'
                }`}
                title={isEn ? (style.shortDescEn || style.shortDesc) : style.shortDesc}
              >
                {isEn ? (style.labelEn || style.label) : style.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] font-semibold text-slate-400">{isEn ? 'Hair color:' : 'Cor do cabelo:'}</span>
          <div className="flex items-center gap-2">
            {HAIR_COLOR_PRESETS.map((hc) => {
              const active = customization.hairColor === hc.id;
              const hcLabel = isEn ? (hc.labelEn || hc.label) : hc.label;
              return (
                <button
                  key={hc.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={isEn ? `Hair color ${hcLabel}` : `Cor de cabelo ${hcLabel}`}
                  data-hair-color={hc.id}
                  onClick={() => handleHairColor(hc.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-all cursor-pointer active:scale-95 ${
                    active
                      ? 'bg-slate-800 text-white border-emerald-400 shadow-sm'
                      : 'bg-[#0b1630] text-slate-300 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0"
                    style={{ backgroundColor: hc.swatchHex }}
                  />
                  <span>{hcLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3b. Roupa de academia */} <div className="space-y-2"><p className="text-xs font-bold text-slate-200">{isEn ? 'Gym outfit' : 'Roupa de academia'}</p><div className="grid grid-cols-2 gap-2">{AVATAR_OUTFIT_PRESETS.map((o) => (<button key={o.id} type="button" aria-pressed={customization.outfit === o.id} onClick={() => handleOutfit(o.id)} className={`min-h-11 rounded-xl border px-2 py-2 text-xs font-bold ${customization.outfit === o.id ? 'border-emerald-400 bg-emerald-500/20 text-white' : 'border-slate-700 bg-slate-900 text-slate-300'}`}>{customization.gender === 'female' ? (isEn ? (o.labelFemaleEn || o.labelFemale) : o.labelFemale) : (isEn ? (o.labelMaleEn || o.labelMale) : o.labelMale)}</button>))}</div></div> {/* 4. Cor da Roupa */}
      <div className="space-y-2 text-left">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
            <Shirt className="w-3.5 h-3.5 text-emerald-400" />
            <span>{isEn ? 'Outfit color' : 'Cor da roupa'}</span>
          </label>
          <span className="text-[11px] font-semibold text-emerald-300">{isEn ? (activeOutfit.labelEn || activeOutfit.label) : activeOutfit.label}</span>
        </div>

        <div className="grid grid-cols-6 gap-2">
          {OUTFIT_COLOR_PRESETS.map((outfit) => {
            const active = customization.outfitColorId === outfit.id;
            const outfitLabel = isEn ? (outfit.labelEn || outfit.label) : outfit.label;
            return (
              <button
                key={outfit.id}
                type="button"
                aria-pressed={active}
                aria-label={isEn ? `Outfit color ${outfitLabel}` : `Cor da roupa ${outfitLabel}`}
                data-outfit-color={outfit.id}
                onClick={() => handleOutfitColor(outfit.id)}
                className={`flex items-center justify-center min-h-[42px] p-1.5 rounded-xl border transition-all cursor-pointer active:scale-95 ${
                  active
                    ? 'bg-slate-800 border-emerald-400 shadow-md ring-1 ring-emerald-400/40'
                    : 'bg-[#0b1630]/80 border-slate-800 hover:border-slate-600'
                }`}
                title={outfitLabel}
              >
                <span
                  className="w-6 h-6 sm:w-7 sm:h-7 rounded-full border border-white/25 flex items-center justify-center"
                  style={{ backgroundColor: outfit.swatchHex }}
                >
                  {active && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. Tipo Corporal */}
      <div className="space-y-1.5 text-left">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-bold text-slate-200">{isEn ? 'Body type' : 'Tipo corporal'}</label>
          <span className="text-[11px] font-semibold text-slate-400">{isEn ? (activeBuild.labelEn || activeBuild.label) : activeBuild.label}</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {BODY_BUILD_PRESETS.map((build) => {
            const active = customization.bodyBuild === build.id;
            return (
              <button
                key={build.id}
                type="button"
                aria-pressed={active}
                data-body-build={build.id}
                onClick={() => handleBodyBuild(build.id)}
                className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer active:scale-[0.98] ${
                  active
                    ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-md shadow-emerald-500/20'
                    : 'bg-[#0b1630] text-slate-300 border-slate-700/80 hover:border-sky-400/50 hover:text-white'
                }`}
              >
                {isEn ? (build.labelEn || build.label) : build.label}
              </button>
            );
          })}
        </div>
      </div>
    </>)} </section>
  );
}

export default AvatarCustomizationPanel;
