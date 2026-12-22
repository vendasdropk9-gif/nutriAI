import React, { useMemo, useState } from 'react';
import * as THREE from 'three';
import { Sparkles, Mic, Heart, Smile, Brain, Flame } from 'lucide-react';
import avatarGlobalStore, { useAvatarGlobalState, MaluEmotionType } from '../lib/avatarGlobalState';
import { speak, resolveAutoLocale } from '../lib/speech';
import { playSfx, vibrate } from '../lib/sensory';
import { ErrorBoundary } from './ErrorBoundary';
import { DEFAULT_MALU_AVATAR_URL, sanitizeMaluAvatarUrl } from '../lib/maluAvatar';

export interface MaluSkinMicroTextures {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  toneMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface MaluSkinUniforms {
  uTime: { value: number };
  uSpeakingGlow: { value: number };
  uEmotionWarmth: { value: number };
  uSubsurfaceColor: { value: THREE.Color };
  uPointerTilt: { value: THREE.Vector2 };
}

export const MALU_SKIN_SSS_SHADER_SNIPPET = /* glsl */ `
  // Dynamic pre-integrated subsurface wrap scattering & vital glow
  vec3 skinNormalView = normalize(vNormal);
  vec3 sssKeyDir = normalize(vec3(0.48, 0.72, 0.76));
  float sssNdotL = dot(skinNormalView, sssKeyDir);
  float sssWrap = smoothstep(-0.38, 0.42, sssNdotL) * (1.0 - smoothstep(0.18, 0.78, sssNdotL));
  float sssBack = pow(clamp(1.0 - max(0.0, dot(skinNormalView, normalize(vViewPosition))), 0.0, 1.0), 2.4);
  float vitalityWave = 0.94 + 0.06 * sin(uTime * 1.6);
  float warmthBoost = (0.16 + uEmotionWarmth * 0.09 + uSpeakingGlow * 0.10) * vitalityWave;
  vec3 pointerLightDir = normalize(vec3(uPointerTilt.x * 0.65, uPointerTilt.y * 0.55 + 0.25, 0.85));
  float pointerWarmth = pow(max(0.0, dot(skinNormalView, pointerLightDir)), 2.2) * 0.055;
  gl_FragColor.rgb += uSubsurfaceColor * (sssWrap * warmthBoost + sssBack * 0.085 + pointerWarmth);
`;

export function resolveMaluSkinTonePalette(skinTone?: string): { base: string; subsurface: string } {
  const s = (skinTone || '').toLowerCase().trim();
  if (s.startsWith('#')) {
    try {
      const c = new THREE.Color(s);
      const sub = new THREE.Color(
        Math.min(1.0, c.r * 1.18 + 0.16),
        Math.max(0.05, c.g * 0.42 + 0.04),
        Math.max(0.04, c.b * 0.30 + 0.03)
      );
      return { base: s, subsurface: `#${sub.getHexString()}` };
    } catch {
      // Fallback to default warm balanced skin palette below
    }
  }
  if (s.includes('clara') || s.includes('claro') || s.includes('fair') || s.includes('light') || s.includes('porcelana')) {
    return { base: '#f4d3be', subsurface: '#ee7b68' };
  }
  if (s.includes('parda') || s.includes('bronze') || s.includes('atlet') || s.includes('tan') || s.includes('moren') || s.includes('médio') || s.includes('medio') || s.includes('dourad')) {
    return { base: '#d99e76', subsurface: '#c44b31' };
  }
  if (s.includes('escura') || s.includes('dark') || s.includes('negra') || s.includes('negro') || s.includes('ébano') || s.includes('ebano')) {
    return { base: '#6e3f2b', subsurface: '#8d2f1e' };
  }
  return { base: '#ecc1a1', subsurface: '#e06c53' };
}

export function createMaluSkinMicroTextures(): MaluSkinMicroTextures | null {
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

    const toneCanvas = document.createElement('canvas');
    toneCanvas.width = size;
    toneCanvas.height = size;
    const toneCtx = toneCanvas.getContext('2d');

    if (!normCtx || !roughCtx || !toneCtx) return null;

    const normImg = normCtx.createImageData(size, size);
    const roughImg = roughCtx.createImageData(size, size);
    const toneImg = toneCtx.createImageData(size, size);

    const nData = normImg.data;
    const rData = roughImg.data;
    const tData = toneImg.data;

    const heightField = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      const fy = y / size;
      for (let x = 0; x < size; x++) {
        const fx = x / size;
        // Multi-harmonic isotropic dermal micro-pores & satin velvet grain (tileable 2*PI*k)
        const p1 = Math.sin(fx * 50.2655) * Math.cos(fy * 50.2655) * 0.42;
        const p2 = Math.sin(fx * 100.531 + fy * 75.3982) * 0.28;
        const p3 = Math.cos(fx * 150.796 - fy * 125.664) * 0.16;
        heightField[y * size + x] = p1 + p2 + p3;
      }
    }

