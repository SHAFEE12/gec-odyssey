import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useCharacterStore } from '../character/characterStore';
import { assetManager } from '../assets/assetManager';
import { getCampusAsset } from '../assets/campusAssetRegistry';
import { AvatarGltfView } from '../character/AvatarGltfView';
import {
  applyPoseToJoints,
  CharacterJointRefs,
  StylizedCharacterMesh,
} from '../character/StylizedCharacterMesh';
import { computeCharacterPose, createNeutralPose } from '../character/characterAnimator';
import { CharacterPose } from '../character/characterTypes';
import { trafficRiderAvatarUrl } from '../npc/npcAvatarSelection';
import { pedalContact, getPassengerContactRig, solveLegContact, solveLimbContact, VehicleContactRig, VehiclePassengerContactRig, VEHICLE_CONTACT_RIGS } from './vehicleContactRig';
import {
  buildBicycleWheelRig,
  buildCarWheelRig,
  buildSportsBikeWheelRig,
  WheelPivotRig,
} from './wheelRigHelper';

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

const VehicleContactMarkers: React.FC<{ rig: VehicleContactRig }> = ({ rig }) => {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let unsubscribe: (() => void) | undefined;
    let active = true;
    void import('../dev/devDebugStore').then(({ useDevDebugStore }) => {
      if (!active) return;
      setEnabled(useDevDebugStore.getState().showVehicleContacts);
      unsubscribe = useDevDebugStore.subscribe((state) => setEnabled(state.showVehicleContacts));
    });
    return () => { active = false; unsubscribe?.(); };
  }, []);
  if (!import.meta.env.DEV || !enabled) return null;
  return <group name="vehicle-contact-anchors">
    {([['seat', rig.seat, '#eab308'], ['left-grip', rig.leftGrip, '#38bdf8'], ['right-grip', rig.rightGrip, '#38bdf8'], ['left-foot', rig.leftFoot, '#fb7185'], ['right-foot', rig.rightFoot, '#fb7185']] as const).map(([name, point, color]) =>
      <mesh key={name} name={name} position={point}><sphereGeometry args={[0.035, 8, 6]} /><meshBasicMaterial color={color} depthTest={false} /></mesh>)}
  </group>;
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
/*  Seated Avatar Rider for Motorcycles & Bicycles (replaces boxy dummy)      */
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
  vehicleFrameRef?: React.RefObject<THREE.Group>;
}

