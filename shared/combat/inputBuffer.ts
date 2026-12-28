import type { CombatInput, CombatSimulation } from './engine';

/** One local intention, retained for at most 150 ms of simulation time. */
export class CombatInputBuffer {
  private pending: { input: CombatInput; expires: number } | null = null;
  clear(): void { this.pending = null; }
  submit(sim: CombatSimulation, id: string, input: CombatInput): boolean {
    if (sim.input(id, input)) { this.clear(); return true; }
    const f = sim.fighters.find(f => f.id === id);
    if (!this.pending && f && ['light', 'heavy', 'kick', 'dodge', 'parry'].includes(input.action)
      && (f.state === 'recovery' || f.state === 'stance')) {
      this.pending = { input: { ...input }, expires: sim.tick + 9 };
    }
    return false;
  }
  step(sim: CombatSimulation, id: string): void {
    const f = sim.fighters.find(f => f.id === id), pending = this.pending;
    if (!pending || !f) return;
    if (sim.tick > pending.expires || !['stance', 'recovery'].includes(f.state)) { this.clear(); return; }
    if (f.state !== 'stance' || sim.tick < f.cooldownUntil) return;
    this.clear();
    sim.input(id, { ...pending.input, tick: sim.tick, sequence: f.lastSequence + 1 });
  }
}
