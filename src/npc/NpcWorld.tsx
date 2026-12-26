import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../state/gameStore';
import { formatCampusTime, liveCampusClock } from '../simulation/campusClock';
import { CAMPUS_NPCS } from './npcRegistry';
import { NpcController } from './NpcController';

/**
 * Advances the in-game simulation clock while playing (freezes when paused)
 * and renders all active campus NPCs.
 */
export const NpcWorld: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const setClockDisplay = useGameStore((s) => s.setClockDisplay);
  const lastMinuteRef = useRef(-1);
  const uiThrottleRef = useRef(0);

  useFrame((_, delta) => {
    if (phase !== 'playing') return;
    const dt = Math.min(delta, 0.05);
    // Simulation time advances at full accuracy every frame (1x = 0.5 game min / real sec)
    liveCampusClock.totalMinutes =
      (liveCampusClock.totalMinutes + dt * 0.5 * liveCampusClock.timeScale) % 1440;

    // Throttle React HUD clock presentation updates to >= 250ms (prevents 51/s re-renders at 60x)
    uiThrottleRef.current += dt;
    if (uiThrottleRef.current < 0.25) return;

    const wholeMinute = Math.floor(liveCampusClock.totalMinutes);
    if (wholeMinute !== lastMinuteRef.current) {
      lastMinuteRef.current = wholeMinute;
      uiThrottleRef.current = 0;
      setClockDisplay(formatCampusTime(liveCampusClock.totalMinutes));
    }
  });

  return (
    <group name="campus-npcs">
      {CAMPUS_NPCS.map((npc) => (
        <NpcController key={npc.id} config={npc} />
      ))}
    </group>
  );
};
