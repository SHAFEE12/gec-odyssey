import { create } from 'zustand';
import { gameEvents } from '../events/gameEvents';
import { isMatchOver } from './badmintonEngine';
import { MatchState, Participant, SportDifficulty, SportStats } from './sportTypes';

const STATS_KEY = 'gec_odyssey_sport_stats_v1';

function loadStats(): SportStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return { matchesPlayed: 0, wins: 0, losses: 0 };
    const p = JSON.parse(raw) as Partial<SportStats>;
    return {
      matchesPlayed:
        typeof p.matchesPlayed === 'number' && Number.isFinite(p.matchesPlayed)
          ? Math.max(0, p.matchesPlayed)
          : 0,
      wins:
        typeof p.wins === 'number' && Number.isFinite(p.wins) ? Math.max(0, p.wins) : 0,
      losses:
        typeof p.losses === 'number' && Number.isFinite(p.losses) ? Math.max(0, p.losses) : 0,
    };
  } catch {
    return { matchesPlayed: 0, wins: 0, losses: 0 };
  }
}

function saveStats(stats: SportStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage errors
  }
}

interface BadmintonStoreState {
  matchState: MatchState;
  difficulty: SportDifficulty;
  playerScore: number;
  opponentScore: number;
  server: Participant;
  winner: Participant | null;
  countdownSec: number;
  pointMessage: string;
  stats: SportStats;
  benchmarkIsolation: boolean;

  setBenchmarkIsolation: (active: boolean) => void;
  setDifficulty: (d: SportDifficulty) => void;
  startMatch: () => void;
  setCountdown: (sec: number) => void;
  beginServe: () => void;
  beginRally: () => void;
  scorePoint: (scorer: Participant, reason: string) => void;
  nextServeAfterPoint: () => void;
  exitMatch: () => void;
}

export const useBadmintonStore = create<BadmintonStoreState>((set, get) => ({
  matchState: 'AVAILABLE',
  difficulty: 'intermediate',
  playerScore: 0,
  opponentScore: 0,
  server: 'player',
  winner: null,
  countdownSec: 3,
  pointMessage: '',
  stats: loadStats(),
  benchmarkIsolation: false,

  setBenchmarkIsolation: (benchmarkIsolation) => set({ benchmarkIsolation }),
  setDifficulty: (difficulty) => set({ difficulty }),

  startMatch: () => {
    set({
      matchState: 'COUNTDOWN',
      playerScore: 0,
      opponentScore: 0,
      server: 'player',
      winner: null,
      countdownSec: 3,
      pointMessage: '',
    });
    gameEvents.emit('SPORT_MATCH_STARTED', 'badminton');
  },

  setCountdown: (countdownSec) => set({ countdownSec }),

  beginServe: () => set({ matchState: 'SERVING', countdownSec: 0, pointMessage: '' }),

  beginRally: () => set({ matchState: 'PLAYING', pointMessage: '' }),

  scorePoint: (scorer, reason) => {
    const s = get();
    // Duplicate-score prevention: only score while actively PLAYING
    if (s.matchState !== 'PLAYING') return;

    const playerScore = scorer === 'player' ? s.playerScore + 1 : s.playerScore;
    const opponentScore = scorer === 'opponent' ? s.opponentScore + 1 : s.opponentScore;
    const matchWinner = isMatchOver(playerScore, opponentScore);

    gameEvents.emit('SPORT_POINT_SCORED', 'badminton', { scorer, playerScore, opponentScore });

    if (matchWinner) {
      const nextStats: SportStats = s.benchmarkIsolation
        ? s.stats
        : {
            matchesPlayed: s.stats.matchesPlayed + 1,
            wins: s.stats.wins + (matchWinner === 'player' ? 1 : 0),
            losses: s.stats.losses + (matchWinner === 'opponent' ? 1 : 0),
          };
      if (!s.benchmarkIsolation) {
        saveStats(nextStats);
      }

      set({
        playerScore,
        opponentScore,
        server: scorer,
        winner: matchWinner,
        matchState: 'COMPLETED',
        pointMessage: matchWinner === 'player' ? 'VICTORY!' : 'DEFEAT',
        stats: nextStats,
      });

      gameEvents.emit('SPORT_MATCH_COMPLETED', 'badminton', {
        won: matchWinner === 'player',
        playerScore,
        opponentScore,
      });
    } else {
      set({
        playerScore,
        opponentScore,
        server: scorer,
        matchState: 'POINT_SCORED',
        pointMessage: `${scorer === 'player' ? 'PLAYER' : 'OPPONENT'} POINT (${reason})`,
      });
    }
  },

  nextServeAfterPoint: () => {
    const s = get();
    if (s.matchState !== 'POINT_SCORED') return;
    set({ matchState: 'SERVING', pointMessage: '' });
  },

  exitMatch: () =>
    set({
      matchState: 'AVAILABLE',
      winner: null,
      pointMessage: '',
    }),
}));
