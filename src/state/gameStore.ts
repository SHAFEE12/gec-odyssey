import { create } from 'zustand';
import {
  DoorStateRecord,
  InteriorBuildingId,
  SittingState,
} from '../interiors/interiorTypes';
import {
  PlayerControlMode,
  VehicleCameraMode,
  VehicleTelemetry,
} from '../vehicles/vehicleTypes';
import { ActiveDialogue } from '../npc/npcTypes';
import {
  CampusClockSnapshot,
  formatCampusTime,
  liveCampusClock,
} from '../simulation/campusClock';

export type GamePhase = 'menu' | 'loading' | 'playing' | 'paused';
export type LoadingStage =
  | 'idle'
  | 'engine_init'
  | 'physics_init'
  | 'essential_assets'
  | 'optional_assets'
  | 'shader_prep'
  | 'ready'
  | 'error';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type WeatherMode = 'clear' | 'cloudy' | 'foggy' | 'rain';

export interface QualityPresetConfig {
  dpr: [number, number];
  shadows: boolean;
  shadowMapSize: number;
  drawDistance: number;
  grassCount: number;
  foliageDensity: number;
  antialias: boolean;
  waterMode: 'static' | 'ripples' | 'glossy';
  rainCount: number;
  windSway: boolean;
  envIntensity: number;
  anisotropy: number;
  vegetationLodDist: number;
  useHighDetailVehicleGlb: boolean;
}

export const QUALITY_PRESETS: Record<GraphicsQuality, QualityPresetConfig> = {
  low: {
    dpr: [0.75, 1],
    shadows: false,
    shadowMapSize: 512,
    drawDistance: 220,
    grassCount: 900,
    foliageDensity: 0.6,
    antialias: false,
    waterMode: 'static',
    rainCount: 0,
    windSway: false,
    envIntensity: 0.25,
    anisotropy: 1,
    vegetationLodDist: 80,
    useHighDetailVehicleGlb: false,
  },
  medium: {
    dpr: [1, 1.35],
    shadows: true,
    shadowMapSize: 1024,
    drawDistance: 320,
    grassCount: 2400,
    foliageDensity: 0.85,
    antialias: true,
    waterMode: 'ripples',
    rainCount: 180,
    windSway: true,
    envIntensity: 0.6,
    anisotropy: 4,
    vegetationLodDist: 120,
    useHighDetailVehicleGlb: true,
  },
  high: {
    dpr: [1, 1.65],
    shadows: true,
    shadowMapSize: 2048,
    drawDistance: 440,
    grassCount: 4800,
    foliageDensity: 1.0,
    antialias: true,
    waterMode: 'glossy',
    rainCount: 360,
    windSway: true,
    envIntensity: 0.85,
    anisotropy: 8,
    vegetationLodDist: 165,
    useHighDetailVehicleGlb: true,
  },
  ultra: {
    dpr: [1, 2.0],
    shadows: true,
    shadowMapSize: 2048,
    drawDistance: 520,
    grassCount: 7200,
    foliageDensity: 1.0,
    antialias: true,
    waterMode: 'glossy',
    rainCount: 550,
    windSway: true,
    envIntensity: 1.0,
    anisotropy: 16,
    vegetationLodDist: 210,
    useHighDetailVehicleGlb: true,
  },
};

export interface PlayerTelemetry {
  position: [number, number, number];
  speed: number;
  isGrounded: boolean;
  isSprinting: boolean;
  zone: string;
}

export interface InteractableInfo {
  id: string;
  title: string;
  prompt: string;
  description: string;
  actionType: 'info' | 'rest' | 'door' | 'sit' | 'vehicle' | 'npc' | 'race_hub' | 'club_rider' | 'combat_trainer' | 'story' | 'companion';
  doorId?: string;
  seatPos?: [number, number, number];
  seatYaw?: number;
  vehicleInstanceId?: string;
  npcId?: string;
  hubId?: string;
  riderId?: string;
}

export interface CurrentInteriorState {
  buildingId: InteriorBuildingId | null;
  buildingName: string | null;
  roomName: string | null;
  floor: 0 | 1;
}

export interface WorldEntityDescriptor {
  id: string;
  kind: 'player' | 'npc' | 'vehicle' | 'mission_marker';
  position: [number, number, number];
}

