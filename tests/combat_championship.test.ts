import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHAMPIONSHIP_BRACKET } from '../src/combat/championship';
import { combatLab, useCombatLab, TRAINING_ARENA } from '../src/dev/combatLabStore';
import { CombatSimulation, createFighter } from '../shared/combat/engine';
import { SoloMatch } from '../shared/combat/match';
import { useProgressionStore } from '../src/missions/progressionStore';

test('championship advances only after won matches and awards once', () => {
  assert.deepEqual(CHAMPIONSHIP_BRACKET.map(b => b.difficulty), ['easy', 'normal', 'hard']);
  const sim = new CombatSimulation([
    createFighter('trainee', { x: -70, y: 0.12, z: 23 }, Math.PI),
    createFighter('partner', { x: -70, y: 0.12, z: 21 }, 0),
  ], TRAINING_ARENA, { clearStrike: () => true, move: (_id, _from, to) => to });
  const match = new SoloMatch(sim);
  combatLab.match = match;
  useCombatLab.getState().startChampionship();
  combatLab.matchStage = 0;
  assert.equal(useCombatLab.getState().championshipStage, 0);
  useCombatLab.getState().continueChampionship();
  assert.equal(useCombatLab.getState().championshipStage, 0);
  match.phase = 'results'; match.wins = [2, 0];
  useCombatLab.getState().continueChampionship();
  assert.equal(useCombatLab.getState().championshipStage, 1);
  combatLab.matchStage = 1;
  assert.equal(useCombatLab.getState().championshipStage, 1);
  useCombatLab.getState().continueChampionship();
  assert.equal(useCombatLab.getState().championshipStage, 2);
  useCombatLab.getState().continueChampionship();
  assert.equal(useCombatLab.getState().championshipStage, 2);
  const progression = useProgressionStore.getState();
  const before = progression.xp;
  assert.equal(progression.awardCombatMilestone('championship'), true);
  assert.equal(progression.awardCombatMilestone('championship'), false);
  assert.equal(useProgressionStore.getState().xp, before + 250);
  useCombatLab.getState().stop();
  assert.equal(useCombatLab.getState().championshipStage, null);
});
