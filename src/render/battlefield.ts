import { Group, Vector3 } from 'three';
import type { BattleState, Terrain, Unit, Point } from '../core/model.ts';
import { Miniatures, banner, disposeTree, pavilion, pine, seedRandom } from './geometry.ts';

export const boardIncline=.81;
type SceneUnit = Pick<Unit,'id'|'job'|'side'|'acted'|'x'|'y'|'hp'|'removed'> & {stepBudget?:number};
export type BattleScene = Pick<BattleState,'width'|'height'|'map'> & {units:SceneUnit[];kind:string;campaignBattleId:string};
const elevation:Record<Terrain,number>={plain:0, forest:0, high:.126, city:.026,river:-.064,ford:-.02,bridge:.04,gate:.018,wall:0};

function terrainTiles(t:BattleScene) {
  const m=new Miniatures(), random=seedRandom(2048);
  const meadow=['#a7b36f','#a2b373','#a7b373','#adba77','#a8b070'];
  const grass=['#bcc47b','#909e56','#d2be73'];
  const palette:Partial<Record<Terrain,string>>={
    forest:'#65865b',high:'#baa472',river:'#458794',bridge:'#43848f',ford:'#7eaaa1',
    city:'#c2aa7f',wall:'#a79d87',gate:'#c4a46a'
  };
  for(let z=0;z<t.height;z++)for(let x=0;x<t.width;x++){
    const type=t.map[z][x],y=elevation[type];
    const color=palette[type]??meadow[Math.floor(random()*meadow.length)];
    m.box(color,x,y-.13,z,1,.26,1);
    switch(type){
      case 'river':
      case 'ford':
        for(let j=0;j<12;j++){
          const px=x+random()*.86-.43,pz=z+random()*.74-.37;
          m.box(j%4?'#70aeae':'#abd4ba',px,y+.008,pz,.022,.015,.045+random()*.18,.05);
        }
        for (const sign of [-1,1]){
          for(let i=0;i<6;i++){
            const r=.1+random()*.115;
            m.add('rock',i%2?'#99a076':'#788569',[x+sign*.49,y+.033,z-.41+.17*i],[r,r,r*1.22],i);
          }
        }
        if(type==='ford')for(let i=-2;i<=2;i++)m.add('rock','#bdb496',[x+i*.19,y+.012,z+(i%2)*.1],[.205,.122,.2],i);
        break;
      case 'bridge':
        for(let k=-4;k<=4;k++)m.box(k%2?'#9c683c':'#b88954',x+k*.111,y+.021,z,.102,.057,.8);
        for(const sign of [-1,1]){
          m.box('#74412e',x,y+.178,z+sign*.38,1,.05,.05);
          for(let i=-1;i<=1;i++)m.box('#723e2d',x+i*.432,y+.114,z+sign*.38,.067,.246,.066);
        }
        break;
      case 'forest':
        for(const [i,[dx,dz]] of [[-.24,-.17],[.19,-.15],[.018,.24],[-.32,.28],[.33,.21]].entries())
          pine(m,x+dx,y,z+dz,i===0?.76:i<3?.59:.41,i);
        break;
      case 'high':
        for(let i=0;i<7;i++){
          const d=i*.9;
          m.add('rock',i%2?'#927b59':'#ae9468',[x+Math.cos(d)*.32,y+.01,z+Math.sin(d)*.3],[.38,.22,.32],d);
        }
        m.add('base','#d2ba86',[x,y+.065,z],[.82,.114,.8]);
        break;
      case 'wall':
        m.box('#847e6e',x,.16,z,.69,.38,1);
        for(let j=-1;j<=1;j++)m.box(j%2?'#a7a083':'#aaa58d',x,.34,z+j*.327,.57,.36,.317);
        m.box('#676961',x,.517,z,.65,.068,1);
        for(const sign of [-1,1])for(let i=-1;i<=1;i++)m.box('#c5bca3',x+.25*sign,.601,z+i*.33,.11,.141,.2);
        break;
      case 'gate':
        for(const sign of [-1,1]) {
          m.box('#894b2d',x,.243,z+.392*sign,.59,.469,.139);
          m.box('#dbb766',x,.454,z+.392*sign,.67,.054,.19);
        }
        m.box('#9b6936',x,.044,z,.8,.048,.646);
        break;
      case 'city':
        pavilion(m,x,y,z-.17,.89,'#334653',2);
        banner(m,x-.35,y,z,.85,t.kind==='siege'?'#a93522':'#096e66',1);
        break;
      default:
        for(let i=0;i<7;i++){
          const px=x+random()*.88-.44,pz=z+random()*.88-.44;
          m.add('pine',grass[i%3],[px,.016,pz],[.04,.04+random()*.042,.04],.2,.12,.35);
          if(i===0)m.add('rock','#c4bc82',[px+.03,0,pz],[.082,.048,.068]);
        }
        if((t.kind==='siege'||t.kind==='defense') && x>8){
          if(z===1||z===5)m.box('#c1ad7a',x,.007,z,1,.015,.62);
          if(z===0||z===9)for(const sign of [-1,1])pavilion(m,x+sign*.24,0,z-.08,.42,'#62635b');
        }
    }
  }
  return m.build();
}

