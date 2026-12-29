import * as THREE from 'three';
import { VehicleKind } from './vehicleTypes';

export type ContactPoint = readonly [number, number, number];

export interface SteeringAxisConfig {
  /** Pivot point of the steering fork/stem or steering wheel center in vehicle frame */
  pivot: ContactPoint;
  /** Rotation axis (rake angle for forks, column axis for steering wheels) */
  axis: ContactPoint;
  type: 'fork' | 'wheel';
  /** Steering wheel lock-to-lock visual multiplier (cars ~2.1x wheel steer) */
  ratio?: number;
}

export interface VehiclePostureConfig {
  vehicleClass: 'cruiser_moto' | 'sport_moto' | 'cruiser_bike' | 'sport_car' | 'suv_car';
  /** Base forward (+) or reclined (-) spine pitch in radians */
  torsoPitch: number;
  /** Base gaze stabilization head pitch */
  headPitch: number;
  /** Lateral elbow pole offset from shoulder outward (+X left, -X right) */
  elbowOutset: number;
  /** Vertical clearance from seat cushion surface to Hips bone center at scale=1 */
  pelvisClearanceY: number;
  /** Maximum torso lean multiplier when cornering on 2-wheelers */
  maxTorsoLean: number;
  /** Optional roof height limit in vehicle frame to guard car cabin clipping */
  cabinMaxHeadY?: number;
}

/** Coordinates are in the visual vehicle group's frame (tiltGroupRef), after model import scale & yOffset. */
export interface VehicleContactRig {
  seat: ContactPoint;
  leftGrip: ContactPoint;
  rightGrip: ContactPoint;
  leftFoot: ContactPoint;
  rightFoot: ContactPoint;
  /** Ground-contact foot targets when motorcycle/bicycle is stationary or stopping */
  leftFootDown?: ContactPoint;
  rightFootDown?: ContactPoint;
  crank?: { centerY: number; centerZ: number; radius: number };
  mountLeft: ContactPoint;
  mountRight: ContactPoint;
  dismountLeft?: ContactPoint;
  dismountRight?: ContactPoint;
  /** Minimum lateral knee path from vehicle centerline, in meters. */
  kneeOutset?: number;
  /** Steering axis & pivot for exact grip follow kinematics */
  steeringAxis?: SteeringAxisConfig;
  /** Tailored rider posture & clearance settings */
  posture?: VehiclePostureConfig;
}

export type VehicleRigKey = 'huffy' | 'xdiavel' | 'sports' | 'conceptCar' | 'camaro' | 'jeep';

/**
 * Calibrated per-model contact anchor configurations measured directly against
 * each GLB mesh's bounds, saddle/cushion top, handlebar/wheel rim, and pegs/pedals.
 */
