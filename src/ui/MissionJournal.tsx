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
import { COMPETITIVE_RACES, DIFFICULTY_PROFILES } from '../racing/raceTracks';
import { useRaceStore } from '../racing/raceStore';
import { computeClubRank, evaluateRaceUnlock } from '../racing/ringSociety';
import { makeVersionedRecordKey, RaceDifficulty } from '../racing/raceTypes';
import { findNextChapterObjective } from '../story/storyConditions';
import { useStoryStore } from '../story/storyStore';
import { resolveLocalizedText } from '../story/storyTypes';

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
  const versionedRaceRecords = useProgressionStore((s) => s.versionedRaceRecords);
  const completedCompetitiveRaces = useProgressionStore((s) => s.completedCompetitiveRaces);
  const competitiveRaceWins = useProgressionStore((s) => s.competitiveRaceWins);
  const activeRace = useProgressionStore((s) => s.activeRace);
  const startRace = useProgressionStore((s) => s.startRace);
  const cancelRace = useProgressionStore((s) => s.cancelRace);
  const resetAllProgress = useProgressionStore((s) => s.resetAllProgress);

  const compRaceState = useRaceStore((s) => s.raceState);
  const selectedDifficulty = useRaceStore((s) => s.selectedDifficulty);
  const setCompDifficulty = useRaceStore((s) => s.setDifficulty);
  const prepareCompRace = useRaceStore((s) => s.prepareRace);
  const cancelCompRace = useRaceStore((s) => s.cancelRace);

  const playerMode = useGameStore((s) => s.playerMode);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);

  const campaignMode = useStoryStore((s) => s.campaignMode);
  const storyLocale = useStoryStore((s) => s.locale);
  const storyChapter = useStoryStore((s) => s.getCurrentChapter());
  const storySceneId = useStoryStore((s) => s.currentSceneId);
  const storyCompletedObj = useStoryStore((s) => s.completedObjectives);
  const storyClues = useStoryStore((s) => s.discoveredClues);
  const storyRel = useStoryStore((s) => s.relationships);
  const restartChapter = useStoryStore((s) => s.restartChapter);
  const resetStoryProgressConfirmed = useStoryStore((s) => s.resetStoryProgressConfirmed);

  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmStoryReset, setConfirmStoryReset] = useState(false);

  if (!isJournalOpen) return null;

  const activeSpec = PARKED_VEHICLES.find((v) => v.instanceId === activeVehicleId);
  const activeKind = activeSpec ? VEHICLE_CONFIGS[activeSpec.configId]?.kind : null;
  const race = CAMPUS_RACES[0];
  const isEligibleForRace =
    playerMode === 'DRIVING' &&
    activeKind !== null &&
    race.eligibleVehicleKinds.includes(activeKind);
  const clubRank = computeClubRank(completedCompetitiveRaces, competitiveRaceWins);

  return (
    <div className="aaa-overlay" role="dialog" aria-modal="true" aria-label="Journal">
      <div className="aaa-modal aaa-journal-modal">
        <div className="aaa-modal-header">
          <div>
            <h2 className="aaa-modal-title">Journal</h2>
            <div className="journal-subhead">
              Level {level} &middot; {xp} XP
            </div>
          </div>
          <button className="aaa-text-btn" onClick={() => setJournalOpen(false)}>
            Close [J]
          </button>
        </div>

        <div className="journal-progress-line">
          <div className="journal-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="journal-grid">
          {/* Missions */}
          <div className="journal-col">
            {storyChapter && (
              <>
                <div className="journal-section-label">
                  Story Campaign · {resolveLocalizedText(storyChapter.campaignTitle, storyLocale)}
                </div>
                <div className="journal-item">
                  <div className="journal-item-head">
                    <span>{resolveLocalizedText(storyChapter.title, storyLocale)}</span>
                    <span className="journal-status">
                      {campaignMode === 'story' ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <p className="journal-item-copy">
                    {resolveLocalizedText(storyChapter.summary, storyLocale)}
                  </p>
                  {(() => {
                    const nextObj = findNextChapterObjective(storyChapter, storySceneId, storyCompletedObj);
                    return nextObj ? (
                      <div className="journal-next-step">
                        Current: {resolveLocalizedText(nextObj.label, storyLocale)}
                      </div>
                    ) : null;
                  })()}
                  <div className="journal-reward" style={{ marginTop: 4 }}>
                    Clues: {storyClues.length}/{storyChapter.clues.length} &middot; Sana {storyRel.bond_sana ?? 0} &middot; Riya {storyRel.trust_riya ?? 0}
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="aaa-choice"
                      onClick={() => {
                        restartChapter(storyChapter.id);
                        setJournalOpen(false);
                      }}
                    >
                      Restart chapter
                    </button>
                    {!confirmStoryReset ? (
                      <button
                        type="button"
                        className="aaa-choice"
                        onClick={() => setConfirmStoryReset(true)}
                      >
                        Reset story
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="aaa-choice active"
                          onClick={() => {
                            resetStoryProgressConfirmed();
                            setConfirmStoryReset(false);
                          }}
                        >
                          Confirm reset
                        </button>
                        <button
                          type="button"
                          className="aaa-choice"
                          onClick={() => setConfirmStoryReset(false)}
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </>
            )}

            <div className="journal-section-label">Missions</div>
            {MISSIONS.map((m) => {
              const status = missionStatuses[m.id] ?? 'AVAILABLE';
              const done = completedObjectives[m.id] ?? [];
              const nextObj = m.objectives.find((o) => !done.includes(o.id));
              return (
                <div key={m.id} className="journal-item">
                  <div className="journal-item-head">
                    <span>{m.title}</span>
                    <span className={`journal-status ${status === 'COMPLETED' ? 'done' : ''}`}>
                      {status === 'COMPLETED' ? 'Completed' : `${done.length}/${m.objectives.length}`}
                    </span>
                  </div>
                  <p className="journal-item-copy">{m.description}</p>
                  {nextObj && status !== 'COMPLETED' && (
                    <div className="journal-next-step">Current: {nextObj.label}</div>
                  )}
                  <div className="journal-reward">Reward: {m.xpReward} XP</div>
                </div>
              );
            })}

            <div className="journal-section-label" style={{ marginTop: 12 }}>
              Landmarks ({discoveredLandmarks.length}/{EXPLORATION_LANDMARKS.length})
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
          </div>

          {/* Racing & Achievements */}
          <div className="journal-col">
            <div className="journal-section-label">
              The Ring Society &middot; {clubRank.title}
            </div>

            {/* Ring Road Time Trial */}
            <div className="journal-item">
              <div className="journal-item-head">
                <span>{race.name}</span>
                <span className="aaa-mono-val">
                  {raceBestMs[race.id] !== undefined
                    ? `${(raceBestMs[race.id] / 1000).toFixed(2)}s`
                    : 'No record'}
                </span>
              </div>
              <p className="journal-item-copy">
                Motorcycle &middot; {race.checkpoints.length} checkpoints
              </p>
              <div style={{ marginTop: 4 }}>
                {activeRace ? (
                  <button className="aaa-choice" onClick={cancelRace}>
                    Cancel race
                  </button>
                ) : (
                  <button
                    className={`aaa-choice ${isEligibleForRace ? 'active' : ''}`}
                    disabled={!isEligibleForRace}
                    onClick={() => {
                      if (compRaceState !== 'AVAILABLE' && compRaceState !== 'CANCELLED') {
                        cancelCompRace('Switched to Time Trial.');
                      }
                      startRace(race.id);
                      setJournalOpen(false);
                    }}
                  >
                    {isEligibleForRace ? 'Start race' : 'Mount motorcycle'}
                  </button>
                )}
              </div>
            </div>

            {/* Competitive Races */}
            <div className="aaa-choice-group" style={{ alignSelf: 'flex-start' }}>
              {(['easy', 'normal', 'hard'] as RaceDifficulty[]).map((d) => (
                <button
                  key={d}
                  className={`aaa-choice ${selectedDifficulty === d ? 'active' : ''}`}
                  onClick={() => setCompDifficulty(d)}
                >
                  {DIFFICULTY_PROFILES[d].label}
                </button>
              ))}
            </div>

            {COMPETITIVE_RACES.filter((cr) => cr.enabled).map((cr) => {
              const unlock = evaluateRaceUnlock(cr, completedCompetitiveRaces);
              const recKey = makeVersionedRecordKey({
                raceId: cr.id,
                trackVersion: cr.trackVersion,
                vehicleKind: cr.vehicleKind,
                physicsVersion: cr.physicsVersion,
                raceMode: cr.raceMode,
                difficulty: selectedDifficulty,
              });
              const rec = versionedRaceRecords[recKey];
              const isEligible = unlock.unlocked && playerMode === 'DRIVING' && activeKind === cr.vehicleKind;
              const isCompActive =
                compRaceState === 'PREPARING' ||
                compRaceState === 'COUNTDOWN' ||
                compRaceState === 'RACING';

              return (
                <div key={cr.id} className="journal-item">
                  <div className="journal-item-head">
                    <span>{cr.name}</span>
                    <span className="aaa-mono-val">
                      {rec ? `${(rec.bestMs / 1000).toFixed(2)}s` : 'No record'}
                    </span>
                  </div>
                  <p className="journal-item-copy">
                    {cr.locationName} &middot; {cr.isPointToPoint ? 'Point-to-Point' : `${cr.lapCount} lap${cr.lapCount > 1 ? 's' : ''}`} &middot; {cr.opponentCount} opponents
                  </p>
                  {!unlock.unlocked && (
                    <div className="journal-next-step">{unlock.reason}</div>
                  )}
                  <div style={{ marginTop: 4 }}>
                    {isCompActive ? (
                      <button className="aaa-choice" onClick={() => cancelCompRace('Cancelled by player.')}>
                        Cancel race
                      </button>
                    ) : (
                      <button
                        className={`aaa-choice ${isEligible ? 'active' : ''}`}
                        disabled={!isEligible}
                        onClick={() => {
                          if (activeRace) cancelRace();
                          prepareCompRace(cr.id, selectedDifficulty);
                          setJournalOpen(false);
                        }}
                      >
                        {!unlock.unlocked
                          ? 'Locked'
                          : playerMode === 'DRIVING' && activeKind === cr.vehicleKind
                            ? 'Start race'
                            : 'Mount motorcycle or visit Hub [E]'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            <div className="journal-section-label" style={{ marginTop: 12 }}>
              Achievements ({unlockedAchievements.length}/{ACHIEVEMENTS.length})
            </div>
            <div className="journal-ach-list">
              {ACHIEVEMENTS.map((a) => {
                const unlocked = unlockedAchievements.includes(a.id);
                return (
                  <div key={a.id} className={`ach-row ${unlocked ? 'unlocked' : ''}`}>
                    <span>{a.title}</span>
                    <span className="aaa-mono-val">{unlocked ? 'Unlocked' : `+${a.xpBonus} XP`}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="journal-footer">
          {!confirmReset ? (
            <button className="aaa-text-btn muted" onClick={() => setConfirmReset(true)}>
              Reset progress
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <span className="journal-item-copy">Reset all missions, XP, and records?</span>
              <button
                className="aaa-choice active"
                onClick={() => {
                  resetAllProgress();
                  setConfirmReset(false);
                }}
              >
                Confirm
              </button>
              <button className="aaa-choice" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
