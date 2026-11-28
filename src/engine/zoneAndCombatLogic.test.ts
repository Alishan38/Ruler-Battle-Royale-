import assert from 'node:assert/strict';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { CharacterAnimationController } from './characterAnimationController';
import {
  computeTerrainFootAlignment,
  createCharacterMotionState,
  createRagdollBodyState,
  RIG_FOREARM_LEN,
  RIG_SHIN_LEN,
  RIG_SHOULDER_X,
  RIG_SHOULDER_Y,
  RIG_THIGH_LEN,
  RIG_UPPER_ARM_LEN,
  setCharacterBlendShape,
  solveTwoBoneArmIK,
  solveTwoBoneLegIK,
  stepRagdollPhysics,
  triggerRagdollDeath,
  updateFacialExpressions,
  updateSoldierMotion,
} from './characterMotion';
import {
  CHARACTER_BLEND_SHAPES,
  createDefaultBlendShapeWeights,
  getSculptedHumanHeadGeo,
  type SoldierFaceRig,
  type SoldierRig,
} from './models';
import {
  computeSkinScatterColor,
  createSkinSSSMaterial,
  getSkinNormalTexture,
  getSkinPoreDetailTexture,
  getSkinRoughnessTexture,
  getSkinSubsurfaceMap,
  patchSkinSSSFragmentShader,
  type SkinSSSUniforms,
} from './skinShader';
import { groundHeightAt, groundNormalAt } from './terrain';
import {
  createVehiclePhysicsState,
  resolveVehicleToVehicleImpact,
  resolveVehicleWallImpact,
  stepVehicleHandling,
  VEHICLE_SPECS,
} from './vehiclePhysics';
import {
  computeDamageIndicatorAngleDeg,
  computeRankDelta,
  computeWeaponDamage,
  createInitialSafeZone,
  getRankTierInfo,
  isInsideSafeZone,
  stepSafeZone,
} from './zoneAndCombatLogic';

function makeTestRig(): SoldierRig {
  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.93;
  const torso = new THREE.Group();
  const head = new THREE.Group();
  const leftArm = new THREE.Group();
  const leftForearm = new THREE.Group();
  const rightArm = new THREE.Group();
  const rightForearm = new THREE.Group();
  const leftLeg = new THREE.Group();
  const leftShin = new THREE.Group();
  const leftFoot = new THREE.Group();
  const rightLeg = new THREE.Group();
  const rightShin = new THREE.Group();
  const rightFoot = new THREE.Group();
  const weaponMount = new THREE.Group();
  const helmetMesh = new THREE.Group();
  const armorVest = new THREE.Group();
  const backpackMesh = new THREE.Group();
  const parachuteGroup = new THREE.Group();

  const leftEyePivot = new THREE.Group();
  const rightEyePivot = new THREE.Group();
  const leftUpperLid = new THREE.Group();
  const rightUpperLid = new THREE.Group();
  const leftLowerLid = new THREE.Group();
  const rightLowerLid = new THREE.Group();
  const leftBrow = new THREE.Group();
  leftBrow.position.set(0, 0.022, 0.013);
  const rightBrow = new THREE.Group();
  rightBrow.position.set(0, 0.022, 0.013);
  const upperLip = new THREE.Group();
  upperLip.position.set(0, 0.099, 0.111);
  const lowerLip = new THREE.Group();
  const mouthCavity = new THREE.Group();
  const jawGroup = new THREE.Group();
  const headMesh = new THREE.Mesh(getSculptedHumanHeadGeo(), new THREE.MeshStandardMaterial());
  headMesh.updateMorphTargets();
  head.add(
    headMesh,
    leftEyePivot,
    rightEyePivot,
    leftUpperLid,
    rightUpperLid,
    leftLowerLid,
    rightLowerLid,
    leftBrow,
    rightBrow,
    upperLip,
    mouthCavity,
    jawGroup,
  );
  jawGroup.add(lowerLip);

  const faceRig: SoldierFaceRig = {
    headMesh,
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
  };

  leftArm.position.set(-RIG_SHOULDER_X, RIG_SHOULDER_Y, 0);
  leftForearm.position.set(0, -RIG_UPPER_ARM_LEN, 0);
  rightArm.position.set(RIG_SHOULDER_X, RIG_SHOULDER_Y, 0);
  rightForearm.position.set(0, -RIG_UPPER_ARM_LEN, 0);

  pelvis.add(torso);
  torso.add(head, leftArm, rightArm);
  leftArm.add(leftForearm);
  rightArm.add(rightForearm);
  leftLeg.add(leftShin);
  leftShin.add(leftFoot);
  rightLeg.add(rightShin);
  rightShin.add(rightFoot);
  root.add(pelvis, leftLeg, rightLeg, parachuteGroup);

  return {
    root,
    pelvis,
    torso,
    head,
    leftArm,
    leftForearm,
    rightArm,
    rightForearm,
    leftLeg,
    leftShin,
    leftFoot,
    rightLeg,
    rightShin,
    rightFoot,
    weaponMount,
    weaponMesh: new THREE.Group(),
    helmetMesh,
    armorVest,
    backpackMesh,
    parachuteGroup,
    faceRig,
  };
}

