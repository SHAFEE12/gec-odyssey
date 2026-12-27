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

const { COMPETITIVE_RACES, DIFFICULTY_PROFILES, isPointNearRingRoad, RACE_TRACKS } = await import(
  '../src/racing/raceTracks.ts'
);
const {
  computeAiControl,
  computeRaceStandings,
  computeTotalProgress,
  detectWrongWay,
  didCrossCheckpoint,
} = await import('../src/racing/raceAi.ts');
const {
  canTransitionRaceState,
  liveRaceRuntime,
  useRaceStore,
} = await import('../src/racing/raceStore.ts');
const { makeVersionedRecordKey } = await import('../src/racing/raceTypes.ts');
const { useProgressionStore } = await import('../src/missions/progressionStore.ts');

const track = RACE_TRACKS.ring_road_ccw;

// 1. Valid vs invalid race state transitions
assert.equal(canTransitionRaceState('AVAILABLE', 'PREPARING'), true);
assert.equal(canTransitionRaceState('PREPARING', 'COUNTDOWN'), true);
assert.equal(canTransitionRaceState('COUNTDOWN', 'RACING'), true);
assert.equal(canTransitionRaceState('RACING', 'FINISHED'), true);
assert.equal(canTransitionRaceState('AVAILABLE', 'RACING'), false);
assert.equal(canTransitionRaceState('FINISHED', 'RACING'), false);
assert.equal(canTransitionRaceState('COUNTDOWN', 'FINISHED'), false);
console.log('PASS: Race state transition validation');

// 2. Vertical slice gating & non-overlapping starting grid
{
  const moto = COMPETITIVE_RACES.find((r) => r.id === 'race_ring_road_moto_gp')!;
  const bike = COMPETITIVE_RACES.find((r) => r.id === 'race_ring_road_cycle_cup')!;
  const car = COMPETITIVE_RACES.find((r) => r.id === 'race_ring_road_hatch_cup')!;
  assert.equal(moto.enabled, true);
  assert.equal(bike.enabled, false);
  assert.equal(car.enabled, false);

  const grid = track.startingGrid;
  assert.equal(grid.length, 4);
  for (let i = 0; i < grid.length; i++) {
    for (let j = i + 1; j < grid.length; j++) {
      const dist = Math.hypot(grid[i].x - grid[j].x, grid[i].z - grid[j].z);
      assert.ok(dist >= 2.5, `Grid slots ${i} and ${j} overlap (${dist.toFixed(2)}m)`);
    }
  }
}
console.log('PASS: Motorcycle slice enabled, bike/car gated, non-overlapping 4-slot grid');

// 3. AI steering, corner braking & difficulty scaling (easy < normal < hard)
{
  const outEasy = {
    forward: false,
    backward: false,
    handbrake: false,
    steerInput: 0,
    targetSpeedMs: 0,
    aiState: 'racing' as const,
    waypointIndex: 0,
  };
  const outNorm = { ...outEasy };
  const outHard = { ...outEasy };

  // Approach SE sharp corner at high speed (x=36, z=68 heading east)
  const common = {
    track,
    agentIndex: 1,
    currentWaypointIndex: 2,
    x: 36,
    z: 68,
    yaw: Math.PI / 2,
    speedMs: 17.5,
    maxSpeedMs: 18.5,
    elapsedSec: 12,
    others: [] as Array<{ x: number; z: number }>,
  };

  computeAiControl({ ...common, difficulty: DIFFICULTY_PROFILES.easy, out: outEasy });
  computeAiControl({ ...common, difficulty: DIFFICULTY_PROFILES.normal, out: outNorm });
  computeAiControl({ ...common, difficulty: DIFFICULTY_PROFILES.hard, out: outHard });

  assert.ok(outEasy.targetSpeedMs < outNorm.targetSpeedMs);
  assert.ok(outNorm.targetSpeedMs < outHard.targetSpeedMs);
  assert.equal(outEasy.aiState, 'braking', 'Easy AI should brake when entering sharp corner fast');
  assert.ok(outEasy.steerInput !== 0, 'AI should steer toward corner apex');

  // Collision avoidance triggers when opponent is directly ahead
  const outAvoid = { ...outEasy };
  computeAiControl({
    ...common,
    x: 10,
    z: 68,
    speedMs: 10,
    currentWaypointIndex: 0,
    others: [{ x: 13.0, z: 68.1 }],
    difficulty: DIFFICULTY_PROFILES.normal,
    out: outAvoid,
  });
  assert.equal(outAvoid.aiState, 'avoiding');
}
console.log('PASS: AI steering, corner braking, avoidance, and difficulty scaling');

