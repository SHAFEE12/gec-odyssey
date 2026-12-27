import {
  INTERP_DELAY_MS,
  MAX_EXTRAPOLATION_MS,
  MAX_SNAPSHOT_BUFFER_SIZE,
} from '../../shared/multiplayer/protocol';
import { RemotePlayerState, SupportedAnimState } from '../../shared/multiplayer/types';

export interface SnapshotSample {
  seq: number;
  serverTimeMs: number;
  receivedAtMs: number;
  pos: [number, number, number];
  yaw: number;
  vel: [number, number, number];
  animState: SupportedAnimState;
  isGrounded: boolean;
  isSprinting: boolean;
  isSitting: boolean;
  isPaused: boolean;
  connectionStatus: 'connected' | 'reconnecting';
  interiorBuildingId: string | null;
}

export interface SampledRemotePose {
  pos: [number, number, number];
  yaw: number;
  vel: [number, number, number];
  animState: SupportedAnimState;
  isGrounded: boolean;
  isSprinting: boolean;
  isSitting: boolean;
  isPaused: boolean;
  connectionStatus: 'connected' | 'reconnecting';
  interiorBuildingId: string | null;
  extrapolating: boolean;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Bounded per-player snapshot buffer with sequence/duplicate filtering,
 * smoothed server-clock offset estimation, position/rotation interpolation,
 * and clamped short-horizon extrapolation.
 */
export class SnapshotBuffer {
  private readonly buffers = new Map<string, SnapshotSample[]>();
  private readonly lastSeqByPlayer = new Map<string, number>();
  private readonly interpDelayMs: number;
  private readonly maxExtrapolationMs: number;

  private serverOffsetMs: number | null = null;

  constructor(
    interpDelayMs = INTERP_DELAY_MS,
    maxExtrapolationMs = MAX_EXTRAPOLATION_MS
  ) {
    this.interpDelayMs = interpDelayMs;
    this.maxExtrapolationMs = maxExtrapolationMs;
  }

  public clear(): void {
    this.buffers.clear();
    this.lastSeqByPlayer.clear();
    this.serverOffsetMs = null;
  }

  public pruneMissingPlayers(activeIds: Set<string>): void {
    for (const id of Array.from(this.buffers.keys())) {
      if (!activeIds.has(id)) {
        this.buffers.delete(id);
        this.lastSeqByPlayer.delete(id);
      }
    }
  }

  public pushSample(
    player: RemotePlayerState,
    serverTimeMs: number,
    localNowMs: number
  ): boolean {
    const id = player.playerId;
    const prevSeq = this.lastSeqByPlayer.get(id) ?? -1;
    // Reject strictly older sequence numbers once updates have started arriving
    if (prevSeq > 0 && player.lastProcessedSeq < prevSeq) {
      return false;
    }

    let list = this.buffers.get(id);
    if (!list) {
      list = [];
      this.buffers.set(id, list);
    }

    if (list.length > 0 && serverTimeMs <= list[list.length - 1].serverTimeMs) {
      return false;
    }

    // Track smoothed serverTimeMs - localNowMs offset
    const instantOffset = serverTimeMs - localNowMs;
    if (this.serverOffsetMs === null) {
      this.serverOffsetMs = instantOffset;
    } else {
      // Guard against jump on large lag spike; blend gradually
      this.serverOffsetMs = this.serverOffsetMs * 0.85 + instantOffset * 0.15;
    }

    if (player.lastProcessedSeq > prevSeq) {
      this.lastSeqByPlayer.set(id, player.lastProcessedSeq);
    }

    list.push({
      seq: player.lastProcessedSeq,
      serverTimeMs,
      receivedAtMs: localNowMs,
      pos: [player.pos[0], player.pos[1], player.pos[2]],
      yaw: player.yaw,
      vel: [player.vel[0], player.vel[1], player.vel[2]],
      animState: player.animState,
      isGrounded: player.isGrounded,
      isSprinting: player.isSprinting,
      isSitting: player.isSitting,
      isPaused: player.isPaused,
      connectionStatus: player.connectionStatus,
      interiorBuildingId: player.interiorBuildingId,
    });

    while (list.length > MAX_SNAPSHOT_BUFFER_SIZE) {
      list.shift();
    }
    return true;
  }

