import { perfMonitor } from './perfMonitor';

export type BudgetTier = 'nominal' | 'balanced' | 'constrained' | 'recovery';

export interface AdaptiveBudgetState {
  tier: BudgetTier;
  dprScale: number;
  lodDistanceBias: number;
  shadowUpdateStride: number;
  particleBudgetScale: number;
  animationIntervalScale: number;
  lastTransitionAtMs: number;
}

const TARGET_BUDGET_MS = 16.67;

const TIER_PROFILES: Record<BudgetTier, Omit<AdaptiveBudgetState, 'tier' | 'lastTransitionAtMs'>> = {
  nominal: {
    dprScale: 1.0,
    lodDistanceBias: 1.0,
    shadowUpdateStride: 1,
    particleBudgetScale: 1.0,
    animationIntervalScale: 1.0,
  },
  balanced: {
    dprScale: 0.94,
    lodDistanceBias: 0.92,
    shadowUpdateStride: 1,
    particleBudgetScale: 0.85,
    animationIntervalScale: 1.15,
  },
  constrained: {
    dprScale: 0.85,
    lodDistanceBias: 0.82,
    shadowUpdateStride: 2,
    particleBudgetScale: 0.65,
    animationIntervalScale: 1.35,
  },
  recovery: {
    dprScale: 0.76,
    lodDistanceBias: 0.72,
    shadowUpdateStride: 3,
    particleBudgetScale: 0.45,
    animationIntervalScale: 1.6,
  },
};

const TIER_ORDER: BudgetTier[] = ['nominal', 'balanced', 'constrained', 'recovery'];

/**
 * Rolling frame-time Adaptive Performance Budget Manager with hysteresis & cooldowns.
 * Adjusts secondary visual budgets cleanly without modifying physics determinism,
 * traffic population, or gameplay mechanics.
 */
class PerformanceBudgetManager {
  private tier: BudgetTier = 'nominal';
  private lastTransitionAtMs = 0;
  private aboveBudgetStreak = 0;
  private underBudgetStreak = 0;
  private autoAdaptEnabled = true;
  private listeners = new Set<() => void>();

  public state: AdaptiveBudgetState = {
    tier: 'nominal',
    ...TIER_PROFILES.nominal,
    lastTransitionAtMs: 0,
  };

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  public setAutoAdaptEnabled(enabled: boolean): void {
    this.autoAdaptEnabled = enabled;
    if (!enabled) {
      this.setTier('nominal', performance.now());
    }
  }

  public isAutoAdaptEnabled(): boolean {
    return this.autoAdaptEnabled;
  }

  /**
   * Evaluates rolling frame metrics once per 500ms-1000ms telemetry window.
   */
  public evaluate(nowMs = performance.now()): AdaptiveBudgetState {
    if (!this.autoAdaptEnabled) return this.state;

    const snap = perfMonitor.latest;
    if (snap.frameTimeMs <= 0) return this.state;

    // Cooldown prevents knee-jerk oscillation after scene transitions or shader warmups
    if (nowMs - this.lastTransitionAtMs < 4000) return this.state;

    const avgMs = snap.frameTimeMs;
    const p95Ms = snap.p95FrameMs || avgMs;

    // Escalate pressure if sustained frame times exceed 60 FPS envelope
    if (avgMs > TARGET_BUDGET_MS * 1.25 || p95Ms > TARGET_BUDGET_MS * 1.55) {
      this.aboveBudgetStreak++;
      this.underBudgetStreak = 0;
    } else if (avgMs < TARGET_BUDGET_MS * 0.92 && p95Ms < TARGET_BUDGET_MS * 1.15) {
      this.underBudgetStreak++;
      this.aboveBudgetStreak = 0;
    } else {
      this.aboveBudgetStreak = Math.max(0, this.aboveBudgetStreak - 1);
      this.underBudgetStreak = Math.max(0, this.underBudgetStreak - 1);
    }

    const idx = TIER_ORDER.indexOf(this.tier);
    if (this.aboveBudgetStreak >= 3 && idx < TIER_ORDER.length - 1) {
      this.aboveBudgetStreak = 0;
      this.setTier(TIER_ORDER[idx + 1], nowMs);
    } else if (this.underBudgetStreak >= 6 && idx > 0) {
      this.underBudgetStreak = 0;
      this.setTier(TIER_ORDER[idx - 1], nowMs);
    }

    return this.state;
  }

  public forceTier(tier: BudgetTier): void {
    this.setTier(tier, performance.now());
  }

  private setTier(next: BudgetTier, nowMs: number): void {
    if (this.tier === next && this.state.tier === next) return;
    this.tier = next;
    this.lastTransitionAtMs = nowMs;
    this.state = {
      tier: next,
      ...TIER_PROFILES[next],
      lastTransitionAtMs: nowMs,
    };
    perfMonitor.budgetTier = next;
    this.listeners.forEach((fn) => fn());
  }
}

export const performanceBudget = new PerformanceBudgetManager();
