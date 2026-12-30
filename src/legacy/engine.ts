import type {Unit,MapObject,Battle,Job,Order} from './model.ts';
import type {Skill, Point, Route, SkillDefinition, CombatPreview} from '../core/model.ts';
import {clone, rule} from '../core/util.ts';
const JOBS:Record<Job,{name:string;glyph:string;move:number;range:number;atk:number;def:number;hp:number[];skills:Skill[]}> = {
  infantry: { name: '材官', glyph: '步', move: 4, range: 1, atk: 1, def: 1.15, hp: [600, 12, 45], skills: ['thrust', 'rally'] },
  cavalry: { name: '轻骑', glyph: '骑', move: 6, range: 1, atk: 1.15, def: .9, hp: [520, 11, 42], skills: ['charge', 'harass'] },
  archer: { name: '弩兵', glyph: '弩', move: 4, range: 2, atk: 1, def: .9, hp: [480, 10, 40], skills: ['volley', 'whirlpool'] },
  mage: { name: '方士', glyph: '术', move: 4, range: 1, atk: .7, def: .75, hp: [420, 9, 36], skills: ['fire', 'heal'] },
  yellow: { name: '黄巾', glyph: '巾', move: 5, range: 1, atk: 1.05, def: .95, hp: [560, 11, 44], skills: [] },
  cart: { name: '粮车', glyph: '粮', move: 2, range: 0, atk: 0, def: 0, hp: [600, 0, 0], skills: [] },
};
const SKILLS:Record<Skill,Omit<SkillDefinition,'range'>&{range?:number}> = {
  attack: { name: '普攻', cost: 0, desc: '一次攻击；存活且射程内的目标会反击一次。', type: 'damage' },
  thrust: { name: '突刺', cost: 4, desc: '115%伤害，推开1格。推后脱离射程则免反击；推不动则破绽。', type: 'damage', mult: 1.15 },
  charge: { name: '疾驰', cost: 6, desc: '移动+2后，85%伤害且不受反击。须未移动；先选落点，再点敌人。', type: 'charge', mult: .85 },
  harass: { name: '牵制', cost: 6, desc: '2格内敌军士气−15并动摇：无法反击、移动−1，持续至其行动。', range: 2, type: 'control' },
  rally: { name: '激励', cost: 6, desc: '2格内友军士气+20，提高伤害。可对自己使用。', range: 2, type: 'support' },
  volley: { name: '连射', cost: 6, desc: '射程内两次70%伤害；整轮结束后目标至多反击一次。', type: 'damage', mult: .7, hits: 2 },
  fire: { name: '焦热', cost: 8, desc: '2格策略攻击，不触发反击；林地伤害+20%。', range: 2, power: 260, type: 'spell' },
  whirlpool: { name: '漩涡', cost: 10, desc: '2格策略攻击，不触发反击；浅滩伤害+25%。', range: 2, power: 300, type: 'spell' },
  heal: { name: '治愈', cost: 10, desc: '恢复2格内一名友军兵力。可对自己使用。', range: 2, power: 180, type: 'support' },
  ironwall: { name: '铁壁', cost: 6, desc: '须未移动。自身减伤40%，相邻友军减伤15%，持续至下次我方回合。', type: 'self' },
  guard: { name: '防御', cost: 0, desc: '结束行动，受到直接伤害−30%，士气+5，持续至下次己方回合。', type: 'self' },
  potion: { name: '金创药', cost: 0, desc: '消耗共用药品，恢复自身500兵力。', type: 'self' },
  interact: { name: '互动 / 接管', cost: 0, desc: '相邻救民、开箱、灭烽火，或接管无清醒护卫相邻的粮车。', type: 'interact' },
};
const TERRAINS = { plain: { name: '平原', defense: 0 }, forest: { name: '林地', defense: .15 }, high: { name: '高地', defense: .2 }, city: { name: '城池', defense: .3 }, river: { name: '河流', defense: 0 }, bridge: { name: '桥梁', defense: 0 }, ford: { name: '浅滩', defense: -.15 } };

const key = (x:number, y:number) => x + ',' + y;
const dist = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const alive = (u: Unit | null | undefined): u is Unit & {removed?:false} => !!u && u.hp > 0 && !u.removed;
const living = (s:Battle) => s.units.filter(alive);
const at = (s:Battle, x:number, y:number) => s.units.find(u => alive(u) && u.x === x && u.y === y);
const terrain = (s:Battle, p:Point) => s.map[p.y]?.[p.x];
const log = (s:Battle, message:string, kind = '') => { s.log.push({ round: s.round, phase: s.phase, message, kind }); };

