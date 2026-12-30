import { simulationLoop, SimulationCounters } from './simulationLoop';
import { assetManager, VehiclePrepMetrics } from '../assets/assetManager';

export interface InitTimings {
  engineInitMs: number;
  physicsInitMs: number;
  shaderCompileMs: number;
  totalToPlayableMs: number;
}

export interface PerfSnapshot {
  avgFps: number;
  onePercentLowFps: number;
  frameTimeMs: number;
  p95FrameMs: number;
  maxFrameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  jsHeapMB: number | null;
  cameraQueryMs: number;
  minimapMs: number;
  hudRendersPerSec: number;
  quality: string;
  budgetTier: string;
  initTimings: InitTimings;
  simulation: SimulationCounters;
  vehiclePrep: VehiclePrepMetrics;
}

const MAX_SAMPLES = 240;

class PerfMonitor {
  // Zero-allocation fixed ring buffer & scratch sort buffer
  private frameTimes = new Float64Array(MAX_SAMPLES);
  private sortScratch = new Float64Array(MAX_SAMPLES);
  private sampleCount = 0;
  private writeCursor = 0;

  private lastHudRenders = 0;
  private hudRenderCount = 0;
  private hudRate = 0;
  private lastRateCheck = performance.now();

  public cameraQueryMs = 0;
  public minimapMs = 0;
  public budgetTier = 'nominal';
  public rendererLifecycle = { active: 0, created: 0, peak: 0, lost: 0, restored: 0 };

  public rendererMounted(): void {
    this.rendererLifecycle.created++;
    this.rendererLifecycle.active++;
    this.rendererLifecycle.peak = Math.max(
      this.rendererLifecycle.peak,
      this.rendererLifecycle.active
    );
  }
  public rendererUnmounted(): void {
    this.rendererLifecycle.active = Math.max(0, this.rendererLifecycle.active - 1);
  }

  public initTimings: InitTimings = {
    engineInitMs: 0,
    physicsInitMs: 0,
    shaderCompileMs: 0,
    totalToPlayableMs: 0,
  };

  public latest: PerfSnapshot = {
    avgFps: 0,
    onePercentLowFps: 0,
    frameTimeMs: 0,
    p95FrameMs: 0,
    maxFrameMs: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    jsHeapMB: null,
    cameraQueryMs: 0,
    minimapMs: 0,
    hudRendersPerSec: 0,
    quality: 'medium',
    budgetTier: 'nominal',
    initTimings: { ...this.initTimings },
    simulation: simulationLoop.counters,
    vehiclePrep: {
      coldEncounters: 0,
      warmEncounters: 0,
      maxColdStallMs: 0,
      maxWarmStallMs: 0,
      cacheHits: 0,
      cacheMisses: 0,
      gpuReadyCount: 0,
      scheduledCount: 0,
      lastPreparedUrl: null,
    },
  };

  public recordInitTimings(partial: Partial<InitTimings>): void {
    this.initTimings = { ...this.initTimings, ...partial };
    this.latest = { ...this.latest, initTimings: { ...this.initTimings } };
  }

  public recordHudRender(): void {
    this.hudRenderCount += 1;
  }

  public getRollingSamplesInto(out: number[]): void {
    out.length = 0;
    const n = this.sampleCount;
    const start = n < MAX_SAMPLES ? 0 : this.writeCursor;
    for (let i = 0; i < n; i++) {
      out.push(this.frameTimes[(start + i) % MAX_SAMPLES]);
    }
  }

  public recordFrame(
    deltaSec: number,
    renderInfo: { calls: number; triangles: number },
    memoryInfo: { geometries: number; textures: number },
    quality: string
  ): void {
    const ms = deltaSec * 1000;
    this.frameTimes[this.writeCursor] = ms;
    this.writeCursor = (this.writeCursor + 1) % MAX_SAMPLES;
    if (this.sampleCount < MAX_SAMPLES) {
      this.sampleCount++;
    }

    const now = performance.now();
    if (now - this.lastRateCheck >= 500) {
      const elapsedSec = (now - this.lastRateCheck) / 1000;
      this.hudRate = Math.round((this.hudRenderCount - this.lastHudRenders) / elapsedSec);
      this.lastHudRenders = this.hudRenderCount;
      this.lastRateCheck = now;

      const n = this.sampleCount;
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const v = this.frameTimes[i];
        this.sortScratch[i] = v;
        sum += v;
      }

      // In-place sort of active slice with zero array allocations
      const slice = this.sortScratch.subarray(0, n);
      slice.sort();

      const avgMs = sum / Math.max(1, n);
      const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
      const p99Idx = Math.min(n - 1, Math.floor(n * 0.99));
      const p95Ms = slice[p95Idx] ?? avgMs;
      const p99Ms = slice[p99Idx] ?? avgMs;
      const maxMs = n > 0 ? slice[n - 1] : avgMs;

      const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      const heapMB = perfMem ? Number((perfMem.usedJSHeapSize / 1048576).toFixed(1)) : null;

      this.latest = {
        avgFps: Math.round(1000 / Math.max(0.1, avgMs)),
        onePercentLowFps: Math.round(1000 / Math.max(0.1, p99Ms)),
        frameTimeMs: Number(avgMs.toFixed(2)),
        p95FrameMs: Number(p95Ms.toFixed(2)),
        maxFrameMs: Number(maxMs.toFixed(2)),
        drawCalls: renderInfo.calls,
        triangles: renderInfo.triangles,
        geometries: memoryInfo.geometries,
        textures: memoryInfo.textures,
        jsHeapMB: heapMB,
        cameraQueryMs: Number(this.cameraQueryMs.toFixed(3)),
        minimapMs: Number(this.minimapMs.toFixed(3)),
        hudRendersPerSec: this.hudRate,
        quality,
        budgetTier: this.budgetTier,
        initTimings: { ...this.initTimings },
        simulation: {
          ...simulationLoop.counters,
          pools: { ...simulationLoop.counters.pools },
          assetCache: { ...simulationLoop.counters.assetCache },
        },
        vehiclePrep: assetManager.getVehiclePrepMetrics(),
      };

      (window as unknown as { __GEC_PERF__?: PerfSnapshot }).__GEC_PERF__ = this.latest;
    }
  }
}

export const perfMonitor = new PerfMonitor();
