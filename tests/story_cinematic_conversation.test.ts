import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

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

const {
  CONVERSATION_ANIMATION_MAPPING,
  createGazeTracker,
  resolveConversationActPlan,
  resolveWalkClipPlan,
} = await import('../src/character/conversationAnimator.ts');
const {
  createSocialAnimationPlayer,
  socialClips,
  UPPER_BODY_BONE_NAMES,
} = await import('../src/character/socialAnimationPlayer.ts');
const {
  applyCharacterPoseToBoneRig,
  buildAvatarBoneRig,
  createPoseScratch,
} = await import('../src/character/avatarPoseSolver.ts');
const {
  computeScaledSitPose,
  BENCH_GEOMETRY,
  POND_BENCH_SALEEM_ANCHOR,
  POND_BENCH_SANA_ANCHOR,
} = await import('../src/world/benchAnchors.ts');
const { createNeutralPose, lerpCharacterPose } = await import('../src/character/characterAnimator.ts');
const { attachSeatedClothSupport } = await import('../src/character/seatedClothSupport.ts');
const { useStoryStore } = await import('../src/story/storyStore.ts');
const { isStoryPlayerFrozen, resolveStoryInteractionMode } = await import(
  '../src/story/cinematicRuntime.ts'
);

// Populate socialClips synchronously from JSON for deterministic Node verification
const clipsJson = JSON.parse(fs.readFileSync(path.resolve('src/character/social-animations.json'), 'utf8'));
for (const take of clipsJson) {
  socialClips.set(take.name, take);
}

// 1. Verify CONVERSATION_ANIMATION_MAPPING integrity against social-animations.json
for (const entry of CONVERSATION_ANIMATION_MAPPING) {
  assert.ok(entry.connectedToRuntime, `Behavior ${entry.behavior} must be runtime-connected`);
  assert.ok(entry.scenesUsed.length > 0, `Behavior ${entry.behavior} missing scenesUsed`);
  if (entry.importedClipId) {
    assert.ok(
      socialClips.has(entry.importedClipId),
      `Mapped clip ${entry.importedClipId} (${entry.originalFbxFilename}) missing from social-animations.json`
    );
    const take = socialClips.get(entry.importedClipId)!;
    assert.ok(take.tracks.Spine && take.tracks.Head && take.tracks.LeftArm && take.tracks.RightForeArm);
    assert.ok(take.tracks.LeftHandIndex1 && take.tracks.RightHandIndex1, `Finger bones missing in ${take.name}`);
  }
}
console.log('PASS: Conversation animation mapping & finger tracks verified against social-animations.json');

// 2. Verify all 4 Story Avatars (Saleem, Sana, Riya, Vikram) support upper-body clip masking + bench pose + gaze tracking
const loader = new GLTFLoader();
async function loadGlb(rel: string): Promise<THREE.Group> {
  const buf = fs.readFileSync(path.resolve(rel));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((res, rej) => loader.parse(ab, '', (g) => res(g.scene), rej));
}

const storyAvatarPaths = [
  ['Saleem', 'public/assets/models/model.glb'],
  ['Sana', 'public/assets/models/model (12).glb'],
  ['Riya', 'public/assets/models/model (13).glb'],
  ['Vikram', 'public/assets/models/model (2).glb'],
] as const;

