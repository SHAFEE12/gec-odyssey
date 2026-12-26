import React from 'react';
import { useGameStore } from '../state/gameStore';
import { Minimap } from './Minimap';
import { perfMonitor } from '../engine/perfMonitor';
import { CAMPUS_RACES, MISSIONS } from '../missions/missionData';
import { useProgressionStore } from '../missions/progressionStore';
import { useCharacterStore } from '../character/characterStore';

/** Isolated clock subscription so simulation ticks never re-render the rest of HUD */
const ClockBadge: React.FC = React.memo(() => {
  const clockDisplay = useGameStore((s) => s.clockDisplay);
  return (
    <div className="meta-pill clock-pill">
      {clockDisplay.formatted} • {clockDisplay.period.toUpperCase()}
    </div>
  );
});

const MissionTracker: React.FC = React.memo(() => {
  const missionStatuses = useProgressionStore((s) => s.missionStatuses);
  const completedObjectives = useProgressionStore((s) => s.completedObjectives);
  const xp = useProgressionStore((s) => s.xp);
  const level = useProgressionStore((s) => s.level);

  const story = MISSIONS[0];
  const status = missionStatuses[story.id];
  const done = completedObjectives[story.id] ?? [];
  const nextObj = story.objectives.find((o) => !done.includes(o.id));

  return (
    <div className="mission-tracker">
      <div className="mission-head">
        <span>{status === 'COMPLETED' ? 'ALL CLEAR' : story.title.toUpperCase()}</span>
        <b>
          LVL {level} • {xp} XP
        </b>
      </div>
      {nextObj ? (
        <div className="mission-obj">
          {nextObj.label} ({done.length}/{story.objectives.length})
        </div>
      ) : (
        <div className="mission-obj">Story complete — Explore or Race! [J]</div>
      )}
    </div>
  );
});

const RaceHud: React.FC = React.memo(() => {
  const activeRace = useProgressionStore((s) => s.activeRace);
  if (!activeRace) return null;
  const def = CAMPUS_RACES.find((r) => r.id === activeRace.raceId);
  if (!def) return null;

  return (
    <div className="race-hud">
      {activeRace.phase === 'countdown' ? (
        <div className="race-countdown">{activeRace.countdownSec}</div>
      ) : (
        <>
          <div className="race-time">{(activeRace.elapsedMs / 1000).toFixed(2)}s</div>
          <div className="race-cp">
            CP {activeRace.checkpointIndex + 1} / {def.checkpoints.length}
          </div>
        </>
      )}
    </div>
  );
});

const MissionToastBanner: React.FC = React.memo(() => {
  const toast = useProgressionStore((s) => s.toast);
  if (!toast) return null;
  return (
    <div className={`mission-toast ${toast.kind}`}>
      <div className="mission-toast-title">{toast.title}</div>
      <div className="mission-toast-sub">{toast.subtitle}</div>
    </div>
  );
});

