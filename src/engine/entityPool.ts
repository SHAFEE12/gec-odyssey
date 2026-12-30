/**
 * Generic bounded object pool for zero-churn entity recycling (vehicles, NPCs, particles, audio emitters).
 * Avoids runtime allocation & React tree mount/unmount spikes by keeping pre-allocated slots active in-place
 * and cleanly resetting entity state on release.
 */

export interface EntityPoolHooks<T> {
  create: (slotIndex: number) => T;
  reset: (item: T) => void;
  onAcquire?: (item: T) => void;
  dispose?: (item: T) => void;
}

export interface EntityPoolMetrics {
  name: string;
  capacity: number;
  active: number;
  idle: number;
  peakActive: number;
  acquires: number;
  releases: number;
  reuses: number;
}

export class EntityPool<T> {
  private readonly name: string;
  private readonly maxCapacity: number;
  private readonly hooks: EntityPoolHooks<T>;
  private readonly allItems: T[] = [];
  private readonly freeList: T[] = [];
  private readonly activeSet = new Set<T>();
  private peakActive = 0;
  private acquires = 0;
  private releases = 0;
  private reuses = 0;

  constructor(name: string, maxCapacity: number, hooks: EntityPoolHooks<T>, prewarmCount = 0) {
    this.name = name;
    this.maxCapacity = Math.max(1, maxCapacity);
    this.hooks = hooks;
    const warm = Math.min(this.maxCapacity, Math.max(0, prewarmCount));
    for (let i = 0; i < warm; i++) {
      const item = this.hooks.create(this.allItems.length);
      this.hooks.reset(item);
      this.allItems.push(item);
      this.freeList.push(item);
    }
  }

  public acquire(): T | null {
    let item: T;
    if (this.freeList.length > 0) {
      item = this.freeList.pop()!;
      this.reuses++;
    } else if (this.allItems.length < this.maxCapacity) {
      item = this.hooks.create(this.allItems.length);
      this.allItems.push(item);
    } else {
      return null;
    }

    this.activeSet.add(item);
    this.acquires++;
    if (this.activeSet.size > this.peakActive) {
      this.peakActive = this.activeSet.size;
    }
    this.hooks.onAcquire?.(item);
    return item;
  }

  public release(item: T): boolean {
    if (!this.activeSet.delete(item)) return false;
    this.hooks.reset(item);
    this.freeList.push(item);
    this.releases++;
    return true;
  }

  public releaseAll(): void {
    if (this.activeSet.size === 0) return;
    for (const item of this.activeSet) {
      this.hooks.reset(item);
      this.freeList.push(item);
      this.releases++;
    }
    this.activeSet.clear();
  }

  public forEachActive(fn: (item: T) => void): void {
    for (const item of this.activeSet) {
      fn(item);
    }
  }

  public get activeCount(): number {
    return this.activeSet.size;
  }

  public get idleCount(): number {
    return this.freeList.length;
  }

  public get capacity(): number {
    return this.maxCapacity;
  }

  public getMetrics(): EntityPoolMetrics {
    return {
      name: this.name,
      capacity: this.maxCapacity,
      active: this.activeSet.size,
      idle: this.freeList.length,
      peakActive: this.peakActive,
      acquires: this.acquires,
      releases: this.releases,
      reuses: this.reuses,
    };
  }

  public disposeAll(): void {
    this.activeSet.clear();
    this.freeList.length = 0;
    if (this.hooks.dispose) {
      for (const item of this.allItems) {
        this.hooks.dispose(item);
      }
    }
    this.allItems.length = 0;
  }
}
