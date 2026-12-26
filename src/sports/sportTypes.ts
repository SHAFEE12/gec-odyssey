export type SportId = 'badminton';

export type MatchState =
  | 'AVAILABLE'
  | 'COUNTDOWN'
  | 'SERVING'
  | 'PLAYING'
  | 'POINT_SCORED'
  | 'COMPLETED'
  | 'CANCELLED';

export type SportDifficulty = 'easy' | 'intermediate' | 'hard';
export type Participant = 'player' | 'opponent';

export interface DifficultyConfig {
  id: SportDifficulty;
  label: string;
  aiSpeed: number;
  reactionSec: number;
  errorRate: number;
  shotPower: number;
}

export const BADMINTON_DIFFICULTIES: Record<SportDifficulty, DifficultyConfig> = {
  easy: { id: 'easy', label: 'Easy', aiSpeed: 3.1, reactionSec: 0.34, errorRate: 0.28, shotPower: 0.86 },
  intermediate: { id: 'intermediate', label: 'Intermediate', aiSpeed: 4.3, reactionSec: 0.2, errorRate: 0.14, shotPower: 0.98 },
  hard: { id: 'hard', label: 'Hard', aiSpeed: 5.4, reactionSec: 0.1, errorRate: 0.05, shotPower: 1.08 },
};

export interface SportStats {
  matchesPlayed: number;
  wins: number;
  losses: number;
}
