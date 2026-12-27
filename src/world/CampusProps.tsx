import React, { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { assetManager } from '../assets/assetManager';
import {
  BENCH_POSITIONS,
  LEAFY_TREE_POSITIONS,
  PALM_TREE_POSITIONS,
  STREETLIGHT_POSITIONS,
} from './campusLayout';
import { GrassField } from './GrassField';
import { QUALITY_PRESETS, useGameStore } from '../state/gameStore';

class VegetationErrorBoundary extends Component<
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

interface InstancedGltfPropProps {
  url: string;
  instances: { pos: [number, number, number]; scale: number; rotY: number }[];
  castShadow?: boolean;
}

/**
 * Extracts meshes from a Poly Haven CC0 glTF asset and renders all instances
 * via InstancedMesh (1 draw call per primitive across the whole campus).
 */
const InstancedGltfVegetation: React.FC<InstancedGltfPropProps> = ({
  url,
  instances,
  castShadow = true,
}) => {
  const gltf = useGLTF(url);

  const subMeshes = useMemo(() => {
    const out: { geometry: THREE.BufferGeometry; material: THREE.Material; localMatrix: THREE.Matrix4 }[] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.geometry) {
        out.push({
          geometry: m.geometry,
          material: Array.isArray(m.material) ? m.material[0] : m.material,
          localMatrix: m.matrixWorld.clone(),
        });
      }
    });
    return out;
  }, [gltf.scene]);

  const meshRefs = useRef<(THREE.InstancedMesh | null)[]>([]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const worldMat = new THREE.Matrix4();
    for (let mIdx = 0; mIdx < subMeshes.length; mIdx++) {
      const inst = meshRefs.current[mIdx];
      if (!inst) continue;
      for (let i = 0; i < instances.length; i++) {
        const it = instances[i];
        dummy.position.set(it.pos[0], it.pos[1], it.pos[2]);
        dummy.rotation.set(0, it.rotY, 0);
        dummy.scale.setScalar(it.scale);
        dummy.updateMatrix();
        worldMat.multiplyMatrices(dummy.matrix, subMeshes[mIdx].localMatrix);
        inst.setMatrixAt(i, worldMat);
      }
      inst.instanceMatrix.needsUpdate = true;
    }
  }, [subMeshes, instances]);

  return (
    <group>
      {subMeshes.map((sub, mIdx) => (
        <instancedMesh
          key={`${url}_${mIdx}`}
          ref={(el) => {
            meshRefs.current[mIdx] = el;
          }}
          args={[sub.geometry, sub.material, instances.length]}
          castShadow={castShadow}
          receiveShadow
        />
      ))}
    </group>
  );
};

