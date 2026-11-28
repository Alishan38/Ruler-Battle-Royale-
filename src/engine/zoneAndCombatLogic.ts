import { RANK_TIERS, WEAPONS } from '../data/gameData';
import { MatchRuleType, SafeZoneState, WeaponId } from '../types/game';

export interface ZonePhaseSpec {
  waitSec: number;
  shrinkSec: number;
  radiusRatio: number;
  damagePerSec: number;
}

export const ZONE_PHASES: ZonePhaseSpec[] = [
  { waitSec: 32, shrinkSec: 25, radiusRatio: 0.72, damagePerSec: 1.5 },
  { waitSec: 26, shrinkSec: 22, radiusRatio: 0.48, damagePerSec: 3.5 },
  { waitSec: 22, shrinkSec: 20, radiusRatio: 0.28, damagePerSec: 7.0 },
  { waitSec: 18, shrinkSec: 18, radiusRatio: 0.14, damagePerSec: 12.0 },
  { waitSec: 14, shrinkSec: 15, radiusRatio: 0.04, damagePerSec: 20.0 },
];

export function createInitialSafeZone(worldSize: number, seedRand = Math.random): SafeZoneState {
  const initialRadius = worldSize * 0.52;
  const nextRadius = initialRadius * ZONE_PHASES[0].radiusRatio;
  const maxOffset = (initialRadius - nextRadius) * 0.45;
  const angle = seedRand() * Math.PI * 2;
  const dist = seedRand() * maxOffset;
  const nextX = Math.cos(angle) * dist;
  const nextZ = Math.sin(angle) * dist;

  return {
    phase: 1,
    currentX: 0,
    currentZ: 0,
    currentRadius: initialRadius,
    targetX: 0,
    targetZ: 0,
    targetRadius: initialRadius,
    nextX,
    nextZ,
    nextRadius,
    phaseTimerSec: ZONE_PHASES[0].waitSec,
    isShrinking: false,
    damagePerSec: ZONE_PHASES[0].damagePerSec,
  };
}

export function stepSafeZone(
  zone: SafeZoneState,
  dt: number,
  worldSize: number,
  seedRand = Math.random,
): SafeZoneState {
  const phaseIdx = Math.min(zone.phase - 1, ZONE_PHASES.length - 1);
  const spec = ZONE_PHASES[phaseIdx];
  let timer = zone.phaseTimerSec - dt;

  if (!zone.isShrinking) {
    if (timer <= 0) {
      return {
        ...zone,
        isShrinking: true,
        targetX: zone.currentX,
        targetZ: zone.currentZ,
        targetRadius: zone.currentRadius,
        phaseTimerSec: spec.shrinkSec,
      };
    }
    return { ...zone, phaseTimerSec: timer };
  }

  // Shrinking smoothly from target -> next
  const progress = Math.min(1, Math.max(0, 1 - timer / spec.shrinkSec));
  const currentX = zone.targetX + (zone.nextX - zone.targetX) * progress;
  const currentZ = zone.targetZ + (zone.nextZ - zone.targetZ) * progress;
  const currentRadius = zone.targetRadius + (zone.nextRadius - zone.targetRadius) * progress;

  if (timer <= 0) {
    const nextPhase = Math.min(zone.phase + 1, ZONE_PHASES.length);
    const nextSpec = ZONE_PHASES[nextPhase - 1];
    const baseRadius = worldSize * 0.52;
    const upcomingRadius =
      zone.phase < ZONE_PHASES.length
        ? baseRadius * nextSpec.radiusRatio
        : Math.max(12, zone.nextRadius * 0.45);
    const offsetLimit = Math.max(0, (zone.nextRadius - upcomingRadius) * 0.5);
    const ang = seedRand() * Math.PI * 2;
    const d = seedRand() * offsetLimit;
    return {
      phase: nextPhase,
      currentX: zone.nextX,
      currentZ: zone.nextZ,
      currentRadius: zone.nextRadius,
      targetX: zone.nextX,
      targetZ: zone.nextZ,
      targetRadius: zone.nextRadius,
      nextX: zone.nextX + Math.cos(ang) * d,
      nextZ: zone.nextZ + Math.sin(ang) * d,
      nextRadius: upcomingRadius,
      phaseTimerSec: nextSpec.waitSec,
      isShrinking: false,
      damagePerSec: nextSpec.damagePerSec,
    };
  }

  return {
    ...zone,
    currentX,
    currentZ,
    currentRadius,
    phaseTimerSec: timer,
  };
}

