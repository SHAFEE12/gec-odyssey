import { VehicleKind } from './vehicleTypes';

export interface TrafficPoint {
  x: number;
  z: number;
  speedLimitMs: number;
  isJunction?: boolean;
}

export interface TrafficObstacle {
  id: string;
  x: number;
  z: number;
  speedMs: number;
  vx: number;
  vz: number;
  kind?: VehicleKind | 'pedestrian';
}

export interface TrafficAgentState {
  id: string;
  kind: VehicleKind;
  assetId: string;
  routeId: string;
  waypointIdx: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedMs: number;
  maxCruiseSpeedMs: number;
  laneOffset: number;
  overtakeTimer: number;
  waitTimer: number;
  stuckCheckTimer: number;
  stuckRefX: number;
  stuckRefZ: number;
  wheelSpin: number;
  steerAngle: number;
  isBraking: boolean;
  isStoppedForTraffic: boolean;
  accentColor: string;
}

/** Shared zero-allocation map of live moving traffic positions for player/AI/pedestrians/minimap. */
export const liveTrafficPositions: Record<
  string,
  { x: number; y: number; z: number; yaw: number; speedMs: number; kind: VehicleKind }
> = {};

function offsetClosedLoopLeft(
  pts: readonly { x: number; z: number; speedLimitMs: number; isJunction?: boolean }[],
  leftOffsetMeters: number
): TrafficPoint[] {
  const n = pts.length;
  return pts.map((p, i) => {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dx / len;
    const nz = dz / len;
    // Left vector relative to travel direction (nx, nz) in Three.js XZ (+X east, +Z south)
    const lx = nz;
    const lz = -nx;
    return {
      x: Number((p.x + lx * leftOffsetMeters).toFixed(2)),
      z: Number((p.z + lz * leftOffsetMeters).toFixed(2)),
      speedLimitMs: p.speedLimitMs,
      isJunction: p.isJunction,
    };
  });
}

// Campus Ring Road (~26–32 km/h = 7.2–8.9 m/s)
const RAW_CAMPUS_LOOP: readonly TrafficPoint[] = [
  { x: 16, z: 68, speedLimitMs: 8.2, isJunction: true },
  { x: 37, z: 67, speedLimitMs: 6.4 },
  { x: 42, z: 60, speedLimitMs: 6.4 },
  { x: 42, z: 18, speedLimitMs: 8.6 },
  { x: 42, z: -38, speedLimitMs: 8.6 },
  { x: 42, z: -57, speedLimitMs: 6.4 },
  { x: 36, z: -64, speedLimitMs: 6.4 },
  { x: 0, z: -64, speedLimitMs: 8.6 },
  { x: -36, z: -64, speedLimitMs: 6.4 },
  { x: -42, z: -57, speedLimitMs: 6.4 },
  { x: -42, z: -12, speedLimitMs: 8.6 },
  { x: -42, z: 42, speedLimitMs: 8.6 },
  { x: -42, z: 61, speedLimitMs: 6.4 },
  { x: -35, z: 68, speedLimitMs: 6.4 },
  { x: -6, z: 68, speedLimitMs: 7.2, isJunction: true },
];

