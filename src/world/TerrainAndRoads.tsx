import React, { useMemo } from 'react';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { assetManager } from '../assets/assetManager';
import { QUALITY_PRESETS, useGameStore } from '../state/gameStore';
import { PondWater } from './PondWater';

export const TerrainAndRoads: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const aniso = QUALITY_PRESETS[graphicsQuality].anisotropy;
  const isWet = weatherMode === 'rain';

  const grassPbr = useMemo(() => assetManager.getPbrTextureSet('leafy_grass', 64, 64, aniso), [aniso]);
  const roadPbr = useMemo(() => assetManager.getPbrTextureSet('asphalt_02', 2, 18, aniso), [aniso]);
  const roadHoriPbr = useMemo(() => assetManager.getPbrTextureSet('asphalt_02', 18, 2, aniso), [aniso]);
  const plazaPbr = useMemo(() => assetManager.getPbrTextureSet('brushed_concrete', 14, 6, aniso), [aniso]);
  const soilPbr = useMemo(() => assetManager.getPbrTextureSet('brown_mud', 4, 8, aniso), [aniso]);

  const roadRough = isWet ? 0.24 : 0.85;
  const roadMetal = isWet ? 0.16 : 0.04;
  const plazaRough = isWet ? 0.28 : 0.78;
  const grassRough = isWet ? 0.68 : 0.94;

  return (
    <group>
      {/* Main campus & surrounding Bihar fields ground with solid physics collider */}
      <RigidBody type="fixed" colliders={false} friction={1.1}>
        <CuboidCollider args={[260, 1, 260]} position={[0, -1, 0]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <planeGeometry args={[520, 520]} />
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

      {/* Campus Pond & Stepped Ghat (animated water + concrete shoreline) */}
      <group position={[-14, 0, -43]}>
        <PondWater />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <ringGeometry args={[16.3, 17.8, 32]} />
          <meshStandardMaterial
            map={plazaPbr.map}
            normalMap={plazaPbr.normalMap ?? undefined}
            color="#c2bbb0"
            roughness={0.82}
          />
        </mesh>
        <RigidBody type="fixed">
          <mesh position={[0, 0.25, -16.5]} receiveShadow castShadow>
            <boxGeometry args={[10, 0.5, 2.5]} />
            <meshStandardMaterial
              map={plazaPbr.map}
              normalMap={plazaPbr.normalMap ?? undefined}
              color="#c8bfb0"
              roughness={0.84}
            />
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
