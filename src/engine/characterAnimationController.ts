import * as THREE from 'three';
import {
  CombatExertionSoundEvent,
  CombatExertionSoundType,
  soundEngine,
} from '../audio/soundEngine';
import {
  CharacterMotionState,
  createCharacterMotionState,
  MotionInput,
  setCharacterBlendShape,
  triggerExertionAudioCue,
  triggerLandingImpact,
  triggerMeleePunch,
  triggerRagdollDeath,
  triggerRecoilImpulse,
  updateFacialExpressions,
  updateSoldierMotion,
} from './characterMotion';
import {
  CharacterBlendShapeName,
  CharacterBlendShapeWeights,
  SoldierRig,
} from './models';

export type FacialExpressionInput = Pick<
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
>;

export interface CharacterAnimationControllerOptions {
  actorId?: string;
  rig: SoldierRig;
  state?: CharacterMotionState;
  bindExertionAudio?: boolean;
}

/**
 * Coordinates character locomotion, terrain/foregrip IK, death ragdoll,
 * facial blend shapes (blinking, ADS squint), and combat exertion audio sync.
 */
export class CharacterAnimationController {
  public readonly actorId: string;
  public readonly rig: SoldierRig;
  public readonly state: CharacterMotionState;

  private blendShapeOverrides: Partial<CharacterBlendShapeWeights> | null = null;
  private mergedOverrides: Partial<CharacterBlendShapeWeights> = {};
  private unsubExertionAudio: (() => void) | null = null;
  private disposed = false;

  // Pre-allocated scratch buffers so update() stays zero-GC
  private scratchMotionInput: MotionInput = {
    dt: 0,
    time: 0,
    speed: 0,
    vy: 0,
    grounded: true,
    stance: 'stand',
    isSprinting: false,
    isAds: false,
    hasWeapon: false,
    pitch: 0,
    strafeInput: 0,
    knocked: false,
    dead: false,
    inParachute: false,
    inFreefall: false,
    reloadProgress: 0,
    emote: null,
  };

  private scratchFacialInput: FacialExpressionInput = {
    dt: 0,
    time: 0,
    speed: 0,
    isSprinting: false,
    isAds: false,
    pitch: 0,
    knocked: false,
    dead: false,
    emote: null,
  };

  constructor(options: CharacterAnimationControllerOptions) {
    this.actorId = options.actorId ?? 'player';
    this.rig = options.rig;
    this.state = options.state ?? createCharacterMotionState();

    if (options.bindExertionAudio !== false) {
      this.unsubExertionAudio = soundEngine.onCombatExertion((event) => {
        if (this.disposed) return;
        if (event.actorId === this.actorId) {
          this.handleExertionSound(event);
        }
      });
    }
  }

  public handleExertionSound(event: CombatExertionSoundEvent) {
    triggerExertionAudioCue(this.state, event.kind, event.intensity, event.duration);
  }

  public triggerExertionSound(
    kind: CombatExertionSoundType,
    intensity = 0.8,
    duration = 0.24,
  ) {
    triggerExertionAudioCue(this.state, kind, intensity, duration);
  }

  public setBlendShape(name: CharacterBlendShapeName, weight: number | null) {
    if (weight === null) {
      if (this.blendShapeOverrides) {
        delete this.blendShapeOverrides[name];
        if (Object.keys(this.blendShapeOverrides).length === 0) {
          this.blendShapeOverrides = null;
        }
      }
      return;
    }

    const clamped = THREE.MathUtils.clamp(weight, 0, 1);
    if (!this.blendShapeOverrides) {
      this.blendShapeOverrides = {};
    }
    this.blendShapeOverrides[name] = clamped;
    setCharacterBlendShape(this.rig, name, clamped);
  }

  public getBlendShapes(): CharacterBlendShapeWeights {
    if (this.rig.faceRig) {
      return { ...this.rig.faceRig.blendWeights };
    }
    return { ...this.state.blendWeights };
  }

