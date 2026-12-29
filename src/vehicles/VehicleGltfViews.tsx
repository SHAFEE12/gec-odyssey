import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { avatarFor } from '../../shared/character/avatarCatalog';
import { useCharacterStore } from '../character/characterStore';
import { assetManager } from '../assets/assetManager';
import { getCampusAsset } from '../assets/campusAssetRegistry';
import { AvatarGltfView } from '../character/AvatarGltfView';
import {
  alignPelvisToSeat,
  AvatarSkeletonProfile,
  getAvatarSkeletonProfile,
  solveFootContactIK,
  solveHandGripIK,
} from '../character/ikSolver';
import {
  applyPoseToJoints,
  CharacterJointRefs,
  StylizedCharacterMesh,
} from '../character/StylizedCharacterMesh';
import { computeCharacterPose, createNeutralPose } from '../character/characterAnimator';
import { CharacterPose } from '../character/characterTypes';
import { trafficRiderAvatarUrl } from '../npc/npcAvatarSelection';
import { liveVehicleTransform } from '../state/gameStore';
import {
  computeSteeredGripLocal,
  getCalibratedVehicleRig,
  getPassengerContactRig,
  pedalContact,
  resolveVehicleRigKey,
  VehicleContactRig,
  VehiclePassengerContactRig,
  VehicleRigKey,
} from './vehicleContactRig';
import {
  createVehicleMotionSample,
  createVehicleRiderRuntime,
  liveVehicleMotionById,
  stepVehicleRiderStateMachine,
  VehicleMotionSample,
  VehicleRiderState,
} from './vehicleAnimationStateMachine';
import {
  buildBicycleWheelRig,
  buildCarWheelRig,
  buildSportsBikeWheelRig,
  WheelPivotRig,
} from './wheelRigHelper';

/**
 * Shared dev-only live IK target snapshot for Vehicle Calibration Overlay.
 * Pre-allocated structure, updated zero-alloc when Dev Contact Markers are active.
 */
export interface LiveVehicleIkDebugSnapshot {
  active: boolean;
  vehicleId: string | null;
  rigKey: VehicleRigKey | null;
  riderState: VehicleRiderState;
  footDownBlend: number;
  standingPedalBlend: number;
  seatWorld: [number, number, number];
  leftGripWorld: [number, number, number];
  rightGripWorld: [number, number, number];
  leftFootWorld: [number, number, number];
  rightFootWorld: [number, number, number];
  leftKneePoleWorld: [number, number, number];
  rightKneePoleWorld: [number, number, number];
  hipWorld: [number, number, number];
  headWorld: [number, number, number];
  riderRoot: THREE.Object3D | null;
  vehicleFrame: THREE.Object3D | null;
}

export const liveVehicleIkDebug: LiveVehicleIkDebugSnapshot = {
  active: false,
  vehicleId: null,
  rigKey: null,
  riderState: 'STATIONARY_RIDING',
  footDownBlend: 0,
  standingPedalBlend: 0,
  seatWorld: [0, 0, 0],
  leftGripWorld: [0, 0, 0],
  rightGripWorld: [0, 0, 0],
  leftFootWorld: [0, 0, 0],
  rightFootWorld: [0, 0, 0],
  leftKneePoleWorld: [0, 0, 0],
  rightKneePoleWorld: [0, 0, 0],
  hipWorld: [0, 0, 0],
  headWorld: [0, 0, 0],
  riderRoot: null,
  vehicleFrame: null,
};

const VehicleContactShadow: React.FC<{ width: number; length: number }> = ({ width, length }) => {
  const shadowTex = useMemo(() => assetManager.getContactShadowTexture(), []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} renderOrder={1}>
      <planeGeometry args={[width, length]} />
      <meshBasicMaterial
        map={shadowTex}
        transparent
        opacity={0.78}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-1}
      />
    </mesh>
  );
};

