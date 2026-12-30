/** Only serializable data crosses the save, replay and worker boundaries. */
export interface Point { x: number; y: number }
export interface Route extends Point { cost: number; path: Point[] }
export type Terrain = 'plain' | 'forest' | 'high' | 'city' | 'river' | 'bridge' | 'ford' | 'wall' | 'gate';
export type Formation = 'fish' | 'square' | 'fast';
export interface FormationStats { name: string; attack: number; incoming: number; move: number; desc: string }
export type Job = 'infantry' | 'cavalry' | 'tuji' | 'archer' | 'mage' | 'yellow' | 'cart';
export type Skill = 'attack' | 'thrust' | 'rally' | 'charge' | 'harass' | 'volley' | 'fire' | 'whirlpool' | 'ironwall' | 'heal' | 'guard' | 'potion' | 'interact';
export interface SkillDefinition {
  name: string; cost: number; type: 'damage' | 'charge' | 'support' | 'control' | 'self' | 'spell' | 'interact';
  desc: string; range?: [number, number]; power?: number; hits?: number; mult?: number;
}
export type Course = 'short' | 'riding' | 'archery' | 'strategy';
export type Specialization = 1 | 2;
export type Training = Record<Course, {exp: number; level: number}>;
export type Mods = Record<Course, Specialization | null>;
export interface Stats { str: number; ldr: number; int: number; agi: number }
export interface JobDefinition {
  name: string; glyph: string; move: number; atk: number; def: number; skills: Skill[]; weights?: Stats;
}
export type Faction = 'liu' | 'yellow';
export type Department = 'interior' | 'military' | 'personnel';
export interface Officer extends Stats {
  id: string; name: string; faction: Faction | null; city: string | null; job: Exclude<Job,'cart'>;
  cha: number; politics: number; craft: number; experience: number; loyalty: number; bravery: number;
  skills: Skill[]; equipped: Skill[]; courses: Training; courseMods: Mods; formations: Formation[];
  formation: Formation; acted: boolean; rank: number; department: Department | null;
  attrAcc: Stats; tend: Stats; vouchers: {tuji?: boolean}; discovered: boolean; special?: 'cui'; lvChanged?: boolean;
}
export interface City extends Point {
  id: string; name: string; faction: Faction; neighbors: string[]; governor: string | null;
  gold: number; food: number; troops: number; training: number; morale: number; population: number;
  agriculture: number; commerce: number; flood: number; defense: number; order: number; support: number;
  taxTick: number; intelUntil: number;
}
export interface Unit extends Point, Stats {
  id: string; name: string; job: Job; side: 'player' | 'enemy'; lv: number;
  hp: number; maxHp: number; mp: number; maxMp: number; morale: number; craft: number;
  equipped: Skill[]; courseLv: Record<Course,number>; courseMods: Mods; formation: Formation | null;
  formationStats: FormationStats | null; moved: boolean; acted: boolean; counter: boolean; guard: boolean;
  shaken: boolean; breach: boolean; breachMult?: number; ironwall: boolean; stepBudget: number; noCounter: boolean;
  ai: 'normal' | 'player' | 'gate' | 'boss' | 'siegeBoss' | 'sieger' | 'escort' | 'flank' | 'archer' | 'cart';
  home: Point | null; cartId: string | null; path?: Point[]; removed?: boolean; lastHealRound?: number;
}
export type UnitSpec = Point & Stats & Pick<Unit,'id'|'name'|'job'|'side'|'hp'> & Partial<Unit>;
export type Mission = 'rescue' | 'intercept' | 'siege';
export type BattleKind = Mission | 'defense';
export type BattleCommand =
  | ({ type: 'move'; unit: string } & Point)
  | { type: 'action'; unit: string; skill?: Skill; target?: string; x?: number; y?: number }
  | { type: 'villager'; mode: 'forward' | 'wait' }
  | { type: 'end' };
