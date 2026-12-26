import { NpcBehaviorState, NpcRole } from './npcTypes';

export interface LiveNpcTransform {
  id: string;
  name: string;
  role: NpcRole;
  roleLabel: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: NpcBehaviorState;
  activity: string;
}

// High-frequency mutable map read by Minimap and Interactables with zero React re-renders
export const liveNpcPositions: Record<string, LiveNpcTransform> = {};
