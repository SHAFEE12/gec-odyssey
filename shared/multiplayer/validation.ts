import { SHARED_DOORS, SHARED_SEATS } from './campusInteractables';
import {
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  WORLD_BOUNDS,
} from './protocol';
import {
  AppearanceSummary,
  PlayerInputStateUpdate,
  QUICK_COMMS_PRESETS,
  QuickCommPresetId,
  SharedWeatherMode,
  SupportedAnimState,
  VehicleDriverInputPayload,
  VehicleSeatRole,
  VoiceChannel,
} from './types';
import { MAX_CHAT_LENGTH } from './protocol';
import { PARKED_VEHICLES } from '../../src/vehicles/vehicleRegistry';
import { COMPETITIVE_RACES } from '../../src/racing/raceTracks';

const VALID_ANIM_STATES = new Set<SupportedAnimState>([
  'idle',
  'walk',
  'run',
  'sprint',
  'jump',
  'land',
  'sit',
]);

const VALID_WEATHER_MODES = new Set<SharedWeatherMode>([
  'clear',
  'cloudy',
  'rain',
  'foggy',
]);

const DEFAULT_APPEARANCE_SUMMARY: AppearanceSummary = {
  gender: 'male',
  hairStyle: 'short',
  hairColor: '#1f1b18',
  skinColor: '#d8a27c',
  topStyle: 'tshirt',
  topColor: '#8f2424',
  bottomStyle: 'trousers',
  bottomColor: '#b79f78',
  shoeColor: '#23272e',
  backpackStyle: 'classic',
  backpackColor: '#23272e',
};

function isHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
}

export function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function isFiniteVec3(v: unknown): v is [number, number, number] {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    isFiniteNumber(v[0]) &&
    isFiniteNumber(v[1]) &&
    isFiniteNumber(v[2])
  );
}

export function isFiniteVec2(v: unknown): v is [number, number] {
  return (
    Array.isArray(v) &&
    v.length === 2 &&
    isFiniteNumber(v[0]) &&
    isFiniteNumber(v[1])
  );
}

export function isWithinWorldBounds(pos: readonly [number, number, number]): boolean {
  return (
    pos[0] >= WORLD_BOUNDS.minX &&
    pos[0] <= WORLD_BOUNDS.maxX &&
    pos[1] >= WORLD_BOUNDS.minY &&
    pos[1] <= WORLD_BOUNDS.maxY &&
    pos[2] >= WORLD_BOUNDS.minZ &&
    pos[2] <= WORLD_BOUNDS.maxZ
  );
}

export function clampToWorldBounds(pos: readonly [number, number, number]): [number, number, number] {
  return [
    Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, pos[0])),
    Math.max(WORLD_BOUNDS.minY, Math.min(WORLD_BOUNDS.maxY, pos[1])),
    Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, pos[2])),
  ];
}

export function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Student';
  // Strip HTML tags, control chars & collapse whitespace
  const cleaned = raw
    .replace(/[<>&"'`]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  return cleaned.length >= 2 ? cleaned : 'Student';
}

export function sanitizeInviteCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== INVITE_CODE_LENGTH) return null;
  for (let i = 0; i < code.length; i++) {
    if (!INVITE_CODE_ALPHABET.includes(code[i])) return null;
  }
  return code;
}

export function sanitizeAppearanceSummary(raw: unknown): AppearanceSummary {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_APPEARANCE_SUMMARY };
  const p = raw as Partial<AppearanceSummary>;
  return {
    gender: p.gender === 'female' ? 'female' : 'male',
    hairStyle:
      p.hairStyle === 'parted' || p.hairStyle === 'ponytail' || p.hairStyle === 'bun'
        ? p.hairStyle
        : 'short',
    hairColor: isHexColor(p.hairColor) ? p.hairColor : DEFAULT_APPEARANCE_SUMMARY.hairColor,
    skinColor: isHexColor(p.skinColor) ? p.skinColor : DEFAULT_APPEARANCE_SUMMARY.skinColor,
    topStyle: p.topStyle === 'shirt' ? 'shirt' : 'tshirt',
    topColor: isHexColor(p.topColor) ? p.topColor : DEFAULT_APPEARANCE_SUMMARY.topColor,
    bottomStyle: p.bottomStyle === 'jeans' ? 'jeans' : 'trousers',
    bottomColor: isHexColor(p.bottomColor) ? p.bottomColor : DEFAULT_APPEARANCE_SUMMARY.bottomColor,
    shoeColor: isHexColor(p.shoeColor) ? p.shoeColor : DEFAULT_APPEARANCE_SUMMARY.shoeColor,
    backpackStyle:
      p.backpackStyle === 'none' || p.backpackStyle === 'sport' ? p.backpackStyle : 'classic',
    backpackColor: isHexColor(p.backpackColor)
      ? p.backpackColor
      : DEFAULT_APPEARANCE_SUMMARY.backpackColor,
  };
}

