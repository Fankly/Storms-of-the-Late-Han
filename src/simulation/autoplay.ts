/** Simulations run on snapshots through exactly the same rules as manual turns. */
import * as B from '../core/battle.ts';
import * as C from '../core/campaign.ts';
import type { BattleState, Unit, Point, Launch, Mission, FrameSink, BattleCommand, Skill, CampaignState } from '../core/model.ts';
interface Plan {cmds:BattleCommand[];tag?:'moveOnly'}
export type Template = keyof typeof TEMPLATES;
type Counter = ReturnType<typeof C.defenseInfo> & {date:string;held:boolean;remaining:number;shortfall:number};
const { SKILL_BOOK } = B;

function enemyHpTotal(s:BattleState) { return B.living(s).filter(u => u.side === 'enemy').reduce((a, u) => a + u.hp, 0); }
function playerHpTotal(s:BattleState) { return B.living(s).filter(u => u.side === 'player').reduce((a, u) => a + u.hp, 0); }

function evalState(s:BattleState,baseEnemyHp:number) {
  let score = 0;
  if (s.status === 'won') return 1e7;
  if (s.status === 'lost') return -1e7;
  score += (baseEnemyHp - enemyHpTotal(s)) * 2.5;
  for (const u of B.living(s).filter(x => x.side === 'player')) score += u.hp * 0.25;
  if (s.kind === 'rescue' && s.escort) {
    score += s.escort.x * 260 - s.escort.missStreak * 500 - (s.escort.everMissed ? 120 : 0);
    const bridgeGuard = s.units.find(u => u.id === 'bridge-guard');
    if (!B.alive(bridgeGuard) || bridgeGuard.x !== 6 || bridgeGuard.y !== 4) score += 450;
    const eNear = B.living(s).some(u => u.side === 'enemy' && u.job !== 'cart' && B.dist(u, s.escort!) <= 2);
    const aNear = B.living(s).some(u => u.side === 'player' && B.dist(u, s.escort!) <= 1);
    if (eNear && !aNear) score -= 600;
  } else if (s.kind === 'intercept') {
    score += s.cartsStopped.length * 6000 + s.captures.length * 1400;
    for (const c of B.living(s).filter(u => u.job === 'cart')) score += c.x * 35;
    for (const g of B.living(s).filter(u => u.side === 'enemy' && u.job !== 'cart' && u.shaken)) {
      const nearCart = B.living(s).some(c => c.job === 'cart' && B.dist(c, g) <= 1);
      score += nearCart ? 420 : 110;
    }
    for (const u of B.living(s).filter(x => x.side === 'player')) {
      for (const c of B.living(s).filter(x => x.job === 'cart')) if (B.dist(u, c) === 1 && B.captureBlockers(s, c).length === 0) score += 1800;
    }
  } else if (s.kind === 'defense') {
    const boss = s.units.find(u => u.id === 'boss');
    if (!B.alive(boss)) score += 9000;
    else score += (boss.maxHp - boss.hp) * 1.2;
    const city = { x: 11, y: 4 };
    for (const e of B.living(s).filter(u => u.side === 'enemy')) score -= Math.max(0, 4 - B.dist(e, city)) * 180;
    for (const u of B.living(s).filter(x => x.side === 'player')) {
      if (B.isGate(u.x, u.y)) score += 150; // 门口卡位：用城墙窄口抵消人数差
      score -= Math.max(0, B.dist(u, city) - 5) * 25;
      if (B.alive(boss)) score -= B.dist(u, boss) * 8; // 也要敢于出城斩首
    }
    score += s.round * 25;
  } else if (s.kind === 'siege') {
    if (s.flags.gate) score += 1800;
    const boss = s.units.find(u => u.id === 'boss' && B.alive(u));
    if (boss) score += (3000 - boss.hp) * 0.5;
    for (const u of B.living(s).filter(x => x.side === 'player')) {
      if (B.isGate(u.x, u.y)) score += 450;
      if (boss) {
        const r = B.rangeBounds(s, u, 'attack'), d = B.dist(u, boss);
        score += d >= r.min && d <= r.max ? 220 : -d * 25;
      }
    }
  }
  return score;
}

