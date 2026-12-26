import React, { useState } from 'react';
import {
  ACHIEVEMENTS,
  CAMPUS_RACES,
  EXPLORATION_LANDMARKS,
  MISSIONS,
} from '../missions/missionData';
import { useProgressionStore } from '../missions/progressionStore';
import { useGameStore } from '../state/gameStore';
import { PARKED_VEHICLES, VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';

export const MissionJournal: React.FC = () => {
  const isJournalOpen = useProgressionStore((s) => s.isJournalOpen);
  const setJournalOpen = useProgressionStore((s) => s.setJournalOpen);
  const xp = useProgressionStore((s) => s.xp);
  const level = useProgressionStore((s) => s.level);
  const progressPct = useProgressionStore((s) => s.progressPct);
  const missionStatuses = useProgressionStore((s) => s.missionStatuses);
  const completedObjectives = useProgressionStore((s) => s.completedObjectives);
  const discoveredLandmarks = useProgressionStore((s) => s.discoveredLandmarks);
  const unlockedAchievements = useProgressionStore((s) => s.unlockedAchievements);
  const raceBestMs = useProgressionStore((s) => s.raceBestMs);
  const activeRace = useProgressionStore((s) => s.activeRace);
  const startRace = useProgressionStore((s) => s.startRace);
  const cancelRace = useProgressionStore((s) => s.cancelRace);
  const resetAllProgress = useProgressionStore((s) => s.resetAllProgress);

  const playerMode = useGameStore((s) => s.playerMode);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);

  const [confirmReset, setConfirmReset] = useState(false);

  if (!isJournalOpen) return null;

  const activeSpec = PARKED_VEHICLES.find((v) => v.instanceId === activeVehicleId);
  const activeKind = activeSpec ? VEHICLE_CONFIGS[activeSpec.configId]?.kind : null;
  const race = CAMPUS_RACES[0];
  const isEligibleForRace =
    playerMode === 'DRIVING' &&
    activeKind !== null &&
    race.eligibleVehicleKinds.includes(activeKind);

  return (
    <div className="game-screen journal-screen">
      <div className="journal-panel">
        <div className="fullmap-header">
          <div>
            <div className="game-badge">MISSION JOURNAL & PROGRESSION [J]</div>
            <h2 className="fullmap-title">
              LEVEL {level} • {xp} XP
            </h2>
          </div>
          <button className="btn-secondary" onClick={() => setJournalOpen(false)}>
            CLOSE [J]
          </button>
        </div>

        <div className="bar-track" style={{ width: '100%', height: 8 }}>
          <div className="bar-fill stm" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="journal-grid">
          {/* Missions */}
          <div className="journal-section">
            <div className="ctrl-title">MISSIONS</div>
            {MISSIONS.map((m) => {
              const status = missionStatuses[m.id] ?? 'AVAILABLE';
              const done = completedObjectives[m.id] ?? [];
              return (
                <div key={m.id} className="journal-card">
                  <div className="journal-card-head">
                    <b>{m.title}</b>
                    <span className={`status-tag ${status.toLowerCase()}`}>{status}</span>
                  </div>
                  <p className="journal-desc">{m.description}</p>
                  <div className="journal-meta">
                    <span>
                      Progress: {done.length} / {m.objectives.length}
                    </span>
                    <span>+{m.xpReward} XP</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Challenges, Race & Achievements */}
          <div className="journal-section">
            <div className="ctrl-title">RING ROAD TIME TRIAL</div>
            <div className="journal-card">
              <div className="journal-card-head">
                <b>{race.name}</b>
                <span>
                  {raceBestMs[race.id] !== undefined
                    ? `Best: ${(raceBestMs[race.id] / 1000).toFixed(2)}s`
                    : 'No Record'}
                </span>
              </div>
              <p className="journal-desc">
                Eligible: Motorcycle (`GEC-Rider 150`). Complete all {race.checkpoints.length} checkpoints in order.
              </p>
              {activeRace ? (
                <button className="btn-ghost" onClick={cancelRace}>
                  CANCEL RACE
                </button>
              ) : (
                <button
                  className="btn-primary"
                  disabled={!isEligibleForRace}
                  onClick={() => {
                    startRace(race.id);
                    setJournalOpen(false);
                  }}
                >
                  {isEligibleForRace ? 'START TIME TRIAL' : 'MOUNT MOTORCYCLE TO START'}
                </button>
              )}
            </div>

            <div className="ctrl-title" style={{ marginTop: 10 }}>
              EXPLORATION ({discoveredLandmarks.length} / {EXPLORATION_LANDMARKS.length})
            </div>
            <div className="journal-tags">
              {EXPLORATION_LANDMARKS.map((lm) => (
                <span
                  key={lm.id}
                  className={`lm-tag ${discoveredLandmarks.includes(lm.id) ? 'found' : ''}`}
                >
                  {lm.name}
                </span>
              ))}
            </div>

            <div className="ctrl-title" style={{ marginTop: 10 }}>
              ACHIEVEMENTS ({unlockedAchievements.length} / {ACHIEVEMENTS.length})
            </div>
            {ACHIEVEMENTS.map((a) => {
              const unlocked = unlockedAchievements.includes(a.id);
              return (
                <div key={a.id} className={`ach-row ${unlocked ? 'unlocked' : ''}`}>
                  <b>{a.title}</b>
                  <span>{unlocked ? 'UNLOCKED' : `+${a.xpBonus} XP`}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="journal-footer">
          {!confirmReset ? (
            <button className="btn-ghost" onClick={() => setConfirmReset(true)}>
              RESET ALL PROGRESS
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: '#fca5a5' }}>Reset all XP, missions & records?</span>
              <button
                className="btn-primary"
                onClick={() => {
                  resetAllProgress();
                  setConfirmReset(false);
                }}
              >
                CONFIRM RESET
              </button>
              <button className="btn-ghost" onClick={() => setConfirmReset(false)}>
                CANCEL
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
