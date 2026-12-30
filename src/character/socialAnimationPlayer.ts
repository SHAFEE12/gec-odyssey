import { Bone, Object3D, Quaternion } from 'three';

export interface SocialTake {
  name: string;
  category: 'conversation' | 'seated' | 'emotional' | 'phone' | 'locomotion';
  loop: boolean;
  duration: number;
  count: number;
  tracks: Record<string, number[]>;
}

export interface SocialPlaybackOptions {
  /** 'upper_body' preserves AvatarPoseSolver hips & legs (essential for seated bench & walking). */
  mask?: 'full_body' | 'upper_body';
  /** Maximum blend weight in [0..1] (e.g. driven by dialogue gesture envelope). */
  maxWeight?: number;
  /** Playback speed multiplier (default 1.0). */
  playbackRate?: number;
  /** Phase offset in seconds so two characters never animate in lockstep. */
  timeOffsetSec?: number;
  /** Override clip looping flag if needed. */
  loop?: boolean;
  /** Crossfade speed in weight/sec (default 5.5 -> ~180ms smooth blend). */
  fadeSpeed?: number;
  /** Optional multiplier [0..1] on Neck/Head clip weights so gaze tracking never fights extreme clip head tilts. */
  headWeightScale?: number;
}

export const UPPER_BODY_BONE_NAMES = new Set<string>([
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'LeftHandThumb1',
  'LeftHandThumb2',
  'LeftHandThumb3',
  'LeftHandIndex1',
  'LeftHandIndex2',
  'LeftHandIndex3',
  'LeftHandMiddle1',
  'LeftHandMiddle2',
  'LeftHandMiddle3',
  'LeftHandRing1',
  'LeftHandRing2',
  'LeftHandRing3',
  'LeftHandPinky1',
  'LeftHandPinky2',
  'LeftHandPinky3',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'RightHandThumb1',
  'RightHandThumb2',
  'RightHandThumb3',
  'RightHandIndex1',
  'RightHandIndex2',
  'RightHandIndex3',
  'RightHandMiddle1',
  'RightHandMiddle2',
  'RightHandMiddle3',
  'RightHandRing1',
  'RightHandRing2',
  'RightHandRing3',
  'RightHandPinky1',
  'RightHandPinky2',
  'RightHandPinky3',
]);

export const socialClips = new Map<string, SocialTake>();

let loadPromise: Promise<void> | null = null;
export function ensureSocialClipsLoaded(): Promise<void> {
  if (socialClips.size > 0) return Promise.resolve();
  if (loadPromise) return loadPromise;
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
  return loadPromise;
}

/**
 * Reusable layered bone-track playback adapter for seated, conversational, emotional, and phone clips.
 * Features:
 * - Preloadable clip cache (`ensureSocialClipsLoaded`)
 * - Upper-body bone masking so bench-calibrated hips/legs & player locomotion never fight clips
 * - Smooth crossfade between clips & clean fade-out to rest pose without snapping
 * - Per-character time offset & gesture-envelope `maxWeight` modulation
 */
