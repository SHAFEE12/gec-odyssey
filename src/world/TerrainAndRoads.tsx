import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { CuboidCollider, CylinderCollider, RigidBody, TrimeshCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { assetManager } from '../assets/assetManager';
import { QUALITY_PRESETS, useGameStore } from '../state/gameStore';
import { PondWater } from './PondWater';
import { buildMergedBoxGeometry } from './StaticBatch';
import {
  getPondBedHeightLocal,
  POND_CENTER_X,
  POND_CENTER_Z,
  POND_CUTOUT_HALF,
  POND_RADIUS,
  POND_RIM_OUTER_RADIUS,
  POND_WATER_Y,
} from './pondPhysics';

const GHAT_STEPS = [
  { zOffset: 17.0, topY: 0.1, height: 0.24, depth: 1.0 },
  { zOffset: 16.1, topY: 0.0, height: 0.28, depth: 0.95 },
  { zOffset: 15.2, topY: -0.14, height: 0.34, depth: 0.95 },
  { zOffset: 14.3, topY: -0.29, height: 0.38, depth: 0.95 },
  { zOffset: 13.4, topY: -0.44, height: 0.42, depth: 0.95 },
] as const;

const GHAT_BOLLARD_X = [-3.9, -1.3, 1.3, 3.9] as const;

function buildGrassGroundWithPondCutout(): THREE.BufferGeometry {
  const half = 600;
  const shape = new THREE.Shape();
  shape.moveTo(-half, -half);
  shape.lineTo(half, -half);
  shape.lineTo(half, half);
  shape.lineTo(-half, half);
  shape.closePath();

  // Plane rotates -PI/2 on X so shapeY maps to -worldZ
  const hole = new THREE.Path();
  hole.absarc(POND_CENTER_X, -POND_CENTER_Z, POND_RADIUS - 0.05, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ShapeGeometry(shape, 48);
  const posAttr = geo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  const span = half * 2;
  for (let i = 0; i < posAttr.count; i++) {
    uvArr[i * 2] = (posAttr.getX(i) + half) / span;
    uvArr[i * 2 + 1] = (posAttr.getY(i) + half) / span;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  return geo;
}

function buildPondBasinVisualGeometry(): THREE.BufferGeometry {
  const radialRings = 26;
  const angularSegs = 64;
  const maxR = POND_RADIUS + 0.15;

  const positions: number[] = [0, getPondBedHeightLocal(0, 0), 0];
  const uvs: number[] = [0.5, 0.5];
  const colors: number[] = [0.14, 0.19, 0.16];
  const indices: number[] = [];

  const shallowColor = new THREE.Color('#8e7a5c');
  const midColor = new THREE.Color('#4d4939');
  const deepColor = new THREE.Color('#1c2822');
  const tmpColor = new THREE.Color();

  for (let rIdx = 1; rIdx <= radialRings; rIdx++) {
    const frac = rIdx / radialRings;
    const r = maxR * frac;
    for (let aIdx = 0; aIdx <= angularSegs; aIdx++) {
      const theta = (aIdx / angularSegs) * Math.PI * 2;
      const lx = Math.cos(theta) * r;
      const lz = Math.sin(theta) * r;
      const ly = getPondBedHeightLocal(lx, lz);
      positions.push(lx, ly, lz);
      uvs.push(0.5 + lx / (maxR * 2), 0.5 + lz / (maxR * 2));

      if (r >= 14.8) {
        const t = Math.min(1, (r - 14.8) / (maxR - 14.8));
        tmpColor.copy(midColor).lerp(shallowColor, t);
      } else if (r >= 10.5) {
        const t = (r - 10.5) / (14.8 - 10.5);
        tmpColor.copy(deepColor).lerp(midColor, t);
      } else {
        tmpColor.copy(deepColor);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  const stride = angularSegs + 1;
  for (let a = 0; a < angularSegs; a++) {
    indices.push(0, 1 + a + 1, 1 + a);
  }
  for (let rIdx = 1; rIdx < radialRings; rIdx++) {
    const row0 = 1 + (rIdx - 1) * stride;
    const row1 = 1 + rIdx * stride;
    for (let a = 0; a < angularSegs; a++) {
      const i0 = row0 + a;
      const i1 = row0 + a + 1;
      const i2 = row1 + a;
      const i3 = row1 + a + 1;
      indices.push(i0, i2, i1, i1, i2, i3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildPondBasinColliderData(): { vertices: Float32Array; indices: Uint32Array } {
  const segs = 36;
  const half = POND_CUTOUT_HALF;
  const vertsPerSide = segs + 1;
  const vertices = new Float32Array(vertsPerSide * vertsPerSide * 3);
  const indices = new Uint32Array(segs * segs * 6);

  let vPtr = 0;
  for (let iz = 0; iz <= segs; iz++) {
    const lz = -half + (iz / segs) * half * 2;
    for (let ix = 0; ix <= segs; ix++) {
      const lx = -half + (ix / segs) * half * 2;
      vertices[vPtr++] = lx;
      vertices[vPtr++] = getPondBedHeightLocal(lx, lz);
      vertices[vPtr++] = lz;
    }
  }

  let iPtr = 0;
  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const i0 = iz * vertsPerSide + ix;
      const i1 = i0 + 1;
      const i2 = i0 + vertsPerSide;
      const i3 = i2 + 1;
      indices[iPtr++] = i0;
      indices[iPtr++] = i2;
      indices[iPtr++] = i1;
      indices[iPtr++] = i1;
      indices[iPtr++] = i2;
      indices[iPtr++] = i3;
    }
  }

  return { vertices, indices };
}

export const TerrainAndRoads: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const aniso = QUALITY_PRESETS[graphicsQuality].anisotropy;
  const isWet = weatherMode === 'rain';

  const grassPbr = useMemo(() => assetManager.getPbrTextureSet('leafy_grass', 148, 148, aniso), [aniso]);
  const roadPbr = useMemo(() => assetManager.getPbrTextureSet('asphalt_02', 2, 18, aniso), [aniso]);
  const roadHoriPbr = useMemo(() => assetManager.getPbrTextureSet('asphalt_02', 18, 2, aniso), [aniso]);
  const plazaPbr = useMemo(() => assetManager.getPbrTextureSet('brushed_concrete', 14, 6, aniso), [aniso]);
  const soilPbr = useMemo(() => assetManager.getPbrTextureSet('brown_mud', 4, 8, aniso), [aniso]);

  const grassGroundGeo = useMemo(() => buildGrassGroundWithPondCutout(), []);
  const pondBasinGeo = useMemo(() => buildPondBasinVisualGeometry(), []);
  const pondColliderData = useMemo(() => buildPondBasinColliderData(), []);
  const parkingLinesGeo = useMemo(
    () =>
      buildMergedBoxGeometry(
        [-14.2, -10.8, -6.2, -3.4, 3.4, 6.2].map((x) => ({
          pos: [x, 0, 0] as const,
          size: [0.14, 0.004, 3.6] as const,
        }))
      ),
    []
  );
  const rockGeo = useMemo(() => new THREE.DodecahedronGeometry(1, 0), []);
  const bollardGeo = useMemo(() => new THREE.CylinderGeometry(0.13, 0.16, 0.56, 10), []);
  const lilyPadGeo = useMemo(() => {
    const g = new THREE.CircleGeometry(1, 12, 0.25, Math.PI * 1.82);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const flowerGeo = useMemo(() => new THREE.ConeGeometry(0.09, 0.11, 7), []);

  useEffect(() => {
    return () => {
      grassGroundGeo.dispose();
      pondBasinGeo.dispose();
      parkingLinesGeo.dispose();
      rockGeo.dispose();
      bollardGeo.dispose();
      lilyPadGeo.dispose();
      flowerGeo.dispose();
    };
  }, [grassGroundGeo, pondBasinGeo, parkingLinesGeo, rockGeo, bollardGeo, lilyPadGeo, flowerGeo]);

  // Deterministic shoreline stones & floating lily pads around shallow banks
  const shorelineRocks = useMemo(() => {
    const rocks: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }[] = [];
    for (let i = 0; i < 20; i++) {
      const theta = (i / 20) * Math.PI * 2 + 0.14;
      const r = 15.1 + ((i * 37) % 10) * 0.11;
      const lx = Math.cos(theta) * r;
      const lz = Math.sin(theta) * r;
      // Keep north & south ghat staircases completely unobstructed
      if (Math.abs(lx) < 5.2 && Math.abs(lz) > 11.5) continue;
      const bedY = getPondBedHeightLocal(lx, lz);
      const sy = 0.24 + (i % 3) * 0.08;
      rocks.push({
        x: lx,
        y: bedY + sy * 0.35,
        z: lz,
        sx: 0.42 + (i % 4) * 0.12,
        sy,
        sz: 0.36 + ((i + 1) % 3) * 0.14,
        ry: i * 1.15,
      });
    }
    return rocks;
  }, []);

  const lilyPads = useMemo(() => {
    const pads: { x: number; z: number; r: number; rot: number; hasFlower: boolean }[] = [];
    const angles = [0.22, 0.34, 0.46, 0.68, 2.45, 2.62, 2.78, 3.42, 3.65, 3.85, 5.55, 5.75, 5.95];
    angles.forEach((theta, idx) => {
      const rad = 12.6 + (idx % 3) * 0.85;
      pads.push({
        x: Math.cos(theta) * rad,
        z: Math.sin(theta) * rad,
        r: 0.32 + (idx % 3) * 0.09,
        rot: idx * 1.37,
        hasFlower: idx % 4 === 0,
      });
    });
    return pads;
  }, []);

  const wetRocks = useMemo(() => shorelineRocks.filter((r) => r.y < POND_WATER_Y), [shorelineRocks]);
  const dryRocks = useMemo(() => shorelineRocks.filter((r) => r.y >= POND_WATER_Y), [shorelineRocks]);
  const lilyFlowers = useMemo(() => lilyPads.filter((p) => p.hasFlower), [lilyPads]);

  const wetRockInstRef = useRef<THREE.InstancedMesh>(null);
  const dryRockInstRef = useRef<THREE.InstancedMesh>(null);
  const bollardInstRef = useRef<THREE.InstancedMesh>(null);
  const lilyPadInstRef = useRef<THREE.InstancedMesh>(null);
  const lilyFlowerInstRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    if (wetRockInstRef.current) {
      wetRocks.forEach((r, i) => {
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(0, r.ry, 0);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        wetRockInstRef.current!.setMatrixAt(i, dummy.matrix);
      });
      wetRockInstRef.current.instanceMatrix.needsUpdate = true;
    }
    if (dryRockInstRef.current) {
      dryRocks.forEach((r, i) => {
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(0, r.ry, 0);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        dryRockInstRef.current!.setMatrixAt(i, dummy.matrix);
      });
      dryRockInstRef.current.instanceMatrix.needsUpdate = true;
    }
    if (bollardInstRef.current) {
      let idx = 0;
      for (const side of [1, -1] as const) {
        for (const bx of GHAT_BOLLARD_X) {
          dummy.position.set(bx, 0.28, 17.55 * side);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          bollardInstRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      bollardInstRef.current.instanceMatrix.needsUpdate = true;
    }
    if (lilyPadInstRef.current) {
      lilyPads.forEach((p, i) => {
        dummy.position.set(p.x, POND_WATER_Y + 0.012, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.set(p.r, 1, p.r);
        dummy.updateMatrix();
        lilyPadInstRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lilyPadInstRef.current.instanceMatrix.needsUpdate = true;
    }
    if (lilyFlowerInstRef.current) {
      lilyFlowers.forEach((p, i) => {
        dummy.position.set(p.x, POND_WATER_Y + 0.057, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lilyFlowerInstRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lilyFlowerInstRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [wetRocks, dryRocks, lilyPads, lilyFlowers]);

  const roadRough = isWet ? 0.24 : 0.85;
  const roadMetal = isWet ? 0.16 : 0.04;
  const plazaRough = isWet ? 0.28 : 0.78;
  const grassRough = isWet ? 0.68 : 0.94;

  return (
    <group>
      {/* Main campus & surrounding Bihar fields ground with pond cutout & recessed trimesh basin */}
      <RigidBody type="fixed" colliders={false} friction={1.1}>
        {/* 4 surrounding solid ground slabs (±600m) leaving [-31..3] x [-60..-26] open for the pond basin */}
        <CuboidCollider args={[284.5, 1, 600]} position={[-315.5, -1, 0]} />
        <CuboidCollider args={[298.5, 1, 600]} position={[301.5, -1, 0]} />
        <CuboidCollider args={[17, 1, 270]} position={[-14, -1, -330]} />
        <CuboidCollider args={[17, 1, 313]} position={[-14, -1, 287]} />
        {/* Recessed 3D pond bed collider matching visual basin */}
        <TrimeshCollider
          args={[pondColliderData.vertices, pondColliderData.indices]}
          position={[POND_CENTER_X, 0, POND_CENTER_Z]}
        />
        <mesh geometry={grassGroundGeo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <meshStandardMaterial
            map={grassPbr.map}
            normalMap={grassPbr.normalMap ?? undefined}
            roughnessMap={grassPbr.roughnessMap ?? undefined}
            color="#657e4c"
            roughness={grassRough}
          />
        </mesh>
      </RigidBody>

      {/* Outer agricultural field patches */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-155, 0.01, 45]} receiveShadow>
        <planeGeometry args={[85, 110]} />
        <meshStandardMaterial
          map={grassPbr.map}
          normalMap={grassPbr.normalMap ?? undefined}
          color="#5c7545"
          roughness={0.95}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[160, 0.01, -25]} receiveShadow>
        <planeGeometry args={[95, 140]} />
        <meshStandardMaterial
          map={grassPbr.map}
          normalMap={grassPbr.normalMap ?? undefined}
          color="#607a49"
          roughness={0.95}
        />
      </mesh>

      {/* Administrative Front Plaza (Brushed Concrete PBR — warm balanced tone) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 58]} receiveShadow>
        <planeGeometry args={[76, 26]} />
        <meshStandardMaterial
          map={plazaPbr.map}
          normalMap={plazaPbr.normalMap ?? undefined}
          roughnessMap={plazaPbr.roughnessMap ?? undefined}
          color={isWet ? '#8c949c' : '#aba49a'}
          roughness={plazaRough}
          metalness={isWet ? 0.16 : 0.04}
        />
      </mesh>
      {/* Concrete plaza east/west edge curbs */}
      <mesh position={[-38.1, 0.06, 58]} receiveShadow castShadow>
        <boxGeometry args={[0.24, 0.12, 26.2]} />
        <meshStandardMaterial map={plazaPbr.map} color="#9c9488" roughness={0.86} />
      </mesh>
      <mesh position={[38.1, 0.06, 58]} receiveShadow castShadow>
        <boxGeometry args={[0.24, 0.12, 26.2]} />
        <meshStandardMaterial map={plazaPbr.map} color="#9c9488" roughness={0.86} />
      </mesh>

      {/* Approach Road from Outside Gate */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 108]} receiveShadow>
        <planeGeometry args={[10, 72]} />
        <meshStandardMaterial
          map={roadPbr.map}
          normalMap={roadPbr.normalMap ?? undefined}
          roughnessMap={roadPbr.roughnessMap ?? undefined}
          color={isWet ? '#6c747e' : '#9ca3ab'}
          roughness={roadRough}
          metalness={roadMetal}
        />
      </mesh>
      {/* Approach Road Concrete Curbs & Center Line */}
      <mesh position={[-5.1, 0.06, 108]} receiveShadow>
        <boxGeometry args={[0.24, 0.12, 72]} />
        <meshStandardMaterial map={plazaPbr.map} color="#9e968b" roughness={0.86} />
      </mesh>
      <mesh position={[5.1, 0.06, 108]} receiveShadow>
        <boxGeometry args={[0.24, 0.12, 72]} />
        <meshStandardMaterial map={plazaPbr.map} color="#9e968b" roughness={0.86} />
      </mesh>

      {/* Pedestrian Zebra Crossing at Main Gate */}
      <group position={[0, 0.035, 70.5]}>
        {[-3.2, -1.6, 0, 1.6, 3.2].map((x) => (
          <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0, 0]} receiveShadow>
            <planeGeometry args={[0.75, 2.8]} />
            <meshStandardMaterial color="#e6dfd3" roughness={0.8} />
          </mesh>
        ))}
      </group>

      {/* Internal Campus Ring Road - South */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 68]} receiveShadow>
        <planeGeometry args={[94, 7]} />
        <meshStandardMaterial
          map={roadHoriPbr.map}
          normalMap={roadHoriPbr.normalMap ?? undefined}
          roughnessMap={roadHoriPbr.roughnessMap ?? undefined}
          color={isWet ? '#6c747e' : '#9ca3ab'}
          roughness={roadRough}
          metalness={roadMetal}
        />
      </mesh>

      {/* Internal Campus Ring Road - East + Concrete Curbs */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[42, 0.026, 2]} receiveShadow>
        <planeGeometry args={[7, 134]} />
        <meshStandardMaterial
          map={roadPbr.map}
          normalMap={roadPbr.normalMap ?? undefined}
          roughnessMap={roadPbr.roughnessMap ?? undefined}
          color={isWet ? '#6c747e' : '#9ca3ab'}
          roughness={roadRough}
          metalness={roadMetal}
        />
      </mesh>
      <mesh position={[38.4, 0.055, 2]} receiveShadow>
        <boxGeometry args={[0.22, 0.11, 134]} />
        <meshStandardMaterial map={plazaPbr.map} color="#9e968b" roughness={0.86} />
      </mesh>
      <mesh position={[45.6, 0.055, 2]} receiveShadow>
        <boxGeometry args={[0.22, 0.11, 134]} />
        <meshStandardMaterial map={plazaPbr.map} color="#9e968b" roughness={0.86} />
      </mesh>

      {/* Internal Campus Ring Road - West + Concrete Curbs */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-42, 0.026, 2]} receiveShadow>
        <planeGeometry args={[7, 134]} />
        <meshStandardMaterial
          map={roadPbr.map}
          normalMap={roadPbr.normalMap ?? undefined}
          roughnessMap={roadPbr.roughnessMap ?? undefined}
          color={isWet ? '#6c747e' : '#9ca3ab'}
          roughness={roadRough}
          metalness={roadMetal}
        />
      </mesh>
      <mesh position={[-38.4, 0.055, 2]} receiveShadow>
        <boxGeometry args={[0.22, 0.11, 134]} />
        <meshStandardMaterial map={plazaPbr.map} color="#9e968b" roughness={0.86} />
      </mesh>
      <mesh position={[-45.6, 0.055, 2]} receiveShadow>
        <boxGeometry args={[0.22, 0.11, 134]} />
        <meshStandardMaterial map={plazaPbr.map} color="#9e968b" roughness={0.86} />
      </mesh>

      {/* Internal Campus Ring Road - North + Concrete Curbs */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, -64]} receiveShadow>
        <planeGeometry args={[94, 7]} />
        <meshStandardMaterial
          map={roadHoriPbr.map}
          normalMap={roadHoriPbr.normalMap ?? undefined}
          roughnessMap={roadHoriPbr.roughnessMap ?? undefined}
          color={isWet ? '#6c747e' : '#9ca3ab'}
          roughness={roadRough}
          metalness={roadMetal}
        />
      </mesh>
      <mesh position={[0, 0.055, -67.6]} receiveShadow>
        <boxGeometry args={[92, 0.11, 0.22]} />
        <meshStandardMaterial map={plazaPbr.map} color="#9e968b" roughness={0.86} />
      </mesh>

      {/* Central Connector Road (behind Academic Block, north of pond) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.024, -20]} receiveShadow>
        <planeGeometry args={[84, 6]} />
        <meshStandardMaterial
          map={roadHoriPbr.map}
          normalMap={roadHoriPbr.normalMap ?? undefined}
          roughnessMap={roadHoriPbr.roughnessMap ?? undefined}
          color={isWet ? '#6c747e' : '#9ca3ab'}
          roughness={roadRough}
          metalness={roadMetal}
        />
      </mesh>

      {/* Campus Pond & Stepped Ghats (recessed 3D basin, submerged steps, animated water) */}
      <group position={[POND_CENTER_X, 0, POND_CENTER_Z]}>
        {/* Recessed muddy/sandy underwater pond bed */}
        <mesh geometry={pondBasinGeo} receiveShadow>
          <meshStandardMaterial
            map={soilPbr.map}
            normalMap={soilPbr.normalMap ?? undefined}
            roughnessMap={soilPbr.roughnessMap ?? undefined}
            vertexColors
            roughness={0.86}
          />
        </mesh>

        {/* Concrete shoreline apron ring */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow>
          <ringGeometry args={[POND_RADIUS - 0.15, POND_RIM_OUTER_RADIUS, 48]} />
          <meshStandardMaterial
            map={plazaPbr.map}
            normalMap={plazaPbr.normalMap ?? undefined}
            color={isWet ? '#9da4ab' : '#c2bbb0'}
            roughness={isWet ? 0.35 : 0.82}
          />
        </mesh>

        {/* Raised stone rim coping arcs on East & West banks (leaving North & South ghat openings clear) */}
        <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, -Math.PI / 2 + 0.28]} receiveShadow castShadow>
          <torusGeometry args={[POND_RADIUS + 0.45, 0.18, 8, 24, Math.PI - 0.56]} />
          <meshStandardMaterial
            map={plazaPbr.map}
            color="#b9b1a4"
            roughness={0.84}
          />
        </mesh>
        <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, Math.PI / 2 + 0.28]} receiveShadow castShadow>
          <torusGeometry args={[POND_RADIUS + 0.45, 0.18, 8, 24, Math.PI - 0.56]} />
          <meshStandardMaterial
            map={plazaPbr.map}
            color="#b9b1a4"
            roughness={0.84}
          />
        </mesh>

        {/* South & North Stepped Ghats descending into shallow clear water */}
        {([1, -1] as const).map((side) => (
          <RigidBody key={`ghat_${side}`} type="fixed" colliders={false} friction={1.0}>
            {GHAT_STEPS.map((step, sIdx) => {
              const centerY = step.topY - step.height * 0.5;
              const zPos = step.zOffset * side;
              return (
                <group key={`step_${side}_${sIdx}`} position={[0, centerY, zPos]}>
                  <CuboidCollider args={[4.5, step.height * 0.5, step.depth * 0.5]} />
                  <mesh receiveShadow castShadow>
                    <boxGeometry args={[9.0, step.height, step.depth]} />
                    <meshStandardMaterial
                      map={plazaPbr.map}
                      normalMap={plazaPbr.normalMap ?? undefined}
                      color={step.topY < POND_WATER_Y ? '#8f8b80' : '#c6bdb0'}
                      roughness={step.topY < POND_WATER_Y ? 0.38 : 0.82}
                    />
                  </mesh>
                </group>
              );
            })}

            {/* Side cheek walls framing the ghat stairs */}
            {([-4.7, 4.7] as const).map((wx, wIdx) => (
              <group key={`wall_${side}_${wIdx}`} position={[wx, 0.05, 15.2 * side]}>
                <CuboidCollider args={[0.25, 0.35, 2.3]} />
                <mesh receiveShadow castShadow>
                  <boxGeometry args={[0.5, 0.7, 4.6]} />
                  <meshStandardMaterial map={plazaPbr.map} color="#b4aba0" roughness={0.84} />
                </mesh>
              </group>
            ))}

            {/* Low pedestrian stone bollards blocking vehicles at ghat entrances (colliders only; visuals instanced below) */}
            {GHAT_BOLLARD_X.map((bx, bIdx) => (
              <CylinderCollider
                key={`bollard_${side}_${bIdx}`}
                args={[0.28, 0.15]}
                position={[bx, 0.28, 17.55 * side]}
              />
            ))}
          </RigidBody>
        ))}

        {/* Instanced ghat bollards, shoreline boulders, and lily pads/flowers */}
        <instancedMesh
          ref={bollardInstRef}
          args={[bollardGeo, undefined, GHAT_BOLLARD_X.length * 2]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial map={plazaPbr.map} color="#b5aca0" roughness={0.8} />
        </instancedMesh>
        {wetRocks.length > 0 && (
          <instancedMesh ref={wetRockInstRef} args={[rockGeo, undefined, wetRocks.length]} castShadow receiveShadow>
            <meshStandardMaterial color="#525750" roughness={0.35} />
          </instancedMesh>
        )}
        {dryRocks.length > 0 && (
          <instancedMesh ref={dryRockInstRef} args={[rockGeo, undefined, dryRocks.length]} castShadow receiveShadow>
            <meshStandardMaterial color="#7a786e" roughness={0.88} />
          </instancedMesh>
        )}
        <instancedMesh ref={lilyPadInstRef} args={[lilyPadGeo, undefined, lilyPads.length]} receiveShadow>
          <meshStandardMaterial color="#3d7344" roughness={0.55} />
        </instancedMesh>
        {lilyFlowers.length > 0 && (
          <instancedMesh ref={lilyFlowerInstRef} args={[flowerGeo, undefined, lilyFlowers.length]} castShadow>
            <meshStandardMaterial color="#f2a7bb" roughness={0.5} />
          </instancedMesh>
        )}

        {/* Translucent animated pond water surface (rendered last for clean alpha blending) */}
        <PondWater />
      </group>

      {/* Painted Parking Bay Markings at Main Gate & Plaza (batched) */}
      <mesh position={[0, 0.036, 59]} geometry={parkingLinesGeo}>
        <meshStandardMaterial color="#e6dfd3" roughness={0.8} />
      </mesh>

      {/* Campus Playground / Sports Field (West side) */}
      <group position={[-70, 0, 22]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
          <planeGeometry args={[44, 62]} />
          <meshStandardMaterial
            map={grassPbr.map}
            normalMap={grassPbr.normalMap ?? undefined}
            color="#8f9c5b"
            roughness={0.94}
          />
        </mesh>
        {/* Central sandy/soil pitch (Brown Mud PBR) */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} receiveShadow>
          <planeGeometry args={[14, 34]} />
          <meshStandardMaterial
            map={soilPbr.map}
            normalMap={soilPbr.normalMap ?? undefined}
            roughnessMap={soilPbr.roughnessMap ?? undefined}
            color="#cfa97c"
            roughness={isWet ? 0.45 : 0.92}
          />
        </mesh>
        {[-26, 26].map((zOff, idx) => (
          <group key={idx} position={[0, 0, zOff]}>
            <mesh position={[-3.2, 1.3, 0]} castShadow>
              <cylinderGeometry args={[0.07, 0.07, 2.6, 8]} />
              <meshStandardMaterial color="#f0f0f0" />
            </mesh>
            <mesh position={[3.2, 1.3, 0]} castShadow>
              <cylinderGeometry args={[0.07, 0.07, 2.6, 8]} />
              <meshStandardMaterial color="#f0f0f0" />
            </mesh>
            <mesh position={[0, 2.6, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.07, 0.07, 6.5, 8]} />
              <meshStandardMaterial color="#f0f0f0" />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
};
