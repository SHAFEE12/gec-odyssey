import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CombatSimulation, createFighter, CombatInput, CombatGeometry } from '../shared/combat/engine';
import { ATTACKS, COMBAT_RELEASE, COMBAT_RULES as R } from '../shared/combat/config';
import { CombatAI, COMBAT_DIFFICULTIES } from '../shared/combat/ai';
import { computeCombatPose, mapCombatClips, REQUIRED_COMBAT_CLIPS } from '../src/combat/combatAnimation';
import { createNeutralPose } from '../src/character/characterAnimator';
import { CombatInputBuffer } from '../shared/combat/inputBuffer';
import { SoloMatch } from '../shared/combat/match';

const geometry: CombatGeometry = { clearStrike: () => true, move: (_id, _from, to) => to };
test('best of three match handles countdown, timeout, draw, results and rematch state', () => {
  const s = setup();
  const m = new SoloMatch(s.sim);
  assert.equal(s.a.state, 'inactive');
  for (let i = 0; i < 180; i++) m.step();
  assert.equal(m.phase, 'fighting');
  s.b.health = 0;
  m.step();
  assert.deepEqual(m.wins, [1, 0]);
  assert.equal(m.phase, 'round_complete');
  for (let i = 0; i < 120; i++) m.step();
  const roundTwo = setup();
  m.nextRound(roundTwo.sim);
  for (let i = 0; i < 180; i++) m.step();
  m.remaining = 1;
  m.step();
  assert.equal(m.lastWinner, 'draw');
  assert.deepEqual(m.wins, [1, 0]);
  for (let i = 0; i < 120; i++) m.step();
  const roundThree = setup();
  m.nextRound(roundThree.sim);
  for (let i = 0; i < 180; i++) m.step();
  roundThree.b.health = 0;
  m.step();
  assert.equal(m.phase, 'results');
  assert.equal(m.winner, 0);
  assert.deepEqual(m.wins, [2, 0]);
  assert.equal(new SoloMatch(setup().sim).round, 1);
});
test('turn rate is tick bounded, takes the short arc and locks during attacks', () => {
  const s = setup();
  for (let i = 0; i < 20; i++) s.send('a', 'move', { yaw: Math.PI });
  assert.equal(s.a.yaw, 0);
  s.step(1);
  assert.ok(Math.abs(s.a.yaw - R.turnSpeed / 60) < 1e-9);
  s.send('a', 'light');
  const locked = s.a.yaw;
  s.step(8);
  assert.equal(s.a.yaw, locked);
  const t = setup();
  t.a.yaw = Math.PI - 0.02;
  t.send('a', 'move', { yaw: -Math.PI + 0.02 });
  t.step(1);
  assert.ok(Math.abs(t.a.yaw - (-Math.PI + 0.02)) < 1e-9);
});
test('one buffered action executes after cooldown and expires during long recovery', () => {
  const s = setup(), buffer = new CombatInputBuffer();
  s.b.position.z = 5;
  s.send('a', 'light'); s.step(30);
  buffer.submit(s.sim, 'a', { sequence: 5, tick: s.sim.tick, action: 'heavy' });
  for (let i = 0; i < 8; i++) { s.step(1); buffer.step(s.sim, 'a'); }
  assert.equal(s.a.attack, 'heavy');
  assert.equal(s.a.attackSerial, 2);
  const t = setup(), expired = new CombatInputBuffer();
  t.send('a', 'heavy'); t.step(30);
  expired.submit(t.sim, 'a', { sequence: 5, tick: t.sim.tick, action: 'light' });
  for (let i = 0; i < 60; i++) { t.step(1); expired.step(t.sim, 'a'); }
  assert.equal(t.a.attackSerial, 1);
});
function setup(g = geometry) {
  const a = createFighter('a', { x: 0, y: 0, z: 0 }, 0);
  const b = createFighter('b', { x: 0, y: 0, z: 1 }, Math.PI);
  const sim = new CombatSimulation([a, b], { x: 0, z: 0, halfSize: 6, floorY: 0 }, g);
  sim.activate();
  const send = (id: string, action: CombatInput['action'], extra: Partial<CombatInput> = {}) =>
    sim.input(id, { sequence: sim.fighters.find(f => f.id === id)!.lastSequence + 1, tick: sim.tick, action, ...extra });
  const step = (n: number) => { for (let i = 0; i < n; i++) sim.step(); };
  return { a, b, sim, send, step };
}