export function computeAppearanceId(app: AppearanceSummary): string {
  return `${app.gender}_${app.hairStyle}_${app.topStyle}_${app.topColor.slice(1)}`;
}

export function sanitizeWeatherMode(raw: unknown): SharedWeatherMode | null {
  if (typeof raw !== 'string') return null;
  return VALID_WEATHER_MODES.has(raw as SharedWeatherMode) ? (raw as SharedWeatherMode) : null;
}

export function sanitizeDoorId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return Object.prototype.hasOwnProperty.call(SHARED_DOORS, trimmed) ? trimmed : null;
}

export function sanitizeSeatId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return Object.prototype.hasOwnProperty.call(SHARED_SEATS, trimmed) ? trimmed : null;
}

export function sanitizeNpcId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^npc_[a-z0-9_]{2,40}$/.test(trimmed)) return null;
  return trimmed;
}

const VALID_RACE_IDS = new Set(COMPETITIVE_RACES.filter((r) => r.enabled).map((r) => r.id));

export function sanitizeRaceId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return VALID_RACE_IDS.has(trimmed) ? trimmed : null;
}

export function sanitizeLapCount(raw: unknown, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.max(1, Math.min(5, Math.round(raw)));
}

export function sanitizeChatText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length === 0 || cleaned.length > MAX_CHAT_LENGTH) return null;
  return cleaned;
}

export function sanitizeQuickCommId(raw: unknown): QuickCommPresetId | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim() as QuickCommPresetId;
  return Object.prototype.hasOwnProperty.call(QUICK_COMMS_PRESETS, trimmed) ? trimmed : null;
}

export function sanitizeVoiceChannel(raw: unknown): VoiceChannel | null {
  if (raw === 'nearby' || raw === 'group') return raw;
  return null;
}

export function validateVoiceSdp(raw: unknown): { targetPlayerId: string; sdp: { type: 'offer' | 'answer'; sdp: string } } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { targetPlayerId?: unknown; sdp?: { type?: unknown; sdp?: unknown } };
  if (typeof r.targetPlayerId !== 'string' || r.targetPlayerId.length < 4 || r.targetPlayerId.length > 64) {
    return null;
  }
  if (!r.sdp || typeof r.sdp !== 'object') return null;
  if (r.sdp.type !== 'offer' && r.sdp.type !== 'answer') return null;
  if (typeof r.sdp.sdp !== 'string' || r.sdp.sdp.length === 0 || r.sdp.sdp.length > 16384) {
    return null;
  }
  return {
    targetPlayerId: r.targetPlayerId,
    sdp: { type: r.sdp.type, sdp: r.sdp.sdp },
  };
}

export function validateVoiceIce(raw: unknown): {
  targetPlayerId: string;
  candidate: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null };
} | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as {
    targetPlayerId?: unknown;
    candidate?: { candidate?: unknown; sdpMid?: unknown; sdpMLineIndex?: unknown };
  };
  if (typeof r.targetPlayerId !== 'string' || r.targetPlayerId.length < 4 || r.targetPlayerId.length > 64) {
    return null;
  }
  if (!r.candidate || typeof r.candidate !== 'object') return null;
  if (typeof r.candidate.candidate !== 'string' || r.candidate.candidate.length > 2048) {
    return null;
  }
  return {
    targetPlayerId: r.targetPlayerId,
    candidate: {
      candidate: r.candidate.candidate,
      sdpMid: typeof r.candidate.sdpMid === 'string' ? r.candidate.sdpMid : null,
      sdpMLineIndex:
        typeof r.candidate.sdpMLineIndex === 'number' && Number.isInteger(r.candidate.sdpMLineIndex)
          ? r.candidate.sdpMLineIndex
          : null,
    },
  };
}

const VALID_VEHICLE_IDS = new Set(PARKED_VEHICLES.map((v) => v.instanceId));
const VALID_SEAT_ROLES = new Set<VehicleSeatRole | 'auto'>([
  'driver',
  'pillion',
  'passenger_1',
  'passenger_2',
  'passenger_3',
  'auto',
]);

export function sanitizeVehicleId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return VALID_VEHICLE_IDS.has(trimmed) ? trimmed : null;
}

export function sanitizeSeatRole(raw: unknown): VehicleSeatRole | 'auto' | null {
  if (raw === undefined || raw === null) return 'auto';
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim() as VehicleSeatRole | 'auto';
  return VALID_SEAT_ROLES.has(trimmed) ? trimmed : null;
}

