import React, { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RapierRigidBody, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { getCampusAsset } from '../assets/campusAssetRegistry';
import { avatarFor } from '../../shared/character/avatarCatalog';
import { AvatarGltfView } from '../character/AvatarGltfView';
import {
  alignPelvisToSeat,
  getAvatarSkeletonProfile,
  solveFootContactIK,
  solveHandGripIK,
} from '../character/ikSolver';
import { computeCharacterPose, createNeutralPose } from '../character/characterAnimator';
import { useCharacterStore } from '../character/characterStore';
import {
  applyPoseToJoints,
  CharacterJointRefs,
  StylizedCharacterMesh,
} from '../character/StylizedCharacterMesh';
import { CharacterAppearance, CharacterPose } from '../character/characterTypes';
import {
  computeSteeredGripLocal,
  getCalibratedVehicleRig,
  getPassengerContactRig,
  pedalContact,
  resolveVehicleRigKey,
  VehicleContactRig,
} from './vehicleContactRig';
import { audioManager } from '../audio/audioManager';
import {
  livePlayerTransform,
  liveVehiclePositions,
  liveVehicleTransform,
  QUALITY_PRESETS,
  useGameStore,
} from '../state/gameStore';
import { liveMultiplayerRuntime, useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { PARKED_VEHICLES, SAFE_EXIT_MAX_SPEED_MS, VEHICLE_CONFIGS } from './vehicleRegistry';
import { msToKmh } from './vehicleDynamics';
import { ParkedVehicleSpec } from './vehicleTypes';
import { VehicleController } from './VehicleController';
import { BicycleMesh } from './BicycleMesh';
import { CarMesh } from './CarMesh';
import { MotorcycleMesh } from './MotorcycleMesh';
import { BicycleGltfView, CarGltfView, MotorcycleGltfView } from './VehicleGltfViews';
import { getVehicleSeatAnchors } from '../../shared/multiplayer/vehicleSeats';
import { VehicleSeatRole } from '../../shared/multiplayer/types';
import { RACE_TRACKS } from '../racing/raceTracks';

interface SeatedOccupantAvatarProps {
  playerId: string;
  offset: [number, number, number];
  poseMode: 'ride_bike' | 'ride_moto' | 'ride_moto_pillion' | 'sit';
  steerPivotRef?: React.RefObject<THREE.Group>;
  pedalCrankRef?: React.RefObject<THREE.Group>;
  isDriver: boolean;
  contactRig?: VehicleContactRig;
  vehicleFrameRef?: React.RefObject<THREE.Group>;
}

const SeatedOccupantAvatar: React.FC<SeatedOccupantAvatarProps> = React.memo(
  ({ playerId, offset, poseMode, steerPivotRef, pedalCrankRef, isDriver, contactRig, vehicleFrameRef }) => {
    const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);
    const localAppearance = useCharacterStore((s) => s.appearance);
    const playerAvatarAsset = getCampusAsset('character.player.default');

    const appearance = useMemo<CharacterAppearance>(() => {
      if (playerId === localPlayerId) {
        return localAppearance;
      }
      const meta = liveMultiplayerRuntime.remoteMeta.get(playerId);
      if (meta?.appearance) {
        return {
          displayName: meta.displayName,
          ...meta.appearance,
        };
      }
      return {
        ...localAppearance,
        displayName: meta?.displayName ?? 'Friend',
      };
    }, [playerId, localPlayerId, localAppearance]);

    const avatarUrl = avatarFor(appearance.avatarId).url || playerAvatarAsset?.modelUrl;
    const poseRef = useRef<CharacterPose>(createNeutralPose());
    useMemo(() => {
      computeCharacterPose(poseMode, 0, poseRef.current);
    }, [poseMode]);
    const elapsedRef = useRef(0);
    const ikScratch = useRef({
      seatWorld: new THREE.Vector3(),
      gripLocal: new THREE.Vector3(),
      gripWorld: new THREE.Vector3(),
      footLocal: new THREE.Vector3(),
      footWorld: new THREE.Vector3(),
      poleLocal: new THREE.Vector3(),
      poleWorld: new THREE.Vector3(),
      fwdWorld: new THREE.Vector3(),
      frameQuat: new THREE.Quaternion(),
    });
    const bodyRigRef = useRef<THREE.Group>(null);
    const leftLegRef = useRef<THREE.Group>(null);
    const rightLegRef = useRef<THREE.Group>(null);
    const leftKneeRef = useRef<THREE.Group>(null);
    const rightKneeRef = useRef<THREE.Group>(null);
    const leftArmRef = useRef<THREE.Group>(null);
    const rightArmRef = useRef<THREE.Group>(null);
    const joints = useMemo<CharacterJointRefs>(
      () => ({
        bodyRig: bodyRigRef,
        leftLeg: leftLegRef,
        rightLeg: rightLegRef,
        leftKnee: leftKneeRef,
        rightKnee: rightKneeRef,
        leftArm: leftArmRef,
        rightArm: rightArmRef,
      }),
      []
    );

    useFrame((_, dt) => {
      elapsedRef.current += Math.min(dt, 0.05);
      const cycle =
        poseMode === 'ride_bike'
          ? pedalCrankRef?.current?.rotation.x ?? elapsedRef.current * 4.2
          : elapsedRef.current * 1.3;
      const p = poseRef.current;
      computeCharacterPose(poseMode, cycle, p);
      if (contactRig?.posture) {
        p.torsoPitch = contactRig.posture.torsoPitch;
        p.headPitch = contactRig.posture.headPitch;
      }
      if (poseMode === 'ride_moto_pillion' || (poseMode === 'ride_moto' && !isDriver)) {
        p.torsoPitch = 0.2;
        p.headPitch = -0.14;
      } else if (isDriver && poseMode !== 'sit') {
        const steer = Math.max(-0.55, Math.min(0.55, steerPivotRef?.current?.rotation.y ?? 0));
        p.torsoRoll = steer * 0.16;
        p.headYaw = steer * 0.35;
      }
      if (!avatarUrl) {
        applyPoseToJoints(joints, p);
      }
    });

    const applyOccupantContacts = (root: THREE.Object3D) => {
      const frame = vehicleFrameRef?.current;
      if (!contactRig || !frame) return;
      const profile = getAvatarSkeletonProfile(root);
      if (!profile.isComplete) return;
      const s = ikScratch.current;
      frame.getWorldQuaternion(s.frameQuat);
      frame.localToWorld(s.seatWorld.set(...contactRig.seat));
      alignPelvisToSeat(root, profile, s.seatWorld, contactRig.posture?.pelvisClearanceY ?? 0.082, 1.0);
      const steerRad = THREE.MathUtils.clamp(steerPivotRef?.current?.rotation.y ?? 0, -0.55, 0.55);
      const kneeOutset = contactRig.kneeOutset ?? 0.2;
      const elbowOutset = contactRig.posture?.elbowOutset ?? 0.14;

      for (const side of ['left', 'right'] as const) {
        const sign = side === 'left' ? 1 : -1;
        if (isDriver) {
          computeSteeredGripLocal(contactRig, side, steerRad, s.gripLocal);
        } else {
          const g = side === 'left' ? contactRig.leftGrip : contactRig.rightGrip;
          s.gripLocal.set(g[0], g[1], g[2]);
        }
        frame.localToWorld(s.gripWorld.copy(s.gripLocal));
        s.fwdWorld.set(0, poseMode === 'sit' ? 0.2 : -0.15, 1).normalize().applyQuaternion(s.frameQuat);
        s.poleLocal.set(contactRig.seat[0] + sign * (0.2 + elbowOutset), contactRig.seat[1] + 0.15, contactRig.seat[2] - 0.18);
        frame.localToWorld(s.poleWorld.copy(s.poleLocal));
        solveHandGripIK(profile, side, s.gripWorld, s.fwdWorld, s.poleWorld, 0.7, 1.0);

        if (poseMode === 'ride_bike' && contactRig.crank) {
          pedalContact(contactRig, side, pedalCrankRef?.current?.rotation.x ?? elapsedRef.current * 4.2, s.footLocal);
        } else {
          const f = side === 'left' ? contactRig.leftFoot : contactRig.rightFoot;
          s.footLocal.set(f[0], f[1], f[2]);
        }
        frame.localToWorld(s.footWorld.copy(s.footLocal));
        s.poleLocal.set(
          contactRig.seat[0] + sign * kneeOutset,
          contactRig.seat[1] + 0.05,
          contactRig.seat[2] + (s.footLocal.z - contactRig.seat[2]) * 0.65 + 0.22
        );
        frame.localToWorld(s.poleWorld.copy(s.poleLocal));
        s.fwdWorld.set(0, poseMode === 'sit' ? 0.45 : 0.05, 1).normalize().applyQuaternion(s.frameQuat);
        const sf = root.scale.y || 1;
        solveFootContactIK(profile, side, s.footWorld, s.poleWorld, s.fwdWorld, 0.065 * sf, 0.044 * sf, 1.0);
      }
    };

    const fallback = (
      <group scale={[0.98, 0.98, 0.98]}>
        <StylizedCharacterMesh appearance={appearance} joints={joints} castShadow={false} />
      </group>
    );

    return (
      <group position={offset}>
        {avatarUrl ? (
          <AvatarGltfView
            url={avatarUrl}
            poseRef={poseRef}
            scale={0.98}
            fallback={fallback}
            afterPose={contactRig && vehicleFrameRef ? applyOccupantContacts : undefined}
          />
        ) : (
          fallback
        )}
      </group>
    );
  }
);

const RemoteSharedVehicle: React.FC<{ spec: ParkedVehicleSpec }> = React.memo(({ spec }) => {
  const config = VEHICLE_CONFIGS[spec.configId];
  const rbRef = useRef<RapierRigidBody>(null);
  const rootRef = useRef<THREE.Group>(null);
  const riderLeanGroupRef = useRef<THREE.Group>(null);
  const tiltGroupRef = useRef<THREE.Group>(null);
  const steerPivotRef = useRef<THREE.Group>(null);
  const frontWheelRef = useRef<THREE.Group>(null);
  const rearWheelRef = useRef<THREE.Group>(null);
  const pedalCrankRef = useRef<THREE.Group>(null);
  const flWheelPivotRef = useRef<THREE.Group>(null);
  const frWheelPivotRef = useRef<THREE.Group>(null);
  const flWheelSpinRef = useRef<THREE.Group>(null);
  const frWheelSpinRef = useRef<THREE.Group>(null);
  const rlWheelSpinRef = useRef<THREE.Group>(null);
  const rrWheelSpinRef = useRef<THREE.Group>(null);
  const brakeLightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const reverseLightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const quatScratch = useRef(new THREE.Quaternion());
  const yAxis = useRef(new THREE.Vector3(0, 1, 0));

  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const reducedVehicleMemory = useGameStore((state) => state.lowMemoryMode);
  const useHighDetailVehicleGlb = QUALITY_PRESETS[graphicsQuality].useHighDetailVehicleGlb && !reducedVehicleMemory;
  const localVehicleId = useMultiplayerStore((s) => s.localVehicleId);
  const updateVehicleTelemetry = useGameStore((s) => s.updateVehicleTelemetry);
  const telemetryTimerRef = useRef(0);
  const seatSyncTimerRef = useRef(0);

  const [seatMap, setSeatMap] = useState<Partial<Record<VehicleSeatRole, string | null>>>({});
  const lastSeatSignatureRef = useRef('');

  const assetKey = spec.assetId ?? config.assetId;
  const assetEntry = getCampusAsset(assetKey);
  const allowGlb = Boolean(assetEntry?.modelUrl) && useHighDetailVehicleGlb;
  const isTwoWheel = config.kind === 'motorcycle' || config.kind === 'bicycle';

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const sampled = liveMultiplayerRuntime.vehicleSyncBuffer.sampleVehicle(
      spec.instanceId,
      performance.now()
    );
    if (!sampled) return;

    const [x, y, z] = sampled.pos;
    liveVehiclePositions[spec.instanceId] = { x, y, z, yaw: sampled.yaw };

    if (rbRef.current) {
      rbRef.current.setNextKinematicTranslation({ x, y, z });
      quatScratch.current.setFromAxisAngle(yAxis.current, sampled.yaw);
      rbRef.current.setNextKinematicRotation(quatScratch.current);
    }

    if (rootRef.current) {
      const dist = Math.hypot(livePlayerTransform.x - x, livePlayerTransform.z - z);
      const isLocalPassenger = localVehicleId === spec.instanceId;
      rootRef.current.visible = isLocalPassenger || dist < 68;
      rootRef.current.position.set(x, y, z);
      rootRef.current.rotation.y = sampled.yaw;
    }

    if (isTwoWheel) {
      if (frontWheelRef.current) frontWheelRef.current.rotation.x = sampled.wheelSpin;
      if (rearWheelRef.current) rearWheelRef.current.rotation.x = sampled.wheelSpin;
      if (steerPivotRef.current) steerPivotRef.current.rotation.y = sampled.steerAngle;
      if (pedalCrankRef.current) pedalCrankRef.current.rotation.x = sampled.pedalAngle;
      if (tiltGroupRef.current) {
        const lean = sampled.driverId || Math.abs(sampled.speedMs) > 0.2 ? sampled.leanAngle : 0.08;
        tiltGroupRef.current.rotation.z = lean;
        tiltGroupRef.current.position.y = -config.halfExtents[1];
        if (riderLeanGroupRef.current) {
          riderLeanGroupRef.current.rotation.z = lean;
        }
      }
    } else {
      if (flWheelPivotRef.current) flWheelPivotRef.current.rotation.y = sampled.steerAngle;
      if (frWheelPivotRef.current) frWheelPivotRef.current.rotation.y = sampled.steerAngle;
      if (flWheelSpinRef.current) flWheelSpinRef.current.rotation.x = sampled.wheelSpin;
      if (frWheelSpinRef.current) frWheelSpinRef.current.rotation.x = sampled.wheelSpin;
      if (rlWheelSpinRef.current) rlWheelSpinRef.current.rotation.x = sampled.wheelSpin;
      if (rrWheelSpinRef.current) rrWheelSpinRef.current.rotation.x = sampled.wheelSpin;
      if (tiltGroupRef.current) {
        tiltGroupRef.current.position.y = -config.halfExtents[1];
      }
    }

    if (brakeLightMatRef.current) {
      brakeLightMatRef.current.emissiveIntensity = sampled.isBraking ? 2.4 : 0.75;
    }
    if (reverseLightMatRef.current) {
      reverseLightMatRef.current.emissiveIntensity = sampled.isReversing ? 1.8 : 0.0;
    }

    // Sync seat occupants only when seat occupancy signature actually changes (zero per-frame heap allocs)
    seatSyncTimerRef.current += dt;
    if (seatSyncTimerRef.current >= 0.08) {
      seatSyncTimerRef.current = 0;
      const st = sampled.seats;
      const sig = `${st.driver ?? ''}|${st.pillion ?? ''}|${st.passenger_1 ?? ''}|${st.passenger_2 ?? ''}|${st.passenger_3 ?? ''}`;
      if (sig !== lastSeatSignatureRef.current) {
        lastSeatSignatureRef.current = sig;
        setSeatMap({ ...st });
      }
    }

    // Local passenger camera & HUD telemetry sync
    if (localVehicleId === spec.instanceId) {
      liveVehicleTransform.active = true;
      liveVehicleTransform.id = spec.instanceId;
      liveVehicleTransform.x = x;
      liveVehicleTransform.y = y;
      liveVehicleTransform.z = z;
      liveVehicleTransform.yaw = sampled.yaw;
      liveVehicleTransform.speedMs = sampled.speedMs;
      liveVehicleTransform.maxSpeedMs = config.maxSpeedMs;
      liveVehicleTransform.leanAngle = sampled.leanAngle;
      liveVehicleTransform.steerAngle = sampled.steerAngle;
      liveVehicleTransform.isBraking = sampled.isBraking;
      liveVehicleTransform.kind = config.kind;
      liveVehicleTransform.cockpitOffset = config.cockpitOffset ?? [0, 0.72, 0.12];
      liveVehicleTransform.bumperOffset = config.bumperOffset ?? [0, 0.52, 1.38];

      livePlayerTransform.x = x;
      livePlayerTransform.y = y + 0.6;
      livePlayerTransform.z = z;

      audioManager.updateVehicleAudio({
        active: true,
        kind: config.kind,
        performanceTier: config.performanceTier,
        gear: sampled.gear,
        speedMs: sampled.speedMs,
        rpmNorm: sampled.rpmNorm,
        throttleLoad: sampled.throttleLoad,
        isBraking: sampled.isBraking,
        isPedaling: config.kind === 'bicycle' && Math.abs(sampled.speedMs) > 0.3,
        isDrifting: false,
        surfaceNoiseGain: 0.025,
        surfaceNoiseFreqHz: 420,
        isWet: false,
      });

      telemetryTimerRef.current += dt;
      if (telemetryTimerRef.current >= 0.1) {
        telemetryTimerRef.current = 0;
        updateVehicleTelemetry({
          vehicleId: spec.instanceId,
          vehicleName: config.name,
          vehicleKind: config.kind,
          speedKmh: msToKmh(sampled.speedMs),
          isBraking: sampled.isBraking,
          isReversing: sampled.isReversing,
          gear: sampled.gear,
          rpmNorm: sampled.rpmNorm,
          canDismount: Math.abs(sampled.speedMs) <= SAFE_EXIT_MAX_SPEED_MS,
        });
      }
    }
  });

  const renderVisual = () => {
    if (config.kind === 'bicycle') {
      const fallback = (
        <BicycleMesh
          accentColor={spec.accentColor}
          isDriven={false}
          wheelRadius={config.wheelRadius}
          frontWheelRef={frontWheelRef}
          rearWheelRef={rearWheelRef}
          steerPivotRef={steerPivotRef}
          tiltGroupRef={tiltGroupRef}
          pedalCrankRef={pedalCrankRef}
        />
      );
      return allowGlb && (assetEntry?.optimizedUrl ?? assetEntry?.modelUrl) ? (
        <BicycleGltfView
          url={(assetEntry!.optimizedUrl ?? assetEntry!.modelUrl)!}
          fallback={fallback}
          tiltGroupRef={tiltGroupRef}
          steerPivotRef={steerPivotRef}
          frontWheelRef={frontWheelRef}
          rearWheelRef={rearWheelRef}
          pedalCrankRef={pedalCrankRef}
          isDriven={false}
          animateWheels
          showRider={false}
          yOffset={assetEntry!.transform.position[1]}
        />
      ) : (
        fallback
      );
    }
    if (config.kind === 'car') {
      const fallback = (
        <CarMesh
          accentColor={spec.accentColor}
          isDriven={false}
          wheelRadius={config.wheelRadius}
          flWheelPivotRef={flWheelPivotRef}
          frWheelPivotRef={frWheelPivotRef}
          flWheelSpinRef={flWheelSpinRef}
          frWheelSpinRef={frWheelSpinRef}
          rlWheelSpinRef={rlWheelSpinRef}
          rrWheelSpinRef={rrWheelSpinRef}
          tiltGroupRef={tiltGroupRef}
          brakeLightMatRef={brakeLightMatRef}
          reverseLightMatRef={reverseLightMatRef}
        />
      );
      return allowGlb && (assetEntry?.optimizedUrl ?? assetEntry?.modelUrl) ? (
        <CarGltfView
          url={(assetEntry!.optimizedUrl ?? assetEntry!.modelUrl)!}
          fallback={fallback}
          tiltGroupRef={tiltGroupRef}
          flWheelPivotRef={flWheelPivotRef}
          frWheelPivotRef={frWheelPivotRef}
          flWheelSpinRef={flWheelSpinRef}
          frWheelSpinRef={frWheelSpinRef}
          rlWheelSpinRef={rlWheelSpinRef}
          rrWheelSpinRef={rrWheelSpinRef}
          isDriven={false}
          animateWheels
          isBraking={false}
          scale={assetEntry!.transform.scale?.[0] ?? 0.84}
          yOffset={assetEntry!.transform.position[1]}
        />
      ) : (
        fallback
      );
    }
    const fallback = (
      <MotorcycleMesh
        accentColor={spec.accentColor}
        isDriven={false}
        wheelRadius={config.wheelRadius}
        frontWheelRef={frontWheelRef}
        rearWheelRef={rearWheelRef}
        steerPivotRef={steerPivotRef}
        tiltGroupRef={tiltGroupRef}
        brakeLightMatRef={brakeLightMatRef}
      />
    );
    return allowGlb && (assetEntry?.optimizedUrl ?? assetEntry?.modelUrl) ? (
      <MotorcycleGltfView
        url={(assetEntry!.optimizedUrl ?? assetEntry!.modelUrl)!}
        fallback={fallback}
        tiltGroupRef={tiltGroupRef}
        steerPivotRef={steerPivotRef}
        frontWheelRef={frontWheelRef}
        rearWheelRef={rearWheelRef}
        isDriven={false}
        animateWheels
        showRider={false}
        scale={assetEntry!.transform.scale?.[0] ?? 0.78}
        yOffset={assetEntry!.transform.position[1]}
      />
    ) : (
      fallback
    );
  };

  const anchors = getVehicleSeatAnchors(config.kind, config.id, assetKey);
  const driverRig = getCalibratedVehicleRig(
    resolveVehicleRigKey(assetEntry?.modelUrl ?? assetKey, config.kind)
  );
  const passengerRig =
    config.kind !== 'bicycle' && assetEntry?.modelUrl
      ? getPassengerContactRig(assetEntry.modelUrl, config.kind)
      : undefined;

  return (
    <>
      <RigidBody
        ref={rbRef}
        name={`shared_vehicle_${spec.instanceId}`}
        type="kinematicPosition"
        position={spec.spawnPos}
        colliders={false}
      >
        <CuboidCollider args={config.halfExtents} name={`shared_veh_col_${spec.instanceId}`} />
      </RigidBody>
      <group ref={rootRef} position={spec.spawnPos}>
        {renderVisual()}
        <group ref={riderLeanGroupRef}>
          {anchors.map((a) => {
            const occupantId = seatMap[a.role];
            if (!occupantId) return null;
            const useRig = a.role === 'driver' ? driverRig : passengerRig;
            return (
              <SeatedOccupantAvatar
                key={`${a.role}_${occupantId}`}
                playerId={occupantId}
                offset={useRig ? [0, 0, 0] : a.offset}
                poseMode={a.poseMode}
                steerPivotRef={steerPivotRef}
                pedalCrankRef={pedalCrankRef}
                isDriver={a.role === 'driver'}
                contactRig={useRig}
                vehicleFrameRef={tiltGroupRef}
              />
            );
          })}
        </group>
      </group>
    </>
  );
});

