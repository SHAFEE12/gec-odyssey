import { SHARED_DOORS, SHARED_SEATS } from '../shared/multiplayer/campusInteractables';
import { SharedWeatherMode } from '../shared/multiplayer/types';
import { CoopStorySnapshot } from '../shared/story/coopStoryTypes';
import { NpcPlayerRef } from '../src/npc/npcSimulation';
import { createEmptyCoopStoryState } from './coopStoryManager';
import { NpcSimManager, RoomNpcSimulation } from './npcSimManager';
import { ServerPlayerEntity } from './playerManager';
import { RaceManager, RoomRaceState } from './raceManager';
import { RoomTrafficSimulation, TrafficSimManager } from './trafficSimManager';
import { RoomVehicleSimulation, VehicleManager } from './vehicleManager';

export interface RoomWorldState {
  simMinutes: number;
  timeScale: number;
  weatherMode: SharedWeatherMode;
  doors: Record<string, boolean>;
  seats: Record<string, string | null>;
  doorsDirty: boolean;
  seatsDirty: boolean;
  npcSim: RoomNpcSimulation;
  vehicleSim: RoomVehicleSimulation;
  trafficSim: RoomTrafficSimulation;
  race: RoomRaceState;
  coopStory: CoopStorySnapshot;
  sharedObjectIds: string[];
}

/**
 * Authoritative per-room world state manager.
 * Coordinates independent room clock, weather, doors, exclusive seat ownership,
 * authoritative server NPC simulation, shared vehicles, shared traffic, and racing.
 */
export class WorldStateManager {
  public readonly npcs = new NpcSimManager();
  public readonly vehicles = new VehicleManager();
  public readonly traffic = new TrafficSimManager();
  public readonly races = new RaceManager();

  public createInitialWorldState(): RoomWorldState {
    const doors: Record<string, boolean> = {};
    for (const doorId of Object.keys(SHARED_DOORS)) {
      doors[doorId] = false;
    }
    const seats: Record<string, string | null> = {};
    for (const seatId of Object.keys(SHARED_SEATS)) {
      seats[seatId] = null;
    }
    return {
      simMinutes: 8 * 60 + 30,
      timeScale: 1,
      weatherMode: 'clear',
      doors,
      seats,
      doorsDirty: false,
      seatsDirty: false,
      npcSim: this.npcs.createRoomNpcs(),
      vehicleSim: this.vehicles.createRoomVehicles(),
      trafficSim: this.traffic.createRoomTraffic(),
      race: this.races.createInitialRaceState(),
      coopStory: createEmptyCoopStoryState(),
      sharedObjectIds: [...Object.keys(SHARED_DOORS), ...Object.keys(SHARED_SEATS)],
    };
  }

  public step(
    world: RoomWorldState,
    dtSec: number,
    nowMs: number,
    npcPlayers: ReadonlyArray<NpcPlayerRef>,
    roomPlayers?: Iterable<ServerPlayerEntity>
  ): { npcMs: number; vehicleMs: number; trafficMs: number } {
    world.simMinutes = (world.simMinutes + dtSec * 0.5 * world.timeScale) % 1440;
    const playersList = roomPlayers ? Array.from(roomPlayers) : [];

    const activeRaceId =
      world.race.phase === 'COUNTDOWN' || world.race.phase === 'RACING' ? world.race.raceId : null;
    const yieldForRace = activeRaceId === 'race_ring_road_moto_gp';

    const tNpc0 = performance.now();
    this.npcs.stepRoomNpcs(world.npcSim, world.simMinutes, dtSec, nowMs, npcPlayers, yieldForRace);
    const npcMs = performance.now() - tNpc0;

    const tVeh0 = performance.now();
    this.vehicles.stepRoomVehicles(world.vehicleSim, world.weatherMode, dtSec, nowMs, playersList);
    this.races.stepRoomRace(world.race, world.vehicleSim, playersList, nowMs);
    const vehicleMs = performance.now() - tVeh0;

    const tTrf0 = performance.now();
    this.traffic.stepRoomTraffic(world.trafficSim, dtSec, playersList, world.vehicleSim, activeRaceId);
    const trafficMs = performance.now() - tTrf0;

    return { npcMs, vehicleMs, trafficMs };
  }