function candidatePlans(s:BattleState,u:Unit) {
  const plans:Plan[] = [], seen = new Set<string>();
  const pushPlan = (cmds:BattleCommand[], tag?:'moveOnly') => { const k = JSON.stringify(cmds); if (!seen.has(k)) { seen.add(k); plans.push({ cmds, tag }); } };
  const equipped:Skill[] = ['attack', 'guard', ...B.skills(s, u)];
  if (s.kind === 'intercept') equipped.push('interact');
  if (s.potions > 0) equipped.push('potion');

  const positions = [...B.reachable(s, u).values()];
  const interesting = new Map([[B.key(u.x, u.y), positions[0]]]);
  const anchors:Point[] = [];
  for (const t of B.living(s).filter(x => x.side !== u.side)) anchors.push(t);
  if (s.escort) anchors.push(s.escort);
  if (s.kind === 'siege') anchors.push({ x: 8, y: 5 }, { x: 8, y: 1 });
  if (s.kind === 'defense') anchors.push({ x: 11, y: 4 }, { x: 8, y: 5 }, { x: 8, y: 1 }, { x: 9, y: 4 }, { x: 9, y: 5 });
  for (const a of anchors) {
    const sorted = positions.filter(p => B.dist(p, a) >= 0).sort((x, y) => B.dist(x, a) - B.dist(y, a) || x.cost - y.cost);
    for (const p of sorted.filter(p => B.dist(p, a) <= 3).slice(0, 4)) interesting.set(B.key(p.x, p.y), p);
    for (const p of sorted.slice(0, 2)) interesting.set(B.key(p.x, p.y), p);
  }
  for (const p of positions) if (p.cost === 0 || p.x === s.width - 1 || B.isGate(p.x, p.y)) interesting.set(B.key(p.x, p.y), p);
  let posList = [...interesting.values()];
  if (posList.length > 22) posList = posList.slice(0, 22);

  for (const p of posList) {
    if (p.cost > 0 && (u.acted || u.moved)) continue;
    const moveCmd:BattleCommand[] = p.cost > 0 ? [{ type: 'move', unit: u.id, x: p.x, y: p.y }] : [];
    if (!u.acted) {
      for (const sk of equipped) {
        if (sk === 'charge') continue; // 疾驰单独枚举落点，不再重复跑每个普通移动候选。
        const skDef = SKILL_BOOK[sk]; if (!skDef || u.mp < skDef.cost) continue;
        if (sk === 'ironwall' && (u.moved || p.cost > 0)) continue;
        if (sk === 'potion' && u.hp >= u.maxHp) continue;
        if (sk === 'guard') { pushPlan([...moveCmd, { type: 'action', unit: u.id, skill: 'guard' }]); continue; }
        if (skDef.type === 'self') { pushPlan([...moveCmd, { type: 'action', unit: u.id, skill: sk }]); continue; }
        const vstate = p.cost > 0 ? { ...s, units: s.units.map(x => x.id === u.id ? { ...x, x: p.x, y: p.y, moved: true } : x) } : s;
        const vmock = vstate.units.find(x => x.id === u.id)!;
        for (const t of B.targets(vstate, vmock, sk)) pushPlan([...moveCmd, { type: 'action', unit: u.id, skill: sk, target: t.id }]);
      }
      if (!p.cost && !u.moved && B.skills(s, u).includes('charge') && u.mp >= SKILL_BOOK.charge.cost) {
        for (const cp of B.reachable(s, u, B.movePoints(u) + 2).values()) {
          const vstate = { ...s, units: s.units.map(x => x.id === u.id ? { ...x, x: cp.x, y: cp.y } : x) };
          const vmock = vstate.units.find(x => x.id === u.id)!;
          for (const t of B.targets(vstate, vmock, 'charge')) pushPlan([{ type: 'action', unit: u.id, skill: 'charge', x: cp.x, y: cp.y, target: t.id }]);
        }
      }
    }
    if (!u.acted && !u.moved && p.cost > 0) pushPlan(moveCmd, 'moveOnly');
  }
  return plans;
}

