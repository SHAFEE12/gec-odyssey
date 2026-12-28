import * as THREE from 'three';

export type ContactPoint = readonly [number, number, number];

/** Coordinates are in the visual vehicle group's frame, after model import scale. */
export interface VehicleContactRig {
  seat: ContactPoint;
  leftGrip: ContactPoint;
  rightGrip: ContactPoint;
  leftFoot: ContactPoint;
  rightFoot: ContactPoint;
  crank?: { centerY: number; centerZ: number; radius: number };
  mountLeft: ContactPoint;
  mountRight: ContactPoint;
  /** Minimum lateral knee path from vehicle centerline, in meters. */
  kneeOutset?: number;
}

// Huffy contacts measured from GLB seat, rHandleGrip/rGripHandle and pedal bounds.
// Motorcycle GLBs have no named seat/grip/peg nodes: these are per-model calibration
// values, kept here so the visual fit can be refined in the F2 calibration view.
export const VEHICLE_CONTACT_RIGS: Record<'huffy' | 'xdiavel' | 'sports' | 'conceptCar' | 'camaro', VehicleContactRig> = {
  huffy: {
    seat: [0, 0.82, -0.277], leftGrip: [0.238, 1.005, 0.107], rightGrip: [-0.238, 1.005, 0.107],
    leftFoot: [0.117, 0.257, -0.081], rightFoot: [-0.117, 0.257, -0.081],
    crank: { centerY: 0.257, centerZ: -0.081, radius: 0.148 },
    kneeOutset: 0.27,
    mountLeft: [0.7, 0, -0.28], mountRight: [-0.7, 0, -0.28],
  },
  xdiavel: {
    seat: [0, 0.82, -0.35], leftGrip: [0.32, 1.02, 0.55], rightGrip: [-0.32, 1.02, 0.55],
    leftFoot: [0.31, 0.38, 0.11], rightFoot: [-0.31, 0.38, 0.11],
    kneeOutset: 0.29,
    mountLeft: [0.8, 0, -0.25], mountRight: [-0.8, 0, -0.25],
  },
  sports: {
    seat: [0, 0.82, -0.35], leftGrip: [0.27, 0.93, 0.45], rightGrip: [-0.27, 0.93, 0.45],
    leftFoot: [0.23, 0.35, -0.035], rightFoot: [-0.23, 0.35, -0.035],
    kneeOutset: 0.25,
    mountLeft: [0.8, 0, -0.3], mountRight: [-0.8, 0, -0.3],
  },
  // CarConcept steering handles and Camaro seat/steering bounds are named in the GLBs.
  // Seat cushion heights are provisional until cockpit visual calibration.
  conceptCar: {
    seat: [0.34, 0.43, 0.35], leftGrip: [0.18, 0.64, 0.94], rightGrip: [0.02, 0.64, 0.94],
    leftFoot: [0.46, 0.10, 1.05], rightFoot: [0.22, 0.10, 1.05],
    mountLeft: [1.2, 0, 0.35], mountRight: [-1.2, 0, 0.35],
  },
  camaro: {
    seat: [0.32, 0.42, -0.33], leftGrip: [0.42, 0.63, 0.09], rightGrip: [0.18, 0.63, 0.09],
    leftFoot: [0.44, 0.10, 0.37], rightFoot: [0.20, 0.10, 0.37],
    mountLeft: [1.2, 0, -0.33], mountRight: [-1.2, 0, -0.33],
  },
};

export interface VehiclePassengerContactRig extends VehicleContactRig {
  poseMode: 'ride_moto_pillion' | 'sit';
  torsoPitch: number;
}

/**
 * Per-model pillion & front-passenger anchors inside each vehicle's tiltGroupRef space.
 * Motorcycle pillion riders sit BEHIND the driver bucket, rest feet on their own
 * rear pegs, and steady their hands near the driver's waist/grab straps.
 */
export const VEHICLE_PASSENGER_CONTACT_RIGS: Record<
  'xdiavel' | 'sports' | 'conceptCar' | 'camaro' | 'jeep',
  VehiclePassengerContactRig