const VehicleContactMarkers: React.FC<{ rig: VehicleContactRig; rigKey?: VehicleRigKey }> = ({ rig, rigKey }) => {
  const [enabled, setEnabled] = useState(false);
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let unsubscribe: (() => void) | undefined;
    let active = true;
    void import('../dev/devDebugStore').then(({ useDevDebugStore }) => {
      if (!active) return;
      setEnabled(useDevDebugStore.getState().showVehicleContacts);
      unsubscribe = useDevDebugStore.subscribe((state) => {
        setEnabled(state.showVehicleContacts);
        setVersion(state.calibrationVersion ?? 0);
      });
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  if (!import.meta.env.DEV || !enabled) return null;
  const activeRig = rigKey ? getCalibratedVehicleRig(rigKey) : rig;
  const pts: Array<[string, readonly [number, number, number], string]> = [
    ['seat', activeRig.seat, '#eab308'],
    ['left-grip', activeRig.leftGrip, '#38bdf8'],
    ['right-grip', activeRig.rightGrip, '#38bdf8'],
    ['left-foot', activeRig.leftFoot, '#fb7185'],
    ['right-foot', activeRig.rightFoot, '#fb7185'],
    ['mount-left', activeRig.mountLeft, '#4ade80'],
    ['mount-right', activeRig.mountRight, '#4ade80'],
  ];
  if (activeRig.leftFootDown) pts.push(['left-foot-down', activeRig.leftFootDown, '#c084fc']);
  if (activeRig.steeringAxis) pts.push(['steer-pivot', activeRig.steeringAxis.pivot, '#f97316']);

  return (
    <group name="vehicle-contact-anchors">
      {pts.map(([name, point, color]) => (
        <mesh key={name} name={name} position={point}>
          <sphereGeometry args={[0.032, 10, 8]} />
          <meshBasicMaterial color={color} depthTest={false} />
        </mesh>
      ))}
    </group>
  );
};

class VehicleGlbErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { failed: boolean }
> {
  public state = { failed: false };
  public static getDerivedStateFromError() {
    return { failed: true };
  }
  public render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/* -------------------------------------------------------------------------- */
/*  Seated Avatar Rider for Motorcycles, Bicycles & Cars                      */
/* -------------------------------------------------------------------------- */
export interface SeatedAvatarRiderProps {
  offset: [number, number, number];
  mode: 'ride_moto' | 'ride_bike' | 'drive_car';
  steerPivotRef?: React.RefObject<THREE.Group>;
  pedalCrankRef?: React.RefObject<THREE.Group>;
  armReachDelta?: number;
  lightweight?: boolean;
  shirtColor?: string;
  contactRig?: VehicleContactRig;
  rigKey?: VehicleRigKey;
  vehicleFrameRef?: React.RefObject<THREE.Group>;
  vehicleInstanceId?: string;
  isDriven?: boolean;
  avatarUrlOverride?: string;
}

export const SeatedAvatarRider: React.FC<SeatedAvatarRiderProps> = ({
  offset,
  mode,
  steerPivotRef,
  pedalCrankRef,
  lightweight = false,
  shirtColor,
  contactRig,
  rigKey,
  vehicleFrameRef,
  vehicleInstanceId,
  isDriven = false,
  avatarUrlOverride,
}) => {
  const appearance = useCharacterStore((s) => s.appearance);
  const effectiveAppearance = useMemo(
    () => (shirtColor ? { ...appearance, topColor: shirtColor } : appearance),
    [appearance, shirtColor]
  );
  const playerAvatarAsset = getCampusAsset('character.player.default');
  const selectedPlayerUrl = avatarFor(appearance.avatarId).url || playerAvatarAsset?.modelUrl;
  const trafficRiderUrl = shirtColor ? trafficRiderAvatarUrl(shirtColor) : null;
  const resolvedAvatarUrl = avatarUrlOverride ?? trafficRiderUrl ?? selectedPlayerUrl;

  const riderPoseRef = useRef<CharacterPose>(createNeutralPose());
  const riderRuntimeRef = useRef(createVehicleRiderRuntime());
  const fallbackMotionRef = useRef<VehicleMotionSample>(
    createVehicleMotionSample(
      mode === 'ride_bike' ? 'bicycle' : mode === 'drive_car' ? 'car' : 'motorcycle'
    )
  );
  const elapsedRef = useRef(0);
  const profileRef = useRef<AvatarSkeletonProfile | null>(null);

  const scratchRef = useRef({
    seatLocal: new THREE.Vector3(),
    seatWorld: new THREE.Vector3(),
    gripLocal: new THREE.Vector3(),
    gripWorld: new THREE.Vector3(),
    footLocal: new THREE.Vector3(),
    footDownLocal: new THREE.Vector3(),
    footWorld: new THREE.Vector3(),
    poleLocal: new THREE.Vector3(),
    poleWorld: new THREE.Vector3(),
    fwdLocal: new THREE.Vector3(),
    fwdWorld: new THREE.Vector3(),
    shoulderWorld: new THREE.Vector3(),
    headWorld: new THREE.Vector3(),
    hipWorld: new THREE.Vector3(),
    frameQuat: new THREE.Quaternion(),
  });

  const bodyRigRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const jointRefs = useMemo<CharacterJointRefs>(
    () => ({
      bodyRig: bodyRigRef,
      leftLeg: leftLegRef,
      rightLeg: rightLegRef,
      leftKnee: leftKneeRef,
      rightKnee: rightKneeRef,
      leftArm: leftArmRef,
      rightArm: rightArmRef,
    }),
    []
  );

  const getMotionSample = (): VehicleMotionSample => {
    if (vehicleInstanceId && liveVehicleMotionById[vehicleInstanceId]) {
      return liveVehicleMotionById[vehicleInstanceId];
    }
    const fm = fallbackMotionRef.current;
    if (isDriven && liveVehicleTransform.active) {
      fm.speedMs = liveVehicleTransform.speedMs;
      fm.maxSpeedMs = liveVehicleTransform.maxSpeedMs;
      fm.steerAngle = liveVehicleTransform.steerAngle;
      fm.leanAngle = liveVehicleTransform.leanAngle;
      fm.weightTransfer = liveVehicleTransform.weightTransfer;
      fm.isBraking = liveVehicleTransform.isBraking;
      fm.isReversing = liveVehicleTransform.speedMs < -0.2;
      fm.isPedaling = mode === 'ride_bike' && Math.abs(liveVehicleTransform.speedMs) > 0.2;
      fm.crankAngle = pedalCrankRef?.current?.rotation.x ?? elapsedRef.current * 4.2;
      return fm;
    }
    // Traffic / AI cruising riders
    fm.speedMs = mode === 'ride_bike' ? 4.8 : 11.0;
    fm.steerAngle = steerPivotRef?.current?.rotation.y ?? 0;
    fm.leanAngle = -fm.steerAngle * 0.45;
    fm.isPedaling = mode === 'ride_bike';
    fm.throttleLoad = 0.55;
    fm.crankAngle = pedalCrankRef?.current?.rotation.x ?? elapsedRef.current * 4.8;
    return fm;
  };

  useMemo(() => {
    computeCharacterPose(mode, 0, riderPoseRef.current);
  }, [mode]);

  useFrame((_, dt) => {
    const clampedDt = Math.min(dt, 0.05);
    elapsedRef.current += clampedDt;

    const activeRig = rigKey ? getCalibratedVehicleRig(rigKey) : contactRig;
    const motion = getMotionSample();
    if (pedalCrankRef?.current) {
      motion.crankAngle = pedalCrankRef.current.rotation.x;
    }

    if (activeRig) {
      const restHipH = profileRef.current?.restHipHeight ?? 0.962;
      stepVehicleRiderStateMachine(
        riderRuntimeRef.current,
        activeRig,
        motion,
        elapsedRef.current,
        clampedDt,
        restHipH
      );
      const p = riderRuntimeRef.current.currentPose;
      Object.assign(riderPoseRef.current, p);
    } else {
      const p = riderPoseRef.current;
      computeCharacterPose(mode, elapsedRef.current * 1.4, p);
      const clampedSteer = THREE.MathUtils.clamp(steerPivotRef?.current?.rotation.y ?? 0, -0.55, 0.55);
      p.torsoRoll = clampedSteer * 0.14;
      p.headYaw = (p.headYaw ?? 0) + clampedSteer * 0.32;
    }

    if ((lightweight && !trafficRiderUrl) || !resolvedAvatarUrl) {
      applyPoseToJoints(jointRefs, riderPoseRef.current);
    }
  });

  const applyContacts = (root: THREE.Object3D) => {
    const activeRig = rigKey ? getCalibratedVehicleRig(rigKey) : contactRig;
    const frame = vehicleFrameRef?.current;
    const parent = root.parent;
    if (!activeRig || !frame || !parent) return;

    const profile = getAvatarSkeletonProfile(root);
    profileRef.current = profile;
    if (!profile.isComplete) return;

    const rt = riderRuntimeRef.current;
    const motion = getMotionSample();
    const s = scratchRef.current;
    const posture = activeRig.posture;

    // 1. Align pelvis cleanly onto seat cushion with proportion-aware clearance
    s.seatLocal.set(
      activeRig.seat[0],
      activeRig.seat[1] + rt.pelvisOffsetY,
      activeRig.seat[2] + rt.pelvisOffsetZ
    );
    frame.localToWorld(s.seatWorld.copy(s.seatLocal));
    alignPelvisToSeat(root, profile, s.seatWorld, posture?.pelvisClearanceY ?? 0.084, 1.0);

    // Guard car cabin roof clearance for taller avatars
    if (posture?.cabinMaxHeadY && profile.head) {
      profile.head.getWorldPosition(s.headWorld);
      frame.worldToLocal(s.headWorld);
      const headTopEst = s.headWorld.y + 0.15;
      if (headTopEst > posture.cabinMaxHeadY) {
        const drop = headTopEst - posture.cabinMaxHeadY;
        s.seatLocal.y -= drop;
        frame.localToWorld(s.seatWorld.copy(s.seatLocal));
        alignPelvisToSeat(root, profile, s.seatWorld, posture.pelvisClearanceY, 1.0);
      }
    }

    frame.getWorldQuaternion(s.frameQuat);
    const steerRad = THREE.MathUtils.clamp(
      steerPivotRef?.current?.rotation.y ?? motion.steerAngle,
      -0.55,
      0.55
    );
    const elbowOutset = posture?.elbowOutset ?? 0.14;
    const kneeOutset = activeRig.kneeOutset ?? 0.2;

    // 2. Solve both arms onto steered handlebar grips / steering wheel rim
    for (const side of ['left', 'right'] as const) {
      const sign = side === 'left' ? 1 : -1;
      computeSteeredGripLocal(activeRig, side, steerRad, s.gripLocal);
      frame.localToWorld(s.gripWorld.copy(s.gripLocal));

      // Forward palm direction aligned with bar/wheel
      if (mode === 'drive_car') {
        s.fwdLocal.set(0, 0.25, 0.97).normalize();
      } else {
        s.fwdLocal.set(-sign * 0.16 * Math.sin(steerRad), -0.18, Math.cos(steerRad)).normalize();
      }
      s.fwdWorld.copy(s.fwdLocal).applyQuaternion(s.frameQuat);

      // Natural relaxed downward-outward elbow pole behind shoulder
      const armChain = side === 'left' ? profile.leftArm : profile.rightArm;
      if (armChain) {
        armChain.upper.getWorldPosition(s.shoulderWorld);
        frame.worldToLocal(s.shoulderWorld);
        s.poleLocal.set(
          s.shoulderWorld.x + sign * elbowOutset,
          s.shoulderWorld.y - 0.28,
          s.shoulderWorld.z - 0.18
        );
      } else {
        s.poleLocal.set(
          activeRig.seat[0] + sign * (0.22 + elbowOutset),
          activeRig.seat[1] + 0.18,
          activeRig.seat[2] - 0.15
        );
      }
      frame.localToWorld(s.poleWorld.copy(s.poleLocal));

      solveHandGripIK(
        profile,
        side,
        s.gripWorld,
        s.fwdWorld,
        s.poleWorld,
        rt.fingerCurl,
        rt.ikWeight
      );
    }

    // 3. Solve both legs onto pedals / footpegs / stationary ground foot-down
    const crankAngle = pedalCrankRef?.current?.rotation.x ?? motion.crankAngle;
    for (const side of ['left', 'right'] as const) {
      const sign = side === 'left' ? 1 : -1;
      if (mode === 'ride_bike' && activeRig.crank) {
        pedalContact(activeRig, side, crankAngle, s.footLocal);
      } else {
        const fp = side === 'left' ? activeRig.leftFoot : activeRig.rightFoot;
        s.footLocal.set(fp[0], fp[1], fp[2]);
      }

      // Blend stationary / stopping / reversing ground foot contact on 2-wheelers
      if (side === 'left' && activeRig.leftFootDown && rt.footDownBlend > 0.005) {
        s.footDownLocal.set(...activeRig.leftFootDown);
        if (rt.state === 'REVERSING') {
          const stepArc = Math.max(0, Math.sin(rt.reverseWalkPhase));
          s.footDownLocal.y += stepArc * 0.08;
          s.footDownLocal.z += Math.cos(rt.reverseWalkPhase) * 0.14;
        }
        s.footLocal.lerp(s.footDownLocal, rt.footDownBlend);
      } else if (
        side === 'right' &&
        activeRig.rightFootDown &&
        rt.state === 'REVERSING' &&
        mode !== 'drive_car'
      ) {
        s.footDownLocal.set(
          -activeRig.leftFootDown![0],
          activeRig.leftFootDown![1],
          activeRig.leftFootDown![2]
        );
        const stepArc = Math.max(0, Math.sin(rt.reverseWalkPhase + Math.PI));
        s.footDownLocal.y += stepArc * 0.08;
        s.footDownLocal.z += Math.cos(rt.reverseWalkPhase + Math.PI) * 0.14;
        s.footLocal.lerp(s.footDownLocal, rt.footDownBlend);
      }

      frame.localToWorld(s.footWorld.copy(s.footLocal));

      // Forward-and-slightly-outward anatomical knee pole
      const cornerKneeFlare =
        mode === 'ride_moto' && Math.sign(steerRad) === sign
          ? Math.abs(steerRad) * 0.14
          : 0;
      s.poleLocal.set(
        s.seatLocal.x + sign * (kneeOutset + cornerKneeFlare),
        s.seatLocal.y + 0.06,
        s.seatLocal.z + (s.footLocal.z - s.seatLocal.z) * 0.65 + 0.25
      );
      frame.localToWorld(s.poleWorld.copy(s.poleLocal));

      s.fwdLocal.set(0, mode === 'drive_car' ? 0.52 : 0.05, 1).normalize();
      s.fwdWorld.copy(s.fwdLocal).applyQuaternion(s.frameQuat);

      const scaleFactor = root.scale.y || 1;
      solveFootContactIK(
        profile,
        side,
        s.footWorld,
        s.poleWorld,
        s.fwdWorld,
        0.066 * scaleFactor,
        0.044 * scaleFactor,
        rt.ikWeight
      );

      if (import.meta.env.DEV && isDriven) {
        if (side === 'left') {
          liveVehicleIkDebug.leftFootWorld = [s.footWorld.x, s.footWorld.y, s.footWorld.z];
          liveVehicleIkDebug.leftKneePoleWorld = [s.poleWorld.x, s.poleWorld.y, s.poleWorld.z];
        } else {
          liveVehicleIkDebug.rightFootWorld = [s.footWorld.x, s.footWorld.y, s.footWorld.z];
          liveVehicleIkDebug.rightKneePoleWorld = [s.poleWorld.x, s.poleWorld.y, s.poleWorld.z];
        }
      }
    }

    if (import.meta.env.DEV && isDriven) {
      liveVehicleIkDebug.active = true;
      liveVehicleIkDebug.vehicleId = vehicleInstanceId ?? null;
      liveVehicleIkDebug.rigKey = rigKey ?? null;
      liveVehicleIkDebug.riderState = rt.state;
      liveVehicleIkDebug.footDownBlend = rt.footDownBlend;
      liveVehicleIkDebug.standingPedalBlend = rt.standingPedalBlend;
      liveVehicleIkDebug.seatWorld = [s.seatWorld.x, s.seatWorld.y, s.seatWorld.z];
      computeSteeredGripLocal(activeRig, 'left', steerRad, s.gripLocal);
      frame.localToWorld(s.gripWorld.copy(s.gripLocal));
      liveVehicleIkDebug.leftGripWorld = [s.gripWorld.x, s.gripWorld.y, s.gripWorld.z];
      computeSteeredGripLocal(activeRig, 'right', steerRad, s.gripLocal);
      frame.localToWorld(s.gripWorld.copy(s.gripLocal));
      liveVehicleIkDebug.rightGripWorld = [s.gripWorld.x, s.gripWorld.y, s.gripWorld.z];
      if (profile.hips) {
        profile.hips.getWorldPosition(s.hipWorld);
        liveVehicleIkDebug.hipWorld = [s.hipWorld.x, s.hipWorld.y, s.hipWorld.z];
      }
      if (profile.head) {
        profile.head.getWorldPosition(s.headWorld);
        liveVehicleIkDebug.headWorld = [s.headWorld.x, s.headWorld.y, s.headWorld.z];
      }
      liveVehicleIkDebug.riderRoot = root;
      liveVehicleIkDebug.vehicleFrame = frame;
    }
  };

  const fallbackCharacter = (
    <group position={[0, 0, 0]} scale={[0.98, 0.98, 0.98]}>
      <StylizedCharacterMesh appearance={effectiveAppearance} joints={jointRefs} castShadow={false} />
    </group>
  );

  useEffect(() => {
    if (!import.meta.env.DEV || !isDriven) return;
    return () => {
      liveVehicleIkDebug.active = false;
      liveVehicleIkDebug.riderRoot = null;
      liveVehicleIkDebug.vehicleFrame = null;
    };
  }, [isDriven]);

  return (
    <group position={offset}>
      {resolvedAvatarUrl && !(lightweight && !trafficRiderUrl) ? (
        <AvatarGltfView
          url={resolvedAvatarUrl}
          poseRef={riderPoseRef}
          scale={0.98}
          fallback={fallbackCharacter}
          animationLod={Boolean(trafficRiderUrl)}
          afterPose={contactRig || rigKey ? applyContacts : undefined}
        />
      ) : (
        fallbackCharacter
      )}
    </group>
  );
};

export interface VehiclePassengerSpec {
  modelUrl: string;
  scale: number;
}

export const SeatedPassengerRider: React.FC<{
  passenger: VehiclePassengerSpec;
  rig: VehiclePassengerContactRig;
  vehicleFrameRef: React.RefObject<THREE.Group>;
}> = ({ passenger, rig, vehicleFrameRef }) => {
  const poseRef = useRef<CharacterPose>(createNeutralPose());
  const elapsedRef = useRef(0);
  const contactScratch = useRef({
    seatWorld: new THREE.Vector3(),
    targetWorld: new THREE.Vector3(),
    poleLocal: new THREE.Vector3(),
    poleWorld: new THREE.Vector3(),
    fwdWorld: new THREE.Vector3(),
    frameQuat: new THREE.Quaternion(),
  });

  useFrame((_, dt) => {
    elapsedRef.current += Math.min(dt, 0.05);
    const p = poseRef.current;
    computeCharacterPose(rig.poseMode, elapsedRef.current * 1.1, p);
    p.torsoPitch = rig.torsoPitch;
    if (rig.poseMode === 'ride_moto_pillion') {
      p.headPitch = -0.09;
      p.headYaw = Math.sin(elapsedRef.current * 0.45) * 0.06;
    } else {
      p.headYaw = 0.08 + Math.sin(elapsedRef.current * 0.4) * 0.05;
    }
  });

  const applyPassengerContacts = (root: THREE.Object3D) => {
    const frame = vehicleFrameRef.current;
    const parent = root.parent;
    if (!frame || !parent) return;

    const profile = getAvatarSkeletonProfile(root);
    if (!profile.isComplete) return;

    const s = contactScratch.current;
    frame.getWorldQuaternion(s.frameQuat);
    frame.localToWorld(s.seatWorld.set(...rig.seat));
    alignPelvisToSeat(root, profile, s.seatWorld, rig.posture?.pelvisClearanceY ?? 0.08, 1.0);

    for (const side of ['left', 'right'] as const) {
      const sign = side === 'left' ? 1 : -1;
      const grip = side === 'left' ? rig.leftGrip : rig.rightGrip;
      frame.localToWorld(s.targetWorld.set(grip[0], grip[1], grip[2]));
      s.fwdWorld.set(0, 0.1, 1).normalize().applyQuaternion(s.frameQuat);
      s.poleLocal.set(
        rig.seat[0] + sign * 0.24,
        rig.seat[1] + 0.12,
        rig.seat[2] - 0.12
      );
      frame.localToWorld(s.poleWorld.copy(s.poleLocal));
      solveHandGripIK(profile, side, s.targetWorld, s.fwdWorld, s.poleWorld, 0.65, 1.0);

      const foot = side === 'left' ? rig.leftFoot : rig.rightFoot;
      frame.localToWorld(s.targetWorld.set(foot[0], foot[1], foot[2]));
      s.poleLocal.set(
        rig.seat[0] + sign * (rig.kneeOutset ?? 0.2),
        rig.seat[1] + 0.05,
        rig.seat[2] + (foot[2] - rig.seat[2]) * 0.65 + 0.22
      );
      frame.localToWorld(s.poleWorld.copy(s.poleLocal));
      s.fwdWorld.set(0, rig.poseMode === 'sit' ? 0.45 : 0.05, 1).normalize().applyQuaternion(s.frameQuat);
      const scaleFactor = root.scale.y || 1;
      solveFootContactIK(
        profile,
        side,
        s.targetWorld,
        s.poleWorld,
        s.fwdWorld,
        0.064 * scaleFactor,
        0.042 * scaleFactor,
        1.0
      );
    }
  };

  return (
    <group>
      <AvatarGltfView
        url={passenger.modelUrl}
        poseRef={poseRef}
        scale={Math.min(1.0, passenger.scale)}
        fallback={null}
        animationLod
        afterPose={applyPassengerContacts}
      />
    </group>
  );
};

/* -------------------------------------------------------------------------- */
/*  1. Motorcycle GLB View (Ducati XDiavel S & Sports Bike)                    */
/* -------------------------------------------------------------------------- */
interface MotorcycleGltfViewProps {
  url: string;
  fallback: React.ReactNode;
  tiltGroupRef: React.RefObject<THREE.Group>;
  steerPivotRef: React.RefObject<THREE.Group>;
  frontWheelRef: React.RefObject<THREE.Group>;
  rearWheelRef: React.RefObject<THREE.Group>;
  isDriven: boolean;
  hideRider?: boolean;
  animateWheels?: boolean;
  showRider?: boolean;
  lightweightRider?: boolean;
  riderAccentColor?: string;
  scale?: number;
  yOffset?: number;
  passenger?: VehiclePassengerSpec | null;
  vehicleInstanceId?: string;
}

const MotorcycleGltfInner: React.FC<Omit<MotorcycleGltfViewProps, 'fallback'>> = ({
  url,
  tiltGroupRef,
  steerPivotRef,
  frontWheelRef,
  rearWheelRef,
  isDriven,
  hideRider = false,
  animateWheels,
  showRider,
  lightweightRider = false,
  riderAccentColor,
  scale = 0.94,
  yOffset = 0,
  passenger = null,
  vehicleInstanceId,
}) => {
  const shouldAnimate = animateWheels ?? isDriven;
  const shouldRenderRider = showRider ?? (isDriven && !hideRider);
  const rigKey = resolveVehicleRigKey(url, 'motorcycle');
  const gltf = useGLTF(url);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const nodesRef = useRef<{
    fSteer: THREE.Object3D | null;
    fSpin: THREE.Object3D | null;
    bSpin: THREE.Object3D | null;
    fSusp: THREE.Object3D | null;
    bSusp: THREE.Object3D | null;
    fSuspBaseY: number;
    bSuspBaseY: number;
    rig: WheelPivotRig | null;
  }>({
    fSteer: null,
    fSpin: null,
    bSpin: null,
    fSusp: null,
    bSusp: null,
    fSuspBaseY: 0,
    bSuspBaseY: 0,
    rig: null,
  });

  useEffect(() => {
    const isSportsBike = url.includes('sports_bike');
    const isDucati = url.includes('ducati');
    cloned.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        // Hide Sketchfab baked headlight-beam cone mesh that protrudes 0.5m in front of the Ducati
        if (isDucati && m.name.includes('lights_position_front_and_back_glows')) {
          m.visible = false;
          return;
        }
        m.castShadow = !isSportsBike;
        m.receiveShadow = true;
      }
    });

    let rig: WheelPivotRig | null = null;
    let fSteer = cloned.getObjectByName('bone_wheel_F_steer') ?? null;
    let fSpin =
      cloned.getObjectByName('bone_wheel_F_rotation') ??
      cloned.getObjectByName('Wheel_F') ??
      null;
    let bSpin =
      cloned.getObjectByName('bone_wheel_B_rotation') ??
      cloned.getObjectByName('Wheel_B') ??
      null;
    const fSusp = cloned.getObjectByName('bone_wheel_F_suspension') ?? null;
    const bSusp = cloned.getObjectByName('bone_wheel_B_suspension') ?? null;

    if (isSportsBike && !fSpin && !bSpin) {
      rig = buildSportsBikeWheelRig(cloned);
      fSteer = rig.flSteer ?? null;
      fSpin = rig.flSpin ?? null;
      bSpin = rig.rlSpin ?? null;
    }

    nodesRef.current = {
      fSteer,
      fSpin,
      bSpin,
      fSusp,
      bSusp,
      fSuspBaseY: fSusp?.position.y ?? 0,
      bSuspBaseY: bSusp?.position.y ?? 0,
      rig,
    };

    return () => {
      if (rig) {
        for (const g of rig.disposables) g.dispose();
      }
    };
  }, [cloned, url]);

  useFrame(() => {
    if (!shouldAnimate) return;
    const n = nodesRef.current;
    if (n.fSteer && steerPivotRef.current) {
      n.fSteer.rotation.y = steerPivotRef.current.rotation.y;
    }
    if (n.fSpin && frontWheelRef.current) {
      n.fSpin.rotation.x = frontWheelRef.current.rotation.x;
    }
    if (n.bSpin && rearWheelRef.current) {
      n.bSpin.rotation.x = rearWheelRef.current.rotation.x;
    }
    if (n.fSusp && frontWheelRef.current) {
      n.fSusp.position.y = n.fSuspBaseY + frontWheelRef.current.position.y;
    }
    if (n.bSusp && rearWheelRef.current) {
      n.bSusp.position.y = n.bSuspBaseY + rearWheelRef.current.position.y;
    }
  });

  const activeRig = getCalibratedVehicleRig(rigKey);

  return (
    <group ref={tiltGroupRef} position={[0, -0.56, 0]}>
      <group ref={steerPivotRef} visible={false} />
      <group ref={frontWheelRef} visible={false} />
      <group ref={rearWheelRef} visible={false} />
      <VehicleContactShadow width={1.15} length={2.35} />
      <primitive object={cloned} position={[0, yOffset, 0]} scale={[scale, scale, scale]} />
      {shouldRenderRider && (
        <SeatedAvatarRider
          offset={[0, 0, 0]}
          mode="ride_moto"
          steerPivotRef={steerPivotRef}
          lightweight={lightweightRider}
          shirtColor={riderAccentColor}
          contactRig={activeRig}
          rigKey={rigKey}
          vehicleFrameRef={tiltGroupRef}
          vehicleInstanceId={vehicleInstanceId}
          isDriven={isDriven}
        />
      )}
      {isDriven && shouldRenderRider && <VehicleContactMarkers rig={activeRig} rigKey={rigKey} />}
      {passenger && (
        <SeatedPassengerRider
          passenger={passenger}
          rig={getPassengerContactRig(url, 'motorcycle')}
          vehicleFrameRef={tiltGroupRef}
        />
      )}
    </group>
  );
};

