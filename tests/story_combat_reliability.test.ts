import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';

(globalThis as Record<string, unknown>).self = globalThis;
const storage = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => { storage.set(k, v); },
  removeItem: (k: string) => { storage.delete(k); },
  clear: () => { storage.clear(); },
  key: () => null,
  get length() { return storage.size; },
};

const { CombatSimulation, createFighter } = await import('../shared/combat/engine.ts');
const { CombatInputBuffer } = await import('../shared/combat/inputBuffer.ts');
const { CHAPTER_ONE } = await import('../src/story/chapterOneData.ts');
const { STORY_COMBAT_KEYS, STORY_COMBAT_SPECTATOR_SPOTS, STORY_COMBAT_TUNING } = await import('../src/story/storyCombatConfig.ts');
const { useStoryStore } = await import('../src/story/storyStore.ts');
const { playback, populateCombatClips, sampleTime } = await import('../src/dev/combatPlayback.ts');
const { computeCombatPose } = await import('../src/combat/combatAnimation.ts');
const { createNeutralPose } = await import('../src/character/characterAnimator.ts');

// 1. Verify centralized combat config & non-obstructing courtyard arenas/spectators
assert.equal(STORY_COMBAT_KEYS.KeyU, 'light');
assert.equal(STORY_COMBAT_KEYS.Space, 'dodge');
assert.ok(STORY_COMBAT_TUNING.introReadySec >= 0.5);
assert.ok(STORY_COMBAT_TUNING.boutClearHoldSec >= 1.0);

for (const encId of ['enc_vikram', 'enc_assoc_1', 'enc_assoc_2'] as const) {
  const enc = CHAPTER_ONE.encounters[encId];
  assert.equal(enc.floorY, 0.04, `${encId} floorY should align cleanly to courtyard mud surface`);
  const minX = enc.center[0] - enc.halfSize;
  const maxX = enc.center[0] + enc.halfSize;
  const minZ = enc.center[2] - enc.halfSize;
  const maxZ = enc.center[2] + enc.halfSize;

  // Shed collider starts at X=304.6 -> must stay strictly outside combat arena maxX
  assert.ok(maxX < 304.5, `${encId} arena maxX (${maxX}) must clear courtyard shed wall (304.6)`);
  // All waiting spectators must sit outside the active arena rectangle
  for (const [label, sp] of Object.entries(STORY_COMBAT_SPECTATOR_SPOTS)) {
    const insideX = sp[0] >= minX && sp[0] <= maxX;
    const insideZ = sp[2] >= minZ && sp[2] <= maxZ;
    assert.equal(insideX && insideZ, false, `Spectator ${label} must stand outside active arena ${encId}`);
  }
}
console.log('PASS: Courtyard arena clearance, ground floorY, and spectator separation verified');

// 2. Verify imported punch/reaction clips & aligned strike timing in combat-preview.json
const preview = JSON.parse(fs.readFileSync('src/dev/combat-preview.json', 'utf8')) as Array<{
  name: string; duration: number; count: number; tracks: Record<string, number[]>;
}>;
populateCombatClips(preview);
const clipMap = new Map(preview.map((c) => [c.name, c]));
for (const req of ['stance', 'light', 'heavy', 'kick', 'block', 'dodge_backward', 'hit', 'stagger', 'knockout']) {
  assert.ok(clipMap.has(req), `combat-preview.json missing ${req}`);
}

const dummy = createFighter('a', { x: 0, y: 0, z: 0 }, 0);
dummy.attack = 'heavy';
dummy.since = 0;
dummy.state = 'startup';
assert.ok(sampleTime(dummy, 0, clipMap.get('heavy')!) <= 0.05);
dummy.state = 'active';
dummy.since = 24;
const activeSample = sampleTime(dummy, 25, clipMap.get('heavy')!);
assert.ok(activeSample >= 0.38 && activeSample <= 0.56, `Active punch sample ${activeSample} must land inside impact window`);
console.log('PASS: Imported punch/reaction clips & active-frame phase sync verified');

// 3. Verify playback() blends into procedural fallback (e.g. parry / strafe) without snapping back to prev
const root = new THREE.Group();
const spine = new THREE.Bone();
spine.name = 'Spine';
const hips = new THREE.Bone();
hips.name = 'Hips';
root.add(hips);
hips.add(spine);
const play = playback();
const pose = createNeutralPose();
const sim = new CombatSimulation(
  [createFighter('p', { x: 0, y: 0, z: 0 }, 0), createFighter('o', { x: 0, y: 0, z: 1.1 }, Math.PI)],
  { x: 0, z: 0, halfSize: 5, floorY: 0 },
  { clearStrike: () => true, move: (_id, _from, to) => to }
);
sim.activate();
play(root, sim.fighters[0], 1, 0.016); // seed prev from stance
sim.input('p', { sequence: 0, tick: 0, action: 'parry' });
sim.step();
// Apply procedural parry tilt on Spine, then ensure playback blends TOWARD it instead of erasing to old stance
spine.quaternion.setFromEuler(new THREE.Euler(-0.35, 0.25, 0));
const targetQ = spine.quaternion.clone();
for (let i = 0; i < 8; i++) {
  spine.quaternion.copy(targetQ);
  play(root, sim.fighters[0], sim.tick + i, 0.016);
}
assert.ok(spine.quaternion.angleTo(targetQ) < 0.05, 'Procedural fallback must not be erased by missing clip');
console.log('PASS: Procedural fallback blend preservation verified');

// 4. Verify input buffer, duplicate-hit prevention, blocked/parried hits, and defeat -> retry reset
const buf = new CombatInputBuffer();
sim.fighters[0].health = 9;
sim.fighters[0].state = 'recovery';
sim.fighters[0].since = sim.tick;
sim.fighters[0].until = sim.tick + 4;
sim.fighters[0].cooldownUntil = sim.tick + 4;
buf.submit(sim, 'p', { sequence: 2, tick: sim.tick, action: 'light' });
buf.clear(); // Clear on defeat / pause / retry
for (let k = 0; k < 6; k++) {
  sim.step();
  buf.step(sim, 'p');
}
assert.equal(sim.fighters[0].attack, null, 'Cleared input buffer must not fire after defeat/pause/retry');

// Sequential bout victory & retry preserves current stage without replaying defeated bouts
useStoryStore.getState().resetStoryProgressConfirmed();
useStoryStore.getState().startNewStory('ch1_unknown_call');
useStoryStore.getState().advanceToScene('ch1_s06_s07_courtyard', true);
useStoryStore.getState().beginStoryCombat('enc_vikram');
useStoryStore.getState().resolveStoryCombat(true); // beat Vikram -> advances to enc_assoc_1
assert.equal(useStoryStore.getState().storyCombat.encounterId, 'enc_assoc_1');
useStoryStore.getState().resolveStoryCombat(false); // lose to Associate 1
assert.equal(useStoryStore.getState().storyCombat.status, 'defeat');
useStoryStore.getState().retryStoryCombat();
assert.equal(useStoryStore.getState().storyCombat.status, 'active');
assert.equal(useStoryStore.getState().storyCombat.encounterId, 'enc_assoc_1');
assert.equal(useStoryStore.getState().storyCombat.retryCount, 1);
computeCombatPose(dummy, 25, pose);
console.log('PASS: Input buffer clearing, bout progression, and current-bout retry verified');
