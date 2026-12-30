'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core/campaign.ts');
const B = require('../src/core/battle.ts');
const A = require('./h0_bot.cjs');

const month = (s, manualDefense = false) => C.command(s, { type: 'month', manualDefense });
const officer = C.getOfficer;
const city = (s, id = 'pingyuan') => C.getCity(s, id);
const unit = (t, id) => t.units.find(u => u.id === id);
const template = (s, key, kind = 'siege') => A.marchTemplate(s, 'zhuo', kind, key);
const study = (s, course, ...students) => C.command(s, { type: 'study', city: 'zhuo', course, students });
const mod = (s, id, course, choice) => C.command(s, { type: 'courseMod', officer: id, course, mod: choice });
const launch = (s, ...ids) => ({
  type: 'launch', kind: 'siege', city: 'zhuo', target: 'pingyuan', commander: ids[0],
  detachments: ids.map(id => ({ officer: id, troops: 1200, formation: officer(s, id).formation })),
});
const tactical = (s, ...ids) => C.command(s, launch(s, ...ids)).activeBattle.tactical;

test('三个编成按人数、兵粮调整，沿用合法阵形，不带重复或已行动武将', () => {
  const s = C.createGame(), original = C.clone(s);
  for (const [key, count, troops] of [['heavy', 3, 1500], ['balanced', 3, 1200], ['light', 2, 700]]) {
    const cmd = template(s, key);
    assert.equal(cmd.detachments.length, count);
    assert.ok(cmd.detachments.every(d => d.troops === troops));
    assert.equal(new Set(cmd.detachments.map(d => d.officer)).size, count);
    assert.ok(C.preview(s, cmd).ok);
  }
  assert.deepEqual(s, original);
  assert.throws(() => template(s, 'light', 'rescue'), /二月/);
  const few = study(s, 'riding', 'guan', 'zhang');
  city(few, 'zhuo').food = 231;
  const plan = template(few, 'heavy');
  assert.deepEqual(plan.detachments.map(d => d.officer), ['liu', 'jian']);
  assert.ok(C.preview(few, plan).ok);
  city(few, 'zhuo').troops = 501;
  assert.equal(template(few, 'heavy').detachments.length, 1);
  city(few, 'zhuo').troops = 499;
  assert.throws(() => template(few, 'heavy'), /500/);
});

test('三档推演逐项对照实际出征、战斗、月结、次月自动反攻，推演不消耗进度', () => {
  const s = C.createGame(), before = C.clone(s);
  for (const key of ['heavy', 'balanced', 'light']) {
    const cmd = template(s, key), sim = A.simulateMarch(s, cmd);
    assert.ok(sim.report.won);
    let game = C.command(s, cmd);
    while (game.activeBattle.tactical.status === 'playing') {
      game.activeBattle.tactical = A.autoPlayerPhase(game.activeBattle.tactical);
    }
    assert.equal(game.activeBattle.tactical.round, sim.round);
    game = C.command(game, { type: 'settle' });
    assert.equal(game.lastReport.survivors, sim.report.survivors);
    assert.equal(game.lastReport.botAssisted, true);
    assert.equal(city(game, 'zhuo').troops, sim.homeTroops);
    assert.equal(city(s, 'zhuo').food - city(game, 'zhuo').food, sim.foodCost);
    assert.equal(sim.orders, game.orders);
    const warned = month(game), w = warned.warnings[0];
    assert.equal(sim.counter.power, w.power);
    assert.equal(sim.counter.margin, C.defenseInfo(warned, 'pingyuan', w.power).margin);
    assert.equal(sim.counter.held, month(warned).cleared);
    assert.equal(sim.counter.held, key !== 'light');
    assert.equal(sim.counter.shortfall > 0, key === 'light');
    assert.deepEqual(s, before);
  }
});