export const HUD: React.FC = () => {
  perfMonitor.recordHudRender();
  const health = useGameStore((s) => s.health);
  const maxHealth = useGameStore((s) => s.maxHealth);
  const stamina = useGameStore((s) => s.stamina);
  const maxStamina = useGameStore((s) => s.maxStamina);
  const telemetry = useGameStore((s) => s.telemetry);
  const showFps = useGameStore((s) => s.showFps);
  const showControls = useGameStore((s) => s.showControls);
  const fps = useGameStore((s) => s.fps);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const activeInteractable = useGameStore((s) => s.activeInteractable);
  const interactionToast = useGameStore((s) => s.interactionToast);
  const currentInterior = useGameStore((s) => s.currentInterior);
  const playerMode = useGameStore((s) => s.playerMode);
  const vehicleTelemetry = useGameStore((s) => s.vehicleTelemetry);
  const vehicleCameraMode = useGameStore((s) => s.vehicleCameraMode);
  const displayName = useCharacterStore((s) => s.appearance.displayName);

  const healthPct = Math.max(0, Math.min(100, (health / maxHealth) * 100));
  const staminaPct = Math.max(0, Math.min(100, (stamina / maxStamina) * 100));

  return (
    <div className="hud-layer">
      {/* Top-Left: Vitals + Current Campus Zone */}
      <div className="hud-top-left">
        <div className="zone-pill">
          <span className="zone-dot" />
          <span>{telemetry.zone.toUpperCase()}</span>
          {currentInterior.buildingId && (
            <span className="floor-badge">
              {currentInterior.floor === 1 ? '1ST FLR' : 'GND FLR'}
            </span>
          )}
        </div>

        <div className="bars-box">
          <div style={{ fontSize: 10, fontWeight: 800, color: '#93c5fd', letterSpacing: '0.08em' }}>
            {displayName.toUpperCase()}
          </div>
          <div className="bar-row">
            <span className="bar-label">HP</span>
            <div className="bar-track">
              <div className="bar-fill hp" style={{ width: `${healthPct}%` }} />
            </div>
          </div>
          <div className="bar-row">
            <span className="bar-label">STM</span>
            <div className="bar-track">
              <div className="bar-fill stm" style={{ width: `${staminaPct}%` }} />
            </div>
          </div>
        </div>

        <MissionTracker />
      </div>

      <RaceHud />
      <MissionToastBanner />

      {/* Top-Right: FPS & System Status */}
      <div className="hud-top-right">
        {showFps && (
          <div className="fps-pill" title="Avg FPS | 1% Low | Frame Time | Draw Calls | Triangles">
            <b>{fps}</b> FPS
            <span className="fps-details">
              ({perfMonitor.latest.onePercentLowFps} 1%L • {perfMonitor.latest.frameTimeMs}ms • {perfMonitor.latest.drawCalls} DC • {Math.round(perfMonitor.latest.triangles / 1000)}k Δ • MM:{perfMonitor.latest.minimapMs}ms • HUD:{perfMonitor.latest.hudRendersPerSec}/s)
            </span>
          </div>
        )}
        <ClockBadge />
        <div className="meta-pill">{graphicsQuality.toUpperCase()}</div>
        <div className="meta-pill">[J] JOURNAL</div>
        <div className="meta-pill">[M] MAP</div>
        <div className="meta-pill">[ESC] PAUSE</div>
      </div>

      {/* Center Reticle */}
      <div className="reticle" />

      {/* Contextual E-Key Interaction Prompt */}
      {activeInteractable && (
        <div className="interact-prompt">
          <span className="interact-key">E</span>
          <span>{activeInteractable.prompt}</span>
        </div>
      )}

      {/* Interaction Info Toast */}
      {interactionToast && (
        <div className="interact-toast">
          <div className="interact-toast-title">{interactionToast.title}</div>
          <div className="interact-toast-body">{interactionToast.body}</div>
        </div>
      )}

      {/* Bottom-Left: GTA Circular Minimap + Dynamic Controls Hint */}
      <div className="hud-bottom-left">
        <Minimap />
        {showControls && playerMode !== 'DRIVING' && (
          <div className="hud-controls-inline">
            <div className="ctrl-title">CONTROLS [H]</div>
            <div className="ctrl-grid">
              <span><b>WASD</b> Move</span>
              <span><b>SHIFT</b> Sprint</span>
              <span><b>SPACE</b> Jump</span>
              <span><b>E</b> Interact</span>
              <span><b>M</b> Full Map</span>
              <span><b>R</b> Respawn</span>
            </div>
          </div>
        )}
        {playerMode === 'DRIVING' && (
          <div className="hud-controls-inline vehicle-controls">
            <div className="ctrl-title">DRIVING • {vehicleCameraMode.toUpperCase()} CAM [C]</div>
            <div className="ctrl-grid">
              <span><b>W/S</b> Gas / Rev</span>
              <span><b>A/D</b> Steer</span>
              <span><b>SPACE</b> Brake</span>
              <span><b>H</b> Horn</span>
              <span><b>E</b> Exit</span>
              <span><b>R</b> Reset</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom-Right: Speedometer (km/h while driving) or Coordinates */}
      {playerMode === 'DRIVING' ? (
        <div className="vehicle-hud">
          <div className="vehicle-name">{vehicleTelemetry.vehicleName.toUpperCase()}</div>
          <div className="vehicle-speed">
            <b>{vehicleTelemetry.speedKmh}</b>
            <span>KM/H</span>
            {vehicleTelemetry.isBraking && <em className="brake-badge">BRAKE</em>}
            {vehicleTelemetry.isReversing && <em className="rev-badge">REV</em>}
          </div>
          <div className="bar-track" style={{ width: 120, marginTop: 4 }}>
            <div className="bar-fill hp" style={{ width: `${vehicleTelemetry.condition}%` }} />
          </div>
        </div>
      ) : (
        <div className="hud-bottom-right">
          <span>{telemetry.speed.toFixed(1)} m/s</span>
          <span>•</span>
          <span>
            X:{Math.round(telemetry.position[0])} Z:{Math.round(telemetry.position[2])}
          </span>
        </div>
      )}
    </div>
  );
};
