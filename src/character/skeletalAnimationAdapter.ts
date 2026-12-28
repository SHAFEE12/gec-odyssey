import * as THREE from 'three';
import { CharacterAnimationState } from './characterTypes';

export const ALL_CHARACTER_ANIM_STATES: readonly CharacterAnimationState[] = [
  'idle',
  'walk',
  'run',
  'sprint',
  'jump',
  'land',
  'sit',
  'ride_moto',
  'ride_bike',
  'drive_car',
  'badminton_idle',
  'badminton_swing',
] as const;

/**
 * Case-insensitive GLB animation clip aliases for each logical animation state.
 * Allows third-party / custom rigged GLB characters without hardcoding one rig's naming.
 */
export const CHARACTER_CLIP_ALIASES: Record<CharacterAnimationState, readonly string[]> = {
  idle: ['idle', 'standing', 'stand', 'breathe', 'idle_01'],
  walk: ['walk', 'walking', 'locomotion_walk', 'walk_forward'],
  run: ['run', 'running', 'jog', 'jogging'],
  sprint: ['sprint', 'sprinting', 'fast_run', 'dash'],
  jump: ['jump', 'jumping', 'air', 'fall', 'jump_loop'],
  land: ['land', 'landing', 'jump_land'],
  sit: ['sit', 'sitting', 'seated'],
  ride_moto: ['ride_moto', 'motorcycle', 'moto_ride', 'ride_motorcycle', 'bike_motor'],
  ride_moto_pillion: ['ride_moto_pillion', 'pillion', 'ride_moto', 'sit'],
  ride_bike: ['ride_bike', 'bicycle', 'cycling', 'pedal', 'ride_cycle'],
  drive_car: ['drive_car', 'driving', 'car_drive', 'drive'],
  badminton_idle: ['badminton_idle', 'sport_idle', 'ready_stance', 'combat_idle'],
  badminton_swing: ['badminton_swing', 'swing', 'racket_swing', 'smash', 'hit'],
};

/**
 * Graceful fallback chains when a rigged GLB omits specific clips.
 */
export const CHARACTER_CLIP_FALLBACKS: Record<
  CharacterAnimationState,
  readonly CharacterAnimationState[]
> = {
  idle: [],
  walk: ['idle'],
  run: ['walk', 'idle'],
  sprint: ['run', 'walk', 'idle'],
  jump: ['idle'],
  land: ['idle'],
  sit: ['idle'],
  ride_moto: ['sit', 'idle'],
  ride_moto_pillion: ['ride_moto', 'sit', 'idle'],
  ride_bike: ['ride_moto', 'sit', 'idle'],
  drive_car: ['sit', 'idle'],
  badminton_idle: ['idle'],
  badminton_swing: ['badminton_idle', 'idle'],
};

export interface ClipMappingResult {
  mapped: Partial<Record<CharacterAnimationState, string>>;
  missing: CharacterAnimationState[];
}

/**
 * Matches available GLB clip names to logical GEC-ODYSSEY animation states.
 */
export function mapAnimationClips(
  clipNames: readonly string[],
  customOverrides?: Partial<Record<CharacterAnimationState, string>>
): ClipMappingResult {
  const lowerToOriginal = new Map<string, string>();
  for (const name of clipNames) {
    if (typeof name === 'string' && name.trim().length > 0) {
      lowerToOriginal.set(name.toLowerCase().trim(), name);
    }
  }

  const mapped: Partial<Record<CharacterAnimationState, string>> = {};
  const missing: CharacterAnimationState[] = [];

  for (const state of ALL_CHARACTER_ANIM_STATES) {
    const override = customOverrides?.[state];
    if (override && lowerToOriginal.has(override.toLowerCase().trim())) {
      mapped[state] = lowerToOriginal.get(override.toLowerCase().trim())!;
      continue;
    }

    let found: string | undefined;
    for (const alias of CHARACTER_CLIP_ALIASES[state]) {
      const exact = lowerToOriginal.get(alias);
      if (exact) {
        found = exact;
        break;
      }
    }
    if (!found) {
      // Secondary substring match for prefixed Mixamo/Blender exports (e.g. "Armature|Walk")
      for (const alias of CHARACTER_CLIP_ALIASES[state]) {
        for (const [lower, orig] of lowerToOriginal.entries()) {
          if (lower.includes(alias)) {
            found = orig;
            break;
          }
        }
        if (found) break;
      }
    }

    if (found) {
      mapped[state] = found;
    } else {
      missing.push(state);
    }
  }

  return { mapped, missing };
}

