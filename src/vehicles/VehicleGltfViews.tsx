import React, { Component, Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useCharacterStore } from '../character/characterStore';
import { assetManager } from '../assets/assetManager';
import { getCampusAsset } from '../assets/campusAssetRegistry';
import { AvatarGltfView } from '../character/AvatarGltfView';
import { StylizedCharacterMesh } from '../character/StylizedCharacterMesh';
import { computeCharacterPose, createNeutralPose } from '../character/characterAnimator';
import { CharacterPose } from '../character/characterTypes';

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
  mode: 'ride_moto' | 'ride_bike';
  steerPivotRef?: React.RefObject<THREE.Group>;
  pedalCrankRef?: React.RefObject<THREE.Group>;
  armReachDelta?: number;
}

export const SeatedAvatarRider: React.FC<SeatedAvatarRiderProps> = ({
  offset,
  mode,
  steerPivotRef,
  pedalCrankRef,
  armReachDelta = 0,
}) => {
  const appearance = useCharacterStore((s) => s.appearance);
  const playerAvatarAsset = getCampusAsset('character.player.default');
  const riderPoseRef = useRef<CharacterPose>(createNeutralPose());
  const elapsedRef = useRef(0);

  // Initialize exact riding pose immediately so rider never flashes standing/T-pose on mount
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

    // Subtle handlebar turn counter-reach + cornering gaze look-ahead
    const steer = steerPivotRef?.current?.rotation.y ?? 0;
    const clampedSteer = Math.max(-0.55, Math.min(0.55, steer));
    p.leftArmX += armReachDelta + clampedSteer * 0.14;
    p.rightArmX += armReachDelta - clampedSteer * 0.14;
    p.torsoRoll = clampedSteer * 0.14;
    p.headYaw = (p.headYaw ?? 0) + clampedSteer * 0.32;
  });

  const fallbackCharacter = (
    <group position={[0, 0.72, 0]} scale={[0.9, 0.9, 0.9]}>
      <StylizedCharacterMesh appearance={appearance} />
    </group>
  );

  return (
    <group position={offset}>
      {playerAvatarAsset?.modelUrl ? (
        <AvatarGltfView
          url={playerAvatarAsset.modelUrl}
          poseRef={riderPoseRef}
          scale={0.9}
          fallback={fallbackCharacter}
        />
      ) : (
        fallbackCharacter
      )}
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
  scale?: number;
  yOffset?: number;
}

