import { Capsule } from '@dimforge/rapier3d-compat';
import type { World, Collider, RigidBody, Ray } from '@dimforge/rapier3d-compat';
import { CombatGeometry, Position } from '../../shared/combat/engine';
import { COMBAT_RULES } from '../../shared/combat/config';

/** Reuses the existing Rapier world. No rigid bodies, impulses, or ragdolls are added.
 * Five bounded rays conservatively reject strikes around thin edges. Movement sweeps
 * a capsule through the existing collision world, restricted to a flat training pad.
 */
export function createCombatGeometry(world: World, makeRay: (from: Position, dir: Position) => Ray,
  bodies: ReadonlyMap<string, RigidBody> = new Map()): CombatGeometry {
  const capsule = new Capsule(0.55, COMBAT_RULES.bodyRadius);
  const rotation = { x: 0, y: 0, z: 0, w: 1 };
  const cast = (from: Position, to: Position, exclude: readonly string[]) => {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const length = Math.hypot(dx, dy, dz);
    if (length < 1e-6) return true;
    const predicate = (c: Collider) => !c.isSensor() && !exclude.some(id =>
      bodies.has(id) && c.parent()?.handle === bodies.get(id)!.handle);
    const hit = world.castRay(makeRay(from, { x: dx / length, y: dy / length, z: dz / length }),
      length, true, undefined, undefined, undefined, undefined, predicate);
    return hit === null;
  };
  return {
    clearStrike(from, to, attacker, defender) {
      for (const [x, y, z] of [[0, 0, 0], [0.12, 0, 0], [-0.12, 0, 0], [0, 0.12, 0], [0, -0.12, 0]]) {
        if (!cast({ x: from.x + x, y: from.y + y, z: from.z + z },
          { x: to.x + x, y: to.y + y, z: to.z + z }, [attacker, defender])) return false;
      }
      return true;
    },
    move(id, from, desired) {
      const dx = desired.x - from.x, dz = desired.z - from.z, length = Math.hypot(dx, dz);
      if (length < 1e-6) return from;
      const hit = world.castShape({ x: from.x, y: from.y + 0.9, z: from.z }, rotation,
        { x: dx, y: 0, z: dz }, capsule, 0.01, 1, true, undefined, undefined, undefined,
        bodies.get(id), c => !c.isSensor());
      return hit === null ? desired : from;
    },
  };
}
