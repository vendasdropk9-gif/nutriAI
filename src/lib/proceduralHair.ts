import * as THREE from 'three';
import type { AvatarHairColorId, AvatarHairStyleId } from './avatarCustomization';
import { getHairColorPreset } from './avatarCustomization';

export interface ProceduralHairOptions {
  character: 'jody' | 'david';
  style: AvatarHairStyleId;
  colorId: AvatarHairColorId;
}

export interface ProceduralHairController {
  group: THREE.Group;
  updateStyle: (style: AvatarHairStyleId, nativeHairMeshes: THREE.Mesh[]) => void;
  updateColor: (colorId: AvatarHairColorId) => void;
  dispose: () => void;
}

/**
 * Generates an anisotropic vertical hair-strand diffuse + bump texture pair on offscreen canvas.
 * Ensures strands catch studio highlights naturally instead of looking like flat plastic.
 */
function createHairStrandTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 256;
  const h = 256;
  const diffuseCanvas = document.createElement('canvas');
  diffuseCanvas.width = w;
  diffuseCanvas.height = h;
  const dCtx = diffuseCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d');

  if (dCtx && bCtx) {
    // Subtle root-to-tip sheen gradient so crown & tips read with depth
    const grad = dCtx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#c8c8c8');
    grad.addColorStop(0.28, '#efefef');
    grad.addColorStop(0.65, '#ffffff');
    grad.addColorStop(1, '#dedede');
    dCtx.fillStyle = grad;
    dCtx.fillRect(0, 0, w, h);

    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, w, h);

    // Deterministic fine hair fiber striations
    for (let i = 0; i < 420; i++) {
      const x = ((i * 73) % w) + ((i % 3) * 0.35);
      const bright = i % 5 === 0 ? 252 : i % 2 === 0 ? 225 : 185;
      const lineW = i % 4 === 0 ? 1.5 : 1.0;

      dCtx.strokeStyle = `rgba(${bright}, ${bright}, ${bright}, 0.36)`;
      dCtx.lineWidth = lineW;
      dCtx.beginPath();
      dCtx.moveTo(x, 0);
      dCtx.bezierCurveTo(x + Math.sin(i) * 2.5, h * 0.33, x - Math.cos(i) * 2.5, h * 0.66, x, h);
      dCtx.stroke();

      const bVal = i % 2 === 0 ? 210 : 58;
      bCtx.strokeStyle = `rgba(${bVal}, ${bVal}, ${bVal}, 0.42)`;
      bCtx.lineWidth = lineW;
      bCtx.beginPath();
      bCtx.moveTo(x, 0);
      bCtx.lineTo(x, h);
      bCtx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(diffuseCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(3, 1);
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.repeat.set(3, 1);
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

interface CranialCalibration {
  centerY: number;
  centerZ: number;
  skullWidth: number;
  skullHeight: number;
  skullDepth: number;
  backClearZ: number;
  shoulderEndY: number;
  sideOutX: number;
}

/**
 * Exact Head-local cranial calibration verified directly from jody.glb & david.glb skinned vertices:
 * - Jody skull: X [-0.088, 0.088], Y [-0.020, 0.199], Z [-0.052, 0.161]; Neck Z=-0.011; Shirt back Z=-0.084; Arm X=±0.169
 * - David skull: X [-0.088, 0.088], Y [-0.020, 0.217], Z [-0.070, 0.152]; Hoody back Z=-0.138; Arm X=±0.214
 */
const CALIBRATION: Record<'jody' | 'david', CranialCalibration> = {
  jody: {
    centerY: 0.108,
    centerZ: 0.032,
    skullWidth: 0.092,
    skullHeight: 0.102,
    skullDepth: 0.095,
    backClearZ: -0.092,
    shoulderEndY: -0.225,
    sideOutX: 0.096,
  },
  david: {
    centerY: 0.118,
    centerZ: 0.028,
    skullWidth: 0.094,
    skullHeight: 0.106,
    skullDepth: 0.098,
    backClearZ: -0.105,
    shoulderEndY: -0.215,
    sideOutX: 0.102,
  },
};

/**
 * Builds an anatomical cranial cap that covers crown, temples, and nape cleanly while leaving
 * the face, eyebrows, and eyes completely open.
 */
function createCrownCapGeometry(cal: CranialCalibration, isShortCrop: boolean): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 36, 28, 0, Math.PI * 2, 0, Math.PI * 0.72);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Ellipsoid base around skull
    let x = v.x * cal.skullWidth * (isShortCrop ? 0.99 : 1.03);
    let y = v.y * cal.skullHeight * (isShortCrop ? 0.99 : 1.03);
    let z = v.z * cal.skullDepth * (isShortCrop ? 1.02 : 1.05);

    // Front face cutout: push hairline up & slightly back above forehead/brows so eyes/face are never blocked
    const frontFactor = THREE.MathUtils.smoothstep(z, 0.01, cal.skullDepth);
    if (frontFactor > 0) {
      const sideArch = 1.0 - Math.min(1, Math.abs(x) / (cal.skullWidth * 0.95));
      // Keep forehead center high (+0.036 lift), curving gently down around temples
      const liftY = frontFactor * (0.034 + 0.024 * sideArch);
      y += liftY;
      // Pull forward rim slightly inward above brows so it hugs the hairline instead of floating
      z -= frontFactor * (isShortCrop ? 0.008 : 0.005);
    }

    // Back nape taper: bring lower back gently down toward occipital ridge
    const backFactor = THREE.MathUtils.smoothstep(-z, 0.015, cal.skullDepth);
    if (backFactor > 0 && v.y < 0.15) {
      y -= backFactor * (isShortCrop ? 0.018 : 0.032);
      z -= backFactor * 0.008;
    }

    // Subtle soft middle hair part indentation on crown
    if (v.y > 0.65 && Math.abs(x) < 0.022 && z > -0.02) {
      const partDepth = (1 - Math.abs(x) / 0.022) * 0.006 * THREE.MathUtils.smoothstep(v.y, 0.65, 1.0);
      y -= partDepth;
    }

    pos.setXYZ(i, x, y + cal.centerY, z + cal.centerZ);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single tapered, anatomically contoured lock/strand around a 3D CatmullRom path.
 * Uses variable elliptical cross-section (wider ribbon laterally, thin depth) and smooth tip taper.
 */
function createContouredStrandGeometry(
  curvePoints: THREE.Vector3[],
  widthProfile: (t: number) => number,
  thicknessProfile: (t: number) => number,
  tubularSegments = 22,
  radialSegments = 10
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(curvePoints);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const vertexCount = (tubularSegments + 1) * (radialSegments + 1);
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const worldSide = new THREE.Vector3(1, 0, 0);
  const rightVec = new THREE.Vector3();
  const outVec = new THREE.Vector3();
  const tangent = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, pt);
    tangent.copy(frames.tangents[i]).normalize();

    // Stabilize ribbon orientation relative to world horizontal plane so strands drape flat along skull/back
    rightVec.crossVectors(tangent, new THREE.Vector3(0, 0, 1));
    if (rightVec.lengthSq() < 0.04) {
      rightVec.copy(worldSide);
    }
    rightVec.normalize();
    outVec.crossVectors(rightVec, tangent).normalize();

    const w = widthProfile(t);
    const th = thicknessProfile(t);

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const vx = pt.x + rightVec.x * cosT * w + outVec.x * sinT * th;
      const vy = pt.y + rightVec.y * cosT * w + outVec.y * sinT * th;
      const vz = pt.z + rightVec.z * cosT * w + outVec.z * sinT * th;

      const idx = i * (radialSegments + 1) + j;
      positions[idx * 3] = vx;
      positions[idx * 3 + 1] = vy;
      positions[idx * 3 + 2] = vz;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = 1 - t;
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = (i + 1) * (radialSegments + 1) + j;
      const c = (i + 1) * (radialSegments + 1) + (j + 1);
      const d = i * (radialSegments + 1) + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds shoulder-length loose hair (mulher padrão "Solto até o ombro"):
 * - Crown cap hugging forehead/temples/nape
 * - Soft left/right crown volume ridges framing the center part
 * - 7 layered sculpted back strands draping smoothly past nape/collar to upper shoulders without touching torso
 * - Left & right temple/cheek side locks resting gently in front of trapezius/clavicle, strictly inboard of shoulder joints
 */
function buildShoulderLengthGroup(
  cal: CranialCalibration,
  mat: THREE.MeshStandardMaterial
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ProceduralShoulderHair';

  // 1. Fitted crown cap
  const crownMesh = new THREE.Mesh(createCrownCapGeometry(cal, false), mat);
  crownMesh.castShadow = true;
  crownMesh.receiveShadow = true;
  group.add(crownMesh);

  // 2. Top-of-head left & right parting sweep locks (eliminates "helmet look", creates soft hairline framing)
  for (const side of [-1, 1] as const) {
    const sweepGeo = createContouredStrandGeometry(
      [
        new THREE.Vector3(side * 0.008, cal.centerY + cal.skullHeight * 0.94, cal.centerZ + 0.048),
        new THREE.Vector3(side * 0.056, cal.centerY + cal.skullHeight * 0.68, cal.centerZ + 0.055),
        new THREE.Vector3(side * 0.088, cal.centerY + 0.015, cal.centerZ + 0.022),
        new THREE.Vector3(side * 0.095, -0.045, -0.025),
      ],
      (t) => THREE.MathUtils.lerp(0.024, 0.015, t),
      (t) => THREE.MathUtils.lerp(0.014, 0.010, t),
      18,
      10
    );
    const sweepMesh = new THREE.Mesh(sweepGeo, mat);
    sweepMesh.castShadow = true;
    group.add(sweepMesh);
  }

  // 3. Layered back cascade (9 overlapping tapered strands forming a natural curved curtain behind neck & upper back)
  const backAngles = [-0.88, -0.66, -0.44, -0.22, 0, 0.22, 0.44, 0.66, 0.88];
  for (const a of backAngles) {
    const absA = Math.abs(a);
    const sinA = Math.sin(a);
    const cosA = Math.cos(a);

    // Outer strands sit further forward/wider near ears and slightly shorter to create a natural U-layer cut
    const crownX = sinA * 0.044;
    const midX = sinA * (cal.sideOutX * 0.95);
    const lowX = sinA * (cal.sideOutX * 1.12); // Max ~±0.108, safely inside arm joint |X|=0.169

    const crownZ = cal.centerZ - cosA * 0.036;
    const midZ = cal.backClearZ * (0.86 + 0.14 * cosA) - (1 - absA) * 0.018;
    const shoulderZ = cal.backClearZ * (0.72 + 0.28 * cosA) - 0.012;
    const tipZ = shoulderZ + 0.016 * (1 - absA * 0.5); // Gentle natural inward curl at the tips

    const endY = cal.shoulderEndY + absA * 0.052; // U-shaped salon layers: center longest (-0.225), sides -0.179

    const strandGeo = createContouredStrandGeometry(
      [
        new THREE.Vector3(crownX, cal.centerY + 0.068, crownZ),
        new THREE.Vector3(midX * 0.92, cal.centerY - 0.025, midZ + 0.008),
        new THREE.Vector3(midX, -0.02, midZ),
        new THREE.Vector3(lowX * 0.98, endY * 0.58, shoulderZ),
        new THREE.Vector3(lowX, endY, tipZ),
      ],
      (t) => {
        const bell = Math.sin(t * Math.PI) * 0.006;
        const taper = 1 - Math.pow(Math.max(0, t - 0.55) / 0.45, 1.5) * 0.58;
        return (0.026 + bell) * taper;
      },
      (t) => {
        const taper = 1 - Math.pow(Math.max(0, t - 0.55) / 0.45, 1.4) * 0.68;
        return 0.015 * taper;
      },
      22,
      10
    );
    const strandMesh = new THREE.Mesh(strandGeo, mat);
    strandMesh.castShadow = true;
    strandMesh.receiveShadow = true;
    group.add(strandMesh);
  }

  // 4. Soft front-shoulder framing locks (2 pairs per side draping over trapezius/front clavicle edge, clear of face & arms)
  for (const side of [-1, 1] as const) {
    const outerLock = createContouredStrandGeometry(
      [
        new THREE.Vector3(side * 0.078, cal.centerY + 0.036, cal.centerZ + 0.024),
        new THREE.Vector3(side * 0.095, cal.centerY - 0.048, cal.centerZ - 0.016),
        new THREE.Vector3(side * 0.104, -0.055, -0.015),
        new THREE.Vector3(side * 0.110, -0.140, 0.016),
        new THREE.Vector3(side * 0.106, -0.188, 0.026),
      ],
      (t) => THREE.MathUtils.lerp(0.021, 0.010, t * t),
      (t) => THREE.MathUtils.lerp(0.013, 0.006, t * t),
      20,
      10
    );
    const innerTendril = createContouredStrandGeometry(
      [
        new THREE.Vector3(side * 0.068, cal.centerY + 0.052, cal.centerZ + 0.038),
        new THREE.Vector3(side * 0.088, cal.centerY - 0.035, cal.centerZ + 0.004),
        new THREE.Vector3(side * 0.095, -0.042, 0.012),
        new THREE.Vector3(side * 0.098, -0.125, 0.036),
        new THREE.Vector3(side * 0.092, -0.165, 0.042),
      ],
      (t) => THREE.MathUtils.lerp(0.016, 0.007, t * t),
      (t) => THREE.MathUtils.lerp(0.010, 0.004, t * t),
      18,
      8
    );

    const m1 = new THREE.Mesh(outerLock, mat);
    const m2 = new THREE.Mesh(innerTendril, mat);
    m1.castShadow = true;
    m2.castShadow = true;
    group.add(m1, m2);
  }

  return group;
}

/**
 * Builds an athletic tied bun (used if native Ch37_Hair isn't active — e.g. male "Preso / Coque" or layered crown tie).
 */
function buildTiedBunGroup(cal: CranialCalibration, mat: THREE.MeshStandardMaterial): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ProceduralBunHair';

  const cap = new THREE.Mesh(createCrownCapGeometry(cal, true), mat);
  cap.castShadow = true;
  group.add(cap);

  // High back bun positioned cleanly on occipital crown
  const bunGeo = new THREE.SphereGeometry(0.048, 22, 18);
  bunGeo.scale(1.0, 0.92, 0.88);
  const bunMesh = new THREE.Mesh(bunGeo, mat);
  bunMesh.position.set(0, cal.centerY + 0.042, cal.centerZ - cal.skullDepth * 1.12);
  bunMesh.castShadow = true;
  group.add(bunMesh);

  // Elastic hair tie torus
  const bandMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.7,
    metalness: 0.1,
  });
  const bandGeo = new THREE.TorusGeometry(0.036, 0.007, 10, 20);
  const bandMesh = new THREE.Mesh(bandGeo, bandMat);
  bandMesh.position.set(0, cal.centerY + 0.042, cal.centerZ - cal.skullDepth * 0.98);
  group.add(bandMesh);

  return group;
}

