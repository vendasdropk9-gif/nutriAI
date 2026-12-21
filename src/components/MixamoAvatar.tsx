import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { DetailedExercise } from '../data/exerciseDatabase';
import {
  useAvatarGlobalState,
  type MuscleHighlightMode,
} from '../lib/avatarGlobalState';
import {
  getBodyBuildPreset,
  getHairColorPreset,
  getOutfitColorPreset,
  getSkinTonePreset,
  type AvatarCustomizationConfig,
} from '../lib/avatarCustomization';
import {
  createProceduralHairController,
  type ProceduralHairController,
} from '../lib/proceduralHair';

export type MixamoCharacter = 'david' | 'jody';

export const MIXAMO_MODEL_PATHS: Record<MixamoCharacter, string> = {
  david: '/assets/david.glb',
  jody: '/assets/jody.glb',
};

export interface MixamoAvatarProps {
  character: MixamoCharacter;
  exercise: DetailedExercise;
  isPlaying: boolean;
  playbackSpeed?: number;
  highlightMode?: MuscleHighlightMode;
  highlightColorPrimary?: string;
  customization?: AvatarCustomizationConfig;
  onProgress?: (percent: number) => void;
  onLoaded?: (character: MixamoCharacter) => void;
  onError?: (character: MixamoCharacter, err: unknown) => void;
  onCycleUpdate?: (cycle: number, phase: 'concentric' | 'eccentric', breath: 'inhale' | 'exhale') => void;
}

interface RigData {
  bones: Record<string, THREE.Bone>;
  restLocalQ: Record<string, THREE.Quaternion>;
  restLocalP: Record<string, THREE.Vector3>;
  restWorldQ: Record<string, THREE.Quaternion>;
  restFootY: number;
  isLeftHandReady: boolean;
  isRightHandReady: boolean;
  leftGripPos: THREE.Vector3;
  leftGripQuat: THREE.Quaternion;
  rightGripPos: THREE.Vector3;
  rightGripQuat: THREE.Quaternion;
  leftDeltoidPos: THREE.Vector3;
  leftDeltoidQuat: THREE.Quaternion;
  rightDeltoidPos: THREE.Vector3;
  rightDeltoidQuat: THREE.Quaternion;
}

// Module-scope scratch math objects to keep useFrame allocation-free
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _qC = new THREE.Quaternion();
const _qParent = new THREE.Quaternion();
const _qDesired = new THREE.Quaternion();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();

function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Computes lateral raise progress [0..1] from cycle phase [0..1]:
 * bottom pause -> concentric raise -> top pause -> eccentric lower
 */
function lateralRaiseEnvelope(u: number): { lift: number; phase: 'concentric' | 'eccentric'; breath: 'inhale' | 'exhale' } {
  if (u < 0.12) {
    return { lift: 0, phase: 'eccentric', breath: 'inhale' };
  }
  if (u < 0.46) {
    const t = (u - 0.12) / 0.34;
    return { lift: smoothstep01(t), phase: 'concentric', breath: 'exhale' };
  }
  if (u < 0.60) {
    return { lift: 1, phase: 'concentric', breath: 'exhale' };
  }
  const t = (u - 0.60) / 0.40;
  return { lift: 1 - smoothstep01(t), phase: 'eccentric', breath: 'inhale' };
}

/**
 * Applies a world-space delta quaternion on top of a bone's T-pose world rest orientation,
 * converting into the parent's current world frame. Avoids Mixamo non-identity local axis quirks.
 */
function applyWorldDelta(rig: RigData, boneName: string, deltaWorld: THREE.Quaternion) {
  const bone = rig.bones[boneName];
  const restWorld = rig.restWorldQ[boneName];
  if (!bone || !bone.parent || !restWorld) return;

  bone.parent.updateWorldMatrix(true, false);
  bone.parent.getWorldQuaternion(_qParent);
  _qDesired.multiplyQuaternions(deltaWorld, restWorld);
  bone.quaternion.copy(_qParent.invert().multiply(_qDesired)).normalize();
  bone.updateMatrixWorld(false);
}

/**
 * Applies a T-pose world-space delta RELATIVE to the bone's current parent transform
 * (`bone.q = restLocalQ * restWorldQ^-1 * deltaWorld * restWorldQ`).
 * Ideal for fingers so curls always follow the animated wrist orientation cleanly.
 */
function applyRelativeDelta(rig: RigData, boneName: string, deltaWorld: THREE.Quaternion) {
  const bone = rig.bones[boneName];
  const restWorld = rig.restWorldQ[boneName];
  const restLocal = rig.restLocalQ[boneName];
  if (!bone || !restWorld || !restLocal) return;

  _qParent.copy(restWorld).invert();
  _qDesired.multiplyQuaternions(_qParent, deltaWorld).multiply(restWorld);
  bone.quaternion.multiplyQuaternions(restLocal, _qDesired).normalize();
  bone.updateMatrixWorld(false);
}

function setDeltaXYZ(out: THREE.Quaternion, rx: number, ry: number, rz: number, order: 'YZX' | 'YXZ' | 'ZXY' = 'YXZ'): THREE.Quaternion {
  _qB.setFromAxisAngle(_axisY, ry);
  _qC.setFromAxisAngle(_axisZ, rz);
  out.setFromAxisAngle(_axisX, rx);
  if (order === 'YZX') {
    _qB.multiply(_qC).multiply(out);
    return out.copy(_qB);
  }
  if (order === 'ZXY') {
    _qC.multiply(out).multiply(_qB);
    return out.copy(_qC);
  }
  _qB.multiply(out).multiply(_qC);
  return out.copy(_qB);
}

