import React, { useEffect, useState } from 'react';
import { Physics } from '@react-three/rapier';
import { useGameStore } from '../state/gameStore';

// Collision groups reserved for future vehicles, NPCs, and interactive props
export const COLLISION_GROUPS = {
  GROUND: 0x0001,
  BUILDING: 0x0002,
  PLAYER: 0x0004,
  PROP: 0x0008,
  VEHICLE: 0x0010,
  NPC: 0x0020,
} as const;

interface PhysicsWorldProps {
  children: React.ReactNode;
}

export const PhysicsWorld: React.FC<PhysicsWorldProps> = ({ children }) => {
  const phase = useGameStore((s) => s.phase);
  const paused = phase !== 'playing';
  const [debugColliders, setDebugColliders] = useState(false);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let unsub: (() => void) | undefined;
    import('../dev/devDebugStore').then(({ useDevDebugStore }) => {
      setDebugColliders(useDevDebugStore.getState().showPhysicsColliders);
      unsub = useDevDebugStore.subscribe((s) => {
        setDebugColliders(s.showPhysicsColliders);
      });
    });
    return () => unsub?.();
  }, []);

  return (
    <Physics
      gravity={[0, -24, 0]}
      paused={paused}
      timeStep="vary"
      debug={import.meta.env.DEV ? debugColliders : false}
    >
      {children}
    </Physics>
  );
};
