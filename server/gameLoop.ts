import {
  MULTIPLAYER_PROTOCOL_VERSION,
  NPC_SNAPSHOT_HZ,
  SERVER_EVENTS,
  TRAFFIC_SNAPSHOT_HZ,
} from '../shared/multiplayer/protocol';
import {
  SharedTrafficDelta,
  SharedVehicleDelta,
  WorldSnapshotPayload,
} from '../shared/multiplayer/types';
import { NpcPlayerRef } from '../src/npc/npcSimulation';
import { GameRoom, RoomManager } from './roomManager';

export interface ServerTickMetrics {
  serverTick: number;
  lastTickDurationMs: number;
  avgTickDurationMs: number;
  avgNpcSimMs: number;
  avgVehicleSimMs: number;
  avgTrafficSimMs: number;
  snapshotHz: number;
}

export type BroadcastToRoomFn = (roomId: string, event: string, payload: unknown) => void;
export type SendToSocketFn = (socketId: string, event: string, payload: unknown) => void;

/**
 * Fixed-rate authoritative server simulation & adaptive delta snapshot emitter
 * (20 Hz tick, 20 Hz active players/vehicles, 10 Hz nearby traffic/NPCs,
 *  2.5–4 Hz distant entities, dirty doors/seats, 2s periodic baseline recovery).
 */
export class AuthoritativeGameLoop {
  private readonly roomManager: RoomManager;
  private readonly broadcastToRoom: BroadcastToRoomFn;
  private readonly sendToSocket?: SendToSocketFn;
  private readonly tickHz: number;
  private readonly snapshotHz: number;

  private timer: NodeJS.Timeout | null = null;
  private serverTick = 0;
  private lastTickAtMs = 0;
  private snapshotAccumSec = 0;
  private snapCounter = 0;
  private lastPruneAtMs = 0;
  private lastTickDurationMs = 0;
  private avgTickDurationMs = 0;
  private avgNpcSimMs = 0;
  private avgVehicleSimMs = 0;
  private avgTrafficSimMs = 0;

  constructor(params: {
    roomManager: RoomManager;
    broadcastToRoom: BroadcastToRoomFn;
    sendToSocket?: SendToSocketFn;
    tickHz?: number;
    snapshotHz?: number;
  }) {
    this.roomManager = params.roomManager;
    this.broadcastToRoom = params.broadcastToRoom;
    this.sendToSocket = params.sendToSocket;
    this.tickHz = params.tickHz ?? 20;
    this.snapshotHz = params.snapshotHz ?? 20;
  }

