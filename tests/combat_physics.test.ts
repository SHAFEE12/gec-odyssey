import assert from 'node:assert/strict';
import { test } from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { createCombatGeometry } from '../src/combat/combatPhysics';

await RAPIER.init();
test('real Rapier queries reject strikes and capsule movement through thin walls', () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  try {
    const wall = world.createCollider(RAPIER.ColliderDesc.cuboid(2, 2, 0.025).setTranslation(0, 1, 0.6));
    world.step();
    const g = createCombatGeometry(world, (from, dir) => new RAPIER.Ray(from, dir));
    const from = { x: 0, y: 1.2, z: 0 }, to = { x: 0, y: 1.2, z: 1 };
    assert.equal(g.clearStrike(from, to, 'a', 'b'), false);
    const foot = { x: 0, y: 0, z: 0.3 }, desired = { ...foot, z: 0.4 };
    assert.deepEqual(g.move('a', foot, desired), foot);
    world.removeCollider(wall, true); world.step();
    assert.equal(g.clearStrike(from, to, 'a', 'b'), true);
    assert.deepEqual(g.move('a', foot, desired), desired);
  } finally { world.free(); }
});
test('sensors do not obstruct; combatant exclusions use rigid-body handles', () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    world.createCollider(RAPIER.ColliderDesc.cuboid(2, 2, 0.1).setTranslation(0, 1, 0.5).setSensor(true));
    const actor = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.3).setTranslation(0, 1, 0), actor);
    world.step();
    const from = { x: 0, y: 1.2, z: 0 }, to = { x: 0, y: 1.2, z: 1 };
    const g = createCombatGeometry(world, (a, b) => new RAPIER.Ray(a, b), new Map([['a', actor]]));
    assert.equal(g.clearStrike(from, to, 'a', 'b'), true);
    assert.equal(g.clearStrike(from, to, 'outsider', 'b'), false);
  } finally { world.free(); }
});
