import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import {
  BODY_BUILD_PRESETS,
  DEFAULT_FEMALE_AVATAR_CUSTOMIZATION,
  DEFAULT_MALE_AVATAR_CUSTOMIZATION,
  HAIR_COLOR_PRESETS,
  HAIR_STYLE_PRESETS,
  OUTFIT_COLOR_PRESETS,
  SKIN_TONE_PRESETS,
  buildProfileAvatarPatch,
  extractCustomizationFromProfile,
  getDefaultCustomizationForGender,
  switchAvatarCustomizationGender,
} from '../lib/avatarCustomization';
import { avatarGlobalStore } from '../lib/avatarGlobalState';
import { createProceduralHairController } from '../lib/proceduralHair';

describe('Avatar 3D Customization Presets, Hair Mesh & Profile Persistence', () => {
  beforeEach(() => {
    avatarGlobalStore.clearForLogout();
  });

  it('oferece todas as categorias obrigatórias com padrões coerentes (mulher com cabelo solto até o ombro)', () => {
    expect(SKIN_TONE_PRESETS.length).toBeGreaterThanOrEqual(5);
    expect(SKIN_TONE_PRESETS.map((t) => t.id)).toContain('claro_rosado');
    expect(SKIN_TONE_PRESETS.map((t) => t.id)).toContain('negro_retinto');
    expect(HAIR_STYLE_PRESETS.map((h) => h.id)).toEqual(['shoulder', 'bun', 'short']);
    expect(HAIR_COLOR_PRESETS.map((c) => c.id)).toEqual(['black', 'brown', 'blonde', 'red']);
    expect(OUTFIT_COLOR_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(BODY_BUILD_PRESETS.map((b) => b.id)).toEqual(['lean', 'athletic', 'strong']);

    expect(DEFAULT_FEMALE_AVATAR_CUSTOMIZATION.hairStyle).toBe('shoulder');
    expect(DEFAULT_MALE_AVATAR_CUSTOMIZATION.hairStyle).toBe('short');
  });

  it('preserva tonalidade de pele, cor da roupa e tipo corporal ao alternar Homem <-> Mulher', () => {
    const start = {
      ...getDefaultCustomizationForGender('male'),
      skinToneId: 'negro_retinto' as const,
      outfitColorId: 'cobalt' as const,
      hairColor: 'red' as const,
      bodyBuild: 'strong' as const,
    };

    const switchedFemale = switchAvatarCustomizationGender(start, 'female');
    expect(switchedFemale.gender).toBe('female');
    expect(switchedFemale.hairStyle).toBe('shoulder');
    expect(switchedFemale.skinToneId).toBe('negro_retinto');
    expect(switchedFemale.outfitColorId).toBe('cobalt');
    expect(switchedFemale.hairColor).toBe('red');
    expect(switchedFemale.bodyBuild).toBe('strong');

    const switchedBackMale = switchAvatarCustomizationGender(switchedFemale, 'male');
    expect(switchedBackMale.gender).toBe('male');
    expect(switchedBackMale.hairStyle).toBe('short');
    expect(switchedBackMale.skinToneId).toBe('negro_retinto');
    expect(switchedBackMale.outfitColorId).toBe('cobalt');
  });

  it('gera patch seguro de perfil (sem campos protegidos de plano/assinatura) e restaura após logout/login', () => {
    avatarGlobalStore.setGender('female');
    avatarGlobalStore.setSkinTone('negro_medio');
    avatarGlobalStore.setHairStyle('shoulder');
    avatarGlobalStore.setHairColor('red');
    avatarGlobalStore.setOutfitColorId('ruby');
    const savedConfig = avatarGlobalStore.setBodyBuild('lean');

    const patch = buildProfileAvatarPatch(savedConfig);
    expect(patch.avatarCustomization).toEqual(savedConfig);
    expect((patch as any).plan).toBeUndefined();
    expect((patch as any).isPremium).toBeUndefined();
    expect((patch as any).subscriptionStatus).toBeUndefined();

    avatarGlobalStore.clearForLogout();
    expect(avatarGlobalStore.getSnapshot().customization.gender).toBe('male');

    avatarGlobalStore.syncWithUserProfile({
      id: 'user-test-123',
      name: 'Maria',
      restrictions: [],
      allergies: [],
      goals: 'Hipertrofia',
      equipment: [],
      ...patch,
    });

    const restored = avatarGlobalStore.getSnapshot().customization;
    expect(restored.gender).toBe('female');
    expect(restored.skinToneId).toBe('negro_medio');
    expect(restored.hairStyle).toBe('shoulder');
    expect(restored.hairColor).toBe('red');
    expect(restored.outfitColorId).toBe('ruby');
    expect(restored.bodyBuild).toBe('lean');

    const extractedFemaleNew = extractCustomizationFromProfile({
      id: 'new-user',
      name: 'Ana',
      gender: 'Feminino',
      restrictions: [],
      allergies: [],
      goals: 'Saúde',
      equipment: [],
    });
    expect(extractedFemaleNew?.gender).toBe('female');
    expect(extractedFemaleNew?.hairStyle).toBe('shoulder');
  });

  it('cria e alterna malha procedural de cabelo presa ao bone Head e descarta corretamente', () => {
    const headBone = new THREE.Bone();
    headBone.name = 'Head';
    const nativeHairMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 0.1),
      new THREE.MeshStandardMaterial()
    );
    nativeHairMesh.name = 'Ch37_Hair';

    const ctrl = createProceduralHairController(headBone, {
      character: 'jody',
      style: 'shoulder',
      colorId: 'brown',
    });

    expect(headBone.children).toContain(ctrl.group);
    ctrl.updateStyle('shoulder', [nativeHairMesh]);
    expect(nativeHairMesh.visible).toBe(false);
    expect(ctrl.group.getObjectByName('ProceduralShoulderHair')?.visible).toBe(true);
    expect(ctrl.group.getObjectByName('ProceduralShortHair')?.visible).toBe(false);

    ctrl.updateStyle('bun', [nativeHairMesh]);
    expect(nativeHairMesh.visible).toBe(true);
    expect(ctrl.group.getObjectByName('ProceduralShoulderHair')?.visible).toBe(false);

    ctrl.updateStyle('short', [nativeHairMesh]);
    expect(nativeHairMesh.visible).toBe(false);
    expect(ctrl.group.getObjectByName('ProceduralShortHair')?.visible).toBe(true);

    ctrl.updateColor('blonde');
    const shoulderMesh = ctrl.group.getObjectByName('ProceduralShoulderHair')?.children[0] as THREE.Mesh;
    const mat = shoulderMesh.material as THREE.MeshStandardMaterial;
    expect(mat.color.getHexString().toLowerCase()).toBe('dcb460');

    ctrl.dispose();
    expect(headBone.children).not.toContain(ctrl.group);
  });
});
