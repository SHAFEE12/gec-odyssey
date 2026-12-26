import assert from 'node:assert/strict';

const storage = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => { storage.set(k, v); },
  removeItem: (k: string) => { storage.delete(k); },
  clear: () => { storage.clear(); },
  key: () => null,
  get length() { return storage.size; },
};

const { COURT, stepShuttlePhysics, isMatchOver } = await import('../src/sports/badmintonEngine.ts');
const { useBadmintonStore } = await import('../src/sports/badmintonStore.ts');
const { useProgressionStore } = await import('../src/missions/progressionStore.ts');

// 1. Net fault swept-collision check
const netShuttle = {
  x: COURT.centerX,
  y: 0.7,
  z: COURT.netZ + 0.3,
  vx: 0,
  vy: 0,
  vz: -18,
  lastHitter: 'player' as const,
};
const netRes = stepShuttlePhysics(netShuttle, 0.05);
assert.equal(netRes.hitNet, true);
assert.equal(netRes.pointWinner, 'opponent');
console.log('PASS: Badminton swept net-fault collision');

// 2. In-bounds vs out-of-bounds scoring
const inShuttle = {
  x: COURT.centerX,
  y: 0.05,
  z: COURT.netZ - 2.0,
  vx: 0,
  vy: -2,
  vz: 0,
  lastHitter: 'player' as const,
};
assert.equal(stepShuttlePhysics(inShuttle, 0.02).pointWinner, 'player');

const outShuttle = {
  x: COURT.centerX + 5.0,
  y: 0.05,
  z: COURT.netZ - 2.0,
  vx: 0,
  vy: -2,
  vz: 0,
  lastHitter: 'player' as const,
};
assert.equal(stepShuttlePhysics(outShuttle, 0.02).pointWinner, 'opponent');
console.log('PASS: Court boundary IN vs OUT scoring');

// 3. Duplicate scoring prevention + full 11-point match completion + XP/achievements
useProgressionStore.getState().resetAllProgress();
const b = useBadmintonStore.getState();
b.startMatch();
assert.equal(useBadmintonStore.getState().matchState, 'COUNTDOWN');
b.beginServe();
b.beginRally();

b.scorePoint('player', 'In Court');
b.scorePoint('player', 'Duplicate test'); // MUST be ignored while POINT_SCORED
assert.equal(useBadmintonStore.getState().playerScore, 1);

for (let i = 1; i < 11; i++) {
  useBadmintonStore.getState().nextServeAfterPoint();
  useBadmintonStore.getState().beginRally();
  useBadmintonStore.getState().scorePoint('player', 'Smash');
}
assert.equal(useBadmintonStore.getState().matchState, 'COMPLETED');
assert.equal(useBadmintonStore.getState().winner, 'player');
assert.equal(isMatchOver(11, 4), 'player');
assert.equal(useBadmintonStore.getState().stats.wins, 1);
assert.ok(useProgressionStore.getState().unlockedAchievements.includes('ach_sport_first_match'));
assert.ok(useProgressionStore.getState().unlockedAchievements.includes('ach_sport_first_win'));
console.log(`PASS: Full 11-point match, duplicate-score guard, stats & achievements (XP=${useProgressionStore.getState().xp})`);
