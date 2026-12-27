import { create } from 'zustand';
import { gameEvents } from '../events/gameEvents';
import {
  AI_OPPONENT_PRESETS,
  COMPETITIVE_RACES,
  RACE_TRACKS,
} from './raceTracks';
import {
  CompetitiveRaceState,
  makeVersionedRecordKey,
  RaceDifficulty,
  RaceParticipantSnapshot,
} from './raceTypes';

export const VALID_RACE_TRANSITIONS: Record<CompetitiveRaceState, CompetitiveRaceState[]> = {
  AVAILABLE: ['CONFIGURING', 'PREPARING'],
  CONFIGURING: ['PREPARING', 'AVAILABLE', 'CANCELLED'],
  PREPARING: ['COUNTDOWN', 'CANCELLED'],
  COUNTDOWN: ['RACING', 'CANCELLED'],
  RACING: ['FINISHED', 'CANCELLED'],
  FINISHED: ['PREPARING', 'AVAILABLE'],
  CANCELLED: ['AVAILABLE', 'PREPARING'],
};

export function canTransitionRaceState(
  from: CompetitiveRaceState,
  to: CompetitiveRaceState
): boolean {
  if (from === to) return false;
  return VALID_RACE_TRANSITIONS[from].includes(to);
}

/**
 * Mutable runtime bridge (zero React re-renders per frame) for:
 * - Countdown freeze / grid warp signals in VehicleController
 * - Lightweight NPC ring-road yielding during active races
 * - F2 DEV-ONLY racing diagnostics panel & visualizers
 */
export const liveRaceRuntime = {
  active: false,
  isCountdown: false,
  freezePlayerVehicle: false,
  pendingPlayerGridPos: null as { x: number; y: number; z: number; yaw: number } | null,
  activeRaceId: null as string | null,
  elapsedMs: 0,
  participants: [] as RaceParticipantSnapshot[],
};

export interface RaceFinishSummary {
  raceId: string;
  raceName: string;
  difficulty: RaceDifficulty;
  playerRank: number;
  playerTimeMs: number;
  isNewBest: boolean;
  previousBestMs: number | null;
  xpEarned: number;
  rewardLabels: string[];
  standings: RaceParticipantSnapshot[];
  recordKey: string;
}

interface CompetitiveRaceStoreState {
  raceState: CompetitiveRaceState;
  activeRaceId: string | null;
  selectedDifficulty: RaceDifficulty;
  countdownSec: number;
  elapsedMs: number;
  lapCount: number;
  playerRank: number;
  playerLap: number;
  playerNextCheckpoint: number;
  playerTotalCheckpoints: number;
  playerWrongWay: boolean;
  cancelReason: string | null;
  participants: RaceParticipantSnapshot[];
  finishSummary: RaceFinishSummary | null;

  setDifficulty: (d: RaceDifficulty) => void;
  transitionTo: (next: CompetitiveRaceState) => boolean;
  prepareRace: (raceId: string, difficulty?: RaceDifficulty) => boolean;
  beginCountdown: () => boolean;
  setCountdownSec: (sec: number) => void;
  beginRacing: () => boolean;
  syncHudSnapshot: (params: {
    elapsedMs: number;
    playerRank: number;
    playerLap: number;
    playerNextCheckpoint: number;
    playerWrongWay: boolean;
    participants: RaceParticipantSnapshot[];
  }) => void;
  finishRace: (summary: RaceFinishSummary) => boolean;
  cancelRace: (reason?: string) => void;
  returnToCampus: () => void;
}

function buildInitialParticipants(raceId: string): RaceParticipantSnapshot[] {
  const def = COMPETITIVE_RACES.find((r) => r.id === raceId);
  const track = def ? RACE_TRACKS[def.trackId] : RACE_TRACKS.ring_road_ccw;
  const grid = track.startingGrid;

  const list: RaceParticipantSnapshot[] = [];
  // 3 AI opponents on slots 0..2, player on slot 3 (rewarding overtakes from the back!)
  for (let i = 0; i < (def?.opponentCount ?? 3); i++) {
    const preset = AI_OPPONENT_PRESETS[i];
    const slot = grid[i % grid.length];
    list.push({
      id: preset.id,
      name: preset.name,
      isPlayer: false,
      accentColor: preset.accentColor,
      x: slot.x,
      z: slot.z,
      yaw: slot.yaw,
      speedMs: 0,
      lap: 1,
      lastCheckpointIndex: -1,
      nextCheckpointIndex: 0,
      segmentProgress: 0,
      totalProgress: 0,
      rank: i + 1,
      finished: false,
      finishTimeMs: null,
      wrongWay: false,
      stuckTimer: 0,
      recoveryCount: 0,
      aiTargetSpeedMs: 0,
      aiSteerInput: 0,
      aiState: 'waiting',
    });
  }

  const pSlot = grid[Math.min(3, grid.length - 1)];
  list.push({
    id: 'player',
    name: 'You',
    isPlayer: true,
    accentColor: '#c83e37',
    x: pSlot.x,
    z: pSlot.z,
    yaw: pSlot.yaw,
    speedMs: 0,
    lap: 1,
    lastCheckpointIndex: -1,
    nextCheckpointIndex: 0,
    segmentProgress: 0,
    totalProgress: 0,
    rank: list.length + 1,
    finished: false,
    finishTimeMs: null,
    wrongWay: false,
    stuckTimer: 0,
    recoveryCount: 0,
    aiTargetSpeedMs: 0,
    aiSteerInput: 0,
    aiState: 'waiting',
  });

  return list;
}