function disposeObject3D(root: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) {
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of list) {
        materials.add(mat);
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map) textures.add(std.map);
        if (std.normalMap) textures.add(std.normalMap);
        if (std.roughnessMap) textures.add(std.roughnessMap);
        if (std.metalnessMap) textures.add(std.metalnessMap);
        if (std.emissiveMap) textures.add(std.emissiveMap);
        if (std.aoMap) textures.add(std.aoMap);
      }
    }
  });

  geometries.forEach((g) => g.dispose());
  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
}

/**
 * Normalizes Mixamo bone names robustly.
 * Note: Three.js GLTFLoader calls `PropertyBinding.sanitizeNodeName()`, which strips `:`
 * (turning `mixamorig10:Hips` into `mixamorig10Hips` and `mixamorig6:LeftUpLeg` into `mixamorig6LeftUpLeg`).
 */
export function normalizeMixamoBoneName(raw: string): string {
  return raw.replace(/^mixamorig\d*[:_-]?/i, '').trim();
}

function buildRigData(sceneRoot: THREE.Object3D): RigData {
  sceneRoot.updateMatrixWorld(true);

  const bones: Record<string, THREE.Bone> = {};
  const restLocalQ: Record<string, THREE.Quaternion> = {};
  const restLocalP: Record<string, THREE.Vector3> = {};
  const restWorldQ: Record<string, THREE.Quaternion> = {};

  sceneRoot.traverse((obj) => {
    if ((obj as THREE.Bone).isBone || /mixamorig/i.test(obj.name)) {
      const key = normalizeMixamoBoneName(obj.name);
      if (key && !bones[key]) {
        bones[key] = obj as THREE.Bone;
        restLocalQ[key] = obj.quaternion.clone();
        restLocalP[key] = obj.position.clone();
        restWorldQ[key] = obj.getWorldQuaternion(new THREE.Quaternion());
      }
    }
  });

  const requiredBones = ['Hips', 'Spine', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftArm', 'RightArm', 'LeftHand', 'RightHand'];
  const missing = requiredBones.filter((k) => !bones[k]);
  if (missing.length > 0) {
    console.warn('[MixamoAvatar] Missing expected Mixamo bones:', missing);
  }

  const leftFootPos = bones.LeftFoot ? bones.LeftFoot.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 0.12, 0);
  const rightFootPos = bones.RightFoot ? bones.RightFoot.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 0.12, 0);
  const restFootY = (leftFootPos.y + rightFootPos.y) * 0.5;

  // Compute exact dumbbell grip position & orientation inside each hand bone's local frame.
  // In Mixamo T-pose, palms face DOWN (-Y) and index-to-pinky runs along world +Z.
  const computeGrip = (side: 'Left' | 'Right') => {
    const hand = bones[`${side}Hand`];
    const mid1 = bones[`${side}HandMiddle1`];
    const handWorldQ = restWorldQ[`${side}Hand`];
    if (!hand || !mid1 || !handWorldQ) {
      return { ready: false, pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
    }
    const handW = hand.getWorldPosition(new THREE.Vector3());
    const midW = mid1.getWorldPosition(new THREE.Vector3());
    // Palm crease sits ~78% toward Middle1 and ~2.4cm toward palm normal (-Y in T-pose)
    const palmWorld = handW.clone().lerp(midW, 0.78);
    palmWorld.y -= 0.024;
    const localPos = hand.worldToLocal(palmWorld);

    // Align dumbbell X-axis (handle length) with world +Z (thumb/index-to-pinky axis)
    const barWorldDir = new THREE.Vector3(0, 0, 1);
    const barLocalDir = barWorldDir.applyQuaternion(handWorldQ.clone().invert()).normalize();
    const localQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), barLocalDir);

    return { ready: true, pos: localPos, quat: localQuat };
  };

  const computeDeltoidAnchor = (side: 'Left' | 'Right') => {
    const arm = bones[`${side}Arm`];
    const armWorldQ = restWorldQ[`${side}Arm`];
    if (!arm || !armWorldQ) {
      return { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
    }
    const sign = side === 'Left' ? 1 : -1;
    // Lateral deltoid cap sits just outboard/above shoulder joint along upper arm
    const worldCenter = arm.getWorldPosition(new THREE.Vector3());
    worldCenter.x += sign * 0.055;
    worldCenter.y += 0.012;
    const localPos = arm.worldToLocal(worldCenter);
    const localQuat = armWorldQ.clone().invert();
    return { pos: localPos, quat: localQuat };
  };

  const leftGrip = computeGrip('Left');
  const rightGrip = computeGrip('Right');
  const leftDeltoid = computeDeltoidAnchor('Left');
  const rightDeltoid = computeDeltoidAnchor('Right');

  return {
    bones,
    restLocalQ,
    restLocalP,
    restWorldQ,
    restFootY,
    isLeftHandReady: leftGrip.ready,
    isRightHandReady: rightGrip.ready,
    leftGripPos: leftGrip.pos,
    leftGripQuat: leftGrip.quat,
    rightGripPos: rightGrip.pos,
    rightGripQuat: rightGrip.quat,
    leftDeltoidPos: leftDeltoid.pos,
    leftDeltoidQuat: leftDeltoid.quat,
    rightDeltoidPos: rightDeltoid.pos,
    rightDeltoidQuat: rightDeltoid.quat,
  };
}

