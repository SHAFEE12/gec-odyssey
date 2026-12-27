import { create } from 'zustand';
import { gameEvents } from '../events/gameEvents';
import { formatCampusTime, liveCampusClock } from '../simulation/campusClock';
import { useGameStore } from '../state/gameStore';
import {
  COMPETITIVE_RACES,
  RACE_TRACKS,
} from './raceTracks';
import { RING_SOCIETY_RIDERS } from './ringSociety';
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
 * - Slipstream drafting boost in VehicleController
 * - Cinematic intro / finish camera sweeps in CameraController
 * - Lightweight NPC ring-road yielding during active races
 */
export const liveRaceRuntime = {
  active: false,
  isCountdown: false,
  freezePlayerVehicle: false,
  pendingPlayerGridPos: null as { x: number; y: number; z: number; yaw: number } | null,
  activeRaceId: null as string | null,
  forceNightMode: false,
  elapsedMs: 0,
  playerSlipstream: 0,
  introCinematicActive: false,
  finishCinematicActive: false,
  participants: [] as RaceParticipantSnapshot[],
};

export interface RaceFinishSummary {
  raceId: string;
  raceName: string;
  difficulty: RaceDifficulty;
  playerRank: number;
  playerTimeMs: number;
  bestLapMs: number | null;
  isNewBest: boolean;
  previousBestMs: number | null;
  xpEarned: number;
  rewardLabels: string[];
  newlyUnlockedRaces: string[];
  clubRankTitle: string;
  standings: RaceParticipantSnapshot[];
  recordKey: string;
}

interface CompetitiveRaceStoreState {
  raceState: CompetitiveRaceState;
  isSelectionOpen: boolean;
  activeHubId: string | null;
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
  playerSlipstream: number;
  missedCheckpointHint: boolean;
  cancelReason: string | null;
  participants: RaceParticipantSnapshot[];
  finishSummary: RaceFinishSummary | null;
  previousTotalMinutesBeforeNightRace: number | null;

