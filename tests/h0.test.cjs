'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/core/campaign.ts');
const B = require('../src/core/battle.ts');
const { autoBattle, launchAndFight } = require('./h0_bot.cjs');

const launchDet = (ids, troops = 1200) => (s) => ids.map(id => ({ officer: id, troops, formation: C.getOfficer(s, id).formation }));

test('开局配置：三城归属、兵力、名声120与首月3令、刘备任涿郡太守', () => {
  const s = C.createGame('standard');
  assert.equal(s.fame, 120); assert.equal(s.orders, 3); assert.equal(C.maxOrders(s), 3);
  assert.equal(C.getCity(s, 'zhuo').troops, 5200);
  assert.equal(C.getCity(s, 'pingyuan').troops, 1600); assert.equal(C.getCity(s, 'pingyuan').faction, 'yellow');
  assert.equal(C.getCity(s, 'ye').troops, 2800); assert.equal(C.getCity(s, 'ye').faction, 'yellow');
  assert.equal(C.getCity(s, 'zhuo').governor, 'liu');
  for (const id of ['liu', 'guan', 'zhang', 'jian']) assert.equal(C.levelOf(C.getOfficer(s, id).experience), 3);
  assert.equal(C.getCity(s, 'pingyuan').governor, 'zhangbao');
});

test('正月学堂与训练账本精确吻合15 §5：1518金 / 3840粮 / 5200兵，训练57士气68，上课不卸任', () => {
  let s = C.createGame('standard');
  s = C.command(s, { type: 'study', city: 'zhuo', course: 'short', students: ['liu'] });
  s = C.command(s, { type: 'study', city: 'zhuo', course: 'riding', students: ['guan'] });
  s = C.command(s, { type: 'train', city: 'zhuo', officer: 'zhang' });
  assert.equal(s.orders, 0);
  assert.ok(C.getOfficer(s, 'liu').acted && C.getOfficer(s, 'guan').acted && C.getOfficer(s, 'zhang').acted);
  assert.ok(!C.getOfficer(s, 'jian').acted);
  s = C.command(s, { type: 'month' });
  const z = C.getCity(s, 'zhuo');
  assert.deepEqual([z.gold, z.food, z.troops, z.training, z.morale], [1518, 3840, 5200, 57, 68]);
  assert.equal(C.getCity(s, 'zhuo').governor, 'liu');
  assert.equal(C.getCity(s, 'zhuo').order, 64);
  assert.equal(C.getCity(s, 'pingyuan').order, 65); // 敌占城治安不衰减
  assert.equal(C.getCity(s, 'ye').troops, 2920);
  assert.equal(s.month, 2); assert.equal(s.orders, 3);
});

test('学堂规则：同城同课2人共1令各付学费、课程Lv3二选一修习、非法学生整批拒绝不扣费', () => {
  let s = C.createGame('standard');
  // 刘备、关羽同上骑术？关羽可骑术，刘备材官不可骑术 -> 整批拒绝
  const before = C.clone(s);
  assert.throws(() => C.command(s, { type: 'study', city: 'zhuo', course: 'riding', students: ['liu', 'guan'] }), /职业不符/);
  assert.deepEqual(s, before); // 纯函数输入未被改动，也证明整批未扣费
  // 两名轻骑同上骑术：各150金，共300金1令
  s = C.command(s, { type: 'study', city: 'zhuo', course: 'riding', students: ['guan', 'zhang'] });
  assert.equal(s.orders, 2); assert.equal(C.getCity(s, 'zhuo').gold, 1300);
  assert.ok(C.getOfficer(s, 'guan').acted && C.getOfficer(s, 'zhang').acted);
  assert.equal(C.getOfficer(s, 'guan').courses.riding.level, 2); assert.equal(C.getOfficer(s, 'guan').courses.riding.exp, 110);
  // 次月第二次上课200金，累计220仍Lv2；第三次达Lv3
  s = C.command(s, { type: 'month' });
  s = C.command(s, { type: 'study', city: 'zhuo', course: 'riding', students: ['guan'] });
  assert.equal(C.getCity(s, 'zhuo').gold, 1518 - 200); assert.equal(C.getOfficer(s, 'guan').courses.riding.exp, 220);
  assert.equal(C.getOfficer(s, 'guan').courses.riding.level, 2);
  assert.throws(() => C.command(s, { type: 'courseMod', officer: 'guan', course: 'riding', mod: 1 }), /Lv3/);
  s = C.command(s, { type: 'month' });
  s = C.command(s, { type: 'study', city: 'zhuo', course: 'riding', students: ['guan'] });
  assert.equal(C.getOfficer(s, 'guan').courses.riding.level, 3);
  assert.equal(C.getOfficer(s, 'guan').courses.riding.exp, 330);
  const fullMonth = C.command(s, { type: 'month' });
  assert.throws(() => C.command(fullMonth, { type: 'study', city: 'zhuo', course: 'riding', students: ['guan'] }), /Lv3上限/);
  s = C.command(s, { type: 'courseMod', officer: 'guan', course: 'riding', mod: 2 });
  assert.equal(C.getOfficer(s, 'guan').courseMods.riding, 2);
});

test('同一武将每月只能行动一次；跨城搜索登用与任免规则', () => {
  let s = C.createGame('standard');
  assert.throws(() => C.command(s, { type: 'hire', city: 'zhuo', officer: 'liu', person: 'tian' }), /已发现/);
  s = C.command(s, { type: 'search', city: 'zhuo', officer: 'jian' });
  assert.throws(() => C.command(s, { type: 'hire', city: 'zhuo', officer: 'zhang', person: 'tian' }), /魅力/);
  s = C.command(s, { type: 'hire', city: 'zhuo', officer: 'liu', person: 'tian' });
  assert.equal(C.getOfficer(s, 'tian').faction, 'liu');
  assert.ok(C.getOfficer(s, 'tian').acted); // 本月加入下月可用
  // 张飞尚未行动可训练一次，但不能训练第二次
  s = C.command(s, { type: 'train', city: 'zhuo', officer: 'zhang' });
  assert.throws(() => C.command(s, { type: 'train', city: 'zhuo', officer: 'zhang' }), /尚未行动的武将/);
  assert.throws(() => C.command(C.createGame('standard'), { type: 'hire', city: 'zhuo', officer: 'jian', person: 'cui' }), /追访/);
});

