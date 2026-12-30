import React, { useEffect, useMemo } from 'react';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { assetManager } from '../assets/assetManager';
import { campusMaterials } from '../assets/campusMaterials';
import { AdminBlockInterior } from '../interiors/AdminBlockInterior';
import {
  CanteenInterior,
  HostelRoomInterior,
  LibraryInterior,
} from '../interiors/ModularInteriors';
import { useGameStore } from '../state/gameStore';
import { buildMergedBoxGeometry, StaticBoxSpec } from './StaticBatch';

// Shared campus architectural palette (matched to GEC Sheikhpura photos)
const CREAM = '#e7dfd0';
const TERRACOTTA = '#a96248';
const MAROON = '#7d2621';
const DARK_BASE = '#3c3e42';

interface WingSpec {
  position: [number, number, number];
  size: [number, number, number];
  withSolar?: boolean;
}

const ADMIN_WINGS: WingSpec[] = [
  { position: [-33, 6, 15], size: [10, 12, 40], withSolar: true },
  { position: [-9, 6, 15], size: [10, 12, 40], withSolar: true },
  { position: [9, 6, 15], size: [10, 12, 40], withSolar: true },
  { position: [33, 6, 15], size: [10, 12, 40], withSolar: true },
  { position: [-22, 6, -9], size: [32, 12, 10], withSolar: true },
  { position: [12.5, 6, -9], size: [13, 12, 10], withSolar: true },
  { position: [30.5, 6, -9], size: [15, 12, 10], withSolar: true },
];

const BOYS_HOSTEL_WINGS: WingSpec[] = [
  { position: [75, 7.5, -24], size: [8, 15, 28], withSolar: true },
  { position: [65, 7.5, -35], size: [14, 15, 6] },
  { position: [55, 7.5, -58], size: [8, 15, 24], withSolar: true },
  { position: [75, 7.5, -58], size: [8, 15, 24], withSolar: true },
  { position: [65, 7.5, -67], size: [14, 15, 6] },
];

const WEST_NORTH_WINGS: WingSpec[] = [
  { position: [-64, 9.5, -34], size: [18, 19, 18], withSolar: true },
  { position: [22, 6.5, -78], size: [16, 13, 14] },
];

const PERIMETER_WALLS: Array<{ pos: [number, number, number]; size: [number, number, number]; colPos: [number, number, number]; colArgs: [number, number, number] }> = [
  { pos: [-55.5, 1.5, 74], size: [96, 3, 0.8], colPos: [-55.5, 2.0, 74], colArgs: [48, 2.2, 0.9] },
  { pos: [55.5, 1.5, 74], size: [96, 3, 0.8], colPos: [55.5, 2.0, 74], colArgs: [48, 2.2, 0.9] },
  { pos: [0, 1.5, -95], size: [208, 3, 0.8], colPos: [0, 2.0, -95], colArgs: [104, 2.2, 0.9] },
  { pos: [-103.5, 1.5, -10.5], size: [0.8, 3, 169], colPos: [-103.5, 2.0, -10.5], colArgs: [0.9, 2.2, 84.5] },
  { pos: [103.5, 1.5, -10.5], size: [0.8, 3, 169], colPos: [103.5, 2.0, -10.5], colArgs: [0.9, 2.2, 84.5] },
];

function buildWingComplexBatch(wings: ReadonlyArray<WingSpec>, extraCream: ReadonlyArray<StaticBoxSpec> = []) {
  const bodies: StaticBoxSpec[] = [...extraCream];
  const plinths: StaticBoxSpec[] = [];
  const trims: StaticBoxSpec[] = [];
  const belts: StaticBoxSpec[] = [];
  const solars: StaticBoxSpec[] = [];

  for (const wing of wings) {
    const [x, y, z] = wing.position;
    const [w, h, d] = wing.size;
    bodies.push({ pos: [x, y, z], size: [w, h, d] });
    plinths.push({ pos: [x, y - h / 2 + 0.45, z], size: [w + 0.14, 0.9, d + 0.14] });
    trims.push({ pos: [x, y + h / 2 - 0.35, z], size: [w + 0.28, 0.72, d + 0.28] });
    belts.push({ pos: [x, y, z], size: [w + 0.12, 0.32, d + 0.12] });
    if (h >= 14) {
      belts.push({ pos: [x, y + h * 0.22, z], size: [w + 0.12, 0.28, d + 0.12] });
    }
    if (wing.withSolar) {
      solars.push({
        pos: [x, y + h / 2 + 0.45, z],
        size: [w * 0.72, 0.15, d * 0.6],
        rot: [-0.18, 0, 0],
      });
    }
  }

  return {
    bodyGeo: buildMergedBoxGeometry(bodies),
    plinthGeo: buildMergedBoxGeometry(plinths),
    trimGeo: buildMergedBoxGeometry(trims),
    beltGeo: buildMergedBoxGeometry(belts),
    solarGeo: solars.length > 0 ? buildMergedBoxGeometry(solars) : null,
  };
}

