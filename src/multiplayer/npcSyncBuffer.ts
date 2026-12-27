import {
  INTERP_DELAY_MS,
  MAX_EXTRAPOLATION_MS,
  MAX_NPC_BUFFER_SIZE,
} from '../../shared/multiplayer/protocol';
import { NpcSnapshotState } from '../../shared/multiplayer/types';
import { NpcBehaviorState } from '../npc/npcTypes';

export interface NpcBufferSample {
  seq: number;
  serverTimeMs: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  state: NpcBehaviorState;
  destWpId: string;
  activity: string;
}

export interface SampledNpcState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  state: NpcBehaviorState;
  destWpId: string;
  activity: string;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Bounded per-NPC snapshot interpolation buffer supporting quantized delta patches,
 * smoothed server-clock offset, and smooth extrapolation/lerp across schedules & corridors.
 */
export class NpcSyncBuffer {
  private readonly buffers = new Map<string, NpcBufferSample[]>();
  private readonly latestById = new Map<string, NpcBufferSample>();
  private lastNpcSeq = -1;
  private serverOffsetMs: number | null = null;

  public clear(): void {
    this.buffers.clear();
    this.latestById.clear();
    this.lastNpcSeq = -1;
    this.serverOffsetMs = null;
  }

  public seedFull(
    npcs: ReadonlyArray<NpcSnapshotState>,
    serverTimeMs: number,
    localNowMs: number
  ): void {
    this.clear();
    this.serverOffsetMs = serverTimeMs - localNowMs;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      const sample: NpcBufferSample = {
        seq: 0,
        serverTimeMs,
        x: n.x,
        y: n.y,
        z: n.z,
        yaw: n.yaw,
        speed: n.speed,
        state: n.state,
        destWpId: n.destWpId,
        activity: n.activity ?? 'On campus',
      };
      this.buffers.set(n.id, [sample]);
      this.latestById.set(n.id, sample);
    }
  }

  public applyPatch(params: {
    npcs: ReadonlyArray<NpcSnapshotState>;
    npcSeq: number;
    serverTimeMs: number;
    localNowMs: number;
  }): boolean {
    if (params.npcSeq <= this.lastNpcSeq) {
      return false;
    }
    this.lastNpcSeq = params.npcSeq;

    const instantOffset = params.serverTimeMs - params.localNowMs;
    if (this.serverOffsetMs === null) {
      this.serverOffsetMs = instantOffset;
    } else {
      this.serverOffsetMs = this.serverOffsetMs * 0.85 + instantOffset * 0.15;
    }

    const patchedIds = new Set<string>();
    for (let i = 0; i < params.npcs.length; i++) {
      const n = params.npcs[i];
      patchedIds.add(n.id);
      const prev = this.latestById.get(n.id);
      const sample: NpcBufferSample = {
        seq: params.npcSeq,
        serverTimeMs: params.serverTimeMs,
        x: n.x,
        y: n.y,
        z: n.z,
        yaw: n.yaw,
        speed: n.speed,
        state: n.state,
        destWpId: n.destWpId,
        activity: n.activity ?? prev?.activity ?? 'On campus',
      };
      this.pushSampleForNpc(n.id, sample);
    }

    // Also advance stationary NPCs in buffer so their render timeline stays current
    for (const [id, prev] of this.latestById.entries()) {
      if (patchedIds.has(id)) continue;
      if (params.serverTimeMs - prev.serverTimeMs >= 450) {
        this.pushSampleForNpc(id, {
          ...prev,
          seq: params.npcSeq,
          serverTimeMs: params.serverTimeMs,
        });
      }
    }

    return true;
  }

  private pushSampleForNpc(id: string, sample: NpcBufferSample): void {
    this.latestById.set(id, sample);
    let list = this.buffers.get(id);
    if (!list) {
      list = [];
      this.buffers.set(id, list);
    }
    if (list.length > 0 && sample.serverTimeMs <= list[list.length - 1].serverTimeMs) {
      return;
    }
    list.push(sample);
    while (list.length > MAX_NPC_BUFFER_SIZE) {
      list.shift();
    }
  }

  public sampleNpc(id: string, localNowMs: number): SampledNpcState | null {
    const list = this.buffers.get(id);
    if (!list || list.length === 0) return null;

    if (list.length === 1 || this.serverOffsetMs === null) {
      const s = list[list.length - 1];
      return {
        x: s.x,
        y: s.y,
        z: s.z,
        yaw: s.yaw,
        speed: s.speed,
        state: s.state,
        destWpId: s.destWpId,
        activity: s.activity,
      };
    }

    const renderServerMs = localNowMs + this.serverOffsetMs - INTERP_DELAY_MS;
    const first = list[0];
    const last = list[list.length - 1];

    if (renderServerMs <= first.serverTimeMs) {
      return {
        x: first.x,
        y: first.y,
        z: first.z,
        yaw: first.yaw,
        speed: first.speed,
        state: first.state,
        destWpId: first.destWpId,
        activity: first.activity,
      };
    }

    if (renderServerMs >= last.serverTimeMs) {
      const aheadMs = Math.min(MAX_EXTRAPOLATION_MS, renderServerMs - last.serverTimeMs);
      const aheadSec = (aheadMs / 1000) * (aheadMs > 60 ? 0.5 : 1.0);
      return {
        x: last.x + Math.sin(last.yaw) * last.speed * aheadSec,
        y: last.y,
        z: last.z + Math.cos(last.yaw) * last.speed * aheadSec,
        yaw: last.yaw,
        speed: last.speed,
        state: last.state,
        destWpId: last.destWpId,
        activity: last.activity,
      };
    }

    for (let i = 0; i < list.length - 1; i++) {
      const s0 = list[i];
      const s1 = list[i + 1];
      if (renderServerMs >= s0.serverTimeMs && renderServerMs <= s1.serverTimeMs) {
        const span = Math.max(1, s1.serverTimeMs - s0.serverTimeMs);
        const alpha = Math.max(0, Math.min(1, (renderServerMs - s0.serverTimeMs) / span));
        const active = alpha > 0.35 ? s1 : s0;
        return {
          x: s0.x + (s1.x - s0.x) * alpha,
          y: s0.y + (s1.y - s0.y) * alpha,
          z: s0.z + (s1.z - s0.z) * alpha,
          yaw: lerpAngle(s0.yaw, s1.yaw, alpha),
          speed: s0.speed + (s1.speed - s0.speed) * alpha,
          state: active.state,
          destWpId: active.destWpId,
          activity: active.activity,
        };
      }
    }

    return null;
  }

  public getTotalBufferCount(): number {
    let total = 0;
    for (const list of this.buffers.values()) total += list.length;
    return total;
  }
}
