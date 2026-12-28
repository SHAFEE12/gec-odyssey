import { create } from 'zustand';
import { GameEvent, gameEvents } from '../events/gameEvents';
import { RACE_PHYSICS_VERSION } from '../vehicles/vehicleDynamics';
import {
  makeVersionedRecordKey,
  RaceDifficulty,
  RaceMode,
  VersionedRaceRecord,
} from '../racing/raceTypes';
import { COMPETITIVE_RACES } from '../racing/raceTracks';
import { computeClubRank, evaluateRaceUnlock } from '../racing/ringSociety';
import { VehicleKind } from '../vehicles/vehicleTypes';
import {
  ACHIEVEMENTS,
  CAMPUS_RACES,
  computeLevel,
  MISSIONS,
} from './missionData';
import { MissionStatus } from './missionTypes';

const SAVE_KEY = 'gec_odyssey_save_v1';
const SAVE_VERSION = 1;

interface PersistedSaveV1 {
  version: number;
  xp: number;
  missionStatuses: Record<string, MissionStatus>;
  completedObjectives: Record<string, string[]>;
  discoveredLandmarks: string[];
  unlockedAchievements: string[];
  awardedIds: string[];
  raceBestMs: Record<string, number>;
  raceBestPhysicsVersion: Record<string, number>;
  versionedRaceRecords: Record<string, VersionedRaceRecord>;
  completedCompetitiveRaces: string[];
  competitiveRaceWins: number;
  lastRaceId: string | null;
  lastRaceWon: boolean | null;
  discoveredExternalLocations: string[];
}

const DEFAULT_SAVE: PersistedSaveV1 = {
  version: SAVE_VERSION,
  xp: 0,
  missionStatuses: {
    mission_first_day: 'ACTIVE',
    mission_explorer: 'ACTIVE',
    mission_ring_society: 'ACTIVE',
  },
  completedObjectives: {},
  discoveredLandmarks: [],
  unlockedAchievements: [],
  awardedIds: [],
  raceBestMs: {},
  raceBestPhysicsVersion: {},
  versionedRaceRecords: {},
  completedCompetitiveRaces: [],
  competitiveRaceWins: 0,
  lastRaceId: null,
  lastRaceWon: null,
  discoveredExternalLocations: [],
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function parseProgressionSave(raw: string | null): PersistedSaveV1 {
  try {
    if (!raw) return DEFAULT_SAVE;
    const parsed = JSON.parse(raw) as Partial<PersistedSaveV1>;
    if (!isPlainObject(parsed) || parsed.version !== SAVE_VERSION) {
      return DEFAULT_SAVE;
    }
    return {
      version: SAVE_VERSION,
      xp: typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) ? Math.max(0, parsed.xp) : 0,
      missionStatuses: isPlainObject(parsed.missionStatuses)
        ? { ...DEFAULT_SAVE.missionStatuses, ...(parsed.missionStatuses as Record<string, MissionStatus>) }
        : { ...DEFAULT_SAVE.missionStatuses },
      completedObjectives: isPlainObject(parsed.completedObjectives)
        ? (parsed.completedObjectives as Record<string, string[]>)
        : {},
      discoveredLandmarks: Array.isArray(parsed.discoveredLandmarks)
        ? Array.from(new Set(parsed.discoveredLandmarks.filter((v) => typeof v === 'string')))
        : [],
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? Array.from(new Set(parsed.unlockedAchievements.filter((v) => typeof v === 'string')))
        : [],
      awardedIds: Array.isArray(parsed.awardedIds)
        ? Array.from(new Set(parsed.awardedIds.filter((v) => typeof v === 'string')))
        : [],
      raceBestMs: isPlainObject(parsed.raceBestMs)
        ? (parsed.raceBestMs as Record<string, number>)
        : {},
      raceBestPhysicsVersion: isPlainObject(parsed.raceBestPhysicsVersion)
        ? (parsed.raceBestPhysicsVersion as Record<string, number>)
        : {},
      versionedRaceRecords: isPlainObject(parsed.versionedRaceRecords)
        ? (parsed.versionedRaceRecords as Record<string, VersionedRaceRecord>)
        : {},
      completedCompetitiveRaces: Array.isArray(parsed.completedCompetitiveRaces)
        ? Array.from(new Set(parsed.completedCompetitiveRaces.filter((v) => typeof v === 'string')))
        : [],
      competitiveRaceWins:
        typeof parsed.competitiveRaceWins === 'number' && Number.isFinite(parsed.competitiveRaceWins)
          ? Math.max(0, parsed.competitiveRaceWins)
          : 0,
      lastRaceId: typeof parsed.lastRaceId === 'string' ? parsed.lastRaceId : null,
      lastRaceWon: typeof parsed.lastRaceWon === 'boolean' ? parsed.lastRaceWon : null,
      discoveredExternalLocations: Array.isArray(parsed.discoveredExternalLocations)
        ? Array.from(new Set(parsed.discoveredExternalLocations.filter((v) => typeof v === 'string')))
        : [],
    };
  } catch {
    return DEFAULT_SAVE;
  }
}

