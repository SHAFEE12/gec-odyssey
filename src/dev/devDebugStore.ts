import { create } from 'zustand';
import { COURT } from '../sports/badmintonEngine';
import { CAMPUS_RACES } from '../missions/missionData';

export interface DevSpawnLocation {
  id: string;
  label: string;
  position: [number, number, number];
}

export const DEV_SPAWN_LOCATIONS: DevSpawnLocation[] = [
  { id: 'gate', label: 'Main Entrance Gate', position: [0, 1.5, 68] },
  { id: 'reception', label: 'Admin Reception (GF)', position: [0, 1.5, 41.2] },
  { id: 'classroom_101', label: 'Classroom 101 (GF)', position: [-21.5, 1.5, 40.5] },
  { id: 'first_floor_landing', label: '1F West Staircase Landing', position: [-36.0, 5.4, 37.2] },
  { id: 'computer_lab', label: 'Computer Lab G-02 (GF)', position: [12.5, 1.5, 40.5] },
  { id: 'library', label: 'Central Library', position: [-14.0, 1.5, -75.0] },
  { id: 'canteen', label: 'Campus Canteen', position: [53.5, 1.5, 28.0] },
  { id: 'hostel', label: 'Boys Hostel Room G-101', position: [54.5, 1.5, -16.0] },
  { id: 'badminton', label: 'Badminton Court Entrance', position: [COURT.centerX, 1.5, 31.2] },
  { id: 'race_start', label: 'Campus Race Start Point', position: [CAMPUS_RACES[0].startPos[0], 1.5, CAMPUS_RACES[0].startPos[2] - 4] },
  { id: 'gate_hub', label: 'Gate Racing Hub (Outside Gate)', position: [15.5, 1.5, 122] },
  { id: 'dhaba_hub', label: 'Kisan Dhaba Hub (West Highway)', position: [-245, 1.5, 130] },
  { id: 'ridge_hub', label: 'North Ridge Chowk (Midnight Hub)', position: [0, 1.5, -180] },
];

export const devPendingReposition: { pos: [number, number, number] | null } = {
  pos: null,
};

interface DevDebugState {
  isOpen: boolean;
  showPhysicsColliders: boolean;
  showNpcGraph: boolean;
  showInteractZones: boolean;
  showRacingDiagnostics: boolean;
  showVehicleContacts: boolean;
  showVehicleCalibration: boolean;
  calibrationVersion: number;
  selectedSpawnId: string;

  toggleOpen: () => void;
  togglePhysicsColliders: () => void;
  toggleNpcGraph: () => void;
  toggleInteractZones: () => void;
  toggleRacingDiagnostics: () => void;
  toggleVehicleContacts: () => void;
  toggleVehicleCalibration: () => void;
  bumpCalibrationVersion: () => void;
  setSelectedSpawnId: (id: string) => void;
}

export const useDevDebugStore = create<DevDebugState>((set) => ({
  isOpen: false,
  showPhysicsColliders: false,
  showNpcGraph: false,
  showInteractZones: false,
  showRacingDiagnostics: false,
  showVehicleContacts: false,
  showVehicleCalibration: false,
  calibrationVersion: 0,
  selectedSpawnId: 'badminton',

  toggleOpen: () => set((s) => ({ isOpen: !s.isOpen })),
  togglePhysicsColliders: () => set((s) => ({ showPhysicsColliders: !s.showPhysicsColliders })),
  toggleNpcGraph: () => set((s) => ({ showNpcGraph: !s.showNpcGraph })),
  toggleInteractZones: () => set((s) => ({ showInteractZones: !s.showInteractZones })),
  toggleRacingDiagnostics: () => set((s) => ({ showRacingDiagnostics: !s.showRacingDiagnostics })),
  toggleVehicleContacts: () => set((s) => ({ showVehicleContacts: !s.showVehicleContacts })),
  toggleVehicleCalibration: () =>
    set((s) => {
      const next = !s.showVehicleCalibration;
      return {
        showVehicleCalibration: next,
        showVehicleContacts: next,
      };
    }),
  bumpCalibrationVersion: () => set((s) => ({ calibrationVersion: s.calibrationVersion + 1 })),
  setSelectedSpawnId: (selectedSpawnId) => set({ selectedSpawnId }),
}));