export const SeatedAvatarRider: React.FC<SeatedAvatarRiderProps> = ({
  offset,
  mode,
  steerPivotRef,
  pedalCrankRef,
  armReachDelta = 0,
  lightweight = false,
  shirtColor,
  contactRig,
  vehicleFrameRef,
}) => {
  const appearance = useCharacterStore((s) => s.appearance);
  const effectiveAppearance = useMemo(
    () => (shirtColor ? { ...appearance, topColor: shirtColor } : appearance),
    [appearance, shirtColor]
  );
  const playerAvatarAsset = getCampusAsset('character.player.default');
  const trafficRiderUrl = shirtColor ? trafficRiderAvatarUrl(shirtColor) : null;
  const riderPoseRef = useRef<CharacterPose>(createNeutralPose());
  const elapsedRef = useRef(0);
  const contactScratch = useRef({ seat: new THREE.Vector3(), hip: new THREE.Vector3(), target: new THREE.Vector3(), pole: new THREE.Vector3(), localSeat: new THREE.Vector3(), localHip: new THREE.Vector3(), root: null as THREE.Object3D | null, hips: null as THREE.Object3D | null });
  const applyContacts = (root: THREE.Object3D) => {
    const frame = vehicleFrameRef?.current;
    const parent = root.parent;
    if (!contactRig || !frame || !parent) return;
    const s = contactScratch.current;
    if (s.root !== root) {
      s.root = root;
      s.hips = root.getObjectByName('Hips') ?? null;
    }
    if (!s.hips) return;
    root.updateWorldMatrix(true, true);
    frame.localToWorld(s.seat.set(...contactRig.seat));
    s.hips.getWorldPosition(s.hip);
    s.localSeat.copy(s.seat);
    s.localHip.copy(s.hip);
    parent.worldToLocal(s.localSeat);
    parent.worldToLocal(s.localHip);
    root.position.add(s.localSeat.sub(s.localHip));
    root.updateWorldMatrix(true, true);

    const steer = THREE.MathUtils.clamp(steerPivotRef?.current?.rotation.y ?? 0, -0.55, 0.55);
    for (const side of ['left', 'right'] as const) {
      const grip = side === 'left' ? contactRig.leftGrip : contactRig.rightGrip;
      const centerZ = mode === 'ride_bike' ? 0.02 : mode === 'drive_car' ? grip[2] : 0.29;
      const z = grip[2] - centerZ;
      s.target.set(grip[0] * Math.cos(steer) + z * Math.sin(steer), grip[1], centerZ + z * Math.cos(steer) - grip[0] * Math.sin(steer));
      frame.localToWorld(s.target);
      solveLimbContact(root, side === 'left' ? 'LeftArm' : 'RightArm', side === 'left' ? 'LeftForeArm' : 'RightForeArm', side === 'left' ? 'LeftHand' : 'RightHand', s.target);
      pedalContact(contactRig, side, pedalCrankRef?.current?.rotation.x ?? elapsedRef.current * 4.2, s.target);
      if (contactRig.kneeOutset) {
        // Target the ankle above the pedal/peg so the shoe sole rests on it.
        s.target.y += 0.06;
        s.target.z -= 0.045;
        s.pole.set(contactRig.seat[0] + (side === 'left' ? 1 : -1) * contactRig.kneeOutset,
          contactRig.seat[1] - 0.24, contactRig.seat[2] + (s.target.z - contactRig.seat[2]) * 0.4);
        frame.localToWorld(s.pole);
      }
      frame.localToWorld(s.target);
      if (contactRig.kneeOutset) solveLegContact(root, side, s.target, s.pole);
      else solveLimbContact(root, side === 'left' ? 'LeftUpLeg' : 'RightUpLeg', side === 'left' ? 'LeftLeg' : 'RightLeg', side === 'left' ? 'LeftFoot' : 'RightFoot', s.target);
    }
  };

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

  useMemo(() => {
    computeCharacterPose(mode, 0, riderPoseRef.current);
  }, [mode]);

  useFrame((_, dt) => {
    elapsedRef.current += Math.min(dt, 0.05);
    const cycle =
      mode === 'ride_bike'
        ? pedalCrankRef?.current?.rotation.x ?? elapsedRef.current * 4.2
        : elapsedRef.current * 1.4;
    const p = riderPoseRef.current;
    computeCharacterPose(mode, cycle, p);

    const steer = steerPivotRef?.current?.rotation.y ?? 0;
    const clampedSteer = Math.max(-0.55, Math.min(0.55, steer));
    p.leftArmX += armReachDelta + clampedSteer * 0.14;
    p.rightArmX += armReachDelta - clampedSteer * 0.14;
    p.torsoRoll = clampedSteer * 0.14;
    p.headYaw = (p.headYaw ?? 0) + clampedSteer * 0.32;

    if ((lightweight && !trafficRiderUrl) || (!trafficRiderUrl && !playerAvatarAsset?.modelUrl)) {
      applyPoseToJoints(jointRefs, p);
    }
  });

  const fallbackCharacter = (
    <group position={[0, 0, 0]} scale={[0.98, 0.98, 0.98]}>
      <StylizedCharacterMesh appearance={effectiveAppearance} joints={jointRefs} castShadow={false} />
    </group>
  );

  return (
    <group position={offset}>
      {(trafficRiderUrl || (!lightweight && playerAvatarAsset?.modelUrl)) ? (
        <AvatarGltfView
          url={trafficRiderUrl ?? playerAvatarAsset!.modelUrl!}
          poseRef={riderPoseRef}
          scale={0.98}
          fallback={fallbackCharacter}
          animationLod={Boolean(trafficRiderUrl)}
          afterPose={contactRig ? applyContacts : undefined}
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
    seat: new THREE.Vector3(),
    hip: new THREE.Vector3(),
    target: new THREE.Vector3(),
    pole: new THREE.Vector3(),
    localSeat: new THREE.Vector3(),
    localHip: new THREE.Vector3(),
    root: null as THREE.Object3D | null,
    hips: null as THREE.Object3D | null,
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
    const s = contactScratch.current;
    if (s.root !== root) {
      s.root = root;
      s.hips = root.getObjectByName('Hips') ?? null;
    }
    if (!s.hips) return;

    root.updateWorldMatrix(true, true);
    frame.localToWorld(s.seat.set(...rig.seat));
    s.hips.getWorldPosition(s.hip);
    s.localSeat.copy(s.seat);
    s.localHip.copy(s.hip);
    parent.worldToLocal(s.localSeat);
    parent.worldToLocal(s.localHip);
    root.position.add(s.localSeat.sub(s.localHip));
    root.updateWorldMatrix(true, true);

    for (const side of ['left', 'right'] as const) {
      const grip = side === 'left' ? rig.leftGrip : rig.rightGrip;
      s.target.set(grip[0], grip[1], grip[2]);
      frame.localToWorld(s.target);
      solveLimbContact(
        root,
        side === 'left' ? 'LeftArm' : 'RightArm',
        side === 'left' ? 'LeftForeArm' : 'RightForeArm',
        side === 'left' ? 'LeftHand' : 'RightHand',
        s.target
      );

      const foot = side === 'left' ? rig.leftFoot : rig.rightFoot;
      s.target.set(foot[0], foot[1] + 0.055, foot[2] - 0.04);
      frame.localToWorld(s.target);
      if (rig.kneeOutset) {
        s.pole.set(
          rig.seat[0] + (side === 'left' ? 1 : -1) * rig.kneeOutset,
          rig.seat[1] - 0.22,
          rig.seat[2] + (foot[2] - rig.seat[2]) * 0.48
        );
        frame.localToWorld(s.pole);
        solveLegContact(root, side, s.target, s.pole);
      } else {
        solveLimbContact(
          root,
          side === 'left' ? 'LeftUpLeg' : 'RightUpLeg',
          side === 'left' ? 'LeftLeg' : 'RightLeg',
          side === 'left' ? 'LeftFoot' : 'RightFoot',
          s.target
        );
      }
    }
  };

  return (
    <group>
      <AvatarGltfView
        url={passenger.modelUrl}
        poseRef={poseRef}
        scale={passenger.scale}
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
  scale = 0.78,
  yOffset = 0,
  passenger = null,
}) => {
  const shouldAnimate = animateWheels ?? isDriven;
  const shouldRenderRider = showRider ?? (isDriven && !hideRider);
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
    cloned.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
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

  return (
    <group ref={tiltGroupRef} position={[0, -0.56, 0]}>
      <group ref={steerPivotRef} visible={false} />
      <group ref={frontWheelRef} visible={false} />
      <group ref={rearWheelRef} visible={false} />
      <VehicleContactShadow width={1.2} length={2.5} />
      <primitive object={cloned} position={[0, yOffset, 0]} scale={[scale, scale, scale]} />
      {shouldRenderRider && (
        <SeatedAvatarRider
          offset={[0, 0.05, -0.22]}
          mode="ride_moto"
          steerPivotRef={steerPivotRef}
          armReachDelta={url.includes('sports_bike') ? -0.16 : 0}
          lightweight={lightweightRider}
          shirtColor={riderAccentColor}
          contactRig={url.includes('sports_bike') ? VEHICLE_CONTACT_RIGS.sports : VEHICLE_CONTACT_RIGS.xdiavel}
          vehicleFrameRef={tiltGroupRef}
        />
      )}
      {isDriven && shouldRenderRider && <VehicleContactMarkers rig={url.includes('sports_bike') ? VEHICLE_CONTACT_RIGS.sports : VEHICLE_CONTACT_RIGS.xdiavel} />}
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
/*  2. Bicycle GLB View (Huffy Del Lusso, cm-scale 0.0095)                    */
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
  yOffset?: number;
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
  yOffset = 0.01,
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
      // Huffy GLB is rotated Math.PI around Y so wheel spin around local +X is negated to roll forward (+Z)
      rig.flSpin.rotation.x = -frontWheelRef.current.rotation.x;
    }
    if (rig.rlSpin && rearWheelRef.current) {
      rig.rlSpin.rotation.x = -rearWheelRef.current.rotation.x;
    }
    if (rig.pedalCrank && pedalCrankRef.current) {
      const crankX = pedalCrankRef.current.rotation.x;
      rig.pedalCrank.rotation.x = -crankX;
      // Keep both pedals horizontal as the crankset orbits
      if (rig.pedalLSpindle) rig.pedalLSpindle.rotation.x = crankX;
      if (rig.pedalRSpindle) rig.pedalRSpindle.rotation.x = crankX;
    }
  });

  return (
    <group ref={tiltGroupRef} position={[0, -0.56, 0]}>
      <group ref={steerPivotRef} visible={false} />
      <group ref={frontWheelRef} visible={false} />
      <group ref={rearWheelRef} visible={false} />
      <group ref={pedalCrankRef} visible={false} />
      <VehicleContactShadow width={0.95} length={2.1} />
      {/* Rotate Huffy Del Lusso 180° around Y so front wheel & handlebars point +Z forward */}
      <group position={[0, yOffset, 0]} rotation={[0, Math.PI, 0]}>
        <primitive object={cloned} scale={[0.0095, 0.0095, 0.0095]} />
      </group>
      {shouldRenderRider && (
        <SeatedAvatarRider
          offset={[0, -0.035, -0.27]}
          mode="ride_bike"
          steerPivotRef={steerPivotRef}
          pedalCrankRef={pedalCrankRef}
          lightweight={lightweightRider}
          shirtColor={riderAccentColor}
          contactRig={VEHICLE_CONTACT_RIGS.huffy}
          vehicleFrameRef={tiltGroupRef}
        />
      )}
      {isDriven && shouldRenderRider && <VehicleContactMarkers rig={VEHICLE_CONTACT_RIGS.huffy} />}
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
  scale = 0.84,
  yOffset = 0.41,
  hideDriver = false,
  passenger = null,
}) => {
  const shouldAnimate = animateWheels ?? isDriven;
  const gltf = useGLTF(url);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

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

    if (rig.flSpin && flWheelSpinRef.current) rig.flSpin.rotation.x = flWheelSpinRef.current.rotation.x;
    if (rig.frSpin && frWheelSpinRef.current) rig.frSpin.rotation.x = frWheelSpinRef.current.rotation.x;
    if (rig.rlSpin && rlWheelSpinRef.current) rig.rlSpin.rotation.x = rlWheelSpinRef.current.rotation.x;
    if (rig.rrSpin && rrWheelSpinRef.current) rig.rrSpin.rotation.x = rrWheelSpinRef.current.rotation.x;

    // Sync real suspension vertical offsets relative to wheel rest height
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
      {isDriven && !hideDriver && !url.includes('jeep_wrangler') && (
        <SeatedAvatarRider
          offset={[0, 0, 0]}
          mode="drive_car"
          steerPivotRef={flWheelPivotRef}
          contactRig={url.includes('camaro') ? VEHICLE_CONTACT_RIGS.camaro : VEHICLE_CONTACT_RIGS.conceptCar}
          vehicleFrameRef={tiltGroupRef}
        />
      )}
      {isDriven && !hideDriver && !url.includes('jeep_wrangler') && (
        <VehicleContactMarkers rig={url.includes('camaro') ? VEHICLE_CONTACT_RIGS.camaro : VEHICLE_CONTACT_RIGS.conceptCar} />
      )}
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
