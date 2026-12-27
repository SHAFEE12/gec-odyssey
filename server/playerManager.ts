import {
  CAMPUS_SPAWN_SLOTS,
  MAX_PLAYER_SPEED_MS,
  MAX_TELEPORT_SLACK_M,
  PLAYER_ACCENT_PALETTE,
  RECONCILE_THRESHOLD_M,
  STALE_INPUT_IDLE_MS,
} from '../shared/multiplayer/protocol';
import {
  AppearanceSummary,
  PlayerInputStateUpdate,
  RemotePlayerState,
} from '../shared/multiplayer/types';
import {
  clampToWorldBounds,
  computeAppearanceId,
  isWithinWorldBounds,
  sanitizeAppearanceSummary,
  sanitizeDisplayName,
} from '../shared/multiplayer/validation';

export interface ServerPlayerEntity extends RemotePlayerState {
  displayName: string;
  accentColor: string;
  appearance: AppearanceSummary;
  roomId: string;
  socketId: string | null;
  lastUpdateReceivedMs: number;
  lastClientTimeMs: number;
  disconnectedAtMs: number | null;
  pendingCorrection: [number, number, number] | null;
}

export interface UpdateValidationResult {
  accepted: boolean;
  reason?: 'stale_seq' | 'stale_timestamp' | 'speed_violation' | 'bounds_clamped';
  correctedPos?: [number, number, number];
}

export class PlayerManager {
  public createPlayer(params: {
    playerId: string;
    roomId: string;
    socketId: string;
    slotIndex: number;
    displayName: unknown;
    appearance: unknown;
    nowMs?: number;
  }): ServerPlayerEntity {
    const nowMs = params.nowMs ?? Date.now();
    const spawn = CAMPUS_SPAWN_SLOTS[params.slotIndex % CAMPUS_SPAWN_SLOTS.length];
    const appearance: AppearanceSummary = sanitizeAppearanceSummary(params.appearance);
    const displayName = sanitizeDisplayName(params.displayName);

    return {
      playerId: params.playerId,
      roomId: params.roomId,
      socketId: params.socketId,
      displayName,
      pos: [spawn[0], spawn[1], spawn[2]],
      yaw: 0,
      vel: [0, 0, 0],
      moveDir: [0, 0],
      animState: 'idle',
      isGrounded: true,
      isSprinting: false,
      isSitting: false,
      isPaused: false,
      connectionStatus: 'connected',
      appearanceId: computeAppearanceId(appearance),
      appearance,
      accentColor: PLAYER_ACCENT_PALETTE[params.slotIndex % PLAYER_ACCENT_PALETTE.length],
      interiorBuildingId: null,
      vehicleId: null,
      seatRole: null,
      lastProcessedSeq: 0,
      pingMs: 0,
      lastUpdateReceivedMs: nowMs,
      lastClientTimeMs: 0,
      disconnectedAtMs: null,
      pendingCorrection: null,
    };
  }

