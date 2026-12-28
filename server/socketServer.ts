import http from 'node:http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import {
  CLIENT_EVENTS,
  MULTIPLAYER_PROTOCOL_VERSION,
  SERVER_EVENTS,
} from '../shared/multiplayer/protocol';
import {
  ChatSendRequest,
  CreateRoomRequest,
  DoorToggleRequest,
  JoinRoomRequest,
  MultiplayerErrorPayload,
  NpcInteractRequest,
  PingRequestPayload,
  QuickCommRequest,
  RaceCreateRequest,
  RaceJoinRequest,
  RaceReadyRequest,
  ReconnectRoomRequest,
  RoomJoinedPayload,
  RoomUpdatedPayload,
  SetWeatherRequest,
  SitRequest,
  VehicleDismountAckPayload,
  VehicleHornBroadcastPayload,
  VehicleHornPayload,
  VehicleMountAckPayload,
  VehicleMountRequest,
  VehicleResetRequest,
  VoiceJoinRequest,
  VoiceStateUpdate,
  WorldInteractionAckPayload,
} from '../shared/multiplayer/types';
import {
  sanitizeChatText,
  sanitizeDoorId,
  sanitizeInviteCode,
  sanitizeLapCount,
  sanitizeNpcId,
  sanitizeQuickCommId,
  sanitizeRaceId,
  sanitizeSeatId,
  sanitizeSeatRole,
  sanitizeVehicleId,
  sanitizeVoiceChannel,
  sanitizeWeatherMode,
  validatePlayerUpdatePayload,
  validateVehicleDriverInputPayload,
  validateVoiceIce,
  validateVoiceSdp,
} from '../shared/multiplayer/validation';
import { CommsManager } from './commsManager';
import { CombatManager } from './combatManager';
import type { CombatInput } from '../shared/combat/engine';
import { isOriginAllowed, ServerConfig } from './config';
import { AuthoritativeGameLoop } from './gameLoop';
import { RateLimiter } from './rateLimiter';
import { GameRoom, RoomManager } from './roomManager';

export interface SocketServerHandle {
  io: SocketIOServer;
  roomManager: RoomManager;
  gameLoop: AuthoritativeGameLoop;
  shutdown: () => Promise<void>;
}

function emitError(socket: Socket, code: MultiplayerErrorPayload['code'], message: string): void {
  socket.emit(SERVER_EVENTS.ROOM_ERROR, { code, message } satisfies MultiplayerErrorPayload);
}

function buildJoinedPayload(
  room: GameRoom,
  playerId: string,
  reconnectToken: string,
  spawnPos: [number, number, number],
  roomManager: RoomManager
): RoomJoinedPayload {
  return {
    protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    roomId: room.roomId,
    inviteCode: room.inviteCode,
    playerId,
    reconnectToken,
    hostPlayerId: room.hostPlayerId,
    spawnPos,
    simMinutes: Number(room.world.simMinutes.toFixed(2)),
    weatherMode: room.world.weatherMode,
    doors: { ...room.world.doors },
    seats: { ...room.world.seats },
    npcs: roomManager.worlds.npcs.getFullSnapshot(room.world.npcSim),
    vehicles: roomManager.worlds.vehicles.getSnapshot(room.world.vehicleSim),
    traffic: roomManager.worlds.traffic.getSnapshot(room.world.trafficSim),
    raceState: roomManager.worlds.races.getSnapshot(room.world.race),
    coopStory: room.world.coopStory,
    participants: roomManager.getParticipantSummaries(room),
  };
}