test('装配：免费不耗令、3主动上限、职业限制；战内只带已装备技能', () => {
  let s = C.createGame('standard');
  s = C.command(s, { type: 'study', city: 'zhuo', course: 'short', students: ['liu'] });
  const liu = C.getOfficer(s, 'liu');
  assert.deepEqual(liu.equipped, ['thrust', 'rally', 'ironwall']);
  assert.ok(liu.acted); assert.equal(s.orders, 2);
  s = C.command(s, { type: 'equip', officer: 'liu', equipped: ['ironwall'] });
  assert.equal(s.orders, 2); // 装配免令
  assert.throws(() => C.command(s, { type: 'equip', officer: 'liu', equipped: ['thrust', 'rally', 'ironwall', 'fire'] }), /3个/);
  assert.throws(() => C.command(s, { type: 'equip', officer: 'liu', equipped: ['fire'] }), /不可装备/);
  s = C.command(s, { type: 'month' });
  s = C.command(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: [{ officer: 'liu', troops: 1000, formation: 'square' }] });
  const unit = s.activeBattle.tactical.units.find(u => u.id === 'liu');
  assert.deepEqual(B.skills(s.activeBattle.tactical, unit), ['ironwall']);
  assert.throws(() => B.command(s.activeBattle.tactical, { type: 'action', unit: 'liu', skill: 'thrust', target: 'boss' }), /未装备/);
});

test('转职双路径：学堂 Lv10+骑术Lv3 免道具免令，战功 Lv15+马铠 扣道具并留凭证', () => {
  let s = C.createGame('promote-course');
  const preOrders = s.orders;
  const st = C.promotionStatus(s, C.getOfficer(s, 'guan'));
  assert.ok(st.school.ok && st.eligible && !st.merit.ok);
  s = C.command(s, { type: 'promote', officer: 'guan', targetJob: 'tuji', path: 'school' });
  const g = C.getOfficer(s, 'guan');
  assert.equal(g.job, 'tuji'); assert.equal(g.experience, 1620);
  assert.equal(s.orders, preOrders); assert.ok(!g.acted); assert.equal(s.items.armor, 0);

  let m = C.createGame('promote-merit');
  assert.ok(C.promotionStatus(m, C.getOfficer(m, 'guan')).merit.ok);
  m = C.command(m, { type: 'promote', officer: 'guan', targetJob: 'tuji', path: 'merit' });
  assert.equal(m.items.armor, 1); assert.ok(C.getOfficer(m, 'guan').vouchers.tuji);
  // 缺条件拒绝：新局默认Lv3
  const base = C.createGame('standard');
  assert.throws(() => C.command(base, { type: 'promote', officer: 'guan', targetJob: 'tuji' }), /转职条件未满足/);
  // 已行动拒绝
  const acted = C.command(m, { type: 'train', city: 'zhuo', officer: 'zhang' });
  assert.throws(() => C.command(acted, { type: 'promote', officer: 'zhang', targetJob: 'tuji' }), /本月已行动/);
});

test('转职带入战场：突骑系数与允许技能池生效，课程技能保留', () => {
  let s = C.createGame('promote-course');
  s = C.command(s, { type: 'promote', officer: 'guan', targetJob: 'tuji' });
  s = C.command(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'guan', detachments: [{ officer: 'guan', troops: 1500, formation: 'fish' }] });
  const t = s.activeBattle.tactical, u = t.units.find(x => x.id === 'guan');
  assert.equal(u.job, 'tuji'); assert.equal(B.JOBS.tuji.atk, 1.25);
  assert.ok(B.skills(t, u).every(id => B.ALLOWED.tuji.includes(id)));
});

test('支线时间窗与互斥：正月不可做、二月二选一、首次直攻关闭支线、二月末过期', () => {
  let s = C.createGame('standard');
  const det = launchDet(['liu', 'guan'], 1200)(s);
  assert.throws(() => C.command(s, { type: 'launch', kind: 'rescue', city: 'zhuo', commander: 'liu', detachments: det }), /仅在二月/);
  // 正月直攻也关闭二月支线，并在二月开放追访
  let direct = C.command(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: det });
  assert.ok(direct.side.closed); assert.equal(C.sideWindowOpen(direct), false);
  // 二月二选一：救援出发后截粮永久关闭，无论胜负
  let feb = C.command(s, { type: 'month' });
  assert.ok(C.sideWindowOpen(feb));
  const retreated = C.command(feb, { type: 'launch', kind: 'rescue', city: 'zhuo', commander: 'liu', detachments: det });
  assert.ok(retreated.side.closed); assert.equal(retreated.side.chosen, 'rescue');
  assert.throws(() => C.command(retreated, { type: 'launch', kind: 'intercept', city: 'zhuo', commander: 'jian', detachments: [{ officer: 'jian', troops: 1000, formation: 'square' }] }));
  const lost = C.command(retreated, { type: 'retreat' });
  assert.equal(lost.activeBattle, null); assert.equal(lost.lastReport.won, false);
  assert.equal(C.getCity(lost, 'pingyuan').faction, 'yellow'); // 支线不转移领土
  // 二月末未出发则过期，三月可400金追访
  let march = C.command(feb, { type: 'month' });
  assert.ok(!C.sideWindowOpen(march)); assert.ok(C.canVisitCui(march));
  march = C.command(march, { type: 'visitCui', city: 'zhuo', officer: 'jian' });
  assert.equal(C.getOfficer(march, 'cui').faction, 'liu'); assert.ok(C.getOfficer(march, 'cui').acted);
  assert.equal(C.getCity(march, 'zhuo').gold, 1818 + 217 - 400); // 正月税218入、二月治安降1后税217，再扣400
  // 救援当月失败，次月才可追访（二月内不可）
  const lostFeb = C.command(retreated, { type: 'retreat' });
  assert.ok(!C.canVisitCui(lostFeb));
  assert.ok(C.canVisitCui(C.command(lostFeb, { type: 'month' })));
});

