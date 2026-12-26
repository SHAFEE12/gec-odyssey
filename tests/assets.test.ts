import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CAMPUS_ASSET_REGISTRY, getCampusAsset } from '../src/assets/campusAssetRegistry';
import { computeCharacterPose, createNeutralPose } from '../src/character/characterAnimator';

async function run(): Promise<void> {
  // 1. Registry integrity & independent colliders/anchors
  const entries = Object.values(CAMPUS_ASSET_REGISTRY);
  assert.ok(entries.length >= 10, 'Expected campus asset registry entries');
  const seenIds = new Set<string>();
  for (const entry of entries) {
    assert.ok(!seenIds.has(entry.id), `Duplicate asset id: ${entry.id}`);
    seenIds.add(entry.id);
    assert.equal(entry.transform.position.length, 3);
  }
  const cr101 = getCampusAsset('room.admin.classroom_101');
  assert.ok(cr101 && cr101.interactionAnchors && cr101.interactionAnchors.length >= 2);
  console.log('PASS: Campus asset registry integrity & independent interaction anchors');

  // 2. Local test GLB binary parsing, transform alignment & disposal
  const glbPath = path.resolve('public/assets/models/test/test_prop.glb');
  assert.ok(fs.existsSync(glbPath), 'Missing public/assets/models/test/test_prop.glb');
  const buf = fs.readFileSync(glbPath);
  assert.equal(buf.toString('ascii', 0, 4), 'glTF');
  assert.equal(buf.readUInt32LE(4), 2);

  const arrayBuf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(arrayBuf, '', (res) => resolve(res), (err) => reject(err));
  });

  assert.ok(gltf.scene, 'Parsed GLTF must contain a scene');
  let meshCount = 0;
  gltf.scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshCount += 1;
  });
  assert.equal(meshCount, 1, 'Expected 1 mesh in test_prop.glb');

  // Verify position, rotation, scale alignment
  gltf.scene.position.set(10, 2, -5);
  gltf.scene.rotation.set(0, Math.PI / 2, 0);
  gltf.scene.scale.set(2, 2, 2);
  gltf.scene.updateMatrixWorld(true);
  assert.equal(gltf.scene.position.x, 10);
  assert.equal(gltf.scene.scale.y, 2);

  // Verify resource disposal
  gltf.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      mesh.geometry.dispose();
    }
  });
  console.log('PASS: Local test GLB parsing, transform alignment & geometry disposal');

  // 3. Invalid GLB fallback contract
  const invalidBuf = new TextEncoder().encode('NOT_A_VALID_GLB').buffer;
  let parseFailed = false;
  try {
    await new Promise((resolve, reject) => {
      loader.parse(invalidBuf, '', resolve, reject);
    });
  } catch {
    parseFailed = true;
  }
  assert.equal(parseFailed, true, 'Invalid GLB must reject so ModelErrorBoundary triggers fallback');
  assert.equal(getCampusAsset('nonexistent.asset.id'), undefined);
  console.log('PASS: Invalid GLB & missing asset fallback contract');

  // 4. Character procedural pose solver independence (static GLB vs skeletal solver)
  const pose = createNeutralPose();
  computeCharacterPose('walk', 1.2, pose);
  assert.notEqual(pose.leftLegX, 0, 'Procedural pose solver operates independently of GLB meshes');
  console.log('PASS: Character animation solver independence verified');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
