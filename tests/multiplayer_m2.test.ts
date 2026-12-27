import assert from 'node:assert/strict';
import { io as ioClient, Socket } from 'socket.io-client';
import { startMultiplayerServer } from '../server/index.ts';
import { NpcSimManager } from '../server/npcSimManager.ts';
import { findPathAStar } from '../src/npc/campusWaypoints.ts';
import { CAMPUS_NPCS } from '../src/npc/npcRegistry.ts';
import { createNpcSimState, stepNpcSimState } from '../src/npc/npcSimulation.ts';
import { NpcSyncBuffer } from '../src/multiplayer/npcSyncBuffer.ts';
import { useMultiplayerStore } from '../src/multiplayer/multiplayerStore.ts';
import { SHARED_DOORS, SHARED_SEATS } from '../shared/multiplayer/campusInteractables.ts';
import {
  CLIENT_EVENTS,
  MULTIPLAYER_PROTOCOL_VERSION,
  SERVER_EVENTS,
} from '../shared/multiplayer/protocol.ts';
import {
  MultiplayerErrorPayload,
  PlayerInputStateUpdate,
  RoomJoinedPayload,
  WorldInteractionAckPayload,
  WorldNpcDialoguePayload,
  WorldSnapshotPayload,
} from '../shared/multiplayer/types.ts';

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

function makeInput(
  seq: number,
  pos: [number, number, number],
  overrides: Partial<PlayerInputStateUpdate> = {}
): PlayerInputStateUpdate {
  return {
    seq,
    clientTimeMs: Date.now(),
    dtSec: 0.05,
    pos,
    yaw: 0,
    vel: [0, 0, 0],
    moveDir: [0, 0],
    animState: 'idle',
    isGrounded: true,
    isSprinting: false,
    isSitting: false,
    isPaused: false,
    interiorBuildingId: null,
    ...overrides,
  };
}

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

async function walkClientTo(
  socket: Socket,
  startSeq: number,
  from: [number, number, number],
  to: [number, number, number]
): Promise<number> {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / 2.2));
  let seq = startSeq;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const pos: [number, number, number] = [
      from[0] + dx * t,
      from[1] + dy * t,
      from[2] + dz * t,
    ];
    socket.emit(CLIENT_EVENTS.PLAYER_UPDATE, makeInput(seq++, pos, { dtSec: 0.22 }));
    await sleep(36);
  }
  return seq;
}

// ---------------------------------------------------------------------------
// 1. Unit: Deterministic schedule transition, A* pathfinding, multi-room isolation
// ---------------------------------------------------------------------------
{
  const prof = CAMPUS_NPCS.find((n) => n.id === 'npc_student_aarav');
  assert(prof, 'npc_student_aarav must exist in CAMPUS_NPCS');

  const path = findPathAStar('plaza_west', 'cr101_in');
  assert(path.length > 0, 'A* must produce a path between plaza_west and cr101_in');

  const sim = createNpcSimState(prof);
  // 09:00 puts npc_student_aarav in Classroom 101 (cr101_in)
  stepNpcSimState({
    sim,
    config: prof,
    hour: 9,
    dtSec: 0.05,
    nowMs: 1000,
    obstacles: [],
    players: [{ playerId: 'p1', x: sim.x + 15, y: 2, z: sim.z + 15 }],
    yieldForRace: false,
  });
  assert.equal(sim.targetWpId, 'cr101_in');
  assert(sim.path.length > 0 || sim.curWpId === 'cr101_in', 'NPC plans route to scheduled waypoint');

  // Switch schedule to 13:00 (canteen_in) -> target & path must switch cleanly
  stepNpcSimState({
    sim,
    config: prof,
    hour: 13,
    dtSec: 0.05,
    nowMs: 1050,
    obstacles: [],
    players: [],
    yieldForRace: false,
  });
  assert.equal(sim.targetWpId, 'canteen_in');
  assert(sim.activity.toLowerCase().includes('lunch') || sim.activity.toLowerCase().includes('canteen'));

  // Room isolation: Room A vs Room B never mutate each other
  const npcMgr = new NpcSimManager();
  const roomA = npcMgr.createRoomNpcs();
  const roomB = npcMgr.createRoomNpcs();
  assert.equal(roomA.npcs.size, CAMPUS_NPCS.length);
  assert.equal(roomB.npcs.size, CAMPUS_NPCS.length);

  for (let i = 0; i < 40; i++) {
    npcMgr.stepRoomNpcs(roomA, 9 * 60 + i * 0.2, 0.05, 1000 + i * 50, [
      { playerId: 'pA', x: 0, y: 2, z: 48 },
    ]);
    // Keep roomB at 17:00 (library_in)
    npcMgr.stepRoomNpcs(roomB, 17 * 60 + i * 0.2, 0.05, 1000 + i * 50, []);
  }
  const snapA = npcMgr.getFullSnapshot(roomA);
  const snapB = npcMgr.getFullSnapshot(roomB);
  const profA = snapA.find((n) => n.id === 'npc_student_aarav')!;
  const profB = snapB.find((n) => n.id === 'npc_student_aarav')!;
  assert.notEqual(
    profA.destWpId,
    profB.destWpId,
    'Rooms on different hours must have independent NPC destinations'
  );
  assert(
    Math.hypot(profA.x - profB.x, profA.z - profB.z) > 0.5,
    'Room A & Room B NPC positions must diverge independently'
  );
}

