/**
 * Distance- and importance-based Multi-Level Simulation (LOD0..LOD3) with
 * hysteresis bands and fast-approach priority elevation.
 */

export type SimulationTier = 'NEAR' | 'MEDIUM' | 'DISTANT' | 'CULLED';

export interface TierThresholds {
  nearEnterM: number;
  nearExitM: number;
  mediumEnterM: number;
  mediumExitM: number;
  distantEnterM: number;
  distantExitM: number;
  /** Minimum closing speed (m/s) toward player that promotes an entity 1 tier closer */
  fastApproachSpeedMs: number;
}

export const VEHICLE_TIER_THRESHOLDS: TierThresholds = {
  nearEnterM: 42,
  nearExitM: 49,
  mediumEnterM: 88,
  mediumExitM: 98,
  distantEnterM: 185,
  distantExitM: 205,
  fastApproachSpeedMs: 7.5,
};

export const NPC_TIER_THRESHOLDS: TierThresholds = {
  nearEnterM: 28,
  nearExitM: 34,
  mediumEnterM: 68,
  mediumExitM: 76,
  distantEnterM: 120,
  distantExitM: 135,
  fastApproachSpeedMs: 5.0,
};

/**
 * Computes next simulation tier using hysteresis against `previousTier` so entities
 * hovering near a boundary never oscillate or flicker between simulation levels.
 */
export function evaluateSimulationTier(
  distanceM: number,
  previousTier: SimulationTier,
  thresholds: TierThresholds,
  opts?: {
    lodBiasMultiplier?: number;
    closingSpeedMs?: number;
    isPriority?: boolean;
  }
): SimulationTier {
  if (opts?.isPriority) {
    return 'NEAR';
  }

  const bias = opts?.lodBiasMultiplier ?? 1.0;
  const nearEnter = thresholds.nearEnterM * bias;
  const nearExit = thresholds.nearExitM * bias;
  const medEnter = thresholds.mediumEnterM * bias;
  const medExit = thresholds.mediumExitM * bias;
  const distEnter = thresholds.distantEnterM * bias;
  const distExit = thresholds.distantExitM * bias;

  let tier: SimulationTier;
  if (previousTier === 'NEAR') {
    if (distanceM <= nearExit) tier = 'NEAR';
    else if (distanceM <= medExit) tier = 'MEDIUM';
    else if (distanceM <= distExit) tier = 'DISTANT';
    else tier = 'CULLED';
  } else if (previousTier === 'MEDIUM') {
    if (distanceM <= nearEnter) tier = 'NEAR';
    else if (distanceM <= medExit) tier = 'MEDIUM';
    else if (distanceM <= distExit) tier = 'DISTANT';
    else tier = 'CULLED';
  } else if (previousTier === 'DISTANT') {
    if (distanceM <= nearEnter) tier = 'NEAR';
    else if (distanceM <= medEnter) tier = 'MEDIUM';
    else if (distanceM <= distExit) tier = 'DISTANT';
    else tier = 'CULLED';
  } else {
    if (distanceM <= nearEnter) tier = 'NEAR';
    else if (distanceM <= medEnter) tier = 'MEDIUM';
    else if (distanceM <= distEnter) tier = 'DISTANT';
    else tier = 'CULLED';
  }

  // Promote fast-approaching entities 1 tier earlier to prevent collision/animation popping
  const closing = opts?.closingSpeedMs ?? 0;
  if (closing >= thresholds.fastApproachSpeedMs) {
    if (tier === 'MEDIUM' && distanceM <= nearExit + 18) tier = 'NEAR';
    else if (tier === 'DISTANT' && distanceM <= medExit + 24) tier = 'MEDIUM';
    else if (tier === 'CULLED' && distanceM <= distExit + 30) tier = 'DISTANT';
  }

  return tier;
}
