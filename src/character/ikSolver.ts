import * as THREE from 'three';

/**
 * Canonical humanoid skeleton joint names supported across all GEC Odyssey
 * avatars (Avaturn 52-joint & 54-joint male/female rigs).
 */
export interface HumanoidLimbChain {
  upper: THREE.Object3D;
  lower: THREE.Object3D;
  end: THREE.Object3D;
  tip?: THREE.Object3D;
  upperLength: number;
  lowerLength: number;
  endToTipLength: number;
}

export interface FingerChain {
  bones: THREE.Object3D[];
}

export interface AvatarSkeletonProfile {
  root: THREE.Object3D;
  hips: THREE.Object3D | null;
  spine: THREE.Object3D | null;
  spine1: THREE.Object3D | null;
  spine2: THREE.Object3D | null;
  neck: THREE.Object3D | null;
  head: THREE.Object3D | null;
  leftShoulder: THREE.Object3D | null;
  rightShoulder: THREE.Object3D | null;
  leftArm: HumanoidLimbChain | null;
  rightArm: HumanoidLimbChain | null;
  leftLeg: HumanoidLimbChain | null;
  rightLeg: HumanoidLimbChain | null;
  leftFingers: FingerChain[];
  rightFingers: FingerChain[];
  /** Measured proportions in root-local space (meters at scale=1) */
  restHipHeight: number;
  shoulderWidth: number;
  totalArmLength: number;
  totalLegLength: number;
  pelvisHalfWidth: number;
  isComplete: boolean;
}

const skeletonCache = new WeakMap<THREE.Object3D, AvatarSkeletonProfile>();

// Pre-allocated module scratch objects (zero per-frame GC allocations)
const _vStart = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vEnd = new THREE.Vector3();
const _vTip = new THREE.Vector3();
const _vAxis = new THREE.Vector3();
const _vPole = new THREE.Vector3();
const _vDesiredMid = new THREE.Vector3();
const _vCurDir = new THREE.Vector3();
const _vTarDir = new THREE.Vector3();
const _vAdjTarget = new THREE.Vector3();
const _vHandFwd = new THREE.Vector3();
const _vFootFwd = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _vSide = new THREE.Vector3();
const _qWorldDelta = new THREE.Quaternion();
const _qLimited = new THREE.Quaternion();
const _qParentWorld = new THREE.Quaternion();
const _qLocalDelta = new THREE.Quaternion();
const _qTargetWorld = new THREE.Quaternion();
const _qChildWorld = new THREE.Quaternion();
const _mRot = new THREE.Matrix4();
const _eFinger = new THREE.Euler();

const FINGER_GROUPS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const;

function measureChain(
  root: THREE.Object3D,
  upperName: string,
  lowerName: string,
  endName: string,
  tipName?: string
): HumanoidLimbChain | null {
  const upper = root.getObjectByName(upperName);
  const lower = root.getObjectByName(lowerName);
  const end = root.getObjectByName(endName);
  if (!upper || !lower || !end) return null;
  const tip = tipName ? root.getObjectByName(tipName) ?? undefined : undefined;

  upper.getWorldPosition(_vStart);
  lower.getWorldPosition(_vMid);
  end.getWorldPosition(_vEnd);

  const upperLength = Math.max(0.05, _vStart.distanceTo(_vMid));
  const lowerLength = Math.max(0.05, _vMid.distanceTo(_vEnd));
  let endToTipLength = 0.06;
  if (tip) {
    tip.getWorldPosition(_vTip);
    endToTipLength = Math.max(0.03, _vEnd.distanceTo(_vTip));
  }
  return { upper, lower, end, tip, upperLength, lowerLength, endToTipLength };
}

function collectFingerChains(root: THREE.Object3D, side: 'Left' | 'Right'): FingerChain[] {
  const chains: FingerChain[] = [];
  for (const fg of FINGER_GROUPS) {
    const bones: THREE.Object3D[] = [];
    for (let idx = 1; idx <= 3; idx++) {
      const b = root.getObjectByName(`${side}Hand${fg}${idx}`);
      if (b) bones.push(b);
    }
    if (bones.length > 0) chains.push({ bones });
  }
  return chains;
}

/**
 * Inspects and caches canonical bone hierarchy and rest proportions for any
 * supported avatar GLB (52-joint static-face or 54-joint dynamic-face Avaturn rigs).
 */
