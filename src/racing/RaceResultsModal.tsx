import React from 'react';
import { useRaceStore } from './raceStore';

export const RaceResultsModal: React.FC = () => {
  const raceState = useRaceStore((s) => s.raceState);
  const summary = useRaceStore((s) => s.finishSummary);
  const liveParticipants = useRaceStore((s) => s.participants);
  const prepareRace = useRaceStore((s) => s.prepareRace);
  const returnToCampus = useRaceStore((s) => s.returnToCampus);

  if (raceState !== 'FINISHED' || !summary) return null;

  const standings = liveParticipants.length > 0 ? liveParticipants : summary.standings;

  return (
    <div className="aaa-overlay" role="dialog" aria-modal="true" aria-label="Race Results">
      <div className="aaa-modal aaa-results-modal">
        <div className="aaa-modal-header">
          <div>
            <div className="journal-subhead">
              {summary.playerRank === 1 ? 'First Place' : `Finished #${summary.playerRank}`} &middot;{' '}
              {summary.difficulty.charAt(0).toUpperCase() + summary.difficulty.slice(1)} &middot;{' '}
              {summary.clubRankTitle}
            </div>
            <h2 className="aaa-modal-title">{summary.raceName}</h2>
          </div>
          <div className="aaa-mono-val" style={{ fontSize: 18, color: '#eae7df' }}>
            {(summary.playerTimeMs / 1000).toFixed(2)}s
          </div>
        </div>

        <div className="results-sub">
          {summary.isNewBest && <span style={{ color: '#ac9570' }}>New personal best</span>}
          {!summary.isNewBest && summary.previousBestMs !== null && (
            <span>Personal best: {(summary.previousBestMs / 1000).toFixed(2)}s</span>
          )}
          {summary.bestLapMs !== null && (
            <span> &middot; Best lap: {(summary.bestLapMs / 1000).toFixed(2)}s</span>
          )}
          {summary.xpEarned > 0 && <span> &middot; +{summary.xpEarned} XP</span>}
        </div>

        {summary.newlyUnlockedRaces.length > 0 && (
          <div className="results-unlock-line">
            Unlocked: {summary.newlyUnlockedRaces.join(', ')}
          </div>
        )}

        <div className="results-table">
          {standings.map((r) => (
            <div key={r.id} className={`results-row ${r.isPlayer ? 'player' : ''}`}>
              <span className="results-rank">#{r.rank}</span>
              <span className="results-name">{r.name}</span>
              <span className="aaa-mono-val">
                {r.finished && r.finishTimeMs !== null
                  ? `${(r.finishTimeMs / 1000).toFixed(2)}s`
                  : 'Racing'}
              </span>
            </div>
          ))}
        </div>

        <div className="results-actions">
          <button
            className="aaa-choice active"
            onClick={() => prepareRace(summary.raceId, summary.difficulty)}
          >
            Retry
          </button>
          <button className="aaa-choice" onClick={returnToCampus}>
            Return to Free Roam
          </button>
        </div>
      </div>
    </div>
  );
};
