import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  applyCharacterPoseToBoneRig,
  buildAvatarBoneRig,
  createPoseScratch,
} from '../src/character/avatarPoseSolver';
import { computeCharacterPose, createNeutralPose } from '../src/character/characterAnimator';
import {
  createDefaultFacialInput,
  FacialAnimationController,
} from '../src/character/facialAnimationDriver';
import {
  DYNAMIC_FEMALE_AVATAR_INVENTORY,
  STORY_CHARACTERS,
} from '../src/story/characterRegistry';

async function parseGlbScene(relPath: string): Promise<THREE.Group> {
  const full = path.resolve(relPath);
  assert.ok(fs.existsSync(full), `Missing GLB file: ${full}`);
  const buf = fs.readFileSync(full);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(ab, '', (res) => resolve(res), (err) => reject(err));
  });
  return gltf.scene;
}

async function run(): Promise<void> {
  (globalThis as Record<string, unknown>).self = globalThis;
  (globalThis as Record<string, unknown>).createImageBitmap = async () => ({
    width: 1,
    height: 1,
    close() {},
  });

  // 1. Verify Sana and Riya use their assigned dynamic female avatars
  assert.equal(STORY_CHARACTERS.char_sana.modelUrl, '/assets/models/model%20(12).glb');
  assert.equal(STORY_CHARACTERS.char_riya.modelUrl, '/assets/models/model%20(13).glb');
  assert.equal(DYNAMIC_FEMALE_AVATAR_INVENTORY.length, 8);

  // 2. Static-face fallback check on model (3).glb
  const staticScene = await parseGlbScene('public/assets/models/model (3).glb');
  const staticClone = SkeletonUtils.clone(staticScene);
  const staticFacial = new FacialAnimationController(staticClone);
  assert.equal(staticFacial.capabilities.hasMorphTargets, false);
  assert.equal(staticFacial.capabilities.hasEyeBones, false);
  staticFacial.update(0.016, {
    emotion: 'tense',
    isSpeaking: true,
    lookAtWorldPos: new THREE.Vector3(0, 1.5, 2),
  });
  staticFacial.dispose();
  console.log('PASS: Static-face model (3).glb safely skips morph/eye controls');

  // 3. Verify all 8 newly downloaded female avatars (model (11)-(18).glb)
  const pose = createNeutralPose();
  computeCharacterPose('walk', 1.1, pose);
  const scratch = createPoseScratch();

  for (const entry of DYNAMIC_FEMALE_AVATAR_INVENTORY) {
    const scene = await parseGlbScene(`public/assets/models/${entry.filename}`);
    const clone = SkeletonUtils.clone(scene);

    // Body skeleton compatibility check
    const rig = buildAvatarBoneRig(clone);
    assert.ok(rig.order.length >= 20, `${entry.filename}: expected 20 pose bones, got ${rig.order.length}`);
    applyCharacterPoseToBoneRig(rig, pose, scratch);

    // Facial rig capabilities check
    const facial = new FacialAnimationController(clone);
    assert.equal(facial.capabilities.hasMorphTargets, true, `${entry.filename} missing morph targets`);
    assert.equal(facial.capabilities.hasBlink, true, `${entry.filename} missing blink morphs`);
    assert.equal(facial.capabilities.hasEyeBones, true, `${entry.filename} missing eye bones`);
    assert.equal(facial.capabilities.hasEyeLookMorphs, true, `${entry.filename} missing eye look morphs`);
    assert.equal(facial.capabilities.hasJawMorph, true, `${entry.filename} missing jawOpen morph`);
    assert.equal(facial.capabilities.hasVisemes, true, `${entry.filename} missing visemes`);

    // Drive emotion, eye contact, and voice lip-sync and confirm Head_Mesh weights respond
    const input = createDefaultFacialInput();
    input.emotion = 'shocked';
    input.isSpeaking = true;
    input.lookAtWorldPos = new THREE.Vector3(1.2, 1.6, 2.5);
    for (let step = 0; step < 12; step++) {
      facial.update(0.03, input, {
        active: true,
        amplitude: 0.85,
        openness: 0.78,
        rounded: 0.4,
        spread: 0.2,
      });
    }

    const headMesh = clone.getObjectByName('Head_Mesh') as THREE.Mesh | undefined;
    assert.ok(headMesh && headMesh.morphTargetDictionary && headMesh.morphTargetInfluences);
    const jawIdx = headMesh.morphTargetDictionary.jawOpen;
    const browIdx = headMesh.morphTargetDictionary.browInnerUp;
    assert.ok(headMesh.morphTargetInfluences[jawIdx] > 0.1, `${entry.filename}: jawOpen did not animate`);
    assert.ok(headMesh.morphTargetInfluences[browIdx] > 0.1, `${entry.filename}: browInnerUp did not animate`);

    facial.dispose();
    assert.equal(headMesh.morphTargetInfluences[jawIdx], 0, `${entry.filename}: dispose must reset morphs`);
  }
  console.log('PASS: All 8 dynamic female models (11-18) verified for body rig + facial morphs/eyes/lip-sync');
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