for (const [label, rel] of storyAvatarPaths) {
  const scene = await loadGlb(rel);
  const rig = buildAvatarBoneRig(scene);
  const scratch = createPoseScratch();
  const pose = createNeutralPose();
  computeScaledSitPose(1.22, BENCH_GEOMETRY.seatTopY, 0, 1.2, pose);
  applyCharacterPoseToBoneRig(rig, pose, scratch);

  const hipBefore = rig.bones.Hips.bone.quaternion.clone();
  const thighBefore = rig.bones.LeftUpLeg.bone.quaternion.clone();
  const armBefore = rig.bones.RightArm.bone.quaternion.clone();

  const playSocial = createSocialAnimationPlayer();
  const gaze = createGazeTracker();

  // Advance 0.5s on sit_talking with upper_body mask + headWeightScale 0.16 -> arms move, seated legs stay locked, Head tilt stays restrained!
  for (let i = 0; i < 15; i++) {
    playSocial(scene, 'sit_talking', 1 / 30, { mask: 'upper_body', maxWeight: 0.62, timeOffsetSec: 0, headWeightScale: 0.16 });
  }
  assert.ok(hipBefore.angleTo(rig.bones.Hips.bone.quaternion) < 1e-5, `${label}: upper_body mask altered Hips`);
  assert.ok(thighBefore.angleTo(rig.bones.LeftUpLeg.bone.quaternion) < 1e-5, `${label}: upper_body mask altered LeftUpLeg`);
  assert.ok(armBefore.angleTo(rig.bones.RightArm.bone.quaternion) > 0.05, `${label}: sit_talking did not animate RightArm`);
  assert.ok(UPPER_BODY_BONE_NAMES.has('LeftHandIndex1'));

  // Seated gaze tracking at equal height (~1.42m) turns Head/Neck horizontally without extreme upward pitch
  const seatedEyeTarget = new THREE.Vector3(0.7, 1.42, 0.15);
  const resSeatedLevel = gaze(scene, seatedEyeTarget, 0.5, { seated: true });
  assert.equal(resSeatedLevel.recommendedBodyTurnRad, 0, `${label}: seated gaze should not spin root`);

  // Crossfade to social_agreeing then null without NaNs
  for (let i = 0; i < 10; i++) {
    playSocial(scene, 'social_agreeing', 1 / 30, { mask: 'upper_body', maxWeight: 0.55 });
  }
  playSocial(scene, null, 1 / 30, { mask: 'upper_body' });

  // Gaze tracker: front target vs behind target triggers recommended body turn cleanly
  const targetAhead = new THREE.Vector3(1.2, 1.5, 2.5);
  const resAhead = gaze(scene, targetAhead, 0.25, { seated: false });
  assert.equal(resAhead.recommendedBodyTurnRad, 0, `${label}: front gaze should not trigger body spin`);
  const targetBehind = new THREE.Vector3(0.4, 1.5, -3.0);
  const resBehind = gaze(scene, targetBehind, 0.25, { seated: false });
  assert.ok(Math.abs(resBehind.recommendedBodyTurnRad) > 0.96, `${label}: behind target must request smooth body turn`);
  const resSeatedBehind = gaze(scene, targetBehind, 0.25, { seated: true });
  assert.equal(resSeatedBehind.recommendedBodyTurnRad, 0, `${label}: seated actor must not spin on bench`);
}
console.log('PASS: Upper-body FBX playback, crossfade & anatomical gaze verified on Saleem, Sana, Riya, Vikram');

// 3. Dialogue envelope phrasing: speaking peaks & resting pauses differ from static listening
const speakPlan = resolveConversationActPlan({
  characterId: 'char_sana',
  isSeated: true,
  isSpeaking: true,
  isWalking: false,
  isTransitioningSitStand: false,
  emotion: 'warm',
  lineElapsedSec: 0.9,
  lineText: 'आज बहुत शांत बैठे हो।',
  idleTimeSec: 0.9,
});
assert.equal(speakPlan.clipName, 'sit_talking');
assert.ok(speakPlan.maxWeight >= 0.6);

const listenPlan = resolveConversationActPlan({
  characterId: 'char_protagonist',
  isSeated: true,
  isSpeaking: false,
  isWalking: false,
  isTransitioningSitStand: false,
  emotion: 'neutral',
  lineElapsedSec: 0.9,
  lineText: 'आज बहुत शांत बैठे हो।',
  idleTimeSec: 0.9,
});
assert.notEqual(speakPlan.clipName, listenPlan.clipName);
console.log('PASS: Speaker vs listener act plans & phased dialogue envelopes verified');

// 4. Three interaction modes + Vikram interactive confrontation -> Riya reveal -> combat handoff
useStoryStore.getState().resetStoryProgressConfirmed();
useStoryStore.getState().startNewStory('ch1_unknown_call');
assert.equal(resolveStoryInteractionMode(), 'DIRECTED_CINEMATIC');
assert.equal(isStoryPlayerFrozen(), true);
useStoryStore.getState().skipCinematic();

// Advance to courtyard -> intro directed reveal -> interactive confrontation n1
useStoryStore.getState().advanceToScene('ch1_s06_s07_courtyard', true);
assert.equal(useStoryStore.getState().startCinematic('cin_s06_courtyard_intro'), true);
assert.equal(resolveStoryInteractionMode(), 'DIRECTED_CINEMATIC');
useStoryStore.getState().skipCinematic();

assert.equal(resolveStoryInteractionMode(), 'INTERACTIVE_CONVERSATION');
assert.equal(isStoryPlayerFrozen(), false, 'Player must move freely during INTERACTIVE_CONVERSATION');
assert.equal(useStoryStore.getState().getCurrentDialogueView()?.nodeId, 'n1');

// Advance through n1 lines -> triggers brief cin_s07_riya_reveal -> resumes n2 interactive confrontation -> combat
while (useStoryStore.getState().activeDialogue) {
  useStoryStore.getState().advanceDialogue();
}
assert.equal(useStoryStore.getState().activeCinematic?.sequenceId, 'cin_s07_riya_reveal');
assert.equal(resolveStoryInteractionMode(), 'DIRECTED_CINEMATIC');
useStoryStore.getState().skipCinematic();
assert.equal(resolveStoryInteractionMode(), 'INTERACTIVE_CONVERSATION');
assert.equal(useStoryStore.getState().getCurrentDialogueView()?.nodeId, 'n2');

