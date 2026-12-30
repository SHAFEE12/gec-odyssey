import { create } from 'zustand';
import { computeBenchAnchors } from '../world/benchAnchors';
import { BENCH_POSITIONS } from '../world/campusLayout';
import { useGameStore } from '../state/gameStore';
import {
  findSafeCompanionSpawn,
  GIRLS_HOSTEL_FRONT_POS,
  GIRLS_HOSTEL_INSIDE_POS,
} from './sanaNavigation';

let passengerVehicleSyncHandler: ((vehicleId: string | null) => void) | null = null;
export function registerCompanionPassengerSync(fn: (vehicleId: string | null) => void): void {
  passengerVehicleSyncHandler = fn;
}
function syncPassengerVehicle(vehicleId: string | null): void {
  passengerVehicleSyncHandler?.(vehicleId);
}

export const COMPANION_SAVE_KEY = 'gec_odyssey_sana_companion_v1';
export const COMPANION_SAVE_VERSION = 1;

export type SanaActivityState =
  | 'inactive'
  | 'following'
  | 'waiting'
  | 'approaching_seat'
  | 'sitting'
  | 'boarding'
  | 'riding_passenger'
  | 'approaching_vehicle'
  | 'driving_separate'
  | 'dismounting'
  | 'entering_hostel'
  | 'dismissed';

export type PersistedCompanionMode = 'following' | 'waiting' | 'dismissed';

export interface CompanionSeatTarget {
  seatId: string;
  label: string;
  sanaSeatPos: [number, number, number];
  sanaStandPos: [number, number, number];
  sanaYaw: number;
  seatTopY: number;
  playerSeatPos: [number, number, number];
  playerYaw: number;
  returnPos: [number, number, number];
  kind: 'bench' | 'canteen';
}

export interface PersistedSanaCompanionSave {
  version: number;
  unlocked: boolean;
  persistedMode: PersistedCompanionMode;
  waitPos: [number, number, number] | null;
  waitYaw: number;
  lastSafePos: [number, number, number] | null;
}

export interface SanaChatExchange {
  speaker: 'Saleem' | 'Sana';
  text: string;
}

const DEFAULT_COMPANION_SAVE: PersistedSanaCompanionSave = {
  version: COMPANION_SAVE_VERSION,
  unlocked: false,
  persistedMode: 'following',
  waitPos: null,
  waitYaw: 0,
  lastSafePos: null,
};

function sanitizeVec3(raw: unknown): [number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 3) return null;
  return raw.every((n) => typeof n === 'number' && Number.isFinite(n))
    ? [raw[0], raw[1], raw[2]]
    : null;
}

export function parseCompanionSave(raw: string | null): PersistedSanaCompanionSave {
  try {
    if (!raw) return { ...DEFAULT_COMPANION_SAVE };
    const p = JSON.parse(raw) as Partial<PersistedSanaCompanionSave>;
    if (!p || typeof p !== 'object' || p.version !== COMPANION_SAVE_VERSION) {
      return { ...DEFAULT_COMPANION_SAVE };
    }
    const mode: PersistedCompanionMode =
      p.persistedMode === 'waiting' || p.persistedMode === 'dismissed'
        ? p.persistedMode
        : 'following';
    return {
      version: COMPANION_SAVE_VERSION,
      unlocked: Boolean(p.unlocked),
      persistedMode: mode,
      waitPos: sanitizeVec3(p.waitPos),
      waitYaw: typeof p.waitYaw === 'number' && Number.isFinite(p.waitYaw) ? p.waitYaw : 0,
      lastSafePos: sanitizeVec3(p.lastSafePos),
    };
  } catch {
    return { ...DEFAULT_COMPANION_SAVE };
  }
}

function loadCompanionSave(): PersistedSanaCompanionSave {
  try {
    return parseCompanionSave(localStorage.getItem(COMPANION_SAVE_KEY));
  } catch {
    return { ...DEFAULT_COMPANION_SAVE };
  }
}

