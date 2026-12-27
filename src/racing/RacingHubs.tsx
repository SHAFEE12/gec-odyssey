import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { assetManager } from '../assets/assetManager';
import { livePlayerTransform, useGameStore } from '../state/gameStore';
import { RACING_HUBS } from '../world/externalRoadNetwork';
import { liveRaceRuntime } from './raceStore';
import { RING_SOCIETY_RIDERS } from './ringSociety';
import { RiderCharacterId } from './raceTypes';

export interface ClubHubRiderPlacement {
  id: string;
  riderId: RiderCharacterId;
  x: number;
  z: number;
  yaw: number;
}

export const CLUB_HUB_RIDERS: readonly ClubHubRiderPlacement[] = [
  { id: 'club_aarav', riderId: 'aarav', x: 11.2, z: 121.8, yaw: -Math.PI * 0.45 },
  { id: 'club_riya', riderId: 'riya', x: 17.6, z: 130.6, yaw: -Math.PI * 0.35 },
  { id: 'club_vikram', riderId: 'vikram', x: -240.5, z: 130.0, yaw: Math.PI * 0.5 },
  { id: 'club_kabir', riderId: 'kabir', x: -4.2, z: -181.2, yaw: Math.PI * 0.45 },
];

/**
 * Physical racing hubs outside the campus gate with signage, banners,
 * interaction rings, and waiting Ring Society riders.
 * Hidden automatically during an active race so riders don't duplicate on track.
 */
export const RacingHubs: React.FC = () => {
  const raceState = useGameStore((s) => s.phase);
  const period = useGameStore((s) => s.clockDisplay.period);
  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const beaconRefs = useRef<(THREE.Mesh | null)[]>([]);
  const riderRefs = useRef<(THREE.Group | null)[]>([]);

  const gateBannerTex = useMemo(
    () =>
      assetManager.getSignTexture(
        'ring_society_banner',
        'THE RING SOCIETY',
        'OUTSIDE-GATE RACING HUB',
        '#171b19',
        '#eae7df'
      ),
    []
  );

  const isNight = period === 'night' || period === 'evening';

  useFrame(({ clock }) => {
    if (raceState !== 'playing') return;
    const px = livePlayerTransform.x;
    const pz = livePlayerTransform.z;
    const hideRiders = liveRaceRuntime.active;

    for (let i = 0; i < RACING_HUBS.length; i++) {
      const hub = RACING_HUBS[i];
      const grp = groupRefs.current[i];
      if (grp) {
        grp.visible = Math.hypot(px - hub.x, pz - hub.z) < 160;
      }
      const beacon = beaconRefs.current[i];
      if (beacon) {
        beacon.position.y = 1.15 + Math.sin(clock.elapsedTime * 2.4 + i) * 0.12;
        beacon.rotation.y = clock.elapsedTime * 1.3;
      }
    }

    for (let i = 0; i < CLUB_HUB_RIDERS.length; i++) {
      const r = CLUB_HUB_RIDERS[i];
      const grp = riderRefs.current[i];
      if (grp) {
        grp.visible = !hideRiders && Math.hypot(px - r.x, pz - r.z) < 95;
      }
    }
  });

  return (
    <group name="physical-racing-hubs">
      {RACING_HUBS.map((hub, idx) => (
        <group
          key={hub.id}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          position={[hub.x, 0, hub.z]}
          rotation={[0, hub.yaw, 0]}
        >
          {/* Hub Interaction Ring */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
            <ringGeometry args={[2.3, 2.6, 36]} />
            <meshBasicMaterial color="#ac9570" transparent opacity={0.8} side={2} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.045, 0]}>
            <ringGeometry args={[1.4, 1.52, 36]} />
            <meshBasicMaterial color="#eae7df" transparent opacity={0.4} side={2} />
          </mesh>

          {/* Floating Interaction Beacon */}
          <mesh
            ref={(el) => {
              beaconRefs.current[idx] = el;
            }}
            position={[0, 1.15, 0]}
          >
            <octahedronGeometry args={[0.26, 0]} />
            <meshStandardMaterial
              color="#ac9570"
              emissive="#8d7249"
              emissiveIntensity={0.85}
              roughness={0.25}
            />
          </mesh>

          {/* Event Banner Arch & Flags */}
          <group position={[0, 0, -4.5]}>
            <mesh position={[-3.2, 1.8, 0]} castShadow>
              <cylinderGeometry args={[0.09, 0.11, 3.6, 8]} />
              <meshStandardMaterial color="#30353b" metalness={0.5} />
            </mesh>
            <mesh position={[3.2, 1.8, 0]} castShadow>
              <cylinderGeometry args={[0.09, 0.11, 3.6, 8]} />
              <meshStandardMaterial color="#30353b" metalness={0.5} />
            </mesh>
            <mesh position={[0, 3.15, 0]}>
              <boxGeometry args={[6.6, 0.9, 0.12]} />
              <meshStandardMaterial map={gateBannerTex} roughness={0.48} />
            </mesh>
            {/* Accent Flags */}
            {[-3.2, 3.2].map((fx) => (
              <mesh key={`flag_${fx}`} position={[fx, 3.95, 0]}>
                <boxGeometry args={[0.06, 0.6, 0.9]} />
                <meshStandardMaterial color="#c83e37" roughness={0.7} />
              </mesh>
            ))}
          </group>

          {isNight && (
            <pointLight position={[0, 3.4, -2]} intensity={14} distance={24} decay={2} color="#ffdba8" />
          )}
        </group>
      ))}

      {/* Waiting Ring Society Club Riders */}
      {CLUB_HUB_RIDERS.map((placement, idx) => {
        const rider = RING_SOCIETY_RIDERS[placement.riderId];
        return (
          <group
            key={placement.id}
            ref={(el) => {
              riderRefs.current[idx] = el;
            }}
            position={[placement.x, 0, placement.z]}
            rotation={[0, placement.yaw, 0]}
          >
            {/* Simple grounded rider silhouette with riding jacket & helmet in hand / resting */}
            <mesh position={[0, 0.48, 0]} castShadow>
              <boxGeometry args={[0.38, 0.86, 0.24]} />
              <meshStandardMaterial color="#1f2937" roughness={0.85} />
            </mesh>
            <mesh position={[0, 1.15, 0]} castShadow>
              <boxGeometry args={[0.46, 0.56, 0.26]} />
              <meshStandardMaterial color={rider.accentColor} roughness={0.72} />
            </mesh>
            <mesh position={[0, 1.6, 0]} castShadow>
              <sphereGeometry args={[0.17, 10, 10]} />
              <meshStandardMaterial color="#cfa07a" roughness={0.7} />
            </mesh>
            <mesh position={[0.26, 0.95, 0.14]}>
              <sphereGeometry args={[0.15, 8, 8]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.2} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};
