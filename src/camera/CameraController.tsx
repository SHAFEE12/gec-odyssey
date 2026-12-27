import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RapierRigidBody, useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { inputManager } from '../input/inputManager';
import { audioManager } from '../audio/audioManager';
import { liveVehicleTransform, useGameStore } from '../state/gameStore';
import { useBadmintonStore } from '../sports/badmintonStore';
import { perfMonitor } from '../engine/perfMonitor';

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

  const yaw = useRef(0);
  const pitch = useRef(0.26);
  const desiredDistance = useRef(5.6);
  const effectiveDistance = useRef(5.6);
  const currentLookAt = useRef(new THREE.Vector3(0, 2, 68));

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

    if (phase === 'playing' && !isMapOpen) {
      const input = inputManager.consumeSnapshot();
      const sens = 0.0024 * mouseSensitivity;
      const ySign = invertY ? -1 : 1;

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

    const target = targetPositionRef.current;
    focusScratch.current.set(target.x, target.y + 1.44, target.z);
    currentLookAt.current.lerp(focusScratch.current, 1 - Math.exp(-16 * dt));

    const cosPitch = Math.cos(pitch.current);
    rayDir.current
      .set(
        Math.sin(yaw.current) * cosPitch,
        Math.sin(pitch.current),
        Math.cos(yaw.current) * cosPitch
      )
      .normalize();

    // Compute camera basis for 5-ray whisker sweep (center + left/right/up/down)
    rightVec.current.crossVectors(worldUp.current, rayDir.current).normalize();
    upVec.current.crossVectors(rayDir.current, rightVec.current).normalize();

    const q0 = performance.now();
    const isDriving = playerMode === 'DRIVING';
    if (isDriving) {
      // Smoothly follow behind the motorcycle heading while keeping mouse-look available
      const behindYaw = liveVehicleTransform.yaw + Math.PI;
      let yawDiff = behindYaw - yaw.current;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      yaw.current += yawDiff * Math.min(1, 3.8 * dt);
      cameraYawRef.current = yaw.current;
    }

    let baseDist = desiredDistance.current;
    if (isDriving) {
      const speedRatio = Math.min(
        1,
        Math.abs(liveVehicleTransform.speedMs) / Math.max(1, liveVehicleTransform.maxSpeedMs)
      );
      const brakePull = liveVehicleTransform.isBraking ? -0.45 * speedRatio : 0;
      if (vehicleCameraMode === 'far') {
        baseDist = 8.6 + speedRatio * 2.0 + brakePull;
      } else if (vehicleCameraMode === 'close') {
        baseDist = 4.3 + speedRatio * 0.9 + brakePull * 0.5;
      } else {
        baseDist = 6.0 + speedRatio * 2.3 + brakePull;
      }
    }

    // Subtle speed-based FOV expansion while driving (smoothly returns to 60° on foot)
    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = isDriving
        ? 60 +
          Math.min(
            1,
            Math.abs(liveVehicleTransform.speedMs) / Math.max(1, liveVehicleTransform.maxSpeedMs)
          ) *
            (liveVehicleTransform.kind === 'bicycle' ? 3.0 : 7.0)
        : 60;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-5.5 * dt));
        camera.updateProjectionMatrix();
      }
    }

    const maxAllowedDist = isIndoor && !isDriving ? Math.min(baseDist, 4.1) : baseDist;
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

    // Fast pull-in on occlusion, smooth hysteresis recovery when unobstructed
    const recoverRate = targetDist < effectiveDistance.current ? 28 : 5.5;
    effectiveDistance.current = THREE.MathUtils.lerp(
      effectiveDistance.current,
      targetDist,
      1 - Math.exp(-recoverRate * dt)
    );

    desiredCamPos.current
      .copy(currentLookAt.current)
      .addScaledVector(rayDir.current, effectiveDistance.current);

    desiredCamPos.current.y = Math.max(0.45, desiredCamPos.current.y);

    camera.position.lerp(desiredCamPos.current, 1 - Math.exp(-18 * dt));
    camera.lookAt(currentLookAt.current);

    // Sync Web Audio listener with active camera at ~20 Hz (zero allocations)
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
