import {
  INTERP_DELAY_MS,
  MAX_EXTRAPOLATION_MS,
  MAX_TRAFFIC_BUFFER_SIZE,
  MAX_VEHICLE_BUFFER_SIZE,
} from '../../shared/multiplayer/protocol';
import {
  SharedTrafficDelta,
  SharedTrafficState,
  SharedVehicleDelta,
  SharedVehicleState,
  VehicleSeatRole,
} from '../../shared/multiplayer/types';

export interface VehicleBufferSample {
  seq: number;
  serverTimeMs: number;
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
  seats: Partial<Record<VehicleSeatRole, string | null>>;
}

export interface SampledVehicleState {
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
  seats: Partial<Record<VehicleSeatRole, string | null>>;
}

export interface TrafficBufferSample {
  seq: number;
  serverTimeMs: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedMs: number;
  steerAngle: number;
  wheelSpin: number;
  isBraking: boolean;
  isStoppedForTraffic: boolean;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Bounded per-vehicle delta + baseline snapshot interpolation buffer.
 * Supports partial deltas, explicit baseline sequence verification, stale-packet rejection,
 * shortest-arc yaw lerping, and clamped short-horizon extrapolation.
 */
export class VehicleSyncBuffer {
  private readonly buffers = new Map<string, VehicleBufferSample[]>();
  private readonly latestMeta = new Map<string, SharedVehicleState>();
  private readonly lastEntitySeqById = new Map<string, number>();
  private lastStreamSeq = -1;
  private serverOffsetMs: number | null = null;

  public clear(): void {
    this.buffers.clear();
    this.latestMeta.clear();
    this.lastEntitySeqById.clear();
    this.lastStreamSeq = -1;
    this.serverOffsetMs = null;
  }

  public getVehicleIds(): string[] {
    return Array.from(this.latestMeta.keys());
  }

  public getLatestState(vehicleId: string): SharedVehicleState | undefined {
    return this.latestMeta.get(vehicleId);
  }

  public seedFull(
    vehicles: ReadonlyArray<SharedVehicleState>,
    serverTimeMs: number,
    localNowMs: number
  ): void {
    this.clear();
    this.lastStreamSeq = 0;
    this.serverOffsetMs = serverTimeMs - localNowMs;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      this.latestMeta.set(v.vehicleId, v);
      this.lastEntitySeqById.set(v.vehicleId, v.seq);
      this.buffers.set(v.vehicleId, [
        {
          seq: v.seq,
          serverTimeMs,
          pos: [v.pos[0], v.pos[1], v.pos[2]],
          yaw: v.yaw,
          vel: [v.vel[0], v.vel[1], v.vel[2]],
          speedMs: v.speedMs,
          steerAngle: v.steerAngle,
          leanAngle: v.leanAngle,
          isBraking: v.isBraking,
          isReversing: v.isReversing,
          throttleLoad: v.throttleLoad,
          gear: v.gear,
          rpmNorm: v.rpmNorm,
          wheelSpin: v.wheelSpin,
          pedalAngle: v.pedalAngle,
          driverId: v.driverId,
          seats: { ...v.seats },
        },
      ]);
    }
  }

