import {
  AchievementDefinition,
  MissionDefinition,
  RaceDefinition,
} from './missionTypes';

export const LEVEL_THRESHOLDS = [0, 150, 350, 650, 1050, 1550, 2150];

export function computeLevel(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
} {
  let level = 1;
  for (let i = 1; i < LEVEL_THRESHOLDS.length; i++) {
    if (xp >= LEVEL_THRESHOLDS[i]) level = i + 1;
    else break;
  }
  const cur = LEVEL_THRESHOLDS[level - 1] ?? 0;
  const next = LEVEL_THRESHOLDS[level] ?? cur + 500;
  const pct = Math.min(100, Math.max(0, ((xp - cur) / Math.max(1, next - cur)) * 100));
  return { level, currentLevelXp: cur, nextLevelXp: next, progressPct: pct };
}

export const EXPLORATION_LANDMARKS = [
  { id: 'main_gate', name: 'Main Entrance Gate', x: 0, z: 70, radius: 10 },
  { id: 'admin_block', name: 'Administrative Block', x: 0, z: 45, radius: 10 },
  { id: 'library', name: 'Central Library', x: -14, z: -74, radius: 10 },
  { id: 'canteen', name: 'Campus Canteen', x: 54, z: 28, radius: 10 },
  { id: 'hostel', name: 'Boys Hostel 1', x: 54, z: -18, radius: 12 },
  { id: 'workshop', name: 'Workshop & Solar Hall', x: 62, z: 28, radius: 12 },
  { id: 'pond', name: 'Campus Pond & Ghat', x: -14, z: -43, radius: 22 },
  { id: 'playground', name: 'Campus Playground', x: -70, z: 22, radius: 24 },
  { id: 'badminton', name: 'Badminton Courtyard', x: 21, z: 15, radius: 12 },
];

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'ach_first_day',
    title: 'Freshman Orientation',
    description: 'Complete the introductory story mission "The First Day".',
    xpBonus: 50,
  },
  {
    id: 'ach_explorer_5',
    title: 'Campus Wanderer',
    description: 'Discover 5 unique campus landmarks.',
    xpBonus: 40,
  },
  {
    id: 'ach_explorer_all',
    title: 'GEC Cartographer',
    description: 'Discover all 9 campus landmarks.',
    xpBonus: 120,
  },
  {
    id: 'ach_racer',
    title: 'Ring Road Rider',
    description: 'Complete a Ring Road motorcycle race.',
    xpBonus: 60,
  },
  {
    id: 'ach_gate_runner',
    title: 'Beyond the Gate',
    description: 'Complete The Gate Run countryside circuit.',
    xpBonus: 80,
  },
  {
    id: 'ach_midnight_rider',
    title: 'Midnight Odyssey',
    description: 'Complete the Midnight Odyssey nighttime circuit.',
    xpBonus: 110,
  },
  {
    id: 'ach_odyssey_champion',
    title: 'Odyssey Champion',
    description: 'Complete the Odyssey Grand Prix from campus to countryside and back.',
    xpBonus: 180,
  },
  {
    id: 'ach_sport_first_match',
    title: 'First Rally',
    description: 'Complete a GEC Badminton Championship match.',
    xpBonus: 50,
  },
  {
    id: 'ach_sport_first_win',
    title: 'Court Champion',
    description: 'Win your first GEC Badminton Championship match.',
    xpBonus: 100,
  },
];

