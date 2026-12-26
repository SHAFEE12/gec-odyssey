import React from 'react';
import { LoadingStage, useGameStore } from '../state/gameStore';

const STAGE_LABELS: Record<LoadingStage, string> = {
  idle: 'IDLE',
  engine_init: 'ENGINE INITIALIZATION',
  physics_init: 'PHYSICS INITIALIZATION',
  essential_assets: 'ESSENTIAL ASSETS',
  optional_assets: 'OPTIONAL ASSETS',
  shader_prep: 'SHADER PREPARATION',
  ready: 'READY',
  error: 'INITIALIZATION ERROR',
};

export const LoadingScreen: React.FC = () => {
  const stage = useGameStore((s) => s.loadingStage);
  const progress = useGameStore((s) => s.loadingProgress);
  const message = useGameStore((s) => s.loadingMessage);
  const loadingError = useGameStore((s) => s.loadingError);
  const startGame = useGameStore((s) => s.startGame);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  return (
    <div className="game-screen loading-screen">
      <div className="loading-card">
        <div className="game-badge">{STAGE_LABELS[stage]}</div>
        <h2 className="loading-title">GEC-ODYSSEY</h2>

        {loadingError ? (
          <div style={{ marginTop: 12 }}>
            <p style={{ color: '#fca5a5', fontSize: 13, marginBottom: 14 }}>{loadingError}</p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button className="btn-primary" onClick={startGame}>
                RETRY
              </button>
              <button className="btn-secondary" onClick={returnToMenu}>
                MAIN MENU
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>
            <div className="loading-meta">
              <span>{message}</span>
              <span>{progress}%</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
