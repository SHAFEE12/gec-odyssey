# Female Character Asset Inventory (`model (11).glb` – `model (18).glb`)

Audited against reference protagonist rig `public/assets/models/model.glb` (54 joints, `20,169` triangles, `11.95 MiB`, full Avaturn facial blend shapes).
Note: Rendered screenshots are not generated in headless CLI inspection; geometric, skeletal, morph-target, and texture telemetry below comes directly from GLB binary/JSON headers.

## 1. Newly Downloaded Dynamic Female Models (`model (11)` – `model (18)`)

All eight models share:
- **Skeleton**: 54-joint Avaturn hierarchy (`missingJoints: []`, `extraJoints: []`, `diffParents: []`), including `LeftEye` and `RightEye`. Local rest rotations differ from `model.glb`, handled transparently by `buildAvatarBoneRig` in `src/character/avatarPoseSolver.ts`.
- **Facial Morph Targets (147 total across 6 meshes)**:
  - `Head_Mesh`: 72 targets (`mouthOpen`, `jawOpen`, `jawForward`, `jawLeft/Right`, `eyeBlinkLeft/Right`, `eyesClosed`, `eyeWideLeft/Right`, `eyeSquintLeft/Right`, `eyeLookIn/Out/Up/Down*`, `browDown*`, `browInnerUp`, `browOuterUp*`, `mouthSmile*`, `mouthFrown*`, `mouthPress*`, `noseSneer*`, `cheekSquint*`, plus all 15 Oculus visemes `viseme_sil` through `viseme_U`).
  - `EyeAO_Mesh`: 32 targets | `Eyelash_Mesh`: 31 targets | `Eye_Mesh`: 11 targets | `Teeth_Mesh`: 20 targets | `Tongue_Mesh`: 21 targets.
- **Body Animation Clip**: 1 embedded static/idle take (`avaturn_animation`, 59 channels). Locomotion (`walk`/`run`/`sit`) and combat motions are driven by `AvatarPoseSolver` + `combatPlayback`.
- **Textures**: `1024x1024` max (`13 × 512x512`, `11 × 1024x1024`, `3 × 256x256`; `model (16)` has `14 × 1024x1024`).

| File | SHA-256 (12) | GLB MiB | Verts | Tris | Meshes / Mats | Embedded Img MiB | Blink / Eye / Jaw / Visemes | Est. GPU Impact (per mounted actor) | Recommended Assignment |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- | :--- | :--- |
| `model (11).glb` | `3fec5e79a512` | 14.15 | 27,982 | 32,748 | 11 / 11 | 3.83 | Full | Moderate (~10–18 MB decoded VRAM est.) | Supporting Character Slot 1 |
| `model (12).glb` | `6d9f5a1f1b94` | 13.92 | 27,583 | 32,986 | 11 / 11 | 3.62 | Full | Moderate (~10–18 MB decoded VRAM est.) | Supporting Character Slot 2 |
| `model (13).glb` | `ecccae59796c` | 13.60 | 27,617 | 32,553 | 11 / 11 | 3.27 | Full | Low-Moderate (lowest texture size in set) | **Candidate for Riya Kulkarni** *(awaiting approval)* |
| `model (14).glb` | `c91c6a0ea97c` | 14.14 | 27,976 | 31,311 | 11 / 11 | 3.80 | Full | Moderate | Supporting Character Slot 3 |
| `model (15).glb` | `4b13e3095616` | 13.58 | 20,712 | 23,487 | 11 / 11 | 3.76 | Full | **Lowest** (closest to `model.glb` 20.2k tris) | **Candidate for Meera Deshmukh** *(awaiting approval)* |
| `model (16).glb` | `5178e7bc52eb` | 14.66 | 41,482 | 51,997 | 13 / 13 | 3.65 | Full | **Highest** (52k tris, `look_0/1/2` meshes) | Supporting Character Slot 4 *(cinematic/low-crowd only)* |
| `model (17).glb` | `f6131c4563a2` | 14.03 | 26,820 | 30,910 | 11 / 11 | 3.82 | Full | Moderate (30.9k tris) | Supporting Character Slot 5 |
| `model (18).glb` | `cf8668549d4f` | 13.69 | 29,368 | 33,774 | 11 / 11 | 3.39 | Full | Moderate | Supporting Character Slot 6 |

## 2. Preserved Background Static-Face Female Models (`model (3)` – `model (10)`)
- **Capabilities**: 52 joints (`LeftEye`/`RightEye` absent), `0` morph targets, `Action.004` clip, `4.17–4.90 MiB`.
- **Status**: Preserved unchanged for campus background NPCs (`npcAvatarSelection.ts` and `avatarCatalog.ts`). `char_meera` (`model (3).glb`) and `char_riya` (`model (5).glb`) remain on their original assignments until user approval is given to swap them to the dynamic candidates.

## 3. GPU Memory & Lazy-Loading Safeguards (RTX 2050 4 GB VRAM)
- Never preload all 8 dynamic models simultaneously (~112 MiB GLB + decoded morph buffers/textures).
- `CinematicDirector.tsx` and `StoryWorldRuntime.tsx` mount only the actors active in the current scene, apply `animationLod`, and dispose cloned `THREE.Skeleton` GPU bone textures + `FacialAnimationController` morph bindings on unmount.
