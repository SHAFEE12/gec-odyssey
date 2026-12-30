import assert from 'node:assert/strict';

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

const { useStoryStore } = await import('../src/story/storyStore.ts');
const { useGameStore } = await import('../src/state/gameStore.ts');
const {
  COMPANION_SAVE_KEY,
  findNearbySharedSeat,
  liveSanaTransform,
  parseCompanionSave,
  useSanaCompanionStore,
} = await import('../src/companion/sanaCompanionStore.ts');
const {
  computeFollowSlot,
  findCompanionPath,
  findSafeCompanionSpawn,
  isPointWalkableForCompanion,
  resolveSolidBoundaryPush,
} = await import('../src/companion/sanaNavigation.ts');
const {
  computeCompanionVehicleControl,
  findCompanionRoadPath,
} = await import('../src/companion/sanaVehicleFollow.ts');

// Reset cleanly before tests
useStoryStore.getState().resetStoryProgressConfirmed();
useSanaCompanionStore.getState().resetCompanion();

// 1. Stage 1: Chapter One completion -> Continue Exploring -> vehicle dismount preserves Sana cleanly
useStoryStore.getState().startNewStory('ch1_unknown_call');
assert.equal(useSanaCompanionStore.getState().unlocked, false);
assert.equal(useSanaCompanionStore.getState().state, 'inactive');

// Fast-forward to return ride in Chapter One & complete chapter
useStoryStore.getState().advanceToScene('ch1_s11_second_call', false);
useStoryStore.getState().setSanaPassengerVehicleId('moto_gate_1');
useStoryStore.getState().applyEffects([{ type: 'complete_chapter', chapterId: 'ch1_unknown_call' }]);
assert.equal(useSanaCompanionStore.getState().unlocked, true);
assert.equal(useSanaCompanionStore.getState().state, 'riding_passenger');

useStoryStore.getState().enterFreeRoam(true);
assert.equal(useStoryStore.getState().sanaPassengerVehicleId, 'moto_gate_1');
assert.equal(useSanaCompanionStore.getState().state, 'riding_passenger');
assert.equal(liveSanaTransform.visibleOnFoot, false, 'Must not render duplicate on-foot Sana while riding passenger');

// Dismount beside stopped vehicle -> transitions cleanly to following on foot
const safeDismount = findSafeCompanionSpawn({
  anchorX: -4.8,
  anchorY: 0.04,
  anchorZ: 60.0,
  anchorYaw: Math.PI,
  playerX: -6.2,
  playerZ: 60.0,
  sideDist: 1.35,
});
assert.ok(isPointWalkableForCompanion(safeDismount[0], safeDismount[2]));
assert.ok(Math.hypot(safeDismount[0] - -6.2, safeDismount[2] - 60.0) >= 0.95);

useSanaCompanionStore.getState().dismountPassenger(safeDismount, Math.PI);
assert.equal(useStoryStore.getState().sanaPassengerVehicleId, null);
assert.equal(useSanaCompanionStore.getState().state, 'following');
assert.equal(liveSanaTransform.visibleOnFoot, true);
console.log('PASS: Stage 1 disappearance fix & ride -> dismount -> follow continuity verified');

// 2. Hybrid campus + Canteen + external road navigation & obstacle push
const toCanteen = findCompanionPath(0, 54, 55.05, 23.4);
assert.equal(toCanteen.reachable, true);
assert.ok(toCanteen.waypoints.length >= 2, 'Should route cleanly through plaza/east ring road to Canteen doorway');

const toExternal = findCompanionPath(0, 58, 296, 28);
assert.equal(toExternal.reachable, true);
assert.ok(toExternal.waypoints.length >= 3, 'Should bridge campus gate onto external countryside road network');

assert.equal(isPointWalkableForCompanion(-14, -43), false, 'Pond center must not be walkable');
const pondSafe = resolveSolidBoundaryPush(-14, -40, 0.45);
assert.ok(Math.hypot(pondSafe.x - -14, pondSafe.z - -43) > 15.0);

