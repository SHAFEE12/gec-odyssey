import { ATTACKS, AttackKind, COMBAT_RULES as R, COMBAT_STEP } from './config';

export type CombatState = 'inactive' | 'stance' | 'startup' | 'active' | 'recovery'
  | 'blocking' | 'parrying' | 'dodging' | 'stagger' | 'knockout' | 'getting_up';
export interface Position { x: number; y: number; z: number }
export interface Fighter {
  id: string; position: Position; yaw: number; targetYaw: number; health: number; stamina: number;
  state: CombatState; since: number; until: number; cooldownUntil: number; regenAt: number;
  attack: AttackKind | null; attackSerial: number; hitIds: Set<string>;
  combo: number; comboUntil: number; lastAttack: AttackKind | null;
  moveX: number; moveZ: number; dodgeX: number; dodgeZ: number;
  lastSequence: number; lastInputTick: number;
}
export type CombatAction = AttackKind | 'block' | 'release' | 'parry' | 'dodge' | 'move';
export interface CombatInput {
  sequence: number; tick: number; action: CombatAction; x?: number; z?: number; yaw?: number;
}
export interface Arena { x: number; z: number; halfSize: number; floorY: number }
export interface CombatGeometry {
  /** Mandatory, fail-closed visibility check, excluding only the two combatants. */
  clearStrike(from: Position, to: Position, attackerId: string, defenderId: string): boolean;
  /** Adapter must resolve movement against environmental collision geometry. */
  move(id: string, from: Position, desired: Position): Position;
}
export interface CombatEvent {
  tick: number; kind: 'attack' | 'hit' | 'block' | 'parry' | 'dodge' | 'knockout' | 'recover';
  actor: string; target?: string; attack?: AttackKind;
}
const actions: readonly string[] = ['light', 'heavy', 'kick', 'block', 'release', 'parry', 'dodge', 'move'];
const finitePosition = (p: Position) => [p.x, p.y, p.z].every(Number.isFinite);
const ready = (f: Fighter) => f.state === 'stance';
const attacking = (f: Fighter) => f.state === 'startup' || f.state === 'active' || f.state === 'recovery';
const facing = (a: Fighter, b: Fighter) => {
  const dx = b.position.x - a.position.x, dz = b.position.z - a.position.z;
  return (Math.sin(a.yaw) * dx + Math.cos(a.yaw) * dz) / (Math.hypot(dx, dz) || 1);
};

export function createFighter(id: string, position: Position, yaw: number): Fighter {
  if (!id || !finitePosition(position) || !Number.isFinite(yaw)) throw new Error('Invalid fighter');
  return { id, position: { ...position }, yaw, targetYaw: yaw, health: R.maxHealth, stamina: R.maxStamina,
    state: 'inactive', since: 0, until: 0, cooldownUntil: 0, regenAt: 0,
    attack: null, attackSerial: 0, hitIds: new Set(), combo: 0, comboUntil: 0, lastAttack: null,
    moveX: 0, moveZ: 0, dodgeX: 0, dodgeZ: 0, lastSequence: -1, lastInputTick: -1 };
}

