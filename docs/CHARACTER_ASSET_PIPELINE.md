# GEC-ODYSSEY — Character Asset Pipeline (Phase 11E)

GEC-ODYSSEY uses a **procedural-first with optional rigged GLB replacement** architecture. Compatible rigged GLB character models can be plugged into `CAMPUS_ASSET_REGISTRY` without modifying gameplay, physics, or UI code.

> **Current Status**: No external rigged character GLBs are bundled in `v0.1.0-alpha`. Procedural articulated `StylizedCharacterMesh` rigs remain the active default until verified, appropriately licensed models are supplied.

## 1. Supported GLB Structure
- Format: **glTF 2.0 Binary (`.glb`)** stored under `public/assets/models/characters/`.
- Must contain a valid `THREE.SkinnedMesh` with a `THREE.Skeleton` (at least 1 bone) for `ModelWithFallback` to attach `SkeletalAnimationController` (`THREE.AnimationMixer`).
- Unrigged/static GLBs still render cleanly via standard cloning; missing or corrupted files silently fall back to `StylizedCharacterMesh`.

## 2. Scale, Orientation & Physics Alignment
- Height: **1.70 m – 1.78 m** (matches Rapier `CapsuleCollider` `[0.48, 0.34]`).
- Orientation: **`+Z` forward**, **`+Y` up**, feet resting at **`Y = 0`** in model local space.
- Root motion: **Disabled** — horizontal and vertical movement are owned strictly by Rapier (`PlayerController`) or waypoint steering (`NpcController`). Export locomotion clips *in place*.

## 3. Animation Clip Naming & Mapping
[skeletalAnimationAdapter.ts](file:///d:/projects/gec-odyssey/src/character/skeletalAnimationAdapter.ts) maps clips case-insensitively (exact match first, then substring match for prefixed exports like `Armature|Walk`, plus optional per-asset `clipOverrides`):

| Logical State | Accepted Default Aliases | Fallback Chain if Missing |
| --- | --- | --- |
| `idle` | `idle`, `standing`, `stand`, `breathe`, `idle_01` | *(procedural fallback if none)* |
| `walk` | `walk`, `walking`, `locomotion_walk`, `walk_forward` | `idle` |
| `run` | `run`, `running`, `jog`, `jogging` | `walk` → `idle` |
| `sprint` | `sprint`, `sprinting`, `fast_run`, `dash` | `run` → `walk` → `idle` |
| `jump` | `jump`, `jumping`, `air`, `fall`, `jump_loop` | `idle` |
| `land` | `land`, `landing`, `jump_land` | `idle` |
| `sit` | `sit`, `sitting`, `seated` | `idle` |
| `ride_moto` | `ride_moto`, `motorcycle`, `moto_ride`, `ride_motorcycle` | `sit` → `idle` |
| `ride_bike` | `ride_bike`, `bicycle`, `cycling`, `pedal`, `ride_cycle` | `ride_moto` → `sit` → `idle` |
| `drive_car` | `drive_car`, `driving`, `car_drive`, `drive` | `sit` → `idle` |
| `badminton_idle` | `badminton_idle`, `sport_idle`, `ready_stance` | `idle` |
| `badminton_swing` | `badminton_swing`, `swing`, `racket_swing`, `smash`, `hit` | `badminton_idle` → `idle` |

## 4. Attachment Points & Clothing Compatibility
- Right-hand attachment for badminton racket (recommended bone: `RightHand` / `mixamorigRightHand`).
- Back attachment for backpacks (`Spine2` / `UpperChest`).
- Head/hat slot for security cap and glasses (`Head`).
- Procedural color customization (`CharacterCustomizer`) currently applies to `StylizedCharacterMesh`; custom GLBs should use separate material slots (`Skin`, `Hair`, `Top`, `Bottom`, `Shoes`) if runtime recoloring is desired later.

## 5. Budgets, LOD & Licensing (RTX 2050 4 GB Target)
- **Triangles**: `<= 8,000` (Player), `<= 4,500` (NPCs).
- **Textures**: `<= 1024×1024` PBR atlas (albedo + roughness/normal optional) per character.
- **Bones**: `<= 55` bones per rig (avoid unused finger/face bones for campus NPCs).
- **LOD / Cloning**: `ModelWithFallback` uses `SkeletonUtils.clone` for rigged meshes, disposes `AnimationMixer` actions/cache cleanly on unmount, and `NpcController` throttles animation updates past `36m` and hides meshes past `72m`.
- **Licensing**: Only bundle models with explicit permissive licenses (CC0, CC-BY with attribution, MIT, or student-authored original rigs). Record all sources in [public/assets/LICENSES.md](file:///d:/projects/gec-odyssey/public/assets/LICENSES.md).
