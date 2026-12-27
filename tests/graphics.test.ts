import assert from 'node:assert/strict';

// Minimal DOM/storage polyfills for headless Node verification
if (typeof globalThis.document === 'undefined') {
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => ({
        fillStyle: '',
        fillRect: () => {},
      }),
    }),
  };
}

import {
  GraphicsQuality,
  QUALITY_PRESETS,
  WeatherMode,
  parsePreferences,
  useGameStore,
} from '../src/state/gameStore';
import { campusMaterials } from '../src/assets/campusMaterials';
import { createPondRippleTexture } from '../src/world/PondWater';
import { formatCampusTime, getTimePeriod } from '../src/simulation/campusClock';

// 1. Graphics preset validation (low, medium, high, ultra)
const qualities: GraphicsQuality[] = ['low', 'medium', 'high', 'ultra'];
for (const q of qualities) {
  const p = QUALITY_PRESETS[q];
  assert.ok(p, `Missing preset for ${q}`);
  assert.ok(p.shadowMapSize >= 512, `${q} shadowMapSize invalid`);
  assert.ok(p.drawDistance >= 180, `${q} drawDistance invalid`);
  assert.ok(['static', 'ripples', 'glossy'].includes(p.waterMode));
  assert.ok(p.rainCount >= 0, `${q} rainCount invalid`);
  assert.ok(p.envIntensity > 0 && p.envIntensity <= 1.0, `${q} envIntensity invalid`);
  assert.ok(p.anisotropy >= 1, `${q} anisotropy invalid`);
  assert.ok(p.vegetationLodDist >= 60, `${q} vegetationLodDist invalid`);
}
assert.equal(QUALITY_PRESETS.low.waterMode, 'static');
assert.equal(QUALITY_PRESETS.low.useHighDetailVehicleGlb, false);
assert.equal(QUALITY_PRESETS.medium.useHighDetailVehicleGlb, true);
assert.equal(QUALITY_PRESETS.low.rainCount, 0);
assert.equal(QUALITY_PRESETS.ultra.waterMode, 'glossy');
assert.ok(QUALITY_PRESETS.ultra.rainCount > QUALITY_PRESETS.low.rainCount);
console.log('PASS: Graphics preset validation (low, medium, high, ultra)');

// 2. Weather mode validation & store updates
const weathers: WeatherMode[] = ['clear', 'cloudy', 'foggy', 'rain'];
for (const w of weathers) {
  useGameStore.getState().setWeatherMode(w);
  assert.equal(useGameStore.getState().weatherMode, w);
}
useGameStore.getState().setGraphicsQuality('ultra');
assert.equal(useGameStore.getState().graphicsQuality, 'ultra');
console.log('PASS: Weather mode & graphics quality store updates');

// 3. Preference persistence & invalid preference recovery
const validPrefs = parsePreferences(
  JSON.stringify({
    graphicsQuality: 'ultra',
    lowMemoryMode: true,
    weatherMode: 'rain',
    mouseSensitivity: 1.8,
    masterVolume: 0.5,
  })
);
assert.equal(validPrefs.graphicsQuality, 'ultra');
assert.equal(validPrefs.lowMemoryMode, true);
assert.equal(validPrefs.weatherMode, 'rain');
assert.equal(validPrefs.mouseSensitivity, 1.8);
assert.equal(validPrefs.masterVolume, 0.5);

useGameStore.getState().setWebglContextLost(true);
assert.equal(useGameStore.getState().webglContextLost, true);
useGameStore.getState().triggerWebglRetry();
assert.equal(useGameStore.getState().webglContextLost, false);
assert.equal(useGameStore.getState().webglRetryCount, 1);

const recoveredPrefs = parsePreferences('{corrupted-json!!!');
assert.equal(recoveredPrefs.graphicsQuality, 'medium');
assert.equal(recoveredPrefs.weatherMode, 'clear');

const clampedPrefs = parsePreferences(
  JSON.stringify({
    graphicsQuality: 'invalid_tier',
    weatherMode: 'tornado',
    mouseSensitivity: 99,
    masterVolume: -5,
  })
);
assert.equal(clampedPrefs.graphicsQuality, 'medium');
assert.equal(clampedPrefs.weatherMode, 'clear');
assert.equal(clampedPrefs.mouseSensitivity, 2.5);
assert.equal(clampedPrefs.masterVolume, 0);
console.log('PASS: Preference parsing & invalid preference recovery');

// 4. Material caching & resource lifecycle
const wallA = campusMaterials.getWallCreamMaterial();
const wallB = campusMaterials.getWallCreamMaterial();
const terraA = campusMaterials.getTerracottaMaterial();
const metalA = campusMaterials.getMetalMaterial();
const glassA = campusMaterials.getGlassMaterial();
assert.strictEqual(wallA, wallB, 'Wall material should be cached');
assert.ok(terraA !== wallA && metalA !== glassA);

campusMaterials.disposeAll();
const wallAfterDispose = campusMaterials.getWallCreamMaterial();
assert.notStrictEqual(wallA, wallAfterDispose, 'disposeAll should clear cached materials');
campusMaterials.disposeAll();
console.log('PASS: Material caching & resource disposal lifecycle');

// 5. Simulation clock & day/night period mapping
assert.equal(getTimePeriod(8), 'morning');
assert.equal(getTimePeriod(13), 'afternoon');
assert.equal(getTimePeriod(18), 'evening');
assert.equal(getTimePeriod(22), 'night');
assert.equal(formatCampusTime(9 * 60 + 30).formatted, '09:30 AM');
// 6. Pond ripple texture creation & repeated disposal lifecycle
for (let cycle = 0; cycle < 3; cycle++) {
  const pondTex = createPondRippleTexture();
  assert.ok(pondTex, 'Expected pond ripple texture');
  pondTex.dispose();
}
console.log('PASS: Pond ripple texture creation & repeated disposal lifecycle');