  public applyDelta(params: {
    deltas: ReadonlyArray<SharedVehicleDelta>;
    vehicleSeq?: number;
    vehicleBaseSeq?: number;
    vehicleFullSync?: boolean;
    serverTimeMs: number;
    localNowMs: number;
  }): { applied: boolean; needsResync: boolean } {
    const seq = params.vehicleSeq;
    const baseSeq = params.vehicleBaseSeq;
    const fullSync = Boolean(params.vehicleFullSync);

    if (typeof seq === 'number') {
      if (this.lastStreamSeq >= 0 && seq <= this.lastStreamSeq) {
        return { applied: false, needsResync: false };
      }
      if (!fullSync && typeof baseSeq === 'number' && this.lastStreamSeq >= 0 && baseSeq > this.lastStreamSeq) {
        // Missed an intermediate delta — request baseline resync cleanly
        return { applied: false, needsResync: true };
      }
      this.lastStreamSeq = seq;
    }

    const instantOffset = params.serverTimeMs - params.localNowMs;
    if (this.serverOffsetMs === null) {
      this.serverOffsetMs = instantOffset;
    } else {
      this.serverOffsetMs = this.serverOffsetMs * 0.9 + instantOffset * 0.1;
    }

    let missingBaseline = false;
    for (let i = 0; i < params.deltas.length; i++) {
      const d = params.deltas[i];
      const prev = this.latestMeta.get(d.vehicleId);
      if (!prev) {
        missingBaseline = true;
        continue;
      }

      const prevEntitySeq = this.lastEntitySeqById.get(d.vehicleId) ?? -1;
      if (!fullSync && d.seq < prevEntitySeq) {
        continue;
      }
      this.lastEntitySeqById.set(d.vehicleId, d.seq);

      const merged: SharedVehicleState = {
        ...prev,
        seq: d.seq,
        pos: d.pos ? [d.pos[0], d.pos[1], d.pos[2]] : prev.pos,
        yaw: d.yaw ?? prev.yaw,
        vel: d.vel ? [d.vel[0], d.vel[1], d.vel[2]] : prev.vel,
        speedMs: d.speedMs ?? prev.speedMs,
        steerAngle: d.steerAngle ?? prev.steerAngle,
        leanAngle: d.leanAngle ?? prev.leanAngle,
        isBraking: d.isBraking ?? prev.isBraking,
        isReversing: d.isReversing ?? prev.isReversing,
        throttleLoad: d.throttleLoad ?? prev.throttleLoad,
        gear: d.gear ?? prev.gear,
        rpmNorm: d.rpmNorm ?? prev.rpmNorm,
        wheelSpin: d.wheelSpin ?? prev.wheelSpin,
        pedalAngle: d.pedalAngle ?? prev.pedalAngle,
        driverId: d.driverId !== undefined ? d.driverId : prev.driverId,
        seats: d.seats ? { ...d.seats } : prev.seats,
      };
      this.latestMeta.set(d.vehicleId, merged);

      let list = this.buffers.get(d.vehicleId);
      if (!list) {
        list = [];
        this.buffers.set(d.vehicleId, list);
      }

      if (list.length > 0 && params.serverTimeMs <= list[list.length - 1].serverTimeMs) {
        continue;
      }

      list.push({
        seq: merged.seq,
        serverTimeMs: params.serverTimeMs,
        pos: [merged.pos[0], merged.pos[1], merged.pos[2]],
        yaw: merged.yaw,
        vel: [merged.vel[0], merged.vel[1], merged.vel[2]],
        speedMs: merged.speedMs,
        steerAngle: merged.steerAngle,
        leanAngle: merged.leanAngle,
        isBraking: merged.isBraking,
        isReversing: merged.isReversing,
        throttleLoad: merged.throttleLoad,
        gear: merged.gear,
        rpmNorm: merged.rpmNorm,
        wheelSpin: merged.wheelSpin,
        pedalAngle: merged.pedalAngle,
        driverId: merged.driverId,
        seats: { ...merged.seats },
      });

      if (list.length > MAX_VEHICLE_BUFFER_SIZE) {
        list.splice(0, list.length - MAX_VEHICLE_BUFFER_SIZE);
      }
    }

    return { applied: true, needsResync: missingBaseline };
  }

  public pushSnapshot(
    vehicles: ReadonlyArray<SharedVehicleState>,
    serverTimeMs: number,
    localNowMs: number
  ): void {
    this.applyDelta({
      deltas: vehicles,
      vehicleFullSync: true,
      serverTimeMs,
      localNowMs,
    });
  }