export const useRaceStore = create<CompetitiveRaceStoreState>((set, get) => ({
  raceState: 'AVAILABLE',
  activeRaceId: null,
  selectedDifficulty: 'normal',
  countdownSec: 3,
  elapsedMs: 0,
  lapCount: 2,
  playerRank: 4,
  playerLap: 1,
  playerNextCheckpoint: 1,
  playerTotalCheckpoints: 6,
  playerWrongWay: false,
  cancelReason: null,
  participants: [],
  finishSummary: null,

  setDifficulty: (selectedDifficulty) => set({ selectedDifficulty }),

  transitionTo: (next) => {
    const cur = get().raceState;
    if (!canTransitionRaceState(cur, next)) return false;
    set({ raceState: next });
    return true;
  },

  prepareRace: (raceId, difficulty) => {
    const cur = get().raceState;
    if (!canTransitionRaceState(cur, 'PREPARING')) return false;
    const def = COMPETITIVE_RACES.find((r) => r.id === raceId);
    if (!def || !def.enabled) return false;
    const track = RACE_TRACKS[def.trackId];
    if (!track) return false;

    const diff = difficulty ?? get().selectedDifficulty;
    const participants = buildInitialParticipants(raceId);
    const pSlot = track.startingGrid[Math.min(3, track.startingGrid.length - 1)];

    liveRaceRuntime.active = true;
    liveRaceRuntime.isCountdown = true;
    liveRaceRuntime.freezePlayerVehicle = true;
    liveRaceRuntime.activeRaceId = raceId;
    liveRaceRuntime.elapsedMs = 0;
    liveRaceRuntime.participants = participants;
    liveRaceRuntime.pendingPlayerGridPos = {
      x: pSlot.x,
      y: 0.92,
      z: pSlot.z,
      yaw: pSlot.yaw,
    };

    set({
      raceState: 'PREPARING',
      activeRaceId: raceId,
      selectedDifficulty: diff,
      countdownSec: 3,
      elapsedMs: 0,
      lapCount: def.lapCount,
      playerRank: participants.length,
      playerLap: 1,
      playerNextCheckpoint: 1,
      playerTotalCheckpoints: track.checkpoints.length,
      playerWrongWay: false,
      cancelReason: null,
      participants,
      finishSummary: null,
    });
    return true;
  },

  beginCountdown: () => {
    if (!canTransitionRaceState(get().raceState, 'COUNTDOWN')) return false;
    liveRaceRuntime.isCountdown = true;
    liveRaceRuntime.freezePlayerVehicle = true;
    set({ raceState: 'COUNTDOWN', countdownSec: 3 });
    return true;
  },

  setCountdownSec: (countdownSec) => set({ countdownSec }),

  beginRacing: () => {
    if (!canTransitionRaceState(get().raceState, 'RACING')) return false;
    liveRaceRuntime.isCountdown = false;
    liveRaceRuntime.freezePlayerVehicle = false;
    set({ raceState: 'RACING', countdownSec: 0 });
    return true;
  },

  syncHudSnapshot: (params) => {
    set({
      elapsedMs: params.elapsedMs,
      playerRank: params.playerRank,
      playerLap: params.playerLap,
      playerNextCheckpoint: params.playerNextCheckpoint,
      playerWrongWay: params.playerWrongWay,
      participants: params.participants,
    });
  },

  finishRace: (summary) => {
    if (!canTransitionRaceState(get().raceState, 'FINISHED')) return false;
    liveRaceRuntime.freezePlayerVehicle = false;
    liveRaceRuntime.isCountdown = false;
    set({
      raceState: 'FINISHED',
      finishSummary: summary,
      elapsedMs: summary.playerTimeMs,
      playerRank: summary.playerRank,
      participants: summary.standings,
    });
    gameEvents.emit('RACE_COMPLETED', summary.raceId, {
      elapsedMs: summary.playerTimeMs,
      rank: summary.playerRank,
      difficulty: summary.difficulty,
    });
    return true;
  },

  cancelRace: (reason) => {
    liveRaceRuntime.active = false;
    liveRaceRuntime.isCountdown = false;
    liveRaceRuntime.freezePlayerVehicle = false;
    liveRaceRuntime.pendingPlayerGridPos = null;
    liveRaceRuntime.activeRaceId = null;
    liveRaceRuntime.elapsedMs = 0;
    liveRaceRuntime.participants = [];

    set({
      raceState: 'CANCELLED',
      activeRaceId: null,
      countdownSec: 3,
      elapsedMs: 0,
      playerWrongWay: false,
      cancelReason: reason ?? null,
      participants: [],
      finishSummary: null,
    });
  },

  returnToCampus: () => {
    liveRaceRuntime.active = false;
    liveRaceRuntime.isCountdown = false;
    liveRaceRuntime.freezePlayerVehicle = false;
    liveRaceRuntime.pendingPlayerGridPos = null;
    liveRaceRuntime.activeRaceId = null;
    liveRaceRuntime.elapsedMs = 0;
    liveRaceRuntime.participants = [];

    set({
      raceState: 'AVAILABLE',
      activeRaceId: null,
      countdownSec: 3,
      elapsedMs: 0,
      playerWrongWay: false,
      cancelReason: null,
      participants: [],
      finishSummary: null,
    });
  },
}));

export { makeVersionedRecordKey };
