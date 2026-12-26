# GEC-ODYSSEY Asset Licenses & Sources

All currently bundled visual, material, and audio assets are **procedurally generated** at runtime in TypeScript/Three.js/Web Audio API, or use minimal test geometry.

## Directory Structure (`public/assets/`)

- `models/buildings/` — Exterior building GLB/GLTF models (mapped via `CAMPUS_ASSET_REGISTRY`)
- `models/interiors/` — Interior room/wing GLB/GLTF models
- `models/characters/` — Player and NPC character GLB/GLTF models
- `models/vehicles/` — Motorcycle, bicycle, and car GLB/GLTF models
- `models/furniture/` — Desks, chairs, whiteboards, workstations, noticeboards
- `models/vegetation/` — Trees, bushes, planters
- `models/test/` — Lightweight local GLB test fixtures (e.g. `test_prop.glb`)
- `textures/` — Compressed PBR textures (albedo, normal, roughness; max 1024x1024 / 2048x2048 hero)
- `audio/` — Optional external SFX/ambience clips (CC0 / properly licensed)

## External Asset Log

| Asset Path | Source | License | Author / Notes |
| --- | --- | --- | --- |
| `models/test/test_prop.glb` | Locally generated minimal glTF 2.0 triangle fixture | MIT / Project-owned | Used for GLB pipeline verification |

> **Policy**: Every external GLB, texture, or audio file added to `public/assets/` must be recorded in the table above with its exact source URL and license (e.g., CC0, CC-BY-4.0, MIT) before shipping.