// External Countryside Outer Loop (45–64 km/h = 12.5–17.8 m/s)
const RAW_EXT_OUTER_LOOP: readonly TrafficPoint[] = [
  { x: -290, z: 144, speedLimitMs: 16.5 },
  { x: -120, z: 144, speedLimitMs: 17.5 },
  { x: 0, z: 144, speedLimitMs: 12.5, isJunction: true },
  { x: 180, z: 144, speedLimitMs: 13.5, isJunction: true },
  { x: 305, z: 144, speedLimitMs: 12.0 },
  { x: 345, z: 115, speedLimitMs: 12.5 },
  { x: 350, z: 45, speedLimitMs: 16.0 },
  { x: 345, z: -65, speedLimitMs: 15.5 },
  { x: 305, z: -140, speedLimitMs: 13.0 },
  { x: 225, z: -175, speedLimitMs: 13.5, isJunction: true },
  { x: 120, z: -190, speedLimitMs: 16.5 },
  { x: 0, z: -195, speedLimitMs: 17.2 },
  { x: -80, z: -195, speedLimitMs: 16.8 },
  { x: -210, z: -185, speedLimitMs: 14.5 },
  { x: -290, z: -165, speedLimitMs: 12.8 },
  { x: -340, z: -110, speedLimitMs: 14.0 },
  { x: -360, z: -10, speedLimitMs: 16.0 },
  { x: -360, z: 95, speedLimitMs: 15.0 },
  { x: -345, z: 130, speedLimitMs: 12.2 },
];

// External East Village & Highway Return Loop (reversed west->east->village->north->west)
const RAW_EXT_VILLAGE_LOOP: readonly TrafficPoint[] = [
  { x: 0, z: 144, speedLimitMs: 12.5, isJunction: true },
  { x: -180, z: 144, speedLimitMs: 17.2 },
  { x: -310, z: 144, speedLimitMs: 12.0 },
  { x: -345, z: 130, speedLimitMs: 12.0 },
  { x: -360, z: 95, speedLimitMs: 14.5 },
  { x: -360, z: -10, speedLimitMs: 15.5 },
  { x: -340, z: -110, speedLimitMs: 13.8 },
  { x: -290, z: -165, speedLimitMs: 12.5 },
  { x: -210, z: -185, speedLimitMs: 14.2 },
  { x: -80, z: -195, speedLimitMs: 16.5 },
  { x: 0, z: -195, speedLimitMs: 16.8 },
  { x: 120, z: -190, speedLimitMs: 15.8 },
  { x: 225, z: -175, speedLimitMs: 13.0, isJunction: true },
  { x: 185, z: -45, speedLimitMs: 14.0 },
  { x: 185, z: 60, speedLimitMs: 14.0 },
  { x: 180, z: 144, speedLimitMs: 12.5, isJunction: true },
];

export const TRAFFIC_ROUTES: Record<string, readonly TrafficPoint[]> = {
  campus_cw: offsetClosedLoopLeft(RAW_CAMPUS_LOOP, 2.0),
  campus_ccw: offsetClosedLoopLeft([...RAW_CAMPUS_LOOP].reverse(), 2.0),
  ext_outer_cw: offsetClosedLoopLeft(RAW_EXT_OUTER_LOOP, 2.4),
  ext_village_loop: offsetClosedLoopLeft(RAW_EXT_VILLAGE_LOOP, 2.4),
};

export interface TrafficSpawnSeed {
  id: string;
  kind: VehicleKind;
  assetId: string;
  routeId: keyof typeof TRAFFIC_ROUTES;
  waypointIdx: number;
  maxCruiseSpeedMs: number;
  accentColor: string;
}

