import { create } from 'zustand';
import { GameEvent, gameEvents } from '../events/gameEvents';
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
}

const DEFAULT_SAVE: PersistedSaveV1 = {
  version: SAVE_VERSION,
  xp: 0,
  missionStatuses: {
    mission_first_day: 'ACTIVE',
    mission_explorer: 'ACTIVE',
  },
  completedObjectives: {},
  discoveredLandmarks: [],
  unlockedAchievements: [],
  awardedIds: [],
  raceBestMs: {},
};

function loadSave(): PersistedSaveV1 {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return DEFAULT_SAVE;
    const parsed = JSON.parse(raw) as Partial<PersistedSaveV1>;
    if (typeof parsed !== 'object' || parsed === null || parsed.version !== SAVE_VERSION) {
      return DEFAULT_SAVE;
    }
    return {
      version: SAVE_VERSION,
      xp: typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) ? Math.max(0, parsed.xp) : 0,
      missionStatuses:
        parsed.missionStatuses && typeof parsed.missionStatuses === 'object'
          ? { ...DEFAULT_SAVE.missionStatuses, ...parsed.missionStatuses }
          : { ...DEFAULT_SAVE.missionStatuses },
      completedObjectives:
        parsed.completedObjectives && typeof parsed.completedObjectives === 'object'
          ? parsed.completedObjectives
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
      raceBestMs:
        parsed.raceBestMs && typeof parsed.raceBestMs === 'object' ? parsed.raceBestMs : {},
    };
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

  toggleJournal: () => void;
  setJournalOpen: (open: boolean) => void;
  clearToast: () => void;
  pushToast: (kind: MissionToast['kind'], title: string, subtitle: string) => void;

  startRace: (raceId: string) => void;
  tickRaceCountdown: (sec: number) => void;
  beginRaceTimer: () => void;
  updateRaceElapsed: (ms: number) => void;
  advanceRaceCheckpoint: () => void;
  cancelRace: () => void;

  handleGameEvent: (event: GameEvent) => void;
  resetAllProgress: () => void;
}

const initialSave = loadSave();
const initialLevel = computeLevel(initialSave.xp);
let toastCounter = 0;

function persist(s: ProgressionState): void {
  writeSave({
    version: SAVE_VERSION,
    xp: s.xp,
    missionStatuses: s.missionStatuses,
    completedObjectives: s.completedObjectives,
    discoveredLandmarks: s.discoveredLandmarks,
    unlockedAchievements: s.unlockedAchievements,
    awardedIds: s.awardedIds,
    raceBestMs: s.raceBestMs,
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

  toggleJournal: () => set((s) => ({ isJournalOpen: !s.isJournalOpen })),
  setJournalOpen: (isJournalOpen) => set({ isJournalOpen }),
  clearToast: () => set({ toast: null }),
  pushToast: (kind, title, subtitle) => {
    toastCounter += 1;
    set({ toast: { id: toastCounter, kind, title, subtitle } });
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
    const raceState = s.activeRace;
    if (!raceState || raceState.phase !== 'racing') return;
    const def = CAMPUS_RACES.find((r) => r.id === raceState.raceId);
    if (!def) return;

    const nextIdx = raceState.checkpointIndex + 1;
    if (nextIdx >= def.checkpoints.length) {
      // Race completed!
      const elapsed = raceState.elapsedMs;
      const prevBest = s.raceBestMs[def.id];
      const isNewBest = prevBest === undefined || elapsed < prevBest;
      const raceBestMs = isNewBest ? { ...s.raceBestMs, [def.id]: elapsed } : s.raceBestMs;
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

  handleGameEvent: (event) => {
    const state = get();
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
