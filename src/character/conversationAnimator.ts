import * as THREE from 'three';
import { CharacterPose } from './characterTypes';
import { FacialEmotion } from './facialAnimationDriver';

export type ConversationBehaviorState =
  | 'seated_idle'
  | 'seated_talking'
  | 'seated_laughing'
  | 'standing_idle'
  | 'standing_talking_calm'
  | 'standing_talking_emotional'
  | 'listening_nod'
  | 'angry_gesture'
  | 'concerned_reaction'
  | 'laughing'
  | 'waving'
  | 'female_walk'
  | 'male_walk';

export interface ConversationClipMappingEntry {
  behavior: ConversationBehaviorState;
  originalFbxFilename: string | null;
  importedClipId: string | null;
  fallbackMode: string;
  mask: 'upper_body' | 'full_body';
  scenesUsed: string[];
  connectedToRuntime: boolean;
  notes: string;
}

/**
 * Explicit runtime mapping and audit of conversational FBX animations vs procedural layers.
 */
export const CONVERSATION_ANIMATION_MAPPING: readonly ConversationClipMappingEntry[] = [
  {
    behavior: 'seated_talking',
    originalFbxFilename: 'Sitting Talking.fbx',
    importedClipId: 'sit_talking',
    fallbackMode: 'Upper-body mask + bench-calibrated seated pelvis/legs',
    mask: 'upper_body',
    scenesUsed: ['cin_s01_pond_opening'],
    connectedToRuntime: true,
    notes: 'Upper-body masked so Mixamo chair height never overrides pond bench thigh/foot alignment.',
  },
  {
    behavior: 'seated_laughing',
    originalFbxFilename: 'Sitting Laughing.fbx',
    importedClipId: 'sit_laughing',
    fallbackMode: 'Upper-body mask + bench-calibrated seated pelvis/legs',
    mask: 'upper_body',
    scenesUsed: ['cin_s01_pond_opening'],
    connectedToRuntime: true,
    notes: 'Used for warm seated chuckle beats between phrases.',
  },
  {
    behavior: 'seated_idle',
    originalFbxFilename: null,
    importedClipId: null,
    fallbackMode: 'Procedural relaxed seated breathing + lap hand rest + gentle posture shift',
    mask: 'upper_body',
    scenesUsed: ['cin_s01_pond_opening'],
    connectedToRuntime: true,
    notes: 'No dedicated Sitting Idle.fbx in combat-source; handled via computeScaledSitPose + breathing.',
  },
  {
    behavior: 'standing_talking_calm',
    originalFbxFilename: 'Telling A Secret.fbx',
    importedClipId: 'social_telling_secret',
    fallbackMode: 'Calm upper-body gesture envelope (maxWeight 0.65) + resting hand pauses',
    mask: 'upper_body',
    scenesUsed: ['cin_s01_pond_opening', 'dlg_s05_associates', 'cin_s06_s07_courtyard', 'dlg_s09_rescue'],
    connectedToRuntime: true,
    notes: 'No standalone Standing Talking.fbx on disk; Telling A Secret.fbx (0.65 weight) provides natural calm hand/torso phrasing.',
  },
  {
    behavior: 'standing_talking_emotional',
    originalFbxFilename: 'Standing Arguing.fbx',
    importedClipId: 'social_arguing',
    fallbackMode: 'Upper-body masked expressive confrontation',
    mask: 'upper_body',
    scenesUsed: ['cin_s06_s07_courtyard', 'dlg_s05_associates'],
    connectedToRuntime: true,
    notes: 'Used for defensive/heated Vikram and confrontation dialogue.',
  },
  {
    behavior: 'listening_nod',
    originalFbxFilename: 'Agreeing.fbx',
    importedClipId: 'social_agreeing',
    fallbackMode: 'Phased Agreeing overlay (0.35-0.55 weight) + procedural attentive head nod',
    mask: 'upper_body',
    scenesUsed: ['cin_s01_pond_opening', 'cin_s06_s07_courtyard', 'dlg_s09_rescue'],
    connectedToRuntime: true,
    notes: 'Provides attentive listening nods without continuous exaggeration.',
  },
  {
    behavior: 'angry_gesture',
    originalFbxFilename: 'Angry Point.fbx',
    importedClipId: 'emo_angry_point',
    fallbackMode: 'Non-looping emphatic point -> crossfades to social_arguing',
    mask: 'upper_body',
    scenesUsed: ['cin_s06_s07_courtyard'],
    connectedToRuntime: true,
    notes: 'Triggered on angry confrontation accusations and Vikram pre-combat challenge.',
  },
  {
    behavior: 'concerned_reaction',
    originalFbxFilename: 'Reacting.fbx / Sad Idle.fbx',
    importedClipId: 'emo_reacting',
    fallbackMode: 'emo_reacting on shocked/vulnerable beats -> emo_sad_idle',
    mask: 'upper_body',
    scenesUsed: ['cin_s06_s07_courtyard', 'dlg_s09_rescue'],
    connectedToRuntime: true,
    notes: 'Used for Sana/Saleem shock & concern reactions.',
  },
  {
    behavior: 'laughing',
    originalFbxFilename: 'Laughing.fbx',
    importedClipId: 'social_laughing',
    fallbackMode: 'Upper-body masked standing laugh',
    mask: 'upper_body',
    scenesUsed: ['cin_s06_s07_courtyard'],
    connectedToRuntime: true,
    notes: 'Used when Riya arrives laughing in the courtyard betrayal reveal.',
  },
  {
    behavior: 'waving',
    originalFbxFilename: 'Waving.fbx',
    importedClipId: 'social_waving',
    fallbackMode: 'Upper-body wave on Pond greeting',
    mask: 'upper_body',
    scenesUsed: ['cin_s01_pond_opening'],
    connectedToRuntime: true,
    notes: 'Played by Riya upon arriving at the pond bench.',
  },
  {
    behavior: 'standing_idle',
    originalFbxFilename: null,
    importedClipId: null,
    fallbackMode: 'Procedural weight-shift idle + relaxed arms + subtle breath',
    mask: 'upper_body',
    scenesUsed: ['cin_s01_pond_opening', 'cin_s06_s07_courtyard'],
    connectedToRuntime: true,
    notes: 'Preserves grounded foot placement during interactive movement and idle pauses.',
  },
  {
    behavior: 'female_walk',
    originalFbxFilename: 'Female Start Walking.fbx',
    importedClipId: 'loco_female_start_walk',
    fallbackMode: 'Starts with Female Start Walking (full-body) then blends to Walking loop on long strides',
    mask: 'full_body',
    scenesUsed: ['cin_s01_pond_opening', 'ch1_s09_rescue', 'player_female_locomotion'],
    connectedToRuntime: true,
    notes: 'Used for Sana, Riya, and any female player avatar when walking.',
  },
  {
    behavior: 'male_walk',
    originalFbxFilename: 'Walking.fbx',
    importedClipId: 'loco_walking',
    fallbackMode: 'Looped Walking clip synced over locomotion stride',
    mask: 'full_body',
    scenesUsed: ['cin_s01_pond_opening', 'cin_s06_s07_courtyard', 'player_male_locomotion'],
    connectedToRuntime: true,
    notes: 'Used for Saleem and male avatars/NPCs when walking.',
  },
];

