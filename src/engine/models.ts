import * as THREE from 'three';
import { LootItem, MapId, WeaponId } from '../types/game';
import { createSkinSSSMaterial } from './skinShader';

export type CharacterBlendShapeName =
  | 'eyeSquint'
  | 'eyeBlink'
  | 'browFurrow'
  | 'browRaise'
  | 'mouthExertion'
  | 'mouthGrimace'
  | 'mouthSmile'
  | 'cheekTense';

export const CHARACTER_BLEND_SHAPES: readonly CharacterBlendShapeName[] = [
  'eyeSquint',
  'eyeBlink',
  'browFurrow',
  'browRaise',
  'mouthExertion',
  'mouthGrimace',
  'mouthSmile',
  'cheekTense',
] as const;

export type CharacterBlendShapeWeights = Record<CharacterBlendShapeName, number>;

export function createDefaultBlendShapeWeights(): CharacterBlendShapeWeights {
  return {
    eyeSquint: 0,
    eyeBlink: 0,
    browFurrow: 0,
    browRaise: 0,
    mouthExertion: 0,
    mouthGrimace: 0,
    mouthSmile: 0,
    cheekTense: 0,
  };
}

export interface SoldierFaceRig {
  headMesh: THREE.Mesh;
  blendWeights: CharacterBlendShapeWeights;
  leftEyePivot: THREE.Group;
  rightEyePivot: THREE.Group;
  leftUpperLid: THREE.Group;
  rightUpperLid: THREE.Group;
  leftLowerLid: THREE.Group;
  rightLowerLid: THREE.Group;
  leftBrow: THREE.Group;
  rightBrow: THREE.Group;
  upperLip: THREE.Object3D;
  lowerLip: THREE.Object3D;
  mouthCavity: THREE.Object3D;
  jawGroup: THREE.Group;
}

export interface SoldierRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  leftShin: THREE.Group;
  leftFoot: THREE.Group;
  rightLeg: THREE.Group;
  rightShin: THREE.Group;
  rightFoot: THREE.Group;
  weaponMount: THREE.Group;
  parachuteGroup: THREE.Group;
  weaponMesh: THREE.Group | null;
  armorVest: THREE.Group;
  helmetMesh: THREE.Group;
  backpackMesh: THREE.Group;
  slungRifleGroup?: THREE.Group;
  faceRig?: SoldierFaceRig;
  clothSashTails?: THREE.Mesh[];
}

// Cached procedural textures
const _faceTexCache = new Map<string, THREE.CanvasTexture>();
const _bodySkinTexCache = new Map<string, THREE.CanvasTexture>();
const _irisTexCache = new Map<number, THREE.CanvasTexture>();
const _fabricTexCache = new Map<string, THREE.CanvasTexture>();
const _stuccoTexCache = new Map<number, THREE.CanvasTexture>();
const _corrugatedTexCache = new Map<number, THREE.CanvasTexture>();
let _woodCrateTex: THREE.CanvasTexture | null = null;
let _burlapTex: THREE.CanvasTexture | null = null;
let _rockTex: THREE.CanvasTexture | null = null;

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function getBodySkinTexture(skinHex: string): THREE.CanvasTexture {
  const cached = _bodySkinTexCache.get(skinHex);
  if (cached) return cached;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle subsurface dermal mottling, melanin warmth & hemoglobin tone
  for (let i = 0; i < 110; i++) {
    const x = hash2D(i * 1.7, 3.1) * size;
    const y = hash2D(i * 2.3, 7.9) * size;
    const r = 16 + hash2D(i * 4.1, 1.3) * 28;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(195,84,58,0.085)' : 'rgba(255,224,198,0.075)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Organic forearm veins & capillary depth
  ctx.strokeStyle = 'rgba(64, 94, 118, 0.085)';
  ctx.lineWidth = 3.0;
  for (let v = 0; v < 5; v++) {
    const bx = 42 + v * 98;
    ctx.beginPath();
    ctx.moveTo(bx, 16);
    ctx.bezierCurveTo(bx + 28, 165, bx - 22, 330, bx + 16, 496);
    ctx.stroke();
  }
  // Organic scattered dermal pores & micro-freckles (non-grid)
  for (let i = 0; i < 900; i++) {
    const px = hash2D(i * 3.17, 11.4) * size;
    const py = hash2D(i * 5.23, 19.8) * size;
    const rad = 0.7 + hash2D(i * 2.1, 5.7) * 1.1;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(95,52,32,0.075)' : i % 3 === 1 ? 'rgba(255,236,216,0.055)' : 'rgba(140,78,48,0.06)';
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  _bodySkinTexCache.set(skinHex, tex);
  return tex;
}

function getIrisTexture(irisHex: number): THREE.CanvasTexture {
  const cached = _irisTexCache.get(irisHex);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const baseCol = new THREE.Color(irisHex);
  const darkCol = baseCol.clone().multiplyScalar(0.32);
  const brightCol = baseCol.clone().lerp(new THREE.Color(0xdbeafe), 0.38);
  const cx = 64;
  const cy = 64;

  // Dark outer limbal ring -> vibrant radial iris -> warm inner collarette
  const baseGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 62);
  baseGrad.addColorStop(0, '#090b10');
  baseGrad.addColorStop(0.28, `#${brightCol.getHexString()}`);
  baseGrad.addColorStop(0.72, `#${baseCol.getHexString()}`);
  baseGrad.addColorStop(0.92, `#${darkCol.getHexString()}`);
  baseGrad.addColorStop(1, '#080b12');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 128, 128);

  // Radial stromal fibers
  for (let i = 0; i < 72; i++) {
    const ang = (i / 72) * Math.PI * 2;
    const rInner = 18 + (i % 3) * 3;
    const rOuter = 54 - (i % 4) * 3;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(10,18,28,0.28)';
    ctx.lineWidth = i % 3 === 0 ? 1.5 : 0.9;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
    ctx.lineTo(cx + Math.cos(ang + 0.04) * rOuter, cy + Math.sin(ang + 0.04) * rOuter);
    ctx.stroke();
  }

  // Subtle amber/gold peripupillary ring for organic depth
  ctx.strokeStyle = 'rgba(217, 152, 72, 0.34)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _irisTexCache.set(irisHex, tex);
  return tex;
}

