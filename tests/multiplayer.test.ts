import assert from 'node:assert/strict';
import { io as ioClient, Socket } from 'socket.io-client';
import { startMultiplayerServer } from '../server/index.ts';
import { RoomManager } from '../server/roomManager.ts';
import { RateLimiter } from '../server/rateLimiter.ts';
import {
  CLIENT_EVENTS,
  INVITE_CODE_LENGTH,
  MULTIPLAYER_PROTOCOL_VERSION,
  SERVER_EVENTS,
} from '../shared/multiplayer/protocol.ts';
import {
  MultiplayerErrorPayload,
  RoomJoinedPayload,
  RoomUpdatedPayload,
  WorldSnapshotPayload,
} from '../shared/multiplayer/types.ts';
import {
  sanitizeDisplayName,
  sanitizeInviteCode,
  validatePlayerUpdatePayload,
} from '../shared/multiplayer/validation.ts';
import { SnapshotBuffer } from '../src/multiplayer/snapshotBuffer.ts';
import { useMultiplayerStore } from '../src/multiplayer/multiplayerStore.ts';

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

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for "${event}"`));
    }, timeoutMs);
    const onEvent = (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, onEvent);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------------------
// 1. Unit tests: Single-player isolation, validation, snapshot interpolation
// ---------------------------------------------------------------------------
{
  const mpState = useMultiplayerStore.getState();
  assert.equal(mpState.mode, 'solo');
  assert.equal(mpState.connectionStatus, 'disconnected');
  assert.equal(mpState.roomId, null);

  assert.equal(sanitizeDisplayName('<script>alert(1)</script>  Ravi   '), 'scriptalert(1)/scrip');
  assert.equal(sanitizeInviteCode('ab12-x!'), null);
  assert.equal(sanitizeInviteCode('k7m2p9'), 'K7M2P9');

  // Validation rejects NaN, Infinity, invalid anim, impossible velocity
  assert.equal(
    validatePlayerUpdatePayload({
      seq: 1,
      clientTimeMs: Date.now(),
      dtSec: 0.05,
      pos: [Number.NaN, 2, 68],
      yaw: 0,
      vel: [0, 0, 0],
      moveDir: [0, 0],
      animState: 'idle',
      isGrounded: true,
      isSprinting: false,
      isSitting: false,
      isPaused: false,
      interiorBuildingId: null,
    }),
    null
  );
  assert.equal(
    validatePlayerUpdatePayload({
      seq: 2,
      clientTimeMs: Date.now(),
      dtSec: 0.05,
      pos: [0, 2, 68],
      yaw: 0,
      vel: [90, 0, 0],
      moveDir: [1, 0],
      animState: 'walk',
      isGrounded: true,
      isSprinting: false,
      isSitting: false,
      isPaused: false,
      interiorBuildingId: null,
    }),
    null
  );
}
console.log('PASS: Single-player isolation & input sanitization/validation');

// 2. Unit tests: SnapshotBuffer interpolation, duplicate rejection & bounded extrapolation
{
  const buf = new SnapshotBuffer(100, 120);
  const basePlayer = {
    playerId: 'p2',
    displayName: 'Riya',
    pos: [0, 2, 0] as [number, number, number],
    yaw: 0,
    vel: [5, 0, 0] as [number, number, number],
    moveDir: [1, 0] as [number, number],
    animState: 'walk' as const,
    isGrounded: true,
    isSprinting: false,
    isSitting: false,
    isPaused: false,
    connectionStatus: 'connected' as const,
    appearanceId: 'a1',
    appearance: TEST_APPEARANCE,
    accentColor: '#56a89c',
    interiorBuildingId: null,
    lastProcessedSeq: 1,
    pingMs: 25,
  };

  assert.equal(buf.pushSample(basePlayer, 1000, 1000), true);
  // Duplicate seq / timestamp rejected
  assert.equal(buf.pushSample(basePlayer, 1000, 1010), false);
  // Stale seq rejected
  assert.equal(
    buf.pushSample({ ...basePlayer, lastProcessedSeq: 0 }, 1050, 1050),
    false
  );
  // Newer snapshot accepted
  assert.equal(
    buf.pushSample(
      { ...basePlayer, lastProcessedSeq: 2, pos: [10, 2, 0], yaw: Math.PI / 2 },
      1100,
      1100
    ),
    true
  );

  // At localNowMs = 1150, renderServerMs = 1150 + 0 - 100 = 1050 -> midpoint!
  const mid = buf.samplePlayer('p2', 1150);
  assert.ok(mid !== null);
  assert.ok(Math.abs(mid.pos[0] - 5) < 0.05, `Expected interpolated X≈5, got ${mid.pos[0]}`);
  assert.ok(Math.abs(mid.yaw - Math.PI / 4) < 0.05);
  assert.equal(mid.extrapolating, false);

  // Far in future -> clamped extrapolation (<= 120ms)
  const ext = buf.samplePlayer('p2', 1500);
  assert.ok(ext !== null && ext.extrapolating === true);
  assert.ok(ext.pos[0] <= 10.65, `Extrapolation must remain bounded, got ${ext.pos[0]}`);
}
console.log('PASS: SnapshotBuffer interpolation, duplicate/stale rejection & bounded extrapolation');

// 3. Unit tests: RateLimiter, RoomManager host transfer, stale updates & speed anti-cheat
{
  const rl = new RateLimiter(5, 3);
  for (let i = 0; i < 3; i++) assert.equal(rl.allowPlayerUpdate('s1', 1000), true);
  assert.equal(rl.allowPlayerUpdate('s1', 1000), false);
  assert.equal(rl.allowPlayerUpdate('s1', 2100), true);
  assert.equal(rl.checkPayloadSize({ huge: 'x'.repeat(5000) }), false);

  const rm = new RoomManager({ maxPlayersPerRoom: 4, reconnectGraceMs: 200, emptyRoomGraceMs: 100 });
  const created = rm.createRoom({ socketId: 'sockA', displayName: 'Aarav', appearance: TEST_APPEARANCE, nowMs: 1000 });
  assert.ok('room' in created);
  assert.equal(created.room.inviteCode.length, INVITE_CODE_LENGTH);

  const joined = rm.joinRoomByCode({
    inviteCode: created.room.inviteCode,
    socketId: 'sockB',
    displayName: 'Vikram',
    appearance: TEST_APPEARANCE,
    nowMs: 1000,
  });
  assert.ok('room' in joined);

  // Speed/teleport rejection & reconciliation
  const pA = created.player;
  const good = rm.players.applyPlayerUpdate(
    pA,
    {
      seq: 1,
      clientTimeMs: 1050,
      dtSec: 0.05,
      pos: [0.4, 2.2, 68],
      yaw: 0,
      vel: [8, 0, 0],
      moveDir: [1, 0],
      animState: 'walk',
      isGrounded: true,
      isSprinting: false,
      isSitting: false,
      isPaused: false,
      interiorBuildingId: null,
    },
    1050
  );
  assert.equal(good.accepted, true);

  const stale = rm.players.applyPlayerUpdate(
    pA,
    {
      seq: 1,
      clientTimeMs: 1060,
      dtSec: 0.05,
      pos: [0.6, 2.2, 68],
      yaw: 0,
      vel: [8, 0, 0],
      moveDir: [1, 0],
      animState: 'walk',
      isGrounded: true,
      isSprinting: false,
      isSitting: false,
      isPaused: false,
      interiorBuildingId: null,
    },
    1060
  );
  assert.equal(stale.accepted, false);
  assert.equal(stale.reason, 'stale_seq');

  const teleport = rm.players.applyPlayerUpdate(
    pA,
    {
      seq: 2,
      clientTimeMs: 1100,
      dtSec: 0.05,
      pos: [180, 2.2, -90],
      yaw: 0,
      vel: [12, 0, 0],
      moveDir: [1, 0],
      animState: 'sprint',
      isGrounded: true,
      isSprinting: true,
      isSitting: false,
      isPaused: false,
      interiorBuildingId: null,
    },
    1100
  );
  assert.equal(teleport.accepted, false);
  assert.equal(teleport.reason, 'speed_violation');
  assert.ok(teleport.correctedPos !== undefined);

  // Host leaves explicitly -> healthy room stays alive with Vikram as new host
  const left = rm.leaveRoom('sockA');
  assert.ok(left && !left.roomDeleted);
  assert.equal(left.room.hostPlayerId, joined.player.playerId);

  // Last player disconnects & expires -> cleanup empties room
  rm.markSocketDisconnected('sockB', 2000);
  rm.pruneExpired(2300);
  rm.pruneExpired(2500);
  assert.equal(rm.getRoomCount(), 0);
}
console.log('PASS: Rate limiter, stale/speed rejection, host migration & room cleanup');

// ---------------------------------------------------------------------------
// 4. End-to-End Integration Tests with Real Express + Socket.IO Server & Clients
// ---------------------------------------------------------------------------
const srv = await startMultiplayerServer({
  port: 0,
  host: '127.0.0.1',
  tickHz: 20,
  snapshotHz: 20,
  reconnectGraceMs: 5000,
  emptyRoomGraceMs: 1000,
  maxUpdatesPerSec: 40,
  maxMessagesPerSec: 60,
});
const baseUrl = `http://127.0.0.1:${srv.port}`;