export const VEHICLE_CONTACT_RIGS: Record<VehicleRigKey, VehicleContactRig> = {
  huffy: {
    seat: [0, 0.891, -0.298],
    leftGrip: [0.256, 1.082, 0.115],
    rightGrip: [-0.256, 1.082, 0.115],
    leftFoot: [0.126, 0.283, -0.087],
    rightFoot: [-0.126, 0.283, -0.087],
    leftFootDown: [0.24, 0.068, -0.18],
    rightFootDown: [-0.126, 0.283, -0.087],
    crank: { centerY: 0.283, centerZ: -0.087, radius: 0.159 },
    kneeOutset: 0.145,
    mountLeft: [0.68, 0, -0.30],
    mountRight: [-0.68, 0, -0.30],
    dismountLeft: [0.95, 0, -0.25],
    dismountRight: [-0.95, 0, -0.25],
    steeringAxis: {
      pivot: [0, 0.77, 0.338],
      axis: [0, 0.94, -0.34],
      type: 'fork',
      ratio: 1.0,
    },
    posture: {
      vehicleClass: 'cruiser_bike',
      torsoPitch: 0.26,
      headPitch: -0.22,
      elbowOutset: 0.12,
      pelvisClearanceY: 0.082,
      maxTorsoLean: 0.32,
    },
  },

  xdiavel: {
    seat: [0, 0.75, -0.25],
    leftGrip: [0.393, 0.997, 0.187],
    rightGrip: [-0.393, 0.997, 0.187],
    leftFoot: [0.273, 0.308, 0.15],
    rightFoot: [-0.273, 0.308, 0.15],
    leftFootDown: [0.31, 0.062, -0.18],
    rightFootDown: [-0.273, 0.308, 0.15],
    kneeOutset: 0.24,
    mountLeft: [0.78, 0, -0.25],
    mountRight: [-0.78, 0, -0.25],
    dismountLeft: [1.1, 0, -0.22],
    dismountRight: [-1.1, 0, -0.22],
    steeringAxis: {
      pivot: [0, 0.918, 0.392],
      axis: [0, 0.91, -0.415],
      type: 'fork',
      ratio: 1.0,
    },
    posture: {
      vehicleClass: 'cruiser_moto',
      torsoPitch: 0.34,
      headPitch: -0.25,
      elbowOutset: 0.16,
      pelvisClearanceY: 0.084,
      maxTorsoLean: 0.38,
    },
  },

  sports: {
    seat: [0, 0.795, -0.18],
    leftGrip: [0.277, 0.909, 0.365],
    rightGrip: [-0.277, 0.909, 0.365],
    leftFoot: [0.212, 0.351, -0.166],
    rightFoot: [-0.212, 0.351, -0.166],
    leftFootDown: [0.28, 0.062, -0.15],
    rightFootDown: [-0.212, 0.351, -0.166],
    kneeOutset: 0.225,
    mountLeft: [0.78, 0, -0.22],
    mountRight: [-0.78, 0, -0.22],
    dismountLeft: [1.1, 0, -0.20],
    dismountRight: [-1.1, 0, -0.20],
    steeringAxis: {
      pivot: [0, 0.86, 0.41],
      axis: [0, 0.92, -0.39],
      type: 'fork',
      ratio: 1.0,
    },
    posture: {
      vehicleClass: 'sport_moto',
      torsoPitch: 0.72,
      headPitch: -0.54,
      elbowOutset: 0.16,
      pelvisClearanceY: 0.084,
      maxTorsoLean: 0.48,
    },
  },

  conceptCar: {
    seat: [0.24, 0.40, 0.46],
    leftGrip: [0.145, 0.77, 0.85],
    rightGrip: [-0.115, 0.77, 0.85],
    leftFoot: [0.34, 0.22, 1.08],
    rightFoot: [0.14, 0.22, 1.08],
    kneeOutset: 0.17,
    mountLeft: [1.28, 0, 0.35],
    mountRight: [-1.28, 0, 0.35],
    dismountLeft: [1.65, 0, 0.35],
    dismountRight: [-1.65, 0, 0.35],
    steeringAxis: {
      pivot: [0.0, 0.77, 0.865],
      axis: [0, 0.35, 0.937],
      type: 'wheel',
      ratio: 2.0,
    },
    posture: {
      vehicleClass: 'sport_car',
      torsoPitch: 0.16,
      headPitch: -0.12,
      elbowOutset: 0.14,
      pelvisClearanceY: 0.068,
      maxTorsoLean: 0.0,
      cabinMaxHeadY: 1.15,
    },
  },

  camaro: {
    seat: [0.34, 0.43, -0.22],
    leftGrip: [0.50, 0.765, 0.085],
    rightGrip: [0.20, 0.765, 0.085],
    leftFoot: [0.45, 0.23, 0.42],
    rightFoot: [0.24, 0.23, 0.42],
    kneeOutset: 0.18,
    mountLeft: [1.22, 0, -0.22],
    mountRight: [-1.22, 0, -0.22],
    dismountLeft: [1.58, 0, -0.22],
    dismountRight: [-1.58, 0, -0.22],
    steeringAxis: {
      pivot: [0.349, 0.739, 0.082],
      axis: [0, 0.38, 0.925],
      type: 'wheel',
      ratio: 2.1,
    },
    posture: {
      vehicleClass: 'sport_car',
      torsoPitch: 0.06,
      headPitch: -0.04,
      elbowOutset: 0.14,
      pelvisClearanceY: 0.068,
      maxTorsoLean: 0.0,
      cabinMaxHeadY: 1.16,
    },
  },

  jeep: {
    seat: [0.42, 0.69, -0.06],
    leftGrip: [0.57, 1.05, 0.34],
    rightGrip: [0.27, 1.05, 0.34],
    leftFoot: [0.50, 0.32, 0.58],
    rightFoot: [0.34, 0.32, 0.58],
    kneeOutset: 0.18,
    mountLeft: [1.30, 0, -0.06],
    mountRight: [-1.30, 0, -0.06],
    dismountLeft: [1.68, 0, -0.06],
    dismountRight: [-1.68, 0, -0.06],
    steeringAxis: {
      pivot: [0.42, 1.03, 0.34],
      axis: [0, 0.42, 0.907],
      type: 'wheel',
      ratio: 2.2,
    },
    posture: {
      vehicleClass: 'suv_car',
      torsoPitch: 0.08,
      headPitch: -0.06,
      elbowOutset: 0.15,
      pelvisClearanceY: 0.076,
      maxTorsoLean: 0.0,
      cabinMaxHeadY: 1.66,
    },
  },
};

