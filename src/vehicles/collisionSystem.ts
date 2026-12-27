import { SurfaceId } from './surfacePhysics';
import { VehicleKind } from './vehicleTypes';

export type CollisionSeverity = 'none' | 'minor' | 'moderate' | 'severe';
export type CollisionTargetKind = 'vehicle' | 'metal' | 'concrete' | 'soil';
export type ImpactParticleKind = 'sparks' | 'concrete_dust' | 'dirt_debris' | 'tire_smoke';

export interface VehicleCollisionOutcome {
  severity: CollisionSeverity;
  speedRetention: number;
  reboundSpeedMs: number;
  damagePoints: number;
  shakeIntensity: number; // 0..1
  instabilitySec: number;
  disableSec: number;
  riderFall: boolean;
  spinLateralImpulse: number;
  particleKind: ImpactParticleKind;
  particleCount: number;
}

/**
 * Classifies vehicle impacts by relative impact speed, vehicle kind, mass, and target surface.
 * Sparks emit only for metal/vehicle impacts; dust/debris match concrete or soil/grass surfaces.
 */
export function evaluateVehicleCollision(params: {
  impactSpeedMs: number;
  vehicleKind: VehicleKind;
  massKg: number;
  targetKind: CollisionTargetKind;
  surfaceId: SurfaceId;
  lateralSign?: number;
}): VehicleCollisionOutcome {
  const speed = Number.isFinite(params.impactSpeedMs) ? Math.abs(params.impactSpeedMs) : 0;
  const isTwoWheel = params.vehicleKind === 'motorcycle' || params.vehicleKind === 'bicycle';
  const lateralSign = params.lateralSign && params.lateralSign !== 0 ? Math.sign(params.lateralSign) : 1;

  const particleKind: ImpactParticleKind =
    params.targetKind === 'vehicle' || params.targetKind === 'metal'
      ? 'sparks'
      : params.surfaceId === 'grass' || params.surfaceId === 'soil' || params.targetKind === 'soil'
        ? 'dirt_debris'
        : 'concrete_dust';

  if (speed < 3.2) {
    return {
      severity: 'none',
      speedRetention: 0.85,
      reboundSpeedMs: 0.4,
      damagePoints: 0,
      shakeIntensity: 0,
      instabilitySec: 0,
      disableSec: 0,
      riderFall: false,
      spinLateralImpulse: 0,
      particleKind,
      particleCount: 0,
    };
  }

  if (speed < 11.5) {
    const ratio = (speed - 3.2) / (11.5 - 3.2);
    return {
      severity: 'minor',
      speedRetention: 0.68 - ratio * 0.12,
      reboundSpeedMs: Math.min(3.5, speed * 0.25),
      damagePoints: Math.round(2 + ratio * 4),
      shakeIntensity: 0.16 + ratio * 0.12,
      instabilitySec: isTwoWheel ? 0.35 : 0.15,
      disableSec: 0,
      riderFall: false,
      spinLateralImpulse: lateralSign * (isTwoWheel ? 0.8 : 1.4),
      particleKind,
      particleCount: particleKind === 'sparks' ? 6 : 5,
    };
  }

  if (speed < 23.0) {
    const ratio = (speed - 11.5) / (23.0 - 11.5);
    return {
      severity: 'moderate',
      speedRetention: 0.36 - ratio * 0.14,
      reboundSpeedMs: Math.min(7.5, speed * 0.35),
      damagePoints: Math.round(10 + ratio * 12),
      shakeIntensity: 0.42 + ratio * 0.2,
      instabilitySec: isTwoWheel ? 1.35 : 0.8,
      disableSec: 0,
      riderFall: false,
      spinLateralImpulse: lateralSign * (isTwoWheel ? 2.4 : 4.2),
      particleKind,
      particleCount: particleKind === 'sparks' ? 12 : 10,
    };
  }

  // Severe impact (>= 23 m/s ≈ 83 km/h)
  const heavyScale = Math.min(1.4, (speed - 23.0) / 25.0 + 1.0);
  const massFactor = Math.max(0.8, Math.min(1.3, params.massKg / 400));
  return {
    severity: 'severe',
    speedRetention: 0.08,
    reboundSpeedMs: Math.min(11.5, speed * 0.38),
    damagePoints: Math.min(45, Math.round(24 * heavyScale * (isTwoWheel ? 1.05 : 0.92 * massFactor))),
    shakeIntensity: Math.min(1.0, 0.78 + (heavyScale - 1) * 0.4),
    instabilitySec: 2.1,
    disableSec: isTwoWheel ? 2.5 : 2.0,
    riderFall: isTwoWheel,
    spinLateralImpulse: lateralSign * (isTwoWheel ? 4.5 : 8.5),
    particleKind,
    particleCount: particleKind === 'sparks' ? 18 : 14,
  };
}
