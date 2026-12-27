import {
  MAX_TELEPORT_SLACK_M,
  STALE_INPUT_IDLE_MS,
} from '../shared/multiplayer/protocol';
import {
  SharedVehicleDelta,
  SharedVehicleState,
  SharedWeatherMode,
  VehicleDriverInputPayload,
  VehicleSeatRole,
} from '../shared/multiplayer/types';
import { clampToWorldBounds, isWithinWorldBounds } from '../shared/multiplayer/validation';
import { getVehicleSeatAnchors } from '../shared/multiplayer/vehicleSeats';
import {
  createEffectiveSurface,
  EffectiveSurface,
  resolveCampusSurfaceInto,
} from '../src/vehicles/surfacePhysics';
import {
  computeGearAndRpm,
  createVehicleDynamicState,
  stepVehicleDynamics,
  VehicleDynamicState,
} from '../src/vehicles/vehicleDynamics';
import {
  PARKED_VEHICLES,
  SAFE_EXIT_MAX_SPEED_MS,
  VEHICLE_CONFIGS,
} from '../src/vehicles/vehicleRegistry';
import { ParkedVehicleSpec, VehicleConfig } from '../src/vehicles/vehicleTypes';
import { ServerPlayerEntity } from './playerManager';

interface QuantizedVehicleRecord {
  pos: [number, number, number];
  yaw: number;
  vel: [number, number, number];
  speedMs: number;
  steerAngle: number;
  leanAngle: number;
  isBraking: boolean;
  isReversing: boolean;
  throttleLoad: number;
  gear: number;
  rpmNorm: number;
  wheelSpin: number;
  pedalAngle: number;
  driverId: string | null;
  seatsSig: string;
}

export interface ServerVehicleRecord {
  spec: ParkedVehicleSpec;
  config: VehicleConfig;
  state: SharedVehicleState;
  dyn: VehicleDynamicState;
  surfaceScratch: EffectiveSurface;
  lastInputMs: number;
  lastSent: QuantizedVehicleRecord | null;
  dirty: boolean;
}

export interface RoomVehicleSimulation {
  vehicles: Map<string, ServerVehicleRecord>;
  vehicleSeq: number;
}

function q2(v: number): number {
  return Math.round(v * 100) / 100;
}

function qSpeed(v: number): number {
  return Math.round(v * 20) / 20;
}

function seatsSignature(seats: Partial<Record<VehicleSeatRole, string | null>>): string {
  return `${seats.driver ?? ''}|${seats.pillion ?? ''}|${seats.passenger_1 ?? ''}|${seats.passenger_2 ?? ''}|${seats.passenger_3 ?? ''}`;
}

export class VehicleManager {
  public createRoomVehicles(): RoomVehicleSimulation {
    const vehicles = new Map<string, ServerVehicleRecord>();
    for (const spec of PARKED_VEHICLES) {
      const config = VEHICLE_CONFIGS[spec.configId];
      if (!config) continue;
      const assetId = spec.assetId ?? config.assetId;
      const anchors = getVehicleSeatAnchors(config.kind, config.id, assetId);
      const seats: Partial<Record<VehicleSeatRole, string | null>> = {};
      for (const a of anchors) {
        seats[a.role] = null;
      }

      vehicles.set(spec.instanceId, {
        spec,
        config,
        dyn: createVehicleDynamicState(spec.spawnYaw),
        surfaceScratch: createEffectiveSurface(),
        lastInputMs: 0,
        lastSent: null,
        dirty: false,
        state: {
          vehicleId: spec.instanceId,
          configId: spec.configId,
          assetId,
          kind: config.kind,
          label: spec.label,
          accentColor: spec.accentColor,
          pos: [spec.spawnPos[0], config.halfExtents[1], spec.spawnPos[2]],
          yaw: spec.spawnYaw,
          vel: [0, 0, 0],
          speedMs: 0,
          steerAngle: 0,
          leanAngle: 0,
          isBraking: false,
          isReversing: false,
          throttleLoad: 0,
          gear: 0,
          rpmNorm: 0,
          wheelSpin: 0,
          pedalAngle: 0,
          driverId: null,
          seats,
          seq: 0,
        },
      });
    }
    return { vehicles, vehicleSeq: 0 };
  }