export const INITIAL_TRAFFIC_SEEDS: readonly TrafficSpawnSeed[] = [
  // Campus ambient traffic (real bicycle, motorcycle, and car GLB models)
  { id: 'trf_camp_cycle_1', kind: 'bicycle', assetId: 'vehicle.bicycle.gec_cycle', routeId: 'campus_cw', waypointIdx: 1, maxCruiseSpeedMs: 5.2, accentColor: '#2d6a8e' },
  { id: 'trf_camp_cycle_2', kind: 'bicycle', assetId: 'vehicle.bicycle.gec_cycle', routeId: 'campus_ccw', waypointIdx: 7, maxCruiseSpeedMs: 4.9, accentColor: '#3f7d4d' },
  { id: 'trf_camp_moto_1', kind: 'motorcycle', assetId: 'vehicle.motorcycle.gec_rider', routeId: 'campus_cw', waypointIdx: 8, maxCruiseSpeedMs: 8.8, accentColor: '#8d2f2b' },
  { id: 'trf_camp_car_1', kind: 'car', assetId: 'vehicle.car.gec_hatch', routeId: 'campus_ccw', waypointIdx: 2, maxCruiseSpeedMs: 8.4, accentColor: '#d9d5cb' },

  // External highway & countryside traffic (real cars, motorcycles, and bicycles)
  { id: 'trf_ext_car_1', kind: 'car', assetId: 'vehicle.car.camaro_z28', routeId: 'ext_outer_cw', waypointIdx: 1, maxCruiseSpeedMs: 17.5, accentColor: '#385778' },
  { id: 'trf_ext_car_2', kind: 'car', assetId: 'vehicle.car.jeep_wrangler', routeId: 'ext_outer_cw', waypointIdx: 7, maxCruiseSpeedMs: 16.5, accentColor: '#b34237' },
  { id: 'trf_ext_car_3', kind: 'car', assetId: 'vehicle.car.gec_hatch', routeId: 'ext_village_loop', waypointIdx: 3, maxCruiseSpeedMs: 16.0, accentColor: '#6d757d' },
  { id: 'trf_ext_moto_1', kind: 'motorcycle', assetId: 'vehicle.motorcycle.sports_bike', routeId: 'ext_outer_cw', waypointIdx: 4, maxCruiseSpeedMs: 16.8, accentColor: '#2b2d30' },
  { id: 'trf_ext_moto_2', kind: 'motorcycle', assetId: 'vehicle.motorcycle.gec_rider', routeId: 'ext_village_loop', waypointIdx: 11, maxCruiseSpeedMs: 15.8, accentColor: '#2e6f57' },
  { id: 'trf_ext_moto_3', kind: 'motorcycle', assetId: 'vehicle.motorcycle.sports_bike', routeId: 'ext_outer_cw', waypointIdx: 13, maxCruiseSpeedMs: 16.2, accentColor: '#c96f2d' },
  { id: 'trf_ext_cycle_1', kind: 'bicycle', assetId: 'vehicle.bicycle.gec_cycle', routeId: 'ext_village_loop', waypointIdx: 14, maxCruiseSpeedMs: 5.8, accentColor: '#b07b2e' },
  { id: 'trf_ext_car_4', kind: 'car', assetId: 'vehicle.car.camaro_z28', routeId: 'ext_village_loop', waypointIdx: 8, maxCruiseSpeedMs: 17.0, accentColor: '#cbd1d6' },
];

