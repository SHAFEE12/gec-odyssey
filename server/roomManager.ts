import crypto from 'node:crypto';
import {
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  MAX_ROOM_PLAYERS,
} from '../shared/multiplayer/protocol';
import { RoomParticipantSummary } from '../shared/multiplayer/types';
import { PlayerManager, ServerPlayerEntity } from './playerManager';
import { SessionManager } from './sessionManager';
import { RoomWorldState, WorldStateManager } from './worldStateManager';
import { CoopStoryManager } from './coopStoryManager';

export interface GameRoom {
  roomId: string;
  inviteCode: string;
  hostPlayerId: string;
  createdAtMs: number;
  emptySinceMs: number | null;
  players: Map<string, ServerPlayerEntity>;
  slotMap: Map<string, number>;
  world: RoomWorldState;
}

export class RoomManager {
  private readonly roomsById = new Map<string, GameRoom>();
  private readonly roomIdByCode = new Map<string, string>();
  private readonly socketIndex = new Map<string, { roomId: string; playerId: string }>();

  private readonly maxPlayersPerRoom: number;
  private readonly reconnectGraceMs: number;
  private readonly emptyRoomGraceMs: number;

  public readonly players: PlayerManager;
  public readonly sessions: SessionManager;
  public readonly worlds: WorldStateManager;
  public readonly coopStory: CoopStoryManager;

  constructor(params?: {
    maxPlayersPerRoom?: number;
    reconnectGraceMs?: number;
    emptyRoomGraceMs?: number;
  }) {
    this.maxPlayersPerRoom = params?.maxPlayersPerRoom ?? MAX_ROOM_PLAYERS;
    this.reconnectGraceMs = params?.reconnectGraceMs ?? 60_000;
    this.emptyRoomGraceMs = params?.emptyRoomGraceMs ?? 10_000;
    this.players = new PlayerManager();
    this.sessions = new SessionManager(this.reconnectGraceMs);
    this.worlds = new WorldStateManager();
    this.coopStory = new CoopStoryManager();
  }

  public getRoomCount(): number {
    return this.roomsById.size;
  }

  public getConnectedPlayerCount(): number {
    let count = 0;
    for (const room of this.roomsById.values()) {
      for (const p of room.players.values()) {
        if (p.connectionStatus === 'connected') count += 1;
      }
    }
    return count;
  }

  public getAllRooms(): IterableIterator<GameRoom> {
    return this.roomsById.values();
  }

  public getRoomById(roomId: string): GameRoom | undefined {
    return this.roomsById.get(roomId);
  }

  public getBindingBySocket(socketId: string): { room: GameRoom; player: ServerPlayerEntity } | null {
    const ref = this.socketIndex.get(socketId);
    if (!ref) return null;
    const room = this.roomsById.get(ref.roomId);
    if (!room) return null;
    const player = room.players.get(ref.playerId);
    if (!player) return null;
    return { room, player };
  }

  public createRoom(params: {
    socketId: string;
    displayName: unknown;
    appearance: unknown;
    nowMs?: number;
  }): { room: GameRoom; player: ServerPlayerEntity; reconnectToken: string } | { error: 'DUPLICATE_SESSION' } {
    if (this.socketIndex.has(params.socketId)) {
      return { error: 'DUPLICATE_SESSION' };
    }
    const nowMs = params.nowMs ?? Date.now();
    const roomId = crypto.randomUUID();
    const inviteCode = this.generateUniqueInviteCode();
    const playerId = this.sessions.createPlayerId();
    const reconnectToken = this.sessions.issueToken(playerId, roomId, nowMs);

    const player = this.players.createPlayer({
      playerId,
      roomId,
      socketId: params.socketId,
      slotIndex: 0,
      displayName: params.displayName,
      appearance: params.appearance,
      nowMs,
    });

    const room: GameRoom = {
      roomId,
      inviteCode,
      hostPlayerId: playerId,
      createdAtMs: nowMs,
      emptySinceMs: null,
      players: new Map([[playerId, player]]),
      slotMap: new Map([[playerId, 0]]),
      world: this.worlds.createInitialWorldState(),
    };

    this.roomsById.set(roomId, room);
    this.roomIdByCode.set(inviteCode, roomId);
    this.socketIndex.set(params.socketId, { roomId, playerId });
    return { room, player, reconnectToken };
  }