while (useStoryStore.getState().activeDialogue) {
  useStoryStore.getState().advanceDialogue();
}
assert.equal(useStoryStore.getState().storyCombat.status, 'active');
assert.equal(useStoryStore.getState().storyCombat.encounterId, 'enc_vikram');
assert.equal(isStoryPlayerFrozen(), true);

// Clear 3 sequential encounters + Riya escape, then test GAMEPLAY_DIALOGUE on return drive
useStoryStore.getState().resolveStoryCombat(true);
useStoryStore.getState().resolveStoryCombat(true);
useStoryStore.getState().resolveStoryCombat(true);
useStoryStore.getState().skipCinematic();
useStoryStore.getState().startDialogue('dlg_s10_music_request', 'hands_free');
assert.equal(resolveStoryInteractionMode(), 'GAMEPLAY_DIALOGUE');
assert.equal(isStoryPlayerFrozen(), false);
console.log('PASS: Three interaction modes & interactive Vikram confrontation -> combat flow verified');

// 5. Pond bench proximity, skirt-safe female seated legStraddle, and gender-specific walk clips
const pondSitGap = Math.hypot(
  POND_BENCH_SANA_ANCHOR.seatPos[0] - POND_BENCH_SALEEM_ANCHOR.seatPos[0],
  POND_BENCH_SANA_ANCHOR.seatPos[2] - POND_BENCH_SALEEM_ANCHOR.seatPos[2]
);
assert.ok(pondSitGap > 0.45 && pondSitGap <= 0.72, `Pond bench gap ${pondSitGap.toFixed(2)}m should be close & non-overlapping`);

const sanaGlb = await loadGlb('public/assets/models/model (12).glb');
const origLookMat = (sanaGlb.getObjectByName('avaturn_look_0') as THREE.Mesh).material;
const origBodyMat = (sanaGlb.getObjectByName('Body_Mesh') as THREE.Mesh).material;
const clothCtrl = attachSeatedClothSupport(sanaGlb);
const patchedLookMat = (sanaGlb.getObjectByName('avaturn_look_0') as THREE.Mesh).material;
assert.notEqual(patchedLookMat, origLookMat, 'avaturn_look_0 material should clone for per-instance seat cloth clamping');
assert.equal((sanaGlb.getObjectByName('Body_Mesh') as THREE.Mesh).material, origBodyMat, 'Body_Mesh material stays shared');
clothCtrl.setSeatTopY(BENCH_GEOMETRY.seatTopY);
assert.equal(clothCtrl.uniforms.uSeatClipActive.value, 1);
assert.ok(clothCtrl.uniforms.uSeatClipY.value > BENCH_GEOMETRY.seatTopY);
clothCtrl.setSeatTopY(null);
assert.equal(clothCtrl.uniforms.uSeatClipActive.value, 0);
clothCtrl.dispose();

const femaleSitPose = createNeutralPose();
const blendedSitPose = createNeutralPose();
computeScaledSitPose(1.22, BENCH_GEOMETRY.seatTopY, 0, 0.5, femaleSitPose, { gender: 'female' });
assert.ok((femaleSitPose.legStraddle ?? 1) <= 0.0, 'Female seated pose must keep knees together so skirt does not tear');
lerpCharacterPose(blendedSitPose, femaleSitPose, 0.5);
assert.ok((blendedSitPose.legStraddle ?? 1) <= 0.0, 'lerpCharacterPose must preserve explicit legStraddle');

const sanaFemaleWalkStart = resolveConversationActPlan({
  characterId: 'char_sana',
  gender: 'female',
  isSeated: false,
  isSpeaking: false,
  isWalking: true,
  walkElapsedSec: 0.4,
  isTransitioningSitStand: false,
  emotion: 'warm',
  lineElapsedSec: 0.4,
  idleTimeSec: 0.4,
});
assert.equal(sanaFemaleWalkStart.clipName, 'loco_female_start_walk');
assert.equal(sanaFemaleWalkStart.mask, 'full_body');

const femaleContinuousWalk = resolveWalkClipPlan('female', 2.4);
assert.equal(femaleContinuousWalk.clipName, 'loco_walking');
assert.equal(femaleContinuousWalk.loop, true);

const maleWalkPlan = resolveConversationActPlan({
  characterId: 'char_protagonist',
  gender: 'male',
  isSeated: false,
  isSpeaking: false,
  isWalking: true,
  walkElapsedSec: 0.4,
  isTransitioningSitStand: false,
  emotion: 'neutral',
  lineElapsedSec: 0.4,
  idleTimeSec: 0.4,
});
assert.equal(maleWalkPlan.clipName, 'loco_walking');
assert.equal(maleWalkPlan.mask, 'full_body');
console.log('PASS: Bench proximity, female seated knee/skirt alignment, and female/male walk clips verified');
