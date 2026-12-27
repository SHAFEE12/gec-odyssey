import http from 'node:http';
import express from 'express';
import { MULTIPLAYER_PROTOCOL_VERSION } from '../shared/multiplayer/protocol';
import { isOriginAllowed, loadServerConfig, ServerConfig } from './config';
import { createMultiplayerSocketServer } from './socketServer';

export interface StartedGameServer {
  app: express.Express;
  httpServer: http.Server;
  port: number;
  host: string;
  stop: () => Promise<void>;
}

export async function startMultiplayerServer(
  overrides: Partial<ServerConfig> = {}
): Promise<StartedGameServer> {
  const config = loadServerConfig(overrides);
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isOriginAllowed(origin, config)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const httpServer = http.createServer(app);
  const socketHandle = createMultiplayerSocketServer(httpServer, config);

  app.get('/health', (_req, res) => {
    const tickMetrics = socketHandle.gameLoop.getMetrics();
    const mem = process.memoryUsage();
    res.json({
      status: 'ok',
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
      uptimeSec: Math.round(process.uptime()),
      activeRooms: socketHandle.roomManager.getRoomCount(),
      connectedPlayers: socketHandle.roomManager.getConnectedPlayerCount(),
      tickHz: config.tickHz,
      snapshotHz: config.snapshotHz,
      lastTickMs: tickMetrics.lastTickDurationMs,
      avgTickMs: tickMetrics.avgTickDurationMs,
      avgNpcSimMs: tickMetrics.avgNpcSimMs,
      avgVehicleSimMs: tickMetrics.avgVehicleSimMs,
      avgTrafficSimMs: tickMetrics.avgTrafficSimMs,
      memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
      memoryHeapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
    });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(config.port, config.host, () => {
      httpServer.off('error', reject);
      resolve();
    });
  });

  const addr = httpServer.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : config.port;

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await socketHandle.shutdown();
    if (httpServer.listening) {
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }
  };

  return {
    app,
    httpServer,
    port: actualPort,
    host: config.host,
    stop,
  };
}

// Run standalone when invoked directly (`tsx server/index.ts` or compiled `dist-server/server/index.js`)
const isDirectEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  (process.argv[1].endsWith('server/index.ts') ||
    process.argv[1].endsWith('server\\index.ts') ||
    process.argv[1].endsWith('server/index.js') ||
    process.argv[1].endsWith('server\\index.js'));

if (isDirectEntry) {
  startMultiplayerServer()
    .then((srv) => {
      console.log(
        `[GEC-ODYSSEY Server] Listening on http://${srv.host}:${srv.port} (protocol v${MULTIPLAYER_PROTOCOL_VERSION})`
      );
      const handleSignal = (sig: string) => {
        console.log(`[GEC-ODYSSEY Server] Received ${sig}, shutting down cleanly...`);
        void srv.stop().then(() => process.exit(0));
      };
      process.on('SIGINT', () => handleSignal('SIGINT'));
      process.on('SIGTERM', () => handleSignal('SIGTERM'));
    })
    .catch((err) => {
      console.error('[GEC-ODYSSEY Server] Failed to start:', err);
      process.exit(1);
    });
}
