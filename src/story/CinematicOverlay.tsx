import React, { useEffect } from 'react';
import { inputManager } from '../input/inputManager';
import { useGameStore } from '../state/gameStore';
import { getStoryCharacter } from './characterRegistry';
import { useStoryStore } from './storyStore';
import { resolveLocalizedText } from './storyTypes';

export const CinematicOverlay: React.FC = () => {
  const activeCinematic = useStoryStore((s) => s.activeCinematic);
  const locale = useStoryStore((s) => s.locale);
  const subtitlesEnabled = useStoryStore((s) => s.subtitlesEnabled);
  const toggleCinematicPause = useStoryStore((s) => s.toggleCinematicPause);
  const advanceCinematicShot = useStoryStore((s) => s.advanceCinematicShot);
  const skipCinematic = useStoryStore((s) => s.skipCinematic);
  const getCurrentChapter = useStoryStore((s) => s.getCurrentChapter);
  const phase = useGameStore((s) => s.phase);

  const chapter = getCurrentChapter();
  const seq = activeCinematic ? chapter?.cinematics[activeCinematic.sequenceId] : undefined;
  const shot = seq && activeCinematic ? seq.shots[activeCinematic.shotIndex] : undefined;
  const waitForAdvance = Boolean(shot?.waitForAdvance);

  useEffect(() => {
    if (!activeCinematic || phase !== 'playing') return;
    inputManager.exitPointerLock();
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyE') {
        if (waitForAdvance && !activeCinematic.paused) {
          e.preventDefault();
          advanceCinematicShot();
        }
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (waitForAdvance && !activeCinematic.paused) {
          advanceCinematicShot();
        } else {
          toggleCinematicPause();
        }
      } else if (e.code === 'KeyP') {
        e.preventDefault();
        toggleCinematicPause();
      } else if (e.code === 'KeyX' || e.code === 'Enter') {
        e.preventDefault();
        skipCinematic();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeCinematic, phase, waitForAdvance, toggleCinematicPause, advanceCinematicShot, skipCinematic]);

  if (!activeCinematic || phase !== 'playing' || !seq || !shot) return null;

  const speakerName = shot.speakerId ? getStoryCharacter(shot.speakerId).shortName : null;
  const pauseHint = waitForAdvance && !activeCinematic.paused ? 'P' : 'Space / P';

  return (
    <div className="story-cinematic-layer" aria-label="Cinematic sequence">
      <div className="story-letterbox top">
        <div className="story-cinematic-header">
          <span className="story-cinematic-title">
            {resolveLocalizedText(seq.title, locale)}
          </span>
          <div className="story-cinematic-controls">
            {seq.pausable && (
              <button
                type="button"
                className="aaa-text-btn"
                onClick={toggleCinematicPause}
              >
                {activeCinematic.paused
                  ? locale === 'hi' ? `जारी रखें [${pauseHint}]` : `Resume [${pauseHint}]`
                  : locale === 'hi' ? `रोकें [${pauseHint}]` : `Pause [${pauseHint}]`}
              </button>
            )}
            {seq.skippable && (
              <button
                type="button"
                className="aaa-text-btn"
                onClick={skipCinematic}
              >
                {locale === 'hi' ? 'स्किप [Enter]' : 'Skip [Enter]'}
              </button>
            )}
          </div>
        </div>
      </div>

      {activeCinematic.paused && (
        <div className="story-cinematic-paused-badge">
          {locale === 'hi' ? 'सीन रुका हुआ है' : 'SCENE PAUSED'}
        </div>
      )}

      <div className="story-letterbox bottom">
        {subtitlesEnabled && shot.subtitle && (
          <div className="story-subtitle-line">
            {speakerName && (
              <span style={{ color: '#e5b869', fontWeight: 600, marginRight: 8 }}>
                {speakerName}:
              </span>
            )}
            <span>{resolveLocalizedText(shot.subtitle, locale)}</span>
          </div>
        )}
        {shot.waitForAdvance && !activeCinematic.paused && (
          <button
            type="button"
            className="aaa-text-btn"
            style={{ marginTop: 8, fontSize: '0.78rem', opacity: 0.9 }}
            onClick={advanceCinematicShot}
          >
            {locale === 'hi' ? 'आगे बढ़ें [Space / E]' : 'Continue [Space / E]'}
          </button>
        )}
      </div>
    </div>
  );
};
