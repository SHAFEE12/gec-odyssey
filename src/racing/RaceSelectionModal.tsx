import React, { useEffect, useMemo, useState } from 'react';
import { useProgressionStore } from '../missions/progressionStore';
import { useGameStore } from '../state/gameStore';
import { PARKED_VEHICLES, VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';
import { EXTERNAL_ROAD_POLYLINES, RACING_HUBS } from '../world/externalRoadNetwork';
import { COMPETITIVE_RACES, DIFFICULTY_PROFILES, RACE_TRACKS } from './raceTracks';
import { useRaceStore } from './raceStore';
import { computeClubRank, evaluateRaceUnlock, RING_SOCIETY_RIDERS } from './ringSociety';
import { makeVersionedRecordKey, RaceDifficulty } from './raceTypes';

const HUB_EVENT_BIKES: Record<string, string[]> = {
  hub_gate: ['moto_hub_gate_1', 'moto_hub_gate_2', 'moto_gate_1'],
  hub_dhaba: ['moto_hub_dhaba_1', 'moto_hub_gate_1'],
  hub_ridge: ['moto_hub_ridge_1', 'moto_hub_gate_2'],
};

export const RaceSelectionModal: React.FC = () => {
  const isSelectionOpen = useRaceStore((s) => s.isSelectionOpen);
  const activeHubId = useRaceStore((s) => s.activeHubId);
  const raceState = useRaceStore((s) => s.raceState);
  const selectedDifficulty = useRaceStore((s) => s.selectedDifficulty);
  const setDifficulty = useRaceStore((s) => s.setDifficulty);
  const prepareRace = useRaceStore((s) => s.prepareRace);
  const closeSelection = useRaceStore((s) => s.closeSelection);

  const playerMode = useGameStore((s) => s.playerMode);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const enterVehicle = useGameStore((s) => s.enterVehicle);

  const completedRaces = useProgressionStore((s) => s.completedCompetitiveRaces);
  const totalWins = useProgressionStore((s) => s.competitiveRaceWins);
  const versionedRaceRecords = useProgressionStore((s) => s.versionedRaceRecords);
  const activeTimeTrial = useProgressionStore((s) => s.activeRace);
  const cancelTimeTrial = useProgressionStore((s) => s.cancelRace);

  const enabledRaces = useMemo(() => COMPETITIVE_RACES.filter((r) => r.enabled), []);

  const [selectedRaceId, setSelectedRaceId] = useState<string>('race_gate_run');
  const [selectedBikeId, setSelectedBikeId] = useState<string>('moto_hub_gate_1');

  const hub = useMemo(
    () => RACING_HUBS.find((h) => h.id === activeHubId) ?? RACING_HUBS[0],
    [activeHubId]
  );

  const activeSpec = PARKED_VEHICLES.find((v) => v.instanceId === activeVehicleId);
  const isRidingMoto =
    playerMode === 'DRIVING' &&
    activeSpec !== undefined &&
    VEHICLE_CONFIGS[activeSpec.configId]?.kind === 'motorcycle';

  // Sync featured race & default motorcycle when hub opens
  useEffect(() => {
    if (!isSelectionOpen) return;
    if (hub?.featuredRaceId) {
      const featured = enabledRaces.find((r) => r.id === hub.featuredRaceId);
      if (featured) {
        setSelectedRaceId(featured.id);
        setDifficulty(featured.defaultDifficulty);
      }
    }
    if (isRidingMoto && activeVehicleId) {
      setSelectedBikeId(activeVehicleId);
    } else {
      const hubBikes = HUB_EVENT_BIKES[hub.id] ?? HUB_EVENT_BIKES.hub_gate;
      setSelectedBikeId(hubBikes[0]);
    }
  }, [isSelectionOpen, hub, enabledRaces, isRidingMoto, activeVehicleId, setDifficulty]);

  const selectedRace =
    enabledRaces.find((r) => r.id === selectedRaceId) ?? enabledRaces[0];
  const selectedTrack = RACE_TRACKS[selectedRace.trackId];
  const unlockStatus = evaluateRaceUnlock(selectedRace, completedRaces);
  const clubRank = computeClubRank(completedRaces, totalWins);

  const bikeChoices = useMemo(() => {
    const ids = new Set<string>(HUB_EVENT_BIKES[hub.id] ?? HUB_EVENT_BIKES.hub_gate);
    if (isRidingMoto && activeVehicleId) ids.add(activeVehicleId);
    return Array.from(ids)
      .map((id) => PARKED_VEHICLES.find((v) => v.instanceId === id))
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
  }, [hub.id, isRidingMoto, activeVehicleId]);

  const recKey = makeVersionedRecordKey({
    raceId: selectedRace.id,
    trackVersion: selectedRace.trackVersion,
    vehicleKind: selectedRace.vehicleKind,
    physicsVersion: selectedRace.physicsVersion,
    raceMode: selectedRace.raceMode,
    difficulty: selectedDifficulty,
  });
  const record = versionedRaceRecords[recKey];

  const isBusyRace =
    raceState === 'PREPARING' || raceState === 'COUNTDOWN' || raceState === 'RACING';

  const handleJoinRace = () => {
    if (!unlockStatus.unlocked || isBusyRace) return;
    if (activeTimeTrial) cancelTimeTrial();

    if (!isRidingMoto || activeVehicleId !== selectedBikeId) {
      enterVehicle(selectedBikeId);
    }
    prepareRace(selectedRace.id, selectedDifficulty);
  };

  if (!isSelectionOpen) return null;

  const totalDistanceKm = ((selectedTrack.totalLengthMeters * selectedRace.lapCount) / 1000).toFixed(2);

  return (
    <div className="aaa-overlay" role="dialog" aria-modal="true" aria-label="Race Selection">
      <div className="aaa-modal race-select-modal">
        <div className="aaa-modal-header">
          <div>
            <div className="journal-subhead">
              The Ring Society &middot; {clubRank.title} &middot; {hub.name}
            </div>
            <h2 className="aaa-modal-title">Select Event</h2>
          </div>
          <button className="aaa-text-btn" onClick={closeSelection}>
            Close [Esc]
          </button>
        </div>

        <div className="race-select-grid">
          {/* Left: Event List */}
          <div className="race-select-list">
            {enabledRaces.map((r) => {
              const u = evaluateRaceUnlock(r, completedRaces);
              const done = completedRaces.includes(r.id);
              const isSelected = r.id === selectedRace.id;
              return (
                <button
                  key={r.id}
                  className={`race-event-card ${isSelected ? 'active' : ''} ${!u.unlocked ? 'locked' : ''}`}
                  onClick={() => {
                    setSelectedRaceId(r.id);
                    setDifficulty(r.defaultDifficulty);
                  }}
                >
                  <div className="race-event-head">
                    <span>{r.name}</span>
                    <span className="race-event-badge">
                      {!u.unlocked ? 'Locked' : done ? 'Cleared' : 'Open'}
                    </span>
                  </div>
                  <div className="race-event-sub">{r.locationName}</div>
                </button>
              );
            })}
          </div>

          {/* Right: Route Preview, Config & Join */}
          <div className="race-select-detail">
            <div className="race-preview-row">
              {/* Clean SVG Route Preview over External Road Network */}
              <svg viewBox="-400 -235 800 420" className="race-route-svg" aria-label="Route Preview">
                <rect x="-104" y="-95" width="208" height="169" fill="rgba(234,231,223,0.06)" stroke="rgba(172,149,112,0.3)" strokeWidth="3" />
                {EXTERNAL_ROAD_POLYLINES.map((poly) => (
                  <polyline
                    key={poly.id}
                    fill="none"
                    stroke="rgba(115,121,112,0.35)"
                    strokeWidth="6"
                    strokeLinejoin="round"
                    points={poly.points.map(([x, z]) => `${x},${z}`).join(' ')}
                  />
                ))}
                <polyline
                  fill="none"
                  stroke="#ac9570"
                  strokeWidth="9"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={selectedTrack.waypoints
                    .concat(selectedTrack.isPointToPoint ? [] : [selectedTrack.waypoints[0]])
                    .map((w) => `${w.x},${w.z}`)
                    .join(' ')}
                />
                <circle
                  cx={selectedTrack.startingGrid[0].x}
                  cy={selectedTrack.startingGrid[0].z}
                  r="13"
                  fill="#22c55e"
                />
                <circle
                  cx={selectedTrack.finishLine.x}
                  cy={selectedTrack.finishLine.z}
                  r="13"
                  fill="#f59e0b"
                />
              </svg>

              <div className="race-meta-stack">
                <div className="race-detail-title">{selectedRace.name}</div>
                <p className="journal-item-copy">{selectedRace.description}</p>

                <div className="race-stat-grid">
                  <div>
                    <span className="race-stat-label">Distance</span>
                    <span className="race-stat-val">{totalDistanceKm} km</span>
                  </div>
                  <div>
                    <span className="race-stat-label">Format</span>
                    <span className="race-stat-val">
                      {selectedRace.isPointToPoint ? 'Point-to-Point' : `${selectedRace.lapCount} Lap${selectedRace.lapCount > 1 ? 's' : ''}`}
                    </span>
                  </div>
                  <div>
                    <span className="race-stat-label">Opponents</span>
                    <span className="race-stat-val">{selectedRace.opponentCount} Riders</span>
                  </div>
                  <div>
                    <span className="race-stat-label">Personal Best</span>
                    <span className="race-stat-val aaa-mono-val">
                      {record ? `${(record.bestMs / 1000).toFixed(2)}s` : 'No record'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="race-opponents-line">
              <span className="race-stat-label">Grid Rivals:</span>
              {selectedRace.opponentIds.map((rid) => (
                <span key={rid} className="lm-tag found">
                  {RING_SOCIETY_RIDERS[rid].name}
                </span>
              ))}
            </div>

            <div className="race-config-row">
              <div>
                <div className="race-stat-label" style={{ marginBottom: 6 }}>Difficulty</div>
                <div className="aaa-choice-group">
                  {(['easy', 'normal', 'hard'] as RaceDifficulty[]).map((d) => (
                    <button
                      key={d}
                      className={`aaa-choice ${selectedDifficulty === d ? 'active' : ''}`}
                      onClick={() => setDifficulty(d)}
                    >
                      {DIFFICULTY_PROFILES[d].label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="race-stat-label" style={{ marginBottom: 6 }}>Motorcycle</div>
                <div className="aaa-choice-group">
                  {bikeChoices.map((b) => (
                    <button
                      key={b.instanceId}
                      className={`aaa-choice ${selectedBikeId === b.instanceId ? 'active' : ''}`}
                      onClick={() => setSelectedBikeId(b.instanceId)}
                    >
                      {b.instanceId === activeVehicleId ? `Mounted: ${b.label.split('(')[0].trim()}` : b.label.split('(')[0].trim()}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="race-join-bar">
              <div className="journal-reward" style={{ margin: 0 }}>
                {unlockStatus.unlocked
                  ? `Rewards: +${selectedRace.rewards.firstCompletionXp} XP finish • +${selectedRace.rewards.firstWinXp} XP 1st place`
                  : `Unlock requirement: ${unlockStatus.reason}`}
              </div>
              <button
                className={`aaa-choice ${unlockStatus.unlocked ? 'active' : ''}`}
                disabled={!unlockStatus.unlocked || isBusyRace}
                onClick={handleJoinRace}
              >
                {unlockStatus.unlocked ? 'Join Race' : 'Locked'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
