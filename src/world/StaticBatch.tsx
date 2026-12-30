import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface StaticBoxSpec {
  pos: readonly [number, number, number];
  size: readonly [number, number, number];
  rot?: readonly [number, number, number];
}

const _rotEuler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _pos = new THREE.Vector3();
const _mat = new THREE.Matrix4();

/**
 * Merges static axis-aligned or rotated boxes into a single BufferGeometry
 * per spatial zone and material, preserving exact dimensions, normals, and UVs.
 */
export function buildMergedBoxGeometry(specs: ReadonlyArray<StaticBoxSpec>): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const box = new THREE.BoxGeometry(s.size[0], s.size[1], s.size[2]);
    _pos.set(s.pos[0], s.pos[1], s.pos[2]);
    if (s.rot) {
      _rotEuler.set(s.rot[0], s.rot[1], s.rot[2]);
      _quat.setFromEuler(_rotEuler);
    } else {
      _quat.identity();
    }
    _mat.compose(_pos, _quat, _scale);
    box.applyMatrix4(_mat);
    parts.push(box);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) return new THREE.BufferGeometry();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
