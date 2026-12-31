import type {atlas,banners,warSite} from './realm.ts';
export type Faction = keyof typeof banners;
export type Point = {x:number;y:number};
export type Terrain = 'wall'|'gate'|'city'|'river'|'bridge'|'ford'|'plain'|'forest'|'high';
export type Troop = 'infantry'|'cavalry'|'archer';
export type General = { name:string; town:string; arms:Troop; leadership:number; used:boolean; merit:number };
export type City = typeof atlas[number] & {faction:Faction; gold:number; food:number; troops:number; training:number; defense:number; farms:number; trade:number};
export type Regiment = {name:string;count:number;arms:Troop};
export type Unit = Regiment & Point & {id:string;max:number;enemy:boolean;moved:boolean;spent:boolean;guard:boolean;power:number};
export type War = {id:number; site:ReturnType<typeof warSite>;from:string;to:string;defending:boolean;round:number;tiles:Terrain[][];units:Unit[];log:string[];result:'victory'|'defeat'|null};
export type Raid = {from:string; to:string; count:number};
export type Game = {version:2;year:number;month:number;start:number;player:Faction;turn:number; orders:number; cities:City[]; generals:General[]; war:War|null; raid:Raid|null; history:string[]; battles:number; settled:number};
export type Order = 'farms'|'trade'|'defense'|'recruit'|'training'|'transfer';
export type Instruction = {town:string;action:Order;officer:string;target?:string;amount?:number};
export function ensure(pass:unknown,why:string):asserts pass { if(!pass) throw new Error(why); }
export function town(g:Game,id:string){const city=g.cities.find(t=>t.id===id);ensure(city,'没有这座城池');return city;}
export const owned=(g:Game)=>g.cities.filter(c=>c.faction===g.player);
export const inTown=(g:Game,id:string)=>g.generals.filter(o=>o.town===id);
export const calendar=(g:Game)=>g.year+' 年 '+g.month+' 月';
export function record(g:Game,entry:string){g.history.unshift(calendar(g)+'　'+entry);g.history.length=Math.min(g.history.length,80);}