function loadSave(): PersistedSaveV1 {
  try {
    return parseProgressionSave(localStorage.getItem(SAVE_KEY));
  } catch {
    return DEFAULT_SAVE;
  }
}

function writeSave(save: PersistedSaveV1): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore quota/private-mode errors
  }
}

export interface MissionToast {
  id: number;
  kind: 'objective' | 'mission' | 'landmark' | 'achievement' | 'race';
  title: string;
  subtitle: string;
}

export interface ActiveRaceState {
  raceId: string;
  phase: 'countdown' | 'racing';
  countdownSec: number;
  elapsedMs: number;
  checkpointIndex: number;
}

interface ProgressionState extends PersistedSaveV1 {
  level: number;
  progressPct: number;
  isJournalOpen: boolean;
  activeMissionId: string;
  activeRace: ActiveRaceState | null;
  toast: MissionToast | null;
  benchmarkIsolation: boolean;

  setBenchmarkIsolation: (active: boolean) => void;
  toggleJournal: () => void;
  setJournalOpen: (open: boolean) => void;
  clearToast: () => void;
  pushToast: (kind: MissionToast['kind'], title: string, subtitle: string) => void;
  awardCombatMilestone: (id: 'training' | 'victory' | 'defense' | 'multiplayer' | 'championship') => boolean;
  awardStoryXp: (rewardId: string, amount: number, title?: string) => boolean;

  startRace: (raceId: string) => void;
  tickRaceCountdown: (sec: number) => void;
  beginRaceTimer: () => void;
  updateRaceElapsed: (ms: number) => void;
  advanceRaceCheckpoint: () => void;
  cancelRace: () => void;
  recordCompetitiveRaceResult: (params: {
    raceId: string;
    trackVersion: number;
    vehicleKind: VehicleKind;
    physicsVersion: number;
    raceMode: RaceMode;
    difficulty: RaceDifficulty;
    elapsedMs: number;
    bestLapMs?: number | null;
    rank: number;
    firstCompletionXp: number;
    firstWinXp: number;
    categoryCompletionXp: number;
    repeatCompletionXp: number;
    categoryAwardKey: string;
    achievementId?: string;
  }) => {
    isNewBest: boolean;
    previousBestMs: number | null;
    xpEarned: number;
    rewardLabels: string[];
    recordKey: string;
    newlyUnlockedRaces: string[];
    clubRankTitle: string;
  };
  discoverExternalLocation: (locId: string, label: string) => void;

  handleGameEvent: (event: GameEvent) => void;
  resetAllProgress: () => void;
}

const initialSave = loadSave();
const initialLevel = computeLevel(initialSave.xp);
let toastCounter = 0;

function persist(s: ProgressionState): void {
  if (s.benchmarkIsolation) return;
  writeSave({
    version: SAVE_VERSION,
    xp: s.xp,
    missionStatuses: s.missionStatuses,
    completedObjectives: s.completedObjectives,
    discoveredLandmarks: s.discoveredLandmarks,
    unlockedAchievements: s.unlockedAchievements,
    awardedIds: s.awardedIds,
    raceBestMs: s.raceBestMs,
    raceBestPhysicsVersion: s.raceBestPhysicsVersion,
    versionedRaceRecords: s.versionedRaceRecords,
    completedCompetitiveRaces: s.completedCompetitiveRaces,
    competitiveRaceWins: s.competitiveRaceWins,
    lastRaceId: s.lastRaceId,
    lastRaceWon: s.lastRaceWon,
    discoveredExternalLocations: s.discoveredExternalLocations,
  });
}

