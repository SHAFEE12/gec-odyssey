import assert from 'node:assert/strict';

const storage = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => {
    storage.set(k, v);
  },
  removeItem: (k: string) => {
    storage.delete(k);
  },
  clear: () => {
    storage.clear();
  },
  key: () => null,
  get length() {
    return storage.size;
  },
};

const { useProgressionStore } = await import('../src/missions/progressionStore.ts');
const { useStoryStore, parseStorySave, STORY_SAVE_KEY, STORY_SAVE_VERSION } = await import(
  '../src/story/storyStore.ts'
);
const { STORY_CHARACTERS, listMissingStoryAnimations } = await import(
  '../src/story/characterRegistry.ts'
);
const { getSelectedPlayerAvatarUrl } = await import('../src/character/characterStore.ts');
const { resolveLocalizedText } = await import('../src/story/storyTypes.ts');

// 1. Character registry & explicit missing-animation audit
assert.equal(STORY_CHARACTERS.char_protagonist.modelUrl, getSelectedPlayerAvatarUrl());
assert.equal(STORY_CHARACTERS.char_sana.modelUrl, '/assets/models/model%20(12).glb');
assert.equal(STORY_CHARACTERS.char_riya.modelUrl, '/assets/models/model%20(13).glb');
assert.equal(STORY_CHARACTERS.char_vikram.modelUrl, '/assets/models/model%20(2).glb');
assert.equal(STORY_CHARACTERS.char_assoc_1.modelUrl, '/assets/models/model%20(1).glb');
assert.equal(STORY_CHARACTERS.char_assoc_2.modelUrl, '/assets/models/model%20(1).glb');
assert.equal(STORY_CHARACTERS.char_unknown_caller.modelUrl, null);
const animReport = listMissingStoryAnimations();
assert.ok(animReport.length >= 6);
assert.ok(
  animReport.find((r) => r.characterId === 'char_protagonist')!.missingLocomotionCount > 0,
  'Explicitly reports missing locomotion GLB clips so procedural solver fallback is transparent'
);
console.log('PASS: Story character registry & animation mapping report');

// 2. Preserve existing progression stats during story campaign & reset
useProgressionStore.getState().resetAllProgress();
useProgressionStore.getState().discoverExternalLocation('ext_dhaba', 'Kisan Dhaba');
const beforeStoryDiscovered = [...useProgressionStore.getState().discoveredExternalLocations];

// 3. Start Chapter One -> Scene 01 Pond Opening (manual shot advance + skip) -> Scene 02 Campus Life
useStoryStore.getState().resetStoryProgressConfirmed();
useStoryStore.getState().startNewStory('ch1_unknown_call');
assert.equal(useStoryStore.getState().campaignMode, 'story');
assert.equal(useStoryStore.getState().currentSceneId, 'ch1_s01_pond_opening');
assert.equal(useStoryStore.getState().activeCinematic?.sequenceId, 'cin_s01_pond_opening');

// Establishing shot (0) auto-advances to shot 1 (waitForAdvance: true), which pauses until advanceCinematicShot()
useStoryStore.getState().stepCinematic(10.0);
assert.equal(useStoryStore.getState().activeCinematic?.shotIndex, 1);
useStoryStore.getState().stepCinematic(10.0);
assert.equal(useStoryStore.getState().activeCinematic?.shotIndex, 1);
useStoryStore.getState().advanceCinematicShot();
assert.equal(useStoryStore.getState().activeCinematic?.shotIndex, 2);

// Skip Scene 01 cinematic -> advances to Scene 02 Campus Life
useStoryStore.getState().skipCinematic();
assert.equal(useStoryStore.getState().activeCinematic, null);
assert.equal(useStoryStore.getState().currentSceneId, 'ch1_s02_campus_life');
console.log('PASS: Scene 01 pond opening manual advance & Scene 02 transition');

// 4. Scene 03 Unknown Call, missed call recovery & callback replay
useStoryStore.getState().advanceToScene('ch1_s03_unknown_call', true);
useStoryStore.getState().triggerIncomingCall('call_unknown_1');
assert.ok(useStoryStore.getState().incomingCall !== null);

// Decline call -> must NOT soft-lock: logs missed call, sends fallback SMS with waypoint, advances to Scene 04
useStoryStore.getState().declineIncomingCall(false);
let st = useStoryStore.getState();
assert.equal(st.incomingCall, null);
assert.equal(st.flags.missed_unknown_call, true);
assert.ok(st.deliveredMessageIds.includes('msg_unknown_fallback'));
assert.equal(st.currentSceneId, 'ch1_s04_journey');
assert.ok(st.completedObjectives.includes('obj_ch1_answer_call'));

