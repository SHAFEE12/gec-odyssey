import React, { useMemo } from 'react';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { assetManager } from '../assets/assetManager';
import { campusMaterials } from '../assets/campusMaterials';
import {
  BookshelfProp,
  CeilingTubeLight,
  DeskWithChair,
  HostelBedProp,
  InteractiveDoor,
  NoticeboardProp,
  WallBox,
} from './InteriorComponents';

const CREAM = '#dfd5c5';
const MAROON = '#7d2621';

interface ModularInteriorProps {
  detailsLoaded: boolean;
}

/**
 * Boys Hostel 1 — Provisional Enterable Ground-Floor Room (G-101)
 * Occupies front/south bay of West wing (X: [51, 59], Z: [-22, -10])
 */
export const HostelRoomInterior: React.FC<ModularInteriorProps> = ({ detailsLoaded }) => {
  const tileTex = useMemo(() => assetManager.getInteriorTileTexture(), []);
  const solarTex = useMemo(() => assetManager.getSolarPanelTexture(), []);

  return (
    <group name="boys-hostel-1-enterable">
      {/* Upper stories solid cap (y: 4.2 -> 15.0) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[4, 5.4, 14]} position={[55, 9.6, -24]} />
        <mesh position={[55, 9.6, -24]} castShadow receiveShadow material={campusMaterials.getWallCreamMaterial()}>
          <boxGeometry args={[8, 10.8, 28]} />
        </mesh>
        <mesh position={[55, 14.65, -24]}>
          <boxGeometry args={[8.25, 0.7, 28.25]} />
          <meshStandardMaterial color={MAROON} roughness={0.8} />
        </mesh>
        <mesh position={[55, 15.45, -24]} rotation={[-0.18, 0, 0]}>
          <boxGeometry args={[5.8, 0.15, 16]} />
          <meshStandardMaterial map={solarTex} roughness={0.35} metalness={0.4} />
        </mesh>
      </RigidBody>

      {/* Solid rear portion of west wing (Z: [-38, -22]) */}
      <WallBox position={[55, 2.1, -30]} size={[8, 4.2, 16]} color={CREAM} castShadow />

      {/* Hollow Room G-101 Outer Walls (X: [51, 59], Z: [-22, -10]) */}
      <WallBox position={[58.8, 2.1, -16]} size={[0.4, 4.2, 12]} color={CREAM} castShadow />
      <WallBox position={[55, 2.1, -10.2]} size={[8, 4.2, 0.4]} color={CREAM} castShadow />
      {/* West Wall with OPEN doorway at Z: [-16.8, -15.2] */}
      <WallBox position={[51.2, 2.1, -19.4]} size={[0.4, 4.2, 5.2]} color={CREAM} castShadow />
      <WallBox position={[51.2, 2.1, -12.6]} size={[0.4, 4.2, 5.2]} color={CREAM} castShadow />
      <WallBox position={[51.2, 3.35, -16]} size={[0.4, 1.7, 1.6]} color={CREAM} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[55, 0.04, -16]} receiveShadow>
        <planeGeometry args={[7.4, 11.4]} />
        <meshStandardMaterial map={tileTex} roughness={0.6} />
      </mesh>

      <InteractiveDoor
        id="hostel_door"
        position={[51.2, 0, -16]}
        rotationY={Math.PI / 2}
        width={1.6}
        height={2.5}
      />

      {detailsLoaded && (
        <group>
          <CeilingTubeLight position={[55, 3.9, -16]} rotY={Math.PI / 2} />
          <HostelBedProp position={[57.2, 0, -12.2]} rotY={Math.PI / 2} />
          <HostelBedProp position={[57.2, 0, -19.8]} rotY={Math.PI / 2} />
          <DeskWithChair position={[56.0, 0, -16]} rotY={Math.PI / 2} />
          <NoticeboardProp position={[54.8, 1.65, -10.46]} rotY={Math.PI} />
        </group>
      )}
    </group>
  );
};

/**
 * North Academic Annex — Provisional Enterable Campus Library
 * Footprint: X: [-29, 1], Z: [-85, -71], Y: [0, 11]
 */