export const Buildings: React.FC = () => {
  const loadedInteriors = useGameStore((s) => s.loadedInteriors);
  const solarTex = useMemo(() => assetManager.getSolarPanelTexture(), []);
  const wallMat = useMemo(() => campusMaterials.getWallCreamMaterial(), []);
  const terracottaMat = useMemo(() => campusMaterials.getTerracottaMaterial(), []);

  const adminBatch = useMemo(
    () =>
      buildWingComplexBatch(ADMIN_WINGS, [
        { pos: [21, 7.8, -9], size: [4, 8.4, 10] },
      ]),
    []
  );
  const boysHostelBatch = useMemo(() => buildWingComplexBatch(BOYS_HOSTEL_WINGS), []);
  const westNorthBatch = useMemo(() => buildWingComplexBatch(WEST_NORTH_WINGS), []);

  const perimeterBatch = useMemo(() => {
    const walls: StaticBoxSpec[] = [];
    const caps: StaticBoxSpec[] = [];
    for (const pw of PERIMETER_WALLS) {
      walls.push({ pos: pw.pos, size: pw.size });
      caps.push({
        pos: [pw.pos[0], 3.06, pw.pos[2]],
        size: [
          pw.size[0] > 1 ? pw.size[0] + 0.2 : pw.size[0] + 0.15,
          0.16,
          pw.size[2] > 1 ? pw.size[2] + 0.2 : pw.size[2] + 0.15,
        ],
      });
    }
    return {
      wallGeo: buildMergedBoxGeometry(walls),
      capGeo: buildMergedBoxGeometry(caps),
    };
  }, []);

  useEffect(() => {
    return () => {
      for (const b of [adminBatch, boysHostelBatch, westNorthBatch]) {
        b.bodyGeo.dispose();
        b.plinthGeo.dispose();
        b.trimGeo.dispose();
        b.beltGeo.dispose();
        b.solarGeo?.dispose();
      }
      perimeterBatch.wallGeo.dispose();
      perimeterBatch.capGeo.dispose();
    };
  }, [adminBatch, boysHostelBatch, westNorthBatch, perimeterBatch]);

  const girlsHostelSignTex = useMemo(
    () =>
      assetManager.getSignTexture(
        'girls_hostel_sign',
        'GIRLS HOSTEL',
        'GEC SHEIKHPURA',
        MAROON,
        '#f4e9d8'
      ),
    []
  );

  const gateSignTex = useMemo(
    () =>
      assetManager.getSignTexture(
        'gate_sign',
        'GEC SHEIKHPURA',
        'MAIN ENTRANCE GATE',
        '#2c343e',
        '#f4e9d8'
      ),
    []
  );

  return (
    <group>
      {/* =========================================================
          1. MAIN ACADEMIC & ADMINISTRATIVE BLOCK (G+1 ENTERABLE)
          ========================================================= */}
      <group>
        <AdminBlockInterior detailsLoaded={loadedInteriors.admin_block} />

        {/* Independent static colliders preserved 1:1 per wing & archway bridge */}
        <RigidBody type="fixed" colliders={false}>
          {ADMIN_WINGS.map((w, idx) => (
            <CuboidCollider
              key={`admin_col_${idx}`}
              args={[w.size[0] / 2, w.size[1] / 2, w.size[2] / 2]}
              position={w.position}
            />
          ))}
          <CuboidCollider args={[2, 4.2, 5]} position={[21, 7.8, -9]} />
        </RigidBody>

        {/* Spatially batched Admin Block static meshes */}
        <mesh geometry={adminBatch.bodyGeo} material={wallMat} castShadow receiveShadow />
        <mesh geometry={adminBatch.plinthGeo} receiveShadow>
          <meshStandardMaterial color={DARK_BASE} roughness={0.9} />
        </mesh>
        <mesh geometry={adminBatch.trimGeo} material={terracottaMat} />
        <mesh geometry={adminBatch.beltGeo}>
          <meshStandardMaterial color="#e6dfd2" roughness={0.82} />
        </mesh>
        {adminBatch.solarGeo && (
          <mesh geometry={adminBatch.solarGeo}>
            <meshStandardMaterial map={solarTex} roughness={0.35} metalness={0.4} />
          </mesh>
        )}

        {/* West Courtyard: Lush Grass & Walkway */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-21, 0.04, 15]} receiveShadow>
          <planeGeometry args={[12, 34]} />
          <meshStandardMaterial color="#3c6e2f" roughness={0.92} />
        </mesh>

        {/* East Courtyard: Two Badminton Courts (from photo 7) */}
        <group position={[21, 0.04, 15]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[13.5, 36]} />
            <meshStandardMaterial color="#6d564a" roughness={0.55} />
          </mesh>
          {[-8.5, 8.5].map((zOff, idx) => (
            <group key={idx} position={[0, 0.01, zOff]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                <planeGeometry args={[6.1, 13.4]} />
                <meshStandardMaterial color="#2a724d" roughness={0.6} />
              </mesh>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
                <ringGeometry args={[2.95, 3.05, 4]} />
                <meshStandardMaterial color="#eef2f3" roughness={0.7} />
              </mesh>
              <mesh position={[0, 0.75, 0]}>
                <boxGeometry args={[6.1, 0.6, 0.05]} />
                <meshStandardMaterial color="#e8eef0" transparent opacity={0.65} />
              </mesh>
            </group>
          ))}
        </group>
      </group>

      {/* =========================================================
          2. MAIN ENTRANCE GATE (South)
          ========================================================= */}
      <group position={[0, 0, 74]}>
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[1.2, 2.5, 1.2]} position={[-6.5, 2.5, 0]} />
          <CuboidCollider args={[1.2, 2.5, 1.2]} position={[6.5, 2.5, 0]} />
          <CuboidCollider args={[2.5, 1.8, 2.2]} position={[-10.5, 1.8, -1.2]} />

          <mesh position={[-6.5, 2.5, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.2, 5, 2.2]} />
            <meshStandardMaterial color={CREAM} roughness={0.85} />
          </mesh>
          <mesh position={[6.5, 2.5, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.2, 5, 2.2]} />
            <meshStandardMaterial color={CREAM} roughness={0.85} />
          </mesh>
          <mesh position={[0, 5.2, 0]} castShadow>
            <boxGeometry args={[15.5, 1.2, 1.8]} />
            <meshStandardMaterial color={TERRACOTTA} roughness={0.8} />
          </mesh>
          <mesh position={[0, 5.2, 0.92]}>
            <planeGeometry args={[11, 1.0]} />
            <meshStandardMaterial map={gateSignTex} roughness={0.5} />
          </mesh>
          <mesh position={[-10.5, 1.8, -1.2]} castShadow receiveShadow>
            <boxGeometry args={[4.6, 3.6, 4.0]} />
            <meshStandardMaterial color={CREAM} roughness={0.85} />
          </mesh>
          <mesh position={[-10.5, 3.75, -1.2]} castShadow>
            <boxGeometry args={[5.0, 0.3, 4.4]} />
            <meshStandardMaterial color={TERRACOTTA} roughness={0.8} />
          </mesh>
        </RigidBody>
      </group>

      {/* =========================================================
          3. WORKSHOP & SOLAR HALL (With Enterable Campus Canteen)
          ========================================================= */}
      <CanteenInterior detailsLoaded={loadedInteriors.canteen} />

      {/* =========================================================
          4. BOYS HOSTEL COMPLEXES (With Enterable Room G-101)
          ========================================================= */}
      <HostelRoomInterior detailsLoaded={loadedInteriors.boys_hostel_1} />
      <RigidBody type="fixed" colliders={false}>
        {BOYS_HOSTEL_WINGS.map((w, idx) => (
          <CuboidCollider
            key={`bh_col_${idx}`}
            args={[w.size[0] / 2, w.size[1] / 2, w.size[2] / 2]}
            position={w.position}
          />
        ))}
      </RigidBody>
      <mesh geometry={boysHostelBatch.bodyGeo} material={wallMat} castShadow receiveShadow />
      <mesh geometry={boysHostelBatch.plinthGeo} receiveShadow>
        <meshStandardMaterial color={DARK_BASE} roughness={0.9} />
      </mesh>
      <mesh geometry={boysHostelBatch.trimGeo}>
        <meshStandardMaterial color={MAROON} roughness={0.8} />
      </mesh>
      <mesh geometry={boysHostelBatch.beltGeo}>
        <meshStandardMaterial color="#e6dfd2" roughness={0.82} />
      </mesh>
      {boysHostelBatch.solarGeo && (
        <mesh geometry={boysHostelBatch.solarGeo}>
          <meshStandardMaterial map={solarTex} roughness={0.35} metalness={0.4} />
        </mesh>
      )}

      {/* =========================================================
          5. GIRLS HOSTEL TOWER + FACULTY QUARTERS
          ========================================================= */}
      <RigidBody type="fixed" colliders={false}>
        {WEST_NORTH_WINGS.map((w, idx) => (
          <CuboidCollider
            key={`wn_col_${idx}`}
            args={[w.size[0] / 2, w.size[1] / 2, w.size[2] / 2]}
            position={w.position}
          />
        ))}
      </RigidBody>
      <mesh geometry={westNorthBatch.bodyGeo} material={wallMat} castShadow receiveShadow />
      <mesh geometry={westNorthBatch.plinthGeo} receiveShadow>
        <meshStandardMaterial color={DARK_BASE} roughness={0.9} />
      </mesh>
      <mesh geometry={westNorthBatch.trimGeo}>
        <meshStandardMaterial color={MAROON} roughness={0.8} />
      </mesh>
      <mesh geometry={westNorthBatch.beltGeo}>
        <meshStandardMaterial color="#e6dfd2" roughness={0.82} />
      </mesh>
      {westNorthBatch.solarGeo && (
        <mesh geometry={westNorthBatch.solarGeo}>
          <meshStandardMaterial map={solarTex} roughness={0.35} metalness={0.4} />
        </mesh>
      )}

      <group position={[-55.0, 0, -34]}>
        <mesh position={[1.2, 0.08, 0]} receiveShadow>
          <boxGeometry args={[2.6, 0.16, 4.4]} />
          <meshStandardMaterial color="#b4aca0" roughness={0.9} />
        </mesh>
        <mesh position={[1.1, 3.35, 0]} castShadow>
          <boxGeometry args={[2.4, 0.28, 4.2]} />
          <meshStandardMaterial color={MAROON} roughness={0.78} />
        </mesh>
        <mesh position={[2.0, 1.7, -1.75]} castShadow>
          <cylinderGeometry args={[0.12, 0.14, 3.2, 10]} />
          <meshStandardMaterial color="#e7dfd0" roughness={0.85} />
        </mesh>
        <mesh position={[2.0, 1.7, 1.75]} castShadow>
          <cylinderGeometry args={[0.12, 0.14, 3.2, 10]} />
          <meshStandardMaterial color="#e7dfd0" roughness={0.85} />
        </mesh>
        <mesh position={[0.06, 1.55, 0]}>
          <boxGeometry args={[0.16, 2.75, 2.5]} />
          <meshStandardMaterial color="#1f2937" roughness={0.45} metalness={0.35} />
        </mesh>
        <mesh position={[0.12, 1.55, -0.6]}>
          <boxGeometry args={[0.08, 2.45, 1.05]} />
          <meshStandardMaterial color="#3b261d" roughness={0.65} />
        </mesh>
        <mesh position={[0.12, 1.55, 0.6]}>
          <boxGeometry args={[0.08, 2.45, 1.05]} />
          <meshStandardMaterial color="#3b261d" roughness={0.65} />
        </mesh>
        <mesh position={[2.22, 3.72, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[3.4, 0.72]} />
          <meshStandardMaterial map={girlsHostelSignTex} roughness={0.6} />
        </mesh>
      </group>

      {/* =========================================================
          6. NORTH ACADEMIC ANNEX (Enterable Library)
          ========================================================= */}
      <LibraryInterior detailsLoaded={loadedInteriors.library} />

      {/* =========================================================
          7. PERIMETER BOUNDARY WALL (spatially batched visual, 1:1 colliders)
          ========================================================= */}
      <RigidBody type="fixed" colliders={false}>
        {PERIMETER_WALLS.map((pw, idx) => (
          <CuboidCollider key={`perim_col_${idx}`} args={pw.colArgs} position={pw.colPos} />
        ))}
      </RigidBody>
      <mesh geometry={perimeterBatch.wallGeo} material={wallMat} castShadow receiveShadow />
      <mesh geometry={perimeterBatch.capGeo} material={terracottaMat} />
    </group>
  );
};
