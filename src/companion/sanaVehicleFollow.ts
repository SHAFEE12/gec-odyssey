import { NpcObstacle } from '../npc/npcSteering';
import { isSegmentWalkableForCompanion } from './sanaNavigation';

export interface RoadGraphNode {
  id: string;
  x: number;
  z: number;
  speedLimitMs: number;
  neighbors: string[];
}

/**
 * Connected drivable campus ring road + gate approach + external highway/village network.
 * Keeps separate-vehicle companion following on real roads instead of cutting across buildings.
 */
export const COMPANION_ROAD_GRAPH: Record<string, RoadGraphNode> = (() => {
  const list: Array<{ id: string; x: number; z: number; speedLimitMs: number; n: string[] }> = [
    // Campus Plaza & South Ring Road
    { id: 'c_plaza', x: 0, z: 58, speedLimitMs: 9.0, n: ['c_s_mid', 'c_sw', 'c_se'] },
    { id: 'c_s_mid', x: 0, z: 68, speedLimitMs: 12.0, n: ['c_plaza', 'c_sw', 'c_se', 'g_gate'] },
    { id: 'c_sw', x: -38, z: 66, speedLimitMs: 10.5, n: ['c_s_mid', 'c_plaza', 'c_w_s'] },
    { id: 'c_se', x: 38, z: 66, speedLimitMs: 10.5, n: ['c_s_mid', 'c_plaza', 'c_e_s'] },
    { id: 'c_w_s', x: -42, z: 42, speedLimitMs: 13.0, n: ['c_sw', 'c_w_mid'] },
    { id: 'c_w_mid', x: -42, z: 10, speedLimitMs: 14.0, n: ['c_w_s', 'c_w_conn'] },
    { id: 'c_w_conn', x: -42, z: -20, speedLimitMs: 12.5, n: ['c_w_mid', 'c_conn_mid', 'c_nw_hostel'] },
    { id: 'c_nw_hostel', x: -42, z: -34, speedLimitMs: 11.5, n: ['c_w_conn', 'c_nw', 'c_gh_front'] },
    { id: 'c_gh_front', x: -50.5, z: -34, speedLimitMs: 7.5, n: ['c_nw_hostel'] },
    { id: 'c_nw', x: -40, z: -61, speedLimitMs: 10.5, n: ['c_nw_hostel', 'c_n_mid'] },
    { id: 'c_e_s', x: 42, z: 42, speedLimitMs: 13.0, n: ['c_se', 'c_e_mid'] },
    { id: 'c_e_mid', x: 42, z: 10, speedLimitMs: 14.0, n: ['c_e_s', 'c_e_conn'] },
    { id: 'c_e_conn', x: 42, z: -20, speedLimitMs: 12.5, n: ['c_e_mid', 'c_conn_mid', 'c_ne'] },
    { id: 'c_ne', x: 40, z: -61, speedLimitMs: 10.5, n: ['c_e_conn', 'c_n_mid'] },
    { id: 'c_n_mid', x: 0, z: -64, speedLimitMs: 14.0, n: ['c_nw', 'c_ne'] },
    { id: 'c_conn_mid', x: 0, z: -20, speedLimitMs: 11.5, n: ['c_w_conn', 'c_e_conn'] },

    // Main Gate & Approach Road
    { id: 'g_gate', x: 0, z: 76, speedLimitMs: 12.5, n: ['c_s_mid', 'g_approach'] },
    { id: 'g_approach', x: 0, z: 116, speedLimitMs: 16.5, n: ['g_gate', 'g_hub', 'ext_hwy_0'] },
    { id: 'g_hub', x: 14, z: 126, speedLimitMs: 13.5, n: ['g_approach', 'ext_hwy_0'] },

    // External Countryside Network (denser corner & straight nodes for smooth turns)
    { id: 'ext_hwy_0', x: 0, z: 144, speedLimitMs: 20.0, n: ['g_approach', 'g_hub', 'ext_hwy_w0', 'ext_hwy_e0'] },
    { id: 'ext_hwy_w0', x: -80, z: 144, speedLimitMs: 23.0, n: ['ext_hwy_0', 'ext_hwy_w1'] },
    { id: 'ext_hwy_w1', x: -160, z: 144, speedLimitMs: 24.0, n: ['ext_hwy_w0', 'ext_dhaba'] },
    { id: 'ext_dhaba', x: -245, z: 140, speedLimitMs: 20.0, n: ['ext_hwy_w1', 'ext_hwy_w2'] },
    { id: 'ext_hwy_w2', x: -310, z: 144, speedLimitMs: 16.5, n: ['ext_dhaba', 'ext_west_sw'] },
    { id: 'ext_west_sw', x: -355, z: 105, speedLimitMs: 18.0, n: ['ext_hwy_w2', 'ext_west_mid'] },
    { id: 'ext_west_mid', x: -360, z: -10, speedLimitMs: 22.0, n: ['ext_west_sw', 'ext_west_nw'] },
    { id: 'ext_west_nw', x: -335, z: -120, speedLimitMs: 17.5, n: ['ext_west_mid', 'ext_ridge_w'] },
    { id: 'ext_ridge_w', x: -210, z: -185, speedLimitMs: 20.0, n: ['ext_west_nw', 'ext_ridge_0'] },
    { id: 'ext_ridge_0', x: 0, z: -195, speedLimitMs: 23.0, n: ['ext_ridge_w', 'ext_ridge_e'] },
    { id: 'ext_ridge_e', x: 225, z: -175, speedLimitMs: 17.5, n: ['ext_ridge_0', 'ext_village_n', 'ext_east_ne'] },
    { id: 'ext_hwy_e0', x: 90, z: 144, speedLimitMs: 22.0, n: ['ext_hwy_0', 'ext_hwy_e1'] },
    { id: 'ext_hwy_e1', x: 180, z: 144, speedLimitMs: 20.0, n: ['ext_hwy_e0', 'ext_village_s', 'ext_east_se'] },
    { id: 'ext_village_s', x: 185, z: 60, speedLimitMs: 18.5, n: ['ext_hwy_e1', 'ext_village_n', 'ext_kiln_road'] },
    { id: 'ext_village_n', x: 185, z: -45, speedLimitMs: 18.5, n: ['ext_village_s', 'ext_ridge_e'] },
    { id: 'ext_east_se', x: 325, z: 140, speedLimitMs: 16.5, n: ['ext_hwy_e1', 'ext_east_s'] },
    { id: 'ext_east_s', x: 350, z: 45, speedLimitMs: 19.0, n: ['ext_east_se', 'ext_kiln_road', 'ext_east_mid'] },
    { id: 'ext_east_mid', x: 345, z: -10, speedLimitMs: 19.0, n: ['ext_east_s', 'ext_east_ne'] },
    { id: 'ext_east_ne', x: 335, z: -85, speedLimitMs: 17.0, n: ['ext_east_mid', 'ext_ridge_e'] },
    { id: 'ext_kiln_road', x: 282, z: 32, speedLimitMs: 13.0, n: ['ext_village_s', 'ext_east_s'] },
  ];

  const graph: Record<string, RoadGraphNode> = {};
  for (const item of list) {
    graph[item.id] = {
      id: item.id,
      x: item.x,
      z: item.z,
      speedLimitMs: item.speedLimitMs,
      neighbors: [...item.n],
    };
  }
  for (const node of Object.values(graph)) {
    for (const nbId of node.neighbors) {
      const nb = graph[nbId];
      if (nb && !nb.neighbors.includes(node.id)) {
        nb.neighbors.push(node.id);
      }
    }
  }
  return graph;
})();

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function findNearestRoadNode(x: number, z: number): string | null {
  let bestId: string | null = null;
  let bestD2 = Infinity;
  for (const node of Object.values(COMPANION_ROAD_GRAPH)) {
    const dx = node.x - x;
    const dz = node.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestId = node.id;
    }
  }
  return bestId;
}

