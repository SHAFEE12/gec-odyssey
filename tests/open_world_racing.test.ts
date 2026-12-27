import assert from 'node:assert/strict';

// Minimal localStorage shim for headless Node testing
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

const {
  EXTERNAL_ROAD_POLYLINES,
  RACING_HUBS,
  detectExternalSurface,
  resolveExternalZone,
} = await import('../src/world/externalRoadNetwork.ts');
const { detectSurfaceId, getCampusSurface } = await import('../src/vehicles/surfacePhysics.ts');
const { VEHICLE_CONFIGS, PARKED_VEHICLES } = await import('../src/vehicles/vehicleRegistry.ts');
const { createVehicleDynamicState, stepVehicleDynamics } = await import('../src/vehicles/vehicleDynamics.ts');
const {
  COMPETITIVE_RACES,
  DIFFICULTY_PROFILES,
  RACE_TRACKS,
} = await import('../src/racing/raceTracks.ts');
const {
  computeAiControl,
  computeSlipstreamStrength,
  computeTotalProgress,
  didCrossCheckpoint,
} = await import('../src/racing/raceAi.ts');
const {
  computeClubRank,
  evaluateRaceUnlock,
  getClubMemberDialogue,
  RING_SOCIETY_RIDERS,
} = await import('../src/racing/ringSociety.ts');
const { useRaceStore } = await import('../src/racing/raceStore.ts');
const { useProgressionStore } = await import('../src/missions/progressionStore.ts');
const { liveCampusClock } = await import('../src/simulation/campusClock.ts');

// 1. Connected external road network (zero dead ends) & surface detection
{
  // Every polyline endpoint must touch another polyline endpoint or node (no dangling dead ends except Main Gate entry [0, 72])
  const allPoints: Array<{ polyId: string; x: number; z: number }> = [];
  for (const poly of EXTERNAL_ROAD_POLYLINES) {
    const first = poly.points[0];
    const last = poly.points[poly.points.length - 1];
    allPoints.push({ polyId: poly.id, x: first[0], z: first[1] });
    allPoints.push({ polyId: poly.id, x: last[0], z: last[1] });
  }
  for (const ep of allPoints) {
    if (ep.polyId === 'gate_approach' && ep.x === 0 && ep.z === 72) continue;
    // Every other endpoint must connect to at least one other polyline segment or endpoint
    const connected = EXTERNAL_ROAD_POLYLINES.some((other) => {
      if (other.id === ep.polyId) return false;
      for (let i = 0; i < other.points.length - 1; i++) {
        const [ax, az] = other.points[i];
        const [bx, bz] = other.points[i + 1];
        const abx = bx - ax;
        const abz = bz - az;
        const lenSq = abx * abx + abz * abz;
        const t = lenSq > 0 ? Math.max(0, Math.min(1, ((ep.x - ax) * abx + (ep.z - az) * abz) / lenSq)) : 0;
        const dist = Math.hypot(ep.x - (ax + abx * t), ep.z - (az + abz * t));
        if (dist <= 2.5) return true;
      }
      return false;
    });
    assert.ok(connected, `Road endpoint (${ep.x}, ${ep.z}) of ${ep.polyId} is a dead end`);
  }

  assert.equal(detectExternalSurface(0, 144), 'asphalt');
  assert.equal(detectExternalSurface(-140, 144), 'concrete'); // Chhoti Nadi Bridge
  assert.equal(detectExternalSurface(15.5, 126), 'concrete'); // Gate Hub pad
  assert.equal(detectSurfaceId(180, 144), 'asphalt');
  assert.equal(resolveExternalZone(15.5, 126), 'Gate Racing Hub');
  assert.equal(resolveExternalZone(-140, 144), 'Chhoti Nadi Bridge');
  assert.ok(RACING_HUBS.length === 3);
}
console.log('PASS: Connected ~2.2 km external road network & surface detection');

// 2. All 5 racing events & starting grids are valid and non-overlapping
{
  const enabled = COMPETITIVE_RACES.filter((r) => r.enabled);
  assert.equal(enabled.length, 5);
  for (const race of enabled) {
    const track = RACE_TRACKS[race.trackId];
    assert.ok(track, `Missing track ${race.trackId}`);
    assert.ok(track.checkpoints.length >= 6);
    assert.equal(track.startingGrid.length, 4);
    for (let i = 0; i < track.startingGrid.length; i++) {
      for (let j = i + 1; j < track.startingGrid.length; j++) {
        const d = Math.hypot(
          track.startingGrid[i].x - track.startingGrid[j].x,
          track.startingGrid[i].z - track.startingGrid[j].z
        );
        assert.ok(d >= 2.5, `${race.id} grid overlap (${d.toFixed(2)}m)`);
      }
    }
  }
  assert.ok(PARKED_VEHICLES.some((v) => v.instanceId === 'moto_hub_gate_1'));
}
console.log('PASS: All 5 racing events, tracks, and starting grids valid');

