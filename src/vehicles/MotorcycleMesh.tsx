import React from 'react';
import * as THREE from 'three';
import { SeatedAvatarRider } from './VehicleGltfViews';
import { PROCEDURAL_VEHICLE_CONTACT_RIGS } from './vehicleContactRig';

interface MotorcycleMeshProps {
  accentColor: string;
  isDriven: boolean;
  wheelRadius: number;
  frontWheelRef: React.RefObject<THREE.Group>;
  rearWheelRef: React.RefObject<THREE.Group>;
  steerPivotRef: React.RefObject<THREE.Group>;
  tiltGroupRef: React.RefObject<THREE.Group>;
  riderRef?: React.RefObject<THREE.Group>;
  brakeLightMatRef?: React.RefObject<THREE.MeshStandardMaterial>;
}

/**
 * Optimized procedural Indian commuter motorcycle (GEC-Rider 150).
 * Local +Z = forward. Wheels, steering fork, handlebar, tank, seat, headlight,
 * tail light, exhaust, mirrors, and optional seated rider mesh.
 */
export const MotorcycleMesh: React.FC<MotorcycleMeshProps> = ({
  accentColor,
  isDriven,
  wheelRadius,
  frontWheelRef,
  rearWheelRef,
  steerPivotRef,
  tiltGroupRef,
  riderRef,
  brakeLightMatRef,
}) => {
  return (
    <group ref={tiltGroupRef} position={[0, -0.56, 0]}>
      {/* Rear Wheel */}
      <group ref={rearWheelRef} position={[0, wheelRadius, -0.68]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[wheelRadius, wheelRadius, 0.14, 14]} />
          <meshStandardMaterial color="#1f2328" roughness={0.85} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[wheelRadius * 0.56, wheelRadius * 0.56, 0.16, 10]} />
          <meshStandardMaterial color="#9aa3ad" metalness={0.7} roughness={0.35} />
        </mesh>
      </group>

      {/* Steering Fork + Front Wheel + Handlebar + Mirrors */}
      <group ref={steerPivotRef} position={[0, 0.65, 0.44]}>
        {/* Fork tubes */}
        <mesh position={[-0.1, -0.18, 0.14]} rotation={[-0.38, 0, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.58, 6]} />
          <meshStandardMaterial color="#c4ccd4" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh position={[0.1, -0.18, 0.14]} rotation={[-0.38, 0, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.58, 6]} />
          <meshStandardMaterial color="#c4ccd4" metalness={0.8} roughness={0.25} />
        </mesh>

        {/* Front Wheel */}
        <group ref={frontWheelRef} position={[0, wheelRadius - 0.65, 0.24]}>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[wheelRadius, wheelRadius, 0.12, 14]} />
            <meshStandardMaterial color="#1f2328" roughness={0.85} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[wheelRadius * 0.56, wheelRadius * 0.56, 0.14, 10]} />
            <meshStandardMaterial color="#9aa3ad" metalness={0.7} roughness={0.35} />
          </mesh>
        </group>

        {/* Headlight housing & glowing lens */}
        <mesh position={[0, 0.12, 0.24]}>
          <boxGeometry args={[0.24, 0.18, 0.18]} />
          <meshStandardMaterial color="#252930" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.12, 0.34]}>
          <planeGeometry args={[0.18, 0.13]} />
          <meshStandardMaterial
            color="#fff7dc"
            emissive="#ffe29a"
            emissiveIntensity={isDriven ? 1.4 : 0.25}
          />
        </mesh>

        {/* Handlebar */}
        <mesh position={[0, 0.26, -0.02]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.022, 0.022, 0.72, 8]} />
          <meshStandardMaterial color="#2c3138" metalness={0.6} roughness={0.4} />
        </mesh>
        {/* Left & Right Rear-View Mirrors */}
        <mesh position={[-0.32, 0.38, 0.02]}>
          <boxGeometry args={[0.1, 0.06, 0.02]} />
          <meshStandardMaterial color="#1d2228" metalness={0.5} roughness={0.3} />
        </mesh>
        <mesh position={[0.32, 0.38, 0.02]}>
          <boxGeometry args={[0.1, 0.06, 0.02]} />
          <meshStandardMaterial color="#1d2228" metalness={0.5} roughness={0.3} />
        </mesh>
      </group>

      {/* Main Frame / Engine Block */}
      <mesh position={[0, 0.42, -0.02]} castShadow>
        <boxGeometry args={[0.28, 0.34, 0.76]} />
        <meshStandardMaterial color="#2d3238" metalness={0.5} roughness={0.55} />
      </mesh>

      {/* Contoured Fuel Tank */}
      <mesh position={[0, 0.74, 0.12]} castShadow>
        <boxGeometry args={[0.34, 0.26, 0.56]} />
        <meshStandardMaterial color={accentColor} metalness={0.35} roughness={0.32} />
      </mesh>

      {/* Padded Seat */}
      <mesh position={[0, 0.64, -0.34]} castShadow>
        <boxGeometry args={[0.28, 0.14, 0.62]} />
        <meshStandardMaterial color="#1d2024" roughness={0.85} />
      </mesh>

      {/* Rear Fender & Tail Light */}
      <mesh position={[0, 0.58, -0.78]} rotation={[0.45, 0, 0]}>
        <boxGeometry args={[0.2, 0.08, 0.36]} />
        <meshStandardMaterial color={accentColor} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.62, -0.89]}>
        <boxGeometry args={[0.16, 0.08, 0.04]} />
        <meshStandardMaterial ref={brakeLightMatRef} color="#ff3b30" emissive="#d92118" emissiveIntensity={0.8} />
      </mesh>

      {/* Chrome Exhaust Pipe (Right side) */}
      <mesh position={[0.2, 0.28, -0.36]} rotation={[Math.PI / 2 - 0.1, 0, 0]}>
        <cylinderGeometry args={[0.045, 0.055, 0.78, 8]} />
        <meshStandardMaterial color="#aeb6bf" metalness={0.85} roughness={0.25} />
      </mesh>

      {/* Seated Avatar Rider (uses player's rigged GLB with contact IK) */}
      {isDriven && (
        <group ref={riderRef}>
          <SeatedAvatarRider
            offset={[0, 0, 0]}
            mode="ride_moto"
            steerPivotRef={steerPivotRef}
            contactRig={PROCEDURAL_VEHICLE_CONTACT_RIGS.motorcycle}
            vehicleFrameRef={tiltGroupRef}
            isDriven
          />
        </group>
      )}
    </group>
  );
};
