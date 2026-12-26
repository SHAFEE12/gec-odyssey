import {
  InteriorBuildingSpec,
  InteriorPortal2D,
  InteriorRoom2D,
} from './interiorTypes';

// Floor height constants for the G+1 Administrative Block
export const FLOOR_HEIGHT = 4.2;
export const SLAB_THICKNESS = 0.24;
export const WALL_HEIGHT = FLOOR_HEIGHT - SLAB_THICKNESS; // 3.96m clear interior height

export const INTERIOR_BUILDINGS: InteriorBuildingSpec[] = [
  {
    id: 'admin_block',
    name: 'Administrative & Academic Block',
    isProvisional: true,
    center: [0, 40],
    halfSize: [38.2, 5.2],
    maxY: 8.6,
    activationRadius: 24,
    hasFirstFloor: true,
  },
  {
    id: 'boys_hostel_1',
    name: 'Boys Hostel 1 (Room G-101)',
    isProvisional: true,
    center: [55, -16],
    halfSize: [4.2, 6.2],
    maxY: 4.5,
    activationRadius: 28,
    hasFirstFloor: false,
  },
  {
    id: 'library',
    name: 'Campus Library (North Annex)',
    isProvisional: true,
    center: [-14, -78],
    halfSize: [15.2, 7.2],
    maxY: 4.5,
    activationRadius: 32,
    hasFirstFloor: false,
  },
  {
    id: 'canteen',
    name: 'Campus Canteen (Workshop Annex)',
    isProvisional: true,
    center: [55.5, 28],
    halfSize: [6.8, 8.2],
    maxY: 4.5,
    activationRadius: 30,
    hasFirstFloor: false,
  },
];

// Synchronized 2D room blueprints for Minimap & Full Campus Map
export const INTERIOR_ROOMS_2D: InteriorRoom2D[] = [
  // ---- Admin Block: Ground Floor (floor 0) ----
  { id: 'admin_reception', buildingId: 'admin_block', floor: 0, name: 'Reception Atrium', shortLabel: 'RECEPTION', x: 0, z: 40, w: 12, d: 9.2, kind: 'reception' },
  { id: 'admin_corridor_gw', buildingId: 'admin_block', floor: 0, name: 'West Ground Corridor', shortLabel: 'CORRIDOR', x: -21.5, z: 37.0, w: 31, d: 3.2, kind: 'corridor' },
  { id: 'admin_corridor_ge', buildingId: 'admin_block', floor: 0, name: 'East Ground Corridor', shortLabel: 'CORRIDOR', x: 21.5, z: 37.0, w: 31, d: 3.2, kind: 'corridor' },
  { id: 'admin_office', buildingId: 'admin_block', floor: 0, name: 'Administrative Office', shortLabel: 'OFFICE', x: -11.5, z: 41.6, w: 10.6, d: 5.6, kind: 'office' },
  { id: 'classroom_101', buildingId: 'admin_block', floor: 0, name: 'Classroom 101', shortLabel: 'CR-101', x: -21.5, z: 41.6, w: 9.4, d: 5.6, kind: 'classroom' },
  { id: 'stair_w_g', buildingId: 'admin_block', floor: 0, name: 'West Staircase', shortLabel: 'STAIRS', x: -32, z: 42.3, w: 10.6, d: 4.2, kind: 'stair' },
  { id: 'lab_g02', buildingId: 'admin_block', floor: 0, name: 'Computer Lab G-02', shortLabel: 'LAB G-02', x: 13.5, z: 41.6, w: 14.6, d: 5.6, kind: 'lab' },
  { id: 'seminar_g03', buildingId: 'admin_block', floor: 0, name: 'Seminar Room G-03', shortLabel: 'SEMINAR', x: 23.6, z: 41.6, w: 5.6, d: 5.6, kind: 'classroom' },
  { id: 'stair_e_g', buildingId: 'admin_block', floor: 0, name: 'East Staircase', shortLabel: 'STAIRS', x: 32, z: 42.3, w: 10.6, d: 4.2, kind: 'stair' },

  // ---- Admin Block: First Floor (floor 1) ----
  { id: 'admin_lobby_1f', buildingId: 'admin_block', floor: 1, name: '1F Central Lobby', shortLabel: 'LOBBY', x: 0, z: 40, w: 12, d: 9.2, kind: 'reception' },
  { id: 'admin_corridor_1w', buildingId: 'admin_block', floor: 1, name: 'West 1F Corridor', shortLabel: 'CORRIDOR', x: -21.5, z: 37.0, w: 31, d: 3.2, kind: 'corridor' },
  { id: 'admin_corridor_1e', buildingId: 'admin_block', floor: 1, name: 'East 1F Corridor', shortLabel: 'CORRIDOR', x: 21.5, z: 37.0, w: 31, d: 3.2, kind: 'corridor' },
  { id: 'classroom_201', buildingId: 'admin_block', floor: 1, name: 'Classroom 201', shortLabel: 'CR-201', x: -16.2, z: 41.6, w: 19.6, d: 5.6, kind: 'classroom' },
  { id: 'stair_w_1f', buildingId: 'admin_block', floor: 1, name: 'West Stairwell', shortLabel: 'STAIRS', x: -32, z: 42.3, w: 10.6, d: 4.2, kind: 'stair' },
  { id: 'lab_202', buildingId: 'admin_block', floor: 1, name: 'Computer Lab 202', shortLabel: 'LAB 202', x: 16.2, z: 41.6, w: 19.6, d: 5.6, kind: 'lab' },
  { id: 'stair_e_1f', buildingId: 'admin_block', floor: 1, name: 'East Stairwell', shortLabel: 'STAIRS', x: 32, z: 42.3, w: 10.6, d: 4.2, kind: 'stair' },

  // ---- Boys Hostel 1 (west front room) ----
  { id: 'hostel_g101', buildingId: 'boys_hostel_1', floor: 0, name: 'Hostel Room G-101', shortLabel: 'HOSTEL RM', x: 55, z: -16, w: 7.4, d: 11.4, kind: 'hostel' },

  // ---- Campus Library (North Annex) ----
  { id: 'library_main', buildingId: 'library', floor: 0, name: 'Central Library Hall', shortLabel: 'LIBRARY', x: -14, z: -78, w: 29.2, d: 13.2, kind: 'library' },

  // ---- Campus Canteen (West bay of Workshop Hall) ----
  { id: 'canteen_main', buildingId: 'canteen', floor: 0, name: 'Campus Canteen', shortLabel: 'CANTEEN', x: 55.5, z: 28, w: 12.6, d: 15.2, kind: 'canteen' },
];

