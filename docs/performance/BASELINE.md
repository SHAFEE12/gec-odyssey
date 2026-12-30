# GEC Odyssey — Performance Baseline

> **Measurement Integrity Notice**:
> - Runtime GPU/FPS metrics below are cited from the existing production benchmark record in [`docs/PERFORMANCE_REPORT.md`](../PERFORMANCE_REPORT.md) (`vite preview`, `1920x1080`, Medium preset, headless Chromium with `ANGLE (NVIDIA GeForce RTX 2050 Direct3D11 vs_5_0 ps_5_0, D3D11)`).
> - Unit/architecture tests and GLB asset measurements were executed directly in this audit session.
> - Scenarios not executed in a live interactive browser session during this audit (e.g., 30-minute endurance soak, multi-client live multiplayer, combat multi-opponent frame times) are explicitly marked **Not Measured in Session** with the exact limitation noted.

---

## 1. Measured Production Runtime Metrics (RTX 2050, 1920×1080, Medium)

| Scenario | Avg FPS | 1% Low FPS | P50 / P95 / P99 / Max Frame Time | Draw Calls | Triangles | JS Heap | Long Tasks |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Walking Campus Plaza (Post-Overhaul)** | `25 FPS` | `24 FPS` | `13.9 ms` / `27.9 ms` / `41.8 ms` / `10,700 ms*` | `651` | `902,895` | — | 1st-encounter shader outlier |
| **Approach & Mount Vehicles (Post-Overhaul)** | `45 FPS` | `18 FPS` | Max stall `1,117.9 ms` | `727` | `1,042,109` | `360.1 MB` | Reduced `-89%` from `10.07s` |
| **Sustained Traffic & Mount/Dismount Cycle** | `85 FPS` | `48 FPS` | `13.8 ms` / `20.7 ms` / — / `27.8 ms` | `401` | `541,000` | — | `0` |

*\*Note: `gl.debug.checkShaderErrors = import.meta.env.DEV` was subsequently applied in `src/engine/GameEngine.tsx` after V8 CPU profiling measured `23,054.7 ms` inside `getProgramInfoLog`.*

---

## 2. Targeted Automated Test Results (Executed This Session)

- `node --import tsx --test tests/performance.test.ts tests/performance_architecture.test.ts`: **Passed (2/2 files)**
  - `11` controlled benchmark scenarios validated (`BENCHMARK_SCENARIOS`).
  - `EntityPool`, `SpatialHashGrid`, `SimulationLoopCoordinator`, `VehicleTemplateCache`, `AssetManager`, `PerformanceBudgetManager`, and `public/assets/models/lod/*.glb` verified.
- `node --import tsx --test tests/audio.test.ts tests/story_combat_reliability.test.ts`: **Passed (2/2 files)**
- `npm run build` (`tsc -b && vite build`): **Passed** (`817` modules transformed, `6.53s`).

---

## 3. Gameplay Benchmark Scenario Matrix (13 Required Scenarios)

| # | Scenario | Existing Harness ID (`src/dev/benchmarkRunner.ts`) | Status |
| --- | --- | --- | --- |
| 1 | Standing idle at main gate | `main_gate` | Defined in harness; live browser run not executed in this session |
| 2 | Walking through campus | `campus_plaza` (CDP record above) | Measured in `PERFORMANCE_REPORT.md` (`25 FPS` avg / `24 FPS` 1% low) |
| 3 | Entering & exploring buildings | `admin_interior`, `first_floor_classroom` | Defined in harness; live browser run not executed in this session |
| 4 | Driving a motorcycle at high speed | `motorcycle_driving` | Defined in harness; live browser run not executed in this session |
| 5 | Driving a car at high speed | — (use `car` mount in `VehicleController`) | Not measured in session |
| 6 | Multiple vehicles appearing simultaneously | `Traffic` + `Approach & Mount` CDP record | Measured in `PERFORMANCE_REPORT.md` (`45–85 FPS`, `401–727` DC) |
| 7 | Crowded NPC environments | `npc_heavy` | Defined in harness; live browser run not executed in this session |
| 8 | Combat against multiple opponents | — (Chapter 1 3-bout gauntlet / MP) | Not measured in session |
| 9 | Story missions and cutscenes | — | Not measured in session |
| 10 | Exploring with Sana as companion | — | Not measured in session |
| 11 | Multiplayer sessions | — (`serverAvgTickMs` telemetry exists) | Not measured in session |
| 12 | Rain, fog, and nighttime gameplay | `rain_weather`, `night_environment` | Defined in harness; live browser run not executed in this session |
| 13 | Extended gameplay (30+ minutes) | — | **Not Measured in Session** (requires interactive 30-min soak) |

---

## 4. Profiling Tooling & Limitations

- **Built-in Instrumentation**: `src/engine/perfMonitor.ts` (`window.__GEC_PERF__`), `src/dev/PerfDashboard.tsx` (`F3`), `src/dev/benchmarkRunner.ts` (`F2`), and `src/engine/simulationLoop.ts` subsystem isolation flags.
- **Session Limitation**: No interactive headless Chromium WebGL soak or 30-minute endurance run was executed in this optimization branch (extended endurance testing was intentionally skipped per user request); runtime GPU numbers above are cited from `docs/PERFORMANCE_REPORT.md` and paired with direct GLB/static/build measurements (`dist/` reduced from `529.54 MB` to `192.80 MB`).
