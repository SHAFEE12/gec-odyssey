import * as THREE from 'three';
import { simulationLoop } from '../engine/simulationLoop';

export interface PbrTextureSet {
  map: THREE.Texture;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
}

export type AssetReadinessState =
  | 'requested'
  | 'downloaded'
  | 'decoded'
  | 'cpu_ready'
  | 'gpu_scheduled'
  | 'gpu_ready'
  | 'active'
  | 'cached';

export interface AssetLifecycleRecord {
  id: string;
  state: AssetReadinessState;
  downloadDecodeMs: number;
  cpuBuildMs: number;
  gpuPrepMs: number;
  cacheHits: number;
  cacheMisses: number;
  lastUpdatedMs: number;
}

export interface VehiclePrepMetrics {
  coldEncounters: number;
  warmEncounters: number;
  maxColdStallMs: number;
  maxWarmStallMs: number;
  cacheHits: number;
  cacheMisses: number;
  gpuReadyCount: number;
  scheduledCount: number;
  lastPreparedUrl: string | null;
}

class AssetManager {
  private textures = new Map<string, THREE.CanvasTexture>();
  private basePbrTextures = new Map<string, THREE.Texture>();
  private pbrTextures = new Map<string, THREE.Texture>();
  private pbrSets = new Map<string, PbrTextureSet>();
  private externalRefCounts = new Map<string, number>();
  private assetStates = new Map<string, AssetLifecycleRecord>();
  private vehicleMetrics: VehiclePrepMetrics = {
    coldEncounters: 0,
    warmEncounters: 0,
    maxColdStallMs: 0,
    maxWarmStallMs: 0,
    cacheHits: 0,
    cacheMisses: 0,
    gpuReadyCount: 0,
    scheduledCount: 0,
    lastPreparedUrl: null,
  };
  private inflightLoads = new Map<string, Promise<unknown>>();
  private preloadedUrls = new Set<string>();
  private bgQueue: Array<{ key: string; priority: number; task: () => Promise<unknown> | unknown }> = [];
  private activeBgLoads = 0;
  private readonly maxConcurrentBgLoads = 3;
  private maxAnisotropy = 8;
  private textureLoader =
    typeof THREE.TextureLoader === 'function' ? new THREE.TextureLoader() : null;

  public setMaxAnisotropy(maxAnisotropy: number): void {
    this.maxAnisotropy = Math.max(1, Math.min(16, maxAnisotropy));
  }

  public retainExternalAsset(id: string): number {
    const next = (this.externalRefCounts.get(id) ?? 0) + 1;
    this.externalRefCounts.set(id, next);
    return next;
  }

  public releaseExternalAsset(id: string): number {
    const prev = this.externalRefCounts.get(id) ?? 0;
    const next = Math.max(0, prev - 1);
    if (next === 0) {
      this.externalRefCounts.delete(id);
    } else {
      this.externalRefCounts.set(id, next);
    }
    return next;
  }

  public getExternalRefCount(id: string): number {
    return this.externalRefCounts.get(id) ?? 0;
  }

  public markAssetState(
    id: string,
    state: AssetReadinessState,
    timingMs?: number
  ): AssetLifecycleRecord {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let rec = this.assetStates.get(id);
    if (!rec) {
      rec = {
        id,
        state,
        downloadDecodeMs: 0,
        cpuBuildMs: 0,
        gpuPrepMs: 0,
        cacheHits: 0,
        cacheMisses: 0,
        lastUpdatedMs: now,
      };
      this.assetStates.set(id, rec);
    }
    rec.state = state;
    rec.lastUpdatedMs = now;
    if (typeof timingMs === 'number' && Number.isFinite(timingMs)) {
      if (state === 'decoded' || state === 'downloaded') rec.downloadDecodeMs = Number(timingMs.toFixed(2));
      else if (state === 'cpu_ready') rec.cpuBuildMs = Number(timingMs.toFixed(2));
      else if (state === 'gpu_ready') rec.gpuPrepMs = Number(timingMs.toFixed(2));
    }
    if (state === 'gpu_ready') {
      this.vehicleMetrics.lastPreparedUrl = id;
    }
    this.recountVehicleStates();
    return rec;
  }

  public getAssetState(id: string): AssetReadinessState | null {
    return this.assetStates.get(id)?.state ?? null;
  }

  public isAssetGpuReady(id: string): boolean {
    const s = this.assetStates.get(id)?.state;
    return s === 'gpu_ready' || s === 'active' || s === 'cached';
  }

  public recordCacheAccess(id: string, hit: boolean): void {
    const rec = this.markAssetState(id, this.assetStates.get(id)?.state ?? 'requested');
    if (hit) {
      rec.cacheHits += 1;
      this.vehicleMetrics.cacheHits += 1;
    } else {
      rec.cacheMisses += 1;
      this.vehicleMetrics.cacheMisses += 1;
    }
  }

