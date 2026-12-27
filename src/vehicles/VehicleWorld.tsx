import React from 'react';
import { useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { PARKED_VEHICLES } from './vehicleRegistry';
import { VehicleController } from './VehicleController';
import { TrafficWorld } from './TrafficWorld';
import { SharedVehicleWorld } from './SharedVehicleWorld';
import { SharedTrafficWorld } from './SharedTrafficWorld';

export const VehicleWorld: React.FC = () => {
  const mode = useMultiplayerStore((s) => s.mode);

  if (mode === 'multiplayer') {
    return (
      <group name="campus-vehicles-shared">
        <SharedVehicleWorld />
        <SharedTrafficWorld />
      </group>
    );
  }

  return (
    <group name="campus-vehicles">
      {PARKED_VEHICLES.map((spec) => (
        <VehicleController key={spec.instanceId} spec={spec} />
      ))}
      <TrafficWorld />
    </group>
  );
};
