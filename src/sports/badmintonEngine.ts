import { Participant } from './sportTypes';

/** Exact world coordinates for the South Badminton Court inside the East Courtyard */
export const COURT = {
  centerX: 21.0,
  centerZ: 23.5,
  halfWidth: 3.05,   // 6.1m total width  (X: 17.95 .. 24.05)
  halfLength: 6.7,   // 13.4m total length (Z: 16.80 .. 30.20)
  netZ: 23.5,
  netHeight: 1.15,
  winScore: 11,
};

export const SHUTTLE_GRAVITY = -9.8;
export const SHUTTLE_DRAG = 0.24;

export interface ShuttleState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  lastHitter: Participant;
}

export function stepShuttlePhysics(
  shuttle: ShuttleState,
  dt: number
): {
  hitNet: boolean;
  hitGround: boolean;
  pointWinner: Participant | null;
  reason: string;
} {
  const prevZ = shuttle.z;
  const speed = Math.hypot(shuttle.vx, shuttle.vy, shuttle.vz);
  const dragFactor = Math.max(0, 1 - SHUTTLE_DRAG * speed * dt);

  shuttle.vx *= dragFactor;
  shuttle.vy = shuttle.vy * dragFactor + SHUTTLE_GRAVITY * dt;
  shuttle.vz *= dragFactor;

  shuttle.x += shuttle.vx * dt;
  shuttle.y += shuttle.vy * dt;
  shuttle.z += shuttle.vz * dt;

  // Swept net-crossing check (prevents fast smashes from tunneling through net)
  const crossedNet =
    (prevZ < COURT.netZ && shuttle.z >= COURT.netZ) ||
    (prevZ > COURT.netZ && shuttle.z <= COURT.netZ);
  if (crossedNet) {
    const inNetWidth = Math.abs(shuttle.x - COURT.centerX) <= COURT.halfWidth + 0.1;
    if (inNetWidth && shuttle.y < COURT.netHeight) {
      shuttle.vz *= -0.18;
      shuttle.vx *= 0.3;
      const winner: Participant = shuttle.lastHitter === 'player' ? 'opponent' : 'player';
      return { hitNet: true, hitGround: false, pointWinner: winner, reason: 'Net Fault' };
    }
  }

  // Ground contact & court boundary scoring
  if (shuttle.y <= 0.08) {
    shuttle.y = 0.08;
    const inX = Math.abs(shuttle.x - COURT.centerX) <= COURT.halfWidth;
    const inZ = Math.abs(shuttle.z - COURT.centerZ) <= COURT.halfLength;
    const inBounds = inX && inZ;
    const landedOnPlayerSide = shuttle.z > COURT.netZ;

    if (inBounds) {
      const winner: Participant = landedOnPlayerSide ? 'opponent' : 'player';
      return { hitNet: false, hitGround: true, pointWinner: winner, reason: 'In Court' };
    } else {
      // Out of bounds: opposite of last hitter scores
      const winner: Participant = shuttle.lastHitter === 'player' ? 'opponent' : 'player';
      return { hitNet: false, hitGround: true, pointWinner: winner, reason: 'Out of Bounds' };
    }
  }

  return { hitNet: false, hitGround: false, pointWinner: null, reason: '' };
}

export function isMatchOver(playerScore: number, opponentScore: number): Participant | null {
  if (playerScore >= COURT.winScore) return 'player';
  if (opponentScore >= COURT.winScore) return 'opponent';
  return null;
}

export function computeShotVelocity(
  fromX: number,
  fromZ: number,
  targetX: number,
  targetZ: number,
  isSmash: boolean,
  powerScale = 1.0
): { vx: number; vy: number; vz: number } {
  const dx = targetX - fromX;
  const dz = targetZ - fromZ;
  const flightTime = isSmash ? 0.56 : 0.96;
  // Higher arc on clears/serves so shots comfortably clear the 1.15m net despite air drag
  const vy = isSmash ? 3.2 * powerScale : 7.4 * powerScale;
  return {
    vx: (dx / flightTime) * (isSmash ? 1.12 : 1.08),
    vy,
    vz: (dz / flightTime) * (isSmash ? 1.15 : 1.12),
  };
}
