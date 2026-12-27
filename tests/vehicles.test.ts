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

const { VEHICLE_CONFIGS, PARKED_VEHICLES, SAFE_EXIT_MAX_SPEED_MS } = await import(
  '../src/vehicles/vehicleRegistry.ts'
);
const { detectSurfaceId, getCampusSurface } = await import('../src/vehicles/surfacePhysics.ts');
const {
  createVehicleDynamicState,
  RACE_PHYSICS_VERSION,
  stepVehicleDynamics,
} = await import('../src/vehicles/vehicleDynamics.ts');
const { useGameStore } = await import('../src/state/gameStore.ts');
const { useProgressionStore } = await import('../src/missions/progressionStore.ts');
const { useBadmintonStore } = await import('../src/sports/badmintonStore.ts');

const asphaltClear = getCampusSurface(0, 68, 'clear');
const asphaltRain = getCampusSurface(0, 68, 'rain');
const grassClear = getCampusSurface(15, 0, 'clear');

function stepForSeconds(
  cfg: (typeof VEHICLE_CONFIGS)[string],
  state: ReturnType<typeof createVehicleDynamicState>,
  seconds: number,
  opts: {
    forward?: boolean;
    backward?: boolean;
    handbrake?: boolean;
    steerInput?: number;
    surface?: typeof asphaltClear;
  }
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
      surface: opts.surface ?? asphaltClear,
    });
  }
}

// 1. Progressive acceleration curve (faster low-speed gain than near top speed)
{
  const moto = VEHICLE_CONFIGS.gec_rider_150;
  const s = createVehicleDynamicState(0);
  stepForSeconds(moto, s, 0.5, { forward: true });
  const lowGain = s.speed;
  stepForSeconds(moto, s, 2.5, { forward: true });
  const beforeTop = s.speed;
  stepForSeconds(moto, s, 0.5, { forward: true });
  const highGain = s.speed - beforeTop;
  assert.ok(lowGain > highGain, `Expected low-end gain (${lowGain}) > near-top gain (${highGain})`);
  assert.ok(s.speed > 0 && s.speed <= moto.maxSpeedMs);
}
console.log('PASS: Progressive acceleration curve (low-end > high-end)');

// 2. Maximum speed limits preserved across all 3 vehicles
for (const key of ['gec_rider_150', 'gec_cycle', 'gec_hatch'] as const) {
  const cfg = VEHICLE_CONFIGS[key];
  const s = createVehicleDynamicState(0);
  stepForSeconds(cfg, s, 25, { forward: true });
  assert.ok(
    s.speed <= cfg.maxSpeedMs + 1e-6 && s.speed > cfg.maxSpeedMs * 0.92,
    `${key} speed ${s.speed} should approach but never exceed ${cfg.maxSpeedMs}`
  );
}
console.log('PASS: Maximum speed limits respected for motorcycle, bicycle, and car');

// 3. Braking & handbrake behavior
{
  const car = VEHICLE_CONFIGS.gec_hatch;
  const sNormal = createVehicleDynamicState(0);
  const sHand = createVehicleDynamicState(0);
  sNormal.speed = 15;
  sHand.speed = 15;
  stepForSeconds(car, sNormal, 0.5, { backward: true });
  stepForSeconds(car, sHand, 0.5, { handbrake: true });
  assert.ok(sHand.speed < sNormal.speed, 'Handbrake should decelerate faster than service brake');
  assert.equal(sNormal.isBraking, true);
  assert.equal(sHand.isBraking, true);
}
console.log('PASS: Service braking and handbrake deceleration');

// 4. Natural coasting decelerates smoothly to standstill
{
  const cycle = VEHICLE_CONFIGS.gec_cycle;
  const s = createVehicleDynamicState(0);
  s.speed = 6.0;
  stepForSeconds(cycle, s, 0.5, {});
  assert.ok(s.speed > 0 && s.speed < 6.0, 'Should coast down smoothly');
  assert.equal(s.driveState, 'COAST');
  assert.equal(s.isPedaling, false, 'Bicycle must not pedal while coasting');
  const pedalBefore = s.pedalAngle;
  stepForSeconds(cycle, s, 0.5, {});
  assert.equal(s.pedalAngle, pedalBefore, 'Pedal crank must stay still while coasting');
  stepForSeconds(cycle, s, 12, {});
  assert.equal(s.speed, 0, 'Coasting vehicle should eventually stop');
}
console.log('PASS: Natural coasting and bicycle pedal/freewheel separation');

// 5. Speed-dependent steering & reverse direction flip
{
  const car = VEHICLE_CONFIGS.gec_hatch;
  const sLow = createVehicleDynamicState(0);
  const sHigh = createVehicleDynamicState(0);
  sLow.speed = 5.0;
  sHigh.speed = car.maxSpeedMs;
  stepForSeconds(car, sLow, 0.5, { steerInput: 1 });
  stepForSeconds(car, sHigh, 0.5, { steerInput: 1 });
  assert.ok(
    Math.abs(sHigh.steerAngle) < Math.abs(sLow.steerAngle),
    `High-speed steering angle (${sHigh.steerAngle}) should be damped vs low-speed (${sLow.steerAngle})`
  );
  // Reverse flips yaw sign
  const sRev = createVehicleDynamicState(0);
  sRev.speed = -3.0;
  stepForSeconds(car, sRev, 0.5, { backward: true, steerInput: 1 });
  assert.ok(sRev.yaw < 0, 'Reversing with left steer should rotate yaw negatively');
  assert.equal(sRev.currentGear, -1);
}
console.log('PASS: Speed-dependent steering and reverse steering inversion');

