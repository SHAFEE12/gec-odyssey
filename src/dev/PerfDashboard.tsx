import React, { useEffect, useRef, useState } from 'react';
import { perfMonitor, PerfSnapshot } from '../engine/perfMonitor';
import { BudgetTier, performanceBudget } from '../engine/performanceBudget';
import { EngineSubsystemKey, simulationLoop } from '../engine/simulationLoop';

const SUBSYSTEM_LABELS: Array<{ key: EngineSubsystemKey; label: string }> = [
  { key: 'traffic', label: 'Traffic AI' },
  { key: 'npcs', label: 'NPC Crowd' },
  { key: 'shadows', label: 'Sun Shadows' },
  { key: 'vegetation', label: 'Vegetation' },
  { key: 'ik', label: 'Rider IK' },
  { key: 'water', label: 'Pond Water' },
  { key: 'particles', label: 'Particles' },
  { key: 'worldStreaming', label: 'Streaming' },
];

/**
 * DEV-ONLY Real-Time Engine Performance Dashboard (F3).
 * Stripped from production bundles via `import.meta.env.DEV`.
 */
export const PerfDashboard: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [snap, setSnap] = useState<PerfSnapshot>(() => perfMonitor.latest);
  const [subsystems, setSubsystems] = useState<Record<EngineSubsystemKey, boolean>>(() => ({
    ...simulationLoop.enabledSubsystems,
  }));
  const [autoAdapt, setAutoAdapt] = useState(() => performanceBudget.isAutoAdaptEnabled());
  const graphCanvasRef = useRef<HTMLCanvasElement>(null);
  const samplesScratchRef = useRef<number[]>([]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F3') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    const unsub = simulationLoop.subscribeSubsystemChange(() => {
      setSubsystems({ ...simulationLoop.enabledSubsystems });
    });

    const id = window.setInterval(() => {
      setSnap({ ...perfMonitor.latest });
      const canvas = graphCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const samples = samplesScratchRef.current;
          perfMonitor.getRollingSamplesInto(samples);
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = '#0c1118';
          ctx.fillRect(0, 0, w, h);

          // 16.67ms (60 FPS) & 33.33ms (30 FPS) reference lines (max scale 50ms)
          const y60 = h - (16.67 / 50) * h;
          const y30 = h - (33.33 / 50) * h;
          ctx.strokeStyle = 'rgba(34, 197, 94, 0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, y60);
          ctx.lineTo(w, y60);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
          ctx.beginPath();
          ctx.moveTo(0, y30);
          ctx.lineTo(w, y30);
          ctx.stroke();

          if (samples.length > 1) {
            const stepX = w / Math.max(1, samples.length - 1);
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            for (let i = 0; i < samples.length; i++) {
              const clamped = Math.min(50, Math.max(0, samples[i]));
              const x = i * stepX;
              const y = h - (clamped / 50) * h;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }
        }
      }
    }, 250);

    return () => {
      window.clearInterval(id);
      unsub();
    };
  }, [open]);

  if (!open) return null;

  const sim = snap.simulation;
  const currentFps = snap.frameTimeMs > 0 ? Math.round(1000 / Math.max(0.1, snap.frameTimeMs)) : snap.avgFps;

  return (
    <aside
      style={{
        position: 'fixed',
        top: 12,
        left: 12,
        zIndex: 95,
        width: 344,
        background: 'rgba(11, 15, 22, 0.92)',
        border: '1px solid rgba(148, 163, 184, 0.25)',
        borderRadius: 10,
        padding: 12,
        color: '#e2e8f0',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: 11,
        lineHeight: 1.45,
        pointerEvents: 'auto',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <strong style={{ color: '#f8fafc', fontSize: 12 }}>ENGINE PERF [F3]</strong>
        <span style={{ color: '#94a3b8' }}>
          {snap.quality.toUpperCase()} · {snap.budgetTier.toUpperCase()}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 8 }}>
        <div>FPS: <strong style={{ color: currentFps >= 55 ? '#4ade80' : currentFps >= 35 ? '#fbbf24' : '#f87171' }}>{currentFps}</strong></div>
        <div>Avg: <strong>{snap.avgFps}</strong></div>
        <div>1% Low: <strong>{snap.onePercentLowFps}</strong></div>
        <div>Avg ms: <strong>{snap.frameTimeMs}</strong></div>
        <div>P95 ms: <strong>{snap.p95FrameMs}</strong></div>
        <div>Max ms: <strong>{snap.maxFrameMs}</strong></div>
      </div>

      <canvas
        ref={graphCanvasRef}
        width={320}
        height={54}
        style={{ width: '100%', height: 54, borderRadius: 4, border: '1px solid rgba(148,163,184,0.16)', marginBottom: 8 }}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 8 }}>
        <div>Draw Calls: <strong>{snap.drawCalls}</strong></div>
        <div>Triangles: <strong>{(snap.triangles / 1000).toFixed(1)}k</strong></div>
        <div>Geos / Tex: <strong>{snap.geometries} / {snap.textures}</strong></div>
        <div>JS Heap: <strong>{snap.jsHeapMB !== null ? `${snap.jsHeapMB} MB` : 'n/a'}</strong></div>
        <div>Traffic N/M/D: <strong>{sim.nearEntities}/{sim.mediumEntities}/{sim.distantEntities}</strong></div>
        <div>Active Veh/NPC: <strong>{sim.activeVehicles} / {sim.activeNpcs}</strong></div>
        <div>Anim Mixers/IK: <strong>{sim.animationMixers} / {sim.ikSolvesThisFrame}</strong></div>
        <div>World Chunks: <strong>{sim.activeChunks}</strong></div>
        <div>Traffic Pool: <strong>{sim.pools.trafficActive}/{sim.pools.trafficCapacity}</strong></div>
        <div>Particle Pool: <strong>{sim.pools.particleActive}/{sim.pools.particleCapacity}</strong></div>
        <div>Veh Templates: <strong>{sim.assetCache.vehicleTemplates} ({sim.assetCache.vehicleClonesActive}x)</strong></div>
        <div>Merged DCs Saved: <strong>{sim.assetCache.drawCallsSavedByMerge}</strong></div>
        <div>Spatial Grid: <strong>{sim.spatialGridItems}</strong></div>
        <div>Cam/Map ms: <strong>{snap.cameraQueryMs}/{snap.minimapMs}</strong></div>
      </div>

      <div style={{ borderTop: '1px solid rgba(148,163,184,0.18)', paddingTop: 6, marginBottom: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ color: '#94a3b8' }}>Adaptive Budget</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={autoAdapt}
              onChange={(e) => {
                setAutoAdapt(e.target.checked);
                performanceBudget.setAutoAdaptEnabled(e.target.checked);
              }}
            />
            <span>Auto</span>
          </label>
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          {(['nominal', 'balanced', 'constrained', 'recovery'] as BudgetTier[]).map((t) => (
            <button
              key={t}
              onClick={() => {
                setAutoAdapt(false);
                performanceBudget.setAutoAdaptEnabled(false);
                performanceBudget.forceTier(t);
                setSnap({ ...perfMonitor.latest, budgetTier: t });
              }}
              style={{
                flex: 1,
                fontSize: 10,
                padding: '3px 4px',
                borderRadius: 4,
                border: '1px solid rgba(148,163,184,0.25)',
                background: snap.budgetTier === t ? '#1d4ed8' : 'rgba(30,41,59,0.75)',
                color: '#f8fafc',
                cursor: 'pointer',
              }}
            >
              {t.slice(0, 4)}
            </button>
          ))}
        </div>
      </div>

      <div style={{ borderTop: '1px solid rgba(148,163,184,0.18)', paddingTop: 6 }}>
        <div style={{ color: '#94a3b8', marginBottom: 4 }}>Subsystem Isolation Toggles</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
          {SUBSYSTEM_LABELS.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => simulationLoop.setSubsystemEnabled(key, !subsystems[key])}
              style={{
                textAlign: 'left',
                padding: '3px 6px',
                borderRadius: 4,
                border: '1px solid rgba(148,163,184,0.2)',
                background: subsystems[key] ? 'rgba(22, 101, 52, 0.55)' : 'rgba(127, 29, 29, 0.55)',
                color: '#f1f5f9',
                fontSize: 10,
                cursor: 'pointer',
              }}
            >
              {subsystems[key] ? '[ON] ' : '[OFF] '}
              {label}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
};