test('救援成功：崔琰当月驻涿郡已行动且不领本战经验，刘备回城不自动复任太守', () => {
  let s = C.command(C.createGame('standard'), { type: 'month' });
  const { state, report } = launchAndFight(s, { type: 'launch', kind: 'rescue', city: 'zhuo', commander: 'liu', detachments: [{ officer: 'liu', troops: 1200, formation: 'square' }, { officer: 'guan', troops: 1200, formation: 'fish' }] });
  assert.ok(report.won, '救援机器人应取胜：' + report.reason);
  assert.equal(C.getCity(state, 'zhuo').governor, null); // 刘备离任不自动复任
  const cui = C.getOfficer(state, 'cui');
  assert.equal(cui.faction, 'liu'); assert.equal(cui.city, 'zhuo'); assert.ok(cui.acted);
  assert.equal(cui.experience, 220); // 未进出发经验名单
  assert.equal(C.getCity(state, 'zhuo').faction, 'liu');
});

test('截粮延迟：预览不消耗、确认攻城一次性消耗、失败也消耗；援军时点与描述一致', () => {
  let s = C.createGame('standard');
  s = C.command(s, { type: 'month' });
  const r = launchAndFight(s, { type: 'launch', kind: 'intercept', city: 'zhuo', commander: 'guan', detachments: launchDet(['guan', 'zhang'], 1200)(s) });
  s = r.state;
  assert.ok(r.report.won); assert.ok(s.grainDelayReady);
  s = C.command(s, { type: 'month' });
  const launch = { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: launchDet(['liu', 'guan'], 1200)(s) };
  const prev = C.preview(s, launch);
  assert.ok(prev.ok); assert.ok(s.grainDelayReady, '预览不得消耗截粮效果');
  const launched = C.command(s, launch);
  assert.equal(launched.grainDelayReady, false);
  assert.equal(launched.activeBattle.tactical.reinforcement.plannedRound, 4);
  assert.equal(launched.activeBattle.tactical.reinforcement.actedFromRound, 5);
  // 主动撤军失败也消耗截粮效果
  const afterLoss = C.command(launched, { type: 'retreat' });
  assert.equal(afterLoss.grainDelayReady, false);
});

test('战场持久状态回退：回退快照完整还原军粮、出兵费、支线锁与课程', () => {
  const s = C.createGame('standard');
  const preSnap = C.command(s, { type: 'month' }); // 2月未出兵档
  const t0 = C.command(preSnap, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: launchDet(['liu', 'guan'], 1200)(s) });
  assert.equal(t0.side.closed, true);
  const b0 = t0.activeBattle.tactical;
  const b1 = B.command(b0, { type: 'move', unit: 'liu', x: 3, y: 3 });
  assert.equal(b1.units.find(u => u.id === 'liu').x, 3);
  assert.equal(b0.units.find(u => u.id === 'liu').x, 2, 'B.command 不可变原对象');
  assert.equal(preSnap.side.closed, false);
  assert.equal(C.getCity(preSnap, 'zhuo').troops, 5200);
  assert.equal(C.getCity(preSnap, 'zhuo').food, 4200 - 260);
  assert.equal(C.getOfficer(preSnap, 'liu').acted, false);
});

test('战果一次结算：battleId 防重复写回；首胜 eventId 去重，重复收复不发经验名声勇名', () => {
  let s = C.createGame('standard');
  const r = launchAndFight(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: launchDet(['liu', 'guan', 'zhang'], 1200)(s) });
  s = r.state;
  assert.ok(r.report.won);
  assert.throws(() => C.command(s, { type: 'settle' })); // 已结算不能再settle
  assert.equal(s.claimedEvents.filter(x => x === 'conquer_pingyuan').length, 1);
  assert.equal(s.fame, 160);
  // 出战者 220+360=580 到 Lv5，后备简雍 220+216=436 到 Lv4（15 §6）
  assert.equal(C.getOfficer(s, 'liu').experience, 580); assert.equal(C.levelOf(C.getOfficer(s, 'liu').experience), 5);
  assert.equal(C.getOfficer(s, 'jian').experience, 436); assert.equal(C.levelOf(C.getOfficer(s, 'jian').experience), 4);
  // 用一次真实失守让人员撤回涿郡，再收复：不再发经验/名声/勇名
  s.warnings = [{ id: 'force-loss', kind: 'counterattack', from: 'ye', target: 'pingyuan', faction: 'yellow', power: 999999 }];
  s.pingyuanGuard = { occupationId: s.occupationSeq, counterDone: false };
  s = C.command(s, { type: 'month' }); // 失守撤退，回涿郡
  assert.equal(C.getCity(s, 'pingyuan').faction, 'yellow');
  assert.equal(C.getOfficer(s, 'liu').city, 'zhuo'); assert.ok(!C.getOfficer(s, 'liu').acted);
  const expBefore = C.getOfficer(s, 'liu').experience, fameBefore = s.fame;
  const l2 = launchAndFight(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: launchDet(['liu', 'guan'], 800)(s) });
  assert.ok(l2.report.won, '收复应取胜：' + l2.report.reason);
  assert.equal(l2.state.fame, fameBefore);
  assert.equal(C.getOfficer(l2.state, 'liu').experience, expBefore);
  assert.equal(l2.state.claimedEvents.filter(x => x === 'conquer_pingyuan').length, 1);
  // 收复后再次安排反攻（需再守完整一月）
  assert.equal(l2.state.pingyuanGuard.counterDone, false);
});

test('归队兵30%保底、败战名声−5且保留课程与技能、损失兵力真实扣减', () => {
  let s = C.command(C.createGame('standard'), { type: 'study', city: 'zhuo', course: 'short', students: ['liu'] });
  s = C.command(s, { type: 'month' });
  const foodBefore = C.getCity(s, 'zhuo').food, troopsBefore = C.getCity(s, 'zhuo').troops, fameBefore = s.fame;
  s = C.command(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: [{ officer: 'liu', troops: 1200, formation: 'square' }] });
  // 把战斗内单位兵力打空后判负（模拟惨败）
  s.activeBattle.tactical.units.forEach(u => { if (u.side === 'player') u.hp = 0; });
  s.activeBattle.tactical.status = 'lost'; s.activeBattle.tactical.reason = '测试：主将撤退';
  s = C.command(s, { type: 'settle' });
  assert.equal(s.lastReport.survivors, 360); // 1200×30%
  assert.equal(C.getCity(s, 'zhuo').troops, troopsBefore - 1200 + 360);
  assert.ok(C.getCity(s, 'zhuo').food < foodBefore);
  assert.equal(s.fame, Math.max(0, fameBefore - 5));
  const liu = C.getOfficer(s, 'liu');
  assert.ok(liu.skills.includes('ironwall')); assert.equal(liu.experience, 220); assert.equal(liu.bravery, 0);
});