  private resolveOverrides(
    inputOverrides?: Partial<CharacterBlendShapeWeights>,
  ): Partial<CharacterBlendShapeWeights> | undefined {
    if (!this.blendShapeOverrides) {
      return inputOverrides;
    }
    if (!inputOverrides) {
      return this.blendShapeOverrides;
    }
    // Clear keys on reusable object without allocating
    for (const k in this.mergedOverrides) {
      delete this.mergedOverrides[k as CharacterBlendShapeName];
    }
    Object.assign(this.mergedOverrides, this.blendShapeOverrides, inputOverrides);
    return this.mergedOverrides;
  }

  public update(input: MotionInput) {
    const resolvedOverrides = this.resolveOverrides(input.blendShapeOverrides);
    if (resolvedOverrides === input.blendShapeOverrides) {
      updateSoldierMotion(this.rig, this.state, input);
      return;
    }

    const s = this.scratchMotionInput;
    s.dt = input.dt;
    s.time = input.time;
    s.speed = input.speed;
    s.vy = input.vy;
    s.grounded = input.grounded;
    s.stance = input.stance;
    s.isSprinting = input.isSprinting;
    s.isAds = input.isAds;
    s.hasWeapon = input.hasWeapon;
    s.pitch = input.pitch;
    s.strafeInput = input.strafeInput;
    s.knocked = input.knocked;
    s.dead = input.dead;
    s.inParachute = input.inParachute;
    s.inFreefall = input.inFreefall;
    s.reloadProgress = input.reloadProgress;
    s.emote = input.emote;
    s.pain = input.pain;
    s.isFiring = input.isFiring;
    s.isVictory = input.isVictory;
    s.isExerting = input.isExerting;
    s.exertionAudioLevel = input.exertionAudioLevel;
    s.exertionAudioKind = input.exertionAudioKind;
    s.blendShapeOverrides = resolvedOverrides;
    s.worldX = input.worldX;
    s.worldY = input.worldY;
    s.worldZ = input.worldZ;
    s.rootYaw = input.rootYaw;
    s.terrainHeightAt = input.terrainHeightAt;
    s.terrainNormalAt = input.terrainNormalAt;

    updateSoldierMotion(this.rig, this.state, s);
  }

  public updateFacialOnly(input: FacialExpressionInput) {
    const resolvedOverrides = this.resolveOverrides(input.blendShapeOverrides);
    if (resolvedOverrides === input.blendShapeOverrides) {
      updateFacialExpressions(this.rig, this.state, input);
      return;
    }

    const s = this.scratchFacialInput;
    s.dt = input.dt;
    s.time = input.time;
    s.speed = input.speed;
    s.isSprinting = input.isSprinting;
    s.isAds = input.isAds;
    s.pitch = input.pitch;
    s.knocked = input.knocked;
    s.dead = input.dead;
    s.emote = input.emote;
    s.pain = input.pain;
    s.isFiring = input.isFiring;
    s.isVictory = input.isVictory;
    s.isExerting = input.isExerting;
    s.exertionAudioLevel = input.exertionAudioLevel;
    s.exertionAudioKind = input.exertionAudioKind;
    s.blendShapeOverrides = resolvedOverrides;

    updateFacialExpressions(this.rig, this.state, s);
  }

  public triggerLanding(impactSpeed: number) {
    triggerLandingImpact(this.state, impactSpeed);
  }

  public triggerRecoil(strength: number) {
    triggerRecoilImpulse(this.state, strength);
  }

  public triggerMelee() {
    triggerMeleePunch(this.state);
  }

  public triggerDeathRagdoll(
    dirX: number,
    dirZ: number,
    strength = 1.0,
    isHeadshot = false,
  ) {
    triggerRagdollDeath(this.state, dirX, dirZ, strength, isHeadshot);
  }

  public reset() {
    Object.assign(this.state, createCharacterMotionState());
    this.blendShapeOverrides = null;
  }

  public dispose() {
    this.disposed = true;
    if (this.unsubExertionAudio) {
      this.unsubExertionAudio();
      this.unsubExertionAudio = null;
    }
  }
}
