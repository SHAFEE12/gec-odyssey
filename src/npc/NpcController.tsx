import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { livePlayerTransform, useGameStore } from '../state/gameStore';
import { liveCampusClock } from '../simulation/campusClock';
import { CAMPUS_WAYPOINTS, findPathAStar } from './campusWaypoints';
import { liveNpcPositions } from './npcState';
import { NpcBehaviorState, NpcConfig } from './npcTypes';
import { NpcMesh } from './NpcMesh';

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

  const phase = useGameStore((s) => s.phase);
  const activeDialogueNpcId = useGameStore((s) => s.activeDialogue?.npcId ?? null);

  const spawnWp = CAMPUS_WAYPOINTS[config.spawnWaypoint] ?? CAMPUS_WAYPOINTS.plaza_center;
  const posRef = useRef({ x: spawnWp.x, y: spawnWp.y, z: spawnWp.z });
  const yawRef = useRef(0);
  const curWpIdRef = useRef(spawnWp.id);
  const targetWpIdRef = useRef(spawnWp.id);
  const pathRef = useRef<string[]>([]);
  const stateRef = useRef<NpcBehaviorState>('IDLE');
  const activityRef = useRef('On campus');
  const walkCycleRef = useRef(0);
  const idleTimeRef = useRef(Math.random() * 10);
  const stuckTimerRef = useRef(0);
  const lastDistRef = useRef(Infinity);
  const schedTimerRef = useRef(Math.random() * 1.0); // stagger schedule checks across NPCs
  const animTimerRef = useRef(0);

  useEffect(() => {
    liveNpcPositions[config.id] = {
      id: config.id,
      name: config.name,
      role: config.role,
      roleLabel: config.roleLabel,
      x: spawnWp.x,
      y: spawnWp.y,
      z: spawnWp.z,
      yaw: 0,
      state: 'IDLE',
      activity: config.schedule[0]?.activity ?? 'Exploring campus',
    };
    return () => {
      delete liveNpcPositions[config.id];
    };
  }, [config, spawnWp]);

  useFrame((_, delta) => {
    if (phase !== 'playing') return;
    const dt = Math.min(delta, 0.05);
    const p = posRef.current;

    const isTalking = activeDialogueNpcId === config.id;

    // Distance-based LOD: background simulation ALWAYS runs; visual mesh hides past 72m
    const distToPlayer = Math.hypot(livePlayerTransform.x - p.x, livePlayerTransform.z - p.z);
    const isVisible = distToPlayer < 72 || isTalking;
    const isMidRange = distToPlayer >= 36;
    if (rootRef.current) {
      rootRef.current.visible = isVisible;
    }

    // Check daily schedule every 1.0s
    schedTimerRef.current += dt;
    if (schedTimerRef.current >= 1.0) {
      schedTimerRef.current = 0;
      const hour = Math.floor(liveCampusClock.totalMinutes / 60) % 24;
      const entry =
        config.schedule.find((s) => hour >= s.startHour && hour < s.endHour) ??
        config.schedule[0];

      if (entry) {
        activityRef.current = entry.activity;
        if (entry.waypointId !== targetWpIdRef.current) {
          targetWpIdRef.current = entry.waypointId;
          const nextPath = findPathAStar(curWpIdRef.current, entry.waypointId);
          pathRef.current = nextPath.length > 1 ? nextPath.slice(1) : [];
          stateRef.current = pathRef.current.length > 0 ? 'WALKING' : entry.state;
          stuckTimerRef.current = 0;
          lastDistRef.current = Infinity;
        } else if (pathRef.current.length === 0) {
          stateRef.current = entry.state;
        }
      }
    }

    // Follow A* waypoint path unless conversing with player
    let isMoving = false;
    if (!isTalking && pathRef.current.length > 0) {
      const nextId = pathRef.current[0];
      const nextWp = CAMPUS_WAYPOINTS[nextId];
      if (nextWp) {
        const dx = nextWp.x - p.x;
        const dz = nextWp.z - p.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.65) {
          curWpIdRef.current = nextId;
          pathRef.current.shift();
          stuckTimerRef.current = 0;
          lastDistRef.current = Infinity;
        } else {
          isMoving = true;
          stateRef.current = 'WALKING';
          const step = Math.min(dist, config.walkSpeed * dt);
          p.x += (dx / dist) * step;
          p.z += (dz / dist) * step;

          const desiredYaw = Math.atan2(dx, dz);
          let diff = desiredYaw - yawRef.current;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          yawRef.current += diff * Math.min(1, 8 * dt);

          // Simple stuck-state recovery
          if (Math.abs(dist - lastDistRef.current) < 0.005) {
            stuckTimerRef.current += dt;
            if (stuckTimerRef.current > 3.0) {
              p.x = nextWp.x;
              p.z = nextWp.z;
              curWpIdRef.current = nextId;
              pathRef.current.shift();
              stuckTimerRef.current = 0;
            }
          } else {
            stuckTimerRef.current = 0;
          }
          lastDistRef.current = dist;
        }
      } else {
        pathRef.current.shift();
      }
    } else if (isTalking) {
      // Face the player naturally during dialogue
      const desiredYaw = Math.atan2(livePlayerTransform.x - p.x, livePlayerTransform.z - p.z);
      let diff = desiredYaw - yawRef.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      yawRef.current += diff * Math.min(1, 10 * dt);
    }

    if (rootRef.current) {
      rootRef.current.position.set(p.x, p.y, p.z);
      rootRef.current.rotation.y = yawRef.current;
    }

    liveNpcPositions[config.id] = {
      id: config.id,
      name: config.name,
      role: config.role,
      roleLabel: config.roleLabel,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: yawRef.current,
      state: stateRef.current,
      activity: activityRef.current,
    };

    if (!isVisible) return;

    // Reduced limb-animation update frequency at mid-range (36m..72m)
    animTimerRef.current += dt;
    if (isMidRange && animTimerRef.current < 0.1) return;
    const animDt = isMidRange ? animTimerRef.current : dt;
    animTimerRef.current = 0;

    idleTimeRef.current += animDt;
    let lLeg = 0;
    let rLeg = 0;
    let lArm = 0;
    let rArm = 0;
    let bodyY = 0;

    if (isMoving) {
      walkCycleRef.current += animDt * config.walkSpeed * 2.4;
      const s = Math.sin(walkCycleRef.current) * 0.48;
      lLeg = s;
      rLeg = -s;
      lArm = -s * 0.8;
      rArm = s * 0.8;
      bodyY = Math.abs(Math.cos(walkCycleRef.current)) * 0.03;
    } else if (isTalking) {
      rArm = -0.55 + Math.sin(idleTimeRef.current * 5.2) * 0.16;
      lArm = -0.15;
      bodyY = Math.sin(idleTimeRef.current * 2.4) * 0.012;
    } else if (stateRef.current === 'SITTING') {
      lLeg = -1.2;
      rLeg = -1.2;
      lArm = -0.35;
      rArm = -0.35;
      bodyY = -0.22;
    } else {
      bodyY = Math.sin(idleTimeRef.current * 2.0) * 0.012;
    }

    const lerp = 1 - Math.exp(-12 * dt);
    if (leftLegRef.current) leftLegRef.current.rotation.x = THREE.MathUtils.lerp(leftLegRef.current.rotation.x, lLeg, lerp);
    if (rightLegRef.current) rightLegRef.current.rotation.x = THREE.MathUtils.lerp(rightLegRef.current.rotation.x, rLeg, lerp);
    if (leftArmRef.current) leftArmRef.current.rotation.x = THREE.MathUtils.lerp(leftArmRef.current.rotation.x, lArm, lerp);
    if (rightArmRef.current) rightArmRef.current.rotation.x = THREE.MathUtils.lerp(rightArmRef.current.rotation.x, rArm, lerp);
    if (bodyRef.current) bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, bodyY, lerp);
  });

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