export const useProgressionStore = create<ProgressionState>((set, get) => ({
  ...initialSave,
  level: initialLevel.level,
  progressPct: initialLevel.progressPct,
  isJournalOpen: false,
  activeMissionId: 'mission_first_day',
  activeRace: null,
  toast: null,
  benchmarkIsolation: false,

  setBenchmarkIsolation: (benchmarkIsolation) => set({ benchmarkIsolation }),
  toggleJournal: () => set((s) => ({ isJournalOpen: !s.isJournalOpen })),
  setJournalOpen: (isJournalOpen) => set({ isJournalOpen }),
  clearToast: () => set({ toast: null }),
  pushToast: (kind, title, subtitle) => {
    toastCounter += 1;
    set({ toast: { id: toastCounter, kind, title, subtitle } });
  },
  awardCombatMilestone: id => {
    const key = `combat_${id}`;
    const s = get();
    if (s.benchmarkIsolation || s.awardedIds.includes(key)) return false;
    const rewards = { training: 50, victory: 100, defense: 40, multiplayer: 75, championship: 250 };
    const labels = { training: 'First training', victory: 'First victory', defense: 'First defense',
      multiplayer: 'First multiplayer match', championship: 'Campus champion' };
    const xp = s.xp + rewards[id], lvl = computeLevel(xp);
    set({ xp, level: lvl.level, progressPct: lvl.progressPct,
      awardedIds: [...s.awardedIds, key], unlockedAchievements: [...s.unlockedAchievements, key] });
    persist(get());
    get().pushToast('achievement', labels[id], `+${rewards[id]} XP`);
    return true;
  },
  awardStoryXp: (rewardId, amount, title) => {
    const key = `story_${rewardId}`;
    const s = get();
    if (s.benchmarkIsolation || !Number.isFinite(amount) || amount <= 0 || s.awardedIds.includes(key)) {
      return false;
    }
    const xp = s.xp + Math.round(amount);
    const lvl = computeLevel(xp);
    set({
      xp,
      level: lvl.level,
      progressPct: lvl.progressPct,
      awardedIds: [...s.awardedIds, key],
    });
    persist(get());
    if (title) {
      get().pushToast('objective', title, `+${Math.round(amount)} XP`);
    }
    return true;
  },

  startRace: (raceId) =>
    set({
      activeRace: {
        raceId,
        phase: 'countdown',
        countdownSec: 3,
        elapsedMs: 0,
        checkpointIndex: 0,
      },
    }),

  tickRaceCountdown: (sec) =>
    set((s) =>
      s.activeRace ? { activeRace: { ...s.activeRace, countdownSec: sec } } : s
    ),

  beginRaceTimer: () =>
    set((s) =>
      s.activeRace
        ? { activeRace: { ...s.activeRace, phase: 'racing', countdownSec: 0 } }
        : s
    ),

  updateRaceElapsed: (ms) =>
    set((s) =>
      s.activeRace ? { activeRace: { ...s.activeRace, elapsedMs: ms } } : s
    ),

  advanceRaceCheckpoint: () => {
    const s = get();
    if (s.benchmarkIsolation) return;
    const raceState = s.activeRace;
    if (!raceState || raceState.phase !== 'racing') return;
    const def = CAMPUS_RACES.find((r) => r.id === raceState.raceId);
    if (!def) return;

    const nextIdx = raceState.checkpointIndex + 1;
    if (nextIdx >= def.checkpoints.length) {
      // Race completed!
      const elapsed = raceState.elapsedMs;
      const prevBest = s.raceBestMs[def.id];
      const prevVersion = s.raceBestPhysicsVersion[def.id] ?? 1;
      const isNewBest = prevBest === undefined || elapsed < prevBest || prevVersion < RACE_PHYSICS_VERSION;
      const raceBestMs = isNewBest ? { ...s.raceBestMs, [def.id]: elapsed } : s.raceBestMs;
      const raceBestPhysicsVersion = isNewBest
        ? { ...s.raceBestPhysicsVersion, [def.id]: RACE_PHYSICS_VERSION }
        : s.raceBestPhysicsVersion;
      const awardKey = `race_first_${def.id}`;
      let xp = s.xp;
      const awardedIds = [...s.awardedIds];
      const unlockedAchievements = [...s.unlockedAchievements];

      if (!awardedIds.includes(awardKey)) {
        awardedIds.push(awardKey);
        xp += def.xpReward;
      }
      if (!unlockedAchievements.includes('ach_racer')) {
        unlockedAchievements.push('ach_racer');
        const ach = ACHIEVEMENTS.find((a) => a.id === 'ach_racer');
        if (ach) xp += ach.xpBonus;
      }
      const lvl = computeLevel(xp);

      set({
        activeRace: null,
        raceBestMs,
        raceBestPhysicsVersion,
        xp,
        level: lvl.level,
        progressPct: lvl.progressPct,
        awardedIds,
        unlockedAchievements,
      });
      persist(get());
      const secs = (elapsed / 1000).toFixed(2);
      get().pushToast(
        'race',
        isNewBest ? `NEW BEST: ${secs}s` : `RACE FINISHED: ${secs}s`,
        `${def.name} complete!`
      );
      gameEvents.emit('RACE_COMPLETED', def.id, { elapsedMs: elapsed });
    } else {
      set({ activeRace: { ...raceState, checkpointIndex: nextIdx } });
      gameEvents.emit('CHECKPOINT_REACHED', def.checkpoints[raceState.checkpointIndex].id);
    }
  },

  cancelRace: () => set({ activeRace: null }),

  recordCompetitiveRaceResult: (params) => {
    const s = get();
    const recordKey = makeVersionedRecordKey({
      raceId: params.raceId,
      trackVersion: params.trackVersion,
      vehicleKind: params.vehicleKind,
      physicsVersion: params.physicsVersion,
      raceMode: params.raceMode,
      difficulty: params.difficulty,
    });
    const existing = s.versionedRaceRecords[recordKey];
    const previousBestMs = existing?.bestMs ?? null;
    const isNewBest = previousBestMs === null || params.elapsedMs < previousBestMs;

    // Under benchmark isolation, compute preview result without mutating state or localStorage
    if (s.benchmarkIsolation) {
      return {
        isNewBest: false,
        previousBestMs,
        xpEarned: 0,
        rewardLabels: ['Benchmark isolated — no XP/record saved'],
        recordKey,
        newlyUnlockedRaces: [],
        clubRankTitle: computeClubRank(s.completedCompetitiveRaces, s.competitiveRaceWins).title,
      };
    }

    let xpEarned = 0;
    const rewardLabels: string[] = [];
    const awardedIds = [...s.awardedIds];
    const unlockedAchievements = [...s.unlockedAchievements];

    const firstKey = `comp_first_${params.raceId}`;
    if (!awardedIds.includes(firstKey)) {
      awardedIds.push(firstKey);
      xpEarned += params.firstCompletionXp;
      rewardLabels.push(`First Finish +${params.firstCompletionXp} XP`);
    } else if (params.repeatCompletionXp > 0) {
      xpEarned += params.repeatCompletionXp;
      rewardLabels.push(`Finish Bonus +${params.repeatCompletionXp} XP`);
    }

    if (!awardedIds.includes(params.categoryAwardKey)) {
      awardedIds.push(params.categoryAwardKey);
      xpEarned += params.categoryCompletionXp;
      rewardLabels.push(`${params.vehicleKind.toUpperCase()} Debut +${params.categoryCompletionXp} XP`);
    }

    const firstWinKey = `comp_win_${params.raceId}`;
    if (params.rank === 1 && !awardedIds.includes(firstWinKey)) {
      awardedIds.push(firstWinKey);
      xpEarned += params.firstWinXp;
      rewardLabels.push(`First Victory +${params.firstWinXp} XP`);
    }

    if (params.achievementId && !unlockedAchievements.includes(params.achievementId)) {
      unlockedAchievements.push(params.achievementId);
      const ach = ACHIEVEMENTS.find((a) => a.id === params.achievementId);
      if (ach) {
        xpEarned += ach.xpBonus;
        rewardLabels.push(`${ach.title} +${ach.xpBonus} XP`);
      }
    }

    const prevCompleted = s.completedCompetitiveRaces;
    const completedCompetitiveRaces = prevCompleted.includes(params.raceId)
      ? prevCompleted
      : [...prevCompleted, params.raceId];
    const competitiveRaceWins = s.competitiveRaceWins + (params.rank === 1 ? 1 : 0);

    const newlyUnlockedRaces: string[] = [];
    for (const cr of COMPETITIVE_RACES) {
      if (!cr.enabled) continue;
      const wasUnlocked = evaluateRaceUnlock(cr, prevCompleted).unlocked;
      const nowUnlocked = evaluateRaceUnlock(cr, completedCompetitiveRaces).unlocked;
      if (!wasUnlocked && nowUnlocked) {
        newlyUnlockedRaces.push(cr.name);
        rewardLabels.push(`Unlocked: ${cr.name}`);
      }
    }

    const clubRankTitle = computeClubRank(completedCompetitiveRaces, competitiveRaceWins).title;

    const nextBestLap =
      params.bestLapMs && (!existing?.bestLapMs || params.bestLapMs < existing.bestLapMs)
        ? params.bestLapMs
        : existing?.bestLapMs ?? params.bestLapMs ?? null;

    const nextRecords = isNewBest || !existing
      ? {
          ...s.versionedRaceRecords,
          [recordKey]: {
            key: recordKey,
            raceId: params.raceId,
            trackVersion: params.trackVersion,
            vehicleKind: params.vehicleKind,
            physicsVersion: params.physicsVersion,
            raceMode: params.raceMode,
            difficulty: params.difficulty,
            bestMs: isNewBest ? params.elapsedMs : existing?.bestMs ?? params.elapsedMs,
            bestLapMs: nextBestLap,
            wins: (existing?.wins ?? 0) + (params.rank === 1 ? 1 : 0),
            attempts: (existing?.attempts ?? 0) + 1,
            updatedAtIso: new Date().toISOString(),
          },
        }
      : {
          ...s.versionedRaceRecords,
          [recordKey]: {
            ...existing,
            bestLapMs: nextBestLap,
            wins: (existing.wins ?? 0) + (params.rank === 1 ? 1 : 0),
            attempts: (existing.attempts ?? 0) + 1,
          },
        };

    const xp = s.xp + xpEarned;
    const lvl = computeLevel(xp);

    set({
      xp,
      level: lvl.level,
      progressPct: lvl.progressPct,
      awardedIds,
      unlockedAchievements,
      versionedRaceRecords: nextRecords,
      completedCompetitiveRaces,
      competitiveRaceWins,
      lastRaceId: params.raceId,
      lastRaceWon: params.rank === 1,
    });
    persist(get());

    return {
      isNewBest,
      previousBestMs,
      xpEarned,
      rewardLabels,
      recordKey,
      newlyUnlockedRaces,
      clubRankTitle,
    };
  },

  discoverExternalLocation: (locId, label) => {
    const state = get();
    if (state.benchmarkIsolation) return;
    if (state.discoveredExternalLocations.includes(locId)) return;
    const nextLocs = [...state.discoveredExternalLocations, locId];
    const awardKey = `ext_loc_${locId}`;
    let xp = state.xp;
    const awardedIds = [...state.awardedIds];
    if (!awardedIds.includes(awardKey)) {
      awardedIds.push(awardKey);
      xp += 25;
    }
    const lvl = computeLevel(xp);
    set({
      xp,
      level: lvl.level,
      progressPct: lvl.progressPct,
      awardedIds,
      discoveredExternalLocations: nextLocs,
    });
    persist(get());
    get().pushToast('landmark', 'AREA DISCOVERED', `+25 XP • ${label}`);
  },

  handleGameEvent: (event) => {
    const state = get();
    if (state.benchmarkIsolation) return;
    let changed = false;
    let xp = state.xp;
    const discoveredLandmarks = [...state.discoveredLandmarks];
    const unlockedAchievements = [...state.unlockedAchievements];
    const awardedIds = [...state.awardedIds];
    const missionStatuses = { ...state.missionStatuses };
    const completedObjectives: Record<string, string[]> = { ...state.completedObjectives };

    // 1. Record Landmark Discoveries (duplicate-safe)
    if (
      event.type === 'LANDMARK_DISCOVERED' &&
      !discoveredLandmarks.includes(event.targetId)
    ) {
      discoveredLandmarks.push(event.targetId);
      changed = true;
      const lmAwardKey = `lm_${event.targetId}`;
      if (!awardedIds.includes(lmAwardKey)) {
        awardedIds.push(lmAwardKey);
        xp += 25;
      }
      get().pushToast('landmark', 'LANDMARK DISCOVERED', `+25 XP • ${event.targetId.replace(/_/g, ' ').toUpperCase()}`);

      if (discoveredLandmarks.length >= 5 && !unlockedAchievements.includes('ach_explorer_5')) {
        unlockedAchievements.push('ach_explorer_5');
        const ach = ACHIEVEMENTS.find((a) => a.id === 'ach_explorer_5');
        if (ach) xp += ach.xpBonus;
      }
    }

    // 1b. Sports Match Completion XP & Achievements (duplicate-safe)
    if (event.type === 'SPORT_MATCH_COMPLETED') {
      const won = Boolean(event.meta?.won);
      if (!awardedIds.includes('sport_first_match')) {
        awardedIds.push('sport_first_match');
        xp += 50;
        changed = true;
      }
      if (!unlockedAchievements.includes('ach_sport_first_match')) {
        unlockedAchievements.push('ach_sport_first_match');
        changed = true;
        const ach = ACHIEVEMENTS.find((a) => a.id === 'ach_sport_first_match');
        if (ach) xp += ach.xpBonus;
      }
      if (won && !unlockedAchievements.includes('ach_sport_first_win')) {
        unlockedAchievements.push('ach_sport_first_win');
        changed = true;
        const ach = ACHIEVEMENTS.find((a) => a.id === 'ach_sport_first_win');
        if (ach) xp += ach.xpBonus;
      }
      if (changed) {
        get().pushToast(
          'achievement',
          won ? 'BADMINTON VICTORY!' : 'MATCH COMPLETE',
          won ? 'Achievement unlocked: Court Champion!' : 'Achievement unlocked: First Rally!'
        );
      }
    }

    // 2. Evaluate Active Missions
    for (const mission of MISSIONS) {
      if (missionStatuses[mission.id] !== 'ACTIVE') continue;
      const doneList = [...(completedObjectives[mission.id] ?? [])];

      if (mission.sequential) {
        const nextObj = mission.objectives.find((o) => !doneList.includes(o.id));
        if (
          nextObj &&
          nextObj.eventType === event.type &&
          nextObj.targetIds.includes(event.targetId)
        ) {
          doneList.push(nextObj.id);
          completedObjectives[mission.id] = doneList;
          changed = true;
          get().pushToast('objective', 'OBJECTIVE COMPLETE', nextObj.label);
        }
      } else {
        for (const obj of mission.objectives) {
          if (
            !doneList.includes(obj.id) &&
            obj.eventType === event.type &&
            obj.targetIds.includes(event.targetId)
          ) {
            doneList.push(obj.id);
            completedObjectives[mission.id] = doneList;
            changed = true;
          }
        }
      }

      // Check Mission Completion
      const requiredObjs = mission.objectives.filter((o) => !o.optional);
      if (requiredObjs.every((o) => (completedObjectives[mission.id] ?? []).includes(o.id))) {
        missionStatuses[mission.id] = 'COMPLETED';
        changed = true;
        const mAwardKey = `mission_${mission.id}`;
        if (!awardedIds.includes(mAwardKey)) {
          awardedIds.push(mAwardKey);
          xp += mission.xpReward;
        }
        if (mission.achievementId && !unlockedAchievements.includes(mission.achievementId)) {
          unlockedAchievements.push(mission.achievementId);
          const ach = ACHIEVEMENTS.find((a) => a.id === mission.achievementId);
          if (ach) xp += ach.xpBonus;
        }
        get().pushToast(
          'mission',
          `MISSION COMPLETE: ${mission.title.toUpperCase()}`,
          `+${mission.xpReward} XP earned!`
        );
      }
    }

    if (changed) {
      const lvl = computeLevel(xp);
      set({
        xp,
        level: lvl.level,
        progressPct: lvl.progressPct,
        discoveredLandmarks,
        unlockedAchievements,
        awardedIds,
        missionStatuses,
        completedObjectives,
      });
      persist(get());
    }
  },

  resetAllProgress: () => {
    const fresh = {
      ...DEFAULT_SAVE,
      missionStatuses: { ...DEFAULT_SAVE.missionStatuses },
      completedObjectives: {},
      discoveredLandmarks: [],
      unlockedAchievements: [],
      awardedIds: [],
      raceBestMs: {},
      raceBestPhysicsVersion: {},
      versionedRaceRecords: {},
      completedCompetitiveRaces: [],
      competitiveRaceWins: 0,
      lastRaceId: null,
      lastRaceWon: null,
      discoveredExternalLocations: [],
    };
    writeSave(fresh);
    set({
      ...fresh,
      level: 1,
      progressPct: 0,
      activeRace: null,
      toast: { id: ++toastCounter, kind: 'objective', title: 'PROGRESS RESET', subtitle: 'All missions, XP, and records cleared.' },
    });
  },
}));

// Wire event bus cleanly once at module init
gameEvents.subscribe((event) => {
  useProgressionStore.getState().handleGameEvent(event);
});