export const LibraryInterior: React.FC<ModularInteriorProps> = ({ detailsLoaded }) => {
  const tileTex = useMemo(() => assetManager.getInteriorTileTexture(), []);
  const solarTex = useMemo(() => assetManager.getSolarPanelTexture(), []);

  return (
    <group name="campus-library-enterable">
      {/* Upper cap (y: 4.2 -> 11.0) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[15, 3.4, 7]} position={[-14, 7.6, -78]} />
        <mesh position={[-14, 7.6, -78]} castShadow receiveShadow material={campusMaterials.getWallCreamMaterial()}>
          <boxGeometry args={[30, 6.8, 14]} />
        </mesh>
        <mesh position={[-14, 10.65, -78]} material={campusMaterials.getTerracottaMaterial()}>
          <boxGeometry args={[30.25, 0.7, 14.25]} />
        </mesh>
        <mesh position={[-14, 11.45, -78]} rotation={[-0.18, 0, 0]}>
          <boxGeometry args={[21, 0.15, 8.5]} />
          <meshStandardMaterial map={solarTex} roughness={0.35} metalness={0.4} />
        </mesh>
      </RigidBody>
      {/* Library south facade windows & chhajja sunshades */}
      {[-24, -19.5, -8.5, -4].map((wx) => (
        <group key={`lib_win_${wx}`} position={[wx, 7.4, -70.94]}>
          <mesh material={campusMaterials.getMetalMaterial()}>
            <boxGeometry args={[2.5, 1.8, 0.12]} />
          </mesh>
          <mesh position={[0, 0, 0.05]} material={campusMaterials.getGlassMaterial()}>
            <planeGeometry args={[2.25, 1.55]} />
          </mesh>
          <mesh position={[0, 0.96, 0.22]} material={campusMaterials.getWallCreamMaterial()}>
            <boxGeometry args={[2.75, 0.14, 0.5]} />
          </mesh>
        </group>
      ))}

      {/* Hollow Ground Floor Walls */}
      <WallBox position={[-14, 2.1, -84.8]} size={[30, 4.2, 0.4]} color={CREAM} castShadow />
      <WallBox position={[-28.8, 2.1, -78]} size={[0.4, 4.2, 14]} color={CREAM} castShadow />
      <WallBox position={[0.8, 2.1, -78]} size={[0.4, 4.2, 14]} color={CREAM} castShadow />
      {/* South Front Wall facing Pond with OPEN double doorway [-15.8, -12.2] */}
      <WallBox position={[-22.4, 2.1, -71.2]} size={[13.2, 4.2, 0.4]} color={CREAM} castShadow />
      <WallBox position={[-5.6, 2.1, -71.2]} size={[13.2, 4.2, 0.4]} color={CREAM} castShadow />
      <WallBox position={[-14, 3.45, -71.2]} size={[3.6, 1.5, 0.4]} color={CREAM} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-14, 0.04, -78]} receiveShadow>
        <planeGeometry args={[29.2, 13.2]} />
        <meshStandardMaterial map={tileTex} roughness={0.55} />
      </mesh>

      <InteractiveDoor
        id="library_door"
        position={[-14, 0, -71.2]}
        width={3.6}
        height={2.7}
        isDouble
        swingDirection={-1}
      />

      {detailsLoaded && (
        <group>
          <CeilingTubeLight position={[-22, 3.9, -78]} />
          <CeilingTubeLight position={[-14, 3.9, -78]} />
          <CeilingTubeLight position={[-6, 3.9, -78]} />
          <BookshelfProp position={[-24.5, 0, -83.8]} />
          <BookshelfProp position={[-19.5, 0, -83.8]} />
          <BookshelfProp position={[-8.5, 0, -83.8]} />
          <BookshelfProp position={[-3.5, 0, -83.8]} />
          <DeskWithChair position={[-20, 0, -76.8]} rotY={Math.PI} />
          <DeskWithChair position={[-8, 0, -76.8]} rotY={Math.PI} />
          <NoticeboardProp position={[-14, 1.65, -84.5]} />
        </group>
      )}
    </group>
  );
};

/**
 * Workshop & Solar Hall (West Bay) — Provisional Enterable Campus Canteen
 * Footprint: total hall X: [49, 71], Z: [20, 36]; hollow canteen X: [49, 62], Z: [20, 36]
 */
