import { SharedTrafficDelta, SharedTrafficState } from '../shared/multiplayer/types';
import {
  createTrafficAgent,
  INITIAL_TRAFFIC_SEEDS,
  stepTrafficAgent,
  TrafficAgentState,
  TrafficObstacle,
} from '../src/vehicles/trafficRoutes';
import { ServerPlayerEntity } from './playerManager';
import { RoomVehicleSimulation } from './vehicleManager';

interface QuantizedTrafficRecord {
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

export interface RoomTrafficSimulation {
  agents: TrafficAgentState[];
  lastSent: Map<string, QuantizedTrafficRecord>;
  obstaclesScratch: TrafficObstacle[];
  trafficSeq: number;
}

function q2(v: number): number {
  return Math.round(v * 100) / 100;
}

function qSpeed(v: number): number {
  return Math.round(v * 20) / 20;
}

export class TrafficSimManager {
  public createRoomTraffic(): RoomTrafficSimulation {
    return {
      agents: INITIAL_TRAFFIC_SEEDS.map((seed) => createTrafficAgent(seed)),
      lastSent: new Map(),
      obstaclesScratch: [],
      trafficSeq: 0,
    };
  }

  public stepRoomTraffic(
    roomTraffic: RoomTrafficSimulation,
    dtSec: number,
    players: Iterable<ServerPlayerEntity>,
    roomVeh: RoomVehicleSimulation,
    activeRaceId: string | null = null
  ): void {
    const obs = roomTraffic.obstaclesScratch;
    obs.length = 0;

    for (const a of roomTraffic.agents) {
      obs.push({
        id: a.id,
        x: a.x,
        z: a.z,
        speedMs: a.speedMs,
        vx: Math.sin(a.yaw) * a.speedMs,
        vz: Math.cos(a.yaw) * a.speedMs,
        kind: a.kind,
      });
    }

    for (const rec of roomVeh.vehicles.values()) {
      const s = rec.state;
      if (s.driverId === null && Math.abs(s.speedMs) < 0.1) continue;
      obs.push({
        id: s.vehicleId,
        x: s.pos[0],
        z: s.pos[2],
        speedMs: Math.abs(s.speedMs),
        vx: s.vel[0],
        vz: s.vel[2],
        kind: s.kind,
      });
    }

    for (const p of players) {
      if (p.connectionStatus !== 'connected' || p.vehicleId !== null) continue;
      obs.push({
        id: p.playerId,
        x: p.pos[0],
        z: p.pos[2],
        speedMs: 0,
        vx: 0,
        vz: 0,
        kind: 'pedestrian',
      });
    }

    for (let i = 0; i < roomTraffic.agents.length; i++) {
      const a = roomTraffic.agents[i];
      if (activeRaceId) {
        const isCampusRoute = a.routeId.startsWith('campus_');
        if (
          (activeRaceId === 'race_ring_road_moto_gp' && isCampusRoute) ||
          (activeRaceId !== 'race_ring_road_moto_gp' && !isCampusRoute)
        ) {
          a.speedMs = 0;
          a.isBraking = true;
          a.isStoppedForTraffic = true;
          continue;
        }
      }
      stepTrafficAgent(a, obs, dtSec);
    }
  }

  /**
   * Full initial static + dynamic snapshot for ROOM_JOINED / ROOM_RECONNECT.
   */
  public getSnapshot(roomTraffic: RoomTrafficSimulation): SharedTrafficState[] {
    const out: SharedTrafficState[] = [];
    for (let i = 0; i < roomTraffic.agents.length; i++) {
      const a = roomTraffic.agents[i];
      out.push({
        id: a.id,
        kind: a.kind,
        assetId: a.assetId,
        routeId: a.routeId,
        x: q2(a.x),
        y: q2(a.y),
        z: q2(a.z),
        yaw: q2(a.yaw),
        speedMs: qSpeed(a.speedMs),
        steerAngle: q2(a.steerAngle),
        wheelSpin: q2(a.wheelSpin),
        isBraking: a.isBraking,
        isStoppedForTraffic: a.isStoppedForTraffic,
        accentColor: a.accentColor,
      });
    }
    return out;
  }

