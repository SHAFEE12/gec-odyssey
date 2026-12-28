import { NpcBehaviorState } from '../../src/npc/npcTypes';
import { CoopStorySnapshot } from '../story/coopStoryTypes';
import { MultiplayerErrorCode } from './protocol';

export type GameMode = 'solo' | 'multiplayer';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type SharedWeatherMode = 'clear' | 'cloudy' | 'rain' | 'foggy';

export type SupportedAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'land'
  | 'sit';

export interface AppearanceSummary {
  gender: 'male' | 'female';
  hairStyle: 'short' | 'parted' | 'ponytail' | 'bun';
  hairColor: string;
  skinColor: string;
  topStyle: 'tshirt' | 'shirt';
  topColor: string;
  bottomStyle: 'jeans' | 'trousers';
  bottomColor: string;
  shoeColor: string;
  backpackStyle: 'none' | 'classic' | 'sport';
  backpackColor: string;
}

export interface PlayerInputStateUpdate {
  seq: number;
  clientTimeMs: number;
  dtSec: number;
  pos: [number, number, number];
  yaw: number;
  vel: [number, number, number];
  moveDir: [number, number];
  animState: SupportedAnimState;
  isGrounded: boolean;
  isSprinting: boolean;
  isSitting: boolean;
  isPaused: boolean;
  interiorBuildingId: string | null;
}

export interface RemotePlayerState {
  playerId: string;
  displayName?: string;
  pos: [number, number, number];
  yaw: number;
  vel: [number, number, number];
  moveDir: [number, number];
  animState: SupportedAnimState;
  isGrounded: boolean;
  isSprinting: boolean;
  isSitting: boolean;
  isPaused: boolean;
  connectionStatus: 'connected' | 'reconnecting';
  appearanceId: string;
  appearance?: AppearanceSummary;
  accentColor?: string;
  interiorBuildingId: string | null;
  vehicleId?: string | null;
  seatRole?: VehicleSeatRole | null;
  lastProcessedSeq: number;
  pingMs: number;
}

export interface RoomParticipantSummary {
  playerId: string;
  displayName: string;
  isHost: boolean;
  connectionStatus: 'connected' | 'reconnecting';
  accentColor: string;
  appearanceId: string;
  appearance: AppearanceSummary;
  vehicleId?: string | null;
  seatRole?: VehicleSeatRole | null;
  pingMs: number;
  isPaused: boolean;
}

export interface CreateRoomRequest {
  protocolVersion: number;
  displayName: string;
  appearance: AppearanceSummary;
}

export interface JoinRoomRequest {
  protocolVersion: number;
  inviteCode: string;
  displayName: string;
  appearance: AppearanceSummary;
}

export interface ReconnectRoomRequest {
  protocolVersion: number;
  roomId: string;
  playerId: string;
  reconnectToken: string;
}

export interface NpcSnapshotState {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  state: NpcBehaviorState;
  destWpId: string;
  activity?: string;
}

export interface RoomJoinedPayload {
  protocolVersion: number;
  roomId: string;
  inviteCode: string;
  playerId: string;
  reconnectToken: string;
  hostPlayerId: string;
  spawnPos: [number, number, number];
  simMinutes: number;
  weatherMode: SharedWeatherMode;
  doors: Record<string, boolean>;
  seats: Record<string, string | null>;
  npcs: NpcSnapshotState[];
  vehicles: SharedVehicleState[];
  traffic: SharedTrafficState[];
  raceState?: MultiplayerRaceSnapshot | null;
  coopStory?: CoopStorySnapshot;
  participants: RoomParticipantSummary[];
}

export interface RoomUpdatedPayload {
  roomId: string;
  hostPlayerId: string;
  participants: RoomParticipantSummary[];
}

export interface MultiplayerErrorPayload {
  code: MultiplayerErrorCode;
  message: string;
}

/**
 * Shared world state snapshot emitted at SNAPSHOT_HZ (15–20 Hz).
 * Explicitly tracks synchronized campus simulation state vs remaining client-local systems.
 */
export interface SharedVehicleDelta {
  vehicleId: string;
  seq: number;
  pos?: [number, number, number];
  yaw?: number;
  vel?: [number, number, number];
  speedMs?: number;
  steerAngle?: number;
  leanAngle?: number;
  isBraking?: boolean;
  isReversing?: boolean;
  throttleLoad?: number;
  gear?: number;
  rpmNorm?: number;
  wheelSpin?: number;
  pedalAngle?: number;
  driverId?: string | null;
  seats?: Partial<Record<VehicleSeatRole, string | null>>;
}

export interface SharedTrafficDelta {
  id: string;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  speedMs?: number;
  steerAngle?: number;
  wheelSpin?: number;
  isBraking?: boolean;
  isStoppedForTraffic?: boolean;
}

