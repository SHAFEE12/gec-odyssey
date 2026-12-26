import React from 'react';
import { PARKED_VEHICLES } from './vehicleRegistry';
import { VehicleController } from './VehicleController';

export const VehicleWorld: React.FC = () => {
  return (
    <group name="campus-vehicles">
      {PARKED_VEHICLES.map((spec) => (
        <VehicleController key={spec.instanceId} spec={spec} />
      ))}
    </group>
  );
};
