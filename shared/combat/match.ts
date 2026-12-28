import { CombatSimulation } from './engine';

export type MatchPhase = 'countdown' | 'fighting' | 'round_complete' | 'results';
export type RoundWinner = 0 | 1 | 'draw';
export class SoloMatch {
  phase: MatchPhase = 'countdown';
  round = 1;
  wins: [number, number] = [0, 0];
  lastWinner: RoundWinner | null = null;
  countdown = 180;
  remaining = 60 * 90;
  intermission = 120;
  constructor(public sim: CombatSimulation) { sim.deactivate(); }
  step(): 'countdown' | 'round' | 'results' | null {
    if (this.phase === 'countdown') {
      if (--this.countdown <= 0) { this.phase = 'fighting'; this.sim.activate(); return 'countdown'; }
      return null;
    }
    if (this.phase === 'fighting') {
      this.remaining--;
      const [a, b] = this.sim.fighters;
      if (a.health > 0 && b.health > 0 && this.remaining > 0) return null;
      this.lastWinner = a.health === b.health ? 'draw' : a.health > b.health ? 0 : 1;
      if (this.lastWinner !== 'draw') this.wins[this.lastWinner]++;
      // Preserve the non-graphic knockout pose through the result screen.
      if (a.health > 0 && b.health > 0) this.sim.deactivate();
      if (this.wins.some(w => w >= 2) || this.round >= 3) { this.phase = 'results'; return 'results'; }
      this.phase = 'round_complete'; this.intermission = 120;
      return 'round';
    }
    if (this.phase === 'round_complete' && --this.intermission <= 0) {
      this.round++; this.countdown = 180; this.remaining = 60 * 90; this.phase = 'countdown';
      return 'countdown';
    }
    return null;
  }
  nextRound(sim: CombatSimulation): void { this.sim = sim; sim.deactivate(); }
  get winner(): RoundWinner { return this.wins[0] === this.wins[1] ? 'draw' : this.wins[0] > this.wins[1] ? 0 : 1; }
}
