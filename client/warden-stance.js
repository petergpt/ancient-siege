// Hip-local crouch for a Warden who has settled onto both boots. The shared
// calf fittings follow the bent shin, with their original seams and materials.
import {BufferAttribute,BufferGeometry} from 'three';

const bracedLegs=new WeakMap(),restLegs=new WeakMap();
const STEPS=8, SETTLE_SECONDS=.16;

function braceLeg(rest,side,level){
  const {position,normal}=rest.attributes;
  const points=new Float32Array(position.count*3),normals=new Float32Array(normal.count*3);
  // The lead knee moves over the toe. The off knee tucks behind it under load.
  const load=level/STEPS,lead=side>0;
  const dx=(lead?-.029:.074)*load,dy=(lead?.044:.020)*load,dz=(lead?-.080:.061)*load;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i);
    const knee=-.397,span=y<knee?.333:-.349;
    const phase=Math.max(0,1+(y-knee)/span);
    const bend=phase*phase*(3-2*phase),slope=6*phase*(1-phase)/span;
    const normalY=(ny-(dx*nx+dz*nz)*slope)/(1+dy*slope);
    const length=slope===0?1:Math.hypot(nx,normalY,nz);
    const at=i*3;
    points[at]=x+dx*bend;points[at+1]=y+dy*bend;points[at+2]=z+dz*bend;
    normals[at]=nx/length;normals[at+1]=normalY/length;normals[at+2]=nz/length;
  }
  const shape=new BufferGeometry();
  for(const [key,attr] of Object.entries(rest.attributes))shape.setAttribute(key,attr);
  shape.setAttribute('position',new BufferAttribute(points,3));
  shape.setAttribute('normal',new BufferAttribute(normals,3));
  shape.setIndex(rest.index);
  shape.computeBoundingSphere();
  restLegs.set(shape,rest);
  return shape;
}

export function poseWardenKnees(actor,planted,time,reducedMotion){
  const legs=actor.mesh.userData.legs;
  const settled=planted && Math.abs(legs[0].rotation.x)<.025 && Math.abs(legs[1].rotation.x)<.025;
  let level=0;
  if(settled){
    if(actor.wardenLast===undefined || time<actor.wardenLast || time-actor.wardenLast>.125)actor.wardenSetAt=time;
    actor.wardenLast=time;
    const t=Math.min(1,(time-actor.wardenSetAt)/SETTLE_SECONDS);
    level=reducedMotion?STEPS:Math.round(STEPS*t*t*(3-2*t));
  }else actor.wardenLast=undefined;
  if(level===(actor.wardenBrace??0))return;
  actor.wardenBrace=level;
  for(const leg of legs){
    const rest=restLegs.get(leg.geometry)??leg.geometry;
    if(level===0){leg.geometry=rest;continue;}
    let levels=bracedLegs.get(rest);
    if(!levels){levels=[];bracedLegs.set(rest,levels);}
    leg.geometry=levels[level]??=braceLeg(rest,leg.position.x,level);
  }
}
