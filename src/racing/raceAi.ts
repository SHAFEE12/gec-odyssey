import {
  AiDifficultyProfile,
  AiPersonalityProfile,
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
  const prevRef =
    track.isPointToPoint && nextCheckpointIndex === 0
      ? track.startingGrid[0]
      : track.checkpoints[(nextCheckpointIndex - 1 + count) % count];
  if (!nextCp || !prevRef) {
    return { segmentProgress: 0, totalProgress: Math.max(0, (lap - 1) * count) };
  }

  const segLen = Math.max(1, Math.hypot(nextCp.x - prevRef.x, nextCp.z - prevRef.z));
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
  personality?: AiPersonalityProfile;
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
    personality,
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

  let wpIdx = params.currentWaypointIndex;
  if (track.isPointToPoint) {
    wpIdx = Math.max(0, Math.min(count - 1, wpIdx));
  } else {
    wpIdx = ((wpIdx % count) + count) % count;
  }

  // Advance waypoint when within turn-in distance
  let curWp = wps[wpIdx];
  const switchDist = Math.max(6.5, difficulty.lookAheadDist * 0.75);
  if (Math.hypot(curWp.x - x, curWp.z - z) < switchDist) {
    wpIdx = track.isPointToPoint ? Math.min(count - 1, wpIdx + 1) : (wpIdx + 1) % count;
    curWp = wps[wpIdx];
  }

  // Use upcoming waypoints for corner speed look-ahead while steering toward curWp
  const prevIdx = track.isPointToPoint ? Math.max(0, wpIdx - 1) : (wpIdx - 1 + count) % count;
  const nextIdx1 = track.isPointToPoint ? Math.min(count - 1, wpIdx + 1) : (wpIdx + 1) % count;
  const nextIdx2 = track.isPointToPoint ? Math.min(count - 1, wpIdx + 2) : (wpIdx + 2) % count;
  const prevWp = wps[prevIdx];
  const targetWp = wps[nextIdx1];
  const cornerAheadWp = wps[nextIdx2];

  const cornerAggression = personality?.cornerAggression ?? 1.0;
  const accelFocus = personality?.accelFocus ?? 1.0;
  const lineDiscipline = personality?.lineDiscipline ?? 0.85;
  const consistency = personality?.consistency ?? 0.85;

  // Subtle deterministic lane preference + personality-scaled mistake weave
  const laneBase = (agentIndex - 1) * 1.15;
  const mistakeWave =
    difficulty.mistakeRate *
    (1.3 - consistency * 0.5) *
    Math.sin(elapsedSec * 0.85 + agentIndex * 2.1) *
    2.4;
  const lateralOffset =
    (laneBase + mistakeWave) * (1.25 - difficulty.racingLineAccuracy * lineDiscipline * 0.65);

  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);

  // Predict safe corner speed from active and upcoming waypoints
  const cornerMul = Math.min(
    curWp.recommendedSpeedMul,
    targetWp.recommendedSpeedMul,
    cornerAheadWp.recommendedSpeedMul
  );
  const targetSpeedMs = Math.max(
    4.5,
    maxSpeedMs *
      Math.min(
        1.03,
        cornerMul * difficulty.cornerSpeedMul * difficulty.accelMul * cornerAggression * (0.95 + accelFocus * 0.05)
      )
  );

  // Target point on racing line with slight lateral offset perpendicular to incoming segment
  const segDx = curWp.x - prevWp.x;
  const segDz = curWp.z - prevWp.z;
  const segLen = Math.max(1, Math.hypot(segDx, segDz));
  const perpX = -segDz / segLen;
  const perpZ = segDx / segLen;

  let aimX = curWp.x + perpX * Math.max(-2.1, Math.min(2.1, lateralOffset));
  let aimZ = curWp.z + perpZ * Math.max(-2.1, Math.min(2.1, lateralOffset));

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

/**
 * Computes aerodynamic slipstream intensity (0..1) when drafting directly
 * behind another rider at high speed (3.5m .. 14.5m ahead within ~18 deg cone).
 */
export function computeSlipstreamStrength(params: {
  x: number;
  z: number;
  yaw: number;
  speedMs: number;
  others: ReadonlyArray<{ x: number; z: number }>;
}): number {
  const { x, z, yaw, speedMs, others } = params;
  if (!Number.isFinite(speedMs) || speedMs < 9.5) return 0;
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  let best = 0;

  for (let i = 0; i < others.length; i++) {
    const dx = others[i].x - x;
    const dz = others[i].z - z;
    const dist = Math.hypot(dx, dz);
    if (dist < 3.5 || dist > 14.5) continue;
    const align = (dx * fwdX + dz * fwdZ) / dist;
    if (align < 0.92) continue;
    const distFactor = 1 - Math.abs(dist - 7.5) / 7.5;
    const strength = Math.max(0, Math.min(1, distFactor * ((align - 0.92) / 0.08)));
    if (strength > best) best = strength;
  }
  return best;
}
