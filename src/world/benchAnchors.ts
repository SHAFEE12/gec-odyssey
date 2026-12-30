import * as THREE from 'three';
import { CharacterPose } from '../character/characterTypes';
import { computeCharacterPose } from '../character/characterAnimator';

export const BENCH_GEOMETRY = {
  width: 2.0,
  seatCenterY: 0.48,
  seatThickness: 0.12,
  seatDepth: 0.65,
  seatTopY: 0.54,
  seatFrontZ: 0.325,
  backFrontZ: -0.23,
} as const;

export interface BenchSeatAnchor {
  seatPos: [number, number, number];
  standPos: [number, number, number];
  approachPos: [number, number, number];
  footPos: [number, number, number];
  yaw: number;
  seatTopY: number;
}

/**
 * Computes world-space sitting, foot, approach, and stand-clear anchors
 * relative to a bench's center `[x, y, z]` and yaw `rotY`.
 */
export function computeBenchAnchors(
  benchPos: readonly [number, number, number],
  benchRotY: number,
  slotLocalX: number
): BenchSeatAnchor {
  const cos = Math.cos(benchRotY);
  const sin = Math.sin(benchRotY);
  const toWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
    benchPos[0] + cos * lx + sin * lz,
    benchPos[1] + ly,
    benchPos[2] - sin * lx + cos * lz,
  ];

  return {
    seatPos: toWorld(slotLocalX, 0, 0.22),
    footPos: toWorld(slotLocalX, 0, 0.56),
    standPos: toWorld(slotLocalX, 0, 0.92),
    approachPos: toWorld(slotLocalX, 0, 1.35),
    yaw: benchRotY,
    seatTopY: benchPos[1] + BENCH_GEOMETRY.seatTopY,
  };
}

// Pond bench at campusLayout BENCH_POSITIONS[5]: { pos: [-22, 0, -26.5], rotY: -0.35 }
export const POND_BENCH_POS: readonly [number, number, number] = [-22, 0, -26.5];
export const POND_BENCH_ROT_Y = -0.35;
export const POND_BENCH_SALEEM_ANCHOR = computeBenchAnchors(POND_BENCH_POS, POND_BENCH_ROT_Y, -0.35);
export const POND_BENCH_SANA_ANCHOR = computeBenchAnchors(POND_BENCH_POS, POND_BENCH_ROT_Y, 0.34);

/**
 * Calibrates seated hip depth, thigh slope, knee bend, and grounded feet for an
 * Avaturn skeleton's actual scale & seatTopY so thighs rest flush on the bench
 * surface without sinking through the seat or leaving feet floating.
 */
export function computeScaledSitPose(
  avatarScale: number,
  seatTopY: number,
  groundY: number,
  elapsedSec: number,
  out: CharacterPose,
  opts?: { gender?: 'male' | 'female' }
): void {
  computeCharacterPose('sit', elapsedSec, out);

  // Empirically verified Avaturn hip-to-ground ratio at scale=1.0 is ~0.962m;
  // thigh ~0.446*scale, shin+ankle ~0.422*scale, sole ~0.088*scale.
  const restHipHeight = 0.962 * avatarScale;
  const thighLen = 0.446 * avatarScale;
  const shinAndFootLen = 0.502 * avatarScale;

  // Seated pelvis center sits ~14.2 cm above bench plank top so thighs & skirt clear wood cleanly.
  const targetHipHeight = Math.max(0.36, seatTopY - groundY + 0.142);
  const hipDrop = targetHipHeight - restHipHeight;
  out.bodyY = hipDrop / Math.max(0.5, avatarScale) + Math.sin(elapsedSec * 1.6) * 0.004;

  // Keep knees neatly together so skirt/trouser meshes stay draped smoothly over thighs.
  out.legStraddle = opts?.gender === 'female' ? -0.012 : 0.015;

  // Solve thigh downward angle so knee height minus shinAndFootLen plants soles cleanly in front of plank.
  const desiredKneeY = Math.min(shinAndFootLen - 0.015, targetHipHeight - 0.025);
  const dropToKnee = THREE.MathUtils.clamp((targetHipHeight - desiredKneeY) / Math.max(0.2, thighLen), 0.1, 0.72);
  const thighFwdRad = Math.acos(dropToKnee);

  out.leftLegX = -thighFwdRad;
  out.rightLegX = -thighFwdRad;
  // Keep shins vertical in front of the bench edge.
  out.leftKneeX = thighFwdRad - 0.03;
  out.rightKneeX = thighFwdRad - 0.03;
  out.leftFootX = 0.03;
  out.rightFootX = 0.03;
}
