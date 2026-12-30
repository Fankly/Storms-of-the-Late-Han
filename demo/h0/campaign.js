/* H0 三城融合切片统一战略引擎：统一月令、钱粮、学堂、持久成长、战果一次写回与平原反攻。
 * 浏览器与 Node 共用，纯函数不可变更新。 */
(function (root) {
  'use strict';
  const B = root.HanH0Battle || (typeof require === 'function' ? require('./battle.js') : null);
  const clone = x => JSON.parse(JSON.stringify(x));
  const clamp = (x, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
  const rule = (ok, message) => { if (!ok) throw new Error(message); };

  const DEPARTMENTS = { interior: '内政', military: '军事', personnel: '人事' };
  const FORMATIONS = B.FORMATIONS;
  const ACTIONS = {
    farm: { name: '开垦', department: 'interior', gold: 150, desc: '农业+增益，九月秋收增产。' },
    commerce: { name: '经商', department: 'interior', gold: 150, desc: '商业+增益，提高每月税入。' },
    repair: { name: '筑城', department: 'interior', gold: 150, desc: '城防+增益，提高守备战力。' },
    patrol: { name: '巡察', department: 'interior', gold: 80, desc: '治安+增益、民心+3、名声+8（影响当月税入）。' },
    tax: { name: '征税', department: 'interior', desc: '金+500，民心−12、名声−10；每城每月一次。' },
    buy: { name: '买粮', department: 'interior', gold: 180, desc: '金180换粮600。' },
    sell: { name: '卖粮', department: 'interior', food: 600, desc: '粮600换金120。' },
    recruit: { name: '募兵', department: 'military', gold: 180, food: 120, desc: '兵员+800，训练按新旧兵数加权稀释，民心−3。' },
    train: { name: '训练', department: 'military', food: 100, desc: '训练+6+⌊统率/12⌋（军事担当再+2），士气+8，耗粮100。' },
    transfer: { name: '输送', department: 'military', desc: '向相邻我方城输送金、粮、兵员；运兵另耗粮⌈兵/20⌉，可携执行武将同迁。' },
    learnFormation: { name: '学阵', department: 'military', gold: 120, desc: '学习鱼鳞/方圆/锥行中尚未掌握的阵形。' },
    search: { name: '搜索', department: 'personnel', gold: 80, desc: '搜索本城在野人才（涿郡可发现田豫；崔琰走救援或追访）。' },
    hire: { name: '登用', department: 'personnel', gold: 200, desc: '登用本城已发现人才：执行者魅力≥60或名声≥200。' },
    appoint: { name: '任免', department: 'personnel', desc: '任命自己为本城太守，或调整担当（担当本职效果+2）。' },
    rank: { name: '授将军位', department: 'personnel', gold: 100, desc: '勇名达100/250后晋位，带兵上限2500/3500。' },
  };
  const COURSES = {
    short: { name: '短兵', eligible: job => job === 'infantry', req: '仅材官可报短兵', first: '学会「铁壁」（自动装入空主动槽）', desc: '限材官。首课（跨过Lv1）学「铁壁」；Lv3突刺修习二选一。' },
    riding: { name: '骑术', eligible: job => job === 'cavalry' || job === 'tuji', req: '仅轻骑/突骑可报骑术', first: '疾驰后可再移动1格', desc: '限轻骑/突骑。首课疾驰后可再移动1格；Lv3疾驰修习二选一。' },
    archery: { name: '射术', eligible: job => job === 'archer', req: '仅弩兵可报射术', first: '连射每段伤害70%→80%', desc: '限弩兵（简雍可学）。首课连射每段70%→80%；Lv3修习①三连射（每段60%）或②物理射程+1。' },
    strategy: { name: '策略', eligible: job => job === 'mage', req: '仅方士可报策略', first: '每我方相位开始技力回复+3', desc: '限方士（崔琰可学）。首课每我方相位开始回复技力+3；Lv3修习①焦热+25%或②治愈+40%。' },
  };
  const PROMO = { from: 'cavalry', to: 'tuji', item: 'armor', itemName: '马铠', meritLv: 15, courseKey: 'riding', courseLv: 3, schoolLv: 10 };

  function city(id, name, faction, x, y, neighbors, troops) {
    return { id, name, faction, x, y, neighbors, gold: 1600, food: 4200, troops, training: 45, morale: 60,
      population: 18000, agriculture: 45, commerce: 42, flood: 50, defense: 40, order: 65, support: 65,
      governor: null, taxTick: -1, intelUntil: 99 };
  }
  function makeOfficer(id, name, faction, location, stats, job, formations, extra = {}) {
    const [str, ldr, int, cha] = stats, agi = extra.agi ?? (job === 'cavalry' ? 65 : 55);
    const j = B.JOBS[job];
    return {
      id, name, faction, city: location, str, ldr, int, cha, agi, politics: Math.round((int + cha) / 2), job,
      skills: [...j.skills], equipped: [...j.skills].slice(0, 3),
      courses: { short: { exp: 0, level: 0 }, riding: { exp: 0, level: 0 }, archery: { exp: 0, level: 0 }, strategy: { exp: 0, level: 0 } }, courseMods: { short: null, riding: null, archery: null, strategy: null },
      formations: [...formations], formation: formations[0], acted: false, loyalty: 85, bravery: 0, experience: 220,
      rank: 0, department: null, attrAcc: { str: 0, ldr: 0, int: 0, agi: 0 }, tend: { str: 0, ldr: 0, int: 0, agi: 0 },
      vouchers: {}, discovered: false, craft: 20, ...extra,
    };
  }
  function createGame(preset = 'standard') {
    const s = {
      version: 1, mode: 'h0', preset, tick: 0, year: 184, month: 1, status: 'playing', cleared: false, clearedDate: '',
      fame: 120, orders: 3, activeBattle: null, nextBattle: 1, settledBattles: [], claimedEvents: [],
      side: { closed: false, chosen: null, rescueDone: false, grainDone: false, cuiVisitFrom: null },
      grainDelayReady: false, items: { armor: 0 }, occupationSeq: 0, pingyuanGuard: null, pendingMonth: null,
      warnings: [], log: [], commands: [],
      cities: [
        city('zhuo', '涿郡', 'liu', 14, 46, ['pingyuan'], 5200),
        city('pingyuan', '平原', 'yellow', 52, 46, ['zhuo', 'ye'], 1600),
        city('ye', '邺城', 'yellow', 84, 24, ['pingyuan'], 2800),
      ],
      officers: [
        makeOfficer('liu', '刘备', 'liu', 'zhuo', [62, 66, 64, 90], 'infantry', ['square', 'fish']),
        makeOfficer('guan', '关羽', 'liu', 'zhuo', [88, 84, 68, 76], 'cavalry', ['fish', 'fast'], { bravery: 100, rank: 1 }),
        makeOfficer('zhang', '张飞', 'liu', 'zhuo', [94, 73, 35, 48], 'cavalry', ['fish', 'square']),
        makeOfficer('jian', '简雍', 'liu', 'zhuo', [35, 40, 76, 82], 'archer', ['square', 'fast']),
        makeOfficer('tian', '田豫', null, 'zhuo', [62, 73, 74, 65], 'infantry', ['fish', 'square']),
        makeOfficer('cui', '崔琰', null, 'zhuo', [28, 42, 81, 84], 'mage', ['square', 'fast'], { special: 'cui' }),
        makeOfficer('zhangbao', '张宝', 'yellow', 'pingyuan', [58, 64, 74, 60], 'mage', ['fish', 'square'], { agi: 45 }),
      ],
    };
    getCity(s, 'zhuo').governor = 'liu';
    getCity(s, 'pingyuan').governor = 'zhangbao';
    write(s, 'H0 融合切片：184年正月起兵涿郡。目标：攻取平原并守住次月末邺城反攻。', 'event');
    write(s, '本月3令。正月可直攻，也可上课、训练、访才；二月「乡里救援」与「断敌粮道」同时开放，只能赶一项。', 'event');

    if (preset === 'feb-prep') {
      commandInPlace(s, { type: 'study', city: 'zhuo', course: 'short', students: ['liu'] });
      commandInPlace(s, { type: 'study', city: 'zhuo', course: 'riding', students: ['guan'] });
      commandInPlace(s, { type: 'train', city: 'zhuo', officer: 'zhang' });
      monthEnd(s);
      s.preset = preset;
      write(s, '【临战对照档】已完成正月短兵/骑术与训练，现为二月，两项支线开放，刘备已会铁壁。', 'event');
    } else if (preset === 'promote-course') {
      for (const id of ['guan', 'zhang']) {
        const o = getOfficer(s, id); o.experience = 1620;
        o.courses.riding = { exp: 330, level: 3 };
      }
      s.preset = preset;
      write(s, '【学堂转职档】关羽、张飞已达 Lv10 且骑术 Lv3（未选修习），可在武将栏点「转职」免费转入突骑。', 'event');
    } else if (preset === 'promote-merit') {
      for (const id of ['guan', 'zhang']) getOfficer(s, id).experience = 3220;
      s.items.armor = 2;
      s.preset = preset;
      write(s, '【战功转职档】关羽、张飞已达 Lv15，库存马铠×2，可在武将栏点「转职」走战功路径转突骑。', 'event');
    }
    return s;
  }

  const getCity = (s, id) => s.cities.find(c => c.id === id);
  const getOfficer = (s, id) => s.officers.find(o => o.id === id);
  const friendly = s => s.cities.filter(c => c.faction === 'liu');
  const stationed = (s, c) => s.officers.filter(o => o.faction === 'liu' && o.city === c.id);
  const capacity = o => [1600, 2500, 3500][o.rank];
  const maxOrders = s => Math.min(6, 3 + Math.floor(s.fame / 200));
  const date = s => s.year + '年' + s.month + '月';
  function write(s, message, kind = '') { s.log.push({ tick: s.tick, date: date(s), message, kind }); }
  const cumExp = lv => 10 * (lv - 1) * (lv + 8);
  function levelOf(exp) { let lv = 1; while (lv < 50 && cumExp(lv + 1) <= exp) lv++; return lv; }

  function courseLevel(exp) { return exp >= 300 ? 3 : exp >= 100 ? 2 : exp > 0 ? 1 : 0; }
  function coursePreview(o, courseKey) {
    const def = COURSES[courseKey];
    if (!def) return { ok: false, message: '未知课程' };
    if (!def.eligible(o.job)) return { ok: false, message: def.req || '职业不符' };
    const st = o.courses[courseKey] || (o.courses[courseKey] = { exp: 0, level: 0 });
    if (st.level >= 3) return { ok: false, message: '已达 Lv3 上限' };
    const fee = st.exp === 0 ? 150 : 200, nextExp = st.exp + 110, nextLevel = courseLevel(nextExp);
    const gain = st.exp === 0 ? def.first : nextLevel >= 3 ? '升至 Lv3：解锁修习二选一' : '熟练 +110（距 Lv3 还差 ' + (300 - nextExp) + '，本次无新招）';
    return { ok: true, fee, nextExp, nextLevel, gain };
  }

  function grantExp(s, o, amount, out) {
    if (amount <= 0) return;
    const before = levelOf(o.experience); o.experience += amount;
    let after = before;
    while (after < 50 && cumExp(after + 1) <= o.experience) {
      after++;
      if (after % 2 === 0) allocatePoint(s, o);
    }
    if (after > before) { o.lvChanged = true; out?.push(o.name + '升至 Lv' + after); }
  }
  function allocatePoint(s, o) {
    const jw = B.JOBS[o.job].weights, ts = o.tend.str + o.tend.ldr + o.tend.int + o.tend.agi;
    const tw = ts > 0 ? { str: o.tend.str / ts, ldr: o.tend.ldr / ts, int: o.tend.int / ts, agi: o.tend.agi / ts } : jw;
    const w = {};
    let sum = 0;
    for (const k of ['str', 'ldr', 'int', 'agi']) { w[k] = o[k] < 100 ? jw[k] * .7 + tw[k] * .3 : 0; sum += w[k]; }
    if (sum <= 0) return;
    let bestKey = null, bestVal = -Infinity;
    for (const k of ['str', 'ldr', 'int', 'agi']) {
      if (o[k] >= 100) continue;
      o.attrAcc[k] += (w[k] / sum);
      if (o.attrAcc[k] > bestVal + 1e-9) { bestVal = o.attrAcc[k]; bestKey = k; }
    }
    if (bestKey) { o[bestKey] = Math.min(100, o[bestKey] + 1); o.attrAcc[bestKey] -= 1; }
  }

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
  function closeSideWindow(s, reason, chosen = null) {
    if (s.side.closed) return;
    s.side.closed = true; s.side.chosen = chosen;
    if (s.side.cuiVisitFrom === null) s.side.cuiVisitFrom = s.tick + 1;
    write(s, '支线状态变更：' + reason + '。「乡里救援」与「断敌粮道」不再开放' + (chosen ? '（已选择' + (chosen === 'rescue' ? '救援' : '截粮') + '）' : '') + '。', 'event');
  }
  function sideWindowOpen(s) {
    return !s.side.closed && s.tick === 1 && s.month === 2 && getCity(s, 'zhuo').faction === 'liu' && getCity(s, 'pingyuan').faction === 'yellow' && getCity(s, 'ye').faction === 'yellow';
  }
  function canVisitCui(s) {
    const cui = getOfficer(s, 'cui');
    return !cui.faction && s.side.cuiVisitFrom !== null && s.tick >= s.side.cuiVisitFrom && getCity(s, 'zhuo').faction === 'liu';
  }

  function act(s, c) {
    rule(Object.hasOwn(ACTIONS, c.type), '未知战略指令。'); const def = ACTIONS[c.type];
    const [o, home] = actor(s, c), target = getCity(s, c.target), person = getOfficer(s, c.person);
    pay(home, def.gold, def.food);
    const bonus = o.department === def.department ? 2 : 0, gain = 4 + Math.floor(o.politics / 20) + bonus;
    if (['farm', 'commerce', 'repair'].includes(c.type)) {
      const field = { farm: 'agriculture', commerce: 'commerce', repair: 'defense' }[c.type]; home[field] = clamp(home[field] + gain);
    } else if (c.type === 'patrol') { home.order = clamp(home.order + gain); home.support = clamp(home.support + 3); s.fame += 8; }
    else if (c.type === 'tax') { rule(home.taxTick !== s.tick, '本城本月已征税。'); home.taxTick = s.tick; home.gold += 500; home.support = clamp(home.support - 12); s.fame = Math.max(0, s.fame - 10); }
    else if (c.type === 'buy') home.food += 600;
    else if (c.type === 'sell') home.gold += 120;
    else if (c.type === 'recruit') {
      rule(home.troops <= 19200, '城池驻兵上限20000。');
      home.training = Math.floor(home.training * home.troops / (home.troops + 800)); home.troops += 800; home.support = clamp(home.support - 3);
    } else if (c.type === 'train') { home.training = clamp(home.training + 6 + Math.floor(o.ldr / 12) + bonus); home.morale = clamp(home.morale + 8); }
    else if (c.type === 'search') {
      const found = s.officers.find(p => !p.faction && !p.special && p.city === home.id && !p.discovered);
      rule(found, '本城暂无尚未发现的人才（崔琰需通过救援或追访结识）。'); found.discovered = true;
      write(s, '访得在野人才：' + found.name + '。登用要求执行者魅力≥60，或势力名声≥200。', 'good');
    } else if (c.type === 'hire') {
      rule(person && !person.faction && !person.special && person.city === home.id && person.discovered, '请选择本城已发现的在野人才（崔琰请用「追访」）。');
      rule(o.cha >= 60 || s.fame >= 200, '登用要求执行者魅力≥60，或名声≥200。');
      person.faction = 'liu'; person.loyalty = 75; person.acted = true;
      write(s, person.name + '加入麾下（Lv' + levelOf(person.experience) + '），下月可行动。', 'good');
    } else if (c.type === 'appoint') {
      if (c.role === 'governor') { home.governor = o.id; write(s, o.name + '接任' + home.name + '太守。', 'event'); }
      else { rule(Object.hasOwn(DEPARTMENTS, c.role) || c.role === '', '请选择合法担当。'); o.department = c.role || null; }
    } else if (c.type === 'rank') {
      rule(o.rank < 2 && o.bravery >= [100, 250][o.rank], '晋位需要勇名100/250，当前不满足。'); o.rank++;
    } else if (c.type === 'learnFormation') {
      rule(FORMATIONS[c.formation] && !o.formations.includes(c.formation), '请选择尚未掌握的阵形（鱼鳞/方圆/锥行）。');
      o.formations.push(c.formation); o.formation = c.formation;
    } else if (c.type === 'transfer') {
      rule(target?.faction === 'liu' && home.neighbors.includes(target.id) && target.id !== home.id, '只能输送到相邻的我方城市。');
      const gold = amount(c.gold ?? 0, '金钱'), food = amount(c.food ?? 0, '粮草'), troops = amount(c.troops ?? 0, '兵员', 20000), transport = Math.ceil(troops / 20);
      rule(home.troops >= troops && target.troops + troops <= 20000, '兵员不足或目标驻兵超限。');
      rule(c.moveOfficer || gold + food + troops > 0, '请至少输送一种资源或移动执行武将。');
      pay(home, gold, food + transport); home.troops -= troops;
      const combined = target.troops + troops;
      if (combined) target.training = Math.floor((target.training * target.troops + home.training * troops) / combined);
      target.gold += gold; target.food += food; target.troops = combined;
      if (c.moveOfficer) { o.city = target.id; if (home.governor === o.id) home.governor = null; }
      write(s, home.name + '向' + target.name + '输送：金' + gold + '、粮' + food + '、兵' + troops + '（运费粮' + transport + '）' + (c.moveOfficer ? '，' + o.name + '随行' : '') + '。', 'good');
    }
    o.acted = true; s.orders--;
    if (c.type !== 'transfer') write(s, home.name + ' · ' + o.name + '执行' + def.name + '。', 'good');
  }

  function study(s, c) {
    const home = getCity(s, c.city);
    rule(home?.faction === 'liu', '学堂须在我方城池授课。');
    rule(s.orders >= 1, '本月命令不足（上课需1令）。');
    const course = COURSES[c.course]; rule(course, 'H0仅开放短兵、骑术课程。');
    rule(Array.isArray(c.students) && c.students.length >= 1 && c.students.length <= 2, '一门课须选1至2名同城学生。');
    rule(new Set(c.students).size === c.students.length, '学生不能重复。');
    const list = c.students.map(id => getOfficer(s, id));
    let gold = 0;
    for (const o of list) {
      rule(o && o.faction === 'liu' && o.city === home.id && !o.acted, '学生须为本城未行动武将（有人本月已行动，整批不扣费）。');
      rule(course.eligible(o.job), o.name + '职业不符：' + course.desc);
      const st = o.courses[c.course] || (o.courses[c.course] = { exp: 0, level: 0 });
      rule(st.level < 3, o.name + '的' + course.name + '已达Lv3上限。');
      gold += st.exp === 0 ? 150 : 200;
    }
    pay(home, gold, 0); s.orders--;
    const names = [];
    for (const o of list) {
      const st = o.courses[c.course];
      st.exp += 110; st.level = courseLevel(st.exp);
      o.acted = true;
      if (c.course === 'short' && !o.skills.includes('ironwall')) {
        o.skills.push('ironwall');
        if (o.equipped.length < 3) o.equipped.push('ironwall');
      }
      names.push(o.name + '→' + course.name + 'Lv' + st.level + '（' + st.exp + '）');
    }
    write(s, home.name + '学堂授课' + course.name + '（' + list.length + '人共1令，学费' + gold + '金）：' + names.join('、') + '。', 'good');
  }

  function equip(s, c) {
    const o = getOfficer(s, c.officer);
    rule(o?.faction === 'liu', '只能调整我方武将装配。');
    if (c.equipped) {
      rule(Array.isArray(c.equipped) && c.equipped.length <= 3, '主动技能最多装备3个。');
      rule(new Set(c.equipped).size === c.equipped.length, '技能不能重复装备。');
      for (const id of c.equipped) {
        rule(o.skills.includes(id) && B.ALLOWED[o.job]?.includes(id) && B.SKILL_BOOK[id], o.name + '的当前职业不可装备技能「' + (B.SKILL_BOOK[id]?.name || id) + '」。');
      }
      o.equipped = [...c.equipped];
    }
    if (c.formation) { rule(o.formations.includes(c.formation), '尚未掌握该阵形。'); o.formation = c.formation; }
  }

  function courseMod(s, c) {
    const o = getOfficer(s, c.officer);
    rule(o?.faction === 'liu' && COURSES[c.course], '请选择我方武将的课程修习。');
    const st = o.courses[c.course] || (o.courses[c.course] = { exp: 0, level: 0 });
    const lv = st.level;
    rule(lv >= 3, '课程达到 Lv3 后才能选择修习方向。');
    rule(c.mod === 1 || c.mod === 2, '请选择修习①或②。');
    o.courseMods[c.course] = c.mod;
    write(s, o.name + '确定' + COURSES[c.course].name + '修习方向：' + modLabel(c.course, c.mod) + '。', 'good');
  }
  function modLabel(course, mod) {
    if (course === 'short') return mod === 1 ? '突刺推开后使目标动摇' : '突刺推不动时破绽升至20%';
    if (course === 'riding') return mod === 1 ? '疾驰伤害倍率0.85→0.95' : '疾驰后再移动1→2格';
    if (course === 'archery') return mod === 1 ? '箭雨：连射改为3段、每段60%' : '穿云：弩兵普攻与连射最大射程+1';
    if (course === 'strategy') return mod === 1 ? '烈火：焦热伤害+25%' : '回春：治愈量+40%';
    return '';
  }

  function promotionStatus(s, o) {
    if (o.job !== 'cavalry') return { eligible: false, reason: '当前职业为' + B.JOBS[o.job].name + '，H0仅开放轻骑→突骑。' };
    const lv = levelOf(o.experience), ride = o.courses.riding.level;
    const merit = { ok: lv >= PROMO.meritLv && (o.vouchers.tuji || s.items.armor >= 1), lvOk: lv >= PROMO.meritLv, itemOk: !!(o.vouchers.tuji || s.items.armor >= 1), lv, armor: s.items.armor };
    const school = { ok: lv >= PROMO.schoolLv && ride >= PROMO.courseLv, lvOk: lv >= PROMO.schoolLv, courseOk: ride >= PROMO.courseLv, lv, ride };
    const cityOk = getCity(s, o.city)?.faction === 'liu', actionOk = !o.acted;
    return { eligible: (merit.ok || school.ok) && cityOk && actionOk, merit, school, cityOk, actionOk };
  }
  function promote(s, c) {
    const o = getOfficer(s, c.officer);
    rule(o && o.faction === 'liu', '请选择我方武将。');
    rule(c.targetJob === 'tuji', 'H0仅开放转入突骑。');
    const st = promotionStatus(s, o);
    rule(st.cityOk, '须在所属我方城池内办理转职。');
    rule(st.actionOk, '本月已行动，不能转职（转职本身免令，但须本月未行动）。');
    rule(st.merit.ok || st.school.ok, '转职条件未满足：战功需Lv15+马铠，学堂需Lv10+骑术Lv3。');
    if (st.merit.ok && c.path !== 'school') { if (!o.vouchers.tuji) { s.items.armor--; o.vouchers.tuji = true; } }
    else o.vouchers.tuji = true;
    o.job = 'tuji';
    o.equipped = o.equipped.filter(id => B.ALLOWED.tuji.includes(id));
    write(s, o.name + '转职为【突骑】！攻击系数1.25、防御系数1.00、移动力6；保留等级、课程与已学技能（当前职业不可装的技能已自动卸下）。', 'good');
  }

  function visitCui(s, c) {
    rule(canVisitCui(s), '当前不可追访崔琰（救援未放弃/失败/过期，或崔琰已加入）。');
    const home = getCity(s, 'zhuo');
    rule(c.city === 'zhuo', '崔琰在涿郡乡间，请在涿郡办理追访。');
    const [o] = actor(s, { officer: c.officer, city: 'zhuo' });
    rule(home.gold >= 400, '追访崔琰需要400金。');
    home.gold -= 400; s.orders--; o.acted = true;
    const cui = getOfficer(s, 'cui'); cui.faction = 'liu'; cui.discovered = true; cui.acted = true; cui.city = 'zhuo';
    write(s, o.name + '携礼追访乡间，崔琰感念诚意加入涿郡（花费400金、1令；本月已行动，下月可出征，不占原救援经验名单）。', 'good');
  }

  function launchBattle(s, c) {
    const kind = c.kind; rule(['rescue', 'intercept', 'siege'].includes(kind), '未知任务类型。');
    const home = getCity(s, c.city || 'zhuo');
    rule(home?.faction === 'liu', '出发城须为我方城市。');
    let target = null;
    if (kind === 'siege') {
      target = getCity(s, c.target || 'pingyuan');
      rule(target && target.faction !== 'liu' && home.neighbors.includes(target.id), '只能攻打相邻的敌方平原城（邺城为军情来源，H0不开放直接进攻）。');
    } else {
      rule(sideWindowOpen(s) && home.id === 'zhuo', '救援与截粮仅在二月、涿郡属我且平原/邺城属黄巾、尚未出发过支线时开放。');
    }
    rule(s.orders >= 1, '本月命令不足（出征需1令）。');
    rule(Array.isArray(c.detachments) && c.detachments.length >= 1 && c.detachments.length <= 3, '出征须编入1至3队。');
    const used = new Set(); let total = 0;
    const detachments = c.detachments.map(d => {
      const p = getOfficer(s, d.officer), troops = amount(d.troops, '各队兵力', 3500);
      rule(p?.faction === 'liu' && p.city === home.id && !p.acted && !used.has(p.id), '出征武将须来自出发城、本月未行动且不重复。');
      rule(troops >= 500 && troops <= capacity(p), p.name + '带兵范围500至' + capacity(p) + '（统兵上限由将军位决定）。');
      rule(p.formations.includes(d.formation), p.name + '尚未掌握此阵形。');
      used.add(p.id); total += troops; return { officer: p.id, troops, formation: d.formation };
    });
    rule(used.has(c.commander), '主将必须编入出征队伍。');
    rule(home.troops >= total, '城池兵员不足。');
    const foodCost = Math.ceil(total / 5); pay(home, 0, foodCost); home.troops -= total;

    let grainDelay = false;
    if (kind !== 'siege') closeSideWindow(s, kind === 'rescue' ? '出兵乡里救援，放弃本次截粮' : '出兵断敌粮道，放弃乡里救援', kind);
    else {
      if (!s.side.closed) closeSideWindow(s, '首次直接攻打平原，放弃尚未出发的二月支线');
      if (s.grainDelayReady) { grainDelay = true; s.grainDelayReady = false; }
    }

    for (const d of detachments) { const o = getOfficer(s, d.officer); o.acted = true; o.formation = d.formation; }
    if (detachments.some(d => d.officer === home.governor)) { home.governor = null; write(s, home.name + '太守随军出征，自动卸任（回城不自动复任）。', 'event'); }

    const activeIds = detachments.map(d => d.officer);
    const reserveIds = s.officers.filter(o => o.faction === 'liu' && !activeIds.includes(o.id)).map(o => o.id);
    const bid = 'h0-battle-' + (s.nextBattle++);
    const ticket = {
      id: bid, battleId: bid,
      eventId: kind === 'siege' ? 'conquer_pingyuan' : kind, kind, from: home.id, to: target ? target.id : null,
      commander: c.commander, detachments, activeIds, reserveIds, foodCost,
      defenders: target ? target.troops : 0, defense: target ? target.defense : 0, training: target ? target.training : 0, morale: target ? target.morale : 60,
      trainingFrom: home.training, moraleFrom: home.morale, grainDelay,
      zhangbaoStats: (() => { const z = getOfficer(s, 'zhangbao'); return { str: z.str, ldr: z.ldr, int: z.int, agi: z.agi }; })(),
      roster: {}, launchedAtTick: s.tick, month: s.month, year: s.year,
    };
    for (const d of detachments) ticket.roster[d.officer] = clone(getOfficer(s, d.officer));
    ticket.tactical = B.createBattle(ticket, { ...ticket.roster, zhangbaoStats: ticket.zhangbaoStats });
    ticket.tactical.commander = ticket.commander;
    s.activeBattle = ticket; s.orders--;
    write(s, home.name + '出征' + ({ rescue: '乡里救援', intercept: '断敌粮道', siege: '平原攻城' }[kind]) + '：' + detachments.map(d => getOfficer(s, d.officer).name + '带' + d.troops + '兵(' + FORMATIONS[d.formation].name + ')').join('、') + '，耗粮' + foodCost + '、1令。', 'event');
  }

  function grantBattleExp(s, ticket, BExp, T, out) {
    const gains = [];
    for (const id of ticket.activeIds) { const o = getOfficer(s, id); grantExp(s, o, BExp, gains); o.bravery += 40; }
    const reserveGain = Math.floor(BExp * .6);
    for (const id of ticket.reserveIds) { const o = getOfficer(s, id); if (o?.faction === 'liu') grantExp(s, o, reserveGain, gains); }
    // 新人/落后者追赶：低于 T−2 时补最多0.5B（不超过达到T−2的累计需求）
    for (const id of [...ticket.activeIds, ...ticket.reserveIds]) {
      const o = getOfficer(s, id); if (!o || o.faction !== 'liu') continue;
      const targetLv = T - 2;
      if (levelOf(o.experience) < targetLv) {
        const extra = Math.max(0, Math.min(Math.floor(BExp * .5), cumExp(targetLv) - o.experience));
        if (extra > 0) { grantExp(s, o, extra, gains); out.push(o.name + '触发新人追赶 +' + extra + '经验'); }
      }
    }
    out.push('出战者经验+' + BExp + '、勇名+40；后备经验+' + reserveGain + (gains.length ? '；' + gains.join('、') : ''));
  }

  function accumulateTendency(s, ticket) {
    const counts = {};
    for (const c of ticket.tactical.commands) {
      if (c.type !== 'action') continue;
      const sk = c.skill || 'attack';
      const cat = ['thrust', 'charge', 'volley'].includes(sk) || sk === 'attack' ? 'str' : ['fire', 'whirlpool', 'harass'].includes(sk) ? 'int' : ['heal', 'rally', 'ironwall', 'guard'].includes(sk) ? 'ldr' : 'agi';
      counts[c.unit] = counts[c.unit] || { str: 0, ldr: 0, int: 0, agi: 0 };
      if (counts[c.unit][cat] < 5) { counts[c.unit][cat]++; const o = getOfficer(s, c.unit); if (o) o.tend[cat] += 2; }
    }
  }

  function settleBattle(s) {
    const b = s.activeBattle; rule(b && b.tactical.status !== 'playing', '战斗尚未结束，不能结算。');
    rule(!s.settledBattles.includes(b.id), '本场战斗已经结算过（battleId 防重）。');
    const won = b.tactical.status === 'won', home = getCity(s, b.from), firstEvent = !s.claimedEvents.includes(b.eventId);
    let survivors = 0;
    const perDet = b.detachments.map(d => {
      const u = b.tactical.units.find(u => u.id === d.officer);
      const ratio = u ? Math.max(0.3, u.hp / u.maxHp) : 0.3;
      const ret = Math.round(d.troops * ratio); survivors += ret;
      const o = getOfficer(s, d.officer); o.formation = d.formation;
      return { officer: d.officer, name: o.name, sent: d.troops, ratio: Math.round(ratio * 1000) / 10, returned: ret };
    });
    s.settledBattles.push(b.id);
    const report = { battleId: b.id, kind: b.kind, won, reason: b.tactical.reason, detachments: perDet, survivors, notes: [], botAssisted: !!b.tactical.botAssisted };

    // 平原手动守城战：结算后立即续接被暂缓的月末账目与通关判定
    if (b.kind === 'defense') {
      const target = getCity(s, b.to);
      if (won) {
        target.troops = survivors; s.fame += 10;
        if (s.pingyuanGuard) s.pingyuanGuard.counterDone = true;
        if (s.pendingMonth) s.pendingMonth.ctx.heldCounter = true;
        if (firstEvent) { s.claimedEvents.push(b.eventId); grantBattleExp(s, b, 180, 5, report.notes); accumulateTendency(s, b); }
        report.notes.push('亲自指挥守城成功：名声+10，平原驻兵为归队' + survivors + '人。');
        write(s, '【平原守住了】' + b.tactical.reason + ' 归队兵' + survivors + '，名声+10。', 'good');
      } else {
        target.faction = 'yellow'; target.governor = null; target.troops = 800;
        if (s.pendingMonth && !s.pendingMonth.ctx.changedFactionIds.includes(target.id)) s.pendingMonth.ctx.changedFactionIds.push(target.id);
        const zb = getOfficer(s, 'zhangbao'); if (zb.faction === 'yellow') zb.city = 'pingyuan';
        const refuge = getCity(s, 'zhuo').faction === 'liu' ? getCity(s, 'zhuo') : friendly(s).filter(x => x.id !== target.id)[0];
        if (refuge) for (const o of stationed(s, target)) o.city = refuge.id;
        if (s.pingyuanGuard) s.pingyuanGuard.counterDone = true;
        report.notes.push('守城失败：平原失守，黄巾进驻800人、库存留城、太守卸任，守城武将撤往' + (refuge?.name || '—') + '。可重新攻取平原（首胜奖励不重复发放）。');
        write(s, '【平原失守】' + b.tactical.reason + ' 守军残部撤离，黄巾进驻800人。', 'bad');
      }
      s.lastReport = report; s.activeBattle = null;
      resumePendingMonth(s);
      if (!friendly(s).length && s.status === 'playing') { s.status = 'lost'; write(s, '我方城池尽失，整局失败。', 'bad'); }
      return;
    }

    // 战术单位状态仅用于归队换算；持久等级、课程、技能不受战斗内HP影响
    if (won) {
      if (b.kind === 'rescue' || b.kind === 'intercept') {
        home.troops = Math.min(20000, home.troops + survivors);
        for (const d of b.detachments) getOfficer(s, d.officer).city = home.id;
        if (firstEvent) {
          s.claimedEvents.push(b.eventId);
          grantBattleExp(s, b, 180, 3, report.notes);
          accumulateTendency(s, b);
        } else report.notes.push('该事件首胜奖励已领取过，本次不发经验/勇名。');
        if (b.kind === 'rescue') {
          s.side.rescueDone = true;
          const cui = getOfficer(s, 'cui');
          if (!cui.faction) { cui.faction = 'liu'; cui.discovered = true; cui.city = home.id; cui.acted = true; }
          report.notes.push('崔琰加入涿郡，本月驻涿郡且已行动（未计入本战经验名单），下月可出战。');
          report.sideObjective = !b.tactical.escort.everMissed ? '达成（全程无失护）' : '未达成（曾发生失护）';
        } else {
          s.side.grainDone = true; s.grainDelayReady = true;
          report.notes.push('下一次攻取平原的邺城援军延迟至第4敌方相位抵达、第5敌方相位出手（确认出兵时消耗）。');
          report.sideObjective = b.tactical.captures.length >= 1 ? '达成（完整接管至少一车）' : '未达成（两车均被击破）';
        }
        write(s, '【' + (b.kind === 'rescue' ? '乡里救援' : '断敌粮道') + '成功】归队兵员' + survivors + '回' + home.name + '。' + report.notes.join(' '), 'good');
      } else {
        // 平原攻城胜利
        const prevFaction = getCity(s, b.to).faction, target = getCity(s, b.to);
        target.faction = 'liu'; target.troops = survivors; target.training = home.training; target.morale = 60; target.governor = b.commander;
        target.defense = Math.max(0, target.defense - 10); target.support = Math.max(0, target.support - 5);
        for (const d of b.detachments) getOfficer(s, d.officer).city = target.id;
        const zb = getOfficer(s, 'zhangbao');
        if (zb.faction === prevFaction) { zb.city = getCity(s, 'ye').faction === prevFaction ? 'ye' : null; }
        s.warnings = s.warnings.filter(w => w.from !== target.id); // 夺取平原立即取消平原来袭军情
        s.occupationSeq++; s.pingyuanGuard = { occupationId: s.occupationSeq, counterDone: false };
        if (firstEvent) {
          s.claimedEvents.push(b.eventId); s.fame += 40;
          grantBattleExp(s, b, 360, 5, report.notes); accumulateTendency(s, b);
          report.notes.push('首次攻取平原：名声+40。');
        } else report.notes.push('重复收复平原：不再发放首胜经验、勇名与名声。');
        report.notes.push('参战者与归队兵' + survivors + '人迁入平原，主将' + getOfficer(s, b.commander).name + '任平原太守；城防−10、民心−5，保留当地金粮。次月月初锁定邺城反攻，下月末结算。');
        report.sideObjective = b.tactical.units.filter(u => u.side === 'player').every(u => u.hp > 0) ? '达成（无人撤退）' : '未达成（有武将撤退）';
        write(s, '【平原攻克】归队兵' + survivors + '人进驻平原，城防' + target.defense + '、民心' + target.support + '。邺城反攻将在下月预告、下月末到来。', 'good');
      }
    } else {
      home.troops = Math.min(20000, home.troops + survivors);
      for (const d of b.detachments) getOfficer(s, d.officer).city = home.id;
      s.fame = Math.max(0, s.fame - 5);
      report.notes.push('失败/撤军：名声−5，不发经验与勇名；课程与已学技能保留。归队兵（含30%伤员保底）回' + home.name + '，参战武将本月行动已消耗。');
      write(s, '【任务失利】' + b.tactical.reason + '归队兵' + survivors + '回' + home.name + '，名声−5。', 'bad');
    }
    s.lastReport = report; s.activeBattle = null;
    if (!friendly(s).length) { s.status = 'lost'; write(s, '我方城池尽失，整局失败。', 'bad'); }
  }

  function resolveWarningAuto(s, w, ctx) {
    const c = getCity(s, w.target), source = getCity(s, w.from);
    if (!c || c.faction !== 'liu' || !source || source.faction !== w.faction) {
      write(s, '军情取消：' + (c?.name || w.target) + '或' + (source?.name || w.from) + '归属已改变，原进攻预告不再生效。', 'event'); return;
    }
    const defense = c.troops * (1 + c.training / 100 + c.defense / 200);
    if (w.kind === 'counterattack') ctx.resolvedCounterThisMonth = true;
    if (defense >= w.power) {
      const loss = Math.min(300, c.troops);
      c.troops = Math.max(0, c.troops - 300); s.fame += 10;
      write(s, c.name + '守住来袭（守备' + Math.round(defense) + ' ≥ 来袭' + w.power + '）：损兵' + loss + '、名声+10。', 'good');
      if (w.kind === 'counterattack' && c.id === 'pingyuan') { ctx.heldCounter = true; if (s.pingyuanGuard) s.pingyuanGuard.counterDone = true; }
    } else {
      c.faction = w.faction; c.governor = null; c.troops = 800; ctx.changedFactionIds.add(c.id);
      const refuge = getCity(s, 'zhuo').faction === 'liu' ? getCity(s, 'zhuo') : friendly(s).filter(x => x.id !== c.id)[0];
      if (c.id === 'pingyuan') {
        const zb = getOfficer(s, 'zhangbao'); if (zb.faction === 'yellow') zb.city = 'pingyuan';
      }
      if (refuge) {
        for (const o of stationed(s, c)) { o.city = refuge.id; write(s, o.name + '随残部撤往' + refuge.name + '（库存留城，原驻兵溃散，敌进驻800人）。', 'bad'); }
      }
      write(s, c.name + '失守！守备' + Math.round(defense) + ' < 来袭' + w.power + '，' + w.faction + '进驻800人，库存留城、太守卸任。', 'bad');
      if (!friendly(s).length) { s.status = 'lost'; write(s, '所有城池失守，整局失败。', 'bad'); return; }
      if (s.pingyuanGuard && w.target === 'pingyuan') s.pingyuanGuard.counterDone = true;
    }
  }

  function startDefenseBattle(s, w, city) {
    const all = stationed(s, city).slice().sort((a, b) => (city.governor === a.id ? -1 : city.governor === b.id ? 1 : 0) || b.experience - a.experience);
    const defs = all.slice(0, 3), n = defs.length, share = Math.floor(city.troops / n);
    const bid = 'h0-battle-' + (s.nextBattle++);
    const detachments = defs.map((o, i) => ({ officer: o.id, troops: i === n - 1 ? city.troops - share * (n - 1) : share, formation: o.formation }));
    const ticket = {
      id: bid, battleId: bid, eventId: 'counter_defense_' + (s.pingyuanGuard?.occupationId || s.occupationSeq), kind: 'defense',
      from: w.from, to: city.id, commander: defs.some(o => o.id === city.governor) ? city.governor : defs[0].id,
      detachments, activeIds: detachments.map(d => d.officer),
      reserveIds: s.officers.filter(o => o.faction === 'liu' && !detachments.some(d => d.officer === o.id)).map(o => o.id),
      foodCost: 0, defenders: 0, defense: city.defense, training: city.training, morale: city.morale,
      power: w.power, sourceTroops: w.sourceTroops,
      trainingFrom: city.training, moraleFrom: city.morale, grainDelay: false,
      zhangbaoStats: (() => { const z = getOfficer(s, 'zhangbao'); return { str: z.str, ldr: z.ldr, int: z.int, agi: z.agi }; })(),
      roster: {}, launchedAtTick: s.tick, month: s.month, year: s.year,
    };
    for (const d of detachments) ticket.roster[d.officer] = clone(getOfficer(s, d.officer));
    ticket.tactical = B.createBattle(ticket, { ...ticket.roster, zhangbaoStats: ticket.zhangbaoStats });
    ticket.tactical.commander = ticket.commander;
    s.activeBattle = ticket;
    write(s, '【平原守城战】张宝亲率邺城军（战场兵力池约' + Math.round(w.sourceTroops * .55) + '）抵达城下！由你亲自指挥：击破张宝，或坚守至第8敌方相位结束且城池格(12,5)不失。弃城/城破则平原失守。', 'bad');
  }

  function monthEnd(s, opts = {}) {
    rule(!s.activeBattle, '请先完成或撤出当前战斗。');
    rule(s.status === 'playing', '本局已结束。');
    const ctx = { heldCounter: false, resolvedCounterThisMonth: false, scheduledCounterThisMonth: false, changedFactionIds: new Set() };
    const warningsNow = s.warnings;
    for (let i = 0; i < warningsNow.length; i++) {
      const w = warningsNow[i], c = getCity(s, w.target);
      const canManual = w.kind === 'counterattack' && c && c.faction === 'liu' && c.id === 'pingyuan' && stationed(s, c).length > 0 && getCity(s, w.from)?.faction === w.faction;
      if (opts.manualDefense && canManual) {
        // 手动守城：暂缓月结账目，待 settle 后自动续接（pendingMonth 随存档保存）
        s.pendingMonth = { remaining: warningsNow.slice(i + 1), ctx: { heldCounter: false, resolvedCounterThisMonth: true, scheduledCounterThisMonth: false, changedFactionIds: [...ctx.changedFactionIds] } };
        startDefenseBattle(s, w, c);
        return s;
      }
      resolveWarningAuto(s, w, ctx);
      if (s.status !== 'playing') return s;
    }
    finishMonthEnd(s, ctx);
  }

  function resumePendingMonth(s) {
    const pm = s.pendingMonth; if (!pm) return;
    s.pendingMonth = null;
    const ctx = { ...pm.ctx, changedFactionIds: new Set(pm.ctx.changedFactionIds) };
    for (const w of pm.remaining || []) { resolveWarningAuto(s, w, ctx); if (s.status !== 'playing') return; }
    if (!friendly(s).length) { s.status = 'lost'; write(s, '所有城池失守，整局失败。', 'bad'); return; }
    finishMonthEnd(s, ctx);
  }

  function finishMonthEnd(s, ctx) {
    const changedFactionIds = ctx.changedFactionIds;
    for (const c of s.cities) {
      if (changedFactionIds.has(c.id)) continue; // 当月刚易手的城池保留新驻兵定额，次月起正常增长/收支
      if (c.faction !== 'liu') { c.troops = Math.min(6000, c.troops + 120); c.training = clamp(c.training + 2, 0, 80); continue; }
      const governor = getOfficer(s, c.governor), validGov = governor?.faction === 'liu' && governor.city === c.id;
      const bonus = validGov ? 1 + governor.politics / 300 : 1;
      const income = Math.round(c.commerce * 4 * (0.6 + c.order / 150) * bonus), consumption = Math.ceil(c.troops / 20);
      c.gold += income; if (s.month === 9) c.food += Math.round(c.agriculture * 40 * bonus);
      const shortage = c.food < consumption; c.food = Math.max(0, c.food - consumption);
      if (shortage) { c.morale = clamp(c.morale - 15); c.support = clamp(c.support - 5); write(s, c.name + '缺粮：士气−15、民心−5。', 'bad'); }
      write(s, c.name + '月结（' + (validGov ? governor.name + '太守' : '无太守') + '）：税入+' + income + '，驻粮−' + consumption + '（兵' + c.troops + '）。');
      c.order = clamp(c.order - 1);
    }

    const prevMonth = s.month;
    // 二月末支线过期（在 tick 自增前登记，使次月即可追访）
    if (prevMonth === 2 && !s.side.closed) closeSideWindow(s, '二月已结束，两项渡河支线过期');
    s.tick++; s.month++; if (s.month > 12) { s.month = 1; s.year++; }
    for (const o of s.officers) if (o.faction === 'liu') { o.acted = false; delete o.lvChanged; }
    s.orders = maxOrders(s); s.warnings = [];

    // 下一个完整玩家月月初：锁定邺城反攻
    if (getCity(s, 'pingyuan').faction === 'liu' && getCity(s, 'ye').faction === 'yellow' && s.pingyuanGuard && !s.pingyuanGuard.counterDone) {
      const ye = getCity(s, 'ye'), power = Math.round(ye.troops * 1.1);
      s.warnings.push({ id: 'counter-' + s.pingyuanGuard.occupationId, kind: 'counterattack', from: 'ye', target: 'pingyuan', faction: 'yellow', power, sourceTroops: ye.troops });
      ctx.scheduledCounterThisMonth = true;
      write(s, '【军情锁定】邺城月末反攻预告：邺城现有' + ye.troops + '兵，本月末来袭战力' + power + '。守住平原需守备战力≥' + power + '（当前驻兵' + getCity(s, 'pingyuan').troops + '，详情见右侧预测）。', 'bad');
    }
    // 久拖不攻：四月起每三个月月初，平原预告进攻涿郡（若本月已结算/排程反攻则跳过）
    const monthsSinceApr = (s.year - 184) * 12 + (s.month - 4);
    if (monthsSinceApr >= 0 && monthsSinceApr % 3 === 0 && getCity(s, 'pingyuan').faction === 'yellow' && getCity(s, 'zhuo').faction === 'liu' && !ctx.resolvedCounterThisMonth && !ctx.scheduledCounterThisMonth) {
      const py = getCity(s, 'pingyuan'), power = Math.round(py.troops * 1.1);
      s.warnings.push({ id: 'raid-' + s.tick, kind: 'raid', from: 'pingyuan', target: 'zhuo', faction: 'yellow', power, sourceTroops: py.troops });
      write(s, '【军情预告】久拖未决：平原黄巾将于本月末进攻涿郡，来袭战力' + power + '。夺取平原可立即取消该军情。', 'bad');
    }
    if (ctx.heldCounter && !s.cleared) {
      s.cleared = true; s.clearedDate = s.year + '年' + prevMonth + '月末';
      write(s, '【H0 切片目标达成】已攻取平原并守住次月末邺城反攻，结完本月账目！可继续经营检验长线，或重开对比其他路线。', 'good');
    }
    write(s, date(s) + '开始：可用命令' + s.orders + '条' + (s.side.cuiVisitFrom !== null && s.tick >= s.side.cuiVisitFrom && !getOfficer(s, 'cui').faction ? '；崔琰可在涿郡追访（400金）' : '') + '。', 'event');
  }

  function command(state, c) {
    const s = clone(state);
    rule(s.status === 'playing' || (c.type === 'settle'), '本局已经结束，请回退或重开。');
    if (s.activeBattle) {
      if (c.type === 'battle') s.activeBattle.tactical = B.command(s.activeBattle.tactical, c.command);
      else if (c.type === 'settle') settleBattle(s);
      else if (c.type === 'retreat') {
        s.activeBattle.tactical.status = 'lost';
        s.activeBattle.tactical.reason = s.activeBattle.kind === 'defense' ? '守军主动弃城，平原易主。' : '主将下令主动撤军。';
        settleBattle(s);
      } else throw new Error('战斗中只能执行战斗指令、主动撤军或确认战果。');
    } else if (c.type === 'month') monthEnd(s, c);
    else if (c.type === 'study') study(s, c);
    else if (c.type === 'equip') equip(s, c);
    else if (c.type === 'courseMod') courseMod(s, c);
    else if (c.type === 'promote') promote(s, c);
    else if (c.type === 'visitCui') visitCui(s, c);
    else if (c.type === 'launch') launchBattle(s, c);
    else act(s, c);
    s.commands.push(clone(c)); return s;
  }
  function commandInPlace(s, c) { Object.assign(s, command(s, c)); }

  function missionOptions(s, fromCity = 'zhuo') {
    const home = getCity(s, fromCity);
    const py = getCity(s, 'pingyuan'), yc = getCity(s, 'ye');
    const list = [
      { kind: 'rescue', name: '乡里救援', short: '护送乡亲过桥，崔琰加入', reward: '成功：崔琰当月加入涿郡（次月可用）+ 首胜经验180/后备108', closeNote: '出发即放弃「断敌粮道」，无论胜败支线关闭' },
      { kind: 'intercept', name: '断敌粮道', short: '限时接管/击破两辆粮车', reward: '成功：下一次攻平原的援军延至第4相位抵达、第5相位出手 + 首胜经验180/后备108', closeNote: '出发即放弃「乡里救援」，无论胜败支线关闭' },
      { kind: 'siege', name: '平原攻城', short: '驻守任一门格 + 击破张宝', reward: '首次成功：平原转属、名声+40、首胜经验360/后备216、触发邺城次月反攻', closeNote: py.faction === 'yellow' ? '首次直接攻城会关闭尚未出发的二月支线' : '' },
    ];
    for (const m of list) {
      m.open = false; m.reason = '';
      if (!home || home.faction !== 'liu') m.reason = '出发城不属我方';
      else if (s.orders < 1) m.reason = '本月命令不足（需1令）';
      else if (m.kind === 'siege') {
        if (py.faction === 'liu') m.reason = '平原已属我方（H0仅打平原）';
        else m.open = true;
      } else {
        if (sideWindowOpen(s) && home.id === 'zhuo') m.open = true;
        else if (s.tick < 1) m.reason = '二月开放（当前为正月，可结月或先直接攻城）';
        else if (s.tick > 1) m.reason = s.side.closed ? '支线已关闭（已选其一、已直攻或已过期）' : '已过二月期限';
        else if (s.side.closed) m.reason = '支线已关闭（本月已选定一项或已直接攻城）';
        else m.reason = '涿郡、平原、邺城归属条件不满足';
      }
    }
    void py; void yc;
    return list;
  }

  function preview(s, c) {
    try {
      const n = command(s, c);
      const diffs = (id) => {
        const a = getCity(s, id), b = getCity(n, id);
        if (!a || !b) return [];
        return ['gold', 'food', 'troops', 'training', 'morale', 'defense', 'commerce', 'agriculture', 'order', 'support'].filter(k => a[k] !== b[k]).map(k => ({ city: id, field: k, before: a[k], after: b[k] }));
      };
      return { ok: true, changes: [...diffs(c.city), ...(c.target && c.target !== c.city ? diffs(c.target) : [])], fameDelta: n.fame - s.fame, orders: n.orders,
        message: n.log.slice(s.log.length).map(l => l.message).join(' ') };
    } catch (e) { return { ok: false, message: e.message }; }
  }

  function defenseInfo(s, cityId, power) {
    const c = getCity(s, cityId);
    const per = 1 + c.training / 100 + c.defense / 200, def = Math.round(c.troops * per), need = power ? Math.ceil(power / per) : 0;
    return { troops: c.troops, training: c.training, defense: c.defense, defensePower: def, power: power || 0, needTroops: need, margin: power ? def - power : 0 };
  }

  root.HanH0Campaign = {
    ACTIONS, DEPARTMENTS, COURSES, FORMATIONS, PROMO, createGame, command, preview, getCity, getOfficer, stationed, friendly,
    capacity, maxOrders, levelOf, cumExp, courseLevel, coursePreview, missionOptions, sideWindowOpen, canVisitCui, promotionStatus, defenseInfo, modLabel, date, clone,
  };
  if (typeof module !== 'undefined') module.exports = root.HanH0Campaign;
})(globalThis);
