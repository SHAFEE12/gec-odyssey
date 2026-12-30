import assert from 'node:assert/strict';
import {
  BENCHMARK_SCENARIOS,
  computeBenchmarkStats,
  serializeBenchmarkResult,
} from '../src/dev/benchmarkRunner';
import { perfMonitor } from '../src/engine/perfMonitor';
import { useProgressionStore } from '../src/missions/progressionStore';
import { gameEvents } from '../src/events/gameEvents';

// 1. Validate all controlled benchmark scenarios (11 original + 6 overhaul scenarios)
assert.ok(BENCHMARK_SCENARIOS.length >= 17, 'Expected at least 17 controlled benchmark scenarios');
const ids = new Set<string>();
for (const sc of BENCHMARK_SCENARIOS) {
  assert.ok(!ids.has(sc.id), `Duplicate scenario id: ${sc.id}`);
  ids.add(sc.id);
  assert.ok(['static_location', 'active_driving', 'active_badminton', 'npc_heavy', 'weather'].includes(sc.category));
  assert.ok(sc.measuredActivity.length > 0);
  assert.equal(sc.position.length, 3);
  assert.ok(sc.simHour >= 0 && sc.simHour <= 24);
  assert.ok(['clear', 'cloudy', 'foggy', 'rain'].includes(sc.weather));
}
console.log('PASS: 11 controlled benchmark scenarios validated');

// 2. Validate percentile, median, 1% low FPS, and init timings calculation
const samples = [
  { frameTimeMs: 10, drawCalls: 100, triangles: 50000, geometries: 40, textures: 12, jsHeapMB: 85.2 },
  { frameTimeMs: 16, drawCalls: 110, triangles: 52000, geometries: 40, textures: 12, jsHeapMB: 85.4 },
  { frameTimeMs: 16, drawCalls: 110, triangles: 52000, geometries: 40, textures: 12, jsHeapMB: 85.5 },
  { frameTimeMs: 20, drawCalls: 120, triangles: 54000, geometries: 40, textures: 12, jsHeapMB: 85.8 },
  { frameTimeMs: 50, drawCalls: 120, triangles: 54000, geometries: 40, textures: 12, jsHeapMB: 86.0 },
];
const initTimings = {
  engineInitMs: 18.5,
  physicsInitMs: 42.0,
  shaderCompileMs: 65.2,
  totalToPlayableMs: 185.0,
};
const result = computeBenchmarkStats(
  samples,
  1,
  initTimings,
  'main_gate',
  'medium',
  'clear',
  30
);
assert.equal(result.sampleCount, 5);
assert.equal(result.frameTimeMs.p50, 16);
assert.equal(result.frameTimeMs.max, 50);
assert.equal(result.medianFps, Math.round(1000 / 16));
assert.equal(result.onePercentLowFps, Math.round(1000 / 50));
assert.equal(result.drawCallsAvg, 112);
assert.equal(result.longTaskCount, 1);
assert.equal(result.initTimings.shaderCompileMs, 65.2);

const parsed = JSON.parse(serializeBenchmarkResult(result));
assert.equal(parsed.scenarioId, 'main_gate');
assert.equal(parsed.category, 'static_location');
assert.equal(parsed.progressionIsolated, true);
assert.equal(parsed.quality, 'medium');
console.log('PASS: Benchmark stats, percentiles, 1% low FPS, and JSON export');

// 3. Validate perfMonitor init timings recording
perfMonitor.recordInitTimings(initTimings);
assert.equal(perfMonitor.initTimings.totalToPlayableMs, 185.0);
assert.equal(perfMonitor.latest.initTimings.physicsInitMs, 42.0);
console.log('PASS: perfMonitor init timings recording');

// 4. Benchmark progression isolation guard
useProgressionStore.getState().resetAllProgress();
const xpBefore = useProgressionStore.getState().xp;
useProgressionStore.getState().setBenchmarkIsolation(true);
gameEvents.emit('LANDMARK_DISCOVERED', 'main_gate');
assert.equal(useProgressionStore.getState().xp, xpBefore, 'Benchmark isolation must block XP awards');
assert.equal(useProgressionStore.getState().discoveredLandmarks.length, 0);
useProgressionStore.getState().setBenchmarkIsolation(false);
console.log('PASS: Benchmark progression isolation blocks XP and saves');
