import { create } from 'zustand';
import {
  AppearanceSummary,
  ChatMessagePayload,
  ConnectionStatus,
  GameMode,
  MultiplayerRaceSnapshot,
  RoomParticipantSummary,
  SharedWeatherMode,
  SupportedAnimState,
  VehicleSeatRole,
  VoiceChannel,
  VoiceConfigPayload,
  VoicePeerStatePayload,
} from '../../shared/multiplayer/types';
import { CoopStorySnapshot } from '../../shared/story/coopStoryTypes';
import { sanitizeInviteCode } from '../../shared/multiplayer/validation';
import { NpcSyncBuffer } from './npcSyncBuffer';
import { SnapshotBuffer } from './snapshotBuffer';
import { TrafficSyncBuffer, VehicleSyncBuffer } from './vehicleSyncBuffer';

export interface PeerVoiceEntry extends VoicePeerStatePayload {
  volume: number;
  muted: boolean;
  connectionState: string;
  iceType: string;
  rttMs: number;
  packetLossPct: number;
  bitrateKbps: number;
  audible: boolean;
}

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unavailable';

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

export const MAX_CHAT_HISTORY = 60;
export interface RemotePlayerMeta {
  playerId: string;
  displayName: string;
  appearanceId: string;
  appearance: AppearanceSummary;
  accentColor: string;
  pos: [number, number, number];
  yaw: number;
  animState: SupportedAnimState;
  connectionStatus: 'connected' | 'reconnecting';
  isPaused: boolean;
  pingMs: number;
  vehicleId?: string | null;
  seatRole?: VehicleSeatRole | null;
  interiorBuildingId?: string | null;
}

export interface RemoteDiagnosticEntry {
  playerId: string;
  displayName: string;
  pos: [number, number, number];
  animState: SupportedAnimState;
  bufferSize: number;
  isPaused: boolean;
  connectionStatus: 'connected' | 'reconnecting';
}

/**
 * High-frequency mutable runtime shared with useFrame loops (zero per-frame React re-renders).
 */
export const liveMultiplayerRuntime = {
  snapshotBuffer: new SnapshotBuffer(),
  npcSyncBuffer: new NpcSyncBuffer(),
  vehicleSyncBuffer: new VehicleSyncBuffer(),
  trafficSyncBuffer: new TrafficSyncBuffer(),
  remoteMeta: new Map<string, RemotePlayerMeta>(),
  seats: {} as Record<string, string | null>,
  pendingSpawnPos: null as [number, number, number] | null,
  pendingCorrectionPos: null as [number, number, number] | null,
  pendingSeatMeta: new Map<string, { title: string; description: string }>(),
  lastAckSeq: 0,
  simMinutes: 8 * 60 + 30,
  weatherMode: 'clear' as SharedWeatherMode,
};

function resolveDefaultServerUrl(): string {
  try {
    const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env
      ?.VITE_MULTIPLAYER_URL;
    if (envUrl && envUrl.trim().length > 0) {
      return envUrl.trim();
    }
    if (typeof window !== 'undefined' && window.location) {
      const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
      const host = window.location.hostname || 'localhost';
      return `${proto}//${host}:3001`;
    }
  } catch {
    // Headless test fallback
  }
  return 'http://localhost:3001';
}

function detectInviteCodeFromUrl(): string {
  try {
    if (typeof window === 'undefined' || !window.location) return '';
    const params = new URLSearchParams(window.location.search);
    const code = sanitizeInviteCode(params.get('room'));
    return code ?? '';
  } catch {
    return '';
  }
}

export interface MultiplayerStoreState {
  mode: GameMode;
  connectionStatus: ConnectionStatus;
  serverUrl: string;
  roomId: string | null;
  inviteCode: string | null;
  hostPlayerId: string | null;
  localPlayerId: string | null;
  participants: RoomParticipantSummary[];
  errorMessage: string | null;
  modalOpen: boolean;
  pendingInviteCode: string;
  localVehicleId: string | null;
  localSeatRole: VehicleSeatRole | null;
  activeRace: MultiplayerRaceSnapshot | null;
  raceModalOpen: boolean;
  raceHubId: string | null;
  coopStory: CoopStorySnapshot | null;

  // M5 Text Chat & Quick Comms
  chatMessages: ChatMessagePayload[];
  unreadChatCount: number;
  chatOpen: boolean;
  chatVisible: boolean;
  chatLastActivityMs: number;
  quickCommOpen: boolean;
  mutedChatPlayerIds: string[];
  chatMsgPerSec: number;

