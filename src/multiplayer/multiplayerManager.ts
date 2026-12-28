import { io, Socket } from 'socket.io-client';
import {
  CLIENT_EVENTS,
  CLIENT_SEND_HZ,
  MULTIPLAYER_PROTOCOL_VERSION,
  RECONCILE_THRESHOLD_M,
  SERVER_EVENTS,
} from '../../shared/multiplayer/protocol';
import {
  AppearanceSummary,
  ChatMessagePayload,
  CreateRoomRequest,
  JoinRoomRequest,
  MultiplayerErrorPayload,
  MultiplayerRacePhase,
  MultiplayerRaceSnapshot,
  PlayerInputStateUpdate,
  PongResponsePayload,
  QuickCommPresetId,
  ReconnectRoomRequest,
  RoomJoinedPayload,
  RoomUpdatedPayload,
  SharedWeatherMode,
  VehicleDismountAckPayload,
  VehicleDriverInputPayload,
  VehicleHornBroadcastPayload,
  VehicleMountAckPayload,
  VehicleSeatRole,
  VoiceChannel,
  VoiceConfigPayload,
  VoiceIcePayload,
  VoicePeerStatePayload,
  VoiceSdpPayload,
  WorldInteractionAckPayload,
  WorldNpcDialoguePayload,
  WorldSnapshotPayload,
} from '../../shared/multiplayer/types';
import { voiceManager } from './voiceManager';
import { combatPrediction, useCombatNetwork } from './combatNetworkStore';
import type { CombatSnapshot } from '../../shared/combat/network';
import type { CombatInput } from '../../shared/combat/engine';
import type { CoopStoryActionRequest, CoopStorySnapshot } from '../../shared/story/coopStoryTypes';
import { SHARED_SEATS } from '../../shared/multiplayer/campusInteractables';
import { sanitizeInviteCode } from '../../shared/multiplayer/validation';
import { formatCampusTime, liveCampusClock } from '../simulation/campusClock';
import { audioManager } from '../audio/audioManager';
import { useProgressionStore } from '../missions/progressionStore';
import { inputManager } from '../input/inputManager';
import { livePlayerTransform, useGameStore } from '../state/gameStore';
import { liveRaceRuntime } from '../racing/raceStore';
import { RACE_TRACKS } from '../racing/raceTracks';
import { useCharacterStore } from '../character/characterStore';
import {
  liveMultiplayerRuntime,
  RemoteDiagnosticEntry,
  useMultiplayerStore,
} from './multiplayerStore';

const RECONNECT_STORAGE_KEY = 'gec_odyssey_mp_session_v1';

interface SavedReconnectSession {
  serverUrl: string;
  roomId: string;
  playerId: string;
  reconnectToken: string;
  savedAtMs: number;
}

function saveReconnectSession(rec: SavedReconnectSession): void {
  try {
    sessionStorage.setItem(RECONNECT_STORAGE_KEY, JSON.stringify(rec));
  } catch {
    // ignore storage errors
  }
}

