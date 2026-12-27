import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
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
import { MotorcycleMesh } from './MotorcycleMesh';
import { BicycleMesh } from './BicycleMesh';
import { CarMesh } from './CarMesh';
import {
  BicycleGltfView,
  CarGltfView,
  MotorcycleGltfView,
} from './VehicleGltfViews';
import { SAFE_EXIT_MAX_SPEED_MS, VEHICLE_CONFIGS } from './vehicleRegistry';
import { createEffectiveSurface, resolveCampusSurfaceInto } from './surfacePhysics';
import {
  createVehicleDynamicState,
  sanitizeFinite,
  stepVehicleDynamics,
} from './vehicleDynamics';
import { liveRaceRuntime, useRaceStore } from '../racing/raceStore';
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
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const useHighDetailVehicleGlb = QUALITY_PRESETS[graphicsQuality].useHighDetailVehicleGlb;
  const isMapOpen = useGameStore((s) => s.isMapOpen);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const vehicleResetSignal = useGameStore((s) => s.vehicleResetSignal);
  const updateVehicleTelemetry = useGameStore((s) => s.updateVehicleTelemetry);
  const exitVehicle = useGameStore((s) => s.exitVehicle);
  const showInteractionToast = useGameStore((s) => s.showInteractionToast);

  const isDriven = activeVehicleId === spec.instanceId;
  const isTwoWheel = config.kind === 'motorcycle' || config.kind === 'bicycle';

  // Zero-allocation pre-allocated simulation state & scratch objects
  const dynStateRef = useRef(createVehicleDynamicState(spec.spawnYaw));
  const surfaceScratchRef = useRef(createEffectiveSurface());
  const prevSpeedRef = useRef(0);
  const telemetryTimerRef = useRef(0);
  const wheelSuspYRef = useRef([0, 0, 0, 0]);
  const groundPitchRef = useRef(0);
  const groundRollRef = useRef(0);

  const quatScratch = useRef(new THREE.Quaternion());
  const yAxis = useRef(new THREE.Vector3(0, 1, 0));
  const exitRayRef = useRef(new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }));
  const suspRayRef = useRef(new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }));

  useEffect(() => {
    liveVehiclePositions[spec.instanceId] = {
      x: spec.spawnPos[0],
      y: spec.spawnPos[1],
      z: spec.spawnPos[2],
      yaw: spec.spawnYaw,
    };
    return () => {
      delete liveVehiclePositions[spec.instanceId];
    };
  }, [spec]);

  // Helper to silence audio cleanly when leaving or pausing a vehicle
  const resetDynamicState = (yaw: number) => {
    const s = dynStateRef.current;
    s.speed = 0;
    s.yaw = yaw;
    s.steerAngle = 0;
    s.leanAngle = 0;
    s.pitchAngle = 0;
    s.bodyRollAngle = 0;
    s.engineRpmNorm = 0;
    s.throttleLoad = 0;
    s.currentGear = 0;
    s.driveState = 'IDLE';
    s.isBraking = false;
    s.isReversing = false;
    s.isPedaling = false;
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
      if (e.code !== 'KeyE' || e.repeat) return;
      const state = useGameStore.getState();
      if (state.phase !== 'playing' || state.isMapOpen || state.activeVehicleId !== spec.instanceId) {
        return;
      }
      if (Math.abs(dynStateRef.current.speed) > SAFE_EXIT_MAX_SPEED_MS) {
        showInteractionToast(
          'Too Fast to Exit',
          `Stop completely (below 4 km/h) before exiting ${config.name}.`
        );
        return;
      }
      // Dismounting during an active competitive race cancels it per Phase 11D rules
      if (liveRaceRuntime.active) {
        useRaceStore.getState().cancelRace('Dismounted during the competitive race.');
        showInteractionToast('Race Cancelled', 'Dismounting cancels an active competitive race.');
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
        speedMs: 0,
        rpmNorm: 0,
        throttleLoad: 0,
        isBraking: false,
        isPedaling: false,
        surfaceNoiseGain: 0,
        surfaceNoiseFreqHz: 420,
        isWet: false,
      });
      audioManager.playInteract();
      exitVehicle([chosenX, Math.max(pos.y + 0.85, 1.4), chosenZ]);
    };

    window.addEventListener('keydown', handleDismountAttempt);
    return () => window.removeEventListener('keydown', handleDismountAttempt);
  }, [isDriven, spec.instanceId, config.name, config.kind, exitVehicle, showInteractionToast, world]);

  // Safe vehicle reset (`R` while driving)
  useEffect(() => {
    if (!isDriven || vehicleResetSignal === 0) return;
    const rb = rbRef.current;
    if (!rb) return;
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

  useFrame((_, delta) => {
    const rb = rbRef.current;
    if (!rb) return;
    const dt = Math.min(delta, 0.05);
    const pos = rb.translation();
    const vel = rb.linvel();
    const dyn = dynStateRef.current;

    // Sanity recovery for NaN, Infinity, or falling below playable terrain
    if (
      !Number.isFinite(pos.x) ||
      !Number.isFinite(pos.y) ||
      !Number.isFinite(pos.z) ||
      !Number.isFinite(vel.x) ||
      !Number.isFinite(vel.y) ||
      !Number.isFinite(vel.z) ||
      pos.y < -2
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

    if (!isDriven || phase !== 'playing') {
      if (isDriven && phase !== 'playing') {
        audioManager.updateVehicleAudio({
          active: false,
          kind: config.kind,
          speedMs: 0,
          rpmNorm: 0,
          throttleLoad: 0,
          isBraking: false,
          isPedaling: false,
          surfaceNoiseGain: 0,
          surfaceNoiseFreqHz: 420,
          isWet: false,
        });
      }
      // Distance-based visual culling (> 65m) without altering vehicle quality when visible
      if (visualGroupRef.current) {
        const dist = Math.hypot(livePlayerTransform.x - pos.x, livePlayerTransform.z - pos.z);
        visualGroupRef.current.visible = dist < 65;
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

    const input = isMapOpen || liveRaceRuntime.freezePlayerVehicle
      ? { forward: false, backward: false, left: false, right: false, jump: false }
      : inputManager.getKeys();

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

    // Detect sudden collision impact from physics velocity drop
    const speedDrop = Math.abs(prevSpeedRef.current - actualFwdSpeed);
    if (speedDrop > 4.2 && Math.abs(prevSpeedRef.current) > 4.5) {
      audioManager.playVehicleCollision(Math.min(1, speedDrop / 14));
      dyn.speed = actualFwdSpeed;
    } else if (Math.abs(dyn.speed) > 1.5 && Math.abs(actualFwdSpeed) < 0.4) {
      dyn.speed = actualFwdSpeed;
    }
    prevSpeedRef.current = actualFwdSpeed;

    // O(1) surface + weather lookup (zero allocations)
    const weather = useGameStore.getState().weatherMode;
    const surf = resolveCampusSurfaceInto(pos.x, pos.z, weather, surfaceScratchRef.current);

    // Pure semi-realistic arcade dynamics step
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    stepVehicleDynamics(config, dyn, {
      forward: input.forward,
      backward: input.backward,
      handbrake: input.jump,
      steerInput,
      dt,
      surface: surf,
    });

    // Rate-limited brake screech / loose-surface skid SFX
    if (input.jump && config.kind !== 'bicycle' && Math.abs(actualFwdSpeed) > 5.5) {
      const isPaved = surf.id === 'asphalt' || surf.id === 'concrete';
      audioManager.playBrakeScreech(isPaved);
    }

    // Apply horizontal velocity & yaw to Rapier body (preserving gravity/vertical velocity)
    const newFwdX = Math.sin(dyn.yaw);
    const newFwdZ = Math.cos(dyn.yaw);
    rb.setLinvel({ x: newFwdX * dyn.speed, y: vel.y, z: newFwdZ * dyn.speed }, true);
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

    // Export mutable live transform for camera, player mirror & minimap
    liveVehicleTransform.active = true;
    liveVehicleTransform.id = spec.instanceId;
    liveVehicleTransform.x = pos.x;
    liveVehicleTransform.y = pos.y;
    liveVehicleTransform.z = pos.z;
    liveVehicleTransform.yaw = dyn.yaw;
    liveVehicleTransform.speedMs = dyn.speed;
    liveVehicleTransform.maxSpeedMs = config.maxSpeedMs;
    liveVehicleTransform.isBraking = dyn.isBraking;
    liveVehicleTransform.kind = config.kind;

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
        tiltGroupRef.current.rotation.z = dyn.leanAngle;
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

    // Synthesized vehicle + surface + bicycle drivetrain audio
    audioManager.updateVehicleAudio({
      active: true,
      kind: config.kind,
      speedMs: dyn.speed,
      rpmNorm: dyn.engineRpmNorm,
      throttleLoad: dyn.throttleLoad,
      isBraking: dyn.isBraking,
      isPedaling: dyn.isPedaling,
      surfaceNoiseGain: surf.noiseGain,
      surfaceNoiseFreqHz: surf.noiseFreqHz,
      isWet: surf.isWet,
    });

    // Throttled 10 Hz HUD telemetry (zero per-frame React state updates)
    telemetryTimerRef.current += dt;
    if (telemetryTimerRef.current >= 0.1) {
      telemetryTimerRef.current = 0;
      updateVehicleTelemetry({
        vehicleId: spec.instanceId,
        vehicleName: config.name,
        vehicleKind: config.kind,
        speedKmh: Math.round(Math.abs(dyn.speed) * 3.6),
        condition: 100,
        isBraking: dyn.isBraking,
        isReversing: dyn.isReversing,
        driveState: dyn.driveState,
        gear: dyn.currentGear,
        rpmNorm: dyn.engineRpmNorm,
        surfaceLabel: dyn.surfaceLabel,
        isWet: dyn.isWet,
        canDismount: Math.abs(dyn.speed) <= SAFE_EXIT_MAX_SPEED_MS,
      });
    }
  });

  const renderFallback = () => {
    const assetKey = spec.assetId ?? config.assetId;
    const assetEntry = getCampusAsset(assetKey);
    const allowGlb = Boolean(assetEntry?.modelUrl) && useHighDetailVehicleGlb;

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
      if (allowGlb && assetEntry?.modelUrl) {
        return (
          <BicycleGltfView
            url={assetEntry.modelUrl}
            fallback={bikeFallback}
            tiltGroupRef={tiltGroupRef}
            steerPivotRef={steerPivotRef}
            frontWheelRef={frontWheelRef}
            rearWheelRef={rearWheelRef}
            pedalCrankRef={pedalCrankRef}
            isDriven={isDriven}
            yOffset={assetEntry.transform.position[1]}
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
      if (allowGlb && assetEntry?.modelUrl) {
        return (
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
            isDriven={isDriven}
            isBraking={dynStateRef.current.isBraking}
            scale={assetEntry.transform.scale?.[0] ?? 0.84}
            yOffset={assetEntry.transform.position[1]}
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
    if (allowGlb && assetEntry?.modelUrl) {
      return (
        <MotorcycleGltfView
          url={assetEntry.modelUrl}
          fallback={motoFallback}
          tiltGroupRef={tiltGroupRef}
          steerPivotRef={steerPivotRef}
          frontWheelRef={frontWheelRef}
          rearWheelRef={rearWheelRef}
          isDriven={isDriven}
          scale={assetEntry.transform.scale?.[0] ?? 0.78}
          yOffset={assetEntry.transform.position[1]}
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
      mass={config.kind === 'car' ? 950 : config.kind === 'bicycle' ? 25 : 180}
      friction={0}
      linearDamping={0.05}
      ccd
    >
      <CuboidCollider args={config.halfExtents} friction={0} />
      <group ref={visualGroupRef}>{renderFallback()}</group>
    </RigidBody>
  );
};
