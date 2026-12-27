export const SHARED_FLOOR_HEIGHT = 4.2;

export interface SharedDoorDef {
  doorId: string;
  title: string;
  position: [number, number, number];
  maxDist: number;
}

export interface SharedSeatDef {
  seatId: string;
  title: string;
  description: string;
  seatPos: [number, number, number];
  seatYaw: number;
  position: [number, number, number];
  radius: number;
}

export const SHARED_DOORS: Record<string, SharedDoorDef> = {
  admin_main_door: {
    doorId: 'admin_main_door',
    title: 'Main Entrance Doors',
    position: [0, 1.2, 44.6],
    maxDist: 4.8,
  },
  admin_office_door: {
    doorId: 'admin_office_door',
    title: 'Administrative Office Door',
    position: [-11.5, 1.2, 38.6],
    maxDist: 4.2,
  },
  cr101_door: {
    doorId: 'cr101_door',
    title: 'Classroom 101 Door',
    position: [-20.5, 1.2, 38.6],
    maxDist: 4.2,
  },
  lab_g02_door: {
    doorId: 'lab_g02_door',
    title: 'Computer Lab G-02 Door',
    position: [11.5, 1.2, 38.6],
    maxDist: 4.2,
  },
  seminar_g03_door: {
    doorId: 'seminar_g03_door',
    title: 'Seminar Room G-03 Door',
    position: [20.5, 1.2, 38.6],
    maxDist: 4.2,
  },
  cr201_door: {
    doorId: 'cr201_door',
    title: 'Classroom 201 Door',
    position: [-14.5, SHARED_FLOOR_HEIGHT + 1.2, 38.6],
    maxDist: 4.4,
  },
  lab_202_door: {
    doorId: 'lab_202_door',
    title: 'Computer Lab 202 Door',
    position: [14.5, SHARED_FLOOR_HEIGHT + 1.2, 38.6],
    maxDist: 4.4,
  },
  hostel_door: {
    doorId: 'hostel_door',
    title: 'Hostel Room G-101 Door',
    position: [51.2, 1.2, -16],
    maxDist: 4.4,
  },
  library_door: {
    doorId: 'library_door',
    title: 'Campus Library Doors',
    position: [-14, 1.2, -71.2],
    maxDist: 4.8,
  },
  canteen_door: {
    doorId: 'canteen_door',
    title: 'Campus Canteen Doors',
    position: [49.2, 1.2, 28],
    maxDist: 4.6,
  },
};

export const SHARED_SEATS: Record<string, SharedSeatDef> = {
  plaza_bench: {
    seatId: 'plaza_bench',
    title: 'Plaza Bench',
    description: 'Resting on the plaza bench. Stamina restored!',
    seatPos: [-18, 0.9, 52],
    seatYaw: 0,
    position: [-18, 0.9, 52],
    radius: 2.8,
  },
  sit_reception: {
    seatId: 'sit_reception',
    title: 'Reception Bench',
    description: 'Resting inside the Reception Atrium.',
    seatPos: [4.2, 0.9, 42.2],
    seatYaw: -Math.PI / 2,
    position: [4.2, 0.9, 42.2],
    radius: 2.5,
  },
  sit_cr101: {
    seatId: 'sit_cr101',
    title: 'Classroom 101 Seat',
    description: 'Seated in Classroom 101 facing the whiteboard.',
    seatPos: [-21.5, 0.9, 42.1],
    seatYaw: 0,
    position: [-21.5, 0.9, 41.2],
    radius: 2.2,
  },
  sit_cr201: {
    seatId: 'sit_cr201',
    title: 'Classroom 201 Seat',
    description: 'Seated in First Floor Classroom 201.',
    seatPos: [-16.2, SHARED_FLOOR_HEIGHT + 0.9, 42.3],
    seatYaw: 0,
    position: [-16.2, SHARED_FLOOR_HEIGHT + 0.9, 41.4],
    radius: 2.2,
  },
  sit_hostel: {
    seatId: 'sit_hostel',
    title: 'Hostel Study Chair',
    description: 'Seated at the study desk in Hostel Room G-101.',
    seatPos: [55.4, 0.9, -16],
    seatYaw: Math.PI / 2,
    position: [55.4, 0.9, -16],
    radius: 2.2,
  },
  sit_library: {
    seatId: 'sit_library',
    title: 'Library Reading Seat',
    description: 'Seated at the quiet reading table in the Library.',
    seatPos: [-20, 0.9, -76.2],
    seatYaw: Math.PI,
    position: [-20, 0.9, -76.2],
    radius: 2.4,
  },
  sit_canteen: {
    seatId: 'sit_canteen',
    title: 'Canteen Dining Seat',
    description: 'Seated inside the Campus Canteen.',
    seatPos: [54.5, 0.9, 23.6],
    seatYaw: Math.PI,
    position: [54.5, 0.9, 24.4],
    radius: 2.4,
  },
};
