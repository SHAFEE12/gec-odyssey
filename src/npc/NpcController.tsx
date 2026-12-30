import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  livePlayerTransform,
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
import { AvatarGltfView } from '../character/AvatarGltfView';
import { getNormalizedAvatarScale } from '../../shared/character/avatarCatalog';
import { createDefaultFacialInput, FacialDriverInput } from '../character/facialAnimationDriver';
import { createSocialAnimationPlayer } from '../character/socialAnimationPlayer';
import { isPointNearRingRoad } from '../racing/raceTracks';
import { liveRaceRuntime } from '../racing/raceStore';
import { liveTrafficPositions } from '../vehicles/trafficRoutes';
import { simulationLoop } from '../engine/simulationLoop';
import { SpatialEntry, worldSpatialGrid } from '../engine/spatialHashGrid';
import { evaluateSimulationTier, NPC_TIER_THRESHOLDS, SimulationTier } from '../engine/simulationTier';
import { NpcObstacle } from './npcSteering';
import { createNpcSimState, stepNpcSimState } from './npcSimulation';
import { liveNpcPositions } from './npcState';
import { NpcConfig } from './npcTypes';
import { npcAvatarUrl } from './npcAvatarSelection';
import { liveMultiplayerRuntime, useMultiplayerStore } from '../multiplayer/multiplayerStore';

interface NpcControllerProps {
  config: NpcConfig;
}