function createMixamoDumbbell(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'MixamoDumbbell';

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.22,
    metalness: 0.88,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.45,
    metalness: 0.55,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    roughness: 0.30,
    metalness: 0.72,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: '#10b981',
    emissive: '#059669',
    emissiveIntensity: 0.22,
    roughness: 0.4,
    metalness: 0.2,
  });

  // Handle runs along local X-axis
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.25, 16), chromeMat);
  bar.rotation.z = Math.PI / 2;
  bar.castShadow = true;
  group.add(bar);

  for (const s of [-1, 1]) {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.014, 14), chromeMat);
    collar.rotation.z = Math.PI / 2;
    collar.position.x = s * 0.068;
    group.add(collar);

    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.028, 8), plateMat);
    plate.rotation.z = Math.PI / 2;
    plate.position.x = s * 0.092;
    plate.castShadow = true;
    plate.receiveShadow = true;
    group.add(plate);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.041, 0.006, 8), rimMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.x = s * 0.107;
    group.add(rim);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.040, 0.003, 6, 8), accentMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = s * 0.092;
    group.add(ring);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.014, 12), chromeMat);
    cap.rotation.z = Math.PI / 2;
    cap.position.x = s * 0.118;
    group.add(cap);
  }

  return group;
}

/**
 * Soft radial/Fresnel deltoid activation halo — subtle glowing cap over the lateral deltoid,
 * synced with concentric lift intensity (never a flat orange/pink skin blotch).
 */
function createDeltoidGlowMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uIntensity: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec3 n = normalize(vNormal);
        vec3 v = normalize(vViewPos);
        float ndv = max(dot(n, v), 0.0);
        float core = pow(ndv, 1.9);
        float rim = pow(1.0 - ndv, 2.2) * 0.65;
        float alpha = (core * 0.34 + rim * 0.30) * uIntensity;
        gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.62));
      }
    `,
  });
}

function createDeltoidGlowMesh(colorHex: string): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const geo = new THREE.SphereGeometry(0.068, 24, 18);
  geo.scale(0.85, 1.15, 0.96);
  const mat = createDeltoidGlowMaterial(colorHex);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4;
  mesh.name = 'DeltoidActivationGlow';
  return { mesh, mat };
}

interface MixamoAppearanceTargets {
  skinMats: Array<{
    mat: THREE.MeshStandardMaterial;
    uniforms: {
      uSkinColor: { value: THREE.Color };
      uSkinContrast: { value: number };
    };
  }>;
  outfitTopMats: Array<{
    mat: THREE.MeshStandardMaterial;
    uniforms: {
      uOutfitColor: { value: THREE.Color };
      uOutfitMode: { value: number };
      uOutfitKind: { value: number };
    };
  }>;
  outfitBottomMats: Array<{
    mat: THREE.MeshStandardMaterial;
    uniforms: {
      uOutfitColor: { value: THREE.Color };
      uOutfitMode: { value: number };
      uOutfitKind: { value: number };
    };
  }>;
  nativeHairMeshes: THREE.Mesh[];
  nativeHairMats: Array<{
    mat: THREE.MeshStandardMaterial;
    uniforms: { uHairColor: { value: THREE.Color } };
  }>;
}

function attachSkinRecolorShader(mat: THREE.MeshStandardMaterial) {
  const uniforms = {
    uSkinColor: { value: new THREE.Color('#D8A276') },
    uSkinContrast: { value: 0.96 },
  };
  mat.customProgramCacheKey = () => 'nutriai-mixamo-skin-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSkinColor = uniforms.uSkinColor;
    shader.uniforms.uSkinContrast = uniforms.uSkinContrast;
    shader.fragmentShader =
      `uniform vec3 uSkinColor;\nuniform float uSkinContrast;\n` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 baseRgb = diffuseColor.rgb;
          float luma = dot(baseRgb, vec3(0.299, 0.587, 0.114));
          float maxC = max(baseRgb.r, max(baseRgb.g, baseRgb.b));
          float minC = min(baseRgb.r, min(baseRgb.g, baseRgb.b));
          float sat = maxC - minC;
          // Preserve eye sclera (bright + neutral chroma), blue/green irises, and dark pupils/eyelashes
          float isSclera = smoothstep(0.42, 0.60, luma) * (1.0 - smoothstep(0.025, 0.095, sat));
          float isWarmTone = smoothstep(-0.015, 0.035, baseRgb.r - max(baseRgb.g, baseRgb.b) * 0.94);
          float isNotDeepPupil = smoothstep(0.012, 0.045, luma);
          float skinMask = clamp((1.0 - isSclera) * isWarmTone * isNotDeepPupil, 0.0, 1.0);
          float relLuma = clamp(luma / 0.44, 0.30, 1.42);
          vec3 recolored = uSkinColor * pow(relLuma, uSkinContrast);
          diffuseColor.rgb = mix(baseRgb, recolored, skinMask);
        }`
      );
  };
  return uniforms;
}

