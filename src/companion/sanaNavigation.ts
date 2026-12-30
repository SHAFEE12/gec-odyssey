import { CAMPUS_BUILDINGS_2D, CAMPUS_POND_2D, BENCH_POSITIONS } from '../world/campusLayout';
import { CAMPUS_WAYPOINTS } from '../npc/campusWaypoints';
import { NpcObstacle, NpcSteeringOutput, computeNpcSteering } from '../npc/npcSteering';

export interface CompanionNavNode {
  id: string;
  x: number;
  y: number;
  z: number;
  neighbors: string[];
}

export interface SolidBox2D {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Extended walkable pedestrian graph merging `CAMPUS_WAYPOINTS` with pond bench,
 * playground, girls hostel, outside-gate approach, and external road shoulders
 * so companion navigation transitions seamlessly across campus and outside roads.
 */
export const COMPANION_NAV_GRAPH: Record<string, CompanionNavNode> = (() => {
  const nodes: Record<string, CompanionNavNode> = {};
  for (const [id, wp] of Object.entries(CAMPUS_WAYPOINTS)) {
    nodes[id] = { id: wp.id, x: wp.x, y: wp.y, z: wp.z, neighbors: [...wp.neighbors] };
  }

  const extras: CompanionNavNode[] = [
    { id: 'pond_bench', x: -20.5, y: 0, z: -24.5, neighbors: ['road_n_pond', 'road_nw'] },
    { id: 'admin_west_plaza', x: -18, y: 0, z: 50, neighbors: ['plaza_west', 'plaza_center'] },
    { id: 'admin_east_plaza', x: 18, y: 0, z: 50, neighbors: ['plaza_east', 'plaza_center'] },
    { id: 'girls_hostel_out', x: -51, y: 0, z: -34, neighbors: ['road_nw', 'playground_e'] },
    { id: 'playground_e', x: -46, y: 0, z: 20, neighbors: ['road_w_mid', 'road_sw', 'girls_hostel_out'] },
    // Outside Main Gate & External Countryside Network
    { id: 'ext_gate_approach', x: 3.5, y: 0, z: 106, neighbors: ['gate_center', 'ext_hub_gate', 'ext_highway_center'] },
    { id: 'ext_hub_gate', x: 14, y: 0, z: 126, neighbors: ['ext_gate_approach', 'ext_highway_center'] },
    { id: 'ext_highway_center', x: 0, y: 0, z: 142, neighbors: ['ext_gate_approach', 'ext_hub_gate', 'ext_highway_w1', 'ext_highway_e1'] },
    { id: 'ext_highway_w1', x: -140, y: 0, z: 142, neighbors: ['ext_highway_center', 'ext_dhaba'] },
    { id: 'ext_dhaba', x: -245, y: 0, z: 134, neighbors: ['ext_highway_w1', 'ext_highway_w2'] },
    { id: 'ext_highway_w2', x: -310, y: 0, z: 142, neighbors: ['ext_dhaba', 'ext_west_loop_mid'] },
    { id: 'ext_west_loop_mid', x: -358, y: 0, z: -10, neighbors: ['ext_highway_w2', 'ext_north_ridge'] },
    { id: 'ext_north_ridge', x: 0, y: 0, z: -193, neighbors: ['ext_west_loop_mid', 'ext_east_loop_ne'] },
    { id: 'ext_highway_e1', x: 180, y: 0, z: 142, neighbors: ['ext_highway_center', 'ext_village_mid', 'ext_east_loop_se'] },
    { id: 'ext_village_mid', x: 185, y: 0, z: 60, neighbors: ['ext_highway_e1', 'ext_east_loop_ne'] },
    { id: 'ext_east_loop_se', x: 344, y: 0, z: 112, neighbors: ['ext_highway_e1', 'ext_kiln_west'] },
    { id: 'ext_east_loop_ne', x: 342, y: 0, z: -65, neighbors: ['ext_north_ridge', 'ext_village_mid', 'ext_kiln_west'] },
    { id: 'ext_kiln_west', x: 284, y: 0, z: 32, neighbors: ['ext_east_loop_se', 'ext_east_loop_ne', 'ext_kiln_yard'] },
    { id: 'ext_kiln_yard', x: 298, y: 0, z: 26, neighbors: ['ext_kiln_west'] },
  ];

  for (const n of extras) {
    nodes[n.id] = { ...n, neighbors: [...n.neighbors] };
  }

  // Ensure symmetric graph connectivity for all newly added links
  for (const node of Object.values(nodes)) {
    for (const nbId of node.neighbors) {
      const nb = nodes[nbId];
      if (nb && !nb.neighbors.includes(node.id)) {
        nb.neighbors.push(node.id);
      }
    }
  }
  return nodes;
})();

/**
 * Building wall colliders derived from `CAMPUS_BUILDINGS_2D` with doorway corridors
 * left open so companion walks cleanly inside Reception, Canteen, Library, and Hostel.
 */
export const COMPANION_SOLID_BOXES: readonly SolidBox2D[] = (() => {
  const boxes: SolidBox2D[] = [];
  const skipEnterableFootprints = new Set(['admin_bridge', 'workshop', 'boys_hostel_1_l', 'north_annex']);
  for (const b of CAMPUS_BUILDINGS_2D) {
    if (b.kind === 'courtyard' || b.kind === 'playground' || skipEnterableFootprints.has(b.id)) continue;
    boxes.push({
      id: b.id,
      minX: b.x - b.w * 0.5,
      maxX: b.x + b.w * 0.5,
      minZ: b.z - b.d * 0.5,
      maxZ: b.z + b.d * 0.5,
    });
  }

  // Solid East Workshop bay [62..71, 20..36] + Canteen perimeter walls (West door open Z:[26.6..29.4])
  boxes.push(
    { id: 'workshop_east', minX: 62.0, maxX: 71.0, minZ: 20.0, maxZ: 36.0 },
    { id: 'canteen_n_wall', minX: 49.0, maxX: 62.0, minZ: 19.9, maxZ: 20.5 },
    { id: 'canteen_s_wall', minX: 49.0, maxX: 62.0, minZ: 35.5, maxZ: 36.1 },
    { id: 'canteen_w_north', minX: 48.9, maxX: 49.5, minZ: 20.0, maxZ: 26.7 },
    { id: 'canteen_w_south', minX: 48.9, maxX: 49.5, minZ: 29.3, maxZ: 36.0 },
    { id: 'canteen_counter', minX: 59.8, maxX: 61.3, minZ: 23.4, maxZ: 32.6 }
  );

  // Kiln yard furnace, shed wall & shed crates at [300, 0, 28]
  boxes.push(
    { id: 'kiln_furnace', minX: 290.1, maxX: 294.9, minZ: 20.1, maxZ: 24.9 },
    { id: 'kiln_shed_wall', minX: 301.9, maxX: 309.1, minZ: 21.0, maxZ: 22.0 },
    { id: 'kiln_crates', minX: 303.1, maxX: 305.3, minZ: 31.9, maxZ: 34.1 }
  );

  return boxes;
})();

const POND_EXCLUSION_R = CAMPUS_POND_2D.radius - 1.1; // Allow pond rim walkway [-22,-26.5] while blocking water plunge

export function isPointWalkableForCompanion(x: number, z: number, margin = 0.42): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  // Exclude open pond water basin
  const pdx = x - CAMPUS_POND_2D.x;
  const pdz = z - CAMPUS_POND_2D.z;
  if (pdx * pdx + pdz * pdz < POND_EXCLUSION_R * POND_EXCLUSION_R) {
    return false;
  }
  for (let i = 0; i < COMPANION_SOLID_BOXES.length; i++) {
    const b = COMPANION_SOLID_BOXES[i];
    if (
      x >= b.minX - margin &&
      x <= b.maxX + margin &&
      z >= b.minZ - margin &&
      z <= b.maxZ + margin
    ) {
      return false;
    }
  }
  return true;
}

