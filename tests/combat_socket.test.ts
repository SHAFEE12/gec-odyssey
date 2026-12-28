import assert from 'node:assert/strict';
import { test } from 'node:test';
import { io, Socket } from 'socket.io-client';
import { startMultiplayerServer } from '../server/index';
import { CLIENT_EVENTS, MULTIPLAYER_PROTOCOL_VERSION, SERVER_EVENTS } from '../shared/multiplayer/protocol';
import type { CombatSnapshot } from '../shared/combat/network';
import type { RoomJoinedPayload } from '../shared/multiplayer/types';

function next<T>(socket: Socket, event: string, timeout = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off(event, receive); reject(new Error(`Timed out: ${event}`)); }, timeout);
    const receive = (value: T) => { clearTimeout(timer); socket.off(event, receive); resolve(value); };
    socket.on(event, receive);
  });
}
test('socket combat consent, isolation, server health and cancellation', { timeout: 15000 }, async () => {
  const srv = await startMultiplayerServer({ port: 0, host: '127.0.0.1', allowLanDev: true, rateLimitMessagesPerSec: 80 });
  const addr = srv.httpServer.address();
  const url = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 3001}`;
  const a = io(url, { transports: ['websocket'] }), b = io(url, { transports: ['websocket'] }), outsider = io(url, { transports: ['websocket'] });
  const appearance = { gender: 'male', hairStyle: 'short', hairColor: '#111111', skinColor: '#aaaaaa', topStyle: 'hoodie', topColor: '#111111', bottomStyle: 'jeans', bottomColor: '#111111', shoeColor: '#111111', backpackStyle: 'none', backpackColor: '#111111' };
  try {
    await Promise.all([next(a, 'connect'), next(b, 'connect'), next(outsider, 'connect')]);
    const joinedA = next<RoomJoinedPayload>(a, SERVER_EVENTS.ROOM_JOINED);
    a.emit(CLIENT_EVENTS.ROOM_CREATE, { protocolVersion: MULTIPLAYER_PROTOCOL_VERSION, displayName: 'A', appearance });
    const room = await joinedA;
    const joinedB = next<RoomJoinedPayload>(b, SERVER_EVENTS.ROOM_JOINED);
    b.emit(CLIENT_EVENTS.ROOM_JOIN, { protocolVersion: MULTIPLAYER_PROTOCOL_VERSION, inviteCode: room.inviteCode, displayName: 'B', appearance });
    const peer = await joinedB;
    const joinedC = next<RoomJoinedPayload>(outsider, SERVER_EVENTS.ROOM_JOINED);
    outsider.emit(CLIENT_EVENTS.ROOM_CREATE, { protocolVersion: MULTIPLAYER_PROTOCOL_VERSION, displayName: 'C', appearance });
    await joinedC;
    const invite = next<CombatSnapshot>(b, SERVER_EVENTS.COMBAT_STATE);
    a.emit(CLIENT_EVENTS.COMBAT_CHALLENGE, { targetPlayerId: peer.playerId });
    assert.equal((await invite).phase, 'invited');
    outsider.emit(CLIENT_EVENTS.COMBAT_ACCEPT, {});
    const accepted = next<CombatSnapshot>(a, SERVER_EVENTS.COMBAT_STATE);
    b.emit(CLIENT_EVENTS.COMBAT_ACCEPT, {});
    assert.equal((await accepted).phase, 'countdown');
    a.emit(CLIENT_EVENTS.COMBAT_INPUT, { sequence: 1, tick: 0, action: 'light', damage: 9999 });
    const state = next<CombatSnapshot>(a, SERVER_EVENTS.COMBAT_STATE);
    const current = await state;
    assert.equal(current.fighters.every(f => f.health === 100), true);
    const cancelled = new Promise<null>((resolve, reject) => {
      const timer = setTimeout(() => { b.off(SERVER_EVENTS.COMBAT_STATE, receive); reject(new Error('Cancel timeout')); }, 4000);
      const receive = (value: CombatSnapshot | null) => { if (value !== null) return;
        clearTimeout(timer); b.off(SERVER_EVENTS.COMBAT_STATE, receive); resolve(null); };
      b.on(SERVER_EVENTS.COMBAT_STATE, receive);
    });
    a.emit(CLIENT_EVENTS.COMBAT_CANCEL, {});
    assert.equal(await cancelled, null);
  } finally { a.disconnect(); b.disconnect(); outsider.disconnect(); await srv.stop(); }
});
