import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { assetManager } from '../assets/assetManager';
import { campusMaterials } from '../assets/campusMaterials';
import { livePlayerTransform, liveVehicleTransform, QUALITY_PRESETS, useGameStore } from '../state/gameStore';
import { liveRaceRuntime } from '../racing/raceStore';
import { simulationLoop } from '../engine/simulationLoop';
import {
  EXTERNAL_BRIDGE_BOUNDS,
  EXTERNAL_ROAD_SEGMENTS,
} from './externalRoadNetwork';

interface ChunkVisibility {
  gateHub: boolean;
  westBridge: boolean;
  dhabaWest: boolean;
  northRidge: boolean;
  eastVillage: boolean;
  eastLoop: boolean;
  // Physics activation flags (tighter radius)
  physGateHub: boolean;
  physWestBridge: boolean;
  physDhabaWest: boolean;
  physNorthRidge: boolean;
  physEastVillage: boolean;
  physEastLoop: boolean;
}

const INITIAL_CHUNKS: ChunkVisibility = {
  gateHub: true,
  westBridge: false,
  dhabaWest: false,
  northRidge: false,
  eastVillage: false,
  eastLoop: false,
  physGateHub: true,
  physWestBridge: false,
  physDhabaWest: false,
  physNorthRidge: false,
  physEastVillage: false,
  physEastLoop: false,
};

const AgriculturalFields: React.FC = React.memo(() => {
  const fields = useMemo(
    () => [
      { pos: [-110, 0.012, 205] as [number, number, number], size: [140, 82] as [number, number], color: '#5c7844' },
      { pos: [110, 0.012, 210] as [number, number, number], size: [130, 86] as [number, number], color: '#6b8045' },
      { pos: [-260, 0.012, 215] as [number, number, number], size: [125, 84] as [number, number], color: '#848749' },
      { pos: [-255, 0.012, 40] as [number, number, number], size: [120, 140] as [number, number], color: '#587442' },
      { pos: [-240, 0.012, -105] as [number, number, number], size: [115, 90] as [number, number], color: '#7a8248' },
      { pos: [-110, 0.012, -142] as [number, number, number], size: [120, 62] as [number, number], color: '#607847' },
      { pos: [110, 0.012, -142] as [number, number, number], size: [110, 64] as [number, number], color: '#737f46' },
      { pos: [265, 0.012, 35] as [number, number, number], size: [105, 165] as [number, number], color: '#627c47' },
      { pos: [270, 0.012, -110] as [number, number, number], size: [100, 95] as [number, number], color: '#81854b' },
      { pos: [0, 0.012, -265] as [number, number, number], size: [260, 90] as [number, number], color: '#5e7645' },
    ],
    []
  );

  return (
    <group>
      {fields.map((f, idx) => (
        <mesh key={idx} rotation={[-Math.PI / 2, 0, 0]} position={f.pos} receiveShadow>
          <planeGeometry args={f.size} />
          <meshStandardMaterial color={f.color} roughness={0.96} />
        </mesh>
      ))}
    </group>
  );
});