// High-frequency mutable transform for 60fps Minimap & Proximity checks without React re-renders
export const livePlayerTransform = {
  x: 0,
  y: 2.2,
  z: 68,
  yaw: 0,
};

// High-frequency mutable transform for vehicle chase camera & minimap
export const liveVehicleTransform = {
  active: false,
  id: null as string | null,
  x: 0,
  y: 0.65,
  z: 0,
  yaw: 0,
  speedMs: 0,
  lateralSpeedMs: 0,
  maxSpeedMs: 33.34,
  isBraking: false,
  isDrifting: false,
  leanAngle: 0,
  bodyRollAngle: 0,
  weightTransfer: 0,
  steerAngle: 0,
  cameraShake: 0,
  cockpitOffset: [0, 1.32, 0.04] as [number, number, number],
  bumperOffset: [0, 0.65, 0.92] as [number, number, number],
  kind: 'motorcycle' as 'motorcycle' | 'bicycle' | 'car',
};

// Mutable map of parked vehicle live positions for proximity enter prompts & minimap
export const liveVehiclePositions: Record<string, { x: number; y: number; z: number; yaw: number }> = {};

interface PersistedPreferences {
  graphicsQuality: GraphicsQuality;
  lowMemoryMode: boolean;
  weatherMode: WeatherMode;
  mouseSensitivity: number;
  invertY: boolean;
  reducedCameraMotion: boolean;
  showFps: boolean;
  showControls: boolean;
  masterVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  musicVolume: number;
  isMuted: boolean;
}

const PREFS_STORAGE_KEY = 'gec_odyssey_prefs_v1';

const DEFAULT_PREFS: PersistedPreferences = {
  graphicsQuality: 'medium',
  lowMemoryMode: false,
  weatherMode: 'clear',
  mouseSensitivity: 1.0,
  invertY: false,
  reducedCameraMotion: false,
  showFps: false,
  showControls: false,
  masterVolume: 0.7,
  sfxVolume: 0.85,
  ambienceVolume: 0.6,
  musicVolume: 0.55,
  isMuted: false,
};

