import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CapsuleCollider, RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { inputManager } from '../input/inputManager';
import { audioManager } from '../audio/audioManager';
import { resolveFootstepSurface } from '../audio/spatialAudio';
import {
  livePlayerTransform,
  liveVehicleTransform,
  SPAWN_POINT,
  useGameStore,
} from '../state/gameStore';
import { resolveCampusZone } from '../world/campusLayout';
import { evaluatePondPlayerState } from '../world/pondPhysics';
import { useBadmintonStore } from '../sports/badmintonStore';
import { avatarFor, getNormalizedAvatarScale } from '../../shared/character/avatarCatalog';
import { useCharacterStore } from '../character/characterStore';
import { getCampusAsset } from '../assets/campusAssetRegistry';
import { AvatarGltfView } from '../character/AvatarGltfView';
import { useCombatNetwork } from '../multiplayer/combatNetworkStore';
import {
  applyPoseToJoints,
  CharacterJointRefs,
  StylizedCharacterMesh,
} from '../character/StylizedCharacterMesh';
import {
  computeCharacterPose,
  computeStrideCadence,
  createNeutralPose,
  lerpCharacterPose,
  selectLocomotionState,
} from '../character/characterAnimator';
import { CharacterAnimationState } from '../character/characterTypes';
import { multiplayerManager } from '../multiplayer/multiplayerManager';
import { liveMultiplayerRuntime, useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { SupportedAnimState } from '../../shared/multiplayer/types';
import {
  applyConversationPoseEnhancements,
  ConversationActPlan,
  createGazeTracker,
  resolveConversationActPlan,
  resolveWalkClipPlan,
} from '../character/conversationAnimator';
import { createDefaultFacialInput, FacialDriverInput } from '../character/facialAnimationDriver';
import { createSocialAnimationPlayer } from '../character/socialAnimationPlayer';
import { isStoryPlayerFrozen, liveInteractiveConversation } from '../story/cinematicRuntime';
import { useStoryStore } from '../story/storyStore';

interface PlayerControllerProps {
  targetPositionRef: React.MutableRefObject<THREE.Vector3>;
  cameraYawRef: React.MutableRefObject<number>;
  playerBodyRef: React.MutableRefObject<RapierRigidBody | null>;
}

const WALK_SPEED = 7.2;
const SPRINT_SPEED = 12.6;
const JUMP_VELOCITY = 9.2;

export const PlayerController: React.FC<PlayerControllerProps> = ({
  targetPositionRef,
  cameraYawRef,
  playerBodyRef,
}) => {
  const rigidBodyRef = useRef<RapierRigidBody>(null);
  const meshGroupRef = useRef<THREE.Group>(null);
  const bodyRigRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);

  const appearance = useCharacterStore((s) => s.appearance);
  const currentPose = useRef(createNeutralPose());
  const targetPose = useRef(createNeutralPose());
  const lastAnimStateRef = useRef<CharacterAnimationState>('idle');
  const animStateRef = useRef<CharacterAnimationState>('idle');
  const animSpeedScaleRef = useRef(1.0);
  const walkElapsedRef = useRef(0);
  const playSocial = React.useMemo(createSocialAnimationPlayer, []);
  const trackGaze = React.useMemo(createGazeTracker, []);
  const convPlanRef = useRef<ConversationActPlan>({
    clipName: null,
    mask: 'upper_body',
    maxWeight: 0,
    playbackRate: 1,
    timeOffsetSec: 0,
    nodAmount: 0,
    isListening: false,
  });
  const convFacialRef = useRef<FacialDriverInput>(createDefaultFacialInput());
  const convLookVecRef = useRef(new THREE.Vector3());
  const hasConvLookRef = useRef(false);
  const lastConvDtRef = useRef(0.016);
  const joints: CharacterJointRefs = {
    bodyRig: bodyRigRef,
    leftLeg: leftLegRef,
    rightLeg: rightLegRef,
    leftKnee: leftKneeRef,
    rightKnee: rightKneeRef,
    leftArm: leftArmRef,
    rightArm: rightArmRef,
  };

  const { rapier, world } = useRapier();

  const phase = useGameStore((s) => s.phase);
  const isMapOpen = useGameStore((s) => s.isMapOpen);
  const playerMode = useGameStore((s) => s.playerMode);
  const pendingExitPos = useGameStore((s) => s.pendingExitPos);
  const clearPendingExitPos = useGameStore((s) => s.clearPendingExitPos);
  const sittingState = useGameStore((s) => s.sittingState);
  const standUp = useGameStore((s) => s.standUp);
  const respawnSignal = useGameStore((s) => s.respawnSignal);
  const triggerRespawn = useGameStore((s) => s.triggerRespawn);
  const updateTelemetry = useGameStore((s) => s.updateTelemetry);
  const setStamina = useGameStore((s) => s.setStamina);
  const showInteractionToast = useGameStore((s) => s.showInteractionToast);

  const wasSitting = useRef(false);
  const wasDriving = useRef(false);
  const lastReturnPos = useRef<[number, number, number] | null>(null);
  const devRepositionRef = useRef<{ pos: [number, number, number] | null } | null>(null);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    import('../dev/devDebugStore').then(({ devPendingReposition }) => {
      devRepositionRef.current = devPendingReposition;
    });
  }, []);

  const characterYaw = useRef(0);
  const coyoteTimer = useRef(0);
  const jumpCooldown = useRef(0);
  const walkCycle = useRef(0);
  const prevCycleSin = useRef(0);
  const wasGrounded = useRef(true);
  const wasInWater = useRef(false);
  const lastPondToastAtRef = useRef(0);
  const landingTimer = useRef(0);
  const idleTime = useRef(0);
  const staminaRef = useRef(100);
  const lastReportedStamina = useRef(100);
  const lastReportedPos = useRef({ x: SPAWN_POINT[0], y: SPAWN_POINT[1], z: SPAWN_POINT[2] });
  const lastReportedZone = useRef('Main Entrance Gate');
  const lastReportedSpeed = useRef(0);
  const telemetryTimer = useRef(0);
  const groundRayRef = useRef(new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));

  // Sync rigidBodyRef out for CameraController raycast exclusion
  useEffect(() => {
    playerBodyRef.current = rigidBodyRef.current;
    return () => {
      playerBodyRef.current = null;
    };
  }, [playerBodyRef]);

  // Handle manual or out-of-bounds respawn
  useEffect(() => {
    if (!rigidBodyRef.current) return;
    rigidBodyRef.current.setEnabled(playerMode !== 'DRIVING' && playerMode !== 'PASSENGER');
    rigidBodyRef.current.setTranslation(
      { x: SPAWN_POINT[0], y: SPAWN_POINT[1], z: SPAWN_POINT[2] },
      true
    );
    rigidBodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
    targetPositionRef.current.set(SPAWN_POINT[0], SPAWN_POINT[1], SPAWN_POINT[2]);
    livePlayerTransform.x = SPAWN_POINT[0];
    livePlayerTransform.y = SPAWN_POINT[1];
    livePlayerTransform.z = SPAWN_POINT[2];
    staminaRef.current = 100;
    setStamina(100);
  }, [respawnSignal, setStamina, targetPositionRef]);

  // Handle sitting enter/exit transitions safely
  useEffect(() => {
    const rb = rigidBodyRef.current;
    if (!rb) return;
    if (sittingState && !wasSitting.current) {
      wasSitting.current = true;
      lastReturnPos.current = sittingState.returnPos;
      rb.setTranslation(
        { x: sittingState.seatPos[0], y: sittingState.seatPos[1], z: sittingState.seatPos[2] },
        true
      );
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      characterYaw.current = sittingState.yaw;
      staminaRef.current = 100;
      setStamina(100);
    } else if (!sittingState && wasSitting.current) {
      wasSitting.current = false;
      const ret = lastReturnPos.current;
      if (ret) {
        rb.setTranslation({ x: ret[0], y: Math.max(ret[1], 1.0), z: ret[2] }, true);
        rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      lastReturnPos.current = null;
    }
  }, [sittingState, setStamina]);

  // Disable player rigid body & collider while driving or riding as passenger; re-enable on dismount
  useEffect(() => {
    const rb = rigidBodyRef.current;
    if (!rb) return;
    const inVeh = playerMode === 'DRIVING' || playerMode === 'PASSENGER';
    if (inVeh && !wasDriving.current) {
      wasDriving.current = true;
      rb.setLinvel({ x: 0, y: 0, z: 0 }, false);
      rb.setEnabled(false);
    } else if (!inVeh && wasDriving.current) {
      wasDriving.current = false;
      rb.setEnabled(true);
    }
  }, [playerMode]);

  // Place player safely at validated dismount position after exiting vehicle
  useEffect(() => {
    if (!pendingExitPos || !rigidBodyRef.current) return;
    rigidBodyRef.current.setEnabled(true);
    rigidBodyRef.current.setTranslation(
      { x: pendingExitPos[0], y: pendingExitPos[1], z: pendingExitPos[2] },
      true
    );
    rigidBodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
    livePlayerTransform.x = pendingExitPos[0];
    livePlayerTransform.y = pendingExitPos[1];
    livePlayerTransform.z = pendingExitPos[2];
    targetPositionRef.current.set(pendingExitPos[0], pendingExitPos[1], pendingExitPos[2]);
    clearPendingExitPos();
  }, [pendingExitPos, clearPendingExitPos, targetPositionRef]);

  useFrame((_, delta) => {
    const rb = rigidBodyRef.current;
    if (!rb) return;
    const mpMode = useMultiplayerStore.getState().mode;
    const dt = Math.min(delta, 0.05);

    // Apply authoritative multiplayer spawn or reconciliation correction when queued
    if (mpMode === 'multiplayer') {
      if (liveMultiplayerRuntime.pendingSpawnPos) {
        const sp = liveMultiplayerRuntime.pendingSpawnPos;
        liveMultiplayerRuntime.pendingSpawnPos = null;
        rb.setTranslation({ x: sp[0], y: sp[1], z: sp[2] }, true);
        rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        targetPositionRef.current.set(sp[0], sp[1], sp[2]);
        livePlayerTransform.x = sp[0];
        livePlayerTransform.y = sp[1];
        livePlayerTransform.z = sp[2];
        return;
      }
      if (liveMultiplayerRuntime.pendingCorrectionPos) {
        const cp = liveMultiplayerRuntime.pendingCorrectionPos;
        liveMultiplayerRuntime.pendingCorrectionPos = null;
        rb.setTranslation({ x: cp[0], y: cp[1], z: cp[2] }, true);
        rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        targetPositionRef.current.set(cp[0], cp[1], cp[2]);
        livePlayerTransform.x = cp[0];
        livePlayerTransform.y = cp[1];
        livePlayerTransform.z = cp[2];
        return;
      }
    }

    if (phase !== 'playing') {
      // In multiplayer, pausing suspends local input & sends idle/paused state without freezing the world
      if (
        mpMode === 'multiplayer' &&
        phase === 'paused' &&
        playerMode !== 'DRIVING' &&
        playerMode !== 'PASSENGER'
      ) {
        const pos = rb.translation();
        const vel = rb.linvel();
        rb.setLinvel({ x: 0, y: Math.min(vel.y, 0), z: 0 }, true);
        const pausedAnim: SupportedAnimState = sittingState ? 'sit' : 'idle';
        idleTime.current += dt;
        computeCharacterPose(pausedAnim, idleTime.current, targetPose.current);
        lerpCharacterPose(currentPose.current, targetPose.current, 1 - Math.exp(-12 * dt));
        applyPoseToJoints(joints, currentPose.current);
        multiplayerManager.sendPlayerUpdate({
          dtSec: Math.max(0.016, dt),
          pos: [pos.x, pos.y, pos.z],
          yaw: characterYaw.current,
          vel: [0, 0, 0],
          moveDir: [0, 0],
          animState: pausedAnim,
          isGrounded: true,
          isSprinting: false,
          isSitting: Boolean(sittingState),
          isPaused: true,
          interiorBuildingId: useGameStore.getState().currentInterior.buildingId,
        });
      }
      return;
    }

    // DEV-ONLY safe debug repositioning (stripped in production builds)
    if (import.meta.env.DEV && devRepositionRef.current?.pos) {
      const target = devRepositionRef.current.pos;
      devRepositionRef.current.pos = null;
      rb.setTranslation({ x: target[0], y: target[1], z: target[2] }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      livePlayerTransform.x = target[0];
      livePlayerTransform.y = target[1];
      livePlayerTransform.z = target[2];
      targetPositionRef.current.set(target[0], target[1], target[2]);
      updateTelemetry({
        position: [target[0], target[1], target[2]],
        speed: 0,
        zone: resolveCampusZone(target[0], target[2]),
      });
      return;
    }

    // Story teleport (new story start, resume, checkpoint recovery)
    const storyTeleport = useStoryStore.getState().pendingPlayerTeleport;
    if (storyTeleport) {
      useStoryStore.getState().clearPendingTeleport();
      if (useGameStore.getState().playerMode === 'DRIVING' || useGameStore.getState().playerMode === 'PASSENGER') {
        useGameStore.getState().exitVehicle(storyTeleport.position);
      }
      rb.setEnabled(true);
      rb.setTranslation(
        { x: storyTeleport.position[0], y: storyTeleport.position[1], z: storyTeleport.position[2] },
        true
      );
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      characterYaw.current = storyTeleport.yaw;
      livePlayerTransform.x = storyTeleport.position[0];
      livePlayerTransform.y = storyTeleport.position[1];
      livePlayerTransform.z = storyTeleport.position[2];
      livePlayerTransform.yaw = storyTeleport.yaw;
      targetPositionRef.current.set(...storyTeleport.position);
      return;
    }

    // Freeze & hide player capsule mesh during active story cinematics or story combat
    if (isStoryPlayerFrozen()) {
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      if (meshGroupRef.current) meshGroupRef.current.visible = false;
      return;
    }

    // While playing badminton, keep normal player physics & mesh hidden on court
    const matchState = useBadmintonStore.getState().matchState;
    if (matchState !== 'AVAILABLE' && matchState !== 'CANCELLED') {
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      if (meshGroupRef.current) meshGroupRef.current.visible = false;
      return;
    } else if (
      meshGroupRef.current &&
      playerMode !== 'DRIVING' &&
      playerMode !== 'PASSENGER' &&
      !meshGroupRef.current.visible
    ) {
      meshGroupRef.current.visible = true;
    }

    // While driving or riding as passenger, player rigid body is disabled via setEnabled(false);
    // mirror vehicle position for minimap, zones, and camera target.
    if (playerMode === 'DRIVING' || playerMode === 'PASSENGER') {
      livePlayerTransform.x = liveVehicleTransform.x;
      livePlayerTransform.y = liveVehicleTransform.y;
      livePlayerTransform.z = liveVehicleTransform.z;
      livePlayerTransform.yaw = liveVehicleTransform.yaw;
      targetPositionRef.current.set(
        liveVehicleTransform.x,
        liveVehicleTransform.y + 0.4,
        liveVehicleTransform.z
      );
      telemetryTimer.current += dt;
      if (telemetryTimer.current >= 0.2) {
        telemetryTimer.current = 0;
        updateTelemetry({
          position: [liveVehicleTransform.x, liveVehicleTransform.y, liveVehicleTransform.z],
          speed: Number(Math.abs(liveVehicleTransform.speedMs).toFixed(1)),
          zone: resolveCampusZone(liveVehicleTransform.x, liveVehicleTransform.z),
        });
      }
      return;
    }

    const pos = rb.translation();
    const vel = rb.linvel();

    targetPositionRef.current.set(pos.x, pos.y, pos.z);
    livePlayerTransform.x = pos.x;
    livePlayerTransform.y = pos.y;
    livePlayerTransform.z = pos.z;
    livePlayerTransform.yaw = characterYaw.current;

    // Seated state: freeze physics & play seated pose; Space stands up
    if (sittingState) {
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      const sitInput = isMapOpen ? { jump: false } : inputManager.consumeSnapshot();
      if (sitInput.jump) {
        if (mpMode === 'multiplayer') {
          multiplayerManager.sendStandRequest();
        }
        standUp();
        return;
      }
      computeCharacterPose('sit', idleTime.current, targetPose.current);
      lerpCharacterPose(currentPose.current, targetPose.current, 1 - Math.exp(-14 * dt));
      if (meshGroupRef.current) meshGroupRef.current.rotation.y = characterYaw.current;
      applyPoseToJoints(joints, currentPose.current);
      if (mpMode === 'multiplayer') {
        multiplayerManager.sendPlayerUpdate({
          dtSec: Math.max(0.016, dt),
          pos: [pos.x, pos.y, pos.z],
          yaw: characterYaw.current,
          vel: [0, 0, 0],
          moveDir: [0, 0],
          animState: 'sit',
          isGrounded: true,
          isSprinting: false,
          isSitting: true,
          isPaused: false,
          interiorBuildingId: useGameStore.getState().currentInterior.buildingId,
        });
      }
      return;
    }

    if (pos.y < -15) {
      triggerRespawn();
      return;
    }

    // Pond wading, deep-water resistance, and deep-basin shore recovery
    const pondEval = evaluatePondPlayerState(pos.x, pos.y, pos.z);
    if (pondEval.shouldRecover) {
      rb.setTranslation(
        { x: pondEval.recoveryPos[0], y: pondEval.recoveryPos[1], z: pondEval.recoveryPos[2] },
        true
      );
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      wasInWater.current = false;
      audioManager.playWaterSplash(1.0);
      const nowMs = performance.now();
      if (nowMs - lastPondToastAtRef.current > 2500) {
        lastPondToastAtRef.current = nowMs;
        showInteractionToast('Deep Water', 'Returned safely to the pond shore.');
      }
      return;
    }

    if (pondEval.inWater && !wasInWater.current) {
      audioManager.playWaterSplash(Math.min(1, 0.45 + Math.abs(vel.y) * 0.08));
    }
    wasInWater.current = pondEval.inWater;

    // Grounded check via pre-allocated downward raycast
    const ray = groundRayRef.current;
    ray.origin.x = pos.x;
    ray.origin.y = pos.y;
    ray.origin.z = pos.z;
    const hit = world.castRay(ray, 1.05, true, undefined, undefined, undefined, rb);
    const isGrounded = hit !== null;

    if (isGrounded && !wasGrounded.current && vel.y < -2.5) {
      landingTimer.current = 0.18;
      if (pondEval.inWater) {
        audioManager.playWaterSplash(0.65);
      } else {
        audioManager.playLand();
      }
    }
    wasGrounded.current = isGrounded;

    if (isGrounded) {
      coyoteTimer.current = 0.12;
    } else {
      coyoteTimer.current = Math.max(0, coyoteTimer.current - dt);
    }
    jumpCooldown.current = Math.max(0, jumpCooldown.current - dt);
    landingTimer.current = Math.max(0, landingTimer.current - dt);

    const input = isMapOpen
      ? {
          forward: false,
          backward: false,
          left: false,
          right: false,
          jump: false,
          sprint: false,
        }
      : inputManager.getKeys();

    const moveZ = (input.backward ? 1 : 0) - (input.forward ? 1 : 0);
    const moveX = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    const hasMove = moveX !== 0 || moveZ !== 0;
    let isSprinting = false;

    if (hasMove && input.sprint && staminaRef.current > 2) {
      isSprinting = true;
      staminaRef.current = Math.max(0, staminaRef.current - 26 * dt);
    } else {
      staminaRef.current = Math.min(100, staminaRef.current + 18 * dt);
    }

    const targetSpeed = (isSprinting ? SPRINT_SPEED : WALK_SPEED) * pondEval.speedMultiplier;
    let desiredVx = 0;
    let desiredVz = 0;

    if (hasMove) {
      const yaw = cameraYawRef.current;
      const forwardX = -Math.sin(yaw);
      const forwardZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);

      const dirX = rightX * moveX - forwardX * moveZ;
      const dirZ = rightZ * moveX - forwardZ * moveZ;
      const len = Math.hypot(dirX, dirZ) || 1;
      const normX = dirX / len;
      const normZ = dirZ / len;

      desiredVx = normX * targetSpeed;
      desiredVz = normZ * targetSpeed;

      const targetCharYaw = Math.atan2(normX, normZ);
      let angleDiff = targetCharYaw - characterYaw.current;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      characterYaw.current += angleDiff * Math.min(1, 14 * dt);
    }

    const accel = isGrounded ? 18 : 7;
    let nextVx = THREE.MathUtils.lerp(vel.x, desiredVx, Math.min(1, accel * dt));
    let nextVz = THREE.MathUtils.lerp(vel.z, desiredVz, Math.min(1, accel * dt));

    if (pondEval.isDeepBlocked) {
      const radialVel = nextVx * pondEval.outwardX + nextVz * pondEval.outwardZ;
      if (radialVel < 0) {
        nextVx = nextVx - radialVel * pondEval.outwardX + pondEval.outwardX * 1.1;
        nextVz = nextVz - radialVel * pondEval.outwardZ + pondEval.outwardZ * 1.1;
        const nowMs = performance.now();
        if (nowMs - lastPondToastAtRef.current > 4000) {
          lastPondToastAtRef.current = nowMs;
          showInteractionToast(
            'Deep Water',
            'You can wade along the ghat steps and shallow edge, but the center is too deep.'
          );
        }
      }
    }

    let nextVy = vel.y;
    if (input.jump && coyoteTimer.current > 0 && jumpCooldown.current <= 0) {
      nextVy = JUMP_VELOCITY * (pondEval.inWater ? 0.84 : 1.0);
      coyoteTimer.current = 0;
      jumpCooldown.current = 0.25;
      audioManager.playJump();
    }

    rb.setLinvel({ x: nextVx, y: nextVy, z: nextVz }, true);

    // =====================================================
    // Articulated Character Animation (Idle/Walk/Run/Sprint/Jump/Land)
    // =====================================================
    const horizSpeed = Math.hypot(nextVx, nextVz);
    idleTime.current += dt;
    lastConvDtRef.current = dt;

    // Interactive conversation layering on Saleem's live playable avatar (no duplicate avatar)
    const convActive =
      liveInteractiveConversation.active && !liveInteractiveConversation.pausedOutOfRange;
    if (convActive) {
      const sp = liveInteractiveConversation.speakerPos;
      if (horizSpeed < 0.25) {
        const dxSp = sp[0] - pos.x;
        const dzSp = sp[2] - pos.z;
        if (dxSp * dxSp + dzSp * dzSp > 0.09) {
          const lookYaw = Math.atan2(dxSp, dzSp);
          let yDiff = lookYaw - characterYaw.current;
          while (yDiff > Math.PI) yDiff -= Math.PI * 2;
          while (yDiff < -Math.PI) yDiff += Math.PI * 2;
          characterYaw.current += yDiff * Math.min(1, 5.5 * dt);
        }
      }
      convLookVecRef.current.set(sp[0], sp[1] + 1.5, sp[2]);
      hasConvLookRef.current = true;
      convFacialRef.current.lookAtWorldPos = convLookVecRef.current;
      const isSaleemSpeaking = liveInteractiveConversation.speakerId === 'char_protagonist';
      convFacialRef.current.emotion = isSaleemSpeaking
        ? liveInteractiveConversation.emotion
        : 'determined';
      convFacialRef.current.isSpeaking = false;

      convPlanRef.current = resolveConversationActPlan({
        characterId: 'char_protagonist',
        gender: avatarFor(appearance.avatarId).gender,
        isSeated: false,
        isSpeaking: isSaleemSpeaking,
        isWalking: horizSpeed > 0.45,
        walkElapsedSec: walkElapsedRef.current,
        isTransitioningSitStand: false,
        emotion: convFacialRef.current.emotion,
        lineElapsedSec: liveInteractiveConversation.lineElapsedSec,
        lineText: liveInteractiveConversation.lineText,
        idleTimeSec: idleTime.current,
      });
    } else {
      hasConvLookRef.current = false;
      convFacialRef.current.lookAtWorldPos = null;
      convFacialRef.current.emotion = 'neutral';
      convFacialRef.current.isSpeaking = false;
      convPlanRef.current.clipName = null;
      convPlanRef.current.maxWeight = 0;
    }

    if (meshGroupRef.current) {
      meshGroupRef.current.rotation.y = characterYaw.current;
    }

    const animState = selectLocomotionState({
      horizSpeed,
      isGrounded,
      landingTimer: landingTimer.current,
      isSprinting,
      currentState: lastAnimStateRef.current,
    });
    lastAnimStateRef.current = animState;
    animStateRef.current = animState;
    let cycleParam = idleTime.current;

    if (animState === 'walk') {
      walkElapsedRef.current += dt;
    } else {
      walkElapsedRef.current = 0;
    }

    if (animState === 'walk' && (!convActive || horizSpeed > 0.45)) {
      convPlanRef.current = resolveWalkClipPlan(
        avatarFor(appearance.avatarId).gender,
        walkElapsedRef.current,
        0
      );
    }

    if (animState === 'walk' || animState === 'run' || animState === 'sprint') {
      const cadence = computeStrideCadence(animState, horizSpeed);
      walkCycle.current += dt * cadence;
      const cycleSin = Math.sin(walkCycle.current);
      cycleParam = walkCycle.current;
      animSpeedScaleRef.current = Math.max(0.6, Math.min(1.6, cadence / 8.5));

      if ((prevCycleSin.current <= 0 && cycleSin > 0) || (prevCycleSin.current >= 0 && cycleSin < 0)) {
        const gs = useGameStore.getState();
        const footSurf = resolveFootstepSurface({
          x: pos.x,
          z: pos.z,
          isIndoor: gs.currentInterior.buildingId !== null,
          isWet: gs.weatherMode === 'rain',
          inWater: pondEval.inWater,
        });
        audioManager.playFootstep(isSprinting, footSurf);
      }
      prevCycleSin.current = cycleSin;
    } else {
      animSpeedScaleRef.current = 1.0;
    }

    computeCharacterPose(animState, cycleParam, targetPose.current);
    if (convActive && horizSpeed < 0.45) {
      applyConversationPoseEnhancements(
        targetPose.current,
        convPlanRef.current,
        idleTime.current,
        0,
        convFacialRef.current.emotion
      );
    }
    lerpCharacterPose(currentPose.current, targetPose.current, 1 - Math.exp(-16 * dt));
    applyPoseToJoints(joints, currentPose.current);

    if (mpMode === 'multiplayer') {
      const syncAnim: SupportedAnimState =
        animState === 'walk' ||
        animState === 'run' ||
        animState === 'sprint' ||
        animState === 'jump' ||
        animState === 'land' ||
        animState === 'sit'
          ? animState
          : 'idle';
      const invSpd = horizSpeed > 0.05 ? 1 / horizSpeed : 0;
      multiplayerManager.sendPlayerUpdate({
        dtSec: Math.max(0.016, dt),
        pos: [pos.x, pos.y, pos.z],
        yaw: characterYaw.current,
        vel: [nextVx, nextVy, nextVz],
        moveDir: hasMove ? [nextVx * invSpd, nextVz * invSpd] : [0, 0],
        animState: syncAnim,
        isGrounded,
        isSprinting,
        isSitting: false,
        isPaused: false,
        interiorBuildingId: useGameStore.getState().currentInterior.buildingId,
      });
    }

    // Throttled telemetry sync (5 Hz) — only push to Zustand when values actually change
    // (Minimap runs at 30 Hz directly off livePlayerTransform with zero React re-renders)
    telemetryTimer.current += dt;
    if (telemetryTimer.current >= 0.2) {
      telemetryTimer.current = 0;
      const roundedStamina = Math.round(staminaRef.current);
      if (roundedStamina !== lastReportedStamina.current) {
        lastReportedStamina.current = roundedStamina;
        setStamina(roundedStamina);
      }

      const roundedSpeed = Number(horizSpeed.toFixed(1));
      const movedDist = Math.hypot(
        pos.x - lastReportedPos.current.x,
        pos.z - lastReportedPos.current.z
      );
      const interior = useGameStore.getState().currentInterior;
      const zone = interior.buildingId
        ? `${interior.roomName ?? interior.buildingName ?? 'Interior'} (${interior.floor === 1 ? '1F' : 'GF'})`
        : resolveCampusZone(pos.x, pos.z);

      if (
        movedDist > 0.05 ||
        roundedSpeed !== lastReportedSpeed.current ||
        zone !== lastReportedZone.current
      ) {
        lastReportedPos.current.x = pos.x;
        lastReportedPos.current.y = pos.y;
        lastReportedPos.current.z = pos.z;
        lastReportedSpeed.current = roundedSpeed;
        lastReportedZone.current = zone;

        updateTelemetry({
          position: [pos.x, pos.y, pos.z],
          speed: roundedSpeed,
          isGrounded,
          isSprinting,
          zone,
        });
      }
    }
  });

  const playerAvatarAsset = getCampusAsset('character.player.default');
  const selectedAvatarUrl = avatarFor(appearance.avatarId).url || playerAvatarAsset?.modelUrl;
  const fight = useCombatNetwork(s => s.snapshot);
  const localCombatId = useMultiplayerStore(s => s.localPlayerId);
  const proceduralFallback = <StylizedCharacterMesh appearance={appearance} joints={joints} />;

  return (
    <RigidBody
      ref={rigidBodyRef}
      position={SPAWN_POINT}
      colliders={false}
      enabledRotations={[false, false, false]}
      mass={1}
      linearDamping={0.2}
    >
      <CapsuleCollider args={[0.48, 0.34]} />

      <group
        ref={meshGroupRef}
        position={[0, -0.82, 0]}
        visible={playerMode !== 'DRIVING' && playerMode !== 'PASSENGER' &&
          !(fight && fight.phase !== 'invited' && fight.fighters.some(f => f.id === localCombatId))}
      >
        {selectedAvatarUrl ? (
          <AvatarGltfView
            url={selectedAvatarUrl}
            poseRef={currentPose}
            scale={getNormalizedAvatarScale(selectedAvatarUrl)}
            fallback={proceduralFallback}
            facialStateRef={convFacialRef}
            afterPose={(root, dt) => {
              const plan = convPlanRef.current;
              playSocial(root, plan.clipName, dt, {
                mask: plan.mask,
                maxWeight: plan.maxWeight,
                playbackRate: plan.playbackRate,
                timeOffsetSec: plan.timeOffsetSec,
                loop: plan.loop,
              });
              trackGaze(root, hasConvLookRef.current ? convLookVecRef.current : null, dt, {
                seated: false,
                relaxFingersWeight: hasConvLookRef.current ? 1 - plan.maxWeight : 0,
              });
            }}
          />
        ) : (
          proceduralFallback
        )}
      </group>
    </RigidBody>
  );
};
