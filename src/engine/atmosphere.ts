import * as THREE from 'three';
import { MapDefinition, TimeOfDayMode } from '../types/game';

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uZenithDay;
  uniform vec3 uHorizonDay;
  uniform vec3 uSunColor;
  uniform float uTime;

  varying vec3 vWorldDir;

  float hash31(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float y = clamp(dir.y, -0.25, 1.0);
    float upFactor = pow(max(y, 0.0), 0.55);

    float sunElev = uSunDir.y;
    float dayWeight = smoothstep(-0.08, 0.24, sunElev);
    float twilightWeight = exp(-pow((sunElev - 0.02) / 0.14, 2.0));
    float nightWeight = smoothstep(0.08, -0.18, sunElev);

    // Sky zenith palette across phases
    vec3 zenithTwilight = vec3(0.14, 0.13, 0.30);
    vec3 zenithNight = vec3(0.018, 0.032, 0.075);
    vec3 zenith = mix(zenithNight, uZenithDay, dayWeight);
    zenith = mix(zenith, zenithTwilight, twilightWeight * 0.72);

    // Sky horizon palette across phases
    vec3 horizonTwilight = vec3(0.96, 0.45, 0.22);
    vec3 horizonNight = vec3(0.055, 0.085, 0.16);
    vec3 horizon = mix(horizonNight, uHorizonDay, dayWeight);
    horizon = mix(horizon, horizonTwilight, twilightWeight * 0.85);

    vec3 col = mix(horizon, zenith, upFactor);

    // Directional sunrise/sunset warm horizon band toward sun azimuth
    float sunDot = max(dot(dir, uSunDir), 0.0);
    float horizonBand = exp(-abs(y) * 5.5);
    float sunAzimuthGlow = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z) + 1e-4), normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + 1e-4)), 0.0), 3.0);
    col += vec3(1.0, 0.42, 0.14) * horizonBand * sunAzimuthGlow * twilightWeight * 0.65;

    // Mie forward solar scattering & crisp solar disc
    float aboveHorizon = smoothstep(-0.035, 0.025, dir.y);
    float mieCorona = pow(sunDot, 10.0) * 0.45 + pow(sunDot, 72.0) * 0.9;
    vec3 solarTint = mix(vec3(1.0, 0.52, 0.22), uSunColor, dayWeight);
    col += solarTint * mieCorona * (dayWeight + twilightWeight * 0.9) * aboveHorizon;

    float sunDisc = smoothstep(0.9991, 0.99965, dot(dir, uSunDir));
    col += solarTint * 3.2 * sunDisc * aboveHorizon * smoothstep(-0.08, 0.05, sunElev);

    // Lunar disc & silver-blue halo at night/twilight
    float moonDot = max(dot(dir, uMoonDir), 0.0);
    float moonVis = (nightWeight + twilightWeight * 0.45) * aboveHorizon;
    float moonHalo = pow(moonDot, 18.0) * 0.16 + pow(moonDot, 140.0) * 0.45;
    float moonDisc = smoothstep(0.99935, 0.99972, dot(dir, uMoonDir));
    col += vec3(0.68, 0.82, 1.0) * (moonHalo + moonDisc * 1.9) * moonVis;

    // Twinkling starfield in upper sky at night
    float starVis = nightWeight * smoothstep(0.03, 0.28, dir.y);
    if (starVis > 0.01) {
      vec3 cell = floor(dir * 260.0);
      float rnd = hash31(cell);
      if (rnd > 0.9935) {
        float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + rnd * 4.0) + rnd * 60.0);
        float brightness = smoothstep(0.9935, 0.9998, rnd) * twinkle * starVis;
        col += mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.92, 0.8), fract(rnd * 37.0)) * brightness * 1.4;
      }
      // Subtle galactic band glow
      float band = exp(-pow((dir.y - dir.x * 0.45 - 0.2) * 3.5, 2.0));
      col += vec3(0.025, 0.038, 0.07) * band * starVis;
    }

    // Ground hemisphere fade below horizon
    if (dir.y < 0.0) {
      col = mix(col, horizon * 0.45, smoothstep(0.0, -0.22, dir.y));
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const SHAFT_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying float vFresnel;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vec3 vNormal = normalize(normalMatrix * normal);
    vec3 viewDir = normalize(-mvPos.xyz);
    vFresnel = pow(abs(dot(vNormal, viewDir)), 1.6);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SHAFT_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uTime;

  varying vec2 vUv;
  varying float vFresnel;

  void main() {
    // Soft vertical fade at both ends of shaft & radial fresnel softness
    float vertFade = sin(vUv.y * 3.14159265);
    vertFade = pow(max(vertFade, 0.0), 1.4);
    float rayPattern = 0.65 + 0.35 * sin(vUv.x * 18.8495 + uTime * 0.25);
    float alpha = vertFade * vFresnel * rayPattern * uIntensity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export interface AtmosphereState {
  timeOfDay: number; // 0..1 (0=midnight, 0.25=sunrise, 0.5=noon, 0.75=sunset)
  sunElevation: number;
  dayWeight: number;
  twilightWeight: number;
  nightWeight: number;
  cloudTint: THREE.Color;
  windowEmissiveIntensity: number;
}

export class AtmosphereSystem {
  public readonly group = new THREE.Group();
  private skyMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private shaftGroup = new THREE.Group();
  private shaftMats: THREE.ShaderMaterial[] = [];
  private sunHaloMat: THREE.SpriteMaterial;
  private sunHaloSprite: THREE.Sprite;

  private timeOfDay = 0.42;
  private cycleDurationSec = 180; // 3 minutes per full 24h cycle

  private sunDir = new THREE.Vector3(0.4, 0.8, 0.4);
  private moonDir = new THREE.Vector3(-0.4, -0.8, -0.4);
  private shadowDir = new THREE.Vector3();

  private cDaySky = new THREE.Color();
  private cDayFog = new THREE.Color();
  private cDaySun = new THREE.Color();
  private cTmpA = new THREE.Color();
  private cTmpB = new THREE.Color();
  private cCloudTint = new THREE.Color(0xffffff);
  private camDir = new THREE.Vector3();

  constructor(mapDef: MapDefinition) {
    this.cDaySky.set(mapDef.skyColor);
    this.cDayFog.set(mapDef.fogColor);
    this.cDaySun.set(mapDef.sunColor);

    // Signature starting time of day per biome
    this.timeOfDay =
      mapDef.id === 'registan_green'
        ? 0.38 // crisp morning
        : mapDef.id === 'desert_registan'
        ? 0.54 // bright afternoon
        : mapDef.id === 'land_of_survival'
        ? 0.68 // moody late afternoon -> golden dusk
        : 0.72; // Angangach warm sunset

    // Dynamic Skybox Dome
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: this.sunDir },
        uMoonDir: { value: this.moonDir },
        uZenithDay: { value: this.cDaySky.clone().multiplyScalar(0.78) },
        uHorizonDay: { value: this.cDayFog.clone() },
        uSunColor: { value: this.cDaySun.clone() },
        uTime: { value: 0 },
      },
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(680, 40, 24), this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.group.add(this.skyMesh);

    // Volumetric Sun Halo Sprite for optical Mie bloom
    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 256;
    haloCanvas.height = 256;
    const hCtx = haloCanvas.getContext('2d')!;
    const hGrad = hCtx.createRadialGradient(128, 128, 2, 128, 128, 128);
    hGrad.addColorStop(0, 'rgba(255,255,255,0.85)');
    hGrad.addColorStop(0.18, 'rgba(255,236,195,0.42)');
    hGrad.addColorStop(0.5, 'rgba(255,210,145,0.12)');
    hGrad.addColorStop(1, 'rgba(255,200,120,0)');
    hCtx.fillStyle = hGrad;
    hCtx.fillRect(0, 0, 256, 256);
    const haloTex = new THREE.CanvasTexture(haloCanvas);
    haloTex.colorSpace = THREE.SRGBColorSpace;
    this.sunHaloMat = new THREE.SpriteMaterial({
      map: haloTex,
      color: 0xffe4b5,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.sunHaloSprite = new THREE.Sprite(this.sunHaloMat);
    this.sunHaloSprite.scale.set(190, 190, 1);
    this.group.add(this.sunHaloSprite);

    // Volumetric Light Shaft Cones (crepuscular god rays aligned to sun)
    const shaftOffsets = [
      { x: 0, z: 0, topR: 3.5, botR: 26, len: 130 },
      { x: -34, z: -22, topR: 2.5, botR: 18, len: 115 },
      { x: 32, z: 18, topR: 2.8, botR: 20, len: 120 },
      { x: -18, z: 36, topR: 2.2, botR: 16, len: 110 },
      { x: 24, z: -34, topR: 2.4, botR: 19, len: 118 },
    ];
    shaftOffsets.forEach((cfg) => {
      const geo = new THREE.CylinderGeometry(cfg.topR, cfg.botR, cfg.len, 16, 1, true);
      const mat = new THREE.ShaderMaterial({
        vertexShader: SHAFT_VERTEX_SHADER,
        fragmentShader: SHAFT_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        uniforms: {
          uColor: { value: new THREE.Color(0xffdfa8) },
          uIntensity: { value: 0.08 },
          uTime: { value: 0 },
        },
      });
      const cone = new THREE.Mesh(geo, mat);
      cone.position.set(cfg.x, 38, cfg.z);
      cone.frustumCulled = false;
      this.shaftMats.push(mat);
      this.shaftGroup.add(cone);
    });
    this.group.add(this.shaftGroup);
  }

  public update(
    dt: number,
    elapsedSec: number,
    mode: TimeOfDayMode,
    playerPos: { x: number; y: number; z: number },
    camera: THREE.PerspectiveCamera,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
  ): AtmosphereState {
    if (mode === 'dynamic') {
      this.timeOfDay = (this.timeOfDay + dt / this.cycleDurationSec) % 1;
    } else if (mode === 'dawn') {
      this.timeOfDay = 0.27;
    } else if (mode === 'noon') {
      this.timeOfDay = 0.5;
    } else if (mode === 'sunset') {
      this.timeOfDay = 0.74;
    } else {
      this.timeOfDay = 0.03;
    }

    // Solar orbital arc with realistic axial tilt (East -> South-High -> West)
    const orbitAngle = (this.timeOfDay - 0.25) * Math.PI * 2;
    const sunElev = Math.sin(orbitAngle);
    const horiz = Math.cos(orbitAngle);
    const tiltZ = 0.36;
    this.sunDir.set(horiz, sunElev, Math.abs(horiz) * tiltZ + 0.22).normalize();
    this.moonDir.set(-this.sunDir.x, -this.sunDir.y, -this.sunDir.z * 0.85).normalize();

    this.skyMat.uniforms.uTime.value = elapsedSec;
    this.skyMesh.position.set(playerPos.x, 0, playerPos.z);

    const dayWeight = THREE.MathUtils.smoothstep(sunElev, -0.08, 0.25);
    const twilightWeight = Math.exp(-Math.pow((sunElev - 0.03) / 0.14, 2));
    const nightWeight = THREE.MathUtils.smoothstep(sunElev, 0.08, -0.18);

    // Position Sun Halo Sprite in sky dome
    this.sunHaloSprite.position.set(
      playerPos.x + this.sunDir.x * 520,
      this.sunDir.y * 520,
      playerPos.z + this.sunDir.z * 520,
    );
    camera.getWorldDirection(this.camDir);
    const viewSunAlign = Math.max(0, this.camDir.dot(this.sunDir));
    const haloVis = THREE.MathUtils.smoothstep(sunElev, -0.04, 0.12);
    this.sunHaloMat.opacity = haloVis * (0.28 + viewSunAlign * 0.36 + twilightWeight * 0.25);
    this.cTmpA.set(0xff8c42).lerp(this.cDaySun, dayWeight);
    this.sunHaloMat.color.copy(this.cTmpA);

    // Orient & modulate Volumetric Light Shafts around player along sun vector
    this.shaftGroup.position.set(playerPos.x, playerPos.y, playerPos.z);
    // Align cylinder Y axis toward sun direction so rays stream down from the sun
    this.shadowDir.copy(this.sunDir);
    if (this.shadowDir.y < 0.14) this.shadowDir.y = 0.14;
    this.shadowDir.normalize();
    this.shaftGroup.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.shadowDir);

    const shaftStrength =
      THREE.MathUtils.smoothstep(sunElev, 0.01, 0.14) *
      (0.035 + twilightWeight * 0.065 + Math.pow(viewSunAlign, 2) * 0.075);

    for (let i = 0; i < this.shaftMats.length; i++) {
      const m = this.shaftMats[i];
      m.uniforms.uTime.value = elapsedSec;
      m.uniforms.uColor.value.copy(this.cTmpA);
      m.uniforms.uIntensity.value = shaftStrength * (i === 0 ? 1.15 : 0.78);
    }
    this.shaftGroup.visible = shaftStrength > 0.004;

    // Dynamic Sun / Moon Shadow Casting Light
    if (sunElev > -0.02) {
      // Sun casts dynamic lengthening/shortening shadows
      this.shadowDir.copy(this.sunDir);
      if (this.shadowDir.y < 0.16) {
        this.shadowDir.y = 0.16;
        this.shadowDir.normalize();
      }
      sunLight.position.set(
        playerPos.x + this.shadowDir.x * 118,
        playerPos.y + this.shadowDir.y * 118,
        playerPos.z + this.shadowDir.z * 118,
      );
      sunLight.target.position.set(playerPos.x, playerPos.y, playerPos.z);

      this.cTmpB.set(0xff7b3b).lerp(this.cDaySun, dayWeight);
      sunLight.color.copy(this.cTmpB);
      sunLight.intensity = 0.45 + dayWeight * 0.96;
    } else {
      // Moon casts cool silver-blue night shadows
      this.shadowDir.copy(this.moonDir);
      if (this.shadowDir.y < 0.24) {
        this.shadowDir.y = 0.24;
        this.shadowDir.normalize();
      }
      sunLight.position.set(
        playerPos.x + this.shadowDir.x * 112,
        playerPos.y + this.shadowDir.y * 112,
        playerPos.z + this.shadowDir.z * 112,
      );
      sunLight.target.position.set(playerPos.x, playerPos.y, playerPos.z);
      sunLight.color.setHex(0x8bb8f8);
      sunLight.intensity = 0.34 + nightWeight * 0.18;
    }

    // Hemisphere Sky/Ground Ambient Bounce
    this.cTmpA.setHex(0x1b2d4d).lerp(this.cDaySky, dayWeight);
    this.cTmpA.lerp(this.cTmpB.setHex(0xe07a5f), twilightWeight * 0.45);
    hemiLight.color.copy(this.cTmpA);

    this.cTmpB.setHex(0x111827);
    this.cTmpA.setHex(0x7c5c3e);
    this.cTmpB.lerp(this.cTmpA, dayWeight);
    hemiLight.groundColor.copy(this.cTmpB);
    hemiLight.intensity = 0.34 + dayWeight * 0.42 + twilightWeight * 0.08;

    // Atmospheric Volumetric Horizon Fog Sync
    if (scene.fog && scene.fog instanceof THREE.Fog) {
      this.cTmpA.setHex(0x0d1729).lerp(this.cDayFog, dayWeight);
      this.cTmpB.setHex(0xd97248);
      this.cTmpA.lerp(this.cTmpB, twilightWeight * 0.65);
      scene.fog.color.copy(this.cTmpA);
    }

    // Subtle exposure compensation so dusk/night stay crisp without blowing out noon sand
    renderer.toneMappingExposure = 0.92 + dayWeight * 0.08 + twilightWeight * 0.06;

    // Cloud tint & building window warm interior glow
    this.cTmpB.setHex(0xffffff);
    this.cCloudTint.setHex(0x475569).lerp(this.cTmpB, dayWeight);
    this.cTmpB.setHex(0xffb478);
    this.cCloudTint.lerp(this.cTmpB, twilightWeight * 0.68);
    const windowEmissiveIntensity = Math.min(1.0, nightWeight * 0.95 + twilightWeight * 0.55);

    return {
      timeOfDay: this.timeOfDay,
      sunElevation: sunElev,
      dayWeight,
      twilightWeight,
      nightWeight,
      cloudTint: this.cCloudTint,
      windowEmissiveIntensity,
    };
  }

  public dispose() {
    this.skyMat.dispose();
    this.sunHaloMat.map?.dispose();
    this.sunHaloMat.dispose();
    this.shaftMats.forEach((m) => m.dispose());
  }
}