function getFaceTexture(skinHex: string, heroLook = false): THREE.CanvasTexture {
  const key = `${skinHex}_${heroLook}`;
  const cached = _faceTexCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 512, 512);

  // Realistic human skin tone gradients (forehead/cheek warmth & jaw contour)
  const grad = ctx.createRadialGradient(256, 232, 36, 256, 260, 242);
  grad.addColorStop(0, 'rgba(255,226,204,0.24)');
  grad.addColorStop(0.58, 'rgba(205,142,108,0.10)');
  grad.addColorStop(1, 'rgba(62,30,18,0.42)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subsurface rosy blood-flow warmth across cheeks, nose bridge & ears
  for (const [bx, by, rx, ry, alpha] of [
    [194, 272, 34, 22, 0.2],
    [318, 272, 34, 22, 0.2],
    [256, 264, 20, 24, 0.18],
    [122, 256, 20, 26, 0.18],
    [390, 256, 20, 26, 0.18],
  ] as const) {
    const rg = ctx.createRadialGradient(bx, by, 3, bx, by, Math.max(rx, ry));
    rg.addColorStop(0, `rgba(218, 88, 72, ${alpha})`);
    rg.addColorStop(1, 'rgba(218, 88, 72, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.ellipse(bx, by, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cool undertones at temples & tear troughs + recessed orbital ambient occlusion
  for (const [tx, ty, rad] of [
    [156, 226, 28],
    [356, 226, 28],
    [214, 248, 24],
    [298, 248, 24],
  ] as const) {
    const cg = ctx.createRadialGradient(tx, ty, 2, tx, ty, rad);
    cg.addColorStop(0, 'rgba(64, 72, 92, 0.14)');
    cg.addColorStop(1, 'rgba(64, 72, 92, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(tx, ty, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(82, 42, 26, 0.26)';
  ctx.beginPath();
  ctx.ellipse(214, 236, 26, 15, 0, 0, Math.PI * 2);
  ctx.ellipse(298, 236, 26, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle forehead creases, glabella furrow & nasolabial laugh/stern lines
  ctx.strokeStyle = 'rgba(92, 48, 30, 0.16)';
  ctx.lineWidth = 1.6;
  for (let fy = 182; fy <= 198; fy += 8) {
    ctx.beginPath();
    ctx.moveTo(210, fy);
    ctx.quadraticCurveTo(256, fy - 4, 302, fy);
    ctx.stroke();
  }
  // Glabella vertical stern crease
  ctx.beginPath();
  ctx.moveTo(252, 214);
  ctx.lineTo(251, 228);
  ctx.moveTo(260, 214);
  ctx.lineTo(261, 228);
  ctx.stroke();
  // Nasolabial folds
  ctx.strokeStyle = 'rgba(86, 44, 28, 0.18)';
  ctx.beginPath();
  ctx.moveTo(234, 276);
  ctx.quadraticCurveTo(218, 294, 216, 314);
  ctx.moveTo(278, 276);
  ctx.quadraticCurveTo(294, 294, 296, 314);
  ctx.stroke();

  // Multi-scale organic dermal pores, melanin mottling & natural freckles (non-grid)
  for (let i = 0; i < 960; i++) {
    const px = 128 + hash2D(i * 2.13, 4.7) * 256;
    const py = 136 + hash2D(i * 3.71, 9.2) * 252;
    const rad = 0.65 + hash2D(i * 1.9, 13.1) * 1.15;
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(105,55,34,0.075)'
        : i % 3 === 1
        ? 'rgba(255,236,216,0.055)'
        : 'rgba(130,72,42,0.065)';
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Short full beard & mustache skin-blended hair texture for rugged survivor / operators
  if (heroLook) {
    ctx.fillStyle = 'rgba(34, 22, 14, 0.86)';
    ctx.beginPath();
    ctx.moveTo(174, 268);
    ctx.quadraticCurveTo(182, 356, 256, 384);
    ctx.quadraticCurveTo(330, 356, 338, 268);
    ctx.lineTo(320, 270);
    ctx.quadraticCurveTo(308, 312, 282, 318);
    ctx.quadraticCurveTo(256, 324, 230, 318);
    ctx.quadraticCurveTo(204, 312, 192, 270);
    ctx.closePath();
    ctx.fill();

    // Mustache
    ctx.beginPath();
    ctx.moveTo(222, 298);
    ctx.quadraticCurveTo(256, 280, 290, 298);
    ctx.quadraticCurveTo(286, 310, 256, 303);
    ctx.quadraticCurveTo(226, 310, 222, 298);
    ctx.fill();

    // Fine layered beard hair grain strokes
    ctx.strokeStyle = 'rgba(78, 52, 36, 0.62)';
    ctx.lineWidth = 1.6;
    for (let bx = 180; bx <= 332; bx += 4) {
      ctx.beginPath();
      ctx.moveTo(bx, 288 + (bx % 11));
      ctx.lineTo(bx + (bx < 256 ? 2 : -2), 348 + (bx % 15));
      ctx.stroke();
    }
  } else {
    // Subtle 5-o'clock stubble & jaw contour for tactical realism
    ctx.fillStyle = 'rgba(55, 38, 28, 0.16)';
    ctx.beginPath();
    ctx.ellipse(256, 338, 64, 36, 0, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = 'rgba(48, 32, 24, 0.22)';
    for (let s = 0; s < 180; s++) {
      const sx = 200 + hash2D(s * 4.3, 21.7) * 112;
      const sy = 310 + hash2D(s * 6.1, 33.9) * 52;
      ctx.fillRect(sx, sy, 1.3, 1.3);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  _faceTexCache.set(key, tex);
  return tex;
}

let _sculptedHeadGeo: THREE.BufferGeometry | null = null;
export function getSculptedHumanHeadGeo(): THREE.BufferGeometry {
  if (_sculptedHeadGeo) return _sculptedHeadGeo;
  // phiStart = -PI/2 aligns u=0.5 directly onto +Z (front of face); 48x36 ensures smooth organic contours
  const geo = new THREE.SphereGeometry(0.128, 48, 36, -Math.PI / 2, Math.PI * 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Narrower human skull width & taller cranium
    x *= 0.82;
    y *= 1.12;

    // Taper lower jaw & sculpt masculine chin
    if (y < -0.018) {
      const jawT = Math.min(1, (-y - 0.018) / 0.11);
      x *= 1 - jawT * 0.34;
      if (z > 0 && Math.abs(x) < 0.044) {
        z += jawT * 0.017 * (1 - Math.abs(x) / 0.044);
      }
    }

    // Flatten sides of head near temples/ears
    if (Math.abs(x) > 0.082) {
      x = Math.sign(x) * (0.082 + (Math.abs(x) - 0.082) * 0.55);
    }

    // Anatomical facial contours on front hemisphere
    if (z > 0.04) {
      // Recessed orbital eye sockets
      if (y > -0.004 && y < 0.044 && Math.abs(x) > 0.015 && Math.abs(x) < 0.058) {
        const ey = 1 - Math.abs(y - 0.02) / 0.024;
        const ex = 1 - Math.abs(Math.abs(x) - 0.036) / 0.022;
        z -= 0.016 * Math.max(0, ey) * Math.max(0, ex);
      }
      // Prominent brow ridge above sockets
      if (y >= 0.04 && y < 0.068 && Math.abs(x) < 0.07) {
        const by = 1 - Math.abs(y - 0.052) / 0.016;
        const bx = 1 - Math.abs(x) / 0.07;
        z += 0.011 * Math.max(0, by) * Math.max(0, bx);
      }
      // Sculpted cheekbones & zygomatic arch
      if (y > -0.028 && y <= 0.004 && Math.abs(x) > 0.028 && Math.abs(x) < 0.076) {
        const cy = 1 - Math.abs(y + 0.011) / 0.017;
        const cx = 1 - Math.abs(Math.abs(x) - 0.052) / 0.024;
        z += 0.01 * Math.max(0, cy) * Math.max(0, cx);
      }
      // Subtle mouth mound (maxilla/orbicularis oris support behind lips)
      if (y > -0.068 && y <= -0.026 && Math.abs(x) < 0.038) {
        const my = 1 - Math.abs(y + 0.046) / 0.021;
        const mx = 1 - Math.abs(x) / 0.038;
        z += 0.0075 * Math.max(0, my) * Math.max(0, mx);
      }
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();

  // Build vertex morph-target blend shapes for dynamic combat facial expressions
  const vCount = pos.count;
  const morphPosAttrs: THREE.Float32BufferAttribute[] = [];

  const falloffBox = (v: number, minV: number, maxV: number): number => {
    if (v <= minV || v >= maxV) return 0;
    const mid = (minV + maxV) * 0.5;
    const half = (maxV - minV) * 0.5;
    const t = 1 - Math.abs(v - mid) / half;
    return t * t * (3 - 2 * t);
  };

  for (const shapeName of CHARACTER_BLEND_SHAPES) {
    const arr = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i++) {
      const bx = pos.getX(i);
      const by = pos.getY(i);
      const bz = pos.getZ(i);
      let dx = 0;
      let dy = 0;
      let dz = 0;

      if (bz > 0.0) {
        const frontW = THREE.MathUtils.clamp((bz - 0.015) / 0.07, 0, 1);
        const ax = Math.abs(bx);
        const sx = bx >= 0 ? 1 : -1;

        if (shapeName === 'eyeSquint') {
          // Lift lower orbital rim / upper cheek & tighten upper socket fold
          const lowerW = falloffBox(by, -0.022, 0.016) * falloffBox(ax, 0.012, 0.068) * frontW;
          const upperW = falloffBox(by, 0.018, 0.046) * falloffBox(ax, 0.012, 0.064) * frontW;
          dy += lowerW * 0.0062 - upperW * 0.0038;
          dz += (lowerW * 0.0024 + upperW * 0.0014);
          dx -= sx * (lowerW + upperW) * 0.0016;
        } else if (shapeName === 'eyeBlink') {
          // Upper eyelid crease drops cleanly across orbital socket
          const upperW = falloffBox(by, 0.014, 0.045) * falloffBox(ax, 0.012, 0.058) * frontW;
          const lowerW = falloffBox(by, -0.01, 0.014) * falloffBox(ax, 0.014, 0.056) * frontW;
          dy += -upperW * 0.0052 + lowerW * 0.0018;
          dz += upperW * 0.0012;
        } else if (shapeName === 'browFurrow') {
          // Inner brow & glabella pull inward and down for stern combat focus
          const browW = falloffBox(by, 0.026, 0.068) * falloffBox(ax, 0.0, 0.052) * frontW;
          dx -= sx * browW * 0.0038;
          dy -= browW * 0.0054;
          dz += browW * 0.0028;
        } else if (shapeName === 'browRaise') {
          // Full brow arch lifts upward for alert / victory
          const browW = falloffBox(by, 0.028, 0.075) * falloffBox(ax, 0.0, 0.072) * frontW;
          dy += browW * 0.0062;
          dz += browW * 0.0014;
        } else if (shapeName === 'mouthExertion') {
          // Jaw drops for heavy sprint breathing / shout, upper lip parts slightly
          if (by < -0.048) {
            const jawDropW = THREE.MathUtils.clamp((-by - 0.048) / 0.055, 0, 1) * falloffBox(ax, 0, 0.078) * frontW;
            dy -= jawDropW * 0.014;
            dz -= jawDropW * 0.004;
          }
          const upperLipW = falloffBox(by, -0.05, -0.026) * falloffBox(ax, 0, 0.038) * frontW;
          dy += upperLipW * 0.0028;
          dz += upperLipW * 0.0018;
        } else if (shapeName === 'mouthGrimace') {
          // Tense snarl / pain wince: corners flare wide & back, upper lip lifts, jaw opens
          const cornerW = falloffBox(by, -0.066, -0.03) * falloffBox(ax, 0.016, 0.058) * frontW;
          const upperW = falloffBox(by, -0.048, -0.024) * falloffBox(ax, 0, 0.038) * frontW;
          const jawW = by < -0.052 ? THREE.MathUtils.clamp((-by - 0.052) / 0.055, 0, 1) * frontW : 0;
          dx += sx * cornerW * 0.0055;
          dz += upperW * 0.0022 - cornerW * 0.0032;
          dy += upperW * 0.0044 - jawW * 0.009;
        } else if (shapeName === 'mouthSmile') {
          // Mouth corners lift & cheeks plump for victory emote
          const cornerW = falloffBox(by, -0.065, -0.03) * falloffBox(ax, 0.016, 0.058) * frontW;
          const cheekW = falloffBox(by, -0.032, 0.004) * falloffBox(ax, 0.024, 0.072) * frontW;
          dx += sx * cornerW * 0.0045;
          dy += cornerW * 0.0062 + cheekW * 0.0035;
          dz += cheekW * 0.0024 - cornerW * 0.0025;
        } else if (shapeName === 'cheekTense') {
          // Masseter jaw & cheek clench tension during ADS / sustained fire
          const clenchW = falloffBox(by, -0.072, -0.012) * falloffBox(ax, 0.032, 0.082) * frontW;
          dx += sx * clenchW * 0.0048;
          dz += clenchW * 0.0022;
        }
      }

      arr[i * 3] = bx + dx;
      arr[i * 3 + 1] = by + dy;
      arr[i * 3 + 2] = bz + dz;
    }
    const attr = new THREE.Float32BufferAttribute(arr, 3);
    attr.name = shapeName;
    morphPosAttrs.push(attr);
  }

  geo.morphAttributes.position = morphPosAttrs;
  _sculptedHeadGeo = geo;
  return geo;
}

function getFabricTexture(baseHex: string, grime = false): THREE.CanvasTexture {
  const key = `${baseHex}_${grime}`;
  const existing = _fabricTexCache.get(key);
  if (existing) return existing;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Fine cloth weave
  ctx.fillStyle = 'rgba(0,0,0,0.035)';
  for (let y = 0; y < 256; y += 3) {
    ctx.fillRect(0, y, 256, 1);
  }
  // Soft cloth folds
  for (let i = 0; i < 24; i++) {
    const x = (i * 29) % 256;
    const y = (i * 43) % 256;
    const g = ctx.createRadialGradient(x, y, 2, x + 12, y + 18, 42);
    g.addColorStop(0, 'rgba(0,0,0,0.09)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 42, y - 42, 84, 84);
  }
  if (grime) {
    for (let i = 0; i < 36; i++) {
      const gx = (i * 59) % 256;
      const gy = (i * 83) % 256;
      const g = ctx.createRadialGradient(gx, gy, 1, gx, gy, 10 + (i % 8));
      g.addColorStop(0, 'rgba(70,48,34,0.14)');
      g.addColorStop(1, 'rgba(70,48,34,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(gx, gy, 18, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _fabricTexCache.set(key, tex);
  return tex;
}

export function getStuccoTexture(colorHex: number): THREE.CanvasTexture {
  const cached = _stuccoTexCache.get(colorHex);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const col = new THREE.Color(colorHex);
  ctx.fillStyle = `#${col.getHexString()}`;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle mineral mottling
  for (let i = 0; i < 180; i++) {
    const x = (i * 67) % 256;
    const y = (i * 113) % 256;
    const r = 6 + (i % 14);
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.07)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Base dirt weathering
  const baseDirt = ctx.createLinearGradient(0, 175, 0, 256);
  baseDirt.addColorStop(0, 'rgba(40,32,24,0)');
  baseDirt.addColorStop(1, 'rgba(40,32,24,0.32)');
  ctx.fillStyle = baseDirt;
  ctx.fillRect(0, 175, 256, 81);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  _stuccoTexCache.set(colorHex, tex);
  return tex;
}

export function getCorrugatedTexture(colorHex: number): THREE.CanvasTexture {
  const cached = _corrugatedTexCache.get(colorHex);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const col = new THREE.Color(colorHex);
  ctx.fillStyle = `#${col.getHexString()}`;
  ctx.fillRect(0, 0, 256, 256);

  // Corrugated steel vertical ribs
  for (let x = 0; x < 256; x += 12) {
    const g = ctx.createLinearGradient(x, 0, x + 12, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.28)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.18)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 12, 256);
  }
  // Subtle horizontal seam & rust wear
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 126, 256, 3);
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = 'rgba(120,53,15,0.12)';
    ctx.beginPath();
    ctx.arc((i * 53) % 256, (i * 89) % 256, 4 + (i % 7), 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  _corrugatedTexCache.set(colorHex, tex);
  return tex;
}

export function getWoodCrateTexture(): THREE.CanvasTexture {
  if (_woodCrateTex) return _woodCrateTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7c5d38';
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal wood planks
  for (let y = 0; y < 256; y += 42) {
    ctx.fillStyle = y % 84 === 0 ? 'rgba(255,220,170,0.08)' : 'rgba(40,25,10,0.1)';
    ctx.fillRect(0, y, 256, 40);
    ctx.fillStyle = 'rgba(25,15,5,0.45)';
    ctx.fillRect(0, y + 40, 256, 2);
  }
  // Wood frame border
  ctx.strokeStyle = '#5c4124';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, 234, 234);
  // Diagonal brace
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(18, 238);
  ctx.lineTo(238, 18);
  ctx.stroke();
  // Military stencil mark
  ctx.fillStyle = 'rgba(235, 220, 180, 0.55)';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('SUP-04', 82, 134);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _woodCrateTex = tex;
  return tex;
}

export function getBurlapTexture(): THREE.CanvasTexture {
  if (_burlapTex) return _burlapTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9c8a6b';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 128; i += 4) {
    ctx.fillStyle = i % 8 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(i, 0, 2, 128);
    ctx.fillRect(0, i, 128, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  _burlapTex = tex;
  return tex;
}

export function getRockTexture(): THREE.CanvasTexture {
  if (_rockTex) return _rockTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#686056';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 240; i++) {
    const x = (i * 73) % 256;
    const y = (i * 107) % 256;
    const r = 4 + (i % 12);
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, i % 3 === 0 ? 'rgba(35,30,26,0.28)' : i % 3 === 1 ? 'rgba(170,158,140,0.18)' : 'rgba(65,75,52,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  _rockTex = tex;
  return tex;
}

export function getWeaponMuzzleOffset(weaponId: WeaponId): THREE.Vector3 {
  switch (weaponId) {
    case 'pistol_p92':
      return new THREE.Vector3(0, 0.056, 0.24);
    case 'smg_ump45':
      return new THREE.Vector3(0, 0.088, 0.64);
    case 'shotgun_s12k':
      return new THREE.Vector3(0, 0.088, 0.86);
    case 'ar_akm':
      return new THREE.Vector3(0, 0.088, 0.94);
    case 'ar_m416':
      return new THREE.Vector3(0, 0.088, 0.91);
    case 'sniper_kar98':
      return new THREE.Vector3(0, 0.084, 1.15);
    case 'musket_1857':
      return new THREE.Vector3(0, 0.084, 1.18);
    default:
      return new THREE.Vector3(0, 0.05, 0.25);
  }
}

function makeRoundedShape(pts: Array<[number, number]>): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    s.lineTo(pts[i][0], pts[i][1]);
  }
  s.closePath();
  return s;
}

export function createWeaponMesh(weaponId: WeaponId, tintHex = 0x334155): THREE.Group {
  const g = new THREE.Group();
  if (weaponId === 'fists') return g;

  const isWoodStock = weaponId === 'ar_akm' || weaponId === 'musket_1857';
  const stockHex =
    weaponId === 'sniper_kar98'
      ? 0x5c4026
      : isWoodStock
      ? 0x6b3a1e
      : weaponId === 'shotgun_s12k'
      ? 0x22262d
      : 0x181e27;

  const metal = new THREE.MeshStandardMaterial({
    color: tintHex,
    roughness: 0.26,
    metalness: 0.88,
  });
  const darkSteel = new THREE.MeshStandardMaterial({
    color: 0x161b22,
    roughness: 0.34,
    metalness: 0.86,
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: stockHex,
    roughness: isWoodStock ? 0.56 : 0.72,
    metalness: isWoodStock ? 0.06 : 0.14,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: isWoodStock ? 0x4b2814 : 0x11151b,
    roughness: 0.82,
    metalness: 0.08,
  });
  const brass = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.22,
    metalness: 0.92,
  });
  const opticGlass = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: new THREE.Color(0x0284c7),
    emissiveIntensity: 0.25,
    roughness: 0.06,
    metalness: 0.88,
    clearcoat: 1.0,
  });
  const sightDotMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });

  // PISTOL P92: sculpted ergonomic frame, serrated slide, trigger guard, barrel crown, 3-dot tritium sights
  if (weaponId === 'pistol_p92') {
    const slideGeo = new THREE.ExtrudeGeometry(
      makeRoundedShape([
        [-0.085, 0.028],
        [0.145, 0.028],
        [0.155, 0.068],
        [0.142, 0.078],
        [-0.08, 0.078],
        [-0.095, 0.064],
      ]),
      { depth: 0.032, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2 },
    );
    slideGeo.translate(0, 0, -0.016);
    const slide = new THREE.Mesh(slideGeo, metal);
    slide.rotation.y = -Math.PI / 2;
    slide.position.set(0, 0.008, 0.05);

    const frameGeo = new THREE.ExtrudeGeometry(
      makeRoundedShape([
        [-0.075, 0.004],
        [0.135, 0.004],
        [0.142, 0.028],
        [-0.068, 0.028],
      ]),
      { depth: 0.028, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 },
    );
    frameGeo.translate(0, 0, -0.014);
    const frame = new THREE.Mesh(frameGeo, darkSteel);
    frame.rotation.y = -Math.PI / 2;
    frame.position.set(0, 0.006, 0.05);

    // Ergonomic angled grip + baseplate
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.115, 10), gripMat);
    grip.scale.set(0.75, 1, 1.35);
    grip.position.set(0, -0.04, -0.008);
    grip.rotation.x = 0.24;

    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.023, 0.016, 10), metal);
    basePlate.scale.set(0.8, 1, 1.4);
    basePlate.position.set(0, -0.096, -0.021);
    basePlate.rotation.x = 0.24;

    // Trigger guard loop + curved trigger
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.004, 6, 14, Math.PI * 1.15), darkSteel);
    guard.rotation.y = Math.PI / 2;
    guard.rotation.z = -Math.PI * 0.55;
    guard.position.set(0, 0.005, 0.062);

    const trigger = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.022, 6), metal);
    trigger.position.set(0, 0.004, 0.058);
    trigger.rotation.x = 0.35;

    // Barrel muzzle + rear/front glowing sights
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.06, 10), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.056, 0.205);

    const frontSight = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.009, 6), sightDotMat);
    frontSight.position.set(0, 0.09, 0.195);
    const rearSight = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 6), darkSteel);
    rearSight.rotation.z = Math.PI / 2;
    rearSight.position.set(0, 0.088, -0.025);

    g.add(slide, frame, grip, basePlate, guard, trigger, barrel, frontSight, rearSight);
    g.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) c.castShadow = true;
    });
    return g;
  }

  // Helper for common rifle/SMG/shotgun ergonomic pistol grip & trigger guard
  const addGripAndTrigger = (gripZ: number, gripY: number, tilt = 0.24) => {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.115, 10), gripMat);
    grip.scale.set(0.76, 1, 1.28);
    grip.position.set(0, gripY - 0.048, gripZ - 0.015);
    grip.rotation.x = tilt;

    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0042, 6, 14, Math.PI * 1.1), darkSteel);
    guard.rotation.y = Math.PI / 2;
    guard.rotation.z = -Math.PI * 0.55;
    guard.position.set(0, gripY - 0.006, gripZ + 0.042);

    const trig = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.022, 6), metal);
    trig.position.set(0, gripY - 0.004, gripZ + 0.038);
    trig.rotation.x = 0.35;
    g.add(grip, guard, trig);
  };

  // Helper for Picatinny top rail segments
  const addTopRail = (zStart: number, zEnd: number, yPos: number) => {
    const len = zEnd - zStart;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.014, len, 6), darkSteel);
    base.rotation.x = Math.PI / 2;
    base.scale.set(1.15, 1, 0.52);
    base.position.set(0, yPos, (zStart + zEnd) * 0.5);
    g.add(base);
  };

  // Helper for holographic / red-dot reflex optic
  const addReflexSight = (zPos: number, yPos: number) => {
    const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.068, 6), darkSteel);
    mount.rotation.x = Math.PI / 2;
    mount.scale.set(1.1, 1, 0.65);
    mount.position.set(0, yPos + 0.012, zPos);

    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0045, 6, 14, Math.PI * 1.2), darkSteel);
    hood.position.set(0, yPos + 0.032, zPos + 0.012);
    hood.rotation.z = -Math.PI * 0.1;

    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.017, 12), opticGlass);
    glass.position.set(0, yPos + 0.032, zPos + 0.014);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 6, 6), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    dot.position.set(0, yPos + 0.032, zPos + 0.016);
    g.add(mount, hood, glass, dot);
  };

  // Helper for long magnified sniper scope
  const addMagnifiedScope = (zPos: number, yPos: number) => {
    for (const rz of [zPos - 0.055, zPos + 0.055]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0045, 8, 14), darkSteel);
      ring.position.set(0, yPos + 0.03, rz);
      const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.024, 6), darkSteel);
      riser.position.set(0, yPos + 0.012, rz);
      g.add(ring, riser);
    }
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.017, 0.27, 14), darkSteel);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, yPos + 0.032, zPos);

    const objBell = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.018, 0.075, 14), metal);
    objBell.rotation.x = Math.PI / 2;
    objBell.position.set(0, yPos + 0.032, zPos + 0.155);

    const ocBell = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.055, 14), metal);
    ocBell.rotation.x = Math.PI / 2;
    ocBell.position.set(0, yPos + 0.032, zPos - 0.14);

    const lensF = new THREE.Mesh(new THREE.CircleGeometry(0.024, 14), opticGlass);
    lensF.position.set(0, yPos + 0.032, zPos + 0.194);
    const lensR = new THREE.Mesh(new THREE.CircleGeometry(0.018, 12), opticGlass);
    lensR.rotation.y = Math.PI;
    lensR.position.set(0, yPos + 0.032, zPos - 0.168);

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.018, 10), brass);
    turret.position.set(0, yPos + 0.055, zPos);
    g.add(tube, objBell, ocBell, lensF, lensR, turret);
  };

  if (weaponId === 'smg_ump45') {
    // Skeleton folding stock + compact boxy-ribbed upper + curved stick mag + foregrip + suppressor
    const stockTop = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.24, 8), polymer);
    stockTop.rotation.x = Math.PI / 2;
    stockTop.position.set(0, 0.078, -0.14);
    const stockBot = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.01, 0.24, 8), polymer);
    stockBot.rotation.x = Math.PI / 2;
    stockBot.rotation.x += 0.22;
    stockBot.position.set(0, 0.038, -0.14);
    const buttPad = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.085, 4, 8), gripMat);
    buttPad.position.set(0, 0.036, -0.255);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.028, 0.44, 10), metal);
    upper.rotation.x = Math.PI / 2;
    upper.scale.set(0.88, 1, 1.12);
    upper.position.set(0, 0.082, 0.18);

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.26, 8), polymer);
    lower.rotation.x = Math.PI / 2;
    lower.scale.set(0.84, 1, 0.9);
    lower.position.set(0, 0.045, 0.1);

    // Fluted cylindrical suppressor
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 12), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.088, 0.51);

    // Long angled stick magazine
    const mag = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 8), darkSteel);
    mag.scale.set(0.85, 1, 1.45);
    mag.position.set(0, -0.06, 0.185);
    mag.rotation.x = 0.18;

    // Angled vertical foregrip
    const foregrip = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.065, 4, 8), gripMat);
    foregrip.position.set(0, 0.01, 0.34);

    addGripAndTrigger(0.02, 0.032, 0.24);
    addTopRail(0.01, 0.38, 0.114);
    addReflexSight(0.14, 0.112);
    g.add(stockTop, stockBot, buttPad, upper, lower, barrel, mag, foregrip);
  } else if (weaponId === 'ar_akm') {
    // Classic AKM: Laminated wood stock, ribbed steel receiver, gas tube, curved banana mag, slant brake
    const stockGeo = new THREE.ExtrudeGeometry(
      makeRoundedShape([
        [-0.31, -0.05],
        [-0.08, 0.015],
        [-0.06, 0.065],
        [-0.31, 0.048],
      ]),
      { depth: 0.036, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.007, bevelSegments: 2 },
    );
    stockGeo.translate(0, 0, -0.018);
    const stock = new THREE.Mesh(stockGeo, polymer);
    stock.rotation.y = -Math.PI / 2;
    stock.position.set(0, 0.025, 0.02);

    const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.34, 10), metal);
    receiver.rotation.x = Math.PI / 2;
    receiver.scale.set(0.85, 1, 1.1);
    receiver.position.set(0, 0.078, 0.14);

    // Upper & lower wood handguards
    const handguard = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.24, 10), polymer);
    handguard.rotation.x = Math.PI / 2;
    handguard.position.set(0, 0.072, 0.43);

    const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.26, 8), darkSteel);
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.104, 0.44);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.44, 10), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.086, 0.72);

    // Front sight post tower + slant muzzle brake
    const sightTower = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.055, 6), darkSteel);
    sightTower.position.set(0, 0.11, 0.85);
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.048, 8), darkSteel);
    brake.rotation.x = Math.PI / 2;
    brake.position.set(0, 0.086, 0.935);

    // Curved 7.62mm banana magazine (2 angled segments)
    const magTop = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 8), darkSteel);
    magTop.scale.set(0.85, 1, 1.7);
    magTop.position.set(0, -0.01, 0.21);
    magTop.rotation.x = 0.2;
    const magCurve = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.014, 0.12, 8), darkSteel);
    magCurve.scale.set(0.85, 1, 1.65);
    magCurve.position.set(0, -0.105, 0.25);
    magCurve.rotation.x = 0.55;

    // Right-side steel charging handle knob
    const boltHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.006, 0.04, 6), metal);
    boltHandle.rotation.z = Math.PI / 2;
    boltHandle.position.set(-0.032, 0.088, 0.18);

    addGripAndTrigger(0.02, 0.035, 0.26);
    g.add(stock, receiver, handguard, gasTube, barrel, sightTower, brake, magTop, magCurve, boltHandle);
  } else if (weaponId === 'shotgun_s12k') {
    // Tactical S12K semi-auto shotgun: ribbed stock, vented barrel shroud, pump/forend, extended 8rd box mag
    const stockGeo = new THREE.ExtrudeGeometry(
      makeRoundedShape([
        [-0.3, -0.042],
        [-0.05, 0.018],
        [-0.04, 0.068],
        [-0.3, 0.052],
      ]),
      { depth: 0.036, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.007, bevelSegments: 2 },
    );
    stockGeo.translate(0, 0, -0.018);
    const stock = new THREE.Mesh(stockGeo, polymer);
    stock.rotation.y = -Math.PI / 2;
    stock.position.set(0, 0.022, 0.02);

    const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.36, 10), metal);
    receiver.rotation.x = Math.PI / 2;
    receiver.scale.set(0.88, 1, 1.15);
    receiver.position.set(0, 0.08, 0.16);

    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.027, 0.28, 12), polymer);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.074, 0.45);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.019, 0.36, 12), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.088, 0.67);

    const underTube = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 10), darkSteel);
    underTube.rotation.x = Math.PI / 2;
    underTube.position.set(0, 0.056, 0.61);

    const drumOrBoxMag = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 8), darkSteel);
    drumOrBoxMag.scale.set(0.85, 1, 1.9);
    drumOrBoxMag.position.set(0, -0.032, 0.22);
    drumOrBoxMag.rotation.x = 0.16;

    addGripAndTrigger(0.02, 0.032, 0.24);
    addTopRail(0.02, 0.34, 0.116);
    addReflexSight(0.14, 0.114);
    g.add(stock, receiver, shroud, barrel, underTube, drumOrBoxMag);
  } else if (weaponId === 'sniper_kar98' || weaponId === 'musket_1857') {
    // Precision Bolt-Action Kar98k / Registan Musket with full carved stock, fluted barrel, brass bands & 8x scope
    const isMusket = weaponId === 'musket_1857';
    const stockGeo = new THREE.ExtrudeGeometry(
      makeRoundedShape([
        [-0.36, -0.052],
        [-0.14, -0.008],
        [-0.05, 0.02],
        [0.52, 0.036],
        [0.52, 0.072],
        [-0.08, 0.074],
        [-0.22, 0.068],
        [-0.36, 0.056],
      ]),
      { depth: 0.038, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.008, bevelSegments: 2 },
    );
    stockGeo.translate(0, 0, -0.019);
    const stock = new THREE.Mesh(stockGeo, polymer);
    stock.rotation.y = -Math.PI / 2;
    stock.position.set(0, 0.016, 0.16);

    const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.025, 0.34, 12), metal);
    receiver.rotation.x = Math.PI / 2;
    receiver.position.set(0, 0.084, 0.2);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.016, 0.78, 12), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.086, 0.75);

    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.013, 0.06, 10), isMusket ? brass : darkSteel);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, 0.086, 1.14);

    // Turned-down bolt handle
    const boltStem = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.045, 6), metal);
    boltStem.rotation.z = Math.PI / 3;
    boltStem.position.set(-0.03, 0.082, 0.14);
    const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 8), metal);
    boltKnob.position.set(-0.048, 0.068, 0.14);

    const triggerGuard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0042, 6, 14, Math.PI * 1.1), isMusket ? brass : darkSteel);
    triggerGuard.rotation.y = Math.PI / 2;
    triggerGuard.rotation.z = -Math.PI * 0.55;
    triggerGuard.position.set(0, 0.028, 0.11);

    const buttPlate = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.09, 4, 8), isMusket ? brass : darkSteel);
    buttPlate.position.set(0, 0.018, -0.2);

    g.add(stock, receiver, barrel, muzzle, boltStem, boltKnob, triggerGuard, buttPlate);

    if (isMusket) {
      for (const bz of [0.36, 0.54, 0.68]) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.022, 12), brass);
        band.rotation.x = Math.PI / 2;
        band.position.set(0, 0.072, bz);
        g.add(band);
      }
      const ramrod = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.65, 8), brass);
      ramrod.rotation.x = Math.PI / 2;
      ramrod.position.set(0, 0.044, 0.72);
      g.add(ramrod);
    } else {
      addMagnifiedScope(0.22, 0.11);
      // Folded bipod under forend
      for (const side of [-1, 1] as const) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.005, 0.2, 6), darkSteel);
        leg.rotation.x = Math.PI / 2;
        leg.position.set(side * 0.02, 0.042, 0.64);
        g.add(leg);
      }
    }
  } else {
    // M416 SPEC-OPS CARBINE (default & ar_m416): Adjustable tactical crane stock, M-LOK rail, foregrip, ACOG/Reflex optic, flash hider
    const bufferTube = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.24, 10), metal);
    bufferTube.rotation.x = Math.PI / 2;
    bufferTube.position.set(0, 0.076, -0.14);

    const craneStockGeo = new THREE.ExtrudeGeometry(
      makeRoundedShape([
        [-0.26, -0.042],
        [-0.08, 0.02],
        [-0.07, 0.068],
        [-0.26, 0.058],
      ]),
      { depth: 0.036, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.007, bevelSegments: 2 },
    );
    craneStockGeo.translate(0, 0, -0.018);
    const craneStock = new THREE.Mesh(craneStockGeo, polymer);
    craneStock.rotation.y = -Math.PI / 2;
    craneStock.position.set(0, 0.03, 0.0);

    const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.028, 0.3, 10), metal);
    receiver.rotation.x = Math.PI / 2;
    receiver.scale.set(0.84, 1, 1.12);
    receiver.position.set(0, 0.078, 0.12);

    const mlokRail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 8), darkSteel);
    mlokRail.rotation.x = Math.PI / 2;
    mlokRail.scale.set(0.88, 1, 1.05);
    mlokRail.position.set(0, 0.084, 0.44);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.013, 0.34, 10), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.086, 0.72);

    const flashHider = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.065, 8), metal);
    flashHider.rotation.x = Math.PI / 2;
    flashHider.position.set(0, 0.086, 0.89);

    // STANAG 30-round magazine
    const mag = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.165, 8), darkSteel);
    mag.scale.set(0.82, 1, 1.85);
    mag.position.set(0, -0.035, 0.195);
    mag.rotation.x = 0.18;

    // Tactical vertical foregrip
    const foregrip = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.075, 4, 8), gripMat);
    foregrip.position.set(0, 0.01, 0.42);

    // Front flip sight post
    const frontPost = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, 0.028, 6), darkSteel);
    frontPost.position.set(0, 0.12, 0.56);

    addGripAndTrigger(0.02, 0.032, 0.24);
    addTopRail(0.01, 0.56, 0.112);
    addReflexSight(0.14, 0.11);
    g.add(bufferTube, craneStock, receiver, mlokRail, barrel, flashHider, mag, foregrip, frontPost);
  }

  g.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) c.castShadow = true;
  });
  return g;
}

