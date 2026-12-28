import { create } from 'zustand';
import type { CombatSnapshot } from '../../shared/combat/network';
import type { AttackKind } from '../../shared/combat/config';
export const combatPrediction = { actorId: '', attack: null as AttackKind | null, startedAt: 0, expiresAt: 0 };
export const combatSnapshotClock = { receivedAt: 0 };
export const useCombatNetwork = create<{ snapshot: CombatSnapshot | null; setSnapshot: (s: CombatSnapshot | null) => void }>(set => ({
  snapshot: null, setSnapshot: snapshot => { combatSnapshotClock.receivedAt = performance.now(); set({ snapshot }); },
}));
