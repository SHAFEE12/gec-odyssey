import React, { Component, Suspense, useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import { getCampusAsset } from './campusAssetRegistry';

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
}

const GltfModelMesh: React.FC<GltfAssetProps> = ({ url, position, rotation, scale }) => {
  const gltf = useGLTF(url);
  const cloned = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

  useEffect(() => {
    return () => {
      // Release cloned scene references when unloaded
      cloned.traverse((obj) => {
        if ('geometry' in obj && obj.geometry && typeof (obj.geometry as { dispose?: () => void }).dispose === 'function') {
          (obj.geometry as { dispose: () => void }).dispose();
        }
      });
    };
  }, [cloned]);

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
}

/**
 * Seamlessly renders an imported GLB/GLTF model when registered in
 * `CAMPUS_ASSET_REGISTRY` with a valid `modelUrl`. Falls back immediately
 * to the existing procedural geometry if unset, still loading, or failed.
 */
export const ModelWithFallback: React.FC<ModelWithFallbackProps> = ({ assetId, fallback }) => {
  const entry = getCampusAsset(assetId);

  if (!entry || !entry.modelUrl) {
    return <>{fallback}</>;
  }

  return (
    <ModelErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <GltfModelMesh
          url={entry.modelUrl}
          position={entry.transform.position}
          rotation={entry.transform.rotation}
          scale={entry.transform.scale}
        />
      </Suspense>
    </ModelErrorBoundary>
  );
};
