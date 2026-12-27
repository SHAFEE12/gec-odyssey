import assert from 'node:assert/strict';
import {
  evaluatePondPlayerState,
  evaluatePondVehicleState,
  getPondBedHeightLocal,
  getPondWaterDepthAt,
  PLAYER_CAPSULE_HALF_HEIGHT,
  POND_CENTER_X,
  POND_CENTER_Z,
  POND_WATER_Y,
} from '../src/world/pondPhysics';
import { createPondSurfaceGeometry } from '../src/world/PondWater';
import { getFootstepAcoustics, resolveFootstepSurface } from '../src/audio/spatialAudio';

// 1. Pond basin depth profile & rim alignment
{
  assert.equal(getPondBedHeightLocal(16.8, 0), 0, 'Ground outside pond rim must sit flush at y=0');
  const shallowBed = getPondBedHeightLocal(14.0, 0);
  const centerBed = getPondBedHeightLocal(0, 0);
  assert.ok(shallowBed < POND_WATER_Y && shallowBed > -0.65, `Expected shallow shelf bed below water, got ${shallowBed}`);
  assert.ok(centerBed < -1.4, `Expected deep center basin below -1.4m, got ${centerBed}`);
  assert.equal(getPondWaterDepthAt(POND_CENTER_X + 20, POND_CENTER_Z), 0);
  assert.ok(getPondWaterDepthAt(POND_CENTER_X, POND_CENTER_Z) > 1.3);
}
console.log('PASS: Pond basin depth profile & rim flush alignment');

// 2. Player wading, deep-water blocking, and shore recovery
{
  // Standing on dry ground outside rim
  const dry = evaluatePondPlayerState(POND_CENTER_X, 0.82, POND_CENTER_Z + 18.0);
  assert.equal(dry.inWater, false);
  assert.equal(dry.speedMultiplier, 1.0);
  assert.equal(dry.shouldRecover, false);

  // Wading on submerged ghat step / shallow shelf (r = 14.3, feet at -0.35)
  const wading = evaluatePondPlayerState(
    POND_CENTER_X,
    -0.35 + PLAYER_CAPSULE_HALF_HEIGHT,
    POND_CENTER_Z + 14.3
  );
  assert.equal(wading.inWater, true);
  assert.equal(wading.isWading, true);
  assert.equal(wading.isDeepBlocked, false);
  assert.equal(wading.shouldRecover, false);
  assert.ok(wading.speedMultiplier > 0.5 && wading.speedMultiplier < 0.95);

  // Deep-water edge (r = 12.6) blocks walking further into center
  const deepEdge = evaluatePondPlayerState(
    POND_CENTER_X,
    -0.55 + PLAYER_CAPSULE_HALF_HEIGHT,
    POND_CENTER_Z + 12.6
  );
  assert.equal(deepEdge.isDeepBlocked, true);
  assert.equal(deepEdge.shouldRecover, false);

  // Center of pond triggers safe shore recovery
  const center = evaluatePondPlayerState(
    POND_CENTER_X,
    -1.2 + PLAYER_CAPSULE_HALF_HEIGHT,
    POND_CENTER_Z
  );
  assert.equal(center.shouldRecover, true);
  assert.ok(
    Math.hypot(center.recoveryPos[0] - POND_CENTER_X, center.recoveryPos[2] - POND_CENTER_Z) > 17.0
  );
}
console.log('PASS: Player shallow wading, deep-water block, and shore recovery');

// 3. Vehicle shoreline blocking & pond recovery
{
  // Well outside pond
  const safe = evaluatePondVehicleState(POND_CENTER_X, 0.7, POND_CENTER_Z + 22.0, 0, -8, 1.0);
  assert.equal(safe.blocked, false);
  assert.equal(safe.shouldRecover, false);

  // Driving straight toward south rim (r = 17.8, vz = -10 toward pond center)
  const approaching = evaluatePondVehicleState(POND_CENTER_X, 0.7, POND_CENTER_Z + 17.8, 2, -10, 1.0);
  assert.equal(approaching.blocked, true);
  assert.equal(approaching.shouldRecover, false);
  assert.ok(Math.abs(approaching.clampedVz) < 1e-6, 'Inward radial velocity toward pond must be zeroed');
  assert.equal(approaching.clampedVx, 2, 'Tangential sliding velocity along rim should remain intact');

  // Inside pond recovers to dry shore
  const inside = evaluatePondVehicleState(POND_CENTER_X + 4, -0.5, POND_CENTER_Z, 0, 0, 1.0);
  assert.equal(inside.shouldRecover, true);
  const recDist = Math.hypot(inside.recoveryPos[0] - POND_CENTER_X, inside.recoveryPos[2] - POND_CENTER_Z);
  assert.ok(recDist > 18.0, `Expected vehicle recovery outside rim, got dist=${recDist}`);
}
console.log('PASS: Vehicle pond shoreline blocking & shore recovery');

// 4. Pond surface polar geometry & disposal
{
  const geo = createPondSurfaceGeometry();
  assert.ok(geo.attributes.position.count > 500, 'Expected subdivided pond surface mesh for wavelets');
  geo.dispose();
}
console.log('PASS: Subdivided pond water surface geometry & disposal');

// 5. Water footstep surface acoustics
{
  assert.equal(resolveFootstepSurface({ x: POND_CENTER_X, z: POND_CENTER_Z + 14.3, isIndoor: false, isWet: false, inWater: true }), 'water');
  const waterStep = getFootstepAcoustics('water', false);
  const concreteStep = getFootstepAcoustics('concrete', false);
  assert.ok(waterStep.durationSec > concreteStep.durationSec);
  assert.ok(waterStep.gain > concreteStep.gain);
}
console.log('PASS: Water wading footstep surface & acoustics');
