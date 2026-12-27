import React from 'react';
import { LoadingStage, useGameStore } from '../state/gameStore';

const STAGE_COPY: Record<LoadingStage, string> = {
  idle: 'Preparing...',
  engine_init: 'Preparing campus',
  physics_init: 'Setting up world',
  essential_assets: 'Loading materials',
  optional_assets: 'Loading vehicles and props',
  shader_prep: 'Finalizing lighting',
  ready: 'Ready',
  error: 'Unable to load campus',
};

export const LoadingScreen: React.FC = () => {
  const stage = useGameStore((s) => s.loadingStage);
  const progress = useGameStore((s) => s.loadingProgress);
  const loadingError = useGameStore((s) => s.loadingError);
  const startGame = useGameStore((s) => s.startGame);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  return (
    <div className="game-screen loading-screen">
      <div className="loading-backdrop" />
      <div className="loading-content">
        <div className="brand-lockup centered">
          <span className="brand-kicker">GEC</span>
          <h2 className="brand-wordmark small">ODYSSEY</h2>
          <span className="brand-location">SHEIKHPURA</span>
        </div>

        {loadingError ? (
          <div className="loading-error">
            <p className="loading-error-msg">{loadingError}</p>
            <div className="loading-error-actions">
              <button className="aaa-choice active" onClick={startGame}>
                Retry
              </button>
              <button className="aaa-choice" onClick={returnToMenu}>
                Main menu
              </button>
            </div>
          </div>
        ) : (
          <div className="loading-meter">
            <div className="loading-track">
              <div className="loading-fill" style={{ width: `${progress}%` }} />
            </div>
            <div className="loading-meta">
              <span>{STAGE_COPY[stage]}</span>
              <span>{progress}%</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
