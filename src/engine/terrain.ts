import * as THREE from 'three';
import { SHARED_BR_POIS } from '../data/gameData';
import { MapId } from '../types/game';

export const WATER_LEVEL = -1.6;

/**
 * Deterministic terrain height at (x, z) for each of the 4 battle royale maps.
 * POIs and roads are flattened slightly so buildings sit cleanly on ground.
 */
export function groundHeightAt(mapId: MapId, x: number, z: number): number {
  const distCenter = Math.sqrt(x * x + z * z);

  // Island edge falloff into ocean around 400m
  const edgeFalloff = distCenter > 375 ? Math.max(-5.5, -(distCenter - 375) * 0.16) : 0;

  // Multi-frequency organic hills & ridges
  const n1 = Math.sin(x * 0.015) * Math.cos(z * 0.015);
  const n2 = Math.sin(x * 0.042 + 1.3) * Math.sin(z * 0.038 - 0.7);
  const n3 = Math.cos((x + z) * 0.009);
  const n4 = Math.sin(x * 0.095 - 0.4) * Math.cos(z * 0.088 + 1.1) * 0.45;

  let h = 0;
  if (mapId === 'registan_green') {
    h = n1 * 7.5 + n2 * 2.4 + n3 * 4.2 + n4 + 2.0;
  } else if (mapId === 'desert_registan') {
    h = n1 * 4.5 + n2 * 1.8 + n4 * 0.8 + 1.6;
    // Iconic central-west sandstone mesa
    const mesaDist = Math.hypot(x + 150, z + 110);
    if (mesaDist < 72) {
      const t = Math.max(0, 1 - mesaDist / 72);
      h += Math.min(18, t * 28);
    }
    // Canyon ridge east
    const ridge = Math.exp(-Math.pow((x - 210) / 48, 2)) * 9;
    h += ridge;
  } else if (mapId === 'land_of_survival') {
    // Flatter coastal industrial rail yard with gentle perimeter hills
    h = n1 * 2.2 + n2 * 0.9 + n4 * 0.4 + 1.2;
    if (x > 260) h -= (x - 260) * 0.05; // Coastal harbor drop
  } else {
    // Angangach: dune waves + flat central highway corridor
    const highwayDist = Math.abs(x - z * 0.35);
    const duneWeight = Math.min(1, Math.max(0, (highwayDist - 18) / 40));
    h = (n1 * 5.2 + n2 * 2.2 + n4 + 1.4) * duneWeight + 1.2;
  }

  // Smoothly flatten near POI compounds so buildings & loot don't float
  for (let i = 0; i < SHARED_BR_POIS.length; i++) {
    const poi = SHARED_BR_POIS[i];
    const d = Math.hypot(x - poi.x, z - poi.z);
    if (d < poi.radius * 0.85) {
      const flatten = 1 - d / (poi.radius * 0.85);
      const targetH = Math.max(0.8, h * 0.25 + 1.1);
      h = h * (1 - flatten * 0.82) + targetH * (flatten * 0.82);
    }
  }

  return h + edgeFalloff;
}

export interface TerrainNormal {
  nx: number;
  ny: number;
  nz: number;
}

/**
 * Deterministic unit surface normal at (x, z) via central finite differences.
 */
export function groundNormalAt(mapId: MapId, x: number, z: number, eps = 0.28): TerrainNormal {
  const inv2Eps = 1 / (2 * eps);
  const dhdx = (groundHeightAt(mapId, x + eps, z) - groundHeightAt(mapId, x - eps, z)) * inv2Eps;
  const dhdz = (groundHeightAt(mapId, x, z + eps) - groundHeightAt(mapId, x, z - eps)) * inv2Eps;
  const nx = -dhdx;
  const ny = 1;
  const nz = -dhdz;
  const invLen = 1 / Math.hypot(nx, ny, nz);
  return {
    nx: nx * invLen,
    ny: ny * invLen,
    nz: nz * invLen,
  };
}

export function isOnRoad(mapId: MapId, x: number, z: number): boolean {
  if (mapId === 'angangach') {
    return Math.abs(x - z * 0.35) < 9.5;
  }
  const r = Math.hypot(x, z);
  if (Math.abs(r - 195) < 7.5) return true;
  if (Math.abs(x - 10) < 6.5 && Math.abs(z) < 320) return true;
  if (Math.abs(z + 25) < 6.5 && Math.abs(x) < 320) return true;
  return false;
}

export function surfaceTypeAt(
  mapId: MapId,
  x: number,
  z: number,
): 'sand' | 'grass' | 'metal' | 'water' {
  if (groundHeightAt(mapId, x, z) <= WATER_LEVEL + 0.15) return 'water';
  if (isOnRoad(mapId, x, z)) return 'metal';
  if (mapId === 'registan_green') return 'grass';
  if (mapId === 'land_of_survival') return 'metal';
  return 'sand';
}

// Fast tileable 2D value noise for smooth organic terrain surfaces (zero pixel squares)
function tileNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x) % period;
  const y0 = Math.floor(y) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const hash = (ix: number, iy: number) => {
    const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };

  const n00 = hash(x0, y0);
  const n10 = hash(x1, y0);
  const n01 = hash(x0, y1);
  const n11 = hash(x1, y1);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

