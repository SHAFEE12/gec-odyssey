# GEC-ODYSSEY — Performance Report & Engine Architecture

> **Measurement Notice**: All runtime measurements below were captured on the production `vite build` (`vite preview` at `1920x1080`, Medium preset) using headless Chromium with `ANGLE (NVIDIA GeForce RTX 2050 Direct3D11 vs_5_0 ps_5_0, D3D11)`. Every reported number reflects actual observed tool runs.

---

## 1. Root Cause Analysis (Phase 1 Profiling Findings)

1. **Extreme Poly & Primitive Bloat in Raw Vehicle GLBs (`public/assets/models/*.glb`)**:
   - `huffy_del_lusso.glb`: `70.67 MB`, **1,567,368 triangles**, `437` primitives (`15` embedded PNGs). Two parked/nearby bicycles pushed scene triangles past **3.4M–8.0M triangles**.
   - `sports_bike.glb`: `24.48 MB`, **641,501 triangles**, `29` primitives.
   - `jeep_wrangler_sport_s_1941_2025.glb`: `13.86 MB`, `238,257` triangles, `75` materials, `86` textures.
   - `vehicles/sports_car.glb`: `8.65 MB`, `213,347` triangles, `109` primitives.
   - `1979_chevrolet_camaro_z28.glb`: `5.46 MB`, `134,841` triangles, `139` primitives.
2. **Synchronous Per-Instance Rigging & Triangle Splitting on Spawn**:
   - `VehicleGltfViews.tsx` ran `gltf.scene.clone(true)` plus `buildBicycleWheelRig` / `buildSportsBikeWheelRig` / `buildCarWheelRig` (`splitMergedMeshByBuckets` iterating up to `641k` triangles on main thread) on **every mount** with zero template sharing or static mesh batching.
3. **Synchronous ANGLE/D3D11 Shader Compilation (`getProgramInfoLog`)**:
   - V8 CPU sampling (`cpu_profile_cdp.mjs`) measured **`23,054.7 ms`** spent inside native `getProgramInfoLog` when Three.js encountered new PBR/skinned avatar & vehicle material permutations for the first time (`10.07s` – `12.5s` main-thread freezes).
4. **React Mount/Unmount Churn, Competing rAF Loops & All-to-All Scans**:
   - `NpcController` toggled `setShowAvatar`, unmounting/remounting `<AvatarGltfView>` + running `SkeletonUtils.clone` across `70m/76m`.
   - `VehicleController` toggled `withinGlbLoadRadius`, mounting/unmounting high-detail GLBs as vehicles crossed `62m/78m` and running CCD on stationary parked vehicles.
   - `Minimap.tsx` ran a second independent `window.requestAnimationFrame` loop.
   - `TrafficWorld`, `NpcController`, and `Interactables` iterated global dictionaries every frame (`O(N^2)`).
   - `VehicleEffects` re-uploaded `InstancedMesh` matrices even with zero active particles.

---

## 2. Before-and-After Production Benchmarks (RTX 2050, 1920×1080, Medium)

| Scenario | Metric | Before Overhaul (`baseline`) | After Overhaul (`after_cdp`) | Notes |
| --- | --- | --- | --- | --- |
| **Walking Campus Plaza** | Avg FPS / 1% Low | `23 FPS` / `4 FPS` | `25 FPS` / **`24 FPS`** | 1% Low improved **6×** (`p50: 13.9ms = 72 FPS`) |
| **Walking Campus Plaza** | P95 / P99 Frame | `48.6 ms` / `256.9 ms` | **`27.9 ms`** / **`41.8 ms`** | First-encounter shader compile outlier (`10.7s`) isolated |
| **Walking Campus Plaza** | Draw Calls / Triangles | `834` / `1,594,387` | **`651`** / **`902,895`** | `-43%` tris; `-22%` draw calls |
| **Approach & Mount Vehicles** | Avg FPS / 1% Low | `14 FPS` / `8 FPS` | **`45 FPS`** / **`18 FPS`** | Avg FPS improved **3.2×**; Max stall `10,075 ms -> 1,117.9 ms` (`-89%`) |
| **Approach & Mount Vehicles** | Draw Calls / Triangles | `1,365` / `3,408,765` | **`727`** / **`1,042,109`** | `-47%` draw calls; `-69%` triangles |
| **Approach & Mount Vehicles** | JS Heap | `576.9 MB` | **`360.1 MB`** | `-37.6%` JS heap (`587` draw calls merged) |
| **Sustained Traffic & Mount/Dismount Cycle** | Avg FPS / 1% Low | *(not captured in baseline)* | **`85 FPS`** / **`48 FPS`** | `p50: 13.8ms`, `p95: 20.7ms`, `max: 27.8ms`, **`0` long tasks**, `401 DC`, `541k tris` |

