import React, { useMemo } from 'react';
import * as THREE from 'three';
import {
  CharacterJointRefs,
  StylizedCharacterMesh,
} from '../character/StylizedCharacterMesh';
import { CharacterAppearance } from '../character/characterTypes';
import { NpcRole } from './npcTypes';

interface NpcMeshProps {
  role: NpcRole;
  shirtColor: string;
  pantsColor: string;
  skinColor: string;
  bodyRef: React.RefObject<THREE.Group>;
  leftLegRef: React.RefObject<THREE.Group>;
  rightLegRef: React.RefObject<THREE.Group>;
  leftKneeRef: React.RefObject<THREE.Group>;
  rightKneeRef: React.RefObject<THREE.Group>;
  leftArmRef: React.RefObject<THREE.Group>;
  rightArmRef: React.RefObject<THREE.Group>;
}

/**
 * Role-varied NPC character mesh built on the shared StylizedCharacterMesh rig.
 */
export const NpcMesh: React.FC<NpcMeshProps> = ({
  role,
  shirtColor,
  pantsColor,
  skinColor,
  bodyRef,
  leftLegRef,
  rightLegRef,
  leftKneeRef,
  rightKneeRef,
  leftArmRef,
  rightArmRef,
}) => {
  const appearance = useMemo<CharacterAppearance>(
    () => ({
      displayName: role,
      gender: role === 'librarian' || shirtColor === '#db2777' || shirtColor === '#7c3aed' ? 'female' : 'male',
      hairStyle: role === 'librarian' ? 'bun' : shirtColor === '#db2777' ? 'ponytail' : role === 'professor' ? 'parted' : 'short',
      hairColor: role === 'professor' ? '#4b5563' : '#1f1b18',
      skinColor,
      topStyle: role === 'professor' || role === 'security' || role === 'librarian' ? 'shirt' : 'tshirt',
      topColor: shirtColor,
      bottomStyle: role === 'student' ? 'jeans' : 'trousers',
      bottomColor: pantsColor,
      shoeColor: '#1f2937',
      backpackStyle: role === 'student' ? 'classic' : 'none',
      backpackColor: '#23272e',
    }),
    [role, shirtColor, pantsColor, skinColor]
  );

  const joints: CharacterJointRefs = {
    bodyRig: bodyRef,
    leftLeg: leftLegRef,
    rightLeg: rightLegRef,
    leftKnee: leftKneeRef,
    rightKnee: rightKneeRef,
    leftArm: leftArmRef,
    rightArm: rightArmRef,
  };

  const accessory =
    role === 'security'
      ? 'security_cap'
      : role === 'canteen_worker'
        ? 'apron'
        : role === 'professor' || role === 'librarian'
          ? 'glasses'
          : 'none';

  return (
    <StylizedCharacterMesh
      appearance={appearance}
      joints={joints}
      castShadow
      roleAccessory={accessory}
    />
  );
};
