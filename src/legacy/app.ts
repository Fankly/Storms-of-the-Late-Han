import type {Battle,Unit,Order} from './model.ts';
interface PlayEvent {type?:string;round?:number;elapsed?:number;command?:Order}
interface Archive {state:Battle;events:PlayEvent[];elapsed:number}
interface Save {version:number;state:Battle;history:Battle[];archive:Archive[];events:PlayEvent[];started:number}
import {byId as $,eventButton,escapeHtml as esc} from '../ui/dom.ts';
import {errorText} from '../core/util.ts';
import type {Point,Skill,CombatPreview} from '../core/model.ts';
import * as H from './engine.ts';
import {viewController} from '../render/view.ts';
const sceneView=viewController($('view-mode'),toast);
const modal = $('modal');
let state = H.createBattle(), selected = 'liu', mode:Skill|'move' = 'move', chargePoint:Point|null=null, hover:Point|null = null, showThreat = false, busy = false, history:Battle[] = [], resultShown = false;
let started = Date.now(), archive:Archive[] = [], events:PlayEvent[] = [], saved:Save|undefined;
try { saved = JSON.parse(localStorage.getItem('han-demo-v1')??'null'); } catch { /* Storage is optional. */ }
const wait = (ms:number) => new Promise(resolve => setTimeout(resolve, ms));
const unit = () => state.units.find(u => u.id === selected && H.alive(u));
const active = () => !busy && state.phase === 'player' && state.status === 'playing';
const statusTags = (u:Unit) => [u.shaken && '动摇', u.breach && '破绽', u.guard && '防御', u.ironwall && '铁壁', u.counter && '反击已用', u.retreat && '可撤1格'].filter(Boolean);
let toastTimer:number|undefined;
function toast(text:string) { $('toast').textContent = text; $('toast').classList.add('visible'); clearTimeout(toastTimer);toastTimer=window.setTimeout(() => $('toast').classList.remove('visible'), 2800); }
function save() {
  try { localStorage.setItem('han-demo-v1', JSON.stringify({ version: 1, state, history: history.slice(-25), archive, events, started })); } catch { /* Play remains available without storage. */ }
}
function openDialog(html:string) { modal.innerHTML = html; if (!modal.open) modal.showModal(); }
function closeDialog() { modal.close(); }
function loadBattle(mission:number, options?:Battle['options']) {
  events = []; state = H.createBattle(mission, options); selected = 'liu'; mode = 'move'; chargePoint = null; history = []; hover = null; resultShown = false; started = Date.now(); closeDialog(); save(); render();
}
function choose(id:string) { selected = id; mode = 'move'; chargePoint = null; hover = null; render(); }
function workingUnit() { const u = unit(); return u && chargePoint ? { ...u, ...chargePoint } : u; }
function movement() {
  const u = unit();
  if (!u || u.side !== 'player' || !active() || (u.acted && !u.retreat)) return new Map();
  if (mode === 'charge') return H.reachable(state, u, H.movePoints(u) + 2);
  if (mode === 'move' && (!u.moved || u.retreat)) return H.reachable(state, u, u.retreat ? 1 : H.movePoints(u));
  return new Map();
}
function actionTargets() {
  const u = workingUnit();
  if (!u || u.side !== 'player' || u.acted || !active() || (mode === 'charge' && !chargePoint)) return [];
  return H.targets(state, u, mode === 'move' ? 'attack' : mode);
}
async function dispatch(command:Order) {
  if (!active()) return;
  try {
    const frames:Battle[] = [], next = H.command(state, command, f => frames.push(f));
    history.push(H.clone(state)); events.push({ elapsed: Date.now() - started, command });
    mode = 'move'; chargePoint = null; hover = null;
    if (frames.length) { busy = true; for (const frame of frames) { state = frame; render(); await wait(190); } busy = false; }
    state = next; save(); render();
    if (state.status !== 'playing' && !resultShown) { resultShown = true; resultDialog(); }
    else if (command.type !== 'move' && unit()?.acted && !unit()?.retreat) {
      const nextUnit = H.living(state).find(u => u.side === 'player' && !u.acted);
      if (nextUnit) toast(nextUnit.name + '尚可行动；也可结束回合。');
    }
  } catch (error) { toast(errorText(error)); }
}
function undo() {
  if (busy || !history.length) return;
  events.push({ elapsed: Date.now() - started, type: 'undo', round: state.round });
  state=history.pop()!; resultShown = false; closeDialog(); mode = 'move'; chargePoint = null; hover = null;
  if (!unit()) selected = 'liu'; save(); render(); toast('已恢复位置、兵力、技力、反击与目标状态。');
}
function render() {
  const second = state.mission === 2, u = unit(), acting = u?.side === 'player';
  $('chapter').textContent = second ? '卷一 / 02　移动目标' : '卷一 / 01　地形与反击';
  $('mission-title').textContent = second ? '界桥道 · 截粮' : '桃园外 · 破围';
  $('mission-desc').textContent = second ? '粮车正驶向西侧出口。控桥、分兵，或牵制护卫后接管。' : '林间正面、南北迂回。让每一次出手，为下一名同伴创造机会。';
  $('phase').textContent = state.status === 'won' ? '战斗胜利' : state.status === 'lost' ? '战斗失利' : state.phase === 'enemy' ? '敌军行动中' : '我军行动';
  $('turn').innerHTML = '<em>' + String(state.round).padStart(2, '0') + '</em><small>回合</small>';
  const ready = H.living(state).filter(u => u.side === 'player' && !u.acted).length;
  $('ready-count').textContent = ready + '人可行动';
  $('board-hint').innerHTML = '<span class="live-dot ' + (state.phase === 'enemy' ? 'enemy-dot' : '') + '"></span>' + (busy ? '敌军依次行动中…' : u?.retreat ? '骑术生效：可选蓝格撤离1格，或切换其他武将' : mode === 'charge' ? chargePoint ? '落点已选：点击红框敌人发动疾驰' : '疾驰：先选蓝框落点，再点相邻敌人' : mode !== 'move' ? H.SKILLS[mode].name + '：点击高亮目标' : acting ? u.acted ? u.name + '已行动，可选择其他武将' : u.name + ' · 点击蓝格移动，或选择右侧行动' : '点击我方武将，开始行动');
  renderBoard(); renderSquad(); renderObjectives(); renderUnit();
  $('log').innerHTML = state.log.slice(-35).map(l => '<p class="' + l.kind + '"><span>' + String(l.round).padStart(2, '0') + '</span>' + esc(l.message) + '</p>').join(''); $('log').scrollTop = $('log').scrollHeight;
  $('undo').disabled = busy || !history.length;
  $('end-turn').disabled = !active(); $('restart').disabled = busy;
  $('end-turn').innerHTML = (ready ? '结束回合' : '全员就绪 · 结束回合') + ' <span>↗</span>';
  $('threat').setAttribute('aria-pressed', String(showThreat)); $('threat').classList.toggle('enabled', showThreat);
}
function renderBoard() {
  const u = unit(), moving = movement(), available = actionTargets(), targetKeys = new Set(available.map(t => H.key(t.x, t.y)));
  const danger = showThreat || u?.side === 'enemy' ? H.threat(state, showThreat ? null : u?.id) : new Set();
  const paths = new Set(H.living(state).filter(u => u.job === 'cart').flatMap(c => c.path!.map(p => H.key(p.x, p.y))));
  $('board').style.setProperty('--cols', String(state.width));
  $('board').style.setProperty('--rows', String(state.height));
  let html = '';
  for (let y = 0; y < state.height; y++) for (let x = 0; x < state.width; x++) {
    const k = H.key(x, y), terrain = state.map[y][x], occupant = H.at(state, x, y), object = state.objects.find(o => !o.done && o.x === x && o.y === y), canMove = moving.has(k), target = targetKeys.has(k), ghost = chargePoint?.x === x && chargePoint?.y === y;
    const classes = ['tile', terrain, canMove && 'movable', target && 'targetable', danger.has(k) && 'danger', occupant?.id === selected && 'selected', ghost && 'landing', paths.has(k) && 'cart-path', state.mission === 2 && x === 0 && [6, 9].includes(y) && 'exit'].filter(Boolean).join(' ');
    const label = (x + 1) + ',' + (y + 1) + ' ' + H.TERRAINS[terrain].name + (occupant ? ' ' + occupant.name + ' 兵力' + occupant.hp + '/' + occupant.maxHp : '') + (object ? ' ' + object.name : '');
    html += '<button class="' + classes + '" data-x="' + x + '" data-y="' + y + '" aria-label="' + label + '">';
    if (!occupant) html += '<span class="terrain-mark" aria-hidden="true">' + ({plain:'',river:'', forest: '♠', high: '▴', city: '▥', bridge: '═', ford: '⋯' }[terrain] || '') + '</span>';
    if (x === 0 || y === 0) html += '<span class="coord">' + (y === 0 ? x + 1 : y + 1) + '</span>';
    if (paths.has(k) && !occupant) html += '<span class="route-dot">·</span>';
    if (state.mission === 2 && x === 0 && [6, 9].includes(y)) html += '<span class="exit-label">出口</span>';
    if (object) html += '<span class="map-object ' + object.id + '">' + object.glyph + '</span>';
    if (occupant) {
      const c = occupant;
      html += '<span class="piece ' + c.side + ' ' + (c.acted && c.side === 'player' && !c.retreat ? 'spent' : '') + ' ' + (c.job === 'cart' ? 'cart' : '') + '"><span class="piece-glyph">' + (c.id === 'liu' ? '刘' : c.id === 'guan' ? '关' : c.id === 'zhang' ? '张' : c.id === 'boss' ? '首' : H.JOBS[c.job].glyph) + '</span><span class="hp-track"><i style="width:' + (c.hp / c.maxHp * 100) + '%"></i></span>' + (c.shaken ? '<span class="status-dot">!</span>' : c.counter ? '<span class="counter-dot">↺</span>' : '') + (c.side === 'player' && !c.acted ? '<span class="ready-dot"></span>' : '') + '</span>';
    }
    if (ghost) html += '<span class="ghost">↠</span>';
    html += '</button>';
  }
  $('board').innerHTML = html;
  $('board-surface').style.setProperty('--cols', String(state.width));
  $('board-surface').style.setProperty('--rows', String(state.height));
  void sceneView.render({kind:'battle',battle:{...state,kind:state.mission===2?'intercept':'rescue',campaignBattleId:'tactics-'+state.mission},selected});
}
function renderSquad() {
  $('squad').innerHTML = state.units.filter(u => u.side === 'player').map(u => '<button data-unit="' + u.id + '" class="squad-card ' + (selected === u.id ? 'chosen' : '') + ' ' + (!H.alive(u) ? 'fallen' : '') + '"><span class="squad-letter">' + u.name.slice(-1) + '</span><span><strong>' + u.name + '</strong><small>' + H.JOBS[u.job].name + ' · ' + (!H.alive(u) ? '已撤退' : u.retreat ? '可撤离' : u.acted ? '已行动' : '待命') + '</small></span><span class="squad-hp">' + u.hp + '<small> / ' + u.maxHp + '</small></span><i style="width:' + (u.hp / u.maxHp * 100) + '%"></i></button>').join('');
}
function renderObjectives() {
  const row = (done:boolean, text:string, optional = false) => '<div class="objective ' + (done ? 'complete' : '') + '"><span>' + (done ? '✓' : optional ? '◇' : '◆') + '</span><p>' + text + (optional ? '<small>可选</small>' : '') + '</p></div>';
  if (state.mission === 1) {
    $('objectives').innerHTML = row(state.status === 'won', '击破黄巾头目') + row(state.flags.rescued, state.flags.captured ? '村民已被掳（不影响主线）' : state.flags.rescued ? '村民已安全撤离' : '保护村民，避免被掳', true) + row(state.flags.city || state.flags.rescued, '占城一回合，或救出村民', true) + '<div class="failure">刘备撤退则失败</div>';
    $('intel').textContent = state.flags.rescued || state.flags.captured ? '袭村行动结束；仍可直接击破头目。' : state.round < 3 ? '敌情 · 袭村兵将在第3敌方回合出动，距今' + (3 - state.round) + '回合。' : '敌情 · 袭村兵已经出动！相邻村民可用「互动」救援。';
  } else {
    $('objectives').innerHTML = row(state.cartsStopped.length === 2, '拦截两车粮草 <b>' + state.cartsStopped.length + '/2</b>') + row(state.captures > 0, '至少接管一辆粮车', true) + row(state.flags.beacon, '关闭东岸烽火台', true) + '<div class="failure">粮车驶离任一出口，或刘备撤退则失败</div>';
    $('intel').textContent = state.flags.beacon ? '烽火已关闭 · 无后续援军。' : state.flags.reinforcement ? '援军已到 · 只有这一波。接管前请先看清相邻护卫。' : '敌情 · 第3敌方回合两支援军抵达，当回合不攻击。粮车每回合移2点，虚线路线可被阻挡。';
  }
}
function renderUnit() {
  const u = unit();
  if (!u) { $('unit-panel').innerHTML = '<p class="empty">选择一名武将，查看兵力与行动。</p>'; $('quick-buttons').innerHTML = ''; $('quick-label').textContent = '选择一名武将'; return; }
  const job = H.JOBS[u.job], isPlayer = u.side === 'player';
  let html = '<div class="unit-heading"><div class="portrait ' + u.side + '">' + (u.id === 'boss' ? '首' : u.name.slice(-1)) + '</div><div><span class="eyebrow">' + (isPlayer ? '我军 / ' : '敌军 / ') + job.name + '</span><h2>' + u.name + '<small>Lv.' + u.lv + '</small></h2></div></div>';
  html += '<div class="resource"><span>兵力</span><strong>' + u.hp + '<small> / ' + u.maxHp + '</small></strong><div><i style="width:' + (u.hp / u.maxHp * 100) + '%"></i></div></div><div class="unit-stats"><span>技力 <b>' + u.mp + '/' + u.maxMp + '</b></span><span>士气 <b>' + u.morale + '</b></span><span>移动 <b>' + H.movePoints(u) + '</b></span><span>射程 <b>' + H.range(state, u) + '</b></span></div>';
  html += '<div class="tags">' + statusTags(u).map(t => '<span>' + t + '</span>').join('') + '</div>';
  if (isPlayer) {
    const actions:(Skill|'move')[] = ['move', 'attack', ...H.skills(state, u), 'interact', 'guard', 'potion'];
    html += '<div class="action-grid">' + actions.map(a => {
      const sk = a==='move'? {name:'移动',cost:0}:H.SKILLS[a], disabled = !active() || u.acted && !(a === 'move' && u.retreat) || (a === 'move' && u.moved && !u.retreat) || (['charge', 'ironwall'].includes(a) && u.moved) || sk && sk.cost > u.mp || (a === 'potion' && (!state.potions || u.hp === u.maxHp));
      return '<button data-action="' + a + '" ' + (disabled ? 'disabled' : '') + ' class="action ' + (mode === a ? 'current' : '') + '"><span>' + (a === 'move' ? '移动' : sk.name) + '</span><small>' + (a === 'move' ? u.retreat ? '撤离1格' : '自由选格' : a === 'potion' ? '余' + state.potions + '份' : sk.cost ? sk.cost + ' MP' : a === 'attack' ? '基础行动' : '结束行动') + '</small></button>';
    }).join('') + '</div>';
    html += '<p class="action-desc">' + (mode === 'move' ? '每人一次移动、一次行动。可先攻击不移动；行动后结束。点击蓝格移动，点击相邻敌人可直接普攻。' : H.SKILLS[mode].desc) + '</p><div id="preview" class="preview">' + (u.acted ? u.retreat ? '课程生效：可撤离1格。' : '本回合已行动。可选择其他武将。' : '悬停或聚焦高亮目标，查看预计结果。') + '</div>';
  } else {
    html += '<p class="action-desc">' + (u.job === 'cart' ? '每敌方回合沿虚线移动2点。相邻互动可接管；先使相邻护卫动摇，或将其推开。' : u.id === 'raider' ? '第3敌方回合开始袭村。' : u.id === 'boss' ? '守护附近4格区域。击破即可获胜。' : '红色阴影是保守威胁范围：包含可移动后的攻击，不代表一定追击。') + '</p>';
    if (u.job === 'cart') html += '<div class="preview">接管阻碍：' + (H.captureBlockers(state, u).map(g => g.name).join('、') || '无，可相邻接管') + '</div>';
  }
  $('unit-panel').innerHTML = html;
  $('quick-label').textContent = u.name + ' · ' + (u.side === 'enemy' ? '敌军情报' : u.retreat ? '可撤离1格' : u.acted ? '已行动' : mode === 'move' ? '选择蓝格移动' : H.SKILLS[mode].name + ' · 点高亮目标');
  $('quick-buttons').innerHTML = [...$('unit-panel').querySelectorAll<HTMLButtonElement>('[data-action]')].map(b => '<button data-quick="' + b.dataset.action + '" class="' + b.className + '" ' + (b.disabled ? 'disabled' : '') + '>' + b.innerHTML + '</button>').join('');
  updatePreview();
}
function updatePreview() {
  const box = $('preview'), u = workingUnit(); if (!box || !u || !hover) return;
  const t = H.at(state, hover.x, hover.y) || state.objects.find(o => !o.done && o.x === hover?.x && o.y === hover?.y), skill = mode === 'move' ? 'attack' : mode;
  if (!t || !actionTargets().some(a => a.id === t.id)) { box.textContent = H.TERRAINS[state.map[hover.y][hover.x]].name + ' · 坐标 ' + (hover.x + 1) + ',' + (hover.y + 1); return; }
  const p:CombatPreview = 'hp' in t ? H.preview(state, u, t, skill) : {};
  box.innerHTML = '<strong>' + t.name + '</strong>' + (p.damage !== undefined ? '<span class="damage-number"> −' + p.damage + '</span><br>反击：' + (p.counter ? '−' + p.counter : '无') + (p.push ? ' · 推离1格' : '') + (p.follow ? ' · 含追击' : '') : p.heal && 'hp' in t ? ' · 恢复 +' + Math.min(t.maxHp - t.hp, p.heal) : skill === 'interact' && t.job === 'cart' ? '<br>' + (H.captureBlockers(state, t).length ? '需先控制相邻护卫' : '可接管，保全粮草') : ' · 点击执行' );
}
$('board').addEventListener('click', e => {
  const tile = eventButton(e,'[data-x]'); if (!tile || busy) return;
  const x = +tile.dataset.x!, y = +tile.dataset.y!, occupant = H.at(state, x, y), u = unit(), t = actionTargets().find(t => t.x === x && t.y === y);
  if (u?.side === 'player' && active() && !u.acted && t) { dispatch({ type: 'action', unit: u.id, skill: mode === 'move' ? 'attack' : mode, target: t.id, ...(chargePoint || {}) }); return; }
  if (mode === 'charge' && movement().has(H.key(x, y))) { chargePoint = { x, y }; hover = null; render(); if (!actionTargets().length) toast('该落点没有相邻敌人。可换一个蓝格，或按 Esc 取消。'); return; }
  if (occupant) { choose(occupant.id); return; }
  if (u?.side === 'player' && movement().has(H.key(x, y))) { dispatch({ type: 'move', unit: u.id, x, y }); return; }
  if (active()) toast('先选择武将，再点击蓝格移动或选择行动。');
});
for (const type of ['pointerover', 'focusin']) $('board').addEventListener(type, e => { const tile = eventButton(e,'[data-x]'); if (tile) { hover = { x: +tile.dataset.x!, y: +tile.dataset.y! }; updatePreview(); } });
$('board').addEventListener('contextmenu', e => { e.preventDefault(); mode = 'move'; chargePoint = null; render(); });
const onAction = (e:Event) => {
  const button = eventButton(e,'[data-action], [data-quick]'); if (!button || !active()) return;
  const action = (button.dataset.action || button.dataset.quick) as Skill|'move';
  if (action!=='move' && H.SKILLS[action]?.type === 'self') { dispatch({ type: 'action', unit: selected, skill: action }); return; }
  mode = action; chargePoint = null; hover = null; render();
  if (action !== 'move' && action !== 'charge' && !actionTargets().length) toast('当前没有有效目标。可切回「移动」，或选择其他武将。');
};
$('unit-panel').addEventListener('click', onAction);
$('quick-buttons').addEventListener('click', onAction);
$('squad').addEventListener('click', e => { const b = eventButton(e,'[data-unit]'); if (b && !busy && H.alive(state.units.find(u => u.id === b.dataset.unit))) choose(b.dataset.unit!); });
$('end-turn').onclick = () => dispatch({ type: 'end' }); $('undo').onclick = undo;
$('threat').onclick = () => { showThreat = !showThreat; render(); };
$('restart').onclick = () => openDialog('<div class="eyebrow">重新试一种走法</div><h2>重开本关？</h2><p>将恢复本关初始阵位与资源，保留招募和课程选择。</p><div class="dialog-actions"><button data-dialog="close">继续战斗</button><button class="primary" data-dialog="restart">重开本关</button></div>');
function help(intro = false) {
  openDialog('<div class="eyebrow">汉末风暴 / PLAYTEST 0.1</div><h2>' + (intro ? '三人起兵，两场试演。' : '把下一手，也算进去。') + '</h2><p class="dialog-lead">用走位、推位与牵制解决战场目标。先玩破围，再带一名新伙伴截粮。</p><ol class="instructions"><li><b>选择武将 → 点击蓝格移动</b><span>每人一次移动与一次行动，队伍自由排序。骑兵不能进森林与高地。</span></li><li><b>选右侧技能 → 点击高亮目标</b><span>先悬停看伤害与反击。疾驰须先选落点；突刺能把敌人推出城池。</span></li><li><b>全部布置好 → 结束回合</b><span>敌军每相位仅反击一次。牵制使其无法反击，也能为接管粮车创造窗口。</span></li></ol><p class="small-note">Z 回退一步（包含整个敌方回合） · T 威胁范围 · Esc 取消选招<br>仅本机自动续局；无随机暴击、无永久死亡。试玩不含转职、单挑和完整养成。</p><div class="dialog-actions"><button data-dialog="skip">直接试截粮 / 换编成</button>' + (intro && saved?.version === 1 ? '<button data-dialog="continue">继续上次</button>' : '') + '<button class="primary" data-dialog="' + (intro ? 'start' : 'close') + '">' + (intro ? '开始破围 →' : '返回战场') + '</button></div>');
}
$('help').onclick = () => help();
function preparation() {
  openDialog('<div class="eyebrow">战前整备 / 界桥道 · 截粮</div><h2>换一种配合，再战一场。</h2><p>全队恢复，直接提升至 Lv.4。招募和课程免费各选一项，快速观察打法差异。</p><form id="prep-form"><fieldset><legend>一名新伙伴</legend><label class="option-card"><input type="radio" name="recruit" value="archer" checked><span><b>乡勇弩手</b><small>连射集中火力；高地射程+1；漩涡克制浅滩。</small></span></label><label class="option-card"><input type="radio" name="recruit" value="mage"><span><b>随军方士</b><small>焦热绕开反击；治愈支援分兵。每次施法消耗技力。</small></span></label></fieldset><fieldset><legend>一门课程</legend><label class="option-card"><input type="radio" name="course" value="riding" checked><span><b>骑术 · 进退自如</b><small>关羽、张飞疾驰后，可再撤离1格。</small></span></label><label class="option-card"><input type="radio" name="course" value="short"><span><b>短兵 · 铁壁</b><small>刘备解锁铁壁，自身减伤40%，相邻友军15%。</small></span></label></fieldset><button class="primary wide" type="submit">出兵截粮 →</button></form>');
  $('prep-form').onsubmit = e => { e.preventDefault(); const data = new FormData($('prep-form')); loadBattle(2, { recruit:String(data.get('recruit')),course:String(data.get('course')) }); };
}
function resultDialog() {
  const won = state.status === 'won', second = state.mission === 2;
  const optional1 = second ? state.captures > 0 : !state.flags.captured, optional2 = second ? state.flags.beacon : state.flags.city || state.flags.rescued;
  openDialog('<div class="eyebrow">' + (won ? '战场已定 / MISSION COMPLETE' : '重整旗鼓 / TRY AGAIN') + '</div><h2>' + (won ? state.reason : '这一步，还有别的解。') + '</h2><p>' + (won ? '第' + state.round + '回合结束战斗。支目标完成 ' + (+optional1 + +optional2) + '/2。' : state.reason + ' 可回退到上一手，或恢复初始阵位。') + '</p><div class="result-note">' + (won ? second ? '试试换一名伙伴或换门课程：能否用牵制接管粮车，或分兵桥梁与浅滩？' : '下一战目标会移动。选一名伙伴和一门课程，观察新能力是否改变你的走法。' : '敌情、车道与反击次数都是公开信息。回退会完整恢复战场，不改变随机结果。') + '</div><div class="dialog-actions"><button data-dialog="close">查看战场</button><button data-dialog="undo">回退一步</button><button class="primary" data-dialog="' + (won ? 'prep' : 'restart') + '">' + (won ? second ? '换编成再试 →' : '整备 · 进入第二关 →' : '重开本关') + '</button></div>');
}
modal.addEventListener('click', e => {
  const b = eventButton(e,'[data-dialog]'); if (!b) return;
  const a = b.dataset.dialog;
  if (a === 'close') closeDialog();
  if (a === 'start') loadBattle(1);
  if (a === 'restart') { events.push({ type: 'restart', round: state.round }); archive.push({ state, events, elapsed: Date.now() - started }); events = []; loadBattle(state.mission, state.options); }
  if (a === 'undo') undo();
  if (a === 'skip' || a === 'prep') { if (a === 'prep') { archive.push({ state, events, elapsed: Date.now() - started }); events = []; } preparation(); }
  if (a === 'continue' && saved?.version === 1) { state = saved.state; history = saved.history || []; archive = saved.archive || []; events = saved.events || []; started = saved.started || Date.now(); closeDialog(); render(); if (state.status !== 'playing') { resultShown = true; resultDialog(); } }
});
$('export').onclick = () => {
  const blob = new Blob([JSON.stringify({ demo: '0.1.0', exportedAt: new Date().toISOString(), archive, current: { state, events, elapsed: Date.now() - started } }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = 'han-playtest-m' + state.mission + '-r' + state.round + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast('已导出本局行动、回退与目标记录。');
};
document.addEventListener('keydown', e => {
  if (e.target instanceof Element && e.target.matches('input, textarea, select') || busy) return;
  if (e.key === 'Escape') { if (!modal.open) { mode = 'move'; chargePoint = null; render(); } return; }
  if (modal.open) return;
  if (e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  if (e.key.toLowerCase() === 't') { showThreat = !showThreat; render(); }
  if (e.key === '?') help();
  if (/^[1-4]$/.test(e.key)) { const u = state.units.filter(u => u.side === 'player')[+e.key - 1]; if (H.alive(u)) choose(u.id); }
});
render(); help(true);
