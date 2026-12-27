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
  PlayerInputStateUpdate,
  RoomJoinedPayload,
  VehicleMountAckPayload,
  WorldSnapshotPayload,
} from '../shared/multiplayer/types.ts';
import { PARKED_VEHICLES } from '../src/vehicles/vehicleRegistry.ts';
import { INITIAL_TRAFFIC_SEEDS } from '../src/vehicles/trafficRoutes.ts';
import { TrafficSyncBuffer, VehicleSyncBuffer } from '../src/multiplayer/vehicleSyncBuffer.ts';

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

function makeInput(seq: number, pos: [number, number, number]): PlayerInputStateUpdate {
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

// ---------------------------------------------------------------------------
// 1. Unit: Dirty-state tracking, stationary suppression, delta & baseline recovery
// ---------------------------------------------------------------------------
{
  const vm = new VehicleManager();
  const roomVeh = vm.createRoomVehicles();

  // First collection establishes baseline
  const initialFull = vm.collectDeltaSnapshot(roomVeh, true);
  assert.equal(initialFull.length, PARKED_VEHICLES.length);

  // Subsequent collection with all vehicles parked & unchanged must emit 0 records
  const idleDelta = vm.collectDeltaSnapshot(roomVeh, false);
  assert.equal(idleDelta.length, 0, 'Unchanged parked vehicles must emit 0 delta records');

  // Mutate single vehicle position -> only 1 partial delta emitted, with zero static strings
  const moto = roomVeh.vehicles.get('moto_gate_1')!;
  moto.state.pos[2] -= 1.25;
  moto.state.speedMs = 6.5;
  moto.state.seq += 1;
  moto.dirty = true;

  const activeDelta = vm.collectDeltaSnapshot(roomVeh, false);
  assert.equal(activeDelta.length, 1);
  assert.equal(activeDelta[0].vehicleId, 'moto_gate_1');
  assert.equal((activeDelta[0] as unknown as Record<string, unknown>).label, undefined);
  assert.equal((activeDelta[0] as unknown as Record<string, unknown>).assetId, undefined);
  assert.equal(activeDelta[0].yaw, undefined, 'Unchanged yaw must be omitted from delta');
  assert(activeDelta[0].pos !== undefined);
  assert(activeDelta[0].speedMs === 6.5);

  // Interest management: distant (> 130m) vehicle suppressed on non-distant tick, kept on distant tick
  const farPlayerPos: [number, number, number] = [250, 2, -200];
  const filteredSkip = vm.filterForPlayer(activeDelta, roomVeh, farPlayerPos, null, false, false);
  assert.equal(filteredSkip.length, 0, 'Distant active vehicle throttled on high-rate tick');
  const filteredKeep = vm.filterForPlayer(activeDelta, roomVeh, farPlayerPos, null, true, false);
  assert.equal(filteredKeep.length, 1, 'Distant active vehicle included on 4 Hz tick');
  const filteredOwn = vm.filterForPlayer(activeDelta, roomVeh, farPlayerPos, 'moto_gate_1', false, false);
  assert.equal(filteredOwn.length, 1, 'Player own vehicle always prioritized');

  // Client VehicleSyncBuffer: delta merge, stale rejection, and missed-baseline resync flag
  const vBuf = new VehicleSyncBuffer();
  vBuf.seedFull(vm.getSnapshot(roomVeh), 1000, 1000);
  const okRes = vBuf.applyDelta({
    deltas: [{ vehicleId: 'moto_gate_1', seq: 2, pos: [-4.8, 0.72, 57.5] }],
    vehicleBaseSeq: 0,
    vehicleSeq: 1,
    serverTimeMs: 1050,
    localNowMs: 1050,
  });
  assert.equal(okRes.applied, true);
  assert.equal(okRes.needsResync, false);
  assert.equal(vBuf.getLatestState('moto_gate_1')?.label, moto.state.label, 'Static metadata preserved');

  // Stale stream seq rejected
  const staleRes = vBuf.applyDelta({
    deltas: [{ vehicleId: 'moto_gate_1', seq: 2, pos: [-4.8, 0.72, 99.0] }],
    vehicleBaseSeq: 0,
    vehicleSeq: 1,
    serverTimeMs: 1080,
    localNowMs: 1080,
  });
  assert.equal(staleRes.applied, false);

  // Gap in vehicleBaseSeq (> lastStreamSeq 1) triggers needsResync
  const gapRes = vBuf.applyDelta({
    deltas: [{ vehicleId: 'moto_gate_1', seq: 5, pos: [-4.8, 0.72, 50.0] }],
    vehicleBaseSeq: 3,
    vehicleSeq: 4,
    serverTimeMs: 1200,
    localNowMs: 1200,
  });
  assert.equal(gapRes.applied, false);
  assert.equal(gapRes.needsResync, true);

  // TrafficSimManager delta omits static strings and TrafficSyncBuffer detects gaps
  const tm = new TrafficSimManager();
  const roomTrf = tm.createRoomTraffic();
  const trfFull = tm.collectDeltaSnapshot(roomTrf, true);
  assert.equal(trfFull.length, INITIAL_TRAFFIC_SEEDS.length);
  assert.equal((trfFull[0] as unknown as Record<string, unknown>).assetId, undefined);
  assert.equal((trfFull[0] as unknown as Record<string, unknown>).routeId, undefined);

  const tBuf = new TrafficSyncBuffer();
  tBuf.seedFull(tm.getSnapshot(roomTrf), 1000, 1000);
  const trfGap = tBuf.applyDelta({
    deltas: [{ id: trfFull[0].id, x: 10 }],
    trafficBaseSeq: 2,
    trafficSeq: 3,
    serverTimeMs: 1200,
    localNowMs: 1200,
  });
  assert.equal(trfGap.needsResync, true);
}

// ---------------------------------------------------------------------------
// 2. Live Socket.IO Integration: WORLD_RESYNC_REQUEST, Stationary Suppression & Jitter
// ---------------------------------------------------------------------------
async function runM31Integration() {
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

  try {
    await Promise.all([
      new Promise<void>((r) => { clientA.once('connect', r); clientA.connect(); }),
      new Promise<void>((r) => { clientB.once('connect', r); clientB.connect(); }),
    ]);

    const joinAP = waitForEvent<RoomJoinedPayload>(clientA, SERVER_EVENTS.ROOM_JOINED);
    clientA.emit(CLIENT_EVENTS.ROOM_CREATE, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      displayName: 'OptA',
      appearance: TEST_APPEARANCE,
    });
    const joinA = await joinAP;

    const joinBP = waitForEvent<RoomJoinedPayload>(clientB, SERVER_EVENTS.ROOM_JOINED);
    clientB.emit(CLIENT_EVENTS.ROOM_JOIN, {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      inviteCode: joinA.inviteCode,
      displayName: 'OptB',
      appearance: TEST_APPEARANCE,
    });
    await joinBP;

    // Stationary vehicles: normal delta ticks omit vehicles, doors, and seats
    let emptyVehicleTicks = 0;
    let emptyDoorSeatTicks = 0;
    const obs = (snap: WorldSnapshotPayload) => {
      if (!snap.vehicleFullSync && snap.vehicles === undefined) emptyVehicleTicks += 1;
      if (snap.doors === undefined && snap.seats === undefined) emptyDoorSeatTicks += 1;
    };
    clientB.on(SERVER_EVENTS.WORLD_SNAPSHOT, obs);
    await sleep(600);
    clientB.off(SERVER_EVENTS.WORLD_SNAPSHOT, obs);
    assert(emptyVehicleTicks >= 4, `Expected stationary vehicle suppression, saw ${emptyVehicleTicks}`);
    assert(emptyDoorSeatTicks >= 4, `Expected dirty-only door/seat suppression, saw ${emptyDoorSeatTicks}`);

    // Explicit WORLD_RESYNC_REQUEST delivers immediate full baseline
    clientB.emit(CLIENT_EVENTS.WORLD_RESYNC_REQUEST, {});
    let resyncSnap = await waitForEvent<WorldSnapshotPayload>(clientB, SERVER_EVENTS.WORLD_SNAPSHOT);
    for (let i = 0; i < 40 && !resyncSnap.vehicleFullSync; i++) {
      resyncSnap = await waitForEvent<WorldSnapshotPayload>(clientB, SERVER_EVENTS.WORLD_SNAPSHOT);
    }
    assert.equal(resyncSnap.vehicleFullSync, true);
    assert.equal(resyncSnap.vehicles?.length, PARKED_VEHICLES.length);
    assert.equal(resyncSnap.trafficFullSync, true);
    assert.equal(resyncSnap.traffic?.length, INITIAL_TRAFFIC_SEEDS.length);
    assert(resyncSnap.doors !== undefined && resyncSnap.seats !== undefined);

    // Simulated 90-170ms WebSocket latency + jitter (FIFO-ordered) on driver stream -> client B buffer interpolates smoothly
    const vBufB = new VehicleSyncBuffer();
    vBufB.seedFull(joinA.vehicles, Date.now(), Date.now());
    let nextDeliverAt = 0;
    clientB.on(SERVER_EVENTS.WORLD_SNAPSHOT, (snap: WorldSnapshotPayload) => {
      if (snap.vehicles) {
        const targetAt = Math.max(nextDeliverAt + 4, Date.now() + 90 + Math.random() * 80);
        nextDeliverAt = targetAt;
        const delayMs = Math.max(0, targetAt - Date.now());
        setTimeout(() => {
          const res = vBufB.applyDelta({
            deltas: snap.vehicles!,
            vehicleSeq: snap.vehicleSeq,
            vehicleBaseSeq: snap.vehicleBaseSeq,
            vehicleFullSync: snap.vehicleFullSync,
            serverTimeMs: snap.serverTimeMs,
            localNowMs: Date.now(),
          });
          if (res.needsResync) {
            clientB.emit(CLIENT_EVENTS.WORLD_RESYNC_REQUEST, {});
          }
        }, delayMs);
      }
    });

    // Walk A to moto_gate_1 & mount
    const moto = PARKED_VEHICLES.find((v) => v.instanceId === 'moto_gate_1')!;
    for (let s = 1; s <= 5; s++) {
      const t = s / 5;
      clientA.emit(
        CLIENT_EVENTS.PLAYER_UPDATE,
        makeInput(s, [
          joinA.spawnPos[0] + (moto.spawnPos[0] - joinA.spawnPos[0]) * t,
          1.5,
          joinA.spawnPos[2] + (moto.spawnPos[2] - joinA.spawnPos[2]) * t,
        ])
      );
      await sleep(36);
    }
    const mAckP = waitForEvent<VehicleMountAckPayload>(clientA, SERVER_EVENTS.VEHICLE_MOUNT_ACK);
    clientA.emit(CLIENT_EVENTS.VEHICLE_MOUNT_REQUEST, { vehicleId: 'moto_gate_1', seatRole: 'driver' });
    assert.equal((await mAckP).ok, true);

    for (let i = 1; i <= 6; i++) {
      clientA.emit(CLIENT_EVENTS.VEHICLE_DRIVER_INPUT, {
        vehicleId: 'moto_gate_1',
        seq: 10 + i,
        clientTimeMs: Date.now(),
        dtSec: 0.06,
        pos: [moto.spawnPos[0], moto.spawnPos[1], moto.spawnPos[2] - i * 0.6],
        yaw: Math.PI,
        vel: [0, 0, -10],
        speedMs: 10,
        steerAngle: 0,
        leanAngle: 0,
        isBraking: false,
        isReversing: false,
        throttleLoad: 0.7,
        gear: 2,
        rpmNorm: 0.5,
        wheelSpin: i * 1.2,
        pedalAngle: 0,
      });
      await sleep(55);
    }
    await sleep(300);
    const sampled = vBufB.sampleVehicle('moto_gate_1', Date.now());
    assert(sampled && sampled.pos[2] < moto.spawnPos[2] - 1.0, 'Client B interpolated moving vehicle under jitter');

    console.log('multiplayer_m3_1 tests passed');
  } finally {
    clientA.disconnect();
    clientB.disconnect();
    await srv.stop();
  }
}

await runM31Integration();
