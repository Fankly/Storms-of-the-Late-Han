import { ensure, type Game, type City, type Faction, type Terrain } from './types.ts';


// Coordinates are in the campaign's own map units. Roads are listed once, then made bidirectional.
export const landscapes = { steppe:'塞外草原', pass:'山关', plains:'平野', river:'江河', forest:'丘陵密林', coast:'滨海' };
export type Landscape = keyof typeof landscapes;
type Site = [id:string, name:string, province:string, x:number, y:number, land:Landscape, roads:string];
const sites:Site[] = [
  ['zhuo','涿郡','幽州',5,-13,'plains','pingyuan ye beiping jinyang'],
  ['pingyuan','平原','青州',9.7,-8.8,'river','ye beihai puyang'],
  ['ye','邺城','冀州',4,-8,'plains','jinyang luoyang chenliu puyang'],
  ['beiping','北平','幽州',11,-14,'steppe','xiangping'],
  ['xiangping','襄平','幽州',17,-12.4,'coast',''],
  ['jinyang','晋阳','并州',-1.5,-11,'pass','anding luoyang'],
  ['wuwei','武威','凉州',-17.5,-10,'steppe','anding tianshui'],
  ['anding','安定','凉州',-8,-10,'steppe','tianshui changan'],
  ['tianshui','天水','凉州',-13,-4.6,'pass','changan hanzhong wudu'],
  ['beihai','北海','青州',15.8,-5.2,'coast','puyang xiapi'],
  ['changan','长安','司隶',-7,-4,'pass','luoyang hanzhong wan'],
  ['luoyang','洛阳','司隶',-1.6,-4.8,'river','chenliu wan xuchang'],
  ['chenliu','陈留','兖州',4.1,-3.7,'plains','puyang xuchang runan'],
  ['puyang','濮阳','兖州',9.8,-4,'river','xiapi shouchun'],
  ['wudu','武都','凉州',-17,.1,'pass','hanzhong chengdu'],
  ['hanzhong','汉中','益州',-10.8,1,'pass','chengdu zitong wan'],
  ['wan','宛城','荆州',-4,.25,'plains','xuchang xiangyang'],
  ['xuchang','许昌','豫州',1.2,.35,'plains','runan xiangyang'],
  ['runan','汝南','豫州',6.1,.8,'plains','shouchun jiangxia'],
  ['xiapi','下邳','徐州',14.2,-.1,'river','shouchun jianye'],
  ['shouchun','寿春','扬州',10.6,2.5,'river','jianye lujiang'],
  ['chengdu','成都','益州',-16,6,'forest','zitong jiangzhou jianning'],
  ['zitong','梓潼','益州',-10,5.4,'pass','jiangzhou yongan'],
  ['xiangyang','襄阳','荆州',-1.3,4.7,'river','jiangling jiangxia'],
  ['jiangxia','江夏','荆州',4.1,5.6,'river','jiangling lujiang chaisang'],
  ['lujiang','庐江','扬州',9,7,'forest','chaisang jianye'],
  ['jianye','建业','扬州',14.8,5,'river','wu'],
  ['jiangzhou','江州','益州',-11.5,10,'river','yongan jianning'],
  ['yongan','永安','益州',-6.3,8.1,'pass','jiangling wuling'],
  ['jiangling','江陵','荆州',-.6,9.2,'river','wuling changsha'],
  ['chaisang','柴桑','扬州',5.8,10.1,'river','changsha jianye kuaiji'],
  ['wu','吴郡','扬州',17.2,9.1,'coast','kuaiji'],
  ['jianning','建宁','益州',-16,14,'forest','wuling'],
  ['wuling','武陵','荆州',-6.5,13.2,'forest','changsha'],
  ['changsha','长沙','荆州',1.1,14,'forest','kuaiji'],
  ['kuaiji','会稽','扬州',12.8,13.7,'coast',''],
];
export const atlas = sites.map(([id,name,province,x,y,land,roads])=>({id,name,province,x,y,land,neighbors: roads ? roads.split(' ') : []}));
export const location = (id:string) => atlas.find(c=>c.id===id)!;
for (const site of atlas) for(const id of site.neighbors){
  const other=location(id);
  if(!other.neighbors.includes(site.id)) other.neighbors.push(site.id);
}

