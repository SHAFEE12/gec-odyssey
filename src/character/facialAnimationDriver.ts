import * as THREE from 'three';

export type FacialEmotion =
  | 'neutral'
  | 'warm'
  | 'tense'
  | 'guarded'
  | 'angry'
  | 'shocked'
  | 'vulnerable'
  | 'determined';

export interface FacialDriverInput {
  emotion: FacialEmotion;
  isSpeaking: boolean;
  lookAtWorldPos: THREE.Vector3 | null;
  blinkingEnabled?: boolean;
}

export interface FacialCapabilities {
  hasMorphTargets: boolean;
  hasBlink: boolean;
  hasEyeLookMorphs: boolean;
  hasEyeBones: boolean;
  hasJawMorph: boolean;
  hasVisemes: boolean;
  morphMeshCount: number;
  totalTargets: number;
}

export interface VoiceLipSyncSample {
  active: boolean;
  amplitude: number; // 0..1 overall energy
  openness: number; // 0..1 jaw/mouth open
  rounded: number; // 0..1 low-mid vowel rounding (O/U)
  spread: number; // 0..1 higher-formant vowel spread (E/I)
}

interface MorphBinding {
  influences: number[];
  indices: Record<string, number>;
}

const EMOTION_MORPH_PRESETS: Record<FacialEmotion, Record<string, number>> = {
  neutral: {},
  warm: {
    mouthSmileLeft: 0.34,
    mouthSmileRight: 0.34,
    cheekSquintLeft: 0.22,
    cheekSquintRight: 0.22,
    browInnerUp: 0.08,
  },
  tense: {
    browDownLeft: 0.32,
    browDownRight: 0.32,
    eyeSquintLeft: 0.18,
    eyeSquintRight: 0.18,
    mouthFrownLeft: 0.16,
    mouthFrownRight: 0.16,
  },
  guarded: {
    browDownLeft: 0.24,
    browDownRight: 0.24,
    eyeSquintLeft: 0.22,
    eyeSquintRight: 0.22,
    mouthPressLeft: 0.22,
    mouthPressRight: 0.22,
  },
  angry: {
    browDownLeft: 0.62,
    browDownRight: 0.62,
    noseSneerLeft: 0.22,
    noseSneerRight: 0.22,
    mouthFrownLeft: 0.34,
    mouthFrownRight: 0.34,
    jawForward: 0.18,
  },
  shocked: {
    browInnerUp: 0.62,
    browOuterUpLeft: 0.55,
    browOuterUpRight: 0.55,
    eyeWideLeft: 0.52,
    eyeWideRight: 0.52,
    jawOpen: 0.18,
  },
  vulnerable: {
    browInnerUp: 0.45,
    mouthFrownLeft: 0.26,
    mouthFrownRight: 0.26,
    eyeSquintLeft: 0.14,
    eyeSquintRight: 0.14,
  },
  determined: {
    browDownLeft: 0.38,
    browDownRight: 0.38,
    eyeSquintLeft: 0.24,
    eyeSquintRight: 0.24,
    jawForward: 0.12,
    mouthPressLeft: 0.18,
    mouthPressRight: 0.18,
  },
};

const ALL_DRIVEN_MORPHS = [
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyesClosed',
  'eyeLookInLeft',
  'eyeLookInRight',
  'eyeLookOutLeft',
  'eyeLookOutRight',
  'eyeLookUpLeft',
  'eyeLookUpRight',
  'eyeLookDownLeft',
  'eyeLookDownRight',
  'browDownLeft',
  'browDownRight',
  'browInnerUp',
  'browOuterUpLeft',
  'browOuterUpRight',
  'eyeSquintLeft',
  'eyeSquintRight',
  'eyeWideLeft',
  'eyeWideRight',
  'cheekSquintLeft',
  'cheekSquintRight',
  'noseSneerLeft',
  'noseSneerRight',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthFrownLeft',
  'mouthFrownRight',
  'mouthPressLeft',
  'mouthPressRight',
  'jawOpen',
  'jawForward',
  'mouthOpen',
  'viseme_sil',
  'viseme_aa',
  'viseme_E',
  'viseme_O',
  'viseme_PP',
] as const;

