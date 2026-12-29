/* Original strategic prototype; all values and formulas belong to this project. */
(function (root) {
  'use strict';
  const H = root.Han || (typeof require === 'function' ? require('../engine.js') : null);
  const clone = x => JSON.parse(JSON.stringify(x));
  const clamp = (x, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
  const rule = (ok, message) => { if (!ok) throw new Error(message); };
  const DEPARTMENTS = { interior: '内政', military: '军事', personnel: '人事', diplomacy: '外交', scheme: '计谋' };
  const FORMATIONS = {
    fish: { name: '鱼鳞', attack: 1.12, incoming: 1.06, move: 0, desc: '攻击+12%，受到物理伤害+6%。' },
    arrow: { name: '锋矢', attack: 1.18, incoming: 1.15, move: 0, desc: '攻击+18%，受到物理伤害+15%。' },
    hook: { name: '钩行', attack: .96, incoming: .9, move: 0, desc: '攻击−4%，受到物理伤害−10%。' },
    crane: { name: '鹤翼', attack: 1.04, incoming: .96, move: 0, desc: '攻击+4%，受到物理伤害−4%。' },
    goose: { name: '雁行', attack: 1.1, incoming: 1.05, move: -1, desc: '攻击+10%，移动−1，受到物理伤害+5%。' },
    bow: { name: '箕形', attack: .94, incoming: .86, move: -1, desc: '攻击−6%，移动−1，受到物理伤害−14%。' },
    crescent: { name: '偃月', attack: 1.08, incoming: 1, move: 0, desc: '攻击+8%。' },
    balanced: { name: '衡轭', attack: 1, incoming: .94, move: 0, desc: '受到物理伤害−6%。' },
    snake: { name: '长蛇', attack: .94, incoming: 1, move: 1, desc: '移动+1，攻击−6%。' },
    fast: { name: '锥行', attack: .9, incoming: 1.1, move: 2, desc: '移动+2，攻击−10%，受到物理伤害+10%。' },
    square: { name: '方圆', attack: .88, incoming: .76, move: -1, desc: '受到物理伤害−24%，攻击−12%，移动−1。' },
    water: { name: '水阵', attack: 1, incoming: .96, move: 0, desc: '受到物理伤害−4%；水战移动特性待接入。' },
  };
  const ACTIONS = {
    farm: { name: '开垦', department: 'interior', gold: 150, desc: '提高农业，增加九月秋收。' },
    commerce: { name: '经商', department: 'interior', gold: 150, desc: '提高商业，增加每月税入。' },
    flood: { name: '治水', department: 'interior', gold: 120, desc: '提高水利；六月水利低于40会损粮。' },
    repair: { name: '筑城', department: 'interior', gold: 150, desc: '提高城防，增加攻城守军兵力。' },
    patrol: { name: '巡察', department: 'interior', gold: 80, desc: '提高治安和民心，名声+8。' },
    relief: { name: '赈济', department: 'interior', food: 300, desc: '民心+12、治安+5、名声+15。' },
    tax: { name: '征税', department: 'interior', desc: '金+500，民心−12、名声−10；每城每月一次。' },
    buy: { name: '买粮', department: 'interior', gold: 180, desc: '金180换粮600。' },
    sell: { name: '卖粮', department: 'interior', food: 600, desc: '粮600换金120。' },
    recruit: { name: '募兵', department: 'military', gold: 180, food: 120, desc: '兵员+800，训练按新旧兵数加权，民心−3。' },
    train: { name: '训练', department: 'military', food: 100, desc: '提高训练与士气。' },
    search: { name: '搜索', department: 'personnel', gold: 80, desc: '公开本城下一名在野人才。' },
    hire: { name: '登用', department: 'personnel', gold: 200, desc: '登用本城已发现人才：魅力≥60或名声≥200。' },
    reward: { name: '赏赐', department: 'personnel', gold: 100, desc: '本城一名武将忠诚+10。' },
    appoint: { name: '任免', department: 'personnel', desc: '任命执行者为太守或调整其担当。' },
    rank: { name: '授将军位', department: 'personnel', gold: 100, desc: '勇名达到100/250后晋位，带兵上限2500/3500。' },
    study: { name: '修行', department: 'military', gold: 120, desc: '学习新阵形，经验+20、勇名+10。' },
    transfer: { name: '输送', department: 'military', desc: '向相邻我方城输送执行武将、金粮兵员；运兵另耗粮。' },
    gift: { name: '赠礼', department: 'diplomacy', gold: 200, desc: '与目标势力关系+15。' },
    alliance: { name: '同盟', department: 'diplomacy', gold: 200, desc: '关系≥60后缔结六个月盟约，双方禁止交战与计谋。' },
    spy: { name: '侦察', department: 'scheme', gold: 80, desc: '显示相邻敌城守军、粮草和城防三个月。' },
    sabotage: { name: '破坏', department: 'scheme', gold: 150, desc: '满足公开智力门槛后，邻接敌城城防−12、粮−300。' },
    rumor: { name: '流言', department: 'scheme', gold: 120, desc: '满足公开智力门槛后，邻接敌城治安−10、士气−8。' },
    march: { name: '出征', department: 'military', desc: '编入1至3名本城未行动武将，进入12回合攻城战。' },
  };
  function city(id, name, faction, x, y, neighbors, troops = 2200) {
    return { id, name, faction, x, y, neighbors, gold: 1600, food: 4200, troops, training: 45, morale: 60,
      population: 18000, agriculture: 45, commerce: 42, flood: 50, defense: 40, order: 65, support: 65,
      governor: null, taxTick: -1, intelUntil: -1 };
  }
  function officer(id, name, faction, location, stats, formations, job = 'infantry', extra = {}) {
    const [str, ldr, int, cha] = stats;
    return { id, name, faction, city: location, str, ldr, int, cha, job, politics: Math.round((int + cha) / 2),
      loyalty: 85, bravery: 0, experience: 0, rank: 0, department: null, formations, formation: formations[0], acted: false, discovered: false, ...extra };
  }
  function capacity(o) { return [1600, 2500, 3500][o.rank]; }
  function maxOrders(s) { return Math.min(6, 3 + Math.floor(s.fame / 200)); }
  function date(s) { return s.year + '年' + s.month + '月'; }
  function write(s, message, kind = '') { s.log.push({ tick: s.tick, date: date(s), message, kind }); }
  function createGame() {
    const s = { version: 1, mode: 'sandbox', tick: 0, year: 184, month: 1, status: 'playing', fame: 120, orders: 3,
      objective: null, activeBattle: null, nextBattle: 1, settledBattles: [], warnings: [], commands: [], log: [],
      factions: [{ id: 'liu', name: '刘备军' }, { id: 'han', name: '汉军' }, { id: 'yellow', name: '黄巾军' }],
      relations: { han: { value: 45, allianceUntil: 0 }, yellow: { value: 5, allianceUntil: 0 } },
      cities: [city('zhuo', '涿郡', 'liu', 18, 16, ['beiping', 'pingyuan']), city('beiping', '北平', 'han', 49, 12, ['zhuo', 'ye']),
        city('pingyuan', '平原', 'yellow', 23, 43, ['zhuo', 'ye', 'puyang'], 1600), city('ye', '邺城', 'yellow', 53, 37, ['beiping', 'pingyuan', 'luoyang', 'puyang'], 2800),
        city('puyang', '濮阳', 'yellow', 40, 68, ['pingyuan', 'ye', 'chenliu'], 2200), city('luoyang', '洛阳', 'han', 80, 46, ['ye', 'chenliu', 'xuchang'], 3800),
        city('chenliu', '陈留', 'han', 67, 72, ['puyang', 'luoyang', 'xuchang'], 2600), city('xuchang', '许昌', 'han', 82, 91, ['luoyang', 'chenliu'], 2400)],
      officers: [officer('liu', '刘备', 'liu', 'zhuo', [62, 66, 64, 90], ['crane', 'square']),
        officer('guan', '关羽', 'liu', 'zhuo', [88, 84, 68, 76], ['fish', 'arrow', 'fast'], 'cavalry', { bravery: 100, rank: 1 }),
        officer('zhang', '张飞', 'liu', 'zhuo', [94, 73, 35, 48], ['arrow', 'snake'], 'cavalry'),
        officer('jian', '简雍', 'liu', 'zhuo', [35, 40, 76, 82], ['balanced', 'square'], 'archer'),
        officer('tian', '田豫', null, 'zhuo', [62, 73, 74, 65], ['hook', 'fish']),
        officer('cui', '崔琰', null, 'pingyuan', [28, 42, 81, 84], ['balanced', 'bow'], 'mage'),
        officer('zhangbao', '张宝', 'yellow', 'pingyuan', [58, 64, 74, 60], ['fish', 'square'], 'mage'),
        officer('zhangliang', '张梁', 'yellow', 'puyang', [68, 65, 48, 58], ['arrow', 'hook']),
        officer('zhangjiao', '张角', 'yellow', 'ye', [46, 78, 87, 85], ['crane', 'square'], 'mage'),
        officer('gongsun', '公孙瓒', 'han', 'beiping', [78, 76, 60, 70], ['fast', 'fish'], 'cavalry'),
        officer('huangfu', '皇甫嵩', 'han', 'luoyang', [70, 90, 80, 75], ['crane', 'balanced']),
        officer('cao', '曹操', 'han', 'chenliu', [74, 86, 88, 84], ['fish', 'square']),
        officer('xun', '荀彧', 'han', 'xuchang', [25, 48, 93, 89], ['balanced', 'bow'], 'mage')],
    };
    s.cities[0].troops = 5200; s.cities[0].governor = 'liu';
    write(s, '演义沙盘：经营涿郡，攻取黄巾三城。人物归属和数值均为试验配置。', 'event');
    write(s, '每月3条命令，每位武将只能执行一次；可先选择年度评定目标。', 'event');
    return s;
  }
  const getCity = (s, id) => s.cities.find(c => c.id === id);
  const getOfficer = (s, id) => s.officers.find(o => o.id === id);
  const friendly = s => s.cities.filter(c => c.faction === 'liu');
  const stationed = (s, c) => s.officers.filter(o => o.faction === 'liu' && o.city === c.id);
  const allied = (s, faction) => !!s.relations[faction] && s.relations[faction].allianceUntil > s.tick;
  function actor(s, c) {
    const o = getOfficer(s, c.officer), home = getCity(s, c.city);
    rule(home?.faction === 'liu', '请选择我方城池。');
    rule(o?.faction === 'liu' && o.city === home.id && !o.acted, '请选择本城本月尚未行动的武将。');
    rule(s.orders > 0, '本月命令已用完，请进入下月。');
    return [o, home];
  }
  function pay(home, gold = 0, food = 0) {
    rule(home.gold >= gold && home.food >= food, '资源不足：需要金' + gold + '、粮' + food + '。');
    home.gold -= gold; home.food -= food;
  }
  function amount(value, label, max = 999999) {
    rule(Number.isSafeInteger(value) && value >= 0 && value <= max, label + '必须是0至' + max + '的整数。'); return value;
  }
  function objectiveProgress(s) {
    if (!s.objective) return 0;
    const t = s.objective;
    return t.kind === 'grain' ? friendly(s).reduce((sum, c) => sum + c.food, 0) - t.baseline
      : t.kind === 'fame' ? s.fame - t.baseline : friendly(s).length - t.baseline;
  }
  function checkObjective(s) {
    if (s.objective && !s.objective.claimed && objectiveProgress(s) >= s.objective.target) {
      s.objective.claimed = true; s.fame += 50; write(s, '年度评定目标达成：名声+50（每年只领一次）。', 'good');
    }
    if (!friendly(s).length) { s.status = 'lost'; write(s, '根据地尽失，本局结束。', 'bad'); }
    else if (!s.cities.some(c => c.faction === 'yellow')) { s.status = 'won'; write(s, '黄巾三城已平定，战略试演完成。', 'good'); }
  }
  function setCouncil(s, c) {
    rule(!s.objective || s.objective.year !== s.year, '本年度已定评定目标。');
    rule(['grain', 'fame', 'conquest'].includes(c.goal), '未知评定目标。');
    const baseline = c.goal === 'grain' ? friendly(s).reduce((v, city) => v + city.food, 0) : c.goal === 'fame' ? s.fame : friendly(s).length;
    s.objective = { year: s.year, kind: c.goal, baseline, target: c.goal === 'grain' ? 1500 : c.goal === 'fame' ? 60 : 1, claimed: false };
    write(s, '年度评定：' + { grain: '净增军粮1500', fame: '提高名声60', conquest: '新增一座城池' }[c.goal], 'event');
  }
  function act(s, c) {
    rule(Object.hasOwn(ACTIONS, c.type), '未知战略指令。'); const def = ACTIONS[c.type];
    const [o, home] = actor(s, c), target = getCity(s, c.target), person = getOfficer(s, c.person);
    pay(home, def.gold, def.food);
    const bonus = o.department === def.department ? 2 : 0, gain = 4 + Math.floor(o.politics / 20) + bonus;
    if (['farm', 'commerce', 'flood', 'repair'].includes(c.type)) {
      const field = { farm: 'agriculture', commerce: 'commerce', flood: 'flood', repair: 'defense' }[c.type]; home[field] = clamp(home[field] + gain);
    } else if (c.type === 'patrol') { home.order = clamp(home.order + gain); home.support = clamp(home.support + 3); s.fame += 8; }
    else if (c.type === 'relief') { home.support = clamp(home.support + 12); home.order = clamp(home.order + 5); s.fame += 15; }
    else if (c.type === 'tax') { rule(home.taxTick !== s.tick, '本城本月已征税。'); home.taxTick = s.tick; home.gold += 500; home.support = clamp(home.support - 12); s.fame = Math.max(0, s.fame - 10); }
    else if (c.type === 'buy') home.food += 600;
    else if (c.type === 'sell') home.gold += 120;
    else if (c.type === 'recruit') {
      rule(home.troops <= 19200, '城池驻兵上限20000。');
      home.training = Math.floor(home.training * home.troops / (home.troops + 800)); home.troops += 800; home.support = clamp(home.support - 3);
    } else if (c.type === 'train') { home.training = clamp(home.training + 6 + Math.floor(o.ldr / 12) + bonus); home.morale = clamp(home.morale + 8); }
    else if (c.type === 'search') {
      const found = s.officers.find(p => !p.faction && p.city === home.id && !p.discovered); rule(found, '本城暂无尚未发现的人才。'); found.discovered = true;
      write(s, '访得在野人才：' + found.name + '。登用要求魅力≥60，或势力名声≥200。', 'good');
    } else if (c.type === 'hire') {
      rule(person && !person.faction && person.city === home.id && person.discovered, '请选择本城已发现的在野人才。');
      rule(o.cha >= 60 || s.fame >= 200, '登用要求执行者魅力≥60，或名声≥200。');
      person.faction = 'liu'; person.loyalty = 75; person.acted = true; write(s, person.name + '加入麾下，下月可执行命令。', 'good');
    } else if (c.type === 'reward') { rule(person?.faction === 'liu' && person.city === home.id, '只能赏赐本城我方武将。'); person.loyalty = clamp(person.loyalty + 10); }
    else if (c.type === 'appoint') {
      if (c.role === 'governor') home.governor = o.id;
      else { rule(Object.hasOwn(DEPARTMENTS, c.role), '请选择合法担当。'); o.department = c.role; }
    } else if (c.type === 'rank') {
      rule(o.rank < 2 && o.bravery >= [100, 250][o.rank], '晋位需要勇名100/250，当前不满足。'); o.rank++;
    } else if (c.type === 'study') {
      rule(FORMATIONS[c.formation] && !o.formations.includes(c.formation), '请选择尚未掌握的阵形。');
      o.formations.push(c.formation); o.experience += 20; o.bravery += 10;
    } else if (c.type === 'transfer') {
      rule(target?.faction === 'liu' && home.neighbors.includes(target.id), '只能输送到相邻我方城市。');
      const gold = amount(c.gold ?? 0, '金钱'), food = amount(c.food ?? 0, '粮草'), troops = amount(c.troops ?? 0, '兵员', 20000), transport = Math.ceil(troops / 20);
      rule(home.troops >= troops && target.troops + troops <= 20000, '兵员不足或目标驻兵超限。');
      rule(c.moveOfficer || gold + food + troops > 0, '请至少输送一种资源或移动执行武将。');
      pay(home, gold, food + transport); home.troops -= troops;
      const combined = target.troops + troops;
      if (combined) target.training = Math.floor((target.training * target.troops + home.training * troops) / combined);
      target.gold += gold; target.food += food; target.troops = combined;
      if (c.moveOfficer) { o.city = target.id; if (home.governor === o.id) home.governor = null; }
    } else if (['gift', 'alliance'].includes(c.type)) {
      const relation = s.relations[c.faction]; rule(relation && s.cities.some(city => city.faction === c.faction), '请选择仍存在的其他势力。');
      if (c.type === 'gift') relation.value = clamp(relation.value + 15);
      else { rule(relation.value >= 60, '关系达到60才能结盟。'); rule(!allied(s, c.faction), '盟约仍有效。'); relation.allianceUntil = s.tick + 6; }
    } else if (['spy', 'sabotage', 'rumor'].includes(c.type)) {
      rule(target && target.faction !== 'liu' && home.neighbors.includes(target.id), '请选择相邻敌方城市。');
      rule(!allied(s, target.faction), '盟约有效，不能对盟友使用计谋。');
      if (c.type === 'spy') target.intelUntil = s.tick + 3;
      else {
        const threshold = 50 + Math.floor(target.order / 5); rule(o.int + bonus >= threshold, '本计要求智力（含担当加成）≥' + threshold + '。');
        if (c.type === 'sabotage') { target.defense = clamp(target.defense - 12); target.food = Math.max(0, target.food - 300); }
        else { target.order = clamp(target.order - 10); target.morale = clamp(target.morale - 8); }
        s.relations[target.faction].value = clamp(s.relations[target.faction].value - 10);
      }
    } else if (c.type === 'march') launchBattle(s, c, home, o, target);
    o.acted = true; o.experience += 5; s.orders--;
    write(s, home.name + ' · ' + o.name + '执行' + def.name + (target ? ' → ' + target.name : '') + '。', 'good');
  }
  function launchBattle(s, c, home, commander, target) {
    rule(target && target.faction !== 'liu' && home.neighbors.includes(target.id), '只能出征相邻敌城。');
    rule(!allied(s, target.faction), '盟约期间不可出征。');
    rule(Array.isArray(c.detachments) && c.detachments.length >= 1 && c.detachments.length <= 3, '出征须编入1至3队。');
    const used = new Set(); let total = 0;
    const detachments = c.detachments.map(d => {
      const p = getOfficer(s, d.officer), troops = amount(d.troops, '各队兵力', 3500);
      rule(p?.faction === 'liu' && p.city === home.id && !p.acted && !used.has(p.id), '出征武将须来自本城、未行动且不重复。');
      rule(troops >= 500 && troops <= capacity(p), p.name + '带兵范围500至' + capacity(p) + '。');
      rule(p.formations.includes(d.formation), p.name + '尚未掌握此阵形。');
      used.add(p.id); total += troops; return { officer: p.id, troops, formation: d.formation };
    });
    rule(used.has(commander.id), '执行出征的武将必须编入部队。');
    rule(home.troops >= total, '城池兵员不足。'); pay(home, 0, Math.ceil(total / 5)); home.troops -= total;
    for (const d of detachments) { getOfficer(s, d.officer).acted = true; if (home.governor === d.officer) home.governor = null; }
    const ticket = { id: 'siege-' + s.nextBattle++, from: home.id, to: target.id, commander: commander.id, detachments,
      defenders: target.troops, defense: target.defense, training: target.training, morale: target.morale };
    ticket.tactical = createTactical(s, ticket); s.activeBattle = ticket;
  }
  function createTactical(s, ticket) {
    const b = H.createBattle(1); Object.assign(b, { mission: 3, commander: ticket.commander, campaign: ticket.id, round: 1, commands: [], log: [], objects: [], units: [], status: 'playing', width: 14, height: 10 });
    b.map = Array.from({ length: 10 }, () => Array(14).fill('plain'));
    for (let y = 3; y <= 5; y++) b.map[y][6] = 'forest';
    b.map[4][10] = 'city'; b.map[3][9] = 'high'; b.map[6][9] = 'high';
    const home = getCity(s, ticket.from);
    const make = (id, name, job, side, x, y, stats, hp, formation = 'balanced', morale = 60) => ({ id, name, job, side, x, y, ...stats,
      lv: 4, hp, maxHp: hp, mp: 48, maxMp: 48, morale, formation, formationStats: clone(FORMATIONS[formation]), moved: false, acted: false, counter: false });
    ticket.detachments.forEach((d, i) => {
      const o = getOfficer(s, d.officer), hp = Math.round(d.troops * (.6 + home.training / 200));
      b.units.push(make(o.id, o.name, o.job, 'player', 2, 3 + i * 2, { str: o.str, ldr: o.ldr, int: o.int, agi: o.job === 'cavalry' ? 65 : 55 }, hp, d.formation, home.morale));
    });
    const totalHp = Math.max(600, Math.round(ticket.defenders * (.6 + ticket.training / 200) * (1 + ticket.defense / 200)));
    const enemy = s.officers.find(o => o.faction === getCity(s, ticket.to).faction && o.city === ticket.to);
    b.units.push(make('boss', enemy?.name || '守将', enemy?.job || 'infantry', 'enemy', 10, 4,
      { str: enemy?.str || 60, ldr: enemy?.ldr || 60, int: enemy?.int || 50, agi: 45 }, Math.round(totalHp * .6), enemy?.formations[0] || 'balanced', ticket.morale));
    b.units.push(make('siege-guard', '城门守军', 'infantry', 'enemy', 8, 5, { str: 52, ldr: 54, int: 35, agi: 45 }, Math.round(totalHp * .4), 'hook', ticket.morale));
    b.units.forEach(u => { if (u.side === 'enemy') u.ai = u.id === 'boss' ? 'boss' : 'protect'; });
    b.log.push({ round: 1, phase: 'player', message: '击破守将即可破城；主将撤退或超过12回合失败。阵形影响物理攻防与移动。', kind: 'event' });
    return b;
  }
  function settleBattle(s) {
    const b = s.activeBattle; rule(b && b.tactical.status !== 'playing', '战斗尚未结束。');
    rule(!s.settledBattles.includes(b.id), '战斗已经结算。');
    const won = b.tactical.status === 'won', home = getCity(s, b.from), target = getCity(s, b.to), previousFaction = target.faction;
    const engaged = b.tactical.units.some(u => u.hp < u.maxHp) || b.tactical.commands.some(c => c.type === 'action' && ['damage', 'spell', 'charge'].includes(H.SKILLS[c.skill || 'attack']?.type));
    let survivors = 0;
    for (const d of b.detachments) {
      const o = getOfficer(s, d.officer), u = b.tactical.units.find(u => u.id === o.id);
      const returned = Math.round(d.troops * Math.max(.3, u.hp / u.maxHp)); survivors += returned;
      o.experience += won ? 60 : engaged ? 30 : 0; o.bravery += won ? 40 : engaged ? 10 : 0; o.city = won ? target.id : home.id; o.formation = d.formation;
    }
    if (won) {
      target.faction = 'liu'; target.troops = survivors; target.training = home.training; target.morale = 60; target.governor = b.commander;
      target.defense = clamp(target.defense - 10); target.support = clamp(target.support - 5); s.fame += 40;
      for (const enemy of s.officers.filter(o => o.faction === previousFaction && o.city === target.id)) {
        const retreat = s.cities.find(c => c.faction === previousFaction);
        if (retreat) enemy.city = retreat.id; else { enemy.faction = null; enemy.discovered = true; }
      }
    } else { home.troops = Math.min(20000, home.troops + survivors); s.fame = Math.max(0, s.fame - 5); }
    s.settledBattles.push(b.id); s.activeBattle = null;
    write(s, (won ? '攻取' : '撤离') + target.name + '，归队兵员' + survivors + '。伤员已含在最低30%归队中，武将不永久死亡。', won ? 'good' : 'bad');
  }
  function monthEnd(s) {
    for (const warning of s.warnings) {
      const c = getCity(s, warning.target), source = getCity(s, warning.from);
      if (c.faction !== 'liu' || source.faction !== warning.faction || allied(s, warning.faction)) continue;
      const defense = c.troops * (1 + c.training / 100 + c.defense / 200);
      if (defense >= warning.power) { c.troops = Math.max(0, c.troops - 300); s.fame += 10; write(s, c.name + '守住来袭，兵员−300、名声+10。', 'good'); }
      else {
        c.faction = warning.faction; c.governor = null; c.troops = 800;
        const refuge = friendly(s)[0];
        for (const o of stationed(s, c)) { if (refuge) o.city = refuge.id; }
        write(s, c.name + '失守，武将撤往剩余根据地。', 'bad');
      }
    }
    for (const c of s.cities) {
      if (c.faction !== 'liu') { c.troops = Math.min(6000, c.troops + 120); c.training = clamp(c.training + 2, 0, 80); continue; }
      const governor = getOfficer(s, c.governor), bonus = governor?.faction === 'liu' && governor.city === c.id ? 1 + governor.politics / 300 : 1;
      const income = Math.round(c.commerce * 4 * (0.6 + c.order / 150) * bonus), consumption = Math.ceil(c.troops / 20);
      c.gold += income; if (s.month === 9) c.food += Math.round(c.agriculture * 40 * bonus);
      const shortage = c.food < consumption; c.food = Math.max(0, c.food - consumption);
      if (shortage) { c.morale = clamp(c.morale - 15); c.support = clamp(c.support - 5); write(s, c.name + '缺粮：士气−15、民心−5。', 'bad'); }
      if (s.month === 6 && c.flood < 40) { const loss = Math.floor(c.food * .15); c.food -= loss; write(s, c.name + '汛期水利不足，损粮' + loss + '。', 'bad'); }
      write(s, c.name + '月结：税入+' + income + '，军粮消耗' + consumption + (s.month === 9 ? '，秋收已入仓' : '') + '。');
      c.order = clamp(c.order - 1);
    }
    s.tick++; s.month++; if (s.month > 12) { s.month = 1; s.year++; s.objective = null; }
    for (const o of s.officers) if (o.faction === 'liu') { o.acted = false; o.loyalty = clamp(o.loyalty - (s.month % 3 === 0 ? 1 : 0)); }
    s.orders = maxOrders(s); s.warnings = [];
    if (s.tick % 3 === 0) {
      const committed = new Set();
      for (const c of friendly(s)) {
        const threat = c.neighbors.map(id => getCity(s, id)).find(n => n.faction === 'yellow' && !allied(s, n.faction) && !committed.has(n.id));
        if (threat) { committed.add(threat.id); s.warnings.push({ from: threat.id, target: c.id, faction: threat.faction, power: Math.round(threat.troops * 1.1) }); }
      }
    }
    for (const w of s.warnings) write(s, '军情预告：' + getCity(s, w.from).name + '将于本月末攻打' + getCity(s, w.target).name + '，来袭战力' + w.power + '。可增兵、训练或结盟应对。', 'bad');
    write(s, date(s) + '，可执行' + s.orders + '条命令。', 'event');
  }
  function command(state, c) {
    const s = clone(state); rule(s.status === 'playing', '本局已经结束，请回退或重开。');
    if (s.activeBattle) {
      if (c.type === 'battle') s.activeBattle.tactical = H.command(s.activeBattle.tactical, c.command);
      else if (c.type === 'settle') settleBattle(s);
      else if (c.type === 'retreat') { s.activeBattle.tactical.status = 'lost'; s.activeBattle.tactical.reason = '主动撤军。'; settleBattle(s); }
      else throw new Error('请先完成战斗或撤军，再处理战略命令。');
    } else if (c.type === 'council') setCouncil(s, c);
    else if (c.type === 'month') monthEnd(s);
    else act(s, c);
    checkObjective(s); s.commands.push(clone(c)); return s;
  }
  function preview(s, c) {
    try {
      const n = command(s, c), before = getCity(s, c.city), after = getCity(n, c.city);
      const changes = before ? ['gold', 'food', 'troops', 'agriculture', 'commerce', 'flood', 'defense', 'order', 'support', 'training', 'morale'].filter(k => before[k] !== after[k]).map(k => ({ field: k, before: before[k], after: after[k] })) : [];
      const targetBefore = getCity(s, c.target), targetAfter = getCity(n, c.target);
      const targetChanges = targetBefore ? ['gold', 'food', 'troops', 'defense', 'order', 'morale', 'training'].filter(k => targetBefore[k] !== targetAfter[k]).map(k => ({ field: k, before: targetBefore[k], after: targetAfter[k] })) : [];
      return { ok: true, changes, targetChanges, fame: n.fame - s.fame, message: n.log.slice(s.log.length).map(l => l.message).join(' '), orders: n.orders };
    } catch (e) { return { ok: false, message: e.message }; }
  }
  root.HanCampaign = { ACTIONS, DEPARTMENTS, FORMATIONS, createGame, command, preview, getCity, getOfficer, stationed, friendly, allied, capacity, maxOrders, objectiveProgress, clone };
  if (typeof module !== 'undefined') module.exports = root.HanCampaign;
})(globalThis);