export const banners = {
  liu: ['刘','#15856f'], yellow:['黄','#c98715'], han:['汉','#995465'], cao:['曹','#3764aa'], sun:['孙','#bb4934'],
  yuan:['袁','#855da2'], ma:['马','#aa653e'], dong:['董','#8c4041'], gongsun:['公','#467d93'], tao:['陶','#747f3c'],
  shu:['蜀','#279169'], biao:['荆','#3d8792'], yan:['益','#69609c'], lu:['吕','#974d85'], shuYuan:['术','#bb7233'],
  zhang:['张','#477e48'], wei:['魏','#395eac'], wu:['吴','#b34436'],
} as const;
export type Era = {year:number; month:number; title:string; defaultForce:Faction; forces:Partial<Record<Faction,Force>>};
export type Force = {leader:string; names:string[]; cities:string[]};
const force=(names:string,cities:string):Force=>({leader:names.split(' ')[0],names:names.split(' '),cities:cities.split(' ')});
const west='wuwei anding tianshui wudu';
const north='ye jinyang pingyuan beihai';
const central='luoyang chenliu puyang xuchang runan wan';
const jing='xiangyang jiangxia jiangling wuling changsha';
const yi='chengdu zitong jiangzhou yongan jianning';
const east='jianye wu kuaiji chaisang lujiang';
const weiLands='zhuo beiping xiangping '+north+' '+west+' '+central+' changan xiapi shouchun';
const liu='刘备 关羽 张飞 简雍';
const cao='曹操 夏侯惇 曹仁 荀彧';
const ma=force('马腾 韩遂 庞德 马超',west);
const yuan=force('袁绍 颜良 文丑 田丰',north);
const biao=force('刘表 黄忠 蔡瑁 蒯越',jing);
const liuzhang=force('刘璋 张任 严颜 法正',yi);
const zhang=force('张鲁 张卫 杨任 阎圃','hanzhong');
const sun='孙权 周瑜 甘宁 鲁肃';
// Original, condensed starting positions. The capital is the first city of each force.
export const eras:Era[]=[
  {year:184,month:1,title:'黄巾风起',defaultForce:'liu',forces:{
    liu:force(liu,'zhuo'),yellow:force('张角 张宝 张梁 波才','ye pingyuan puyang runan wan'),
    gongsun:force('公孙瓒 田楷 严纲 公孙越','beiping xiangping'),han:force('何进 皇甫嵩 朱儁 卢植','luoyang changan jinyang xiangyang jiangxia jiangling wuling'),
    dong:force('董卓 李傕 郭汜 华雄','tianshui anding wudu'),ma:force('马腾 韩遂 边章 北宫伯玉','wuwei'),
    cao:force('曹操 夏侯惇 曹仁 夏侯渊','chenliu xuchang'),sun:force('孙坚 程普 黄盖 韩当','changsha chaisang lujiang'),
    yan:force('郤俭 贾龙 赵韪 王商','chengdu hanzhong zitong jiangzhou yongan jianning'),
    tao:force('陶谦 糜竺 曹豹 陈登','xiapi beihai shouchun jianye wu kuaiji'),
  }},
  {year:189,month:12,title:'群雄并起',defaultForce:'cao',forces:{
    cao:force('曹操 夏侯惇 曹仁 曹洪','chenliu puyang'),liu:force(liu,'pingyuan'),yuan:force('袁绍 颜良 文丑 田丰','ye jinyang'),
    gongsun:force('公孙瓒 赵云 田楷 严纲','beiping zhuo xiangping'),dong:force('董卓 吕布 华雄 李儒','luoyang changan'),ma,
    shuYuan:force('袁术 纪灵 雷薄 袁胤','wan xuchang runan shouchun'),tao:force('陶谦 糜竺 曹豹 陈登','xiapi beihai jianye wu kuaiji'),
    biao:force('刘表 蔡瑁 黄忠 蒯越','xiangyang jiangxia jiangling wuling'),sun:force('孙坚 程普 黄盖 韩当','changsha chaisang lujiang'),
    yan:force('刘焉 张任 严颜 赵韪',yi+' hanzhong'),
  }},
  {year:196,month:9,title:'许都新局',defaultForce:'cao',forces:{
    cao:force(cao,'xuchang luoyang chenliu puyang changan'),liu:force(liu,'runan'),lu:force('吕布 张辽 高顺 陈宫','xiapi'),
    gongsun:force('公孙瓒 田楷 严纲 公孙续','beiping zhuo xiangping'),yuan,ma,biao,zhang,yan:liuzhang,
    shuYuan:force('袁术 纪灵 雷薄 袁胤','shouchun wan lujiang'),sun:force('孙策 周瑜 太史慈 张昭','wu kuaiji jianye chaisang'),
  }},
  {year:201,month:10,title:'河北争锋',defaultForce:'yuan',forces:{
    yuan:force('袁绍 袁谭 袁尚 审配',north+' zhuo beiping xiangping'),cao:force(cao,'xuchang chenliu puyang changan luoyang xiapi shouchun runan'),
    liu:force('刘备 关羽 张飞 赵云','wan'),ma,biao,zhang,yan:liuzhang,sun:force('孙权 周瑜 太史慈 鲁肃',east),
  }},
  {year:208,month:11,title:'江上风云',defaultForce:'sun',forces:{
    cao:force('曹操 张辽 夏侯惇 荀彧','ye zhuo beiping xiangping jinyang pingyuan beihai '+central+' changan xiapi shouchun xiangyang jiangling'),
    liu:force('刘备 关羽 张飞 诸葛亮','jiangxia'),ma,zhang,yan:liuzhang,sun:force(sun,east),biao:force('韩玄 黄忠 魏延 刘度','changsha wuling'),
  }},
  {year:219,month:7,title:'汉中称王',defaultForce:'liu',forces:{
    liu:force('刘备 关羽 张飞 诸葛亮','chengdu hanzhong zitong jiangzhou yongan jianning jiangling wuling'),
    cao:force('曹操 曹丕 张辽 司马懿','ye '+weiLands.replace('ye ','')+' xiangyang'),sun:force('孙权 吕蒙 陆逊 甘宁',east+' jiangxia changsha'),
  }},
  {year:234,month:9,title:'三分天下',defaultForce:'shu',forces:{
    shu:force('刘禅 姜维 魏延 蒋琬',yi+' hanzhong'),wei:force('曹叡 司马懿 夏侯霸 郭淮','luoyang '+weiLands.replace('luoyang ','')+' xiangyang'),
    wu:force('孙权 陆逊 诸葛瑾 朱然',east+' jiangling jiangxia wuling changsha'),
  }},
];
export function eraFor(year:number){
  const era=eras.find(e=>e.year===year);
  ensure(era,'请选择有效的开局年代。');
  return era;
}