const InstancedRoadsideInfrastructure: React.FC = React.memo(() => {
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const armRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const crownUpperRef = useRef<THREE.InstancedMesh>(null);
  const barkPbr = useMemo(() => assetManager.getPbrTextureSet('bark_brown_02', 2, 4, 2), []);
  const grassPbr = useMemo(() => assetManager.getPbrTextureSet('leafy_grass', 2, 2, 2), []);

  const poles = useMemo(() => {
    const arr: { x: number; z: number; rot: number }[] = [];
    // Highway utility poles along south highway & north ridge
    for (let x = -290; x <= 300; x += 38) {
      if (Math.abs(x) < 18) continue;
      arr.push({ x, z: 136.5, rot: 0 });
    }
    for (let x = -190; x <= 200; x += 46) {
      arr.push({ x, z: -202, rot: 0 });
    }
    for (let z = -80; z <= 100; z += 44) {
      arr.push({ x: -367, z, rot: Math.PI / 2 });
      arr.push({ x: 357, z, rot: Math.PI / 2 });
    }
    return arr;
  }, []);

  const trees = useMemo(() => {
    const arr: { x: number; z: number; s: number }[] = [];
    for (let x = -290; x <= 310; x += 28) {
      if (Math.abs(x) < 28 || Math.abs(x + 140) < 22) continue;
      arr.push({ x, z: 154 + ((Math.abs(x) * 7) % 5), s: 0.9 + ((Math.abs(x) % 5) * 0.1) });
      if (Math.abs(x + 235) > 22) {
        arr.push({ x: x + 12, z: 133 - ((Math.abs(x) * 3) % 4), s: 0.85 + ((Math.abs(x) % 4) * 0.12) });
      }
    }
    for (let x = -195; x <= 205; x += 32) {
      arr.push({ x, z: -178, s: 0.95 + ((Math.abs(x) % 3) * 0.12) });
      arr.push({ x: x + 14, z: -208, s: 1.0 + ((Math.abs(x) % 4) * 0.1) });
    }
    for (let z = -120; z <= 110; z += 30) {
      arr.push({ x: -374, z, s: 1.05 });
      arr.push({ x: 365, z, s: 0.98 });
      arr.push({ x: 173, z: z * 0.85, s: 0.92 });
    }
    return arr;
  }, []);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    if (poleRef.current && armRef.current) {
      poles.forEach((p, i) => {
        dummy.position.set(p.x, 3.2, p.z);
        dummy.rotation.set(0, p.rot, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        poleRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p.x, 6.1, p.z);
        dummy.updateMatrix();
        armRef.current!.setMatrixAt(i, dummy.matrix);
      });
      poleRef.current.instanceMatrix.needsUpdate = true;
      armRef.current.instanceMatrix.needsUpdate = true;
    }

    if (trunkRef.current && crownRef.current && crownUpperRef.current) {
      const shades = [
        new THREE.Color('#4d6f3b'),
        new THREE.Color('#5a7c45'),
        new THREE.Color('#426134'),
        new THREE.Color('#65834b'),
      ];
      trees.forEach((t, i) => {
        const yaw = (i * 1.1) % (Math.PI * 2);
        dummy.position.set(t.x, 1.85 * t.s, t.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.setScalar(t.s);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x + Math.sin(yaw) * 0.28, 4.15 * t.s, t.z + Math.cos(yaw) * 0.28);
        dummy.rotation.set(0.08, yaw, 0.05);
        dummy.scale.set(t.s * 1.38, t.s * 0.92, t.s * 1.32);
        dummy.updateMatrix();
        crownRef.current!.setMatrixAt(i, dummy.matrix);
        crownRef.current!.setColorAt(i, shades[i % shades.length]);

        dummy.position.set(t.x - Math.cos(yaw) * 0.35, 5.15 * t.s, t.z + Math.sin(yaw) * 0.35);
        dummy.rotation.set(-0.06, yaw + 1.0, -0.04);
        dummy.scale.set(t.s * 0.98, t.s * 0.85, t.s * 1.02);
        dummy.updateMatrix();
        crownUpperRef.current!.setMatrixAt(i, dummy.matrix);
        crownUpperRef.current!.setColorAt(i, shades[(i + 1) % shades.length]);
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      crownRef.current.instanceMatrix.needsUpdate = true;
      if (crownRef.current.instanceColor) crownRef.current.instanceColor.needsUpdate = true;
      crownUpperRef.current.instanceMatrix.needsUpdate = true;
      if (crownUpperRef.current.instanceColor) crownUpperRef.current.instanceColor.needsUpdate = true;
    }
  }, [poles, trees]);

  return (
    <group>
      <instancedMesh ref={poleRef} args={[undefined, undefined, poles.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.1, 0.13, 6.4, 6]} />
        <meshStandardMaterial color="#8c8a83" roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={armRef} args={[undefined, undefined, poles.length]} frustumCulled={false}>
        <boxGeometry args={[1.4, 0.1, 0.1]} />
        <meshStandardMaterial color="#575b61" metalness={0.4} roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, trees.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.19, 0.35, 3.7, 7]} />
        <meshStandardMaterial
          map={barkPbr.map}
          normalMap={barkPbr.normalMap ?? undefined}
          color="#6c523c"
          roughness={0.94}
        />
      </instancedMesh>
      <instancedMesh ref={crownRef} args={[undefined, undefined, trees.length]} frustumCulled={false}>
        <dodecahedronGeometry args={[1.95, 1]} />
        <meshStandardMaterial map={grassPbr.map} color="#ffffff" roughness={0.94} />
      </instancedMesh>
      <instancedMesh ref={crownUpperRef} args={[undefined, undefined, trees.length]} frustumCulled={false}>
        <dodecahedronGeometry args={[1.65, 1]} />
        <meshStandardMaterial map={grassPbr.map} color="#ffffff" roughness={0.94} />
      </instancedMesh>
    </group>
  );
});