// 1. Safe Zone initialization & shrinking tests
{
  const zone = createInitialSafeZone(840, () => 0.5);
  assert.equal(zone.phase, 1);
  assert.equal(zone.isShrinking, false);
  assert.equal(isInsideSafeZone(0, 0, zone), true);
  assert.equal(isInsideSafeZone(900, 900, zone), false);

  // Advance past wait timer to trigger shrinking
  const shrinking = stepSafeZone(zone, zone.phaseTimerSec + 0.1, 840, () => 0.5);
  assert.equal(shrinking.isShrinking, true);

  // Advance halfway through shrink
  const midShrink = stepSafeZone(shrinking, 12.5, 840, () => 0.5);
  assert.ok(midShrink.currentRadius < zone.currentRadius);
  assert.ok(midShrink.currentRadius > zone.nextRadius);
}

// 2. Ballistics damage & armor/helmet mitigation tests
{
  const bodyNoArmor = computeWeaponDamage({
    weaponId: 'ar_m416',
    distance: 20,
    isHeadshot: false,
    armorLv: 0,
    helmetLv: 0,
  });
  const bodyLv3Armor = computeWeaponDamage({
    weaponId: 'ar_m416',
    distance: 20,
    isHeadshot: false,
    armorLv: 3,
    helmetLv: 0,
  });
  assert.ok(bodyNoArmor.hpDamage > bodyLv3Armor.hpDamage);

  const headSniper = computeWeaponDamage({
    weaponId: 'sniper_kar98',
    distance: 50,
    isHeadshot: true,
    armorLv: 0,
    helmetLv: 0,
  });
  assert.ok(headSniper.hpDamage >= 180);

  const longFalloff = computeWeaponDamage({
    weaponId: 'shotgun_s12k',
    distance: 150,
    isHeadshot: false,
    armorLv: 0,
    helmetLv: 0,
  });
  const closeShot = computeWeaponDamage({
    weaponId: 'shotgun_s12k',
    distance: 5,
    isHeadshot: false,
    armorLv: 0,
    helmetLv: 0,
  });
  assert.ok(closeShot.hpDamage > longFalloff.hpDamage);
}

// 3. Rank progression & tier calculation
{
  const winDelta = computeRankDelta('ranked', 1, 50, 8);
  const earlyExitDelta = computeRankDelta('ranked', 48, 50, 0);
  assert.ok(winDelta > 30);
  assert.ok(earlyExitDelta < 0);

  const noobTier = getRankTierInfo(34);
  assert.equal(noobTier.name, 'Noob');
  assert.equal(noobTier.currentInTier, 34);
  assert.equal(noobTier.tierSpan, 50);
}

// 4. View-relative damage indicator direction tests
{
  // Facing -Z (yaw = 0): ahead is -Z, right is +X, behind is +Z, left is -X
  assert.ok(Math.abs(computeDamageIndicatorAngleDeg(0, 0, 0, 0, -25) - 0) < 1e-6);
  assert.ok(Math.abs(computeDamageIndicatorAngleDeg(0, 0, 0, 25, 0) - 90) < 1e-6);
  assert.ok(Math.abs(Math.abs(computeDamageIndicatorAngleDeg(0, 0, 0, 0, 25)) - 180) < 1e-6);
  assert.ok(Math.abs(computeDamageIndicatorAngleDeg(0, 0, 0, -25, 0) - -90) < 1e-6);

  // Turned 90 degrees left (yaw = +PI/2, facing -X): attacker at -X is ahead (0 deg), -Z is right (+90 deg)
  assert.ok(Math.abs(computeDamageIndicatorAngleDeg(10, 10, Math.PI / 2, -15, 10) - 0) < 1e-6);
  assert.ok(Math.abs(computeDamageIndicatorAngleDeg(10, 10, Math.PI / 2, 10, -15) - 90) < 1e-6);
}

