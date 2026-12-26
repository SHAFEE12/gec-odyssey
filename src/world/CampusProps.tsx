import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import {
  BENCH_POSITIONS,
  LEAFY_TREE_POSITIONS,
  PALM_TREE_POSITIONS,
  STREETLIGHT_POSITIONS,
} from './campusLayout';
import { QUALITY_PRESETS, useGameStore } from '../state/gameStore';

export const CampusProps: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const preset = QUALITY_PRESETS[graphicsQuality];

  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyRef = useRef<THREE.InstancedMesh>(null);
  const palmTrunkRef = useRef<THREE.InstancedMesh>(null);
  const palmCrownRef = useRef<THREE.InstancedMesh>(null);
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);
  const benchSeatRef = useRef<THREE.InstancedMesh>(null);
  const benchBackRef = useRef<THREE.InstancedMesh>(null);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const bushRef = useRef<THREE.InstancedMesh>(null);
  const dustbinRef = useRef<THREE.InstancedMesh>(null);
  const period = useGameStore((s) => s.clockDisplay.period);

  const bushPositions: [number, number, number][] = useMemo(
    () => [
      [-12, 0, 55],
      [-15, 0, 55],
      [12, 0, 55],
      [15, 0, 55],
      [-28, 0, 48],
      [28, 0, 48],
      [-16, 0, -25],
      [-10, 0, -25],
      [4, 0, -40],
      [-32, 0, -40],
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

  const grassTransforms = useMemo(() => {
    const count = preset.grassCount;
    const arr: { x: number; z: number; scaleY: number; rotY: number }[] = [];
    for (let i = 0; i < count; i++) {
      // Deterministic pseudo-random scatter around green campus areas
      const rx = Math.sin(i * 12.9898) * 43758.5453;
      const rz = Math.cos(i * 78.233) * 24634.6345;
      const fx = rx - Math.floor(rx);
      const fz = rz - Math.floor(rz);
      const x = (fx - 0.5) * 195;
      const z = (fz - 0.5) * 165 - 10;
      // Avoid placing grass inside the main academic building or plaza
      const inAdmin = x > -39 && x < 39 && z > -15 && z < 71;
      const inPond = (x + 14) * (x + 14) + (z + 43) * (z + 43) < 19 * 19;
      if (!inAdmin && !inPond) {
        arr.push({
          x,
          z,
          scaleY: 0.65 + (i % 5) * 0.14,
          rotY: (i * 1.17) % (Math.PI * 2),
        });
      }
    }
    return arr;
  }, [preset.grassCount]);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    // Leafy trees
    if (trunkRef.current && canopyRef.current) {
      LEAFY_TREE_POSITIONS.forEach(([x, y, z], i) => {
        const scale = 0.85 + ((i * 7) % 5) * 0.12;
        dummy.position.set(x, y + 1.8 * scale, z);
        dummy.rotation.set(0, (i * 0.8) % Math.PI, 0);
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, y + 4.4 * scale, z);
        dummy.scale.set(scale * 1.1, scale * 0.95, scale * 1.1);
        dummy.updateMatrix();
        canopyRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      canopyRef.current.instanceMatrix.needsUpdate = true;
    }

    // Palm trees
    if (palmTrunkRef.current && palmCrownRef.current) {
      PALM_TREE_POSITIONS.forEach(([x, y, z], i) => {
        const h = 0.9 + (i % 4) * 0.18;
        dummy.position.set(x, y + 4.5 * h, z);
        dummy.rotation.set(0.03 * ((i % 3) - 1), i * 0.9, 0.02 * ((i % 2) - 0.5));
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        palmTrunkRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, y + 9.1 * h, z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(1.2, 0.75, 1.2);
        dummy.updateMatrix();
        palmCrownRef.current!.setMatrixAt(i, dummy.matrix);
      });
      palmTrunkRef.current.instanceMatrix.needsUpdate = true;
      palmCrownRef.current.instanceMatrix.needsUpdate = true;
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

    // Bushes
    if (bushRef.current) {
      bushPositions.forEach(([x, y, z], i) => {
        dummy.position.set(x, y + 0.45, z);
        dummy.rotation.set(0, i * 0.7, 0);
        dummy.scale.set(1.1, 0.75, 1.1);
        dummy.updateMatrix();
        bushRef.current!.setMatrixAt(i, dummy.matrix);
      });
      bushRef.current.instanceMatrix.needsUpdate = true;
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
  }, [bushPositions, dustbinPositions]);

  useLayoutEffect(() => {
    if (!grassRef.current) return;
    const dummy = new THREE.Object3D();
    grassTransforms.forEach((g, i) => {
      dummy.position.set(g.x, 0.22 * g.scaleY, g.z);
      dummy.rotation.set(0, g.rotY, 0);
      dummy.scale.set(1, g.scaleY, 1);
      dummy.updateMatrix();
      grassRef.current!.setMatrixAt(i, dummy.matrix);
    });
    grassRef.current.instanceMatrix.needsUpdate = true;
  }, [grassTransforms]);

  return (
    <group>
      {/* Instanced Leafy Trees */}
      <instancedMesh
        ref={trunkRef}
        args={[undefined, undefined, LEAFY_TREE_POSITIONS.length]}
        castShadow
        receiveShadow
      >
        <cylinderGeometry args={[0.22, 0.35, 3.6, 7]} />
        <meshStandardMaterial color="#5c422c" roughness={0.95} />
      </instancedMesh>
      <instancedMesh
        ref={canopyRef}
        args={[undefined, undefined, LEAFY_TREE_POSITIONS.length]}
        castShadow
        receiveShadow
      >
        <dodecahedronGeometry args={[2.2, 1]} />
        <meshStandardMaterial color="#346e2b" roughness={0.85} />
      </instancedMesh>

      {/* Instanced Bihar Palm Trees */}
      <instancedMesh
        ref={palmTrunkRef}
        args={[undefined, undefined, PALM_TREE_POSITIONS.length]}
        castShadow
      >
        <cylinderGeometry args={[0.18, 0.3, 9, 6]} />
        <meshStandardMaterial color="#6e5a44" roughness={0.95} />
      </instancedMesh>
      <instancedMesh
        ref={palmCrownRef}
        args={[undefined, undefined, PALM_TREE_POSITIONS.length]}
        castShadow
      >
        <coneGeometry args={[2.2, 2.4, 6]} />
        <meshStandardMaterial color="#3f7a32" roughness={0.85} />
      </instancedMesh>

      {/* Instanced Streetlights */}
      <instancedMesh
        ref={poleRef}
        args={[undefined, undefined, STREETLIGHT_POSITIONS.length]}
        castShadow
      >
        <cylinderGeometry args={[0.08, 0.12, 5.6, 8]} />
        <meshStandardMaterial color="#656d75" metalness={0.6} roughness={0.4} />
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

      {/* Instanced Landscaping Bushes */}
      <instancedMesh ref={bushRef} args={[undefined, undefined, bushPositions.length]} castShadow>
        <dodecahedronGeometry args={[0.7, 0]} />
        <meshStandardMaterial color="#3c7a32" roughness={0.88} />
      </instancedMesh>

      {/* Instanced Campus Dustbins */}
      <instancedMesh ref={dustbinRef} args={[undefined, undefined, dustbinPositions.length]} castShadow>
        <cylinderGeometry args={[0.24, 0.2, 0.84, 8]} />
        <meshStandardMaterial color="#15803d" roughness={0.5} metalness={0.2} />
      </instancedMesh>

      {/* Instanced Campus Benches */}
      <instancedMesh
        ref={benchSeatRef}
        args={[undefined, undefined, BENCH_POSITIONS.length]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[2.0, 0.12, 0.65]} />
        <meshStandardMaterial color="#875232" roughness={0.8} />
      </instancedMesh>
      <instancedMesh
        ref={benchBackRef}
        args={[undefined, undefined, BENCH_POSITIONS.length]}
        castShadow
      >
        <boxGeometry args={[2.0, 0.52, 0.1]} />
        <meshStandardMaterial color="#704126" roughness={0.8} />
      </instancedMesh>

      {/* Instanced Grass Tufts */}
      {grassTransforms.length > 0 && (
        <instancedMesh
          ref={grassRef}
          args={[undefined, undefined, grassTransforms.length]}
        >
          <coneGeometry args={[0.18, 0.45, 4]} />
          <meshStandardMaterial color="#4c8338" roughness={0.95} />
        </instancedMesh>
      )}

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
