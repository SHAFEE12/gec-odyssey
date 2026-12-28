import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CombatManager } from '../server/combatManager';

test('room challenge requires two members and explicit acceptance', () => {
  const c = new CombatManager(), members = new Set(['a', 'b']);
  assert.equal(c.challenge('one', 'a', 'intruder', members), false);
  assert.equal(c.challenge('one', 'a', 'b', members), true);
  assert.equal(c.accept('one', 'a'), false);
  assert.equal(c.snapshot('one')?.phase, 'invited');
  assert.equal(c.accept('one', 'b'), true);
  assert.equal(c.snapshot('one')?.phase, 'countdown');
  assert.equal(c.input('one', 'intruder', { action: 'light', tick: 0, sequence: 0 }), false);
  assert.equal(c.snapshot('two'), null);
  c.disconnect('one', 'b');
  assert.equal(c.snapshot('one'), null);
});
test('server simulates movement, damage, timeout-safe rounds and mutual rematch', () => {
  const c = new CombatManager(), members = new Set(['a', 'b']);
  assert.equal(c.challenge('arena', 'a', 'b', members), true);
  assert.equal(c.accept('arena', 'b'), true);
  for (let i = 0; i < 60; i++) c.step('arena');
  assert.equal(c.snapshot('arena')?.phase, 'fighting');
  for (let i = 0; i < 8; i++) {
    const s = c.snapshot('arena')!;
    assert.equal(c.input('arena', 'a', { sequence: i, tick: s.fighters[0].tick, action: 'move', x: 0, z: -1, yaw: Math.PI }), true);
    c.step('arena');
  }
  const before = c.snapshot('arena')!;
  assert.ok(before.fighters[0].z < 23);
  assert.equal(c.input('arena', 'a', { sequence: 8, tick: before.fighters[0].tick, action: 'light' }), true);
  for (let i = 0; i < 4; i++) c.step('arena');
  assert.ok(c.snapshot('arena')!.fighters[1].health < 100);
  assert.equal(c.input('arena', 'stranger', { sequence: 1, tick: 0, action: 'light' }), false);
  assert.equal(c.snapshot('elsewhere'), null);
});
test('three timeout draws reach results and require both rematch votes', () => {
  const c = new CombatManager();
  c.challenge('room', 'a', 'b', new Set(['a', 'b'])); c.accept('room', 'b');
  for (let i = 0; i < 5800 && c.snapshot('room')?.phase !== 'results'; i++) c.step('room');
  assert.equal(c.snapshot('room')?.phase, 'results');
  assert.deepEqual(c.snapshot('room')?.wins, [0, 0]);
  assert.equal(c.rematch('room', 'intruder'), false);
  assert.equal(c.rematch('room', 'a'), true);
  assert.equal(c.snapshot('room')?.phase, 'results');
  assert.equal(c.rematch('room', 'b'), true);
  assert.equal(c.snapshot('room')?.phase, 'countdown');
  assert.equal(c.snapshot('room')?.round, 1);
});
