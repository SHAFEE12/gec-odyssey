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
      {/* Broadcast-style Top Scorebug */}
      <div className="sport-scorebug">
        <div className="scorebug-side">
          <span className="scorebug-name">
            You {server === 'player' ? '· Serve' : ''}
          </span>
          <b>{playerScore}</b>
        </div>

        <div className="scorebug-center">
          <div className="scorebug-title">Badminton</div>
          <div className="aaa-choice-group" style={{ marginTop: 4 }}>
            {difficulties.map((d) => (
              <button
                key={d}
                className={`aaa-choice ${difficulty === d ? 'active' : ''}`}
                onClick={() => setDifficulty(d)}
              >
                {BADMINTON_DIFFICULTIES[d].label}
              </button>
            ))}
          </div>
        </div>

        <div className="scorebug-side">
          <span className="scorebug-name">
            Opponent {server === 'opponent' ? '· Serve' : ''}
          </span>
          <b>{opponentScore}</b>
        </div>
      </div>

      {matchState === 'COUNTDOWN' && (
        <div className="sport-call">{countdownSec}</div>
      )}
      {matchState === 'POINT_SCORED' && pointMessage && (
        <div className="sport-call small">{pointMessage}</div>
      )}
      {matchState === 'SERVING' && server === 'player' && (
        <div className="sport-call small">Press Space to serve</div>
      )}

      {/* Match Results */}
      {matchState === 'COMPLETED' && (
        <div className="aaa-overlay" role="dialog" aria-modal="true" aria-label="Match Result">
          <div className="aaa-modal" style={{ maxWidth: 400, textAlign: 'center' }}>
            <div className="journal-subhead">Match Complete</div>
            <h2 className="aaa-modal-title" style={{ marginTop: 4 }}>
              {winner === 'player' ? 'Match Won' : 'Match Lost'}
            </h2>
            <p className="aaa-mono-val" style={{ fontSize: 22, color: '#eae7df', margin: '10px 0 4px' }}>
              {playerScore} &ndash; {opponentScore}
            </p>
            <p className="journal-item-copy">
              {stats.wins} Wins &middot; {stats.losses} Losses
            </p>
            <div className="results-actions" style={{ justifyContent: 'center', marginTop: 16 }}>
              <button className="aaa-choice active" onClick={startMatch}>
                Rematch
              </button>
              <button className="aaa-choice" onClick={exitMatch}>
                Leave court
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="sport-footer">
        <span>Move: WASD</span>
        <span>&middot;</span>
        <span>Swing: Space / Click</span>
        <button className="aaa-text-btn muted" onClick={exitMatch} style={{ marginLeft: 12 }}>
          Leave court [E]
        </button>
      </div>
    </div>
  );
};