  public toggleDoor(
    world: RoomWorldState,
    doorId: string,
    playerPos?: readonly [number, number, number]
  ): { ok: true; open: boolean } | { ok: false; code: 'INVALID_INTERACTABLE' | 'TOO_FAR' } {
    const def = SHARED_DOORS[doorId];
    if (!def) return { ok: false, code: 'INVALID_INTERACTABLE' };

    if (playerPos) {
      const distXZ = Math.hypot(playerPos[0] - def.position[0], playerPos[2] - def.position[2]);
      const distY = Math.abs(playerPos[1] - def.position[1]);
      if (distXZ > def.maxDist || distY > 3.0) {
        return { ok: false, code: 'TOO_FAR' };
      }
    }

    const next = !world.doors[doorId];
    world.doors[doorId] = next;
    world.doorsDirty = true;
    return { ok: true, open: next };
  }

  public trySit(
    world: RoomWorldState,
    seatId: string,
    player: ServerPlayerEntity
  ):
    | { ok: true; seatPos: [number, number, number]; seatYaw: number }
    | { ok: false; code: 'INVALID_INTERACTABLE' | 'TOO_FAR' | 'SEAT_OCCUPIED'; message: string } {
    const def = SHARED_SEATS[seatId];
    if (!def) {
      return { ok: false, code: 'INVALID_INTERACTABLE', message: 'Unknown seat' };
    }

    const distXZ = Math.hypot(player.pos[0] - def.position[0], player.pos[2] - def.position[2]);
    const distY = Math.abs(player.pos[1] - def.position[1]);
    if (distXZ > def.radius + 1.8 || distY > 2.6) {
      return { ok: false, code: 'TOO_FAR', message: 'Move closer to sit here' };
    }

    const currentOccupant = world.seats[seatId];
    if (currentOccupant && currentOccupant !== player.playerId) {
      return {
        ok: false,
        code: 'SEAT_OCCUPIED',
        message: 'This seat is already occupied by another player',
      };
    }

    // Release any previous seat before claiming the new one atomically
    this.standFromAnySeat(world, player);
    world.seats[seatId] = player.playerId;
    world.seatsDirty = true;
    player.pos = [...def.seatPos];
    player.yaw = def.seatYaw;
    player.vel = [0, 0, 0];
    player.moveDir = [0, 0];
    player.isSitting = true;
    player.isSprinting = false;
    player.animState = 'sit';

    return { ok: true, seatPos: [...def.seatPos], seatYaw: def.seatYaw };
  }

  public standFromAnySeat(world: RoomWorldState, player: ServerPlayerEntity): string | null {
    let released: string | null = null;
    for (const [seatId, occupant] of Object.entries(world.seats)) {
      if (occupant === player.playerId) {
        world.seats[seatId] = null;
        world.seatsDirty = true;
        released = seatId;
      }
    }
    if (player.isSitting) {
      player.isSitting = false;
      player.animState = 'idle';
    }
    return released;
  }

  public releasePlayerOwnership(
    world: RoomWorldState,
    playerId: string,
    player?: ServerPlayerEntity
  ): void {
    for (const [seatId, occupant] of Object.entries(world.seats)) {
      if (occupant === playerId) {
        world.seats[seatId] = null;
        world.seatsDirty = true;
      }
    }
    this.npcs.clearPlayerInteraction(world.npcSim, playerId);
    this.races.handlePlayerDisconnect(world.race, playerId);
    if (player) {
      this.vehicles.releasePlayerVehicle(world.vehicleSim, player);
    } else {
      for (const rec of world.vehicleSim.vehicles.values()) {
        if (rec.state.driverId === playerId) {
          rec.state.driverId = null;
        }
        for (const role of Object.keys(rec.state.seats) as Array<keyof typeof rec.state.seats>) {
          if (rec.state.seats[role] === playerId) {
            rec.state.seats[role] = null;
          }
        }
      }
    }
  }

  public setWeather(world: RoomWorldState, weatherMode: SharedWeatherMode): void {
    world.weatherMode = weatherMode;
  }
}
