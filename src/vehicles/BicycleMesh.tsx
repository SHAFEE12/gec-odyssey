import React from 'react';
import * as THREE from 'three';
import { SeatedAvatarRider } from './VehicleGltfViews';
import { PROCEDURAL_VEHICLE_CONTACT_RIGS } from './vehicleContactRig';

interface BicycleMeshProps {
  accentColor: string;
  isDriven: boolean;
  wheelRadius: number;
  frontWheelRef: React.RefObject<THREE.Group>;
  rearWheelRef: React.RefObject<THREE.Group>;
  steerPivotRef: React.RefObject<THREE.Group>;
  tiltGroupRef: React.RefObject<THREE.Group>;
  pedalCrankRef: React.RefObject<THREE.Group>;
  riderRef?: React.RefObject<THREE.Group>;
  leftLegRef?: React.RefObject<THREE.Group>;
  rightLegRef?: React.RefObject<THREE.Group>;
}

/**
 * Optimized procedural campus bicycle (GEC-Cycle).
 * Local +Z = forward. Includes rotating thin wheels, steering handlebar,
 * frame tubes, saddle, spinning pedal crankset, and seated rider silhouette.
 */
export const BicycleMesh: React.FC<BicycleMeshProps> = ({
  accentColor,
  isDriven,
  wheelRadius,
  frontWheelRef,
  rearWheelRef,
  steerPivotRef,
  tiltGroupRef,
  pedalCrankRef,
  riderRef,
}) => {
  return (
    <group ref={tiltGroupRef} position={[0, -0.56, 0]}>
      {/* Rear Wheel */}
      <group ref={rearWheelRef} position={[0, wheelRadius, -0.58]}>
        <mesh rotation={[0, Math.PI / 2, 0]} castShadow>
          <torusGeometry args={[wheelRadius - 0.03, 0.032, 8, 16]} />
          <meshStandardMaterial color="#1f2328" roughness={0.85} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.04, 0.04, 0.08, 8]} />
          <meshStandardMaterial color="#c4ccd4" metalness={0.8} roughness={0.3} />
        </mesh>
      </group>

      {/* Steering Fork + Front Wheel + Handlebar */}
      <group ref={steerPivotRef} position={[0, 0.62, 0.36]}>
        <mesh position={[-0.06, -0.16, 0.12]} rotation={[-0.32, 0, 0]}>
          <cylinderGeometry args={[0.016, 0.016, 0.56, 6]} />
          <meshStandardMaterial color={accentColor} roughness={0.45} />
        </mesh>
        <mesh position={[0.06, -0.16, 0.12]} rotation={[-0.32, 0, 0]}>
          <cylinderGeometry args={[0.016, 0.016, 0.56, 6]} />
          <meshStandardMaterial color={accentColor} roughness={0.45} />
        </mesh>

        {/* Front Wheel */}
        <group ref={frontWheelRef} position={[0, wheelRadius - 0.62, 0.22]}>
          <mesh rotation={[0, Math.PI / 2, 0]} castShadow>
            <torusGeometry args={[wheelRadius - 0.03, 0.032, 8, 16]} />
            <meshStandardMaterial color="#1f2328" roughness={0.85} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.04, 0.04, 0.08, 8]} />
            <meshStandardMaterial color="#c4ccd4" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>

        {/* Handlebar */}
        <mesh position={[0, 0.28, -0.02]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.018, 0.018, 0.62, 8]} />
          <meshStandardMaterial color="#2c3138" metalness={0.6} roughness={0.4} />
        </mesh>
        {/* Small front bell */}
        <mesh position={[0.16, 0.31, -0.02]}>
          <sphereGeometry args={[0.03, 8, 8]} />
          <meshStandardMaterial color="#facc15" metalness={0.85} roughness={0.2} />
        </mesh>
      </group>

      {/* Main Diamond Frame */}
      <mesh position={[0, 0.72, 0.08]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.022, 0.022, 0.62, 6]} />
        <meshStandardMaterial color={accentColor} roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0.56, -0.22]} rotation={[-0.25, 0, 0]}>
        <cylinderGeometry args={[0.022, 0.022, 0.56, 6]} />
        <meshStandardMaterial color={accentColor} roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0.48, 0.14]} rotation={[0.78, 0, 0]}>
        <cylinderGeometry args={[0.022, 0.022, 0.58, 6]} />
        <meshStandardMaterial color={accentColor} roughness={0.4} metalness={0.3} />
      </mesh>

      {/* Saddle / Seat */}
      <mesh position={[0, 0.84, -0.28]}>
        <boxGeometry args={[0.16, 0.06, 0.26]} />
        <meshStandardMaterial color="#1f2328" roughness={0.85} />
      </mesh>

      {/* Spinning Pedal Crankset */}
      <group ref={pedalCrankRef} position={[0, 0.34, -0.1]}>
        <mesh position={[-0.14, 0.14, 0]}>
          <boxGeometry args={[0.08, 0.04, 0.1]} />
          <meshStandardMaterial color="#2c3138" roughness={0.7} />
        </mesh>
        <mesh position={[0.14, -0.14, 0]}>
          <boxGeometry args={[0.08, 0.04, 0.1]} />
          <meshStandardMaterial color="#2c3138" roughness={0.7} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.02, 0.02, 0.28, 6]} />
          <meshStandardMaterial color="#9aa3ad" metalness={0.7} roughness={0.3} />
        </mesh>
      </group>

      {/* Seated Avatar Rider (uses player's rigged GLB with pedal IK sync) */}
      {isDriven && (
        <group ref={riderRef}>
          <SeatedAvatarRider
            offset={[0, 0, 0]}
            mode="ride_bike"
            steerPivotRef={steerPivotRef}
            pedalCrankRef={pedalCrankRef}
            contactRig={PROCEDURAL_VEHICLE_CONTACT_RIGS.bicycle}
            vehicleFrameRef={tiltGroupRef}
            isDriven
          />
        </group>
      )}
    </group>
  );
};