const MultiplayerRaceGate: React.FC = () => {
  const activeRace = useMultiplayerStore((s) => s.activeRace);
  const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);
  if (!activeRace || (activeRace.phase !== 'COUNTDOWN' && activeRace.phase !== 'RACING')) {
    return null;
  }
  const me = activeRace.participants.find((p) => p.playerId === localPlayerId);
  const track = RACE_TRACKS[activeRace.trackId];
  if (!me || !track || me.finished) return null;

  const cp = track.checkpoints[me.nextCheckpoint];
  if (!cp) return null;
  const nextCp = track.checkpoints[(me.nextCheckpoint + 1) % track.checkpoints.length];
  const isFinal = me.lap >= activeRace.lapCount && me.nextCheckpoint === track.checkpoints.length - 1;
  const gateYaw = Math.atan2(
    (nextCp?.x ?? cp.x) - cp.x,
    (nextCp?.z ?? cp.z) - cp.z
  );

  return (
    <group name="multiplayer-race-gate">
      <group position={[cp.x, 0, cp.z]} rotation={[0, gateYaw, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
          <ringGeometry args={[cp.radius * 0.55, cp.radius * 0.65, 32]} />
          <meshBasicMaterial color={isFinal ? '#f59e0b' : '#22c55e'} transparent opacity={0.72} side={2} />
        </mesh>
        <mesh position={[-4.5, 2.2, 0]}>
          <cylinderGeometry args={[0.16, 0.22, 4.4, 8]} />
          <meshStandardMaterial color={isFinal ? '#f59e0b' : '#22c55e'} emissive={isFinal ? '#d97706' : '#16a34a'} emissiveIntensity={0.9} />
        </mesh>
        <mesh position={[4.5, 2.2, 0]}>
          <cylinderGeometry args={[0.16, 0.22, 4.4, 8]} />
          <meshStandardMaterial color={isFinal ? '#f59e0b' : '#22c55e'} emissive={isFinal ? '#d97706' : '#16a34a'} emissiveIntensity={0.9} />
        </mesh>
        <mesh position={[0, 4.3, 0]}>
          <boxGeometry args={[9.4, 0.55, 0.35]} />
          <meshStandardMaterial color={isFinal ? '#18181b' : '#14532d'} emissive={isFinal ? '#b45309' : '#15803d'} emissiveIntensity={0.65} />
        </mesh>
      </group>
      {nextCp && nextCp !== cp && (
        <mesh position={[nextCp.x, 3.0, nextCp.z]}>
          <octahedronGeometry args={[0.65, 0]} />
          <meshStandardMaterial color="#f59e0b" emissive="#d97706" emissiveIntensity={0.9} transparent opacity={0.7} />
        </mesh>
      )}
    </group>
  );
};

const LocalVehiclePassengers: React.FC<{ spec: ParkedVehicleSpec }> = React.memo(({ spec }) => {
  const config = VEHICLE_CONFIGS[spec.configId];
  const assetKey = spec.assetId ?? config.assetId;
  const anchors = getVehicleSeatAnchors(config.kind, config.id, assetKey).filter(
    (a) => a.role !== 'driver'
  );
  const rootRef = useRef<THREE.Group>(null);
  const leanRef = useRef<THREE.Group>(null);
  const [seatMap, setSeatMap] = useState<Partial<Record<VehicleSeatRole, string | null>>>({});
  const lastSigRef = useRef('');
  const syncTimerRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (rootRef.current) {
      rootRef.current.position.set(
        liveVehicleTransform.x,
        liveVehicleTransform.y,
        liveVehicleTransform.z
      );
      rootRef.current.rotation.y = liveVehicleTransform.yaw;
    }
    if (leanRef.current) {
      leanRef.current.rotation.z = liveVehicleTransform.leanAngle;
    }

    syncTimerRef.current += dt;
    if (syncTimerRef.current >= 0.08) {
      syncTimerRef.current = 0;
      const latest = liveMultiplayerRuntime.vehicleSyncBuffer.getLatestState(spec.instanceId);
      if (latest) {
        const st = latest.seats;
        const sig = `${st.pillion ?? ''}|${st.passenger_1 ?? ''}|${st.passenger_2 ?? ''}|${st.passenger_3 ?? ''}`;
        if (sig !== lastSigRef.current) {
          lastSigRef.current = sig;
          setSeatMap({ ...st });
        }
      }
    }
  });

  if (anchors.length === 0) return null;

  return (
    <group ref={rootRef}>
      <group ref={leanRef}>
        {anchors.map((a) => {
          const occupantId = seatMap[a.role];
          if (!occupantId) return null;
          return (
            <SeatedOccupantAvatar
              key={`local_pass_${a.role}_${occupantId}`}
              playerId={occupantId}
              offset={a.offset}
              poseMode={a.poseMode}
              isDriver={false}
            />
          );
        })}
      </group>
    </group>
  );
});

export const SharedVehicleWorld: React.FC = () => {
  const localVehicleId = useMultiplayerStore((s) => s.localVehicleId);
  const localSeatRole = useMultiplayerStore((s) => s.localSeatRole);

  return (
    <group name="shared-multiplayer-vehicles">
      <MultiplayerRaceGate />
      {PARKED_VEHICLES.map((spec) =>
        localVehicleId === spec.instanceId && localSeatRole === 'driver' ? (
          <React.Fragment key={`drive_${spec.instanceId}`}>
            <VehicleController spec={spec} />
            <LocalVehiclePassengers spec={spec} />
          </React.Fragment>
        ) : (
          <RemoteSharedVehicle key={`remote_${spec.instanceId}`} spec={spec} />
        )
      )}
    </group>
  );
};