  public recordVehicleEncounter(id: string, wasGpuReady: boolean, stallMs: number): void {
    const ms = Number(Math.max(0, stallMs).toFixed(2));
    if (wasGpuReady) {
      this.vehicleMetrics.warmEncounters += 1;
      this.vehicleMetrics.maxWarmStallMs = Math.max(this.vehicleMetrics.maxWarmStallMs, ms);
      this.recordCacheAccess(id, true);
    } else {
      this.vehicleMetrics.coldEncounters += 1;
      this.vehicleMetrics.maxColdStallMs = Math.max(this.vehicleMetrics.maxColdStallMs, ms);
      this.recordCacheAccess(id, false);
    }
  }

  public getVehiclePrepMetrics(): VehiclePrepMetrics {
    this.recountVehicleStates();
    return { ...this.vehicleMetrics };
  }

  private recountVehicleStates(): void {
    let ready = 0;
    let scheduled = 0;
    for (const rec of this.assetStates.values()) {
      if (rec.state === 'gpu_ready' || rec.state === 'active' || rec.state === 'cached') {
        ready++;
      } else if (rec.state !== 'requested') {
        scheduled++;
      }
    }
    this.vehicleMetrics.gpuReadyCount = ready;
    this.vehicleMetrics.scheduledCount = scheduled;
  }

  /** Deduplicates concurrent identical async asset requests. */
  public deduplicateLoad<T>(key: string, loader: () => Promise<T>): Promise<T> {
    const existing = this.inflightLoads.get(key) as Promise<T> | undefined;
    if (existing) return existing;
    const promise = loader().finally(() => {
      this.inflightLoads.delete(key);
    });
    this.inflightLoads.set(key, promise);
    return promise;
  }

  /** Schedules prioritized background asset loading with bounded concurrency. */
  public enqueueBackgroundLoad(
    key: string,
    priority: number,
    task: () => Promise<unknown> | unknown
  ): void {
    if (this.preloadedUrls.has(key) || this.inflightLoads.has(key)) return;
    if (this.bgQueue.some((item) => item.key === key)) return;
    this.bgQueue.push({ key, priority, task });
    this.bgQueue.sort((a, b) => b.priority - a.priority);
    this.drainBackgroundQueue();
  }

  public markPreloaded(key: string): void {
    this.preloadedUrls.add(key);
  }

  public isPreloaded(key: string): boolean {
    return this.preloadedUrls.has(key);
  }

  /** Predictive preloading for upcoming gameplay areas/encounters. */
  public preloadUpcomingAssets(
    urls: readonly string[],
    preloadFn: (url: string) => void | Promise<unknown>,
    priority = 5
  ): void {
    for (const url of urls) {
      if (!url || this.preloadedUrls.has(url)) continue;
      this.enqueueBackgroundLoad(url, priority, () => preloadFn(url));
    }
  }

  /** Disposes unreferenced external assets when refCount === 0. */
  public disposeUnusedExternalAssets(
    trackedIds: readonly string[],
    evictFn: (id: string) => void
  ): number {
    let disposed = 0;
    for (const id of trackedIds) {
      if ((this.externalRefCounts.get(id) ?? 0) === 0) {
        evictFn(id);
        this.preloadedUrls.delete(id);
        disposed++;
      }
    }
    return disposed;
  }

  private drainBackgroundQueue(): void {
    while (this.activeBgLoads < this.maxConcurrentBgLoads && this.bgQueue.length > 0) {
      const next = this.bgQueue.shift()!;
      if (this.preloadedUrls.has(next.key)) continue;
      this.activeBgLoads++;
      Promise.resolve()
        .then(() => this.deduplicateLoad(next.key, async () => next.task()))
        .then(() => {
          this.preloadedUrls.add(next.key);
        })
        .catch(() => {
          // Non-fatal background preload failure; on-demand Suspense load will retry
        })
        .finally(() => {
          this.activeBgLoads = Math.max(0, this.activeBgLoads - 1);
          this.drainBackgroundQueue();
        });
    }
  }

  public getCacheCounts(): { canvasTextures: number; basePbrTextures: number; clonedPbrVariants: number } {
    return {
      canvasTextures: this.textures.size,
      basePbrTextures: this.basePbrTextures.size,
      clonedPbrVariants: this.pbrTextures.size,
    };
  }

  private syncTelemetry(): void {
    simulationLoop.counters.assetCache.sharedTextures =
      this.textures.size + this.basePbrTextures.size + this.pbrTextures.size;
  }

