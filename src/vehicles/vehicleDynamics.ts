import { EffectiveSurface } from './surfacePhysics';
import { VehicleConfig } from './vehicleTypes';

/**
 * Bump when vehicle physics feel/limits materially change so time-trial
 * personal bests remain transparently comparable.
 */
export const RACE_PHYSICS_VERSION = 3;

export type VehicleDriveState = 'IDLE' | 'ACCEL' | 'COAST' | 'BRAKE' | 'REVERSE';

export interface VehicleDynamicState {
  speed: number;         // longitudinal m/s (1 world unit = 1 meter)
  lateralSpeed: number;  // local lateral slip m/s
  yaw: number;
  steerAngle: number;
  leanAngle: number;
  pitchAngle: number;
  bodyRollAngle: number;
  weightTransfer: number; // -1 (hard accel squat) .. +1 (hard brake dive)
  slipAngleRad: number;
  wheelSpin: number;
  pedalAngle: number;
  engineRpmNorm: number; // 0..1 approximate RPM
  throttleLoad: number;  // 0..1
  currentGear: number;   // -1 = R, 0 = N, 1..6 = forward gears
  driveState: VehicleDriveState;
  isBraking: boolean;
  isReversing: boolean;
  isPedaling: boolean;
  isDrifting: boolean;
  condition: number;         // 0..100 vehicle structural health
  instabilityTimer: number;  // >0 causes steering wobble after moderate impacts
  disabledTimer: number;     // >0 stalls drive after severe crashes
  surfaceId: EffectiveSurface['id'];
  surfaceLabel: string;
  isWet: boolean;
}

export interface VehicleStepInput {
  forward: boolean;
  backward: boolean;
  handbrake: boolean;
  steerInput: number; // -1 (right) .. +1 (left)
  dt: number;
  surface: EffectiveSurface;
  slipstream?: number; // 0..1 drafting boost
}

export function sanitizeFinite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

export function msToKmh(speedMs: number): number {
  if (!Number.isFinite(speedMs)) return 0;
  return Math.round(Math.abs(speedMs) * 3.6);
}

