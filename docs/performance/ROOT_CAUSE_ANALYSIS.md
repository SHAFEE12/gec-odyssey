# GEC Odyssey — Root Cause Analysis

## Critical / High Priority Issues

### RC-1: Unoptimized Character Avatar GLBs (`model.glb` – `model (18).glb`)
- **Affected Files**: `public/assets/models/model*.glb`, `src/npc/npcAvatarSelection.ts`, `src/character/AvatarGltfView.tsx`
- **Supporting Evidence**: Direct `@gltf-transform/core` inspection measured `model.glb` at `12,232 KB` (`20,169` tris, `21` textures, `2,475 KB` tex), `model (1).glb` at `13,951 KB` (`29,543` tris, `29` textures, `3,782 KB` tex), and `model (10).glb` at `5,017 KB` (`32,186` tris, `13` textures, `2,826 KB` tex). Total across 19 files exceeds `~200 MB`.
- **Root Cause**: Uncompressed morph-target/vertex buffers and `13–29` mixed JPEG/PNG textures per avatar without Meshopt/Draco compression or WebP/KTX2 texture compression.
- **Severity**: **High**
- **Impact**: Main-thread download/decode/GPU-upload spikes and high VRAM/JS heap usage when new NPCs or story characters enter view.
- **Proposed Solution**: Lossless/visually-identical offline pipeline (`@gltf-transform` WebP texture conversion + Meshopt vertex/morph quantization + deduplication) preserving all morph targets, skeletons, and bone names.
- **Expected Improvement**: `60–75%` smaller GLB payloads and faster GPU texture upload.
- **Quality Risk**: Over-aggressive quantization can distort facial morphs; verify `facial_and_avatars.test.ts` and visual inspection.

### RC-2: Residual Vehicle Asset & Material Bloat (`lod/huffy_del_lusso.glb`, `lod/jeep_wrangler.glb`, `ducati_xdiavel_s.glb`)
- **Affected Files**: `public/assets/models/lod/huffy_del_lusso.glb`, `public/assets/models/lod/jeep_wrangler.glb`, `public/assets/models/ducati_xdiavel_s.glb`, `src/assets/campusAssetRegistry.ts`
- **Supporting Evidence**: Direct GLB inspection:
  - `lod/huffy_del_lusso.glb`: `15,961 KB`, `437` meshes, `183,948` tris, `15` **`image/png`** textures (`10,458 KB`).
  - `lod/jeep_wrangler.glb`: `6,075 KB`, `90` meshes, `64,150` tris, **`75` materials**, **`86` textures**.
  - `ducati_xdiavel_s.glb`: `3,593 KB`, `24` meshes, `31,951` tris, `6` `image/png` textures (`1,741 KB`), **no `optimizedUrl`**.
- **Root Cause**: `huffy_del_lusso` textures remain uncompressed PNG (`10.5 MB`); `jeep_wrangler` has `75` distinct materials (preventing `vehicleTemplateCache` from merging them); `ducati_xdiavel_s` was omitted from `scripts/generate_vehicle_lods.mjs`.
- **Severity**: **High**
- **Impact**: High draw calls (`75+` on Jeep) and `10.5 MB` PNG decode/VRAM per Huffy bicycle.
- **Proposed Solution**: Convert Huffy & Ducati PNGs to WebP, generate `lod/ducati_xdiavel_s.glb`, and consolidate identical/near-identical Jeep static materials in offline LOD script.
- **Quality Risk**: Material consolidation must preserve emissive brake/reverse lights and wheel pivots.

### RC-3: First-Encounter Shader Compilation & GPU Upload Stalls
- **Affected Files**: `src/engine/GameEngine.tsx` (`SceneLifecycleSignal`), `src/character/AvatarGltfView.tsx`, `src/vehicles/VehicleController.tsx`
- **Supporting Evidence**: `docs/PERFORMANCE_REPORT.md` measured `1,117.9 ms` max frame stall on vehicle approach (down from `10,075 ms` after disabling `checkShaderErrors` in prod).
- **Root Cause**: On-demand `<Suspense>` mounting defers shader program linking and texture GPU upload until the exact frame an entity enters range.
- **Severity**: **High**
- **Impact**: Noticeable hitch (`>100 ms`) when approaching a new vehicle type or NPC for the first time.
- **Proposed Solution**: Staggered background pre-warming (`requestIdleCallback` / 1-asset-per-frame warm queue during loading or idle) + `renderer.compileAsync` where supported.
- **Quality Risk**: None; identical shaders and textures.

## Medium & Low Priority Issues

### RC-4: CPU Rain Particle Buffer Upload (`src/world/WeatherSystem.tsx`)
- **Severity**: **Medium**
- **Root Cause**: `useFrame` iterates all rain particles on CPU and sets `attr.needsUpdate = true` every frame during rain.
- **Proposed Solution**: Move vertical fall wrap (`mod(y - uTime * 20.0, 18.0)`) into a custom `ShaderMaterial` / `onBeforeCompile` vertex shader so GPU handles animation with zero CPU loop or buffer upload.

### RC-5: Unbatched Static Campus Architecture Draw Calls (`src/world/Buildings.tsx`, `src/world/CampusProps.tsx`)
- **Severity**: **Medium**
- **Root Cause**: Procedural buildings and props render as many separate `<mesh>` components (`401–651` draw calls baseline).
- **Proposed Solution**: Merge static same-material building/prop geometries once at mount (or use `InstancedMesh` for repeated pillars/benches/lamps).

### RC-6: Per-Frame `getWorldPosition` in `AvatarGltfView.tsx`
- **Severity**: **Low**
- **Root Cause**: `AvatarGltfInner.useFrame` calls `cloned.getWorldPosition(worldPosition.current)` every frame even when `animationLod` throttles updates.
- **Proposed Solution**: Check `lodElapsed.current` against minimum interval before computing world position distance.
