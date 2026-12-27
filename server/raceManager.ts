import {
  MultiplayerRaceParticipant,
  MultiplayerRacePhase,
  MultiplayerRaceSnapshot,
} from '../shared/multiplayer/types';
import {
  computeRaceStandings,
  computeTotalProgress,
  detectWrongWay,
  didCrossCheckpoint,
  findNearestWaypointIndex,
} from '../src/racing/raceAi';
import { COMPETITIVE_RACES, RACE_TRACKS } from '../src/racing/raceTracks';
import { CompetitiveRaceDefinition, RaceTrackDefinition } from '../src/racing/raceTypes';
import { ServerPlayerEntity } from './playerManager';
import { RoomVehicleSimulation, VehicleManager } from './vehicleManager';

interface ServerRaceParticipant extends MultiplayerRaceParticipant {
  prevX: number;
  prevZ: number;
  lapStartMs: number;
}

export interface RoomRaceState {
  phase: MultiplayerRacePhase;
  raceId: string | null;
  trackId: string | null;
  hostPlayerId: string | null;
  lapCount: number;
  countdownSec: number;
  countdownEndsAtMs: number;
  raceStartedAtMs: number;
  elapsedMs: number;
  cancelReason?: string;
  participants: Map<string, ServerRaceParticipant>;
  dirty: boolean;
}

export class RaceManager {
  public createInitialRaceState(): RoomRaceState {
    return {
      phase: 'AVAILABLE',
      raceId: null,
      trackId: null,
      hostPlayerId: null,
      lapCount: 1,
      countdownSec: 0,
      countdownEndsAtMs: 0,
      raceStartedAtMs: 0,
      elapsedMs: 0,
      participants: new Map(),
      dirty: false,
    };
  }

  public isActiveCountdownOrRacing(race: RoomRaceState): boolean {
    return race.phase === 'COUNTDOWN' || race.phase === 'RACING';
  }

  public isPlayerLockedInRace(race: RoomRaceState, playerId: string): boolean {
    if (!this.isActiveCountdownOrRacing(race)) return false;
    const p = race.participants.get(playerId);
    return Boolean(p && !p.finished && p.status !== 'disconnected');
  }

  public isVehicleLockedInRace(race: RoomRaceState, vehicleId: string): boolean {
    if (!this.isActiveCountdownOrRacing(race)) return false;
    for (const p of race.participants.values()) {
      if (p.vehicleId === vehicleId && !p.finished && p.status !== 'disconnected') {
        return true;
      }
    }
    return false;
  }

  private resolveRaceDef(raceId: string): { def: CompetitiveRaceDefinition; track: RaceTrackDefinition } | null {
    const def = COMPETITIVE_RACES.find((r) => r.id === raceId && r.enabled);
    if (!def) return null;
    const track = RACE_TRACKS[def.trackId];
    if (!track) return null;
    return { def, track };
  }