    const strength = 5.2;
    for (let y = 0; y < size; y++) {
      const yPrev = (y - 1 + size) % size;
      const yNext = (y + 1) % size;
      const fy = y / size;
      for (let x = 0; x < size; x++) {
        const xPrev = (x - 1 + size) % size;
        const xNext = (x + 1) % size;
        const fx = x / size;
        const idx = (y * size + x) * 4;

        const dhdx = (heightField[y * size + xNext] - heightField[y * size + xPrev]) * 0.5;
        const dhdy = (heightField[yNext * size + x] - heightField[yPrev * size + x]) * 0.5;
        nData[idx] = Math.max(0, Math.min(255, Math.round(128 - dhdx * strength * 128)));
        nData[idx + 1] = Math.max(0, Math.min(255, Math.round(128 - dhdy * strength * 128)));
        nData[idx + 2] = 250;
        nData[idx + 3] = 255;

        const roughVal = Math.max(82, Math.min(148, Math.round(106 + Math.max(0, -heightField[y * size + x]) * 24)));
        rData[idx] = roughVal;
        rData[idx + 1] = roughVal;
        rData[idx + 2] = roughVal;
        rData[idx + 3] = 255;

        // Soft organic warmth variation near neutral white (multiplied cleanly by material.color)
        const softGlow = Math.sin(fx * 6.28318) * Math.sin(fy * 6.28318) * 6;
        tData[idx] = Math.max(236, Math.min(255, Math.round(252 + softGlow * 0.4)));
        tData[idx + 1] = Math.max(228, Math.min(255, Math.round(245 + softGlow * 0.25)));
        tData[idx + 2] = Math.max(222, Math.min(255, Math.round(240 - softGlow * 0.2)));
        tData[idx + 3] = 255;
      }
    }

    normCtx.putImageData(normImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);
    toneCtx.putImageData(toneImg, 0, 0);

    const normalMap = new THREE.CanvasTexture(normCanvas);
    normalMap.wrapS = THREE.RepeatWrapping;
    normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.repeat.set(4, 4);
    normalMap.needsUpdate = true;

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(4, 4);
    roughnessMap.needsUpdate = true;

    const toneMap = new THREE.CanvasTexture(toneCanvas);
    toneMap.colorSpace = THREE.SRGBColorSpace;
    toneMap.wrapS = THREE.RepeatWrapping;
    toneMap.wrapT = THREE.RepeatWrapping;
    toneMap.repeat.set(2, 2);
    toneMap.needsUpdate = true;

    return {
      normalMap,
      roughnessMap,
      toneMap,
      dispose: () => {
        normalMap.dispose();
        roughnessMap.dispose();
        toneMap.dispose();
      },
    };
  } catch {
    return null;
  }
}

export function createMaluLivingSkinMaterial(
  textures: MaluSkinMicroTextures | null,
  skinTone?: string
): THREE.MeshPhysicalMaterial {
  const palette = resolveMaluSkinTonePalette(skinTone);
  const skinUniforms: MaluSkinUniforms = {
    uTime: { value: 0 },
    uSpeakingGlow: { value: 0 },
    uEmotionWarmth: { value: 0.65 },
    uSubsurfaceColor: { value: new THREE.Color(palette.subsurface) },
    uPointerTilt: { value: new THREE.Vector2(0, 0) },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: palette.base,
    map: textures?.toneMap ?? null,
    roughness: 0.37,
    roughnessMap: textures?.roughnessMap ?? null,
    metalness: 0.0,
    normalMap: textures?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.09, 0.09),
    clearcoat: 0.24,
    clearcoatRoughness: 0.28,
    clearcoatNormalMap: textures?.normalMap ?? null,
    clearcoatNormalScale: new THREE.Vector2(0.05, 0.05),
    sheen: 0.78,
    sheenColor: new THREE.Color(palette.subsurface),
    sheenRoughness: 0.40,
    specularIntensity: 0.74,
  });

  material.userData.skinUniforms = skinUniforms;
  material.userData.shaderSnippet = MALU_SKIN_SSS_SHADER_SNIPPET;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = skinUniforms.uTime;
    shader.uniforms.uSpeakingGlow = skinUniforms.uSpeakingGlow;
    shader.uniforms.uEmotionWarmth = skinUniforms.uEmotionWarmth;
    shader.uniforms.uSubsurfaceColor = skinUniforms.uSubsurfaceColor;
    shader.uniforms.uPointerTilt = skinUniforms.uPointerTilt;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uSpeakingGlow;
        uniform float uEmotionWarmth;
        uniform vec3 uSubsurfaceColor;
        uniform vec2 uPointerTilt;`
      )
      .replace(
        '#include <dithering_fragment>',
        `${MALU_SKIN_SSS_SHADER_SNIPPET}
        #include <dithering_fragment>`
      );
  };
  material.customProgramCacheKey = () => 'malu-living-skin-sss-v1';

  return material;
}

