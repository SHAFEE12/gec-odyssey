import { CombatEvent, CombatInput, CombatSimulation, createFighter } from '../shared/combat/engine';
import { SoloMatch } from '../shared/combat/match';
const TRAINING_ARENA = { x: -70, z: 22, halfSize: 5, floorY: 0.12 };
const obstacles = [{ x: -66.5, z: 25, radius: 0.42 }, { x: -70, z: 27, radius: 0.3 }];
function clearSegment(ax: number, az: number, bx: number, bz: number, padding: number): boolean {
  const dx = bx - ax, dz = bz - az, lengthSq = dx * dx + dz * dz;
  return obstacles.every(o => {
    const t = lengthSq ? Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.z - az) * dz) / lengthSq)) : 0;
    return Math.hypot(o.x - ax - dx * t, o.z - az - dz * t) > o.radius + padding;
  });
}
const arenaGeometry = {
  clearStrike: (from: {x:number;z:number}, to: {x:number;z:number}) =>
    [from, to].every(p => Math.abs(p.x - TRAINING_ARENA.x) <= 4.72 && Math.abs(p.z - TRAINING_ARENA.z) <= 4.72)
    && clearSegment(from.x, from.z, to.x, to.z, 0.12),
  move: (_id: string, from: {x:number;y:number;z:number}, desired: {x:number;y:number;z:number}) =>
    clearSegment(from.x, from.z, desired.x, desired.z, 0.28) ? desired : from,
};

type Phase = 'invited' | 'countdown' | 'fighting' | 'round_complete' | 'results';
interface RoomFight {
  challenger: string; challenged: string; phase: Phase;
  match: SoloMatch | null; accepted: boolean; rematchReady: Set<string>; events: CombatEvent[];
}
/** Session-local fight state. No client-supplied health, damage or outcomes. */
export class CombatManager {
  private fights = new Map<string, RoomFight>();
  rejected = 0;
  isParticipant(roomId: string, playerId: string): boolean {
    const f = this.fights.get(roomId);
    return !!f?.accepted && [f.challenger, f.challenged].includes(playerId);
  }
  challenge(roomId: string, from: string, to: string, members: ReadonlySet<string>): boolean {
    if (!roomId || from === to || !members.has(from) || !members.has(to) || this.fights.has(roomId)) return this.reject();
    this.fights.set(roomId, { challenger: from, challenged: to, phase: 'invited', match: null, accepted: false, rematchReady: new Set(), events: [] });
    return true;
  }
  decline(roomId: string, playerId: string): boolean {
    const f = this.fights.get(roomId);
    if (!f || f.challenged !== playerId || f.accepted) return this.reject();
    this.fights.delete(roomId); return true;
  }
  accept(roomId: string, playerId: string): boolean {
    const f = this.fights.get(roomId);
    if (!f || f.challenged !== playerId || f.accepted) return this.reject();
    f.accepted = true;
    f.events = [];
    const a = createFighter(f.challenger, { x: TRAINING_ARENA.x, y: TRAINING_ARENA.floorY, z: TRAINING_ARENA.z + 1 }, Math.PI);
    const b = createFighter(f.challenged, { x: TRAINING_ARENA.x, y: TRAINING_ARENA.floorY, z: TRAINING_ARENA.z - 1 }, 0);
    // The marked mat is an obstacle-free rectangular arena. The shared simulation
    // bounds both bodies and strikes; no campus geometry intersects this footprint.
    const sim = new CombatSimulation([a, b], TRAINING_ARENA, arenaGeometry);
    f.match = new SoloMatch(sim); f.phase = 'countdown'; return true;
  }
  input(roomId: string, playerId: string, input: CombatInput): boolean {
    const f = this.fights.get(roomId);
    if (!f?.match || f.phase !== 'fighting' || ![f.challenger, f.challenged].includes(playerId)) return this.reject();
    return f.match.sim.input(playerId, input) || this.reject();
  }
  step(roomId: string): void {
    const f = this.fights.get(roomId);
    if (!f?.match) return;
    f.events = [];
    for (let i = 0; i < 3; i++) {
      const before = f.match.phase;
      f.match.step();
      if (before === 'round_complete' && f.match.phase === 'countdown') {
        const a = createFighter(f.challenger, { x: TRAINING_ARENA.x, y: TRAINING_ARENA.floorY, z: TRAINING_ARENA.z + 1 }, Math.PI);
        const b = createFighter(f.challenged, { x: TRAINING_ARENA.x, y: TRAINING_ARENA.floorY, z: TRAINING_ARENA.z - 1 }, 0);
        const old = f.match.sim;
        f.match.nextRound(new CombatSimulation([a, b], TRAINING_ARENA, arenaGeometry));
        old.deactivate();
      }
      f.match.sim.step();
      f.events.push(...f.match.sim.events);
    }
    f.phase = f.match.phase;
  }
  cancel(roomId: string, playerId: string): boolean {
    const f = this.fights.get(roomId);
    if (!f || ![f.challenger, f.challenged].includes(playerId)) return this.reject();
    f.match?.sim.deactivate(); this.fights.delete(roomId); return true;
  }
  rematch(roomId: string, playerId: string): boolean {
    const f = this.fights.get(roomId);
    if (!f || f.phase !== 'results' || ![f.challenger, f.challenged].includes(playerId)) return this.reject();
    f.rematchReady.add(playerId);
    if (f.rematchReady.size === 2) {
      f.match?.sim.deactivate(); f.match = null; f.accepted = false;
      f.phase = 'invited'; f.rematchReady.clear();
      this.accept(roomId, f.challenged);
    }
    return true;
  }
  disconnect(roomId: string, playerId: string): void {
    const f = this.fights.get(roomId);
    if (f && [f.challenger, f.challenged].includes(playerId)) { f.match?.sim.deactivate(); this.fights.delete(roomId); }
  }
  snapshot(roomId: string) {
    const f = this.fights.get(roomId);
    if (!f) return null;
    return { challenger: f.challenger, challenged: f.challenged, phase: f.phase,
      round: f.match?.round ?? 0, wins: f.match?.wins ?? [0, 0],
      rematchReady: [...f.rematchReady],
      events: f.events,
      countdown: f.match?.countdown ?? 0, remaining: f.match?.remaining ?? 0,
      fighters: f.match?.sim.fighters.map(p => ({ id: p.id, health: p.health, stamina: p.stamina,
        state: p.state, attack: p.attack, since: p.since, until: p.until, tick: f.match?.sim.tick ?? 0,
        lastSequence: p.lastSequence,
        x: p.position.x, z: p.position.z, yaw: p.yaw })) ?? [] };
  }
  private reject(): false { this.rejected++; return false; }
}