function attachFabricTintShader(mat: THREE.MeshStandardMaterial, cacheKey: string) {
  const uniforms = {
    uOutfitColor: { value: new THREE.Color('#10B981') }, uOutfitMode: { value: 0 }, uOutfitKind: { value: cacheKey.includes('bottom') ? 1 : 0 },
  };
  mat.onBeforeCompile = () => {}; mat.customProgramCacheKey = () => cacheKey + '-v4';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutfitColor = uniforms.uOutfitColor; shader.uniforms.uOutfitMode = uniforms.uOutfitMode; shader.uniforms.uOutfitKind = uniforms.uOutfitKind; shader.vertexShader = '  ' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex> vBindPos = position;');
    shader.fragmentShader =
      `uniform vec3 uOutfitColor; uniform float uOutfitMode; uniform float uOutfitKind;  \n` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float fabricLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          float shaded = clamp(0.32 + fabricLuma * 1.15, 0.22, 1.25);
          float unit = 0.0 > 10.0 ? 100.0 : 1.0; vec3 bp = vec3(0.0); float outfitFactor = 1.0; if (uOutfitKind < 0.5) { if (uOutfitMode < 1.5 && abs(bp.x) > 0.42) outfitFactor = outfitFactor; if (uOutfitMode > 1.5 && uOutfitMode < 2.5 && abs(bp.x) > 0.44) outfitFactor = outfitFactor; if (uOutfitMode > 2.5) outfitFactor = 0.85; } else { if (uOutfitMode > 0.5 && uOutfitMode < 1.5 && bp.y < 0.52) outfitFactor = outfitFactor; outfitFactor = uOutfitMode < 0.5 ? 0.62 : (uOutfitMode < 1.5 ? 1.0 : (uOutfitMode < 2.5 ? 0.38 : 0.55)); } diffuseColor.rgb = uOutfitColor * shaded * outfitFactor;
        }`
      );
  };
  mat.onBeforeCompile = () => {}; uniforms.uOutfitColor.value = mat.color; return uniforms;
}

function attachNativeHairTintShader(mat: THREE.MeshStandardMaterial) {
  const uniforms = {
    uHairColor: { value: new THREE.Color('#593622') },
  };
  mat.customProgramCacheKey = () => 'nutriai-mixamo-hair-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHairColor = uniforms.uHairColor;
    shader.fragmentShader =
      `uniform vec3 uHairColor;\n` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float hairLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          float strandShade = clamp(0.42 + smoothstep(0.02, 0.55, hairLuma) * 0.85, 0.35, 1.30);
          diffuseColor.rgb = uHairColor * strandShade;
        }`
      );
  };
  return uniforms;
}

function tuneMixamoMaterials(root: THREE.Object3D): MixamoAppearanceTargets {
  const targets: MixamoAppearanceTargets = {
    skinMats: [],
    outfitTopMats: [],
    outfitBottomMats: [],
    nativeHairMeshes: [],
    nativeHairMats: [],
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    const lowerName = (mesh.name || '').toLowerCase();
    const isHair = lowerName.includes('hair');
    const isLashes = lowerName.includes('eyelash') || lowerName.includes('eyeleash');
    const isBodySkin = lowerName.includes('body');
    const isTopOutfit = lowerName.includes('shirt') || lowerName.includes('hoody') || lowerName.includes('hoodie');
    const isBottomOutfit = lowerName.includes('pants') || lowerName.includes('shorts');

    mesh.castShadow = !isLashes;
    mesh.receiveShadow = !isHair && !isLashes;
    mesh.frustumCulled = false;

    if (isHair) {
      targets.nativeHairMeshes.push(mesh);
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const clonedMats = mats.map((rawMat) => {
      // Clone per mesh so tuning hair/skin/clothes independently never collides when sharing a material
      const mat = rawMat.clone() as THREE.MeshStandardMaterial;
      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.anisotropy = 4;
        mat.map.needsUpdate = true;
      }

      if (isHair) {
        mat.transparent = true;
        mat.alphaTest = 0.35;
        mat.depthWrite = true;
        mat.side = THREE.DoubleSide;
        mat.metalness = Math.min(mat.metalness ?? 0.1, 0.08);
        mat.roughness = Math.max(mat.roughness ?? 0.65, 0.58);
        const uniforms = attachNativeHairTintShader(mat);
        targets.nativeHairMats.push({ mat, uniforms });
      } else if (isLashes) {
        mat.transparent = true;
        mat.alphaTest = 0.25;
        mat.depthWrite = false;
        mat.side = THREE.DoubleSide;
      } else {
        // Fix Mixamo glTF `alphaMode: BLEND` on David's body/hoodie/pants/sneakers so there is zero ghosting
        mat.transparent = false;
        mat.alphaTest = 0;
        mat.depthWrite = true;
        mat.side = THREE.FrontSide;
        mat.roughness = Math.max(mat.roughness ?? 0.72, 0.52);
        mat.metalness = Math.min(mat.metalness ?? 0.05, 0.10);

        if (isBodySkin) {
          const uniforms = attachSkinRecolorShader(mat);
          targets.skinMats.push({ mat, uniforms });
        } else if (isTopOutfit) {
          const uniforms = attachFabricTintShader(mat, 'nutriai-mixamo-top-v1');
          targets.outfitTopMats.push({ mat, uniforms });
        } else if (isBottomOutfit) {
          const uniforms = attachFabricTintShader(mat, 'nutriai-mixamo-bottom-v1');
          targets.outfitBottomMats.push({ mat, uniforms });
        }
      }
      mat.needsUpdate = true;
      return mat;
    });

    mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
  });

  return targets;
}