test('支线推演不锁路线，首胜和断粮凭证只在正式战斗消耗，失败不虚构反攻', () => {
  const s = C.createGame('feb-prep'), before = C.clone(s);
  for (const kind of ['rescue', 'intercept']) {
    const r = A.simulateMarch(s, template(s, 'heavy', kind));
    assert.ok(r.report.won);
    assert.equal(r.counter, null);
  }
  assert.deepEqual(s, before);
  const after = month(A.launchAndFight(s, template(s, 'heavy', 'intercept')).state);
  const snap = C.clone(after);
  const weak = launch(after, 'jian');
  weak.detachments[0].troops = 500;
  const failed = A.simulateMarch(after, weak);
  assert.equal(failed.report.won, false);
  assert.equal(failed.counter, null);
  assert.ok(after.grainDelayReady);
  assert.deepEqual(after, snap);
  assert.equal(C.command(after, weak).activeBattle.tactical.reinforcement.plannedRound, 4);
  weak.detachments[0].troops = 499;
  assert.throws(() => A.simulateMarch(after, weak), /500/);
  assert.deepEqual(after, snap);
});

// 合法直攻生成共同的二月存档，各用例从独立副本出发。
const opening = C.createGame();
const locked = month(A.launchAndFight(opening, template(opening, 'heavy')).state);

test('手动守城暂缓月末，太守领军、最多三人、已行动可守城，兵粮月令不重复扣除', () => {
  const g = C.command(locked, { type: 'transfer', city: 'zhuo', target: 'pingyuan', officer: 'jian', moveOfficer: true, troops: 101 });
  const s = C.command(g, { type: 'appoint', city: 'pingyuan', officer: 'guan', role: 'governor' });
  const d = month(s, true), b = d.activeBattle, t = b.tactical;
  assert.equal(b.kind, 'defense');
  assert.deepEqual([t.width, t.height, t.limit, b.commander], [14, 10, 8, 'guan']);
  assert.equal(b.detachments.length, 3);
  assert.equal(b.detachments.reduce((sum, x) => sum + x.troops, 0), city(s).troops);
  assert.deepEqual(C.defenseRoster(s, s.warnings[0]), b.detachments);
  assert.equal(t.map[4][11], 'city');
  assert.equal(t.map[5][8], 'gate');
  assert.equal(t.map[1][8], 'gate');
  assert.equal(t.reinforcement, null);
  assert.equal(t.units.filter(u => u.side === 'enemy').reduce((sum, u) => sum + u.hp, 0), Math.round(b.sourceTroops * .55));
  assert.deepEqual(d.cities, s.cities);
  assert.deepEqual([d.month, d.orders, b.foodCost], [s.month, s.orders, 0]);
  assert.ok(d.pendingMonth);
  assert.throws(() => month(d), /战斗/);
  assert.throws(() => C.command(d, { type: 'settle' }), /尚未结束/);
});

test('完整守城回放跨 JSON 续档，结算一次、据实耗粮、发经验、通关后不重复反攻', () => {
  let s = month(locked, true);
  const start = C.clone(s);
  s.activeBattle.tactical = A.autoPlayerPhase(s.activeBattle.tactical);
  const packed = JSON.parse(JSON.stringify({ version: 1, state: s, preBattle: locked, history: [locked] }));
  const restored = C.restoreSave(packed);
  assert.deepEqual(restored.state, s);
  assert.deepEqual(restored.preBattle, locked);
  const final = restored.state;
  final.activeBattle.tactical = A.autoBattle(final.activeBattle.tactical);
  assert.equal(final.activeBattle.tactical.status, 'won');
  assert.throws(() => C.command(final, { type: 'retreat' }), /已经结束/);
  const won = C.command(final, { type: 'settle' });
  assert.equal(won.lastReport.botAssisted, true);
  assert.ok(won.cleared);
  assert.equal(won.clearedDate, '184年2月末');
  assert.equal(won.pendingMonth, null);
  assert.equal(won.activeBattle, null);
  assert.equal(won.tick, start.tick + 1);
  assert.equal(city(won).troops, won.lastReport.survivors);
  assert.equal(city(won).food, city(start).food - Math.ceil(won.lastReport.survivors / 20));
  assert.equal(city(won, 'ye').troops, city(start, 'ye').troops + 120);
  assert.equal(won.fame, start.fame + 10);
  assert.equal(officer(won, 'liu').experience, officer(start, 'liu').experience + 180);
  assert.equal(officer(won, 'jian').experience, officer(start, 'jian').experience + 108);
  assert.equal(officer(won, 'liu').bravery, officer(start, 'liu').bravery + 40);
  assert.equal(won.settledBattles.length, 2);
  assert.ok(won.pingyuanGuard.counterDone);
  assert.deepEqual(month(won).warnings, []);
  const duplicate = C.clone(final);
  duplicate.settledBattles.push(final.activeBattle.id);
  assert.throws(() => C.command(duplicate, { type: 'settle' }), /已.*结算/);
  assert.throws(() => C.restoreSave({ ...start, pendingMonth: null }), /待结算/);
});

