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
import { PARKED_VEHICLES, VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';
import { liveNpcPositions } from '../npc/npcState';
import { CAMPUS_RACES, MISSIONS } from '../missions/missionData';
import { useProgressionStore } from '../missions/progressionStore';

const SIZE = 164;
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

    const draw = (now: number) => {
      if (now - lastDrawTime >= 32) {
        const px = livePlayerTransform.x;
        const pz = livePlayerTransform.z;
        const pyaw = livePlayerTransform.yaw;
        const interior = useGameStore.getState().currentInterior;
        const activeFloor = interior.buildingId ? interior.floor : -1;
        const vehicleCount = Object.keys(liveVehiclePositions).length;
        const timeRefresh = now - lastDrawTime >= 250; // keep moving NPCs/vehicles fresh even while player stands still

        if (
          timeRefresh ||
          Math.abs(px - lastX) > 0.02 ||
          Math.abs(pz - lastZ) > 0.02 ||
          Math.abs(pyaw - lastYaw) > 0.005 ||
          activeFloor !== lastFloor ||
          vehicleCount === 0
        ) {
          lastDrawTime = now;
          lastX = px;
          lastZ = pz;
          lastYaw = pyaw;
          lastFloor = activeFloor;
          const t0 = performance.now();
          const canvas = canvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
              const isIndoor = interior.buildingId !== null;
              const SCALE = isIndoor ? 3.2 : 1.18; // zoom in automatically indoors!

              ctx.clearRect(0, 0, SIZE, SIZE);

              ctx.save();
              ctx.beginPath();
              ctx.arc(HALF, HALF, HALF - 2, 0, Math.PI * 2);
              ctx.clip();

              ctx.fillStyle = isIndoor ? '#151921' : '#1b2b1e';
              ctx.fillRect(0, 0, SIZE, SIZE);

              ctx.save();
              ctx.translate(HALF, HALF);

              // Roads
              ctx.fillStyle = '#4b525c';
              for (const road of CAMPUS_ROADS_2D) {
                const rx = (road.x - px - road.w / 2) * SCALE;
                const rz = (road.z - pz - road.d / 2) * SCALE;
                ctx.fillRect(rx, rz, road.w * SCALE, road.d * SCALE);
              }

              // Pond
              ctx.fillStyle = '#256b5e';
              ctx.beginPath();
              ctx.arc(
                (CAMPUS_POND_2D.x - px) * SCALE,
                (CAMPUS_POND_2D.z - pz) * SCALE,
                CAMPUS_POND_2D.radius * SCALE,
                0,
                Math.PI * 2
              );
              ctx.fill();

              // Buildings
              for (const b of CAMPUS_BUILDINGS_2D) {
                const bx = (b.x - px - b.w / 2) * SCALE;
                const bz = (b.z - pz - b.d / 2) * SCALE;
                if (b.kind === 'playground') ctx.fillStyle = '#475732';
                else if (b.kind === 'courtyard') ctx.fillStyle = '#2f5e39';
                else if (b.kind === 'hostel') ctx.fillStyle = '#9c5a46';
                else if (b.kind === 'workshop') ctx.fillStyle = '#5f738a';
                else ctx.fillStyle = isIndoor ? '#4b4741' : '#c8bfb0';
                ctx.fillRect(bx, bz, b.w * SCALE, b.d * SCALE);
              }

              // Interior Rooms overlay (synced to current floor!)
              const targetFloor = isIndoor ? interior.floor : 0;
              ctx.strokeStyle = 'rgba(255,255,255,0.45)';
              ctx.lineWidth = 1;
              for (const r of INTERIOR_ROOMS_2D) {
                if (r.floor !== targetFloor) continue;
                const rx = (r.x - px - r.w / 2) * SCALE;
                const rz = (r.z - pz - r.d / 2) * SCALE;
                if (r.kind === 'stair') ctx.fillStyle = 'rgba(245, 158, 11, 0.45)';
                else if (r.kind === 'lab') ctx.fillStyle = 'rgba(59, 130, 246, 0.35)';
                else if (r.kind === 'classroom') ctx.fillStyle = 'rgba(16, 185, 129, 0.3)';
                else if (r.kind === 'reception') ctx.fillStyle = 'rgba(217, 107, 67, 0.35)';
                else if (r.kind === 'corridor') ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
                else ctx.fillStyle = 'rgba(230, 224, 213, 0.28)';

                ctx.fillRect(rx, rz, r.w * SCALE, r.d * SCALE);
                if (isIndoor) {
                  ctx.strokeRect(rx, rz, r.w * SCALE, r.d * SCALE);
                }
              }

              // Portals (Entrances/Exits green, Stairs amber)
              for (const p of INTERIOR_PORTALS_2D) {
                if (p.floor !== targetFloor) continue;
                const lx = (p.x - px) * SCALE;
                const lz = (p.z - pz) * SCALE;
                if (Math.hypot(lx, lz) < HALF - 6) {
                  ctx.fillStyle = p.kind === 'stair' ? '#f59e0b' : '#22c55e';
                  ctx.beginPath();
                  ctx.arc(lx, lz, isIndoor ? 3.5 : 2.2, 0, Math.PI * 2);
                  ctx.fill();
                }
              }

              // Outdoor Landmarks & Parked Motorcycles when outdoors
              if (!isIndoor) {
                for (const lm of CAMPUS_LANDMARKS) {
                  const lx = (lm.x - px) * SCALE;
                  const lz = (lm.z - pz) * SCALE;
                  if (Math.hypot(lx, lz) < HALF - 8) {
                    ctx.fillStyle = lm.color;
                    ctx.beginPath();
                    ctx.arc(lx, lz, 3.0, 0, Math.PI * 2);
                    ctx.fill();
                  }
                }
                // Parked vehicle markers (bordered circles: cyan=moto, lime=bicycle, amber=car)
                for (const spec of PARKED_VEHICLES) {
                  const vp = liveVehiclePositions[spec.instanceId] ?? {
                    x: spec.spawnPos[0],
                    z: spec.spawnPos[2],
                  };
                  const vx = (vp.x - px) * SCALE;
                  const vz = (vp.z - pz) * SCALE;
                  if (Math.hypot(vx, vz) < HALF - 8) {
                    const kind = VEHICLE_CONFIGS[spec.configId]?.kind;
                    ctx.fillStyle =
                      kind === 'car' ? '#f59e0b' : kind === 'bicycle' ? '#84cc16' : '#38bdf8';
                    ctx.strokeStyle = '#0e1318';
                    ctx.lineWidth = 1.4;
                    ctx.beginPath();
                    ctx.arc(vx, vz, kind === 'car' ? 4.2 : 3.4, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                  }
                }
                // Live NPC markers (soft pink/white dots)
                for (const np of Object.values(liveNpcPositions)) {
                  const nx = (np.x - px) * SCALE;
                  const nz = (np.z - pz) * SCALE;
                  if (Math.hypot(nx, nz) < HALF - 8) {
                    ctx.fillStyle = '#f472b6';
                    ctx.beginPath();
                    ctx.arc(nx, nz, 2.4, 0, Math.PI * 2);
                    ctx.fill();
                  }
                }
                // Active mission objective marker (golden star dot)
                const prog = useProgressionStore.getState();
                const story = MISSIONS[0];
                if (prog.missionStatuses[story.id] === 'ACTIVE') {
                  const done = prog.completedObjectives[story.id] ?? [];
                  const nextObj = story.objectives.find((o) => !done.includes(o.id));
                  if (nextObj?.marker) {
                    const mx = (nextObj.marker[0] - px) * SCALE;
                    const mz = (nextObj.marker[1] - pz) * SCALE;
                    const d = Math.hypot(mx, mz);
                    const clampedD = Math.min(d, HALF - 10);
                    const ang = Math.atan2(mz, mx);
                    ctx.fillStyle = '#facc15';
                    ctx.strokeStyle = '#0e1318';
                    ctx.lineWidth = 1.6;
                    ctx.beginPath();
                    ctx.arc(Math.cos(ang) * clampedD, Math.sin(ang) * clampedD, 4.6, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                  }
                }
                // Active race checkpoint marker (bright green)
                if (prog.activeRace) {
                  const def = CAMPUS_RACES.find((r) => r.id === prog.activeRace?.raceId);
                  const cp = def?.checkpoints[prog.activeRace.checkpointIndex];
                  if (cp) {
                    const cx = (cp.x - px) * SCALE;
                    const cz = (cp.z - pz) * SCALE;
                    const d = Math.hypot(cx, cz);
                    const clampedD = Math.min(d, HALF - 10);
                    const ang = Math.atan2(cz, cx);
                    ctx.fillStyle = '#22c55e';
                    ctx.strokeStyle = '#0e1318';
                    ctx.lineWidth = 1.6;
                    ctx.beginPath();
                    ctx.arc(Math.cos(ang) * clampedD, Math.sin(ang) * clampedD, 5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                  }
                }
              }

              ctx.restore();

              // Player directional arrow
              ctx.save();
              ctx.translate(HALF, HALF);
              ctx.rotate(-pyaw + Math.PI);
              ctx.fillStyle = '#ffffff';
              ctx.strokeStyle = '#0e1318';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.moveTo(0, -8);
              ctx.lineTo(5.5, 6);
              ctx.lineTo(0, 3);
              ctx.lineTo(-5.5, 6);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              ctx.restore();

              ctx.restore();

              // Outer radar ring
              ctx.strokeStyle = isIndoor
                ? 'rgba(245, 158, 11, 0.55)'
                : 'rgba(255, 255, 255, 0.25)';
              ctx.lineWidth = 2.5;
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
    ? `${currentInterior.floor === 1 ? '1F' : 'GF'} • [M] MAP`
    : '[M] MAP';

  return (
    <div className="minimap-wrap" title="Campus Radar ([M] Full Map)">
      <canvas ref={canvasRef} width={SIZE} height={SIZE} className="minimap-canvas" />
      <span className="minimap-north">N</span>
      <span className="minimap-tag">{badgeText}</span>
    </div>
  );
};