export const ExternalWorld: React.FC = () => {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const weatherMode = useGameStore((s) => s.weatherMode);
  const period = useGameStore((s) => s.clockDisplay.period);
  const aniso = QUALITY_PRESETS[graphicsQuality].anisotropy;
  const isWet = weatherMode === 'rain';
  const isNight = period === 'night' || period === 'evening';

  const [chunks, setChunks] = useState<ChunkVisibility>(INITIAL_CHUNKS);
  const checkTimerRef = useRef(0);

  const roadPbr = useMemo(() => assetManager.getPbrTextureSet('asphalt_02', 2, 14, aniso), [aniso]);
  const plazaPbr = useMemo(() => assetManager.getPbrTextureSet('brushed_concrete', 6, 6, aniso), [aniso]);
  const soilPbr = useMemo(() => assetManager.getPbrTextureSet('brown_mud', 4, 4, aniso), [aniso]);

  const dhabaSignTex = useMemo(
    () => assetManager.getSignTexture('dhaba_sign', 'KISAN DHABA', 'CHAI • SNACKS • HIGHWAY', '#6e2c1e', '#f5e7cf'),
    []
  );
  const villageSignTex = useMemo(
    () => assetManager.getSignTexture('village_sign', 'KHETPURA TOLA', 'SLOW • VILLAGE AHEAD', '#2d3748', '#f8fafc'),
    []
  );
  const hwySignTex = useMemo(
    () => assetManager.getSignTexture('hwy_sign', 'STATE HIGHWAY', '<- DHABA   OUTPOST ->', '#1e4d3b', '#f8fafc'),
    []
  );

  // Predictive, hysteresis-guarded 4 Hz spatial chunk streaming (max 1 mount per tick)
  useFrame((_, delta) => {
    if (!simulationLoop.isSubsystemEnabled('worldStreaming')) return;
    checkTimerRef.current += delta;
    if (checkTimerRef.current < 0.25) return;
    checkTimerRef.current = 0;

    const leadSec = liveVehicleTransform.active ? 3.2 : 0.8;
    const vx = liveVehicleTransform.active
      ? Math.sin(liveVehicleTransform.yaw) * liveVehicleTransform.speedMs
      : 0;
    const vz = liveVehicleTransform.active
      ? Math.cos(liveVehicleTransform.yaw) * liveVehicleTransform.speedMs
      : 0;
    const px = livePlayerTransform.x + vx * leadSec;
    const pz = livePlayerTransform.z + vz * leadSec;
    const raceActive = liveRaceRuntime.active;

    const dGate = Math.hypot(px - 10, pz - 126);
    const dBridge = Math.hypot(px + 140, pz - 144);
    const dDhaba = Math.hypot(px + 250, pz - 120);
    const dNorth = Math.hypot(px, pz + 190);
    const dVillage = Math.hypot(px - 195, pz - 120);
    const dEast = Math.hypot(px - 335, pz - 20);

    setChunks((prev) => {
      const next: ChunkVisibility = { ...prev };
      let mountedOne = false;
      const evalFlag = (cur: boolean, dist: number, enterR: number, exitR: number): boolean => {
        const want = raceActive || (cur ? dist < exitR : dist < enterR);
        if (want && !cur) {
          if (mountedOne) return false;
          mountedOne = true;
          return true;
        }
        return want;
      };

      next.gateHub = evalFlag(prev.gateHub, dGate, 285, 315);
      next.westBridge = evalFlag(prev.westBridge, dBridge, 315, 345);
      next.dhabaWest = evalFlag(prev.dhabaWest, dDhaba, 315, 345);
      next.northRidge = evalFlag(prev.northRidge, dNorth, 335, 365);
      next.eastVillage = evalFlag(prev.eastVillage, dVillage, 315, 345);
      next.eastLoop = evalFlag(prev.eastLoop, dEast, 335, 365);

      next.physGateHub = raceActive || (prev.physGateHub ? dGate < 170 : dGate < 155);
      next.physWestBridge = raceActive || (prev.physWestBridge ? dBridge < 180 : dBridge < 165);
      next.physDhabaWest = raceActive || (prev.physDhabaWest ? dDhaba < 170 : dDhaba < 155);
      next.physNorthRidge = raceActive || (prev.physNorthRidge ? dNorth < 180 : dNorth < 165);
      next.physEastVillage = raceActive || (prev.physEastVillage ? dVillage < 170 : dVillage < 155);
      next.physEastLoop = raceActive || (prev.physEastLoop ? dEast < 180 : dEast < 165);

      let activeCount = 0;
      if (next.gateHub) activeCount++;
      if (next.westBridge) activeCount++;
      if (next.dhabaWest) activeCount++;
      if (next.northRidge) activeCount++;
      if (next.eastVillage) activeCount++;
      if (next.eastLoop) activeCount++;
      simulationLoop.counters.activeChunks = activeCount;

      if (
        prev.gateHub === next.gateHub &&
        prev.westBridge === next.westBridge &&
        prev.dhabaWest === next.dhabaWest &&
        prev.northRidge === next.northRidge &&
        prev.eastVillage === next.eastVillage &&
        prev.eastLoop === next.eastLoop &&
        prev.physGateHub === next.physGateHub &&
        prev.physWestBridge === next.physWestBridge &&
        prev.physDhabaWest === next.physDhabaWest &&
        prev.physNorthRidge === next.physNorthRidge &&
        prev.physEastVillage === next.physEastVillage &&
        prev.physEastLoop === next.physEastLoop
      ) {
        return prev;
      }
      return next;
    });
  });

  const roadRough = isWet ? 0.24 : 0.85;
  const roadMetal = isWet ? 0.16 : 0.04;
  const roadColor = isWet ? '#6c747e' : '#8c939c';

  return (
    <group name="external-bihar-world">
      {/* Always-visible agricultural patchwork & continuous external asphalt network */}
      <AgriculturalFields />
      <InstancedRoadsideInfrastructure />

      {/* Continuous Asphalt Road Ribbons + Earthy Shoulders + Centerlines */}
      <group>
        {EXTERNAL_ROAD_SEGMENTS.slice(1).map((seg, idx) => (
          <group key={`ext_road_${idx}`} position={[seg.midX, 0, seg.midZ]} rotation={[0, seg.angle, 0]}>
            {/* Earthy verge/shoulder */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]} receiveShadow>
              <planeGeometry args={[seg.halfWidth * 2 + 2.4, seg.length + 3]} />
              <meshStandardMaterial map={soilPbr.map} color="#8a7459" roughness={0.95} />
            </mesh>
            {/* Asphalt road surface */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.024, 0]} receiveShadow>
              <planeGeometry args={[seg.halfWidth * 2, seg.length + 2.2]} />
              <meshStandardMaterial
                map={roadPbr.map}
                normalMap={roadPbr.normalMap ?? undefined}
                roughnessMap={roadPbr.roughnessMap ?? undefined}
                color={roadColor}
                roughness={roadRough}
                metalness={roadMetal}
              />
            </mesh>
            {/* Subtle highway centerline */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.029, 0]}>
              <planeGeometry args={[0.18, seg.length]} />
              <meshStandardMaterial color="#d8d2c5" roughness={0.85} />
            </mesh>
          </group>
        ))}

        {/* Smooth Circular Junction Pads at Key Intersections */}
        {[
          [0, 144, 7.5],
          [-310, 144, 7.0],
          [180, 144, 7.0],
          [320, 144, 7.0],
          [-210, -185, 6.2],
          [225, -175, 6.2],
        ].map(([jx, jz, jr], idx) => (
          <mesh key={`junc_${idx}`} rotation={[-Math.PI / 2, 0, 0]} position={[jx, 0.026, jz]} receiveShadow>
            <circleGeometry args={[jr, 24]} />
            <meshStandardMaterial map={roadPbr.map} color={roadColor} roughness={roadRough} metalness={roadMetal} />
          </mesh>
        ))}

        {/* Dirt & gravel turnout spur from East Highway into Old Brick Kiln Yard */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[328, 0.022, 28]} receiveShadow>
          <planeGeometry args={[46, 6.2]} />
          <meshStandardMaterial map={soilPbr.map} normalMap={soilPbr.normalMap ?? undefined} color="#78654f" roughness={0.96} />
        </mesh>
      </group>

      {/* Highway Direction Signboard at Main Gate Junction */}
      <group position={[-9.5, 0, 136]}>
        <mesh position={[0, 1.5, 0]}>
          <cylinderGeometry args={[0.07, 0.08, 3.0, 6]} />
          <meshStandardMaterial color="#64748b" metalness={0.5} />
        </mesh>
        <mesh position={[0, 2.75, 0.08]}>
          <boxGeometry args={[3.4, 1.1, 0.1]} />
          <meshStandardMaterial map={hwySignTex} roughness={0.5} />
        </mesh>
      </group>

      {/* CHUNK 0: Gate Racing Hub Paved Apron */}
      {chunks.gateHub && (
        <group position={[15.5, 0, 126]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.028, 0]} receiveShadow>
            <planeGeometry args={[18, 22]} />
            <meshStandardMaterial
              map={plazaPbr.map}
              normalMap={plazaPbr.normalMap ?? undefined}
              color={isWet ? '#7d858d' : '#a7a197'}
              roughness={isWet ? 0.3 : 0.8}
            />
          </mesh>
          {/* Checkered line on Gate Junction */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-15.5, 0.032, 18]}>
            <planeGeometry args={[12, 1.4]} />
            <meshStandardMaterial color="#e5e0d5" roughness={0.78} />
          </mesh>
        </group>
      )}

      {/* CHUNK 1: Chhoti Nadi Stream & Concrete Bridge (x = -140, z = 144) */}
      {chunks.westBridge && (
        <group>
          {/* Seasonal stream channel crossing north-south under highway */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-140, -0.35, 144]}>
            <planeGeometry args={[20, 280]} />
            <meshStandardMaterial color="#2a4f4a" roughness={0.22} metalness={0.35} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-140, -0.38, 144]}>
            <planeGeometry args={[25, 280]} />
            <meshStandardMaterial map={soilPbr.map} color="#5e4d3b" roughness={0.94} />
          </mesh>

          {/* Elevated Concrete Bridge Deck, Sloped Approach Ramps & Safety Parapets */}
          <group position={[-140, 0, 144]}>
            <mesh position={[0, 0.14, 0]} receiveShadow castShadow>
              <boxGeometry args={[32, 0.28, 13]} />
              <meshStandardMaterial map={plazaPbr.map} color="#b2aba0" roughness={0.82} />
            </mesh>
            {/* West & East sloped approach aprons */}
            <mesh position={[-19.8, 0.14, 0]} rotation={[0, 0, 0.032]} receiveShadow>
              <boxGeometry args={[8.2, 0.12, 12.6]} />
              <meshStandardMaterial map={roadPbr.map} color={roadColor} roughness={roadRough} />
            </mesh>
            <mesh position={[19.8, 0.14, 0]} rotation={[0, 0, -0.032]} receiveShadow>
              <boxGeometry args={[8.2, 0.12, 12.6]} />
              <meshStandardMaterial map={roadPbr.map} color={roadColor} roughness={roadRough} />
            </mesh>
            <mesh position={[0, 0.72, -6.2]} castShadow>
              <boxGeometry args={[32, 0.9, 0.45]} />
              <meshStandardMaterial map={plazaPbr.map} color="#c5beb2" roughness={0.8} />
            </mesh>
            <mesh position={[0, 0.72, 6.2]} castShadow>
              <boxGeometry args={[32, 0.9, 0.45]} />
              <meshStandardMaterial map={plazaPbr.map} color="#c5beb2" roughness={0.8} />
            </mesh>
            {chunks.physWestBridge && (
              <RigidBody type="fixed" colliders={false}>
                <CuboidCollider args={[16, 0.14, 6.5]} position={[0, 0.14, 0]} />
                <CuboidCollider args={[4.1, 0.06, 6.3]} position={[-19.8, 0.14, 0]} rotation={[0, 0, 0.032]} />
                <CuboidCollider args={[4.1, 0.06, 6.3]} position={[19.8, 0.14, 0]} rotation={[0, 0, -0.032]} />
                <CuboidCollider args={[16, 0.48, 0.25]} position={[0, 0.72, -6.2]} />
                <CuboidCollider args={[16, 0.48, 0.25]} position={[0, 0.72, 6.2]} />
              </RigidBody>
            )}
          </group>
        </group>
      )}

      {/* CHUNK 2: Kisan Dhaba & West Highway Hub */}
      {chunks.dhabaWest && (
        <group position={[-235, 0, 118]}>
          {/* Dhaba Gravel/Concrete Forecourt */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 11]} receiveShadow>
            <planeGeometry args={[32, 16]} />
            <meshStandardMaterial map={plazaPbr.map} color="#9e9588" roughness={0.86} />
          </mesh>
          {/* Main Brick & Plaster Dhaba Structure */}
          <mesh position={[0, 1.9, -2]} castShadow receiveShadow material={campusMaterials.getWallCreamMaterial()}>
            <boxGeometry args={[14, 3.8, 7.5]} />
          </mesh>
          {/* Slanted Tin Shade Veranda */}
          <mesh position={[0, 2.95, 3.8]} rotation={[0.16, 0, 0]} castShadow>
            <boxGeometry args={[15.2, 0.14, 5.2]} />
            <meshStandardMaterial color="#6b3e2e" roughness={0.72} metalness={0.25} />
          </mesh>
          {/* Veranda Support Posts */}
          {[-6.5, -2.2, 2.2, 6.5].map((px) => (
            <mesh key={`dpost_${px}`} position={[px, 1.4, 5.8]}>
              <cylinderGeometry args={[0.07, 0.08, 2.8, 6]} />
              <meshStandardMaterial color="#4a3728" roughness={0.9} />
            </mesh>
          ))}
          {/* Dhaba Signboard */}
          <mesh position={[0, 3.55, 6.2]}>
            <boxGeometry args={[5.5, 0.95, 0.12]} />
            <meshStandardMaterial map={dhabaSignTex} roughness={0.5} />
          </mesh>
          {/* Outdoor Wooden Charpais / Benches */}
          {[-4.2, 4.2].map((bx) => (
            <mesh key={`charpai_${bx}`} position={[bx, 0.32, 4.0]} castShadow>
              <boxGeometry args={[2.1, 0.25, 1.1]} />
              <meshStandardMaterial color="#7c5638" roughness={0.9} />
            </mesh>
          ))}
          {isNight && (
            <pointLight position={[0, 2.8, 4.5]} intensity={12} distance={20} decay={2} color="#ffcf87" />
          )}
          {chunks.physDhabaWest && (
            <RigidBody type="fixed" colliders={false}>
              <CuboidCollider args={[7, 1.9, 3.75]} position={[0, 1.9, -2]} />
            </RigidBody>
          )}
        </group>
      )}

      {/* CHUNK 3: North Ridge Chowk & Rural Brick Kiln */}
      {chunks.northRidge && (
        <group>
          {/* Staging Pad */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.027, -182]} receiveShadow>
            <planeGeometry args={[24, 14]} />
            <meshStandardMaterial map={plazaPbr.map} color="#9e988f" roughness={0.84} />
          </mesh>
          {isNight && (
            <pointLight position={[0, 5.0, -184]} intensity={16} distance={28} decay={2} color="#ffd89c" />
          )}
          {/* Characteristic Bihar Brick Kiln (Bhatta) north of ridge */}
          <group position={[-28, 0, -225]}>
            <mesh position={[0, 1.8, 0]} castShadow receiveShadow>
              <boxGeometry args={[18, 3.6, 10]} />
              <meshStandardMaterial color="#8d4935" roughness={0.92} />
            </mesh>
            <mesh position={[0, 9.5, 0]} castShadow>
              <cylinderGeometry args={[0.9, 2.1, 16, 12]} />
              <meshStandardMaterial color="#7c3f2e" roughness={0.9} />
            </mesh>
            {chunks.physNorthRidge && (
              <RigidBody type="fixed" colliders={false}>
                <CuboidCollider args={[9, 1.8, 5]} position={[0, 1.8, 0]} />
              </RigidBody>
            )}
          </group>
        </group>
      )}

      {/* CHUNK 4: Khetpura Village Settlement (East Highway & Link) */}
      {chunks.eastVillage && (
        <group position={[198, 0, 166]}>
          {/* Village Sign */}
          <mesh position={[-12, 1.5, -14]}>
            <cylinderGeometry args={[0.07, 0.08, 3.0, 6]} />
            <meshStandardMaterial color="#64748b" />
          </mesh>
          <mesh position={[-12, 2.7, -13.9]}>
            <boxGeometry args={[3.2, 1.0, 0.1]} />
            <meshStandardMaterial map={villageSignTex} roughness={0.5} />
          </mesh>

          {/* Village Houses & Roadside Shop */}
          {[
            { pos: [0, 0, 0] as [number, number, number], size: [9, 3.6, 7] as [number, number, number], col: '#d9ceb8' },
            { pos: [14, 0, 3] as [number, number, number], size: [8, 3.4, 6.5] as [number, number, number], col: '#c7a488' },
            { pos: [-12, 0, 6] as [number, number, number], size: [8.5, 3.5, 7] as [number, number, number], col: '#cfc5b4' },
            { pos: [8, 0, 15] as [number, number, number], size: [10, 4.2, 7.5] as [number, number, number], col: '#d6ccb8' },
            { pos: [-6, 0, -10] as [number, number, number], size: [7, 3.1, 5.2] as [number, number, number], col: '#b87654' },
          ].map((h, i) => (
            <group key={`vhouse_${i}`} position={h.pos}>
              <mesh position={[0, h.size[1] / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={h.size} />
                <meshStandardMaterial color={h.col} roughness={0.9} />
              </mesh>
              <mesh position={[0, h.size[1] + 0.15, 0]}>
                <boxGeometry args={[h.size[0] + 0.4, 0.3, h.size[2] + 0.4]} />
                <meshStandardMaterial color="#8f533d" roughness={0.85} />
              </mesh>
            </group>
          ))}

          {chunks.physEastVillage && (
            <RigidBody type="fixed" colliders={false}>
              <CuboidCollider args={[4.5, 1.8, 3.5]} position={[0, 1.8, 0]} />
              <CuboidCollider args={[4.0, 1.7, 3.25]} position={[14, 1.7, 3]} />
              <CuboidCollider args={[4.25, 1.75, 3.5]} position={[-12, 1.75, 6]} />
              <CuboidCollider args={[5.0, 2.1, 3.75]} position={[8, 2.1, 15]} />
              <CuboidCollider args={[3.5, 1.55, 2.6]} position={[-6, 1.55, -10]} />
            </RigidBody>
          )}
        </group>
      )}

      {/* CHUNK 5: East Highway Outpost (Highway Sprint Finish Zone) */}
      {chunks.eastLoop && (
        <group position={[360, 0, 45]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-6, 0.027, 0]} receiveShadow>
            <planeGeometry args={[16, 20]} />
            <meshStandardMaterial map={plazaPbr.map} color="#9d968c" roughness={0.84} />
          </mesh>
          <mesh position={[2, 1.7, 0]} castShadow receiveShadow material={campusMaterials.getWallCreamMaterial()}>
            <boxGeometry args={[6.5, 3.4, 8]} />
          </mesh>
          <mesh position={[2, 3.55, 0]}>
            <boxGeometry args={[7, 0.3, 8.4]} />
            <meshStandardMaterial color="#9c563f" roughness={0.82} />
          </mesh>
          {chunks.physEastLoop && (
            <RigidBody type="fixed" colliders={false}>
              <CuboidCollider args={[3.25, 1.7, 4]} position={[2, 1.7, 0]} />
            </RigidBody>
          )}
        </group>
      )}

      {/* Verify bridge deck bounds constant stays referenced */}
      {EXTERNAL_BRIDGE_BOUNDS.deckY < 0 && null}
    </group>
  );
};