test('手动守城第八回合先判城池占领，张宝仍在也可守满获胜', () => {
  const t = month(locked, true).activeBattle.tactical;
  t.round = 8;
  const last = B.command(t, { type: 'end' });
  assert.equal(last.status, 'won');
  assert.match(last.reason, /坚守8回合/);
  assert.ok(B.alive(unit(last, 'boss')));
  Object.assign(unit(t, 'siege-rider'), { x: 11, y: 4 });
  const lost = B.command(t, { type: 'end' });
  assert.equal(lost.status, 'lost');
  assert.match(lost.reason, /城池/);
});

test('弃城与薄兵失守均撤将不回兵、库存留城、不重复领攻城奖励，允许再收复', () => {
  const cmd = launch(opening, 'liu', 'guan', 'zhang');
  cmd.detachments.forEach(d => d.troops = 500);
  const warned = month(A.launchAndFight(opening, cmd).state);
  const d = month(warned, true), retreat = C.command(d, { type: 'retreat' });
  d.activeBattle.tactical = A.autoBattle(d.activeBattle.tactical);
  assert.equal(d.activeBattle.tactical.status, 'lost');
  for (const failed of [retreat, C.command(d, { type: 'settle' })]) {
    assert.equal(failed.lastReport.survivors, 0);
    assert.ok(failed.lastReport.detachments.every(x => x.returned === 0));
    assert.equal(failed.fame, warned.fame);
    assert.equal(failed.month, 3);
    assert.equal(failed.cleared, false);
    assert.equal(failed.pendingMonth, null);
    assert.equal(city(failed).troops, 800);
    assert.equal(city(failed).governor, null);
    assert.equal(city(failed).food, city(warned).food);
    assert.equal(city(failed).gold, city(warned).gold);
    assert.equal(city(failed, 'zhuo').troops, city(warned, 'zhuo').troops);
    assert.equal(officer(failed, 'zhangbao').city, 'pingyuan');
    assert.ok(failed.officers.filter(o => o.faction === 'liu').every(o => o.city === 'zhuo'));
  }
  const recaptured = A.launchAndFight(retreat, template(retreat, 'heavy')).state;
  assert.equal(officer(recaptured, 'guan').experience, officer(retreat, 'guan').experience);
  assert.equal(recaptured.fame, retreat.fame);
  assert.ok(month(month(recaptured), true).activeBattle.kind === 'defense');
});

test('零兵、无将、归属变化和久拖袭涿不启动守城，极少驻兵也不产生零血部队', () => {
  const s = C.clone(locked);
  city(s).troops = 1;
  assert.equal(month(s, true).activeBattle.detachments.length, 1);
  city(s).troops = 0;
  assert.deepEqual(month(s, true).cities, month(s).cities);
  assert.equal(month(s, true).activeBattle, null);
  const empty = C.clone(locked);
  C.stationed(empty, city(empty)).forEach(o => o.city = 'zhuo');
  assert.equal(month(empty, true).activeBattle, null);
  const canceled = C.clone(locked);
  city(canceled, 'ye').faction = 'liu';
  assert.equal(month(canceled, true).activeBattle, null);
  const raid = month(month(month(opening)));
  assert.equal(raid.warnings[0].kind, 'raid');
  assert.equal(month(raid, true).activeBattle, null);
});