export function createDefaultFacialInput(): FacialDriverInput {
  return {
    emotion: 'neutral',
    isSpeaking: false,
    lookAtWorldPos: null,
    blinkingEnabled: true,
  };
}

/**
 * Inspects a cloned GLB scene graph for morph targets and eye bone controls.
 */
export function inspectFacialCapabilities(root: THREE.Object3D): FacialCapabilities {
  const names = new Set<string>();
  let morphMeshCount = 0;
  let totalTargets = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      const keys = Object.keys(mesh.morphTargetDictionary);
      if (keys.length > 0) {
        morphMeshCount += 1;
        totalTargets += keys.length;
        for (const k of keys) names.add(k);
      }
    }
  });

  const hasEyeBones = Boolean(root.getObjectByName('LeftEye') && root.getObjectByName('RightEye'));

  return {
    hasMorphTargets: morphMeshCount > 0,
    hasBlink: names.has('eyeBlinkLeft') && names.has('eyeBlinkRight'),
    hasEyeLookMorphs: names.has('eyeLookInLeft') && names.has('eyeLookOutLeft'),
    hasEyeBones,
    hasJawMorph: names.has('jawOpen') || names.has('mouthOpen'),
    hasVisemes: names.has('viseme_aa') && names.has('viseme_O'),
    morphMeshCount,
    totalTargets,
  };
}

/**
 * Drives natural blinking, emotional expressions, eye look-at contact, and voice-over lip-sync
 * on dynamic Avaturn GLBs without touching static-face NPCs.
 */
export class FacialAnimationController {
  public readonly capabilities: FacialCapabilities;
  private readonly root: THREE.Object3D;
  private readonly bindings: MorphBinding[] = [];
  private readonly headNode: THREE.Object3D | null;
  private readonly leftEye: THREE.Object3D | null;
  private readonly rightEye: THREE.Object3D | null;
  private readonly leftEyeRestQuat = new THREE.Quaternion();
  private readonly rightEyeRestQuat = new THREE.Quaternion();

  private readonly currentWeights: Record<string, number> = {};
  private readonly targetWeights: Record<string, number> = {};

  private blinkTimer = 1.6 + Math.random() * 2.4;
  private blinkPhase = -1; // -1 = open, 0..1 = blink curve
  private speechClock = 0;
  private disposed = false;

  // Pre-allocated scratch math objects (zero per-frame GC allocations)
  private readonly headWorldPos = new THREE.Vector3();
  private readonly headWorldQuat = new THREE.Quaternion();
  private readonly invHeadQuat = new THREE.Quaternion();
  private readonly lookDirLocal = new THREE.Vector3();
  private readonly eyeEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  private readonly eyeDeltaQuat = new THREE.Quaternion();