export const CampusProps: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const period = useGameStore((s) => s.clockDisplay.period);
  const preset = QUALITY_PRESETS[graphicsQuality];

  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyRef = useRef<THREE.InstancedMesh>(null);
  const palmTrunkRef = useRef<THREE.InstancedMesh>(null);
  const palmCrownRef = useRef<THREE.InstancedMesh>(null);
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);
  const benchSeatRef = useRef<THREE.InstancedMesh>(null);
  const benchBackRef = useRef<THREE.InstancedMesh>(null);
  const dustbinRef = useRef<THREE.InstancedMesh>(null);

  const barkPbr = useMemo(
    () => assetManager.getPbrTextureSet('bark_brown_02', 2, 4, preset.anisotropy),
    [preset.anisotropy]
  );

  // Realistic CC0 Poly Haven shrubs & ferns strictly inside landscaped soil planters & lawn borders (never on bare concrete!)
  const planterBeds = useMemo(
    () => [
      { pos: [-26.5, 0.11, 45.1] as [number, number, number], size: [6.4, 0.22, 1.6] as [number, number, number] },
      { pos: [26.5, 0.11, 45.1] as [number, number, number], size: [6.4, 0.22, 1.6] as [number, number, number] },
      { pos: [-39.6, 0.11, 56] as [number, number, number], size: [1.8, 0.22, 7.0] as [number, number, number] },
      { pos: [39.6, 0.11, 56] as [number, number, number], size: [1.8, 0.22, 7.0] as [number, number, number] },
    ],
    []
  );

  const shrub02Instances = useMemo(
    () => [
      { pos: [-27.8, 0.12, 45.1] as [number, number, number], scale: 1.05, rotY: 0.4 },
      { pos: [27.8, 0.12, 45.1] as [number, number, number], scale: 1.1, rotY: 1.8 },
      { pos: [-39.6, 0.12, 54.0] as [number, number, number], scale: 1.15, rotY: 2.5 },
      { pos: [39.6, 0.12, 54.0] as [number, number, number], scale: 1.05, rotY: 0.9 },
      { pos: [-16, 0, -25] as [number, number, number], scale: 1.2, rotY: 3.1 },
      { pos: [4, 0, -40] as [number, number, number], scale: 1.15, rotY: 1.2 },
    ],
    []
  );

  const shrub04Instances = useMemo(
    () => [
      { pos: [-25.0, 0.12, 45.1] as [number, number, number], scale: 2.0, rotY: 0.2 },
      { pos: [25.0, 0.12, 45.1] as [number, number, number], scale: 2.0, rotY: 1.9 },
      { pos: [-10, 0, -25] as [number, number, number], scale: 2.0, rotY: 2.7 },
      { pos: [-32, 0, -40] as [number, number, number], scale: 2.3, rotY: 0.8 },
      { pos: [-39.6, 0.12, 58.2] as [number, number, number], scale: 1.8, rotY: 1.1 },
      { pos: [39.6, 0.12, 58.2] as [number, number, number], scale: 1.8, rotY: 2.4 },
    ],
    []
  );

  const fernInstances = useMemo(
    () => [
      { pos: [-30, 0, -35] as [number, number, number], scale: 1.4, rotY: 0.5 },
      { pos: [-29, 0, -48] as [number, number, number], scale: 1.5, rotY: 1.6 },
      { pos: [-2, 0, -56] as [number, number, number], scale: 1.3, rotY: 2.8 },
      { pos: [2, 0, -32] as [number, number, number], scale: 1.4, rotY: 0.9 },
      { pos: [-18, 0, -61] as [number, number, number], scale: 1.5, rotY: 2.1 },
      { pos: [-24, 0, -27] as [number, number, number], scale: 1.3, rotY: 3.6 },
    ],
    []
  );

  const dustbinPositions: [number, number, number][] = useMemo(
    () => [
      [-7.2, 0, 70],
      [7.2, 0, 70],
      [-8.5, 0, 48],
      [8.5, 0, 48],
      [47.5, 0, 24],
      [48.5, 0, -12],
    ],
    []
  );

  // Organic crossed-card foliage cluster geometry (eliminates cartoon lollipop spheres!)
  const canopyClusterCount = LEAFY_TREE_POSITIONS.length * 10;
  const branchRef = useRef<THREE.InstancedMesh>(null);
  const benchShadowRef = useRef<THREE.InstancedMesh>(null);
  const contactShadowTex = useMemo(() => assetManager.getContactShadowTexture(), []);
  const leafTex = useMemo(() => assetManager.getLeafClusterTexture(), []);
  const palmFrondTex = useMemo(() => assetManager.getPalmFrondTexture(), []);
  const canopyGeo = useMemo(() => {
    const planeA = new THREE.PlaneGeometry(2.5, 2.3);
    const planeB = new THREE.PlaneGeometry(2.5, 2.3);
    planeB.rotateY(Math.PI / 2);
    const planeC = new THREE.PlaneGeometry(2.3, 2.3);
    planeC.rotateX(Math.PI / 2.6);
    planeC.rotateY(Math.PI / 4);
    // Merge into 1 multi-card volumetric leaf cluster (only 6 tris total!)
    const merged = new THREE.BufferGeometry();
    const parts = [planeA, planeB, planeC].map((g) => (g.index ? g.toNonIndexed() : g));
    const totalVerts = parts.reduce((acc, g) => acc + g.attributes.position.count, 0);
    const posArr = new Float32Array(totalVerts * 3);
    const normArr = new Float32Array(totalVerts * 3);
    const uvArr = new Float32Array(totalVerts * 2);
    let vo = 0;
    for (const g of parts) {
      const p = g.attributes.position;
      const n = g.attributes.normal;
      const u = g.attributes.uv;
      posArr.set(p.array as Float32Array, vo * 3);
      normArr.set(n.array as Float32Array, vo * 3);
      uvArr.set(u.array as Float32Array, vo * 2);
      vo += p.count;
      g.dispose();
    }
    planeA.dispose();
    planeB.dispose();
    planeC.dispose();
    merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    return merged;
  }, []);
  const palmCrownCount = PALM_TREE_POSITIONS.length * 7;
  const palmFrondGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1.15, 2.8, 1, 3);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = (y + 1.4) / 2.8; // 0 at crown base -> 1 at tip
      pos.setY(i, t * 2.4 - t * t * 1.15);
      pos.setZ(i, t * 1.8);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  useEffect(() => () => {
    canopyGeo.dispose();
    palmFrondGeo.dispose();
  }, [canopyGeo, palmFrondGeo]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    // Leafy trees with bark PBR trunks, angled branching limbs, and crossed foliage cards
    if (trunkRef.current && canopyRef.current) {
      const foliageColors = [
        new THREE.Color('#8ba870'),
        new THREE.Color('#9ab87d'),
        new THREE.Color('#7c9963'),
        new THREE.Color('#a7c285'),
      ];
      const clusterOffsets: [number, number, number, number][] = [
        [0, 5.1, 0, 1.18],
        [-1.05, 4.4, 0.65, 0.92],
        [1.05, 4.5, -0.55, 0.95],
        [0.25, 4.3, 1.05, 0.88],
        [-0.7, 4.8, -0.85, 0.9],
        [0.85, 4.9, 0.75, 0.86],
        [-1.35, 3.85, -0.1, 0.78],
        [1.3, 3.9, 0.25, 0.78],
        [0.0, 5.55, -0.2, 0.92],
        [-0.35, 3.95, 1.25, 0.74],
      ];

      LEAFY_TREE_POSITIONS.forEach(([x, y, z], i) => {
        const scale = 0.88 + ((i * 7) % 5) * 0.11;
        dummy.position.set(x, y + 1.85 * scale, z);
        dummy.rotation.set(0, (i * 0.8) % Math.PI, 0);
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(i, dummy.matrix);

        const rotBase = (i * 1.37) % (Math.PI * 2);
        const cos = Math.cos(rotBase);
        const sin = Math.sin(rotBase);

        if (branchRef.current) {
          for (let b = 0; b < 3; b++) {
            const bAng = rotBase + (b * Math.PI * 2) / 3;
            dummy.position.set(
              x + Math.cos(bAng) * 0.42 * scale,
              y + 3.45 * scale,
              z + Math.sin(bAng) * 0.42 * scale
            );
            dummy.rotation.set(Math.sin(bAng) * 0.58, 0, -Math.cos(bAng) * 0.58);
            dummy.scale.set(scale, scale, scale);
            dummy.updateMatrix();
            branchRef.current.setMatrixAt(i * 3 + b, dummy.matrix);
          }
        }

        for (let c = 0; c < 10; c++) {
          const [ox, oy, oz, cs] = clusterOffsets[c];
          const wx = x + (ox * cos - oz * sin) * scale;
          const wz = z + (ox * sin + oz * cos) * scale;
          dummy.position.set(wx, y + oy * scale, wz);
          dummy.rotation.set(((c % 3) - 1) * 0.22, rotBase + c * 0.72, ((c % 2) - 0.5) * 0.18);
          dummy.scale.setScalar(scale * cs);
          dummy.updateMatrix();
          const idx = i * 10 + c;
          canopyRef.current!.setMatrixAt(idx, dummy.matrix);
          canopyRef.current!.setColorAt(idx, foliageColors[(i + c) % foliageColors.length]);
        }
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      if (branchRef.current) branchRef.current.instanceMatrix.needsUpdate = true;
      canopyRef.current.instanceMatrix.needsUpdate = true;
      if (canopyRef.current.instanceColor) canopyRef.current.instanceColor.needsUpdate = true;
    }

    // Palm trees with natural arching frond cards
    if (palmTrunkRef.current && palmCrownRef.current) {
      PALM_TREE_POSITIONS.forEach(([x, y, z], i) => {
        const h = 0.9 + (i % 4) * 0.18;
        dummy.position.set(x, y + 4.5 * h, z);
        dummy.rotation.set(0.03 * ((i % 3) - 1), i * 0.9, 0.02 * ((i % 2) - 0.5));
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        palmTrunkRef.current!.setMatrixAt(i, dummy.matrix);

        for (let f = 0; f < 7; f++) {
          const fYaw = i * 0.7 + (f * Math.PI * 2) / 7;
          dummy.position.set(x, y + 8.85 * h, z);
          dummy.rotation.set((f % 2) * 0.18 - 0.05, fYaw, 0);
          dummy.scale.setScalar(1.0 + (f % 2) * 0.15);
          dummy.updateMatrix();
          palmCrownRef.current!.setMatrixAt(i * 7 + f, dummy.matrix);
        }
      });
      palmTrunkRef.current.instanceMatrix.needsUpdate = true;
      palmCrownRef.current.instanceMatrix.needsUpdate = true;
    }

    // Bench soft ground contact shadows
    if (benchShadowRef.current) {
      BENCH_POSITIONS.forEach(({ pos: [x, y, z], rotY }, i) => {
        dummy.position.set(x, y + 0.038, z - Math.cos(rotY) * 0.05);
        dummy.rotation.set(-Math.PI / 2, 0, rotY);
        dummy.scale.set(2.5, 1.35, 1);
        dummy.updateMatrix();
        benchShadowRef.current!.setMatrixAt(i, dummy.matrix);
      });
      benchShadowRef.current.instanceMatrix.needsUpdate = true;
    }

    // Streetlights
    if (poleRef.current && lampHeadRef.current) {
      STREETLIGHT_POSITIONS.forEach(({ pos: [x, y, z], rotY }, i) => {
        dummy.position.set(x, y + 2.8, z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleRef.current!.setMatrixAt(i, dummy.matrix);

        const offsetX = Math.sin(rotY) * 0.65;
        const offsetZ = Math.cos(rotY) * 0.65;
        dummy.position.set(x + offsetX, y + 5.5, z + offsetZ);
        dummy.rotation.set(0, rotY, 0);
        dummy.updateMatrix();
        lampHeadRef.current!.setMatrixAt(i, dummy.matrix);
      });
      poleRef.current.instanceMatrix.needsUpdate = true;
      lampHeadRef.current.instanceMatrix.needsUpdate = true;
    }

    // Benches
    if (benchSeatRef.current && benchBackRef.current) {
      BENCH_POSITIONS.forEach(({ pos: [x, y, z], rotY }, i) => {
        dummy.position.set(x, y + 0.48, z);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        benchSeatRef.current!.setMatrixAt(i, dummy.matrix);

        const backX = x - Math.sin(rotY) * 0.28;
        const backZ = z - Math.cos(rotY) * 0.28;
        dummy.position.set(backX, y + 0.85, backZ);
        dummy.rotation.set(-0.12, rotY, 0);
        dummy.updateMatrix();
        benchBackRef.current!.setMatrixAt(i, dummy.matrix);
      });
      benchSeatRef.current.instanceMatrix.needsUpdate = true;
      benchBackRef.current.instanceMatrix.needsUpdate = true;
    }

    // Dustbins
    if (dustbinRef.current) {
      dustbinPositions.forEach(([x, y, z], i) => {
        dummy.position.set(x, y + 0.42, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dustbinRef.current!.setMatrixAt(i, dummy.matrix);
      });
      dustbinRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [dustbinPositions]);

  return (
    <group>
      {/* Realistic Multi-Blade GPU-Wind Instanced Grass Field */}
      <GrassField />

      {/* Landscaped Brick/Concrete Planter Beds along Plaza Edges */}
      {planterBeds.map((bed, idx) => (
        <group key={`planter_${idx}`} position={bed.pos}>
          <mesh receiveShadow castShadow>
            <boxGeometry args={bed.size} />
            <meshStandardMaterial color="#8f7e6e" roughness={0.88} />
          </mesh>
          <mesh position={[0, bed.size[1] * 0.45, 0]} receiveShadow>
            <boxGeometry args={[bed.size[0] - 0.25, 0.04, bed.size[2] - 0.25]} />
            <meshStandardMaterial color="#463526" roughness={0.95} />
          </mesh>
        </group>
      ))}

      {/* Instanced Leafy Trees (CC0 Bark PBR + Forked Limbs + Crossed-Card Leaf Clusters) */}
      <instancedMesh
        ref={trunkRef}
        args={[undefined, undefined, LEAFY_TREE_POSITIONS.length]}
        castShadow
        receiveShadow
      >
        <cylinderGeometry args={[0.19, 0.36, 3.8, 8]} />
        <meshStandardMaterial
          map={barkPbr.map}
          normalMap={barkPbr.normalMap ?? undefined}
          roughnessMap={barkPbr.roughnessMap ?? undefined}
          color="#a88b72"
          roughness={0.92}
        />
      </instancedMesh>
      <instancedMesh
        ref={branchRef}
        args={[undefined, undefined, LEAFY_TREE_POSITIONS.length * 3]}
        castShadow
        receiveShadow
      >
        <cylinderGeometry args={[0.08, 0.14, 1.6, 6]} />
        <meshStandardMaterial
          map={barkPbr.map}
          normalMap={barkPbr.normalMap ?? undefined}
          color="#9e826a"
          roughness={0.92}
        />
      </instancedMesh>
      <instancedMesh
        ref={canopyRef}
        args={[canopyGeo, undefined, canopyClusterCount]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          map={leafTex}
          alphaTest={0.36}
          side={THREE.DoubleSide}
          roughness={0.84}
        />
      </instancedMesh>

      {/* Instanced Bihar Palm Trees */}
      <instancedMesh
        ref={palmTrunkRef}
        args={[undefined, undefined, PALM_TREE_POSITIONS.length]}
        castShadow
      >
        <cylinderGeometry args={[0.16, 0.3, 9, 7]} />
        <meshStandardMaterial
          map={barkPbr.map}
          normalMap={barkPbr.normalMap ?? undefined}
          color="#9e8770"
          roughness={0.92}
        />
      </instancedMesh>
      <instancedMesh
        ref={palmCrownRef}
        args={[palmFrondGeo, undefined, palmCrownCount]}
        castShadow
      >
        <meshStandardMaterial
          map={palmFrondTex}
          alphaTest={0.34}
          side={THREE.DoubleSide}
          roughness={0.8}
        />
      </instancedMesh>

      {/* Real CC0 Poly Haven Shrubs & Ferns (Instanced GLTF) */}
      <VegetationErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <InstancedGltfVegetation
            url="/assets/models/vegetation/shrub_02/shrub_02_1k.gltf"
            instances={shrub02Instances}
            castShadow={preset.shadows}
          />
          <InstancedGltfVegetation
            url="/assets/models/vegetation/shrub_04/shrub_04_1k.gltf"
            instances={shrub04Instances}
            castShadow={preset.shadows}
          />
          <InstancedGltfVegetation
            url="/assets/models/vegetation/fern_02/fern_02_1k.gltf"
            instances={fernInstances}
            castShadow={false}
          />
        </Suspense>
      </VegetationErrorBoundary>

      {/* Instanced Streetlights */}
      <instancedMesh
        ref={poleRef}
        args={[undefined, undefined, STREETLIGHT_POSITIONS.length]}
        castShadow
      >
        <cylinderGeometry args={[0.08, 0.12, 5.6, 8]} />
        <meshStandardMaterial color="#656d75" metalness={0.65} roughness={0.35} />
      </instancedMesh>
      <instancedMesh
        ref={lampHeadRef}
        args={[undefined, undefined, STREETLIGHT_POSITIONS.length]}
      >
        <boxGeometry args={[0.45, 0.16, 0.9]} />
        <meshStandardMaterial
          color="#fff4d6"
          emissive="#ffdca8"
          emissiveIntensity={period === 'night' ? 2.2 : period === 'evening' ? 1.4 : 0.25}
          roughness={0.3}
        />
      </instancedMesh>

      {/* Instanced Campus Dustbins */}
      <instancedMesh ref={dustbinRef} args={[undefined, undefined, dustbinPositions.length]} castShadow>
        <cylinderGeometry args={[0.24, 0.2, 0.84, 8]} />
        <meshStandardMaterial color="#15803d" roughness={0.48} metalness={0.22} />
      </instancedMesh>

      {/* Instanced Campus Benches */}
      <instancedMesh
        ref={benchSeatRef}
        args={[undefined, undefined, BENCH_POSITIONS.length]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[2.0, 0.12, 0.65]} />
        <meshStandardMaterial color="#875232" roughness={0.78} />
      </instancedMesh>
      <instancedMesh
        ref={benchBackRef}
        args={[undefined, undefined, BENCH_POSITIONS.length]}
        castShadow
      >
        <boxGeometry args={[2.0, 0.52, 0.1]} />
        <meshStandardMaterial color="#704126" roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={benchShadowRef} args={[undefined, undefined, BENCH_POSITIONS.length]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={contactShadowTex} transparent opacity={0.72} depthWrite={false} />
      </instancedMesh>

      {/* Physics Colliders for Trees, Streetlights, and Benches */}
      <RigidBody type="fixed" colliders={false}>
        {LEAFY_TREE_POSITIONS.map(([x, , z], i) => (
          <CuboidCollider key={`t_${i}`} args={[0.35, 2, 0.35]} position={[x, 2, z]} />
        ))}
        {STREETLIGHT_POSITIONS.map(({ pos: [x, , z] }, i) => (
          <CuboidCollider key={`s_${i}`} args={[0.2, 2.8, 0.2]} position={[x, 2.8, z]} />
        ))}
        {BENCH_POSITIONS.map(({ pos: [x, , z], rotY }, i) => (
          <CuboidCollider
            key={`b_${i}`}
            args={[1.0, 0.5, 0.4]}
            position={[x, 0.5, z]}
            rotation={[0, rotY, 0]}
          />
        ))}
      </RigidBody>
    </group>
  );
};
