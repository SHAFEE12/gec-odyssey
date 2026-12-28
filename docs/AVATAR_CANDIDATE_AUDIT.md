# Avatar candidate audit

Source files are `public/assets/models/model (1).glb` through `model (10).glb`. The original `model.glb` is unchanged. User labels models 1–2 male and 3–10 female. This audit reads GLB metadata and embedded buffers; it is not a visual animation test.

| Model | GLB MiB | Joints | Rest pose versus original | Meshes / materials / images | Notes |
| --- | ---: | ---: | --- | --- | --- |
| 1 | 13.62 | 54 | Identical joint names, parents and local rotations | 13 / 13 / 29 | Direct structural match for current rig. |
| 2 | 14.16 | 54 | Same names and parents; different local rotations | 13 / 13 / 29 | Needs rest-pose-aware animation mapping. |
| 3 | 4.17 | 52 | Same parent structure for shared joints; different local rotations | 5 / 5 / 13 | Female set reference. |
| 4 | 4.40 | 52 | Same as 3 | 5 / 5 / 13 | Different appearance buffers. |
| 5 | 4.88 | 52 | Same as 3 | 5 / 5 / 13 | Different appearance buffers. |
| 6 | 4.84 | 52 | Same as 3 | 5 / 5 / 13 | Different appearance buffers. |
| 7 | 2.81 | 52 | Same as 3 | 5 / 5 / 13 | Includes glasses meshes instead of hair meshes. |
| 8 | 4.68 | 52 | Same as 3 | 5 / 5 / 13 | Different appearance buffers. |
| 9 | 4.89 | 52 | Same as 3 | 5 / 5 / 13 | Different appearance buffers. |
| 10 | 4.90 | 52 | Same as 3 | 5 / 5 / 13 | Different appearance buffers. |

The eight user-labeled female files share the exact `avaturn_body` position buffer (9,986 vertices) and first embedded image hash. Their hair, clothing or accessory buffers vary. That supports a common base body/face, but exact facial appearance needs visual confirmation. Their only missing joints relative to the original are `LeftEye` and `RightEye`; they preserve the limb and spine joint names and parent links. All have one embedded `Action.004` clip. Its motion content has not been reviewed, so it is not treated as a combat animation. Models 1–2 each have one `avaturn_animation` clip.

The exploration pose solver builds a rest rig per avatar and is likely adaptable to the shared joints. The imported combat preview currently stores absolute target bone rotations sampled against the original `model.glb`. Applying those rotations directly to models 2–10 can distort shoulders, wrists and feet. Combat use requires rest-pose-aware retargeting and a visual check of stance, punches, kicks, blocks, knockout and getup for each rig family. Eye joints must remain optional for models 3–10.

For selection, add a validated avatar ID to the local character save and multiplayer appearance summary, map it through a fixed URL catalog, and use the chosen URL for local, remote and combat fighters. Load only the selected model and the few avatars currently visible. Do not preload all ten on the 4 GB VRAM target. Preserve the source files and original model; do not merge meshes or strip materials to force compatibility.

Run `node scripts/audit-avatar-candidates.mjs` to repeat the metadata audit. These ten files have not yet been connected to player selection or visually verified in the game.