const MotorcycleGltfInner: React.FC<Omit<MotorcycleGltfViewProps, 'fallback'>> = ({
  url,
  tiltGroupRef,
  steerPivotRef,
  frontWheelRef,
  rearWheelRef,
  isDriven,
  scale = 0.78,
  yOffset = 0,
}) => {
  const gltf = useGLTF(url);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const nodesRef = useRef<{
    fSteer: THREE.Object3D | null;
    fSpin: THREE.Object3D | null;
    bSpin: THREE.Object3D | null;
  }>({ fSteer: null, fSpin: null, bSpin: null });

  useEffect(() => {
    const isHeavyMoto = url.includes('sports_bike');
    cloned.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = !isHeavyMoto;
        m.receiveShadow = true;
      }
    });
    nodesRef.current = {
      fSteer: cloned.getObjectByName('bone_wheel_F_steer') ?? null,
      fSpin: cloned.getObjectByName('bone_wheel_F_rotation') ?? cloned.getObjectByName('Wheel_F') ?? null,
      bSpin: cloned.getObjectByName('bone_wheel_B_rotation') ?? cloned.getObjectByName('Wheel_B') ?? null,
    };
  }, [cloned, url]);

  useFrame(() => {
    if (!isDriven) return;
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
  });

  return (
    <group ref={tiltGroupRef} position={[0, -0.56, 0]}>
      <group ref={steerPivotRef} visible={false} />
      <group ref={frontWheelRef} visible={false} />
      <group ref={rearWheelRef} visible={false} />
      <VehicleContactShadow width={1.2} length={2.5} />
      <primitive object={cloned} position={[0, yOffset, 0]} scale={[scale, scale, scale]} />
      {isDriven && (
        <SeatedAvatarRider
          offset={[0, 0.05, -0.22]}
          mode="ride_moto"
          steerPivotRef={steerPivotRef}
          armReachDelta={url.includes('sports_bike') ? -0.16 : 0}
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
  yOffset = 0.01,
}) => {
  const gltf = useGLTF(url);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  useEffect(() => {
    cloned.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.receiveShadow = true;
      }
    });
  }, [cloned]);

  return (
    <group ref={tiltGroupRef} position={[0, -0.56, 0]}>
      <group ref={steerPivotRef} visible={false} />
      <group ref={frontWheelRef} visible={false} />
      <group ref={rearWheelRef} visible={false} />
      <group ref={pedalCrankRef} visible={false} />
      <VehicleContactShadow width={0.95} length={2.1} />
      <primitive object={cloned} position={[0, yOffset, 0]} scale={[0.0095, 0.0095, 0.0095]} />
      {isDriven && (
        <SeatedAvatarRider
          offset={[0, 0.16, -0.22]}
          mode="ride_bike"
          steerPivotRef={steerPivotRef}
          pedalCrankRef={pedalCrankRef}
        />
      )}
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
  isDriven: boolean;
  isBraking: boolean;
  scale?: number;
  yOffset?: number;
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
  isDriven,
  isBraking,
  scale = 0.84,
  yOffset = 0.41,
}) => {
  const gltf = useGLTF(url);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  const wheelRefs = useRef<{
    flPivot: THREE.Object3D[];
    frPivot: THREE.Object3D[];
    flSpin: THREE.Object3D[];
    frSpin: THREE.Object3D[];
    rlSpin: THREE.Object3D[];
    rrSpin: THREE.Object3D[];
    tailMats: THREE.MeshStandardMaterial[];
    useYUpSteer: boolean;
  }>({
    flPivot: [],
    frPivot: [],
    flSpin: [],
    frSpin: [],
    rlSpin: [],
    rrSpin: [],
    tailMats: [],
    useYUpSteer: false,
  });

  useEffect(() => {
    const isCamaro = url.includes('camaro');
    const flRim = cloned.getObjectByName(isCamaro ? 'che_camaroz28_79_lod0_wheel_rim_' : 'WheelFrontL');
    const frRim = cloned.getObjectByName(isCamaro ? 'che_camaroz28_79_lod0_wheel_rim_002' : 'WheelFrontR');
    const rlRim = cloned.getObjectByName(isCamaro ? 'che_camaroz28_79_lod0_wheel_rim_001' : 'WheelRearL');
    const rrRim = cloned.getObjectByName(isCamaro ? 'che_camaroz28_79_lod0_wheel_rim_003' : 'WheelRearR');

    const flTire = isCamaro ? cloned.getObjectByName('che_camaroz28_79_wheel_wheel_tire_') : cloned.getObjectByName('WheelFrontLRim');
    const frTire = isCamaro ? cloned.getObjectByName('che_camaroz28_79_wheel_wheel_tire_002') : cloned.getObjectByName('WheelFrontRRim');
    const rlTire = isCamaro ? cloned.getObjectByName('che_camaroz28_79_wheel_wheel_tire_001') : cloned.getObjectByName('WheelRearLRim');
    const rrTire = isCamaro ? cloned.getObjectByName('che_camaroz28_79_wheel_wheel_tire_003') : cloned.getObjectByName('WheelRearRRim');

    if (!isCamaro) {
      if (flRim) flRim.rotation.z = 0;
      if (frRim) frRim.rotation.z = 0;
    }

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

    const compact = (arr: (THREE.Object3D | undefined)[]) =>
      arr.filter((x): x is THREE.Object3D => Boolean(x));

    wheelRefs.current = {
      flPivot: compact(isCamaro ? [flRim, flTire] : [flRim]),
      frPivot: compact(isCamaro ? [frRim, frTire] : [frRim]),
      flSpin: compact(isCamaro ? [flRim, flTire] : [flTire ?? flRim]),
      frSpin: compact(isCamaro ? [frRim, frTire] : [frTire ?? frRim]),
      rlSpin: compact(isCamaro ? [rlRim, rlTire] : [rlTire ?? rlRim]),
      rrSpin: compact(isCamaro ? [rrRim, rrTire] : [rrTire ?? rrRim]),
      tailMats,
      useYUpSteer: isCamaro,
    };

    return () => {
      for (const mat of tailMats) {
        mat.dispose();
      }
    };
  }, [cloned, url]);

  useFrame(() => {
    if (!isDriven) return;
    const w = wheelRefs.current;
    const steerY = flWheelPivotRef.current?.rotation.y ?? 0;
    const spinX = flWheelSpinRef.current?.rotation.x ?? 0;
    for (const o of w.flPivot) {
      if (w.useYUpSteer) o.rotation.y = steerY;
      else o.rotation.z = steerY;
    }
    for (const o of w.frPivot) {
      if (w.useYUpSteer) o.rotation.y = frWheelPivotRef.current?.rotation.y ?? steerY;
      else o.rotation.z = frWheelPivotRef.current?.rotation.y ?? steerY;
    }
    for (const o of w.flSpin) o.rotation.x = spinX;
    for (const o of w.frSpin) o.rotation.x = frWheelSpinRef.current?.rotation.x ?? spinX;
    for (const o of w.rlSpin) o.rotation.x = rlWheelSpinRef.current?.rotation.x ?? spinX;
    for (const o of w.rrSpin) o.rotation.x = rrWheelSpinRef.current?.rotation.x ?? spinX;
  });

  useEffect(() => {
    for (const mat of wheelRefs.current.tailMats) {
      mat.emissiveIntensity = isBraking ? 3.0 : isDriven ? 1.1 : 0.3;
    }
  }, [isBraking, isDriven]);

  return (
    <group ref={tiltGroupRef} position={[0, -0.72, 0]}>
      <group ref={flWheelPivotRef} visible={false}>
        <group ref={flWheelSpinRef} />
      </group>
      <group ref={frWheelPivotRef} visible={false}>
        <group ref={frWheelSpinRef} />
      </group>
      <group ref={rlWheelSpinRef} visible={false} />
      <group ref={rrWheelSpinRef} visible={false} />
      <VehicleContactShadow width={2.4} length={4.8} />
      <primitive object={cloned} position={[0, yOffset, 0]} scale={[scale, scale, scale]} />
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