export const MotorcycleGltfView: React.FC<MotorcycleGltfViewProps> = ({ fallback, ...rest }) => (
  <VehicleGlbErrorBoundary fallback={fallback}>
    <Suspense fallback={fallback}>
      <MotorcycleGltfInner {...rest} />
    </Suspense>
  </VehicleGlbErrorBoundary>
);

/* -------------------------------------------------------------------------- */
/*  2. Bicycle GLB View (Huffy Del Lusso, cm-scale 0.0102)                    */
/* -------------------------------------------------------------------------- */
interface BicycleGltfViewProps {
  url: string;
  fallback: React.ReactNode;
  tiltGroupRef: React.RefObject<THREE.Group>;
  steerPivotRef: React.RefObject<THREE.Group>;
  frontWheelRef: React.RefObject<THREE.Group>;
  rearWheelRef: React.RefObject<THREE.Group>;
  pedalCrankRef: React.RefObject<THREE.Group>;
  isDriven: boolean;
  hideRider?: boolean;
  animateWheels?: boolean;
  showRider?: boolean;
  lightweightRider?: boolean;
  riderAccentColor?: string;
  scale?: number;
  yOffset?: number;
  vehicleInstanceId?: string;
}

const BicycleGltfInner: React.FC<Omit<BicycleGltfViewProps, 'fallback'>> = ({
  url,
  tiltGroupRef,
  steerPivotRef,
  frontWheelRef,
  rearWheelRef,
  pedalCrankRef,
  isDriven,
  hideRider = false,
  animateWheels,
  showRider,
  lightweightRider = false,
  riderAccentColor,
  scale = 0.0102,
  yOffset = 0.007,
  vehicleInstanceId,
}) => {
  const shouldAnimate = animateWheels ?? isDriven;
  const shouldRenderRider = showRider ?? (isDriven && !hideRider);
  const gltf = useGLTF(url);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const rigRef = useRef<WheelPivotRig | null>(null);

  useEffect(() => {
    cloned.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.receiveShadow = true;
      }
    });
    const rig = buildBicycleWheelRig(cloned);
    rigRef.current = rig;
    return () => {
      for (const g of rig.disposables) g.dispose();
    };
  }, [cloned]);

  useFrame(() => {
    if (!shouldAnimate) return;
    const rig = rigRef.current;
    if (!rig) return;
    if (rig.flSteer && steerPivotRef.current) {
      rig.flSteer.rotation.y = steerPivotRef.current.rotation.y;
    }
    if (rig.flSpin && frontWheelRef.current) {
      rig.flSpin.rotation.x = -frontWheelRef.current.rotation.x;
    }
    if (rig.rlSpin && rearWheelRef.current) {
      rig.rlSpin.rotation.x = -rearWheelRef.current.rotation.x;
    }
    if (rig.pedalCrank && pedalCrankRef.current) {
      const crankX = pedalCrankRef.current.rotation.x;
      rig.pedalCrank.rotation.x = -crankX;
      if (rig.pedalLSpindle) rig.pedalLSpindle.rotation.x = crankX;
      if (rig.pedalRSpindle) rig.pedalRSpindle.rotation.x = crankX;
    }
  });

  const activeRig = getCalibratedVehicleRig('huffy');

  return (
    <group ref={tiltGroupRef} position={[0, -0.56, 0]}>
      <group ref={steerPivotRef} visible={false} />
      <group ref={frontWheelRef} visible={false} />
      <group ref={rearWheelRef} visible={false} />
      <group ref={pedalCrankRef} visible={false} />
      <VehicleContactShadow width={0.95} length={2.1} />
      {/* Rotate Huffy Del Lusso 180° around Y so front wheel & handlebars point +Z forward */}
      <group position={[0, yOffset, 0]} rotation={[0, Math.PI, 0]}>
        <primitive object={cloned} scale={[scale, scale, scale]} />
      </group>
      {shouldRenderRider && (
        <SeatedAvatarRider
          offset={[0, 0, 0]}
          mode="ride_bike"
          steerPivotRef={steerPivotRef}
          pedalCrankRef={pedalCrankRef}
          lightweight={lightweightRider}
          shirtColor={riderAccentColor}
          contactRig={activeRig}
          rigKey="huffy"
          vehicleFrameRef={tiltGroupRef}
          vehicleInstanceId={vehicleInstanceId}
          isDriven={isDriven}
        />
      )}
      {isDriven && shouldRenderRider && <VehicleContactMarkers rig={activeRig} rigKey="huffy" />}
    </group>
  );
};