let _sculptedTorsoGeo: THREE.BufferGeometry | null = null;
function getSculptedTorsoGeometry(): THREE.BufferGeometry {
  if (_sculptedTorsoGeo) return _sculptedTorsoGeo;
  const geo = new THREE.CylinderGeometry(1, 1, 0.58, 28, 16, false);
  geo.translate(0, 0.29, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x0 = pos.getX(i);
    const y = pos.getY(i);
    const z0 = pos.getZ(i);
    const r0 = Math.hypot(x0, z0);
    if (r0 < 1e-4) continue;
    const ang = Math.atan2(x0, z0); // 0 = front (+Z), PI = back (-Z)
    const t = THREE.MathUtils.clamp(y / 0.58, 0, 1);

    // Anatomical athletic silhouette: waist (t=0.18) -> lats/chest (t=0.72) -> trapezius/neck (t=1.0)
    let rx = 0.155;
    let rz = 0.102;
    if (t < 0.22) {
      const k = t / 0.22;
      rx = THREE.MathUtils.lerp(0.144, 0.152, k);
      rz = THREE.MathUtils.lerp(0.098, 0.096, k);
    } else if (t < 0.72) {
      const k = (t - 0.22) / 0.5;
      const smooth = k * k * (3 - 2 * k);
      rx = THREE.MathUtils.lerp(0.152, 0.224, smooth);
      rz = THREE.MathUtils.lerp(0.096, 0.128, smooth);
    } else if (t < 0.9) {
      const k = (t - 0.72) / 0.18;
      rx = THREE.MathUtils.lerp(0.224, 0.172, k);
      rz = THREE.MathUtils.lerp(0.128, 0.104, k);
    } else {
      const k = (t - 0.9) / 0.1;
      rx = THREE.MathUtils.lerp(0.172, 0.064, k);
      rz = THREE.MathUtils.lerp(0.104, 0.062, k);
    }

    const frontMask = Math.max(0, Math.cos(ang));
    const backMask = Math.max(0, -Math.cos(ang));
    const chestHeightMask = Math.exp(-Math.pow((t - 0.68) / 0.18, 2));
    // Pectoral projection + subtle sternum valley
    const pecBulge = frontMask * chestHeightMask * (0.022 - Math.exp(-Math.pow(Math.sin(ang) / 0.18, 2)) * 0.011);
    // Abdominal contour
    const abMask = frontMask * Math.exp(-Math.pow((t - 0.34) / 0.16, 2));
    const abBulge = abMask * (0.011 - Math.exp(-Math.pow(Math.sin(ang) / 0.15, 2)) * 0.005);
    // Upper back shoulder-blade definition & central spine groove
    const trapMask = backMask * Math.exp(-Math.pow((t - 0.74) / 0.18, 2));
    const backShape = trapMask * (0.016 - Math.exp(-Math.pow(Math.sin(ang) / 0.22, 2)) * 0.012);

    const nx = Math.sin(ang) * rx;
    const nz = Math.cos(ang) * (rz + pecBulge + abBulge + backShape);
    pos.setXYZ(i, nx, y, nz);
  }
  geo.computeVertexNormals();
  _sculptedTorsoGeo = geo;
  return geo;
}