export interface CombatPreview {
  heal?: number; damage?: number; counter?: number; push?: Point|null; lethal?: boolean;
  follow?: boolean; shaken?: boolean; breachMult?: number;
}
export interface LogEntry { message: string; kind: string }
export interface BattleState {
  version: 1; kind: BattleKind; campaignBattleId: string; width: number; height: number;
  map: Terrain[][]; units: Unit[]; round: number; phase: 'player' | 'enemy'; status: 'playing' | 'won' | 'lost';
  reason: string; limit: number; commander: string; from: string; to: string | null; potions: number;
  log: (LogEntry & {round: number; phase: string})[]; commands: (BattleCommand & {round: number})[];
  flags: {gate: boolean}; cartsStopped: string[]; captures: string[]; sideObjectiveNote: string;
  reinforcement: {plannedRound:number; actedFromRound:number; spawned:boolean; spawnRound:number|null; delayUsed:boolean; tiles:Point[]} | null;
  escort: (Point & {targetX:number; targetY:number; orderUsed:boolean; missStreak:number; everMissed:boolean; rescueHint:Point[]}) | null;
  maxHpTotal: number; botAssisted?: boolean; _replayStats?: {endRound:number; hpRatio:number; steps:number};
}
export type FrameSink = (frame: BattleState) => void;
export interface Detachment {officer:string; troops:number; formation:Formation}
export interface Ticket {
  id:string; battleId:string; eventId:string; kind:BattleKind; from:string; to:string|null; commander:string;
  detachments:Detachment[]; activeIds:string[]; reserveIds:string[]; foodCost:number; defenders:number;
  defense:number; training:number; morale:number; trainingFrom:number; moraleFrom:number; grainDelay:boolean;
  zhangbaoStats:Stats; roster:Record<string,Officer>; launchedAtTick:number; month:number; year:number;
  power?:number; sourceTroops?:number;
}
export interface ActiveBattle extends Ticket {tactical:BattleState}
export interface Report {
  battleId:string; kind:BattleKind; won:boolean; reason:string; survivors:number; notes:string[];
  botAssisted:boolean; sideObjective?:string;
  detachments:{officer:string; name:string; sent:number; ratio:number; returned:number}[];
}
export type Action = 'farm'|'commerce'|'repair'|'patrol'|'tax'|'buy'|'sell'|'recruit'|'train'|'transfer'|'learnFormation'|'search'|'hire'|'appoint'|'rank';
export interface Policy {
  type:Action; city:string; officer:string; target?:string; person?:string; formation?:Formation;
  role?:Department|'governor'|''; gold?:number; food?:number; troops?:number; moveOfficer?:boolean;
}
export interface Launch {
  type:'launch'; kind:Mission; city:string; target:string; commander:string; detachments:Detachment[];
}
export type CampaignCommand = Policy | Launch
  | {type:'month'; manualDefense?:boolean}
  | {type:'study'; city:string; course:Course; students:string[]}
  | {type:'courseMod'; officer:string; course:Course; mod:Specialization}
  | {type:'equip'; officer:string; equipped?:Skill[]; formation?:Formation}
  | {type:'promote'; officer:string; targetJob:'tuji'; path?:'school'|'merit'}
  | {type:'visitCui'; officer:string; city:string}
  | {type:'encounter'; officer:string; city:string; lead:number}
  | {type:'battle'; command:BattleCommand}
  | {type:'settle'} | {type:'retreat'};
export type CommandOf<T extends CampaignCommand['type']> = Extract<CampaignCommand, {type:T}>;
export interface Warning {
  id:string; kind:'counterattack'|'raid'; from:string; target:string; faction:Faction; power:number; sourceTroops:number;
}
export interface MonthContext<T=Set<string>> {
  heldCounter:boolean; resolvedCounterThisMonth:boolean; scheduledCounterThisMonth:boolean; changedFactionIds:T;
}
export type Encounter = 'luzhi'|'zhengxuan'|'huatuo'|'caiyong'|'bandits';
export interface SearchState {
  seed:number; count:number; misses:number; leads:{id:number;key:Encounter;city:string}[]; visited:Encounter[];
  last:{kind:'empty'|'talent'|'visit'|'bandits';message:string;city:string;tick:number;id:number}|null;
}
export interface CampaignState {
  version:1; mode:'h0'; preset:string; tick:number; year:number; month:number; status:'playing'|'lost';
  cleared:boolean; clearedDate:string; fame:number; orders:number; activeBattle:ActiveBattle|null;
  nextBattle:number; settledBattles:string[]; claimedEvents:string[];
  side:{closed:boolean;chosen:Mission|null;rescueDone:boolean;grainDone:boolean;cuiVisitFrom:number|null};
  grainDelayReady:boolean; items:{armor:number}; occupationSeq:number;
  pingyuanGuard:{occupationId:number;counterDone:boolean}|null;
  pendingMonth:{remaining:Warning[]; ctx:MonthContext<string[]>}|null;
  warnings:Warning[]; log:(LogEntry & {tick:number;date:string})[];
  commands:(CampaignCommand|{type:'battle';command:{type:'botPhase'}})[];
  search:SearchState; cities:City[]; officers:Officer[]; lastReport?:Report;
}