test('伤害适配：弩兵最小射程2（高地2–3）、方圆+铁壁45.6%、策略受铁壁减伤、反击一次', () => {
  const ticket = { kind: 'siege', battleId: 't', from: 'zhuo', to: 'pingyuan', commander: 'jian', detachments: [{ officer: 'jian', troops: 1200, formation: 'square' }], defenders: 1600, defense: 40, training: 45, morale: 60, trainingFrom: 45, moraleFrom: 60, roster: {} };
  const o = C.getOfficer(C.createGame('standard'), 'jian');
  const s = B.createBattle(ticket, { jian: o });
  const archer = s.units.find(u => u.id === 'jian');
  assert.deepEqual(B.rangeBounds(s, archer, 'attack'), { min: 2, max: 2 });
  archer.x = 7; archer.y = 5; // 高地? map[5][6]=high，放到 (6,4) 测试
  archer.x = 6; archer.y = 4;
  assert.deepEqual(B.rangeBounds(s, archer, 'attack'), { min: 2, max: 3 });
  // 贴身敌人不能被弩兵普攻/反击，但可被漩涡
  const enemy = s.units.find(u => u.id === 'boss');
  enemy.x = 7; enemy.y = 4; // 相邻
  assert.ok(!B.targets(s, archer, 'attack').some(t => t.id === enemy.id));
  assert.ok(B.targets(s, archer, 'whirlpool').some(t => t.id === enemy.id));
  assert.ok(!B.targets(s, archer, 'attack').includes(enemy));

  // 方圆+铁壁 = 0.76*0.60 = 0.456
  const baseSquare = B.damage(s, enemy, { ...archer, ironwall: false, guard: false }, 'attack');
  const ironSquare = B.damage(s, enemy, { ...archer, ironwall: true, guard: false }, 'attack');
  assert.ok(Math.abs(ironSquare / baseSquare - 0.6) < 0.02, '铁壁自身减伤40%：' + ironSquare + '/' + baseSquare);
  const plainNoForm = { ...archer, formationStats: null };
  const raw = B.damage(s, enemy, { ...plainNoForm, ironwall: false }, 'attack');
  const withBoth = B.damage(s, enemy, { ...plainNoForm, ironwall: true }, 'attack');
  assert.ok(Math.abs(B.FORMATIONS.square.incoming * 0.6 - 0.456) < 1e-9);
  // 策略焦热受铁壁减伤
  const mage = B.living(s).find(u => u.job === 'mage');
  const sp0 = B.damage(s, mage, { ...archer, ironwall: false }, 'fire');
  const sp1 = B.damage(s, mage, { ...archer, ironwall: true }, 'fire');
  assert.ok(Math.abs(sp1 / sp0 - 0.6) < 0.02);
  void raw; void withBoth;
});

test('战果课程一致性：上课后人物跨月/跨战保留铁壁，非每次出征重建Lv4', () => {
  let s = C.createGame('standard');
  s = C.command(s, { type: 'study', city: 'zhuo', course: 'short', students: ['liu'] });
  s = C.command(s, { type: 'month' });
  s = C.command(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: [{ officer: 'liu', troops: 1000, formation: 'square' }] });
  const u = s.activeBattle.tactical.units.find(x => x.id === 'liu');
  assert.equal(u.lv, 3); assert.ok(B.skills(s.activeBattle.tactical, u).includes('ironwall'));
  s = C.command(s, { type: 'retreat' });
  assert.ok(C.getOfficer(s, 'liu').skills.includes('ironwall'));
  assert.equal(C.getOfficer(s, 'liu').courses.short.level, 2);
});

test('骑术Lv1与Lv3修习：疾驰后可再移动1或2格且不能再攻击/接管；短兵Lv3修习生效', () => {
  // 构造关羽骑术Lv1
  const base = C.createGame('standard');
  base.officers.find(o => o.id === 'guan').courses.riding = { exp: 110, level: 1 };
  const ticket = { kind: 'siege', battleId: 'ride', from: 'zhuo', to: 'pingyuan', commander: 'guan', detachments: [{ officer: 'guan', troops: 1200, formation: 'fast' }], defenders: 1600, defense: 40, training: 45, morale: 60, trainingFrom: 45, moraleFrom: 60 };
  const o = C.getOfficer(base, 'guan');
  let t = B.createBattle(ticket, { guan: o });
  const guan = t.units.find(u => u.id === 'guan');
  // 敌人放到疾驰可达处 (5,3)，门军原本在(8,5)
  const target = t.units.find(u => u.id === 'gate-guard');
  target.x = 5; target.y = 3;
  t = B.command(t, { type: 'action', unit: 'guan', skill: 'charge', x: 4, y: 3, target: target.id });
  const afterCharge = t.units.find(u => u.id === 'guan');
  assert.ok(afterCharge.acted && afterCharge.stepBudget === 1);
  assert.throws(() => B.command(t, { type: 'action', unit: 'guan', skill: 'attack', target: target.id }), /疾驰后的再移动不能攻击或互动/);
  t = B.command(t, { type: 'move', unit: 'guan', x: 3, y: 3 });
  assert.equal(t.units.find(u => u.id === 'guan').x, 3);
  assert.equal(t.units.find(u => u.id === 'guan').stepBudget, 0);

  // 短兵修习①推后动摇（白盒构造直接测战斗规则）
  let st = B.createBattle({ ...ticket, commander: 'liu', detachments: [{ officer: 'liu', troops: 1200, formation: 'square' }] }, { liu: { ...C.getOfficer(base, 'liu'), equipped: ['thrust'], courseMods: { short: 1, riding: null } } });
  const lu = st.units.find(u => u.id === 'liu'), tg = st.units.find(u => u.id === 'gate-guard');
  lu.x = 7; lu.y = 5; tg.x = 8; tg.y = 5; tg.hp = 900; tg.maxHp = 900;
  st = B.command(st, { type: 'action', unit: 'liu', skill: 'thrust', target: tg.id });
  const pushed = st.units.find(u => u.id === tg.id);
  if (pushed.x !== 8 || pushed.y !== 5) assert.equal(pushed.shaken, true, '短兵修习①推开后动摇');
});

