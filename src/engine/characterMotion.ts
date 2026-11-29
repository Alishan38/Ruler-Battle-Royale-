import * as THREE from 'three';
import { CombatExertionSoundType } from '../audio/soundEngine';
import {
  CHARACTER_BLEND_SHAPES,
  CharacterBlendShapeName,
  CharacterBlendShapeWeights,
  createDefaultBlendShapeWeights,
  SoldierRig,
} from './models';
import { TerrainNormal } from './terrain';

export const RIG_THIGH_LEN = 0.4;
export const RIG_SHIN_LEN = 0.42;
export const RIG_SOLE_HEIGHT = 0.11;
export const RIG_HIP_HALF_WIDTH = 0.105;
export const RIG_UPPER_ARM_LEN = 0.265;
export const RIG_FOREARM_LEN = 0.256;
export const RIG_SHOULDER_X = 0.222;
export const RIG_SHOULDER_Y = 0.468;

export interface RagdollDeathImpulse {
  dirX: number;
  dirZ: number;
  strength: number;
  isHeadshot: boolean;
}

export interface RagdollBodyState {
  initialized: boolean;
  settled: boolean;
  elapsed: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  originX: number;
  originY: number;
  originZ: number;
  rootYaw: number;
  pelvisPitch: number;
  pelvisYaw: number;
  pelvisRoll: number;
  angVelX: number;
  angVelY: number;
  angVelZ: number;
  torsoPitch: number;
  torsoVelPitch: number;
  torsoYaw: number;
  torsoVelYaw: number;
  torsoRoll: number;
  torsoVelRoll: number;
  headPitch: number;
  headVelPitch: number;
  headYaw: number;
  headVelYaw: number;
  headRoll: number;
  headVelRoll: number;
  lArmX: number;
  lArmVelX: number;
  lArmZ: number;
  lArmVelZ: number;
  lElbowX: number;
  lElbowVelX: number;
  rArmX: number;
  rArmVelX: number;
  rArmZ: number;
  rArmVelZ: number;
  rElbowX: number;
  rElbowVelX: number;
  lHipX: number;
  lHipVelX: number;
  lHipZ: number;
  lHipVelZ: number;
  lKneeX: number;
  lKneeVelX: number;
  rHipX: number;
  rHipVelX: number;
  rHipZ: number;
  rHipVelZ: number;
  rKneeX: number;
  rKneeVelX: number;
}

export interface CharacterMotionState {
  phase: number;
  blendSpeed: number;
  crouchBlend: number;
  proneBlend: number;
  knockedBlend: number;
  swimBlend: number;
  airBlend: number;
  chuteBlend: number;
  freefallBlend: number;
  landingDip: number;
  landingVel: number;
  recoilKick: number;
  punchTimer: number;
  punchHand: 1 | -1;
  deathTimer: number;
  deathDir: number;
  leanAngle: number;
  // Two-bone terrain IK state
  ikBlend: number;
  ikPelvisOffset: number;
  ikFootHeightL: number;
  ikFootHeightR: number;
  ikFootPitchL: number;
  ikFootPitchR: number;
  ikFootRollL: number;
  ikFootRollR: number;
  // Articulated ragdoll state
  pendingDeathImpulse: RagdollDeathImpulse | null;
  ragdoll: RagdollBodyState | null;
  // Facial expression & gaze animation state
  blinkTimer: number;
  blinkProgress: number;
  saccadeTimer: number;
  eyeYaw: number;
  eyePitch: number;
  targetEyeYaw: number;
  targetEyePitch: number;
  painBlend: number;
  firingBlend: number;
  adsBlend: number;
  victoryBlend: number;
  exertionBlend: number;
  exertionSoundKind: CombatExertionSoundType | null;
  exertionSoundTimer: number;
  exertionSoundDuration: number;
  exertionSoundIntensity: number;
  exertionAudioLevel: number;
  blendWeights: CharacterBlendShapeWeights;
}

export function createCharacterMotionState(): CharacterMotionState {
  return {
    phase: Math.random() * Math.PI * 2,
    blendSpeed: 0,
    crouchBlend: 0,
    proneBlend: 0,
    knockedBlend: 0,
    swimBlend: 0,
    airBlend: 0,
    chuteBlend: 0,
    freefallBlend: 0,
    landingDip: 0,
    landingVel: 0,
    recoilKick: 0,
    punchTimer: 0,
    punchHand: 1,
    deathTimer: 0,
    deathDir: Math.random() > 0.5 ? 1 : -1,
    leanAngle: 0,
    ikBlend: 0,
    ikPelvisOffset: 0,
    ikFootHeightL: 0,
    ikFootHeightR: 0,
    ikFootPitchL: 0,
    ikFootPitchR: 0,
    ikFootRollL: 0,
    ikFootRollR: 0,
    pendingDeathImpulse: null,
    ragdoll: null,
    blinkTimer: 1.2 + Math.random() * 2.8,
    blinkProgress: 0,
    saccadeTimer: 0.6 + Math.random() * 1.4,
    eyeYaw: 0,
    eyePitch: 0,
    targetEyeYaw: 0,
    targetEyePitch: 0,
    painBlend: 0,
    firingBlend: 0,
    adsBlend: 0,
    victoryBlend: 0,
    exertionBlend: 0,
    exertionSoundKind: null,
    exertionSoundTimer: 0,
    exertionSoundDuration: 0.22,
    exertionSoundIntensity: 0,
    exertionAudioLevel: 0,
    blendWeights: createDefaultBlendShapeWeights(),
  };
}

export interface MotionInput {
  dt: number;
  time: number;
  speed: number; // horizontal speed m/s
  vy: number; // vertical speed m/s
  grounded: boolean;
  stance: 'stand' | 'crouch' | 'prone' | 'swim' | 'crawl';
  isSprinting: boolean;
  isAds: boolean;
  hasWeapon: boolean;
  pitch: number; // look pitch radians
  strafeInput: number; // -1..1
  knocked: boolean;
  dead: boolean;
  inParachute: boolean;
  inFreefall: boolean;
  reloadProgress: number; // 0..1
  emote: string | null;
  // Optional combat & expression cues
  pain?: boolean;
  isFiring?: boolean;
  isVictory?: boolean;
  isExerting?: boolean;
  exertionAudioLevel?: number;
  exertionAudioKind?: CombatExertionSoundType | null;
  blendShapeOverrides?: Partial<CharacterBlendShapeWeights>;
  // World coordinates & terrain samplers for terrain-aligned IK and ragdoll physics
  worldX?: number;
  worldY?: number;
  worldZ?: number;
  rootYaw?: number;
  terrainHeightAt?: (x: number, z: number) => number;
  terrainNormalAt?: (x: number, z: number) => TerrainNormal;
}

export function triggerLandingImpact(state: CharacterMotionState, impactSpeed: number) {
  const strength = THREE.MathUtils.clamp((impactSpeed - 3.5) / 14, 0.12, 1.0);
  state.landingVel = Math.max(state.landingVel, strength * 3.8);
}

export function triggerRecoilImpulse(state: CharacterMotionState, strength: number) {
  state.recoilKick = Math.min(1.0, state.recoilKick + strength);
}

export function triggerMeleePunch(state: CharacterMotionState) {
  state.punchTimer = 0.34;
  state.punchHand = state.punchHand === 1 ? -1 : 1;
}

export function triggerExertionAudioCue(
  state: CharacterMotionState,
  kind: CombatExertionSoundType,
  intensity = 0.8,
  duration = 0.24,
) {
  const dur = Math.max(0.08, duration);
  state.exertionSoundKind = kind;
  state.exertionSoundDuration = dur;
  state.exertionSoundTimer = dur;
  state.exertionSoundIntensity = THREE.MathUtils.clamp(intensity, 0.1, 1.0);
}

export function triggerRagdollDeath(
  state: CharacterMotionState,
  dirX: number,
  dirZ: number,
  strength = 1.0,
  isHeadshot = false,
) {
  const len = Math.hypot(dirX, dirZ);
  state.pendingDeathImpulse = {
    dirX: len > 1e-4 ? dirX / len : 0,
    dirZ: len > 1e-4 ? dirZ / len : -1,
    strength: THREE.MathUtils.clamp(strength, 0.2, 3.0),
    isHeadshot,
  };
  state.ragdoll = null;
  state.deathTimer = 0;
}

export interface TwoBoneIKResult {
  hipX: number;
  kneeX: number;
}

/**
 * Analytic two-bone sagittal leg IK matching SoldierRig rotation signs:
 * - hipX < 0 pitches thigh forward (+Z)
 * - kneeX > 0 bends shin backward
 */
export function solveTwoBoneLegIK(
  targetForwardZ: number,
  targetDownY: number,
  thighLen = RIG_THIGH_LEN,
  shinLen = RIG_SHIN_LEN,
): TwoBoneIKResult {
  const minReach = Math.abs(thighLen - shinLen) + 0.035;
  const maxReach = (thighLen + shinLen) * 0.99;
  const rawR = Math.hypot(targetForwardZ, targetDownY);

  let fwdZ = targetForwardZ;
  let downY = Math.max(0.04, targetDownY);
  let r = Math.hypot(fwdZ, downY);
  if (rawR < 1e-5) {
    r = minReach;
    fwdZ = 0;
    downY = r;
  } else if (r > maxReach) {
    const scale = maxReach / r;
    fwdZ *= scale;
    downY *= scale;
    r = maxReach;
  } else if (r < minReach) {
    const scale = minReach / r;
    fwdZ *= scale;
    downY *= scale;
    r = minReach;
  }

  const baseAngle = Math.atan2(fwdZ, downY);
  const cosKneeInterior = THREE.MathUtils.clamp(
    (thighLen * thighLen + shinLen * shinLen - r * r) / (2 * thighLen * shinLen),
    -1,
    1,
  );
  const kneeX = Math.PI - Math.acos(cosKneeInterior);

  const cosHipOffset = THREE.MathUtils.clamp(
    (thighLen * thighLen + r * r - shinLen * shinLen) / (2 * thighLen * r),
    -1,
    1,
  );
  const hipOffset = Math.acos(cosHipOffset);
  const hipX = -(baseAngle + hipOffset);

  return { hipX, kneeX };
}

