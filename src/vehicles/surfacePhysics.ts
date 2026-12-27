import { detectExternalSurface } from '../world/externalRoadNetwork';

export type SurfaceId = 'asphalt' | 'concrete' | 'grass' | 'soil';

export interface SurfaceProperties {
  id: SurfaceId;
  label: string;
  rollingResistanceMul: number;
  accelerationMul: number;
  brakingMul: number;
  steeringMul: number;
  tractionMul: number;
  noiseGain: number;
  noiseFreqHz: number;
}

export interface EffectiveSurface extends SurfaceProperties {
  isWet: boolean;
}

export const SURFACE_CATALOG: Record<SurfaceId, SurfaceProperties> = {
  asphalt: {
    id: 'asphalt',
    label: 'Asphalt',
    rollingResistanceMul: 1.0,
    accelerationMul: 1.0,
    brakingMul: 1.0,
    steeringMul: 1.0,
    tractionMul: 1.0,
    noiseGain: 0.028,
    noiseFreqHz: 420,
  },
  concrete: {
    id: 'concrete',
    label: 'Concrete',
    rollingResistanceMul: 1.04,
    accelerationMul: 0.98,
    brakingMul: 0.96,
    steeringMul: 0.98,
    tractionMul: 0.96,
    noiseGain: 0.032,
    noiseFreqHz: 560,
  },
  grass: {
    id: 'grass',
    label: 'Grass',
    rollingResistanceMul: 1.65,
    accelerationMul: 0.78,
    brakingMul: 0.74,
    steeringMul: 0.84,
    tractionMul: 0.76,
    noiseGain: 0.048,
    noiseFreqHz: 240,
  },
  soil: {
    id: 'soil',
    label: 'Soil',
    rollingResistanceMul: 1.45,
    accelerationMul: 0.84,
    brakingMul: 0.8,
    steeringMul: 0.88,
    tractionMul: 0.82,
    noiseGain: 0.044,
    noiseFreqHz: 310,
  },
};

export interface WeatherTractionModifier {
  tractionMul: number;
  brakingMul: number;
  steeringMul: number;
  rollingResistanceMul: number;
  isWet: boolean;
  noiseGainAdd: number;
  noiseFreqBoostHz: number;
}

export const WEATHER_SURFACE_MODIFIERS: Record<
  'clear' | 'cloudy' | 'foggy' | 'rain',
  WeatherTractionModifier
> = {
  clear: {
    tractionMul: 1.0,
    brakingMul: 1.0,
    steeringMul: 1.0,
    rollingResistanceMul: 1.0,
    isWet: false,
    noiseGainAdd: 0,
    noiseFreqBoostHz: 0,
  },
  cloudy: {
    tractionMul: 0.98,
    brakingMul: 0.98,
    steeringMul: 0.99,
    rollingResistanceMul: 1.0,
    isWet: false,
    noiseGainAdd: 0,
    noiseFreqBoostHz: 0,
  },
  foggy: {
    tractionMul: 0.95,
    brakingMul: 0.94,
    steeringMul: 0.96,
    rollingResistanceMul: 1.02,
    isWet: false,
    noiseGainAdd: 0.004,
    noiseFreqBoostHz: 60,
  },
  rain: {
    tractionMul: 0.78,
    brakingMul: 0.8,
    steeringMul: 0.88,
    rollingResistanceMul: 1.08,
    isWet: true,
    noiseGainAdd: 0.025,
    noiseFreqBoostHz: 340,
  },
};

/**
 * O(1) spatial surface detection matching TerrainAndRoads.tsx geometry bounds.
 * Avoids expensive raycast material lookups every frame.
 */
export function detectSurfaceId(x: number, z: number): SurfaceId {
  // Approach road outside main gate
  if (Math.abs(x) <= 5.0 && z >= 72.0 && z <= 144.0) return 'asphalt';
  // Internal campus ring road (South, North, East, West)
  if (Math.abs(x) <= 47.0 && z >= 64.5 && z <= 71.5) return 'asphalt';
  if (Math.abs(x) <= 47.0 && z >= -67.5 && z <= -60.5) return 'asphalt';
  if (x >= 38.5 && x <= 45.5 && z >= -65.0 && z <= 69.0) return 'asphalt';
  if (x >= -45.5 && x <= -38.5 && z >= -65.0 && z <= 69.0) return 'asphalt';
  // Central connector road north of pond
  if (Math.abs(x) <= 42.0 && z >= -23.0 && z <= -17.0) return 'asphalt';

  // Administrative Front Plaza
  if (Math.abs(x) <= 38.0 && z >= 45.0 && z <= 71.0) return 'concrete';
  // Pond concrete rim & north/south stepped ghats (centered at [-14, -43])
  const pdx = x + 14.0;
  const pdz = z + 43.0;
  const pDistSq = pdx * pdx + pdz * pdz;
  if (pDistSq >= 16.0 * 16.0 && pDistSq <= 18.2 * 18.2) return 'concrete';
  if (Math.abs(pdx) <= 5.2 && z >= -61.0 && z <= -58.0) return 'concrete';
  if (Math.abs(pdx) <= 5.2 && z >= -28.0 && z <= -25.0) return 'concrete';

  // West sports field central sandy pitch
  if (x >= -77.0 && x <= -63.0 && z >= 5.0 && z <= 39.0) return 'soil';

  // External Bihar road network, bridge decks & racing hub pads
  const extSurface = detectExternalSurface(x, z);
  if (extSurface) return extSurface;

  return 'grass';
}

export function createEffectiveSurface(): EffectiveSurface {
  return { ...SURFACE_CATALOG.asphalt, isWet: false };
}

export function resolveCampusSurfaceInto(
  x: number,
  z: number,
  weather: 'clear' | 'cloudy' | 'foggy' | 'rain',
  out: EffectiveSurface
): EffectiveSurface {
  const safeX = Number.isFinite(x) ? x : 0;
  const safeZ = Number.isFinite(z) ? z : 0;
  const base = SURFACE_CATALOG[detectSurfaceId(safeX, safeZ)];
  const mod = WEATHER_SURFACE_MODIFIERS[weather] ?? WEATHER_SURFACE_MODIFIERS.clear;

  out.id = base.id;
  out.label = mod.isWet ? `Wet ${base.label}` : base.label;
  out.rollingResistanceMul = base.rollingResistanceMul * mod.rollingResistanceMul;
  out.accelerationMul = base.accelerationMul * (mod.isWet ? 0.92 : 1.0);
  out.brakingMul = base.brakingMul * mod.brakingMul;
  out.steeringMul = base.steeringMul * mod.steeringMul;
  out.tractionMul = base.tractionMul * mod.tractionMul;
  out.noiseGain = base.noiseGain + mod.noiseGainAdd;
  out.noiseFreqHz = base.noiseFreqHz + mod.noiseFreqBoostHz;
  out.isWet = mod.isWet;
  return out;
}

export function getCampusSurface(
  x: number,
  z: number,
  weather: 'clear' | 'cloudy' | 'foggy' | 'rain' = 'clear'
): EffectiveSurface {
  return resolveCampusSurfaceInto(x, z, weather, createEffectiveSurface());
}
