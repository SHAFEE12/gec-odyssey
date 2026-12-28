import { CombatInput, CombatSimulation, CombatState, Fighter } from './engine';

export type CombatDifficulty = 'easy' | 'normal' | 'hard';
export type CombatAiState = 'approach' | 'reposition' | 'attack' | 'defend' | 'dodge' | 'rest' | 'hit_reaction' | 'knockout';
export const COMBAT_DIFFICULTIES = {
  easy: { reactionTicks: 24, decisionTicks: 20, restBelow: 38, defenseChance: 0.25 },
  normal: { reactionTicks: 16, decisionTicks: 14, restBelow: 28, defenseChance: 0.5 },
  hard: { reactionTicks: 10, decisionTicks: 10, restBelow: 22, defenseChance: 0.7 },
} as const;
interface Observation { tick: number; x: number; z: number; state: CombatState }

/** Fictional opponent only. Reads delayed visible state, never player input or hidden cooldowns. */
export class CombatAI {
  public state: CombatAiState = 'approach';
  private history: Observation[] = [];
  private nextDecision = 0;
  private seed: number;
  constructor(public readonly difficulty: CombatDifficulty, seed = 1) { this.seed = seed >>> 0; }
  private random(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  public step(sim: CombatSimulation, self: Fighter, target: Fighter): void {
    this.history.push({ tick: sim.tick, x: target.position.x, z: target.position.z, state: target.state });
    if (this.history.length > 32) this.history.shift();
    if (self.state === 'knockout' || self.state === 'getting_up' || self.state === 'inactive') {
      this.state = 'knockout'; return;
    }
    if (self.state === 'stagger') { this.state = 'hit_reaction'; return; }
    if (sim.tick < this.nextDecision) return;
    const profile = COMBAT_DIFFICULTIES[this.difficulty];
    const seen = [...this.history].reverse().find(o => o.tick <= sim.tick - profile.reactionTicks);
    if (!seen) return;
    this.nextDecision = sim.tick + profile.decisionTicks;
    const send = (action: CombatInput['action'], x?: number, z?: number, yaw?: number) =>
      sim.input(self.id, { action, x, z, yaw, sequence: self.lastSequence + 1, tick: sim.tick });
    if (self.state === 'blocking') { send('release'); return; }
    if (self.state !== 'stance') return;
    const dx = seen.x - self.position.x, dz = seen.z - self.position.z;
    const distance = Math.hypot(dx, dz), inv = 1 / (distance || 1);
    const yaw = Math.atan2(dx, dz);
    if (self.stamina < profile.restBelow) {
      this.state = 'rest'; send('move', -dx * inv * 0.5, -dz * inv * 0.5, yaw); return;
    }
    if ((seen.state === 'startup' || seen.state === 'active') && distance < 1.9
      && this.random() < profile.defenseChance) {
      send('move', 0, 0, yaw);
      if (this.random() < 0.35) { this.state = 'dodge'; send('dodge', dz * inv, -dx * inv); }
      else { this.state = 'defend'; send('block'); }
      return;
    }
    if (distance > 1.2) {
      this.state = 'approach'; send('move', dx * inv, dz * inv, yaw);
    } else if (this.random() < 0.22) {
      this.state = 'reposition'; send('move', dz * inv * 0.6, -dx * inv * 0.6, yaw);
    } else {
      this.state = 'attack'; send('move', 0, 0, yaw);
      const roll = this.random(); send(roll < 0.6 ? 'light' : roll < 0.82 ? 'kick' : 'heavy');
    }
  }
}
