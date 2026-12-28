import { Fighter } from '../../shared/combat/engine';
import { CharacterPose } from '../character/characterTypes';
import { computeCharacterPose } from '../character/characterAnimator';

export const REQUIRED_COMBAT_CLIPS = ['stance', 'forward', 'backward', 'strafe_left', 'strafe_right',
  'light', 'heavy', 'kick', 'block', 'parry', 'dodge_forward', 'dodge_backward', 'dodge_left',
  'dodge_right', 'hit', 'stagger', 'knockout', 'getup', 'victory', 'defeat'] as const;
export type CombatClip = typeof REQUIRED_COMBAT_CLIPS[number];
/** Exact names only: never mistake an unrelated "hit"/"idle" clip for a certified combat asset. */
export function mapCombatClips(names: readonly string[]): { mapped: Partial<Record<CombatClip, string>>; missing: CombatClip[] } {
  const mapped: Partial<Record<CombatClip, string>> = {};
  for (const state of REQUIRED_COMBAT_CLIPS) {
    const name = names.find(n => n.toLowerCase() === `combat_${state}`);
    if (name) mapped[state] = name;
  }
  return { mapped, missing: REQUIRED_COMBAT_CLIPS.filter(state => !mapped[state]) };
}

/** Original procedural BLOCKOUT, not motion capture or final realistic animation.
 * Uses the existing rest-orientation-preserving avatarPoseSolver, and never moves gameplay bodies.
 */
export function computeCombatPose(f: Fighter, tick: number, out: CharacterPose): void {
  const time = tick / 60;
  computeCharacterPose('idle', time, out);
  if (f.state === 'inactive') return;
  const phase = Math.min(1, Math.max(0, (tick - f.since) / Math.max(1, f.until - f.since)));
  out.leftArmX = -0.85; out.rightArmX = -0.75;
  out.leftElbowX = -1.35; out.rightElbowX = -1.4;
  out.leftLegX = -0.15; out.rightLegX = 0.16;
  out.leftKneeX = 0.22; out.rightKneeX = 0.22; out.bodyY = -0.04;
  out.torsoYaw = -0.14; out.hipYaw = 0.08;
  if (f.state === 'stance' && Math.hypot(f.moveX, f.moveZ) > 0.1) {
    const stride = Math.sin(time * 9) * 0.22;
    out.leftLegX += stride; out.rightLegX -= stride;
    out.leftKneeX += Math.max(0, -stride); out.rightKneeX += Math.max(0, stride);
  }
  if (f.attack) {
    const reach = f.state === 'startup' ? phase * 0.22 : f.state === 'active' ? 1 : 1 - phase;
    out.torsoYaw = -0.14 + reach * (f.attack === 'heavy' ? 0.6 : 0.32);
    if (f.attack === 'kick') {
      out.rightLegX = -reach * 1.35; out.rightKneeX = 0.2 + (1 - reach) * 0.9;
      out.torsoPitch = -reach * 0.12; out.leftKneeX = 0.2;
    } else {
      out.rightArmX = -0.75 - reach * 0.8; out.rightElbowX = -1.4 + reach * 1.3;
    }
  }
  if (f.state === 'blocking' || f.state === 'parrying') {
    out.leftArmX = out.rightArmX = -1.25; out.leftElbowX = out.rightElbowX = -1.5;
  }
  if (f.state === 'dodging') { out.bodyY = -0.15; out.torsoPitch = 0.22; out.leftKneeX = out.rightKneeX = 0.4; }
  if (f.state === 'stagger') { out.torsoPitch = -0.2 * (1 - phase); out.headPitch = -0.15; }
  if (f.state === 'knockout' || f.state === 'getting_up') {
    const down = f.state === 'knockout' ? Math.min(1, phase * 5) : 1 - phase;
    out.bodyY = -0.68 * down; out.leftKneeX = out.rightKneeX = 1.35 * down;
    out.leftLegX = out.rightLegX = -0.6 * down; out.torsoPitch = 0.5 * down;
    out.leftArmX = out.rightArmX = -0.3;
  }
}