export interface CompanionRoadWaypoint {
  x: number;
  z: number;
  speedLimitMs: number;
}

/**
 * Live rolling breadcrumb trail of Saleem's driven path so Sana's separate motorcycle
 * follows exact turns and curves smoothly rather than cutting corners or falling behind.
 */
const convoyTrail: Array<{ x: number; z: number; speedLimitMs: number }> = [];
const MAX_CONVOY_TRAIL = 36;

export function clearConvoyBreadcrumbs(): void {
  convoyTrail.length = 0;
}

export function recordConvoyBreadcrumb(x: number, z: number, speedMs: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  const last = convoyTrail[convoyTrail.length - 1];
  if (last && Math.hypot(x - last.x, z - last.z) < 5.5) return;
  convoyTrail.push({
    x,
    z,
    speedLimitMs: Math.max(9.0, Math.min(28.0, Math.abs(speedMs) + 4.5)),
  });
  if (convoyTrail.length > MAX_CONVOY_TRAIL) {
    convoyTrail.shift();
  }
}

/**
 * Plans a collision-safe road route from Sana's motorcycle to a follow target behind Saleem,
 * preferring Saleem's live curved breadcrumb trail when reachable and clean road A* otherwise.
 */
export function findCompanionRoadPath(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number
): CompanionRoadWaypoint[] {
  const directDist = Math.hypot(goalX - startX, goalZ - startZ);
  if (directDist <= 42 && isSegmentWalkableForCompanion(startX, startZ, goalX, goalZ, 0.7)) {
    return [{ x: goalX, z: goalZ, speedLimitMs: 22.0 }];
  }

  // Try following Saleem's exact curved breadcrumb trail from the furthest visible breadcrumb forward
  if (convoyTrail.length > 0 && directDist <= 140) {
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < convoyTrail.length; i++) {
      const pt = convoyTrail[i];
      const d = Math.hypot(pt.x - startX, pt.z - startZ);
      const dGoal = Math.hypot(goalX - pt.x, goalZ - pt.z);
      if (d <= 44 && dGoal < directDist && isSegmentWalkableForCompanion(startX, startZ, pt.x, pt.z, 0.65)) {
        // Prefer furthest ahead along the trail toward Saleem
        const score = dGoal;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
    }
    if (bestIdx >= 0) {
      const sliced = convoyTrail.slice(bestIdx).map((p) => ({ ...p }));
      sliced.push({ x: goalX, z: goalZ, speedLimitMs: 18.0 });
      return sliced;
    }
  }

  const startId = findNearestRoadNode(startX, startZ);
  const goalId = findNearestRoadNode(goalX, goalZ);
  if (!startId || !goalId) {
    return [{ x: goalX, z: goalZ, speedLimitMs: 14.0 }];
  }

  if (startId === goalId) {
    const n = COMPANION_ROAD_GRAPH[goalId];
    const distN = Math.hypot(n.x - startX, n.z - startZ);
    const dGoal = Math.hypot(goalX - startX, goalZ - startZ);
    if (dGoal <= distN + 4 || distN < 10) {
      return [{ x: goalX, z: goalZ, speedLimitMs: 16.0 }];
    }
    return [
      { x: n.x, z: n.z, speedLimitMs: n.speedLimitMs },
      { x: goalX, z: goalZ, speedLimitMs: 16.0 },
    ];
  }

  const open = new Set<string>([startId]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startId, 0]]);
  const sNode = COMPANION_ROAD_GRAPH[startId];
  const gNode = COMPANION_ROAD_GRAPH[goalId];
  const fScore = new Map<string, number>([
    [startId, Math.hypot(gNode.x - sNode.x, gNode.z - sNode.z)],
  ]);

  let guard = 0;
  while (open.size > 0 && guard < 180) {
    guard += 1;
    let cur = '';
    let bestF = Infinity;
    open.forEach((id) => {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        cur = id;
      }
    });
    if (cur === goalId) {
      const pts: CompanionRoadWaypoint[] = [];
      let trace: string | undefined = cur;
      while (trace) {
        const rn = COMPANION_ROAD_GRAPH[trace];
        if (rn) pts.unshift({ x: rn.x, z: rn.z, speedLimitMs: rn.speedLimitMs });
        trace = cameFrom.get(trace);
      }
      // Drop starting road node if behind Sana relative to next node or within 12m so she never U-turns backward
      while (pts.length > 1) {
        const p0 = pts[0];
        const p1 = pts[1];
        const d0 = Math.hypot(p0.x - startX, p0.z - startZ);
        const dotFwd = (p0.x - startX) * (p1.x - p0.x) + (p0.z - startZ) * (p1.z - p0.z);
        if ((d0 < 12.0 || dotFwd < 0) && isSegmentWalkableForCompanion(startX, startZ, p1.x, p1.z, 0.7)) {
          pts.shift();
        } else {
          break;
        }
      }
      pts.push({ x: goalX, z: goalZ, speedLimitMs: 14.0 });
      return pts;
    }
    open.delete(cur);
    const curNode = COMPANION_ROAD_GRAPH[cur];
    if (!curNode) continue;
    for (const nbId of curNode.neighbors) {
      const nb = COMPANION_ROAD_GRAPH[nbId];
      if (!nb) continue;
      const g = (gScore.get(cur) ?? Infinity) + Math.hypot(nb.x - curNode.x, nb.z - curNode.z);
      if (g < (gScore.get(nbId) ?? Infinity)) {
        cameFrom.set(nbId, cur);
        gScore.set(nbId, g);
        fScore.set(nbId, g + Math.hypot(gNode.x - nb.x, gNode.z - nb.z));
        open.add(nbId);
      }
    }
  }

  return [{ x: goalX, z: goalZ, speedLimitMs: 14.0 }];
}