export interface VehiclePassengerContactRig extends VehicleContactRig {
  poseMode: 'ride_moto_pillion' | 'sit';
  torsoPitch: number;
}

/**
 * Per-model pillion & front-passenger anchors inside each vehicle's tiltGroupRef space.
 */
export const VEHICLE_PASSENGER_CONTACT_RIGS: Record<
  'xdiavel' | 'sports' | 'conceptCar' | 'camaro' | 'jeep',
  VehiclePassengerContactRig
> = {
  xdiavel: {
    poseMode: 'ride_moto_pillion',
    torsoPitch: 0.16,
    seat: [0, 0.816, -0.615],
    leftGrip: [0.16, 0.86, -0.34],
    rightGrip: [-0.16, 0.86, -0.34],
    leftFoot: [0.22, 0.38, -0.49],
    rightFoot: [-0.22, 0.38, -0.49],
    kneeOutset: 0.22,
    mountLeft: [0.85, 0, -0.615],
    mountRight: [-0.85, 0, -0.615],
    posture: {
      vehicleClass: 'cruiser_moto',
      torsoPitch: 0.16,
      headPitch: -0.10,
      elbowOutset: 0.12,
      pelvisClearanceY: 0.082,
      maxTorsoLean: 0.32,
    },
  },
  sports: {
    poseMode: 'ride_moto_pillion',
    torsoPitch: 0.24,
    seat: [0, 0.914, -0.535],
    leftGrip: [0.16, 0.93, -0.26],
    rightGrip: [-0.16, 0.93, -0.26],
    leftFoot: [0.20, 0.45, -0.46],
    rightFoot: [-0.20, 0.45, -0.46],
    kneeOutset: 0.21,
    mountLeft: [0.85, 0, -0.535],
    mountRight: [-0.85, 0, -0.535],
    posture: {
      vehicleClass: 'sport_moto',
      torsoPitch: 0.24,
      headPitch: -0.16,
      elbowOutset: 0.12,
      pelvisClearanceY: 0.082,
      maxTorsoLean: 0.38,
    },
  },
  conceptCar: {
    poseMode: 'sit',
    torsoPitch: -0.18,
    seat: [-0.34, 0.41, 0.30],
    leftGrip: [-0.22, 0.48, 0.52],
    rightGrip: [-0.46, 0.48, 0.52],
    leftFoot: [-0.24, 0.22, 0.95],
    rightFoot: [-0.44, 0.22, 0.95],
    kneeOutset: 0.16,
    mountLeft: [-1.28, 0, 0.30],
    mountRight: [1.28, 0, 0.30],
    posture: {
      vehicleClass: 'sport_car',
      torsoPitch: -0.18,
      headPitch: 0.13,
      elbowOutset: 0.12,
      pelvisClearanceY: 0.068,
      maxTorsoLean: 0,
      cabinMaxHeadY: 1.15,
    },
  },
  camaro: {
    poseMode: 'sit',
    torsoPitch: -0.15,
    seat: [-0.34, 0.43, -0.22],
    leftGrip: [-0.22, 0.50, 0.02],
    rightGrip: [-0.46, 0.50, 0.02],
    leftFoot: [-0.24, 0.23, 0.38],
    rightFoot: [-0.45, 0.23, 0.38],
    kneeOutset: 0.16,
    mountLeft: [-1.22, 0, -0.22],
    mountRight: [1.22, 0, -0.22],
    posture: {
      vehicleClass: 'sport_car',
      torsoPitch: -0.15,
      headPitch: 0.11,
      elbowOutset: 0.12,
      pelvisClearanceY: 0.068,
      maxTorsoLean: 0,
      cabinMaxHeadY: 1.16,
    },
  },
  jeep: {
    poseMode: 'sit',
    torsoPitch: -0.06,
    seat: [-0.42, 0.69, -0.06],
    leftGrip: [-0.30, 0.76, 0.18],
    rightGrip: [-0.54, 0.76, 0.18],
    leftFoot: [-0.34, 0.32, 0.56],
    rightFoot: [-0.50, 0.32, 0.56],
    kneeOutset: 0.16,
    mountLeft: [-1.30, 0, -0.06],
    mountRight: [1.30, 0, -0.06],
    posture: {
      vehicleClass: 'suv_car',
      torsoPitch: -0.06,
      headPitch: 0.04,
      elbowOutset: 0.12,
      pelvisClearanceY: 0.076,
      maxTorsoLean: 0,
      cabinMaxHeadY: 1.66,
    },
  },
};

