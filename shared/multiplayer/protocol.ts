export const MULTIPLAYER_PROTOCOL_VERSION = 6;
export const MAX_CHAT_LENGTH = 240;
export const NEARBY_CHAT_RADIUS_M = 45;
export const DEFAULT_VOICE_RADIUS_M = 42;
export const QUICK_COMMS_COOLDOWN_MS = 1800;

export const MAX_ROOM_PLAYERS = 4;
export const INVITE_CODE_LENGTH = 6;
export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const SERVER_TICK_HZ = 20;
export const SNAPSHOT_HZ = 20;
export const NPC_SNAPSHOT_HZ = 10;
export const TRAFFIC_SNAPSHOT_HZ = 10;
export const CLIENT_SEND_HZ = 20;
export const INTERP_DELAY_MS = 100;
export const MAX_EXTRAPOLATION_MS = 120;
export const MAX_SNAPSHOT_BUFFER_SIZE = 16;
export const MAX_NPC_BUFFER_SIZE = 12;
export const MAX_VEHICLE_BUFFER_SIZE = 14;
export const MAX_TRAFFIC_BUFFER_SIZE = 12;

export const RECONNECT_GRACE_MS = 60_000;
export const STALE_INPUT_IDLE_MS = 1_200;
export const EMPTY_ROOM_GRACE_MS = 10_000;

export const MAX_MESSAGE_BYTES = 4096;
export const MAX_PLAYER_SPEED_MS = 16.5; // Foot sprint = 12.6 m/s + slope/jump margin
export const MAX_TELEPORT_SLACK_M = 4.5;
export const RECONCILE_THRESHOLD_M = 1.75;

export const WORLD_BOUNDS = {
  minX: -460,
  maxX: 460,
  minY: -5,
  maxY: 65,
  minZ: -320,
  maxZ: 320,
} as const;

export const CAMPUS_SPAWN_SLOTS: readonly [number, number, number][] = [
  [0, 2.2, 68],
  [-2.4, 2.2, 68],
  [2.4, 2.2, 68],
  [0, 2.2, 65.5],
];

export const PLAYER_ACCENT_PALETTE: readonly string[] = [
  '#d4b06b', // champagne
  '#56a89c', // teal
  '#d97b59', // terracotta
  '#7a9fd4', // steel blue
];

export type MultiplayerErrorCode =
  | 'PROTOCOL_MISMATCH'
  | 'INVALID_PAYLOAD'
  | 'INVALID_CODE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'INVALID_TOKEN'
  | 'DUPLICATE_SESSION'
  | 'RATE_LIMITED'
  | 'UNAUTHORIZED_ACTION'
  | 'SEAT_OCCUPIED'
  | 'TOO_FAR'
  | 'INVALID_INTERACTABLE'
  | 'VEHICLE_OCCUPIED'
  | 'VEHICLE_MOVING_TOO_FAST'
  | 'NOT_VEHICLE_DRIVER'
  | 'INVALID_VEHICLE'
  | 'ALREADY_IN_VEHICLE'
  | 'RACE_IN_PROGRESS'
  | 'RACE_NOT_FOUND'
  | 'RACE_FULL'
  | 'RACE_INVALID_VEHICLE'
  | 'RACE_NOT_READY'
  | 'RACE_EXPLOIT_REJECTED'
  | 'SERVER_SHUTTING_DOWN';

export const CLIENT_EVENTS = {
  COMBAT_CHALLENGE: 'combat:challenge',
  COMBAT_ACCEPT: 'combat:accept',
  COMBAT_DECLINE: 'combat:decline',
  COMBAT_INPUT: 'combat:input',
  COMBAT_CANCEL: 'combat:cancel',
  COMBAT_REMATCH: 'combat:rematch',
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_RECONNECT: 'room:reconnect',
  ROOM_LEAVE: 'room:leave',
  PLAYER_UPDATE: 'player:update',
  PLAYER_PING: 'player:ping',
  WORLD_TOGGLE_DOOR: 'world:toggle_door',
  WORLD_SET_WEATHER: 'world:set_weather',
  WORLD_SIT_REQUEST: 'world:sit_request',
  WORLD_STAND_REQUEST: 'world:stand_request',
  WORLD_NPC_INTERACT: 'world:npc_interact',
  VEHICLE_MOUNT_REQUEST: 'vehicle:mount_request',
  VEHICLE_DISMOUNT_REQUEST: 'vehicle:dismount_request',
  VEHICLE_DRIVER_INPUT: 'vehicle:driver_input',
  VEHICLE_RESET_REQUEST: 'vehicle:reset_request',
  VEHICLE_HORN: 'vehicle:horn',
  WORLD_RESYNC_REQUEST: 'world:resync_request',
  RACE_CREATE: 'race:create',
  RACE_JOIN: 'race:join',
  RACE_READY: 'race:ready',
  RACE_START: 'race:start',
  RACE_LEAVE: 'race:leave',
  RACE_CANCEL: 'race:cancel',
  RACE_REMATCH: 'race:rematch',
  CHAT_SEND: 'chat:send',
  QUICK_COMM_SEND: 'comm:quick',
  VOICE_JOIN: 'voice:join',
  VOICE_LEAVE: 'voice:leave',
  VOICE_STATE: 'voice:state',
  VOICE_OFFER: 'voice:offer',
  VOICE_ANSWER: 'voice:answer',
  VOICE_ICE: 'voice:ice',
  COOP_STORY_ACTION: 'story:coop_action',
} as const;

export const SERVER_EVENTS = {
  COMBAT_STATE: 'combat:state',
  ROOM_JOINED: 'room:joined',
  ROOM_UPDATED: 'room:updated',
  ROOM_LEFT: 'room:left',
  ROOM_ERROR: 'room:error',
  WORLD_SNAPSHOT: 'world:snapshot',
  WORLD_INTERACTION_ACK: 'world:interaction_ack',
  WORLD_NPC_DIALOGUE: 'world:npc_dialogue',
  VEHICLE_MOUNT_ACK: 'vehicle:mount_ack',
  VEHICLE_DISMOUNT_ACK: 'vehicle:dismount_ack',
  VEHICLE_HORN_EVENT: 'vehicle:horn_event',
  RACE_STATE: 'race:state',
  CHAT_MESSAGE: 'chat:message',
  VOICE_CONFIG: 'voice:config',
  VOICE_PEER_STATE: 'voice:peer_state',
  VOICE_OFFER: 'voice:offer',
  VOICE_ANSWER: 'voice:answer',
  VOICE_ICE: 'voice:ice',
  PLAYER_PONG: 'player:pong',
  SERVER_METRICS: 'server:metrics',
  COOP_STORY_STATE: 'story:coop_state',
} as const;