  /**
   * Compact dynamic delta snapshot (omits static routeId/assetId/kind/accentColor).
   */
  public collectDeltaSnapshot(
    roomTraffic: RoomTrafficSimulation,
    forceFull = false
  ): SharedTrafficDelta[] {
    const out: SharedTrafficDelta[] = [];

    for (let i = 0; i < roomTraffic.agents.length; i++) {
      const a = roomTraffic.agents[i];
      const x = q2(a.x);
      const y = q2(a.y);
      const z = q2(a.z);
      const yaw = q2(a.yaw);
      const speedMs = qSpeed(a.speedMs);
      const steerAngle = q2(a.steerAngle);
      const wheelSpin = q2(a.wheelSpin);
      const prev = roomTraffic.lastSent.get(a.id);

      if (forceFull || !prev) {
        roomTraffic.lastSent.set(a.id, {
          x,
          y,
          z,
          yaw,
          speedMs,
          steerAngle,
          wheelSpin,
          isBraking: a.isBraking,
          isStoppedForTraffic: a.isStoppedForTraffic,
        });
        out.push({
          id: a.id,
          x,
          y,
          z,
          yaw,
          speedMs,
          steerAngle,
          wheelSpin,
          isBraking: a.isBraking,
          isStoppedForTraffic: a.isStoppedForTraffic,
        });
        continue;
      }

      const delta: SharedTrafficDelta = { id: a.id };
      let changed = false;

      if (Math.abs(x - prev.x) >= 0.03) {
        delta.x = x;
        prev.x = x;
        changed = true;
      }
      if (Math.abs(y - prev.y) >= 0.03) {
        delta.y = y;
        prev.y = y;
        changed = true;
      }
      if (Math.abs(z - prev.z) >= 0.03) {
        delta.z = z;
        prev.z = z;
        changed = true;
      }
      if (Math.abs(yaw - prev.yaw) >= 0.02) {
        delta.yaw = yaw;
        prev.yaw = yaw;
        changed = true;
      }
      if (Math.abs(speedMs - prev.speedMs) >= 0.08) {
        delta.speedMs = speedMs;
        prev.speedMs = speedMs;
        changed = true;
      }
      if (Math.abs(steerAngle - prev.steerAngle) >= 0.02) {
        delta.steerAngle = steerAngle;
        prev.steerAngle = steerAngle;
        changed = true;
      }
      if (Math.abs(wheelSpin - prev.wheelSpin) >= 0.08) {
        delta.wheelSpin = wheelSpin;
        prev.wheelSpin = wheelSpin;
        changed = true;
      }
      if (a.isBraking !== prev.isBraking) {
        delta.isBraking = a.isBraking;
        prev.isBraking = a.isBraking;
        changed = true;
      }
      if (a.isStoppedForTraffic !== prev.isStoppedForTraffic) {
        delta.isStoppedForTraffic = a.isStoppedForTraffic;
        prev.isStoppedForTraffic = a.isStoppedForTraffic;
        changed = true;
      }

      if (changed) {
        out.push(delta);
      }
    }

    return out;
  }

  public filterForPlayer(
    deltas: ReadonlyArray<SharedTrafficDelta>,
    roomTraffic: RoomTrafficSimulation,
    playerPos: readonly [number, number, number],
    allowDistantTick: boolean,
    forceFull: boolean
  ): SharedTrafficDelta[] {
    if (forceFull || allowDistantTick || deltas.length === 0) {
      return deltas as SharedTrafficDelta[];
    }
    const agentById = new Map(roomTraffic.agents.map((a) => [a.id, a]));
    return deltas.filter((d) => {
      const a = agentById.get(d.id);
      if (!a) return true;
      return Math.hypot(a.x - playerPos[0], a.z - playerPos[2]) <= 115;
    });
  }
}
