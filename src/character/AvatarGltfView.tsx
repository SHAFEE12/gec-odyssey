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
}

const AvatarGltfInner: React.FC<Omit<AvatarGltfViewProps, 'fallback'>> = ({
  url,
  poseRef,
  scale = 0.94,
}) => {
  const gltf = useGLTF(url);
  const cloned = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  const rigRef = useRef<AvatarBoneRig | null>(null);
  const scratchRef = useRef(createPoseScratch());

  useEffect(() => {
    cloned.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        // Only body & outer clothing cast shadow (avoids shadow passes on tiny eyes/teeth/lashes)
        m.castShadow = m.name === 'Body_Mesh' || m.name === 'avaturn_look_0';
        m.receiveShadow = true;
        m.frustumCulled = false;
      }
    });

    const rig = buildAvatarBoneRig(cloned);
    rigRef.current = rig;
    // Apply pose immediately so the avatar never flashes a T-pose on its first rendered frame
    applyCharacterPoseToBoneRig(rig, poseRef.current, scratchRef.current);
  }, [cloned, poseRef]);

  useFrame(() => {
    const rig = rigRef.current;
    if (!rig) return;
    applyCharacterPoseToBoneRig(rig, poseRef.current, scratchRef.current);
  });

  return <primitive object={cloned} scale={[scale, scale, scale]} />;
};

// Preload default player GLB so mounting a motorcycle/bicycle switches riders instantaneously
useGLTF.preload('/assets/models/model.glb');

/**
 * Renders the rigged humanoid GLB (`model.glb`) driven directly in bone-space
 * by GEC-ODYSSEY's CharacterPose solver.
 */
export const AvatarGltfView: React.FC<AvatarGltfViewProps> = ({
  url,
  poseRef,
  fallback,
  scale = 0.94,
}) => (
  <AvatarErrorBoundary fallback={fallback}>
    <Suspense fallback={fallback}>
      <AvatarGltfInner url={url} poseRef={poseRef} scale={scale} />
    </Suspense>
  </AvatarErrorBoundary>
);