/**
 * Resolves the best available clip name for `state`, falling back gracefully if absent.
 */
export function resolveClipWithFallback(
  state: CharacterAnimationState,
  mapped: Partial<Record<CharacterAnimationState, string>>
): { clipName: string | null; resolvedState: CharacterAnimationState | null; isFallback: boolean } {
  if (mapped[state]) {
    return { clipName: mapped[state]!, resolvedState: state, isFallback: false };
  }
  for (const fb of CHARACTER_CLIP_FALLBACKS[state]) {
    if (mapped[fb]) {
      return { clipName: mapped[fb]!, resolvedState: fb, isFallback: true };
    }
  }
  return { clipName: null, resolvedState: null, isFallback: true };
}

/**
 * Detects whether an imported GLB scene actually contains a valid skinned rig.
 */
export function hasRiggedSkeleton(root: THREE.Object3D): boolean {
  let found = false;
  root.traverse((obj) => {
    if (found) return;
    const maybeSkinned = obj as THREE.SkinnedMesh;
    if (maybeSkinned.isSkinnedMesh && maybeSkinned.skeleton && maybeSkinned.skeleton.bones.length > 0) {
      found = true;
    }
  });
  return found;
}

/**
 * Optional THREE.AnimationMixer controller for compatible rigged GLB character models.
 * Handles crossfading, playback speed scaling, missing-clip fallbacks, and clean disposal.
 */
export class SkeletalAnimationController {
  private readonly root: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly mapping: ClipMappingResult;
  private activeClipName: string | null = null;
  private activeState: CharacterAnimationState | null = null;
  private disposed = false;

  constructor(
    root: THREE.Object3D,
    clips: THREE.AnimationClip[],
    customOverrides?: Partial<Record<CharacterAnimationState, string>>
  ) {
    this.root = root;
    this.mixer = new THREE.AnimationMixer(root);
    this.mapping = mapAnimationClips(
      clips.map((c) => c.name),
      customOverrides
    );

    for (const clip of clips) {
      if (!clip || !clip.name) continue;
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
  }

  public getMapping(): ClipMappingResult {
    return this.mapping;
  }

  public hasAnyMappedClip(): boolean {
    return Object.keys(this.mapping.mapped).length > 0;
  }

  public setState(state: CharacterAnimationState, crossFadeSec = 0.18, timeScale = 1.0): void {
    if (this.disposed) return;
    const resolved = resolveClipWithFallback(state, this.mapping.mapped);
    if (!resolved.clipName) return;

    const nextAction = this.actions.get(resolved.clipName);
    if (!nextAction) return;

    nextAction.timeScale = Math.max(0.1, Math.min(2.5, timeScale));

    if (this.activeClipName === resolved.clipName) {
      this.activeState = state;
      return;
    }

    const prevAction = this.activeClipName ? this.actions.get(this.activeClipName) : null;
    nextAction.reset();
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, Math.max(0.02, crossFadeSec), true);
    }

    this.activeClipName = resolved.clipName;
    this.activeState = state;
  }

  public getActiveState(): CharacterAnimationState | null {
    return this.activeState;
  }

  public update(dt: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    this.mixer.update(Math.min(dt, 0.05));
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    this.actions.clear();
    this.activeClipName = null;
    this.activeState = null;
  }
}
