import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { livePlayerTransform, useGameStore } from '../state/gameStore';
import { audioManager } from '../audio/audioManager';
import { AudioZoneId, selectAudioZone } from '../audio/spatialAudio';
import { INTERIOR_BUILDINGS, resolvePlayerInterior } from './interiorLayouts';
import { InteriorBuildingId } from './interiorTypes';

/**
 * Spatial interior loader & zone/floor tracker.
 * Runs a lightweight check every 0.15s against livePlayerTransform (zero per-frame React updates).
 */
export const InteriorManager: React.FC = () => {
  const timerRef = useRef(0);
  const lastBuildingId = useRef<InteriorBuildingId | null>(null);
  const lastFloor = useRef<0 | 1>(0);
  const lastRoomName = useRef<string | null>(null);
  const lastZoneId = useRef<AudioZoneId>('main_gate');
  const lastPeriod = useRef<string>('');
  const lastWeather = useRef<string>('');
  const lastLoadedRef = useRef<Record<InteriorBuildingId, boolean>>({
    admin_block: true,
    boys_hostel_1: false,
    library: false,
    canteen: false,
  });

  const setCurrentInterior = useGameStore((s) => s.setCurrentInterior);
  const setLoadedInteriors = useGameStore((s) => s.setLoadedInteriors);

  useFrame((_, delta) => {
    timerRef.current += delta;
    if (timerRef.current < 0.15) return;
    timerRef.current = 0;

    const { x, y, z } = livePlayerTransform;

    // 1. Update proximity-based interior detail loading
    let loadedChanged = false;
    const nextLoaded: Record<InteriorBuildingId, boolean> = { ...lastLoadedRef.current };

    for (const b of INTERIOR_BUILDINGS) {
      const dist = Math.hypot(x - b.center[0], z - b.center[1]);
      const shouldLoad = dist <= b.activationRadius;
      if (nextLoaded[b.id] !== shouldLoad) {
        nextLoaded[b.id] = shouldLoad;
        loadedChanged = true;
      }
    }

    if (loadedChanged) {
      lastLoadedRef.current = nextLoaded;
      setLoadedInteriors(nextLoaded);
    }

    // 2. Track exact building, floor, and room for HUD, camera, lighting, audio & map
    const resolved = resolvePlayerInterior(x, y, z);
    const bId = resolved.building?.id ?? null;
    const roomName = resolved.room?.name ?? null;

    const gs = useGameStore.getState();
    const zoneId = selectAudioZone({ x, z, buildingId: bId, roomName });
    const period = gs.clockDisplay.period;
    const weather = gs.weatherMode;

    if (
      zoneId !== lastZoneId.current ||
      period !== lastPeriod.current ||
      weather !== lastWeather.current
    ) {
      lastZoneId.current = zoneId;
      lastPeriod.current = period;
      lastWeather.current = weather;
      audioManager.setEnvironmentContext({ zoneId, period, weather });
    }

    if (
      bId !== lastBuildingId.current ||
      resolved.floor !== lastFloor.current ||
      roomName !== lastRoomName.current
    ) {
      lastBuildingId.current = bId;
      lastFloor.current = resolved.floor;
      lastRoomName.current = roomName;

      setCurrentInterior({
        buildingId: bId,
        buildingName: resolved.building?.name ?? null,
        roomName,
        floor: resolved.floor,
      });
    }
  });

  return null;
};
