/* H0 融合切片战术引擎：方格相位、三主动装配、课程与修习、救援/截粮/攻城/守城。
 * 浏览器与 Node 共用；所有伤害确定、无随机暴击。 */
(function (root) {
  'use strict';
  const JOBS = {
    infantry: { name: '材官', glyph: '步', move: 4, atk: 1, def: 1.15, skills: ['thrust', 'rally'], weights: { str: .35, ldr: .35, int: .15, agi: .15 } },
    cavalry: { name: '轻骑', glyph: '骑', move: 6, atk: 1.15, def: .9, skills: ['charge', 'harass'], weights: { str: .3, ldr: .2, int: .05, agi: .45 } },
    tuji: { name: '突骑', glyph: '突', move: 6, atk: 1.25, def: 1, skills: ['charge', 'harass', 'rally'], weights: { str: .35, ldr: .25, int: .05, agi: .35 } },
    archer: { name: '弩兵', glyph: '弩', move: 4, atk: 1, def: .9, skills: ['volley', 'whirlpool'], weights: { str: .25, ldr: .2, int: .35, agi: .2 } },
    mage: { name: '方士', glyph: '术', move: 4, atk: .7, def: .75, skills: ['fire', 'heal'], weights: { str: .05, ldr: .2, int: .65, agi: .1 } },
    yellow: { name: '黄巾', glyph: '巾', move: 5, atk: 1.05, def: .95, skills: [], weights: { str: .4, ldr: .3, int: .1, agi: .2 } },
    cart: { name: '粮车', glyph: '粮', move: 2, atk: 0, def: 0, skills: [] },
  };
  const SKILL_BOOK = {
    attack: { name: '普攻', cost: 0, type: 'damage', mult: 1, desc: '一次物理攻击；目标存活且在其射程内时反击一次。' },
    thrust: { name: '突刺', cost: 4, type: 'damage', mult: 1.15, desc: '115%伤害并推开1格；推离射程后不受反击，推不动则破绽（下次直接攻击受伤+15%）。' },
    rally: { name: '激励', cost: 6, range: [0, 2], type: 'support', desc: '2格内一名友军士气+20（提高伤害）。可对自己使用。' },
    charge: { name: '疾驰', cost: 6, type: 'charge', mult: .85, desc: '须未移动：移动+2后85%伤害且不受反击；先选落点再点相邻敌人。学骑术后可再移动。' },
    harass: { name: '牵制', cost: 6, range: [1, 2], type: 'control', desc: '2格内敌军士气−15并动摇：本回合无法反击、移动−1，且不计入护村/清醒护卫判定。' },
    volley: { name: '连射', cost: 6, type: 'damage', mult: .7, hits: 2, desc: '射程内两次70%伤害；整轮结束后目标至多反击一次，破绽只消耗一次。' },
    fire: { name: '焦热', cost: 8, range: [1, 2], type: 'spell', power: 260, desc: '2格策略攻击，不触发反击；林地伤害+20%。' },
    whirlpool: { name: '漩涡', cost: 10, range: [1, 2], type: 'spell', power: 300, desc: '2格策略攻击（可贴身），不触发反击；浅滩伤害+25%。' },
    ironwall: { name: '铁壁', cost: 6, type: 'self', desc: '须未移动：自身减伤40%，相邻友军减伤15%，至下次我方相位开始。' },
    heal: { name: '治愈', cost: 10, range: [0, 2], type: 'support', desc: '恢复2格内一名友军兵力（180+智力×2）×0.76。可对自己使用。' },
    guard: { name: '防御', cost: 0, type: 'self', desc: '结束行动：减伤30%、士气+5，持续至下次己方回合。' },
    potion: { name: '金创药', cost: 0, type: 'self', desc: '消耗全军共享药品1份，自身恢复300兵力（每场1份，不可复活）。' },
    interact: { name: '互动 / 接管', cost: 0, type: 'interact', desc: '相邻接管粮车：车旁不能有未动摇的敌护卫。消耗主动。' },
  };
  // 各职业允许装备的主动技能池（不含普攻/防御/金创药/互动等栏外动作）
  const ALLOWED = {
    infantry: ['thrust', 'rally', 'ironwall'],
    cavalry: ['charge', 'harass', 'rally'],
    tuji: ['charge', 'harass', 'rally'],
    archer: ['volley', 'whirlpool'],
    mage: ['fire', 'heal', 'whirlpool'],
    yellow: ['thrust', 'harass'],
    cart: [],
  };
  const TERRAINS = {
    plain: { name: '平原', defense: 0 }, forest: { name: '林地', defense: .15, cost: 2 },
    high: { name: '高地', defense: .2 }, city: { name: '城池', defense: .3 },
    river: { name: '河流', defense: 0 }, bridge: { name: '桥梁', defense: 0 },
    ford: { name: '浅滩', defense: -.15 }, wall: { name: '城墙', defense: 0, cost: Infinity },
    gate: { name: '城门', defense: .1, cost: 1 },
  };
  const clone = x => JSON.parse(JSON.stringify(x));
  const key = (x, y) => x + ',' + y;
  const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const alive = u => !!u && u.hp > 0 && !u.removed;
  const living = s => s.units.filter(alive);
  const at = (s, x, y) => s.units.find(u => alive(u) && u.x === x && u.y === y);
  const terrain = (s, p) => s.map[p.y]?.[p.x];
  const log = (s, message, kind = '') => { s.log.push({ round: s.round, phase: s.phase, message, kind }); };
  const rule = (ok, message) => { if (!ok) throw new Error(message); };
  const isGate = (x, y) => x === 8 && (y === 5 || y === 1);
  const isRangeType = t => ['damage', 'spell', 'charge', 'control', 'support'].includes(t);

  function levelFromExp(exp) {
    let lv = 1;
    while (lv < 50 && 10 * lv * (lv + 9) <= exp) lv++;
    return lv;
  }

  function makeUnit(spec) {
    const j = JOBS[spec.job];
    const lv = spec.lv || 3;
    const maxMp = Math.floor(20 + spec.int * .4 + lv * .5);
    return {
      id: spec.id, name: spec.name, job: spec.job, side: spec.side, x: spec.x, y: spec.y,
      str: spec.str, ldr: spec.ldr, int: spec.int, agi: spec.agi, lv,
      hp: spec.hp, maxHp: spec.maxHp ?? spec.hp, mp: spec.mp ?? maxMp, maxMp,
      morale: spec.morale ?? 60, craft: spec.craft ?? 20,
      equipped: spec.equipped ? [...spec.equipped] : [...j.skills],
      courseLv: spec.courseLv || { short: 0, riding: 0, archery: 0, strategy: 0 },
      courseMods: spec.courseMods || { short: null, riding: null, archery: null, strategy: null },
      formation: spec.formation || null, formationStats: spec.formationStats ? clone(spec.formationStats) : null,
      moved: false, acted: false, counter: false, guard: false, shaken: false, breach: false, ironwall: false,
      stepBudget: 0, ai: spec.ai || 'normal', home: spec.home || null, cartId: spec.cartId || null,
      path: spec.path ? clone(spec.path) : undefined, noCounter: false,
    };
  }

  const FORMATIONS = {
    fish: { name: '鱼鳞', attack: 1.12, incoming: 1.06, move: 0, desc: '攻击+12%，受到物理伤害+6%。' },
    square: { name: '方圆', attack: .88, incoming: .76, move: -1, desc: '受到物理伤害−24%，攻击−12%，移动−1。' },
    fast: { name: '锥行', attack: .9, incoming: 1.1, move: 2, desc: '移动+2，攻击−10%，受到物理伤害+10%。' },
  };

  function createBattle(ticket, roster) {
    // ticket: { battleId, kind: 'rescue'|'intercept'|'siege'|'defense', from, to, commander, detachments, defenders, defense, training, morale, grainDelay, cityName }
    // roster: map officerId -> persistent officer snapshot
    const kind = ticket.kind;
    const size = kind === 'rescue' ? [12, 9] : kind === 'intercept' ? [16, 12] : [14, 10];
    const s = {
      version: 1, kind, campaignBattleId: ticket.battleId, width: size[0], height: size[1],
      map: Array.from({ length: size[1] }, () => Array(size[0]).fill('plain')),
      units: [], round: 1, phase: 'player', status: 'playing', reason: '', limit: kind === 'rescue' ? 6 : (kind === 'intercept' || kind === 'defense') ? 8 : 10,
      commander: ticket.commander, from: ticket.from, to: ticket.to, potions: 1, log: [], commands: [],
      flags: { gate: false }, cartsStopped: [], captures: [], sideObjectiveNote: '',
      reinforcement: kind === 'siege' ? { plannedRound: ticket.grainDelay ? 4 : 2, actedFromRound: ticket.grainDelay ? 5 : 3, spawned: false, spawnRound: null, delayUsed: !!ticket.grainDelay, tiles: [{ x: 10, y: 2 }, { x: 12, y: 5 }] } : null,
      escort: kind === 'rescue' ? { x: 2, y: 4, targetX: 10, targetY: 4, orderUsed: false, missStreak: 0, everMissed: false, rescueHint: [] } : null,
    };
    const rect = (x1, y1, x2, y2, t) => { for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) s.map[y][x] = t; };
    const starts = kind === 'rescue' ? [[1, 4], [1, 3], [1, 5]] : kind === 'intercept' ? [[2, 5], [3, 6], [2, 7]] :
      kind === 'defense' ? [[10, 4], [10, 5], [10, 3]] : [[2, 3], [2, 5], [2, 7]];
    ticket.detachments.forEach((d, i) => {
      const o = roster[d.officer], j = JOBS[o.job];
      const hp = Math.round(d.troops * (.6 + ticket.trainingFrom / 200));
      const equipped = (o.equipped || j.skills).filter(id => ALLOWED[o.job].includes(id)).slice(0, 3);
      s.units.push(makeUnit({
        id: o.id, name: o.name, job: o.job, side: 'player', x: starts[i][0], y: starts[i][1],
        str: o.str, ldr: o.ldr, int: o.int, agi: o.agi, lv: levelFromExp(o.experience), hp, maxHp: hp,
        morale: ticket.moraleFrom, craft: o.craft ?? 20, equipped,
        courseLv: { short: o.courses?.short?.level || 0, riding: o.courses?.riding?.level || 0, archery: o.courses?.archery?.level || 0, strategy: o.courses?.strategy?.level || 0 },
        courseMods: { short: o.courseMods?.short || null, riding: o.courseMods?.riding || null, archery: o.courseMods?.archery || null, strategy: o.courseMods?.strategy || null },
        formation: d.formation, formationStats: FORMATIONS[d.formation], ai: 'player',
      }));
    });
    s.maxHpTotal = s.units.reduce((sum, u) => sum + u.maxHp, 0);

    if (kind === 'rescue') {
      rect(6, 0, 6, 8, 'river'); s.map[4][6] = 'bridge'; s.map[1][6] = 'ford';
      const script = (id, name, job, x, y, hp, stats, ai, extra = {}) => s.units.push(makeUnit({ id, name, job, side: 'enemy', x, y, str: stats[0], ldr: stats[1], int: stats[2], agi: stats[3], lv: 3, hp, morale: 60, ai, ...extra }));
      script('bridge-guard', '守桥材官', 'infantry', 6, 4, 800, [46, 48, 28, 40], 'gate', { home: { x: 6, y: 4 } });
      script('flank-rider', '包抄轻骑', 'cavalry', 9, 1, 700, [56, 44, 25, 52], 'flank');
      script('east-bow', '护桥弩兵', 'archer', 8, 5, 600, [50, 42, 30, 55], 'archer', { home: { x: 8, y: 5 } });
      log(s, '乡里救援：让乡亲抵达(11,5)即胜（第4回合后超时）。每回合可下令乡亲前进一次。', 'event');
      log(s, '守桥材官守在桥梁(7,5)，可用突刺推开或牵制。轻骑会经浅滩(7,2)包抄。', 'event');
    } else if (kind === 'intercept') {
      rect(8, 0, 8, 11, 'river'); s.map[6][8] = 'bridge'; s.map[9][8] = 'ford';
      rect(5, 8, 6, 10, 'forest'); s.map[4][6] = 'high'; s.map[4][10] = 'high';
      const script = (id, name, job, x, y, hp, stats, ai, extra = {}) => s.units.push(makeUnit({ id, name, job, side: 'enemy', x, y, str: stats[0], ldr: stats[1], int: stats[2], agi: stats[3], lv: 3, hp, morale: 60, ai, ...extra }));
      const pathA = Array.from({ length: 12 }, (_, i) => ({ x: 11 - i, y: 6 }));
      const pathB = [...[12, 11, 10, 9].map(x => ({ x, y: 8 })), { x: 9, y: 9 }, ...Array.from({ length: 9 }, (_, i) => ({ x: 8 - i, y: 9 }))];
      script('cart-a', '粮车甲', 'cart', 12, 6, 600, [0, 0, 0, 0], 'cart', { path: pathA });
      script('cart-b', '粮车乙', 'cart', 13, 8, 600, [0, 0, 0, 0], 'cart', { path: pathB });
      script('escort-a', '押粮材官甲', 'infantry', 11, 6, 800, [46, 48, 28, 40], 'escort', { cartId: 'cart-a', home: { x: 11, y: 6 } });
      script('escort-b', '押粮材官乙', 'infantry', 12, 8, 800, [46, 48, 28, 40], 'escort', { cartId: 'cart-b', home: { x: 12, y: 8 } });
      script('bridge-rider', '争桥轻骑', 'cavalry', 9, 6, 700, [56, 44, 25, 52], 'normal');
      script('high-bow', '高地弩手', 'archer', 10, 4, 600, [50, 42, 30, 55], 'archer', { home: { x: 10, y: 4 } });
      log(s, '断敌粮道：接管或击破两辆粮车（限8回合）。任一车到达西侧x=1出口即败。', 'event');
    } else if (kind === 'siege') {
      rect(8, 0, 8, 9, 'wall'); s.map[5][8] = 'gate'; s.map[1][8] = 'gate'; s.map[4][11] = 'city';
      s.map[4][6] = 'high'; s.map[2][6] = 'forest'; s.map[2][7] = 'forest';
      const zb = (roster.zhangbaoStats) || { str: 58, ldr: 64, int: 74, agi: 45 };
      const totalHp = Math.max(600, Math.round(ticket.defenders * (.6 + ticket.training / 200) * (1 + ticket.defense / 200)));
      const bossHp = Math.round(totalHp * .6), guardHp = totalHp - bossHp;
      s.units.push(makeUnit({ id: 'boss', name: '张宝', job: 'mage', side: 'enemy', x: 11, y: 4, str: zb.str, ldr: zb.ldr, int: zb.int, agi: 45, lv: 3, hp: bossHp, morale: ticket.morale, equipped: ['fire', 'heal'], formation: 'fish', formationStats: FORMATIONS.fish, ai: 'boss' }));
      s.units.push(makeUnit({ id: 'gate-guard', name: '城门材官', job: 'infantry', side: 'enemy', x: 8, y: 5, str: 46, ldr: 48, int: 28, agi: 40, lv: 3, hp: guardHp, morale: ticket.morale, equipped: ['thrust'], formation: 'square', formationStats: FORMATIONS.square, ai: 'gate', home: { x: 8, y: 5 } }));
      log(s, '平原攻城：①任一门格(9,6)或(9,2)在敌方相位末有我军驻守一次；②击破张宝。两者皆成方胜（限10回合）。', 'event');
      log(s, '邺城轻骑援军将于第' + s.reinforcement.plannedRound + '敌方相位抵达(11,3)，第' + s.reinforcement.actedFromRound + '敌方相位主动出手' + (ticket.grainDelay ? '（断粮延迟已生效）' : '') + '。', 'event');
    } else if (kind === 'defense') {
      // 平原守城战：我方沿城内出生，张宝率军自西侧来攻。城墙阻移动不阻射击。
      rect(8, 0, 8, 9, 'wall'); s.map[5][8] = 'gate'; s.map[1][8] = 'gate'; s.map[4][11] = 'city';
      s.map[4][6] = 'high'; s.map[2][6] = 'forest'; s.map[2][7] = 'forest';
      const zb = roster.zhangbaoStats || { str: 58, ldr: 64, int: 74, agi: 45 };
      const src = Math.max(600, ticket.sourceTroops || ticket.power || 1600);
      const totalHp = Math.max(900, Math.round(src * 0.55));
      const hpOf = r => Math.round(totalHp * r);
      const script = (id, name, job, x, y, hp, stats, ai, extra = {}) => s.units.push(makeUnit({ id, name, job, side: 'enemy', x, y, str: stats[0], ldr: stats[1], int: stats[2], agi: stats[3], lv: 3, hp, morale: 60, ai, ...extra }));
      script('boss', '张宝', 'mage', 2, 5, totalHp - hpOf(.25) - 2 * hpOf(.15), [zb.str, zb.ldr, zb.int, 45], 'siegeBoss', { equipped: ['fire', 'heal'], formation: 'square', formationStats: FORMATIONS.square });
      script('siege-infantry', '登城材官', 'infantry', 3, 5, hpOf(.25), [50, 52, 28, 40], 'sieger', { equipped: ['thrust'], formation: 'square', formationStats: FORMATIONS.square });
      script('siege-rider', '突击轻骑', 'cavalry', 2, 3, hpOf(.15), [58, 46, 25, 52], 'sieger', { formation: 'fast', formationStats: FORMATIONS.fast });
      script('siege-archer', '压制弩手', 'archer', 3, 7, hpOf(.15), [50, 42, 30, 55], 'sieger', {});
      log(s, '平原守城战：张宝亲率邺城军来攻（敌军战场兵力池 ' + totalHp + '）。胜利条件：击破张宝，或坚守至第8敌方相位结束且城池格(12,5)未被敌军占领。', 'event');
      log(s, '失败条件：主将撤退、敌军于敌方相位末占上城池格(12,5)、或弃城撤退。城墙挡人不挡箭，两门(9,6)/(9,2)是争夺焦点。', 'event');
    }
    return s;
  }

  function movePoints(u) {
    const base = JOBS[u.job].move + (u.formationStats?.move || 0) + Math.max(-1, Math.min(1, Math.floor((u.agi - 50) / 30))) - (u.shaken ? 1 : 0);
    return Math.max(1, base);
  }
  function moveCost(s, u, p) {
    const t = terrain(s, p);
    if (!t || t === 'river' || t === 'wall') return Infinity;
    if ((u.job === 'cavalry' || u.job === 'tuji') && (t === 'forest' || t === 'high')) return Infinity;
    if (t === 'forest') return 2;
    if (t === 'ford') return (u.job === 'cavalry' || u.job === 'tuji') ? 3 : 2;
    return 1;
  }
  function reachable(s, u, budget = movePoints(u)) {
    const start = { x: u.x, y: u.y, cost: 0, path: [] };
    const result = new Map([[key(u.x, u.y), start]]), queue = [start];
    while (queue.length) {
      queue.sort((a, b) => a.cost - b.cost); const p = queue.shift();
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const next = { x: p.x + dx, y: p.y + dy }, k = key(next.x, next.y), occupant = at(s, next.x, next.y), cost = p.cost + moveCost(s, u, next);
        if (cost > budget || (occupant && occupant.side !== u.side) || (result.has(k) && result.get(k).cost <= cost)) continue;
        const node = { ...next, cost, path: [...p.path, next] }; result.set(k, node); queue.push(node);
      }
    }
    for (const [k, p] of result) { const other = at(s, p.x, p.y); if (other && other.id !== u.id) result.delete(k); }
    return result;
  }
  function rangeBounds(s, u, skill = 'attack') {
    const sk = SKILL_BOOK[skill] || SKILL_BOOK.attack;
    if (sk.range) return { min: sk.range[0], max: sk.range[1] };
    if (skill === 'interact') return { min: 1, max: 1 };
    if (u.job === 'archer' && sk.type !== 'spell' && skill !== 'harass') {
      let max = terrain(s, u) === 'high' ? 3 : 2;
      if (u.courseMods?.archery === 2) max += 1; // 射术修习②「穿云」：物理射程+1
      return { min: 2, max };
    }
    return { min: 1, max: 1 };
  }
  function skills(s, u) { return (u.equipped || []).filter(id => ALLOWED[u.job]?.includes(id) && SKILL_BOOK[id]); }
  function volleyProfile(u) {
    if (u.courseMods?.archery === 1) return { hits: 3, mult: .6 };
    const trained = (u.courseLv?.archery ?? u.courses?.archery?.level ?? 0) >= 1;
    return { hits: SKILL_BOOK.volley.hits, mult: trained ? .8 : SKILL_BOOK.volley.mult };
  }
  function skillDescription(u, skill) {
    if (!u || !SKILL_BOOK[skill]) return '';
    if (skill === 'volley') {
      const shot = volleyProfile(u);
      return (u.courseMods?.archery === 1 ? '箭雨 · ' : u.courseMods?.archery === 2 ? '穿云 · 最大射程+1，' : '') +
        '连射' + shot.hits + '段，每段' + Math.round(shot.mult * 100) + '%伤害。目标至多反击一次。';
    }
    if (skill === 'heal') return (u.courseMods?.strategy === 2 ? '回春 · 治愈量+40%。' : '') +
      '为自己或2格内友军恢复最多' + healAmount(u) + '兵力。';
    if (skill === 'fire' && u.courseMods?.strategy === 1) return '烈火 · 焦热伤害+25%。' + SKILL_BOOK.fire.desc;
    if (skill === 'charge' && u.courseMods?.riding === 1) return SKILL_BOOK.charge.desc.replace('85%', '95%');
    return SKILL_BOOK[skill].desc;
  }
  function targets(s, u, skill = 'attack') {
    const sk = SKILL_BOOK[skill]; if (!sk) return [];
    if (sk.type === 'self') return [u];
    if (sk.type === 'interact') return living(s).filter(t => t.job === 'cart' && dist(u, t) === 1 && captureBlockers(s, t).length === 0);
    const r = rangeBounds(s, u, skill);
    const side = sk.type === 'support' ? u.side : (u.side === 'player' ? 'enemy' : 'player');
    return living(s).filter(t => t.side === side && dist(u, t) >= r.min && dist(u, t) <= r.max && (t.id !== u.id || side === u.side));
  }
  function matchup(a, b) {
    const type = j => j === 'yellow' ? 'infantry' : (j === 'tuji' ? 'cavalry' : j), aa = type(a.job), bb = type(b.job), wins = { infantry: 'archer', archer: 'cavalry', cavalry: 'infantry' };
    return wins[aa] === bb ? 1.3 : wins[bb] === aa ? .8 : 1;
  }
  function mitigation(s, target) {
    let reduction = target.ironwall ? .4 : target.guard ? .3 : 0;
    if (living(s).some(u => u.side === target.side && u.ironwall && u.id !== target.id && dist(u, target) === 1)) reduction = Math.max(reduction, .15);
    return 1 - reduction;
  }
  function damage(s, a, b, skill = 'attack', multOverride, sampleTarget) {
    const sk = SKILL_BOOK[skill], morale = 1 + (a.morale - 50) * .002;
    const target = sampleTarget || b;
    if (sk.type === 'spell') {
      const bonus = skill === 'fire' && terrain(s, target) === 'forest' ? 1.2 : skill === 'whirlpool' && terrain(s, target) === 'ford' ? 1.25 : 1;
      const courseBonus = skill === 'fire' && a.courseMods?.strategy === 1 ? 1.25 : 1; // 策略修习①「烈火」
      return Math.max(1, Math.round((sk.power + a.int * 1.3 - target.int * .9) * .76 * morale * bonus * courseBonus * mitigation(s, target)));
    }
    const atk = (a.str * .9 + a.lv * 1.2) * JOBS[a.job].atk + (a.job === 'archer' ? 8 : 10);
    const def = target.job === 'cart' ? 0 : ((target.ldr * .8 + target.lv) * JOBS[target.job].def + 8) * (1 + TERRAINS[terrain(s, target)].defense);
    const breach = target.breach ? (target.breachMult || 1.15) : 1;
    const skillMult = skill === 'charge' && a.courseMods?.riding === 1 ? .95 :
      skill === 'volley' ? volleyProfile(a).mult : (sk.mult ?? 1);
    return Math.max(1, Math.round(Math.max(atk * .6, atk * 4.5 - def * 2) * (multOverride ?? skillMult) * breach * matchup(a, target) * (1 + (a.craft ?? 20) * .002) * morale * mitigation(s, target) * (a.formationStats?.attack || 1) * (target.formationStats?.incoming || 1)));
  }
  function canCounter(s, defender, attacker) {
    if (!alive(defender) || defender.job === 'cart' || defender.shaken || defender.counter || defender.noCounter) return false;
    const r = rangeBounds(s, defender, 'attack'), d = dist(defender, attacker);
    return d >= r.min && d <= r.max;
  }
  function pushDestination(s, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const p = Math.abs(dx) >= Math.abs(dy) ? { x: b.x + Math.sign(dx), y: b.y } : { x: b.x, y: b.y + Math.sign(dy) };
    return Number.isFinite(moveCost(s, b, p)) && !at(s, p.x, p.y) ? p : null;
  }
  function healAmount(a) { return Math.round((180 + a.int * 2) * .76 * (a.courseMods?.strategy === 2 ? 1.4 : 1)); } // 策略修习②「回春」：治愈+40%
  function captureBlockers(s, cart) { return living(s).filter(u => u.side === 'enemy' && u.job !== 'cart' && !u.shaken && dist(u, cart) === 1); }
  function cartStopPreview(s, cart) {
    // 下一敌方相位这辆粮车的预计终点（假定当前阻挡不变）
    const copy = clone(s), c = copy.units.find(u => u.id === cart.id);
    if (!c || !alive(c)) return null;
    stepCart(copy, c, true);
    return { id: cart.id, x: c.x, y: c.y };
  }

  function preview(s, a, b, skill = 'attack') {
    const sk = SKILL_BOOK[skill]; if (!sk) return {};
    if (skill === 'heal') return { heal: Math.min(b.maxHp - b.hp, healAmount(a)) };
    if (!isRangeType(sk.type) || skill === 'harass' || skill === 'rally') return {};
    const copy = clone(s), ca = copy.units.find(u => u.id === a.id), cb = copy.units.find(u => u.id === b.id);
    const beforeHp = cb.hp, beforeAttackerHp = ca.hp, beforeLog = copy.log.length;
    combat(copy, ca, cb, skill);
    const push = cb.x !== b.x || cb.y !== b.y ? { x: cb.x, y: cb.y } : null;
    return {
      damage: beforeHp - cb.hp, counter: beforeAttackerHp - ca.hp, push,
      lethal: cb.hp <= 0, follow: copy.log.slice(beforeLog).some(l => l.message.includes('追击')),
      shaken: skill === 'thrust' && ca.courseMods?.short === 1 && cb.shaken,
      breachMult: b.breach || (skill === 'thrust' && !push && ca.courseMods?.short === 2) ? (ca.courseMods?.short === 2 ? 1.2 : 1.15) : 1,
    };
  }

  function hurt(s, a, b, amount, label, direct = true) {
    const dealt = Math.min(b.hp, amount); b.hp -= dealt;
    log(s, a.name + ' ' + label + ' → ' + b.name + ' −' + dealt, a.side === 'player' ? 'good' : 'bad');
    if (!alive(b)) {
      log(s, b.name + (b.job === 'cart' ? '被击破。' : '撤退。'), 'event');
      if (b.job === 'cart' && !s.cartsStopped.includes(b.id)) s.cartsStopped.push(b.id);
    }
  }
  function combat(s, a, b, skill) {
    const sk = SKILL_BOOK[skill];
    // 破绽由下一次直接攻击消耗，多段攻击整轮合计只吃一次
    if (b.breach) b.breachMult = a.courseMods?.short === 2 && skill === 'thrust' ? 1.2 : 1.15;
    const hits = skill === 'volley' ? volleyProfile(a).hits : (sk.hits || 1);
    for (let n = 0; n < hits && alive(b); n++) hurt(s, a, b, damage(s, a, b, skill), sk.name, sk.type !== 'spell');
    if (sk.type === 'damage') { b.breach = false; delete b.breachMult; }
    if (alive(b) && skill === 'thrust') {
      const p = pushDestination(s, a, b);
      if (p) {
        Object.assign(b, p); log(s, b.name + '被推离1格。', 'good');
        if (a.courseMods?.short === 1) { b.shaken = true; log(s, b.name + '受突刺修习影响陷入动摇。', 'good'); }
      } else {
        b.breach = true; b.breachMult = a.courseMods?.short === 2 ? 1.2 : 1.15;
        log(s, b.name + '无处可退，露出破绽（下次直接受伤+' + (a.courseMods?.short === 2 ? '20%' : '15%') + '）。', 'good');
      }
    }
    const r = rangeBounds(s, b, 'attack');
    if (alive(b) && skill !== 'charge' && sk.type !== 'spell' && canCounter(s, b, a) && dist(b, a) >= r.min) {
      b.counter = true; hurt(s, b, a, damage(s, b, a, 'attack', .6), '反击');
    }
    if (alive(a) && alive(b) && skill === 'attack' && !a.moved && a.agi >= b.agi + 15 && (() => { const ar = rangeBounds(s, a, 'attack'), d = dist(a, b); return d >= ar.min && d <= ar.max; })()) {
      hurt(s, a, b, damage(s, a, b, 'attack', .35), '追击');
    }
  }

  function check(s) {
    if (s.status !== 'playing') return;
    const commander = s.units.find(u => u.id === s.commander);
    // 同一步胜负同时成立先判败
    if (!alive(commander)) { s.status = 'lost'; s.reason = commander?.hp === 0 || !commander ? '主将撤退，队伍失去指挥。' : '主将撤退。'; log(s, s.reason, 'event'); return; }
    if (s.escort) {
      if (s.escort.x === s.escort.targetX && s.escort.y === s.escort.targetY) { s.status = 'won'; s.reason = '乡亲安全抵达渡口东岸，崔琰愿随军效力！'; log(s, s.reason, 'event'); return; }
      if (s.escort.missStreak >= 2) { s.status = 'lost'; s.reason = '乡亲连续两次失去掩护，被敌军冲散。'; log(s, s.reason, 'event'); return; }
    }
    if (s.kind === 'intercept' && s.cartsStopped.length >= 2) { s.status = 'won'; s.reason = '两辆粮车均被截下，平原援军调度受阻。'; log(s, s.reason, 'event'); return; }
    if (s.kind === 'defense' && !alive(s.units.find(u => u.id === 'boss'))) { s.status = 'won'; s.reason = '张宝被击破，邺城反攻军溃退！'; log(s, s.reason, 'event'); return; }
    if (s.kind === 'siege' && s.flags.gate && !alive(s.units.find(u => u.id === 'boss'))) { s.status = 'won'; s.reason = '城门已控、守将张宝已破，平原攻克！'; log(s, s.reason, 'event'); return; }
  }
  function finishAction(s, u) { u.acted = true; u.stepBudget = 0; check(s); }

  function perform(s, c) {
    rule(s.status === 'playing' && s.phase === 'player', '现在无法行动。');
    const u = s.units.find(x => x.id === c.unit);
    rule(u && alive(u) && u.side === 'player', '请选择存活的我方武将。');
    if (c.type === 'move') {
      if (u.acted) rule(u.stepBudget > 0, '该武将已完成行动，或疾驰后不可再攻击。');
      else rule(!u.moved, '每回合只能普通移动一次。');
      const budget = u.stepBudget > 0 ? u.stepBudget : movePoints(u);
      const p = reachable(s, u, budget).get(key(c.x, c.y)); rule(p && p.path.length, '该位置无法到达。');
      Object.assign(u, { x: c.x, y: c.y });
      if (u.stepBudget > 0) u.stepBudget = 0; else u.moved = true;
      log(s, u.name + '移动至（' + (c.x + 1) + ',' + (c.y + 1) + '）。');
      check(s); return;
    }
    rule(!u.acted, u.stepBudget > 0 ? '疾驰后的再移动不能攻击或互动。' : '该武将已完成行动。');
    const skill = c.skill || 'attack', sk = SKILL_BOOK[skill];
    rule(sk, '未知技能。');
    rule(skill === 'attack' || skill === 'guard' || skill === 'potion' || skill === 'interact' || skills(s, u).includes(skill), '未装备此主动技能（可在战前「装配」调整）。');
    rule(u.mp >= sk.cost, '技力不足。');
    if (skill === 'charge') rule(!u.moved, '疾驰需要在普通移动之前使用。');
    if (skill === 'ironwall') rule(!u.moved, '铁壁需要在移动前使用。');
    if (skill === 'potion') rule(s.potions > 0 && u.hp < u.maxHp, '没有共享金创药，或兵力已满。');
    if (skill === 'interact') {
      const cart = s.units.find(t => t.id === c.target && alive(t) && t.job === 'cart');
      rule(cart && dist(u, cart) === 1, '请点击相邻的粮车进行接管。');
      const guards = captureBlockers(s, cart); rule(!guards.length, '先牵制、推开或击破护卫：' + guards.map(g => g.name).join('、') + '。');
      cart.removed = true; s.cartsStopped.push(cart.id); s.captures.push(cart.id); u.mp -= sk.cost;
      log(s, u.name + '完整接管' + cart.name + '，粮草保全！', 'good');
      finishAction(s, u); return;
    }
    let castOrigin = { x: u.x, y: u.y };
    if (skill === 'charge') {
      const dest = reachable(s, u, movePoints(u) + 2).get(key(c.x, c.y));
      rule(dest, '疾驰无法到达此处。');
      castOrigin = { x: c.x, y: c.y }; Object.assign(u, castOrigin);
    }
    const target = skill === 'potion' || skill === 'guard' || skill === 'ironwall' ? u : s.units.find(t => t.id === c.target && alive(t));
    if (['damage', 'charge', 'spell', 'control', 'support'].includes(sk.type)) rule(target && targets(s, u, skill).some(t => t.id === target.id), '目标不在有效范围内。');
    u.mp -= sk.cost;
    if (['damage', 'charge', 'spell'].includes(sk.type)) combat(s, u, target, skill);
    else if (skill === 'harass') { target.morale = Math.max(0, target.morale - 15); target.shaken = true; log(s, u.name + '牵制' + target.name + '：动摇，士气−15。', 'good'); }
    else if (skill === 'rally') { target.morale = Math.min(100, target.morale + 20); log(s, target.name + '受到激励，士气+20。', 'good'); }
    else if (skill === 'heal' || skill === 'potion') {
      const t = skill === 'potion' ? u : target, amount = Math.min(t.maxHp - t.hp, skill === 'potion' ? 300 : healAmount(u));
      t.hp += amount; if (skill === 'potion') s.potions--; log(s, u.name + sk.name + ' → ' + t.name + ' +' + amount, 'good');
    } else if (skill === 'guard' || skill === 'ironwall') { u[skill] = true; u.morale = Math.min(100, u.morale + (skill === 'guard' ? 5 : 0)); log(s, u.name + '展开' + sk.name + '。'); }
    finishAction(s, u);
    if (skill === 'charge' && alive(u) && (u.courseLv?.riding || 0) >= 1) {
      u.stepBudget = u.courseMods?.riding === 2 ? 2 : 1; u.acted = true;
      log(s, u.name + '习得骑术：疾驰后可再移动' + u.stepBudget + '格（不能再攻击或接管）。', 'good');
    }
    void castOrigin;
  }

  function villagerOrder(s, mode) {
    rule(s.kind === 'rescue' && s.status === 'playing' && s.phase === 'player', '当前不能使用乡亲指令。');
    rule(!s.escort.orderUsed, '本我方相位已下令过一次乡亲前进/等候。');
    s.escort.orderUsed = true;
    if (mode === 'wait') { log(s, '乡亲原地等候，我军继续布置掩护。'); return; }
    let steps = 0;
    while (steps < 2 && s.escort.x < s.escort.targetX) {
      const nx = s.escort.x + 1, ny = s.escort.y;
      if (!Number.isFinite(moveCost(s, { job: 'infantry' }, { x: nx, y: ny }))) break;
      const occupant = at(s, nx, ny); if (occupant && occupant.side === 'enemy') break;
      s.escort.x = nx; steps++;
    }
    log(s, steps ? '乡亲沿第5行向东前进' + steps + '格至（' + (s.escort.x + 1) + ',5）。' : '前路被敌军堵住，乡亲未能前进。', steps ? 'good' : 'bad');
    check(s);
  }

  function bestMove(s, u, objective, opts = {}) {
    const enemies = living(s).filter(p => p.side !== u.side && p.job !== 'cart');
    const allPos = [...reachable(s, u).values()];
    const filtered = opts.filter ? allPos.filter(opts.filter) : allPos;
    const positions = filtered.length ? filtered : allPos;
    const choices = positions.map(p => {
      const mock = { ...u, x: p.x, y: p.y };
      let best = null;
      for (const skill of (u.job === 'mage' && u.mp >= 8 ? ['fire', 'attack'] : ['attack'])) {
        for (const target of targets(s, mock, skill)) {
          const est = damage(s, mock, target, skill, skill === 'attack' ? 1 : undefined);
          const score = -100 - (est >= target.hp ? 45 : 0) - est / Math.max(1, target.maxHp) * 25 + p.cost * .4 + (u.job === 'archer' && enemies.some(e => dist(e, p) === 1) ? 30 : 0);
          if (!best || score < best.score) best = { score, target, skill };
        }
      }
      const objectiveDist = dist(p, objective);
      const score = best ? best.score + objectiveDist * .15 : objectiveDist * 10 + p.cost * .5 + (opts.stayNear && objectiveDist > opts.stayNear ? (objectiveDist - opts.stayNear) * 8 : 0);
      return { p, target: best?.target || null, skill: best?.skill || 'attack', score };
    });
    choices.sort((a, b) => a.score - b.score || a.p.cost - b.p.cost);
    return choices[0];
  }

  function B_isWithinHome(u, p) { return u.home ? dist(p, u.home) <= 4 : true; }

  function siegeObjective(u) {
    if (u.x >= 8) return { x: 11, y: 4 }; // 踏上城门后应继续向城内推进。
    return { x: 8, y: u.y < 3 ? 1 : 5 };
  }

  function enemyAct(s, u) {
    if (!alive(u) || s.status !== 'playing') return;
    const players = living(s).filter(p => p.side === 'player');
    if (!players.length) { finishAction(s, u); return; }
    if (s.kind === 'defense') {
      // 已占城的敌军不会离开。守军全部远离城池时，能进城就直接夺城。
      const city = { x: 11, y: 4 };
      if (dist(u, city) === 0) { finishAction(s, u); return; }
      if (!players.some(p => dist(p, city) <= 1) && reachable(s, u).has(key(city.x, city.y))) {
        Object.assign(u, city); log(s, u.name + '抢占了无人掩护的城池！', 'bad');
        finishAction(s, u); return;
      }
    }
    if (u.ai === 'boss') {
      // 张宝不出内城；危急自愈，平时优先焦热远程压制（不触发反击）
      if (u.hp < u.maxHp * .45 && u.mp >= SKILL_BOOK.heal.cost && u.lastHealRound !== s.round - 1) {
        const amount = Math.min(u.maxHp - u.hp, healAmount(u)); u.hp += amount; u.mp -= SKILL_BOOK.heal.cost; u.lastHealRound = s.round;
        log(s, u.name + '治愈 → 张宝 +' + amount, 'bad');
      } else {
        const fireTargets = u.mp >= SKILL_BOOK.fire.cost ? targets(s, u, 'fire') : [], meleeTargets = targets(s, u, 'attack');
        if (fireTargets.length) { const pick = fireTargets.sort((a, b) => a.hp - b.hp)[0]; u.mp -= SKILL_BOOK.fire.cost; combat(s, u, pick, 'fire'); }
        else if (meleeTargets.length) { const pick = meleeTargets.sort((a, b) => a.hp - b.hp)[0]; combat(s, u, pick, 'attack'); }
        else log(s, u.name + '驻守内城。');
      }
      finishAction(s, u); return;
    }
    if (u.ai === 'siegeBoss') {
      // 守城战敌方主将：危急自愈，能烧则烧，否则稳步向城门/城池推进
      if (u.hp < u.maxHp * .45 && u.mp >= SKILL_BOOK.heal.cost && u.lastHealRound !== s.round - 1) {
        const amount = Math.min(u.maxHp - u.hp, healAmount(u)); u.hp += amount; u.mp -= SKILL_BOOK.heal.cost; u.lastHealRound = s.round;
        log(s, u.name + '治愈 → 张宝 +' + amount, 'bad');
      } else {
        const fireTargets = u.mp >= SKILL_BOOK.fire.cost ? targets(s, u, 'fire') : [];
        if (fireTargets.length) { const pick = fireTargets.sort((a, b) => a.hp - b.hp)[0]; u.mp -= SKILL_BOOK.fire.cost; combat(s, u, pick, 'fire'); }
        else {
          const chosen = bestMove(s, u, siegeObjective(u));
          if (chosen) {
            if (chosen.p.cost > 0) { Object.assign(u, { x: chosen.p.x, y: chosen.p.y }); log(s, u.name + '督军推进至（' + (u.x + 1) + ',' + (u.y + 1) + '）。'); }
            if (chosen.target && alive(chosen.target)) { if (chosen.skill === 'fire') u.mp -= SKILL_BOOK.fire.cost; combat(s, u, chosen.target, chosen.skill); }
          }
        }
      }
      finishAction(s, u); return;
    }
    if (u.ai === 'gate' && u.home) {
      const homeOccupant = at(s, u.home.x, u.home.y);
      if (u.x !== u.home.x || u.y !== u.home.y) {
        const freeHome = !homeOccupant || homeOccupant.id === u.id;
        if (freeHome) {
          const back = [...reachable(s, u).values()].filter(p => dist(p, u.home) < dist(u, u.home)).sort((a, b) => dist(a, u.home) - dist(b, u.home) || a.cost - b.cost)[0];
          if (back) { Object.assign(u, { x: back.x, y: back.y }); log(s, u.name + '回守岗位（' + (u.x + 1) + ',' + (u.y + 1) + '）。'); }
        }
      }
      const here = targets(s, u, 'attack').sort((a, b) => a.hp - b.hp)[0];
      if (here) {
        const canThrust = u.mp >= SKILL_BOOK.thrust.cost && targets(s, u, 'thrust').some(t => t.id === here.id);
        if (canThrust) u.mp -= SKILL_BOOK.thrust.cost;
        combat(s, u, here, canThrust ? 'thrust' : 'attack');
      } else log(s, u.name + '固守原位。');
      finishAction(s, u); return;
    }
    if (u.ai === 'escort' && u.cartId) {
      const cart = s.units.find(t => t.id === u.cartId && alive(t)) || u.home || u;
      const chosen = bestMove(s, u, cart, { stayNear: 2, filter: p => dist(p, cart) <= 2 });
      if (chosen) {
        if (chosen.p.cost > 0) { Object.assign(u, { x: chosen.p.x, y: chosen.p.y }); log(s, u.name + '在粮车旁护卫。'); }
        if (chosen.target) combat(s, u, chosen.target, chosen.skill);
      }
      finishAction(s, u); return;
    }
    const siegeObj = u.ai === 'sieger' ? siegeObjective(u) : null;
    const targetObj = u.ai === 'flank' && s.escort ? { x: s.escort.x, y: s.escort.y } : (u.ai === 'archer' && u.home ? u.home : null);
    let chosen;
    if (u.ai === 'archer' && targetObj) {
      // 弩手守在岗位附近；救援弩兵不西渡桥，留在东岸掩护桥头
      const rawOpts = [...reachable(s, u).values()].filter(p => B_isWithinHome(u, p) && (s.kind !== 'rescue' || p.x >= 7));
      const opts = (rawOpts.length ? rawOpts : [...reachable(s, u).values()]).map(p => {
        const mock = { ...u, x: p.x, y: p.y }, ts = targets(s, mock, 'attack');
        ts.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
        const t = ts[0], score = t ? -100 + t.hp / t.maxHp * 10 + p.cost * .5 : 50 + dist(p, targetObj) * 5;
        return { p, target: t, skill: 'attack', score };
      }).sort((a, b) => a.score - b.score);
      chosen = opts[0];
    } else chosen = bestMove(s, u, targetObj || siegeObj || players[0]);
    if (chosen) {
      if (chosen.p.cost > 0) { Object.assign(u, { x: chosen.p.x, y: chosen.p.y }); log(s, u.name + '推进至（' + (u.x + 1) + ',' + (u.y + 1) + '）。'); }
      if (chosen.target && alive(chosen.target)) combat(s, u, chosen.target, chosen.skill);
    }
    finishAction(s, u);
  }

  function stepCart(s, cart, silent = false) {
    let budget = movePoints(cart);
    // 粮车按步兵地形消耗，不受动摇敏捷影响
    budget = JOBS.cart.move;
    let chosenIndex = -1;
    for (let i = 0; i < cart.path.length; i++) {
      const p = cart.path[i], other = at(s, p.x, p.y);
      budget -= moveCost(s, { job: 'infantry' }, p);
      if (budget < 0 || (other && other.side !== cart.side)) break;
      if (!other) chosenIndex = i;
    }
    if (chosenIndex >= 0) {
      Object.assign(cart, cart.path[chosenIndex]); cart.path.splice(0, chosenIndex + 1);
      if (!silent) log(s, cart.name + '前进至（' + (cart.x + 1) + ',' + (cart.y + 1) + '）。', 'bad');
    } else if (!silent) log(s, cart.name + '受阻原地等待。');
    if (cart.x <= 0) {
      if (!silent) { s.status = 'lost'; s.reason = cart.name + '驶离西侧出口！'; log(s, s.reason, 'event'); }
    }
  }

  function endTurn(s, emit) {
    const emitStep = () => { if (emit) emit(clone(s)); };
    s.phase = 'enemy';
    for (const u of living(s)) { if (u.side === 'player') { u.counter = false; u.stepBudget = 0; } else { u.acted = false; u.moved = false; u.guard = false; } }
    log(s, '第' + s.round + '回合 · 敌方相位（援军、敌军、粮车依次结算）', 'event'); emitStep();

    // 援军抵达（到场相位不移动、攻击或反击）
    if (s.reinforcement && !s.reinforcement.spawned && s.round >= s.reinforcement.plannedRound) {
      const freeTile = s.reinforcement.tiles.find(t => !at(s, t.x, t.y));
      if (freeTile) {
        s.reinforcement.spawned = true; s.reinforcement.spawnRound = s.round;
        s.reinforcement.actedFromRound = s.round + 1;
        s.units.push(makeUnit({ id: 'reinforce-1', name: '邺城轻骑援军', job: 'cavalry', side: 'enemy', x: freeTile.x, y: freeTile.y, str: 56, ldr: 44, int: 25, agi: 52, lv: 3, hp: 700, morale: 60, ai: 'normal', equipped: [] }));
        s.units[s.units.length - 1].noCounter = true;
        log(s, '邺城轻骑援军从（' + (freeTile.x + 1) + ',' + (freeTile.y + 1) + '）进场！到场相位不行动，第' + s.reinforcement.actedFromRound + '敌方相位起主动出手。', 'bad'); emitStep();
      } else {
        s.reinforcement.plannedRound = s.round + 1;
        s.reinforcement.actedFromRound = s.round + 2;
        log(s, '援军入口被占，邺城援军顺延至下一敌方相位。', 'event');
      }
    }

    for (const u of living(s).filter(x => x.side === 'enemy' && x.job !== 'cart')) {
      if (s.reinforcement && u.id === 'reinforce-1' && s.round < s.reinforcement.actedFromRound) continue;
      enemyAct(s, u);
      if (s.status !== 'playing') return;
      emitStep();
    }
    for (const cart of living(s).filter(u => u.job === 'cart')) {
      stepCart(s, cart); if (s.status !== 'playing') return; emitStep();
    }

    // 门格驻守结算（敌方相位末）
    if (s.kind === 'siege' && !s.flags.gate) {
      const holder = living(s).find(u => u.side === 'player' && isGate(u.x, u.y));
      if (holder) { s.flags.gate = true; log(s, holder.name + '驻守城门至敌方相位末，破门目标达成！', 'good'); emitStep(); }
    }
    // 守城战：城池格失守判定（敌方相位末，优先于坚守胜利）
    if (s.kind === 'defense') {
      const occupier = living(s).find(u => u.side === 'enemy' && u.x === 11 && u.y === 4);
      if (occupier) { s.status = 'lost'; s.reason = occupier.name + '冲入平原城池，城防告破！'; log(s, s.reason, 'event'); emitStep(); return; }
    }
    // 救援失护结算（在动摇清除前判定）
    if (s.escort) {
      const nearEnemy = living(s).some(u => u.side === 'enemy' && u.job !== 'cart' && !u.shaken && dist(u, s.escort) <= 1);
      const nearAlly = living(s).some(u => u.side === 'player' && dist(u, s.escort) <= 1);
      if (nearEnemy && !nearAlly) {
        s.escort.missStreak++; s.escort.everMissed = true;
        s.escort.rescueHint = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => ({ x: s.escort.x + dx, y: s.escort.y + dy })).filter(p => terrain(s, p) && Number.isFinite(moveCost(s, { job: 'infantry' }, p)));
        log(s, '警告：乡亲失去掩护（连续第' + s.escort.missStreak + '次，连续2次即败）！黄框为相邻救援格。', 'bad'); emitStep();
      } else {
        if (s.escort.missStreak > 0) log(s, '乡亲重新获得我军掩护，失护计数清零。', 'good');
        s.escort.missStreak = 0; s.escort.rescueHint = [];
      }
    }
    check(s);
    if (s.status !== 'playing') return;
    // 硬时限：先结完敌方相位及目标，再判超时；守城战撑过时限即胜
    if (s.round >= s.limit) {
      if (s.kind === 'defense') { s.status = 'won'; s.reason = '坚守' + s.limit + '回合，城池不失，邺城军粮尽退兵！'; log(s, s.reason, 'event'); return; }
      s.status = 'lost'; s.reason = '超过' + s.limit + '回合任务时限，行动失败。'; log(s, s.reason, 'event'); return;
    }

    s.round++; s.phase = 'player';
    for (const u of living(s)) {
      if (u.side === 'player') {
        u.acted = false; u.moved = false; u.guard = false; u.ironwall = false; u.shaken = false; u.stepBudget = 0;
        if ((u.courseLv?.strategy || 0) >= 1) { // 策略首课「沉着」：每我方相位开始回复技力
          const before = u.mp; u.mp = Math.min(u.maxMp, u.mp + 3);
          if (u.mp > before) log(s, u.name + '策略课程运转：技力回复 +' + (u.mp - before) + '。', 'good');
        }
      } else { u.counter = false; u.shaken = false; if (u.id === 'reinforce-1') u.noCounter = false; }
    }
    if (s.escort) s.escort.orderUsed = false;
    log(s, '第' + s.round + '回合 · 我军行动', 'event'); check(s);
  }

  function command(state, c, emit) {
    const s = clone(state); rule(s.status === 'playing' && s.phase === 'player', '本关已结束。');
    rule(['end', 'move', 'action', 'villager'].includes(c.type), '未知指令。');
    if (c.type === 'end') endTurn(s, emit);
    else if (c.type === 'villager') villagerOrder(s, c.mode);
    else perform(s, c);
    s.commands.push({ round: state.round, ...clone(c) }); return s;
  }

  function threat(s, onlyUnit) {
    const area = new Set();
    for (const u of living(s).filter(u => u.side === 'enemy' && u.job !== 'cart' && (!onlyUnit || onlyUnit === u.id))) {
      if (u.ai === 'boss') {
        const r = rangeBounds(s, u, u.mp >= 8 ? 'fire' : 'attack');
        for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) if (dist(u, { x, y }) <= r.max) area.add(key(x, y));
        continue;
      }
      if (u.ai === 'gate' && u.home && at(s, u.home.x, u.home.y)?.side === 'player') { /* 守军可能夺回 */ }
      for (const p of reachable(s, u).values()) {
        const mock = { ...u, x: p.x, y: p.y }, r = rangeBounds(s, mock, u.ai === 'siegeBoss' && u.mp >= SKILL_BOOK.fire.cost ? 'fire' : 'attack');
        for (let y = Math.max(0, p.y - r.max); y <= Math.min(s.height - 1, p.y + r.max); y++) for (let x = Math.max(0, p.x - r.max); x <= Math.min(s.width - 1, p.x + r.max); x++) {
          const d = Math.abs(x - p.x) + Math.abs(y - p.y); if (d >= r.min && d <= r.max) area.add(key(x, y));
        }
      }
    }
    return area;
  }

  root.HanH0Battle = {
    JOBS, SKILL_BOOK, ALLOWED, TERRAINS, FORMATIONS, createBattle, command, reachable, terrain, at, alive, living, dist, key,
    movePoints, moveCost, skills, skillDescription, volleyProfile, targets, rangeBounds, damage, preview, captureBlockers, threat, clone, levelFromExp, cartStopPreview, isGate,
  };
  if (typeof module !== 'undefined') module.exports = root.HanH0Battle;
})(globalThis);