  private assignEligibleVehicle(
    race: RoomRaceState,
    def: CompetitiveRaceDefinition,
    player: ServerPlayerEntity,
    roomVeh: RoomVehicleSimulation,
    vehicleMgr: VehicleManager,
    preferredVehicleId?: string,
    beforeClaim?: (p: ServerPlayerEntity) => void
  ): { ok: true; vehicleId: string; configId: string } | { ok: false; message: string } {
    // Check if player is already driving an eligible vehicle not claimed by another racer
    const takenVehIds = new Set<string>();
    for (const p of race.participants.values()) {
      if (p.playerId !== player.playerId) takenVehIds.add(p.vehicleId);
    }

    let targetVehId: string | null = null;
    if (preferredVehicleId) {
      const rec = roomVeh.vehicles.get(preferredVehicleId);
      if (
        rec &&
        rec.config.kind === def.vehicleKind &&
        !takenVehIds.has(preferredVehicleId) &&
        (rec.state.driverId === null || rec.state.driverId === player.playerId)
      ) {
        targetVehId = preferredVehicleId;
      }
    }

    if (!targetVehId && player.vehicleId) {
      const curRec = roomVeh.vehicles.get(player.vehicleId);
      if (
        curRec &&
        curRec.config.kind === def.vehicleKind &&
        curRec.state.driverId === player.playerId &&
        !takenVehIds.has(player.vehicleId)
      ) {
        targetVehId = player.vehicleId;
      }
    }

    if (!targetVehId) {
      // Prefer sport motorcycle / matching kind from hub or campus
      const candidates = Array.from(roomVeh.vehicles.values()).filter(
        (r) =>
          r.config.kind === def.vehicleKind &&
          r.state.driverId === null &&
          !takenVehIds.has(r.state.vehicleId)
      );
      candidates.sort((a, b) => {
        const aSport = a.config.performanceTier === 'sport' ? 0 : 1;
        const bSport = b.config.performanceTier === 'sport' ? 0 : 1;
        return aSport - bSport;
      });
      if (candidates.length === 0) {
        return { ok: false, message: `No available ${def.vehicleKind} for this race` };
      }
      targetVehId = candidates[0].state.vehicleId;
    }

    const rec = roomVeh.vehicles.get(targetVehId)!;
    if (player.vehicleId !== targetVehId) {
      if (player.vehicleId) {
        vehicleMgr.tryDismount(roomVeh, player, true);
      }
      // Teleport player smoothly beside the assigned vehicle on server so mount proximity passes
      beforeClaim?.(player);
      rec.state.seats.driver = player.playerId;
      rec.state.driverId = player.playerId;
      rec.state.seq += 1;
      rec.dirty = true;
      player.vehicleId = targetVehId;
      player.seatRole = 'driver';
      player.isSitting = true;
      player.vel = [0, 0, 0];
      player.animState = 'sit';
      player.pos = [...rec.state.pos];
      player.yaw = rec.state.yaw;
    }

    return { ok: true, vehicleId: targetVehId, configId: rec.config.id };
  }

  public createRace(params: {
    race: RoomRaceState;
    raceId: string;
    lapCount?: number;
    preferredVehicleId?: string;
    player: ServerPlayerEntity;
    roomVeh: RoomVehicleSimulation;
    vehicleMgr: VehicleManager;
    beforeClaim?: (p: ServerPlayerEntity) => void;
  }): { ok: true } | { ok: false; code: 'RACE_IN_PROGRESS' | 'RACE_NOT_FOUND' | 'RACE_INVALID_VEHICLE'; message: string } {
    if (params.race.phase !== 'AVAILABLE' && params.race.phase !== 'RESULTS') {
      return { ok: false, code: 'RACE_IN_PROGRESS', message: 'A race lobby or event is already active' };
    }
    const resolved = this.resolveRaceDef(params.raceId);
    if (!resolved) {
      return { ok: false, code: 'RACE_NOT_FOUND', message: 'Selected race is unavailable' };
    }
    const { def, track } = resolved;
    const assigned = this.assignEligibleVehicle(
      params.race,
      def,
      params.player,
      params.roomVeh,
      params.vehicleMgr,
      params.preferredVehicleId,
      params.beforeClaim
    );
    if (!assigned.ok) {
      return { ok: false, code: 'RACE_INVALID_VEHICLE', message: assigned.message };
    }

    params.race.phase = 'LOBBY';
    params.race.raceId = def.id;
    params.race.trackId = track.id;
    params.race.hostPlayerId = params.player.playerId;
    params.race.lapCount = def.isPointToPoint ? 1 : Math.max(1, Math.min(5, params.lapCount ?? def.lapCount));
    params.race.countdownSec = 0;
    params.race.elapsedMs = 0;
    params.race.cancelReason = undefined;
    params.race.participants.clear();
    params.race.participants.set(params.player.playerId, {
      playerId: params.player.playerId,
      displayName: params.player.displayName,
      accentColor: params.player.accentColor,
      vehicleId: assigned.vehicleId,
      vehicleConfigId: assigned.configId,
      ready: false,
      gridSlot: 0,
      lap: 1,
      nextCheckpoint: 0,
      lastCheckpoint: -1,
      totalProgress: 0,
      rank: 1,
      gapMs: 0,
      wrongWay: false,
      finished: false,
      finishTimeMs: null,
      bestLapMs: null,
      status: 'joined',
      prevX: track.startingGrid[0].x,
      prevZ: track.startingGrid[0].z,
      lapStartMs: 0,
    });
    params.race.dirty = true;
    return { ok: true };
  }

