import type {Game,Command,Goal} from '../model.ts';
import {byId as $,eventButton,escapeHtml as esc} from '../../ui/dom.ts';
import {errorText,keys} from '../../core/util.ts';
import type {Point,Skill} from '../../core/model.ts';
import * as C from './engine.ts';
import * as H from '../engine.ts';
import {viewController} from '../../render/view.ts';
const sceneView=viewController($('view-mode'),toast);
const modal = $('modal'), KEY = 'han-campaign-v1';
const labels = { gold: '金', food: '粮', troops: '兵员', agriculture: '农业', commerce: '商业', flood: '水利', defense: '城防', order: '治安', support: '民心', training: '训练', morale: '士气' };
let state = C.createGame(), history:Game[] = [], inspected = 'zhuo', home = 'zhuo', department = 'interior', action = 'farm', chosenOfficer = '';
let selected = '', battleAction:Skill|'move' = 'move', chargePoint:Point|null=null, threat = false;
try {
  const saved = JSON.parse(localStorage.getItem(KEY)??'null');
  if (saved?.version === 1 && saved.state?.mode === 'sandbox' && Array.isArray(saved.state.cities) && Array.isArray(saved.state.officers)) { state = saved.state; history = saved.history || []; }
} catch { /* A new game remains playable. */ }
let toastTimer:number|undefined;
function toast(message:string) { $('toast').textContent = message; $('toast').classList.add('visible'); clearTimeout(toastTimer);toastTimer=window.setTimeout(() => $('toast').classList.remove('visible'), 3500); }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ version: 1, state, history: history.slice(-20) })); $('save-status').textContent = '已在本机保存'; }
  catch { $('save-status').textContent = '存储不可用 · 可导出战报'; }
}
function dialog(html:string) { modal.innerHTML = html; if (!modal.open) modal.showModal(); }
function dispatch(command:Command) {
  try {
    const next = C.command(state, command); history.push(state); if (history.length > 40) history.shift(); state = next;
    battleAction = 'move'; chargePoint = null; chosenOfficer = ''; save(); render();
  } catch (e) { toast(errorText(e)); }
}
function render() {
  const cities = C.friendly(state);
  if (!cities.some(c => c.id === home)) home = cities[0]?.id || state.cities[0].id;
  $('date').textContent = state.year + '年 ' + String(state.month).padStart(2, '0') + '月';
  const total = (k:keyof typeof labels) => cities.reduce((sum, c) => sum + c[k], 0);
  $('empire-bar').innerHTML = [['名声', state.fame, '下月' + C.maxOrders(state) + '令'], ['本月命令', state.orders, '/ ' + C.maxOrders(state)], ['治下城池', cities.length, '/ 8'], ['府库总金', total('gold'), '金'], ['军粮总计', total('food'), '粮'], ['在城兵员', total('troops'), '人']].map(([name, value, unit]) => '<div><small>' + name + '</small><strong>' + value + '</strong><em>' + unit + '</em></div>').join('');
  $('strategy').hidden = !!state.activeBattle; $('siege').hidden = !state.activeBattle;
  $('home').innerHTML = cities.map(c => '<option value="' + c.id + '" ' + (c.id === home ? 'selected' : '') + '>' + c.name + '</option>').join('');
  $('campaign-result').hidden = state.status === 'playing';
  $('campaign-result').textContent = state.status === 'won' ? '黄巾三城已平定，战略试演完成。可以回退复盘，或重开另一条路线。' : '根据地尽失，本局结束。可以回退或重开。';
  $('undo').disabled = !history.length; $('month').disabled = !!state.activeBattle || state.status !== 'playing';
  $('next-hint').textContent = state.activeBattle ? '战场与战略一并存档，回退会同时恢复资源与行动。' : state.warnings.length ? '本月末有来袭预告，进入下月前请检查守军。' : state.orders ? '命令可留空，月末自动结税、耗粮；九月秋收。' : '本月命令已用完，可进入下月。';
  renderMap(); renderCity(); renderOfficers(); renderCouncil(); renderActions(); renderRelations();
  if(!state.activeBattle)void sceneView.render({kind:'world',cities:state.cities,selected:inspected});
  $('campaign-log').innerHTML = state.log.slice(-35).map(l => '<p class="' + l.kind + '"><span>' + esc(l.date) + '</span>' + esc(l.message) + '</p>').join('');
  $('campaign-log').scrollTop = $('campaign-log').scrollHeight;
  if (state.activeBattle) renderBattle();
}
function renderMap() {
  const edges = state.cities.flatMap(c => c.neighbors.filter(id => c.id < id).map(id => [c, C.getCity(state, id)!]));
  $('city-labels').innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + edges.map(([a, b]) => '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"></line>').join('') + '</svg>' + state.cities.map(c => '<button class="map-city ' + c.faction + (inspected === c.id ? ' inspected' : '') + '" data-city="' + c.id + '" style="left:' + c.x + '%;top:' + c.y + '%" aria-pressed="' + (inspected === c.id) + '"><b>' + c.name + '</b><small>' + state.factions.find(f => f.id === c.faction)!.name + ' · ' + (c.faction === 'liu' || c.intelUntil > state.tick ? c.troops + '兵' : '未侦察') + '</small></button>').join('');
}
function renderCity() {
  const c = C.getCity(state, inspected)!, visible = c.faction === 'liu' || c.intelUntil > state.tick;
  const stats = visible ? keys(labels).map(k => '<div><span>' + labels[k] + '</span><b>' + c[k] + '</b></div>').join('') : '<p class="empty">尚无详细情报。从邻接我方城派遣武将侦察，可显示守军、资源与城防。</p>';
  $('city-info').innerHTML = '<div class="city-title"><h2>' + c.name + '</h2><span>' + state.factions.find(f => f.id === c.faction)!.name + (c.governor ? ' · 太守 ' + C.getOfficer(state, c.governor)!.name : '') + '</span></div><div class="city-stats">' + stats + '</div><p class="city-note">邻接：' + c.neighbors.map(id => C.getCity(state, id)!.name).join('、') + (visible ? '。驻兵每月耗粮 ' + Math.ceil(c.troops / 20) + '；九月秋收。' : '。可从相邻城出征或施计。') + '</p>';
}
function renderOfficers() {
  $('officers').innerHTML = '<table><thead><tr><th>武将 / 驻地</th><th>武 / 统 / 智 / 魅</th><th>担当</th><th>忠诚</th><th>勇名 / 带兵</th><th>阵形 / 状态</th></tr></thead><tbody>' + state.officers.filter(o => o.faction === 'liu').map(o => '<tr class="' + (o.acted ? 'spent-officer' : '') + '"><td><strong>' + o.name + '</strong><br><span class="officer-formations">' + C.getCity(state, o.city)!.name + '</span></td><td>' + [o.str, o.ldr, o.int, o.cha].join(' / ') + '</td><td>' + (C.DEPARTMENTS[o.department??''] || '未定') + '</td><td>' + o.loyalty + '</td><td>' + o.bravery + ' / ' + C.capacity(o) + '</td><td><span class="officer-formations">' + o.formations.map(f => C.FORMATIONS[f].name).join('、') + '</span><br>' + (o.acted ? '本月已行动' : '待命') + '</td></tr>').join('') + '</tbody></table>';
}
function renderCouncil() {
  const goal = state.objective;
  if (!goal) { $('council').innerHTML = '<p>本年度选择一个目标。评定不消耗命令。</p><div class="council-goals"><button data-goal="grain">积粮1500</button><button data-goal="fame">名声+60</button><button data-goal="conquest">攻取一城</button></div>'; return; }
  const value = Math.max(0, C.objectiveProgress(state));
  $('council').innerHTML = '<p>' + { grain: '军粮净增', fame: '势力名声增长', conquest: '城池净增' }[goal.kind] + ' · ' + (goal.claimed ? '已达成，奖励已领取' : value + ' / ' + goal.target) + '</p><div class="council-progress"><i style="width:' + Math.min(100, value / goal.target * 100) + '%"></i></div><small>目标每年选择一次，达成名声+50。</small>';
}
function renderActions() {
  $('departments').innerHTML = Object.entries(C.DEPARTMENTS).map(([id, name]) => '<button type="button" data-department="' + id + '" class="' + (department === id ? 'current' : '') + '">' + name + '</button>').join('');
  $('actions').innerHTML = Object.entries(C.ACTIONS).filter(([, a]) => a.department === department).map(([id, a]) => '<button type="button" data-action="' + id + '" class="' + (action === id ? 'current' : '') + '">' + a.name + '</button>').join('');
  renderForm();
}
function option(id:string, label:string, selected = false) { return '<option value="' + esc(id) + '"' + (selected ? ' selected' : '') + '>' + esc(label) + '</option>'; }
function field(label:string, content:string) { return '<label class="form-row"><span>' + label + '</span>' + content + '</label>'; }
function renderForm() {
  const c = C.getCity(state, home)!, available = C.stationed(state, c).filter(o => !o.acted), a = C.ACTIONS[action];
  if (!available.some(o => o.id === chosenOfficer)) chosenOfficer = available[0]?.id || '';
  const officer = C.getOfficer(state, chosenOfficer);
  let html = '<p>' + a.desc + '<br>消耗：1条命令，执行武将本月行动' + (a.gold ? '，金' + a.gold : '') + (a.food ? '，粮' + a.food : '') + '。</p>';
  html += field(action === 'march' ? '主将' : '执行武将', '<select name="officer" id="actor">' + (available.length ? available.map(o => option(o.id, o.name + ' · ' + (C.DEPARTMENTS[o.department??''] || '未定担当'), o.id === chosenOfficer)).join('') : option('', '本城无人可行动')) + '</select>');
  if (['spy', 'sabotage', 'rumor', 'march', 'transfer'].includes(action)) {
    const targets = c.neighbors.map(id => C.getCity(state, id)!).filter(t => action === 'transfer' ? t.faction === 'liu' : t.faction !== 'liu').sort((a, b) => Number(b.faction === 'yellow') - Number(a.faction === 'yellow'));
    html += field('目标城市', '<select name="target">' + (targets.length ? targets.map(t => option(t.id, t.name + (C.allied(state, t.faction) ? '（盟约有效）' : ''))).join('') : option('', '没有合法目标')) + '</select>');
  }
  if (['gift', 'alliance'].includes(action)) html += field('目标势力', '<select name="faction">' + state.factions.filter(f => f.id !== 'liu' && state.cities.some(c => c.faction === f.id)).map(f => option(f.id, f.name + ' · 关系' + state.relations[f.id].value)).join('') + '</select>');
  if (['hire', 'reward'].includes(action)) {
    const people = state.officers.filter(o => o.city === home && (action === 'hire' ? !o.faction && o.discovered : o.faction === 'liu'));
    html += field('目标人物', '<select name="person">' + (people.length ? people.map(o => option(o.id, o.name + ' · 忠诚' + o.loyalty)).join('') : option('', '暂无符合人物')) + '</select>');
  }
  if (action === 'appoint') html += field('任命', '<select name="role">' + option('governor', '本城太守') + Object.entries(C.DEPARTMENTS).map(([id, name]) => option(id, name + '担当')).join('') + '</select>');
  if (action === 'study') html += field('研习阵形', '<select name="formation">' + Object.entries(C.FORMATIONS).filter(([id]) => !officer?.formations.includes(id)).map(([id, f]) => option(id, f.name + ' · ' + f.desc)).join('') + '</select>');
  if (action === 'transfer') {
    for (const k of ['gold', 'food', 'troops'] as const) html += field(labels[k], '<input name="' + k + '" type="number" min="0" max="' + c[k] + '" value="0" required>');
    html += '<label class="form-row"><span>武将</span><span><input type="checkbox" name="moveOfficer" checked> 执行武将一并迁入</span></label><p>运兵另耗粮 ceil(兵员÷20)，输送后的训练按兵力加权。</p>';
  }
  if (action === 'march') {
    const sorted = available.slice().sort((a, b) => Number(b.id === chosenOfficer) - Number(a.id === chosenOfficer));
    html += '<p>主将须勾选，最多三队。军粮消耗=总兵力÷5向上取整。守军详细兵力需先侦察。</p>';
    html += sorted.map((o, i) => '<div class="deployment" data-detachment="' + o.id + '"><div class="deployment-top"><label><input type="checkbox" name="deploy-' + o.id + '" ' + (i < 3 ? 'checked' : '') + '> ' + o.name + '</label><small>上限 ' + C.capacity(o) + '</small></div><div class="deployment-controls"><input type="number" name="troops-' + o.id + '" min="500" max="' + C.capacity(o) + '" step="100" value="' + Math.min(1500, C.capacity(o)) + '" aria-label="' + o.name + '兵力"><select name="formation-' + o.id + '" aria-label="' + o.name + '阵形">' + o.formations.map(id => option(id, C.FORMATIONS[id].name + ' · ' + C.FORMATIONS[id].desc, id === o.formation)).join('') + '</select></div></div>').join('');
  }
  $('command-fields').innerHTML = html; updatePreview();
}
function readCommand() {
  const form = new FormData($('command-form')), command:Command = {type:action,city:home,officer:String(form.get('officer')??'')};
  for (const key of ['target', 'faction', 'person', 'role', 'formation'] as const) if (form.has(key)) command[key] = String(form.get(key));
  if (action === 'transfer') { for (const key of ['gold', 'food', 'troops'] as const) command[key] = Number(form.get(key)); command.moveOfficer = form.has('moveOfficer'); }
  if (action === 'march') command.detachments = [...$('command-fields').querySelectorAll<HTMLElement>('[data-detachment]')].filter(row => form.has('deploy-' + row.dataset.detachment)).map(row => ({ officer: row.dataset.detachment!, troops: Number(form.get('troops-' + row.dataset.detachment)), formation: String(form.get('formation-' + row.dataset.detachment)) }));
  return command;
}
function updatePreview() {
  const p = C.preview(state, readCommand()), out = $('command-preview');
  out.classList.toggle('invalid-preview', !p.ok);
  out.textContent = p.ok ? p.changes.map(x => labels[x.field] + ' ' + x.before + '→' + x.after).concat(p.targetChanges.map(x => '目标' + labels[x.field] + ' ' + x.before + '→' + x.after)).concat(p.fame ? ['名声 ' + (p.fame > 0 ? '+' : '') + p.fame] : []).concat([p.message]).join('；') : p.message;
  $('execute').disabled = !p.ok || state.status !== 'playing' || !!state.activeBattle;
  $('execute').textContent = action === 'march' ? '出征 · 进入战场 →' : '执行' + C.ACTIONS[action].name;
}
function renderRelations() {
  $('relations').innerHTML = state.factions.filter(f => f.id !== 'liu').map(f => '<div class="diplomacy-row"><b>' + f.name + '</b><span>关系 ' + state.relations[f.id].value + ' · ' + (C.allied(state, f.id) ? '盟约余' + (state.relations[f.id].allianceUntil - state.tick) + '月' : '未结盟') + '</span></div>').join('');
  $('warnings').innerHTML = state.warnings.length ? state.warnings.map(w => '<p>' + C.getCity(state, w.from)!.name + ' → ' + C.getCity(state, w.target)!.name + '<br>本月末来袭，战力' + w.power + '；我方守备战力=兵员×(1+训练÷100+城防÷200)。</p>').join('') : '<p class="city-note">本月暂无来袭。敌军每三个月公开一次进攻预告。</p>';
}
const battle = () => state.activeBattle?.tactical;
const battleUnit = () => battle()?.units.find(u => u.id === selected && H.alive(u));
function battleMoves() {
  const b = battle(), u = battleUnit();
  if (!b || !u || u.side !== 'player' || u.acted || b.status !== 'playing' || u.moved) return new Map();
  return ['move', 'charge'].includes(battleAction) ? H.reachable(b, u, H.movePoints(u) + (battleAction === 'charge' ? 2 : 0)) : new Map();
}
function battleTargets() {
  const b = battle(), u = battleUnit();
  if (!b || !u || u.side !== 'player' || u.acted || b.status !== 'playing' || (battleAction === 'charge' && !chargePoint)) return [];
  return H.targets(b, chargePoint ? { ...u, ...chargePoint } : u, battleAction === 'move' ? 'attack' : battleAction);
}
function renderBattle() {
  const ticket = state.activeBattle!, b = ticket.tactical;
  if (!battleUnit()) selected = H.living(b).find(u => u.side === 'player')?.id || '';
  const u = battleUnit(), moves = battleMoves(), targets = new Set(battleTargets().map(t => H.key(t.x, t.y))), danger = threat ? H.threat(b) : new Set();
  $('siege-title').textContent = C.getCity(state, ticket.from)!.name + ' → ' + C.getCity(state, ticket.to)!.name + ' · 攻城';
  $('siege-turn').textContent = b.status === 'playing' ? '第 ' + b.round + ' / 12 回合' : b.reason??'';
  $('siege-board').style.setProperty('--cols', String(b.width)); $('siege-board').style.setProperty('--rows', String(b.height));
  let html = '';
  for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) {
    const k = H.key(x, y), t = H.at(b, x, y), terrain = b.map[y][x];
    html += '<button class="tile ' + terrain + (moves.has(k) ? ' movable' : '') + (targets.has(k) ? ' targetable' : '') + (danger.has(k) ? ' danger' : '') + (t?.id === selected ? ' selected' : '') + '" data-x="' + x + '" data-y="' + y + '" aria-label="' + (x + 1) + ',' + (y + 1) + ' ' + H.TERRAINS[terrain].name + (t ? ' ' + t.name + ' 兵力' + t.hp + '/' + t.maxHp : '') + '">';
    if (t) html += '<span class="piece ' + t.side + (t.acted ? ' spent' : '') + '"><span class="piece-glyph">' + t.name.slice(-1) + '</span><span class="hp-track"><i style="width:' + t.hp / t.maxHp * 100 + '%"></i></span>' + (t.counter ? '<span class="counter-dot">↺</span>' : t.shaken ? '<span class="status-dot">!</span>' : '') + '</span>';
    else html += '<span class="terrain-mark">' + ({plain:'',river:'',ford:'',bridge:'', forest: '♠', high: '▴', city: '▥' }[terrain] || '') + '</span>';
    if (chargePoint?.x === x && chargePoint?.y === y) html += '<span class="ghost">↠</span>';
    html += '</button>';
  }
  $('siege-board').innerHTML = html;
  $('siege-surface').style.setProperty('--cols',String(b.width));
  $('siege-surface').style.setProperty('--rows',String(b.height));
  void sceneView.render({kind:'battle',battle:{...b,kind:'siege',campaignBattleId:ticket.id},selected,host:'siege-surface'});
  $('siege-squad').innerHTML = b.units.filter(u => u.side === 'player').map(t => '<button data-bunit="' + t.id + '" class="' + (t.id === selected ? 'chosen' : '') + '" ' + (!H.alive(t) ? 'disabled' : '') + '>' + t.name + '<small>' + t.hp + '/' + t.maxHp + (t.acted ? ' · 已动' : '') + '</small></button>').join('');
  $('siege-unit').innerHTML = u ? '<div class="eyebrow">' + (u.side === 'player' ? '我军' : '敌军') + ' · ' + H.JOBS[u.job].name + '</div><h2>' + u.name + '</h2><p>兵力 ' + u.hp + '/' + u.maxHp + ' · 技力 ' + u.mp + '/' + u.maxMp + '<br>移动 ' + H.movePoints(u) + ' · 士气 ' + u.morale + ' · ' + (u.counter ? '反击已用' : u.shaken ? '动摇，无法反击' : '反击可用') + '<br>' + C.FORMATIONS[u.formation??'balanced'].name + '：' + C.FORMATIONS[u.formation??'balanced'].desc + '</p>' + (u.side === 'player' ? '<div class="action-grid">' + (['move', 'attack', ...H.skills(b, u), 'guard', 'potion'] as const).map(id => '<button type="button" data-baction="' + id + '" class="action ' + (battleAction === id ? 'current' : '') + '" ' + (b.status !== 'playing' || u.acted || (id === 'move' && u.moved) || (id === 'charge' && u.moved) || (id!=='move' && H.SKILLS[id].cost > u.mp) || (id === 'potion' && (!b.potions || u.hp === u.maxHp)) ? 'disabled' : '') + '>' + (id === 'move' ? '移动' : H.SKILLS[id].name) + (id!=='move' && H.SKILLS[id].cost ? '<small>' + H.SKILLS[id].cost + ' MP</small>' : '') + '</button>').join('') + '</div><p>' + (battleAction === 'move' ? '蓝框移动；点击范围内敌人可直接普攻。' : H.SKILLS[battleAction].desc) + '</p>' : '<p>可查看敌军兵力、阵形和威胁范围。</p>') + '<button type="button" data-bthreat class="wide">' + (threat ? '隐藏' : '显示') + '敌军威胁</button>' : '';
  $('siege-preview').textContent = b.status !== 'playing' ? (b.reason??'') : battleAction === 'charge' ? chargePoint ? '落点已选，点击相邻高亮敌人发动疾驰。' : '疾驰：先选蓝框落点，再点击相邻敌人。' : '悬停或聚焦目标，查看伤害与反击。';
  $('siege-end').hidden = b.status !== 'playing'; $('siege-retreat').hidden = b.status !== 'playing'; $('siege-settle').hidden = b.status === 'playing';
  $('siege-log').innerHTML = b.log.slice(-20).map(l => '<p class="' + l.kind + '"><span>' + l.round + '</span>' + esc(l.message) + '</p>').join('');
  $('siege-log').scrollTop = $('siege-log').scrollHeight;
}
$('world-map').onclick = e => { const b = eventButton(e,'[data-city]'); if (!b) return; inspected = b.dataset.city!; if (C.getCity(state, inspected)!.faction === 'liu') { home = inspected; chosenOfficer = ''; } render(); };
$('home').onchange = () => { home = inspected = $('home').value; chosenOfficer = ''; render(); };
$('departments').onclick = e => { const b = eventButton(e,'[data-department]'); if (!b) return; department = b.dataset.department!; action = Object.keys(C.ACTIONS).find(id => C.ACTIONS[id].department === department)??'farm'; renderActions(); };
$('actions').onclick = e => { const b = eventButton(e,'[data-action]'); if (!b) return; action = b.dataset.action!; renderActions(); };
$('command-form').onchange = e => { if (e.target instanceof HTMLSelectElement && e.target.id === 'actor') { chosenOfficer = e.target.value; renderForm(); } else updatePreview(); };
$('command-form').oninput = updatePreview;
$('command-form').onsubmit = e => { e.preventDefault(); dispatch(readCommand()); };
$('council').onclick = e => { const b = eventButton(e,'[data-goal]'); if (b) dispatch({ type: 'council', goal: b.dataset.goal as Goal }); };
$('undo').onclick = () => { if (!history.length) return; state=history.pop()!; chosenOfficer = ''; battleAction = 'move'; chargePoint = null; save(); render(); toast('已恢复完整战略与战场状态。'); };
$('month').onclick = () => {
  if (state.warnings.length || state.orders) dialog('<div class="eyebrow">月末结算</div><h2>进入下月</h2><p>剩余' + state.orders + '条命令不会保留。' + (state.warnings.length ? '本月有已预告的来袭，将先结算守城。' : '') + '月末会自动收入税金、消耗军粮。</p><div class="dialog-actions"><button data-modal="close">继续经营</button><button data-modal="month" class="primary">结算并进入下月</button></div>');
  else dispatch({ type: 'month' });
};
$('reset').onclick = () => dialog('<h2>重新起兵</h2><p>当前战略进度会重置。战术试演的存档独立保存。</p><div class="dialog-actions"><button data-modal="close">继续本局</button><button data-modal="reset" class="primary">重开战略试演</button></div>');
$('guide').onclick = () => dialog('<div class="eyebrow">群雄战略 / 0.2</div><h2>从一座城，到一片天下。</h2><ol class="instructions"><li><b>评定定方向</b><span>每年选择一个目标；名声每增加200，下月命令数增加1，最多6条。</span></li><li><b>武将与命令都有取舍</b><span>每月每位武将一次命令；出征所有参战武将都视为已行动。太守提高月税与秋收，出征时自动卸任。</span></li><li><b>养兵之前先算粮</b><span>每月耗粮=驻兵÷20向上取整，九月秋收。募兵降低平均训练；可买粮、赈济、修水利。</span></li><li><b>先谋划，再攻城</b><span>赠礼达到关系60可结盟；侦察公开敌城情报，破坏降低城防。军事→出征，编入1至3队、选择已学阵形；首战可试关羽、张飞、刘备。</span></li><li><b>打下城池，还要经营</b><span>占城后参战武将驻新城。输送能把武将与钱粮兵运到邻城。敌军进攻提前一个月公开，原型守城采用确定战力结算。</span></li></ol><p class="small-note">目标：攻取平原、濮阳、邺城。当前为八城核心闭环；完整系统范围与未实现内容见项目文档13。单挑、水战、战中变阵、宝物、俘虏和委任尚未开放。Z回退；战场T切换威胁，Esc取消技能。存档只保存在本机。</p><div class="dialog-actions"><button data-modal="close" class="primary">开始经略</button></div>');
modal.onclick = e => {
  const b = eventButton(e,'[data-modal]'); if (!b) return;
  const a = b.dataset.modal; modal.close();
  if (a === 'month') dispatch({ type: 'month' });
  if (a === 'reset') { state = C.createGame(); history = []; inspected = home = 'zhuo'; chosenOfficer = ''; save(); render(); }
  if (a === 'retreat') dispatch({ type: 'retreat' });
};
$('siege-board').onclick = e => {
  const cell = eventButton(e,'[data-x]'); if (!cell || !battle()) return;
  const x = +cell.dataset.x!, y = +cell.dataset.y!, b = battle()!, u = battleUnit(), occupant = H.at(b, x, y), target = battleTargets().find(t => t.x === x && t.y === y);
  if (target && u?.side === 'player' && !u.acted) { dispatch({ type: 'battle', command: { type: 'action', unit: u.id, skill: battleAction === 'move' ? 'attack' : battleAction, target: target.id, ...(chargePoint || {}) } }); return; }
  if (battleAction === 'charge' && battleMoves().has(H.key(x, y))) { chargePoint = { x, y }; renderBattle(); return; }
  if (occupant) { selected = occupant.id; battleAction = 'move'; chargePoint = null; renderBattle(); return; }
  if (u && battleAction === 'move' && battleMoves().has(H.key(x, y))) dispatch({ type: 'battle', command: { type: 'move', unit: u.id, x, y } });
};
for (const event of ['pointerover', 'focusin']) $('siege-board').addEventListener(event, e => {
  const cell = eventButton(e,'[data-x]'), b = battle(), u = battleUnit(); if (!cell || !b || !u) return;
  const x = +cell.dataset.x!, y = +cell.dataset.y!, target = battleTargets().find(t => t.x === x && t.y === y), skill = battleAction === 'move' ? 'attack' : battleAction;
  if (!target || !('hp' in target)) { $('siege-preview').textContent = H.TERRAINS[b.map[y][x]].name + ' · 坐标' + (x + 1) + ',' + (y + 1); return; }
  const p = H.preview(b, chargePoint ? { ...u, ...chargePoint } : u, target, skill);
  $('siege-preview').textContent = target.name + (p.damage !== undefined ? '：伤害' + p.damage + '，反击' + p.counter + (p.push ? '，推离1格' : '') : p.heal ? '：恢复' + Math.min(p.heal, target.maxHp - target.hp) : '：点击执行' );
});
$('siege-squad').onclick = e => { const b = eventButton(e,'[data-bunit]'); if (b) { selected = b.dataset.bunit!; battleAction = 'move'; chargePoint = null; renderBattle(); } };
$('siege-unit').onclick = e => {
  if (eventButton(e,'[data-bthreat]')) { threat = !threat; renderBattle(); return; }
  const b = eventButton(e,'[data-baction]'), u = battleUnit(); if (!b || !u) return;
  const skill = b.dataset.baction as Skill|'move';
  if (skill!=='move' && H.SKILLS[skill]?.type === 'self') dispatch({ type: 'battle', command: { type: 'action', unit: u.id, skill } });
  else { battleAction = skill; chargePoint = null; renderBattle(); }
};
$('siege-end').onclick = () => dispatch({ type: 'battle', command: { type: 'end' } });
$('siege-settle').onclick = () => { if(!state.activeBattle)return;const target = state.activeBattle.to; dispatch({ type: 'settle' }); inspected = target; render(); };
$('siege-retreat').onclick = () => dialog('<h2>撤军返回</h2><p>按当前剩余兵力结算，至少30%兵员作为伤员归队，名声−5。出征命令与军粮已消耗。</p><div class="dialog-actions"><button data-modal="close">继续战斗</button><button data-modal="retreat" class="primary">撤军</button></div>');
$('export').onclick = () => {
  const blob = new Blob([JSON.stringify({ prototype: 'campaign-0.2', state }, null, 2)], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = 'han-campaign-' + state.year + '-' + state.month + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast('已导出完整状态与指令记录。');
};
document.addEventListener('keydown', e => {
  if (modal.open || e.target instanceof Element && e.target.matches('input, select, textarea')) return;
  if (e.key.toLowerCase() === 'z') { e.preventDefault(); $('undo').click(); }
  if (state.activeBattle && e.key.toLowerCase() === 't') { threat = !threat; renderBattle(); }
  if (state.activeBattle && e.key === 'Escape') { battleAction = 'move'; chargePoint = null; renderBattle(); }
});
render();
