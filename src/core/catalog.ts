import type {Job, JobDefinition, Skill, SkillDefinition, Terrain, Formation, FormationStats} from './model.ts';
export const JOBS: Record<Job, JobDefinition> = {
  infantry: { name: '材官', glyph: '步', move: 4, atk: 1, def: 1.15, skills: ['thrust', 'rally'], weights: { str: .35, ldr: .35, int: .15, agi: .15 } },
  cavalry: { name: '轻骑', glyph: '骑', move: 6, atk: 1.15, def: .9, skills: ['charge', 'harass'], weights: { str: .3, ldr: .2, int: .05, agi: .45 } },
  tuji: { name: '突骑', glyph: '突', move: 6, atk: 1.25, def: 1, skills: ['charge', 'harass', 'rally'], weights: { str: .35, ldr: .25, int: .05, agi: .35 } },
  archer: { name: '弩兵', glyph: '弩', move: 4, atk: 1, def: .9, skills: ['volley', 'whirlpool'], weights: { str: .25, ldr: .2, int: .35, agi: .2 } },
  mage: { name: '方士', glyph: '术', move: 4, atk: .7, def: .75, skills: ['fire', 'heal'], weights: { str: .05, ldr: .2, int: .65, agi: .1 } },
  yellow: { name: '黄巾', glyph: '巾', move: 5, atk: 1.05, def: .95, skills: [], weights: { str: .4, ldr: .3, int: .1, agi: .2 } },
  cart: { name: '粮车', glyph: '粮', move: 2, atk: 0, def: 0, skills: [] },
};
export const SKILL_BOOK: Record<Skill, SkillDefinition> = {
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
export const ALLOWED: Record<Job, Skill[]> = {
  infantry: ['thrust', 'rally', 'ironwall'],
  cavalry: ['charge', 'harass', 'rally'],
  tuji: ['charge', 'harass', 'rally'],
  archer: ['volley', 'whirlpool'],
  mage: ['fire', 'heal', 'whirlpool'],
  yellow: ['thrust', 'harass'],
  cart: [],
};
export const TERRAINS: Record<Terrain, { name: string; defense: number; cost?: number }> = {
  plain: { name: '平原', defense: 0 }, forest: { name: '林地', defense: .15, cost: 2 },
  high: { name: '高地', defense: .2 }, city: { name: '城池', defense: .3 },
  river: { name: '河流', defense: 0 }, bridge: { name: '桥梁', defense: 0 },
  ford: { name: '浅滩', defense: -.15 }, wall: { name: '城墙', defense: 0, cost: Infinity },
  gate: { name: '城门', defense: .1, cost: 1 },
};
export const FORMATIONS: Record<Formation, FormationStats> = {
  fish: { name: '鱼鳞', attack: 1.12, incoming: 1.06, move: 0, desc: '攻击+12%，受到物理伤害+6%。' },
  square: { name: '方圆', attack: .88, incoming: .76, move: -1, desc: '受到物理伤害−24%，攻击−12%，移动−1。' },
  fast: { name: '锥行', attack: .9, incoming: 1.1, move: 2, desc: '移动+2，攻击−10%，受到物理伤害+10%。' },
};

