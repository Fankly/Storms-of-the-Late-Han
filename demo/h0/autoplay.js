/* 测试用自动推演机器人：只调用公开引擎指令，在克隆状态上试算并选择得分最高的合法打法。
 * 浏览器（window.HanH0Auto）与 Node 测试共用；战内代打会在状态上标记 botAssisted。 */
(function (root) {
  'use strict';
  const B = root.HanH0Battle || (typeof require === 'function' ? require('./battle.js') : null);
  const C = root.HanH0Campaign || (typeof require === 'function' ? require('./campaign.js') : null);
  const { SKILL_BOOK } = B;

  function enemyHpTotal(s) { return B.living(s).filter(u => u.side === 'enemy').reduce((a, u) => a + u.hp, 0); }
  function playerHpTotal(s) { return B.living(s).filter(u => u.side === 'player').reduce((a, u) => a + u.hp, 0); }

  function evalState(s, baseEnemyHp) {
    let score = 0;
    if (s.status === 'won') return 1e7;
    if (s.status === 'lost') return -1e7;
    score += (baseEnemyHp - enemyHpTotal(s)) * 2.5;
    for (const u of B.living(s).filter(x => x.side === 'player')) score += u.hp * 0.25;
    if (s.kind === 'rescue') {
      score += s.escort.x * 260 - s.escort.missStreak * 500 - (s.escort.everMissed ? 120 : 0);
      const bridgeGuard = s.units.find(u => u.id === 'bridge-guard');
      if (!B.alive(bridgeGuard) || bridgeGuard.x !== 6 || bridgeGuard.y !== 4) score += 450;
      const eNear = B.living(s).some(u => u.side === 'enemy' && u.job !== 'cart' && B.dist(u, s.escort) <= 2);
      const aNear = B.living(s).some(u => u.side === 'player' && B.dist(u, s.escort) <= 1);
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

  function candidatePlans(s, u) {
    const plans = [], seen = new Set();
    const pushPlan = (cmds, tag) => { const k = JSON.stringify(cmds); if (!seen.has(k)) { seen.add(k); plans.push({ cmds, tag }); } };
    const equipped = ['attack', 'guard', ...B.skills(s, u)];
    if (s.kind === 'intercept') equipped.push('interact');
    if (s.potions > 0) equipped.push('potion');

    const positions = [...B.reachable(s, u).values()];
    const interesting = new Map([[B.key(u.x, u.y), positions[0]]]);
    const anchors = [];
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
      if (p.cost > 0 && u.acted) continue;
      const moveCmd = p.cost > 0 ? [{ type: 'move', unit: u.id, x: p.x, y: p.y }] : [];
      if (!u.acted) {
        for (const sk of equipped) {
          if (sk === 'charge' && p.cost > 0) continue;
          const skDef = SKILL_BOOK[sk]; if (!skDef || u.mp < skDef.cost) continue;
          if (sk === 'ironwall' && (u.moved || p.cost > 0)) continue;
          if (sk === 'potion' && u.hp >= u.maxHp) continue;
          if (sk === 'guard') { pushPlan([...moveCmd, { type: 'action', unit: u.id, skill: 'guard' }]); continue; }
          if (skDef.type === 'self') { pushPlan([...moveCmd, { type: 'action', unit: u.id, skill: sk }]); continue; }
          const vstate = p.cost > 0 ? { ...s, units: s.units.map(x => x.id === u.id ? { ...x, x: p.x, y: p.y, moved: true } : x) } : s;
          const vmock = vstate.units.find(x => x.id === u.id);
          for (const t of B.targets(vstate, vmock, sk)) pushPlan([...moveCmd, { type: 'action', unit: u.id, skill: sk, target: t.id }]);
        }
        if (!u.moved && B.skills(s, u).includes('charge') && u.mp >= SKILL_BOOK.charge.cost) {
          for (const cp of B.reachable(s, u, B.movePoints(u) + 2).values()) {
            const vstate = { ...s, units: s.units.map(x => x.id === u.id ? { ...x, x: cp.x, y: cp.y } : x) };
            const vmock = vstate.units.find(x => x.id === u.id);
            for (const t of B.targets(vstate, vmock, 'charge')) pushPlan([{ type: 'action', unit: u.id, skill: 'charge', x: cp.x, y: cp.y, target: t.id }]);
          }
        }
      }
      if (!u.acted && !u.moved && p.cost > 0) pushPlan(moveCmd, 'moveOnly');
    }
    return plans;
  }

  // 在我方相位推进一步：返回 { state, progressed }，progressed=false 表示建议结束回合
  function stepPlayer(s, baseEnemyHp) {
    const simSeq = cmds => {
      try { let c = s; for (const cmd of cmds) c = B.command(c, cmd); return c; } catch { return null; }
    };
    const baseScore = evalState(s, baseEnemyHp);
    const activePlayers = B.living(s).filter(u => u.side === 'player' && (!u.acted || u.stepBudget > 0));
    let best = null;
    for (const u of activePlayers) {
      for (const plan of candidatePlans(s, u)) {
        const ns = simSeq(plan.cmds);
        if (!ns) continue;
        let delta = evalState(ns, baseEnemyHp) - baseScore;
        if (plan.tag === 'moveOnly') {
          delta = delta * 0.85 - 35;
          if (plan.cmds[0].x === u.x && plan.cmds[0].y === u.y) delta -= 100;
        }
        if (!best || delta > best.delta) best = { delta, plan, ns };
      }
    }
    let bestVillager = null;
    if (s.kind === 'rescue' && !s.escort.orderUsed) {
      for (const mode of ['forward', 'wait']) {
        try {
          const vs = B.command(s, { type: 'villager', mode });
          const score = evalState(vs, baseEnemyHp) - baseScore + (vs.escort.x - s.escort.x) * 60;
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

  function autoBattle(initial) {
    let s = B.clone(initial), steps = 0;
    const baseEnemyHp = enemyHpTotal(s);
    const history = [];
    while (s.status === 'playing' && steps < 160) {
      steps++;
      const r = stepPlayer(s, baseEnemyHp);
      if (r.progressed) { s = r.state; continue; }
      const beforeRound = s.round, logLen = s.log.length;
      s = B.command(s, { type: 'end' });
      history.push({ round: beforeRound, endLog: s.log.slice(logLen).map(l => l.message) });
      if (s.round === beforeRound && s.status === 'playing') break;
    }
    s._replayStats = { endRound: s.round, hpRatio: playerHpTotal(s) / Math.max(1, initial.units.filter(u => u.side === 'player').reduce((a, u) => a + u.hp, 0)), steps };
    return s;
  }

  // 战内“机器人代打一回合”：代打当前我方相位并结束我方回合（敌方相位用 emit 逐帧回调）
  function autoPlayerPhase(initial, emit) {
    let s = B.clone(initial);
    if (s.status !== 'playing' || s.phase !== 'player') return s;
    const baseEnemyHp = enemyHpTotal(s);
    let guard = 0;
    while (s.status === 'playing' && s.phase === 'player' && guard++ < 60) {
      const r = stepPlayer(s, baseEnemyHp);
      if (!r.progressed) break;
      s = r.state;
    }
    s.botAssisted = true;
    if (s.status === 'playing' && s.phase === 'player') s = B.command(s, { type: 'end' }, emit);
    return s;
  }

  function launchAndFight(state, launchCmd) {
    let s = C.command(state, launchCmd);
    const fought = autoBattle(s.activeBattle.tactical);
    s.activeBattle.tactical = fought;
    s = C.command(s, { type: 'settle' });
    return { state: s, tactical: fought, report: s.lastReport };
  }

  root.HanH0Auto = { autoBattle, autoPlayerPhase, launchAndFight, evalState };
  if (typeof module !== 'undefined') module.exports = root.HanH0Auto;
})(globalThis);