  public joinRace(params: {
    race: RoomRaceState;
    preferredVehicleId?: string;
    player: ServerPlayerEntity;
    roomVeh: RoomVehicleSimulation;
    vehicleMgr: VehicleManager;
    beforeClaim?: (p: ServerPlayerEntity) => void;
  }): { ok: true } | { ok: false; code: 'RACE_NOT_FOUND' | 'RACE_FULL' | 'RACE_IN_PROGRESS' | 'RACE_INVALID_VEHICLE'; message: string } {
    const { race } = params;
    if (!race.raceId || (race.phase !== 'LOBBY' && race.phase !== 'READY')) {
      return { ok: false, code: 'RACE_NOT_FOUND', message: 'No open race lobby to join' };
    }
    if (race.participants.has(params.player.playerId)) {
      return { ok: true };
    }
    const resolved = this.resolveRaceDef(race.raceId);
    if (!resolved) {
      return { ok: false, code: 'RACE_NOT_FOUND', message: 'Race definition missing' };
    }
    const { def, track } = resolved;
    if (race.participants.size >= Math.min(4, track.startingGrid.length)) {
      return { ok: false, code: 'RACE_FULL', message: 'Race grid is full' };
    }

    const assigned = this.assignEligibleVehicle(
      race,
      def,
      params.player,
      params.roomVeh,
      params.vehicleMgr,
      params.preferredVehicleId,
      params.beforeClaim
    );
    if (!assigned.ok) {
      return { ok: false, code: 'RACE_INVALID_VEHICLE', message: assigned.message };
    }

    const usedSlots = new Set(Array.from(race.participants.values()).map((p) => p.gridSlot));
    let slot = 0;
    while (usedSlots.has(slot)) slot++;

    race.participants.set(params.player.playerId, {
      playerId: params.player.playerId,
      displayName: params.player.displayName,
      accentColor: params.player.accentColor,
      vehicleId: assigned.vehicleId,
      vehicleConfigId: assigned.configId,
      ready: false,
      gridSlot: slot,
      lap: 1,
      nextCheckpoint: 0,
      lastCheckpoint: -1,
      totalProgress: 0,
      rank: race.participants.size + 1,
      gapMs: 0,
      wrongWay: false,
      finished: false,
      finishTimeMs: null,
      bestLapMs: null,
      status: 'joined',
      prevX: track.startingGrid[slot].x,
      prevZ: track.startingGrid[slot].z,
      lapStartMs: 0,
    });
    race.phase = 'LOBBY';
    race.dirty = true;
    return { ok: true };
  }

  public setReady(
    race: RoomRaceState,
    playerId: string,
    ready: boolean
  ): { ok: true } | { ok: false; code: 'RACE_NOT_FOUND'; message: string } {
    if (race.phase !== 'LOBBY' && race.phase !== 'READY') {
      return { ok: false, code: 'RACE_NOT_FOUND', message: 'Race lobby is not open' };
    }
    const part = race.participants.get(playerId);
    if (!part) {
      return { ok: false, code: 'RACE_NOT_FOUND', message: 'Join the race lobby first' };
    }
    part.ready = ready;
    const allReady =
      race.participants.size >= 2 &&
      Array.from(race.participants.values()).every((p) => p.ready);
    race.phase = allReady ? 'READY' : 'LOBBY';
    race.dirty = true;
    return { ok: true };
  }