interface Malu3DAvatarProps {
  size?: 'sm' | 'md' | 'lg' | 'hero' | 'fill';
  variant?: 'card' | 'circle';
  skinTone?: string;
  avatarUrl?: string;
  showControls?: boolean;
  interactiveGaze?: boolean;
  onTalkClick?: () => void;
  className?: string;
}

export function Malu3DAvatar({
  size = 'hero',
  variant = 'card',
  avatarUrl,
  showControls = true,
  onTalkClick,
  className = ''
}: Malu3DAvatarProps) {
  const globalState = useAvatarGlobalState();
  const { maluEmotion, maluLipSync } = globalState;
  const [imageLoadError, setImageLoadError] = useState(false);

  const resolvedAvatarUrl = useMemo(() => sanitizeMaluAvatarUrl(avatarUrl), [avatarUrl]);

  const sizeClasses = {
    sm: 'w-24 h-24 sm:w-28 sm:h-28',
    md: 'w-36 h-36 sm:w-44 sm:h-44',
    lg: 'w-48 h-48 sm:w-56 sm:h-56',
    hero: 'w-48 h-48 sm:w-60 sm:h-60 md:w-64 md:h-64',
    fill: 'w-full h-full'
  }[size];

  const emotionBadgeMeta = useMemo(() => {
    switch (maluEmotion) {
      case 'alegre':
      case 'happy':
        return { label: 'Alegre & Acolhedora', icon: <Smile className="w-3.5 h-3.5 text-emerald-400" />, color: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' };
      case 'focada':
      case 'motivating':
        return { label: 'Focada & Determinada', icon: <Flame className="w-3.5 h-3.5 text-amber-400" />, color: 'bg-amber-500/15 border-amber-500/30 text-amber-300' };
      case 'calma':
        return { label: 'Calma & Serena', icon: <Heart className="w-3.5 h-3.5 text-teal-400" />, color: 'bg-teal-500/15 border-teal-500/30 text-teal-300' };
      case 'pensativa':
      case 'thoughtful':
        return { label: 'Pensativa & Analítica', icon: <Brain className="w-3.5 h-3.5 text-cyan-400" />, color: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300' };
      case 'neutral':
      default:
        return { label: 'Pronta para Orientar', icon: <Sparkles className="w-3.5 h-3.5 text-emerald-400" />, color: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' };
    }
  }, [maluEmotion]);

  const handleTestVoice = (testEmotion: MaluEmotionType) => {
    playSfx('tap');
    vibrate(20);
    avatarGlobalStore.setMaluEmotion(testEmotion);

    const phrases = {
      alegre: "Que alegria ver você cuidando da sua saúde hoje! Vamos juntos conquistar seus objetivos com muita energia positiva! 💚",
      happy: "Que alegria ver você cuidando da sua saúde hoje! Parabéns pela sua dedicação! 💚",
      focada: "Foco total na sua meta! Cada refeição equilibrada e cada treino contam para sua melhor performance! 🔥",
      motivating: "Vamos lá com força total! Cada refeição e treino te aproxima da sua melhor versão! 🔥",
      calma: "Respire fundo e mantenha a consistência. O equilíbrio e o autocuidado diário trazem os resultados mais sólidos. 🌿",
      pensativa: "Analisando seus dados nutricionais e gasto energético... O equilíbrio de macronutrientes é fundamental. 💡",
      thoughtful: "Analisando seus dados nutricionais e gasto energético... O equilíbrio de macronutrientes é essencial. 🤔",
      neutral: "Olá! Sou a Malu, sua nutricionista e treinadora inteligente. Como posso te orientar hoje?"
    };

    speak(phrases[testEmotion] || phrases.alegre, {
      voice: 'Aoede',
      emotion: testEmotion,
      lang: resolveAutoLocale()
    });
  };

  const isCircle = variant === 'circle';
  const stageShapeClasses = isCircle
    ? 'rounded-full bg-gradient-to-br from-emerald-500 to-teal-700 overflow-hidden'
    : 'rounded-3xl overflow-hidden p-1 bg-gradient-to-br from-[#10B981]/20 via-[#151B23]/90 to-[#D4AF37]/15 border border-emerald-500/40 shadow-[0_0_35px_rgba(16,185,129,0.25)]';

  const assistantAltLabel = resolveAutoLocale().startsWith('en') ? 'NutriAI Assistant' : 'Assistente NutriAI';

  return (
    <ErrorBoundary fallback={<div className={`${sizeClasses} rounded-full overflow-hidden bg-gradient-to-br from-emerald-500 to-teal-700 border border-emerald-400/40 flex items-center justify-center`}><img src={DEFAULT_MALU_AVATAR_URL} alt={assistantAltLabel} className="w-full h-full object-cover object-[50%_18%]" /></div>}>
      <div className={`flex flex-col items-center justify-center relative ${className}`}>
        {/* Clean Malu Visual Avatar Container */}
        <div className={`relative ${sizeClasses} ${stageShapeClasses} group flex items-center justify-center`}>
          {!imageLoadError ? (
            <img
              src={resolvedAvatarUrl || DEFAULT_MALU_AVATAR_URL}
              alt={assistantAltLabel}
              onError={() => setImageLoadError(true)}
              className={`w-full h-full object-cover object-[50%_18%] transition-transform duration-500 group-hover:scale-105 ${
                maluLipSync.isSpeaking ? 'scale-[1.03]' : ''
              }`}
            />
          ) : (
            <div
              aria-label={assistantAltLabel}
              className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-500 to-teal-700 text-white font-serif font-bold text-xl"
            >
              NA
            </div>
          )}

          {/* Real-time Speaking Pulsing Indicator */}
          {maluLipSync.isSpeaking && (
            <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/25 border border-emerald-400/50 backdrop-blur-md text-[10px] font-bold text-emerald-300 uppercase tracking-wider animate-pulse">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>Falando...</span>
            </div>
          )}

          {/* Quick Talk Button Overlay */}
          {onTalkClick && !isCircle && (
            <button
              type="button"
              data-malu-voice-id="Aoede"
              onClick={onTalkClick}
              className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-lg transition-transform active:scale-90 cursor-pointer"
              title="Falar com a Malu"
            >
              <Mic className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Emotion State Badge */}
        {showControls && (
          <div className="mt-3 flex flex-col items-center gap-2">
            <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold backdrop-blur-md shadow-sm transition-all ${emotionBadgeMeta.color}`}>
              {emotionBadgeMeta.icon}
              <span>{emotionBadgeMeta.label}</span>
            </div>

            {/* Quick Emotion & Lip-Sync Preview Pills */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
              <button
                type="button"
                data-malu-voice-id="Aoede"
                onClick={() => handleTestVoice('alegre')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition active:scale-95 cursor-pointer ${
                  maluEmotion === 'alegre' || maluEmotion === 'happy'
                    ? 'bg-emerald-500/30 text-emerald-300 border-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.3)]'
                    : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                }`}
                title="Testar tom Alegre"
              >
                😊 Alegre
              </button>
              <button
                type="button"
                data-malu-voice-id="Aoede"
                onClick={() => handleTestVoice('focada')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition active:scale-95 cursor-pointer ${
                  maluEmotion === 'focada' || maluEmotion === 'motivating'
                    ? 'bg-amber-500/30 text-amber-300 border-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.3)]'
                    : 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
                }`}
                title="Testar tom Focada"
              >
                🎯 Focada
              </button>
              <button
                type="button"
                data-malu-voice-id="Aoede"
                onClick={() => handleTestVoice('calma')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition active:scale-95 cursor-pointer ${
                  maluEmotion === 'calma'
                    ? 'bg-teal-500/30 text-teal-300 border-teal-400 shadow-[0_0_10px_rgba(20,184,166,0.3)]'
                    : 'bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 border-teal-500/30'
                }`}
                title="Testar tom Calma"
              >
                🌿 Calma
              </button>
              <button
                type="button"
                data-malu-voice-id="Aoede"
                onClick={() => handleTestVoice('pensativa')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition active:scale-95 cursor-pointer ${
                  maluEmotion === 'pensativa' || maluEmotion === 'thoughtful'
                    ? 'bg-cyan-500/30 text-cyan-300 border-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.3)]'
                    : 'bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                }`}
                title="Testar tom Pensativa"
              >
                💡 Pensativa
              </button>
            </div>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
export default Malu3DAvatar;
