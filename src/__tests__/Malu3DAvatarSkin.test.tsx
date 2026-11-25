import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import * as THREE from 'three';
import {
  Malu3DAvatar,
  MALU_SKIN_SSS_SHADER_SNIPPET,
  createMaluLivingSkinMaterial,
  resolveMaluSkinTonePalette,
} from '../components/Malu3DAvatar';

describe('Malu3DAvatar Living Skin Shader & Aesthetics', () => {
  it('resolveMaluSkinTonePalette retorna paletas coerentes para claro, pardo, escuro, hex e padrão', () => {
    expect(resolveMaluSkinTonePalette('clara')).toEqual({
      base: '#f4d3be',
      subsurface: '#ee7b68',
    });
    expect(resolveMaluSkinTonePalette('parda')).toEqual({
      base: '#d99e76',
      subsurface: '#c44b31',
    });
    expect(resolveMaluSkinTonePalette('escura')).toEqual({
      base: '#6e3f2b',
      subsurface: '#8d2f1e',
    });
    const hexPalette = resolveMaluSkinTonePalette('#c88a65');
    expect(hexPalette.base).toBe('#c88a65');
    expect(hexPalette.subsurface).toMatch(/^#[0-9a-f]{6}$/i);
    expect(resolveMaluSkinTonePalette()).toEqual({
      base: '#ecc1a1',
      subsurface: '#e06c53',
    });
  });

  it('createMaluLivingSkinMaterial cria MeshPhysicalMaterial com clearcoat, sheen e uniforms dinâmicos de SSS', () => {
    const mat = createMaluLivingSkinMaterial(null, 'parda');

    expect(mat).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    expect(mat.clearcoat).toBeGreaterThan(0.15);
    expect(mat.sheen).toBeGreaterThan(0.6);
    expect(mat.normalScale.x).toBeGreaterThan(0);
    expect(mat.normalScale.y).toBeGreaterThan(0);
    expect(mat.customProgramCacheKey()).toBe('malu-living-skin-sss-v1');

    const uniforms = mat.userData.skinUniforms;
    expect(uniforms).toBeDefined();
    expect(uniforms.uTime.value).toBe(0);
    expect(uniforms.uSpeakingGlow.value).toBe(0);
    expect(uniforms.uEmotionWarmth.value).toBeCloseTo(0.65);
    expect(uniforms.uSubsurfaceColor.value).toBeInstanceOf(THREE.Color);
    expect(uniforms.uPointerTilt.value).toBeInstanceOf(THREE.Vector2);

    mat.dispose();
  });

  it('injeta snippet de Subsurface Scattering dinâmico e uniforms no fragmentShader via onBeforeCompile', () => {
    expect(MALU_SKIN_SSS_SHADER_SNIPPET).toContain('sssWrap');
    expect(MALU_SKIN_SSS_SHADER_SNIPPET).toContain('uTime');
    expect(MALU_SKIN_SSS_SHADER_SNIPPET).toContain('uSpeakingGlow');
    expect(MALU_SKIN_SSS_SHADER_SNIPPET).toContain('uEmotionWarmth');
    expect(MALU_SKIN_SSS_SHADER_SNIPPET).toContain('uSubsurfaceColor');
    expect(MALU_SKIN_SSS_SHADER_SNIPPET).toContain('uPointerTilt');

    const mat = createMaluLivingSkinMaterial(null);
    const mockShader: any = {
      uniforms: {},
      fragmentShader: '#include <common>\nvoid main() {\n#include <dithering_fragment>\n}',
      vertexShader: '',
    };

    mat.onBeforeCompile(mockShader, {} as THREE.WebGLRenderer);

    expect(mockShader.uniforms.uTime).toBe(mat.userData.skinUniforms.uTime);
    expect(mockShader.uniforms.uSpeakingGlow).toBe(mat.userData.skinUniforms.uSpeakingGlow);
    expect(mockShader.uniforms.uEmotionWarmth).toBe(mat.userData.skinUniforms.uEmotionWarmth);
    expect(mockShader.uniforms.uSubsurfaceColor).toBe(mat.userData.skinUniforms.uSubsurfaceColor);
    expect(mockShader.uniforms.uPointerTilt).toBe(mat.userData.skinUniforms.uPointerTilt);
    expect(mockShader.fragmentShader).toContain('uniform vec3 uSubsurfaceColor;');
    expect(mockShader.fragmentShader).toContain('sssWrap');

    mat.dispose();
  });

  it('renderiza Malu3DAvatar no modo circular sem erros quando WebGL está indisponível (fallback gracioso)', () => {
    render(
      <Malu3DAvatar
        variant="circle"
        size="fill"
        skinTone="parda"
        showControls={false}
        interactiveGaze={true}
      />
    );

    expect(screen.getByAltText('NutriAI Assistant')).toBeTruthy();
  });
});