/** Checks straight-line clearance between two XZ points by sampling every 0.85m. */
export function isSegmentWalkableForCompanion(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  margin = 0.42
): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  if (dist < 0.05) return isPointWalkableForCompanion(bx, bz, margin);
  const steps = Math.max(2, Math.ceil(dist / 0.85));
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    if (!isPointWalkableForCompanion(ax + (bx - ax) * u, az + (bz - az) * u, margin)) {
      return false;
    }
  }
  return true;
}

/**
 * Pushes a coordinate outside any building wall box or pond water basin along the
 * shallowest exit axis so sliding never clips through geometry.
 */
export function resolveSolidBoundaryPush(
  x: number,
  z: number,
  margin = 0.45
): { x: number; z: number; pushed: boolean } {
  let outX = x;
  let outZ = z;
  let pushed = false;

  const pdx = outX - CAMPUS_POND_2D.x;
  const pdz = outZ - CAMPUS_POND_2D.z;
  const pDist = Math.hypot(pdx, pdz);
  const minPondR = POND_EXCLUSION_R + margin;
  if (pDist < minPondR) {
    const nx = pDist > 0.01 ? pdx / pDist : 0;
    const nz = pDist > 0.01 ? pdz / pDist : 1;
    outX = CAMPUS_POND_2D.x + nx * minPondR;
    outZ = CAMPUS_POND_2D.z + nz * minPondR;
    pushed = true;
  }

  for (let i = 0; i < COMPANION_SOLID_BOXES.length; i++) {
    const b = COMPANION_SOLID_BOXES[i];
    const minX = b.minX - margin;
    const maxX = b.maxX + margin;
    const minZ = b.minZ - margin;
    const maxZ = b.maxZ + margin;
    if (outX > minX && outX < maxX && outZ > minZ && outZ < maxZ) {
      const dLeft = outX - minX;
      const dRight = maxX - outX;
      const dTop = outZ - minZ;
      const dBottom = maxZ - outZ;
      const best = Math.min(dLeft, dRight, dTop, dBottom);
      if (best === dLeft) outX = minX;
      else if (best === dRight) outX = maxX;
      else if (best === dTop) outZ = minZ;
      else outZ = maxZ;
      pushed = true;
    }
  }

  return { x: outX, z: outZ, pushed };
}

