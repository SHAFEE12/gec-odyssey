import React from 'react';
import * as THREE from 'three';
import { useCharacterStore } from '../character/characterStore';

interface BicycleMeshProps {
  accentColor: string;
  isDriven: boolean;
  wheelRadius: number;
  frontWheelRef: React.RefObject<THREE.Group>;
  rearWheelRef: React.RefObject<THREE.Group>;
  steerPivotRef: React.RefObject<THREE.Group>;
  tiltGroupRef: React.RefObject<THREE.Group>;
  pedalCrankRef: React.RefObject<THREE.Group>;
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
}) => {
  const appearance = useCharacterStore((s) => s.appearance);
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

      {/* Seated Rider (uses player's live customized appearance) */}
      {isDriven && (
        <group position={[0, 0.62, -0.2]}>
          <mesh position={[0, 0.56, 0.1]} rotation={[0.32, 0, 0]} castShadow>
            <boxGeometry args={[0.36, 0.5, 0.2]} />
            <meshStandardMaterial color={appearance.topColor} roughness={0.8} />
          </mesh>
          {appearance.backpackStyle !== 'none' && (
            <mesh position={[0, 0.6, -0.06]} rotation={[0.32, 0, 0]}>
              <boxGeometry args={[0.26, 0.36, 0.12]} />
              <meshStandardMaterial color={appearance.backpackColor} roughness={0.85} />
            </mesh>
          )}
          <mesh position={[0, 0.94, 0.2]} castShadow>
            <sphereGeometry args={[0.16, 12, 12]} />
            <meshStandardMaterial color={appearance.skinColor} roughness={0.75} />
          </mesh>
          <mesh position={[0, 1.0, 0.19]}>
            <sphereGeometry args={[0.17, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
            <meshStandardMaterial color={appearance.hairColor} roughness={0.9} />
          </mesh>
          <mesh position={[-0.2, 0.58, 0.32]} rotation={[1.05, 0, -0.15]}>
            <boxGeometry args={[0.1, 0.44, 0.1]} />
            <meshStandardMaterial color={appearance.topColor} roughness={0.8} />
          </mesh>
          <mesh position={[0.2, 0.58, 0.32]} rotation={[1.05, 0, 0.15]}>
            <boxGeometry args={[0.1, 0.44, 0.1]} />
            <meshStandardMaterial color={appearance.topColor} roughness={0.8} />
          </mesh>
        </group>
      )}
    </group>
  );
};
