import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { getCampusAsset } from '../assets/campusAssetRegistry';
import { audioManager } from '../audio/audioManager';
import { liveMultiplayerRuntime } from '../multiplayer/multiplayerStore';
import { liveRaceRuntime } from '../racing/raceStore';
import { livePlayerTransform, liveVehicleTransform, QUALITY_PRESETS, useGameStore } from '../state/gameStore';
import { INITIAL_TRAFFIC_SEEDS, liveTrafficPositions, TrafficSpawnSeed } from './trafficRoutes';
import { BicycleMesh } from './BicycleMesh';
import { CarMesh } from './CarMesh';
import { MotorcycleMesh } from './MotorcycleMesh';
import { BicycleGltfView, CarGltfView, MotorcycleGltfView } from './VehicleGltfViews';

const VISUAL_RADIUS_M = 95;
const GLB_LOD_RADIUS_M = 44;
const PHYSICS_RADIUS_M = 65;

interface SharedTrafficHandles {
  glbGroup: THREE.Group | null;
  lodGroup: THREE.Group | null;
  tiltGroup: THREE.Group | null;
  steerPivot: THREE.Group | null;
  frontWheel: THREE.Group | null;
  rearWheel: THREE.Group | null;
  pedalCrank: THREE.Group | null;
  flWheelPivot: THREE.Group | null;
  frWheelPivot: THREE.Group | null;
  flWheelSpin: THREE.Group | null;
  frWheelSpin: THREE.Group | null;
  rlWheelSpin: THREE.Group | null;
  rrWheelSpin: THREE.Group | null;
}

