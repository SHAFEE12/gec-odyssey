import { Bone, Object3D, Quaternion } from 'three';

export interface SocialTake {
  name: string;
  category: 'conversation' | 'seated' | 'emotional' | 'phone' | 'locomotion';
  loop: boolean;
  duration: number;
  count: number;
  tracks: Record<string, number[]>;
}

export const socialClips = new Map<string, SocialTake>();

let loadPromise: Promise<void> | null = null;
function ensureSocialClipsLoaded(): void {
  if (socialClips.size > 0 || loadPromise) return;
  loadPromise = import('./social-animations.json')
    .then((mod) => {
      const takes = (mod.default ?? mod) as SocialTake[];
      if (Array.isArray(takes)) {
        for (const t of takes) {
          if (t && t.name) socialClips.set(t.name, t);
        }
      }
    })
    .catch(() => {
      loadPromise = null;
    });
}

/**
 * Reusable bone-track playback adapter for social, seated, emotional, and phone clips.
 * Blends smoothly from AvatarPoseSolver when a clip is active and releases cleanly when null.
 */
export function createSocialAnimationPlayer() {
  const nodes = new Map<string, Object3D>();
  const previous = new Map<string, Quaternion>();
  const a = new Quaternion();
  const b = new Quaternion();
  let activeClip = '';
  let clipTime = 0;
  let weight = 0;

  return (root: Object3D, clipName: string | null, dt: number): void => {
    if (clipName && !socialClips.size) {
      ensureSocialClipsLoaded();
      return;
    }
    if (!socialClips.size) return;
    if (!nodes.size) {
      root.traverse((n) => {
        if ((n as Bone).isBone) nodes.set(n.name, n);
      });
    }

    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const take = clipName ? socialClips.get(clipName) ?? null : null;

    if (!take) {
      if (weight <= 0.001) return;
      weight = Math.max(0, weight - clampedDt * 8);
      for (const [key, node] of nodes) {
        const prev = previous.get(key);
        if (prev) {
          node.quaternion.slerp(prev, weight);
        }
      }
      return;
    }

    if (activeClip !== take.name) {
      activeClip = take.name;
      clipTime = 0;
      weight = 0;
    } else {
      clipTime += clampedDt;
    }

    weight = Math.min(1, weight + clampedDt * 10);
    const norm = take.loop
      ? (clipTime % take.duration) / Math.max(0.01, take.duration)
      : Math.min(1, clipTime / Math.max(0.01, take.duration));
    const frame = norm * take.count;
    const i = Math.floor(frame);
    const j = Math.min(i + 1, take.count);
    const alpha = frame - i;

    for (const [key, node] of nodes) {
      const values = take.tracks[key];
      if (!values) continue;
      if (!previous.has(key)) previous.set(key, node.quaternion.clone());
      const prev = previous.get(key)!;
      a.fromArray(values, i * 4).slerp(b.fromArray(values, j * 4), alpha);
      node.quaternion.slerp(a, weight);
      prev.copy(node.quaternion);
    }
  };
}
