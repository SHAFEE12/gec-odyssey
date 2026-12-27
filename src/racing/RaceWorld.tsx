import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveVehicleTransform, useGameStore } from '../state/gameStore';
import { audioManager } from '../audio/audioManager';
import { useProgressionStore } from '../missions/progressionStore';
import { MonotonicRaceTimer } from '../missions/raceTimer';
import { VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';
import { createEffectiveSurface, resolveCampusSurfaceInto } from '../vehicles/surfacePhysics';
import {
  createVehicleDynamicState,
  stepVehicleDynamics,
  VehicleDynamicState,
} from '../vehicles/vehicleDynamics';
import {
  AiControlOutput,
  computeAiControl,
  computeRaceStandings,
  computeTotalProgress,
  detectWrongWay,
  didCrossCheckpoint,
  findNearestWaypointIndex,
} from './raceAi';
import { AI_OPPONENT_PRESETS, COMPETITIVE_RACES, DIFFICULTY_PROFILES, RACE_TRACKS } from './raceTracks';
import { liveRaceRuntime, useRaceStore } from './raceStore';
import { RaceParticipantSnapshot } from './raceTypes';

interface AiAgentRuntime {
  id: string;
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
  aiCtrl: AiControlOutput;
  meshRef: React.RefObject<THREE.Group>;
  bodyTiltRef: React.RefObject<THREE.Group>;
  frontWheelRef: React.RefObject<THREE.Group>;
  rearWheelRef: React.RefObject<THREE.Group>;
}

/**
 * Temporary competitive racing runtime with 3 deterministic AI opponents.
 * Mounts zero permanent meshes/vehicles when no race is active.
 * AI opponents run through the EXACT SAME `stepVehicleDynamics` + `resolveCampusSurfaceInto`
 * as the player vehicle — no spline teleporting, no rubber-banding, no duplicate audio nodes.
 */
export const RaceWorld: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const raceState = useRaceStore((s) => s.raceState);
  const activeRaceId = useRaceStore((s) => s.activeRaceId);

  const isVisible =
    raceState === 'PREPARING' ||
    raceState === 'COUNTDOWN' ||
    raceState === 'RACING' ||
    raceState === 'FINISHED';

  // Reusable refs for the 3 temporary AI motorcycles
  const meshRefs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const tiltRefs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const fwRefs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const rwRefs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)];

  const agentsRef = useRef<AiAgentRuntime[]>([]);
  const playerTrackRef = useRef({
    prevX: 0,
    prevZ: 0,
    lap: 1,
    lastCpIdx: -1,
    nextCpIdx: 0,
    wrongWay: false,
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
  const snapshotsRef = useRef<RaceParticipantSnapshot[]>([]);
  const lastPrepIdRef = useRef<string | null>(null);

  // Freeze race clock immediately on pause/tab backgrounding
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

    const agents: AiAgentRuntime[] = [];
    for (let i = 0; i < def.opponentCount; i++) {
      const preset = AI_OPPONENT_PRESETS[i];
      const slot = track.startingGrid[i % track.startingGrid.length];
      agents.push({
        id: preset.id,
        name: preset.name,
        accentColor: preset.accentColor,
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
        frontWheelRef: fwRefs[i],
        rearWheelRef: rwRefs[i],
      });
    }

    const pSlot = track.startingGrid[Math.min(3, track.startingGrid.length - 1)];
    playerTrackRef.current = {
      prevX: pSlot.x,
      prevZ: pSlot.z,
      lap: 1,
      lastCpIdx: -1,
      nextCpIdx: 0,
      wrongWay: false,
      finished: false,
      finishTimeMs: null,
    };

    agentsRef.current = agents;
    timerRef.current.reset();
    hudSyncTimerRef.current = 0;
    lastPrepIdRef.current = activeRaceId;

    // Immediately transition PREPARING -> COUNTDOWN once grid state is initialized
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
    const vehicleCfg = VEHICLE_CONFIGS.gec_rider_150;
    const diffCfg = DIFFICULTY_PROFILES[store.selectedDifficulty];
    const weather = useGameStore.getState().weatherMode;
    const cpCount = track.checkpoints.length;

    // Advance monotonic race timer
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
      // Keep AI meshes placed cleanly on starting grid during countdown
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

    // 1. Update player swept checkpoint, lap & wrong-way tracking
    const p = playerTrackRef.current;
    const px = liveVehicleTransform.x;
    const pz = liveVehicleTransform.z;
    const pyaw = liveVehicleTransform.yaw;
    const pspeed = liveVehicleTransform.speedMs;

    if (!p.finished && state === 'RACING') {
      // Handle multiple crossings in a single frame if ever needed
      let guard = 0;
      while (guard < 3 && !p.finished) {
        guard += 1;
        const cp = track.checkpoints[p.nextCpIdx];
        if (!cp || !didCrossCheckpoint(p.prevX, p.prevZ, px, pz, cp.x, cp.z, cp.radius)) {
          break;
        }
        p.lastCpIdx = p.nextCpIdx;
        if (p.nextCpIdx === cpCount - 1) {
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
      p.prevX = px;
      p.prevZ = pz;
    }

    // 2. Step AI opponents using the EXACT same vehicleDynamics + surfacePhysics
    const agents = agentsRef.current;
    const neighbors = neighborScratchRef.current;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      a.prevX = a.x;
      a.prevZ = a.z;

      if (a.finished) {
        // Gentle coast to stop after finish line
        const surf = resolveCampusSurfaceInto(a.x, a.z, weather, surfScratchRef.current);
        stepVehicleDynamics(vehicleCfg, a.dyn, {
          forward: false,
          backward: false,
          handbrake: true,
          steerInput: 0,
          dt,
          surface: surf,
        });
        a.x += Math.sin(a.dyn.yaw) * a.dyn.speed * dt;
        a.z += Math.cos(a.dyn.yaw) * a.dyn.speed * dt;
      } else {
        // Build neighbor list (player + other AI) without heap allocations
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

        computeAiControl({
          track,
          difficulty: diffCfg,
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

        a.x += Math.sin(a.dyn.yaw) * a.dyn.speed * dt;
        a.z += Math.cos(a.dyn.yaw) * a.dyn.speed * dt;

        // Sanity/stuck recovery back to nearest track waypoint (never teleports ahead)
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

        // AI swept checkpoint & lap detection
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

      // Sync AI mesh transforms (zero extra shadow casters on distant opponents)
      if (a.meshRef.current) {
        a.meshRef.current.position.set(a.x, 0.56, a.z);
        a.meshRef.current.rotation.y = a.dyn.yaw;
      }
      if (a.bodyTiltRef.current) {
        a.bodyTiltRef.current.rotation.z = a.dyn.leanAngle;
        a.bodyTiltRef.current.rotation.x = a.dyn.pitchAngle;
      }
      if (a.frontWheelRef.current) a.frontWheelRef.current.rotation.x = a.dyn.wheelSpin;
      if (a.rearWheelRef.current) a.rearWheelRef.current.rotation.x = a.dyn.wheelSpin;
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

    // Single bounded spatial pass-by audio for the closest AI opponent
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
        isNewBest: rewardRes.isNewBest,
        previousBestMs: rewardRes.previousBestMs,
        xpEarned: rewardRes.xpEarned,
        rewardLabels: rewardRes.rewardLabels,
        standings: snaps,
        recordKey: rewardRes.recordKey,
      });
      return;
    }

    // 5. Throttled 5 Hz HUD snapshot sync (zero per-frame React state updates)
    hudSyncTimerRef.current += dt;
    if (hudSyncTimerRef.current >= 0.2) {
      hudSyncTimerRef.current = 0;
      store.syncHudSnapshot({
        elapsedMs,
        playerRank: playerSnap.rank,
        playerLap: playerSnap.lap,
        playerNextCheckpoint: p.nextCpIdx + 1,
        playerWrongWay: p.wrongWay,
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

  if (!isVisible) return null;

  return (
    <group name="competitive-race-ai-world">
      {AI_OPPONENT_PRESETS.map((preset, i) => (
        <group key={preset.id} ref={meshRefs[i]} position={[0, -50, 0]}>
          <group ref={tiltRefs[i]} position={[0, -0.56, 0]}>
            {/* Lightweight shared-silhouette opponent motorcycle (low draw overhead) */}
            <group ref={rwRefs[i]} position={[0, 0.33, -0.68]}>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.33, 0.33, 0.14, 12]} />
                <meshStandardMaterial color="#1f2328" roughness={0.85} />
              </mesh>
            </group>
            <group ref={fwRefs[i]} position={[0, 0.33, 0.68]}>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.33, 0.33, 0.12, 12]} />
                <meshStandardMaterial color="#1f2328" roughness={0.85} />
              </mesh>
            </group>
            <mesh position={[0, 0.42, -0.02]}>
              <boxGeometry args={[0.28, 0.34, 0.76]} />
              <meshStandardMaterial color="#2d3238" roughness={0.55} />
            </mesh>
            <mesh position={[0, 0.74, 0.12]}>
              <boxGeometry args={[0.34, 0.26, 0.56]} />
              <meshStandardMaterial color={preset.accentColor} metalness={0.35} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0.64, -0.34]}>
              <boxGeometry args={[0.28, 0.14, 0.62]} />
              <meshStandardMaterial color="#1d2024" roughness={0.85} />
            </mesh>
            <mesh position={[0, 0.62, -0.89]}>
              <boxGeometry args={[0.16, 0.08, 0.04]} />
              <meshStandardMaterial color="#ff3b30" emissive="#d92118" emissiveIntensity={0.9} />
            </mesh>
            {/* Opponent Rider + Colored Helmet */}
            <mesh position={[0, 1.02, -0.14]} rotation={[0.28, 0, 0]}>
              <boxGeometry args={[0.36, 0.5, 0.22]} />
              <meshStandardMaterial color={preset.accentColor} roughness={0.75} />
            </mesh>
            <mesh position={[0, 1.42, -0.04]}>
              <sphereGeometry args={[0.17, 10, 10]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.25} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
};
