import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry,
  Euler, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial,
  Quaternion, Vector3, type Object3D,
} from 'three';

export type Vec = [number, number, number];
type Instance = {matrix: Matrix4; color: Color};
type Shape = 'box'|'rock'|'pine'|'column'|'roof'|'spire'|'base'|'peak';

/** A hipped roof with lifted corners, local width and depth both one. */
function roof() {
  const vertices:number[]=[];
  const a:Vec=[-.53,.15,-.53], b:Vec=[.53,.15,-.53], c:Vec=[.53,.15,.53], d:Vec=[-.53,.15,.53];
  const ridgeL:Vec=[-.26,1,0], ridgeR:Vec=[.26,1,0];
  const triangle = (p:Vec,q:Vec,r:Vec)=>vertices.push(...p,...q,...r);
  const front:Vec=[0,0,.5], back:Vec=[0,0,-.5];
  triangle(d,front,ridgeL); triangle(front,ridgeR,ridgeL); triangle(front,c,ridgeR);
  triangle(c,b,ridgeR); triangle(b,back,ridgeR); triangle(back,ridgeL,ridgeR);
  triangle(back,a,ridgeL); triangle(a,d,ridgeL);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geometry.computeVertexNormals();
  return geometry;
}
const create = {
  box:()=>new BoxGeometry(),
  rock:()=>new DodecahedronGeometry(.5,0),
  column:()=>new CylinderGeometry(.5,.5,1,10),
  base:()=>new CylinderGeometry(.44,.5,1,8),
  spire:()=>new ConeGeometry(.5,1,5),
  peak:()=>new ConeGeometry(.5,1,7,2),
  pine:()=>new CylinderGeometry(.025,.5,1,7),
  roof,
};

/** One instanced draw per shape. There is no per-tree or per-brick material. */
export class Miniatures {
  private batches = new Map<Shape, Instance[]>();
  add(shape:Shape,color:string,position:Vec,size:Vec, yaw=0, pitch=0, roll=0) {
    const rotation = new Quaternion().setFromEuler(new Euler(pitch,yaw,roll,'YXZ'));
    const matrix = new Matrix4().compose(new Vector3(...position), rotation, new Vector3(...size));
    const batch = this.batches.get(shape) ?? [];
    batch.push({matrix,color:new Color(color)});
    this.batches.set(shape,batch);
  }
  box(color:string,x:number,y:number,z:number,w:number,h:number,d:number,yaw=0) {
    this.add('box',color,[x,y,z],[w,h,d],yaw);
  }
  /** Line segment with a rectangular cross section, endpoints on the xz plane. */
  beam(color:string,from:Vec,to:Vec,width:number,depth=width) {
    const a=new Vector3(...from), b=new Vector3(...to), direction=b.clone().sub(a);
    const q=new Quaternion().setFromUnitVectors(new Vector3(0,1,0), direction.clone().normalize());
    const e=new Euler().setFromQuaternion(q,'YXZ');
    this.add('box',color,a.lerp(b,.5).toArray(),[width,direction.length(),depth],e.y,e.x,e.z);
  }
  build() {
    const group = new Group();
    const material = new MeshLambertMaterial({flatShading:true});
    for(const [shape, batch] of this.batches) {
      const mesh = new InstancedMesh(create[shape](), material, batch.length);
      for(const [i,item] of batch.entries()){
        mesh.setMatrixAt(i,item.matrix);
        mesh.setColorAt(i,item.color);
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.batches.clear();
    return group;
  }
}

/** The same map always generates the same scenery, independent of search and combat. */
export function seedRandom(seed:number){
  let v=seed>>>0;
  return ()=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v/4294967296};
}

export function disposeTree(root:Object3D) {
  const materials = new Set<MeshLambertMaterial>();
  const geometries = new Set<BufferGeometry>();
  root.traverse(node => {
    if(node instanceof Mesh) {
      geometries.add(node.geometry);
      for(const m of Array.isArray(node.material)?node.material:[node.material]) materials.add(m);
      if(node instanceof InstancedMesh)node.dispose();
    }
  });
  for(const geometry of geometries)geometry.dispose();
  for(const material of materials)material.dispose();
  root.removeFromParent();
  root.clear();
}

export function pine(m:Miniatures, x:number,y:number,z:number,h:number,shade=0) {
  const pair=[['#234d47','#3f7059'],['#30594c','#61865a'],['#294f48','#4b7564']][shade%3];
  m.box('#67513c',x,y+h*.19,z,h*.077,h*.38,h*.077);
  m.add('pine',pair[0],[x,y+h*.46,z],[h*.65,h*.57,h*.65],x);
  m.add('pine',pair[1],[x,y+h*.7,z],[h*.48,h*.64,h*.48],z);
}
export function pavilion(m:Miniatures,x:number,y:number,z:number,w:number,roofColor:string,tiers=1) {
  for(let l=0;l<tiers;l++){
    const s=w*(1-l*.16),b=y+l*w*.46;
    m.box('#6f4530',x,b+.17*s,z,.68*s,.34*s,.54*s);
    m.box('#ecd6a4',x,b+.19*s,z,.64*s,.23*s,.56*s);
    for(const dx of [-.31,-.13,.13,.31]){
      m.box('#95432c',x+dx*s,b+.18*s,z+.29*s,.045*s,.34*s,.052*s);
    }
    m.box('#433533',x,b+.135*s,z+.289*s,.18*s,.27*s,.03*s);
    m.box('#ae7744',x,b+.32*s,z,s*.96,s*.05,s*.87);
    m.add('roof',roofColor,[x,b+.32*s,z],[s,.31*s,.9*s]);
    m.box('#ceb072',x,b+.63*s,z,.63*s,.041*s,.049*s);
    for(const dx of [-.29,.29])m.box('#d7b06b',x+dx*s,b+.661*s,z,.04*s,.086*s,.047*s);
  }
}

export function banner(m:Miniatures, x:number,y:number,z:number,h:number, color:string, direction=1){
  m.box('#64422f',x,y+h*.5,z,h*.029,h,h*.029);
  m.add('spire','#f4c46a',[x,y+h*1.015,z],[h*.063,h*.135,h*.063]);
  for(let i=0;i<5;i++){
    const r=(i+.5)*.082*h;
    const dz=Math.sin(i*1.25)*.041*h,dy=Math.sin(i*1.15)*.024*h;
    m.box(color,x+r*direction,y+h*.793+dy,z+dz,h*.092,(.34-.016*i)*h,.04*h);
    m.box('#f7cc7b',x+r*direction,y+h*.947+dy,z+dz,h*.093,.027*h,.041*h);
  }
  m.box('#ffe1a0',x+h*.17*direction,y+h*.8,z+h*.076,h*.075,h*.12,.024*h);
}
