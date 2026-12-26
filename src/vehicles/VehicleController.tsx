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
  useGameStore,
} from '../state/gameStore';
import { ModelWithFallback } from '../assets/ModelWithFallback';
import { MotorcycleMesh } from './MotorcycleMesh';
import { BicycleMesh } from './BicycleMesh';
import { CarMesh } from './CarMesh';
import { SAFE_EXIT_MAX_SPEED_MS, VEHICLE_CONFIGS } from './vehicleRegistry';
import { ParkedVehicleSpec } from './vehicleTypes';

interface VehicleControllerProps {
  spec: ParkedVehicleSpec;
}

/**
 * Shared Rapier physics controller supporting motorcycles, bicycles, and cars.
 * Each vehicle kind keeps its own physics parameters, leaning/roll behavior,
 * wheel/pedal animations, and audio signature.
 */
export const VehicleController: React.FC<VehicleControllerProps> = ({ spec }) => {
  const config = VEHICLE_CONFIGS[spec.configId];
  const rbRef = useRef<RapierRigidBody>(null);

  // Two-wheel refs
  const frontWheelRef = useRef<THREE.Group>(null);
  const rearWheelRef = useRef<THREE.Group>(null);
  const steerPivotRef = useRef<THREE.Group>(null);
  const pedalCrankRef = useRef<THREE.Group>(null);

  // Four-wheel refs
  const flWheelPivotRef = useRef<THREE.Group>(null);
  const frWheelPivotRef = useRef<THREE.Group>(null);
  const flWheelSpinRef = useRef<THREE.Group>(null);
  const frWheelSpinRef = useRef<THREE.Group>(null);
  const rlWheelSpinRef = useRef<THREE.Group>(null);
  const rrWheelSpinRef = useRef<THREE.Group>(null);

  const tiltGroupRef = useRef<THREE.Group>(null);
  const visualGroupRef = useRef<THREE.Group>(null);

  const { rapier, world } = useRapier();

  const phase = useGameStore((s) => s.phase);
  const isMapOpen = useGameStore((s) => s.isMapOpen);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const vehicleResetSignal = useGameStore((s) => s.vehicleResetSignal);
  const updateVehicleTelemetry = useGameStore((s) => s.updateVehicleTelemetry);
  const exitVehicle = useGameStore((s) => s.exitVehicle);
  const showInteractionToast = useGameStore((s) => s.showInteractionToast);

  const isDriven = activeVehicleId === spec.instanceId;
  const isTwoWheel = config.kind === 'motorcycle' || config.kind === 'bicycle';

  const yawRef = useRef(spec.spawnYaw);
  const forwardSpeedRef = useRef(0);
  const steerAngleRef = useRef(0);
  const leanAngleRef = useRef(0);
  const pitchAngleRef = useRef(0);
  const wheelSpinRef = useRef(0);
  const prevSpeedRef = useRef(0);
  const telemetryTimerRef = useRef(0);
  const quatScratch = useRef(new THREE.Quaternion());
  const yAxis = useRef(new THREE.Vector3(0, 1, 0));
  const exitRayRef = useRef(new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }));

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

  // Safe near-stationary dismount with Rapier wall validation
  useEffect(() => {
    if (!isDriven) return;

    const handleDismountAttempt = (e: KeyboardEvent) => {
      if (e.code !== 'KeyE' || e.repeat) return;
      const state = useGameStore.getState();
      if (state.phase !== 'playing' || state.isMapOpen || state.activeVehicleId !== spec.instanceId) {
        return;
      }
      if (Math.abs(forwardSpeedRef.current) > SAFE_EXIT_MAX_SPEED_MS) {
        showInteractionToast(
          'Too Fast to Exit',
          `Stop completely (below 4 km/h) before exiting ${config.name}.`
        );
        return;
      }

      const rb = rbRef.current;
      if (!rb) return;
      const pos = rb.translation();
      const yaw = yawRef.current;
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

      forwardSpeedRef.current = 0;
      prevSpeedRef.current = 0;
      steerAngleRef.current = 0;
      leanAngleRef.current = 0;
      pitchAngleRef.current = 0;
      liveVehicleTransform.active = false;
      liveVehicleTransform.id = null;
      audioManager.updateEngineSound(false, 0);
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
    yawRef.current = spec.spawnYaw;
    forwardSpeedRef.current = 0;
    prevSpeedRef.current = 0;
    steerAngleRef.current = 0;
    leanAngleRef.current = 0;
    pitchAngleRef.current = 0;
    quatScratch.current.setFromAxisAngle(yAxis.current, yawRef.current);
    rb.setRotation(quatScratch.current, true);
    showInteractionToast('Vehicle Reset', `${config.name} returned to its parking spot.`);
  }, [vehicleResetSignal, isDriven, spec, config.name, showInteractionToast]);

  useFrame((_, delta) => {
    const rb = rbRef.current;
    if (!rb) return;
    const dt = Math.min(delta, 0.05);
    const pos = rb.translation();
    const vel = rb.linvel();

    liveVehiclePositions[spec.instanceId] = {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      yaw: yawRef.current,
    };

    // Sanity recovery if vehicle ever clips below ground or becomes invalid
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || pos.y < -2) {
      rb.setTranslation(
        { x: spec.spawnPos[0], y: spec.spawnPos[1] + 0.35, z: spec.spawnPos[2] },
        true
      );
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      forwardSpeedRef.current = 0;
      prevSpeedRef.current = 0;
      return;
    }

    if (!isDriven || phase !== 'playing') {
      if (isDriven && phase !== 'playing') {
        audioManager.updateEngineSound(false, 0);
      }
      // Distance-based visual culling for far parked vehicles (> 65m); physics stays active
      if (visualGroupRef.current) {
        const dist = Math.hypot(livePlayerTransform.x - pos.x, livePlayerTransform.z - pos.z);
        visualGroupRef.current.visible = dist < 65;
      }
      // Skip unnecessary tilt lerping once parked bike/car is already settled
      if (tiltGroupRef.current) {
        const parkLean = isTwoWheel ? 0.08 : 0;
        if (Math.abs(tiltGroupRef.current.rotation.z - parkLean) > 0.004) {
          tiltGroupRef.current.rotation.z = THREE.MathUtils.lerp(tiltGroupRef.current.rotation.z, parkLean, 0.12);
        }
        if (Math.abs(tiltGroupRef.current.rotation.x) > 0.004) {
          tiltGroupRef.current.rotation.x = THREE.MathUtils.lerp(tiltGroupRef.current.rotation.x, 0, 0.12);
        }
      }
      return;
    }

    if (visualGroupRef.current && !visualGroupRef.current.visible) {
      visualGroupRef.current.visible = true;
    }

    const input = isMapOpen
      ? { forward: false, backward: false, left: false, right: false, jump: false }
      : inputManager.getKeys();

    const fwdX = Math.sin(yawRef.current);
    const fwdZ = Math.cos(yawRef.current);

    const actualFwdSpeed = vel.x * fwdX + vel.z * fwdZ;
    let nextSpeed = forwardSpeedRef.current;

    // Detect sudden collision impact from physics velocity drop
    const speedDrop = Math.abs(prevSpeedRef.current - actualFwdSpeed);
    if (speedDrop > 4.2 && Math.abs(prevSpeedRef.current) > 4.5) {
      audioManager.playVehicleCollision(Math.min(1, speedDrop / 14));
      nextSpeed = actualFwdSpeed;
    } else if (Math.abs(nextSpeed) > 1.5 && Math.abs(actualFwdSpeed) < 0.4) {
      nextSpeed = actualFwdSpeed;
    }
    prevSpeedRef.current = actualFwdSpeed;

    const isStrongBraking = input.jump;
    let isBraking = false;

    if (isStrongBraking) {
      isBraking = Math.abs(nextSpeed) > 0.4;
      const decel = config.strongBrakeForce * dt;
      if (Math.abs(nextSpeed) <= decel) nextSpeed = 0;
      else nextSpeed -= Math.sign(nextSpeed) * decel;
      if (config.kind !== 'bicycle' && Math.abs(actualFwdSpeed) > 6 && Math.random() < 0.08) {
        audioManager.playBrakeScreech();
      }
    } else if (input.forward) {
      nextSpeed = Math.min(config.maxSpeedMs, nextSpeed + config.acceleration * dt);
    } else if (input.backward) {
      if (nextSpeed > 0.4) {
        isBraking = true;
        nextSpeed = Math.max(0, nextSpeed - config.brakeForce * dt);
      } else {
        nextSpeed = Math.max(-config.maxReverseMs, nextSpeed - config.acceleration * 0.55 * dt);
      }
    } else {
      const drag = config.coastDrag * dt;
      if (Math.abs(nextSpeed) <= drag) nextSpeed = 0;
      else nextSpeed -= Math.sign(nextSpeed) * drag;
    }

    forwardSpeedRef.current = nextSpeed;

    // Speed-dependent steering (cars require slightly higher rolling speed & have wider turn radius)
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const minTurnRef = config.kind === 'car' ? 5.2 : 3.8;
    const speedFactor = THREE.MathUtils.clamp(Math.abs(nextSpeed) / minTurnRef, 0, 1);
    const dirSign = nextSpeed >= -0.1 ? 1 : -1;
    yawRef.current += steerInput * config.steerRate * speedFactor * dirSign * dt;

    const newFwdX = Math.sin(yawRef.current);
    const newFwdZ = Math.cos(yawRef.current);

    rb.setLinvel({ x: newFwdX * nextSpeed, y: vel.y, z: newFwdZ * nextSpeed }, true);
    const q = quatScratch.current.setFromAxisAngle(yAxis.current, yawRef.current);
    rb.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);

    liveVehicleTransform.active = true;
    liveVehicleTransform.id = spec.instanceId;
    liveVehicleTransform.x = pos.x;
    liveVehicleTransform.y = pos.y;
    liveVehicleTransform.z = pos.z;
    liveVehicleTransform.yaw = yawRef.current;
    liveVehicleTransform.speedMs = nextSpeed;

    // Animations
    wheelSpinRef.current += (nextSpeed / config.wheelRadius) * dt;
    const targetSteer = steerInput * (config.kind === 'car' ? 0.42 : 0.38);
    steerAngleRef.current = THREE.MathUtils.lerp(steerAngleRef.current, targetSteer, 1 - Math.exp(-12 * dt));

    if (isTwoWheel) {
      if (frontWheelRef.current) frontWheelRef.current.rotation.x = wheelSpinRef.current;
      if (rearWheelRef.current) rearWheelRef.current.rotation.x = wheelSpinRef.current;
      if (steerPivotRef.current) steerPivotRef.current.rotation.y = steerAngleRef.current;
      if (pedalCrankRef.current) pedalCrankRef.current.rotation.x = wheelSpinRef.current * 0.6;

      const targetLean = -steerInput * config.maxLeanRad * speedFactor;
      leanAngleRef.current = THREE.MathUtils.lerp(leanAngleRef.current, targetLean, 1 - Math.exp(-10 * dt));
    } else {
      // Four-wheel car: front steering pivots + 4 spinning wheels + subtle body roll
      if (flWheelPivotRef.current) flWheelPivotRef.current.rotation.y = steerAngleRef.current;
      if (frWheelPivotRef.current) frWheelPivotRef.current.rotation.y = steerAngleRef.current;
      if (flWheelSpinRef.current) flWheelSpinRef.current.rotation.x = wheelSpinRef.current;
      if (frWheelSpinRef.current) frWheelSpinRef.current.rotation.x = wheelSpinRef.current;
      if (rlWheelSpinRef.current) rlWheelSpinRef.current.rotation.x = wheelSpinRef.current;
      if (rrWheelSpinRef.current) rrWheelSpinRef.current.rotation.x = wheelSpinRef.current;

      const targetCarRoll = steerInput * 0.04 * speedFactor;
      leanAngleRef.current = THREE.MathUtils.lerp(leanAngleRef.current, targetCarRoll, 1 - Math.exp(-8 * dt));
    }

    const targetPitch =
      isBraking || isStrongBraking
        ? 0.055
        : input.forward && nextSpeed < config.maxSpeedMs - 0.5
          ? -0.04
          : 0;
    pitchAngleRef.current = THREE.MathUtils.lerp(pitchAngleRef.current, targetPitch, 1 - Math.exp(-10 * dt));

    if (tiltGroupRef.current) {
      tiltGroupRef.current.rotation.z = leanAngleRef.current;
      tiltGroupRef.current.rotation.x = pitchAngleRef.current;
    }

    const speedKmh = Math.abs(actualFwdSpeed) * 3.6;
    if (config.kind !== 'bicycle') {
      audioManager.updateEngineSound(true, speedKmh);
    } else {
      audioManager.updateEngineSound(false, 0);
    }

    telemetryTimerRef.current += dt;
    if (telemetryTimerRef.current >= 0.1) {
      telemetryTimerRef.current = 0;
      updateVehicleTelemetry({
        vehicleId: spec.instanceId,
        vehicleName: config.name,
        speedKmh: Math.round(speedKmh),
        condition: 100,
        isBraking: isBraking || isStrongBraking,
        isReversing: nextSpeed < -0.2,
      });
    }
  });

  const renderFallback = () => {
    if (config.kind === 'bicycle') {
      return (
        <BicycleMesh
          accentColor={spec.accentColor}
          isDriven={isDriven}
          wheelRadius={config.wheelRadius}
          frontWheelRef={frontWheelRef}
          rearWheelRef={rearWheelRef}
          steerPivotRef={steerPivotRef}
          tiltGroupRef={tiltGroupRef}
          pedalCrankRef={pedalCrankRef}
        />
      );
    }
    if (config.kind === 'car') {
      return (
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
          tiltGroupRef={tiltGroupRef}
        />
      );
    }
    return (
      <MotorcycleMesh
        accentColor={spec.accentColor}
        isDriven={isDriven}
        wheelRadius={config.wheelRadius}
        frontWheelRef={frontWheelRef}
        rearWheelRef={rearWheelRef}
        steerPivotRef={steerPivotRef}
        tiltGroupRef={tiltGroupRef}
      />
    );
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
    >
      <CuboidCollider args={config.halfExtents} friction={0} />
      <group ref={visualGroupRef}>
        <ModelWithFallback assetId={config.assetId} fallback={renderFallback()} />
      </group>
    </RigidBody>
  );
};
