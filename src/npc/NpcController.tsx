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
import { CAMPUS_WAYPOINTS, findPathAStar } from './campusWaypoints';
import { isPointNearRingRoad } from '../racing/raceTracks';
import { liveRaceRuntime } from '../racing/raceStore';
import {
  computeNpcSteering,
  NpcObstacle,
  NpcSteeringOutput,
  resolveStuckRecoveryStage,
  shouldNpcGreetPlayer,
} from './npcSteering';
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
  const activeDialogueNpcId = useGameStore((s) => s.activeDialogue?.npcId ?? null);

  const spawnWp = CAMPUS_WAYPOINTS[config.spawnWaypoint] ?? CAMPUS_WAYPOINTS.plaza_center;
  const posRef = useRef({ x: spawnWp.x, y: spawnWp.y, z: spawnWp.z });
  const yawRef = useRef(0);
  const currentSpeedRef = useRef(0);
  const curWpIdRef = useRef(spawnWp.id);
  const targetWpIdRef = useRef(spawnWp.id);
  const pathRef = useRef<string[]>([]);
  const stateRef = useRef<NpcBehaviorState>('IDLE');
  const activityRef = useRef('On campus');
  const walkCycleRef = useRef(0);
  const idleTimeRef = useRef(Math.random() * 10);
  const stuckTimerRef = useRef(0);
  const lastDistRef = useRef(Infinity);
  const schedTimerRef = useRef(Math.random() * 1.0); // stagger schedule checks
  const animTimerRef = useRef(0);
  const farSimTimerRef = useRef(Math.random() * 0.25);

  // Reusable pose & steering scratch objects (zero per-frame heap allocations)
  const currentPoseRef = useRef(createNeutralPose());
  const targetPoseRef = useRef(createNeutralPose());
  const obstaclesScratchRef = useRef<NpcObstacle[]>([]);
  const steerScratchRef = useRef<NpcSteeringOutput>({
    dirX: 0,
    dirZ: 0,
    targetSpeed: 0,
    shouldWait: false,
    avoiding: false,
    avoidBias: 0,
  });

  // Deterministic subtle speed variation per NPC (±8%)
  const speedVariation = useRef(0.92 + ((config.id.length * 17) % 16) / 100);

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
    const rawDt = Math.min(delta, 0.05);
    const p = posRef.current;

    const isTalking = activeDialogueNpcId === config.id;
    const distToPlayer = Math.hypot(livePlayerTransform.x - p.x, livePlayerTransform.z - p.z);
    const isVisible = distToPlayer < 72 || isTalking;
    const isMidRange = distToPlayer >= 36;
    if (rootRef.current) {
      rootRef.current.visible = isVisible;
    }

    // Throttle simulation frequency for distant culled NPCs (> 72m)
    let dt = rawDt;
    if (!isVisible) {
      farSimTimerRef.current += rawDt;
      if (farSimTimerRef.current < 0.25) return;
      dt = Math.min(farSimTimerRef.current, 0.25);
      farSimTimerRef.current = 0;
    }

    // 1. Daily schedule evaluation every 1.0s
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

    // 2. Local steering, obstacle avoidance & staged stuck recovery
    const yieldForRace = liveRaceRuntime.active && isPointNearRingRoad(p.x, p.z, 2.2);
    let desiredSpeed = 0;
    let isMoving = false;

    if (!isTalking && !yieldForRace && pathRef.current.length > 0) {
      const nextId = pathRef.current[0];
      const nextWp = CAMPUS_WAYPOINTS[nextId];
      if (nextWp) {
        const dist = Math.hypot(nextWp.x - p.x, nextWp.z - p.z);

        if (dist < 0.72) {
          curWpIdRef.current = nextId;
          pathRef.current.shift();
          stuckTimerRef.current = 0;
          lastDistRef.current = Infinity;
        } else {
          // Build spatially filtered obstacle list (only within local radius)
          const obs = obstaclesScratchRef.current;
          obs.length = 0;
          if (isVisible) {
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
              const dSq = (other.x - p.x) * (other.x - p.x) + (other.z - p.z) * (other.z - p.z);
              if (dSq < 12.0) {
                obs.push({ x: other.x, z: other.z, radius: 0.55, kind: 'npc' });
              }
            }
            for (const vid in liveVehiclePositions) {
              const v = liveVehiclePositions[vid];
              const dSq = (v.x - p.x) * (v.x - p.x) + (v.z - p.z) * (v.z - p.z);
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
          }

          const steer = computeNpcSteering({
            x: p.x,
            z: p.z,
            goalX: nextWp.x,
            goalZ: nextWp.z,
            baseSpeed: config.walkSpeed * speedVariation.current,
            obstacles: obs,
            out: steerScratchRef.current,
          });

          if (!steer.shouldWait) {
            desiredSpeed = steer.targetSpeed;
            // Smooth acceleration and deceleration
            const accelRate = desiredSpeed > currentSpeedRef.current ? 4.5 : 6.0;
            currentSpeedRef.current = THREE.MathUtils.lerp(
              currentSpeedRef.current,
              desiredSpeed,
              1 - Math.exp(-accelRate * dt)
            );
            const step = Math.min(dist, currentSpeedRef.current * dt);
            p.x += steer.dirX * step;
            p.z += steer.dirZ * step;

            const desiredYaw = Math.atan2(steer.dirX, steer.dirZ);
            let diff = desiredYaw - yawRef.current;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            yawRef.current += diff * Math.min(1, 7.5 * dt);

            isMoving = currentSpeedRef.current > 0.15;
            stateRef.current = isMoving ? 'WALKING' : 'IDLE';
          } else {
            currentSpeedRef.current = THREE.MathUtils.lerp(
              currentSpeedRef.current,
              0,
              1 - Math.exp(-8 * dt)
            );
            stateRef.current = 'IDLE';
          }

          // Deterministic 5-stage stuck recovery (replaces abrupt instant teleport)
          if (!steer.shouldWait && Math.abs(dist - lastDistRef.current) < 0.008) {
            stuckTimerRef.current += dt;
            const stage = resolveStuckRecoveryStage(stuckTimerRef.current);
            if (stage === 'steering_correction') {
              p.x += -steer.dirZ * 0.45 * dt;
              p.z += steer.dirX * 0.45 * dt;
            } else if (stage === 'rerouting') {
              const rerouted = findPathAStar(curWpIdRef.current, targetWpIdRef.current);
              if (rerouted.length > 1) pathRef.current = rerouted.slice(1);
            } else if (stage === 'alternative_waypoint') {
              const curWp = CAMPUS_WAYPOINTS[curWpIdRef.current];
              const alt = curWp?.neighbors.find((n) => n !== nextId);
              if (alt) {
                const altPath = findPathAStar(alt, targetWpIdRef.current);
                pathRef.current = altPath.length > 0 ? [alt, ...altPath] : [alt];
              }
            } else if (stage === 'safe_recovery') {
              // Last-resort snap (prefer skipping only when deadlock persists >= 4s)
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
    } else {
      // Smooth deceleration when arriving, talking, or yielding for a race
      currentSpeedRef.current = THREE.MathUtils.lerp(
        currentSpeedRef.current,
        0,
        1 - Math.exp(-7 * dt)
      );
    }

    // Contextual social greeting when idle & player approaches (< 3.6m)
    const isSitting = stateRef.current === 'SITTING';
    const isGreeting = shouldNpcGreetPlayer({
      npcX: p.x,
      npcZ: p.z,
      playerX: livePlayerTransform.x,
      playerZ: livePlayerTransform.z,
      isMoving,
      isSitting,
      isTalking,
      yieldForRace,
    });

    if (isTalking || isGreeting) {
      const desiredYaw = Math.atan2(livePlayerTransform.x - p.x, livePlayerTransform.z - p.z);
      let diff = desiredYaw - yawRef.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      yawRef.current += diff * Math.min(1, 6.5 * dt);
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

    // 3. Shared characterAnimator pipeline with distance-based animation LOD
    animTimerRef.current += rawDt;
    if (isMidRange && animTimerRef.current < 0.1) return;
    const animDt = isMidRange ? animTimerRef.current : rawDt;
    animTimerRef.current = 0;

    idleTimeRef.current += animDt;
    const tgt = targetPoseRef.current;
    if (isMoving) {
      walkCycleRef.current += animDt * computeStrideCadence('walk', currentSpeedRef.current);
      computeCharacterPose('walk', walkCycleRef.current, tgt);
    } else if (isSitting) {
      computeCharacterPose('sit', idleTimeRef.current, tgt);
    } else {
      computeCharacterPose('idle', idleTimeRef.current, tgt);
      if (isTalking) {
        tgt.rightArmX = -0.55 + Math.sin(idleTimeRef.current * 5.2) * 0.16;
        tgt.leftArmX = -0.15;
      } else if (isGreeting) {
        // Subtle courteous wave toward approaching player
        tgt.rightArmX = -1.1;
        tgt.rightArmZ = -0.35 + Math.sin(idleTimeRef.current * 7.0) * 0.18;
      }
    }

    const lerpAlpha = 1 - Math.exp(-12 * animDt);
    lerpCharacterPose(currentPoseRef.current, tgt, lerpAlpha);
    applyPoseToJoints(joints, currentPoseRef.current);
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
