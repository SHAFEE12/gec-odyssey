import assert from 'node:assert/strict';

const { VEHICLE_CONFIGS } = await import('../src/vehicles/vehicleRegistry.ts');
const { getCampusSurface } = await import('../src/vehicles/surfacePhysics.ts');
const {
  computeWorldVelocityXZ,
  createVehicleDynamicState,
  kmhToMs,
  msToKmh,
  stepVehicleDynamics,
} = await import('../src/vehicles/vehicleDynamics.ts');
const { evaluateVehicleCollision } = await import('../src/vehicles/collisionSystem.ts');
const { createTrafficAgent, stepTrafficAgent } = await import('../src/vehicles/trafficRoutes.ts');

const asphalt = getCampusSurface(0, 68, 'clear');

function runSteps(
  cfg: (typeof VEHICLE_CONFIGS)[string],
  state: ReturnType<typeof createVehicleDynamicState>,
  seconds: number,
  opts: { forward?: boolean; backward?: boolean; handbrake?: boolean; steerInput?: number }
) {
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    stepVehicleDynamics(cfg, state, {
      forward: opts.forward ?? false,
      backward: opts.backward ?? false,
      handbrake: opts.handbrake ?? false,
      steerInput: opts.steerInput ?? 0,
      dt,
      surface: asphalt,
    });
  }
}

// 1. Exact world-unit (1 unit = 1 m) to km/h conversion
assert.equal(Math.round(kmhToMs(120) * 100) / 100, 33.33);
assert.equal(msToKmh(33.34), 120);
assert.equal(msToKmh(41.67), 150);
assert.equal(msToKmh(55.56), 200);
assert.equal(msToKmh(61.12), 220);
assert.equal(msToKmh(7.0), 25);
assert.equal(msToKmh(12.5), 45);
console.log('PASS: Exact m/s <-> km/h speed conversions');

// 2. All 6 performance tiers reach target top speeds distinctly
{
  const expected: Array<[string, number]> = [
    ['gec_cycle', 25],
    ['gec_race_cycle', 45],
    ['gec_rider_150', 120],
    ['gec_sports_bike', 200],
    ['gec_hatch', 150],
    ['gec_sports_car', 220],
  ];
  const measured: Record<string, number> = {};
  for (const [id, targetKmh] of expected) {
    const cfg = VEHICLE_CONFIGS[id];
    const dyn = createVehicleDynamicState(0);
    runSteps(cfg, dyn, 26, { forward: true });
    const kmh = msToKmh(dyn.speed);
    measured[id] = kmh;
    assert.ok(
      kmh >= targetKmh - 4 && kmh <= targetKmh + 1,
      `${id} measured ${kmh} km/h outside expected ~${targetKmh} km/h`
    );
  }
  assert.ok(measured.gec_sports_car > measured.gec_sports_bike);
  assert.ok(measured.gec_sports_bike > measured.gec_hatch);
  assert.ok(measured.gec_hatch > measured.gec_rider_150);
  assert.ok(measured.gec_rider_150 > measured.gec_race_cycle);
  assert.ok(measured.gec_race_cycle > measured.gec_cycle);
}
console.log('PASS: All 6 vehicle tiers reach realistic speed envelopes');

// 3. Controlled lateral slip / drifting & world velocity projection
{
  const car = VEHICLE_CONFIGS.gec_sports_car;
  const s = createVehicleDynamicState(0);
  s.speed = kmhToMs(140);
  runSteps(car, s, 0.45, { forward: true, handbrake: true, steerInput: 1 });
  assert.ok(Math.abs(s.lateralSpeed) > 0.8, `Expected lateral slip > 0.8, got ${s.lateralSpeed}`);
  assert.equal(s.isDrifting, true);
  const v = computeWorldVelocityXZ(0, 10, 4);
  assert.equal(Math.round(v.vz * 100) / 100, 10);
  assert.equal(Math.round(v.vx * 100) / 100, 4);
}
console.log('PASS: Lateral slip, drifting state, and world velocity decomposition');

