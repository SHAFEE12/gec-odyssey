import { GameEventType } from '../events/gameEvents';
import { VehicleKind } from '../vehicles/vehicleTypes';

export type MissionKind = 'story' | 'side' | 'exploration' | 'race';
export type MissionStatus =
  | 'LOCKED'
  | 'AVAILABLE'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'FAILED'
  | 'ABANDONED';

export interface MissionObjective {
  id: string;
  label: string;
  eventType: GameEventType;
  /** Any matching targetId completes this objective (e.g. either guard or either lab) */
  targetIds: string[];
  optional?: boolean;
  /** Optional map marker coordinate */
  marker?: [number, number];
}

export interface MissionDefinition {
  id: string;
  title: string;
  description: string;
  kind: MissionKind;
  xpReward: number;
  prerequisites?: string[];
  sequential: boolean;
  objectives: MissionObjective[];
  achievementId?: string;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  xpBonus: number;
}

export interface RaceCheckpoint {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface RaceDefinition {
  id: string;
  name: string;
  eligibleVehicleKinds: VehicleKind[];
  xpReward: number;
  startPos: [number, number, number];
  checkpoints: RaceCheckpoint[];
}
