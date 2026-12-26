# GEC-ODYSSEY — Real Campus Asset Integration Guide

This guide explains how to replace provisional procedural buildings, classrooms, doors, and furniture with accurate, photograph-based **GLB/GLTF** 3D models without breaking physics, camera collision, interactions, floor tracking, or the minimap.

> **Current Status**: Exterior campus layout and main facade colors are guided by the supplied GEC Sheikhpura aerial and ground photographs. Interior room layouts (Administrative Block, Classrooms, Computer Labs, Library, Canteen, Hostel Room) are **provisional approximations** until interior photographs and measurements are provided.

---

## 1. Photographing College Buildings & Interiors

- **Exteriors**: Shoot straight-on elevations (North, South, East, West) at eye level, plus 45° corners and rooftop/aerial shots if permitted. Avoid harsh midday shadows or overcast backlighting so textures stay neutral.
- **Interiors**: Photograph each room from all four corners facing the center, plus close-ups of:
  - Main doors & frames
  - Staircase treads, landings & railings
  - Noticeboards, whiteboards & signage
  - Floor tiles, wall paint & ceiling lighting
- **Reference Scale**: Include a known object (standard door height `~2.1m`, student standing beside a pillar, or a tape measure) in at least one shot per wall.

## 2. Recording Dimensions & Floor Plans

Record the following in a simple metric table (`1 unit = 1.0 meter`):

1. **Footprint**: Exterior width (`X`) and depth (`Z`) of each wing.
2. **Floor-to-floor height**: Ground Floor slab (`y = 0`) to First Floor finished surface (currently `4.2m`).
3. **Doorway clear openings**: Width, height, hinge side, and swing direction.
4. **Staircases**: Total rise, horizontal run, width, and landing depth.
5. **Key anchors**: Noticeboards, whiteboards, desk rows, computer labs, reception desk.

## 3. Modeling in Blender

- Set **Scene → Units → Metric** (`Unit Scale = 1.0`).
- **Coordinate System**: Match Three.js (`+Y` Up, `+Z` South toward the Main Gate, `+X` East). Blender's glTF exporter converts Blender `+Z` up to glTF `+Y` up automatically.
- **Origin Point**: Place the object origin at **floor center `(0, 0, 0)`** matching its registry position in `src/assets/campusAssetRegistry.ts`.
- **Separate Visuals from Colliders**: Do **not** rely on complex high-poly meshes for physics. Keep walls, floors, and ramps simple boxes inside React Three Rapier (`WallBox` / `CuboidCollider`).
- **Materials & Textures**:
  - Use **Principled BSDF** with shared PBR materials.
  - Keep texture maps `1024×1024` (max `2048×2048` for hero signs/facades) in `.png` or `.jpg`.
  - Use **trim sheets** and **instancing** for repeated windows, pillars, desks, and chairs.

## 4. Exporting Optimized GLB Files

