import { EffectiveSurface } from './surfacePhysics';
import { VehicleConfig } from './vehicleTypes';

/**
 * Bump when vehicle physics feel/limits materially change so time-trial
 * personal bests remain transparently comparable.
 */
export const RACE_PHYSICS_VERSION = 2;

export type VehicleDriveState = 'IDLE' | 'ACCEL' | 'COAST' | 'BRAKE' | 'REVERSE';

export interface VehicleDynamicState {
  speed: number;
  yaw: number;
  steerAngle: number;
  leanAngle: number;
  pitchAngle: number;
  bodyRollAngle: number;
  wheelSpin: number;
  pedalAngle: number;
  engineRpmNorm: number; // 0..1 approximate RPM
  throttleLoad: number; // 0..1
  currentGear: number; // -1 = R, 0 = N, 1..5 = forward gears
  driveState: VehicleDriveState;
  isBraking: boolean;
  isReversing: boolean;
  isPedaling: boolean;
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
}

export function sanitizeFinite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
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
    yaw: sanitizeFinite(initialYaw, 0),
    steerAngle: 0,
    leanAngle: 0,
    pitchAngle: 0,
    bodyRollAngle: 0,
    wheelSpin: 0,
    pedalAngle: 0,
    engineRpmNorm: 0,
    throttleLoad: 0,
    currentGear: 0,
    driveState: 'IDLE',
    isBraking: false,
    isReversing: false,
    isPedaling: false,
    surfaceId: 'asphalt',
    surfaceLabel: 'Asphalt',
    isWet: false,
  };
}

/**
 * Computes approximate gear and normalized RPM from simulated vehicle speed.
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
  // 5 progressive virtual gear bands
  const bands = [0.18, 0.36, 0.56, 0.78, 1.0];
  let gear = 5;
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
 * Pure, deterministic semi-realistic arcade vehicle dynamics step.
 * Mutates `state` in place to guarantee zero per-frame allocations.
 */
