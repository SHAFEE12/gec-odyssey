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
    leftArmZ: 0.03,
    rightArmZ: -0.03,
    torsoYaw: 0,
    torsoRoll: 0,
    hipYaw: 0,
    hipSwayX: 0,
    leftFootX: 0,
    rightFootX: 0,
    leftElbowX: -0.16,
    rightElbowX: -0.16,
    headPitch: 0,
    headYaw: 0,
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
  out.leftArmZ = 0.03;
  out.rightArmZ = -0.03;
  out.torsoYaw = 0;
  out.torsoRoll = 0;
  out.hipYaw = 0;
  out.hipSwayX = 0;
  out.leftFootX = 0;
  out.rightFootX = 0;
  out.leftElbowX = -0.16;
  out.rightElbowX = -0.16;
  out.headPitch = 0;
  out.headYaw = 0;
  out.legStraddle = undefined;

  switch (state) {
    case 'idle': {
      out.bodyY = Math.sin(cycleTime * 2.1) * 0.008;
      out.hipSwayX = Math.sin(cycleTime * 0.7) * 0.012;
      out.torsoPitch = Math.sin(cycleTime * 2.1) * 0.012;
      out.leftArmX = Math.sin(cycleTime * 1.4) * 0.02;
      out.rightArmX = -Math.sin(cycleTime * 1.4) * 0.02;
      out.leftElbowX = -0.16;
      out.rightElbowX = -0.16;
      out.headYaw = Math.sin(cycleTime * 0.55) * 0.045;
      break;
    }
    case 'walk': {
      const s = Math.sin(cycleTime);
      const c = Math.cos(cycleTime);
      out.leftLegX = s * 0.52;
      out.rightLegX = -s * 0.52;
      // Anatomically accurate swing-phase knee bend + gentle stance shock absorption
      out.leftKneeX = 0.06 + Math.max(0, -c) * 0.72 + Math.max(0, s) * 0.16;
      out.rightKneeX = 0.06 + Math.max(0, c) * 0.72 + Math.max(0, -s) * 0.16;
      out.leftFootX = s * 0.30 + Math.max(0, -c) * 0.12;
      out.rightFootX = -s * 0.30 + Math.max(0, c) * 0.12;
      // Opposite natural arm counter-swing + curved elbow flexion
      out.leftArmX = -s * 0.44 - 0.03;
      out.rightArmX = s * 0.44 - 0.03;
      out.leftElbowX = -(0.22 + Math.max(0, -out.leftArmX) * 0.55);
      out.rightElbowX = -(0.22 + Math.max(0, -out.rightArmX) * 0.55);
      // Pelvic twist + shoulder counter-twist + subtle stance weight shift & bounce
      out.hipYaw = s * 0.065;
      out.torsoYaw = -s * 0.085;
      out.hipSwayX = c * 0.015;
      out.torsoRoll = -c * 0.02;
      out.bodyY = Math.abs(c) * 0.026 - 0.01;
      out.torsoPitch = 0.055;
      out.headPitch = -0.035;
      out.headYaw = -out.torsoYaw * 0.55;
      break;
    }
    case 'run':
    case 'sprint': {
      const isSprint = state === 'sprint';
      const amp = isSprint ? 0.8 : 0.66;
      const s = Math.sin(cycleTime);
      const c = Math.cos(cycleTime);
      out.leftLegX = s * amp;
      out.rightLegX = -s * amp;
      out.leftKneeX = 0.1 + Math.max(0, -c) * (isSprint ? 1.15 : 0.92) + Math.max(0, s) * 0.28;
      out.rightKneeX = 0.1 + Math.max(0, c) * (isSprint ? 1.15 : 0.92) + Math.max(0, -s) * 0.28;
      out.leftFootX = s * 0.35 + Math.max(0, -c) * 0.18;
      out.rightFootX = -s * 0.35 + Math.max(0, c) * 0.18;
      out.leftArmX = -s * amp * 0.9 - 0.08;
      out.rightArmX = s * amp * 0.9 - 0.08;
      out.leftElbowX = -(0.85 + Math.max(0, -out.leftArmX) * 0.45);
      out.rightElbowX = -(0.85 + Math.max(0, -out.rightArmX) * 0.45);
      out.hipYaw = s * 0.095;
      out.torsoYaw = -s * 0.13;
      out.hipSwayX = c * 0.018;
      out.torsoRoll = -c * 0.028;
      out.bodyY = Math.abs(c) * (isSprint ? 0.068 : 0.048) - 0.018;
      out.torsoPitch = isSprint ? 0.22 : 0.14;
      out.headPitch = -out.torsoPitch * 0.7;
      out.headYaw = -out.torsoYaw * 0.65;
      break;
    }
    case 'jump': {
      out.leftLegX = 0.34;
      out.rightLegX = -0.32;
      out.leftKneeX = 0.42;
      out.rightKneeX = 0.48;
      out.leftFootX = 0.25;
      out.rightFootX = 0.18;
      out.leftArmX = -0.58;
      out.rightArmX = -0.45;
      out.leftElbowX = -0.45;
      out.rightElbowX = -0.45;
      out.leftArmZ = 0.18;
      out.rightArmZ = -0.18;
      out.torsoPitch = -0.06;
      break;
    }
    case 'land': {
      out.bodyY = -0.11;
      out.torsoPitch = 0.14;
      out.headPitch = -0.1;
      out.leftLegX = -0.24;
      out.rightLegX = -0.24;
      out.leftKneeX = 0.52;
      out.rightKneeX = 0.52;
      out.leftArmX = 0.2;
      out.rightArmX = 0.2;
      out.leftElbowX = -0.35;
      out.rightElbowX = -0.35;
      break;
    }
    case 'sit': {
      out.bodyY = -0.28 + Math.sin(cycleTime * 1.6) * 0.004;
      out.legStraddle = 0.015;
      out.torsoPitch = 0.04 + Math.sin(cycleTime * 1.3) * 0.01;
      out.leftLegX = -1.16;
      out.rightLegX = -1.16;
      out.leftKneeX = 1.12;
      out.rightKneeX = 1.12;
      out.leftFootX = 0.04;
      out.rightFootX = 0.04;
      // Relaxed hands resting gently near lap/thighs rather than stiffly in front
      out.leftArmX = -0.18;
      out.rightArmX = -0.18;
      out.leftArmZ = 0.06;
      out.rightArmZ = -0.06;
      out.leftElbowX = -0.82;
      out.rightElbowX = -0.82;
      out.headYaw = Math.sin(cycleTime * 0.45) * 0.03;
      break;
    }
    case 'ride_moto_pillion': {
      out.bodyY = -0.12;
      out.legStraddle = 0.05;
      out.torsoPitch = 0.16;
      out.headPitch = -0.11;
      out.leftLegX = -0.78;
      out.rightLegX = -0.78;
      out.leftKneeX = 1.24;
      out.rightKneeX = 1.24;
      out.leftFootX = 0.1;
      out.rightFootX = 0.1;
      out.leftArmX = -0.44;
      out.rightArmX = -0.44;
      out.leftElbowX = -0.78;
      out.rightElbowX = -0.78;
      out.leftArmZ = -0.06;
      out.rightArmZ = 0.06;
      break;
    }
    case 'ride_moto': {
      out.bodyY = -0.15;
      out.legStraddle = 0.06;
      out.torsoPitch = 0.34;
      out.headPitch = -0.26;
      out.leftLegX = -0.66;
      out.rightLegX = -0.66;
      out.leftKneeX = 1.12;
      out.rightKneeX = 1.12;
      out.leftFootX = 0.14;
      out.rightFootX = 0.14;
      out.leftArmX = -0.55;
      out.rightArmX = -0.55;
      out.leftElbowX = -0.82;
      out.rightElbowX = -0.82;
      out.leftArmZ = -0.09;
      out.rightArmZ = 0.09;
      break;
    }
    case 'ride_bike': {
      // Exact 2-bone planar IK matched to model.glb (0.9 scale) & Huffy Del Lusso crank (0.257, -0.081, r=0.148)
      const hipY = 0.738;
      const hipZ = -0.257;
      const crankY = 0.257;
      const crankZ = -0.081;
      const crankR = 0.148;
      const l1 = 0.374;
      const l2 = 0.388;

      const solveLeg = (theta: number) => {
        const pedY = crankY - crankR * Math.sin(theta);
        const pedZ = crankZ + crankR * Math.cos(theta);
        // Target ankle so shoe ball/sole (~6.2 cm below & 6.5 cm ahead of ankle) rests flush on pedal
        const dy = pedY + 0.062 - hipY;
        const dz = pedZ - 0.065 - hipZ;
        const d = Math.max(0.14, Math.min(l1 + l2 - 0.015, Math.hypot(dy, dz)));
        const phi = Math.atan2(dz, -dy);
        const cosAlpha = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
        const cosBeta = Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2)));
        const thighFwd = phi + Math.acos(cosAlpha);
        const kneeBend = Math.PI - Math.acos(cosBeta);
        return {
          legX: -thighFwd,
          kneeX: kneeBend,
          // Slight natural ankle flexion across top/bottom pedal stroke
          footX: -0.06 + 0.14 * Math.sin(theta),
        };
      };

      const leftIK = solveLeg(cycleTime);
      const rightIK = solveLeg(cycleTime + Math.PI);

      out.bodyY = -0.08 + Math.abs(Math.sin(cycleTime)) * 0.005;
      out.torsoPitch = 0.34;
      out.headPitch = -0.26;
      out.legStraddle = 0.055;
      out.leftLegX = leftIK.legX;
      out.rightLegX = rightIK.legX;
      out.leftKneeX = leftIK.kneeX;
      out.rightKneeX = rightIK.kneeX;
      out.leftFootX = leftIK.footX;
      out.rightFootX = rightIK.footX;
      out.leftArmX = -0.84;
      out.rightArmX = -0.84;
      out.leftElbowX = -0.2;
      out.rightElbowX = -0.2;
      out.leftArmZ = -0.08;
      out.rightArmZ = 0.08;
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
      out.leftElbowX = -0.3;
      out.rightElbowX = -0.3;
      break;
    }
    case 'badminton_idle': {
      out.bodyY = Math.sin(cycleTime * 3.0) * 0.015;
      out.torsoPitch = 0.08;
      out.leftLegX = 0.12;
      out.rightLegX = -0.12;
      out.leftKneeX = 0.15;
      out.rightKneeX = 0.15;
      out.leftArmX = -0.25;
      out.rightArmX = -0.65;
      out.leftElbowX = -0.35;
      out.rightElbowX = -0.45;
      break;
    }
    case 'badminton_swing': {
      out.torsoPitch = 0.16;
      out.rightArmX = -1.65;
      out.rightArmZ = -0.28;
      out.leftArmX = 0.25;
      out.rightElbowX = -0.15;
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
  current.torsoYaw = lerp(current.torsoYaw ?? 0, target.torsoYaw ?? 0);
  current.torsoRoll = lerp(current.torsoRoll ?? 0, target.torsoRoll ?? 0);
  current.hipYaw = lerp(current.hipYaw ?? 0, target.hipYaw ?? 0);
  current.hipSwayX = lerp(current.hipSwayX ?? 0, target.hipSwayX ?? 0);
  current.leftFootX = lerp(current.leftFootX ?? 0, target.leftFootX ?? 0);
  current.rightFootX = lerp(current.rightFootX ?? 0, target.rightFootX ?? 0);
  current.leftElbowX = lerp(current.leftElbowX ?? -0.16, target.leftElbowX ?? -0.16);
  current.rightElbowX = lerp(current.rightElbowX ?? -0.16, target.rightElbowX ?? -0.16);
  current.headPitch = lerp(current.headPitch ?? 0, target.headPitch ?? 0);
  current.headYaw = lerp(current.headYaw ?? 0, target.headYaw ?? 0);
  current.legStraddle =
    target.legStraddle !== undefined
      ? lerp(current.legStraddle ?? target.legStraddle, target.legStraddle)
      : undefined;
}

