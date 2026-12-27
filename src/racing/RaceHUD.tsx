import React from 'react';
import { useRaceStore } from './raceStore';
import { useGameStore } from '../state/gameStore';

export const RaceHUD: React.FC = React.memo(() => {
  const raceState = useRaceStore((s) => s.raceState);
  const countdownSec = useRaceStore((s) => s.countdownSec);
  const elapsedMs = useRaceStore((s) => s.elapsedMs);
  const playerRank = useRaceStore((s) => s.playerRank);
  const totalRacers = useRaceStore((s) => s.participants.length);
  const playerLap = useRaceStore((s) => s.playerLap);
  const lapCount = useRaceStore((s) => s.lapCount);
  const nextCp = useRaceStore((s) => s.playerNextCheckpoint);
  const totalCp = useRaceStore((s) => s.playerTotalCheckpoints);
  const wrongWay = useRaceStore((s) => s.playerWrongWay);
  const speedKmh = useGameStore((s) => s.vehicleTelemetry.speedKmh);
  const cancelRace = useRaceStore((s) => s.cancelRace);

  if (raceState !== 'COUNTDOWN' && raceState !== 'RACING') return null;

  return (
    <div className="race-overlay">
      {raceState === 'COUNTDOWN' ? (
        <div className="race-countdown">{countdownSec > 0 ? countdownSec : 'GO'}</div>
      ) : (
        <>
          <div className="race-top-strip">
            <span>
              Pos <b>{playerRank}</b>/{Math.max(1, totalRacers)}
            </span>
            <span className="hud-sep">&middot;</span>
            <span>
              Lap <b>{playerLap}</b>/{lapCount}
            </span>
            <span className="hud-sep">&middot;</span>
            <span>
              CP {nextCp}/{totalCp}
            </span>
            <span className="hud-sep">&middot;</span>
            <span>{speedKmh} km/h</span>
          </div>

          <div className="race-time">{(elapsedMs / 1000).toFixed(2)}</div>

          {wrongWay && <div className="race-wrong-way">Wrong way</div>}

          <button
            className="aaa-text-btn muted"
            style={{ marginTop: 6, pointerEvents: 'auto', fontSize: 11 }}
            onClick={() => cancelRace('Exited race')}
          >
            Abandon race
          </button>
        </>
      )}
    </div>
  );
});
