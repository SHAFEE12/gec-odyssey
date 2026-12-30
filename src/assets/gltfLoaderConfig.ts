import type * as THREE from 'three';
import type { GLTFLoader } from 'three-stdlib';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assetManager } from './assetManager';

type DecodedCallback = (url: string, scene: THREE.Object3D) => void;
const decodedListeners = new Set<DecodedCallback>();
const decodedScenes = new Map<string, THREE.Object3D>();
const patchedLoaders = new WeakSet<GLTFLoader>();

export function onGltfSceneDecoded(cb: DecodedCallback): () => void {
  decodedListeners.add(cb);
  return () => decodedListeners.delete(cb);
}

export function getDecodedGltfScene(url: string): THREE.Object3D | undefined {
  return decodedScenes.get(url);
}

export function clearDecodedGltfScenes(): void {
  decodedScenes.clear();
}

/**
 * Configures Three.js GLTFLoader with the local MeshoptDecoder so
 * lossless EXT_meshopt_compression GLBs decode offline without CDN fetches,
 * and reports download/decode lifecycle state into AssetManager.
 */
export function extendMeshoptLoader(loader: GLTFLoader): void {
  const withMeshopt = loader as GLTFLoader & {
    setMeshoptDecoder?: (decoder: typeof MeshoptDecoder) => void;
  };
  withMeshopt.setMeshoptDecoder?.(MeshoptDecoder);

  if (patchedLoaders.has(loader)) return;
  patchedLoaders.add(loader);

  const origLoad = loader.load.bind(loader);
  loader.load = (url, onLoad, onProgress, onError) => {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const curState = assetManager.getAssetState(url);
    if (!curState) {
      assetManager.markAssetState(url, 'requested');
    }
    return origLoad(
      url,
      (gltf) => {
        const dt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
        assetManager.markAssetState(url, 'decoded', dt);
        decodedScenes.set(url, gltf.scene);
        decodedListeners.forEach((fn) => fn(url, gltf.scene));
        onLoad?.(gltf);
      },
      onProgress,
      onError
    );
  };
}

/**
 * Maps Avaturn character URLs (`/assets/models/model*.glb`) to their
 * lossless-optimized equivalents in `/assets/models/opt/` while keeping
 * original URLs in registries and saved user preferences intact.
 */
export function resolveOptimizedAvatarUrl(url: string): string {
  if (!url) return url;
  const match = url.match(/^\/assets\/models\/(model(?:%20|\s)?(?:\(\d+\))?\.glb)$/i);
  if (!match) return url;
  return `/assets/models/opt/${match[1]}`;
}
