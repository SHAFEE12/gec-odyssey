import assert from 'node:assert/strict';
import {
  AUDIO_ZONES,
  computeDistanceAttenuation,
  getAtmosphereAudioLevels,
  getFootstepAcoustics,
  prioritizeAudioEmitters,
  resolveFootstepSurface,
  selectAudioZone,
  SoundEventDeduplicator,
} from '../src/audio/spatialAudio';
import {
  AUDIO_ASSET_REGISTRY,
  getAudioAsset,
  loadOptionalAudioBuffer,
} from '../src/audio/audioAssetRegistry';

// 1. Environmental sound zone selection (all 11+ campus zones)
assert.equal(selectAudioZone({ x: 0, z: 68, buildingId: null }), 'main_gate');
assert.equal(selectAudioZone({ x: 0, z: 54, buildingId: null }), 'plaza');
assert.equal(selectAudioZone({ x: -14, z: -43, buildingId: null }), 'pond');
assert.equal(selectAudioZone({ x: -70, z: 22, buildingId: null }), 'playground');
assert.equal(selectAudioZone({ x: 21, z: 23.5, buildingId: null }), 'badminton_court');
assert.equal(selectAudioZone({ x: 0, z: 40, buildingId: 'admin_block', roomName: 'Corridor' }), 'academic_corridor');
assert.equal(selectAudioZone({ x: 0, z: 40, buildingId: 'admin_block', roomName: 'Classroom 101' }), 'classroom');
assert.equal(selectAudioZone({ x: 0, z: 40, buildingId: 'admin_block', roomName: 'Computer Lab G-02' }), 'computer_lab');
assert.equal(selectAudioZone({ x: -14, z: -75, buildingId: 'library', roomName: 'Library' }), 'library');
assert.equal(selectAudioZone({ x: 53, z: 28, buildingId: 'canteen', roomName: 'Canteen' }), 'canteen');
assert.equal(selectAudioZone({ x: 54, z: -16, buildingId: 'hostel', roomName: 'Room G-101' }), 'hostel');
assert.ok(AUDIO_ZONES.library.filterCutoffHz < AUDIO_ZONES.pond.filterCutoffHz);
console.log('PASS: Environmental sound zone selection across 11 campus zones');

// 2. Distance attenuation & NaN safety
assert.equal(computeDistanceAttenuation(0, 2, 30), 1);
assert.equal(computeDistanceAttenuation(2, 2, 30), 1);
assert.equal(computeDistanceAttenuation(30, 2, 30), 0);
assert.equal(computeDistanceAttenuation(50, 2, 30), 0);
const midAtten = computeDistanceAttenuation(16, 2, 30);
assert.ok(midAtten > 0 && midAtten < 1);
assert.equal(computeDistanceAttenuation(Number.NaN, 2, 30), 1);
console.log('PASS: Distance attenuation curve & NaN safety');

// 3. Emitter prioritization enforces concurrent budget
{
  const list = [
    { id: 'far', distance: 25, basePriority: 1.0, maxDistance: 26 },
    { id: 'close_low', distance: 4, basePriority: 0.6, maxDistance: 26 },
    { id: 'close_high', distance: 3, basePriority: 1.0, maxDistance: 26 },
    { id: 'out_of_range', distance: 40, basePriority: 5.0, maxDistance: 26 },
  ];
  const top2 = prioritizeAudioEmitters(list, 2);
  assert.equal(top2.length, 2);
  assert.equal(top2[0].id, 'close_high');
  assert.equal(top2[1].id, 'close_low');
}
console.log('PASS: Audio emitter prioritization budget');

// 4. Surface-dependent footstep selection & acoustics
{
  assert.equal(resolveFootstepSurface({ x: 0, z: 68, isIndoor: true, isWet: true }), 'indoor_tile');
  assert.equal(resolveFootstepSurface({ x: 0, z: 68, isIndoor: false, isWet: true }), 'wet');
  assert.equal(resolveFootstepSurface({ x: 0, z: 68, isIndoor: false, isWet: false }), 'asphalt');
  assert.equal(resolveFootstepSurface({ x: 0, z: 58, isIndoor: false, isWet: false }), 'concrete');
  assert.equal(resolveFootstepSurface({ x: 15, z: 0, isIndoor: false, isWet: false }), 'grass');
  assert.equal(resolveFootstepSurface({ x: -70, z: 22, isIndoor: false, isWet: false }), 'soil');

  const grassWalk = getFootstepAcoustics('grass', false);
  const tileSprint = getFootstepAcoustics('indoor_tile', true);
  assert.ok(tileSprint.noiseFreqHz > grassWalk.noiseFreqHz);
  assert.ok(tileSprint.gain > grassWalk.gain);
}
console.log('PASS: Surface-dependent footstep selection & acoustic variation');

// 5. Day/night & weather atmospheric audio transitions
{
  const morningClear = getAtmosphereAudioLevels('morning', 'clear', AUDIO_ZONES.pond);
  const nightClear = getAtmosphereAudioLevels('night', 'clear', AUDIO_ZONES.pond);
  const dayRainOutdoor = getAtmosphereAudioLevels('afternoon', 'rain', AUDIO_ZONES.plaza);
  const dayRainIndoor = getAtmosphereAudioLevels('afternoon', 'rain', AUDIO_ZONES.library);

  assert.ok(morningClear.birds > nightClear.birds);
  assert.equal(nightClear.birds, 0);
  assert.ok(nightClear.insects > morningClear.insects);
  assert.ok(dayRainOutdoor.rain > dayRainIndoor.rain, 'Indoor rain ambience must be attenuated');
}
console.log('PASS: Day/night and weather atmospheric transitions');

// 6. Sound event deduplication cooldown guard
{
  const dedup = new SoundEventDeduplicator();
  assert.equal(dedup.canPlay('race_cp', 350, 1000), true);
  assert.equal(dedup.canPlay('race_cp', 350, 1100), false);
  assert.equal(dedup.canPlay('race_cp', 350, 1400), true);
  dedup.reset();
  assert.equal(dedup.canPlay('race_cp', 350, 1450), true);
}
console.log('PASS: Sound event deduplication cooldown guard');

// 7. Optional recorded audio asset fallback contract
{
  assert.ok(Object.keys(AUDIO_ASSET_REGISTRY).length >= 5);
  assert.equal(getAudioAsset('ambience.rain_loop')?.fallback, 'procedural');
  const fakeCtx = {} as AudioContext;
  const loadedMissing = await loadOptionalAudioBuffer(fakeCtx, 'ambience.rain_loop');
  assert.equal(loadedMissing, null, 'Unset audio asset must fall back cleanly to procedural audio');
  const loadedUnknown = await loadOptionalAudioBuffer(fakeCtx, 'does.not.exist');
  assert.equal(loadedUnknown, null);
}
console.log('PASS: Optional recorded audio asset registry & procedural fallback');
