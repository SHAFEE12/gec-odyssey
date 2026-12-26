# Changelog — GEC-ODYSSEY

## v0.1.0-alpha (Phase 11A — Controlled Alpha Release Preparation)
- Added `v0.1.0-alpha` badge, independent student-created project disclaimer, provisional campus notice, licenses summary, and copyable feedback template modal on `StartScreen.tsx`.
- Added `.gitignore` and minimal `vercel.json` (`.glb` MIME type + immutable `/assets/` cache headers).
- Added [ALPHA_FEEDBACK_TEMPLATE.md](file:///d:/projects/gec-odyssey/docs/ALPHA_FEEDBACK_TEMPLATE.md) and updated `README.md`, `CHANGELOG.md`, and `ALPHA_TESTING_GUIDE.md` with Vercel deployment and alpha smoke-testing instructions.

## Phase 11 — Alpha Release Readiness
- Added dev-only F2 Performance Benchmark Runner with 30s/60s sessions, 10 controlled campus scenarios, frame-time percentiles (`p50`, `p95`, `p99`, `max`), long-task counting, stage init timings, and JSON export.
- Resolved Vite circular chunk warning between `vendor-rapier` and `vendor-r3f` by isolating `@dimforge/rapier3d-compat`.
- Added WebGL context-loss/restore recovery and tab-backgrounding auto-pause in `GameEngine.tsx`.
- Added automated performance/benchmark unit tests (`tests/performance.test.ts`).
- Published Alpha documentation (`README.md`, `CHANGELOG.md`, `docs/PERFORMANCE_REPORT.md`, `docs/ALPHA_TESTING_GUIDE.md`, `docs/REGRESSION_BACKLOG.md`).

## Phase 10A — Asset Pipeline & Release Optimization
- Implemented Vite `manualChunks` + React lazy loading in `App.tsx`, reducing initial Start Screen entry JS from `3,345.98 kB` (`1,118.32 kB` gzip) to `20.26 kB` (`6.83 kB` gzip).
- Replaced timer-based loading progress with real stage-based initialization (`engine_init`, `physics_init`, `essential_assets`, `optional_assets`, `shader_prep`, `error`) and retry recovery.
- Established `public/assets/` directory structure, `public/assets/LICENSES.md`, `docs/reference-photos/`, and `public/assets/models/test/test_prop.glb` fixture.
- Added automated graphics/weather (`tests/graphics.test.ts`) and GLB asset pipeline (`tests/assets.test.ts`) tests.

## Phases 1–9
- **Phase 9**: Procedural PBR `CampusMaterialLibrary`, animated `PondWater`, GPU `WeatherSystem` (`clear`/`cloudy`/`foggy`/`rain`), `ULTRA` preset, night lighting, instanced bushes & dustbins.
- **Phase 8**: Character Customizer UI, 12 procedural animation states, NPC visual roles.
- **Phase 7 & 7.1**: *GEC Badminton Championship*, swept shuttlecock physics, AI opponent, `F2` Dev Debug panel.
- **Phase 6 & 6.1**: Data-driven mission engine, *The First Day*, *Campus Explorer*, *Ring Road Time Trial*, XP/levels/achievements.
- **Phase 5 & 5.1**: Autonomous NPCs, A* pathfinding, simulation clock, day/night cycle, draw-call & HUD throttling optimizations.
- **Phase 4 & 4.1**: Drivable motorcycle, bicycle, and compact car with Rapier physics.
- **Phase 3 & 3.1**: Enterable Admin Block, Library, Canteen, Hostel Room G-101, doors, furniture, interior spatial loading.
- **Phase 1, 2 & 2.1**: Core campus world, Rapier physics, third-person camera, minimap, audio manager, persistent preferences.