  public tryMount(params: {
    roomVeh: RoomVehicleSimulation;
    vehicleId: string;
    requestedSeat: VehicleSeatRole | 'auto';
    player: ServerPlayerEntity;
    beforeClaim?: (player: ServerPlayerEntity) => void;
  }):
    | {
        ok: true;
        vehicleId: string;
        seatRole: VehicleSeatRole;
        isDriver: boolean;
        vehiclePos: [number, number, number];
        vehicleYaw: number;
      }
    | {
        ok: false;
        code:
          | 'INVALID_VEHICLE'
          | 'ALREADY_IN_VEHICLE'
          | 'TOO_FAR'
          | 'VEHICLE_MOVING_TOO_FAST'
          | 'VEHICLE_OCCUPIED'
          | 'INVALID_INTERACTABLE';
        message: string;
      } {
    const rec = params.roomVeh.vehicles.get(params.vehicleId);
    if (!rec) {
      return { ok: false, code: 'INVALID_VEHICLE', message: 'Unknown vehicle' };
    }
    if (params.player.vehicleId) {
      return {
        ok: false,
        code: 'ALREADY_IN_VEHICLE',
        message: 'Exit your current vehicle before mounting another',
      };
    }

    const distXZ = Math.hypot(
      params.player.pos[0] - rec.state.pos[0],
      params.player.pos[2] - rec.state.pos[2]
    );
    const distY = Math.abs(params.player.pos[1] - rec.state.pos[1]);
    if (distXZ > 5.0 || distY > 3.2) {
      return { ok: false, code: 'TOO_FAR', message: 'Move closer to enter this vehicle' };
    }

    if (Math.abs(rec.state.speedMs) > SAFE_EXIT_MAX_SPEED_MS * 2.5) {
      return {
        ok: false,
        code: 'VEHICLE_MOVING_TOO_FAST',
        message: 'Wait for the vehicle to slow down before mounting',
      };
    }

    const anchors = getVehicleSeatAnchors(rec.config.kind, rec.config.id, rec.state.assetId);
    let chosenRole: VehicleSeatRole | null = null;

    if (params.requestedSeat === 'auto') {
      if (rec.state.seats.driver === null) {
        chosenRole = 'driver';
      } else {
        for (const a of anchors) {
          if (a.role !== 'driver' && rec.state.seats[a.role] === null) {
            chosenRole = a.role;
            break;
          }
        }
      }
      if (!chosenRole) {
        return {
          ok: false,
          code: 'VEHICLE_OCCUPIED',
          message: 'All seats in this vehicle are currently occupied',
        };
      }
    } else {
      const hasRole = anchors.some((a) => a.role === params.requestedSeat);
      if (!hasRole) {
        return {
          ok: false,
          code: 'INVALID_INTERACTABLE',
          message: 'Requested seat does not exist on this vehicle',
        };
      }
      if (rec.state.seats[params.requestedSeat] !== null) {
        return {
          ok: false,
          code: 'VEHICLE_OCCUPIED',
          message: 'That seat is already occupied',
        };
      }
      chosenRole = params.requestedSeat;
    }

    params.beforeClaim?.(params.player);

    rec.state.seats[chosenRole] = params.player.playerId;
    if (chosenRole === 'driver') {
      rec.state.driverId = params.player.playerId;
      rec.lastInputMs = Date.now();
    }
    rec.state.seq += 1;
    rec.dirty = true;

    params.player.vehicleId = rec.state.vehicleId;
    params.player.seatRole = chosenRole;
    params.player.isSitting = true;
    params.player.isSprinting = false;
    params.player.vel = [0, 0, 0];
    params.player.moveDir = [0, 0];
    params.player.animState = 'sit';
    params.player.pos = [...rec.state.pos];
    params.player.yaw = rec.state.yaw;

    return {
      ok: true,
      vehicleId: rec.state.vehicleId,
      seatRole: chosenRole,
      isDriver: chosenRole === 'driver',
      vehiclePos: [...rec.state.pos],
      vehicleYaw: rec.state.yaw,
    };
  }

