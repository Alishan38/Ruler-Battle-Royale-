export type VehicleType = 'car' | 'bike' | 'jeep';

export interface VehicleHandlingSpec {
  type: VehicleType;
  label: string;
  maxForwardSpeed: number;
  maxReverseSpeed: number;
  accelRate: number;
  brakeRate: number;
  reverseRate: number;
  turnRate: number;
  lateralGrip: number;
  offroadSpeedFactor: number;
  climbTorque: number;
  maxHp: number;
  collisionRadius: number;
  mass: number;
  wheelBase: number;
  trackHalfWidth: number;
  wheelRadius: number;
  maxLeanRoll: number;
  leansIntoTurn: boolean;
  gears: number[];
  idleRpm: number;
  maxRpm: number;
}

export const VEHICLE_SPECS: Record<VehicleType, VehicleHandlingSpec> = {
  jeep: {
    type: 'jeep',
    label: '4x4 Tactical Jeep',
    maxForwardSpeed: 26.5,
    maxReverseSpeed: 11.0,
    accelRate: 18.0,
    brakeRate: 30.0,
    reverseRate: 14.0,
    turnRate: 1.98,
    lateralGrip: 7.8,
    offroadSpeedFactor: 0.94, // 4WD thrives off-road
    climbTorque: 0.92,
    maxHp: 380,
    collisionRadius: 1.95,
    mass: 1850,
    wheelBase: 2.64,
    trackHalfWidth: 1.05,
    wheelRadius: 0.45,
    maxLeanRoll: 0.1,
    leansIntoTurn: false,
    gears: [0.22, 0.42, 0.64, 0.84, 1.0],
    idleRpm: 850,
    maxRpm: 6200,
  },
  bike: {
    type: 'bike',
    label: 'Scrambler Motorbike',
    maxForwardSpeed: 35.0,
    maxReverseSpeed: 6.5,
    accelRate: 31.0,
    brakeRate: 34.0,
    reverseRate: 8.5,
    turnRate: 2.75,
    lateralGrip: 9.2,
    offroadSpeedFactor: 0.85,
    climbTorque: 0.84,
    maxHp: 190,
    collisionRadius: 1.12,
    mass: 230,
    wheelBase: 1.58,
    trackHalfWidth: 0.0,
    wheelRadius: 0.36,
    maxLeanRoll: 0.46, // Aggressive counter-lean into corners
    leansIntoTurn: true,
    gears: [0.2, 0.36, 0.54, 0.72, 0.88, 1.0],
    idleRpm: 1350,
    maxRpm: 10500,
  },
  car: {
    type: 'car',
    label: 'Sports Coupe',
    maxForwardSpeed: 38.0,
    maxReverseSpeed: 13.0,
    accelRate: 25.5,
    brakeRate: 35.0,
    reverseRate: 15.0,
    turnRate: 2.25,
    lateralGrip: 6.4,
    offroadSpeedFactor: 0.76,
    climbTorque: 0.74,
    maxHp: 280,
    collisionRadius: 1.85,
    mass: 1320,
    wheelBase: 2.64,
    trackHalfWidth: 0.98,
    wheelRadius: 0.38,
    maxLeanRoll: 0.08,
    leansIntoTurn: false,
    gears: [0.21, 0.38, 0.56, 0.74, 0.9, 1.0],
    idleRpm: 950,
    maxRpm: 7800,
  },
};