  public sampleVehicle(vehicleId: string, localNowMs: number): SampledVehicleState | null {
    const list = this.buffers.get(vehicleId);
    if (!list || list.length === 0) return null;

    if (this.serverOffsetMs === null || list.length === 1) {
      const s = list[list.length - 1];
      return {
        pos: [s.pos[0], s.pos[1], s.pos[2]],
        yaw: s.yaw,
        vel: [s.vel[0], s.vel[1], s.vel[2]],
        speedMs: s.speedMs,
        steerAngle: s.steerAngle,
        leanAngle: s.leanAngle,
        isBraking: s.isBraking,
        isReversing: s.isReversing,
        throttleLoad: s.throttleLoad,
        gear: s.gear,
        rpmNorm: s.rpmNorm,
        wheelSpin: s.wheelSpin,
        pedalAngle: s.pedalAngle,
        driverId: s.driverId,
        seats: s.seats,
      };
    }

    const renderTimeMs = localNowMs + this.serverOffsetMs - INTERP_DELAY_MS;

    if (renderTimeMs <= list[0].serverTimeMs) {
      const s = list[0];
      return {
        pos: [s.pos[0], s.pos[1], s.pos[2]],
        yaw: s.yaw,
        vel: [s.vel[0], s.vel[1], s.vel[2]],
        speedMs: s.speedMs,
        steerAngle: s.steerAngle,
        leanAngle: s.leanAngle,
        isBraking: s.isBraking,
        isReversing: s.isReversing,
        throttleLoad: s.throttleLoad,
        gear: s.gear,
        rpmNorm: s.rpmNorm,
        wheelSpin: s.wheelSpin,
        pedalAngle: s.pedalAngle,
        driverId: s.driverId,
        seats: s.seats,
      };
    }

    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (renderTimeMs >= a.serverTimeMs && renderTimeMs <= b.serverTimeMs) {
        const span = Math.max(1, b.serverTimeMs - a.serverTimeMs);
        const t = (renderTimeMs - a.serverTimeMs) / span;
        return {
          pos: [lerpNum(a.pos[0], b.pos[0], t), lerpNum(a.pos[1], b.pos[1], t), lerpNum(a.pos[2], b.pos[2], t)],
          yaw: lerpAngle(a.yaw, b.yaw, t),
          vel: [lerpNum(a.vel[0], b.vel[0], t), lerpNum(a.vel[1], b.vel[1], t), lerpNum(a.vel[2], b.vel[2], t)],
          speedMs: lerpNum(a.speedMs, b.speedMs, t),
          steerAngle: lerpNum(a.steerAngle, b.steerAngle, t),
          leanAngle: lerpNum(a.leanAngle, b.leanAngle, t),
          isBraking: b.isBraking,
          isReversing: b.isReversing,
          throttleLoad: lerpNum(a.throttleLoad, b.throttleLoad, t),
          gear: b.gear,
          rpmNorm: lerpNum(a.rpmNorm, b.rpmNorm, t),
          wheelSpin: lerpNum(a.wheelSpin, b.wheelSpin, t),
          pedalAngle: lerpNum(a.pedalAngle, b.pedalAngle, t),
          driverId: b.driverId,
          seats: b.seats,
        };
      }
    }

    const latest = list[list.length - 1];
    const extraSec = Math.min(MAX_EXTRAPOLATION_MS, Math.max(0, renderTimeMs - latest.serverTimeMs)) / 1000;
    return {
      pos: [
        latest.pos[0] + latest.vel[0] * extraSec,
        latest.pos[1],
        latest.pos[2] + latest.vel[2] * extraSec,
      ],
      yaw: latest.yaw,
      vel: [latest.vel[0], latest.vel[1], latest.vel[2]],
      speedMs: latest.speedMs,
      steerAngle: latest.steerAngle,
      leanAngle: latest.leanAngle,
      isBraking: latest.isBraking,
      isReversing: latest.isReversing,
      throttleLoad: latest.throttleLoad,
      gear: latest.gear,
      rpmNorm: latest.rpmNorm,
      wheelSpin: latest.wheelSpin + latest.speedMs * extraSec * 3.0,
      pedalAngle: latest.pedalAngle,
      driverId: latest.driverId,
      seats: latest.seats,
    };
  }
}

export class TrafficSyncBuffer {
  private readonly buffers = new Map<string, TrafficBufferSample[]>();
  private readonly meta = new Map<string, SharedTrafficState>();
  private lastSeq = -1;
  private serverOffsetMs: number | null = null;

  public clear(): void {
    this.buffers.clear();
    this.meta.clear();
    this.lastSeq = -1;
    this.serverOffsetMs = null;
  }

  public getAgents(): SharedTrafficState[] {
    return Array.from(this.meta.values());
  }