test('state phases, attack spam and explicit deactivation', () => {
  const { a, sim, send, step } = setup();
  assert.ok(send('a', 'light')); assert.equal(a.state, 'startup');
  assert.equal(send('a', 'heavy'), false); assert.equal(send('a', 'dodge'), false);
  step(8); assert.equal(a.state, 'startup'); step(1); assert.equal(a.state, 'active');
  step(5); assert.equal(a.state, 'recovery'); step(17); assert.equal(a.state, 'stance');
  assert.equal(send('a', 'light'), false); step(4); assert.ok(send('a', 'light'));
  sim.deactivate(); assert.equal(send('a', 'light'), false); assert.equal(a.state, 'inactive');
});
test('damage occurs only in active ticks, exactly once per attack', () => {
  const { a, b, send, step } = setup();
  send('a', 'light'); step(8); assert.equal(b.health, 100);
  step(1); assert.equal(b.health, 91); step(20); assert.equal(b.health, 91);
  assert.ok(a.hitIds.has('b'));
});
test('rejects walls, distance, rear-facing, height and non-finite positions', () => {
  for (const change of [
    (s: ReturnType<typeof setup>) => { s.b.position.z = 3; },
    (s: ReturnType<typeof setup>) => { s.a.yaw = Math.PI; },
    (s: ReturnType<typeof setup>) => { s.b.position.y = 1; },
    (s: ReturnType<typeof setup>) => { s.b.position.x = NaN; },
  ]) {
    const s = setup(); change(s); s.send('a', 'kick'); s.step(26); assert.equal(s.b.health, 100);
  }
  const s = setup({ ...geometry, clearStrike: () => false });
  s.send('a', 'heavy'); s.step(30); assert.equal(s.b.health, 100);
});
test('block requires facing and stamina; exhausted guard breaks', () => {
  const s = setup(); s.send('b', 'block'); s.send('a', 'light'); s.step(9);
  assert.equal(s.b.health, 100); assert.ok(s.b.stamina < 90);
  const rear = setup(); rear.b.yaw = 0; rear.send('b', 'block'); rear.send('a', 'light'); rear.step(9);
  assert.equal(rear.b.health, 91);
  const broken = setup(); broken.b.stamina = 2; broken.send('b', 'block'); broken.send('a', 'light'); broken.step(9);
  assert.equal(broken.b.health, 91); assert.equal(broken.b.state, 'stagger'); assert.equal(broken.b.stamina, 0);
});
test('timed parry staggers attacker; expired parry cannot defend', () => {
  const s = setup(); s.send('a', 'heavy'); s.step(18); s.send('b', 'parry'); s.step(6);
  assert.equal(s.b.health, 100); assert.equal(s.a.state, 'stagger');
  const early = setup(); early.send('a', 'heavy'); early.send('b', 'parry'); early.step(24);
  assert.equal(early.b.health, 80);
});
test('dodge has a bounded avoidance window, costs stamina and moves directionally', () => {
  const s = setup({ ...geometry, move: (_id, from) => from });
  s.send('a', 'light'); s.send('b', 'dodge', { x: 1, z: 0 }); s.step(9);
  assert.equal(s.b.health, 100); assert.equal(s.b.stamina, 82);
  s.step(4); assert.equal(s.b.health, 91); // Final active frame catches the ended avoidance window.
  const moving = setup(); moving.send('b', 'dodge', { x: 1, z: 0 }); moving.step(5);
  assert.ok(moving.b.position.x > 0); assert.equal(moving.b.position.z, 1);
});
test('stamina bounds, exhausted attack, regen delay and inactive health preservation', () => {
  const s = setup(); s.a.stamina = 11; assert.equal(s.send('a', 'light'), false);
  s.step(600); assert.equal(s.a.stamina, 100); s.send('a', 'heavy');
  assert.equal(s.a.stamina, 75); s.step(24); assert.equal(s.a.stamina, 75);
  s.step(600); assert.equal(s.a.stamina, 100);
});
test('knockout, explicit safe getup, no automatic return to fighting', () => {
  const s = setup(); s.b.health = 9; s.send('a', 'light'); s.step(9);
  assert.equal(s.b.health, 0); assert.equal(s.b.state, 'knockout');
  assert.equal(s.send('b', 'light'), false); assert.equal(s.sim.recover('b'), false);
  s.step(R.knockoutTicks); assert.equal(s.b.state, 'knockout'); assert.ok(s.sim.recover('b'));
  s.step(R.getupTicks); assert.equal(s.b.state, 'inactive'); assert.equal(s.b.health, 100);
});
test('simultaneous lethal attacks trade independently of participant order', () => {
  const s = setup(); s.a.health = s.b.health = 9;
  s.send('a', 'light'); s.send('b', 'light'); s.step(9);
  assert.equal(s.a.state, 'knockout'); assert.equal(s.b.state, 'knockout');
  assert.equal(s.sim.events.filter(e => e.kind === 'hit').length, 2);
});
test('sequences, stale and future input, unknown participant, forged damage, invalid actions', () => {
  const s = setup(); const input = { sequence: 2, tick: 0, action: 'light' as const };
  assert.equal(s.sim.input('outsider', input), false); assert.ok(s.sim.input('a', input));
  assert.equal(s.sim.input('a', input), false);
  assert.equal(s.send('b', 'heavy', { tick: 100 }), false);
  assert.equal(s.send('b', 'heavy', { tick: -100 }), false);
  assert.equal(s.send('b', 'move', { x: NaN }), false);
  assert.equal(s.send('b', 'damage' as CombatInput['action']), false);
  assert.equal(s.b.health, 100);
  assert.ok(s.sim.input('b', { sequence: 100, tick: 0, action: 'move', damage: 999, health: 0 } as CombatInput));
  assert.equal(s.a.health, 100); assert.equal(s.b.health, 100);
});
test('timed light-light-heavy combo and expiry', () => {
  const s = setup(); s.b.position.z = 5;
  s.send('a', 'light'); s.step(35); s.send('a', 'light'); assert.equal(s.a.combo, 2);
  assert.equal(s.a.until - s.a.since, 7); s.step(33);
  assert.ok(s.send('a', 'heavy')); assert.equal(s.a.combo, 3);
  s.step(120); s.send('a', 'light'); assert.equal(s.a.combo, 1);
});
test('30/60/144 FPS partition equivalence and bounded long-frame catchup', () => {
  const run = (hz: number) => { const s = setup(); s.send('a', 'light'); for (let i = 0; i < hz * 3; i++) s.sim.advance(1 / hz); return s; };
  const a = run(30), b = run(60), c = run(144);
  for (const s of [b, c]) { assert.equal(s.sim.tick, 180); assert.deepEqual(s.sim.fighters, a.sim.fighters); }
  assert.equal(a.sim.advance(60), 15); assert.equal(a.sim.droppedSeconds, 59.75);
  assert.equal(a.sim.advance(NaN), 0);
});
test('movement expires, arena confines fighters, geometry rejects movement', () => {
  const s = setup(); s.send('a', 'move', { x: 1, z: 0 }); s.step(12);
  const x = s.a.position.x; s.step(120); assert.equal(s.a.position.x, x);
  const blocked = setup({ ...geometry, move: (_id, from) => from });
  blocked.send('a', 'move', { x: 1 }); blocked.step(10); assert.equal(blocked.a.position.x, 0);
  for (let i = 0; i < 400; i++) { s.send('a', 'move', { x: 1 }); s.step(1); }
  assert.ok(s.a.position.x <= 6 - R.bodyRadius);
});
test('AI seeded determinism and difficulty changes perception, not damage', () => {
  const run = () => {
    const s = setup(), ai = new CombatAI('normal', 33);
    for (let i = 0; i < 600; i++) { ai.step(s.sim, s.b, s.a); s.step(1); }
    return s;
  };
  assert.deepEqual(run().sim.fighters, run().sim.fighters);
  assert.ok(COMBAT_DIFFICULTIES.easy.reactionTicks > COMBAT_DIFFICULTIES.hard.reactionTicks);
  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    const s = setup(), ai = new CombatAI(difficulty, 1);
    for (let i = 0; i < COMBAT_DIFFICULTIES[difficulty].reactionTicks; i++) { ai.step(s.sim, s.b, s.a); s.step(1); }
    assert.equal(s.b.lastSequence, -1); assert.equal(s.a.health, 100);
    assert.equal(ATTACKS.heavy.damage, 20);
  }
});
test('animation mapping fails closed for generic clips; prototype poses remain finite', () => {
  assert.equal(mapCombatClips(['avaturn_animation', 'hit', 'idle']).missing.length, REQUIRED_COMBAT_CLIPS.length);
  assert.equal(mapCombatClips(['combat_light']).mapped.light, 'combat_light');
  const s = setup(), pose = createNeutralPose();
  for (const state of ['stance', 'startup', 'active', 'recovery', 'blocking', 'parrying', 'dodging', 'stagger', 'knockout', 'getting_up'] as const) {
    s.a.state = state; s.a.attack = 'kick'; computeCombatPose(s.a, 12, pose);
    assert.ok(Object.values(pose).every(v => v === undefined || Number.isFinite(v)));
  }
  assert.deepEqual(COMBAT_RELEASE, { solo: false, multiplayer: false, teams: false });
});