export function createMultiplayerSocketServer(
  httpServer: http.Server,
  config: ServerConfig
): SocketServerHandle {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin, config)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed'));
        }
      },
      methods: ['GET', 'POST'],
      credentials: false,
    },
    maxHttpBufferSize: 24 * 1024,
    pingInterval: 10_000,
    pingTimeout: 8_000,
  });

  const roomManager = new RoomManager({
    maxPlayersPerRoom: config.maxPlayersPerRoom,
    reconnectGraceMs: config.reconnectGraceMs,
    emptyRoomGraceMs: config.emptyRoomGraceMs,
  });

  const rateLimiter = new RateLimiter(config.maxMessagesPerSec, config.maxUpdatesPerSec);
  const commsManager = new CommsManager();
  const combatManager = new CombatManager();
  const combatTimer = setInterval(() => {
    for (const room of roomManager.getAllRooms()) {
      if (!combatManager.snapshot(room.roomId)) continue;
      combatManager.step(room.roomId);
      io.to(room.roomId).emit(SERVER_EVENTS.COMBAT_STATE, combatManager.snapshot(room.roomId));
    }
  }, 50);

  const gameLoop = new AuthoritativeGameLoop({
    roomManager,
    tickHz: config.tickHz,
    snapshotHz: config.snapshotHz,
    broadcastToRoom: (roomId, event, payload) => {
      io.to(roomId).emit(event, payload);
    },
    sendToSocket: (socketId, event, payload) => {
      io.to(socketId).emit(event, payload);
    },
  });
  gameLoop.start();

  const emitRoomUpdated = (room: GameRoom) => {
    const payload: RoomUpdatedPayload = {
      roomId: room.roomId,
      hostPlayerId: room.hostPlayerId,
      participants: roomManager.getParticipantSummaries(room),
    };
    io.to(room.roomId).emit(SERVER_EVENTS.ROOM_UPDATED, payload);
  };

  io.use((socket, next) => {
    const origin = socket.handshake.headers.origin;
    if (!isOriginAllowed(origin, config)) {
      return next(new Error('Origin not allowed'));
    }
    if (io.engine.clientsCount >= config.maxConnections) {
      return next(new Error('Server connection capacity reached'));
    }
    return next();
  });

  io.on('connection', (socket) => {
    socket.on(CLIENT_EVENTS.COMBAT_CHALLENGE, (raw: { targetPlayerId?: string }) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound || typeof raw?.targetPlayerId !== 'string') return;
      const members = new Set([...bound.room.players.values()].filter(p => p.connectionStatus === 'connected'
        && !p.vehicleId && !p.isSitting && !p.isPaused && !p.interiorBuildingId).map(p => p.playerId));
      if (!combatManager.challenge(bound.room.roomId, bound.player.playerId, raw.targetPlayerId, members)) return;
      io.to(bound.room.roomId).emit(SERVER_EVENTS.COMBAT_STATE, combatManager.snapshot(bound.room.roomId));
    });
    socket.on(CLIENT_EVENTS.COMBAT_ACCEPT, () => {
      const bound = roomManager.getBindingBySocket(socket.id);
      const invitation = bound && combatManager.snapshot(bound.room.roomId);
      if (!bound || !invitation || [invitation.challenger, invitation.challenged].some(id => {
        const p = bound.room.players.get(id);
        return !p || p.connectionStatus !== 'connected' || !!p.vehicleId || p.isSitting || !!p.interiorBuildingId;
      })
        || !combatManager.accept(bound.room.roomId, bound.player.playerId)) return;
      io.to(bound.room.roomId).emit(SERVER_EVENTS.COMBAT_STATE, combatManager.snapshot(bound.room.roomId));
    });
    socket.on(CLIENT_EVENTS.COMBAT_DECLINE, () => {
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound || !combatManager.decline(bound.room.roomId, bound.player.playerId)) return;
      io.to(bound.room.roomId).emit(SERVER_EVENTS.COMBAT_STATE, null);
    });
    socket.on(CLIENT_EVENTS.COMBAT_INPUT, (raw: CombatInput) => {
      if (!guardMessage(raw, 512)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      combatManager.input(bound.room.roomId, bound.player.playerId, raw);
    });
    socket.on(CLIENT_EVENTS.COMBAT_CANCEL, () => {
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound || !combatManager.cancel(bound.room.roomId, bound.player.playerId)) return;
      io.to(bound.room.roomId).emit(SERVER_EVENTS.COMBAT_STATE, null);
    });
    socket.on(CLIENT_EVENTS.COMBAT_REMATCH, () => {
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound || !combatManager.rematch(bound.room.roomId, bound.player.playerId)) return;
      io.to(bound.room.roomId).emit(SERVER_EVENTS.COMBAT_STATE, combatManager.snapshot(bound.room.roomId));
    });
    const guardMessage = (payload: unknown, maxBytes?: number): boolean => {
      if (!rateLimiter.checkPayloadSize(payload, maxBytes)) {
        emitError(socket, 'INVALID_PAYLOAD', 'Payload exceeds maximum message size');
        return false;
      }
      if (!rateLimiter.allowMessage(socket.id)) {
        emitError(socket, 'RATE_LIMITED', 'Message rate limit exceeded');
        return false;
      }
      return true;
    };

    socket.on(CLIENT_EVENTS.ROOM_CREATE, (raw: CreateRoomRequest) => {
      if (!guardMessage(raw)) return;
      if (!raw || typeof raw !== 'object' || raw.protocolVersion !== MULTIPLAYER_PROTOCOL_VERSION) {
        emitError(socket, 'PROTOCOL_MISMATCH', 'Client protocol version does not match server');
        return;
      }

      const res = roomManager.createRoom({
        socketId: socket.id,
        displayName: raw.displayName,
        appearance: raw.appearance,
      });
      if ('error' in res) {
        emitError(socket, res.error, 'Socket already holds an active session');
        return;
      }

      void socket.join(res.room.roomId);
      socket.emit(SERVER_EVENTS.VOICE_CONFIG, commsManager.getVoiceConfig());
      for (const peerVoice of commsManager.getActiveVoicePeers(res.room)) {
        if (peerVoice.playerId !== res.player.playerId) {
          socket.emit(SERVER_EVENTS.VOICE_PEER_STATE, peerVoice);
        }
      }
      socket.emit(
        SERVER_EVENTS.ROOM_JOINED,
        buildJoinedPayload(
          res.room,
          res.player.playerId,
          res.reconnectToken,
          res.player.pos,
          roomManager
        )
      );
      emitRoomUpdated(res.room);
    });

    socket.on(CLIENT_EVENTS.ROOM_JOIN, (raw: JoinRoomRequest) => {
      if (!guardMessage(raw)) return;
      if (!raw || typeof raw !== 'object' || raw.protocolVersion !== MULTIPLAYER_PROTOCOL_VERSION) {
        emitError(socket, 'PROTOCOL_MISMATCH', 'Client protocol version does not match server');
        return;
      }

      const cleanCode = sanitizeInviteCode(raw.inviteCode);
      if (!cleanCode) {
        emitError(socket, 'INVALID_CODE', 'Invite code format is invalid');
        return;
      }

      const res = roomManager.joinRoomByCode({
        inviteCode: cleanCode,
        socketId: socket.id,
        displayName: raw.displayName,
        appearance: raw.appearance,
      });
      if ('error' in res) {
        const msg =
          res.error === 'ROOM_FULL'
            ? 'Session is full (maximum 4 players)'
            : res.error === 'DUPLICATE_SESSION'
              ? 'Already in an active session'
              : 'No active session matches that invite code';
        emitError(socket, res.error, msg);
        return;
      }

      void socket.join(res.room.roomId);
      socket.emit(SERVER_EVENTS.VOICE_CONFIG, commsManager.getVoiceConfig());
      for (const peerVoice of commsManager.getActiveVoicePeers(res.room)) {
        if (peerVoice.playerId !== res.player.playerId) {
          socket.emit(SERVER_EVENTS.VOICE_PEER_STATE, peerVoice);
        }
      }
      socket.emit(
        SERVER_EVENTS.ROOM_JOINED,
        buildJoinedPayload(
          res.room,
          res.player.playerId,
          res.reconnectToken,
          res.player.pos,
          roomManager
        )
      );
      for (const vp of commsManager.getActiveVoicePeers(res.room)) {
        socket.emit(SERVER_EVENTS.VOICE_PEER_STATE, vp);
      }
      io.to(res.room.roomId).emit(
        SERVER_EVENTS.CHAT_MESSAGE,
        commsManager.buildSystemMessage('system', `${res.player.displayName} joined the campus`)
      );
      emitRoomUpdated(res.room);
    });

    socket.on(CLIENT_EVENTS.ROOM_RECONNECT, (raw: ReconnectRoomRequest) => {
      if (!guardMessage(raw)) return;
      if (
        !raw ||
        typeof raw !== 'object' ||
        raw.protocolVersion !== MULTIPLAYER_PROTOCOL_VERSION ||
        typeof raw.roomId !== 'string' ||
        typeof raw.playerId !== 'string' ||
        typeof raw.reconnectToken !== 'string'
      ) {
        emitError(socket, 'INVALID_PAYLOAD', 'Malformed reconnect request');
        return;
      }

      const res = roomManager.reconnectPlayer({
        roomId: raw.roomId,
        playerId: raw.playerId,
        reconnectToken: raw.reconnectToken,
        socketId: socket.id,
      });
      if ('error' in res) {
        emitError(
          socket,
          res.error,
          res.error === 'INVALID_TOKEN'
            ? 'Session token expired or invalid'
            : 'Room is no longer active'
        );
        return;
      }

      void socket.join(res.room.roomId);
      socket.emit(SERVER_EVENTS.VOICE_CONFIG, commsManager.getVoiceConfig());
      for (const peerVoice of commsManager.getActiveVoicePeers(res.room)) {
        if (peerVoice.playerId !== res.player.playerId) {
          socket.emit(SERVER_EVENTS.VOICE_PEER_STATE, peerVoice);
        }
      }
      socket.emit(
        SERVER_EVENTS.ROOM_JOINED,
        buildJoinedPayload(
          res.room,
          res.player.playerId,
          res.reconnectToken,
          res.player.pos,
          roomManager
        )
      );
      for (const vp of commsManager.getActiveVoicePeers(res.room)) {
        socket.emit(SERVER_EVENTS.VOICE_PEER_STATE, vp);
      }
      emitRoomUpdated(res.room);
    });

    socket.on(CLIENT_EVENTS.ROOM_LEAVE, () => {
      const preBound = roomManager.getBindingBySocket(socket.id);
      if (preBound) { combatManager.disconnect(preBound.room.roomId, preBound.player.playerId);
        io.to(preBound.room.roomId).emit(SERVER_EVENTS.COMBAT_STATE, null); }
      const bound = roomManager.leaveRoom(socket.id);
      if (!bound) return;
      const clearedVoice = commsManager.removePlayer(bound.removedPlayerId);
      if (clearedVoice && !bound.roomDeleted) {
        io.to(bound.room.roomId).emit(SERVER_EVENTS.VOICE_PEER_STATE, clearedVoice);
      }
      if (preBound && !bound.roomDeleted) {
        io.to(bound.room.roomId).emit(
          SERVER_EVENTS.CHAT_MESSAGE,
          commsManager.buildSystemMessage('system', `${preBound.player.displayName} left the campus`)
        );
      }
      void socket.leave(bound.room.roomId);
      socket.emit(SERVER_EVENTS.ROOM_LEFT, { roomId: bound.room.roomId });
      if (!bound.roomDeleted) {
        emitRoomUpdated(bound.room);
      }
    });

    socket.on(CLIENT_EVENTS.PLAYER_UPDATE, (raw: unknown) => {
      if (!rateLimiter.checkPayloadSize(raw)) return;
      if (!rateLimiter.allowPlayerUpdate(socket.id)) return;

      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      if (combatManager.isParticipant(bound.room.roomId, bound.player.playerId)) return;

      const validated = validatePlayerUpdatePayload(raw);
      if (!validated) return;

      if (bound.player.isSitting && !validated.isSitting) {
        roomManager.worlds.standFromAnySeat(bound.room.world, bound.player);
      }
      roomManager.players.applyPlayerUpdate(bound.player, validated);
    });

    socket.on(CLIENT_EVENTS.PLAYER_PING, (raw: PingRequestPayload) => {
      if (!guardMessage(raw)) return;
      if (!raw || typeof raw.clientTimeMs !== 'number' || !Number.isFinite(raw.clientTimeMs)) {
        return;
      }
      const nowMs = Date.now();
      const bound = roomManager.getBindingBySocket(socket.id);
      if (bound) {
        const estimatedRtt = Math.max(0, Math.min(2000, nowMs - raw.clientTimeMs));
        if (estimatedRtt >= 0 && estimatedRtt <= 1500) {
          bound.player.pingMs =
            bound.player.pingMs === 0
              ? Math.round(estimatedRtt)
              : Math.round(bound.player.pingMs * 0.7 + estimatedRtt * 0.3);
        }
      }
      socket.emit(SERVER_EVENTS.PLAYER_PONG, {
        clientTimeMs: raw.clientTimeMs,
        serverTimeMs: nowMs,
      });
    });

    socket.on(CLIENT_EVENTS.WORLD_TOGGLE_DOOR, (raw: DoorToggleRequest) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const doorId = sanitizeDoorId(raw?.doorId);
      if (!doorId) {
        emitError(socket, 'INVALID_INTERACTABLE', 'Invalid door identifier');
        return;
      }
      const res = roomManager.worlds.toggleDoor(bound.room.world, doorId, bound.player.pos);
      if (!res.ok) {
        emitError(
          socket,
          res.code,
          res.code === 'TOO_FAR' ? 'Move closer to use that door' : 'Invalid door'
        );
        return;
      }
      socket.emit(SERVER_EVENTS.WORLD_INTERACTION_ACK, {
        ok: true,
        kind: 'door',
        targetId: doorId,
        doorOpen: res.open,
      } satisfies WorldInteractionAckPayload);
    });

    socket.on(CLIENT_EVENTS.WORLD_SIT_REQUEST, (raw: SitRequest) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const seatId = sanitizeSeatId(raw?.seatId);
      if (!seatId) {
        emitError(socket, 'INVALID_INTERACTABLE', 'Invalid seat identifier');
        return;
      }
      const res = roomManager.worlds.trySit(bound.room.world, seatId, bound.player);
      if (!res.ok) {
        emitError(socket, res.code, res.message);
        socket.emit(SERVER_EVENTS.WORLD_INTERACTION_ACK, {
          ok: false,
          kind: 'sit',
          targetId: seatId,
          message: res.message,
        } satisfies WorldInteractionAckPayload);
        return;
      }
      socket.emit(SERVER_EVENTS.WORLD_INTERACTION_ACK, {
        ok: true,
        kind: 'sit',
        targetId: seatId,
        seatPos: res.seatPos,
        seatYaw: res.seatYaw,
      } satisfies WorldInteractionAckPayload);
    });

    socket.on(CLIENT_EVENTS.WORLD_STAND_REQUEST, () => {
      if (!guardMessage({})) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const prevSeat = roomManager.worlds.standFromAnySeat(bound.room.world, bound.player);
      socket.emit(SERVER_EVENTS.WORLD_INTERACTION_ACK, {
        ok: true,
        kind: 'stand',
        targetId: prevSeat ?? '',
      } satisfies WorldInteractionAckPayload);
    });

    socket.on(CLIENT_EVENTS.WORLD_NPC_INTERACT, (raw: NpcInteractRequest) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const npcId = sanitizeNpcId(raw?.npcId);
      if (!npcId) {
        emitError(socket, 'INVALID_INTERACTABLE', 'Invalid NPC identifier');
        return;
      }
      const res = roomManager.worlds.npcs.interactWithNpc(
        bound.room.world.npcSim,
        npcId,
        bound.player.playerId,
        bound.player.pos
      );
      if (!res.ok) {
        emitError(
          socket,
          res.code,
          res.code === 'TOO_FAR' ? 'Move closer to talk' : 'NPC not found'
        );
        return;
      }
      socket.emit(SERVER_EVENTS.WORLD_NPC_DIALOGUE, res.dialogue);
    });

    socket.on(CLIENT_EVENTS.VEHICLE_MOUNT_REQUEST, (raw: VehicleMountRequest) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const vehicleId = sanitizeVehicleId(raw?.vehicleId);
      const seatRole = sanitizeSeatRole(raw?.seatRole);
      if (!vehicleId || !seatRole) {
        emitError(socket, 'INVALID_VEHICLE', 'Invalid vehicle or seat selection');
        return;
      }
      if (
        roomManager.worlds.races.isPlayerLockedInRace(bound.room.world.race, bound.player.playerId) ||
        roomManager.worlds.races.isVehicleLockedInRace(bound.room.world.race, vehicleId)
      ) {
        emitError(socket, 'RACE_IN_PROGRESS', 'Cannot switch or enter race vehicles during an active race');
        return;
      }

      const res = roomManager.worlds.vehicles.tryMount({
        roomVeh: bound.room.world.vehicleSim,
        vehicleId,
        requestedSeat: seatRole,
        player: bound.player,
        beforeClaim: (pl) => {
          roomManager.worlds.standFromAnySeat(bound.room.world, pl);
          roomManager.worlds.npcs.clearPlayerInteraction(bound.room.world.npcSim, pl.playerId);
        },
      });

      if (!res.ok) {
        emitError(socket, res.code, res.message);
        socket.emit(SERVER_EVENTS.VEHICLE_MOUNT_ACK, {
          ok: false,
          vehicleId,
          isDriver: false,
          message: res.message,
        } satisfies VehicleMountAckPayload);
        return;
      }

      socket.emit(SERVER_EVENTS.VEHICLE_MOUNT_ACK, {
        ok: true,
        vehicleId: res.vehicleId,
        seatRole: res.seatRole,
        isDriver: res.isDriver,
        vehiclePos: res.vehiclePos,
        vehicleYaw: res.vehicleYaw,
      } satisfies VehicleMountAckPayload);
      emitRoomUpdated(bound.room);
    });

    socket.on(CLIENT_EVENTS.VEHICLE_DISMOUNT_REQUEST, () => {
      if (!guardMessage({})) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      if (roomManager.worlds.races.isPlayerLockedInRace(bound.room.world.race, bound.player.playerId)) {
        emitError(socket, 'RACE_IN_PROGRESS', 'Cannot dismount during an active race');
        return;
      }
      const res = roomManager.worlds.vehicles.tryDismount(
        bound.room.world.vehicleSim,
        bound.player,
        false
      );
      if (!res.ok) {
        emitError(socket, res.code, res.message);
        socket.emit(SERVER_EVENTS.VEHICLE_DISMOUNT_ACK, {
          ok: false,
          vehicleId: bound.player.vehicleId ?? '',
          message: res.message,
        } satisfies VehicleDismountAckPayload);
        return;
      }
      socket.emit(SERVER_EVENTS.VEHICLE_DISMOUNT_ACK, {
        ok: true,
        vehicleId: res.vehicleId,
        exitPos: res.exitPos,
      } satisfies VehicleDismountAckPayload);
      emitRoomUpdated(bound.room);
    });

    socket.on(CLIENT_EVENTS.VEHICLE_DRIVER_INPUT, (raw: unknown) => {
      if (!rateLimiter.checkPayloadSize(raw)) return;
      if (!rateLimiter.allowPlayerUpdate(socket.id)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const validated = validateVehicleDriverInputPayload(raw);
      if (!validated) return;
      const res = roomManager.worlds.vehicles.applyDriverInput(
        bound.room.world.vehicleSim,
        bound.player,
        validated,
        bound.room.players.values()
      );
      if (!res.accepted && res.reason === 'not_driver') {
        emitError(socket, 'NOT_VEHICLE_DRIVER', 'Only the assigned driver can control this vehicle');
      }
    });

    socket.on(CLIENT_EVENTS.VEHICLE_RESET_REQUEST, (raw: VehicleResetRequest) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const vehicleId = sanitizeVehicleId(raw?.vehicleId);
      if (!vehicleId) {
        emitError(socket, 'INVALID_VEHICLE', 'Invalid vehicle identifier');
        return;
      }
      if (
        roomManager.worlds.races.isPlayerLockedInRace(bound.room.world.race, bound.player.playerId) ||
        roomManager.worlds.races.isVehicleLockedInRace(bound.room.world.race, vehicleId)
      ) {
        emitError(socket, 'RACE_EXPLOIT_REJECTED', 'Vehicle reset is disabled during competitive multiplayer races');
        return;
      }
      const res = roomManager.worlds.vehicles.resetVehicle(
        bound.room.world.vehicleSim,
        vehicleId,
        bound.player,
        bound.room.players.values()
      );
      if (!res.ok) {
        emitError(socket, res.code, res.message);
      }
    });

    socket.on(CLIENT_EVENTS.VEHICLE_HORN, (raw: VehicleHornPayload) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const vehicleId = sanitizeVehicleId(raw?.vehicleId);
      if (!vehicleId) return;
      const rec = bound.room.world.vehicleSim.vehicles.get(vehicleId);
      if (!rec || rec.state.driverId !== bound.player.playerId) return;
      io.to(bound.room.roomId).emit(SERVER_EVENTS.VEHICLE_HORN_EVENT, {
        vehicleId,
        kind: rec.config.kind,
        pos: [...rec.state.pos],
      } satisfies VehicleHornBroadcastPayload);
    });

    socket.on(CLIENT_EVENTS.WORLD_RESYNC_REQUEST, () => {
      if (!guardMessage({})) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      socket.emit(SERVER_EVENTS.WORLD_SNAPSHOT, gameLoop.buildResyncSnapshot(bound.room));
    });

    const emitRaceUpdate = (room: GameRoom) => {
      room.world.race.dirty = false;
      io.to(room.roomId).emit(
        SERVER_EVENTS.RACE_STATE,
        roomManager.worlds.races.getSnapshot(room.world.race)
      );
      emitRoomUpdated(room);
    };

    socket.on(CLIENT_EVENTS.RACE_CREATE, (raw: RaceCreateRequest) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const raceId = sanitizeRaceId(raw?.raceId);
      if (!raceId) {
        emitError(socket, 'RACE_NOT_FOUND', 'Invalid or locked race event');
        return;
      }
      const preferredVeh = raw?.vehicleId ? sanitizeVehicleId(raw.vehicleId) ?? undefined : undefined;
      const res = roomManager.worlds.races.createRace({
        race: bound.room.world.race,
        raceId,
        lapCount: sanitizeLapCount(raw?.lapCount, 1),
        preferredVehicleId: preferredVeh,
        player: bound.player,
        roomVeh: bound.room.world.vehicleSim,
        vehicleMgr: roomManager.worlds.vehicles,
        beforeClaim: (pl) => {
          roomManager.worlds.standFromAnySeat(bound.room.world, pl);
          roomManager.worlds.npcs.clearPlayerInteraction(bound.room.world.npcSim, pl.playerId);
        },
      });
      if (!res.ok) {
        emitError(socket, res.code, res.message);
        return;
      }
      emitRaceUpdate(bound.room);
    });

    socket.on(CLIENT_EVENTS.RACE_JOIN, (raw: RaceJoinRequest) => {
      if (!guardMessage(raw ?? {})) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const preferredVeh = raw?.vehicleId ? sanitizeVehicleId(raw.vehicleId) ?? undefined : undefined;
      const res = roomManager.worlds.races.joinRace({
        race: bound.room.world.race,
        preferredVehicleId: preferredVeh,
        player: bound.player,
        roomVeh: bound.room.world.vehicleSim,
        vehicleMgr: roomManager.worlds.vehicles,
        beforeClaim: (pl) => {
          roomManager.worlds.standFromAnySeat(bound.room.world, pl);
          roomManager.worlds.npcs.clearPlayerInteraction(bound.room.world.npcSim, pl.playerId);
        },
      });
      if (!res.ok) {
        emitError(socket, res.code, res.message);
        return;
      }
      emitRaceUpdate(bound.room);
    });

    socket.on(CLIENT_EVENTS.RACE_READY, (raw: RaceReadyRequest) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const res = roomManager.worlds.races.setReady(
        bound.room.world.race,
        bound.player.playerId,
        Boolean(raw?.ready)
      );
      if (!res.ok) {
        emitError(socket, res.code, res.message);
        return;
      }
      emitRaceUpdate(bound.room);
    });

    socket.on(CLIENT_EVENTS.RACE_START, () => {
      if (!guardMessage({})) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const res = roomManager.worlds.races.startRace({
        race: bound.room.world.race,
        playerId: bound.player.playerId,
        roomVeh: bound.room.world.vehicleSim,
        allPlayers: bound.room.players.values(),
      });
      if (!res.ok) {
        emitError(socket, res.code, res.message);
        return;
      }
      emitRaceUpdate(bound.room);
    });

    socket.on(CLIENT_EVENTS.RACE_LEAVE, () => {
      if (!guardMessage({})) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      roomManager.worlds.races.leaveRace(bound.room.world.race, bound.player.playerId);
      emitRaceUpdate(bound.room);
    });

    socket.on(CLIENT_EVENTS.RACE_CANCEL, () => {
      if (!guardMessage({})) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const res = roomManager.worlds.races.cancelRace(
        bound.room.world.race,
        bound.player.playerId
      );
      if (!res.ok) {
        emitError(socket, 'UNAUTHORIZED_ACTION', 'Only the race host can cancel');
        return;
      }
      emitRaceUpdate(bound.room);
    });

    socket.on(CLIENT_EVENTS.RACE_REMATCH, () => {
      if (!guardMessage({})) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const res = roomManager.worlds.races.rematch(
        bound.room.world.race,
        bound.player.playerId,
        bound.room.players.values()
      );
      if (!res.ok) {
        emitError(socket, 'RACE_NOT_FOUND', 'Cannot start rematch right now');
        return;
      }
      emitRaceUpdate(bound.room);
    });

    // ---- M5: Text Chat, Quick Comms & WebRTC Voice Signaling ----
    socket.on(CLIENT_EVENTS.CHAT_SEND, (raw: ChatSendRequest) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const channel = raw?.channel === 'nearby' ? 'nearby' : 'group';
      const text = sanitizeChatText(raw?.text);
      if (!text) {
        emitError(socket, 'INVALID_PAYLOAD', 'Message must be 1–240 characters');
        return;
      }
      if (!commsManager.canSendChat(bound.player.playerId)) {
        emitError(socket, 'RATE_LIMITED', 'Sending chat messages too quickly');
        return;
      }
      const msg = commsManager.buildPlayerChatMessage({
        channel,
        sender: bound.player,
        text,
      });
      for (const target of commsManager.getRecipientsForChat(bound.room, bound.player, channel)) {
        if (target.socketId) io.to(target.socketId).emit(SERVER_EVENTS.CHAT_MESSAGE, msg);
      }
    });

    socket.on(CLIENT_EVENTS.QUICK_COMM_SEND, (raw: QuickCommRequest) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const presetId = sanitizeQuickCommId(raw?.presetId);
      if (!presetId) {
        emitError(socket, 'INVALID_PAYLOAD', 'Invalid quick communication preset');
        return;
      }
      if (!commsManager.canSendQuickComm(bound.player.playerId)) {
        emitError(socket, 'RATE_LIMITED', 'Wait a moment before sending another quick message');
        return;
      }
      const msg = commsManager.buildQuickCommMessage(bound.player, presetId);
      io.to(bound.room.roomId).emit(SERVER_EVENTS.CHAT_MESSAGE, msg);
    });

    socket.on(CLIENT_EVENTS.VOICE_JOIN, (raw: VoiceJoinRequest) => {
      if (!guardMessage(raw ?? {})) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const channel = sanitizeVoiceChannel(raw?.channel) ?? 'nearby';
      socket.emit(SERVER_EVENTS.VOICE_CONFIG, commsManager.getVoiceConfig());
      for (const peerVoice of commsManager.getActiveVoicePeers(bound.room)) {
        if (peerVoice.playerId !== bound.player.playerId) {
          socket.emit(SERVER_EVENTS.VOICE_PEER_STATE, peerVoice);
        }
      }
      const st = commsManager.setVoiceActive(bound.player.playerId, true, channel, false, false);
      io.to(bound.room.roomId).emit(SERVER_EVENTS.VOICE_PEER_STATE, st);
    });

    socket.on(CLIENT_EVENTS.VOICE_LEAVE, () => {
      if (!guardMessage({})) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const st = commsManager.setVoiceActive(bound.player.playerId, false, 'nearby', false, true);
      io.to(bound.room.roomId).emit(SERVER_EVENTS.VOICE_PEER_STATE, st);
    });

    socket.on(CLIENT_EVENTS.VOICE_STATE, (raw: VoiceStateUpdate) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const channel = sanitizeVoiceChannel(raw?.channel) ?? 'nearby';
      const st = commsManager.setVoiceActive(
        bound.player.playerId,
        true,
        channel,
        Boolean(raw?.isSpeaking),
        Boolean(raw?.isMuted)
      );
      io.to(bound.room.roomId).emit(SERVER_EVENTS.VOICE_PEER_STATE, st);
    });

    socket.on(CLIENT_EVENTS.VOICE_OFFER, (raw: unknown) => {
      if (!guardMessage(raw, 20480)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const validated = validateVoiceSdp(raw);
      if (!validated || validated.sdp.type !== 'offer') {
        emitError(socket, 'INVALID_PAYLOAD', 'Malformed WebRTC offer');
        return;
      }
      const target = bound.room.players.get(validated.targetPlayerId);
      if (!target || !target.socketId || target.playerId === bound.player.playerId) return;
      io.to(target.socketId).emit(SERVER_EVENTS.VOICE_OFFER, {
        fromPlayerId: bound.player.playerId,
        sdp: validated.sdp,
      });
    });

    socket.on(CLIENT_EVENTS.VOICE_ANSWER, (raw: unknown) => {
      if (!guardMessage(raw, 20480)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const validated = validateVoiceSdp(raw);
      if (!validated || validated.sdp.type !== 'answer') {
        emitError(socket, 'INVALID_PAYLOAD', 'Malformed WebRTC answer');
        return;
      }
      const target = bound.room.players.get(validated.targetPlayerId);
      if (!target || !target.socketId || target.playerId === bound.player.playerId) return;
      io.to(target.socketId).emit(SERVER_EVENTS.VOICE_ANSWER, {
        fromPlayerId: bound.player.playerId,
        sdp: validated.sdp,
      });
    });

    socket.on(CLIENT_EVENTS.VOICE_ICE, (raw: unknown) => {
      if (!guardMessage(raw, 4096)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      const validated = validateVoiceIce(raw);
      if (!validated) {
        emitError(socket, 'INVALID_PAYLOAD', 'Malformed ICE candidate');
        return;
      }
      const target = bound.room.players.get(validated.targetPlayerId);
      if (!target || !target.socketId || target.playerId === bound.player.playerId) return;
      io.to(target.socketId).emit(SERVER_EVENTS.VOICE_ICE, {
        fromPlayerId: bound.player.playerId,
        candidate: validated.candidate,
      });
    });

    socket.on(CLIENT_EVENTS.WORLD_SET_WEATHER, (raw: SetWeatherRequest) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound) return;
      if (bound.room.hostPlayerId !== bound.player.playerId) {
        emitError(socket, 'UNAUTHORIZED_ACTION', 'Only the room host can change session weather');
        return;
      }
      const weatherMode = sanitizeWeatherMode(raw?.weatherMode);
      if (!weatherMode) {
        emitError(socket, 'INVALID_PAYLOAD', 'Unsupported weather mode');
        return;
      }
      roomManager.worlds.setWeather(bound.room.world, weatherMode);
    });

    socket.on(CLIENT_EVENTS.COOP_STORY_ACTION, (raw: { kind?: string; targetId?: string; optionId?: string }) => {
      if (!guardMessage(raw)) return;
      const bound = roomManager.getBindingBySocket(socket.id);
      if (!bound || !raw || typeof raw.kind !== 'string') {
        emitError(socket, 'INVALID_PAYLOAD', 'Invalid cooperative story action');
        return;
      }
      const res = roomManager.coopStory.handleAction(bound.room, bound.player.playerId, {
        kind: raw.kind as 'start' | 'stop' | 'ack_conversation' | 'clue_found' | 'advance_confrontation' | 'vote_decision',
        targetId: typeof raw.targetId === 'string' ? raw.targetId.slice(0, 64) : undefined,
        optionId: typeof raw.optionId === 'string' ? raw.optionId.slice(0, 64) : undefined,
      });
      if (!res.ok) {
        emitError(socket, 'UNAUTHORIZED_ACTION', res.error ?? 'Action rejected');
        return;
      }
      io.to(bound.room.roomId).emit(SERVER_EVENTS.COOP_STORY_STATE, bound.room.world.coopStory);
    });

    socket.on('disconnect', () => {
      const preBound = roomManager.getBindingBySocket(socket.id);
      if (preBound) { combatManager.disconnect(preBound.room.roomId, preBound.player.playerId);
        io.to(preBound.room.roomId).emit(SERVER_EVENTS.COMBAT_STATE, null); }
      rateLimiter.remove(socket.id);
      const room = roomManager.markSocketDisconnected(socket.id);
      if (room) {
        emitRoomUpdated(room);
      }
    });
  });

  const shutdown = async () => {
    clearInterval(combatTimer);
    gameLoop.stop();
    io.emit(SERVER_EVENTS.ROOM_ERROR, {
      code: 'SERVER_SHUTTING_DOWN',
      message: 'Multiplayer server is restarting or shutting down',
    } satisfies MultiplayerErrorPayload);
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
  };

  return { io, roomManager, gameLoop, shutdown };
}
