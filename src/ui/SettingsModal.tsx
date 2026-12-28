import React, { useEffect, useState } from 'react';
import { GraphicsQuality, WeatherMode, useGameStore } from '../state/gameStore';
import { useStoryStore } from '../story/storyStore';

export type SettingsTab = 'graphics' | 'audio' | 'controls' | 'gameplay' | 'display';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const KEY_BINDINGS: Array<[string, string]> = [
  ['Move', 'W A S D'],
  ['Sprint', 'Shift'],
  ['Jump / Handbrake', 'Space'],
  ['Interact / Mount / Talk', 'E'],
  ['Smartphone (Story)', 'P'],
  ['Campus Map', 'M'],
  ['Mission Journal', 'J'],
  ['Vehicle Camera', 'C'],
  ['Vehicle Horn', 'H'],
  ['Reset Vehicle / Position', 'R'],
  ['Pause / Back', 'Esc'],
];

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose }) => {
  const [tab, setTab] = useState<SettingsTab>('graphics');

  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const setGraphicsQuality = useGameStore((s) => s.setGraphicsQuality);
  const lowMemoryMode = useGameStore((s) => s.lowMemoryMode);
  const setLowMemoryMode = useGameStore((s) => s.setLowMemoryMode);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const setWeatherMode = useGameStore((s) => s.setWeatherMode);
  const timeScale = useGameStore((s) => s.timeScale);
  const setTimeScale = useGameStore((s) => s.setTimeScale);
  const clockDisplay = useGameStore((s) => s.clockDisplay);

  const mouseSensitivity = useGameStore((s) => s.mouseSensitivity);
  const setMouseSensitivity = useGameStore((s) => s.setMouseSensitivity);
  const invertY = useGameStore((s) => s.invertY);
  const setInvertY = useGameStore((s) => s.setInvertY);
  const reducedCameraMotion = useGameStore((s) => s.reducedCameraMotion);
  const toggleReducedCameraMotion = useGameStore((s) => s.toggleReducedCameraMotion);

  const masterVolume = useGameStore((s) => s.masterVolume);
  const setMasterVolume = useGameStore((s) => s.setMasterVolume);
  const sfxVolume = useGameStore((s) => s.sfxVolume);
  const setSfxVolume = useGameStore((s) => s.setSfxVolume);
  const ambienceVolume = useGameStore((s) => s.ambienceVolume);
  const setAmbienceVolume = useGameStore((s) => s.setAmbienceVolume);
  const musicVolume = useGameStore((s) => s.musicVolume);
  const setMusicVolume = useGameStore((s) => s.setMusicVolume);
  const isMuted = useGameStore((s) => s.isMuted);
  const toggleMute = useGameStore((s) => s.toggleMute);

  const showFps = useGameStore((s) => s.showFps);
  const toggleFps = useGameStore((s) => s.toggleFps);
  const showControls = useGameStore((s) => s.showControls);
  const toggleControls = useGameStore((s) => s.toggleControls);
  const isFullscreen = useGameStore((s) => s.isFullscreen);
  const setFullscreen = useGameStore((s) => s.setFullscreen);

  const storyLocale = useStoryStore((s) => s.locale);
  const setStoryLocale = useStoryStore((s) => s.setLocale);
  const subtitlesEnabled = useStoryStore((s) => s.subtitlesEnabled);
  const setSubtitlesEnabled = useStoryStore((s) => s.setSubtitlesEnabled);
  const dialogueVolume = useStoryStore((s) => s.dialogueVolume);
  const setDialogueVolume = useStoryStore((s) => s.setDialogueVolume);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;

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
  const tabs: { id: SettingsTab; label: string }[] = [
    { id: 'graphics', label: 'Graphics' },
    { id: 'audio', label: 'Audio' },
    { id: 'controls', label: 'Controls' },
    { id: 'gameplay', label: 'Gameplay' },
    { id: 'display', label: 'Display' },
  ];

  return (
    <div className="aaa-overlay" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="aaa-modal">
        <div className="aaa-modal-header">
          <h2 className="aaa-modal-title">Settings</h2>
          <button className="aaa-text-btn" onClick={onClose}>
            Back
          </button>
        </div>

        <div className="aaa-settings-shell">
          <nav className="aaa-tabs" aria-label="Settings categories">
            {tabs.map((t) => (
              <button
                key={t.id}
                className={`aaa-tab-btn ${tab === t.id ? 'active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </nav>

          <div className="aaa-settings-body">
            {tab === 'graphics' && (
              <div className="aaa-setting-list">
                <div className="aaa-setting-item">
                  <span>Quality preset</span>
                  <div className="aaa-choice-group">
                    {qualities.map((q) => (
                      <button
                        key={q}
                        className={`aaa-choice ${graphicsQuality === q ? 'active' : ''}`}
                        onClick={() => setGraphicsQuality(q)}
                      >
                        {q.charAt(0).toUpperCase() + q.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="aaa-setting-item">
                  <span>Dual-Client / Low-VRAM Mode</span>
                  <button
                    className={`aaa-choice ${lowMemoryMode ? 'active' : ''}`}
                    onClick={() => setLowMemoryMode(!lowMemoryMode)}
                  >
                    {lowMemoryMode ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              </div>
            )}

            {tab === 'audio' && (
              <div className="aaa-setting-list">
                <div className="aaa-setting-item">
                  <span>Audio output</span>
                  <button className={`aaa-choice ${!isMuted ? 'active' : ''}`} onClick={toggleMute}>
                    {isMuted ? 'Muted' : 'Enabled'}
                  </button>
                </div>
                <div className="aaa-setting-item">
                  <span>Master volume</span>
                  <div className="aaa-slider-wrap">
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={masterVolume}
                      onChange={(e) => setMasterVolume(parseFloat(e.target.value))}
                    />
                    <span className="aaa-mono-val">{Math.round(masterVolume * 100)}%</span>
                  </div>
                </div>
                <div className="aaa-setting-item">
                  <span>Sound effects</span>
                  <div className="aaa-slider-wrap">
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={sfxVolume}
                      onChange={(e) => setSfxVolume(parseFloat(e.target.value))}
                    />
                    <span className="aaa-mono-val">{Math.round(sfxVolume * 100)}%</span>
                  </div>
                </div>
                <div className="aaa-setting-item">
                  <span>Campus ambience</span>
                  <div className="aaa-slider-wrap">
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={ambienceVolume}
                      onChange={(e) => setAmbienceVolume(parseFloat(e.target.value))}
                    />
                    <span className="aaa-mono-val">{Math.round(ambienceVolume * 100)}%</span>
                  </div>
                </div>
                <div className="aaa-setting-item">
                  <span>Music volume</span>
                  <div className="aaa-slider-wrap">
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={musicVolume}
                      onChange={(e) => setMusicVolume(parseFloat(e.target.value))}
                    />
                    <span className="aaa-mono-val">{Math.round(musicVolume * 100)}%</span>
                  </div>
                </div>
                <div className="aaa-setting-item">
                  <span>Dialogue volume</span>
                  <div className="aaa-slider-wrap">
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={dialogueVolume}
                      onChange={(e) => setDialogueVolume(parseFloat(e.target.value))}
                    />
                    <span className="aaa-mono-val">{Math.round(dialogueVolume * 100)}%</span>
                  </div>
                </div>
              </div>
            )}

            {tab === 'controls' && (
              <div className="aaa-setting-list">
                <div className="aaa-setting-item">
                  <span>Mouse sensitivity</span>
                  <div className="aaa-slider-wrap">
                    <input
                      type="range"
                      min="0.3"
                      max="2.5"
                      step="0.1"
                      value={mouseSensitivity}
                      onChange={(e) => setMouseSensitivity(parseFloat(e.target.value))}
                    />
                    <span className="aaa-mono-val">{mouseSensitivity.toFixed(1)}x</span>
                  </div>
                </div>
                <div className="aaa-setting-item">
                  <span>Invert look vertical</span>
                  <button
                    className={`aaa-choice ${invertY ? 'active' : ''}`}
                    onClick={() => setInvertY(!invertY)}
                  >
                    {invertY ? 'Inverted' : 'Standard'}
                  </button>
                </div>
                <div className="aaa-setting-item">
                  <span>Camera motion &amp; impact shake</span>
                  <button
                    className={`aaa-choice ${reducedCameraMotion ? 'active' : ''}`}
                    onClick={toggleReducedCameraMotion}
                  >
                    {reducedCameraMotion ? 'Reduced' : 'Full'}
                  </button>
                </div>
                <div className="aaa-key-table">
                  {KEY_BINDINGS.map(([action, key]) => (
                    <div key={action} className="aaa-key-row">
                      <span>{action}</span>
                      <kbd>{key}</kbd>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'gameplay' && (
              <div className="aaa-setting-list">
                <div className="aaa-setting-item">
                  <span>Weather</span>
                  <div className="aaa-choice-group">
                    {weathers.map((w) => (
                      <button
                        key={w}
                        className={`aaa-choice ${weatherMode === w ? 'active' : ''}`}
                        onClick={() => setWeatherMode(w)}
                      >
                        {w.charAt(0).toUpperCase() + w.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="aaa-setting-item">
                  <span>Time speed ({clockDisplay.formatted})</span>
                  <div className="aaa-choice-group">
                    {[1, 5, 20].map((s) => (
                      <button
                        key={s}
                        className={`aaa-choice ${timeScale === s ? 'active' : ''}`}
                        onClick={() => setTimeScale(s)}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>
                <div className="aaa-setting-item">
                  <span>Story subtitles</span>
                  <button
                    className={`aaa-choice ${subtitlesEnabled ? 'active' : ''}`}
                    onClick={() => setSubtitlesEnabled(!subtitlesEnabled)}
                  >
                    {subtitlesEnabled ? 'Enabled' : 'Hidden'}
                  </button>
                </div>
                <div className="aaa-setting-item">
                  <span>Story language</span>
                  <div className="aaa-choice-group">
                    <button
                      className={`aaa-choice ${storyLocale === 'en' ? 'active' : ''}`}
                      onClick={() => setStoryLocale('en')}
                    >
                      English
                    </button>
                    <button
                      className={`aaa-choice ${storyLocale === 'hi' ? 'active' : ''}`}
                      onClick={() => setStoryLocale('hi')}
                    >
                      हिन्दी
                    </button>
                  </div>
                </div>
              </div>
            )}

            {tab === 'display' && (
              <div className="aaa-setting-list">
                <div className="aaa-setting-item">
                  <span>Window mode</span>
                  <button className={`aaa-choice ${isFullscreen ? 'active' : ''}`} onClick={toggleFullscreen}>
                    {isFullscreen ? 'Fullscreen' : 'Windowed'}
                  </button>
                </div>
                <div className="aaa-setting-item">
                  <span>Performance overlay</span>
                  <button className={`aaa-choice ${showFps ? 'active' : ''}`} onClick={toggleFps}>
                    {showFps ? 'Visible' : 'Hidden'}
                  </button>
                </div>
                <div className="aaa-setting-item">
                  <span>Control hints</span>
                  <button className={`aaa-choice ${showControls ? 'active' : ''}`} onClick={toggleControls}>
                    {showControls ? 'Visible' : 'Hidden'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