let _sculptedPelvisGeo: THREE.BufferGeometry | null = null;
function getSculptedPelvisGeometry(): THREE.BufferGeometry {
  if (_sculptedPelvisGeo) return _sculptedPelvisGeo;
  const geo = new THREE.CylinderGeometry(1, 1, 0.185, 24, 8, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x0 = pos.getX(i);
    const y = pos.getY(i);
    const z0 = pos.getZ(i);
    const r0 = Math.hypot(x0, z0);
    if (r0 < 1e-4) continue;
    const ang = Math.atan2(x0, z0);
    const t = (y + 0.0925) / 0.185; // 0 bottom -> 1 top waist
    const rx = THREE.MathUtils.lerp(0.165, 0.15, t) + Math.sin(t * Math.PI) * 0.01;
    const rz = THREE.MathUtils.lerp(0.104, 0.098, t);
    const backMask = Math.max(0, -Math.cos(ang));
    // Natural anatomical glute curve at back-lower pelvis
    const gluteBulge = backMask * Math.sin((1 - t * 0.65) * Math.PI * 0.8) * (0.018 - Math.exp(-Math.pow(Math.sin(ang) / 0.18, 2)) * 0.01);
    pos.setXYZ(i, Math.sin(ang) * rx, y, Math.cos(ang) * (rz + gluteBulge));
  }
  geo.computeVertexNormals();
  _sculptedPelvisGeo = geo;
  return geo;
}

function createCurvedClothStrip(width: number, height: number, curveZ: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 6, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const normY = (height * 0.5 - py) / height; // 0 at top -> 1 at bottom
    const ripple = Math.sin(normY * Math.PI * 2.2) * curveZ + normY * normY * curveZ * 1.4;
    const taper = 1 - Math.abs(px / (width * 0.5)) * 0.1;
    pos.setXYZ(i, px * taper, py, ripple);
  }
  geo.computeVertexNormals();
  return geo;
}

