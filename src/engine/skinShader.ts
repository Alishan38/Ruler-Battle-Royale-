import * as THREE from 'three';

export interface SkinShaderOptions {
  skinColor: number | string;
  isHead: boolean;
  isLip?: boolean;
  map?: THREE.Texture | null;
  poreScale?: number;
  poreStrength?: number;
  subsurfaceStrength?: number;
  translucencyStrength?: number;
  translucencyPower?: number;
  roughness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  sheenRoughness?: number;
}

export interface SkinSSSUniforms {
  uSubsurfaceMap: { value: THREE.Texture };
  uPoreDetailMap: { value: THREE.Texture };
  uPoreScale: { value: number };
  uPoreStrength: { value: number };
  uScatterColor: { value: THREE.Color };
  uScatterRadius: { value: THREE.Vector3 };
  uSubsurfaceStrength: { value: number };
  uTranslucencyStrength: { value: number };
  uTranslucencyPower: { value: number };
}

let _skinPoreDetailTex: THREE.DataTexture | null = null;
let _headSubsurfaceTex: THREE.DataTexture | null = null;
let _bodySubsurfaceTex: THREE.DataTexture | null = null;
let _headNormalTex: THREE.DataTexture | null = null;
let _bodyNormalTex: THREE.DataTexture | null = null;
let _headRoughnessTex: THREE.DataTexture | null = null;
let _bodyRoughnessTex: THREE.DataTexture | null = null;

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function hash2DPair(cx: number, cy: number, seed: number): [number, number] {
  const h1 = hash2D(cx * 1.13 + seed * 17.3, cy * 1.79 + seed * 31.7);
  const h2 = hash2D(cx * 2.41 + seed * 43.1, cy * 1.37 + seed * 59.9);
  return [h1, h2];
}

function configureLinearSkinDataTex(tex: THREE.DataTexture, wrap: THREE.Wrapping): THREE.DataTexture {
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Compute tileable multi-octave Voronoi cellular pore distance (0 at pore center -> 1 between pores)
 * with toroidal wrap across [0..gridSize).
 */
function sampleToroidalVoronoi(u: number, v: number, gridSize: number, seed: number): { d1: number; d2: number; cellRand: number } {
  const gx = u * gridSize;
  const gy = v * gridSize;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;

  let d1 = 99.0;
  let d2 = 99.0;
  let cellRand = 0.5;

  for (let oy = -1; oy <= 1; oy++) {
    const cy = ((iy + oy) % gridSize + gridSize) % gridSize;
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ((ix + ox) % gridSize + gridSize) % gridSize;
      const [jx, jy] = hash2DPair(cx, cy, seed);
      const px = ox + 0.16 + jx * 0.68 - fx;
      const py = oy + 0.16 + jy * 0.68 - fy;
      const distSq = px * px + py * py;
      if (distSq < d1) {
        d2 = d1;
        d1 = distSq;
        cellRand = hash2D(cx + seed * 7.1, cy + seed * 13.7);
      } else if (distSq < d2) {
        d2 = distSq;
      }
    }
  }

  return { d1: Math.sqrt(d1), d2: Math.sqrt(d2), cellRand };
}

/**
 * 512x512 linear tileable dermal pore detail map (NoColorSpace):
 * - R, G: Tangent-space X, Y micro-pore & Langer cleavage-line normal
 * - B: Pore cavity micro-AO (0.68..1.0)
 * - A: Micro-roughness variation (0.36..0.88)
 */