// 在我方相位推进一步：返回 { state, progressed }，progressed=false 表示建议结束回合
function stepPlayer(s:BattleState,baseEnemyHp:number) {
  const simSeq = (cmds:BattleCommand[]) => {
    try { let c = s; for (const cmd of cmds) c = B.command(c, cmd); return c; } catch { return null; }
  };
  const baseScore = evalState(s, baseEnemyHp);
  const activePlayers = B.living(s).filter(u => u.side === 'player' && (!u.acted || u.stepBudget > 0));
  let best:{delta:number;plan:Plan;ns:BattleState}|null = null;
  for (const u of activePlayers) {
    for (const plan of candidatePlans(s, u)) {
      const ns = simSeq(plan.cmds);
      if (!ns) continue;
      let delta = evalState(ns, baseEnemyHp) - baseScore;
      if (plan.tag === 'moveOnly') {
        delta = delta * 0.85 - 35;
        if (plan.cmds[0].type === 'move' && plan.cmds[0].x === u.x && plan.cmds[0].y === u.y) delta -= 100;
      }
      if (!best || delta > best.delta) best = { delta, plan, ns };
    }
  }
  let bestVillager = null;
  if (s.kind === 'rescue' && s.escort && !s.escort.orderUsed) {
    for (const mode of ['forward', 'wait'] as const) {
      try {
        const vs = B.command(s, { type: 'villager', mode });
        const score = evalState(vs, baseEnemyHp) - baseScore + (vs.escort!.x - s.escort.x) * 60;
        if (!bestVillager || score > bestVillager.score) bestVillager = { score, mode, state: vs };
      } catch { /* ignore */ }
    }
  }
  const threshold = best?.plan.tag === 'moveOnly' ? 25 : 8;
  const bestAllyScore = best && best.delta > threshold ? best.delta : -Infinity;
  if (bestVillager && bestVillager.score > Math.max(40, bestAllyScore) && (!activePlayers.length || bestVillager.score > bestAllyScore + 30)) return { state: bestVillager.state, progressed: true };
  if (best && best.delta > threshold) return { state: best.ns, progressed: true };
  if (bestVillager && bestVillager.score > 25) return { state: bestVillager.state, progressed: true };
  return { state: s, progressed: false };
}

function autoBattle(initial:BattleState) {
  let s = B.clone(initial), steps = 0;
  const baseEnemyHp = enemyHpTotal(s);
  while (s.status === 'playing' && steps < 160) {
    steps++;
    const r = stepPlayer(s, baseEnemyHp);
    if (r.progressed) { s = r.state; continue; }
    const beforeRound = s.round;
    s = B.command(s, { type: 'end' });
    if (s.round === beforeRound && s.status === 'playing') break;
  }
  s._replayStats = { endRound: s.round, hpRatio: playerHpTotal(s) / Math.max(1, initial.units.filter(u => u.side === 'player').reduce((a, u) => a + u.hp, 0)), steps };
  return s;
}

// 战内“机器人代打一回合”：代打当前我方相位并结束我方回合（敌方相位用 emit 逐帧回调）
function autoPlayerPhase(initial:BattleState,emit?:FrameSink,onPlayerStep?:FrameSink) {
  let s = B.clone(initial);
  if (s.status !== 'playing' || s.phase !== 'player') return s;
  const baseEnemyHp = enemyHpTotal(s);
  let guard = 0;
  while (s.status === 'playing' && s.phase === 'player' && guard++ < 60) {
    const r = stepPlayer(s, baseEnemyHp);
    if (!r.progressed) break;
    s = r.state;
    if (onPlayerStep) onPlayerStep(B.clone(s));
  }
  s.botAssisted = true;
  if (s.status === 'playing' && s.phase === 'player') s = B.command(s, { type: 'end' }, emit);
  return s;
}

function launchAndFight(state:CampaignState,launchCmd:Launch) {
  let s = C.command(state, launchCmd);
  if (!s.activeBattle) throw new Error('出征未生成战场。');
  const fought = autoBattle(s.activeBattle.tactical);
  s.activeBattle.tactical = fought;
  s = C.command(s, { type: 'settle' });
  if (!s.lastReport) throw new Error('未能结算战果。');
  return { state: s, tactical: fought, report: s.lastReport };
}