export interface VehiclePhysicsState {
  type: VehicleType;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  speed: number; // signed longitudinal speed m/s
  lateralSpeed: number; // signed lateral slip m/s
  prevSpeed: number;
  pitch: number;
  roll: number;
  steerAngle: number;
  rpmNorm: number; // 0..1
  rpm: number;
  gear: number; // 1..gears.length
  skidIntensity: number; // 0..1
  grounded: boolean;
  suspOffset: number;
  suspVel: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export function createVehiclePhysicsState(
  type: VehicleType,
  x: number,
  y: number,
  z: number,
  yaw: number,
): VehiclePhysicsState {
  const spec = VEHICLE_SPECS[type];
  return {
    type,
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    speed: 0,
    lateralSpeed: 0,
    prevSpeed: 0,
    pitch: 0,
    roll: 0,
    steerAngle: 0,
    rpmNorm: 0,
    rpm: spec.idleRpm,
    gear: 1,
    skidIntensity: 0,
    grounded: true,
    suspOffset: 0,
    suspVel: 0,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    destroyed: false,
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export interface VehicleStepInput {
  throttle: number; // -1..1 (W = +1, S = -1)
  steer: number; // -1..1 (D = +1 right, A = -1 left)
  handbrake: boolean;
  dt: number;
  onRoad: boolean;
  groundAt: (x: number, z: number) => number;
  worldHalfSize: number;
}

export interface VehicleStepResult {
  landingImpactSpeed: number;
  skidIntensity: number;
  rpmNorm: number;
  rpm: number;
  gear: number;
}

export function stepVehicleHandling(
  v: VehiclePhysicsState,
  input: VehicleStepInput,
): VehicleStepResult {
  const spec = VEHICLE_SPECS[v.type];
  const dt = Math.min(0.05, Math.max(0.001, input.dt));
  const throttle = v.destroyed ? 0 : clamp(input.throttle, -1, 1);
  const steer = v.destroyed ? 0 : clamp(input.steer, -1, 1);
  const handbrake = v.destroyed ? true : input.handbrake;

  v.prevSpeed = v.speed;
  v.steerAngle = damp(v.steerAngle, steer * 0.42, 12, dt);

  const sinY = Math.sin(v.yaw);
  const cosY = Math.cos(v.yaw);
  const rightX = cosY;
  const rightZ = -sinY;

  // Decompose current planar velocity into forward & lateral vehicle components
  let fwdSpeed = v.vx * sinY + v.vz * cosY;
  let latSpeed = v.vx * rightX + v.vz * rightZ;

  // Sample terrain heights at wheelbase & track endpoints for slope physics
  const halfBase = spec.wheelBase * 0.5;
  const hCenter = input.groundAt(v.x, v.z);
  const hFront = input.groundAt(v.x + sinY * halfBase, v.z + cosY * halfBase);
  const hRear = input.groundAt(v.x - sinY * halfBase, v.z - cosY * halfBase);
  const latSpan = Math.max(0.45, spec.trackHalfWidth);
  const hPosX = input.groundAt(v.x + rightX * latSpan, v.z + rightZ * latSpan);
  const hNegX = input.groundAt(v.x - rightX * latSpan, v.z - rightZ * latSpan);

  const slopeGrade = clamp((hFront - hRear) / Math.max(0.5, spec.wheelBase), -0.8, 0.8);

  let isHardBraking = false;

  if (v.grounded) {
    // Surface top speed & climbing physics
    const surfaceMult = input.onRoad ? 1.0 : spec.offroadSpeedFactor;
    const climbPenalty = slopeGrade > 0.08 ? 1 - (slopeGrade - 0.08) * (1 - spec.climbTorque) * 1.4 : 1.0;
    const effectiveMaxFwd = spec.maxForwardSpeed * surfaceMult * clamp(climbPenalty, 0.45, 1.05);

    if (handbrake) {
      const decel = spec.brakeRate * 0.92;
      if (Math.abs(fwdSpeed) <= decel * dt) fwdSpeed = 0;
      else fwdSpeed -= Math.sign(fwdSpeed) * decel * dt;
      isHardBraking = Math.abs(fwdSpeed) > 6;
    } else if (throttle > 0.08) {
      if (fwdSpeed < -0.8) {
        fwdSpeed += spec.brakeRate * dt;
        isHardBraking = true;
      } else {
        // Torque curve gives stronger launch off the line
        const speedRatio = clamp(fwdSpeed / effectiveMaxFwd, 0, 1);
        const torqueBoost = 1.18 - speedRatio * 0.35;
        fwdSpeed = Math.min(effectiveMaxFwd, fwdSpeed + throttle * spec.accelRate * torqueBoost * dt);
      }
    } else if (throttle < -0.08) {
      if (fwdSpeed > 1.2) {
        fwdSpeed -= spec.brakeRate * dt;
        isHardBraking = true;
      } else {
        fwdSpeed = Math.max(-spec.maxReverseSpeed, fwdSpeed + throttle * spec.reverseRate * dt);
      }
    } else {
      // Natural rolling + engine braking drag
      fwdSpeed = damp(fwdSpeed, 0, v.destroyed ? 4.5 : 1.65, dt);
    }

    // Natural downhill gravity pull along terrain slope
    fwdSpeed -= slopeGrade * 7.2 * dt;

    // Speed-sensitive steering yaw rate
    const absFwd = Math.abs(fwdSpeed);
    const lowSpeedAuthority = clamp(absFwd / 3.2, 0, 1);
    const highSpeedStability = 1 - 0.28 * clamp(absFwd / spec.maxForwardSpeed, 0, 1);
    const driftSteerMult = handbrake ? 1.32 : 1.0;
    const yawRate =
      -steer *
      spec.turnRate *
      lowSpeedAuthority *
      highSpeedStability *
      driftSteerMult *
      (fwdSpeed >= -0.25 ? 1 : -1);
    v.yaw += yawRate * dt;

    // Recompute vehicle axes after yaw rotation so momentum generates real lateral slip!
    const newSinY = Math.sin(v.yaw);
    const newCosY = Math.cos(v.yaw);
    const newRightX = newCosY;
    const newRightZ = -newSinY;

    // Convert pre-yaw world velocity onto post-yaw axes before applying tire grip
    const worldVx = fwdSpeed * sinY + latSpeed * rightX;
    const worldVz = fwdSpeed * cosY + latSpeed * rightZ;
    fwdSpeed = worldVx * newSinY + worldVz * newCosY;
    latSpeed = worldVx * newRightX + worldVz * newRightZ;

    // Lateral tire grip (lower off-road & drastically lower on handbrake for powerslides)
    const surfaceGrip = input.onRoad ? 1.0 : 0.72;
    const grip = spec.lateralGrip * surfaceGrip * (handbrake ? 0.3 : 1.0);
    latSpeed = damp(latSpeed, 0, grip, dt);

    v.vx = fwdSpeed * newSinY + latSpeed * newRightX;
    v.vz = fwdSpeed * newCosY + latSpeed * newRightZ;
  } else {
    // Airborne ballistic momentum (slight air drag)
    v.vx *= Math.exp(-0.22 * dt);
    v.vz *= Math.exp(-0.22 * dt);
    // Mid-air bike/jeep subtle attitude trim
    v.yaw -= steer * 0.35 * dt;
    fwdSpeed = v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw);
    latSpeed = v.vx * Math.cos(v.yaw) - v.vz * Math.sin(v.yaw);
  }

  v.speed = fwdSpeed;
  v.lateralSpeed = latSpeed;

  // Integrate world position & clamp to island bounds
  v.x = clamp(v.x + v.vx * dt, -input.worldHalfSize, input.worldHalfSize);
  v.z = clamp(v.z + v.vz * dt, -input.worldHalfSize, input.worldHalfSize);

  // Vertical gravity, dune launch & suspension bounce
  const groundHere = input.groundAt(v.x, v.z);
  let landingImpactSpeed = 0;

  // Follow gentle downward terrain, but launch airborne over sharp drops/crests
  if (v.grounded && v.y - groundHere > 0.24 && Math.abs(fwdSpeed) > 10) {
    v.grounded = false;
  }

  if (!v.grounded) {
    v.vy -= 21.0 * dt;
    v.y += v.vy * dt;
    if (v.y <= groundHere) {
      const impactVy = -v.vy;
      v.y = groundHere;
      v.vy = 0;
      v.grounded = true;
      if (impactVy > 2.2) {
        landingImpactSpeed = impactVy;
        v.suspVel -= Math.min(2.6, impactVy * 0.24);
      }
    }
  } else {
    v.y = groundHere;
    v.vy = 0;
  }

  // Spring-damper vertical suspension response
  const suspFreq = v.type === 'bike' ? 95 : 75;
  const suspDamp = v.type === 'bike' ? 14 : 11;
  v.suspVel += (-v.suspOffset * suspFreq - v.suspVel * suspDamp) * dt;
  v.suspOffset = clamp(v.suspOffset + v.suspVel * dt, -0.22, 0.16);

  // Compute Tire Skid Intensity (0..1)
  const rawSlip = v.grounded
    ? clamp(
        (Math.abs(latSpeed) - 1.35) / 6.8 +
          (handbrake && Math.abs(fwdSpeed) > 4.0 ? 0.55 : 0) +
          (isHardBraking && Math.abs(fwdSpeed) > 7.5 ? 0.45 : 0),
        0,
        1,
      )
    : 0;
  v.skidIntensity = damp(v.skidIntensity, rawSlip, 16, dt);

  // Compute Transmission Gear & Engine RPM
  const speedNorm = clamp(Math.abs(fwdSpeed) / spec.maxForwardSpeed, 0, 1);
  let gear = 1;
  for (let i = 0; i < spec.gears.length; i++) {
    if (speedNorm <= spec.gears[i]) {
      gear = i + 1;
      break;
    }
    gear = spec.gears.length;
  }
  const gearMin = gear === 1 ? 0 : spec.gears[gear - 2] * 0.84;
  const gearMax = spec.gears[gear - 1];
  const gearProgress = clamp((speedNorm - gearMin) / Math.max(0.08, gearMax - gearMin), 0, 1);
  const wheelSpinRev = v.skidIntensity * 0.22 + (!v.grounded && Math.abs(throttle) > 0.1 ? 0.35 : 0);
  const loadRev = Math.abs(throttle) * 0.16 + gearProgress * 0.72 + wheelSpinRev;
  const targetRpmNorm = v.destroyed ? 0 : clamp(loadRev, 0.04, 1.0);
  v.rpmNorm = damp(v.rpmNorm, targetRpmNorm, 11, dt);
  v.gear = gear;
  v.rpm = Math.round(spec.idleRpm + v.rpmNorm * (spec.maxRpm - spec.idleRpm));

  // Chassis Attitude: Terrain Slope Pitch + Acceleration Squat/Dive + Roll/Bike Lean
  const accel = (v.speed - v.prevSpeed) / dt;
  const accelPitch = clamp(-accel * (v.type === 'bike' ? 0.0052 : 0.0036), -0.1, 0.1);
  const terrainPitch = v.grounded
    ? clamp(Math.atan2(hRear - hFront, spec.wheelBase), -0.52, 0.52)
    : clamp(-v.vy * 0.025, -0.35, 0.35);
  v.pitch = damp(v.pitch, terrainPitch + accelPitch, 10, dt);

  const speedTurnFactor = clamp(Math.abs(fwdSpeed) / 16, 0, 1);
  const dynamicLean = spec.leansIntoTurn
    ? steer * speedTurnFactor * spec.maxLeanRoll // Motorbike leans INTO corner
    : -steer * speedTurnFactor * spec.maxLeanRoll; // Jeep/car body rolls OUTWARD
  const terrainRoll = v.grounded
    ? clamp(Math.atan2(hPosX - hNegX, latSpan * 2), -0.45, 0.45)
    : 0;
  v.roll = damp(v.roll, terrainRoll + dynamicLean, 10, dt);

  return {
    landingImpactSpeed,
    skidIntensity: v.skidIntensity,
    rpmNorm: v.rpmNorm,
    rpm: v.rpm,
    gear: v.gear,
  };
}

export interface VehicleImpactResult {
  impactSpeed: number;
  vehicleDamage: number;
  occupantDamage: number;
}

/**
 * Resolves circle-vs-obstacle impact along normal (nx, nz) pointing out of obstacle into vehicle.
 */
export function resolveVehicleWallImpact(
  v: VehiclePhysicsState,
  nx: number,
  nz: number,
  penetration: number,
): VehicleImpactResult {
  const spec = VEHICLE_SPECS[v.type];
  v.x += nx * penetration;
  v.z += nz * penetration;

  const closing = -(v.vx * nx + v.vz * nz);
  if (closing <= 0) {
    return { impactSpeed: 0, vehicleDamage: 0, occupantDamage: 0 };
  }

  const restitution = 0.28;
  v.vx += (1 + restitution) * closing * nx;
  v.vz += (1 + restitution) * closing * nz;
  // Tangential scrape friction
  v.vx *= 0.84;
  v.vz *= 0.84;
  v.speed = v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw);

  if (closing < 4.2) {
    return { impactSpeed: closing, vehicleDamage: 0, occupantDamage: 0 };
  }

  const vehDmgFactor = v.type === 'jeep' ? 3.1 : v.type === 'car' ? 4.0 : 5.4;
  const vehicleDamage = Math.round((closing - 4.0) * vehDmgFactor);
  const occThreshold = v.type === 'bike' ? 10.5 : 14.0;
  const occupantDamage =
    closing > occThreshold
      ? Math.round((closing - occThreshold) * (v.type === 'bike' ? 3.0 : 1.5))
      : 0;

  v.hp = Math.max(0, v.hp - vehicleDamage);
  v.suspVel -= Math.min(2.2, closing * 0.14);

  return {
    impactSpeed: closing,
    vehicleDamage,
    occupantDamage,
  };
}

/**
 * Resolves momentum-conserving collision between two vehicles.
 */
export function resolveVehicleToVehicleImpact(
  a: VehiclePhysicsState,
  b: VehiclePhysicsState,
): { collided: boolean; impactSpeed: number; damageA: number; damageB: number } {
  const specA = VEHICLE_SPECS[a.type];
  const specB = VEHICLE_SPECS[b.type];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  const minDist = specA.collisionRadius + specB.collisionRadius;
  if (dist >= minDist) {
    return { collided: false, impactSpeed: 0, damageA: 0, damageB: 0 };
  }

  const nx = dist > 1e-4 ? dx / dist : 1;
  const nz = dist > 1e-4 ? dz / dist : 0;
  const overlap = minDist - dist;
  const totalMass = specA.mass + specB.mass;
  const shareA = specB.mass / totalMass;
  const shareB = specA.mass / totalMass;

  a.x -= nx * overlap * shareA;
  a.z -= nz * overlap * shareA;
  b.x += nx * overlap * shareB;
  b.z += nz * overlap * shareB;

  const relVx = b.vx - a.vx;
  const relVz = b.vz - a.vz;
  const velAlongNormal = relVx * nx + relVz * nz;
  if (velAlongNormal > 0) {
    return { collided: true, impactSpeed: 0, damageA: 0, damageB: 0 };
  }

  const restitution = 0.35;
  const j = (-(1 + restitution) * velAlongNormal) / (1 / specA.mass + 1 / specB.mass);
  const ix = j * nx;
  const iz = j * nz;
  a.vx -= ix / specA.mass;
  a.vz -= iz / specA.mass;
  b.vx += ix / specB.mass;
  b.vz += iz / specB.mass;

  a.speed = a.vx * Math.sin(a.yaw) + a.vz * Math.cos(a.yaw);
  b.speed = b.vx * Math.sin(b.yaw) + b.vz * Math.cos(b.yaw);

  const impactSpeed = -velAlongNormal;
  let damageA = 0;
  let damageB = 0;
  if (impactSpeed > 4.0) {
    damageA = Math.round((impactSpeed - 3.8) * 3.2 * (specB.mass / totalMass) * 2);
    damageB = Math.round((impactSpeed - 3.8) * 3.2 * (specA.mass / totalMass) * 2);
    a.hp = Math.max(0, a.hp - damageA);
    b.hp = Math.max(0, b.hp - damageB);
  }
  return { collided: true, impactSpeed, damageA, damageB };
}