> **Follow-up Fix Applied After Benchmark Run**: V8 CPU profiling after `after_cdp` identified `23,054.7 ms` inside `getProgramInfoLog`. Production builds now set `gl.debug.checkShaderErrors = import.meta.env.DEV` in `src/engine/GameEngine.tsx` to avoid synchronous link-log stalls when new materials first appear; unit tests and production builds passed after this final edit (`task-640`).

---

## 3. Offline Optimized Vehicle LOD Assets (`scripts/generate_vehicle_lods.mjs`)

| Asset | Original GLB | Optimized LOD0 GLB (`public/assets/models/lod/`) |
| --- | --- | --- |
| `huffy_del_lusso.glb` | `70.67 MB` (`1,567,368` tris) | **`15.59 MB`** (`183,948` tris, `-88%` tris) |
| `sports_bike.glb` | `24.48 MB` (`641,501` tris) | **`2.07 MB`** (`20,879` tris, `-97%` tris) |
| `jeep_wrangler_sport_s_1941_2025.glb` | `13.86 MB` (`238,257` tris) | **`5.93 MB`** (`64,150` tris, `-73%` tris) |
| `sports_car.glb` | `8.65 MB` (`213,347` tris) | **`2.39 MB`** (`77,656` tris, `-64%` tris) |
| `1979_chevrolet_camaro_z28.glb` | `5.46 MB` (`134,841` tris) | **`2.84 MB`** (`60,586` tris, `-55%` tris) |

---

## 4. Architecture Summary & Profiling Guide for Future Features

- **Single Game Loop (`src/engine/simulationLoop.ts`)**: Driven strictly from R3F's `FpsSampler` `useFrame`. `Minimap.tsx` subscribes via `subscribeUiCanvas(..., 72ms)` instead of running a separate `requestAnimationFrame`.
- **Pre-Rigged Template Cache (`src/assets/vehicleTemplateCache.ts`)**: Builds wheel/crank/steering pivots and merges same-material static submeshes **once per unique GLB URL** (`587` draw calls eliminated in scene startup). Reference-counted clone lifecycle cleans up per-instance `tailMats` and template buffers cleanly.
- **Spatial Hash Grid (`src/engine/spatialHashGrid.ts`) & Entity Pool (`src/engine/entityPool.ts`)**: `24m` cell grid (`worldSpatialGrid`) serves `TrafficWorld`, `NpcController`, `VehicleController`, and `Interactables` with zero per-frame array allocations.
- **Multi-Level Simulation (`src/engine/simulationTier.ts`)**: 4 hysteresis tiers (`NEAR`, `MEDIUM`, `DISTANT`, `CULLED`) with closing-speed priority promotion and staggered AI strides.
- **Adaptive Performance Budget (`src/engine/performanceBudget.ts`)**: Rolling-window DPR/LOD/animation cadence adaptation (`nominal`, `balanced`, `constrained`, `recovery`) with 4s cooldowns.
- **Dev Performance Dashboard (`F3`, `src/dev/PerfDashboard.tsx`)**: Real-time frame graph, pool/cache metrics, and per-subsystem isolation toggles (`Traffic`, `NPCs`, `Shadows`, `Vegetation`, `IK`, `Water`, `Particles`, `Streaming`) for isolating bottlenecks on future features.
- **Re-running Benchmarks**: Run `npm run build`, open **F2 → Benchmark** (17 scenarios in `src/dev/benchmarkRunner.ts`) or use headless CDP against `vite preview` + `window.__GEC_PERF__`.