function figurine(u:SceneUnit,selected:boolean) {
  const m=new Miniatures(), friend=u.side==='player',dir=friend?1:-1;
  const spent=friend&&u.acted&&!u.stepBudget;
  const coat=spent?'#758177':friend?'#057676':'#b53720';
  const armor=spent?'#464e4e':friend?'#143f4b':'#6f2d26';
  const trim=selected?'#ffdd74':'#dfb05b';
  const rider=u.job==='cavalry'||u.job==='tuji';
  const metal='#39434a',tan='#f6c188';
  m.add('base',selected?'#fff09a':armor,[0,.041,0],[.85,.096,.85]);
  m.add('column',coat,[0,.098,0],[.679,.048,.679]);
  if (u.job==='cart'){
    for(const s of [-1,1]){
      m.add('column','#5a3521',[0,.207,s*.246],[.316,.067,.316],0,Math.PI/2);
      m.add('column','#d19842',[0,.204,s*.281],[.118,.02,.118],0,Math.PI/2);
      m.box('#825028',.227,.246,s*.19,.507,.06,.049);
    }
    m.box('#7c492d',0,.273,0,.564,.123,.408);
    for(let i=-1;i<=1;i++)m.add('rock','#e6b653',[i*.167,.419,0],[.254,.28,.432]);
    m.box('#d5a355',0,.424,0,.539,.04,.438);
  }else{
    if(rider){
      const horse=u.job==='tuji'?'#494445':friend?'#994527':'#704531';
      for(const a of [-1,1])for(const b of [-1,1])m.box(horse,a*.156,.226,b*.09,.073,.206,.057);
      m.add('rock',horse,[0,.337,0],[.68,.344,.34]);
      m.add('box',horse,[dir*.25,.48,0],[.164,.338,.198],0,0,-dir*.35);
      m.box(horse,dir*.334,.594,0,.251,.158,.184);
      m.box(trim,dir*.379,.593,0,.04,.172,.193);
      for(const k of [-1,1])m.add('spire',metal,[dir*.265,.719,k*.057],[.054,.128,.057]);
      m.box(coat,-.066*dir,.41,0,.319,.145,.362);
    } else {
      for(const k of [-1,1])m.box(armor,k*.082,.18,0,.099,.144,.133);
    }
    const y=rider?.388:.186;
    const x=rider?-.055*dir:0;
    m.add('base',coat,[x,y+.16,0],[.407,.293,.335]);
    m.add('base',armor,[x,y+.293,.016],[.36,.196,.32]);
    m.box(trim,x,y+.232,0,.34,.045,.292);
    m.box(tan,x+.013*dir,y+.439,.043,.223,.196,.201);
    m.box(metal,x,y+.395,.128,.146,.074,.087);
    m.add('base',u.job==='mage'?'#ede0bd':metal,[x,y+.544,0],[.328,.15,.313]);
    m.add('column',trim,[x,y+.49,0],[.349,.037,.327]);
    m.add('rock',coat,[x-.048*dir,y+.644,0],[.195,.124,.112]);
    for(const k of [-1,1]){
      m.add('base',coat,[x+k*.196,y+.326,.015],[.159,.123,.2]);
      m.box(tan,x+k*.21,y+.207,.077,.097,.104,.098);
    }
    const hand=x+dir*.25;
    if(u.job==='archer'){
      m.beam('#61331d',[hand,y+.014,.118],[hand+.14*dir,y+.28,.118],.041);
      m.beam('#61331d',[hand+.14*dir,y+.28,.118],[hand,y+.597,.118],.041);
      m.box(trim,hand,y+.302,.114,.012,.565,.016);
    }else{
      m.beam('#684124',[hand,y-.024,.175],[hand+dir*.093,y+.686,.175],.037);
      m.add(u.job==='mage'?'rock':'spire',u.job==='mage'?'#ffba36':'#e3e4d6',[hand+dir*.093,y+.728,.175],[.131,.204,.102]);
    }
    if(!rider && u.job!=='mage' && u.job!=='archer'){
      m.add('column',trim,[-.155*dir,y+.19,.19],[.314,.049,.316],0,Math.PI/2);
      m.add('column',coat,[-.155*dir,y+.19,.223],[.231,.042,.234],0,Math.PI/2);
    }
  }
  return m.build();
}