// 5. Terrain Normal & Two-Bone Leg IK Accuracy Tests
{
  const n = groundNormalAt('registan_green', 45, 70);
  const len = Math.hypot(n.nx, n.ny, n.nz);
  assert.ok(Math.abs(len - 1) < 1e-5, 'Terrain normal must be unit length');
  assert.ok(n.ny > 0.3, 'Terrain normal must point upward');
  assert.ok(Number.isFinite(groundHeightAt('desert_registan', -150, -110)));

  // Verify forward kinematics matches IK target across reachable leg poses
  const samples = [
    { fwdZ: 0.0, downY: 0.78 },
    { fwdZ: 0.16, downY: 0.58 },
    { fwdZ: -0.14, downY: 0.72 },
  ];
  for (const s of samples) {
    const { hipX, kneeX } = solveTwoBoneLegIK(s.fwdZ, s.downY);
    assert.ok(kneeX >= 0, 'Knee flexion must bend anatomically backward (>= 0)');
    const fkZ = -RIG_THIGH_LEN * Math.sin(hipX) - RIG_SHIN_LEN * Math.sin(hipX + kneeX);
    const fkY = RIG_THIGH_LEN * Math.cos(hipX) + RIG_SHIN_LEN * Math.cos(hipX + kneeX);
    assert.ok(Math.abs(fkZ - s.fwdZ) < 1e-4, `FK Z mismatch: ${fkZ} vs ${s.fwdZ}`);
    assert.ok(Math.abs(fkY - s.downY) < 1e-4, `FK Y mismatch: ${fkY} vs ${s.downY}`);
  }

  // Foot alignment tilts toes up on uphill +Z slope (normal points toward -Z)
  const uphill = computeTerrainFootAlignment({ nx: 0, ny: 0.92, nz: -0.39 }, 0, 0);
  assert.ok(uphill.ankleX < -0.35, 'Uphill ankle pitch should tilt toes upward');
  const flat = computeTerrainFootAlignment({ nx: 0, ny: 1, nz: 0 }, 0, 0);
  assert.ok(Math.abs(flat.ankleX) < 1e-6 && Math.abs(flat.ankleZ) < 1e-6);

  // Full blended IK on a sideways slope drops pelvis & flexes the uphill leg
  const rig = makeTestRig();
  const motion = createCharacterMotionState();
  const sideSlopeHeight = (x: number) => 2.0 + x * 1.4; // uphill on +X (rightLeg), downhill on -X (leftLeg)
  const sideSlopeNormal = () => {
    const inv = 1 / Math.hypot(-1.4, 1, 0);
    return { nx: -1.4 * inv, ny: 1 * inv, nz: 0 };
  };
  for (let i = 0; i < 30; i++) {
    updateSoldierMotion(rig, motion, {
      dt: 1 / 60,
      time: i / 60,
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
      worldX: 0,
      worldY: 2.0,
      worldZ: 0,
      rootYaw: 0,
      terrainHeightAt: sideSlopeHeight,
      terrainNormalAt: sideSlopeNormal,
    });
  }
  assert.ok(rig.pelvis.position.y < 0.9, 'Pelvis must lower on slopes so downhill foot stays planted');
  assert.ok(
    rig.rightShin.rotation.x > rig.leftShin.rotation.x + 0.25,
    'Uphill knee must bend significantly more than downhill knee',
  );
  assert.ok(Math.abs(rig.leftFoot.rotation.z) > 0.3, 'Foot roll must align with terrain slope normal');
}

// 6. Articulated Ragdoll Physics & Terrain Collision Tests
{
  const slopeHeight = (x: number, z: number) => 5.0 + x * 0.25 - z * 0.15;
  const slopeNormal = () => {
    const inv = 1 / Math.hypot(-0.25, 1, 0.15);
    return { nx: -0.25 * inv, ny: 1 * inv, nz: 0.15 * inv };
  };

  const state = createCharacterMotionState();
  triggerRagdollDeath(state, 1, 0, 1.5, true);
  assert.ok(state.pendingDeathImpulse !== null);

  const originY = slopeHeight(10, 10);
  const ragdoll = createRagdollBodyState(10, originY, 10, 0, 0.93, state.pendingDeathImpulse, 1);
  assert.ok(ragdoll.vx > 0, 'Ragdoll must inherit horizontal impulse along lethal shot direction');

  for (let step = 0; step < 140; step++) {
    stepRagdollPhysics(ragdoll, 1 / 60, slopeHeight, slopeNormal);
    const groundHere = slopeHeight(ragdoll.x, ragdoll.z);
    assert.ok(
      ragdoll.y >= groundHere + 0.15,
      `Ragdoll pelvis (${ragdoll.y}) must never tunnel below terrain (${groundHere})`,
    );
    assert.ok(ragdoll.lKneeX >= 0.05 && ragdoll.rKneeX >= 0.05, 'Knees must obey anatomical flexion limits');
  }
  assert.ok(ragdoll.x > 10.2, 'Ragdoll should travel along hit impulse before friction settles it');
  assert.ok(ragdoll.settled, 'Ragdoll must settle smoothly onto the terrain within ~2.3 seconds');
}

