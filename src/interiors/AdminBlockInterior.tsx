import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { assetManager } from '../assets/assetManager';
import { campusMaterials } from '../assets/campusMaterials';
import {
  FLOOR_HEIGHT,
  SLAB_THICKNESS,
  WALL_HEIGHT,
} from './interiorLayouts';
import {
  ComputerWorkstation,
  DeskWithChair,
  INTERIOR_COLORS,
  InteractiveDoor,
  NoticeboardProp,
  WalkableStaircase,
  WallBox,
  WhiteboardProp,
} from './InteriorComponents';

const TUBE_LIGHT_POSITIONS: [number, number, number][] = [
  ...[-28, -18, -8, 0, 8, 18, 28].flatMap((x): [number, number, number][] => [
    [x, 3.88, 37.0],
    [x, FLOOR_HEIGHT + 3.88, 37.0],
  ]),
  [0, 3.88, 42.0],
  [-12, 3.88, 41.6],
  [-21, 3.88, 41.6],
  [12, 3.88, 41.6],
  [-16, FLOOR_HEIGHT + 3.88, 41.6],
  [16, FLOOR_HEIGHT + 3.88, 41.6],
];

const InstancedCeilingLights: React.FC = () => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const dummy = new THREE.Object3D();
    TUBE_LIGHT_POSITIONS.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, TUBE_LIGHT_POSITIONS.length]}>
      <boxGeometry args={[1.8, 0.06, 0.22]} />
      <meshStandardMaterial
        color="#ffffff"
        emissive="#fff6e0"
        emissiveIntensity={1.15}
        roughness={0.2}
      />
    </instancedMesh>
  );
};

const CREAM = '#e7dfd0';
const TERRACOTTA = '#a96248';
const MAROON = '#7d2621';

const FRONT_PILLAR_XS = [-33, -27, -21, -15, -9, 9, 15, 21, 27, 33];
const FRONT_WIN_XS = [-30, -24, -18, -12, 12, 18, 24, 30];
const FRONT_WIN_YS = [2.4, 5.8, 9.2];
const FRONT_WIN_COORDS = FRONT_WIN_XS.flatMap((x) => FRONT_WIN_YS.map((y) => [x, y] as const));

/**
 * Instanced front facade windows + pillars (renders all 24 recessed windows &
 * sunshades in 6 draw calls instead of 154 individual meshes).
 */
const AdminFrontFacadeInstanced: React.FC = () => {
  const pillarRef = useRef<THREE.InstancedMesh>(null);
  const frameRef = useRef<THREE.InstancedMesh>(null);
  const glassRef = useRef<THREE.InstancedMesh>(null);
  const mullionVRef = useRef<THREE.InstancedMesh>(null);
  const chhajjaRef = useRef<THREE.InstancedMesh>(null);
  const sillRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    if (pillarRef.current) {
      FRONT_PILLAR_XS.forEach((x, i) => {
        dummy.position.set(x, 6, 45.15);
        dummy.updateMatrix();
        pillarRef.current!.setMatrixAt(i, dummy.matrix);
      });
      pillarRef.current.instanceMatrix.needsUpdate = true;
    }
    FRONT_WIN_COORDS.forEach(([x, y], i) => {
      if (frameRef.current) {
        dummy.position.set(x, y, 45.04);
        dummy.updateMatrix();
        frameRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (glassRef.current) {
        dummy.position.set(x, y, 45.11);
        dummy.updateMatrix();
        glassRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (mullionVRef.current) {
        dummy.position.set(x, y, 45.13);
        dummy.updateMatrix();
        mullionVRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (chhajjaRef.current) {
        dummy.position.set(x, y + 1.0, 45.28);
        dummy.updateMatrix();
        chhajjaRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (sillRef.current) {
        dummy.position.set(x, y - 0.96, 45.14);
        dummy.updateMatrix();
        sillRef.current.setMatrixAt(i, dummy.matrix);
      }
    });
    [frameRef, glassRef, mullionVRef, chhajjaRef, sillRef].forEach((r) => {
      if (r.current) r.current.instanceMatrix.needsUpdate = true;
    });
  }, []);

  return (
    <group>
      <instancedMesh
        ref={pillarRef}
        args={[undefined, undefined, FRONT_PILLAR_XS.length]}
        material={campusMaterials.getTerracottaMaterial()}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[0.9, 11.2, 0.45]} />
      </instancedMesh>
      <instancedMesh
        ref={frameRef}
        args={[undefined, undefined, FRONT_WIN_COORDS.length]}
        material={campusMaterials.getMetalMaterial()}
      >
        <boxGeometry args={[2.56, 1.82, 0.12]} />
      </instancedMesh>
      <instancedMesh
        ref={glassRef}
        args={[undefined, undefined, FRONT_WIN_COORDS.length]}
        material={campusMaterials.getGlassMaterial()}
      >
        <planeGeometry args={[2.32, 1.58]} />
      </instancedMesh>
      <instancedMesh
        ref={mullionVRef}
        args={[undefined, undefined, FRONT_WIN_COORDS.length]}
        material={campusMaterials.getMetalMaterial()}
      >
        <boxGeometry args={[0.08, 1.66, 0.06]} />
      </instancedMesh>
      <instancedMesh
        ref={chhajjaRef}
        args={[undefined, undefined, FRONT_WIN_COORDS.length]}
        material={campusMaterials.getWallCreamMaterial()}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[2.82, 0.14, 0.56]} />
      </instancedMesh>
      <instancedMesh
        ref={sillRef}
        args={[undefined, undefined, FRONT_WIN_COORDS.length]}
        material={campusMaterials.getWallCreamMaterial()}
      >
        <boxGeometry args={[2.72, 0.12, 0.26]} />
      </instancedMesh>
    </group>
  );
};

