import type { BattleState, CampaignState, Launch } from '../core/model.ts';
import { autoPlayerPhase, simulateMarch } from './autoplay.ts';

export interface Jobs {
  forecast: {input:{state:CampaignState; command:Launch};output:ReturnType<typeof simulateMarch>};
  phase: {input:BattleState;output:{final:BattleState;frames:BattleState[]}};
}
export type Request = {[K in keyof Jobs]:{kind:K;input:Jobs[K]['input']}}[keyof Jobs];
export type Response<K extends keyof Jobs = keyof Jobs> = {ok:true;value:Jobs[K]['output']}|{ok:false;message:string};

export function run(request:Request) {
  if (request.kind==='forecast') return simulateMarch(request.input.state,request.input.command);
  const frames:BattleState[]=[];
  const collect=(frame:BattleState)=>frames.push(frame);
  const final=autoPlayerPhase(request.input,collect,collect);
  return {final,frames};
}