  public tryDismount(
    roomVeh: RoomVehicleSimulation,
    player: ServerPlayerEntity,
    force = false
  ):
    | { ok: true; vehicleId: string; exitPos: [number, number, number] }
    | { ok: false; code: 'INVALID_VEHICLE' | 'VEHICLE_MOVING_TOO_FAST'; message: string } {
    if (!player.vehicleId || !player.seatRole) {
      return { ok: false, code: 'INVALID_VEHICLE', message: 'Not currently inside a vehicle' };
    }
    const rec = roomVeh.vehicles.get(player.vehicleId);
    if (!rec) {
      player.vehicleId = null;
      player.seatRole = null;
      player.isSitting = false;
      player.animState = 'idle';
      return { ok: false, code: 'INVALID_VEHICLE', message: 'Vehicle not found' };
    }

    if (!force && Math.abs(rec.state.speedMs) > SAFE_EXIT_MAX_SPEED_MS) {
      return {
        ok: false,
        code: 'VEHICLE_MOVING_TOO_FAST',
        message: 'Slow down before exiting the vehicle',
      };
    }

    const sideSign = player.seatRole === 'passenger_1' || player.seatRole === 'passenger_3' ? -1 : 1;
    const rightX = Math.cos(rec.state.yaw) * sideSign;
    const rightZ = -Math.sin(rec.state.yaw) * sideSign;
    const sideOffset = rec.config.kind === 'car' ? 2.15 : 1.35;
    const rawExit: [number, number, number] = [
      rec.state.pos[0] + rightX * sideOffset,
      Math.max(1.2, rec.state.pos[1] + 0.45),
      rec.state.pos[2] + rightZ * sideOffset,
    ];
    const exitPos = isWithinWorldBounds(rawExit) ? rawExit : clampToWorldBounds(rawExit);

    const prevRole = player.seatRole;
    if (rec.state.seats[prevRole] === player.playerId) {
      rec.state.seats[prevRole] = null;
    }
    if (rec.state.driverId === player.playerId) {
      rec.state.driverId = null;
    }
    rec.state.seq += 1;
    rec.dirty = true;

    player.vehicleId = null;
    player.seatRole = null;
    player.isSitting = false;
    player.animState = 'idle';
    player.vel = [0, 0, 0];
    player.pos = exitPos;

    return { ok: true, vehicleId: rec.state.vehicleId, exitPos };
  }

  public releasePlayerVehicle(roomVeh: RoomVehicleSimulation, player: ServerPlayerEntity): void {
    if (!player.vehicleId) return;
    this.tryDismount(roomVeh, player, true);
  }

  public applyDriverInput(
    roomVeh: RoomVehicleSimulation,
    player: ServerPlayerEntity,
    input: VehicleDriverInputPayload,
    allPlayers: Iterable<ServerPlayerEntity>,
    nowMs = Date.now()
  ): { accepted: boolean; reason?: 'not_driver' | 'stale_seq' | 'speed_violation' } {
    const rec = roomVeh.vehicles.get(input.vehicleId);
    if (!rec) return { accepted: false, reason: 'not_driver' };

    if (rec.state.driverId !== player.playerId || player.vehicleId !== input.vehicleId) {
      return { accepted: false, reason: 'not_driver' };
    }

    if (input.seq <= rec.state.seq) {
      return { accepted: false, reason: 'stale_seq' };
    }

    const elapsedSec = Math.max(
      input.dtSec,
      rec.lastInputMs > 0 ? Math.min(0.65, (nowMs - rec.lastInputMs) / 1000) : input.dtSec
    );
    const clampedPos = isWithinWorldBounds(input.pos) ? input.pos : clampToWorldBounds(input.pos);

    const maxReasonableSpeed = Math.max(rec.config.maxSpeedMs * 1.18, rec.config.maxReverseMs * 1.5);
    if (Math.abs(input.speedMs) > maxReasonableSpeed) {
      return { accepted: false, reason: 'speed_violation' };
    }

    const horizDist = Math.hypot(
      clampedPos[0] - rec.state.pos[0],
      clampedPos[2] - rec.state.pos[2]
    );
    const maxStep = maxReasonableSpeed * Math.max(0.05, elapsedSec) + MAX_TELEPORT_SLACK_M;
    if (horizDist > maxStep) {
      return { accepted: false, reason: 'speed_violation' };
    }

    rec.state.pos = [clampedPos[0], clampedPos[1], clampedPos[2]];
    rec.state.yaw = input.yaw;
    rec.state.vel = [input.vel[0], input.vel[1], input.vel[2]];
    rec.state.speedMs = input.speedMs;
    rec.state.steerAngle = input.steerAngle;
    rec.state.leanAngle = input.leanAngle;
    rec.state.isBraking = input.isBraking;
    rec.state.isReversing = input.isReversing;
    rec.state.throttleLoad = input.throttleLoad;
    rec.state.gear = input.gear;
    rec.state.rpmNorm = input.rpmNorm;
    rec.state.wheelSpin = input.wheelSpin;
    rec.state.pedalAngle = input.pedalAngle;
    rec.state.seq = input.seq;
    rec.lastInputMs = nowMs;
    rec.dirty = true;

    rec.dyn.speed = input.speedMs;
    rec.dyn.yaw = input.yaw;
    rec.dyn.steerAngle = input.steerAngle;
    rec.dyn.leanAngle = input.leanAngle;
    rec.dyn.wheelSpin = input.wheelSpin;
    rec.dyn.pedalAngle = input.pedalAngle;

    this.syncSeatedPlayersToVehicle(rec.state, allPlayers);
    return { accepted: true };
  }

