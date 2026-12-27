export type VehicleKind = 'motorcycle' | 'bicycle' | 'car';

export type PlayerControlMode =
  | 'ON_FOOT'
  | 'ENTERING_VEHICLE'
  | 'DRIVING'
  | 'PASSENGER'
  | 'EXITING_VEHICLE';

export type VehicleCameraMode =
  | 'chase'
  | 'close'
  | 'far'
  | 'bumper'
  | 'cockpit'
  | 'rider';

export interface VehicleConfig {
  id: string;
  assetId: string;
  name: string;
  kind: VehicleKind;
  performanceTier: 'standard' | 'sport' | 'racing';
  massKg: number;
  maxSpeedMs: number; // 1 world unit = 1 meter; km/h = m/s * 3.6
  maxReverseMs: number;
  acceleration: number; // base peak acceleration m/s²
  reverseAcceleration: number;
  lowEndTorqueMul: number; // multiplier near standstill for crisp launch
  torqueCurveExp: number; // higher = holds pull longer before tapering near maxSpeedMs
  brakeForce: number;
  strongBrakeForce: number;
  coastDrag: number;
  rollingResistance: number;
  aeroDrag: number; // v² drag coefficient
  steerRate: number; // rad/s at optimal speed
  lowSpeedTurnRefMs: number; // speed where full low-speed turning activates
  highSpeedSteerMul: number; // steering sensitivity multiplier at top speed
  maxSteerRad: number; // max front wheel / fork angle
  steerTurnInRate: number; // lerp responsiveness on steer input
  steerReturnRate: number; // lerp responsiveness returning to center
  lateralGrip: number; // lateral tire grip (higher = less drift/slide)
  maxLeanRad: number; // two-wheel lean limit
  maxBodyRollRad: number; // car lateral roll limit
  wheelRadius: number;
  suspensionRestLen: number;
  suspensionMaxTravel: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  halfExtents: [number, number, number]; // [hx, hy, hz]
  riderSeatOffset: [number, number, number];
  cockpitOffset: [number, number, number];
  bumperOffset: [number, number, number];
}

export interface ParkedVehicleSpec {
  instanceId: string;
  configId: string;
  /** Optional per-instance visual GLB asset override from CAMPUS_ASSET_REGISTRY */
  assetId?: string;
  label: string;
  spawnPos: [number, number, number];
  spawnYaw: number;
  parkingZone: string;
  accentColor: string;
}

export interface VehicleTelemetry {
  vehicleId: string | null;
  vehicleName: string;
  vehicleKind: VehicleKind;
  speedKmh: number;
  condition: number;
  isBraking: boolean;
  isReversing: boolean;
  isDrifting: boolean;
  isDisabled: boolean;
  driveState: 'IDLE' | 'ACCEL' | 'COAST' | 'BRAKE' | 'REVERSE';
  gear: number; // -1 = R, 0 = N, 1..6
  rpmNorm: number; // 0..1
  surfaceLabel: string;
  isWet: boolean;
  canDismount: boolean;
}