function curlHandFingers(rig: RigData, side: 'Left' | 'Right', curlAmount: number) {
  // Verified mathematically on both david.glb and jody.glb:
  // In T-pose, Left fingers curl toward palm (-Y) with negative world Z rotation; Right with positive Z.
  // Using applyRelativeDelta ensures curls ALWAYS follow the animated wrist orientation cleanly.
  const sign = side === 'Left' ? -1 : 1;
  const fingerDefs: Array<{ name: string; weights: [number, number, number] }> = [
    { name: 'Index', weights: [0.95, 1.05, 0.75] },
    { name: 'Middle', weights: [1.0, 1.1, 0.8] },
    { name: 'Ring', weights: [1.02, 1.08, 0.78] },
    { name: 'Pinky', weights: [1.05, 1.05, 0.75] },
  ];

  for (const f of fingerDefs) {
    for (let i = 1; i <= 3; i++) {
      const boneName = `${side}Hand${f.name}${i}`;
      if (!rig.bones[boneName]) continue;
      _qA.setFromAxisAngle(_axisZ, sign * curlAmount * f.weights[i - 1]);
      applyRelativeDelta(rig, boneName, _qA);
    }
  }

  // Thumb wraps across the front of the handle
  const thumb1 = `${side}HandThumb1`;
  const thumb2 = `${side}HandThumb2`;
  const thumb3 = `${side}HandThumb3`;
  if (rig.bones[thumb1]) {
    setDeltaXYZ(_qA, 0.42 * curlAmount, sign * 0.25 * curlAmount, sign * 0.35 * curlAmount);
    applyRelativeDelta(rig, thumb1, _qA);
  }
  if (rig.bones[thumb2]) {
    _qA.setFromAxisAngle(_axisY, -sign * 0.55 * curlAmount);
    applyRelativeDelta(rig, thumb2, _qA);
  }
  if (rig.bones[thumb3]) {
    _qA.setFromAxisAngle(_axisY, -sign * 0.45 * curlAmount);
    applyRelativeDelta(rig, thumb3, _qA);
  }
}

