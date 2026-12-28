import React, { useEffect, useState } from 'react';
import { useGameStore } from '../state/gameStore';
import { useCharacterStore } from '../character/characterStore';
import { useProgressionStore } from '../missions/progressionStore';
import { useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { multiplayerManager } from '../multiplayer/multiplayerManager';
import { useStoryStore } from '../story/storyStore';
import { SettingsModal } from './SettingsModal';

export const PauseMenu: React.FC = () => {
  const resumeGame = useGameStore((s) => s.resumeGame);
  const triggerRespawn = useGameStore((s) => s.triggerRespawn);
  const setMapOpen = useGameStore((s) => s.setMapOpen);
  const openCustomizer = useCharacterStore((s) => s.openCustomizer);
  const setJournalOpen = useProgressionStore((s) => s.setJournalOpen);
  const returnToMenu = useGameStore((s) => s.returnToMenu);
  const mpMode = useMultiplayerStore((s) => s.mode);
  const setMpModalOpen = useMultiplayerStore((s) => s.setModalOpen);
  const mpModalOpen = useMultiplayerStore((s) => s.modalOpen);
  const campaignMode = useStoryStore((s) => s.campaignMode);
  const setPhoneOpen = useStoryStore((s) => s.setPhoneOpen);
  const recoverToCheckpoint = useStoryStore((s) => s.recoverToCheckpoint);

  const [focusedIndex, setFocusedIndex] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const actions = [
    { id: 'resume', label: 'Resume' },
    ...(mpMode === 'multiplayer' ? [{ id: 'session', label: 'Session & Invite' }] : []),
    ...(campaignMode === 'story' ? [{ id: 'phone', label: 'Phone' }] : []),
    { id: 'map', label: 'Campus map' },
    { id: 'journal', label: 'Journal' },
    ...(campaignMode === 'story' ? [{ id: 'checkpoint', label: 'Last checkpoint' }] : []),
    { id: 'character', label: 'Character' },
    { id: 'settings', label: 'Settings' },
    { id: 'respawn', label: 'Return to gate' },
    { id: 'menu', label: mpMode === 'multiplayer' ? 'Leave session' : 'Main menu' },
  ];

  const triggerAction = (id: string) => {
    if (id === 'resume') resumeGame();
    else if (id === 'session') setMpModalOpen(true);
    else if (id === 'phone') {
      resumeGame();
      setPhoneOpen(true);
    } else if (id === 'checkpoint') {
      recoverToCheckpoint();
      resumeGame();
    } else if (id === 'map') {
      resumeGame();
      setMapOpen(true);
    } else if (id === 'journal') {
      resumeGame();
      setJournalOpen(true);
    } else if (id === 'character') openCustomizer();
    else if (id === 'settings') setSettingsOpen(true);
    else if (id === 'respawn') {
      triggerRespawn();
      resumeGame();
    } else if (id === 'menu') {
      if (mpMode === 'multiplayer') {
        multiplayerManager.leaveRoom(true);
      } else {
        returnToMenu();
      }
    }
  };

  useEffect(() => {
    if (settingsOpen || mpModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        resumeGame();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIndex((i) => (i + 1) % actions.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex((i) => (i - 1 + actions.length) % actions.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        triggerAction(actions[focusedIndex].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="game-screen pause-screen" role="dialog" aria-modal="true" aria-label="Paused">
      <aside className="menu-rail pause-rail">
        <div className="brand-lockup">
          <span className="brand-kicker">PAUSED</span>
          <h2 className="brand-wordmark small">ODYSSEY</h2>
        </div>

        <div className="brand-rule" />

        <nav className="menu-nav">
          {actions.map((item, idx) => (
            <button
              key={item.id}
              className={`menu-item ${idx === focusedIndex ? 'active' : ''}`}
              onMouseEnter={() => setFocusedIndex(idx)}
              onFocus={() => setFocusedIndex(idx)}
              onClick={() => triggerAction(item.id)}
            >
              <span className="menu-indicator" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </aside>

      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
};