/**
 * Velocity-driven locomotion state selection with simple hysteresis to prevent
 * rapid flicker between idle/walk/run/sprint.
 */
export function selectLocomotionState(params: {
  horizSpeed: number;
  isGrounded: boolean;
  landingTimer: number;
  isSprinting: boolean;
  isSitting?: boolean;
  currentState?: CharacterAnimationState;
}): CharacterAnimationState {
  const speed = Number.isFinite(params.horizSpeed) ? Math.max(0, params.horizSpeed) : 0;
  if (params.isSitting) return 'sit';
  if (!params.isGrounded) return 'jump';
  if (params.landingTimer > 0 && speed < 1.8) return 'land';

  const cur = params.currentState ?? 'idle';
  const idleEnter = cur === 'idle' ? 0.55 : 0.35;
  if (speed < idleEnter) return 'idle';
  if (params.isSprinting && speed > 5.0) return 'sprint';
  const runEnter = cur === 'run' || cur === 'sprint' ? 7.6 : 8.4;
  if (speed > runEnter) return 'run';
  return 'walk';
}

/**
 * Computes stride phase rate (rad/s) matched to physical ground speed
 * to minimize visual foot sliding across walk, run, and sprint.
 */
export function computeStrideCadence(
  state: CharacterAnimationState,
  horizSpeed: number
): number {
  const speed = Number.isFinite(horizSpeed) ? Math.max(0, horizSpeed) : 0;
  if (state === 'sprint') return speed * 1.18;
  if (state === 'run') return speed * 1.24;
  if (state === 'walk') return speed * 1.48;
  return 0;
}
