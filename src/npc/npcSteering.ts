export type NpcObstacleKind = 'player' | 'npc' | 'vehicle_parked' | 'vehicle_moving';

export interface NpcObstacle {
  x: number;
  z: number;
  radius: number;
  kind: NpcObstacleKind;
}

export type NpcRecoveryStage =
  | 'none'
  | 'waiting'
  | 'steering_correction'
  | 'rerouting'
  | 'alternative_waypoint'
  | 'safe_recovery';

export interface NpcSteeringOutput {
  dirX: number;
  dirZ: number;
  targetSpeed: number;
  shouldWait: boolean;
  avoiding: boolean;
  avoidBias: number; // -1..+1
}

/**
 * Pure local steering & obstacle avoidance solver for campus NPCs.
 * Reacts to player, other NPCs, parked vehicles, and moving vehicles without
 * recalculating full A* paths every frame. Uses a right-hand passing rule to
 * reduce symmetric NPC-to-NPC oscillation and deadlocks.
 */
export function computeNpcSteering(params: {
  x: number;
  z: number;
  goalX: number;
  goalZ: number;
  baseSpeed: number;
  obstacles: ReadonlyArray<NpcObstacle>;
  out: NpcSteeringOutput;
}): NpcSteeringOutput {
  const { x, z, goalX, goalZ, baseSpeed, obstacles, out } = params;

  const toGoalX = goalX - x;
  const toGoalZ = goalZ - z;
  const distToGoal = Math.hypot(toGoalX, toGoalZ);

  if (!Number.isFinite(distToGoal) || distToGoal < 0.05) {
    out.dirX = 0;
    out.dirZ = 0;
    out.targetSpeed = 0;
    out.shouldWait = false;
    out.avoiding = false;
    out.avoidBias = 0;
    return out;
  }

  let dirX = toGoalX / distToGoal;
  let dirZ = toGoalZ / distToGoal;

  // Smooth destination arrival slowdown over the final 2.0 meters
  const arrivalFactor = Math.min(1, Math.max(0.22, distToGoal / 2.0));
  let targetSpeed = baseSpeed * arrivalFactor;

  let repulseX = 0;
  let repulseZ = 0;
  let shouldWait = false;
  let avoiding = false;
  let avoidBias = 0;

  // Right-hand perpendicular vector for consistent deadlock-free passing
  const rightX = -dirZ;
  const rightZ = dirX;

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (!Number.isFinite(o.x) || !Number.isFinite(o.z)) continue;
    const dx = x - o.x;
    const dz = z - o.z;
    const dist = Math.hypot(dx, dz);

    const awareness =
      o.kind === 'vehicle_moving'
        ? o.radius + 3.8
        : o.kind === 'vehicle_parked'
          ? o.radius + 2.2
          : o.kind === 'player'
            ? o.radius + 2.0
            : o.radius + 1.65;

    if (dist <= 0.001 || dist >= awareness) continue;

    // Is the obstacle ahead along our heading?
    const toObsX = -dx / dist;
    const toObsZ = -dz / dist;
    const ahead = toObsX * dirX + toObsZ * dirZ;
    if (ahead < -0.15) continue;

    const weight = Math.min(1, (awareness - dist) / Math.max(0.4, awareness - o.radius));
    avoiding = true;

    // Yield immediately for moving vehicles directly in front
    if (o.kind === 'vehicle_moving' && dist < o.radius + 2.6 && ahead > 0.3) {
      shouldWait = true;
      targetSpeed = 0;
      avoidBias = 1;
      break;
    }

    // If blocked directly head-on by player at close range, pause courteously
    if (o.kind === 'player' && dist < o.radius + 1.05 && ahead > 0.65) {
      shouldWait = true;
      targetSpeed = 0;
      break;
    }

    // Combine radial repulsion with gentle right-hand passing bias
    const passSign = toObsX * rightX + toObsZ * rightZ >= 0 ? -1 : 1;
    const pushStrength =
      o.kind === 'vehicle_parked' ? 1.85 : o.kind === 'npc' ? 1.25 : 1.5;

    repulseX += ((dx / dist) * 0.7 + rightX * passSign * 0.85) * weight * pushStrength;
    repulseZ += ((dz / dist) * 0.7 + rightZ * passSign * 0.85) * weight * pushStrength;
    avoidBias = passSign * weight;
    targetSpeed = Math.min(targetSpeed, baseSpeed * (1 - weight * 0.38));
  }

  if (!shouldWait && avoiding) {
    const steerX = dirX + repulseX;
    const steerZ = dirZ + repulseZ;
    const len = Math.hypot(steerX, steerZ);
    if (len > 0.001) {
      dirX = steerX / len;
      dirZ = steerZ / len;
    }
  }

  out.dirX = dirX;
  out.dirZ = dirZ;
  out.targetSpeed = shouldWait ? 0 : Math.max(0, targetSpeed);
  out.shouldWait = shouldWait;
  out.avoiding = avoiding;
  out.avoidBias = avoidBias;
  return out;
}

/**
 * Deterministic 5-stage stuck recovery replacing instant teleporting:
 * 1. waiting (0..0.8s)
 * 2. steering_correction (0.8..1.8s)
 * 3. rerouting (1.8..2.8s)
 * 4. alternative_waypoint (2.8..4.0s)
 * 5. safe_recovery (>= 4.0s, last resort)
 */
export function resolveStuckRecoveryStage(stuckSec: number): NpcRecoveryStage {
  if (!Number.isFinite(stuckSec) || stuckSec <= 0) return 'none';
  if (stuckSec < 0.8) return 'waiting';
  if (stuckSec < 1.8) return 'steering_correction';
  if (stuckSec < 2.8) return 'rerouting';
  if (stuckSec < 4.0) return 'alternative_waypoint';
  return 'safe_recovery';
}

/**
 * Lightweight contextual social greeting check when an idle/standing NPC
 * notices an approaching player. Does not interrupt walking schedules or races.
 */
export function shouldNpcGreetPlayer(params: {
  npcX: number;
  npcZ: number;
  playerX: number;
  playerZ: number;
  isMoving: boolean;
  isSitting: boolean;
  isTalking: boolean;
  yieldForRace: boolean;
}): boolean {
  if (params.isMoving || params.isSitting || params.isTalking || params.yieldForRace) {
    return false;
  }
  const dist = Math.hypot(params.playerX - params.npcX, params.playerZ - params.npcZ);
  return Number.isFinite(dist) && dist <= 3.6;
}
