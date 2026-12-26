import React from 'react';
import { useGameStore } from '../state/gameStore';

/**
 * Lightweight interior lighting: activates a tiny budget of local pointLights
 * ONLY when the player is physically inside the corresponding building.
 * Emissive ceiling tube panels provide base indoor brightness at zero dynamic light cost.
 */
export const InteriorLighting: React.FC = () => {
  const activeBuildingId = useGameStore((s) => s.currentInterior.buildingId);
  const floor = useGameStore((s) => s.currentInterior.floor);

  if (!activeBuildingId) return null;

  if (activeBuildingId === 'admin_block') {
    const y = floor === 1 ? 7.6 : 3.4;
    return (
      <group>
        <pointLight position={[0, y, 40]} intensity={10} distance={18} decay={2} color="#fff5e4" />
        <pointLight position={[-18, y, 40.5]} intensity={8} distance={18} decay={2} color="#fff5e4" />
        <pointLight position={[18, y, 40.5]} intensity={8} distance={18} decay={2} color="#fff5e4" />
      </group>
    );
  }

  if (activeBuildingId === 'boys_hostel_1') {
    return (
      <pointLight position={[55, 3.3, -16]} intensity={9} distance={14} decay={2} color="#fff2d8" />
    );
  }

  if (activeBuildingId === 'library') {
    return (
      <group>
        <pointLight position={[-20, 3.5, -78]} intensity={10} distance={18} decay={2} color="#fff5e4" />
        <pointLight position={[-8, 3.5, -78]} intensity={10} distance={18} decay={2} color="#fff5e4" />
      </group>
    );
  }

  if (activeBuildingId === 'canteen') {
    return (
      <pointLight position={[55.5, 3.5, 28]} intensity={10} distance={16} decay={2} color="#fff0d0" />
    );
  }

  return null;
};