export function MixamoAvatar({
  character,
  exercise,
  isPlaying,
  playbackSpeed = 1,
  highlightMode = 'all',
  highlightColorPrimary = '#ff3b30',
  customization: customizationProp,
  onProgress,
  onLoaded,
  onError,
  onCycleUpdate,
}: MixamoAvatarProps) {
  const containerRef = useRef<THREE.Group>(null);
  const rigRef = useRef<RigData | null>(null);
  const modelRootRef = useRef<THREE.Object3D | null>(null);
  const appearanceRef = useRef<MixamoAppearanceTargets | null>(null);
  const hairControllerRef = useRef<ProceduralHairController | null>(null);
  const glowMatsRef = useRef<THREE.ShaderMaterial[]>([]);
  const dumbbellsRef = useRef<THREE.Group[]>([]);
  const phaseTimeRef = useRef(0.32); // Start mid-raise so initial frame looks dynamic and clear
  const cycleCountRef = useRef(0);
  const lastPhaseRef = useRef<'concentric' | 'eccentric'>('concentric');
  const lastLiftRef = useRef(0.5);

  const [loadedRoot, setLoadedRoot] = useState<THREE.Object3D | null>(null);

  const globalAvatarState = useAvatarGlobalState();
  const activeCustomization = customizationProp || globalAvatarState.customization;

  const callbacksRef = useRef({ onProgress, onLoaded, onError, onCycleUpdate });
  callbacksRef.current = { onProgress, onLoaded, onError, onCycleUpdate };

  const activeCustomizationRef = useRef(activeCustomization);
  activeCustomizationRef.current = activeCustomization;

  const applyAppearanceToRig = (
    root: THREE.Object3D,
    appearance: MixamoAppearanceTargets | null,
    hairCtrl: ProceduralHairController | null,
    cfg: AvatarCustomizationConfig
  ) => {
    const skinPreset = getSkinTonePreset(cfg.skinToneId);
    const hairPreset = getHairColorPreset(cfg.hairColor);
    const outfitPreset = getOutfitColorPreset(cfg.outfitColorId);
    const buildPreset = getBodyBuildPreset(cfg.bodyBuild);

    if (appearance) {
      for (const s of appearance.skinMats) {
        s.uniforms.uSkinColor.value.set(skinPreset.shaderHex);
        s.uniforms.uSkinContrast.value = skinPreset.contrast;
        s.mat.roughness = skinPreset.roughness;
      }
      for (const top of appearance.outfitTopMats) {
        top.uniforms.uOutfitColor.value.set(outfitPreset.topHex); top.uniforms.uOutfitMode.value = cfg.outfit === 'regata_bermuda' ? 1 : cfg.outfit === 'camiseta_legging' ? 2 : cfg.outfit === 'moletom' ? 3 : 0;
      }
      for (const bottom of appearance.outfitBottomMats) {
        bottom.uniforms.uOutfitColor.value.set(outfitPreset.bottomHex); bottom.uniforms.uOutfitMode.value = cfg.outfit === 'regata_bermuda' ? 1 : cfg.outfit === 'camiseta_legging' ? 2 : cfg.outfit === 'moletom' ? 3 : 0;
      }
      for (const h of appearance.nativeHairMats) {
        h.uniforms.uHairColor.value.set(hairPreset.albedoHex);
      }
      if (hairCtrl) {
        hairCtrl.updateStyle(cfg.hairStyle, appearance.nativeHairMeshes);
        hairCtrl.updateColor(cfg.hairColor);
      }
    }

    // Gentle proportional X/Z build scaling (Y remains 1.0 so feet stay flush on the studio floor and dumbbell pose stays intact)
    root.scale.set(buildPreset.scaleXZ[0], 1.0, buildPreset.scaleXZ[1]);
  };

  const isSeated = useMemo(() => {
    const pos = (exercise?.position || '').toLowerCase();
    const id = (exercise?.id || '').toLowerCase();
    const name = (exercise?.name || '').toLowerCase();
    return (
      pos === 'seated' ||
      id.includes('seated') ||
      name.includes('sentad') ||
      id.includes('lateral-raise')
    );
  }, [exercise]);

  const showPrimaryGlow = highlightMode !== 'none' && highlightMode !== 'secondary-only';

  // Sync glow color dynamically when preset changes
  useEffect(() => {
    const col = new THREE.Color(highlightColorPrimary || '#ff3b30');
    for (const mat of glowMatsRef.current) {
      mat.uniforms.uColor.value.copy(col);
    }
  }, [highlightColorPrimary]);

  // Apply skin tone, hairstyle, hair color, outfit color, and body build live without reloading GLB
  useEffect(() => {
    if (!loadedRoot || !appearanceRef.current) return;
    applyAppearanceToRig(
      loadedRoot,
      appearanceRef.current,
      hairControllerRef.current,
      activeCustomization
    );
  }, [
    loadedRoot,
    activeCustomization.skinToneId,
    activeCustomization.hairStyle,
    activeCustomization.hairColor,
    activeCustomization.outfitColorId,
    activeCustomization.bodyBuild,
    activeCustomization.gender,
  ]);

  // Toggle dumbbells cleanly for seated/lateral-raise exercises vs non-dumbbell poses
  const showDumbbells = useMemo(() => {
    const id = (exercise?.id || '').toLowerCase();
    if (id.startsWith('pose-')) return false;
    return true;
  }, [exercise]);

  useEffect(() => {
    for (const db of dumbbellsRef.current) {
      db.visible = showDumbbells;
    }
  }, [showDumbbells, loadedRoot]);

  // Load local GLB asset cleanly and dispose previous model on switch/unmount
  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();
    const url = MIXAMO_MODEL_PATHS[character];

    callbacksRef.current.onProgress?.(5);

    loader.load(
      url,
      (gltf) => {
        if (cancelled) {
          disposeObject3D(gltf.scene);
          return;
        }

        // Cleanup previous loaded model & procedural hair
        if (hairControllerRef.current) {
          hairControllerRef.current.dispose();
          hairControllerRef.current = null;
        }
        if (modelRootRef.current) {
          disposeObject3D(modelRootRef.current);
          modelRootRef.current = null;
        }
        rigRef.current = null;
        appearanceRef.current = null;
        glowMatsRef.current = [];
        dumbbellsRef.current = [];

        const root = gltf.scene;
        root.name = `Mixamo_${character}`;
        const appearanceTargets = tuneMixamoMaterials(root);

        const rig = buildRigData(root);

        // Attach procedural hair system to Head bone so hair tracks head motion seamlessly
        const initialCfg = activeCustomizationRef.current;
        const hairCtrl = rig.bones.Head
          ? createProceduralHairController(rig.bones.Head, {
              character,
              style: initialCfg.hairStyle,
              colorId: initialCfg.hairColor,
            })
          : null;

        // Attach dumbbells directly to hand bones
        const leftDb = createMixamoDumbbell();
        const rightDb = createMixamoDumbbell();
        leftDb.visible = showDumbbells;
        rightDb.visible = showDumbbells;

        if (rig.isLeftHandReady && rig.bones.LeftHand) {
          leftDb.position.copy(rig.leftGripPos);
          leftDb.quaternion.copy(rig.leftGripQuat);
          rig.bones.LeftHand.add(leftDb);
          dumbbellsRef.current.push(leftDb);
        }
        if (rig.isRightHandReady && rig.bones.RightHand) {
          rightDb.position.copy(rig.rightGripPos);
          rightDb.quaternion.copy(rig.rightGripQuat);
          rig.bones.RightHand.add(rightDb);
          dumbbellsRef.current.push(rightDb);
        }

        // Attach subtle lateral deltoid glow caps directly to upper arm bones
        const leftGlow = createDeltoidGlowMesh(highlightColorPrimary || '#ff3b30');
        const rightGlow = createDeltoidGlowMesh(highlightColorPrimary || '#ff3b30');
        if (rig.bones.LeftArm) {
          leftGlow.mesh.position.copy(rig.leftDeltoidPos);
          leftGlow.mesh.quaternion.copy(rig.leftDeltoidQuat);
          rig.bones.LeftArm.add(leftGlow.mesh);
          glowMatsRef.current.push(leftGlow.mat);
        }
        if (rig.bones.RightArm) {
          rightGlow.mesh.position.copy(rig.rightDeltoidPos);
          rightGlow.mesh.quaternion.copy(rig.rightDeltoidQuat);
          rig.bones.RightArm.add(rightGlow.mesh);
          glowMatsRef.current.push(rightGlow.mat);
        }

        modelRootRef.current = root;
        rigRef.current = rig;
        appearanceRef.current = appearanceTargets;
        hairControllerRef.current = hairCtrl;

        applyAppearanceToRig(root, appearanceTargets, hairCtrl, initialCfg);

        // Immediately apply the initial pose before the first rendered frame so there is no standing T-pose flash
        applyMixamoPose({
          rig,
          root,
          phaseTime: phaseTimeRef.current,
          isSeated,
          exerciseId: (exercise?.id || '').toLowerCase(),
          showDumbbells,
          showPrimaryGlow,
          glowMats: glowMatsRef.current,
        });

        setLoadedRoot(root);
        callbacksRef.current.onProgress?.(100);
        callbacksRef.current.onLoaded?.(character);
      },
      (event) => {
        if (cancelled) return;
        if (event.lengthComputable && event.total > 0) {
          const pct = Math.min(99, Math.max(8, Math.round((event.loaded / event.total) * 100)));
          callbacksRef.current.onProgress?.(pct);
        }
      },
      (err) => {
        if (cancelled) return;
        console.warn(`[MixamoAvatar] Failed to load ${url}:`, err);
        callbacksRef.current.onError?.(character, err);
      }
    );

    return () => {
      cancelled = true;
    };
    // Intentionally re-run only when `character` changes; color/visibility sync via dedicated effects
  }, [character]);

  // Final disposal when component unmounts
  useEffect(() => {
    return () => {
      if (hairControllerRef.current) {
        hairControllerRef.current.dispose();
        hairControllerRef.current = null;
      }
      if (modelRootRef.current) {
        disposeObject3D(modelRootRef.current);
        modelRootRef.current = null;
      }
      rigRef.current = null;
      appearanceRef.current = null;
      glowMatsRef.current = [];
      dumbbellsRef.current = [];
    };
  }, []);

  // Real-time skeletal animation loop
  useFrame((_, delta) => {
    const rig = rigRef.current;
    const root = modelRootRef.current;
    if (!rig || !root) return;

    const dt = Math.min(delta, 0.05);
    const cycleDuration = 3.2; // seconds per full lateral raise rep at 1x speed
    if (isPlaying) {
      const next = phaseTimeRef.current + (dt * playbackSpeed) / cycleDuration;
      if (next >= 1) {
        cycleCountRef.current += Math.floor(next);
      }
      phaseTimeRef.current = next % 1;
    }

    const env = applyMixamoPose({
      rig,
      root,
      phaseTime: phaseTimeRef.current,
      isSeated,
      exerciseId: (exercise?.id || '').toLowerCase(),
      showDumbbells,
      showPrimaryGlow,
      glowMats: glowMatsRef.current,
    });
    lastLiftRef.current = env.lift;

    if (env.phase !== lastPhaseRef.current) {
      lastPhaseRef.current = env.phase;
      callbacksRef.current.onCycleUpdate?.(cycleCountRef.current, env.phase, env.breath);
    }
  });

  if (!loadedRoot) return null;

  // Feet rest at local y = 0 -> placed at world y = -0.32 (flush on StudioGymPlatform top surface)
  // Seated z = -0.055 places the glutes/back squarely against the GymBench backrest and knees past the front pad edge
  return (
    <group
      ref={containerRef}
      position={[0, -0.32, isSeated ? -0.055 : 0]}
      name={`MixamoAvatarContainer_${character}`}
    >
      <primitive object={loadedRoot} />
    </group>
  );
}

