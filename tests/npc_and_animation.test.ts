import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  hasRiggedSkeleton,
  mapAnimationClips,
  resolveClipWithFallback,
  SkeletalAnimationController,
} from '../src/character/skeletalAnimationAdapter';
import {
  computeStrideCadence,
  selectLocomotionState,
} from '../src/character/characterAnimator';
import {
  computeNpcSteering,
  resolveStuckRecoveryStage,
  shouldNpcGreetPlayer,
} from '../src/npc/npcSteering';
import { isPointNearRingRoad } from '../src/racing/raceTracks';

// 1. Animation clip mapping (exact, prefixed, custom overrides)
{
  const result = mapAnimationClips(
    ['Idle_01', 'Armature|Walking', 'Fast_Run', 'CustomSmash'],
    { badminton_swing: 'CustomSmash' }
  );
  assert.equal(result.mapped.idle, 'Idle_01');
  assert.equal(result.mapped.walk, 'Armature|Walking');
  assert.equal(result.mapped.sprint, 'Fast_Run');
  assert.equal(result.mapped.badminton_swing, 'CustomSmash');
  assert.ok(result.missing.includes('ride_moto'));
}
console.log('PASS: Animation clip mapping (aliases, prefixed exports, custom overrides)');

// 2. Missing clip fallback chains
{
  const partial = mapAnimationClips(['Idle', 'Walk', 'Sit']).mapped;
  const sprintFb = resolveClipWithFallback('sprint', partial);
  assert.equal(sprintFb.clipName, 'Walk');
  assert.equal(sprintFb.resolvedState, 'walk');
  assert.equal(sprintFb.isFallback, true);

  const bikeFb = resolveClipWithFallback('ride_bike', partial);
  assert.equal(bikeFb.clipName, 'Sit');
  assert.equal(bikeFb.isFallback, true);

  const emptyFb = resolveClipWithFallback('jump', {});
  assert.equal(emptyFb.clipName, null);
}
console.log('PASS: Missing clip fallback chains');

// 3. Rigged skeleton detection & SkeletalAnimationController lifecycle/disposal
{
  const staticMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  assert.equal(hasRiggedSkeleton(staticMesh), false);
  staticMesh.geometry.dispose();
  staticMesh.material.dispose();

  const bone = new THREE.Bone();
  bone.name = 'Root';
  const skeleton = new THREE.Skeleton([bone]);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial();
  const skinned = new THREE.SkinnedMesh(geo, mat);
  skinned.add(bone);
  skinned.bind(skeleton);
  assert.equal(hasRiggedSkeleton(skinned), true);

  const idleTrack = new THREE.VectorKeyframeTrack('Root.position', [0, 1], [0, 0, 0, 0, 0.02, 0]);
  const walkTrack = new THREE.VectorKeyframeTrack('Root.position', [0, 1], [0, 0, 0, 0, 0.05, 0]);
  const clips = [
    new THREE.AnimationClip('Idle', 1, [idleTrack]),
    new THREE.AnimationClip('Walk', 1, [walkTrack]),
  ];

  const ctrl = new SkeletalAnimationController(skinned, clips);
  assert.equal(ctrl.hasAnyMappedClip(), true);
  ctrl.setState('idle', 0.1, 1.0);
  ctrl.update(0.016);
  assert.equal(ctrl.getActiveState(), 'idle');
  ctrl.setState('sprint', 0.15, 1.3); // falls back cleanly to Walk
  ctrl.update(0.05);
  assert.equal(ctrl.getActiveState(), 'sprint');
  ctrl.dispose();
  ctrl.dispose(); // idempotent cleanup
  geo.dispose();
  mat.dispose();
}
console.log('PASS: Rigged skeleton detection, crossfade controller & disposal');

