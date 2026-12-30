/** The two prototypes deliberately retain their independent save and rules contracts. */
import type { BattleCommand, City as BaseCity, LogEntry, Point, Stats, FormationStats, Job as MainJob } from '../core/model.ts';
export type Job=Exclude<MainJob,'tuji'>;
export type Order=Exclude<BattleCommand,{type:'villager'}>;
export interface MapObject extends Point { id:string;name:string;glyph:string;done?:boolean;job?:never }
export interface Unit extends Point,Stats {
  id:string;name:string;job:Job;side:'player'|'enemy';lv:number;hp:number;maxHp:number;mp:number;maxMp:number;
  morale:number;moved:boolean;acted:boolean;counter:boolean;guard?:boolean;shaken?:boolean;
  breach?:boolean;ironwall?:boolean;ai?:string;path?:Point[];formationStats?:FormationStats;formation?:string;
  removed?:boolean;retreat?:boolean;arrived?:number;
}
export interface Battle {
  version:1;mission:number;width:number;height:number;map:('plain'|'forest'|'city'|'high'|'river'|'bridge'|'ford')[][];
  units:Unit[];objects:MapObject[];round:number;phase:'player'|'enemy';status:'playing'|'won'|'lost';
  reason?:string;log:(LogEntry & {round:number;phase:string})[];commands:(Order&{round:number})[];
  options:{recruit:string;course:string};potions:number;
  flags:{rescued:boolean;captured:boolean;city:boolean;beacon:boolean;reinforcement:boolean};
  cartsStopped:string[];captures:number;commander?:string;campaign?:string;
}
export interface City extends Omit<BaseCity,'faction'> {faction:string}
export interface Officer {
  id:string; name:string; faction:string|null;city:string;job:Job;str:number;ldr:number;int:number;cha:number;politics:number;
  loyalty:number;bravery:number;experience:number;rank:number;department:string|null;formations:string[];formation:string;acted:boolean;discovered:boolean;
}
export interface Ticket {
  id:string;from:string;to:string;commander:string;detachments:{officer:string;troops:number;formation:string}[];
  defenders:number;defense:number;training:number;morale:number;
}
export type Goal='grain'|'fame'|'conquest';
export interface Command {
  type:string;city?:string;officer?:string;target?:string;person?:string;role?:string;formation?:string;faction?:string;gold?:number;food?:number;troops?:number;moveOfficer?:boolean;
  detachments?:Ticket['detachments'];goal?:Goal;command?:Order;
}
export interface Game {
  version:1;mode:'sandbox';tick:number;year:number;month:number;status:'playing'|'won'|'lost';fame:number;orders:number;
  objective:{year:number;kind:Goal;baseline:number;target:number;claimed:boolean}|null;
  activeBattle:(Ticket&{tactical:Battle})|null;nextBattle:number;settledBattles:string[];
  warnings:{from:string;target:string;faction:string;power:number}[];commands:Command[];log:(LogEntry&{tick:number;date:string})[];
  factions:{id:string;name:string}[];relations:Record<string,{value:number;allianceUntil:number}>;cities:City[];officers:Officer[];
}