function createCurvedChestPlate(width: number, height: number, depth: number, bendZ: number): THREE.BufferGeometry {
  const shape = makeRoundedShape([
    [-width * 0.42, -height * 0.5],
    [width * 0.42, -height * 0.5],
    [width * 0.5, -height * 0.25],
    [width * 0.46, height * 0.28],
    [width * 0.3, height * 0.5],
    [-width * 0.3, height * 0.5],
    [-width * 0.46, height * 0.28],
    [-width * 0.5, -height * 0.25],
  ]);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.center();
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const xCurve = -(px * px) * bendZ;
    const yCurve = -(py * py) * (bendZ * 0.35);
    pos.setXYZ(i, px, py, pz + xCurve + yCurve);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createSoldierModel(opts: {
  shirtHex: string;
  pantsHex: string;
  isTeddy?: boolean;
  heroVariant?: boolean;
  slungRifle?: boolean;
  clenchLeftHand?: boolean;
  eyeColor?: number;
  chuteColorA?: string;
  chuteColorB?: string;
  skinTone?: number;
}): SoldierRig {
  const root = new THREE.Group();
  // All characters render as realistic sculpted athletic humans
  const hero = Boolean(opts.heroVariant);
  const defaultSkin = hero ? 0xc88a62 : 0xd89f78;
  const skinColorNum = opts.skinTone ?? defaultSkin;
  const skinColorStr = '#' + new THREE.Color(skinColorNum).getHexString();

  const shirtMat = new THREE.MeshPhysicalMaterial({
    map: getFabricTexture(opts.shirtHex, false),
    roughness: 0.84,
    metalness: 0.02,
    sheen: 0.45,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xffffff),
  });
  const pantsMat = new THREE.MeshPhysicalMaterial({
    map: getFabricTexture(opts.pantsHex, true),
    roughness: 0.88,
    metalness: 0.02,
    sheen: 0.35,
    sheenRoughness: 0.78,
    sheenColor: new THREE.Color(0xe2e8f0),
  });
  const skinMat = createSkinSSSMaterial({
    skinColor: skinColorNum,
    isHead: false,
    map: getBodySkinTexture(skinColorStr),
    poreScale: 7.5,
    poreStrength: 0.45,
    subsurfaceStrength: 0.8,
    translucencyStrength: 0.52,
  });
  const headMat = createSkinSSSMaterial({
    skinColor: skinColorNum,
    isHead: true,
    map: getFaceTexture(skinColorStr, hero),
    poreScale: 10.5,
    poreStrength: 0.54,
    subsurfaceStrength: 0.9,
    translucencyStrength: 0.64,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hero ? 0x2c1d13 : 0x1e1916,
    roughness: 0.66,
    metalness: 0.08,
  });
  const lipCol = new THREE.Color(skinColorNum).lerp(new THREE.Color(0x9f4e45), 0.48);
  const lipMat = createSkinSSSMaterial({
    skinColor: `#${lipCol.getHexString()}`,
    isHead: false,
    isLip: true,
    poreScale: 5.5,
    poreStrength: 0.22,
    subsurfaceStrength: 0.94,
    translucencyStrength: 0.58,
    roughness: 0.4,
    clearcoat: 0.26,
    clearcoatRoughness: 0.4,
  });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.44, metalness: 0.38 });
  const buckleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.24, metalness: 0.88 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.55, metalness: 0.25 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.82, metalness: 0.02 });
  const bootMat = new THREE.MeshStandardMaterial({
    color: hero ? 0x522e19 : 0x1c1917,
    roughness: hero ? 0.5 : 0.46,
    metalness: 0.16,
  });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.86 });

  // Ground contact shadow
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 20),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // Anatomical Sculpted Pelvis & Hips
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.93;
  root.add(pelvis);

  const pelvisMesh = new THREE.Mesh(getSculptedPelvisGeometry(), pantsMat);
  pelvisMesh.position.y = -0.015;
  pelvis.add(pelvisMesh);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.154, 0.019, 10, 22), beltMat);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1.04, 0.72, 1);
  belt.position.y = 0.055;
  pelvis.add(belt);

  // Rounded beveled metal belt buckle
  const buckleGeo = createCurvedChestPlate(0.056, 0.042, 0.014, 1.5);
  const buckle = new THREE.Mesh(buckleGeo, buckleMat);
  buckle.position.set(0, 0.055, 0.114);
  pelvis.add(buckle);

  // Flowing draped orange fabric sash at right hip (-X side)
  let clothSashTails: THREE.Mesh[] | undefined;
  if (hero) {
    const sashMat = new THREE.MeshPhysicalMaterial({
      color: 0xea580c,
      roughness: 0.78,
      sheen: 0.45,
      sheenColor: new THREE.Color(0xfdba74),
      side: THREE.DoubleSide,
    });
    const knot = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.013, 8, 12), sashMat);
    knot.position.set(-0.148, 0.046, 0.068);
    knot.rotation.y = -0.45;
    const tailA = new THREE.Mesh(createCurvedClothStrip(0.048, 0.25, 0.012), sashMat);
    tailA.position.set(-0.165, -0.088, 0.072);
    tailA.rotation.set(0.06, -1.25, -0.1);
    const tailB = new THREE.Mesh(createCurvedClothStrip(0.036, 0.21, 0.01), sashMat);
    tailB.position.set(-0.148, -0.074, 0.088);
    tailB.rotation.set(0.1, -1.05, -0.06);
    pelvis.add(knot, tailA, tailB);
    clothSashTails = [tailA, tailB];
  }

  // Anatomical Sculpted Torso (Pectorals, Waist, Lats, Shoulders)
  const torso = new THREE.Group();
  pelvis.add(torso);

  const chest = new THREE.Mesh(getSculptedTorsoGeometry(), shirtMat);
  torso.add(chest);

  if (hero) {
    // Open-collar V-neck reveal + curved lapels + curved shirt placket + contoured pocket
    const chestV = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.008, 0.13, 18), skinMat);
    chestV.scale.set(1.3, 1, 0.38);
    chestV.position.set(0, 0.505, 0.105);

    const lapelGeo = createCurvedChestPlate(0.044, 0.1, 0.012, 1.2);
    const lapelL = new THREE.Mesh(lapelGeo, shirtMat);
    lapelL.position.set(0.048, 0.52, 0.102);
    lapelL.rotation.set(0.22, -0.35, -0.34);
    const lapelR = new THREE.Mesh(lapelGeo, shirtMat);
    lapelR.position.set(-0.048, 0.52, 0.102);
    lapelR.rotation.set(0.22, 0.35, 0.34);

    const placket = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.35, 8), shirtMat);
    placket.scale.set(1, 1, 0.45);
    placket.position.set(0, 0.25, 0.128);
    torso.add(chestV, lapelL, lapelR, placket);

    const btnMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.25 });
    for (let b = 0; b < 4; b++) {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.007, 8), btnMat);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(0, 0.13 + b * 0.088, 0.134);
      torso.add(btn);
    }

    const pocketMesh = new THREE.Mesh(createCurvedChestPlate(0.082, 0.092, 0.012, 2.2), shirtMat);
    pocketMesh.position.set(0.086, 0.37, 0.13);
    pocketMesh.rotation.y = 0.28;
    const flapMesh = new THREE.Mesh(createCurvedChestPlate(0.086, 0.024, 0.014, 2.2), shirtMat);
    flapMesh.position.set(0.088, 0.408, 0.134);
    flapMesh.rotation.y = 0.28;
    torso.add(pocketMesh, flapMesh);
  } else {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.015, 10, 18), shirtMat);
    collar.rotation.x = Math.PI / 2 + 0.16;
    collar.position.set(0, 0.555, 0.008);
    torso.add(collar);
  }

  // Smooth sculpted deltoid shoulder caps
  const shoulderGeo = new THREE.SphereGeometry(0.075, 14, 12);
  const shoulderL = new THREE.Mesh(shoulderGeo, shirtMat);
  shoulderL.scale.set(0.92, 0.96, 0.8);
  shoulderL.position.set(-0.208, 0.468, 0);
  const shoulderR = shoulderL.clone();
  shoulderR.position.x = 0.208;
  torso.add(shoulderL, shoulderR);

  // Contoured Curved Tactical Plate Carrier Vest (zero boxes)
  const armorVest = new THREE.Group();
  armorVest.visible = false;
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.62, metalness: 0.22 });
  const plateFront = new THREE.Mesh(createCurvedChestPlate(0.28, 0.31, 0.036, 1.8), vestMat);
  plateFront.position.set(0, 0.32, 0.135);
  const plateBack = new THREE.Mesh(createCurvedChestPlate(0.27, 0.31, 0.036, 1.8), vestMat);
  plateBack.rotation.y = Math.PI;
  plateBack.position.set(0, 0.32, -0.128);

  const strapGeo = new THREE.TorusGeometry(0.118, 0.022, 8, 14, Math.PI * 0.95);
  const strapL = new THREE.Mesh(strapGeo, vestMat);
  strapL.rotation.y = Math.PI / 2;
  strapL.scale.set(1.15, 0.85, 1.3);
  strapL.position.set(-0.098, 0.445, 0.004);
  const strapR = strapL.clone();
  strapR.position.x = 0.098;

  const cummerbund = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.165, 0.14, 16, 1, true), vestMat);
  cummerbund.scale.set(1.06, 1, 0.72);
  cummerbund.position.set(0, 0.24, 0.004);

  const pouchGeo = createCurvedChestPlate(0.068, 0.096, 0.026, 2.0);
  const pouchL = new THREE.Mesh(pouchGeo, padMat);
  pouchL.position.set(-0.07, 0.23, 0.156);
  const pouchR = new THREE.Mesh(pouchGeo, padMat);
  pouchR.position.set(0.07, 0.23, 0.156);
  armorVest.add(plateFront, plateBack, strapL, strapR, cummerbund, pouchL, pouchR);
  torso.add(armorVest);

  // Contoured Organic Tactical Rucksack (zero boxes)
  const backpackMesh = new THREE.Group();
  backpackMesh.visible = false;
  const packMat = new THREE.MeshStandardMaterial({ color: 0x3f4e3a, roughness: 0.78, metalness: 0.08 });
  const packBodyGeo = createCurvedChestPlate(0.26, 0.34, 0.12, 1.2);
  const packBody = new THREE.Mesh(packBodyGeo, packMat);
  packBody.rotation.y = Math.PI;
  packBody.position.set(0, 0.305, -0.185);
  const packTopFlap = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), padMat);
  packTopFlap.scale.set(1.05, 0.65, 0.68);
  packTopFlap.position.set(0, 0.435, -0.195);
  const packBedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.26, 12), padMat);
  packBedroll.rotation.z = Math.PI / 2;
  packBedroll.position.set(0, 0.11, -0.205);
  const packPocket = new THREE.Mesh(createCurvedChestPlate(0.18, 0.15, 0.04, 1.4), padMat);
  packPocket.rotation.y = Math.PI;
  packPocket.position.set(0, 0.255, -0.255);
  backpackMesh.add(packBody, packTopFlap, packBedroll, packPocket);
  torso.add(backpackMesh);

  // Anatomical Neck (organic sternocleidomastoid & trapezius flare) + Real Sculpted Human Head
  const neckGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.068, -0.064),
      new THREE.Vector2(0.056, -0.035),
      new THREE.Vector2(0.049, 0.0),
      new THREE.Vector2(0.047, 0.036),
      new THREE.Vector2(0.049, 0.064),
    ],
    18,
  );
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.scale.set(0.96, 1, 1.05);
  neck.position.set(0, 0.585, -0.005);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.64, 0);
  torso.add(head);

  const cranium = new THREE.Mesh(getSculptedHumanHeadGeo(), headMat);
  cranium.position.y = 0.145;
  cranium.updateMorphTargets();
  head.add(cranium);

  // Real 3D Eyes (Sclera + Radial Iris + Pupil + Catchlight + Articulated Eyelids & Eyebrows)
  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: 0xf6f8fa,
    roughness: 0.1,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
  });
  const irisHex = opts.eyeColor ?? (hero ? 0x5792b0 : 0x4b3621);
  const irisMat = new THREE.MeshPhysicalMaterial({
    map: getIrisTexture(irisHex),
    roughness: 0.18,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x05070c });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyeGeo = new THREE.SphereGeometry(0.0145, 16, 14);
  const irisGeo = new THREE.SphereGeometry(0.0092, 16, 12);
  // Planar front UV mapping so radial iris fibers center cleanly around the pupil on +Z
  const irisPos = irisGeo.attributes.position;
  const irisUv = irisGeo.attributes.uv;
  for (let vi = 0; vi < irisPos.count; vi++) {
    const ix = irisPos.getX(vi);
    const iy = irisPos.getY(vi);
    irisUv.setXY(vi, ix / 0.0184 + 0.5, iy / 0.0184 + 0.5);
  }
  irisUv.needsUpdate = true;

  const pupilGeo = new THREE.SphereGeometry(0.0048, 12, 10);
  const glintGeo = new THREE.SphereGeometry(0.002, 6, 6);
  const upperLidGeo = new THREE.SphereGeometry(0.016, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45);
  const lowerLidGeo = new THREE.SphereGeometry(0.0156, 14, 10, 0, Math.PI * 2, Math.PI * 0.68, Math.PI * 0.32);

  let leftEyePivot!: THREE.Group;
  let rightEyePivot!: THREE.Group;
  let leftUpperLid!: THREE.Group;
  let rightUpperLid!: THREE.Group;
  let leftLowerLid!: THREE.Group;
  let rightLowerLid!: THREE.Group;
  let leftBrow!: THREE.Group;
  let rightBrow!: THREE.Group;

  for (const side of [-1, 1] as const) {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(side * 0.034, 0.162, 0.095);

    const eyePivot = new THREE.Group();
    const eyeball = new THREE.Mesh(eyeGeo, scleraMat);
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.scale.set(1, 1, 0.45);
    iris.position.set(0, 0, 0.0108);

    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.scale.set(1, 1, 0.4);
    pupil.position.set(0, 0, 0.0129);

    const glint = new THREE.Mesh(glintGeo, glintMat);
    glint.position.set(0.0031, 0.0031, 0.0139);
    eyePivot.add(eyeball, iris, pupil, glint);

    const upperLidPivot = new THREE.Group();
    upperLidPivot.rotation.set(-0.22, 0, -side * 0.08);
    const upperLid = new THREE.Mesh(upperLidGeo, headMat);
    upperLidPivot.add(upperLid);

    const lowerLidPivot = new THREE.Group();
    lowerLidPivot.rotation.x = 0.18;
    const lowerLid = new THREE.Mesh(lowerLidGeo, headMat);
    lowerLidPivot.add(lowerLid);

    const browPivot = new THREE.Group();
    browPivot.position.set(0, 0.022, 0.013);
    browPivot.rotation.z = -side * 0.11;
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0048, 0.025, 4, 6), hairMat);
    brow.rotation.z = Math.PI / 2;
    browPivot.add(brow);

    eyeGrp.add(eyePivot, upperLidPivot, lowerLidPivot, browPivot);
    head.add(eyeGrp);

    if (side === -1) {
      leftEyePivot = eyePivot;
      leftUpperLid = upperLidPivot;
      leftLowerLid = lowerLidPivot;
      leftBrow = browPivot;
    } else {
      rightEyePivot = eyePivot;
      rightUpperLid = upperLidPivot;
      rightLowerLid = lowerLidPivot;
      rightBrow = browPivot;
    }
  }

  // Real 3D Sculpted Nose (Smooth Bridge + Tip + Nostrils + Nostril Shadow)
  const noseBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.0115, 0.042, 14), headMat);
  noseBridge.position.set(0, 0.145, 0.114);
  noseBridge.rotation.x = -0.28;

  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.0122, 14, 12), headMat);
  noseTip.scale.set(0.95, 0.85, 1.05);
  noseTip.position.set(0, 0.124, 0.124);

  const nostrilGeo = new THREE.SphereGeometry(0.0082, 12, 10);
  const nostrilL = new THREE.Mesh(nostrilGeo, headMat);
  nostrilL.position.set(-0.0105, 0.12, 0.115);
  const nostrilR = new THREE.Mesh(nostrilGeo, headMat);
  nostrilR.position.set(0.0105, 0.12, 0.115);

  const nostrilHoleMat = new THREE.MeshBasicMaterial({ color: 0x3b1d12 });
  const holeGeo = new THREE.SphereGeometry(0.0034, 6, 6);
  const holeL = new THREE.Mesh(holeGeo, nostrilHoleMat);
  holeL.position.set(-0.007, 0.116, 0.118);
  const holeR = new THREE.Mesh(holeGeo, nostrilHoleMat);
  holeR.position.set(0.007, 0.116, 0.118);
  head.add(noseBridge, noseTip, nostrilL, nostrilR, holeL, holeR);

  // Real 3D Articulated Lips, Teeth/Mouth Cavity & Jaw Pivot
  const upperLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.005, 0.024, 4, 8), lipMat);
  upperLip.rotation.z = Math.PI / 2;
  upperLip.scale.set(1, 1, 0.78);
  upperLip.position.set(0, 0.099, 0.111);

  const mouthCavity = new THREE.Mesh(new THREE.CapsuleGeometry(0.0036, 0.022, 4, 6), nostrilHoleMat);
  mouthCavity.rotation.z = Math.PI / 2;
  mouthCavity.scale.set(1, 0.4, 0.8);
  mouthCavity.position.set(0, 0.0945, 0.109);

  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, 0.125, 0.03);

  const lowerLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.0056, 0.02, 4, 8), lipMat);
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.scale.set(1, 1, 0.85);
  lowerLip.position.set(0, -0.035, 0.079);
  jawGroup.add(lowerLip);

  head.add(upperLip, mouthCavity, jawGroup);

  // Sculpted 3D Ears with inner concha detail
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Group();
    ear.position.set(side * 0.103, 0.142, -0.004);
    const outerEar = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), headMat);
    outerEar.scale.set(0.36, 1.08, 0.65);
    const innerEar = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), lipMat);
    innerEar.scale.set(0.28, 0.85, 0.5);
    innerEar.position.set(side * 0.004, 0, 0.002);
    ear.add(outerEar, innerEar);
    head.add(ear);
  }

  // Hair & Facial Hair
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat,
  );
  hairCap.scale.set(0.84, 1.08, 1.02);
  hairCap.position.set(0, 0.168, -0.016);
  hairCap.rotation.x = -0.28;
  head.add(hairCap);

  if (hero) {
    for (let i = -2; i <= 2; i++) {
      const wave = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.105, 5, 8), hairMat);
      wave.position.set(i * 0.027, 0.268 - Math.abs(i) * 0.011, 0.018 - Math.abs(i) * 0.01);
      wave.rotation.x = Math.PI * 0.42;
      wave.rotation.z = i * 0.16;
      head.add(wave);
    }
    const backMane = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), hairMat);
    backMane.scale.set(0.84, 1.02, 0.7);
    backMane.position.set(0, 0.14, -0.086);
    head.add(backMane);

    const beardMat = new THREE.MeshStandardMaterial({ color: 0x261912, roughness: 0.86 });
    const jawBeard = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 16, 10, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44),
      beardMat,
    );
    jawBeard.scale.set(0.82, 0.96, 0.98);
    jawBeard.position.set(0, -0.007, -0.02);
    jawGroup.add(jawBeard);
  } else {
    for (let i = -2; i <= 2; i++) {
      const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.075, 4, 6), hairMat);
      lock.position.set(i * 0.024, 0.264 - Math.abs(i) * 0.008, 0.034);
      lock.rotation.x = Math.PI * 0.46;
      lock.rotation.z = i * 0.12;
      head.add(lock);
    }
  }

  // Ballistic Helmet (toggled dynamically by helmetLv)
  const helmetMesh = new THREE.Group();
  helmetMesh.visible = false;
  const helmMat = new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.38, metalness: 0.45 });
  const helmDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.146, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmMat,
  );
  helmDome.scale.set(0.88, 1.04, 1.06);
  helmDome.position.set(0, 0.165, -0.01);
  helmDome.rotation.x = -0.12;
  const nvgMount = new THREE.Mesh(createCurvedChestPlate(0.042, 0.036, 0.018, 1.8), padMat);
  nvgMount.position.set(0, 0.23, 0.138);
  helmetMesh.add(helmDome, nvgMount);
  head.add(helmetMesh);

  // Helper: Real Sculpted 5-Fingered Articulated Human Hand (Contoured Palm + Thumb + 4 Fingers)
  const buildHumanHand = (side: -1 | 1, clenched: boolean) => {
    const hand = new THREE.Group();
    hand.position.set(0, -0.228, 0.008);

    const palmMat = hero ? skinMat : padMat;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), palmMat);
    palm.scale.set(0.78, 1.05, 0.44);
    palm.position.set(0, -0.028, 0);

    const thenar = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), palmMat);
    thenar.scale.set(0.8, 1.25, 0.72);
    thenar.position.set(-side * 0.013, -0.022, 0.008);

    const knuckleBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.032, 4, 8), skinMat);
    knuckleBar.rotation.z = Math.PI / 2;
    knuckleBar.position.set(0, -0.054, 0.002);
    hand.add(palm, thenar, knuckleBar);

    const curl1 = clenched ? 1.38 : 0.44;
    const curl2 = clenched ? 1.48 : 0.56;

    const fingerSpecs = [
      { xOff: -side * 0.0155, len1: 0.024, len2: 0.02, r: 0.0052 },
      { xOff: -side * 0.0052, len1: 0.027, len2: 0.022, r: 0.0054 },
      { xOff: side * 0.0052, len1: 0.025, len2: 0.02, r: 0.0051 },
      { xOff: side * 0.015, len1: 0.019, len2: 0.016, r: 0.0045 },
    ];

    for (const fs of fingerSpecs) {
      const proxPivot = new THREE.Group();
      proxPivot.position.set(fs.xOff, -0.054, 0.002);
      proxPivot.rotation.x = -curl1;

      const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(fs.r, fs.len1, 4, 6), skinMat);
      seg1.position.y = -fs.len1 * 0.55;
      proxPivot.add(seg1);

      const distPivot = new THREE.Group();
      distPivot.position.set(0, -fs.len1 * 1.05, 0);
      distPivot.rotation.x = -curl2;

      const seg2 = new THREE.Mesh(new THREE.CapsuleGeometry(fs.r * 0.88, fs.len2, 4, 6), skinMat);
      seg2.position.y = -fs.len2 * 0.55;
      distPivot.add(seg2);

      proxPivot.add(distPivot);
      hand.add(proxPivot);
    }

    const thumbPivot = new THREE.Group();
    thumbPivot.position.set(-side * 0.022, -0.016, 0.01);
    thumbPivot.rotation.set(-0.35, side * 0.45, -side * (clenched ? 0.58 : 0.36));

    const thumbSeg1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.0062, 0.02, 4, 6), skinMat);
    thumbSeg1.position.y = -0.012;
    const thumbSeg2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.0055, 0.016, 4, 6), skinMat);
    thumbSeg2.position.set(0, -0.03, 0.004);
    thumbSeg2.rotation.x = clenched ? -0.9 : -0.35;
    thumbPivot.add(thumbSeg1, thumbSeg2);
    hand.add(thumbPivot);

    return hand;
  };

  // Muscular LatheGeometry profiles for Arms
  const bicepGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.04, -0.265),
      new THREE.Vector2(0.046, -0.20),
      new THREE.Vector2(0.052, -0.14),
      new THREE.Vector2(0.055, -0.07),
      new THREE.Vector2(0.052, 0.0),
    ],
    14,
  );
  const forearmGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.03, -0.228),
      new THREE.Vector2(0.034, -0.16),
      new THREE.Vector2(0.044, -0.08),
      new THREE.Vector2(0.045, -0.03),
      new THREE.Vector2(0.041, 0.0),
    ],
    14,
  );

  // Two-bone Articulated Arms (Upper Arm -> Forearm -> Real 5-Fingered Hand)
  const buildArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.222, 0.468, 0);

    const sleeveGeo = new THREE.LatheGeometry(
      hero
        ? [
            new THREE.Vector2(0.056, -0.25),
            new THREE.Vector2(0.06, -0.16),
            new THREE.Vector2(0.068, -0.06),
            new THREE.Vector2(0.064, 0.01),
          ]
        : [
            new THREE.Vector2(0.058, -0.175),
            new THREE.Vector2(0.064, -0.09),
            new THREE.Vector2(0.068, -0.03),
            new THREE.Vector2(0.062, 0.01),
          ],
      14,
    );
    const sleeve = new THREE.Mesh(sleeveGeo, shirtMat);

    // Contoured upper left sleeve zipper pocket (+X side)
    if (hero && side === 1) {
      const armPocket = new THREE.Mesh(createCurvedChestPlate(0.058, 0.092, 0.016, 1.8), shirtMat);
      armPocket.rotation.y = Math.PI / 2;
      armPocket.position.set(0.058, -0.11, 0.004);
      const zipper = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.075, 6), buckleMat);
      zipper.position.set(0.068, -0.11, 0.018);
      arm.add(armPocket, zipper);
    }

    const bicep = new THREE.Mesh(bicepGeo, skinMat);
    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), skinMat);
    elbowJoint.position.y = -0.265;

    const forearm = new THREE.Group();
    forearm.position.set(0, -0.265, 0);

    if (hero) {
      const upperForeSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.048, 0.088, 12), shirtMat);
      upperForeSleeve.position.y = -0.04;
      const rolledCuff = new THREE.Mesh(new THREE.TorusGeometry(0.051, 0.012, 8, 16), cuffMat);
      rolledCuff.rotation.x = Math.PI / 2;
      rolledCuff.position.y = -0.092;
      forearm.add(upperForeSleeve, rolledCuff);
    }

    const lowerArm = new THREE.Mesh(forearmGeo, skinMat);

    if (hero && side === 1) {
      const bandY = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.011, 12), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.7 }));
      bandY.position.y = -0.19;
      const bandO = new THREE.Mesh(new THREE.CylinderGeometry(0.0385, 0.0385, 0.011, 12), new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.7 }));
      bandO.position.y = -0.202;
      const bandG = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.011, 12), new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7 }));
      bandG.position.y = -0.214;
      forearm.add(bandY, bandO, bandG);
    } else if (side === -1) {
      const watchStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.025, 12), beltMat);
      watchStrap.position.y = -0.202;
      forearm.add(watchStrap);
      if (hero) {
        const watchCase = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.014, 12), beltMat);
        watchCase.rotation.z = Math.PI / 2;
        watchCase.position.set(-0.036, -0.202, 0.01);
        const watchFace = new THREE.Mesh(new THREE.CircleGeometry(0.013, 12), new THREE.MeshStandardMaterial({ color: 0x1e3a4c, roughness: 0.2 }));
        watchFace.rotation.y = -Math.PI / 2;
        watchFace.position.set(-0.044, -0.202, 0.01);
        forearm.add(watchCase, watchFace);
      }
    }

    const hand = buildHumanHand(side, Boolean(opts.clenchLeftHand && side === 1));
    forearm.add(lowerArm, hand);
    arm.add(sleeve, bicep, elbowJoint, forearm);
    torso.add(arm);
    return { arm, forearm };
  };

  const leftArmRig = buildArm(-1);
  const rightArmRig = buildArm(1);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.258, 0.032);
  rightArmRig.forearm.add(weaponMount);

  // Slung black assault rifle at left hip (+X), barrel pointing down, with curved sling strap
  let slungRifleGroup: THREE.Group | undefined;
  if (hero || opts.slungRifle) {
    slungRifleGroup = new THREE.Group();
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.75 });
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.06, 0.56, 0.08),
      new THREE.Vector3(0.11, 0.34, 0.14),
      new THREE.Vector3(0.21, 0.14, 0.07),
      new THREE.Vector3(0.12, 0.34, -0.14),
      new THREE.Vector3(-0.06, 0.56, -0.06),
    ]);
    const strapTube = new THREE.Mesh(new THREE.TubeGeometry(strapCurve, 18, 0.014, 6, false), strapMat);

    const slungAr = createWeaponMesh('ar_m416', 0x1e242b);
    slungAr.scale.setScalar(0.8);
    slungAr.position.set(0.225, 0.12, 0.075);
    slungAr.rotation.set(Math.PI * 0.6, 0.2, 0.15);
    slungRifleGroup.add(strapTube, slungAr);
    torso.add(slungRifleGroup);
  }

  // Sculpted Muscular Legs & Contoured Lace-Up Combat Boots
  const thighGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.062, -0.39),
      new THREE.Vector2(0.072, -0.28),
      new THREE.Vector2(0.086, -0.14),
      new THREE.Vector2(0.09, -0.04),
      new THREE.Vector2(0.082, 0.01),
    ],
    16,
  );
  thighGeo.scale(0.95, 1, 1.06);

  const calfGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.046, -0.4),
      new THREE.Vector2(0.052, -0.29),
      new THREE.Vector2(0.067, -0.16),
      new THREE.Vector2(0.064, -0.07),
      new THREE.Vector2(0.061, 0.01),
    ],
    16,
  );

  const buildLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.105, 0.93, 0);

    const thigh = new THREE.Mesh(thighGeo, pantsMat);

    // Contoured rounded cargo pocket hugging thigh curvature
    const cargoPocket = new THREE.Mesh(createCurvedChestPlate(0.092, 0.125, 0.018, 1.4), pantsMat);
    cargoPocket.rotation.y = side * (Math.PI / 2);
    cargoPocket.position.set(side * 0.076, -0.21, 0.008);

    const shin = new THREE.Group();
    shin.position.set(0, -0.4, 0);

    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), hero ? pantsMat : padMat);
    kneePad.scale.set(0.84, 0.92, 0.6);
    kneePad.position.set(0, -0.01, 0.032);

    const calf = new THREE.Mesh(calfGeo, pantsMat);

    // Reflective orange + silver calf safety stripes on combat pants/boot cuffs
    if (hero) {
      const orangeStripeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42, metalness: 0.12 });
      const silverStripeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.75 });
      const stripeTop = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.054, 0.024, 14), orangeStripeMat);
      stripeTop.position.y = -0.29;
      const stripeMid = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.053, 0.019, 14), silverStripeMat);
      stripeMid.position.y = -0.312;
      const stripeBot = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.051, 0.022, 14), orangeStripeMat);
      stripeBot.position.y = -0.333;
      shin.add(stripeTop, stripeMid, stripeBot);
    }

    const foot = new THREE.Group();
    foot.position.set(0, -0.42, 0);

    // Sculpted combat boot shaft, rounded toe cap, contoured heel, lugged sole & tubular laces
    const ankleUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.058, hero ? 0.13 : 0.095, 14), bootMat);
    ankleUpper.position.set(0, hero ? -0.005 : -0.024, 0);

    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.14, 8, 12), bootMat);
    shoe.rotation.x = Math.PI / 2;
    shoe.scale.set(0.95, 1.0, 0.72);
    shoe.position.set(0, -0.066, 0.048);

    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), bootMat);
    toeCap.scale.set(0.96, 0.68, 1.15);
    toeCap.position.set(0, -0.068, 0.112);

    const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.053, 0.146, 6, 10), soleMat);
    sole.rotation.x = Math.PI / 2;
    sole.scale.set(0.98, 1.02, 0.28);
    sole.position.set(0, -0.096, 0.048);

    foot.add(ankleUpper, shoe, toeCap, sole);

    const laceMat = new THREE.MeshStandardMaterial({ color: 0x291a10, roughness: 0.8 });
    for (let l = 0; l < 4; l++) {
      const lace = new THREE.Mesh(new THREE.CapsuleGeometry(0.0038, 0.032, 3, 6), laceMat);
      lace.rotation.z = Math.PI / 2 + (l % 2 === 0 ? 0.16 : -0.16);
      lace.position.set(0, -0.045 + l * 0.024, 0.054);
      foot.add(lace);
    }

    shin.add(kneePad, calf, foot);
    leg.add(thigh, cargoPocket, shin);
    root.add(leg);
    return { leg, shin, foot };
  };

  const leftLegRig = buildLeg(-1);
  const rightLegRig = buildLeg(1);

  // Parachute canopy
  const parachuteGroup = new THREE.Group();
  parachuteGroup.visible = false;
  parachuteGroup.position.set(0, 1.5, 0);
  const canopyMatA = new THREE.MeshStandardMaterial({
    color: opts.chuteColorA ?? '#ef4444',
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  const canopyMatB = new THREE.MeshStandardMaterial({
    color: opts.chuteColorB ?? '#f8fafc',
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  for (let s = 0; s < 6; s++) {
    const arc = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 12, 8, (s * Math.PI) / 6, Math.PI / 6, 0, Math.PI * 0.42),
      s % 2 === 0 ? canopyMatA : canopyMatB,
    );
    arc.scale.set(1.2, 0.55, 0.85);
    arc.position.y = 2.0;
    arc.rotation.y = Math.PI / 2;
    parachuteGroup.add(arc);
  }
  const riserMat = new THREE.LineBasicMaterial({ color: 0x334155 });
  const riserPts = [
    new THREE.Vector3(-0.2, 0, 0),
    new THREE.Vector3(-1.4, 2.2, 0.7),
    new THREE.Vector3(-0.2, 0, 0),
    new THREE.Vector3(-1.4, 2.2, -0.7),
    new THREE.Vector3(0.2, 0, 0),
    new THREE.Vector3(1.4, 2.2, 0.7),
    new THREE.Vector3(0.2, 0, 0),
    new THREE.Vector3(1.4, 2.2, -0.7),
  ];
  parachuteGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(riserPts), riserMat));
  root.add(parachuteGroup);

  root.traverse((c) => {
    if ((c as THREE.Mesh).isMesh && c !== shadowDisc) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });

  return {
    root,
    pelvis,
    torso,
    head,
    leftArm: leftArmRig.arm,
    leftForearm: leftArmRig.forearm,
    rightArm: rightArmRig.arm,
    rightForearm: rightArmRig.forearm,
    leftLeg: leftLegRig.leg,
    leftShin: leftLegRig.shin,
    leftFoot: leftLegRig.foot,
    rightLeg: rightLegRig.leg,
    rightShin: rightLegRig.shin,
    rightFoot: rightLegRig.foot,
    weaponMount,
    parachuteGroup,
    weaponMesh: null,
    armorVest,
    helmetMesh,
    backpackMesh,
    slungRifleGroup,
    clothSashTails,
    faceRig: {
      headMesh: cranium,
      blendWeights: createDefaultBlendShapeWeights(),
      leftEyePivot,
      rightEyePivot,
      leftUpperLid,
      rightUpperLid,
      leftLowerLid,
      rightLowerLid,
      leftBrow,
      rightBrow,
      upperLip,
      lowerLip,
      mouthCavity,
      jawGroup,
    },
  };
}