// 4. Collision severity tiers, particle matching, and crash consequences
{
  const minorConcrete = evaluateVehicleCollision({
    impactSpeedMs: 7.5,
    vehicleKind: 'car',
    massKg: 1220,
    targetKind: 'concrete',
    surfaceId: 'asphalt',
  });
  assert.equal(minorConcrete.severity, 'minor');
  assert.equal(minorConcrete.particleKind, 'concrete_dust');
  assert.equal(minorConcrete.riderFall, false);

  const moderateDirt = evaluateVehicleCollision({
    impactSpeedMs: 16.0,
    vehicleKind: 'motorcycle',
    massKg: 195,
    targetKind: 'soil',
    surfaceId: 'grass',
  });
  assert.equal(moderateDirt.severity, 'moderate');
  assert.equal(moderateDirt.particleKind, 'dirt_debris');
  assert.ok(moderateDirt.instabilitySec > 0.8);

  const severeBikeMetal = evaluateVehicleCollision({
    impactSpeedMs: 36.0,
    vehicleKind: 'motorcycle',
    massKg: 195,
    targetKind: 'vehicle',
    surfaceId: 'asphalt',
  });
  assert.equal(severeBikeMetal.severity, 'severe');
  assert.equal(severeBikeMetal.particleKind, 'sparks');
  assert.equal(severeBikeMetal.riderFall, true);
  assert.ok(severeBikeMetal.disableSec >= 2.0);

  const severeCar = evaluateVehicleCollision({
    impactSpeedMs: 36.0,
    vehicleKind: 'car',
    massKg: 1420,
    targetKind: 'vehicle',
    surfaceId: 'asphalt',
  });
  assert.equal(severeCar.severity, 'severe');
  assert.equal(severeCar.riderFall, false);
}
console.log('PASS: Collision severity tiers, particles, and vehicle-specific consequences');

// 5. Autonomous traffic following, stopping, overtaking, and stuck recovery
{
  const car = createTrafficAgent({
    id: 'test_car',
    kind: 'car',
    routeId: 'ext_outer_cw',
    waypointIdx: 1,
    maxCruiseSpeedMs: 16.5,
    accentColor: '#335577',
  });
  // Stationary car ahead must force stop before collision
  const fwdX = Math.sin(car.yaw);
  const fwdZ = Math.cos(car.yaw);
  const stoppedAhead = [
    {
      id: 'blocker',
      x: car.x + fwdX * 11,
      z: car.z + fwdZ * 11,
      speedMs: 0,
      vx: 0,
      vz: 0,
      kind: 'car' as const,
    },
  ];
  for (let i = 0; i < 180; i++) {
    stepTrafficAgent(car, stoppedAhead, 1 / 60);
  }
  assert.ok(car.speedMs < 0.8, `Traffic car should stop behind blocker, got ${car.speedMs}`);
  const distToBlocker = Math.hypot(
    stoppedAhead[0].x - car.x,
    stoppedAhead[0].z - car.z
  );
  assert.ok(distToBlocker >= 3.2, `Maintained safe stopping gap (${distToBlocker}m)`);

  // Slow bicycle ahead on clear road must trigger overtaking lane offset
  const passer = createTrafficAgent({
    id: 'test_passer',
    kind: 'car',
    routeId: 'ext_outer_cw',
    waypointIdx: 1,
    maxCruiseSpeedMs: 16.5,
    accentColor: '#ffffff',
  });
  const pFwdX = Math.sin(passer.yaw);
  const pFwdZ = Math.cos(passer.yaw);
  stepTrafficAgent(
    passer,
    [
      {
        id: 'slow_bike',
        x: passer.x + pFwdX * 8,
        z: passer.z + pFwdZ * 8,
        speedMs: 3.5,
        vx: pFwdX * 3.5,
        vz: pFwdZ * 3.5,
        kind: 'bicycle',
      },
    ],
    1 / 60
  );
  assert.ok(passer.laneOffset > 0 && passer.overtakeTimer > 0, 'Traffic should overtake slow bicycle');
}
console.log('PASS: Autonomous traffic stopping, safe gap, and overtaking');