  public startRace(params: {
    race: RoomRaceState;
    playerId: string;
    roomVeh: RoomVehicleSimulation;
    allPlayers: Iterable<ServerPlayerEntity>;
    nowMs?: number;
  }): { ok: true } | { ok: false; code: 'RACE_NOT_FOUND' | 'UNAUTHORIZED_ACTION' | 'RACE_NOT_READY'; message: string } {
    const { race } = params;
    if (!race.raceId || (race.phase !== 'LOBBY' && race.phase !== 'READY')) {
      return { ok: false, code: 'RACE_NOT_FOUND', message: 'No race lobby ready to start' };
    }
    if (race.hostPlayerId !== params.playerId) {
      return { ok: false, code: 'UNAUTHORIZED_ACTION', message: 'Only the race host can start the countdown' };
    }
    if (race.participants.size < 2) {
      return { ok: false, code: 'RACE_NOT_READY', message: 'At least 2 players are required to start a multiplayer race' };
    }
    for (const p of race.participants.values()) {
      if (!p.ready) {
        return { ok: false, code: 'RACE_NOT_READY', message: 'All joined racers must mark ready first' };
      }
    }

    const resolved = this.resolveRaceDef(race.raceId);
    if (!resolved) {
      return { ok: false, code: 'RACE_NOT_FOUND', message: 'Race track unavailable' };
    }
    const { track } = resolved;
    const nowMs = params.nowMs ?? Date.now();
    const playersById = new Map<string, ServerPlayerEntity>();
    for (const pl of params.allPlayers) {
      playersById.set(pl.playerId, pl);
    }

    // Place all racers onto their assigned starting grid slots and lock vehicles
    for (const part of race.participants.values()) {
      const slot = track.startingGrid[part.gridSlot % track.startingGrid.length];
      const rec = params.roomVeh.vehicles.get(part.vehicleId);
      if (rec) {
        rec.state.pos = [slot.x, 0.72, slot.z];
        rec.state.yaw = slot.yaw;
        rec.state.vel = [0, 0, 0];
        rec.state.speedMs = 0;
        rec.state.steerAngle = 0;
        rec.state.leanAngle = 0;
        rec.state.isBraking = false;
        rec.state.isReversing = false;
        rec.state.throttleLoad = 0;
        rec.state.gear = 0;
        rec.state.rpmNorm = 0.14;
        rec.state.seq += 1;
        rec.dirty = true;
      }
      const pl = playersById.get(part.playerId);
      if (pl) {
        pl.pos = [slot.x, 0.72, slot.z];
        pl.yaw = slot.yaw;
      }
      part.lap = 1;
      part.nextCheckpoint = 0;
      part.lastCheckpoint = -1;
      part.totalProgress = 0;
      part.gapMs = 0;
      part.wrongWay = false;
      part.finished = false;
      part.finishTimeMs = null;
      part.bestLapMs = null;
      part.status = 'racing';
      part.prevX = slot.x;
      part.prevZ = slot.z;
      part.lapStartMs = 0;
    }

    race.phase = 'COUNTDOWN';
    race.countdownSec = 3;
    race.countdownEndsAtMs = nowMs + 3000;
    race.raceStartedAtMs = 0;
    race.elapsedMs = 0;
    race.dirty = true;
    return { ok: true };
  }

  public leaveRace(race: RoomRaceState, playerId: string): void {
    const part = race.participants.get(playerId);
    if (!part) return;

    if (race.phase === 'LOBBY' || race.phase === 'READY') {
      race.participants.delete(playerId);
      if (race.participants.size === 0) {
        this.resetToAvailable(race);
        return;
      }
      if (race.hostPlayerId === playerId) {
        const nextHost = race.participants.values().next().value;
        if (nextHost) race.hostPlayerId = nextHost.playerId;
      }
      const allReady =
        race.participants.size >= 2 &&
        Array.from(race.participants.values()).every((p) => p.ready);
      race.phase = allReady ? 'READY' : 'LOBBY';
      race.dirty = true;
      return;
    }

    if (race.phase === 'COUNTDOWN' || race.phase === 'RACING') {
      part.status = 'dnf';
      part.finished = true;
      race.dirty = true;
      this.checkRaceCompletion(race);
    }
  }

  public cancelRace(race: RoomRaceState, playerId: string, reason = 'Race cancelled by host'): { ok: true } | { ok: false } {
    if (race.phase === 'AVAILABLE') return { ok: false };
    if (race.hostPlayerId && race.hostPlayerId !== playerId) return { ok: false };
    this.resetToAvailable(race, reason);
    return { ok: true };
  }

