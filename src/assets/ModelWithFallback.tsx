import React, { Component, Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getCampusAsset } from './campusAssetRegistry';
import { extendMeshoptLoader } from './gltfLoaderConfig';
import { CharacterAnimationState } from '../character/characterTypes';
import {
  hasRiggedSkeleton,
  SkeletalAnimationController,
} from '../character/skeletalAnimationAdapter';

interface ErrorBoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ModelErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(): void {
    // Missing or failed GLB downloads silently fall back to procedural geometry
  }

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

interface GltfAssetProps {
  url: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  animationState?: CharacterAnimationState;
  animationSpeedScale?: number;
  clipOverrides?: Partial<Record<CharacterAnimationState, string>>;
}

const GltfModelMesh: React.FC<GltfAssetProps> = ({
  url,
  position,
  rotation,
  scale,
  animationState,
  animationSpeedScale = 1.0,
  clipOverrides,
}) => {
  const gltf = useGLTF(url, false, false, extendMeshoptLoader);
  const mixerCtrlRef = useRef<SkeletalAnimationController | null>(null);

  const isRigged = useMemo(() => hasRiggedSkeleton(gltf.scene), [gltf.scene]);
  const cloned = useMemo(
    () => (isRigged ? cloneSkinned(gltf.scene) : gltf.scene.clone(true)),
    [gltf.scene, isRigged]
  );

  // Initialize THREE.AnimationMixer only when GLB actually carries a skeleton + clips
  useEffect(() => {
    if (!isRigged || !gltf.animations || gltf.animations.length === 0) {
      mixerCtrlRef.current = null;
      return;
    }
    const ctrl = new SkeletalAnimationController(cloned, gltf.animations, clipOverrides);
    mixerCtrlRef.current = ctrl;
    if (animationState) {
      ctrl.setState(animationState, 0.12, animationSpeedScale);
    }
    return () => {
      ctrl.dispose();
      mixerCtrlRef.current = null;
    };
  }, [cloned, gltf.animations, isRigged, clipOverrides]);

  useEffect(() => {
    if (animationState && mixerCtrlRef.current) {
      mixerCtrlRef.current.setState(animationState, 0.18, animationSpeedScale);
    }
  }, [animationState, animationSpeedScale]);

  useFrame((_, delta) => {
    if (mixerCtrlRef.current) {
      mixerCtrlRef.current.update(delta);
    }
  });

  // Do NOT dispose geometries/materials here: Object3D.clone() and SkeletonUtils.clone()
  // share them with useGLTF's cache. Only dispose per-instance AnimationMixer above.

  return (
    <primitive
      object={cloned}
      position={position}
      rotation={rotation}
      scale={scale}
    />
  );
};

interface ModelWithFallbackProps {
  /** Stable asset ID from CAMPUS_ASSET_REGISTRY */
  assetId: string;
  /** Existing procedural geometry rendered when no GLB URL is configured or loading fails */
  fallback: React.ReactNode;
  /** Optional logical character animation state for rigged GLB models */
  animationState?: CharacterAnimationState;
  /** Optional playback speed scale for velocity-matched animations */
  animationSpeedScale?: number;
  /** Optional per-asset clip name override mapping */
  clipOverrides?: Partial<Record<CharacterAnimationState, string>>;
}

/**
 * Seamlessly renders an imported GLB/GLTF model when registered in
 * `CAMPUS_ASSET_REGISTRY` with a valid `modelUrl`. Automatically attaches a
 * `THREE.AnimationMixer` adapter if the GLB contains a skeleton and clips.
 * Falls back immediately to procedural geometry if unset, still loading, or failed.
 */
export const ModelWithFallback: React.FC<ModelWithFallbackProps> = ({
  assetId,
  fallback,
  animationState,
  animationSpeedScale,
  clipOverrides,
}) => {
  const entry = getCampusAsset(assetId);

  const targetUrl = entry?.optimizedUrl ?? entry?.modelUrl;
  if (!entry || !targetUrl) {
    return <>{fallback}</>;
  }

  return (
    <ModelErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <GltfModelMesh
          url={targetUrl}
          position={entry.transform.position}
          rotation={entry.transform.rotation}
          scale={entry.transform.scale}
          animationState={animationState}
          animationSpeedScale={animationSpeedScale}
          clipOverrides={clipOverrides}
        />
      </Suspense>
    </ModelErrorBoundary>
  );
};