export interface ConversationActPlan {
  clipName: string | null;
  mask: 'upper_body' | 'full_body';
  maxWeight: number;
  playbackRate: number;
  timeOffsetSec: number;
  nodAmount: number;
  isListening: boolean;
  loop?: boolean;
}

/**
 * Selects gender-specific FBX walk clip (`Female Start Walking.fbx` vs `Walking.fbx`).
 * Female characters launch cleanly with `loco_female_start_walk` and smoothly crossfade
 * into `loco_walking` if a continuous walk exceeds the 1.82s start-walk phrase.
 */
export function resolveWalkClipPlan(
  gender: 'male' | 'female' | undefined,
  walkElapsedSec: number,
  timeOffsetSec = 0
): ConversationActPlan {
  if (gender === 'female') {
    if (walkElapsedSec < 1.82) {
      return {
        clipName: 'loco_female_start_walk',
        mask: 'full_body',
        maxWeight: 0.92,
        playbackRate: 1.0,
        timeOffsetSec: 0,
        nodAmount: 0,
        isListening: false,
        loop: false,
      };
    }
    return {
      clipName: 'loco_walking',
      mask: 'full_body',
      maxWeight: 0.85,
      playbackRate: 0.96,
      timeOffsetSec: 0,
      nodAmount: 0,
      isListening: false,
      loop: true,
    };
  }
  return {
    clipName: 'loco_walking',
    mask: 'full_body',
    maxWeight: 0.9,
    playbackRate: 1.0,
    timeOffsetSec,
    nodAmount: 0,
    isListening: false,
    loop: true,
  };
}

