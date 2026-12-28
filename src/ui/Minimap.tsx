import React, { useEffect, useRef } from 'react';
import { livePlayerTransform, liveVehiclePositions, liveVehicleTransform, useGameStore } from '../state/gameStore';
import { perfMonitor } from '../engine/perfMonitor';
import {
  CAMPUS_BUILDINGS_2D,
  CAMPUS_LANDMARKS,
  CAMPUS_POND_2D,
  CAMPUS_ROADS_2D,
} from '../world/campusLayout';
import { EXTERNAL_ROAD_POLYLINES, RACING_HUBS } from '../world/externalRoadNetwork';
import {
  INTERIOR_PORTALS_2D,
  INTERIOR_ROOMS_2D,
} from '../interiors/interiorLayouts';
import { CAMPUS_RACES, MISSIONS } from '../missions/missionData';
import { useProgressionStore } from '../missions/progressionStore';
import { COMPETITIVE_RACES, RACE_TRACKS } from '../racing/raceTracks';
import { liveRaceRuntime, useRaceStore } from '../racing/raceStore';
import { liveMultiplayerRuntime, useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { CHAPTER_ONE_KILN_YARD } from '../story/chapterOneData';
import { findNextChapterObjective } from '../story/storyConditions';
import { useStoryStore } from '../story/storyStore';

const SIZE = 162;
const HALF = SIZE / 2;

export const Minimap: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const currentInterior = useGameStore((s) => s.currentInterior);

  useEffect(() => {
    let rafId = 0;
    let lastDrawTime = 0;
    let lastX = Number.NaN;
    let lastZ = Number.NaN;
    let lastYaw = Number.NaN;
    let lastFloor = -1;
    let lastDestKey = '';

    const draw = (now: number) => {
      if (now - lastDrawTime >= 36) {
        const px = livePlayerTransform.x;
        const pz = livePlayerTransform.z;
        const pyaw = livePlayerTransform.yaw;
        const state = useGameStore.getState();
        const interior = state.currentInterior;
        const dest = state.mapDestination;
        const destKey = dest ? `${dest.x},${dest.z}` : '';
        const activeFloor = interior.buildingId ? interior.floor : -1;
        const vehicleCount = Object.keys(liveVehiclePositions).length;
        const timeRefresh = now - lastDrawTime >= 350;

        if (
          timeRefresh ||
          Math.abs(px - lastX) > 0.03 ||
          Math.abs(pz - lastZ) > 0.03 ||
          Math.abs(pyaw - lastYaw) > 0.008 ||
          activeFloor !== lastFloor ||
          destKey !== lastDestKey ||
          vehicleCount === 0
        ) {
          lastDrawTime = now;
          lastX = px;
          lastZ = pz;
          lastYaw = pyaw;
          lastFloor = activeFloor;
          lastDestKey = destKey;

          const t0 = performance.now();
          const canvas = canvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
              const isIndoor = interior.buildingId !== null;
              const speedFactor =
                state.playerMode === 'DRIVING'
                  ? Math.min(1, Math.max(0, (Math.abs(liveVehicleTransform.speedMs) - 8) / 11))
                  : 0;
              const SCALE = isIndoor ? 3.2 : 1.16 - speedFactor * 0.34;

              ctx.clearRect(0, 0, SIZE, SIZE);

              ctx.save();
              ctx.beginPath();
              ctx.arc(HALF, HALF, HALF - 2, 0, Math.PI * 2);
              ctx.clip();

              // Restrained obsidian-graphite terrain
              ctx.fillStyle = isIndoor ? '#121513' : '#101211';
              ctx.fillRect(0, 0, SIZE, SIZE);

              ctx.save();
              ctx.translate(HALF, HALF);

              // Streets & paths (clean restrained graphite + slate edge)
              for (const road of CAMPUS_ROADS_2D) {
                const rx = (road.x - px - road.w / 2) * SCALE;
                const rz = (road.z - pz - road.d / 2) * SCALE;
                ctx.fillStyle = '#242724';
                ctx.fillRect(rx, rz, road.w * SCALE, road.d * SCALE);
                ctx.strokeStyle = 'rgba(115, 121, 112, 0.35)';
                ctx.lineWidth = 0.7;
                ctx.strokeRect(rx, rz, road.w * SCALE, road.d * SCALE);
              }

              // External Countryside Roads
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              for (const poly of EXTERNAL_ROAD_POLYLINES) {
                ctx.strokeStyle = '#242724';
                ctx.lineWidth = Math.max(3, poly.width * SCALE);
                ctx.beginPath();
                poly.points.forEach(([x, z], idx) => {
                  const sx = (x - px) * SCALE;
                  const sz = (z - pz) * SCALE;
                  if (idx === 0) ctx.moveTo(sx, sz);
                  else ctx.lineTo(sx, sz);
                });
                ctx.stroke();
              }

              // Racing Hubs outside gate
              for (const hub of RACING_HUBS) {
                const hx = (hub.x - px) * SCALE;
                const hz = (hub.z - pz) * SCALE;
                if (Math.hypot(hx, hz) < HALF - 8) {
                  ctx.fillStyle = '#f59e0b';
                  ctx.beginPath();
                  ctx.arc(hx, hz, 2.8, 0, Math.PI * 2);
                  ctx.fill();
                }
              }

              // Pond (quiet deep slate-teal)
              const pondX = (CAMPUS_POND_2D.x - px) * SCALE;
              const pondZ = (CAMPUS_POND_2D.z - pz) * SCALE;
              const pondR = CAMPUS_POND_2D.radius * SCALE;
              ctx.fillStyle = '#1b2b29';
              ctx.beginPath();
              ctx.arc(pondX, pondZ, pondR, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = 'rgba(115, 121, 112, 0.45)';
              ctx.lineWidth = 0.8;
              ctx.stroke();

              // Building footprints & courtyards
              for (const b of CAMPUS_BUILDINGS_2D) {
                const bx = (b.x - px - b.w / 2) * SCALE;
                const bz = (b.z - pz - b.d / 2) * SCALE;
                const bw = b.w * SCALE;
                const bd = b.d * SCALE;
                if (b.kind === 'playground' || b.kind === 'courtyard') {
                  ctx.fillStyle = '#171c17';
                  ctx.fillRect(bx, bz, bw, bd);
                  ctx.strokeStyle = 'rgba(115, 121, 112, 0.25)';
                  ctx.lineWidth = 0.6;
                  ctx.strokeRect(bx, bz, bw, bd);
                  continue;
                }
                ctx.fillStyle = isIndoor ? '#1b1e1b' : '#2a2e29';
                ctx.fillRect(bx, bz, bw, bd);
                ctx.strokeStyle = 'rgba(234, 231, 223, 0.2)';
                ctx.lineWidth = 0.7;
                ctx.strokeRect(bx, bz, bw, bd);
              }

              // Interior Rooms overlay (clean floor plan strokes)
              const targetFloor = isIndoor ? interior.floor : 0;
              for (const r of INTERIOR_ROOMS_2D) {
                if (r.floor !== targetFloor) continue;
                const rx = (r.x - px - r.w / 2) * SCALE;
                const rz = (r.z - pz - r.d / 2) * SCALE;
                ctx.fillStyle =
                  r.kind === 'stair'
                    ? 'rgba(172, 149, 112, 0.28)'
                    : r.kind === 'corridor'
                      ? 'rgba(234, 231, 223, 0.06)'
                      : 'rgba(234, 231, 223, 0.14)';
                ctx.fillRect(rx, rz, r.w * SCALE, r.d * SCALE);
                if (isIndoor) {
                  ctx.strokeStyle = 'rgba(234, 231, 223, 0.3)';
                  ctx.lineWidth = 0.75;
                  ctx.strokeRect(rx, rz, r.w * SCALE, r.d * SCALE);
                }
              }

              // Doors / Stairs when close or indoor
              for (const p of INTERIOR_PORTALS_2D) {
                if (p.floor !== targetFloor) continue;
                const lx = (p.x - px) * SCALE;
                const lz = (p.z - pz) * SCALE;
                if (Math.hypot(lx, lz) < HALF - 8) {
                  ctx.fillStyle = p.kind === 'stair' ? '#ac9570' : '#737970';
                  ctx.beginPath();
                  ctx.arc(lx, lz, isIndoor ? 2.8 : 1.7, 0, Math.PI * 2);
                  ctx.fill();
                }
              }

              // Subtle landmark pins outdoors (restrained slate/champagne ticks)
              if (!isIndoor) {
                for (const lm of CAMPUS_LANDMARKS) {
                  const lx = (lm.x - px) * SCALE;
                  const lz = (lm.z - pz) * SCALE;
                  if (Math.hypot(lx, lz) < HALF - 10) {
                    ctx.fillStyle = 'rgba(234, 231, 223, 0.45)';
                    ctx.fillRect(lx - 1.5, lz - 1.5, 3, 3);
                  }
                }
              }

              // Draw restrained champagne edge marker helper
              const drawEdgeWaypoint = (wx: number, wz: number, fill: string, ring: boolean) => {
                const mx = (wx - px) * SCALE;
                const mz = (wz - pz) * SCALE;
                const d = Math.hypot(mx, mz);
                const clampedD = Math.min(d, HALF - 9);
                const ang = Math.atan2(mz, mx);
                const tx = Math.cos(ang) * clampedD;
                const tz = Math.sin(ang) * clampedD;
                if (ring) {
                  ctx.strokeStyle = 'rgba(172, 149, 112, 0.45)';
                  ctx.lineWidth = 1;
                  ctx.beginPath();
                  ctx.arc(tx, tz, 6, 0, Math.PI * 2);
                  ctx.stroke();
                }
                ctx.fillStyle = fill;
                ctx.strokeStyle = '#101211';
                ctx.lineWidth = 1.3;
                ctx.beginPath();
                ctx.arc(tx, tz, 3.6, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
              };

              // User-selected full-map destination pin
              if (dest) {
                drawEdgeWaypoint(dest.x, dest.z, '#eae7df', true);
              }

              // Active story objective marker (warm amber distinct from side missions)
              const storyState = useStoryStore.getState();
              if (storyState.campaignMode === 'story') {
                const chapter = storyState.getCurrentChapter();
                if (chapter) {
                  const nextStoryObj = findNextChapterObjective(
                    chapter,
                    storyState.currentSceneId,
                    storyState.completedObjectives
                  );
                  if (nextStoryObj?.marker) {
                    drawEdgeWaypoint(nextStoryObj.marker[0], nextStoryObj.marker[1], '#f59e0b', true);
                  }
                  if (
                    storyState.currentSceneId === 'ch1_scene_travel' ||
                    storyState.currentSceneId === 'ch1_scene_kiln_investigation' ||
                    storyState.currentSceneId === 'ch1_scene_combat' ||
                    storyState.currentSceneId === 'ch1_scene_aftermath'
                  ) {
                    const kx = (CHAPTER_ONE_KILN_YARD.x - px) * SCALE;
                    const kz = (CHAPTER_ONE_KILN_YARD.z - pz) * SCALE;
                    if (Math.hypot(kx, kz) < HALF - 8) {
                      ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
                      ctx.lineWidth = 1.2;
                      ctx.strokeRect(kx - 4, kz - 4, 8, 8);
                    }
                  }
                }
              }

              // Active mission objective marker
              const prog = useProgressionStore.getState();
              const story = MISSIONS[0];
              if (prog.missionStatuses[story.id] === 'ACTIVE') {
                const done = prog.completedObjectives[story.id] ?? [];
                const nextObj = story.objectives.find((o) => !done.includes(o.id));
                if (nextObj?.marker) {
                  drawEdgeWaypoint(nextObj.marker[0], nextObj.marker[1], '#ac9570', true);
                }
              }

              // Active competitive race route, next checkpoint & live opponent dots
              const raceStoreState = useRaceStore.getState();
              if (liveRaceRuntime.active && raceStoreState.activeRaceId) {
                const def = COMPETITIVE_RACES.find((r) => r.id === raceStoreState.activeRaceId);
                const track = def ? RACE_TRACKS[def.trackId] : null;
                if (track) {
                  ctx.strokeStyle = 'rgba(172, 149, 112, 0.75)';
                  ctx.lineWidth = 2.0;
                  ctx.beginPath();
                  const wps = track.isPointToPoint
                    ? track.waypoints
                    : [...track.waypoints, track.waypoints[0]];
                  wps.forEach((wp, idx) => {
                    const wx = (wp.x - px) * SCALE;
                    const wz = (wp.z - pz) * SCALE;
                    if (idx === 0) ctx.moveTo(wx, wz);
                    else ctx.lineTo(wx, wz);
                  });
                  ctx.stroke();

                  const cp = track.checkpoints[raceStoreState.playerNextCheckpoint - 1];
                  if (cp) {
                    drawEdgeWaypoint(cp.x, cp.z, cp.isFinishLine ? '#f59e0b' : '#22c55e', true);
                  }
                  for (const snap of liveRaceRuntime.participants) {
                    if (snap.isPlayer) continue;
                    const ox = (snap.x - px) * SCALE;
                    const oz = (snap.z - pz) * SCALE;
                    if (Math.hypot(ox, oz) < HALF - 6) {
                      ctx.fillStyle = snap.accentColor;
                      ctx.beginPath();
                      ctx.arc(ox, oz, 2.8, 0, Math.PI * 2);
                      ctx.fill();
                    }
                  }
                }
              }

              // Remote multiplayer friends (shown smoothly within or at edge of radar)
              if (useMultiplayerStore.getState().mode === 'multiplayer') {
                for (const meta of liveMultiplayerRuntime.remoteMeta.values()) {
                  drawEdgeWaypoint(meta.pos[0], meta.pos[2], meta.accentColor, false);
                }
              }

              // Active race checkpoint (Time Trial)
              if (prog.activeRace) {
                const def = CAMPUS_RACES.find((r) => r.id === prog.activeRace?.raceId);
                const cp = def?.checkpoints[prog.activeRace.checkpointIndex];
                if (cp) {
                  drawEdgeWaypoint(cp.x, cp.z, '#ac9570', true);
                }
              }

              ctx.restore();

              // Player heading cone + clean directional chevron
              ctx.save();
              ctx.translate(HALF, HALF);
              ctx.rotate(-pyaw + Math.PI);
              ctx.fillStyle = 'rgba(234, 231, 223, 0.08)';
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.arc(0, 0, 26, -Math.PI * 0.68, -Math.PI * 0.32);
              ctx.closePath();
              ctx.fill();

              ctx.fillStyle = '#eae7df';
              ctx.strokeStyle = '#101211';
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.moveTo(0, -7);
              ctx.lineTo(4.5, 5);
              ctx.lineTo(0, 2.4);
              ctx.lineTo(-4.5, 5);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              ctx.restore();

              ctx.restore();

              // Minimal outer hairline frame
              ctx.strokeStyle = isIndoor
                ? 'rgba(172, 149, 112, 0.45)'
                : 'rgba(115, 121, 112, 0.42)';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.arc(HALF, HALF, HALF - 2, 0, Math.PI * 2);
              ctx.stroke();
            }
          }
          perfMonitor.minimapMs = performance.now() - t0;
        }
      }
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const badgeText = currentInterior.buildingId
    ? `${currentInterior.floor === 1 ? '1F' : 'GF'} · M`
    : 'N';

  return (
    <div className="minimap-wrap" title="Campus Map [M]">
      <canvas ref={canvasRef} width={SIZE} height={SIZE} className="minimap-canvas" />
      <span className="minimap-north">{badgeText}</span>
    </div>
  );
};
