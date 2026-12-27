import { NpcSnapshotState } from '../shared/multiplayer/types';
import { CAMPUS_NPCS } from '../src/npc/npcRegistry';
import { createNpcSimState, NpcPlayerRef, NpcSimState, stepNpcSimState } from '../src/npc/npcSimulation';
import { NpcObstacle } from '../src/npc/npcSteering';
import { NpcBehaviorState, NpcConfig } from '../src/npc/npcTypes';

interface QuantizedRecord {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  state: NpcBehaviorState;
  destWpId: string;
  activity: string;
}

export interface RoomNpcSimulation {
  npcs: Map<string, { config: NpcConfig; sim: NpcSimState; lastSent: QuantizedRecord | null }>;
  obstaclesScratch: NpcObstacle[];
  npcSeq: number;
}

function q2(v: number): number {
  return Math.round(v * 100) / 100;
}

function qSpeed(v: number): number {
  return Math.round(v * 20) / 20;
}

export class NpcSimManager {
  public createRoomNpcs(): RoomNpcSimulation {
    const npcs = new Map<string, { config: NpcConfig; sim: NpcSimState; lastSent: QuantizedRecord | null }>();
    for (const cfg of CAMPUS_NPCS) {
      npcs.set(cfg.id, {
        config: cfg,
        sim: createNpcSimState(cfg),
        lastSent: null,
      });
    }
    return {
      npcs,
      obstaclesScratch: [],
      npcSeq: 0,
    };
  }

  public stepRoomNpcs(
    roomNpc: RoomNpcSimulation,
    simMinutes: number,
    dtSec: number,
    nowMs: number,
    players: ReadonlyArray<NpcPlayerRef>,
    yieldForRace = false
  ): void {
    const hour = Math.floor(simMinutes / 60) % 24;
    const entries = Array.from(roomNpc.npcs.values());
    const obs = roomNpc.obstaclesScratch;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      obs.length = 0;

      for (let pIdx = 0; pIdx < players.length; pIdx++) {
        const pl = players[pIdx];
        const dx = pl.x - entry.sim.x;
        const dz = pl.z - entry.sim.z;
        if (dx * dx + dz * dz < 25) {
          obs.push({ x: pl.x, z: pl.z, radius: 0.75, kind: 'player' });
        }
      }

      for (let j = 0; j < entries.length; j++) {
        if (j === i) continue;
        const other = entries[j].sim;
        const dx = other.x - entry.sim.x;
        const dz = other.z - entry.sim.z;
        if (dx * dx + dz * dz < 14) {
          obs.push({ x: other.x, z: other.z, radius: 0.55, kind: 'npc' });
        }
      }

      stepNpcSimState({
        sim: entry.sim,
        config: entry.config,
        hour,
        dtSec,
        nowMs,
        obstacles: obs,
        players,
        yieldForRace,
      });
    }
  }

  public getFullSnapshot(roomNpc: RoomNpcSimulation): NpcSnapshotState[] {
    const out: NpcSnapshotState[] = [];
    for (const entry of roomNpc.npcs.values()) {
      const s = entry.sim;
      const snap: NpcSnapshotState = {
        id: s.id,
        x: q2(s.x),
        y: q2(s.y),
        z: q2(s.z),
        yaw: q2(s.yaw),
        speed: qSpeed(s.speed),
        state: s.state,
        destWpId: s.targetWpId,
        activity: s.activity,
      };
      entry.lastSent = {
        x: snap.x,
        y: snap.y,
        z: snap.z,
        yaw: snap.yaw,
        speed: snap.speed,
        state: snap.state,
        destWpId: snap.destWpId,
        activity: s.activity,
      };
      out.push(snap);
    }
    return out;
  }

  public collectDeltaSnapshot(roomNpc: RoomNpcSimulation): NpcSnapshotState[] {
    const out: NpcSnapshotState[] = [];
    for (const entry of roomNpc.npcs.values()) {
      const s = entry.sim;
      const x = q2(s.x);
      const y = q2(s.y);
      const z = q2(s.z);
      const yaw = q2(s.yaw);
      const speed = qSpeed(s.speed);
      const prev = entry.lastSent;

      if (
        !prev ||
        Math.abs(x - prev.x) >= 0.03 ||
        Math.abs(y - prev.y) >= 0.03 ||
        Math.abs(z - prev.z) >= 0.03 ||
        Math.abs(yaw - prev.yaw) >= 0.04 ||
        Math.abs(speed - prev.speed) >= 0.1 ||
        s.state !== prev.state ||
        s.targetWpId !== prev.destWpId ||
        s.activity !== prev.activity
      ) {
        const snap: NpcSnapshotState = {
          id: s.id,
          x,
          y,
          z,
          yaw,
          speed,
          state: s.state,
          destWpId: s.targetWpId,
          ...( !prev || s.activity !== prev.activity ? { activity: s.activity } : {}),
        };
        entry.lastSent = {
          x,
          y,
          z,
          yaw,
          speed,
          state: s.state,
          destWpId: s.targetWpId,
          activity: s.activity,
        };
        out.push(snap);
      }
    }
    return out;
  }

  public interactWithNpc(
    roomNpc: RoomNpcSimulation,
    npcId: string,
    playerId: string,
    playerPos: readonly [number, number, number],
    nowMs = Date.now()
  ):
    | { ok: true; dialogue: { npcId: string; name: string; roleLabel: string; activity: string; greeting: string; directionsHint: string } }
    | { ok: false; code: 'INVALID_INTERACTABLE' | 'TOO_FAR' } {
    const entry = roomNpc.npcs.get(npcId);
    if (!entry) return { ok: false, code: 'INVALID_INTERACTABLE' };

    const distXZ = Math.hypot(playerPos[0] - entry.sim.x, playerPos[2] - entry.sim.z);
    const distY = Math.abs(playerPos[1] - entry.sim.y);
    if (distXZ > 5.0 || distY > 2.6) {
      return { ok: false, code: 'TOO_FAR' };
    }

    entry.sim.interactingPlayerId = playerId;
    entry.sim.interactingUntilMs = nowMs + 6000;
    return {
      ok: true,
      dialogue: {
        npcId: entry.config.id,
        name: entry.config.name,
        roleLabel: entry.config.roleLabel,
        activity: entry.sim.activity,
        greeting: entry.config.greeting,
        directionsHint: entry.config.directionsHint,
      },
    };
  }

  public clearPlayerInteraction(roomNpc: RoomNpcSimulation, playerId: string): void {
    for (const entry of roomNpc.npcs.values()) {
      if (entry.sim.interactingPlayerId === playerId) {
        entry.sim.interactingPlayerId = null;
        entry.sim.interactingUntilMs = 0;
      }
    }
  }
}