  public samplePlayer(playerId: string, localNowMs: number): SampledRemotePose | null {
    const list = this.buffers.get(playerId);
    if (!list || list.length === 0) return null;

    if (list.length === 1 || this.serverOffsetMs === null) {
      const only = list[list.length - 1];
      return {
        pos: [only.pos[0], only.pos[1], only.pos[2]],
        yaw: only.yaw,
        vel: [only.vel[0], only.vel[1], only.vel[2]],
        animState: only.animState,
        isGrounded: only.isGrounded,
        isSprinting: only.isSprinting,
        isSitting: only.isSitting,
        isPaused: only.isPaused,
        connectionStatus: only.connectionStatus,
        interiorBuildingId: only.interiorBuildingId,
        extrapolating: false,
      };
    }

    const renderServerMs = localNowMs + this.serverOffsetMs - this.interpDelayMs;
    const first = list[0];
    const last = list[list.length - 1];

    if (renderServerMs <= first.serverTimeMs) {
      return {
        pos: [first.pos[0], first.pos[1], first.pos[2]],
        yaw: first.yaw,
        vel: [first.vel[0], first.vel[1], first.vel[2]],
        animState: first.animState,
        isGrounded: first.isGrounded,
        isSprinting: first.isSprinting,
        isSitting: first.isSitting,
        isPaused: first.isPaused,
        connectionStatus: first.connectionStatus,
        interiorBuildingId: first.interiorBuildingId,
        extrapolating: false,
      };
    }

    if (renderServerMs >= last.serverTimeMs) {
      const aheadMs = Math.min(this.maxExtrapolationMs, renderServerMs - last.serverTimeMs);
      const aheadSec = aheadMs / 1000;
      const damp = aheadMs > 60 ? 0.5 : 1.0;
      return {
        pos: [
          last.pos[0] + last.vel[0] * aheadSec * damp,
          last.pos[1] + last.vel[1] * aheadSec * 0.5,
          last.pos[2] + last.vel[2] * aheadSec * damp,
        ],
        yaw: last.yaw,
        vel: [last.vel[0], last.vel[1], last.vel[2]],
        animState: aheadMs >= this.maxExtrapolationMs ? 'idle' : last.animState,
        isGrounded: last.isGrounded,
        isSprinting: last.isSprinting,
        isSitting: last.isSitting,
        isPaused: last.isPaused,
        connectionStatus: last.connectionStatus,
        interiorBuildingId: last.interiorBuildingId,
        extrapolating: aheadMs > 2,
      };
    }

    // Find bracketing pair [s0, s1]
    for (let i = 0; i < list.length - 1; i++) {
      const s0 = list[i];
      const s1 = list[i + 1];
      if (renderServerMs >= s0.serverTimeMs && renderServerMs <= s1.serverTimeMs) {
        const span = Math.max(1, s1.serverTimeMs - s0.serverTimeMs);
        const alpha = Math.max(0, Math.min(1, (renderServerMs - s0.serverTimeMs) / span));
        const active = alpha > 0.35 ? s1 : s0;
        return {
          pos: [
            s0.pos[0] + (s1.pos[0] - s0.pos[0]) * alpha,
            s0.pos[1] + (s1.pos[1] - s0.pos[1]) * alpha,
            s0.pos[2] + (s1.pos[2] - s0.pos[2]) * alpha,
          ],
          yaw: lerpAngle(s0.yaw, s1.yaw, alpha),
          vel: [
            s0.vel[0] + (s1.vel[0] - s0.vel[0]) * alpha,
            s0.vel[1] + (s1.vel[1] - s0.vel[1]) * alpha,
            s0.vel[2] + (s1.vel[2] - s0.vel[2]) * alpha,
          ],
          animState: active.animState,
          isGrounded: active.isGrounded,
          isSprinting: active.isSprinting,
          isSitting: active.isSitting,
          isPaused: active.isPaused,
          connectionStatus: active.connectionStatus,
          interiorBuildingId: active.interiorBuildingId,
          extrapolating: false,
        };
      }
    }

    return null;
  }

  public getBufferSize(playerId: string): number {
    return this.buffers.get(playerId)?.length ?? 0;
  }

  public getTotalBufferCount(): number {
    let total = 0;
    for (const list of this.buffers.values()) {
      total += list.length;
    }
    return total;
  }
}
