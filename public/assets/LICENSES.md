# GEC-ODYSSEY Asset Licenses & Sources

All procedural fallback geometry, PBR micro-textures, and procedural Web Audio SFX are original to this project. External 3D models, PBR texture sets, and HDRIs bundled under `public/assets/` are documented below with verified source URLs and licenses.

## Directory Structure (`public/assets/`)

- `models/vehicles/` — Vehicle GLB/GLTF models (`sports_car.glb`)
- `models/vegetation/` — CC0 vegetation glTF models (`shrub_02`, `shrub_03`, `shrub_04`, `grass_bermuda_01`, `fern_02`, `potted_plant_04`)
- `models/characters/` — Optional rigged character GLB/GLTF models (ready for manual additions)
- `models/buildings/` — Exterior building GLB/GLTF models (awaiting real college photos)
- `models/interiors/` — Interior room/wing GLB/GLTF models
- `models/test/` — Lightweight local GLB test fixture (`test_prop.glb`)
- `textures/` — Poly Haven 1K CC0 PBR maps (`Diffuse.jpg`, `nor_gl.jpg`, `Rough.jpg`)
- `hdri/` — Poly Haven 1K CC0 environment HDRI (`kloofendal_43d_clear_puresky_1k.hdr`)
- `audio/` — Optional local campus recordings (currently procedural fallback)

## External Asset Log

| Asset Path | Source | License | Author / Notes |
| --- | --- | --- | --- |
| `models/test/test_prop.glb` | Locally generated minimal glTF 2.0 triangle fixture | MIT / Project-owned | Used for GLB pipeline verification |
| `models/vehicles/sports_car.glb` | https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept | **CC-BY 4.0** | Eric Chadwick / Darmstadt Graphics Group GmbH (derived from *Free Concept Car 004* CC0 by Unity Fan) |
| `textures/leafy_grass/*` | https://polyhaven.com/a/leafy_grass | **CC0** (Public Domain) | Poly Haven (1K Diffuse, Normal GL, Roughness) |
| `textures/asphalt_02/*` | https://polyhaven.com/a/asphalt_02 | **CC0** (Public Domain) | Poly Haven (1K Diffuse, Normal GL, Roughness) |
| `textures/brushed_concrete/*` | https://polyhaven.com/a/brushed_concrete | **CC0** (Public Domain) | Poly Haven (1K Diffuse, Normal GL, Roughness) |
| `textures/brown_mud/*` | https://polyhaven.com/a/brown_mud | **CC0** (Public Domain) | Poly Haven (1K Diffuse, Normal GL, Roughness) |
| `textures/bark_brown_02/*` | https://polyhaven.com/a/bark_brown_02 | **CC0** (Public Domain) | Poly Haven (1K Diffuse, Normal GL, Roughness) |
| `hdri/kloofendal_43d_clear_puresky_1k.hdr` | https://polyhaven.com/a/kloofendal_43d_clear_puresky | **CC0** (Public Domain) | Poly Haven (Greg Zaal / Sergej Majboroda, 1K HDRI) |
| `models/vegetation/shrub_02/*` | https://polyhaven.com/a/shrub_02 | **CC0** (Public Domain) | Poly Haven (1K glTF + textures) |
| `models/vegetation/shrub_03/*` | https://polyhaven.com/a/shrub_03 | **CC0** (Public Domain) | Poly Haven (1K glTF + textures) |
| `models/vegetation/shrub_04/*` | https://polyhaven.com/a/shrub_04 | **CC0** (Public Domain) | Poly Haven (1K glTF + textures) |
| `models/vegetation/grass_bermuda_01/*` | https://polyhaven.com/a/grass_bermuda_01 | **CC0** (Public Domain) | Poly Haven (1K glTF + textures) |
| `models/vegetation/fern_02/*` | https://polyhaven.com/a/fern_02 | **CC0** (Public Domain) | Poly Haven (1K glTF + textures) |
| `models/vegetation/potted_plant_04/*` | https://polyhaven.com/a/potted_plant_04 | **CC0** (Public Domain) | Poly Haven (1K glTF + textures) |
| `models/model.glb` | User-supplied Avaturn humanoid rig | Verify Avaturn / creator terms before public release | 54-bone skinned humanoid (20.1k tris) |
| `models/ducati_xdiavel_s.glb` | User-supplied Ducati XDiavel S model | Verify Sketchfab/creator license before public release | 31.9k tris, rigged steer/wheel bones |
| `models/sports_bike.glb` | User-supplied Sports Bike model | Verify Sketchfab/creator license before public release | 641.5k tris (High/Ultra preset only) |
| `models/huffy_del_lusso.glb` | User-supplied Huffy Del Lusso model | Verify Sketchfab/creator license before public release | 1.56M tris, cm-scale (High/Ultra preset only) |
| `models/1979_chevrolet_camaro_z28.glb` | User-supplied 1979 Camaro Z28 model | Verify Sketchfab/creator license before public release | 151.6k tris, named rim/tire nodes |
| `models/jeep_wrangler_sport_s_1941_2025.glb` | User-supplied Jeep Wrangler model | Verify Sketchfab/creator license before public release | 238.2k tris (High/Ultra preset only) |
