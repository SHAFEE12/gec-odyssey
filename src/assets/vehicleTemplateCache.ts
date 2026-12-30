import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { simulationLoop } from '../engine/simulationLoop';
import { assetManager } from './assetManager';
import { clearDecodedGltfScenes, getDecodedGltfScene } from './gltfLoaderConfig';
import {
  buildBicycleWheelRig,
  buildCarWheelRig,
  buildSportsBikeWheelRig,
  WheelPivotRig,
} from '../vehicles/wheelRigHelper';

export type VehicleTemplateKind = 'car' | 'motorcycle' | 'bicycle';

export interface VehicleRigNodePaths {
  flSteerName?: string;
  frSteerName?: string;
  flSpinName?: string;
  frSpinName?: string;
  rlSpinName?: string;
  rrSpinName?: string;
  flSuspName?: string;
  frSuspName?: string;
  rlSuspName?: string;
  rrSuspName?: string;
  pedalCrankName?: string;
  pedalLSpindleName?: string;
  pedalRSpindleName?: string;
  steeringWheelName?: string;
}

export interface VehicleTemplateEntry {
  key: string;
  url: string;
  kind: VehicleTemplateKind;
  root: THREE.Object3D;
  paths: VehicleRigNodePaths;
  tailLightMeshNames: string[];
  mergedGeometries: THREE.BufferGeometry[];
  refCount: number;
  drawCallsBeforeMerge: number;
  drawCallsAfterMerge: number;
  sourceScene: THREE.Object3D;
}

export interface ClonedVehicleRigInstance {
  root: THREE.Object3D;
  templateKey: string;
  rig: WheelPivotRig;
  tailMats: THREE.MeshStandardMaterial[];
  fSuspBaseY: number;
  bSuspBaseY: number;
  suspBaseY: [number, number, number, number];
}

const RIG_PIVOT_TAGS = {
  flSteer: '__gec_pivot_fl_steer',
  frSteer: '__gec_pivot_fr_steer',
  flSpin: '__gec_pivot_fl_spin',
  frSpin: '__gec_pivot_fr_spin',
  rlSpin: '__gec_pivot_rl_spin',
  rrSpin: '__gec_pivot_rr_spin',
  flSusp: '__gec_pivot_fl_susp',
  frSusp: '__gec_pivot_fr_susp',
  rlSusp: '__gec_pivot_rl_susp',
  rrSusp: '__gec_pivot_rr_susp',
  pedalCrank: '__gec_pivot_pedal_crank',
  pedalLSpindle: '__gec_pivot_pedal_l_spindle',
  pedalRSpindle: '__gec_pivot_pedal_r_spindle',
  steeringWheel: '__gec_pivot_steering_wheel',
} as const;

const _bakeMat = new THREE.Matrix4();
const _invContainerMat = new THREE.Matrix4();

function getImmutableMaterialKey(mat: THREE.Material): string {
  const std = mat as THREE.MeshStandardMaterial;
  if (!std.isMeshStandardMaterial) return mat.uuid;
  return [
    std.color?.getHexString() ?? '',
    std.roughness,
    std.metalness,
    std.opacity,
    std.transparent ? 1 : 0,
    std.alphaTest,
    std.emissive?.getHexString() ?? '',
    std.emissiveIntensity,
    std.side,
    std.map?.uuid ?? '',
    std.normalMap?.uuid ?? '',
    std.roughnessMap?.uuid ?? '',
    std.metalnessMap?.uuid ?? '',
    std.aoMap?.uuid ?? '',
    std.emissiveMap?.uuid ?? '',
  ].join('|');
}

/**
 * Merges static same-material sibling/descendant meshes within a container
 * without touching articulated dynamic pivot subtrees or emissive brake-light meshes.
 * Runs ONCE per unique vehicle template to slash draw calls (e.g. Huffy 437 -> <20).
 */