  openSelection: (hubId: string) => void;
  closeSelection: () => void;
  setDifficulty: (d: RaceDifficulty) => void;
  transitionTo: (next: CompetitiveRaceState) => boolean;
  prepareRace: (raceId: string, difficulty?: RaceDifficulty) => boolean;
  beginCountdown: () => boolean;
  setCountdownSec: (sec: number) => void;
  beginRacing: () => boolean;
  skipIntroCinematic: () => void;
  syncHudSnapshot: (params: {
    elapsedMs: number;
    playerRank: number;
    playerLap: number;
    playerNextCheckpoint: number;
    playerWrongWay: boolean;
    playerSlipstream: number;
    missedCheckpointHint: boolean;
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
  const oppIds = def?.opponentIds ?? ['aarav', 'riya', 'vikram'];

  const list: RaceParticipantSnapshot[] = [];
  for (let i = 0; i < (def?.opponentCount ?? 3); i++) {
    const riderId = oppIds[i % oppIds.length];
    const rider = RING_SOCIETY_RIDERS[riderId];
    const slot = grid[i % grid.length];
    list.push({
      id: `ai_${rider.id}_${i}`,
      name: rider.name,
      isPlayer: false,
      accentColor: rider.accentColor,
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
      bestLapMs: null,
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
    bestLapMs: null,
    wrongWay: false,
    stuckTimer: 0,
    recoveryCount: 0,
    aiTargetSpeedMs: 0,
    aiSteerInput: 0,
    aiState: 'waiting',
  });

  return list;
}

function restoreClockIfNeeded(prevMinutes: number | null): void {
  if (prevMinutes !== null) {
    liveCampusClock.totalMinutes = prevMinutes;
    useGameStore.getState().setClockDisplay(formatCampusTime(prevMinutes));
  }
}

export const useRaceStore = create<CompetitiveRaceStoreState>((set, get) => ({
  raceState: 'AVAILABLE',
  isSelectionOpen: false,
  activeHubId: null,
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
  playerSlipstream: 0,
  missedCheckpointHint: false,
  cancelReason: null,
  participants: [],
  finishSummary: null,
  previousTotalMinutesBeforeNightRace: null,

  openSelection: (hubId) => set({ isSelectionOpen: true, activeHubId: hubId }),
  closeSelection: () => set({ isSelectionOpen: false }),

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

    let prevMinutes = get().previousTotalMinutesBeforeNightRace;
    if (def.forceNightMode) {
      if (prevMinutes === null) {
        prevMinutes = liveCampusClock.totalMinutes;
      }
      liveCampusClock.totalMinutes = 23 * 60;
      useGameStore.getState().setClockDisplay(formatCampusTime(23 * 60));
    } else if (prevMinutes !== null) {
      restoreClockIfNeeded(prevMinutes);
      prevMinutes = null;
    }

    liveRaceRuntime.active = true;
    liveRaceRuntime.isCountdown = true;
    liveRaceRuntime.freezePlayerVehicle = true;
    liveRaceRuntime.activeRaceId = raceId;
    liveRaceRuntime.forceNightMode = Boolean(def.forceNightMode);
    liveRaceRuntime.elapsedMs = 0;
    liveRaceRuntime.playerSlipstream = 0;
    liveRaceRuntime.introCinematicActive = true;
    liveRaceRuntime.finishCinematicActive = false;
    liveRaceRuntime.participants = participants;
    liveRaceRuntime.pendingPlayerGridPos = {
      x: pSlot.x,
      y: 0.92,
      z: pSlot.z,
      yaw: pSlot.yaw,
    };

    set({
      isSelectionOpen: false,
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
      playerSlipstream: 0,
      missedCheckpointHint: false,
      cancelReason: null,
      participants,
      finishSummary: null,
      previousTotalMinutesBeforeNightRace: prevMinutes,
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
    liveRaceRuntime.introCinematicActive = false;
    set({ raceState: 'RACING', countdownSec: 0 });
    return true;
  },

  skipIntroCinematic: () => {
    liveRaceRuntime.introCinematicActive = false;
  },

  syncHudSnapshot: (params) => {
    set({
      elapsedMs: params.elapsedMs,
      playerRank: params.playerRank,
      playerLap: params.playerLap,
      playerNextCheckpoint: params.playerNextCheckpoint,
      playerWrongWay: params.playerWrongWay,
      playerSlipstream: params.playerSlipstream,
      missedCheckpointHint: params.missedCheckpointHint,
      participants: params.participants,
    });
  },

  finishRace: (summary) => {
    if (!canTransitionRaceState(get().raceState, 'FINISHED')) return false;
    liveRaceRuntime.freezePlayerVehicle = false;
    liveRaceRuntime.isCountdown = false;
    liveRaceRuntime.introCinematicActive = false;
    liveRaceRuntime.finishCinematicActive = true;
    liveRaceRuntime.playerSlipstream = 0;
    set({
      raceState: 'FINISHED',
      finishSummary: summary,
      elapsedMs: summary.playerTimeMs,
      playerRank: summary.playerRank,
      playerSlipstream: 0,
      missedCheckpointHint: false,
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
    restoreClockIfNeeded(get().previousTotalMinutesBeforeNightRace);
    liveRaceRuntime.active = false;
    liveRaceRuntime.isCountdown = false;
    liveRaceRuntime.freezePlayerVehicle = false;
    liveRaceRuntime.pendingPlayerGridPos = null;
    liveRaceRuntime.activeRaceId = null;
    liveRaceRuntime.forceNightMode = false;
    liveRaceRuntime.elapsedMs = 0;
    liveRaceRuntime.playerSlipstream = 0;
    liveRaceRuntime.introCinematicActive = false;
    liveRaceRuntime.finishCinematicActive = false;
    liveRaceRuntime.participants = [];

    set({
      raceState: 'CANCELLED',
      activeRaceId: null,
      countdownSec: 3,
      elapsedMs: 0,
      playerWrongWay: false,
      playerSlipstream: 0,
      missedCheckpointHint: false,
      cancelReason: reason ?? null,
      participants: [],
      finishSummary: null,
      previousTotalMinutesBeforeNightRace: null,
    });
  },

  returnToCampus: () => {
    restoreClockIfNeeded(get().previousTotalMinutesBeforeNightRace);
    liveRaceRuntime.active = false;
    liveRaceRuntime.isCountdown = false;
    liveRaceRuntime.freezePlayerVehicle = false;
    liveRaceRuntime.pendingPlayerGridPos = null;
    liveRaceRuntime.activeRaceId = null;
    liveRaceRuntime.forceNightMode = false;
    liveRaceRuntime.elapsedMs = 0;
    liveRaceRuntime.playerSlipstream = 0;
    liveRaceRuntime.introCinematicActive = false;
    liveRaceRuntime.finishCinematicActive = false;
    liveRaceRuntime.participants = [];

    set({
      raceState: 'AVAILABLE',
      activeRaceId: null,
      countdownSec: 3,
      elapsedMs: 0,
      playerWrongWay: false,
      playerSlipstream: 0,
      missedCheckpointHint: false,
      cancelReason: null,
      participants: [],
      finishSummary: null,
      previousTotalMinutesBeforeNightRace: null,
    });
  },
}));

export { makeVersionedRecordKey };