> = {
  xdiavel: {
    poseMode: 'ride_moto_pillion',
    torsoPitch: 0.16,
    seat: [0, 0.90, -0.68],
    leftGrip: [0.18, 0.94, -0.36],
    rightGrip: [-0.18, 0.94, -0.36],
    leftFoot: [0.24, 0.42, -0.52],
    rightFoot: [-0.24, 0.42, -0.52],
    kneeOutset: 0.25,
    mountLeft: [0.85, 0, -0.68],
    mountRight: [-0.85, 0, -0.68],
  },
  sports: {
    poseMode: 'ride_moto_pillion',
    torsoPitch: 0.22,
    seat: [0, 0.94, -0.63],
    leftGrip: [0.17, 0.96, -0.34],
    rightGrip: [-0.17, 0.96, -0.34],
    leftFoot: [0.21, 0.48, -0.52],
    rightFoot: [-0.21, 0.48, -0.52],
    kneeOutset: 0.23,
    mountLeft: [0.85, 0, -0.63],
    mountRight: [-0.85, 0, -0.63],
  },
  conceptCar: {
    poseMode: 'sit',
    torsoPitch: 0.04,
    seat: [-0.34, 0.43, 0.35],
    leftGrip: [-0.42, 0.46, 0.56],
    rightGrip: [-0.24, 0.46, 0.56],
    leftFoot: [-0.46, 0.10, 1.05],
    rightFoot: [-0.22, 0.10, 1.05],
    mountLeft: [-1.2, 0, 0.35],
    mountRight: [1.2, 0, 0.35],
  },
  camaro: {
    poseMode: 'sit',
    torsoPitch: 0.04,
    seat: [-0.32, 0.42, -0.33],
    leftGrip: [-0.40, 0.45, -0.10],
    rightGrip: [-0.22, 0.45, -0.10],
    leftFoot: [-0.44, 0.10, 0.37],
    rightFoot: [-0.20, 0.10, 0.37],
    mountLeft: [-1.2, 0, -0.33],
    mountRight: [1.2, 0, -0.33],
  },
  jeep: {
    poseMode: 'sit',
    torsoPitch: 0.04,
    seat: [-0.42, 0.68, -0.05],
    leftGrip: [-0.49, 0.72, 0.18],
    rightGrip: [-0.34, 0.72, 0.18],
    leftFoot: [-0.50, 0.28, 0.62],
    rightFoot: [-0.34, 0.28, 0.62],
    mountLeft: [-1.25, 0, -0.05],
    mountRight: [1.25, 0, -0.05],
  },
};

export function getPassengerContactRig(url: string, kind: 'motorcycle' | 'car'): VehiclePassengerContactRig {
  if (kind === 'motorcycle') {
    return url.includes('sports_bike')
      ? VEHICLE_PASSENGER_CONTACT_RIGS.sports
      : VEHICLE_PASSENGER_CONTACT_RIGS.xdiavel;
  }
  if (url.includes('camaro')) return VEHICLE_PASSENGER_CONTACT_RIGS.camaro;
  if (url.includes('jeep_wrangler')) return VEHICLE_PASSENGER_CONTACT_RIGS.jeep;
  return VEHICLE_PASSENGER_CONTACT_RIGS.conceptCar;
}

export function pedalContact(rig: VehicleContactRig, side: 'left' | 'right', crankAngle: number, out: THREE.Vector3): THREE.Vector3 {
  const foot = side === 'left' ? rig.leftFoot : rig.rightFoot;
  if (!rig.crank) return out.set(...foot);
  const phase = crankAngle + (side === 'right' ? Math.PI : 0);
  return out.set(foot[0], rig.crank.centerY - rig.crank.radius * Math.sin(phase), rig.crank.centerZ + rig.crank.radius * Math.cos(phase));
}

const jointPos = new THREE.Vector3();
const endPos = new THREE.Vector3();
const direction = new THREE.Vector3();
const desiredDirection = new THREE.Vector3();
const worldDelta = new THREE.Quaternion();
const limitedDelta = new THREE.Quaternion();
const parentWorld = new THREE.Quaternion();
const localDelta = new THREE.Quaternion();
const limbCache = new WeakMap<THREE.Object3D, Map<string, readonly [THREE.Object3D, THREE.Object3D, THREE.Object3D]>>();
const startPos = new THREE.Vector3();
const kneePos = new THREE.Vector3();
const poleDir = new THREE.Vector3();
const axisDir = new THREE.Vector3();

