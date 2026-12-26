import React, { useEffect, useRef, useState } from 'react';
import { livePlayerTransform, useGameStore } from '../state/gameStore';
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

const MAP_W = 680;
const MAP_H = 560;
const SCALE = 2.55;
const ORIGIN_X = MAP_W / 2;
const ORIGIN_Y = MAP_H / 2 + 12;

export const FullMapModal: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const setMapOpen = useGameStore((s) => s.setMapOpen);
  const telemetry = useGameStore((s) => s.telemetry);
  const currentInterior = useGameStore((s) => s.currentInterior);
  const [selectedFloor, setSelectedFloor] = useState<0 | 1>(currentInterior.floor);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#152018';
    ctx.fillRect(0, 0, MAP_W, MAP_H);

    // Subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (let x = 0; x < MAP_W; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, MAP_H);
      ctx.stroke();
    }
    for (let y = 0; y < MAP_H; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(MAP_W, y);
      ctx.stroke();
    }

    // Boundary wall
    ctx.strokeStyle = '#d8cfc0';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      ORIGIN_X + -104 * SCALE,
      ORIGIN_Y + -95 * SCALE,
      208 * SCALE,
      169 * SCALE
    );

    // Roads
    ctx.fillStyle = '#4c545f';
    for (const r of CAMPUS_ROADS_2D) {
      ctx.fillRect(
        ORIGIN_X + (r.x - r.w / 2) * SCALE,
        ORIGIN_Y + (r.z - r.d / 2) * SCALE,
        r.w * SCALE,
        r.d * SCALE
      );
    }

    // Pond
    ctx.fillStyle = '#287264';
    ctx.beginPath();
    ctx.arc(
      ORIGIN_X + CAMPUS_POND_2D.x * SCALE,
      ORIGIN_Y + CAMPUS_POND_2D.z * SCALE,
      CAMPUS_POND_2D.radius * SCALE,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Exterior Buildings
    for (const b of CAMPUS_BUILDINGS_2D) {
      if (b.kind === 'playground') ctx.fillStyle = '#55683a';
      else if (b.kind === 'courtyard') ctx.fillStyle = '#32663c';
      else if (b.kind === 'hostel') ctx.fillStyle = '#a4604a';
      else if (b.kind === 'workshop') ctx.fillStyle = '#5b728b';
      else ctx.fillStyle = '#b9b1a3';

      ctx.fillRect(
        ORIGIN_X + (b.x - b.w / 2) * SCALE,
        ORIGIN_Y + (b.z - b.d / 2) * SCALE,
        b.w * SCALE,
        b.d * SCALE
      );
    }

    // Interior Rooms Overlay for selectedFloor
    ctx.font = 'bold 7.5px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    for (const r of INTERIOR_ROOMS_2D) {
      if (r.floor !== selectedFloor) continue;
      const rx = ORIGIN_X + (r.x - r.w / 2) * SCALE;
      const ry = ORIGIN_Y + (r.z - r.d / 2) * SCALE;
      if (r.kind === 'stair') ctx.fillStyle = 'rgba(245, 158, 11, 0.72)';
      else if (r.kind === 'lab') ctx.fillStyle = 'rgba(59, 130, 246, 0.6)';
      else if (r.kind === 'classroom') ctx.fillStyle = 'rgba(16, 185, 129, 0.55)';
      else if (r.kind === 'reception') ctx.fillStyle = 'rgba(217, 107, 67, 0.6)';
      else if (r.kind === 'library') ctx.fillStyle = 'rgba(14, 165, 233, 0.6)';
      else if (r.kind === 'canteen') ctx.fillStyle = 'rgba(249, 115, 22, 0.6)';
      else if (r.kind === 'hostel') ctx.fillStyle = 'rgba(168, 85, 247, 0.6)';
      else if (r.kind === 'corridor') ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      else ctx.fillStyle = 'rgba(250, 240, 220, 0.55)';

      ctx.fillRect(rx, ry, r.w * SCALE, r.d * SCALE);
      ctx.strokeStyle = 'rgba(14,19,24,0.85)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(rx, ry, r.w * SCALE, r.d * SCALE);

      if (r.kind !== 'corridor') {
        ctx.fillStyle = '#ffffff';
        ctx.fillText(r.shortLabel, ORIGIN_X + r.x * SCALE, ORIGIN_Y + r.z * SCALE + 3);
      }
    }

    // Entrances/Exits (green) & Staircases (amber)
    for (const p of INTERIOR_PORTALS_2D) {
      if (p.floor !== selectedFloor) continue;
      const lx = ORIGIN_X + p.x * SCALE;
      const ly = ORIGIN_Y + p.z * SCALE;
      ctx.fillStyle = p.kind === 'stair' ? '#f59e0b' : '#22c55e';
      ctx.beginPath();
      ctx.arc(lx, ly, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0e1318';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Outdoor Landmark Markers
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    for (const lm of CAMPUS_LANDMARKS) {
      const lx = ORIGIN_X + lm.x * SCALE;
      const ly = ORIGIN_Y + lm.z * SCALE;
      ctx.fillStyle = lm.color;
      ctx.beginPath();
      ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0e1318';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#f3efe8';
      ctx.fillText(lm.shortLabel, lx, ly - 8);
    }

    // Player Marker
    const px = ORIGIN_X + livePlayerTransform.x * SCALE;
    const py = ORIGIN_Y + livePlayerTransform.z * SCALE;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-livePlayerTransform.yaw + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#d96b43';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [telemetry, selectedFloor]);

  const floorLabel = currentInterior.buildingId
    ? `${currentInterior.buildingName} • ${currentInterior.floor === 1 ? '1ST FLOOR' : 'GROUND FLOOR'}`
    : 'OUTDOOR CAMPUS';

  return (
    <div className="game-screen fullmap-screen">
      <div className="fullmap-panel">
        <div className="fullmap-header">
          <div>
            <div className="game-badge">{floorLabel.toUpperCase()}</div>
            <h2 className="fullmap-title">ZONE: {telemetry.zone.toUpperCase()}</h2>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div className="segmented">
              <button
                className={`seg-btn ${selectedFloor === 0 ? 'active' : ''}`}
                onClick={() => setSelectedFloor(0)}
              >
                GF
              </button>
              <button
                className={`seg-btn ${selectedFloor === 1 ? 'active' : ''}`}
                onClick={() => setSelectedFloor(1)}
              >
                1F
              </button>
            </div>
            <button className="btn-secondary" onClick={() => setMapOpen(false)}>
              CLOSE [M]
            </button>
          </div>
        </div>

        <canvas ref={canvasRef} width={MAP_W} height={MAP_H} className="fullmap-canvas" />

        <div className="fullmap-legend">
          <span className="legend-item">
            <i style={{ background: '#22c55e' }} />
            Entrances / Exits
          </span>
          <span className="legend-item">
            <i style={{ background: '#f59e0b' }} />
            Staircases (GF ↔ 1F)
          </span>
          <span className="legend-item">
            <i style={{ background: '#3b82f6' }} />
            Computer Labs
          </span>
          <span className="legend-item">
            <i style={{ background: '#10b981' }} />
            Classrooms
          </span>
          <span className="legend-item">
            <i style={{ background: '#0ea5e9' }} />
            Library
          </span>
          <span className="legend-item">
            <i style={{ background: '#f97316' }} />
            Canteen
          </span>
          <span className="legend-item">
            <i style={{ background: '#a855f7' }} />
            Hostel Room
          </span>
        </div>
      </div>
    </div>
  );
};
