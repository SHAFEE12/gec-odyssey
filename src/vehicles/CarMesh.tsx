import React from 'react';
import * as THREE from 'three';

interface CarMeshProps {
  accentColor: string;
  isDriven: boolean;
  wheelRadius: number;
  flWheelPivotRef: React.RefObject<THREE.Group>;
  frWheelPivotRef: React.RefObject<THREE.Group>;
  flWheelSpinRef: React.RefObject<THREE.Group>;
  frWheelSpinRef: React.RefObject<THREE.Group>;
  rlWheelSpinRef: React.RefObject<THREE.Group>;
  rrWheelSpinRef: React.RefObject<THREE.Group>;
  tiltGroupRef: React.RefObject<THREE.Group>;
}

const WheelAssembly: React.FC<{ radius: number }> = ({ radius }) => (
  <group>
    <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
      <cylinderGeometry args={[radius, radius, 0.22, 14]} />
      <meshStandardMaterial color="#1e2227" roughness={0.85} />
    </mesh>
    <mesh rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[radius * 0.58, radius * 0.58, 0.24, 10]} />
      <meshStandardMaterial color="#aeb6bf" metalness={0.75} roughness={0.3} />
    </mesh>
  </group>
);

/**
 * Optimized compact four-wheel Indian campus car (GEC-Hatch Compact).
 * Local +Z = forward. Four rotating wheels, front-wheel steering pivots,
 * headlights, tail lights, tinted windows, bumpers, and driver silhouette.
 */
export const CarMesh: React.FC<CarMeshProps> = ({
  accentColor,
  isDriven,
  wheelRadius,
  flWheelPivotRef,
  frWheelPivotRef,
  flWheelSpinRef,
  frWheelSpinRef,
  rlWheelSpinRef,
  rrWheelSpinRef,
  tiltGroupRef,
}) => {
  return (
    <group ref={tiltGroupRef} position={[0, -0.72, 0]}>
      {/* Lower Chassis Body */}
      <mesh position={[0, 0.62, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.76, 0.56, 3.72]} />
        <meshStandardMaterial color={accentColor} metalness={0.32} roughness={0.35} />
      </mesh>

      {/* Cabin / Roof */}
      <mesh position={[0, 1.18, -0.18]} castShadow>
        <boxGeometry args={[1.56, 0.58, 2.28]} />
        <meshStandardMaterial color={accentColor} metalness={0.3} roughness={0.38} />
      </mesh>

      {/* Windshield & Rear Glass */}
      <mesh position={[0, 1.16, 0.97]}>
        <planeGeometry args={[1.42, 0.44]} />
        <meshStandardMaterial color="#1f2d3d" roughness={0.18} metalness={0.6} />
      </mesh>
      <mesh position={[0, 1.16, -1.33]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[1.38, 0.42]} />
        <meshStandardMaterial color="#1f2d3d" roughness={0.18} metalness={0.6} />
      </mesh>
      {/* Side Windows */}
      <mesh position={[0.79, 1.16, -0.18]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[1.9, 0.38]} />
        <meshStandardMaterial color="#1f2d3d" roughness={0.2} metalness={0.6} />
      </mesh>
      <mesh position={[-0.79, 1.16, -0.18]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[1.9, 0.38]} />
        <meshStandardMaterial color="#1f2d3d" roughness={0.2} metalness={0.6} />
      </mesh>

      {/* Front & Rear Bumpers */}
      <mesh position={[0, 0.4, 1.9]}>
        <boxGeometry args={[1.78, 0.2, 0.14]} />
        <meshStandardMaterial color="#252930" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.4, -1.9]}>
        <boxGeometry args={[1.78, 0.2, 0.14]} />
        <meshStandardMaterial color="#252930" roughness={0.7} />
      </mesh>

      {/* Headlights */}
      <mesh position={[-0.58, 0.66, 1.87]}>
        <planeGeometry args={[0.36, 0.16]} />
        <meshStandardMaterial
          color="#fff7dc"
          emissive="#ffe29a"
          emissiveIntensity={isDriven ? 1.5 : 0.2}
        />
      </mesh>
      <mesh position={[0.58, 0.66, 1.87]}>
        <planeGeometry args={[0.36, 0.16]} />
        <meshStandardMaterial
          color="#fff7dc"
          emissive="#ffe29a"
          emissiveIntensity={isDriven ? 1.5 : 0.2}
        />
      </mesh>

      {/* Tail Lights */}
      <mesh position={[-0.58, 0.66, -1.87]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.36, 0.16]} />
        <meshStandardMaterial color="#ff3b30" emissive="#d92118" emissiveIntensity={0.8} />
      </mesh>
      <mesh position={[0.58, 0.66, -1.87]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.36, 0.16]} />
        <meshStandardMaterial color="#ff3b30" emissive="#d92118" emissiveIntensity={0.8} />
      </mesh>

      {/* Front Left Wheel (Steering + Spin) */}
      <group ref={flWheelPivotRef} position={[0.84, wheelRadius, 1.24]}>
        <group ref={flWheelSpinRef}>
          <WheelAssembly radius={wheelRadius} />
        </group>
      </group>

      {/* Front Right Wheel (Steering + Spin) */}
      <group ref={frWheelPivotRef} position={[-0.84, wheelRadius, 1.24]}>
        <group ref={frWheelSpinRef}>
          <WheelAssembly radius={wheelRadius} />
        </group>
      </group>

      {/* Rear Left & Right Wheels (Spin only) */}
      <group ref={rlWheelSpinRef} position={[0.84, wheelRadius, -1.24]}>
        <WheelAssembly radius={wheelRadius} />
      </group>
      <group ref={rrWheelSpinRef} position={[-0.84, wheelRadius, -1.24]}>
        <WheelAssembly radius={wheelRadius} />
      </group>

      {/* Driver indicator visible slightly through cabin when occupied */}
      {isDriven && (
        <mesh position={[-0.36, 1.15, 0.08]}>
          <sphereGeometry args={[0.16, 10, 10]} />
          <meshStandardMaterial color="#8f2424" roughness={0.8} />
        </mesh>
      )}
    </group>
  );
};