  public seedFull(
    agents: ReadonlyArray<SharedTrafficState>,
    serverTimeMs: number,
    localNowMs: number
  ): void {
    this.clear();
    this.lastSeq = 0;
    this.serverOffsetMs = serverTimeMs - localNowMs;
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      this.meta.set(a.id, a);
      this.buffers.set(a.id, [
        {
          seq: 0,
          serverTimeMs,
          x: a.x,
          y: a.y,
          z: a.z,
          yaw: a.yaw,
          speedMs: a.speedMs,
          steerAngle: a.steerAngle,
          wheelSpin: a.wheelSpin,
          isBraking: a.isBraking,
          isStoppedForTraffic: a.isStoppedForTraffic,
        },
      ]);
    }
  }

  public applyDelta(params: {
    deltas: ReadonlyArray<SharedTrafficDelta>;
    trafficSeq: number;
    trafficBaseSeq?: number;
    trafficFullSync?: boolean;
    serverTimeMs: number;
    localNowMs: number;
  }): { applied: boolean; needsResync: boolean } {
    if (this.lastSeq >= 0 && params.trafficSeq <= this.lastSeq) {
      return { applied: false, needsResync: false };
    }
    if (
      !params.trafficFullSync &&
      typeof params.trafficBaseSeq === 'number' &&
      this.lastSeq >= 0 &&
      params.trafficBaseSeq > this.lastSeq
    ) {
      return { applied: false, needsResync: true };
    }
    this.lastSeq = params.trafficSeq;

    const instantOffset = params.serverTimeMs - params.localNowMs;
    if (this.serverOffsetMs === null) {
      this.serverOffsetMs = instantOffset;
    } else {
      this.serverOffsetMs = this.serverOffsetMs * 0.9 + instantOffset * 0.1;
    }

    let missingBaseline = false;
    for (let i = 0; i < params.deltas.length; i++) {
      const d = params.deltas[i];
      const prev = this.meta.get(d.id);
      if (!prev) {
        missingBaseline = true;
        continue;
      }

      const merged: SharedTrafficState = {
        ...prev,
        x: d.x ?? prev.x,
        y: d.y ?? prev.y,
        z: d.z ?? prev.z,
        yaw: d.yaw ?? prev.yaw,
        speedMs: d.speedMs ?? prev.speedMs,
        steerAngle: d.steerAngle ?? prev.steerAngle,
        wheelSpin: d.wheelSpin ?? prev.wheelSpin,
        isBraking: d.isBraking ?? prev.isBraking,
        isStoppedForTraffic: d.isStoppedForTraffic ?? prev.isStoppedForTraffic,
      };
      this.meta.set(d.id, merged);

      let list = this.buffers.get(d.id);
      if (!list) {
        list = [];
        this.buffers.set(d.id, list);
      }
      list.push({
        seq: params.trafficSeq,
        serverTimeMs: params.serverTimeMs,
        x: merged.x,
        y: merged.y,
        z: merged.z,
        yaw: merged.yaw,
        speedMs: merged.speedMs,
        steerAngle: merged.steerAngle,
        wheelSpin: merged.wheelSpin,
        isBraking: merged.isBraking,
        isStoppedForTraffic: merged.isStoppedForTraffic,
      });
      if (list.length > MAX_TRAFFIC_BUFFER_SIZE) {
        list.splice(0, list.length - MAX_TRAFFIC_BUFFER_SIZE);
      }
    }
    return { applied: true, needsResync: missingBaseline };
  }

  public pushSnapshot(
    agents: ReadonlyArray<SharedTrafficDelta>,
    trafficSeq: number,
    serverTimeMs: number,
    localNowMs: number
  ): boolean {
    return this.applyDelta({
      deltas: agents,
      trafficSeq,
      trafficFullSync: true,
      serverTimeMs,
      localNowMs,
    }).applied;
  }

  public sampleAgent(agentId: string, localNowMs: number): TrafficBufferSample | null {
    const list = this.buffers.get(agentId);
    if (!list || list.length === 0) return null;
    if (this.serverOffsetMs === null || list.length === 1) {
      return list[list.length - 1];
    }

    const renderTimeMs = localNowMs + this.serverOffsetMs - INTERP_DELAY_MS;
    if (renderTimeMs <= list[0].serverTimeMs) return list[0];

    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (renderTimeMs >= a.serverTimeMs && renderTimeMs <= b.serverTimeMs) {
        const span = Math.max(1, b.serverTimeMs - a.serverTimeMs);
        const t = (renderTimeMs - a.serverTimeMs) / span;
        return {
          seq: b.seq,
          serverTimeMs: renderTimeMs,
          x: lerpNum(a.x, b.x, t),
          y: lerpNum(a.y, b.y, t),
          z: lerpNum(a.z, b.z, t),
          yaw: lerpAngle(a.yaw, b.yaw, t),
          speedMs: lerpNum(a.speedMs, b.speedMs, t),
          steerAngle: lerpNum(a.steerAngle, b.steerAngle, t),
          wheelSpin: lerpNum(a.wheelSpin, b.wheelSpin, t),
          isBraking: b.isBraking,
          isStoppedForTraffic: b.isStoppedForTraffic,
        };
      }
    }

    const latest = list[list.length - 1];
    const extraSec = Math.min(MAX_EXTRAPOLATION_MS, Math.max(0, renderTimeMs - latest.serverTimeMs)) / 1000;
    return {
      ...latest,
      x: latest.x + Math.sin(latest.yaw) * latest.speedMs * extraSec,
      z: latest.z + Math.cos(latest.yaw) * latest.speedMs * extraSec,
      wheelSpin: latest.wheelSpin + latest.speedMs * extraSec * 3.0,
    };
  }
}