// Callback on unknown contact allows hearing the dialogue cleanly
const cbRes = useStoryStore.getState().callbackContact('contact_unknown');
assert.equal(cbRes, 'started_call');
assert.ok(useStoryStore.getState().activeDialogue !== null);
while (useStoryStore.getState().activeDialogue) {
  useStoryStore.getState().advanceDialogue();
}
console.log('PASS: Phone missed call recovery & callback dialogue');

// 5. Scene 04 Vehicle selection & Scene 05 Arrival & Clues + Associates
useStoryStore.getState().setSelectedVehicleId('moto_campus_1');
useStoryStore.getState().completeObjective('obj_ch1_select_vehicle');
useStoryStore.getState().completeObjective('obj_ch1_drive_kiln');
useStoryStore.getState().advanceToScene('ch1_s05_arrival_investigation', true);
useStoryStore.getState().discoverClue('clue_sana_id');
useStoryStore.getState().completeObjective('obj_ch1_inspect_id');
useStoryStore.getState().discoverClue('clue_sana_phone');
useStoryStore.getState().completeObjective('obj_ch1_inspect_phone');

useStoryStore.getState().startDialogue('dlg_s05_associates', 'world');
while (useStoryStore.getState().activeDialogue) {
  useStoryStore.getState().advanceDialogue();
}
assert.equal(useStoryStore.getState().flags.associates_questioned, true);
assert.equal(useStoryStore.getState().currentSceneId, 'ch1_s06_s07_courtyard');
console.log('PASS: Clues inspection & Associates dialogue -> Courtyard');

// 6. Scene 06 & 07 Courtyard cinematic reveal & betrayal -> Scene 08 3-stage combat
assert.equal(useStoryStore.getState().startCinematic('cin_s06_s07_courtyard_reveal'), true);
useStoryStore.getState().toggleCinematicPause();
assert.equal(useStoryStore.getState().activeCinematic?.paused, true);
useStoryStore.getState().stepCinematic(5.0);
assert.equal(useStoryStore.getState().activeCinematic?.shotIndex, 0, 'Paused cinematic must not advance');
useStoryStore.getState().skipCinematic();
assert.equal(useStoryStore.getState().currentSceneId, 'ch1_s08_fight');
assert.equal(useStoryStore.getState().storyCombat.status, 'active');
assert.equal(useStoryStore.getState().storyCombat.encounterId, 'enc_vikram');
assert.equal(useStoryStore.getState().storyCombat.stageIndex, 0);

// Defeat & retry on stage 1 (enc_assoc_1) without restarting from Vikram
useStoryStore.getState().resolveStoryCombat(true);
assert.equal(useStoryStore.getState().storyCombat.encounterId, 'enc_assoc_1');
assert.equal(useStoryStore.getState().storyCombat.stageIndex, 1);

useStoryStore.getState().resolveStoryCombat(false);
assert.equal(useStoryStore.getState().storyCombat.status, 'defeat');
useStoryStore.getState().retryStoryCombat();
assert.equal(useStoryStore.getState().storyCombat.status, 'active');
assert.equal(useStoryStore.getState().storyCombat.encounterId, 'enc_assoc_1');
assert.equal(useStoryStore.getState().storyCombat.retryCount, 1);

// Win stage 1 -> stage 2 (enc_assoc_2) -> win stage 2 -> Riya escape cinematic -> Scene 09
useStoryStore.getState().resolveStoryCombat(true);
assert.equal(useStoryStore.getState().storyCombat.encounterId, 'enc_assoc_2');
assert.equal(useStoryStore.getState().storyCombat.stageIndex, 2);

useStoryStore.getState().resolveStoryCombat(true);
assert.equal(useStoryStore.getState().storyCombat.status, 'victory');
assert.equal(useStoryStore.getState().flags.defeated_assoc_2, true);
assert.equal(useStoryStore.getState().activeCinematic?.sequenceId, 'cin_s08_riya_escape');
useStoryStore.getState().skipCinematic();
assert.equal(useStoryStore.getState().currentSceneId, 'ch1_s09_rescue');
console.log('PASS: 3-stage sequential combat, per-stage retry & Riya escape');

