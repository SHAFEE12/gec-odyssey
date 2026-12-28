import React from 'react';
import { useGameStore } from '../state/gameStore';
import { useStoryStore } from './storyStore';

export const ChapterSummaryOverlay: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const chapterSummaryOpen = useStoryStore((s) => s.chapterSummaryOpen);
  const getCurrentChapter = useStoryStore((s) => s.getCurrentChapter);
  const enterFreeRoam = useStoryStore((s) => s.enterFreeRoam);
  const dismissChapterSummary = useStoryStore((s) => s.dismissChapterSummary);

  const chapter = getCurrentChapter();
  if (phase !== 'playing' || !chapterSummaryOpen || !chapter) return null;

  return (
    <div className="aaa-overlay" role="dialog" aria-modal="true" aria-label="Chapter One Complete">
      <div
        className="aaa-modal"
        style={{
          width: 'min(440px, 90vw)',
          textAlign: 'center',
          padding: '32px 28px',
        }}
      >
        <div
          style={{
            fontSize: '0.72rem',
            letterSpacing: '0.28em',
            textTransform: 'uppercase',
            color: '#94a3b8',
            marginBottom: 8,
          }}
        >
          GEC-ODYSSEY
        </div>
        <h2
          className="aaa-modal-title"
          style={{
            fontSize: '1.65rem',
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            marginBottom: 6,
          }}
        >
          THE UNKNOWN CALL
        </h2>
        <div
          style={{
            fontSize: '0.95rem',
            fontStyle: 'italic',
            color: '#e5b869',
            marginBottom: 26,
          }}
        >
          Chapter One Complete
        </div>

        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="aaa-choice active"
            onClick={() => {
              dismissChapterSummary();
              enterFreeRoam(true);
            }}
          >
            Continue Exploring
          </button>
          <button
            type="button"
            className="aaa-choice"
            onClick={() => {
              dismissChapterSummary();
              enterFreeRoam(false);
              returnToMenu();
            }}
          >
            Return to Main Menu
          </button>
        </div>
      </div>
    </div>
  );
};