export function getSkinPoreDetailTexture(): THREE.DataTexture {
  if (_skinPoreDetailTex) return _skinPoreDetailTex;
  const size = 512;
  const height = new Float32Array(size * size);
  const cavity = new Float32Array(size * size);
  const microRough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const tauV = v * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const tauU = u * Math.PI * 2;

      // Primary sebaceous pores (jittered 28x28 Voronoi) + fine follicular dimples (56x56 Voronoi)
      const p1 = sampleToroidalVoronoi(u, v, 28, 1.0);
      const p2 = sampleToroidalVoronoi(u, v, 56, 4.7);

      const poreRadius1 = 0.24 + p1.cellRand * 0.14;
      const pit1 = p1.d1 < poreRadius1 ? Math.pow(1.0 - p1.d1 / poreRadius1, 1.8) * (0.65 + 0.35 * p1.cellRand) : 0.0;

      const poreRadius2 = 0.26;
      const pit2 = p2.d1 < poreRadius2 ? Math.pow(1.0 - p2.d1 / poreRadius2, 2.0) * 0.42 : 0.0;

      // Criss-crossing Langer dermal cleavage lines (seamless periodic wavelets)
      const ridgeDiff = p1.d2 - p1.d1;
      const microCrease = Math.exp(-ridgeDiff * ridgeDiff * 42.0) * 0.18;
      const langerA = Math.sin(tauU * 14.0 + tauV * 9.0 + Math.sin(tauV * 6.0) * 0.8) * 0.09;
      const langerB = Math.sin(tauU * -11.0 + tauV * 15.0 + Math.cos(tauU * 5.0) * 0.7) * 0.08;
      const fineGrain = (hash2D(x * 1.17, y * 1.91) - 0.5) * 0.14;

      const idx = y * size + x;
      const totalPit = Math.min(1.0, pit1 + pit2 * 0.65);
      height[idx] = -totalPit * 0.95 - microCrease + langerA + langerB + fineGrain;
      cavity[idx] = THREE.MathUtils.clamp(1.0 - totalPit * 0.34 - microCrease * 0.35, 0.66, 1.0);
      microRough[idx] = THREE.MathUtils.clamp(0.48 + totalPit * 0.34 + microCrease * 0.24 - (langerA + langerB) * 0.25, 0.36, 0.88);
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = 1.35;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const idx = y * size + x;
      const pIdx = idx * 4;
      data[pIdx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[pIdx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[pIdx + 2] = Math.round(cavity[idx] * 255);
      data[pIdx + 3] = Math.round(microRough[idx] * 255);
    }
  }

  _skinPoreDetailTex = configureLinearSkinDataTex(
    new THREE.DataTexture(data, size, size, THREE.RGBAFormat),
    THREE.RepeatWrapping,
  );
  return _skinPoreDetailTex;
}

/**
 * 512x512 linear anatomical normal map (NoColorSpace):
 * - isHead=true: sculpted forehead lines, glabella frown lines, crow's feet, nasolabial folds,
 *   philtrum/lip vermilion relief + multi-scale Voronoi pores
 * - isHead=false: seamless organic dermal grain + subtle pore relief for limbs/hands/neck
 */
