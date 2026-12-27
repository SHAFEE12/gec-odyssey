import { RACE_PHYSICS_VERSION } from '../vehicles/vehicleDynamics';
import {
  AiDifficultyProfile,
  CompetitiveRaceDefinition,
  RaceDifficulty,
  RaceTrackDefinition,
  TrackWaypoint,
} from './raceTypes';

export const DIFFICULTY_PROFILES: Record<RaceDifficulty, AiDifficultyProfile> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    cornerSpeedMul: 0.72,
    brakeDistanceMul: 1.35,
    accelMul: 0.84,
    racingLineAccuracy: 0.72,
    mistakeRate: 0.14,
    lookAheadDist: 10.5,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    cornerSpeedMul: 0.86,
    brakeDistanceMul: 1.1,
    accelMul: 0.94,
    racingLineAccuracy: 0.88,
    mistakeRate: 0.06,
    lookAheadDist: 12.0,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    cornerSpeedMul: 0.97,
    brakeDistanceMul: 0.95,
    accelMul: 1.0,
    racingLineAccuracy: 0.96,
    mistakeRate: 0.02,
    lookAheadDist: 13.5,
  },
};

const RAW_RING_ROAD_POINTS: Array<{
  id: string;
  x: number;
  z: number;
  cornerAngleDeg: number;
  recommendedSpeedMul: number;
  yaw: number;
}> = [
  // CCW loop matching TerrainAndRoads.tsx Ring Road (South z=68, East x=42, North z=-64, West x=-42)
  { id: 'wp_s_start', x: 12, z: 68, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'wp_s_east', x: 28, z: 68, cornerAngleDeg: 0, recommendedSpeedMul: 0.92, yaw: Math.PI / 2 },
  { id: 'wp_se_entry', x: 38, z: 67, cornerAngleDeg: 45, recommendedSpeedMul: 0.62, yaw: Math.PI * 0.75 },
  { id: 'wp_se_apex', x: 42, z: 62, cornerAngleDeg: 90, recommendedSpeedMul: 0.56, yaw: Math.PI },
  { id: 'wp_e_south', x: 42, z: 42, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI },
  { id: 'wp_e_mid', x: 42, z: 4, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI },
  { id: 'wp_e_north', x: 42, z: -42, cornerAngleDeg: 0, recommendedSpeedMul: 0.92, yaw: Math.PI },
  { id: 'wp_ne_entry', x: 42, z: -58, cornerAngleDeg: 45, recommendedSpeedMul: 0.62, yaw: -Math.PI * 0.75 },
  { id: 'wp_ne_apex', x: 37, z: -64, cornerAngleDeg: 90, recommendedSpeedMul: 0.56, yaw: -Math.PI / 2 },
  { id: 'wp_n_east', x: 16, z: -64, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: -Math.PI / 2 },
  { id: 'wp_n_west', x: -16, z: -64, cornerAngleDeg: 0, recommendedSpeedMul: 0.95, yaw: -Math.PI / 2 },
  { id: 'wp_nw_entry', x: -37, z: -64, cornerAngleDeg: 45, recommendedSpeedMul: 0.62, yaw: -Math.PI * 0.25 },
  { id: 'wp_nw_apex', x: -42, z: -58, cornerAngleDeg: 90, recommendedSpeedMul: 0.56, yaw: 0 },
  { id: 'wp_w_north', x: -42, z: -32, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: 0 },
  { id: 'wp_w_mid', x: -42, z: 8, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: 0 },
  { id: 'wp_w_south', x: -42, z: 44, cornerAngleDeg: 0, recommendedSpeedMul: 0.92, yaw: 0 },
  { id: 'wp_sw_entry', x: -42, z: 62, cornerAngleDeg: 45, recommendedSpeedMul: 0.62, yaw: Math.PI * 0.25 },
  { id: 'wp_sw_apex', x: -36, z: 68, cornerAngleDeg: 90, recommendedSpeedMul: 0.56, yaw: Math.PI / 2 },
  { id: 'wp_s_west', x: -16, z: 68, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'wp_s_finish', x: 0, z: 68, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
];

const RING_ROAD_WAYPOINTS: TrackWaypoint[] = RAW_RING_ROAD_POINTS.map((p) => ({
  id: p.id,
  x: p.x,
  z: p.z,
  width: 7.0,
  cornerAngleDeg: p.cornerAngleDeg,
  recommendedSpeedMul: p.recommendedSpeedMul,
  recoveryX: p.x,
  recoveryZ: p.z,
  recoveryYaw: p.yaw,
}));

function computeTrackLength(wps: TrackWaypoint[]): number {
  let len = 0;
  for (let i = 0; i < wps.length; i++) {
    const a = wps[i];
    const b = wps[(i + 1) % wps.length];
    len += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return Math.round(len);
}

/**
 * Reusable CCW Campus Ring Road track matching existing TerrainAndRoads.tsx coordinates.
 * Decoupled from provisional building interiors so future real-campus photo adjustments
 * only update waypoint coordinates in one place.
 */
export const RACE_TRACKS: Record<string, RaceTrackDefinition> = {
  ring_road_ccw: {
    id: 'ring_road_ccw',
    name: 'GEC Ring Road',
    trackVersion: 1,
    direction: 'ccw',
    width: 7.0,
    waypoints: RING_ROAD_WAYPOINTS,
    checkpoints: [
      { id: 'rr_cp_1', x: 42, z: 42, radius: 6.5, dirX: 0, dirZ: -1 },
      { id: 'rr_cp_2', x: 42, z: -20, radius: 6.5, dirX: 0, dirZ: -1 },
      { id: 'rr_cp_3', x: 16, z: -64, radius: 6.5, dirX: -1, dirZ: 0 },
      { id: 'rr_cp_4', x: -42, z: -32, radius: 6.5, dirX: 0, dirZ: 1 },
      { id: 'rr_cp_5', x: -42, z: 36, radius: 6.5, dirX: 0, dirZ: 1 },
      { id: 'rr_cp_finish', x: 6, z: 68, radius: 7.5, dirX: 1, dirZ: 0, isFinishLine: true },
    ],
    // Staggered 2x2 non-overlapping grid on South Ring Road facing East (+X)
    startingGrid: [
      { slotIndex: 0, x: 2.0, z: 66.4, yaw: Math.PI / 2 },
      { slotIndex: 1, x: 0.0, z: 69.6, yaw: Math.PI / 2 },
      { slotIndex: 2, x: -3.5, z: 66.4, yaw: Math.PI / 2 },
      { slotIndex: 3, x: -5.5, z: 69.6, yaw: Math.PI / 2 },
    ],
    finishLine: { x: 6, z: 68, width: 7.4, dirX: 1, dirZ: 0 },
    totalLengthMeters: computeTrackLength(RING_ROAD_WAYPOINTS),
  },
};

export const AI_OPPONENT_PRESETS = [
  { id: 'ai_racer_1', name: 'Aarav (CSE)', accentColor: '#2563eb' },
  { id: 'ai_racer_2', name: 'Riya (ECE)', accentColor: '#16a34a' },
  { id: 'ai_racer_3', name: 'Vikram (ME)', accentColor: '#f59e0b' },
] as const;

export const COMPETITIVE_RACES: CompetitiveRaceDefinition[] = [
  {
    id: 'race_ring_road_moto_gp',
    name: 'Ring Road GP (Motorcycle)',
    description:
      '2-lap competitive street race against 3 campus riders along the Ring Road loop.',
    trackId: 'ring_road_ccw',
    vehicleKind: 'motorcycle',
    raceMode: 'competitive',
    enabled: true,
    lapCount: 2,
    opponentCount: 3,
    defaultDifficulty: 'normal',
    rewards: {
      firstCompletionXp: 150,
      firstWinXp: 120,
      categoryCompletionXp: 80,
      repeatCompletionXp: 40,
      categoryAwardKey: 'race_comp_moto_done',
      achievementId: 'ach_racer',
    },
    trackVersion: 1,
    physicsVersion: RACE_PHYSICS_VERSION,
  },
  {
    id: 'race_ring_road_cycle_cup',
    name: 'Ring Road Cycle Cup',
    description: '1-lap endurance bicycle race along the campus Ring Road.',
    trackId: 'ring_road_ccw',
    vehicleKind: 'bicycle',
    raceMode: 'competitive',
    enabled: false,
    disabledReason: 'Locked until Motorcycle GP vertical slice is verified in live gameplay.',
    lapCount: 1,
    opponentCount: 3,
    defaultDifficulty: 'normal',
    rewards: {
      firstCompletionXp: 120,
      firstWinXp: 100,
      categoryCompletionXp: 70,
      repeatCompletionXp: 35,
      categoryAwardKey: 'race_comp_cycle_done',
    },
    trackVersion: 1,
    physicsVersion: RACE_PHYSICS_VERSION,
  },
  {
    id: 'race_ring_road_hatch_cup',
    name: 'Ring Road Hatch Cup',
    description: '2-lap compact car race against 3 campus drivers.',
    trackId: 'ring_road_ccw',
    vehicleKind: 'car',
    raceMode: 'competitive',
    enabled: false,
    disabledReason: 'Locked until Motorcycle GP vertical slice is verified in live gameplay.',
    lapCount: 2,
    opponentCount: 3,
    defaultDifficulty: 'normal',
    rewards: {
      firstCompletionXp: 160,
      firstWinXp: 130,
      categoryCompletionXp: 90,
      repeatCompletionXp: 45,
      categoryAwardKey: 'race_comp_car_done',
    },
    trackVersion: 1,
    physicsVersion: RACE_PHYSICS_VERSION,
  },
];

export function isPointNearRingRoad(x: number, z: number, margin = 4.5): boolean {
  const halfW = 3.5 + margin;
  // South & North
  if (Math.abs(x) <= 45 + margin && (Math.abs(z - 68) <= halfW || Math.abs(z + 64) <= halfW)) {
    return true;
  }
  // East & West
  if (z >= -67 - margin && z <= 71 + margin && (Math.abs(x - 42) <= halfW || Math.abs(x + 42) <= halfW)) {
    return true;
  }
  return false;
}
