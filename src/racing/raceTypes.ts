import { VehicleKind } from '../vehicles/vehicleTypes';

export type CompetitiveRaceState =
  | 'AVAILABLE'
  | 'CONFIGURING'
  | 'PREPARING'
  | 'COUNTDOWN'
  | 'RACING'
  | 'FINISHED'
  | 'CANCELLED';

export type RaceMode = 'time_trial' | 'competitive';
export type RaceDifficulty = 'easy' | 'normal' | 'hard';
export type RiderCharacterId = 'aarav' | 'riya' | 'vikram' | 'kabir';

export interface TrackWaypoint {
  id: string;
  x: number;
  z: number;
  width: number;
  cornerAngleDeg: number;
  /** Fraction of vehicle max speed recommended when entering this waypoint (0.45..1.0) */
  recommendedSpeedMul: number;
  recoveryX: number;
  recoveryZ: number;
  recoveryYaw: number;
}

export interface TrackCheckpoint {
  id: string;
  x: number;
  z: number;
  radius: number;
  /** Tangent direction along track forward (+X, +Z) for wrong-way checks */
  dirX: number;
  dirZ: number;
  isFinishLine?: boolean;
}

export interface StartingGridSlot {
  slotIndex: number;
  x: number;
  z: number;
  yaw: number;
}

export interface RaceTrackDefinition {
  id: string;
  name: string;
  trackVersion: number;
  direction: 'ccw' | 'cw';
  isPointToPoint?: boolean;
  width: number;
  waypoints: TrackWaypoint[];
  checkpoints: TrackCheckpoint[];
  startingGrid: StartingGridSlot[];
  finishLine: { x: number; z: number; width: number; dirX: number; dirZ: number };
  totalLengthMeters: number;
}

export interface RaceRewardConfig {
  firstCompletionXp: number;
  firstWinXp: number;
  categoryCompletionXp: number;
  repeatCompletionXp: number;
  categoryAwardKey: string;
  achievementId?: string;
}

export interface RaceUnlockRequirement {
  type: 'always' | 'races_completed' | 'races_list';
  minCompleted?: number;
  requiredRaceIds?: readonly string[];
  label: string;
}

export interface CompetitiveRaceDefinition {
  id: string;
  name: string;
  locationName: string;
  hubId: string;
  routeSummary: string;
  description: string;
  trackId: string;
  vehicleKind: VehicleKind;
  raceMode: RaceMode;
  enabled: boolean;
  disabledReason?: string;
  isPointToPoint?: boolean;
  lapCount: number;
  opponentCount: number;
  opponentIds: readonly RiderCharacterId[];
  defaultDifficulty: RaceDifficulty;
  forceNightMode?: boolean;
  unlockRequirement: RaceUnlockRequirement;
  rewards: RaceRewardConfig;
  trackVersion: number;
  physicsVersion: number;
}

export interface AiDifficultyProfile {
  id: RaceDifficulty;
  label: string;
  cornerSpeedMul: number;
  brakeDistanceMul: number;
  accelMul: number;
  racingLineAccuracy: number;
  mistakeRate: number;
  lookAheadDist: number;
}

export interface AiPersonalityProfile {
  id: RiderCharacterId;
  name: string;
  roleTitle: string;
  accentColor: string;
  cornerAggression: number; // multiplier on corner entry speed (0.94..1.05)
  accelFocus: number;       // multiplier on straight acceleration (0.96..1.05)
  lineDiscipline: number;   // 0..1 reduces lateral weave
  consistency: number;      // 0..1 reduces mistake amplitude
}

export interface RaceParticipantSnapshot {
  id: string;
  name: string;
  isPlayer: boolean;
  accentColor: string;
  x: number;
  z: number;
  yaw: number;
  speedMs: number;
  lap: number; // 1-indexed while racing
  lastCheckpointIndex: number;
  nextCheckpointIndex: number;
  segmentProgress: number; // 0..1 toward next checkpoint
  totalProgress: number; // monotonically increasing score for ranking
  rank: number; // 1-indexed position (1..4)
  finished: boolean;
  finishTimeMs: number | null;
  bestLapMs?: number | null;
  wrongWay: boolean;
  stuckTimer: number;
  recoveryCount: number;
  aiTargetSpeedMs: number;
  aiSteerInput: number;
  aiState: 'racing' | 'braking' | 'avoiding' | 'recovering' | 'waiting' | 'finished';
}

export interface VersionedRaceRecord {
  key: string;
  raceId: string;
  trackVersion: number;
  vehicleKind: VehicleKind;
  physicsVersion: number;
  raceMode: RaceMode;
  difficulty: RaceDifficulty;
  bestMs: number;
  bestLapMs?: number | null;
  wins?: number;
  attempts?: number;
  updatedAtIso: string;
}

export function makeVersionedRecordKey(params: {
  raceId: string;
  trackVersion: number;
  vehicleKind: VehicleKind;
  physicsVersion: number;
  raceMode: RaceMode;
  difficulty: RaceDifficulty;
}): string {
  return `${params.raceId}__tv${params.trackVersion}__${params.vehicleKind}__pv${params.physicsVersion}__${params.raceMode}__${params.difficulty}`;
}