export function getSkinNormalTexture(isHead = true): THREE.DataTexture {
  if (isHead && _headNormalTex) return _headNormalTex;
  if (!isHead && _bodyNormalTex) return _bodyNormalTex;

  const size = 512;
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size; // 0 = chin/bottom, 1 = crown/top (SphereGeometry UV)
    for (let x = 0; x < size; x++) {
      const u = x / size; // 0.5 = front face (+Z), 0.25/0.75 = ears
      const idx = y * size + x;

      const pMacro = sampleToroidalVoronoi(u, v, isHead ? 22 : 18, 9.2);
      const pit = pMacro.d1 < 0.26 ? Math.pow(1.0 - pMacro.d1 / 0.26, 2.0) * 0.35 : 0.0;
      const grain = Math.sin(u * Math.PI * 36.0 + Math.sin(v * Math.PI * 18.0) * 1.4) * 0.08;
      const micro = (hash2D(x * 0.93, y * 1.47) - 0.5) * 0.16;

      let relief = -pit + grain + micro;

      if (isHead) {
        const dx = u - 0.5;
        // Forehead expression creases (v ~ 0.65..0.76)
        const fhBand = Math.exp(-(dx * dx * 85.0 + Math.pow((v - 0.7) * 14.0, 2)));
        relief -= fhBand * Math.pow(Math.max(0, Math.sin((v - 0.65) * 110.0)), 4) * 0.32;

        // Glabella stern creases between brows (u ~ 0.5, v ~ 0.60)
        const glab = Math.exp(-(Math.pow((dx - 0.012) * 120.0, 2) + Math.pow((v - 0.595) * 32.0, 2)))
          + Math.exp(-(Math.pow((dx + 0.012) * 120.0, 2) + Math.pow((v - 0.595) * 32.0, 2)));
        relief -= glab * 0.28;

        // Nasolabial fold crease (diagonal from nose wing down past mouth corners)
        const absDx = Math.abs(dx);
        const foldLineV = 0.48 - (absDx - 0.03) * 1.65;
        const nasoMask = Math.exp(-Math.pow((v - foldLineV) * 42.0, 2)) * (absDx > 0.025 && absDx < 0.095 ? 1.0 : 0.0);
        relief -= nasoMask * 0.3;

        // Subtle philtrum dimple above upper lip + chin dimple
        const philtrum = Math.exp(-(dx * dx * 650.0 + Math.pow((v - 0.41) * 42.0, 2)));
        relief -= philtrum * 0.22;

        // Crow's feet fanning out from outer eye corners
        const eyeCornerDist = Math.abs(absDx - 0.088);
        const crowMask = Math.exp(-(eyeCornerDist * eyeCornerDist * 480.0 + Math.pow((v - 0.535) * 28.0, 2)));
        relief -= crowMask * Math.abs(Math.sin((v - 0.535) * 160.0)) * 0.22;
      }

      height[idx] = relief;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = isHead ? 0.95 : 0.78;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = configureLinearSkinDataTex(
    new THREE.DataTexture(data, size, size, THREE.RGBAFormat),
    isHead ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
  );
  if (isHead) _headNormalTex = tex;
  else _bodyNormalTex = tex;
  return tex;
}

/**
 * 512x512 linear skin roughness map (NoColorSpace):
 * - Head: dewier T-zone (forehead v~0.68, nose bridge v~0.50, lips v~0.36) vs matte cheeks/jaw
 * - Body: natural skin lipid sheen across forearms/shoulders with organic variation
 */
export function getSkinRoughnessTexture(isHead = true): THREE.DataTexture {
  if (isHead && _headRoughnessTex) return _headRoughnessTex;
  if (!isHead && _bodyRoughnessTex) return _bodyRoughnessTex;

  const size = 512;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size; // 0 bottom/chin, 1 top/crown
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const dx = (u - 0.5) * 2.0;

      let rough = 0.64;
      if (isHead) {
        const foreheadGlow = Math.exp(-(dx * dx * 8.5 + Math.pow((v - 0.69) * 8.5, 2))) * 0.21;
        const noseBridgeGlow = Math.exp(-(dx * dx * 48.0 + Math.pow((v - 0.50) * 10.5, 2))) * 0.27;
        const cheekboneGlow = Math.exp(-(Math.pow((Math.abs(dx) - 0.14) * 9.0, 2) + Math.pow((v - 0.48) * 14.0, 2))) * 0.16;
        const lipGlow = Math.exp(-(dx * dx * 32.0 + Math.pow((v - 0.365) * 22.0, 2))) * 0.24;
        const jawMatte = Math.exp(-Math.pow((v - 0.22) * 7.5, 2)) * 0.08;
        rough = 0.67 - foreheadGlow - noseBridgeGlow - cheekboneGlow - lipGlow + jawMatte;
      } else {
        const wave = Math.sin(u * Math.PI * 4.0) * Math.cos(v * Math.PI * 4.0) * 0.05;
        rough = 0.58 + wave;
      }

      const micro = (hash2D(x * 1.31, y * 1.73) - 0.5) * 0.07;
      const val = THREE.MathUtils.clamp(rough + micro, 0.34, 0.78);
      const byteVal = Math.round(val * 255);
      const idx = (y * size + x) * 4;
      data[idx] = byteVal;
      data[idx + 1] = byteVal;
      data[idx + 2] = byteVal;
      data[idx + 3] = 255;
    }
  }

  const tex = configureLinearSkinDataTex(
    new THREE.DataTexture(data, size, size, THREE.RGBAFormat),
    isHead ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
  );
  if (isHead) _headRoughnessTex = tex;
  else _bodyRoughnessTex = tex;
  return tex;
}

