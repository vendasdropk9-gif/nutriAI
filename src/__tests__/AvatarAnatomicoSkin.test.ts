import { describe, it, expect } from 'vitest';
import {
  createMuscleHighlightShaderMaterial,
  resolveSkinColor,
  resolveSkinSubsurfaceColor,
} from '../components/AvatarAnatomico';

describe('AvatarAnatomico Skin Shader & Tone Cohesiveness', () => {
  it('elimina deslocamento senoidal serrilhado no vertexShader e limita inchaço apenas aos músculos destacados', () => {
    const mat = createMuscleHighlightShaderMaterial({ isHighlighted: false });
    expect(mat.vertexShader).not.toContain('getDisplacementMap');
    expect(mat.vertexShader).not.toContain('sin(uv.x * 50.0)');
    expect(mat.vertexShader).toContain('float activeMask = step(0.5, uIsHighlighted);');
    mat.dispose();
  });

  it('usa micro-grão dérmico suavizado com fwidth e output tone-mapped sRGB no fragmentShader', () => {
    const mat = createMuscleHighlightShaderMaterial({ isHighlighted: false });
    expect(mat.fragmentShader).toContain('getSmoothDermalGrain');
    expect(mat.fragmentShader).toContain('fwidth(uv)');
    expect(mat.fragmentShader).toContain('#include <tonemapping_fragment>');
    expect(mat.fragmentShader).toContain('#include <colorspace_fragment>');
    expect(mat.fragmentShader).not.toContain('sin(worldPos.y * (140.0');
    mat.dispose();
  });

  it('alinha cor padrão da pele em repouso entre inactiveMat e MuscleHighlightShaderMaterial', () => {
    const defaultSkin = resolveSkinColor();
    const mat = createMuscleHighlightShaderMaterial({ isHighlighted: false });
    const expectedHex = '#' + mat.uniforms.uSkinBaseColor.value.getHexString();
    expect(defaultSkin.toLowerCase()).toBe(expectedHex.toLowerCase());
    const subColor = resolveSkinSubsurfaceColor(defaultSkin);
    expect(subColor.r).toBeGreaterThan(0);
    mat.dispose();
  });
});
