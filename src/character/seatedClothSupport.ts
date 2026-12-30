import * as THREE from 'three';

export interface SeatedClothUniforms {
  uSeatClipActive: { value: number };
  uSeatClipY: { value: number };
}

export interface SeatedClothController {
  uniforms: SeatedClothUniforms;
  setSeatTopY: (seatTopY: number | null | undefined, clearanceM?: number) => void;
  dispose: () => void;
}

const CLOTH_MESH_RE = /look|outfit|skirt|dress|cloth|bottom/i;

/**
 * Installs a GPU vertex-shader floor constraint on seated clothing meshes
 * (e.g. `avaturn_look_0` skirts/dresses) so hems rest cleanly on top of a
 * bench seat (`seatTopY + clearance`) instead of hanging through the slab.
 * Clones only material wrappers for modified meshes and disposes them cleanly
 * without touching shared GLTF textures.
 */
export function attachSeatedClothSupport(root: THREE.Object3D): SeatedClothController {
  const uniforms: SeatedClothUniforms = {
    uSeatClipActive: { value: 0 },
    uSeatClipY: { value: 0.56 },
  };
  const clonedMaterials: THREE.Material[] = [];

  const patchMaterial = (mat: THREE.Material): THREE.Material => {
    const cloned = mat.clone();
    const prevOnBeforeCompile = cloned.onBeforeCompile;
    cloned.customProgramCacheKey = () => 'gec-seated-cloth-v1';
    cloned.onBeforeCompile = (shader, renderer) => {
      prevOnBeforeCompile?.call(cloned, shader, renderer);
      shader.uniforms.uSeatClipActive = uniforms.uSeatClipActive;
      shader.uniforms.uSeatClipY = uniforms.uSeatClipY;
      shader.vertexShader =
        'uniform float uSeatClipActive;\nuniform float uSeatClipY;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
if (uSeatClipActive > 0.5) {
  vec4 seatWorldPos = modelMatrix * mvPosition;
  // Clamp only skirt/garment vertices near the bench surface band, never lower shins or boots
  if (seatWorldPos.y < uSeatClipY && seatWorldPos.y > uSeatClipY - 0.17) {
    float under = uSeatClipY - seatWorldPos.y;
    seatWorldPos.y = uSeatClipY + min(0.012, under * 0.08);
    mvPosition = viewMatrix * seatWorldPos;
  } else {
    mvPosition = modelViewMatrix * mvPosition;
  }
} else {
  mvPosition = modelViewMatrix * mvPosition;
}
gl_Position = projectionMatrix * mvPosition;`
      );
    };
    cloned.needsUpdate = true;
    clonedMaterials.push(cloned);
    return cloned;
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !CLOTH_MESH_RE.test(mesh.name)) return;
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(patchMaterial);
    } else if (mesh.material) {
      mesh.material = patchMaterial(mesh.material);
    }
  });

  return {
    uniforms,
    setSeatTopY(seatTopY: number | null | undefined, clearanceM = 0.018) {
      if (seatTopY != null && Number.isFinite(seatTopY)) {
        uniforms.uSeatClipActive.value = 1;
        uniforms.uSeatClipY.value = seatTopY + clearanceM;
      } else {
        uniforms.uSeatClipActive.value = 0;
      }
    },
    dispose() {
      for (const m of clonedMaterials) {
        m.dispose();
      }
      clonedMaterials.length = 0;
    },
  };
}