  constructor(root: THREE.Object3D) {
    this.root = root;
    this.capabilities = inspectFacialCapabilities(root);
    this.headNode = root.getObjectByName('Head') ?? null;
    this.leftEye = root.getObjectByName('LeftEye') ?? null;
    this.rightEye = root.getObjectByName('RightEye') ?? null;

    if (this.leftEye) this.leftEyeRestQuat.copy(this.leftEye.quaternion);
    if (this.rightEye) this.rightEyeRestQuat.copy(this.rightEye.quaternion);

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return;
      const indices: Record<string, number> = {};
      for (const name of ALL_DRIVEN_MORPHS) {
        const idx = mesh.morphTargetDictionary[name];
        if (typeof idx === 'number') {
          indices[name] = idx;
        }
      }
      if (Object.keys(indices).length > 0) {
        this.bindings.push({
          influences: mesh.morphTargetInfluences,
          indices,
        });
      }
    });

    for (const key of ALL_DRIVEN_MORPHS) {
      this.currentWeights[key] = 0;
      this.targetWeights[key] = 0;
    }
  }

  public update(
    dt: number,
    input: FacialDriverInput,
    voiceSample?: VoiceLipSyncSample
  ): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    if (!this.capabilities.hasMorphTargets && !this.capabilities.hasEyeBones) return;

    const clampedDt = Math.min(dt, 0.05);

    // 1. Reset target morph weights
    for (const key of ALL_DRIVEN_MORPHS) {
      this.targetWeights[key] = 0;
    }

    // 2. Emotional expression layer
    const preset = EMOTION_MORPH_PRESETS[input.emotion] ?? EMOTION_MORPH_PRESETS.neutral;
    for (const [k, v] of Object.entries(preset)) {
      this.targetWeights[k] = v;
    }

    // 3. Natural blinking layer (~3-5s cadence, 140ms close+open)
    if (input.blinkingEnabled !== false && this.capabilities.hasBlink) {
      if (this.blinkPhase < 0) {
        this.blinkTimer -= clampedDt;
        if (this.blinkTimer <= 0) {
          this.blinkPhase = 0;
          this.blinkTimer = 2.6 + Math.random() * 2.8;
        }
      } else {
        this.blinkPhase += clampedDt / 0.14;
        if (this.blinkPhase >= 1) {
          this.blinkPhase = -1;
        } else {
          const blinkVal = Math.sin(this.blinkPhase * Math.PI);
          this.targetWeights.eyeBlinkLeft = Math.max(this.targetWeights.eyeBlinkLeft, blinkVal);
          this.targetWeights.eyeBlinkRight = Math.max(this.targetWeights.eyeBlinkRight, blinkVal);
          this.targetWeights.eyesClosed = Math.max(this.targetWeights.eyesClosed, blinkVal * 0.45);
        }
      }
    }

    // 4. Eye contact / gaze tracking (bones + subtle eyelid/eyeLook morphs)
    let gazeYaw = 0;
    let gazePitch = 0;
    if (input.lookAtWorldPos && this.headNode) {
      this.headNode.getWorldPosition(this.headWorldPos);
      this.headNode.getWorldQuaternion(this.headWorldQuat);
      this.invHeadQuat.copy(this.headWorldQuat).invert();
      this.lookDirLocal
        .copy(input.lookAtWorldPos)
        .sub(this.headWorldPos)
        .applyQuaternion(this.invHeadQuat);
      const horiz = Math.hypot(this.lookDirLocal.x, this.lookDirLocal.z) || 1;
      gazeYaw = THREE.MathUtils.clamp(Math.atan2(this.lookDirLocal.x, this.lookDirLocal.z), -0.38, 0.38);
      gazePitch = THREE.MathUtils.clamp(Math.atan2(this.lookDirLocal.y, horiz), -0.24, 0.24);
    }

    if (this.capabilities.hasEyeBones && this.leftEye && this.rightEye) {
      this.eyeEuler.set(-gazePitch * 0.85, gazeYaw * 0.85, 0, 'XYZ');
      this.eyeDeltaQuat.setFromEuler(this.eyeEuler);
      this.leftEye.quaternion.copy(this.leftEyeRestQuat).multiply(this.eyeDeltaQuat);
      this.rightEye.quaternion.copy(this.rightEyeRestQuat).multiply(this.eyeDeltaQuat);
    }

    if (this.capabilities.hasEyeLookMorphs) {
      const lookNormX = THREE.MathUtils.clamp(gazeYaw / 0.38, -1, 1);
      const lookNormY = THREE.MathUtils.clamp(gazePitch / 0.24, -1, 1);
      if (lookNormX > 0.02) {
        this.targetWeights.eyeLookInRight = lookNormX * 0.45;
        this.targetWeights.eyeLookOutLeft = lookNormX * 0.45;
      } else if (lookNormX < -0.02) {
        this.targetWeights.eyeLookInLeft = -lookNormX * 0.45;
        this.targetWeights.eyeLookOutRight = -lookNormX * 0.45;
      }
      if (lookNormY > 0.02) {
        this.targetWeights.eyeLookUpLeft = lookNormY * 0.35;
        this.targetWeights.eyeLookUpRight = lookNormY * 0.35;
      } else if (lookNormY < -0.02) {
        this.targetWeights.eyeLookDownLeft = -lookNormY * 0.35;
        this.targetWeights.eyeLookDownRight = -lookNormY * 0.35;
      }
    }

    // 5. Voice-over lip synchronization (real Web Audio envelope or cadence fallback while speaking)
    if (voiceSample?.active) {
      const amp = THREE.MathUtils.clamp(voiceSample.amplitude, 0, 1);
      const open = THREE.MathUtils.clamp(voiceSample.openness, 0, 1);
      const round = THREE.MathUtils.clamp(voiceSample.rounded, 0, 1);
      const spread = THREE.MathUtils.clamp(voiceSample.spread, 0, 1);
      this.targetWeights.jawOpen = Math.max(this.targetWeights.jawOpen, open * 0.62);
      this.targetWeights.mouthOpen = Math.max(this.targetWeights.mouthOpen, open * 0.55);
      this.targetWeights.viseme_aa = open * 0.65;
      this.targetWeights.viseme_O = round * amp * 0.55;
      this.targetWeights.viseme_E = spread * amp * 0.45;
      this.targetWeights.viseme_PP = amp < 0.08 ? 0.35 : 0;
    } else if (input.isSpeaking) {
      // Gentle syllable cadence when voice audio file is not yet attached (subtitled mode)
      this.speechClock += clampedDt;
      const pulse =
        Math.max(0, Math.sin(this.speechClock * 11.5)) *
        (0.45 + 0.55 * Math.abs(Math.sin(this.speechClock * 3.7)));
      this.targetWeights.jawOpen = Math.max(this.targetWeights.jawOpen, pulse * 0.28);
      this.targetWeights.viseme_aa = pulse * 0.32;
      this.targetWeights.viseme_E = (1 - pulse) * 0.16;
    } else {
      this.speechClock = 0;
      this.targetWeights.viseme_sil = 0.2;
    }

    // 6. Smoothly blend and apply to all facial morph meshes
    const blend = 1 - Math.exp(-18 * clampedDt);
    const fastBlend = 1 - Math.exp(-32 * clampedDt);
    for (const key of ALL_DRIVEN_MORPHS) {
      const isFast =
        key.startsWith('eyeBlink') ||
        key === 'eyesClosed' ||
        key === 'jawOpen' ||
        key === 'mouthOpen' ||
        key.startsWith('viseme_');
      const alpha = isFast ? fastBlend : blend;
      this.currentWeights[key] = THREE.MathUtils.lerp(
        this.currentWeights[key],
        this.targetWeights[key],
        alpha
      );
    }

    for (let i = 0; i < this.bindings.length; i++) {
      const b = this.bindings[i];
      for (const [name, idx] of Object.entries(b.indices)) {
        b.influences[idx] = THREE.MathUtils.clamp(this.currentWeights[name] ?? 0, 0, 1);
      }
    }
  }

  public resetToNeutral(): void {
    if (this.disposed) return;
    if (!this.capabilities.hasMorphTargets && !this.capabilities.hasEyeBones) return;
    for (const key of ALL_DRIVEN_MORPHS) {
      this.currentWeights[key] = 0;
      this.targetWeights[key] = 0;
    }
    for (let i = 0; i < this.bindings.length; i++) {
      const b = this.bindings[i];
      for (const idx of Object.values(b.indices)) {
        b.influences[idx] = 0;
      }
    }
    if (this.leftEye) this.leftEye.quaternion.copy(this.leftEyeRestQuat);
    if (this.rightEye) this.rightEye.quaternion.copy(this.rightEyeRestQuat);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const b of this.bindings) {
      for (const idx of Object.values(b.indices)) {
        b.influences[idx] = 0;
      }
    }
    this.bindings.length = 0;
    if (this.leftEye) this.leftEye.quaternion.copy(this.leftEyeRestQuat);
    if (this.rightEye) this.rightEye.quaternion.copy(this.rightEyeRestQuat);
    void this.root;
  }
}