export function factionTitle(era:Era,f:Faction) {
  return ({shu:'蜀汉',wei:'曹魏',wu:'东吴',yellow:'黄巾军',han:'汉廷'} as Partial<Record<Faction,string>>)[f] ?? (era.forces[f]?.leader ?? '')+'军';
}
export function enemies(s:Game,from:string) {
  const city=s.cities.find(c=>c.id===from);
  if(!city||city.faction!==s.player) return [];
  return city.neighbors.map(id=>s.cities.find(c=>c.id===id)!).filter(c=>c.faction!==city.faction);
}

export function warSite(from:City,to:City,enemy:string) {
  const land=location(to.id).land;
  const seed=(from.x*173 + from.y*89 + to.x*239 + to.y*113)*10;
  const approach=Math.abs(from.x-to.x)>Math.abs(from.y-to.y)?(from.x<to.x?'西':'东'):(from.y<to.y?'北':'南');
  return {land,city:to.name,enemy,approach,seed:Math.abs(Math.round(seed))};
}

/** Orient the approach towards the keep. Roads through both gates stay open even for mounted units. */
export function battlefieldAt(site:ReturnType<typeof warSite>):Terrain[][] {
  const {land,seed}=site;
  const map:Terrain[][]=Array.from({length:10},()=>Array<Terrain>(14).fill('plain'));
  let r=seed;
  const random=()=>((r=(Math.imul(r,1664525)+1013904223)>>>0)/4294967296);
  const density={plains:.12,steppe:.09,forest:.53,pass:.48,river:.22,coast:.2}[land];
  for(let y=0;y<10;y++) for(let x=0;x<8;x++){
    if(random()<density) map[y][x]=random()<(land==='pass'?.8:land==='forest'?.16:.4)?'high':'forest';
    if(land==='coast' && y>7 && x<(y===9?7:4)) map[y][x]='river';
    if(land==='pass' && (x===4||x===6) && y!==3) map[y][x]='high';
  }
  for(let y=0;y<10;y++){
    map[y][8]='wall';
    if(y>=1&&y<=7) map[y][2]='plain';
    if(land==='river'||land==='coast'){
      const x=4+seed%3;
      map[y][x]=y===5?'bridge':y===1?'ford':'river';
    }
  }
  for(const y of [1,5]){
    for(let x=2;x<8;x++) if(!['bridge','ford'].includes(map[y][x])) map[y][x]='plain';
    map[y][8]='gate';
  }
  for(const {x,y} of [{x:3,y:5},{x:2,y:3},{x:3,y:7}]) map[y][x]='plain';
  map[4][11]='city';
  return map;
}
