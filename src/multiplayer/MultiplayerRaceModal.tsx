import React, { useState } from 'react';
import { inputManager } from '../input/inputManager';
import { COMPETITIVE_RACES, RACE_TRACKS } from '../racing/raceTracks';
import { PARKED_VEHICLES, VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';
import { multiplayerManager } from './multiplayerManager';
import { useMultiplayerStore } from './multiplayerStore';

function formatTimeMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '--:--.--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = (totalSec % 60).toFixed(2).padStart(5, '0');
  return mins > 0 ? `${mins}:${secs}` : `${secs}s`;
}

export const MultiplayerRaceModal: React.FC = () => {
  const mode = useMultiplayerStore((s) => s.mode);
  const open = useMultiplayerStore((s) => s.raceModalOpen);
  const closeRaceModal = useMultiplayerStore((s) => s.closeRaceModal);
  const activeRace = useMultiplayerStore((s) => s.activeRace);
  const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);

  const enabledRaces = COMPETITIVE_RACES.filter((r) => r.enabled);
  const [selectedRaceId, setSelectedRaceId] = useState(enabledRaces[1]?.id ?? enabledRaces[0]?.id ?? 'race_gate_run');
  const [selectedLapCount, setSelectedLapCount] = useState(1);
  const [selectedVehicleId, setSelectedVehicleId] = useState('moto_hub_gate_1');

  if (mode !== 'multiplayer' || !open) return null;

  const currentRaceDef = enabledRaces.find((r) => r.id === selectedRaceId) ?? enabledRaces[0];
  const currentTrack = currentRaceDef ? RACE_TRACKS[currentRaceDef.trackId] : undefined;
  const motoVehicles = PARKED_VEHICLES.filter((v) => VEHICLE_CONFIGS[v.configId]?.kind === 'motorcycle');

  const me = activeRace?.participants.find((p) => p.playerId === localPlayerId);
  const isHost = activeRace ? activeRace.hostPlayerId === localPlayerId : false;
  const allReady =
    activeRace &&
    activeRace.participants.length >= 2 &&
    activeRace.participants.every((p) => p.ready);

  const handleClose = () => {
    closeRaceModal();
    inputManager.reset();
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 95 }}>
      <div
        className="aaa-modal-panel"
        style={{
          width: 520,
          maxWidth: '94vw',
          background: 'rgba(13, 15, 19, 0.96)',
          border: '1px solid rgba(234, 231, 223, 0.14)',
          padding: 24,
          color: '#eae7df',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '0.02em' }}>
            {activeRace && activeRace.phase !== 'AVAILABLE'
              ? activeRace.raceName
              : 'Multiplayer Racing Hub'}
          </h2>
          <button className="aaa-text-btn muted" onClick={handleClose}>
            Close
          </button>
        </div>

        {!activeRace || activeRace.phase === 'AVAILABLE' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: 12, color: '#9ca3af' }}>
              Motorcycle events support 2–4 players in your room. Sports car &amp; bicycle classes remain locked until verified.
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
              <span style={{ color: '#b4b8c2' }}>Track / Event</span>
              <select
                value={selectedRaceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedRaceId(id);
                  const def = enabledRaces.find((r) => r.id === id);
                  if (def) setSelectedLapCount(def.lapCount);
                }}
                style={{
                  background: '#171a21',
                  color: '#eae7df',
                  border: '1px solid rgba(234,231,223,0.16)',
                  padding: '8px 10px',
                }}
              >
                {enabledRaces.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} — {r.locationName} ({r.isPointToPoint ? 'Sprint' : `${r.lapCount} lap`})
                  </option>
                ))}
              </select>
            </label>

            {currentTrack && (
              <div style={{ fontSize: 12, color: '#b4b8c2', display: 'flex', gap: 14 }}>
                <span>Distance: {(currentTrack.totalLengthMeters / 1000).toFixed(2)} km</span>
                <span>Checkpoints: {currentTrack.checkpoints.length}</span>
                {currentRaceDef?.forceNightMode && <span>Night Event</span>}
              </div>
            )}

            <div style={{ display: 'flex', gap: 12 }}>
              {!currentRaceDef?.isPointToPoint && (
                <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
                  <span style={{ color: '#b4b8c2' }}>Laps</span>
                  <select
                    value={selectedLapCount}
                    onChange={(e) => setSelectedLapCount(Number(e.target.value))}
                    style={{
                      background: '#171a21',
                      color: '#eae7df',
                      border: '1px solid rgba(234,231,223,0.16)',
                      padding: '8px 10px',
                    }}
                  >
                    {[1, 2, 3].map((l) => (
                      <option key={l} value={l}>
                        {l} {l === 1 ? 'Lap' : 'Laps'}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label style={{ flex: 2, display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
                <span style={{ color: '#b4b8c2' }}>Motorcycle</span>
                <select
                  value={selectedVehicleId}
                  onChange={(e) => setSelectedVehicleId(e.target.value)}
                  style={{
                    background: '#171a21',
                    color: '#eae7df',
                    border: '1px solid rgba(234,231,223,0.16)',
                    padding: '8px 10px',
                  }}
                >
                  {motoVehicles.map((v) => (
                    <option key={v.instanceId} value={v.instanceId}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
              <button
                className="aaa-btn primary"
                onClick={() =>
                  multiplayerManager.sendRaceCreate(
                    selectedRaceId,
                    currentRaceDef?.isPointToPoint ? 1 : selectedLapCount,
                    selectedVehicleId
                  )
                }
              >
                Create Race Lobby
              </button>
            </div>
          </div>
        ) : activeRace.phase === 'LOBBY' || activeRace.phase === 'READY' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 12, color: '#b4b8c2', display: 'flex', justifyContent: 'space-between' }}>
              <span>
                {activeRace.lapCount} {activeRace.lapCount === 1 ? 'Lap' : 'Laps'} &bull;{' '}
                {activeRace.totalCheckpoints} Checkpoints
              </span>
              <span>{activeRace.unrankedNotice}</span>
            </div>

            <div style={{ borderTop: '1px solid rgba(234,231,223,0.1)', paddingTop: 10 }}>
              {activeRace.participants.map((p) => (
                <div
                  key={p.playerId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '7px 4px',
                    borderBottom: '1px solid rgba(234,231,223,0.06)',
                    fontSize: 13,
                  }}
                >
                  <span>
                    <b style={{ color: p.accentColor }}>{p.displayName}</b>
                    {p.playerId === activeRace.hostPlayerId && (
                      <span style={{ color: '#9ca3af', marginLeft: 6, fontSize: 11 }}>Host</span>
                    )}
                    <span style={{ color: '#9ca3af', marginLeft: 8, fontSize: 11 }}>
                      {VEHICLE_CONFIGS[p.vehicleConfigId]?.name ?? p.vehicleId}
                    </span>
                  </span>
                  <span style={{ fontSize: 12, color: p.ready ? '#6ee7b7' : '#fbbf24' }}>
                    {p.ready ? 'Ready' : 'Waiting'}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 8 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                {me && (
                  <button
                    className="aaa-text-btn muted"
                    onClick={() => multiplayerManager.sendRaceLeave()}
                  >
                    Leave
                  </button>
                )}
                {isHost && (
                  <button
                    className="aaa-text-btn muted"
                    onClick={() => multiplayerManager.sendRaceCancel()}
                  >
                    Cancel Race
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                {!me ? (
                  <button
                    className="aaa-btn primary"
                    onClick={() => multiplayerManager.sendRaceJoin()}
                  >
                    Join Race
                  </button>
                ) : (
                  <button
                    className="aaa-btn"
                    onClick={() => multiplayerManager.sendRaceReady(!me.ready)}
                  >
                    {me.ready ? 'Unready' : 'Mark Ready'}
                  </button>
                )}

                {isHost && (
                  <button
                    className="aaa-btn primary"
                    disabled={!allReady}
                    onClick={() => multiplayerManager.sendRaceStart()}
                  >
                    Start Race
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 12, color: '#9ca3af' }}>
              Final Standings &bull; {activeRace.unrankedNotice}
            </div>

            <div>
              {activeRace.participants.map((p) => (
                <div
                  key={p.playerId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '8px 4px',
                    borderBottom: '1px solid rgba(234,231,223,0.08)',
                    fontSize: 13,
                  }}
                >
                  <span>
                    <b style={{ marginRight: 8 }}>#{p.rank}</b>
                    <span style={{ color: p.accentColor }}>{p.displayName}</span>
                  </span>
                  <span style={{ fontVariantNumeric: 'tabular-nums', color: '#d1d5db' }}>
                    {p.status === 'disconnected'
                      ? 'Disconnected'
                      : p.status === 'dnf'
                        ? 'DNF'
                        : formatTimeMs(p.finishTimeMs)}
                    {p.bestLapMs ? ` (Best ${formatTimeMs(p.bestLapMs)})` : ''}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
              <button
                className="aaa-text-btn muted"
                onClick={() => {
                  if (isHost) multiplayerManager.sendRaceCancel();
                  else multiplayerManager.sendRaceLeave();
                  handleClose();
                }}
              >
                Return to Free Roam
              </button>
              <button
                className="aaa-btn primary"
                onClick={() => multiplayerManager.sendRaceRematch()}
              >
                Rematch
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