export const BicycleGltfView: React.FC<BicycleGltfViewProps> = ({ fallback, ...rest }) => (
  <VehicleGlbErrorBoundary fallback={fallback}>
    <Suspense fallback={fallback}>
      <BicycleGltfInner {...rest} />
    </Suspense>
  </VehicleGlbErrorBoundary>
);

/* -------------------------------------------------------------------------- */
/*  3. Car GLB View (CarConcept, 1979 Camaro Z28, Jeep Wrangler)              */
/* -------------------------------------------------------------------------- */
interface CarGltfViewProps {
  url: string;
  fallback: React.ReactNode;
  tiltGroupRef: React.RefObject<THREE.Group>;
  flWheelPivotRef: React.RefObject<THREE.Group>;
  frWheelPivotRef: React.RefObject<THREE.Group>;
  flWheelSpinRef: React.RefObject<THREE.Group>;
  frWheelSpinRef: React.RefObject<THREE.Group>;
  rlWheelSpinRef: React.RefObject<THREE.Group>;
  rrWheelSpinRef: React.RefObject<THREE.Group>;
  flSuspRef?: React.RefObject<THREE.Group>;
  frSuspRef?: React.RefObject<THREE.Group>;
  rlSuspRef?: React.RefObject<THREE.Group>;
  rrSuspRef?: React.RefObject<THREE.Group>;
  isDriven: boolean;
  isBraking: boolean;
  animateWheels?: boolean;
  scale?: number;
  yOffset?: number;
  hideDriver?: boolean;
  passenger?: VehiclePassengerSpec | null;
  vehicleInstanceId?: string;
}