  /**
   * Validates sequence numbers, timestamps, world bounds, and bounded displacement speed.
   * Explicitly records corrections when client deviates past RECONCILE_THRESHOLD_M.
   */
  public applyPlayerUpdate(
    player: ServerPlayerEntity,
    update: PlayerInputStateUpdate,
    nowMs = Date.now()
  ): UpdateValidationResult {
    // Reject duplicate / stale sequence numbers
    if (update.seq <= player.lastProcessedSeq) {
      return { accepted: false, reason: 'stale_seq' };
    }
    // Reject strictly older client timestamps
    if (player.lastClientTimeMs > 0 && update.clientTimeMs + 25 < player.lastClientTimeMs) {
      return { accepted: false, reason: 'stale_timestamp' };
    }

    const elapsedSec = Math.max(
      update.dtSec,
      Math.min(0.65, (nowMs - player.lastUpdateReceivedMs) / 1000)
    );
    const inBounds = isWithinWorldBounds(update.pos);
    const targetPos = inBounds ? update.pos : clampToWorldBounds(update.pos);

    const dx = targetPos[0] - player.pos[0];
    const dy = targetPos[1] - player.pos[1];
    const dz = targetPos[2] - player.pos[2];
    const horizDist = Math.hypot(dx, dz);
    const maxHorizDist = MAX_PLAYER_SPEED_MS * Math.max(0.05, elapsedSec) + MAX_TELEPORT_SLACK_M;
    const maxVertDist = 26 * Math.max(0.05, elapsedSec) + 5.0;

    if (horizDist > maxHorizDist || Math.abs(dy) > maxVertDist) {
      // Reject teleportation; reconcile client back to server-authoritative position
      player.lastProcessedSeq = update.seq;
      player.lastUpdateReceivedMs = nowMs;
      player.pendingCorrection = [player.pos[0], player.pos[1], player.pos[2]];
      return {
        accepted: false,
        reason: 'speed_violation',
        correctedPos: player.pendingCorrection,
      };
    }

    if (player.vehicleId) {
      // Position & yaw are owned by the shared vehicle while seated
      player.lastProcessedSeq = update.seq;
      player.lastClientTimeMs = update.clientTimeMs;
      player.lastUpdateReceivedMs = nowMs;
      player.isPaused = update.isPaused;
      return { accepted: true };
    }

    player.pos = targetPos;
    player.yaw = update.yaw;
    player.vel = update.isPaused ? [0, 0, 0] : update.vel;
    player.moveDir = update.isPaused ? [0, 0] : update.moveDir;
    player.animState = update.isPaused ? 'idle' : update.animState;
    player.isGrounded = update.isGrounded;
    player.isSprinting = update.isPaused ? false : update.isSprinting;
    player.isSitting = update.isSitting;
    player.isPaused = update.isPaused;
    player.interiorBuildingId = update.interiorBuildingId;
    player.lastProcessedSeq = update.seq;
    player.lastClientTimeMs = update.clientTimeMs;
    player.lastUpdateReceivedMs = nowMs;

    if (!inBounds) {
      const distOut = Math.hypot(update.pos[0] - targetPos[0], update.pos[2] - targetPos[2]);
      if (distOut > RECONCILE_THRESHOLD_M) {
        player.pendingCorrection = targetPos;
      }
      return {
        accepted: true,
        reason: 'bounds_clamped',
        correctedPos: targetPos,
      };
    }

    return { accepted: true };
  }

  public enforceStaleIdle(player: ServerPlayerEntity, nowMs = Date.now()): void {
    if (nowMs - player.lastUpdateReceivedMs > STALE_INPUT_IDLE_MS) {
      player.vel = [0, 0, 0];
      player.moveDir = [0, 0];
      player.isSprinting = false;
      if (!player.isSitting) {
        player.animState = 'idle';
      }
    }
  }

  public toSnapshotState(player: ServerPlayerEntity): RemotePlayerState {
    // Omit static full appearance & displayName; quantize transforms to 0.01 m / 0.05 m/s
    const q2 = (v: number) => Math.round(v * 100) / 100;
    const qSpd = (v: number) => Math.round(v * 20) / 20;
    return {
      playerId: player.playerId,
      pos: [q2(player.pos[0]), q2(player.pos[1]), q2(player.pos[2])],
      yaw: q2(player.yaw),
      vel: [qSpd(player.vel[0]), qSpd(player.vel[1]), qSpd(player.vel[2])],
      moveDir: [q2(player.moveDir[0]), q2(player.moveDir[1])],
      animState: player.animState,
      isGrounded: player.isGrounded,
      isSprinting: player.isSprinting,
      isSitting: player.isSitting,
      isPaused: player.isPaused,
      connectionStatus: player.connectionStatus,
      appearanceId: player.appearanceId,
      interiorBuildingId: player.interiorBuildingId,
      vehicleId: player.vehicleId ?? null,
      seatRole: player.seatRole ?? null,
      lastProcessedSeq: player.lastProcessedSeq,
      pingMs: player.pingMs,
    };
  }
}