export const MISSIONS: MissionDefinition[] = [
  {
    id: 'mission_first_day',
    title: 'The First Day',
    description:
      'Welcome to GEC Sheikhpura! Complete your orientation tour across the gate, administrative office, classroom, computer lab, and hostel.',
    kind: 'story',
    xpReward: 250,
    sequential: true,
    achievementId: 'ach_first_day',
    objectives: [
      {
        id: 'obj_enter_gate',
        label: 'Enter the Main Gate',
        eventType: 'LANDMARK_DISCOVERED',
        targetIds: ['main_gate'],
        marker: [0, 70],
      },
      {
        id: 'obj_talk_guard',
        label: 'Speak with a Security Guard (Ramesh or Manoj)',
        eventType: 'NPC_INTERACTED',
        targetIds: ['npc_guard_ramesh', 'npc_guard_manoj'],
        marker: [-9, 68],
      },
      {
        id: 'obj_visit_office',
        label: 'Visit the Administrative Office (GF West)',
        eventType: 'ROOM_ENTERED',
        targetIds: ['admin_office'],
        marker: [-11.5, 41.6],
      },
      {
        id: 'obj_meet_prof',
        label: 'Meet a Professor (Dr. Verma or Prof. Sinha)',
        eventType: 'NPC_INTERACTED',
        targetIds: ['npc_prof_verma', 'npc_prof_sinha'],
        marker: [-11.5, 41.2],
      },
      {
        id: 'obj_enter_cr101',
        label: 'Enter Classroom 101 (GF West)',
        eventType: 'ROOM_ENTERED',
        targetIds: ['classroom_101'],
        marker: [-21.5, 41.6],
      },
      {
        id: 'obj_visit_lab',
        label: 'Visit a Computer Lab (G-02 or 202)',
        eventType: 'ROOM_ENTERED',
        targetIds: ['lab_g02', 'lab_202'],
        marker: [13.5, 41.6],
      },
      {
        id: 'obj_reach_hostel',
        label: 'Reach Boys Hostel 1 (NE Ring Road)',
        eventType: 'LANDMARK_DISCOVERED',
        targetIds: ['hostel'],
        marker: [54, -18],
      },
    ],
  },
  {
    id: 'mission_explorer',
    title: 'Campus Explorer',
    description:
      'Discover all 9 key landmarks across Government Engineering College, Sheikhpura.',
    kind: 'exploration',
    xpReward: 150,
    sequential: false,
    achievementId: 'ach_explorer_all',
    objectives: EXPLORATION_LANDMARKS.map((lm) => ({
      id: `obj_lm_${lm.id}`,
      label: `Discover ${lm.name}`,
      eventType: 'LANDMARK_DISCOVERED',
      targetIds: [lm.id],
      marker: [lm.x, lm.z],
    })),
  },
  {
    id: 'mission_ring_society',
    title: 'The Ring Society',
    description:
      'Step outside the Main Gate, earn recognition with GEC Sheikhpura’s underground riders, and qualify for the Odyssey Grand Prix.',
    kind: 'story',
    xpReward: 350,
    sequential: true,
    achievementId: 'ach_odyssey_champion',
    objectives: [
      {
        id: 'obj_rs_hub',
        label: 'Visit the Gate Racing Hub outside the Main Gate',
        eventType: 'INTERACTED',
        targetIds: ['racing_hub_gate'],
        marker: [15.5, 126],
      },
      {
        id: 'obj_rs_gate_run',
        label: 'Complete The Gate Run or Campus Championship',
        eventType: 'RACE_COMPLETED',
        targetIds: ['race_gate_run', 'race_ring_road_moto_gp'],
        marker: [15.5, 126],
      },
      {
        id: 'obj_rs_highway',
        label: 'Finish the Highway Sprint (Kisan Dhaba → East Outpost)',
        eventType: 'RACE_COMPLETED',
        targetIds: ['race_highway_sprint'],
        marker: [-245, 132],
      },
      {
        id: 'obj_rs_midnight',
        label: 'Conquer the Midnight Odyssey at North Ridge Chowk',
        eventType: 'RACE_COMPLETED',
        targetIds: ['race_midnight_odyssey'],
        marker: [0, -182],
      },
      {
        id: 'obj_rs_odyssey_gp',
        label: 'Complete the Odyssey Grand Prix',
        eventType: 'RACE_COMPLETED',
        targetIds: ['race_odyssey_gp'],
        marker: [15.5, 126],
      },
    ],
  },
];

export const CAMPUS_RACES: RaceDefinition[] = [
  {
    id: 'race_ring_road_moto',
    name: 'Ring Road Time Trial',
    eligibleVehicleKinds: ['motorcycle'],
    xpReward: 120,
    startPos: [20, 0, 68],
    checkpoints: [
      { id: 'cp_1', x: 42, z: 54, radius: 6.5 },
      { id: 'cp_2', x: 42, z: 0, radius: 6.5 },
      { id: 'cp_3', x: 42, z: -64, radius: 6.5 },
      { id: 'cp_4', x: -42, z: -64, radius: 6.5 },
      { id: 'cp_5', x: -42, z: 20, radius: 6.5 },
      { id: 'cp_6', x: 0, z: 68, radius: 7.5 },
    ],
  },
];