  private loadTiledPbrMap(
    url: string,
    repeatX: number,
    repeatY: number,
    isColor: boolean,
    anisotropy: number
  ): THREE.Texture | null {
    if (!this.textureLoader || typeof window === 'undefined') return null;
    const effectiveAniso = Math.min(anisotropy, this.maxAnisotropy);
    const key = `${url}_${repeatX}_${repeatY}_${effectiveAniso}`;
    const cached = this.pbrTextures.get(key);
    if (cached) return cached;

    let base = this.basePbrTextures.get(url);
    if (!base) {
      base = this.textureLoader.load(url);
      base.wrapS = THREE.RepeatWrapping;
      base.wrapT = THREE.RepeatWrapping;
      base.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      this.basePbrTextures.set(url, base);
    }

    // Clone shares the underlying GPU Texture source while allowing per-surface repeat/anisotropy
    const tex = base.clone();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = effectiveAniso;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    this.pbrTextures.set(key, tex);
    this.syncTelemetry();
    return tex;
  }

  /**
   * Loads Poly Haven 1K CC0 PBR maps (Diffuse, Normal, Roughness) with procedural fallback.
   */
  public getPbrTextureSet(
    id: 'leafy_grass' | 'asphalt_02' | 'brushed_concrete' | 'brown_mud' | 'bark_brown_02',
    repeatX: number,
    repeatY: number,
    anisotropy = 4
  ): PbrTextureSet {
    const cacheKey = `${id}_${repeatX}_${repeatY}_${anisotropy}`;
    const existing = this.pbrSets.get(cacheKey);
    if (existing) return existing;

    const base = `/assets/textures/${id}`;
    const diff = this.loadTiledPbrMap(`${base}/Diffuse.jpg`, repeatX, repeatY, true, anisotropy);
    const nor = this.loadTiledPbrMap(`${base}/nor_gl.jpg`, repeatX, repeatY, false, anisotropy);
    const rough = this.loadTiledPbrMap(`${base}/Rough.jpg`, repeatX, repeatY, false, anisotropy);

    const fallbackMap =
      id === 'asphalt_02'
        ? this.getRoadTexture()
        : id === 'brushed_concrete'
          ? this.getPlazaTexture()
          : this.getGrassTexture();

    const set: PbrTextureSet = {
      map: diff ?? fallbackMap,
      normalMap: nor,
      roughnessMap: rough,
    };
    this.pbrSets.set(cacheKey, set);
    return set;
  }