  public joinRoomByCode(params: {
    inviteCode: string;
    socketId: string;
    displayName: unknown;
    appearance: unknown;
    nowMs?: number;
  }):
    | { room: GameRoom; player: ServerPlayerEntity; reconnectToken: string }
    | { error: 'ROOM_NOT_FOUND' | 'ROOM_FULL' | 'DUPLICATE_SESSION' } {
    if (this.socketIndex.has(params.socketId)) {
      return { error: 'DUPLICATE_SESSION' };
    }
    const roomId = this.roomIdByCode.get(params.inviteCode);
    if (!roomId) return { error: 'ROOM_NOT_FOUND' };
    const room = this.roomsById.get(roomId);
    if (!room) return { error: 'ROOM_NOT_FOUND' };

    if (room.players.size >= this.maxPlayersPerRoom) {
      return { error: 'ROOM_FULL' };
    }

    const nowMs = params.nowMs ?? Date.now();
    const slotIndex = this.allocateSlot(room);
    const playerId = this.sessions.createPlayerId();
    const reconnectToken = this.sessions.issueToken(playerId, roomId, nowMs);

    const player = this.players.createPlayer({
      playerId,
      roomId,
      socketId: params.socketId,
      slotIndex,
      displayName: params.displayName,
      appearance: params.appearance,
      nowMs,
    });

    room.emptySinceMs = null;
    room.players.set(playerId, player);
    room.slotMap.set(playerId, slotIndex);
    this.socketIndex.set(params.socketId, { roomId, playerId });
    return { room, player, reconnectToken };
  }

  public reconnectPlayer(params: {
    roomId: string;
    playerId: string;
    reconnectToken: string;
    socketId: string;
    nowMs?: number;
  }):
    | { room: GameRoom; player: ServerPlayerEntity; reconnectToken: string }
    | { error: 'ROOM_NOT_FOUND' | 'INVALID_TOKEN' | 'DUPLICATE_SESSION' } {
    if (this.socketIndex.has(params.socketId)) {
      return { error: 'DUPLICATE_SESSION' };
    }
    const nowMs = params.nowMs ?? Date.now();
    const room = this.roomsById.get(params.roomId);
    if (!room) return { error: 'ROOM_NOT_FOUND' };

    if (!this.sessions.verifyToken(params.playerId, params.roomId, params.reconnectToken, nowMs)) {
      return { error: 'INVALID_TOKEN' };
    }

    const player = room.players.get(params.playerId);
    if (!player) return { error: 'ROOM_NOT_FOUND' };

    // Remove previous stale socket binding if one remained
    if (player.socketId && player.socketId !== params.socketId) {
      this.socketIndex.delete(player.socketId);
    }

    player.socketId = params.socketId;
    player.connectionStatus = 'connected';
    player.disconnectedAtMs = null;
    player.lastUpdateReceivedMs = nowMs;
    player.isPaused = false;
    room.emptySinceMs = null;

    this.socketIndex.set(params.socketId, { roomId: room.roomId, playerId: player.playerId });
    this.worlds.races.handlePlayerReconnect(room.world.race, player.playerId);
    const rotatedToken = this.sessions.issueToken(player.playerId, room.roomId, nowMs);
    return { room, player, reconnectToken: rotatedToken };
  }

  public markSocketDisconnected(socketId: string, nowMs = Date.now()): GameRoom | null {
    const ref = this.socketIndex.get(socketId);
    if (!ref) return null;
    this.socketIndex.delete(socketId);

    const room = this.roomsById.get(ref.roomId);
    if (!room) return null;
    const player = room.players.get(ref.playerId);
    if (!player) return null;

    if (player.socketId === socketId) {
      player.socketId = null;
      player.connectionStatus = 'reconnecting';
      player.disconnectedAtMs = nowMs;
      player.vel = [0, 0, 0];
      player.moveDir = [0, 0];
      player.isSprinting = false;
      player.isSitting = false;
      player.animState = 'idle';
      this.worlds.releasePlayerOwnership(room.world, player.playerId, player);
      this.sessions.refreshExpiry(player.playerId, nowMs);
    }

    if (this.countActiveConnected(room) === 0 && room.emptySinceMs === null) {
      room.emptySinceMs = nowMs;
    }
    return room;
  }

