export type AssetVerificationStatus = 'provisional' | 'photo_verified';

export interface ColliderOverride {
  kind: 'box';
  position: [number, number, number];
  args: [number, number, number]; // half-extents [hx, hy, hz]
  rotation?: [number, number, number];
}

export interface InteractionAnchor {
  id: string;
  position: [number, number, number];
  radius: number;
  label: string;
}

export interface CampusAssetEntry {
  /** Stable unique identifier used across world, physics, maps, and future GLBs */
  id: string;
  name: string;
  category: 'building' | 'classroom' | 'door' | 'furniture' | 'prop';
  /** 'provisional' = procedural approximation; 'photo_verified' = modeled from college photos/measurements */
  status: AssetVerificationStatus;
  /** Optional path under /public/models/... e.g. '/models/admin_block.glb' */
  modelUrl?: string;
  /** Optional runtime-optimized LOD0 GLB path (preserves original unmodified modelUrl) */
  optimizedUrl?: string;
  transform: {
    position: [number, number, number];
    rotation?: [number, number, number];
    scale?: [number, number, number];
  };
  /** Optional independent collider definitions decoupled from visual GLB meshes */
  colliders?: ColliderOverride[];
  /** Optional interaction anchor points decoupled from visual GLB meshes */
  interactionAnchors?: InteractionAnchor[];
  notes?: string;
}

/**
 * Central asset registry for replacing individual provisional procedural
 * buildings, rooms, doors, or furniture with photograph-based GLB/GLTF models
 * without changing physics, gameplay logic, minimap, or camera systems.
 */
