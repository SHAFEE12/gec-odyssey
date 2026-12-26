import { ParkedVehicleSpec, VehicleConfig } from './vehicleTypes';

export const VEHICLE_CONFIGS: Record<string, VehicleConfig> = {
  gec_rider_150: {
    id: 'gec_rider_150',
    assetId: 'vehicle.motorcycle.gec_rider',
    name: 'GEC-Rider 150',
    kind: 'motorcycle',
    maxSpeedMs: 18.5, // ≈ 66.6 km/h
    maxReverseMs: 3.4,
    acceleration: 12.5,
    brakeForce: 18.0,
    strongBrakeForce: 30.0,
    coastDrag: 4.5,
    steerRate: 2.3,
    maxLeanRad: 0.34,
    wheelRadius: 0.33,
    halfExtents: [0.36, 0.56, 0.96],
    riderSeatOffset: [0, 0.58, -0.08],
  },
  gec_cycle: {
    id: 'gec_cycle',
    assetId: 'vehicle.bicycle.gec_cycle',
    name: 'GEC-Cycle',
    kind: 'bicycle',
    maxSpeedMs: 7.0, // ≈ 25.2 km/h
    maxReverseMs: 1.5,
    acceleration: 5.8,
    brakeForce: 10.5,
    strongBrakeForce: 16.0,
    coastDrag: 2.2,
    steerRate: 2.6,
    maxLeanRad: 0.24,
    wheelRadius: 0.34,
    halfExtents: [0.28, 0.56, 0.88],
    riderSeatOffset: [0, 0.62, -0.06],
  },
  gec_hatch: {
    id: 'gec_hatch',
    assetId: 'vehicle.car.gec_hatch',
    name: 'GEC-Hatch Compact',
    kind: 'car',
    maxSpeedMs: 21.0, // ≈ 75.6 km/h
    maxReverseMs: 6.0, // ≈ 21.6 km/h
    acceleration: 9.5,
    brakeForce: 16.0,
    strongBrakeForce: 26.0,
    coastDrag: 3.6,
    steerRate: 1.65,
    maxLeanRad: 0.0, // 4-wheel car stays flat (subtle suspension roll only)
    wheelRadius: 0.34,
    halfExtents: [0.92, 0.72, 1.95],
    riderSeatOffset: [-0.42, 0.55, 0.1],
  },
};

/**
 * Designated campus parking spaces — kept well clear of building doorways,
 * staircases, and main pedestrian walkways.
 */
export const PARKED_VEHICLES: ParkedVehicleSpec[] = [
  // Motorcycles
  {
    instanceId: 'moto_gate_1',
    configId: 'gec_rider_150',
    label: 'GEC-Rider 150 (Main Gate)',
    spawnPos: [-4.8, 0.72, 60.0],
    spawnYaw: Math.PI,
    parkingZone: 'Main Gate Parking',
    accentColor: '#c83e37',
  },
  {
    instanceId: 'moto_admin_1',
    configId: 'gec_rider_150',
    label: 'GEC-Rider 150 (Admin Plaza)',
    spawnPos: [10.5, 0.65, 51.5],
    spawnYaw: Math.PI / 2,
    parkingZone: 'Administrative Plaza Parking',
    accentColor: '#2c6eb5',
  },
  {
    instanceId: 'moto_hostel_1',
    configId: 'gec_rider_150',
    label: 'GEC-Rider 150 (Hostel)',
    spawnPos: [47.0, 0.65, -16.0],
    spawnYaw: 0,
    parkingZone: 'Boys Hostel Parking',
    accentColor: '#378a52',
  },

  // Bicycles
  {
    instanceId: 'bike_gate_1',
    configId: 'gec_cycle',
    label: 'GEC-Cycle (Main Gate Rack)',
    spawnPos: [4.8, 0.72, 60.0],
    spawnYaw: Math.PI,
    parkingZone: 'Main Gate Bicycle Rack',
    accentColor: '#16a34a',
  },
  {
    instanceId: 'bike_admin_1',
    configId: 'gec_cycle',
    label: 'GEC-Cycle (Admin Plaza)',
    spawnPos: [-12.5, 0.62, 51.5],
    spawnYaw: -Math.PI / 2,
    parkingZone: 'Admin Plaza Bicycle Rack',
    accentColor: '#0284c7',
  },
  {
    instanceId: 'bike_library_1',
    configId: 'gec_cycle',
    label: 'GEC-Cycle (Library Rack)',
    spawnPos: [-19.5, 0.62, -67.0],
    spawnYaw: 0,
    parkingZone: 'Library Bicycle Rack',
    accentColor: '#d97706',
  },

  // Compact Four-Wheel Campus Cars
  {
    instanceId: 'car_plaza_1',
    configId: 'gec_hatch',
    label: 'GEC-Hatch Compact (Admin Lot)',
    spawnPos: [21.0, 0.88, 56.5],
    spawnYaw: Math.PI,
    parkingZone: 'Administrative Car Parking',
    accentColor: '#e5e7eb',
  },
  {
    instanceId: 'car_gate_1',
    configId: 'gec_hatch',
    label: 'GEC-Hatch Compact (Gate Lot)',
    spawnPos: [-12.5, 0.88, 58.0],
    spawnYaw: Math.PI,
    parkingZone: 'Main Gate Car Parking',
    accentColor: '#2563eb',
  },
];

// Near-stationary safe dismount threshold (≈ 4.3 km/h)
export const SAFE_EXIT_MAX_SPEED_MS = 1.2;