export function createTrafficAgent(seed: TrafficSpawnSeed): TrafficAgentState {
  const route = TRAFFIC_ROUTES[seed.routeId];
  const wp = route[seed.waypointIdx % route.length];
  const next = route[(seed.waypointIdx + 1) % route.length];
  const yaw = Math.atan2(next.x - wp.x, next.z - wp.z);
  return {
    id: seed.id,
    kind: seed.kind,
    assetId: seed.assetId,
    routeId: seed.routeId,
    waypointIdx: (seed.waypointIdx + 1) % route.length,
    x: wp.x,
    y: seed.kind === 'car' ? 0.65 : 0.45,
    z: wp.z,
    yaw,
    speedMs: seed.maxCruiseSpeedMs * 0.55,
    maxCruiseSpeedMs: seed.maxCruiseSpeedMs,
    laneOffset: 0,
    overtakeTimer: 0,
    waitTimer: 0,
    stuckCheckTimer: 0,
    stuckRefX: wp.x,
    stuckRefZ: wp.z,
    wheelSpin: 0,
    steerAngle: 0,
    isBraking: false,
    isStoppedForTraffic: false,
    accentColor: seed.accentColor,
  };
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Pure per-agent autonomous traffic solver:
 * - Follows left-hand lane waypoints with corner braking & junction slowing
 * - Maintains dynamic safe following distance & slows/stops cleanly behind obstacles
 * - Executes safe right-side overtaking when trailing slow bicycles/vehicles with clear room
 * - Includes automatic stuck recovery so traffic never permanently deadlocks
 */
export function stepTrafficAgent(
  agent: TrafficAgentState,
  obstacles: readonly TrafficObstacle[],
  dt: number
): void {
  const route = TRAFFIC_ROUTES[agent.routeId];
  if (!route || route.length === 0) return;

  const targetWp = route[agent.waypointIdx % route.length];
  const nextWp = route[(agent.waypointIdx + 1) % route.length];

  // Segment tangent for applying lateral overtake offset cleanly
  const segDx = targetWp.x - agent.x;
  const segDz = targetWp.z - agent.z;
  const segLen = Math.hypot(segDx, segDz) || 1;
  const segFwdX = segDx / segLen;
  const segFwdZ = segDz / segLen;
  // Right vector relative to forward (nx, nz): (-nz, nx) in XZ?
  // Wait: right vector of (sin y, cos y) with Three.js +X right, +Z south: right = (-nz, nx)
  const rightX = -segFwdZ;
  const rightZ = segFwdX;

  if (agent.overtakeTimer > 0) {
    agent.overtakeTimer = Math.max(0, agent.overtakeTimer - dt);
    if (agent.overtakeTimer === 0) {
      agent.laneOffset = 0;
    }
  }

  const aimX = targetWp.x + rightX * agent.laneOffset;
  const aimZ = targetWp.z + rightZ * agent.laneOffset;
  const dx = aimX - agent.x;
  const dz = aimZ - agent.z;
  const distToWp = Math.hypot(dx, dz);

  if (distToWp < 4.2) {
    agent.waypointIdx = (agent.waypointIdx + 1) % route.length;
  }

  const desiredYaw = Math.atan2(dx, dz);
  const yawDiff = normalizeAngle(desiredYaw - agent.yaw);
  const maxYawRate = agent.kind === 'bicycle' ? 2.4 : agent.kind === 'motorcycle' ? 2.2 : 1.75;
  const yawStep = Math.max(-maxYawRate * dt, Math.min(maxYawRate * dt, yawDiff * 2.6 * dt));
  agent.yaw = normalizeAngle(agent.yaw + yawStep);
  agent.steerAngle = Math.max(-0.48, Math.min(0.48, yawDiff * 0.72));

  // Upcoming corner speed moderation
  const wpToNextYaw = Math.atan2(nextWp.x - targetWp.x, nextWp.z - targetWp.z);
  const cornerSharpness = Math.abs(normalizeAngle(wpToNextYaw - desiredYaw));
  const cornerFactor = distToWp < 22 ? Math.max(0.48, 1 - cornerSharpness * 0.42) : 1.0;
  const junctionFactor = targetWp.isJunction && distToWp < 20 ? 0.76 : 1.0;

  let desiredSpeed = Math.min(
    agent.maxCruiseSpeedMs,
    targetWp.speedLimitMs * cornerFactor * junctionFactor
  );

  // Forward obstacle detection (following distance, stopping, and safe overtaking)
  const fwdX = Math.sin(agent.yaw);
  const fwdZ = Math.cos(agent.yaw);
  const rX = -fwdZ;
  const rZ = fwdX;

  let closestFwd = Infinity;
  let closestBlockerSpeed = desiredSpeed;
  let closestBlockerIsSlowTwoWheel = false;
  let overtakeSideClear = true;

  for (let i = 0; i < obstacles.length; i++) {
    const ob = obstacles[i];
    if (ob.id === agent.id) continue;
    const ox = ob.x - agent.x;
    const oz = ob.z - agent.z;
    const fwdDist = ox * fwdX + oz * fwdZ;
    if (fwdDist < -1.0 || fwdDist > 26.0) continue;

    const sideDist = ox * rX + oz * rZ; // + is right side (overtaking lane in LHT)
    if (fwdDist > 0 && Math.abs(sideDist) < 2.15) {
      if (fwdDist < closestFwd) {
        closestFwd = fwdDist;
        closestBlockerSpeed = Math.max(0, ob.speedMs);
        closestBlockerIsSlowTwoWheel =
          (ob.kind === 'bicycle' || closestBlockerSpeed < desiredSpeed * 0.55) &&
          ob.kind !== 'pedestrian';
      }
    }
    // Check if the overtaking lane (+2.2m right) is occupied
    if (fwdDist > -3.0 && fwdDist < 22.0 && sideDist >= 1.2 && sideDist <= 4.0) {
      overtakeSideClear = false;
    }
  }

  const safeFollowGap = 4.6 + agent.speedMs * 0.65;
  const hardStopGap = agent.kind === 'car' ? 4.3 : 3.4;
  agent.isStoppedForTraffic = false;

  if (closestFwd < safeFollowGap) {
    // Initiate clean right-side pass around slow bicycles/vehicles on wider straight stretches
    if (
      agent.kind !== 'bicycle' &&
      agent.overtakeTimer <= 0 &&
      closestBlockerIsSlowTwoWheel &&
      overtakeSideClear &&
      cornerSharpness < 0.35 &&
      closestFwd > 5.0
    ) {
      agent.laneOffset = 2.1;
      agent.overtakeTimer = 3.2;
    } else if (closestFwd <= hardStopGap) {
      desiredSpeed = 0;
      agent.isStoppedForTraffic = true;
    } else {
      const gapRatio = (closestFwd - hardStopGap) / Math.max(0.5, safeFollowGap - hardStopGap);
      desiredSpeed = Math.min(desiredSpeed, closestBlockerSpeed * 0.92 + gapRatio * 4.5);
    }
  }

  // Smooth acceleration / braking envelope
  const accelRate = agent.kind === 'motorcycle' ? 7.5 : agent.kind === 'car' ? 6.2 : 3.4;
  const brakeRate = agent.kind === 'bicycle' ? 8.5 : 13.5;

  if (agent.speedMs < desiredSpeed) {
    agent.speedMs = Math.min(desiredSpeed, agent.speedMs + accelRate * dt);
    agent.isBraking = false;
  } else if (agent.speedMs > desiredSpeed) {
    agent.speedMs = Math.max(desiredSpeed, agent.speedMs - brakeRate * dt);
    agent.isBraking = agent.speedMs - desiredSpeed > 1.2 || desiredSpeed === 0;
  } else {
    agent.isBraking = false;
  }

  // Advance position & wheel spin
  agent.x += fwdX * agent.speedMs * dt;
  agent.z += fwdZ * agent.speedMs * dt;
  const wheelRadius = agent.kind === 'car' ? 0.34 : 0.33;
  agent.wheelSpin += (agent.speedMs / wheelRadius) * dt;

  // Stuck detection & automatic recovery (never deadlocks permanently)
  if (agent.isStoppedForTraffic) {
    agent.waitTimer += dt;
    if (agent.waitTimer > 8.5) {
      // Gently clear bottleneck by advancing waypoint or shifting aside
      agent.waitTimer = 0;
      agent.laneOffset = agent.laneOffset === 0 ? 1.8 : 0;
      agent.overtakeTimer = 2.5;
    }
  } else {
    agent.waitTimer = 0;
    agent.stuckCheckTimer += dt;
    if (agent.stuckCheckTimer >= 4.5) {
      const moved = Math.hypot(agent.x - agent.stuckRefX, agent.z - agent.stuckRefZ);
      agent.stuckRefX = agent.x;
      agent.stuckRefZ = agent.z;
      agent.stuckCheckTimer = 0;
      if (moved < 1.2) {
        const nextIdx = (agent.waypointIdx + 1) % route.length;
        const nwp = route[nextIdx];
        agent.x = nwp.x;
        agent.z = nwp.z;
        agent.waypointIdx = (nextIdx + 1) % route.length;
      }
    }
  }
}