/**
 * Builds a sleek cropped athletic cut for "Curto" on female (hugging crown and nape neatly).
 */
function buildShortCropGroup(cal: CranialCalibration, mat: THREE.MeshStandardMaterial): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ProceduralShortHair';

  const cap = new THREE.Mesh(createCrownCapGeometry(cal, true), mat);
  cap.castShadow = true;
  group.add(cap);

  // Subtle textured side-swept top volume + neat nape taper
  for (const side of [-1, 1] as const) {
    const tuftGeo = createContouredStrandGeometry(
      [
        new THREE.Vector3(side * 0.014, cal.centerY + cal.skullHeight * 0.92, cal.centerZ + 0.042),
        new THREE.Vector3(side * 0.056, cal.centerY + cal.skullHeight * 0.65, cal.centerZ + 0.046),
        new THREE.Vector3(side * 0.084, cal.centerY + 0.012, cal.centerZ + 0.005),
        new THREE.Vector3(side * 0.072, cal.centerY - 0.058, cal.centerZ - 0.052),
      ],
      (t) => THREE.MathUtils.lerp(0.024, 0.013, t),
      (t) => THREE.MathUtils.lerp(0.013, 0.008, t),
      14,
      8
    );
    const tuft = new THREE.Mesh(tuftGeo, mat);
    tuft.castShadow = true;
    group.add(tuft);
  }

  return group;
}