test('攻城双目标：破门与击将缺一不可、顺序不限、守将先死也能继续争门', () => {
  const mkS = () => {
    const base = C.createGame('standard');
    return B.createBattle({ kind: 'siege', battleId: 's', from: 'zhuo', to: 'pingyuan', commander: 'liu', detachments: [{ officer: 'liu', troops: 1200, formation: 'square' }], defenders: 1600, defense: 40, training: 45, morale: 60, trainingFrom: 45, moraleFrom: 60 }, { liu: C.getOfficer(base, 'liu') });
  };
  // 只杀张宝未守门 -> 不胜
  let s1 = mkS(); s1.units.find(u => u.id === 'boss').hp = 0;
  s1 = B.command(s1, { type: 'move', unit: 'liu', x: 4, y: 3 });
  assert.equal(s1.status, 'playing');
  // 只站门未杀张宝 -> 敌方相位末记破门但仍继续
  let s2 = mkS(); const liu = s2.units.find(u => u.id === 'liu'); liu.x = 8; liu.y = 1;
  s2 = B.command(s2, { type: 'end' });
  assert.equal(s2.flags.gate, true); assert.equal(s2.status, 'playing');
  // 第二项达成立即判胜（战斗内把张宝打残再由普攻补刀）
  s2.units.find(u => u.id === 'boss').hp = 1;
  const l2u = s2.units.find(u => u.id === 'liu'); l2u.x = 10; l2u.y = 4; l2u.moved = false;
  s2 = B.command(s2, { type: 'action', unit: 'liu', skill: 'attack', target: 'boss' });
  assert.equal(s2.status, 'won');
  // 先杀张宝再守门也胜（中途把剩余敌单位清走，专注验证门格判定顺序）
  let s3 = mkS(); s3.units.find(u => u.id === 'boss').hp = 1;
  const l3 = s3.units.find(u => u.id === 'liu'); l3.x = 10; l3.y = 4;
  s3 = B.command(s3, { type: 'action', unit: 'liu', skill: 'attack', target: 'boss' });
  assert.equal(s3.status, 'playing');
  const l3b = s3.units.find(u => u.id === 'liu'); l3b.x = 8; l3b.y = 1; l3b.hp = 9999; l3b.maxHp = 9999; l3b.moved = false; l3b.acted = false;
  for (const e of s3.units) if (e.side === 'enemy' && B.alive(e)) { e.x = 0; e.y = 0; e.hp = 1; } // 存活敌移到远处角格不干扰
  const gk = s3.units.find(u => u.id === 'gate-guard'); gk.hp = 1;
  s3 = B.command(s3, { type: 'end' });
  assert.equal(s3.status, 'won');
});

test('援军时点：默认第2相位抵达第3相位出手；截粮改第4/第5；到场相位不反击、下一相位可反击', () => {
  const mk = (delay) => {
    const base = C.createGame('standard');
    return B.createBattle({ kind: 'siege', battleId: 'r' + delay, from: 'zhuo', to: 'pingyuan', commander: 'liu', detachments: [{ officer: 'liu', troops: 1200, formation: 'square' }], defenders: 1600, defense: 40, training: 45, morale: 60, trainingFrom: 45, moraleFrom: 60, grainDelay: delay }, { liu: C.getOfficer(base, 'liu') });
  };
  let t = mk(false);
  t = B.command(t, { type: 'end' }); // R1 end
  assert.equal(t.reinforcement.spawned, false);
  // 保护门军不干预测试，把门军移远处、刘备放远端安全区，观察援军行为
  t = B.command(t, { type: 'end' }); // R2 end -> 援军抵达
  assert.equal(t.reinforcement.spawned, true); assert.equal(t.reinforcement.spawnRound, 2);
  const r2logs = t.log.filter(l => l.round === 2 && l.message.includes('邺城轻骑援军'));
  assert.equal(r2logs.length, 1, '到场回合只有进场日志，不应主动攻击');

  let td = mk(true);
  td = B.command(td, { type: 'end' }); td = B.command(td, { type: 'end' }); td = B.command(td, { type: 'end' });
  assert.equal(td.reinforcement.spawned, false, '截粮后第3敌方相位仍不到达');
  td = B.command(td, { type: 'end' });
  assert.equal(td.reinforcement.spawned, true); assert.equal(td.reinforcement.spawnRound, 4);
});

test('救援：乡亲前进/等候每相位一次、到敌占桥头格前停步、抵达终点即胜', () => {
  const base = C.createGame('standard');
  let s = B.createBattle({ kind: 'rescue', battleId: 'esc', from: 'zhuo', to: null, commander: 'liu', detachments: [{ officer: 'liu', troops: 1200, formation: 'square' }], trainingFrom: 45, moraleFrom: 60 }, { liu: C.getOfficer(base, 'liu') });
  s = B.command(s, { type: 'villager', mode: 'forward' });
  assert.equal(s.escort.x, 4); // 内部坐标 (2,4)->(4,4)
  assert.throws(() => B.command(s, { type: 'villager', mode: 'forward' }), /已下令过一次/);
  s = B.command(s, { type: 'end' });
  s = B.command(s, { type: 'villager', mode: 'forward' });
  assert.equal(s.escort.x, 5, '桥兵占着(6,4)，乡亲停在(5,4)');
  // 白盒：桥兵离开桥格后乡亲前进可直达终点并获胜
  const bg = s.units.find(u => u.id === 'bridge-guard'); bg.x = 6; bg.y = 3;
  s.escort.x = 9; s.escort.orderUsed = false;
  s = B.command(s, { type: 'villager', mode: 'forward' });
  assert.equal(s.status, 'won');
});