// 3. AI completion simulation across all 4 external/hybrid tracks
{
  const moto = VEHICLE_CONFIGS.gec_rider_150;
  for (const raceId of ['race_gate_run', 'race_highway_sprint', 'race_midnight_odyssey', 'race_odyssey_gp']) {
    const def = COMPETITIVE_RACES.find((r) => r.id === raceId)!;
    const track = RACE_TRACKS[def.trackId];
    const slot = track.startingGrid[0];
    const dyn = createVehicleDynamicState(slot.yaw);
    let x = slot.x;
    let z = slot.z;
    let wpIdx = 0;
    let nextCp = 0;
    let finished = false;
    const dt = 0.05;
    const out = {
      forward: false,
      backward: false,
      handbrake: false,
      steerInput: 0,
      targetSpeedMs: 0,
      aiState: 'racing' as const,
      waypointIndex: 0,
    };

    for (let step = 0; step < 3600 && !finished; step++) {
      const prevX = x;
      const prevZ = z;
      computeAiControl({
        track,
        difficulty: DIFFICULTY_PROFILES.normal,
        personality: RING_SOCIETY_RIDERS.kabir,
        agentIndex: 0,
        currentWaypointIndex: wpIdx,
        x,
        z,
        yaw: dyn.yaw,
        speedMs: dyn.speed,
        maxSpeedMs: moto.maxSpeedMs,
        elapsedSec: step * dt,
        others: [],
        out,
      });
      wpIdx = out.waypointIndex;
      const surf = getCampusSurface(x, z, 'clear');
      stepVehicleDynamics(moto, dyn, {
        forward: out.forward,
        backward: out.backward,
        handbrake: out.handbrake,
        steerInput: out.steerInput,
        dt,
        surface: surf,
      });
      x += Math.sin(dyn.yaw) * dyn.speed * dt;
      z += Math.cos(dyn.yaw) * dyn.speed * dt;

      const cp = track.checkpoints[nextCp];
      if (cp && didCrossCheckpoint(prevX, prevZ, x, z, cp.x, cp.z, cp.radius)) {
        if (nextCp === track.checkpoints.length - 1) {
          finished = true;
        } else {
          nextCp += 1;
        }
      }
    }
    assert.ok(finished, `AI failed to complete ${raceId} (stopped at cp ${nextCp}/${track.checkpoints.length})`);
  }
}
console.log('PASS: AI riders complete external circuits & point-to-point sprint cleanly');

// 4. Slipstream drafting & point-to-point progress
{
  const slip = computeSlipstreamStrength({
    x: 0,
    z: 144,
    yaw: Math.PI / 2,
    speedMs: 16,
    others: [{ x: 7.5, z: 144 }],
  });
  assert.ok(slip > 0.7, `Expected strong slipstream directly behind rider, got ${slip}`);

  const p2pTrack = RACE_TRACKS.highway_sprint_p2p;
  const early = computeTotalProgress(p2pTrack, 1, -1, 0, -250, 144);
  const mid = computeTotalProgress(p2pTrack, 1, -1, 0, -160, 144);
  assert.ok(mid.totalProgress > early.totalProgress, 'Point-to-point CP0 progress must increase toward bridge');
}
console.log('PASS: Slipstream boost & point-to-point progress calculation');

// 5. Ring Society unlock progression, character dialogue & night race clock restore
{
  const prog = useProgressionStore.getState();
  prog.resetAllProgress();
  const gateRun = COMPETITIVE_RACES.find((r) => r.id === 'race_gate_run')!;
  const sprint = COMPETITIVE_RACES.find((r) => r.id === 'race_highway_sprint')!;
  const midnight = COMPETITIVE_RACES.find((r) => r.id === 'race_midnight_odyssey')!;
  const odysseyGp = COMPETITIVE_RACES.find((r) => r.id === 'race_odyssey_gp')!;

  assert.equal(evaluateRaceUnlock(gateRun, []).unlocked, true);
  assert.equal(evaluateRaceUnlock(sprint, []).unlocked, false);
  assert.equal(evaluateRaceUnlock(sprint, ['race_gate_run']).unlocked, true);
  assert.equal(evaluateRaceUnlock(midnight, ['race_gate_run']).unlocked, false);
  assert.equal(evaluateRaceUnlock(midnight, ['race_gate_run', 'race_highway_sprint']).unlocked, true);
  assert.equal(evaluateRaceUnlock(odysseyGp, ['race_gate_run', 'race_highway_sprint', 'race_midnight_odyssey']).unlocked, true);

  // Win/loss reactive dialogue
  const lossDlg = getClubMemberDialogue('vikram', {
    completedRaceIds: ['race_gate_run'],
    totalWins: 0,
    lastRaceId: 'race_gate_run',
    lastRaceWon: false,
  });
  const winDlg = getClubMemberDialogue('vikram', {
    completedRaceIds: ['race_gate_run'],
    totalWins: 1,
    lastRaceId: 'race_gate_run',
    lastRaceWon: true,
  });
  assert.notEqual(lossDlg.greeting, winDlg.greeting);
  assert.equal(computeClubRank(['race_gate_run', 'race_highway_sprint', 'race_midnight_odyssey', 'race_odyssey_gp'], 2).title, 'Odyssey Champion');

  // Midnight Odyssey overrides clock to night and restores cleanly on returnToCampus
  liveCampusClock.totalMinutes = 9 * 60;
  const rs = useRaceStore.getState();
  rs.returnToCampus();
  assert.equal(rs.prepareRace('race_midnight_odyssey', 'hard'), true);
  assert.equal(liveCampusClock.totalMinutes, 23 * 60);
  useRaceStore.getState().returnToCampus();
  assert.equal(liveCampusClock.totalMinutes, 9 * 60);
}
console.log('PASS: Ring Society progression, dialogue, and Midnight Odyssey clock restoration');
