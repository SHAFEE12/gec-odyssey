# GEC Odyssey — Engine Architecture Audit

## 1. Core Loop & Rendering Pipeline
- **Single Render/Sim Loop (`src/engine/GameEngine.tsx`, `src/engine/simulationLoop.ts`)**:
  - R3F `<Canvas>` drives `FpsSampler.useFrame`, which calls `simulationLoop.advanceFrame(delta)` and `perfMonitor.recordFrame(...)`.
  - Fixed-timestep clamping (`MAX_FRAME_DT = 0.05s`, `FIXED_PHYSICS_DT = 1/60`, `MAX_PHYSICS_SUBSTEPS = 3`) prevents physics spiral-of-death.
  - `Minimap.tsx` subscribes via `subscribeUiCanvas(..., 72ms)` rather than running a competing `requestAnimationFrame`.
  - `GameEngine.tsx` sets `gl.debug.checkShaderErrors = import.meta.env.DEV` to avoid synchronous `getProgramInfoLog` stalls in production.
- **Adaptive Budget (`src/engine/performanceBudget.ts`)**:
  - Evaluates rolling frame times every `0.5s` and scales DPR (`budget.dprScale`) and `animationIntervalScale` across `nominal`, `balanced`, `constrained`, and `recovery` tiers.

## 2. Physics (`src/physics/PhysicsWorld.tsx`, `src/vehicles/VehicleController.tsx`)
- Rapier `<Physics gravity={[0, -24, 0]} timeStep={1 / 60}>` owns world collision.
- `VehicleController` runs downward wheel raycasts **only when driven** (`hasDriver`), eliminating idle raycasts on parked vehicles.
- `TrafficWorld` maintains a bounded `EntityPool` and updates kinematic `RapierRigidBody` colliders within `PHYSICS_RADIUS_M = 65m`.

## 3. Asset & Resource Management
- **Vehicle Template Cache (`src/assets/vehicleTemplateCache.ts`)**:
  - Caches rigged templates by `kind|url`, merges static same-material meshes once per template, and uses reference-counted clones.
  - **Gap**: Merging is keyed by `material.uuid`; multi-material GLBs like `jeep_wrangler.glb` (`75` materials) and `camaro_z28.glb` (`37` materials) still emit dozens of draw calls per vehicle.
- **Avatar Pipeline (`src/character/AvatarGltfView.tsx`)**:
  - Uses `useGLTF(url)` + `SkeletonUtils.clone(gltf.scene)` per mounted NPC/player/spectator, plus `buildAvatarBoneRig`, `FacialAnimationController`, and `attachSeatedClothSupport`.
  - **Gap**: No shared avatar rig/template cache, and raw Avaturn GLBs (`model.glb`–`model (18).glb`) are `3–15 MB` each with `21–29` unmerged textures and morph targets.

## 4. NPC AI, World & Weather
- **Spatial Indexing (`src/engine/spatialHashGrid.ts`)**: `24m` cell `worldSpatialGrid` serves `TrafficWorld`, `NpcController`, `VehicleController`, and `Interactables` with zero-alloc queries.
- **Simulation Tiers (`src/engine/simulationTier.ts`)**: `NEAR`, `MEDIUM`, `DISTANT`, `CULLED` hysteresis tiers throttle distant NPC simulation (`0.25s` interval) and animation (`animationLod`).
- **Weather (`src/world/WeatherSystem.tsx`)**: CPU loop updates `Float32Array` positions for every raindrop each frame (`attr.needsUpdate = true`).
- **World Geometry (`src/world/Buildings.tsx`, `src/world/CampusProps.tsx`)**: Procedural campus buildings/props use many individual `<mesh>` nodes with `castShadow` rather than static geometry batching by material.

## 5. Audio, Combat, Story & Multiplayer
- **Audio (`src/audio/audioManager.ts`)**: Single `AudioContext`, preloaded `decodedBufferCache`, `SoundEventDeduplicator`, `10`-voice combat cap, and HRTF `PannerNode` for remote combat events.
- **Combat (`shared/combat/engine.ts`, `src/story/StoryCombatController.tsx`)**: Fixed `60 Hz` deterministic simulation (`MAX 15` steps/frame) decoupled from React state; HUD polls at `~14 Hz` (`70ms`).
- **HUD (`src/ui/HUD.tsx`)**: Subscribes via granular `React.memo` selectors (`ClockReadout`, `MissionLine`, `TimeTrialHud`).
- **Multiplayer (`src/multiplayer/multiplayerManager.ts`)**: Rate-limited client send (`CLIENT_SEND_HZ`) and server snapshot interpolation buffers (`npcSyncBuffer`).
