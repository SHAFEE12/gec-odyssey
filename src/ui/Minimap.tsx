import React, { useEffect, useRef } from 'react';
import { livePlayerTransform, liveVehiclePositions, useGameStore } from '../state/gameStore';
import { perfMonitor } from '../engine/perfMonitor';
import {
  CAMPUS_BUILDINGS_2D,
  CAMPUS_LANDMARKS,
  CAMPUS_POND_2D,
  CAMPUS_ROADS_2D,
} from '../world/campusLayout';
import {
  INTERIOR_PORTALS_2D,
  INTERIOR_ROOMS_2D,
} from '../interiors/interiorLayouts';
import { CAMPUS_RACES, MISSIONS } from '../missions/missionData';
import { useProgressionStore } from '../missions/progressionStore';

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
              const SCALE = isIndoor ? 3.2 : 1.16;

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

              // Active race checkpoint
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