export interface WorldSnapshotPayload {
  protocolVersion: number;
  roomId: string;
  serverTick: number;
  serverTimeMs: number;
  simMinutes: number;
  weatherMode: SharedWeatherMode;
  doors?: Record<string, boolean>;
  seats?: Record<string, string | null>;
  npcSeq?: number;
  npcFullSync?: boolean;
  npcs?: NpcSnapshotState[];
  vehicleSeq?: number;
  vehicleBaseSeq?: number;
  vehicleFullSync?: boolean;
  vehicles?: SharedVehicleDelta[];
  trafficSeq?: number;
  trafficBaseSeq?: number;
  trafficFullSync?: boolean;
  traffic?: SharedTrafficDelta[];
  raceState?: MultiplayerRaceSnapshot | null;
  coopStory?: CoopStorySnapshot;
  ackSeqs: Record<string, number>;
  corrections: Record<string, [number, number, number]>;
  players: RemotePlayerState[];
  sharedObjectIds?: string[];
  serverAvgTickMs?: number;
  serverNpcSimMs?: number;
  serverVehicleSimMs?: number;
  serverTrafficSimMs?: number;
}

export interface PingRequestPayload {
  clientTimeMs: number;
}

export interface PongResponsePayload {
  clientTimeMs: number;
  serverTimeMs: number;
}

export interface DoorToggleRequest {
  doorId: string;
}

export interface SetWeatherRequest {
  weatherMode: SharedWeatherMode;
}

export interface SitRequest {
  seatId: string;
}

export interface NpcInteractRequest {
  npcId: string;
}

export interface WorldInteractionAckPayload {
  ok: boolean;
  kind: 'door' | 'sit' | 'stand';
  targetId: string;
  seatPos?: [number, number, number];
  seatYaw?: number;
  doorOpen?: boolean;
  message?: string;
}

export interface WorldNpcDialoguePayload {
  npcId: string;
  name: string;
  roleLabel: string;
  activity: string;
  greeting: string;
  directionsHint: string;
}

// ============================================================================
// M3: Synchronized Vehicle & Shared Traffic Contracts
// ============================================================================
export type VehicleSeatRole = 'driver' | 'pillion' | 'passenger_1' | 'passenger_2' | 'passenger_3';

export interface SharedVehicleState {
  vehicleId: string;
  configId: string;
  assetId: string;
  kind: 'motorcycle' | 'bicycle' | 'car';
  label: string;
  accentColor: string;
  pos: [number, number, number];
  yaw: number;
  vel: [number, number, number];
  speedMs: number;
  steerAngle: number;
  leanAngle: number;
  isBraking: boolean;
  isReversing: boolean;
  throttleLoad: number;
  gear: number;
  rpmNorm: number;
  wheelSpin: number;
  pedalAngle: number;
  driverId: string | null;
  seats: Partial<Record<VehicleSeatRole, string | null>>;
  seq: number;
}

export interface SharedTrafficState {
  id: string;
  kind: 'motorcycle' | 'bicycle' | 'car';
  assetId: string;
  routeId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedMs: number;
  steerAngle: number;
  wheelSpin: number;
  isBraking: boolean;
  isStoppedForTraffic: boolean;
  accentColor: string;
}

export interface VehicleMountRequest {
  vehicleId: string;
  seatRole?: VehicleSeatRole | 'auto';
}

export interface VehicleMountAckPayload {
  ok: boolean;
  vehicleId: string;
  seatRole?: VehicleSeatRole;
  isDriver: boolean;
  vehiclePos?: [number, number, number];
  vehicleYaw?: number;
  message?: string;
}

export interface VehicleDismountAckPayload {
  ok: boolean;
  vehicleId: string;
  exitPos?: [number, number, number];
  message?: string;
}

export interface VehicleDriverInputPayload {
  vehicleId: string;
  seq: number;
  clientTimeMs: number;
  dtSec: number;
  pos: [number, number, number];
  yaw: number;
  vel: [number, number, number];
  speedMs: number;
  steerAngle: number;
  leanAngle: number;
  isBraking: boolean;
  isReversing: boolean;
  throttleLoad: number;
  gear: number;
  rpmNorm: number;
  wheelSpin: number;
  pedalAngle: number;
}

export interface VehicleResetRequest {
  vehicleId: string;
}

export interface VehicleHornPayload {
  vehicleId: string;
}

export interface VehicleHornBroadcastPayload {
  vehicleId: string;
  kind: 'motorcycle' | 'bicycle' | 'car';
  pos: [number, number, number];
}

// ============================================================================
// M4: Multiplayer Competitive Racing Contracts
// ============================================================================
export type MultiplayerRacePhase =
  | 'AVAILABLE'
  | 'LOBBY'
  | 'READY'
  | 'COUNTDOWN'
  | 'RACING'
  | 'FINISHED'
  | 'RESULTS';

