import { compute } from '../simulation/client.ts';
import {viewController} from '../render/view.ts';
import * as C from '../core/campaign.ts';
import * as B from '../core/battle.ts';
import * as Auto from '../simulation/autoplay.ts';
import { keys as recordKeys, rule, errorText } from '../core/util.ts';
import type { Action, CampaignCommand, CommandOf, BattleCommand, CampaignState, BattleState, Point, Route, Unit, City, Officer, Faction, Course, Mission, Skill, Formation, Policy, Launch, Department } from '../core/model.ts';
import { byId as $, escapeHtml as esc, eventButton } from './dom.ts';
import { icon, mountIcons } from './icons.ts';

type Tab = Department|'academy'|'march';
type SelectedAction = Action|'visitCui';
type PlayerCommand = BattleCommand|{type:'botPhase'};
interface Options { action:SelectedAction; personnelAction?:SelectedAction; course:Course; kind:Mission; visitMode:boolean; }
interface Draft {
  officer?:string; commander?:string; target?:string; person?:string; formation?:Formation; role?:Policy['role'];
  tgold?:string; tfood?:string; ttroops?:string; moveOfficer?:boolean; students?:string[];
  [officer:`off_${number}`]:string|undefined;
  [troops:`tr_${number}`]:string|number|undefined;
  [formation:`fm_${number}`]:Formation|undefined;
}
const mapView = viewController($('view-mode'),toast);
const modal = $('modal');
const SAVE_KEY = 'han-h0-playtest-v1';
const clamp = (v:number, lo:number, hi:number) => Math.max(lo, Math.min(hi, v));
const xy = (x:number,y:number) => '(' + (x + 1) + ',' + (y + 1) + ')';
const monthName = (m:number) => m + '月';
const FIELD_LABEL:Record<string,string> = { gold: '金', food: '粮', troops: '兵员', training: '训练', morale: '士气', defense: '城防', commerce: '商业', agriculture: '农业', order: '治安', support: '民心' };
const DEPT_LABEL = { interior: '内政担当', military: '军事担当', personnel: '人事担当' };
const SHORT_GLYPH:Record<string,string> = { liu: '备', guan: '羽', zhang: '飞', jian: '雍', tian: '豫', cui: '崔', zhangbao: '宝', boss: '宝', 'gate-guard': '门', 'bridge-guard': '桥', 'flank-rider': '骑', 'east-bow': '弩', 'escort-a': '卫', 'escort-b': '卫', 'bridge-rider': '骑', 'high-bow': '弩', 'reinforce-1': '援', 'cart-a': '甲', 'cart-b': '乙' };

const freshGame = () => C.createGame('standard', Math.floor(Math.random() * 4294967296));
let state = freshGame(), preBattle:CampaignState|null = null;
let history:CampaignState[] = [], battleHistory:CampaignState[] = [];
let homeCity = 'zhuo', inspectedCity = 'zhuo', tab:Tab = 'interior';
let ui:Options = { action: 'farm', course: 'short', kind: 'siege', visitMode: false };
let draft:Draft = {};
let selected:string|null = null, mode:Skill|'move' = 'move', chargePoint:Point|null = null, hover:Point|null = null, hoverSkill:Skill|null = null, showThreat = false, busy = false;
let showWorld = true;
let openDrawer = '';