const CarGltfInner: React.FC<Omit<CarGltfViewProps, 'fallback'>> = ({
  url,
  tiltGroupRef,
  flWheelPivotRef,
  frWheelPivotRef,
  flWheelSpinRef,
  frWheelSpinRef,
  rlWheelSpinRef,
  rrWheelSpinRef,
  flSuspRef,
  frSuspRef,
  rlSuspRef,
  rrSuspRef,
  isDriven,
  isBraking,
  animateWheels,
  scale = 0.95,
  yOffset = 0.152,
  hideDriver = false,
  passenger = null,
  vehicleInstanceId,
}) => {
  const shouldAnimate = animateWheels ?? isDriven;
  const rigKey = resolveVehicleRigKey(url, 'car');
  const gltf = useGLTF(url);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const swAxisScratch = useMemo(() => new THREE.Vector3(), []);

  const rigRef = useRef<{
    rig: WheelPivotRig | null;
    tailMats: THREE.MeshStandardMaterial[];
    suspBaseY: [number, number, number, number];
  }>({
    rig: null,
    tailMats: [],
    suspBaseY: [0, 0, 0, 0],
  });

  useEffect(() => {
    const isHeavyCar = url.includes('jeep_wrangler');
    const tailMats: THREE.MeshStandardMaterial[] = [];
    cloned.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow =
          !isHeavyCar &&
          (m.name.startsWith('Body') || m.name.includes('body') || m.name.includes('Bodypaint'));
        m.receiveShadow = true;
        if (
          (m.name === 'BodyTaillights' || m.name.includes('tail_light')) &&
          m.material &&
          !Array.isArray(m.material)
        ) {
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          m.material = mat;
          tailMats.push(mat);
        }
      }
    });

    const rig = buildCarWheelRig(cloned, url);
    rigRef.current = {
      rig,
      tailMats,
      suspBaseY: [
        rig.flSusp?.position.y ?? 0,
        rig.frSusp?.position.y ?? 0,
        rig.rlSusp?.position.y ?? 0,
        rig.rrSusp?.position.y ?? 0,
      ],
    };

    return () => {
      for (const mat of tailMats) mat.dispose();
      for (const g of rig.disposables) g.dispose();
    };
  }, [cloned, url]);

  useFrame(() => {
    if (!shouldAnimate) return;
    const { rig, suspBaseY } = rigRef.current;
    if (!rig) return;

    const steerL = flWheelPivotRef.current?.rotation.y ?? 0;
    const steerR = frWheelPivotRef.current?.rotation.y ?? steerL;
    if (rig.flSteer) rig.flSteer.rotation.y = steerL;
    if (rig.frSteer) rig.frSteer.rotation.y = steerR;

    // Rotate interior steering wheel smoothly around column axis
    const activeCal = getCalibratedVehicleRig(rigKey);
    if (rig.steeringWheel && activeCal.steeringAxis) {
      const sa = activeCal.steeringAxis;
      swAxisScratch.set(sa.axis[0], sa.axis[1], sa.axis[2]).normalize();
      const angle = -THREE.MathUtils.clamp(steerL * (sa.ratio ?? 2.0), -1.05, 1.05);
      rig.steeringWheel.quaternion.setFromAxisAngle(swAxisScratch, angle);
    }

    if (rig.flSpin && flWheelSpinRef.current) rig.flSpin.rotation.x = flWheelSpinRef.current.rotation.x;
    if (rig.frSpin && frWheelSpinRef.current) rig.frSpin.rotation.x = frWheelSpinRef.current.rotation.x;
    if (rig.rlSpin && rlWheelSpinRef.current) rig.rlSpin.rotation.x = rlWheelSpinRef.current.rotation.x;
    if (rig.rrSpin && rrWheelSpinRef.current) rig.rrSpin.rotation.x = rrWheelSpinRef.current.rotation.x;

    const baseWheelY = 0.34;
    if (rig.flSusp && flSuspRef?.current) {
      rig.flSusp.position.y = suspBaseY[0] + (flSuspRef.current.position.y - baseWheelY);
    }
    if (rig.frSusp && frSuspRef?.current) {
      rig.frSusp.position.y = suspBaseY[1] + (frSuspRef.current.position.y - baseWheelY);
    }
    if (rig.rlSusp && rlSuspRef?.current) {
      rig.rlSusp.position.y = suspBaseY[2] + (rlSuspRef.current.position.y - baseWheelY);
    }
    if (rig.rrSusp && rrSuspRef?.current) {
      rig.rrSusp.position.y = suspBaseY[3] + (rrSuspRef.current.position.y - baseWheelY);
    }
  });

  useEffect(() => {
    for (const mat of rigRef.current.tailMats) {
      mat.emissiveIntensity = isBraking ? 3.0 : isDriven ? 1.1 : 0.3;
    }
  }, [isBraking, isDriven]);

  const activeRig = getCalibratedVehicleRig(rigKey);

  return (
    <group ref={tiltGroupRef} position={[0, -0.72, 0]}>
      <group ref={flSuspRef} position={[0, 0.34, 0]}>
        <group ref={flWheelPivotRef} visible={false}>
          <group ref={flWheelSpinRef} />
        </group>
      </group>
      <group ref={frSuspRef} position={[0, 0.34, 0]}>
        <group ref={frWheelPivotRef} visible={false}>
          <group ref={frWheelSpinRef} />
        </group>
      </group>
      <group ref={rlSuspRef} position={[0, 0.34, 0]}>
        <group ref={rlWheelSpinRef} visible={false} />
      </group>
      <group ref={rrSuspRef} position={[0, 0.34, 0]}>
        <group ref={rrWheelSpinRef} visible={false} />
      </group>
      <VehicleContactShadow width={2.4} length={4.8} />
      <primitive object={cloned} position={[0, yOffset, 0]} scale={[scale, scale, scale]} />
      {isDriven && !hideDriver && (
        <SeatedAvatarRider
          offset={[0, 0, 0]}
          mode="drive_car"
          steerPivotRef={flWheelPivotRef}
          contactRig={activeRig}
          rigKey={rigKey}
          vehicleFrameRef={tiltGroupRef}
          vehicleInstanceId={vehicleInstanceId}
          isDriven
        />
      )}
      {isDriven && !hideDriver && <VehicleContactMarkers rig={activeRig} rigKey={rigKey} />}
      {passenger && (
        <SeatedPassengerRider
          passenger={passenger}
          rig={getPassengerContactRig(url, 'car')}
          vehicleFrameRef={tiltGroupRef}
        />
      )}
    </group>
  );
};

export const CarGltfView: React.FC<CarGltfViewProps> = ({ fallback, ...rest }) => (
  <VehicleGlbErrorBoundary fallback={fallback}>
    <Suspense fallback={fallback}>
      <CarGltfInner {...rest} />
    </Suspense>
  </VehicleGlbErrorBoundary>
);
