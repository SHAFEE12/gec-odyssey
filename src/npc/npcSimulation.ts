import { POND_CENTER_X, POND_CENTER_Z, POND_RIM_OUTER_RADIUS } from '../world/pondPhysics';
import { CAMPUS_WAYPOINTS, findPathAStar } from './campusWaypoints';
import {
  computeNpcSteering,
  NpcObstacle,
  NpcSteeringOutput,
  resolveStuckRecoveryStage,
  shouldNpcGreetPlayer,
} from './npcSteering';
import { NpcBehaviorState, NpcConfig, NpcScheduleEntry } from './npcTypes';

export interface NpcSimState {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  curWpId: string;
  targetWpId: string;
  path: string[];
  state: NpcBehaviorState;
  activity: string;
  isMoving: boolean;
  stuckTimer: number;
  lastDist: number;
  interactingPlayerId: string | null;
  interactingUntilMs: number;
  speedVariation: number;
  steerScratch: NpcSteeringOutput;
}

export interface NpcPlayerRef {
  playerId?: string;
  x: number;
  y: number;
  z: number;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function selectNpcScheduleEntry(
  config: NpcConfig,
  hour: number
): NpcScheduleEntry | undefined {
  return (
    config.schedule.find((s) => hour >= s.startHour && hour < s.endHour) ??
    config.schedule[0]
  );
}

export function createNpcSimState(config: NpcConfig): NpcSimState {
  const spawnWp = CAMPUS_WAYPOINTS[config.spawnWaypoint] ?? CAMPUS_WAYPOINTS.plaza_center;
  const firstEntry = config.schedule[0];
  return {
    id: config.id,
    x: spawnWp.x,
    y: spawnWp.y,
    z: spawnWp.z,
    yaw: 0,
    speed: 0,
    curWpId: spawnWp.id,
    targetWpId: firstEntry?.waypointId ?? spawnWp.id,
    path: [],
    state: firstEntry?.state ?? 'IDLE',
    activity: firstEntry?.activity ?? 'On campus',
    isMoving: false,
    stuckTimer: 0,
    lastDist: Infinity,
    interactingPlayerId: null,
    interactingUntilMs: 0,
    speedVariation: 0.92 + ((config.id.length * 17) % 16) / 100,
    steerScratch: {
      dirX: 0,
      dirZ: 0,
      targetSpeed: 0,
      shouldWait: false,
      avoiding: false,
      avoidBias: 0,
    },
  };
}

/**
 * Pure deterministic NPC schedule, pathfinding, steering, multi-player yielding & recovery step.
 * Shared identically by both single-player client simulation and multiplayer server simulation.
 */
export function stepNpcSimState(params: {
  sim: NpcSimState;
  config: NpcConfig;
  hour: number;
  dtSec: number;
  nowMs: number;
  obstacles: ReadonlyArray<NpcObstacle>;
  players: ReadonlyArray<NpcPlayerRef>;
  yieldForRace?: boolean;
  localTalkingPlayer?: boolean;
}): { isGreeting: boolean; isTalking: boolean } {
  const { sim, config, hour, dtSec, nowMs, obstacles, players } = params;
  const dt = Math.min(0.1, Math.max(0.001, dtSec));

  // 1. Evaluate deterministic schedule destination
  const activeEntry = selectNpcScheduleEntry(config, hour);
  if (activeEntry) {
    sim.activity = activeEntry.activity;
    if (activeEntry.waypointId !== sim.targetWpId) {
      sim.targetWpId = activeEntry.waypointId;
      const newPath = findPathAStar(sim.curWpId, activeEntry.waypointId);
      sim.path = newPath.length > 1 ? newPath.slice(1) : [];
      sim.stuckTimer = 0;
      sim.lastDist = Infinity;
    }
  }

  // Find nearest player for interaction / courteous greeting
  let nearestPlayer: NpcPlayerRef | null = null;
  let nearestDist = Infinity;
  for (let i = 0; i < players.length; i++) {
    const pl = players[i];
    const d = Math.hypot(pl.x - sim.x, pl.z - sim.z);
    if (d < nearestDist) {
      nearestDist = d;
      nearestPlayer = pl;
    }
  }

  const isTalking =
    Boolean(params.localTalkingPlayer) ||
    (sim.interactingPlayerId !== null && nowMs < sim.interactingUntilMs);
  if (!isTalking && sim.interactingPlayerId !== null && nowMs >= sim.interactingUntilMs) {
    sim.interactingPlayerId = null;
  }

  const yieldForRace = Boolean(params.yieldForRace);
  let isMoving = false;

  // 2. Follow waypoint path with local obstacle avoidance & 5-stage stuck recovery
  if (!isTalking && !yieldForRace && sim.path.length > 0) {
    const nextId = sim.path[0];
    const nextWp = CAMPUS_WAYPOINTS[nextId];
    if (nextWp) {
      const dist = Math.hypot(nextWp.x - sim.x, nextWp.z - sim.z);
      if (dist < 0.72) {
        sim.curWpId = nextId;
        sim.path.shift();
        sim.stuckTimer = 0;
        sim.lastDist = Infinity;
      } else {
        const steer = computeNpcSteering({
          x: sim.x,
          z: sim.z,
          goalX: nextWp.x,
          goalZ: nextWp.z,
          baseSpeed: config.walkSpeed * sim.speedVariation,
          obstacles,
          out: sim.steerScratch,
        });

        if (!steer.shouldWait) {
          const desiredSpeed = steer.targetSpeed;
          const accelRate = desiredSpeed > sim.speed ? 4.5 : 6.0;
          sim.speed = lerpNum(sim.speed, desiredSpeed, 1 - Math.exp(-accelRate * dt));
          const step = Math.min(dist, sim.speed * dt);
          sim.x += steer.dirX * step;
          sim.z += steer.dirZ * step;

          // Keep NPCs outside pond shoreline
          const pdx = sim.x - POND_CENTER_X;
          const pdz = sim.z - POND_CENTER_Z;
          const pDist = Math.hypot(pdx, pdz);
          const npcMinR = POND_RIM_OUTER_RADIUS + 0.3;
          if (pDist > 0.001 && pDist < npcMinR) {
            sim.x = POND_CENTER_X + (pdx / pDist) * npcMinR;
            sim.z = POND_CENTER_Z + (pdz / pDist) * npcMinR;
          }

          const desiredYaw = Math.atan2(steer.dirX, steer.dirZ);
          let diff = desiredYaw - sim.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          sim.yaw += diff * Math.min(1, 7.5 * dt);

          isMoving = sim.speed > 0.15;
          sim.state = isMoving ? 'WALKING' : 'IDLE';
        } else {
          sim.speed = lerpNum(sim.speed, 0, 1 - Math.exp(-8 * dt));
          sim.state = 'IDLE';
        }

        if (!steer.shouldWait && Math.abs(dist - sim.lastDist) < 0.008) {
          sim.stuckTimer += dt;
          const stage = resolveStuckRecoveryStage(sim.stuckTimer);
          if (stage === 'steering_correction') {
            sim.x += -steer.dirZ * 0.45 * dt;
            sim.z += steer.dirX * 0.45 * dt;
          } else if (stage === 'rerouting') {
            const rerouted = findPathAStar(sim.curWpId, sim.targetWpId);
            if (rerouted.length > 1) sim.path = rerouted.slice(1);
          } else if (stage === 'alternative_waypoint') {
            const curWp = CAMPUS_WAYPOINTS[sim.curWpId];
            const alt = curWp?.neighbors.find((n) => n !== nextId);
            if (alt) {
              const altPath = findPathAStar(alt, sim.targetWpId);
              sim.path = altPath.length > 0 ? [alt, ...altPath] : [alt];
            }
          } else if (stage === 'safe_recovery') {
            sim.x = nextWp.x;
            sim.z = nextWp.z;
            sim.curWpId = nextId;
            sim.path.shift();
            sim.stuckTimer = 0;
          }
        } else {
          sim.stuckTimer = 0;
        }
        sim.lastDist = dist;
      }
    } else {
      sim.path.shift();
    }
  } else {
    sim.speed = lerpNum(sim.speed, 0, 1 - Math.exp(-7 * dt));
    if (!isTalking && !yieldForRace && sim.path.length === 0 && activeEntry) {
      sim.state = activeEntry.state;
    } else if (sim.state === 'WALKING') {
      sim.state = 'IDLE';
    }
  }

  sim.isMoving = isMoving;

  const isSitting = sim.state === 'SITTING';
  const targetLookPlayer =
    sim.interactingPlayerId !== null
      ? players.find((p) => p.playerId === sim.interactingPlayerId) ?? nearestPlayer
      : nearestPlayer;

  const isGreeting = targetLookPlayer
    ? shouldNpcGreetPlayer({
        npcX: sim.x,
        npcZ: sim.z,
        playerX: targetLookPlayer.x,
        playerZ: targetLookPlayer.z,
        isMoving,
        isSitting,
        isTalking,
        yieldForRace,
      })
    : false;

  if ((isTalking || isGreeting) && targetLookPlayer) {
    const desiredYaw = Math.atan2(targetLookPlayer.x - sim.x, targetLookPlayer.z - sim.z);
    let diff = desiredYaw - sim.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    sim.yaw += diff * Math.min(1, 6.5 * dt);
  }

  return { isGreeting, isTalking };
}
