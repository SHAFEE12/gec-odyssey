# WebGL memory investigation

The recovery overlay alone does not address the loss. Source inspection confirmed these allocation paths.

| Resource | Loading path | Finding |
| --- | --- | --- |
| Main renderer | `GameEngine` Canvas | One renderer per mounted game view. Retry increments the Canvas key, which requests a new renderer. The old canvas is now unmounted while context loss is displayed. |
| Character studio | `CharacterCustomizer` Canvas | A separate renderer exists when the studio is opened, including from the menu. It should be measured independently. |
| Player avatar | `AvatarGltfView` | 11.9 MiB GLB, 21 embedded images, 8 mesh primitives and a skinned skeleton. A top-level eager preload was removed. |
| Huffy bicycle | `VehicleGltfViews` | 70.7 MiB GLB, 70.2 MiB declared buffers, 15 embedded images, 437 primitives. Low-VRAM mode previously allowed the high-detail GLB at medium quality and above. |
| Sports bike | `VehicleGltfViews` | 24.5 MiB GLB, 29 primitives. |
| Jeep | `VehicleGltfViews` | 13.9 MiB GLB, 86 images. |
| Road textures | `AssetManager` | PBR tiled clones share source image data but each clone can have its own WebGL texture allocation. Texture maps are cached in memory and disposed on GameEngine unmount. |
| Procedural textures | `AssetManager`, `CampusMaterialLibrary` | Canvas textures and materials are cached, then disposed on GameEngine unmount. |
| Shadow map | `EnvironmentLighting` | One directional shadow map at 1024² on medium or 2048² on high and ultra. Low-VRAM mode disables renderer shadows, but light casting should be checked separately. |
| Environment | `EnvironmentLighting` | HDR environment is loaded through Drei. PMREM conversion may allocate transient render targets. |
| Shader compilation | `SceneLifecycleSignal` | Previously called `gl.compile(scene,camera)` after all scene components mounted. This could force a burst of uploads. The explicit compile is removed. |

The Low-VRAM option now prevents all four vehicle paths from mounting high-detail GLBs, while preserving the original files, geometry, materials, and physics. It still changes pixel ratio and shadow rendering. These are justified to reduce framebuffer and shadow-map allocation. The quality preset alone has independent controls for grass and draw distance.

Resource ownership remains a limitation. `useGLTF` maintains a decoded CPU cache. GameEngine cleanup clears the registered model URLs, including the player avatar and high-detail vehicle files; other URLs and live references still need runtime lifecycle measurement. Skinned avatar clones dispose their skeleton bone textures on unmount. Unmounting Three objects generally releases renderer GPU objects, but this needs repeated-transition measurement. A context loss does not prove GPU exhaustion by itself. Driver reset and browser limits are also possible.

No trusted GPU-memory, single-client, dual-client, decode-peak, shader-peak, or repeated-transition measurements are available from this headless code audit. `gl.info.memory` reports object counts rather than bytes. The F2 panel now shows active/created/peak renderer counts, context-loss/restoration counts, and geometry/texture counts. The trainer avatar mounts only within 42 m of the practice area or during combat; the visible mat remains. Use F2 and OS dedicated GPU-memory readings on the target RTX 2050 to record baseline, loading peak, steady state, a return-to-menu/re-entry cycle, retry after loss, and two clients. Compare matched camera positions and quality settings before claiming the issue resolved.
