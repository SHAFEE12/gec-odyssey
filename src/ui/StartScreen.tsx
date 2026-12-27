import React, { useEffect, useState } from 'react';
import { useGameStore } from '../state/gameStore';
import { useCharacterStore } from '../character/characterStore';
import { useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { SettingsModal } from './SettingsModal';
import { CreditsModal } from './CreditsModal';

type MenuActionId = 'play' | 'friends' | 'character' | 'settings' | 'credits';

const MENU_ITEMS: { id: MenuActionId; label: string }[] = [
  { id: 'play', label: 'Play Solo' },
  { id: 'friends', label: 'Play with Friends' },
  { id: 'character', label: 'Character' },
  { id: 'settings', label: 'Settings' },
  { id: 'credits', label: 'Credits' },
];

export const StartScreen: React.FC = () => {
  const startGame = useGameStore((s) => s.startGame);
  const openCustomizer = useCharacterStore((s) => s.openCustomizer);
  const isCustomizerOpen = useCharacterStore((s) => s.isCustomizerOpen);
  const setMpModalOpen = useMultiplayerStore((s) => s.setModalOpen);
  const mpModalOpen = useMultiplayerStore((s) => s.modalOpen);

  const [focusedIndex, setFocusedIndex] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [backdropReady, setBackdropReady] = useState(false);

  const activate = (id: MenuActionId) => {
    if (id === 'play') startGame();
    else if (id === 'friends') setMpModalOpen(true);
    else if (id === 'character') openCustomizer();
    else if (id === 'settings') setSettingsOpen(true);
    else if (id === 'credits') setCreditsOpen(true);
  };

  useEffect(() => {
    if (settingsOpen || creditsOpen || isCustomizerOpen || mpModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        setFocusedIndex((i) => (i + 1) % MENU_ITEMS.length);
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        setFocusedIndex((i) => (i - 1 + MENU_ITEMS.length) % MENU_ITEMS.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        activate(MENU_ITEMS[focusedIndex].id);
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

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <CreditsModal open={creditsOpen} onClose={() => setCreditsOpen(false)} />
    </div>
  );
};