  public leaveRoom(socketId: string): { room: GameRoom; removedPlayerId: string; roomDeleted: boolean } | null {
    const ref = this.socketIndex.get(socketId);
    if (!ref) return null;
    this.socketIndex.delete(socketId);

    const room = this.roomsById.get(ref.roomId);
    if (!room) return null;
    this.worlds.releasePlayerOwnership(room.world, ref.playerId, room.players.get(ref.playerId));
    room.players.delete(ref.playerId);
    room.slotMap.delete(ref.playerId);
    this.sessions.revokePlayer(ref.playerId);

    if (room.players.size === 0) {
      this.deleteRoom(room);
      return { room, removedPlayerId: ref.playerId, roomDeleted: true };
    }

    if (room.hostPlayerId === ref.playerId) {
      this.electNextHost(room);
    }
    return { room, removedPlayerId: ref.playerId, roomDeleted: false };
  }

  /**
   * Prunes expired disconnected players and empty rooms, transferring host seamlessly if needed.
   */
  public pruneExpired(nowMs = Date.now()): GameRoom[] {
    this.sessions.pruneExpired(nowMs);
    const updatedRooms: GameRoom[] = [];

    for (const room of Array.from(this.roomsById.values())) {
      let roomMutated = false;

      for (const [playerId, player] of Array.from(room.players.entries())) {
        if (
          player.connectionStatus === 'reconnecting' &&
          player.disconnectedAtMs !== null &&
          nowMs - player.disconnectedAtMs > this.reconnectGraceMs
        ) {
          this.worlds.releasePlayerOwnership(room.world, playerId);
          room.players.delete(playerId);
          room.slotMap.delete(playerId);
          this.sessions.revokePlayer(playerId);
          roomMutated = true;
        }
      }

      if (room.players.size === 0) {
        if (room.emptySinceMs === null) {
          room.emptySinceMs = nowMs;
        }
        if (nowMs - room.emptySinceMs >= this.emptyRoomGraceMs) {
          this.deleteRoom(room);
          continue;
        }
      } else if (!room.players.has(room.hostPlayerId)) {
        this.electNextHost(room);
        roomMutated = true;
      }

      if (roomMutated) {
        updatedRooms.push(room);
      }
    }

    return updatedRooms;
  }

  public getParticipantSummaries(room: GameRoom): RoomParticipantSummary[] {
    const out: RoomParticipantSummary[] = [];
    for (const p of room.players.values()) {
      out.push({
        playerId: p.playerId,
        displayName: p.displayName,
        isHost: p.playerId === room.hostPlayerId,
        connectionStatus: p.connectionStatus,
        accentColor: p.accentColor,
        appearanceId: p.appearanceId,
        appearance: p.appearance,
        vehicleId: p.vehicleId ?? null,
        seatRole: p.seatRole ?? null,
        pingMs: p.pingMs,
        isPaused: p.isPaused,
      });
    }
    return out;
  }

  private electNextHost(room: GameRoom): void {
    for (const p of room.players.values()) {
      if (p.connectionStatus === 'connected') {
        room.hostPlayerId = p.playerId;
        return;
      }
    }
    const first = room.players.values().next().value;
    if (first) {
      room.hostPlayerId = first.playerId;
    }
  }

  private countActiveConnected(room: GameRoom): number {
    let n = 0;
    for (const p of room.players.values()) {
      if (p.connectionStatus === 'connected') n += 1;
    }
    return n;
  }

  private deleteRoom(room: GameRoom): void {
    this.roomIdByCode.delete(room.inviteCode);
    this.roomsById.delete(room.roomId);
    for (const p of room.players.values()) {
      if (p.socketId) this.socketIndex.delete(p.socketId);
      this.sessions.revokePlayer(p.playerId);
    }
  }

  private allocateSlot(room: GameRoom): number {
    const used = new Set(room.slotMap.values());
    for (let i = 0; i < this.maxPlayersPerRoom; i++) {
      if (!used.has(i)) return i;
    }
    return room.players.size % this.maxPlayersPerRoom;
  }

  private generateUniqueInviteCode(): string {
    for (let attempt = 0; attempt < 32; attempt++) {
      const bytes = crypto.randomBytes(INVITE_CODE_LENGTH);
      let code = '';
      for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
        code += INVITE_CODE_ALPHABET[bytes[i] % INVITE_CODE_ALPHABET.length];
      }
      if (!this.roomIdByCode.has(code)) {
        return code;
      }
    }
    throw new Error('Failed to generate unique invite code');
  }
}