export function createPlaneModel(): { group: THREE.Group; propellers: THREE.Object3D[] } {
  const group = new THREE.Group();
  const whitePaint = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3, metalness: 0.45 });
  const bluePaint = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.32, metalness: 0.55 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.08, metalness: 0.85, clearcoat: 1 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.8 });

  const fusePts = [
    new THREE.Vector2(0.01, -8.5),
    new THREE.Vector2(0.85, -7.2),
    new THREE.Vector2(1.55, -4.0),
    new THREE.Vector2(1.75, 2.0),
    new THREE.Vector2(1.65, 6.0),
    new THREE.Vector2(1.15, 7.8),
    new THREE.Vector2(0.01, 8.7),
  ];
  const fuseGeo = new THREE.LatheGeometry(fusePts, 20);
  fuseGeo.rotateX(Math.PI / 2);
  const fuselage = new THREE.Mesh(fuseGeo, whitePaint);

  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.77, 1.77, 8, 20, 1, true), bluePaint);
  stripe.rotation.x = Math.PI / 2;
  stripe.position.z = -0.5;

  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 10), glass);
  cockpit.scale.set(1.1, 0.55, 1.35);
  cockpit.position.set(0, 0.88, 6.2);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(-10.5, -0.4);
  wingShape.lineTo(10.5, -0.4);
  wingShape.lineTo(9.2, 1.8);
  wingShape.lineTo(-9.2, 1.8);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI / 2);
  const wing = new THREE.Mesh(wingGeo, whitePaint);
  wing.position.set(0, 1.05, 0.6);

  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0);
  tailShape.lineTo(2.8, 0);
  tailShape.lineTo(1.5, 3.8);
  tailShape.lineTo(0.2, 3.8);
  tailShape.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  tailGeo.rotateY(Math.PI / 2);
  const vTail = new THREE.Mesh(tailGeo, bluePaint);
  vTail.position.set(-0.12, 1.1, -5.4);

  const hTail = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.2, 1.5), whitePaint);
  hTail.position.set(0, 1.1, -7.2);

  group.add(fuselage, stripe, cockpit, wing, vTail, hTail);

  const propellers: THREE.Object3D[] = [];
  [-7.2, -3.8, 3.8, 7.2].forEach((ox) => {
    const nacelle = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.4, 6, 12), darkMetal);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(ox, 0.72, 2.2);
    group.add(nacelle);

    const prop = new THREE.Group();
    prop.position.set(ox, 0.72, 3.35);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.05), darkMetal);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.1, 0.05), darkMetal);
    prop.add(blade1, blade2);
    group.add(prop);
    propellers.push(prop);
  });

  group.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) c.castShadow = true;
  });
  return { group, propellers };
}

