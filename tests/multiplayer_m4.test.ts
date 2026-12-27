import assert from 'node:assert/strict';
import { io as ioClient, Socket } from 'socket.io-client';
import { startMultiplayerServer } from '../server/index.ts';
import { RaceManager } from '../server/raceManager.ts';
import { VehicleManager } from '../server/vehicleManager.ts';
import {
  CLIENT_EVENTS,
  MULTIPLAYER_PROTOCOL_VERSION,
  SERVER_EVENTS,
} from '../shared/multiplayer/protocol.ts';
import {
  MultiplayerErrorPayload,
  MultiplayerRaceSnapshot,
  RoomJoinedPayload,
  WorldSnapshotPayload,
} from '../shared/multiplayer/types.ts';
import { RACE_TRACKS } from '../src/racing/raceTracks.ts';
import { findNearestWaypointIndex } from '../src/racing/raceAi.ts';

const TEST_APPEARANCE = {
  gender: 'male' as const,
  hairStyle: 'short' as const,
  hairColor: '#1f1b18',
  skinColor: '#d8a27c',
  topStyle: 'tshirt' as const,
  topColor: '#8f2424',
  bottomStyle: 'trousers' as const,
  bottomColor: '#b79f78',
  shoeColor: '#23272e',
  backpackStyle: 'classic' as const,
  backpackColor: '#23272e',
};

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 5000, label = ''): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for "${event}"${label ? ` (${label})` : ''}`));
    }, timeoutMs);
    const onEvent = (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, onEvent);
  });
}

function waitForRacePhase(
  socket: Socket,
  targetPhase: MultiplayerRaceSnapshot['phase'],
  timeoutMs = 6000
): Promise<MultiplayerRaceSnapshot> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(SERVER_EVENTS.RACE_STATE, onRace);
      reject(new Error(`Timed out waiting for race phase "${targetPhase}"`));
    }, timeoutMs);
    const onRace = (snap: MultiplayerRaceSnapshot | null) => {
      if (snap && snap.phase === targetPhase) {
        clearTimeout(timer);
        socket.off(SERVER_EVENTS.RACE_STATE, onRace);
        resolve(snap);
      }
    };
    socket.on(SERVER_EVENTS.RACE_STATE, onRace);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function driveVehicleTo(
  socket: Socket,
  vehicleId: string,
  startSeq: number,
  from: [number, number, number],
  to: [number, number, number],
  yaw: number,
  speedMs = 30
): Promise<number> {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / 3.5));
  let seq = startSeq;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    socket.emit(CLIENT_EVENTS.VEHICLE_DRIVER_INPUT, {
      vehicleId,
      seq: seq++,
      clientTimeMs: Date.now(),
      dtSec: 0.14,
      pos: [from[0] + dx * t, from[1], from[2] + dz * t],
      yaw,
      vel: [Math.sin(yaw) * speedMs, 0, Math.cos(yaw) * speedMs],
      speedMs,
      steerAngle: 0,
      leanAngle: 0,
      isBraking: false,
      isReversing: false,
      throttleLoad: 0.9,
      gear: 3,
      rpmNorm: 0.75,
      wheelSpin: seq * 2,
      pedalAngle: 0,
    });
    await sleep(36);
  }
  return seq;
}

// ---------------------------------------------------------------------------
// 1. Unit: RaceManager room isolation & disabled class gating
// ---------------------------------------------------------------------------
{
  const rm = new RaceManager();
  const vm = new VehicleManager();
  const rA = rm.createInitialRaceState();
  const rB = rm.createInitialRaceState();
  const vA = vm.createRoomVehicles();
  assert.equal(rA.phase, 'AVAILABLE');
  assert.equal(rB.phase, 'AVAILABLE');
  assert.equal(
    rm.createRace({
      race: rA,
      raceId: 'race_ring_road_hatch_cup',
      player: {
        playerId: 'p1',
        roomId: 'roomA',
        socketId: 's1',
        displayName: 'P1',
        pos: [0, 2, 68],
        yaw: 0,
        vel: [0, 0, 0],
        moveDir: [0, 0],
        animState: 'idle',
        isGrounded: true,
        isSprinting: false,
        isSitting: false,
        isPaused: false,
        connectionStatus: 'connected',
        appearanceId: 'a',
        appearance: TEST_APPEARANCE,
        accentColor: '#fff',
        interiorBuildingId: null,
        vehicleId: null,
        seatRole: null,
        lastProcessedSeq: 0,
        pingMs: 0,
        lastUpdateReceivedMs: 0,
        lastClientTimeMs: 0,
        disconnectedAtMs: null,
        pendingCorrection: null,
      },
      roomVeh: vA,
      vehicleMgr: vm,
    }).ok,
    false,
    'Disabled car class race must remain gated'
  );
}

// ---------------------------------------------------------------------------
// 2. Live Express + Socket.IO M4 Multiplayer Racing Integration Tests
// ---------------------------------------------------------------------------
async function runM4Integration() {
  const srv = await startMultiplayerServer({
    port: 0,
    host: '127.0.0.1',
    allowedOrigins: ['*'],
    tickHz: 20,
    snapshotHz: 20,
  });

  const addr = srv.httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 3001;
  const url = `http://127.0.0.1:${port}`;

  const c1 = ioClient(url, { autoConnect: false, transports: ['websocket'] });
  const c2 = ioClient(url, { autoConnect: false, transports: ['websocket'] });
  const c3 = ioClient(url, { autoConnect: false, transports: ['websocket'] });
  const cOther = ioClient(url, { autoConnect: false, transports: ['websocket'] });

  try {
    await Promise.all([
      new Promise<void>((r) => { c1.once('connect', r); c1.connect(); }),
      new Promise<void>((r) => { c2.once('connect', r); c2.connect(); }),
      new Promise<void>((r) => { c3.once('connect', r); c3.connect(); }),
      new Promise<void>((r) => { cOther.once('connect', r); cOther.connect(); }),
    ]);

    const j1P = waitForEvent<RoomJoinedPayload>(c1, SERVER_EVENTS.ROOM_JOINED);
    c1.emit(CLIENT_EVENTS.ROOM_CREATE, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      displayName: 'Racer1',
      appearance: TEST_APPEARANCE,
    });
    const j1 = await j1P;

    const jOtherP = waitForEvent<RoomJoinedPayload>(cOther, SERVER_EVENTS.ROOM_JOINED);
    cOther.emit(CLIENT_EVENTS.ROOM_CREATE, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      displayName: 'Isolated',
      appearance: TEST_APPEARANCE,
    });
    await jOtherP;

    const j2P = waitForEvent<RoomJoinedPayload>(c2, SERVER_EVENTS.ROOM_JOINED);
    c2.emit(CLIENT_EVENTS.ROOM_JOIN, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      inviteCode: j1.inviteCode,
      displayName: 'Racer2',
      appearance: TEST_APPEARANCE,
    });
    const j2 = await j2P;

    const j3P = waitForEvent<RoomJoinedPayload>(c3, SERVER_EVENTS.ROOM_JOINED);
    c3.emit(CLIENT_EVENTS.ROOM_JOIN, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      inviteCode: j1.inviteCode,
      displayName: 'Racer3',
      appearance: TEST_APPEARANCE,
    });
    const j3 = await j3P;

    // 1. Create 1-lap Campus Championship (race_ring_road_moto_gp, 6 checkpoints)
    const lobby1P = waitForEvent<MultiplayerRaceSnapshot>(c1, SERVER_EVENTS.RACE_STATE, 5000, 'lobby1');
    c1.emit(CLIENT_EVENTS.RACE_CREATE, { raceId: 'race_ring_road_moto_gp', lapCount: 1 });
    const lobby1 = await lobby1P;
    assert.equal(lobby1.phase, 'LOBBY');
    assert.equal(lobby1.participants.length, 1);

    // 2. c2 & c3 join race lobby
    const waitParticipantCount = (sock: Socket, count: number) =>
      new Promise<MultiplayerRaceSnapshot>((resolve, reject) => {
        const timer = setTimeout(() => {
          sock.off(SERVER_EVENTS.RACE_STATE, fn);
          reject(new Error(`Timed out waiting for ${count} race participants`));
        }, 5000);
        const fn = (s: MultiplayerRaceSnapshot | null) => {
          if (s && s.participants.length === count) {
            clearTimeout(timer);
            sock.off(SERVER_EVENTS.RACE_STATE, fn);
            resolve(s);
          }
        };
        sock.on(SERVER_EVENTS.RACE_STATE, fn);
      });

    const lobby2P = waitParticipantCount(c2, 2);
    c2.emit(CLIENT_EVENTS.RACE_JOIN, {});
    const lobby2 = await lobby2P;
    assert.equal(lobby2.participants.length, 2);

    const lobby3P = waitParticipantCount(c3, 3);
    c3.emit(CLIENT_EVENTS.RACE_JOIN, {});
    const lobby3 = await lobby3P;
    assert.equal(lobby3.participants.length, 3);

    // Start before all ready must fail
    const notReadyErrP = waitForEvent<MultiplayerErrorPayload>(c1, SERVER_EVENTS.ROOM_ERROR);
    c1.emit(CLIENT_EVENTS.RACE_START, {});
    assert.equal((await notReadyErrP).code, 'RACE_NOT_READY');

    // Ready all 3 -> phase transitions to READY
    const readyP = waitForRacePhase(c1, 'READY');
    c1.emit(CLIENT_EVENTS.RACE_READY, { ready: true });
    c2.emit(CLIENT_EVENTS.RACE_READY, { ready: true });
    c3.emit(CLIENT_EVENTS.RACE_READY, { ready: true });
    const readySnap = await readyP;
    assert.equal(readySnap.phase, 'READY');

    // Start race -> COUNTDOWN
    const cdP = waitForRacePhase(c2, 'COUNTDOWN');
    const racingP = waitForRacePhase(c1, 'RACING');
    c1.emit(CLIENT_EVENTS.RACE_START, {});
    const cdSnap = await cdP;
    assert.equal(cdSnap.phase, 'COUNTDOWN');

    const p1 = cdSnap.participants.find((p) => p.playerId === j1.playerId)!;
    const p2 = cdSnap.participants.find((p) => p.playerId === j2.playerId)!;
    const track = RACE_TRACKS[cdSnap.trackId];

    // False-start prevention & exploit guards during COUNTDOWN
    const resetErrP = waitForEvent<MultiplayerErrorPayload>(c1, SERVER_EVENTS.ROOM_ERROR);
    c1.emit(CLIENT_EVENTS.VEHICLE_RESET_REQUEST, { vehicleId: p1.vehicleId });
    assert.equal((await resetErrP).code, 'RACE_EXPLOIT_REJECTED');

    const dismountErrP = waitForEvent<MultiplayerErrorPayload>(c2, SERVER_EVENTS.ROOM_ERROR);
    c2.emit(CLIENT_EVENTS.VEHICLE_DISMOUNT_REQUEST, {});
    assert.equal((await dismountErrP).code, 'RACE_IN_PROGRESS');

    // Wait for COUNTDOWN -> RACING transition (~3.1s)
    const racingSnap = await racingP;
    assert.equal(racingSnap.phase, 'RACING', 'Race transitioned cleanly to RACING');

    // c3 disconnects mid-race -> race keeps running without freezing c1 & c2!
    c3.disconnect();
    await sleep(120);

    // Checkpoint skip prevention: c1 tries jumping to CP 1 without crossing CP 0 -> nextCheckpoint stays 0
    const grid0 = track.startingGrid[p1.gridSlot];
    const cp1 = track.checkpoints[1];
    let seq1 = await driveVehicleTo(
      c1,
      p1.vehicleId,
      10,
      [grid0.x, 0.72, grid0.z],
      [cp1.x, 0.72, cp1.z],
      grid0.yaw
    );
    const snapAfterSkip = await waitForEvent<WorldSnapshotPayload>(c1, SERVER_EVENTS.WORLD_SNAPSHOT);
    const p1Skip = snapAfterSkip.raceState?.participants.find((p) => p.playerId === j1.playerId);
    assert.equal(p1Skip?.nextCheckpoint, 0, 'Skipping CP 0 must not advance checkpoint');

    // Wrong-way check on c1 facing opposite to track at cp1's forward direction
    const cp1wpIdx = findNearestWaypointIndex(track, cp1.x, cp1.z);
    const cp1wp = track.waypoints[cp1wpIdx];
    const cp1next = track.waypoints[(cp1wpIdx + 1) % track.waypoints.length];
    const oppYaw = Math.atan2(-(cp1next.x - cp1wp.x), -(cp1next.z - cp1wp.z));
    c1.emit(CLIENT_EVENTS.VEHICLE_DRIVER_INPUT, {
      vehicleId: p1.vehicleId,
      seq: seq1++,
      clientTimeMs: Date.now(),
      dtSec: 0.1,
      pos: [cp1.x, 0.72, cp1.z],
      yaw: oppYaw,
      vel: [Math.sin(oppYaw) * 10, 0, Math.cos(oppYaw) * 10],
      speedMs: 10,
      steerAngle: 0,
      leanAngle: 0,
      isBraking: false,
      isReversing: false,
      throttleLoad: 0.5,
      gear: 2,
      rpmNorm: 0.5,
      wheelSpin: 1,
      pedalAngle: 0,
    });
    await sleep(120);
    const snapWrong = await waitForEvent<WorldSnapshotPayload>(c1, SERVER_EVENTS.WORLD_SNAPSHOT);
    const p1Wrong = snapWrong.raceState?.participants.find((p) => p.playerId === j1.playerId);
    assert.equal(p1Wrong?.wrongWay, true, 'Wrong-way orientation detected');

    // Drive c2 through ALL checkpoints in order -> finishes P1!
    const grid1 = track.startingGrid[p2.gridSlot];
    let cur2: [number, number, number] = [grid1.x, 0.72, grid1.z];
    let seq2 = 10;
    for (const cp of track.checkpoints) {
      const yaw = Math.atan2(cp.x - cur2[0], cp.z - cur2[2]);
      seq2 = await driveVehicleTo(c2, p2.vehicleId, seq2, cur2, [cp.x, 0.72, cp.z], yaw, 32);
      cur2 = [cp.x, 0.72, cp.z];
    }

    // Now drive c1 through ALL checkpoints in order -> finishes P2, transitioning race -> RESULTS!
    let cur1: [number, number, number] = [cp1.x, 0.72, cp1.z];
    for (const cp of track.checkpoints) {
      const yaw = Math.atan2(cp.x - cur1[0], cp.z - cur1[2]);
      seq1 = await driveVehicleTo(c1, p1.vehicleId, seq1, cur1, [cp.x, 0.72, cp.z], yaw, 32);
      cur1 = [cp.x, 0.72, cp.z];
    }

    let resultsSnap: MultiplayerRaceSnapshot | null = null;
    for (let i = 0; i < 20; i++) {
      const s = await waitForEvent<WorldSnapshotPayload>(c1, SERVER_EVENTS.WORLD_SNAPSHOT);
      if (s.raceState?.phase === 'RESULTS') {
        resultsSnap = s.raceState;
        break;
      }
    }
    assert(resultsSnap && resultsSnap.phase === 'RESULTS', 'Race reached RESULTS');
    const rP2 = resultsSnap.participants.find((p) => p.playerId === j2.playerId)!;
    const rP1 = resultsSnap.participants.find((p) => p.playerId === j1.playerId)!;
    const rP3 = resultsSnap.participants.find((p) => p.playerId === j3.playerId)!;
    assert.equal(rP2.rank, 1, 'First finisher ranked #1');
    assert.equal(rP1.rank, 2, 'Second finisher ranked #2');
    assert(rP2.finishTimeMs! > 0 && rP1.finishTimeMs! >= rP2.finishTimeMs!);
    assert.equal(rP3.status, 'dnf', 'Disconnected racer marked DNF cleanly');

    // Room isolation check: Room 2 has no active race
    const snapOther = await waitForEvent<WorldSnapshotPayload>(cOther, SERVER_EVENTS.WORLD_SNAPSHOT);
    assert.equal(snapOther.raceState ?? null, null);

    // Rematch resets back to LOBBY
    const rematchP = waitForEvent<MultiplayerRaceSnapshot>(c1, SERVER_EVENTS.RACE_STATE);
    c1.emit(CLIENT_EVENTS.RACE_REMATCH, {});
    const rematchSnap = await rematchP;
    assert.equal(rematchSnap.phase, 'LOBBY');
    assert.equal(rematchSnap.participants.length, 2);

    console.log('multiplayer_m4 tests passed');
  } finally {
    c1.disconnect();
    c2.disconnect();
    c3.disconnect();
    cOther.disconnect();
    await srv.stop();
  }
}

await runM4Integration();
