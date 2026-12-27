import { detectSurfaceId } from '../vehicles/surfacePhysics';

export type AudioZoneId =
  | 'main_gate'
  | 'plaza'
  | 'academic_corridor'
  | 'classroom'
  | 'computer_lab'
  | 'library'
  | 'canteen'
  | 'hostel'
  | 'pond'
  | 'playground'
  | 'badminton_court'
  | 'campus_outdoor';

export interface AudioZoneConfig {
  id: AudioZoneId;
  label: string;
  isIndoor: boolean;
  windMul: number;
  birdsMul: number;
  rainMul: number;
  activityMul: number;
  insectMul: number;
  filterCutoffHz: number;
  reverbSend: number;
}

export const AUDIO_ZONES: Record<AudioZoneId, AudioZoneConfig> = {
  main_gate: {
    id: 'main_gate',
    label: 'Main Entrance Gate',
    isIndoor: false,
    windMul: 1.0,
    birdsMul: 0.75,
    rainMul: 1.0,
    activityMul: 0.85,
    insectMul: 0.65,
    filterCutoffHz: 2800,
    reverbSend: 0.04,
  },
  plaza: {
    id: 'plaza',
    label: 'Campus Plaza',
    isIndoor: false,
    windMul: 0.9,
    birdsMul: 0.9,
    rainMul: 1.0,
    activityMul: 0.95,
    insectMul: 0.6,
    filterCutoffHz: 2600,
    reverbSend: 0.06,
  },
  academic_corridor: {
    id: 'academic_corridor',
    label: 'Academic Corridor',
    isIndoor: true,
    windMul: 0.2,
    birdsMul: 0.15,
    rainMul: 0.35,
    activityMul: 0.5,
    insectMul: 0.05,
    filterCutoffHz: 620,
    reverbSend: 0.22,
  },
  classroom: {
    id: 'classroom',
    label: 'Classroom',
    isIndoor: true,
    windMul: 0.14,
    birdsMul: 0.1,
    rainMul: 0.28,
    activityMul: 0.3,
    insectMul: 0.05,
    filterCutoffHz: 480,
    reverbSend: 0.18,
  },
  computer_lab: {
    id: 'computer_lab',
    label: 'Computer Laboratory',
    isIndoor: true,
    windMul: 0.1,
    birdsMul: 0.05,
    rainMul: 0.22,
    activityMul: 0.4,
    insectMul: 0.0,
    filterCutoffHz: 420,
    reverbSend: 0.14,
  },
  library: {
    id: 'library',
    label: 'Central Library',
    isIndoor: true,
    windMul: 0.08,
    birdsMul: 0.05,
    rainMul: 0.18,
    activityMul: 0.12,
    insectMul: 0.0,
    filterCutoffHz: 320,
    reverbSend: 0.24,
  },
  canteen: {
    id: 'canteen',
    label: 'Campus Canteen',
    isIndoor: true,
    windMul: 0.22,
    birdsMul: 0.2,
    rainMul: 0.42,
    activityMul: 0.9,
    insectMul: 0.1,
    filterCutoffHz: 850,
    reverbSend: 0.16,
  },
  hostel: {
    id: 'hostel',
    label: 'Hostel Interior',
    isIndoor: true,
    windMul: 0.15,
    birdsMul: 0.12,
    rainMul: 0.26,
    activityMul: 0.35,
    insectMul: 0.15,
    filterCutoffHz: 520,
    reverbSend: 0.15,
  },
  pond: {
    id: 'pond',
    label: 'Campus Pond & Ghat',
    isIndoor: false,
    windMul: 1.05,
    birdsMul: 1.2,
    rainMul: 1.15,
    activityMul: 0.2,
    insectMul: 1.25,
    filterCutoffHz: 3200,
    reverbSend: 0.05,
  },
  playground: {
    id: 'playground',
    label: 'Sports Playground',
    isIndoor: false,
    windMul: 1.15,
    birdsMul: 0.85,
    rainMul: 1.0,
    activityMul: 0.55,
    insectMul: 0.85,
    filterCutoffHz: 3000,
    reverbSend: 0.02,
  },
  badminton_court: {
    id: 'badminton_court',
    label: 'Badminton Courtyard',
    isIndoor: false,
    windMul: 0.8,
    birdsMul: 0.85,
    rainMul: 0.95,
    activityMul: 0.65,
    insectMul: 0.6,
    filterCutoffHz: 2600,
    reverbSend: 0.08,
  },
  campus_outdoor: {
    id: 'campus_outdoor',
    label: 'Campus Grounds',
    isIndoor: false,
    windMul: 1.0,
    birdsMul: 0.95,
    rainMul: 1.0,
    activityMul: 0.45,
    insectMul: 0.9,
    filterCutoffHz: 2900,
    reverbSend: 0.03,
  },
};