/**
 * 512x512 linear Subsurface Thickness & Vascular Perfusion Map (NoColorSpace):
 * - R: Dermal translucency / thin tissue thickness (ears, nostrils, lips, eyelids, neck, fingers)
 * - G: Hemoglobin blood perfusion density (cheeks, nose tip, ears, lips, knuckles)
 * - B: Scattering curvature / backlit transmission weight
 * - A: Epidermal lipid / sebum specular lobe weight (T-zone, nose bridge, cheekbones, lips)
 */
export function getSkinSubsurfaceMap(isHead = true): THREE.DataTexture {
  if (isHead && _headSubsurfaceTex) return _headSubsurfaceTex;
  if (!isHead && _bodySubsurfaceTex) return _bodySubsurfaceTex;

  const size = 512;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size; // 0 bottom/chin -> 1 top/crown
    for (let x = 0; x < size; x++) {
      const u = x / size; // 0.5 front face, 0.25/0.75 ears
      const micro = (hash2D(x * 0.77, y * 1.29) - 0.5) * 0.05;

      let thickness = 0.48;
      let perfusion = 0.45;
      let curveScatter = 0.55;
      let sebum = 0.22;

      if (isHead) {
        const dx = u - 0.5;
        const absDx = Math.abs(dx);

        // Ears at u = 0.25 & u = 0.75 (absDx ~ 0.25), v ~ 0.46..0.56: thin cartilage -> peak translucency!
        const earDist = Math.hypot((absDx - 0.25) * 8.5, (v - 0.5) * 9.5);
        const earMask = Math.exp(-earDist * earDist);

        // Nose tip & alae (u ~ 0.5, v ~ 0.46..0.51)
        const noseMask = Math.exp(-(dx * dx * 180.0 + Math.pow((v - 0.475) * 18.0, 2)));
        const noseBridge = Math.exp(-(dx * dx * 260.0 + Math.pow((v - 0.525) * 14.0, 2)));

        // Cheeks & orbital warmth (|u - 0.5| ~ 0.075, v ~ 0.44)
        const cheekMask = Math.exp(-(Math.pow((absDx - 0.078) * 14.0, 2) + Math.pow((v - 0.44) * 12.0, 2)));

        // Lips (u ~ 0.5, v ~ 0.365)
        const lipMask = Math.exp(-(dx * dx * 140.0 + Math.pow((v - 0.365) * 26.0, 2)));

        // Eyelids & orbital blood vessels (|u - 0.5| ~ 0.056, v ~ 0.54)
        const eyelidMask = Math.exp(-(Math.pow((absDx - 0.056) * 22.0, 2) + Math.pow((v - 0.54) * 26.0, 2)));

        // Forehead & dense skull cap (v > 0.62): thicker bone -> lower translucency, moderate T-zone oil
        const foreheadBone = Math.exp(-(dx * dx * 14.0 + Math.pow((v - 0.70) * 6.5, 2)));
        const neckThroat = THREE.MathUtils.clamp(1.0 - v / 0.26, 0, 1);

        thickness = THREE.MathUtils.clamp(
          0.38 + earMask * 0.58 + noseMask * 0.44 + lipMask * 0.38 + eyelidMask * 0.36 + neckThroat * 0.22 - foreheadBone * 0.14 + micro,
          0.18,
          1.0,
        );
        perfusion = THREE.MathUtils.clamp(
          0.34 + cheekMask * 0.42 + noseMask * 0.38 + earMask * 0.46 + lipMask * 0.54 + eyelidMask * 0.24 + micro,
          0.22,
          1.0,
        );
        curveScatter = THREE.MathUtils.clamp(
          0.42 + earMask * 0.52 + noseMask * 0.45 + cheekMask * 0.28 + lipMask * 0.32,
          0.25,
          1.0,
        );
        sebum = THREE.MathUtils.clamp(
          0.18 + foreheadBone * 0.46 + noseBridge * 0.54 + noseMask * 0.42 + cheekMask * 0.24 + lipMask * 0.48 + micro,
          0.1,
          1.0,
        );
      } else {
        // Limbs, neck, hands: mottled subsurface vascular warmth + fingertip/knuckle translucency
        const mottle = 0.5 + 0.5 * Math.sin(u * Math.PI * 4.0 + Math.cos(v * Math.PI * 6.0));
        thickness = THREE.MathUtils.clamp(0.46 + mottle * 0.22 + micro, 0.28, 0.85);
        perfusion = THREE.MathUtils.clamp(0.42 + (1.0 - mottle) * 0.24 + micro, 0.25, 0.82);
        curveScatter = THREE.MathUtils.clamp(0.48 + mottle * 0.2, 0.3, 0.85);
        sebum = THREE.MathUtils.clamp(0.24 + mottle * 0.14 + micro, 0.12, 0.55);
      }

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(thickness * 255);
      data[idx + 1] = Math.round(perfusion * 255);
      data[idx + 2] = Math.round(curveScatter * 255);
      data[idx + 3] = Math.round(sebum * 255);
    }
  }

  const tex = configureLinearSkinDataTex(
    new THREE.DataTexture(data, size, size, THREE.RGBAFormat),
    isHead ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
  );
  if (isHead) _headSubsurfaceTex = tex;
  else _bodySubsurfaceTex = tex;
  return tex;
}