// 4. Swept checkpoint crossing, NaN safety & wrong-way detection
{
  assert.equal(didCrossCheckpoint(30, 42, 54, 42, 42, 42, 6.5), true, 'Swept segment must catch crossing');
  assert.equal(didCrossCheckpoint(0, 0, 5, 5, 42, 42, 6.5), false);
  assert.equal(didCrossCheckpoint(Number.NaN, 0, 42, 42, 42, 42, 6.5), false);

  // Checkpoint dir (0, -1) = North; facing North (yaw = PI) -> OK; facing South (yaw = 0) -> wrong way
  assert.equal(detectWrongWay(Math.PI, 0, -1, 10), false);
  assert.equal(detectWrongWay(0, 0, -1, 10), true);
  assert.equal(detectWrongWay(0, 0, -1, 0.2), false, 'Stationary vehicle must not trigger wrong way');
  assert.equal(detectWrongWay(Number.NaN, 0, -1, 10), false);
}
console.log('PASS: Swept checkpoints, wrong-way detection, and NaN safety');

// 5. Lap & ranking calculation (progress-based, never Euclidean finish distance)
{
  const cpCount = track.checkpoints.length;
  const lap2Prog = computeTotalProgress(track, 2, 0, 1, 42, 40);
  const lap1LateProg = computeTotalProgress(track, 1, cpCount - 2, cpCount - 1, 0, 68);
  assert.ok(lap2Prog.totalProgress > lap1LateProg.totalProgress, 'Lap 2 must outrank Lap 1 regardless of distance to finish');

  const racers = [
    { id: 'slow', name: 'Slow', isPlayer: false, accentColor: '#000', x: 0, z: 68, yaw: 0, speedMs: 0, lap: 1, lastCheckpointIndex: 0, nextCheckpointIndex: 1, segmentProgress: 0.2, totalProgress: 1.2, rank: 1, finished: false, finishTimeMs: null, wrongWay: false, stuckTimer: 0, recoveryCount: 0, aiTargetSpeedMs: 0, aiSteerInput: 0, aiState: 'racing' as const },
    { id: 'fin_2', name: 'Fin2', isPlayer: false, accentColor: '#000', x: 0, z: 68, yaw: 0, speedMs: 0, lap: 2, lastCheckpointIndex: 5, nextCheckpointIndex: 0, segmentProgress: 0, totalProgress: 12, rank: 1, finished: true, finishTimeMs: 42000, wrongWay: false, stuckTimer: 0, recoveryCount: 0, aiTargetSpeedMs: 0, aiSteerInput: 0, aiState: 'finished' as const },
    { id: 'fin_1', name: 'You', isPlayer: true, accentColor: '#000', x: 0, z: 68, yaw: 0, speedMs: 0, lap: 2, lastCheckpointIndex: 5, nextCheckpointIndex: 0, segmentProgress: 0, totalProgress: 12, rank: 1, finished: true, finishTimeMs: 39500, wrongWay: false, stuckTimer: 0, recoveryCount: 0, aiTargetSpeedMs: 0, aiSteerInput: 0, aiState: 'finished' as const },
  ];
  computeRaceStandings(racers);
  assert.equal(racers[0].id, 'fin_1');
  assert.equal(racers[0].rank, 1);
  assert.equal(racers[1].id, 'fin_2');
  assert.equal(racers[1].rank, 2);
  assert.equal(racers[2].id, 'slow');
  assert.equal(racers[2].rank, 3);
}
console.log('PASS: Lap progress and standings ordering');