export const INTERIOR_PORTALS_2D: InteriorPortal2D[] = [
  { id: 'p_admin_main', buildingId: 'admin_block', floor: 0, label: 'Main Entrance', x: 0, z: 44.6, kind: 'entrance' },
  { id: 'p_admin_rear', buildingId: 'admin_block', floor: 0, label: 'Courtyard Exit', x: 0, z: 35.4, kind: 'exit' },
  { id: 'p_admin_stair_w0', buildingId: 'admin_block', floor: 0, label: 'Stairs to 1F', x: -27, z: 42.3, kind: 'stair' },
  { id: 'p_admin_stair_e0', buildingId: 'admin_block', floor: 0, label: 'Stairs to 1F', x: 27, z: 42.3, kind: 'stair' },
  { id: 'p_admin_stair_w1', buildingId: 'admin_block', floor: 1, label: 'Stairs to GF', x: -35.5, z: 37.5, kind: 'stair' },
  { id: 'p_admin_stair_e1', buildingId: 'admin_block', floor: 1, label: 'Stairs to GF', x: 35.5, z: 37.5, kind: 'stair' },
  { id: 'p_hostel_in', buildingId: 'boys_hostel_1', floor: 0, label: 'Hostel Entrance', x: 51.2, z: -16, kind: 'entrance' },
  { id: 'p_library_in', buildingId: 'library', floor: 0, label: 'Library Entrance', x: -14, z: -71.2, kind: 'entrance' },
  { id: 'p_canteen_in', buildingId: 'canteen', floor: 0, label: 'Canteen Entrance', x: 49.2, z: 28, kind: 'entrance' },
];

export function resolvePlayerInterior(
  x: number,
  y: number,
  z: number
): {
  building: InteriorBuildingSpec | null;
  floor: 0 | 1;
  room: InteriorRoom2D | null;
} {
  for (const b of INTERIOR_BUILDINGS) {
    if (
      Math.abs(x - b.center[0]) <= b.halfSize[0] &&
      Math.abs(z - b.center[1]) <= b.halfSize[1] &&
      y >= -0.5 &&
      y <= b.maxY
    ) {
      const floor: 0 | 1 = b.hasFirstFloor && y >= FLOOR_HEIGHT - 0.8 ? 1 : 0;
      const room =
        INTERIOR_ROOMS_2D.find(
          (r) =>
            r.buildingId === b.id &&
            r.floor === floor &&
            Math.abs(x - r.x) <= r.w / 2 &&
            Math.abs(z - r.z) <= r.d / 2
        ) ?? null;
      return { building: b, floor, room };
    }
  }
  return { building: null, floor: 0, room: null };
}