/** Terrain lives for the mission. Only changed figures are rebuilt or repositioned. */
export function buildBattlefield(initial:BattleScene){
  const group=new Group();
  group.add(terrainTiles(initial));
  group.position.set(-(initial.width-1)/2,0,-(initial.height-1)/2);
  const pieces=new Map<string,{model:Group;key:string;point:Point}>();
  const motions=new Map<Group, {start:Vector3;end:Vector3;time:number}>();
  function update(t:BattleScene,selected:string|null,animate:boolean){
    const visible=t.units.filter(unit=>unit.hp>0&&!unit.removed);
    const time=performance.now();
    for (const [id,piece] of pieces) {
      if(!visible.some(u=>u.id===id)){
        motions.delete(piece.model);
        disposeTree(piece.model);
        pieces.delete(id);
      }
    }
    for(const unit of visible){
      const key=[unit.job,unit.side,unit.acted,unit.stepBudget,unit.id===selected].join(':');
      const old=pieces.get(unit.id);
      const moved=old&&(old.point.x!==unit.x||old.point.y!==unit.y);
      const from=old?.model.position.clone();
      const pos=new Vector3(unit.x,elevation[t.map[unit.y][unit.x]],unit.y+.163);
      if(old && old.key!==key){
        motions.delete(old.model);disposeTree(old.model);
      }
      const model=old?.key===key?old.model:figurine(unit,unit.id===selected);
      if(!model.parent)group.add(model);
      if(moved&&from&&animate)motions.set(model,{start:from,end:pos,time});
      else if(!motions.has(model))model.position.copy(pos);
      pieces.set(unit.id,{model,key,point:{x:unit.x,y:unit.y}});
    }
  }
  function tick(now:number){
    for(const [model,motion] of motions){
      const p=Math.max(0,Math.min(1,(now-motion.time)/205));
      model.position.lerpVectors(motion.start,motion.end,1-(1-p)**3);
      model.position.y+=Math.sin(p*Math.PI)*.153;
      if(p===1)motions.delete(model);
    }
    return motions.size>0;
  }
  return {group,update,tick};
}
