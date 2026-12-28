import React, { useEffect, useState } from 'react';
import { audioManager } from '../audio/audioManager';
import { inputManager } from '../input/inputManager';
import { useGameStore } from '../state/gameStore';
import { getStoryCharacter } from './characterRegistry';
import { useStoryStore } from './storyStore';
import { resolveLocalizedText } from './storyTypes';

export const StoryDialogueOverlay: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const activeDialogue = useStoryStore((s) => s.activeDialogue);
  const locale = useStoryStore((s) => s.locale);
  const subtitlesEnabled = useStoryStore((s) => s.subtitlesEnabled);
  const getCurrentDialogueView = useStoryStore((s) => s.getCurrentDialogueView);
  const advanceDialogue = useStoryStore((s) => s.advanceDialogue);
  const selectDialogueChoice = useStoryStore((s) => s.selectDialogueChoice);
  const closeDialogue = useStoryStore((s) => s.closeDialogue);

  const [showHistory, setShowHistory] = useState(false);

  const view = getCurrentDialogueView();

  const isHandsFree = view?.source === 'hands_free';

  useEffect(() => {
    if (!view || phase !== 'playing') return;
    if (!isHandsFree) {
      inputManager.exitPointerLock();
    }
    if (view.voiceAssetId) {
      void audioManager.playVoiceOver(view.voiceAssetId);
    }
  }, [view?.treeId, view?.nodeId, view?.text, phase, isHandsFree]);

  useEffect(() => {
    if (!view || phase !== 'playing') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') {
        if (view.choices.length === 0) {
          e.preventDefault();
          e.stopPropagation();
          audioManager.playUiConfirm();
          advanceDialogue();
        }
      } else if (e.code === 'Digit1' && view.choices[0]) {
        e.preventDefault();
        audioManager.playUiConfirm();
        selectDialogueChoice(view.choices[0].id);
      } else if (e.code === 'Digit2' && view.choices[1]) {
        e.preventDefault();
        audioManager.playUiConfirm();
        selectDialogueChoice(view.choices[1].id);
      } else if (e.code === 'Digit3' && view.choices[2]) {
        e.preventDefault();
        audioManager.playUiConfirm();
        selectDialogueChoice(view.choices[2].id);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [view, phase, advanceDialogue, selectDialogueChoice]);

  if (phase !== 'playing' || !activeDialogue || !view) return null;

  const charDef = getStoryCharacter(view.speakerId);

  if (isHandsFree) {
    return (
      <div
        style={{
          position: 'fixed',
          bottom: 24,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 27,
          width: 'min(540px, 90vw)',
          padding: '12px 16px',
          background: 'rgba(10, 13, 18, 0.86)',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          borderRadius: 10,
          backdropFilter: 'blur(10px)',
          color: '#f8fafc',
          boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
        }}
        role="status"
        aria-label={view.speakerName}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#e5b869', letterSpacing: '0.04em' }}>
            {view.speakerName}
            {view.treeId === 'dlg_s11_second_call'
              ? locale === 'hi' ? ' · हैंड्स-फ़्री कॉल' : ' · Hands-Free'
              : ''}
          </span>
          <button
            type="button"
            className="aaa-text-btn"
            style={{ fontSize: '0.72rem', opacity: 0.85 }}
            onClick={() => {
              audioManager.playUiConfirm();
              advanceDialogue();
            }}
          >
            {view.hasMoreLines
              ? locale === 'hi' ? 'आगे [E / Space]' : 'Next [E / Space]'
              : locale === 'hi' ? 'समाप्त [E / Space]' : 'Done [E / Space]'}
          </button>
        </div>
        {subtitlesEnabled && (
          <div style={{ fontSize: '0.94rem', lineHeight: 1.45 }}>{view.text}</div>
        )}
      </div>
    );
  }

  return (
    <div className="story-dialogue-layer" role="dialog" aria-modal="true" aria-label={view.speakerName}>
      <div className="story-dialogue-card">
        <div className="story-dialogue-head">
          <div className="story-speaker-wrap">
            <span
              className="story-avatar-dot"
              style={{ background: charDef.appearance.accentColor }}
            />
            <div>
              <div className="story-speaker-name">{view.speakerName}</div>
              <div className="story-speaker-role">
                {resolveLocalizedText(charDef.role, locale)} · {view.emotion}
                {view.source === 'phone' ? ' · Phone' : ''}
              </div>
            </div>
          </div>

          <div className="story-dialogue-head-actions">
            <button
              type="button"
              className="aaa-text-btn muted"
              onClick={() => setShowHistory((v) => !v)}
            >
              {showHistory ? 'Hide Log' : 'Log'}
            </button>
            {view.source === 'phone' && (
              <button
                type="button"
                className="aaa-text-btn muted"
                onClick={closeDialogue}
              >
                End Call
              </button>
            )}
          </div>
        </div>

        {showHistory && activeDialogue.history.length > 1 && (
          <div className="story-dialogue-history">
            {activeDialogue.history.slice(0, -1).map((h, idx) => {
              const ch = getStoryCharacter(h.speakerId);
              return (
                <div key={idx} className="story-history-entry">
                  <strong>{resolveLocalizedText(ch.displayName, locale)}:</strong>{' '}
                  <span>{resolveLocalizedText(h.text, locale)}</span>
                </div>
              );
            })}
          </div>
        )}

        {subtitlesEnabled ? (
          <p className="story-dialogue-text">&ldquo;{view.text}&rdquo;</p>
        ) : (
          <p className="story-dialogue-text muted">
            ({view.speakerName} speaking — subtitles disabled in Settings)
          </p>
        )}

        {view.choices.length > 0 ? (
          <div className="story-choice-list">
            {view.choices.map((choice, idx) => (
              <button
                key={choice.id}
                type="button"
                className="story-choice-btn"
                onClick={() => {
                  audioManager.playUiConfirm();
                  selectDialogueChoice(choice.id);
                }}
              >
                <span className="story-choice-num">{idx + 1}</span>
                <span>{resolveLocalizedText(choice.label, locale)}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="story-dialogue-footer">
            <button
              type="button"
              className="aaa-choice active"
              onClick={() => {
                audioManager.playUiConfirm();
                advanceDialogue();
              }}
            >
              {view.hasMoreLines
                ? locale === 'hi' ? 'आगे [Space / E]' : 'Continue [Space / E]'
                : locale === 'hi' ? 'समाप्त [Space / E]' : 'Finish [Space / E]'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