interface ApplyPoseParams {
  rig: RigData;
  root: THREE.Object3D;
  phaseTime: number;
  isSeated: boolean;
  exerciseId: string;
  showDumbbells: boolean;
  showPrimaryGlow: boolean;
  glowMats: THREE.ShaderMaterial[];
}

function applyMixamoPose({
  rig,
  root,
  phaseTime,
  isSeated,
  exerciseId,
  showDumbbells,
  showPrimaryGlow,
  glowMats,
}: ApplyPoseParams) {
  const env = lateralRaiseEnvelope(phaseTime);
  const lift = env.lift;

  // 1. Reset pose baseline to T-pose rest before applying world-space deltas
  const bones = rig.bones;
  for (const k of Object.keys(bones)) {
    bones[k].quaternion.copy(rig.restLocalQ[k]);
    bones[k].position.copy(rig.restLocalP[k]);
  }
  root.updateMatrixWorld(true);

  const breathe = Math.sin(phaseTime * Math.PI * 2) * 0.014;

  if (isSeated) {
    // 2. Seated lower body: thighs horizontal forward (~90 deg hip flexion), shins vertical (~90 deg knee flexion), feet flat
    applyWorldDelta(rig, 'LeftUpLeg', setDeltaXYZ(_qA, -Math.PI / 2, 0.11, 0, 'YXZ'));
    applyWorldDelta(rig, 'RightUpLeg', setDeltaXYZ(_qA, -Math.PI / 2, -0.11, 0, 'YXZ'));

    // Slight forward shin tilt (-0.04 rad X) keeps ankles squarely beneath knees with toes pointing cleanly forward
    applyWorldDelta(rig, 'LeftLeg', setDeltaXYZ(_qA, -0.04, 0.07, 0, 'YXZ'));
    applyWorldDelta(rig, 'RightLeg', setDeltaXYZ(_qA, -0.04, -0.07, 0, 'YXZ'));

    // Feet parallel & planted flat on mat
    applyWorldDelta(rig, 'LeftFoot', _qA.setFromAxisAngle(_axisY, 0.07));
    applyWorldDelta(rig, 'RightFoot', _qA.setFromAxisAngle(_axisY, -0.07));

    // Drop Hips so feet stay flush on the mat (model local y = 0 -> world y = -0.32) and thighs rest on the bench seat pad.
    // Subtract root's world Y because rig.restFootY was captured in root-local space before mounting inside the container group.
    root.updateMatrixWorld(true);
    const rootWorldY = root.matrixWorld.elements[13];
    const lfY = bones.LeftFoot ? bones.LeftFoot.getWorldPosition(_vA).y - rootWorldY : rig.restFootY;
    const rfY = bones.RightFoot ? bones.RightFoot.getWorldPosition(_vB).y - rootWorldY : rig.restFootY;
    if (bones.Hips) {
      bones.Hips.position.y += rig.restFootY - (lfY + rfY) * 0.5;
      bones.Hips.updateMatrixWorld(true);
    }

    // 3. Athletic upright spine seated against backrest + subtle breathing
    applyWorldDelta(rig, 'Spine', _qA.setFromAxisAngle(_axisX, 0.02 + breathe * 0.5));
    applyWorldDelta(rig, 'Spine1', _qA.setFromAxisAngle(_axisX, 0.015 + breathe * 0.4));
    applyWorldDelta(rig, 'Spine2', _qA.setFromAxisAngle(_axisX, 0.01 - lift * 0.018));
    applyWorldDelta(rig, 'Neck', _qA.setFromAxisAngle(_axisX, -0.01));
    applyWorldDelta(rig, 'Head', _qA.setFromAxisAngle(_axisX, -0.02 + lift * 0.012));

    // Subtle scapular elevation at peak lateral raise
    applyWorldDelta(rig, 'LeftShoulder', _qA.setFromAxisAngle(_axisZ, lift * 0.055));
    applyWorldDelta(rig, 'RightShoulder', _qA.setFromAxisAngle(_axisZ, -lift * 0.055));

    // 4. Lateral raise arm arc in the scapular plane (~14–16 deg forward of coronal plane)
    const armDrop = THREE.MathUtils.lerp(1.41, 0.11, lift);
    const scapForward = THREE.MathUtils.lerp(0.14, 0.25, lift);
    const elbowBend = THREE.MathUtils.lerp(0.24, 0.30, lift);
    const foreDrop = armDrop * 0.86;

    applyWorldDelta(rig, 'LeftArm', setDeltaXYZ(_qA, 0, -scapForward, -armDrop, 'YXZ'));
    applyWorldDelta(rig, 'RightArm', setDeltaXYZ(_qA, 0, scapForward, armDrop, 'YXZ'));

    applyWorldDelta(rig, 'LeftForeArm', setDeltaXYZ(_qA, 0, -(scapForward + elbowBend), -foreDrop, 'YXZ'));
    applyWorldDelta(rig, 'RightForeArm', setDeltaXYZ(_qA, 0, scapForward + elbowBend, foreDrop, 'YXZ'));

    const wristPitch = THREE.MathUtils.lerp(-0.04, 0.08, lift);
    applyWorldDelta(rig, 'LeftHand', setDeltaXYZ(_qA, wristPitch, -(scapForward + elbowBend), -foreDrop, 'YXZ'));
    applyWorldDelta(rig, 'RightHand', setDeltaXYZ(_qA, wristPitch, scapForward + elbowBend, foreDrop, 'YXZ'));

    curlHandFingers(rig, 'Left', 0.96);
    curlHandFingers(rig, 'Right', 0.96);
  } else if (exerciseId === 'pose-flex-biceps') {
    applyWorldDelta(rig, 'Spine1', _qA.setFromAxisAngle(_axisX, -0.04 + breathe));
    applyWorldDelta(rig, 'LeftArm', setDeltaXYZ(_qA, 0, -0.08, 0.18 + lift * 0.06, 'YXZ'));
    applyWorldDelta(rig, 'RightArm', setDeltaXYZ(_qA, 0, 0.08, -0.18 - lift * 0.06, 'YXZ'));
    applyWorldDelta(rig, 'LeftForeArm', setDeltaXYZ(_qA, 0, 0, 1.85 + lift * 0.12, 'YXZ'));
    applyWorldDelta(rig, 'RightForeArm', setDeltaXYZ(_qA, 0, 0, -1.85 - lift * 0.12, 'YXZ'));
    curlHandFingers(rig, 'Left', 0.95);
    curlHandFingers(rig, 'Right', 0.95);
  } else if (exerciseId === 'pose-victory') {
    applyWorldDelta(rig, 'Spine1', _qA.setFromAxisAngle(_axisX, -0.06 + breathe));
    applyWorldDelta(rig, 'LeftArm', setDeltaXYZ(_qA, 0, -0.12, 0.88 + lift * 0.08, 'YXZ'));
    applyWorldDelta(rig, 'RightArm', setDeltaXYZ(_qA, 0, 0.12, -0.88 - lift * 0.08, 'YXZ'));
    applyWorldDelta(rig, 'LeftForeArm', setDeltaXYZ(_qA, 0, -0.12, 1.05, 'YXZ'));
    applyWorldDelta(rig, 'RightForeArm', setDeltaXYZ(_qA, 0, 0.12, -1.05, 'YXZ'));
  } else {
    applyWorldDelta(rig, 'Spine', _qA.setFromAxisAngle(_axisX, 0.02 + breathe));
    applyWorldDelta(rig, 'Spine1', _qA.setFromAxisAngle(_axisX, breathe * 0.6));
    const armDrop = THREE.MathUtils.lerp(1.36, 0.25, showDumbbells ? lift : 0.08 + breathe * 2);
    const scap = showDumbbells ? THREE.MathUtils.lerp(0.10, 0.20, lift) : 0.08;
    applyWorldDelta(rig, 'LeftArm', setDeltaXYZ(_qA, 0, -scap, -armDrop, 'YXZ'));
    applyWorldDelta(rig, 'RightArm', setDeltaXYZ(_qA, 0, scap, armDrop, 'YXZ'));
    applyWorldDelta(rig, 'LeftForeArm', setDeltaXYZ(_qA, 0, -(scap + 0.22), -armDrop * 0.88, 'YXZ'));
    applyWorldDelta(rig, 'RightForeArm', setDeltaXYZ(_qA, 0, scap + 0.22, armDrop * 0.88, 'YXZ'));
    if (showDumbbells) {
      curlHandFingers(rig, 'Left', 0.94);
      curlHandFingers(rig, 'Right', 0.94);
    }
  }

  // 5. Update subtle lateral deltoid activation glow synced with concentric lift phase
  const glowIntensity = showPrimaryGlow
    ? (isSeated ? 0.20 + lift * 0.80 : 0.22 + lift * 0.45)
    : 0;
  for (const mat of glowMats) {
    mat.uniforms.uIntensity.value = glowIntensity;
  }

  return env;
}

export default MixamoAvatar;
