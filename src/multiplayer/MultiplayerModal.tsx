import React, { useState } from 'react';
import { MAX_ROOM_PLAYERS } from '../../shared/multiplayer/protocol';
import { SharedWeatherMode } from '../../shared/multiplayer/types';
import { useCharacterStore } from '../character/characterStore';
import { useGameStore } from '../state/gameStore';
import { multiplayerManager } from './multiplayerManager';
import { useMultiplayerStore } from './multiplayerStore';

export const MultiplayerModal: React.FC = () => {
  const modalOpen = useMultiplayerStore((s) => s.modalOpen);
  const setModalOpen = useMultiplayerStore((s) => s.setModalOpen);
  const mode = useMultiplayerStore((s) => s.mode);
  const connectionStatus = useMultiplayerStore((s) => s.connectionStatus);
  const inviteCode = useMultiplayerStore((s) => s.inviteCode);
  const hostPlayerId = useMultiplayerStore((s) => s.hostPlayerId);
  const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);
  const participants = useMultiplayerStore((s) => s.participants);
  const coopStory = useMultiplayerStore((s) => s.coopStory);
  const pendingInviteCode = useMultiplayerStore((s) => s.pendingInviteCode);
  const setPendingInviteCode = useMultiplayerStore((s) => s.setPendingInviteCode);
  const errorMessage = useMultiplayerStore((s) => s.errorMessage);
  const pingMs = useMultiplayerStore((s) => s.pingMs);

  const weatherMode = useGameStore((s) => s.weatherMode);
  const phase = useGameStore((s) => s.phase);
  const startGame = useGameStore((s) => s.startGame);

  const displayName = useCharacterStore((s) => s.appearance.displayName);
  const updateAppearance = useCharacterStore((s) => s.updateAppearance);

  const [copiedNotice, setCopiedNotice] = useState(false);

  if (!modalOpen) return null;

  const isHost = Boolean(localPlayerId && hostPlayerId === localPlayerId);
  const isBusy = connectionStatus === 'connecting' || connectionStatus === 'reconnecting';

  const handleCopyInvite = async () => {
    if (!inviteCode || typeof window === 'undefined') return;
    const url = `${window.location.origin}${window.location.pathname}?room=${inviteCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      setCopiedNotice(false);
    }
  };

  return (
    <div
      className="aaa-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Play with Friends"
    >
      <div className="aaa-modal" style={{ width: 'min(460px, 92vw)' }}>
        <div className="aaa-modal-header">
          <div className="aaa-modal-title">Play with Friends</div>
          <button className="aaa-text-btn muted" onClick={() => setModalOpen(false)}>
            Close
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {mode === 'solo' ? (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label className="mp-label" htmlFor="mp-display-name">
                  Display name
                </label>
                <input
                  id="mp-display-name"
                  type="text"
                  maxLength={20}
                  value={displayName}
                  onChange={(e) => updateAppearance({ displayName: e.target.value })}
                  placeholder="Your name"
                  className="mp-input"
                />
              </div>

              <div className="mp-divider" />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  className="aaa-choice active"
                  disabled={isBusy}
                  onClick={() => multiplayerManager.createRoom(displayName)}
                >
                  {isBusy ? 'Connecting...' : 'Create Session'}
                </button>
              </div>

              <div className="mp-divider" />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label className="mp-label" htmlFor="mp-invite-code">
                  Join Session
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="mp-invite-code"
                    type="text"
                    maxLength={6}
                    value={pendingInviteCode}
                    onChange={(e) => setPendingInviteCode(e.target.value)}
                    placeholder="Invite code (e.g. K7M2P9)"
                    className="mp-input"
                    style={{ textTransform: 'uppercase', letterSpacing: '0.14em', flex: 1 }}
                  />
                  <button
                    className="aaa-choice"
                    disabled={isBusy || pendingInviteCode.trim().length < 6}
                    onClick={() => multiplayerManager.joinRoom(pendingInviteCode, displayName)}
                  >
                    Join
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="mp-status-bar">
                <div>
                  <div className="mp-code-label">Invite Code</div>
                  <div className="mp-code-value">{inviteCode}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="mp-code-label">Connection Status</div>
                  <div className="mp-status-value">
                    {connectionStatus === 'connected'
                      ? `Connected · ${pingMs} ms`
                      : connectionStatus === 'reconnecting'
                        ? 'Reconnecting...'
                        : 'Connecting...'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button className="aaa-choice" style={{ flex: 1 }} onClick={handleCopyInvite}>
                  {copiedNotice ? 'Invite Link Copied' : 'Invite Link'}
                </button>
                {phase === 'menu' && (
                  <button
                    className="aaa-choice active"
                    style={{ flex: 1 }}
                    onClick={() => {
                      setModalOpen(false);
                      startGame();
                    }}
                  >
                    Enter Campus
                  </button>
                )}
              </div>

              <div>
                <div className="mp-label" style={{ marginBottom: 8 }}>
                  Connected Players ({participants.length}/{MAX_ROOM_PLAYERS})
                </div>
                <div className="mp-player-list">
                  {participants.map((p) => (
                    <div key={p.playerId} className="mp-player-row">
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          className="mp-dot"
                          style={{ backgroundColor: p.accentColor }}
                          aria-hidden="true"
                        />
                        <span>
                          {p.displayName}
                          {p.playerId === localPlayerId ? ' (You)' : ''}
                        </span>
                      </span>
                      <span className="mp-player-meta">
                        {p.isHost ? 'Host · ' : ''}
                        {p.connectionStatus === 'reconnecting'
                          ? 'Reconnecting'
                          : p.isPaused
                            ? 'Paused'
                            : `${p.pingMs} ms`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {isHost && (
                <div>
                  <div className="mp-label" style={{ marginBottom: 8 }}>
                    Shared Weather
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(['clear', 'cloudy', 'rain', 'foggy'] as SharedWeatherMode[]).map((w) => (
                      <button
                        key={w}
                        className={`seg-btn ${weatherMode === w ? 'active' : ''}`}
                        onClick={() => multiplayerManager.sendSetWeather(w)}
                      >
                        {w[0].toUpperCase() + w.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="mp-label" style={{ marginBottom: 8 }}>
                  Cooperative Story Sync (Preview · 2–4 Players)
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {isHost && !coopStory?.active && (
                    <button
                      className="aaa-choice"
                      onClick={() => multiplayerManager.sendCoopStoryAction({ kind: 'start' })}
                    >
                      Start Co-op Sync
                    </button>
                  )}
                  {isHost && coopStory?.active && (
                    <button
                      className="aaa-choice"
                      onClick={() => multiplayerManager.sendCoopStoryAction({ kind: 'stop' })}
                    >
                      Stop Co-op Sync
                    </button>
                  )}
                  <span className="mp-player-meta">
                    {coopStory?.active
                      ? `Active · ${coopStory.sceneId}`
                      : 'Session-local supporting roles & shared objectives (requires live room test)'}
                  </span>
                </div>
              </div>

              <button
                className="aaa-choice"
                onClick={() => multiplayerManager.leaveRoom(false)}
              >
                Leave Session
              </button>
            </>
          )}

          {errorMessage && (
            <div className="mp-error-msg" role="alert">
              {errorMessage}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
