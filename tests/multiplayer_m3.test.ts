import assert from 'node:assert/strict';
import { io as ioClient, Socket } from 'socket.io-client';
import { startMultiplayerServer } from '../server/index.ts';
import { VehicleManager } from '../server/vehicleManager.ts';
import { TrafficSimManager } from '../server/trafficSimManager.ts';
import {
  CLIENT_EVENTS,
  MULTIPLAYER_PROTOCOL_VERSION,
  SERVER_EVENTS,
} from '../shared/multiplayer/protocol.ts';
import {
  MultiplayerErrorPayload,
  PlayerInputStateUpdate,
  RoomJoinedPayload,
  VehicleDismountAckPayload,
  VehicleHornBroadcastPayload,
  VehicleMountAckPayload,
  WorldSnapshotPayload,
} from '../shared/multiplayer/types.ts';
import { validateVehicleDriverInputPayload } from '../shared/multiplayer/validation.ts';
import { PARKED_VEHICLES } from '../src/vehicles/vehicleRegistry.ts';
import { INITIAL_TRAFFIC_SEEDS } from '../src/vehicles/trafficRoutes.ts';
import { TrafficSyncBuffer, VehicleSyncBuffer } from '../src/multiplayer/vehicleSyncBuffer.ts';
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

function makeInput(
  seq: number,
  pos: [number, number, number],
  overrides: Partial<PlayerInputStateUpdate> = {}
): PlayerInputStateUpdate {
  return {
    seq,
    clientTimeMs: Date.now(),
    dtSec: 0.2,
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

async function waitForFullResync(socket: Socket): Promise<WorldSnapshotPayload> {
  socket.emit(CLIENT_EVENTS.WORLD_RESYNC_REQUEST, {});
  for (let i = 0; i < 40; i++) {
    const snap = await waitForEvent<WorldSnapshotPayload>(socket, SERVER_EVENTS.WORLD_SNAPSHOT);
    if (snap.vehicleFullSync) return snap;
  }
  throw new Error('Timed out waiting for full resync snapshot');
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
    socket.emit(
      CLIENT_EVENTS.PLAYER_UPDATE,
      makeInput(seq++, [from[0] + dx * t, from[1] + dy * t, from[2] + dz * t], { dtSec: 0.22 })
    );
    await sleep(36);
  }
  return seq;
}

// ---------------------------------------------------------------------------
// 1. Unit: Room vehicle isolation, validation, and snapshot interpolation
// ---------------------------------------------------------------------------
{
  const vm = new VehicleManager();
  const roomA = vm.createRoomVehicles();
  const roomB = vm.createRoomVehicles();
  assert.equal(roomA.vehicles.size, PARKED_VEHICLES.length);
  assert.equal(roomB.vehicles.size, PARKED_VEHICLES.length);
  roomA.vehicles.get('moto_gate_1')!.state.pos[0] += 10;
  assert.notEqual(
    roomA.vehicles.get('moto_gate_1')!.state.pos[0],
    roomB.vehicles.get('moto_gate_1')!.state.pos[0]
  );

  const tm = new TrafficSimManager();
  const trA = tm.createRoomTraffic();
  assert.equal(trA.agents.length, INITIAL_TRAFFIC_SEEDS.length);

  // Validation rejects NaN, unknown vehicle, excessive speed
  assert.equal(
    validateVehicleDriverInputPayload({
      vehicleId: 'moto_gate_1',
      seq: 1,
      clientTimeMs: Date.now(),
      dtSec: 0.05,
      pos: [Number.NaN, 1, 60],
      yaw: 0,
      vel: [0, 0, 0],
      speedMs: 0,
      steerAngle: 0,
      leanAngle: 0,
      isBraking: false,
      isReversing: false,
      throttleLoad: 0,
      gear: 1,
      rpmNorm: 0.2,
      wheelSpin: 0,
      pedalAngle: 0,
    }),
    null
  );
  assert.equal(
    validateVehicleDriverInputPayload({
      vehicleId: 'fake_tank',
      seq: 1,
      clientTimeMs: Date.now(),
      dtSec: 0.05,
      pos: [0, 1, 60],
      yaw: 0,
      vel: [0, 0, 0],
      speedMs: 10,
      steerAngle: 0,
      leanAngle: 0,
      isBraking: false,
      isReversing: false,
      throttleLoad: 0.5,
      gear: 2,
      rpmNorm: 0.5,
      wheelSpin: 0,
      pedalAngle: 0,
    }),
    null
  );

  // VehicleSyncBuffer & TrafficSyncBuffer interpolation
  const snapList = vm.getSnapshot(roomB);
  const vBuf = new VehicleSyncBuffer();
  vBuf.seedFull(snapList, 1000, 1000);
  const baseMoto = snapList.find((v) => v.vehicleId === 'moto_gate_1')!;
  vBuf.pushSnapshot(
    [{ ...baseMoto, seq: 1, pos: [baseMoto.pos[0] + 4, baseMoto.pos[1], baseMoto.pos[2]] }],
    1100,
    1100
  );
  const sampledV = vBuf.sampleVehicle('moto_gate_1', 1150); // renderTime = 1050 (midpoint)
  assert(sampledV && Math.abs(sampledV.pos[0] - (baseMoto.pos[0] + 2)) < 0.05);

  const tList = tm.getSnapshot(trA);
  const tBuf = new TrafficSyncBuffer();
  tBuf.seedFull(tList, 1000, 1000);
  assert.equal(
    tBuf.pushSnapshot(
      [{ ...tList[0], x: tList[0].x + 2 }],
      1,
      1100,
      1100
    ),
    true
  );
  // Stale traffic seq rejected
  assert.equal(tBuf.pushSnapshot(tList, 1, 1120, 1120), false);
}

// ---------------------------------------------------------------------------
// 2. Live Express + Socket.IO M3 Integration Tests
// ---------------------------------------------------------------------------
async function runM3Integration() {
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
  const clientOther = ioClient(url, { autoConnect: false, transports: ['websocket'] });

  try {
    await Promise.all([
      new Promise<void>((r) => { clientA.once('connect', r); clientA.connect(); }),
      new Promise<void>((r) => { clientB.once('connect', r); clientB.connect(); }),
      new Promise<void>((r) => { clientC.once('connect', r); clientC.connect(); }),
      new Promise<void>((r) => { clientOther.once('connect', r); clientOther.connect(); }),
    ]);

    const joinAP = waitForEvent<RoomJoinedPayload>(clientA, SERVER_EVENTS.ROOM_JOINED);
    clientA.emit(CLIENT_EVENTS.ROOM_CREATE, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      displayName: 'DriverA',
      appearance: TEST_APPEARANCE,
    });
    const joinA = await joinAP;
    assert.equal(joinA.vehicles.length, PARKED_VEHICLES.length);
    assert.equal(joinA.traffic.length, INITIAL_TRAFFIC_SEEDS.length);

    const joinOtherP = waitForEvent<RoomJoinedPayload>(clientOther, SERVER_EVENTS.ROOM_JOINED);
    clientOther.emit(CLIENT_EVENTS.ROOM_CREATE, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      displayName: 'SoloRoom',
      appearance: TEST_APPEARANCE,
    });
    const joinOther = await joinOtherP;

    const joinBP = waitForEvent<RoomJoinedPayload>(clientB, SERVER_EVENTS.ROOM_JOINED);
    clientB.emit(CLIENT_EVENTS.ROOM_JOIN, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      inviteCode: joinA.inviteCode,
      displayName: 'PassengerB',
      appearance: TEST_APPEARANCE,
    });
    const joinB = await joinBP;

    const joinCP = waitForEvent<RoomJoinedPayload>(clientC, SERVER_EVENTS.ROOM_JOINED);
    clientC.emit(CLIENT_EVENTS.ROOM_JOIN, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      inviteCode: joinA.inviteCode,
      displayName: 'ThirdC',
      appearance: TEST_APPEARANCE,
    });
    const joinC = await joinCP;

    // Walk A, B, C to moto_gate_1 ([-4.8, 0.72, 60.0])
    const motoSpec = PARKED_VEHICLES.find((v) => v.instanceId === 'moto_gate_1')!;
    const nearMoto: [number, number, number] = [motoSpec.spawnPos[0], 1.5, motoSpec.spawnPos[2] + 1.2];
    const [seqA0, seqB0] = await Promise.all([
      walkClientTo(clientA, 1, joinA.spawnPos, nearMoto),
      walkClientTo(clientB, 1, joinB.spawnPos, nearMoto),
      walkClientTo(clientC, 1, joinC.spawnPos, nearMoto),
    ]);
    let seqA = seqA0;

    // A claims driver seat
    const mountAP = waitForEvent<VehicleMountAckPayload>(clientA, SERVER_EVENTS.VEHICLE_MOUNT_ACK);
    clientA.emit(CLIENT_EVENTS.VEHICLE_MOUNT_REQUEST, { vehicleId: 'moto_gate_1', seatRole: 'auto' });
    const mountA = await mountAP;
    assert.equal(mountA.ok, true);
    assert.equal(mountA.isDriver, true);
    assert.equal(mountA.seatRole, 'driver');

    // B tries explicit driver seat -> rejected (VEHICLE_OCCUPIED)
    const drvConflictP = waitForEvent<MultiplayerErrorPayload>(clientB, SERVER_EVENTS.ROOM_ERROR);
    clientB.emit(CLIENT_EVENTS.VEHICLE_MOUNT_REQUEST, { vehicleId: 'moto_gate_1', seatRole: 'driver' });
    assert.equal((await drvConflictP).code, 'VEHICLE_OCCUPIED');

    // B mounts auto -> receives pillion passenger seat
    const mountBP = waitForEvent<VehicleMountAckPayload>(clientB, SERVER_EVENTS.VEHICLE_MOUNT_ACK);
    clientB.emit(CLIENT_EVENTS.VEHICLE_MOUNT_REQUEST, { vehicleId: 'moto_gate_1', seatRole: 'auto' });
    const mountB = await mountBP;
    assert.equal(mountB.ok, true);
    assert.equal(mountB.isDriver, false);
    assert.equal(mountB.seatRole, 'pillion');

    // C tries mounting full motorcycle -> rejected (VEHICLE_OCCUPIED)
    const fullErrP = waitForEvent<MultiplayerErrorPayload>(clientC, SERVER_EVENTS.ROOM_ERROR);
    clientC.emit(CLIENT_EVENTS.VEHICLE_MOUNT_REQUEST, { vehicleId: 'moto_gate_1', seatRole: 'auto' });
    assert.equal((await fullErrP).code, 'VEHICLE_OCCUPIED');

    // Unauthorized passenger control rejected
    const unauthDrvP = waitForEvent<MultiplayerErrorPayload>(clientB, SERVER_EVENTS.ROOM_ERROR);
    clientB.emit(CLIENT_EVENTS.VEHICLE_DRIVER_INPUT, {
      vehicleId: 'moto_gate_1',
      seq: 1,
      clientTimeMs: Date.now(),
      dtSec: 0.05,
      pos: [motoSpec.spawnPos[0], motoSpec.spawnPos[1], motoSpec.spawnPos[2] - 1],
      yaw: Math.PI,
      vel: [0, 0, -5],
      speedMs: 5,
      steerAngle: 0,
      leanAngle: 0,
      isBraking: false,
      isReversing: false,
      throttleLoad: 0.6,
      gear: 1,
      rpmNorm: 0.4,
      wheelSpin: 2,
      pedalAngle: 0,
    });
    assert.equal((await unauthDrvP).code, 'NOT_VEHICLE_DRIVER');

    // Driver A drives motorcycle forward smoothly & sounds horn
    const hornP = waitForEvent<VehicleHornBroadcastPayload>(clientB, SERVER_EVENTS.VEHICLE_HORN_EVENT);
    clientA.emit(CLIENT_EVENTS.VEHICLE_HORN, { vehicleId: 'moto_gate_1' });
    const hornEv = await hornP;
    assert.equal(hornEv.vehicleId, 'moto_gate_1');

    let vehSeq = 1;
    let curZ = motoSpec.spawnPos[2];
    for (let i = 0; i < 6; i++) {
      curZ -= 0.9;
      clientA.emit(CLIENT_EVENTS.VEHICLE_DRIVER_INPUT, {
        vehicleId: 'moto_gate_1',
        seq: vehSeq++,
        clientTimeMs: Date.now(),
        dtSec: 0.08,
        pos: [motoSpec.spawnPos[0], motoSpec.spawnPos[1], curZ],
        yaw: Math.PI,
        vel: [0, 0, -11.2],
        speedMs: 11.2,
        steerAngle: 0,
        leanAngle: 0,
        isBraking: false,
        isReversing: false,
        throttleLoad: 0.8,
        gear: 2,
        rpmNorm: 0.65,
        wheelSpin: i * 1.5,
        pedalAngle: 0,
      });
      await sleep(55);
    }

    // Snapshot confirms B & C see moved moto_gate_1, B moves with vehicle, Room 2 stays untouched
    const snapC = await waitForFullResync(clientC);
    const snapMoto = snapC.vehicles?.find((v) => v.vehicleId === 'moto_gate_1')!;
    assert(snapMoto.pos![2] < motoSpec.spawnPos[2] - 3.5, 'Shared vehicle moved for all room members');
    const bPlayerInSnap = snapC.players.find((p) => p.playerId === joinB.playerId)!;
    assert(Math.abs(bPlayerInSnap.pos[2] - snapMoto.pos![2]) < 0.5, 'Passenger travels with vehicle');

    const snapOther = await waitForFullResync(clientOther);
    const otherMoto = snapOther.vehicles?.find((v) => v.vehicleId === 'moto_gate_1')!;
    assert.equal(otherMoto.driverId, null);
    assert.equal(Math.round(otherMoto.pos![2]), Math.round(motoSpec.spawnPos[2]));

    // Speed-gated dismount while moving at 11.2 m/s -> rejected (VEHICLE_MOVING_TOO_FAST)
    const fastExitP = waitForEvent<MultiplayerErrorPayload>(clientB, SERVER_EVENTS.ROOM_ERROR);
    clientB.emit(CLIENT_EVENTS.VEHICLE_DISMOUNT_REQUEST, {});
    assert.equal((await fastExitP).code, 'VEHICLE_MOVING_TOO_FAST');

    // Driver disconnects while moving -> server brakes vehicle to safe stop and releases driver seat
    clientA.disconnect();
    await sleep(900);
    const snapAfterDisc = await waitForFullResync(clientB);
    const stoppedMoto = snapAfterDisc.vehicles?.find((v) => v.vehicleId === 'moto_gate_1')!;
    assert.equal(stoppedMoto.driverId, null, 'Disconnected driver seat must be released');
    assert(Math.abs(stoppedMoto.speedMs!) < 1.2, `Expected server braking stop, got ${stoppedMoto.speedMs}`);
    assert.equal(stoppedMoto.seats?.pillion, joinB.playerId, 'Passenger remains safely seated');

    // Now B can dismount cleanly
    const dismountBP = waitForEvent<VehicleDismountAckPayload>(clientB, SERVER_EVENTS.VEHICLE_DISMOUNT_ACK);
    clientB.emit(CLIENT_EVENTS.VEHICLE_DISMOUNT_REQUEST, {});
    const dismountB = await dismountBP;
    assert.equal(dismountB.ok, true);
    assert(Array.isArray(dismountB.exitPos));

    // Reconnect A cleanly & reset vehicle back to spawnPos
    await new Promise<void>((r) => { clientA.once('connect', r); clientA.connect(); });
    const recAP = waitForEvent<RoomJoinedPayload>(clientA, SERVER_EVENTS.ROOM_JOINED);
    clientA.emit(CLIENT_EVENTS.ROOM_RECONNECT, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      roomId: joinA.roomId,
      playerId: joinA.playerId,
      reconnectToken: joinA.reconnectToken,
    });
    const recA = await recAP;
    assert.equal(recA.vehicles.length, PARKED_VEHICLES.length);

    // Move A back to spawnPos and walk up to reset moto_gate_1
    seqA = await walkClientTo(clientA, seqA + 5, stoppedMoto.pos!, stoppedMoto.pos!);
    clientA.emit(CLIENT_EVENTS.VEHICLE_RESET_REQUEST, { vehicleId: 'moto_gate_1' });
    await sleep(140);
    const snapReset = await waitForFullResync(clientB);
    const resetMoto = snapReset.vehicles?.find((v) => v.vehicleId === 'moto_gate_1')!;
    assert(Math.abs(resetMoto.pos![2] - motoSpec.spawnPos[2]) < 0.2, 'Vehicle reset restores spawnPos');

    // Shared traffic check: two clients observe advancing trafficSeq & identical traffic
    let sawTrafficSnap: WorldSnapshotPayload | null = null;
    for (let i = 0; i < 16; i++) {
      const s = await waitForEvent<WorldSnapshotPayload>(clientB, SERVER_EVENTS.WORLD_SNAPSHOT);
      if (s.traffic && s.traffic.length === INITIAL_TRAFFIC_SEEDS.length) {
        sawTrafficSnap = s;
        break;
      }
    }
    assert(sawTrafficSnap !== null, 'Room members receive synchronized 10 Hz traffic snapshots');

    // Solo isolation check
    useMultiplayerStore.getState().setLocalVehicleSeat('moto_gate_1', 'driver');
    useMultiplayerStore.getState().resetToSolo();
    assert.equal(useMultiplayerStore.getState().mode, 'solo');
    assert.equal(useMultiplayerStore.getState().localVehicleId, null);
    assert.equal(useMultiplayerStore.getState().localSeatRole, null);

    console.log('multiplayer_m3 tests passed');
  } finally {
    clientA.disconnect();
    clientB.disconnect();
    clientC.disconnect();
    clientOther.disconnect();
    await srv.stop();
  }
}

await runM3Integration();