// 6. Spatial surface detection & wet-road modifiers
{
  assert.equal(detectSurfaceId(0, 68), 'asphalt'); // Ring road south
  assert.equal(detectSurfaceId(0, 58), 'concrete'); // Admin plaza
  assert.equal(detectSurfaceId(-70, 22), 'soil'); // Sports field pitch
  assert.equal(detectSurfaceId(15, 0), 'grass'); // Open lawn

  assert.equal(asphaltRain.isWet, true);
  assert.ok(asphaltRain.tractionMul < asphaltClear.tractionMul);
  assert.ok(asphaltRain.brakingMul < asphaltClear.brakingMul);
  assert.ok(grassClear.rollingResistanceMul > asphaltClear.rollingResistanceMul);

  // Stopping distance / remaining speed after braking on wet vs dry asphalt
  const moto = VEHICLE_CONFIGS.gec_rider_150;
  const dry = createVehicleDynamicState(0);
  const wet = createVehicleDynamicState(0);
  dry.speed = 14;
  wet.speed = 14;
  stepForSeconds(moto, dry, 0.5, { handbrake: true, surface: asphaltClear });
  stepForSeconds(moto, wet, 0.5, { handbrake: true, surface: asphaltRain });
  assert.ok(wet.speed > dry.speed, 'Wet asphalt must extend braking distance vs dry asphalt');
}
console.log('PASS: Surface detection, grass resistance, and rain wet-road modifiers');

// 7. Vehicle-specific config integrity (bicycle vs moto vs car)
{
  const moto = VEHICLE_CONFIGS.gec_rider_150;
  const bike = VEHICLE_CONFIGS.gec_cycle;
  const car = VEHICLE_CONFIGS.gec_hatch;
  assert.ok(bike.maxSpeedMs < moto.maxSpeedMs && moto.maxSpeedMs <= car.maxSpeedMs);
  assert.ok(car.maxReverseMs > moto.maxReverseMs && moto.maxReverseMs > bike.maxReverseMs);
  assert.equal(car.maxLeanRad, 0);
  assert.ok(moto.maxLeanRad > bike.maxLeanRad);
  assert.ok(PARKED_VEHICLES.every((p) => VEHICLE_CONFIGS[p.configId] !== undefined));
}
console.log('PASS: Vehicle-specific configuration integrity');

// 8. Invalid numerical state (NaN / Infinity) recovery
{
  const moto = VEHICLE_CONFIGS.gec_rider_150;
  const s = createVehicleDynamicState(Number.NaN);
  s.speed = Number.POSITIVE_INFINITY;
  s.steerAngle = Number.NaN;
  s.leanAngle = Number.NaN;
  s.pitchAngle = Number.NEGATIVE_INFINITY;
  stepVehicleDynamics(moto, s, {
    forward: true,
    backward: false,
    handbrake: false,
    steerInput: Number.NaN,
    dt: Number.NaN,
    surface: asphaltClear,
  });
  assert.ok(Number.isFinite(s.speed) && Number.isFinite(s.yaw) && Number.isFinite(s.steerAngle));
  assert.ok(Number.isFinite(s.leanAngle) && Number.isFinite(s.pitchAngle));
}
console.log('PASS: Invalid numerical state (NaN/Infinity) recovery');

// 9. Mount/dismount transitions & safe dismount threshold
{
  const gs = useGameStore.getState();
  gs.enterVehicle('moto_gate_1');
  assert.equal(useGameStore.getState().playerMode, 'DRIVING');
  assert.equal(useGameStore.getState().activeVehicleId, 'moto_gate_1');
  assert.ok(SAFE_EXIT_MAX_SPEED_MS > 0 && SAFE_EXIT_MAX_SPEED_MS < 2.0);
  gs.exitVehicle([-6, 1.4, 60]);
  assert.equal(useGameStore.getState().playerMode, 'ON_FOOT');
  assert.equal(useGameStore.getState().activeVehicleId, null);
  assert.deepEqual(useGameStore.getState().pendingExitPos, [-6, 1.4, 60]);
  gs.clearPendingExitPos();
}
console.log('PASS: Mount/dismount state transitions');

// 10. Benchmark isolation for badminton stats & race physics version compatibility
{
  const bm = useBadmintonStore.getState();
  const playedBefore = bm.stats.matchesPlayed;
  bm.setBenchmarkIsolation(true);
  bm.startMatch();
  bm.beginRally();
  // Simulate full 11-point win under isolation
  for (let i = 0; i < 11; i++) {
    useBadmintonStore.getState().scorePoint('player', 'IN');
    if (i < 10) {
      useBadmintonStore.getState().nextServeAfterPoint();
      useBadmintonStore.getState().beginRally();
    }
  }
  assert.equal(
    useBadmintonStore.getState().stats.matchesPlayed,
    playedBefore,
    'Benchmark isolation must prevent mutating real badminton stats'
  );
  useBadmintonStore.getState().setBenchmarkIsolation(false);
  useBadmintonStore.getState().exitMatch();

  // Race physics version tracking
  useProgressionStore.getState().resetAllProgress();
  useProgressionStore.getState().startRace('race_ring_road_moto');
  useProgressionStore.getState().beginRaceTimer();
  useProgressionStore.getState().updateRaceElapsed(29500);
  for (let i = 0; i < 6; i++) {
    useProgressionStore.getState().advanceRaceCheckpoint();
  }
  assert.equal(useProgressionStore.getState().raceBestPhysicsVersion.race_ring_road_moto, RACE_PHYSICS_VERSION);
  assert.equal(RACE_PHYSICS_VERSION, 3);
}
console.log('PASS: Sports stats benchmark isolation & race physics version tracking');