export function loadSavedReconnectSession(): SavedReconnectSession | null {
  try {
    const raw = sessionStorage.getItem(RECONNECT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedReconnectSession>;
    if (
      typeof parsed.serverUrl === 'string' &&
      typeof parsed.roomId === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.reconnectToken === 'string' &&
      typeof parsed.savedAtMs === 'number'
    ) {
      return parsed as SavedReconnectSession;
    }
  } catch {
    // ignore
  }
  return null;
}

function clearSavedReconnectSession(): void {
  try {
    sessionStorage.removeItem(RECONNECT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function buildAppearanceSummary(): AppearanceSummary {
  const a = useCharacterStore.getState().appearance;
  return {
    gender: a.gender,
    hairStyle: a.hairStyle,
    hairColor: a.hairColor,
    skinColor: a.skinColor,
    topStyle: a.topStyle,
    topColor: a.topColor,
    bottomStyle: a.bottomStyle,
    bottomColor: a.bottomColor,
    shoeColor: a.shoeColor,
    backpackStyle: a.backpackStyle,
    backpackColor: a.backpackColor,
  };
}

class MultiplayerManager {
  private socket: Socket | null = null;
  private combatAudioSeen = new Set<string>();
  private seqCounter = 0;
  private lastSendAtMs = 0;
  private lastClockHudSyncMs = 0;

  private pingTimer: number | null = null;
  private metricsTimer: number | null = null;

  private inMsgCount = 0;
  private outMsgCount = 0;
  private snapCount = 0;
  private rxBytes = 0;
  private txBytes = 0;
  private serverAvgTickMs = 0;
  private serverNpcSimMs = 0;
  private serverVehicleSimMs = 0;
  private serverTrafficSimMs = 0;
  private vehicleSeqCounter = 0;
  private lastVehicleSendAtMs = 0;
  private lastResyncReqAtMs = 0;
  private lastRacePhase: MultiplayerRacePhase = 'AVAILABLE';
  private chatMsgCount = 0;

  constructor() {
    voiceManager.setSignalingSender({
      sendVoiceJoin: (channel) => this.sendVoiceJoin(channel),
      sendVoiceLeave: () => this.sendVoiceLeave(),
      sendVoiceState: (state) => this.sendVoiceState(state),
      sendVoiceOffer: (toPlayerId, sdp) => this.sendVoiceOffer(toPlayerId, sdp),
      sendVoiceAnswer: (toPlayerId, sdp) => this.sendVoiceAnswer(toPlayerId, sdp),
      sendVoiceIce: (toPlayerId, candidate) => this.sendVoiceIce(toPlayerId, candidate),
    });
  }
  private lastRaceCountdownSec = -1;
  private currentPingMs = 0;

  private pendingAction: (() => void) | null = null;

  public getSeq(): number {
    return this.seqCounter;
  }

  public createRoom(displayName: string): void {
    const store = useMultiplayerStore.getState();
    const socket = this.ensureSocket(store.serverUrl);
    store.setConnectionStatus('connecting', null);

    const payload: CreateRoomRequest = {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      displayName,
      appearance: buildAppearanceSummary(),
    };
    this.runWhenConnected(socket, () => {
      this.emitTracked(socket, CLIENT_EVENTS.ROOM_CREATE, payload);
    });
  }

  public joinRoom(inviteCode: string, displayName: string): void {
    const clean = sanitizeInviteCode(inviteCode);
    if (!clean) {
      useMultiplayerStore.getState().setConnectionStatus('error', 'Enter a valid 6-character invite code.');
      return;
    }
    const store = useMultiplayerStore.getState();
    const socket = this.ensureSocket(store.serverUrl);
    store.setConnectionStatus('connecting', null);

    const payload: JoinRoomRequest = {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      inviteCode: clean,
      displayName,
      appearance: buildAppearanceSummary(),
    };
    this.runWhenConnected(socket, () => {
      this.emitTracked(socket, CLIENT_EVENTS.ROOM_JOIN, payload);
    });
  }

  public tryReconnectSavedSession(): boolean {
    const saved = loadSavedReconnectSession();
    if (!saved) return false;
    // Do not attempt stale tokens older than 2 minutes
    if (Date.now() - saved.savedAtMs > 120_000) {
      clearSavedReconnectSession();
      return false;
    }

    const store = useMultiplayerStore.getState();
    store.setServerUrl(saved.serverUrl);
    store.setConnectionStatus('reconnecting', null);
    const socket = this.ensureSocket(saved.serverUrl);
    const payload: ReconnectRoomRequest = {
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      roomId: saved.roomId,
      playerId: saved.playerId,
      reconnectToken: saved.reconnectToken,
    };
    this.runWhenConnected(socket, () => {
      this.emitTracked(socket, CLIENT_EVENTS.ROOM_RECONNECT, payload);
    });
    return true;
  }

  public leaveRoom(returnToMainMenu = false): void {
    useCombatNetwork.getState().setSnapshot(null);
    clearSavedReconnectSession();
    this.pendingAction = null;
    if (this.socket) {
      if (this.socket.connected) {
        this.emitTracked(this.socket, CLIENT_EVENTS.ROOM_LEAVE, {});
      }
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.stopTimers();
    voiceManager.disposeAll();
    useMultiplayerStore.getState().resetToSolo();
    if (returnToMainMenu) {
      useGameStore.getState().returnToMenu();
    }
  }

  public sendPlayerUpdate(update: Omit<PlayerInputStateUpdate, 'seq' | 'clientTimeMs'>): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;

    const nowMs = performance.now();
    const minIntervalMs = 1000 / CLIENT_SEND_HZ;
    if (nowMs - this.lastSendAtMs < minIntervalMs - 2) {
      return;
    }
    this.lastSendAtMs = nowMs;
    this.seqCounter += 1;

    const payload: PlayerInputStateUpdate = {
      ...update,
      seq: this.seqCounter,
      clientTimeMs: Date.now(),
    };
    this.emitTracked(this.socket, CLIENT_EVENTS.PLAYER_UPDATE, payload);
  }

  public sendDoorToggle(doorId: string): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.WORLD_TOGGLE_DOOR, { doorId });
  }

  public sendSetWeather(weatherMode: SharedWeatherMode): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.WORLD_SET_WEATHER, { weatherMode });
  }

  public sendCoopStoryAction(action: CoopStoryActionRequest): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.COOP_STORY_ACTION, action);
  }

  public sendSitRequest(seatId: string): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.WORLD_SIT_REQUEST, { seatId });
  }

  public sendStandRequest(): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.WORLD_STAND_REQUEST, {});
  }

  public sendNpcInteract(npcId: string): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.WORLD_NPC_INTERACT, { npcId });
  }

  public sendVehicleMountRequest(vehicleId: string, seatRole: VehicleSeatRole | 'auto' = 'auto'): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.VEHICLE_MOUNT_REQUEST, { vehicleId, seatRole });
  }

  public sendVehicleDismountRequest(): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.VEHICLE_DISMOUNT_REQUEST, {});
  }

  public sendVehicleDriverInput(
    update: Omit<VehicleDriverInputPayload, 'seq' | 'clientTimeMs'>
  ): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    const nowMs = performance.now();
    if (nowMs - this.lastVehicleSendAtMs < 1000 / CLIENT_SEND_HZ - 4) {
      return;
    }
    this.lastVehicleSendAtMs = nowMs;
    this.vehicleSeqCounter += 1;
    const payload: VehicleDriverInputPayload = {
      ...update,
      seq: this.vehicleSeqCounter,
      clientTimeMs: Date.now(),
    };
    this.emitTracked(this.socket, CLIENT_EVENTS.VEHICLE_DRIVER_INPUT, payload);
  }

  public sendVehicleResetRequest(vehicleId: string): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.VEHICLE_RESET_REQUEST, { vehicleId });
  }

  public sendVehicleHorn(vehicleId: string): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.VEHICLE_HORN, { vehicleId });
  }

  // ---------------------------------------------------------------------------
  // M5: Text Chat, Quick Communication & WebRTC Voice Signaling
  // ---------------------------------------------------------------------------
  public sendChatMessage(channel: 'group' | 'nearby', text: string): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.CHAT_SEND, { channel, text: trimmed });
  }

  public sendQuickComm(presetId: QuickCommPresetId): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.QUICK_COMM_SEND, { presetId });
  }

  public sendVoiceJoin(channel: VoiceChannel): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.VOICE_JOIN, { channel });
  }

  public sendVoiceLeave(): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.VOICE_LEAVE, {});
  }

  public sendVoiceState(state: {
    channel: VoiceChannel;
    isMuted: boolean;
    isSpeaking: boolean;
  }): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.VOICE_STATE, state);
  }

  public sendVoiceOffer(targetPlayerId: string, sdp: RTCSessionDescriptionInit): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.VOICE_OFFER, { targetPlayerId, sdp });
  }

  public sendVoiceAnswer(targetPlayerId: string, sdp: RTCSessionDescriptionInit): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.VOICE_ANSWER, { targetPlayerId, sdp });
  }

  public sendVoiceIce(targetPlayerId: string, candidate: RTCIceCandidateInit): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.VOICE_ICE, { targetPlayerId, candidate });
  }

  public requestWorldResync(): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    const nowMs = performance.now();
    if (nowMs - this.lastResyncReqAtMs < 1000) return;
    this.lastResyncReqAtMs = nowMs;
    this.emitTracked(this.socket, CLIENT_EVENTS.WORLD_RESYNC_REQUEST, {});
  }

  public sendRaceCreate(raceId: string, lapCount?: number, vehicleId?: string): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.RACE_CREATE, { raceId, lapCount, vehicleId });
  }

  public sendCombat(event: 'challenge' | 'accept' | 'decline' | 'cancel' | 'rematch', targetPlayerId?: string): void {
    if (!this.socket?.connected || useMultiplayerStore.getState().mode !== 'multiplayer') return;
    const name = { challenge: CLIENT_EVENTS.COMBAT_CHALLENGE, accept: CLIENT_EVENTS.COMBAT_ACCEPT,
      decline: CLIENT_EVENTS.COMBAT_DECLINE, cancel: CLIENT_EVENTS.COMBAT_CANCEL,
      rematch: CLIENT_EVENTS.COMBAT_REMATCH }[event];
    this.emitTracked(this.socket, name, event === 'challenge' ? { targetPlayerId } : {});
  }
  public sendCombatInput(input: CombatInput): void {
    if (!this.socket?.connected || useMultiplayerStore.getState().mode !== 'multiplayer') return;
    this.emitTracked(this.socket, CLIENT_EVENTS.COMBAT_INPUT, input);
  }

  public sendRaceJoin(vehicleId?: string): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.RACE_JOIN, { vehicleId });
  }

  public sendRaceReady(ready: boolean): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.RACE_READY, { ready });
  }

  public sendRaceStart(): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.RACE_START, {});
  }

  public sendRaceLeave(): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.RACE_LEAVE, {});
  }

  public sendRaceCancel(): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.RACE_CANCEL, {});
  }

  public sendRaceRematch(): void {
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !this.socket || !this.socket.connected) return;
    this.emitTracked(this.socket, CLIENT_EVENTS.RACE_REMATCH, {});
  }

  private syncRaceState(race: MultiplayerRaceSnapshot | null): void {
    const store = useMultiplayerStore.getState();
    store.setActiveRace(race);

    const localId = store.localPlayerId;
    const me = race && localId ? race.participants.find((p) => p.playerId === localId) : undefined;
    const prevPhase = this.lastRacePhase;
    const nextPhase: MultiplayerRacePhase = race?.phase ?? 'AVAILABLE';
    this.lastRacePhase = nextPhase;

    if (!race || nextPhase === 'AVAILABLE' || !me) {
      liveRaceRuntime.active = false;
      liveRaceRuntime.isCountdown = false;
      liveRaceRuntime.freezePlayerVehicle = false;
      liveRaceRuntime.activeRaceId = null;
      liveRaceRuntime.forceNightMode = false;
      this.lastRaceCountdownSec = -1;
      if (race?.cancelReason && prevPhase !== 'AVAILABLE') {
        useGameStore.getState().showInteractionToast('Race Ended', race.cancelReason);
      }
      return;
    }

    const inLiveRace = nextPhase === 'COUNTDOWN' || nextPhase === 'RACING';
    liveRaceRuntime.active = inLiveRace;
    liveRaceRuntime.isCountdown = nextPhase === 'COUNTDOWN';
    liveRaceRuntime.freezePlayerVehicle = nextPhase === 'COUNTDOWN';
    liveRaceRuntime.activeRaceId = inLiveRace ? race.raceId : null;
    liveRaceRuntime.forceNightMode = inLiveRace && race.isNight;
    liveRaceRuntime.elapsedMs = race.elapsedMs;

    if (inLiveRace) {
      const gs = useGameStore.getState();
      if (gs.activeVehicleId !== me.vehicleId || gs.playerMode !== 'DRIVING') {
        store.setLocalVehicleSeat(me.vehicleId, 'driver');
        gs.enterVehicle(me.vehicleId);
      }
      if (nextPhase === 'COUNTDOWN' && prevPhase !== 'COUNTDOWN') {
        store.closeRaceModal();
        const track = RACE_TRACKS[race.trackId];
        const slot = track?.startingGrid[me.gridSlot % track.startingGrid.length];
        if (slot) {
          liveRaceRuntime.pendingPlayerGridPos = { x: slot.x, y: 0.72, z: slot.z, yaw: slot.yaw };
        }
      }
      if (nextPhase === 'COUNTDOWN' && race.countdownSec !== this.lastRaceCountdownSec) {
        this.lastRaceCountdownSec = race.countdownSec;
        if (race.countdownSec > 0) audioManager.playRaceCountdown(race.countdownSec);
      }
      if (nextPhase === 'RACING' && prevPhase === 'COUNTDOWN') {
        this.lastRaceCountdownSec = -1;
        audioManager.playRaceCountdown(0);
      }
    } else if (nextPhase === 'RESULTS' || nextPhase === 'FINISHED') {
      if (prevPhase === 'RACING') {
        audioManager.playRaceFinish(me.rank === 1);
      }
      store.openRaceModal(null);
    }
  }

  private runWhenConnected(socket: Socket, action: () => void): void {
    if (socket.connected) {
      action();
    } else {
      this.pendingAction = action;
      socket.connect();
    }
  }

  private ensureSocket(serverUrl: string): Socket {
    if (this.socket) {
      return this.socket;
    }

    const socket = io(serverUrl, {
      autoConnect: false,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 4000,
      timeout: 6000,
    });

    socket.on('connect', () => {
      if (this.pendingAction) {
        const fn = this.pendingAction;
        this.pendingAction = null;
        fn();
        return;
      }

      // Automatic reconnect using stored tab session token
      const store = useMultiplayerStore.getState();
      if (store.mode === 'multiplayer') {
        const saved = loadSavedReconnectSession();
        if (saved && saved.roomId === store.roomId) {
          this.emitTracked(socket, CLIENT_EVENTS.ROOM_RECONNECT, {
            protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
            roomId: saved.roomId,
            playerId: saved.playerId,
            reconnectToken: saved.reconnectToken,
          } satisfies ReconnectRoomRequest);
        }
      }
    });

    socket.on('connect_error', (err) => {
      const store = useMultiplayerStore.getState();
      if (store.mode === 'multiplayer') {
        store.setConnectionStatus('reconnecting', 'Reconnecting to campus server...');
      } else {
        this.pendingAction = null;
        store.setConnectionStatus(
          'error',
          err?.message ? `Unable to reach server (${err.message})` : 'Unable to reach multiplayer server.'
        );
      }
    });

    socket.on('disconnect', () => {
      useCombatNetwork.getState().setSnapshot(null);
      const store = useMultiplayerStore.getState();
      if (store.mode === 'multiplayer') {
        store.setConnectionStatus('reconnecting', 'Connection lost — attempting to reconnect...');
      }
    });

    socket.on(SERVER_EVENTS.ROOM_JOINED, (payload: RoomJoinedPayload) => {
      this.inMsgCount += 1;
      saveReconnectSession({
        serverUrl: useMultiplayerStore.getState().serverUrl,
        roomId: payload.roomId,
        playerId: payload.playerId,
        reconnectToken: payload.reconnectToken,
        savedAtMs: Date.now(),
      });

      this.seqCounter = 0;
      liveMultiplayerRuntime.snapshotBuffer.clear();
      liveMultiplayerRuntime.npcSyncBuffer.clear();
      liveMultiplayerRuntime.remoteMeta.clear();
      liveMultiplayerRuntime.seats = { ...payload.seats };
      liveMultiplayerRuntime.pendingSpawnPos = payload.spawnPos;
      liveMultiplayerRuntime.simMinutes = payload.simMinutes;
      liveMultiplayerRuntime.weatherMode = payload.weatherMode;

      // Seed full server NPC snapshot immediately so late joiners & reconnectors match campus state
      if (Array.isArray(payload.npcs) && payload.npcs.length > 0) {
        liveMultiplayerRuntime.npcSyncBuffer.seedFull(payload.npcs, Date.now(), performance.now());
      }
      if (Array.isArray(payload.vehicles) && payload.vehicles.length > 0) {
        liveMultiplayerRuntime.vehicleSyncBuffer.seedFull(payload.vehicles, Date.now(), performance.now());
      }
      if (Array.isArray(payload.traffic) && payload.traffic.length > 0) {
        liveMultiplayerRuntime.trafficSyncBuffer.seedFull(payload.traffic, Date.now(), performance.now());
      }
      if (payload.raceState !== undefined) {
        this.syncRaceState(payload.raceState ?? null);
      }
      if (payload.coopStory) {
        useMultiplayerStore.getState().setCoopStory(payload.coopStory);
      }

      // Seed remoteMeta static appearance/identity from RoomParticipantSummary
      for (const part of payload.participants) {
        if (part.playerId === payload.playerId) continue;
        liveMultiplayerRuntime.remoteMeta.set(part.playerId, {
          playerId: part.playerId,
          displayName: part.displayName,
          appearanceId: part.appearanceId,
          appearance: part.appearance,
          accentColor: part.accentColor,
          pos: [0, 2.2, 68],
          yaw: 0,
          animState: 'idle',
          connectionStatus: part.connectionStatus,
          isPaused: part.isPaused,
          pingMs: part.pingMs,
        });
      }

      // Sync shared campus time, weather, and doors before entering campus
      liveCampusClock.totalMinutes = payload.simMinutes;
      const gs = useGameStore.getState();
      gs.setClockDisplay(formatCampusTime(payload.simMinutes));
      gs.setWeatherMode(payload.weatherMode);
      for (const [doorId, isOpen] of Object.entries(payload.doors)) {
        if (Boolean(gs.doorStates[doorId]) !== Boolean(isOpen)) {
          gs.toggleDoor(doorId);
        }
      }

      useMultiplayerStore.getState().setJoinedSession({
        roomId: payload.roomId,
        inviteCode: payload.inviteCode,
        hostPlayerId: payload.hostPlayerId,
        localPlayerId: payload.playerId,
        participants: payload.participants,
      });

      this.startTimers();
      if (useGameStore.getState().phase === 'menu') {
        useGameStore.getState().startGame();
      }
    });

    socket.on(SERVER_EVENTS.ROOM_UPDATED, (payload: RoomUpdatedPayload) => {
      this.inMsgCount += 1;
      const store = useMultiplayerStore.getState();
      if (store.roomId === payload.roomId) {
        for (const part of payload.participants) {
          if (part.playerId === store.localPlayerId) continue;
          const prev = liveMultiplayerRuntime.remoteMeta.get(part.playerId);
          liveMultiplayerRuntime.remoteMeta.set(part.playerId, {
            playerId: part.playerId,
            displayName: part.displayName,
            appearanceId: part.appearanceId,
            appearance: part.appearance,
            accentColor: part.accentColor,
            pos: prev?.pos ?? [0, 2.2, 68],
            yaw: prev?.yaw ?? 0,
            animState: prev?.animState ?? 'idle',
            connectionStatus: part.connectionStatus,
            isPaused: part.isPaused,
            pingMs: part.pingMs,
          });
        }
        const activeIds = new Set(payload.participants.map((p) => p.playerId));
        for (const existingId of Array.from(liveMultiplayerRuntime.remoteMeta.keys())) {
          if (!activeIds.has(existingId)) {
            liveMultiplayerRuntime.remoteMeta.delete(existingId);
            voiceManager.handleParticipantLeft(existingId);
          }
        }
        store.setRoomParticipants(payload.hostPlayerId, payload.participants);
      }
    });

    socket.on(SERVER_EVENTS.ROOM_LEFT, () => {
      useCombatNetwork.getState().setSnapshot(null);
      clearSavedReconnectSession();
      this.stopTimers();
      useMultiplayerStore.getState().resetToSolo();
    });

    socket.on(SERVER_EVENTS.ROOM_ERROR, (payload: MultiplayerErrorPayload) => {
      this.inMsgCount += 1;
      if (payload.code === 'INVALID_TOKEN' || payload.code === 'ROOM_NOT_FOUND') {
        clearSavedReconnectSession();
      }
      if (
        payload.code === 'SEAT_OCCUPIED' ||
        payload.code === 'TOO_FAR' ||
        payload.code === 'INVALID_INTERACTABLE' ||
        payload.code === 'VEHICLE_OCCUPIED' ||
        payload.code === 'VEHICLE_MOVING_TOO_FAST' ||
        payload.code === 'NOT_VEHICLE_DRIVER' ||
        payload.code === 'INVALID_VEHICLE' ||
        payload.code === 'ALREADY_IN_VEHICLE' ||
        payload.code === 'RACE_IN_PROGRESS' ||
        payload.code === 'RACE_NOT_FOUND' ||
        payload.code === 'RACE_FULL' ||
        payload.code === 'RACE_INVALID_VEHICLE' ||
        payload.code === 'RACE_NOT_READY' ||
        payload.code === 'RACE_EXPLOIT_REJECTED'
      ) {
        useGameStore.getState().showInteractionToast('Unavailable', payload.message);
        return;
      }
      useMultiplayerStore.getState().setConnectionStatus('error', payload.message);
    });

    socket.on(SERVER_EVENTS.WORLD_INTERACTION_ACK, (payload: WorldInteractionAckPayload) => {
      this.inMsgCount += 1;
      const gs = useGameStore.getState();
      if (payload.kind === 'door' && payload.ok && typeof payload.doorOpen === 'boolean') {
        if (Boolean(gs.doorStates[payload.targetId]) !== payload.doorOpen) {
          gs.toggleDoor(payload.targetId);
        }
        audioManager.playDoorToggle(payload.doorOpen);
        return;
      }
      if (payload.kind === 'sit') {
        if (!payload.ok) {
          gs.showInteractionToast('Seat Unavailable', payload.message ?? 'Cannot sit here.');
          return;
        }
        const def = SHARED_SEATS[payload.targetId];
        if (payload.seatPos && typeof payload.seatYaw === 'number') {
          audioManager.playInteract();
          gs.setStamina(100);
          gs.startSitting({
            seatId: payload.targetId,
            label: def?.title ?? 'Seat',
            seatPos: payload.seatPos,
            yaw: payload.seatYaw,
            returnPos: [livePlayerTransform.x, livePlayerTransform.y, livePlayerTransform.z],
          });
          if (def) gs.showInteractionToast(def.title, def.description);
        }
        return;
      }
      if (payload.kind === 'stand' && payload.ok) {
        audioManager.playInteract();
        gs.standUp();
      }
    });

    socket.on(SERVER_EVENTS.WORLD_NPC_DIALOGUE, (payload: WorldNpcDialoguePayload) => {
      this.inMsgCount += 1;
      inputManager.exitPointerLock();
      audioManager.playInteract();
      useGameStore.getState().openDialogue({
        npcId: payload.npcId,
        name: payload.name,
        roleLabel: payload.roleLabel,
        activity: payload.activity,
        greeting: payload.greeting,
        directionsHint: payload.directionsHint,
      });
    });

    socket.on(SERVER_EVENTS.VEHICLE_MOUNT_ACK, (payload: VehicleMountAckPayload) => {
      this.inMsgCount += 1;
      const gs = useGameStore.getState();
      if (!payload.ok) {
        gs.showInteractionToast('Vehicle Unavailable', payload.message ?? 'Cannot enter vehicle.');
        return;
      }
      audioManager.playInteract();
      useMultiplayerStore.getState().setLocalVehicleSeat(payload.vehicleId, payload.seatRole ?? null);
      if (payload.isDriver) {
        gs.enterVehicle(payload.vehicleId);
      } else {
        gs.enterVehicleAsPassenger(payload.vehicleId);
      }
    });

    socket.on(SERVER_EVENTS.VEHICLE_DISMOUNT_ACK, (payload: VehicleDismountAckPayload) => {
      this.inMsgCount += 1;
      const gs = useGameStore.getState();
      if (!payload.ok) {
        gs.showInteractionToast('Cannot Exit', payload.message ?? 'Slow down before exiting.');
        return;
      }
      audioManager.playInteract();
      useMultiplayerStore.getState().setLocalVehicleSeat(null, null);
      const exitPos: [number, number, number] = payload.exitPos ?? [
        livePlayerTransform.x,
        livePlayerTransform.y,
        livePlayerTransform.z,
      ];
      gs.exitVehicle(exitPos);
    });

    socket.on(SERVER_EVENTS.VEHICLE_HORN_EVENT, (payload: VehicleHornBroadcastPayload) => {
      this.inMsgCount += 1;
      const dist = Math.hypot(
        payload.pos[0] - livePlayerTransform.x,
        payload.pos[2] - livePlayerTransform.z
      );
      if (dist > 65) return;
      if (payload.kind === 'bicycle') {
        audioManager.playBell();
      } else {
        audioManager.playHorn();
      }
    });

    socket.on(SERVER_EVENTS.RACE_STATE, (payload: MultiplayerRaceSnapshot | null) => {
      this.inMsgCount += 1;
      this.syncRaceState(payload);
    });
    socket.on(SERVER_EVENTS.COMBAT_STATE, (payload: CombatSnapshot | null) => {
      this.inMsgCount += 1;
      const previous = useCombatNetwork.getState().snapshot;
      if (payload?.phase === 'results' && previous?.phase !== 'results' &&
        payload.fighters.some(f => f.id === useMultiplayerStore.getState().localPlayerId))
        useProgressionStore.getState().awardCombatMilestone('multiplayer');
      if (!payload || (payload.phase === 'countdown' && payload.round === 1 && payload.fighters[0]?.tick <= 3))
        this.combatAudioSeen.clear();
      if (payload) for (const event of payload.events ?? []) {
        const key = `${payload.round}:${event.tick}:${event.kind}:${event.actor}:${event.target ?? ''}`;
        if (this.combatAudioSeen.has(key)) continue;
        this.combatAudioSeen.add(key);
        if (this.combatAudioSeen.size > 256) this.combatAudioSeen.clear();
        if (event.kind === 'attack' && event.actor === useMultiplayerStore.getState().localPlayerId) continue;
        const actor = payload.fighters.find(f => f.id === event.actor);
        if (actor) audioManager.playCombatEffect(event.kind, { x: actor.x, y: 0.12, z: actor.z }, event.attack,
          event.actor === useMultiplayerStore.getState().localPlayerId);
      }
      if (payload?.fighters.some(f => f.id === combatPrediction.actorId && f.state !== 'stance') || !payload) {
        combatPrediction.attack = null;
      }
      useCombatNetwork.getState().setSnapshot(payload);
    });

    socket.on(SERVER_EVENTS.PLAYER_PONG, (payload: PongResponsePayload) => {
      this.inMsgCount += 1;
      if (typeof payload?.clientTimeMs === 'number') {
        const rtt = Math.max(0, Math.min(2000, Date.now() - payload.clientTimeMs));
        this.currentPingMs =
          this.currentPingMs === 0 ? Math.round(rtt) : Math.round(this.currentPingMs * 0.7 + rtt * 0.3);
      }
    });

    socket.on(SERVER_EVENTS.WORLD_SNAPSHOT, (payload: WorldSnapshotPayload) => {
      this.inMsgCount += 1;
      this.snapCount += 1;
      this.rxBytes += JSON.stringify(payload).length;
      if (typeof payload.serverAvgTickMs === 'number') {
        this.serverAvgTickMs = payload.serverAvgTickMs;
      }
      if (typeof payload.serverNpcSimMs === 'number') {
        this.serverNpcSimMs = payload.serverNpcSimMs;
      }
      if (typeof payload.serverVehicleSimMs === 'number') {
        this.serverVehicleSimMs = payload.serverVehicleSimMs;
      }
      if (typeof payload.serverTrafficSimMs === 'number') {
        this.serverTrafficSimMs = payload.serverTrafficSimMs;
      }

      const store = useMultiplayerStore.getState();
      if (store.mode !== 'multiplayer' || store.roomId !== payload.roomId) return;

      const localId = store.localPlayerId;
      const nowPerf = performance.now();

      if (localId) {
        liveMultiplayerRuntime.lastAckSeq = payload.ackSeqs[localId] ?? liveMultiplayerRuntime.lastAckSeq;
        const corr = payload.corrections[localId];
        if (corr) {
          const dist = Math.hypot(
            corr[0] - livePlayerTransform.x,
            corr[1] - livePlayerTransform.y,
            corr[2] - livePlayerTransform.z
          );
          if (dist > RECONCILE_THRESHOLD_M) {
            liveMultiplayerRuntime.pendingCorrectionPos = [corr[0], corr[1], corr[2]];
          }
        }
      }

      const activeRemoteIds = new Set<string>();
      for (let i = 0; i < payload.players.length; i++) {
        const p = payload.players[i];
        if (p.playerId === localId) continue;
        activeRemoteIds.add(p.playerId);

        const prevMeta = liveMultiplayerRuntime.remoteMeta.get(p.playerId);
        liveMultiplayerRuntime.remoteMeta.set(p.playerId, {
          playerId: p.playerId,
          displayName: p.displayName ?? prevMeta?.displayName ?? 'Friend',
          appearanceId: p.appearanceId,
          appearance: p.appearance ?? prevMeta?.appearance ?? buildAppearanceSummary(),
          accentColor: p.accentColor ?? prevMeta?.accentColor ?? '#56a89c',
          pos: [p.pos[0], p.pos[1], p.pos[2]],
          yaw: p.yaw,
          animState: p.animState,
          connectionStatus: p.connectionStatus,
          isPaused: p.isPaused,
          pingMs: p.pingMs,
          vehicleId: p.vehicleId ?? null,
          seatRole: p.seatRole ?? null,
        });

        liveMultiplayerRuntime.snapshotBuffer.pushSample(p, payload.serverTimeMs, nowPerf);
      }

      liveMultiplayerRuntime.snapshotBuffer.pruneMissingPlayers(activeRemoteIds);
      for (const id of Array.from(liveMultiplayerRuntime.remoteMeta.keys())) {
        if (!activeRemoteIds.has(id)) {
          liveMultiplayerRuntime.remoteMeta.delete(id);
        }
      }

      // Sync shared seats & quantized server NPC deltas/full frames
      if (payload.seats) {
        liveMultiplayerRuntime.seats = payload.seats;
      }
      if (Array.isArray(payload.npcs) && typeof payload.npcSeq === 'number') {
        if (payload.npcFullSync) {
          liveMultiplayerRuntime.npcSyncBuffer.seedFull(payload.npcs, payload.serverTimeMs, nowPerf);
        } else {
          liveMultiplayerRuntime.npcSyncBuffer.applyPatch({
            npcs: payload.npcs,
            npcSeq: payload.npcSeq,
            serverTimeMs: payload.serverTimeMs,
            localNowMs: nowPerf,
          });
        }
      }
      if (Array.isArray(payload.vehicles)) {
        const res = liveMultiplayerRuntime.vehicleSyncBuffer.applyDelta({
          deltas: payload.vehicles,
          vehicleSeq: payload.vehicleSeq,
          vehicleBaseSeq: payload.vehicleBaseSeq,
          vehicleFullSync: payload.vehicleFullSync,
          serverTimeMs: payload.serverTimeMs,
          localNowMs: nowPerf,
        });
        if (res.needsResync) {
          this.requestWorldResync();
        }
      }
      if (Array.isArray(payload.traffic) && typeof payload.trafficSeq === 'number') {
        const res = liveMultiplayerRuntime.trafficSyncBuffer.applyDelta({
          deltas: payload.traffic,
          trafficSeq: payload.trafficSeq,
          trafficBaseSeq: payload.trafficBaseSeq,
          trafficFullSync: payload.trafficFullSync,
          serverTimeMs: payload.serverTimeMs,
          localNowMs: nowPerf,
        });
        if (res.needsResync) {
          this.requestWorldResync();
        }
      }

      // Sync shared campus clock, weather & building doors (doors sent only when dirty or on recovery)
      liveMultiplayerRuntime.simMinutes = payload.simMinutes;
      liveCampusClock.totalMinutes = payload.simMinutes;

      const gs = useGameStore.getState();
      if (nowPerf - this.lastClockHudSyncMs >= 400) {
        this.lastClockHudSyncMs = nowPerf;
        gs.setClockDisplay(formatCampusTime(payload.simMinutes));
      }
      if (gs.weatherMode !== payload.weatherMode) {
        gs.setWeatherMode(payload.weatherMode);
      }
      if (payload.doors) {
        for (const [doorId, isOpen] of Object.entries(payload.doors)) {
          if (Boolean(gs.doorStates[doorId]) !== Boolean(isOpen)) {
            gs.toggleDoor(doorId);
          }
        }
      }
      if (payload.raceState !== undefined) {
        this.syncRaceState(payload.raceState ?? null);
      }
      if (payload.coopStory) {
        useMultiplayerStore.getState().setCoopStory(payload.coopStory);
      }
    });

    socket.on(SERVER_EVENTS.COOP_STORY_STATE, (coop: CoopStorySnapshot) => {
      this.inMsgCount += 1;
      useMultiplayerStore.getState().setCoopStory(coop);
    });

    socket.on(SERVER_EVENTS.CHAT_MESSAGE, (msg: ChatMessagePayload) => {
      this.inMsgCount += 1;
      this.chatMsgCount += 1;
      useMultiplayerStore.getState().appendChatMessage(msg);
    });

    socket.on(SERVER_EVENTS.VOICE_CONFIG, (cfg: VoiceConfigPayload) => {
      this.inMsgCount += 1;
      useMultiplayerStore.getState().setVoiceConfig(cfg);
      voiceManager.handleVoiceConfig(cfg);
    });

    socket.on(SERVER_EVENTS.VOICE_PEER_STATE, (peer: VoicePeerStatePayload) => {
      this.inMsgCount += 1;
      voiceManager.handleVoicePeerState(peer);
    });

    socket.on(SERVER_EVENTS.VOICE_OFFER, (payload: VoiceSdpPayload) => {
      this.inMsgCount += 1;
      void voiceManager.handleOffer(payload);
    });

    socket.on(SERVER_EVENTS.VOICE_ANSWER, (payload: VoiceSdpPayload) => {
      this.inMsgCount += 1;
      void voiceManager.handleAnswer(payload);
    });

    socket.on(SERVER_EVENTS.VOICE_ICE, (payload: VoiceIcePayload) => {
      this.inMsgCount += 1;
      void voiceManager.handleIce(payload);
    });

    this.socket = socket;
    return socket;
  }

  private emitTracked(socket: Socket, event: string, payload: unknown): void {
    this.outMsgCount += 1;
    try {
      this.txBytes += JSON.stringify(payload).length;
    } catch {
      // ignore size tracking failure
    }
    socket.emit(event, payload);
  }

  private startTimers(): void {
    if (this.pingTimer === null) {
      this.pingTimer = window.setInterval(() => {
        if (this.socket && this.socket.connected) {
          this.emitTracked(this.socket, CLIENT_EVENTS.PLAYER_PING, { clientTimeMs: Date.now() });
        }
      }, 2000);
    }

    if (this.metricsTimer === null) {
      this.metricsTimer = window.setInterval(() => {
        const diags: RemoteDiagnosticEntry[] = [];
        for (const meta of liveMultiplayerRuntime.remoteMeta.values()) {
          diags.push({
            playerId: meta.playerId,
            displayName: meta.displayName,
            pos: [
              Number(meta.pos[0].toFixed(1)),
              Number(meta.pos[1].toFixed(1)),
              Number(meta.pos[2].toFixed(1)),
            ],
            animState: meta.animState,
            bufferSize: liveMultiplayerRuntime.snapshotBuffer.getBufferSize(meta.playerId),
            isPaused: meta.isPaused,
            connectionStatus: meta.connectionStatus,
          });
        }

        useMultiplayerStore.getState().updateNetworkMetrics({
          pingMs: this.currentPingMs,
          snapshotHz: this.snapCount,
          inMsgPerSec: this.inMsgCount,
          outMsgPerSec: this.outMsgCount,
          approxRxKbps: Number(((this.rxBytes * 8) / 1000).toFixed(1)),
          approxTxKbps: Number(((this.txBytes * 8) / 1000).toFixed(1)),
          serverAvgTickMs: this.serverAvgTickMs,
          serverNpcSimMs: this.serverNpcSimMs,
          serverVehicleSimMs: this.serverVehicleSimMs,
          serverTrafficSimMs: this.serverTrafficSimMs,
          interpBufferSize: liveMultiplayerRuntime.snapshotBuffer.getTotalBufferCount(),
          npcBufferSize: liveMultiplayerRuntime.npcSyncBuffer.getTotalBufferCount(),
          remoteDiagnostics: diags,
        });
        useMultiplayerStore.getState().setVoiceStatePatch({
          chatMsgPerSec: this.chatMsgCount,
        });

        this.inMsgCount = 0;
        this.outMsgCount = 0;
        this.snapCount = 0;
        this.rxBytes = 0;
        this.txBytes = 0;
        this.chatMsgCount = 0;
      }, 1000);
    }
  }

  private stopTimers(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.metricsTimer !== null) {
      window.clearInterval(this.metricsTimer);
      this.metricsTimer = null;
    }
  }
}

export const multiplayerManager = new MultiplayerManager();
