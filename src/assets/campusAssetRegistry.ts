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
    name: 'GEC-Rider 150 Motorcycle',
    category: 'prop',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [0, 0, 0] },
    notes: 'Procedural arcade motorcycle. Replace with optimized GLB keeping wheel radius ~0.33m.',
  },
  'vehicle.bicycle.gec_cycle': {
    id: 'vehicle.bicycle.gec_cycle',
    name: 'GEC-Cycle Campus Bicycle',
    category: 'prop',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [0, 0, 0] },
    notes: 'Procedural campus bicycle. Replace with optimized GLB keeping wheel radius ~0.34m.',
  },
  'vehicle.car.gec_hatch': {
    id: 'vehicle.car.gec_hatch',
    name: 'GEC-Hatch Compact Car',
    category: 'prop',
    status: 'provisional',
    modelUrl: undefined,
    transform: { position: [0, 0, 0] },
    notes: 'Procedural compact hatchback. Replace with optimized GLB keeping wheelbase ~2.6m.',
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
    modelUrl: undefined,
    transform: { position: [0, 0, 0] },
    notes: 'Articulated stylized procedural rig; replace with rigged GLB keeping ~1.7m height.',
  },
};

export function getCampusAsset(id: string): CampusAssetEntry | undefined {
  return CAMPUS_ASSET_REGISTRY[id];
}

export function listAssetsByStatus(status: AssetVerificationStatus): CampusAssetEntry[] {
  return Object.values(CAMPUS_ASSET_REGISTRY).filter((entry) => entry.status === status);
}
