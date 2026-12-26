# GEC-ODYSSEY — Performance Report (Alpha)

> **Measurement Notice**: Automated build/bundle metrics below were directly measured via Vite 6.4.6. Live browser FPS, 1% low FPS, draw calls, and GPU memory on target hardware (RTX 2050 4 GB / 12 GB RAM) are marked `NOT TESTED` until executed locally using the F2 Benchmark Runner.

## 1. Production Bundle & Code-Splitting Analysis

| Metric | Monolithic Baseline | Phase 11 Split Build | Notes |
| --- | --- | --- | --- |
| Initial Entry JS (`index`) | `3,345.98 kB` (`1,118.32 kB` gzip) | `20.26 kB` (`6.83 kB` gzip) | Start Screen renders without downloading 3D/Physics |
| `vendor-react` | Included in `index` | `7.53 kB` (`3.06 kB` gzip) | Shared React + Zustand runtime |
| `GameEngine` (lazy) | Included in `index` |Loaded on Enter Campus | World, interiors, vehicles, NPCs, sports |
| `vendor-r3f` (lazy) | Included in `index` | Loaded on Enter Campus | `@react-three/fiber`, `@react-three/drei`, `@react-three/rapier` |
| `vendor-three` (lazy) | Included in `index` | Loaded on Enter Campus | Three.js core |
| `vendor-rapier` (lazy) | Included in `index` | Loaded on Enter Campus | `@dimforge/rapier3d-compat` WASM/JS physics |
| Circular Chunk Warnings | `1` (`vendor-rapier <-> vendor-r3f`) | `0` | Resolved in Phase 11 |
| Dev/Benchmark Symbols in `dist/` | `0` | `0` | Stripped via `import.meta.env.DEV` |

## 2. Controlled Benchmark Scenarios (F2 Dev Panel)
Live hardware measurements are `NOT TESTED` in headless CI. Use the **F2 → Benchmark (Dev Only)** panel in `npm run dev` to run 30s or 60s captures and export JSON for each scenario:
1. `main_gate` — Main Gate (09:00, Clear)
2. `campus_plaza` — Campus Plaza (13:00, Clear)
3. `admin_interior` — Admin Block Interior GF (11:00, Clear)
4. `first_floor_classroom` — First-Floor Classroom / Landing (11:00, Clear)
5. `pond_vegetation` — Pond & Vegetation (15:00, Clear)
6. `motorcycle_driving` — Motorcycle Parking / Road (14:00, Clear)
7. `npc_heavy` — NPC-Heavy Courtyard (10:00, Clear)
8. `badminton_match` — Badminton Court (16:00, Clear)
9. `night_environment` — Night Environment (22:00, Clear)
10. `rain_weather` — Rain Weather (14:00, Rain)