// ---------------------------------------------------------------------------
// 2. Unit: Multi-player avoidance + NpcSyncBuffer delta/interpolation
// ---------------------------------------------------------------------------
{
  const npcMgr = new NpcSimManager();
  const room = npcMgr.createRoomNpcs();
  const targetEntry = Array.from(room.npcs.values())[0];
  const startX = targetEntry.sim.x;
  const startZ = targetEntry.sim.z;
  // Place two players near NPC to trigger obstacle yielding without NaN/crash
  npcMgr.stepRoomNpcs(room, 10 * 60, 0.05, 2000, [
    { playerId: 'p1', x: startX + 0.8, y: 2, z: startZ + 0.8 },
    { playerId: 'p2', x: startX - 0.8, y: 2, z: startZ + 0.8 },
  ]);
  assert(Number.isFinite(targetEntry.sim.x) && Number.isFinite(targetEntry.sim.z));

  const buf = new NpcSyncBuffer();
  const full = npcMgr.getFullSnapshot(room);
  buf.seedFull(full, 1000, 1000);
  const firstId = full[0].id;
  const patchOk = buf.applyPatch({
    npcs: [
      {
        ...full[0],
        x: full[0].x + 2,
        z: full[0].z + 2,
        speed: 1.5,
        state: 'WALKING',
      },
    ],
    npcSeq: 1,
    serverTimeMs: 1100,
    localNowMs: 1100,
  });
  assert.equal(patchOk, true);
  // Stale patch must be rejected
  assert.equal(
    buf.applyPatch({
      npcs: [full[0]],
      npcSeq: 1,
      serverTimeMs: 1120,
      localNowMs: 1120,
    }),
    false
  );
  const mid = buf.sampleNpc(firstId, 1150); // renderTime = 1150 - INTERP_DELAY_MS (100ms) = 1050 (midpoint)
  assert(mid !== null);
  assert(Math.abs(mid.x - (full[0].x + 1)) < 0.01, `Expected interpolated x, got ${mid.x}`);
}