export interface TwoBoneArmIKResult {
  armX: number;
  armY: number;
  armZ: number;
  elbowX: number;
}

export interface FootTerrainAlignment {
  ankleX: number;
  ankleZ: number;
}

/**
 * Computes local foot pitch & roll so the boot sole lies parallel to the terrain normal.
 */
export function computeTerrainFootAlignment(
  normalWorld: TerrainNormal,
  rootYaw: number,
  totalLegPitch: number,
): FootTerrainAlignment {
  const cosY = Math.cos(rootYaw);
  const sinY = Math.sin(rootYaw);
  const localNx = normalWorld.nx * cosY - normalWorld.nz * sinY;
  const localNz = normalWorld.nx * sinY + normalWorld.nz * cosY;
  const ny = Math.max(0.28, normalWorld.ny);

  const slopePitch = THREE.MathUtils.clamp(Math.atan2(localNz, ny), -0.68, 0.68);
  const slopeRoll = THREE.MathUtils.clamp(-Math.atan2(localNx, ny), -0.58, 0.58);

  return {
    ankleX: slopePitch - totalLegPitch,
    ankleZ: slopeRoll,
  };
}

// Scratch math objects to avoid per-frame GC allocations
const _qPelvis = new THREE.Quaternion();
const _qRootYaw = new THREE.Quaternion();
const _qWorldPelvis = new THREE.Quaternion();
const _qLimb = new THREE.Quaternion();
const _qTorso = new THREE.Quaternion();
const _qHead = new THREE.Quaternion();
const _ePelvis = new THREE.Euler();
const _eLimb = new THREE.Euler();
const _vProbe = new THREE.Vector3();
const _vRel = new THREE.Vector3();
const _vHipL = new THREE.Vector3();
const _vHipR = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);

// Scratch objects for 3D Two-Bone Arm IK (zero GC)
const _armDir = new THREE.Vector3();
const _armPolePerp = new THREE.Vector3();
const _armUpperDir = new THREE.Vector3();
const _armXAxis = new THREE.Vector3();
const _armYAxis = new THREE.Vector3();
const _armZAxis = new THREE.Vector3();
const _armMat = new THREE.Matrix4();
const _armEuler = new THREE.Euler();
const _qArmR = new THREE.Quaternion();
const _qForeR = new THREE.Quaternion();
const _vTriggerHand = new THREE.Vector3();
const _vBarrelDir = new THREE.Vector3();
const _vTargetForegrip = new THREE.Vector3();
const _vShoulderL = new THREE.Vector3(-RIG_SHOULDER_X, RIG_SHOULDER_Y, 0);
const _vPoleL = new THREE.Vector3(-0.34, 0.08, -0.18);

/**
 * Analytic 3D Two-Bone Arm IK in torso local space matching SoldierRig arm conventions:
 * - Upper arm rests along local (0, -1, 0)
 * - Forearm bends forward (+Z) via elbowX < 0
 * - Pole hint directs the elbow joint outward & downward naturally
 */
export function solveTwoBoneArmIK(
  shoulderPos: THREE.Vector3,
  targetHandPos: THREE.Vector3,
  poleHint: THREE.Vector3,
  upperLen = RIG_UPPER_ARM_LEN,
  foreLen = RIG_FOREARM_LEN,
): TwoBoneArmIKResult {
  _armDir.subVectors(targetHandPos, shoulderPos);
  const rawDist = _armDir.length();
  const minReach = Math.abs(upperLen - foreLen) + 0.05;
  const maxReach = (upperLen + foreLen) * 0.985;

  if (rawDist < 1e-5) {
    _armDir.set(0, -1, 0);
  } else {
    _armDir.divideScalar(rawDist);
  }
  const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);

  const cosElbowInt = THREE.MathUtils.clamp(
    (upperLen * upperLen + foreLen * foreLen - d * d) / (2 * upperLen * foreLen),
    -1,
    1,
  );
  const elbowX = -(Math.PI - Math.acos(cosElbowInt));

  const cosAlpha = THREE.MathUtils.clamp(
    (upperLen * upperLen + d * d - foreLen * foreLen) / (2 * upperLen * d),
    -1,
    1,
  );
  const alpha = Math.acos(cosAlpha);

  // Project (poleHint - shoulderPos) perpendicular to _armDir for elbow plane
  _armPolePerp.subVectors(poleHint, shoulderPos);
  _armPolePerp.addScaledVector(_armDir, -_armPolePerp.dot(_armDir));
  if (_armPolePerp.lengthSq() < 1e-6) {
    _armPolePerp.set(-0.4, -0.7, -0.4);
    _armPolePerp.addScaledVector(_armDir, -_armPolePerp.dot(_armDir));
  }
  _armPolePerp.normalize();

  // Upper arm vector points from shoulder to elbow
  _armUpperDir
    .copy(_armDir)
    .multiplyScalar(Math.cos(alpha))
    .addScaledVector(_armPolePerp, Math.sin(alpha))
    .normalize();

  // Build orthonormal rotation matrix where local -Y = _armUpperDir and +X = _armDir x _armPolePerp
  _armYAxis.copy(_armUpperDir).negate();
  _armXAxis.crossVectors(_armDir, _armPolePerp);
  if (_armXAxis.lengthSq() < 1e-6) {
    _armXAxis.set(1, 0, 0);
  } else {
    _armXAxis.normalize();
  }
  _armZAxis.crossVectors(_armXAxis, _armYAxis).normalize();
  _armMat.makeBasis(_armXAxis, _armYAxis, _armZAxis);
  _armEuler.setFromRotationMatrix(_armMat, 'XYZ');

  return {
    armX: _armEuler.x,
    armY: _armEuler.y,
    armZ: _armEuler.z,
    elbowX,
  };
}

/**
 * Sets a single named facial blend shape weight on a SoldierRig (0..1).
 */
export function setCharacterBlendShape(rig: SoldierRig, name: CharacterBlendShapeName, weight: number) {
  const f = rig.faceRig;
  if (!f) return;
  const clamped = THREE.MathUtils.clamp(weight, 0, 1);
  f.blendWeights[name] = clamped;
  const dict = f.headMesh.morphTargetDictionary;
  const influences = f.headMesh.morphTargetInfluences;
  if (dict && influences) {
    const idx = dict[name];
    if (idx !== undefined) {
      influences[idx] = clamped;
    }
  }
}

/**
 * Applies a full set of facial blend shape weights to SoldierRig morph targets (zero-GC).
 */
export function applyCharacterBlendShapeWeights(rig: SoldierRig, weights: CharacterBlendShapeWeights) {
  const f = rig.faceRig;
  if (!f) return;
  const dict = f.headMesh.morphTargetDictionary;
  const influences = f.headMesh.morphTargetInfluences;
  for (let i = 0; i < CHARACTER_BLEND_SHAPES.length; i++) {
    const name = CHARACTER_BLEND_SHAPES[i];
    const w = THREE.MathUtils.clamp(weights[name], 0, 1);
    f.blendWeights[name] = w;
    if (dict && influences) {
      const idx = dict[name];
      if (idx !== undefined) {
        influences[idx] = w;
      }
    }
  }
}

/**
 * Drives dynamic facial expressions & vertex blend shapes (blinking, micro-saccades,
 * ADS squint, firing grit, pain grimace, sprint exertion, victory, knocked/dead states).
 */
