import { create } from 'zustand';
import { CombatSimulation, Fighter } from '../../shared/combat/engine';
import { CombatAI, CombatDifficulty } from '../../shared/combat/ai';
import { SoloMatch } from '../../shared/combat/match';
import { useProgressionStore } from '../missions/progressionStore';

export const TRAINING_ARENA = { x: -70, z: 22, halfSize: 5, floorY: 0.12 };
export const combatLab = {
  sim: null as CombatSimulation | null,
  ai: null as CombatAI | null,
  match: null as SoloMatch | null,
  matchStage: null as number | null,
  processingMs: 0,
  trainingHits: 0,
  get player(): Fighter | undefined { return this.sim?.fighters[0]; },
  get opponent(): Fighter | undefined { return this.sim?.fighters[1]; },
};
interface LabState {
  active: boolean; revision: number; session: number; difficulty: CombatDifficulty | 'target';
  championshipStage: number | null;
  lockOn: boolean; volumes: boolean; menuOpen: boolean;
  openMenu: () => void; closeMenu: () => void;
  start: (difficulty: CombatDifficulty | 'target') => void;
  startChampionship: () => void; continueChampionship: () => void;
  stop: () => void; refresh: () => void;
}
export const useCombatLab = create<LabState>((set) => ({
  active: false, revision: 0, session: 0, difficulty: 'target', championshipStage: null, lockOn: true, volumes: false, menuOpen: false,
  openMenu: () => set({ menuOpen: true }), closeMenu: () => set({ menuOpen: false }),
  start: difficulty => { combatLab.trainingHits = 0; set(s => ({ active: true, menuOpen: false, championshipStage: null, difficulty, session: s.session + 1, revision: s.revision + 1 })); },
  startChampionship: () => set(s => ({ active: true, menuOpen: false, championshipStage: 0,
    difficulty: 'easy', session: s.session + 1, revision: s.revision + 1 })),
  continueChampionship: () => set(s => {
    if (s.championshipStage === null || s.championshipStage >= 2 || combatLab.matchStage !== s.championshipStage
      || combatLab.match?.winner !== 0
      || combatLab.match?.phase !== 'results') return s;
    const stage = s.championshipStage + 1;
    return { championshipStage: stage, difficulty: (['easy', 'normal', 'hard'] as const)[stage],
      session: s.session + 1, revision: s.revision + 1 };
  }),
  stop: () => { if (useCombatLab.getState().difficulty === 'target' && combatLab.trainingHits >= 3)
    useProgressionStore.getState().awardCombatMilestone('training');
    combatLab.sim?.deactivate(); combatLab.sim = null; combatLab.ai = null; combatLab.match = null; combatLab.matchStage = null;
    set({ active: false, menuOpen: false, championshipStage: null }); },
  refresh: () => set(s => ({ revision: s.revision + 1 })),
}));
