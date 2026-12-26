export type InteriorBuildingId = 'admin_block' | 'boys_hostel_1' | 'library' | 'canteen';

export interface InteriorRoom2D {
  id: string;
  buildingId: InteriorBuildingId;
  floor: 0 | 1;
  name: string;
  shortLabel: string;
  x: number;
  z: number;
  w: number;
  d: number;
  kind: 'reception' | 'office' | 'classroom' | 'lab' | 'corridor' | 'stair' | 'hostel' | 'library' | 'canteen';
}

export interface InteriorPortal2D {
  id: string;
  buildingId: InteriorBuildingId;
  floor: 0 | 1;
  label: string;
  x: number;
  z: number;
  kind: 'entrance' | 'exit' | 'stair';
}

export interface InteriorBuildingSpec {
  id: InteriorBuildingId;
  name: string;
  isProvisional: boolean;
  center: [number, number];
  halfSize: [number, number]; // [halfW, halfD] for inside detection
  maxY: number;
  activationRadius: number;
  hasFirstFloor: boolean;
}

export interface SittingState {
  seatId: string;
  label: string;
  seatPos: [number, number, number];
  yaw: number;
  returnPos: [number, number, number];
}

export interface DoorStateRecord {
  [doorId: string]: boolean; // true = open
}