// 7. Vehicle Handling (Jeep & Motorbike), RPM/Skid Audio Telemetry & Impact Damage Tests
{
  const flatGround = () => 1.0;

  // Motorbike vs Jeep acceleration, top speed, RPM, and cornering roll
  const bike = createVehiclePhysicsState('bike', 0, 1.0, 0, 0);
  const jeep = createVehiclePhysicsState('jeep', 10, 1.0, 0, 0);

  for (let i = 0; i < 60; i++) {
    stepVehicleHandling(bike, {
      throttle: 1,
      steer: 0,
      handbrake: false,
      dt: 1 / 60,
      onRoad: true,
      groundAt: flatGround,
      worldHalfSize: 400,
    });
    stepVehicleHandling(jeep, {
      throttle: 1,
      steer: 0,
      handbrake: false,
      dt: 1 / 60,
      onRoad: true,
      groundAt: flatGround,
      worldHalfSize: 400,
    });
  }
  assert.ok(bike.speed > jeep.speed, 'Motorbike must accelerate faster than heavy 4x4 jeep');
  assert.ok(bike.rpm > VEHICLE_SPECS.bike.idleRpm + 2000, 'Motorbike RPM must climb under throttle');
  assert.ok(bike.gear >= 2 && jeep.gear >= 2, 'Automatic transmission must upshift with speed');

  // Cornering: motorbike leans INTO right turn (+roll), jeep body rolls OUTWARD (-roll)
  for (let i = 0; i < 20; i++) {
    stepVehicleHandling(bike, {
      throttle: 1,
      steer: 1,
      handbrake: false,
      dt: 1 / 60,
      onRoad: true,
      groundAt: flatGround,
      worldHalfSize: 400,
    });
    stepVehicleHandling(jeep, {
      throttle: 1,
      steer: 1,
      handbrake: false,
      dt: 1 / 60,
      onRoad: true,
      groundAt: flatGround,
      worldHalfSize: 400,
    });
  }
  assert.ok(bike.roll > 0.15, `Motorbike must lean into turn (+roll), got ${bike.roll}`);
  assert.ok(jeep.roll < -0.02, `Jeep body must roll outward in turn (-roll), got ${jeep.roll}`);

  // Handbrake + cornering produces tire skid intensity
  const skidRes = stepVehicleHandling(jeep, {
    throttle: 0,
    steer: 1,
    handbrake: true,
    dt: 1 / 60,
    onRoad: true,
    groundAt: flatGround,
    worldHalfSize: 400,
  });
  assert.ok(skidRes.skidIntensity > 0.35, 'Handbrake drift must raise tire skid intensity');

  // Uphill slope pitches nose upward (negative pitch in Three.js YXZ)
  const uphill = (_x: number, z: number) => 1.0 + z * 0.25;
  const hillJeep = createVehiclePhysicsState('jeep', 0, 1.0, 0, 0);
  for (let i = 0; i < 25; i++) {
    stepVehicleHandling(hillJeep, {
      throttle: 1,
      steer: 0,
      handbrake: false,
      dt: 1 / 60,
      onRoad: false,
      groundAt: uphill,
      worldHalfSize: 400,
    });
  }
  assert.ok(hillJeep.pitch < -0.1, `Uphill jeep pitch should lift front (-pitch), got ${hillJeep.pitch}`);

  // Airborne drop triggers landing impact speed
  const dropBike = createVehiclePhysicsState('bike', 0, 5.0, 0, 0);
  dropBike.grounded = false;
  let maxLanding = 0;
  for (let i = 0; i < 60; i++) {
    const res = stepVehicleHandling(dropBike, {
      throttle: 0,
      steer: 0,
      handbrake: false,
      dt: 1 / 60,
      onRoad: true,
      groundAt: flatGround,
      worldHalfSize: 400,
    });
    if (res.landingImpactSpeed > maxLanding) maxLanding = res.landingImpactSpeed;
  }
  assert.ok(maxLanding > 6.0, 'Airborne drop must register landing impact speed');

  // High-speed wall impact reduces HP, bounces velocity, and damages rider
  const crashBike = createVehiclePhysicsState('bike', 0, 1.0, 0, 0);
  crashBike.vz = 24;
  crashBike.speed = 24;
  const wallImp = resolveVehicleWallImpact(crashBike, 0, -1, 0.2);
  assert.ok(wallImp.impactSpeed >= 23);
  assert.ok(wallImp.vehicleDamage > 50, 'High-speed wall crash must damage vehicle chassis');
  assert.ok(wallImp.occupantDamage > 15, 'High-speed bike crash must damage rider');
  assert.ok(crashBike.vz < 0, 'Wall collision must bounce velocity back along impact normal');

  // Heavy Jeep colliding with light Motorbike transfers more damage/impulse to the bike
  const heavyJeep = createVehiclePhysicsState('jeep', 0, 1.0, 0, 0);
  heavyJeep.vz = 20;
  const parkedBike = createVehiclePhysicsState('bike', 0, 1.0, 2.2, 0);
  const col = resolveVehicleToVehicleImpact(heavyJeep, parkedBike);
  assert.equal(col.collided, true);
  assert.ok(col.damageB > col.damageA, 'Lighter motorbike must suffer greater impact damage than heavy jeep');
  assert.ok(parkedBike.vz > heavyJeep.vz, 'Lighter motorbike must receive larger momentum impulse');
}

