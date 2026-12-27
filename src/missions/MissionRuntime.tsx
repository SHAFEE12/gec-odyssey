import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { gameEvents } from '../events/gameEvents';
import { livePlayerTransform, useGameStore } from '../state/gameStore';
import { resolvePlayerInterior } from '../interiors/interiorLayouts';
import { CAMPUS_RACES, EXPLORATION_LANDMARKS } from './missionData';
import { EXTERNAL_LOCATIONS } from '../world/externalRoadNetwork';
import { useProgressionStore } from './progressionStore';
import { MonotonicRaceTimer } from './raceTimer';

/**
 * Event-driven mission runtime:
 * - Emits LANDMARK_DISCOVERED & ROOM_ENTERED at 4 Hz (never every frame).
 * - Renders reusable checkpoint ring geometry for the Ring Road Time Trial.
 * - Advances race countdown/timer and validates sequential checkpoint hits.
 */
export const MissionRuntime: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const activeRace = useProgressionStore((s) => s.activeRace);
  const tickRaceCountdown = useProgressionStore((s) => s.tickRaceCountdown);
  const beginRaceTimer = useProgressionStore((s) => s.beginRaceTimer);
  const updateRaceElapsed = useProgressionStore((s) => s.updateRaceElapsed);
  const advanceRaceCheckpoint = useProgressionStore((s) => s.advanceRaceCheckpoint);

  const pollTimerRef = useRef(0);
  const lastRoomRef = useRef<string | null>(null);
  const raceTimerRef = useRef(new MonotonicRaceTimer());
  const prevRacePosRef = useRef<{ x: number; z: number } | null>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const toast = useProgressionStore((s) => s.toast);
  const clearToast = useProgressionStore((s) => s.clearToast);

  function distToSegmentSq(
    px: number,
    pz: number,
    ax: number,
    az: number,
    bx: number,
    bz: number
  ): number {
    const abx = bx - ax;
    const abz = bz - az;
    const apx = px - ax;
    const apz = pz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-6) return apx * apx + apz * apz;
    const t = Math.max(0, Math.min(1, (apx * abx + apz * abz) / lenSq));
    const cx = ax + abx * t;
    const cz = az + abz * t;
    return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
  }

  useEffect(() => {
    raceTimerRef.current.setPaused(phase !== 'playing');
  }, [phase]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => clearToast(), 4200);
    return () => window.clearTimeout(t);
  }, [toast, clearToast]);

  useFrame(({ clock }, delta) => {
    if (phase !== 'playing') return;
    const dt = Math.min(delta, 0.05);

    const { x, y, z } = livePlayerTransform;

    // 1. Poll landmarks & indoor room transitions at 4 Hz
    pollTimerRef.current += dt;
    if (pollTimerRef.current >= 0.25) {
      pollTimerRef.current = 0;

      const discovered = useProgressionStore.getState().discoveredLandmarks;
      for (const lm of EXPLORATION_LANDMARKS) {
        if (discovered.includes(lm.id)) continue;
        const dx = x - lm.x;
        const dz = z - lm.z;
        if (dx * dx + dz * dz <= lm.radius * lm.radius) {
          gameEvents.emit('LANDMARK_DISCOVERED', lm.id);
        }
      }

      const extDiscovered = useProgressionStore.getState().discoveredExternalLocations;
      for (const loc of EXTERNAL_LOCATIONS) {
        if (extDiscovered.includes(loc.id)) continue;
        const dx = x - loc.x;
        const dz = z - loc.z;
        if (dx * dx + dz * dz <= loc.radius * loc.radius) {
          useProgressionStore.getState().discoverExternalLocation(loc.id, loc.name);
        }
      }

      const interior = resolvePlayerInterior(x, y, z);
      const roomId = interior.room?.id ?? null;
      if (roomId && roomId !== lastRoomRef.current) {
        lastRoomRef.current = roomId;
        gameEvents.emit('ROOM_ENTERED', roomId);
      } else if (!roomId) {
        lastRoomRef.current = null;
      }
    }

    // 2. Monotonic, frame-rate-independent race countdown, timer & sequential checkpoint detection
    const race = useProgressionStore.getState().activeRace;
    const timerResult = raceTimerRef.current.sync(race, true);
    if (race) {
      const def = CAMPUS_RACES.find((r) => r.id === race.raceId);
      if (def) {
        if (timerResult.action === 'countdown') {
          if (timerResult.countdownSec !== race.countdownSec) {
            tickRaceCountdown(timerResult.countdownSec);
          }
        } else if (timerResult.action === 'begin_racing' || timerResult.action === 'racing') {
          if (timerResult.action === 'begin_racing') {
            beginRaceTimer();
          }
          updateRaceElapsed(timerResult.elapsedMs);
          const cp = def.checkpoints[race.checkpointIndex];
          if (cp) {
            const prev = prevRacePosRef.current ?? { x, z };
            const dSq = distToSegmentSq(cp.x, cp.z, prev.x, prev.z, x, z);
            if (dSq <= cp.radius * cp.radius) {
              advanceRaceCheckpoint();
            }
          }
          prevRacePosRef.current = { x, z };
        }
      }
    } else {
      prevRacePosRef.current = null;
    }

    // Subtle rotation on active checkpoint torus
    if (ringRef.current) {
      ringRef.current.rotation.y = clock.elapsedTime * 1.6;
    }
  });

  const raceDef = activeRace ? CAMPUS_RACES.find((r) => r.id === activeRace.raceId) : null;
  const activeCp = activeRace && raceDef ? raceDef.checkpoints[activeRace.checkpointIndex] : null;
  const startRace = CAMPUS_RACES[0];

  return (
    <group name="mission-runtime-markers">
      {/* Subtle holographic ground marker for Ring Road Time Trial start */}
      {!activeRace && (
        <group position={[startRace.startPos[0], 0.055, startRace.startPos[2]]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.1, 2.32, 36]} />
            <meshBasicMaterial color="#f59e0b" transparent opacity={0.72} side={2} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
            <ringGeometry args={[1.4, 1.5, 36]} />
            <meshBasicMaterial color="#fbbf24" transparent opacity={0.35} side={2} />
          </mesh>
        </group>
      )}

      {/* Active Sequential Checkpoint Gate Ring */}
      {activeCp && (
        <mesh ref={ringRef} position={[activeCp.x, 1.7, activeCp.z]}>
          <torusGeometry args={[3.5, 0.11, 8, 32]} />
          <meshStandardMaterial color="#22c55e" emissive="#16a34a" emissiveIntensity={1.5} transparent opacity={0.85} />
        </mesh>
      )}
    </group>
  );
};
