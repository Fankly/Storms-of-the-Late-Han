const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../src/legacy/engine.ts');
const get = (s, id) => s.units.find(u => u.id === id);
const action = (s, unit, skill, target, more = {}) => H.command(s, { type: 'action', unit, skill, target, ...more });
function duel() {
  const s = H.createBattle();
  // Keep the real mission and boss alive, but remove unrelated combatants.
  for (const u of s.units) if (!['liu', 'guan', 'zhang', 'guard', 'boss'].includes(u.id)) u.removed = true;
  Object.assign(get(s, 'liu'), { x: 2, y: 1 }); Object.assign(get(s, 'guard'), { x: 3, y: 1 });
  Object.assign(get(s, 'guan'), { x: 3, y: 0 }); Object.assign(get(s, 'zhang'), { x: 4, y: 0 });
  return s;
}
test('cavalry cannot enter forest/high ground and movement cannot end on occupied or objective cells', () => {
  const s = H.createBattle(), u = get(s, 'guan'), original = H.clone(s);
  const r = H.reachable(s, u, 30);
  assert(!r.has('5,3')); assert(!r.has('9,4')); assert(!r.has('8,5')); assert(!r.has('12,2'));
  assert(r.has('4,4')); assert.deepEqual(s, original);
  const n = H.command(s, { type: 'move', unit: 'liu', x: 4, y: 5 });
  assert.throws(() => H.command(n, { type: 'move', unit: 'liu', x: 4, y: 4 }), /一次/);
});
test('a thrust pushes off city terrain before checking counter and preview matches actual damage', () => {
  const s = duel(); s.map[1][3] = 'city';
  const beforeHp = get(s, 'liu').hp, beforeTarget = get(s, 'guard').hp;
  const p = H.preview(s, get(s, 'liu'), get(s, 'guard'), 'thrust');
  const next = action(s, 'liu', 'thrust', 'guard');
  assert.equal(get(next, 'guard').x, 4); assert.equal(get(next, 'liu').hp, beforeHp);
  assert.equal(beforeTarget - get(next, 'guard').hp, p.damage); assert.equal(p.counter, 0);
  assert.equal(get(next, 'liu').mp, get(s, 'liu').mp - 4);
});
test('a blocked thrust causes breach and still allows one counter', () => {
  const s = duel(); s.map[1][4] = 'river';
  const next = action(s, 'liu', 'thrust', 'guard');
  assert.equal(get(next, 'guard').x, 3); assert(get(next, 'guard').breach); assert(get(next, 'guard').counter);
  assert(get(next, 'liu').hp < get(s, 'liu').hp);
});
test('defender counters once per opposing phase and refreshes on the next phase', () => {
  let s = duel(); const targetHp = get(s, 'guan').hp;
  s = action(s, 'liu', 'attack', 'guard'); assert(get(s, 'guard').counter);
  s = action(s, 'guan', 'attack', 'guard'); assert.equal(get(s, 'guan').hp, targetHp);
  assert.throws(() => action(s, 'liu', 'attack', 'guard'), /尚未行动/);
  s = H.command(s, { type: 'end' }); assert.equal(s.phase, 'player'); assert.equal(s.round, 2);
  assert.equal(get(s, 'guard').counter, false);
});
test('harass prevents counter and a shaken escort opens the cart capture window', () => {
  let s = H.createBattle(2); const cart = get(s, 'cartA');
  Object.assign(get(s, 'liu'), { x: 12, y: 5 }); Object.assign(get(s, 'guan'), { x: 11, y: 5 });
  assert.throws(() => action(s, 'liu', 'interact', 'cartA'), /护卫/);
  assert.equal(H.captureBlockers(s, cart).length, 1);
  s = action(s, 'guan', 'harass', 'escortA'); assert(get(s, 'escortA').shaken);
  s = action(s, 'liu', 'interact', 'cartA'); assert.equal(s.captures, 1); assert(get(s, 'cartA').removed);
  assert.deepEqual(s.cartsStopped, ['cartA']);
});
test('charge spends movement and action, is atomic on invalid target, and riding unlocks one retreat', () => {
  const s = H.createBattle(2, { course: 'riding' });
  Object.assign(get(s, 'rider'), { x: 7, y: 5 });
  const original = H.clone(s);
  assert.throws(() => action(s, 'guan', 'charge', 'bow', { x: 6, y: 5 }), /范围/);
  assert.deepEqual(s, original);
  const next = action(s, 'guan', 'charge', 'rider', { x: 6, y: 5 });
  assert.equal(get(next, 'guan').hp, get(s, 'guan').hp); assert(get(next, 'guan').retreat);
  const final = H.command(next, { type: 'move', unit: 'guan', x: 6, y: 6 });
  assert(!get(final, 'guan').retreat); assert.throws(() => H.command(final, { type: 'move', unit: 'guan', x: 5, y: 6 }));
});
test('ironwall reduces incoming damage and protects adjacent allies without consuming their actions', () => {
  const s = H.createBattle(2, { course: 'short' }); Object.assign(get(s, 'guan'), { x: 2, y: 6 });
  const before = H.damage(s, get(s, 'escortA'), get(s, 'liu'));
  const next = action(s, 'liu', 'ironwall');
  assert(Math.abs(H.damage(next, get(next, 'escortA'), get(next, 'liu')) - before * .6) <= 1);
  assert(!get(next, 'guan').acted); assert(get(next, 'liu').acted);
  assert(H.damage(next, get(next, 'escortA'), get(next, 'guan')) < H.damage(s, get(s, 'escortA'), get(s, 'guan')));
});
test('beacon cancels reinforcements; otherwise turn-three reinforcements wait until turn four', () => {
  const s = H.createBattle(2); s.round = 3; s.flags.beacon = true;
  const no = H.command(s, { type: 'end' }); assert(!no.units.some(u => u.arrived));
  s.flags.beacon = false;
  const yes = H.command(s, { type: 'end' });
  const reinforcements = yes.units.filter(u => u.arrived); assert.equal(reinforcements.length, 2);
  assert.deepEqual(reinforcements.map(u => [u.x, u.y]), [[14, 2], [14, 10]]);
  assert(reinforcements.every(u => !u.acted));
});
test('carts obey blockers and ford cost, cannot attack, and reaching the exit loses the mission', () => {
  const s = H.createBattle(2);
  for (const u of s.units) if (u.side === 'enemy' && u.job !== 'cart') u.removed = true;
  Object.assign(get(s, 'liu'), { x: 11, y: 6 });
  const block = H.command(s, { type: 'end' }); assert.equal(get(block, 'cartA').x, 12);
  const ford = get(s, 'cartB'); Object.assign(ford, { x: 9, y: 9, path: [{ x: 8, y: 9 }, { x: 7, y: 9 }] });
  const crossing = H.command(s, { type: 'end' }); assert.equal(get(crossing, 'cartB').x, 8);
  Object.assign(get(s, 'cartA'), { x: 1, y: 6, path: [{ x: 0, y: 6 }] });
  const loss = H.command(s, { type: 'end' }); assert.equal(loss.status, 'lost'); assert.match(loss.reason, /驶离/);
});
test('victory does not require optional objectives; Liu Bei retreat is a failure', () => {
  const s = duel(); Object.assign(get(s, 'boss'), { x: 3, y: 1, hp: 1 }); get(s, 'guard').removed = true; s.flags.captured = true;
  const won = action(s, 'liu', 'attack', 'boss'); assert.equal(won.status, 'won'); assert(!won.flags.city);
  const loss = duel(); get(loss, 'liu').hp = 1;
  const lost = action(loss, 'liu', 'attack', 'guard'); assert.equal(lost.status, 'lost');
});
test('double-shot and follow-up previews match actual totals even with breach/guard', () => {
  for (const skill of ['attack', 'volley', 'fire', 'whirlpool']) {
    const s = H.createBattle(2, { recruit: skill === 'fire' ? 'mage' : 'archer' });
    const a = get(s, 'recruit'), b = get(s, 'rider'); Object.assign(a, { x: 7, y: 6, agi: 80 }); Object.assign(b, { x: 9, y: 6, breach: true, guard: true });
    const p = H.preview(s, a, b, skill), next = action(s, 'recruit', skill, 'rider');
    assert.equal(b.hp - get(next, 'rider').hp, p.damage); assert.equal(a.hp - get(next, 'recruit').hp, p.counter);
  }
});
test('deterministic replay and full snapshot restoration include carts, MP, objectives and counters', () => {
  const s = H.createBattle(2), commands = [{ type: 'move', unit: 'liu', x: 6, y: 5 }, { type: 'action', unit: 'liu', skill: 'guard' }, { type: 'end' }];
  const replay = () => commands.reduce((state, command) => H.command(state, command), H.clone(s));
  const a = replay(), b = replay(); assert.deepEqual(a, b); assert.notDeepEqual(a, s);
  assert.deepEqual(H.clone(s), s); assert.equal(get(s, 'cartA').x, 12); assert.equal(s.round, 1);
});
for (const run of require('./fixtures/playthroughs.json')) {
  test('full legal playthrough: ' + run.name, () => {
    const initial = H.createBattle(run.mission, run.options);
    const final = run.commands.reduce((s, c) => H.command(s, c), initial);
    assert.equal(final.status, 'won'); assert.equal(final.round, run.round); assert.equal(final.captures, run.captures);
    assert(H.alive(get(final, 'liu')));
    assert(final.units.some(u => H.alive(u) && u.side === 'enemy'), 'winning must not require clearing the entire board');
    assert.equal(initial.round, 1); assert.equal(initial.commands.length, 0);
  });
}