/** Bounded, render-independent 1v1 simulation. Only this object assigns damage. */
export class CombatSimulation {
  public tick = 0;
  public rejected = 0;
  public events: CombatEvent[] = [];
  private pendingEvents: CombatEvent[] = [];
  public readonly fighters: readonly [Fighter, Fighter];
  private accumulator = 0;
  public droppedSeconds = 0;
  constructor(fighters: readonly [Fighter, Fighter], public readonly arena: Arena,
    private readonly geometry: CombatGeometry) {
    if (fighters[0].id === fighters[1].id || ![arena.x, arena.z, arena.halfSize, arena.floorY].every(Number.isFinite)
      || arena.halfSize < 2 || arena.halfSize > 20 || fighters.some(f => !this.inside(f.position))) {
      throw new Error('Invalid combat arena or participants');
    }
    this.fighters = fighters;
  }
  private inside(p: Position): boolean {
    return finitePosition(p) && Math.abs(p.x - this.arena.x) <= this.arena.halfSize - R.bodyRadius
      && Math.abs(p.z - this.arena.z) <= this.arena.halfSize - R.bodyRadius
      && Math.abs(p.y - this.arena.floorY) < 0.4;
  }
  private transition(f: Fighter, state: CombatState, duration = 0): void {
    f.state = state; f.since = this.tick; f.until = this.tick + duration;
    if (!['startup', 'active', 'recovery'].includes(state)) f.attack = null;
    if (state !== 'stance' && state !== 'blocking') { f.moveX = 0; f.moveZ = 0; }
  }
  public activate(): void {
    for (const f of this.fighters) if (f.state === 'inactive' && f.health > 0) this.transition(f, 'stance');
  }
  public deactivate(): void {
    for (const f of this.fighters) {
      this.transition(f, 'inactive'); f.moveX = f.moveZ = 0; f.combo = 0;
    }
    this.accumulator = 0;
  }
  /** Recovery is explicit and never silently re-enters a finished match. */
  public recover(id: string): boolean {
    const f = this.fighters.find(p => p.id === id);
    if (!f || f.state !== 'knockout' || this.tick < f.until) return false;
    this.transition(f, 'getting_up', R.getupTicks);
    return true;
  }
  public input(id: string, input: CombatInput): boolean {
    const f = this.fighters.find(p => p.id === id);
    const reject = () => { this.rejected++; return false; };
    if (!f || !input || !Number.isSafeInteger(input.sequence) || input.sequence < 0
      || input.sequence <= f.lastSequence || !Number.isSafeInteger(input.tick)
      || input.tick < this.tick - R.maxInputAgeTicks || input.tick > this.tick + R.maxFutureTicks
      || !actions.includes(input.action) || f.state === 'inactive') return reject();
    // Consume even a state-invalid request: it cannot be replayed later when recovery ends.
    f.lastSequence = input.sequence;
    if ([input.x, input.z, input.yaw].some(v => v !== undefined && !Number.isFinite(v))) return reject();
    if (input.action === 'move') {
      if (!ready(f) && f.state !== 'blocking') return reject();
      const x = input.x ?? 0, z = input.z ?? 0, length = Math.max(1, Math.hypot(x, z));
      f.moveX = x / length; f.moveZ = z / length;
      if (input.yaw !== undefined) f.targetYaw = Math.atan2(Math.sin(input.yaw), Math.cos(input.yaw));
      f.lastInputTick = this.tick;
      return true;
    }
    if (input.action === 'release') {
      if (f.state !== 'blocking') return reject();
      this.transition(f, 'stance'); return true;
    }
    if (!ready(f) || this.tick < f.cooldownUntil) return reject();
    if (input.action === 'block') {
      if (f.stamina < 1) return reject();
      this.transition(f, 'blocking'); return true;
    }
    const cost = input.action === 'parry' ? R.parryCost : input.action === 'dodge' ? R.dodgeCost
      : ATTACKS[input.action as AttackKind].cost;
    if (f.stamina < cost) return reject();
    f.stamina -= cost; f.regenAt = this.tick + R.regenDelay;
    if (input.action === 'parry') {
      this.transition(f, 'parrying', R.parryTicks);
    } else if (input.action === 'dodge') {
      const x = input.x ?? -Math.sin(f.yaw), z = input.z ?? -Math.cos(f.yaw);
      const length = Math.hypot(x, z);
      f.dodgeX = length > 0.001 ? x / length : -Math.sin(f.yaw);
      f.dodgeZ = length > 0.001 ? z / length : -Math.cos(f.yaw);
      this.transition(f, 'dodging', R.dodgeTicks);
      this.pendingEvents.push({ tick: this.tick, kind: 'dodge', actor: id });
    } else {
      const kind = input.action as AttackKind;
      // Light -> light -> heavy, timing-earned startup reduction, never extra damage.
      f.combo = this.tick <= f.comboUntil && f.lastAttack === 'light'
        && ((f.combo === 1 && kind === 'light') || (f.combo === 2 && kind === 'heavy')) ? f.combo + 1 : 1;
      f.lastAttack = kind; f.attack = kind; f.attackSerial++; f.hitIds.clear();
      this.transition(f, 'startup', ATTACKS[kind].startup - (f.combo > 1 ? 2 : 0));
      this.pendingEvents.push({ tick: this.tick, kind: 'attack', actor: id, attack: kind });
    }
    return true;
  }
  public hitVolume(f: Fighter): { from: Position; to: Position; radius: number } | null {
    if (!f.attack) return null;
    const a = ATTACKS[f.attack];
    const from = { x: f.position.x, y: f.position.y + a.height, z: f.position.z };
    return { from, to: { x: from.x + Math.sin(f.yaw) * a.reach, y: from.y,
      z: from.z + Math.cos(f.yaw) * a.reach }, radius: a.radius };
  }
  public canHit(a: Fighter, b: Fighter): boolean {
    if (a === b || a.state !== 'active' || !a.attack || a.hitIds.has(b.id)
      || ['inactive', 'knockout', 'getting_up'].includes(b.state)
      || !this.inside(a.position) || !this.inside(b.position) || facing(a, b) < 0.55) return false;
    const age = this.tick - b.since;
    if (b.state === 'dodging' && age >= R.dodgeInvulnerableStart && age < R.dodgeInvulnerableEnd) return false;
    const v = this.hitVolume(a)!;
    if (v.from.y < b.position.y + R.bodyMinY || v.from.y > b.position.y + R.bodyMaxY) return false;
    const dx = v.to.x - v.from.x, dz = v.to.z - v.from.z;
    const t = Math.max(0, Math.min(1, ((b.position.x - v.from.x) * dx + (b.position.z - v.from.z) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(b.position.x - v.from.x - dx * t, b.position.z - v.from.z - dz * t) > v.radius + R.bodyRadius) return false;
    return this.geometry.clearStrike(v.from, { x: b.position.x, y: v.from.y, z: b.position.z }, a.id, b.id);
  }
  private advanceFighter(f: Fighter): void {
    if (f.state === 'inactive' || f.state === 'knockout') return;
    if (this.tick >= f.until) {
      if (f.state === 'startup' && f.attack) this.transition(f, 'active', ATTACKS[f.attack].active);
      else if (f.state === 'active' && f.attack) this.transition(f, 'recovery', ATTACKS[f.attack].recovery);
      else if (f.state === 'recovery') {
        f.cooldownUntil = this.tick + (f.attack ? ATTACKS[f.attack].cooldown : 0);
        f.comboUntil = this.tick + R.comboWindow;
        this.transition(f, 'stance');
      } else if (f.state === 'parrying') this.transition(f, 'recovery', R.parryRecovery);
      else if (f.state === 'dodging' || f.state === 'stagger') this.transition(f, 'stance');
      else if (f.state === 'getting_up') {
        f.health = R.maxHealth; f.stamina = R.maxStamina; f.combo = 0;
        this.transition(f, 'inactive');
        this.events.push({ tick: this.tick, kind: 'recover', actor: f.id });
      }
    }
    if (f.state === 'blocking') {
      f.stamina = Math.max(0, f.stamina - R.blockDrainPerTick);
      f.regenAt = this.tick + R.regenDelay;
      if (f.stamina === 0) this.transition(f, 'stagger', R.staggerTicks);
    } else if (ready(f) && this.tick >= f.regenAt) f.stamina = Math.min(R.maxStamina, f.stamina + R.regenPerTick);
    if (f.state === 'dodging' || ready(f) || f.state === 'blocking') {
      // Turn once per simulation tick, never once per input packet. Attacks lock facing.
      if (ready(f) || f.state === 'blocking') {
        const delta = Math.atan2(Math.sin(f.targetYaw - f.yaw), Math.cos(f.targetYaw - f.yaw));
        f.yaw += Math.max(-R.turnSpeed * COMBAT_STEP, Math.min(R.turnSpeed * COMBAT_STEP, delta));
        f.yaw = Math.atan2(Math.sin(f.yaw), Math.cos(f.yaw));
      }
      const dodge = f.state === 'dodging';
      const speed = dodge ? R.dodgeSpeed : R.walkSpeed * (f.state === 'blocking' ? 0.4 : 1);
      if (this.tick - f.lastInputTick > 12) f.moveX = f.moveZ = 0;
      const x = dodge ? f.dodgeX : f.moveX, z = dodge ? f.dodgeZ : f.moveZ;
      const desired = { x: f.position.x + x * speed * COMBAT_STEP, y: f.position.y,
        z: f.position.z + z * speed * COMBAT_STEP };
      const moved = this.geometry.move(f.id, f.position, desired);
      const other = this.fighters.find(p => p !== f)!;
      if (this.inside(moved) && Math.hypot(moved.x - f.position.x, moved.z - f.position.z) <= speed * COMBAT_STEP + 0.001
        && Math.hypot(moved.x - other.position.x, moved.z - other.position.z) >= R.bodyRadius * 2) f.position = { ...moved };
    }
  }
  public step(): void {
    this.tick++;
    // Callers consume events once per step. Hard cap also bounds unconsumed input events.
    this.events = this.pendingEvents;
    this.pendingEvents = [];
    for (const f of this.fighters) this.advanceFighter(f);
    // Capture both contacts/defenses BEFORE applying reactions: simultaneous strikes trade fairly.
    const contacts = this.fighters.flatMap((a, i) => {
      const b = this.fighters[1 - i];
      return this.canHit(a, b) ? [{ a, b, kind: a.attack!, defense: b.state, front: facing(b, a) >= 0.25 }] : [];
    });
    const reactions = new Map<Fighter, number>();
    for (const { a, b, kind, defense, front } of contacts) {
      a.hitIds.add(b.id);
      const spec = ATTACKS[kind];
      let event: CombatEvent['kind'] = 'hit';
      if (front && defense === 'parrying') {
        reactions.set(a, Math.max(reactions.get(a) ?? 0, R.staggerTicks)); event = 'parry';
      } else if (front && defense === 'blocking' && b.stamina >= spec.guardCost) {
        b.stamina -= spec.guardCost; event = 'block';
      } else {
        if (front && defense === 'blocking') b.stamina = 0;
        b.health = Math.max(0, b.health - spec.damage);
        reactions.set(b, Math.max(reactions.get(b) ?? 0, spec.stagger));
      }
      b.regenAt = this.tick + R.regenDelay;
      this.events.push({ tick: this.tick, kind: event, actor: a.id, target: b.id, attack: kind });
    }
    for (const [f, duration] of reactions) {
      f.combo = 0;
      if (f.health === 0) {
        this.transition(f, 'knockout', R.knockoutTicks);
        this.events.push({ tick: this.tick, kind: 'knockout', actor: f.id });
      } else this.transition(f, 'stagger', duration);
    }
  }
  /** Host clock adapter: bounded catch-up, no variable-delta gameplay. Pause by not calling. */
  public advance(seconds: number, beforeStep?: () => void, afterStep?: () => void): number {
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    this.droppedSeconds += Math.max(0, seconds - 0.25);
    this.accumulator += Math.min(seconds, 0.25);
    let steps = 0;
    while (this.accumulator + 1e-10 >= COMBAT_STEP && steps < 15) {
      beforeStep?.(); this.step(); afterStep?.(); this.accumulator -= COMBAT_STEP; steps++;
    }
    return steps;
  }
}

export const isAttacking = attacking;