  // M5 Voice Communication
  voiceConfig: VoiceConfigPayload | null;
  voiceEnabled: boolean;
  voiceChannel: VoiceChannel;
  pttActive: boolean;
  openMic: boolean;
  micMuted: boolean;
  micPermission: MicPermissionState;
  voiceError: string | null;
  localSpeaking: boolean;
  incomingVoiceVolume: number;
  hearingRadiusM: number;
  duckingEnabled: boolean;
  selectedMicId: string;
  selectedSpeakerId: string;
  availableMics: AudioDeviceOption[];
  availableSpeakers: AudioDeviceOption[];
  peerVoiceStates: Record<string, PeerVoiceEntry>;
  voiceAudioNodeCount: number;

  // Network telemetry (1 Hz throttled)
  pingMs: number;
  snapshotHz: number;
  inMsgPerSec: number;
  outMsgPerSec: number;
  approxRxKbps: number;
  approxTxKbps: number;
  serverAvgTickMs: number;
  serverNpcSimMs: number;
  serverVehicleSimMs: number;
  serverTrafficSimMs: number;
  interpBufferSize: number;
  npcBufferSize: number;
  remoteDiagnostics: RemoteDiagnosticEntry[];

  setModalOpen: (open: boolean) => void;
  setPendingInviteCode: (code: string) => void;
  setServerUrl: (url: string) => void;
  setConnectionStatus: (status: ConnectionStatus, errorMessage?: string | null) => void;
  setJoinedSession: (params: {
    roomId: string;
    inviteCode: string;
    hostPlayerId: string;
    localPlayerId: string;
    participants: RoomParticipantSummary[];
  }) => void;
  setRoomParticipants: (hostPlayerId: string, participants: RoomParticipantSummary[]) => void;
  setLocalVehicleSeat: (vehicleId: string | null, seatRole: VehicleSeatRole | null) => void;
  openRaceModal: (hubId?: string | null) => void;
  closeRaceModal: () => void;
  setActiveRace: (race: MultiplayerRaceSnapshot | null) => void;
  setChatOpen: (open: boolean) => void;
  setChatVisible: (visible: boolean) => void;
  setQuickCommOpen: (open: boolean) => void;
  appendChatMessage: (msg: ChatMessagePayload) => void;
  toggleMuteChatPlayer: (playerId: string) => void;
  setVoiceConfig: (cfg: VoiceConfigPayload | null) => void;
  setVoiceStatePatch: (patch: Partial<Pick<
    MultiplayerStoreState,
    | 'voiceEnabled'
    | 'voiceChannel'
    | 'pttActive'
    | 'openMic'
    | 'micMuted'
    | 'micPermission'
    | 'voiceError'
    | 'localSpeaking'
    | 'incomingVoiceVolume'
    | 'hearingRadiusM'
    | 'duckingEnabled'
    | 'selectedMicId'
    | 'selectedSpeakerId'
    | 'availableMics'
    | 'availableSpeakers'
    | 'voiceAudioNodeCount'
    | 'chatMsgPerSec'
  >>) => void;
  upsertPeerVoiceState: (peer: VoicePeerStatePayload) => void;
  updatePeerVoiceMetrics: (playerId: string, patch: Partial<PeerVoiceEntry>) => void;
  removePeerVoiceState: (playerId: string) => void;
  setPeerVoiceVolume: (playerId: string, volume: number) => void;
  togglePeerVoiceMuted: (playerId: string) => void;
  updateNetworkMetrics: (metrics: {
    pingMs: number;
    snapshotHz: number;
    inMsgPerSec: number;
    outMsgPerSec: number;
    approxRxKbps: number;
    approxTxKbps: number;
    serverAvgTickMs: number;
    serverNpcSimMs: number;
    serverVehicleSimMs: number;
    serverTrafficSimMs: number;
    interpBufferSize: number;
    npcBufferSize: number;
    remoteDiagnostics: RemoteDiagnosticEntry[];
  }) => void;
  setCoopStory: (coop: CoopStorySnapshot | null) => void;
  resetToSolo: () => void;
}

const initialCode = detectInviteCodeFromUrl();