export function validateVehicleDriverInputPayload(raw: unknown): VehicleDriverInputPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<VehicleDriverInputPayload>;
  const vehicleId = sanitizeVehicleId(p.vehicleId);
  if (!vehicleId) return null;
  if (!isFiniteNumber(p.seq) || p.seq < 0 || !Number.isInteger(p.seq) || p.seq > 1e9) {
    return null;
  }
  if (!isFiniteNumber(p.clientTimeMs) || p.clientTimeMs < 0) return null;
  if (!isFiniteNumber(p.dtSec) || p.dtSec <= 0 || p.dtSec > 0.5) return null;
  if (!isFiniteVec3(p.pos)) return null;
  if (!isFiniteNumber(p.yaw) || Math.abs(p.yaw) > 1000) return null;
  if (!isFiniteVec3(p.vel)) return null;
  if (!isFiniteNumber(p.speedMs) || Math.abs(p.speedMs) > 78) return null;
  if (!isFiniteNumber(p.steerAngle) || Math.abs(p.steerAngle) > 1.2) return null;
  if (!isFiniteNumber(p.leanAngle) || Math.abs(p.leanAngle) > 1.2) return null;
  if (!isFiniteNumber(p.throttleLoad) || p.throttleLoad < 0 || p.throttleLoad > 1.1) return null;
  if (!isFiniteNumber(p.gear) || p.gear < -1 || p.gear > 8) return null;
  if (!isFiniteNumber(p.rpmNorm) || p.rpmNorm < 0 || p.rpmNorm > 1.2) return null;
  if (!isFiniteNumber(p.wheelSpin) || Math.abs(p.wheelSpin) > 1e7) return null;
  if (!isFiniteNumber(p.pedalAngle) || Math.abs(p.pedalAngle) > 1e7) return null;

  const horizVel = Math.hypot(p.vel[0], p.vel[2]);
  if (horizVel > 78 || Math.abs(p.vel[1]) > 40) return null;

  return {
    vehicleId,
    seq: p.seq,
    clientTimeMs: p.clientTimeMs,
    dtSec: p.dtSec,
    pos: [p.pos[0], p.pos[1], p.pos[2]],
    yaw: p.yaw,
    vel: [p.vel[0], p.vel[1], p.vel[2]],
    speedMs: p.speedMs,
    steerAngle: p.steerAngle,
    leanAngle: p.leanAngle,
    isBraking: Boolean(p.isBraking),
    isReversing: Boolean(p.isReversing),
    throttleLoad: Math.max(0, Math.min(1, p.throttleLoad)),
    gear: Math.round(p.gear),
    rpmNorm: Math.max(0, Math.min(1, p.rpmNorm)),
    wheelSpin: p.wheelSpin,
    pedalAngle: p.pedalAngle,
  };
}

export function validatePlayerUpdatePayload(raw: unknown): PlayerInputStateUpdate | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<PlayerInputStateUpdate>;

  if (!isFiniteNumber(p.seq) || p.seq < 0 || !Number.isInteger(p.seq) || p.seq > 1e9) {
    return null;
  }
  if (!isFiniteNumber(p.clientTimeMs) || p.clientTimeMs < 0) return null;
  if (!isFiniteNumber(p.dtSec) || p.dtSec <= 0 || p.dtSec > 0.5) return null;
  if (!isFiniteVec3(p.pos)) return null;
  if (!isFiniteNumber(p.yaw) || Math.abs(p.yaw) > 1000) return null;
  if (!isFiniteVec3(p.vel)) return null;
  if (!isFiniteVec2(p.moveDir)) return null;
  if (typeof p.animState !== 'string' || !VALID_ANIM_STATES.has(p.animState)) return null;

  // Reject impossible velocity spikes directly
  const horizVel = Math.hypot(p.vel[0], p.vel[2]);
  if (horizVel > 24 || Math.abs(p.vel[1]) > 35) return null;

  const moveLen = Math.hypot(p.moveDir[0], p.moveDir[1]);
  const normMove: [number, number] =
    moveLen > 1.01 ? [p.moveDir[0] / moveLen, p.moveDir[1] / moveLen] : [p.moveDir[0], p.moveDir[1]];

  let interiorId: string | null = null;
  if (typeof p.interiorBuildingId === 'string') {
    const clean = p.interiorBuildingId.trim();
    if (/^[a-zA-Z0-9_-]{2,32}$/.test(clean)) interiorId = clean;
  }

  return {
    seq: p.seq,
    clientTimeMs: p.clientTimeMs,
    dtSec: p.dtSec,
    pos: [p.pos[0], p.pos[1], p.pos[2]],
    yaw: p.yaw,
    vel: [p.vel[0], p.vel[1], p.vel[2]],
    moveDir: normMove,
    animState: p.animState,
    isGrounded: Boolean(p.isGrounded),
    isSprinting: Boolean(p.isSprinting),
    isSitting: Boolean(p.isSitting),
    isPaused: Boolean(p.isPaused),
    interiorBuildingId: interiorId,
  };
}
