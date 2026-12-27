export const POND_CENTER_X = -14;
export const POND_CENTER_Z = -43;
export const POND_RADIUS = 16.5;
export const POND_RIM_OUTER_RADIUS = 17.9;
export const POND_CUTOUT_HALF = 17.0;
export const POND_WATER_Y = -0.18;

// Player wading / deep-water thresholds
export const POND_WADING_MIN_RADIUS = 13.0;
export const POND_DEEP_RECOVERY_RADIUS = 12.1;
export const PLAYER_CAPSULE_HALF_HEIGHT = 0.82;

// Vehicle exclusion thresholds around the concrete rim
export const POND_VEHICLE_STOP_RADIUS = 17.15;
export const POND_VEHICLE_RECOVERY_RADIUS = 15.8;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Radial depth profile for the recessed pond basin (relative to ground y = 0).
 * Water sits at y = -0.18, meeting the sloped bank around r = 15.55.
 */
export function getPondBedHeightAtRadius(r: number): number {
  if (!Number.isFinite(r) || r >= 16.45) return 0;
  if (r >= 14.6) {
    // Upper bank: y = 0 -> -0.34
    const t = 1 - smoothstep(14.6, 16.45, r);
    return -0.34 * t;
  }
  if (r >= 13.0) {
    // Shallow wading shelf: y = -0.34 -> -0.56 (16..38 cm below water surface)
    const t = 1 - smoothstep(13.0, 14.6, r);
    return -0.34 - 0.22 * t;
  }
  if (r >= 9.2) {
    // Drop-off into deep basin: y = -0.56 -> -1.48
    const t = 1 - smoothstep(9.2, 13.0, r);
    return -0.56 - 0.92 * t;
  }
  const innerRatio = r / 9.2;
  return -1.48 - 0.17 * (1 - innerRatio * innerRatio);
}

/**
 * Local-space pond bed elevation at (lx, lz) relative to pond center (-14, -43).
 */
export function getPondBedHeightLocal(lx: number, lz: number): number {
  const r = Math.hypot(lx, lz);
  const base = getPondBedHeightAtRadius(r);
  if (r >= 15.2) return base;
  const rippleScale = 1 - smoothstep(9.0, 15.2, r);
  const organicFloor = Math.sin(lx * 0.48) * Math.cos(lz * 0.44) * 0.065 * rippleScale;
  return base + organicFloor;
}

/**
 * Analytical water depth at world (x, z) based on the pond bed profile.
 */
export function getPondWaterDepthAt(x: number, z: number): number {
  const lx = x - POND_CENTER_X;
  const lz = z - POND_CENTER_Z;
  const r = Math.hypot(lx, lz);
  if (r >= POND_RADIUS) return 0;
  return Math.max(0, POND_WATER_Y - getPondBedHeightLocal(lx, lz));
}

export interface PondPlayerEvaluation {
  dist: number;
  feetY: number;
  waterDepth: number;
  inWater: boolean;
  isWading: boolean;
  isDeepBlocked: boolean;
  shouldRecover: boolean;
  outwardX: number;
  outwardZ: number;
  speedMultiplier: number;
  recoveryPos: [number, number, number];
}

export function evaluatePondPlayerState(x: number, y: number, z: number): PondPlayerEvaluation {
  const dx = x - POND_CENTER_X;
  const dz = z - POND_CENTER_Z;
  const dist = Math.hypot(dx, dz);
  const feetY = y - PLAYER_CAPSULE_HALF_HEIGHT;

  const outwardX = dist > 0.001 ? dx / dist : 0;
  const outwardZ = dist > 0.001 ? dz / dist : 1;

  const inPond = dist < POND_RADIUS;
  const waterDepth = inPond ? Math.max(0, POND_WATER_Y - feetY) : 0;
  const inWater = inPond && waterDepth > 0.02;
  const shouldRecover = inPond && (dist < POND_DEEP_RECOVERY_RADIUS || feetY < -0.78);
  const isDeepBlocked = inPond && !shouldRecover && (dist < POND_WADING_MIN_RADIUS + 0.25 || waterDepth > 0.56);
  const isWading = inWater && !isDeepBlocked && !shouldRecover;

  // Shallow water slows walking smoothly (0.88 down to 0.58 depending on depth)
  const depthNorm = Math.max(0, Math.min(1, waterDepth / 0.45));
  const speedMultiplier = inWater ? 0.88 - 0.3 * depthNorm : 1.0;

  const recoverR = 17.6;
  const recoveryPos: [number, number, number] = [
    POND_CENTER_X + outwardX * recoverR,
    1.15,
    POND_CENTER_Z + outwardZ * recoverR,
  ];

  return {
    dist,
    feetY,
    waterDepth,
    inWater,
    isWading,
    isDeepBlocked,
    shouldRecover,
    outwardX,
    outwardZ,
    speedMultiplier,
    recoveryPos,
  };
}

export interface PondVehicleEvaluation {
  dist: number;
  outwardX: number;
  outwardZ: number;
  blocked: boolean;
  shouldRecover: boolean;
  clampedVx: number;
  clampedVz: number;
  pushPos: [number, number, number] | null;
  recoveryPos: [number, number, number];
  recoveryYaw: number;
}

export function evaluatePondVehicleState(
  x: number,
  y: number,
  z: number,
  vx: number,
  vz: number,
  vehicleRadiusMargin = 0.85
): PondVehicleEvaluation {
  const dx = x - POND_CENTER_X;
  const dz = z - POND_CENTER_Z;
  const dist = Math.hypot(dx, dz);
  const outwardX = dist > 0.001 ? dx / dist : 0;
  const outwardZ = dist > 0.001 ? dz / dist : 1;

  const recoverR = 18.8;
  const recoveryPos: [number, number, number] = [
    POND_CENTER_X + outwardX * recoverR,
    0.85,
    POND_CENTER_Z + outwardZ * recoverR,
  ];
  const recoveryYaw = Math.atan2(outwardX, outwardZ);

  const shouldRecover =
    dist < POND_VEHICLE_RECOVERY_RADIUS || (dist < POND_RADIUS && y < 0.05);

  const stopRadius = POND_VEHICLE_STOP_RADIUS + vehicleRadiusMargin;
  const radialVel = vx * outwardX + vz * outwardZ;
  const blocked = !shouldRecover && dist < stopRadius && (radialVel < 0 || dist < stopRadius - 0.15);

  let clampedVx = vx;
  let clampedVz = vz;
  let pushPos: [number, number, number] | null = null;

  if (blocked) {
    if (radialVel < 0) {
      // Remove inward radial velocity so vehicle slides along rim instead of entering pond
      clampedVx = vx - radialVel * outwardX;
      clampedVz = vz - radialVel * outwardZ;
    }
    if (dist < stopRadius - 0.05) {
      pushPos = [
        POND_CENTER_X + outwardX * stopRadius,
        y,
        POND_CENTER_Z + outwardZ * stopRadius,
      ];
    }
  }

  return {
    dist,
    outwardX,
    outwardZ,
    blocked,
    shouldRecover,
    clampedVx,
    clampedVz,
    pushPos,
    recoveryPos,
    recoveryYaw,
  };
}
