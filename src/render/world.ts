import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial, MeshBasicMaterial,
  RingGeometry, DoubleSide, Vector3,
} from 'three';
import { Miniatures, pine, pavilion, banner, seedRandom, type Vec } from './geometry.ts';
import type {MapCity} from './view.ts';

export const worldWidth=24;
export const worldIncline=.69;
const riverX=(z:number)=>-1.6+Math.sin(z*.52+.5)*.85+Math.sin(z*.84+.4)*.42;

export function worldLayout(cities:MapCity[],aspect:number) {
  const depth=worldWidth/aspect/worldIncline;
  return cities.map(city=>{
    // Keep labels in the same orthographic projection as the miniature bases.
    const threeCities=cities.length===3;
    const compact=aspect<1.1;
    const left=threeCities ? ({zhuo:compact?.35:.34,pingyuan:compact?.69:.58,ye:compact?.71:.81}[city.id] ?? city.x/100) : .12+.76*city.x/100;
    const top=threeCities ? ({zhuo:compact?.43:.51,pingyuan:compact?.57:.6,ye:compact?.29:.34}[city.id] ?? city.y/100) : .17+.7*city.y/100;
    return {city,left,top,x:(left-.5)*worldWidth,z:(top-.5)*depth};
  });
}
type Settlement=ReturnType<typeof worldLayout>[number];

function citadel(m:Miniatures, site:Settlement) {
  const {x,z,city}=site;
  const allied=city.faction==='liu', roof=allied?'#153d4c':'#3e424b';
  const flag=allied?'#087f80':city.faction==='han'?'#637cbb':'#d38b25';
  m.box('#7a7253',x,.08,z,3.51,.18,2.74);
  m.box('#c4ab79',x,.19,z,3.32,.08,2.6);
  for (const sign of [-1,1]) {
    m.box('#918874',x+sign*1.54,.42,z,.24,.55,2.62);
    m.box('#6e7062',x+sign*1.54,.69,z,.285,.08,2.61);
    for(let i=-4;i<=4;i++){
      m.box('#d1c3a2',x+sign*1.54,.79,z+i*.275,.24,.17,.145);
    }
    for(const end of [-1,1]) {
      m.box('#ad9e82',x+sign*.905,.424,z+end*1.18,1.36,.54,.26);
      m.box('#62665d',x+sign*.905,.698,z+end*1.18,1.36,.08,.3);
      for(let i=0;i<5;i++)
        m.box('#d1c3a2',x+sign*(.36+i*.27),.8,z+end*1.18,.14,.17,.24);
      m.box('#8f8570',x+sign*1.5,.47,z+end*1.18,.49,.71,.49);
      pavilion(m,x+sign*1.5,.8,z+end*1.18,.68,roof);
    }
    for (let row=0;row<3;row++){
      pavilion(m,x+sign*.995,.22,z+(.6-row*.63),.685,row===1?'#675042':roof);
    }
  }
  m.box('#4f352b',x,.41,z+1.17,.57,.49,.23);
  m.box('#c3ab87',x,.66,z+1.17,.85,.25,.48);
  pavilion(m,x,.77,z+1.17,1.05,roof);
  m.box('#776c5d',x,.34,z-.23,1.54,.3,1.26);
  pavilion(m,x,.48,z-.23,1.75,roof,2);
  banner(m,x-.72,.72,z-.67,2.14,flag,-1);
  banner(m,x+.69,.76,z+.98,1.17,flag,1);
}

