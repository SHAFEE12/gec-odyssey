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
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  jsHeapMB: number | null;
  cameraQueryMs: number;
  minimapMs: number;
  hudRendersPerSec: number;
  quality: string;
  initTimings: InitTimings;
}

class PerfMonitor {
  private frameTimes: number[] = [];
  private maxSamples = 180;
  private lastHudRenders = 0;
  private hudRenderCount = 0;
  private hudRate = 0;
  private lastRateCheck = performance.now();

  public cameraQueryMs = 0;
  public minimapMs = 0;
  public rendererLifecycle = { active: 0, created: 0, peak: 0, lost: 0, restored: 0 };
  public rendererMounted(): void {
    this.rendererLifecycle.created++;
    this.rendererLifecycle.active++;
    this.rendererLifecycle.peak = Math.max(this.rendererLifecycle.peak, this.rendererLifecycle.active);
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
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    jsHeapMB: null,
    cameraQueryMs: 0,
    minimapMs: 0,
    hudRendersPerSec: 0,
    quality: 'medium',
    initTimings: { ...this.initTimings },
  };

  public recordInitTimings(partial: Partial<InitTimings>): void {
    this.initTimings = { ...this.initTimings, ...partial };
    this.latest = { ...this.latest, initTimings: { ...this.initTimings } };
  }

  public recordHudRender(): void {
    this.hudRenderCount += 1;
  }

  public recordFrame(
    deltaSec: number,
    renderInfo: { calls: number; triangles: number },
    memoryInfo: { geometries: number; textures: number },
    quality: string
  ): void {
    const ms = deltaSec * 1000;
    this.frameTimes.push(ms);
    if (this.frameTimes.length > this.maxSamples) {
      this.frameTimes.shift();
    }

    const now = performance.now();
    if (now - this.lastRateCheck >= 500) {
      const elapsedSec = (now - this.lastRateCheck) / 1000;
      this.hudRate = Math.round((this.hudRenderCount - this.lastHudRenders) / elapsedSec);
      this.lastHudRenders = this.hudRenderCount;
      this.lastRateCheck = now;

      const sorted = [...this.frameTimes].sort((a, b) => a - b);
      const avgMs =
        sorted.reduce((acc, v) => acc + v, 0) / Math.max(1, sorted.length);
      // 1% low FPS corresponds to the 99th percentile worst frame time
      const p99Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99));
      const p99Ms = sorted[p99Idx] ?? avgMs;

      const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      const heapMB = perfMem ? Number((perfMem.usedJSHeapSize / 1048576).toFixed(1)) : null;

      this.latest = {
        avgFps: Math.round(1000 / Math.max(0.1, avgMs)),
        onePercentLowFps: Math.round(1000 / Math.max(0.1, p99Ms)),
        frameTimeMs: Number(avgMs.toFixed(2)),
        drawCalls: renderInfo.calls,
        triangles: renderInfo.triangles,
        geometries: memoryInfo.geometries,
        textures: memoryInfo.textures,
        jsHeapMB: heapMB,
        cameraQueryMs: Number(this.cameraQueryMs.toFixed(3)),
        minimapMs: Number(this.minimapMs.toFixed(3)),
        hudRendersPerSec: this.hudRate,
        quality,
        initTimings: { ...this.initTimings },
      };

      (window as unknown as { __GEC_PERF__?: PerfSnapshot }).__GEC_PERF__ = this.latest;
    }
  }
}

export const perfMonitor = new PerfMonitor();