  public resetVehicle(
    roomVeh: RoomVehicleSimulation,
    vehicleId: string,
    player: ServerPlayerEntity,
    allPlayers: Iterable<ServerPlayerEntity>
  ): { ok: true } | { ok: false; code: 'INVALID_VEHICLE' | 'UNAUTHORIZED_ACTION' | 'TOO_FAR'; message: string } {
    const rec = roomVeh.vehicles.get(vehicleId);
    if (!rec) {
      return { ok: false, code: 'INVALID_VEHICLE', message: 'Unknown vehicle' };
    }
    const isDriver = rec.state.driverId === player.playerId;
    const anyOccupant = Object.values(rec.state.seats).some((v) => v !== null);
    if (!isDriver && anyOccupant) {
      return {
        ok: false,
        code: 'UNAUTHORIZED_ACTION',
        message: 'Only the driver can reset an occupied vehicle',
      };
    }
    if (!isDriver) {
      const dist = Math.hypot(player.pos[0] - rec.state.pos[0], player.pos[2] - rec.state.pos[2]);
      if (dist > 6.5) {
        return { ok: false, code: 'TOO_FAR', message: 'Move closer to reset this vehicle' };
      }
    }

    rec.state.pos = [...rec.spec.spawnPos];
    rec.state.yaw = rec.spec.spawnYaw;
    rec.state.vel = [0, 0, 0];
    rec.state.speedMs = 0;
    rec.state.steerAngle = 0;
    rec.state.leanAngle = 0;
    rec.state.isBraking = false;
    rec.state.isReversing = false;
    rec.state.throttleLoad = 0;
    rec.state.gear = 0;
    rec.state.rpmNorm = 0;
    rec.dyn = createVehicleDynamicState(rec.spec.spawnYaw);
    rec.state.seq += 1;
    rec.dirty = true;

    this.syncSeatedPlayersToVehicle(rec.state, allPlayers);
    return { ok: true };
  }

  public stepRoomVehicles(
    roomVeh: RoomVehicleSimulation,
    weatherMode: SharedWeatherMode,
    dtSec: number,
    nowMs: number,
    allPlayers: Iterable<ServerPlayerEntity>
  ): void {
    const playerList = Array.from(allPlayers);
    for (const rec of roomVeh.vehicles.values()) {
      const hasActiveDriver =
        rec.state.driverId !== null && nowMs - rec.lastInputMs <= STALE_INPUT_IDLE_MS;

      if (!hasActiveDriver && Math.abs(rec.state.speedMs) > 0.04) {
        const surf = resolveCampusSurfaceInto(
          rec.state.pos[0],
          rec.state.pos[2],
          weatherMode,
          rec.surfaceScratch
        );
        stepVehicleDynamics(rec.config, rec.dyn, {
          forward: false,
          backward: false,
          handbrake: true,
          steerInput: 0,
          dt: dtSec,
          surface: surf,
        });
        const vx = Math.sin(rec.dyn.yaw) * rec.dyn.speed;
        const vz = Math.cos(rec.dyn.yaw) * rec.dyn.speed;
        const nextPos: [number, number, number] = [
          rec.state.pos[0] + vx * dtSec,
          rec.state.pos[1],
          rec.state.pos[2] + vz * dtSec,
        ];
        rec.state.pos = isWithinWorldBounds(nextPos) ? nextPos : clampToWorldBounds(nextPos);
        rec.state.vel = [vx, 0, vz];
        rec.state.speedMs = rec.dyn.speed;
        rec.state.steerAngle = rec.dyn.steerAngle;
        rec.state.leanAngle = rec.dyn.leanAngle;
        rec.state.isBraking = Math.abs(rec.dyn.speed) > 0.15;
        rec.state.isReversing = false;
        rec.state.throttleLoad = 0;
        const { gear, rpmNorm } = computeGearAndRpm(rec.config, rec.dyn.speed, 0);
        rec.state.gear = gear;
        rec.state.rpmNorm = rpmNorm;
        rec.state.wheelSpin = rec.dyn.wheelSpin;
        rec.state.seq += 1;
        rec.dirty = true;

        this.syncSeatedPlayersToVehicle(rec.state, playerList);
      } else if (!hasActiveDriver && Math.abs(rec.state.speedMs) <= 0.04 && rec.state.speedMs !== 0) {
        rec.state.speedMs = 0;
        rec.state.vel = [0, 0, 0];
        rec.state.isBraking = false;
        rec.state.rpmNorm = 0;
        rec.state.gear = 0;
        rec.state.seq += 1;
        rec.dirty = true;
      }
    }
  }