function unit(id:string,name:string,job:Job,side:Unit['side'],x:number,y:number,stats:number[],lv=1,extra:Partial<Unit>={}): Unit {
  const [str, ldr, int, agi] = stats, j = JOBS[job];
  const maxHp = j.hp[0] + ldr * j.hp[1] + lv * j.hp[2], maxMp = Math.floor(20 + int * .4 + lv * .5);
  return { id, name, job, side, x, y, str, ldr, int, agi, lv, hp: maxHp, maxHp, mp: maxMp, maxMp, morale: 50,
    moved: false, acted: false, counter: false, guard: false, shaken: false, breach: false, ironwall: false, ...extra };
}
function createBattle(mission=1,options:Partial<Battle['options']>={}) {
  const width = mission === 1 ? 14 : 16, height = mission === 1 ? 10 : 12;
  const s:Battle = { version: 1, mission, width, height, map: Array.from({ length: height }, () => Array(width).fill('plain')),
    units: [], objects: [], round: 1, phase: 'player', status: 'playing', log: [], commands: [],
    options: { recruit: 'archer', course: 'riding', ...options }, potions: 2, flags: { rescued: false, captured: false, city: false, beacon: false, reinforcement: false }, cartsStopped: [], captures: 0 };
  const rect = (x1:number,y1:number,x2:number,y2:number,t:Battle['map'][number][number]) => { for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) s.map[y][x] = t; };
  const lv = mission === 1 ? 1 : 4, positions:[number,number][] = mission === 1 ? [[2, 5], [3, 4], [3, 6]] : [[2, 5], [3, 6], [2, 7]];
  s.units.push(unit('liu', '刘备', 'infantry', 'player', ...positions[0], [62, 58, 54, 55], lv), unit('guan', '关羽', 'cavalry', 'player', ...positions[1], [74, 62, 45, 63], lv), unit('zhang', '张飞', 'cavalry', 'player', ...positions[2], [80, 52, 30, 48], lv));
  if (mission === 1) {
    rect(5, 3, 7, 6, 'forest'); rect(9, 4, 10, 4, 'high'); s.map[5][8] = 'city';
    s.units.push(unit('scout', '北路前哨', 'yellow', 'enemy', 6, 2, [48, 42, 24, 45], 1, { ai: 'protect' }),
      unit('guard', '城池守军', 'infantry', 'enemy', 8, 5, [46, 48, 28, 40], 1, { ai: 'city' }),
      unit('sentry', '南路黄巾', 'yellow', 'enemy', 9, 6, [48, 42, 24, 45], 1, { ai: 'protect' }),
      unit('raider', '袭村兵', 'yellow', 'enemy', 10, 7, [48, 42, 24, 45], 1, { ai: 'raid' }),
      unit('boss', '黄巾头目', 'yellow', 'enemy', 11, 5, [56, 48, 30, 42], 3, { ai: 'boss', hp: 900, maxHp: 900 }));
    s.objects = [{ id: 'villagers', name: '村民', x: 12, y: 2, glyph: '民' }, { id: 'chest', name: '药箱', x: 11, y: 2, glyph: '匣' }];
    log(s, '破围：击破头目即可获胜。袭村兵第3敌方回合出动。', 'event');
  } else {
    rect(8, 0, 8, 11, 'river'); s.map[6][8] = 'bridge'; s.map[9][8] = 'ford'; rect(5, 8, 6, 10, 'forest'); s.map[4][6] = 'high'; s.map[4][10] = 'high';
    const mage = s.options.recruit === 'mage';
    s.units.push(unit('recruit', mage ? '随军方士' : '乡勇弩手', mage ? 'mage' : 'archer', 'player', 3, 8, mage ? [28, 40, 70, 46] : [58, 46, 40, 62], 4),
      unit('escortA', '押粮材官', 'infantry', 'enemy', 11, 6, [46, 48, 28, 40], 4, { ai: 'escort' }),
      unit('escortB', '押粮黄巾', 'yellow', 'enemy', 12, 8, [48, 42, 24, 45], 4, { ai: 'escort' }),
      unit('rider', '争桥轻骑', 'cavalry', 'enemy', 9, 6, [56, 44, 25, 52], 4, { ai: 'bridge' }),
      unit('bow', '高地弩手', 'archer', 'enemy', 10, 4, [50, 42, 30, 55], 4, { ai: 'archer' }),
      unit('cartA', '粮车甲', 'cart', 'enemy', 12, 6, [0, 0, 0, 0], 0, { path: Array.from({ length: 12 }, (_, i) => ({ x: 11 - i, y: 6 })) }),
      unit('cartB', '粮车乙', 'cart', 'enemy', 13, 8, [0, 0, 0, 0], 0, { path: [...Array.from({ length: 4 }, (_, i) => ({ x: 12 - i, y: 8 })), { x: 9, y: 9 }, ...Array.from({ length: 9 }, (_, i) => ({ x: 8 - i, y: 9 }))] }));
    s.objects = [{ id: 'beacon', name: '烽火台', x: 11, y: 3, glyph: '烽' }];
    log(s, '截粮：接管或击破两辆粮车。任一出西侧出口即失败。烽火台第3敌方回合唤援。', 'event');
  }
  return s;
}
function movePoints(u:Unit) { return Math.max(1, JOBS[u.job].move + (u.formationStats?.move || 0) + Math.max(-1, Math.min(1, Math.floor((u.agi - 50) / 30))) - (u.shaken ? 1 : 0)); }
function moveCost(s:Battle,u:Pick<Unit,'job'>,p:Point) {
  const t = terrain(s, p);
  if (!t || t === 'river') return Infinity;
  if (u.job === 'cavalry' && (t === 'forest' || t === 'high')) return Infinity;
  return t === 'forest' ? 2 : t === 'ford' ? (u.job === 'cavalry' ? 3 : 2) : 1;
}
function reachable(s:Battle,u:Unit,budget=movePoints(u)) {
  const result = new Map<string,Route>([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, path: [] }]]), queue = [result.values().next().value!];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost); const p = queue.shift()!;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const next = { x: p.x + dx, y: p.y + dy }, k = key(next.x, next.y), occupant = at(s, next.x, next.y), cost = p.cost + moveCost(s, u, next);
      if (cost > budget || (occupant && occupant.side !== u.side) || (result.has(k) && result.get(k)!.cost <= cost)) continue;
      const node = { ...next, cost, path: [...p.path, next] }; result.set(k, node); queue.push(node);
    }
  }
  for (const [k, p] of result) { const other = at(s, p.x, p.y); if ((other && other.id !== u.id) || s.objects.some(o => !o.done && o.x === p.x && o.y === p.y)) result.delete(k); }
  return result;
}
function range(s:Battle,u:Unit,skill:Skill='attack') { return SKILLS[skill]?.range || JOBS[u.job].range + (u.job === 'archer' && terrain(s, u) === 'high' ? 1 : 0); }
function skills(s:Battle,u:Unit): Skill[] { return [...JOBS[u.job].skills, ...(s.mission === 2 && s.options.course === 'short' && u.job === 'infantry' ? ['ironwall' as const] : [])]; }
function targets(s:Battle,u:Unit,skill:Skill='attack') {
  const sk = SKILLS[skill]; if (!sk) return [];
  if (sk.type === 'self') return [u];
  if (sk.type === 'interact') return [...s.objects.filter(o => !o.done), ...living(s).filter(t => t.job === 'cart')].filter(t => dist(u, t) === 1);
  const side = sk.type === 'support' ? u.side : (u.side === 'player' ? 'enemy' : 'player');
  return living(s).filter(t => t.side === side && dist(u, t) <= range(s, u, skill) && (t.id !== u.id || side === u.side));
}
function matchup(a:Unit,b:Unit) {
  const type = (j:Job) => j === 'yellow' ? 'infantry' : j, aa = type(a.job), bb = type(b.job), wins:Partial<Record<Job,Job>> = { infantry: 'archer', archer: 'cavalry', cavalry: 'infantry' };
  return wins[aa] === bb ? 1.3 : wins[bb] === aa ? .8 : 1;
}
function mitigation(s:Battle,target:Unit,spell=false) {
  if (spell) return 1;
  let reduction = target.ironwall ? .4 : target.guard ? .3 : 0;
  if (living(s).some(u => u.side === target.side && u.ironwall && u.id !== target.id && dist(u, target) === 1)) reduction = Math.max(reduction, .15);
  return 1 - reduction;
}
function damage(s:Battle,a:Unit,b:Unit,skill:Skill='attack',multOverride?:number) {
  const sk = SKILLS[skill], morale = 1 + (a.morale - 50) * .002;
  if (sk.type === 'spell') {
    const bonus = skill === 'fire' && terrain(s, b) === 'forest' ? 1.2 : skill === 'whirlpool' && terrain(s, b) === 'ford' ? 1.25 : 1;
    return Math.max(1, Math.round((sk.power! + a.int * 1.3 - b.int * .9) * .76 * morale * bonus));
  }
  const atk = (a.str * .9 + a.lv * 1.2) * JOBS[a.job].atk + (a.job === 'archer' ? 8 : 10);
  const def = b.job === 'cart' ? 0 : ((b.ldr * .8 + b.lv) * JOBS[b.job].def + 8) * (1 + TERRAINS[terrain(s, b)].defense);
  return Math.max(1, Math.round(Math.max(atk * .6, atk * 4.5 - def * 2) * (multOverride ?? sk.mult ?? 1) * matchup(a, b) * 1.04 * morale * (b.breach ? 1.15 : 1) * mitigation(s, b) * (a.formationStats?.attack || 1) * (b.formationStats?.incoming || 1)));
}
function canCounter(s:Battle,defender:Unit,attacker:Unit) { return alive(defender) && defender.job !== 'cart' && !defender.shaken && !defender.counter && dist(defender, attacker) <= range(s, defender); }
function pushDestination(s:Battle,a:Unit,b:Unit) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const p = Math.abs(dx) >= Math.abs(dy) ? { x: b.x + Math.sign(dx), y: b.y } : { x: b.x, y: b.y + Math.sign(dy) };
  return Number.isFinite(moveCost(s, b, p)) && !at(s, p.x, p.y) ? p : null;
}
function preview(s:Battle,a:Unit,b:Unit,skill:Skill='attack'): CombatPreview {
  const sk = SKILLS[skill];
  if (skill === 'heal') return { heal: Math.round((180 + a.int * 2) * .76) };
  if (!['damage', 'spell', 'charge'].includes(sk.type)) return {};
  const copy = clone(s), ca = copy.units.find(u => u.id === a.id), cb = copy.units.find(u => u.id === b.id);
  rule(ca&&cb,'预览目标无效'); Object.assign(ca, a); Object.assign(cb, b);
  const beforeHp = cb.hp, beforeAttackerHp = ca.hp, beforeLog = copy.log.length, push = skill === 'thrust' ? pushDestination(copy, ca, cb) : null;
  combat(copy, ca, cb, skill);
  const followLine = copy.log.slice(beforeLog).find(l => l.message.includes('追击 →'));
  return { damage: beforeHp - cb.hp, counter: beforeAttackerHp - ca.hp, push: cb.x !== b.x || cb.y !== b.y ? push : null, follow: !!followLine };

}
function check(s:Battle) {
  if (s.status !== 'playing') return;
  if (!alive(s.units.find(u => u.id === (s.commander || 'liu')))) { s.status = 'lost'; s.reason = s.mission === 3 ? '主将撤退，队伍失去指挥。' : '刘备撤退，队伍失去指挥。'; }
  else if (s.mission === 3 && !alive(s.units.find(u => u.id === 'boss'))) { s.status = 'won'; s.reason = '守将已破，城门告捷。'; }
  else if (s.mission === 1 && !alive(s.units.find(u => u.id === 'boss'))) { s.status = 'won'; s.reason = '头目已破，桃园解围。'; }
  else if (s.mission === 2 && s.cartsStopped.length === 2) { s.status = 'won'; s.reason = '两车粮草均已截下。'; }
  if (s.status !== 'playing') log(s, s.reason!, 'event');
}
function hurt(s:Battle,a:Unit,b:Unit,amount:number,label:string,direct=true) {
  const dealt = Math.min(b.hp, amount); b.hp -= dealt; if (direct) b.breach = false;
  log(s, a.name + ' ' + label + ' → ' + b.name + ' −' + dealt, a.side === 'player' ? 'good' : 'bad');
  if (!alive(b)) { log(s, b.name + (b.job === 'cart' ? '被击破。' : '撤退。'), 'event'); if (b.job === 'cart' && !s.cartsStopped.includes(b.id)) s.cartsStopped.push(b.id); }
}
function combat(s:Battle,a:Unit,b:Unit,skill:Skill) {
  const sk = SKILLS[skill], stationary = !a.moved;
  for (let n = 0; n < (sk.hits || 1) && alive(b); n++) hurt(s, a, b, damage(s, a, b, skill), sk.name, sk.type !== 'spell');
  if (alive(b) && skill === 'thrust') {
    const p = pushDestination(s, a, b);
    if (p) { Object.assign(b, p); log(s, b.name + '被推离1格。', 'good'); }
    else { b.breach = true; log(s, b.name + '无处可退，露出破绽（下次直接受伤+15%）。', 'good'); }
  }
  if (alive(b) && skill !== 'charge' && sk.type !== 'spell' && canCounter(s, b, a)) { b.counter = true; hurt(s, b, a, damage(s, b, a, 'attack', .6), '反击'); }
  if (alive(a) && alive(b) && skill === 'attack' && stationary && a.agi >= b.agi + 15 && dist(a, b) <= range(s, a)) hurt(s, a, b, damage(s, a, b, 'attack', .35), '追击');
}
function captureBlockers(s:Battle,cart:Point) { return living(s).filter(u => u.side === 'enemy' && u.job !== 'cart' && !u.shaken && dist(u, cart) === 1); }
function finishAction(s:Battle,u:Unit) { u.acted = true; u.shaken = false; check(s); }
function interact(s:Battle,u:Unit,target:Unit|MapObject|undefined) {
  rule(target && dist(u, target) === 1 && !('done' in target && target.done), '请点击相邻的互动目标。');
  if (target.job) {
    const guards = captureBlockers(s, target); rule(!guards.length, '先牵制或推开护卫：' + guards.map(g => g.name).join('、') + '。');
    target.removed = true; s.cartsStopped.push(target.id); s.captures++; log(s, u.name + '接管' + target.name + '，粮草保全！', 'good');
  } else {
    target.done = true;
    if (target.id === 'villagers') { s.flags.rescued = true; log(s, '村民已安全撤离，袭村兵转为护卫头目。', 'good'); }
    if (target.id === 'chest') { s.potions++; log(s, '找到金创药1份。', 'good'); }
    if (target.id === 'beacon') { s.flags.beacon = true; log(s, '烽火已熄，敌军援兵被取消。', 'good'); }
  }
}
function perform(s:Battle,c:Exclude<Order,{type:'end'}>) {
  rule(s.status === 'playing' && s.phase === 'player', '现在无法行动。');
  const u = s.units.find(x => x.id === c.unit);
  rule(u && alive(u) && u.side === 'player' && (!u.acted || u.retreat), '请选择尚未行动的我方武将。');
  if (c.type === 'move') {
    rule(!u.moved || u.retreat, '每回合只能移动一次。');
    const p = reachable(s, u, u.retreat ? 1 : movePoints(u)).get(key(c.x, c.y)); rule(p && p.path.length, '该位置无法到达。');
    Object.assign(u, { x: c.x, y: c.y, moved: true }); if (u.retreat) u.retreat = false;
    log(s, u.name + '移动至（' + (c.x + 1) + ',' + (c.y + 1) + '）。'); return;
  }
  rule(!u.acted, '该武将已完成行动。');
  const skill = c.skill || 'attack', sk = SKILLS[skill];
  rule(sk && (['attack', 'guard', 'potion', 'interact'].includes(skill) || skills(s, u).includes(skill)), '未装备此技能。'); rule(u.mp >= sk.cost, '技力不足。');
  if (skill === 'charge') {rule(c.x!==undefined&&c.y!==undefined,'疾驰无法到达此处。'); rule(!u.moved, '疾驰需要本回合尚未移动。'); rule(reachable(s, u, movePoints(u) + 2).has(key(c.x, c.y)), '疾驰无法到达此处。'); Object.assign(u, { x: c.x, y: c.y }); }
  const target = sk.type==='self'?u:s.units.find(t => t.id === c.target && alive(t));
  const object = s.objects.find(t => t.id === c.target && !t.done);
  if (['damage', 'charge', 'spell', 'control', 'support', 'interact'].includes(sk.type)) rule(targets(s, u, skill).some(t => t.id === (target || object)?.id), '目标不在有效范围内。');
  if (skill === 'ironwall') rule(!u.moved, '铁壁须在移动前使用。');
  if (skill === 'potion') rule(s.potions > 0 && u.hp < u.maxHp, '没有药品，或兵力已满。');
  u.mp -= sk.cost;
  if (skill === 'interact') {interact(s,u,target||object);finishAction(s,u);return;}
  rule(target,'请选择目标。');
  if (['damage', 'charge', 'spell'].includes(sk.type)) combat(s, u, target, skill);
  else if (skill === 'harass') { target.morale = Math.max(0, target.morale - 15); target.shaken = true; log(s, u.name + '牵制' + target.name + '：动摇，士气−15。', 'good'); }
  else if (skill === 'rally') { target.morale = Math.min(100, target.morale + 20); log(s, target.name + '受到激励，士气+20。', 'good'); }
  else if (skill === 'heal' || skill === 'potion') {
    const t = skill === 'potion' ? u : target, amount = Math.min(t.maxHp - t.hp, skill === 'potion' ? 500 : Math.round((180 + u.int * 2) * .76));
    t.hp += amount; if (skill === 'potion') s.potions--; log(s, u.name + sk.name + ' → ' + t.name + ' +' + amount, 'good');
  } else if (skill === 'guard' || skill === 'ironwall') { u[skill] = true; u.morale = Math.min(100, u.morale + (skill === 'guard' ? 5 : 0)); log(s, u.name + '展开' + sk.name + '。'); }
  
  finishAction(s, u);
  if (skill === 'charge') { u.moved = true; if (s.options.course === 'riding' && s.mission === 2 && alive(u)) u.retreat = true; }
}
function bestMove(s:Battle,u:Unit,objective:Point,attack=true) {
  const enemies = living(s).filter(p => p.side !== u.side && p.job !== 'cart');
  const choices = [...reachable(s, u).values()].map(p => {
    const mock = { ...u, x: p.x, y: p.y }, available = attack ? enemies.filter(e => dist(mock, e) <= range(s, mock)) : [];
    available.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp); const target = available[0];
    const score = target ? -100 + target.hp / target.maxHp * 5 + p.cost * .05 + (u.job === 'archer' && dist(p, target) === 1 ? 4 : 0) : dist(p, objective) + p.cost * .03;
    return { p, target, score };
  }); choices.sort((a, b) => a.score - b.score); return choices[0];
}
function enemyAct(s:Battle,u:Unit) {
  if (!alive(u) || s.status !== 'playing') return;
  const players = living(s).filter(p => p.side === 'player').sort((a, b) => dist(u, a) - dist(u, b)); if (!players.length) return;
  let objective:Point = players[0], attack = true;
  if (u.ai === 'raid' && !s.flags.rescued && !s.flags.captured) {
    if (s.round < 3) { log(s, '袭村兵尚未出动。'); finishAction(s, u); return; }
    const villagers = s.objects.find(o => o.id === 'villagers')!;
    if (dist(u, villagers) === 1) { s.flags.captured = true; villagers.done = true; log(s, '村民被掳！主目标仍可完成。', 'bad'); finishAction(s, u); return; }
    if (dist(u, objective) > 2) { objective = u.x < 12 && u.y > 2 ? { x: 12, y: u.y } : villagers; attack = false; }
  }
  if (u.ai === 'city' && dist(u, objective) > 1) { objective = { x: 8, y: 5 }; attack = false; }
  if (u.ai === 'boss' && dist(u, objective) > 4) { finishAction(s, u); return; }
  if (u.ai === 'protect' && dist(u, objective) > 7) { finishAction(s, u); return; }
  if (u.ai === 'escort' && dist(u, objective) > 5) { objective = living(s).find(c => c.job === 'cart' && c.id === (u.id === 'escortA' ? 'cartA' : 'cartB')) || objective; attack = false; }
  const chosen = bestMove(s, u, objective, attack);
  if (chosen) {
    if (chosen.p.cost > 0) { Object.assign(u, { x: chosen.p.x, y: chosen.p.y, moved: true }); log(s, u.name + '向' + (attack ? '我军' : '目标') + '推进。'); }
    if (chosen.target) combat(s, u, chosen.target, 'attack');
  }
  finishAction(s, u);
}
function moveCart(s:Battle,cart:Unit) {
  if(!cart.path)return;
  let budget = 2, chosenIndex = -1;
  for (let i = 0; i < cart.path.length; i++) {
    const p = cart.path[i], other = at(s, p.x, p.y); budget -= moveCost(s, cart, p);
    if (budget < 0 || (other && other.side !== cart.side)) break;
    if (!other) chosenIndex = i;
  }
  if (chosenIndex >= 0) { Object.assign(cart, cart.path[chosenIndex]); cart.path.splice(0, chosenIndex + 1); log(s, cart.name + '前进至（' + (cart.x + 1) + ',' + (cart.y + 1) + '）。', 'bad'); }
  else log(s, cart.name + '受阻等待。');
  if (cart.x === 0) { s.status = 'lost'; s.reason = cart.name + '驶离战场。'; log(s, s.reason!, 'event'); }
}
function endTurn(s:Battle,emit?:(frame:Battle)=>void) {
  s.phase = 'enemy';
  for (const u of living(s)) { if (u.side === 'player') { u.counter = false; u.retreat = false; } else { u.acted = false; u.moved = false; u.guard = false; } }
  log(s, '第' + s.round + '回合 · 敌军行动', 'event'); if (emit) emit(clone(s));
  if (s.mission === 2 && s.round === 3 && !s.flags.beacon && !s.flags.reinforcement) {
    s.flags.reinforcement = true;
    for (const [i, y] of [2, 10].entries()) {
      const x = at(s, 14, y) ? 15 : 14, backup = reachable(s, unit('reinforce'+i,'烽火援军','yellow','enemy',x,y,[48,42,24,45],4), 5), free = [...backup.values()].find(p => !at(s, p.x, p.y));
      if (free) s.units.push(unit('reinforce' + i, '烽火援军', 'yellow', 'enemy', free.x, free.y, [48, 42, 24, 45], 4, { ai: 'protect', arrived: s.round }));
    }
    log(s, '烽火援军抵达！本回合不行动，下回合开始进攻。', 'bad'); if (emit) emit(clone(s));
  }
  for (const u of living(s).filter(x => x.side === 'enemy' && x.job !== 'cart' && x.arrived !== s.round)) { enemyAct(s, u); if (emit) emit(clone(s)); if (s.status !== 'playing') return; }
  for (const cart of living(s).filter(u => u.job === 'cart')) { moveCart(s, cart); if (emit) emit(clone(s)); if (s.status !== 'playing') return; }
  if (s.mission === 1 && at(s, 8, 5)?.side === 'player') s.flags.city = true;
  s.round++; s.phase = 'player';
  for (const u of living(s)) { if (u.side === 'player') { u.acted = false; u.moved = false; u.guard = false; u.ironwall = false; u.shaken = false; } else { u.counter = false; u.shaken = false; } }
  if (s.mission === 3 && s.round > 12) { s.status = 'lost'; s.reason = '围城超过12回合，补给耗尽，撤回出发城。'; log(s, s.reason!, 'event'); }
  log(s, '第' + s.round + '回合 · 我军行动', 'event'); check(s);
}
function command(state:Battle,c:Order,emit?:(frame:Battle)=>void) {
  const s = clone(state); rule(s.status === 'playing' && s.phase === 'player', '本关已结束。');
  rule(['end', 'move', 'action'].includes(c.type), '未知指令。');
  if (c.type === 'end') endTurn(s, emit); else perform(s, c);
  s.commands.push({ round: state.round, ...clone(c) }); return s;
}
function threat(s:Battle,onlyUnit?:string|null) {
  const area = new Set<string>();
  for (const u of living(s).filter(u => u.side === 'enemy' && u.job !== 'cart' && (!onlyUnit || onlyUnit === u.id))) for (const p of reachable(s, u).values()) {
    const r = range(s, { ...u, ...p });
    for (let y = Math.max(0, p.y - r); y <= Math.min(s.height - 1, p.y + r); y++) for (let x = Math.max(0, p.x - r); x <= Math.min(s.width - 1, p.x + r); x++) if (dist(p, { x, y }) <= r) area.add(key(x, y));
  }
  return area;
}
export { JOBS, SKILLS, TERRAINS, createBattle, command, reachable, terrain, at, alive, living, dist, key, movePoints, moveCost, skills, targets, range, damage, preview, captureBlockers, threat, clone };