export function createProceduralHairController(
  headBone: THREE.Bone,
  initial: ProceduralHairOptions
): ProceduralHairController {
  const cal = CALIBRATION[initial.character];
  const { map, bumpMap } = createHairStrandTextures();
  const preset = getHairColorPreset(initial.colorId);

  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.albedoHex),
    map,
    bumpMap,
    bumpScale: 0.0035,
    roughness: 0.56,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const rootGroup = new THREE.Group();
  rootGroup.name = `AvatarProceduralHairRoot_${initial.character}`;

  const shoulderGroup = buildShoulderLengthGroup(cal, hairMat);
  const bunGroup = buildTiedBunGroup(cal, hairMat);
  const shortGroup = buildShortCropGroup(cal, hairMat);

  rootGroup.add(shoulderGroup, bunGroup, shortGroup);
  headBone.add(rootGroup);

  const updateStyle = (style: AvatarHairStyleId, nativeHairMeshes: THREE.Mesh[]) => {
    const isFemale = initial.character === 'jody';

    if (style === 'shoulder') {
      // Both genders get sculpted shoulder-length loose hair attached to Head
      nativeHairMeshes.forEach((m) => {
        m.visible = false;
      });
      shoulderGroup.visible = true;
      bunGroup.visible = false;
      shortGroup.visible = false;
    } else if (style === 'bun') {
      if (isFemale && nativeHairMeshes.length > 0) {
        // Jody's native Ch37_Hair IS a neat tied bun — show & recolor it cleanly
        nativeHairMeshes.forEach((m) => {
          m.visible = true;
        });
        shoulderGroup.visible = false;
        bunGroup.visible = false;
        shortGroup.visible = false;
      } else {
        nativeHairMeshes.forEach((m) => {
          m.visible = false;
        });
        shoulderGroup.visible = false;
        bunGroup.visible = true;
        shortGroup.visible = false;
      }
    } else {
      // 'short'
      if (false) { // Ch28_Hair nativo do David nao renderiza (careca): usar sempre o curto procedural, que respeita a cor do painel
        // David's native Ch28_Hair IS a short athletic crop — show & recolor it cleanly
        nativeHairMeshes.forEach((m) => {
          m.visible = true;
        });
        shoulderGroup.visible = false;
        bunGroup.visible = false;
        shortGroup.visible = false;
      } else {
        nativeHairMeshes.forEach((m) => {
          m.visible = false;
        });
        shoulderGroup.visible = false;
        bunGroup.visible = false;
        shortGroup.visible = true;
      }
    }
  };

  const updateColor = (colorId: AvatarHairColorId) => {
    const p = getHairColorPreset(colorId);
    hairMat.color.set(p.albedoHex);
    hairMat.emissive.set(p.highlightHex);
    hairMat.emissiveIntensity = colorId === 'black' ? 0.02 : 0.05;
    hairMat.needsUpdate = true;
  };

  const dispose = () => {
    headBone.remove(rootGroup);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    rootGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) geometries.add(m.geometry);
      if (m.material) {
        const list = Array.isArray(m.material) ? m.material : [m.material];
        list.forEach((mt) => materials.add(mt));
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((mt) => mt.dispose());
    map.dispose();
    bumpMap.dispose();
  };

  return {
    group: rootGroup,
    updateStyle,
    updateColor,
    dispose,
  };
}