export interface CompanionVehicleControl {
  forward: boolean;
  backward: boolean;
  handbrake: boolean;
  steerInput: number; // -1 right, +1 left (matches stepVehicleDynamics)
  shouldParkAndDismount: boolean;
}

/**
 * Pure motorcycle convoy steering, corner-slowing, obstacle-avoidance,
 * safe follow-gap, and curb-parking controller fed directly into `stepVehicleDynamics`.
 */
export function computeCompanionVehicleControl(params: {
  vehX: number;
  vehZ: number;
  vehYaw: number;
  vehSpeedMs: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  playerSpeedMs: number;
  playerIsDriving: boolean;
  waypoints: readonly CompanionRoadWaypoint[];
  obstacles: ReadonlyArray<NpcObstacle>;
}): CompanionVehicleControl {
  const {
    vehX,
    vehZ,
    vehYaw,
    vehSpeedMs,
    playerX,
    playerZ,
    playerYaw,
    playerSpeedMs,
    playerIsDriving,
    waypoints,
    obstacles,
  } = params;

  const distToPlayer = Math.hypot(playerX - vehX, playerZ - vehZ);
  const playerStopped = Math.abs(playerSpeedMs) < 1.1;

  // If Saleem is on foot near Sana's parked convoy spot, come to a gentle stop & park
  if (!playerIsDriving && distToPlayer < 9.5 && Math.abs(vehSpeedMs) < 1.2) {
    return {
      forward: false,
      backward: false,
      handbrake: true,
      steerInput: 0,
      shouldParkAndDismount: true,
    };
  }

  const wp = waypoints[0] ?? { x: playerX, z: playerZ, speedLimitMs: 9.0 };
  const nextWp = waypoints[1] ?? wp;

  const dx = wp.x - vehX;
  const dz = wp.z - vehZ;
  const distWp = Math.hypot(dx, dz);

  const desiredYaw = distWp > 0.25 ? Math.atan2(dx, dz) : playerYaw;
  const yawErr = normalizeAngle(desiredYaw - vehYaw);

  const nextYaw = Math.atan2(nextWp.x - wp.x, nextWp.z - wp.z);
  const cornerSharpness = waypoints.length > 1 ? Math.abs(normalizeAngle(nextYaw - desiredYaw)) : 0;
  const approachingTurn = distWp < 18 && cornerSharpness > 0.28;
  const turnSpeedCap = approachingTurn ? Math.max(6.8, 15.0 - cornerSharpness * 6.5) : 30.0;

  // Dynamic catch-up speed behind Saleem so she closes long distances smoothly without staying far behind
  const desiredGap = playerIsDriving ? 11.5 : 5.2;
  const playerSpdAbs = Math.abs(playerSpeedMs);
  let targetSpeed = wp.speedLimitMs;
  if (playerIsDriving) {
    if (distToPlayer > 36) {
      targetSpeed = Math.max(wp.speedLimitMs, Math.min(30.0, playerSpdAbs * 1.4 + 8.0));
    } else if (distToPlayer > desiredGap + 6.0) {
      targetSpeed = Math.max(wp.speedLimitMs, Math.min(27.0, playerSpdAbs * 1.2 + 4.5));
    } else if (distToPlayer > desiredGap) {
      targetSpeed = Math.min(24.0, Math.max(6.5, playerSpdAbs * 1.08 + 1.5));
    }
  } else if (distToPlayer > 22) {
    targetSpeed = Math.min(18.0, Math.max(wp.speedLimitMs, 14.0));
  }

  if (approachingTurn) {
    targetSpeed = Math.min(targetSpeed, turnSpeedCap);
  }

  if (distToPlayer < desiredGap) {
    if (playerStopped || !playerIsDriving) {
      targetSpeed = 0;
    } else {
      targetSpeed = Math.max(0, Math.min(targetSpeed, playerSpdAbs * 0.88));
    }
  }

  // Sharp turn slowdown so motorcycle carves curves cleanly without drifting into walls
  if (Math.abs(yawErr) > 0.52) {
    targetSpeed = Math.min(targetSpeed, 7.2);
  }

  // Forward obstacle avoidance cone (traffic, pedestrians, parked vehicles, Saleem)
  const fwdX = Math.sin(vehYaw);
  const fwdZ = Math.cos(vehYaw);
  const rightX = Math.cos(vehYaw);
  const rightZ = -Math.sin(vehYaw);
  let steerOffset = 0;
  let stopForObstacle = false;

  for (let i = 0; i < obstacles.length; i++) {
    const ob = obstacles[i];
    const ox = ob.x - vehX;
    const oz = ob.z - vehZ;
    const fwdDist = ox * fwdX + oz * fwdZ;
    if (fwdDist < 0.2 || fwdDist > 16.0) continue;
    const sideDist = ox * rightX + oz * rightZ;
    const corridorHalf = ob.radius + 0.95;
    if (Math.abs(sideDist) < corridorHalf) {
      const safeStopDist = ob.kind === 'player' ? 4.8 : ob.radius + 3.6;
      if (fwdDist < safeStopDist) {
        stopForObstacle = true;
        targetSpeed = 0;
        break;
      }
      targetSpeed = Math.min(targetSpeed, Math.max(2.5, (fwdDist - safeStopDist) * 1.1));
      steerOffset += sideDist >= 0 ? -0.45 : 0.45;
    }
  }

  // Solid building look-ahead guard 5.5m & 9.5m ahead -> slow down and steer around corner
  if (!isSegmentWalkableForCompanion(vehX, vehZ, vehX + fwdX * 6.5, vehZ + fwdZ * 6.5, 0.75)) {
    targetSpeed = Math.min(targetSpeed, 4.0);
    const leftClear = isSegmentWalkableForCompanion(vehX, vehZ, vehX + (fwdX - rightX * 0.65) * 6.5, vehZ + (fwdZ - rightZ * 0.65) * 6.5, 0.65);
    const rightClear = isSegmentWalkableForCompanion(vehX, vehZ, vehX + (fwdX + rightX * 0.65) * 6.5, vehZ + (fwdZ + rightZ * 0.65) * 6.5, 0.65);
    if (leftClear && !rightClear) steerOffset += 0.65;
    else if (rightClear && !leftClear) steerOffset -= 0.65;
  }

  const rawSteer = Math.max(-1, Math.min(1, yawErr * 1.65 + steerOffset));
  const shouldParkAndDismount =
    distToPlayer <= 7.8 &&
    playerStopped &&
    Math.abs(vehSpeedMs) <= 0.95 &&
    !playerIsDriving;

  if (stopForObstacle || targetSpeed <= 0.15) {
    return {
      forward: false,
      backward: vehSpeedMs > 1.8,
      handbrake: vehSpeedMs <= 1.8,
      steerInput: rawSteer,
      shouldParkAndDismount,
    };
  }

  const forward = vehSpeedMs < targetSpeed - 0.3;
  const backward = vehSpeedMs > targetSpeed + 2.5;
  return {
    forward,
    backward,
    handbrake: false,
    steerInput: rawSteer,
    shouldParkAndDismount,
  };
}
