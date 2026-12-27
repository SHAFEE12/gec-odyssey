import * as THREE from 'three';
import { CharacterPose } from './characterTypes';

export interface BoneEntry {
  bone: THREE.Object3D;
  restLocalQuat: THREE.Quaternion;
  restModelQuat: THREE.Quaternion;
  parentStaticModelQuat: THREE.Quaternion;
  parentKey: string | null;
  restPos: THREE.Vector3;
  liveModelQuat: THREE.Quaternion;
}

export interface AvatarBoneRig {
  bones: Record<string, BoneEntry>;
  order: string[];
}

export interface PoseScratch {
  euler: THREE.Euler;
  deltaQuat: THREE.Quaternion;
  invParentQuat: THREE.Quaternion;
}

export function createPoseScratch(): PoseScratch {
  return {
    euler: new THREE.Euler(0, 0, 0, 'XYZ'),
    deltaQuat: new THREE.Quaternion(),
    invParentQuat: new THREE.Quaternion(),
  };
}

const BONE_ORDER = [
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'LeftToeBase',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
  'RightToeBase',
] as const;

const PARENT_OF: Record<string, string | undefined> = {
  Spine: 'Hips',
  Spine1: 'Spine',
  Spine2: 'Spine1',
  Neck: 'Spine2',
  Head: 'Neck',
  LeftShoulder: 'Spine2',
  LeftArm: 'LeftShoulder',
  LeftForeArm: 'LeftArm',
  RightShoulder: 'Spine2',
  RightArm: 'RightShoulder',
  RightForeArm: 'RightArm',
  LeftUpLeg: 'Hips',
  LeftLeg: 'LeftUpLeg',
  LeftFoot: 'LeftLeg',
  LeftToeBase: 'LeftFoot',
  RightUpLeg: 'Hips',
  RightLeg: 'RightUpLeg',
  RightFoot: 'RightLeg',
  RightToeBase: 'RightFoot',
};

function getModelSpaceQuat(node: THREE.Object3D, root: THREE.Object3D): THREE.Quaternion {
  const chain: THREE.Object3D[] = [];
  let cur: THREE.Object3D | null = node;
  while (cur && cur !== root) {
    chain.push(cur);
    cur = cur.parent;
  }
  const q = new THREE.Quaternion();
  for (let i = chain.length - 1; i >= 0; i--) {
    q.multiply(chain[i].quaternion);
  }
  return q;
}

/**
 * Captures strictly cloned-root-relative rest transforms so bone posing never depends
 * on parent yaw, vehicle tilt, or scene mount timing.
 */
export function buildAvatarBoneRig(cloned: THREE.Object3D): AvatarBoneRig {
  const bones: Record<string, BoneEntry> = {};
  const order: string[] = [];

  for (const name of BONE_ORDER) {
    const bone = cloned.getObjectByName(name);
    if (!bone || !bone.parent) continue;
    const pName = PARENT_OF[name];
    const parentKey = pName && bones[pName] ? pName : null;
    bones[name] = {
      bone,
      restLocalQuat: bone.quaternion.clone(),
      restModelQuat: getModelSpaceQuat(bone, cloned),
      parentStaticModelQuat: getModelSpaceQuat(bone.parent, cloned),
      parentKey,
      restPos: bone.position.clone(),
      liveModelQuat: new THREE.Quaternion(),
    };
    order.push(name);
  }

  return { bones, order };
}

function setBoneModelDelta(
  rig: AvatarBoneRig,
  key: string,
  rx: number,
  ry: number,
  rz: number,
  scratch: PoseScratch,
  order: THREE.EulerOrder = 'XYZ'
): void {
  const entry = rig.bones[key];
  if (!entry) return;
  const parentLive = entry.parentKey
    ? rig.bones[entry.parentKey].liveModelQuat
    : entry.parentStaticModelQuat;
  scratch.euler.set(rx, ry, rz, order);
  scratch.deltaQuat.setFromEuler(scratch.euler);
  entry.liveModelQuat.copy(scratch.deltaQuat).multiply(entry.restModelQuat);
  scratch.invParentQuat.copy(parentLive).invert();
  entry.bone.quaternion.copy(scratch.invParentQuat).multiply(entry.liveModelQuat);
}

/**
 * Applies a CharacterPose in strict parent-to-child hierarchical order using
 * natural human biomechanics (torso/pelvis counter-twist, knee/ankle gait, arm swing).
 */
