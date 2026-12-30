import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveVehicleTransform, QUALITY_PRESETS, useGameStore } from '../state/gameStore';
import { getCampusAsset } from '../assets/campusAssetRegistry';
import { audioManager } from '../audio/audioManager';
import { useProgressionStore } from '../missions/progressionStore';
import { MonotonicRaceTimer } from '../missions/raceTimer';
import { MotorcycleMesh } from '../vehicles/MotorcycleMesh';
import { MotorcycleGltfView } from '../vehicles/VehicleGltfViews';
import {
  createVehicleMotionSample,
  liveVehicleMotionById,
} from '../vehicles/vehicleAnimationStateMachine';
import { VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';
import { createEffectiveSurface, resolveCampusSurfaceInto } from '../vehicles/surfacePhysics';
import {
  computeWorldVelocityXZ,
  createVehicleDynamicState,
  stepVehicleDynamics,
  VehicleDynamicState,
} from '../vehicles/vehicleDynamics';
import { evaluateVehicleCollision } from '../vehicles/collisionSystem';
import { emitVehicleParticles } from '../vehicles/VehicleEffects';
import { liveTrafficPositions } from '../vehicles/trafficRoutes';
import {
  computeAiControl,
  computeRaceStandings,
  computeSlipstreamStrength,
  computeTotalProgress,
  detectWrongWay,
  didCrossCheckpoint,
  findNearestWaypointIndex,
} from './raceAi';
import { COMPETITIVE_RACES, DIFFICULTY_PROFILES, RACE_TRACKS } from './raceTracks';
import { RING_SOCIETY_RIDERS } from './ringSociety';
import { liveRaceRuntime, useRaceStore } from './raceStore';
import { RaceParticipantSnapshot, RiderCharacterId } from './raceTypes';

interface AiAgentRuntime {
  id: string;
  riderId: RiderCharacterId;
  name: string;
  accentColor: string;
  dyn: VehicleDynamicState;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  wpIdx: number;
  lap: number;
  lastCpIdx: number;
  nextCpIdx: number;
  finished: boolean;
  finishTimeMs: number | null;
  stuckTimer: number;
  recoveryCount: number;
  aiCtrl: ReturnType<typeof computeAiControl>;
  meshRef: React.RefObject<THREE.Group>;
  bodyTiltRef: React.RefObject<THREE.Group>;
  steerPivotRef: React.RefObject<THREE.Group>;
  frontWheelRef: React.RefObject<THREE.Group>;
  rearWheelRef: React.RefObject<THREE.Group>;
}

/**
 * Competitive racing runtime supporting Campus Championship, The Gate Run,
 * Highway Sprint, Midnight Odyssey, and Odyssey Grand Prix.
 * Mounts zero permanent meshes/vehicles when no race is active.
 */
export const RaceWorld: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const period = useGameStore((s) => s.clockDisplay.period);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const useHighDetailVehicleGlb = QUALITY_PRESETS[graphicsQuality].useHighDetailVehicleGlb;
  const raceState = useRaceStore((s) => s.raceState);
  const activeRaceId = useRaceStore((s) => s.activeRaceId);
  const playerNextCpHud = useRaceStore((s) => s.playerNextCheckpoint);
  const playerLapHud = useRaceStore((s) => s.playerLap);

  const isVisible =
    raceState === 'PREPARING' ||
    raceState === 'COUNTDOWN' ||
    raceState === 'RACING' ||
    raceState === 'FINISHED';

  const meshRefs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const tiltRefs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const steerRefs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const fwRefs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const rwRefs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)];

  const agentsRef = useRef<AiAgentRuntime[]>([]);
  const playerTrackRef = useRef({
    prevX: 0,
    prevZ: 0,
    lap: 1,
    lapStartMs: 0,
    bestLapMs: null as number | null,
    lastCpIdx: -1,
    nextCpIdx: 0,
    wrongWay: false,
    missedCheckpointHint: false,
    finished: false,
    finishTimeMs: null as number | null,
  });
  const timerRef = useRef(new MonotonicRaceTimer());
  const surfScratchRef = useRef(createEffectiveSurface());
  const hudSyncTimerRef = useRef(0);
  const neighborScratchRef = useRef<Array<{ x: number; z: number }>>([
    { x: 0, z: 0 },
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ]);
  const slipNeighborsRef = useRef<Array<{ x: number; z: number }>>([
    { x: 0, z: 0 },
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ]);
  const snapshotsRef = useRef<RaceParticipantSnapshot[]>([]);
  const lastPrepIdRef = useRef<string | null>(null);

  useEffect(() => {
    timerRef.current.setPaused(phase !== 'playing');
  }, [phase]);

  // Initialize AI grid when entering PREPARING
  useEffect(() => {
    if (raceState !== 'PREPARING' || !activeRaceId) {
      if (raceState === 'AVAILABLE' || raceState === 'CANCELLED') {
        agentsRef.current = [];
        snapshotsRef.current = [];
        lastPrepIdRef.current = null;
        timerRef.current.reset();
      }
      return;
    }

    const def = COMPETITIVE_RACES.find((r) => r.id === activeRaceId);
    if (!def) return;
    const track = RACE_TRACKS[def.trackId];
    if (!track) return;

    const oppIds = def.opponentIds;
    const agents: AiAgentRuntime[] = [];
    for (let i = 0; i < def.opponentCount; i++) {
      const riderId = oppIds[i % oppIds.length];
      const rider = RING_SOCIETY_RIDERS[riderId];
      const slot = track.startingGrid[i % track.startingGrid.length];
      agents.push({
        id: `ai_${rider.id}_${i}`,
        riderId,
        name: rider.name,
        accentColor: rider.accentColor,
        dyn: createVehicleDynamicState(slot.yaw),
        x: slot.x,
        z: slot.z,
        prevX: slot.x,
        prevZ: slot.z,
        wpIdx: 0,
        lap: 1,
        lastCpIdx: -1,
        nextCpIdx: 0,
        finished: false,
        finishTimeMs: null,
        stuckTimer: 0,
        recoveryCount: 0,
        aiCtrl: {
          forward: false,
          backward: false,
          handbrake: false,
          steerInput: 0,
          targetSpeedMs: 0,
          aiState: 'racing',
          waypointIndex: 0,
        },
        meshRef: meshRefs[i],
        bodyTiltRef: tiltRefs[i],
        steerPivotRef: steerRefs[i],
        frontWheelRef: fwRefs[i],
        rearWheelRef: rwRefs[i],
      });
    }

    const pSlot = track.startingGrid[Math.min(3, track.startingGrid.length - 1)];
    playerTrackRef.current = {
      prevX: pSlot.x,
      prevZ: pSlot.z,
      lap: 1,
      lapStartMs: 0,
      bestLapMs: null,
      lastCpIdx: -1,
      nextCpIdx: 0,
      wrongWay: false,
      missedCheckpointHint: false,
      finished: false,
      finishTimeMs: null,
    };

    agentsRef.current = agents;
    for (const a of agents) {
      liveVehicleMotionById[a.id] = createVehicleMotionSample('motorcycle');
    }
    timerRef.current.reset();
    hudSyncTimerRef.current = 0;
    lastPrepIdRef.current = activeRaceId;

    useRaceStore.getState().beginCountdown();
  }, [raceState, activeRaceId]);

  useFrame((_, delta) => {
    const store = useRaceStore.getState();
    const state = store.raceState;
    if (phase !== 'playing') return;
    if (state !== 'COUNTDOWN' && state !== 'RACING' && state !== 'FINISHED') return;
    if (!store.activeRaceId) return;

    const def = COMPETITIVE_RACES.find((r) => r.id === store.activeRaceId);
    if (!def) return;
    const track = RACE_TRACKS[def.trackId];
    if (!track) return;

    const dt = Math.min(delta, 0.05);
    const vehicleCfg =
      def.id === 'race_highway_sprint' ||
      def.id === 'race_midnight_odyssey' ||
      def.id === 'race_odyssey_gp'
        ? VEHICLE_CONFIGS.gec_sports_bike
        : VEHICLE_CONFIGS.gec_rider_150;
    const diffCfg = DIFFICULTY_PROFILES[store.selectedDifficulty];
    const weather = useGameStore.getState().weatherMode;
    const cpCount = track.checkpoints.length;

    const timerRes = timerRef.current.sync(
      {
        raceId: def.id,
        phase: state === 'COUNTDOWN' ? 'countdown' : 'racing',
        countdownSec: store.countdownSec,
        elapsedMs: store.elapsedMs,
        checkpointIndex: playerTrackRef.current.nextCpIdx,
      },
      true
    );

    if (state === 'COUNTDOWN') {
      if (timerRes.action === 'countdown' && timerRes.countdownSec !== store.countdownSec) {
        store.setCountdownSec(timerRes.countdownSec);
        audioManager.playRaceCountdown(timerRes.countdownSec);
      } else if (timerRes.action === 'begin_racing') {
        store.beginRacing();
        audioManager.playRaceGo();
      }
      const agents = agentsRef.current;
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i];
        if (a.meshRef.current) {
          a.meshRef.current.position.set(a.x, 0.56, a.z);
          a.meshRef.current.rotation.y = a.dyn.yaw;
        }
      }
      return;
    }

    const elapsedMs = timerRes.elapsedMs;
    const elapsedSec = elapsedMs / 1000;
    liveRaceRuntime.elapsedMs = elapsedMs;

    // 1. Player checkpoint, lap split, missed-checkpoint guidance & wrong-way tracking
    const p = playerTrackRef.current;
    const px = liveVehicleTransform.x;
    const pz = liveVehicleTransform.z;
    const pyaw = liveVehicleTransform.yaw;
    const pspeed = liveVehicleTransform.speedMs;

    const agents = agentsRef.current;
    for (let i = 0; i < agents.length; i++) {
      slipNeighborsRef.current[i].x = agents[i].x;
      slipNeighborsRef.current[i].z = agents[i].z;
    }
    const slipstream =
      state === 'RACING' && !p.finished
        ? computeSlipstreamStrength({
            x: px,
            z: pz,
            yaw: pyaw,
            speedMs: pspeed,
            others: slipNeighborsRef.current,
          })
        : 0;
    liveRaceRuntime.playerSlipstream = slipstream;

    if (!p.finished && state === 'RACING') {
      let guard = 0;
      while (guard < 3 && !p.finished) {
        guard += 1;
        const cp = track.checkpoints[p.nextCpIdx];
        if (!cp || !didCrossCheckpoint(p.prevX, p.prevZ, px, pz, cp.x, cp.z, cp.radius)) {
          break;
        }
        p.lastCpIdx = p.nextCpIdx;
        p.missedCheckpointHint = false;
        if (p.nextCpIdx === cpCount - 1) {
          const lapDuration = elapsedMs - p.lapStartMs;
          if (p.bestLapMs === null || lapDuration < p.bestLapMs) {
            p.bestLapMs = lapDuration;
          }
          p.lapStartMs = elapsedMs;

          if (p.lap >= def.lapCount) {
            p.finished = true;
            p.finishTimeMs = elapsedMs;
          } else {
            p.lap += 1;
            p.lastCpIdx = -1;
            p.nextCpIdx = 0;
            audioManager.playRaceLap();
          }
        } else {
          p.nextCpIdx += 1;
          audioManager.playRaceCheckpoint();
        }
      }

      const nextCp = track.checkpoints[p.nextCpIdx];
      p.wrongWay = nextCp ? detectWrongWay(pyaw, nextCp.dirX, nextCp.dirZ, pspeed) : false;
      if (p.wrongWay) audioManager.playRaceWrongWay();

      // Detect if player drove past the expected checkpoint into a later checkpoint out of sequence
      if (nextCp && p.nextCpIdx < cpCount - 1) {
        const followingCp = track.checkpoints[p.nextCpIdx + 1];
        if (
          followingCp &&
          Math.hypot(px - followingCp.x, pz - followingCp.z) < followingCp.radius + 10 &&
          Math.hypot(px - nextCp.x, pz - nextCp.z) > 28
        ) {
          p.missedCheckpointHint = true;
        }
      }
      p.prevX = px;
      p.prevZ = pz;
    }

    // 2. Step AI opponents using personality profiles + same vehicleDynamics
    const neighbors = neighborScratchRef.current;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      a.prevX = a.x;
      a.prevZ = a.z;

      if (a.finished) {
        const surf = resolveCampusSurfaceInto(a.x, a.z, weather, surfScratchRef.current);
        stepVehicleDynamics(vehicleCfg, a.dyn, {
          forward: false,
          backward: false,
          handbrake: true,
          steerInput: 0,
          dt,
          surface: surf,
        });
        const finishVel = computeWorldVelocityXZ(a.dyn.yaw, a.dyn.speed, a.dyn.lateralSpeed);
        a.x += finishVel.vx * dt;
        a.z += finishVel.vz * dt;
      } else {
        let ni = 0;
        neighbors[ni].x = px;
        neighbors[ni].z = pz;
        ni += 1;
        for (let j = 0; j < agents.length && ni < neighbors.length; j++) {
          if (j === i) continue;
          neighbors[ni].x = agents[j].x;
          neighbors[ni].z = agents[j].z;
          ni += 1;
        }
        // Include any nearby external non-suppressed traffic in obstacle array
        for (const tid in liveTrafficPositions) {
          if (ni >= neighbors.length) break;
          const tr = liveTrafficPositions[tid];
          if ((tr.x - a.x) * (tr.x - a.x) + (tr.z - a.z) * (tr.z - a.z) < 625) {
            neighbors[ni].x = tr.x;
            neighbors[ni].z = tr.z;
            ni += 1;
          }
        }

        const personality = RING_SOCIETY_RIDERS[a.riderId];
        computeAiControl({
          track,
          difficulty: diffCfg,
          personality,
          agentIndex: i,
          currentWaypointIndex: a.wpIdx,
          x: a.x,
          z: a.z,
          yaw: a.dyn.yaw,
          speedMs: a.dyn.speed,
          maxSpeedMs: vehicleCfg.maxSpeedMs,
          elapsedSec,
          others: neighbors,
          out: a.aiCtrl,
        });
        a.wpIdx = a.aiCtrl.waypointIndex;

        const surf = resolveCampusSurfaceInto(a.x, a.z, weather, surfScratchRef.current);
        stepVehicleDynamics(vehicleCfg, a.dyn, {
          forward: a.aiCtrl.forward,
          backward: a.aiCtrl.backward,
          handbrake: a.aiCtrl.handbrake,
          steerInput: a.aiCtrl.steerInput,
          dt,
          surface: surf,
        });

        const stepVel = computeWorldVelocityXZ(a.dyn.yaw, a.dyn.speed, a.dyn.lateralSpeed);
        a.x += stepVel.vx * dt;
        a.z += stepVel.vz * dt;

        // Physical player-to-AI contact separation & impact feedback
        const dxp = a.x - px;
        const dzp = a.z - pz;
        const dPlayer = Math.hypot(dxp, dzp);
        if (dPlayer > 0.01 && dPlayer < 1.55 && state === 'RACING') {
          const push = (1.55 - dPlayer) * 0.65;
          const nx = dxp / dPlayer;
          const nz = dzp / dPlayer;
          a.x += nx * push;
          a.z += nz * push;
          const relImpact = Math.abs(a.dyn.speed - pspeed) + 3.5;
          const colOutcome = evaluateVehicleCollision({
            impactSpeedMs: relImpact,
            vehicleKind: vehicleCfg.kind,
            massKg: vehicleCfg.massKg,
            targetKind: 'vehicle',
            surfaceId: surf.id,
          });
          if (colOutcome.severity !== 'none') {
            a.dyn.speed *= Math.max(0.45, colOutcome.speedRetention);
            a.dyn.instabilityTimer = Math.max(a.dyn.instabilityTimer, colOutcome.instabilitySec * 0.6);
            liveVehicleTransform.cameraShake = Math.max(
              liveVehicleTransform.cameraShake,
              colOutcome.shakeIntensity * 0.75
            );
            audioManager.playCollisionSeverity(colOutcome.severity, true);
            if (colOutcome.particleCount > 0) {
              emitVehicleParticles({
                x: (a.x + px) * 0.5,
                y: 0.55,
                z: (a.z + pz) * 0.5,
                kind: 'sparks',
                count: Math.min(8, colOutcome.particleCount),
              });
            }
          }
        }

        if (!Number.isFinite(a.x) || !Number.isFinite(a.z) || Math.abs(a.dyn.speed) < 0.7) {
          a.stuckTimer += dt;
          if (a.stuckTimer >= 2.2) {
            const nearIdx = findNearestWaypointIndex(track, a.x, a.z);
            const wp = track.waypoints[nearIdx];
            a.x = wp.recoveryX;
            a.z = wp.recoveryZ;
            a.dyn.yaw = wp.recoveryYaw;
            a.dyn.speed = 2.0;
            a.wpIdx = nearIdx;
            a.stuckTimer = 0;
            a.recoveryCount += 1;
          }
        } else {
          a.stuckTimer = 0;
        }

        const cp = track.checkpoints[a.nextCpIdx];
        if (cp && didCrossCheckpoint(a.prevX, a.prevZ, a.x, a.z, cp.x, cp.z, cp.radius)) {
          a.lastCpIdx = a.nextCpIdx;
          if (a.nextCpIdx === cpCount - 1) {
            if (a.lap >= def.lapCount) {
              a.finished = true;
              a.finishTimeMs = elapsedMs;
            } else {
              a.lap += 1;
              a.lastCpIdx = -1;
              a.nextCpIdx = 0;
            }
          } else {
            a.nextCpIdx += 1;
          }
        }
      }

      if (a.meshRef.current) {
        a.meshRef.current.position.set(a.x, 0.56, a.z);
        a.meshRef.current.rotation.y = a.dyn.yaw;
      }
      if (a.bodyTiltRef.current) {
        a.bodyTiltRef.current.rotation.z = a.dyn.leanAngle;
        a.bodyTiltRef.current.rotation.x = a.dyn.pitchAngle;
      }
      if (a.steerPivotRef.current) a.steerPivotRef.current.rotation.y = a.dyn.steerAngle;
      if (a.frontWheelRef.current) a.frontWheelRef.current.rotation.x = a.dyn.wheelSpin;
      if (a.rearWheelRef.current) a.rearWheelRef.current.rotation.x = a.dyn.wheelSpin;
      const m = liveVehicleMotionById[a.id];
      if (m) {
        m.speedMs = a.dyn.speed;
        m.maxSpeedMs = vehicleCfg.maxSpeedMs;
        m.steerAngle = a.dyn.steerAngle;
        m.leanAngle = a.dyn.leanAngle;
        m.throttleLoad = a.dyn.throttleLoad;
        m.weightTransfer = a.dyn.weightTransfer;
        m.isBraking = a.dyn.isBraking;
        m.instabilityTimer = a.dyn.instabilityTimer;
        m.disabledTimer = a.dyn.disabledTimer;
      }
    }

    // 3. Build standings snapshot
    const snaps: RaceParticipantSnapshot[] = [];
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const prog = computeTotalProgress(track, a.lap, a.lastCpIdx, a.nextCpIdx, a.x, a.z);
      snaps.push({
        id: a.id,
        name: a.name,
        isPlayer: false,
        accentColor: a.accentColor,
        x: a.x,
        z: a.z,
        yaw: a.dyn.yaw,
        speedMs: a.dyn.speed,
        lap: a.lap,
        lastCheckpointIndex: a.lastCpIdx,
        nextCheckpointIndex: a.nextCpIdx,
        segmentProgress: prog.segmentProgress,
        totalProgress: prog.totalProgress,
        rank: 1,
        finished: a.finished,
        finishTimeMs: a.finishTimeMs,
        wrongWay: false,
        stuckTimer: a.stuckTimer,
        recoveryCount: a.recoveryCount,
        aiTargetSpeedMs: a.aiCtrl.targetSpeedMs,
        aiSteerInput: a.aiCtrl.steerInput,
        aiState: a.finished ? 'finished' : a.stuckTimer > 1.0 ? 'recovering' : a.aiCtrl.aiState,
      });
    }

    const pProg = computeTotalProgress(track, p.lap, p.lastCpIdx, p.nextCpIdx, px, pz);
    snaps.push({
      id: 'player',
      name: 'You',
      isPlayer: true,
      accentColor: '#c83e37',
      x: px,
      z: pz,
      yaw: pyaw,
      speedMs: pspeed,
      lap: p.lap,
      lastCheckpointIndex: p.lastCpIdx,
      nextCheckpointIndex: p.nextCpIdx,
      segmentProgress: pProg.segmentProgress,
      totalProgress: pProg.totalProgress,
      rank: 1,
      finished: p.finished,
      finishTimeMs: p.finishTimeMs,
      bestLapMs: p.bestLapMs,
      wrongWay: p.wrongWay,
      stuckTimer: 0,
      recoveryCount: 0,
      aiTargetSpeedMs: 0,
      aiSteerInput: 0,
      aiState: p.finished ? 'finished' : 'racing',
    });

    computeRaceStandings(snaps);
    liveRaceRuntime.participants = snaps;

    const playerSnap = snaps.find((s) => s.isPlayer)!;

    let nearestDist = Infinity;
    let nearestSpeedKmh = 0;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const d = Math.hypot(a.x - px, a.z - pz);
      if (d < nearestDist) {
        nearestDist = d;
        nearestSpeedKmh = Math.abs(a.dyn.speed) * 3.6;
      }
    }
    audioManager.updateNearestRivalAudio(state === 'RACING', nearestDist, nearestSpeedKmh);

    // 4. Handle player race completion
    if (p.finished && state === 'RACING') {
      audioManager.updateNearestRivalAudio(false, 999, 0);
      audioManager.playRaceFinish(playerSnap.rank === 1);
      const rewardRes = useProgressionStore.getState().recordCompetitiveRaceResult({
        raceId: def.id,
        trackVersion: def.trackVersion,
        vehicleKind: def.vehicleKind,
        physicsVersion: def.physicsVersion,
        raceMode: def.raceMode,
        difficulty: store.selectedDifficulty,
        elapsedMs: p.finishTimeMs ?? elapsedMs,
        bestLapMs: p.bestLapMs,
        rank: playerSnap.rank,
        firstCompletionXp: def.rewards.firstCompletionXp,
        firstWinXp: def.rewards.firstWinXp,
        categoryCompletionXp: def.rewards.categoryCompletionXp,
        repeatCompletionXp: def.rewards.repeatCompletionXp,
        categoryAwardKey: def.rewards.categoryAwardKey,
        achievementId: def.rewards.achievementId,
      });

      store.finishRace({
        raceId: def.id,
        raceName: def.name,
        difficulty: store.selectedDifficulty,
        playerRank: playerSnap.rank,
        playerTimeMs: p.finishTimeMs ?? elapsedMs,
        bestLapMs: p.bestLapMs,
        isNewBest: rewardRes.isNewBest,
        previousBestMs: rewardRes.previousBestMs,
        xpEarned: rewardRes.xpEarned,
        rewardLabels: rewardRes.rewardLabels,
        newlyUnlockedRaces: rewardRes.newlyUnlockedRaces,
        clubRankTitle: rewardRes.clubRankTitle,
        standings: snaps,
        recordKey: rewardRes.recordKey,
      });
      return;
    }

    // 5. Throttled 5 Hz HUD snapshot sync
    hudSyncTimerRef.current += dt;
    if (hudSyncTimerRef.current >= 0.2) {
      hudSyncTimerRef.current = 0;
      store.syncHudSnapshot({
        elapsedMs,
        playerRank: playerSnap.rank,
        playerLap: playerSnap.lap,
        playerNextCheckpoint: p.nextCpIdx + 1,
        playerWrongWay: p.wrongWay,
        playerSlipstream: slipstream,
        missedCheckpointHint: p.missedCheckpointHint,
        participants: snaps,
      });
    }
  });

  useEffect(() => {
    if (!isVisible) {
      audioManager.updateNearestRivalAudio(false, 999, 0);
    }
    return () => {
      audioManager.updateNearestRivalAudio(false, 999, 0);
      timerRef.current.reset();
    };
  }, [isVisible]);

  const activeDef = activeRaceId ? COMPETITIVE_RACES.find((r) => r.id === activeRaceId) : null;
  const activeTrack = activeDef ? RACE_TRACKS[activeDef.trackId] : null;
  const cpIdx = Math.max(0, playerNextCpHud - 1);
  const currentCp = activeTrack ? activeTrack.checkpoints[cpIdx] : null;
  const nextPreviewCp =
    activeTrack && cpIdx + 1 < activeTrack.checkpoints.length
      ? activeTrack.checkpoints[cpIdx + 1]
      : null;
  const isFinalFinishCp =
    Boolean(currentCp?.isFinishLine) && activeDef ? playerLapHud >= activeDef.lapCount : false;

  const gateYaw = useMemo(() => {
    if (!currentCp) return 0;
    return Math.atan2(currentCp.dirX, currentCp.dirZ);
  }, [currentCp]);

  const showNightBeam = period === 'night' || Boolean(activeDef?.forceNightMode);

  if (!isVisible) return null;

  return (
    <group name="competitive-race-ai-world">
      {/* Visible 3D Active Checkpoint Gate / Finish Arch */}
      {currentCp && (raceState === 'COUNTDOWN' || raceState === 'RACING') && (
        <group position={[currentCp.x, 0, currentCp.z]} rotation={[0, gateYaw, 0]}>
          {/* Ground ring */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
            <ringGeometry args={[currentCp.radius * 0.55, currentCp.radius * 0.65, 32]} />
            <meshBasicMaterial
              color={isFinalFinishCp ? '#f59e0b' : '#22c55e'}
              transparent
              opacity={0.72}
              side={2}
            />
          </mesh>
          {/* Twin Pylons & Overhead Gate Beam */}
          <mesh position={[-4.5, 2.2, 0]}>
            <cylinderGeometry args={[0.16, 0.22, 4.4, 8]} />
            <meshStandardMaterial
              color={isFinalFinishCp ? '#f59e0b' : '#22c55e'}
              emissive={isFinalFinishCp ? '#d97706' : '#16a34a'}
              emissiveIntensity={0.9}
            />
          </mesh>
          <mesh position={[4.5, 2.2, 0]}>
            <cylinderGeometry args={[0.16, 0.22, 4.4, 8]} />
            <meshStandardMaterial
              color={isFinalFinishCp ? '#f59e0b' : '#22c55e'}
              emissive={isFinalFinishCp ? '#d97706' : '#16a34a'}
              emissiveIntensity={0.9}
            />
          </mesh>
          <mesh position={[0, 4.3, 0]}>
            <boxGeometry args={[9.4, 0.55, 0.35]} />
            <meshStandardMaterial
              color={isFinalFinishCp ? '#18181b' : '#14532d'}
              emissive={isFinalFinishCp ? '#b45309' : '#15803d'}
              emissiveIntensity={0.65}
            />
          </mesh>
        </group>
      )}

      {/* Next-Checkpoint Look-Ahead Guide Marker */}
      {nextPreviewCp && (raceState === 'COUNTDOWN' || raceState === 'RACING') && (
        <mesh position={[nextPreviewCp.x, 3.0, nextPreviewCp.z]}>
          <octahedronGeometry args={[0.65, 0]} />
          <meshStandardMaterial color="#f59e0b" emissive="#d97706" emissiveIntensity={0.9} transparent opacity={0.7} />
        </mesh>
      )}

      {/* 3 AI Opponent Motorcycles (real GLB bikes + seated riders) */}
      {(activeDef?.opponentIds ?? ['aarav', 'riya', 'vikram']).map((riderId, i) => {
        const rider = RING_SOCIETY_RIDERS[riderId];
        const isSportRace =
          activeRaceId === 'race_highway_sprint' ||
          activeRaceId === 'race_midnight_odyssey' ||
          activeRaceId === 'race_odyssey_gp';
        const bikeAssetId =
          isSportRace || i === 1 ? 'vehicle.motorcycle.sports_bike' : 'vehicle.motorcycle.gec_rider';
        const bikeAsset = getCampusAsset(bikeAssetId);
        const bikeGlbUrl = bikeAsset?.optimizedUrl ?? bikeAsset?.modelUrl;
        const motoFallback = (
          <MotorcycleMesh
            accentColor={rider.accentColor}
            isDriven={false}
            wheelRadius={0.33}
            frontWheelRef={fwRefs[i]}
            rearWheelRef={rwRefs[i]}
            steerPivotRef={steerRefs[i]}
            tiltGroupRef={tiltRefs[i]}
          />
        );
        return (
          <group key={`ai_${riderId}_${i}`} ref={meshRefs[i]} position={[0, -50, 0]}>
            {useHighDetailVehicleGlb && bikeGlbUrl ? (
              <MotorcycleGltfView
                url={bikeGlbUrl}
                fallback={motoFallback}
                tiltGroupRef={tiltRefs[i]}
                steerPivotRef={steerRefs[i]}
                frontWheelRef={fwRefs[i]}
                rearWheelRef={rwRefs[i]}
                isDriven={false}
                animateWheels
                showRider
                lightweightRider
                riderAccentColor={rider.accentColor}
                scale={bikeAsset!.transform.scale?.[0] ?? 0.94}
                yOffset={bikeAsset!.transform.position[1]}
                vehicleInstanceId={`ai_${riderId}_${i}`}
              />
            ) : (
              motoFallback
            )}
            {showNightBeam && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.48, 5.2]}>
                <coneGeometry args={[2.2, 8.5, 10, 1, true]} />
                <meshBasicMaterial color="#fff3c4" transparent opacity={0.14} depthWrite={false} side={2} />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
};