// 8. Two-Bone Arm IK, Facial Expressions & Gait Counter-Torsion Tests
{
  const torso = new THREE.Group();
  const arm = new THREE.Group();
  const forearm = new THREE.Group();
  const wristProbe = new THREE.Group();
  const shoulderPos = new THREE.Vector3(-RIG_SHOULDER_X, RIG_SHOULDER_Y, 0);
  arm.position.copy(shoulderPos);
  forearm.position.set(0, -RIG_UPPER_ARM_LEN, 0);
  wristProbe.position.set(0, -RIG_FOREARM_LEN, 0);
  torso.add(arm);
  arm.add(forearm);
  forearm.add(wristProbe);

  const pole = new THREE.Vector3(-0.34, 0.08, -0.18);
  const armTargets = [
    new THREE.Vector3(-0.02, 0.28, 0.36),
    new THREE.Vector3(0.03, 0.34, 0.32),
    new THREE.Vector3(-0.1, 0.22, 0.4),
  ];
  for (const tgt of armTargets) {
    const sol = solveTwoBoneArmIK(shoulderPos, tgt, pole);
    assert.ok(sol.elbowX < 0, 'Anatomical elbow flexion must be negative around local +X');
    arm.rotation.set(sol.armX, sol.armY, sol.armZ);
    forearm.rotation.set(sol.elbowX, 0, 0);
    torso.updateMatrixWorld(true);
    const actualWrist = new THREE.Vector3();
    wristProbe.getWorldPosition(actualWrist);
    const err = actualWrist.distanceTo(tgt);
    assert.ok(err < 1e-3, `Arm IK wrist error too high: ${err}`);
  }

  // Facial expressions & morph-target blend shapes: ADS squint, Exertion mouth, Pain grimace, Blink, Dead
  const headGeo = getSculptedHumanHeadGeo();
  const basePosAttr = headGeo.attributes.position;
  const morphTargets = headGeo.morphAttributes.position;
  assert.ok(morphTargets, 'Sculpted head geometry must define position morph targets');
  assert.equal(morphTargets.length, CHARACTER_BLEND_SHAPES.length, 'All facial blend shapes must have morph targets');
  for (let m = 0; m < morphTargets.length; m++) {
    const tAttr = morphTargets[m];
    let maxDisp = 0;
    for (let v = 0; v < basePosAttr.count; v++) {
      const disp = Math.hypot(
        tAttr.getX(v) - basePosAttr.getX(v),
        tAttr.getY(v) - basePosAttr.getY(v),
        tAttr.getZ(v) - basePosAttr.getZ(v),
      );
      if (disp > maxDisp) maxDisp = disp;
    }
    assert.ok(maxDisp > 0.003, `Blend shape ${CHARACTER_BLEND_SHAPES[m]} must visibly deform facial vertices`);
  }

  const rig = makeTestRig();
  const dict = rig.faceRig!.headMesh.morphTargetDictionary!;
  const influences = rig.faceRig!.headMesh.morphTargetInfluences!;
  for (const name of CHARACTER_BLEND_SHAPES) {
    assert.ok(dict[name] !== undefined, `morphTargetDictionary missing blend shape: ${name}`);
  }

  const state = createCharacterMotionState();
  state.blinkTimer = 0.01;
  let sawBlink = false;
  for (let i = 0; i < 20; i++) {
    updateFacialExpressions(rig, state, {
      dt: 1 / 60,
      time: 1.0 + i / 60,
      speed: 0,
      isSprinting: false,
      isAds: true,
      pitch: -0.2,
      knocked: false,
      dead: false,
      emote: null,
    });
    if (state.blinkProgress > 0) sawBlink = true;
  }
  assert.ok(sawBlink, 'Blink cycle must trigger when blinkTimer elapses');
  assert.ok(rig.faceRig!.leftUpperLid.rotation.x > -0.22, 'Eyelid must drop during blink/ADS');
  assert.ok(rig.faceRig!.leftBrow.position.y < 0.022, 'Eyebrows must furrow downward in ADS');
  assert.ok(influences[dict.eyeSquint] > 0.5, 'ADS aiming must drive eyeSquint morph target');
  assert.ok(influences[dict.browFurrow] > 0.45, 'ADS aiming must drive browFurrow morph target');

  // Sprint / combat exertion drives mouthExertion blend shape
  for (let i = 0; i < 20; i++) {
    updateFacialExpressions(rig, state, {
      dt: 1 / 60,
      time: 1.5 + i / 60,
      speed: 9.5,
      isSprinting: true,
      isAds: false,
      pitch: 0,
      knocked: false,
      dead: false,
      emote: null,
      isExerting: true,
    });
  }
  assert.ok(influences[dict.mouthExertion] > 0.25, 'Combat exertion must drive mouthExertion morph target');

  // Direct blend shape override helper clamps [0..1] and updates morphTargetInfluences
  setCharacterBlendShape(rig, 'mouthSmile', 1.4);
  assert.equal(rig.faceRig!.blendWeights.mouthSmile, 1);
  assert.equal(influences[dict.mouthSmile], 1);

  // Pain grimace opens jaw, lifts upper lip & drives mouthGrimace blend shape
  for (let i = 0; i < 20; i++) {
    updateFacialExpressions(rig, state, {
      dt: 1 / 60,
      time: 2 + i / 60,
      speed: 0,
      isSprinting: false,
      isAds: false,
      pitch: 0,
      knocked: false,
      dead: false,
      emote: null,
      pain: true,
    });
  }
  assert.ok(rig.faceRig!.jawGroup.rotation.x > 0.1, 'Pain expression must open jaw');
  assert.ok(rig.faceRig!.upperLip.position.y > 0.099, 'Pain expression must lift upper lip');
  assert.ok(influences[dict.mouthGrimace] > 0.6, 'Pain expression must drive mouthGrimace morph target');

  // Dead state closes eyes & sets eyeBlink blend shape
  updateFacialExpressions(rig, state, {
    dt: 0.05,
    time: 3.0,
    speed: 0,
    isSprinting: false,
    isAds: false,
    pitch: 0,
    knocked: false,
    dead: true,
    emote: null,
  });
  assert.ok(rig.faceRig!.leftUpperLid.rotation.x > 0.4, 'Dead character eyelids must close');
  assert.ok(influences[dict.eyeBlink] > 0.85, 'Dead character must set eyeBlink morph target');

  // Walking gait exhibits lateral weight shift & opposing torso/pelvis axial counter-torsion
  const walkRig = makeTestRig();
  const walkState = createCharacterMotionState();
  walkState.phase = Math.PI * 0.48;
  let maxLateralShift = 0;
  let sawCounterTorsion = false;
  for (let i = 0; i < 30; i++) {
    updateSoldierMotion(walkRig, walkState, {
      dt: 1 / 60,
      time: i / 60,
      speed: 6.5,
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
    });
    maxLateralShift = Math.max(maxLateralShift, Math.abs(walkRig.pelvis.position.x));
    if (walkRig.pelvis.rotation.y * walkRig.torso.rotation.y < -1e-4) {
      sawCounterTorsion = true;
    }
  }
  assert.ok(maxLateralShift > 0.008, 'Walking gait must include lateral pelvic weight shift');
  assert.ok(sawCounterTorsion, 'Torso and pelvis must counter-rotate axially during walking');
}