  public rematch(
    race: RoomRaceState,
    playerId: string,
    allPlayers?: Iterable<ServerPlayerEntity>
  ): { ok: true } | { ok: false } {
    if (race.phase !== 'FINISHED' && race.phase !== 'RESULTS') return { ok: false };
    if (!race.participants.has(playerId)) return { ok: false };
    const connectedIds = allPlayers
      ? new Set(
          Array.from(allPlayers)
            .filter((p) => p.connectionStatus === 'connected')
            .map((p) => p.playerId)
        )
      : null;
    race.phase = 'LOBBY';
    race.countdownSec = 0;
    race.elapsedMs = 0;
    race.cancelReason = undefined;
    for (const part of race.participants.values()) {
      if (part.status === 'disconnected' || (connectedIds && !connectedIds.has(part.playerId))) {
        race.participants.delete(part.playerId);
        continue;
      }
      part.ready = false;
      part.lap = 1;
      part.nextCheckpoint = 0;
      part.lastCheckpoint = -1;
      part.totalProgress = 0;
      part.gapMs = 0;
      part.wrongWay = false;
      part.finished = false;
      part.finishTimeMs = null;
      part.bestLapMs = null;
      part.status = 'joined';
    }
    if (race.participants.size === 0) {
      this.resetToAvailable(race);
      return { ok: true };
    }
    if (!race.hostPlayerId || !race.participants.has(race.hostPlayerId)) {
      race.hostPlayerId = race.participants.values().next().value?.playerId ?? null;
    }
    race.dirty = true;
    return { ok: true };
  }

  public handlePlayerDisconnect(race: RoomRaceState, playerId: string): void {
    const part = race.participants.get(playerId);
    if (!part) return;
    if (race.phase === 'LOBBY' || race.phase === 'READY') {
      this.leaveRace(race, playerId);
      return;
    }
    if (race.phase === 'COUNTDOWN' || race.phase === 'RACING') {
      part.status = 'disconnected';
      race.dirty = true;
      this.checkRaceCompletion(race);
    }
  }

  public handlePlayerReconnect(race: RoomRaceState, playerId: string): void {
    const part = race.participants.get(playerId);
    if (!part) return;
    if (part.status === 'disconnected' && (race.phase === 'COUNTDOWN' || race.phase === 'RACING')) {
      part.status = part.finished ? 'finished' : 'racing';
      race.dirty = true;
    }
  }

  public resetToAvailable(race: RoomRaceState, cancelReason?: string): void {
    race.phase = 'AVAILABLE';
    race.raceId = null;
    race.trackId = null;
    race.hostPlayerId = null;
    race.countdownSec = 0;
    race.elapsedMs = 0;
    race.cancelReason = cancelReason;
    race.participants.clear();
    race.dirty = true;
  }