export function updateFacialExpressions(
  rig: SoldierRig,
  state: CharacterMotionState,
  input: Pick<
    MotionInput,
    | 'dt'
    | 'time'
    | 'speed'
    | 'isSprinting'
    | 'isAds'
    | 'pitch'
    | 'knocked'
    | 'dead'
    | 'emote'
    | 'pain'
    | 'isFiring'
    | 'isVictory'
    | 'isExerting'
    | 'exertionAudioLevel'
    | 'exertionAudioKind'
    | 'blendShapeOverrides'
  >,
) {
  const f = rig.faceRig;
  if (!f) return;

  const { dt, time } = input;
  const moveFactor = THREE.MathUtils.clamp(input.speed / 7.2, 0, 1);
  const sprintFactor = input.isSprinting && moveFactor > 0.35 ? 1 : 0;
  const punchEffort = state.punchTimer > 0 ? Math.sin((state.punchTimer / 0.34) * Math.PI) : 0;

  // Advance acoustic mouth envelope triggered by combat exertion sounds
  if (!input.dead && state.exertionSoundTimer > 0) {
    state.exertionSoundTimer = Math.max(0, state.exertionSoundTimer - dt);
    const dur = Math.max(0.08, state.exertionSoundDuration);
    const prog = THREE.MathUtils.clamp(1 - state.exertionSoundTimer / dur, 0, 1);
    const attack = Math.min(1, prog / 0.14);
    const decay = Math.pow(Math.max(0, 1 - prog), 0.72);
    const syllablePulse =
      state.exertionSoundKind === 'sprint_breath'
        ? Math.sin(prog * Math.PI)
        : 0.78 + 0.22 * Math.sin(prog * Math.PI * 3.0);
    const targetAudio = attack * decay * syllablePulse * state.exertionSoundIntensity;
    state.exertionAudioLevel = THREE.MathUtils.damp(state.exertionAudioLevel, targetAudio, 36, dt);
    if (state.exertionSoundTimer === 0 && state.exertionAudioLevel < 0.02) {
      state.exertionSoundKind = null;
    }
  } else {
    state.exertionAudioLevel = THREE.MathUtils.damp(state.exertionAudioLevel, 0, 18, dt);
    if (state.exertionAudioLevel < 0.02) {
      state.exertionAudioLevel = 0;
      state.exertionSoundKind = null;
    }
  }

  const audioLevel = THREE.MathUtils.clamp(Math.max(state.exertionAudioLevel, input.exertionAudioLevel ?? 0), 0, 1);
  const audioKind = input.exertionAudioKind ?? state.exertionSoundKind;
  const exertingNow = !input.dead && (Boolean(input.isExerting) || sprintFactor > 0.5 || punchEffort > 0.05 || audioLevel > 0.08);

  // Smooth expression blend weights
  state.adsBlend = THREE.MathUtils.damp(state.adsBlend, !input.dead && input.isAds ? 1 : 0, 14, dt);
  state.firingBlend = THREE.MathUtils.damp(
    state.firingBlend,
    !input.dead && (input.isFiring || state.recoilKick > 0.12) ? 1 : 0,
    20,
    dt,
  );
  state.painBlend = THREE.MathUtils.damp(state.painBlend, !input.dead && input.pain ? 1 : 0, 15, dt);
  state.victoryBlend = THREE.MathUtils.damp(
    state.victoryBlend,
    !input.dead && (input.isVictory || input.emote === 'Wave' || input.emote === 'Flex') ? 1 : 0,
    10,
    dt,
  );
  state.exertionBlend = THREE.MathUtils.damp(state.exertionBlend, exertingNow ? 1 : 0, 12, dt);

  // Automatic realistic blink + involuntary flinch on gunfire/damage
  if (!input.dead) {
    if ((input.pain && state.painBlend < 0.25) || state.recoilKick > 0.72) {
      if (state.blinkProgress <= 0) state.blinkProgress = 0.001;
    }
    if (state.blinkProgress > 0) {
      state.blinkProgress += dt / 0.14;
      if (state.blinkProgress >= 1) {
        state.blinkProgress = 0;
        state.blinkTimer = 2.4 + (Math.sin(time * 17.3) * 0.5 + 0.5) * 3.1;
      }
    } else {
      state.blinkTimer -= dt;
      if (state.blinkTimer <= 0) {
        state.blinkProgress = 0.001;
      }
    }
  } else {
    state.blinkProgress = 0;
  }

  // Micro-saccades & gaze focus
  state.saccadeTimer -= dt;
  if (state.saccadeTimer <= 0) {
    state.saccadeTimer = input.isAds ? 1.8 : 0.85 + Math.abs(Math.sin(time * 9.1)) * 1.9;
    if (input.isAds || input.isFiring) {
      state.targetEyeYaw = 0;
      state.targetEyePitch = THREE.MathUtils.clamp(-input.pitch * 0.22, -0.14, 0.14);
    } else {
      state.targetEyeYaw = Math.sin(time * 13.7) * 0.11;
      state.targetEyePitch = Math.cos(time * 11.3) * 0.05 - input.pitch * 0.15;
    }
  }
  state.eyeYaw = THREE.MathUtils.damp(state.eyeYaw, input.dead ? 0 : state.targetEyeYaw, 26, dt);
  state.eyePitch = THREE.MathUtils.damp(state.eyePitch, input.dead ? 0.08 : state.targetEyePitch, 26, dt);

  f.leftEyePivot.rotation.set(state.eyePitch, state.eyeYaw, 0);
  f.rightEyePivot.rotation.set(state.eyePitch, state.eyeYaw, 0);

  // Compute canonical facial blend shape weights
  const blinkCurve = state.blinkProgress > 0 ? Math.sin(state.blinkProgress * Math.PI) : 0;
  const deadFactor = input.dead ? 1 : 0;
  const knockedFactor = input.knocked && !input.dead ? 1 : 0;
  const breathCycle = 0.42 + Math.sin(state.phase) * 0.24;

  // Map acoustic exertion sound envelope to mouth & facial tension articulation
  const isPainAudio = audioKind === 'pain_grunt';
  const isBreathAudio = audioKind === 'sprint_breath';
  const audioMouthOpen = isBreathAudio ? audioLevel * 0.76 : audioLevel * 0.95;
  const audioGrimace = isPainAudio ? audioLevel * 0.88 : isBreathAudio ? audioLevel * 0.1 : audioLevel * 0.42;
  const audioSquint = isPainAudio ? audioLevel * 0.6 : isBreathAudio ? 0 : audioLevel * 0.28;
  const audioFurrow = isPainAudio ? audioLevel * 0.52 : isBreathAudio ? audioLevel * 0.12 : audioLevel * 0.42;
  const audioCheek = isBreathAudio ? audioLevel * 0.24 : audioLevel * 0.56;

  const bw = state.blendWeights;
  bw.eyeSquint = THREE.MathUtils.clamp(
    state.adsBlend * 0.78 +
      state.firingBlend * 0.42 +
      state.painBlend * 0.88 +
      knockedFactor * 0.52 +
      state.exertionBlend * 0.18 +
      audioSquint,
    0,
    1,
  );
  bw.eyeBlink = THREE.MathUtils.clamp(Math.max(blinkCurve, deadFactor * 0.92), 0, 1);
  bw.browFurrow = THREE.MathUtils.clamp(
    state.adsBlend * 0.72 +
      state.firingBlend * 0.78 +
      state.painBlend * 0.92 +
      knockedFactor * 0.65 +
      state.exertionBlend * 0.28 +
      audioFurrow,
    0,
    1,
  );
  bw.browRaise = THREE.MathUtils.clamp(state.victoryBlend * 0.82 * (1 - state.painBlend), 0, 1);
  bw.mouthExertion = deadFactor
    ? 0.35
    : THREE.MathUtils.clamp(
        Math.max(
          state.exertionBlend * breathCycle + punchEffort * 0.72 + state.firingBlend * 0.26 + knockedFactor * 0.34,
          audioMouthOpen,
        ),
        0,
        1,
      );
  bw.mouthGrimace = THREE.MathUtils.clamp(
    Math.max(state.painBlend * 0.95 + state.firingBlend * 0.52 + knockedFactor * 0.55, audioGrimace),
    0,
    1,
  );
  bw.mouthSmile = THREE.MathUtils.clamp(state.victoryBlend * 0.9 * (1 - state.painBlend) * (1 - audioLevel * 0.8), 0, 1);
  bw.cheekTense = THREE.MathUtils.clamp(
    state.adsBlend * 0.65 + state.firingBlend * 0.74 + state.exertionBlend * 0.25 + audioCheek,
    0,
    1,
  );

  if (input.blendShapeOverrides) {
    for (let i = 0; i < CHARACTER_BLEND_SHAPES.length; i++) {
      const k = CHARACTER_BLEND_SHAPES[i];
      const ov = input.blendShapeOverrides[k];
      if (ov !== undefined) {
        bw[k] = THREE.MathUtils.clamp(ov, 0, 1);
      }
    }
  }

  // Push blend shape weights onto sculpted cranium morphTargetInfluences
  applyCharacterBlendShapeWeights(rig, bw);

  // Synchronize articulated 3D eyelids, eyebrows & jaw with blend shape weights
  const lidClosure = THREE.MathUtils.clamp(Math.max(bw.eyeBlink, bw.eyeSquint * 0.52), 0, 1);
  const upperLidX = THREE.MathUtils.lerp(-0.22, 0.52, lidClosure);
  const lowerLidX = THREE.MathUtils.lerp(0.18, -0.22, Math.max(bw.eyeBlink * 0.55, bw.eyeSquint * 0.85));
  f.leftUpperLid.rotation.x = upperLidX;
  f.rightUpperLid.rotation.x = upperLidX;
  f.leftLowerLid.rotation.x = lowerLidX;
  f.rightLowerLid.rotation.x = lowerLidX;

  const furrowAmt = bw.browFurrow * 0.26;
  const raiseAmt = bw.browRaise * 0.1;
  const lift = bw.browRaise * 0.0042 - bw.browFurrow * 0.0032;
  const browTilt = furrowAmt - raiseAmt;
  f.leftBrow.position.y = 0.022 + lift;
  f.rightBrow.position.y = 0.022 + lift;
  f.leftBrow.rotation.z = 0.11 - browTilt;
  f.rightBrow.rotation.z = -0.11 + browTilt;

  const jawOpen = THREE.MathUtils.clamp(
    bw.mouthExertion * 0.14 + bw.mouthGrimace * 0.16 + bw.mouthSmile * 0.06,
    0,
    0.25,
  );
  f.jawGroup.rotation.x = jawOpen;
  f.upperLip.position.y = 0.099 + bw.mouthGrimace * 0.0024 + bw.mouthExertion * 0.0012;
  f.mouthCavity.scale.y = 0.28 + jawOpen * 4.2;
}

function clampJoint(
  angle: number,
  vel: number,
  min: number,
  max: number,
  bounce = 0.2,
): [number, number] {
  if (angle < min) {
    return [min, vel < 0 ? -vel * bounce : vel];
  }
  if (angle > max) {
    return [max, vel > 0 ? -vel * bounce : vel];
  }
  return [angle, vel];
}

