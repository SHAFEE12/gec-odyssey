import React from 'react';
import * as THREE from 'three';
import { CharacterAppearance, CharacterPose } from './characterTypes';

// Shared module-level geometries reused across Player, Riders, and all NPCs
const GEO = {
  head: new THREE.SphereGeometry(0.165, 14, 14),
  hairCap: new THREE.SphereGeometry(0.174, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
  hairBun: new THREE.SphereGeometry(0.085, 10, 10),
  hairPonytail: new THREE.CylinderGeometry(0.045, 0.025, 0.28, 8),
  hairPartedSide: new THREE.BoxGeometry(0.32, 0.1, 0.16),
  torsoMale: new THREE.BoxGeometry(0.42, 0.52, 0.23),
  torsoFemale: new THREE.BoxGeometry(0.36, 0.5, 0.2),
  collar: new THREE.BoxGeometry(0.24, 0.06, 0.2),
  upperArm: new THREE.BoxGeometry(0.115, 0.26, 0.115),
  foreArm: new THREE.BoxGeometry(0.1, 0.24, 0.1),
  upperLeg: new THREE.BoxGeometry(0.155, 0.36, 0.155),
  lowerLeg: new THREE.BoxGeometry(0.135, 0.34, 0.135),
  shoe: new THREE.BoxGeometry(0.15, 0.09, 0.24),
  packClassic: new THREE.BoxGeometry(0.32, 0.4, 0.14),
  packSport: new THREE.BoxGeometry(0.26, 0.36, 0.11),
  securityCap: new THREE.CylinderGeometry(0.175, 0.175, 0.08, 12),
  capVisor: new THREE.BoxGeometry(0.22, 0.03, 0.14),
  apron: new THREE.BoxGeometry(0.36, 0.42, 0.03),
  racketShaft: new THREE.CylinderGeometry(0.018, 0.018, 0.58, 6),
  racketHead: new THREE.TorusGeometry(0.15, 0.018, 6, 14),
};

export interface CharacterJointRefs {
  bodyRig: React.RefObject<THREE.Group>;
  leftLeg: React.RefObject<THREE.Group>;
  rightLeg: React.RefObject<THREE.Group>;
  leftKnee: React.RefObject<THREE.Group>;
  rightKnee: React.RefObject<THREE.Group>;
  leftArm: React.RefObject<THREE.Group>;
  rightArm: React.RefObject<THREE.Group>;
}

export function applyPoseToJoints(joints: CharacterJointRefs, pose: CharacterPose): void {
  if (joints.bodyRig.current) {
    joints.bodyRig.current.position.y = pose.bodyY;
    joints.bodyRig.current.rotation.x = pose.torsoPitch;
  }
  if (joints.leftLeg.current) joints.leftLeg.current.rotation.x = pose.leftLegX;
  if (joints.rightLeg.current) joints.rightLeg.current.rotation.x = pose.rightLegX;
  if (joints.leftKnee.current) joints.leftKnee.current.rotation.x = pose.leftKneeX;
  if (joints.rightKnee.current) joints.rightKnee.current.rotation.x = pose.rightKneeX;
  if (joints.leftArm.current) {
    joints.leftArm.current.rotation.x = pose.leftArmX;
    joints.leftArm.current.rotation.z = pose.leftArmZ;
  }
  if (joints.rightArm.current) {
    joints.rightArm.current.rotation.x = pose.rightArmX;
    joints.rightArm.current.rotation.z = pose.rightArmZ;
  }
}

interface StylizedCharacterMeshProps {
  appearance: CharacterAppearance;
  joints?: CharacterJointRefs;
  castShadow?: boolean;
  showRacket?: boolean;
  racketColor?: string;
  roleAccessory?: 'none' | 'security_cap' | 'apron' | 'glasses';
}

/**
 * Articulated stylized 3D character rig supporting gender silhouette,
 * hairstyles, shirt/t-shirt sleeves, jeans/trousers, shoes, backpacks,
 * optional role accessories, and badminton racket.
 */
export const StylizedCharacterMesh: React.FC<StylizedCharacterMeshProps> = ({
  appearance,
  joints,
  castShadow = true,
  showRacket = false,
  racketColor = '#f59e0b',
  roleAccessory = 'none',
}) => {
  const isFemale = appearance.gender === 'female';
  const isShirt = appearance.topStyle === 'shirt';
  const sleeveColor = isShirt ? appearance.topColor : appearance.skinColor;
  const armOffsetX = isFemale ? 0.24 : 0.27;
  const legOffsetX = isFemale ? 0.095 : 0.11;
  const bottomRoughness = appearance.bottomStyle === 'jeans' ? 0.92 : 0.78;

  return (
    <group ref={joints?.bodyRig}>
      {/* Head */}
      <mesh position={[0, 1.54, 0]} geometry={GEO.head} castShadow={castShadow}>
        <meshStandardMaterial color={appearance.skinColor} roughness={0.75} />
      </mesh>

      {/* Hairstyles */}
      <mesh position={[0, 1.61, -0.015]} geometry={GEO.hairCap}>
        <meshStandardMaterial color={appearance.hairColor} roughness={0.88} />
      </mesh>
      {appearance.hairStyle === 'parted' && (
        <mesh position={[0, 1.64, 0.06]} geometry={GEO.hairPartedSide}>
          <meshStandardMaterial color={appearance.hairColor} roughness={0.88} />
        </mesh>
      )}
      {appearance.hairStyle === 'bun' && (
        <mesh position={[0, 1.64, -0.18]} geometry={GEO.hairBun}>
          <meshStandardMaterial color={appearance.hairColor} roughness={0.88} />
        </mesh>
      )}
      {appearance.hairStyle === 'ponytail' && (
        <mesh position={[0, 1.52, -0.2]} rotation={[0.42, 0, 0]} geometry={GEO.hairPonytail}>
          <meshStandardMaterial color={appearance.hairColor} roughness={0.88} />
        </mesh>
      )}

      {/* Role Accessories */}
      {roleAccessory === 'security_cap' && (
        <group position={[0, 1.69, 0]}>
          <mesh geometry={GEO.securityCap}>
            <meshStandardMaterial color="#0f172a" roughness={0.7} />
          </mesh>
          <mesh position={[0, -0.03, 0.14]} geometry={GEO.capVisor}>
            <meshStandardMaterial color="#020617" roughness={0.6} />
          </mesh>
        </group>
      )}
      {roleAccessory === 'glasses' && (
        <mesh position={[0, 1.55, 0.155]}>
          <boxGeometry args={[0.22, 0.04, 0.02]} />
          <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.3} />
        </mesh>
      )}

      {/* Torso */}
      <mesh
        position={[0, 1.12, 0]}
        geometry={isFemale ? GEO.torsoFemale : GEO.torsoMale}
        castShadow={castShadow}
      >
        <meshStandardMaterial color={appearance.topColor} roughness={0.8} />
      </mesh>
      {isShirt && (
        <mesh position={[0, 1.38, 0.01]} geometry={GEO.collar}>
          <meshStandardMaterial color="#f8fafc" roughness={0.75} />
        </mesh>
      )}
      {roleAccessory === 'apron' && (
        <mesh position={[0, 0.96, 0.125]} geometry={GEO.apron}>
          <meshStandardMaterial color="#f8fafc" roughness={0.85} />
        </mesh>
      )}

      {/* Backpack */}
      {appearance.backpackStyle !== 'none' && (
        <mesh
          position={[0, 1.14, isFemale ? -0.15 : -0.17]}
          geometry={appearance.backpackStyle === 'classic' ? GEO.packClassic : GEO.packSport}
          castShadow={castShadow}
        >
          <meshStandardMaterial color={appearance.backpackColor} roughness={0.85} />
        </mesh>
      )}

      {/* Left Arm */}
      <group ref={joints?.leftArm} position={[-armOffsetX, 1.32, 0]}>
        <mesh position={[0, -0.12, 0]} geometry={GEO.upperArm}>
          <meshStandardMaterial color={appearance.topColor} roughness={0.8} />
        </mesh>
        <mesh position={[0, -0.35, 0]} geometry={GEO.foreArm}>
          <meshStandardMaterial color={sleeveColor} roughness={0.78} />
        </mesh>
      </group>

      {/* Right Arm (+ optional Badminton Racket) */}
      <group ref={joints?.rightArm} position={[armOffsetX, 1.32, 0]}>
        <mesh position={[0, -0.12, 0]} geometry={GEO.upperArm}>
          <meshStandardMaterial color={appearance.topColor} roughness={0.8} />
        </mesh>
        <mesh position={[0, -0.35, 0]} geometry={GEO.foreArm}>
          <meshStandardMaterial color={sleeveColor} roughness={0.78} />
        </mesh>
        {showRacket && (
          <group position={[0, -0.45, 0.22]} rotation={[1.25, 0, 0]}>
            <mesh position={[0, 0.25, 0]} geometry={GEO.racketShaft}>
              <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position={[0, 0.62, 0]} geometry={GEO.racketHead}>
              <meshStandardMaterial color={racketColor} />
            </mesh>
          </group>
        )}
      </group>

      {/* Left Leg + Knee + Shoe */}
      <group ref={joints?.leftLeg} position={[-legOffsetX, 0.84, 0]}>
        <mesh position={[0, -0.18, 0]} geometry={GEO.upperLeg}>
          <meshStandardMaterial color={appearance.bottomColor} roughness={bottomRoughness} />
        </mesh>
        <group ref={joints?.leftKnee} position={[0, -0.36, 0]}>
          <mesh position={[0, -0.17, 0]} geometry={GEO.lowerLeg}>
            <meshStandardMaterial color={appearance.bottomColor} roughness={bottomRoughness} />
          </mesh>
          <mesh position={[0, -0.37, 0.04]} geometry={GEO.shoe}>
            <meshStandardMaterial color={appearance.shoeColor} roughness={0.75} />
          </mesh>
        </group>
      </group>

      {/* Right Leg + Knee + Shoe */}
      <group ref={joints?.rightLeg} position={[legOffsetX, 0.84, 0]}>
        <mesh position={[0, -0.18, 0]} geometry={GEO.upperLeg}>
          <meshStandardMaterial color={appearance.bottomColor} roughness={bottomRoughness} />
        </mesh>
        <group ref={joints?.rightKnee} position={[0, -0.36, 0]}>
          <mesh position={[0, -0.17, 0]} geometry={GEO.lowerLeg}>
            <meshStandardMaterial color={appearance.bottomColor} roughness={bottomRoughness} />
          </mesh>
          <mesh position={[0, -0.37, 0.04]} geometry={GEO.shoe}>
            <meshStandardMaterial color={appearance.shoeColor} roughness={0.75} />
          </mesh>
        </group>
      </group>
    </group>
  );
};
