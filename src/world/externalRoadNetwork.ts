export interface RoadPolylineDef {
  id: string;
  name: string;
  width: number;
  points: readonly [number, number][];
}

export interface RoadSegmentFlat {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  length: number;
  angle: number; // yaw for plane/box placement
  midX: number;
  midZ: number;
  halfWidth: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ExternalLocationDef {
  id: string;
  name: string;
  shortLabel: string;
  x: number;
  z: number;
  radius: number;
  kind: 'hub' | 'bridge' | 'village' | 'dhaba' | 'landmark';
}

export interface RacingHubDef {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  featuredRaceId: string;
}

/**
 * Connected ~2.2 km countryside road network outside GEC Sheikhpura's Main Gate.
 * Every polyline connects cleanly to another road with zero dead ends.
 * Note: Fictionalized Bihar countryside layout inspired by Sheikhpura surroundings,
 * not a literal GIS map.
 */
export const EXTERNAL_ROAD_POLYLINES: readonly RoadPolylineDef[] = [
  {
    id: 'gate_approach',
    name: 'College Approach Road',
    width: 10,
    points: [
      [0, 72],
      [0, 144],
    ],
  },
  {
    id: 'highway_south',
    name: 'Sheikhpura–Barbigha State Road',
    width: 12,
    points: [
      [-310, 144],
      [0, 144],
      [320, 144],
    ],
  },
  {
    id: 'west_countryside_loop',
    name: 'West Paddy Corridor',
    width: 10,
    points: [
      [-310, 144],
      [-345, 130],
      [-360, 95],
      [-360, -10],
      [-340, -110],
      [-290, -165],
      [-210, -185],
    ],
  },
  {
    id: 'north_ridge_bypass',
    name: 'North Ridge Bypass',
    width: 10,
    points: [
      [-210, -185],
      [-80, -195],
      [0, -195],
      [120, -190],
      [225, -175],
    ],
  },
  {
    id: 'east_countryside_loop',
    name: 'East Mustard Bend',
    width: 10,
    points: [
      [225, -175],
      [305, -140],
      [345, -65],
      [350, 45],
      [345, 115],
      [320, 144],
    ],
  },
  {
    id: 'east_village_link',
    name: 'Khetpura Village Link',
    width: 9,
    points: [
      [180, 144],
      [185, 60],
      [185, -45],
      [225, -175],
    ],
  },
];

export const EXTERNAL_ROAD_SEGMENTS: readonly RoadSegmentFlat[] = (() => {
  const segs: RoadSegmentFlat[] = [];
  for (const poly of EXTERNAL_ROAD_POLYLINES) {
    const hw = poly.width * 0.5;
    for (let i = 0; i < poly.points.length - 1; i++) {
      const [ax, az] = poly.points[i];
      const [bx, bz] = poly.points[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.01) continue;
      segs.push({
        ax,
        az,
        bx,
        bz,
        length,
        angle: Math.atan2(dx, dz),
        midX: (ax + bx) * 0.5,
        midZ: (az + bz) * 0.5,
        halfWidth: hw,
        minX: Math.min(ax, bx) - hw - 1,
        maxX: Math.max(ax, bx) + hw + 1,
        minZ: Math.min(az, bz) - hw - 1,
        maxZ: Math.max(az, bz) + hw + 1,
      });
    }
  }
  return segs;
})();

export const RACING_HUBS: readonly RacingHubDef[] = [
  {
    id: 'hub_gate',
    name: 'Gate Racing Hub',
    subtitle: 'The Ring Society — Outside Main Gate',
    x: 15.5,
    y: 0,
    z: 126,
    yaw: -Math.PI * 0.35,
    featuredRaceId: 'race_gate_run',
  },
  {
    id: 'hub_dhaba',
    name: 'Kisan Dhaba Start',
    subtitle: 'Highway Sprint Staging Pad',
    x: -245,
    y: 0,
    z: 132,
    yaw: Math.PI * 0.5,
    featuredRaceId: 'race_highway_sprint',
  },
  {
    id: 'hub_ridge',
    name: 'North Ridge Chowk',
    subtitle: 'Midnight Odyssey Meet Point',
    x: 0,
    y: 0,
    z: -182,
    yaw: 0,
    featuredRaceId: 'race_midnight_odyssey',
  },
];

export const EXTERNAL_LOCATIONS: readonly ExternalLocationDef[] = [
  {
    id: 'ext_gate_hub',
    name: 'Gate Racing Hub',
    shortLabel: 'HUB',
    x: 15.5,
    z: 126,
    radius: 16,
    kind: 'hub',
  },
  {
    id: 'ext_bridge',
    name: 'Chhoti Nadi Bridge',
    shortLabel: 'BRIDGE',
    x: -140,
    z: 144,
    radius: 18,
    kind: 'bridge',
  },
  {
    id: 'ext_dhaba',
    name: 'Kisan Dhaba',
    shortLabel: 'DHABA',
    x: -235,
    z: 126,
    radius: 18,
    kind: 'dhaba',
  },
  {
    id: 'ext_village',
    name: 'Khetpura Village',
    shortLabel: 'VILLAGE',
    x: 198,
    z: 166,
    radius: 22,
    kind: 'village',
  },
  {
    id: 'ext_brick_kiln',
    name: 'North Ridge Chowk',
    shortLabel: 'CHOWK',
    x: 0,
    z: -195,
    radius: 20,
    kind: 'landmark',
  },
  {
    id: 'ext_east_outpost',
    name: 'East Highway Outpost',
    shortLabel: 'OUTPOST',
    x: 350,
    z: 45,
    radius: 20,
    kind: 'landmark',
  },
];

export const EXTERNAL_BRIDGE_BOUNDS = {
  minX: -156,
  maxX: -124,
  minZ: 137.5,
  maxZ: 150.5,
  deckY: 0.35,
};

/**
 * O(1) padded-segment check for external asphalt roads & concrete hubs/bridges.
 */
export function detectExternalSurface(x: number, z: number): 'asphalt' | 'concrete' | null {
  // Chhoti Nadi Bridge deck
  if (
    x >= EXTERNAL_BRIDGE_BOUNDS.minX &&
    x <= EXTERNAL_BRIDGE_BOUNDS.maxX &&
    z >= EXTERNAL_BRIDGE_BOUNDS.minZ &&
    z <= EXTERNAL_BRIDGE_BOUNDS.maxZ
  ) {
    return 'concrete';
  }

  // Gate Racing Hub paved pad
  if (x >= 5 && x <= 27 && z >= 114 && z <= 138) {
    return 'concrete';
  }

  // Highway Sprint & North Ridge pads
  if (x >= -260 && x <= -224 && z >= 122 && z <= 139) {
    return 'concrete';
  }
  if (x >= -14 && x <= 14 && z >= -190 && z <= -174) {
    return 'concrete';
  }

  for (let i = 0; i < EXTERNAL_ROAD_SEGMENTS.length; i++) {
    const s = EXTERNAL_ROAD_SEGMENTS[i];
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
    const abx = s.bx - s.ax;
    const abz = s.bz - s.az;
    const apx = x - s.ax;
    const apz = z - s.az;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (apx * abx + apz * abz) / lenSq)) : 0;
    const cx = s.ax + abx * t;
    const cz = s.az + abz * t;
    const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
    const r = s.halfWidth + 0.35;
    if (dSq <= r * r) {
      return 'asphalt';
    }
  }
  return null;
}

export function resolveExternalZone(x: number, z: number): string | null {
  if (z >= 74 && z <= 144 && Math.abs(x) <= 32) {
    if (x >= 4 && z >= 112 && z <= 140) return 'Gate Racing Hub';
    return 'Main Gate Approach Road';
  }
  for (const loc of EXTERNAL_LOCATIONS) {
    if (Math.hypot(x - loc.x, z - loc.z) <= loc.radius + 8) {
      return loc.name;
    }
  }
  if (z > 134 && z < 160 && Math.abs(x) <= 340) {
    return 'Sheikhpura–Barbigha State Road';
  }
  if (z < -160) return 'North Ridge Countryside';
  if (x < -280) return 'West Paddy Corridor';
  if (x > 260) return 'East Mustard Corridor';
  if (z > 74 || z < -95 || Math.abs(x) > 104) return 'Sheikhpura Countryside';
  return null;
}
