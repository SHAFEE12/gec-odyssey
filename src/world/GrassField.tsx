import React, { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { detectSurfaceId } from '../vehicles/surfacePhysics';
import { QUALITY_PRESETS, useGameStore } from '../state/gameStore';
import { simulationLoop } from '../engine/simulationLoop';

class GrassErrorBoundary extends Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  public state = { failed: false };
  public static getDerivedStateFromError() {
    return { failed: true };
  }
  public render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Builds a single natural 3-blade curved, tapered grass tuft geometry (18 triangles)
 * with base-to-tip vertex color shading so instanced tufts look organic rather than flat cones.
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const bladeAngles = [0, 1.25, 2.51, 3.77, 5.02];
  let vOffset = 0;

  for (let b = 0; b < bladeAngles.length; b++) {
    const ang = bladeAngles[b];
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const offsetX = cos * 0.075;
    const offsetZ = sin * 0.075;

    // 3 height segments -> wider natural lush curved blades
    const heights = [0, 0.11, 0.21, 0.30];
    const widths = [0.068, 0.052, 0.028, 0.004];
    const bends = [0, 0.03, 0.08, 0.15];
    const shades = [
      [0.26, 0.36, 0.18],
      [0.36, 0.50, 0.25],
      [0.48, 0.62, 0.32],
      [0.58, 0.72, 0.38],
    ];

    for (let s = 0; s < heights.length; s++) {
      const h = heights[s];
      const w = widths[s];
      const bend = bends[s];
      const px = offsetX + cos * bend;
      const pz = offsetZ + sin * bend;
      const sideX = -sin * w;
      const sideZ = cos * w;

      positions.push(px - sideX, h, pz - sideZ);
      positions.push(px + sideX, h, pz + sideZ);
      normals.push(0, 0.6, 0.8, 0, 0.6, 0.8);
      colors.push(...shades[s], ...shades[s]);

      if (s < heights.length - 1) {
        const i0 = vOffset + s * 2;
        const i1 = i0 + 1;
        const i2 = i0 + 2;
        const i3 = i0 + 3;
        indices.push(i0, i1, i2, i1, i3, i2);
      }
    }
    vOffset += heights.length * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function isValidGrassPoint(x: number, z: number): boolean {
  // Keep 3D tufts cleanly inside campus perimeter walls (never sprouting outside boundary wall)
  if (x < -101 || x > 101 || z < -92.5 || z > 72.0) return false;
  // Exclude asphalt roads, concrete plaza, curbs, pond, buildings, and soil pitch
  const surface = detectSurfaceId(x, z);
  if (surface !== 'grass') return false;
  // Admin block, plaza, parking bays & gate apron footprint (wide curb margin)
  if (x > -41 && x < 41 && z > 32 && z < 75.5) return false;
  // Library, Canteen, Hostel footprints
  if (x > -35 && x < 7 && z > -95 && z < -68) return false;
  if (x > 46 && x < 73 && z > 13 && z < 43) return false;
  if (x > 44 && x < 73 && z > -33 && z < 3) return false;
  // Badminton court & sports pitch margin
  if (x > 10.5 && x < 31.5 && z > 11.5 && z < 35.5) return false;
  // Ring road & approach road curb buffers
  if (Math.abs(Math.abs(x) - 42) < 4.5 && z > -68 && z < 72) return false;
  if (Math.abs(x) < 6.0 && z > 70) return false;
  if (Math.abs(z - 68) < 4.5 && Math.abs(x) < 48) return false;
  if (Math.abs(z + 64) < 4.5 && Math.abs(x) < 48) return false;
  if (Math.abs(z + 20) < 4.0 && Math.abs(x) < 44) return false;
  // Pond water + concrete rim
  if ((x + 14) * (x + 14) + (z + 43) * (z + 43) < 19.8 * 19.8) return false;
  return true;
}

/**
 * Instanced Poly Haven CC0 Bermuda grass tufts scattered selectively in close campus lawns.
 */
const BermudaGrassPatch: React.FC<{ count: number }> = ({ count }) => {
  const gltf = useGLTF('/assets/models/vegetation/grass_bermuda_01/grass_bermuda_01_1k.gltf');
  const meshRef = useRef<THREE.InstancedMesh>(null);

  const sample = useMemo(() => {
    let found: THREE.Mesh | null = null;
    gltf.scene.traverse((obj) => {
      if (!found && (obj as THREE.Mesh).isMesh) {
        found = obj as THREE.Mesh;
      }
    });
    return found as THREE.Mesh | null;
  }, [gltf.scene]);

  const points = useMemo(() => {
    const arr: { x: number; z: number; s: number; ry: number }[] = [];
    for (let i = 0; i < count * 2 && arr.length < count; i++) {
      const rx = Math.sin(i * 41.231 + 1.7) * 28411.123;
      const rz = Math.cos(i * 19.771 + 0.9) * 19321.987;
      const x = (rx - Math.floor(rx) - 0.5) * 120;
      const z = (rz - Math.floor(rz) - 0.5) * 120;
      if (isValidGrassPoint(x, z)) {
        arr.push({
          x,
          z,
          s: 1.6 + (i % 4) * 0.45,
          ry: (i * 1.41) % (Math.PI * 2),
        });
      }
    }
    return arr;
  }, [count]);

  useLayoutEffect(() => {
    if (!meshRef.current || !sample) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      dummy.position.set(p.x, 0.01, p.z);
      dummy.rotation.set(0, p.ry, 0);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [points, sample]);

  if (!sample || points.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[sample.geometry, sample.material, points.length]}
      receiveShadow
    />
  );
};

/**
 * Multi-tier instanced realistic grass field with curved tapered blades,
 * natural color variation, GPU vertex wind sway, and close/mid/far LOD.
 */
export const GrassField: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const preset = QUALITY_PRESETS[graphicsQuality];

  const closeRef = useRef<THREE.InstancedMesh>(null);
  const midRef = useRef<THREE.InstancedMesh>(null);
  const windUniformRef = useRef({ value: 0 });

  const tuftGeo = useMemo(() => createGrassTuftGeometry(), []);

  const tuftMat = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniformRef.current;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nuniform float uWindTime;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float hFactor = clamp(position.y * 2.4, 0.0, 1.0);
           vec4 wPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float gust = sin(uWindTime * 1.9 + wPos.x * 0.25 + wPos.z * 0.18) * 0.08 * hFactor;
           transformed.x += gust;
           transformed.z += gust * 0.45;`
        );
    };
    return mat;
  }, []);

  useEffect(() => {
    return () => {
      tuftGeo.dispose();
      tuftMat.dispose();
    };
  }, [tuftGeo, tuftMat]);

  const { closeTransforms, midTransforms } = useMemo(() => {
    const total = preset.grassCount;
    const closeTarget = Math.floor(total * 0.65);
    const midTarget = total - closeTarget;
    const close: { x: number; z: number; sx: number; sy: number; ry: number; color: THREE.Color }[] = [];
    const mid: { x: number; z: number; sx: number; sy: number; ry: number; color: THREE.Color }[] = [];

    const palette = [
      new THREE.Color('#4f6e37'),
      new THREE.Color('#5a7a40'),
      new THREE.Color('#466330'),
      new THREE.Color('#658547'),
      new THREE.Color('#54733a'),
    ];

    for (let i = 0; i < total * 3 && (close.length < closeTarget || mid.length < midTarget); i++) {
      const rx = Math.sin(i * 12.9898) * 43758.5453;
      const rz = Math.cos(i * 78.233) * 24634.6345;
      const fx = rx - Math.floor(rx);
      const fz = rz - Math.floor(rz);
      const x = (fx - 0.5) * 210;
      const z = (fz - 0.5) * 185 - 8;

      if (!isValidGrassPoint(x, z)) continue;

      const distCenter = Math.hypot(x, z - 12);
      const item = {
        x,
        z,
        sx: 0.9 + (i % 4) * 0.18,
        sy: 0.72 + (i % 6) * 0.14,
        ry: (i * 1.17) % (Math.PI * 2),
        color: palette[i % palette.length],
      };

      if (distCenter < 72 && close.length < closeTarget) {
        close.push(item);
      } else if (distCenter >= 72 && mid.length < midTarget) {
        mid.push({ ...item, sx: item.sx * 1.35, sy: item.sy * 0.9 });
      }
    }
    return { closeTransforms: close, midTransforms: mid };
  }, [preset.grassCount]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const apply = (
      mesh: THREE.InstancedMesh | null,
      list: typeof closeTransforms
    ) => {
      if (!mesh || list.length === 0) return;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        dummy.position.set(t.x, 0.0, t.z);
        dummy.rotation.set(0, t.ry, 0);
        dummy.scale.set(t.sx, t.sy, t.sx);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, t.color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    apply(closeRef.current, closeTransforms);
    apply(midRef.current, midTransforms);
  }, [closeTransforms, midTransforms]);

  const rootGroupRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    const vegEnabled = simulationLoop.isSubsystemEnabled('vegetation');
    if (rootGroupRef.current) rootGroupRef.current.visible = vegEnabled;
    if (!vegEnabled || phase !== 'playing' || !preset.windSway) return;
    const windSpeed = weatherMode === 'rain' ? 1.8 : weatherMode === 'cloudy' ? 1.35 : 1.0;
    windUniformRef.current.value += Math.min(delta, 0.05) * windSpeed;
  });

  const bermudaCount = graphicsQuality === 'low' ? 0 : graphicsQuality === 'medium' ? 80 : 180;

  return (
    <group ref={rootGroupRef} name="realistic-grass-field">
      {closeTransforms.length > 0 && (
        <instancedMesh
          ref={closeRef}
          args={[tuftGeo, tuftMat, closeTransforms.length]}
          receiveShadow
        />
      )}
      {midTransforms.length > 0 && (
        <instancedMesh
          ref={midRef}
          args={[tuftGeo, tuftMat, midTransforms.length]}
        />
      )}
      {bermudaCount > 0 && (
        <GrassErrorBoundary>
          <Suspense fallback={null}>
            <BermudaGrassPatch count={bermudaCount} />
          </Suspense>
        </GrassErrorBoundary>
      )}
    </group>
  );
};
