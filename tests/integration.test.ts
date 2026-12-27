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

const { parseProgressionSave, useProgressionStore } = await import(
  '../src/missions/progressionStore.ts'
);
const { liveRaceRuntime, useRaceStore } = await import('../src/racing/raceStore.ts');
const { useBadmintonStore } = await import('../src/sports/badmintonStore.ts');
const { audioManager } = await import('../src/audio/audioManager.ts');
const { computeBenchmarkStats } = await import('../src/dev/benchmarkRunner.ts');

// 1. Corrupted / non-plain-object save recovery (INT-05 regression)
{
  const bad1 = parseProgressionSave('{broken-json');
  assert.equal(bad1.xp, 0);
  assert.deepEqual(bad1.versionedRaceRecords, {});

  const bad2 = parseProgressionSave(
    JSON.stringify({
      version: 1,
      xp: -999,
      missionStatuses: ['not-an-object'],
      completedObjectives: null,
      raceBestMs: [],
      raceBestPhysicsVersion: [],
      versionedRaceRecords: [],
      discoveredLandmarks: ['main_gate', 42, 'main_gate'],
    })
  );
  assert.equal(bad2.xp, 0);
  assert.equal(Array.isArray(bad2.missionStatuses), false);
  assert.equal(Array.isArray(bad2.completedObjectives), false);
  assert.equal(Array.isArray(bad2.raceBestMs), false);
  assert.equal(Array.isArray(bad2.raceBestPhysicsVersion), false);
  assert.equal(Array.isArray(bad2.versionedRaceRecords), false);
  assert.deepEqual(bad2.discoveredLandmarks, ['main_gate']);

  const valid = parseProgressionSave(
    JSON.stringify({
      version: 1,
      xp: 240,
      raceBestMs: { race_ring_road_moto: 31500 },
      raceBestPhysicsVersion: { race_ring_road_moto: 1 },
    })
  );
  assert.equal(valid.xp, 240);
  assert.equal(valid.raceBestMs.race_ring_road_moto, 31500);
  assert.equal(valid.raceBestPhysicsVersion.race_ring_road_moto, 1);
}
console.log('PASS: Corrupted and non-plain-object save recovery');

// 2. Cross-system session cleanup (INT-02 / INT-03 regression)
{
  useProgressionStore.getState().startRace('race_ring_road_moto');
  useRaceStore.getState().prepareRace('race_ring_road_moto_gp', 'normal');
  useBadmintonStore.getState().startMatch();
  useProgressionStore.getState().setBenchmarkIsolation(true);
  useBadmintonStore.getState().setBenchmarkIsolation(true);

  // Simulate GameEngine unmount cleanup
  useProgressionStore.getState().cancelRace();
  useProgressionStore.getState().setBenchmarkIsolation(false);
  useRaceStore.getState().returnToCampus();
  useBadmintonStore.getState().exitMatch();
  useBadmintonStore.getState().setBenchmarkIsolation(false);

  assert.equal(useProgressionStore.getState().activeRace, null);
  assert.equal(useProgressionStore.getState().benchmarkIsolation, false);
  assert.equal(useRaceStore.getState().raceState, 'AVAILABLE');
  assert.equal(liveRaceRuntime.active, false);
  assert.equal(useBadmintonStore.getState().matchState, 'AVAILABLE');
  assert.equal(useBadmintonStore.getState().benchmarkIsolation, false);
}
console.log('PASS: Cross-system unmount cleanup clears transient states');

// 3. Headless audio manager lifecycle & idempotent disposal safety (INT-04)
{
  audioManager.setPlayingState(true);
  audioManager.setEnvironmentContext({ zoneId: 'library', period: 'night', weather: 'rain' });
  audioManager.playRaceCheckpoint();
  audioManager.playBadmintonHit(true);
  audioManager.updateNearestRivalAudio(true, 10, 50);
  audioManager.setPlayingState(false);
  audioManager.dispose();
  audioManager.dispose();
}
console.log('PASS: AudioManager lifecycle & idempotent disposal safety');

// 4. Empty benchmark sample safety (zero NaN/Infinity)
{
  const res = computeBenchmarkStats(
    [],
    0,
    { engineInitMs: 0, physicsInitMs: 0, shaderCompileMs: 0, totalToPlayableMs: 0 },
    'main_gate',
    'low',
    'clear',
    30,
    true
  );
  assert.ok(Number.isFinite(res.avgFps) && Number.isFinite(res.onePercentLowFps));
  assert.equal(res.sampleCount, 0);
}
console.log('PASS: Benchmark stats empty-sample numerical safety');
