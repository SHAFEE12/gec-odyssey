# GEC Odyssey — Zero-Quality-Loss Optimization Roadmap

> **Core Rule**: Same game, same graphics, same features, same gameplay quality — less unnecessary computation.
> **Lossless Policy**: Do **not** use lossy Draco quantization, texture downscaling, polygon reduction, or lossy texture recompression on verified assets.

---

## Completed — Phase 2 (Lossless Asset Pipeline & GPU Resource Lifecycle)

1. **Lossless Avatar & Vehicle GLB Optimization (`scripts/optimize-assets-lossless.mjs`)**:
   - Processed all 19 Avaturn GLBs + `ducati_xdiavel_s.glb`, `lod/huffy_del_lusso.glb`, and `lod/jeep_wrangler.glb` into `public/assets/models/opt/` using `dedup()`, bit-exact lossless PNG re-encoding, and `EXT_meshopt_compression` (`FILTER` mode, zero quantization).
   - Reduced payload from `212.10 MB` to `137.54 MB` (`-35.2%`) with verified decoded equivalence.
2. **Centralized Asset Lifecycle & GPU Warm-Up (`assetManager.ts`, `vehicleTemplateCache.ts`, `GameEngine.tsx`)**:
   - Added request deduplication, concurrency-limited background preloading, ref-counted disposal, identical immutable material key merging, and `gl.compileAsync` shader warm-up.

---

## Completed — Phase 3 (Rendering & CPU Loop Optimization)

3. **GPU Vertex-Shader Rain (`src/world/WeatherSystem.tsx`)**:
   - Replaced per-frame CPU `Float32Array` loop and `attr.needsUpdate = true` uploads with `PointsMaterial.onBeforeCompile` `uFallOffset` modulo wrapping (`[0, 18)`).
4. **Spatially Partitioned Static Geometry Batching (`src/world/Buildings.tsx`, `src/world/TerrainAndRoads.tsx`, `src/world/StaticBatch.tsx`)**:
   - Merged static campus building wings/trims/plinths/belts/solar panels per spatial complex and perimeter walls while preserving 1:1 Rapier colliders and interiors.
   - Instanced pond shoreline boulders, lily pads/flowers, ghat bollards, and merged plaza parking markings.
5. **CPU Hot-Path Cleanup (`src/character/AvatarGltfView.tsx`)**:
   - Replaced per-frame `getWorldPosition()` ancestor matrix traversals and `Math.sqrt` distance checks with cached `matrixWorld.elements` reads and `distanceToSquared`.

---

## Completed — Phase 4 & Phase 5 (First-Encounter Vehicle Prep & Production Deployment)

6. **GPU-Ready Asset Lifecycle & Predictive Vehicle Prep (`assetManager.ts`, `vehicleTemplateCache.ts`, `gltfLoaderConfig.ts`, `TrafficWorld.tsx`, `VehicleController.tsx`, `GameEngine.tsx`)**:
   - Implemented `AssetReadinessState` (`requested` → `downloaded` → `decoded` → `cpu_ready` → `gpu_scheduled` → `gpu_ready` → `active` → `cached`), `VehiclePrepMetrics` (`window.__GEC_PERF__.vehiclePrep`), velocity-aware predictive preparation horizons, and frame-budgeted preparation with `deferredFrames` anti-starvation and generation-guarded `compileAsync`.
7. **Production Deployment Deduplication (`vite.config.ts`)**:
   - Excluded superseded raw GLB duplicates and duplicate audio from `dist/` while preserving all original source files in `public/` (`dist/` reduced from `529.54 MB` to `192.80 MB`, `-63.6%`).

---

## Pending Local Validation (Deferred by Request)

8. **Live Windows Browser Benchmark & 30-Minute Endurance Soak**:
   - Extended 30-minute endurance testing was intentionally skipped per user request; run `node scripts/benchmark-browser.mjs` locally against `npm run preview` on Windows to capture live `window.__GEC_PERF__` FPS and cold-vs-warm stall metrics.