// 7. Scene 09 Rescue Sana, Scene 10 Return & Music, Scene 11 Second Call & Chapter Complete
useStoryStore.getState().startDialogue('dlg_s09_rescue', 'world');
while (useStoryStore.getState().activeDialogue) {
  useStoryStore.getState().advanceDialogue();
}
assert.equal(useStoryStore.getState().flags.sana_following, true);
useStoryStore.getState().setSanaPassengerVehicleId('moto_campus_1');
useStoryStore.getState().completeObjective('obj_ch1_rescue_sana');
useStoryStore.getState().advanceToScene('ch1_s10_return_music', true);

useStoryStore.getState().startDialogue('dlg_s10_music_request', 'hands_free');
while (useStoryStore.getState().activeDialogue) {
  useStoryStore.getState().advanceDialogue();
}
assert.equal(useStoryStore.getState().flags.kalyani_player_open, true);

useStoryStore.getState().advanceToScene('ch1_s11_second_call', false);
useStoryStore.getState().startDialogue('dlg_s11_second_call', 'hands_free');
while (useStoryStore.getState().activeDialogue) {
  useStoryStore.getState().advanceDialogue();
}

st = useStoryStore.getState();
assert.ok(st.completedChapters.includes('ch1_unknown_call'));
assert.equal(st.chapterSummaryOpen, true);

// Continue Exploring preserves Sana passenger ride until campus arrival
useStoryStore.getState().enterFreeRoam(true);
assert.equal(useStoryStore.getState().campaignMode, 'free_roam');
assert.equal(useStoryStore.getState().sanaPassengerVehicleId, 'moto_campus_1');
console.log('PASS: Rescue, return journey, second call, chapter completion & Continue Exploring');

// 8. Duplicate reward prevention & Hindi/English localization check
const xpAfterComplete = useProgressionStore.getState().xp;
assert.equal(useStoryStore.getState().grantStoryRewardOnce('chapter_complete_ch1_unknown_call', 500), false);
assert.equal(useProgressionStore.getState().xp, xpAfterComplete, 'Duplicate story reward blocked');
assert.deepEqual(
  useProgressionStore.getState().discoveredExternalLocations,
  beforeStoryDiscovered,
  'Existing progression records preserved'
);

useStoryStore.getState().setLocale('hi');
const hiTitle = resolveLocalizedText(st.getCurrentChapter()!.title, 'hi');
assert.ok(hiTitle.includes('द अननोन कॉल'));

// 9. Versioned save validation (v1 incompatible save reset cleanly to v2), restoration & confirmed reset
const rawSaved = storage.get(STORY_SAVE_KEY) ?? null;
assert.ok(rawSaved !== null);
const parsed = parseStorySave(rawSaved);
assert.equal(parsed.version, STORY_SAVE_VERSION);
assert.equal(parsed.locale, 'hi');

const oldV1Save = parseStorySave('{"version":1,"currentChapterId":"ch1_unknown_call","currentSceneId":"ch1_scene_travel"}');
assert.equal(oldV1Save.version, STORY_SAVE_VERSION);
assert.equal(oldV1Save.currentSceneId, null, 'Incompatible v1 story save resets cleanly to v2');

const corrupt = parseStorySave('{"version":999,"choicesMade":"bad"}');
assert.equal(corrupt.version, STORY_SAVE_VERSION);
assert.deepEqual(corrupt.choicesMade, {});

useStoryStore.getState().resetStoryProgressConfirmed();
assert.equal(useStoryStore.getState().currentChapterId, null);
assert.equal(useStoryStore.getState().completedChapters.length, 0);
assert.deepEqual(
  useProgressionStore.getState().discoveredExternalLocations,
  beforeStoryDiscovered,
  'Confirmed story reset must not wipe exploration/racing/sports progression'
);
console.log('PASS: Duplicate rewards prevented, v1/v2 save migration validated & reset verified');

// 10. M8.2 Bench seating anchors, proportion-aware sit solver, passenger alignment & Kalyani file
const fs = await import('node:fs');
const {
  BENCH_GEOMETRY,
  POND_BENCH_SALEEM_ANCHOR,
  POND_BENCH_SANA_ANCHOR,
  computeScaledSitPose,
} = await import('../src/world/benchAnchors.ts');
const { createNeutralPose } = await import('../src/character/characterAnimator.ts');
const { VEHICLE_CONTACT_RIGS, VEHICLE_PASSENGER_CONTACT_RIGS } = await import(
  '../src/vehicles/vehicleContactRig.ts'
);