test('守备临界值不误报，等值守住，跨年按实际守城月记录通关', () => {
  const s = C.clone(locked);
  city(s).troops = 2007; // 2007 × 1.6 = 3211.2
  city(s).defense = 30;
  s.warnings[0].power = 3212;
  assert.equal(C.defenseInfo(s, 'pingyuan', 3212).needTroops, 2008);
  assert.equal(month(s).cleared, false);
  city(s).troops = 2006; // 3209.6 不足 3210
  s.warnings[0].power = 3210;
  assert.equal(C.defenseInfo(s, 'pingyuan', 3210).margin, -1);
  assert.equal(month(s).cleared, false);
  s.warnings[0].power = 3200;
  city(s).troops = 2000;
  s.month = 12;
  const next = month(s);
  assert.equal(next.cleared, true);
  assert.equal(next.clearedDate, '184年12月末');
  assert.equal(next.year, 185);
});


// 从二月救援开始，三个月分别给简雍和崔琰上课，完成后可在同一场攻城中试招。
const prepared = C.createGame('feb-prep');
const recruited = month(A.launchAndFight(prepared, template(prepared, 'heavy', 'rescue')).state);
let educated = recruited;
for (let i = 0; i < 3; i++) educated = month(study(study(educated, 'archery', 'jian'), 'strategy', 'cui'));

test('射术与策略按职业限学，三课共 550 金，Lv3 二选一免费切换', () => {
  assert.equal(C.coursePreview(officer(recruited, 'jian'), 'archery').fee, 150);
  assert.equal(C.coursePreview(officer(recruited, 'cui'), 'strategy').fee, 150);
  assert.throws(() => study(recruited, 'archery', 'jian', 'cui'), /职业不符/);
  assert.throws(() => study(recruited, 'strategy', 'jian'), /职业不符/);
  assert.throws(() => mod(recruited, 'cui', 'strategy', 1), /Lv3/);
  let s = recruited;
  for (const fee of [150, 200, 200]) {
    const paid = study(study(s, 'archery', 'jian'), 'strategy', 'cui');
    assert.equal(city(s, 'zhuo').gold - city(paid, 'zhuo').gold, 2 * fee);
    assert.equal(s.orders - paid.orders, 2);
    assert.ok(officer(paid, 'jian').acted && officer(paid, 'cui').acted);
    assert.throws(() => study(paid, 'strategy', 'cui'), /未行动|已行动/);
    s = month(paid);
  }
  for (const [id, course] of [['jian', 'archery'], ['cui', 'strategy']]) {
    assert.deepEqual(officer(s, id).courses[course], { exp: 330, level: 3 });
    assert.throws(() => study(s, course, id), /Lv3/);
    const switched = mod(mod(s, id, course, 1), id, course, 2);
    assert.equal(officer(switched, id).courseMods[course], 2);
    assert.equal(switched.orders, s.orders);
    assert.equal(officer(switched, id).acted, false);
  }
});

test('射术首课强化连射，箭雨三段与预览一致，穿云不扩大漩涡与贴身射程', () => {
  const basic = tactical(recruited, 'jian');
  const first = tactical(month(study(recruited, 'archery', 'jian')), 'jian');
  const rain = tactical(mod(educated, 'jian', 'archery', 1), 'jian');
  const far = tactical(mod(educated, 'jian', 'archery', 2), 'jian');
  for (const [t, hits, mult] of [[basic, 2, .7], [first, 2, .8], [rain, 3, .6], [far, 2, .8]]) {
    const u = unit(t, 'jian'), enemy = unit(t, 'gate-guard');
    Object.assign(u, { x: 6, y: 5 });
    assert.ok(B.targets(t, u, 'volley').includes(enemy));
    const raw = B.damage(t, u, enemy, 'volley', mult);
    const p = B.preview(t, u, enemy, 'volley');
    assert.equal(p.damage, hits * raw);
    const next = B.command(t, { type: 'action', unit: 'jian', skill: 'volley', target: enemy.id });
    assert.equal(enemy.hp - unit(next, enemy.id).hp, p.damage);
    assert.equal(next.log.filter(l => l.message.includes('连射')).length, hits);
    assert.match(B.skillDescription(u, 'volley'), new RegExp(hits + '段.*' + (100 * mult) + '%'));
  }
  const u = unit(far, 'jian');
  assert.deepEqual(B.rangeBounds(far, u, 'attack'), { min: 2, max: 3 });
  Object.assign(u, { x: 6, y: 4 });
  assert.deepEqual(B.rangeBounds(far, u, 'volley'), { min: 2, max: 4 });
  assert.deepEqual(B.rangeBounds(far, u, 'whirlpool'), { min: 1, max: 2 });
  assert.equal(B.rangeBounds(rain, unit(rain, 'jian')).max, 2);
});

