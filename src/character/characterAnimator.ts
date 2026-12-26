import { CharacterAnimationState, CharacterPose } from './characterTypes';

export function createNeutralPose(): CharacterPose {
  return {
    bodyY: 0,
    torsoPitch: 0,
    leftLegX: 0,
    rightLegX: 0,
    leftKneeX: 0,
    rightKneeX: 0,
    leftArmX: 0,
    rightArmX: 0,
    leftArmZ: 0.05,
    rightArmZ: -0.05,
  };
}

/**
 * Pure deterministic animation pose solver for all 12 character states.
 * Separated from Rapier physics so visuals blend smoothly without affecting collisions.
 */
export function computeCharacterPose(
  state: CharacterAnimationState,
  cycleTime: number,
  out: CharacterPose
): void {
  out.bodyY = 0;
  out.torsoPitch = 0;
  out.leftLegX = 0;
  out.rightLegX = 0;
  out.leftKneeX = 0;
  out.rightKneeX = 0;
  out.leftArmX = 0;
  out.rightArmX = 0;
  out.leftArmZ = 0.05;
  out.rightArmZ = -0.05;

  switch (state) {
    case 'idle': {
      out.bodyY = Math.sin(cycleTime * 2.4) * 0.014;
      out.leftArmX = Math.sin(cycleTime * 1.6) * 0.03;
      out.rightArmX = -Math.sin(cycleTime * 1.6) * 0.03;
      break;
    }
    case 'walk': {
      const s = Math.sin(cycleTime);
      out.leftLegX = s * 0.45;
      out.rightLegX = -s * 0.45;
      out.leftKneeX = Math.max(0, -s * 0.35);
      out.rightKneeX = Math.max(0, s * 0.35);
      out.leftArmX = -s * 0.38;
      out.rightArmX = s * 0.38;
      out.bodyY = Math.abs(Math.cos(cycleTime)) * 0.035;
      out.torsoPitch = 0.05;
      break;
    }
    case 'run':
    case 'sprint': {
      const isSprint = state === 'sprint';
      const amp = isSprint ? 0.74 : 0.6;
      const s = Math.sin(cycleTime);
      out.leftLegX = s * amp;
      out.rightLegX = -s * amp;
      out.leftKneeX = Math.max(0, -s * 0.62);
      out.rightKneeX = Math.max(0, s * 0.62);
      out.leftArmX = -s * amp * 0.88;
      out.rightArmX = s * amp * 0.88;
      out.bodyY = Math.abs(Math.cos(cycleTime)) * (isSprint ? 0.08 : 0.055);
      out.torsoPitch = isSprint ? 0.22 : 0.14;
      break;
    }
    case 'jump': {
      out.leftLegX = 0.36;
      out.rightLegX = -0.24;
      out.leftKneeX = 0.35;
      out.rightKneeX = 0.2;
      out.leftArmX = -0.58;
      out.rightArmX = -0.45;
      out.leftArmZ = 0.18;
      out.rightArmZ = -0.18;
      out.torsoPitch = -0.06;
      break;
    }
    case 'land': {
      out.bodyY = -0.11;
      out.torsoPitch = 0.14;
      out.leftLegX = -0.22;
      out.rightLegX = -0.22;
      out.leftKneeX = 0.45;
      out.rightKneeX = 0.45;
      out.leftArmX = 0.2;
      out.rightArmX = 0.2;
      break;
    }
    case 'sit': {
      out.bodyY = -0.26;
      out.leftLegX = -1.3;
      out.rightLegX = -1.3;
      out.leftKneeX = 1.2;
      out.rightKneeX = 1.2;
      out.leftArmX = -0.35;
      out.rightArmX = -0.35;
      break;
    }
    case 'ride_moto': {
      out.bodyY = -0.14;
      out.torsoPitch = 0.26;
      out.leftLegX = -0.55;
      out.rightLegX = -0.55;
      out.leftKneeX = 0.85;
      out.rightKneeX = 0.85;
      out.leftArmX = -0.85;
      out.rightArmX = -0.85;
      out.leftArmZ = 0.14;
      out.rightArmZ = -0.14;
      break;
    }
    case 'ride_bike': {
      const pedal = Math.sin(cycleTime);
      out.bodyY = -0.12;
      out.torsoPitch = 0.3;
      out.leftLegX = -0.5 + pedal * 0.35;
      out.rightLegX = -0.5 - pedal * 0.35;
      out.leftKneeX = 0.7 - pedal * 0.3;
      out.rightKneeX = 0.7 + pedal * 0.3;
      out.leftArmX = -0.85;
      out.rightArmX = -0.85;
      out.leftArmZ = 0.12;
      out.rightArmZ = -0.12;
      break;
    }
    case 'drive_car': {
      out.bodyY = -0.24;
      out.leftLegX = -1.15;
      out.rightLegX = -1.15;
      out.leftKneeX = 1.05;
      out.rightKneeX = 1.05;
      out.leftArmX = -0.85;
      out.rightArmX = -0.85;
      break;
    }
    case 'badminton_idle': {
      out.bodyY = Math.sin(cycleTime * 3.0) * 0.015;
      out.torsoPitch = 0.08;
      out.leftLegX = 0.12;
      out.rightLegX = -0.12;
      out.leftArmX = -0.25;
      out.rightArmX = -0.65;
      break;
    }
    case 'badminton_swing': {
      out.torsoPitch = 0.16;
      out.rightArmX = -1.65;
      out.rightArmZ = -0.28;
      out.leftArmX = 0.25;
      break;
    }
  }
}

export function lerpCharacterPose(
  current: CharacterPose,
  target: CharacterPose,
  alpha: number
): void {
  const lerp = (a: number, b: number) => a + (b - a) * alpha;
  current.bodyY = lerp(current.bodyY, target.bodyY);
  current.torsoPitch = lerp(current.torsoPitch, target.torsoPitch);
  current.leftLegX = lerp(current.leftLegX, target.leftLegX);
  current.rightLegX = lerp(current.rightLegX, target.rightLegX);
  current.leftKneeX = lerp(current.leftKneeX, target.leftKneeX);
  current.rightKneeX = lerp(current.rightKneeX, target.rightKneeX);
  current.leftArmX = lerp(current.leftArmX, target.leftArmX);
  current.rightArmX = lerp(current.rightArmX, target.rightArmX);
  current.leftArmZ = lerp(current.leftArmZ, target.leftArmZ);
  current.rightArmZ = lerp(current.rightArmZ, target.rightArmZ);
}
