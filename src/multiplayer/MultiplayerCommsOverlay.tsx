import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  QUICK_COMMS_PRESETS,
  QuickCommPresetId,
} from '../../shared/multiplayer/types';
import { inputManager } from '../input/inputManager';
import { useGameStore } from '../state/gameStore';
import { multiplayerManager } from './multiplayerManager';
import { useMultiplayerStore } from './multiplayerStore';
import { voiceManager } from './voiceManager';

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const MultiplayerCommsOverlay: React.FC = () => {
  const mode = useMultiplayerStore((s) => s.mode);
  const phase = useGameStore((s) => s.phase);
  const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);
  const participants = useMultiplayerStore((s) => s.participants);

  // Chat state
  const chatMessages = useMultiplayerStore((s) => s.chatMessages);
  const unreadChatCount = useMultiplayerStore((s) => s.unreadChatCount);
  const chatOpen = useMultiplayerStore((s) => s.chatOpen);
  const chatVisible = useMultiplayerStore((s) => s.chatVisible);
  const chatLastActivityMs = useMultiplayerStore((s) => s.chatLastActivityMs);
  const quickCommOpen = useMultiplayerStore((s) => s.quickCommOpen);
  const mutedChatPlayerIds = useMultiplayerStore((s) => s.mutedChatPlayerIds);

  // Voice state
  const voiceEnabled = useMultiplayerStore((s) => s.voiceEnabled);
  const voiceChannel = useMultiplayerStore((s) => s.voiceChannel);
  const pttActive = useMultiplayerStore((s) => s.pttActive);
  const openMic = useMultiplayerStore((s) => s.openMic);
  const micMuted = useMultiplayerStore((s) => s.micMuted);
  const micPermission = useMultiplayerStore((s) => s.micPermission);
  const voiceError = useMultiplayerStore((s) => s.voiceError);
  const localSpeaking = useMultiplayerStore((s) => s.localSpeaking);
  const incomingVoiceVolume = useMultiplayerStore((s) => s.incomingVoiceVolume);
  const hearingRadiusM = useMultiplayerStore((s) => s.hearingRadiusM);
  const duckingEnabled = useMultiplayerStore((s) => s.duckingEnabled);
  const selectedMicId = useMultiplayerStore((s) => s.selectedMicId);
  const selectedSpeakerId = useMultiplayerStore((s) => s.selectedSpeakerId);
  const availableMics = useMultiplayerStore((s) => s.availableMics);
  const availableSpeakers = useMultiplayerStore((s) => s.availableSpeakers);
  const peerVoiceStates = useMultiplayerStore((s) => s.peerVoiceStates);

  const [sendChannel, setSendChannel] = useState<'group' | 'nearby'>('group');
  const [draft, setDraft] = useState('');
  const [voiceSettingsOpen, setVoiceSettingsOpen] = useState(false);
  const [chatHovered, setChatHovered] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Suspend gameplay keyboard input while chat input is open
  useEffect(() => {
    const active = mode === 'multiplayer' && phase === 'playing' && chatOpen;
    inputManager.setTextSuspended(active);
    if (active) {
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
    return () => {
      inputManager.setTextSuspended(false);
    };
  }, [mode, phase, chatOpen]);

  // Auto-fade timer check (1 Hz)
  useEffect(() => {
    if (mode !== 'multiplayer' || phase !== 'playing') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [mode, phase]);

  // Scroll chat to bottom on new messages
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [chatMessages.length, chatOpen]);

  // Keyboard shortcuts: T (chat), V (hold PTT), G (voice channel), B (quick comms), Escape (close)
  useEffect(() => {
    if (mode !== 'multiplayer' || phase !== 'playing') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const state = useMultiplayerStore.getState();
      const tag = document.activeElement?.tagName;
      const typing = state.chatOpen || tag === 'INPUT' || tag === 'TEXTAREA';

      if (e.code === 'Escape') {
        if (state.chatOpen) {
          e.preventDefault();
          e.stopPropagation();
          state.setChatOpen(false);
          return;
        }
        if (state.quickCommOpen) {
          e.preventDefault();
          e.stopPropagation();
          state.setQuickCommOpen(false);
          return;
        }
        if (voiceSettingsOpen) {
          e.preventDefault();
          setVoiceSettingsOpen(false);
          return;
        }
        return;
      }

      if (typing) return;

      if (e.code === 'KeyT' && !e.repeat) {
        e.preventDefault();
        state.setChatOpen(true);
        return;
      }
      if (e.code === 'KeyB' && !e.repeat) {
        e.preventDefault();
        state.setQuickCommOpen(!state.quickCommOpen);
        return;
      }
      if (e.code === 'KeyG' && !e.repeat) {
        e.preventDefault();
        const nextChannel = state.voiceChannel === 'nearby' ? 'group' : 'nearby';
        voiceManager.setVoiceChannel(nextChannel);
        return;
      }
      if (e.code === 'KeyV' && !e.repeat && state.voiceEnabled && !state.openMic) {
        voiceManager.setPttActive(true);
        return;
      }

      // Quick comm number hotkeys when quickCommOpen
      if (state.quickCommOpen && !e.repeat) {
        const digitMatch = /^Digit([0-9])$/.exec(e.code);
        if (digitMatch) {
          const num = Number(digitMatch[1]);
          const idx = num === 0 ? 9 : num - 1;
          const entries = Object.keys(QUICK_COMMS_PRESETS) as QuickCommPresetId[];
          const presetId = entries[idx];
          if (presetId) {
            e.preventDefault();
            multiplayerManager.sendQuickComm(presetId);
            state.setQuickCommOpen(false);
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyV') {
        voiceManager.setPttActive(false);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      voiceManager.setPttActive(false);
    };
  }, [mode, phase, voiceSettingsOpen, sendChannel]);

  const speakingPeers = useMemo(() => {
    return Object.values(peerVoiceStates).filter((p) => p.isSpeaking && !p.muted && !p.isMuted);
  }, [peerVoiceStates]);

  const participantNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of participants) {
      map.set(p.playerId, p.displayName);
    }
    return map;
  }, [participants]);

  if (mode !== 'multiplayer' || phase !== 'playing') {
    return null;
  }

  const isRecent = nowMs - chatLastActivityMs < 8500;
  const chatOpacity = chatOpen || chatHovered || isRecent ? 1 : 0.28;

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) {
      useMultiplayerStore.getState().setChatOpen(false);
      return;
    }
    multiplayerManager.sendChatMessage(sendChannel, trimmed);
    setDraft('');
    useMultiplayerStore.getState().setChatOpen(false);
  };

  const handleQuickComm = (presetId: QuickCommPresetId) => {
    multiplayerManager.sendQuickComm(presetId);
    useMultiplayerStore.getState().setQuickCommOpen(false);
  };

  return (
    <>
      {/* Top-right compact Voice & Speaking Bar */}
      <div
        style={{
          position: 'fixed',
          top: 66,
          right: 16,
          zIndex: 62,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 6,
          pointerEvents: 'auto',
          fontFamily: 'Inter, system-ui, sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 10px',
            borderRadius: 10,
            background: 'rgba(10, 14, 22, 0.78)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            color: '#e2e8f0',
            fontSize: 12,
          }}
        >
          {!voiceEnabled ? (
            <button
              type="button"
              onClick={() => void voiceManager.enableVoice()}
              style={{
                background: 'rgba(34, 197, 94, 0.16)',
                border: '1px solid rgba(34, 197, 94, 0.45)',
                color: '#86efac',
                borderRadius: 7,
                padding: '4px 9px',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Enable Mic
            </button>
          ) : (
            <>
              <span
                title={localSpeaking ? 'Speaking' : micMuted ? 'Mic Muted' : pttActive || openMic ? 'Transmitting' : 'Hold [V] to speak'}
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: localSpeaking
                    ? '#22c55e'
                    : micMuted
                      ? '#ef4444'
                      : pttActive || openMic
                        ? '#38bdf8'
                        : '#64748b',
                  boxShadow: localSpeaking ? '0 0 8px #22c55e' : 'none',
                }}
              />
              <button
                type="button"
                onClick={() => voiceManager.setMicMuted(!micMuted)}
                style={{
                  background: micMuted ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.08)',
                  border: '1px solid rgba(148,163,184,0.22)',
                  color: micMuted ? '#fca5a5' : '#e2e8f0',
                  borderRadius: 6,
                  padding: '3px 7px',
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                {micMuted ? 'Muted' : openMic ? 'Open Mic' : pttActive ? 'PTT Live' : 'Hold [V]'}
              </button>
              <button
                type="button"
                onClick={() => voiceManager.setVoiceChannel(voiceChannel === 'nearby' ? 'group' : 'nearby')}
                title="Switch Voice Channel [G]"
                style={{
                  background: voiceChannel === 'group' ? 'rgba(56,189,248,0.2)' : 'rgba(245,158,11,0.18)',
                  border: '1px solid rgba(148,163,184,0.24)',
                  color: voiceChannel === 'group' ? '#7dd3fc' : '#fcd34d',
                  borderRadius: 6,
                  padding: '3px 7px',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {voiceChannel === 'group' ? 'Group [G]' : `Nearby ${hearingRadiusM}m [G]`}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setVoiceSettingsOpen((v) => !v)}
            title="Voice & Audio Settings"
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(148,163,184,0.2)',
              color: '#cbd5e1',
              borderRadius: 6,
              padding: '3px 7px',
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            Audio
          </button>
        </div>

        {/* Subtle active speaking indicators */}
        {(localSpeaking || speakingPeers.length > 0) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-end' }}>
            {localSpeaking && (
              <div
                style={{
                  fontSize: 11,
                  padding: '2px 8px',
                  borderRadius: 6,
                  background: 'rgba(16, 185, 129, 0.22)',
                  border: '1px solid rgba(16, 185, 129, 0.4)',
                  color: '#a7f3d0',
                }}
              >
                You (speaking)
              </div>
            )}
            {speakingPeers.map((p) => (
              <div
                key={p.playerId}
                style={{
                  fontSize: 11,
                  padding: '2px 8px',
                  borderRadius: 6,
                  background: 'rgba(15, 23, 42, 0.78)',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  color: '#bae6fd',
                }}
              >
                {participantNameMap.get(p.playerId) ?? p.playerId} ({p.channel === 'group' ? 'Group' : 'Nearby'})
              </div>
            ))}
          </div>
        )}

        {/* Voice error / permission prompt */}
        {voiceError && (
          <div
            style={{
              maxWidth: 270,
              padding: '7px 10px',
              borderRadius: 8,
              background: 'rgba(127, 29, 29, 0.88)',
              border: '1px solid rgba(248, 113, 113, 0.45)',
              color: '#fecaca',
              fontSize: 11,
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
            }}
          >
            <span>{voiceError}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={() => void voiceManager.reconnectVoice()}
                style={{
                  background: 'rgba(255,255,255,0.14)',
                  border: 'none',
                  color: '#fff',
                  borderRadius: 5,
                  padding: '3px 8px',
                  fontSize: 10,
                  cursor: 'pointer',
                }}
              >
                Retry / Reconnect
              </button>
              <button
                type="button"
                onClick={() => useMultiplayerStore.getState().setVoiceStatePatch({ voiceError: null })}
                style={{
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: '#fecaca',
                  borderRadius: 5,
                  padding: '3px 7px',
                  fontSize: 10,
                  cursor: 'pointer',
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Collapsible Voice Settings Popover */}
        {voiceSettingsOpen && (
          <div
            style={{
              width: 268,
              padding: 12,
              borderRadius: 10,
              background: 'rgba(10, 14, 22, 0.92)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(148, 163, 184, 0.25)',
              color: '#e2e8f0',
              fontSize: 11,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 600 }}>
              <span>Voice & Audio ({micPermission})</span>
              {voiceEnabled && (
                <button
                  type="button"
                  onClick={() => voiceManager.disableVoice()}
                  style={{
                    background: 'rgba(239,68,68,0.2)',
                    border: '1px solid rgba(239,68,68,0.4)',
                    color: '#fca5a5',
                    borderRadius: 5,
                    padding: '2px 7px',
                    fontSize: 10,
                    cursor: 'pointer',
                  }}
                >
                  Disconnect Mic
                </button>
              )}
            </div>

            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Open Mic (vs Hold V)</span>
              <input
                type="checkbox"
                checked={openMic}
                onChange={(e) => voiceManager.setOpenMic(e.target.checked)}
              />
            </label>

            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Duck Game Audio on Voice</span>
              <input
                type="checkbox"
                checked={duckingEnabled}
                onChange={(e) =>
                  useMultiplayerStore.getState().setVoiceStatePatch({ duckingEnabled: e.target.checked })
                }
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span>Incoming Voice Volume ({Math.round(incomingVoiceVolume * 100)}%)</span>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={incomingVoiceVolume}
                onChange={(e) =>
                  useMultiplayerStore
                    .getState()
                    .setVoiceStatePatch({ incomingVoiceVolume: Number(e.target.value) })
                }
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span>Nearby Hearing Radius ({hearingRadiusM} m)</span>
              <input
                type="range"
                min={20}
                max={60}
                step={2}
                value={hearingRadiusM}
                onChange={(e) =>
                  useMultiplayerStore
                    .getState()
                    .setVoiceStatePatch({ hearingRadiusM: Number(e.target.value) })
                }
              />
            </label>

            {availableMics.length > 0 && (
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span>Microphone</span>
                <select
                  value={selectedMicId}
                  onChange={(e) => void voiceManager.setMicDevice(e.target.value)}
                  style={{
                    background: '#0f172a',
                    color: '#e2e8f0',
                    border: '1px solid rgba(148,163,184,0.25)',
                    borderRadius: 5,
                    padding: '3px 6px',
                    fontSize: 11,
                  }}
                >
                  <option value="">Default Microphone</option>
                  {availableMics.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {availableSpeakers.length > 0 && (
              <label style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span>Speaker Output</span>
                <select
                  value={selectedSpeakerId}
                  onChange={(e) => void voiceManager.setSpeakerDevice(e.target.value)}
                  style={{
                    background: '#0f172a',
                    color: '#e2e8f0',
                    border: '1px solid rgba(148,163,184,0.25)',
                    borderRadius: 5,
                    padding: '3px 6px',
                    fontSize: 11,
                  }}
                >
                  <option value="">Default Output</option>
                  {availableSpeakers.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Per-player voice & chat mute/volume controls */}
            {participants.filter((p) => p.playerId !== localPlayerId).length > 0 && (
              <div style={{ borderTop: '1px solid rgba(148,163,184,0.18)', paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontWeight: 600, color: '#94a3b8' }}>Room Players</div>
                {participants
                  .filter((p) => p.playerId !== localPlayerId)
                  .map((p) => {
                    const peer = peerVoiceStates[p.playerId];
                    const chatMuted = mutedChatPlayerIds.includes(p.playerId);
                    return (
                      <div key={p.playerId} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span>{p.displayName}</span>
                          <div style={{ display: 'flex', gap: 4 }}>
                            {peer && (
                              <button
                                type="button"
                                onClick={() =>
                                  useMultiplayerStore.getState().togglePeerVoiceMuted(p.playerId)
                                }
                                style={{
                                  background: peer.muted ? 'rgba(239,68,68,0.22)' : 'rgba(255,255,255,0.08)',
                                  border: 'none',
                                  color: peer.muted ? '#fca5a5' : '#cbd5e1',
                                  borderRadius: 4,
                                  padding: '2px 6px',
                                  fontSize: 10,
                                  cursor: 'pointer',
                                }}
                              >
                                {peer.muted ? 'Unmute Voice' : 'Mute Voice'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                useMultiplayerStore.getState().toggleMuteChatPlayer(p.playerId)
                              }
                              style={{
                                background: chatMuted ? 'rgba(239,68,68,0.22)' : 'rgba(255,255,255,0.08)',
                                border: 'none',
                                color: chatMuted ? '#fca5a5' : '#cbd5e1',
                                borderRadius: 4,
                                padding: '2px 6px',
                                fontSize: 10,
                                cursor: 'pointer',
                              }}
                            >
                              {chatMuted ? 'Unmute Chat' : 'Mute Chat'}
                            </button>
                          </div>
                        </div>
                        {peer && (
                          <input
                            type="range"
                            min={0}
                            max={1.5}
                            step={0.05}
                            value={peer.volume}
                            onChange={(e) =>
                              useMultiplayerStore
                                .getState()
                                .setPeerVoiceVolume(p.playerId, Number(e.target.value))
                            }
                          />
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom-left Text Chat Panel */}
      <div
        onMouseEnter={() => setChatHovered(true)}
        onMouseLeave={() => setChatHovered(false)}
        style={{
          position: 'fixed',
          bottom: 18,
          left: 18,
          zIndex: 60,
          width: 340,
          maxWidth: 'calc(100vw - 36px)',
          pointerEvents: 'auto',
          fontFamily: 'Inter, system-ui, sans-serif',
          opacity: chatVisible || chatOpen ? chatOpacity : 0.9,
          transition: 'opacity 0.25s ease',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 4,
          }}
        >
          <button
            type="button"
            onClick={() => useMultiplayerStore.getState().setChatVisible(!chatVisible)}
            style={{
              background: 'rgba(10, 14, 22, 0.72)',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              color: '#cbd5e1',
              borderRadius: 6,
              padding: '2px 8px',
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            {chatVisible ? 'Hide Chat' : `Show Chat${unreadChatCount > 0 ? ` (${unreadChatCount})` : ''}`}
          </button>
          <div style={{ display: 'flex', gap: 5 }}>
            <button
              type="button"
              onClick={() => useMultiplayerStore.getState().setQuickCommOpen(!quickCommOpen)}
              style={{
                background: 'rgba(10, 14, 22, 0.72)',
                border: '1px solid rgba(148, 163, 184, 0.2)',
                color: '#cbd5e1',
                borderRadius: 6,
                padding: '2px 8px',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              Quick [B]
            </button>
            {!chatOpen && (
              <button
                type="button"
                onClick={() => useMultiplayerStore.getState().setChatOpen(true)}
                style={{
                  background: 'rgba(10, 14, 22, 0.72)',
                  border: '1px solid rgba(148, 163, 184, 0.2)',
                  color: '#93c5fd',
                  borderRadius: 6,
                  padding: '2px 8px',
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                Type [T]
              </button>
            )}
          </div>
        </div>

        {(chatVisible || chatOpen) && (
          <div
            style={{
              background: 'rgba(10, 14, 22, 0.78)',
              backdropFilter: 'blur(10px)',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              borderRadius: 10,
              padding: 8,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div
              ref={listRef}
              style={{
                maxHeight: 148,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                fontSize: 12,
                lineHeight: 1.35,
              }}
            >
              {chatMessages.length === 0 ? (
                <div style={{ color: '#64748b', fontSize: 11 }}>
                  Press [T] to chat, [B] for quick comms, [V] for voice PTT.
                </div>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} style={{ color: m.channel === 'system' ? '#94a3b8' : m.channel === 'race' ? '#fcd34d' : '#e2e8f0' }}>
                    <span style={{ color: '#64748b', fontSize: 10, marginRight: 5 }}>
                      {formatTime(m.timestampMs)}
                    </span>
                    {m.channel === 'nearby' && (
                      <span style={{ color: '#fbbf24', fontSize: 10, marginRight: 4 }}>[Nearby]</span>
                    )}
                    {m.senderName && (
                      <span style={{ fontWeight: 600, color: '#7dd3fc', marginRight: 5 }}>
                        {m.senderName}:
                      </span>
                    )}
                    <span>{m.text}</span>
                  </div>
                ))
              )}
            </div>

            {chatOpen && (
              <form onSubmit={handleSendChat} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => setSendChannel((c) => (c === 'group' ? 'nearby' : 'group'))}
                  style={{
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(148,163,184,0.22)',
                    color: sendChannel === 'group' ? '#7dd3fc' : '#fcd34d',
                    borderRadius: 6,
                    padding: '4px 7px',
                    fontSize: 11,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {sendChannel === 'group' ? 'Group' : 'Nearby'}
                </button>
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={240}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Message campus session... (Enter)"
                  style={{
                    flex: 1,
                    background: 'rgba(15, 23, 42, 0.9)',
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                    borderRadius: 6,
                    padding: '5px 8px',
                    color: '#f8fafc',
                    fontSize: 12,
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  style={{
                    background: 'rgba(56, 189, 248, 0.22)',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    color: '#bae6fd',
                    borderRadius: 6,
                    padding: '4px 9px',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Send
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Compact Quick Communication Menu [B] */}
      {quickCommOpen && (
        <div
          style={{
            position: 'fixed',
            bottom: 196,
            left: 18,
            zIndex: 63,
            width: 300,
            padding: 10,
            borderRadius: 10,
            background: 'rgba(10, 14, 22, 0.92)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(148, 163, 184, 0.25)',
            color: '#e2e8f0',
            fontFamily: 'Inter, system-ui, sans-serif',
            pointerEvents: 'auto',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 11, color: '#94a3b8' }}>
            <span>Quick Communication ({sendChannel === 'group' ? 'Group' : 'Nearby'})</span>
            <span>[Esc] Close</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
            {(Object.entries(QUICK_COMMS_PRESETS) as [QuickCommPresetId, { label: string; text: string }][]).map(
              ([id, preset], idx) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleQuickComm(id)}
                  style={{
                    textAlign: 'left',
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(148,163,184,0.18)',
                    borderRadius: 6,
                    padding: '5px 8px',
                    color: '#e2e8f0',
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ color: '#64748b', marginRight: 5 }}>{idx === 9 ? 0 : idx + 1}.</span>
                  {preset.label}
                </button>
              )
            )}
          </div>
        </div>
      )}
    </>
  );
};
