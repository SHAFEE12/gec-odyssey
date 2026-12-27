import assert from 'node:assert/strict';
import { io as ioClient, Socket } from 'socket.io-client';
import { startMultiplayerServer } from '../server/index';
import {
  CLIENT_EVENTS,
  MAX_CHAT_LENGTH,
  MULTIPLAYER_PROTOCOL_VERSION,
  SERVER_EVENTS,
} from '../shared/multiplayer/protocol';
import {
  ChatMessagePayload,
  RoomJoinedPayload,
  VoiceConfigPayload,
  VoiceIcePayload,
  VoicePeerStatePayload,
  VoiceSdpPayload,
} from '../shared/multiplayer/types';
import {
  sanitizeChatText,
  sanitizeQuickCommId,
  validateVoiceIce,
  validateVoiceSdp,
} from '../shared/multiplayer/validation';
import { audioManager } from '../src/audio/audioManager';
import {
  computeProximityVoiceGain,
  computeStereoPan,
} from '../src/multiplayer/voiceManager';

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 4000, label = ''): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timeout waiting for ${event}${label ? ` (${label})` : ''}`));
    }, timeoutMs);
    const handler = (data: T) => {
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    };
    socket.on(event, handler);
  });
}

function collectEvents<T>(socket: Socket, event: string): T[] {
  const list: T[] = [];
  socket.on(event, (d: T) => list.push(d));
  return list;
}

const DEFAULT_APPEARANCE = {
  gender: 'male' as const,
  hairStyle: 'short' as const,
  hairColor: '#1f2937',
  skinColor: '#d9a77e',
  topStyle: 'hoodie' as const,
  topColor: '#2563eb',
  bottomStyle: 'jeans' as const,
  bottomColor: '#1e293b',
  shoeColor: '#111827',
  backpackStyle: 'none' as const,
  backpackColor: '#334155',
};

async function run(): Promise<void> {
  console.log('--- M5 Unit Tests ---');

  // 1. Validation & XSS sanitization
  const cleaned = sanitizeChatText('  <script>alert(1)</script>\u0007 Hello campus!  ');
  assert.equal(cleaned, 'scriptalert(1)/script Hello campus!');
  assert.equal(sanitizeChatText('   '), null);
  const longStr = 'a'.repeat(MAX_CHAT_LENGTH + 40);
  assert.equal(sanitizeChatText(longStr), null);
  assert.equal(sanitizeChatText('a'.repeat(MAX_CHAT_LENGTH))?.length, MAX_CHAT_LENGTH);
  assert.equal(sanitizeQuickCommId('follow_me'), 'follow_me');
  assert.equal(sanitizeQuickCommId('invalid_id'), null);
  assert.ok(validateVoiceSdp({ targetPlayerId: 'player_2', sdp: { type: 'offer', sdp: 'v=0\r\n...' } }) !== null);
  assert.equal(validateVoiceSdp({ targetPlayerId: 'player_2', sdp: { type: 'offer', sdp: 'x'.repeat(20000) } }), null);
  assert.ok(validateVoiceIce({ targetPlayerId: 'player_2', candidate: { candidate: 'candidate:1 1 UDP 123 127.0.0.1 5000 typ host' } }) !== null);
  assert.equal(validateVoiceIce({ targetPlayerId: 'player_2', candidate: { candidate: 'x'.repeat(3000) } }), null);

  // 2. Spatial voice attenuation & stereo pan
  assert.equal(computeProximityVoiceGain(1.0, 42), 1);
  const midGain = computeProximityVoiceGain(22, 42);
  assert.ok(midGain > 0.1 && midGain < 0.7, `expected midGain in (0.1,0.7), got ${midGain}`);
  assert.equal(computeProximityVoiceGain(45, 42), 0);

  const rightPan = computeStereoPan(0, 0, 0, 10, 0);
  const leftPan = computeStereoPan(0, 0, 0, -10, 0);
  assert.ok(rightPan > 0.5 && leftPan < -0.5, `pan mismatch right=${rightPan}, left=${leftPan}`);

  // 3. AudioManager voice ducking state
  audioManager.setVoiceDucking(true);
  assert.equal(audioManager.isVoiceDucking(), true);
  audioManager.setVoiceDucking(false);
  assert.equal(audioManager.isVoiceDucking(), false);

  console.log('--- M5 Socket.IO Integration Tests ---');
  const srv = await startMultiplayerServer({
    port: 0,
    host: '127.0.0.1',
    tickHz: 20,
    snapshotHz: 20,
    allowLanDev: true,
    rateLimitMessagesPerSec: 80,
  });
  const addr = srv.httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 3001;
  const baseUrl = `http://127.0.0.1:${port}`;

  const s1 = ioClient(baseUrl, { transports: ['websocket'] });
  const s2 = ioClient(baseUrl, { transports: ['websocket'] });
  const s3 = ioClient(baseUrl, { transports: ['websocket'] });

  try {
    await Promise.all([
      waitForEvent(s1, 'connect'),
      waitForEvent(s2, 'connect'),
      waitForEvent(s3, 'connect'),
    ]);

    const voiceCfgP1 = waitForEvent<VoiceConfigPayload>(s1, SERVER_EVENTS.VOICE_CONFIG);
    const joined1P = waitForEvent<RoomJoinedPayload>(s1, SERVER_EVENTS.ROOM_JOINED);
    s1.emit(CLIENT_EVENTS.ROOM_CREATE, {
      displayName: 'Aarav',
      appearanceId: 'student_m',
      appearance: DEFAULT_APPEARANCE,
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    });
    const [j1, vc1] = await Promise.all([joined1P, voiceCfgP1]);
    assert.ok(vc1.iceServers.length >= 1, 'Expected at least 1 STUN server in VOICE_CONFIG');

    const joined2P = waitForEvent<RoomJoinedPayload>(s2, SERVER_EVENTS.ROOM_JOINED);
    s2.emit(CLIENT_EVENTS.ROOM_JOIN, {
      inviteCode: j1.inviteCode,
      displayName: 'Riya',
      appearanceId: 'student_f',
      appearance: DEFAULT_APPEARANCE,
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    });
    const j2 = await joined2P;

    // Separate Room B for isolation check
    const joined3P = waitForEvent<RoomJoinedPayload>(s3, SERVER_EVENTS.ROOM_JOINED);
    s3.emit(CLIENT_EVENTS.ROOM_CREATE, {
      displayName: 'Vikram',
      appearanceId: 'student_m',
      appearance: DEFAULT_APPEARANCE,
      protocolVersion: MULTIPLAYER_PROTOCOL_VERSION,
    });
    const j3 = await joined3P;
    assert.notEqual(j3.roomId, j1.roomId);

    const msgs2 = collectEvents<ChatMessagePayload>(s2, SERVER_EVENTS.CHAT_MESSAGE);
    const msgs3 = collectEvents<ChatMessagePayload>(s3, SERVER_EVENTS.CHAT_MESSAGE);

    // 4. Group chat & cross-room isolation & XSS stripping
    s1.emit(CLIENT_EVENTS.CHAT_SEND, {
      channel: 'group',
      text: '<b>Meet at gate</b>',
    });
    await new Promise((r) => setTimeout(r, 150));
    const receivedGroup = msgs2.find((m) => m.text === 'bMeet at gate/b');
    assert.ok(receivedGroup, 'Player 2 in same room should receive sanitized group chat');
    assert.equal(receivedGroup?.senderPlayerId, j1.playerId);
    assert.equal(receivedGroup?.senderName, 'Aarav');
    assert.equal(msgs3.length, 0, 'Room B must not receive Room A chat');

    // 5. Nearby chat radius (45 m): walk s2 60 m away from spawn cleanly (10 m per 0.5s tick)
    for (let step = 1; step <= 6; step++) {
      s2.emit(CLIENT_EVENTS.PLAYER_UPDATE, {
        seq: step,
        clientTimeMs: Date.now() + step * 500,
        dtSec: 0.5,
        pos: [j2.spawnPos[0], j2.spawnPos[1], j2.spawnPos[2] + step * 10],
        yaw: 0,
        vel: [0, 0, 20],
        moveDir: [0, 1],
        isSprinting: true,
        isGrounded: true,
        isSitting: false,
        animState: 'sprint',
        isPaused: false,
      });
      await new Promise((r) => setTimeout(r, 40));
    }
    await new Promise((r) => setTimeout(r, 80));

    const beforeFarCount = msgs2.length;
    s1.emit(CLIENT_EVENTS.CHAT_SEND, { channel: 'nearby', text: 'Too far to hear' });
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(msgs2.length, beforeFarCount, 'Far player (>45m) must not receive nearby chat');

    // Walk s2 back within 20 m of s1 (10 m per 0.5s tick)
    for (let step = 7; step <= 12; step++) {
      const zOffset = (12 - step) * 10;
      s2.emit(CLIENT_EVENTS.PLAYER_UPDATE, {
        seq: step,
        clientTimeMs: Date.now() + step * 500,
        dtSec: 0.5,
        pos: [j2.spawnPos[0], j2.spawnPos[1], j2.spawnPos[2] + zOffset],
        yaw: 0,
        vel: [0, 0, -20],
        moveDir: [0, -1],
        isSprinting: true,
        isGrounded: true,
        isSitting: false,
        animState: 'sprint',
        isPaused: false,
      });
      await new Promise((r) => setTimeout(r, 40));
    }
    await new Promise((r) => setTimeout(r, 120));
    s1.emit(CLIENT_EVENTS.CHAT_SEND, { channel: 'nearby', text: 'Hey right next to you' });
    await new Promise((r) => setTimeout(r, 120));
    assert.ok(
      msgs2.some((m) => m.channel === 'nearby' && m.text === 'Hey right next to you'),
      'Nearby player (<=45m) should receive nearby chat'
    );

    // 6. Quick comm broadcast + cooldown
    s1.emit(CLIENT_EVENTS.QUICK_COMM_SEND, { presetId: 'lets_race' });
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(
      msgs2.some((m) => m.quickCommId === 'lets_race' && m.text === "Let's start a race!"),
      'Quick comm should broadcast preset text'
    );
    const errP = waitForEvent<{ code: string }>(s1, SERVER_EVENTS.ROOM_ERROR, 4000, 'quickcomm');
    s1.emit(CLIENT_EVENTS.QUICK_COMM_SEND, { presetId: 'ready' });
    const err = await errP;
    assert.equal(err.code, 'RATE_LIMITED');

    // 7. WebRTC Voice Signaling (join, peer state, offer, answer, ice, cross-room block, disconnect cleanup)
    const peerState2P = waitForEvent<VoicePeerStatePayload>(s2, SERVER_EVENTS.VOICE_PEER_STATE);
    s1.emit(CLIENT_EVENTS.VOICE_JOIN, { channel: 'nearby' });
    const ps2 = await peerState2P;
    assert.equal(ps2.playerId, j1.playerId);
    assert.equal(ps2.active, true);
    assert.equal(ps2.channel, 'nearby');

    s2.emit(CLIENT_EVENTS.VOICE_JOIN, { channel: 'group' });
    await new Promise((r) => setTimeout(r, 80));

    const offerP = waitForEvent<VoiceSdpPayload>(s2, SERVER_EVENTS.VOICE_OFFER);
    s1.emit(CLIENT_EVENTS.VOICE_OFFER, {
      targetPlayerId: j2.playerId,
      sdp: { type: 'offer', sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n' },
    });
    const offer = await offerP;
    assert.equal(offer.fromPlayerId, j1.playerId);

    const answerP = waitForEvent<VoiceSdpPayload>(s1, SERVER_EVENTS.VOICE_ANSWER);
    s2.emit(CLIENT_EVENTS.VOICE_ANSWER, {
      targetPlayerId: j1.playerId,
      sdp: { type: 'answer', sdp: 'v=0\r\no=- 456 2 IN IP4 127.0.0.1\r\n' },
    });
    const answer = await answerP;
    assert.equal(answer.fromPlayerId, j2.playerId);

    const iceP = waitForEvent<VoiceIcePayload>(s2, SERVER_EVENTS.VOICE_ICE);
    s1.emit(CLIENT_EVENTS.VOICE_ICE, {
      targetPlayerId: j2.playerId,
      candidate: { candidate: 'candidate:1 1 UDP 2122260223 127.0.0.1 54321 typ host' },
    });
    const ice = await iceP;
    assert.equal(ice.fromPlayerId, j1.playerId);

    // Cross-room signaling must be blocked (s3 in Room B never receives it)
    const offers3 = collectEvents<VoiceSdpPayload>(s3, SERVER_EVENTS.VOICE_OFFER);
    s1.emit(CLIENT_EVENTS.VOICE_OFFER, {
      targetPlayerId: j3.playerId,
      sdp: { type: 'offer', sdp: 'v=0\r\n' },
    });
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(offers3.length, 0, 'Cross-room VOICE_OFFER must be dropped');

    // Malformed / oversized SDP must be rejected with ROOM_ERROR
    const badSdpErrP = waitForEvent<{ code: string }>(s1, SERVER_EVENTS.ROOM_ERROR, 4000, 'badsdp');
    s1.emit(CLIENT_EVENTS.VOICE_OFFER, {
      targetPlayerId: j2.playerId,
      sdp: { type: 'offer', sdp: 'x'.repeat(18000) },
    });
    const badSdpErr = await badSdpErrP;
    assert.equal(badSdpErr.code, 'INVALID_PAYLOAD');

    // Voice leave / disconnect cleanup
    const leavePeerStateP = waitForEvent<VoicePeerStatePayload>(s2, SERVER_EVENTS.VOICE_PEER_STATE);
    s1.emit(CLIENT_EVENTS.VOICE_LEAVE, {});
    const leaveState = await leavePeerStateP;
    assert.equal(leaveState.playerId, j1.playerId);
    assert.equal(leaveState.active, false);

    console.log('ALL M5 TESTS PASSED');
  } finally {
    s1.disconnect();
    s2.disconnect();
    s3.disconnect();
    await srv.stop();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