export function computeSkinScatterColor(skinColor: number | string): THREE.Color {
  const baseCol = new THREE.Color(skinColor);
  const lum = baseCol.r * 0.2126 + baseCol.g * 0.7152 + baseCol.b * 0.0722;
  const hemoglobin = new THREE.Color(0xd93626);
  return hemoglobin
    .clone()
    .lerp(baseCol, 0.2)
    .multiplyScalar(THREE.MathUtils.lerp(0.76, 1.16, THREE.MathUtils.clamp(lum, 0, 1)));
}

const SKIN_SSS_PARS_FRAGMENT = /* glsl */ `
uniform sampler2D uSubsurfaceMap;
uniform sampler2D uPoreDetailMap;
uniform float uPoreScale;
uniform float uPoreStrength;
uniform vec3 uScatterColor;
uniform vec3 uScatterRadius;
uniform float uSubsurfaceStrength;
uniform float uTranslucencyStrength;
uniform float uTranslucencyPower;

vec4 gSkinSssData;
vec4 gSkinPoreData;
float gSkinDetailFade;

void RE_Direct_SkinSSS(
  const in IncidentLight directLight,
  const in vec3 geometryPosition,
  const in vec3 geometryNormal,
  const in vec3 geometryViewDir,
  const in vec3 geometryClearcoatNormal,
  const in PhysicalMaterial material,
  inout ReflectedLight reflectedLight
) {
  RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

  float rawNL = dot( geometryNormal, directLight.direction );
  float hardNL = saturate( rawNL );
  float sssThickness = gSkinSssData.r;
  float sssPerfusion = gSkinSssData.g;
  float sssCurve = gSkinSssData.b;

  // Wavelength-dependent chromatic diffuse wrap (red scatters ~2.5x deeper than green, ~5x deeper than blue)
  vec3 wrapRadius = uScatterRadius * ( 0.45 + 0.55 * sssThickness ) * uSubsurfaceStrength;
  vec3 wrapNL = saturate( ( vec3( rawNL ) + wrapRadius ) / ( vec3( 1.0 ) + wrapRadius ) );
  vec3 wrapDelta = max( vec3( 0.0 ), wrapNL - vec3( hardNL ) );

  // Pre-integrated Penner hemoglobin scatter band along shadow terminator
  float termBand = smoothstep( -0.42, 0.14, rawNL ) * ( 1.0 - smoothstep( 0.02, 0.56, rawNL ) );
  vec3 bloodScatter = uScatterColor * ( termBand * ( 0.35 + 0.65 * sssPerfusion ) * uSubsurfaceStrength * 0.56 );

  // Backlit forward subsurface translucency (ears, nostrils, lips, fingers)
  vec3 backLightDir = normalize( directLight.direction + geometryNormal * 0.36 );
  float backVdotL = pow( saturate( dot( geometryViewDir, -backLightDir ) ), uTranslucencyPower );
  vec3 backlitGlow = uScatterColor * ( backVdotL * sssThickness * sssCurve * uTranslucencyStrength );

  vec3 skinDiffuseContrib = material.diffuseContribution * RECIPROCAL_PI;
  reflectedLight.directDiffuse += directLight.color * skinDiffuseContrib * ( wrapDelta * mix( vec3( 1.0 ), uScatterColor * 1.45, 0.52 ) + bloodScatter + backlitGlow );
}

void RE_IndirectDiffuse_SkinSSS(
  const in vec3 irradiance,
  const in vec3 geometryPosition,
  const in vec3 geometryNormal,
  const in vec3 geometryViewDir,
  const in vec3 geometryClearcoatNormal,
  const in PhysicalMaterial material,
  inout ReflectedLight reflectedLight
) {
  vec3 beforeDiffuse = reflectedLight.indirectDiffuse;
  RE_IndirectDiffuse_Physical( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  vec3 addedDiffuse = reflectedLight.indirectDiffuse - beforeDiffuse;
  float sssPerfusion = gSkinSssData.g;
  vec3 warmBounceTint = mix( vec3( 1.0 ), uScatterColor * 1.35 + vec3( 0.16 ), 0.24 * sssPerfusion * uSubsurfaceStrength );
  reflectedLight.indirectDiffuse = beforeDiffuse + addedDiffuse * warmBounceTint;
}

#undef RE_Direct
#define RE_Direct RE_Direct_SkinSSS
#undef RE_IndirectDiffuse
#define RE_IndirectDiffuse RE_IndirectDiffuse_SkinSSS
`;

