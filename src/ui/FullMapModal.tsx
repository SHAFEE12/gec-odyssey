import React, { useEffect, useRef, useState } from 'react';
import { livePlayerTransform, useGameStore } from '../state/gameStore';
import {
  CAMPUS_BUILDINGS_2D,
  CAMPUS_LANDMARKS,
  CAMPUS_POND_2D,
  CAMPUS_ROADS_2D,
  resolveCampusZone,
} from '../world/campusLayout';
import {
  EXTERNAL_LOCATIONS,
  EXTERNAL_ROAD_POLYLINES,
  RACING_HUBS,
} from '../world/externalRoadNetwork';
import {
  INTERIOR_PORTALS_2D,
  INTERIOR_ROOMS_2D,
} from '../interiors/interiorLayouts';
import { CAMPUS_RACES, MISSIONS } from '../missions/missionData';
import { useProgressionStore } from '../missions/progressionStore';
import { COMPETITIVE_RACES, RACE_TRACKS } from '../racing/raceTracks';
import { liveRaceRuntime, useRaceStore } from '../racing/raceStore';
import { liveMultiplayerRuntime, useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { PARKED_VEHICLES, VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';
import { CHAPTER_ONE_KILN_YARD } from '../story/chapterOneData';
import { findNextChapterObjective } from '../story/storyConditions';
import { useStoryStore } from '../story/storyStore';
import { resolveLocalizedText } from '../story/storyTypes';

export const FullMapModal: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const setMapOpen = useGameStore((s) => s.setMapOpen);
  const telemetry = useGameStore((s) => s.telemetry);
  const currentInterior = useGameStore((s) => s.currentInterior);
  const mapDestination = useGameStore((s) => s.mapDestination);
  const setMapDestination = useGameStore((s) => s.setMapDestination);

  const [selectedFloor, setSelectedFloor] = useState<0 | 1>(currentInterior.floor);
  const [zoom, setZoom] = useState(0.62);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, origPanX: 0, origPanY: 0 });

  useEffect(() => {
    const onResize = () => setPan((p) => ({ ...p }));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const baseScale = Math.min(w / 250, h / 215);
    const scale = baseScale * zoom;
    const originX = w / 2 + pan.x;
    const originY = h / 2 - 22 + pan.y;

    // Deep obsidian-pine cartographic background
    ctx.fillStyle = '#0d1310';
    ctx.fillRect(0, 0, w, h);

    // Subtle survey gridlines
    ctx.strokeStyle = 'rgba(234, 231, 223, 0.03)';
    ctx.lineWidth = 1;
    const step = 20 * scale;
    const startGx = ((originX % step) + step) % step;
    const startGy = ((originY % step) + step) % step;
    for (let x = startGx; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = startGy; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Campus perimeter wall outline
    ctx.strokeStyle = 'rgba(172, 149, 112, 0.38)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(
      originX + -104 * scale,
      originY + -95 * scale,
      208 * scale,
      169 * scale
    );

    // Roads (architectural graphite corridors + thin curb edge)
    for (const r of CAMPUS_ROADS_2D) {
      const rx = originX + (r.x - r.w / 2) * scale;
      const ry = originY + (r.z - r.d / 2) * scale;
      ctx.fillStyle = '#1b201d';
      ctx.fillRect(rx, ry, r.w * scale, r.d * scale);
      ctx.strokeStyle = 'rgba(115, 121, 112, 0.32)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(rx, ry, r.w * scale, r.d * scale);
    }

    // External Bihar Countryside Road Network
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const poly of EXTERNAL_ROAD_POLYLINES) {
      ctx.strokeStyle = '#1b201d';
      ctx.lineWidth = Math.max(3, poly.width * scale);
      ctx.beginPath();
      poly.points.forEach(([x, z], idx) => {
        const sx = originX + x * scale;
        const sy = originY + z * scale;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();

      ctx.strokeStyle = 'rgba(115, 121, 112, 0.32)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Chhoti Nadi seasonal stream
    ctx.strokeStyle = 'rgba(42, 79, 74, 0.72)';
    ctx.lineWidth = Math.max(4, 16 * scale);
    ctx.beginPath();
    ctx.moveTo(originX - 140 * scale, originY + 4 * scale);
    ctx.lineTo(originX - 140 * scale, originY + 284 * scale);
    ctx.stroke();

    // Campus Pond
    const pondX = originX + CAMPUS_POND_2D.x * scale;
    const pondY = originY + CAMPUS_POND_2D.z * scale;
    const pondR = CAMPUS_POND_2D.radius * scale;
    ctx.fillStyle = '#162725';
    ctx.beginPath();
    ctx.arc(pondX, pondY, pondR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(172, 149, 112, 0.42)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Buildings & Courtyards
    for (const b of CAMPUS_BUILDINGS_2D) {
      const bx = originX + (b.x - b.w / 2) * scale;
      const by = originY + (b.z - b.d / 2) * scale;
      const bw = b.w * scale;
      const bd = b.d * scale;

      if (b.kind === 'playground' || b.kind === 'courtyard') {
        ctx.fillStyle = '#131a15';
        ctx.fillRect(bx, by, bw, bd);
        ctx.strokeStyle = 'rgba(115, 121, 112, 0.28)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(bx, by, bw, bd);
        continue;
      }

      ctx.fillStyle = '#202521';
      ctx.fillRect(bx, by, bw, bd);
      ctx.strokeStyle = 'rgba(234, 231, 223, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bd);
    }

    // Interior Rooms for selected floor
    ctx.font = '500 9px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    for (const r of INTERIOR_ROOMS_2D) {
      if (r.floor !== selectedFloor) continue;
      const rx = originX + (r.x - r.w / 2) * scale;
      const ry = originY + (r.z - r.d / 2) * scale;
      ctx.fillStyle =
        r.kind === 'stair'
          ? 'rgba(172, 149, 112, 0.22)'
          : r.kind === 'corridor'
            ? 'rgba(234, 231, 223, 0.06)'
            : 'rgba(234, 231, 223, 0.12)';
      ctx.fillRect(rx, ry, r.w * scale, r.d * scale);
      ctx.strokeStyle = 'rgba(234, 231, 223, 0.25)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(rx, ry, r.w * scale, r.d * scale);

      if (r.kind !== 'corridor' && zoom >= 1.55) {
        ctx.fillStyle = 'rgba(234, 231, 223, 0.78)';
        ctx.fillText(r.shortLabel, originX + r.x * scale, originY + r.z * scale + 3);
      }
    }

    // Entrances & Staircases
    for (const p of INTERIOR_PORTALS_2D) {
      if (p.floor !== selectedFloor) continue;
      const lx = originX + p.x * scale;
      const ly = originY + p.z * scale;
      ctx.fillStyle = p.kind === 'stair' ? '#ac9570' : '#737970';
      ctx.beginPath();
      ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Race Start Locations
    ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
    for (const race of CAMPUS_RACES) {
      const rx = originX + race.startPos[0] * scale;
      const ry = originY + race.startPos[2] * scale;
      ctx.strokeStyle = '#ac9570';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(rx, ry, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Building & Landmark Labels (with clear typography & zero overlaps at default zoom)
    for (const lm of CAMPUS_LANDMARKS) {
      const lx = originX + lm.x * scale;
      const ly = originY + lm.z * scale;
      ctx.fillStyle = '#ac9570';
      ctx.beginPath();
      ctx.arc(lx, ly, 3, 0, Math.PI * 2);
      ctx.fill();

      const labelY = lm.id === 'lm_admin' ? ly + 15 : ly - 8;
      ctx.fillStyle = '#eae7df';
      ctx.fillText(lm.name, lx, labelY);
    }

    // External Landmarks, Villages, Bridge & Racing Hubs
    for (const ext of EXTERNAL_LOCATIONS) {
      const lx = originX + ext.x * scale;
      const ly = originY + ext.z * scale;
      ctx.fillStyle = ext.kind === 'hub' ? '#f59e0b' : '#7ea89a';
      ctx.beginPath();
      ctx.arc(lx, ly, ext.kind === 'hub' ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ext.kind === 'hub' ? '#f3dfb9' : '#cbd5e1';
      ctx.fillText(ext.name, lx, ly - 9);
    }

    // Parked Motorcycles (champagne diamond ticks)
    for (const pv of PARKED_VEHICLES) {
      const cfg = VEHICLE_CONFIGS[pv.configId];
      if (cfg?.kind !== 'motorcycle') continue;
      const vx = originX + pv.spawnPos[0] * scale;
      const vy = originY + pv.spawnPos[2] * scale;
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(vx - 2.5, vy - 2.5, 5, 5);
    }

    // Active Competitive Race Route, Checkpoints, Finish Line & Opponent Markers
    const raceStoreState = useRaceStore.getState();
    if (liveRaceRuntime.active && raceStoreState.activeRaceId) {
      const def = COMPETITIVE_RACES.find((r) => r.id === raceStoreState.activeRaceId);
      const track = def ? RACE_TRACKS[def.trackId] : null;
      if (track) {
        ctx.strokeStyle = 'rgba(172, 149, 112, 0.85)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        const wps = track.isPointToPoint
          ? track.waypoints
          : [...track.waypoints, track.waypoints[0]];
        wps.forEach((wp, i) => {
          const sx = originX + wp.x * scale;
          const sy = originY + wp.z * scale;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();

        // Checkpoints & Finish Line
        track.checkpoints.forEach((cp, idx) => {
          const cx = originX + cp.x * scale;
          const cy = originY + cp.z * scale;
          const isNext = idx === raceStoreState.playerNextCheckpoint - 1;
          ctx.fillStyle = cp.isFinishLine ? '#f59e0b' : isNext ? '#22c55e' : 'rgba(234,231,223,0.45)';
          ctx.beginPath();
          ctx.arc(cx, cy, isNext || cp.isFinishLine ? 5.2 : 3.2, 0, Math.PI * 2);
          ctx.fill();
        });

        // Live Opponent Markers
        for (const pSnap of liveRaceRuntime.participants) {
          if (pSnap.isPlayer) continue;
          const ox = originX + pSnap.x * scale;
          const oy = originY + pSnap.z * scale;
          ctx.fillStyle = pSnap.accentColor;
          ctx.beginPath();
          ctx.arc(ox, oy, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Story Campaign Objective & Provisional Story Location
    const storyState = useStoryStore.getState();
    if (storyState.campaignMode === 'story') {
      const chapter = storyState.getCurrentChapter();
      if (chapter) {
        if (storyState.currentSceneId !== 'ch1_scene_campus_call') {
          const kx = originX + CHAPTER_ONE_KILN_YARD.x * scale;
          const ky = originY + CHAPTER_ONE_KILN_YARD.z * scale;
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(kx - 6, ky - 6, 12, 12);
          ctx.fillStyle = '#fbbf24';
          ctx.fillText(resolveLocalizedText(CHAPTER_ONE_KILN_YARD.name, storyState.locale), kx, ky - 11);
        }

        const nextStoryObj = findNextChapterObjective(
          chapter,
          storyState.currentSceneId,
          storyState.completedObjectives
        );
        if (nextStoryObj?.marker) {
          const sx = originX + nextStoryObj.marker[0] * scale;
          const sy = originY + nextStoryObj.marker[1] * scale;
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(sx, sy, 11, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.arc(sx, sy, 4.6, 0, Math.PI * 2);
          ctx.fill();
          if (nextStoryObj.markerLabel) {
            ctx.fillStyle = '#fde68a';
            ctx.fillText(resolveLocalizedText(nextStoryObj.markerLabel, storyState.locale), sx, sy - 14);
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
        const mx = originX + nextObj.marker[0] * scale;
        const my = originY + nextObj.marker[1] * scale;
        ctx.strokeStyle = 'rgba(172, 149, 112, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mx, my, 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ac9570';
        ctx.beginPath();
        ctx.arc(mx, my, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Selected Destination Waypoint
    if (mapDestination) {
      const dx = originX + mapDestination.x * scale;
      const dy = originY + mapDestination.z * scale;
      ctx.strokeStyle = '#eae7df';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(dx, dy, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ac9570';
      ctx.beginPath();
      ctx.arc(dx, dy, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#eae7df';
      ctx.fillText(mapDestination.label, dx, dy - 12);
    }

    // Remote Multiplayer Friends
    if (useMultiplayerStore.getState().mode === 'multiplayer') {
      for (const meta of liveMultiplayerRuntime.remoteMeta.values()) {
        const rx = originX + meta.pos[0] * scale;
        const ry = originY + meta.pos[2] * scale;
        ctx.fillStyle = meta.accentColor;
        ctx.strokeStyle = '#101211';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(rx, ry, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#eae7df';
        ctx.fillText(meta.displayName, rx, ry - 9);
      }
    }

    // Player Marker
    const px = originX + livePlayerTransform.x * scale;
    const py = originY + livePlayerTransform.z * scale;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-livePlayerTransform.yaw + Math.PI);
    ctx.fillStyle = '#eae7df';
    ctx.strokeStyle = '#101211';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6, 6);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [telemetry, selectedFloor, zoom, pan, mapDestination]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Math.max(0.36, Math.min(3.2, Number((z * factor).toFixed(3)))));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragRef.current.moved = true;
    }
    setPan({ x: dragRef.current.origPanX + dx, y: dragRef.current.origPanY + dy });
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    const wasClick = dragRef.current.active && !dragRef.current.moved;
    dragRef.current.active = false;
    if (wasClick) {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const scale = Math.min(w / 250, h / 215) * zoom;
      const originX = w / 2 + pan.x;
      const originY = h / 2 - 22 + pan.y;
      const wx = (e.clientX - originX) / scale;
      const wz = (e.clientY - originY) / scale;
      if (Math.abs(wx) <= 440 && wz >= -280 && wz <= 260) {
        // Snap cleanly to nearby Racing Hub if clicked close
        const nearHub = RACING_HUBS.find((h) => Math.hypot(wx - h.x, wz - h.z) < 22);
        if (nearHub) {
          setMapDestination({ x: nearHub.x, z: nearHub.z, label: nearHub.name });
        } else {
          setMapDestination({ x: wx, z: wz, label: resolveCampusZone(wx, wz) });
        }
      }
    }
  };

  return (
    <div className="game-screen fullmap-fullscreen" role="dialog" aria-modal="true" aria-label="Campus Map">
      <canvas
        ref={canvasRef}
        className="fullmap-viewport-canvas"
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          dragRef.current.active = false;
        }}
      />

      <div className="fullmap-top-left">
        <div className="fullmap-kicker">
          {currentInterior.buildingId
            ? `${currentInterior.buildingName} · ${selectedFloor === 1 ? '1st Floor' : 'Ground Floor'}`
            : 'GEC Sheikhpura Campus'}
        </div>
        <h2 className="fullmap-zone-title">{telemetry.zone}</h2>
      </div>

      <div className="fullmap-top-right">
        <div className="aaa-choice-group">
          <button
            className={`aaa-choice ${selectedFloor === 0 ? 'active' : ''}`}
            onClick={() => setSelectedFloor(0)}
          >
            Ground
          </button>
          <button
            className={`aaa-choice ${selectedFloor === 1 ? 'active' : ''}`}
            onClick={() => setSelectedFloor(1)}
          >
            First
          </button>
        </div>
        <div className="aaa-choice-group">
          <button className="aaa-choice" onClick={() => setZoom((z) => Math.min(3.2, z * 1.2))}>
            +
          </button>
          <button className="aaa-choice" onClick={() => setZoom((z) => Math.max(0.36, z * 0.83))}>
            &minus;
          </button>
          <button
            className="aaa-choice"
            onClick={() => {
              setZoom(0.62);
              setPan({ x: 0, y: 0 });
            }}
          >
            Reset
          </button>
        </div>
        {mapDestination && (
          <button className="aaa-choice" onClick={() => setMapDestination(null)}>
            Clear pin
          </button>
        )}
        <button className="aaa-choice active" onClick={() => setMapOpen(false)}>
          Close [M]
        </button>
      </div>

      <div className="fullmap-bottom-legend">
        <span><i style={{ background: '#eae7df' }} /> You</span>
        <span><i style={{ background: '#ac9570' }} /> Objective / Racing Hub</span>
        <span><i style={{ background: '#22c55e' }} /> Motorcycles / Checkpoint</span>
        <span className="legend-hint">Drag to pan &bull; Scroll to zoom &bull; Click to set navigation pin</span>
      </div>
    </div>
  );
};