export function createVehicleModel(type: 'car' | 'bike' | 'jeep'): {
  group: THREE.Group;
  wheels: THREE.Object3D[];
} {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];

  const bodyColor = type === 'car' ? 0xdc2626 : type === 'jeep' ? 0x4d5d43 : 0xf59e0b;
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    roughness: type === 'car' ? 0.16 : 0.52,
    metalness: type === 'car' ? 0.82 : 0.3,
    clearcoat: type === 'car' ? 0.95 : 0.12,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.2, metalness: 0.92 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.06, metalness: 0.85, clearcoat: 1 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfef08a, emissiveIntensity: 0.75 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.55 });

  const addWheel = (x: number, y: number, z: number, radius = 0.4, tube = 0.14) => {
    const wGroup = new THREE.Group();
    wGroup.position.set(x, y, z);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(radius - tube * 0.5, tube, 10, 18), tireMat);
    tire.rotation.y = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, tube * 1.3, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    wGroup.add(tire, rim);
    group.add(wGroup);
    wheels.push(wGroup);
  };

  if (type === 'bike') {
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.52, 6, 10), bodyMat);
    tank.rotation.x = Math.PI / 2 + 0.18;
    tank.position.set(0, 0.86, 0.25);
    const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.48, 6, 10), tireMat);
    seat.rotation.x = Math.PI / 2 - 0.1;
    seat.position.set(0, 0.82, -0.35);
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 8), rimMat);
    fork.rotation.x = -0.38;
    fork.position.set(0, 0.76, 0.68);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.8, 8), rimMat);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0, 1.08, 0.56);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.75, 8), rimMat);
    exhaust.rotation.x = Math.PI / 2 - 0.18;
    exhaust.position.set(0.18, 0.48, -0.58);
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), headMat);
    light.position.set(0, 0.92, 0.85);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.05), tailMat);
    tail.position.set(0, 0.84, -0.78);
    group.add(tank, seat, fork, handle, exhaust, light, tail);
    addWheel(0, 0.36, 0.8, 0.36, 0.11);
    addWheel(0, 0.36, -0.78, 0.36, 0.12);
  } else if (type === 'car') {
    const profile = new THREE.Shape();
    profile.moveTo(-2.1, 0.25);
    profile.lineTo(2.15, 0.25);
    profile.lineTo(2.1, 0.65);
    profile.lineTo(1.1, 0.82);
    profile.lineTo(0.45, 1.32);
    profile.lineTo(-0.85, 1.32);
    profile.lineTo(-1.65, 0.88);
    profile.lineTo(-2.15, 0.75);
    profile.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(profile, {
      depth: 1.78,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.08,
      bevelSegments: 3,
    });
    bodyGeo.translate(0, 0, -0.89);
    const chassis = new THREE.Mesh(bodyGeo, bodyMat);
    chassis.rotation.y = -Math.PI / 2;

    const glassStrip = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.36, 1.65), glassMat);
    glassStrip.position.set(0, 1.06, -0.18);
    const hlL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), headMat);
    hlL.position.set(-0.66, 0.6, 2.15);
    const hlR = hlL.clone();
    hlR.position.x = 0.66;
    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.06), tailMat);
    tlL.position.set(-0.62, 0.7, -2.2);
    const tlR = tlL.clone();
    tlR.position.x = 0.62;
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.06, 0.28), tireMat);
    spoiler.position.set(0, 1.04, -2.02);
    const mirL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.12), bodyMat);
    mirL.position.set(-1.02, 0.92, 0.42);
    const mirR = mirL.clone();
    mirR.position.x = 1.02;
    group.add(chassis, glassStrip, hlL, hlR, tlL, tlR, spoiler, mirL, mirR);
    addWheel(-0.98, 0.38, 1.32);
    addWheel(0.98, 0.38, 1.32);
    addWheel(-0.98, 0.38, -1.32);
    addWheel(0.98, 0.38, -1.32);
  } else {
    const profile = new THREE.Shape();
    profile.moveTo(-1.95, 0.38);
    profile.lineTo(2.0, 0.38);
    profile.lineTo(1.98, 1.05);
    profile.lineTo(0.85, 1.12);
    profile.lineTo(0.65, 1.75);
    profile.lineTo(-1.55, 1.75);
    profile.lineTo(-1.95, 1.15);
    profile.closePath();
    const jeepGeo = new THREE.ExtrudeGeometry(profile, {
      depth: 1.9,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    jeepGeo.translate(0, 0, -0.95);
    const chassis = new THREE.Mesh(jeepGeo, bodyMat);
    chassis.rotation.y = -Math.PI / 2;

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.5, 0.08), glassMat);
    windshield.position.set(0, 1.44, 0.72);
    const hlL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 12), headMat);
    hlL.rotation.x = Math.PI / 2;
    hlL.position.set(-0.68, 0.85, 2.02);
    const hlR = hlL.clone();
    hlR.position.x = 0.68;
    const spareTire = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.11, 8, 16), tireMat);
    spareTire.position.set(0, 1.05, -2.02);
    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.06), tailMat);
    tlL.position.set(-0.72, 0.92, -2.0);
    const tlR = tlL.clone();
    tlR.position.x = 0.72;
    group.add(chassis, windshield, hlL, hlR, spareTire, tlL, tlR);
    addWheel(-1.05, 0.45, 1.32, 0.45, 0.16);
    addWheel(1.05, 0.45, 1.32, 0.45, 0.16);
    addWheel(-1.05, 0.45, -1.32, 0.45, 0.16);
    addWheel(1.05, 0.45, -1.32, 0.45, 0.16);
  }

  group.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return { group, wheels };
}

function addDiagonalStrut(
  group: THREE.Group,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
) {
  const dist = p1.distanceTo(p2);
  const strut = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, dist, 6), mat);
  strut.position.copy(p1).lerp(p2, 0.5);
  strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p2.clone().sub(p1).normalize());
  group.add(strut);
}

export function createBuildingGroup(
  style: 'house' | 'warehouse' | 'container' | 'watchtower' | 'oil_tank' | 'crane' | 'rig',
  mapId: MapId,
): { group: THREE.Group; colliderHalf: [number, number, number] } {
  const group = new THREE.Group();
  const wallColor =
    mapId === 'desert_registan' || mapId === 'angangach'
      ? 0xc8a477
      : mapId === 'land_of_survival'
      ? 0x64748b
      : 0x9ca3af;

  const wallMat = new THREE.MeshStandardMaterial({
    map: getStuccoTexture(wallColor),
    roughness: 0.88,
    metalness: 0.04,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: getCorrugatedTexture(0x3f4956),
    roughness: 0.55,
    metalness: 0.42,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.36,
    metalness: 0.84,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: getWoodCrateTexture(),
    roughness: 0.85,
  });
  const windowGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x162638,
    emissive: new THREE.Color(0xffa94d),
    emissiveIntensity: 0,
    roughness: 0.08,
    metalness: 0.82,
    clearcoat: 1.0,
  });
  windowGlassMat.userData = { isNightWindow: true };
  const concreteMat = new THREE.MeshStandardMaterial({
    map: getStuccoTexture(0x6b7280),
    roughness: 0.9,
  });

  if (style === 'house') {
    const w = 9;
    const d = 8;
    const h = 4.2;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.38, d + 0.4), concreteMat);
    plinth.position.y = 0.19;
    const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.4), wallMat);
    back.position.set(0, h / 2, -d / 2 + 0.2);
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.4, h, d), wallMat);
    left.position.set(-w / 2 + 0.2, h / 2, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.4, h, d), wallMat);
    right.position.set(w / 2 - 0.2, h / 2, 0);
    const frontL = new THREE.Mesh(new THREE.BoxGeometry(3.2, h, 0.4), wallMat);
    frontL.position.set(-w / 2 + 1.6, h / 2, d / 2 - 0.2);
    const frontR = new THREE.Mesh(new THREE.BoxGeometry(3.2, h, 0.4), wallMat);
    frontR.position.set(w / 2 - 1.6, h / 2, d / 2 - 0.2);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 0.4), wallMat);
    lintel.position.set(0, h - 0.55, d / 2 - 0.2);

    // Framed windows on left, right, and back walls
    const addWindow = (wx: number, wy: number, wz: number, rotY = 0) => {
      const wf = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.25, 0.16), steelMat);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 0.2), windowGlassMat);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.3), concreteMat);
      sill.position.y = -0.64;
      wf.add(frame, pane, sill);
      wf.position.set(wx, wy, wz);
      wf.rotation.y = rotY;
      group.add(wf);
    };
    addWindow(-w / 2 + 0.06, 2.3, 0, Math.PI / 2);
    addWindow(w / 2 - 0.06, 2.3, 0, Math.PI / 2);
    addWindow(-2.2, 2.3, -d / 2 + 0.06, 0);
    addWindow(2.2, 2.3, -d / 2 + 0.06, 0);

    // Overhanging gable roof (beveled ExtrudeGeometry)
    const gable = new THREE.Shape();
    gable.moveTo(-w / 2 - 0.5, 0);
    gable.lineTo(w / 2 + 0.5, 0);
    gable.lineTo(0, 1.9);
    gable.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(gable, {
      depth: d + 0.9,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
    });
    roofGeo.translate(0, 0, -(d + 0.9) / 2);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = h;

    // Rooftop AC vent
    const ac = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 0.9), steelMat);
    ac.position.set(2.0, h + 1.0, -1.0);

    group.add(plinth, back, left, right, frontL, frontR, lintel, roof, ac);
    group.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    return { group, colliderHalf: [w / 2, h / 2, d / 2] };
  }

  if (style === 'warehouse') {
    const w = 14;
    const d = 12;
    const h = 5.6;
    const corrWall = new THREE.MeshStandardMaterial({
      map: getCorrugatedTexture(wallColor),
      roughness: 0.58,
      metalness: 0.4,
    });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.35, d + 0.8), concreteMat);
    floor.position.y = 0.17;
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.45, h, d), corrWall);
    left.position.set(-w / 2 + 0.22, h / 2, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.45, h, d), corrWall);
    right.position.set(w / 2 - 0.22, h / 2, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.45), corrWall);
    back.position.set(0, h / 2, -d / 2 + 0.22);

    // Structural steel pilasters
    for (let z = -d / 2 + 1; z <= d / 2 - 1; z += 3.5) {
      const colL = new THREE.Mesh(new THREE.BoxGeometry(0.55, h, 0.35), steelMat);
      colL.position.set(-w / 2 + 0.22, h / 2, z);
      const colR = colL.clone();
      colR.position.x = w / 2 - 0.22;
      group.add(colL, colR);
    }

    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(w / 2 + 0.45, w / 2 + 0.45, d + 0.6, 20, 1, false, 0, Math.PI),
      roofMat,
    );
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.scale.set(1, 0.35, 1);
    roof.position.y = h;
    group.add(floor, left, right, back, roof);
    group.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    return { group, colliderHalf: [w / 2, h / 2, d / 2] };
  }

  if (style === 'container') {
    const colors = [0xb91c1c, 0x1d4ed8, 0x15803d, 0xc2410c];
    const colHex = colors[Math.floor(Math.random() * colors.length)];
    const cMat = new THREE.MeshStandardMaterial({
      map: getCorrugatedTexture(colHex),
      roughness: 0.46,
      metalness: 0.52,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.15, 2.95, 7.5), cMat);
    box.position.y = 1.48;
    // Corner castings & vertical door bars
    const frameMat = new THREE.MeshStandardMaterial({ color: colHex, roughness: 0.4, metalness: 0.65 });
    [
      [-1.55, -3.72],
      [1.55, -3.72],
      [-1.55, 3.72],
      [1.55, 3.72],
    ].forEach(([cx, cz]) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.05, 0.18), frameMat);
      post.position.set(cx, 1.52, cz);
      group.add(post);
    });
    [-0.5, 0.5].forEach((bx) => {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.75, 6), steelMat);
      bar.position.set(bx, 1.48, 3.78);
      group.add(bar);
    });
    group.add(box);
    group.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    return { group, colliderHalf: [1.6, 1.5, 3.8] };
  }

  if (style === 'watchtower') {
    const legsPos = [
      [-1.55, -1.55],
      [1.55, -1.55],
      [-1.55, 1.55],
      [1.55, 1.55],
    ];
    legsPos.forEach(([lx, lz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5.8, 8), steelMat);
      post.position.set(lx * 0.85, 2.85, lz * 0.85);
      post.rotation.z = lx > 0 ? 0.05 : -0.05;
      post.rotation.x = lz > 0 ? -0.05 : 0.05;
      group.add(post);
    });
    // Real open diagonal X-bracing struts between tower legs
    const levels = [0.2, 2.0, 3.8, 5.4];
    for (let lv = 0; lv < levels.length - 1; lv++) {
      const y0 = levels[lv];
      const y1 = levels[lv + 1];
      const s0 = 1.45 - lv * 0.09;
      const s1 = 1.45 - (lv + 1) * 0.09;
      // 4 faces X-braces + horizontal rings
      const corners0 = [
        new THREE.Vector3(-s0, y0, -s0),
        new THREE.Vector3(s0, y0, -s0),
        new THREE.Vector3(s0, y0, s0),
        new THREE.Vector3(-s0, y0, s0),
      ];
      const corners1 = [
        new THREE.Vector3(-s1, y1, -s1),
        new THREE.Vector3(s1, y1, -s1),
        new THREE.Vector3(s1, y1, s1),
        new THREE.Vector3(-s1, y1, s1),
      ];
      for (let f = 0; f < 4; f++) {
        const nf = (f + 1) % 4;
        addDiagonalStrut(group, corners0[f], corners1[nf], 0.04, steelMat);
        addDiagonalStrut(group, corners0[nf], corners1[f], 0.04, steelMat);
        addDiagonalStrut(group, corners1[f], corners1[nf], 0.045, steelMat);
      }
    }

    // Timber/steel deck + safety railings
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.22, 3.9), woodMat);
    deck.position.y = 5.45;
    group.add(deck);
    [
      [-1.85, -1.85],
      [1.85, -1.85],
      [1.85, 1.85],
      [-1.85, 1.85],
    ].forEach(([rx, rz], idx, arr) => {
      const rp = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 6), steelMat);
      rp.position.set(rx, 6.0, rz);
      group.add(rp);
      const next = arr[(idx + 1) % 4];
      addDiagonalStrut(group, new THREE.Vector3(rx, 6.45, rz), new THREE.Vector3(next[0], 6.45, next[1]), 0.035, steelMat);
    });

    // Windowed lookout cabin
    const cabinBase = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.95, 2.7), wallMat);
    cabinBase.position.y = 6.0;
    const cabinGlass = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.85, 2.55), windowGlassMat);
    cabinGlass.position.y = 6.85;
    [
      [-1.25, -1.25],
      [1.25, -1.25],
      [1.25, 1.25],
      [-1.25, 1.25],
    ].forEach(([px, pz]) => {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.05, 0.22), steelMat);
      mullion.position.set(px, 6.85, pz);
      group.add(mullion);
    });
    const topRoof = new THREE.Mesh(new THREE.ConeGeometry(2.7, 1.05, 4), roofMat);
    topRoof.rotation.y = Math.PI / 4;
    topRoof.position.y = 7.9;
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 1.8, 6), steelMat);
    antenna.position.set(0.9, 8.6, -0.6);

    group.add(cabinBase, cabinGlass, topRoof, antenna);
    group.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    return { group, colliderHalf: [1.9, 3.8, 1.9] };
  }

  if (style === 'oil_tank') {
    const tankMat = new THREE.MeshStandardMaterial({
      map: getCorrugatedTexture(0x64748b),
      roughness: 0.44,
      metalness: 0.72,
    });
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 6.2, 24), tankMat);
    tank.position.y = 3.1;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4.2, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), roofMat);
    dome.scale.y = 0.28;
    dome.position.y = 6.2;
    [1.6, 3.6, 5.6].forEach((ry) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.24, 0.07, 6, 28), steelMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ry;
      group.add(ring);
    });
    // Vertical service ladder
    [-0.25, 0.25].forEach((lx) => {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 6.6, 6), steelMat);
      rail.position.set(lx, 3.3, 4.35);
      group.add(rail);
    });
    group.add(tank, dome);
    group.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    return { group, colliderHalf: [4.2, 3.2, 4.2] };
  }

  if (style === 'crane') {
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.42, metalness: 0.65 });
    // Open truss mast
    [
      [-0.55, -0.55],
      [0.55, -0.55],
      [0.55, 0.55],
      [-0.55, 0.55],
    ].forEach(([cx, cz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 18, 6), craneMat);
      post.position.set(cx, 9, cz);
      group.add(post);
    });
    for (let y = 0.5; y < 17.5; y += 2.2) {
      addDiagonalStrut(group, new THREE.Vector3(-0.55, y, 0.55), new THREE.Vector3(0.55, y + 2.2, 0.55), 0.045, craneMat);
      addDiagonalStrut(group, new THREE.Vector3(0.55, y, -0.55), new THREE.Vector3(-0.55, y + 2.2, -0.55), 0.045, craneMat);
    }
    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 18), craneMat);
    boom.position.set(0, 17.5, 4);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.0, 2.5), steelMat);
    cab.position.set(0, 15.8, -1.2);
    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.1, 0.1), windowGlassMat);
    cabGlass.position.set(0, 16.0, 0.08);
    group.add(boom, cab, cabGlass);
    group.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    return { group, colliderHalf: [1.4, 9, 1.4] };
  }

  // Oil drilling rig derrick
  const base = new THREE.Mesh(new THREE.BoxGeometry(6, 0.65, 6), concreteMat);
  base.position.y = 0.32;
  [
    [-2.4, -2.4],
    [2.4, -2.4],
    [2.4, 2.4],
    [-2.4, 2.4],
  ].forEach(([rx, rz]) => {
    addDiagonalStrut(group, new THREE.Vector3(rx, 0.65, rz), new THREE.Vector3(rx * 0.25, 15.2, rz * 0.25), 0.12, steelMat);
  });
  for (let lv = 0; lv < 5; lv++) {
    const y0 = 0.7 + lv * 2.9;
    const y1 = y0 + 2.9;
    const s0 = 2.4 * (1 - lv * 0.15);
    const s1 = 2.4 * (1 - (lv + 1) * 0.15);
    addDiagonalStrut(group, new THREE.Vector3(-s0, y0, s0), new THREE.Vector3(s1, y1, s1), 0.05, steelMat);
    addDiagonalStrut(group, new THREE.Vector3(s0, y0, -s0), new THREE.Vector3(-s1, y1, -s1), 0.05, steelMat);
  }
  const crown = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 1.6), steelMat);
  crown.position.y = 15.4;
  group.add(base, crown);
  group.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return { group, colliderHalf: [2.8, 7.5, 2.8] };
}