export function createRagdollBodyState(
  originX: number,
  originY: number,
  originZ: number,
  rootYaw: number,
  pelvisLocalY: number,
  impulse: RagdollDeathImpulse | null,
  deathDir: number,
  rig?: SoldierRig,
): RagdollBodyState {
  const imp = impulse ?? { dirX: 0, dirZ: -1, strength: 0.75, isHeadshot: false };
  const cosY = Math.cos(rootYaw);
  const sinY = Math.sin(rootYaw);
  // Convert world hit direction into root-local frame to determine fall direction
  const localHitX = imp.dirX * cosY - imp.dirZ * sinY;
  const localHitZ = imp.dirX * sinY + imp.dirZ * cosY;

  const hsBoost = imp.isHeadshot ? 1.45 : 1.0;
  const launchSpd = (1.6 + imp.strength * 2.4) * hsBoost;
  // Hit pushing along +localHitZ pitches torso backward (-pelvisPitch? Wait: positive localHitZ pushes +Z -> upper body tips toward +Z => +pelvisPitch!)
  const pitchKick = THREE.MathUtils.clamp(localHitZ * 5.2 * imp.strength * hsBoost, -7.2, 7.2);
  const rollKick = THREE.MathUtils.clamp(-localHitX * 4.4 * imp.strength, -5.8, 5.8);
  const twistKick = deathDir * (1.1 + imp.strength * 1.4);

  return {
    initialized: true,
    settled: false,
    elapsed: 0,
    x: originX,
    y: originY + Math.max(0.28, pelvisLocalY),
    z: originZ,
    vx: imp.dirX * launchSpd,
    vy: 1.05 + imp.strength * (imp.isHeadshot ? 1.35 : 0.7),
    vz: imp.dirZ * launchSpd,
    originX,
    originY,
    originZ,
    rootYaw,
    pelvisPitch: rig ? rig.pelvis.rotation.x : 0,
    pelvisYaw: rig ? rig.pelvis.rotation.y : 0,
    pelvisRoll: rig ? rig.pelvis.rotation.z : 0,
    angVelX: Math.abs(pitchKick) < 0.8 ? -4.2 : pitchKick,
    angVelY: twistKick,
    angVelZ: Math.abs(rollKick) < 0.4 ? deathDir * 1.6 : rollKick,
    torsoPitch: rig ? rig.torso.rotation.x : 0.08,
    torsoVelPitch: pitchKick * 0.85,
    torsoYaw: rig ? rig.torso.rotation.y : 0,
    torsoVelYaw: twistKick * 0.7,
    torsoRoll: rig ? rig.torso.rotation.z : 0,
    torsoVelRoll: rollKick * 0.65,
    headPitch: rig ? rig.head.rotation.x : 0,
    headVelPitch: imp.isHeadshot ? pitchKick * 1.6 : pitchKick * 0.5,
    headYaw: rig ? rig.head.rotation.y : 0,
    headVelYaw: imp.isHeadshot ? deathDir * 5.5 : deathDir * 1.8,
    headRoll: rig ? rig.head.rotation.z : 0,
    headVelRoll: rollKick * 0.9,
    lArmX: rig ? rig.leftArm.rotation.x : -0.35,
    lArmVelX: -2.4 * imp.strength,
    lArmZ: rig ? rig.leftArm.rotation.z : -0.15,
    lArmVelZ: -2.8 - Math.random() * 1.4,
    lElbowX: rig ? rig.leftForearm.rotation.x : -0.35,
    lElbowVelX: -1.8,
    rArmX: rig ? rig.rightArm.rotation.x : -0.35,
    rArmVelX: -2.0 * imp.strength,
    rArmZ: rig ? rig.rightArm.rotation.z : 0.15,
    rArmVelZ: 2.8 + Math.random() * 1.4,
    rElbowX: rig ? rig.rightForearm.rotation.x : -0.35,
    rElbowVelX: -1.8,
    lHipX: rig ? rig.leftLeg.rotation.x : -0.15,
    lHipVelX: -1.6 + pitchKick * 0.3,
    lHipZ: rig ? rig.leftLeg.rotation.z : -0.08,
    lHipVelZ: -1.2,
    lKneeX: rig ? rig.leftShin.rotation.x : 0.25,
    lKneeVelX: 2.6,
    rHipX: rig ? rig.rightLeg.rotation.x : 0.1,
    rHipVelX: 1.4 + pitchKick * 0.3,
    rHipZ: rig ? rig.rightLeg.rotation.z : 0.08,
    rHipVelZ: 1.2,
    rKneeX: rig ? rig.rightShin.rotation.x : 0.25,
    rKneeVelX: 2.2,
  };
}

/**
 * Advances articulated ragdoll physics with terrain height/normal collision,
 * contact torque response, slope sliding friction, and anatomical joint constraints.
 */