export function isInsideSafeZone(x: number, z: number, zone: SafeZoneState): boolean {
  const dx = x - zone.currentX;
  const dz = z - zone.currentZ;
  return dx * dx + dz * dz <= zone.currentRadius * zone.currentRadius;
}

export interface DamageInput {
  weaponId: WeaponId;
  distance: number;
  isHeadshot: boolean;
  armorLv: 0 | 1 | 2 | 3;
  helmetLv: 0 | 1 | 2 | 3;
}

export interface DamageResult {
  hpDamage: number;
  armorAbsorption: number;
  effectiveMultiplier: number;
}

const ARMOR_REDUCTION: Record<0 | 1 | 2 | 3, number> = {
  0: 0,
  1: 0.25,
  2: 0.4,
  3: 0.55,
};

export function computeWeaponDamage(input: DamageInput): DamageResult {
  const spec = WEAPONS[input.weaponId];
  const clampedDist = Math.max(0, input.distance);
  const falloffRatio =
    clampedDist <= spec.range * 0.45
      ? 1
      : Math.max(0.35, 1 - ((clampedDist - spec.range * 0.45) / (spec.range * 0.85)) * 0.65);

  const headMult = input.isHeadshot ? spec.headshotMult : 1;
  const rawDamage = spec.damage * falloffRatio * headMult;

  const mitigation = input.isHeadshot
    ? ARMOR_REDUCTION[input.helmetLv]
    : ARMOR_REDUCTION[input.armorLv];

  const hpDamage = Math.max(1, Math.round(rawDamage * (1 - mitigation)));
  const armorAbsorption = Math.round(rawDamage - hpDamage);

  return {
    hpDamage,
    armorAbsorption,
    effectiveMultiplier: falloffRatio * headMult * (1 - mitigation),
  };
}

export function computeRankDelta(
  mode: MatchRuleType,
  placement: number,
  totalPlayers: number,
  kills: number,
): number {
  const placementFactor = Math.max(0, (totalPlayers - placement) / Math.max(1, totalPlayers - 1));
  const baseDelta = Math.round((placementFactor - 0.38) * 34) + kills * 4;
  if (mode === 'ranked') return baseDelta;
  if (mode === 'training') return 0;
  return Math.max(2, Math.round(baseDelta * 0.45) + kills * 2);
}

export function getRankTierInfo(points: number) {
  const safePts = Math.max(0, points);
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (safePts >= RANK_TIERS[i].minPoints) {
      const tier = RANK_TIERS[i];
      const progressInTier = safePts - tier.minPoints;
      const tierSpan = Math.max(1, tier.maxPoints - tier.minPoints);
      return {
        name: tier.name,
        color: tier.color,
        currentInTier: progressInTier,
        tierSpan,
        ratio: Math.min(1, progressInTier / tierSpan),
      };
    }
  }
  return {
    name: 'Noob',
    color: '#94a3b8',
    currentInTier: 0,
    tierSpan: 50,
    ratio: 0,
  };
}

/**
 * Computes screen-space clockwise rotation angle (in degrees, where 0 = top/ahead,
 * +90 = right, +-180 = behind, -90 = left) from the player's world position and
 * active view yaw toward a damage source's world position.
 */
export function computeDamageIndicatorAngleDeg(
  playerX: number,
  playerZ: number,
  viewYawRad: number,
  sourceX: number,
  sourceZ: number,
): number {
  const dx = sourceX - playerX;
  const dz = sourceZ - playerZ;
  if (dx * dx + dz * dz < 1e-6) return 0;

  // In Three.js camera space, yaw=0 looks along -Z and +X is to the right.
  const fwdX = -Math.sin(viewYawRad);
  const fwdZ = -Math.cos(viewYawRad);
  const rightX = Math.cos(viewYawRad);
  const rightZ = -Math.sin(viewYawRad);

  const fwdDot = dx * fwdX + dz * fwdZ;
  const rightDot = dx * rightX + dz * rightZ;
  return (Math.atan2(rightDot, fwdDot) * 180) / Math.PI;
}