export function createLootMesh(item: LootItem): THREE.Group {
  const g = new THREE.Group();

  // Subtle tactical drop ring on the ground
  const ringColor =
    item.kind === 'weapon'
      ? 0xf59e0b
      : item.kind === 'medkit' || item.kind === 'bandage'
      ? 0x22c55e
      : item.kind === 'armor' || item.kind === 'helmet'
      ? 0x38bdf8
      : item.kind === 'teddy'
      ? 0xfacc15
      : 0xcbd5e1;

  const pad = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.42, 20),
    new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.42, side: THREE.DoubleSide }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.03;
  g.add(pad);

  if (item.kind === 'weapon' && item.weaponId) {
    const wMesh = createWeaponMesh(item.weaponId);
    wMesh.rotation.z = Math.PI / 2;
    wMesh.rotation.x = 0.12;
    wMesh.position.set(0, 0.2, -0.15);
    wMesh.scale.setScalar(1.1);
    g.add(wMesh);
    return g;
  }

  if (item.kind === 'medkit' || item.kind === 'bandage') {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.16, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 }),
    );
    box.position.y = 0.14;
    const crossMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.06), crossMat);
    c1.position.y = 0.23;
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.18), crossMat);
    c2.position.y = 0.23;
    g.add(box, c1, c2);
    return g;
  }

  if (item.kind === 'helmet') {
    const lvColor = item.level === 3 ? 0x1e293b : item.level === 2 ? 0x365314 : 0x475569;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
      new THREE.MeshStandardMaterial({ color: lvColor, roughness: 0.4, metalness: 0.55 }),
    );
    dome.position.y = 0.16;
    g.add(dome);
    return g;
  }

  if (item.kind === 'armor') {
    const lvColor = item.level === 3 ? 0x1e293b : item.level === 2 ? 0x3f6212 : 0x64748b;
    const vest = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.22, 0.36, 12),
      new THREE.MeshStandardMaterial({ color: lvColor, roughness: 0.72, metalness: 0.15 }),
    );
    vest.scale.set(1.1, 1, 0.65);
    vest.position.y = 0.22;
    g.add(vest);
    return g;
  }

  if (item.kind === 'teddy') {
    const bearMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.75 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), bearMat);
    body.position.y = 0.2;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), bearMat);
    head.position.y = 0.42;
    const earL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), bearMat);
    earL.position.set(-0.11, 0.53, 0);
    const earR = earL.clone();
    earR.position.x = 0.11;
    g.add(body, head, earL, earR);
    return g;
  }

  if (item.kind === 'throwable') {
    const nade = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.5, metalness: 0.4 }),
    );
    nade.scale.set(0.9, 1.2, 0.9);
    nade.position.y = 0.18;
    g.add(nade);
    return g;
  }

  // Ammo / Brick Wall Kit / Energy
  const tinColor = item.kind === 'wall_kit' ? 0x9a3412 : 0x3f6212;
  const tin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.22, 0.24, 10),
    new THREE.MeshStandardMaterial({ color: tinColor, roughness: 0.55, metalness: 0.45 }),
  );
  tin.position.y = 0.15;
  g.add(tin);
  return g;
}

export function createAirdropCrate(): THREE.Group {
  const g = new THREE.Group();
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 1.3, 1.5),
    new THREE.MeshStandardMaterial({
      map: getCorrugatedTexture(0xb91c1c),
      roughness: 0.48,
      metalness: 0.42,
    }),
  );
  crate.position.y = 0.65;
  const lid = new THREE.Mesh(
    new THREE.BoxGeometry(1.62, 0.22, 1.62),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.5 }),
  );
  lid.position.y = 1.36;
  const smoke = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.85, 20, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  smoke.position.y = 11;
  g.add(crate, lid, smoke);
  return g;
}

export function createDeathCrateMesh(): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    map: getWoodCrateTexture(),
    roughness: 0.85,
    metalness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3f2e1d, roughness: 0.75 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.52, 0.56), woodMat);
  box.position.y = 0.26;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.09, 0.62), trimMat);
  lid.position.y = 0.54;
  g.add(box, lid);
  g.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return g;
}

export function createRoadsidePropGroup(
  kind: 'sandbag_bunker' | 'checkpoint' | 'supply_camp' | 'wreck' | 'streetlamp',
  mapId: MapId,
): { group: THREE.Group; colliderHalf: [number, number, number] | null } {
  const group = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({
    map: getStuccoTexture(0x6b7280),
    roughness: 0.9,
  });
  const burlapMat = new THREE.MeshStandardMaterial({
    map: getBurlapTexture(),
    roughness: 0.92,
  });
  const crateMat = new THREE.MeshStandardMaterial({
    map: getWoodCrateTexture(),
    roughness: 0.84,
  });
  const rustMat = new THREE.MeshStandardMaterial({
    map: getCorrugatedTexture(0x7c3a21),
    roughness: 0.58,
    metalness: 0.52,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.4,
    metalness: 0.78,
  });

  if (kind === 'sandbag_bunker') {
    for (let row = 0; row < 3; row++) {
      for (let col = -2; col <= 2; col++) {
        const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.65, 5, 8), burlapMat);
        bag.rotation.z = Math.PI / 2;
        bag.rotation.y = col * 0.22;
        bag.position.set(col * 0.75, 0.2 + row * 0.34, -Math.abs(col) * 0.26);
        group.add(bag);
      }
    }
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.95), crateMat);
    crate.position.set(1.4, 0.43, -0.9);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.0, 14), rustMat);
    drum.position.set(-1.5, 0.5, -0.8);
    group.add(crate, drum);
    group.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    return { group, colliderHalf: [2.1, 0.65, 0.95] };
  }

  if (kind === 'checkpoint') {
    const barrierL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.05, 0.55), concreteMat);
    barrierL.position.set(-2.3, 0.52, 0);
    const barrierR = barrierL.clone();
    barrierR.position.set(2.3, 0.52, 0);
    const booth = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 2.7, 2.2),
      new THREE.MeshStandardMaterial({
        map: getStuccoTexture(mapId === 'desert_registan' ? 0xc8a477 : 0x94a3b8),
        roughness: 0.86,
      }),
    );
    booth.position.set(-3.2, 1.35, -2.4);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 2.6), steelMat);
    roof.position.set(-3.2, 2.8, -2.4);
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 3.4, 8),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 }),
    );
    stripe.rotation.z = Math.PI / 2 + 0.14;
    stripe.position.set(0, 1.25, 0);
    group.add(barrierL, barrierR, booth, roof, stripe);
    group.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    return { group, colliderHalf: [1.5, 1.4, 1.5] };
  }

  if (kind === 'supply_camp') {
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 1.3), crateMat);
    c1.position.set(-0.7, 0.55, 0);
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.9, 1.0), crateMat);
    c2.position.set(0.65, 0.45, 0.3);
    c2.rotation.y = 0.4;
    const c3 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.75, 0.8), crateMat);
    c3.position.set(-0.6, 1.45, 0.05);
    c3.rotation.y = -0.25;
    const barrelA = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.05, 14), rustMat);
    barrelA.position.set(1.5, 0.52, -0.5);
    const barrelB = barrelA.clone();
    barrelB.position.set(1.85, 0.52, 0.35);
    // Olive awning poles + tarp
    for (const [px, pz] of [[-1.6, -1.3], [2.1, -1.3], [-1.6, 1.3], [2.1, 1.3]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 6), steelMat);
      pole.position.set(px, 1.35, pz);
      group.add(pole);
    }
    const tarp = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 0.1, 2.9),
      new THREE.MeshStandardMaterial({ color: 0x4d5d43, roughness: 0.88 }),
    );
    tarp.position.set(0.25, 2.68, 0);
    tarp.rotation.z = 0.06;
    group.add(c1, c2, c3, barrelA, barrelB, tarp);
    group.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    return { group, colliderHalf: [1.8, 0.9, 1.2] };
  }

  if (kind === 'wreck') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.75, 4.1), rustMat);
    body.position.y = 0.55;
    body.rotation.z = 0.08;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.65, 2.0), rustMat);
    cabin.position.set(0, 1.15, -0.2);
    cabin.rotation.z = 0.08;
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
    for (const [wx, wz] of [[-1.0, 1.25], [1.0, 1.25], [-1.0, -1.25], [1.0, -1.25]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12), wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.36, wz);
      group.add(w);
    }
    group.add(body, cabin);
    group.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    return { group, colliderHalf: [1.2, 0.9, 2.1] };
  }

  // Streetlamp pole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 5.2, 8), steelMat);
  pole.position.y = 2.6;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.35, 6), steelMat);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(0.6, 5.05, 0);
  const lampHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
  );
  lampHead.scale.set(1.2, 0.6, 0.9);
  lampHead.position.set(1.2, 4.98, 0);
  group.add(pole, arm, lampHead);
  group.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) c.castShadow = true;
  });
  return { group, colliderHalf: null };
}
