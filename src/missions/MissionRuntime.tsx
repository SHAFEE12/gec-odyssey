import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { gameEvents } from '../events/gameEvents';
import { livePlayerTransform, useGameStore } from '../state/gameStore';
import { resolvePlayerInterior } from '../interiors/interiorLayouts';
import { CAMPUS_RACES, EXPLORATION_LANDMARKS } from './missionData';
import { useProgressionStore } from './progressionStore';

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
  const countdownAccumRef = useRef(0);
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

      const interior = resolvePlayerInterior(x, y, z);
      const roomId = interior.room?.id ?? null;
      if (roomId && roomId !== lastRoomRef.current) {
        lastRoomRef.current = roomId;
        gameEvents.emit('ROOM_ENTERED', roomId);
      } else if (!roomId) {
        lastRoomRef.current = null;
      }
    }

    // 2. Race countdown, timer & sequential checkpoint detection
    const race = useProgressionStore.getState().activeRace;
    if (race) {
      const def = CAMPUS_RACES.find((r) => r.id === race.raceId);
      if (def) {
        if (race.phase === 'countdown') {
          countdownAccumRef.current += dt;
          if (countdownAccumRef.current >= 1.0) {
            countdownAccumRef.current = 0;
            if (race.countdownSec <= 1) {
              beginRaceTimer();
            } else {
              tickRaceCountdown(race.countdownSec - 1);
            }
          }
        } else {
          updateRaceElapsed(race.elapsedMs + dt * 1000);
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
      {/* Start Line Ring for Ring Road Time Trial when no race is active */}
      {!activeRace && (
        <mesh position={[startRace.startPos[0], 1.2, startRace.startPos[2]]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[3.2, 0.14, 8, 24]} />
          <meshStandardMaterial color="#f59e0b" emissive="#d97706" emissiveIntensity={1.1} />
        </mesh>
      )}

      {/* Active Sequential Checkpoint Ring */}
      {activeCp && (
        <mesh ref={ringRef} position={[activeCp.x, 1.8, activeCp.z]}>
          <torusGeometry args={[3.8, 0.22, 8, 24]} />
          <meshStandardMaterial color="#22c55e" emissive="#16a34a" emissiveIntensity={1.4} />
        </mesh>
      )}
    </group>
  );
};
