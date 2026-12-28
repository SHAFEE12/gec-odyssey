import React, { useEffect, useState } from 'react';
import { useGameStore } from '../state/gameStore';
import { useCharacterStore } from '../character/characterStore';
import { useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { useStoryStore } from '../story/storyStore';
import { ChapterSelectModal } from '../story/ChapterSelectModal';
import { audioManager } from '../audio/audioManager';
import { SettingsModal } from './SettingsModal';
import { CreditsModal } from './CreditsModal';

type MenuActionId =
  | 'continue_story'
  | 'new_story'
  | 'free_roam'
  | 'friends'
  | 'chapters'
  | 'character'
  | 'settings'
  | 'credits';

export const StartScreen: React.FC = () => {
  const startGame = useGameStore((s) => s.startGame);
  const openCustomizer = useCharacterStore((s) => s.openCustomizer);
  const isCustomizerOpen = useCharacterStore((s) => s.isCustomizerOpen);
  const setMpModalOpen = useMultiplayerStore((s) => s.setModalOpen);
  const mpModalOpen = useMultiplayerStore((s) => s.modalOpen);

  const hasResumable = useStoryStore((s) => s.hasResumableStory());
  const startNewStory = useStoryStore((s) => s.startNewStory);
  const resumeStory = useStoryStore((s) => s.resumeStory);
  const enterFreeRoam = useStoryStore((s) => s.enterFreeRoam);

  const MENU_ITEMS: { id: MenuActionId; label: string }[] = [
    ...(hasResumable ? [{ id: 'continue_story' as const, label: 'Continue Story' }] : []),
    { id: 'new_story', label: hasResumable ? 'New Story' : 'Start Story' },
    { id: 'free_roam', label: 'Free Roam' },
    { id: 'friends', label: 'Play with Friends' },
    { id: 'chapters', label: 'Chapters' },
    { id: 'character', label: 'Character' },
    { id: 'settings', label: 'Settings' },
    { id: 'credits', label: 'Credits' },
  ];

  const [focusedIndex, setFocusedIndex] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [chaptersOpen, setChaptersOpen] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [backdropReady, setBackdropReady] = useState(false);

  const activate = (id: MenuActionId) => {
    audioManager.unlockAndStart();
    if (id === 'continue_story') {
      resumeStory();
      startGame();
    } else if (id === 'new_story') {
      if (hasResumable) {
        setConfirmOverwrite(true);
      } else {
        startNewStory('ch1_unknown_call');
        startGame();
      }
    } else if (id === 'free_roam') {
      enterFreeRoam();
      startGame();
    } else if (id === 'friends') {
      setMpModalOpen(true);
    } else if (id === 'chapters') {
      setChaptersOpen(true);
    } else if (id === 'character') {
      openCustomizer();
    } else if (id === 'settings') {
      setSettingsOpen(true);
    } else if (id === 'credits') {
      setCreditsOpen(true);
    }
  };

  useEffect(() => {
    if (settingsOpen || creditsOpen || chaptersOpen || confirmOverwrite || isCustomizerOpen || mpModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        setFocusedIndex((i) => (i + 1) % MENU_ITEMS.length);
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        setFocusedIndex((i) => (i - 1 + MENU_ITEMS.length) % MENU_ITEMS.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = MENU_ITEMS[focusedIndex];
        if (item) activate(item.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="game-screen menu-screen">
      {/* Lightweight scenic campus backdrop (cached still image; fallback twilight atmosphere) */}
      <img
        src="/assets/images/campus_backdrop.jpg"
        alt=""
        aria-hidden="true"
        className={`menu-backdrop ${backdropReady ? 'ready' : ''}`}
        onLoad={() => setBackdropReady(true)}
        onError={() => setBackdropReady(false)}
      />
      <div className="menu-scrim" />

      <aside className="menu-rail" aria-label="Main navigation">
        <div className="brand-lockup">
          <span className="brand-kicker">GEC</span>
          <h1 className="brand-wordmark">ODYSSEY</h1>
          <span className="brand-location">SHEIKHPURA</span>
        </div>

        <div className="brand-rule" />

        <nav className="menu-nav">
          {MENU_ITEMS.map((item, idx) => {
            const active = idx === focusedIndex;
            return (
              <button
                key={item.id}
                className={`menu-item ${active ? 'active' : ''}`}
                onMouseEnter={() => setFocusedIndex(idx)}
                onFocus={() => setFocusedIndex(idx)}
                onClick={() => activate(item.id)}
              >
                <span className="menu-indicator" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {confirmOverwrite && (
        <div className="aaa-overlay" role="dialog" aria-modal="true" aria-label="Start New Story">
          <div className="aaa-modal" style={{ width: 'min(400px, 90vw)' }}>
            <div className="aaa-modal-header">
              <h2 className="aaa-modal-title">Start New Story</h2>
            </div>
            <p className="journal-item-copy" style={{ marginBottom: 18 }}>
              Replace your active Chapter One checkpoint and begin from the start? Your exploration, racing, and sports records stay intact.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                className="aaa-choice active"
                onClick={() => {
                  setConfirmOverwrite(false);
                  startNewStory('ch1_unknown_call');
                  startGame();
                }}
              >
                Begin Chapter One
              </button>
              <button className="aaa-choice" onClick={() => setConfirmOverwrite(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <ChapterSelectModal open={chaptersOpen} onClose={() => setChaptersOpen(false)} />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <CreditsModal open={creditsOpen} onClose={() => setCreditsOpen(false)} />
    </div>
  );
};