const TEMPLATES = {
  heavy: { name: '重兵稳扎', count: 3, troops: 1500, order: ['liu', 'guan', 'zhang', 'tian', 'jian', 'cui'] },
  balanced: { name: '均衡双线', count: 3, troops: 1200, order: ['liu', 'guan', 'cui', 'jian', 'zhang', 'tian'] },
  light: { name: '轻兵速攻', count: 2, troops: 700, order: ['guan', 'zhang', 'liu', 'jian', 'tian', 'cui'] },
};

// 仅生成编成建议。学过的阵形、仍可行动的武将、城内兵粮决定实际可填入的队伍。
function marchTemplate(state:CampaignState,city:string,kind:Mission,key:Template): Launch {
  const def = TEMPLATES[key], home = C.requireCity(state, city);
  const mission = C.missionOptions(state, city).find(m => m.kind === kind);
  if (!def || !mission?.open || state.activeBattle || state.status !== 'playing') throw new Error(mission?.reason || '当前无法编成。');
  const order = kind === 'intercept' && key !== 'light' ? ['guan', 'zhang', ...def.order] : def.order;
  const available = C.stationed(state, home).filter(o => !o.acted)
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  if (!available.length) throw new Error('本城没有未行动的武将。');
  const budget = Math.min(home.troops, home.food * 5);
  const count = Math.min(def.count, available.length, Math.floor(budget / 500));
  if (!count) throw new Error('至少需要 500 兵、100 粮才能编成一队。');
  const detachments = available.slice(0, count).map(o => {
    const preferred = o.id === 'guan' ? 'fast' : o.id === 'zhang' ? 'square' : 'fish';
    const formation = key === 'light' && o.formations.includes(preferred) ? preferred : o.formation;
    return { officer: o.id, troops: Math.min(C.capacity(o), def.troops, Math.floor(budget / count)), formation };
  });
  return { type: 'launch', city, kind, target: 'pingyuan', commander: detachments[0].officer, detachments };
}

function simulateMarch(state:CampaignState,launch:Launch) {
  if (launch.type !== 'launch') throw new Error('请先选择出征任务。');
  const { state: after, report, tactical } = launchAndFight(state, launch);
  const home = C.requireCity(after, launch.city);
  const sent = report.detachments.reduce((n, d) => n + d.sent, 0);
  const result = {
    report, round: tactical.round, sent, foodCost: C.requireCity(state, launch.city).food - home.food,
    homeTroops: home.troops, orders: after.orders, available: C.stationed(after, home).filter(o => !o.acted).map(o => o.name),
    counter: null as Counter|null,
  };
  if (report.won && report.kind === 'siege') {
    // 让战役引擎处理敌城增长、军情锁定、驻粮和次月反攻，推演不额外下达政令。
    const warned = C.command(after, { type: 'month' });
    const warning = warned.warnings.find(w => w.kind === 'counterattack');
    if (warning) {
      const info = C.defenseInfo(warned, warning.target, warning.power);
      const resolved = C.command(warned, { type: 'month' });
      const target = C.requireCity(resolved, warning.target);
      result.counter = { ...info, date: C.date(warned), held: target.faction === 'liu',
        remaining: target.faction === 'liu' ? target.troops : 0, shortfall: Math.max(0, info.needTroops - info.troops) };
    }
  }
  return result;
}

// 新场景从普通存档按合法指令推进，军情和课程均沿用当前规则。
function playtestPreset(id:string) {
  if (id !== 'counter' && id !== 'courses') return C.createGame(id);
  const counter = id === 'counter';
  const base = C.createGame(counter ? 'standard' : 'feb-prep');
  const plan = marchTemplate(base, 'zhuo', counter ? 'siege' : 'rescue', 'heavy');
  const { state, report } = launchAndFight(base, plan);
  if (!report.won) throw new Error('预设回放未能完成，请改用标准新局。');
  let s = C.command(state, { type: 'month' });
  if (!counter) {
    for (let i = 0; i < 3; i++) {
      s = C.command(s, { type: 'study', city: 'zhuo', course: 'archery', students: ['jian'] });
      s = C.command(s, { type: 'study', city: 'zhuo', course: 'strategy', students: ['cui'] });
      s = C.command(s, { type: 'month' });
    }
  }
  s.preset = id;
  return s;
}


export { autoBattle, autoPlayerPhase, launchAndFight, evalState, TEMPLATES, marchTemplate, simulateMarch, playtestPreset };