assert.ok(
  Math.hypot(
    POND_BENCH_SALEEM_ANCHOR.standPos[0] - POND_BENCH_SALEEM_ANCHOR.seatPos[0],
    POND_BENCH_SALEEM_ANCHOR.standPos[2] - POND_BENCH_SALEEM_ANCHOR.seatPos[2]
  ) > 0.65,
  'Stand anchor clears front bench edge'
);
assert.ok(POND_BENCH_SANA_ANCHOR.seatTopY === BENCH_GEOMETRY.seatTopY);
const saleemSit = createNeutralPose();
const sanaSit = createNeutralPose();
computeScaledSitPose(0.94, BENCH_GEOMETRY.seatTopY, 0, 0, saleemSit);
computeScaledSitPose(0.91, BENCH_GEOMETRY.seatTopY, 0, 0, sanaSit);
assert.ok(saleemSit.bodyY < sanaSit.bodyY, 'Taller avatar drops hips proportionally lower to align with bench top');
assert.ok(sanaSit.leftLegX < -0.9 && sanaSit.leftKneeX > 0.9);

// Motorcycle pillion passengers sit behind driver and use distinct pillion pose
assert.ok(VEHICLE_PASSENGER_CONTACT_RIGS.xdiavel.seat[2] < VEHICLE_CONTACT_RIGS.xdiavel.seat[2]);
assert.ok(VEHICLE_PASSENGER_CONTACT_RIGS.sports.seat[2] < VEHICLE_CONTACT_RIGS.sports.seat[2]);
assert.equal(VEHICLE_PASSENGER_CONTACT_RIGS.xdiavel.poseMode, 'ride_moto_pillion');
assert.equal(VEHICLE_PASSENGER_CONTACT_RIGS.sports.poseMode, 'ride_moto_pillion');
// Car passengers sit on opposite side of cabin from driver
assert.ok(VEHICLE_PASSENGER_CONTACT_RIGS.conceptCar.seat[0] * VEHICLE_CONTACT_RIGS.conceptCar.seat[0] < 0);
assert.ok(VEHICLE_PASSENGER_CONTACT_RIGS.camaro.seat[0] * VEHICLE_CONTACT_RIGS.camaro.seat[0] < 0);

assert.equal(fs.existsSync('public/assets/audio/music/kalyani.mp3'), true, 'Normalized kalyani.mp3 present');
console.log('PASS: M8.2 bench anchors, scaled sit pose, passenger alignment & kalyani.mp3 verified');

// 11. Equal normalized avatar height, second unknown call ringing, and persistent Kalyani audio HUD
const { getNormalizedAvatarScale, TARGET_AVATAR_WORLD_HEIGHT_M } = await import(
  '../shared/character/avatarCatalog.ts'
);
assert.ok(
  Math.abs(getNormalizedAvatarScale('/assets/models/model.glb') * 1.8501 - TARGET_AVATAR_WORLD_HEIGHT_M) < 0.01
);
assert.ok(
  Math.abs(getNormalizedAvatarScale('/assets/models/model%20(12).glb') * 1.7916 - TARGET_AVATAR_WORLD_HEIGHT_M) < 0.01
);
assert.ok(
  Math.abs(getNormalizedAvatarScale('/assets/models/model%20(2).glb') * 1.9125 - TARGET_AVATAR_WORLD_HEIGHT_M) < 0.01
);

useStoryStore.getState().startNewStory('ch1_unknown_call');
useStoryStore.getState().advanceToScene('ch1_s10_return_music', false);
useStoryStore.getState().applyEffects([{ type: 'set_flag', key: 'kalyani_player_open', value: true }]);
assert.equal(useStoryStore.getState().kalyaniPlayerOpen, true);

useStoryStore.getState().advanceToScene('ch1_s11_second_call', false);
useStoryStore.getState().triggerIncomingCall('call_unknown_2');
assert.equal(useStoryStore.getState().incomingCall?.callId, 'call_unknown_2');
assert.equal(useStoryStore.getState().acceptIncomingCall(), true);
assert.equal(useStoryStore.getState().activeDialogue?.treeId, 'dlg_s11_second_call');
assert.equal(useStoryStore.getState().activeDialogue?.source, 'phone');
while (useStoryStore.getState().activeDialogue) {
  useStoryStore.getState().advanceDialogue();
}
assert.equal(useStoryStore.getState().kalyaniPlayerOpen, true);
useStoryStore.getState().enterFreeRoam(true);
assert.equal(
  useStoryStore.getState().kalyaniPlayerOpen,
  true,
  'Audio control must remain open into Free Roam until user closes with cross button or audio ends'
);
useStoryStore.getState().enterFreeRoam(false);
assert.equal(useStoryStore.getState().kalyaniPlayerOpen, false);
console.log('PASS: Equal avatar scaling, second unknown call ringing, and persistent audio control verified');