export function getAvatarSkeletonProfile(root: THREE.Object3D): AvatarSkeletonProfile {
  const cached = skeletonCache.get(root);
  if (cached) return cached;

  root.updateWorldMatrix(true, true);
  const hips = root.getObjectByName('Hips') ?? null;
  const spine = root.getObjectByName('Spine') ?? null;
  const spine1 = root.getObjectByName('Spine1') ?? null;
  const spine2 = root.getObjectByName('Spine2') ?? null;
  const neck = root.getObjectByName('Neck') ?? null;
  const head = root.getObjectByName('Head') ?? null;
  const leftShoulder = root.getObjectByName('LeftShoulder') ?? null;
  const rightShoulder = root.getObjectByName('RightShoulder') ?? null;

  const leftArm = measureChain(root, 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftHandMiddle1');
  const rightArm = measureChain(root, 'RightArm', 'RightForeArm', 'RightHand', 'RightHandMiddle1');
  const leftLeg = measureChain(root, 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase');
  const rightLeg = measureChain(root, 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase');

  let restHipHeight = 0.96;
  if (hips) {
    hips.getWorldPosition(_vStart);
    root.getWorldPosition(_vEnd);
    const scaleY = root.scale.y || 1;
    restHipHeight = Math.max(0.5, (_vStart.y - _vEnd.y) / scaleY);
  }

  let shoulderWidth = 0.36;
  if (leftArm && rightArm) {
    leftArm.upper.getWorldPosition(_vStart);
    rightArm.upper.getWorldPosition(_vEnd);
    shoulderWidth = Math.max(0.24, _vStart.distanceTo(_vEnd));
  }

  let pelvisHalfWidth = 0.09;
  if (leftLeg && rightLeg) {
    leftLeg.upper.getWorldPosition(_vStart);
    rightLeg.upper.getWorldPosition(_vEnd);
    pelvisHalfWidth = Math.max(0.06, _vStart.distanceTo(_vEnd) * 0.5);
  }

  const totalArmLength = leftArm
    ? leftArm.upperLength + leftArm.lowerLength
    : rightArm
      ? rightArm.upperLength + rightArm.lowerLength
      : 0.51;
  const totalLegLength = leftLeg
    ? leftLeg.upperLength + leftLeg.lowerLength
    : rightLeg
      ? rightLeg.upperLength + rightLeg.lowerLength
      : 0.85;

  const profile: AvatarSkeletonProfile = {
    root,
    hips,
    spine,
    spine1,
    spine2,
    neck,
    head,
    leftShoulder,
    rightShoulder,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    leftFingers: collectFingerChains(root, 'Left'),
    rightFingers: collectFingerChains(root, 'Right'),
    restHipHeight,
    shoulderWidth,
    totalArmLength,
    totalLegLength,
    pelvisHalfWidth,
    isComplete: Boolean(hips && leftArm && rightArm && leftLeg && rightLeg),
  };

  skeletonCache.set(root, profile);
  return profile;
}

/**
 * Rotates `joint` in world space so the vector from `joint` -> `effector` aligns
 * toward `targetWorld`, damped by `maxRadians` while preserving child orientation safety.
 */
export function aimJointDirection(
  joint: THREE.Object3D,
  effector: THREE.Object3D,
  targetWorld: THREE.Vector3,
  maxRadians = Math.PI
): number {
  if (!joint.parent) return 0;
  joint.updateWorldMatrix(true, true);
  joint.getWorldPosition(_vStart);
  effector.getWorldPosition(_vEnd);

  _vCurDir.copy(_vEnd).sub(_vStart);
  _vTarDir.copy(targetWorld).sub(_vStart);
  const curLenSq = _vCurDir.lengthSq();
  const tarLenSq = _vTarDir.lengthSq();
  if (curLenSq < 1e-6 || tarLenSq < 1e-6) return 0;

  _vCurDir.multiplyScalar(1 / Math.sqrt(curLenSq));
  _vTarDir.multiplyScalar(1 / Math.sqrt(tarLenSq));

  const dot = THREE.MathUtils.clamp(_vCurDir.dot(_vTarDir), -1, 1);
  const angle = Math.acos(dot);
  if (angle < 0.001) return 0;

  if (dot < -0.999) {
    // 180-degree opposite vector guard: pick an orthogonal axis
    _vSide.set(0, 0, 1).cross(_vCurDir);
    if (_vSide.lengthSq() < 1e-4) _vSide.set(1, 0, 0).cross(_vCurDir);
    _vSide.normalize();
    _qWorldDelta.setFromAxisAngle(_vSide, Math.min(Math.PI, maxRadians));
  } else {
    _qWorldDelta.setFromUnitVectors(_vCurDir, _vTarDir);
    if (angle > maxRadians) {
      _qLimited.identity().slerp(_qWorldDelta, maxRadians / angle);
      _qWorldDelta.copy(_qLimited);
    }
  }

  joint.parent.getWorldQuaternion(_qParentWorld);
  _qLocalDelta.copy(_qParentWorld).invert().multiply(_qWorldDelta).multiply(_qParentWorld);
  joint.quaternion.premultiply(_qLocalDelta).normalize();
  joint.updateWorldMatrix(true, true);
  return angle;
}

export interface TwoBoneIkOptions {
  /** Minimum extension ratio (prevents limb collapse inside body) */
  minReachRatio?: number;
  /** Maximum extension ratio (prevents stiff hyper-extended snapping) */
  maxReachRatio?: number;
  /** Minimum bend angle at mid-joint (radians, e.g. 0.14 prevents lock-straight) */
  minBendRad?: number;
  /** Maximum bend angle at mid-joint (radians, e.g. 2.45 prevents clipping) */
  maxBendRad?: number;
  /** Blend weight 0..1 for smooth mount/dismount transitions */
  weight?: number;
}

/**
 * Analytical Law-of-Cosines two-bone IK solver with pole-vector plane control
 * and anatomical joint flexion limits. Zero heap allocations, never stretches bone scale.
 */
export function solveTwoBoneIK(
  chain: HumanoidLimbChain,
  targetWorld: THREE.Vector3,
  poleWorld: THREE.Vector3,
  options?: TwoBoneIkOptions
): number {
  const weight = options?.weight ?? 1.0;
  if (weight <= 0.001) return 0;

  const { upper, lower, end } = chain;
  if (!upper.parent) return Infinity;

  upper.updateWorldMatrix(true, true);
  upper.getWorldPosition(_vStart);
  lower.getWorldPosition(_vMid);
  end.getWorldPosition(_vEnd);

  // Measure live world bone lengths (accounts for any parent avatar scale)
  const L1 = Math.max(0.04, _vStart.distanceTo(_vMid));
  const L2 = Math.max(0.04, _vMid.distanceTo(_vEnd));
  const totalLen = L1 + L2;

  const minReach = Math.max(0.08, totalLen * (options?.minReachRatio ?? 0.22));
  const maxReach = totalLen * (options?.maxReachRatio ?? 0.985);

  _vAxis.copy(targetWorld).sub(_vStart);
  const rawDist = _vAxis.length();
  if (rawDist < 1e-5) return Infinity;
  _vAxis.multiplyScalar(1 / rawDist);

  // Enforce knee/elbow flexion limits via effective min/max triangle distance
  const minBend = options?.minBendRad ?? 0.12;
  const maxBend = options?.maxBendRad ?? 2.48;
  const maxDistFromMinBend = Math.sqrt(
    Math.max(0.001, L1 * L1 + L2 * L2 - 2 * L1 * L2 * Math.cos(Math.PI - minBend))
  );
  const minDistFromMaxBend = Math.sqrt(
    Math.max(0.001, L1 * L1 + L2 * L2 - 2 * L1 * L2 * Math.cos(Math.PI - maxBend))
  );

  const clampedDist = THREE.MathUtils.clamp(
    rawDist,
    Math.max(minReach, minDistFromMaxBend),
    Math.min(maxReach, maxDistFromMinBend)
  );

  // Project pole vector orthogonal to start -> target axis
  _vPole.copy(poleWorld).sub(_vStart);
  _vPole.addScaledVector(_vAxis, -_vPole.dot(_vAxis));
  const poleLenSq = _vPole.lengthSq();
  if (poleLenSq < 1e-5) {
    _vPole.set(0, 1, 0).addScaledVector(_vAxis, -_vAxis.y);
    if (_vPole.lengthSq() < 1e-5) _vPole.set(1, 0, 0);
  }
  _vPole.normalize();

  // Law of cosines for desired mid-joint (elbow or knee) world position
  const along = THREE.MathUtils.clamp(
    (L1 * L1 - L2 * L2 + clampedDist * clampedDist) / (2 * clampedDist),
    -L1,
    L1
  );
  const perp = Math.sqrt(Math.max(0, L1 * L1 - along * along));
  _vDesiredMid.copy(_vStart).addScaledVector(_vAxis, along).addScaledVector(_vPole, perp);

  // Save original local quaternions if blending weight < 1
  let origUpperX = 0, origUpperY = 0, origUpperZ = 0, origUpperW = 1;
  let origLowerX = 0, origLowerY = 0, origLowerZ = 0, origLowerW = 1;
  if (weight < 0.999) {
    origUpperX = upper.quaternion.x;
    origUpperY = upper.quaternion.y;
    origUpperZ = upper.quaternion.z;
    origUpperW = upper.quaternion.w;
    origLowerX = lower.quaternion.x;
    origLowerY = lower.quaternion.y;
    origLowerZ = lower.quaternion.z;
    origLowerW = lower.quaternion.w;
  }

  // Align upper bone to mid-joint and lower bone to target (2 passes stabilize axial coupling)
  for (let pass = 0; pass < 2; pass++) {
    aimJointDirection(upper, lower, _vDesiredMid, Math.PI);
    aimJointDirection(lower, end, targetWorld, Math.PI);
  }

  if (weight < 0.999) {
    _qTargetWorld.copy(upper.quaternion);
    upper.quaternion.set(origUpperX, origUpperY, origUpperZ, origUpperW).slerp(_qTargetWorld, weight);
    _qChildWorld.copy(lower.quaternion);
    lower.quaternion.set(origLowerX, origLowerY, origLowerZ, origLowerW).slerp(_qChildWorld, weight);
    upper.updateWorldMatrix(true, true);
  }

  end.getWorldPosition(_vEnd);
  return _vEnd.distanceTo(targetWorld);
}

/**
 * Solves arm IK so the PALM (not merely wrist) wraps onto `gripWorld` with natural
 * downward-outward elbow pole and optional finger curl around handlebars/steering wheel.
 */
export function solveHandGripIK(
  profile: AvatarSkeletonProfile,
  side: 'left' | 'right',
  gripWorld: THREE.Vector3,
  gripForwardDirWorld: THREE.Vector3,
  elbowPoleWorld: THREE.Vector3,
  fingerCurl = 0.68,
  weight = 1.0
): number {
  const chain = side === 'left' ? profile.leftArm : profile.rightArm;
  if (!chain) return Infinity;

  // Offset wrist target slightly back from palm center so fingers wrap over the grip bar
  const shoulder = side === 'left' ? profile.leftShoulder : profile.rightShoulder;
  chain.end.updateWorldMatrix(true, true);
  chain.end.getWorldPosition(_vEnd);
  if (chain.tip) {
    chain.tip.getWorldPosition(_vTip);
    _vHandFwd.copy(_vTip).sub(_vEnd);
    const palmLen = _vHandFwd.length() * 0.55;
    _vCurDir.copy(gripForwardDirWorld).normalize();
    _vAdjTarget.copy(gripWorld).addScaledVector(_vCurDir, -Math.min(0.055, palmLen));
  } else {
    _vAdjTarget.copy(gripWorld);
  }

  // Subtle shoulder protraction toward grip when reaching wide or forward bars
  if (shoulder && weight > 0.05) {
    shoulder.getWorldPosition(_vStart);
    const reachDist = _vStart.distanceTo(_vAdjTarget);
    const armLen = chain.upperLength + chain.lowerLength;
    if (reachDist > armLen * 0.85) {
      aimJointDirection(shoulder, chain.upper, _vAdjTarget, 0.22 * weight);
    }
  }

  const err = solveTwoBoneIK(chain, _vAdjTarget, elbowPoleWorld, {
    minReachRatio: 0.28,
    maxReachRatio: 0.985,
    minBendRad: 0.12,
    maxBendRad: 2.35,
    weight,
  });

  // Orient wrist smoothly toward grip forward direction
  if (chain.tip && weight > 0.05) {
    _vTip.copy(_vAdjTarget).addScaledVector(gripForwardDirWorld, 0.1);
    aimJointDirection(chain.end, chain.tip, _vTip, 0.85 * weight);
  }

  // Curl fingers naturally around grip / steering rim
  const fingers = side === 'left' ? profile.leftFingers : profile.rightFingers;
  const curlAmount = THREE.MathUtils.clamp(fingerCurl * weight, 0, 1);
  if (fingers.length > 0 && curlAmount > 0.01) {
    const sign = side === 'left' ? 1 : -1;
    for (let f = 0; f < fingers.length; f++) {
      const isThumb = f === 0;
      const bones = fingers[f].bones;
      for (let b = 0; b < bones.length; b++) {
        const angle = (isThumb ? 0.36 : 0.62 + b * 0.16) * curlAmount;
        _eFinger.set(0, 0, sign * angle);
        if (isThumb) _eFinger.x = 0.28 * curlAmount;
        bones[b].quaternion.setFromEuler(_eFinger);
      }
    }
  }

  return err;
}

/**
 * Solves leg IK with calibrated lateral knee pole and aligns the foot/shoe sole
 * flat against the target contact surface (footpeg, pedal, floorboard, or asphalt).
 */
export function solveFootContactIK(
  profile: AvatarSkeletonProfile,
  side: 'left' | 'right',
  soleTargetWorld: THREE.Vector3,
  kneePoleWorld: THREE.Vector3,
  footForwardWorld: THREE.Vector3,
  ankleHeightOffset = 0.068,
  ankleBackOffset = 0.045,
  weight = 1.0
): number {
  const chain = side === 'left' ? profile.leftLeg : profile.rightLeg;
  if (!chain) return Infinity;

  // Compute ankle joint target above and slightly behind the contact sole/ball
  _vFootFwd.copy(footForwardWorld).normalize();
  _vAdjTarget
    .copy(soleTargetWorld)
    .addScaledVector(_vUp, ankleHeightOffset)
    .addScaledVector(_vFootFwd, -ankleBackOffset);

  const err = solveTwoBoneIK(chain, _vAdjTarget, kneePoleWorld, {
    minReachRatio: 0.26,
    maxReachRatio: 0.985,
    minBendRad: 0.12,
    maxBendRad: 2.52,
    weight,
  });

  // Orient ankle so toe/shoe sole aligns horizontally along footForwardWorld
  if (chain.tip && weight > 0.05) {
    _vTip.copy(soleTargetWorld).addScaledVector(_vFootFwd, 0.14).addScaledVector(_vUp, 0.015);
    aimJointDirection(chain.end, chain.tip, _vTip, 0.72 * weight);
  }

  return err;
}

/**
 * Positions the avatar root so the bottom of the seated pelvis/glutes contacts
 * `seatWorld` cleanly across avatars of different heights and leg lengths.
 */
export function alignPelvisToSeat(
  root: THREE.Object3D,
  profile: AvatarSkeletonProfile,
  seatWorld: THREE.Vector3,
  pelvisClearanceY = 0.085,
  blendAlpha = 1.0
): void {
  const parent = root.parent;
  const hips = profile.hips;
  if (!parent || !hips) return;

  root.updateWorldMatrix(true, true);
  hips.getWorldPosition(_vStart);

  // Desired Hips world position = seat cushion top + scaled pelvis clearance
  const scaleFactor = root.scale.y || 1;
  const scaledClearance = pelvisClearanceY * (profile.restHipHeight / 0.962) * scaleFactor;
  _vEnd.copy(seatWorld);
  _vEnd.y += scaledClearance;

  // Convert delta into root.parent local space
  parent.worldToLocal(_vStart);
  parent.worldToLocal(_vEnd);
  _vEnd.sub(_vStart);

  if (blendAlpha >= 0.999) {
    root.position.add(_vEnd);
  } else {
    root.position.addScaledVector(_vEnd, THREE.MathUtils.clamp(blendAlpha, 0, 1));
  }
  root.updateWorldMatrix(true, true);
}

/**
 * Unused Matrix4 export helper kept minimal for future constraint extensions.
 */
export function buildOrthonormalFrame(forward: THREE.Vector3, up: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  _vTarDir.copy(forward).normalize();
  _vSide.crossVectors(up, _vTarDir).normalize();
  _vCurDir.crossVectors(_vTarDir, _vSide).normalize();
  _mRot.makeBasis(_vSide, _vCurDir, _vTarDir);
  return out.setFromRotationMatrix(_mRot);
}