// 9. Subsurface Scattering (SSS) Shader & Dermal Pore Detail Texture Tests
{
  const poreTex = getSkinPoreDetailTexture();
  assert.equal(poreTex.image.width, 512);
  assert.equal(poreTex.image.height, 512);
  assert.equal(poreTex.colorSpace, THREE.NoColorSpace);
  assert.equal(poreTex.generateMipmaps, true);
  assert.equal(poreTex.magFilter, THREE.LinearFilter);
  assert.equal(poreTex.minFilter, THREE.LinearMipmapLinearFilter);

  const poreData = poreTex.image.data as Uint8Array;
  let minCavity = 255;
  let maxCavity = 0;
  let minRough = 255;
  let maxRough = 0;
  for (let i = 0; i < poreData.length; i += 4) {
    if (poreData[i + 2] < minCavity) minCavity = poreData[i + 2];
    if (poreData[i + 2] > maxCavity) maxCavity = poreData[i + 2];
    if (poreData[i + 3] < minRough) minRough = poreData[i + 3];
    if (poreData[i + 3] > maxRough) maxRough = poreData[i + 3];
  }
  assert.ok(minCavity < 210 && maxCavity > 245, 'Pore detail texture must encode Voronoi pore cavity occlusion contrast');
  assert.ok(maxRough - minRough > 55, 'Pore detail texture must modulate micro-roughness between pits and ridges');

  const headNormalTex = getSkinNormalTexture(true);
  const bodyNormalTex = getSkinNormalTexture(false);
  assert.equal(headNormalTex.image.width, 512);
  assert.equal(bodyNormalTex.image.width, 512);
  assert.equal(headNormalTex.colorSpace, THREE.NoColorSpace);

  // Subsurface map anatomical UV peaks (ear at u=0.75,v=0.50 & nose at u=0.50,v=0.475 vs forehead u=0.50,v=0.72)
  const sssHeadTex = getSkinSubsurfaceMap(true);
  const sssData = sssHeadTex.image.data as Uint8Array;
  const sampleSss = (u: number, v: number) => {
    const px = Math.min(511, Math.max(0, Math.round(u * 511)));
    const py = Math.min(511, Math.max(0, Math.round(v * 511)));
    const idx = (py * 512 + px) * 4;
    return {
      thickness: sssData[idx] / 255,
      perfusion: sssData[idx + 1] / 255,
      curve: sssData[idx + 2] / 255,
      sebum: sssData[idx + 3] / 255,
    };
  };
  const earSss = sampleSss(0.75, 0.5);
  const noseSss = sampleSss(0.5, 0.475);
  const foreheadSss = sampleSss(0.5, 0.72);
  const jawEdgeSss = sampleSss(0.35, 0.2);

  assert.ok(earSss.thickness > foreheadSss.thickness + 0.35, 'Ear cartilage must have higher SSS translucency than cranial forehead');
  assert.ok(noseSss.perfusion > jawEdgeSss.perfusion + 0.25, 'Nose must have higher vascular perfusion than jaw edge');
  assert.ok(noseSss.sebum > jawEdgeSss.sebum + 0.25, 'T-zone nose must have higher sebum specular mask than jaw');

  // Roughness map UV alignment: forehead (v=0.69) & nose (v=0.50) are dewier (lower roughness) than matte jaw (v=0.22)
  const headRoughTex = getSkinRoughnessTexture(true);
  const roughData = headRoughTex.image.data as Uint8Array;
  const sampleRough = (u: number, v: number) => {
    const px = Math.min(511, Math.max(0, Math.round(u * 511)));
    const py = Math.min(511, Math.max(0, Math.round(v * 511)));
    return roughData[(py * 512 + px) * 4] / 255;
  };
  assert.ok(sampleRough(0.5, 0.5) < sampleRough(0.5, 0.22) - 0.15, 'Nose T-zone must be smoother than matte jaw');
  assert.ok(sampleRough(0.5, 0.69) < sampleRough(0.5, 0.22) - 0.12, 'Forehead T-zone must be smoother than matte jaw');

  // SSS shader patching & material creation
  const patchedFrag = patchSkinSSSFragmentShader(THREE.ShaderLib.physical.fragmentShader);
  assert.ok(patchedFrag.includes('RE_Direct_SkinSSS'), 'Patched shader must define RE_Direct_SkinSSS');
  assert.ok(patchedFrag.includes('RE_IndirectDiffuse_SkinSSS'), 'Patched shader must define RE_IndirectDiffuse_SkinSSS');
  assert.ok(patchedFrag.includes('#define RE_Direct RE_Direct_SkinSSS'), 'Patched shader must override RE_Direct');
  assert.ok(patchedFrag.includes('texture2D( uPoreDetailMap, vNormalMapUv * uPoreScale )'), 'Patched shader must sample tiled pore detail');
  assert.ok(patchedFrag.includes('texture2D( uSubsurfaceMap, vNormalMapUv )'), 'Patched shader must sample subsurface map');

  const headMat = createSkinSSSMaterial({ skinColor: 0xc88a62, isHead: true });
  assert.equal(headMat.customProgramCacheKey(), 'skin-sss-v1');
  const headUniforms = headMat.userData.skinSSSUniforms as SkinSSSUniforms;
  assert.ok(headUniforms, 'Skin material must expose skinSSSUniforms');
  assert.ok(headUniforms.uScatterRadius.value.x > headUniforms.uScatterRadius.value.y * 2.0, 'Red SSS radius must exceed green by >=2x');
  assert.ok(headUniforms.uScatterRadius.value.y > headUniforms.uScatterRadius.value.z * 1.5, 'Green SSS radius must exceed blue');

  const fairScatter = computeSkinScatterColor(0xf0c2a4);
  const deepScatter = computeSkinScatterColor(0x523120);
  assert.ok(fairScatter.r > deepScatter.r, 'Scatter color luminance must adapt to skin tone');
}