export function stepRagdollPhysics(
  r: RagdollBodyState,
  dt: number,
  terrainHeightAt: (x: number, z: number) => number,
  terrainNormalAt?: (x: number, z: number) => TerrainNormal,
) {
  const clampedDt = Math.min(0.05, Math.max(0.0005, dt));
  const subSteps = clampedDt > 0.022 ? 2 : 1;
  const subDt = clampedDt / subSteps;
  const gravity = -18.5;

  for (let step = 0; step < subSteps; step++) {
    r.elapsed += subDt;

    // Linear pelvis dynamics
    const prevVx = r.vx;
    const prevVy = r.vy;
    const prevVz = r.vz;
    r.vy += gravity * subDt;
    r.x += r.vx * subDt;
    r.y += r.vy * subDt;
    r.z += r.vz * subDt;

    // Angular pelvis integration
    r.pelvisPitch += r.angVelX * subDt;
    r.pelvisYaw += r.angVelY * subDt;
    r.pelvisRoll += r.angVelZ * subDt;

    // Update pelvis world quaternion
    _ePelvis.set(r.pelvisPitch, r.pelvisYaw, r.pelvisRoll, 'XYZ');
    _qPelvis.setFromEuler(_ePelvis);
    _qRootYaw.setFromAxisAngle(_yAxis, r.rootYaw);
    _qWorldPelvis.copy(_qRootYaw).multiply(_qPelvis);

    _eLimb.set(r.torsoPitch, r.torsoYaw, r.torsoRoll, 'XYZ');
    _qTorso.setFromEuler(_eLimb);
    _eLimb.set(r.headPitch, r.headYaw, r.headRoll, 'XYZ');
    _qHead.setFromEuler(_eLimb);

    // Build 5 collision probes in world space & accumulate normal contact / torque responses
    let anyGroundContact = false;
    let totalPushY = 0;
    let maxPen = 0;
    let torqueLocalX = 0;
    let torqueLocalZ = 0;

    const testProbe = (
      lx: number,
      ly: number,
      lz: number,
      radius: number,
      pushWeight: number,
      torqueWeight: number,
    ) => {
      // Transform local offset relative to pelvis into world space
      _vRel.set(lx, ly, lz).applyQuaternion(_qPelvis);
      _vProbe.copy(_vRel).applyQuaternion(_qRootYaw);
      const wx = r.x + _vProbe.x;
      const wy = r.y + _vProbe.y;
      const wz = r.z + _vProbe.z;
      const gH = terrainHeightAt(wx, wz);
      const pen = gH + radius - wy;
      if (pen > 0) {
        anyGroundContact = true;
        if (pen > maxPen) maxPen = pen;
        totalPushY += pen * pushWeight;
        // Torque tau = r_local x (0, Fn, 0) => (-r_local.z * Fn, 0, r_local.x * Fn)
        const fn = Math.min(0.35, pen) * torqueWeight;
        torqueLocalX += -_vRel.z * fn;
        torqueLocalZ += _vRel.x * fn;
      }
    };

    // 1. Pelvis core
    testProbe(0, 0, 0, 0.16, 0.9, 0.0);
    // 2. Upper chest
    _vProbe.set(0, 0.44, 0).applyQuaternion(_qTorso);
    testProbe(_vProbe.x, _vProbe.y, _vProbe.z, 0.16, 0.55, 24);
    // 3. Head
    _vProbe.set(0, 0.74, 0).applyQuaternion(_qTorso);
    testProbe(_vProbe.x, _vProbe.y, _vProbe.z, 0.13, 0.48, 28);
    // 4. Left leg foot/shin probe
    const lShinZ = -RIG_THIGH_LEN * Math.sin(r.lHipX) - RIG_SHIN_LEN * Math.sin(r.lHipX + r.lKneeX);
    const lShinY = -RIG_THIGH_LEN * Math.cos(r.lHipX) - RIG_SHIN_LEN * Math.cos(r.lHipX + r.lKneeX);
    testProbe(-RIG_HIP_HALF_WIDTH, lShinY, lShinZ, 0.11, 0.42, 18);
    // 5. Right leg foot/shin probe
    const rShinZ = -RIG_THIGH_LEN * Math.sin(r.rHipX) - RIG_SHIN_LEN * Math.sin(r.rHipX + r.rKneeX);
    const rShinY = -RIG_THIGH_LEN * Math.cos(r.rHipX) - RIG_SHIN_LEN * Math.cos(r.rHipX + r.rKneeX);
    testProbe(RIG_HIP_HALF_WIDTH, rShinY, rShinZ, 0.11, 0.42, 18);

    // Guarantee pelvis itself never sinks beneath local ground height + radius
    const centerGround = terrainHeightAt(r.x, r.z);
    const centerMinY = centerGround + 0.16;

    if (anyGroundContact) {
      const lift = Math.min(maxPen * 1.05, totalPushY);
      r.y += lift;
      if (r.y < centerMinY) r.y = centerMinY;

      if (r.vy < 0) {
        r.vy = r.vy < -1.8 ? -r.vy * 0.16 : 0;
      }

      // Torque aligns body naturally onto terrain slope
      r.angVelX += torqueLocalX * subDt * 3.8;
      r.angVelZ += torqueLocalZ * subDt * 3.8;

      // Ground friction + mild slope sliding
      const frictionDecay = Math.exp(-8.5 * subDt);
      r.vx *= frictionDecay;
      r.vz *= frictionDecay;
      const angFriction = Math.exp(-6.2 * subDt);
      r.angVelX *= angFriction;
      r.angVelY *= Math.exp(-7.5 * subDt);
      r.angVelZ *= angFriction;

      if (terrainNormalAt) {
        const n = terrainNormalAt(r.x, r.z);
        // Steep slopes slide slightly downhill
        if (n.ny < 0.94) {
          r.vx += n.nx * 5.2 * subDt;
          r.vz += n.nz * 5.2 * subDt;
        }
      }
    } else if (r.y < centerMinY) {
      r.y = centerMinY;
      if (r.vy < 0) r.vy = 0;
    }

    // Air drag
    const airDrag = Math.exp(-1.1 * subDt);
    r.vx *= airDrag;
    r.vz *= airDrag;
    r.angVelX *= Math.exp(-1.4 * subDt);
    r.angVelY *= Math.exp(-2.2 * subDt);
    r.angVelZ *= Math.exp(-1.4 * subDt);

    // Inertial limb reaction from pelvis deceleration (impact slap!)
    const accelX = (r.vx - prevVx) / subDt;
    const accelY = (r.vy - prevVy) / subDt;
    const accelZ = (r.vz - prevVz) / subDt;
    const impactForce = THREE.MathUtils.clamp((Math.abs(accelY) - 12) * 0.035, 0, 2.5);

    const limbDamp = Math.exp((anyGroundContact ? -7.5 : -2.6) * subDt);
    const springReturn = anyGroundContact ? 6.5 : 1.8;

    // Spine / torso joint
    r.torsoVelPitch += (-r.torsoPitch * springReturn + impactForce * 1.8 + (accelZ * 0.02)) * subDt;
    r.torsoVelYaw += (-r.torsoYaw * 4.5) * subDt;
    r.torsoVelRoll += (-r.torsoRoll * 5.0 - accelX * 0.02) * subDt;
    r.torsoVelPitch *= limbDamp;
    r.torsoVelYaw *= limbDamp;
    r.torsoVelRoll *= limbDamp;
    [r.torsoPitch, r.torsoVelPitch] = clampJoint(
      r.torsoPitch + r.torsoVelPitch * subDt,
      r.torsoVelPitch,
      -0.48,
      0.72,
    );
    [r.torsoYaw, r.torsoVelYaw] = clampJoint(
      r.torsoYaw + r.torsoVelYaw * subDt,
      r.torsoVelYaw,
      -0.52,
      0.52,
    );
    [r.torsoRoll, r.torsoVelRoll] = clampJoint(
      r.torsoRoll + r.torsoVelRoll * subDt,
      r.torsoVelRoll,
      -0.45,
      0.45,
    );

    // Head joint
    r.headVelPitch += (-r.headPitch * 5.0 + impactForce * 2.4) * subDt;
    r.headVelYaw += (-r.headYaw * 3.5) * subDt;
    r.headVelRoll += (-r.headRoll * 4.5) * subDt;
    r.headVelPitch *= limbDamp;
    r.headVelYaw *= limbDamp;
    r.headVelRoll *= limbDamp;
    [r.headPitch, r.headVelPitch] = clampJoint(
      r.headPitch + r.headVelPitch * subDt,
      r.headVelPitch,
      -0.62,
      0.62,
    );
    [r.headYaw, r.headVelYaw] = clampJoint(
      r.headYaw + r.headVelYaw * subDt,
      r.headVelYaw,
      -0.85,
      0.85,
    );
    [r.headRoll, r.headVelRoll] = clampJoint(
      r.headRoll + r.headVelRoll * subDt,
      r.headVelRoll,
      -0.48,
      0.48,
    );

    // Left & Right Arms splay outward realistically
    r.lArmVelX += ((-0.35 - r.lArmX) * 3.2 - impactForce * 1.4) * subDt;
    r.lArmVelZ += ((-0.88 - r.lArmZ) * 4.0) * subDt;
    r.lElbowVelX += ((-0.52 - r.lElbowX) * 5.0) * subDt;
    r.rArmVelX += ((-0.42 - r.rArmX) * 3.2 - impactForce * 1.2) * subDt;
    r.rArmVelZ += ((0.82 - r.rArmZ) * 4.0) * subDt;
    r.rElbowVelX += ((-0.48 - r.rElbowX) * 5.0) * subDt;

    r.lArmVelX *= limbDamp;
    r.lArmVelZ *= limbDamp;
    r.lElbowVelX *= limbDamp;
    r.rArmVelX *= limbDamp;
    r.rArmVelZ *= limbDamp;
    r.rElbowVelX *= limbDamp;

    [r.lArmX, r.lArmVelX] = clampJoint(r.lArmX + r.lArmVelX * subDt, r.lArmVelX, -2.3, 0.85);
    [r.lArmZ, r.lArmVelZ] = clampJoint(r.lArmZ + r.lArmVelZ * subDt, r.lArmVelZ, -1.55, 0.12);
    [r.lElbowX, r.lElbowVelX] = clampJoint(r.lElbowX + r.lElbowVelX * subDt, r.lElbowVelX, -1.85, -0.1);
    [r.rArmX, r.rArmVelX] = clampJoint(r.rArmX + r.rArmVelX * subDt, r.rArmVelX, -2.3, 0.85);
    [r.rArmZ, r.rArmVelZ] = clampJoint(r.rArmZ + r.rArmVelZ * subDt, r.rArmVelZ, -0.12, 1.55);
    [r.rElbowX, r.rElbowVelX] = clampJoint(r.rElbowX + r.rElbowVelX * subDt, r.rElbowVelX, -1.85, -0.1);

    // Left & Right Legs relax & splay slightly on impact
    r.lHipVelX += ((0.12 - r.lHipX) * 3.8) * subDt;
    r.lHipVelZ += ((-0.22 - r.lHipZ) * 4.2) * subDt;
    r.lKneeVelX += ((0.42 - r.lKneeX) * 4.6 + impactForce * 1.6) * subDt;
    r.rHipVelX += ((-0.16 - r.rHipX) * 3.8) * subDt;
    r.rHipVelZ += ((0.2 - r.rHipZ) * 4.2) * subDt;
    r.rKneeVelX += ((0.28 - r.rKneeX) * 4.6 + impactForce * 1.4) * subDt;

    r.lHipVelX *= limbDamp;
    r.lHipVelZ *= limbDamp;
    r.lKneeVelX *= limbDamp;
    r.rHipVelX *= limbDamp;
    r.rHipVelZ *= limbDamp;
    r.rKneeVelX *= limbDamp;

    [r.lHipX, r.lHipVelX] = clampJoint(r.lHipX + r.lHipVelX * subDt, r.lHipVelX, -1.35, 0.78);
    [r.lHipZ, r.lHipVelZ] = clampJoint(r.lHipZ + r.lHipVelZ * subDt, r.lHipVelZ, -0.55, 0.1);
    [r.lKneeX, r.lKneeVelX] = clampJoint(r.lKneeX + r.lKneeVelX * subDt, r.lKneeVelX, 0.06, 2.05);
    [r.rHipX, r.rHipVelX] = clampJoint(r.rHipX + r.rHipVelX * subDt, r.rHipVelX, -1.35, 0.78);
    [r.rHipZ, r.rHipVelZ] = clampJoint(r.rHipZ + r.rHipVelZ * subDt, r.rHipVelZ, -0.1, 0.55);
    [r.rKneeX, r.rKneeVelX] = clampJoint(r.rKneeX + r.rKneeVelX * subDt, r.rKneeVelX, 0.06, 2.05);

    // Check settling condition
    const linearSpd = Math.hypot(r.vx, r.vy, r.vz);
    const angularSpd = Math.hypot(r.angVelX, r.angVelY, r.angVelZ);
    if (r.elapsed > 0.45 && anyGroundContact && linearSpd < 0.14 && angularSpd < 0.25) {
      r.settled = true;
    }
  }
}