// ---------------------------------------------------------------------------
// 3. Live Socket.IO Integration Tests: Shared NPCs, Doors, Seats, Recovery
// ---------------------------------------------------------------------------
async function runIntegrationTests() {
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

  const clientA = ioClient(url, { autoConnect: false, transports: ['websocket'] });
  const clientB = ioClient(url, { autoConnect: false, transports: ['websocket'] });
  const clientC = ioClient(url, { autoConnect: false, transports: ['websocket'] });
  const clientOtherRoom = ioClient(url, { autoConnect: false, transports: ['websocket'] });

  try {
    await Promise.all([
      new Promise<void>((r) => { clientA.once('connect', r); clientA.connect(); }),
      new Promise<void>((r) => { clientB.once('connect', r); clientB.connect(); }),
      new Promise<void>((r) => { clientC.once('connect', r); clientC.connect(); }),
      new Promise<void>((r) => { clientOtherRoom.once('connect', r); clientOtherRoom.connect(); }),
    ]);

    // A creates Room 1
    const joinAPromise = waitForEvent<RoomJoinedPayload>(clientA, SERVER_EVENTS.ROOM_JOINED);
    clientA.emit(CLIENT_EVENTS.ROOM_CREATE, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      displayName: 'HostOne',
      appearance: TEST_APPEARANCE,
    });
    const joinA = await joinAPromise;
    assert.equal(joinA.npcs.length, CAMPUS_NPCS.length, 'Creator receives all live NPCs immediately');
    assert.equal(
      Object.keys(joinA.seats).length,
      Object.keys(SHARED_SEATS).length,
      'Creator receives all shared seats'
    );

    // Other client creates isolated Room 2
    const joinOtherPromise = waitForEvent<RoomJoinedPayload>(clientOtherRoom, SERVER_EVENTS.ROOM_JOINED);
    clientOtherRoom.emit(CLIENT_EVENTS.ROOM_CREATE, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      displayName: 'IsolatedPlayer',
      appearance: TEST_APPEARANCE,
    });
    const joinOther = await joinOtherPromise;
    assert.notEqual(joinOther.roomId, joinA.roomId);

    // B joins Room 1
    const joinBPromise = waitForEvent<RoomJoinedPayload>(clientB, SERVER_EVENTS.ROOM_JOINED);
    clientB.emit(CLIENT_EVENTS.ROOM_JOIN, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      inviteCode: joinA.inviteCode,
      displayName: 'FriendTwo',
      appearance: TEST_APPEARANCE,
    });
    const joinB = await joinBPromise;
    assert.equal(joinB.npcs.length, CAMPUS_NPCS.length);

    // Verify 10 Hz NPC snapshot deltas + full sync frames + serverNpcSimMs arrive
    let sawNpcDelta = false;
    let sawNpcFullSync = false;
    let seqA = 1;
    let seqB = 1;
    const snapCollector = (snap: WorldSnapshotPayload) => {
      if (snap.npcs && snap.npcs.length > 0) sawNpcDelta = true;
      if (snap.npcFullSync) sawNpcFullSync = true;
    };
    clientB.on(SERVER_EVENTS.WORLD_SNAPSHOT, snapCollector);

    // Move A and B smoothly within anti-cheat bounds to Plaza Bench [-18, 1.5, 52]
    const benchStandPos: [number, number, number] = [-18, 1.5, 52];
    [seqA, seqB] = await Promise.all([
      walkClientTo(clientA, seqA, joinA.spawnPos, benchStandPos),
      walkClientTo(clientB, seqB, joinB.spawnPos, benchStandPos),
    ]);
    // Wait up to 1.4s for full sync cycle (runs every 12 NPC ticks = ~1.2s)
    const waitStart = Date.now();
    while ((!sawNpcDelta || !sawNpcFullSync) && Date.now() - waitStart < 1500) {
      await sleep(60);
    }
    clientB.off(SERVER_EVENTS.WORLD_SNAPSHOT, snapCollector);
    assert(sawNpcDelta, 'Client must receive server NPC snapshot updates');
    assert(sawNpcFullSync, 'Client must receive periodic full NPC sync frames');

    // Invalid interactable IDs & too-far checks
    const invalidSeatErrP = waitForEvent<MultiplayerErrorPayload>(clientA, SERVER_EVENTS.ROOM_ERROR);
    clientA.emit(CLIENT_EVENTS.WORLD_SIT_REQUEST, { seatId: 'nonexistent_bench' });
    const invalidSeatErr = await invalidSeatErrP;
    assert.equal(invalidSeatErr.code, 'INVALID_INTERACTABLE');

    const farDoorErrP = waitForEvent<MultiplayerErrorPayload>(clientA, SERVER_EVENTS.ROOM_ERROR);
    // Player A is at [-18, 1.5, 52], admin_main_door is at [0, 1.2, 44.6] (> 4.8m away)
    clientA.emit(CLIENT_EVENTS.WORLD_TOGGLE_DOOR, { doorId: 'admin_main_door' });
    const farDoorErr = await farDoorErrP;
    assert.equal(farDoorErr.code, 'TOO_FAR');

    // Exclusive seat occupancy: A sits on plaza_bench -> B must be blocked with SEAT_OCCUPIED
    const ackSitAP = waitForEvent<WorldInteractionAckPayload>(clientA, SERVER_EVENTS.WORLD_INTERACTION_ACK);
    clientA.emit(CLIENT_EVENTS.WORLD_SIT_REQUEST, { seatId: 'plaza_bench' });
    const ackSitA = await ackSitAP;
    assert.equal(ackSitA.ok, true);
    assert.equal(ackSitA.targetId, 'plaza_bench');

    const occupiedErrP = waitForEvent<MultiplayerErrorPayload>(clientB, SERVER_EVENTS.ROOM_ERROR);
    clientB.emit(CLIENT_EVENTS.WORLD_SIT_REQUEST, { seatId: 'plaza_bench' });
    const occupiedErr = await occupiedErrP;
    assert.equal(occupiedErr.code, 'SEAT_OCCUPIED');

    // Verify B's snapshot sees plaza_bench occupied by A, while Isolated Room 2 still sees null
    let snapBWhileSeated = await waitForEvent<WorldSnapshotPayload>(clientB, SERVER_EVENTS.WORLD_SNAPSHOT);
    for (let i = 0; i < 40 && !snapBWhileSeated.seats; i++) {
      snapBWhileSeated = await waitForEvent<WorldSnapshotPayload>(clientB, SERVER_EVENTS.WORLD_SNAPSHOT);
    }
    assert.equal(snapBWhileSeated.seats?.plaza_bench, joinA.playerId);
    const snapOther = await waitForEvent<WorldSnapshotPayload>(clientOtherRoom, SERVER_EVENTS.WORLD_SNAPSHOT);
    if (snapOther.seats) {
      assert.equal(snapOther.seats.plaza_bench, null, 'Isolated room seats must stay untouched');
    }

    // Move A & B to Admin Main Door [0, 1.5, 45.5] -> first A stands up via disconnect/stand
    // Wait: test disconnect cleanup directly for A while seated? First test explicit stand + door,
    // then test disconnect auto-release!
    const ackStandAP = waitForEvent<WorldInteractionAckPayload>(clientA, SERVER_EVENTS.WORLD_INTERACTION_ACK);
    clientA.emit(CLIENT_EVENTS.WORLD_STAND_REQUEST, {});
    const ackStandA = await ackStandAP;
    assert.equal(ackStandA.kind, 'stand');
    assert.equal(ackStandA.ok, true);

    // Now B sits on plaza_bench -> succeeds!
    const ackSitBP = waitForEvent<WorldInteractionAckPayload>(clientB, SERVER_EVENTS.WORLD_INTERACTION_ACK);
    clientB.emit(CLIENT_EVENTS.WORLD_SIT_REQUEST, { seatId: 'plaza_bench' });
    const ackSitB = await ackSitBP;
    assert.equal(ackSitB.ok, true);

    // B disconnects while seated -> server immediately releases plaza_bench so A can sit
    clientB.disconnect();
    await sleep(120);
    const ackSitAAfterBLeaveP = waitForEvent<WorldInteractionAckPayload>(
      clientA,
      SERVER_EVENTS.WORLD_INTERACTION_ACK
    );
    clientA.emit(CLIENT_EVENTS.WORLD_SIT_REQUEST, { seatId: 'plaza_bench' });
    const ackSitAAfterBLeave = await ackSitAAfterBLeaveP;
    assert.equal(ackSitAAfterBLeave.ok, true, 'Seat must be released when occupant disconnects');
    clientA.emit(CLIENT_EVENTS.WORLD_STAND_REQUEST, {});
    await waitForEvent<WorldInteractionAckPayload>(clientA, SERVER_EVENTS.WORLD_INTERACTION_ACK);

    // Reconnect B cleanly -> receives live doors/seats/npcs via ROOM_JOINED
    await new Promise<void>((r) => { clientB.once('connect', r); clientB.connect(); });
    const reconnectBP = waitForEvent<RoomJoinedPayload>(clientB, SERVER_EVENTS.ROOM_JOINED);
    clientB.emit(CLIENT_EVENTS.ROOM_RECONNECT, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      roomId: joinB.roomId,
      playerId: joinB.playerId,
      reconnectToken: joinB.reconnectToken,
    });
    const reconnectedB = await reconnectBP;
    assert.equal(reconnectedB.npcs.length, CAMPUS_NPCS.length);
    assert.equal(reconnectedB.seats.plaza_bench, null);

    // Move A smoothly to admin_main_door and open it -> C late joins and sees door open!
    const doorPos = SHARED_DOORS.admin_main_door.position;
    const nearDoorPos: [number, number, number] = [doorPos[0], 1.5, doorPos[2] + 1.0];
    seqA = await walkClientTo(clientA, seqA, [...SHARED_SEATS.plaza_bench.seatPos], nearDoorPos);
    await sleep(60);
    const doorAckP = waitForEvent<WorldInteractionAckPayload>(clientA, SERVER_EVENTS.WORLD_INTERACTION_ACK);
    clientA.emit(CLIENT_EVENTS.WORLD_TOGGLE_DOOR, { doorId: 'admin_main_door' });
    const doorAck = await doorAckP;
    assert.equal(doorAck.kind, 'door');
    assert.equal(doorAck.doorOpen, true);

    const lateJoinCP = waitForEvent<RoomJoinedPayload>(clientC, SERVER_EVENTS.ROOM_JOINED);
    clientC.emit(CLIENT_EVENTS.ROOM_JOIN, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      inviteCode: joinA.inviteCode,
      displayName: 'LateJoiner',
      appearance: TEST_APPEARANCE,
    });
    const lateJoinC = await lateJoinCP;
    assert.equal(lateJoinC.doors.admin_main_door, true, 'Late joiner receives current open door state');
    assert.equal(lateJoinC.npcs.length, CAMPUS_NPCS.length);

    // NPC interaction distance validation & dialogue payload
    const firstNpc = lateJoinC.npcs[0];
    let seqC = await walkClientTo(clientC, 1, lateJoinC.spawnPos, [firstNpc.x, 1.5, firstNpc.z + 20]);
    await sleep(50);
    const npcFarErrP = waitForEvent<MultiplayerErrorPayload>(clientC, SERVER_EVENTS.ROOM_ERROR);
    clientC.emit(CLIENT_EVENTS.WORLD_NPC_INTERACT, { npcId: firstNpc.id });
    assert.equal((await npcFarErrP).code, 'TOO_FAR');

    seqC = await walkClientTo(clientC, seqC, [firstNpc.x, 1.5, firstNpc.z + 20], [firstNpc.x, 1.5, firstNpc.z + 1.2]);
    await sleep(50);
    const npcDlgP = waitForEvent<WorldNpcDialoguePayload>(clientC, SERVER_EVENTS.WORLD_NPC_DIALOGUE);
    clientC.emit(CLIENT_EVENTS.WORLD_NPC_INTERACT, { npcId: firstNpc.id });
    const npcDlg = await npcDlgP;
    assert.equal(npcDlg.npcId, firstNpc.id);
    assert(npcDlg.name.length > 0 && npcDlg.greeting.length > 0);

    // Pause isolation: Player A pauses -> server clock & NPC sim continue smoothly
    clientA.emit(CLIENT_EVENTS.PLAYER_UPDATE, makeInput(seqA++, nearDoorPos, { isPaused: true }));
    const snap1 = await waitForEvent<WorldSnapshotPayload>(clientC, SERVER_EVENTS.WORLD_SNAPSHOT);
    await sleep(350);
    const snap2 = await waitForEvent<WorldSnapshotPayload>(clientC, SERVER_EVENTS.WORLD_SNAPSHOT);
    assert(snap2.simMinutes > snap1.simMinutes, 'Campus clock continues advancing when one player pauses');

    // Resetting multiplayer store cleanly restores single-player isolation
    useMultiplayerStore.getState().setJoinedSession({
      roomId: joinA.roomId,
      inviteCode: joinA.inviteCode,
      hostPlayerId: joinA.hostPlayerId,
      localPlayerId: joinA.playerId,
      participants: joinA.participants,
    });
    useMultiplayerStore.getState().resetToSolo();
    assert.equal(useMultiplayerStore.getState().mode, 'solo');
    assert.equal(useMultiplayerStore.getState().npcBufferSize, 0);

    console.log('multiplayer_m2 tests passed');
  } finally {
    clientA.disconnect();
    clientB.disconnect();
    clientC.disconnect();
    clientOtherRoom.disconnect();
    await srv.stop();
  }
}

await runIntegrationTests();