// 10. CharacterAnimationController & Combat Exertion Sound Sync Tests
{
  const actorId = `test_actor_${Date.now()}`;
  const rig = makeTestRig();
  const controller = new CharacterAnimationController({ actorId, rig });
  const dict = rig.faceRig!.headMesh.morphTargetDictionary!;
  const influences = rig.faceRig!.headMesh.morphTargetInfluences!;

  // 10a. Unrelated actor's sound event must NOT move this character's mouth
  soundEngine.playCombatExertion('melee_grunt', 1.0, `${actorId}_other`);
  controller.updateFacialOnly({
    dt: 0.04,
    time: 0.04,
    speed: 0,
    isSprinting: false,
    isAds: false,
    pitch: 0,
    knocked: false,
    dead: false,
    emote: null,
  });
  assert.ok(
    controller.state.exertionAudioLevel < 0.02,
    'Exertion sound for a different actorId must not trigger mouth movement',
  );

  // 10b. Triggering melee_grunt for this actor opens jaw & drives mouthExertion blend shape
  const emitted = soundEngine.playCombatExertion('melee_grunt', 0.95, actorId);
  assert.ok(emitted !== null, 'playCombatExertion must emit event even when headless/muted');
  for (let step = 0; step < 3; step++) {
    controller.updateFacialOnly({
      dt: 0.025,
      time: 0.1 + step * 0.025,
      speed: 0,
      isSprinting: false,
      isAds: false,
      pitch: 0,
      knocked: false,
      dead: false,
      emote: null,
    });
  }
  const peakWeights = controller.getBlendShapes();
  assert.ok(peakWeights.mouthExertion > 0.5, 'melee_grunt audio must drive mouthExertion blend shape');
  assert.ok(influences[dict.mouthExertion] > 0.5, 'melee_grunt audio must update morphTargetInfluences');
  assert.ok(rig.faceRig!.jawGroup.rotation.x > 0.08, 'melee_grunt audio must rotate 3D jawGroup open');
  assert.ok(rig.faceRig!.upperLip.position.y > 0.0995, 'melee_grunt audio must lift upperLip');
  assert.ok(rig.faceRig!.mouthCavity.scale.y > 0.6, 'melee_grunt audio must expand mouthCavity');

  // Mouth settles back down once exertion sound duration finishes
  for (let step = 0; step < 20; step++) {
    controller.updateFacialOnly({
      dt: 0.04,
      time: 0.3 + step * 0.04,
      speed: 0,
      isSprinting: false,
      isAds: false,
      pitch: 0,
      knocked: false,
      dead: false,
      emote: null,
    });
  }
  assert.ok(
    controller.getBlendShapes().mouthExertion < 0.12,
    'Mouth exertion must decay after combat exertion sound finishes',
  );

  // 10c. pain_grunt drives mouthGrimace + mouthExertion simultaneously
  soundEngine.playCombatExertion('pain_grunt', 1.0, actorId);
  for (let step = 0; step < 3; step++) {
    controller.updateFacialOnly({
      dt: 0.025,
      time: 1.2 + step * 0.025,
      speed: 0,
      isSprinting: false,
      isAds: false,
      pitch: 0,
      knocked: false,
      dead: false,
      emote: null,
    });
  }
  assert.ok(controller.getBlendShapes().mouthGrimace > 0.45, 'pain_grunt audio must trigger mouthGrimace');

  // 10d. ADS squinting & automatic blink via controller.update()
  controller.state.blinkTimer = 0.01;
  controller.state.blinkProgress = 0;
  for (let step = 0; step < 8; step++) {
    controller.update({
      dt: 0.016,
      time: 2.0 + step * 0.016,
      speed: 0,
      vy: 0,
      grounded: true,
      stance: 'stand',
      isSprinting: false,
      isAds: true,
      hasWeapon: true,
      pitch: 0,
      strafeInput: 0,
      knocked: false,
      dead: false,
      inParachute: false,
      inFreefall: false,
      reloadProgress: 0,
      emote: null,
    });
  }
  const adsWeights = controller.getBlendShapes();
  assert.ok(adsWeights.eyeSquint > 0.55, 'Controller ADS update must drive eyeSquint');
  assert.ok(adsWeights.browFurrow > 0.5, 'Controller ADS update must drive browFurrow');

  // 10e. Direct blend shape override persists across updates and clears on null
  controller.setBlendShape('mouthSmile', 0.9);
  controller.updateFacialOnly({
    dt: 0.03,
    time: 2.5,
    speed: 0,
    isSprinting: false,
    isAds: false,
    pitch: 0,
    knocked: false,
    dead: false,
    emote: null,
  });
  assert.ok(Math.abs(controller.getBlendShapes().mouthSmile - 0.9) < 1e-4, 'Blend shape override must persist');
  controller.setBlendShape('mouthSmile', null);

  // 10f. dispose() stops listening to soundEngine exertion events
  controller.dispose();
  controller.reset();
  soundEngine.playCombatExertion('sprint_breath', 1.0, actorId);
  assert.equal(controller.state.exertionSoundTimer, 0, 'Disposed controller must ignore exertion sound events');
}

console.log('ALL ZONE, IK, RAGDOLL, FACIAL, SSS, ANIM CONTROLLER & VEHICLE TESTS PASSED');
