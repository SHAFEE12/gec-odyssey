/**
 * High-frequency 2D Spatial Hash Grid (XZ plane) for O(1) local neighbor queries.
 * Eliminates all-to-all (O(N^2)) world scans for Traffic AI, NPC awareness,
 * interactable detection, world streaming, and spatial audio activation.
 * Uses pre-allocated entry slots and numeric cell keys for minimal GC pressure.
 */

export type SpatialKind = 'vehicle' | 'traffic' | 'npc' | 'interactable' | 'chunk';

export interface SpatialEntry {
  id: string;
  kind: SpatialKind;
  x: number;
  y: number;
  z: number;
  radius: number;
  data?: unknown;
}

export class SpatialHashGrid {
  private readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly cells = new Map<number, SpatialEntry[]>();
  private readonly entriesByKey = new Map<string, { entry: SpatialEntry; cellHash: number }>();
  private readonly cellPool: SpatialEntry[][] = [];

  constructor(cellSizeMeters = 24) {
    this.cellSize = Math.max(4, cellSizeMeters);
    this.invCellSize = 1 / this.cellSize;
  }

  private hashCell(cx: number, cz: number): number {
    // Bijection-safe signed 16-bit packing for +/- 32,768 cells (~ +/- 780 km world)
    return ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
  }

  private getCellCoord(v: number): number {
    return Math.floor(v * this.invCellSize);
  }

  private allocCell(): SpatialEntry[] {
    return this.cellPool.pop() ?? [];
  }

  private freeCell(arr: SpatialEntry[]): void {
    arr.length = 0;
    if (this.cellPool.length < 256) {
      this.cellPool.push(arr);
    }
  }

  public upsert(
    id: string,
    kind: SpatialKind,
    x: number,
    y: number,
    z: number,
    radius = 0,
    data?: unknown
  ): void {
    const mapKey = `${kind}:${id}`;
    const cx = this.getCellCoord(x);
    const cz = this.getCellCoord(z);
    const cellHash = this.hashCell(cx, cz);

    const existing = this.entriesByKey.get(mapKey);
    if (existing) {
      existing.entry.x = x;
      existing.entry.y = y;
      existing.entry.z = z;
      existing.entry.radius = radius;
      if (data !== undefined) existing.entry.data = data;

      if (existing.cellHash === cellHash) return;

      const oldBucket = this.cells.get(existing.cellHash);
      if (oldBucket) {
        const idx = oldBucket.indexOf(existing.entry);
        if (idx >= 0) {
          oldBucket[idx] = oldBucket[oldBucket.length - 1];
          oldBucket.pop();
        }
        if (oldBucket.length === 0) {
          this.cells.delete(existing.cellHash);
          this.freeCell(oldBucket);
        }
      }

      let newBucket = this.cells.get(cellHash);
      if (!newBucket) {
        newBucket = this.allocCell();
        this.cells.set(cellHash, newBucket);
      }
      newBucket.push(existing.entry);
      existing.cellHash = cellHash;
      return;
    }

    const entry: SpatialEntry = { id, kind, x, y, z, radius, data };
    let bucket = this.cells.get(cellHash);
    if (!bucket) {
      bucket = this.allocCell();
      this.cells.set(cellHash, bucket);
    }
    bucket.push(entry);
    this.entriesByKey.set(mapKey, { entry, cellHash });
  }

  public remove(id: string, kind: SpatialKind): void {
    const mapKey = `${kind}:${id}`;
    const existing = this.entriesByKey.get(mapKey);
    if (!existing) return;
    this.entriesByKey.delete(mapKey);

    const bucket = this.cells.get(existing.cellHash);
    if (bucket) {
      const idx = bucket.indexOf(existing.entry);
      if (idx >= 0) {
        bucket[idx] = bucket[bucket.length - 1];
        bucket.pop();
      }
      if (bucket.length === 0) {
        this.cells.delete(existing.cellHash);
        this.freeCell(bucket);
      }
    }
  }

  /**
   * Appends all entries within `radiusMeters` on the XZ plane into caller-owned `out` array
   * (zero heap allocations during hot frames).
   */
  public queryRadiusInto(
    qx: number,
    qz: number,
    radiusMeters: number,
    out: SpatialEntry[],
    filterKind?: SpatialKind
  ): SpatialEntry[] {
    out.length = 0;
    const minCx = this.getCellCoord(qx - radiusMeters);
    const maxCx = this.getCellCoord(qx + radiusMeters);
    const minCz = this.getCellCoord(qz - radiusMeters);
    const maxCz = this.getCellCoord(qz + radiusMeters);
    const rSqBase = radiusMeters;

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.cells.get(this.hashCell(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (filterKind && item.kind !== filterKind) continue;
          const dx = item.x - qx;
          const dz = item.z - qz;
          const limit = rSqBase + item.radius;
          if (dx * dx + dz * dz <= limit * limit) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  public get size(): number {
    return this.entriesByKey.size;
  }

  public get cellCount(): number {
    return this.cells.size;
  }

  public clear(): void {
    for (const bucket of this.cells.values()) {
      this.freeCell(bucket);
    }
    this.cells.clear();
    this.entriesByKey.clear();
  }
}

/** Shared singleton spatial grid across campus + external world entities */
export const worldSpatialGrid = new SpatialHashGrid(24);
