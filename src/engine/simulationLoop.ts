/**
 * Centralized single-rAF simulation loop coordinator, fixed-timestep accumulator,
 * subsystem isolation flags (dev-only diagnostics), and throttled UI canvas bus.
 *
 * Driven strictly by the main R3F <Canvas> useFrame loop so competing
 * requestAnimationFrame loops (e.g. HUD minimap) do not fight WebGL frame pacing.
 */

export type EngineSubsystemKey =
  | 'traffic'
  | 'npcs'
  | 'shadows'
  | 'vegetation'
  | 'ik'
  | 'water'
  | 'particles'
  | 'worldStreaming';

export interface PoolUsageSnapshot {
  trafficActive: number;
  trafficCapacity: number;
  npcActive: number;
  npcCapacity: number;
  particleActive: number;
  particleCapacity: number;
}

export interface AssetCacheStatsSnapshot {
  vehicleTemplates: number;
  vehicleClonesActive: number;
  avatarTemplates: number;
  avatarClonesActive: number;
  sharedTextures: number;
  drawCallsSavedByMerge: number;
}

export interface SimulationCounters {
  activeVehicles: number;
  activeNpcs: number;
  nearEntities: number;
  mediumEntities: number;
  distantEntities: number;
  physicsBodies: number;
  animationMixers: number;
  activeChunks: number;
  ikSolvesThisFrame: number;
  spatialGridItems: number;
  pools: PoolUsageSnapshot;
  assetCache: AssetCacheStatsSnapshot;
}

interface UiCanvasSubscriber {
  cb: (nowMs: number) => void;
  minIntervalMs: number;
  lastRunMs: number;
}

export const FIXED_PHYSICS_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05;
export const MAX_PHYSICS_SUBSTEPS = 3;

class SimulationLoopCoordinator {
  public frameIndex = 0;
  public simTimeSec = 0;
  private accumulatorSec = 0;
  private uiSubscribers: UiCanvasSubscriber[] = [];
  private staggeredCallbacks: Array<{ intervalFrames: number; offset: number; cb: () => void }> = [];

  /** Dev-only subsystem toggles so bottlenecks can be isolated live. */
  public enabledSubsystems: Record<EngineSubsystemKey, boolean> = {
    traffic: true,
    npcs: true,
    shadows: true,
    vegetation: true,
    ik: true,
    water: true,
    particles: true,
    worldStreaming: true,
  };

  public counters: SimulationCounters = {
    activeVehicles: 0,
    activeNpcs: 0,
    nearEntities: 0,
    mediumEntities: 0,
    distantEntities: 0,
    physicsBodies: 0,
    animationMixers: 0,
    activeChunks: 0,
    ikSolvesThisFrame: 0,
    spatialGridItems: 0,
    pools: {
      trafficActive: 0,
      trafficCapacity: 0,
      npcActive: 0,
      npcCapacity: 0,
      particleActive: 0,
      particleCapacity: 0,
    },
    assetCache: {
      vehicleTemplates: 0,
      vehicleClonesActive: 0,
      avatarTemplates: 0,
      avatarClonesActive: 0,
      sharedTextures: 0,
      drawCallsSavedByMerge: 0,
    },
  };

  private listeners = new Set<() => void>();

  public subscribeSubsystemChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  public setSubsystemEnabled(key: EngineSubsystemKey, enabled: boolean): void {
    if (!import.meta.env.DEV) return;
    if (this.enabledSubsystems[key] === enabled) return;
    this.enabledSubsystems[key] = enabled;
    this.listeners.forEach((fn) => fn());
  }

  public isSubsystemEnabled(key: EngineSubsystemKey): boolean {
    if (!import.meta.env.DEV) return true;
    return this.enabledSubsystems[key];
  }

  /**
   * Clamps incoming frame delta and steps a fixed-timestep accumulator
   * with bounded catch-up steps so stalls never cause physics spiral-of-death.
   */
  public advanceFrame(rawDeltaSec: number, onFixedStep?: (fixedDt: number) => void): {
    dt: number;
    alpha: number;
    substeps: number;
  } {
    const dt = Math.min(Math.max(0.0001, rawDeltaSec), MAX_FRAME_DT);
    this.frameIndex = (this.frameIndex + 1) | 0;
    this.simTimeSec += dt;
    this.counters.ikSolvesThisFrame = 0;

    this.accumulatorSec = Math.min(
      this.accumulatorSec + dt,
      FIXED_PHYSICS_DT * MAX_PHYSICS_SUBSTEPS
    );

    let substeps = 0;
    while (this.accumulatorSec >= FIXED_PHYSICS_DT && substeps < MAX_PHYSICS_SUBSTEPS) {
      this.accumulatorSec -= FIXED_PHYSICS_DT;
      substeps++;
      if (onFixedStep) onFixedStep(FIXED_PHYSICS_DT);
    }

    const alpha = this.accumulatorSec / FIXED_PHYSICS_DT;
    const nowMs = performance.now();

    for (let i = 0; i < this.uiSubscribers.length; i++) {
      const sub = this.uiSubscribers[i];
      if (nowMs - sub.lastRunMs >= sub.minIntervalMs) {
        sub.lastRunMs = nowMs;
        sub.cb(nowMs);
      }
    }

    for (let i = 0; i < this.staggeredCallbacks.length; i++) {
      const item = this.staggeredCallbacks[i];
      if ((this.frameIndex + item.offset) % item.intervalFrames === 0) {
        item.cb();
      }
    }

    return { dt, alpha, substeps };
  }

  /**
   * Checks whether a staggered bucket should run on the current frame.
   */
  public shouldRunStaggered(bucketIndex: number, stride: number): boolean {
    if (stride <= 1) return true;
    return (this.frameIndex + bucketIndex) % stride === 0;
  }

  /**
   * Subscribes a lightweight 2D HUD canvas redraw (such as Minimap) to the main
   * WebGL frame loop instead of running a separate requestAnimationFrame timer.
   */
  public subscribeUiCanvas(cb: (nowMs: number) => void, minIntervalMs = 75): () => void {
    const entry: UiCanvasSubscriber = { cb, minIntervalMs, lastRunMs: 0 };
    this.uiSubscribers.push(entry);
    return () => {
      const idx = this.uiSubscribers.indexOf(entry);
      if (idx >= 0) this.uiSubscribers.splice(idx, 1);
    };
  }

  public registerStaggeredTask(intervalFrames: number, offset: number, cb: () => void): () => void {
    const entry = { intervalFrames: Math.max(1, intervalFrames), offset, cb };
    this.staggeredCallbacks.push(entry);
    return () => {
      const idx = this.staggeredCallbacks.indexOf(entry);
      if (idx >= 0) this.staggeredCallbacks.splice(idx, 1);
    };
  }
}

export const simulationLoop = new SimulationLoopCoordinator();