function mergeStaticMeshesInContainer(
  container: THREE.Object3D,
  excludeRoots: Set<THREE.Object3D>,
  excludeMeshFn: (mesh: THREE.Mesh) => boolean,
  createdGeos: THREE.BufferGeometry[]
): { before: number; after: number } {
  container.updateMatrixWorld(true);
  _invContainerMat.copy(container.matrixWorld).invert();

  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      meshes: THREE.Mesh[];
      castShadow: boolean;
      receiveShadow: boolean;
    }
  >();
  let totalBefore = 0;

  const walk = (node: THREE.Object3D) => {
    if (node !== container && excludeRoots.has(node)) return;
    for (let i = 0; i < node.children.length; i++) {
      const child = node.children[i];
      if (excludeRoots.has(child)) continue;
      const m = child as THREE.Mesh;
      if (m.isMesh && m.visible && m.geometry && !Array.isArray(m.material)) {
        totalBefore++;
        if (!excludeMeshFn(m) && m.geometry.attributes.position) {
          const mat = m.material as THREE.Material;
          // Separate shadow flags into bucket key so shadow receivers/casters remain consistent
          const key = `${getImmutableMaterialKey(mat)}|${m.castShadow ? 1 : 0}|${m.receiveShadow ? 1 : 0}`;
          let bucket = buckets.get(key);
          if (!bucket) {
            bucket = {
              material: mat,
              meshes: [],
              castShadow: m.castShadow,
              receiveShadow: m.receiveShadow,
            };
            buckets.set(key, bucket);
          }
          bucket.meshes.push(m);
        }
      }
      if (child.children.length > 0) walk(child);
    }
  };
  walk(container);

  let saved = 0;
  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    // Normalize attributes across candidate meshes so mergeGeometries succeeds cleanly
    const normalized: THREE.BufferGeometry[] = [];
    const first = bucket.meshes[0].geometry;
    const hasNorm = Boolean(first.attributes.normal);
    const hasUv = Boolean(first.attributes.uv);

    let compatible = true;
    for (const m of bucket.meshes) {
      const g = m.geometry;
      if (Boolean(g.attributes.normal) !== hasNorm || Boolean(g.attributes.uv) !== hasUv) {
        compatible = false;
        break;
      }
    }
    if (!compatible) continue;

    for (const m of bucket.meshes) {
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      // Keep only position, normal, uv so mismatched tangent/uv1/color attributes don't fail merge
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          g.deleteAttribute(attrName);
        }
      }
      _bakeMat.multiplyMatrices(_invContainerMat, m.matrixWorld);
      g.applyMatrix4(_bakeMat);
      normalized.push(g);
    }

    const merged = mergeGeometries(normalized, false);
    for (const g of normalized) g.dispose();
    if (!merged) continue;

    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    createdGeos.push(merged);

    const mergedMesh = new THREE.Mesh(merged, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.name = `merged_${bucket.material.name || 'part'}`;
    container.add(mergedMesh);

    for (const m of bucket.meshes) {
      m.visible = false;
      m.parent?.remove(m);
    }
    saved += bucket.meshes.length - 1;
  }

  return { before: totalBefore, after: Math.max(1, totalBefore - saved) };
}

function collectUniqueTextures(root: THREE.Object3D): THREE.Texture[] {
  const seen = new Set<THREE.Texture>();
  const list: THREE.Texture[] = [];
  const texFields = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'emissiveMap',
    'clearcoatMap',
    'clearcoatRoughnessMap',
    'clearcoatNormalMap',
    'specularColorMap',
    'specularIntensityMap',
    'transmissionMap',
    'alphaMap',
  ] as const;
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.material) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      const rec = mat as unknown as Record<string, unknown>;
      for (const field of texFields) {
        const tex = rec[field] as THREE.Texture | undefined;
        if (tex && tex.isTexture && !seen.has(tex)) {
          seen.add(tex);
          list.push(tex);
        }
      }
    }
  });
  return list;
}

interface VehiclePrepTask {
  key: string;
  url: string;
  kind: VehicleTemplateKind;
  priority: number;
  deferredFrames: number;
  textures: THREE.Texture[];
  texCursor: number;
  texturesCollected: boolean;
  compiled: boolean;
  compiling: boolean;
}

class VehicleTemplateCacheManager {
  private templates = new Map<string, VehicleTemplateEntry>();
  private prepQueue = new Map<string, VehiclePrepTask>();
  private uploadedTextures = new WeakSet<THREE.Texture>();
  private generation = 0;
  private activeClones = 0;
  private totalDrawCallsSaved = 0;