test('策略首课由下一我方相位起回 3 点技力，满值封顶，未学习者不回复', () => {
  const t = tactical(month(study(recruited, 'strategy', 'cui')), 'cui', 'liu');
  const mage = unit(t, 'cui'), liu = unit(t, 'liu');
  mage.mp -= 4; liu.mp -= 4;
  const next = B.command(t, { type: 'end' });
  assert.equal(unit(next, 'cui').mp, mage.mp + 3);
  assert.equal(unit(next, 'liu').mp, liu.mp);
  assert.equal(unit(B.command(next, { type: 'end' }), 'cui').mp, mage.maxMp);
});

test('烈火为焦热增伤，回春强化自疗与友军治疗，预览按有效量截断', () => {
  const fire = tactical(mod(educated, 'cui', 'strategy', 1), 'cui', 'liu');
  const heal = tactical(mod(educated, 'cui', 'strategy', 2), 'cui', 'liu');
  for (const t of [fire, heal]) {
    const mage = unit(t, 'cui'), enemy = unit(t, 'gate-guard'), ally = unit(t, 'liu');
    Object.assign(mage, { x: 6, y: 5 }); Object.assign(ally, { x: 5, y: 5 });
    mage.hp -= 21; ally.hp -= 500;
    const predicted = B.preview(t, mage, enemy, 'fire');
    const result = B.command(t, { type: 'action', unit: mage.id, skill: 'fire', target: enemy.id });
    assert.equal(predicted.damage, enemy.hp - unit(result, enemy.id).hp);
    assert.equal(predicted.counter, 0);
    const actual = B.command(t, { type: 'action', unit: mage.id, skill: 'heal', target: ally.id });
    const amount = Math.round((180 + mage.int * 2) * .76 * (t === heal ? 1.4 : 1));
    assert.equal(B.preview(t, mage, ally, 'heal').heal, amount);
    assert.equal(unit(actual, ally.id).hp - ally.hp, amount);
    assert.equal(B.preview(t, mage, mage, 'heal').heal, 21);
    const self = B.command(t, { type: 'action', unit: mage.id, skill: 'heal', target: mage.id });
    assert.equal(unit(self, mage.id).hp, mage.maxHp);
  }
  const flame = t => B.damage(t, unit(t, 'cui'), unit(t, 'gate-guard'), 'fire');
  assert.ok(Math.abs(flame(fire) - flame(heal) * 1.25) <= 1);
});

test('旧存档的武将、战中、出征前和回退栈都补全新课程，读取与预览不改变输入', () => {
  const legacy = C.createGame('feb-prep');
  delete legacy.pendingMonth;
  for (const o of legacy.officers) for (const k of ['archery', 'strategy']) {
    delete o.courses[k]; delete o.courseMods[k];
  }
  const old = C.command(legacy, launch(legacy, 'liu', 'jian'));
  for (const u of old.activeBattle.tactical.units) for (const k of ['archery', 'strategy']) {
    delete u.courseMods[k]; delete u.courseLv[k];
  }
  const data = { version: 1, state: old, preBattle: legacy, history: [legacy] };
  const original = structuredClone(data);
  assert.equal(C.coursePreview(officer(legacy, 'jian'), 'archery').fee, 150);
  const restored = C.restoreSave(data);
  assert.deepEqual(data, original);
  for (const s of [restored.state, restored.preBattle, ...restored.history, C.restoreSave(legacy).state]) {
    assert.deepEqual(officer(s, 'jian').courses.archery, { exp: 0, level: 0 });
    assert.equal(officer(s, 'cui').courseMods.strategy, null);
    assert.equal(officer(s, 'liu').courses.short.level, 2);
    assert.equal(s.pendingMonth, null);
  }
  assert.equal(restored.state.activeBattle.roster.jian.courses.archery.exp, 0);
  assert.equal(unit(restored.state.activeBattle.tactical, 'jian').courseLv.archery, 0);
  assert.equal(study(restored.preBattle, 'archery', 'jian').orders, 2);
  assert.throws(() => C.restoreSave({ mode: 'h0', cities: [], officers: [] }), /存档/);
});

