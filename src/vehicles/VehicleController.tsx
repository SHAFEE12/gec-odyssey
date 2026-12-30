import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { CollisionEnterPayload, CuboidCollider, RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { inputManager } from '../input/inputManager';
import { audioManager } from '../audio/audioManager';
import {
  livePlayerTransform,
  liveVehiclePositions,
  liveVehicleTransform,
  QUALITY_PRESETS,
  useGameStore,
} from '../state/gameStore';
import { getCampusAsset } from '../assets/campusAssetRegistry';
import { extendMeshoptLoader } from '../assets/gltfLoaderConfig';
import { vehicleTemplateCache } from '../assets/vehicleTemplateCache';
import { MotorcycleMesh } from './MotorcycleMesh';
import { BicycleMesh } from './BicycleMesh';
import { CarMesh } from './CarMesh';
import {
  BicycleGltfView,
  CarGltfView,
  MotorcycleGltfView,
} from './VehicleGltfViews';
import { SAFE_EXIT_MAX_SPEED_MS, VEHICLE_CONFIGS } from './vehicleRegistry';
import {
  createVehicleMotionSample,
  liveVehicleMotionById,
} from './vehicleAnimationStateMachine';
import { createEffectiveSurface, resolveCampusSurfaceInto } from './surfacePhysics';
import {
  computeWorldVelocityXZ,
  createVehicleDynamicState,
  msToKmh,
  sanitizeFinite,
  stepVehicleDynamics,
} from './vehicleDynamics';
import { CollisionTargetKind, evaluateVehicleCollision } from './collisionSystem';
import { emitTireMark, emitVehicleParticles } from './VehicleEffects';
import { liveRaceRuntime, useRaceStore } from '../racing/raceStore';
import { worldSpatialGrid } from '../engine/spatialHashGrid';
import { evaluatePondVehicleState } from '../world/pondPhysics';
import { multiplayerManager } from '../multiplayer/multiplayerManager';
import { liveMultiplayerRuntime, useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { getStoryCharacter } from '../story/characterRegistry';
import { useStoryStore } from '../story/storyStore';
import { liveSanaTransform, useSanaCompanionStore } from '../companion/sanaCompanionStore';
import { findSafeCompanionSpawn, GIRLS_HOSTEL_FRONT_POS } from '../companion/sanaNavigation';
import {
  CompanionRoadWaypoint,
  computeCompanionVehicleControl,
  findCompanionRoadPath,
  findNearestRoadNode,
  COMPANION_ROAD_GRAPH,
  recordConvoyBreadcrumb,
} from '../companion/sanaVehicleFollow';
import { NpcObstacle } from '../npc/npcSteering';
import { liveNpcPositions } from '../npc/npcState';
import { liveTrafficPositions } from './trafficRoutes';
import { ParkedVehicleSpec } from './vehicleTypes';

interface VehicleControllerProps {
  spec: ParkedVehicleSpec;
}

const CAR_WHEEL_OFFSETS: readonly [number, number][] = [
  [0.84, 1.24],  // FL
  [-0.84, 1.24], // FR
  [0.84, -1.24], // RL
  [-0.84, -1.24], // RR
];

/**
 * Shared Rapier physics controller supporting motorcycles, bicycles, and cars.
 * Uses pure modular dynamics (vehicleDynamics.ts) + O(1) spatial surfaces (surfacePhysics.ts).
 *
 * Physics ownership model:
 * - Rapier's CuboidCollider owns solid world collision and vertical gravity.
 * - Lightweight downward wheel raycasts run ONLY while driven (0 raycasts when parked)
 *   to drive visual suspension travel, wheel ground offset, and terrain pitch/roll alignment.
 */
export const VehicleController: React.FC<VehicleControllerProps> = ({ spec }) => {
  const config = VEHICLE_CONFIGS[spec.configId];
  const rbRef = useRef<RapierRigidBody>(null);

  // Two-wheel refs
  const frontWheelRef = useRef<THREE.Group>(null);
  const rearWheelRef = useRef<THREE.Group>(null);
  const steerPivotRef = useRef<THREE.Group>(null);
  const pedalCrankRef = useRef<THREE.Group>(null);
  const riderRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);

  // Four-wheel refs
  const flWheelPivotRef = useRef<THREE.Group>(null);
  const frWheelPivotRef = useRef<THREE.Group>(null);
  const flWheelSpinRef = useRef<THREE.Group>(null);
  const frWheelSpinRef = useRef<THREE.Group>(null);
  const rlWheelSpinRef = useRef<THREE.Group>(null);
  const rrWheelSpinRef = useRef<THREE.Group>(null);
  const flSuspRef = useRef<THREE.Group>(null);
  const frSuspRef = useRef<THREE.Group>(null);
  const rlSuspRef = useRef<THREE.Group>(null);
  const rrSuspRef = useRef<THREE.Group>(null);

  // Lighting feedback refs
  const brakeLightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const reverseLightMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const tiltGroupRef = useRef<THREE.Group>(null);
  const visualGroupRef = useRef<THREE.Group>(null);

  const { rapier, world } = useRapier();

  const phase = useGameStore((s) => s.phase);
  const period = useGameStore((s) => s.clockDisplay.period);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const reducedVehicleMemory = useGameStore((state) => state.lowMemoryMode);
  const useHighDetailVehicleGlb = QUALITY_PRESETS[graphicsQuality].useHighDetailVehicleGlb && !reducedVehicleMemory;
  const isMapOpen = useGameStore((s) => s.isMapOpen);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const vehicleCameraMode = useGameStore((s) => s.vehicleCameraMode);
  const vehicleResetSignal = useGameStore((s) => s.vehicleResetSignal);
  const updateVehicleTelemetry = useGameStore((s) => s.updateVehicleTelemetry);
  const exitVehicle = useGameStore((s) => s.exitVehicle);
  const showInteractionToast = useGameStore((s) => s.showInteractionToast);

  const isDriven = activeVehicleId === spec.instanceId;
  const mpMode = useMultiplayerStore((s) => s.mode);
  const companionState = useSanaCompanionStore((s) => s.state);
  const companionVehicleId = useSanaCompanionStore((s) => s.targetVehicleId);
  const isCompanionDriven =
    mpMode === 'solo' &&
    companionState === 'driving_separate' &&
    companionVehicleId === spec.instanceId &&
    !isDriven &&
    config.kind === 'motorcycle';
  const hasDriver = isDriven || isCompanionDriven;
  const isTwoWheel = config.kind === 'motorcycle' || config.kind === 'bicycle';
  const lowMemoryMode = useGameStore((s) => s.lowMemoryMode);
  const sanaPassengerVehicleId = useStoryStore((s) => s.sanaPassengerVehicleId);
  const sanaDef = getStoryCharacter('char_sana');
  const storyPassenger =
    sanaPassengerVehicleId === spec.instanceId &&
    !isCompanionDriven &&
    sanaDef.modelUrl &&
    (config.kind === 'motorcycle' || config.kind === 'car')
      ? { modelUrl: sanaDef.modelUrl, scale: sanaDef.scale }
      : null;

  // Nearby-entity lazy GLB loading with hysteresis (prevents eager GPU OOM on distant vehicles)
  const [withinGlbLoadRadius, setWithinGlbLoadRadius] = useState(() => {
    const dx = spec.spawnPos[0] - livePlayerTransform.x;
    const dz = spec.spawnPos[2] - livePlayerTransform.z;
    const enterR = lowMemoryMode ? 36 : 62;
    return dx * dx + dz * dz <= enterR * enterR;
  });
  const glbCheckTimerRef = useRef(0);

  // Zero-allocation pre-allocated simulation state & scratch objects
  const dynStateRef = useRef(createVehicleDynamicState(spec.spawnYaw));
  const surfaceScratchRef = useRef(createEffectiveSurface());
  const prevSpeedRef = useRef(0);
  const telemetryTimerRef = useRef(0);
  const skidTimerRef = useRef(0);
  const lastPondToastAtRef = useRef(0);
  const lastImpactAtRef = useRef(0);
  const lastContactTargetRef = useRef<{
    kind: CollisionTargetKind;
    timeMs: number;
    otherSpeedMs: number;
    lateralSign: number;
  }>({ kind: 'concrete', timeMs: 0, otherSpeedMs: 0, lateralSign: 1 });
  const wheelSuspYRef = useRef([0, 0, 0, 0]);
  const groundPitchRef = useRef(0);
  const groundRollRef = useRef(0);
  const companionRoadPathRef = useRef<CompanionRoadWaypoint[]>([]);
  const companionRepathTimerRef = useRef(0);
  const companionConvoyActiveRef = useRef(false);
  const companionObstaclesRef = useRef<NpcObstacle[]>([]);

  const quatScratch = useRef(new THREE.Quaternion());
  const yAxis = useRef(new THREE.Vector3(0, 1, 0));
  const exitRayRef = useRef(new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }));
  const suspRayRef = useRef(new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));
  const headlightTarget = useRef((() => {
    const obj = new THREE.Object3D();
    obj.position.set(0, -0.35, 16);
    return obj;
  })());

  useEffect(() => {
    liveVehiclePositions[spec.instanceId] = {
      x: spec.spawnPos[0],
      y: spec.spawnPos[1],
      z: spec.spawnPos[2],
      yaw: spec.spawnYaw,
    };
    liveVehicleMotionById[spec.instanceId] = createVehicleMotionSample(config.kind);
    return () => {
      delete liveVehiclePositions[spec.instanceId];
      delete liveVehicleMotionById[spec.instanceId];
    };
  }, [spec, config.kind]);

  // Helper to silence audio cleanly when leaving or pausing a vehicle
  const resetDynamicState = (yaw: number) => {
    const s = dynStateRef.current;
    s.speed = 0;
    s.lateralSpeed = 0;
    s.slipAngleRad = 0;
    s.yaw = yaw;
    s.steerAngle = 0;
    s.leanAngle = 0;
    s.pitchAngle = 0;
    s.bodyRollAngle = 0;
    s.weightTransfer = 0;
    s.engineRpmNorm = 0;
    s.throttleLoad = 0;
    s.currentGear = 0;
    s.driveState = 'IDLE';
    s.isBraking = false;
    s.isReversing = false;
    s.isPedaling = false;
    s.isDrifting = false;
    s.condition = 100;
    s.instabilityTimer = 0;
    s.disabledTimer = 0;
    prevSpeedRef.current = 0;
    groundPitchRef.current = 0;
    groundRollRef.current = 0;
    wheelSuspYRef.current[0] = 0;
    wheelSuspYRef.current[1] = 0;
    wheelSuspYRef.current[2] = 0;
    wheelSuspYRef.current[3] = 0;
  };

  // Safe near-stationary dismount with Rapier wall validation
  useEffect(() => {
    if (!isDriven) return;

    const handleDismountAttempt = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const state = useGameStore.getState();
      if (state.phase !== 'playing' || state.isMapOpen || state.activeVehicleId !== spec.instanceId) {
        return;
      }
      const isMp = useMultiplayerStore.getState().mode === 'multiplayer';
      if (e.code === 'KeyH') {
        if (config.kind === 'bicycle') audioManager.playBell();
        else audioManager.playHorn();
        if (isMp) multiplayerManager.sendVehicleHorn(spec.instanceId);
        return;
      }
      if (e.code === 'KeyG' && !isMp && (config.kind === 'motorcycle' || config.kind === 'car')) {
        const storyNow = useStoryStore.getState();
        const compNow = useSanaCompanionStore.getState();
        const isUnlocked =
          compNow.unlocked || storyNow.completedChapters.includes('ch1_unknown_call');
        if (
          isUnlocked &&
          storyNow.sanaPassengerVehicleId !== spec.instanceId &&
          compNow.state !== 'inactive' &&
          compNow.state !== 'boarding'
        ) {
          const rbNow = rbRef.current;
          const posNow = rbNow?.translation();
          const speedAbs = Math.abs(dynStateRef.current.speed);
          if (speedAbs > SAFE_EXIT_MAX_SPEED_MS) {
            showInteractionToast('Ride with me', 'Stop the vehicle first so Sana can board.');
            return;
          }
          if (posNow) {
            const yawNow = dynStateRef.current.yaw;
            const dSana = Math.hypot(liveSanaTransform.x - posNow.x, liveSanaTransform.z - posNow.z);
            if (dSana <= 30) {
              if (compNow.state === 'sitting') compNow.commandStandFromSeat();
              if (compNow.state === 'driving_separate') {
                const safeOff = findSafeCompanionSpawn({
                  anchorX: liveSanaTransform.x,
                  anchorY: 0.04,
                  anchorZ: liveSanaTransform.z,
                  anchorYaw: yawNow,
                  playerX: posNow.x,
                  playerZ: posNow.z,
                  sideDist: 1.35,
                });
                compNow.parkAndDismountSeparateVehicle(safeOff, yawNow);
              }
              const rightX = Math.cos(yawNow);
              const rightZ = -Math.sin(yawNow);
              const side = config.kind === 'car' ? 1.25 : 0.8;
              audioManager.playInteract();
              compNow.commandBoardVehicle(spec.instanceId, [
                posNow.x + rightX * side,
                0.04,
                posNow.z + rightZ * side,
              ]);
            }
          }
        }
        return;
      }
      if (e.code !== 'KeyE') return;
      // Pressing E at a Racing Hub opens Race Selection instead of dismounting
      if (useRaceStore.getState().isSelectionOpen || state.activeInteractable?.actionType === 'race_hub') {
        return;
      }
      // Prevent accidental mid-race dismounting
      if (liveRaceRuntime.active) {
        showInteractionToast(
          'Race In Progress',
          'Use Abandon race on screen or press R to return to free roam.'
        );
        return;
      }
      if (Math.abs(dynStateRef.current.speed) > SAFE_EXIT_MAX_SPEED_MS) {
        showInteractionToast(
          'Too Fast to Exit',
          `Stop completely (below 4 km/h) before exiting ${config.name}.`
        );
        return;
      }
      if (isMp) {
        multiplayerManager.sendVehicleDismountRequest();
        return;
      }

      const rb = rbRef.current;
      if (!rb) return;
      const pos = rb.translation();
      const yaw = dynStateRef.current.yaw;
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);

      const exitDist = config.kind === 'car' ? 2.05 : 1.45;
      const rayDist = exitDist + 0.35;

      const candidates: [number, number][] = [
        [-rightX, -rightZ],
        [rightX, rightZ],
        [-fwdX, -fwdZ],
      ];

      let chosenX = pos.x - rightX * exitDist;
      let chosenZ = pos.z - rightZ * exitDist;
      const ray = exitRayRef.current;
      ray.origin.x = pos.x;
      ray.origin.y = pos.y + 0.6;
      ray.origin.z = pos.z;

      for (const [dx, dz] of candidates) {
        ray.dir.x = dx;
        ray.dir.y = 0;
        ray.dir.z = dz;
        const hit = world.castRay(ray, rayDist, true, undefined, undefined, undefined, rb);
        if (!hit) {
          chosenX = pos.x + dx * exitDist;
          chosenZ = pos.z + dz * exitDist;
          break;
        }
      }

      rb.setLinvel({ x: 0, y: 0, z: 0 }, false);
      resetDynamicState(yaw);
      liveVehicleTransform.active = false;
      liveVehicleTransform.id = null;
      liveVehicleTransform.speedMs = 0;
      liveVehicleTransform.isBraking = false;
      audioManager.updateVehicleAudio({
        active: false,
        kind: config.kind,
        performanceTier: config.performanceTier,
        gear: 0,
        speedMs: 0,
        rpmNorm: 0,
        throttleLoad: 0,
        isBraking: false,
        isPedaling: false,
        isDrifting: false,
        surfaceNoiseGain: 0,
        surfaceNoiseFreqHz: 420,
        isWet: false,
      });
      audioManager.playInteract();

      // Transition Sana off passenger seat cleanly to collision-checked ground position beside stopped vehicle
      const storyState = useStoryStore.getState();
      const compStore = useSanaCompanionStore.getState();
      if (
        storyState.sanaPassengerVehicleId === spec.instanceId &&
        (storyState.campaignMode === 'free_roam' ||
          storyState.completedChapters.includes('ch1_unknown_call') ||
          compStore.unlocked)
      ) {
        const extraObs = Object.entries(liveVehiclePositions)
          .filter(([id]) => id !== spec.instanceId)
          .map(([, vp]) => ({ x: vp.x, z: vp.z, radius: 1.4 }));
        const safeSanaPos = findSafeCompanionSpawn({
          anchorX: pos.x,
          anchorY: Math.max(0.04, pos.y - config.halfExtents[1] + 0.04),
          anchorZ: pos.z,
          anchorYaw: yaw,
          playerX: chosenX,
          playerZ: chosenZ,
          sideDist: config.kind === 'car' ? 1.9 : 1.35,
          extraObstacles: extraObs,
        });
        compStore.dismountPassenger(safeSanaPos, yaw);
      }

      exitVehicle([chosenX, Math.max(pos.y + 0.85, 1.4), chosenZ]);
    };

    window.addEventListener('keydown', handleDismountAttempt);
    return () => window.removeEventListener('keydown', handleDismountAttempt);
  }, [isDriven, spec.instanceId, config.name, config.kind, exitVehicle, showInteractionToast, world]);

  // Auto-board Sana when Saleem mounts a stopped 2+ seat vehicle nearby in solo free-roam
  useEffect(() => {
    if (!isDriven) return;
    if (useMultiplayerStore.getState().mode !== 'solo') return;
    if (config.kind !== 'motorcycle' && config.kind !== 'car') return;
    const story = useStoryStore.getState();
    const comp = useSanaCompanionStore.getState();
    if (story.campaignMode !== 'free_roam') return;
    if (!comp.unlocked && !story.completedChapters.includes('ch1_unknown_call')) return;
    if (
      comp.state === 'driving_separate' &&
      comp.targetVehicleId === spec.instanceId
    ) {
      comp.completeBoarding(spec.instanceId);
      return;
    }
    if (
      (comp.state === 'following' ||
        comp.state === 'boarding' ||
        comp.state === 'sitting' ||
        comp.state === 'approaching_seat') &&
      liveSanaTransform.visibleOnFoot
    ) {
      const vp = liveVehiclePositions[spec.instanceId];
      const vx = vp?.x ?? spec.spawnPos[0];
      const vz = vp?.z ?? spec.spawnPos[2];
      const vyaw = vp?.yaw ?? spec.spawnYaw;
      if (Math.hypot(liveSanaTransform.x - vx, liveSanaTransform.z - vz) <= 28) {
        const rightX = Math.cos(vyaw);
        const rightZ = -Math.sin(vyaw);
        const side = config.kind === 'car' ? 1.25 : 0.80;
        comp.commandBoardVehicle(spec.instanceId, [vx + rightX * side, 0.04, vz + rightZ * side]);
      }
    }
  }, [isDriven, spec.instanceId, spec.spawnPos, spec.spawnYaw, config.kind]);

  // Sync initial multiplayer position when taking driver seat
  useEffect(() => {
    if (!isDriven) return;
    if (useMultiplayerStore.getState().mode !== 'multiplayer') return;
    const rb = rbRef.current;
    const latest = liveMultiplayerRuntime.vehicleSyncBuffer.getLatestState(spec.instanceId);
    if (rb && latest) {
      rb.setTranslation({ x: latest.pos[0], y: latest.pos[1], z: latest.pos[2] }, true);
      rb.setLinvel({ x: latest.vel[0], y: latest.vel[1], z: latest.vel[2] }, true);
      resetDynamicState(latest.yaw);
      dynStateRef.current.speed = latest.speedMs;
      quatScratch.current.setFromAxisAngle(yAxis.current, latest.yaw);
      rb.setRotation(quatScratch.current, true);
    }
  }, [isDriven, spec.instanceId]);

  // Safe vehicle reset (`R` while driving)
  useEffect(() => {
    if (!isDriven || vehicleResetSignal === 0) return;
    const rb = rbRef.current;
    if (!rb) return;
    if (useMultiplayerStore.getState().mode === 'multiplayer') {
      multiplayerManager.sendVehicleResetRequest(spec.instanceId);
    }
    useSanaCompanionStore
      .getState()
      .handleVehicleLostOrReset(
        spec.instanceId,
        [spec.spawnPos[0] + 1.6, Math.max(0.04, spec.spawnPos[1] - 0.5), spec.spawnPos[2]],
        spec.spawnYaw
      );
    rb.setTranslation(
      { x: spec.spawnPos[0], y: spec.spawnPos[1] + 0.35, z: spec.spawnPos[2] },
      true
    );
    rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
    resetDynamicState(spec.spawnYaw);
    quatScratch.current.setFromAxisAngle(yAxis.current, spec.spawnYaw);
    rb.setRotation(quatScratch.current, true);
    showInteractionToast('Vehicle Reset', `${config.name} returned to its parking spot.`);
  }, [vehicleResetSignal, isDriven, spec, config.name, showInteractionToast]);

  const applyVehicleImpact = (
    rb: RapierRigidBody,
    pos: { x: number; y: number; z: number },
    impactSpeedMs: number,
    targetKind: CollisionTargetKind,
    surfaceId: ReturnType<typeof createEffectiveSurface>['id'],
    lateralSign: number
  ) => {
    const nowMs = performance.now();
    if (nowMs - lastImpactAtRef.current < 190) return;
    const dyn = dynStateRef.current;
    const outcome = evaluateVehicleCollision({
      impactSpeedMs,
      vehicleKind: config.kind,
      massKg: config.massKg,
      targetKind,
      surfaceId,
      lateralSign,
    });
    if (outcome.severity === 'none') return;
    lastImpactAtRef.current = nowMs;

    const fwdX = Math.sin(dyn.yaw);
    const fwdZ = Math.cos(dyn.yaw);
    dyn.speed =
      dyn.speed * outcome.speedRetention -
      Math.sign(dyn.speed || 1) * outcome.reboundSpeedMs * 0.25;
    dyn.lateralSpeed = THREE.MathUtils.clamp(
      dyn.lateralSpeed + outcome.spinLateralImpulse,
      -12,
      12
    );
    dyn.condition = Math.max(0, dyn.condition - outcome.damagePoints);
    dyn.instabilityTimer = Math.max(dyn.instabilityTimer, outcome.instabilitySec);
    if (outcome.disableSec > 0) {
      dyn.disabledTimer = Math.max(dyn.disabledTimer, outcome.disableSec);
    }

    liveVehicleTransform.cameraShake = Math.min(
      1,
      Math.max(liveVehicleTransform.cameraShake, outcome.shakeIntensity)
    );

    audioManager.playCollisionSeverity(
      outcome.severity,
      targetKind === 'vehicle' || targetKind === 'metal'
    );

    if (outcome.particleCount > 0) {
      emitVehicleParticles({
        x: pos.x + fwdX * config.halfExtents[2] * 0.85,
        y: pos.y + 0.25,
        z: pos.z + fwdZ * config.halfExtents[2] * 0.85,
        kind: outcome.particleKind,
        count: outcome.particleCount,
        dirX: -fwdX,
        dirZ: -fwdZ,
      });
    }

    if (outcome.riderFall && isTwoWheel) {
      if (liveRaceRuntime.active || useMultiplayerStore.getState().mode === 'multiplayer') {
        // Keep server/client seat ownership synchronized on heavy crashes; brief stall + recovery
        rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        dyn.speed = 0;
        dyn.lateralSpeed = 0;
        dyn.disabledTimer = Math.max(dyn.disabledTimer, 1.3);
        showInteractionToast(
          'Heavy Crash',
          'Lost balance on impact — recovering control (press R to reset)...'
        );
      } else {
        // Non-graphic rider separation on severe 2-wheel crash in solo free roam with wall-safe exit
        const rightX = Math.cos(dyn.yaw);
        const rightZ = -Math.sin(dyn.yaw);
        const fwdX = Math.sin(dyn.yaw);
        const fwdZ = Math.cos(dyn.yaw);
        const side = lateralSign >= 0 ? 1 : -1;
        const exitDist = 1.6;
        const candidates: [number, number][] = [
          [rightX * side, rightZ * side],
          [-rightX * side, -rightZ * side],
          [-fwdX, -fwdZ],
          [fwdX, fwdZ],
        ];
        let exitX = pos.x + rightX * side * exitDist;
        let exitZ = pos.z + rightZ * side * exitDist;
        const ray = exitRayRef.current;
        ray.origin.x = pos.x;
        ray.origin.y = pos.y + 0.6;
        ray.origin.z = pos.z;
        for (const [dx, dz] of candidates) {
          ray.dir.x = dx;
          ray.dir.y = 0;
          ray.dir.z = dz;
          if (!world.castRay(ray, exitDist + 0.45, true, undefined, undefined, undefined, rb)) {
            exitX = pos.x + dx * exitDist;
            exitZ = pos.z + dz * exitDist;
            break;
          }
        }
        rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        const fallYaw = dyn.yaw;
        resetDynamicState(fallYaw);
        liveVehicleTransform.active = false;
        liveVehicleTransform.id = null;
        liveVehicleTransform.speedMs = 0;
        liveVehicleTransform.isBraking = false;
        audioManager.updateVehicleAudio({
          active: false,
          kind: config.kind,
          performanceTier: config.performanceTier,
          gear: 0,
          speedMs: 0,
          rpmNorm: 0,
          throttleLoad: 0,
          isBraking: false,
          isPedaling: false,
          isDrifting: false,
          surfaceNoiseGain: 0,
          surfaceNoiseFreqHz: 420,
          isWet: false,
        });
        if (useStoryStore.getState().sanaPassengerVehicleId === spec.instanceId) {
          useSanaCompanionStore
            .getState()
            .dismountPassenger(
              [exitX, Math.max(0.04, pos.y - config.halfExtents[1] + 0.04), exitZ],
              fallYaw
            );
        }
        exitVehicle([exitX, Math.max(pos.y + 0.85, 1.4), exitZ]);
        showInteractionToast(
          'Heavy Fall',
          `Thrown clear of ${config.name}. Walk back and press E to remount.`
        );
      }
    } else if (outcome.severity === 'severe') {
      showInteractionToast(
        'Severe Impact',
        dyn.disabledTimer > 0
          ? `${config.name} stalled briefly — press R to reset if stuck.`
          : 'Heavy impact damaged handling — press R to reset.'
      );
    }
  };

  const handleCollisionEnter = (payload: CollisionEnterPayload) => {
    if (!isDriven || phase !== 'playing') return;
    const otherRb = payload.other.rigidBody;
    const objName = String(
      payload.other.rigidBodyObject?.name || payload.other.colliderObject?.name || ''
    ).toLowerCase();

    let targetKind: CollisionTargetKind = 'concrete';
    let otherSpeedMs = 0;
    if (otherRb) {
      const ov = otherRb.linvel();
      otherSpeedMs = Math.hypot(ov.x, ov.z);
    }
    if (
      objName.includes('traffic') ||
      objName.includes('vehicle') ||
      objName.includes('racer') ||
      otherSpeedMs > 0.8
    ) {
      targetKind = 'vehicle';
    } else if (
      objName.includes('gate') ||
      objName.includes('pole') ||
      objName.includes('rail') ||
      objName.includes('barrier') ||
      objName.includes('lamp') ||
      objName.includes('fence')
    ) {
      targetKind = 'metal';
    }

    const pos = rbRef.current?.translation();
    const dyn = dynStateRef.current;
    let lateralSign = 1;
    if (pos && payload.other.rigidBodyObject) {
      const op = payload.other.rigidBodyObject.position;
      const rightX = Math.cos(dyn.yaw);
      const rightZ = -Math.sin(dyn.yaw);
      lateralSign = (op.x - pos.x) * rightX + (op.z - pos.z) * rightZ >= 0 ? 1 : -1;
    }

    lastContactTargetRef.current = {
      kind: targetKind,
      timeMs: performance.now(),
      otherSpeedMs,
      lateralSign,
    };

    // Direct contact against moving vehicles or traffic may push back without large ego drop
    if (pos && targetKind === 'vehicle' && rbRef.current) {
      const relSpeed = Math.abs(dyn.speed) + otherSpeedMs;
      if (relSpeed > 4.0) {
        applyVehicleImpact(
          rbRef.current,
          pos,
          relSpeed,
          'vehicle',
          surfaceScratchRef.current.id,
          lateralSign
        );
      }
    }
  };

  useFrame((_, delta) => {
    const rb = rbRef.current;
    if (!rb) return;
    const dt = Math.min(delta, 0.05);
    const pos = rb.translation();
    const vel = rb.linvel();
    const dyn = dynStateRef.current;

    // Sanity recovery for NaN, Infinity, falling below terrain, or physics launch > 10m
    if (
      !Number.isFinite(pos.x) ||
      !Number.isFinite(pos.y) ||
      !Number.isFinite(pos.z) ||
      !Number.isFinite(vel.x) ||
      !Number.isFinite(vel.y) ||
      !Number.isFinite(vel.z) ||
      pos.y < -2 ||
      pos.y > 10
    ) {
      rb.setTranslation(
        { x: spec.spawnPos[0], y: spec.spawnPos[1] + 0.35, z: spec.spawnPos[2] },
        true
      );
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      resetDynamicState(spec.spawnYaw);
      quatScratch.current.setFromAxisAngle(yAxis.current, spec.spawnYaw);
      rb.setRotation(quatScratch.current, true);
      return;
    }

    liveVehiclePositions[spec.instanceId] = {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      yaw: dyn.yaw,
    };
    worldSpatialGrid.upsert(
      spec.instanceId,
      'vehicle',
      pos.x,
      pos.y,
      pos.z,
      config.kind === 'car' ? 2.1 : 1.0
    );

    if (!hasDriver || phase !== 'playing') {
      companionConvoyActiveRef.current = false;
      if (isDriven && phase !== 'playing') {
        audioManager.updateVehicleAudio({
          active: false,
          kind: config.kind,
          performanceTier: config.performanceTier,
          gear: 0,
          speedMs: 0,
          rpmNorm: 0,
          throttleLoad: 0,
          isBraking: false,
          isPedaling: false,
          isDrifting: false,
          surfaceNoiseGain: 0,
          surfaceNoiseFreqHz: 420,
          isWet: false,
        });
      }
      // Put settled parked rigid bodies to sleep so Rapier broadphase skips idle checks
      if (
        Math.abs(vel.x) < 0.03 &&
        Math.abs(vel.y) < 0.05 &&
        Math.abs(vel.z) < 0.03 &&
        !rb.isSleeping()
      ) {
        rb.sleep();
      }
      // Distance-based visual culling & one-time latched GLB mount (never unmounts/remounts)
      const dist = Math.hypot(livePlayerTransform.x - pos.x, livePlayerTransform.z - pos.z);
      if (visualGroupRef.current) {
        visualGroupRef.current.visible = dist < (lowMemoryMode ? 42 : 70);
      }
      if (!withinGlbLoadRadius) {
        glbCheckTimerRef.current += dt;
        if (glbCheckTimerRef.current >= 0.35) {
          glbCheckTimerRef.current = 0;
          const playerSpeedMs = liveVehicleTransform.active
            ? Math.abs(liveVehicleTransform.speedMs)
            : 0;
          const prepR = (lowMemoryMode ? 52 : 86) + Math.min(60, playerSpeedMs * 3.5);
          if (useHighDetailVehicleGlb && dist <= prepR) {
            const entry = getCampusAsset(config.assetId);
            const prepUrl = entry?.optimizedUrl ?? entry?.modelUrl;
            if (prepUrl) {
              const priority = dist <= 70 ? 90 : 55;
              vehicleTemplateCache.schedulePreparation(prepUrl, config.kind, priority, (u) => {
                useGLTF.preload(u, false, false, extendMeshoptLoader);
              });
            }
          }
          const enterR = lowMemoryMode ? 38 : 64;
          if (dist <= enterR) {
            setWithinGlbLoadRadius(true);
          }
        }
      }
      // Settle tilt gently once parked; zero raycasts for parked vehicles
      if (tiltGroupRef.current) {
        const parkLean = isTwoWheel ? 0.08 : 0;
        if (Math.abs(tiltGroupRef.current.rotation.z - parkLean) > 0.004) {
          tiltGroupRef.current.rotation.z = THREE.MathUtils.lerp(
            tiltGroupRef.current.rotation.z,
            parkLean,
            0.12
          );
        }
        if (Math.abs(tiltGroupRef.current.rotation.x) > 0.004) {
          tiltGroupRef.current.rotation.x = THREE.MathUtils.lerp(
            tiltGroupRef.current.rotation.x,
            0,
            0.12
          );
        }
      }
      return;
    }

    if (visualGroupRef.current && !visualGroupRef.current.visible) {
      visualGroupRef.current.visible = true;
    }
    if (rb.isSleeping()) {
      rb.wakeUp();
    }

    const onPhoneCall = useStoryStore.getState().activeDialogue?.source === 'phone';
    let input =
      isMapOpen || liveRaceRuntime.freezePlayerVehicle || onPhoneCall
        ? { forward: false, backward: false, left: false, right: false, jump: false }
        : inputManager.getKeys();
    let companionSteerOverride: number | null = null;

    if (isDriven) {
      recordConvoyBreadcrumb(pos.x, pos.z, dyn.speed);

      // Girls Hostel drop-off arrival while riding together on the same bike/car
      const storyStateNow = useStoryStore.getState();
      const compNow = useSanaCompanionStore.getState();
      if (
        compNow.dropOffHostelActive &&
        storyStateNow.sanaPassengerVehicleId === spec.instanceId &&
        Math.hypot(pos.x - GIRLS_HOSTEL_FRONT_POS[0], pos.z - GIRLS_HOSTEL_FRONT_POS[2]) <= 11.5 &&
        Math.abs(dyn.speed) <= 1.8
      ) {
        const extraObs = Object.entries(liveVehiclePositions)
          .filter(([id]) => id !== spec.instanceId)
          .map(([, vp]) => ({ x: vp.x, z: vp.z, radius: 1.4 }));
        const safeSanaPos = findSafeCompanionSpawn({
          anchorX: pos.x,
          anchorY: Math.max(0.04, pos.y - config.halfExtents[1] + 0.04),
          anchorZ: pos.z,
          anchorYaw: dyn.yaw,
          sideDist: config.kind === 'car' ? 1.85 : 1.3,
          extraObstacles: extraObs,
        });
        compNow.dismountPassenger(safeSanaPos, dyn.yaw);
        compNow.beginHostelEntry();
      }
    }

    if (isCompanionDriven) {
      const gs = useGameStore.getState();
      const compNow = useSanaCompanionStore.getState();
      const playerDriving = gs.playerMode === 'DRIVING';
      const pX = playerDriving ? liveVehicleTransform.x : livePlayerTransform.x;
      const pZ = playerDriving ? liveVehicleTransform.z : livePlayerTransform.z;
      const pYaw = playerDriving ? liveVehicleTransform.yaw : livePlayerTransform.yaw;
      const pSpeed = playerDriving ? liveVehicleTransform.speedMs : 0;

      if (playerDriving) {
        recordConvoyBreadcrumb(pX, pZ, pSpeed);
        if (Math.abs(pSpeed) > 1.5 || Math.hypot(pX - pos.x, pZ - pos.z) > 14) {
          companionConvoyActiveRef.current = true;
        }
      }

      // Escorting to Girls Hostel in separate bike -> park neatly on arrival at Girls Hostel walkway
      if (compNow.dropOffHostelActive) {
        const dPlayerHostel = Math.hypot(
          pX - GIRLS_HOSTEL_FRONT_POS[0],
          pZ - GIRLS_HOSTEL_FRONT_POS[2]
        );
        const dBikeHostel = Math.hypot(
          pos.x - GIRLS_HOSTEL_FRONT_POS[0],
          pos.z - GIRLS_HOSTEL_FRONT_POS[2]
        );
        if (dPlayerHostel <= 13.5 && dBikeHostel <= 16.0) {
          rb.setLinvel({ x: 0, y: 0, z: 0 }, false);
          resetDynamicState(dyn.yaw);
          const safeSanaPos = findSafeCompanionSpawn({
            anchorX: pos.x,
            anchorY: Math.max(0.04, pos.y - config.halfExtents[1] + 0.04),
            anchorZ: pos.z,
            anchorYaw: dyn.yaw,
            playerX: pX,
            playerZ: pZ,
            sideDist: 1.35,
          });
          compNow.parkAndDismountSeparateVehicle(safeSanaPos, dyn.yaw);
          compNow.beginHostelEntry();
          return;
        }
      }

      const distToPlayer = Math.hypot(pX - pos.x, pZ - pos.z);
      // Recover onto a nearby drivable road behind Saleem ONLY if stalled/stranded > 105m away
      if (distToPlayer > 105 && (Math.abs(dyn.speed) < 1.6 || distToPlayer > 175)) {
        const behindX = pX - Math.sin(pYaw) * 32;
        const behindZ = pZ - Math.cos(pYaw) * 32;
        const nodeId = findNearestRoadNode(behindX, behindZ);
        const rn = nodeId ? COMPANION_ROAD_GRAPH[nodeId] : null;
        const recX = rn ? (rn.x + behindX) * 0.5 : behindX;
        const recZ = rn ? (rn.z + behindZ) * 0.5 : behindZ;
        const safeRec = findSafeCompanionSpawn({
          anchorX: recX,
          anchorY: 0.68,
          anchorZ: recZ,
          anchorYaw: pYaw,
          playerX: pX,
          playerZ: pZ,
          sideDist: 2.0,
        });
        const faceYaw = Math.atan2(pX - safeRec[0], pZ - safeRec[2]);
        rb.setTranslation({ x: safeRec[0], y: 0.72, z: safeRec[2] }, true);
        rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        resetDynamicState(faceYaw);
        dyn.speed = Math.min(20, Math.max(8, Math.abs(pSpeed)));
        quatScratch.current.setFromAxisAngle(yAxis.current, faceYaw);
        rb.setRotation(quatScratch.current, true);
        companionRoadPathRef.current = findCompanionRoadPath(safeRec[0], safeRec[2], pX, pZ);
        return;
      }

      const followGoalX = compNow.dropOffHostelActive && distToPlayer > 28
        ? GIRLS_HOSTEL_FRONT_POS[0]
        : pX - Math.sin(pYaw) * 6.5 + Math.cos(pYaw) * 1.4;
      const followGoalZ = compNow.dropOffHostelActive && distToPlayer > 28
        ? GIRLS_HOSTEL_FRONT_POS[2]
        : pZ - Math.cos(pYaw) * 6.5 - Math.sin(pYaw) * 1.4;

      companionRepathTimerRef.current += dt;
      if (companionRoadPathRef.current.length === 0 || companionRepathTimerRef.current >= 0.35) {
        companionRepathTimerRef.current = 0;
        companionRoadPathRef.current = findCompanionRoadPath(pos.x, pos.z, followGoalX, followGoalZ);
      }
      const vehFwdX = Math.sin(dyn.yaw);
      const vehFwdZ = Math.cos(dyn.yaw);
      while (companionRoadPathRef.current.length > 1) {
        const w0 = companionRoadPathRef.current[0];
        const dxW = w0.x - pos.x;
        const dzW = w0.z - pos.z;
        const distW = Math.hypot(dxW, dzW);
        const dotFwd = dxW * vehFwdX + dzW * vehFwdZ;
        if (distW < 6.2 || (dotFwd < -1.2 && distW < 18.0)) {
          companionRoadPathRef.current.shift();
        } else {
          break;
        }
      }

      const cObs = companionObstaclesRef.current;
      cObs.length = 0;
      cObs.push({ x: pX, z: pZ, radius: playerDriving ? 1.5 : 0.65, kind: 'player' });
      for (const tr of Object.values(liveTrafficPositions)) {
        if (Math.hypot(tr.x - pos.x, tr.z - pos.z) < 22) {
          cObs.push({ x: tr.x, z: tr.z, radius: tr.kind === 'car' ? 1.5 : 0.85, kind: 'vehicle_moving' });
        }
      }
      for (const [vid, vp] of Object.entries(liveVehiclePositions)) {
        if (vid === spec.instanceId) continue;
        if (Math.hypot(vp.x - pos.x, vp.z - pos.z) < 20) {
          cObs.push({ x: vp.x, z: vp.z, radius: 1.4, kind: 'vehicle_parked' });
        }
      }
      for (const np of Object.values(liveNpcPositions)) {
        if (Math.hypot(np.x - pos.x, np.z - pos.z) < 16) {
          cObs.push({ x: np.x, z: np.z, radius: 0.55, kind: 'npc' });
        }
      }

      const ctrl = computeCompanionVehicleControl({
        vehX: pos.x,
        vehZ: pos.z,
        vehYaw: dyn.yaw,
        vehSpeedMs: dyn.speed,
        playerX: pX,
        playerZ: pZ,
        playerYaw: pYaw,
        playerSpeedMs: pSpeed,
        playerIsDriving: playerDriving,
        waypoints: companionRoadPathRef.current,
        obstacles: cObs,
      });

      if (ctrl.shouldParkAndDismount && companionConvoyActiveRef.current) {
        companionConvoyActiveRef.current = false;
        rb.setLinvel({ x: 0, y: 0, z: 0 }, false);
        resetDynamicState(dyn.yaw);
        const safeSanaPos = findSafeCompanionSpawn({
          anchorX: pos.x,
          anchorY: Math.max(0.04, pos.y - config.halfExtents[1] + 0.04),
          anchorZ: pos.z,
          anchorYaw: dyn.yaw,
          playerX: pX,
          playerZ: pZ,
          sideDist: 1.35,
        });
        useSanaCompanionStore.getState().parkAndDismountSeparateVehicle(safeSanaPos, dyn.yaw);
        return;
      }

      if (!playerDriving && !companionConvoyActiveRef.current && distToPlayer < 16) {
        // Stay mounted & idling cleanly while Saleem walks to his own vehicle
        input = { forward: false, backward: false, left: false, right: false, jump: true };
        companionSteerOverride = 0;
      } else {
        input = {
          forward: ctrl.forward,
          backward: ctrl.backward,
          left: false,
          right: false,
          jump: ctrl.handbrake,
        };
        companionSteerOverride = ctrl.steerInput;
      }
    }

    // Snap player vehicle cleanly onto the starting grid when a competitive race begins
    if (liveRaceRuntime.pendingPlayerGridPos) {
      const g = liveRaceRuntime.pendingPlayerGridPos;
      liveRaceRuntime.pendingPlayerGridPos = null;
      rb.setTranslation({ x: g.x, y: g.y, z: g.z }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      resetDynamicState(g.yaw);
      quatScratch.current.setFromAxisAngle(yAxis.current, g.yaw);
      rb.setRotation(quatScratch.current, true);
      return;
    }

    const fwdX = Math.sin(dyn.yaw);
    const fwdZ = Math.cos(dyn.yaw);
    const rightX = Math.cos(dyn.yaw);
    const rightZ = -Math.sin(dyn.yaw);

    const actualFwdSpeed = sanitizeFinite(vel.x * fwdX + vel.z * fwdZ, 0);

    // O(1) surface + weather lookup (zero allocations)
    const weather = useGameStore.getState().weatherMode;
    const surf = resolveCampusSurfaceInto(pos.x, pos.z, weather, surfaceScratchRef.current);

    // Detect collision impact from sudden physics velocity drop (coupled with contact surface metadata)
    const speedDrop = Math.abs(prevSpeedRef.current - actualFwdSpeed);
    if (speedDrop > 3.2 && Math.abs(prevSpeedRef.current) > 3.8) {
      const contact = lastContactTargetRef.current;
      const isFreshContact = performance.now() - contact.timeMs < 240;
      const targetKind: CollisionTargetKind = isFreshContact
        ? contact.kind
        : surf.id === 'grass' || surf.id === 'soil'
          ? 'soil'
          : 'concrete';
      const totalImpactSpeed = speedDrop + (isFreshContact ? contact.otherSpeedMs * 0.5 : 0);
      applyVehicleImpact(
        rb,
        pos,
        totalImpactSpeed,
        targetKind,
        surf.id,
        isFreshContact ? contact.lateralSign : Math.sign(dyn.steerAngle || 1)
      );
      if (lastImpactAtRef.current === 0) {
        dyn.speed = actualFwdSpeed;
      }
    } else if (Math.abs(dyn.speed) > 1.5 && Math.abs(actualFwdSpeed) < 0.4) {
      dyn.speed = actualFwdSpeed;
    }
    prevSpeedRef.current = actualFwdSpeed;

    // Pure modular vehicle dynamics step (disabled/crashing state cuts drive power automatically)
    const steerInput = companionSteerOverride ?? (input.left ? 1 : 0) - (input.right ? 1 : 0);
    stepVehicleDynamics(config, dyn, {
      forward: input.forward,
      backward: input.backward,
      handbrake: input.jump,
      steerInput,
      dt,
      surface: surf,
      slipstream: liveRaceRuntime.active ? liveRaceRuntime.playerSlipstream : 0,
    });

    // Rate-limited brake screech / loose-surface skid SFX + tire marks & smoke
    const isPaved = surf.id === 'asphalt' || surf.id === 'concrete';
    const isSliding =
      (dyn.isDrifting || (input.jump && Math.abs(actualFwdSpeed) > 6.5)) &&
      config.kind !== 'bicycle';
    if (isSliding) {
      if (input.jump && Math.abs(actualFwdSpeed) > 5.5) {
        audioManager.playBrakeScreech(isPaved);
      }
      skidTimerRef.current += dt;
      if (skidTimerRef.current >= 0.055) {
        skidTimerRef.current = 0;
        if (isPaved) {
          if (config.kind === 'car') {
            emitTireMark(pos.x + rightX * 0.72, pos.z + rightZ * 0.72, dyn.yaw, 0.24, 0.9);
            emitTireMark(pos.x - rightX * 0.72, pos.z - rightZ * 0.72, dyn.yaw, 0.24, 0.9);
          } else {
            emitTireMark(pos.x, pos.z, dyn.yaw, 0.16, 0.75);
          }
          emitVehicleParticles({
            x: pos.x - Math.sin(dyn.yaw) * 0.75,
            y: pos.y - config.halfExtents[1] + 0.08,
            z: pos.z - Math.cos(dyn.yaw) * 0.75,
            kind: 'tire_smoke',
            count: 2,
          });
        } else {
          emitVehicleParticles({
            x: pos.x - Math.sin(dyn.yaw) * 0.75,
            y: pos.y - config.halfExtents[1] + 0.08,
            z: pos.z - Math.cos(dyn.yaw) * 0.75,
            kind: 'dirt_debris',
            count: 2,
          });
        }
      }
    } else {
      skidTimerRef.current = 0;
    }

    // Apply horizontal velocity (forward + lateral drift slip) & yaw to Rapier body
    const newFwdX = Math.sin(dyn.yaw);
    const newFwdZ = Math.cos(dyn.yaw);
    const worldVel = computeWorldVelocityXZ(dyn.yaw, dyn.speed, dyn.lateralSpeed);
    let targetVx = worldVel.vx;
    let targetVz = worldVel.vz;

    // Prevent driving into the pond & auto-recover if airborne/pushed inside
    const pondMargin = Math.max(0.5, config.halfExtents[2] * 0.55);
    const pondVeh = evaluatePondVehicleState(
      pos.x,
      pos.y,
      pos.z,
      targetVx,
      targetVz,
      pondMargin
    );
    if (pondVeh.shouldRecover) {
      rb.setTranslation(
        { x: pondVeh.recoveryPos[0], y: pondVeh.recoveryPos[1], z: pondVeh.recoveryPos[2] },
        true
      );
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      resetDynamicState(pondVeh.recoveryYaw);
      quatScratch.current.setFromAxisAngle(yAxis.current, pondVeh.recoveryYaw);
      rb.setRotation(quatScratch.current, true);
      audioManager.playWaterSplash(0.95);
      showInteractionToast(
        'Recovered from Pond',
        `${config.name} cannot enter the pond — returned to shore.`
      );
      return;
    }
    if (pondVeh.blocked) {
      targetVx = pondVeh.clampedVx;
      targetVz = pondVeh.clampedVz;
      dyn.speed = targetVx * newFwdX + targetVz * newFwdZ;
      if (pondVeh.pushPos) {
        rb.setTranslation(
          { x: pondVeh.pushPos[0], y: pondVeh.pushPos[1], z: pondVeh.pushPos[2] },
          true
        );
      }
      const nowMs = performance.now();
      if (nowMs - lastPondToastAtRef.current > 3500) {
        lastPondToastAtRef.current = nowMs;
        showInteractionToast(
          'Pond Shoreline',
          'Vehicles cannot be driven into the campus pond.'
        );
        if (Math.abs(prevSpeedRef.current) > 3.0) {
          audioManager.playVehicleCollision(0.35);
        }
      }
    }

    rb.setLinvel({ x: targetVx, y: vel.y, z: targetVz }, true);
    const q = quatScratch.current.setFromAxisAngle(yAxis.current, dyn.yaw);
    rb.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);

    // Active-only lightweight ground & suspension raycasts
    const suspRay = suspRayRef.current;
    const rayMax = config.halfExtents[1] + config.suspensionRestLen + 0.35;
    if (config.kind === 'car') {
      const travel = config.suspensionMaxTravel;
      let frontAvg = 0;
      let rearAvg = 0;
      let leftAvg = 0;
      let rightAvg = 0;
      for (let i = 0; i < 4; i++) {
        const [ox, oz] = CAR_WHEEL_OFFSETS[i];
        suspRay.origin.x = pos.x + rightX * ox + newFwdX * oz;
        suspRay.origin.y = pos.y;
        suspRay.origin.z = pos.z + rightZ * ox + newFwdZ * oz;
        const hit = world.castRay(suspRay, rayMax, true, undefined, undefined, undefined, rb);
        let targetY = -travel * 0.6;
        if (hit !== null) {
          const restDist = config.halfExtents[1] + 0.04;
          targetY = THREE.MathUtils.clamp(restDist - hit.timeOfImpact, -travel, travel);
        }
        wheelSuspYRef.current[i] = THREE.MathUtils.lerp(
          wheelSuspYRef.current[i],
          targetY,
          1 - Math.exp(-config.suspensionStiffness * 0.6 * dt)
        );
      }
      frontAvg = (wheelSuspYRef.current[0] + wheelSuspYRef.current[1]) * 0.5;
      rearAvg = (wheelSuspYRef.current[2] + wheelSuspYRef.current[3]) * 0.5;
      leftAvg = (wheelSuspYRef.current[0] + wheelSuspYRef.current[2]) * 0.5;
      rightAvg = (wheelSuspYRef.current[1] + wheelSuspYRef.current[3]) * 0.5;

      groundPitchRef.current = THREE.MathUtils.lerp(
        groundPitchRef.current,
        THREE.MathUtils.clamp((rearAvg - frontAvg) * 0.45, -0.09, 0.09),
        1 - Math.exp(-10 * dt)
      );
      groundRollRef.current = THREE.MathUtils.lerp(
        groundRollRef.current,
        THREE.MathUtils.clamp((leftAvg - rightAvg) * 0.45, -0.08, 0.08),
        1 - Math.exp(-10 * dt)
      );
    } else {
      // Two-wheel: lightweight 2-point ground slope alignment + subtle rough-surface bump
      const wheelZ = 0.6;
      suspRay.origin.x = pos.x + newFwdX * wheelZ;
      suspRay.origin.y = pos.y;
      suspRay.origin.z = pos.z + newFwdZ * wheelZ;
      const frontHit = world.castRay(suspRay, rayMax, true, undefined, undefined, undefined, rb);
      suspRay.origin.x = pos.x - newFwdX * wheelZ;
      suspRay.origin.z = pos.z - newFwdZ * wheelZ;
      const rearHit = world.castRay(suspRay, rayMax, true, undefined, undefined, undefined, rb);
      let slopePitch = 0;
      if (frontHit !== null && rearHit !== null) {
        slopePitch = THREE.MathUtils.clamp(
          Math.atan2(frontHit.timeOfImpact - rearHit.timeOfImpact, wheelZ * 2),
          -0.14,
          0.14
        );
      }
      groundPitchRef.current = THREE.MathUtils.lerp(
        groundPitchRef.current,
        slopePitch,
        1 - Math.exp(-10 * dt)
      );
      groundRollRef.current = 0;
    }

    // Export mutable live transform for camera, player mirror & minimap (player driver only)
    if (isDriven) {
      liveVehicleTransform.active = true;
      liveVehicleTransform.id = spec.instanceId;
      liveVehicleTransform.x = pos.x;
      liveVehicleTransform.y = pos.y;
      liveVehicleTransform.z = pos.z;
      liveVehicleTransform.yaw = dyn.yaw;
      liveVehicleTransform.speedMs = dyn.speed;
      liveVehicleTransform.lateralSpeedMs = dyn.lateralSpeed;
      liveVehicleTransform.maxSpeedMs = config.maxSpeedMs;
      liveVehicleTransform.leanAngle = dyn.leanAngle;
      liveVehicleTransform.bodyRollAngle = dyn.bodyRollAngle;
      liveVehicleTransform.weightTransfer = dyn.weightTransfer;
      liveVehicleTransform.steerAngle = dyn.steerAngle;
      liveVehicleTransform.isBraking = dyn.isBraking;
      liveVehicleTransform.kind = config.kind;
      liveVehicleTransform.cockpitOffset = config.cockpitOffset ?? [0, 0.72, 0.12];
      liveVehicleTransform.bumperOffset = config.bumperOffset ?? [0, 0.52, 1.38];
    } else if (isCompanionDriven) {
      liveSanaTransform.x = pos.x;
      liveSanaTransform.y = pos.y;
      liveSanaTransform.z = pos.z;
      liveSanaTransform.yaw = dyn.yaw;
      liveSanaTransform.speedMs = dyn.speed;
      liveSanaTransform.state = 'driving_separate';
    }

    // Zero-allocation live motion sample for rider state machine & IK
    const motion = liveVehicleMotionById[spec.instanceId];
    if (motion) {
      motion.kind = config.kind;
      motion.speedMs = dyn.speed;
      motion.maxSpeedMs = config.maxSpeedMs;
      motion.steerAngle = dyn.steerAngle;
      motion.leanAngle = dyn.leanAngle;
      motion.throttleLoad = dyn.throttleLoad;
      motion.weightTransfer = dyn.weightTransfer;
      motion.isBraking = dyn.isBraking;
      motion.isReversing = dyn.isReversing;
      motion.isPedaling = dyn.isPedaling;
      motion.crankAngle = dyn.pedalAngle;
      motion.instabilityTimer = dyn.instabilityTimer;
      motion.disabledTimer = dyn.disabledTimer;
    }

    // Subtle micro-bob on unpaved grass/soil when moving
    const surfaceBump =
      (surf.id === 'grass' || surf.id === 'soil') && Math.abs(dyn.speed) > 1.2
        ? Math.sin(dyn.wheelSpin * 0.9) * 0.012
        : 0;

    // Apply visual animations
    if (isTwoWheel) {
      if (frontWheelRef.current) frontWheelRef.current.rotation.x = dyn.wheelSpin;
      if (rearWheelRef.current) rearWheelRef.current.rotation.x = dyn.wheelSpin;
      if (steerPivotRef.current) steerPivotRef.current.rotation.y = dyn.steerAngle;

      if (config.kind === 'bicycle') {
        if (pedalCrankRef.current) pedalCrankRef.current.rotation.x = dyn.pedalAngle;
        if (leftLegRef.current) {
          leftLegRef.current.rotation.x = Math.sin(dyn.pedalAngle) * 0.42;
        }
        if (rightLegRef.current) {
          rightLegRef.current.rotation.x = Math.sin(dyn.pedalAngle + Math.PI) * 0.42;
        }
      }

      if (riderRef.current) {
        // Rider tucks slightly on accel, braces on braking, leans gently with turn
        const targetRiderPitch = dyn.isBraking
          ? -0.14
          : dyn.throttleLoad > 0.5
            ? 0.14
            : 0.02;
        riderRef.current.rotation.x = THREE.MathUtils.lerp(
          riderRef.current.rotation.x,
          targetRiderPitch,
          1 - Math.exp(-8 * dt)
        );
        riderRef.current.rotation.z = THREE.MathUtils.lerp(
          riderRef.current.rotation.z,
          dyn.leanAngle * 0.32,
          1 - Math.exp(-8 * dt)
        );
      }

      if (tiltGroupRef.current) {
        // Gentle static lean toward planted left foot when nearly stopped
        const stopLean = Math.abs(dyn.speed) < 0.85 ? -0.045 * (1 - Math.abs(dyn.speed) / 0.85) : 0;
        tiltGroupRef.current.rotation.z = dyn.leanAngle + stopLean;
        tiltGroupRef.current.rotation.x = dyn.pitchAngle + groundPitchRef.current;
        tiltGroupRef.current.position.y = -config.halfExtents[1] + surfaceBump;
      }
    } else {
      // Four-wheel car: steering pivots, spin, individual suspension Y travel & body roll/pitch
      if (flWheelPivotRef.current) flWheelPivotRef.current.rotation.y = dyn.steerAngle;
      if (frWheelPivotRef.current) frWheelPivotRef.current.rotation.y = dyn.steerAngle;
      if (flWheelSpinRef.current) flWheelSpinRef.current.rotation.x = dyn.wheelSpin;
      if (frWheelSpinRef.current) frWheelSpinRef.current.rotation.x = dyn.wheelSpin;
      if (rlWheelSpinRef.current) rlWheelSpinRef.current.rotation.x = dyn.wheelSpin;
      if (rrWheelSpinRef.current) rrWheelSpinRef.current.rotation.x = dyn.wheelSpin;

      if (flSuspRef.current) flSuspRef.current.position.y = config.wheelRadius + wheelSuspYRef.current[0];
      if (frSuspRef.current) frSuspRef.current.position.y = config.wheelRadius + wheelSuspYRef.current[1];
      if (rlSuspRef.current) rlSuspRef.current.position.y = config.wheelRadius + wheelSuspYRef.current[2];
      if (rrSuspRef.current) rrSuspRef.current.position.y = config.wheelRadius + wheelSuspYRef.current[3];

      if (tiltGroupRef.current) {
        tiltGroupRef.current.rotation.z = dyn.bodyRollAngle + groundRollRef.current;
        tiltGroupRef.current.rotation.x = dyn.pitchAngle + groundPitchRef.current;
        tiltGroupRef.current.position.y = -config.halfExtents[1] + surfaceBump * 0.6;
      }
    }

    // Brake & reverse lighting feedback
    if (brakeLightMatRef.current) {
      brakeLightMatRef.current.emissiveIntensity = dyn.isBraking ? 2.4 : 0.75;
    }
    if (reverseLightMatRef.current) {
      reverseLightMatRef.current.emissiveIntensity = dyn.isReversing ? 1.8 : 0.0;
    }

    // Synthesized vehicle + surface + tire-skid + bicycle drivetrain audio (player driver only)
    if (isDriven) {
      audioManager.updateVehicleAudio({
        active: true,
        kind: config.kind,
        performanceTier: config.performanceTier,
        gear: dyn.currentGear,
        speedMs: dyn.speed,
        rpmNorm: dyn.engineRpmNorm,
        throttleLoad: dyn.throttleLoad,
        isBraking: dyn.isBraking,
        isPedaling: dyn.isPedaling,
        isDrifting: dyn.isDrifting,
        surfaceNoiseGain: surf.noiseGain,
        surfaceNoiseFreqHz: surf.noiseFreqHz,
        isWet: surf.isWet,
      });
    }

    // Send 20 Hz validated driver telemetry in multiplayer mode
    if (useMultiplayerStore.getState().mode === 'multiplayer') {
      multiplayerManager.sendVehicleDriverInput({
        vehicleId: spec.instanceId,
        dtSec: Math.max(0.016, dt),
        pos: [pos.x, pos.y, pos.z],
        yaw: dyn.yaw,
        vel: [targetVx, vel.y, targetVz],
        speedMs: dyn.speed,
        steerAngle: dyn.steerAngle,
        leanAngle: dyn.leanAngle,
        isBraking: dyn.isBraking,
        isReversing: dyn.isReversing,
        throttleLoad: dyn.throttleLoad,
        gear: dyn.currentGear,
        rpmNorm: dyn.engineRpmNorm,
        wheelSpin: dyn.wheelSpin,
        pedalAngle: dyn.pedalAngle,
      });
    }

    // Throttled 10 Hz HUD telemetry (player driver only, zero per-frame React state updates)
    if (isDriven) {
      telemetryTimerRef.current += dt;
      if (telemetryTimerRef.current >= 0.1) {
        telemetryTimerRef.current = 0;
        updateVehicleTelemetry({
          vehicleId: spec.instanceId,
          vehicleName: config.name,
          vehicleKind: config.kind,
          speedKmh: msToKmh(dyn.speed),
          condition: Math.round(dyn.condition),
          isBraking: dyn.isBraking,
          isReversing: dyn.isReversing,
          isDrifting: dyn.isDrifting,
          isDisabled: dyn.disabledTimer > 0,
          driveState: dyn.driveState,
          gear: dyn.currentGear,
          rpmNorm: dyn.engineRpmNorm,
          surfaceLabel: dyn.surfaceLabel,
          isWet: dyn.isWet,
          canDismount: Math.abs(dyn.speed) <= SAFE_EXIT_MAX_SPEED_MS,
        });
      }
    }
  });

  const renderFallback = () => {
    const assetKey = spec.assetId ?? config.assetId;
    const assetEntry = getCampusAsset(assetKey);
    const glbUrl = assetEntry?.optimizedUrl ?? assetEntry?.modelUrl;
    const allowGlb =
      Boolean(glbUrl) &&
      useHighDetailVehicleGlb &&
      (isDriven || withinGlbLoadRadius);

    if (config.kind === 'bicycle') {
      const bikeFallback = (
        <BicycleMesh
          accentColor={spec.accentColor}
          isDriven={isDriven}
          wheelRadius={config.wheelRadius}
          frontWheelRef={frontWheelRef}
          rearWheelRef={rearWheelRef}
          steerPivotRef={steerPivotRef}
          tiltGroupRef={tiltGroupRef}
          pedalCrankRef={pedalCrankRef}
          riderRef={riderRef}
          leftLegRef={leftLegRef}
          rightLegRef={rightLegRef}
        />
      );
      if (allowGlb && glbUrl) {
        return (
          <BicycleGltfView
            url={glbUrl}
            fallback={bikeFallback}
            tiltGroupRef={tiltGroupRef}
            steerPivotRef={steerPivotRef}
            frontWheelRef={frontWheelRef}
            rearWheelRef={rearWheelRef}
            pedalCrankRef={pedalCrankRef}
            isDriven={isDriven}
            hideRider={isDriven && vehicleCameraMode === 'rider'}
            scale={assetEntry!.transform.scale?.[0] ?? 0.0102}
            yOffset={assetEntry!.transform.position[1]}
            vehicleInstanceId={spec.instanceId}
          />
        );
      }
      return bikeFallback;
    }

    if (config.kind === 'car') {
      const carFallback = (
        <CarMesh
          accentColor={spec.accentColor}
          isDriven={isDriven}
          wheelRadius={config.wheelRadius}
          flWheelPivotRef={flWheelPivotRef}
          frWheelPivotRef={frWheelPivotRef}
          flWheelSpinRef={flWheelSpinRef}
          frWheelSpinRef={frWheelSpinRef}
          rlWheelSpinRef={rlWheelSpinRef}
          rrWheelSpinRef={rrWheelSpinRef}
          flSuspRef={flSuspRef}
          frSuspRef={frSuspRef}
          rlSuspRef={rlSuspRef}
          rrSuspRef={rrSuspRef}
          brakeLightMatRef={brakeLightMatRef}
          reverseLightMatRef={reverseLightMatRef}
          tiltGroupRef={tiltGroupRef}
        />
      );
      if (allowGlb && glbUrl) {
        return (
          <CarGltfView
            url={glbUrl}
            fallback={carFallback}
            tiltGroupRef={tiltGroupRef}
            flWheelPivotRef={flWheelPivotRef}
            frWheelPivotRef={frWheelPivotRef}
            flWheelSpinRef={flWheelSpinRef}
            frWheelSpinRef={frWheelSpinRef}
            rlWheelSpinRef={rlWheelSpinRef}
            rrWheelSpinRef={rrWheelSpinRef}
            flSuspRef={flSuspRef}
            frSuspRef={frSuspRef}
            rlSuspRef={rlSuspRef}
            rrSuspRef={rrSuspRef}
            isDriven={isDriven}
            hideDriver={isDriven && (vehicleCameraMode === 'cockpit' || vehicleCameraMode === 'bumper')}
            isBraking={dynStateRef.current.isBraking}
            scale={assetEntry!.transform.scale?.[0] ?? 0.95}
            yOffset={assetEntry!.transform.position[1]}
            passenger={storyPassenger}
            vehicleInstanceId={spec.instanceId}
          />
        );
      }
      return carFallback;
    }

    const motoFallback = (
      <MotorcycleMesh
        accentColor={spec.accentColor}
        isDriven={isDriven}
        wheelRadius={config.wheelRadius}
        frontWheelRef={frontWheelRef}
        rearWheelRef={rearWheelRef}
        steerPivotRef={steerPivotRef}
        tiltGroupRef={tiltGroupRef}
        riderRef={riderRef}
        brakeLightMatRef={brakeLightMatRef}
      />
    );
    if (allowGlb && glbUrl) {
      return (
        <MotorcycleGltfView
          url={glbUrl}
          fallback={motoFallback}
          tiltGroupRef={tiltGroupRef}
          steerPivotRef={steerPivotRef}
          frontWheelRef={frontWheelRef}
          rearWheelRef={rearWheelRef}
          isDriven={isDriven}
          animateWheels={hasDriver}
          showRider={isCompanionDriven || (isDriven && vehicleCameraMode !== 'rider')}
          riderAvatarUrlOverride={isCompanionDriven ? (sanaDef.modelUrl ?? undefined) : undefined}
          hideRider={isDriven && vehicleCameraMode === 'rider'}
          scale={assetEntry!.transform.scale?.[0] ?? 0.94}
          yOffset={assetEntry!.transform.position[1]}
          passenger={storyPassenger}
          vehicleInstanceId={spec.instanceId}
        />
      );
    }
    return motoFallback;
  };

  return (
    <RigidBody
      ref={rbRef}
      position={spec.spawnPos}
      rotation={[0, spec.spawnYaw, 0]}
      colliders={false}
      enabledRotations={[false, false, false]}
      mass={config.massKg}
      friction={0}
      linearDamping={0.05}
      onCollisionEnter={handleCollisionEnter}
      ccd={hasDriver}
    >
      <CuboidCollider args={config.halfExtents} friction={0} />
      <group ref={visualGroupRef}>{renderFallback()}</group>
      {config.kind === 'motorcycle' &&
        isDriven &&
        (period === 'night' || period === 'evening' || liveRaceRuntime.forceNightMode) && (
          <>
            <primitive object={headlightTarget.current} />
            <spotLight
              position={[0, 0.35, 0.72]}
              target={headlightTarget.current}
              angle={0.56}
              penumbra={0.48}
              intensity={42}
              distance={55}
              decay={1.6}
              color="#fff4d6"
            />
          </>
        )}
    </RigidBody>
  );
};