  private syncStats(): void {
    simulationLoop.counters.assetCache.vehicleTemplates = this.templates.size;
    simulationLoop.counters.assetCache.vehicleClonesActive = this.activeClones;
    simulationLoop.counters.assetCache.drawCallsSavedByMerge = this.totalDrawCallsSaved;
  }

  /**
   * Retrieves or compiles ONCE a pre-rigged + static-material-merged vehicle template.
   * Guarantees zero runtime triangle-splitting or repeated geometry walks on spawn.
   */
  public getOrBuildTemplate(
    url: string,
    kind: VehicleTemplateKind,
    sourceScene: THREE.Object3D
  ): VehicleTemplateEntry {
    const key = `${kind}:${url}`;
    const existing = this.templates.get(key);
    if (existing && existing.sourceScene === sourceScene) {
      return existing;
    }
    if (existing) {
      this.disposeTemplate(existing);
      this.templates.delete(key);
    }

    const templateRoot = new THREE.Group();
    const cloned = sourceScene.clone(true);
    templateRoot.add(cloned);

    const isSportsBike = url.includes('sports_bike');
    const isDucati = url.includes('ducati');
    const isHeavyCar = url.includes('jeep_wrangler');
    const tailLightMeshNames: string[] = [];

    cloned.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      if (isDucati && m.name.includes('lights_position_front_and_back_glows')) {
        m.visible = false;
        return;
      }
      if (kind === 'motorcycle') {
        m.castShadow = !isSportsBike;
        m.receiveShadow = true;
      } else if (kind === 'bicycle') {
        m.castShadow = false;
        m.receiveShadow = true;
      } else {
        m.castShadow =
          !isHeavyCar &&
          (m.name.startsWith('Body') || m.name.includes('body') || m.name.includes('Bodypaint'));
        m.receiveShadow = true;
        if (m.name === 'BodyTaillights' || m.name.includes('tail_light')) {
          tailLightMeshNames.push(m.name);
        }
      }
    });

    let builtRig: WheelPivotRig;
    const paths: VehicleRigNodePaths = {};

    if (kind === 'car') {
      builtRig = buildCarWheelRig(cloned, url);
    } else if (kind === 'bicycle') {
      builtRig = buildBicycleWheelRig(cloned);
    } else {
      builtRig = { steerYUp: [], spinX: [], disposables: [] };
      let fSteer = cloned.getObjectByName('bone_wheel_F_steer') ?? null;
      let fSpin =
        cloned.getObjectByName('bone_wheel_F_rotation') ??
        cloned.getObjectByName('Wheel_F') ??
        null;
      let bSpin =
        cloned.getObjectByName('bone_wheel_B_rotation') ??
        cloned.getObjectByName('Wheel_B') ??
        null;
      const fSusp = cloned.getObjectByName('bone_wheel_F_suspension') ?? null;
      const bSusp = cloned.getObjectByName('bone_wheel_B_suspension') ?? null;

      if (isSportsBike && !fSpin && !bSpin) {
        builtRig = buildSportsBikeWheelRig(cloned);
      } else {
        if (fSteer) builtRig.flSteer = fSteer as THREE.Group;
        if (fSpin) builtRig.flSpin = fSpin as THREE.Group;
        if (bSpin) builtRig.rlSpin = bSpin as THREE.Group;
        if (fSusp) builtRig.flSusp = fSusp as THREE.Group;
        if (bSusp) builtRig.rlSusp = bSusp as THREE.Group;
      }
    }

    const tagPivot = (
      obj: THREE.Object3D | undefined,
      tag: string,
      assignPath: (name: string) => void
    ) => {
      if (!obj) return;
      if (!obj.name) obj.name = tag;
      else if (!obj.name.includes(tag)) obj.name = `${obj.name}__${tag}`;
      assignPath(obj.name);
    };

    tagPivot(builtRig.flSteer, RIG_PIVOT_TAGS.flSteer, (n) => (paths.flSteerName = n));
    tagPivot(builtRig.frSteer, RIG_PIVOT_TAGS.frSteer, (n) => (paths.frSteerName = n));
    tagPivot(builtRig.flSpin, RIG_PIVOT_TAGS.flSpin, (n) => (paths.flSpinName = n));
    tagPivot(builtRig.frSpin, RIG_PIVOT_TAGS.frSpin, (n) => (paths.frSpinName = n));
    tagPivot(builtRig.rlSpin, RIG_PIVOT_TAGS.rlSpin, (n) => (paths.rlSpinName = n));
    tagPivot(builtRig.rrSpin, RIG_PIVOT_TAGS.rrSpin, (n) => (paths.rrSpinName = n));
    tagPivot(builtRig.flSusp, RIG_PIVOT_TAGS.flSusp, (n) => (paths.flSuspName = n));
    tagPivot(builtRig.frSusp, RIG_PIVOT_TAGS.frSusp, (n) => (paths.frSuspName = n));
    tagPivot(builtRig.rlSusp, RIG_PIVOT_TAGS.rlSusp, (n) => (paths.rlSuspName = n));
    tagPivot(builtRig.rrSusp, RIG_PIVOT_TAGS.rrSusp, (n) => (paths.rrSuspName = n));
    tagPivot(builtRig.pedalCrank, RIG_PIVOT_TAGS.pedalCrank, (n) => (paths.pedalCrankName = n));
    tagPivot(builtRig.pedalLSpindle, RIG_PIVOT_TAGS.pedalLSpindle, (n) => (paths.pedalLSpindleName = n));
    tagPivot(builtRig.pedalRSpindle, RIG_PIVOT_TAGS.pedalRSpindle, (n) => (paths.pedalRSpindleName = n));
    tagPivot(builtRig.steeringWheel, RIG_PIVOT_TAGS.steeringWheel, (n) => (paths.steeringWheelName = n));

    // Merge static same-material geometry ONCE on the template (preserving articulated pivots & brake lights)
    const pivotSet = new Set<THREE.Object3D>();
    for (const p of [
      builtRig.flSteer,
      builtRig.frSteer,
      builtRig.flSpin,
      builtRig.frSpin,
      builtRig.rlSpin,
      builtRig.rrSpin,
      builtRig.flSusp,
      builtRig.frSusp,
      builtRig.rlSusp,
      builtRig.rrSusp,
      builtRig.pedalCrank,
      builtRig.pedalLSpindle,
      builtRig.pedalRSpindle,
      builtRig.steeringWheel,
    ]) {
      if (p) pivotSet.add(p);
    }

    const tailSet = new Set(tailLightMeshNames);
    const excludeTail = (m: THREE.Mesh) => tailSet.has(m.name);

    const staticMerge = mergeStaticMeshesInContainer(
      cloned,
      pivotSet,
      excludeTail,
      builtRig.disposables
    );

    // Also merge same-material subparts inside rigid wheel/steer pivots (e.g. Huffy 36 spoke primitives)
    let beforeTotal = staticMerge.before;
    let afterTotal = staticMerge.after;
    for (const pivot of pivotSet) {
      const subExclude = new Set<THREE.Object3D>();
      for (const other of pivotSet) {
        if (other !== pivot) subExclude.add(other);
      }
      const res = mergeStaticMeshesInContainer(
        pivot,
        subExclude,
        excludeTail,
        builtRig.disposables
      );
      beforeTotal += res.before;
      afterTotal += res.after;
    }

    this.totalDrawCallsSaved += Math.max(0, beforeTotal - afterTotal);

    const entry: VehicleTemplateEntry = {
      key,
      url,
      kind,
      root: cloned,
      paths,
      tailLightMeshNames,
      mergedGeometries: builtRig.disposables,
      refCount: 0,
      drawCallsBeforeMerge: beforeTotal,
      drawCallsAfterMerge: afterTotal,
      sourceScene,
    };

    this.templates.set(key, entry);
    if (!assetManager.isAssetGpuReady(url)) {
      assetManager.markAssetState(url, 'cpu_ready');
    }
    this.syncStats();
    return entry;
  }

  /**
   * Queues predictive vehicle download/decode + frame-budgeted GPU preparation
   * (template build -> bounded texture upload -> async shader compile).
   */
  public schedulePreparation(
    url: string,
    kind: VehicleTemplateKind,
    priority: number,
    preloadFn?: (u: string) => void | Promise<unknown>
  ): void {
    if (!url || assetManager.isAssetGpuReady(url)) return;
    const key = `${kind}:${url}`;
    const existing = this.prepQueue.get(key);
    if (existing) {
      if (priority > existing.priority) existing.priority = priority;
      return;
    }

    this.prepQueue.set(key, {
      key,
      url,
      kind,
      priority,
      deferredFrames: 0,
      textures: [],
      texCursor: 0,
      texturesCollected: false,
      compiled: false,
      compiling: false,
    });

    if (!getDecodedGltfScene(url) && preloadFn) {
      assetManager.enqueueBackgroundLoad(url, priority, () => preloadFn(url));
    }
  }

  /**
   * Advances at most ONE bounded CPU or GPU preparation micro-step per frame
   * so vehicle encounters warm up smoothly without main-thread frame spikes.
   */
  public stepGpuPreparation(
    gl: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    frameDtSec: number
  ): void {
    if (this.prepQueue.size === 0) return;

    // Pick highest-priority task that has a decoded GLB scene ready (or template already built)
    let best: VehiclePrepTask | null = null;
    for (const task of this.prepQueue.values()) {
      if (task.compiling || task.compiled) continue;
      const hasReadyData = this.templates.has(task.key) || Boolean(getDecodedGltfScene(task.url));
      if (!hasReadyData) continue;
      if (!best || task.priority > best.priority) best = task;
    }
    if (!best) return;

    // Respect frame budget on fast devices while preventing starvation on slower (30-45 FPS) hardware
    if (frameDtSec > 0.018 && best.priority < 85) {
      best.deferredFrames += 1;
      if (best.deferredFrames < 6) return;
    }
    best.deferredFrames = 0;

    let entry = this.templates.get(best.key);
    if (!entry) {
      const sourceScene = getDecodedGltfScene(best.url);
      if (!sourceScene) return;
      const t0 = performance.now();
      entry = this.getOrBuildTemplate(best.url, best.kind, sourceScene);
      assetManager.markAssetState(best.url, 'cpu_ready', performance.now() - t0);
      best.textures = collectUniqueTextures(entry.root);
      best.texturesCollected = true;
      assetManager.markAssetState(best.url, 'gpu_scheduled');
      return; // 1 CPU rig + merge build max per frame
    }

    if (!best.texturesCollected) {
      best.textures = collectUniqueTextures(entry.root);
      best.texturesCollected = true;
      assetManager.markAssetState(best.url, 'gpu_scheduled');
    }

    // Upload at most 4 textures per frame via WebGLRenderer.initTexture
    if (best.texCursor < best.textures.length) {
      const initTex = (gl as THREE.WebGLRenderer & { initTexture?: (t: THREE.Texture) => void }).initTexture;
      let uploadedThisFrame = 0;
      while (best.texCursor < best.textures.length && uploadedThisFrame < 4) {
        const tex = best.textures[best.texCursor++];
        if (!this.uploadedTextures.has(tex)) {
          this.uploadedTextures.add(tex);
          initTex?.call(gl, tex);
          uploadedThisFrame++;
        }
      }
      if (best.texCursor < best.textures.length || uploadedThisFrame > 0) {
        return;
      }
    }

    // Compile all material shaders for this vehicle against the live scene lighting & fog
    best.compiling = true;
    const tCompile0 = performance.now();
    const glAsync = gl as THREE.WebGLRenderer & {
      compileAsync?: (o: THREE.Object3D, c: THREE.Camera, t?: THREE.Scene | null) => Promise<THREE.Object3D>;
    };
    const taskRef = best;
    const activeGen = this.generation;
    const finishCompile = () => {
      if (activeGen !== this.generation) return;
      taskRef.compiled = true;
      taskRef.compiling = false;
      assetManager.markAssetState(taskRef.url, 'gpu_ready', performance.now() - tCompile0);
      this.prepQueue.delete(taskRef.key);
    };

    if (typeof glAsync.compileAsync === 'function') {
      void glAsync
        .compileAsync(entry.root, camera, scene)
        .then(finishCompile)
        .catch(() => {
          taskRef.compiling = false;
          this.prepQueue.delete(taskRef.key);
        });
    } else {
      try {
        gl.compile(entry.root, camera, scene);
      } catch {
        // Ignore compilation error during background warm-up
      }
      finishCompile();
    }
  }

  /**
   * Acquires a lightweight transform clone of the pre-rigged + merged template.
   * Shares all BufferGeometries & static Materials safely under reference counting.
   */
  public acquireClone(
    url: string,
    kind: VehicleTemplateKind,
    sourceScene: THREE.Object3D
  ): ClonedVehicleRigInstance {
    const entry = this.getOrBuildTemplate(url, kind, sourceScene);
    entry.refCount += 1;
    this.activeClones += 1;
    assetManager.retainExternalAsset(url);
    assetManager.markAssetState(url, 'active');
    this.syncStats();

    const clonedRoot = entry.root.clone(true);
    const findGroup = (name?: string): THREE.Group | undefined =>
      name ? ((clonedRoot.getObjectByName(name) as THREE.Group) ?? undefined) : undefined;

    const rig: WheelPivotRig = {
      steerYUp: [],
      spinX: [],
      flSteer: findGroup(entry.paths.flSteerName),
      frSteer: findGroup(entry.paths.frSteerName),
      flSpin: findGroup(entry.paths.flSpinName),
      frSpin: findGroup(entry.paths.frSpinName),
      rlSpin: findGroup(entry.paths.rlSpinName),
      rrSpin: findGroup(entry.paths.rrSpinName),
      flSusp: findGroup(entry.paths.flSuspName),
      frSusp: findGroup(entry.paths.frSuspName),
      rlSusp: findGroup(entry.paths.rlSuspName),
      rrSusp: findGroup(entry.paths.rrSuspName),
      pedalCrank: findGroup(entry.paths.pedalCrankName),
      pedalLSpindle: findGroup(entry.paths.pedalLSpindleName),
      pedalRSpindle: findGroup(entry.paths.pedalRSpindleName),
      steeringWheel: findGroup(entry.paths.steeringWheelName),
      disposables: [],
    };

    const tailMats: THREE.MeshStandardMaterial[] = [];
    if (entry.tailLightMeshNames.length > 0) {
      const tailSet = new Set(entry.tailLightMeshNames);
      clonedRoot.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh && tailSet.has(m.name) && m.material && !Array.isArray(m.material)) {
          const clonedMat = (m.material as THREE.MeshStandardMaterial).clone();
          m.material = clonedMat;
          tailMats.push(clonedMat);
        }
      });
    }

    return {
      root: clonedRoot,
      templateKey: entry.key,
      rig,
      tailMats,
      fSuspBaseY: rig.flSusp?.position.y ?? 0,
      bSuspBaseY: rig.rlSusp?.position.y ?? 0,
      suspBaseY: [
        rig.flSusp?.position.y ?? 0,
        rig.frSusp?.position.y ?? 0,
        rig.rlSusp?.position.y ?? 0,
        rig.rrSusp?.position.y ?? 0,
      ],
    };
  }

  public releaseClone(instance: ClonedVehicleRigInstance | null | undefined): void {
    if (!instance) return;
    for (const mat of instance.tailMats) {
      mat.dispose();
    }
    const entry = this.templates.get(instance.templateKey);
    if (entry) {
      entry.refCount = Math.max(0, entry.refCount - 1);
      const remaining = assetManager.releaseExternalAsset(entry.url);
      if (remaining === 0) {
        assetManager.markAssetState(entry.url, 'cached');
      }
    }
    this.activeClones = Math.max(0, this.activeClones - 1);
    this.syncStats();
  }

  private disposeTemplate(entry: VehicleTemplateEntry): void {
    for (const geo of entry.mergedGeometries) {
      geo.dispose();
    }
    entry.mergedGeometries = [];
  }

  public getTemplateCount(): number {
    return this.templates.size;
  }

  public getActiveCloneCount(): number {
    return this.activeClones;
  }

  public getRefCount(key: string): number {
    return this.templates.get(key)?.refCount ?? 0;
  }

  public clearUnusedTemplates(): void {
    for (const [key, entry] of this.templates.entries()) {
      if (entry.refCount <= 0) {
        this.disposeTemplate(entry);
        this.templates.delete(key);
      }
    }
    this.syncStats();
  }

  public resetAll(): void {
    this.generation += 1;
    for (const entry of this.templates.values()) {
      this.disposeTemplate(entry);
    }
    this.templates.clear();
    this.prepQueue.clear();
    this.uploadedTextures = new WeakSet<THREE.Texture>();
    clearDecodedGltfScenes();
    this.activeClones = 0;
    this.totalDrawCallsSaved = 0;
    this.syncStats();
  }
}

export const vehicleTemplateCache = new VehicleTemplateCacheManager();