export function findNearestCompanionNode(x: number, z: number): string | null {
  let bestId: string | null = null;
  let bestDistSq = Infinity;
  for (const node of Object.values(COMPANION_NAV_GRAPH)) {
    const dx = node.x - x;
    const dz = node.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestId = node.id;
    }
  }
  return bestId;
}

export interface CompanionPathResult {
  reachable: boolean;
  waypoints: Array<{ x: number; z: number }>;
}

/**
 * Computes a collision-aware path using direct line-of-sight when short and unobstructed,
 * falling back to A* over `COMPANION_NAV_GRAPH` for building/road routing.
 */
export function findCompanionPath(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number
): CompanionPathResult {
  if (!Number.isFinite(startX) || !Number.isFinite(startZ) || !Number.isFinite(goalX) || !Number.isFinite(goalZ)) {
    return { reachable: false, waypoints: [] };
  }

  if (!isPointWalkableForCompanion(goalX, goalZ, 0.25)) {
    const safe = resolveSolidBoundaryPush(goalX, goalZ, 0.48);
    goalX = safe.x;
    goalZ = safe.z;
  }

  const directDist = Math.hypot(goalX - startX, goalZ - startZ);
  if (directDist <= 22 && isSegmentWalkableForCompanion(startX, startZ, goalX, goalZ, 0.35)) {
    return { reachable: true, waypoints: [{ x: goalX, z: goalZ }] };
  }

  const startId = findNearestCompanionNode(startX, startZ);
  const goalId = findNearestCompanionNode(goalX, goalZ);
  if (!startId || !goalId) {
    return { reachable: false, waypoints: [] };
  }
  if (startId === goalId) {
    return { reachable: true, waypoints: [{ x: goalX, z: goalZ }] };
  }

  const open = new Set<string>([startId]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startId, 0]]);
  const goalNode = COMPANION_NAV_GRAPH[goalId];
  const startNode = COMPANION_NAV_GRAPH[startId];
  const fScore = new Map<string, number>([
    [startId, Math.hypot(goalNode.x - startNode.x, goalNode.z - startNode.z)],
  ]);

  let guard = 0;
  while (open.size > 0 && guard < 240) {
    guard += 1;
    let current = '';
    let bestF = Infinity;
    open.forEach((id) => {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        current = id;
      }
    });

    if (current === goalId) {
      const pathNodes: Array<{ x: number; z: number }> = [];
      let c: string | undefined = current;
      while (c) {
        const n = COMPANION_NAV_GRAPH[c];
        if (n) pathNodes.unshift({ x: n.x, z: n.z });
        c = cameFrom.get(c);
      }
      // Drop starting node if already behind or very close, then append exact goal
      if (pathNodes.length > 1 && Math.hypot(pathNodes[0].x - startX, pathNodes[0].z - startZ) < 3.5) {
        pathNodes.shift();
      }
      pathNodes.push({ x: goalX, z: goalZ });
      return { reachable: true, waypoints: pathNodes };
    }

    open.delete(current);
    const curNode = COMPANION_NAV_GRAPH[current];
    if (!curNode) continue;
    for (const nbId of curNode.neighbors) {
      const nb = COMPANION_NAV_GRAPH[nbId];
      if (!nb) continue;
      const g = (gScore.get(current) ?? Infinity) + Math.hypot(nb.x - curNode.x, nb.z - curNode.z);
      if (g < (gScore.get(nbId) ?? Infinity)) {
        cameFrom.set(nbId, current);
        gScore.set(nbId, g);
        fScore.set(nbId, g + Math.hypot(goalNode.x - nb.x, goalNode.z - nb.z));
        open.add(nbId);
      }
    }
  }

  return { reachable: false, waypoints: [] };
}

/**
 * Selects a collision-checked spawn or dismount point next to a vehicle or player,
 * never placing Sana inside buildings, pond water, obstacles, or overlapping Saleem.
 */