const followSlot = computeFollowSlot(0, 54, 0);
assert.ok(isPointWalkableForCompanion(followSlot.x, followSlot.z));
assert.ok(
  Math.hypot(followSlot.x - 0, followSlot.z - 54) <= 1.05,
  'Sana companion follow slot stays close beside Saleem'
);
console.log('PASS: Stage 1 hybrid campus/canteen/external navigation & pond/building collision verified');

// 3. Stage 2: Companion interactions, canteen & bench seating, shared ride & dismissal persistence
assert.equal(findNearbySharedSeat(0, 0.9, 54, 5.0), null, 'No bench right in center plaza');
const canteenSeat = findNearbySharedSeat(54.3, 0.9, 23.8, 5.2);
assert.ok(canteenSeat && canteenSeat.kind === 'canteen', 'Canteen dining seat should be detected when nearby');

useSanaCompanionStore.getState().commandSitTogether(canteenSeat);
assert.equal(useSanaCompanionStore.getState().state, 'approaching_seat');
assert.ok(useGameStore.getState().sittingState !== null);
useSanaCompanionStore.getState().markSeated();
assert.equal(useSanaCompanionStore.getState().state, 'sitting');
useSanaCompanionStore.getState().commandStandFromSeat();
assert.equal(useSanaCompanionStore.getState().state, 'following');

// Repeated mount -> dismount -> reset safety cycles
for (let i = 0; i < 4; i++) {
  useSanaCompanionStore.getState().commandBoardVehicle('car_gate_1', [-11.2, 0.04, 58.0]);
  assert.equal(useSanaCompanionStore.getState().state, 'boarding');
  useSanaCompanionStore.getState().completeBoarding('car_gate_1');
  assert.equal(useSanaCompanionStore.getState().state, 'riding_passenger');
  assert.equal(useStoryStore.getState().sanaPassengerVehicleId, 'car_gate_1');
  useSanaCompanionStore.getState().handleVehicleLostOrReset('car_gate_1', [-10.0, 0.04, 58.0], Math.PI);
  assert.equal(useSanaCompanionStore.getState().state, 'following');
  assert.equal(useStoryStore.getState().sanaPassengerVehicleId, null);
}

// Wait & reload reconstruction (never restores stale vehicle IDs)
useSanaCompanionStore.getState().commandWaitHere();
const savedRaw = localStorage.getItem(COMPANION_SAVE_KEY);
const parsed = parseCompanionSave(savedRaw);
assert.equal(parsed.unlocked, true);
assert.equal(parsed.persistedMode, 'waiting');
assert.ok(parsed.waitPos !== null);

useSanaCompanionStore.getState().commandDismiss();
assert.equal(useSanaCompanionStore.getState().state, 'dismissed');
useSanaCompanionStore.getState().finishDismissalUnload();
assert.equal(useSanaCompanionStore.getState().state, 'inactive');
useSanaCompanionStore.getState().recallCompanion();
assert.equal(useSanaCompanionStore.getState().state, 'following');
console.log('PASS: Stage 2 canteen/bench seating, contextual rides, dismissal & save persistence verified');

// 4. Stage 3: Separate-vehicle motorcycle road following, corner slowing, braking & curb parking
useSanaCompanionStore.getState().commandFollowInVehicle('moto_hub_gate_1', [11.6, 0.04, 122.0]);
assert.equal(useSanaCompanionStore.getState().state, 'approaching_vehicle');
useSanaCompanionStore.getState().completeDriverMount('moto_hub_gate_1');
assert.equal(useSanaCompanionStore.getState().state, 'driving_separate');
assert.equal(liveSanaTransform.visibleOnFoot, false);

const roadPath = findCompanionRoadPath(0, 144, 185, 60);
assert.ok(roadPath.length >= 2, 'Separate vehicle must plan on road network');

const ctrlMoving = computeCompanionVehicleControl({
  vehX: 0,
  vehZ: 100,
  vehYaw: 0,
  vehSpeedMs: 5,
  playerX: 0,
  playerZ: 140,
  playerYaw: 0,
  playerSpeedMs: 12,
  playerIsDriving: true,
  waypoints: [{ x: 0, z: 132, speedLimitMs: 14 }],
  obstacles: [],
});
assert.equal(ctrlMoving.forward, true);
assert.equal(ctrlMoving.shouldParkAndDismount, false);

