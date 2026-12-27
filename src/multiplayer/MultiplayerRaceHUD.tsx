import React from 'react';
import { useGameStore } from '../state/gameStore';
import { multiplayerManager } from './multiplayerManager';
import { useMultiplayerStore } from './multiplayerStore';

export const MultiplayerRaceHUD: React.FC = React.memo(() => {
  const mode = useMultiplayerStore((s) => s.mode);
  const activeRace = useMultiplayerStore((s) => s.activeRace);
  const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);
  const openRaceModal = useMultiplayerStore((s) => s.openRaceModal);
  const speedKmh = useGameStore((s) => s.vehicleTelemetry.speedKmh);
  const gear = useGameStore((s) => s.vehicleTelemetry.gear);

  if (mode !== 'multiplayer' || !activeRace) return null;

  const me = activeRace.participants.find((p) => p.playerId === localPlayerId);

  // Subtle invite prompt if a room race lobby is open and local player hasn't opened modal
  if ((activeRace.phase === 'LOBBY' || activeRace.phase === 'READY') && !me) {
    return (
      <div className="race-overlay" style={{ pointerEvents: 'auto' }}>
        <div
          style={{
            background: 'rgba(13, 15, 19, 0.86)',
            border: '1px solid rgba(234, 231, 223, 0.16)',
            padding: '8px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            fontSize: 12,
            color: '#eae7df',
          }}
        >
          <span>Race Lobby Open: {activeRace.raceName}</span>
          <button className="aaa-btn primary" onClick={() => openRaceModal(null)}>
            View Lobby
          </button>
        </div>
      </div>
    );
  }

  if (!me || (activeRace.phase !== 'COUNTDOWN' && activeRace.phase !== 'RACING')) {
    return null;
  }

  const gapStr =
    me.rank === 1 ? 'Leader' : me.gapMs > 0 ? `+${(me.gapMs / 1000).toFixed(1)}s` : '';

  return (
    <div className="race-overlay">
      {activeRace.phase === 'COUNTDOWN' ? (
        <div className="race-countdown">
          {activeRace.countdownSec > 0 ? activeRace.countdownSec : 'GO'}
        </div>
      ) : (
        <>
          <div className="race-top-strip">
            <span>
              Pos <b>{me.rank}</b>/{activeRace.participants.length}
            </span>
            <span className="hud-sep">&middot;</span>
            <span>
              Lap <b>{me.lap}</b>/{activeRace.lapCount}
            </span>
            <span className="hud-sep">&middot;</span>
            <span>
              CP {me.nextCheckpoint + 1}/{activeRace.totalCheckpoints}
            </span>
            <span className="hud-sep">&middot;</span>
            <span>{speedKmh} km/h</span>
            {gear > 0 && (
              <>
                <span className="hud-sep">&middot;</span>
                <span>G{gear}</span>
              </>
            )}
            {gapStr && (
              <>
                <span className="hud-sep">&middot;</span>
                <span>{gapStr}</span>
              </>
            )}
          </div>

          <div className="race-time">{(activeRace.elapsedMs / 1000).toFixed(2)}</div>

          {me.wrongWay && <div className="race-wrong-way">Wrong way</div>}

          <button
            className="aaa-text-btn muted"
            style={{ marginTop: 6, pointerEvents: 'auto', fontSize: 11 }}
            onClick={() => multiplayerManager.sendRaceLeave()}
          >
            Leave race
          </button>
        </>
      )}
    </div>
  );
});
