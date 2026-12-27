import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  livePlayerTransform,
  liveVehiclePositions,
  liveVehicleTransform,
  useGameStore,
} from '../state/gameStore';
import { liveCampusClock } from '../simulation/campusClock';
import {
  computeCharacterPose,
  computeStrideCadence,
  createNeutralPose,
  lerpCharacterPose,
} from '../character/characterAnimator';
import {
  applyPoseToJoints,
  CharacterJointRefs,
} from '../character/StylizedCharacterMesh';
import { isPointNearRingRoad } from '../racing/raceTracks';
import { liveRaceRuntime } from '../racing/raceStore';
import { liveTrafficPositions } from '../vehicles/trafficRoutes';
import { NpcObstacle } from './npcSteering';
import { createNpcSimState, stepNpcSimState } from './npcSimulation';
import { liveNpcPositions } from './npcState';
import { NpcConfig } from './npcTypes';
import { NpcMesh } from './NpcMesh';
import { liveMultiplayerRuntime, useMultiplayerStore } from '../multiplayer/multiplayerStore';

interface NpcControllerProps {
  config: NpcConfig;
}

export const NpcController: React.FC<NpcControllerProps> = ({ config }) => {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);

  const joints: CharacterJointRefs = {
    bodyRig: bodyRef,
    leftLeg: leftLegRef,
    rightLeg: rightLegRef,
    leftKnee: leftKneeRef,
    rightKnee: rightKneeRef,
    leftArm: leftArmRef,
    rightArm: rightArmRef,
  };

  const phase = useGameStore((s) => s.phase);
  const mpMode = useMultiplayerStore((s) => s.mode);
  const activeDialogueNpcId = useGameStore((s) => s.activeDialogue?.npcId ?? null);

  const simRef = useRef(createNpcSimState(config));
  const walkCycleRef = useRef(0);
  const idleTimeRef = useRef(Math.random() * 10);
  const animTimerRef = useRef(0);
  const farSimTimerRef = useRef(Math.random() * 0.25);

  const currentPoseRef = useRef(createNeutralPose());
  const targetPoseRef = useRef(createNeutralPose());
  const obstaclesScratchRef = useRef<NpcObstacle[]>([]);
  const playersScratchRef = useRef<Array<{ x: number; y: number; z: number }>>([
    { x: 0, y: 0, z: 0 },
  ]);

  useEffect(() => {
    const sim = simRef.current;
    liveNpcPositions[config.id] = {
      id: config.id,
      name: config.name,
      role: config.role,
      roleLabel: config.roleLabel,
      x: sim.x,
      y: sim.y,
      z: sim.z,
      yaw: 0,
      state: sim.state,
      activity: sim.activity,
    };
    return () => {
      delete liveNpcPositions[config.id];
    };
  }, [config]);

  useFrame((_, delta) => {
    // In solo mode pause freezes NPCs; in multiplayer server NPCs continue running while locally paused
    if (mpMode === 'solo' && phase !== 'playing') return;
    if (mpMode === 'multiplayer' && (phase === 'menu' || phase === 'loading')) return;

    const rawDt = Math.min(delta, 0.05);
    const sim = simRef.current;
    const isTalking = activeDialogueNpcId === config.id;

    let isGreeting = false;

    if (mpMode === 'multiplayer') {
      // Render authoritatively from server NPC snapshot buffer (no duplicate local NPC simulation)
      const sampled = liveMultiplayerRuntime.npcSyncBuffer.sampleNpc(config.id, performance.now());
      if (sampled) {
        const blend = 1 - Math.exp(-16 * rawDt);
        sim.x = THREE.MathUtils.lerp(sim.x, sampled.x, blend);
        sim.y = THREE.MathUtils.lerp(sim.y, sampled.y, blend);
        sim.z = THREE.MathUtils.lerp(sim.z, sampled.z, blend);
        let diff = sampled.yaw - sim.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        sim.yaw += diff * Math.min(1, 14 * rawDt);
        sim.speed = sampled.speed;
        sim.state = sampled.state;
        sim.activity = sampled.activity;
        sim.isMoving = sampled.state === 'WALKING' || sampled.speed > 0.2;
      }
    } else {
      // Single-player deterministic NPC step using unified shared simulation
      const distToPlayer = Math.hypot(livePlayerTransform.x - sim.x, livePlayerTransform.z - sim.z);
      const isVisibleSim = distToPlayer < 72 || isTalking;
      let dt = rawDt;
      if (!isVisibleSim) {
        farSimTimerRef.current += rawDt;
        if (farSimTimerRef.current < 0.25) return;
        dt = Math.min(farSimTimerRef.current, 0.25);
        farSimTimerRef.current = 0;
      }

      const obs = obstaclesScratchRef.current;
      obs.length = 0;
      if (isVisibleSim) {
        if (distToPlayer < 4.5) {
          obs.push({
            x: livePlayerTransform.x,
            z: livePlayerTransform.z,
            radius: 0.75,
            kind: 'player',
          });
        }
        for (const key in liveNpcPositions) {
          if (key === config.id) continue;
          const other = liveNpcPositions[key];
          const dSq = (other.x - sim.x) * (other.x - sim.x) + (other.z - sim.z) * (other.z - sim.z);
          if (dSq < 12.0) {
            obs.push({ x: other.x, z: other.z, radius: 0.55, kind: 'npc' });
          }
        }
        for (const vid in liveVehiclePositions) {
          const v = liveVehiclePositions[vid];
          const dSq = (v.x - sim.x) * (v.x - sim.x) + (v.z - sim.z) * (v.z - sim.z);
          if (dSq < 45.0) {
            const isMovingVeh =
              liveVehicleTransform.active &&
              liveVehicleTransform.id === vid &&
              Math.abs(liveVehicleTransform.speedMs) > 1.2;
            obs.push({
              x: v.x,
              z: v.z,
              radius: isMovingVeh ? 2.1 : 1.5,
              kind: isMovingVeh ? 'vehicle_moving' : 'vehicle_parked',
            });
          }
        }
        for (const tid in liveTrafficPositions) {
          const t = liveTrafficPositions[tid];
          const dSq = (t.x - sim.x) * (t.x - sim.x) + (t.z - sim.z) * (t.z - sim.z);
          if (dSq < 64.0) {
            obs.push({
              x: t.x,
              z: t.z,
              radius: t.kind === 'car' ? 2.3 : 1.6,
              kind: Math.abs(t.speedMs) > 0.6 ? 'vehicle_moving' : 'vehicle_parked',
            });
          }
        }
      }

      const players = playersScratchRef.current;
      players[0].x = livePlayerTransform.x;
      players[0].y = livePlayerTransform.y;
      players[0].z = livePlayerTransform.z;

      const hour = Math.floor(liveCampusClock.totalMinutes / 60) % 24;
      const yieldForRace = liveRaceRuntime.active && isPointNearRingRoad(sim.x, sim.z, 2.2);

      const res = stepNpcSimState({
        sim,
        config,
        hour,
        dtSec: dt,
        nowMs: performance.now(),
        obstacles: obs,
        players,
        yieldForRace,
        localTalkingPlayer: isTalking,
      });
      isGreeting = res.isGreeting;
    }

    const distToPlayer = Math.hypot(livePlayerTransform.x - sim.x, livePlayerTransform.z - sim.z);
    const isVisible = distToPlayer < 72 || isTalking;
    const isMidRange = distToPlayer >= 36;
    if (rootRef.current) {
      rootRef.current.visible = isVisible;
      rootRef.current.position.set(sim.x, sim.y, sim.z);
      rootRef.current.rotation.y = sim.yaw;
    }

    liveNpcPositions[config.id] = {
      id: config.id,
      name: config.name,
      role: config.role,
      roleLabel: config.roleLabel,
      x: sim.x,
      y: sim.y,
      z: sim.z,
      yaw: sim.yaw,
      state: sim.state,
      activity: sim.activity,
    };

    if (!isVisible) return;

    animTimerRef.current += rawDt;
    if (isMidRange && animTimerRef.current < 0.1) return;
    const animDt = isMidRange ? animTimerRef.current : rawDt;
    animTimerRef.current = 0;

    idleTimeRef.current += animDt;
    const tgt = targetPoseRef.current;
    const isSitting = sim.state === 'SITTING';

    if (sim.isMoving) {
      walkCycleRef.current += animDt * computeStrideCadence('walk', Math.max(1.2, sim.speed));
      computeCharacterPose('walk', walkCycleRef.current, tgt);
    } else if (isSitting) {
      computeCharacterPose('sit', idleTimeRef.current, tgt);
    } else {
      computeCharacterPose('idle', idleTimeRef.current, tgt);
      if (isTalking) {
        tgt.rightArmX = -0.55 + Math.sin(idleTimeRef.current * 5.2) * 0.16;
        tgt.leftArmX = -0.15;
      } else if (isGreeting) {
        tgt.rightArmX = -1.1;
        tgt.rightArmZ = -0.35 + Math.sin(idleTimeRef.current * 7.0) * 0.18;
      }
    }

    const lerpAlpha = 1 - Math.exp(-12 * animDt);
    lerpCharacterPose(currentPoseRef.current, tgt, lerpAlpha);
    applyPoseToJoints(joints, currentPoseRef.current);
  });

  const spawnWp = simRef.current;
  return (
    <group ref={rootRef} position={[spawnWp.x, spawnWp.y, spawnWp.z]}>
      <NpcMesh
        role={config.role}
        shirtColor={config.shirtColor}
        pantsColor={config.pantsColor}
        skinColor={config.skinColor}
        bodyRef={bodyRef}
        leftLegRef={leftLegRef}
        rightLegRef={rightLegRef}
        leftKneeRef={leftKneeRef}
        rightKneeRef={rightKneeRef}
        leftArmRef={leftArmRef}
        rightArmRef={rightArmRef}
      />
    </group>
  );
};
