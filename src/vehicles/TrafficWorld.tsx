import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import {
  livePlayerTransform,
  liveVehicleTransform,
  QUALITY_PRESETS,
  useGameStore,
} from '../state/gameStore';
import { getCampusAsset } from '../assets/campusAssetRegistry';
import { liveRaceRuntime } from '../racing/raceStore';
import { audioManager } from '../audio/audioManager';
import { BicycleMesh } from './BicycleMesh';
import { CarMesh } from './CarMesh';
import { MotorcycleMesh } from './MotorcycleMesh';
import {
  BicycleGltfView,
  CarGltfView,
  MotorcycleGltfView,
} from './VehicleGltfViews';
import {
  createVehicleMotionSample,
  liveVehicleMotionById,
} from './vehicleAnimationStateMachine';
import {
  createTrafficAgent,
  INITIAL_TRAFFIC_SEEDS,
  liveTrafficPositions,
  stepTrafficAgent,
  TrafficAgentState,
  TrafficObstacle,
} from './trafficRoutes';

import { useMultiplayerStore } from '../multiplayer/multiplayerStore';

const VISUAL_RADIUS_M = 95;
const GLB_LOD_RADIUS_M = 44;
const PHYSICS_RADIUS_M = 65;

interface AgentAnimHandles {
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

interface TrafficAgentEntityProps {
  agent: TrafficAgentState;
  isNight: boolean;
  useGlb: boolean;
  setGroupRef: (el: THREE.Group | null) => void;
  setRbRef: (el: RapierRigidBody | null) => void;
  registerHandles: (handles: AgentAnimHandles) => void;
}

const TrafficAgentEntity: React.FC<TrafficAgentEntityProps> = React.memo(
  ({ agent, isNight, useGlb, setGroupRef, setRbRef, registerHandles }) => {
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
        get glbGroup() {
          return glbGroupRef.current;
        },
        get lodGroup() {
          return lodGroupRef.current;
        },
        get tiltGroup() {
          return tiltGroupRef.current;
        },
        get steerPivot() {
          return steerPivotRef.current;
        },
        get frontWheel() {
          return frontWheelRef.current;
        },
        get rearWheel() {
          return rearWheelRef.current;
        },
        get pedalCrank() {
          return pedalCrankRef.current;
        },
        get flWheelPivot() {
          return flWheelPivotRef.current;
        },
        get frWheelPivot() {
          return frWheelPivotRef.current;
        },
        get flWheelSpin() {
          return flWheelSpinRef.current;
        },
        get frWheelSpin() {
          return frWheelSpinRef.current;
        },
        get rlWheelSpin() {
          return rlWheelSpinRef.current;
        },
        get rrWheelSpin() {
          return rrWheelSpinRef.current;
        },
      });
    }, [registerHandles]);

    const halfExtents: [number, number, number] =
      agent.kind === 'car'
        ? [0.88, 0.62, 1.88]
        : agent.kind === 'motorcycle'
          ? [0.35, 0.56, 0.96]
          : [0.26, 0.54, 0.78];

    const assetEntry = getCampusAsset(agent.assetId);
    const allowGlb = Boolean(assetEntry?.modelUrl) && useGlb;
    const baseLiftY = agent.kind === 'car' ? 0.72 : 0.56;

    const renderVehicleVisual = () => {
      if (agent.kind === 'car') {
        const carFallback = (
          <CarMesh
            accentColor={agent.accentColor}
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
        if (allowGlb && assetEntry?.modelUrl) {
          return (
            <>
              <group ref={glbGroupRef}>
                <CarGltfView
                  url={assetEntry.modelUrl}
                  fallback={carFallback}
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
                  scale={assetEntry.transform.scale?.[0] ?? 0.95}
                  yOffset={assetEntry.transform.position[1]}
                  vehicleInstanceId={agent.id}
                />
              </group>
              <group ref={lodGroupRef} visible={false}>
                {carFallback}
              </group>
            </>
          );
        }
        return carFallback;
      }

      if (agent.kind === 'motorcycle') {
        const motoFallback = (
          <MotorcycleMesh
            accentColor={agent.accentColor}
            isDriven={false}
            wheelRadius={0.33}
            frontWheelRef={frontWheelRef}
            rearWheelRef={rearWheelRef}
            steerPivotRef={steerPivotRef}
            tiltGroupRef={tiltGroupRef}
          />
        );
        if (allowGlb && assetEntry?.modelUrl) {
          return (
            <>
              <group ref={glbGroupRef}>
                <MotorcycleGltfView
                  url={assetEntry.modelUrl}
                  fallback={motoFallback}
                  tiltGroupRef={tiltGroupRef}
                  steerPivotRef={steerPivotRef}
                  frontWheelRef={frontWheelRef}
                  rearWheelRef={rearWheelRef}
                  isDriven={false}
                  animateWheels
                  showRider
                  lightweightRider
                  riderAccentColor={agent.accentColor}
                  scale={assetEntry.transform.scale?.[0] ?? 0.94}
                  yOffset={assetEntry.transform.position[1]}
                  vehicleInstanceId={agent.id}
                />
              </group>
              <group ref={lodGroupRef} visible={false}>
                {motoFallback}
              </group>
            </>
          );
        }
        return motoFallback;
      }

      const bikeFallback = (
        <BicycleMesh
          accentColor={agent.accentColor}
          isDriven={false}
          wheelRadius={0.32}
          frontWheelRef={frontWheelRef}
          rearWheelRef={rearWheelRef}
          steerPivotRef={steerPivotRef}
          tiltGroupRef={tiltGroupRef}
          pedalCrankRef={pedalCrankRef}
        />
      );
      if (allowGlb && assetEntry?.modelUrl) {
        return (
          <>
            <group ref={glbGroupRef}>
              <BicycleGltfView
                url={assetEntry.modelUrl}
                fallback={bikeFallback}
                tiltGroupRef={tiltGroupRef}
                steerPivotRef={steerPivotRef}
                frontWheelRef={frontWheelRef}
                rearWheelRef={rearWheelRef}
                pedalCrankRef={pedalCrankRef}
                isDriven={false}
                animateWheels
                showRider
                riderAccentColor={agent.accentColor}
                scale={assetEntry.transform.scale?.[0] ?? 0.0102}
                yOffset={assetEntry.transform.position[1]}
                vehicleInstanceId={agent.id}
              />
            </group>
            <group ref={lodGroupRef} visible={false}>
              {bikeFallback}
            </group>
          </>
        );
      }
      return bikeFallback;
    };

    return (
      <>
        <RigidBody
          ref={setRbRef}
          name={`traffic_vehicle_${agent.id}`}
          type="kinematicPosition"
          position={[agent.x, agent.y, agent.z]}
          colliders={false}
        >
          <CuboidCollider args={halfExtents} name={`traffic_collider_${agent.id}`} />
        </RigidBody>
        <group ref={setGroupRef} position={[agent.x, 0, agent.z]}>
          <group position={[0, baseLiftY, 0]}>{renderVehicleVisual()}</group>
          {isNight && agent.kind !== 'bicycle' && (
            <mesh
              position={[0, 0.07, agent.kind === 'car' ? 4.4 : 3.4]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <coneGeometry args={[agent.kind === 'car' ? 1.9 : 1.3, 6.2, 10, 1, true]} />
              <meshBasicMaterial
                color="#fff3c4"
                transparent
                opacity={0.11}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
        </group>
      </>
    );
  }
);

/**
 * Autonomous road traffic manager reusing the repository's real GLB vehicles & seated riders,
 * with distance-activated Rapier colliders, spatial audio, and active-race suppression.
 */
export const TrafficWorld: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const mpMode = useMultiplayerStore((s) => s.mode);
  const period = useGameStore((s) => s.clockDisplay.period);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const reducedVehicleMemory = useGameStore((state) => state.lowMemoryMode);
  const useHighDetailVehicleGlb = QUALITY_PRESETS[graphicsQuality].useHighDetailVehicleGlb && !reducedVehicleMemory;
  const isNight = period === 'night' || period === 'evening' || liveRaceRuntime.forceNightMode;

  const agentsRef = useRef<TrafficAgentState[]>(
    INITIAL_TRAFFIC_SEEDS.map((seed) => createTrafficAgent(seed))
  );
  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const rbRefs = useRef<(RapierRigidBody | null)[]>([]);
  const handlesRef = useRef<(AgentAnimHandles | null)[]>([]);
  const obstaclesScratchRef = useRef<TrafficObstacle[]>([]);
  const quatScratch = useRef(new THREE.Quaternion());
  const yAxis = useRef(new THREE.Vector3(0, 1, 0));

  useEffect(() => {
    for (const a of agentsRef.current) {
      liveVehicleMotionById[a.id] = createVehicleMotionSample(a.kind);
    }
    return () => {
      for (const a of agentsRef.current) {
        delete liveTrafficPositions[a.id];
        delete liveVehicleMotionById[a.id];
      }
      audioManager.updateNearestTrafficAudio(false, 999, 0);
    };
  }, []);

  useFrame((_, delta) => {
    if (mpMode === 'multiplayer' || phase !== 'playing') {
      audioManager.updateNearestTrafficAudio(false, 999, 0);
      return;
    }
    const dt = Math.min(delta, 0.05);
    const agents = agentsRef.current;
    const raceActive = liveRaceRuntime.active;
    const activeRaceId = liveRaceRuntime.activeRaceId;
    const refX = liveVehicleTransform.active ? liveVehicleTransform.x : livePlayerTransform.x;
    const refZ = liveVehicleTransform.active ? liveVehicleTransform.z : livePlayerTransform.z;

    const obs = obstaclesScratchRef.current;
    obs.length = 0;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      obs.push({
        id: a.id,
        x: a.x,
        z: a.z,
        speedMs: a.speedMs,
        vx: Math.sin(a.yaw) * a.speedMs,
        vz: Math.cos(a.yaw) * a.speedMs,
        kind: a.kind,
      });
    }
    if (liveVehicleTransform.active) {
      obs.push({
        id: 'player_vehicle',
        x: liveVehicleTransform.x,
        z: liveVehicleTransform.z,
        speedMs: Math.abs(liveVehicleTransform.speedMs),
        vx: Math.sin(liveVehicleTransform.yaw) * liveVehicleTransform.speedMs,
        vz: Math.cos(liveVehicleTransform.yaw) * liveVehicleTransform.speedMs,
        kind: liveVehicleTransform.kind,
      });
    } else {
      obs.push({
        id: 'player_foot',
        x: livePlayerTransform.x,
        z: livePlayerTransform.z,
        speedMs: 0,
        vx: 0,
        vz: 0,
        kind: 'pedestrian',
      });
    }

    let nearestDist = 999;
    let nearestSpeedKmh = 0;

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const isCampusRoute = a.routeId.startsWith('campus_');
      const suppressedByRace =
        raceActive &&
        ((activeRaceId === 'race_campus_ring' && isCampusRoute) ||
          (activeRaceId !== 'race_campus_ring' && !isCampusRoute));

      const grp = groupRefs.current[i];
      const rb = rbRefs.current[i];

      if (suppressedByRace) {
        delete liveTrafficPositions[a.id];
        if (grp) grp.visible = false;
        if (rb) rb.setNextKinematicTranslation({ x: a.x, y: -25, z: a.z });
        continue;
      }

      stepTrafficAgent(a, obs, dt);

      liveTrafficPositions[a.id] = {
        x: a.x,
        y: a.y,
        z: a.z,
        yaw: a.yaw,
        speedMs: a.speedMs,
        kind: a.kind,
      };
      const m = liveVehicleMotionById[a.id];
      if (m) {
        m.kind = a.kind;
        m.speedMs = a.speedMs;
        m.steerAngle = a.steerAngle;
        m.leanAngle = a.kind === 'car' ? 0 : THREE.MathUtils.clamp(-a.steerAngle * 0.55 * Math.min(1, a.speedMs / 10), -0.32, 0.32);
        m.throttleLoad = a.speedMs > 1 ? 0.5 : 0;
        m.isBraking = a.speedMs < 0.8;
        m.isPedaling = a.kind === 'bicycle' && a.speedMs > 0.4;
        m.crankAngle = a.wheelSpin * 0.68;
      }

      const dist = Math.hypot(a.x - refX, a.z - refZ);
      if (a.kind !== 'bicycle' && dist < nearestDist) {
        nearestDist = dist;
        nearestSpeedKmh = Math.abs(a.speedMs) * 3.6;
      }

      if (grp) {
        grp.visible = dist <= VISUAL_RADIUS_M;
        if (grp.visible) {
          grp.position.set(a.x, 0, a.z);
          grp.rotation.y = a.yaw;
          const h = handlesRef.current[i];
          if (h) {
            const showGlb = dist <= GLB_LOD_RADIUS_M;
            if (h.glbGroup) h.glbGroup.visible = showGlb;
            if (h.lodGroup) h.lodGroup.visible = !showGlb;
            if (a.kind === 'car') {
              if (h.flWheelPivot) h.flWheelPivot.rotation.y = a.steerAngle;
              if (h.frWheelPivot) h.frWheelPivot.rotation.y = a.steerAngle;
              if (h.flWheelSpin) h.flWheelSpin.rotation.x = a.wheelSpin;
              if (h.frWheelSpin) h.frWheelSpin.rotation.x = a.wheelSpin;
              if (h.rlWheelSpin) h.rlWheelSpin.rotation.x = a.wheelSpin;
              if (h.rrWheelSpin) h.rrWheelSpin.rotation.x = a.wheelSpin;
              if (h.tiltGroup) {
                h.tiltGroup.rotation.z = THREE.MathUtils.clamp(-a.steerAngle * 0.12, -0.06, 0.06);
              }
            } else {
              if (h.steerPivot) h.steerPivot.rotation.y = a.steerAngle;
              if (h.frontWheel) h.frontWheel.rotation.x = a.wheelSpin;
              if (h.rearWheel) h.rearWheel.rotation.x = a.wheelSpin;
              if (h.pedalCrank) h.pedalCrank.rotation.x = a.wheelSpin * 0.68;
              if (h.tiltGroup) {
                const leanScale = Math.min(1, a.speedMs / 10);
                h.tiltGroup.rotation.z = THREE.MathUtils.clamp(-a.steerAngle * 0.55 * leanScale, -0.32, 0.32);
              }
            }
          }
        }
      }

      if (rb) {
        if (dist <= PHYSICS_RADIUS_M) {
          rb.setNextKinematicTranslation({ x: a.x, y: a.y, z: a.z });
          quatScratch.current.setFromAxisAngle(yAxis.current, a.yaw);
          rb.setNextKinematicRotation(quatScratch.current);
        } else {
          rb.setNextKinematicTranslation({ x: a.x, y: -25, z: a.z });
        }
      }
    }

    audioManager.updateNearestTrafficAudio(nearestDist < 26, nearestDist, nearestSpeedKmh);
  });

  if (mpMode === 'multiplayer') {
    return null;
  }

  return (
    <group name="autonomous-traffic-world">
      {agentsRef.current.map((agent, idx) => (
        <TrafficAgentEntity
          key={agent.id}
          agent={agent}
          isNight={isNight}
          useGlb={useHighDetailVehicleGlb}
          setGroupRef={(el) => {
            groupRefs.current[idx] = el;
          }}
          setRbRef={(el) => {
            rbRefs.current[idx] = el;
          }}
          registerHandles={(handles) => {
            handlesRef.current[idx] = handles;
          }}
        />
      ))}
    </group>
  );
};
