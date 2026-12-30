import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

import { EntityPool } from '../src/engine/entityPool';
import { SpatialHashGrid } from '../src/engine/spatialHashGrid';
import {
  evaluateSimulationTier,
  NPC_TIER_THRESHOLDS,
  SimulationTier,
  VEHICLE_TIER_THRESHOLDS,
} from '../src/engine/simulationTier';
import {
  FIXED_PHYSICS_DT,
  MAX_FRAME_DT,
  MAX_PHYSICS_SUBSTEPS,
  simulationLoop,
} from '../src/engine/simulationLoop';
import { performanceBudget } from '../src/engine/performanceBudget';
import { perfMonitor } from '../src/engine/perfMonitor';
import { vehicleTemplateCache } from '../src/assets/vehicleTemplateCache';
import { assetManager } from '../src/assets/assetManager';

function runPerformanceArchitectureTests() {
  // 1. EntityPool bounded capacity, state reset & reuse accounting
  let resets = 0;
  const pool = new EntityPool<{ id: number; active: boolean }>(
    'test_vehicles',
    3,
    {
      create: (idx) => ({ id: idx, active: false }),
      onAcquire: (item) => {
        item.active = true;
      },
      reset: (item) => {
        item.active = false;
        resets++;
      },
    },
    1
  );
  assert.equal(pool.idleCount, 1);
  const a = pool.acquire();
  const b = pool.acquire();
  const c = pool.acquire();
  const d = pool.acquire();
  assert.ok(a && b && c, 'Expected 3 items up to capacity');
  assert.equal(d, null, 'Expected null when pool reaches bounded capacity');
  assert.equal(pool.activeCount, 3);
  assert.ok(pool.release(b));
  assert.equal(b.active, false, 'Released item must reset cleanly');
  const b2 = pool.acquire();
  assert.equal(b2, b, 'Subsequent acquire must reuse released slot');
  assert.equal(pool.getMetrics().reuses, 2);
  pool.releaseAll();
  assert.equal(pool.activeCount, 0);
  assert.ok(resets >= 3);
  pool.disposeAll();
  console.log('PASS: EntityPool bounded capacity & state reset verified');

  // 2. SpatialHashGrid O(1) cell upsert, move & filtered radius query
  const grid = new SpatialHashGrid(20);
  grid.upsert('car_1', 'vehicle', 10, 0, 10, 2);
  grid.upsert('npc_1', 'npc', 18, 0, 12, 0.5);
  grid.upsert('npc_far', 'npc', 200, 0, 200, 0.5);

  const hits: ReturnType<typeof grid.queryRadiusInto> = [];
  grid.queryRadiusInto(12, 11, 10, hits);
  assert.equal(hits.length, 2, 'Expected both local car & npc within 10m');

  grid.queryRadiusInto(12, 11, 10, hits, 'npc');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'npc_1');

  // Move across cell boundary and confirm clean removal from old cell
  grid.upsert('car_1', 'vehicle', 150, 0, 150, 2);
  grid.queryRadiusInto(12, 11, 10, hits, 'vehicle');
  assert.equal(hits.length, 0);
  grid.queryRadiusInto(150, 150, 5, hits, 'vehicle');
  assert.equal(hits.length, 1);
  grid.remove('npc_1', 'npc');
  assert.equal(grid.size, 2);
  grid.clear();
  assert.equal(grid.size, 0);
  console.log('PASS: SpatialHashGrid cell moves & filtered radius queries verified');

  // 3. SimulationTier hysteresis & fast-approach elevation
  let tier: SimulationTier = 'NEAR';
  // Inside hysteresis exit margin (45m is > nearEnter 42m but <= nearExit 49m) -> stays NEAR
  tier = evaluateSimulationTier(45, tier, VEHICLE_TIER_THRESHOLDS);
  assert.equal(tier, 'NEAR', 'Hysteresis must hold NEAR within exit band');
  tier = evaluateSimulationTier(52, tier, VEHICLE_TIER_THRESHOLDS);
  assert.equal(tier, 'MEDIUM');
  // At 45m returning from MEDIUM (45m > nearEnter 42m) -> stays MEDIUM unless fast approaching
  tier = evaluateSimulationTier(45, tier, VEHICLE_TIER_THRESHOLDS);
  assert.equal(tier, 'MEDIUM');
  const promoted = evaluateSimulationTier(55, 'MEDIUM', VEHICLE_TIER_THRESHOLDS, {
    closingSpeedMs: 12,
  });
  assert.equal(promoted, 'NEAR', 'Fast-approaching vehicle must promote 1 tier early');
  const priority = evaluateSimulationTier(300, 'CULLED', NPC_TIER_THRESHOLDS, {
    isPriority: true,
  });
  assert.equal(priority, 'NEAR');
  console.log('PASS: Multi-level simulation hysteresis & priority elevation verified');

  // 4. SimulationLoopCoordinator fixed-timestep clamp & staggered buckets
  const stepResult = simulationLoop.advanceFrame(2.5); // 2.5s stall spike
  assert.equal(stepResult.dt, MAX_FRAME_DT, 'Huge frame delta must clamp to MAX_FRAME_DT');
  assert.ok(stepResult.substeps <= MAX_PHYSICS_SUBSTEPS, 'Substeps must cap to prevent catch-up spiral');
  assert.ok(FIXED_PHYSICS_DT > 0);

  let uiTicks = 0;
  const unsubUi = simulationLoop.subscribeUiCanvas(() => {
    uiTicks++;
  }, 5000);
  simulationLoop.advanceFrame(0.016);
  simulationLoop.advanceFrame(0.016);
  unsubUi();
  assert.ok(uiTicks <= 1, 'Throttled UI canvas bus must not fire on every 16ms frame');
  console.log('PASS: SimulationLoopCoordinator fixed-timestep clamp & UI throttle verified');

  // 5. VehicleTemplateCache static material merging & ref-counting ownership
  vehicleTemplateCache.resetAll();
  const matA = new THREE.MeshStandardMaterial({ name: 'paint', color: '#ff0000' });
  const matB = new THREE.MeshStandardMaterial({ name: 'chrome', color: '#cccccc' });
  const srcGroup = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), i < 4 ? matA : matB);
    box.position.set(i * 0.5, 0, 0);
    srcGroup.add(box);
  }
  const c1 = vehicleTemplateCache.acquireClone('/test/car.glb', 'car', srcGroup);
  const c2 = vehicleTemplateCache.acquireClone('/test/car.glb', 'car', srcGroup);
  assert.equal(vehicleTemplateCache.getTemplateCount(), 1, 'Shared template must build only once');
  assert.equal(vehicleTemplateCache.getRefCount('car:/test/car.glb'), 2);
  let c1Meshes = 0;
  c1.root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) c1Meshes++;
  });
  assert.equal(c1Meshes, 2, '6 static meshes across 2 materials must merge into 2 draw calls');
  vehicleTemplateCache.releaseClone(c1);
  assert.equal(vehicleTemplateCache.getRefCount('car:/test/car.glb'), 1);
  vehicleTemplateCache.releaseClone(c2);
  assert.equal(vehicleTemplateCache.getRefCount('car:/test/car.glb'), 0);
  vehicleTemplateCache.clearUnusedTemplates();
  assert.equal(vehicleTemplateCache.getTemplateCount(), 0);
  matA.dispose();
  matB.dispose();
  console.log('PASS: VehicleTemplateCache static merging & ref-counted disposal verified');

  // 6. AssetManager external asset ref-counting
  assert.equal(assetManager.retainExternalAsset('test_prop'), 1);
  assert.equal(assetManager.retainExternalAsset('test_prop'), 2);
  assert.equal(assetManager.releaseExternalAsset('test_prop'), 1);
  assert.equal(assetManager.releaseExternalAsset('test_prop'), 0);
  console.log('PASS: AssetManager ref-counting verified');

  // 7. Adaptive PerformanceBudgetManager hysteresis & cooldown
  performanceBudget.forceTier('nominal');
  performanceBudget.setAutoAdaptEnabled(true);
  perfMonitor.latest.frameTimeMs = 28;
  perfMonitor.latest.p95FrameMs = 34;
  // Immediate evaluate should be blocked by 4000ms cooldown after forceTier
  const now = performance.now();
  assert.equal(performanceBudget.evaluate(now + 1000).tier, 'nominal');
  // 3 sustained over-budget evaluations past cooldown step down 1 tier to balanced
  performanceBudget.evaluate(now + 4500);
  performanceBudget.evaluate(now + 5000);
  const adapted = performanceBudget.evaluate(now + 5500);
  assert.equal(adapted.tier, 'balanced');
  performanceBudget.forceTier('nominal');
  console.log('PASS: PerformanceBudgetManager cooldown & adaptive hysteresis verified');

  // 8. Offline optimized LOD GLB files integrity & poly reduction check
  const lodChecks = [
    ['public/assets/models/lod/huffy_del_lusso.glb', 'public/assets/models/huffy_del_lusso.glb'],
    ['public/assets/models/lod/sports_bike.glb', 'public/assets/models/sports_bike.glb'],
    ['public/assets/models/lod/jeep_wrangler.glb', 'public/assets/models/jeep_wrangler_sport_s_1941_2025.glb'],
    ['public/assets/models/lod/sports_car.glb', 'public/assets/models/vehicles/sports_car.glb'],
    ['public/assets/models/lod/camaro_z28.glb', 'public/assets/models/1979_chevrolet_camaro_z28.glb'],
  ];
  for (const [lodRel, rawRel] of lodChecks) {
    const lodPath = path.resolve(lodRel);
    const rawPath = path.resolve(rawRel);
    assert.ok(fs.existsSync(lodPath), `Missing LOD GLB: ${lodRel}`);
    const lodBuf = fs.readFileSync(lodPath);
    assert.equal(lodBuf.toString('utf8', 0, 4), 'glTF', `Invalid GLB magic in ${lodRel}`);
    assert.ok(
      lodBuf.byteLength < fs.statSync(rawPath).size,
      `Expected ${lodRel} to be smaller than raw GLB`
    );
  }
  console.log('PASS: Optimized vehicle LOD GLBs verified');
}

runPerformanceArchitectureTests();