export function estimateDialogueDurationSec(text: string | undefined): number {
  const len = text ? text.trim().length : 0;
  return THREE.MathUtils.clamp(1.8 + len * 0.055, 2.2, 6.2);
}

/**
 * Deterministic per-character seed offset so multiple actors never move in mirrored unison.
 */
export function getCharacterTimeOffset(characterId: string): number {
  let h = 0;
  for (let i = 0; i < characterId.length; i++) {
    h = (h * 31 + characterId.charCodeAt(i)) | 0;
  }
  return (Math.abs(h) % 97) * 0.13;
}

/**
 * Resolves the layered FBX clip and natural gesture envelope for a character in dialogue.
 * Schedules active gesture phrasing and relaxed resting pauses synced to text duration.
 */
export function resolveConversationActPlan(params: {
  characterId: string;
  gender?: 'male' | 'female';
  isSeated: boolean;
  isSpeaking: boolean;
  isWalking: boolean;
  walkElapsedSec?: number;
  isTransitioningSitStand: boolean;
  emotion: FacialEmotion;
  explicitClip?: string | null;
  lineElapsedSec: number;
  lineText?: string;
  idleTimeSec: number;
}): ConversationActPlan {
  const offset = getCharacterTimeOffset(params.characterId);
  if (params.isTransitioningSitStand) {
    return {
      clipName: null,
      mask: 'upper_body',
      maxWeight: 0,
      playbackRate: 1.0,
      timeOffsetSec: offset,
      nodAmount: 0,
      isListening: false,
    };
  }
  if (params.isWalking) {
    if (params.explicitClip) {
      return {
        clipName: params.explicitClip,
        mask: 'upper_body',
        maxWeight: 0.85,
        playbackRate: 1.0,
        timeOffsetSec: offset,
        nodAmount: 0,
        isListening: false,
      };
    }
    return resolveWalkClipPlan(params.gender, params.walkElapsedSec ?? 0, offset);
  }

  if (params.explicitClip !== undefined && params.explicitClip !== null) {
    return {
      clipName: params.explicitClip,
      mask: 'upper_body',
      maxWeight: params.isSeated ? 0.78 : 0.88,
      playbackRate: 1.0,
      timeOffsetSec: offset,
      nodAmount: 0,
      isListening: false,
    };
  }

  const lineDur = estimateDialogueDurationSec(params.lineText);
  const t = params.lineElapsedSec;

  if (params.isSeated) {
    if (params.isSpeaking) {
      // Phased gesture burst -> relaxed hand return -> gentle emphasis
      const phase = (t % 3.8) / 3.8;
      const inPause = phase > 0.74 || t > lineDur;
      const gestureWeight = inPause ? 0.22 : 0.62;
      const clip = params.emotion === 'warm' && phase > 0.52 && phase < 0.72
        ? 'sit_laughing'
        : 'sit_talking';
      return {
        clipName: clip,
        mask: 'upper_body',
        maxWeight: clip === 'sit_laughing' ? Math.min(gestureWeight, 0.44) : gestureWeight,
        playbackRate: 0.9,
        timeOffsetSec: offset,
        nodAmount: 0,
        isListening: false,
      };
    }

    // Seated listener: calm rest with occasional subtle nodding beats every ~4.2s
    const listenCycle = ((params.idleTimeSec + offset) % 4.2) / 4.2;
    const isNodBeat = listenCycle > 0.62 && listenCycle < 0.86;
    const nodWave = isNodBeat ? Math.sin(((listenCycle - 0.62) / 0.24) * Math.PI * 2) : 0;
    return {
      clipName: isNodBeat ? 'social_agreeing' : null,
      mask: 'upper_body',
      maxWeight: isNodBeat ? 0.26 : 0,
      playbackRate: 0.88,
      timeOffsetSec: offset,
      nodAmount: nodWave * 0.04,
      isListening: true,
    };
  }

  // Standing / Interactive conversation
  if (params.isSpeaking) {
    const phase = (t % 3.6) / 3.6;
    const inRestBeat = phase > 0.78 || t > lineDur + 0.4;

    let clipName = 'social_telling_secret';
    let maxWeight = inRestBeat ? 0.24 : 0.68;
    let playbackRate = 0.92;

    if (params.emotion === 'angry') {
      clipName = t < 2.2 ? 'emo_angry_point' : 'social_arguing';
      maxWeight = inRestBeat ? 0.38 : 0.9;
      playbackRate = 1.0;
    } else if (params.emotion === 'guarded' || params.emotion === 'tense' || params.emotion === 'determined') {
      clipName = 'social_arguing';
      maxWeight = inRestBeat ? 0.28 : 0.76;
      playbackRate = 0.95;
    } else if (params.emotion === 'shocked') {
      clipName = t < 2.8 ? 'emo_reacting' : 'social_telling_secret';
      maxWeight = inRestBeat ? 0.3 : 0.82;
      playbackRate = 1.0;
    } else if (params.emotion === 'vulnerable') {
      clipName = 'emo_sad_idle';
      maxWeight = 0.68;
      playbackRate = 0.9;
    } else if (params.emotion === 'warm') {
      clipName = phase < 0.45 ? 'social_agreeing' : 'social_telling_secret';
      maxWeight = inRestBeat ? 0.22 : 0.64;
      playbackRate = 0.92;
    }

    return {
      clipName,
      mask: 'upper_body',
      maxWeight,
      playbackRate,
      timeOffsetSec: offset,
      nodAmount: 0,
      isListening: false,
    };
  }

  // Standing listener: react visibly to heated moments, otherwise calm listening with subtle nods
  if (params.emotion === 'shocked') {
    return {
      clipName: 'emo_reacting',
      mask: 'upper_body',
      maxWeight: 0.65,
      playbackRate: 0.95,
      timeOffsetSec: offset,
      nodAmount: 0,
      isListening: true,
    };
  }
  if (params.emotion === 'vulnerable') {
    return {
      clipName: 'emo_sad_idle',
      mask: 'upper_body',
      maxWeight: 0.55,
      playbackRate: 0.9,
      timeOffsetSec: offset,
      nodAmount: 0,
      isListening: true,
    };
  }
  if (params.emotion === 'guarded' || params.emotion === 'angry') {
    // Subtle defensive crossing/weight tension via restrained arguing lower blend
    const swayCycle = ((params.idleTimeSec + offset) % 5.0) / 5.0;
    return {
      clipName: swayCycle > 0.55 ? 'social_arguing' : null,
      mask: 'upper_body',
      maxWeight: swayCycle > 0.55 ? 0.24 : 0,
      playbackRate: 0.82,
      timeOffsetSec: offset,
      nodAmount: 0,
      isListening: true,
    };
  }

  const listenCycle = ((params.idleTimeSec + offset) % 4.6) / 4.6;
  const isNodBeat = listenCycle > 0.66 && listenCycle < 0.88;
  const nodWave = isNodBeat ? Math.sin(((listenCycle - 0.66) / 0.22) * Math.PI * 2) : 0;
  return {
    clipName: isNodBeat ? 'social_agreeing' : null,
    mask: 'upper_body',
    maxWeight: isNodBeat ? 0.36 : 0,
    playbackRate: 0.88,
    timeOffsetSec: offset,
    nodAmount: nodWave * 0.05,
    isListening: true,
  };
}

