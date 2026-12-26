import React, { useState } from 'react';
import { GraphicsQuality, WeatherMode, useGameStore } from '../state/gameStore';
import { useCharacterStore } from '../character/characterStore';

const ALPHA_FEEDBACK_TEMPLATE = `GEC-ODYSSEY v0.1.0-alpha Feedback
1. Device & Browser (e.g., Windows 11, RTX 2050, Chrome):
2. Graphics Preset (LOW / MEDIUM / HIGH / ULTRA):
3. Loading Experience (Smooth / Slow / Errors):
4. Gameplay Smoothness / FPS feel:
5. Campus Recognition (Exterior / Buildings):
6. Character Controls & Animations:
7. Vehicle Controls (Motorcycle / Bicycle / Car):
8. Bugs Encountered:
9. Enjoyment Rating (1-5):
10. Suggested Improvements:`;

export const StartScreen: React.FC = () => {
  const startGame = useGameStore((s) => s.startGame);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const setGraphicsQuality = useGameStore((s) => s.setGraphicsQuality);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const setWeatherMode = useGameStore((s) => s.setWeatherMode);
  const isFullscreen = useGameStore((s) => s.isFullscreen);
  const setFullscreen = useGameStore((s) => s.setFullscreen);
  const openCustomizer = useCharacterStore((s) => s.openCustomizer);
  const displayName = useCharacterStore((s) => s.appearance.displayName);
  const [showAlphaInfo, setShowAlphaInfo] = useState(false);
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const feedbackUrl = import.meta.env.VITE_FEEDBACK_URL as string | undefined;

  const handleCopyFeedback = async () => {
    try {
      await navigator.clipboard.writeText(ALPHA_FEEDBACK_TEMPLATE);
      setCopiedFeedback(true);
      window.setTimeout(() => setCopiedFeedback(false), 2500);
    } catch {
      // Clipboard denied
    }
  };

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
    <div className="game-screen start-screen">
      <div className="start-vignette" />
      <div className="start-content">
        <div className="game-badge">ALPHA v0.1.0-alpha • OPEN-WORLD CAMPUS</div>
        <h1 className="game-title">
          GEC<span>-ODYSSEY</span>
        </h1>
        <p className="game-subtitle">
          GOVERNMENT ENGINEERING COLLEGE, SHEIKHPURA • BIHAR
        </p>

        <div className="start-actions">
          <button className="btn-primary" onClick={startGame}>
            ENTER CAMPUS
          </button>

          <button className="btn-secondary" onClick={openCustomizer}>
            CUSTOMIZE CHARACTER ({displayName.toUpperCase()})
          </button>

          <div className="quality-row">
            <span className="label-muted">GRAPHICS</span>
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

          <div className="quality-row">
            <span className="label-muted">WEATHER</span>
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

          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="btn-ghost" onClick={toggleFullscreen}>
              {isFullscreen ? 'EXIT FULLSCREEN' : 'FULLSCREEN MODE'}
            </button>
            <button className="btn-ghost" onClick={() => setShowAlphaInfo(true)}>
              ALPHA INFO & FEEDBACK
            </button>
          </div>
        </div>

        <div className="controls-strip">
          <span><b>WASD</b> Move</span>
          <span><b>SHIFT</b> Sprint</span>
          <span><b>SPACE</b> Jump</span>
          <span><b>MOUSE</b> Camera</span>
          <span><b>R</b> Respawn</span>
          <span><b>ESC</b> Pause</span>
        </div>

        <p style={{ marginTop: 10, fontSize: 11, color: '#94a3b8', maxWidth: 520, marginInline: 'auto' }}>
          Independent student-created project (no official college affiliation claimed) • Desktop
          keyboard &amp; mouse recommended • Campus buildings &amp; interiors are provisional.
        </p>
      </div>

      {showAlphaInfo && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            background: 'rgba(2, 6, 23, 0.84)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            className="pause-panel"
            style={{ maxWidth: 560, width: '100%', textAlign: 'left', maxHeight: '88vh', overflowY: 'auto' }}
          >
            <div className="game-badge">GEC-ODYSSEY v0.1.0-alpha</div>
            <h2 className="pause-title" style={{ marginBottom: 8 }}>
              Alpha Release Information
            </h2>
            <p style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.5, marginBottom: 10 }}>
              GEC-ODYSSEY is an <b>independent student-created</b> 3D campus exploration game
              inspired by Government Engineering College Sheikhpura, Bihar. No official
              institutional affiliation is claimed.
            </p>
            <p style={{ fontSize: 12.5, color: '#94a3b8', lineHeight: 1.5, marginBottom: 10 }}>
              <b>Provisional Geometry:</b> Exterior layout is guided by campus photos; building
              interiors and props are provisional approximations until verified measurements are
              integrated.
            </p>
            <p style={{ fontSize: 12.5, color: '#94a3b8', lineHeight: 1.5, marginBottom: 10 }}>
              <b>Recommended Setup &amp; Known Limitations:</b> Desktop browser (WebGL 2.0) with
              keyboard &amp; mouse. Mobile touch controls, multiplayer, and cloud saves are not
              included in this alpha. Progress is saved locally in browser <code>localStorage</code>.
            </p>
            <p style={{ fontSize: 12.5, color: '#94a3b8', lineHeight: 1.5, marginBottom: 14 }}>
              <b>Credits &amp; Licenses:</b> Procedural 3D geometry, PBR micro-textures &amp; Web
              Audio SFX; powered by React, Three.js, React Three Fiber, Drei, Rapier Physics, and
              Zustand (MIT / Apache-2.0).
            </p>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn-primary" onClick={handleCopyFeedback}>
                {copiedFeedback ? 'FEEDBACK TEMPLATE COPIED' : 'COPY FEEDBACK TEMPLATE'}
              </button>
              {feedbackUrl && (
                <a
                  className="btn-secondary"
                  href={feedbackUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
                >
                  OPEN FEEDBACK FORM
                </a>
              )}
              <button className="btn-ghost" onClick={() => setShowAlphaInfo(false)}>
                CLOSE
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
