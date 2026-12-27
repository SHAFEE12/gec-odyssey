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

interface RawWp {
  id: string;
  x: number;
  z: number;
  width?: number;
  cornerAngleDeg: number;
  recommendedSpeedMul: number;
  yaw: number;
}

function buildWaypoints(raw: RawWp[], defaultWidth = 10.0): TrackWaypoint[] {
  return raw.map((p) => ({
    id: p.id,
    x: p.x,
    z: p.z,
    width: p.width ?? defaultWidth,
    cornerAngleDeg: p.cornerAngleDeg,
    recommendedSpeedMul: p.recommendedSpeedMul,
    recoveryX: p.x,
    recoveryZ: p.z,
    recoveryYaw: p.yaw,
  }));
}

function computeTrackLength(wps: TrackWaypoint[], isPointToPoint = false): number {
  let len = 0;
  const limit = isPointToPoint ? wps.length - 1 : wps.length;
  for (let i = 0; i < limit; i++) {
    const a = wps[i];
    const b = wps[(i + 1) % wps.length];
    len += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return Math.round(len);
}

const RAW_RING_ROAD_POINTS: RawWp[] = [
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

const RAW_GATE_RUN_POINTS: RawWp[] = [
  { id: 'gr_1', x: 70, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'gr_2', x: 180, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'gr_3', x: 305, z: 144, cornerAngleDeg: 35, recommendedSpeedMul: 0.72, yaw: Math.PI * 0.75 },
  { id: 'gr_4', x: 345, z: 115, cornerAngleDeg: 45, recommendedSpeedMul: 0.72, yaw: Math.PI },
  { id: 'gr_5', x: 350, z: 45, cornerAngleDeg: 0, recommendedSpeedMul: 0.96, yaw: Math.PI },
  { id: 'gr_6', x: 345, z: -65, cornerAngleDeg: 25, recommendedSpeedMul: 0.85, yaw: -Math.PI * 0.82 },
  { id: 'gr_7', x: 305, z: -140, cornerAngleDeg: 35, recommendedSpeedMul: 0.74, yaw: -Math.PI * 0.65 },
  { id: 'gr_8', x: 225, z: -175, cornerAngleDeg: 35, recommendedSpeedMul: 0.74, yaw: -Math.PI * 0.52 },
  { id: 'gr_9', x: 120, z: -190, cornerAngleDeg: 10, recommendedSpeedMul: 0.96, yaw: -Math.PI / 2 },
  { id: 'gr_10', x: 0, z: -195, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: -Math.PI / 2 },
  { id: 'gr_11', x: -80, z: -195, cornerAngleDeg: 10, recommendedSpeedMul: 0.95, yaw: -Math.PI / 2 },
  { id: 'gr_12', x: -210, z: -185, cornerAngleDeg: 30, recommendedSpeedMul: 0.78, yaw: -Math.PI * 0.35 },
  { id: 'gr_13', x: -290, z: -165, cornerAngleDeg: 35, recommendedSpeedMul: 0.72, yaw: -Math.PI * 0.2 },
  { id: 'gr_14', x: -340, z: -110, cornerAngleDeg: 25, recommendedSpeedMul: 0.82, yaw: -0.15 },
  { id: 'gr_15', x: -360, z: -10, cornerAngleDeg: 0, recommendedSpeedMul: 0.98, yaw: 0 },
  { id: 'gr_16', x: -360, z: 95, cornerAngleDeg: 25, recommendedSpeedMul: 0.78, yaw: 0.35 },
  { id: 'gr_17', x: -345, z: 130, cornerAngleDeg: 40, recommendedSpeedMul: 0.68, yaw: Math.PI * 0.38 },
  { id: 'gr_18', x: -310, z: 144, cornerAngleDeg: 35, recommendedSpeedMul: 0.78, yaw: Math.PI / 2 },
  { id: 'gr_19', x: -140, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'gr_20', x: -12, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
];

const RAW_HIGHWAY_SPRINT_POINTS: RawWp[] = [
  { id: 'hs_1', x: -210, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'hs_2', x: -140, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'hs_3', x: 0, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'hs_4', x: 180, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'hs_5', x: 300, z: 144, cornerAngleDeg: 35, recommendedSpeedMul: 0.75, yaw: Math.PI * 0.75 },
  { id: 'hs_6', x: 345, z: 115, cornerAngleDeg: 45, recommendedSpeedMul: 0.74, yaw: Math.PI },
  { id: 'hs_7', x: 350, z: 45, cornerAngleDeg: 0, recommendedSpeedMul: 0.98, yaw: Math.PI },
];

const RAW_MIDNIGHT_POINTS: RawWp[] = [
  { id: 'mo_1', x: 115, z: -190, cornerAngleDeg: 15, recommendedSpeedMul: 0.92, yaw: Math.PI * 0.55 },
  { id: 'mo_2', x: 220, z: -175, cornerAngleDeg: 65, recommendedSpeedMul: 0.62, yaw: Math.PI * 0.08 },
  { id: 'mo_3', x: 185, z: -45, cornerAngleDeg: 10, recommendedSpeedMul: 0.92, yaw: 0 },
  { id: 'mo_4', x: 185, z: 60, cornerAngleDeg: 0, recommendedSpeedMul: 0.92, yaw: 0 },
  { id: 'mo_5', x: 180, z: 138, cornerAngleDeg: 75, recommendedSpeedMul: 0.58, yaw: -Math.PI / 2 },
  { id: 'mo_6', x: 0, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: -Math.PI / 2 },
  { id: 'mo_7', x: -140, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: -Math.PI / 2 },
  { id: 'mo_8', x: -305, z: 144, cornerAngleDeg: 35, recommendedSpeedMul: 0.72, yaw: -Math.PI * 0.35 },
  { id: 'mo_9', x: -345, z: 130, cornerAngleDeg: 40, recommendedSpeedMul: 0.68, yaw: -Math.PI * 0.15 },
  { id: 'mo_10', x: -360, z: 95, cornerAngleDeg: 25, recommendedSpeedMul: 0.82, yaw: Math.PI },
  { id: 'mo_11', x: -360, z: -10, cornerAngleDeg: 0, recommendedSpeedMul: 0.96, yaw: Math.PI },
  { id: 'mo_12', x: -340, z: -110, cornerAngleDeg: 25, recommendedSpeedMul: 0.82, yaw: Math.PI * 0.85 },
  { id: 'mo_13', x: -290, z: -165, cornerAngleDeg: 35, recommendedSpeedMul: 0.72, yaw: Math.PI * 0.65 },
  { id: 'mo_14', x: -210, z: -185, cornerAngleDeg: 25, recommendedSpeedMul: 0.82, yaw: Math.PI * 0.55 },
  { id: 'mo_15', x: -80, z: -195, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'mo_16', x: -12, z: -195, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
];

const RAW_ODYSSEY_GP_POINTS: RawWp[] = [
  { id: 'og_1', x: 0, z: 76, cornerAngleDeg: 0, recommendedSpeedMul: 0.92, yaw: 0 },
  { id: 'og_2', x: 0, z: 136, cornerAngleDeg: 75, recommendedSpeedMul: 0.6, yaw: Math.PI / 2 },
  { id: 'og_3', x: 180, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'og_4', x: 312, z: 144, cornerAngleDeg: 35, recommendedSpeedMul: 0.72, yaw: Math.PI * 0.78 },
  { id: 'og_5', x: 345, z: 115, cornerAngleDeg: 40, recommendedSpeedMul: 0.72, yaw: Math.PI },
  { id: 'og_6', x: 350, z: 45, cornerAngleDeg: 0, recommendedSpeedMul: 0.98, yaw: Math.PI },
  { id: 'og_7', x: 345, z: -65, cornerAngleDeg: 25, recommendedSpeedMul: 0.85, yaw: -Math.PI * 0.82 },
  { id: 'og_8', x: 305, z: -140, cornerAngleDeg: 35, recommendedSpeedMul: 0.74, yaw: -Math.PI * 0.65 },
  { id: 'og_9', x: 225, z: -175, cornerAngleDeg: 35, recommendedSpeedMul: 0.74, yaw: -Math.PI * 0.52 },
  { id: 'og_10', x: 120, z: -190, cornerAngleDeg: 10, recommendedSpeedMul: 0.95, yaw: -Math.PI / 2 },
  { id: 'og_11', x: 0, z: -195, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: -Math.PI / 2 },
  { id: 'og_12', x: -210, z: -185, cornerAngleDeg: 30, recommendedSpeedMul: 0.78, yaw: -Math.PI * 0.35 },
  { id: 'og_13', x: -290, z: -165, cornerAngleDeg: 35, recommendedSpeedMul: 0.72, yaw: -Math.PI * 0.2 },
  { id: 'og_14', x: -340, z: -110, cornerAngleDeg: 25, recommendedSpeedMul: 0.82, yaw: -0.15 },
  { id: 'og_15', x: -360, z: -10, cornerAngleDeg: 0, recommendedSpeedMul: 0.98, yaw: 0 },
  { id: 'og_16', x: -360, z: 95, cornerAngleDeg: 25, recommendedSpeedMul: 0.78, yaw: 0.35 },
  { id: 'og_17', x: -345, z: 130, cornerAngleDeg: 40, recommendedSpeedMul: 0.68, yaw: Math.PI * 0.38 },
  { id: 'og_18', x: -310, z: 144, cornerAngleDeg: 35, recommendedSpeedMul: 0.78, yaw: Math.PI / 2 },
  { id: 'og_19', x: -140, z: 144, cornerAngleDeg: 0, recommendedSpeedMul: 1.0, yaw: Math.PI / 2 },
  { id: 'og_20', x: -4, z: 144, cornerAngleDeg: 75, recommendedSpeedMul: 0.6, yaw: Math.PI },
  { id: 'og_21', x: 0, z: 68, cornerAngleDeg: 0, recommendedSpeedMul: 0.95, yaw: Math.PI },
];

const RING_ROAD_WAYPOINTS = buildWaypoints(RAW_RING_ROAD_POINTS, 7.0);
const GATE_RUN_WAYPOINTS = buildWaypoints(RAW_GATE_RUN_POINTS, 10.0);
const HIGHWAY_SPRINT_WAYPOINTS = buildWaypoints(RAW_HIGHWAY_SPRINT_POINTS, 11.0);
const MIDNIGHT_WAYPOINTS = buildWaypoints(RAW_MIDNIGHT_POINTS, 10.0);
const ODYSSEY_GP_WAYPOINTS = buildWaypoints(RAW_ODYSSEY_GP_POINTS, 10.0);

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
    startingGrid: [
      { slotIndex: 0, x: 2.0, z: 66.4, yaw: Math.PI / 2 },
      { slotIndex: 1, x: 0.0, z: 69.6, yaw: Math.PI / 2 },
      { slotIndex: 2, x: -3.5, z: 66.4, yaw: Math.PI / 2 },
      { slotIndex: 3, x: -5.5, z: 69.6, yaw: Math.PI / 2 },
    ],
    finishLine: { x: 6, z: 68, width: 7.4, dirX: 1, dirZ: 0 },
    totalLengthMeters: computeTrackLength(RING_ROAD_WAYPOINTS),
  },

  gate_run_circuit: {
    id: 'gate_run_circuit',
    name: 'Outer Countryside Circuit',
    trackVersion: 1,
    direction: 'ccw',
    width: 10.0,
    waypoints: GATE_RUN_WAYPOINTS,
    checkpoints: [
      { id: 'gr_cp_1', x: 150, z: 144, radius: 9.0, dirX: 1, dirZ: 0 },
      { id: 'gr_cp_2', x: 295, z: 144, radius: 9.5, dirX: 1, dirZ: 0 },
      { id: 'gr_cp_3', x: 350, z: 45, radius: 9.5, dirX: 0, dirZ: -1 },
      { id: 'gr_cp_4', x: 120, z: -190, radius: 9.5, dirX: -1, dirZ: 0 },
      { id: 'gr_cp_5', x: 0, z: -195, radius: 9.5, dirX: -1, dirZ: 0 },
      { id: 'gr_cp_6', x: -150, z: -190, radius: 9.5, dirX: -1, dirZ: 0 },
      { id: 'gr_cp_7', x: -360, z: -10, radius: 9.5, dirX: 0, dirZ: 1 },
      { id: 'gr_cp_8', x: -140, z: 144, radius: 9.5, dirX: 1, dirZ: 0 },
      { id: 'gr_cp_finish', x: -10, z: 144, radius: 9.5, dirX: 1, dirZ: 0, isFinishLine: true },
    ],
    startingGrid: [
      { slotIndex: 0, x: 10, z: 142.2, yaw: Math.PI / 2 },
      { slotIndex: 1, x: 7, z: 145.8, yaw: Math.PI / 2 },
      { slotIndex: 2, x: 4, z: 142.2, yaw: Math.PI / 2 },
      { slotIndex: 3, x: 1, z: 145.8, yaw: Math.PI / 2 },
    ],
    finishLine: { x: -10, z: 144, width: 11.0, dirX: 1, dirZ: 0 },
    totalLengthMeters: computeTrackLength(GATE_RUN_WAYPOINTS),
  },

  highway_sprint_p2p: {
    id: 'highway_sprint_p2p',
    name: 'Barbigha State Highway Sprint',
    trackVersion: 1,
    direction: 'ccw',
    isPointToPoint: true,
    width: 11.0,
    waypoints: HIGHWAY_SPRINT_WAYPOINTS,
    checkpoints: [
      { id: 'hs_cp_1', x: -140, z: 144, radius: 9.0, dirX: 1, dirZ: 0 },
      { id: 'hs_cp_2', x: 0, z: 144, radius: 9.0, dirX: 1, dirZ: 0 },
      { id: 'hs_cp_3', x: 180, z: 144, radius: 9.0, dirX: 1, dirZ: 0 },
      { id: 'hs_cp_4', x: 295, z: 144, radius: 9.5, dirX: 1, dirZ: 0 },
      { id: 'hs_cp_5', x: 345, z: 105, radius: 9.5, dirX: 0.1, dirZ: -0.99 },
      { id: 'hs_cp_finish', x: 350, z: 48, radius: 9.5, dirX: 0, dirZ: -1, isFinishLine: true },
    ],
    startingGrid: [
      { slotIndex: 0, x: -260, z: 142.2, yaw: Math.PI / 2 },
      { slotIndex: 1, x: -263, z: 145.8, yaw: Math.PI / 2 },
      { slotIndex: 2, x: -266, z: 142.2, yaw: Math.PI / 2 },
      { slotIndex: 3, x: -269, z: 145.8, yaw: Math.PI / 2 },
    ],
    finishLine: { x: 350, z: 48, width: 10.0, dirX: 0, dirZ: -1 },
    totalLengthMeters: computeTrackLength(HIGHWAY_SPRINT_WAYPOINTS, true),
  },

  midnight_odyssey_loop: {
    id: 'midnight_odyssey_loop',
    name: 'North Ridge Night Loop',
    trackVersion: 1,
    direction: 'cw',
    width: 10.0,
    waypoints: MIDNIGHT_WAYPOINTS,
    checkpoints: [
      { id: 'mo_cp_1', x: 115, z: -190, radius: 9.5, dirX: 0.98, dirZ: 0.15 },
      { id: 'mo_cp_2', x: 202, z: -115, radius: 9.5, dirX: -0.25, dirZ: 0.97 },
      { id: 'mo_cp_3', x: 185, z: 45, radius: 9.5, dirX: 0, dirZ: 1 },
      { id: 'mo_cp_4', x: 120, z: 144, radius: 9.5, dirX: -1, dirZ: 0 },
      { id: 'mo_cp_5', x: -140, z: 144, radius: 9.5, dirX: -1, dirZ: 0 },
      { id: 'mo_cp_6', x: -360, z: -10, radius: 9.5, dirX: 0, dirZ: -1 },
      { id: 'mo_cp_7', x: -150, z: -190, radius: 9.5, dirX: 1, dirZ: 0 },
      { id: 'mo_cp_finish', x: -12, z: -195, radius: 9.5, dirX: 1, dirZ: 0, isFinishLine: true },
    ],
    startingGrid: [
      { slotIndex: 0, x: 4, z: -196.8, yaw: Math.PI / 2 },
      { slotIndex: 1, x: 1, z: -193.2, yaw: Math.PI / 2 },
      { slotIndex: 2, x: -2, z: -196.8, yaw: Math.PI / 2 },
      { slotIndex: 3, x: -5, z: -193.2, yaw: Math.PI / 2 },
    ],
    finishLine: { x: -12, z: -195, width: 10.0, dirX: 1, dirZ: 0 },
    totalLengthMeters: computeTrackLength(MIDNIGHT_WAYPOINTS),
  },

  odyssey_grand_prix: {
    id: 'odyssey_grand_prix',
    name: 'Sheikhpura Odyssey GP',
    trackVersion: 1,
    direction: 'ccw',
    width: 10.0,
    waypoints: ODYSSEY_GP_WAYPOINTS,
    checkpoints: [
      { id: 'og_cp_1', x: 0, z: 126, radius: 9.0, dirX: 0, dirZ: 1 },
      { id: 'og_cp_2', x: 180, z: 144, radius: 9.5, dirX: 1, dirZ: 0 },
      { id: 'og_cp_3', x: 295, z: 144, radius: 9.5, dirX: 1, dirZ: 0 },
      { id: 'og_cp_4', x: 350, z: 45, radius: 9.5, dirX: 0, dirZ: -1 },
      { id: 'og_cp_5', x: 120, z: -190, radius: 9.5, dirX: -1, dirZ: 0 },
      { id: 'og_cp_6', x: 0, z: -195, radius: 9.5, dirX: -1, dirZ: 0 },
      { id: 'og_cp_7', x: -150, z: -190, radius: 9.5, dirX: -1, dirZ: 0 },
      { id: 'og_cp_8', x: -360, z: -10, radius: 9.5, dirX: 0, dirZ: 1 },
      { id: 'og_cp_9', x: -140, z: 144, radius: 9.5, dirX: 1, dirZ: 0 },
      { id: 'og_cp_finish', x: 0, z: 68, radius: 9.0, dirX: 0, dirZ: -1, isFinishLine: true },
    ],
    startingGrid: [
      { slotIndex: 0, x: 1.8, z: 63.5, yaw: 0 },
      { slotIndex: 1, x: -1.8, z: 60.5, yaw: 0 },
      { slotIndex: 2, x: 1.8, z: 57.5, yaw: 0 },
      { slotIndex: 3, x: -1.8, z: 54.5, yaw: 0 },
    ],
    finishLine: { x: 0, z: 68, width: 9.0, dirX: 0, dirZ: -1 },
    totalLengthMeters: computeTrackLength(ODYSSEY_GP_WAYPOINTS),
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
    name: 'Campus Championship',
    locationName: 'GEC Campus Ring Road',
    hubId: 'hub_gate',
    routeSummary: 'Tight 90° academic ring corners • Technical circuit',
    description:
      '2-lap technical campus circuit around the Academic Block, Hostels, and Pond.',
    trackId: 'ring_road_ccw',
    vehicleKind: 'motorcycle',
    raceMode: 'competitive',
    enabled: true,
    lapCount: 2,
    opponentCount: 3,
    opponentIds: ['aarav', 'riya', 'vikram'],
    defaultDifficulty: 'normal',
    unlockRequirement: { type: 'always', label: 'Open to all riders' },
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
    id: 'race_gate_run',
    name: 'The Gate Run',
    locationName: 'Gate Racing Hub (Outside Main Gate)',
    hubId: 'hub_gate',
    routeSummary: 'State highway, Mustard Bend, North Ridge & Chhoti Nadi Bridge',
    description:
      'Full countryside circuit starting outside the Main Entrance Gate with sweeping bends and overtakes.',
    trackId: 'gate_run_circuit',
    vehicleKind: 'motorcycle',
    raceMode: 'competitive',
    enabled: true,
    lapCount: 1,
    opponentCount: 3,
    opponentIds: ['aarav', 'riya', 'vikram'],
    defaultDifficulty: 'normal',
    unlockRequirement: { type: 'always', label: 'Open Gate Qualifier' },
    rewards: {
      firstCompletionXp: 200,
      firstWinXp: 150,
      categoryCompletionXp: 80,
      repeatCompletionXp: 55,
      categoryAwardKey: 'race_comp_moto_done',
      achievementId: 'ach_gate_runner',
    },
    trackVersion: 1,
    physicsVersion: RACE_PHYSICS_VERSION,
  },
  {
    id: 'race_highway_sprint',
    name: 'Highway Sprint',
    locationName: 'Kisan Dhaba → East Outpost',
    hubId: 'hub_dhaba',
    routeSummary: 'Point-to-point flat-out highway blast & fast East chicane',
    description:
      'High-speed point-to-point sprint from Kisan Dhaba across Chhoti Nadi Bridge to the East Highway Outpost.',
    trackId: 'highway_sprint_p2p',
    vehicleKind: 'motorcycle',
    raceMode: 'competitive',
    enabled: true,
    isPointToPoint: true,
    lapCount: 1,
    opponentCount: 3,
    opponentIds: ['vikram', 'riya', 'kabir'],
    defaultDifficulty: 'normal',
    unlockRequirement: {
      type: 'races_completed',
      minCompleted: 1,
      label: 'Complete 1 Ring Society race to unlock',
    },
    rewards: {
      firstCompletionXp: 220,
      firstWinXp: 160,
      categoryCompletionXp: 80,
      repeatCompletionXp: 60,
      categoryAwardKey: 'race_comp_moto_done',
    },
    trackVersion: 1,
    physicsVersion: RACE_PHYSICS_VERSION,
  },
  {
    id: 'race_midnight_odyssey',
    name: 'Midnight Odyssey',
    locationName: 'North Ridge Chowk (Night)',
    hubId: 'hub_ridge',
    routeSummary: 'Nighttime village link, dark paddy roads & headlight beams',
    description:
      'After-hours rural loop under headlamp beams against Kabir, Aarav, and Vikram.',
    trackId: 'midnight_odyssey_loop',
    vehicleKind: 'motorcycle',
    raceMode: 'competitive',
    enabled: true,
    forceNightMode: true,
    lapCount: 1,
    opponentCount: 3,
    opponentIds: ['aarav', 'vikram', 'kabir'],
    defaultDifficulty: 'hard',
    unlockRequirement: {
      type: 'races_completed',
      minCompleted: 2,
      label: 'Complete 2 distinct Ring Society races to unlock',
    },
    rewards: {
      firstCompletionXp: 280,
      firstWinXp: 200,
      categoryCompletionXp: 80,
      repeatCompletionXp: 75,
      categoryAwardKey: 'race_comp_moto_done',
      achievementId: 'ach_midnight_rider',
    },
    trackVersion: 1,
    physicsVersion: RACE_PHYSICS_VERSION,
  },
  {
    id: 'race_odyssey_gp',
    name: 'Odyssey Grand Prix',
    locationName: 'Campus Plaza → Countryside → Campus Finish',
    hubId: 'hub_gate',
    routeSummary: 'Championship route linking GEC campus, highway, bridge & outer loop',
    description:
      'The Ring Society championship: launch out of the Main Gate, conquer the outer countryside, and sprint back home.',
    trackId: 'odyssey_grand_prix',
    vehicleKind: 'motorcycle',
    raceMode: 'competitive',
    enabled: true,
    lapCount: 1,
    opponentCount: 3,
    opponentIds: ['aarav', 'riya', 'kabir'],
    defaultDifficulty: 'hard',
    unlockRequirement: {
      type: 'races_list',
      requiredRaceIds: ['race_gate_run', 'race_highway_sprint', 'race_midnight_odyssey'],
      label: 'Complete Gate Run, Highway Sprint & Midnight Odyssey',
    },
    rewards: {
      firstCompletionXp: 400,
      firstWinXp: 300,
      categoryCompletionXp: 80,
      repeatCompletionXp: 110,
      categoryAwardKey: 'race_comp_moto_done',
      achievementId: 'ach_odyssey_champion',
    },
    trackVersion: 1,
    physicsVersion: RACE_PHYSICS_VERSION,
  },
  {
    id: 'race_ring_road_cycle_cup',
    name: 'Ring Road Cycle Cup',
    locationName: 'GEC Campus Ring Road',
    hubId: 'hub_gate',
    routeSummary: '1-lap endurance bicycle race',
    description: '1-lap endurance bicycle race along the campus Ring Road.',
    trackId: 'ring_road_ccw',
    vehicleKind: 'bicycle',
    raceMode: 'competitive',
    enabled: false,
    disabledReason: 'Locked until Motorcycle GP vertical slice is verified in live gameplay.',
    lapCount: 1,
    opponentCount: 3,
    opponentIds: ['aarav', 'riya', 'vikram'],
    defaultDifficulty: 'normal',
    unlockRequirement: { type: 'always', label: 'Unavailable' },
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
    locationName: 'GEC Campus Ring Road',
    hubId: 'hub_gate',
    routeSummary: '2-lap compact car race',
    description: '2-lap compact car race against 3 campus drivers.',
    trackId: 'ring_road_ccw',
    vehicleKind: 'car',
    raceMode: 'competitive',
    enabled: false,
    disabledReason: 'Locked until Motorcycle GP vertical slice is verified in live gameplay.',
    lapCount: 2,
    opponentCount: 3,
    opponentIds: ['aarav', 'riya', 'vikram'],
    defaultDifficulty: 'normal',
    unlockRequirement: { type: 'always', label: 'Unavailable' },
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
  if (Math.abs(x) <= 45 + margin && (Math.abs(z - 68) <= halfW || Math.abs(z + 64) <= halfW)) {
    return true;
  }
  if (z >= -67 - margin && z <= 71 + margin && (Math.abs(x - 42) <= halfW || Math.abs(x + 42) <= halfW)) {
    return true;
  }
  return false;
}