test('敌军两个入口均被占后顺延，援军实际到场当相位不移动也不攻击', () => {
  const t = tactical(opening, 'liu', 'guan', 'zhang');
  t.round = 2;
  Object.assign(unit(t, 'guan'), { x: 10, y: 2 });
  Object.assign(unit(t, 'zhang'), { x: 12, y: 5 });
  const blocked = B.command(t, { type: 'end' });
  assert.equal(blocked.reinforcement.spawned, false);
  assert.equal(blocked.reinforcement.plannedRound, 3);
  Object.assign(unit(blocked, 'guan'), { x: 10, y: 3 });
  const arrived = B.command(blocked, { type: 'end' });
  assert.equal(arrived.reinforcement.actedFromRound, 4);
  const rider = unit(arrived, 'reinforce-1');
  assert.deepEqual([rider.x, rider.y, rider.acted], [10, 2, false]);
});


test('反攻前夕和射术策略预设从正常回放进入，均能直接体验新内容', () => {
  const counter = A.playtestPreset('counter');
  assert.deepEqual(counter.cities, locked.cities);
  assert.equal(month(counter, true).activeBattle.kind, 'defense');
  const courses = A.playtestPreset('courses');
  assert.ok(courses.side.rescueDone);
  assert.equal(courses.month, 6);
  const s = mod(mod(courses, 'jian', 'archery', 1), 'cui', 'strategy', 2);
  const t = tactical(s, 'liu', 'jian', 'cui');
  assert.equal(unit(t, 'jian').courseMods.archery, 1);
  assert.equal(unit(t, 'cui').courseMods.strategy, 2);
});

test('补防预览计入混训、募兵、练兵和筑城，反攻锁定前后使用正确战力', () => {
  const acquired = A.launchAndFight(opening, template(opening, 'light')).state;
  const transfer = { type: 'transfer', city: 'zhuo', target: 'pingyuan', officer: 'liu', troops: 1166 };
  const projected = C.preview(acquired, transfer).guard;
  assert.equal(projected.locked, false);
  assert.equal(projected.power, month(acquired).warnings[0].power);
  const warned = month(acquired);
  city(warned, 'zhuo').training = 30;
  for (const cmd of [transfer, ...['recruit', 'train', 'repair'].map(type => ({ type, city: 'pingyuan', officer: 'guan' }))]) {
    const preview = C.preview(warned, cmd);
    const after = C.command(warned, cmd);
    assert.deepEqual(preview.guard, { ...C.defenseInfo(after, 'pingyuan', warned.warnings[0].power), locked: true });
    assert.equal(preview.guard.margin >= 0, month(after).cleared);
  }
  assert.ok(C.preview(warned, transfer).guard.training < city(warned).training);
  assert.ok(C.preview(warned, transfer).guard.margin < 0);
});

test('平原城内无掩护时敌军会越门夺城，守住两道门仍可阻挡移动', () => {
  const t = month(locked, true).activeBattle.tactical;
  const rider = unit(t, 'siege-rider');
  Object.assign(rider, { x: 8, y: 5 });
  for (const [i, id] of ['liu', 'guan', 'zhang'].entries()) Object.assign(unit(t, id), { x: 13, y: i });
  const result = B.command(t, { type: 'end' });
  assert.equal(result.status, 'lost');
  assert.match(result.reason, /城池/);
  const defend = month(locked, true).activeBattle.tactical;
  Object.assign(unit(defend, 'guan'), { x: 8, y: 5 });
  Object.assign(unit(defend, 'zhang'), { x: 8, y: 1 });
  assert.ok([...B.reachable(defend, unit(defend, 'siege-rider')).values()].every(p => p.x < 8));
});
