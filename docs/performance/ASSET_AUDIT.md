# GEC Odyssey — Asset Audit

All measurements below were collected directly from `public/assets/` on disk and via `@gltf-transform/core` (`ALL_EXTENSIONS`).

## 1. Vehicle Models (`public/assets/models/` & `lod/`)

| Asset | File Size | Meshes | Primitives | Triangles | Materials | Textures (Size / Format) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `lod/huffy_del_lusso.glb` | `15,961 KB` | `437` | `437` | `183,948` | `5` | `15` (`10,458 KB` PNG) | **Still uses PNG textures; high poly** |
| `lod/jeep_wrangler.glb` | `6,075 KB` | `90` | `90` | `64,150` | `75` | `86` (`3,247 KB` WebP) | **75 materials limit static merge** |
| `lod/camaro_z28.glb` | `2,913 KB` | `139` | `139` | `60,586` | `37` | `13` (`396 KB` WebP) | 37 materials |
| `lod/sports_car.glb` | `2,448 KB` | `97` | `109` | `77,656` | `29` | `14` (`402 KB` WebP) | Well-compressed textures |
| `lod/sports_bike.glb` | `2,119 KB` | `29` | `29` | `20,879` | `21` | `2` (`1,460 KB` WebP) | Good poly & size |
| `ducati_xdiavel_s.glb` | `3,593 KB` | `24` | `24` | `31,951` | `5` | `6` (`1,741 KB` PNG) | **No `lod/` version; PNG textures** |

## 2. Character Avatar GLBs (`public/assets/models/model*.glb`)

- **Total Count**: `19` files (`model.glb` through `model (18).glb`), `~200 MB` total on disk.
- **Size Breakdown**:
  - `11` files at `12.2 – 15.0 MB` each (`model.glb`, `model (1),(2),(11)–(18)`).
  - `8` files at `2.8 – 5.0 MB` each (`model (3)–(10)`).
- **Sampled Internal Metrics**:
  - `model.glb`: `12,232 KB`, `8` meshes, `20,169` tris, `8` materials, `21` textures (`2,475 KB` JPEG/PNG).
  - `model (1).glb`: `13,951 KB`, `13` meshes, `29,543` tris, `13` materials, `29` textures (`3,782 KB` JPEG/PNG).
  - `model (10).glb`: `5,017 KB`, `5` meshes, `32,186` tris, `5` materials, `13` textures (`2,826 KB` JPEG/PNG).
- **Finding**: Most of the `12–15 MB` weight comes from uncompressed vertex/morph-target buffers and mixed JPEG/PNG textures.

## 3. Vegetation & Audio Assets

- **Vegetation (`public/assets/models/vegetation/`)**: `5` GLTF+BIN+JPG sets (`grass_bermuda_01`, `fern_02`, `potted_plant_04`, `shrub_02`, `shrub_03`, `shrub_04`) using `1k` JPG textures (`171–799 KB` each). Well-bounded and instanced.
- **Audio (`public/assets/audio/`)**:
  - Root themes/ambience (`campus_ambience.mp3`, `campus_exploration.mp3`, `main_theme.mp3`, `racing_theme.mp3`).
  - `combat/`: `11` MP3 files (`5.8 KB – 896.9 KB`).
  - `music/`: `kalyani.mp3` (`10,818 KB`) and `drowningfizh-boss-fight-ahh-music-490611 (1).mp3` (`896.9 KB`, duplicate of `combat/` file).

## 4. Phase 2 Lossless Optimization Results (`public/assets/models/opt/`)

All 22 models below were processed via `scripts/optimize-assets-lossless.mjs` (`dedup()` + bit-exact lossless PNG re-encoding + `EXT_meshopt_compression` `FILTER` with zero quantization, zero polygon reduction, and zero texture downscaling) and verified for decoded geometry, skin, morph-target, animation, and RGBA pixel hash equivalence:

| Asset | Original Size | Optimized Size (`opt/`) | Reduction |
| --- | --- | --- | --- |
| `ducati_xdiavel_s.glb` | `3,593 KB` | `2,256 KB` | `-37.2%` |
| `lod/huffy_del_lusso.glb` | `15,961 KB` | `12,842 KB` | `-19.5%` |
| `lod/jeep_wrangler.glb` | `6,075 KB` | `4,709 KB` | `-22.5%` |
| `model.glb` | `12,232 KB` | `7,307 KB` | `-40.3%` |
| `model (1).glb` – `model (18).glb` (18 files) | `174,239 KB` | `110,426 KB` | `-36.6%` |
| **Total (22 models)** | **`212.10 MB`** | **`137.54 MB`** | **`-35.2%` (`-74.56 MB`)** |

### Reversible Production Deployment Migration Plan
Because Vite copies all files in `public/` into `dist/`, both raw originals and `public/assets/models/opt/` currently remain in `dist/` to preserve 100% local reversibility. After running `scripts/benchmark-browser.mjs` visual verification on Windows, move the 19 raw `model*.glb` originals out of `public/assets/models/` into `archive/assets-raw/models/` (or exclude them from production deploy sync) while keeping `resolveOptimizedAvatarUrl` reversible via a fallback flag.