/**
 * Selects the matching campus sound zone from existing interior IDs and coordinates.
 */
export function selectAudioZone(params: {
  x: number;
  z: number;
  buildingId: string | null;
  roomName?: string | null;
}): AudioZoneId {
  const { x, z, buildingId, roomName } = params;
  const rLower = (roomName ?? '').toLowerCase();

  if (buildingId) {
    if (buildingId === 'library' || rLower.includes('library')) return 'library';
    if (buildingId === 'canteen' || rLower.includes('canteen')) return 'canteen';
    if (buildingId === 'hostel' || rLower.includes('hostel')) return 'hostel';
    if (rLower.includes('lab') || rLower.includes('computer')) return 'computer_lab';
    if (rLower.includes('class')) return 'classroom';
    return 'academic_corridor';
  }

  // Outdoor campus zones matching existing TerrainAndRoads / campusLayout bounds
  if (Math.hypot(x - 21, z - 23.5) <= 13.5) return 'badminton_court';
  if (Math.hypot(x + 14, z + 43) <= 22.0) return 'pond';
  if (x >= -94 && x <= -48 && z >= -12 && z <= 56) return 'playground';
  if (Math.abs(x) <= 24 && z >= 62 && z <= 84) return 'main_gate';
  if (Math.abs(x) <= 38 && z >= 45 && z < 62) return 'plaza';
  return 'campus_outdoor';
}

export function computeDistanceAttenuation(
  distance: number,
  minDistance = 2.0,
  maxDistance = 42.0
): number {
  if (!Number.isFinite(distance) || distance <= minDistance) return 1;
  if (distance >= maxDistance) return 0;
  const span = Math.max(0.01, maxDistance - minDistance);
  const t = (distance - minDistance) / span;
  return Math.max(0, Math.min(1, (1 - t) * (1 - t)));
}

export interface AudioEmitterCandidate {
  id: string;
  distance: number;
  basePriority: number;
  maxDistance: number;
}

/**
 * Deterministic budget-enforced emitter prioritizer (caps simultaneous spatial emitters).
 */
export function prioritizeAudioEmitters(
  emitters: ReadonlyArray<AudioEmitterCandidate>,
  maxActive: number
): AudioEmitterCandidate[] {
  if (maxActive <= 0) return [];
  const audible = emitters.filter(
    (e) => Number.isFinite(e.distance) && e.distance < e.maxDistance
  );
  audible.sort((a, b) => {
    const scoreA = a.basePriority * computeDistanceAttenuation(a.distance, 1.5, a.maxDistance);
    const scoreB = b.basePriority * computeDistanceAttenuation(b.distance, 1.5, b.maxDistance);
    return scoreB - scoreA;
  });
  return audible.slice(0, maxActive);
}

export type FootstepSurface =
  | 'asphalt'
  | 'concrete'
  | 'grass'
  | 'soil'
  | 'indoor_tile'
  | 'wet'
  | 'water';

