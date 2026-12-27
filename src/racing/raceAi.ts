import {
  AiDifficultyProfile,
  RaceParticipantSnapshot,
  RaceTrackDefinition,
} from './raceTypes';

export interface AiControlOutput {
  forward: boolean;
  backward: boolean;
  handbrake: boolean;
  steerInput: number; // -1 (right) .. +1 (left)
  targetSpeedMs: number;
  aiState: 'racing' | 'braking' | 'avoiding';
  waypointIndex: number;
}

export function distToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const apx = px - ax;
  const apz = pz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return apx * apx + apz * apz;
  const t = Math.max(0, Math.min(1, (apx * abx + apz * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

/**
 * Swept checkpoint check prevents high-speed tunneling across checkpoint triggers.
 */
export function didCrossCheckpoint(
  prevX: number,
  prevZ: number,
  curX: number,
  curZ: number,
  cpX: number,
  cpZ: number,
  cpRadius: number
): boolean {
  if (!Number.isFinite(prevX) || !Number.isFinite(prevZ) || !Number.isFinite(curX) || !Number.isFinite(curZ)) {
    return false;
  }
  return distToSegmentSq(cpX, cpZ, prevX, prevZ, curX, curZ) <= cpRadius * cpRadius;
}

export function normalizeAngleDiff(targetYaw: number, currentYaw: number): number {
  let diff = targetYaw - currentYaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Detects whether a participant is facing substantially opposite to the track direction.
 */
export function detectWrongWay(
  yaw: number,
  dirX: number,
  dirZ: number,
  speedMs = 0
): boolean {
  if (!Number.isFinite(yaw) || !Number.isFinite(dirX) || !Number.isFinite(dirZ)) return false;
  if (Math.abs(speedMs) < 1.2) return false;
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const dot = fwdX * dirX + fwdZ * dirZ;
  return dot < -0.35;
}

/**
 * Computes participant's monotonic progress along the current track lap/checkpoint.
 * Used for ranking instead of Euclidean distance to finish line.
 */
export function computeTotalProgress(
  track: RaceTrackDefinition,
  lap: number,
  lastCheckpointIndex: number,
  nextCheckpointIndex: number,
  x: number,
  z: number
): { segmentProgress: number; totalProgress: number } {
  const count = track.checkpoints.length;
  const nextCp = track.checkpoints[nextCheckpointIndex];
  const prevCp = track.checkpoints[(nextCheckpointIndex - 1 + count) % count];
  if (!nextCp || !prevCp) {
    return { segmentProgress: 0, totalProgress: Math.max(0, (lap - 1) * count) };
  }

  const segLen = Math.max(1, Math.hypot(nextCp.x - prevCp.x, nextCp.z - prevCp.z));
  const distToNext = Math.hypot(nextCp.x - x, nextCp.z - z);
  const segmentProgress = Math.max(0, Math.min(0.999, 1 - distToNext / segLen));

  const cpCountDone = lastCheckpointIndex < 0 ? 0 : lastCheckpointIndex + 1;
  const totalProgress = Math.max(0, (lap - 1) * count + cpCountDone + segmentProgress);
  return { segmentProgress, totalProgress };
}

/**
 * Sorts participants in place by real race standings:
 * 1. Finished participants ordered by actual finishTimeMs ascending.
 * 2. Active participants ordered by totalProgress descending.
 */
export function computeRaceStandings(
  participants: RaceParticipantSnapshot[]
): RaceParticipantSnapshot[] {
  participants.sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });

  for (let i = 0; i < participants.length; i++) {
    participants[i].rank = i + 1;
  }
  return participants;
}

/**
 * Finds nearest track waypoint index for recovery and AI progress tracking.
 */
export function findNearestWaypointIndex(
  track: RaceTrackDefinition,
  x: number,
  z: number
): number {
  let bestIdx = 0;
  let bestDistSq = Infinity;
  const wps = track.waypoints;
  for (let i = 0; i < wps.length; i++) {
    const dx = wps[i].x - x;
    const dz = wps[i].z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Deterministic waypoint-following & corner-speed AI steering controller.
 * Feeds directly into the same `stepVehicleDynamics` used by the player — zero spline teleporting
 * and zero rubber-banding.
 */
export function computeAiControl(params: {
  track: RaceTrackDefinition;
  difficulty: AiDifficultyProfile;
  agentIndex: number;
  currentWaypointIndex: number;
  x: number;
  z: number;
  yaw: number;
  speedMs: number;
  maxSpeedMs: number;
  elapsedSec: number;
  others: ReadonlyArray<{ x: number; z: number }>;
  out: AiControlOutput;
}): AiControlOutput {
  const {
    track,
    difficulty,
    agentIndex,
    x,
    z,
    yaw,
    speedMs,
    maxSpeedMs,
    elapsedSec,
    others,
    out,
  } = params;
  const wps = track.waypoints;
  const count = wps.length;

  let wpIdx = params.currentWaypointIndex % count;
  if (wpIdx < 0) wpIdx += count;

  // Advance waypoint when sufficiently close
  const curWp = wps[wpIdx];
  if (Math.hypot(curWp.x - x, curWp.z - z) < Math.max(5.5, difficulty.lookAheadDist * 0.55)) {
    wpIdx = (wpIdx + 1) % count;
  }

  // Pick a look-ahead target 1..2 waypoints ahead for smoother racing lines
  const targetWp = wps[(wpIdx + 1) % count];
  const cornerAheadWp = wps[(wpIdx + 2) % count];

  // Subtle deterministic lane preference + occasional mistake weave (no Math.random per frame)
  const laneBase = (agentIndex - 1) * 1.15;
  const mistakeWave =
    difficulty.mistakeRate *
    Math.sin(elapsedSec * 0.85 + agentIndex * 2.1) *
    2.4;
  const lateralOffset = (laneBase + mistakeWave) * (1.2 - difficulty.racingLineAccuracy * 0.6);

  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);

  // Predict safe corner speed from upcoming two waypoints
  const cornerMul = Math.min(curWp.recommendedSpeedMul, targetWp.recommendedSpeedMul, cornerAheadWp.recommendedSpeedMul);
  const targetSpeedMs = Math.max(
    4.5,
    maxSpeedMs * Math.min(1.0, cornerMul * difficulty.cornerSpeedMul * difficulty.accelMul)
  );

  // Target point on racing line with slight lateral offset perpendicular to segment
  const segDx = targetWp.x - curWp.x;
  const segDz = targetWp.z - curWp.z;
  const segLen = Math.max(1, Math.hypot(segDx, segDz));
  const perpX = -segDz / segLen;
  const perpZ = segDx / segLen;

  let aimX = targetWp.x + perpX * Math.max(-2.1, Math.min(2.1, lateralOffset));
  let aimZ = targetWp.z + perpZ * Math.max(-2.1, Math.min(2.1, lateralOffset));

  // Lightweight collision avoidance against nearby riders
  let avoiding = false;
  for (let i = 0; i < others.length; i++) {
    const o = others[i];
    const ox = o.x - x;
    const oz = o.z - z;
    const dist = Math.hypot(ox, oz);
    if (dist > 0.1 && dist < 4.6) {
      const ahead = (ox * fwdX + oz * fwdZ) / dist;
      if (ahead > 0.35) {
        // Steer laterally away from rider ahead
        const cross = ox * fwdZ - oz * fwdX;
        const dodgeSign = cross >= 0 ? -1 : 1;
        aimX += perpX * dodgeSign * 2.2;
        aimZ += perpZ * dodgeSign * 2.2;
        avoiding = true;
      }
    }
  }

  const desiredYaw = Math.atan2(aimX - x, aimZ - z);
  const angleErr = normalizeAngleDiff(desiredYaw, yaw);
  const steerInput = Math.max(-1, Math.min(1, angleErr / 0.55));

  // Braking logic before sharp turns or if exceeding predicted corner speed
  const distToCorner = Math.hypot(cornerAheadWp.x - x, cornerAheadWp.z - z);
  const brakingThreshold = 14.0 * difficulty.brakeDistanceMul;
  const needsBrake =
    speedMs > targetSpeedMs + 1.4 && (Math.abs(angleErr) > 0.25 || distToCorner < brakingThreshold);

  out.waypointIndex = wpIdx;
  out.targetSpeedMs = targetSpeedMs;
  out.steerInput = steerInput;
  out.handbrake = false;
  out.backward = needsBrake;
  out.forward = !needsBrake && speedMs < targetSpeedMs + 0.6;
  out.aiState = avoiding ? 'avoiding' : needsBrake ? 'braking' : 'racing';
  return out;
}
