import assert from 'node:assert/strict';
import { RoomManager } from '../server/roomManager.ts';

const rm = new RoomManager();
const hostRes = rm.createRoom({
  socketId: 'sock_host',
  displayName: 'Kabir',
  appearance: {
    gender: 'male',
    hairStyle: 'short',
    hairColor: '#1f1b18',
    skinColor: '#d8a27c',
    topStyle: 'tshirt',
    topColor: '#8f2424',
    bottomStyle: 'trousers',
    bottomColor: '#b79f78',
    shoeColor: '#23272e',
    backpackStyle: 'classic',
    backpackColor: '#23272e',
  },
});
assert.ok('room' in hostRes);
const { room, player: p1 } = hostRes;

const p2Res = rm.joinRoomByCode({
  inviteCode: room.inviteCode,
  socketId: 'sock_p2',
  displayName: 'Aarav',
  appearance: p1.appearance,
});
assert.ok('player' in p2Res);
const p2 = p2Res.player;

const p3Res = rm.joinRoomByCode({
  inviteCode: room.inviteCode,
  socketId: 'sock_p3',
  displayName: 'Priya',
  appearance: p1.appearance,
});
assert.ok('player' in p3Res);
const p3 = p3Res.player;

// 1. Non-host cannot start Co-op Story
const denied = rm.coopStory.handleAction(room, p2.playerId, { kind: 'start' });
assert.equal(denied.ok, false);

// 2. Host starts Co-op Story -> assigns distinct supporting roles (Lead, Navigator, Comms)
const started = rm.coopStory.handleAction(room, p1.playerId, { kind: 'start' });
assert.equal(started.ok, true);
assert.equal(room.world.coopStory.active, true);
assert.equal(room.world.coopStory.rolesByPlayerId[p1.playerId], 'lead');
assert.equal(room.world.coopStory.rolesByPlayerId[p2.playerId], 'navigator');
assert.equal(room.world.coopStory.rolesByPlayerId[p3.playerId], 'comms');
assert.equal(room.world.coopStory.statusLabel, 'sync_preview');

// 3. Shared conversation synchronization requires connected players to acknowledge
rm.coopStory.handleAction(room, p1.playerId, { kind: 'ack_conversation' });
assert.equal(room.world.coopStory.sceneId, 'coop_briefing');
rm.coopStory.handleAction(room, p2.playerId, { kind: 'ack_conversation' });
assert.equal(room.world.coopStory.sceneId, 'coop_briefing');
rm.coopStory.handleAction(room, p3.playerId, { kind: 'ack_conversation' });
assert.equal(room.world.coopStory.sceneId, 'coop_convoy');

// 4. Group vehicle travel & arrival synchronization
p1.vehicleId = 'car_gate_1';
p2.vehicleId = 'car_gate_1';
p3.vehicleId = 'moto_gate_1';
p1.pos = [300, 1, 28];
p2.pos = [301, 1, 29];
p3.pos = [10, 1, 70]; // Not yet arrived
assert.equal(rm.coopStory.step(room), true);
assert.equal(room.world.coopStory.groupVehicleIds.length, 2);
assert.equal(room.world.coopStory.arrivedPlayerIds.length, 2);
assert.equal(room.world.coopStory.sceneId, 'coop_convoy');

// Disconnect recovery: if p3 disconnects mid-convoy, connected players advance; reconnecting restores snapshot
rm.markSocketDisconnected('sock_p3');
assert.equal(rm.coopStory.step(room), true);
assert.equal(room.world.coopStory.sceneId, 'coop_yard_search');
const recon = rm.reconnectPlayer({
  roomId: room.roomId,
  playerId: p3.playerId,
  reconnectToken: p3Res.reconnectToken,
  socketId: 'sock_p3_re',
});
assert.ok('room' in recon);
assert.equal(recon.room.world.coopStory.sceneId, 'coop_yard_search');

// 5. Coordinated challenge (2 clues scanned by different crew members)
rm.coopStory.handleAction(room, p2.playerId, {
  kind: 'clue_found',
  targetId: 'clue_meera_lanyard',
});
assert.equal(room.world.coopStory.sceneId, 'coop_yard_search');
rm.coopStory.handleAction(room, p3.playerId, {
  kind: 'clue_found',
  targetId: 'clue_vikram_crate',
});
assert.equal(room.world.coopStory.sceneId, 'coop_confrontation');

// 6. Shared aftermath conversation -> group decision majority vote
rm.coopStory.handleAction(room, p1.playerId, { kind: 'ack_conversation' });
rm.coopStory.handleAction(room, p2.playerId, { kind: 'ack_conversation' });
rm.coopStory.handleAction(room, p3.playerId, { kind: 'ack_conversation' });
assert.ok(room.world.coopStory.activeDecision !== null);

rm.coopStory.handleAction(room, p1.playerId, {
  kind: 'vote_decision',
  optionId: 'decrypt_drive',
});
rm.coopStory.handleAction(room, p2.playerId, {
  kind: 'vote_decision',
  optionId: 'stakeout_ridge',
});
rm.coopStory.handleAction(room, p3.playerId, {
  kind: 'vote_decision',
  optionId: 'stakeout_ridge',
});
assert.equal(room.world.coopStory.activeDecision?.resolvedOptionId, 'stakeout_ridge');
assert.equal(room.world.coopStory.sceneId, 'coop_debrief');
console.log('PASS: Cooperative story roles, convoy travel, disconnect recovery & group decision sync');