export const NpcController: React.FC<NpcControllerProps> = ({ config }) => {
  const rootRef = useRef<THREE.Group>(null);
  const [showAvatar, setShowAvatar] = useState(false);
  const avatarVisibleRef = useRef(false);
  const avatarCheckRef = useRef(0);

  const phase = useGameStore((s) => s.phase);
  const mpMode = useMultiplayerStore((s) => s.mode);
  const activeDialogueNpcId = useGameStore((s) => s.activeDialogue?.npcId ?? null);

  const simRef = useRef(createNpcSimState(config));
  const tierRef = useRef<SimulationTier>('DISTANT');
  const walkCycleRef = useRef(0);
  const idleTimeRef = useRef(Math.random() * 10);
  const animTimerRef = useRef(0);
  const farSimTimerRef = useRef(Math.random() * 0.25);

  const currentPoseRef = useRef(createNeutralPose());
  const targetPoseRef = useRef(createNeutralPose());
  const facialStateRef = useRef<FacialDriverInput>(createDefaultFacialInput());
  const lookAtVecRef = useRef(new THREE.Vector3());
  const socialClipRef = useRef<string | null>(null);
  const playSocial = React.useMemo(createSocialAnimationPlayer, []);
  const obstaclesScratchRef = useRef<NpcObstacle[]>([]);
  const spatialHitsScratchRef = useRef<SpatialEntry[]>([]);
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
    worldSpatialGrid.upsert(config.id, 'npc', sim.x, sim.y, sim.z, 0.55);
    return () => {
      delete liveNpcPositions[config.id];
      worldSpatialGrid.remove(config.id, 'npc');
    };
  }, [config]);

  useFrame((_, delta) => {
    if (!simulationLoop.isSubsystemEnabled('npcs')) {
      if (rootRef.current) rootRef.current.visible = false;
      return;
    }
    // In solo mode pause freezes NPCs; in multiplayer server NPCs continue running while locally paused
    if (mpMode === 'solo' && phase !== 'playing') return;
    if (mpMode === 'multiplayer' && (phase === 'menu' || phase === 'loading')) return;

    const rawDt = Math.min(delta, 0.05);
    const sim = simRef.current;
    const isTalking = activeDialogueNpcId === config.id;
    const distToPlayer = Math.hypot(livePlayerTransform.x - sim.x, livePlayerTransform.z - sim.z);
    const tier = evaluateSimulationTier(distToPlayer, tierRef.current, NPC_TIER_THRESHOLDS, {
      isPriority: isTalking,
    });
    tierRef.current = tier;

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
      // Single-player deterministic NPC step using unified shared simulation & spatial hash grid
      const isVisibleSim = tier === 'NEAR' || tier === 'MEDIUM';
      let dt = rawDt;
      if (!isVisibleSim) {
        farSimTimerRef.current += rawDt;
        if (farSimTimerRef.current < 0.25) return;
        dt = Math.min(farSimTimerRef.current, 0.25);
        farSimTimerRef.current = 0;
      } else if (tier === 'MEDIUM') {
        farSimTimerRef.current += rawDt;
        if (farSimTimerRef.current < 0.05) return;
        dt = Math.min(farSimTimerRef.current, 0.08);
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
        const hits = worldSpatialGrid.queryRadiusInto(sim.x, sim.z, 8.5, spatialHitsScratchRef.current);
        for (let hi = 0; hi < hits.length; hi++) {
          const h = hits[hi];
          if (h.kind === 'npc' && h.id !== config.id) {
            const dx = h.x - sim.x;
            const dz = h.z - sim.z;
            if (dx * dx + dz * dz < 12.0) {
              obs.push({ x: h.x, z: h.z, radius: 0.55, kind: 'npc' });
            }
          } else if (h.kind === 'vehicle') {
            const dx = h.x - sim.x;
            const dz = h.z - sim.z;
            if (dx * dx + dz * dz < 45.0) {
              const isMovingVeh =
                liveVehicleTransform.active &&
                liveVehicleTransform.id === h.id &&
                Math.abs(liveVehicleTransform.speedMs) > 1.2;
              obs.push({
                x: h.x,
                z: h.z,
                radius: isMovingVeh ? 2.1 : 1.5,
                kind: isMovingVeh ? 'vehicle_moving' : 'vehicle_parked',
              });
            }
          } else if (h.kind === 'traffic') {
            const dx = h.x - sim.x;
            const dz = h.z - sim.z;
            if (dx * dx + dz * dz < 64.0) {
              const t = liveTrafficPositions[h.id];
              obs.push({
                x: h.x,
                z: h.z,
                radius: t?.kind === 'car' ? 2.3 : 1.6,
                kind: t && Math.abs(t.speedMs) > 0.6 ? 'vehicle_moving' : 'vehicle_parked',
              });
            }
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

    // Latch avatar mount once approached so walking near/far never unmounts/remounts skeletons
    if (!avatarVisibleRef.current && (tier === 'NEAR' || tier === 'MEDIUM')) {
      avatarCheckRef.current += rawDt;
      if (avatarCheckRef.current >= 0.15) {
        avatarCheckRef.current = 0;
        avatarVisibleRef.current = true;
        setShowAvatar(true);
      }
    }
    const isVisible = tier === 'NEAR' || tier === 'MEDIUM';
    const isMidRange = tier === 'MEDIUM';
    if (rootRef.current) {
      rootRef.current.visible = isVisible;
      rootRef.current.position.set(sim.x, sim.y, sim.z);
      rootRef.current.rotation.y = sim.yaw;
    }

    worldSpatialGrid.upsert(config.id, 'npc', sim.x, sim.y, sim.z, 0.55);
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

    // Distance-gated facial expressions, blinking & eye contact (disabled for distant NPCs)
    const facialEnabled = isTalking || (tier === 'NEAR' && distToPlayer < 14);
    if (facialEnabled) {
      facialStateRef.current.blinkingEnabled = true;
      facialStateRef.current.emotion = isTalking || isGreeting ? 'warm' : 'neutral';
      if (isTalking || (isGreeting && distToPlayer < 7.5)) {
        lookAtVecRef.current.set(
          livePlayerTransform.x,
          livePlayerTransform.y + 0.72,
          livePlayerTransform.z
        );
        facialStateRef.current.lookAtWorldPos = lookAtVecRef.current;
      } else {
        facialStateRef.current.lookAtWorldPos = null;
      }
      facialStateRef.current.isSpeaking = isTalking;
    } else {
      facialStateRef.current.blinkingEnabled = false;
      facialStateRef.current.emotion = 'neutral';
      facialStateRef.current.lookAtWorldPos = null;
      facialStateRef.current.isSpeaking = false;
    }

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

    if (sim.isMoving) {
      socialClipRef.current = null;
    } else if (isTalking) {
      socialClipRef.current = isSitting ? 'sit_talking' : 'social_agreeing';
    } else if (isGreeting) {
      socialClipRef.current = 'social_waving';
    } else if (isSitting) {
      socialClipRef.current = config.id.length % 2 === 0 ? 'sit_talking' : 'sit_laughing';
    } else {
      socialClipRef.current = null;
    }
  });

  const spawnWp = simRef.current;
  return (
    <group ref={rootRef} position={[spawnWp.x, spawnWp.y, spawnWp.z]}>
      {showAvatar && (() => {
        const url = npcAvatarUrl(config.id, config.name);
        return (
          <AvatarGltfView
            url={url}
            poseRef={currentPoseRef}
            fallback={null}
            scale={getNormalizedAvatarScale(url)}
            animationLod
            facialStateRef={facialStateRef}
            afterPose={(root, dt) => playSocial(root, socialClipRef.current, dt)}
          />
        );
      })()}
    </group>
  );
};