export function kmhToMs(kmh: number): number {
  if (!Number.isFinite(kmh)) return 0;
  return kmh / 3.6;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

function dampAlpha(rate: number, dt: number): number {
  return 1 - Math.exp(-Math.max(0, rate) * Math.max(0, dt));
}

export function createVehicleDynamicState(initialYaw = 0): VehicleDynamicState {
  return {
    speed: 0,
    lateralSpeed: 0,
    yaw: sanitizeFinite(initialYaw, 0),
    steerAngle: 0,
    leanAngle: 0,
    pitchAngle: 0,
    bodyRollAngle: 0,
    weightTransfer: 0,
    slipAngleRad: 0,
    wheelSpin: 0,
    pedalAngle: 0,
    engineRpmNorm: 0,
    throttleLoad: 0,
    currentGear: 0,
    driveState: 'IDLE',
    isBraking: false,
    isReversing: false,
    isPedaling: false,
    isDrifting: false,
    condition: 100,
    instabilityTimer: 0,
    disabledTimer: 0,
    surfaceId: 'asphalt',
    surfaceLabel: 'Asphalt',
    isWet: false,
  };
}

/**
 * Computes approximate gear (5-speed standard or 6-speed sport) and normalized RPM.
 * Bicycles return gear 0 and RPM 0 (no engine).
 */
export function computeGearAndRpm(
  config: VehicleConfig,
  speedMs: number,
  throttleLoad: number
): { gear: number; rpmNorm: number } {
  if (config.kind === 'bicycle') {
    return { gear: 0, rpmNorm: 0 };
  }

  const absSpeed = Math.abs(speedMs);
  if (speedMs < -0.2) {
    const revNorm = clamp(absSpeed / Math.max(0.5, config.maxReverseMs), 0, 1);
    return { gear: -1, rpmNorm: clamp(0.18 + revNorm * 0.65 + throttleLoad * 0.12, 0.16, 1) };
  }
  if (absSpeed < 0.25) {
    return { gear: 0, rpmNorm: clamp(0.14 + throttleLoad * 0.18, 0.12, 0.4) };
  }

  const ratio = clamp(absSpeed / Math.max(1, config.maxSpeedMs), 0, 1);
  const bands =
    config.performanceTier === 'sport'
      ? [0.16, 0.31, 0.47, 0.65, 0.83, 1.0]
      : [0.18, 0.36, 0.56, 0.78, 1.0];
  let gear = bands.length;
  let bandMin = 0;
  let bandMax = 1;
  for (let i = 0; i < bands.length; i++) {
    if (ratio <= bands[i]) {
      gear = i + 1;
      bandMin = i === 0 ? 0 : bands[i - 1];
      bandMax = bands[i];
      break;
    }
  }
  const inGear = (ratio - bandMin) / Math.max(0.01, bandMax - bandMin);
  const rpm = clamp(0.32 + inGear * 0.58 + throttleLoad * 0.12, 0.18, 1.0);
  return { gear, rpmNorm: rpm };
}

/**
 * Pure, deterministic vehicle dynamics step (zero per-frame heap allocations).
 * Computes longitudinal acceleration/drag, lateral slip/drifting, speed-dependent steering,
 * suspension weight transfer, and two-wheel lean.
 */
export function stepVehicleDynamics(
  config: VehicleConfig,
  state: VehicleDynamicState,
  input: VehicleStepInput
): VehicleDynamicState {
  state.speed = sanitizeFinite(state.speed, 0);
  state.lateralSpeed = sanitizeFinite(state.lateralSpeed, 0);
  state.yaw = sanitizeFinite(state.yaw, 0);
  state.steerAngle = sanitizeFinite(state.steerAngle, 0);
  state.leanAngle = sanitizeFinite(state.leanAngle, 0);
  state.pitchAngle = sanitizeFinite(state.pitchAngle, 0);
  state.bodyRollAngle = sanitizeFinite(state.bodyRollAngle, 0);
  state.wheelSpin = sanitizeFinite(state.wheelSpin, 0);
  state.pedalAngle = sanitizeFinite(state.pedalAngle, 0);

  const dt = clamp(sanitizeFinite(input.dt, 0.016), 0, 0.05);
  const steerInput = clamp(sanitizeFinite(input.steerInput, 0), -1, 1);
  const surf = input.surface;
  const slipstream = clamp(sanitizeFinite(input.slipstream ?? 0, 0), 0, 1);

  state.instabilityTimer = Math.max(0, state.instabilityTimer - dt);
  state.disabledTimer = Math.max(0, state.disabledTimer - dt);

  // Condition gently affects peak speed slightly below 60% health
  const damageFactor = state.condition < 60 ? 0.84 + 0.16 * clamp(state.condition / 60, 0, 1) : 1.0;
  const effectiveMaxSpeed = config.maxSpeedMs * damageFactor * (1 + slipstream * 0.085);

  const prevSpeed = state.speed;
  let nextSpeed = state.speed;
  const absSpeed = Math.abs(nextSpeed);
  const speedRatio = clamp(absSpeed / Math.max(1, config.maxSpeedMs), 0, 1);

  // Rolling resistance & aerodynamic v² drag
  const rollingDecel = config.rollingResistance * surf.rollingResistanceMul;
  const aeroDecel = config.aeroDrag * nextSpeed * absSpeed;

  let isBraking = false;
  let throttleLoad = 0;
  let isPedaling = false;

  const isDisabled = state.disabledTimer > 0;

  if (isDisabled) {
    isBraking = absSpeed > 0.3;
    const decel = (config.brakeForce * 0.8 + rollingDecel) * dt;
    nextSpeed = absSpeed <= decel ? 0 : nextSpeed - Math.sign(nextSpeed) * decel;
  } else if (input.handbrake) {
    isBraking = absSpeed > 0.25;
    const decel = (config.strongBrakeForce * surf.brakingMul + rollingDecel) * dt;
    nextSpeed = absSpeed <= decel ? 0 : nextSpeed - Math.sign(nextSpeed) * decel;
  } else if (input.forward && nextSpeed >= -0.25) {
    const torqueTaper = Math.max(0.24, 1 - Math.pow(speedRatio, config.torqueCurveExp));
    const lowEndBoost = lerp(config.lowEndTorqueMul, 1.0, Math.min(1, speedRatio * 2.2));
    const accel =
      config.acceleration *
      lowEndBoost *
      torqueTaper *
      surf.accelerationMul *
      damageFactor *
      (1 + slipstream * 0.14);
    const resistance = rollingDecel + Math.max(0, aeroDecel);
    nextSpeed = Math.min(effectiveMaxSpeed, nextSpeed + (accel - resistance * 0.18) * dt);
    throttleLoad = 1.0;
    isPedaling = config.kind === 'bicycle';
  } else if (input.forward && nextSpeed < -0.25) {
    isBraking = true;
    const decel = (config.brakeForce * surf.brakingMul + rollingDecel) * dt;
    nextSpeed = Math.min(0, nextSpeed + decel);
  } else if (input.backward) {
    if (nextSpeed > 0.35) {
      isBraking = true;
      const decel = (config.brakeForce * surf.brakingMul + rollingDecel) * dt;
      nextSpeed = Math.max(0, nextSpeed - decel);
    } else {
      const revRatio = clamp(Math.abs(nextSpeed) / Math.max(0.5, config.maxReverseMs), 0, 1);
      const revAccel =
        config.reverseAcceleration *
        Math.max(0.15, 1 - revRatio * 0.85) *
        surf.accelerationMul;
      nextSpeed = Math.max(-config.maxReverseMs, nextSpeed - revAccel * dt);
      throttleLoad = 0.65;
    }
  } else {
    const totalDrag = (config.coastDrag * surf.rollingResistanceMul + Math.abs(aeroDecel)) * dt;
    nextSpeed = absSpeed <= totalDrag ? 0 : nextSpeed - Math.sign(nextSpeed) * totalDrag;
  }

  nextSpeed = clamp(sanitizeFinite(nextSpeed, 0), -config.maxReverseMs, effectiveMaxSpeed);
  state.speed = nextSpeed;

  const newAbsSpeed = Math.abs(nextSpeed);
  const newSpeedRatio = clamp(newAbsSpeed / Math.max(1, config.maxSpeedMs), 0, 1);

  // Speed-dependent front steering angle + post-impact instability wobble
  const maxVisualSteer = lerp(config.maxSteerRad, config.maxSteerRad * config.highSpeedSteerMul, newSpeedRatio);
  const wobble =
    state.instabilityTimer > 0
      ? Math.sin(state.instabilityTimer * 26) * 0.16 * Math.min(1, state.instabilityTimer)
      : 0;
  const targetSteerAngle = clamp(steerInput * maxVisualSteer + wobble, -config.maxSteerRad, config.maxSteerRad);
  const steerLerpRate = Math.abs(steerInput) > 0.05 ? config.steerTurnInRate : config.steerReturnRate;
  state.steerAngle = lerp(state.steerAngle, targetSteerAngle, dampAlpha(steerLerpRate, dt));

  const lowSpeedTurnFactor = clamp(newAbsSpeed / Math.max(0.5, config.lowSpeedTurnRefMs), 0, 1);
  const highSpeedStability = lerp(1.0, config.highSpeedSteerMul, newSpeedRatio);
  const normalizedSteer = config.maxSteerRad > 0.001 ? state.steerAngle / config.maxSteerRad : 0;
  const dirSign = nextSpeed >= -0.15 ? 1 : -1;

  // Handbrake drift bonus yaw authority on cars
  const driftYawMul = input.handbrake && config.kind === 'car' && newAbsSpeed > 5.0 ? 1.32 : 1.0;
  const yawRate =
    normalizedSteer *
    config.steerRate *
    lowSpeedTurnFactor *
    highSpeedStability *
    surf.steeringMul *
    driftYawMul *
    dirSign;

  state.yaw += yawRate * dt;
  if (state.yaw > Math.PI * 2 || state.yaw < -Math.PI * 2) {
    state.yaw %= Math.PI * 2;
  }

  // Lateral slip & controlled drifting
  // Centrifugal force pushes lateralSpeed opposite to turn direction when cornering fast or handbraking
  const cornerLateralPush = -yawRate * nextSpeed * (input.handbrake ? 0.52 : 0.18);
  const gripDamping =
    (config.lateralGrip ?? 10.0) *
    surf.tractionMul *
    (input.handbrake ? 0.28 : 1.0) *
    (state.instabilityTimer > 0 ? 0.55 : 1.0);
  state.lateralSpeed = clamp(
    (state.lateralSpeed + cornerLateralPush * dt) * Math.exp(-gripDamping * dt),
    -14,
    14
  );
  if (Math.abs(state.lateralSpeed) < 0.02 && Math.abs(steerInput) < 0.05) {
    state.lateralSpeed = 0;
  }
  state.slipAngleRad =
    newAbsSpeed > 1.2 ? Math.atan2(state.lateralSpeed, Math.max(1.2, newAbsSpeed)) : 0;
  state.isDrifting =
    (Math.abs(state.slipAngleRad) > 0.14 || (input.handbrake && newAbsSpeed > 6.5)) &&
    newAbsSpeed > 5.0;

  // Wheel & pedal kinematics (proportional to actual wheel circumference)
  const wheelSpinMul = input.handbrake && newAbsSpeed > 2.0 ? 0.15 : 1.0;
  state.wheelSpin += (nextSpeed / Math.max(0.05, config.wheelRadius)) * wheelSpinMul * dt;
  state.isPedaling = isPedaling;
  if (isPedaling) {
    const cadenceRadPerSec = clamp((newAbsSpeed / Math.max(0.1, config.wheelRadius)) * 0.52, 3.6, 11.5);
    state.pedalAngle += cadenceRadPerSec * dt;
  }

  // Weight transfer, two-wheel lean, and car body roll/pitch
  const accelMs2 = dt > 0.0001 ? (nextSpeed - prevSpeed) / dt : 0;
  const pitchNormalized = clamp(accelMs2 / Math.max(1, config.acceleration), -1, 1);
  state.weightTransfer = lerp(state.weightTransfer, isBraking ? 0.85 : -pitchNormalized, dampAlpha(9.0, dt));

  if (config.kind === 'car') {
    state.leanAngle = 0;
    const targetRoll =
      normalizedSteer * config.maxBodyRollRad * lowSpeedTurnFactor * (0.45 + 0.55 * newSpeedRatio) +
      clamp(state.lateralSpeed * 0.012, -0.04, 0.04);
    state.bodyRollAngle = lerp(state.bodyRollAngle, targetRoll, dampAlpha(8.0, dt));
    const targetPitch = isBraking
      ? 0.052 * Math.min(1, newAbsSpeed / 5 + 0.25)
      : clamp(-pitchNormalized * 0.036, -0.036, 0.05);
    state.pitchAngle = lerp(state.pitchAngle, targetPitch, dampAlpha(9.0, dt));
  } else {
    state.bodyRollAngle = 0;
    const leanFactor = lowSpeedTurnFactor * (0.4 + 0.6 * newSpeedRatio);
    const instabRoll =
      state.instabilityTimer > 0
        ? Math.sin(state.instabilityTimer * 20) * 0.14 * Math.min(1, state.instabilityTimer)
        : 0;
    const targetLean = -normalizedSteer * config.maxLeanRad * leanFactor + instabRoll;
    state.leanAngle = lerp(state.leanAngle, targetLean, dampAlpha(9.5, dt));
    const targetPitch = isBraking
      ? 0.065 * Math.min(1, newAbsSpeed / 4 + 0.25)
      : clamp(-pitchNormalized * 0.048, -0.048, 0.065);
    state.pitchAngle = lerp(state.pitchAngle, targetPitch, dampAlpha(10.0, dt));
  }

  state.throttleLoad = throttleLoad;
  const drivetrain = computeGearAndRpm(config, nextSpeed, throttleLoad);
  state.currentGear = drivetrain.gear;
  state.engineRpmNorm = lerp(state.engineRpmNorm, drivetrain.rpmNorm, dampAlpha(10.0, dt));

  state.isBraking = isBraking;
  state.isReversing = nextSpeed < -0.2;
  state.driveState = isBraking
    ? 'BRAKE'
    : state.isReversing
      ? 'REVERSE'
      : input.forward && newAbsSpeed > 0.1 && !isDisabled
        ? 'ACCEL'
        : newAbsSpeed > 0.25
          ? 'COAST'
          : 'IDLE';

  state.surfaceId = surf.id;
  state.surfaceLabel = surf.label;
  state.isWet = surf.isWet;

  return state;
}

/**
 * Converts local longitudinal + lateral velocity into world XZ velocity.
 */
export function computeWorldVelocityXZ(
  yaw: number,
  forwardSpeed: number,
  lateralSpeed: number
): { vx: number; vz: number } {
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  return {
    vx: sinY * forwardSpeed + cosY * lateralSpeed,
    vz: cosY * forwardSpeed - sinY * lateralSpeed,
  };
}