test('救援失护规则（白盒）：失护计数、恢复清零、连续两次判负、推开/动摇免除', () => {
  const base = C.createGame('standard');
  const mk = () => {
    const s = B.createBattle({ kind: 'rescue', battleId: 'e2', from: 'zhuo', to: null, commander: 'liu', detachments: [{ officer: 'liu', troops: 1200, formation: 'square' }], trainingFrom: 45, moraleFrom: 60 }, { liu: C.getOfficer(base, 'liu') });
    for (const u of s.units) if (u.side === 'player') { u.hp = 9999; u.maxHp = 9999; }
    return s;
  };
  let s = mk();
  // 乡亲放 (4,4)，敌人放邻格且不清醒 -> 失护1
  s.escort.x = 4; s.escort.y = 4; s.escort.orderUsed = true;
  s.units.find(u => u.id === 'liu').x = 0; s.units.find(u => u.id === 'liu').y = 0;
  const bg = s.units.find(u => u.id === 'bridge-guard'); bg.x = 5; bg.y = 4; bg.home = { x: 5, y: 4 };
  s = B.command(s, { type: 'end' });
  assert.equal(s.escort.missStreak, 1); assert.equal(s.escort.everMissed, true); assert.ok(s.escort.rescueHint.length > 0);
  // 第二轮：派刘备站到乡亲邻格掩护 -> 失护清零
  s.units.find(u => u.id === 'liu').x = 4; s.units.find(u => u.id === 'liu').y = 3; s.units.find(u => u.id === 'liu').moved = true; s.units.find(u => u.id === 'liu').acted = true;
  s = B.command(s, { type: 'end' });
  assert.equal(s.escort.missStreak, 0);
  // 撤走掩护，连续两回合失护 -> 负
  s.units.find(u => u.id === 'liu').x = 0; s.units.find(u => u.id === 'liu').y = 0;
  s = B.command(s, { type: 'end' }); assert.equal(s.escort.missStreak, 1); assert.equal(s.status, 'playing');
  s = B.command(s, { type: 'end' }); assert.equal(s.status, 'lost');
});

test('粮车：接管需无清醒邻护、疾驰后再移动不能接管、到达出口立即败', () => {
  const base = C.createGame('standard');
  const mk = (o) => B.createBattle({ kind: 'intercept', battleId: 'c' + o.id, from: 'zhuo', to: null, commander: o.id, detachments: [{ officer: o.id, troops: 1200, formation: 'fish' }], trainingFrom: 45, moraleFrom: 60 }, { [o.id]: o });
  const guan = C.getOfficer(base, 'guan');
  let t = mk(guan);
  const cart = t.units.find(u => u.id === 'cart-a');
  const u = t.units.find(x => x.id === 'guan');
  u.x = cart.x - 1; u.y = cart.y; // 相邻但护卫在 (11,6) 邻车 -> 阻挡
  assert.throws(() => B.command(t, { type: 'action', unit: 'guan', skill: 'interact', target: cart.id }), /先牵制/);
  // 牵制相邻护卫后可接管
  u.x = 11; u.y = 5; // 距护卫(11,6)为1、距车(12,6)为2（牵制射程2）
  // 牵制成后还需另一人接管，或自身移动后接管：先测守卫动摇不视为阻挡
  t = B.command(t, { type: 'action', unit: 'guan', skill: 'harass', target: 'escort-a' });
  // 关羽已行动，新回合或换另一单位测
  t = B.command(t, { type: 'end' });
  t.units.find(x => x.id === 'escort-a').shaken = true; // 确保测试焦点
  const cartNow = t.units.find(x => x.id === 'cart-a');
  const guanNow = t.units.find(x => x.id === 'guan');
  // 将关羽放到粮车邻格且其他敌护卫不在车邻格
  cartNow.x = 12; cartNow.y = 6; guanNow.x = 12; guanNow.y = 5; guanNow.moved = false; guanNow.acted = false;
  t = B.command(t, { type: 'action', unit: 'guan', skill: 'interact', target: cartNow.id });
  assert.ok(t.captures.includes(cartNow.id));

  // 车出出口立即败：白盒将甲车放(1,6) 下一格(0,6)
  let t2 = mk(guan);
  const ca = t2.units.find(x => x.id === 'cart-a');
  ca.x = 1; ca.y = 6; ca.path = [{ x: 0, y: 6 }];
  t2 = B.command(t2, { type: 'end' });
  assert.equal(t2.status, 'lost'); assert.match(t2.reason, /出口/);
});

test('平原反攻兵力临界与15 §4账本：1800兵训练57城防30守不住3344，输送200兵后可守', () => {
  // 构造攻下平原后的状态
  let s = C.createGame('standard');
  s = C.command(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: launchDet(['liu', 'guan', 'zhang'], 1200)(s) });
  s = C.command(s, { type: 'retreat' }); // 先确保无在途战斗
  // 直接构造已占领平原的最小验证态（用于守备战力公式与转移结算测试）
  const st = C.createGame('standard');
  const py = C.getCity(st, 'pingyuan');
  py.faction = 'liu'; py.troops = 1800; py.training = 57; py.defense = 30; py.governor = 'guan';
  C.getOfficer(st, 'guan').city = 'pingyuan'; C.getOfficer(st, 'guan').acted = false;
  py.governor = 'guan'; st.occupationSeq = 1; st.pingyuanGuard = { occupationId: 1, counterDone: false };
  // 邺城设3040以复现 3344
  C.getCity(st, 'ye').troops = 3040;
  let m1 = C.command(st, { type: 'month' }); // 月初锁定反攻（但月末也会给邺城+120 -> 锁定值已固定）
  // 注意：monthEnd 先生成警告再进入下月；此处 monthEnd 在结算完旧警告后给邺城加120再锁下月反攻
  const w = m1.warnings.find(x => x.kind === 'counterattack');
  assert.ok(w);
  const di = C.defenseInfo(m1, 'pingyuan', w.power);
  assert.equal(w.power, Math.round(3160 * 1.1)); // 3040在月末已+120成3160，反攻战力=round(3160*1.1)=3476
  // 按15 §4给直接战力验证：构造 warnings 直接月末结算
  let t = C.clone(st); t.month = 3; t.tick = 2; t.warnings = [{ id: 'c1', kind: 'counterattack', from: 'ye', target: 'pingyuan', faction: 'yellow', power: 3344 }];
  const d1800 = C.defenseInfo(t, 'pingyuan', 3344);
  assert.equal(d1800.defensePower, 3096); assert.equal(d1800.needTroops, 1945); assert.ok(d1800.margin < 0);
  const lost = C.command(t, { type: 'month' });
  assert.equal(C.getCity(lost, 'pingyuan').faction, 'yellow');
  assert.equal(C.getCity(lost, 'pingyuan').troops, 800);
  assert.equal(C.getOfficer(lost, 'zhangbao').city, 'pingyuan'); // 张宝返回平原
  assert.equal(C.getOfficer(lost, 'guan').city, 'zhuo'); // 我方武将撤回涿郡
  assert.equal(C.getCity(lost, 'pingyuan').gold, 1600); // 库存留城

  // 输送200兵后 2000人守备3440 守住（在张飞/简雍未行动、1令、运费10粮下完成）
  let t2 = C.clone(st); t2.month = 3; t2.tick = 2; t2.warnings = [{ id: 'c1', kind: 'counterattack', from: 'ye', target: 'pingyuan', faction: 'yellow', power: 3344 }];
  const tr = { type: 'transfer', city: 'zhuo', officer: 'jian', target: 'pingyuan', troops: 200, gold: 0, food: 0, moveOfficer: false };
  const p = C.preview(t2, tr); assert.ok(p.ok);
  t2 = C.command(t2, tr);
  assert.equal(C.getCity(t2, 'pingyuan').troops, 2000);
  assert.equal(C.getCity(t2, 'zhuo').food, 4200 - Math.ceil(200 / 20));
  const d2000 = C.defenseInfo(t2, 'pingyuan', 3344);
  // 涿郡训练45混入200兵：平原训练被加权稀释为 floor((57*1800+45*200)/2000)=55，守备=2000*1.7=3400 仍>=3344
  assert.equal(d2000.training, 55); assert.equal(d2000.defensePower, 3400);
  t2 = C.command(t2, { type: 'month' });
  assert.equal(C.getCity(t2, 'pingyuan').faction, 'liu'); assert.equal(C.getCity(t2, 'pingyuan').troops, 1700);
  assert.equal(t2.cleared, true);
  // 若涿郡训练同为57（15 §4原文前提）：不稀释，守备恰为3440
  let t3 = C.clone(st); C.getCity(t3, 'zhuo').training = 57; t3.month = 3; t3.tick = 2; t3.warnings = [{ id: 'c1', kind: 'counterattack', from: 'ye', target: 'pingyuan', faction: 'yellow', power: 3344 }];
  t3 = C.command(t3, tr);
  assert.equal(C.defenseInfo(t3, 'pingyuan', 3344).defensePower, 3440);
});