export function applyCharacterPoseToBoneRig(
  rig: AvatarBoneRig,
  p: CharacterPose,
  scratch: PoseScratch
): void {
  const hipYaw = p.hipYaw ?? 0;
  const hipSwayX = p.hipSwayX ?? 0;
  const torsoYaw = p.torsoYaw ?? 0;
  const torsoRoll = p.torsoRoll ?? 0;
  const headPitch = p.headPitch ?? 0;
  const headYaw = p.headYaw ?? 0;
  const leftElbow = p.leftElbowX ?? -0.18;
  const rightElbow = p.rightElbowX ?? -0.18;
  const leftFoot = p.leftFootX ?? 0;
  const rightFoot = p.rightFootX ?? 0;

  if (rig.bones.Hips) {
    const restPos = rig.bones.Hips.restPos;
    rig.bones.Hips.bone.position.set(restPos.x + hipSwayX, restPos.y + p.bodyY, restPos.z);
  }
  setBoneModelDelta(rig, 'Hips', 0, hipYaw, torsoRoll * 0.35, scratch);

  // Spine distributes forward lean and upper-body counter-twist naturally
  setBoneModelDelta(rig, 'Spine', p.torsoPitch * 0.36, hipYaw * 0.35 + torsoYaw * 0.25, torsoRoll * 0.25, scratch);
  setBoneModelDelta(rig, 'Spine1', p.torsoPitch * 0.70, torsoYaw * 0.65, torsoRoll * 0.55, scratch);
  setBoneModelDelta(rig, 'Spine2', p.torsoPitch * 1.0, torsoYaw, torsoRoll, scratch);

  // Neck and head stabilize gaze forward regardless of torso lean
  setBoneModelDelta(rig, 'Neck', p.torsoPitch * 0.6 + headPitch * 0.45, torsoYaw * 0.5 + headYaw * 0.4, 0, scratch);
  setBoneModelDelta(rig, 'Head', p.torsoPitch * 0.28 + headPitch, torsoYaw * 0.2 + headYaw, 0, scratch);

  // Natural relaxed shoulder drop (raises slightly during forward arm swing)
  setBoneModelDelta(
    rig,
    'LeftShoulder',
    p.torsoPitch * 0.25,
    torsoYaw * 0.85,
    -0.07 + torsoRoll * 0.5,
    scratch
  );
  setBoneModelDelta(
    rig,
    'RightShoulder',
    p.torsoPitch * 0.25,
    torsoYaw * 0.85,
    0.07 + torsoRoll * 0.5,
    scratch
  );

  // Arms lowered from T-pose first (Rz ~ +-1.47 rad in XYZ order -> ~6 deg beside hips), then swung in X
  const leftArmDrop = -1.47 + p.leftArmZ;
  const rightArmDrop = 1.47 + p.rightArmZ;
  setBoneModelDelta(rig, 'LeftArm', p.leftArmX, torsoYaw * 0.45 + 0.04, leftArmDrop, scratch, 'XYZ');
  setBoneModelDelta(rig, 'RightArm', p.rightArmX, torsoYaw * 0.45 - 0.04, rightArmDrop, scratch, 'XYZ');

  setBoneModelDelta(
    rig,
    'LeftForeArm',
    p.leftArmX + leftElbow,
    torsoYaw * 0.5 + 0.1,
    leftArmDrop,
    scratch,
    'XYZ'
  );
  setBoneModelDelta(
    rig,
    'RightForeArm',
    p.rightArmX + rightElbow,
    torsoYaw * 0.5 - 0.1,
    rightArmDrop,
    scratch,
    'XYZ'
  );

  // Legs: gentle outward splay when seated/riding straddled vehicles (explicit override prevents pedal wobble)
  const leftStraddle =
    p.legStraddle !== undefined
      ? p.legStraddle
      : p.leftLegX < -0.42
        ? Math.min(0.22, (-0.42 - p.leftLegX) * 0.55)
        : 0;
  const rightStraddle =
    p.legStraddle !== undefined
      ? p.legStraddle
      : p.rightLegX < -0.42
        ? Math.min(0.22, (-0.42 - p.rightLegX) * 0.55)
        : 0;
  const leftHipZ = 0.02 + leftStraddle;
  const rightHipZ = -0.02 - rightStraddle;

  setBoneModelDelta(rig, 'LeftUpLeg', p.leftLegX, hipYaw, leftHipZ, scratch, 'XYZ');
  setBoneModelDelta(rig, 'RightUpLeg', p.rightLegX, hipYaw, rightHipZ, scratch, 'XYZ');

  // Knees flex strictly backward relative to thigh
  const leftShinX = p.leftLegX + Math.max(0, p.leftKneeX);
  const rightShinX = p.rightLegX + Math.max(0, p.rightKneeX);
  setBoneModelDelta(rig, 'LeftLeg', leftShinX, hipYaw, leftHipZ * 0.65, scratch, 'XYZ');
  setBoneModelDelta(rig, 'RightLeg', rightShinX, hipYaw, rightHipZ * 0.65, scratch, 'XYZ');

  // Ankles & toes align to ground/pedals cleanly in character space
  setBoneModelDelta(rig, 'LeftFoot', leftFoot, hipYaw, leftHipZ * 0.4, scratch, 'XYZ');
  setBoneModelDelta(rig, 'RightFoot', rightFoot, hipYaw, rightHipZ * 0.4, scratch, 'XYZ');
  setBoneModelDelta(rig, 'LeftToeBase', leftFoot * 0.35, hipYaw, leftHipZ * 0.3, scratch, 'XYZ');
  setBoneModelDelta(rig, 'RightToeBase', rightFoot * 0.35, hipYaw, rightHipZ * 0.3, scratch, 'XYZ');
}
