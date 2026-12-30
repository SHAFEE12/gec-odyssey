import React from 'react';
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

// Shared campus architectural palette (matched to GEC Sheikhpura photos)
const CREAM = '#e7dfd0';
const TERRACOTTA = '#a96248';
const MAROON = '#7d2621';
const DARK_BASE = '#3c3e42';

interface WingProps {
  position: [number, number, number];
  size: [number, number, number];
  color?: string;
  accentColor?: string;
  withSolar?: boolean;
}

const CampusWing: React.FC<WingProps> = ({
  position,
  size,
  color = CREAM,
  accentColor = TERRACOTTA,
  withSolar = false,
}) => {
  const [w, h, d] = size;
  const solarTex = React.useMemo(() => assetManager.getSolarPanelTexture(), []);
  const wallMat = color === CREAM ? campusMaterials.getWallCreamMaterial() : undefined;
  const trimMat = accentColor === TERRACOTTA ? campusMaterials.getTerracottaMaterial() : undefined;

  return (
    <RigidBody type="fixed" colliders={false}>
      <CuboidCollider args={[w / 2, h / 2, d / 2]} position={position} />
      <group position={position}>
        {/* Main body (plaster PBR texture instead of flat solid white) */}
        <mesh castShadow receiveShadow material={wallMat}>
          <boxGeometry args={[w, h, d]} />
          {!wallMat && <meshStandardMaterial color={color} roughness={0.88} />}
        </mesh>
        {/* Dark plinth base */}
        <mesh position={[0, -h / 2 + 0.45, 0]} receiveShadow>
          <boxGeometry args={[w + 0.14, 0.9, d + 0.14]} />
          <meshStandardMaterial color={DARK_BASE} roughness={0.9} />
        </mesh>
        {/* Top terracotta parapet trim */}
        <mesh position={[0, h / 2 - 0.35, 0]} material={trimMat}>
          <boxGeometry args={[w + 0.28, 0.72, d + 0.28]} />
          {!trimMat && <meshStandardMaterial color={accentColor} roughness={0.8} />}
        </mesh>
        {/* Horizontal floor belt courses */}
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[w + 0.12, 0.32, d + 0.12]} />
          <meshStandardMaterial color="#e6dfd2" roughness={0.82} />
        </mesh>
        {h >= 14 && (
          <mesh position={[0, h * 0.22, 0]}>
            <boxGeometry args={[w + 0.12, 0.28, d + 0.12]} />
            <meshStandardMaterial color="#e6dfd2" roughness={0.82} />
          </mesh>
        )}
        {/* Optional rooftop solar array */}
        {withSolar && (
          <mesh position={[0, h / 2 + 0.45, 0]} rotation={[-0.18, 0, 0]}>
            <boxGeometry args={[w * 0.72, 0.15, d * 0.6]} />
            <meshStandardMaterial map={solarTex} roughness={0.35} metalness={0.4} />
          </mesh>
        )}
      </group>
    </RigidBody>
  );
};