/**
 * Adds restrained breathing, posture shifts, and listening nod deltas onto CharacterPose.
 */
export function applyConversationPoseEnhancements(
  pose: CharacterPose,
  plan: ConversationActPlan,
  idleTimeSec: number,
  seedOffset: number,
  emotion: FacialEmotion
): void {
  const t = idleTimeSec + seedOffset;
  const breath = Math.sin(t * 1.85);
  pose.torsoPitch += breath * 0.012;
  pose.torsoRoll = (pose.torsoRoll ?? 0) + Math.sin(t * 0.72) * 0.016;
  pose.headPitch = (pose.headPitch ?? 0) + plan.nodAmount + breath * 0.008;

  if (emotion === 'angry' || emotion === 'determined') {
    pose.torsoPitch += 0.025;
  } else if (emotion === 'vulnerable') {
    pose.torsoPitch += 0.035;
    pose.headPitch = (pose.headPitch ?? 0) + 0.06;
  }
}

const UPPER_LOOK_BONES = ['Spine1', 'Spine2', 'Neck', 'Head'] as const;

export interface GazeTrackerResult {
  /** Desired root turn angle (radians) when target sits behind >55 deg so neck never over-twists */
  recommendedBodyTurnRad: number;
  localTargetYawRad: number;
}

/**
 * Pre-allocated post-clip skeletal gaze tracker.
 * Runs AFTER base pose and FBX clip playback so Neck, Head, and upper Spine smoothly track
 * dialogue partners or a moving player within anatomical joint limits.
 */
