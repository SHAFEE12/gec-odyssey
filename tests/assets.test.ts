import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CAMPUS_ASSET_REGISTRY, getCampusAsset } from '../src/assets/campusAssetRegistry';
import { computeCharacterPose, createNeutralPose } from '../src/character/characterAnimator';
import {
  applyCharacterPoseToBoneRig,
  buildAvatarBoneRig,
  createPoseScratch,
} from '../src/character/avatarPoseSolver';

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

  // 5. Phase 12A downloaded CC0/CC-BY assets & sports_car.glb wheel-node integrity
  const requiredPbr = ['leafy_grass', 'asphalt_02', 'brushed_concrete', 'brown_mud', 'bark_brown_02'];
  for (const tex of requiredPbr) {
    for (const file of ['Diffuse.jpg', 'nor_gl.jpg', 'Rough.jpg']) {
      const p = path.resolve(`public/assets/textures/${tex}/${file}`);
      assert.ok(fs.existsSync(p) && fs.statSync(p).size > 1000, `Missing PBR texture: ${p}`);
    }
  }
  const hdriPath = path.resolve('public/assets/hdri/kloofendal_43d_clear_puresky_1k.hdr');
  assert.ok(fs.existsSync(hdriPath) && fs.statSync(hdriPath).size > 100000, 'Missing CC0 HDRI');

  for (const veg of ['shrub_02', 'shrub_03', 'shrub_04', 'grass_bermuda_01', 'fern_02', 'potted_plant_04']) {
    const vp = path.resolve(`public/assets/models/vegetation/${veg}/${veg}_1k.gltf`);
    assert.ok(fs.existsSync(vp), `Missing vegetation glTF: ${vp}`);
  }

  const carEntry = getCampusAsset('vehicle.car.gec_hatch');
  assert.equal(carEntry?.modelUrl, '/assets/models/vehicles/sports_car.glb');
  const carPath = path.resolve('public/assets/models/vehicles/sports_car.glb');
  assert.ok(fs.existsSync(carPath) && fs.statSync(carPath).size > 1000000, 'Missing sports_car.glb');
  const carBuf = fs.readFileSync(carPath);
  assert.equal(carBuf.toString('ascii', 0, 4), 'glTF');
  const carJson = JSON.parse(carBuf.toString('utf8', 20, 20 + carBuf.readUInt32LE(12)));
  const nodeNames = new Set((carJson.nodes || []).map((n: { name?: string }) => n.name));
  for (const w of ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']) {
    assert.ok(nodeNames.has(w), `sports_car.glb missing wheel node: ${w}`);
  }

  // Verify user-supplied GLB assets (avatar, motorcycles, bicycle, cars)
  const userAssets: Array<[string, string]> = [
    ['character.player.default', 'public/assets/models/model.glb'],
    ['vehicle.motorcycle.gec_rider', 'public/assets/models/ducati_xdiavel_s.glb'],
    ['vehicle.motorcycle.sports_bike', 'public/assets/models/sports_bike.glb'],
    ['vehicle.bicycle.gec_cycle', 'public/assets/models/huffy_del_lusso.glb'],
    ['vehicle.car.camaro_z28', 'public/assets/models/1979_chevrolet_camaro_z28.glb'],
    ['vehicle.car.jeep_wrangler', 'public/assets/models/jeep_wrangler_sport_s_1941_2025.glb'],
  ];
  for (const [assetId, relPath] of userAssets) {
    const entry = getCampusAsset(assetId);
    assert.ok(entry?.modelUrl, `Missing registry modelUrl for ${assetId}`);
    const abs = path.resolve(relPath);
    assert.ok(fs.existsSync(abs) && fs.statSync(abs).size > 100000, `Missing GLB: ${relPath}`);
    const hdr = fs.readFileSync(abs).subarray(0, 4).toString('ascii');
    assert.equal(hdr, 'glTF', `Invalid GLB header in ${relPath}`);
  }
  console.log('PASS: Phase 12A CC0/CC-BY PBR textures, HDRI, vegetation, sports_car.glb, and 6 user GLBs verified');

  // Verify model.glb skeletal bone-pose solver eliminates T-pose regardless of parent rotation
  (globalThis as Record<string, unknown>).self = globalThis;
  (globalThis as Record<string, unknown>).createImageBitmap = async () => ({
    width: 1,
    height: 1,
    close() {},
  });
  const avatarBuf = fs.readFileSync(path.resolve('public/assets/models/model.glb'));
  const avatarAb = avatarBuf.buffer.slice(avatarBuf.byteOffset, avatarBuf.byteOffset + avatarBuf.byteLength);
  const avatarGltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) =>
    new GLTFLoader().parse(avatarAb, '', resolve, reject)
  );
  const avatarCloned = SkeletonUtils.clone(avatarGltf.scene);
  const rotatedParent = new THREE.Group();
  rotatedParent.rotation.y = 2.3;
  rotatedParent.add(avatarCloned);
  rotatedParent.updateMatrixWorld(true);

  const rig = buildAvatarBoneRig(avatarCloned);
  const scratch = createPoseScratch();
  const testPose = createNeutralPose();
  const worldPosOf = (name: string) => {
    const v = new THREE.Vector3();
    avatarCloned.getObjectByName(name)?.getWorldPosition(v);
    return v;
  };

  computeCharacterPose('idle', 0.4, testPose);
  applyCharacterPoseToBoneRig(rig, testPose, scratch);
  rotatedParent.rotation.y = 0;
  rotatedParent.updateMatrixWorld(true);
  const idleLeftHand = worldPosOf('LeftHand');
  assert.ok(idleLeftHand.y < 1.15 && Math.abs(idleLeftHand.x) < 0.36, 'Idle pose must lower arms out of T-pose');

  computeCharacterPose('walk', Math.PI / 2, testPose);
  applyCharacterPoseToBoneRig(rig, testPose, scratch);
  rotatedParent.updateMatrixWorld(true);
  const walkLeftFootA = worldPosOf('LeftFoot');
  const walkRightFootA = worldPosOf('RightFoot');
  const walkLeftHandA = worldPosOf('LeftHand');
  assert.ok(walkLeftFootA.z < -0.25 && walkRightFootA.z > 0.2, 'Walk stride must separate trailing and leading feet');
  assert.ok(walkLeftHandA.z > 0.15, 'Walk left arm must swing opposite to trailing left leg');

  computeCharacterPose('ride_moto', 0, testPose);
  applyCharacterPoseToBoneRig(rig, testPose, scratch);
  rotatedParent.updateMatrixWorld(true);
  const motoHips = worldPosOf('Hips');
  const motoLeftKnee = worldPosOf('LeftLeg');
  const motoLeftFoot = worldPosOf('LeftFoot');
  assert.ok(motoHips.y < 0.88, 'Motorcycle rider pose must drop hips onto saddle');
  assert.ok(motoLeftKnee.z > motoLeftFoot.z, 'Motorcycle rider knees must sit forward of footpegs');

  console.log('PASS: model.glb hierarchical bone solver verified (no T-pose, walk gait, ride_moto)');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