export function resolveFootstepSurface(params: {
  x: number;
  z: number;
  isIndoor: boolean;
  isWet: boolean;
  inWater?: boolean;
}): FootstepSurface {
  if (params.isIndoor) return 'indoor_tile';
  if (params.inWater) return 'water';
  if (params.isWet) return 'wet';
  return detectSurfaceId(params.x, params.z);
}

export function getFootstepAcoustics(
  surface: FootstepSurface,
  isSprinting: boolean
): { baseFreqHz: number; noiseFreqHz: number; noiseQ: number; gain: number; durationSec: number } {
  const sMul = isSprinting ? 1.38 : 1.0;
  switch (surface) {
    case 'indoor_tile':
      return { baseFreqHz: 112 * (isSprinting ? 1.15 : 1), noiseFreqHz: 1650, noiseQ: 2.5, gain: 0.075 * sMul, durationSec: 0.045 };
    case 'water':
      return { baseFreqHz: 68, noiseFreqHz: 1380, noiseQ: 0.72, gain: 0.095 * sMul, durationSec: 0.115 };
    case 'wet':
      return { baseFreqHz: 94, noiseFreqHz: 2150, noiseQ: 1.5, gain: 0.08 * sMul, durationSec: 0.07 };
    case 'grass':
      return { baseFreqHz: 72, noiseFreqHz: 460, noiseQ: 0.9, gain: 0.052 * sMul, durationSec: 0.075 };
    case 'soil':
      return { baseFreqHz: 78, noiseFreqHz: 620, noiseQ: 1.1, gain: 0.058 * sMul, durationSec: 0.068 };
    case 'concrete':
      return { baseFreqHz: 102, noiseFreqHz: 1180, noiseQ: 1.8, gain: 0.065 * sMul, durationSec: 0.052 };
    case 'asphalt':
    default:
      return { baseFreqHz: 96, noiseFreqHz: 960, noiseQ: 1.4, gain: 0.062 * sMul, durationSec: 0.055 };
  }
}

export interface AtmosphereAudioLevels {
  wind: number;
  birds: number;
  insects: number;
  rain: number;
}

export function getAtmosphereAudioLevels(
  period: 'morning' | 'afternoon' | 'evening' | 'night',
  weather: 'clear' | 'cloudy' | 'foggy' | 'rain',
  zone: AudioZoneConfig
): AtmosphereAudioLevels {
  const periodWind = period === 'night' ? 0.55 : period === 'evening' ? 0.78 : 0.9;
  const weatherWind = weather === 'rain' ? 1.35 : weather === 'cloudy' ? 1.12 : 1.0;
  const baseBirds = period === 'morning' ? 1.0 : period === 'afternoon' ? 0.55 : period === 'evening' ? 0.35 : 0.0;
  const baseInsects = period === 'night' ? 1.0 : period === 'evening' ? 0.45 : 0.0;
  const weatherQuiet = weather === 'rain' ? 0.25 : weather === 'foggy' ? 0.75 : 1.0;

  return {
    wind: Math.min(1, 0.08 * periodWind * weatherWind * zone.windMul * 6),
    birds: Math.min(1, baseBirds * weatherQuiet * zone.birdsMul),
    insects: Math.min(1, baseInsects * weatherQuiet * zone.insectMul),
    rain: weather === 'rain' ? Math.min(1, 0.95 * zone.rainMul) : 0,
  };
}

/**
 * Lightweight event cooldown deduplicator preventing repeated racing/sport audio spam.
 */
export class SoundEventDeduplicator {
  private lastPlayed = new Map<string, number>();

  public canPlay(eventKey: string, cooldownMs: number, nowMs = Date.now()): boolean {
    const prev = this.lastPlayed.get(eventKey);
    if (prev !== undefined && nowMs - prev < cooldownMs) {
      return false;
    }
    this.lastPlayed.set(eventKey, nowMs);
    return true;
  }

  public reset(): void {
    this.lastPlayed.clear();
  }
}