export const Buildings: React.FC = () => {
  const loadedInteriors = useGameStore((s) => s.loadedInteriors);

  const girlsHostelSignTex = React.useMemo(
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

  const gateSignTex = React.useMemo(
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

        {/* West, Center-West, Center-East, East & Rear Academic Wings */}
        <CampusWing position={[-33, 6, 15]} size={[10, 12, 40]} withSolar />
        <CampusWing position={[-9, 6, 15]} size={[10, 12, 40]} withSolar />
        <CampusWing position={[9, 6, 15]} size={[10, 12, 40]} withSolar />
        <CampusWing position={[33, 6, 15]} size={[10, 12, 40]} withSolar />
        {/* Rear Wing with central archway gap AND north Badminton Courtyard archway (X: 19..23) */}
        <CampusWing position={[-22, 6, -9]} size={[32, 12, 10]} withSolar />
        <CampusWing position={[12.5, 6, -9]} size={[13, 12, 10]} withSolar />
        <CampusWing position={[30.5, 6, -9]} size={[15, 12, 10]} withSolar />
        {/* Upper bridge over north Badminton Courtyard archway */}
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[2, 4.2, 5]} position={[21, 7.8, -9]} />
          <mesh position={[21, 7.8, -9]} castShadow receiveShadow>
            <boxGeometry args={[4, 8.4, 10]} />
            <meshStandardMaterial color={CREAM} roughness={0.85} />
          </mesh>
        </RigidBody>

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
              {/* Court boundary lines */}
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
                <ringGeometry args={[2.95, 3.05, 4]} />
                <meshStandardMaterial color="#eef2f3" roughness={0.7} />
              </mesh>
              {/* Net */}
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

          {/* Left & Right Gate Pillars */}
          <mesh position={[-6.5, 2.5, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.2, 5, 2.2]} />
            <meshStandardMaterial color={CREAM} roughness={0.85} />
          </mesh>
          <mesh position={[6.5, 2.5, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.2, 5, 2.2]} />
            <meshStandardMaterial color={CREAM} roughness={0.85} />
          </mesh>
          {/* Overhead Gate Arch */}
          <mesh position={[0, 5.2, 0]} castShadow>
            <boxGeometry args={[15.5, 1.2, 1.8]} />
            <meshStandardMaterial color={TERRACOTTA} roughness={0.8} />
          </mesh>
          <mesh position={[0, 5.2, 0.92]}>
            <planeGeometry args={[11, 1.0]} />
            <meshStandardMaterial map={gateSignTex} roughness={0.5} />
          </mesh>
          {/* Guard Cabin */}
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
      <group position={[65, 0, -24]}>
        <CampusWing position={[10, 7.5, 0]} size={[8, 15, 28]} accentColor={MAROON} withSolar />
        <CampusWing position={[0, 7.5, -11]} size={[14, 15, 6]} accentColor={MAROON} />
      </group>
      <group position={[65, 0, -58]}>
        <CampusWing position={[-10, 7.5, 0]} size={[8, 15, 24]} accentColor={MAROON} withSolar />
        <CampusWing position={[10, 7.5, 0]} size={[8, 15, 24]} accentColor={MAROON} withSolar />
        <CampusWing position={[0, 7.5, -9]} size={[14, 15, 6]} accentColor={MAROON} />
      </group>

      {/* =========================================================
          5. GIRLS HOSTEL TOWER (West, 5-story cream & red base + East Entrance Porch)
          ========================================================= */}
      <CampusWing position={[-64, 9.5, -34]} size={[18, 19, 18]} accentColor={MAROON} withSolar />
      <group position={[-55.0, 0, -34]}>
        {/* Concrete entrance steps & walkway threshold */}
        <mesh position={[1.2, 0.08, 0]} receiveShadow>
          <boxGeometry args={[2.6, 0.16, 4.4]} />
          <meshStandardMaterial color="#b4aca0" roughness={0.9} />
        </mesh>
        {/* Entrance canopy overhang & support columns */}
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
        {/* Glass & wood double entrance doorway */}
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
        {/* Girls Hostel Signboard above porch */}
        <mesh position={[2.22, 3.72, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[3.4, 0.72]} />
          <meshStandardMaterial map={girlsHostelSignTex} roughness={0.6} />
        </mesh>
      </group>

      {/* =========================================================
          6. NORTH ACADEMIC ANNEX (Enterable Library) & FACULTY QUARTERS
          ========================================================= */}
      <LibraryInterior detailsLoaded={loadedInteriors.library} />
      <CampusWing position={[22, 6.5, -78]} size={[16, 13, 14]} accentColor={MAROON} />

      {/* =========================================================
          7. PERIMETER BOUNDARY WALL (with entrance gate gap & anti-tunneling colliders)
          ========================================================= */}
      <RigidBody type="fixed" colliders={false}>
        {/* South Wall Left */}
        <CuboidCollider args={[48, 2.2, 0.9]} position={[-55.5, 2.0, 74]} />
        <mesh position={[-55.5, 1.5, 74]} castShadow receiveShadow material={campusMaterials.getWallCreamMaterial()}>
          <boxGeometry args={[96, 3, 0.8]} />
        </mesh>
        <mesh position={[-55.5, 3.06, 74]} material={campusMaterials.getTerracottaMaterial()}>
          <boxGeometry args={[96.2, 0.16, 0.95]} />
        </mesh>
        {/* South Wall Right */}
        <CuboidCollider args={[48, 2.2, 0.9]} position={[55.5, 2.0, 74]} />
        <mesh position={[55.5, 1.5, 74]} castShadow receiveShadow material={campusMaterials.getWallCreamMaterial()}>
          <boxGeometry args={[96, 3, 0.8]} />
        </mesh>
        <mesh position={[55.5, 3.06, 74]} material={campusMaterials.getTerracottaMaterial()}>
          <boxGeometry args={[96.2, 0.16, 0.95]} />
        </mesh>
        {/* North Wall */}
        <CuboidCollider args={[104, 2.2, 0.9]} position={[0, 2.0, -95]} />
        <mesh position={[0, 1.5, -95]} castShadow receiveShadow material={campusMaterials.getWallCreamMaterial()}>
          <boxGeometry args={[208, 3, 0.8]} />
        </mesh>
        <mesh position={[0, 3.06, -95]} material={campusMaterials.getTerracottaMaterial()}>
          <boxGeometry args={[208.2, 0.16, 0.95]} />
        </mesh>
        {/* West Wall */}
        <CuboidCollider args={[0.9, 2.2, 84.5]} position={[-103.5, 2.0, -10.5]} />
        <mesh position={[-103.5, 1.5, -10.5]} castShadow receiveShadow material={campusMaterials.getWallCreamMaterial()}>
          <boxGeometry args={[0.8, 3, 169]} />
        </mesh>
        <mesh position={[-103.5, 3.06, -10.5]} material={campusMaterials.getTerracottaMaterial()}>
          <boxGeometry args={[0.95, 0.16, 169.2]} />
        </mesh>
        {/* East Wall */}
        <CuboidCollider args={[0.9, 2.2, 84.5]} position={[103.5, 2.0, -10.5]} />
        <mesh position={[103.5, 1.5, -10.5]} castShadow receiveShadow material={campusMaterials.getWallCreamMaterial()}>
          <boxGeometry args={[0.8, 3, 169]} />
        </mesh>
        <mesh position={[103.5, 3.06, -10.5]} material={campusMaterials.getTerracottaMaterial()}>
          <boxGeometry args={[0.95, 0.16, 169.2]} />
        </mesh>
      </RigidBody>
    </group>
  );
};