/**
 * Procedural fallback vehicle contact rigs (used on Low quality / distant LOD)
 * so fallback riders also sit flush without floating.
 */
export const PROCEDURAL_VEHICLE_CONTACT_RIGS: Record<'motorcycle' | 'bicycle' | 'car', VehicleContactRig> = {
  motorcycle: {
    seat: [0, 0.71, -0.34],
    leftGrip: [0.32, 0.91, 0.42],
    rightGrip: [-0.32, 0.91, 0.42],
    leftFoot: [0.22, 0.30, -0.08],
    rightFoot: [-0.22, 0.30, -0.08],
    leftFootDown: [0.28, 0.062, -0.15],
    rightFootDown: [-0.22, 0.30, -0.08],
    kneeOutset: 0.22,
    mountLeft: [0.78, 0, -0.3],
    mountRight: [-0.78, 0, -0.3],
    steeringAxis: { pivot: [0, 0.65, 0.44], axis: [0, 1, 0], type: 'fork', ratio: 1.0 },
    posture: {
      vehicleClass: 'cruiser_moto',
      torsoPitch: 0.26,
      headPitch: -0.2,
      elbowOutset: 0.14,
      pelvisClearanceY: 0.082,
      maxTorsoLean: 0.38,
    },
  },
  bicycle: {
    seat: [0, 0.87, -0.28],
    leftGrip: [0.28, 0.90, 0.34],
    rightGrip: [-0.28, 0.90, 0.34],
    leftFoot: [0.14, 0.34, -0.10],
    rightFoot: [-0.14, 0.34, -0.10],
    leftFootDown: [0.24, 0.035, -0.16],
    rightFootDown: [-0.14, 0.34, -0.10],
    crank: { centerY: 0.34, centerZ: -0.10, radius: 0.15 },
    kneeOutset: 0.15,
    mountLeft: [0.68, 0, -0.28],
    mountRight: [-0.68, 0, -0.28],
    steeringAxis: { pivot: [0, 0.62, 0.36], axis: [0, 1, 0], type: 'fork', ratio: 1.0 },
    posture: {
      vehicleClass: 'cruiser_bike',
      torsoPitch: 0.30,
      headPitch: -0.22,
      elbowOutset: 0.12,
      pelvisClearanceY: 0.082,
      maxTorsoLean: 0.32,
    },
  },
  car: {
    seat: [0.36, 0.56, -0.05],
    leftGrip: [0.50, 0.84, 0.36],
    rightGrip: [0.22, 0.84, 0.36],
    leftFoot: [0.46, 0.34, 0.68],
    rightFoot: [0.26, 0.34, 0.68],
    kneeOutset: 0.16,
    mountLeft: [1.25, 0, -0.05],
    mountRight: [-1.25, 0, -0.05],
    steeringAxis: { pivot: [0.36, 0.82, 0.36], axis: [0, 0.35, 0.937], type: 'wheel', ratio: 2.0 },
    posture: {
      vehicleClass: 'suv_car',
      torsoPitch: -0.08,
      headPitch: 0.06,
      elbowOutset: 0.14,
      pelvisClearanceY: 0.072,
      maxTorsoLean: 0,
      cabinMaxHeadY: 1.38,
    },
  },
};

const calibrationOverrides: Partial<Record<VehicleRigKey, VehicleContactRig>> = {};

export function resolveVehicleRigKey(urlOrAssetId: string, kind: VehicleKind): VehicleRigKey {
  if (kind === 'bicycle') return 'huffy';
  if (kind === 'motorcycle') {
    return urlOrAssetId.includes('sports_bike') ? 'sports' : 'xdiavel';
  }
  if (urlOrAssetId.includes('camaro')) return 'camaro';
  if (urlOrAssetId.includes('jeep_wrangler')) return 'jeep';
  return 'conceptCar';
}