  /**
   * Full initial static + dynamic snapshot for ROOM_JOINED / ROOM_RECONNECT.
   */
  public getSnapshot(roomVeh: RoomVehicleSimulation): SharedVehicleState[] {
    const out: SharedVehicleState[] = [];
    for (const rec of roomVeh.vehicles.values()) {
      const s = rec.state;
      out.push({
        vehicleId: s.vehicleId,
        configId: s.configId,
        assetId: s.assetId,
        kind: s.kind,
        label: s.label,
        accentColor: s.accentColor,
        pos: [q2(s.pos[0]), q2(s.pos[1]), q2(s.pos[2])],
        yaw: q2(s.yaw),
        vel: [qSpeed(s.vel[0]), qSpeed(s.vel[1]), qSpeed(s.vel[2])],
        speedMs: qSpeed(s.speedMs),
        steerAngle: q2(s.steerAngle),
        leanAngle: q2(s.leanAngle),
        isBraking: s.isBraking,
        isReversing: s.isReversing,
        throttleLoad: q2(s.throttleLoad),
        gear: s.gear,
        rpmNorm: q2(s.rpmNorm),
        wheelSpin: q2(s.wheelSpin),
        pedalAngle: q2(s.pedalAngle),
        driverId: s.driverId,
        seats: { ...s.seats },
        seq: s.seq,
      });
    }
    return out;
  }

