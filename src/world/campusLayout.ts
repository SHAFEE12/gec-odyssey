import { resolveExternalZone } from './externalRoadNetwork';

export interface ZoneDefinition {
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MapRect {
  id: string;
  label?: string;
  x: number;
  z: number;
  w: number;
  d: number;
  kind: 'academic' | 'hostel' | 'workshop' | 'gate' | 'courtyard' | 'playground';
}

export interface MapRoad {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface MapLandmark {
  id: string;
  name: string;
  shortLabel: string;
  x: number;
  z: number;
  color: string;
}

export const CAMPUS_BOUNDS = {
  minX: -104,
  maxX: 104,
  minZ: -96,
  maxZ: 74,
};

// Shared 2D footprints derived from the 3D campus layout for Minimap & Full Map
export const CAMPUS_BUILDINGS_2D: MapRect[] = [
  // Main Academic & Admin Block wings
  { id: 'admin_front_l', x: -22, z: 40, w: 32, d: 10, kind: 'academic', label: 'Academic & Admin Block' },
  { id: 'admin_front_r', x: 22, z: 40, w: 32, d: 10, kind: 'academic' },
  { id: 'admin_bridge', x: 0, z: 40, w: 12, d: 10, kind: 'academic' },
  { id: 'admin_w', x: -33, z: 15, w: 10, d: 40, kind: 'academic' },
  { id: 'admin_cw', x: -9, z: 15, w: 10, d: 40, kind: 'academic' },
  { id: 'admin_ce', x: 9, z: 15, w: 10, d: 40, kind: 'academic' },
  { id: 'admin_e', x: 33, z: 15, w: 10, d: 40, kind: 'academic' },
  { id: 'admin_rear_l', x: -22, z: -9, w: 32, d: 10, kind: 'academic' },
  { id: 'admin_rear_r', x: 22, z: -9, w: 32, d: 10, kind: 'academic' },
  // Courtyards
  { id: 'court_grass', x: -21, z: 15, w: 12, d: 34, kind: 'courtyard' },
  { id: 'court_badminton', x: 21, z: 15, w: 13.5, d: 36, kind: 'courtyard' },
  // Workshop & Solar Hall
  { id: 'workshop', x: 60, z: 28, w: 22, d: 16, kind: 'workshop', label: 'Workshop & Solar Hall' },
  // Boys Hostels
  { id: 'boys_hostel_1_l', x: 55, z: -24, w: 8, d: 28, kind: 'hostel', label: 'Boys Hostel 1' },
  { id: 'boys_hostel_1_r', x: 75, z: -24, w: 8, d: 28, kind: 'hostel' },
  { id: 'boys_hostel_1_b', x: 65, z: -35, w: 14, d: 6, kind: 'hostel' },
  { id: 'boys_hostel_2_l', x: 55, z: -58, w: 8, d: 24, kind: 'hostel', label: 'Boys Hostel 2' },
  { id: 'boys_hostel_2_r', x: 75, z: -58, w: 8, d: 24, kind: 'hostel' },
  { id: 'boys_hostel_2_b', x: 65, z: -67, w: 14, d: 6, kind: 'hostel' },
  // Girls Hostel Tower
  { id: 'girls_hostel', x: -64, z: -34, w: 18, d: 18, kind: 'hostel', label: 'Girls Hostel' },
  // North Academic Annex & Faculty Quarters
  { id: 'north_annex', x: -14, z: -78, w: 30, d: 14, kind: 'academic', label: 'North Annex' },
  { id: 'faculty_qtr', x: 22, z: -78, w: 16, d: 14, kind: 'hostel', label: 'Faculty Quarters' },
  // Playground
  { id: 'playground', x: -70, z: 22, w: 44, d: 62, kind: 'playground', label: 'Playground' },
];

export const CAMPUS_ROADS_2D: MapRoad[] = [
  { x: 0, z: 58, w: 76, d: 26 },
  { x: 0, z: 108, w: 10, d: 72 },
  { x: 0, z: 68, w: 94, d: 7 },
  { x: 42, z: 2, w: 7, d: 134 },
  { x: -42, z: 2, w: 7, d: 134 },
  { x: 0, z: -64, w: 94, d: 7 },
  { x: 0, z: -20, w: 84, d: 6 },
];

export const CAMPUS_POND_2D = {
  x: -14,
  z: -43,
  radius: 16.5,
};

export const CAMPUS_LANDMARKS: MapLandmark[] = [
  { id: 'gate', name: 'Main Entrance Gate', shortLabel: 'GATE', x: 0, z: 74, color: '#f59e0b' },
  { id: 'admin', name: 'Administrative Block', shortLabel: 'ADMIN', x: 0, z: 48, color: '#ef4444' },
  { id: 'badminton', name: 'Badminton Courtyard', shortLabel: 'COURTS', x: 21, z: 15, color: '#10b981' },
  { id: 'workshop', name: 'Workshop & Solar Hall', shortLabel: 'WORKSHOP', x: 60, z: 28, color: '#3b82f6' },
  { id: 'pond', name: 'Campus Pond & Ghat', shortLabel: 'POND', x: -14, z: -43, color: '#06b6d4' },
  { id: 'playground', name: 'Sports Playground', shortLabel: 'FIELD', x: -70, z: 22, color: '#84cc16' },
  { id: 'boys_hostel', name: 'Boys Hostel Complex', shortLabel: 'BH', x: 65, z: -40, color: '#a855f7' },
  { id: 'girls_hostel', name: 'Girls Hostel Tower', shortLabel: 'GH', x: -64, z: -34, color: '#ec4899' },
];

export const CAMPUS_ZONES: ZoneDefinition[] = [
  { name: 'Main Entrance Gate', minX: -18, maxX: 18, minZ: 62, maxZ: 85 },
  { name: 'Administrative Plaza', minX: -38, maxX: 38, minZ: 45, maxZ: 62 },
  { name: 'Main Academic & Admin Block', minX: -38, maxX: 38, minZ: -14, maxZ: 45 },
  { name: 'Workshop & Solar Hall', minX: 44, maxX: 76, minZ: 14, maxZ: 44 },
  { name: 'Boys Hostel Complex', minX: 42, maxX: 88, minZ: -76, maxZ: 6 },
  { name: 'Campus Pond & Ghat', minX: -34, maxX: 8, minZ: -60, maxZ: -26 },
  { name: 'Girls Hostel Tower', minX: -82, maxX: -44, minZ: -52, maxZ: -14 },
  { name: 'North Academic Annex', minX: -36, maxX: 36, minZ: -92, maxZ: -62 },
  { name: 'Campus Playground', minX: -96, maxX: -44, minZ: -10, maxZ: 56 },
];

export function resolveCampusZone(x: number, z: number): string {
  for (const zone of CAMPUS_ZONES) {
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
      return zone.name;
    }
  }
  const external = resolveExternalZone(x, z);
  if (external) return external;
  return 'Campus Grounds';
}

export const LEAFY_TREE_POSITIONS: [number, number, number][] = [
  [-52, 0, 70],
  [-48.5, 0, 62],
  [52, 0, 70],
  [47.8, 0, 62],
  [-48.5, 0, 46],
  [47.8, 0, 48],
  [78, 0, 42],
  [82, 0, 18],
  [47.8, 0, 8],
  [86, 0, -10],
  [86, 0, -38],
  [86, 0, -64],
  [-34, 0, -28],
  [8, 0, -28],
  [12, 0, -48],
  [-36, 0, -52],
  [-48.5, 0, -68],
  [8, 0, -70],
  [-48.5, 0, 22],
  [-48.5, 0, 0],
  [-94, 0, 46],
  [-94, 0, 12],
  [-94, 0, -22],
  [-90, 0, -58],
  [-21, 0, 18],
  [-21, 0, 28],
];

export const PALM_TREE_POSITIONS: [number, number, number][] = [
  [24, 0, 86],
  [38, 0, 92],
  [54, 0, 82],
  [-42, 0, 90],
  [-74, 0, 84],
  [112, 0, 30],
  [118, 0, -20],
  [110, 0, -70],
  [-116, 0, 20],
  [-120, 0, -35],
  [-112, 0, -82],
  [40, 0, -112],
  [-20, 0, -116],
  [-75, 0, -110],
];

export const STREETLIGHT_POSITIONS: { pos: [number, number, number]; rotY: number }[] = [
  { pos: [-7, 0, 66], rotY: Math.PI / 2 },
  { pos: [7, 0, 66], rotY: -Math.PI / 2 },
  { pos: [-26, 0, 56], rotY: 0 },
  { pos: [26, 0, 56], rotY: 0 },
  { pos: [-42, 0, 40], rotY: Math.PI / 2 },
  { pos: [-42, 0, 12], rotY: Math.PI / 2 },
  { pos: [-42, 0, -16], rotY: Math.PI / 2 },
  { pos: [42, 0, 40], rotY: -Math.PI / 2 },
  { pos: [42, 0, 12], rotY: -Math.PI / 2 },
  { pos: [42, 0, -16], rotY: -Math.PI / 2 },
  { pos: [42, 0, -44], rotY: -Math.PI / 2 },
  { pos: [-16, 0, -22], rotY: Math.PI },
  { pos: [16, 0, -22], rotY: Math.PI },
  { pos: [-16, 0, -64], rotY: 0 },
  { pos: [16, 0, -64], rotY: 0 },
];

export const BENCH_POSITIONS: { pos: [number, number, number]; rotY: number }[] = [
  { pos: [-18, 0, 52], rotY: 0 },
  { pos: [18, 0, 52], rotY: 0 },
  { pos: [-25, 0, 14], rotY: Math.PI / 2 },
  { pos: [-17, 0, 14], rotY: -Math.PI / 2 },
  { pos: [16, 0, 20], rotY: Math.PI / 2 },
  { pos: [-22, 0, -26.5], rotY: -0.35 },
  { pos: [0, 0, -26], rotY: 0 },
  { pos: [-46, 0, 30], rotY: -Math.PI / 2 },
  { pos: [-46, 0, 6], rotY: -Math.PI / 2 },
];