/** Rotate a joint in world space while preserving its parent's orientation. */
export function aimJointAtTarget(joint: THREE.Object3D, effector: THREE.Object3D, targetWorld: THREE.Vector3, maxRadians = 0.48): number {
  if (!joint.parent) return 0;
  joint.updateWorldMatrix(true, true);
  joint.getWorldPosition(jointPos);
  effector.getWorldPosition(endPos);
  direction.copy(endPos).sub(jointPos).normalize();
  desiredDirection.copy(targetWorld).sub(jointPos).normalize();
  if (direction.lengthSq() < 0.5 || desiredDirection.lengthSq() < 0.5) return 0;
  const angle = Math.acos(THREE.MathUtils.clamp(direction.dot(desiredDirection), -1, 1));
  if (angle < 0.001) return 0;
  worldDelta.setFromUnitVectors(direction, desiredDirection);
  limitedDelta.identity().slerp(worldDelta, Math.min(1, maxRadians / angle));
  joint.parent.getWorldQuaternion(parentWorld);
  localDelta.copy(parentWorld).invert().multiply(limitedDelta).multiply(parentWorld);
  joint.quaternion.premultiply(localDelta).normalize();
  joint.updateWorldMatrix(true, true);
  return angle;
}

export function solveLimbContact(root: THREE.Object3D, upperName: string, lowerName: string, endName: string, targetWorld: THREE.Vector3): number {
  const chain = getLimbChain(root, upperName, lowerName, endName);
  if (!chain) return Infinity;
  const [upper, lower, end] = chain;
  for (let i = 0; i < 3; i++) {
    aimJointAtTarget(lower, end, targetWorld, 0.48);
    aimJointAtTarget(upper, end, targetWorld, 0.48);
  }
  return end.getWorldPosition(endPos).distanceTo(targetWorld);
}

function getLimbChain(root: THREE.Object3D, upperName: string, lowerName: string, endName: string): readonly [THREE.Object3D, THREE.Object3D, THREE.Object3D] | null {
  let limbs = limbCache.get(root);
  if (!limbs) {
    limbs = new Map();
    limbCache.set(root, limbs);
  }
  const key = `${upperName}:${lowerName}:${endName}`;
  let chain = limbs.get(key);
  if (!chain) {
    const upper = root.getObjectByName(upperName);
    const lower = root.getObjectByName(lowerName);
    const end = root.getObjectByName(endName);
    if (!upper || !lower || !end) return null;
    chain = [upper, lower, end];
    limbs.set(key, chain);
  }
  return chain;
}

/** Two-bone leg IK with a vehicle-side pole: knees stay outside the tank/frame. */
export function solveLegContact(root: THREE.Object3D, side: 'left' | 'right', targetWorld: THREE.Vector3, poleWorld: THREE.Vector3): number {
  const chain = getLimbChain(root, side === 'left' ? 'LeftUpLeg' : 'RightUpLeg', side === 'left' ? 'LeftLeg' : 'RightLeg', side === 'left' ? 'LeftFoot' : 'RightFoot');
  if (!chain) return Infinity;
  const [upper, lower, foot] = chain;
  root.updateWorldMatrix(true, true);
  upper.getWorldPosition(startPos);
  lower.getWorldPosition(kneePos);
  foot.getWorldPosition(endPos);
  const thigh = startPos.distanceTo(kneePos);
  const shin = kneePos.distanceTo(endPos);
  axisDir.copy(targetWorld).sub(startPos);
  const distance = THREE.MathUtils.clamp(axisDir.length(), 0.01, thigh + shin - 0.005);
  axisDir.normalize();
  const along = THREE.MathUtils.clamp((thigh * thigh - shin * shin + distance * distance) / (2 * distance), -thigh, thigh);
  const away = Math.sqrt(Math.max(0, thigh * thigh - along * along));
  poleDir.copy(poleWorld).sub(startPos);
  poleDir.addScaledVector(axisDir, -poleDir.dot(axisDir)).normalize();
  if (poleDir.lengthSq() < 0.5) poleDir.set(side === 'left' ? 1 : -1, 0, 0);
  kneePos.copy(startPos).addScaledVector(axisDir, along).addScaledVector(poleDir, away);
  for (let i = 0; i < 2; i++) {
    aimJointAtTarget(upper, lower, kneePos, 1.0);
    aimJointAtTarget(lower, foot, targetWorld, 1.0);
  }
  return foot.getWorldPosition(endPos).distanceTo(targetWorld);
}
