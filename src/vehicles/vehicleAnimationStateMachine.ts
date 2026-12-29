import * as THREE from 'three';
import { CharacterPose } from '../character/characterTypes';
import { computeCharacterPose, createNeutralPose, lerpCharacterPose } from '../character/characterAnimator';
import { VehicleContactRig } from './vehicleContactRig';
import { VehicleKind } from './vehicleTypes';

export type VehicleRiderState =
  | 'WALKING'
  | 'APPROACHING_VEHICLE'
  | 'MOUNTING'
  | 'STATIONARY_RIDING'
  | 'ACCELERATING'
  | 'CRUISING'
  | 'COASTING'
  | 'TURNING_LEFT'
  | 'TURNING_RIGHT'
  | 'BRAKING'
  | 'REVERSING'
  | 'STOPPING'
  | 'DISMOUNTING'
  | 'COLLISION_REACTION'
  | 'FALLING_AND_RECOVERY';

export interface VehicleMotionSample {
  kind: VehicleKind;
  speedMs: number;
  maxSpeedMs: number;
  steerAngle: number;
  leanAngle: number;
  throttleLoad: number;
  weightTransfer: number;
  isBraking: boolean;
  isReversing: boolean;
  isPedaling: boolean;
  crankAngle: number;
  instabilityTimer: number;
  disabledTimer: number;
}

export function createVehicleMotionSample(kind: VehicleKind): VehicleMotionSample {
  return {
    kind,
    speedMs: 0,
    maxSpeedMs: kind === 'bicycle' ? 7.0 : kind === 'motorcycle' ? 33.34 : 41.67,
    steerAngle: 0,
    leanAngle: 0,
    throttleLoad: 0,
    weightTransfer: 0,
    isBraking: false,
    isReversing: false,
    isPedaling: false,
    crankAngle: 0,
    instabilityTimer: 0,
    disabledTimer: 0,
  };
}

/**
 * Shared zero-allocation runtime motion registry keyed by vehicle instanceId.
 * Allows SeatedAvatarRider & DevVisualizers to read live dynamics without React re-renders.
 */
export const liveVehicleMotionById: Record<string, VehicleMotionSample> = {};

export interface VehicleRiderRuntime {
  state: VehicleRiderState;
  prevState: VehicleRiderState;
  stateTime: number;
  mountProgress: number;       // 0..1 smooth blend into vehicle seat & IK
  footDownBlend: number;       // 0 = on peg/pedal, 1 = left foot planted on ground
  standingPedalBlend: number;  // 0 = seated, 1 = standing sprint pedaling on bicycle
  coastBlend: number;          // 0 = pedaling, 1 = coasting on bicycle
  reverseWalkPhase: number;    // foot-paddle phase when walking moto/bike backward
  collisionRecoil: number;     // 0..1 impact recoil
  pelvisOffsetY: number;       // vertical lift (standing pedal / mount arc)
  pelvisOffsetZ: number;       // fore-aft shift (braking/accel/tuck)
  ikWeight: number;            // 0..1 hand/foot IK blend weight
  fingerCurl: number;          // 0..1 hand grip wrap
  currentPose: CharacterPose;
  targetPose: CharacterPose;
}

export function createVehicleRiderRuntime(): VehicleRiderRuntime {
  return {
    state: 'MOUNTING',
    prevState: 'MOUNTING',
    stateTime: 0,
    mountProgress: 0,
    footDownBlend: 1,
    standingPedalBlend: 0,
    coastBlend: 0,
    reverseWalkPhase: 0,
    collisionRecoil: 0,
    pelvisOffsetY: 0,
    pelvisOffsetZ: 0,
    ikWeight: 1,
    fingerCurl: 0.72,
    currentPose: createNeutralPose(),
    targetPose: createNeutralPose(),
  };
}

/**
 * Resolves the active rider animation state from live vehicle motion with hysteresis.
 */
export function selectVehicleRiderState(
  motion: VehicleMotionSample,
  mountProgress: number,
  currentState: VehicleRiderState
): VehicleRiderState {
  if (motion.disabledTimer > 0.1) return 'FALLING_AND_RECOVERY';
  if (motion.instabilityTimer > 0.15) return 'COLLISION_REACTION';
  if (mountProgress < 0.92) return 'MOUNTING';

  const absSpeed = Math.abs(motion.speedMs);
  if (motion.isReversing || motion.speedMs < -0.25) return 'REVERSING';
  if (motion.isBraking && absSpeed > 1.8) return 'BRAKING';
  if (motion.isBraking && absSpeed <= 1.8 && absSpeed > 0.25) return 'STOPPING';

  const stationaryExit = currentState === 'STATIONARY_RIDING' ? 0.65 : 0.4;
  if (absSpeed < stationaryExit) return 'STATIONARY_RIDING';

  if (motion.steerAngle > 0.14 && absSpeed > 1.2) return 'TURNING_LEFT';
  if (motion.steerAngle < -0.14 && absSpeed > 1.2) return 'TURNING_RIGHT';

  if (motion.kind === 'bicycle' && !motion.isPedaling && absSpeed > 0.65) {
    return 'COASTING';
  }
  if (motion.throttleLoad > 0.4) return 'ACCELERATING';
  return 'CRUISING';
}

