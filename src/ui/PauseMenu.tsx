import React from 'react';
import { GraphicsQuality, WeatherMode, useGameStore } from '../state/gameStore';
import { useCharacterStore } from '../character/characterStore';

export const PauseMenu: React.FC = () => {
  const resumeGame = useGameStore((s) => s.resumeGame);
  const triggerRespawn = useGameStore((s) => s.triggerRespawn);
  const openCustomizer = useCharacterStore((s) => s.openCustomizer);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const setGraphicsQuality = useGameStore((s) => s.setGraphicsQuality);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const setWeatherMode = useGameStore((s) => s.setWeatherMode);
  const mouseSensitivity = useGameStore((s) => s.mouseSensitivity);
  const setMouseSensitivity = useGameStore((s) => s.setMouseSensitivity);
  const invertY = useGameStore((s) => s.invertY);
  const setInvertY = useGameStore((s) => s.setInvertY);
  const showFps = useGameStore((s) => s.showFps);
  const toggleFps = useGameStore((s) => s.toggleFps);
  const showControls = useGameStore((s) => s.showControls);
  const toggleControls = useGameStore((s) => s.toggleControls);
  const masterVolume = useGameStore((s) => s.masterVolume);
  const setMasterVolume = useGameStore((s) => s.setMasterVolume);
  const sfxVolume = useGameStore((s) => s.sfxVolume);
  const setSfxVolume = useGameStore((s) => s.setSfxVolume);
  const ambienceVolume = useGameStore((s) => s.ambienceVolume);
  const setAmbienceVolume = useGameStore((s) => s.setAmbienceVolume);
  const isMuted = useGameStore((s) => s.isMuted);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const isFullscreen = useGameStore((s) => s.isFullscreen);
  const setFullscreen = useGameStore((s) => s.setFullscreen);
  const timeScale = useGameStore((s) => s.timeScale);
  const setTimeScale = useGameStore((s) => s.setTimeScale);
  const clockDisplay = useGameStore((s) => s.clockDisplay);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setFullscreen(true);
      } else {
        await document.exitFullscreen();
        setFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  const qualities: GraphicsQuality[] = ['low', 'medium', 'high', 'ultra'];
  const weathers: WeatherMode[] = ['clear', 'cloudy', 'foggy', 'rain'];

  return (
    <div className="game-screen pause-screen">
      <div className="pause-panel">
        <div className="game-badge">GAME PAUSED</div>
        <h2 className="pause-title">GEC-ODYSSEY</h2>

        <div className="pause-section">
          <button className="btn-primary" onClick={resumeGame}>
            RESUME EXPLORATION
          </button>
          <button
            className="btn-secondary"
            onClick={() => {
              triggerRespawn();
              resumeGame();
            }}
          >
            RESPAWN AT MAIN GATE
          </button>
          <button className="btn-secondary" onClick={openCustomizer}>
            CUSTOMIZE CHARACTER
          </button>
        </div>

        <div className="settings-box">
          <div className="setting-row">
            <span>Graphics Quality</span>
            <div className="segmented">
              {qualities.map((q) => (
                <button
                  key={q}
                  className={`seg-btn ${graphicsQuality === q ? 'active' : ''}`}
                  onClick={() => setGraphicsQuality(q)}
                >
                  {q.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="setting-row">
            <span>Weather</span>
            <div className="segmented">
              {weathers.map((w) => (
                <button
                  key={w}
                  className={`seg-btn ${weatherMode === w ? 'active' : ''}`}
                  onClick={() => setWeatherMode(w)}
                >
                  {w.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="setting-row">
            <span>Mouse Sensitivity ({mouseSensitivity.toFixed(1)}x)</span>
            <input
              type="range"
              min="0.3"
              max="2.5"
              step="0.1"
              value={mouseSensitivity}
              onChange={(e) => setMouseSensitivity(parseFloat(e.target.value))}
            />
          </div>

          <div className="setting-row">
            <span>Invert Camera Y</span>
            <button className={`toggle-btn ${invertY ? 'on' : ''}`} onClick={() => setInvertY(!invertY)}>
              {invertY ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="setting-row">
            <span>Audio Mute</span>
            <button className={`toggle-btn ${isMuted ? 'on' : ''}`} onClick={toggleMute}>
              {isMuted ? 'MUTED' : 'ACTIVE'}
            </button>
          </div>

          <div className="setting-row">
            <span>Master Volume ({Math.round(masterVolume * 100)}%)</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={masterVolume}
              onChange={(e) => setMasterVolume(parseFloat(e.target.value))}
            />
          </div>

          <div className="setting-row">
            <span>SFX Volume ({Math.round(sfxVolume * 100)}%)</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={sfxVolume}
              onChange={(e) => setSfxVolume(parseFloat(e.target.value))}
            />
          </div>

          <div className="setting-row">
            <span>Ambience Volume ({Math.round(ambienceVolume * 100)}%)</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={ambienceVolume}
              onChange={(e) => setAmbienceVolume(parseFloat(e.target.value))}
            />
          </div>

          <div className="setting-row">
            <span>FPS Counter</span>
            <button className={`toggle-btn ${showFps ? 'on' : ''}`} onClick={toggleFps}>
              {showFps ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="setting-row">
            <span>Movement Hints</span>
            <button className={`toggle-btn ${showControls ? 'on' : ''}`} onClick={toggleControls}>
              {showControls ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="setting-row">
            <span>Clock Speed ({clockDisplay.formatted})</span>
            <div className="segmented">
              {[1, 10, 60].map((spd) => (
                <button
                  key={spd}
                  className={`seg-btn ${timeScale === spd ? 'active' : ''}`}
                  onClick={() => setTimeScale(spd)}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          <div className="setting-row">
            <span>Fullscreen</span>
            <button className={`toggle-btn ${isFullscreen ? 'on' : ''}`} onClick={toggleFullscreen}>
              {isFullscreen ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        <button className="btn-ghost" onClick={returnToMenu}>
          QUIT TO TITLE
        </button>
      </div>
    </div>
  );
};