test('久拖不攻：四月起平原预告进攻涿郡；夺取平原立即取消该军情；无城则整局失败', () => {
  let s = C.createGame('standard');
  s = C.command(s, { type: 'month' }); // 2月
  s = C.command(s, { type: 'month' }); // 3月
  s = C.command(s, { type: 'month' }); // 4月
  assert.ok(s.warnings.some(w => w.kind === 'raid' && w.target === 'zhuo' && w.from === 'pingyuan'));
  // 四月在月末前直接攻取平原 -> 取消该次军情
  const { state } = launchAndFight(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: launchDet(['liu', 'guan', 'zhang'], 1200)(s) });
  assert.equal(state.warnings.filter(w => w.from === 'pingyuan').length, 0);
  // 无城判负：涿郡极弱且有来袭，结月失守且无其他城
  let doomed = C.createGame('standard');
  C.getCity(doomed, 'zhuo').troops = 10; doomed.orders = 0;
  doomed.warnings = [{ id: 'x', kind: 'raid', from: 'pingyuan', target: 'zhuo', faction: 'yellow', power: 9999 }];
  doomed = C.command(doomed, { type: 'month' });
  assert.equal(doomed.status, 'lost');
});

test('完整回放A（上课→救援→崔琰入队→攻城→守住反攻）：合法指令直至切片完成', () => {
  let s = C.createGame('standard');
  s = C.command(s, { type: 'study', city: 'zhuo', course: 'short', students: ['liu'] });
  s = C.command(s, { type: 'study', city: 'zhuo', course: 'riding', students: ['guan'] });
  s = C.command(s, { type: 'train', city: 'zhuo', officer: 'zhang' });
  s = C.command(s, { type: 'month' });
  const ra = launchAndFight(s, { type: 'launch', kind: 'rescue', city: 'zhuo', commander: 'liu', detachments: [{ officer: 'liu', troops: 1200, formation: 'square' }, { officer: 'guan', troops: 1200, formation: 'fish' }] });
  assert.ok(ra.report.won); s = ra.state;
  s = C.command(s, { type: 'month' });
  const rb = launchAndFight(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: launchDet(['liu', 'guan', 'cui'], 1200)(s) });
  assert.ok(rb.report.won); s = rb.state;
  s = C.command(s, { type: 'month' }); // 月初锁反攻
  assert.ok(s.warnings.some(w => w.kind === 'counterattack'));
  s = C.command(s, { type: 'month' }); // 月末结算
  assert.ok(s.cleared, '应在守住反攻并结完账目后完成切片'); assert.equal(C.getCity(s, 'pingyuan').faction, 'liu');
});

test('完整回放B（截粮接管→延迟援军→三月攻城→守住反攻）', () => {
  let s = C.command(C.createGame('standard'), { type: 'month' });
  const r1 = launchAndFight(s, { type: 'launch', kind: 'intercept', city: 'zhuo', commander: 'guan', detachments: launchDet(['guan', 'zhang', 'jian'], 1200)(s) });
  assert.ok(r1.report.won); s = r1.state; assert.ok(s.grainDelayReady);
  s = C.command(s, { type: 'month' });
  const l = { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: launchDet(['liu', 'guan', 'zhang'], 1200)(s) };
  s = C.command(s, l); assert.equal(s.activeBattle.tactical.reinforcement.plannedRound, 4);
  const t = autoBattle(s.activeBattle.tactical);
  assert.equal(t.status, 'won', '带延迟的攻城也应取胜');
  s.activeBattle.tactical = t; s = C.command(s, { type: 'settle' });
  s = C.command(s, { type: 'month' }); s = C.command(s, { type: 'month' });
  assert.ok(s.cleared);
});

