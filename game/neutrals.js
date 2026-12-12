import {heightAt,moveCapsule,glideCapsule} from './map.js';

// Standing shot cylinders enclose the authored mesh vertices, in metres from the feet.
export const NEUTRAL_PROFILES=Object.freeze({
  small:Object.freeze({radius:.89,height:.94,packHP:340,packSize:2,magazines:1,damage:4}),
  medium:Object.freeze({radius:1.13,height:1.61,packHP:620,packSize:2,magazines:2,damage:6}),
  hard:Object.freeze({radius:1.41,height:1.71,packHP:960,packSize:2,magazines:3,damage:8}),
  ancient:Object.freeze({radius:1.13,height:2.30,packHP:1440,packSize:3,magazines:4,damage:10})
});

// Locomotion uses the torso, leaving protruding toes, tusks and horns out of the
// walking footprint. The small frog has a rounded back a standing jump can clear.
const cores={small:[.57,.78],medium:[.57,1.33],hard:[.81,1.55],ancient:[.68,2.15]};
export const operatorRadius=.34;
function contactRadius(body,feet,head) {
  const core=cores[body.type];
  if(!core || !Number.isFinite(body.y) || head<=body.y)return 0;
  const [radius,top]=core,above=feet-body.y;
  if(above>=top)return 0;
  if(body.type!=='small' || above<=.45)return radius+operatorRadius;
  const u=(above-.45)/(top-.45);
  return (radius+operatorRadius)*Math.sqrt(1-u*u);
}

// Earliest inward crossing of a disc during this movement. A correction,
// landing or a moving pack may start the step overlapped; always permit escape.
function firstContact(x,z,dx,dz,contacts) {
  const lengthSq=dx*dx+dz*dz;
  let first;
  for(const {body,radius} of contacts) {
    const ox=x-body.x,oz=z-body.z,dot=ox*dx+oz*dz;
    if(dot>=-1e-12)continue;
    const gap=ox*ox+oz*oz-radius*radius;
    const disc=dot*dot-lengthSq*gap;
    if(disc<=0)continue;
    const t=gap<=1e-10?0:gap/(-dot+Math.sqrt(disc));
    if(t>=1 || (first && t>=first.t))continue;
    const nx=ox+t*dx,nz=oz+t*dz,len=Math.hypot(nx,nz);
    if(len>0)first={t,nx:nx/len,nz:nz/len};
  }
  return first;
}

function slide(x,z,end,contacts,mapRadius,structures,team) {
  let dx=end.x-x,dz=end.z-z;
  const first=firstContact(x,z,dx,dz,contacts);
  if(!first)return end;
  x+=first.t*dx;z+=first.t*dz;
  const inward=dx*first.nx+dz*first.nz;
  dx=(dx-inward*first.nx)*(1-first.t);
  dz=(dz-inward*first.nz)*(1-first.t);
  // A glance may reach another pack member or a tree beside the first.
  const tangent=moveCapsule(x,z,dx,dz,mapRadius,structures,team);
  dx=tangent.x-x;dz=tangent.z-z;
  const second=firstContact(x,z,dx,dz,contacts);
  return second?{x:x+second.t*dx,z:z+second.t*dz}:tangent;
}

export function moveOperator(x,z,dx,dz,lift,crouched,structures,team,field) {
  const end=glideCapsule(x,z,dx,dz,operatorRadius,structures,team);
  if((end.x===x && end.z===z) || !field?.length)return end;
  let contacts;
  const margin=1.2+Math.abs(dx)+Math.abs(dz);
  const feet=heightAt(end.x,end.z)+lift;
  for(const body of field) {
    if(body.kind!=='neutral' || !(body.hp>0) ||
       Math.abs(x-body.x)>margin || Math.abs(z-body.z)>margin)continue;
    const radius=contactRadius(body,feet,feet+(crouched?1.2:1.8));
    if(radius)(contacts??=[]).push({body,radius});
  }
  if(!contacts)return end;
  const result=slide(x,z,end,contacts,operatorRadius,structures,team);
  if(result!==end)result.contactedNeutral=true;
  return result;
}

export function moveCampBody(body,end,players,structures) {
  let contacts;
  for(const p of players) {
    if(!(p.hp>0) || Math.abs(p.x-body.x)>1.3 || Math.abs(p.z-body.z)>1.3)continue;
    const radius=contactRadius(body,p.y,p.y+(p.crouched?1.2:1.8));
    if(radius)(contacts??=[]).push({body:p,radius});
  }
  return contacts?slide(body.x,body.z,end,contacts,.45,structures):end;
}