export function updateSoldierMotion(
  rig: SoldierRig,
  state: CharacterMotionState,
  input: MotionInput,
) {
  const { dt, time } = input;

  // Handle articulated Ragdoll Physics on Death
  if (input.dead) {
    state.deathTimer += dt;
    const originX = input.worldX ?? rig.root.position.x;
    const originY = input.worldY ?? rig.root.position.y;
    const originZ = input.worldZ ?? rig.root.position.z;
    const rootYaw = input.rootYaw ?? rig.root.rotation.y;

    if (!state.ragdoll) {
      state.ragdoll = createRagdollBodyState(
        originX,
        originY,
        originZ,
        rootYaw,
        rig.pelvis.position.y,
        state.pendingDeathImpulse,
        state.deathDir,
        rig,
      );
      state.pendingDeathImpulse = null;
    }

    const r = state.ragdoll;
    const heightSampler = input.terrainHeightAt ?? (() => originY);
    stepRagdollPhysics(r, dt, heightSampler, input.terrainNormalAt);

    // Map world pelvis displacement back into rig.root local space
    const dx = r.x - r.originX;
    const dy = r.y - r.originY;
    const dz = r.z - r.originZ;
    const cosY = Math.cos(r.rootYaw);
    const sinY = Math.sin(r.rootYaw);
    const localPelvisX = dx * cosY - dz * sinY;
    const localPelvisZ = dx * sinY + dz * cosY;

    rig.root.rotation.x = 0;
    rig.root.rotation.z = 0;
    rig.pelvis.position.set(localPelvisX, dy, localPelvisZ);
    rig.pelvis.rotation.set(r.pelvisPitch, r.pelvisYaw, r.pelvisRoll);

    rig.torso.rotation.set(r.torsoPitch, r.torsoYaw, r.torsoRoll);
    rig.head.rotation.set(r.headPitch, r.headYaw, r.headRoll);

    rig.leftArm.rotation.set(r.lArmX, 0, r.lArmZ);
    rig.leftForearm.rotation.set(r.lElbowX, 0, 0);
    rig.rightArm.rotation.set(r.rArmX, 0, r.rArmZ);
    rig.rightForearm.rotation.set(r.rElbowX, 0, 0);

    // Attach legs cleanly to rotated pelvis hip sockets
    _qPelvis.setFromEuler(rig.pelvis.rotation);
    _vHipL.set(-RIG_HIP_HALF_WIDTH, 0, 0).applyQuaternion(_qPelvis).add(rig.pelvis.position);
    rig.leftLeg.position.copy(_vHipL);
    _eLimb.set(r.lHipX, 0, r.lHipZ);
    _qLimb.setFromEuler(_eLimb);
    rig.leftLeg.quaternion.copy(_qPelvis).multiply(_qLimb);

    _vHipR.set(RIG_HIP_HALF_WIDTH, 0, 0).applyQuaternion(_qPelvis).add(rig.pelvis.position);
    rig.rightLeg.position.copy(_vHipR);
    _eLimb.set(r.rHipX, 0, r.rHipZ);
    _qLimb.setFromEuler(_eLimb);
    rig.rightLeg.quaternion.copy(_qPelvis).multiply(_qLimb);

    rig.leftShin.rotation.set(r.lKneeX, 0, 0);
    rig.rightShin.rotation.set(r.rKneeX, 0, 0);
    rig.leftFoot.rotation.set(0.28, 0, 0);
    rig.rightFoot.rotation.set(0.28, 0, 0);
    updateFacialExpressions(rig, state, input);
    return;
  }

  // Clear ragdoll & reset death tilt cleanly if alive / respawned (TDM)
  state.deathTimer = 0;
  state.ragdoll = null;
  state.pendingDeathImpulse = null;
  rig.root.rotation.x = THREE.MathUtils.damp(rig.root.rotation.x, 0, 14, dt);
  rig.root.rotation.z = THREE.MathUtils.damp(rig.root.rotation.z, 0, 14, dt);

  // Smooth state weights
  state.crouchBlend = THREE.MathUtils.damp(state.crouchBlend, !input.knocked && input.stance === 'crouch' ? 1 : 0, 12, dt);
  state.proneBlend = THREE.MathUtils.damp(state.proneBlend, !input.knocked && input.stance === 'prone' ? 1 : 0, 10, dt);
  state.knockedBlend = THREE.MathUtils.damp(state.knockedBlend, input.knocked ? 1 : 0, 11, dt);
  state.swimBlend = THREE.MathUtils.damp(state.swimBlend, !input.knocked && input.stance === 'swim' ? 1 : 0, 9, dt);
  state.airBlend = THREE.MathUtils.damp(state.airBlend, !input.grounded && !input.inFreefall && !input.inParachute ? 1 : 0, 12, dt);
  state.chuteBlend = THREE.MathUtils.damp(state.chuteBlend, input.inParachute ? 1 : 0, 10, dt);
  state.freefallBlend = THREE.MathUtils.damp(state.freefallBlend, input.inFreefall ? 1 : 0, 10, dt);

  // Damped spring landing impact
  if (state.landingVel > 0 || state.landingDip > 0.001) {
    state.landingDip += state.landingVel * dt;
    state.landingVel -= state.landingDip * 46 * dt;
    state.landingVel *= Math.exp(-10 * dt);
    if (state.landingDip < 0) state.landingDip = 0;
  }
  state.recoilKick = THREE.MathUtils.damp(state.recoilKick, 0, 16, dt);
  if (state.punchTimer > 0) state.punchTimer = Math.max(0, state.punchTimer - dt);

  // Stride phase progression
  const normSpeed = THREE.MathUtils.clamp(input.speed / 7.2, 0, 1.55);
  state.blendSpeed = THREE.MathUtils.damp(state.blendSpeed, normSpeed, 11, dt);
  const freq = input.knocked
    ? 4.8
    : input.stance === 'prone'
    ? 5.6
    : input.isSprinting
    ? 12.8
    : 8.6;
  state.phase += dt * freq * Math.max(0.25, state.blendSpeed);

  const sinP = Math.sin(state.phase);
  const cosP = Math.cos(state.phase);
  const moveFactor = Math.min(1, state.blendSpeed);
  const sprintFactor = input.isSprinting && moveFactor > 0.4 ? 1 : 0;
  const uprightFactor = Math.max(0, 1 - state.proneBlend - state.knockedBlend - state.swimBlend);

  // Lateral lean during strafing
  state.leanAngle = THREE.MathUtils.damp(state.leanAngle, -input.strafeInput * 0.085, 10, dt);

  // --- Base Standing / Moving Gait with Natural Pelvic Weight Shift & Counter-Torsion ---
  const breath = Math.sin(time * 2.3) * 0.015;
  const stepBounce = Math.abs(sinP) * 0.055 * moveFactor * (1 + sprintFactor * 0.45);
  let pelvisY = 0.93 + stepBounce - state.landingDip * 0.24 + breath * 0.35;
  const pelvisOffsetX = -cosP * 0.022 * moveFactor * uprightFactor;
  let pelvisPitch = 0;
  const pelvisYaw = sinP * (0.085 + sprintFactor * 0.055) * moveFactor * uprightFactor;
  const pelvisGaitRoll = cosP * (0.038 + sprintFactor * 0.024) * moveFactor * uprightFactor;
  let torsoPitch = (0.04 + 0.24 * sprintFactor) * moveFactor + breath * 0.6;
  let torsoYaw = -sinP * (0.1 + sprintFactor * 0.07) * moveFactor * uprightFactor * (input.hasWeapon ? 0.35 : 1.0);

  // Leg gait with true knee flexion and heel-strike / stance / toe-off ankle articulation
  const legSwingAmp = (0.56 + sprintFactor * 0.24) * moveFactor;
  let lHipX = sinP * legSwingAmp;
  let rHipX = -sinP * legSwingAmp;
  // Knee bends sharply during forward swing recovery, nearly straight on stance push-off
  let lKneeX = (Math.max(0, -cosP) * 0.85 + 0.12) * moveFactor + state.landingDip * 0.95;
  let rKneeX = (Math.max(0, cosP) * 0.85 + 0.12) * moveFactor + state.landingDip * 0.95;
  // Heel-strike dorsiflexes toes upward (-); push-off plantarflexes toes downward (+)
  const lHeelStrike = Math.max(0, -sinP) * -0.22;
  const lPushOff = Math.max(0, sinP) * 0.32;
  const rHeelStrike = Math.max(0, sinP) * -0.22;
  const rPushOff = Math.max(0, -sinP) * 0.32;
  let lAnkleX = (-lHipX * 0.26 - lKneeX * 0.24 + lHeelStrike + lPushOff) * moveFactor;
  let rAnkleX = (-rHipX * 0.26 - rKneeX * 0.24 + rHeelStrike + rPushOff) * moveFactor;

  // --- Blend in Crouch ---
  if (state.crouchBlend > 0.005) {
    const c = state.crouchBlend;
    pelvisY = THREE.MathUtils.lerp(pelvisY, 0.62 + Math.abs(sinP) * 0.025 * moveFactor, c);
    torsoPitch = THREE.MathUtils.lerp(torsoPitch, 0.28, c);
    lHipX = THREE.MathUtils.lerp(lHipX, -1.05 + sinP * 0.32 * moveFactor, c);
    rHipX = THREE.MathUtils.lerp(rHipX, -0.82 - sinP * 0.32 * moveFactor, c);
    lKneeX = THREE.MathUtils.lerp(lKneeX, 1.55 + Math.max(0, -cosP) * 0.35 * moveFactor, c);
    rKneeX = THREE.MathUtils.lerp(rKneeX, 1.48 + Math.max(0, cosP) * 0.35 * moveFactor, c);
    lAnkleX = THREE.MathUtils.lerp(lAnkleX, -0.45, c);
    rAnkleX = THREE.MathUtils.lerp(rAnkleX, -0.58, c);
  }

  // --- Blend in Prone / Army Crawl ---
  if (state.proneBlend > 0.005) {
    const p = state.proneBlend;
    pelvisY = THREE.MathUtils.lerp(pelvisY, 0.22 + Math.abs(sinP) * 0.02 * moveFactor, p);
    pelvisPitch = THREE.MathUtils.lerp(pelvisPitch, 1.46, p);
    torsoPitch = THREE.MathUtils.lerp(torsoPitch, -0.34, p);
    lHipX = THREE.MathUtils.lerp(lHipX, 0.12 - Math.max(0, sinP) * 0.35 * moveFactor, p);
    rHipX = THREE.MathUtils.lerp(rHipX, 0.12 - Math.max(0, -sinP) * 0.35 * moveFactor, p);
    lKneeX = THREE.MathUtils.lerp(lKneeX, 0.18 + Math.max(0, sinP) * 0.55 * moveFactor, p);
    rKneeX = THREE.MathUtils.lerp(rKneeX, 0.18 + Math.max(0, -sinP) * 0.55 * moveFactor, p);
  }

  // --- Blend in Knocked-Down (DBNO) Hands-and-Knees Crawl ---
  if (state.knockedBlend > 0.005) {
    const k = state.knockedBlend;
    const crawl = Math.sin(time * 5.0) * moveFactor;
    pelvisY = THREE.MathUtils.lerp(pelvisY, 0.42 + Math.abs(crawl) * 0.02, k);
    pelvisPitch = THREE.MathUtils.lerp(pelvisPitch, 1.05, k);
    torsoPitch = THREE.MathUtils.lerp(torsoPitch, -0.18, k);
    lHipX = THREE.MathUtils.lerp(lHipX, -0.92 + crawl * 0.24, k);
    rHipX = THREE.MathUtils.lerp(rHipX, -0.92 - crawl * 0.24, k);
    lKneeX = THREE.MathUtils.lerp(lKneeX, 2.08, k);
    rKneeX = THREE.MathUtils.lerp(rKneeX, 2.08, k);
  }

  // --- Blend in Airborne Jump Tuck ---
  if (state.airBlend > 0.005) {
    const a = state.airBlend;
    const tuck = THREE.MathUtils.clamp(1 - Math.abs(input.vy) * 0.08, 0.25, 1);
    lHipX = THREE.MathUtils.lerp(lHipX, -0.58 * tuck - 0.15, a);
    rHipX = THREE.MathUtils.lerp(rHipX, -0.25 * tuck + 0.1, a);
    lKneeX = THREE.MathUtils.lerp(lKneeX, 1.05 * tuck + 0.2, a);
    rKneeX = THREE.MathUtils.lerp(rKneeX, 0.72 * tuck + 0.15, a);
    torsoPitch = THREE.MathUtils.lerp(torsoPitch, 0.16, a);
  }

  // --- Blend in Swimming ---
  if (state.swimBlend > 0.005) {
    const s = state.swimBlend;
    pelvisY = THREE.MathUtils.lerp(pelvisY, 0.35 + Math.sin(time * 3.2) * 0.04, s);
    pelvisPitch = THREE.MathUtils.lerp(pelvisPitch, 1.28, s);
    lHipX = THREE.MathUtils.lerp(lHipX, Math.sin(time * 8) * 0.45, s);
    rHipX = THREE.MathUtils.lerp(rHipX, -Math.sin(time * 8) * 0.45, s);
    lKneeX = THREE.MathUtils.lerp(lKneeX, 0.35, s);
    rKneeX = THREE.MathUtils.lerp(rKneeX, 0.35, s);
  }

  // --- Blend in Freefall Skydiving ---
  if (state.freefallBlend > 0.005) {
    const f = state.freefallBlend;
    pelvisY = THREE.MathUtils.lerp(pelvisY, 0.88, f);
    pelvisPitch = THREE.MathUtils.lerp(pelvisPitch, 1.38 + Math.sin(time * 6) * 0.05, f);
    lHipX = THREE.MathUtils.lerp(lHipX, -0.18 + Math.sin(time * 9) * 0.12, f);
    rHipX = THREE.MathUtils.lerp(rHipX, -0.18 - Math.sin(time * 9) * 0.12, f);
    lKneeX = THREE.MathUtils.lerp(lKneeX, 0.52, f);
    rKneeX = THREE.MathUtils.lerp(rKneeX, 0.52, f);
  }

  // --- Blend in Parachute Hang ---
  if (state.chuteBlend > 0.005) {
    const ch = state.chuteBlend;
    pelvisY = THREE.MathUtils.lerp(pelvisY, 0.9, ch);
    pelvisPitch = THREE.MathUtils.lerp(pelvisPitch, 0.08 + Math.sin(time * 2.2) * 0.04, ch);
    lHipX = THREE.MathUtils.lerp(lHipX, -0.35, ch);
    rHipX = THREE.MathUtils.lerp(rHipX, -0.22, ch);
    lKneeX = THREE.MathUtils.lerp(lKneeX, 0.65, ch);
    rKneeX = THREE.MathUtils.lerp(rKneeX, 0.55, ch);
  }

  // --- Blended Two-Bone Leg Inverse Kinematics (Terrain Foot Alignment) ---
  const wantIk =
    input.grounded &&
    !input.inFreefall &&
    !input.inParachute &&
    !input.knocked &&
    input.stance !== 'swim' &&
    input.stance !== 'prone' &&
    input.terrainHeightAt !== undefined
      ? 1
      : 0;
  state.ikBlend = THREE.MathUtils.damp(state.ikBlend, wantIk, 12, dt);

  let finalPelvisY = pelvisY;
  let finalHipL = lHipX + pelvisPitch * 0.75;
  let finalHipR = rHipX + pelvisPitch * 0.75;
  let finalKneeL = lKneeX;
  let finalKneeR = rKneeX;
  let finalAnkleL = lAnkleX;
  let finalAnkleR = rAnkleX;
  let finalRollL = 0;
  let finalRollR = 0;
  let pelvisSlopeRoll = 0;

  if (
    state.ikBlend > 0.01 &&
    input.terrainHeightAt &&
    input.worldX !== undefined &&
    input.worldY !== undefined &&
    input.worldZ !== undefined
  ) {
    const rootYaw = input.rootYaw ?? rig.root.rotation.y;
    const cosY = Math.cos(rootYaw);
    const sinY = Math.sin(rootYaw);

    // Forward kinematics of procedural gait ankles in sagittal plane
    const procFwdL = -RIG_THIGH_LEN * Math.sin(finalHipL) - RIG_SHIN_LEN * Math.sin(finalHipL + lKneeX);
    const procDownL = RIG_THIGH_LEN * Math.cos(finalHipL) + RIG_SHIN_LEN * Math.cos(finalHipL + lKneeX);
    const procClearanceL = Math.max(0, pelvisY - procDownL - RIG_SOLE_HEIGHT);

    const procFwdR = -RIG_THIGH_LEN * Math.sin(finalHipR) - RIG_SHIN_LEN * Math.sin(finalHipR + rKneeX);
    const procDownR = RIG_THIGH_LEN * Math.cos(finalHipR) + RIG_SHIN_LEN * Math.cos(finalHipR + rKneeX);
    const procClearanceR = Math.max(0, pelvisY - procDownR - RIG_SOLE_HEIGHT);

    // World (x, z) coordinates beneath left & right feet
    const wxL = input.worldX + -RIG_HIP_HALF_WIDTH * cosY + procFwdL * sinY;
    const wzL = input.worldZ - -RIG_HIP_HALF_WIDTH * sinY + procFwdL * cosY;
    const wxR = input.worldX + RIG_HIP_HALF_WIDTH * cosY + procFwdR * sinY;
    const wzR = input.worldZ - RIG_HIP_HALF_WIDTH * sinY + procFwdR * cosY;

    const dHL = THREE.MathUtils.clamp(input.terrainHeightAt(wxL, wzL) - input.worldY, -0.38, 0.38);
    const dHR = THREE.MathUtils.clamp(input.terrainHeightAt(wxR, wzR) - input.worldY, -0.38, 0.38);

    state.ikFootHeightL = THREE.MathUtils.damp(state.ikFootHeightL, dHL, 18, dt);
    state.ikFootHeightR = THREE.MathUtils.damp(state.ikFootHeightR, dHR, 18, dt);

    // Lower pelvis to lowest planted foot so downhill leg never floats above slope
    const targetPelvisOffset = Math.max(-0.34, Math.min(0, Math.min(state.ikFootHeightL, state.ikFootHeightR)));
    state.ikPelvisOffset = THREE.MathUtils.damp(state.ikPelvisOffset, targetPelvisOffset, 16, dt);

    const ikPelvisY = Math.max(0.24, pelvisY + state.ikPelvisOffset);
    const desiredAnkleYL = state.ikFootHeightL + RIG_SOLE_HEIGHT + procClearanceL;
    const desiredAnkleYR = state.ikFootHeightR + RIG_SOLE_HEIGHT + procClearanceR;

    const targetDownL = Math.max(0.18, ikPelvisY - desiredAnkleYL);
    const targetDownR = Math.max(0.18, ikPelvisY - desiredAnkleYR);

    const ikL = solveTwoBoneLegIK(procFwdL, targetDownL);
    const ikR = solveTwoBoneLegIK(procFwdR, targetDownR);

    finalPelvisY = THREE.MathUtils.lerp(pelvisY, ikPelvisY, state.ikBlend);
    finalHipL = THREE.MathUtils.lerp(finalHipL, ikL.hipX, state.ikBlend);
    finalHipR = THREE.MathUtils.lerp(finalHipR, ikR.hipX, state.ikBlend);
    finalKneeL = THREE.MathUtils.lerp(lKneeX, ikL.kneeX, state.ikBlend);
    finalKneeR = THREE.MathUtils.lerp(rKneeX, ikR.kneeX, state.ikBlend);

    // Subtle pelvic hip shift on uneven footing
    pelvisSlopeRoll = THREE.MathUtils.clamp((state.ikFootHeightL - state.ikFootHeightR) * 0.25, -0.09, 0.09) * state.ikBlend;

    // Terrain normal ankle alignment when feet are near ground contact
    if (input.terrainNormalAt) {
      const nL = input.terrainNormalAt(wxL, wzL);
      const nR = input.terrainNormalAt(wxR, wzR);
      const alignL = computeTerrainFootAlignment(nL, rootYaw, finalHipL + finalKneeL);
      const alignR = computeTerrainFootAlignment(nR, rootYaw, finalHipR + finalKneeR);

      const contactWeightL = THREE.MathUtils.clamp(1 - procClearanceL / 0.08, 0, 1) * state.ikBlend;
      const contactWeightR = THREE.MathUtils.clamp(1 - procClearanceR / 0.08, 0, 1) * state.ikBlend;

      state.ikFootPitchL = THREE.MathUtils.damp(state.ikFootPitchL, alignL.ankleX, 16, dt);
      state.ikFootRollL = THREE.MathUtils.damp(state.ikFootRollL, alignL.ankleZ, 16, dt);
      state.ikFootPitchR = THREE.MathUtils.damp(state.ikFootPitchR, alignR.ankleX, 16, dt);
      state.ikFootRollR = THREE.MathUtils.damp(state.ikFootRollR, alignR.ankleZ, 16, dt);

      finalAnkleL = THREE.MathUtils.lerp(lAnkleX, state.ikFootPitchL, contactWeightL);
      finalAnkleR = THREE.MathUtils.lerp(rAnkleX, state.ikFootPitchR, contactWeightR);
      finalRollL = state.ikFootRollL * contactWeightL;
      finalRollR = state.ikFootRollR * contactWeightR;
    }
  } else {
    state.ikPelvisOffset = THREE.MathUtils.damp(state.ikPelvisOffset, 0, 14, dt);
  }

  // Apply Pelvis & Spine & Legs
  rig.pelvis.position.set(pelvisOffsetX, finalPelvisY, 0);
  rig.pelvis.rotation.set(pelvisPitch, pelvisYaw, state.leanAngle * 0.5 + pelvisSlopeRoll + pelvisGaitRoll);

  // Recoil kicks torso back slightly
  torsoPitch -= state.recoilKick * 0.12;

  // Melee Punch torso twist
  let punchFwdR = 0;
  let punchFwdL = 0;
  if (state.punchTimer > 0) {
    const pNorm = Math.sin((state.punchTimer / 0.34) * Math.PI);
    torsoYaw += state.punchHand * pNorm * 0.48;
    if (state.punchHand === 1) punchFwdR = pNorm;
    else punchFwdL = pNorm;
  }

  rig.torso.rotation.set(torsoPitch, torsoYaw, state.leanAngle - pelvisGaitRoll * 0.4);
  rig.head.rotation.set(
    THREE.MathUtils.clamp(-input.pitch * 0.48 - torsoPitch * 0.52 + state.knockedBlend * -0.65, -0.75, 0.65),
    -torsoYaw * 0.65 + Math.sin(time * 0.75) * 0.04 * (1 - moveFactor),
    -state.leanAngle * 0.55,
  );

  // Left & Right Leg Hierarchy (tracks pelvic lateral shift & axial swivel)
  const hipSwivelX = Math.sin(pelvisYaw) * 0.04;
  rig.leftLeg.position.set(pelvisOffsetX - RIG_HIP_HALF_WIDTH, finalPelvisY, hipSwivelX);
  rig.rightLeg.position.set(pelvisOffsetX + RIG_HIP_HALF_WIDTH, finalPelvisY, -hipSwivelX);
  rig.leftLeg.rotation.set(finalHipL, pelvisYaw * 0.35, state.freefallBlend * -0.25);
  rig.rightLeg.rotation.set(finalHipR, pelvisYaw * 0.35, state.freefallBlend * 0.25);
  rig.leftShin.rotation.set(finalKneeL, 0, 0);
  rig.rightShin.rotation.set(finalKneeR, 0, 0);
  rig.leftFoot.rotation.set(finalAnkleL, 0, finalRollL);
  rig.rightFoot.rotation.set(finalAnkleR, 0, finalRollR);

  // --- Arms & Weapon Handling (with 3D Two-Bone Foregrip Arm IK) ---
  let rArmX = -sinP * 0.48 * moveFactor;
  let rArmY = 0;
  let rArmZ = 0.08 + state.freefallBlend * 0.65;
  let rElbowX = -0.22 - Math.max(0, -sinP) * 0.42 * moveFactor;

  let lArmX = sinP * 0.48 * moveFactor;
  let lArmY = 0;
  let lArmZ = -0.08 - state.freefallBlend * 0.65;
  let lElbowX = -0.22 - Math.max(0, sinP) * 0.42 * moveFactor;

  if (state.knockedBlend > 0.35) {
    // Supporting body on palms on the ground
    const crawlArm = Math.sin(time * 5.0) * moveFactor * 0.25;
    rArmX = -1.75 + crawlArm;
    lArmX = -1.75 - crawlArm;
    rArmZ = 0.2;
    lArmZ = -0.2;
    rElbowX = -0.2;
    lElbowX = -0.2;
  } else if (state.chuteBlend > 0.35) {
    // Reaching up to parachute risers
    rArmX = -2.45;
    lArmX = -2.45;
    rArmZ = 0.42;
    lArmZ = -0.42;
    rElbowX = -0.35;
    lElbowX = -0.35;
  } else if (state.freefallBlend > 0.35) {
    // Skydiving spread
    rArmX = -0.95;
    lArmX = -0.95;
    rArmZ = 0.85;
    lArmZ = -0.85;
    rElbowX = -0.45;
    lElbowX = -0.45;
  } else if (state.swimBlend > 0.35) {
    const sw = Math.sin(time * 5.5);
    rArmX = -1.6 + sw * 0.95;
    lArmX = -1.6 - sw * 0.95;
    rElbowX = -0.45;
    lElbowX = -0.45;
  } else if (input.emote) {
    if (input.emote === 'Salute') {
      rArmX = -1.45;
      rArmZ = 0.4;
      rElbowX = -1.75;
    } else if (input.emote === 'Flex') {
      rArmX = -1.35;
      rArmZ = 0.85;
      rElbowX = -1.6;
      lArmX = -1.35;
      lArmZ = -0.85;
      lElbowX = -1.6;
    } else {
      // Victory Wave
      rArmX = -2.55 + Math.sin(time * 10) * 0.28;
      rArmZ = 0.38;
      rElbowX = -0.4;
    }
  } else if (input.reloadProgress > 0) {
    // Realistic tactical reload: support hand drops to belt/mag pouch & rises to receiver
    const rPhase = Math.sin(input.reloadProgress * Math.PI);
    rArmX = -0.82;
    rArmY = -0.24;
    rArmZ = 0.08;
    rElbowX = -0.78;

    lArmX = -0.38 - rPhase * 0.65;
    lArmY = 0.36 + rPhase * 0.25;
    lArmZ = -0.12;
    lElbowX = -0.45 - rPhase * 0.95;
  } else if (input.hasWeapon) {
    // Two-handed tactical rifle carry / ADS aim / sprint cradle with Two-Bone Support Arm IK
    const aimHeight = input.isAds ? -0.62 : -0.48;
    const sprintCross = sprintFactor * (1 - (input.isAds ? 1 : 0));
    const sway = Math.sin(state.phase) * 0.032 * moveFactor;
    const kick = state.recoilKick * 0.16;

    // Trigger arm (local +X side holding pistol grip close to shoulder/chest pocket)
    rArmX = aimHeight + input.pitch * 0.46 - kick + sprintCross * 0.22 + sway;
    rArmY = -0.28 - sprintCross * 0.3;
    rArmZ = -0.06;
    rElbowX = (input.isAds ? -1.04 : -1.16) - kick * 0.42 - sprintCross * 0.18;

    // Solve support arm (local -X side) via 3D Two-Bone Arm IK to grip barrel handguard
    _eLimb.set(rArmX, rArmY, rArmZ, 'XYZ');
    _qArmR.setFromEuler(_eLimb);
    _eLimb.set(rElbowX, 0, 0, 'XYZ');
    _qForeR.setFromEuler(_eLimb);

    // Trigger wrist position in torso space
    _vTriggerHand
      .set(0, -RIG_FOREARM_LEN, 0.01)
      .applyQuaternion(_qForeR)
      .add(_vProbe.set(0, -RIG_UPPER_ARM_LEN, 0))
      .applyQuaternion(_qArmR)
      .add(_vRel.set(RIG_SHOULDER_X, RIG_SHOULDER_Y, 0));

    // Rifle barrel forward vector points along rightForearm's local -Y axis
    _vBarrelDir
      .set(0, -1, 0)
      .applyQuaternion(_qForeR)
      .applyQuaternion(_qArmR)
      .normalize();

    // Target handguard point ~0.18m forward of trigger grip (scales cleanly into arm reach)
    const foregripDist = input.isAds ? 0.185 : 0.175;
    _vTargetForegrip.copy(_vTriggerHand).addScaledVector(_vBarrelDir, foregripDist);
    _vTargetForegrip.y -= 0.012;

    const armIk = solveTwoBoneArmIK(_vShoulderL, _vTargetForegrip, _vPoleL);
    lArmX = armIk.armX;
    lArmY = armIk.armY;
    lArmZ = armIk.armZ;
    lElbowX = armIk.elbowX;
  } else if (state.punchTimer > 0) {
    // Guard stance + snapping jab/cross
    rArmX = -0.85 - punchFwdR * 0.95;
    rArmZ = 0.15;
    rElbowX = -1.25 + punchFwdR * 1.05;

    lArmX = -0.85 - punchFwdL * 0.95;
    lArmZ = -0.15;
    lElbowX = -1.25 + punchFwdL * 1.05;
  } else if (sprintFactor > 0.5) {
    // Energetic athletic sprint arm pump
    rArmX = -sinP * 0.85 - 0.18;
    rElbowX = -1.25;
    lArmX = sinP * 0.85 - 0.18;
    lElbowX = -1.25;
  }

  rig.rightArm.rotation.set(rArmX, rArmY, rArmZ);
  rig.rightForearm.rotation.set(rElbowX, 0, 0);
  rig.leftArm.rotation.set(lArmX, lArmY, lArmZ);
  rig.leftForearm.rotation.set(lElbowX, 0, 0);

  // Dynamic cloth physics simulation reacting to movement speed, acceleration and environment wind
  if (rig.clothSashTails && rig.clothSashTails.length > 0) {
    const spd = input.speed;
    const windX = Math.sin(time * 2.8) * 0.28 + 0.35;
    const windZ = Math.cos(time * 2.2) * 0.22;
    for (let i = 0; i < rig.clothSashTails.length; i++) {
      const tail = rig.clothSashTails[i];
      const baseRotX = i === 0 ? 0.06 : 0.1;
      const baseRotZ = i === 0 ? -0.1 : -0.06;
      const targetRotX = baseRotX + spd * 0.08 + Math.sin(time * 4.8 + i * 1.5) * 0.15 + windX * 0.2;
      const targetRotZ = baseRotZ + Math.cos(time * 3.6 + i * 1.2) * 0.18 + windZ * 0.14;
      tail.rotation.x = THREE.MathUtils.damp(tail.rotation.x, targetRotX, 12, dt);
      tail.rotation.z = THREE.MathUtils.damp(tail.rotation.z, targetRotZ, 12, dt);
    }
  }

  updateFacialExpressions(rig, state, input);
}