export function createGazeTracker() {
  let currentYaw = 0;
  let currentPitch = 0;
  let cachedRoot: THREE.Object3D | null = null;
  const boneMap = new Map<string, THREE.Object3D>();
  const targetLocal = new THREE.Vector3();
  const rootWorldQuat = new THREE.Quaternion();
  const rootWorldPos = new THREE.Quaternion();
  const rootPosVec = new THREE.Vector3();
  const invRootQuat = new THREE.Quaternion();
  const deltaEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const deltaQuat = new THREE.Quaternion();
  const modelQuat = new THREE.Quaternion();
  const parentModelQuat = new THREE.Quaternion();
  const invParentModelQuat = new THREE.Quaternion();
  const fingerEuler = new THREE.Euler(0.18, 0, 0, 'XYZ');
  const fingerQuat = new THREE.Quaternion().setFromEuler(fingerEuler);
  const fingers: THREE.Object3D[] = [];
  const spineBaseChain: THREE.Object3D[] = [];

  const ensureBones = (root: THREE.Object3D) => {
    if (cachedRoot === root && boneMap.size > 0) return;
    cachedRoot = root;
    boneMap.clear();
    fingers.length = 0;
    spineBaseChain.length = 0;
    for (const name of UPPER_LOOK_BONES) {
      const b = root.getObjectByName(name);
      if (b) boneMap.set(name, b);
    }
    const spine1 = boneMap.get('Spine1');
    if (spine1) {
      let cur: THREE.Object3D | null = spine1.parent;
      while (cur && cur !== root) {
        spineBaseChain.push(cur);
        cur = cur.parent;
      }
      spineBaseChain.reverse();
    }
    root.traverse((o) => {
      if (
        (o as THREE.Bone).isBone &&
        /(Index|Middle|Ring|Pinky)(1|2)$/.test(o.name)
      ) {
        fingers.push(o);
      }
    });
  };

  return (
    root: THREE.Object3D,
    lookAtWorldPos: THREE.Vector3 | null,
    dt: number,
    options?: {
      seated?: boolean;
      relaxFingersWeight?: number;
      maxHeadYaw?: number;
    }
  ): GazeTrackerResult => {
    ensureBones(root);
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const damp = 1 - Math.exp(-7.5 * clampedDt);

    let desiredYaw = 0;
    let desiredPitch = 0;
    let rawYaw = 0;

    if (lookAtWorldPos) {
      root.getWorldPosition(rootPosVec);
      root.getWorldQuaternion(rootWorldQuat);
      invRootQuat.copy(rootWorldQuat).invert();

      const eyeY = options?.seated ? 1.42 : 1.56;
      targetLocal
        .set(
          lookAtWorldPos.x - rootPosVec.x,
          lookAtWorldPos.y - (rootPosVec.y + eyeY),
          lookAtWorldPos.z - rootPosVec.z
        )
        .applyQuaternion(invRootQuat);

      const horiz = Math.max(0.25, Math.hypot(targetLocal.x, targetLocal.z));
      rawYaw = Math.atan2(targetLocal.x, targetLocal.z);
      const maxTotalYaw = options?.maxHeadYaw ?? (options?.seated ? 0.68 : 0.92);
      desiredYaw = THREE.MathUtils.clamp(rawYaw, -maxTotalYaw, maxTotalYaw);
      const minPitch = options?.seated ? -0.12 : -0.28;
      const maxPitch = options?.seated ? 0.14 : 0.28;
      desiredPitch = THREE.MathUtils.clamp(-Math.atan2(targetLocal.y, horiz), minPitch, maxPitch);
    }
    void rootWorldPos;

    currentYaw = THREE.MathUtils.lerp(currentYaw, desiredYaw, damp);
    currentPitch = THREE.MathUtils.lerp(currentPitch, desiredPitch, damp);

    if (Math.abs(currentYaw) > 0.002 || Math.abs(currentPitch) > 0.002) {
      // Accumulate true character-root-space parent quaternion down Armature -> Hips -> Spine
      parentModelQuat.identity();
      for (let i = 0; i < spineBaseChain.length; i++) {
        parentModelQuat.multiply(spineBaseChain[i].quaternion);
      }

      const weights: ReadonlyArray<[string, number, number]> = options?.seated
        ? [
            ['Spine1', 0.14, 0.08],
            ['Spine2', 0.24, 0.12],
            ['Neck', 0.28, 0.32],
            ['Head', 0.34, 0.44],
          ]
        : [
            ['Spine1', 0.12, 0.06],
            ['Spine2', 0.2, 0.12],
            ['Neck', 0.28, 0.32],
            ['Head', 0.4, 0.46],
          ];

      let accumYaw = 0;
      let accumPitch = 0;
      for (const [bName, yW, pW] of weights) {
        const bone = boneMap.get(bName);
        if (!bone) continue;
        // Pre-pose model orientation of this bone under the already-rotated parent
        modelQuat.copy(parentModelQuat).multiply(bone.quaternion);
        // Apply incremental root-space look rotation for this bone segment only
        const segYaw = currentYaw * yW;
        const segPitch = currentPitch * pW;
        accumYaw += segYaw;
        accumPitch += segPitch;
        void accumYaw;
        void accumPitch;
        deltaEuler.set(segPitch, segYaw, 0, 'YXZ');
        deltaQuat.setFromEuler(deltaEuler);
        modelQuat.premultiply(deltaQuat);
        invParentModelQuat.copy(parentModelQuat).invert();
        bone.quaternion.copy(invParentModelQuat).multiply(modelQuat);
        parentModelQuat.copy(modelQuat);
      }
    }

    // Soft natural resting curl on fingers when clip weight is low so hands never stick out flat
    const relaxW = options?.relaxFingersWeight ?? 0;
    if (relaxW > 0.05) {
      for (let i = 0; i < fingers.length; i++) {
        fingers[i].quaternion.slerp(fingerQuat, Math.min(0.45, relaxW * 0.38));
      }
    }

    const turnThreshold = options?.seated ? Math.PI : 0.96; // seated characters don't spin their whole bench body
    const recommendedBodyTurnRad =
      !options?.seated && Math.abs(rawYaw) > turnThreshold ? rawYaw : 0;

    return { recommendedBodyTurnRad, localTargetYawRad: rawYaw };
  };
}
