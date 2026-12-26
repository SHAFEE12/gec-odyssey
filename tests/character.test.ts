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

const {
  DEFAULT_APPEARANCE,
  sanitizeAppearance,
  useCharacterStore,
} = await import('../src/character/characterStore.ts');
const {
  computeCharacterPose,
  createNeutralPose,
  lerpCharacterPose,
} = await import('../src/character/characterAnimator.ts');

// 1. Sanitization & corrupted data recovery
const corrupted = sanitizeAppearance({
  displayName: '   ',
  gender: 'alien',
  hairStyle: 'mohawk',
  topColor: 'not-a-hex',
  bottomStyle: 123,
  backpackStyle: 'jetpack',
});
assert.equal(corrupted.displayName, DEFAULT_APPEARANCE.displayName);
assert.equal(corrupted.gender, DEFAULT_APPEARANCE.gender);
assert.equal(corrupted.hairStyle, DEFAULT_APPEARANCE.hairStyle);
assert.equal(corrupted.topColor, DEFAULT_APPEARANCE.topColor);
assert.equal(corrupted.bottomStyle, DEFAULT_APPEARANCE.bottomStyle);
assert.equal(corrupted.backpackStyle, DEFAULT_APPEARANCE.backpackStyle);
console.log('PASS: Corrupted customization sanitization & recovery');

// 2. Store persistence & reset
useCharacterStore.getState().updateAppearance({
  displayName: 'Ananya',
  gender: 'female',
  hairStyle: 'ponytail',
  topStyle: 'shirt',
  topColor: '#2563eb',
});
const saved = JSON.parse(localStorage.getItem('gec_odyssey_character_v1') || '{}');
assert.equal(saved.version, 1);
assert.equal(saved.appearance.displayName, 'Ananya');
assert.equal(saved.appearance.gender, 'female');
assert.equal(saved.appearance.hairStyle, 'ponytail');

useCharacterStore.getState().resetAppearance();
assert.equal(useCharacterStore.getState().appearance.displayName, DEFAULT_APPEARANCE.displayName);
console.log('PASS: Character customization persistence & reset');

// 3. Animation state solver & smooth pose blending across all 12 states
const cur = createNeutralPose();
const target = createNeutralPose();
const states = [
  'idle',
  'walk',
  'run',
  'sprint',
  'jump',
  'land',
  'sit',
  'ride_moto',
  'ride_bike',
  'drive_car',
  'badminton_idle',
  'badminton_swing',
] as const;

for (const st of states) {
  computeCharacterPose(st, 1.2, target);
  assert.ok(Number.isFinite(target.bodyY) && Number.isFinite(target.leftLegX));
  lerpCharacterPose(cur, target, 0.5);
  assert.ok(Number.isFinite(cur.bodyY) && Number.isFinite(cur.rightArmX));
}
computeCharacterPose('sit', 0, target);
assert.ok(target.leftLegX < -1.0 && target.leftKneeX > 1.0, 'Sit pose must bend hips and knees');
console.log('PASS: All 12 animation states & smooth pose blending');
