import React, { useMemo } from 'react';
import * as THREE from 'three';
import { CharacterAppearance, CharacterPose } from './characterTypes';
import { assetManager } from '../assets/assetManager';

// Smooth anatomical geometries reused across NPCs (zero square block limbs!)
const createContouredTorso = (topW: number, waistW: number, depth: number, h: number) => {
  const g = new THREE.CylinderGeometry(topW, waistW, h, 14);
  g.scale(1, 1, depth / topW);
  return g;
};

const GEO = {
  head: new THREE.SphereGeometry(0.145, 16, 14),
  neck: new THREE.CylinderGeometry(0.052, 0.06, 0.1, 10),
  hairCap: new THREE.SphereGeometry(0.154, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
  hairBun: new THREE.SphereGeometry(0.075, 10, 10),
  hairPonytail: new THREE.CylinderGeometry(0.04, 0.022, 0.26, 8),
  hairPartedSide: new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI, 0, Math.PI * 0.45),
  torsoMale: createContouredTorso(0.21, 0.165, 0.12, 0.52),
  torsoFemale: createContouredTorso(0.175, 0.145, 0.105, 0.49),
  collar: new THREE.TorusGeometry(0.082, 0.018, 6, 12),
  upperArm: new THREE.CapsuleGeometry(0.052, 0.16, 6, 10),
  foreArm: new THREE.CapsuleGeometry(0.044, 0.15, 6, 10),
  hand: new THREE.SphereGeometry(0.042, 8, 8),
  upperLeg: new THREE.CapsuleGeometry(0.072, 0.22, 6, 10),
  lowerLeg: new THREE.CapsuleGeometry(0.058, 0.22, 6, 10),
  shoe: new THREE.CapsuleGeometry(0.056, 0.11, 6, 10),
  packClassic: new THREE.CapsuleGeometry(0.14, 0.18, 6, 10),
  packSport: new THREE.CapsuleGeometry(0.12, 0.16, 6, 10),
  securityCap: new THREE.CylinderGeometry(0.155, 0.158, 0.075, 14),
  capVisor: new THREE.CylinderGeometry(0.14, 0.14, 0.02, 12, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
  apron: new THREE.CylinderGeometry(0.17, 0.185, 0.44, 12, 1, true, -Math.PI * 0.45, Math.PI * 0.9),
  racketShaft: new THREE.CylinderGeometry(0.016, 0.016, 0.58, 6),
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
  const shadowTex = useMemo(() => assetManager.getContactShadowTexture(), []);

  return (
    <group ref={joints?.bodyRig}>
      {/* Ground contact AO */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
        <planeGeometry args={[0.72, 0.72]} />
        <meshBasicMaterial map={shadowTex} transparent opacity={0.62} depthWrite={false} />
      </mesh>

      {/* Head & Neck */}
      <mesh position={[0, 1.42, 0]} geometry={GEO.neck} castShadow={castShadow}>
        <meshStandardMaterial color={appearance.skinColor} roughness={0.72} />
      </mesh>
      <mesh position={[0, 1.56, 0.01]} scale={[0.92, 1.06, 0.98]} geometry={GEO.head} castShadow={castShadow}>
        <meshStandardMaterial color={appearance.skinColor} roughness={0.72} />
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
          <meshStandardMaterial color={appearance.topColor} roughness={0.82} />
        </mesh>
        <mesh position={[0, -0.34, 0]} geometry={GEO.foreArm}>
          <meshStandardMaterial color={sleeveColor} roughness={0.78} />
        </mesh>
        <mesh position={[0, -0.47, 0]} geometry={GEO.hand}>
          <meshStandardMaterial color={appearance.skinColor} roughness={0.72} />
        </mesh>
      </group>

      {/* Right Arm (+ optional Badminton Racket) */}
      <group ref={joints?.rightArm} position={[armOffsetX, 1.32, 0]}>
        <mesh position={[0, -0.12, 0]} geometry={GEO.upperArm}>
          <meshStandardMaterial color={appearance.topColor} roughness={0.82} />
        </mesh>
        <mesh position={[0, -0.34, 0]} geometry={GEO.foreArm}>
          <meshStandardMaterial color={sleeveColor} roughness={0.78} />
        </mesh>
        <mesh position={[0, -0.47, 0]} geometry={GEO.hand}>
          <meshStandardMaterial color={appearance.skinColor} roughness={0.72} />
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
          <mesh position={[0, -0.37, 0.04]} rotation={[Math.PI / 2, 0, 0]} geometry={GEO.shoe}>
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
          <mesh position={[0, -0.37, 0.04]} rotation={[Math.PI / 2, 0, 0]} geometry={GEO.shoe}>
            <meshStandardMaterial color={appearance.shoeColor} roughness={0.75} />
          </mesh>
        </group>
      </group>
    </group>
  );
};
