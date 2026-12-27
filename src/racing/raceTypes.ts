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

export interface CompetitiveRaceDefinition {
  id: string;
  name: string;
  description: string;
  trackId: string;
  vehicleKind: VehicleKind;
  raceMode: RaceMode;
  /** Bicycle & car competitive races stay gated until motorcycle vertical slice is verified */
  enabled: boolean;
  disabledReason?: string;
  lapCount: number;
  opponentCount: number;
  defaultDifficulty: RaceDifficulty;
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
