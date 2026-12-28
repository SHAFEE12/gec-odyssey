import type { AttackKind } from './config';
import type { CombatState } from './engine';
import type { CombatEvent } from './engine';
export interface CombatSnapshot {
  challenger: string; challenged: string;
  phase: 'invited' | 'countdown' | 'fighting' | 'round_complete' | 'results';
  round: number; wins: [number, number]; countdown: number; remaining: number;
  rematchReady: string[];
  events: CombatEvent[];
  fighters: { id: string; health: number; stamina: number; state: CombatState;
    attack: AttackKind | null; since: number; until: number; tick: number;
    lastSequence: number; x: number; z: number; yaw: number }[];
}