const connectClient = async (): Promise<Socket> => {
  const s = ioClient(baseUrl, { transports: ['websocket'], forceNew: true });
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Client connect timeout')), 4000);
    s.once('connect', () => {
      clearTimeout(t);
      resolve();
    });
    s.once('connect_error', reject);
  });
  return s;
};

const sockets: Socket[] = [];
try {
  // Check /health endpoint
  const healthRes = await fetch(`${baseUrl}/health`);
  assert.equal(healthRes.status, 200);
  const health = (await healthRes.json()) as { status: string; protocolVersion: number; activeRooms: number };
  assert.equal(health.status, 'ok');
  assert.equal(health.protocolVersion, MULTIPLAYER_PROTOCOL_VERSION);

  const c1 = await connectClient();
  const c2 = await connectClient();
  const c3 = await connectClient();
  const c4 = await connectClient();
  const c5 = await connectClient();
  const cOtherRoom = await connectClient();
  sockets.push(c1, c2, c3, c4, c5, cOtherRoom);

  // Room creation
  const p1JoinProm = waitForEvent<RoomJoinedPayload>(c1, SERVER_EVENTS.ROOM_JOINED);
  c1.emit(CLIENT_EVENTS.ROOM_CREATE, {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    displayName: 'HostAarav',
    appearance: TEST_APPEARANCE,
  });
  const j1 = await p1JoinProm;
  assert.equal(j1.inviteCode.length, INVITE_CODE_LENGTH);
  assert.equal(j1.hostPlayerId, j1.playerId);

  // Duplicate join on same socket prevented
  const dupErrProm = waitForEvent<MultiplayerErrorPayload>(c1, SERVER_EVENTS.ROOM_ERROR);
  c1.emit(CLIENT_EVENTS.ROOM_CREATE, {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    displayName: 'Dup',
    appearance: TEST_APPEARANCE,
  });
  const dupErr = await dupErrProm;
  assert.equal(dupErr.code, 'DUPLICATE_SESSION');

  // Invalid invite code prevented
  const badCodeProm = waitForEvent<MultiplayerErrorPayload>(c2, SERVER_EVENTS.ROOM_ERROR);
  c2.emit(CLIENT_EVENTS.ROOM_JOIN, {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    inviteCode: 'ZZZZZZ',
    displayName: 'Riya',
    appearance: TEST_APPEARANCE,
  });
  const badCodeErr = await badCodeProm;
  assert.equal(badCodeErr.code, 'ROOM_NOT_FOUND');

  // Join players 2, 3, 4 up to room capacity (4)
  const j2Prom = waitForEvent<RoomJoinedPayload>(c2, SERVER_EVENTS.ROOM_JOINED);
  c2.emit(CLIENT_EVENTS.ROOM_JOIN, {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    inviteCode: j1.inviteCode,
    displayName: 'Riya',
    appearance: TEST_APPEARANCE,
  });
  const j2 = await j2Prom;

  const j3Prom = waitForEvent<RoomJoinedPayload>(c3, SERVER_EVENTS.ROOM_JOINED);
  c3.emit(CLIENT_EVENTS.ROOM_JOIN, {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    inviteCode: j1.inviteCode,
    displayName: 'Vikram',
    appearance: TEST_APPEARANCE,
  });
  await j3Prom;

  const j4Prom = waitForEvent<RoomJoinedPayload>(c4, SERVER_EVENTS.ROOM_JOINED);
  c4.emit(CLIENT_EVENTS.ROOM_JOIN, {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    inviteCode: j1.inviteCode,
    displayName: 'Kabir',
    appearance: TEST_APPEARANCE,
  });
  await j4Prom;

  // 5th player must be rejected (ROOM_FULL)
  const fullErrProm = waitForEvent<MultiplayerErrorPayload>(c5, SERVER_EVENTS.ROOM_ERROR);
  c5.emit(CLIENT_EVENTS.ROOM_JOIN, {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    inviteCode: j1.inviteCode,
    displayName: 'Extra',
    appearance: TEST_APPEARANCE,
  });
  const fullErr = await fullErrProm;
  assert.equal(fullErr.code, 'ROOM_FULL');

  // Create separate private room B to verify isolation
  const otherJoinProm = waitForEvent<RoomJoinedPayload>(cOtherRoom, SERVER_EVENTS.ROOM_JOINED);
  cOtherRoom.emit(CLIENT_EVENTS.ROOM_CREATE, {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    displayName: 'IsolatedUser',
    appearance: TEST_APPEARANCE,
  });
  const jOther = await otherJoinProm;
  assert.notEqual(jOther.roomId, j1.roomId);

  // Sync player movement, pause behavior & shared world clock/weather/doors
  c1.emit(CLIENT_EVENTS.PLAYER_UPDATE, {
    seq: 1,
    clientTimeMs: Date.now(),
    dtSec: 0.05,
    pos: [1.5, 2.2, 67.2],
    yaw: 0.5,
    vel: [3.2, 0, -2.0],
    moveDir: [0.85, -0.52],
    animState: 'walk',
    isGrounded: true,
    isSprinting: false,
    isSitting: false,
    isPaused: true, // Player 1 paused! Server zeros vel/anim to idle while simulation continues!
    interiorBuildingId: 'admin_block',
  });
  c2.emit(CLIENT_EVENTS.PLAYER_UPDATE, {
    seq: 1,
    clientTimeMs: Date.now(),
    dtSec: 0.05,
    pos: [-1.2, 2.2, 67.5],
    yaw: -0.3,
    vel: [0, 0, -6.5],
    moveDir: [0, -1],
    animState: 'run',
    isGrounded: true,
    isSprinting: false,
    isSitting: false,
    isPaused: false,
    interiorBuildingId: null,
  });

  // Non-host weather change rejected; host weather change & door toggle accepted
  const unauthProm = waitForEvent<MultiplayerErrorPayload>(c2, SERVER_EVENTS.ROOM_ERROR);
  c2.emit(CLIENT_EVENTS.WORLD_SET_WEATHER, { weatherMode: 'rain' });
  const unauthErr = await unauthProm;
  assert.equal(unauthErr.code, 'UNAUTHORIZED_ACTION');

  c1.emit(CLIENT_EVENTS.WORLD_SET_WEATHER, { weatherMode: 'rain' });

  await sleep(160);
  const snapA = await waitForEvent<WorldSnapshotPayload>(c2, SERVER_EVENTS.WORLD_SNAPSHOT);
  assert.equal(snapA.roomId, j1.roomId);
  assert.equal(snapA.weatherMode, 'rain');
  assert.ok(snapA.simMinutes > j1.simMinutes, 'Shared world clock must keep advancing even while host is paused');

  const p1InSnap = snapA.players.find((p) => p.playerId === j1.playerId);
  const p2InSnap = snapA.players.find((p) => p.playerId === j2.playerId);
  assert.ok(p1InSnap && p1InSnap.isPaused === true && p1InSnap.animState === 'idle');
  assert.ok(p2InSnap && p2InSnap.animState === 'run' && Math.abs(p2InSnap.pos[2] - 67.5) < 0.01);

  // Move c2 near admin_main_door ([0, 1.2, 44.6]) and toggle real door ID
  for (let step = 1; step <= 11; step++) {
    const t = step / 11;
    c2.emit(CLIENT_EVENTS.PLAYER_UPDATE, {
      seq: 1 + step,
      clientTimeMs: Date.now(),
      dtSec: 0.22,
      pos: [-1.2 * (1 - t), 2.2, 67.5 + (46.0 - 67.5) * t],
      yaw: 0,
      vel: [0, 0, -5],
      moveDir: [0, -1],
      animState: 'run',
      isGrounded: true,
      isSprinting: false,
      isSitting: false,
      isPaused: false,
      interiorBuildingId: null,
    });
    await sleep(36);
  }
  c2.emit(CLIENT_EVENTS.WORLD_TOGGLE_DOOR, { doorId: 'admin_main_door' });
  let snapAfterDoor = await waitForEvent<WorldSnapshotPayload>(c2, SERVER_EVENTS.WORLD_SNAPSHOT);
  for (let i = 0; i < 40 && !snapAfterDoor.doors; i++) {
    snapAfterDoor = await waitForEvent<WorldSnapshotPayload>(c2, SERVER_EVENTS.WORLD_SNAPSHOT);
  }
  assert.equal(snapAfterDoor.doors?.admin_main_door, true);

  // Verify room B stayed isolated (clear weather, no door toggle, only 1 player)
  const snapB = await waitForEvent<WorldSnapshotPayload>(cOtherRoom, SERVER_EVENTS.WORLD_SNAPSHOT);
  assert.equal(snapB.roomId, jOther.roomId);
  assert.equal(snapB.weatherMode, 'clear');
  if (snapB.doors) {
    assert.equal(snapB.doors.admin_main_door, false);
  }
  assert.equal(snapB.players.length, 1);

  // Disconnect & Reconnect c2 with valid token
  const updProm = waitForEvent<RoomUpdatedPayload>(c1, SERVER_EVENTS.ROOM_UPDATED);
  c2.disconnect();
  const updAfterDisc = await updProm;
  assert.equal(
    updAfterDisc.participants.find((p) => p.playerId === j2.playerId)?.connectionStatus,
    'reconnecting'
  );

  // Invalid token must fail
  const c2Bad = await connectClient();
  sockets.push(c2Bad);
  const badTokProm = waitForEvent<MultiplayerErrorPayload>(c2Bad, SERVER_EVENTS.ROOM_ERROR);
  c2Bad.emit(CLIENT_EVENTS.ROOM_RECONNECT, {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    roomId: j2.roomId,
    playerId: j2.playerId,
    reconnectToken: 'deadbeefdeadbeefdeadbeefdeadbeef',
  });
  const badTokErr = await badTokProm;
  assert.equal(badTokErr.code, 'INVALID_TOKEN');

  // Valid reconnect token succeeds with same playerId (no duplicate entity!)
  const reconnUpdProm = waitForEvent<RoomUpdatedPayload>(c1, SERVER_EVENTS.ROOM_UPDATED);
  const reJoinedProm = waitForEvent<RoomJoinedPayload>(c2Bad, SERVER_EVENTS.ROOM_JOINED);
  c2Bad.emit(CLIENT_EVENTS.ROOM_RECONNECT, {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    roomId: j2.roomId,
    playerId: j2.playerId,
    reconnectToken: j2.reconnectToken,
  });
  const [reJoined, reconnUpd] = await Promise.all([reJoinedProm, reconnUpdProm]);
  assert.equal(reJoined.playerId, j2.playerId);
  assert.equal(reJoined.participants.filter((p) => p.playerId === j2.playerId).length, 1);
  assert.equal(
    reconnUpd.participants.find((p) => p.playerId === j2.playerId)?.connectionStatus,
    'connected'
  );

  // Explicit leave updates room
  const leftWait = waitForEvent<RoomUpdatedPayload>(c1, SERVER_EVENTS.ROOM_UPDATED);
  c4.emit(CLIENT_EVENTS.ROOM_LEAVE, {});
  const afterLeave = await leftWait;
  assert.equal(afterLeave.participants.length, 3);

  console.log('PASS: Full Express + Socket.IO integration tests (rooms, cap, isolation, sync, pause, reconnect, leave)');
} finally {
  for (const s of sockets) {
    try {
      s.disconnect();
    } catch {
      // ignore
    }
  }
  await srv.stop();
}