  /**
   * Compact dirty-state delta collector (omits static metadata & unchanged parked vehicles).
   */
  public collectDeltaSnapshot(
    roomVeh: RoomVehicleSimulation,
    forceFull = false
  ): SharedVehicleDelta[] {
    const out: SharedVehicleDelta[] = [];

    for (const rec of roomVeh.vehicles.values()) {
      const s = rec.state;
      const pos: [number, number, number] = [q2(s.pos[0]), q2(s.pos[1]), q2(s.pos[2])];
      const yaw = q2(s.yaw);
      const vel: [number, number, number] = [qSpeed(s.vel[0]), qSpeed(s.vel[1]), qSpeed(s.vel[2])];
      const speedMs = qSpeed(s.speedMs);
      const steerAngle = q2(s.steerAngle);
      const leanAngle = q2(s.leanAngle);
      const throttleLoad = q2(s.throttleLoad);
      const rpmNorm = q2(s.rpmNorm);
      const wheelSpin = q2(s.wheelSpin);
      const pedalAngle = q2(s.pedalAngle);
      const sig = seatsSignature(s.seats);
      const prev = rec.lastSent;

      if (forceFull || !prev) {
        rec.lastSent = {
          pos,
          yaw,
          vel,
          speedMs,
          steerAngle,
          leanAngle,
          isBraking: s.isBraking,
          isReversing: s.isReversing,
          throttleLoad,
          gear: s.gear,
          rpmNorm,
          wheelSpin,
          pedalAngle,
          driverId: s.driverId,
          seatsSig: sig,
        };
        rec.dirty = false;
        out.push({
          vehicleId: s.vehicleId,
          seq: s.seq,
          pos,
          yaw,
          vel,
          speedMs,
          steerAngle,
          leanAngle,
          isBraking: s.isBraking,
          isReversing: s.isReversing,
          throttleLoad,
          gear: s.gear,
          rpmNorm,
          wheelSpin,
          pedalAngle,
          driverId: s.driverId,
          seats: { ...s.seats },
        });
        continue;
      }

      if (!rec.dirty && sig === prev.seatsSig && s.driverId === prev.driverId) {
        continue;
      }

      const delta: SharedVehicleDelta = { vehicleId: s.vehicleId, seq: s.seq };
      let changed = false;

      if (
        Math.abs(pos[0] - prev.pos[0]) >= 0.02 ||
        Math.abs(pos[1] - prev.pos[1]) >= 0.02 ||
        Math.abs(pos[2] - prev.pos[2]) >= 0.02
      ) {
        delta.pos = pos;
        prev.pos = pos;
        changed = true;
      }
      if (Math.abs(yaw - prev.yaw) >= 0.015) {
        delta.yaw = yaw;
        prev.yaw = yaw;
        changed = true;
      }
      if (
        Math.abs(vel[0] - prev.vel[0]) >= 0.05 ||
        Math.abs(vel[1] - prev.vel[1]) >= 0.05 ||
        Math.abs(vel[2] - prev.vel[2]) >= 0.05
      ) {
        delta.vel = vel;
        prev.vel = vel;
        changed = true;
      }
      if (Math.abs(speedMs - prev.speedMs) >= 0.05) {
        delta.speedMs = speedMs;
        prev.speedMs = speedMs;
        changed = true;
      }
      if (Math.abs(steerAngle - prev.steerAngle) >= 0.02) {
        delta.steerAngle = steerAngle;
        prev.steerAngle = steerAngle;
        changed = true;
      }
      if (Math.abs(leanAngle - prev.leanAngle) >= 0.02) {
        delta.leanAngle = leanAngle;
        prev.leanAngle = leanAngle;
        changed = true;
      }
      if (s.isBraking !== prev.isBraking) {
        delta.isBraking = s.isBraking;
        prev.isBraking = s.isBraking;
        changed = true;
      }
      if (s.isReversing !== prev.isReversing) {
        delta.isReversing = s.isReversing;
        prev.isReversing = s.isReversing;
        changed = true;
      }
      if (Math.abs(throttleLoad - prev.throttleLoad) >= 0.05) {
        delta.throttleLoad = throttleLoad;
        prev.throttleLoad = throttleLoad;
        changed = true;
      }
      if (s.gear !== prev.gear) {
        delta.gear = s.gear;
        prev.gear = s.gear;
        changed = true;
      }
      if (Math.abs(rpmNorm - prev.rpmNorm) >= 0.03) {
        delta.rpmNorm = rpmNorm;
        prev.rpmNorm = rpmNorm;
        changed = true;
      }
      if (Math.abs(wheelSpin - prev.wheelSpin) >= 0.06) {
        delta.wheelSpin = wheelSpin;
        prev.wheelSpin = wheelSpin;
        changed = true;
      }
      if (Math.abs(pedalAngle - prev.pedalAngle) >= 0.06) {
        delta.pedalAngle = pedalAngle;
        prev.pedalAngle = pedalAngle;
        changed = true;
      }
      if (s.driverId !== prev.driverId) {
        delta.driverId = s.driverId;
        prev.driverId = s.driverId;
        changed = true;
      }
      if (sig !== prev.seatsSig) {
        delta.seats = { ...s.seats };
        prev.seatsSig = sig;
        changed = true;
      }

      rec.dirty = false;
      if (changed) {
        out.push(delta);
      }
    }

    return out;
  }

  /**
   * Per-player interest filtering: prioritizes own vehicle & nearby active vehicles at 20 Hz,
   * while throttling distant (> 130m) updates to 4 Hz.
   */
  public filterForPlayer(
    deltas: ReadonlyArray<SharedVehicleDelta>,
    roomVeh: RoomVehicleSimulation,
    playerPos: readonly [number, number, number],
    playerVehicleId: string | null,
    allowDistantTick: boolean,
    forceFull: boolean
  ): SharedVehicleDelta[] {
    if (forceFull || allowDistantTick || deltas.length === 0) {
      return deltas as SharedVehicleDelta[];
    }
    return deltas.filter((d) => {
      if (d.vehicleId === playerVehicleId || d.driverId !== undefined || d.seats !== undefined) {
        return true;
      }
      const rec = roomVeh.vehicles.get(d.vehicleId);
      if (!rec) return true;
      const dist = Math.hypot(rec.state.pos[0] - playerPos[0], rec.state.pos[2] - playerPos[2]);
      return dist <= 130;
    });
  }

  private syncSeatedPlayersToVehicle(
    vehicle: SharedVehicleState,
    players: Iterable<ServerPlayerEntity>
  ): void {
    for (const p of players) {
      if (p.vehicleId === vehicle.vehicleId) {
        p.pos = [vehicle.pos[0], vehicle.pos[1], vehicle.pos[2]];
        p.yaw = vehicle.yaw;
      }
    }
  }
}