export type MultiplayerRaceParticipantStatus =
  | 'joined'
  | 'racing'
  | 'finished'
  | 'disconnected'
  | 'dnf';

export interface MultiplayerRaceParticipant {
  playerId: string;
  displayName: string;
  accentColor: string;
  vehicleId: string;
  vehicleConfigId: string;
  ready: boolean;
  gridSlot: number;
  lap: number;
  nextCheckpoint: number;
  lastCheckpoint: number;
  totalProgress: number;
  rank: number;
  gapMs: number;
  wrongWay: boolean;
  finished: boolean;
  finishTimeMs: number | null;
  bestLapMs: number | null;
  status: MultiplayerRaceParticipantStatus;
}

export interface MultiplayerRaceSnapshot {
  raceId: string;
  trackId: string;
  raceName: string;
  vehicleKind: 'motorcycle' | 'bicycle' | 'car';
  phase: MultiplayerRacePhase;
  hostPlayerId: string;
  lapCount: number;
  totalCheckpoints: number;
  countdownSec: number;
  elapsedMs: number;
  isNight: boolean;
  unrankedNotice: string;
  participants: MultiplayerRaceParticipant[];
  cancelReason?: string;
}

export interface RaceCreateRequest {
  raceId: string;
  lapCount?: number;
  vehicleId?: string;
}

export interface RaceJoinRequest {
  vehicleId?: string;
}

export interface RaceReadyRequest {
  ready: boolean;
  vehicleId?: string;
}

// ============================================================================
// M5: Multiplayer Communication (Text Chat, Quick Comms & WebRTC Signaling)
// ============================================================================
export type ChatChannel = 'group' | 'nearby' | 'system' | 'race';
export type VoiceChannel = 'nearby' | 'group';

export type QuickCommPresetId =
  | 'follow_me'
  | 'wait_here'
  | 'get_in'
  | 'lets_race'
  | 'meet_gate'
  | 'need_help'
  | 'ready'
  | 'thanks'
  | 'stop_here'
  | 'good_race';

export const QUICK_COMMS_PRESETS: Record<QuickCommPresetId, { label: string; text: string }> = {
  follow_me: { label: 'Follow me', text: 'Follow me!' },
  wait_here: { label: 'Wait here', text: 'Wait here for a moment.' },
  get_in: { label: 'Get in', text: 'Hop in!' },
  lets_race: { label: "Let's race", text: "Let's start a race!" },
  meet_gate: { label: 'Meet at main gate', text: 'Meet me at the Main Gate.' },
  need_help: { label: 'Need help', text: 'Need help over here!' },
  ready: { label: 'Ready', text: "I'm ready!" },
  thanks: { label: 'Thanks', text: 'Thanks!' },
  stop_here: { label: 'Stop here', text: 'Stop right here.' },
  good_race: { label: 'Good race', text: 'Good race!' },
};

export interface ChatSendRequest {
  channel: 'group' | 'nearby';
  text: string;
}

export interface QuickCommRequest {
  presetId: QuickCommPresetId;
}

export interface ChatMessagePayload {
  id: string;
  channel: ChatChannel;
  senderPlayerId: string | null;
  senderName: string;
  senderAccentColor?: string;
  text: string;
  timestampMs: number;
  quickCommId?: QuickCommPresetId;
}

export interface VoiceJoinRequest {
  channel: VoiceChannel;
}

export interface VoiceStateUpdate {
  channel: VoiceChannel;
  isSpeaking: boolean;
  isMuted: boolean;
}

export interface VoicePeerStatePayload {
  playerId: string;
  active: boolean;
  channel: VoiceChannel;
  isSpeaking: boolean;
  isMuted: boolean;
}

export interface VoiceSdpPayload {
  targetPlayerId?: string;
  fromPlayerId?: string;
  sdp: { type: 'offer' | 'answer'; sdp: string };
}

export interface VoiceIcePayload {
  targetPlayerId?: string;
  fromPlayerId?: string;
  candidate: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null };
}

export interface VoiceConfigPayload {
  iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>;
}

// ============================================================================
// Future Cooperative Gameplay & Social Contracts (Section 14 — Deferred)
// ============================================================================
export interface CoopObjectiveContract {
  missionId: string;
  sharedStepIndex: number;
  discoveredClueIds: string[];
  teamId?: string;
}

export interface MultiplayerCompetitionContract {
  kind: 'race' | 'badminton' | 'duel';
  matchId: string;
  participantIds: string[];
  serverVerifiedWinnerId?: string;
}

export interface SocialCommsContract {
  kind: 'chat' | 'emote' | 'voice_signal';
  senderPlayerId: string;
  payload: string;
  timestampMs: number;
}