/**
 * Steps the vehicle rider animation state machine and computes blended base pose +
 * procedural offsets for analytical 2-bone IK (zero allocations per frame).
 */
export function stepVehicleRiderStateMachine(
  rt: VehicleRiderRuntime,
  rig: VehicleContactRig,
  motion: VehicleMotionSample,
  elapsedSec: number,
  dt: number,
  avatarRestHipHeight = 0.962
): VehicleRiderRuntime {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const nextState = selectVehicleRiderState(motion, rt.mountProgress, rt.state);
  if (nextState !== rt.state) {
    rt.prevState = rt.state;
    rt.state = nextState;
    rt.stateTime = 0;
  } else {
    rt.stateTime += clampedDt;
  }

  // Smooth mounting blend (~0.36s leg-over-saddle / cabin entry)
  rt.mountProgress = Math.min(1, rt.mountProgress + clampedDt * 2.8);
  rt.ikWeight = THREE.MathUtils.smoothstep(rt.mountProgress, 0.12, 0.88);

  const posture = rig.posture;
  const baseMode =
    motion.kind === 'bicycle'
      ? 'ride_bike'
      : motion.kind === 'car'
        ? 'drive_car'
        : 'ride_moto';

  computeCharacterPose(baseMode, elapsedSec, rt.targetPose);

  // Proportion-aware retargeting: shorter avatars lean slightly more forward to keep elbows relaxed
  const heightRatio = THREE.MathUtils.clamp(avatarRestHipHeight / 0.962, 0.88, 1.12);
  const reachCompensation = (1.0 - heightRatio) * 0.22;

  const absSpeed = Math.abs(motion.speedMs);
  const speedNorm = THREE.MathUtils.clamp(absSpeed / Math.max(1, motion.maxSpeedMs), 0, 1);
  const steer = THREE.MathUtils.clamp(motion.steerAngle, -0.55, 0.55);

  const isTwoWheel = motion.kind === 'motorcycle' || motion.kind === 'bicycle';

  // Stationary / low-speed foot-down blend on 2-wheelers
  const wantFootDown =
    isTwoWheel &&
    (rt.state === 'STATIONARY_RIDING' ||
      rt.state === 'STOPPING' ||
      rt.state === 'REVERSING' ||
      (absSpeed < 1.35 && motion.throttleLoad < 0.15));
  const footDownTarget = wantFootDown ? 1 : 0;
  const footRate = wantFootDown ? 7.5 : 10.0;
  rt.footDownBlend = THREE.MathUtils.lerp(
    rt.footDownBlend,
    footDownTarget,
    1 - Math.exp(-footRate * clampedDt)
  );

  // Bicycle standing sprint pedaling when accelerating hard at low-mid speeds
  const wantStandingPedal =
    motion.kind === 'bicycle' &&
    motion.isPedaling &&
    motion.throttleLoad > 0.65 &&
    absSpeed > 1.2 &&
    absSpeed < motion.maxSpeedMs * 0.62 &&
    Math.abs(steer) < 0.18;
  rt.standingPedalBlend = THREE.MathUtils.lerp(
    rt.standingPedalBlend,
    wantStandingPedal ? 1 : 0,
    1 - Math.exp(-5.0 * clampedDt)
  );

  // Bicycle coasting state
  const wantCoast = motion.kind === 'bicycle' && !motion.isPedaling && absSpeed > 0.65;
  rt.coastBlend = THREE.MathUtils.lerp(
    rt.coastBlend,
    wantCoast ? 1 : 0,
    1 - Math.exp(-6.5 * clampedDt)
  );

  // Reversing walk-back step cycle on 2-wheelers
  if (rt.state === 'REVERSING' && isTwoWheel) {
    rt.reverseWalkPhase += Math.max(2.0, absSpeed * 2.8) * clampedDt;
  }

  // Impact recoil
  const impactTarget =
    rt.state === 'COLLISION_REACTION' || rt.state === 'FALLING_AND_RECOVERY' ? 1 : 0;
  rt.collisionRecoil = THREE.MathUtils.lerp(
    rt.collisionRecoil,
    impactTarget,
    1 - Math.exp(-(impactTarget > rt.collisionRecoil ? 18 : 6) * clampedDt)
  );

  const p = rt.targetPose;
  const baseTorsoPitch = (posture?.torsoPitch ?? (motion.kind === 'car' ? -0.14 : 0.28)) + reachCompensation;
  const baseHeadPitch = posture?.headPitch ?? -baseTorsoPitch * 0.78;

  if (motion.kind === 'motorcycle') {
    const accelTuck = motion.throttleLoad * 0.12 + speedNorm * 0.10;
    const brakeBrace = motion.isBraking ? -0.16 : 0;
    const stopUpright = -rt.footDownBlend * 0.10;
    const recoilPitch =
      rt.collisionRecoil * Math.sin(rt.stateTime * 16) * 0.16 - rt.collisionRecoil * 0.12;

    p.torsoPitch = baseTorsoPitch + accelTuck + brakeBrace + stopUpright + recoilPitch;
    // Slight subtle hip tilt toward planted left foot when stationary
    p.torsoRoll =
      steer * (posture?.maxTorsoLean ?? 0.38) * 0.24 -
      rt.footDownBlend * 0.045 +
      motion.leanAngle * 0.18;
    p.torsoYaw = steer * 0.24;
    p.headPitch = -p.torsoPitch * 0.78 + baseHeadPitch * 0.15;
    p.headYaw = steer * 0.42 + (rt.state === 'REVERSING' ? 0.55 : 0);

    rt.pelvisOffsetY =
      (1 - rt.mountProgress) * 0.18 +
      Math.sin(elapsedSec * 1.8) * 0.002 * (1 - speedNorm * 0.5);
    rt.pelvisOffsetZ = motion.isBraking ? 0.025 : motion.throttleLoad * -0.02;
    rt.fingerCurl = 0.78;
  } else if (motion.kind === 'bicycle') {
    const standingBob =
      rt.standingPedalBlend * (0.085 + Math.abs(Math.sin(motion.crankAngle)) * 0.028);
    const standingSway =
      rt.standingPedalBlend * Math.sin(motion.crankAngle) * 0.055;
    const brakeBrace = motion.isBraking ? -0.11 : 0;
    const stopUpright = -rt.footDownBlend * 0.08;
    const coastRelax = -rt.coastBlend * 0.05;

    p.torsoPitch =
      baseTorsoPitch +
      rt.standingPedalBlend * 0.14 +
      brakeBrace +
      stopUpright +
      coastRelax -
      rt.collisionRecoil * 0.12;
    p.torsoRoll =
      steer * 0.18 +
      standingSway -
      rt.footDownBlend * 0.04 +
      motion.leanAngle * 0.15;
    p.torsoYaw = steer * 0.08 + standingSway * 0.7;
    p.headPitch = -p.torsoPitch * 0.8 + 0.02;
    p.headYaw = steer * 0.45 + (rt.state === 'REVERSING' ? 0.58 : 0);

    rt.pelvisOffsetY = (1 - rt.mountProgress) * 0.16 + standingBob;
    rt.pelvisOffsetZ = rt.standingPedalBlend * 0.055 + (motion.isBraking ? 0.02 : 0);
    rt.fingerCurl = 0.72;
  } else {
    // Car driver posture: reclined into seatback, subtle G-force sway & look-into-turn / reverse check
    const accelBack = -motion.throttleLoad * 0.035;
    const brakeForward = motion.isBraking ? 0.065 : 0;
    const cornerRoll = THREE.MathUtils.clamp(-steer * speedNorm * 0.10, -0.09, 0.09);

    p.torsoPitch = baseTorsoPitch + accelBack + brakeForward + rt.collisionRecoil * 0.18;
    p.torsoRoll = cornerRoll;
    p.torsoYaw = rt.state === 'REVERSING' ? -0.26 : steer * 0.04;
    p.headPitch = baseHeadPitch - brakeForward * 0.5;
    p.headYaw = rt.state === 'REVERSING' ? -0.58 : steer * 0.34;

    rt.pelvisOffsetY = 0;
    rt.pelvisOffsetZ = 0;
    rt.fingerCurl = 0.66;
  }

  const blendRate = 1 - Math.exp(-14 * clampedDt);
  lerpCharacterPose(rt.currentPose, rt.targetPose, blendRate);
  return rt;
}