// 6. Race store lifecycle, cleanup & gated race rejection
{
  const rs = useRaceStore.getState();
  rs.returnToCampus();
  assert.equal(rs.prepareRace('race_ring_road_cycle_cup'), false, 'Disabled bicycle cup must reject start');
  assert.equal(rs.prepareRace('race_ring_road_moto_gp', 'hard'), true);
  assert.equal(useRaceStore.getState().participants.length, 4);
  assert.equal(liveRaceRuntime.active, true);
  assert.equal(useRaceStore.getState().beginCountdown(), true);
  assert.equal(useRaceStore.getState().beginRacing(), true);
  useRaceStore.getState().cancelRace('test cancel');
  assert.equal(useRaceStore.getState().raceState, 'CANCELLED');
  assert.equal(useRaceStore.getState().participants.length, 0);
  assert.equal(liveRaceRuntime.active, false);
  useRaceStore.getState().returnToCampus();
}
console.log('PASS: Race lifecycle, gating, and temporary opponent cleanup');

// 7. NPC ring-road yield geometry helper
assert.equal(isPointNearRingRoad(42, 0), true);
assert.equal(isPointNearRingRoad(0, 68), true);
assert.equal(isPointNearRingRoad(0, 0), false);
console.log('PASS: Ring Road proximity helper for NPC yielding');

// 8. Versioned PB persistence, reward deduplication & benchmark isolation
{
  const prog = useProgressionStore.getState();
  prog.resetAllProgress();
  const res1 = prog.recordCompetitiveRaceResult({
    raceId: 'race_ring_road_moto_gp',
    trackVersion: 1,
    vehicleKind: 'motorcycle',
    physicsVersion: 2,
    raceMode: 'competitive',
    difficulty: 'normal',
    elapsedMs: 41200,
    rank: 1,
    firstCompletionXp: 150,
    firstWinXp: 120,
    categoryCompletionXp: 80,
    repeatCompletionXp: 40,
    categoryAwardKey: 'race_comp_moto_done',
    achievementId: 'ach_racer',
  });
  assert.equal(res1.isNewBest, true);
  const xpAfterFirstWin = useProgressionStore.getState().xp;
  // 150 first + 80 moto debut + 120 first win + 60 ach_racer = 410 XP
  assert.equal(xpAfterFirstWin, 410);

  // Repeat slower win must NOT overwrite PB and must NOT duplicate one-time rewards (only +40 repeat XP)
  const res2 = useProgressionStore.getState().recordCompetitiveRaceResult({
    raceId: 'race_ring_road_moto_gp',
    trackVersion: 1,
    vehicleKind: 'motorcycle',
    physicsVersion: 2,
    raceMode: 'competitive',
    difficulty: 'normal',
    elapsedMs: 44000,
    rank: 1,
    firstCompletionXp: 150,
    firstWinXp: 120,
    categoryCompletionXp: 80,
    repeatCompletionXp: 40,
    categoryAwardKey: 'race_comp_moto_done',
    achievementId: 'ach_racer',
  });
  assert.equal(res2.isNewBest, false);
  assert.equal(res2.xpEarned, 40);
  const expectedKey = makeVersionedRecordKey({
    raceId: 'race_ring_road_moto_gp',
    trackVersion: 1,
    vehicleKind: 'motorcycle',
    physicsVersion: 2,
    raceMode: 'competitive',
    difficulty: 'normal',
  });
  assert.equal(useProgressionStore.getState().versionedRaceRecords[expectedKey].bestMs, 41200);

  // Benchmark isolation blocks XP and PB mutation
  const xpBeforeIso = useProgressionStore.getState().xp;
  useProgressionStore.getState().setBenchmarkIsolation(true);
  const resIso = useProgressionStore.getState().recordCompetitiveRaceResult({
    raceId: 'race_ring_road_moto_gp',
    trackVersion: 1,
    vehicleKind: 'motorcycle',
    physicsVersion: 2,
    raceMode: 'competitive',
    difficulty: 'normal',
    elapsedMs: 10000,
    rank: 1,
    firstCompletionXp: 150,
    firstWinXp: 120,
    categoryCompletionXp: 80,
    repeatCompletionXp: 40,
    categoryAwardKey: 'race_comp_moto_done',
  });
  assert.equal(resIso.xpEarned, 0);
  assert.equal(useProgressionStore.getState().xp, xpBeforeIso);
  assert.equal(useProgressionStore.getState().versionedRaceRecords[expectedKey].bestMs, 41200);
  useProgressionStore.getState().setBenchmarkIsolation(false);
}
console.log('PASS: Versioned PB persistence, duplicate-reward guard, and benchmark isolation');
