import { Waypoint } from './npcTypes';

/**
 * Synchronized campus pedestrian waypoint graph derived from campusLayout.ts
 * and interiorLayouts.ts. Covers gate, plaza, ring roads, Admin Block reception/corridors,
 * CR-101, Lab G-02, Admin Office, Library, Canteen, and Boys Hostel.
 */
export const CAMPUS_WAYPOINTS: Record<string, Waypoint> = {
  gate_center: { id: 'gate_center', x: 0, y: 0, z: 70, neighbors: ['gate_left', 'gate_right', 'plaza_center'] },
  gate_left: { id: 'gate_left', x: -9, y: 0, z: 68, neighbors: ['gate_center', 'plaza_west'] },
  gate_right: { id: 'gate_right', x: 9, y: 0, z: 68, neighbors: ['gate_center', 'plaza_east'] },

  plaza_center: { id: 'plaza_center', x: 0, y: 0, z: 54, neighbors: ['gate_center', 'plaza_west', 'plaza_east', 'admin_door_out'] },
  plaza_west: { id: 'plaza_west', x: -20, y: 0, z: 54, neighbors: ['gate_left', 'plaza_center', 'road_sw'] },
  plaza_east: { id: 'plaza_east', x: 20, y: 0, z: 54, neighbors: ['gate_right', 'plaza_center', 'road_se'] },

  road_sw: { id: 'road_sw', x: -42, y: 0, z: 54, neighbors: ['plaza_west', 'road_w_mid'] },
  road_w_mid: { id: 'road_w_mid', x: -42, y: 0, z: 10, neighbors: ['road_sw', 'road_nw'] },
  road_nw: { id: 'road_nw', x: -42, y: 0, z: -20, neighbors: ['road_w_mid', 'road_n_pond', 'road_n_corner_w'] },
  road_n_corner_w: { id: 'road_n_corner_w', x: -42, y: 0, z: -64, neighbors: ['road_nw', 'library_out'] },

  road_se: { id: 'road_se', x: 42, y: 0, z: 54, neighbors: ['plaza_east', 'canteen_road'] },
  canteen_road: { id: 'canteen_road', x: 42, y: 0, z: 28, neighbors: ['road_se', 'canteen_in', 'road_e_mid'] },
  road_e_mid: { id: 'road_e_mid', x: 42, y: 0, z: -16, neighbors: ['canteen_road', 'hostel_out', 'road_n_pond', 'road_ne'] },
  road_ne: { id: 'road_ne', x: 42, y: 0, z: -64, neighbors: ['road_e_mid', 'library_out'] },

  road_n_pond: { id: 'road_n_pond', x: 0, y: 0, z: -20, neighbors: ['road_nw', 'road_e_mid', 'admin_rear'] },
  admin_rear: { id: 'admin_rear', x: 0, y: 0, z: 33, neighbors: ['road_n_pond', 'admin_reception'] },

  // Admin Block (Ground Floor)
  admin_door_out: { id: 'admin_door_out', x: 0, y: 0, z: 46.5, neighbors: ['plaza_center', 'admin_reception'] },
  admin_reception: { id: 'admin_reception', x: 0, y: 0, z: 40.2, neighbors: ['admin_door_out', 'admin_rear', 'corridor_w1', 'corridor_e1'] },
  corridor_w1: { id: 'corridor_w1', x: -11.5, y: 0, z: 37.0, neighbors: ['admin_reception', 'admin_office_in', 'corridor_w2'] },
  corridor_w2: { id: 'corridor_w2', x: -20.5, y: 0, z: 37.0, neighbors: ['corridor_w1', 'cr101_in'] },
  admin_office_in: { id: 'admin_office_in', x: -11.5, y: 0, z: 41.2, neighbors: ['corridor_w1'] },
  cr101_in: { id: 'cr101_in', x: -21.5, y: 0, z: 41.2, neighbors: ['corridor_w2'] },

  corridor_e1: { id: 'corridor_e1', x: 11.5, y: 0, z: 37.0, neighbors: ['admin_reception', 'lab_g02_in'] },
  lab_g02_in: { id: 'lab_g02_in', x: 12.5, y: 0, z: 41.0, neighbors: ['corridor_e1'] },

  // Additional Buildings
  library_out: { id: 'library_out', x: -14, y: 0, z: -64, neighbors: ['road_n_corner_w', 'road_ne', 'library_in'] },
  library_in: { id: 'library_in', x: -14, y: 0, z: -76.5, neighbors: ['library_out'] },
  canteen_in: { id: 'canteen_in', x: 54.0, y: 0, z: 28, neighbors: ['canteen_road'] },
  hostel_out: { id: 'hostel_out', x: 48.0, y: 0, z: -16, neighbors: ['road_e_mid', 'hostel_in'] },
  hostel_in: { id: 'hostel_in', x: 54.5, y: 0, z: -16, neighbors: ['hostel_out'] },
};

/**
 * Lightweight A* shortest-path search over the campus waypoint graph.
 * Called ONLY when an NPC's schedule destination changes (never every frame).
 */
export function findPathAStar(startId: string, goalId: string): string[] {
  if (startId === goalId) return [startId];
  const start = CAMPUS_WAYPOINTS[startId];
  const goal = CAMPUS_WAYPOINTS[goalId];
  if (!start || !goal) return [];

  const open = new Set<string>([startId]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startId, 0]]);
  const fScore = new Map<string, number>([
    [startId, Math.hypot(goal.x - start.x, goal.z - start.z)],
  ]);

  let guard = 0;
  while (open.size > 0 && guard < 120) {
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
      const path: string[] = [current];
      let c = current;
      while (cameFrom.has(c)) {
        c = cameFrom.get(c)!;
        path.unshift(c);
      }
      return path;
    }

    open.delete(current);
    const curWp = CAMPUS_WAYPOINTS[current];
    if (!curWp) continue;

    for (const neighborId of curWp.neighbors) {
      const nb = CAMPUS_WAYPOINTS[neighborId];
      if (!nb) continue;
      const tentativeG =
        (gScore.get(current) ?? Infinity) +
        Math.hypot(nb.x - curWp.x, nb.z - curWp.z);
      if (tentativeG < (gScore.get(neighborId) ?? Infinity)) {
        cameFrom.set(neighborId, current);
        gScore.set(neighborId, tentativeG);
        fScore.set(
          neighborId,
          tentativeG + Math.hypot(goal.x - nb.x, goal.z - nb.z)
        );
        open.add(neighborId);
      }
    }
  }

  return [];
}
