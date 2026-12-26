import React, { useMemo } from 'react';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { assetManager } from '../assets/assetManager';
import { PondWater } from './PondWater';

export const TerrainAndRoads: React.FC = () => {
  const roadTex = useMemo(() => assetManager.getRoadTexture(), []);
  const plazaTex = useMemo(() => assetManager.getPlazaTexture(), []);
  const grassTex = useMemo(() => assetManager.getGrassTexture(), []);

  return (
    <group>
      {/* Main campus & surrounding Bihar fields ground with solid physics collider */}
      <RigidBody type="fixed" colliders={false} friction={1.1}>
        <CuboidCollider args={[260, 1, 260]} position={[0, -1, 0]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <planeGeometry args={[520, 520]} />
          <meshStandardMaterial map={grassTex} color="#7ea16b" roughness={0.95} />
        </mesh>
      </RigidBody>

      {/* Outer agricultural field patches (from aerial photos) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-155, 0.01, 45]} receiveShadow>
        <planeGeometry args={[85, 110]} />
        <meshStandardMaterial color="#4f7c37" roughness={0.95} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[160, 0.01, -25]} receiveShadow>
        <planeGeometry args={[95, 140]} />
        <meshStandardMaterial color="#58873d" roughness={0.95} />
      </mesh>

      {/* Administrative Front Plaza */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 58]} receiveShadow>
        <planeGeometry args={[76, 26]} />
        <meshStandardMaterial map={plazaTex} roughness={0.55} metalness={0.08} />
      </mesh>

      {/* Approach Road from Outside Gate */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 108]} receiveShadow>
        <planeGeometry args={[10, 72]} />
        <meshStandardMaterial map={roadTex} roughness={0.75} />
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
        <meshStandardMaterial map={roadTex} roughness={0.75} />
      </mesh>

      {/* Internal Campus Ring Road - East */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[42, 0.026, 2]} receiveShadow>
        <planeGeometry args={[7, 134]} />
        <meshStandardMaterial map={roadTex} roughness={0.75} />
      </mesh>

      {/* Internal Campus Ring Road - West */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-42, 0.026, 2]} receiveShadow>
        <planeGeometry args={[7, 134]} />
        <meshStandardMaterial map={roadTex} roughness={0.75} />
      </mesh>

      {/* Internal Campus Ring Road - North */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, -64]} receiveShadow>
        <planeGeometry args={[94, 7]} />
        <meshStandardMaterial map={roadTex} roughness={0.75} />
      </mesh>

      {/* Central Connector Road (behind Academic Block, north of pond) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.024, -20]} receiveShadow>
        <planeGeometry args={[84, 6]} />
        <meshStandardMaterial map={roadTex} roughness={0.75} />
      </mesh>

      {/* Campus Pond & Stepped Ghat (animated water + shoreline) */}
      <group position={[-14, 0, -43]}>
        <PondWater />
        {/* Pond Concrete Rim */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <ringGeometry args={[16.3, 17.8, 32]} />
          <meshStandardMaterial color="#b9b1a3" roughness={0.85} />
        </mesh>
        {/* Stepped Ghat on North Bank */}
        <RigidBody type="fixed">
          <mesh position={[0, 0.25, -16.5]} receiveShadow castShadow>
            <boxGeometry args={[10, 0.5, 2.5]} />
            <meshStandardMaterial color="#c8bfb0" roughness={0.85} />
          </mesh>
        </RigidBody>
      </group>

      {/* Painted Parking Bay Markings at Main Gate & Plaza */}
      <group position={[0, 0.036, 59]}>
        {[-14.2, -10.8, -6.2, -3.4, 3.4, 6.2].map((x) => (
          <mesh key={`park_${x}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0, 0]}>
            <planeGeometry args={[0.14, 3.6]} />
            <meshStandardMaterial color="#e6dfd3" roughness={0.8} />
          </mesh>
        ))}
      </group>

      {/* Campus Playground / Sports Field (West side, south of Girls Hostel) */}
      <group position={[-70, 0, 22]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
          <planeGeometry args={[44, 62]} />
          <meshStandardMaterial color="#878e52" roughness={0.95} />
        </mesh>
        {/* Central sandy cricket/football pitch */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} receiveShadow>
          <planeGeometry args={[14, 34]} />
          <meshStandardMaterial color="#b89f74" roughness={0.95} />
        </mesh>
        {/* Football / Sports Goalposts */}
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
