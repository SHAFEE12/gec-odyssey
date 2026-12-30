import React, { Component, Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as THREE from 'three';
import { CharacterPose } from './characterTypes';
import {
  applyCharacterPoseToBoneRig,
  AvatarBoneRig,
  buildAvatarBoneRig,
  createPoseScratch,
} from './avatarPoseSolver';
import {
  createDefaultFacialInput,
  FacialAnimationController,
  FacialDriverInput,
} from './facialAnimationDriver';
import { audioManager } from '../audio/audioManager';
import { assetManager } from '../assets/assetManager';
import { extendMeshoptLoader, resolveOptimizedAvatarUrl } from '../assets/gltfLoaderConfig';
import { simulationLoop } from '../engine/simulationLoop';
import { performanceBudget } from '../engine/performanceBudget';
import { attachSeatedClothSupport, SeatedClothController } from './seatedClothSupport';

function isHierarchyVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

class AvatarErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { failed: boolean }
> {
  public state = { failed: false };
  public static getDerivedStateFromError() {
    return { failed: true };
  }
  public render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

interface AvatarGltfViewProps {
  url: string;
  poseRef: React.MutableRefObject<CharacterPose>;
  fallback: React.ReactNode;
  scale?: number;
  animationLod?: boolean;
  afterPose?: (root: THREE.Object3D, dt: number) => void;
  facialStateRef?: React.MutableRefObject<FacialDriverInput>;
  /** World-space top Y of a bench/chair seat while seated so dress/skirt cloth drapes on top instead of clipping through. */
  seatedBenchTopY?: number | null;
}

const AvatarGltfInner: React.FC<Omit<AvatarGltfViewProps, 'fallback'>> = ({
  url,
  poseRef,
  scale = 0.94,
  animationLod = false,
  afterPose,
  facialStateRef,
  seatedBenchTopY = null,
}) => {
  const resolvedUrl = resolveOptimizedAvatarUrl(url);
  const gltf = useGLTF(resolvedUrl, false, false, extendMeshoptLoader);
  const cloned = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  const restRig = useMemo(() => buildAvatarBoneRig(cloned), [cloned]);
  const rigRef = useRef<AvatarBoneRig | null>(null);
  const facialRef = useRef<FacialAnimationController | null>(null);
  const clothSupportRef = useRef<SeatedClothController | null>(null);
  const defaultFacialRef = useRef<FacialDriverInput>(createDefaultFacialInput());
  const facialActiveRef = useRef(true);
  const scratchRef = useRef(createPoseScratch());
  const lodElapsed = useRef(0);
  const hasWorldPosRef = useRef(false);
  const worldPosition = useRef(new THREE.Vector3());

  useEffect(() => {
    assetManager.retainExternalAsset(resolvedUrl);
    simulationLoop.counters.animationMixers += 1;
    simulationLoop.counters.assetCache.avatarClonesActive += 1;
    cloned.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        // Only body & outer clothing cast shadow (avoids shadow passes on tiny eyes/teeth/lashes)
        m.castShadow = m.name === 'Body_Mesh' || m.name === 'avaturn_look_0' || m.name === 'avaturn_body';
        m.receiveShadow = true;
        if (m.geometry && !m.geometry.boundingSphere) {
          m.geometry.computeBoundingSphere();
          const bs = (m.geometry as THREE.BufferGeometry).boundingSphere;
          if (bs) {
            bs.radius *= 1.35;
          }
        }
        m.frustumCulled = true;
      }
    });

    const rig = restRig;
    rigRef.current = rig;
    const facial = new FacialAnimationController(cloned);
    facialRef.current = facial;
    const clothSupport = attachSeatedClothSupport(cloned);
    clothSupport.setSeatTopY(seatedBenchTopY);
    clothSupportRef.current = clothSupport;
    // Apply pose immediately so the avatar never flashes a T-pose on its first rendered frame
    applyCharacterPoseToBoneRig(rig, poseRef.current, scratchRef.current);
    return () => {
      simulationLoop.counters.animationMixers = Math.max(0, simulationLoop.counters.animationMixers - 1);
      simulationLoop.counters.assetCache.avatarClonesActive = Math.max(
        0,
        simulationLoop.counters.assetCache.avatarClonesActive - 1
      );
      rigRef.current = null;
      facial.dispose();
      facialRef.current = null;
      clothSupport.dispose();
      clothSupportRef.current = null;
      // Skeleton clones own their GPU bone textures; meshes/materials/textures belong to useGLTF.
      const skeletons = new Set<THREE.Skeleton>();
      cloned.traverse(obj => {
        const mesh = obj as THREE.SkinnedMesh;
        if (mesh.isSkinnedMesh) skeletons.add(mesh.skeleton);
      });
      skeletons.forEach(skeleton => skeleton.dispose());
      assetManager.releaseExternalAsset(resolvedUrl);
    };
  }, [cloned, poseRef, restRig, resolvedUrl]);

  useFrame(({ camera }, dt) => {
    const rig = rigRef.current;
    if (!rig || !isHierarchyVisible(cloned)) return;
    clothSupportRef.current?.setSeatTopY(seatedBenchTopY);
    if (animationLod) {
      lodElapsed.current += dt;
      // Read cached world translation from matrixWorld after initial mount to avoid
      // per-frame ancestor matrix traversals, using squared distance (no Math.sqrt).
      if (!hasWorldPosRef.current) {
        cloned.getWorldPosition(worldPosition.current);
        hasWorldPosRef.current = true;
      } else {
        const e = cloned.matrixWorld.elements;
        worldPosition.current.set(e[12], e[13], e[14]);
      }
      const distSq = camera.position.distanceToSquared(worldPosition.current);
      const budgetScale = performanceBudget.state.animationIntervalScale;
      const interval = (distSq > 1600 ? 0.1 : distSq > 400 ? 1 / 30 : 0) * budgetScale;
      if (lodElapsed.current < interval) return;
      lodElapsed.current = 0;
    }
    applyCharacterPoseToBoneRig(rig, poseRef.current, scratchRef.current);
    // Run layered FBX social clips & skeletal gaze tracking BEFORE facial eye look-at so
    // LeftEye/RightEye compute gaze relative to the final tracked Head world orientation.
    afterPose?.(cloned, dt);
    const fInput = facialStateRef?.current ?? defaultFacialRef.current;
    const needsFacial =
      fInput.blinkingEnabled !== false ||
      fInput.isSpeaking ||
      fInput.emotion !== 'neutral' ||
      fInput.lookAtWorldPos !== null;
    if (needsFacial) {
      facialActiveRef.current = true;
      if (fInput.lookAtWorldPos) {
        cloned.updateMatrixWorld(true);
      }
      const voiceSample = fInput.isSpeaking ? audioManager.sampleVoiceLipSync() : undefined;
      facialRef.current?.update(dt, fInput, voiceSample);
    } else if (facialActiveRef.current) {
      facialActiveRef.current = false;
      facialRef.current?.resetToNeutral();
    }
  });

  return <primitive object={cloned} scale={[scale, scale, scale]} />;
};


/**
 * Renders the rigged humanoid GLB (`model.glb`) driven directly in bone-space
 * by GEC-ODYSSEY's CharacterPose solver.
 */
export const AvatarGltfView: React.FC<AvatarGltfViewProps> = ({
  url,
  poseRef,
  fallback,
  scale = 0.94,
  animationLod = false,
  afterPose,
  facialStateRef,
  seatedBenchTopY = null,
}) => (
  <AvatarErrorBoundary fallback={fallback}>
    <Suspense fallback={fallback}>
      <AvatarGltfInner
        url={url}
        poseRef={poseRef}
        scale={scale}
        animationLod={animationLod}
        afterPose={afterPose}
        facialStateRef={facialStateRef}
        seatedBenchTopY={seatedBenchTopY}
      />
    </Suspense>
  </AvatarErrorBoundary>
);