function writeCompanionSave(save: PersistedSanaCompanionSave): void {
  try {
    localStorage.setItem(COMPANION_SAVE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Single authoritative mutable runtime state for Sana (no duplicate visual actors).
 * Read directly by navigation, vehicle boarding, HUD/minimap, and interactables at 60 FPS.
 */
export const liveSanaTransform = {
  active: false,
  visibleOnFoot: false,
  x: 0,
  y: 0.04,
  z: 0,
  yaw: 0,
  speedMs: 0,
  state: 'inactive' as SanaActivityState,
  vehicleId: null as string | null,
  seatId: null as string | null,
};

/** Preset Canteen paired dining desk seating targets aligned to `ModularInteriors.tsx`. */
const CANTEEN_PAIRED_SEATS: readonly CompanionSeatTarget[] = [
  {
    seatId: 'canteen_table_north',
    label: 'Canteen Table (North)',
    sanaSeatPos: [55.05, 0.02, 23.38],
    sanaStandPos: [55.8, 0.02, 24.4],
    sanaYaw: Math.PI - 0.14,
    seatTopY: 0.48,
    playerSeatPos: [54.25, 0.9, 23.5],
    playerYaw: Math.PI + 0.12,
    returnPos: [53.6, 0.9, 24.8],
    kind: 'canteen',
  },
  {
    seatId: 'canteen_table_south',
    label: 'Canteen Table (South)',
    sanaSeatPos: [55.05, 0.02, 32.62],
    sanaStandPos: [55.8, 0.02, 31.6],
    sanaYaw: 0.14,
    seatTopY: 0.48,
    playerSeatPos: [54.25, 0.9, 32.5],
    playerYaw: -0.12,
    returnPos: [53.6, 0.9, 31.2],
    kind: 'canteen',
  },
];

/**
 * Finds the nearest suitable shared seat target (campus bench or canteen table)
 * within `maxDistMeters` of `(px, pz)`. Returns `null` when none are nearby.
 */
export function findNearbySharedSeat(
  px: number,
  py: number,
  pz: number,
  maxDistMeters = 5.2
): CompanionSeatTarget | null {
  if (py > 2.2) return null; // Ground-floor campus/canteen benches only
  let best: CompanionSeatTarget | null = null;
  let bestD2 = maxDistMeters * maxDistMeters;

  for (let i = 0; i < CANTEEN_PAIRED_SEATS.length; i++) {
    const c = CANTEEN_PAIRED_SEATS[i];
    const dx = px - c.playerSeatPos[0];
    const dz = pz - c.playerSeatPos[2];
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = c;
    }
  }

  for (let i = 0; i < BENCH_POSITIONS.length; i++) {
    const b = BENCH_POSITIONS[i];
    const dx = px - b.pos[0];
    const dz = pz - b.pos[2];
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      const saleemA = computeBenchAnchors(b.pos, b.rotY, -0.35);
      const sanaA = computeBenchAnchors(b.pos, b.rotY, 0.34);
      best = {
        seatId: `campus_bench_${i}`,
        label: i === 5 ? 'Pond Side Bench' : 'Campus Bench',
        sanaSeatPos: [sanaA.seatPos[0], 0.02, sanaA.seatPos[2]],
        sanaStandPos: [sanaA.standPos[0], 0.02, sanaA.standPos[2]],
        sanaYaw: sanaA.yaw + 0.16,
        seatTopY: sanaA.seatTopY,
        playerSeatPos: [saleemA.seatPos[0], 0.9, saleemA.seatPos[2]],
        playerYaw: saleemA.yaw - 0.14,
        returnPos: [saleemA.standPos[0], 1.3, saleemA.standPos[2]],
        kind: 'bench',
      };
    }
  }

  return best;
}

export interface SanaCompanionState extends PersistedSanaCompanionSave {
  state: SanaActivityState;
  menuOpen: boolean;
  targetVehicleId: string | null;
  targetVehicleMountPos: [number, number, number] | null;
  seatTarget: CompanionSeatTarget | null;
  dismissGoal: [number, number, number] | null;
  dropOffHostelActive: boolean;
  convLineIndex: number;
  convTopic: 'general' | 'bench' | 'canteen' | 'ride' | 'bye';
  statusHint: string | null;
  forceSpawnPos: [number, number, number] | null;

  unlockAfterChapterOne: (initialState?: 'following' | 'riding_passenger', vehicleId?: string | null) => void;
  restoreFromPersistence: (playerX: number, playerY: number, playerZ: number, playerYaw: number, storyCh1Done?: boolean, inStoryMode?: boolean) => void;
  resetCompanion: () => void;

  openMenu: () => void;
  closeMenu: () => void;
  cycleContextualChat: (topic?: 'general' | 'bench' | 'canteen' | 'ride' | 'bye') => void;
  clearStatusHint: () => void;

  commandComeWithMe: (spawnIfInactive?: { x: number; y: number; z: number; yaw: number }) => void;
  commandWaitHere: () => void;
  commandSitTogether: (target: CompanionSeatTarget) => void;
  markSeated: () => void;
  commandStandFromSeat: () => void;

  commandBoardVehicle: (vehicleId: string, mountPos: [number, number, number]) => void;
  completeBoarding: (vehicleId: string) => void;
  dismountPassenger: (safePos: [number, number, number], safeYaw: number) => void;

  commandFollowInVehicle: (vehicleId: string, mountPos: [number, number, number]) => void;
  completeDriverMount: (vehicleId: string) => void;
  parkAndDismountSeparateVehicle: (safePos: [number, number, number], safeYaw: number) => void;

  commandDismiss: () => void;
  commandDropAtGirlsHostel: () => void;
  cancelDropAtGirlsHostel: () => void;
  beginHostelEntry: () => void;
  finishDismissalUnload: () => void;
  recallCompanion: (gateX?: number, gateZ?: number) => void;
  handleVehicleLostOrReset: (vehicleId: string, fallbackPlayerPos: [number, number, number], fallbackYaw: number) => void;
}

const initialSave = loadCompanionSave();

function persistFromState(s: SanaCompanionState): void {
  writeCompanionSave({
    version: COMPANION_SAVE_VERSION,
    unlocked: s.unlocked,
    persistedMode: s.persistedMode,
    waitPos: s.waitPos,
    waitYaw: s.waitYaw,
    lastSafePos: s.lastSafePos,
  });
}

export const SANA_CONTEXTUAL_LINES: Record<
  'general' | 'bench' | 'canteen' | 'ride' | 'bye',
  readonly SanaChatExchange[][]
> = {
  general: [
    [
      { speaker: 'Sana', text: 'अभी भी थोड़ा अजीब लग रहा है... लेकिन तुम्हारे साथ यहाँ आकर अच्छा लग रहा है।' },
      { speaker: 'Saleem', text: 'अब सब ठीक है। कैंपस में आराम से चलते हैं।' },
    ],
    [
      { speaker: 'Sana', text: 'वो अनजान कॉल... ध्यान रखना, लेकिन अभी थोड़ा सांस ले लेते हैं।' },
      { speaker: 'Saleem', text: 'बिल्कुल। कुछ खाएँ या कैंटीन की तरफ चलें?' },
    ],
  ],
  bench: [
    [
      { speaker: 'Sana', text: 'यहाँ बैठकर थोड़ी देर बात करना अच्छा लगता है, बिल्कुल पहले की तरह।' },
      { speaker: 'Saleem', text: 'अब कहीं भी जाने से पहले सोचने की ज़रूरत नहीं।' },
    ],
  ],
  canteen: [
    [
      { speaker: 'Sana', text: 'कैंटीन की चाय और समोसा... आज तो सच में ज़रूरत थी।' },
      { speaker: 'Saleem', text: 'चलो दो चाय बोलता हूँ। आराम से बैठो।' },
    ],
  ],
  ride: [
    [
      { speaker: 'Sana', text: 'ज़्यादा तेज़ मत चलाना! मैं साथ हूँ।' },
      { speaker: 'Saleem', text: 'फोकस पूरा सड़क पर है — आराम से चलते हैं।' },
    ],
  ],
  bye: [
    [
      { speaker: 'Sana', text: 'ठीक है, मैं हॉस्टल की तरफ जा रही हूँ। ज़रूरत हो तो कॉल कर लेना!' },
      { speaker: 'Saleem', text: 'ध्यान रखना। बाद में मिलते हैं।' },
    ],
  ],
};

export const useSanaCompanionStore = create<SanaCompanionState>((set, get) => ({
  ...initialSave,
  state: 'inactive',
  menuOpen: false,
  targetVehicleId: null,
  targetVehicleMountPos: null,
  seatTarget: null,
  dismissGoal: null,
  dropOffHostelActive: false,
  convLineIndex: 0,
  convTopic: 'general',
  statusHint: null,
  forceSpawnPos: null,

  unlockAfterChapterOne: (initialState = 'following', vehicleId = null) => {
    const cur = get();
    const isRiding = initialState === 'riding_passenger' && Boolean(vehicleId);
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = !isRiding;
    liveSanaTransform.state = isRiding ? 'riding_passenger' : 'following';
    liveSanaTransform.vehicleId = isRiding ? vehicleId : null;

    set({
      unlocked: true,
      persistedMode: cur.persistedMode === 'dismissed' ? 'following' : cur.persistedMode,
      state: isRiding ? 'riding_passenger' : 'following',
      targetVehicleId: isRiding ? vehicleId : null,
      targetVehicleMountPos: null,
      seatTarget: null,
      dismissGoal: null,
    });
    persistFromState(get());
  },

  restoreFromPersistence: (playerX, playerY, playerZ, playerYaw, storyCh1Done = false, inStoryMode = false) => {
    const cur = get();
    const isPostCh1 = cur.unlocked || storyCh1Done;
    if (!isPostCh1 || inStoryMode) return;

    if (cur.persistedMode === 'dismissed') {
      liveSanaTransform.active = false;
      liveSanaTransform.visibleOnFoot = false;
      liveSanaTransform.state = 'inactive';
      set({ unlocked: true, state: 'inactive', targetVehicleId: null });
      return;
    }

    if (cur.persistedMode === 'waiting' && cur.waitPos) {
      liveSanaTransform.x = cur.waitPos[0];
      liveSanaTransform.y = cur.waitPos[1];
      liveSanaTransform.z = cur.waitPos[2];
      liveSanaTransform.yaw = cur.waitYaw;
      liveSanaTransform.active = true;
      liveSanaTransform.visibleOnFoot = true;
      liveSanaTransform.state = 'waiting';
      liveSanaTransform.vehicleId = null;
      set({
        unlocked: true,
        state: 'waiting',
        targetVehicleId: null,
        forceSpawnPos: [...cur.waitPos],
      });
      return;
    }

    // Reconstruct safe on-foot position beside player (never restoring stale vehicle IDs across reload)
    const safe = findSafeCompanionSpawn({
      anchorX: playerX,
      anchorY: playerY,
      anchorZ: playerZ,
      anchorYaw: playerYaw,
      playerX,
      playerZ,
      sideDist: 1.5,
    });
    liveSanaTransform.x = safe[0];
    liveSanaTransform.y = safe[1];
    liveSanaTransform.z = safe[2];
    liveSanaTransform.yaw = playerYaw;
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.state = 'following';
    liveSanaTransform.vehicleId = null;
    syncPassengerVehicle(null);

    set({
      unlocked: true,
      persistedMode: 'following',
      state: 'following',
      targetVehicleId: null,
      targetVehicleMountPos: null,
      seatTarget: null,
      forceSpawnPos: safe,
      lastSafePos: safe,
    });
    persistFromState(get());
  },

  resetCompanion: () => {
    liveSanaTransform.active = false;
    liveSanaTransform.visibleOnFoot = false;
    liveSanaTransform.speedMs = 0;
    liveSanaTransform.state = 'inactive';
    liveSanaTransform.vehicleId = null;
    liveSanaTransform.seatId = null;
    syncPassengerVehicle(null);

    set({
      ...DEFAULT_COMPANION_SAVE,
      state: 'inactive',
      menuOpen: false,
      targetVehicleId: null,
      targetVehicleMountPos: null,
      seatTarget: null,
      dismissGoal: null,
      dropOffHostelActive: false,
      statusHint: null,
      forceSpawnPos: null,
    });
    persistFromState(get());
  },

  openMenu: () => set({ menuOpen: true, convTopic: get().state === 'sitting' ? (get().seatTarget?.kind === 'canteen' ? 'canteen' : 'bench') : 'general' }),
  closeMenu: () => set({ menuOpen: false }),
  clearStatusHint: () => set({ statusHint: null }),

  cycleContextualChat: (topic) =>
    set((s) => ({
      convTopic: topic ?? s.convTopic,
      convLineIndex: s.convLineIndex + 1,
    })),

  commandComeWithMe: (spawnIfInactive) => {
    const cur = get();
    if (cur.state === 'sitting') {
      useGameStore.getState().standUp();
    }
    if (cur.state === 'riding_passenger') {
      syncPassengerVehicle(null);
    }

    let nextSpawn = cur.forceSpawnPos;
    if ((cur.state === 'inactive' || cur.state === 'dismissed') && spawnIfInactive) {
      nextSpawn = findSafeCompanionSpawn({
        anchorX: spawnIfInactive.x,
        anchorY: spawnIfInactive.y,
        anchorZ: spawnIfInactive.z,
        anchorYaw: spawnIfInactive.yaw,
        playerX: spawnIfInactive.x,
        playerZ: spawnIfInactive.z,
        sideDist: 2.4,
      });
      liveSanaTransform.x = nextSpawn[0];
      liveSanaTransform.y = nextSpawn[1];
      liveSanaTransform.z = nextSpawn[2];
    }

    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.state = 'following';
    liveSanaTransform.vehicleId = null;
    liveSanaTransform.seatId = null;

    set({
      unlocked: true,
      persistedMode: 'following',
      state: 'following',
      menuOpen: false,
      targetVehicleId: null,
      targetVehicleMountPos: null,
      seatTarget: null,
      dismissGoal: null,
      forceSpawnPos: nextSpawn,
      statusHint: 'Sana is coming with you.',
    });
    persistFromState(get());
  },

  commandWaitHere: () => {
    const cur = get();
    if (cur.state === 'sitting') {
      useGameStore.getState().standUp();
    }
    const waitPos: [number, number, number] = [
      liveSanaTransform.x,
      liveSanaTransform.y,
      liveSanaTransform.z,
    ];
    const waitYaw = liveSanaTransform.yaw;
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.state = 'waiting';
    liveSanaTransform.speedMs = 0;
    liveSanaTransform.seatId = null;

    set({
      persistedMode: 'waiting',
      waitPos,
      waitYaw,
      lastSafePos: waitPos,
      state: 'waiting',
      menuOpen: false,
      seatTarget: null,
      targetVehicleId: null,
      statusHint: 'Sana will wait right here.',
    });
    useGameStore.getState().showInteractionToast('Sana', 'Sana will wait right here.');
    persistFromState(get());
  },

  commandSitTogether: (target) => {
    const gs = useGameStore.getState();
    gs.startSitting({
      seatId: target.seatId,
      label: target.label,
      seatPos: target.playerSeatPos,
      yaw: target.playerYaw,
      returnPos: target.returnPos,
    });
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.state = 'approaching_seat';
    liveSanaTransform.seatId = target.seatId;

    const sitHint =
      target.kind === 'canteen'
        ? 'Sitting together at the Campus Canteen.'
        : 'Sitting together on the bench.';
    set({
      state: 'approaching_seat',
      seatTarget: target,
      menuOpen: false,
      persistedMode: 'following',
      convTopic: target.kind === 'canteen' ? 'canteen' : 'bench',
      statusHint: sitHint,
    });
    gs.showInteractionToast('Sana', sitHint);
  },

  markSeated: () => {
    const cur = get();
    if (cur.state !== 'approaching_seat' || !cur.seatTarget) return;
    liveSanaTransform.x = cur.seatTarget.sanaSeatPos[0];
    liveSanaTransform.y = cur.seatTarget.sanaSeatPos[1];
    liveSanaTransform.z = cur.seatTarget.sanaSeatPos[2];
    liveSanaTransform.yaw = cur.seatTarget.sanaYaw;
    liveSanaTransform.speedMs = 0;
    liveSanaTransform.state = 'sitting';
    set({ state: 'sitting' });
  },

  commandStandFromSeat: () => {
    const cur = get();
    if (cur.state !== 'sitting' && cur.state !== 'approaching_seat') return;
    const stand = cur.seatTarget?.sanaStandPos;
    if (stand) {
      liveSanaTransform.x = stand[0];
      liveSanaTransform.y = stand[1];
      liveSanaTransform.z = stand[2];
    }
    liveSanaTransform.state = 'following';
    liveSanaTransform.seatId = null;
    set({
      state: 'following',
      seatTarget: null,
      forceSpawnPos: stand ? [...stand] : null,
      persistedMode: 'following',
    });
    persistFromState(get());
  },

  commandBoardVehicle: (vehicleId, mountPos) => {
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.state = 'boarding';
    liveSanaTransform.vehicleId = vehicleId;
    liveSanaTransform.seatId = null;

    set({
      state: 'boarding',
      targetVehicleId: vehicleId,
      targetVehicleMountPos: [...mountPos],
      seatTarget: null,
      menuOpen: false,
      persistedMode: 'following',
    });
  },

  completeBoarding: (vehicleId) => {
    syncPassengerVehicle(vehicleId);
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = false;
    liveSanaTransform.speedMs = 0;
    liveSanaTransform.state = 'riding_passenger';
    liveSanaTransform.vehicleId = vehicleId;

    set({
      state: 'riding_passenger',
      targetVehicleId: vehicleId,
      targetVehicleMountPos: null,
      menuOpen: false,
      persistedMode: 'following',
    });
    persistFromState(get());
  },

  dismountPassenger: (safePos, safeYaw) => {
    syncPassengerVehicle(null);
    liveSanaTransform.x = safePos[0];
    liveSanaTransform.y = safePos[1];
    liveSanaTransform.z = safePos[2];
    liveSanaTransform.yaw = safeYaw;
    liveSanaTransform.speedMs = 0;
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.state = 'following';
    liveSanaTransform.vehicleId = null;
    liveSanaTransform.seatId = null;

    set({
      unlocked: true,
      persistedMode: 'following',
      state: 'following',
      targetVehicleId: null,
      targetVehicleMountPos: null,
      forceSpawnPos: [...safePos],
      lastSafePos: [...safePos],
      menuOpen: false,
    });
    persistFromState(get());
  },

  commandFollowInVehicle: (vehicleId, mountPos) => {
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.state = 'approaching_vehicle';
    liveSanaTransform.vehicleId = vehicleId;
    liveSanaTransform.seatId = null;

    set({
      state: 'approaching_vehicle',
      targetVehicleId: vehicleId,
      targetVehicleMountPos: [...mountPos],
      seatTarget: null,
      menuOpen: false,
      persistedMode: 'following',
      statusHint: 'Sana is heading to the motorcycle to follow you.',
    });
  },

  completeDriverMount: (vehicleId) => {
    syncPassengerVehicle(null);
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = false;
    liveSanaTransform.speedMs = 0;
    liveSanaTransform.state = 'driving_separate';
    liveSanaTransform.vehicleId = vehicleId;

    set({
      state: 'driving_separate',
      targetVehicleId: vehicleId,
      targetVehicleMountPos: null,
      menuOpen: false,
      persistedMode: 'following',
    });
  },

  parkAndDismountSeparateVehicle: (safePos, safeYaw) => {
    liveSanaTransform.x = safePos[0];
    liveSanaTransform.y = safePos[1];
    liveSanaTransform.z = safePos[2];
    liveSanaTransform.yaw = safeYaw;
    liveSanaTransform.speedMs = 0;
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.state = 'following';
    liveSanaTransform.vehicleId = null;

    set({
      state: 'following',
      targetVehicleId: null,
      targetVehicleMountPos: null,
      forceSpawnPos: [...safePos],
      lastSafePos: [...safePos],
      menuOpen: false,
      statusHint: 'Sana parked nearby and came back to walk with you.',
    });
    persistFromState(get());
  },

  commandDismiss: () => {
    // Head naturally toward Girls Hostel / North-West Campus path and unload out of sight
    const goal: [number, number, number] = [-54, 0.04, -34];
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.state = 'dismissed';
    liveSanaTransform.vehicleId = null;
    liveSanaTransform.seatId = null;
    syncPassengerVehicle(null);

    set({
      persistedMode: 'dismissed',
      state: 'dismissed',
      dismissGoal: goal,
      dropOffHostelActive: false,
      menuOpen: false,
      targetVehicleId: null,
      seatTarget: null,
      convTopic: 'bye',
      statusHint: 'Sana: "See you later! Call me whenever you want company."',
    });
    useGameStore.getState().showInteractionToast('Sana', 'See you later! Call Sana on Phone [P] anytime.');
    persistFromState(get());
  },

  commandDropAtGirlsHostel: () => {
    const cur = get();
    if (cur.state === 'sitting') {
      useGameStore.getState().standUp();
    }
    const nextState: SanaActivityState =
      cur.state === 'waiting' || cur.state === 'sitting' || cur.state === 'approaching_seat'
        ? 'following'
        : cur.state;

    liveSanaTransform.active = true;
    if (nextState === 'following') {
      liveSanaTransform.visibleOnFoot = true;
      liveSanaTransform.state = 'following';
    }

    useGameStore.getState().setMapDestination({
      x: GIRLS_HOSTEL_FRONT_POS[0],
      z: GIRLS_HOSTEL_FRONT_POS[2],
      label: 'Girls Hostel (Drop Sana)',
    });

    set({
      unlocked: true,
      persistedMode: 'following',
      state: nextState,
      dropOffHostelActive: true,
      seatTarget: null,
      dismissGoal: null,
      menuOpen: false,
      convTopic: 'bye',
      statusHint: 'Take Sana to the Girls Hostel (walk, ride together, or follow in another vehicle).',
    });
    useGameStore
      .getState()
      .showInteractionToast('Girls Hostel', 'Take Sana to Girls Hostel — walk, ride together, or convoy.');
    persistFromState(get());
  },

  cancelDropAtGirlsHostel: () => {
    useGameStore.getState().setMapDestination(null);
    set({
      dropOffHostelActive: false,
      menuOpen: false,
      statusHint: 'Girls Hostel drop-off cancelled.',
    });
  },

  beginHostelEntry: () => {
    const cur = get();
    syncPassengerVehicle(null);
    useGameStore.getState().setMapDestination(null);

    if (
      cur.state === 'riding_passenger' ||
      cur.state === 'driving_separate' ||
      !liveSanaTransform.visibleOnFoot
    ) {
      const safe = findSafeCompanionSpawn({
        anchorX: GIRLS_HOSTEL_FRONT_POS[0],
        anchorY: GIRLS_HOSTEL_FRONT_POS[1],
        anchorZ: GIRLS_HOSTEL_FRONT_POS[2],
        anchorYaw: -Math.PI * 0.5,
        sideDist: 1.2,
      });
      liveSanaTransform.x = safe[0];
      liveSanaTransform.y = safe[1];
      liveSanaTransform.z = safe[2];
      set({ forceSpawnPos: safe });
    }

    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.state = 'entering_hostel';
    liveSanaTransform.vehicleId = null;
    liveSanaTransform.seatId = null;

    set({
      persistedMode: 'dismissed',
      state: 'entering_hostel',
      dropOffHostelActive: false,
      dismissGoal: [...GIRLS_HOSTEL_INSIDE_POS],
      menuOpen: false,
      targetVehicleId: null,
      targetVehicleMountPos: null,
      seatTarget: null,
      convTopic: 'bye',
      statusHint: 'Sana: "Thanks for dropping me off! See you soon, Saleem."',
    });
    useGameStore
      .getState()
      .showInteractionToast('Sana', 'Thanks for dropping me at Girls Hostel! Call me at the gate anytime.');
    persistFromState(get());
  },

  finishDismissalUnload: () => {
    liveSanaTransform.active = false;
    liveSanaTransform.visibleOnFoot = false;
    liveSanaTransform.speedMs = 0;
    liveSanaTransform.state = 'inactive';
    set({
      state: 'inactive',
      dismissGoal: null,
      dropOffHostelActive: false,
      persistedMode: 'dismissed',
    });
    persistFromState(get());
  },

  recallCompanion: (gateX = 0, gateZ = 62) => {
    const safe = findSafeCompanionSpawn({
      anchorX: gateX,
      anchorY: 0.04,
      anchorZ: gateZ,
      anchorYaw: Math.PI,
      sideDist: 2.0,
    });
    liveSanaTransform.x = safe[0];
    liveSanaTransform.y = safe[1];
    liveSanaTransform.z = safe[2];
    liveSanaTransform.active = true;
    liveSanaTransform.visibleOnFoot = true;
    liveSanaTransform.state = 'following';
    liveSanaTransform.vehicleId = null;

    set({
      unlocked: true,
      persistedMode: 'following',
      state: 'following',
      forceSpawnPos: safe,
      dismissGoal: null,
      statusHint: 'Sana is meeting up with you again.',
    });
    persistFromState(get());
  },

  handleVehicleLostOrReset: (vehicleId, fallbackPlayerPos, fallbackYaw) => {
    const cur = get();
    if (cur.targetVehicleId !== vehicleId && liveSanaTransform.vehicleId !== vehicleId) {
      return;
    }
    const safe = findSafeCompanionSpawn({
      anchorX: fallbackPlayerPos[0],
      anchorY: fallbackPlayerPos[1],
      anchorZ: fallbackPlayerPos[2],
      anchorYaw: fallbackYaw,
      playerX: fallbackPlayerPos[0],
      playerZ: fallbackPlayerPos[2],
      sideDist: 1.7,
    });
    if (cur.state === 'driving_separate' || cur.state === 'approaching_vehicle') {
      cur.parkAndDismountSeparateVehicle(safe, fallbackYaw);
    } else {
      cur.dismountPassenger(safe, fallbackYaw);
    }
  },
}));