  public start(): void {
    if (this.timer) return;
    const intervalMs = Math.max(10, Math.round(1000 / this.tickHz));
    this.lastTickAtMs = Date.now();
    this.lastPruneAtMs = this.lastTickAtMs;
    this.timer = setInterval(() => this.stepTick(), intervalMs);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public getMetrics(): ServerTickMetrics {
    return {
      serverTick: this.serverTick,
      lastTickDurationMs: Number(this.lastTickDurationMs.toFixed(3)),
      avgTickDurationMs: Number(this.avgTickDurationMs.toFixed(3)),
      avgNpcSimMs: Number(this.avgNpcSimMs.toFixed(3)),
      avgVehicleSimMs: Number(this.avgVehicleSimMs.toFixed(3)),
      avgTrafficSimMs: Number(this.avgTrafficSimMs.toFixed(3)),
      snapshotHz: this.snapshotHz,
    };
  }

  public buildResyncSnapshot(room: GameRoom, nowMs = Date.now()): WorldSnapshotPayload {
    const ackSeqs: Record<string, number> = {};
    const players = [];
    for (const p of room.players.values()) {
      ackSeqs[p.playerId] = p.lastProcessedSeq;
      players.push(this.roomManager.players.toSnapshotState(p));
    }

    const vBase = room.world.vehicleSim.vehicleSeq;
    const vSeq = vBase + 1;
    room.world.vehicleSim.vehicleSeq = vSeq;

    const tBase = room.world.trafficSim.trafficSeq;
    const tSeq = tBase + 1;
    room.world.trafficSim.trafficSeq = tSeq;

    const nSeq = room.world.npcSim.npcSeq + 1;
    room.world.npcSim.npcSeq = nSeq;

    return {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      roomId: room.roomId,
      serverTick: this.serverTick,
      serverTimeMs: nowMs,
      simMinutes: Number(room.world.simMinutes.toFixed(2)),
      weatherMode: room.world.weatherMode,
      doors: { ...room.world.doors },
      seats: { ...room.world.seats },
      npcSeq: nSeq,
      npcFullSync: true,
      npcs: this.roomManager.worlds.npcs.getFullSnapshot(room.world.npcSim),
      vehicleBaseSeq: vBase,
      vehicleSeq: vSeq,
      vehicleFullSync: true,
      vehicles: this.roomManager.worlds.vehicles.collectDeltaSnapshot(room.world.vehicleSim, true),
      trafficBaseSeq: tBase,
      trafficSeq: tSeq,
      trafficFullSync: true,
      traffic: this.roomManager.worlds.traffic.collectDeltaSnapshot(room.world.trafficSim, true),
      raceState: this.roomManager.worlds.races.getSnapshot(room.world.race),
      coopStory: room.world.coopStory,
      ackSeqs,
      corrections: {},
      players,
      serverAvgTickMs: Number(this.avgTickDurationMs.toFixed(2)),
      serverNpcSimMs: Number(this.avgNpcSimMs.toFixed(2)),
      serverVehicleSimMs: Number(this.avgVehicleSimMs.toFixed(2)),
      serverTrafficSimMs: Number(this.avgTrafficSimMs.toFixed(2)),
    };
  }

  public stepTick(nowMs = Date.now()): void {
    const t0 = performance.now();
    const dtSec = Math.min(0.25, Math.max(0.001, (nowMs - this.lastTickAtMs) / 1000));
    this.lastTickAtMs = nowMs;
    this.serverTick += 1;

    let totalNpcMs = 0;
    let totalVehicleMs = 0;
    let totalTrafficMs = 0;
    const playerRefsScratch: NpcPlayerRef[] = [];

    for (const room of this.roomManager.getAllRooms()) {
      playerRefsScratch.length = 0;
      for (const p of room.players.values()) {
        this.roomManager.players.enforceStaleIdle(p, nowMs);
        if (p.connectionStatus === 'connected') {
          playerRefsScratch.push({
            playerId: p.playerId,
            x: p.pos[0],
            y: p.pos[1],
            z: p.pos[2],
          });
        }
      }
      const stepRes = this.roomManager.worlds.step(
        room.world,
        dtSec,
        nowMs,
        playerRefsScratch,
        room.players.values()
      );
      if (this.roomManager.coopStory.step(room)) {
        this.broadcastToRoom(room.roomId, SERVER_EVENTS.COOP_STORY_STATE, room.world.coopStory);
      }
      totalNpcMs += stepRes.npcMs;
      totalVehicleMs += stepRes.vehicleMs;
      totalTrafficMs += stepRes.trafficMs;
    }

    this.avgNpcSimMs =
      this.avgNpcSimMs === 0 ? totalNpcMs : this.avgNpcSimMs * 0.9 + totalNpcMs * 0.1;
    this.avgVehicleSimMs =
      this.avgVehicleSimMs === 0
        ? totalVehicleMs
        : this.avgVehicleSimMs * 0.9 + totalVehicleMs * 0.1;
    this.avgTrafficSimMs =
      this.avgTrafficSimMs === 0
        ? totalTrafficMs
        : this.avgTrafficSimMs * 0.9 + totalTrafficMs * 0.1;

    if (nowMs - this.lastPruneAtMs >= 1000) {
      this.lastPruneAtMs = nowMs;
      const changedRooms = this.roomManager.pruneExpired(nowMs);
      for (const room of changedRooms) {
        this.broadcastToRoom(room.roomId, SERVER_EVENTS.ROOM_UPDATED, {
          roomId: room.roomId,
          hostPlayerId: room.hostPlayerId,
          participants: this.roomManager.getParticipantSummaries(room),
        });
      }
    }

    this.snapshotAccumSec += dtSec;
    const snapIntervalSec = 1 / Math.max(1, this.snapshotHz);
    if (this.snapshotAccumSec >= snapIntervalSec - 0.002) {
      this.snapshotAccumSec = 0;
      this.snapCounter += 1;

      const npcEvery = Math.max(1, Math.round(this.snapshotHz / NPC_SNAPSHOT_HZ));
      const trafficEvery = Math.max(1, Math.round(this.snapshotHz / TRAFFIC_SNAPSHOT_HZ));
      const recoveryEvery = Math.max(20, Math.round(this.snapshotHz * 2)); // 2s periodic baseline recovery
      const distantVehEvery = Math.max(2, Math.round(this.snapshotHz / 4)); // 4 Hz distant vehicles
      const distantTrfEvery = trafficEvery * 4; // 2.5 Hz distant traffic

      const emitNpcs = this.snapCounter % npcEvery === 0;
      const emitTraffic = this.snapCounter % trafficEvery === 0;
      const forceFullBaseline = this.snapCounter % recoveryEvery === 0;
      const forceFullNpcs = emitNpcs && this.snapCounter % (npcEvery * 12) === 0;
      const allowDistantVeh = this.snapCounter % distantVehEvery === 0;
      const allowDistantTrf = this.snapCounter % distantTrfEvery === 0;

      for (const room of this.roomManager.getAllRooms()) {
        if (room.players.size === 0) continue;

        const ackSeqs: Record<string, number> = {};
        const corrections: Record<string, [number, number, number]> = {};
        const players = [];

        for (const p of room.players.values()) {
          ackSeqs[p.playerId] = p.lastProcessedSeq;
          if (p.pendingCorrection) {
            corrections[p.playerId] = p.pendingCorrection;
            p.pendingCorrection = null;
          }
          players.push(this.roomManager.players.toSnapshotState(p));
        }

        // Doors & furniture seats: only when dirty or on 2s baseline recovery
        const includeDoors = room.world.doorsDirty || forceFullBaseline;
        const includeSeats = room.world.seatsDirty || forceFullBaseline;
        const doorsPayload = includeDoors ? { ...room.world.doors } : undefined;
        const seatsPayload = includeSeats ? { ...room.world.seats } : undefined;
        room.world.doorsDirty = false;
        room.world.seatsDirty = false;

        // NPCs: 10 Hz quantized delta + 1.2s full sync
        let npcPatch: ReturnType<typeof this.roomManager.worlds.npcs.collectDeltaSnapshot> | undefined;
        let npcFullSync: boolean | undefined;
        let npcSeq: number | undefined;
        if (emitNpcs) {
          room.world.npcSim.npcSeq += 1;
          npcSeq = room.world.npcSim.npcSeq;
          npcFullSync = forceFullNpcs;
          npcPatch = forceFullNpcs
            ? this.roomManager.worlds.npcs.getFullSnapshot(room.world.npcSim)
            : this.roomManager.worlds.npcs.collectDeltaSnapshot(room.world.npcSim);
        }

        // Vehicles: dirty-only deltas + 2s periodic baseline recovery
        const vehicleDeltas: SharedVehicleDelta[] = this.roomManager.worlds.vehicles.collectDeltaSnapshot(
          room.world.vehicleSim,
          forceFullBaseline
        );
        let vehicleBaseSeq: number | undefined;
        let vehicleSeq: number | undefined;
        const emitVehicles = vehicleDeltas.length > 0 || forceFullBaseline;
        if (emitVehicles) {
          vehicleBaseSeq = room.world.vehicleSim.vehicleSeq;
          vehicleSeq = vehicleBaseSeq + 1;
          room.world.vehicleSim.vehicleSeq = vehicleSeq;
        }

        // Traffic: 10 Hz compact dynamic deltas + 2s periodic baseline recovery
        let trafficDeltas: SharedTrafficDelta[] | undefined;
        let trafficBaseSeq: number | undefined;
        let trafficSeq: number | undefined;
        if (emitTraffic) {
          const collected = this.roomManager.worlds.traffic.collectDeltaSnapshot(
            room.world.trafficSim,
            forceFullBaseline
          );
          if (collected.length > 0 || forceFullBaseline) {
            trafficBaseSeq = room.world.trafficSim.trafficSeq;
            trafficSeq = trafficBaseSeq + 1;
            room.world.trafficSim.trafficSeq = trafficSeq;
            trafficDeltas = collected;
          }
        }

        const vehiclesSnap = this.roomManager.worlds.vehicles;
        const raceSnapshot =
          room.world.race.phase !== 'AVAILABLE' || room.world.race.dirty
            ? this.roomManager.worlds.races.getSnapshot(room.world.race)
            : undefined;
        if (room.world.race.dirty) {
          room.world.race.dirty = false;
          this.broadcastToRoom(room.roomId, SERVER_EVENTS.RACE_STATE, raceSnapshot);
        }
        void vehiclesSnap;

        if (!this.sendToSocket) {
          const payload: WorldSnapshotPayload = {
            protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
            roomId: room.roomId,
            serverTick: this.serverTick,
            serverTimeMs: nowMs,
            simMinutes: Number(room.world.simMinutes.toFixed(2)),
            weatherMode: room.world.weatherMode,
            ...(doorsPayload ? { doors: doorsPayload } : {}),
            ...(seatsPayload ? { seats: seatsPayload } : {}),
            ...(emitNpcs ? { npcSeq, npcFullSync, npcs: npcPatch } : {}),
            ...(emitVehicles
              ? {
                  vehicleBaseSeq,
                  vehicleSeq,
                  vehicleFullSync: forceFullBaseline,
                  vehicles: vehicleDeltas,
                }
              : {}),
            ...(trafficDeltas !== undefined
              ? {
                  trafficBaseSeq,
                  trafficSeq,
                  trafficFullSync: forceFullBaseline,
                  traffic: trafficDeltas,
                }
              : {}),
            ...(raceSnapshot !== undefined ? { raceState: raceSnapshot } : {}),
            ...(room.world.coopStory.active ? { coopStory: room.world.coopStory } : {}),
            ackSeqs,
            corrections,
            players,
            serverAvgTickMs: Number(this.avgTickDurationMs.toFixed(2)),
            serverNpcSimMs: Number(this.avgNpcSimMs.toFixed(2)),
            serverVehicleSimMs: Number(this.avgVehicleSimMs.toFixed(2)),
            serverTrafficSimMs: Number(this.avgTrafficSimMs.toFixed(2)),
          };
          this.broadcastToRoom(room.roomId, SERVER_EVENTS.WORLD_SNAPSHOT, payload);
        } else {
          // Per-player interest-filtered emissions
          for (const p of room.players.values()) {
            if (p.connectionStatus !== 'connected' || !p.socketId) continue;

            const filteredVehicles = emitVehicles
              ? this.roomManager.worlds.vehicles.filterForPlayer(
                  vehicleDeltas,
                  room.world.vehicleSim,
                  p.pos,
                  p.vehicleId ?? null,
                  allowDistantVeh,
                  forceFullBaseline
                )
              : undefined;

            const filteredTraffic =
              trafficDeltas !== undefined
                ? this.roomManager.worlds.traffic.filterForPlayer(
                    trafficDeltas,
                    room.world.trafficSim,
                    p.pos,
                    allowDistantTrf,
                    forceFullBaseline
                  )
                : undefined;

            const payload: WorldSnapshotPayload = {
              protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
              roomId: room.roomId,
              serverTick: this.serverTick,
              serverTimeMs: nowMs,
              simMinutes: Number(room.world.simMinutes.toFixed(2)),
              weatherMode: room.world.weatherMode,
              ...(doorsPayload ? { doors: doorsPayload } : {}),
              ...(seatsPayload ? { seats: seatsPayload } : {}),
              ...(emitNpcs ? { npcSeq, npcFullSync, npcs: npcPatch } : {}),
              ...(emitVehicles
                ? {
                    vehicleBaseSeq,
                    vehicleSeq,
                    vehicleFullSync: forceFullBaseline,
                    vehicles: filteredVehicles,
                  }
                : {}),
              ...(filteredTraffic !== undefined
                ? {
                    trafficBaseSeq,
                    trafficSeq,
                    trafficFullSync: forceFullBaseline,
                    traffic: filteredTraffic,
                  }
                : {}),
              ...(raceSnapshot !== undefined ? { raceState: raceSnapshot } : {}),
              ...(room.world.coopStory.active ? { coopStory: room.world.coopStory } : {}),
              ackSeqs,
              corrections,
              players,
              serverAvgTickMs: Number(this.avgTickDurationMs.toFixed(2)),
              serverNpcSimMs: Number(this.avgNpcSimMs.toFixed(2)),
              serverVehicleSimMs: Number(this.avgVehicleSimMs.toFixed(2)),
              serverTrafficSimMs: Number(this.avgTrafficSimMs.toFixed(2)),
            };

            this.sendToSocket(p.socketId, SERVER_EVENTS.WORLD_SNAPSHOT, payload);
          }
        }
      }
    }

    this.lastTickDurationMs = performance.now() - t0;
    this.avgTickDurationMs =
      this.avgTickDurationMs === 0
        ? this.lastTickDurationMs
        : this.avgTickDurationMs * 0.9 + this.lastTickDurationMs * 0.1;
  }
}
