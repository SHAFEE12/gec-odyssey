import { Bone, Object3D, Quaternion } from 'three';
import type { Fighter } from '../../shared/combat/engine';
import { ATTACKS } from '../../shared/combat/config';

interface Take {
  name: string;
  duration: number;
  count: number;
  tracks: Record<string, number[]>;
}

let files: Record<string, Take[]> = {};
try {
  // Literal import.meta.glob required for Vite static bundling; Node test runner falls back cleanly
  files = import.meta.glob<Take[]>('./combat-preview.json', { eager: true, import: 'default' });
} catch {
  files = {};
}
export const clips = new Map<string, Take>(Object.values(files).flat().map((t) => [t.name, t]));
export function populateCombatClips(takes: readonly Take[]): void {
  for (const t of takes) clips.set(t.name, t);
}

export function motion(f: Fighter): string {
  if (f.attack) return f.attack;
  const dodge = f.state === 'dodging';
  if (dodge || (f.state === 'stance' && Math.hypot(f.moveX, f.moveZ) > 0.1)) {
    const x = dodge ? f.dodgeX : f.moveX;
    const z = dodge ? f.dodgeZ : f.moveZ;
    const forward = x * Math.sin(f.yaw) + z * Math.cos(f.yaw);
    const right = -x * Math.cos(f.yaw) + z * Math.sin(f.yaw);
    if (Math.abs(right) > Math.abs(forward)) return (dodge ? 'dodge_' : 'strafe_') + (right > 0 ? 'right' : 'left');
    return (dodge ? 'dodge_' : '') + (forward > 0 ? 'forward' : 'backward');
  }
  switch (f.state) {
    case 'blocking':
      return 'block';
    case 'parrying':
      return 'parry';
    case 'stagger':
      return f.until - f.since <= 14 ? 'hit' : 'stagger';
    case 'getting_up':
      return 'getup';
    case 'knockout':
      return 'knockout';
    default:
      return 'stance';
  }
}

/**
 * Aligns attack animations to simulation phases so peak limb extension lands
 * cleanly inside `active` ticks instead of lagging behind or landing early.
 */
export function sampleTime(f: Fighter, tick: number, take: Take): number {
  const age = Math.max(0, tick - f.since);
  if (f.attack) {
    const spec = ATTACKS[f.attack];
    const start = Math.max(1, spec.startup - (f.combo > 1 ? 2 : 0));
    if (f.state === 'startup') {
      return Math.min(0.38, (age / start) * 0.38);
    }
    if (f.state === 'active') {
      return Math.min(0.56, 0.38 + (age / Math.max(1, spec.active)) * 0.18);
    }
    return Math.min(1, 0.56 + (age / Math.max(1, spec.recovery)) * 0.44);
  }
  if (f.state === 'stance' || f.state === 'blocking') {
    return (age / 60 / Math.max(0.1, take.duration)) % 1;
  }
  if (f.state === 'knockout') {
    return Math.min(1, age / Math.max(1, 60 * Math.min(1.6, take.duration)));
  }
  return Math.min(1, age / Math.max(1, f.until - f.since));
}

/**
 * Blends imported FBX combat clips (`stance`, `light`, `heavy`, `kick`, `block`,
 * `dodge_backward`, `hit`, `stagger`, `knockout`, `victory`, `defeat`) and falls
 * back smoothly into `computeCombatPose` procedural motions for strafing, walking,
 * parrying, side-dodges, and getup without overwriting procedural bones with stale frames.
 */
export function playback() {
  const nodes = new Map<string, Object3D>();
  const previous = new Map<string, Quaternion>();
  const a = new Quaternion();
  const b = new Quaternion();
  const targetQuat = new Quaternion();
  let last = '';
  let blend = 0;
  let height = 0;

  return (root: Object3D, f: Fighter, tick: number, dt: number) => {
    if (!clips.size) return;
    if (!nodes.size) {
      root.traverse((n) => {
        if ((n as Bone).isBone) nodes.set(n.name, n);
      });
    }
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const name = motion(f);
    const take = clips.get(name);
    if (last !== name) {
      blend = 0;
      last = name;
    }
    blend = Math.min(1, blend + clampedDt * 16);
    const frame = take ? sampleTime(f, tick, take) * take.count : 0;
    const i = Math.min(take?.count ?? 0, Math.floor(frame));
    const j = Math.min(i + 1, take?.count ?? 0);
    const alpha = frame - i;

    for (const [key, node] of nodes) {
      if (!previous.has(key)) previous.set(key, node.quaternion.clone());
      const prev = previous.get(key)!;
      const values = take?.tracks[key];
      if (values) {
        targetQuat.copy(a.fromArray(values, i * 4).slerp(b.fromArray(values, j * 4), alpha));
      } else {
        // Preserve procedural pose computed before `afterPose` and blend into it cleanly
        targetQuat.copy(node.quaternion);
      }
      node.quaternion.copy(prev).slerp(targetQuat, blend);
      prev.copy(node.quaternion);

      if (key === 'Hips') {
        const h = take?.tracks.height;
        const targetY = h ? h[i] + alpha * (h[j] - h[i]) : node.position.y;
        const safeY = Math.max(0.06, targetY);
        height = height > 0 ? height + (safeY - height) * blend : safeY;
        node.position.y = height;
      }
    }
  };
}