function landscape(depth:number,sites:Settlement[]) {
  const random=seedRandom(1580);
  const positions:number[]=[], colors:number[]=[];
  const n=72, rows=Math.ceil(depth*3.2)+14;
  const points:Vec[][]=[];
  for(let zi=0;zi<=rows;zi++){
    const row:Vec[]=[];
    for(let xi=0;xi<=n;xi++){
      const x=(xi/n-.5)*26+random()*.19,z=(zi/rows-.5)*(depth+5)+random()*.2;
      row.push([x,-.06+random()*.071,z]);
    }
    points.push(row);
  }
  function face(a:Vec,b:Vec,c:Vec){
    const x=a[0],z=a[2],variation=Math.sin(x*1.4+z*.3)+Math.cos(z*.85+x*.23)+Math.sin((z+x)*.47);
    const edge=Math.min(1,Math.max(0,(Math.abs(x)-8)*.14,(Math.abs(z)-depth*.23)*.12));
    const col=new Color('#b3b675').lerp(new Color('#668e6e'),.28+variation*.13+edge*.37+random()*.12);
    if(Math.abs(x-riverX(z)) < 1.27)col.lerp(new Color('#cfc9a0'),.5);
    if (sites.some(p=>Math.hypot(x-p.x,z-p.z)<2.4))col.lerp(new Color('#d8be83'),.47);
    positions.push(...a,...b,...c);
    for(let i=0;i<3;i++)colors.push(col.r,col.g,col.b);
  }
  for(let z=0;z<rows;z++)for(let x=0;x<n;x++){
    const a=points[z][x],b=points[z][x+1],c=points[z+1][x],d=points[z+1][x+1];
    face(a,c,b);face(c,d,b);
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(positions,3));
  g.setAttribute('color',new Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  const land=new Mesh(g,new MeshLambertMaterial({vertexColors:true}));
  land.receiveShadow=true;
  return land;
}

function river(m:Miniatures,depth:number) {
  // Nested strips keep shallow, irregular banks and the main current continuous at bends.
  const positions:number[]=[],colors:number[]=[];
  const samples=Math.ceil(depth*6)+24;
  for(let i=0;i<=samples;i++){
    const z=(i/samples-.5)*(depth+4),x=riverX(z);
    const halfWidth=.88+.12*Math.cos(z*1.1);
    for(const t of [-1.14,-1,-.82,-.34,.38,.85,1,1.14]){
      positions.push(x+t*halfWidth,.032,z);
      const c=new Color(Math.abs(t)>1?'#ddcb9a':Math.abs(t)>.83?'#7ab5a2':Math.abs(t)>.4?'#4b9f99':'#357e87');
      colors.push(c.r,c.g,c.b);
    }
  }
  const idx:number[]=[];
  for (let row=0;row<samples;row++)for(let j=0;j<7;j++){
    const a=row*8+j;
    idx.push(a,a+8,a+1,a+8,a+9,a+1);
  }
  const g=new BufferGeometry();
  g.setIndex(idx);
  g.setAttribute('position',new Float32BufferAttribute(positions,3));
  g.setAttribute('color',new Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  const mesh=new Mesh(g,new MeshLambertMaterial({vertexColors:true}));
  mesh.receiveShadow=true;
  const r=seedRandom(910);
  for(let i=0;i<145;i++){
    const z=(r()-.5)*depth,x=riverX(z)+(r()-.5)*1.55;
    const len=.04+r()*.37;
    m.beam(i%3?'#76bbaf':'#b4e2ce',[x,.052,z],[x+riverX(z+len)-riverX(z),.052,z+len],.018+r()*.015);
  }
  return mesh;
}

function road(m:Miniatures,a:Settlement,b:Settlement){
  const steps=44;
  function point(i:number):Vec{
    const t=i/steps, x=a.x+(b.x-a.x)*t;
    const z=a.z+(b.z-a.z)*t+Math.sin(t*Math.PI*2)*.45;
    return [x,.058,z];
  }
  for(let i=0;i<steps;i++){
    const p=point(i),q=point(i+1);
    m.beam('#d4b176',p,q,.33,.038);
    if(i%2===0)m.beam('#ffe4a2',[p[0],.092,p[2]],[q[0],.092,q[2]],.08,.025);
  }
  if((a.x-riverX(a.z))*(b.x-riverX(b.z))<0){
    const side=Math.sign(a.x-riverX(a.z));
    let i=0;while(i<steps&&Math.sign(point(i)[0]-riverX(point(i)[2]))===side)i++;
    const [x,,z]=point(i);
    for(let plank=-10;plank<=10;plank++){
      const y=.13+.22*(1-(plank/10)**2);
      m.box(plank%2?'#875836':'#a6774c',x+plank*.144,y,z,.135,.1,.85);
      if(plank%2===0) for(const k of [-1,1]){
        m.box('#6b432b',x+plank*.144,y+.05,z+.397*k,.07,.54,.07);
        if(plank<10)m.beam('#96532f',[x+plank*.144,y+.276,z+.397*k],[x+(plank+2)*.144,.406+.22*(1-((plank+2)/10)**2),z+.397*k],.059);
      }
    }
  }
}

function farmlands(m:Miniatures,x:number,z:number,size:number) {
  for(let i=-1;i<=1;i++)for(let j=0;j<=1;j++){
    const px=x+i*size*.94,pz=z+j*size*.76;
    m.box('#8f9157',px,.035,pz,.94*size,.052,.755*size);
    m.box(['#e6bd59','#aeaf57','#c39847','#cad075'][(i+1+2*j)%4],px,.064,pz,.87*size,.03,.675*size);
    for(let k=-2;k<=2;k++)m.box(j?'#dac26b':'#bc9e50',px+k*.152*size,.088,pz,.035,.024,.624*size);
  }
  pavilion(m,x+.9*size,.02,z-.7*size,.79,'#554c43');
}

export function buildWorld(cities:MapCity[],aspect:number) {
  const group = new Group(), m=new Miniatures();
  const sites=worldLayout(cities,aspect);
  const depth=worldWidth/aspect/worldIncline;
  const random=seedRandom(184);
  group.add(landscape(depth,sites),river(m,depth));
  const paths:[Settlement,Settlement][]=[];
  for(const city of sites){
    if(cities.length===3)citadel(m,city);
    else {
      const mini=new Miniatures();citadel(mini,city);
      const cityGroup=mini.build();
      cityGroup.scale.setScalar(.7);
      cityGroup.position.set(city.x*.3,0,city.z*.3);
      group.add(cityGroup);
    }
    for (const id of city.city.neighbors) {
      const other=sites.find(s=>s.city.id===id);
      if(other && city.x<other.x) {road(m,city,other); paths.push([city,other]);}
    }
  }
  const fields=[[-8.25,-depth*.218,1.05],[4.65,depth*.29,1.19],[8.85,depth*.166,.89],[-.5,-depth*.19,.92]];
  for(const [x,z,size] of fields)farmlands(m,x,z,size);
  function clear(x:number,z:number,margin=0){
    if(Math.abs(x-riverX(z))<1.15+margin)return false;
    if(sites.some(s=>Math.abs(s.x-x)<2.1+margin&&Math.abs(s.z-z)<1.85+margin))return false;
    if(fields.some(([fx,fz,size])=>Math.abs(x-fx)<1.55*size+margin && Math.abs(z-fz)<size*1.32+margin))return false;
    return paths.every(([a,b])=>{
      const t=(x-a.x)/(b.x-a.x);
      return t<0||t>1||Math.abs(z-a.z-(b.z-a.z)*t-Math.sin(t*Math.PI*2)*.45)>.51+margin;
    });
  }
  // Layered ridge lines, with lower foothills and scattered trees at the water's edge.
  for(let i=0;i<155;i++){
    let x=random()*27-13.5,z=(random()-.5)*(depth+1);
    if(i<58)z=-depth*(.29+random()*.24);
    if(i>113)z=depth*(.4+random()*.16);
    const rim=Math.abs(x)>10.9||Math.abs(z)>.32*depth;
    if(!clear(x,z,1.0)||(!rim && Math.sin(x*1.3+z*.8)<.76))continue;
    const h=(rim?1.1: .46)+random()*(rim?2.7:.88);
    const width=1.6+h*.73;
    const shade=z<-.29*depth?'#709383':z>.32*depth?'#315f55':'#59745a';
    m.add('peak',shade,[x,h*.45-.08,z],[width,h,width*.94],random()*2,.04,random()*.32-.16);
    if(h>2.36)m.add('spire','#aab497',[x,h*.821,z],[width*.24,h*.25,width*.25],.5);
    for(let j=0;j<3;j++){
      const shift=(random()-.5)*width;
      m.add('rock',j?'#59755b':'#809166',[x+shift,h*.16,z+.37*width],[width*.48,h*.58,width*.43],shift);
    }
  }
  for(let i=0;i<1530;i++){
    const x=random()*25-12.5,z=(random()-.5)*(depth+1);
    if(!clear(x,z,.06))continue;
    const density=Math.sin(x*1.7+z*.43)+Math.sin(z*1.28-x*.71);
    if(density<.36 && random()>.085)continue;
    const h=.34+random()**1.4*.92;
    if(random()<.25){
      m.box('#64442e',x,.18*h,z,.084*h,h*.44,.084*h);
      m.add('rock',['#c46635','#da9438','#e7b745','#a64e2c'][i%4],[x,h*.55,z],[h*.67,h*.68,h*.68],x);
    } else pine(m,x,0,z,h,i);
  }
  for(let i=0;i<90;i++){
    const z=(random()-.5)*depth,x=riverX(z)+(i%2?-1:1)*(1.02+random()*.23);
    if(paths.some(([a,b])=>Math.abs(z-(a.z+b.z)/2)<.58))continue;
    const r=.09+random()*.28;
    m.add('rock','#85917a',[x,.05,z],[r,r*.82,r*1.4],i);
  }
  group.add(m.build());
  const marker=new Mesh(new RingGeometry(2.13,2.21,64),new MeshBasicMaterial({color:'#ffdf81',side:DoubleSide}));
  marker.rotation.x=-Math.PI/2;
  marker.scale.y=.85;
  group.add(marker);
  const patrols=paths.map(([a,b],index)=>{
    const models=new Miniatures();
    for(let i=0;i<3;i++){
      const z=i*.19;
      models.box('#5b3f2c',0,.13,z,.09,.16,.09);
      models.add('rock',a.city.faction==='liu'?'#146f5f':'#c3a15b',[0,.26,z],[.15,.16,.15]);
      models.add('rock','#dfb88a',[0,.38,z],[.086,.086,.086]);
    }
    banner(models,.06,0,.2,.68,a.city.faction==='liu'?'#19765c':'#d7ad58');
    const model=models.build(); group.add(model);
    return {model,a,b,index};
  });
  const hits=sites.map(site=>({id:site.city.id,center:new Vector3(site.x,.53,site.z)}));
  return { group, sites, hits, tick(time:number){
    for(const {model,a,b,index} of patrols){
      const t=((time/75000+index*.41)%1)*.78+.11;
      model.position.set(a.x+(b.x-a.x)*t,.06,a.z+(b.z-a.z)*t+Math.sin(t*Math.PI*2)*.45);
      model.rotation.y=Math.atan2(b.x-a.x,b.z-a.z);
    }
    return patrols.length>0;
  }, select(id:string){
    const site=sites.find(s=>s.city.id===id);
    marker.visible=!!site;
    if(site)marker.position.set(site.x,.127,site.z);
  }};
}