// 4. Velocity-driven locomotion state selection & stride cadence
{
  assert.equal(selectLocomotionState({ horizSpeed: 0.1, isGrounded: true, landingTimer: 0, isSprinting: false }), 'idle');
  assert.equal(selectLocomotionState({ horizSpeed: 4.5, isGrounded: true, landingTimer: 0, isSprinting: false }), 'walk');
  assert.equal(selectLocomotionState({ horizSpeed: 9.2, isGrounded: true, landingTimer: 0, isSprinting: false }), 'run');
  assert.equal(selectLocomotionState({ horizSpeed: 10.5, isGrounded: true, landingTimer: 0, isSprinting: true }), 'sprint');
  assert.equal(selectLocomotionState({ horizSpeed: 4.0, isGrounded: false, landingTimer: 0, isSprinting: false }), 'jump');
  assert.equal(selectLocomotionState({ horizSpeed: 0.4, isGrounded: true, landingTimer: 0.1, isSprinting: false }), 'land');
  assert.equal(selectLocomotionState({ horizSpeed: 0, isGrounded: true, landingTimer: 0, isSprinting: false, isSitting: true }), 'sit');

  assert.ok(computeStrideCadence('walk', 5) > computeStrideCadence('walk', 2));
  assert.equal(computeStrideCadence('idle', 0), 0);
}
console.log('PASS: Velocity-driven locomotion selection & stride cadence');

// 5. Local NPC obstacle avoidance & destination arrival slowdown
{
  const out = { dirX: 0, dirZ: 0, targetSpeed: 0, shouldWait: false, avoiding: false, avoidBias: 0 };

  // Slowdown near destination
  computeNpcSteering({ x: 0, z: 0, goalX: 0, goalZ: 0.8, baseSpeed: 1.6, obstacles: [], out });
  assert.ok(out.targetSpeed < 1.6 && out.targetSpeed > 0, 'NPC should slow down when arriving');

  // Avoid parked vehicle ahead
  computeNpcSteering({
    x: 0,
    z: 0,
    goalX: 0,
    goalZ: 10,
    baseSpeed: 1.6,
    obstacles: [{ x: 0.1, z: 2.5, radius: 1.5, kind: 'vehicle_parked' }],
    out,
  });
  assert.equal(out.avoiding, true);
  assert.ok(Math.abs(out.dirX) > 0.1, 'NPC should steer laterally around parked vehicle');

  // Yield/wait for moving vehicle directly ahead
  computeNpcSteering({
    x: 0,
    z: 0,
    goalX: 0,
    goalZ: 10,
    baseSpeed: 1.6,
    obstacles: [{ x: 0, z: 3.0, radius: 2.1, kind: 'vehicle_moving' }],
    out,
  });
  assert.equal(out.shouldWait, true);
  assert.equal(out.targetSpeed, 0);

  // NPC-to-NPC right-hand passing
  computeNpcSteering({
    x: 0,
    z: 0,
    goalX: 0,
    goalZ: 8,
    baseSpeed: 1.6,
    obstacles: [{ x: 0, z: 1.5, radius: 0.55, kind: 'npc' }],
    out,
  });
  assert.equal(out.avoiding, true);
  assert.ok(out.avoidBias !== 0);
}
console.log('PASS: NPC steering, arrival slowdown, obstacle avoidance & vehicle yielding');

// 6. 5-stage deterministic stuck recovery
assert.equal(resolveStuckRecoveryStage(0), 'none');
assert.equal(resolveStuckRecoveryStage(0.4), 'waiting');
assert.equal(resolveStuckRecoveryStage(1.2), 'steering_correction');
assert.equal(resolveStuckRecoveryStage(2.2), 'rerouting');
assert.equal(resolveStuckRecoveryStage(3.4), 'alternative_waypoint');
assert.equal(resolveStuckRecoveryStage(4.5), 'safe_recovery');
console.log('PASS: 5-stage stuck recovery progression');

// 7. Social greeting & race yielding safety
assert.equal(
  shouldNpcGreetPlayer({ npcX: 0, npcZ: 0, playerX: 2.0, playerZ: 1.0, isMoving: false, isSitting: false, isTalking: false, yieldForRace: false }),
  true
);
assert.equal(
  shouldNpcGreetPlayer({ npcX: 0, npcZ: 0, playerX: 2.0, playerZ: 1.0, isMoving: true, isSitting: false, isTalking: false, yieldForRace: false }),
  false
);
assert.equal(
  shouldNpcGreetPlayer({ npcX: 0, npcZ: 0, playerX: 2.0, playerZ: 1.0, isMoving: false, isSitting: false, isTalking: false, yieldForRace: true }),
  false
);
assert.equal(isPointNearRingRoad(42, 0), true);
console.log('PASS: Social greeting guards & race-yield compatibility');
