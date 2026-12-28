/** All durations are integer ticks of the shared 60 Hz simulation. */
export const COMBAT_HZ = 60;
export const COMBAT_STEP = 1 / COMBAT_HZ;
export type AttackKind = 'light' | 'heavy' | 'kick';
export interface AttackSpec {
  startup: number; active: number; recovery: number; cooldown: number;
  cost: number; damage: number; guardCost: number; stagger: number;
  reach: number; radius: number; height: number;
}
export const ATTACKS: Readonly<Record<AttackKind, Readonly<AttackSpec>>> = {
  light: { startup: 9, active: 5, recovery: 17, cooldown: 4, cost: 12, damage: 9,
    guardCost: 10, stagger: 12, reach: 1.05, radius: 0.18, height: 1.3 },
  heavy: { startup: 24, active: 6, recovery: 28, cooldown: 8, cost: 25, damage: 20,
    guardCost: 24, stagger: 24, reach: 1.15, radius: 0.2, height: 1.25 },
  kick: { startup: 19, active: 7, recovery: 26, cooldown: 7, cost: 22, damage: 16,
    guardCost: 18, stagger: 19, reach: 1.55, radius: 0.22, height: 0.9 },
};
export const COMBAT_RULES = {
  maxHealth: 100, maxStamina: 100, regenPerTick: 0.24, regenDelay: 36,
  blockDrainPerTick: 0.12, parryCost: 10, parryTicks: 8, parryRecovery: 19,
  dodgeCost: 18, dodgeTicks: 24, dodgeInvulnerableStart: 4, dodgeInvulnerableEnd: 13,
  staggerTicks: 24, knockoutTicks: 180, getupTicks: 90,
  walkSpeed: 2.4, dodgeSpeed: 3.8, turnSpeed: 4.8, bodyRadius: 0.28, bodyMinY: 0.55, bodyMaxY: 1.65,
  comboWindow: 16, maxInputAgeTicks: 12, maxFutureTicks: 2,
} as const;
/** Gates must remain false until the verification record in docs/M6_COMBAT.md is satisfied. */
export const COMBAT_RELEASE = { solo: false, multiplayer: false, teams: false } as const;