interface AdminBlockInteriorProps {
  /** Proximity flag to mount heavy indoor furniture/props only when near the building */
  detailsLoaded: boolean;
}

export const AdminBlockInterior: React.FC<AdminBlockInteriorProps> = ({ detailsLoaded }) => {
  const tileTex = useMemo(() => assetManager.getInteriorTileTexture(), []);
  const solarTex = useMemo(() => assetManager.getSolarPanelTexture(), []);
  const mainSignTex = useMemo(
    () =>
      assetManager.getSignTexture(
        'gec_main',
        'GOVERNMENT ENGINEERING COLLEGE',
        'SHEIKHPURA, BIHAR',
        TERRACOTTA,
        '#ffffff'
      ),
    []
  );
  const adminSignTex = useMemo(
    () =>
      assetManager.getSignTexture('admin_block', 'ADMINISTRATIVE BLOCK', '', MAROON, '#ffffff'),
    []
  );

  const gfMidY = WALL_HEIGHT / 2;
  const f1BaseY = FLOOR_HEIGHT; // top surface of first-floor slab is exactly 4.2
  const f1MidY = f1BaseY + WALL_HEIGHT / 2;
  const slabCenterY = f1BaseY - SLAB_THICKNESS / 2;

  return (
    <group name="admin-block-enterable">
      {/* =========================================================
          A. EXTERIOR SHELL (Exact dimensions preserved, HOLLOW inside!)
          ========================================================= */}
      {/* Upper Solid Cap / Roof (y: 8.4 -> 12.0) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[38, 1.8, 5]} position={[0, 10.2, 40]} />
        <mesh position={[0, 10.2, 40]} castShadow receiveShadow material={campusMaterials.getWallCreamMaterial()}>
          <boxGeometry args={[76, 3.6, 10]} />
        </mesh>
        {/* Top terracotta parapet trim */}
        <mesh position={[0, 11.65, 40]} material={campusMaterials.getTerracottaMaterial()}>
          <boxGeometry args={[76.3, 0.7, 10.3]} />
        </mesh>
        {/* Rooftop Solar Panels */}
        <mesh position={[-22, 12.45, 40]} rotation={[-0.18, 0, 0]}>
          <boxGeometry args={[23, 0.15, 6]} />
          <meshStandardMaterial map={solarTex} roughness={0.35} metalness={0.4} />
        </mesh>
        <mesh position={[22, 12.45, 40]} rotation={[-0.18, 0, 0]}>
          <boxGeometry args={[23, 0.15, 6]} />
          <meshStandardMaterial map={solarTex} roughness={0.35} metalness={0.4} />
        </mesh>
      </RigidBody>

      {/* Outer West & East End Walls (y: 0 -> 8.4) */}
      <WallBox position={[-37.8, 4.2, 40]} size={[0.4, 8.4, 10]} color={CREAM} castShadow />
      <WallBox position={[37.8, 4.2, 40]} size={[0.4, 8.4, 10]} color={CREAM} castShadow />

      {/* Outer South Front Wall (Ground Floor with OPEN Main Entrance Doorway [-2.2, 2.2]) */}
      <WallBox position={[-20.1, gfMidY + 0.12, 44.8]} size={[35.8, FLOOR_HEIGHT, 0.4]} color={CREAM} castShadow />
      <WallBox position={[20.1, gfMidY + 0.12, 44.8]} size={[35.8, FLOOR_HEIGHT, 0.4]} color={CREAM} castShadow />
      <WallBox position={[0, 3.5, 44.8]} size={[4.4, 1.4, 0.4]} color={CREAM} />

      {/* Outer South Front Wall (First Floor, y: 4.2 -> 8.4) */}
      <WallBox position={[0, f1BaseY + 2.1, 44.8]} size={[76, 4.2, 0.4]} color={CREAM} castShadow />

      {/* Outer North Rear Wall (Ground Floor with OPEN Courtyard Exits: Center [-2, 2] AND Badminton Courtyard [19, 23]) */}
      <WallBox position={[-20, gfMidY + 0.12, 35.2]} size={[36, FLOOR_HEIGHT, 0.4]} color={CREAM} castShadow />
      <WallBox position={[10.5, gfMidY + 0.12, 35.2]} size={[17, FLOOR_HEIGHT, 0.4]} color={CREAM} castShadow />
      <WallBox position={[30.5, gfMidY + 0.12, 35.2]} size={[15, FLOOR_HEIGHT, 0.4]} color={CREAM} castShadow />
      <WallBox position={[0, 3.5, 35.2]} size={[4.0, 1.4, 0.4]} color={CREAM} />
      <WallBox position={[21, 3.5, 35.2]} size={[4.0, 1.4, 0.4]} color={CREAM} />

      {/* Outer North Rear Wall (First Floor, y: 4.2 -> 8.4) */}
      <WallBox position={[0, f1BaseY + 2.1, 35.2]} size={[76, 4.2, 0.4]} color={CREAM} castShadow />

      {/* Exterior Facade Accents (Plaster PBR, 3D Recessed Windows with Chhajja Sunshades & Reflective Glass) */}
      <mesh position={[0, 8.5, 45.06]} material={campusMaterials.getGlassMaterial()}>
        <planeGeometry args={[5.5, 4.5]} />
      </mesh>
      {/* Atrium glass mullions */}
      <mesh position={[0, 8.5, 45.1]} material={campusMaterials.getMetalMaterial()}>
        <boxGeometry args={[5.7, 0.14, 0.12]} />
      </mesh>
      <mesh position={[0, 8.5, 45.1]} material={campusMaterials.getMetalMaterial()}>
        <boxGeometry args={[0.14, 4.6, 0.12]} />
      </mesh>
      <mesh position={[0, 11.4, 45.12]}>
        <planeGeometry args={[18, 1.8]} />
        <meshStandardMaterial map={mainSignTex} roughness={0.5} />
      </mesh>
      <AdminFrontFacadeInstanced />
      {/* Ground plinth band across South Front Facade */}
      <mesh position={[-21.2, 0.42, 45.04]} receiveShadow>
        <boxGeometry args={[34, 0.84, 0.22]} />
        <meshStandardMaterial color="#3c3e42" roughness={0.9} />
      </mesh>
      <mesh position={[21.2, 0.42, 45.04]} receiveShadow>
        <boxGeometry args={[34, 0.84, 0.22]} />
        <meshStandardMaterial color="#3c3e42" roughness={0.9} />
      </mesh>

      {/* Maroon "ADMINISTRATIVE BLOCK" Portico Canopy */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.4, 2.2, 0.4]} position={[-4.5, 2.2, 48.5]} />
        <CuboidCollider args={[0.4, 2.2, 0.4]} position={[4.5, 2.2, 48.5]} />
        <mesh position={[-4.5, 2.2, 48.5]} castShadow>
          <boxGeometry args={[0.8, 4.4, 0.8]} />
          <meshStandardMaterial color={MAROON} roughness={0.75} />
        </mesh>
        <mesh position={[4.5, 2.2, 48.5]} castShadow>
          <boxGeometry args={[0.8, 4.4, 0.8]} />
          <meshStandardMaterial color={MAROON} roughness={0.75} />
        </mesh>
        <mesh position={[0, 4.5, 46.8]} castShadow receiveShadow>
          <boxGeometry args={[10.6, 0.9, 4.6]} />
          <meshStandardMaterial color={MAROON} roughness={0.75} />
        </mesh>
        <mesh position={[0, 4.5, 49.15]}>
          <planeGeometry args={[7.5, 0.85]} />
          <meshStandardMaterial map={adminSignTex} roughness={0.5} />
        </mesh>
      </RigidBody>

      {/* =========================================================
          B. FIRST FLOOR SLAB (With clean cutouts for West & East Stairwells)
          ========================================================= */}
      <WallBox position={[0, slabCenterY, 38.0]} size={[75.2, SLAB_THICKNESS, 5.2]} map={tileTex} color={INTERIOR_COLORS.floor} />
      <WallBox position={[0, slabCenterY, 42.6]} size={[53.0, SLAB_THICKNESS, 4.0]} map={tileTex} color={INTERIOR_COLORS.floor} />
      <WallBox position={[-36.05, slabCenterY, 42.6]} size={[3.1, SLAB_THICKNESS, 4.0]} map={tileTex} color={INTERIOR_COLORS.floor} />
      <WallBox position={[36.05, slabCenterY, 42.6]} size={[3.1, SLAB_THICKNESS, 4.0]} map={tileTex} color={INTERIOR_COLORS.floor} />

      {/* Ground Floor Tiled Surface */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 40]} receiveShadow>
        <planeGeometry args={[75.2, 9.2]} />
        <meshStandardMaterial map={tileTex} roughness={0.55} />
      </mesh>

      {/* =========================================================
          C. WALKABLE STAIRCASES & SAFETY RAILINGS (GF <-> 1F)
          ========================================================= */}
      <WalkableStaircase
        startPos={[-26.5, 0, 42.6]}
        directionX={-1}
        run={8.0}
        rise={FLOOR_HEIGHT}
        width={3.2}
        steps={16}
      />
      <WalkableStaircase
        startPos={[26.5, 0, 42.6]}
        directionX={1}
        run={8.0}
        rise={FLOOR_HEIGHT}
        width={3.2}
        steps={16}
      />
      {/* First-floor stairwell guardrails along north & inner edges */}
      <WallBox position={[-30.5, f1BaseY + 0.5, 40.6]} size={[8.2, 1.0, 0.12]} color={INTERIOR_COLORS.metal} />
      <WallBox position={[-26.5, f1BaseY + 0.5, 42.6]} size={[0.12, 1.0, 4.0]} color={INTERIOR_COLORS.metal} />
      <WallBox position={[30.5, f1BaseY + 0.5, 40.6]} size={[8.2, 1.0, 0.12]} color={INTERIOR_COLORS.metal} />
      <WallBox position={[26.5, f1BaseY + 0.5, 42.6]} size={[0.12, 1.0, 4.0]} color={INTERIOR_COLORS.metal} />

      {/* =========================================================
          D. DOORS (Main Entrance + Interior Room Doors)
          ========================================================= */}
      <InteractiveDoor id="admin_main_door" position={[0, 0, 44.6]} width={4.0} height={2.75} isDouble swingDirection={-1} color="#4e3020" />
      <InteractiveDoor id="admin_office_door" position={[-11.5, 0, 38.6]} width={1.6} height={2.5} swingDirection={1} />
      <InteractiveDoor id="cr101_door" position={[-20.5, 0, 38.6]} width={1.6} height={2.5} swingDirection={1} />
      <InteractiveDoor id="lab_g02_door" position={[11.5, 0, 38.6]} width={1.6} height={2.5} swingDirection={-1} />
      <InteractiveDoor id="seminar_g03_door" position={[20.5, 0, 38.6]} width={1.6} height={2.5} swingDirection={-1} />
      <InteractiveDoor id="cr201_door" position={[-14.5, f1BaseY, 38.6]} width={1.6} height={2.5} swingDirection={1} />
      <InteractiveDoor id="lab_202_door" position={[14.5, f1BaseY, 38.6]} width={1.6} height={2.5} swingDirection={-1} />

      {/* =========================================================
          E. GROUND FLOOR INTERIOR WALLS & PARTITIONS
          ========================================================= */}
      {/* West Corridor Wall (Z = 38.6, leaves doors at -11.5 and -20.5 open) */}
      <WallBox position={[-8.35, gfMidY, 38.6]} size={[4.7, WALL_HEIGHT, 0.22]} />
      <WallBox position={[-16.0, gfMidY, 38.6]} size={[7.4, WALL_HEIGHT, 0.22]} />
      <WallBox position={[-23.75, gfMidY, 38.6]} size={[4.9, WALL_HEIGHT, 0.22]} />
      {/* Transoms above West GF doors */}
      <WallBox position={[-11.5, 3.23, 38.6]} size={[1.6, 1.46, 0.22]} />
      <WallBox position={[-20.5, 3.23, 38.6]} size={[1.6, 1.46, 0.22]} />

      {/* East Corridor Wall (Z = 38.6, leaves doors at 11.5 and 20.5 open) */}
      <WallBox position={[8.35, gfMidY, 38.6]} size={[4.7, WALL_HEIGHT, 0.22]} />
      <WallBox position={[16.0, gfMidY, 38.6]} size={[7.4, WALL_HEIGHT, 0.22]} />
      <WallBox position={[23.75, gfMidY, 38.6]} size={[4.9, WALL_HEIGHT, 0.22]} />
      <WallBox position={[11.5, 3.23, 38.6]} size={[1.6, 1.46, 0.22]} />
      <WallBox position={[20.5, 3.23, 38.6]} size={[1.6, 1.46, 0.22]} />

      {/* North-South Room Dividers (Ground Floor) — flush with staircase opening at Z=40.8 */}
      <WallBox position={[-6.0, gfMidY, 41.6]} size={[0.22, WALL_HEIGHT, 6.0]} />
      <WallBox position={[-16.8, gfMidY, 41.6]} size={[0.22, WALL_HEIGHT, 6.0]} />
      <WallBox position={[-26.2, gfMidY, 39.7]} size={[0.22, WALL_HEIGHT, 2.2]} />
      <WallBox position={[6.0, gfMidY, 41.6]} size={[0.22, WALL_HEIGHT, 6.0]} />
      <WallBox position={[18.8, gfMidY, 41.6]} size={[0.22, WALL_HEIGHT, 6.0]} />
      <WallBox position={[26.2, gfMidY, 39.7]} size={[0.22, WALL_HEIGHT, 2.2]} />

      {/* =========================================================
          F. FIRST FLOOR INTERIOR WALLS & PARTITIONS
          ========================================================= */}
      {/* West 1F Corridor Wall (door at -14.5) */}
      <WallBox position={[-9.95, f1MidY, 38.6]} size={[7.5, WALL_HEIGHT, 0.22]} />
      <WallBox position={[-20.75, f1MidY, 38.6]} size={[10.9, WALL_HEIGHT, 0.22]} />
      <WallBox position={[-14.5, f1BaseY + 3.23, 38.6]} size={[1.6, 1.46, 0.22]} />
      <WallBox position={[-6.2, f1MidY, 41.6]} size={[0.22, WALL_HEIGHT, 6.0]} />
      <WallBox position={[-26.2, f1MidY, 41.6]} size={[0.22, WALL_HEIGHT, 6.0]} />

      {/* East 1F Corridor Wall (door at 14.5) */}
      <WallBox position={[9.95, f1MidY, 38.6]} size={[7.5, WALL_HEIGHT, 0.22]} />
      <WallBox position={[20.75, f1MidY, 38.6]} size={[10.9, WALL_HEIGHT, 0.22]} />
      <WallBox position={[14.5, f1BaseY + 3.23, 38.6]} size={[1.6, 1.46, 0.22]} />
      <WallBox position={[6.2, f1MidY, 41.6]} size={[0.22, WALL_HEIGHT, 6.0]} />
      <WallBox position={[26.2, f1MidY, 41.6]} size={[0.22, WALL_HEIGHT, 6.0]} />

      {/* =========================================================
          G. PROXIMITY-LOADED FURNITURE, BOARDS & LIGHTING
          ========================================================= */}
      {detailsLoaded && (
        <group name="admin-interior-details">
          {/* Instanced Ceiling Tube Lights (1 draw call, zero dynamic light cost) */}
          <InstancedCeilingLights />

          {/* Reception Atrium */}
          <RigidBody type="fixed" colliders={false}>
            <CuboidCollider args={[2.0, 0.55, 0.45]} position={[0, 0.55, 39.2]} />
            <mesh position={[0, 0.55, 39.2]} receiveShadow>
              <boxGeometry args={[4.0, 1.1, 0.85]} />
              <meshStandardMaterial color={INTERIOR_COLORS.woodDark} roughness={0.65} />
            </mesh>
            <mesh position={[0, 1.12, 39.2]}>
              <boxGeometry args={[4.2, 0.08, 1.0]} />
              <meshStandardMaterial color="#e6e0d5" roughness={0.35} />
            </mesh>
          </RigidBody>
          <NoticeboardProp position={[-5.82, 1.65, 42.2]} rotY={Math.PI / 2} />
          {/* Reception Waiting Bench */}
          <RigidBody type="fixed" colliders={false}>
            <CuboidCollider args={[0.9, 0.25, 0.32]} position={[4.2, 0.25, 42.2]} />
            <mesh position={[4.2, 0.42, 42.2]}>
              <boxGeometry args={[1.8, 0.1, 0.55]} />
              <meshStandardMaterial color={INTERIOR_COLORS.wood} roughness={0.75} />
            </mesh>
          </RigidBody>

          {/* Ground Floor Administrative Office */}
          <DeskWithChair position={[-11.5, 0, 42.8]} />
          <NoticeboardProp position={[-6.16, 1.65, 41.6]} rotY={-Math.PI / 2} />

          {/* Ground Floor Classroom 101 */}
          <WhiteboardProp position={[-21.5, 1.7, 44.52]} rotY={Math.PI} />
          <DeskWithChair position={[-21.5, 0, 41.6]} rotY={Math.PI} />
          <DeskWithChair position={[-23.8, 0, 41.6]} rotY={Math.PI} />

          {/* Ground Floor Computer Lab G-02 */}
          <WhiteboardProp position={[12.5, 1.7, 44.52]} rotY={Math.PI} />
          <ComputerWorkstation position={[10.5, 0, 42.0]} rotY={Math.PI} />
          <ComputerWorkstation position={[14.5, 0, 42.0]} rotY={Math.PI} />

          {/* First Floor Classroom 201 */}
          <WhiteboardProp position={[-16.2, f1BaseY + 1.7, 44.52]} rotY={Math.PI} />
          <DeskWithChair position={[-12.5, f1BaseY, 41.8]} rotY={Math.PI} />
          <DeskWithChair position={[-16.2, f1BaseY, 41.8]} rotY={Math.PI} />
          <DeskWithChair position={[-19.8, f1BaseY, 41.8]} rotY={Math.PI} />

          {/* First Floor Computer Lab 202 */}
          <WhiteboardProp position={[16.2, f1BaseY + 1.7, 44.52]} rotY={Math.PI} />
          <ComputerWorkstation position={[11.2, f1BaseY, 42.0]} rotY={Math.PI} />
          <ComputerWorkstation position={[16.2, f1BaseY, 42.0]} rotY={Math.PI} />
          <ComputerWorkstation position={[21.2, f1BaseY, 42.0]} rotY={Math.PI} />

          {/* First Floor Central Lobby Noticeboard */}
          <NoticeboardProp position={[-6.04, f1BaseY + 1.65, 42.0]} rotY={Math.PI / 2} />
        </group>
      )}
    </group>
  );
};
