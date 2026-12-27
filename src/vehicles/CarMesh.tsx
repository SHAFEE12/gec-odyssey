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
  flSuspRef?: React.RefObject<THREE.Group>;
  frSuspRef?: React.RefObject<THREE.Group>;
  rlSuspRef?: React.RefObject<THREE.Group>;
  rrSuspRef?: React.RefObject<THREE.Group>;
  brakeLightMatRef?: React.RefObject<THREE.MeshStandardMaterial>;
  reverseLightMatRef?: React.RefObject<THREE.MeshStandardMaterial>;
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
  flSuspRef,
  frSuspRef,
  rlSuspRef,
  rrSuspRef,
  brakeLightMatRef,
  reverseLightMatRef,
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

      {/* Tail Lights & Reverse Lights */}
      <mesh position={[-0.58, 0.66, -1.87]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.36, 0.16]} />
        <meshStandardMaterial ref={brakeLightMatRef} color="#ff3b30" emissive="#d92118" emissiveIntensity={0.8} />
      </mesh>
      <mesh position={[0.58, 0.66, -1.87]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.36, 0.16]} />
        <meshStandardMaterial color="#ff3b30" emissive="#d92118" emissiveIntensity={0.8} />
      </mesh>
      <mesh position={[0, 0.64, -1.87]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.26, 0.08]} />
        <meshStandardMaterial ref={reverseLightMatRef} color="#e5e7eb" emissive="#ffffff" emissiveIntensity={0.0} />
      </mesh>

      {/* Front Left Wheel (Suspension + Steering + Spin) */}
      <group ref={flSuspRef} position={[0.84, wheelRadius, 1.24]}>
        <group ref={flWheelPivotRef}>
          <group ref={flWheelSpinRef}>
            <WheelAssembly radius={wheelRadius} />
          </group>
        </group>
      </group>

      {/* Front Right Wheel (Suspension + Steering + Spin) */}
      <group ref={frSuspRef} position={[-0.84, wheelRadius, 1.24]}>
        <group ref={frWheelPivotRef}>
          <group ref={frWheelSpinRef}>
            <WheelAssembly radius={wheelRadius} />
          </group>
        </group>
      </group>

      {/* Rear Left & Right Wheels (Suspension + Spin) */}
      <group ref={rlSuspRef} position={[0.84, wheelRadius, -1.24]}>
        <group ref={rlWheelSpinRef}>
          <WheelAssembly radius={wheelRadius} />
        </group>
      </group>
      <group ref={rrSuspRef} position={[-0.84, wheelRadius, -1.24]}>
        <group ref={rrWheelSpinRef}>
          <WheelAssembly radius={wheelRadius} />
        </group>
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