export function createSocialAnimationPlayer() {
  const nodes = new Map<string, Object3D>();
  const sampledCurr = new Map<string, Quaternion>();
  const sampledPrev = new Map<string, Quaternion>();
  const a = new Quaternion();
  const b = new Quaternion();
  const tmpPrev = new Quaternion();

  let activeClip = '';
  let activeTime = 0;
  let activeWeight = 0;
  let activeMask: 'full_body' | 'upper_body' = 'upper_body';

  let prevTake: SocialTake | null = null;
  let prevTime = 0;
  let prevWeight = 0;
  let prevMask: 'full_body' | 'upper_body' = 'upper_body';

  const sampleTakeInto = (
    take: SocialTake,
    tSec: number,
    outMap: Map<string, Quaternion>,
    mask: 'full_body' | 'upper_body',
    loopOverride?: boolean
  ) => {
    const shouldLoop = loopOverride ?? take.loop;
    const dur = Math.max(0.01, take.duration);
    const norm = shouldLoop
      ? (((tSec % dur) + dur) % dur) / dur
      : Math.min(1, Math.max(0, tSec / dur));
    const frame = norm * take.count;
    const i = Math.min(take.count, Math.floor(frame));
    const j = Math.min(i + 1, take.count);
    const alpha = frame - i;

    for (const [key] of nodes) {
      if (mask === 'upper_body' && !UPPER_BODY_BONE_NAMES.has(key)) continue;
      const values = take.tracks[key];
      if (!values) continue;
      let dst = outMap.get(key);
      if (!dst) {
        dst = new Quaternion();
        outMap.set(key, dst);
      }
      a.fromArray(values, i * 4);
      b.fromArray(values, j * 4);
      dst.copy(a).slerp(b, alpha);
    }
  };

  return (
    root: Object3D,
    clipName: string | null,
    dt: number,
    opts?: SocialPlaybackOptions
  ): void => {
    if (clipName && !socialClips.size) {
      void ensureSocialClipsLoaded();
      return;
    }
    if (!socialClips.size) return;

    if (!nodes.size) {
      root.traverse((n) => {
        if ((n as Bone).isBone) nodes.set(n.name, n);
      });
    }

    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const fadeSpeed = opts?.fadeSpeed ?? 5.5;
    const mask = opts?.mask ?? 'upper_body';
    const rate = opts?.playbackRate ?? 1.0;
    const offset = opts?.timeOffsetSec ?? 0;
    const requestedMaxWeight = Math.min(1, Math.max(0, opts?.maxWeight ?? 1.0));
    const headWeightScale = Math.min(1, Math.max(0, opts?.headWeightScale ?? 1.0));
    const take = clipName ? socialClips.get(clipName) ?? null : null;

    if (take && activeClip !== take.name) {
      // Shift current clip smoothly into crossfade-out slot instead of snapping to zero
      if (activeClip && activeWeight > 0.02) {
        prevTake = socialClips.get(activeClip) ?? null;
        prevTime = activeTime;
        prevWeight = activeWeight;
        prevMask = activeMask;
      }
      activeClip = take.name;
      activeMask = mask;
      activeTime = offset;
      activeWeight = 0;
    } else if (!take && activeClip) {
      if (activeWeight > 0.02) {
        prevTake = socialClips.get(activeClip) ?? null;
        prevTime = activeTime;
        prevWeight = activeWeight;
        prevMask = activeMask;
      }
      activeClip = '';
      activeWeight = 0;
    } else if (take) {
      activeMask = mask;
    }

    if (take) {
      activeTime += clampedDt * rate;
      if (activeWeight < requestedMaxWeight) {
        activeWeight = Math.min(requestedMaxWeight, activeWeight + clampedDt * fadeSpeed);
      } else {
        activeWeight = Math.max(requestedMaxWeight, activeWeight - clampedDt * fadeSpeed);
      }
      sampleTakeInto(take, activeTime, sampledCurr, mask, opts?.loop);
    }

    if (prevTake && prevWeight > 0.001) {
      prevTime += clampedDt * rate;
      prevWeight = Math.max(0, prevWeight - clampedDt * fadeSpeed);
      sampleTakeInto(prevTake, prevTime, sampledPrev, prevMask);
    } else {
      prevTake = null;
      prevWeight = 0;
    }

    if (activeWeight <= 0.001 && prevWeight <= 0.001) {
      return;
    }

    for (const [key, node] of nodes) {
      const isHeadOrNeck = key === 'Head' || key === 'Neck';
      const wScale = isHeadOrNeck ? headWeightScale : 1.0;
      const wCurr = activeWeight * wScale;
      const wPrev = prevWeight * wScale;
      const hasCurr = Boolean(take) && wCurr > 0.001 && (mask === 'full_body' || UPPER_BODY_BONE_NAMES.has(key)) && sampledCurr.has(key);
      const hasPrev = Boolean(prevTake) && wPrev > 0.001 && (prevMask === 'full_body' || UPPER_BODY_BONE_NAMES.has(key)) && sampledPrev.has(key);

      if (hasCurr && hasPrev) {
        const total = wCurr + wPrev;
        const blendT = total > 0.001 ? wCurr / total : 1;
        tmpPrev.copy(sampledPrev.get(key)!).slerp(sampledCurr.get(key)!, blendT);
        node.quaternion.slerp(tmpPrev, Math.min(1, total));
      } else if (hasCurr) {
        node.quaternion.slerp(sampledCurr.get(key)!, wCurr);
      } else if (hasPrev) {
        node.quaternion.slerp(sampledPrev.get(key)!, wPrev);
      }
    }
  };
}
