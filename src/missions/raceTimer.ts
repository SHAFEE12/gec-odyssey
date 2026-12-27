import { ActiveRaceState } from './progressionStore';

export interface RaceTimerTickResult {
  action: 'idle' | 'paused' | 'countdown' | 'begin_racing' | 'racing';
  countdownSec: number;
  elapsedMs: number;
}

const DEFAULT_COUNTDOWN_MS = 3000;

/**
 * Monotonic, frame-rate-independent race timer.
 * Uses performance.now() (or an injected monotonic clock for deterministic tests)
 * instead of clamped physics delta, and explicitly excludes paused/backgrounded time.
 */
export class MonotonicRaceTimer {
  private raceId: string | null = null;
  private phase: 'idle' | 'countdown' | 'racing' = 'idle';
  private accumulatedMs = 0;
  private segmentStartMs: number | null = null;
  private isPaused = false;
  private readonly nowFn: () => number;
  private readonly countdownDurationMs: number;

  constructor(nowFn: () => number = () => performance.now(), countdownDurationMs = DEFAULT_COUNTDOWN_MS) {
    this.nowFn = nowFn;
    this.countdownDurationMs = countdownDurationMs;
  }

  public reset(): void {
    this.raceId = null;
    this.phase = 'idle';
    this.accumulatedMs = 0;
    this.segmentStartMs = null;
    this.isPaused = false;
  }

  public setPaused(paused: boolean, nowMs = this.nowFn()): void {
    if (this.phase === 'idle') {
      this.isPaused = paused;
      return;
    }
    if (paused && !this.isPaused) {
      if (this.segmentStartMs !== null) {
        this.accumulatedMs += Math.max(0, nowMs - this.segmentStartMs);
      }
      this.segmentStartMs = null;
      this.isPaused = true;
    } else if (!paused && this.isPaused) {
      this.segmentStartMs = nowMs;
      this.isPaused = false;
    }
  }

  public sync(
    activeRace: ActiveRaceState | null,
    isPlaying: boolean,
    nowMs = this.nowFn()
  ): RaceTimerTickResult {
    if (!activeRace) {
      if (this.phase !== 'idle') {
        this.reset();
      }
      return { action: 'idle', countdownSec: 0, elapsedMs: 0 };
    }

    // Initialize when a new race starts or store phase was reset externally
    if (
      this.phase === 'idle' ||
      this.raceId !== activeRace.raceId ||
      (this.phase === 'racing' && activeRace.phase === 'countdown')
    ) {
      this.raceId = activeRace.raceId;
      this.phase = activeRace.phase === 'racing' ? 'racing' : 'countdown';
      this.accumulatedMs = activeRace.phase === 'racing' ? activeRace.elapsedMs : 0;
      this.isPaused = !isPlaying;
      this.segmentStartMs = isPlaying ? nowMs : null;
    }

    this.setPaused(!isPlaying, nowMs);

    if (this.isPaused || this.segmentStartMs === null) {
      const remainingSec =
        this.phase === 'countdown'
          ? Math.max(1, Math.ceil((this.countdownDurationMs - this.accumulatedMs) / 1000))
          : 0;
      return {
        action: 'paused',
        countdownSec: remainingSec,
        elapsedMs: this.phase === 'racing' ? this.accumulatedMs : 0,
      };
    }

    const totalSegmentMs = this.accumulatedMs + Math.max(0, nowMs - this.segmentStartMs);

    if (this.phase === 'countdown') {
      if (totalSegmentMs >= this.countdownDurationMs) {
        const overshootMs = totalSegmentMs - this.countdownDurationMs;
        this.phase = 'racing';
        this.accumulatedMs = overshootMs;
        this.segmentStartMs = nowMs;
        return {
          action: 'begin_racing',
          countdownSec: 0,
          elapsedMs: overshootMs,
        };
      }
      const remainingSec = Math.max(
        1,
        Math.ceil((this.countdownDurationMs - totalSegmentMs) / 1000)
      );
      return {
        action: 'countdown',
        countdownSec: remainingSec,
        elapsedMs: 0,
      };
    }

    return {
      action: 'racing',
      countdownSec: 0,
      elapsedMs: totalSegmentMs,
    };
  }
}
