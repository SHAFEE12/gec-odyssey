import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FLOOR_HEIGHT } from '../interiors/interiorLayouts';
import {
  InteractableInfo,
  livePlayerTransform,
  liveVehiclePositions,
  useGameStore,
} from '../state/gameStore';
import { PARKED_VEHICLES, VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';
import { liveNpcPositions } from '../npc/npcState';

export interface WorldInteractable extends InteractableInfo {
  position: [number, number, number];
  radius: number;
  showMarker?: boolean;
}

export const CAMPUS_INTERACTABLES: WorldInteractable[] = [
  // ---- Outdoor Landmarks ----
  {
    id: 'gate_plaque',
    title: 'Main Entrance Gate',
    prompt: 'Read Campus Welcome Plaque',
    description:
      'Government Engineering College, Sheikhpura (est. 2019) — Under the Dept. of Science, Technology and Technical Education, Bihar. Walk north to enter the Administrative Block.',
    actionType: 'info',
    position: [4.2, 1.1, 71.5],
    radius: 3.4,
    showMarker: true,
  },
  {
    id: 'admin_noticeboard',
    title: 'Administrative Block Noticeboard',
    prompt: 'Inspect Department Directory',
    description:
      'Academic Blocks: Civil, Mechanical, Electrical, ECE, and CSE. Enter through the main doorway under the portico (provisional interior layout).',
    actionType: 'info',
    position: [-5.8, 1.1, 48.8],
    radius: 3.2,
    showMarker: true,
  },
  {
    id: 'badminton_court',
    title: 'GEC Badminton Championship',
    prompt: 'Play Badminton Match',
    description:
      'Challenge a campus opponent to an 11-point badminton match on the South Courtyard Court!',
    actionType: 'info',
    position: [21, 1.0, 29],
    radius: 4.2,
    showMarker: true,
  },
  {
    id: 'pond_ghat',
    title: 'Campus Pond & Ghat',
    prompt: 'Observe Campus Eco-Pond',
    description:
      'Rainwater harvesting pond at the heart of the campus, bordered by stepped concrete ghats and greenery.',
    actionType: 'info',
    position: [-14, 1.0, -25.2],
    radius: 3.8,
    showMarker: true,
  },
  {
    id: 'plaza_bench',
    title: 'Plaza Bench',
    prompt: 'Sit on Bench',
    description: 'Resting on the plaza bench. Stamina restored!',
    actionType: 'sit',
    seatPos: [-18, 0.9, 52],
    seatYaw: 0,
    position: [-18, 0.9, 52],
    radius: 2.8,
    showMarker: true,
  },

  // ---- Doors ----
  {
    id: 'door_admin_main',
    doorId: 'admin_main_door',
    title: 'Main Entrance Doors',
    prompt: 'Open Main Entrance Doors',
    description: 'Double entrance doors to the Administrative & Academic Block.',
    actionType: 'door',
    position: [0, 1.2, 44.6],
    radius: 3.2,
    showMarker: false,
  },
  {
    id: 'door_admin_office',
    doorId: 'admin_office_door',
    title: 'Administrative Office Door',
    prompt: 'Open Administrative Office Door',
    description: 'Door to the Ground Floor Administrative Office.',
    actionType: 'door',
    position: [-11.5, 1.2, 38.6],
    radius: 2.4,
  },
  {
    id: 'door_cr101',
    doorId: 'cr101_door',
    title: 'Classroom 101 Door',
    prompt: 'Open Classroom 101 Door',
    description: 'Door to Ground Floor Classroom 101.',
    actionType: 'door',
    position: [-20.5, 1.2, 38.6],
    radius: 2.4,
  },
  {
    id: 'door_lab_g02',
    doorId: 'lab_g02_door',
    title: 'Computer Lab G-02 Door',
    prompt: 'Open Computer Lab G-02 Door',
    description: 'Door to Ground Floor Computer Lab G-02.',
    actionType: 'door',
    position: [11.5, 1.2, 38.6],
    radius: 2.4,
  },
  {
    id: 'door_seminar_g03',
    doorId: 'seminar_g03_door',
    title: 'Seminar Room G-03 Door',
    prompt: 'Open Seminar Room Door',
    description: 'Door to Ground Floor Seminar Room G-03.',
    actionType: 'door',
    position: [20.5, 1.2, 38.6],
    radius: 2.4,
  },
  {
    id: 'door_cr201',
    doorId: 'cr201_door',
    title: 'Classroom 201 Door',
    prompt: 'Open Classroom 201 Door',
    description: 'Door to First Floor Classroom 201.',
    actionType: 'door',
    position: [-14.5, FLOOR_HEIGHT + 1.2, 38.6],
    radius: 2.5,
  },
  {
    id: 'door_lab_202',
    doorId: 'lab_202_door',
    title: 'Computer Lab 202 Door',
    prompt: 'Open Computer Lab 202 Door',
    description: 'Door to First Floor Computer Lab 202.',
    actionType: 'door',
    position: [14.5, FLOOR_HEIGHT + 1.2, 38.6],
    radius: 2.5,
  },
  {
    id: 'door_hostel',
    doorId: 'hostel_door',
    title: 'Hostel Room G-101 Door',
    prompt: 'Open Hostel Room Door',
    description: 'Door to Boys Hostel Room G-101.',
    actionType: 'door',
    position: [51.2, 1.2, -16],
    radius: 2.8,
  },
  {
    id: 'door_library',
    doorId: 'library_door',
    title: 'Campus Library Doors',
    prompt: 'Open Library Doors',
    description: 'Main entrance doors to the North Annex Campus Library.',
    actionType: 'door',
    position: [-14, 1.2, -71.2],
    radius: 3.2,
  },
  {
    id: 'door_canteen',
    doorId: 'canteen_door',
    title: 'Campus Canteen Doors',
    prompt: 'Open Canteen Doors',
    description: 'Entrance doors to the Campus Canteen.',
    actionType: 'door',
    position: [49.2, 1.2, 28],
    radius: 3.0,
  },

  // ---- Indoor Noticeboards, Whiteboards & Workstations ----
  {
    id: 'reception_board',
    title: 'Reception Noticeboard',
    prompt: 'Read Indoor Directory',
    description:
      'GF: Reception, Admin Office, CR-101, Lab G-02, Stairs (W/E). 1F: CR-201, Lab 202. (Provisional interior layout until reference photos are added.)',
    actionType: 'info',
    position: [-5.3, 1.4, 42.2],
    radius: 2.6,
  },
  {
    id: 'cr101_whiteboard',
    title: 'Classroom 101 Whiteboard',
    prompt: 'Inspect Lecture Whiteboard',
    description:
      'Notes: "CE-301 Structural Analysis — Bending Moment Diagrams & Truss Methods." (Provisional classroom interior.)',
    actionType: 'info',
    position: [-21.5, 1.4, 43.8],
    radius: 2.6,
  },
  {
    id: 'lab_g02_pc',
    title: 'Computer Workstation (Lab G-02)',
    prompt: 'Use Computer Workstation',
    description:
      'Linux / VS Code workstation ready for C++, Python & Web Engineering labs. (Provisional lab layout.)',
    actionType: 'info',
    position: [10.5, 1.1, 41.8],
    radius: 2.5,
  },
  {
    id: 'cr201_whiteboard',
    title: 'Classroom 201 Whiteboard',
    prompt: 'Inspect Lecture Whiteboard',
    description:
      'Notes: "CS-501 Operating Systems — Scheduling, Deadlocks & Virtual Memory." (First-floor provisional classroom.)',
    actionType: 'info',
    position: [-16.2, FLOOR_HEIGHT + 1.4, 43.8],
    radius: 2.6,
  },
  {
    id: 'lab_202_pc',
    title: 'Computer Workstation (Lab 202)',
    prompt: 'Use Computer Workstation',
    description:
      'Database & Networking Lab terminal online. PostgreSQL, Git & Packet Tracer installed.',
    actionType: 'info',
    position: [16.2, FLOOR_HEIGHT + 1.1, 41.8],
    radius: 2.5,
  },
  {
    id: 'library_board',
    title: 'Library Noticeboard',
    prompt: 'Read Library Timings',
    description:
      'Central Library (Provisional): 9:00 AM – 6:00 PM. Engineering textbooks, NPTEL reference shelves & quiet reading tables.',
    actionType: 'info',
    position: [-14, 1.4, -83.5],
    radius: 3.0,
  },
  {
    id: 'canteen_menu',
    title: 'Canteen Menu Board',
    prompt: 'View Canteen Menu',
    description:
      'Today at Campus Canteen (Provisional): Tea ₹10 • Samosa ₹12 • Veg Thali ₹60 • Maggi ₹30 • Cold Drink ₹20.',
    actionType: 'info',
    position: [60.2, 1.4, 28],
    radius: 3.0,
  },
  {
    id: 'hostel_board',
    title: 'Hostel Noticeboard',
    prompt: 'Read Hostel Guidelines',
    description:
      'Boys Hostel 1 (Provisional Room G-101): Mess timings, quiet study hours (10 PM), and maintenance contact info.',
    actionType: 'info',
    position: [54.8, 1.4, -11.4],
    radius: 2.6,
  },

  // ---- Sittable Indoor Furniture ----
  {
    id: 'sit_reception',
    title: 'Reception Bench',
    prompt: 'Sit on Reception Bench',
    description: 'Resting inside the Reception Atrium.',
    actionType: 'sit',
    seatPos: [4.2, 0.9, 42.2],
    seatYaw: -Math.PI / 2,
    position: [4.2, 0.9, 42.2],
    radius: 2.5,
  },
  {
    id: 'sit_cr101',
    title: 'Classroom 101 Seat',
    prompt: 'Sit at Student Desk',
    description: 'Seated in Classroom 101 facing the whiteboard.',
    actionType: 'sit',
    seatPos: [-21.5, 0.9, 42.1],
    seatYaw: 0,
    position: [-21.5, 0.9, 41.2],
    radius: 2.2,
  },
  {
    id: 'sit_cr201',
    title: 'Classroom 201 Seat',
    prompt: 'Sit at Student Desk',
    description: 'Seated in First Floor Classroom 201.',
    actionType: 'sit',
    seatPos: [-16.2, FLOOR_HEIGHT + 0.9, 42.3],
    seatYaw: 0,
    position: [-16.2, FLOOR_HEIGHT + 0.9, 41.4],
    radius: 2.2,
  },
  {
    id: 'sit_hostel',
    title: 'Hostel Study Chair',
    prompt: 'Sit at Study Desk',
    description: 'Seated at the study desk in Hostel Room G-101.',
    actionType: 'sit',
    seatPos: [55.4, 0.9, -16],
    seatYaw: Math.PI / 2,
    position: [55.4, 0.9, -16],
    radius: 2.2,
  },
  {
    id: 'sit_library',
    title: 'Library Reading Seat',
    prompt: 'Sit at Reading Table',
    description: 'Seated at the quiet reading table in the Library.',
    actionType: 'sit',
    seatPos: [-20, 0.9, -76.2],
    seatYaw: Math.PI,
    position: [-20, 0.9, -76.2],
    radius: 2.4,
  },
  {
    id: 'sit_canteen',
    title: 'Canteen Dining Seat',
    prompt: 'Sit at Dining Table',
    description: 'Seated inside the Campus Canteen.',
    actionType: 'sit',
    seatPos: [54.5, 0.9, 23.6],
    seatYaw: Math.PI,
    position: [54.5, 0.9, 24.4],
    radius: 2.4,
  },
];

export const Interactables: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const setActiveInteractable = useGameStore((s) => s.setActiveInteractable);
  const lastKeyRef = useRef<string | null>(null);
  const beaconRefs = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(({ clock }) => {
    if (phase !== 'playing') return;

    const state = useGameStore.getState();

    // While driving or conversing with an NPC, suppress conflicting world prompts
    if (state.playerMode === 'DRIVING' || state.activeDialogue) {
      if (lastKeyRef.current !== null) {
        lastKeyRef.current = null;
        setActiveInteractable(null);
      }
      return;
    }

    // Check nearby NPCs for E-key dialogue
    for (const np of Object.values(liveNpcPositions)) {
      const dx = livePlayerTransform.x - np.x;
      const dy = livePlayerTransform.y - np.y;
      const dz = livePlayerTransform.z - np.z;
      if (Math.abs(dy) < 2.2 && dx * dx + dz * dz <= 3.0 * 3.0) {
        const key = `npc_${np.id}`;
        if (lastKeyRef.current !== key) {
          lastKeyRef.current = key;
          setActiveInteractable({
            id: key,
            title: np.name,
            prompt: `Talk to ${np.name}`,
            description: np.activity,
            actionType: 'npc',
            npcId: np.id,
          });
        }
        return;
      }
    }

    // Check parked vehicles (motorcycles, bicycles, cars) first
    for (const v of PARKED_VEHICLES) {
      const vp = liveVehiclePositions[v.instanceId];
      if (!vp) continue;
      const cfg = VEHICLE_CONFIGS[v.configId];
      const enterRadius = cfg.kind === 'car' ? 3.8 : 3.0;
      const dx = livePlayerTransform.x - vp.x;
      const dy = livePlayerTransform.y - vp.y;
      const dz = livePlayerTransform.z - vp.z;
      if (Math.abs(dy) < 2.2 && dx * dx + dz * dz <= enterRadius * enterRadius) {
        const key = `vehicle_${v.instanceId}`;
        if (lastKeyRef.current !== key) {
          lastKeyRef.current = key;
          const verb = cfg.kind === 'car' ? 'Drive' : 'Ride';
          setActiveInteractable({
            id: key,
            title: v.label,
            prompt: `${verb} ${cfg.name}`,
            description: '',
            actionType: 'vehicle',
            vehicleInstanceId: v.instanceId,
          });
        }
        return;
      }
    }

    // While sitting, lock prompts exclusively to standing up
    if (state.sittingState) {
      const sitKey = `stand_${state.sittingState.seatId}`;
      if (lastKeyRef.current !== sitKey) {
        lastKeyRef.current = sitKey;
        setActiveInteractable({
          id: sitKey,
          title: state.sittingState.label,
          prompt: 'Stand Up',
          description: '',
          actionType: 'sit',
        });
      }
      return;
    }

    const px = livePlayerTransform.x;
    const py = livePlayerTransform.y;
    const pz = livePlayerTransform.z;

    let nearest: WorldInteractable | null = null;
    let nearestDistSq = Infinity;

    for (let i = 0; i < CAMPUS_INTERACTABLES.length; i++) {
      const item = CAMPUS_INTERACTABLES[i];
      const dx = px - item.position[0];
      const dy = py - item.position[1];
      const dz = pz - item.position[2];

      // Full 3D check so ground & first floor interactables don't collide vertically
      if (Math.abs(dy) <= 2.4) {
        const distSq = dx * dx + dz * dz;
        if (distSq <= item.radius * item.radius && distSq < nearestDistSq) {
          nearest = item;
          nearestDistSq = distSq;
        }
      }

      const mesh = beaconRefs.current[i];
      if (mesh) {
        mesh.position.y = 0.55 + Math.sin(clock.elapsedTime * 2.6 + i) * 0.1;
        mesh.rotation.y = clock.elapsedTime * 1.4;
      }
    }

    if (!nearest) {
      if (lastKeyRef.current !== null) {
        lastKeyRef.current = null;
        setActiveInteractable(null);
      }
      return;
    }

    const isDoorOpen = nearest.doorId ? !!state.doorStates[nearest.doorId] : false;
    const nextKey = `${nearest.id}_${isDoorOpen ? 'open' : 'closed'}`;

    if (nextKey !== lastKeyRef.current) {
      lastKeyRef.current = nextKey;
      const dynamicPrompt = nearest.doorId
        ? `${isDoorOpen ? 'Close' : 'Open'} ${nearest.title}`
        : nearest.prompt;
      setActiveInteractable({
        ...nearest,
        prompt: dynamicPrompt,
      });
    }
  });

  return (
    <group>
      {CAMPUS_INTERACTABLES.filter((i) => i.showMarker).map((item, idx) => (
        <group key={item.id} position={item.position}>
          {item.actionType === 'info' && (
            <mesh position={[0, -0.55, 0]} castShadow>
              <cylinderGeometry args={[0.12, 0.16, 1.0, 8]} />
              <meshStandardMaterial color="#3c434d" roughness={0.7} />
            </mesh>
          )}
          <mesh
            ref={(el) => {
              beaconRefs.current[idx] = el;
            }}
            position={[0, 0.55, 0]}
          >
            <octahedronGeometry args={[0.24, 0]} />
            <meshStandardMaterial
              color={item.actionType === 'sit' ? '#34d399' : '#f59e0b'}
              emissive={item.actionType === 'sit' ? '#10b981' : '#d97706'}
              emissiveIntensity={0.8}
              roughness={0.25}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};
