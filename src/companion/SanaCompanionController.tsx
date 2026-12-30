import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AvatarGltfView } from '../character/AvatarGltfView';
import {
  computeCharacterPose,
  computeStrideCadence,
  createNeutralPose,
  lerpCharacterPose,
} from '../character/characterAnimator';
import {
  applyConversationPoseEnhancements,
  ConversationActPlan,
  createGazeTracker,
  resolveConversationActPlan,
  resolveWalkClipPlan,
} from '../character/conversationAnimator';
import { createDefaultFacialInput, FacialDriverInput } from '../character/facialAnimationDriver';
import { createSocialAnimationPlayer } from '../character/socialAnimationPlayer';
import { SpatialEntry, worldSpatialGrid } from '../engine/spatialHashGrid';
import { useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { NpcObstacle, NpcSteeringOutput, resolveStuckRecoveryStage } from '../npc/npcSteering';
import { livePlayerTransform, liveVehiclePositions, useGameStore } from '../state/gameStore';
import { getStoryCharacter } from '../story/characterRegistry';
import { useStoryStore } from '../story/storyStore';
import { liveTrafficPositions } from '../vehicles/trafficRoutes';
import { liveVehicleMotionById } from '../vehicles/vehicleAnimationStateMachine';
import { PARKED_VEHICLES, VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';
import { computeScaledSitPose } from '../world/benchAnchors';
import {
  liveSanaTransform,
  useSanaCompanionStore,
} from './sanaCompanionStore';
import {
  appendBenchObstacles,
  computeFollowSlot,
  findCompanionPath,
  findSafeCompanionSpawn,
  GIRLS_HOSTEL_DOOR_POS,
  GIRLS_HOSTEL_FRONT_POS,
  GIRLS_HOSTEL_INSIDE_POS,
  isPointWalkableForCompanion,
  resolveSolidBoundaryPush,
  stepCompanionSteering,
} from './sanaNavigation';

const STEERING_OUT: NpcSteeringOutput = {
  dirX: 0,
  dirZ: 0,
  targetSpeed: 0,
  shouldWait: false,
  avoiding: false,
  avoidBias: 0,
};

/**
 * Single authoritative on-foot / seated Sana companion actor after Chapter One.
 * Suppressed automatically while riding as passenger (`sanaPassengerVehicleId`),
 * driving her own motorcycle (`driving_separate`), during story cinematics/combat,
 * or in multiplayer mode.
 */
export const SanaCompanionController: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const mpMode = useMultiplayerStore((s) => s.mode);
  const campaignMode = useStoryStore((s) => s.campaignMode);
  const currentSceneId = useStoryStore((s) => s.currentSceneId);
  const completedChapters = useStoryStore((s) => s.completedChapters);
  const activeCinematic = useStoryStore((s) => s.activeCinematic);
  const storyCombatStatus = useStoryStore((s) => s.storyCombat.status);
  const sanaPassengerVehicleId = useStoryStore((s) => s.sanaPassengerVehicleId);

  const companionState = useSanaCompanionStore((s) => s.state);
  const unlocked = useSanaCompanionStore((s) => s.unlocked);
  const forceSpawnPos = useSanaCompanionStore((s) => s.forceSpawnPos);
  const seatTarget = useSanaCompanionStore((s) => s.seatTarget);
  const menuOpen = useSanaCompanionStore((s) => s.menuOpen);
  const convLineIndex = useSanaCompanionStore((s) => s.convLineIndex);

  const sanaDef = useMemo(() => getStoryCharacter('char_sana'), []);
  const groupRef = useRef<THREE.Group>(null);
  const posRef = useRef(new THREE.Vector3(-20, 0.04, -24));
  const yawRef = useRef(0);
  const poseRef = useRef(createNeutralPose());
  const targetPoseRef = useRef(createNeutralPose());
  const facialStateRef = useRef<FacialDriverInput>(createDefaultFacialInput());
  const lookAtVecRef = useRef(new THREE.Vector3());
  const hasLookRef = useRef(false);

  const walkCycleRef = useRef(0);
  const walkElapsedRef = useRef(0);
  const idleTimeRef = useRef(0);
  const stuckSecRef = useRef(0);
  const lastProgressPosRef = useRef(new THREE.Vector3(-20, 0.04, -24));
  const progressCheckTimerRef = useRef(0);
  const pathRef = useRef<Array<{ x: number; z: number }>>([]);
  const pathGoalRef = useRef({ x: 0, z: 0 });
  const pathRepathTimerRef = useRef(0);
  const boardingElapsedRef = useRef(0);
  const currentSpeedRef = useRef(0);
  const restoredSessionRef = useRef(false);

  const obstaclesScratchRef = useRef<NpcObstacle[]>([]);
  const spatialHitsScratchRef = useRef<SpatialEntry[]>([]);
  const playSocial = useMemo(createSocialAnimationPlayer, []);
  const trackGaze = useMemo(createGazeTracker, []);
  const actPlanRef = useRef<ConversationActPlan>({
    clipName: null,
    mask: 'upper_body',
    maxWeight: 0,
    playbackRate: 1,
    timeOffsetSec: 0.4,
    nodAmount: 0,
    isListening: false,
  });

  const isCh1Done = completedChapters.includes('ch1_unknown_call');
  const storyOwnsSana =
    campaignMode === 'story' &&
    Boolean(
      activeCinematic ||
        storyCombatStatus === 'active' ||
        currentSceneId === 'ch1_s06_s07_courtyard' ||
        currentSceneId === 'ch1_s09_rescue'
    );

  // Restore post-Chapter-1 companion seamlessly on Free Roam session start / reload
  useEffect(() => {
    if (mpMode !== 'solo' || phase !== 'playing') return;
    if (restoredSessionRef.current) return;
    if ((isCh1Done || unlocked) && campaignMode === 'free_roam') {
      restoredSessionRef.current = true;
      useSanaCompanionStore
        .getState()
        .restoreFromPersistence(
          livePlayerTransform.x,
          livePlayerTransform.y,
          livePlayerTransform.z,
          livePlayerTransform.yaw,
          isCh1Done,
          false
        );
    }
  }, [mpMode, phase, isCh1Done, unlocked, campaignMode]);

  // Apply safe teleport/spawn points when transitioning from vehicle/wait/recall
  useEffect(() => {
    if (!forceSpawnPos) return;
    posRef.current.set(forceSpawnPos[0], forceSpawnPos[1], forceSpawnPos[2]);
    lastProgressPosRef.current.copy(posRef.current);
    pathRef.current = [];
    stuckSecRef.current = 0;
  }, [forceSpawnPos]);

  // Keep spatial hash grid tidy when Sana unloads or rides
  const isMountedOnFoot =
    mpMode === 'solo' &&
    !storyOwnsSana &&
    (unlocked || isCh1Done) &&
    campaignMode === 'free_roam' &&
    companionState !== 'inactive' &&
    companionState !== 'riding_passenger' &&
    companionState !== 'driving_separate' &&
    !sanaPassengerVehicleId;

  useEffect(() => {
    if (!isMountedOnFoot) {
      worldSpatialGrid.remove('companion_sana', 'npc');
      liveSanaTransform.visibleOnFoot = false;
      return;
    }
    liveSanaTransform.visibleOnFoot = true;
    return () => {
      worldSpatialGrid.remove('companion_sana', 'npc');
      liveSanaTransform.visibleOnFoot = false;
    };
  }, [isMountedOnFoot]);

  useFrame((_, delta) => {
    if (mpMode !== 'solo' || phase !== 'playing') return;
    const comp = useSanaCompanionStore.getState();

    // Sync single authoritative position while riding passenger with Saleem
    if (sanaPassengerVehicleId) {
      const vp = liveVehiclePositions[sanaPassengerVehicleId];
      if (vp) {
        liveSanaTransform.x = vp.x;
        liveSanaTransform.y = vp.y;
        liveSanaTransform.z = vp.z;
        liveSanaTransform.yaw = vp.yaw;
      }
      liveSanaTransform.state = 'riding_passenger';
      liveSanaTransform.visibleOnFoot = false;
      return;
    }

    if (!isMountedOnFoot || !groupRef.current) return;

    const dt = Math.min(delta, 0.05);
    idleTimeRef.current += dt;
    const gs = useGameStore.getState();

    // Auto-stand if sitting together and Saleem stood up or walked away
    if (comp.state === 'sitting' || comp.state === 'approaching_seat') {
      const distPlayer = Math.hypot(
        livePlayerTransform.x - posRef.current.x,
        livePlayerTransform.z - posRef.current.z
      );
      if (
        (comp.state === 'sitting' && !gs.sittingState && distPlayer > 3.2) ||
        (comp.state === 'approaching_seat' && !gs.sittingState && distPlayer > 6.5)
      ) {
        comp.commandStandFromSeat();
        return;
      }
    }

    // 1. Seated posture on campus bench or Canteen desk
    if (comp.state === 'sitting' && comp.seatTarget) {
      posRef.current.set(
        comp.seatTarget.sanaSeatPos[0],
        comp.seatTarget.sanaSeatPos[1],
        comp.seatTarget.sanaSeatPos[2]
      );
      yawRef.current = comp.seatTarget.sanaYaw;
      currentSpeedRef.current = 0;
      walkElapsedRef.current = 0;

      computeScaledSitPose(
        sanaDef.scale,
        comp.seatTarget.seatTopY,
        posRef.current.y,
        idleTimeRef.current,
        targetPoseRef.current,
        { gender: 'female' }
      );
      const isSpeakingBeat = menuOpen || convLineIndex % 2 === 0;
      actPlanRef.current = resolveConversationActPlan({
        characterId: 'char_sana',
        gender: 'female',
        isSeated: true,
        isSpeaking: isSpeakingBeat,
        isWalking: false,
        isTransitioningSitStand: false,
        emotion: 'warm',
        lineElapsedSec: idleTimeRef.current % 4.0,
        lineText: 'Seated chat together',
        idleTimeSec: idleTimeRef.current,
      });
      applyConversationPoseEnhancements(
        targetPoseRef.current,
        actPlanRef.current,
        idleTimeRef.current,
        0.5,
        'warm'
      );
      lerpCharacterPose(poseRef.current, targetPoseRef.current, 1 - Math.exp(-12 * dt));
      groupRef.current.position.copy(posRef.current);
      groupRef.current.rotation.y = yawRef.current;

      lookAtVecRef.current.set(livePlayerTransform.x, 1.42, livePlayerTransform.z);
      hasLookRef.current = true;
      facialStateRef.current.lookAtWorldPos = lookAtVecRef.current;
      facialStateRef.current.emotion = 'warm';
      facialStateRef.current.isSpeaking = false;

      liveSanaTransform.x = posRef.current.x;
      liveSanaTransform.y = posRef.current.y;
      liveSanaTransform.z = posRef.current.z;
      liveSanaTransform.yaw = yawRef.current;
      liveSanaTransform.speedMs = 0;
      liveSanaTransform.state = 'sitting';
      return;
    }

    // 2. Waiting stationary mode
    if (comp.state === 'waiting') {
      currentSpeedRef.current = 0;
      walkElapsedRef.current = 0;
      const dxP = livePlayerTransform.x - posRef.current.x;
      const dzP = livePlayerTransform.z - posRef.current.z;
      const distP = Math.hypot(dxP, dzP);
      if (distP < 12 && distP > 0.35) {
        const targetYaw = Math.atan2(dxP, dzP);
        const yDiff = Math.atan2(
          Math.sin(targetYaw - yawRef.current),
          Math.cos(targetYaw - yawRef.current)
        );
        yawRef.current += yDiff * (1 - Math.exp(-4.5 * dt));
      }

      actPlanRef.current = resolveConversationActPlan({
        characterId: 'char_sana',
        gender: 'female',
        isSeated: false,
        isSpeaking: menuOpen,
        isWalking: false,
        isTransitioningSitStand: false,
        emotion: 'warm',
        lineElapsedSec: idleTimeRef.current % 3.5,
        idleTimeSec: idleTimeRef.current,
      });
      computeCharacterPose('idle', idleTimeRef.current, targetPoseRef.current);
      applyConversationPoseEnhancements(
        targetPoseRef.current,
        actPlanRef.current,
        idleTimeRef.current,
        0.5,
        'warm'
      );
      lerpCharacterPose(poseRef.current, targetPoseRef.current, 1 - Math.exp(-12 * dt));
      groupRef.current.position.copy(posRef.current);
      groupRef.current.rotation.y = yawRef.current;

      if (distP < 14) {
        lookAtVecRef.current.set(livePlayerTransform.x, livePlayerTransform.y + 0.68, livePlayerTransform.z);
        hasLookRef.current = true;
        facialStateRef.current.lookAtWorldPos = lookAtVecRef.current;
      } else {
        hasLookRef.current = false;
        facialStateRef.current.lookAtWorldPos = null;
      }
      facialStateRef.current.emotion = 'warm';

      liveSanaTransform.x = posRef.current.x;
      liveSanaTransform.y = posRef.current.y;
      liveSanaTransform.z = posRef.current.z;
      liveSanaTransform.yaw = yawRef.current;
      liveSanaTransform.speedMs = 0;
      liveSanaTransform.state = 'waiting';
      worldSpatialGrid.upsert('companion_sana', 'npc', posRef.current.x, posRef.current.y, posRef.current.z, 0.5);
      return;
    }

    // Auto-check arrival at Girls Hostel front when escorting Sana home on foot
    if (comp.dropOffHostelActive && comp.state === 'following') {
      const distHostelSana = Math.hypot(
        posRef.current.x - GIRLS_HOSTEL_FRONT_POS[0],
        posRef.current.z - GIRLS_HOSTEL_FRONT_POS[2]
      );
      const distHostelPlayer = Math.hypot(
        livePlayerTransform.x - GIRLS_HOSTEL_FRONT_POS[0],
        livePlayerTransform.z - GIRLS_HOSTEL_FRONT_POS[2]
      );
      if (distHostelSana <= 6.5 || (distHostelPlayer <= 6.5 && Math.hypot(livePlayerTransform.x - posRef.current.x, livePlayerTransform.z - posRef.current.z) <= 10.0)) {
        comp.beginHostelEntry();
        return;
      }
    }

    // 3. Determine active navigation goal for walking states
    let goalX = livePlayerTransform.x;
    let goalZ = livePlayerTransform.z;
    let arrivalStopDist = 0.72;
    let maxWalkSpeed = 4.6;

    if (comp.state !== 'boarding') {
      boardingElapsedRef.current = 0;
    }

    if (comp.state === 'following') {
      const slot = computeFollowSlot(livePlayerTransform.x, livePlayerTransform.z, livePlayerTransform.yaw);
      goalX = slot.x;
      goalZ = slot.z;
      arrivalStopDist = 0.30;
      const distGap = Math.hypot(goalX - posRef.current.x, goalZ - posRef.current.z);
      const playerDist = Math.hypot(
        livePlayerTransform.x - posRef.current.x,
        livePlayerTransform.z - posRef.current.z
      );
      if (playerDist > 110 && isPointWalkableForCompanion(slot.x, slot.z, 0.45)) {
        // Rare teleport/respawn recovery only if separated > 110m (e.g. player respawned)
        const safe = findSafeCompanionSpawn({
          anchorX: livePlayerTransform.x,
          anchorY: Math.max(0.04, livePlayerTransform.y - 0.8),
          anchorZ: livePlayerTransform.z,
          anchorYaw: livePlayerTransform.yaw,
          playerX: livePlayerTransform.x,
          playerZ: livePlayerTransform.z,
          sideDist: 1.15,
        });
        posRef.current.set(safe[0], safe[1], safe[2]);
        pathRef.current = [];
        stuckSecRef.current = 0;
      }
      maxWalkSpeed = distGap > 6.0 ? 8.2 : distGap > 2.2 ? 5.2 : 3.0;
    } else if (comp.state === 'approaching_seat' && comp.seatTarget) {
      goalX = comp.seatTarget.sanaStandPos[0];
      goalZ = comp.seatTarget.sanaStandPos[2];
      arrivalStopDist = 0.45;
      maxWalkSpeed = 2.9;
    } else if (comp.state === 'boarding' && comp.targetVehicleId) {
      const vp = liveVehiclePositions[comp.targetVehicleId];
      const vMotion = liveVehicleMotionById[comp.targetVehicleId];
      const distVehicleCenter = vp ? Math.hypot(vp.x - posRef.current.x, vp.z - posRef.current.z) : Infinity;
      if (!vp || (vMotion && Math.abs(vMotion.speedMs) > 4.5 && distVehicleCenter > 8.0)) {
        // Vehicle gone or sped away before boarding completed -> resume walking safely
        boardingElapsedRef.current = 0;
        comp.commandComeWithMe();
        return;
      }
      boardingElapsedRef.current += dt;
      const rightX = Math.cos(vp.yaw);
      const rightZ = -Math.sin(vp.yaw);
      const spec = PARKED_VEHICLES.find((p) => p.instanceId === comp.targetVehicleId);
      const cfg = spec ? VEHICLE_CONFIGS[spec.configId] : undefined;
      const side = cfg?.kind === 'car' ? 1.25 : 0.80;
      const rx = vp.x + rightX * side;
      const rz = vp.z + rightZ * side;
      const lx = vp.x - rightX * side;
      const lz = vp.z - rightZ * side;
      const useRight =
        Math.hypot(rx - posRef.current.x, rz - posRef.current.z) <=
        Math.hypot(lx - posRef.current.x, lz - posRef.current.z);
      goalX = useRight ? rx : lx;
      goalZ = useRight ? rz : lz;
      arrivalStopDist = 1.22;
      maxWalkSpeed = 5.4;
      const distToMount = Math.hypot(goalX - posRef.current.x, goalZ - posRef.current.z);
      if (
        distToMount <= arrivalStopDist ||
        distVehicleCenter <= 1.75 ||
        (boardingElapsedRef.current >= 3.2 && distVehicleCenter <= 6.5)
      ) {
        boardingElapsedRef.current = 0;
        comp.completeBoarding(comp.targetVehicleId);
        return;
      }
    } else if (comp.state === 'approaching_vehicle' && comp.targetVehicleId) {
      const vp = liveVehiclePositions[comp.targetVehicleId];
      if (!vp) {
        comp.commandComeWithMe();
        return;
      }
      const rightX = Math.cos(vp.yaw);
      const rightZ = -Math.sin(vp.yaw);
      const lx = vp.x - rightX * 0.85;
      const lz = vp.z - rightZ * 0.85;
      const rx = vp.x + rightX * 0.85;
      const rz = vp.z + rightZ * 0.85;
      const useLeft =
        Math.hypot(lx - posRef.current.x, lz - posRef.current.z) <=
        Math.hypot(rx - posRef.current.x, rz - posRef.current.z);
      goalX = useLeft ? lx : rx;
      goalZ = useLeft ? lz : rz;
      arrivalStopDist = 1.25;
      maxWalkSpeed = 4.8;
      const distCenter = Math.hypot(vp.x - posRef.current.x, vp.z - posRef.current.z);
      if (Math.hypot(goalX - posRef.current.x, goalZ - posRef.current.z) <= arrivalStopDist || distCenter <= 1.8) {
        comp.completeDriverMount(comp.targetVehicleId);
        return;
      }
    } else if (comp.state === 'entering_hostel') {
      // Walk to the front doorway first, then straight inside Girls Hostel doors before unloading
      if (posRef.current.x > -53.8) {
        goalX = GIRLS_HOSTEL_DOOR_POS[0];
        goalZ = GIRLS_HOSTEL_DOOR_POS[2];
      } else {
        goalX = GIRLS_HOSTEL_INSIDE_POS[0];
        goalZ = GIRLS_HOSTEL_INSIDE_POS[2];
      }
      arrivalStopDist = 0.35;
      maxWalkSpeed = 2.05;
      if (posRef.current.x <= -55.4) {
        comp.finishDismissalUnload();
        return;
      }
    } else if (comp.state === 'dismissed' && comp.dismissGoal) {
      goalX = comp.dismissGoal[0];
      goalZ = comp.dismissGoal[2];
      arrivalStopDist = 1.6;
      maxWalkSpeed = 2.4;
      const dPlayer = Math.hypot(
        livePlayerTransform.x - posRef.current.x,
        livePlayerTransform.z - posRef.current.z
      );
      const dGoal = Math.hypot(goalX - posRef.current.x, goalZ - posRef.current.z);
      if (dPlayer > 48 || (dGoal <= 2.2 && dPlayer > 14)) {
        comp.finishDismissalUnload();
        return;
      }
    }

    const distFinalGoal = Math.hypot(goalX - posRef.current.x, goalZ - posRef.current.z);
    if (comp.state === 'approaching_seat' && distFinalGoal <= arrivalStopDist) {
      comp.markSeated();
      return;
    }

    const isMoving = distFinalGoal > arrivalStopDist && !menuOpen;

    if (isMoving) {
      // Replan path only on significant goal shift or timer (~0.55s)
      pathRepathTimerRef.current += dt;
      const goalMoved = Math.hypot(goalX - pathGoalRef.current.x, goalZ - pathGoalRef.current.z);
      if (pathRef.current.length === 0 || goalMoved > 2.4 || pathRepathTimerRef.current > 0.65) {
        pathRepathTimerRef.current = 0;
        pathGoalRef.current.x = goalX;
        pathGoalRef.current.z = goalZ;
        const pathRes = findCompanionPath(posRef.current.x, posRef.current.z, goalX, goalZ);
        pathRef.current = pathRes.reachable ? pathRes.waypoints : [{ x: goalX, z: goalZ }];
      }

      while (
        pathRef.current.length > 1 &&
        Math.hypot(pathRef.current[0].x - posRef.current.x, pathRef.current[0].z - posRef.current.z) < 1.35
      ) {
        pathRef.current.shift();
      }
      const nextWp = pathRef.current[0] ?? { x: goalX, z: goalZ };

      // Gather dynamic local obstacles (spatial grid NPCs/vehicles, traffic, benches, Saleem)
      const obs = obstaclesScratchRef.current;
      obs.length = 0;
      if (
        gs.playerMode === 'ON_FOOT' &&
        comp.state !== 'boarding' &&
        comp.state !== 'approaching_vehicle' &&
        comp.state !== 'entering_hostel'
      ) {
        obs.push({
          x: livePlayerTransform.x,
          z: livePlayerTransform.z,
          radius: 0.34,
          kind: 'player',
        });
      }
      appendBenchObstacles(obs, posRef.current.x, posRef.current.z);

      const hits = worldSpatialGrid.queryRadiusInto(
        posRef.current.x,
        posRef.current.z,
        10.0,
        spatialHitsScratchRef.current
      );
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        if (h.id === 'companion_sana') continue;
        if (h.kind === 'vehicle') {
          if (h.id === comp.targetVehicleId) continue;
          obs.push({ x: h.x, z: h.z, radius: Math.max(0.8, h.radius), kind: 'vehicle_parked' });
        } else if (h.kind === 'npc') {
          obs.push({ x: h.x, z: h.z, radius: 0.42, kind: 'npc' });
        }
      }
      for (const tr of Object.values(liveTrafficPositions)) {
        if (
          Math.abs(tr.x - posRef.current.x) < 12 &&
          Math.abs(tr.z - posRef.current.z) < 12
        ) {
          obs.push({
            x: tr.x,
            z: tr.z,
            radius: tr.kind === 'car' ? 1.4 : 0.75,
            kind: 'vehicle_moving',
          });
        }
      }

      stepCompanionSteering({
        x: posRef.current.x,
        z: posRef.current.z,
        goalX: nextWp.x,
        goalZ: nextWp.z,
        baseSpeed: maxWalkSpeed,
        obstacles: obs,
        out: STEERING_OUT,
      });

      const targetSpd = STEERING_OUT.shouldWait ? 0 : STEERING_OUT.targetSpeed;
      currentSpeedRef.current = THREE.MathUtils.lerp(
        currentSpeedRef.current,
        targetSpd,
        1 - Math.exp(-8.5 * dt)
      );

      if (currentSpeedRef.current > 0.08) {
        const nextX = posRef.current.x + STEERING_OUT.dirX * currentSpeedRef.current * dt;
        const nextZ = posRef.current.z + STEERING_OUT.dirZ * currentSpeedRef.current * dt;
        const enteringDoorCorridor =
          comp.state === 'entering_hostel' && nextX <= -52.5 && Math.abs(nextZ + 34.0) < 3.6;
        if (enteringDoorCorridor) {
          posRef.current.x = nextX;
          posRef.current.z = nextZ;
        } else {
          const pushed = resolveSolidBoundaryPush(nextX, nextZ, 0.42);
          posRef.current.x = pushed.x;
          posRef.current.z = pushed.z;
        }

        const targetYaw = Math.atan2(STEERING_OUT.dirX, STEERING_OUT.dirZ);
        const yDiff = Math.atan2(
          Math.sin(targetYaw - yawRef.current),
          Math.cos(targetYaw - yawRef.current)
        );
        yawRef.current += yDiff * (1 - Math.exp(-9.0 * dt));
      }

      // Stuck monitoring -> reroute around blocked corners without instant teleporting
      progressCheckTimerRef.current += dt;
      if (progressCheckTimerRef.current >= 0.45) {
        const moved = Math.hypot(
          posRef.current.x - lastProgressPosRef.current.x,
          posRef.current.z - lastProgressPosRef.current.z
        );
        lastProgressPosRef.current.copy(posRef.current);
        if (moved < 0.16 && !STEERING_OUT.shouldWait) {
          stuckSecRef.current += progressCheckTimerRef.current;
          const stage = resolveStuckRecoveryStage(stuckSecRef.current);
          if (stage === 'steering_correction' || stage === 'rerouting') {
            const pathRes = findCompanionPath(posRef.current.x, posRef.current.z, goalX, goalZ);
            if (pathRes.reachable) pathRef.current = pathRes.waypoints;
          } else if (stage === 'alternative_waypoint') {
            const perpX = -STEERING_OUT.dirZ;
            const perpZ = STEERING_OUT.dirX;
            const sideCheck = resolveSolidBoundaryPush(
              posRef.current.x + perpX * 1.15,
              posRef.current.z + perpZ * 1.15,
              0.42
            );
            posRef.current.x = sideCheck.x;
            posRef.current.z = sideCheck.z;
          } else if (stage === 'safe_recovery') {
            stuckSecRef.current = 0;
            const nodePath = findCompanionPath(posRef.current.x, posRef.current.z, goalX, goalZ);
            if (nodePath.reachable) pathRef.current = nodePath.waypoints;
          }
        } else {
          stuckSecRef.current = 0;
        }
        progressCheckTimerRef.current = 0;
      }
    } else {
      currentSpeedRef.current = THREE.MathUtils.lerp(
        currentSpeedRef.current,
        0,
        1 - Math.exp(-10 * dt)
      );
      stuckSecRef.current = 0;
      const dxP = livePlayerTransform.x - posRef.current.x;
      const dzP = livePlayerTransform.z - posRef.current.z;
      if (Math.hypot(dxP, dzP) > 0.35 && currentSpeedRef.current < 0.25) {
        const targetYaw = Math.atan2(dxP, dzP);
        const yDiff = Math.atan2(
          Math.sin(targetYaw - yawRef.current),
          Math.cos(targetYaw - yawRef.current)
        );
        yawRef.current += yDiff * (1 - Math.exp(-6.0 * dt));
      }
    }

    // Ground height track (ground floor 0.04, 1F interior when player is inside upstairs near stairs)
    const targetGroundY =
      livePlayerTransform.y > 2.2 &&
      Math.hypot(livePlayerTransform.x - posRef.current.x, livePlayerTransform.z - posRef.current.z) < 6
        ? Math.max(0.04, livePlayerTransform.y - 0.85)
        : 0.04;
    posRef.current.y = THREE.MathUtils.lerp(posRef.current.y, targetGroundY, Math.min(1, 6 * dt));

    // Animation selection: Female Start Walking -> Walking for walk speeds, run cycle when jogging fast, relaxed talk/idle at rest
    const spd = currentSpeedRef.current;
    if (spd > 4.9) {
      walkElapsedRef.current = 0;
      walkCycleRef.current += dt * computeStrideCadence('run', spd);
      computeCharacterPose('run', walkCycleRef.current, targetPoseRef.current);
      actPlanRef.current.clipName = null;
      actPlanRef.current.maxWeight = 0;
    } else if (spd > 0.28) {
      walkElapsedRef.current += dt;
      walkCycleRef.current += dt * computeStrideCadence('walk', spd);
      computeCharacterPose('walk', walkCycleRef.current, targetPoseRef.current);
      actPlanRef.current = resolveWalkClipPlan('female', walkElapsedRef.current, 0);
    } else {
      walkElapsedRef.current = 0;
      computeCharacterPose('idle', idleTimeRef.current, targetPoseRef.current);
      actPlanRef.current = resolveConversationActPlan({
        characterId: 'char_sana',
        gender: 'female',
        isSeated: false,
        isSpeaking: menuOpen,
        isWalking: false,
        isTransitioningSitStand: false,
        emotion: 'warm',
        lineElapsedSec: idleTimeRef.current % 3.8,
        idleTimeSec: idleTimeRef.current,
      });
      applyConversationPoseEnhancements(
        targetPoseRef.current,
        actPlanRef.current,
        idleTimeRef.current,
        0.5,
        'warm'
      );
    }

    lerpCharacterPose(poseRef.current, targetPoseRef.current, 1 - Math.exp(-12 * dt));
    groupRef.current.position.copy(posRef.current);
    groupRef.current.rotation.y = yawRef.current;

    const dP = Math.hypot(
      livePlayerTransform.x - posRef.current.x,
      livePlayerTransform.z - posRef.current.z
    );
    if (dP < 14) {
      lookAtVecRef.current.set(
        livePlayerTransform.x,
        Math.max(1.42, livePlayerTransform.y + 0.76),
        livePlayerTransform.z
      );
      hasLookRef.current = true;
      facialStateRef.current.lookAtWorldPos = lookAtVecRef.current;
    } else {
      hasLookRef.current = false;
      facialStateRef.current.lookAtWorldPos = null;
    }
    facialStateRef.current.emotion = 'warm';
    facialStateRef.current.isSpeaking = false;

    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.x = posRef.current.x;
    liveSanaTransform.y = posRef.current.y;
    liveSanaTransform.z = posRef.current.z;
    liveSanaTransform.yaw = yawRef.current;
    liveSanaTransform.speedMs = spd;
    liveSanaTransform.state = comp.state;
    worldSpatialGrid.upsert(
      'companion_sana',
      'npc',
      posRef.current.x,
      posRef.current.y,
      posRef.current.z,
      0.5
    );
  });

  if (!isMountedOnFoot || !sanaDef.modelUrl) return null;

  return (
    <group
      ref={groupRef}
      name="sana-persistent-companion"
      position={[posRef.current.x, posRef.current.y, posRef.current.z]}
      rotation={[0, yawRef.current, 0]}
    >
      <AvatarGltfView
        url={sanaDef.modelUrl}
        poseRef={poseRef}
        scale={sanaDef.scale}
        fallback={null}
        animationLod
        facialStateRef={facialStateRef}
        seatedBenchTopY={
          companionState === 'sitting' && seatTarget ? seatTarget.seatTopY : null
        }
        afterPose={(root, dt) => {
          const plan = actPlanRef.current;
          playSocial(root, plan.clipName, dt, {
            mask: plan.mask,
            maxWeight: plan.maxWeight,
            playbackRate: plan.playbackRate,
            timeOffsetSec: plan.timeOffsetSec,
            loop: plan.loop,
            headWeightScale:
              hasLookRef.current && companionState === 'sitting'
                ? 0.16
                : hasLookRef.current
                  ? 0.45
                  : 1.0,
          });
          trackGaze(root, hasLookRef.current ? lookAtVecRef.current : null, dt, {
            seated: companionState === 'sitting',
            relaxFingersWeight: companionState === 'sitting' ? 1 - plan.maxWeight : 0,
          });
        }}
      />
    </group>
  );
};