export function createProceduralTerrainTextures(
  mapId: MapId,
  renderer: THREE.WebGLRenderer,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);

  // Rich organic base & accent RGB per biome (calibrated to avoid noon glare)
  const [rA, gA, bA, rB, gB, bB] =
    mapId === 'registan_green'
      ? [56, 94, 42, 98, 110, 60] // lush meadow grass + earthy soil
      : mapId === 'desert_registan'
      ? [186, 144, 94, 140, 98, 58] // warm natural desert sand + sandstone grit
      : mapId === 'land_of_survival'
      ? [78, 86, 94, 106, 94, 78] // weathered gravel + industrial dirt
      : [194, 148, 96, 152, 106, 62]; // warm dune sand + wind-rippled ochre

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Smooth multi-octave FBM + fine mineral pebble grit
      const fbm =
        tileNoise(u, v, 4, 1) * 0.44 +
        tileNoise(u, v, 8, 2) * 0.24 +
        tileNoise(u, v, 16, 3) * 0.16 +
        tileNoise(u, v, 32, 4) * 0.1 +
        tileNoise(u, v, 64, 7) * 0.06;

      // Fine micro-grain speckle for close-up ground crispness
      const grain = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) * 0.06 - 0.03;

      // Subtle wind ripples in deserts or grass blade grain in green map
      const ripple =
        mapId === 'registan_green'
          ? Math.sin((u * 22 + fbm * 2.8) * Math.PI * 2) * 0.09
          : Math.sin((u * 7 + v * 3.5 + fbm * 2.1) * Math.PI * 2) * 0.15;

      const t = Math.min(1, Math.max(0, fbm + ripple + grain));
      const idx = (y * size + x) * 4;
      cImg.data[idx] = Math.round(rA + (rB - rA) * t);
      cImg.data[idx + 1] = Math.round(gA + (gB - gA) * t);
      cImg.data[idx + 2] = Math.round(bA + (bB - bA) * t);
      cImg.data[idx + 3] = 255;

      const bumpVal = Math.round(Math.min(255, Math.max(0, (t * 0.85 + grain * 1.6 + 0.08) * 255)));
      bImg.data[idx] = bumpVal;
      bImg.data[idx + 1] = bumpVal;
      bImg.data[idx + 2] = bumpVal;
      bImg.data[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(42, 42);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(42, 42);
  bumpMap.anisotropy = maxAniso;

  return { map, bumpMap };
}

export function createBrickTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#9ca3af'; // mortar
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const bh = 256 / rows;
  const bw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const shade = ((r * 7 + c * 13) & 15) - 8;
      ctx.fillStyle = `rgb(${150 + shade}, ${76 + Math.floor(shade * 0.6)}, ${56 + Math.floor(shade * 0.4)})`;
      ctx.fillRect(c * bw + offset + 2, r * bh + 2, bw - 4, bh - 4);
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(c * bw + offset + 2, r * bh + bh - 5, bw - 4, 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

export function createWaterNormalTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const w1 = Math.sin((u * 6 + v * 2) * Math.PI * 2) * 0.5;
      const w2 = Math.cos((u * 3 - v * 7) * Math.PI * 2) * 0.5;
      const nx = Math.round(128 + (w1 + tileNoise(u, v, 8, 5) * 0.4 - 0.2) * 55);
      const ny = Math.round(128 + (w2 + tileNoise(u, v, 8, 9) * 0.4 - 0.2) * 55);
      const idx = (y * size + x) * 4;
      img.data[idx] = nx;
      img.data[idx + 1] = ny;
      img.data[idx + 2] = 240;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(42, 42);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

export function buildTerrainMesh(
  mapId: MapId,
  worldSize: number,
  renderer: THREE.WebGLRenderer,
): THREE.Mesh {
  const segs = 160;
  const geom = new THREE.PlaneGeometry(worldSize + 240, worldSize + 240, segs, segs);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cTmp = new THREE.Color();
  const cRock = new THREE.Color(mapId === 'registan_green' ? 0x565a50 : 0x8d6343);
  const cRoad = new THREE.Color(0x31363d);
  const cRoadLine = new THREE.Color(0xd4a938);
  const cShore = new THREE.Color(0xcab286);
  const cBase = new THREE.Color(0xffffff);

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    const vy = groundHeightAt(mapId, vx, vz);
    pos.setY(i, vy);

    // Slope estimation for natural cliff/mesa rock exposure
    const hR = groundHeightAt(mapId, vx + 3, vz);
    const hL = groundHeightAt(mapId, vx - 3, vz);
    const hD = groundHeightAt(mapId, vx, vz + 3);
    const hU = groundHeightAt(mapId, vx, vz - 3);
    const slope = Math.hypot(hR - hL, hD - hU) / 6;

    if (vy <= WATER_LEVEL + 0.7) {
      cTmp.copy(cShore);
    } else if (isOnRoad(mapId, vx, vz)) {
      // Subtle dashed yellow highway centerline
      const isCenterStrip =
        (mapId === 'angangach' && Math.abs(vx - vz * 0.35) < 1.3 && Math.sin(vz * 0.35) > 0.2) ||
        (Math.abs(vx - 10) < 1.1 && Math.abs(vz) < 320 && Math.sin(vz * 0.4) > 0.15) ||
        (Math.abs(vz + 25) < 1.1 && Math.abs(vx) < 320 && Math.sin(vx * 0.4) > 0.15);
      cTmp.copy(isCenterStrip ? cRoadLine : cRoad);
    } else if (slope > 0.3 || vy > 10.5) {
      const rockMix = Math.min(1, Math.max(0, (slope - 0.24) * 2.3 + (vy > 10.5 ? 0.55 : 0)));
      cTmp.copy(cBase).lerp(cRock, rockMix);
    } else {
      cTmp.copy(cBase);
    }
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();

  const { map, bumpMap } = createProceduralTerrainTextures(mapId, renderer);
  const mat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: 0.65,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = true;
  return mesh;
}
