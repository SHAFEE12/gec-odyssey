import React from 'react';
import { useBadmintonStore } from './badmintonStore';
import { BADMINTON_DIFFICULTIES, SportDifficulty } from './sportTypes';

export const BadmintonHUD: React.FC = () => {
  const matchState = useBadmintonStore((s) => s.matchState);
  const difficulty = useBadmintonStore((s) => s.difficulty);
  const setDifficulty = useBadmintonStore((s) => s.setDifficulty);
  const playerScore = useBadmintonStore((s) => s.playerScore);
  const opponentScore = useBadmintonStore((s) => s.opponentScore);
  const server = useBadmintonStore((s) => s.server);
  const winner = useBadmintonStore((s) => s.winner);
  const countdownSec = useBadmintonStore((s) => s.countdownSec);
  const pointMessage = useBadmintonStore((s) => s.pointMessage);
  const stats = useBadmintonStore((s) => s.stats);
  const startMatch = useBadmintonStore((s) => s.startMatch);
  const exitMatch = useBadmintonStore((s) => s.exitMatch);

  if (matchState === 'AVAILABLE' || matchState === 'CANCELLED') return null;

  const difficulties: SportDifficulty[] = ['easy', 'intermediate', 'hard'];

  return (
    <div className="sport-hud-layer">
      {/* Top Scoreboard */}
      <div className="sport-scoreboard">
        <div className="score-side">
          <span className="score-label">
            YOU {server === 'player' ? '• SERVE' : ''}
          </span>
          <b>{playerScore}</b>
        </div>
        <div className="score-center">
          <div className="sport-title">GEC BADMINTON</div>
          <div className="sport-state">{matchState.replace(/_/g, ' ')}</div>
          <div className="segmented" style={{ marginTop: 4 }}>
            {difficulties.map((d) => (
              <button
                key={d}
                className={`seg-btn ${difficulty === d ? 'active' : ''}`}
                onClick={() => setDifficulty(d)}
              >
                {BADMINTON_DIFFICULTIES[d].label.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="score-side">
          <span className="score-label">
            NPC {server === 'opponent' ? '• SERVE' : ''}
          </span>
          <b>{opponentScore}</b>
        </div>
      </div>

      {/* Countdown or Point Banner */}
      {matchState === 'COUNTDOWN' && (
        <div className="sport-banner">{countdownSec}</div>
      )}
      {matchState === 'POINT_SCORED' && pointMessage && (
        <div className="sport-banner small">{pointMessage}</div>
      )}
      {matchState === 'SERVING' && server === 'player' && (
        <div className="sport-banner small">PRESS [SPACE] TO SERVE</div>
      )}

      {/* Victory / Defeat Overlay */}
      {matchState === 'COMPLETED' && (
        <div className="game-screen pause-screen">
          <div className="pause-panel" style={{ textAlign: 'center' }}>
            <div className="game-badge">MATCH COMPLETE</div>
            <h2 className="pause-title">
              {winner === 'player' ? 'VICTORY!' : 'DEFEAT'}
            </h2>
            <p style={{ fontSize: 15, color: '#e2e8f0' }}>
              Final Score: <b>{playerScore}</b> – <b>{opponentScore}</b>
            </p>
            <p style={{ fontSize: 12, color: '#94a3b8' }}>
              Record: {stats.wins} Wins • {stats.losses} Losses ({stats.matchesPlayed} played)
            </p>
            <div className="pause-section">
              <button className="btn-primary" onClick={startMatch}>
                REMATCH
              </button>
              <button className="btn-secondary" onClick={exitMatch}>
                EXIT COURT
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Controls Strip */}
      <div className="sport-controls">
        <span><b>WASD</b> Move</span>
        <span><b>SHIFT</b> Dash</span>
        <span><b>SPACE</b> Serve</span>
        <span><b>LMB</b> Shot</span>
        <span><b>RMB</b> Smash</span>
        <button className="seg-btn" onClick={exitMatch}>
          EXIT COURT
        </button>
      </div>
    </div>
  );
};
