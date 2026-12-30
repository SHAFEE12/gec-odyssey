import { CombatAction } from '../../shared/combat/engine';

/**
 * Single centralized configuration for Chapter One story combat controls,
 * transition pacing, turning assist, and restrained HUD feedback.
 */
export const STORY_COMBAT_KEYS: Readonly<Record<string, CombatAction>> = {
  KeyU: 'light',
  KeyI: 'heavy',
  KeyO: 'kick',
  KeyB: 'block',
  KeyP: 'parry',
  KeyK: 'dodge',
  Space: 'dodge',
};

export const STORY_COMBAT_TUNING = {
  /** Brief grace period at bout start before opponent AI begins attacking. */
  introReadySec: 0.65,
  /** Hold after opponent HP reaches 0 so the knockout animation reads cleanly before the next bout. */
  boutClearHoldSec: 1.25,
  /** Hold after Bout 3 final knockout before transitioning to Riya's escape cinematic. */
  finalVictoryHoldSec: 1.45,
  /** Hold after player HP reaches 0 before displaying the Defeat/Retry overlay. */
  defeatHoldSec: 1.1,
  /** Gentle startup turn assist (radians) toward target when lock-on is disabled. */
  turnAssistStartupRad: 0.48,
  /** Minimum delay (ms) between HUD rejection/status callouts to avoid flicker. */
  feedbackCooldownMs: 420,
  /** Input buffer expiry in 60 Hz ticks when pressed near recovery end. */
  bufferWindowTicks: 10,
} as const;

export const STORY_COMBAT_SPECTATOR_SPOTS = {
  sana: [306.2, 0.04, 26.2] as readonly [number, number, number],
  vikramWaiting: [305.5, -0.35, 31.4] as readonly [number, number, number],
  assoc1Waiting: [291.8, 0.04, 27.6] as readonly [number, number, number],
  assoc2Waiting: [292.4, 0.04, 31.0] as readonly [number, number, number],
} as const;