  public stepRoomRace(
    race: RoomRaceState,
    roomVeh: RoomVehicleSimulation,
    allPlayers: Iterable<ServerPlayerEntity>,
    nowMs: number
  ): void {
    if (!race.raceId || (race.phase !== 'COUNTDOWN' && race.phase !== 'RACING')) {
      return;
    }
    const resolved = this.resolveRaceDef(race.raceId);
    if (!resolved) return;
    const { def, track } = resolved;

    if (race.phase === 'COUNTDOWN') {
      const remMs = Math.max(0, race.countdownEndsAtMs - nowMs);
      const nextSec = Math.ceil(remMs / 1000);
      if (nextSec !== race.countdownSec) {
        race.countdownSec = nextSec;
        race.dirty = true;
      }

      // Enforce false-start prevention: hold all racers on grid slots until countdown ends
      const playersById = new Map<string, ServerPlayerEntity>();
      for (const pl of allPlayers) playersById.set(pl.playerId, pl);

      for (const part of race.participants.values()) {
        const slot = track.startingGrid[part.gridSlot % track.startingGrid.length];
        const rec = roomVeh.vehicles.get(part.vehicleId);
        if (rec) {
          const moved = Math.hypot(rec.state.pos[0] - slot.x, rec.state.pos[2] - slot.z);
          if (moved > 0.25 || Math.abs(rec.state.speedMs) > 0.1) {
            rec.state.pos = [slot.x, 0.72, slot.z];
            rec.state.yaw = slot.yaw;
            rec.state.vel = [0, 0, 0];
            rec.state.speedMs = 0;
            rec.state.seq += 1;
            rec.dirty = true;
          }
        }
        const pl = playersById.get(part.playerId);
        if (pl) {
          pl.pos = [slot.x, 0.72, slot.z];
          pl.yaw = slot.yaw;
        }
      }

      if (nowMs >= race.countdownEndsAtMs) {
        race.phase = 'RACING';
        race.countdownSec = 0;
        race.raceStartedAtMs = nowMs;
        race.elapsedMs = 0;
        for (const part of race.participants.values()) {
          const slot = track.startingGrid[part.gridSlot % track.startingGrid.length];
          part.prevX = slot.x;
          part.prevZ = slot.z;
          part.lapStartMs = 0;
        }
        race.dirty = true;
      }
      return;
    }

    // Active RACING step: swept checkpoint & monotonic server lap/finish timing
    race.elapsedMs = Math.max(0, nowMs - race.raceStartedAtMs);
    const totalCps = track.checkpoints.length;

    for (const part of race.participants.values()) {
      if (part.finished || part.status === 'disconnected' || part.status === 'dnf') continue;
      const rec = roomVeh.vehicles.get(part.vehicleId);
      if (!rec) continue;

      const curX = rec.state.pos[0];
      const curZ = rec.state.pos[2];
      const cp = track.checkpoints[part.nextCheckpoint];

      if (
        cp &&
        didCrossCheckpoint(part.prevX, part.prevZ, curX, curZ, cp.x, cp.z, cp.radius)
      ) {
        part.lastCheckpoint = part.nextCheckpoint;
        if (part.nextCheckpoint + 1 >= totalCps) {
          const lapTime = race.elapsedMs - part.lapStartMs;
          if (part.bestLapMs === null || lapTime < part.bestLapMs) {
            part.bestLapMs = lapTime;
          }
          part.lapStartMs = race.elapsedMs;

          if (part.lap >= race.lapCount) {
            part.finished = true;
            part.finishTimeMs = race.elapsedMs;
            part.status = 'finished';
            part.totalProgress = race.lapCount * totalCps + 1;
            race.dirty = true;
          } else {
            part.lap += 1;
            part.nextCheckpoint = 0;
            part.lastCheckpoint = -1;
            race.dirty = true;
          }
        } else {
          part.nextCheckpoint += 1;
        }
      }

      if (!part.finished) {
        const prog = computeTotalProgress(
          track,
          part.lap,
          part.lastCheckpoint,
          part.nextCheckpoint,
          curX,
          curZ
        );
        part.totalProgress = prog.totalProgress;

        const wpIdx = findNearestWaypointIndex(track, curX, curZ);
        const wp = track.waypoints[wpIdx];
        const nextWp = track.waypoints[(wpIdx + 1) % track.waypoints.length];
        if (wp && nextWp) {
          const dx = nextWp.x - wp.x;
          const dz = nextWp.z - wp.z;
          const len = Math.hypot(dx, dz) || 1;
          part.wrongWay = detectWrongWay(rec.state.yaw, dx / len, dz / len, rec.state.speedMs);
        }
      }

      part.prevX = curX;
      part.prevZ = curZ;
    }

    // Recompute authoritative rankings & time gaps
    const snapshotList = Array.from(race.participants.values()).map((p) => {
      const veh = roomVeh.vehicles.get(p.vehicleId)?.state;
      return {
        id: p.playerId,
        name: p.displayName,
        isPlayer: false,
        accentColor: p.accentColor,
        x: veh?.pos[0] ?? 0,
        z: veh?.pos[2] ?? 0,
        yaw: veh?.yaw ?? 0,
        speedMs: veh?.speedMs ?? 0,
        lap: p.lap,
        lastCheckpointIndex: p.lastCheckpoint,
        nextCheckpointIndex: p.nextCheckpoint,
        segmentProgress: 0,
        totalProgress: p.totalProgress,
        rank: p.rank,
        finished: p.finished,
        finishTimeMs: p.finishTimeMs,
        bestLapMs: p.bestLapMs,
        wrongWay: p.wrongWay,
        stuckTimer: 0,
        recoveryCount: 0,
        aiTargetSpeedMs: 0,
        aiSteerInput: 0,
        aiState: (p.finished ? 'finished' : 'racing') as 'finished' | 'racing',
      };
    });
    computeRaceStandings(snapshotList);

    const leader = snapshotList[0];
    for (const s of snapshotList) {
      const part = race.participants.get(s.id);
      if (!part) continue;
      part.rank = s.rank;
      if (s.rank === 1) {
        part.gapMs = 0;
      } else if (part.finished && leader?.finishTimeMs !== null && part.finishTimeMs !== null) {
        part.gapMs = Math.max(0, part.finishTimeMs - leader.finishTimeMs);
      } else if (leader) {
        const progDiff = Math.max(0, leader.totalProgress - part.totalProgress);
        const avgCpMeters = track.totalLengthMeters / Math.max(1, totalCps);
        const estSpeed = Math.max(12, Math.abs(s.speedMs));
        part.gapMs = Math.round(((progDiff * avgCpMeters) / estSpeed) * 1000);
      }
    }

    // Check if all connected racers have finished
    this.checkRaceCompletion(race);
    void def;
  }