// Obstacles ahead must trigger braking
const ctrlBlocked = computeCompanionVehicleControl({
  vehX: 0,
  vehZ: 100,
  vehYaw: 0,
  vehSpeedMs: 8,
  playerX: 0,
  playerZ: 140,
  playerYaw: 0,
  playerSpeedMs: 12,
  playerIsDriving: true,
  waypoints: [{ x: 0, z: 132, speedLimitMs: 14 }],
  obstacles: [{ x: 0.2, z: 103.5, radius: 1.2, kind: 'vehicle_moving' }],
});
assert.equal(ctrlBlocked.forward, false);
assert.equal(ctrlBlocked.backward, true);

// Stopped player within curb range triggers clean park + dismount back to walking
const ctrlPark = computeCompanionVehicleControl({
  vehX: 0,
  vehZ: 54,
  vehYaw: 0,
  vehSpeedMs: 0.4,
  playerX: 0,
  playerZ: 59,
  playerYaw: 0,
  playerSpeedMs: 0,
  playerIsDriving: false,
  waypoints: [{ x: 0, z: 58, speedLimitMs: 8 }],
  obstacles: [],
});
assert.equal(ctrlPark.shouldParkAndDismount, true);
useSanaCompanionStore.getState().parkAndDismountSeparateVehicle([1.4, 0.04, 54], 0);
assert.equal(useSanaCompanionStore.getState().state, 'following');
assert.equal(liveSanaTransform.visibleOnFoot, true);

// Story replay cleanly resets companion
useStoryStore.getState().startNewStory('ch1_unknown_call');
assert.equal(useSanaCompanionStore.getState().unlocked, false);
assert.equal(useSanaCompanionStore.getState().state, 'inactive');
console.log('PASS: Stage 3 road-network convoy control, obstacle braking, curb parking & replay reset verified');

// 5. Girls Hostel drop-off flow & curved convoy catch-up navigation
const { clearConvoyBreadcrumbs, recordConvoyBreadcrumb } = await import(
  '../src/companion/sanaVehicleFollow.ts'
);
const { GIRLS_HOSTEL_FRONT_POS } = await import('../src/companion/sanaNavigation.ts');

clearConvoyBreadcrumbs();
recordConvoyBreadcrumb(0, 68, 14);
recordConvoyBreadcrumb(-20, 68, 16);
recordConvoyBreadcrumb(-38, 66, 15);
recordConvoyBreadcrumb(-42, 48, 17);
const curvedPath = findCompanionRoadPath(0, 66, -42, 36);
assert.ok(curvedPath.length >= 2, 'Convoy follows player curved breadcrumb trail around corners');

const ctrlCatchUp = computeCompanionVehicleControl({
  vehX: 0,
  vehZ: 144,
  vehYaw: -Math.PI / 2,
  vehSpeedMs: 12,
  playerX: -120,
  playerZ: 144,
  playerYaw: -Math.PI / 2,
  playerSpeedMs: 20,
  playerIsDriving: true,
  waypoints: [{ x: -80, z: 144, speedLimitMs: 12 }],
  obstacles: [],
});
assert.equal(ctrlCatchUp.forward, true, 'Must accelerate aggressively to close large >100m convoy gaps');

useSanaCompanionStore.getState().unlockAfterChapterOne('following', null);
useSanaCompanionStore.getState().commandDropAtGirlsHostel();
assert.equal(useSanaCompanionStore.getState().dropOffHostelActive, true);
assert.equal(useSanaCompanionStore.getState().state, 'following');
assert.equal(useGameStore.getState().mapDestination?.x, GIRLS_HOSTEL_FRONT_POS[0]);
assert.equal(useGameStore.getState().mapDestination?.z, GIRLS_HOSTEL_FRONT_POS[2]);

useSanaCompanionStore.getState().beginHostelEntry();
assert.equal(useSanaCompanionStore.getState().state, 'entering_hostel');
assert.equal(useSanaCompanionStore.getState().dropOffHostelActive, false);
useSanaCompanionStore.getState().finishDismissalUnload();
assert.equal(useSanaCompanionStore.getState().state, 'inactive');
console.log('PASS: Curved convoy catch-up & Girls Hostel drop-off lifecycle verified');