export const useMultiplayerStore = create<MultiplayerStoreState>((set) => ({
  mode: 'solo',
  connectionStatus: 'disconnected',
  serverUrl: resolveDefaultServerUrl(),
  roomId: null,
  inviteCode: null,
  hostPlayerId: null,
  localPlayerId: null,
  participants: [],
  errorMessage: null,
  modalOpen: initialCode.length > 0,
  pendingInviteCode: initialCode,
  localVehicleId: null,
  localSeatRole: null,
  activeRace: null,
  raceModalOpen: false,
  raceHubId: null,
  coopStory: null,

  chatMessages: [],
  unreadChatCount: 0,
  chatOpen: false,
  chatVisible: true,
  chatLastActivityMs: 0,
  quickCommOpen: false,
  mutedChatPlayerIds: [],
  chatMsgPerSec: 0,

  voiceConfig: null,
  voiceEnabled: false,
  voiceChannel: 'nearby',
  pttActive: false,
  openMic: false,
  micMuted: false,
  micPermission: 'prompt',
  voiceError: null,
  localSpeaking: false,
  incomingVoiceVolume: 1.0,
  hearingRadiusM: 42,
  duckingEnabled: true,
  selectedMicId: '',
  selectedSpeakerId: '',
  availableMics: [],
  availableSpeakers: [],
  peerVoiceStates: {},
  voiceAudioNodeCount: 0,

  pingMs: 0,
  snapshotHz: 0,
  inMsgPerSec: 0,
  outMsgPerSec: 0,
  approxRxKbps: 0,
  approxTxKbps: 0,
  serverAvgTickMs: 0,
  serverNpcSimMs: 0,
  serverVehicleSimMs: 0,
  serverTrafficSimMs: 0,
  interpBufferSize: 0,
  npcBufferSize: 0,
  remoteDiagnostics: [],

  setModalOpen: (open) => set({ modalOpen: open, errorMessage: null }),
  setPendingInviteCode: (code) => set({ pendingInviteCode: code.toUpperCase().slice(0, 6) }),
  setServerUrl: (url) => set({ serverUrl: url }),
  setConnectionStatus: (connectionStatus, errorMessage = null) =>
    set({ connectionStatus, errorMessage }),
  setJoinedSession: (params) =>
    set({
      mode: 'multiplayer',
      connectionStatus: 'connected',
      roomId: params.roomId,
      inviteCode: params.inviteCode,
      hostPlayerId: params.hostPlayerId,
      localPlayerId: params.localPlayerId,
      participants: params.participants,
      errorMessage: null,
      modalOpen: false,
    }),
  setRoomParticipants: (hostPlayerId, participants) =>
    set({ hostPlayerId, participants }),
  setLocalVehicleSeat: (localVehicleId, localSeatRole) =>
    set({ localVehicleId, localSeatRole }),
  openRaceModal: (hubId = null) => set({ raceModalOpen: true, raceHubId: hubId ?? null }),
  closeRaceModal: () => set({ raceModalOpen: false }),
  setActiveRace: (activeRace) => set({ activeRace }),
  setChatOpen: (chatOpen) =>
    set((s) => ({
      chatOpen,
      chatVisible: chatOpen ? true : s.chatVisible,
      unreadChatCount: chatOpen ? 0 : s.unreadChatCount,
      chatLastActivityMs: chatOpen ? Date.now() : s.chatLastActivityMs,
      quickCommOpen: chatOpen ? false : s.quickCommOpen,
    })),
  setChatVisible: (chatVisible) => set({ chatVisible }),
  setQuickCommOpen: (quickCommOpen) =>
    set((s) => ({
      quickCommOpen,
      chatOpen: quickCommOpen ? false : s.chatOpen,
    })),
  appendChatMessage: (msg) =>
    set((s) => {
      if (msg.senderPlayerId && s.mutedChatPlayerIds.includes(msg.senderPlayerId)) {
        return s;
      }
      const next = [...s.chatMessages, msg];
      if (next.length > MAX_CHAT_HISTORY) {
        next.splice(0, next.length - MAX_CHAT_HISTORY);
      }
      return {
        chatMessages: next,
        unreadChatCount: s.chatOpen ? 0 : s.unreadChatCount + 1,
        chatLastActivityMs: Date.now(),
      };
    }),
  toggleMuteChatPlayer: (playerId) =>
    set((s) => {
      const exists = s.mutedChatPlayerIds.includes(playerId);
      return {
        mutedChatPlayerIds: exists
          ? s.mutedChatPlayerIds.filter((id) => id !== playerId)
          : [...s.mutedChatPlayerIds, playerId],
      };
    }),
  setVoiceConfig: (voiceConfig) =>
    set({
      voiceConfig,
    }),
  setVoiceStatePatch: (patch) => set(patch),
  upsertPeerVoiceState: (peer) =>
    set((s) => {
      const prev = s.peerVoiceStates[peer.playerId];
      return {
        peerVoiceStates: {
          ...s.peerVoiceStates,
          [peer.playerId]: {
            volume: prev?.volume ?? 1,
            muted: prev?.muted ?? false,
            connectionState: prev?.connectionState ?? 'new',
            iceType: prev?.iceType ?? 'none',
            rttMs: prev?.rttMs ?? 0,
            packetLossPct: prev?.packetLossPct ?? 0,
            bitrateKbps: prev?.bitrateKbps ?? 0,
            audible: prev?.audible ?? false,
            ...peer,
          },
        },
      };
    }),
  updatePeerVoiceMetrics: (playerId, patch) =>
    set((s) => {
      const prev = s.peerVoiceStates[playerId];
      if (!prev) return s;
      return {
        peerVoiceStates: {
          ...s.peerVoiceStates,
          [playerId]: { ...prev, ...patch },
        },
      };
    }),
  removePeerVoiceState: (playerId) =>
    set((s) => {
      if (!s.peerVoiceStates[playerId]) return s;
      const next = { ...s.peerVoiceStates };
      delete next[playerId];
      return { peerVoiceStates: next };
    }),
  setPeerVoiceVolume: (playerId, volume) =>
    set((s) => {
      const prev = s.peerVoiceStates[playerId];
      if (!prev) return s;
      return {
        peerVoiceStates: {
          ...s.peerVoiceStates,
          [playerId]: { ...prev, volume: Math.max(0, Math.min(1.5, volume)) },
        },
      };
    }),
  togglePeerVoiceMuted: (playerId) =>
    set((s) => {
      const prev = s.peerVoiceStates[playerId];
      if (!prev) return s;
      return {
        peerVoiceStates: {
          ...s.peerVoiceStates,
          [playerId]: { ...prev, muted: !prev.muted },
        },
      };
    }),
  updateNetworkMetrics: (metrics) => set(metrics),
  setCoopStory: (coopStory) => set({ coopStory }),
  resetToSolo: () => {
    liveMultiplayerRuntime.snapshotBuffer.clear();
    liveMultiplayerRuntime.npcSyncBuffer.clear();
    liveMultiplayerRuntime.vehicleSyncBuffer.clear();
    liveMultiplayerRuntime.trafficSyncBuffer.clear();
    liveMultiplayerRuntime.remoteMeta.clear();
    liveMultiplayerRuntime.seats = {};
    liveMultiplayerRuntime.pendingSpawnPos = null;
    liveMultiplayerRuntime.pendingCorrectionPos = null;
    liveMultiplayerRuntime.lastAckSeq = 0;
    set({
      mode: 'solo',
      connectionStatus: 'disconnected',
      roomId: null,
      inviteCode: null,
      hostPlayerId: null,
      localPlayerId: null,
      participants: [],
      errorMessage: null,
      localVehicleId: null,
      localSeatRole: null,
      activeRace: null,
      raceModalOpen: false,
      raceHubId: null,
      coopStory: null,
      chatMessages: [],
      unreadChatCount: 0,
      chatOpen: false,
      chatVisible: true,
      chatLastActivityMs: 0,
      quickCommOpen: false,
      mutedChatPlayerIds: [],
      chatMsgPerSec: 0,
      voiceConfig: null,
      voiceEnabled: false,
      pttActive: false,
      micMuted: false,
      voiceError: null,
      localSpeaking: false,
      peerVoiceStates: {},
      voiceAudioNodeCount: 0,
      pingMs: 0,
      snapshotHz: 0,
      inMsgPerSec: 0,
      outMsgPerSec: 0,
      approxRxKbps: 0,
      approxTxKbps: 0,
      serverAvgTickMs: 0,
      serverNpcSimMs: 0,
      serverVehicleSimMs: 0,
      serverTrafficSimMs: 0,
      interpBufferSize: 0,
      npcBufferSize: 0,
      remoteDiagnostics: [],
    });
  },
}));