export function parsePreferences(raw: string | null): PersistedPreferences {
  try {
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<PersistedPreferences>;
    return {
      graphicsQuality:
        parsed.graphicsQuality === 'low' ||
        parsed.graphicsQuality === 'medium' ||
        parsed.graphicsQuality === 'high' ||
        parsed.graphicsQuality === 'ultra'
          ? parsed.graphicsQuality
          : DEFAULT_PREFS.graphicsQuality,
      lowMemoryMode:
        typeof parsed.lowMemoryMode === 'boolean'
          ? parsed.lowMemoryMode
          : DEFAULT_PREFS.lowMemoryMode,
      weatherMode:
        parsed.weatherMode === 'clear' ||
        parsed.weatherMode === 'cloudy' ||
        parsed.weatherMode === 'foggy' ||
        parsed.weatherMode === 'rain'
          ? parsed.weatherMode
          : DEFAULT_PREFS.weatherMode,
      mouseSensitivity:
        typeof parsed.mouseSensitivity === 'number'
          ? Math.min(2.5, Math.max(0.3, parsed.mouseSensitivity))
          : DEFAULT_PREFS.mouseSensitivity,
      invertY: typeof parsed.invertY === 'boolean' ? parsed.invertY : DEFAULT_PREFS.invertY,
      reducedCameraMotion:
        typeof parsed.reducedCameraMotion === 'boolean'
          ? parsed.reducedCameraMotion
          : DEFAULT_PREFS.reducedCameraMotion,
      showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : DEFAULT_PREFS.showFps,
      showControls:
        typeof parsed.showControls === 'boolean' ? parsed.showControls : DEFAULT_PREFS.showControls,
      masterVolume:
        typeof parsed.masterVolume === 'number'
          ? Math.min(1, Math.max(0, parsed.masterVolume))
          : DEFAULT_PREFS.masterVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? Math.min(1, Math.max(0, parsed.sfxVolume))
          : DEFAULT_PREFS.sfxVolume,
      ambienceVolume:
        typeof parsed.ambienceVolume === 'number'
          ? Math.min(1, Math.max(0, parsed.ambienceVolume))
          : DEFAULT_PREFS.ambienceVolume,
      musicVolume:
        typeof parsed.musicVolume === 'number'
          ? Math.min(1, Math.max(0, parsed.musicVolume))
          : DEFAULT_PREFS.musicVolume,
      isMuted: typeof parsed.isMuted === 'boolean' ? parsed.isMuted : DEFAULT_PREFS.isMuted,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function loadPreferences(): PersistedPreferences {
  try {
    return parsePreferences(localStorage.getItem(PREFS_STORAGE_KEY));
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePreferences(state: PersistedPreferences): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function extractPrefs(state: GameState): PersistedPreferences {
  return {
    graphicsQuality: state.graphicsQuality,
    lowMemoryMode: state.lowMemoryMode,
    weatherMode: state.weatherMode,
    mouseSensitivity: state.mouseSensitivity,
    invertY: state.invertY,
    reducedCameraMotion: state.reducedCameraMotion,
    showFps: state.showFps,
    showControls: state.showControls,
    masterVolume: state.masterVolume,
    sfxVolume: state.sfxVolume,
    ambienceVolume: state.ambienceVolume,
    musicVolume: state.musicVolume,
    isMuted: state.isMuted,
  };
}

export interface GameState extends PersistedPreferences {
  phase: GamePhase;
  loadingStage: LoadingStage;
  loadingProgress: number;
  loadingMessage: string;
  loadingError: string | null;

  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  respawnCount: number;
  respawnSignal: number;
  telemetry: PlayerTelemetry;

  isMapOpen: boolean;
  mapDestination: { x: number; z: number; label: string } | null;
  activeInteractable: InteractableInfo | null;
  secondaryInteractable: InteractableInfo | null;
  interactionToast: { title: string; body: string } | null;

  // Phase 3: Interiors, doors, sitting & spatial loading
  doorStates: DoorStateRecord;
  sittingState: SittingState | null;
  currentInterior: CurrentInteriorState;
  loadedInteriors: Record<InteriorBuildingId, boolean>;

  // Phase 4: Vehicles
  playerMode: PlayerControlMode;
  activeVehicleId: string | null;
  vehicleCameraMode: VehicleCameraMode;
  vehicleTelemetry: VehicleTelemetry;
  vehicleResetSignal: number;
  pendingExitPos: [number, number, number] | null;

  // Phase 5: Simulation Clock & NPC Dialogue
  clockDisplay: CampusClockSnapshot;
  timeScale: number;
  activeDialogue: ActiveDialogue | null;

  isFullscreen: boolean;
  fps: number;
  webglContextLost: boolean;
  webglRetryCount: number;
  worldEntities: Record<string, WorldEntityDescriptor>;

  startGame: () => void;
  setLoadingProgress: (progress: number, message?: string) => void;
  setLoadingStage: (stage: LoadingStage, progress: number, message: string) => void;
  setLoadingError: (error: string) => void;
  finishLoading: () => void;
  pauseGame: () => void;
  resumeGame: () => void;
  returnToMenu: () => void;
  triggerRespawn: () => void;

  setGraphicsQuality: (quality: GraphicsQuality) => void;
  setLowMemoryMode: (enabled: boolean) => void;
  setWebglContextLost: (lost: boolean) => void;
  triggerWebglRetry: () => void;
  setWeatherMode: (weather: WeatherMode) => void;
  setMouseSensitivity: (sensitivity: number) => void;
  setInvertY: (invert: boolean) => void;
  toggleReducedCameraMotion: () => void;
  toggleFps: () => void;
  toggleControls: () => void;
  setMasterVolume: (vol: number) => void;
  setSfxVolume: (vol: number) => void;
  setAmbienceVolume: (vol: number) => void;
  setMusicVolume: (vol: number) => void;
  toggleMute: () => void;

  toggleMap: () => void;
  setMapOpen: (open: boolean) => void;
  setMapDestination: (dest: { x: number; z: number; label: string } | null) => void;
  setActiveInteractable: (item: InteractableInfo | null, secondary?: InteractableInfo | null) => void;
  setSecondaryInteractable: (item: InteractableInfo | null) => void;
  showInteractionToast: (title: string, body: string) => void;
  clearInteractionToast: () => void;

  toggleDoor: (doorId: string) => boolean;
  startSitting: (state: SittingState) => void;
  standUp: () => SittingState | null;
  setCurrentInterior: (interior: CurrentInteriorState) => void;
  setLoadedInteriors: (loaded: Record<InteriorBuildingId, boolean>) => void;

  enterVehicle: (vehicleId: string) => void;
  enterVehicleAsPassenger: (vehicleId: string) => void;
  exitVehicle: (exitPos: [number, number, number]) => void;
  clearPendingExitPos: () => void;
  cycleVehicleCameraMode: () => void;
  updateVehicleTelemetry: (partial: Partial<VehicleTelemetry>) => void;
  triggerVehicleReset: () => void;

  setClockDisplay: (clock: CampusClockSnapshot) => void;
  setTimeScale: (scale: number) => void;
  openDialogue: (dialogue: ActiveDialogue) => void;
  closeDialogue: () => void;

  setFullscreen: (fullscreen: boolean) => void;
  setFps: (fps: number) => void;
  setStamina: (stamina: number) => void;
  setHealth: (health: number) => void;
  updateTelemetry: (partial: Partial<PlayerTelemetry>) => void;
}

export const SPAWN_POINT: [number, number, number] = [0, 2.2, 68];

const initialPrefs = loadPreferences();

export const useGameStore = create<GameState>((set, get) => ({
  phase: 'menu',
  loadingStage: 'idle',
  loadingProgress: 0,
  loadingMessage: 'Initializing campus engine...',
  loadingError: null,

  health: 100,
  maxHealth: 100,
  stamina: 100,
  maxStamina: 100,
  respawnCount: 0,
  respawnSignal: 0,
  telemetry: {
    position: SPAWN_POINT,
    speed: 0,
    isGrounded: true,
    isSprinting: false,
    zone: 'Main Entrance Gate',
  },

  ...initialPrefs,

  isMapOpen: false,
  mapDestination: null,
  activeInteractable: null,
  secondaryInteractable: null,
  interactionToast: null,

  doorStates: {},
  sittingState: null,
  currentInterior: {
    buildingId: null,
    buildingName: null,
    roomName: null,
    floor: 0,
  },
  loadedInteriors: {
    admin_block: false,
    boys_hostel_1: false,
    library: false,
    canteen: false,
  },

  playerMode: 'ON_FOOT',
  activeVehicleId: null,
  vehicleCameraMode: 'chase',
  vehicleTelemetry: {
    vehicleId: null,
    vehicleName: '',
    vehicleKind: 'motorcycle',
    speedKmh: 0,
    condition: 100,
    isBraking: false,
    isReversing: false,
    isDrifting: false,
    isDisabled: false,
    driveState: 'IDLE',
    gear: 0,
    rpmNorm: 0,
    surfaceLabel: 'Asphalt',
    isWet: false,
    canDismount: true,
  },
  vehicleResetSignal: 0,
  pendingExitPos: null,

  clockDisplay: formatCampusTime(liveCampusClock.totalMinutes),
  timeScale: liveCampusClock.timeScale,
  activeDialogue: null,

  isFullscreen: false,
  fps: 60,
  webglContextLost: false,
  webglRetryCount: 0,
  worldEntities: {},

  startGame: () =>
    set({
      phase: 'loading',
      loadingStage: 'engine_init',
      loadingProgress: 15,
      loadingMessage: 'Initializing 3D renderer & scene graph...',
      loadingError: null,
      health: 100,
      stamina: 100,
      isMapOpen: false,
      activeInteractable: null,
      secondaryInteractable: null,
      interactionToast: null,
    }),

  setLoadingProgress: (progress, message) =>
    set((state) => ({
      loadingProgress: Math.min(100, Math.max(0, progress)),
      loadingMessage: message ?? state.loadingMessage,
    })),

  setLoadingStage: (stage, progress, message) =>
    set({
      loadingStage: stage,
      loadingProgress: Math.min(100, Math.max(0, progress)),
      loadingMessage: message,
      loadingError: null,
    }),

  setLoadingError: (error) =>
    set({
      loadingStage: 'error',
      loadingError: error,
      loadingMessage: 'Initialization error',
    }),

  finishLoading: () =>
    set({
      phase: 'playing',
      loadingStage: 'ready',
      loadingProgress: 100,
      loadingMessage: 'Ready',
      loadingError: null,
    }),

  pauseGame: () =>
    set((state) =>
      state.phase === 'playing' ? { phase: 'paused', isMapOpen: false } : state
    ),

  resumeGame: () =>
    set((state) => (state.phase === 'paused' ? { phase: 'playing' } : state)),

  returnToMenu: () =>
    set({
      phase: 'menu',
      loadingProgress: 0,
      isMapOpen: false,
      activeInteractable: null,
      secondaryInteractable: null,
      interactionToast: null,
      sittingState: null,
      currentInterior: {
        buildingId: null,
        buildingName: null,
        roomName: null,
        floor: 0,
      },
    }),

  triggerRespawn: () =>
    set((state) => ({
      respawnSignal: state.respawnSignal + 1,
      respawnCount: state.respawnCount + 1,
      health: state.maxHealth,
      stamina: state.maxStamina,
      sittingState: null,
      currentInterior: {
        buildingId: null,
        buildingName: null,
        roomName: null,
        floor: 0,
      },
    })),

  setGraphicsQuality: (graphicsQuality) =>
    set((state) => {
      const next = { ...extractPrefs(state), graphicsQuality };
      savePreferences(next);
      return { graphicsQuality };
    }),

  setLowMemoryMode: (lowMemoryMode) =>
    set((state) => {
      const next = { ...extractPrefs(state), lowMemoryMode };
      savePreferences(next);
      return { lowMemoryMode };
    }),

  setWebglContextLost: (webglContextLost) => set({ webglContextLost }),

  triggerWebglRetry: () =>
    set((state) => ({
      webglContextLost: false,
      webglRetryCount: state.webglRetryCount + 1,
    })),

  setWeatherMode: (weatherMode) =>
    set((state) => {
      const next = { ...extractPrefs(state), weatherMode };
      savePreferences(next);
      return { weatherMode };
    }),

  setMouseSensitivity: (mouseSensitivity) =>
    set((state) => {
      const next = { ...extractPrefs(state), mouseSensitivity };
      savePreferences(next);
      return { mouseSensitivity };
    }),

  setInvertY: (invertY) =>
    set((state) => {
      const next = { ...extractPrefs(state), invertY };
      savePreferences(next);
      return { invertY };
    }),

  toggleReducedCameraMotion: () =>
    set((state) => {
      const reducedCameraMotion = !state.reducedCameraMotion;
      savePreferences({ ...extractPrefs(state), reducedCameraMotion });
      return { reducedCameraMotion };
    }),

  toggleFps: () =>
    set((state) => {
      const showFps = !state.showFps;
      savePreferences({ ...extractPrefs(state), showFps });
      return { showFps };
    }),

  toggleControls: () =>
    set((state) => {
      const showControls = !state.showControls;
      savePreferences({ ...extractPrefs(state), showControls });
      return { showControls };
    }),

  setMasterVolume: (masterVolume) =>
    set((state) => {
      const next = { ...extractPrefs(state), masterVolume };
      savePreferences(next);
      return { masterVolume };
    }),

  setSfxVolume: (sfxVolume) =>
    set((state) => {
      const next = { ...extractPrefs(state), sfxVolume };
      savePreferences(next);
      return { sfxVolume };
    }),

  setAmbienceVolume: (ambienceVolume) =>
    set((state) => {
      const next = { ...extractPrefs(state), ambienceVolume };
      savePreferences(next);
      return { ambienceVolume };
    }),

  setMusicVolume: (musicVolume) =>
    set((state) => {
      const next = { ...extractPrefs(state), musicVolume };
      savePreferences(next);
      return { musicVolume };
    }),

  toggleMute: () =>
    set((state) => {
      const isMuted = !state.isMuted;
      savePreferences({ ...extractPrefs(state), isMuted });
      return { isMuted };
    }),

  toggleMap: () => set((state) => ({ isMapOpen: !state.isMapOpen })),
  setMapOpen: (isMapOpen) => set({ isMapOpen }),
  setActiveInteractable: (activeInteractable, secondaryInteractable) =>
    set((state) => ({
      activeInteractable,
      secondaryInteractable:
        secondaryInteractable !== undefined ? secondaryInteractable : state.secondaryInteractable,
    })),
  setSecondaryInteractable: (secondaryInteractable) => set({ secondaryInteractable }),
  showInteractionToast: (title, body) => set({ interactionToast: { title, body } }),
  clearInteractionToast: () => set({ interactionToast: null }),

  toggleDoor: (doorId) => {
    const nextOpen = !get().doorStates[doorId];
    set((state) => ({
      doorStates: { ...state.doorStates, [doorId]: nextOpen },
    }));
    return nextOpen;
  },

  startSitting: (sittingState) => set({ sittingState }),

  standUp: () => {
    const prev = get().sittingState;
    if (prev) set({ sittingState: null });
    return prev;
  },

  setCurrentInterior: (currentInterior) => set({ currentInterior }),
  setLoadedInteriors: (loadedInteriors) => set({ loadedInteriors }),

  enterVehicle: (vehicleId) =>
    set({
      playerMode: 'DRIVING',
      activeVehicleId: vehicleId,
      sittingState: null,
      activeInteractable: null,
      secondaryInteractable: null,
      vehicleTelemetry: {
        vehicleId,
        vehicleName: '',
        vehicleKind: 'motorcycle',
        speedKmh: 0,
        condition: 100,
        isBraking: false,
        isReversing: false,
        isDrifting: false,
        isDisabled: false,
        driveState: 'IDLE',
        gear: 0,
        rpmNorm: 0,
        surfaceLabel: 'Asphalt',
        isWet: false,
        canDismount: true,
      },
    }),

  enterVehicleAsPassenger: (vehicleId) =>
    set({
      playerMode: 'PASSENGER',
      activeVehicleId: vehicleId,
      sittingState: null,
      activeInteractable: null,
      secondaryInteractable: null,
      vehicleTelemetry: {
        vehicleId,
        vehicleName: '',
        vehicleKind: 'motorcycle',
        speedKmh: 0,
        condition: 100,
        isBraking: false,
        isReversing: false,
        isDrifting: false,
        isDisabled: false,
        driveState: 'IDLE',
        gear: 0,
        rpmNorm: 0,
        surfaceLabel: 'Asphalt',
        isWet: false,
        canDismount: true,
      },
    }),

  exitVehicle: (exitPos) =>
    set({
      playerMode: 'ON_FOOT',
      activeVehicleId: null,
      vehicleCameraMode: 'chase',
      pendingExitPos: exitPos,
      vehicleTelemetry: {
        vehicleId: null,
        vehicleName: '',
        vehicleKind: 'motorcycle',
        speedKmh: 0,
        condition: 100,
        isBraking: false,
        isReversing: false,
        isDrifting: false,
        isDisabled: false,
        driveState: 'IDLE',
        gear: 0,
        rpmNorm: 0,
        surfaceLabel: 'Asphalt',
        isWet: false,
        canDismount: true,
      },
    }),

  clearPendingExitPos: () => set({ pendingExitPos: null }),

  cycleVehicleCameraMode: () =>
    set((state) => {
      const isCar = state.vehicleTelemetry.vehicleKind === 'car';
      const order: VehicleCameraMode[] = isCar
        ? ['chase', 'close', 'far', 'bumper', 'cockpit']
        : ['chase', 'close', 'far', 'bumper', 'rider'];
      const idx = order.indexOf(state.vehicleCameraMode);
      const next = order[(idx + 1) % order.length];
      return { vehicleCameraMode: next };
    }),

  updateVehicleTelemetry: (partial) =>
    set((state) => ({
      vehicleTelemetry: { ...state.vehicleTelemetry, ...partial },
    })),

  triggerVehicleReset: () =>
    set((state) => ({
      vehicleResetSignal: state.vehicleResetSignal + 1,
    })),

  setClockDisplay: (clockDisplay) => set({ clockDisplay }),
  setTimeScale: (timeScale) => {
    liveCampusClock.timeScale = timeScale;
    set({ timeScale });
  },
  openDialogue: (activeDialogue) => set({ activeDialogue }),
  closeDialogue: () => set({ activeDialogue: null }),

  setFullscreen: (isFullscreen) => set({ isFullscreen }),
  setMapDestination: (mapDestination) => set({ mapDestination }),
  setFps: (fps) => set({ fps }),
  setStamina: (stamina) => set({ stamina }),
  setHealth: (health) => set({ health }),
  updateTelemetry: (partial) =>
    set((state) => ({
      telemetry: { ...state.telemetry, ...partial },
    })),
}));