const SharedTrafficEntity: React.FC<{
  seed: TrafficSpawnSeed;
  useGlb: boolean;
  setGroupRef: (el: THREE.Group | null) => void;
  setRbRef: (el: RapierRigidBody | null) => void;
  registerHandles: (h: SharedTrafficHandles) => void;
}> = React.memo(({ seed, useGlb, setGroupRef, setRbRef, registerHandles }) => {
  const glbGroupRef = useRef<THREE.Group>(null);
  const lodGroupRef = useRef<THREE.Group>(null);
  const tiltGroupRef = useRef<THREE.Group>(null);
  const steerPivotRef = useRef<THREE.Group>(null);
  const frontWheelRef = useRef<THREE.Group>(null);
  const rearWheelRef = useRef<THREE.Group>(null);
  const pedalCrankRef = useRef<THREE.Group>(null);
  const flWheelPivotRef = useRef<THREE.Group>(null);
  const frWheelPivotRef = useRef<THREE.Group>(null);
  const flWheelSpinRef = useRef<THREE.Group>(null);
  const frWheelSpinRef = useRef<THREE.Group>(null);
  const rlWheelSpinRef = useRef<THREE.Group>(null);
  const rrWheelSpinRef = useRef<THREE.Group>(null);

  useEffect(() => {
    registerHandles({
      get glbGroup() { return glbGroupRef.current; },
      get lodGroup() { return lodGroupRef.current; },
      get tiltGroup() { return tiltGroupRef.current; },
      get steerPivot() { return steerPivotRef.current; },
      get frontWheel() { return frontWheelRef.current; },
      get rearWheel() { return rearWheelRef.current; },
      get pedalCrank() { return pedalCrankRef.current; },
      get flWheelPivot() { return flWheelPivotRef.current; },
      get frWheelPivot() { return frWheelPivotRef.current; },
      get flWheelSpin() { return flWheelSpinRef.current; },
      get frWheelSpin() { return frWheelSpinRef.current; },
      get rlWheelSpin() { return rlWheelSpinRef.current; },
      get rrWheelSpin() { return rrWheelSpinRef.current; },
    });
  }, [registerHandles]);

  const halfExtents: [number, number, number] =
    seed.kind === 'car'
      ? [0.88, 0.62, 1.88]
      : seed.kind === 'motorcycle'
        ? [0.35, 0.56, 0.96]
        : [0.26, 0.54, 0.78];

  const assetEntry = getCampusAsset(seed.assetId);
  const allowGlb = Boolean(assetEntry?.modelUrl) && useGlb;
  const baseLiftY = seed.kind === 'car' ? 0.72 : 0.56;

  const renderVisual = () => {
    if (seed.kind === 'car') {
      const fallback = (
        <CarMesh
          accentColor={seed.accentColor}
          isDriven={false}
          wheelRadius={0.34}
          flWheelPivotRef={flWheelPivotRef}
          frWheelPivotRef={frWheelPivotRef}
          flWheelSpinRef={flWheelSpinRef}
          frWheelSpinRef={frWheelSpinRef}
          rlWheelSpinRef={rlWheelSpinRef}
          rrWheelSpinRef={rrWheelSpinRef}
          tiltGroupRef={tiltGroupRef}
        />
      );
      return allowGlb && assetEntry?.modelUrl ? (
        <>
          <group ref={glbGroupRef}>
            <CarGltfView
              url={assetEntry.modelUrl}
              fallback={fallback}
              tiltGroupRef={tiltGroupRef}
              flWheelPivotRef={flWheelPivotRef}
              frWheelPivotRef={frWheelPivotRef}
              flWheelSpinRef={flWheelSpinRef}
              frWheelSpinRef={frWheelSpinRef}
              rlWheelSpinRef={rlWheelSpinRef}
              rrWheelSpinRef={rrWheelSpinRef}
              isDriven={false}
              animateWheels
              isBraking={false}
              scale={assetEntry.transform.scale?.[0] ?? 0.84}
              yOffset={assetEntry.transform.position[1]}
            />
          </group>
          <group ref={lodGroupRef} visible={false}>{fallback}</group>
        </>
      ) : (
        fallback
      );
    }

    if (seed.kind === 'motorcycle') {
      const fallback = (
        <MotorcycleMesh
          accentColor={seed.accentColor}
          isDriven={false}
          wheelRadius={0.33}
          frontWheelRef={frontWheelRef}
          rearWheelRef={rearWheelRef}
          steerPivotRef={steerPivotRef}
          tiltGroupRef={tiltGroupRef}
        />
      );
      return allowGlb && assetEntry?.modelUrl ? (
        <>
          <group ref={glbGroupRef}>
            <MotorcycleGltfView
              url={assetEntry.modelUrl}
              fallback={fallback}
              tiltGroupRef={tiltGroupRef}
              steerPivotRef={steerPivotRef}
              frontWheelRef={frontWheelRef}
              rearWheelRef={rearWheelRef}
              isDriven={false}
              animateWheels
              showRider
              lightweightRider
              riderAccentColor={seed.accentColor}
              scale={assetEntry.transform.scale?.[0] ?? 0.78}
              yOffset={assetEntry.transform.position[1]}
            />
          </group>
          <group ref={lodGroupRef} visible={false}>{fallback}</group>
        </>
      ) : (
        fallback
      );
    }

    const fallback = (
      <BicycleMesh
        accentColor={seed.accentColor}
        isDriven={false}
        wheelRadius={0.32}
        frontWheelRef={frontWheelRef}
        rearWheelRef={rearWheelRef}
        steerPivotRef={steerPivotRef}
        tiltGroupRef={tiltGroupRef}
        pedalCrankRef={pedalCrankRef}
      />
    );
    return allowGlb && assetEntry?.modelUrl ? (
      <>
        <group ref={glbGroupRef}>
          <BicycleGltfView
            url={assetEntry.modelUrl}
            fallback={fallback}
            tiltGroupRef={tiltGroupRef}
            steerPivotRef={steerPivotRef}
            frontWheelRef={frontWheelRef}
            rearWheelRef={rearWheelRef}
            pedalCrankRef={pedalCrankRef}
            isDriven={false}
            animateWheels
            showRider
            riderAccentColor={seed.accentColor}
            yOffset={assetEntry.transform.position[1]}
          />
        </group>
        <group ref={lodGroupRef} visible={false}>{fallback}</group>
      </>
    ) : (
      fallback
    );
  };

  return (
    <>
      <RigidBody
        ref={setRbRef}
        name={`shared_traffic_${seed.id}`}
        type="kinematicPosition"
        position={[0, -25, 0]}
        colliders={false}
      >
        <CuboidCollider args={halfExtents} name={`shared_traffic_col_${seed.id}`} />
      </RigidBody>
      <group ref={setGroupRef} visible={false}>
        <group position={[0, baseLiftY, 0]}>{renderVisual()}</group>
      </group>
    </>
  );
});