export const CAMPUS_ASSET_REGISTRY: Record<string, CampusAssetEntry> = {
  'building.main_entrance_gate': {
    id: 'building.main_entrance_gate',
    name: 'Main Entrance Gate & Guard Cabin',
    category: 'building',
    status: 'photo_verified',
    modelUrl: undefined,
    transform: { position: [0, 0, 74] },
    notes: 'Exterior proportions guided by aerial campus photo; replace with GLB when measured.',
  },
  'building.admin_block': {
    id: 'building.admin_block',
    name: 'Administrative & Academic Block (Front Wing G+1)',
    category: 'building',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [0, 0, 40] },
    notes:
      'Exterior facade guided by photos 4/5/8/9; interior rooms, corridors, and staircases are provisional approximations.',
  },
  'room.admin.classroom_101': {
    id: 'room.admin.classroom_101',
    name: 'Classroom 101 (Ground Floor)',
    category: 'classroom',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [-21.5, 0, 41.6] },
    interactionAnchors: [
      { id: 'cr101_whiteboard', position: [-21.5, 1.4, 43.8], radius: 2.6, label: 'Whiteboard' },
      { id: 'sit_cr101', position: [-21.5, 0.9, 41.2], radius: 2.2, label: 'Student Desk' },
    ],
  },
  'room.admin.classroom_201': {
    id: 'room.admin.classroom_201',
    name: 'Classroom 201 (First Floor)',
    category: 'classroom',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [-16.2, 4.2, 41.6] },
  },
  'room.admin.lab_g02': {
    id: 'room.admin.lab_g02',
    name: 'Computer Lab G-02',
    category: 'classroom',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [13.5, 0, 41.6] },
  },
  'room.admin.lab_202': {
    id: 'room.admin.lab_202',
    name: 'Computer Lab 202',
    category: 'classroom',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [16.2, 4.2, 41.6] },
  },
  'building.boys_hostel_1': {
    id: 'building.boys_hostel_1',
    name: 'Boys Hostel 1 (Room G-101)',
    category: 'building',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [55, 0, -16] },
  },
  'building.campus_library': {
    id: 'building.campus_library',
    name: 'Campus Library (North Academic Annex)',
    category: 'building',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [-14, 0, -78] },
  },
  'building.campus_canteen': {
    id: 'building.campus_canteen',
    name: 'Campus Canteen (Workshop & Solar Hall Annex)',
    category: 'building',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [55.5, 0, 28] },
  },
  'door.admin_main': {
    id: 'door.admin_main',
    name: 'Administrative Block Main Entrance Doors',
    category: 'door',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [0, 0, 44.6] },
  },
  'furniture.workstation_pc': {
    id: 'furniture.workstation_pc',
    name: 'Computer Lab Dual-Monitor Workstation',
    category: 'furniture',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [0, 0, 0] },
  },
  'vehicle.motorcycle.gec_rider': {
    id: 'vehicle.motorcycle.gec_rider',
    name: 'Ducati XDiavel S (GEC-Rider)',
    category: 'prop',
    status: 'provisional',
    modelUrl: '/assets/models/ducati_xdiavel_s.glb',
    optimizedUrl: '/assets/models/opt/ducati_xdiavel_s.glb',
    transform: { position: [0, 0, 0], scale: [0.94, 0.94, 0.94] },
    notes: 'Original unmodified Ducati XDiavel S GLB (rigged front steer + wheel rotation bones), calibrated to real 1.52m wheelbase & 0.75m seat height.',
  },
  'vehicle.motorcycle.sports_bike': {
    id: 'vehicle.motorcycle.sports_bike',
    name: 'Sports Bike',
    category: 'prop',
    status: 'provisional',
    modelUrl: '/assets/models/sports_bike.glb',
    optimizedUrl: '/assets/models/lod/sports_bike.glb',
    transform: { position: [0, 0, 0], scale: [0.96, 0.96, 0.96] },
    notes: 'Original unmodified Sports Bike GLB calibrated to real sportbike proportions.',
  },
  'vehicle.bicycle.gec_cycle': {
    id: 'vehicle.bicycle.gec_cycle',
    name: 'Huffy Del Lusso Cruiser Bicycle',
    category: 'prop',
    status: 'provisional',
    modelUrl: '/assets/models/huffy_del_lusso.glb',
    optimizedUrl: '/assets/models/opt/huffy_del_lusso.glb',
    transform: { position: [0, 0.007, 0], scale: [0.0102, 0.0102, 0.0102] },
    notes: 'Original unmodified Huffy Del Lusso GLB (cm-scale 0.0102, 26-inch 0.68m wheel diameter).',
  },
  'vehicle.car.gec_hatch': {
    id: 'vehicle.car.gec_hatch',
    name: 'GEC-Hatch Sports Car',
    category: 'prop',
    status: 'provisional',
    modelUrl: '/assets/models/vehicles/sports_car.glb',
    optimizedUrl: '/assets/models/lod/sports_car.glb',
    transform: { position: [0, 0.152, 0], scale: [0.95, 0.95, 0.95] },
    notes: 'Original unmodified Khronos CarConcept.glb (CC-BY 4.0) calibrated for full cabin head clearance.',
  },
  'vehicle.car.camaro_z28': {
    id: 'vehicle.car.camaro_z28',
    name: '1979 Chevrolet Camaro Z28',
    category: 'prop',
    status: 'provisional',
    modelUrl: '/assets/models/1979_chevrolet_camaro_z28.glb',
    optimizedUrl: '/assets/models/lod/camaro_z28.glb',
    transform: { position: [0, 0.198, 0], scale: [0.95, 0.95, 0.95] },
    notes: 'Original unmodified 1979 Camaro Z28 GLB (named rim/tire nodes) calibrated to real muscle car dimensions.',
  },
  'vehicle.car.jeep_wrangler': {
    id: 'vehicle.car.jeep_wrangler',
    name: 'Jeep Wrangler Sport S',
    category: 'prop',
    status: 'provisional',
    modelUrl: '/assets/models/jeep_wrangler_sport_s_1941_2025.glb',
    optimizedUrl: '/assets/models/opt/jeep_wrangler.glb',
    transform: { position: [0, 0.021, 0], scale: [0.94, 0.94, 0.94] },
    notes: 'Original unmodified Jeep Wrangler Sport S GLB calibrated to real SUV proportions.',
  },
  'npc.humanoid.default': {
    id: 'npc.humanoid.default',
    name: 'Campus NPC Humanoid Base',
    category: 'prop',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [0, 0, 0] },
    notes: 'Lightweight procedural humanoid NPC used across students, faculty, guards, and staff.',
  },
  'sport.badminton.racket': {
    id: 'sport.badminton.racket',
    name: 'Badminton Racket',
    category: 'prop',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [0, 0, 0] },
  },
  'sport.badminton.shuttlecock': {
    id: 'sport.badminton.shuttlecock',
    name: 'Badminton Shuttlecock',
    category: 'prop',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [0, 0, 0] },
  },
  'character.player.default': {
    id: 'character.player.default',
    name: 'GEC Student Player Character Rig',
    category: 'prop',
    status: 'provisional',
    modelUrl: '/assets/models/model.glb',
    optimizedUrl: '/assets/models/opt/model.glb',
    transform: { position: [0, 0, 0], scale: [1.0, 1.0, 1.0] },
    notes: 'User-supplied Avaturn 54-bone rigged human GLB (20.1k tris) normalized to 1.85m equal human proportions.',
  },
};

export function getCampusAsset(id: string): CampusAssetEntry | undefined {
  return CAMPUS_ASSET_REGISTRY[id];
}

export function listAssetsByStatus(status: AssetVerificationStatus): CampusAssetEntry[] {
  return Object.values(CAMPUS_ASSET_REGISTRY).filter((entry) => entry.status === status);
}
