import React from 'react';
import { useGameStore } from '../state/gameStore';
import { Minimap } from './Minimap';
import { perfMonitor } from '../engine/perfMonitor';
import { CAMPUS_RACES, MISSIONS } from '../missions/missionData';
import { useProgressionStore } from '../missions/progressionStore';
import { RaceHUD as CompetitiveRaceHUD } from '../racing/RaceHUD';
import { useRaceStore } from '../racing/raceStore';
import { useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { findNextChapterObjective } from '../story/storyConditions';
import { useStoryStore } from '../story/storyStore';
import { resolveLocalizedText } from '../story/storyTypes';

const ClockReadout: React.FC = React.memo(() => {
  const formatted = useGameStore((s) => s.clockDisplay.formatted);
  return <span className="hud-clock">{formatted}</span>;
});

const EMPTY_OBJECTIVES: string[] = [];

const MissionLine: React.FC = React.memo(() => {
  const campaignMode = useStoryStore((s) => s.campaignMode);
  const currentChapterId = useStoryStore((s) => s.currentChapterId);
  const currentSceneId = useStoryStore((s) => s.currentSceneId);
  const storyCompleted = useStoryStore((s) => s.completedObjectives);
  const locale = useStoryStore((s) => s.locale);
  const getCurrentChapter = useStoryStore((s) => s.getCurrentChapter);

  const status = useProgressionStore((s) => s.missionStatuses[MISSIONS[0].id]);
  const done = useProgressionStore((s) => s.completedObjectives[MISSIONS[0].id]) ?? EMPTY_OBJECTIVES;
  const activeTimeTrial = useProgressionStore((s) => s.activeRace);
  const compRaceState = useRaceStore((s) => s.raceState);
  if (activeTimeTrial || compRaceState === 'COUNTDOWN' || compRaceState === 'RACING') return null;

  if (campaignMode === 'story' && currentChapterId) {
    const ch = getCurrentChapter();
    const nextStoryObj = ch ? findNextChapterObjective(ch, currentSceneId, storyCompleted) : null;
    if (nextStoryObj) {
      return (
        <div className="hud-objective story">
          <span className="hud-obj-dot story" />
          <span>{resolveLocalizedText(nextStoryObj.label, locale)}</span>
        </div>
      );
    }
  }

  const story = MISSIONS[0];
  if (status === 'COMPLETED') return null;
  const nextObj = story.objectives.find((o) => !done.includes(o.id));
  if (!nextObj) return null;

  return (
    <div className="hud-objective">
      <span className="hud-obj-dot" />
      <span>
        {nextObj.label}{' '}
        <span className="hud-obj-count">
          ({done.length}/{story.objectives.length})
        </span>
      </span>
    </div>
  );
});

const TimeTrialHud: React.FC = React.memo(() => {
  const activeRace = useProgressionStore((s) => s.activeRace);
  if (!activeRace) return null;
  const def = CAMPUS_RACES.find((r) => r.id === activeRace.raceId);
  if (!def) return null;

  return (
    <div className="race-overlay">
      {activeRace.phase === 'countdown' ? (
        <div className="race-countdown">{activeRace.countdownSec}</div>
      ) : (
        <>
          <div className="race-time">{(activeRace.elapsedMs / 1000).toFixed(2)}</div>
          <div className="race-meta">
            Checkpoint {activeRace.checkpointIndex + 1} / {def.checkpoints.length}
          </div>
        </>
      )}
    </div>
  );
});

const NotificationBanner: React.FC = React.memo(() => {
  const toast = useProgressionStore((s) => s.toast);
  if (!toast) return null;
  return (
    <div className="hud-notice">
      <div className="hud-notice-title">{toast.title}</div>
      <div className="hud-notice-sub">{toast.subtitle}</div>
    </div>
  );
});

const VehicleArcGauge: React.FC<{
  speedKmh: number;
  gear: number;
  rpmNorm: number;
  condition: number;
  isBicycle: boolean;
  isBraking: boolean;
  isReversing: boolean;
  isDrifting: boolean;
  isDisabled: boolean;
  canDismount: boolean;
  cameraMode: string;
  vehicleName: string;
  surfaceLabel: string;
}> = ({
  speedKmh,
  gear,
  rpmNorm,
  condition,
  isBicycle,
  isBraking,
  isReversing,
  isDrifting,
  isDisabled,
  canDismount,
  cameraMode,
  vehicleName,
  surfaceLabel,
}) => {
  // 240-degree clean circular arc (r=44, circumference=276.46 -> 240deg = 184.3)
  const r = 44;
  const arcLen = 184.3;
  const fillLen = isBicycle
    ? Math.min(arcLen, (speedKmh / 48) * arcLen)
    : Math.max(4, Math.min(arcLen, rpmNorm * arcLen));
  const gearLabel = isBicycle ? '' : gear === -1 ? 'R' : gear === 0 ? 'N' : String(gear);

  return (
    <div className="vehicle-arc-hud">
      <div className="arc-svg-wrap">
        <svg viewBox="0 0 108 108" className="arc-svg">
          <circle
            cx="54"
            cy="54"
            r={r}
            fill="none"
            stroke="rgba(234, 231, 223, 0.14)"
            strokeWidth="4"
            strokeDasharray={`${arcLen} 277`}
            strokeLinecap="round"
            transform="rotate(150 54 54)"
          />
          {!isBicycle && (
            <circle
              cx="54"
              cy="54"
              r={r}
              fill="none"
              stroke="rgba(166, 61, 61, 0.65)"
              strokeWidth="4"
              strokeDasharray="28 277"
              strokeDashoffset={-(arcLen - 28)}
              strokeLinecap="round"
              transform="rotate(150 54 54)"
            />
          )}
          <circle
            cx="54"
            cy="54"
            r={r}
            fill="none"
            stroke={!isBicycle && rpmNorm > 0.85 ? '#c4534a' : '#eae7df'}
            strokeWidth="4.2"
            strokeDasharray={`${fillLen} 277`}
            strokeLinecap="round"
            transform="rotate(150 54 54)"
          />
        </svg>
        <div className="arc-center">
          {!isBicycle ? (
            <div className="arc-gear">{gearLabel}</div>
          ) : (
            <div className="arc-gear bike">{speedKmh}</div>
          )}
          <div className="arc-rule" />
          <div className="arc-speed-row">
            {!isBicycle && <b>{speedKmh}</b>}
            <span>KM/H</span>
          </div>
        </div>
      </div>

      <div className="arc-caption">
        <span>{vehicleName}</span>
        <span>&middot;</span>
        <span>{surfaceLabel}</span>
        {isDisabled && <span className="arc-state">Stalled</span>}
        {!isDisabled && isDrifting && <span className="arc-state">Drift</span>}
        {!isDisabled && isBraking && <span className="arc-state">Brake</span>}
        {!isDisabled && isReversing && <span className="arc-state">Reverse</span>}
        {condition < 90 && (
          <span className="arc-state">{condition}% Hull</span>
        )}
      </div>
      <div className="arc-exit-hint">
        {canDismount ? `[E] Exit · [C] ${cameraMode}` : `[C] ${cameraMode} · [R] Reset`}
      </div>
    </div>
  );
};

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
  const activeInteractable = useGameStore((s) => s.activeInteractable);
  const secondaryInteractable = useGameStore((s) => s.secondaryInteractable);
  const interactionToast = useGameStore((s) => s.interactionToast);
  const currentInterior = useGameStore((s) => s.currentInterior);
  const playerMode = useGameStore((s) => s.playerMode);
  const vehicleTelemetry = useGameStore((s) => s.vehicleTelemetry);
  const vehicleCameraMode = useGameStore((s) => s.vehicleCameraMode);
  const mpMode = useMultiplayerStore((s) => s.mode);
  const mpInviteCode = useMultiplayerStore((s) => s.inviteCode);
  const mpParticipants = useMultiplayerStore((s) => s.participants);
  const mpPingMs = useMultiplayerStore((s) => s.pingMs);
  const mpConnectionStatus = useMultiplayerStore((s) => s.connectionStatus);
  const activeCinematic = useStoryStore((s) => s.activeCinematic);
  const storyCombatStatus = useStoryStore((s) => s.storyCombat.status);

  if (activeCinematic || storyCombatStatus === 'active') {
    return null;
  }

  const healthPct = Math.max(0, Math.min(100, (health / maxHealth) * 100));
  const staminaPct = Math.max(0, Math.min(100, (stamina / maxStamina) * 100));
  const showVitals = healthPct < 99 || staminaPct < 99;

  return (
    <div className="hud-layer">
      {/* Subtle top-left location, clock & contextual vitals */}
      <div className="hud-top-left">
        <div className="hud-location-line">
          <span className="hud-zone-name">{telemetry.zone}</span>
          {currentInterior.buildingId && (
            <span className="hud-floor-tag">
              {currentInterior.floor === 1 ? '1F' : 'GF'}
            </span>
          )}
          <span className="hud-sep">&middot;</span>
          <ClockReadout />
        </div>

        <div className={`hud-vitals ${showVitals ? 'active' : ''}`}>
          <div className="vital-line">
            <div className="vital-fill hp" style={{ width: `${healthPct}%` }} />
          </div>
          <div className="vital-line">
            <div className="vital-fill stm" style={{ width: `${staminaPct}%` }} />
          </div>
        </div>

        <MissionLine />
      </div>

      <TimeTrialHud />
      <CompetitiveRaceHUD />

      {/* Top-center unified notification (never overlaps interaction toast) */}
      {interactionToast ? (
        <div className="hud-notice">
          <div className="hud-notice-title">{interactionToast.title}</div>
          <div className="hud-notice-sub">{interactionToast.body}</div>
        </div>
      ) : (
        <NotificationBanner />
      )}

      {/* Top-right: Optional FPS & compact multiplayer session pill */}
      {(showFps || mpMode === 'multiplayer') && (
        <div className="hud-top-right" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {mpMode === 'multiplayer' && (
            <div className="hud-perf-chip hud-mp-chip">
              {mpConnectionStatus === 'reconnecting'
                ? 'Reconnecting...'
                : `${mpInviteCode ?? 'ROOM'} · ${mpParticipants.length}/4 · ${mpPingMs} ms`}
            </div>
          )}
          {showFps && <div className="hud-perf-chip">{fps} FPS</div>}
        </div>
      )}

      {/* Minimal Center Reticle */}
      <div className="reticle" />

      {/* Unified Contextual Prompt(s): Primary [E] and optional Secondary [R] */}
      {(activeInteractable || secondaryInteractable) && (
        <div
          style={{
            position: 'fixed',
            bottom: 92,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
            pointerEvents: 'none',
            zIndex: 20,
          }}
        >
          {activeInteractable && (
            <div className="interact-prompt" style={{ position: 'static', transform: 'none' }}>
              <span className="interact-key">E</span>
              <span>{activeInteractable.prompt}</span>
            </div>
          )}
          {secondaryInteractable && (
            <div className="interact-prompt" style={{ position: 'static', transform: 'none' }}>
              <span className="interact-key">
                {secondaryInteractable.id === 'companion_sana_board_now' ? 'G' : 'R'}
              </span>
              <span>{secondaryInteractable.prompt}</span>
            </div>
          )}
        </div>
      )}

      {/* Bottom-Left: Minimal Minimap (+ contextual controls only when toggled in Settings) */}
      <div className="hud-bottom-left">
        <Minimap />
        {showControls && (
          <div className="hud-hint-strip">
            {playerMode === 'DRIVING' ? (
              <span>W/S Drive &bull; A/D Steer &bull; Space Brake &bull; H Horn &bull; C Cam ({vehicleCameraMode}) &bull; E Exit</span>
            ) : playerMode === 'PASSENGER' ? (
              <span>Passenger &bull; Mouse Look &bull; Scroll Zoom &bull; E Exit</span>
            ) : (
              <span>WASD Move &bull; Shift Sprint &bull; E Interact &bull; M Map &bull; J Journal &bull; Esc Pause</span>
            )}
          </div>
        )}
      </div>

      {/* Bottom-Right: Automotive Arc Gauge while driving or riding as passenger */}
      {(playerMode === 'DRIVING' || playerMode === 'PASSENGER') && (
        <VehicleArcGauge
          speedKmh={vehicleTelemetry.speedKmh}
          gear={vehicleTelemetry.gear}
          rpmNorm={vehicleTelemetry.rpmNorm}
          condition={vehicleTelemetry.condition}
          isBicycle={vehicleTelemetry.vehicleKind === 'bicycle'}
          isBraking={vehicleTelemetry.isBraking}
          isReversing={vehicleTelemetry.isReversing}
          isDrifting={Boolean(vehicleTelemetry.isDrifting)}
          isDisabled={Boolean(vehicleTelemetry.isDisabled)}
          canDismount={vehicleTelemetry.canDismount}
          cameraMode={vehicleCameraMode}
          vehicleName={
            playerMode === 'PASSENGER'
              ? `${vehicleTelemetry.vehicleName} · Passenger`
              : vehicleTelemetry.vehicleName
          }
          surfaceLabel={vehicleTelemetry.surfaceLabel}
        />
      )}
    </div>
  );
};
