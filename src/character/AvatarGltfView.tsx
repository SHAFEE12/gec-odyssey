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
}

const AvatarGltfInner: React.FC<Omit<AvatarGltfViewProps, 'fallback'>> = ({
  url,
  poseRef,
  scale = 0.94,
  animationLod = false,
  afterPose,
  facialStateRef,
}) => {
  const gltf = useGLTF(url);
  const cloned = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  const restRig = useMemo(() => buildAvatarBoneRig(cloned), [cloned]);
  const rigRef = useRef<AvatarBoneRig | null>(null);
  const facialRef = useRef<FacialAnimationController | null>(null);
  const defaultFacialRef = useRef<FacialDriverInput>(createDefaultFacialInput());
  const facialActiveRef = useRef(true);
  const scratchRef = useRef(createPoseScratch());
  const lodElapsed = useRef(0);
  const worldPosition = useRef(new THREE.Vector3());

  useEffect(() => {
    cloned.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        // Only body & outer clothing cast shadow (avoids shadow passes on tiny eyes/teeth/lashes)
        m.castShadow = m.name === 'Body_Mesh' || m.name === 'avaturn_look_0' || m.name === 'avaturn_body';
        m.receiveShadow = true;
        m.frustumCulled = false;
      }
    });

    const rig = restRig;
    rigRef.current = rig;
    const facial = new FacialAnimationController(cloned);
    facialRef.current = facial;
    // Apply pose immediately so the avatar never flashes a T-pose on its first rendered frame
    applyCharacterPoseToBoneRig(rig, poseRef.current, scratchRef.current);
    return () => {
      rigRef.current = null;
      facial.dispose();
      facialRef.current = null;
      // Skeleton clones own their GPU bone textures; meshes/materials/textures belong to useGLTF.
      const skeletons = new Set<THREE.Skeleton>();
      cloned.traverse(obj => {
        const mesh = obj as THREE.SkinnedMesh;
        if (mesh.isSkinnedMesh) skeletons.add(mesh.skeleton);
      });
      skeletons.forEach(skeleton => skeleton.dispose());
    };
  }, [cloned, poseRef, restRig]);

  useFrame(({ camera }, dt) => {
    const rig = rigRef.current;
    if (!rig) return;
    if (animationLod) {
      lodElapsed.current += dt;
      const distance = camera.position.distanceTo(cloned.getWorldPosition(worldPosition.current));
      const interval = distance > 40 ? 0.1 : distance > 20 ? 1 / 30 : 0;
      if (lodElapsed.current < interval) return;
      lodElapsed.current = 0;
    }
    applyCharacterPoseToBoneRig(rig, poseRef.current, scratchRef.current);
    const fInput = facialStateRef?.current ?? defaultFacialRef.current;
    const needsFacial =
      fInput.blinkingEnabled !== false ||
      fInput.isSpeaking ||
      fInput.emotion !== 'neutral' ||
      fInput.lookAtWorldPos !== null;
    if (needsFacial) {
      facialActiveRef.current = true;
      const voiceSample = fInput.isSpeaking ? audioManager.sampleVoiceLipSync() : undefined;
      facialRef.current?.update(dt, fInput, voiceSample);
    } else if (facialActiveRef.current) {
      facialActiveRef.current = false;
      facialRef.current?.resetToNeutral();
    }
    afterPose?.(cloned, dt);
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
      />
    </Suspense>
  </AvatarErrorBoundary>
);