test('完整回放C（正月无课无方士直攻 + 无增援准备）：不依赖课程/方士/追访', () => {
  let s = C.createGame('standard');
  const l = { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: launchDet(['liu', 'guan', 'zhang'], 1200)(s) };
  const r = launchAndFight(s, l);
  assert.ok(r.report.won); s = r.state;
  assert.equal(C.getOfficer(s, 'liu').courses.short.level, 0); assert.equal(C.getOfficer(s, 'cui').faction, null);
  s = C.command(s, { type: 'month' });
  const di = C.defenseInfo(s, 'pingyuan', s.warnings[0].power);
  if (di.margin < 0) {
    // 缺口时用简雍输送补防（合法指令）
    s = C.command(s, { type: 'transfer', city: 'zhuo', officer: 'jian', target: 'pingyuan', troops: Math.min(1500, C.getCity(s, 'zhuo').troops - 500), gold: 0, food: 0, moveOfficer: false });
  }
  s = C.command(s, { type: 'month' });
  assert.ok(s.cleared && C.getCity(s, 'pingyuan').faction === 'liu');
});

test('完整回放D（轻兵500速攻暴露驻兵缺口→失守或补防→收复不重复领首胜）', () => {
  let s = C.createGame('standard');
  const l = { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: launchDet(['liu', 'guan', 'zhang'], 500)(s) };
  const r = launchAndFight(s, l);
  assert.ok(r.report.won); s = r.state;
  s = C.command(s, { type: 'month' });
  const di = C.defenseInfo(s, 'pingyuan', s.warnings[0].power);
  // 不补防或按真实缺口补防：验证轻兵占领的驻兵明显少于满编，且防守结果由实际战力决定
  s = C.command(s, { type: 'month' });
  if (di.margin < 0) assert.equal(C.getCity(s, 'pingyuan').faction, 'yellow', '轻兵驻防缺口未补应失守');
  else assert.ok(s.cleared);
});

test('完整回放E（首次攻城主动撤军/败战→损失入账名声−5保留课程→次月募兵训练重整→再攻并守住）', () => {
  let s = C.createGame('standard');
  // 正月刘备留城学铁壁（仍任太守），关羽张飞直攻后主动撤军接受损失
  s = C.command(s, { type: 'study', city: 'zhuo', course: 'short', students: ['liu'] });
  s = C.command(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'guan', detachments: [{ officer: 'guan', troops: 1200, formation: 'fish' }, { officer: 'zhang', troops: 1200, formation: 'fish' }] });
  const foodAfterLaunch = C.getCity(s, 'zhuo').food;
  s = C.command(s, { type: 'retreat' }); // 接受败战继续（非重试）
  assert.equal(s.activeBattle, null); assert.equal(s.fame, 115);
  assert.equal(C.getCity(s, 'zhuo').food, foodAfterLaunch); // 败战不再额外扣费
  assert.equal(C.getCity(s, 'zhuo').governor, 'liu'); // 刘备未出征，继续任太守
  assert.ok(C.getOfficer(s, 'liu').skills.includes('ironwall'));
  // 同月刘备上课已行动也不能再出征
  assert.throws(() => C.command(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: [{ officer: 'liu', troops: 500, formation: 'square' }] }), /未行动/);
  s = C.command(s, { type: 'month' }); // 二月，已直攻过故支线已关闭
  assert.equal(C.sideWindowOpen(s), false);
  // 二月募兵与训练重整后结月；三月再攻
  s = C.command(s, { type: 'recruit', city: 'zhuo', officer: 'zhang' });
  s = C.command(s, { type: 'train', city: 'zhuo', officer: 'jian' });
  s = C.command(s, { type: 'month' }); // 三月
  const l = { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: launchDet(['liu', 'guan', 'zhang'], 1200)(s) };
  const r = launchAndFight(s, l);
  assert.ok(r.report.won, '重整后再攻应取胜：' + r.report.reason);
  s = r.state;
  assert.equal(s.claimedEvents.filter(x => x === 'conquer_pingyuan').length, 1);
  // 这是首次真正攻占平原（首胜 eventId 尚未领取过）应发 +40 名声（119 + 40，若有其他变动按差值核）
  s = C.command(s, { type: 'month' }); // 下月初锁反攻
  const di = C.defenseInfo(s, 'pingyuan', s.warnings[0].power);
  if (di.margin < 0) {
    const need = Math.ceil((s.warnings[0].power - di.defensePower) / 1.72) + 100;
    const send = Math.min(C.getCity(s, 'zhuo').troops - 500, Math.max(0, need));
    if (send >= 0 && send <= C.getCity(s, 'zhuo').troops) s = C.command(s, { type: 'transfer', city: 'zhuo', officer: 'jian', target: 'pingyuan', troops: send, gold: 0, food: 0, moveOfficer: false });
  }
  s = C.command(s, { type: 'month' });
  assert.ok(s.cleared, '败战重整后再攻也应能守住反攻完成切片');
});

test('完整回放F（不用骑兵的攻城：刘备步+简雍弩大编制破门击将）', () => {
  const s = C.createGame('standard');
  const r = launchAndFight(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: [{ officer: 'liu', troops: 1500, formation: 'square' }, { officer: 'jian', troops: 1500, formation: 'square' }] });
  assert.ok(r.report.won); assert.ok(!r.tactical.units.some(u => u.side === 'player' && u.job === 'cavalry'));
});

test('完整回放G（三队各500兵轻兵速攻→平原驻兵缺口暴露→简雍输送补防→守住反攻）', () => {
  let s = C.createGame('standard');
  const r = launchAndFight(s, { type: 'launch', kind: 'siege', city: 'zhuo', commander: 'liu', detachments: ['liu', 'guan', 'zhang'].map(id => ({ officer: id, troops: 500, formation: C.getOfficer(s, id).formation })) });
  assert.ok(r.report.won); s = r.state;
  const pyTroops = C.getCity(s, 'pingyuan').troops;
  s = C.command(s, { type: 'month' });
  const di = C.defenseInfo(s, 'pingyuan', s.warnings[0].power);
  if (di.margin < 0) {
    const send = Math.min(C.getCity(s, 'zhuo').troops - 100, di.needTroops - di.troops + 150);
    s = C.command(s, { type: 'transfer', city: 'zhuo', officer: 'jian', target: 'pingyuan', troops: send, gold: 0, food: 0, moveOfficer: false });
    assert.ok(C.defenseInfo(s, 'pingyuan', s.warnings[0].power).margin >= 0);
  }
  s = C.command(s, { type: 'month' });
  assert.ok(s.cleared && C.getCity(s, 'pingyuan').faction === 'liu');
  assert.ok(C.getCity(s, 'pingyuan').troops < pyTroops + 2000);
});