In Blender: **File → Export → glTF 2.0 (.glb)**
- Format: **glTF Binary (.glb)**
- Include: **Selected Objects**
- Transform: **+Y Up** (enabled)
- Mesh: Apply Modifiers, UVs, Normals (disable Vertex Colors if unused)
- Compression: Enable **Draco Mesh Compression** (optional, requires matching decoder if enabled) or keep low-poly clean geometry (`< 15k` triangles per building).
- Save to: `public/assets/models/<category>/<asset-name>.glb` (e.g., `public/assets/models/buildings/admin_block_facade.glb`).
- Organize assets under `public/assets/`:
  - `models/buildings/`, `models/interiors/`, `models/characters/`, `models/vehicles/`, `models/furniture/`, `models/vegetation/`, `models/test/`
  - `textures/` and `audio/`
  - Record every external asset source & license in [LICENSES.md](file:///d:/projects/gec-odyssey/public/assets/LICENSES.md).
  - Keep raw campus reference photos in `docs/reference-photos/` (outside `public/` and `src/` so they are excluded from the production bundle).

## 5. Replacing a Building, Prop, or Character Independently

1. Drop your `.glb` into `public/assets/models/<category>/` (for example, `public/assets/models/interiors/classroom_101.glb`).
2. Open [campusAssetRegistry.ts](file:///d:/projects/gec-odyssey/src/assets/campusAssetRegistry.ts).
3. Find the stable ID (e.g., `'room.admin.classroom_101'`), set:
   - `modelUrl: '/assets/models/interiors/classroom_101.glb'`
   - `status: 'photo_verified'`
   - Adjust `transform: { position, rotation, scale }` if needed.
4. Wrap the target procedural block with `<ModelWithFallback assetId="room.admin.classroom_101" fallback={<ExistingProceduralMesh />} />` from [ModelWithFallback.tsx](file:///d:/projects/gec-odyssey/src/assets/ModelWithFallback.tsx).
5. If the `.glb` fails to load or is missing, `ModelWithFallback` **automatically renders the existing procedural fallback** with zero crash!
6. **Character Models (Static vs. Skeletal)**: `ModelWithFallback` performs **static** GLB mesh replacement (`<primitive object={cloned} />`). It does **not** automatically bind a rigged GLB skeleton to `CharacterJointRefs` in [StylizedCharacterMesh.tsx](file:///d:/projects/gec-odyssey/src/character/StylizedCharacterMesh.tsx). Rigged GLB characters require an explicit `THREE.AnimationMixer` clip-mapping adapter for the 12 states in [characterAnimator.ts](file:///d:/projects/gec-odyssey/src/character/characterAnimator.ts).

## 6. Aligning Colliders, Doors & Interaction Points

- **Walls & Floors**: Update `WallBox` / `CuboidCollider` positions and half-extents in [AdminBlockInterior.tsx](file:///d:/projects/gec-odyssey/src/interiors/AdminBlockInterior.tsx) or [ModularInteriors.tsx](file:///d:/projects/gec-odyssey/src/interiors/ModularInteriors.tsx).
- **Doors**: Match `<InteractiveDoor id="..." position={[x, y, z]} width={w} height={h} />` with its matching entry in `CAMPUS_INTERACTABLES` ([Interactables.tsx](file:///d:/projects/gec-odyssey/src/world/Interactables.tsx)).
- **Interactions**: Update `position` and `radius` in `CAMPUS_INTERACTABLES` (and mirror in `interactionAnchors` in `campusAssetRegistry.ts`) so `[E]` prompts align physically with whiteboards, noticeboards, workstations, and seats.

## 7. Updating the Minimap & Full Campus Map

Both `Minimap.tsx` and `FullMapModal.tsx` read directly from:
- [campusLayout.ts](file:///d:/projects/gec-odyssey/src/world/campusLayout.ts) — `CAMPUS_BUILDINGS_2D`, `CAMPUS_ROADS_2D`, `CAMPUS_POND_2D`, `CAMPUS_LANDMARKS`.
- [interiorLayouts.ts](file:///d:/projects/gec-odyssey/src/interiors/interiorLayouts.ts) — `INTERIOR_BUILDINGS`, `INTERIOR_ROOMS_2D`, `INTERIOR_PORTALS_2D`.

Whenever real measurements change a building footprint, room wall, doorway, or staircase, update those arrays so the radar, full map, floor badge, and `resolvePlayerInterior()` stay 100% synchronized.

## 8. Verifying Visual Accuracy & Performance

1. Run `npm run build` (`tsc -b && vite build`) and confirm 0 errors.
2. Run `npm run dev` and open the campus in a desktop browser.
3. Check the HUD dev telemetry (`Avg FPS`, `1% Low`, `Frame Time`, `Draw Calls`, `Triangles`, `Minimap ms`, `HUD renders/s`).
   - Target budget for **RTX 2050 4 GB**: keep `MEDIUM` preset **≥ 60 FPS**, total scene `< 200 draw calls`, and `< 150k triangles`.
4. Physically walk through every modified doorway, staircase, floor cutout, and seat to confirm zero clipping or fall-through.
5. Check the `GF`/`1F` Full Campus Map (`M`) against your actual room walk path.