export function findSafeCompanionSpawn(params: {
  anchorX: number;
  anchorY: number;
  anchorZ: number;
  anchorYaw: number;
  playerX?: number;
  playerZ?: number;
  sideDist?: number;
  extraObstacles?: ReadonlyArray<{ x: number; z: number; radius: number }>;
}): [number, number, number] {
  const {
    anchorX,
    anchorY,
    anchorZ,
    anchorYaw,
    playerX,
    playerZ,
    sideDist = 1.65,
    extraObstacles = [],
  } = params;
  const rightX = Math.cos(anchorYaw);
  const rightZ = -Math.sin(anchorYaw);
  const fwdX = Math.sin(anchorYaw);
  const fwdZ = Math.cos(anchorYaw);

  const candidates: Array<[number, number]> = [
    [anchorX + rightX * sideDist, anchorZ + rightZ * sideDist],
    [anchorX - rightX * sideDist, anchorZ - rightZ * sideDist],
    [anchorX - fwdX * (sideDist + 0.35), anchorZ - fwdZ * (sideDist + 0.35)],
    [anchorX + rightX * (sideDist + 0.7) - fwdX * 0.8, anchorZ + rightZ * (sideDist + 0.7) - fwdZ * 0.8],
    [anchorX - rightX * (sideDist + 0.7) - fwdX * 0.8, anchorZ - rightZ * (sideDist + 0.7) - fwdZ * 0.8],
    [anchorX + fwdX * (sideDist + 0.6), anchorZ + fwdZ * (sideDist + 0.6)],
  ];

  const baseY = Math.max(0.04, anchorY);
  for (const [cx, cz] of candidates) {
    if (!isPointWalkableForCompanion(cx, cz, 0.45)) continue;
    if (
      playerX !== undefined &&
      playerZ !== undefined &&
      Math.hypot(cx - playerX, cz - playerZ) < 0.95
    ) {
      continue;
    }
    let blocked = false;
    for (let i = 0; i < extraObstacles.length; i++) {
      const ob = extraObstacles[i];
      if (Math.hypot(cx - ob.x, cz - ob.z) < ob.radius + 0.45) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      return [cx, baseY, cz];
    }
  }

  const fallback = resolveSolidBoundaryPush(
    anchorX + rightX * sideDist,
    anchorZ + rightZ * sideDist,
    0.5
  );
  return [fallback.x, baseY, fallback.z];
}

/** Computes Saleem's natural companion follow slot (close beside & slightly behind). */
export function computeFollowSlot(
  playerX: number,
  playerZ: number,
  playerYaw: number
): { x: number; z: number } {
  const fwdX = Math.sin(playerYaw);
  const fwdZ = Math.cos(playerYaw);
  const rightX = Math.cos(playerYaw);
  const rightZ = -Math.sin(playerYaw);

  const primaryX = playerX - fwdX * 0.45 + rightX * 0.74;
  const primaryZ = playerZ - fwdZ * 0.45 + rightZ * 0.74;
  if (isPointWalkableForCompanion(primaryX, primaryZ, 0.34)) {
    return { x: primaryX, z: primaryZ };
  }

  const altLeftX = playerX - fwdX * 0.45 - rightX * 0.74;
  const altLeftZ = playerZ - fwdZ * 0.45 - rightZ * 0.74;
  if (isPointWalkableForCompanion(altLeftX, altLeftZ, 0.34)) {
    return { x: altLeftX, z: altLeftZ };
  }

  const behindX = playerX - fwdX * 1.05;
  const behindZ = playerZ - fwdZ * 1.05;
  const pushed = resolveSolidBoundaryPush(behindX, behindZ, 0.38);
  return { x: pushed.x, z: pushed.z };
}

/** Front walkway, entrance threshold, and interior unload coordinates for Girls Hostel (East entrance). */
export const GIRLS_HOSTEL_FRONT_POS: readonly [number, number, number] = [-50.5, 0.04, -34.0];
export const GIRLS_HOSTEL_DOOR_POS: readonly [number, number, number] = [-54.6, 0.04, -34.0];
export const GIRLS_HOSTEL_INSIDE_POS: readonly [number, number, number] = [-57.0, 0.04, -34.0];

/** Appends static campus bench obstacles into a reusable obstacle buffer. */
export function appendBenchObstacles(out: NpcObstacle[], nearX: number, nearZ: number): void {
  for (let i = 0; i < BENCH_POSITIONS.length; i++) {
    const b = BENCH_POSITIONS[i].pos;
    if (Math.hypot(b[0] - nearX, b[2] - nearZ) < 12) {
      out.push({ x: b[0], z: b[2], radius: 0.95, kind: 'vehicle_parked' });
    }
  }
}

export function stepCompanionSteering(params: {
  x: number;
  z: number;
  goalX: number;
  goalZ: number;
  baseSpeed: number;
  obstacles: ReadonlyArray<NpcObstacle>;
  out: NpcSteeringOutput;
}): NpcSteeringOutput {
  return computeNpcSteering(params);
}