export function getCalibratedVehicleRig(key: VehicleRigKey): VehicleContactRig {
  return calibrationOverrides[key] ?? VEHICLE_CONTACT_RIGS[key];
}

export function setVehicleRigCalibrationOverride(
  key: VehicleRigKey,
  rig: VehicleContactRig
): void {
  calibrationOverrides[key] = rig;
}

export function resetVehicleRigCalibrationOverrides(key?: VehicleRigKey): void {
  if (key) {
    delete calibrationOverrides[key];
  } else {
    for (const k of Object.keys(calibrationOverrides) as VehicleRigKey[]) {
      delete calibrationOverrides[k];
    }
  }
}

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

/**
 * Computes bicycle pedal contact position in vehicle frame at `crankAngle`.
 * At crankAngle = 0: left pedal (+X) is forward (+Z), right pedal (-X) is rear (-Z).
 */
export function pedalContact(
  rig: VehicleContactRig,
  side: 'left' | 'right',
  crankAngle: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const foot = side === 'left' ? rig.leftFoot : rig.rightFoot;
  if (!rig.crank) return out.set(...foot);
  const phase = crankAngle + (side === 'right' ? Math.PI : 0);
  return out.set(
    foot[0],
    rig.crank.centerY - rig.crank.radius * Math.sin(phase),
    rig.crank.centerZ + rig.crank.radius * Math.cos(phase)
  );
}

const _steerAxisVec = new THREE.Vector3();
const _steerPivotVec = new THREE.Vector3();
const _steerQuat = new THREE.Quaternion();

/**
 * Transforms a calibrated grip point in vehicle space around the vehicle's true
 * steering axis (fork rake for 2-wheelers, tilted steering column for cars).
 */
export function computeSteeredGripLocal(
  rig: VehicleContactRig,
  side: 'left' | 'right',
  steerRad: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const base = side === 'left' ? rig.leftGrip : rig.rightGrip;
  out.set(base[0], base[1], base[2]);
  const sa = rig.steeringAxis;
  if (!sa || Math.abs(steerRad) < 1e-4) return out;

  _steerPivotVec.set(sa.pivot[0], sa.pivot[1], sa.pivot[2]);
  _steerAxisVec.set(sa.axis[0], sa.axis[1], sa.axis[2]).normalize();
  const effectiveAngle =
    sa.type === 'wheel'
      ? -THREE.MathUtils.clamp(steerRad * (sa.ratio ?? 2.0), -1.05, 1.05)
      : THREE.MathUtils.clamp(steerRad * (sa.ratio ?? 1.0), -0.55, 0.55);

  _steerQuat.setFromAxisAngle(_steerAxisVec, effectiveAngle);
  out.sub(_steerPivotVec).applyQuaternion(_steerQuat).add(_steerPivotVec);
  return out;
}

// Legacy exports kept compatible for existing tests and helpers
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
export function aimJointAtTarget(
  joint: THREE.Object3D,
  effector: THREE.Object3D,
  targetWorld: THREE.Vector3,
  maxRadians = 0.48
): number {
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

export function solveLimbContact(
  root: THREE.Object3D,
  upperName: string,
  lowerName: string,
  endName: string,
  targetWorld: THREE.Vector3
): number {
  const chain = getLimbChain(root, upperName, lowerName, endName);
  if (!chain) return Infinity;
  const [upper, lower, end] = chain;
  for (let i = 0; i < 3; i++) {
    aimJointAtTarget(lower, end, targetWorld, 0.48);
    aimJointAtTarget(upper, end, targetWorld, 0.48);
  }
  return end.getWorldPosition(endPos).distanceTo(targetWorld);
}

function getLimbChain(
  root: THREE.Object3D,
  upperName: string,
  lowerName: string,
  endName: string
): readonly [THREE.Object3D, THREE.Object3D, THREE.Object3D] | null {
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
export function solveLegContact(
  root: THREE.Object3D,
  side: 'left' | 'right',
  targetWorld: THREE.Vector3,
  poleWorld: THREE.Vector3
): number {
  const chain = getLimbChain(
    root,
    side === 'left' ? 'LeftUpLeg' : 'RightUpLeg',
    side === 'left' ? 'LeftLeg' : 'RightLeg',
    side === 'left' ? 'LeftFoot' : 'RightFoot'
  );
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
  const along = THREE.MathUtils.clamp(
    (thigh * thigh - shin * shin + distance * distance) / (2 * distance),
    -thigh,
    thigh
  );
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