export function stepVehicleDynamics(
  config: VehicleConfig,
  state: VehicleDynamicState,
  input: VehicleStepInput
): VehicleDynamicState {
  // Recover safely from any corrupted numerical state
  state.speed = sanitizeFinite(state.speed, 0);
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

  const prevSpeed = state.speed;
  let nextSpeed = state.speed;
  const absSpeed = Math.abs(nextSpeed);
  const speedRatio = clamp(absSpeed / Math.max(1, config.maxSpeedMs), 0, 1);

  // Rolling resistance & aerodynamic drag always act lightly when moving
  const rollingDecel = config.rollingResistance * surf.rollingResistanceMul;
  const aeroDecel = config.aeroDrag * nextSpeed * absSpeed;

  let isBraking = false;
  let throttleLoad = 0;
  let isPedaling = false;

  if (input.handbrake) {
    isBraking = absSpeed > 0.25;
    const decel = (config.strongBrakeForce * surf.brakingMul + rollingDecel) * dt;
    if (absSpeed <= decel) {
      nextSpeed = 0;
    } else {
      nextSpeed -= Math.sign(nextSpeed) * decel;
    }
  } else if (input.forward && nextSpeed >= -0.25) {
    // Progressive torque curve: strong low-end response, tapering smoothly near max speed
    const torqueTaper = Math.max(0.14, 1 - Math.pow(speedRatio, config.torqueCurveExp));
    const lowEndBoost = lerp(config.lowEndTorqueMul, 1.0, Math.min(1, speedRatio * 2.2));
    const accel = config.acceleration * lowEndBoost * torqueTaper * surf.accelerationMul;
    const resistance = rollingDecel + Math.max(0, aeroDecel);
    nextSpeed = Math.min(config.maxSpeedMs, nextSpeed + (accel - resistance * 0.18) * dt);
    throttleLoad = 1.0;
    isPedaling = config.kind === 'bicycle';
  } else if (input.forward && nextSpeed < -0.25) {
    // Pressing forward while reversing applies service brake first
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
    // Natural coasting: rolling resistance + aerodynamic drag + engine/chain coast drag
    const totalDrag = (config.coastDrag * surf.rollingResistanceMul + Math.abs(aeroDecel)) * dt;
    if (absSpeed <= totalDrag) {
      nextSpeed = 0;
    } else {
      nextSpeed -= Math.sign(nextSpeed) * totalDrag;
    }
  }

  // Clamp strictly inside safe bounds
  nextSpeed = clamp(sanitizeFinite(nextSpeed, 0), -config.maxReverseMs, config.maxSpeedMs);
  state.speed = nextSpeed;

  const newAbsSpeed = Math.abs(nextSpeed);
  const newSpeedRatio = clamp(newAbsSpeed / Math.max(1, config.maxSpeedMs), 0, 1);

  // Speed-dependent steering: agile at low speed, smoothly damped at high speed
  const maxVisualSteer = lerp(config.maxSteerRad, config.maxSteerRad * config.highSpeedSteerMul, newSpeedRatio);
  const targetSteerAngle = steerInput * maxVisualSteer;
  const steerLerpRate = Math.abs(steerInput) > 0.05 ? config.steerTurnInRate : config.steerReturnRate;
  state.steerAngle = lerp(state.steerAngle, targetSteerAngle, dampAlpha(steerLerpRate, dt));

  const lowSpeedTurnFactor = clamp(newAbsSpeed / Math.max(0.5, config.lowSpeedTurnRefMs), 0, 1);
  const highSpeedStability = lerp(1.0, config.highSpeedSteerMul, newSpeedRatio);
  const normalizedSteer = config.maxSteerRad > 0.001 ? state.steerAngle / config.maxSteerRad : 0;
  const dirSign = nextSpeed >= -0.15 ? 1 : -1;

  state.yaw +=
    normalizedSteer *
    config.steerRate *
    lowSpeedTurnFactor *
    highSpeedStability *
    surf.steeringMul *
    dirSign *
    dt;

  // Keep yaw bounded for numerical precision
  if (state.yaw > Math.PI * 2 || state.yaw < -Math.PI * 2) {
    state.yaw %= Math.PI * 2;
  }

  // Wheel & pedal kinematics
  state.wheelSpin += (nextSpeed / Math.max(0.05, config.wheelRadius)) * dt;
  state.isPedaling = isPedaling;
  if (isPedaling) {
    const cadenceRadPerSec = Math.max(2.8, (newAbsSpeed / Math.max(0.1, config.wheelRadius)) * 0.58);
    state.pedalAngle += cadenceRadPerSec * dt;
  }

  // Lean (two-wheel), body roll (car), and longitudinal accel/brake pitch
  const accelMs2 = dt > 0.0001 ? (nextSpeed - prevSpeed) / dt : 0;
  const pitchNormalized = clamp(accelMs2 / Math.max(1, config.acceleration), -1, 1);

  if (config.kind === 'car') {
    state.leanAngle = 0;
    const targetRoll = normalizedSteer * config.maxBodyRollRad * lowSpeedTurnFactor * (0.45 + 0.55 * newSpeedRatio);
    state.bodyRollAngle = lerp(state.bodyRollAngle, targetRoll, dampAlpha(8.0, dt));
    const targetPitch = isBraking
      ? 0.048 * Math.min(1, newAbsSpeed / 5 + 0.25)
      : clamp(-pitchNormalized * 0.032, -0.032, 0.045);
    state.pitchAngle = lerp(state.pitchAngle, targetPitch, dampAlpha(9.0, dt));
  } else {
    state.bodyRollAngle = 0;
    const leanFactor = lowSpeedTurnFactor * (0.4 + 0.6 * newSpeedRatio);
    const targetLean = -normalizedSteer * config.maxLeanRad * leanFactor;
    state.leanAngle = lerp(state.leanAngle, targetLean, dampAlpha(9.5, dt));
    const targetPitch = isBraking
      ? 0.06 * Math.min(1, newAbsSpeed / 4 + 0.25)
      : clamp(-pitchNormalized * 0.045, -0.045, 0.06);
    state.pitchAngle = lerp(state.pitchAngle, targetPitch, dampAlpha(10.0, dt));
  }

  // Virtual gear & approximate RPM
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
      : input.forward && newAbsSpeed > 0.1
        ? 'ACCEL'
        : newAbsSpeed > 0.25
          ? 'COAST'
          : 'IDLE';

  state.surfaceId = surf.id;
  state.surfaceLabel = surf.label;
  state.isWet = surf.isWet;

  return state;
}
