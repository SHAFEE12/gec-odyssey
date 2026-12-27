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

const { MonotonicRaceTimer } = await import('../src/missions/raceTimer.ts');
const { useProgressionStore } = await import('../src/missions/progressionStore.ts');

// 1. Frame-rate independence: 3s countdown + 10s race across 5, 10, 15, 20, 30, 60, 120 FPS
const fpsList = [5, 10, 15, 20, 30, 60, 120];
const resultsByFps: number[] = [];

for (const fps of fpsList) {
  let nowMs = 1000;
  const stepMs = 1000 / fps;
  const timer = new MonotonicRaceTimer(() => nowMs);

  let phase: 'countdown' | 'racing' = 'countdown';
  let countdownSec = 3;
  let elapsedMs = 0;

  // Step through 3000ms countdown + 10000ms race = 13000ms total real time
  const startMs = nowMs;
  timer.sync(
    {
      raceId: 'race_ring_road',
      phase,
      countdownSec,
      elapsedMs,
      checkpointIndex: 0,
    },
    true,
    nowMs
  );
  while (nowMs - startMs < 13000) {
    nowMs += stepMs;
    const res = timer.sync(
      {
        raceId: 'race_ring_road',
        phase,
        countdownSec,
        elapsedMs,
        checkpointIndex: 0,
      },
      true,
      nowMs
    );
    if (res.action === 'countdown') {
      countdownSec = res.countdownSec;
    } else if (res.action === 'begin_racing') {
      phase = 'racing';
      countdownSec = 0;
      elapsedMs = res.elapsedMs;
    } else if (res.action === 'racing') {
      elapsedMs = res.elapsedMs;
    }
  }

  // At 5 FPS (200ms/frame), 13000ms is an exact multiple (65 frames);
  // at 15/30/60/120 FPS, overshoot beyond 13000ms is strictly < 1 frame step.
  assert.equal(phase, 'racing', `Expected racing phase at ${fps} FPS`);
  assert.ok(
    elapsedMs >= 10000 && elapsedMs < 10000 + stepMs + 0.01,
    `Expected ~10000ms at ${fps} FPS, got ${elapsedMs}`
  );
  resultsByFps.push(elapsedMs);
}
console.log('PASS: Equivalent race elapsed times at 5, 10, 15, 20, 30, 60, and 120 FPS');

// 2. Pause & resume / browser backgrounding excludes paused time
{
  let nowMs = 0;
  const timer = new MonotonicRaceTimer(() => nowMs);
  // Start countdown
  timer.sync({ raceId: 'race_ring_road', phase: 'countdown', countdownSec: 3, elapsedMs: 0, checkpointIndex: 0 }, true, nowMs);
  // Advance 3000ms to begin racing
  nowMs = 3000;
  let res = timer.sync({ raceId: 'race_ring_road', phase: 'countdown', countdownSec: 3, elapsedMs: 0, checkpointIndex: 0 }, true, nowMs);
  assert.equal(res.action, 'begin_racing');

  // Race for 2500ms
  nowMs = 5500;
  res = timer.sync({ raceId: 'race_ring_road', phase: 'racing', countdownSec: 0, elapsedMs: 0, checkpointIndex: 0 }, true, nowMs);
  assert.equal(res.elapsedMs, 2500);

  // Pause / tab backgrounded for 15,000ms
  timer.setPaused(true, nowMs);
  nowMs = 20500;
  res = timer.sync({ raceId: 'race_ring_road', phase: 'racing', countdownSec: 0, elapsedMs: 2500, checkpointIndex: 0 }, false, nowMs);
  assert.equal(res.action, 'paused');
  assert.equal(res.elapsedMs, 2500);

  // Resume and race for another 1500ms -> total must be 4000ms (15s pause excluded)
  timer.setPaused(false, nowMs);
  nowMs = 22000;
  res = timer.sync({ raceId: 'race_ring_road', phase: 'racing', countdownSec: 0, elapsedMs: 2500, checkpointIndex: 0 }, true, nowMs);
  assert.equal(res.action, 'racing');
  assert.equal(res.elapsedMs, 4000);
}
console.log('PASS: Pause/resume and browser backgrounding exclude paused duration');

// 3. Frame stall (2500ms single frame) is accurately measured
{
  let nowMs = 0;
  const timer = new MonotonicRaceTimer(() => nowMs);
  timer.sync({ raceId: 'race_ring_road', phase: 'racing', countdownSec: 0, elapsedMs: 0, checkpointIndex: 0 }, true, nowMs);
  nowMs = 2500; // 2.5s stall
  const res = timer.sync({ raceId: 'race_ring_road', phase: 'racing', countdownSec: 0, elapsedMs: 0, checkpointIndex: 0 }, true, nowMs);
  assert.equal(res.elapsedMs, 2500);
}
console.log('PASS: Frame stalls accurately reflected in monotonic elapsed time');

// 4. Cancellation & restart of same raceId resets countdown cleanly
{
  let nowMs = 0;
  const timer = new MonotonicRaceTimer(() => nowMs);
  timer.sync({ raceId: 'race_ring_road', phase: 'racing', countdownSec: 0, elapsedMs: 0, checkpointIndex: 0 }, true, nowMs);
  nowMs = 4000;
  // Cancelled
  let res = timer.sync(null, true, nowMs);
  assert.equal(res.action, 'idle');
  // Restarted
  res = timer.sync({ raceId: 'race_ring_road', phase: 'countdown', countdownSec: 3, elapsedMs: 0, checkpointIndex: 0 }, true, nowMs);
  assert.equal(res.action, 'countdown');
  assert.equal(res.countdownSec, 3);
}
console.log('PASS: Race cancellation and restart reset timer cleanly');

// 5. Store PB persistence & duplicate-reward guard still intact
useProgressionStore.getState().resetAllProgress();
useProgressionStore.getState().startRace('race_ring_road_moto');
useProgressionStore.getState().beginRaceTimer();
useProgressionStore.getState().updateRaceElapsed(28400);
for (let i = 0; i < 6; i++) {
  useProgressionStore.getState().advanceRaceCheckpoint();
}
assert.equal(useProgressionStore.getState().raceBestMs.race_ring_road_moto, 28400);
assert.equal(useProgressionStore.getState().xp, 180);
// Duplicate completion with slower time preserves PB and does not duplicate XP
useProgressionStore.getState().startRace('race_ring_road_moto');
useProgressionStore.getState().beginRaceTimer();
useProgressionStore.getState().updateRaceElapsed(31000);
for (let i = 0; i < 6; i++) {
  useProgressionStore.getState().advanceRaceCheckpoint();
}
assert.equal(useProgressionStore.getState().raceBestMs.race_ring_road_moto, 28400);
assert.equal(useProgressionStore.getState().xp, 180);
console.log('PASS: Race completion PB persistence & reward integrity');
