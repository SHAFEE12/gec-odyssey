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
import { RACING_HUBS } from './externalRoadNetwork';
import { CLUB_HUB_RIDERS } from '../racing/RacingHubs';
import { RING_SOCIETY_RIDERS } from '../racing/ringSociety';
import { liveRaceRuntime, useRaceStore } from '../racing/raceStore';
import { useProgressionStore } from '../missions/progressionStore';
import { liveMultiplayerRuntime, useMultiplayerStore } from '../multiplayer/multiplayerStore';
import { liveStoryInteractable } from '../story/StoryWorldRuntime';
import { useStoryStore } from '../story/storyStore';
import { liveSanaTransform, useSanaCompanionStore } from '../companion/sanaCompanionStore';
import { SpatialEntry, worldSpatialGrid } from '../engine/spatialHashGrid';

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
    seatPos: [-18, 0.85, 52.16],
    seatYaw: 0,
    position: [-18, 0.85, 52.16],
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
    title: 'Central Library',
    prompt: 'Read library hours',
    description: 'Open 9:00 AM – 6:00 PM. Engineering textbooks, reference shelves, and reading tables.',
    actionType: 'info',
    position: [-14, 1.4, -83.5],
    radius: 3.0,
  },
  {
    id: 'canteen_menu',
    title: 'Campus Canteen',
    prompt: 'View canteen menu',
    description: 'Tea ₹10 • Samosa ₹12 • Veg Thali ₹60 • Maggi ₹30 • Cold Drink ₹20.',
    actionType: 'info',
    position: [60.2, 1.4, 28],
    radius: 3.0,
  },
  {
    id: 'hostel_board',
    title: 'Boys Hostel 1',
    prompt: 'Read hostel notice',
    description: 'Room G-101 notice: Quiet hours begin at 10:00 PM. Contact warden desk for maintenance.',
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
  const spatialScratchRef = useRef<SpatialEntry[]>([]);
  const gridInitRef = useRef(false);

  if (!gridInitRef.current) {
    gridInitRef.current = true;
    for (let i = 0; i < CAMPUS_INTERACTABLES.length; i++) {
      const item = CAMPUS_INTERACTABLES[i];
      worldSpatialGrid.upsert(
        item.id,
        'interactable',
        item.position[0],
        item.position[1],
        item.position[2],
        item.radius,
        item
      );
    }
  }

  useFrame(({ clock }) => {
    if (phase !== 'playing') return;

    const state = useGameStore.getState();
    const mpState = useMultiplayerStore.getState();
    const isMultiplayer = mpState.mode === 'multiplayer';

    // Suppress prompts while selection/dialogue/cinematic/combat overlays are open
    const storyState = useStoryStore.getState();
    if (
      state.activeDialogue ||
      useRaceStore.getState().isSelectionOpen ||
      storyState.activeDialogue ||
      storyState.activeCinematic ||
      storyState.phoneOpen ||
      storyState.storyCombat.status === 'active'
    ) {
      if (lastKeyRef.current !== null) {
        lastKeyRef.current = null;
        setActiveInteractable(null, null);
      }
      return;
    }

    const candidates: Array<{ item: InteractableInfo; dist: number; key: string }> = [];

    // Story clues & story NPC interactions
    if (storyState.campaignMode === 'story' && liveStoryInteractable.current) {
      const si = liveStoryInteractable.current;
      candidates.push({
        key: `story_${si.id}`,
        dist: 0.4,
        item: {
          id: si.id,
          title: si.title,
          prompt: si.prompt,
          description: si.description,
          actionType: 'story',
        },
      });
    }

    const raceActive = liveRaceRuntime.active || useProgressionStore.getState().activeRace !== null;

    // Check physical Racing Hubs in both solo and multiplayer modes
    if (!raceActive) {
      for (const hub of RACING_HUBS) {
        const dx = livePlayerTransform.x - hub.x;
        const dy = livePlayerTransform.y - hub.y;
        const dz = livePlayerTransform.z - hub.z;
        const radius = state.playerMode === 'DRIVING' ? 4.8 : 4.2;
        const d = Math.hypot(dx, dz);
        if (Math.abs(dy) < 2.6 && d <= radius) {
          const key = `racing_hub_${hub.id}`;
          candidates.push({
            key,
            dist: d,
            item: {
              id: key,
              title: hub.name,
              prompt: 'Join Race',
              description: hub.subtitle,
              actionType: 'race_hub',
              hubId: hub.id,
            },
          });
          break;
        }
      }

      // Campus South Ring Road race start marker [20, 0, 68]
      const crdx = livePlayerTransform.x - 20;
      const crdz = livePlayerTransform.z - 68;
      const crDist = Math.hypot(crdx, crdz);
      if (Math.abs(livePlayerTransform.y) < 2.6 && crDist <= 4.0) {
        const key = 'racing_hub_campus';
        candidates.push({
          key,
          dist: crDist,
          item: {
            id: key,
            title: 'Campus Ring Road Start',
            prompt: 'Join Race',
            description: 'The Ring Society — Campus Circuit',
            actionType: 'race_hub',
            hubId: 'hub_gate',
          },
        });
      }
    }

    // While driving, show hub prompts AND contextual [G] Ride with me (Sana) when stopped/near Sana
    if (state.playerMode === 'DRIVING') {
      const p0 = candidates[0] ?? null;
      let drivingSanaPrompt: InteractableInfo | null = null;
      if (!isMultiplayer && !raceActive && state.activeVehicleId) {
        const spec = PARKED_VEHICLES.find((v) => v.instanceId === state.activeVehicleId);
        const cfg = spec ? VEHICLE_CONFIGS[spec.configId] : undefined;
        const compStore = useSanaCompanionStore.getState();
        const isUnlocked =
          compStore.unlocked || storyState.completedChapters.includes('ch1_unknown_call');
        if (
          (cfg?.kind === 'motorcycle' || cfg?.kind === 'car') &&
          isUnlocked &&
          storyState.sanaPassengerVehicleId !== state.activeVehicleId &&
          compStore.state !== 'inactive' &&
          compStore.state !== 'boarding'
        ) {
          const vp = liveVehiclePositions[state.activeVehicleId];
          const vx = vp?.x ?? livePlayerTransform.x;
          const vz = vp?.z ?? livePlayerTransform.z;
          const distSana = Math.hypot(liveSanaTransform.x - vx, liveSanaTransform.z - vz);
          if (distSana <= 30) {
            drivingSanaPrompt = {
              id: 'companion_sana_board_now',
              title: 'Sana',
              prompt: 'Ride with me (Sana)',
              description: 'Call Sana onto your vehicle',
              actionType: 'companion',
            };
          }
        }
      }
      const nextKey = `${p0 ? p0.key : ''}|${drivingSanaPrompt ? drivingSanaPrompt.id : ''}`;
      if (lastKeyRef.current !== nextKey) {
        lastKeyRef.current = nextKey === '|' ? null : nextKey;
        setActiveInteractable(p0?.item ?? null, drivingSanaPrompt);
      }
      return;
    }

    // Fictional sparring trainer beside the playground practice mat
    if (!raceActive && !isMultiplayer && state.playerMode === 'ON_FOOT') {
      const dTrainer = Math.hypot(livePlayerTransform.x + 70, livePlayerTransform.z - 27);
      if (Math.abs(livePlayerTransform.y) < 2.4 && dTrainer <= 3.5) {
        candidates.push({
          key: 'combat_trainer',
          dist: dTrainer,
          item: {
            id: 'combat_trainer',
            title: 'Sparring Trainer',
            prompt: 'Training',
            description: 'Practice on the playground mat',
            actionType: 'combat_trainer',
          },
        });
      }
    }

    // Check waiting Ring Society club riders at racing hubs (solo mode)
    if (!raceActive && !isMultiplayer) {
      for (const cr of CLUB_HUB_RIDERS) {
        const dClub = Math.hypot(livePlayerTransform.x - cr.x, livePlayerTransform.z - cr.z);
        if (Math.abs(livePlayerTransform.y) < 2.4 && dClub <= 3.0) {
          const rider = RING_SOCIETY_RIDERS[cr.riderId];
          const key = `club_rider_${cr.riderId}`;
          candidates.push({
            key,
            dist: dClub,
            item: {
              id: key,
              title: rider.name,
              prompt: `Talk to ${rider.name.split(' ')[0]}`,
              description: rider.roleTitle,
              actionType: 'club_rider',
              riderId: cr.riderId,
            },
          });
          break;
        }
      }
    }

    // Persistent Sana companion interaction (solo mode, on foot or seated together)
    if (!isMultiplayer && !raceActive && liveSanaTransform.visibleOnFoot) {
      const sanaCompState = useSanaCompanionStore.getState().state;
      const distSana = Math.hypot(
        livePlayerTransform.x - liveSanaTransform.x,
        livePlayerTransform.z - liveSanaTransform.z
      );
      if (
        (state.playerMode === 'ON_FOOT' && !state.sittingState && distSana <= 3.1) ||
        (state.sittingState && sanaCompState === 'sitting' && distSana <= 2.4)
      ) {
        const key = `companion_sana_${sanaCompState}`;
        candidates.push({
          key,
          dist: distSana,
          item: {
            id: key,
            title: 'Sana',
            prompt:
              sanaCompState === 'sitting'
                ? 'Talk to Sana (Space to stand)'
                : 'Talk to Sana',
            description:
              sanaCompState === 'waiting'
                ? 'Waiting nearby'
                : sanaCompState === 'sitting'
                  ? 'Sitting together'
                  : 'Exploring together',
            actionType: 'companion',
          },
        });
      }
    }

    // Recall Sana from Girls Hostel entrance when she was dropped off inside
    if (!isMultiplayer && !raceActive && state.playerMode === 'ON_FOOT' && !state.sittingState) {
      const compStoreState = useSanaCompanionStore.getState();
      if (compStoreState.unlocked && compStoreState.state === 'inactive') {
        const dHostelDoor = Math.hypot(livePlayerTransform.x + 52.0, livePlayerTransform.z + 34.0);
        if (Math.abs(livePlayerTransform.y) < 2.2 && dHostelDoor <= 4.6) {
          const key = 'companion_sana_hostel_recall';
          candidates.push({
            key,
            dist: dHostelDoor,
            item: {
              id: key,
              title: 'Girls Hostel Entrance',
              prompt: 'Call Sana Out',
              description: 'Meet Sana outside Girls Hostel to walk or ride together',
              actionType: 'companion',
            },
          });
        }
      }
    }

    // Check closest nearby NPC for dialogue
    let bestNpc: { dist: number; key: string; item: InteractableInfo } | null = null;
    for (const np of Object.values(liveNpcPositions)) {
      const dx = livePlayerTransform.x - np.x;
      const dy = livePlayerTransform.y - np.y;
      const dz = livePlayerTransform.z - np.z;
      const d = Math.hypot(dx, dz);
      if (Math.abs(dy) < 2.2 && d <= 3.0 && (!bestNpc || d < bestNpc.dist)) {
        bestNpc = {
          dist: d,
          key: `npc_${np.id}`,
          item: {
            id: `npc_${np.id}`,
            title: np.name,
            prompt: `Talk to ${np.name}`,
            description: np.activity,
            actionType: 'npc',
            npcId: np.id,
          },
        };
      }
    }
    if (bestNpc) candidates.push(bestNpc);

    // Check closest parked & shared multiplayer vehicle (motorcycles, bicycles, cars)
    let bestVeh: { dist: number; key: string; item: InteractableInfo } | null = null;
    for (const v of PARKED_VEHICLES) {
      const vp = liveVehiclePositions[v.instanceId];
      if (!vp) continue;
      const cfg = VEHICLE_CONFIGS[v.configId];
      const enterRadius = cfg.kind === 'car' ? 3.8 : 3.0;
      const dx = livePlayerTransform.x - vp.x;
      const dy = livePlayerTransform.y - vp.y;
      const dz = livePlayerTransform.z - vp.z;
      const d = Math.hypot(dx, dz);
      if (Math.abs(dy) < 2.2 && d <= enterRadius && (!bestVeh || d < bestVeh.dist)) {
        const sharedVeh = isMultiplayer
          ? liveMultiplayerRuntime.vehicleSyncBuffer.getLatestState(v.instanceId)
          : undefined;
        let verb = cfg.kind === 'car' ? 'Drive' : 'Ride';
        let desc = '';
        if (sharedVeh) {
          const freeSeats = Object.values(sharedVeh.seats).filter((s) => s === null).length;
          if (sharedVeh.driverId) {
            verb = freeSeats > 0 ? 'Join as passenger' : 'Vehicle Full';
            const driverName =
              liveMultiplayerRuntime.remoteMeta.get(sharedVeh.driverId)?.displayName ?? 'Player';
            desc = freeSeats > 0 ? `Driver: ${driverName}` : 'All seats occupied';
          } else {
            desc = freeSeats > 1 ? `${freeSeats} seats available` : '';
          }
        }
        const key = `vehicle_${v.instanceId}_${verb}_${desc}`;
        bestVeh = {
          dist: d,
          key,
          item: {
            id: key,
            title: v.label,
            prompt: sharedVeh ? verb : `${verb} ${cfg.name}`,
            description: desc,
            actionType: 'vehicle',
            vehicleInstanceId: v.instanceId,
          },
        };
      }
    }
    if (bestVeh) candidates.push(bestVeh);

    // While sitting, Stand up is offered (alongside Talk to Sana if seated together)
    if (state.sittingState) {
      const sitKey = `stand_${state.sittingState.seatId}`;
      candidates.push({
        key: sitKey,
        dist: 0.3,
        item: {
          id: sitKey,
          title: state.sittingState.label,
          prompt: 'Stand up',
          description: '',
          actionType: 'sit',
        },
      });
    } else {
      const px = livePlayerTransform.x;
      const py = livePlayerTransform.y;
      const pz = livePlayerTransform.z;

      let nearest: WorldInteractable | null = null;
      let nearestDistSq = Infinity;

      const hits = worldSpatialGrid.queryRadiusInto(px, pz, 0.5, spatialScratchRef.current, 'interactable');
      for (let hi = 0; hi < hits.length; hi++) {
        const item = hits[hi].data as WorldInteractable | undefined;
        if (!item) continue;
        const dx = px - item.position[0];
        const dy = py - item.position[1];
        const dz = pz - item.position[2];
        if (Math.abs(dy) <= 2.4) {
          const distSq = dx * dx + dz * dz;
          if (distSq <= item.radius * item.radius && distSq < nearestDistSq) {
            nearest = item;
            nearestDistSq = distSq;
          }
        }
      }

      if (nearest) {
        const isDoorOpen = nearest.doorId ? !!state.doorStates[nearest.doorId] : false;
        const seatOccupant =
          isMultiplayer && nearest.actionType === 'sit'
            ? liveMultiplayerRuntime.seats[nearest.id] ?? null
            : null;
        const isSeatOccupiedByOther = Boolean(seatOccupant && seatOccupant !== mpState.localPlayerId);
        const nextKey = `${nearest.id}_${isDoorOpen ? 'open' : 'closed'}_${isSeatOccupiedByOther ? 'occ' : 'free'}`;
        const dynamicPrompt = nearest.doorId
          ? `${isDoorOpen ? 'Close' : 'Open'} ${nearest.title}`
          : isSeatOccupiedByOther
            ? `${nearest.title} (Occupied)`
            : nearest.prompt;
        candidates.push({
          key: nextKey,
          dist: Math.sqrt(nearestDistSq),
          item: { ...nearest, prompt: dynamicPrompt },
        });
      }
    }

    const t = clock.elapsedTime;
    for (let i = 0; i < beaconRefs.current.length; i++) {
      const mesh = beaconRefs.current[i];
      if (mesh) {
        mesh.position.y = 0.55 + Math.sin(t * 2.6 + i) * 0.1;
        mesh.rotation.y = t * 1.4;
      }
    }

    candidates.sort((a, b) => a.dist - b.dist);
    const primary = candidates[0] ?? null;
    const secondary =
      candidates.find((c, idx) => idx > 0 && c.item.actionType !== primary?.item.actionType) ??
      candidates[1] ??
      null;
    const combinedKey = primary ? `${primary.key}|${secondary ? secondary.key : ''}` : null;

    if (lastKeyRef.current !== combinedKey) {
      lastKeyRef.current = combinedKey;
      setActiveInteractable(primary?.item ?? null, secondary?.item ?? null);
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