  public getRoadTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('road', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#4a4e54';
      ctx.fillRect(0, 0, w, h);
      // Subtle asphalt/concrete grain
      for (let i = 0; i < 1800; i++) {
        const x = (i * 73) % w;
        const y = (i * 137) % h;
        const v = 64 + ((i * 29) % 30);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
        ctx.fillRect(x, y, 2, 2);
      }
      // Subtle edge curbs
      ctx.fillStyle = '#777b82';
      ctx.fillRect(0, 0, 10, h);
      ctx.fillRect(w - 10, 0, 10, h);
      // Center dashed line
      ctx.fillStyle = '#d8cfc0';
      for (let y = 16; y < h; y += 64) {
        ctx.fillRect(w / 2 - 3, y, 6, 32);
      }
    }, true, 1, 12);
  }

  public getPlazaTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('plaza', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#8b8378';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#6f685e';
      ctx.lineWidth = 2;
      const step = 32;
      for (let x = 0; x <= w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }, true, 10, 6);
  }

  public getGrassTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('grass', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#4e7a3b';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2500; i++) {
        const x = (i * 53) % w;
        const y = (i * 97) % h;
        const g = 95 + ((i * 19) % 45);
        ctx.fillStyle = `rgb(${Math.floor(g * 0.6)}, ${g}, ${Math.floor(g * 0.45)})`;
        ctx.fillRect(x, y, 2, 3);
      }
    }, true, 24, 24);
  }

  public getSolarPanelTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('solar', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#182b49';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#6a8bb8';
      ctx.lineWidth = 2;
      for (let x = 0; x <= w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }, true, 3, 2);
  }

  public getInteriorTileTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('interior_tile', 256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#ddd7cb';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#c2bab0';
      ctx.lineWidth = 2;
      for (let x = 0; x <= w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }, true, 6, 3);
  }

  public getWoodTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('wood', 128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#7a4f32';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#6e452a' : '#855838';
        ctx.fillRect(0, i * 3.2, w, 1.5);
      }
    }, true, 1, 1);
  }

  public getSignTexture(
    key: string,
    title: string,
    subtitle: string,
    bgColor = '#7d2923',
    textColor = '#f7f3eb'
  ): THREE.CanvasTexture {
    return this.getOrCreateTexture(`sign_${key}`, 1024, 192, (ctx, w, h) => {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d8c8b4';
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, w - 12, h - 12);

      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 44px "Segoe UI", Arial, sans-serif';
      ctx.fillText(title, w / 2, subtitle ? h * 0.38 : h * 0.5);

      if (subtitle) {
        ctx.font = '600 26px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#e8dfd3';
        ctx.fillText(subtitle, w / 2, h * 0.72);
      }
    });
  }

  public getContactShadowTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('contact_shadow', 128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.08, w / 2, h / 2, w * 0.48);
      grad.addColorStop(0, 'rgba(8, 10, 14, 0.58)');
      grad.addColorStop(0.55, 'rgba(10, 12, 16, 0.28)');
      grad.addColorStop(1, 'rgba(10, 12, 16, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    });
  }

  public getLeafClusterTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('leaf_cluster_alpha', 512, 512, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      // Subtle inner twigs
      ctx.strokeStyle = '#3b2d22';
      ctx.lineWidth = 4;
      for (let t = 0; t < 7; t++) {
        const ang = (t / 7) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy + 40);
        ctx.lineTo(cx + Math.cos(ang) * 145, cy + Math.sin(ang) * 145);
        ctx.stroke();
      }
      // 95 crisp overlapping natural leaves around canopy cluster
      for (let i = 0; i < 95; i++) {
        const seed1 = Math.sin(i * 19.31 + 0.4) * 43758.54;
        const seed2 = Math.cos(i * 47.17 + 1.2) * 24634.63;
        const rNorm = Math.sqrt((seed1 - Math.floor(seed1)) * 0.92);
        const theta = (seed2 - Math.floor(seed2)) * Math.PI * 2;
        const lx = cx + Math.cos(theta) * rNorm * 195;
        const ly = cy + Math.sin(theta) * rNorm * 185;
        const leafLen = 28 + (i % 5) * 7;
        const leafWid = leafLen * 0.52;
        const rot = theta + ((i % 7) - 3) * 0.28;

        // Sunlit top/outer leaves brighter, inner leaves deeper shade
        const heightBias = 1 - ly / h;
        const shade = 0.65 + heightBias * 0.45 + ((i % 3) - 1) * 0.08;
        const r = Math.min(255, Math.round(72 * shade));
        const g = Math.min(255, Math.round(122 * shade));
        const b = Math.min(255, Math.round(52 * shade));

        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.beginPath();
        ctx.moveTo(-leafLen * 0.5, 0);
        ctx.quadraticCurveTo(0, -leafWid, leafLen * 0.55, 0);
        ctx.quadraticCurveTo(0, leafWid, -leafLen * 0.5, 0);
        ctx.fill();
        ctx.strokeStyle = `rgba(${Math.min(255, r + 24)},${Math.min(255, g + 28)},${b},0.65)`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-leafLen * 0.42, 0);
        ctx.lineTo(leafLen * 0.45, 0);
        ctx.stroke();
        ctx.restore();
      }
    });
  }

  public getPalmFrondTexture(): THREE.CanvasTexture {
    return this.getOrCreateTexture('palm_frond_alpha', 256, 512, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      // Central rib
      ctx.strokeStyle = '#5a7038';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(cx, h - 10);
      ctx.lineTo(cx, 18);
      ctx.stroke();

      // Feathered leaflets along both sides
      for (let i = 0; i < 26; i++) {
        const t = i / 25;
        const y = h - 36 - t * (h - 68);
        const span = Math.sin(Math.pow(t, 0.72) * Math.PI) * 112 + 12;
        const g = Math.round(98 + t * 38 + (i % 3) * 8);
        ctx.fillStyle = `rgb(56, ${g}, 42)`;
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx, y + 4);
          ctx.quadraticCurveTo(cx + dir * span * 0.6, y - 18, cx + dir * span, y + 10);
          ctx.quadraticCurveTo(cx + dir * span * 0.5, y + 8, cx, y + 10);
          ctx.fill();
        }
      }
    });
  }

  public disposeAll(): void {
    this.textures.forEach((tex) => tex.dispose());
    this.textures.clear();
    this.pbrTextures.forEach((tex) => tex.dispose());
    this.pbrTextures.clear();
    this.basePbrTextures.forEach((tex) => tex.dispose());
    this.basePbrTextures.clear();
    this.pbrSets.clear();
    this.externalRefCounts.clear();
    this.assetStates.clear();
    this.inflightLoads.clear();
    this.preloadedUrls.clear();
    this.bgQueue.length = 0;
    this.activeBgLoads = 0;
    this.syncTelemetry();
  }

  private getOrCreateTexture(
    key: string,
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    repeat = false,
    repeatX = 1,
    repeatY = 1
  ): THREE.CanvasTexture {
    const existing = this.textures.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      draw(ctx, width, height);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    if (repeat) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(repeatX, repeatY);
    }
    texture.needsUpdate = true;
    this.textures.set(key, texture);
    this.syncTelemetry();
    return texture;
  }
}

export const assetManager = new AssetManager();
