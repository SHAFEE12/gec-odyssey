import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RapierRigidBody, useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { inputManager } from '../input/inputManager';
import { audioManager } from '../audio/audioManager';
import { liveVehicleTransform, useGameStore } from '../state/gameStore';
import { useBadmintonStore } from '../sports/badmintonStore';
import { liveRaceRuntime, useRaceStore } from '../racing/raceStore';
import { perfMonitor } from '../engine/perfMonitor';
import { combatLab, useCombatLab } from '../dev/combatLabStore';
import { useCombatNetwork } from '../multiplayer/combatNetworkStore';
import { useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { liveCinematicCamera, liveInteractiveConversation, liveStoryCombatActors } from '../story/cinematicRuntime';

interface CameraControllerProps {
  targetPositionRef: React.MutableRefObject<THREE.Vector3>;
  cameraYawRef: React.MutableRefObject<number>;
  playerBodyRef: React.MutableRefObject<RapierRigidBody | null>;
}

const WHISKER_RADIUS = 0.32;
const MIN_CAM_DIST = 1.1;

export const CameraController: React.FC<CameraControllerProps> = ({
  targetPositionRef,
  cameraYawRef,
  playerBodyRef,
}) => {
  const { camera } = useThree();
  const { rapier, world } = useRapier();

  const phase = useGameStore((s) => s.phase);
  const isMapOpen = useGameStore((s) => s.isMapOpen);
  const playerMode = useGameStore((s) => s.playerMode);
  const vehicleCameraMode = useGameStore((s) => s.vehicleCameraMode);
  const isIndoor = useGameStore((s) => s.currentInterior.buildingId !== null);
  const mouseSensitivity = useGameStore((s) => s.mouseSensitivity);
  const invertY = useGameStore((s) => s.invertY);
  const reducedCameraMotion = useGameStore((s) => s.reducedCameraMotion);

  const yaw = useRef(0);
  const pitch = useRef(0.26);
  const desiredDistance = useRef(5.6);
  const effectiveDistance = useRef(5.6);
  const currentLookAt = useRef(new THREE.Vector3(0, 2, 68));
  const currentRoll = useRef(0);
  const currentLookYOffset = useRef(1.44);
  const lastMouseOrbitAge = useRef(2.0);
  const prevPlayerMode = useRef(playerMode);
  const introElapsed = useRef(0);
  const finishElapsed = useRef(0);
  const shakeClock = useRef(0);

  // Pre-allocated scratch vectors & ray (zero per-frame GC allocations)
  const focusScratch = useRef(new THREE.Vector3());
  const rayDir = useRef(new THREE.Vector3());
  const rightVec = useRef(new THREE.Vector3());
  const upVec = useRef(new THREE.Vector3());
  const worldUp = useRef(new THREE.Vector3(0, 1, 0));
  const originScratch = useRef(new THREE.Vector3());
  const desiredCamPos = useRef(new THREE.Vector3());
  const rayScratch = useRef(new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }));
  const audioSyncTimer = useRef(0);

  useEffect(() => {
    cameraYawRef.current = yaw.current;
  }, [cameraYawRef]);

  useFrame((_, delta) => {
    const matchState = useBadmintonStore.getState().matchState;
    if (matchState !== 'AVAILABLE' && matchState !== 'CANCELLED') {
      return;
    }
    const dt = Math.min(delta, 0.05);

    if (liveCinematicCamera.active) {
      desiredCamPos.current.set(...liveCinematicCamera.pos);
      focusScratch.current.set(...liveCinematicCamera.target);
      if (liveCinematicCamera.cut) {
        camera.position.copy(desiredCamPos.current);
        currentLookAt.current.copy(focusScratch.current);
        liveCinematicCamera.cut = false;
        if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - liveCinematicCamera.fov) > 0.05) {
          camera.fov = liveCinematicCamera.fov;
          camera.updateProjectionMatrix();
        }
      } else {
        camera.position.lerp(desiredCamPos.current, 1 - Math.exp(-10 * dt));
        currentLookAt.current.lerp(focusScratch.current, 1 - Math.exp(-12 * dt));
        if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - liveCinematicCamera.fov) > 0.05) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, liveCinematicCamera.fov, 1 - Math.exp(-6 * dt));
          camera.updateProjectionMatrix();
        }
      }
      camera.up.set(0, 1, 0);
      camera.lookAt(currentLookAt.current);
      audioSyncTimer.current += dt;
      if (audioSyncTimer.current >= 0.05) {
        audioSyncTimer.current = 0;
        focusScratch.current.sub(camera.position).normalize();
        audioManager.setListenerTransform(
          camera.position.x,
          camera.position.y,
          camera.position.z,
          focusScratch.current.x,
          focusScratch.current.y,
          focusScratch.current.z
        );
      }
      return;
    }

    if (phase === 'playing' && !isMapOpen) {
      const input = inputManager.consumeSnapshot();
      const sens = 0.0024 * mouseSensitivity;
      const ySign = invertY ? -1 : 1;

      if (Math.abs(input.lookDeltaX) > 0.5 || Math.abs(input.lookDeltaY) > 0.5) {
        lastMouseOrbitAge.current = 0;
      } else {
        lastMouseOrbitAge.current = Math.min(10, lastMouseOrbitAge.current + dt);
      }
      yaw.current -= input.lookDeltaX * sens;
      pitch.current = THREE.MathUtils.clamp(
        pitch.current + input.lookDeltaY * sens * ySign,
        -0.18,
        1.15
      );

      if (input.zoomDelta !== 0) {
        desiredDistance.current = THREE.MathUtils.clamp(
          desiredDistance.current + input.zoomDelta * 0.65,
          3.4,
          13.0
        );
      }
      cameraYawRef.current = yaw.current;
    }

    const isDriving = playerMode === 'DRIVING';
    const isPassenger = playerMode === 'PASSENGER';
    const isInVehicle = isDriving || isPassenger;
    if (playerMode !== prevPlayerMode.current) {
      if (isInVehicle && prevPlayerMode.current === 'ON_FOOT') {
        // Trigger smooth entry sweep behind vehicle without abrupt snap
        lastMouseOrbitAge.current = 2.0;
      }
      prevPlayerMode.current = playerMode;
    }
    const isFirstPersonVeh =
      isDriving &&
      (vehicleCameraMode === 'bumper' ||
        vehicleCameraMode === 'cockpit' ||
        vehicleCameraMode === 'rider');

    // Decay impact camera shake smoothly
    shakeClock.current += dt * 42;
    liveVehicleTransform.cameraShake = Math.max(
      0,
      liveVehicleTransform.cameraShake - dt * 2.4
    );
    const shakeAmp = reducedCameraMotion ? 0 : liveVehicleTransform.cameraShake;

    const q0 = performance.now();

    if (isDriving && isFirstPersonVeh && !liveRaceRuntime.introCinematicActive && !liveRaceRuntime.finishCinematicActive) {
      // Bumper / Cockpit / Rider cameras anchored cleanly to vehicle chassis
      const vehYaw = liveVehicleTransform.yaw;
      const sinY = Math.sin(vehYaw);
      const cosY = Math.cos(vehYaw);
      const rightX = cosY;
      const rightZ = -sinY;

      const offset =
        vehicleCameraMode === 'bumper'
          ? liveVehicleTransform.bumperOffset
          : liveVehicleTransform.cockpitOffset;

      const camX =
        liveVehicleTransform.x + rightX * offset[0] + sinY * offset[2];
      const camY = liveVehicleTransform.y + offset[1] - 0.56;
      const camZ =
        liveVehicleTransform.z + rightZ * offset[0] + cosY * offset[2];

      desiredCamPos.current.set(camX, Math.max(0.35, camY), camZ);
      if (shakeAmp > 0.01) {
        desiredCamPos.current.x += Math.sin(shakeClock.current * 1.3) * shakeAmp * 0.14;
        desiredCamPos.current.y += Math.cos(shakeClock.current * 1.7) * shakeAmp * 0.12;
      }

      const lookAhead = 18.0;
      const lookPitch = vehicleCameraMode === 'bumper' ? -0.35 : -0.15;
      focusScratch.current.set(
        camX + sinY * lookAhead,
        Math.max(0.25, camY + lookPitch),
        camZ + cosY * lookAhead
      );

      camera.position.lerp(desiredCamPos.current, 1 - Math.exp(-26 * dt));
      currentLookAt.current.lerp(focusScratch.current, 1 - Math.exp(-24 * dt));

      const targetRoll = reducedCameraMotion
        ? 0
        : liveVehicleTransform.kind === 'car'
          ? -liveVehicleTransform.bodyRollAngle * 0.4
          : liveVehicleTransform.leanAngle * 0.42;
      currentRoll.current = THREE.MathUtils.lerp(currentRoll.current, targetRoll, 1 - Math.exp(-10 * dt));
      camera.up.set(
        Math.sin(currentRoll.current) * cosY,
        Math.cos(currentRoll.current),
        Math.sin(currentRoll.current) * -sinY
      );
      camera.lookAt(currentLookAt.current);

      if (camera instanceof THREE.PerspectiveCamera) {
        const speedRatio = Math.min(
          1,
          Math.abs(liveVehicleTransform.speedMs) / Math.max(1, liveVehicleTransform.maxSpeedMs)
        );
        const fovDelta = reducedCameraMotion ? 3.5 : 13.0;
        const targetFov = 62 + speedRatio * fovDelta;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-6 * dt));
          camera.updateProjectionMatrix();
        }
      }

      // Sync Web Audio listener
      audioSyncTimer.current += dt;
      if (audioSyncTimer.current >= 0.05) {
        audioSyncTimer.current = 0;
        audioManager.setListenerTransform(
          camera.position.x,
          camera.position.y,
          camera.position.z,
          sinY,
          0,
          cosY
        );
      }
      perfMonitor.cameraQueryMs = performance.now() - q0;
      return;
    }

    // Smoothly transition vertical camera look-at framing between on-foot and vehicle classes
    const target = targetPositionRef.current;
    const desiredLookY = isInVehicle
      ? liveVehicleTransform.kind === 'bicycle'
        ? 1.04
        : liveVehicleTransform.kind === 'motorcycle'
          ? 1.08
          : 1.12
      : 1.44;
    currentLookYOffset.current = THREE.MathUtils.lerp(
      currentLookYOffset.current,
      desiredLookY,
      1 - Math.exp(-8 * dt)
    );
    focusScratch.current.set(target.x, target.y + currentLookYOffset.current, target.z);
    const preview = combatLab;
    const net = useCombatNetwork.getState().snapshot;
    const me = useMultiplayerStore.getState().localPlayerId;
    const myFight = net && net.phase !== 'invited' && net.fighters.some(f => f.id === me);
    const netMe = myFight ? net.fighters.find(f => f.id === me) : null;
    const netOther = myFight ? net.fighters.find(f => f.id !== me) : null;
    const combatPlayer = netMe
      ? { position: { x: netMe.x, y: 0.12, z: netMe.z } }
      : liveStoryCombatActors.active
        ? { position: { x: liveStoryCombatActors.playerPos[0], y: liveStoryCombatActors.playerPos[1], z: liveStoryCombatActors.playerPos[2] } }
        : preview.player;
    const combatOpponent = netOther
      ? { position: { x: netOther.x, y: 0.12, z: netOther.z } }
      : liveStoryCombatActors.active
        ? { position: { x: liveStoryCombatActors.opponentPos[0], y: liveStoryCombatActors.opponentPos[1], z: liveStoryCombatActors.opponentPos[2] } }
        : preview.opponent;
    const interactiveActive =
      liveInteractiveConversation.active &&
      !liveInteractiveConversation.pausedOutOfRange &&
      !isInVehicle;

    if (combatPlayer && combatOpponent && !isInVehicle) {
      const p = combatPlayer.position, o = combatOpponent.position;
      const locked = netMe
        ? true
        : liveStoryCombatActors.active
          ? liveStoryCombatActors.lockOn
          : useCombatLab.getState().lockOn;
      focusScratch.current.set((p.x + o.x) * 0.5, p.y + 1.24, (p.z + o.z) * 0.5);
      liveStoryCombatActors.cameraYaw = yaw.current;
      if (locked && lastMouseOrbitAge.current > 0.75) {
        const behind = Math.atan2(p.x - o.x, p.z - o.z) + 0.58;
        const diff = Math.atan2(Math.sin(behind - yaw.current), Math.cos(behind - yaw.current));
        yaw.current += diff * (1 - Math.exp(-3.4 * dt));
        cameraYawRef.current = yaw.current;
        liveStoryCombatActors.cameraYaw = yaw.current;
      }
      if (!reducedCameraMotion && lastMouseOrbitAge.current > 0.75) {
        pitch.current = THREE.MathUtils.lerp(pitch.current, 0.24, 1 - Math.exp(-2.4 * dt));
      }
    } else if (interactiveActive) {
      // Interactive conversation: frame Saleem and active speaker with headroom while
      // letting manual mouse input freely override automatic camera framing.
      const sp = liveInteractiveConversation.speakerPos;
      const isSaleemSpeaker = liveInteractiveConversation.speakerId === 'char_protagonist';
      const targetWeight = isSaleemSpeaker ? 0.38 : 0.56;
      const lookY = target.y + 1.46;
      focusScratch.current.set(
        THREE.MathUtils.lerp(target.x, sp[0], targetWeight),
        lookY,
        THREE.MathUtils.lerp(target.z, sp[2], targetWeight)
      );

      if (lastMouseOrbitAge.current > 1.15 && !reducedCameraMotion) {
        // Gentle over-the-shoulder angle behind Saleem toward conversant
        const toPartnerYaw = Math.atan2(target.x - sp[0], target.z - sp[2]);
        const otsYaw = toPartnerYaw + (isSaleemSpeaker ? -0.44 : 0.44);
        const yawDiff = Math.atan2(Math.sin(otsYaw - yaw.current), Math.cos(otsYaw - yaw.current));
        yaw.current += yawDiff * (1 - Math.exp(-2.2 * dt));
        cameraYawRef.current = yaw.current;
        const targetPitch = 0.12;
        pitch.current = THREE.MathUtils.lerp(pitch.current, targetPitch, 1 - Math.exp(-2.2 * dt));
      }
    }
    currentLookAt.current.lerp(focusScratch.current, 1 - Math.exp(-16 * dt));

    const cosPitch = Math.cos(pitch.current);
    rayDir.current
      .set(
        Math.sin(yaw.current) * cosPitch,
        Math.sin(pitch.current),
        Math.cos(yaw.current) * cosPitch
      )
      .normalize();

    rightVec.current.crossVectors(worldUp.current, rayDir.current).normalize();
    upVec.current.crossVectors(rayDir.current, rightVec.current).normalize();

    if (isDriving) {
      if (liveRaceRuntime.introCinematicActive) {
        const k = inputManager.getKeys();
        if (k.jump) {
          useRaceStore.getState().skipIntroCinematic();
        }
        introElapsed.current += dt;
        const sweep = Math.min(1, introElapsed.current / 3.0);
        const sweepOffset = (1 - sweep) * Math.PI * 0.72;
        yaw.current = liveVehicleTransform.yaw + Math.PI + sweepOffset;
        cameraYawRef.current = yaw.current;
      } else if (liveRaceRuntime.finishCinematicActive) {
        finishElapsed.current += dt;
        yaw.current = liveVehicleTransform.yaw + Math.PI + finishElapsed.current * 0.45;
        cameraYawRef.current = yaw.current;
      } else {
        introElapsed.current = 0;
        finishElapsed.current = 0;
        const absVehSpeed = Math.abs(liveVehicleTransform.speedMs);
        // Only auto-align camera behind vehicle when moving (or right on entry) after brief mouse-orbit idle
        if (lastMouseOrbitAge.current > 1.15 && (absVehSpeed > 1.1 || lastMouseOrbitAge.current < 2.6)) {
          const cornerLead =
            absVehSpeed > 2.5 ? -liveVehicleTransform.steerAngle * 0.28 : 0;
          const behindYaw = liveVehicleTransform.yaw + Math.PI + cornerLead;
          let yawDiff = behindYaw - yaw.current;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          const followRate = absVehSpeed > 1.5 ? 4.2 : 2.6;
          yaw.current += yawDiff * Math.min(1, followRate * dt);
          cameraYawRef.current = yaw.current;
        }
      }
    } else {
      introElapsed.current = 0;
      finishElapsed.current = 0;
    }

    let baseDist = desiredDistance.current;
    if (combatPlayer && combatOpponent && !isInVehicle) {
      baseDist = THREE.MathUtils.clamp(2.95 + Math.hypot(
        combatPlayer.position.x - combatOpponent.position.x,
        combatPlayer.position.z - combatOpponent.position.z) * 0.45 +
        (desiredDistance.current - 5.6) * 0.45, 3.5, 6.4);
    } else if (interactiveActive) {
      const sp = liveInteractiveConversation.speakerPos;
      const pairDist = Math.hypot(target.x - sp[0], target.z - sp[2]);
      baseDist = THREE.MathUtils.clamp(
        2.75 + pairDist * 0.28 + (desiredDistance.current - 5.6) * 0.45,
        3.1,
        5.4
      );
    }
    if (isInVehicle) {
      const speedRatio = Math.min(
        1,
        Math.abs(liveVehicleTransform.speedMs) / Math.max(1, liveVehicleTransform.maxSpeedMs)
      );
      // Acceleration pull-back & braking forward dive
      const accelShift = reducedCameraMotion ? 0 : -liveVehicleTransform.weightTransfer * 0.42;
      const brakePull = liveVehicleTransform.isBraking ? -0.42 * speedRatio : 0;
      if (isPassenger) {
        baseDist = desiredDistance.current + speedRatio * 1.4;
      } else if (vehicleCameraMode === 'far') {
        baseDist = (liveVehicleTransform.kind === 'bicycle' ? 6.2 : liveVehicleTransform.kind === 'motorcycle' ? 7.2 : 8.6) + speedRatio * 2.0 + brakePull + accelShift;
      } else if (vehicleCameraMode === 'close') {
        baseDist = (liveVehicleTransform.kind === 'bicycle' ? 3.2 : liveVehicleTransform.kind === 'motorcycle' ? 3.65 : 4.2) + speedRatio * 0.8 + brakePull * 0.5 + accelShift * 0.6;
      } else {
        baseDist = liveVehicleTransform.kind === 'bicycle'
          ? 3.85 + speedRatio * 0.9 + brakePull + accelShift
          : liveVehicleTransform.kind === 'motorcycle'
            ? 4.45 + speedRatio * 1.25 + brakePull + accelShift
            : 5.8 + speedRatio * 2.1 + brakePull + accelShift;
      }
    }

    // Speed-dependent FOV expansion
    if (camera instanceof THREE.PerspectiveCamera) {
      const maxBoost = reducedCameraMotion
        ? 4.0
        : liveVehicleTransform.kind === 'bicycle'
          ? 4.5
          : 13.5;
      const recentImpact = combatPlayer && combatOpponent && (
        liveStoryCombatActors.recentImpact ||
        preview?.sim?.events.some(event => event.kind === 'hit' || event.kind === 'block' || event.kind === 'parry')
      );
      const targetFov = isInVehicle
        ? 60 +
          Math.min(
            1,
            Math.abs(liveVehicleTransform.speedMs) / Math.max(1, liveVehicleTransform.maxSpeedMs)
          ) *
            maxBoost
        : combatPlayer && combatOpponent
          ? recentImpact && !reducedCameraMotion
            ? 53
            : 52
          : interactiveActive
            ? 52
            : 60;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-5.5 * dt));
        camera.updateProjectionMatrix();
      }
    }

    const maxAllowedDist = isIndoor && !isInVehicle ? Math.min(baseDist, 4.1) : baseDist;
    const maxLen = maxAllowedDist + 0.35;
    let minToi = maxLen;
    const excludeBody = playerBodyRef.current ?? undefined;
    const ray = rayScratch.current;
    ray.dir.x = rayDir.current.x;
    ray.dir.y = rayDir.current.y;
    ray.dir.z = rayDir.current.z;

    const offsets: [number, number][] = [
      [0, 0],
      [-WHISKER_RADIUS, 0],
      [WHISKER_RADIUS, 0],
      [0, WHISKER_RADIUS * 0.85],
      [0, -WHISKER_RADIUS * 0.65],
    ];

    for (let i = 0; i < offsets.length; i++) {
      const [ox, oy] = offsets[i];
      originScratch.current
        .copy(currentLookAt.current)
        .addScaledVector(rightVec.current, ox)
        .addScaledVector(upVec.current, oy);

      ray.origin.x = originScratch.current.x;
      ray.origin.y = originScratch.current.y;
      ray.origin.z = originScratch.current.z;

      const hit = world.castRay(ray, maxLen, true, undefined, undefined, undefined, excludeBody);
      if (hit !== null && hit.timeOfImpact < minToi) {
        minToi = hit.timeOfImpact;
      }
    }

    const targetDist =
      minToi < maxLen ? Math.max(MIN_CAM_DIST, minToi - 0.32) : maxAllowedDist;
    perfMonitor.cameraQueryMs = performance.now() - q0;

    const recoverRate = targetDist < effectiveDistance.current ? 28 : 5.5;
    effectiveDistance.current = THREE.MathUtils.lerp(
      effectiveDistance.current,
      targetDist,
      1 - Math.exp(-recoverRate * dt)
    );

    desiredCamPos.current
      .copy(currentLookAt.current)
      .addScaledVector(rayDir.current, effectiveDistance.current);

    if (shakeAmp > 0.01) {
      desiredCamPos.current.x += Math.sin(shakeClock.current * 1.4) * shakeAmp * 0.22;
      desiredCamPos.current.y += Math.cos(shakeClock.current * 1.9) * shakeAmp * 0.16;
    }
    desiredCamPos.current.y = Math.max(0.45, desiredCamPos.current.y);

    // Subtle cornering / motorcycle lean horizon tilt
    const targetRoll =
      isDriving && !reducedCameraMotion && !liveRaceRuntime.introCinematicActive
        ? liveVehicleTransform.kind === 'car'
          ? -liveVehicleTransform.bodyRollAngle * 0.35
          : liveVehicleTransform.leanAngle * 0.2
        : 0;
    currentRoll.current = THREE.MathUtils.lerp(currentRoll.current, targetRoll, 1 - Math.exp(-8 * dt));
    camera.up.set(
      rightVec.current.x * Math.sin(currentRoll.current),
      Math.cos(currentRoll.current),
      rightVec.current.z * Math.sin(currentRoll.current)
    );

    camera.position.lerp(desiredCamPos.current, 1 - Math.exp(-18 * dt));
    camera.lookAt(currentLookAt.current);

    audioSyncTimer.current += dt;
    if (audioSyncTimer.current >= 0.05) {
      audioSyncTimer.current = 0;
      audioManager.setListenerTransform(
        camera.position.x,
        camera.position.y,
        camera.position.z,
        -rayDir.current.x,
        -rayDir.current.y,
        -rayDir.current.z
      );
    }
  });

  return null;
};