const SKIN_SSS_MAP_FRAGMENT = /* glsl */ `
#ifdef USE_NORMALMAP_TANGENTSPACE
  gSkinSssData = texture2D( uSubsurfaceMap, vNormalMapUv );
  gSkinPoreData = texture2D( uPoreDetailMap, vNormalMapUv * uPoreScale );
#else
  gSkinSssData = vec4( 0.52, 0.48, 0.55, 0.24 );
  gSkinPoreData = vec4( 0.5, 0.5, 1.0, 0.55 );
#endif
float viewDistSkin = length( vViewPosition );
gSkinDetailFade = 1.0 - smoothstep( 1.6, 9.0, viewDistSkin );

// Micro-pore cavity occlusion & subtle vascular dermal tint
float poreCavity = mix( 1.0, gSkinPoreData.b, 0.72 * gSkinDetailFade );
diffuseColor.rgb *= poreCavity;
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * ( vec3( 1.03, 0.94, 0.91 ) + uScatterColor * 0.14 ), gSkinSssData.g * 0.16 );
`;

const SKIN_SSS_ROUGHNESS_FRAGMENT = /* glsl */ `
float poreRoughMod = ( gSkinPoreData.a - 0.55 ) * 0.32 * gSkinDetailFade;
float sebumSmooth = gSkinSssData.a * 0.12;
roughnessFactor = clamp( roughnessFactor + poreRoughMod - sebumSmooth, 0.24, 0.92 );
`;

const SKIN_SSS_NORMAL_FRAGMENT = /* glsl */ `
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 poreN = vec3( ( gSkinPoreData.xy * 2.0 - 1.0 ) * ( uPoreStrength * gSkinDetailFade ), 1.0 );
  vec3 combinedSkinN = normalize( vec3( mapN.xy + poreN.xy, max( 0.05, mapN.z ) ) );
  normal = normalize( tbn * combinedSkinN );
#endif
`;

const SKIN_SSS_PHYSICAL_FRAGMENT = /* glsl */ `
#ifdef USE_CLEARCOAT
  material.clearcoat = saturate( material.clearcoat * ( 0.65 + 0.85 * gSkinSssData.a ) * gSkinPoreData.b );
  material.clearcoatRoughness = clamp( material.clearcoatRoughness - gSkinSssData.a * 0.14 + ( 1.0 - gSkinPoreData.b ) * 0.18, 0.22, 0.85 );
#endif
#ifdef USE_SHEEN
  material.sheenColor *= mix( 0.85, 1.15, gSkinSssData.r );
#endif
`;

/**
 * Patch a Three.js MeshPhysicalMaterial fragment shader with Pre-Integrated Dual-Lobe
 * Subsurface Scattering and multi-scale dermal pore detail.
 */
