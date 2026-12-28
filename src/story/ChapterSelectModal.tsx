import React, { useEffect } from 'react';
import { useGameStore } from '../state/gameStore';
import { STORY_CHAPTERS } from './storyRegistry';
import { useStoryStore } from './storyStore';
import { resolveLocalizedText } from './storyTypes';

interface ChapterSelectModalProps {
  open: boolean;
  onClose: () => void;
}

export const ChapterSelectModal: React.FC<ChapterSelectModalProps> = ({ open, onClose }) => {
  const startGame = useGameStore((s) => s.startGame);
  const locale = useStoryStore((s) => s.locale);
  const unlockedChapters = useStoryStore((s) => s.unlockedChapters);
  const completedChapters = useStoryStore((s) => s.completedChapters);
  const currentChapterId = useStoryStore((s) => s.currentChapterId);
  const currentSceneId = useStoryStore((s) => s.currentSceneId);
  const startNewStory = useStoryStore((s) => s.startNewStory);
  const resumeStory = useStoryStore((s) => s.resumeStory);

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

  return (
    <div className="aaa-overlay" role="dialog" aria-modal="true" aria-label="Chapters">
      <div className="aaa-modal" style={{ width: 'min(540px, 92vw)' }}>
        <div className="aaa-modal-header">
          <div>
            <div className="story-summary-kicker">
              {locale === 'hi' ? 'कहानी अभियान' : 'Story Campaign · The Betrayal'}
            </div>
            <h2 className="aaa-modal-title">{locale === 'hi' ? 'अध्याय' : 'Chapters'}</h2>
          </div>
          <button type="button" className="aaa-text-btn" onClick={onClose}>
            Back
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {STORY_CHAPTERS.map((ch) => {
            const unlocked = unlockedChapters.includes(ch.id);
            const completed = completedChapters.includes(ch.id);
            const active = currentChapterId === ch.id && Boolean(currentSceneId) && !completed;
            const currentScene = active
              ? ch.scenes.find((sc) => sc.id === currentSceneId)
              : null;

            return (
              <div key={ch.id} className="journal-item" style={{ padding: 14 }}>
                <div className="journal-item-head">
                  <span>{resolveLocalizedText(ch.title, locale)}</span>
                  <span className={`journal-status ${completed ? 'done' : ''}`}>
                    {completed
                      ? locale === 'hi' ? 'पूर्ण' : 'Completed'
                      : active
                        ? locale === 'hi' ? 'जारी' : 'In Progress'
                        : unlocked
                          ? locale === 'hi' ? 'उपलब्ध' : 'Available'
                          : 'Locked'}
                  </span>
                </div>
                <p className="journal-item-copy" style={{ marginTop: 4 }}>
                  {resolveLocalizedText(ch.summary, locale)}
                </p>
                {currentScene && (
                  <div className="journal-next-step" style={{ marginTop: 6 }}>
                    {locale === 'hi' ? 'वर्तमान दृश्य:' : 'Current Scene:'}{' '}
                    {resolveLocalizedText(currentScene.title, locale)}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  {active && (
                    <button
                      type="button"
                      className="aaa-choice active"
                      onClick={() => {
                        resumeStory();
                        onClose();
                      startGame();
                    }}
                    >
                      {locale === 'hi' ? 'जारी रखें' : 'Continue'}
                    </button>
                  )}
                  {unlocked && (
                    <button
                      type="button"
                      className={`aaa-choice ${!active ? 'active' : ''}`}
                      onClick={() => {
                        startNewStory(ch.id);
                        onClose();
                        startGame();
                      }}
                    >
                      {active || completed
                        ? locale === 'hi' ? 'फिर से शुरू करें' : 'Restart Chapter'
                        : locale === 'hi' ? 'शुरू करें' : 'Start Chapter'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
