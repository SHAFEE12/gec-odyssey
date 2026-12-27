# GEC-ODYSSEY Multiplayer Guide

## Local Development (Two Browser Profiles)
1. Start both the multiplayer game server (`:3001`) and Vite frontend (`:5173`):
   ```bash
   npm run dev:mp
   ```
2. Open `http://localhost:5173` in Browser Profile 1, choose **Play with Friends**, click **Create Session**, and copy the invite link or 6-character code.
3. Open Browser Profile 2 (or an Incognito window) to the copied `?room=XXXXXX` URL or `http://localhost:5173` and click **Join**.

## Optional Same-Wi-Fi LAN Testing
1. Set `HOST=0.0.0.0` before launching (`ALLOW_LAN_DEV=true` allows private `192.168.x.x` / `10.x.x.x` / `172.16-31.x.x` origins in development):
   - Frontend: `npx vite --host`
   - Server: `HOST=0.0.0.0 npm run dev:server` (PowerShell: `$env:HOST="0.0.0.0"; npm run dev:server`)
2. Have a friend on the same Wi-Fi open `http://<YOUR_LAN_IP>:5173?room=XXXXXX`.
   - Do not expose development servers to the public internet without TLS and strict `ALLOWED_ORIGINS`.

## Required Environment Variables (`.env.example`)
- `VITE_MULTIPLAYER_URL`: Production Socket.IO server origin (`https://mp.yourdomain.com`).
- `PORT`: Multiplayer HTTP/Socket.IO port (default `3001`).
- `HOST`: Bind address (`127.0.0.1` local, `0.0.0.0` container/LAN).
- `NODE_ENV`: Set `production` in deployment.
- `ALLOWED_ORIGINS`: Comma-separated exact HTTPS frontend origins permitted by CORS & Socket.IO handshake.

## Production Deployment Architecture
- **Frontend (Static Hosting — Vercel, Cloudflare Pages, Netlify, Nginx)**:
  - Run `npm run build` with `VITE_MULTIPLAYER_URL=https://mp.yourdomain.com` and serve `dist/`.
  - Static serverless hosts cannot run stateful in-memory Socket.IO rooms (`authoritativeGameLoop`), so deploy the backend separately.
- **Persistent Multiplayer Server (Fly.io, Render, Railway, Cloud Run min-instances=1, or VPS/Docker)**:
  - Run `npm run build:server` -> `NODE_ENV=production HOST=0.0.0.0 ALLOWED_ORIGINS=https://game.yourdomain.com npm run start:server` behind HTTPS/WSS TLS termination.
  - Health probe: `GET /health` returns JSON (`status`, `uptimeSec`, `activeRooms`, `connectedPlayers`, `avgTickMs`, memory usage) with zero secrets or invite codes.
  - Graceful shutdown: Handles `SIGINT` and `SIGTERM`, notifies connected clients (`SERVER_SHUTTING_DOWN`), stops the game loop, and closes Socket.IO + HTTP sockets cleanly.

## M5 Voice & Text Communication

- **Text Chat & Quick Comms**: Real-time Socket.IO chat (`group` and `nearby` <= 45 m), `T` to type, `Enter` to send, `Escape` to close, `B` for 10 quick communication presets (`1.8 s` cooldown), HTML/control-char sanitization, and per-player muting.
- **WebRTC Mesh Voice**: Up to 4-player rooms connect peer-to-peer over WebRTC (`voice:offer`, `voice:answer`, `voice:ice`, `voice:join`, `voice:leave`, `voice:state`). Raw microphone audio is never streamed through Socket.IO.
- **STUN/TURN Configuration**: Configure `STUN_URLS` (comma-separated) and optional `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` in the server `.env`. Localhost / same-LAN tests work with STUN alone; internet-wide traversal behind symmetric NATs or strict firewalls requires a TURN relay.
- **Privacy & P2P Note**: Because voice uses direct peer-to-peer WebRTC connections in 4-player rooms, connected peers exchange ICE candidates (which can expose IP addresses unless routed through a TURN relay). Microphone tracks are only acquired after clicking **Enable Mic** and are stopped immediately on mute/disable/disconnect.