  private checkRaceCompletion(race: RoomRaceState): void {
    if (race.phase !== 'RACING' && race.phase !== 'COUNTDOWN') return;
    const activeConnected = Array.from(race.participants.values()).filter(
      (p) => p.status !== 'disconnected' && p.status !== 'dnf'
    );
    if (activeConnected.length === 0 || activeConnected.every((p) => p.finished)) {
      for (const p of race.participants.values()) {
        if (p.status === 'disconnected' && !p.finished) {
          p.status = 'dnf';
        }
      }
      race.phase = 'RESULTS';
      race.dirty = true;
    }
  }

  public getSnapshot(race: RoomRaceState): MultiplayerRaceSnapshot | null {
    if (race.phase === 'AVAILABLE' && !race.cancelReason) return null;
    const resolved = race.raceId ? this.resolveRaceDef(race.raceId) : null;
    const participants = Array.from(race.participants.values())
      .map((p): MultiplayerRaceParticipant => ({
        playerId: p.playerId,
        displayName: p.displayName,
        accentColor: p.accentColor,
        vehicleId: p.vehicleId,
        vehicleConfigId: p.vehicleConfigId,
        ready: p.ready,
        gridSlot: p.gridSlot,
        lap: p.lap,
        nextCheckpoint: p.nextCheckpoint,
        lastCheckpoint: p.lastCheckpoint,
        totalProgress: Number(p.totalProgress.toFixed(3)),
        rank: p.rank,
        gapMs: p.gapMs,
        wrongWay: p.wrongWay,
        finished: p.finished,
        finishTimeMs: p.finishTimeMs,
        bestLapMs: p.bestLapMs,
        status: p.status,
      }))
      .sort((a, b) => a.rank - b.rank || a.gridSlot - b.gridSlot);

    return {
      raceId: race.raceId ?? '',
      trackId: race.trackId ?? '',
      raceName: resolved?.def.name ?? 'Multiplayer Race',
      vehicleKind: resolved?.def.vehicleKind ?? 'motorcycle',
      phase: race.phase,
      hostPlayerId: race.hostPlayerId ?? '',
      lapCount: race.lapCount,
      totalCheckpoints: resolved?.track.checkpoints.length ?? 0,
      countdownSec: race.countdownSec,
      elapsedMs: Math.round(race.elapsedMs),
      isNight: Boolean(resolved?.def.forceNightMode),
      unrankedNotice: 'Session-local unranked race',
      participants,
      ...(race.cancelReason ? { cancelReason: race.cancelReason } : {}),
    };
  }
}