function setDrawer(name = '') {
  openDrawer = name;
  const commandTabs = ['interior', 'military', 'academy', 'personnel', 'march'];
  document.querySelectorAll<HTMLElement>('.map-drawer').forEach(node => {
    node.hidden = node.id !== (commandTabs.includes(name) ? 'command-drawer' : name + '-drawer');
  });
  document.querySelectorAll<HTMLButtonElement>('[data-dock]').forEach(button => {
    const active = button.dataset.dock === (name || 'map');
    button.classList.toggle('current', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.body.classList.toggle('drawer-open', !!name);
  if (commandTabs.includes(name)) {
    $('command-title').textContent = ({interior:'治城理政',military:'整军经武',academy:'学堂修习',personnel:'访贤纳士',march:'点将出征'} as Record<string,string>)[name];
    switchTab(name as Tab);
  }
  mountIcons();
}

function renderMapHud() {
  const friendly = C.friendly(state);
  const total = (key:'gold'|'food'|'troops') => friendly.reduce((sum, city) => sum + city[key], 0);
  const format = (value:number) => value.toLocaleString('zh-CN');
  $('resource-hud').innerHTML = '<div class="hud-date"><strong>中平' + (state.year === 184 ? '元' : String(state.year - 183)) + '年 · ' + state.month + '月</strong><small>天下未定 · 立志安民</small></div>' +
    ([['coin','府库',total('gold')],['grain','军粮',total('food')],['flag','兵力',total('troops')]] as const).map(([glyph,label,value]) =>
      '<div class="hud-resource">' + icon(glyph) + '<div><small>' + label + '</small><strong>' + format(value) + '</strong></div></div>').join('') +
    '<div class="hud-resource">' + icon('scroll') + '<div><small>本月政令</small><strong>' + state.orders + '<em>/ ' + C.maxOrders(state) + '</em></strong></div></div>';
  const occupied = C.getCity(state, 'pingyuan').faction === 'liu';
  const steps = [occupied, state.cleared];
  $('quest-card').innerHTML = '<div class="quest-eyebrow"><span>主线战役 · 第一章</span>' + icon('flag') + '</div><h2>' + (state.cleared ? '平原已定' : '立足幽冀') + '</h2>' +
    ['攻取平原，建立根据','守住反攻，安定北地'].map((label,i) => '<div class="quest-step ' + (steps[i] ? 'done' : '') + '"><i>' + (steps[i] ? '✓' : '') + '</i><span>' + label + '</span></div>').join('') +
    '<div class="quest-progress"><i style="width:' + steps.filter(Boolean).length * 50 + '%"></i></div><div class="quest-card-footer"><span>战役进度 ' + steps.filter(Boolean).length + ' / 2</span><button type="button" data-open-drawer="overview">查看详情 ↗</button></div>';
  $('report-dot').hidden = !state.warnings.length;
  $('resume-battle-btn').hidden = !state.activeBattle;
  $('month-btn').hidden = !!state.activeBattle;
  $('world-btn').hidden = !state.activeBattle || showWorld;
  $('command-form').inert = !!state.activeBattle;
  $('active-battle-note').hidden = !state.activeBattle;
}
const detailsOpen = new Set<string>();
function details(id:string,label:string,body:string) {
  return '<details class="rule-details" data-rule="' + id + '"' + (detailsOpen.has(id) ? ' open' : '') +
    '><summary>' + label + '</summary>' + body + '</details>';
}
document.addEventListener('toggle', e => {
  if (!(e.target instanceof HTMLDetailsElement)) return;
  const id = e.target.dataset.rule;
  if (id && e.target.isConnected) {
    if (e.target.open) detailsOpen.add(id); else detailsOpen.delete(id);
  }
}, true);

// ── 存档与基础工具 ──────────────────────────────────────────────
let toastTimer:number|undefined;
function toast(text:string) {
  const t = $('toast'); t.textContent = text; t.classList.add('visible');
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => t.classList.remove('visible'), 3400);
}
function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, state, preBattle, history: history.slice(-40), homeCity }));
  } catch { /* 无存储权限时仍可正常游玩 */ }
}
function loadSaved() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    ({ state, preBattle, history, homeCity } = C.restoreSave(data));
    inspectedCity = homeCity;
    return true;
  } catch { return false; }
}
function openDialog(html:string) {
  modal.innerHTML = html;
  if (!modal.open) modal.showModal();
}
function closeDialog() { if (modal.open) modal.close(); }
function download(filename:string,content:string,type='application/json') {
  const blob = new Blob([content], { type: type + ';charset=utf-8' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const factionName = (f:Faction|null) => f === 'liu' ? '刘备军' : f === 'yellow' ? '黄巾军' : '在野';
const govName = (s:CampaignState,c:City) => C.getOfficer(s, c.governor)?.name || '空缺';
function newGame(preset:string) {
  try { state = !preset || preset === 'standard' ? freshGame() : Auto.playtestPreset(preset); }
  catch (e) { toast(errorText(e)); return; }
  preBattle = null; history = []; battleHistory = []; draft = {};
  homeCity = 'zhuo'; inspectedCity = 'zhuo'; tab = 'interior';
  ui = { action: 'farm', course: 'short', kind: 'siege', visitMode: false };
  selected = null; mode = 'move'; chargePoint = null; hover = null; busy = false;
  showWorld = true; setDrawer();
  if (preset === 'counter') { homeCity = inspectedCity = 'pingyuan'; tab = 'military'; ui.action = 'train'; }
  closeDialog(); save(); render();
  if (preset === 'courses') setDrawer('officers');
  toast('已载入新局：' + C.date(state));
}

// ── 战略指令派发与回退 ──────────────────────────────────────────
function dispatch(cmd:CampaignCommand,opts:{toastText?:string}={}) {
  try {
    const next = C.command(state, cmd);
    history.push(state); if (history.length > 50) history.shift();
    if (next.activeBattle) {
      preBattle = state; battleHistory = []; selected = null;
      showWorld = false; setDrawer();
    }
    state = next;
    draft = {}; resetModes();
    save(); render();
    if (state.activeBattle) focusBattle();
    if (cmd.type === 'search') toast(state.search.last!.message);
    else if (cmd.type === 'encounter' || cmd.type === 'visitCui') toast(state.log.at(-1)!.message);
    else if (opts.toastText) toast(opts.toastText);
    return true;
  } catch (e) { toast('无法执行：' + errorText(e)); return false; }
}
function undoStrategy() {
  if (state.activeBattle || !history.length || busy) return;
  state = history.pop()!;
  if (C.getCity(state, homeCity)?.faction !== 'liu') homeCity = C.friendly(state)[0]?.id || 'zhuo';
  inspectedCity = C.getCity(state, inspectedCity) ? inspectedCity : homeCity;
  draft = {}; save(); render();
  toast('已回退到上一步战略决策（含月令、钱粮与行动状态）。');
}
function resetModes() { mode = 'move'; chargePoint = null; hover = null; hoverSkill = null; }

// ── 顶部与目标横幅 ──────────────────────────────────────────────
function renderEmpireBar() {
  const f = C.friendly(state), maxO = C.maxOrders(state), officers = state.officers.filter(o => o.faction === 'liu');
  const counterW = state.warnings.find(w => w.kind === 'counterattack');
  $('empire-bar').innerHTML = [
    '<div><small>年月 · 可用政令</small><strong>' + C.date(state) + '</strong><em>本月余 ' + state.orders + ' / ' + maxO + ' 令</em></div>',
    '<div><small>势力名声</small><strong>' + state.fame + '</strong><em>' + (state.fame >= 200 ? '已达 200：满 6 令门槛可累进' : '距 200 名声加令还差 ' + (200 - state.fame)) + '</em></div>',
    '<div><small>控制城池</small><strong>' + f.length + ' / 3</strong><em>' + f.map(c => c.name).join('、') + '</em></div>',
    '<div><small>麾下武将</small><strong>' + officers.length + ' 人</strong><em>' + officers.filter(o => o.acted).length + ' 人本月已行动</em></div>',
    '<div><small>道具与凭证</small><strong>马铠 ×' + state.items.armor + '</strong><em>' + (state.grainDelayReady ? '断粮延迟已就绪（待攻平原）' : '金创药每战共享 1 份') + '</em></div>',
    '<div><small>战役进度</small><strong>' + (state.cleared ? '已达成 ✓' : state.status === 'lost' ? '整局失败' : '进行中') + '</strong><em>' + (state.cleared ? state.clearedDate + ' 守住反攻' : counterW ? '本月末邺城反攻结算' : '目标：克平原并守住次月反攻') + '</em></div>',
  ].join('');
}

function renderGoalBanner() {
  const box = $('goal-banner');
  box.classList.toggle('cleared-banner', !!state.cleared);
  if (state.status === 'lost') {
    box.innerHTML = '<b>整局失败</b>所有城池均已失守。可点「回退一步」撤销上一次月末结算或政令，或点「重开」重新开始。';
    return;
  }
  const py = C.getCity(state, 'pingyuan');
  if (state.cleared) {
    box.innerHTML = '<b>平原战役已达成 ✓</b>已攻取平原并守住次月末邺城反攻（' + esc(state.clearedDate) + '守住并结完当月账目）。可继续沙盘检验内政/转职，也可通过右上角「预设战局」对比其他路线。';
    return;
  }
  if (py.faction === 'liu') {
    const w = state.warnings.find(w => w.kind === 'counterattack' && w.target === 'pingyuan');
    if (w) {
      const info = C.defenseInfo(state, 'pingyuan', w.power);
      box.innerHTML = '<b>反攻临城 · 本月末结算</b>邺城将派出战力 <b>' + w.power + '</b> 反攻平原。平原当前驻兵 ' + info.troops + '、训练 ' + info.training + '、城防 ' + info.defense + '，守备战力 <b>' + info.defensePower + '</b>（' +
        (info.margin >= 0 ? '<span style="color:#91c8ad">富余 ' + info.margin + '，自动结算可守住</span>' : '<span style="color:#df8c78">缺口 ' + (-info.margin) + '！至少还需约 ' + Math.max(0, info.needTroops - info.troops) + ' 兵（不含混训稀释），或练兵/筑城。可从涿郡用简雍「军事→输送」补防</span>') + '）。' + (C.defenseRoster(state, w).length ? '月末也可亲自指挥，胜负由战场决定。' : '平原有驻兵和武将时可亲自守城。') + '守住即完成战役。';
    } else {
      const est = C.nextCounterPower(state);
      box.innerHTML = '<b>已据平原 · 准备次月反攻</b>平原现驻 ' + py.troops + ' 兵（训练 ' + py.training + '、城防 ' + py.defense + '、太守 ' + govName(state, py) + '）。次月月初将锁定邺城反攻战力（含月末增兵，预计 ' + est + '）；确认城防缺口后可让留驻将输送兵员补防，但注意运兵会稀释训练、且执行武将须未行动。';
    }
    return;
  }
  if (state.tick === 0) {
    box.innerHTML = '<b>正月起兵</b>本月有 ' + state.orders + ' 令：上课、练兵、访才，或到「出征」试排阵容。直攻平原会放弃二月的救援与截粮，次月仍可追访崔琰。';
    return;
  }
  if (C.sideWindowOpen(state)) {
    box.innerHTML = '<b>二月关键抉择 · 二选一或直攻</b>「乡里救援」（招崔琰入队，需分兵护乡亲过桥）与「断敌粮道」（成功让攻平原的邺城援军推迟2个相位）同时开放，<b>确认出发其中一项或直攻平原，另一项立即永久关闭（无论胜败）</b>。也可继续内政练兵后再攻城。';
    return;
  }
  const pyTroops = py.troops, pyTrain = py.training;
  box.innerHTML = '<b>攻略平原</b>支线已关闭' + (state.grainDelayReady ? '，<span style="color:#91c8ad">断粮延迟凭证就绪：下一次确认出兵攻平原时消耗，援军延至第4相位抵达、第5相位出手（胜败皆消耗）</span>' : '') +
    '。平原现有 ' + pyTroops + ' 兵、训练 ' + pyTrain + '、城防 ' + py.defense + '（守军总HP随这三项浮动）。攻下后参战者与归队兵迁入平原，<b>带得太少会守不住次月末邺城反攻</b>。';
}

// ── 地图与城池详情 ──────────────────────────────────────────────
function renderMapAndCity() {
  const cities = state.cities;
  const lines = [];
  for (const c of cities) for (const n of c.neighbors) if (c.id < n) {
    const t = C.requireCity(state, n);
    lines.push('<line x1="' + c.x + '%" y1="' + c.y + '%" x2="' + t.x + '%" y2="' + t.y + '%"></line>');
  }
  let html = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + lines.join('') + '</svg>';
  for (const c of cities) {
    const gov = govName(state, c), w = state.warnings.find(w => w.target === c.id);
    const leads = state.search.leads.filter(l => l.city === c.id).length;
    html += '<button type="button" class="h0-city-node faction-' + c.faction + ' ' + (inspectedCity === c.id ? 'inspected' : '') + '" style="left:' + c.x + '%;top:' + c.y + '%" data-city="' + c.id + '">' +
      '<b>' + c.name + '</b><small>' + factionName(c.faction) + ' · 兵 ' + c.troops + '</small>' +
      '<div class="node-tags">' + (c.faction === 'liu' ? '<span class="node-tag">太守 ' + gov + '</span>' : '<span class="node-tag danger">张宝/黄巾</span>') +
      (homeCity === c.id && c.faction === 'liu' ? '<span class="node-tag">发令城</span>' : '') +
      (leads ? '<span class="node-tag notice">线索 ' + leads + '</span>' : '') +
      (w ? '<span class="node-tag danger notice">月末遭袭</span>' : '') + '</div></button>';
  }
  $('city-labels').innerHTML = html;
  void mapView.render({kind:'world',cities,selected:inspectedCity});

  const c = C.getCity(state, inspectedCity) || cities[0], w = state.warnings.find(w => w.target === c.id);
  const def = C.defenseInfo(state, c.id).defensePower;
  const gov = govName(state, c);
  const allied = c.faction === 'liu';
  $('city-card').classList.toggle('enemy', !allied);
  $('city-detail').innerHTML = '<div class="city-card-top"><div class="city-emblem">' + icon('city') + '</div><div><h2>' + c.name + '</h2><small>' + factionName(c.faction) + ' · 太守 ' + esc(gov) + '</small></div><span>' + (allied ? '我方城池' : '敌方城池') + '</span></div>' +
    '<div class="city-essentials">' + [['驻军',c.troops],['府库',c.gold],['军粮',c.food]].map(([label,value]) => '<div><small>' + label + '</small><strong>' + Number(value).toLocaleString('zh-CN') + '</strong></div>').join('') + '</div>' +
    [['城防',c.defense],['训练',c.training],['民心',c.support]].map(([label,value]) => '<div class="city-meter"><small>' + label + '</small><span><i style="width:' + clamp(Number(value),0,100) + '%"></i></span><b>' + value + '</b></div>').join('') +
    '<div class="city-card-actions"><button type="button" ' + (state.activeBattle ? 'data-resume-battle' : 'data-open-drawer="' + (allied ? 'interior' : 'march') + '"') + '>' + (state.activeBattle ? '返回战场' : allied ? '治理城池' : c.id === 'ye' ? '查看出征' : '筹备出征') + '</button><button type="button" data-city-info="' + c.id + '">城池详情 ↗</button></div>' +
    (w ? '<p class="city-card-note">⚑ 月末将遭 ' + C.requireCity(state,w.from).name + ' 来袭 · 敌军战力 ' + w.power + '</p>' : '') +
    (c.id === 'ye' && !allied ? '<p class="city-card-note">邺城为敌军援兵来源，本章暂不可攻取。</p>' : '');
  $('city-detail').dataset.defense = String(def);
}

// ── 武将卡片与人才追踪 ──────────────────────────────────────────
function officerCard(o:Officer) {
  const lv = C.levelOf(o.experience), city = C.getCity(state, o.city), govHere = city?.governor === o.id;
  const ps = C.promotionStatus(state, o);
  const skillsAll = [...new Set([...o.equipped, ...o.skills.filter(s => B.ALLOWED[o.job]?.includes(s))])];
  const nextExp = lv < 50 ? C.cumExp(lv + 1) : 'MAX';
  const modTag = (k:Course) => o.courseMods[k] ? ' · 修习' + (o.courseMods[k] === 1 ? '①' : '②') : '';
  return '<article class="officer-card ' + (o.acted ? 'is-acted' : '') + ' ' + (govHere ? 'is-gov' : '') + '">' +
    '<div class="officer-top"><h3>' + o.name + ' <span class="job-badge">' + B.JOBS[o.job].name + '</span></h3><div class="officer-lv">Lv' + lv + '<small>经验 ' + o.experience + ' / ' + nextExp + '</small></div></div>' +
    '<div class="officer-meta">' + (city ? city.name : '撤退在途') + ' · ' + (o.acted ? '本月已行动' : '<span style="color:#91c8ad">本月可行动</span>') +
    (govHere ? ' · <span style="color:#d8b76f">本城太守</span>' : '') + (o.department ? ' · ' + DEPT_LABEL[o.department] : '') + ' · 勇名 ' + o.bravery + ' · 阵形 ' + B.FORMATIONS[o.formation].name + '</div>' +
    '<div class="officer-attrs">武 ' + o.str + '　统 ' + o.ldr + '　智 ' + o.int + '　魅 ' + o.cha + '　敏 ' + o.agi + '</div>' +
    '<div class="skill-chips">' + [0, 1, 2].map(i => {
      const id = o.equipped[i];
      if (id) return '<span class="skill-chip">' + B.SKILL_BOOK[id].name + '</span>';
      return '<span class="skill-chip muted">空主动槽</span>';
    }).join('') + skillsAll.filter(id => !o.equipped.includes(id)).map(id => '<span class="skill-chip muted" title="已学会但未装备（共3个主动槽）">' + B.SKILL_BOOK[id].name + '(未装)</span>').join('') + '</div>' +
    '<div class="course-chips">' + recordKeys(C.COURSES).map(k=>[k,C.COURSES[k]] as const).filter(([k, def]) => def.eligible(o.job) || o.courses[k].level).map(([k, def]) =>
      '<span class="course-chip">' + def.name + ' Lv' + o.courses[k].level + '(' + o.courses[k].exp + ')' + modTag(k) + '</span>'
    ).join('') + '</div>' +
    '<div class="officer-meta">统兵上限 ' + C.capacity(o) + ' · ' + esc(B.FORMATIONS[o.formation].desc) +
    (o.courses.short.level >= 1 && o.job === 'infantry' ? ' · 铁壁已学' : '') +
    (o.courses.riding.level >= 1 ? ' · 疾驰后可再移 ' + (o.courseMods.riding === 2 ? 2 : 1) + ' 格' : '') +
    (o.courses.archery.level >= 1 && o.job === 'archer' ? o.courseMods.archery === 1 ? ' · 箭雨 3×60%' : ' · 连射 2×80%' + (o.courseMods.archery === 2 ? ' · 穿云射程+1' : '') : '') +
    (o.courses.strategy.level >= 1 && o.job === 'mage' ? ' · 每回合技力+3' + (o.courseMods.strategy === 1 ? ' · 烈火' : o.courseMods.strategy === 2 ? ' · 回春' : '') : '') + '</div>' +
    '<div class="officer-actions">' +
      '<button type="button" data-equip="' + o.id + '">装配 / 阵形</button>' +
      (recordKeys(C.COURSES).some(k => o.courses[k].level >= 3) ? '<button type="button" data-mod="' + o.id + '">课程修习</button>' : '') +
      (o.job === 'cavalry' ? '<button type="button" data-promote="' + o.id + '" class="' + (ps.eligible ? 'glow' : '') + '">转职' + (ps.eligible ? ' ✓' : '') + '</button>' : '') +
    '</div>' +
    (ps.merit && ps.school && !ps.eligible ? '<div class="officer-meta" style="color:#778b85">突骑条件：Lv15+马铠（现Lv' + ps.merit.lv + '）或 Lv10+骑术Lv3（现Lv' + ps.school.lv + ' / 骑术Lv' + ps.school.ride + '）</div>' : '') +
    '</article>';
  }

function renderOfficers() {
  const mine = state.officers.filter(o => o.faction === 'liu');
  $('officer-grid').innerHTML = mine.map(officerCard).join('');

  const tian = C.getOfficer(state, 'tian'), cui = C.getOfficer(state, 'cui');
  let tianText = '', tianBtn = '';
  if (tian.faction === 'liu') tianText = '已入麾下（' + C.requireCity(state, tian.city).name + '）';
  else if (tian.discovered) { tianText = '已在涿郡发现，可花 200 金登用（执行者魅力≥60 或名声≥200；加入当月已行动）。'; tianBtn = '<button type="button" data-goto-hire="1">去登用</button>'; }
  else { tianText = '在涿郡搜索，最迟第 3 次找到田豫。'; tianBtn = '<button type="button" data-goto-search="1">去搜索</button>'; }

  let cuiHtml = '';
  if (C.canVisitCui(state)) {
    const opts = C.stationed(state, C.getCity(state, 'zhuo')).filter(o => !o.acted)
      .map(o => '<option value="' + o.id + '">' + o.name + '（魅力' + o.cha + '）</option>').join('');
    cuiHtml = '<span><b>崔琰可追访</b> · 在涿郡携礼 400 金 + 1 令 + 一名未行动武将行动，崔琰加入即本月已行动。</span><span style="display:flex;gap:6px;align-items:center;max-width:100%">' +
      (opts ? '<select id="cui-visitor" style="width:auto;padding:6px 8px">' + opts + '</select><button type="button" id="visit-cui-btn" style="padding:6px 10px;font-size:11px;white-space:nowrap">追访崔琰</button>' : '<em>涿郡暂无未行动武将可执行追访</em>') + '</span>';
  } else if (!cui.faction) {
    cuiHtml = '<span><b>崔琰（方士）</b> · ' + (state.side.closed ? '次月可在涿郡携礼 400 金追访。' : '二月救援成功可招募，错过后次月可追访。') + '</span>';
  }
  const track = $('recruit-track');
  track.innerHTML = (cuiHtml ? '<div class="recruit-row">' + cuiHtml + '</div>' : '') +
    (!tian.faction ? '<div class="recruit-row"><span><b>田豫（材官 · 统73智74）</b> · ' + tianText + '</span>' + tianBtn + '</div>' : '') +
    encounterRows();
  track.hidden = !track.childElementCount;
}

function encounterRows() {
  return state.search.leads.map(lead => {
    const def = C.ENCOUNTERS[lead.key], city = C.requireCity(state, lead.city);
    const rewards = Object.entries(def.rewards).map(([field, n]) => (field === 'fame' ? '名声' : FIELD_LABEL[field]) + ' +' + n).join(' · ');
    return '<div class="recruit-row encounter-row"><span><b>' + city.name + ' · ' + def.place + ' · ' + def.name +
      '</b><small>' + rewards + '</small></span><button type="button" data-encounter="' + lead.id + '">' + def.action + '</button></div>';
  }).join('');
}

function openEncounter(id:number) {
  const lead = state.search.leads.find(l => l.id === id);
  if (!lead) return;
  const def = C.ENCOUNTERS[lead.key], city = C.requireCity(state, lead.city);
  const officers = C.stationed(state, city).filter(o => !o.acted);
  openDialog('<div class="eyebrow">搜索线索 · ' + city.name + ' · ' + def.place + '</div><h2>' + def.action + '</h2>' +
    '<p>' + (lead.key === 'bandits' ? '派人清剿拦路盗贼，追回粮草。' : '派人请教名士，得到一次指点。名士不会加入队伍。') +
    '耗 1 令和当地一名武将本月的行动。</p>' +
    (officers.length ? '<label>执行武将<select id="lead-officer">' + officers.map(o =>
      '<option value="' + o.id + '">' + o.name + '</option>').join('') + '</select></label>' :
      '<p>当地暂无可用武将。可待下月再来，或先输送武将到此城。</p>') +
    '<div class="preview" id="lead-preview"></div><div class="dialog-actions"><button data-dialog="close">稍后再办</button>' +
    '<button class="primary" id="lead-confirm">确认' + def.action + '</button></div>');
  const command = (): CommandOf<'encounter'> => ({ type: 'encounter', lead: id, city: city.id, officer: $('lead-officer')?.value ?? '' });
  const preview = () => {
    const p = C.preview(state, command());
    $('lead-preview').textContent = p.message;
    $('lead-confirm').disabled = !p.ok;
  };
  if ($('lead-officer')) $('lead-officer').onchange = preview;
  preview();
  $('lead-confirm').onclick = () => { if (dispatch(command())) closeDialog(); };
}

// ── 政令表单 ────────────────────────────────────────────────────
function switchTab(nextTab:Tab) {
  tab = nextTab; draft = {};
  ui.visitMode = false;
  if (nextTab === 'interior' && (ui.action === 'visitCui' || C.ACTIONS[ui.action]?.department !== 'interior')) ui.action = 'farm';
  if (nextTab === 'military' && (ui.action==='visitCui' || C.ACTIONS[ui.action]?.department !== 'military' || !['recruit', 'train', 'transfer', 'learnFormation'].includes(ui.action))) ui.action = 'recruit';
  if (nextTab === 'personnel') ui.action = ui.personnelAction || 'search';
  renderCommandPanel();
}

function officerSelectHtml(name:string,officers:Officer[],selectedId?:string,allowBlank=false) {
  return '<select name="' + name + '"' + (name === 'officer' ? ' data-rerender="maybe"' : '') + '>' +
    (allowBlank ? '<option value="">— 不编入 —</option>' : '') +
    officers.map(o => '<option value="' + o.id + '" ' + ((selectedId || '') === o.id ? 'selected' : '') + (o.acted ? ' disabled' : '') + '>' + o.name + ' · ' + B.JOBS[o.job].name + (o.acted ? '（已行动）' : '') + '</option>').join('') + '</select>';
}

function renderCommandPanel() {
  const fc = C.friendly(state);
  if (!fc.some(c => c.id === homeCity)) homeCity = fc[0]?.id || 'zhuo';
  if (ui.action === 'visitCui' && (homeCity !== 'zhuo' || !C.canVisitCui(state))) {
    ui.action = ui.personnelAction = 'search'; draft = {};
  }
  $('home-select').innerHTML = fc.map(c => '<option value="' + c.id + '" ' + (c.id === homeCity ? 'selected' : '') + '>' + c.name + '（兵' + c.troops + '·训' + c.training + '）</option>').join('') + (fc.length ? '' : '<option>无城池</option>');
  $('home-select').disabled = !fc.length;
  document.querySelectorAll<HTMLButtonElement>('#cmd-tabs button').forEach(b => b.classList.toggle('current', b.dataset.tab === tab));

  const home = C.getCity(state, homeCity);
  const local = home ? C.stationed(state, home) : [];
  const avail = local.filter(o => !o.acted);
  let html = '';

  if (tab === 'interior' || tab === 'military') {
    const keys:Action[] = tab === 'interior' ? ['farm', 'commerce', 'repair', 'patrol', 'tax', 'buy', 'sell'] : ['recruit', 'train', 'transfer', 'learnFormation'];
    if (ui.action==='visitCui'||!keys.includes(ui.action)) ui.action = keys[0];
    const def = C.ACTIONS[ui.action];
    html += '<div class="action-pills">' + keys.map(k => '<button type="button" data-act="' + k + '" class="' + (ui.action === k ? 'current' : '') + '">' + C.ACTIONS[k].name + '</button>').join('') + '</div>';
    html += '<div class="form-hint">' + def.desc + '（耗 1 令及本月行动）</div>';
    html += '<div class="form-block"><label class="lbl">执行武将</label>' + officerSelectHtml('officer', local, draft.officer || avail[0]?.id) + '</div>';
    if (ui.action === 'learnFormation') {
      const cur = C.getOfficer(state, draft.officer || avail[0]?.id);
      html += '<div class="form-block"><label class="lbl">学习阵形（120金 + 1令，学会后自动设为当前阵形）</label><select name="formation">' +
        recordKeys(B.FORMATIONS).map(f => '<option value="' + f + '" ' + (draft.formation === f ? 'selected' : '') + '>' + B.FORMATIONS[f].name + '：' + B.FORMATIONS[f].desc + (cur?.formations.includes(f) ? '（已掌握）' : '') + '</option>').join('') + '</select></div>';
    }
    if (ui.action === 'transfer') {
      const targets = home ? home.neighbors.map(id => C.requireCity(state, id)).filter(c => c.faction === 'liu') : [];
      html += '<div class="form-block"><label class="lbl">目标相邻我方城</label>' + (targets.length ? '<select name="target">' + targets.map(c => '<option value="' + c.id + '">' + c.name + '（驻兵' + c.troops + '·训练' + c.training + '）</option>').join('') + '</select>' : '<div class="form-hint">本城当前无相邻的我方城市（平原攻克后可在涿郡与平原间互输）。</div>') + '</div>' +
        '<div class="det-grid"><div class="form-block"><label class="lbl">输送金</label><input type="number" name="tgold" min="0" step="50" value="' + (draft.tgold ?? 0) + '"></div>' +
        '<div class="form-block"><label class="lbl">输送粮</label><input type="number" name="tfood" min="0" step="50" value="' + (draft.tfood ?? 0) + '"></div></div>' +
        '<div class="form-block"><label class="lbl">输送兵员（另耗运费粮⌈兵/20⌉）</label><input type="number" name="ttroops" min="0" step="1" value="' + (draft.ttroops ?? 800) + '"></div>' +
        '<label class="radio-card"><input type="checkbox" name="moveOfficer" ' + (draft.moveOfficer ? 'checked' : '') + '>执行武将随军同迁（不另耗粮；若为本城太守则卸任且入城后仍执行本月行动）</label>';
    }
  } else if (tab === 'academy') {
    html += '<div class="form-block"><div class="lbl">选择课程（1–2 人同城共上，共用 1 令，各付学费各耗本人行动）</div>' +
      recordKeys(C.COURSES).map(k=>[k,C.COURSES[k]] as const).map(([k, def]) => '<label class="radio-card"><input type="radio" name="course" value="' + k + '" data-rerender="1" ' + (ui.course === k ? 'checked' : '') + '><b>' + def.name + '</b><small>' + def.first + '</small></label>').join('') + '</div>';
    const course = ui.course;
    const defaultStudents = Array.isArray(draft.students) ? draft.students : (() => { const f = local.find(o => !o.acted && C.coursePreview(o, course).ok); return f ? [f.id] : []; })();
    html += '<div class="form-block"><div class="lbl">勾选学生（最多 2 人，不符条件者已置灰）</div>';
    for (const o of local) {
      const p = C.coursePreview(o, course), st = o.courses[course];
      const disabled = !p.ok || o.acted;
      html += '<label class="radio-card ' + (disabled ? 'disabled' : '') + '"><input type="checkbox" name="student" value="' + o.id + '" ' + (defaultStudents.includes(o.id) ? 'checked' : '') + ' ' + (disabled ? 'disabled' : '') + '>' +
        '<b>' + o.name + '</b> · ' + B.JOBS[o.job].name + ' · 当前' + C.COURSES[course].name + ' Lv' + st.level + '(' + st.exp + ')' +
        '<small>' + (o.acted ? '本月已行动，不可再上课' : p.ok ? '学费 ' + p.fee + ' 金：' + p.gain : p.message) + '</small></label>';
    }
    html += '</div>' + details('study', '学费、进度与修习', '<p>' + C.COURSES[course].desc +
      '</p><p>首课 150 金，之后每课 200 金。每课 +110 熟练，首课即获能力。第三课达到 Lv3，可在武将卡上免费切换修习方向。</p>');
  } else if (tab === 'personnel') {
    const pKeys:Action[] = ['search', 'hire', 'appoint', 'rank'];
    if (ui.action !== 'visitCui' && !pKeys.includes(ui.action)) ui.action = 'search';
    html += '<div class="action-pills">' + pKeys.map(k => '<button type="button" data-act="' + k + '" class="' + (ui.action === k ? 'current' : '') + '">' + C.ACTIONS[k].name + '</button>').join('') +
      (C.canVisitCui(state) ? '<button type="button" data-act="visitCui" class="' + (ui.action === 'visitCui' ? 'current' : '') + '">追访崔琰</button>' : '') + '</div>';
    if (ui.action === 'visitCui') {
      const zhuo = C.getCity(state, 'zhuo'), zLocal = C.stationed(state, zhuo).filter(o => !o.acted);
      html += '<div class="form-hint">支线关闭/放弃/过期后的次月起，可在涿郡花 400 金携礼追访崔琰。崔琰入队即本月已行动，下月才能出征（不占原救援经验名单）。</div>' +
        '<div class="form-block"><label class="lbl">追访执行人（须在涿郡且本月未行动）</label><select name="officer">' +
        (zLocal.length ? zLocal.map(o => '<option value="' + o.id + '" ' + ((draft.officer || zLocal[0].id) === o.id ? 'selected' : '') + '>' + o.name + '（魅力' + o.cha + '）</option>').join('') : '<option value="">无可用武将</option>') + '</select></div>';
    } else {
      const def = C.ACTIONS[ui.action];
      html += '<div class="form-hint">' + def.desc + '</div>' +
        '<div class="form-block"><label class="lbl">执行武将</label>' + officerSelectHtml('officer', local, draft.officer || avail[0]?.id) + '</div>';
      if (ui.action === 'search') {
        const last = state.search.last;
        if (last?.city === homeCity && last.tick === state.tick) {
          html += '<div class="search-result" role="status"><b>第 ' + last.id + ' 次搜索</b> ' + esc(last.message) +
            (last.kind === 'talent' ? ' <button type="button" data-goto-hire="1">去登用</button>' : '') + '</div>';
        }
        if (state.search.leads.length) html += '<div class="search-leads"><b>待办线索</b>' + encounterRows() + '</div>';
      } else if (ui.action === 'hire') {
        const candidates = state.officers.filter(o => !o.faction && !o.special && o.discovered && o.city === homeCity);
        html += '<div class="form-block"><label class="lbl">在野人才</label><select name="person">' +
          (candidates.length ? candidates.map(p => '<option value="' + p.id + '">' + p.name + (p.discovered ? '（已发现）' : '（未发现，需先搜索）') + '</option>').join('') : '<option value="">本城暂无已发现的在野人才</option>') + '</select></div>';
      } else if (ui.action === 'appoint') {
        html += '<div class="form-block"><label class="lbl">任免项目</label><select name="role">' +
          [['governor', '任命自己为本城太守'], ['', '卸任担当（无加成）'], ['interior', '内政担当（开垦/经商/筑城/巡察等+2）'], ['military', '军事担当（训练额外+2）'], ['personnel', '人事担当（搜索/登用效率）']].map(([v, l]) => '<option value="' + v + '" ' + ((draft.role ?? 'governor') === v ? 'selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
          '<div class="form-hint">太守本人留在本城上课或办理政务时，仍享政治税收加成；一旦随军出征或输送迁离立即卸任，回城不自动复任。</div>';
      }
    }
  } else if (tab === 'march') {
    const missions = C.missionOptions(state, homeCity);
    if (!missions.some(m => m.kind === ui.kind && m.open)) ui.kind = missions.find(m => m.open)?.kind || 'siege';
    html += '<div class="form-block">' + missions.map(m =>
      '<label class="radio-card ' + (!m.open ? 'disabled' : '') + '"><input type="radio" name="mission" value="' + m.kind + '" data-rerender="1" ' + (ui.kind === m.kind ? 'checked' : '') + ' ' + (!m.open ? 'disabled' : '') + '>' +
      '<b>' + m.name + '</b><small>' + (m.open ? m.short : m.reason) + '</small></label>').join('') + '</div>';
    const mission = missions.find(m => m.kind === ui.kind);

    const detDraft = (i:number) => {
      const raw = draft[`off_${i}`];
      const officerId = raw !== undefined ? raw : (i === 0 ? (avail[0]?.id || '') : '');
      const o = C.getOfficer(state, officerId);
      return { officerId: o ? o.id : officerId, troops: draft[`tr_${i}`] ?? 1200, formation: draft[`fm_${i}`] };
    };
    html += '<div class="march-tools" role="group" aria-label="一键编成">' +
      Object.entries(Auto.TEMPLATES).map(([id, def]) => '<button type="button" data-march-template="' + id + '" ' +
        (mission?.open && avail.length ? '' : 'disabled') + '>' + def.name + '<small>' + def.count + ' 队 × ' + def.troops + '</small></button>').join('') + '</div>' +
      '<div class="march-caption">一键填表，可再调整。兵粮不足时自动缩编，每队至少 500 兵。</div>';
    for (let i = 0; i < 3; i++) {
      const d = detDraft(i), o = C.getOfficer(state, d.officerId);
      const opts = local.map(p => '<option value="' + p.id + '" ' + (d.officerId === p.id ? 'selected' : '') + (p.acted ? ' disabled' : '') + '>' + p.name + (p.acted ? '（已行动）' : '') + '</option>').join('');
      const fmOptions:Formation[] = o ? o.formations : ['square'];
      const selFm = o && d.formation && fmOptions.includes(d.formation) ? d.formation : (o ? o.formation : 'square');
      const maxCap = o ? C.capacity(o) : 1600;
      html += '<div class="det-row"><div class="det-row-top"><span>第 ' + (i + 1) + ' 队' + (i === 0 ? '（默认主将）' : '') + '</span><small style="font-size:10px;color:#95a6a4">上限 ' + maxCap + '</small></div>' +
        '<div class="det-grid"><select name="off_' + i + '" aria-label="第' + (i + 1) + '队武将" data-march-officer="' + i + '">' + (i > 0 ? '<option value="" ' + (!d.officerId ? 'selected' : '') + '>— 不编入 —</option>' : '') + opts + '</select>' +
        '<input type="number" name="tr_' + i + '" min="0" step="1" value="' + esc(d.troops) + '" aria-label="第' + (i + 1) + '队兵力"></div>' +
        '<select aria-label="第' + (i + 1) + '队阵形" name="fm_' + i + '" style="margin-top:5px">' + fmOptions.map(f => '<option value="' + f + '" ' + (selFm === f ? 'selected' : '') + '>' + B.FORMATIONS[f].name + '（' + B.FORMATIONS[f].desc + '）</option>').join('') + '</select></div>';
    }
    html += '<div class="march-command"><label for="march-commander">主将</label><select name="commander" id="march-commander"></select>' +
      '<button type="button" id="simulate-march-btn" aria-controls="march-simulation">推演此编成</button></div>' +
      '<div id="march-simulation" class="march-simulation" aria-live="polite"></div>';
  }

  $('execute-btn').textContent = tab === 'march' ? '出征 →' : tab === 'academy' ? '确认上课' :
    ui.action === 'search' ? '搜索 · 80 金' : ui.action === 'visitCui' ? '追访崔琰 · 400 金' : '执行命令';
  $('command-fields').innerHTML = html;
  if (tab === 'march') syncMarchCommanderOptions();
  updateCommandPreview();
}

function syncDraftFromDom() {
  const root = $('command-fields');
  for (const el of root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input[name], select[name]')) {
    if (el.name==='student'||(el instanceof HTMLInputElement && el.type==='radio' && !el.checked)) continue;
    if (el.name==='moveOfficer' && el instanceof HTMLInputElement) draft.moveOfficer=el.checked;
    else if(el.name==='formation') draft.formation=el.value as Formation;
    else if(el.name==='role') draft.role=el.value as Policy['role'];
    else if(['officer','commander','target','person','tgold','tfood','ttroops'].includes(el.name)) Object.assign(draft,{[el.name]:el.value});
    else if (/^(off|tr|fm)_[0-2]$/.test(el.name)) Object.assign(draft,{[el.name]:el.value});
  }
  if (root.querySelector<HTMLInputElement>('input[name="student"]')) draft.students = [...root.querySelectorAll<HTMLInputElement>('input[name="student"]:checked')].map(x => x.value);
}

function syncMarchCommanderOptions() {
  const sel = $('march-commander'); if (!sel) return;
  const ids = [0, 1, 2].map(i => {
    const v = $('command-fields').querySelector<HTMLSelectElement>('[name="off_' + i + '"]')?.value || draft[`off_${i}`] || '';
    return v;
  }).filter(Boolean);
  const unique = [...new Set(ids)];
  const prev = draft.commander;
  sel.innerHTML = unique.map(id => '<option value="' + id + '" ' + ((prev && unique.includes(prev) ? prev : unique[0]) === id ? 'selected' : '') + '>' + (C.getOfficer(state, id)?.name || id) + '</option>').join('');
}

function buildCommand():Policy|Launch|CommandOf<'study'|'visitCui'> {
  syncDraftFromDom();
  const home = homeCity;
  if (tab === 'interior' && ui.action!=='visitCui') {
    const c:Policy = { type: ui.action, city: home, officer: draft.officer || '' };
    return c;
  }
  if (tab === 'military' && ui.action!=='visitCui') {
    const c:Policy = { type: ui.action, city: home, officer: draft.officer || '' };
    if (ui.action === 'learnFormation') c.formation = draft.formation || 'fish';
    if (ui.action === 'transfer') {
      c.target = draft.target || '';
      c.gold = Number(draft.tgold || 0); c.food = Number(draft.tfood || 0); c.troops = Number(draft.ttroops || 0);
      c.moveOfficer = !!draft.moveOfficer;
    }
    return c;
  }
  if (tab === 'academy') return { type: 'study', city: home, course: ui.course, students: draft.students || [] };
  if (tab === 'personnel') {
    if (ui.action === 'visitCui') return { type: 'visitCui', city: 'zhuo', officer: draft.officer || '' };
    const c:Policy = { type: ui.action, city: home, officer: draft.officer || '' };
    if (ui.action === 'hire') c.person = draft.person || '';
    if (ui.action === 'appoint') c.role = draft.role ?? 'governor';
    return c;
  }
  // march
  const detachments = [];
  for (let i = 0; i < 3; i++) {
    const off = $('command-fields').querySelector<HTMLSelectElement>('[name="off_' + i + '"]')?.value ?? draft[`off_${i}`] ?? '';
    const tr = Number($('command-fields').querySelector<HTMLSelectElement>('[name="tr_' + i + '"]')?.value ?? draft[`tr_${i}`] ?? 1200);
    const fm = draft[`fm_${i}`] ?? 'square';
    if (off) detachments.push({ officer: off, troops: tr, formation: fm });
  }
  syncMarchCommanderOptions();
  const commander = $('march-commander')?.value || detachments[0]?.officer || '';
  draft.commander = commander;
  return { type: 'launch', kind: ui.kind, city: home, target: 'pingyuan', commander, detachments };
}

function fillMarch(id:Auto.Template) {
  try {
    const plan = Auto.marchTemplate(state, homeCity, ui.kind, id);
    draft = { commander: plan.commander };
    plan.detachments.forEach((d, i) => {
      draft[`off_${i}`] = d.officer;
      draft[`tr_${i}`] = d.troops;
      draft[`fm_${i}`] = d.formation;
    });
    renderCommandPanel();
    const preset = Auto.TEMPLATES[id];
    const reduced = plan.detachments.length < preset.count || plan.detachments.some(d => d.troops < preset.troops);
    toast(preset.name + (reduced ? '已按可用武将、兵粮缩编。' : '已填入。') + '可微调或推演，尚未出兵。');
  } catch (e) { toast(errorText(e)); }
}

let forecast:AbortController|undefined;
async function simulateMarch() {
  forecast?.abort();
  const job=forecast=new AbortController();
  const button=$('simulate-march-btn');
  button.disabled=true;
  const box = $('march-simulation');
  try {
    const cmd = buildCommand();
    rule(cmd.type==='launch','请选择出征任务。');
    box.textContent='正在推演战局…';
    const result = await compute({kind:'forecast',input:{state,command:cmd}},job.signal);
    if(job.signal.aborted||!box.isConnected)return;
    const { report, round, sent, foodCost, homeTroops, orders, available, counter } = result;
    const risk = !report.won || (counter && !counter.held);
    const title = report.won ? (counter ? '攻克平原' : '任务成功') : '任务失利';
    const detail = report.detachments.map(d => esc(d.name) + ' ' + d.sent + ' → ' + d.returned).join('　');
    const destination = counter ? '进驻平原' : '回涿郡';
    const hint = counter ? (counter.held ? '自动守住，守后剩 ' + counter.remaining + ' 兵' :
      '自动失守，还差 ' + counter.shortfall + ' 兵（按当前训练）') :
      report.won ? (report.kind === 'rescue' ? '崔琰加入，次月可用。' : '下次攻城援军延后两回合。') : esc(report.reason);
    box.innerHTML = '<section class="sim-result' + (risk ? ' risky' : '') + '">' +
      '<header><b>第 ' + round + ' 回合 · ' + title + '</b><span>机器人推演</span></header>' +
      '<div class="sim-numbers"><span>出兵<strong>' + sent + '</strong></span><span>预计归队<strong>' + report.survivors +
      '</strong></span><span>折损<strong>' + (sent - report.survivors) + '</strong></span><span>耗粮<strong>' + foodCost + '</strong></span></div>' +
      '<p>' + destination + ' · ' + detail + '</p>' +
      (counter ? '<p>' + counter.date + '末反攻 <b>' + counter.power + '</b> · 守备 <b>' + counter.defensePower +
        '</b> · ' + (counter.margin >= 0 ? '富余 ' : '缺口 ') + Math.abs(counter.margin) + ' 战力</p>' : '') +
      '<p class="sim-verdict">' + hint + '</p><p>涿郡余 ' + homeTroops + ' 兵 · 余 ' + orders + ' 令 · 可行动 ' +
      (available.map(esc).join('、') || '无人') + '</p>' +
      '<small>试打一局，不扣资源。' + (counter ? '假设不补防，自动结算。输送混训和亲自守城会改变结果。' : '实际结果取决于战场指挥。') + '</small></section>';
    box.scrollIntoView({ block: 'nearest' });
  } catch (e) { if(!job.signal.aborted)box.textContent = errorText(e); }
  finally{if(forecast===job){button.disabled=false;forecast=undefined;}}
}

function marchForecast(c:Launch) {
  const home = C.requireCity(state, c.city);
  const total = c.detachments.reduce((a, d) => a + (d.troops || 0), 0), foodCost = Math.ceil(total / 5);
  const fieldHp = c.detachments.reduce((sum, d) => sum + Math.round((d.troops || 0) * (0.6 + home.training / 200)), 0);
  const lines = [];
  lines.push('<b>① 钱粮与战力预估</b>：总出兵 ' + total + ' / 本城驻兵 ' + home.troops + '（出发后余 ' + (home.troops - total) + '）；军粮耗 <b>' + foodCost + '</b>（⌈兵/5⌉，另扣 1 令）。战场初始 HP 合计约 <b>' + fieldHp + '</b>（各队按兵×(0.6+出发城训练/200)四舍五入）。');
  const govWarn = c.detachments.some(d => d.officer === home.governor) ? ' <span class="warn">注意：太守随军出征将自动卸任，回城不自动复任！</span>' : '';
  if (c.kind === 'siege') {
    const py = C.getCity(state, 'pingyuan');
    const totHp = Math.max(600, Math.round(py.troops * (0.6 + py.training / 200) * (1 + py.defense / 200)));
    const bossHp = Math.round(totHp * 0.6), guardHp = totHp - bossHp;
    const delay = state.grainDelayReady;
    lines.push('<b>② 平原城防与敌军 HP</b>：张宝 <b>' + bossHp + '</b> HP（鱼鳞阵、焦热2格策略、危急隔回合自愈，驻守内城不出）+ 城门材官 <b>' + guardHp + '</b> HP（方圆阵、带突刺，守(9,6)正门）。城墙阻移动不阻射击，北门(9,2)与正门(9,6)均可通行并计入驻守破门。' + govWarn);
    lines.push('<b>③ 邺城援军时点</b>：' + (delay ? '<span style="color:#91c8ad">断粮延迟生效：第 4 敌方相位抵达、第 5 相位主动出手</span>' : '默认：第 2 敌方相位抵达、第 3 相位主动出手') +
      '。入口 ' + xy(10, 2) + '（备用 ' + xy(12, 5) + '），两格均被占会顺延一轮；到场当相位不移动/攻击/反击。' + (delay ? ' <span class="warn">确认出兵即消耗延迟凭证，胜败皆消耗、仅生效一次！</span>' : ''));
    const aliveUnspent = !state.side.closed ? ' <span class="warn">本次确认攻城会立即关闭尚未出发的二月支线！</span>' : '';
    lines.push('<span class="warn">提醒：攻下平原后参战者与归队兵全部迁入平原并沿用出发城训练，城防−10；次月月初锁定邺城反攻（约邺城兵×1.1）。</span>' + aliveUnspent);
  } else if (c.kind === 'rescue') {
    lines.push('<b>② 战场规则</b>：护送乡亲从 ' + xy(2, 4) + ' 沿第 5 行抵 ' + xy(10, 4) + '（6回合内）。每我方相位可下令乡亲前进一次（东进最多2格，遇敌或不可通行格停）。敌方相位末乡亲四邻有未动摇敌人且无友军掩护记 1 次失护，<b>连续 2 次失护即败</b>（有我军掩护即清零）。' + govWarn);
    lines.push('<b>③ 成败后果</b>：出发立即关闭「断敌粮道」（无论胜败）。胜利：崔琰当月加入涿郡（已行动，不领本战经验），出战者首胜经验 180/勇名+40，后备 108。失败：崔琰次月起仍可 400 金追访。');
  } else if (c.kind === 'intercept') {
    lines.push('<b>② 战场规则</b>：两辆粮车沿各自路线每敌方相位移动 2 点（甲走桥线 y=6、乙经浅滩 y=9），任一车到最西列 x=0 立即判负（限 8 回合）。粮车格无占格碰撞但可被人墙挡停；接管需相邻且车旁无未动摇敌护卫。' + govWarn);
    lines.push('<b>③ 成败后果</b>：出发立即关闭「乡里救援」（无论胜败）。胜利得「下次攻平原援军延迟」凭证（第4抵达/第5出手，确认攻平原出兵时消耗）+ 首胜经验 180/勇名+40；若完整接管至少一车额外记支目标达成（两车全击破也判胜，但无完整接管支目标）。');
  }
  return lines.join('<br>');
}

function updateCommandPreview() {
  forecast?.abort();forecast=undefined;
  const box = $('command-preview'), btn = $('execute-btn');
  if (!box || !btn) return;
  let c;
  try { c = buildCommand(); } catch (e) { box.innerHTML = '<span style="color:#df8c78">' + esc(errorText(e)) + '</span>'; btn.disabled = true; return; }
  if (state.status !== 'playing' || state.activeBattle) { box.textContent = '当前不可下达战略命令。'; btn.disabled = true; return; }
  const p = C.preview(state, c);
  if (c.type === 'launch') {
    $('simulate-march-btn').disabled = !p.ok;
    $('march-simulation').replaceChildren();
  }
  const home = C.requireCity(state, c.city);
  let extra = '';
  if (c.type === 'study') {
    const students = c.students.map(id => C.getOfficer(state, id)).filter(o=>o!==undefined);
    const fee = students.reduce((sum, o) => sum + (C.coursePreview(o, c.course).fee || 0), 0);
    extra = '<div class="cost-line">学费合计 ' + fee + ' 金 + 命令 1 条' + (home ? '（' + home.name + '现有金 ' + home.gold + '）' : '') + '</div>';
    extra += students.map(o => '<div style="margin:3px 0;color:#c7d5cc">' + o.name + '：' + (C.coursePreview(o, c.course).gain || C.coursePreview(o, c.course).message) + '</div>').join('');
  } else if (c.type === 'launch') {
    const used = c.detachments.map(d => d.officer);
    const available = C.stationed(state, home).filter(o => !o.acted && !used.includes(o.id));
    const total = c.detachments.reduce((sum, d) => sum + d.troops, 0);
    const mission = C.missionOptions(state, homeCity).find(m => m.kind === c.kind);
    extra = (p.ok ? '<div class="march-summary">出兵 <b>' + total + '</b> · 耗粮 <b>' + Math.ceil(total / 5) +
      '</b> · 留城可行动 ' + (available.map(o => o.name).join('、') || '无人') + '</div>' : '') +
      (mission?.open && !state.side.closed ? '<div class="march-risk">' + mission.closeNote + '</div>' : '') +
      details('march', '任务详情与战场规则', '<div class="forecast-box">' + marchForecast(c) + '</div>');
  }
  if (p.guard) {
    const g = p.guard;
    extra += '<div class="warn-item ' + (g.margin >= 0 ? 'ok' : '') + '">执行后 · 平原 ' + g.troops + ' 兵，训练 ' + g.training + '，城防 ' + g.defense +
      '<br>守备 <b>' + g.defensePower + '</b> / ' + (g.locked ? '本月来袭 ' : '预计次月来袭 ') + g.power + ' · ' +
      (g.margin >= 0 ? '自动可守，富余 ' + g.margin + ' 战力' : '自动失守，仍差 ' + (-g.margin) + ' 战力') + '</div>';
  }
  if (p.ok) {
    const changes = p.changes.map(ch => C.requireCity(state, ch.city).name + ' · ' + FIELD_LABEL[ch.field] + ' ' + ch.before + ' → <b>' + ch.after + '</b>').join('；');
    box.innerHTML = '<div style="color:#b9d4c4">✓ 可执行</div>' + (changes ? '<div style="margin-top:4px">' + changes + '</div>' : '') +
      '<div style="margin-top:4px;color:#95a6a4">命令：' + p.orders + ' 条' + (p.fameDelta ? ' · 名声 ' + (p.fameDelta > 0 ? '+' : '') + p.fameDelta : '') + '</div>' + extra;
    btn.disabled = false;
  } else {
    box.innerHTML = '<span style="color:#df8c78">✕ ' + esc(p.message) + '</span>' + extra;
    btn.disabled = true;
  }
}

// ── 右侧军情与日志 ──────────────────────────────────────────────
function renderWarningsAndLog() {
  let html = '';
  for (const w of state.warnings) {
    const info = C.defenseInfo(state, w.target, w.power);
    html += '<div class="warn-item ' + (info.margin >= 0 ? 'ok' : '') + '"><b>⚔ 月末来袭预告</b>：' + C.requireCity(state, w.from).name + ' → ' + C.requireCity(state, w.target).name + '<br>' +
      '来袭战力 <b>' + w.power + '</b>（月初锁定值）。自动守城需「守备 = 兵×(1+训练/100+城防/200) ≥ ' + w.power + '」。<br>' +
      '当前守备 <b>' + info.defensePower + '</b>（兵 ' + info.troops + ' · 训练 ' + info.training + ' · 城防 ' + info.defense + '）：' +
      (info.margin >= 0 ? '<span style="color:#91c8ad">富余 +' + info.margin + '，按规则可守住（损兵≤300、名声+10）</span>' : '<span style="color:#df8c78">缺口 ' + (-info.margin) + '，至少需约 ' + info.needTroops + ' 兵（补 ' + Math.max(0, info.needTroops - info.troops) + ' 兵，未计混训稀释）</span>') + '</div>';
  }
  if (!state.warnings.length) {
    const py = C.getCity(state, 'pingyuan');
    html += '<div class="form-hint">当前无已锁定来袭预告。' +
      (py.faction === 'yellow' ? '平原黄巾现有 ' + py.troops + ' 兵（每月末+120）；四月起每三个月月初若久拖未取平原，将预告攻涿郡。' : '平原已属我方。') +
      ' 邺城现有 ' + C.getCity(state, 'ye').troops + ' 兵（H0 中作为反攻与援军来源，不可直接攻打）。</div>';
  }
  $('warning-box').innerHTML = html;

  $('campaign-log').innerHTML = state.log.slice(-80).reverse().map(l =>
    '<p class="' + l.kind + '"><span>' + l.date.replace('184年', '') + '</span>' + esc(l.message) + '</p>').join('');
  $('campaign-log').scrollTop = 0;

  const availAll = state.officers.filter(o => o.faction === 'liu' && !o.acted).length;
  $('next-hint').textContent = '本月余 ' + state.orders + '/' + C.maxOrders(state) + ' 令 · 全势力未行动武将 ' + availAll + ' 人 · 装配、阵形切换与已解锁修习均免费不占令；回退可撤销上一步政令或结月。';
  $('undo-btn').disabled = !history.length || !!state.activeBattle || busy;
  const nm = state.month === 12 ? '次年1月' : monthName(state.month + 1);
  $('month-btn').textContent = state.status === 'lost' ? '本局已失败' : '结算并进入' + nm + ' →';
  $('month-btn').disabled = state.status !== 'playing' || !!state.activeBattle || busy;
}

// ── 装配 / 修习 / 转职 弹窗 ──────────────────────────────────────
function openEquipModal(id:string) {
  const o = C.getOfficer(state, id); if (!o) return;
  const pool = [...new Set([...o.skills, ...(B.ALLOWED[o.job] || []).filter(sk => o.skills.includes(sk))])];
  const allLearned = o.skills;
  void pool;
  const list = [...new Set(allLearned)];
  openDialog('<div class="eyebrow">免费整备 · 不占月令、不需未行动</div><h2>' + o.name + ' · 装配与阵形</h2>' +
    '<p>当前职业【' + B.JOBS[o.job].name + '】最多装备 <b>3 个主动技能</b>。普攻、防御、金创药、互动无需装备，战斗中始终可用。未装但已学会的技能不会出现在战内技能栏。</p>' +
    '<form id="equip-form"><fieldset><legend>勾选主动技能（最多3个）</legend>' +
    list.map(sk => {
      const allow = B.ALLOWED[o.job]?.includes(sk), checked = o.equipped.includes(sk);
      return '<label class="option-card"><input type="checkbox" name="eq" value="' + sk + '" ' + (checked ? 'checked' : '') + ' ' + (!allow ? 'disabled' : '') + '>' +
        '<div><b>' + B.SKILL_BOOK[sk].name + '</b>' + (!allow ? '（当前职业不可装备）' : '') + '<small>' + esc(B.skillDescription(o, sk)) + '</small></div></label>';
    }).join('') + '</fieldset>' +
    '<fieldset><legend>当前阵形（免费切换）</legend><select name="formation" style="width:100%;padding:10px">' +
    o.formations.map(f => '<option value="' + f + '" ' + (o.formation === f ? 'selected' : '') + '>' + B.FORMATIONS[f].name + '：' + B.FORMATIONS[f].desc + '</option>').join('') + '</select></fieldset>' +
    '<div class="dialog-actions"><button type="button" data-dialog="close">取消</button><button type="submit" class="primary">保存装配</button></div></form>');
  $('equip-form').addEventListener('change', e => {
    const checked = [...$('equip-form').querySelectorAll<HTMLInputElement>('input[name="eq"]:checked')];
    if (checked.length > 3) { if (e.target instanceof HTMLInputElement) e.target.checked=false; toast('主动技能最多装备 3 个。'); }
  });
  $('equip-form').onsubmit = e => {
    e.preventDefault();
    const equipped = [...$('equip-form').querySelectorAll<HTMLInputElement>('input[name="eq"]:checked')].map(x => x.value as Skill);
    const formation = $('equip-form').querySelector<HTMLSelectElement>('[name="formation"]')!.value as Formation;
    const ok = dispatch({ type: 'equip', officer: id, equipped, formation }, { toastText: o.name + ' 装配已更新（免费，下一场战斗生效）' });
    if (ok) closeDialog();
  };
}

function openModModal(id:string) {
  const o = C.getOfficer(state, id); if (!o) return;
  const courses = recordKeys(C.COURSES).filter(k => o.courses[k].level >= 3 && C.COURSES[k].eligible(o.job));
  openDialog('<div class="eyebrow">课程 Lv3 · 修习二选一</div><h2>' + o.name + ' · 课程修习方向</h2><p>修习选择免费、不占月令，可随时回来更换；同一时刻每门课生效一个修习方向。</p>' +
    '<form id="mod-form">' + courses.map(course => '<fieldset><legend>' + C.COURSES[course].name + '（当前修习：' + (o.courseMods[course] ? C.modLabel(course, o.courseMods[course]) : '未选') + '）</legend>' +
      ([1, 2] as const).map(m => '<label class="option-card"><input type="radio" name="mod_' + course + '" value="' + m + '" ' + ((o.courseMods[course] || 1) === m ? 'checked' : '') + '><span><b>' + C.modLabel(course, m) + '</b></span></label>').join('') + '</fieldset>').join('') +
    '<div class="dialog-actions"><button type="button" data-dialog="close">取消</button><button type="submit" class="primary">确定修习</button></div></form>');
  $('mod-form').onsubmit = e => {
    e.preventDefault();
    try {
      let next = state;
      for (const course of courses) {
        const m = Number($('mod-form').querySelector<HTMLInputElement>('input[name="mod_' + course + '"]:checked')!.value);
        rule(m===1||m===2,'请选择修习方向');
        next = C.command(next, { type: 'courseMod', officer: id, course, mod: m });
      }
      history.push(state); state = next; save(); closeDialog(); render();
      toast(o.name + ' 的课程修习已生效。');
    } catch (err) { toast(errorText(err)); }
  };
}

function openPromoteModal(id:string) {
  const o = C.getOfficer(state, id); if (!o) return;
  const ps = C.promotionStatus(state, o);
  if (!ps.merit) return;
  const check = (ok:boolean, label:string) => '<li class="' + (ok ? 'pass' : 'fail') + '">' + (ok ? '✓ ' : '✕ ') + label + '</li>';
  openDialog('<div class="eyebrow">兵种二阶 · 轻骑 → 突骑</div><h2>' + o.name + ' · 转职突骑</h2>' +
    '<p>转职在城内办理，免令、但要求本人本月未行动；不消耗本月行动。不可逆，H0 仅开放这一条二阶转职。转后：攻击系数 1.15→<b>1.25</b>、防御 0.90→<b>1.00</b>、移动力 6、保留全部等级/经验/阵形/已学技能与课程。</p>' +
    '<form id="promote-form">' +
    '<div class="promo-path ' + (ps.merit.ok ? 'ok' : '') + '"><label><input type="radio" name="path" value="merit" ' + (!ps.merit.ok && ps.school.ok ? 'disabled' : 'checked') + '> 战功路径（Lv15 + 马铠）</label><ul>' +
      check(ps.merit.lvOk, '等级 ≥ 15（当前 Lv' + ps.merit.lv + '）') + check(ps.merit.itemOk, '持有道具「马铠」（库存 ' + ps.merit.armor + '，转职消耗 1 件并永久记入个人凭证）') + '</ul></div>' +
    '<div class="promo-path ' + (ps.school.ok ? 'ok' : '') + '"><label><input type="radio" name="path" value="school" ' + (!ps.school.ok ? 'disabled' : (!ps.merit.ok ? 'checked' : '')) + '> 学堂路径（Lv10 + 骑术 Lv3，免道具）</label><ul>' +
      check(ps.school.lvOk, '等级 ≥ 10（当前 Lv' + ps.school.lv + '）') + check(ps.school.courseOk, '骑术课程 ≥ Lv3（当前 Lv' + ps.school.ride + '）') + '</ul></div>' +
    '<ul class="form-hint" style="list-style:none;padding:8px 10px">' + check(ps.cityOk, '武将在所属我方城池内') + check(ps.actionOk, '本人本月尚未行动（当前' + (ps.actionOk ? '未行动' : '已行动') + '）') + '</ul>' +
    '<p class="small-note">当前可装备池变化：' + (B.ALLOWED.cavalry.join(' / ')) + ' → ' + B.ALLOWED.tuji.join(' / ') + '（新开放「激励」，突骑自带基础技能已自动保留）。</p>' +
    '<div class="dialog-actions"><button type="button" data-dialog="close">关闭</button><button type="submit" class="primary" ' + (!ps.eligible ? 'disabled' : '') + '>确认转职为突骑</button></div></form>');
  $('promote-form').onsubmit = e => {
    e.preventDefault();
    const path = $('promote-form').querySelector<HTMLInputElement>('input[name="path"]:checked')?.value === 'merit' ? 'merit' : 'school';
    const ok = dispatch({ type: 'promote', officer: id, targetJob: 'tuji', path }, { toastText: o.name + ' 已转职为突骑！可点「装配」装上新开放技能' });
    if (ok) closeDialog();
  };
}

// ── 月末确认、重开、预设、导入导出、帮助 ──────────────────────────
function openMonthModal() {
  const lines = state.cities.filter(c => c.faction === 'liu').map(c => {
    const gov = C.getOfficer(state, c.governor), valid = gov && gov.faction === 'liu' && gov.city === c.id;
    const bonus = valid ? 1 + gov.politics / 300 : 1;
    const income = Math.round(c.commerce * 4 * (0.6 + c.order / 150) * bonus), eat = Math.ceil(c.troops / 20);
    return '<li><b>' + c.name + '</b>：预计税入 +' + income + ' 金（' + (valid ? gov.name + '太守 +' + Math.round((bonus - 1) * 100) + '%' : '无太守无加成') + '），驻兵耗粮 −' + eat + '，治安−1' + (c.food < eat ? ' <span style="color:#df8c78">（存粮不足！将缺粮：士气−15、民心−5）</span>' : '') + '</li>';
  }).join('');
  const warnLines = state.warnings.map(w => {
    const info = C.defenseInfo(state, w.target, w.power);
    return '<div class="warn-item ' + (info.margin >= 0 ? 'ok' : '') + '">' +
      C.requireCity(state, w.from).name + ' → ' + C.requireCity(state, w.target).name +
      ' · 守备 ' + info.defensePower + ' / 来袭 ' + w.power + ' · 自动结算' +
      (info.margin >= 0 ? '可守住' : '将失守，还差 ' + (info.needTroops - info.troops) + ' 兵') + '</div>';
  }).join('');
  const febClose = C.sideWindowOpen(state) ? '<p class="march-risk">二月结束后救援和截粮到期，次月可花 400 金追访崔琰。</p>' : '';
  const counter = state.warnings.find(w => w.kind === 'counterattack' && w.target === 'pingyuan');
  const roster = C.defenseRoster(state, counter);
  const defModeHtml = roster.length ? '<fieldset class="defense-mode"><legend>平原反攻 · 选择守城方式</legend>' +
    '<label class="option-card"><input type="radio" name="defmode" value="manual" checked><span><b>亲自指挥守城战</b>' +
    '<small>' + roster.map((d, i) => (i === 0 ? '主将 ' : '') + C.requireOfficer(state, d.officer).name + ' ' + d.troops + '兵').join(' · ') +
    '</small><small>击破张宝或守满 8 回合。主将撤退、敌方相位末丢城池格或主动弃城均会失守。免军粮和月令，按战场实损结算。</small></span></label>' +
    '<label class="option-card"><input type="radio" name="defmode" value="auto"><span><b>自动结算</b><small>守备达到来袭战力即守住，损兵最多 300，名声 +10。否则平原失守。</small></span></label></fieldset>' :
    counter ? '<p class="march-risk">平原需要驻兵和武将才能亲自守城，本次将自动结算。</p>' : '';
  const ledger = '<ul class="instructions">' + lines + '<li>下月武将行动刷新、命令补满，敌城增加 120 兵。</li></ul>';
  openDialog('<div class="eyebrow">月末结算确认</div><h2>结算 ' + C.date(state) + '？</h2>' +
    warnLines + febClose + defModeHtml + (warnLines ? details('ledger', '战前收支估算，按战后驻兵结账', ledger) : ledger) +
    '<div class="dialog-actions"><button data-dialog="close">再想想</button><button class="primary" data-dialog="confirm-month">确认结月 →</button></div>');
}

function openPresetModal() {
  const cards = [
    ['standard', '标准新局 · 正月', '完整体验：上课/内政/搜索或直接出兵，二月支线二选一，克平原并守次月反攻。'],
    ['feb-prep', '临战对照档 · 二月', '已真实执行正月刘备短兵（铁壁）、关羽骑术（疾驰再移1）与张飞训练并结月。两项支线正开放，适合直接测课程与支线互斥。'],
    ['counter', '反攻前夕 · 二月', '重兵已拿下平原。点「结算并进入3月」即可体验亲自守城，也可改选自动结算。'],
    ['courses', '射术与策略 · 六月', '已救出崔琰，简雍和崔琰的专属课程均达 Lv3。到武将卡选择修习，再编入队伍试招。'],
    ['promote-course', '学堂转职档 · 正月', '关羽、张飞 Lv10 且骑术 Lv3（未选修习）。测学堂免道具转突骑与 Lv3 修习二选一，不占月令。'],
    ['promote-merit', '战功转职档 · 正月', '关羽、张飞 Lv15，库存马铠×2。测战功道具路径转突骑、转后装配与城门突刺。'],
  ];
  openDialog('<div class="eyebrow">测试辅助 · 快速定位场景</div><h2>预设战局</h2><p>载入预设会开启一局新状态并替换当前自动存档（回退栈清空；建议先导出当前进度备份）。</p>' +
    '<div class="preset-grid">' + cards.map(([k, title, desc]) =>
      '<div class="preset-card"><h3>' + title + '</h3><p>' + desc + '</p><button type="button" class="' + (k === 'standard' ? 'primary ' : '') + 'wide" data-preset="' + k + '">载入此档</button></div>').join('') + '</div>' +
    '<div class="dialog-actions"><button type="button" data-dialog="close">关闭</button></div>');
}

function openIoModal() {
  openDialog('<div class="eyebrow">本机自动存档已开启 · 跨标签备份</div><h2>导入 / 导出</h2>' +
    '<p>每次政令、战斗行动、回退与结月都会自动存入本机浏览器（键名 <code>' + SAVE_KEY + '</code>，与战术 0.1 / 八城 0.2 完全隔离）。刷新或关闭页面后可继续。导出 JSON 可在另一台机器或浏览器导入。</p>' +
    '<div class="preset-grid">' +
    '<div class="preset-card"><h3>导出完整存档</h3><p>含战略状态、进行中的战斗、出发前快照与回退栈。</p><button type="button" class="wide primary" data-io="export-save">下载存档 JSON</button></div>' +
    '<div class="preset-card"><h3>导入存档</h3><p>选择本测试版导出的 JSON（或直接是 H0 战略状态对象）。</p><button type="button" class="wide" data-io="import-save">选择 JSON 文件…</button></div>' +
    '<div class="preset-card"><h3>导出复盘记录</h3><p>含战报、操作指令序列、事件去重表与 botAssisted 标记，供设计验收复盘。</p><button type="button" class="wide" data-io="export-report">下载复盘 JSON</button></div>' +
    '<div class="preset-card"><h3>导出文字纪事</h3><p>纯文本时间线（月份、城市收支、战斗写回摘要）。</p><button type="button" class="wide" data-io="export-text">下载文字纪事</button></div>' +
    '</div><div class="dialog-actions"><button type="button" data-dialog="close">关闭</button></div>');
}

function openHelpModal() {
  openDialog('<div class="eyebrow">汉末风暴 · PLAYTEST 0.3.1 · H0.1</div><h2>拿下平原，守住下一月。</h2>' +
    '<p class="dialog-lead">从涿郡起兵。每月先有 3 令，每将只能行动一次。可以现在直攻，也可以先上课练兵，等二月过河。</p>' +
    '<div class="help-flow"><b>整备</b> → <b>出征</b> → <b>补防</b> → <b>守城</b></div>' +
    details('help-order', '月令、上课与修习', '<p>名声每满 200，下月多 1 令，最多 6 令。太守留城可增加税入。出征或迁城会卸任。</p>' +
      '<p>同城同课 1–2 人合用 1 令，每人各付学费、占用当月行动。短兵学铁壁，骑术可疾驰后再移动，射术强化连射，策略每回合回复技力。Lv3 解锁两种修习，可免费切换。装配、切换已学阵形和转职均不占令。</p>') +
    details('help-search', '反复搜索与拜访', '<p>人事搜索每次花 80 金、1 令和一人行动。可能空手而归，也可能打听到人才、名士行踪或盗贼。到线索指定的城池派人拜访或剿匪，完成即从待办移除。已拜访的名士本局不再出现。崔琰仍通过救援或追访加入。</p>') +
    details('help-march', '支线选择与出征推演', '<p>在「出征」点一键编成，再点「推演此编成」试打一局，不花兵粮。预估的守备缺口按不补防、自动守城计算。</p>' +
      '<p>二月可救援招募崔琰，或截粮让攻城援军推迟两回合。任一任务出发即关闭另一条，直攻会同时放弃两条。错过崔琰可次月花 400 金追访。</p>') +
    details('help-counter', '攻城与反攻', '<p>在一处城门守到敌方相位末，并击破张宝，顺序不限。归队兵迁入平原，留将可输送补防。次月末可按守备战力自动结算，或亲自指挥，击破张宝或守满 8 回合。敌军占城池格到敌方相位末、主将撤退或主动弃城就会失守。</p>') +
    details('help-controls', '棋盘操作、回退与存档', '<p>选将后点蓝格移动，选技能再点高亮目标。疾驰先选落点。Z 回退一步，T 显示威胁，Esc 取消选招，1–3 快选武将。机器人代打会在战报中标记辅助。</p>' +
      '<p>进度在本机自动保存。可导出 JSON 备份，重试恢复到出征前或守城结月前。旧战术与八城入口使用各自的存档。</p>') +
    '<div class="dialog-actions"><button type="button" class="primary" data-dialog="close">' + (state.activeBattle ? '返回战场' : '开始治理 →') + '</button></div>');
}

// ── 战斗辅助与派发 ──────────────────────────────────────────────
const tac = () => state.activeBattle?.tactical || null;
const unit = () => { const t = tac(); return t ? t.units.find(u => u.id === selected && B.alive(u)) : null; };
const battleActive = () => { const t = tac(); return t && !busy && t.status === 'playing' && t.phase === 'player'; };
function withTactical(campState:CampaignState,tacticalState:BattleState,cmdRecord?:CampaignState['commands'][number]) {
  const n = C.clone(campState);
  rule(n.activeBattle,'战斗已结束。'); n.activeBattle.tactical = tacticalState;
  if (cmdRecord) n.commands.push(cmdRecord);
  return n;
}
function chooseUnit(id:string) {
  const t = tac(); const u = t?.units.find(x => x.id === id);
  if (!u || !B.alive(u)) return;
  selected = id; resetModes(); renderBattle();
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function focusBattle() {
  $('battle-fx').replaceChildren();
  const scroller = $('board-surface').parentElement;
  if (scroller) scroller.scrollLeft = tac()?.kind === 'defense' ? scroller.scrollWidth : 0;
  $('battle-view').scrollIntoView({ block: 'start' });
}

// 每次只比较相邻两个已结算画面。连射按实际总伤害跳字，反击和治疗分别落在对应格。
function battleEffects(before:BattleState|null,after:BattleState|null) {
  if (!before || !after || before.campaignBattleId !== after.campaignBattleId) return;
  const layer = $('battle-fx'), rect = layer.getBoundingClientRect();
  const tile = (u:Point) => $('board').querySelector('[data-x="' + u.x + '"][data-y="' + u.y + '"]');
  const show = (className:string, text:string, target?:Element) => {
    const el = document.createElement('span');
    el.className = className;
    el.textContent = text;
    if (target) {
      const cell = target.getBoundingClientRect();
      el.style.left = clamp(cell.left - rect.left + cell.width / 2, 24, rect.width - 24) + 'px';
      el.style.top = Math.max(34, cell.top - rect.top + cell.height / 3) + 'px';
    } else layer.querySelector('.skill-banner')?.remove();
    layer.append(el);
    el.addEventListener('animationend', () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 1100);
  };
  const action = after.commands.slice(before.commands.length).find(c => c.type === 'action');
  const actor = action && after.units.find(u => u.id === action.unit);
  if (actor && action.skill && action.skill !== 'attack') {
    show('skill-banner', actor.name + ' · ' + B.SKILL_BOOK[action.skill].name);
  }
  for (const u of after.units) {
    const prev = before.units.find(x => x.id === u.id);
    if (!prev) continue;
    const cell = tile(u), delta = u.hp - prev.hp;
    if (!cell) continue;
    if (delta) {
      show('hp-float ' + (delta > 0 ? 'heal' : 'damage') + (!B.alive(u) ? ' fallen' : ''),
        (delta > 0 ? '+' : '−') + Math.abs(delta) + (!B.alive(u) ? ' 破' : ''), cell);
    }
    if (u.side === 'enemy' && before.phase === 'enemy' && prev.mp > u.mp) {
      const skill = u.job === 'infantry' ? 'thrust' : delta > 0 ? 'heal' : 'fire';
      show('skill-banner hostile', u.name + ' · ' + B.SKILL_BOOK[skill].name);
    }
    if (reducedMotion.matches) continue;
    const piece = cell.querySelector('.piece');
    if (!piece) continue;
    if (u.x !== prev.x || u.y !== prev.y) {
      const src = tile(prev)!.getBoundingClientRect(), dest = cell.getBoundingClientRect();
      const pushed = delta < 0 && B.dist(prev, u) === 1;
      const shift = 'translate(' + (src.left - dest.left) + 'px,' + (src.top - dest.top) + 'px)';
      piece.animate([{ transform: shift, filter: pushed ? 'brightness(1.8)' : 'none' },
        { transform: 'translate(0,0)', filter: 'none' }], { duration: pushed ? 300 : 190, easing: 'ease-out' });
    } else if (delta) {
      piece.animate([{ filter: 'brightness(1.8)', transform: 'scale(.88)' }, { filter: 'none', transform: 'scale(1)' }], 200);
    }
  }
}

// 敌方相位与机器人回合均只保存最终状态，刷新、回退不会停在播放中的画面。
async function dispatchBattle(cmd:PlayerCommand) {
  const t = tac();
  if (!t || !battleActive()) return;
  const base = state, frames:BattleState[] = [];
  const collect = (f:BattleState) => frames.push(f);
  const bot = cmd.type === 'botPhase';
  try {
    let next;
    if (bot || cmd.type === 'end') {
      busy=true;
      if (bot) {
        renderBattle();
        $('board-hint').textContent='正在推演我军行动…';
        const result=await compute({kind:'phase',input:t});
        frames.push(...result.frames);
        next=withTactical(base,result.final,{type:'battle',command:cmd});
      } else {
        next=withTactical(base,B.command(t,cmd,collect),{type:'battle',command:cmd});
      }
    } else next = C.command(base, { type: 'battle', command: cmd });
    resetModes();
    if (frames.length && !reducedMotion.matches) {
      busy = true;
      for (const f of frames) {
        const prev = tac();
        state = withTactical(base, f);
        renderBattle(); battleEffects(prev, f);
        await new Promise(resolve => setTimeout(resolve, 260));
      }
    }
    const prev = tac();
    state = next; busy = false;
    battleHistory.push(base);
    if (battleHistory.length > 80) battleHistory.shift();
    if (bot) selected = null;
    save(); afterBattleStep(cmd); battleEffects(prev, tac());
    if (bot && tac()?.status === 'playing') toast('机器人已代打一回合。战报将标记辅助，可按 Z 撤回。');
  } catch (e) {
    state = base; busy = false; resetModes(); renderBattle(); toast(errorText(e));
  }
}

function afterBattleStep(cmd:PlayerCommand) {
  const t = tac(), u = unit();
  if(!t)return;
  if (u?.acted && !u.stepBudget && cmd.type === 'action') {
    const nextU = B.living(t).find(x => x.side === 'player' && !x.acted);
    if (nextU) selected = nextU.id;
  }
  renderBattle();
  if (t.status !== 'playing') {
    setTimeout(() => { if (tac() === t && !modal.open) openResultModal(); }, reducedMotion.matches ? 0 : 550);
  }
}

function undoBattle() {
  if (busy || !battleHistory.length) return;
  $('battle-fx').replaceChildren();
  state = battleHistory.pop()!;
  closeDialog(); resetModes();
  const t = tac();
  if (t && (!selected || !B.alive(t.units.find(x => x.id === selected)))) selected = B.living(t).find(u => u.side === 'player')?.id || null;
  save(); render();
  toast('已回退一步（位置、兵力、技力、反击、乡亲与目标状态一并恢复）。');
}

function retryBattle() {
  if (!preBattle) { toast('未找到出发前快照。'); return; }
  const wasDefense = state.activeBattle?.kind === 'defense';
  const curNext = state.nextBattle;
  const restored = C.clone(preBattle);
  restored.nextBattle = Math.max(restored.nextBattle, curNext + 1); // 确保不同尝试 battleId 不重复
  if (history.at(-1)?.nextBattle === preBattle.nextBattle) history.pop();
  state = restored; preBattle = null; battleHistory = [];
  if (wasDefense) { inspectedCity = 'pingyuan'; tab = 'military'; ui.action = 'train'; }
  draft = {};
  resetModes(); selected = null;
  closeDialog(); save(); render();
  toast(wasDefense ? '已回到结月前：可重新选择亲自守城或自动结算。' : '已退回出发前：出征扣粮、扣兵、太守卸任与支线关闭全部恢复，可重新编成。');
}

// ── 战果预览（在克隆上预结算，不改动当前状态） ────────────────────
function buildReportPreview() {
  const before = state, after = C.command(state, { type: 'settle' });
  const r = after.lastReport, battle=before.activeBattle;
  rule(r && battle,'没有战斗可结算。'); const t=battle.tactical;
  const rows = r.detachments.map(d => {
    const u = t.units.find(x => x.id === d.officer);
    return { ...d, hpNow: u ? u.hp : 0, maxHp: u ? u.maxHp : 1 };
  });
  const expChanges = battle.activeIds.concat(battle.reserveIds).map(id => {
    const a = C.getOfficer(before, id), b = C.getOfficer(after, id);
    if (!a || !b) return null;
    const la = C.levelOf(a.experience), lb = C.levelOf(b.experience);
    const attrs = [];
    for (const k of ['str', 'ldr', 'int', 'agi'] as const) if (b[k] !== a[k]) attrs.push(({ str: '武', ldr: '统', int: '智', agi: '敏' })[k] + (b[k] > a[k] ? '+' : '') + (b[k] - a[k]));
    return { name: a.name, isActive: battle.activeIds.includes(id), dExp: b.experience - a.experience, la, lb, bravery: b.bravery - a.bravery, attrs: attrs.join(' ') };
  }).filter(row=>row!==null);
  return { before, after, r, rows, expChanges, t };
}

function openResultModal() {
  const t = tac(); if (!t || t.status === 'playing') return;
  let p;
  try { p = buildReportPreview(); } catch (e) { toast('战果预览失败：' + errorText(e)); return; }
  const { r, rows, expChanges, after } = p, won = r.won;
  const pyBefore = C.getCity(state, 'pingyuan').faction, pyAfter = C.getCity(after, 'pingyuan').faction;
  const defense = t.kind === 'defense';
  const confirm = defense ? (won ? '守住平原并结月 →' : '接受失守并结月 →') :
    (won ? '确认战果（写回一次）→' : '接受败战并写回（名声−5）');
  openDialog('<div class="eyebrow">' + (won ? '任务完成 / 战果预览（尚未写回）' : '任务失利 / 战果预览（尚未写回）') + '</div>' +
    '<h2>' + esc(t.reason || (won ? '任务成功' : '任务失败')) + '</h2>' +
    (r.botAssisted ? '<div class="warn-item">⚙ 本战使用过「机器人代打」测试辅助，结算报告已标记 <code>botAssisted: true</code>。</div>' : '') +
    (r.sideObjective ? '<div class="result-note">支目标：<b>' + esc(r.sideObjective) + '</b></div>' : '') +
    '<table class="result-stat-table"><tr><th>武将</th><th>带兵</th><th>战场剩余</th><th>归队率</th><th>归队兵</th></tr>' +
      rows.map(d => '<tr><td>' + d.name + '</td><td>' + d.sent + '</td><td>' + d.hpNow + '/' + d.maxHp + '</td><td>' + d.ratio + '%</td><td><b>' + d.returned + '</b></td></tr>').join('') + '</table>' +
    '<div class="form-hint">归队合计 <b>' + r.survivors + '</b> 人 · 名声 ' + state.fame + ' → <b>' + after.fame + '</b>' +
      (pyBefore !== pyAfter ? ' · 平原归属：' + factionName(pyBefore) + ' → <b>' + factionName(pyAfter) + '</b>' : ' · 不转移领土') + '</div>' +
    (expChanges.length ? '<div class="form-hint"><b>经验 / 等级 / 勇名变化预览</b><br>' + expChanges.filter(e => e.dExp || e.bravery || e.attrs).map(e =>
      e.name + '（' + (e.isActive ? '出战' : '后备') + '）：经验 +' + e.dExp + '（Lv' + e.la + '→Lv' + e.lb + '）' + (e.bravery ? ' · 勇名 +' + e.bravery : '') + (e.attrs ? ' · 属性 ' + e.attrs : '')).join('<br>') +
      (expChanges.some(e => !e.dExp && !e.bravery) ? '<br><span style="color:#95a6a4">（未列出者经验与勇名无变化，例如新入队崔琰或重复收复）</span>' : '') + '</div>' : '') +
    '<ul class="small-note" style="list-style:none;padding-left:0">' + r.notes.map(n => '<li>· ' + esc(n) + '</li>').join('') + '</ul>' +
    '<div class="dialog-actions">' +
      '<button type="button" data-dialog="close">查看战场</button>' +
      '<button type="button" data-dialog="battle-undo" ' + (!battleHistory.length ? 'disabled' : '') + '>回退一步重打</button>' +
      (preBattle ? '<button type="button" data-dialog="retry">重试本战（回' + (defense ? '结月' : '出发') + '前）</button>' : '') +
      '<button type="button" class="primary" data-dialog="settle">' + confirm + '</button></div>');
}

function confirmSettle(retreat = false) {
  try {
    const next = C.command(state, { type: retreat ? 'retreat' : 'settle' });
    const rep = next.lastReport;
    rule(rep, '没有可写回的战果。');
    // 战略回退只保留出发或结月前的一份快照，不能在接受战果后再退回结束的半场。
    state = next; preBattle = null; battleHistory = []; draft = {}; resetModes(); selected = null;
    if (rep.kind === 'siege' && rep.won) {
      inspectedCity = 'pingyuan'; homeCity = 'zhuo'; tab = 'military'; ui.action = 'transfer';
    } else if (rep.kind === 'defense') {
      inspectedCity = homeCity = rep.won ? 'pingyuan' : 'zhuo'; tab = 'military'; ui.action = 'train';
    }
    closeDialog(); save(); render(); $('goal-banner').scrollIntoView({ block: 'nearest' });
    if (rep.kind === 'defense') {
      toast((rep.won ? '平原守住了，归队 ' + rep.survivors + ' 兵，名声 +10。' : '平原失守，驻兵溃散，武将撤回涿郡。') + '已结月，进入 ' + C.date(state) + '。');
    } else toast(rep.won ? '战果已写回，归队 ' + rep.survivors + ' 人。' : '败战已结算，归队 ' + rep.survivors + ' 人，名声−5，课程技能保留。');
  } catch (e) { toast('结算失败：' + errorText(e)); }
}

// ── 战斗渲染 ────────────────────────────────────────────────────
function movementMap(t:BattleState,u?:Unit|null) {
  if (!u || u.side !== 'player' || !battleActive()) return new Map<string, Route>();
  if (mode === 'charge') return (!u.moved && !u.acted) ? B.reachable(t, u, B.movePoints(u) + 2) : new Map<string, Route>();
  if (mode === 'move') {
    if (!u.acted && !u.moved) return B.reachable(t, u);
    if (u.acted && u.stepBudget > 0) return B.reachable(t, u, u.stepBudget);
  }
  return new Map<string, Route>();
}
function workingUnit() {
  const u = unit();
  if (!u) return null;
  return chargePoint ? { ...u, x: chargePoint.x, y: chargePoint.y } : u;
}
function currentTargets(t:BattleState) {
  const u = workingUnit();
  if (!u || u.side !== 'player' || !battleActive()) return [];
  if (mode === 'move') {
    if (u.acted) return [];
    return B.targets(t, u, 'attack');
  }
  if (mode === 'charge' && !chargePoint) return [];
  return B.targets(t, u, mode);
}

function renderBattle() {
  forecast?.abort();forecast=undefined;
  document.body.classList.add('in-battle');
  const t = tac();
  $('strategy-view').hidden = true; $('battle-view').hidden = false;
  if (!t) { render(); return; }
  const b = state.activeBattle!;
  const names = { rescue: '乡里救援', intercept: '断敌粮道', siege: '平原攻城', defense: '平原守城战' };
  $('battle-eyebrow').textContent = '任务战斗 / ' + b.battleId.toUpperCase() + ' · 出发于' + b.year + '年' + b.month + '月';
  $('battle-title').textContent = names[t.kind] + (t.kind === 'siege' || t.kind === 'defense' ? '' : ' · 涿郡外');
  $('battle-desc').textContent = t.kind === 'rescue' ? '护送乡亲至 (11,5) 渡口东岸。守桥材官会用突刺，轻骑绕北浅滩包抄乡亲，护桥弩兵守东岸（距离2格射击，贴身不能普攻）。' :
    t.kind === 'intercept' ? '限 8 回合截下两辆粮车。牵制/推开相邻护卫后才能「接管」，或直接把车击破；任一车驶离最西列出口即败。' :
    t.kind === 'defense' ? '张宝亲率邺城军反攻平原：击破张宝，或坚守至第8敌方相位末且城池格(12,5)不失。城墙挡人不挡箭，两道城门是争夺焦点。' :
    '限 10 回合同时完成「门格驻守至敌方相位末一次」与「击破张宝」（顺序不限）。城墙挡人不挡箭，北门(9,2)与正门(9,6)皆可破门。';
  $('battle-phase').textContent = t.status === 'won' ? '战斗胜利' : t.status === 'lost' ? '战斗失利' : t.phase === 'enemy' ? '敌方相位' : '我军行动';
  $('battle-turn').innerHTML = '<em>' + String(t.round).padStart(2, '0') + '</em><small> / ' + t.limit + ' 回合</small>';
  const ready = B.living(t).filter(u => u.side === 'player' && !u.acted).length;
  $('battle-ready').textContent = t.status !== 'playing' ? '待确认战果' : t.phase === 'enemy' ? '敌军结算中' : ready + ' 人未行动';

  if (!selected || !B.alive(t.units.find(x => x.id === selected))) selected = B.living(t).find(u => u.side === 'player')?.id || null;
  const u = unit(), avail = currentTargets(t), moving = movementMap(t, u), targetKeys = new Set(avail.map(x => B.key(x.x, x.y)));
  const danger = showThreat || (u && u.side === 'enemy') ? B.threat(t, showThreat ? null : u?.id) : new Set();
  const hints = new Set((t.escort?.rescueHint || []).map(p => B.key(p.x, p.y)));
  const cartForecasts = new Map<string,string>();
  if (t.kind === 'intercept') for (const c of B.living(t).filter(x => x.job === 'cart')) {
    const f = B.cartStopPreview(t, c);
    if (f) cartForecasts.set(B.key(f.x, f.y), (cartForecasts.get(B.key(f.x, f.y)) || '') + (c.id === 'cart-a' ? '甲' : '乙') + '停');
  }
  const cartPathKeys = new Set(t.units.filter(x => x.job === 'cart' && x.path).flatMap(c => c.path!.map(p => B.key(p.x, p.y))));

  $('board').style.setProperty('--cols', String(t.width));
  $('board').style.setProperty('--rows', String(t.height));
  let html = '';
  for (let y = 0; y < t.height; y++) for (let x = 0; x < t.width; x++) {
    const k = B.key(x, y), terr = t.map[y][x], occ = B.at(t, x, y);
    const canMove = moving.has(k), target = targetKeys.has(k), ghost = chargePoint?.x === x && chargePoint?.y === y;
    const isGoalEscort = t.escort && t.escort.targetX === x && t.escort.targetY === y;
    const classes = ['tile', terr, canMove && 'movable', target && 'targetable', danger.has(k) && 'danger', occ?.id === selected && 'selected', hints.has(k) && 'hint-rescue', (B.isGate(x, y) && occ?.side === 'player' && t.kind === 'siege') && 'gate-held'].filter(Boolean).join(' ');
    const label = xy(x, y) + ' ' + B.TERRAINS[terr].name + (occ ? ' ' + occ.name + ' 兵力' + occ.hp + '/' + occ.maxHp : '');
    html += '<button type="button" class="' + classes + '" data-x="' + x + '" data-y="' + y + '" aria-label="' + label + '">';
    if (!occ) html += '<span class="terrain-mark" aria-hidden="true">' + ({ plain:'', river:'', gate:'', forest: '♠', high: '▴', city: '▥', bridge: '═', ford: '⋯', wall: '' }[terr] || '') + '</span>';
    if (x === 0 || y === 0) html += '<span class="coord">' + (y === 0 ? x + 1 : y + 1) + '</span>';
    if ((t.kind === 'siege' || t.kind === 'defense') && B.isGate(x, y)) html += '<span class="gate-mark">门格</span>';
    if (t.kind === 'defense' && x === 11 && y === 4 && !occ) html += '<span class="reinforce-spawn" style="background:#8a6d3b;color:#fff3d6">城池</span>';
    if (t.kind === 'intercept' && x === 0 && [6, 9].includes(y)) html += '<span class="exit-label">出口</span>';
    if (cartPathKeys.has(k) && !occ && !cartForecasts.has(k)) html += '<span class="route-dot">·</span>';
    if (cartForecasts.has(k)) html += '<span class="cart-forecast"><span>' + cartForecasts.get(k) + '</span></span>';
    if (t.kind === 'intercept' && !occ) {
      const nearCart = B.living(t).find(c => c.job === 'cart' && B.dist(c, { x, y }) === 1 && Number.isFinite(B.moveCost(t, { job: 'infantry' }, { x, y })));
      if (nearCart) {
        const blocked = B.captureBlockers(t, nearCart).length > 0;
        html += '<span class="capture-spot ' + (blocked ? 'blocked' : '') + '">' + (blocked ? '护卫阻' : '可接管') + '</span>';
      }
    }
    if (t.kind === 'rescue' && t.escort) {
      if (t.escort.x === x && t.escort.y === y) html += '<span class="escort-token" title="护送目标：乡亲">乡</span>';
      if (isGoalEscort && !occ) html += '<span class="reinforce-spawn" style="background:#5f8f78;color:#f2fff8">渡口</span>';
    }
    if (t.kind === 'siege' && t.reinforcement && !t.reinforcement.spawned) {
      if (t.reinforcement.tiles[0].x === x && t.reinforcement.tiles[0].y === y) html += '<span class="reinforce-spawn">援军口' + (t.round >= t.reinforcement.plannedRound ? '!' : '') + '</span>';
      else if (t.reinforcement.tiles[1].x === x && t.reinforcement.tiles[1].y === y) html += '<span class="reinforce-spawn" style="opacity:.8">备用口</span>';
    }
    if (occ) {
      const badge = occ.ironwall ? '<span class="badge-iron">壁</span>' : occ.guard ? '<span class="badge-iron" style="background:#5c5340">御</span>' : '';
      html += '<span class="piece ' + occ.side + ' ' + (occ.acted && occ.side === 'player' && !occ.stepBudget ? 'spent' : '') + ' ' + (occ.job === 'cart' ? 'cart' : '') + '">' +
        '<span class="piece-glyph">' + (SHORT_GLYPH[occ.id] || occ.name.slice(-1)) + '</span>' + badge +
        '<span class="hp-track"><i style="width:' + Math.max(0, occ.hp / occ.maxHp * 100) + '%"></i></span>' +
        (occ.shaken ? '<span class="status-dot">!摇</span>' : occ.breach ? '<span class="status-dot">破绽</span>' : occ.counter ? '<span class="counter-dot">反</span>' : '') +
        (occ.side === 'player' && !occ.acted ? '<span class="ready-dot"></span>' : occ.stepBudget ? '<span class="ready-dot" style="background:#f4d45e;width:7px;height:7px"></span>' : '') + '</span>';
    }
    if (ghost) html += '<span class="ghost">↠</span>';
    html += '</button>';
  }
  $('board').innerHTML = html;
  $('board-surface').style.setProperty('--cols',String(t.width));
  $('board-surface').style.setProperty('--rows',String(t.height));
  void mapView.render({kind:'battle',battle:t,selected});

  const modeLabel = mode === 'move' ? (u && u.stepBudget > 0 ? '疾驰后再移动：点击黄蓝格移动至多 ' + u.stepBudget + ' 格（不可再攻击）' : u?.acted ? u.name + ' 已行动（可选择其他武将）' : '点击蓝格移动，或点红框敌直接普攻') :
    mode === 'charge' ? (chargePoint ? '疾驰落点已选：点击红框敌人发动（Esc 取消）' : '疾驰：先点蓝格选落点（移动+' + 2 + '，须未移动）') :
    (B.SKILL_BOOK[mode]?.name || mode) + '：点击高亮目标（Esc 取消）';
  $('board-hint').innerHTML = '<span class="live-dot ' + (t.phase !== 'player' || t.status !== 'playing' ? 'enemy-dot' : '') + '"></span>' + (busy ? '相位结算动画中…' : t.status !== 'playing' ? '战斗已结束：点击下方「战果预览与确认」写回战略' : esc(u ? u.name + ' · ' + modeLabel : modeLabel));
  $('battle-squad').innerHTML = t.units.filter(x => x.side === 'player').map(x =>
    '<button type="button" data-unit="' + x.id + '" class="squad-card ' + (selected === x.id ? 'chosen' : '') + ' ' + (!B.alive(x) ? 'fallen' : '') + '"><span class="squad-letter">' + (SHORT_GLYPH[x.id] || x.name.slice(-1)) + '</span><span><strong>' + x.name + '</strong><small>' + B.JOBS[x.job].name + ' · ' + (!B.alive(x) ? '已撤退' : x.stepBudget ? '疾驰后可走' + x.stepBudget + '格' : x.acted ? '已行动' : '待命') + '</small></span><span class="squad-hp">' + x.hp + '<small> / ' + x.maxHp + '</small></span><i style="width:' + (x.hp / x.maxHp * 100) + '%"></i></button>').join('');

  renderBattleSide(t, u);
  $('potion-label').textContent = '共享金创药 ×' + t.potions;
  $('battle-log').innerHTML = t.log.slice(-45).map(l => '<p class="' + l.kind + '"><span>' + l.round + '</span>' + esc(l.message) + '</p>').join('');
  $('battle-log').scrollTop = $('battle-log').scrollHeight;

  for (const id of ['preset-btn', 'io-btn', 'reset', 'help'] as const) $(id).disabled = busy;
  $('battle-undo').disabled = busy || !battleHistory.length;
  $('end-turn-btn').disabled = busy || (t.status === 'playing' && (t.phase !== 'player' || state.status !== 'playing'));
  $('end-turn-btn').innerHTML = t.status !== 'playing' ? '战果预览与确认 →' : (ready ? '结束回合' : '全员已行动 · 结束回合') + ' <span>↗</span>';
  $('bot-turn-btn').disabled = !battleActive();
  $('retreat-btn').textContent = t.kind === 'defense' ? '主动弃城' : '主动撤军';
  $('retreat-btn').disabled = busy || t.status !== 'playing' || !t || state.status !== 'playing';
  $('retry-btn').disabled = busy || !preBattle;
  $('threat-btn').setAttribute('aria-pressed', String(showThreat));
  $('threat-btn').classList.toggle('enabled', showThreat);
}

function renderBattleSide(t:BattleState,u?:Unit|null) {
  const checkItem = (done:boolean, title:string, sub:string, mark?:string) => '<div class="check-item ' + (done ? 'done' : '') + '"><span class="ck">' + (mark || (done ? '✓' : '◆')) + '</span><div>' + title + '<small>' + sub + '</small></div></div>';
  let obj = '', tips = '';
  if (t.kind === 'rescue') {
    const e = t.escort!, left = e.targetX - e.x;
    obj += '<div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap">' +
      '<button type="button" data-villager="forward" ' + (!battleActive() || e.orderUsed ? 'disabled' : '') + ' style="flex:1;font-size:11px;padding:8px 6px" class="' + (!e.orderUsed && t.phase === 'player' ? 'primary' : '') + '">乡亲前进（≤2格）</button>' +
      '<button type="button" data-villager="wait" ' + (!battleActive() || e.orderUsed ? 'disabled' : '') + ' style="font-size:11px;padding:8px 8px">等候</button></div>';
    obj += checkItem(e.x === e.targetX, '主目标：乡亲抵达渡口 ' + xy(e.targetX, e.targetY), '当前位于 ' + xy(e.x, e.y) + '，距终点还差 ' + left + ' 格 · 限 ' + t.limit + ' 回合');
    obj += checkItem(e.missStreak === 0, '掩护状态：' + (e.missStreak ? '已失护 ' + e.missStreak + '/2 次！' : '当前受掩护（或无敌贴近）'), e.missStreak ? '下回合末若仍无友军且邻格有清醒敌人将判负；派我军到黄框格（相邻格）即可恢复' : '连续失护 2 次判负；敌相位末结算一次', e.missStreak ? '!' : '✓');
    obj += checkItem(!e.everMissed, '支目标：全程无失护', e.everMissed ? '曾发生失护，本局支目标无法达成（不影响主目标）' : '至今未发生失护', e.everMissed ? '✕' : '◇');
    obj += '<div class="failure">失败条件：主将（' + (t.units.find(x => x.id === t.commander)?.name || '') + '）撤退、乡亲连续失护 2 次、或超过 ' + t.limit + ' 回合。乡亲可与友军同格。</div>';
  } else if (t.kind === 'intercept') {
    obj += checkItem(t.cartsStopped.length >= 2, '主目标：截停两辆粮车（' + t.cartsStopped.length + '/2）', '接管或击破皆可；任一车到达 x=1 出口列立即判负');
    obj += checkItem(t.captures.length >= 1, '支目标：完整接管至少一辆车', t.captures.length ? '已接管 ' + t.captures.length + ' 辆（另击破 ' + (t.cartsStopped.length - t.captures.length) + ' 辆）' : '牵制/推开/击破车旁清醒护卫后，点相邻粮车「接管」', t.captures.length ? '✓' : '◇');
    for (const c of t.units.filter(x => x.job === 'cart')) {
      const f = B.cartStopPreview(t, c);
      obj += '<div class="form-hint" style="margin:4px 0">' + (B.alive(c) ? '<b>' + c.name + '</b> 位置 ' + xy(c.x, c.y) + ' · 兵力 ' + c.hp + '<br>下回合预计停点：' + (f ? xy(f.x, f.y) : '—') + (f && f.x <= 2 ? ' <span style="color:#df8c78">（逼近出口！）</span>' : '') : '<b>' + c.name + '</b> 已截停 ✓') + '</div>';
    }
    obj += '<div class="failure">粮车路径圆点「·」为行进路线；橙虚框为下回合预计停点；绿/红角标为可接管/有护卫阻挡。时限 ' + t.limit + ' 回合，主将撤退判负。</div>';
  } else if (t.kind === 'defense') {
    const boss = t.units.find(x => x.id === 'boss');
    const cityOcc = B.at(t, 11, 4);
    const cityDanger = cityOcc && cityOcc.side === 'enemy';
    const commanderName = t.units.find(x => x.id === t.commander)?.name || '主将';
    obj += checkItem(!B.alive(boss), '胜法①：击破敌军主将张宝', B.alive(boss) ? '张宝 HP ' + boss.hp + ' / ' + boss.maxHp + '（方圆阵、危急隔回合自愈，会稳步向城门推进）' : '张宝已被击破，反攻军溃退');
    const held = t.status === 'won' && B.alive(boss);
    obj += checkItem(held, '胜法②：坚守至第 ' + t.limit + ' 敌方相位末', '当前第 ' + t.round + ' / ' + t.limit + ' 回合。撑到时限且城池格不失即胜', held ? '✓' : '⌛');
    obj += '<div class="warn-item ' + (cityDanger ? '' : 'ok') + '" style="margin-top:6px">城池格(12,5)状态：' + (cityDanger ? '<b>敌军正在占城！本相位末若仍占格即失守</b>' : (cityOcc ? cityOcc.name + '驻守中（城池地形防御+30%）' : '无敌军占领')) + '</div>';
    tips += '<p>两门(9,6)/(9,2)卡位能迫使敌军逐个突破；城墙挡人不挡箭，弩兵与焦热可隔墙输出。出城斩首也是合法胜法，但主将' + commanderName + '一旦撤退立即判负。</p>';
    obj += '<div class="failure">失败条件：主将（' + commanderName + '）撤退、敌方相位末城池格被占、或主动弃城。胜后平原驻兵按归队结算、名声+10并自动续接月末账目。</div>';
  } else if (t.kind === 'siege') {
    const boss = t.units.find(x => x.id === 'boss');
    const players = t.units.filter(x => x.side === 'player');
    obj += checkItem(
      t.flags.gate,
      '目标①：门格驻守至敌方相位末一次',
      t.flags.gate ? '已达成（持久记录，之后离开门格也有效）' : '派任一名我军站上门格 (9,6) 正门或 (9,2) 北门并撑过敌方相位末'
    );
    obj += checkItem(!B.alive(boss), '目标②：击破守将张宝', B.alive(boss) ? '张宝 HP ' + boss.hp + ' / ' + boss.maxHp + ' · 位于内城 ' + xy(boss.x, boss.y) + '（不出内城）' : '张宝已被击破');
    tips += '<p><b>①与②皆完成即胜，顺序不限</b>。若张宝先死，只需再去门格驻守一次；若已破门，再击破张宝的当次出手立即获胜。同一结算内若主将撤退则先判败。</p>';
    obj += checkItem(players.every(x => x.hp > 0), '支目标：无人撤退', players.filter(x => !B.alive(x)).map(x => x.name).join('、') || '当前全员存活', '◇');
    const r = t.reinforcement!;
    obj += '<div class="intel">邺城轻骑援军（700 HP）：计划第 <b>' + r.plannedRound + '</b> 敌方相位从 ' + xy(10, 2) + '（备用 ' + xy(12, 5) + '）抵达，第 <b>' + r.actedFromRound + '</b> 相位起主动出手' + (r.delayUsed ? '（<span style="color:#91c8ad">断粮延迟生效</span>）' : '') + '。' + (r.spawned ? '已抵达（第 ' + r.spawnRound + ' 轮），到场当相位无反击。' : t.round >= r.plannedRound ? '本回合敌方相位将尝试进场：占住两个入口格可使其顺延！' : '') + '</div>';
  }
  $('battle-objectives').innerHTML = obj;
  $('battle-intel').innerHTML = tips +
    '<p>步克弩、弩克骑、骑克步。铁壁使自己减伤 40%，与方圆阵叠加后物理减伤约 54.4%。</p>' +
    '<p>反击只在普攻射程内触发，每相位一次。动摇时不能反击。弩兵贴身可以用漩涡。</p>' +
    '<p>Z 回退 · T 威胁 · Esc 取消选招 · 1–3 选将。悬停技能查效果，聚焦目标查伤害。</p>';

  const box = $('battle-unit-panel');
  if (!u) { box.innerHTML = '<p class="empty">点击棋盘上的武将查看详情。</p>'; return; }
  const job = B.JOBS[u.job], isP = u.side === 'player';
  const r = B.rangeBounds(t, u, 'attack');
  const tags = [u.id === t.commander && '主将', u.courseLv?.strategy >= 1 && '策略 · 每回合技力+3',
    u.courseLv?.archery >= 1 && ('连射 ' + B.volleyProfile(u).hits + '×' + Math.round(B.volleyProfile(u).mult * 100) + '%'),
    u.courseMods?.archery === 2 && '穿云 · 射程+1', u.courseMods?.strategy === 1 && '烈火 · 焦热+25%',
    u.courseMods?.strategy === 2 && '回春 · 治愈+40%', u.shaken && '动摇(不反击,移动−1)', u.breach && ('破绽(下次受伤+' + (u.breachMult === 1.2 ? '20%' : '15%') + ')'), u.guard && '防御(减伤30%)', u.ironwall && '铁壁(减伤40%,邻友15%)', u.counter && '本相位已反击', u.noCounter && '到场相位不反击', u.stepBudget > 0 && ('疾驰后可走' + u.stepBudget + '格'), u.acted && u.stepBudget === 0 && '已行动'].filter(Boolean);
  let html = '<div class="unit-heading"><div class="portrait ' + u.side + '">' + (SHORT_GLYPH[u.id] || u.name.slice(-1)) + '</div><div><span class="eyebrow">' + (isP ? '我军' : '敌军') + ' / ' + job.name + (u.formationStats ? ' · ' + u.formationStats.name + '阵' : '') + '</span><h2>' + u.name + '<small>Lv.' + u.lv + '</small></h2></div></div>' +
    '<div class="resource"><span>兵力</span><strong>' + u.hp + '<small> / ' + u.maxHp + '</small></strong><div><i style="width:' + (u.hp / u.maxHp * 100) + '%"></i></div></div>' +
    '<div class="unit-stats"><span>技力 <b>' + u.mp + '/' + u.maxMp + '</b></span><span>士气 <b>' + u.morale + '</b></span><span>移动 <b>' + B.movePoints(u) + '</b></span><span>普攻射程 <b>' + (r.min === r.max ? r.min : r.min + '–' + r.max) + '</b></span></div>' +
    '<div class="tags">' + tags.map(s => '<span>' + s + '</span>').join('') + '</div>';

  if (isP && t.status === 'playing' && t.phase === 'player') {
    const skills:Skill[] = ['attack', ...B.skills(t, u)];
    if (t.kind === 'intercept') skills.push('interact');
    skills.push('guard', 'potion');
    html += '<div class="action-grid">' + skills.map(sk => {
      const def = B.SKILL_BOOK[sk];
      const canMoveOnly = u.acted && u.stepBudget > 0;
      const dis = !battleActive() || canMoveOnly || u.acted ||
        (['charge', 'ironwall'].includes(sk) && u.moved) ||
        (sk !== 'attack' && sk !== 'guard' && sk !== 'potion' && sk !== 'interact' && !u.equipped.includes(sk)) ||
        (u.mp < (def?.cost || 0)) ||
        (sk === 'potion' && (t.potions <= 0 || u.hp >= u.maxHp));
      const sub = sk === 'attack' ? '基础物理' : sk === 'interact' ? '邻车接管' : sk === 'potion' ? '共享余' + t.potions : (def.cost ? def.cost + ' MP' : '0 MP') + (def.type === 'self' ? ' · 立即' : '');
      return '<button type="button" class="action ' + (mode === sk ? 'current' : '') + '" data-action="' + sk + '" ' + (dis ? 'disabled' : '') + '><span>' + def.name + '</span><small>' + sub + '</small></button>';
    }).join('') + '</div>';
    const shownSkill = hoverSkill || mode;
    html += '<p class="skill-note">' + esc((shownSkill !== 'move' && B.skillDescription(u, shownSkill)) || '选择技能查看效果，点高亮格施放。') + '</p><div id="battle-preview-box" class="preview">悬停或聚焦高亮目标，查看预计伤害、反击与推位结果。</div>';
  } else {
    html += '<p class="action-desc">' + (u.job === 'cart' ? '粮车每敌方相位沿虚线移动 2 点。相邻护卫处于清醒（未动摇）状态时无法接管。' :
      u.ai === 'siegeBoss' ? '张宝向城池推进，优先施放焦热，兵力低于 45% 时可隔回合自疗。' :
      u.ai === 'sieger' ? '向城门推进，逼退守军。敌方相位末占上城池格即攻破平原。' :
      u.ai === 'boss' ? '张宝驻守内城不出：HP 低于 45% 时隔回合自愈，否则优先施放「焦热」（2格策略伤害，不触发反击）。' :
      u.ai === 'gate' ? '守桥/城门岗位武将：会优先用突刺把贴近者推开，被打离岗位后会尝试走回岗位。' :
      u.ai === 'archer' ? '弩兵守据点：普攻与反击射程均为 2 格（高地可到 3），贴身一格打不到它，它也无法反击贴身者。' :
      u.ai === 'escort' ? '押粮护卫：围绕所属粮车 2 格内活动拦截我军。' :
      u.ai === 'flank' ? '包抄轻骑：越过北侧浅滩直扑乡亲所在位置。' : '追击最近的敌手（优先可攻击目标）。') + '</p>';
    if (u.job === 'cart') html += '<div class="preview">接管阻碍：' + (B.captureBlockers(t, u).map(g => g.name).join('、') || '无，我军相邻即可接管') + '</div>';
    else html += '<div class="preview">切回我方武将后，点选普攻或技能并悬停该单位可预览伤害。</div>';
  }
  box.innerHTML = html;
  updateBattlePreview(t);
}

function updateBattlePreview(t:BattleState) {
  const box = $('battle-preview-box'); if (!box) return;
  const u = workingUnit();
  if (!u || !hover) { if (box && !hover) box.textContent = u && u.acted ? '该武将已行动，或疾驰后仅可移动剩余步数。' : '悬停或聚焦高亮目标，查看预计伤害、反击与推位结果。'; return; }
  const target = B.at(t, hover.x, hover.y), skill = mode === 'move' ? 'attack' : mode;
  if (!target) { box.textContent = B.TERRAINS[t.map[hover.y][hover.x]].name + ' · ' + xy(hover.x, hover.y); return; }
  const inRange = currentTargets(t).some(x => x.id === target.id);
  if (!inRange) { box.innerHTML = '<strong>' + target.name + '</strong><br>不在当前选招的有效范围内（可查看下方情报或直接点击选择）。'; return; }
  const p = B.preview(t, u, target, skill);
  if (p.damage !== undefined) {
    box.innerHTML = '<strong>' + target.name + '</strong> · 预计伤害 <span class="damage-number">−' + p.damage + '</span>' + (p.lethal ? '（<b style="color:#91c8ad">可击破</b>）' : '') + '<br>反击：<b>' + (p.counter ? '−' + p.counter : '无') + '</b>' +
      (p.push ? ' · 推至 ' + xy(p.push.x, p.push.y) : skill === 'thrust' ? ' · 推不动将挂破绽' : '') + (p.follow ? ' · 触发追击' : '') + (p.shaken ? ' · 推后动摇' : '') + (p.breachMult && p.breachMult > 1 ? ' · 破绽倍率 ' + Math.round((p.breachMult - 1) * 100) + '%' : '');
  } else if (p.heal !== undefined) box.innerHTML = '<strong>' + target.name + '</strong> · 预计恢复 +' + p.heal + ' 兵力';
  else if (skill === 'interact') box.innerHTML = '<strong>' + target.name + '</strong><br>点击即可完整接管（保全粮草并计入支目标）。';
  else box.innerHTML = '<strong>' + target.name + '</strong><br>' + (skill === 'harass' ? '使其士气−15并陷入动摇（本回合无法反击，且不计入护村/清醒护卫）。' : skill === 'rally' ? '使其士气+20，提高输出。' : '点击执行。');
}

// ── 战斗棋盘事件 ────────────────────────────────────────────────
function handleTileClick(x:number,y:number) {
  if (!battleActive()) return;
  const t = tac()!, occ = B.at(t, x, y), k = B.key(x, y);
  const uFull = t.units.find(z => z.id === selected && B.alive(z));

  if (mode === 'charge' && uFull && !uFull.acted) {
    if (!chargePoint && movementMap(t, uFull).has(k)) { chargePoint = { x, y }; renderBattle(); if (!currentTargets(t).length) toast('该落点周边没有可疾驰命中的敌人，请换蓝格或按 Esc。'); return; }
    if (chargePoint) {
      const tgm = currentTargets(t).find(z => z.x === x && z.y === y);
      if (tgm) { dispatchBattle({ type: 'action', unit: uFull.id, skill: 'charge', x: chargePoint.x, y: chargePoint.y, target: tgm.id }); return; }
      if (movementMap(t, uFull).has(k)) { chargePoint = { x, y }; renderBattle(); return; }
    }
  }

  // 先处理当前选招的目标（含友军治疗/激励）
  if (uFull && uFull.side === 'player' && mode !== 'move') {
    const target = currentTargets(t).find(z => z.x === x && z.y === y);
    if (target) { dispatchBattle({ type: 'action', unit: uFull.id, skill: mode, target: target.id }); return; }
  }

  // 默认移动模式下点敌人直接普攻
  if (uFull && uFull.side === 'player' && mode === 'move' && !uFull.acted && occ && occ.side === 'enemy') {
    const target = currentTargets(t).find(z => z.id === occ.id);
    if (target) { dispatchBattle({ type: 'action', unit: uFull.id, skill: 'attack', target: occ.id }); return; }
  }

  // 移动（普通移动或疾驰后的再移动）
  if (!occ && uFull && uFull.side === 'player' && mode === 'move' && movingHas(x, y)) {
    dispatchBattle({ type: 'move', unit: uFull.id, x, y }); return;
  }

  // 选中棋盘上的单位查看（友军优先，也能看敌军面板）
  if (occ) { chooseUnit(occ.id); return; }
  if (uFull && uFull.stepBudget > 0) toast('疾驰后的再移动不可攻击，请点蓝格移动或切换其他武将。');
}
function movingHas(x:number,y:number) { const t = tac(), u = unit(); return t && u ? movementMap(t, u).has(B.key(x, y)) : false; }

$('board').addEventListener('click', e => { const b = eventButton(e,'[data-x]'); if (b && !busy) handleTileClick(+b.dataset.x!, +b.dataset.y!); });
for (const type of ['pointerover', 'focusin']) $('board').addEventListener(type, e => { const b = eventButton(e,'[data-x]'); if (b) { hover = { x: +b.dataset.x!, y: +b.dataset.y! }; const t = tac(); if (t) updateBattlePreview(t); } });
$('board').addEventListener('pointerleave', () => { hover = null; const t = tac(); if (t) updateBattlePreview(t); });
$('board').addEventListener('contextmenu', e => { e.preventDefault(); mode = 'move'; chargePoint = null; const t = tac(); if (t) renderBattle(); });

$('battle-unit-panel').addEventListener('click', e => {
  const b = eventButton(e,'[data-action]'); if (!b || b.disabled || !battleActive()) return;
  const action = b.dataset.action as Skill, u = unit();
  if (!u || u.side !== 'player') return;
  if (['guard', 'potion', 'ironwall'].includes(action)) { dispatchBattle({ type: 'action', unit: u.id, skill: action }); return; }
  mode = action; hoverSkill = null; chargePoint = null;
  renderBattle();
  const ts = currentTargets(tac()!);
  if (action !== 'charge' && !ts.length) toast('当前没有有效目标（' + (action === 'interact' ? '须贴近粮车且车旁无清醒护卫' : '射程不符或目标类型不符') + '），可按 Esc 取消。');
});
$('battle-unit-panel').addEventListener('pointerover', e => { const b = eventButton(e,'[data-action]'); if (b) { hoverSkill = b.dataset.action as Skill; const t = tac(); if (t) { const sn = document.querySelector('.skill-note'); if (sn) sn.textContent = B.skillDescription(unit()!, hoverSkill); } } });
$('battle-squad').addEventListener('click', e => { const b = eventButton(e,'[data-unit]'); if (b && !busy) chooseUnit(b.dataset.unit!); });
$('battle-objectives').addEventListener('click', e => { const b = eventButton(e,'[data-villager]'); if (b && !b.disabled) dispatchBattle({ type: 'villager', mode: b.dataset.villager==='forward'?'forward':'wait' }); });
$('end-turn-btn').onclick = () => { const t = tac(); if (!t) return; if (t.status !== 'playing') openResultModal(); else dispatchBattle({ type: 'end' }); };
$('battle-undo').onclick = undoBattle;
$('threat-btn').onclick = () => { showThreat = !showThreat; renderBattle(); };
$('bot-turn-btn').onclick = () => dispatchBattle({ type: 'botPhase' });
$('retry-btn').onclick = () => {
  if (tac()?.kind === 'defense') {
    openDialog('<h2>回到结月前？</h2><p>本场守城不结算。可调整补防，再选择亲自指挥或自动结算。</p><div class="dialog-actions"><button data-dialog="close">继续守城</button><button class="primary" data-dialog="retry">回到结月前</button></div>'); return;
  }
  openDialog('<div class="eyebrow">测试便利 · 恢复到出发前</div><h2>重试本场战斗？</h2><p>将回退到出兵前的战略状态：本次出征的军粮、兵员扣除、武将行动消耗、太守自动卸任与支线关闭都会还原，本场战斗的回退记录将清空。本战不进行战果结算。</p><div class="dialog-actions"><button data-dialog="close">继续当前战斗</button><button class="primary" data-dialog="retry">确认回到出发前</button></div>');
};
$('retreat-btn').onclick = () => {
  const t = tac(); if (!t) return;
  if (t.kind === 'defense') {
    openDialog('<h2>确认放弃平原？</h2><p>黄巾将进驻 800 人，库存留城，驻兵溃散。武将撤回涿郡，本月立即结算，名声不变。</p><div class="dialog-actions"><button data-dialog="close">继续守城</button><button class="primary" data-dialog="confirm-retreat">确认弃城并结月</button></div>'); return;
  }
  openDialog('<div class="eyebrow">主动撤军</div><h2>确认放弃本次任务？</h2><p>主动撤军立即判负并结算：归队兵按战场剩余兵力（不低于 30% 保底）回出发城，名声 −5，不发经验与勇名，<b>已学课程、技能与阵形保留</b>。参战的支线任务已关闭的不会重开；「断粮延迟」若在攻平原时已消耗则不退还。</p><div class="dialog-actions"><button data-dialog="close">继续作战</button><button class="primary" data-dialog="confirm-retreat">确认撤军</button></div>');
};

// ── 全局点击委托与表单事件 ──────────────────────────────────────
document.addEventListener('click', e => {
  const b = eventButton(e,'button'); if (!b) return;
  if (b.dataset.dock) {
    const name = b.dataset.dock;
    setDrawer(name === 'map' || name === openDrawer ? '' : name);
    return;
  }
  if (b.hasAttribute('data-close-drawer')) { setDrawer(); return; }
  if (b.hasAttribute('data-resume-battle')) { $('resume-battle-btn').click(); return; }
  if (b.dataset.openDrawer) { setDrawer(b.dataset.openDrawer); return; }
  if (b.dataset.mapControl) { mapView.control(b.dataset.mapControl as 'in'|'out'|'reset'); return; }
  if (b.dataset.cityInfo) {
    const city = C.requireCity(state,b.dataset.cityInfo);
    openDialog('<div class="eyebrow">' + factionName(city.faction) + ' · 城池情报</div><h2>' + city.name + '</h2><div class="stat-chips">' +
      [['驻军',city.troops],['府库',city.gold],['军粮',city.food],['训练',city.training],['士气',city.morale],['城防',city.defense],['农业',city.agriculture],['商业',city.commerce],['治安',city.order],['民心',city.support],['人口',city.population],['守备',C.defenseInfo(state,city.id).defensePower]].map(([label,value]) => '<div><small>' + label + '</small><b>' + value + '</b></div>').join('') +
      '</div><p>太守 ' + esc(govName(state,city)) + ' · 邻接 ' + city.neighbors.map(id=>C.requireCity(state,id).name).join('、') + '</p><p>在城武将 ' + esc(C.stationed(state,city).map(o=>o.name + (o.acted ? '（已行动）' : '')).join('、') || '暂无') + '</p><div class="dialog-actions"><button class="primary" data-dialog="close">返回地图</button></div>');
    return;
  }
  if (b.dataset.city) {
    const id = b.dataset.city; inspectedCity = id;
    if (C.getCity(state, id)?.faction === 'liu') homeCity = id;
    renderStrategy();
    return;
  }
  if (b.id === 'set-home-btn') { homeCity = inspectedCity; renderStrategy(); return; }
  if (b.dataset.marchTemplate) { fillMarch(b.dataset.marchTemplate as Auto.Template); return; }
  if (b.id === 'simulate-march-btn') { simulateMarch(); return; }
  if (b.dataset.act) {
    const a = b.dataset.act as SelectedAction;
    if (a === 'visitCui') { ui.action = 'visitCui'; if (homeCity !== 'zhuo' && C.getCity(state, 'zhuo')?.faction === 'liu') homeCity = 'zhuo'; }
    else {
      if (tab === 'personnel') ui.personnelAction = a;
      ui.action = a;
    }
    draft = {}; renderCommandPanel(); return;
  }
  if (b.dataset.equip) { openEquipModal(b.dataset.equip); return; }
  if (b.dataset.mod) { openModModal(b.dataset.mod); return; }
  if (b.dataset.promote) { openPromoteModal(b.dataset.promote); return; }
  if (b.dataset.encounter) { openEncounter(Number(b.dataset.encounter)); return; }
  if (b.dataset.gotoHire || b.dataset.gotoSearch) {
    homeCity = inspectedCity = 'zhuo'; tab = 'personnel'; ui.personnelAction = ui.action = b.dataset.gotoHire ? 'hire' : 'search';
    draft = {}; renderStrategy(); setDrawer('personnel'); return;
  }
  if (b.id === 'visit-cui-btn') {
    const off = $('cui-visitor')?.value; if (!off) return;
    dispatch({ type: 'visitCui', city: 'zhuo', officer: off }, { toastText: '崔琰已加入涿郡（本月已行动，下月可出战）。' });
    return;
  }
  if (b.dataset.confirmPreset) { newGame(b.dataset.confirmPreset); return; }
  if (b.dataset.preset) {
    const p = b.dataset.preset;
    if (state.activeBattle || state.commands.length > 0) {
      openDialog('<div class="eyebrow">载入预设战局</div><h2>替换当前进度并载入预设？</h2><p>当前局为 <b>' + C.date(state) + '</b>（已执行 ' + state.commands.length + ' 条指令）。载入预设会开启新状态并覆盖本机自动存档；如需保留当前进度，请先取消并在「导入 / 导出」中导出备份。</p><div class="dialog-actions"><button type="button" data-dialog="close">取消</button><button type="button" class="primary" data-confirm-preset="' + p + '">确认载入预设</button></div>');
      return;
    }
    newGame(p);
    return;
  }
  if (b.dataset.io) {
    const d = b.dataset.io;
    if (d === 'export-save') {
      download('han-h0-save-' + state.year + 'm' + state.month + '.json', JSON.stringify({ format: 'han-h0-save', version: 1, exportedAt: new Date().toISOString(), state, preBattle, history, homeCity }, null, 2));
      toast('已导出完整存档 JSON。');
    } else if (d === 'import-save') { closeDialog(); $('import-file').click(); }
    else if (d === 'export-report') {
      download('han-h0-report-' + state.year + 'm' + state.month + '.json', JSON.stringify({
        format: 'han-h0-report', exportedAt: new Date().toISOString(), date: C.date(state), cleared: state.cleared, status: state.status,
        fame: state.fame, orders: state.orders, cities: state.cities, officers: state.officers, side: state.side,
        claimedEvents: state.claimedEvents, settledBattles: state.settledBattles, lastReport: state.lastReport,
        search: state.search, commands: state.commands, campaignLog: state.log, activeBattle: state.activeBattle,
      }, null, 2));
      toast('已导出复盘 JSON（含去重表与指令记录）。');
    } else if (d === 'export-text') {
      const text = state.log.map(l => '[' + l.date + '] ' + l.message).join('\n');
      download('han-h0-log-' + state.year + 'm' + state.month + '.txt', text, 'text/plain');
      toast('已导出文字纪事。');
    }
    return;
  }

  const dlg = b.dataset.dialog;
  if (dlg) {
    if (dlg === 'close') closeDialog();
    else if (dlg === 'confirm-month') {
      const manual = modal.querySelector<HTMLInputElement>('input[name="defmode"]:checked')?.value === 'manual';
      const nm = state.month === 12 ? (state.year + 1) + '年1月' : state.year + '年' + (state.month + 1) + '月';
      closeDialog();
      if (dispatch({ type: 'month', manualDefense: manual })) {
        if (state.activeBattle?.kind === 'defense') toast('平原守城战开始：击破张宝，或坚守8回合并保住城池格(12,5)。');
        else toast('月末账目已结算，进入 ' + nm);
      }
    }
    else if (dlg === 'settle') confirmSettle();
    else if (dlg === 'retry') retryBattle();
    else if (dlg === 'battle-undo') undoBattle();
    else if (dlg === 'confirm-retreat') confirmSettle(true);
  }
});

$('home-select').addEventListener('change', () => { homeCity = $('home-select').value; inspectedCity = homeCity; draft = {}; renderStrategy(); });
$('cmd-tabs').addEventListener('click', e => { const b = eventButton(e,'[data-tab]'); if (b) switchTab(b.dataset.tab as Tab); });

$('command-form').addEventListener('input', e => {
  if (e.target instanceof HTMLSelectElement && tab === 'march' && e.target.name === 'commander') draft.commander = e.target.value;
  updateCommandPreview();
});
$('command-fields').addEventListener('change', e => {
  syncDraftFromDom();
  if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) return;
  if (e.target.name === 'course') { ui.course = e.target.value as Course; draft.students = undefined; renderCommandPanel(); return; }
  if (e.target.name === 'mission') { ui.kind = e.target.value as Mission; renderCommandFieldsOnly(); return; }
  if (e.target.name === 'student') {
    const checked = [...$('command-fields').querySelectorAll<HTMLInputElement>('input[name="student"]:checked')];
    if (checked.length > 2) { if (e.target instanceof HTMLInputElement) e.target.checked=false; draft.students = [...$('command-fields').querySelectorAll<HTMLInputElement>('input[name="student"]:checked')].map(x => x.value); toast('一门课最多同时带 2 名学生。'); }
    updateCommandPreview(); return;
  }
  if (e.target.dataset.marchOfficer !== undefined || e.target.name === 'officer' || e.target.name === 'formation') {
    renderCommandFieldsOnly(); return;
  }
  updateCommandPreview();
});
function renderCommandFieldsOnly() {
  // 保留 draft 重新生成表单字段（不改动 tab 面板选中按钮）
  syncDraftFromDom();
  renderCommandPanel();
}

$('command-form').addEventListener('submit', e => {
  e.preventDefault();
  let cmd;
  try { cmd = buildCommand(); } catch (err) { toast(errorText(err)); return; }
  const run = () => dispatch(cmd);
  if (cmd.type === 'launch') {
    const m = C.missionOptions(state, homeCity).find(x => x.kind === cmd.kind)!;
    const py = C.getCity(state, 'pingyuan');
    const warns = [];
    if (cmd.kind !== 'siege') warns.push('出征「' + m.name + '」将立即放弃并永久关闭另一项二月支线（无论本次胜败），同时进入战场。');
    else if (!state.side.closed && py.faction === 'yellow') warns.push('首次直接攻取平原将立即关闭尚未出发的救援与截粮支线（之后仍可在次月花 400 金追访崔琰）。');
    if (cmd.kind === 'siege' && state.grainDelayReady) warns.push('本次攻平原将消耗「断粮延迟」凭证（援军延至第4相位抵达、第5相位出手），无论此战胜败皆消耗且只生效一次。');
    const home = C.getCity(state, homeCity);
    if (cmd.detachments.some(d => d.officer === home?.governor)) warns.push('当前太守随军出征将自动卸任，回城后不会自动复任。');
    if (!warns.length) { run(); return; }
    openDialog('<div class="eyebrow">出征确认 · 不可逆选择请留意</div><h2>确认率军出击？</h2><p class="dialog-lead">' + esc(m?.name || '') + ' · ' + cmd.detachments.map(d => C.requireOfficer(state, d.officer).name + ' ' + d.troops + '兵(' + B.FORMATIONS[d.formation].name + ')').join('、') + '</p>' +
      '<ul class="instructions">' + warns.map(w => '<li><span style="color:#f0c896">' + esc(w) + '</span></li>').join('') + '</ul>' +
      '<div class="dialog-actions"><button type="button" data-dialog="close">再检查一下编成</button><button type="button" class="primary" data-confirm-launch="1">确认出兵</button></div>');
    const btn = modal.querySelector<HTMLButtonElement>('[data-confirm-launch]');
    btn!.onclick = () => { closeDialog(); run(); };
    return;
  }
  run();
});

$('undo-btn').onclick = undoStrategy;
$('month-btn').onclick = openMonthModal;
$('export-log-btn').onclick = () => { download('han-h0-log-' + state.year + 'm' + state.month + '.txt', state.log.map(l => '[' + l.date + '] ' + l.message).join('\n'), 'text/plain'); toast('已导出文字纪事。'); };

$('preset-btn').onclick = openPresetModal;
$('io-btn').onclick = openIoModal;
$('help').onclick = openHelpModal;
$('world-btn').onclick = () => { if (busy) return; showWorld = true; setDrawer(); render(); };
$('resume-battle-btn').onclick = () => { showWorld = false; setDrawer(); render(); focusBattle(); };
$('settings-btn').onclick = () => {
  openDialog('<div class="eyebrow">汉末风暴 · 立志篇</div><h2>沙盘设置</h2><p>进度会自动保存在当前浏览器。</p><div class="dialog-actions settings-actions"><button data-setting="help">玩法说明</button><button data-setting="save">存档管理</button><button data-setting="preset">预设战局</button><button data-setting="reset">重新开始</button><button class="primary" data-dialog="close">返回地图</button></div>');
  modal.querySelectorAll<HTMLButtonElement>('[data-setting]').forEach(button => { button.onclick = () => {
    closeDialog();
    const actions:Record<string,()=>void> = {help:openHelpModal,save:openIoModal,preset:openPresetModal,reset:()=> $('reset').click()};
    actions[button.dataset.setting!]();
  }; });
};
$('reset').onclick = () => {
  openDialog('<div class="eyebrow">重新开始</div><h2>重开一局标准测试？</h2><p>将开启 184 年正月新局并覆盖本机自动存档（与战术 0.1、八城 0.2 互不影响）。</p><div class="dialog-actions"><button data-dialog="close">取消</button><button class="primary" data-dialog="confirm-reset">重开正月新局</button></div>');
  const ok = modal.querySelector<HTMLButtonElement>('[data-dialog="confirm-reset"]');
  ok!.onclick = () => newGame('standard');
};

$('import-file').addEventListener('change', () => {
  const file = $('import-file').files?.[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      ({ state, preBattle, history, homeCity } = C.restoreSave(data));
      inspectedCity = homeCity;
      showWorld = true; setDrawer();
      draft = {}; resetModes(); battleHistory = []; selected = null;
      save(); closeDialog(); render();
      toast('存档导入成功：' + C.date(state) + (state.activeBattle ? '（当前处于战斗中）' : ''));
    } catch (err) { toast('导入失败：' + errorText(err)); }
    $('import-file').value = '';
  };
  reader.readAsText(file);
});

modal.addEventListener('cancel', () => { /* 原生 Esc 关闭即可 */ });

document.addEventListener('keydown', e => {
  if (e.target instanceof HTMLElement && e.target.matches('input, textarea, select')) { if (e.key === 'Escape') e.target.blur(); return; }
  if (busy) return;
  if (e.key === '?') { e.preventDefault(); openHelpModal(); return; }
  if (modal.open || busy) { if (e.key === 'Escape' && !modal.open) { resetModes(); renderBattle(); } return; }
  if (e.key === 'Escape' && openDrawer) { setDrawer(); return; }
  if (state.activeBattle && !showWorld) {
    if (e.key.toLowerCase() === 'z') { e.preventDefault(); undoBattle(); }
    else if (e.key.toLowerCase() === 't') { showThreat = !showThreat; renderBattle(); }
    else if (e.key === 'Escape') { resetModes(); renderBattle(); }
    else if (/^[1-3]$/.test(e.key)) {
      const t = tac(), u = t?.units.filter(x => x.side === 'player' && B.alive(x))[+e.key - 1];
      if (u) chooseUnit(u.id);
    }
  } else {
    if (e.key.toLowerCase() === 'z') { e.preventDefault(); undoStrategy(); }
  }
});

// ── 主渲染入口 ──────────────────────────────────────────────────
function renderStrategy() {
  document.body.classList.remove('in-battle');
  $('battle-view').hidden = true; $('strategy-view').hidden = false;
  renderEmpireBar(); renderGoalBanner(); renderMapAndCity(); renderOfficers();
  renderCommandPanel(); renderWarningsAndLog();
  renderMapHud();
}
function render() {
  document.body.classList.toggle('in-battle', !!state.activeBattle && !showWorld);
  renderMapHud();
  if (state.activeBattle && !showWorld) {
    renderEmpireBar(); renderGoalBanner();
    renderBattle();
  } else renderStrategy();
}

loadSaved();
mountIcons();
render();