export const SharedTrafficWorld: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const reducedVehicleMemory = useGameStore((state) => state.lowMemoryMode);
  const useGlb = QUALITY_PRESETS[graphicsQuality].useHighDetailVehicleGlb && !reducedVehicleMemory;
  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const rbRefs = useRef<(RapierRigidBody | null)[]>([]);
  const handlesRef = useRef<(SharedTrafficHandles | null)[]>([]);
  const quatScratch = useRef(new THREE.Quaternion());
  const yAxis = useRef(new THREE.Vector3(0, 1, 0));

  useEffect(() => {
    return () => {
      for (const s of INITIAL_TRAFFIC_SEEDS) {
        delete liveTrafficPositions[s.id];
      }
      audioManager.updateNearestTrafficAudio(false, 999, 0);
    };
  }, []);

  useFrame(() => {
    const nowPerf = performance.now();
    const refX = liveVehicleTransform.active ? liveVehicleTransform.x : livePlayerTransform.x;
    const refZ = liveVehicleTransform.active ? liveVehicleTransform.z : livePlayerTransform.z;
    let nearestDist = 999;
    let nearestSpeedKmh = 0;

    for (let i = 0; i < INITIAL_TRAFFIC_SEEDS.length; i++) {
      const seed = INITIAL_TRAFFIC_SEEDS[i];
      const sampled = liveMultiplayerRuntime.trafficSyncBuffer.sampleAgent(seed.id, nowPerf);
      const grp = groupRefs.current[i];
      const rb = rbRefs.current[i];
      const isCampusRoute = seed.routeId.startsWith('campus_');
      const suppressedByRace =
        liveRaceRuntime.active &&
        ((liveRaceRuntime.activeRaceId === 'race_ring_road_moto_gp' && isCampusRoute) ||
          (liveRaceRuntime.activeRaceId !== 'race_ring_road_moto_gp' && !isCampusRoute));
      if (!sampled || suppressedByRace) {
        if (grp) grp.visible = false;
        continue;
      }

      liveTrafficPositions[seed.id] = {
        x: sampled.x,
        y: sampled.y,
        z: sampled.z,
        yaw: sampled.yaw,
        speedMs: sampled.speedMs,
        kind: seed.kind,
      };

      const dist = Math.hypot(sampled.x - refX, sampled.z - refZ);
      if (seed.kind !== 'bicycle' && dist < nearestDist) {
        nearestDist = dist;
        nearestSpeedKmh = Math.abs(sampled.speedMs) * 3.6;
      }

      if (grp) {
        grp.visible = dist <= VISUAL_RADIUS_M;
        if (grp.visible) {
          grp.position.set(sampled.x, 0, sampled.z);
          grp.rotation.y = sampled.yaw;
          const h = handlesRef.current[i];
          if (h) {
            const showGlb = dist <= GLB_LOD_RADIUS_M;
            if (h.glbGroup) h.glbGroup.visible = showGlb;
            if (h.lodGroup) h.lodGroup.visible = !showGlb;
            if (seed.kind === 'car') {
              if (h.flWheelPivot) h.flWheelPivot.rotation.y = sampled.steerAngle;
              if (h.frWheelPivot) h.frWheelPivot.rotation.y = sampled.steerAngle;
              if (h.flWheelSpin) h.flWheelSpin.rotation.x = sampled.wheelSpin;
              if (h.frWheelSpin) h.frWheelSpin.rotation.x = sampled.wheelSpin;
              if (h.rlWheelSpin) h.rlWheelSpin.rotation.x = sampled.wheelSpin;
              if (h.rrWheelSpin) h.rrWheelSpin.rotation.x = sampled.wheelSpin;
              if (h.tiltGroup) {
                h.tiltGroup.rotation.z = THREE.MathUtils.clamp(-sampled.steerAngle * 0.12, -0.06, 0.06);
              }
            } else {
              if (h.steerPivot) h.steerPivot.rotation.y = sampled.steerAngle;
              if (h.frontWheel) h.frontWheel.rotation.x = sampled.wheelSpin;
              if (h.rearWheel) h.rearWheel.rotation.x = sampled.wheelSpin;
              if (h.pedalCrank) h.pedalCrank.rotation.x = sampled.wheelSpin * 0.68;
              if (h.tiltGroup) {
                const leanScale = Math.min(1, sampled.speedMs / 10);
                h.tiltGroup.rotation.z = THREE.MathUtils.clamp(-sampled.steerAngle * 0.55 * leanScale, -0.32, 0.32);
              }
            }
          }
        }
      }

      if (rb) {
        if (dist <= PHYSICS_RADIUS_M) {
          rb.setNextKinematicTranslation({ x: sampled.x, y: sampled.y, z: sampled.z });
          quatScratch.current.setFromAxisAngle(yAxis.current, sampled.yaw);
          rb.setNextKinematicRotation(quatScratch.current);
        } else {
          rb.setNextKinematicTranslation({ x: sampled.x, y: -25, z: sampled.z });
        }
      }
    }

    audioManager.updateNearestTrafficAudio(nearestDist < 26, nearestDist, nearestSpeedKmh);
  });

  return (
    <group name="shared-traffic-world">
      {INITIAL_TRAFFIC_SEEDS.map((seed, idx) => (
        <SharedTrafficEntity
          key={seed.id}
          seed={seed}
          useGlb={useGlb}
          setGroupRef={(el) => { groupRefs.current[idx] = el; }}
          setRbRef={(el) => { rbRefs.current[idx] = el; }}
          registerHandles={(h) => { handlesRef.current[idx] = h; }}
        />
      ))}
    </group>
  );
};
