const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/legacy/campaign/engine.ts');
const H = require('../src/legacy/engine.ts');
const city = (s, id = 'zhuo') => C.getCity(s, id);
const officer = (s, id = 'liu') => C.getOfficer(s, id);
const act = (s, type, who = 'liu', extra = {}) => C.command(s, { type, city: 'zhuo', officer: who, ...extra });
const march = s => act(s, 'march', 'liu', { target: 'pingyuan', detachments: ['liu', 'guan', 'zhang'].map(id => ({ officer: id, troops: 1500, formation: officer(s, id).formations[0] })) });
function playSiege(state) {
  let s = state;
  for (let n = 0; n < 12 && s.activeBattle.tactical.status === 'playing'; n++) {
    const ids = s.activeBattle.tactical.units.filter(u => u.side === 'player').map(u => u.id);
    for (const id of ids) {
      let b = s.activeBattle.tactical, u = b.units.find(u => u.id === id);
      if (!H.alive(u) || b.status !== 'playing') continue;
      const enemies = H.living(b).filter(e => e.side === 'enemy');
      const choices = [...H.reachable(b, u).values()].sort((a, z) => Math.min(...enemies.map(e => H.dist(a, e))) - Math.min(...enemies.map(e => H.dist(z, e))) || a.cost - z.cost);
      const point = choices[0];
      if (point.path.length) s = C.command(s, { type: 'battle', command: { type: 'move', unit: id, x: point.x, y: point.y } });
      b = s.activeBattle.tactical; u = b.units.find(u => u.id === id);
      const choicesToHit = ['attack', ...H.skills(b, u)].filter(sk => ['damage', 'spell'].includes(H.SKILLS[sk].type) && u.mp >= H.SKILLS[sk].cost)
        .flatMap(skill => H.targets(b, u, skill).map(t => ({ skill, target: t.id, score: H.preview(b, u, t, skill).damage + (t.id === 'boss' ? 20 : 0) })));
      choicesToHit.sort((a, z) => z.score - a.score);
      const hit = choicesToHit[0];
      s = C.command(s, { type: 'battle', command: { type: 'action', unit: id, skill: hit?.skill || 'guard', target: hit?.target } });
    }
    if (s.activeBattle.tactical.status === 'playing') s = C.command(s, { type: 'battle', command: { type: 'end' } });
  }
  return s;
}
test('eight-city graph is connected and reciprocal; twelve formations and roster references are valid', () => {
  const s = C.createGame(), seen = new Set(['zhuo']), queue = ['zhuo'];
  while (queue.length) for (const id of city(s, queue.shift()).neighbors) if (!seen.has(id)) { seen.add(id); queue.push(id); }
  assert.equal(seen.size, 8); assert.equal(Object.keys(C.FORMATIONS).length, 12);
  for (const c of s.cities) for (const id of c.neighbors) assert(city(s, id).neighbors.includes(c.id));
  for (const o of s.officers) { assert(city(s, o.city)); for (const f of o.formations) assert(C.FORMATIONS[f]); }
});
test('orders, actor availability and payments are atomic, including failed commands', () => {
  const s = C.createGame(), original = C.clone(s), n = act(s, 'farm');
  assert.deepEqual(s, original); assert.equal(n.orders, 2); assert(officer(n).acted);
  assert.equal(city(n).gold, city(s).gold - 150); assert(city(n).agriculture > city(s).agriculture);
  assert.throws(() => act(n, 'commerce'), /尚未行动/);
  city(s).gold = 0; const copy = C.clone(s); assert.throws(() => act(s, 'farm'), /资源不足/); assert.deepEqual(s, copy);
  assert.throws(() => act(s, 'bogus'), /未知/);
});
test('council rewards only once, fame changes next-month order budget and a new year resets council', () => {
  let s = C.command(C.createGame(), { type: 'council', goal: 'fame' });
  for (let n = 0; n < 4; n++) { if (n === 3) s = C.command(s, { type: 'month' }); s = act(s, 'relief', ['liu', 'guan', 'zhang', 'jian'][n]); }
  assert(s.objective.claimed); assert.equal(s.fame, 230); assert.equal(s.orders, 2);
  s = C.command(s, { type: 'month' }); assert.equal(s.orders, 4);
  const fame = s.fame; s = act(s, 'farm'); assert.equal(s.fame, fame);
  assert.throws(() => C.command(s, { type: 'council', goal: 'grain' }), /已定/);
  s.month = 12; s = C.command(s, { type: 'month' }); assert.equal(s.year, 185); assert.equal(s.objective, null);
});
test('appointing a department improves matching work and governor affects income without repeated rewards', () => {
  let s = act(C.createGame(), 'appoint', 'jian', { role: 'interior' });
  s = C.command(s, { type: 'month' });
  const assigned = act(s, 'farm', 'jian'), plain = C.clone(s); officer(plain, 'jian').department = null;
  assert.equal(city(assigned).agriculture - city(act(plain, 'farm', 'jian')).agriculture, 2);
  const noGovernor = C.clone(s); city(noGovernor).governor = null;
  assert(city(C.command(s, { type: 'month' })).gold > city(C.command(noGovernor, { type: 'month' })).gold);
});
test('recruitment dilutes training; training raises it; all capped stats stay within bounds', () => {
  let s = C.createGame(); const training = city(s).training;
  s = act(s, 'recruit'); assert.equal(city(s).troops, 6000); assert(city(s).training < training);
  s = act(s, 'train', 'guan'); assert(city(s).training > training);
  city(s).support = 99; s = act(s, 'relief', 'zhang'); assert.equal(city(s).support, 100);
});
test('search and hire use actual discovered talent; new hires cannot act twice in the same month', () => {
  let s = C.createGame(); assert.throws(() => act(s, 'hire', 'liu', { person: 'tian' }), /已发现/);
  s = act(s, 'search', 'jian'); assert(officer(s, 'tian').discovered);
  s = act(s, 'hire', 'liu', { person: 'tian' }); assert.equal(officer(s, 'tian').faction, 'liu'); assert(officer(s, 'tian').acted);
  assert.throws(() => act(s, 'hire', 'guan', { person: 'tian' }), /已发现/);
});
test('rank and formation study have gates, costs and concrete capacity effects', () => {
  let s = C.createGame(); assert.throws(() => act(s, 'rank'), /晋位/);
  officer(s).bravery = 100; s = act(s, 'rank'); assert.equal(C.capacity(officer(s)), 2500);
  s = act(s, 'study', 'zhang', { formation: 'square' }); assert(officer(s, 'zhang').formations.includes('square'));
  assert.equal(officer(s, 'zhang').bravery, 10);
});
test('alliance threshold, expiry, war and scheme restrictions are enforced', () => {
  let s = C.createGame(); assert.throws(() => act(s, 'alliance', 'jian', { faction: 'han' }), /达到60/);
  s = act(s, 'gift', 'jian', { faction: 'han' }); s = act(s, 'alliance', 'liu', { faction: 'han' }); assert(C.allied(s, 'han'));
  assert.throws(() => act(s, 'spy', 'guan', { target: 'beiping' }), /盟约/);
  assert.throws(() => act(s, 'march', 'guan', { target: 'beiping', detachments: [{ officer: 'guan', troops: 1500, formation: 'fish' }] }), /盟约/);
  s.tick = 6; assert(!C.allied(s, 'han'));
});
test('scheme preview is deterministic and does not mutate state; enemy damage and intelligence expire correctly', () => {
  const s = C.createGame(), command = { type: 'sabotage', city: 'zhuo', officer: 'jian', target: 'pingyuan' }, original = C.clone(s);
  const p = C.preview(s, command); assert(p.ok); assert.deepEqual(s, original);
  const next = C.command(s, command); assert.equal(city(next, 'pingyuan').defense, 28); assert.equal(city(next, 'pingyuan').food, 3900);
  const spy = act(s, 'spy', 'liu', { target: 'pingyuan' }); assert.equal(city(spy, 'pingyuan').intelUntil, 3);
  assert.throws(() => act(s, 'rumor', 'zhang', { target: 'pingyuan' }), /智力/);
});
test('transport conserves money and troops, charges food, blends training and moves governors', () => {
  const s = C.createGame(); city(s, 'pingyuan').faction = 'liu'; city(s, 'pingyuan').training = 80;
  const beforeGold = C.friendly(s).reduce((a, c) => a + c.gold, 0), beforeFood = C.friendly(s).reduce((a, c) => a + c.food, 0);
  const n = act(s, 'transfer', 'liu', { target: 'pingyuan', gold: 300, food: 500, troops: 1000, moveOfficer: true });
  assert.equal(C.friendly(n).reduce((a, c) => a + c.gold, 0), beforeGold);
  assert.equal(C.friendly(n).reduce((a, c) => a + c.food, 0), beforeFood - 50);
  assert.equal(city(n).troops + city(n, 'pingyuan').troops, 6800);
  assert.equal(officer(n).city, 'pingyuan'); assert.equal(city(n).governor, null);
  for (const value of [-1, NaN, 1.5]) assert.throws(() => act(s, 'transfer', 'liu', { target: 'pingyuan', gold: value }), /整数/);
});
test('monthly income, food upkeep, September harvest, June flood and shortages are deterministic', () => {
  const s = C.createGame(), n = C.command(s, { type: 'month' });
  assert.equal(city(n).food, city(s).food - 260); assert(city(n).gold > city(s).gold); assert.equal(n.month, 2); assert(!officer(n).acted);
  s.month = 9; assert(city(C.command(s, { type: 'month' })).food > city(s).food);
  s.month = 6; city(s).flood = 0; assert(city(C.command(s, { type: 'month' })).food < city(n).food);
  city(s).food = 0; const shortage = C.command(s, { type: 'month' }); assert.equal(city(shortage).morale, 45); assert.equal(city(shortage).food, 0);
});
test('AI raids are announced a full player month ahead and can be prevented by capturing the source', () => {
  let s = C.createGame();
  for (let i = 0; i < 3; i++) s = C.command(s, { type: 'month' });
  assert.equal(s.tick, 3); assert.equal(s.warnings.length, 1); assert.equal(city(s).faction, 'liu');
  city(s, 'pingyuan').faction = 'liu'; city(s).troops = 0;
  s = C.command(s, { type: 'month' }); assert.equal(city(s).faction, 'liu');
});
test('march reserves exact troops and food and prevents concurrent month/action commands', () => {
  const s = C.createGame(), n = march(s);
  assert.equal(city(n).troops, 700); assert.equal(city(n).food, 3300); assert.equal(n.orders, 2);
  assert.equal(n.activeBattle.tactical.commander, 'liu'); assert.equal(city(n).governor, null);
  assert(n.activeBattle.detachments.every(d => officer(n, d.officer).acted));
  assert.throws(() => C.command(n, { type: 'month' }), /完成战斗/);
  assert.throws(() => act(s, 'march', 'liu', { target: 'pingyuan', detachments: [{ officer: 'liu', troops: 1700, formation: 'crane' }] }), /带兵范围/);
});
test('formation movement, physical damage, preview and training affect the actual tactical engine', () => {
  const s = march(C.createGame()), b = s.activeBattle.tactical, a = b.units[0], e = b.units.find(u => u.id === 'boss');
  const plain = H.clone(a); delete plain.formationStats;
  a.formationStats = C.FORMATIONS.fast; assert.equal(H.movePoints(a), H.movePoints(plain) + 2);
  a.formationStats = C.FORMATIONS.arrow; assert(H.damage(b, a, e) > H.damage(b, plain, e));
  const trained = C.createGame(); city(trained).training = 100; assert(march(trained).activeBattle.tactical.units[0].hp > b.units[0].hp);
});
test('a legal siege can be won, claimed once, replayed and continued from serialized state', () => {
  const initial = C.createGame(), marching = march(initial), final = playSiege(marching);
  assert.equal(final.activeBattle.tactical.status, 'won');
  const settled = C.command(final, { type: 'settle' });
  assert.equal(city(settled, 'pingyuan').faction, 'liu'); assert.equal(officer(settled).city, 'pingyuan');
  assert.equal(settled.settledBattles.length, 1); assert.throws(() => C.command(settled, { type: 'settle' }), /未知/);
  const replay = settled.commands.reduce((s, c) => C.command(s, c), initial); assert.deepEqual(replay, settled);
  const restored = JSON.parse(JSON.stringify(marching)); assert.deepEqual(playSiege(restored), final);
});
test('retreat restores surviving forces without duplicate troops or unearned bravery, and sieges time out', () => {
  const initial = C.createGame(), marching = march(initial), returned = C.command(marching, { type: 'retreat' });
  assert.equal(city(returned).troops, city(initial).troops); assert.equal(city(returned).food, 3300); assert.equal(returned.fame, 115); assert(!returned.activeBattle);
  assert.equal(officer(returned).bravery, officer(initial).bravery);
  const b = marching.activeBattle.tactical; b.round = 12;
  const timeout = C.command(marching, { type: 'battle', command: { type: 'end' } }); assert.equal(timeout.activeBattle.tactical.status, 'lost');
});
test('a different commander works and simultaneous objective loss favors defeat', () => {
  let s = act(C.createGame(), 'march', 'guan', { target: 'pingyuan', detachments: [{ officer: 'guan', troops: 2000, formation: 'fish' }] });
  assert.equal(s.activeBattle.tactical.commander, 'guan');
  s = C.command(s, { type: 'battle', command: { type: 'action', unit: 'guan', skill: 'guard' } });
  assert.equal(s.activeBattle.tactical.status, 'playing');
  for (const id of ['guan', 'boss']) s.activeBattle.tactical.units.find(u => u.id === id).hp = 0;
  s = C.command(s, { type: 'battle', command: { type: 'end' } }); assert.equal(s.activeBattle.tactical.status, 'lost');
});
test('a full legal three-city campaign reaches victory through training, recruitment and repeated sieges', () => {
  let s = C.command(C.createGame(), { type: 'council', goal: 'conquest' }), from = 'zhuo';
  for (const target of ['pingyuan', 'ye', 'puyang']) {
    if (from !== 'zhuo') {
      s = C.command(s, { type: 'month' });
      s = C.command(s, { type: 'train', city: from, officer: 'liu' });
      for (const id of ['guan', 'zhang', ...(from === 'pingyuan' ? ['jian'] : [])]) s = C.command(s, { type: 'recruit', city: from, officer: id });
      s = C.command(s, { type: 'month' });
    }
    s = C.command(s, { type: 'march', city: from, officer: 'liu', target, detachments: ['liu', 'guan', 'zhang'].map(id => ({ officer: id, troops: 1500, formation: officer(s, id).formations[0] })) });
    s = playSiege(s); assert.equal(s.activeBattle.tactical.status, 'won', target + ' must be winnable');
    s = C.command(s, { type: 'settle' }); from = target;
    if (target === 'pingyuan') s = C.command(s, { type: 'transfer', city: 'zhuo', officer: 'jian', target: 'pingyuan', moveOfficer: true });
  }
  assert.equal(s.status, 'won'); assert.equal(s.settledBattles.length, 3);
  assert(s.cities.every(c => c.food >= 0 && c.gold >= 0 && c.troops >= 0));
  assert.equal(s.commands.reduce((current, c) => C.command(current, c), C.createGame()).status, 'won');
});
