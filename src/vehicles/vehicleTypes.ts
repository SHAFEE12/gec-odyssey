export type VehicleKind = 'motorcycle' | 'bicycle' | 'car';

export type PlayerControlMode =
  | 'ON_FOOT'
  | 'ENTERING_VEHICLE'
  | 'DRIVING'
  | 'EXITING_VEHICLE';

export type VehicleCameraMode = 'chase' | 'far' | 'close';

export interface VehicleConfig {
  id: string;
  assetId: string;
  name: string;
  kind: VehicleKind;
  maxSpeedMs: number; // m/s (18 m/s ≈ 65 km/h)
  maxReverseMs: number;
  acceleration: number; // m/s²
  brakeForce: number;
  strongBrakeForce: number;
  coastDrag: number;
  steerRate: number; // rad/s at optimal speed
  maxLeanRad: number;
  wheelRadius: number;
  halfExtents: [number, number, number]; // [hx, hy, hz]
  riderSeatOffset: [number, number, number];
}

export interface ParkedVehicleSpec {
  instanceId: string;
  configId: string;
  label: string;
  spawnPos: [number, number, number];
  spawnYaw: number;
  parkingZone: string;
  accentColor: string;
}

export interface VehicleTelemetry {
  vehicleId: string | null;
  vehicleName: string;
  speedKmh: number;
  condition: number;
  isBraking: boolean;
  isReversing: boolean;
}
