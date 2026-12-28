import assert from 'node:assert/strict';

// Minimal localStorage shim for headless Node testing
const storage = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => {
    storage.set(k, v);
  },
  removeItem: (k: string) => {
    storage.delete(k);
  },
  clear: () => {
    storage.clear();
  },
  key: () => null,
  get length() {
    return storage.size;
  },
};

const { computeLevel, EXPLORATION_LANDMARKS } = await import('../src/missions/missionData.ts');
const { gameEvents } = await import('../src/events/gameEvents.ts');
const { useProgressionStore } = await import('../src/missions/progressionStore.ts');

// 1. Level thresholds
assert.equal(computeLevel(0).level, 1);
assert.equal(computeLevel(149).level, 1);
assert.equal(computeLevel(150).level, 2);
assert.equal(computeLevel(350).level, 3);
assert.equal(computeLevel(650).level, 4);
console.log('PASS: Level thresholds');

// 2. Story mission "The First Day" — out-of-order rejection + full completion + duplicate prevention
useProgressionStore.getState().resetAllProgress();
assert.equal(useProgressionStore.getState().awardCombatMilestone('training'), true);
const firstCombatXp = useProgressionStore.getState().xp;
assert.equal(useProgressionStore.getState().awardCombatMilestone('training'), false);
assert.equal(useProgressionStore.getState().xp, firstCombatXp);
assert.ok(storage.get('gec_odyssey_save_v1')?.includes('combat_training'));
useProgressionStore.getState().resetAllProgress();

// Out-of-order event (obj 3 before obj 1 & 2) must NOT advance sequential mission
gameEvents.emit('ROOM_ENTERED', 'admin_office');
assert.equal(
  (useProgressionStore.getState().completedObjectives.mission_first_day ?? []).length,
  0,
  'Sequential mission must reject out-of-order objective'
);

gameEvents.emit('LANDMARK_DISCOVERED', 'main_gate');
gameEvents.emit('LANDMARK_DISCOVERED', 'main_gate'); // duplicate
assert.equal(useProgressionStore.getState().xp, 25, 'Duplicate landmark must not double-award XP');
assert.equal((useProgressionStore.getState().completedObjectives.mission_first_day ?? []).length, 1);

gameEvents.emit('NPC_INTERACTED', 'npc_guard_ramesh');
gameEvents.emit('ROOM_ENTERED', 'admin_office');
gameEvents.emit('NPC_INTERACTED', 'npc_prof_verma');
gameEvents.emit('ROOM_ENTERED', 'classroom_101');
gameEvents.emit('ROOM_ENTERED', 'lab_g02');
gameEvents.emit('LANDMARK_DISCOVERED', 'hostel');

const afterStory = useProgressionStore.getState();
assert.equal(afterStory.missionStatuses.mission_first_day, 'COMPLETED');
assert.ok(afterStory.unlockedAchievements.includes('ach_first_day'));
const xpAfterStory = afterStory.xp;

// Re-emitting completed mission event must NOT grant duplicate XP
gameEvents.emit('LANDMARK_DISCOVERED', 'hostel');
assert.equal(useProgressionStore.getState().xp, xpAfterStory, 'Duplicate completion must not award extra XP');
console.log(`PASS: The First Day (7/7 sequential, XP=${xpAfterStory}, ach_first_day unlocked, duplicate-safe)`);

// 3. Campus Explorer — discover all 9 landmarks
for (const lm of EXPLORATION_LANDMARKS) {
  gameEvents.emit('LANDMARK_DISCOVERED', lm.id);
}
const afterExplore = useProgressionStore.getState();
assert.equal(afterExplore.discoveredLandmarks.length, 9);
assert.equal(afterExplore.missionStatuses.mission_explorer, 'COMPLETED');
assert.ok(afterExplore.unlockedAchievements.includes('ach_explorer_5'));
assert.ok(afterExplore.unlockedAchievements.includes('ach_explorer_all'));
console.log(`PASS: Campus Explorer (9/9 landmarks, XP=${afterExplore.xp}, achievements unlocked)`);

// 4. Ring Road Time Trial — countdown, sequential checkpoints, PB recording, slower time ignored
const store = useProgressionStore.getState();
store.startRace('race_ring_road_moto');
assert.equal(useProgressionStore.getState().activeRace?.phase, 'countdown');

// Calling advanceRaceCheckpoint during countdown must be ignored
store.advanceRaceCheckpoint();
assert.equal(useProgressionStore.getState().activeRace?.checkpointIndex, 0);

store.beginRaceTimer();
store.updateRaceElapsed(32500);
for (let i = 0; i < 6; i++) {
  useProgressionStore.getState().advanceRaceCheckpoint();
}
assert.equal(useProgressionStore.getState().activeRace, null);
assert.equal(useProgressionStore.getState().raceBestMs.race_ring_road_moto, 32500);
assert.ok(useProgressionStore.getState().unlockedAchievements.includes('ach_racer'));

// Run a slower race (45000ms) — PB must stay 32500ms!
useProgressionStore.getState().startRace('race_ring_road_moto');
useProgressionStore.getState().beginRaceTimer();
useProgressionStore.getState().updateRaceElapsed(45000);
for (let i = 0; i < 6; i++) {
  useProgressionStore.getState().advanceRaceCheckpoint();
}
assert.equal(useProgressionStore.getState().raceBestMs.race_ring_road_moto, 32500, 'Slower race must not overwrite PB');
console.log('PASS: Ring Road Time Trial (countdown guard, 6 checkpoints, PB 32.50s preserved)');

// 5. Save persistence & explicit reset
const savedRaw = localStorage.getItem('gec_odyssey_save_v1');
assert.ok(savedRaw && savedRaw.includes('race_ring_road_moto'));
useProgressionStore.getState().resetAllProgress();
assert.equal(useProgressionStore.getState().xp, 0);
assert.equal(useProgressionStore.getState().level, 1);
assert.equal(useProgressionStore.getState().discoveredLandmarks.length, 0);
console.log('PASS: Persistence & explicit progress reset');