export function patchSkinSSSFragmentShader(fragmentShader: string): string {
  let out = fragmentShader;
  out = out.replace(
    '#include <lights_physical_pars_fragment>',
    `#include <lights_physical_pars_fragment>\n${SKIN_SSS_PARS_FRAGMENT}`,
  );
  out = out.replace(
    '#include <map_fragment>',
    `#include <map_fragment>\n${SKIN_SSS_MAP_FRAGMENT}`,
  );
  out = out.replace(
    '#include <roughnessmap_fragment>',
    `#include <roughnessmap_fragment>\n${SKIN_SSS_ROUGHNESS_FRAGMENT}`,
  );
  out = out.replace(
    '#include <normal_fragment_maps>',
    `#include <normal_fragment_maps>\n${SKIN_SSS_NORMAL_FRAGMENT}`,
  );
  out = out.replace(
    '#include <lights_physical_fragment>',
    `#include <lights_physical_fragment>\n${SKIN_SSS_PHYSICAL_FRAGMENT}`,
  );
  return out;
}

/**
 * Create a photorealistic PBR character skin material extending MeshPhysicalMaterial
 * with Pre-Integrated Subsurface Scattering (SSS), backlit translucency, dual-lobe
 * epidermal specular, and high-frequency Voronoi dermal pore normal/cavity detail.
 */
export function createSkinSSSMaterial(opts: SkinShaderOptions): THREE.MeshPhysicalMaterial {
  const normalMap = getSkinNormalTexture(opts.isHead);
  const roughnessMap = getSkinRoughnessTexture(opts.isHead);
  const subsurfaceMap = getSkinSubsurfaceMap(opts.isHead);
  const poreDetailMap = getSkinPoreDetailTexture();
  const scatterColor = computeSkinScatterColor(opts.skinColor);

  const uniforms: SkinSSSUniforms = {
    uSubsurfaceMap: { value: subsurfaceMap },
    uPoreDetailMap: { value: poreDetailMap },
    uPoreScale: { value: opts.poreScale ?? (opts.isHead ? 10.5 : 7.5) },
    uPoreStrength: { value: opts.poreStrength ?? (opts.isHead ? 0.54 : 0.44) },
    uScatterColor: { value: scatterColor },
    uScatterRadius: { value: new THREE.Vector3(0.56, 0.22, 0.11) },
    uSubsurfaceStrength: { value: opts.subsurfaceStrength ?? (opts.isHead ? 0.9 : 0.8) },
    uTranslucencyStrength: { value: opts.translucencyStrength ?? (opts.isHead ? 0.62 : 0.5) },
    uTranslucencyPower: { value: opts.translucencyPower ?? 3.2 },
  };

  const matParams: THREE.MeshPhysicalMaterialParameters = {
    normalMap,
    normalScale: new THREE.Vector2(opts.isLip ? 0.18 : opts.isHead ? 0.34 : 0.28, opts.isLip ? 0.18 : opts.isHead ? 0.34 : 0.28),
    roughnessMap,
    roughness: opts.roughness ?? (opts.isLip ? 0.42 : 0.9),
    metalness: 0.015,
    sheen: opts.sheen ?? (opts.isLip ? 0.22 : 0.38),
    sheenRoughness: opts.sheenRoughness ?? (opts.isHead ? 0.56 : 0.62),
    sheenColor: new THREE.Color(opts.isLip ? 0xfda4af : 0xffa082),
    clearcoat: opts.clearcoat ?? (opts.isLip ? 0.24 : opts.isHead ? 0.16 : 0.12),
    clearcoatRoughness: opts.clearcoatRoughness ?? (opts.isLip ? 0.42 : 0.5),
    ior: 1.4,
    specularIntensity: 0.65,
  };

  if (opts.map) {
    matParams.map = opts.map;
  } else {
    matParams.color = new THREE.Color(opts.skinColor);
  }

  const mat = new THREE.MeshPhysicalMaterial(matParams);
  mat.userData.skinSSSUniforms = uniforms;
  mat.customProgramCacheKey = () => 'skin-sss-v1';

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = patchSkinSSSFragmentShader(shader.fragmentShader);
    mat.userData.compiledSkinShader = shader;
  };

  return mat;
}
