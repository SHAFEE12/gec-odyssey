import {
  EMPTY_ROOM_GRACE_MS,
  MAX_ROOM_PLAYERS,
  RECONNECT_GRACE_MS,
  SERVER_TICK_HZ,
  SNAPSHOT_HZ,
} from '../shared/multiplayer/protocol';

export interface ServerConfig {
  port: number;
  host: string;
  nodeEnv: string;
  allowedOrigins: string[];
  allowPrivateLanInDev: boolean;
  allowMissingOrigin: boolean;
  tickHz: number;
  snapshotHz: number;
  maxPlayersPerRoom: number;
  maxConnections: number;
  reconnectGraceMs: number;
  emptyRoomGraceMs: number;
  maxUpdatesPerSec: number;
  maxMessagesPerSec: number;
}

const DEFAULT_DEV_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
];

export function loadServerConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const rawOrigins = process.env.ALLOWED_ORIGINS;
  const parsedOrigins = rawOrigins
    ? rawOrigins
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : nodeEnv === 'production'
      ? []
      : DEFAULT_DEV_ORIGINS;

  const num = (v: string | undefined, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };

  return {
    port: num(process.env.PORT, 3001),
    host: process.env.HOST || '127.0.0.1',
    nodeEnv,
    allowedOrigins: parsedOrigins,
    allowPrivateLanInDev: nodeEnv !== 'production' && process.env.ALLOW_LAN_DEV !== 'false',
    allowMissingOrigin: nodeEnv !== 'production' || process.env.ALLOW_NO_ORIGIN === 'true',
    tickHz: num(process.env.SERVER_TICK_HZ, SERVER_TICK_HZ),
    snapshotHz: num(process.env.SNAPSHOT_HZ, SNAPSHOT_HZ),
    maxPlayersPerRoom: MAX_ROOM_PLAYERS,
    maxConnections: num(process.env.MAX_CONNECTIONS, 64),
    reconnectGraceMs: num(process.env.RECONNECT_GRACE_MS, RECONNECT_GRACE_MS),
    emptyRoomGraceMs: num(process.env.EMPTY_ROOM_GRACE_MS, EMPTY_ROOM_GRACE_MS),
    maxUpdatesPerSec: num(process.env.RATE_LIMIT_UPDATES_PER_SEC, 36),
    maxMessagesPerSec: num(process.env.RATE_LIMIT_MESSAGES_PER_SEC, 50),
    ...overrides,
  };
}

const PRIVATE_LAN_RE =
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d{2,5})?$/;

export function isOriginAllowed(origin: string | undefined, config: ServerConfig): boolean {
  if (!origin) {
    return config.allowMissingOrigin;
  }
  if (config.allowedOrigins.includes(origin)) {
    return true;
  }
  if (config.allowPrivateLanInDev && PRIVATE_LAN_RE.test(origin)) {
    return true;
  }
  return false;
}
