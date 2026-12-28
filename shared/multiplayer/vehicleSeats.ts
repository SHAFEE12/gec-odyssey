import { VehicleKind } from '../../src/vehicles/vehicleTypes';
import { VehicleSeatRole } from './types';

export interface VehicleSeatAnchor {
  role: VehicleSeatRole;
  label: string;
  offset: [number, number, number];
  poseMode: 'ride_bike' | 'ride_moto' | 'ride_moto_pillion' | 'sit';
}

const BICYCLE_SEATS: readonly VehicleSeatAnchor[] = [
  { role: 'driver', label: 'Rider', offset: [0, -0.51, -0.18], poseMode: 'ride_bike' },
];

const MOTORCYCLE_SEATS: readonly VehicleSeatAnchor[] = [
  { role: 'driver', label: 'Driver', offset: [0, 0.26, -0.35], poseMode: 'ride_moto' },
  { role: 'pillion', label: 'Pillion Passenger', offset: [0, 0.34, -0.68], poseMode: 'ride_moto_pillion' },
];

const SPORTS_MOTORCYCLE_SEATS: readonly VehicleSeatAnchor[] = [
  { role: 'driver', label: 'Driver', offset: [0, 0.26, -0.35], poseMode: 'ride_moto' },
  { role: 'pillion', label: 'Pillion Passenger', offset: [0, 0.38, -0.63], poseMode: 'ride_moto_pillion' },
];

const SPORTS_CAR_SEATS: readonly VehicleSeatAnchor[] = [
  { role: 'driver', label: 'Driver', offset: [0.34, -0.29, 0.35], poseMode: 'sit' },
  { role: 'passenger_1', label: 'Front Passenger', offset: [-0.34, -0.29, 0.35], poseMode: 'sit' },
];

const SUV_CAR_SEATS: readonly VehicleSeatAnchor[] = [
  { role: 'driver', label: 'Driver', offset: [0.42, -0.04, -0.05], poseMode: 'sit' },
  { role: 'passenger_1', label: 'Front Passenger', offset: [-0.42, -0.04, -0.05], poseMode: 'sit' },
  { role: 'passenger_2', label: 'Rear Left', offset: [0.38, -0.04, -0.78], poseMode: 'sit' },
  { role: 'passenger_3', label: 'Rear Right', offset: [-0.38, -0.04, -0.78], poseMode: 'sit' },
];

export function getVehicleSeatAnchors(
  kind: VehicleKind,
  configId: string,
  assetId?: string
): readonly VehicleSeatAnchor[] {
  if (kind === 'bicycle') return BICYCLE_SEATS;
  if (kind === 'motorcycle') {
    return assetId?.includes('sports_bike') ? SPORTS_MOTORCYCLE_SEATS : MOTORCYCLE_SEATS;
  }
  if (configId === 'gec_hatch' || assetId?.includes('jeep_wrangler')) {
    return SUV_CAR_SEATS;
  }
  return SPORTS_CAR_SEATS;
}

export function getVehicleSeatAnchor(
  kind: VehicleKind,
  configId: string,
  role: VehicleSeatRole,
  assetId?: string
): VehicleSeatAnchor | undefined {
  return getVehicleSeatAnchors(kind, configId, assetId).find((s) => s.role === role);
}
