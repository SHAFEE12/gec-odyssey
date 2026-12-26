export type NpcRole =
  | 'student'
  | 'professor'
  | 'security'
  | 'librarian'
  | 'canteen_worker';

export type NpcBehaviorState =
  | 'IDLE'
  | 'WALKING'
  | 'WAITING'
  | 'SITTING'
  | 'ATTENDING_CLASS'
  | 'WORKING'
  | 'SOCIALIZING'
  | 'RETURNING_TO_DESTINATION';

export interface NpcScheduleEntry {
  startHour: number;
  endHour: number;
  waypointId: string;
  state: NpcBehaviorState;
  activity: string;
}

export interface NpcConfig {
  id: string;
  assetId: string;
  name: string;
  role: NpcRole;
  roleLabel: string;
  shirtColor: string;
  pantsColor: string;
  skinColor: string;
  walkSpeed: number;
  spawnWaypoint: string;
  greeting: string;
  directionsHint: string;
  schedule: NpcScheduleEntry[];
}

export interface Waypoint {
  id: string;
  x: number;
  y: number;
  z: number;
  neighbors: string[];
  label?: string;
}

export interface ActiveDialogue {
  npcId: string;
  name: string;
  roleLabel: string;
  activity: string;
  greeting: string;
  directionsHint: string;
}
