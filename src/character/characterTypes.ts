export type CharacterGender = 'male' | 'female';
export type HairStyle = 'short' | 'parted' | 'ponytail' | 'bun';
export type TopStyle = 'tshirt' | 'shirt';
export type BottomStyle = 'jeans' | 'trousers';
export type BackpackStyle = 'none' | 'classic' | 'sport';

export type CharacterAnimationState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'land'
  | 'sit'
  | 'ride_moto'
  | 'ride_moto_pillion'
  | 'ride_bike'
  | 'drive_car'
  | 'badminton_idle'
  | 'badminton_swing';

export interface CharacterAppearance {
  avatarId?: string;
  displayName: string;
  gender: CharacterGender;
  hairStyle: HairStyle;
  hairColor: string;
  skinColor: string;
  topStyle: TopStyle;
  topColor: string;
  bottomStyle: BottomStyle;
  bottomColor: string;
  shoeColor: string;
  backpackStyle: BackpackStyle;
  backpackColor: string;
}

export interface CharacterPose {
  bodyY: number;
  torsoPitch: number;
  leftLegX: number;
  rightLegX: number;
  leftKneeX: number;
  rightKneeX: number;
  leftArmX: number;
  rightArmX: number;
  leftArmZ: number;
  rightArmZ: number;
  // Optional skeletal articulation channels (smoothly driven by AvatarGltfView)
  torsoYaw?: number;
  torsoRoll?: number;
  hipYaw?: number;
  hipSwayX?: number;
  leftFootX?: number;
  rightFootX?: number;
  leftElbowX?: number;
  rightElbowX?: number;
  headPitch?: number;
  headYaw?: number;
  legStraddle?: number;
}