export const CanteenInterior: React.FC<ModularInteriorProps> = ({ detailsLoaded }) => {
  const tileTex = useMemo(() => assetManager.getInteriorTileTexture(), []);
  const solarTex = useMemo(() => assetManager.getSolarPanelTexture(), []);

  return (
    <group name="campus-canteen-enterable">
      {/* Upper hall & sloped solar roof (y: 4.2 -> 8.4) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[11, 2.1, 8]} position={[60, 6.3, 28]} />
        <mesh position={[60, 6.3, 28]} castShadow receiveShadow material={campusMaterials.getWallCreamMaterial()}>
          <boxGeometry args={[22, 4.2, 16]} />
        </mesh>
        <mesh position={[60, 8.15, 28]} material={campusMaterials.getTerracottaMaterial()}>
          <boxGeometry args={[22.3, 0.5, 16.3]} />
        </mesh>
        <mesh position={[60, 9.2, 28]} rotation={[0.12, 0, 0]} castShadow>
          <boxGeometry args={[23, 0.5, 17]} />
          <meshStandardMaterial map={solarTex} roughness={0.35} metalness={0.45} />
        </mesh>
        {/* Plinth base & architectural pilasters around Workshop / Canteen */}
        <mesh position={[60, 0.45, 28]} receiveShadow>
          <boxGeometry args={[22.14, 0.9, 16.14]} />
          <meshStandardMaterial color="#3c3e42" roughness={0.9} />
        </mesh>
        <mesh position={[60, 4.2, 28]}>
          <boxGeometry args={[22.14, 0.28, 16.14]} />
          <meshStandardMaterial color="#e6dfd2" roughness={0.82} />
        </mesh>
        {/* Red entrance canopy */}
        <mesh position={[48.2, 3.2, 28]} castShadow>
          <boxGeometry args={[2.5, 0.6, 6]} />
          <meshStandardMaterial color={MAROON} roughness={0.75} />
        </mesh>
      </RigidBody>
      {/* Clerestory & hall windows breaking up South & West Workshop walls */}
      {[53, 58, 63, 68].map((wx) => (
        <group key={`ws_s_${wx}`} position={[wx, 5.8, 36.04]}>
          <mesh material={campusMaterials.getMetalMaterial()}>
            <boxGeometry args={[2.6, 1.5, 0.12]} />
          </mesh>
          <mesh position={[0, 0, 0.06]} material={campusMaterials.getGlassMaterial()}>
            <planeGeometry args={[2.35, 1.25]} />
          </mesh>
          <mesh position={[0, 0.84, 0.22]} material={campusMaterials.getWallCreamMaterial()}>
            <boxGeometry args={[2.8, 0.14, 0.48]} />
          </mesh>
        </group>
      ))}
      {[23, 28, 33].map((wz) => (
        <group key={`ws_w_${wz}`} position={[48.96, 5.8, wz]} rotation={[0, -Math.PI / 2, 0]}>
          <mesh material={campusMaterials.getMetalMaterial()}>
            <boxGeometry args={[2.6, 1.5, 0.12]} />
          </mesh>
          <mesh position={[0, 0, 0.06]} material={campusMaterials.getGlassMaterial()}>
            <planeGeometry args={[2.35, 1.25]} />
          </mesh>
          <mesh position={[0, 0.84, 0.22]} material={campusMaterials.getWallCreamMaterial()}>
            <boxGeometry args={[2.8, 0.14, 0.48]} />
          </mesh>
        </group>
      ))}

      {/* Solid East Workshop half (X: [62, 71]) */}
      <WallBox position={[66.5, 2.1, 28]} size={[9, 4.2, 16]} color={CREAM} castShadow />

      {/* Hollow Canteen Perimeter Walls (X: [49, 62], Z: [20, 36]) */}
      <WallBox position={[55.5, 2.1, 20.2]} size={[13, 4.2, 0.4]} color={CREAM} castShadow />
      <WallBox position={[55.5, 2.1, 35.8]} size={[13, 4.2, 0.4]} color={CREAM} castShadow />
      {/* West Front Wall with OPEN doorway Z: [26.8, 29.2] */}
      <WallBox position={[49.2, 2.1, 23.4]} size={[0.4, 4.2, 6.8]} color={CREAM} castShadow />
      <WallBox position={[49.2, 2.1, 32.6]} size={[0.4, 4.2, 6.8]} color={CREAM} castShadow />
      <WallBox position={[49.2, 3.45, 28]} size={[0.4, 1.5, 2.4]} color={CREAM} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[55.5, 0.04, 28]} receiveShadow>
        <planeGeometry args={[12.6, 15.2]} />
        <meshStandardMaterial map={tileTex} roughness={0.55} />
      </mesh>

      <InteractiveDoor
        id="canteen_door"
        position={[49.2, 0, 28]}
        rotationY={Math.PI / 2}
        width={2.4}
        height={2.7}
        isDouble
      />

      {detailsLoaded && (
        <group>
          <CeilingTubeLight position={[55.5, 3.9, 24.5]} rotY={Math.PI / 2} />
          <CeilingTubeLight position={[55.5, 3.9, 31.5]} rotY={Math.PI / 2} />
          {/* Serving Counter along east wall */}
          <RigidBody type="fixed" colliders={false}>
            <CuboidCollider args={[0.55, 0.55, 4.5]} position={[60.5, 0.55, 28]} />
            <mesh position={[60.5, 0.55, 28]}>
              <boxGeometry args={[1.1, 1.1, 9.0]} />
              <meshStandardMaterial color={MAROON} roughness={0.65} />
            </mesh>
            <mesh position={[60.5, 1.14, 28]}>
              <boxGeometry args={[1.25, 0.08, 9.2]} />
              <meshStandardMaterial color="#e6e0d5" roughness={0.35} />
            </mesh>
          </RigidBody>
          <NoticeboardProp position={[61.75, 1.8, 28]} rotY={-Math.PI / 2} />
          <DeskWithChair position={[54.5, 0, 24.2]} rotY={0} />
          <DeskWithChair position={[54.5, 0, 31.8]} rotY={Math.PI} />
        </group>
      )}
    </group>
  );
};
