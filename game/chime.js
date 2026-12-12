import {UNITS_PER_METRE,heightAt,overlapsSolidCover,rayCover,walkableGround} from './map.js';
// Local geometry shared by the placed Warden device and its shootable posts.
export const CHIME=Object.freeze({halfLength:2,shaftHeight:.46,shaftRadius:.055,lampY:.48,lampRadius:.035,wireY:.24,wireDiameter:.009});

export function chimeEndpoints(x,z,yaw){
  const dx=Math.cos(yaw)*CHIME.halfLength,dz=Math.sin(yaw)*CHIME.halfLength;
  return {ax:x+dx,az:z+dz,bx:x-dx,bz:z-dz};
}

export function clearChimePlacement(point,ends,structures){
  const {ax,az,bx,bz}=ends,{y}=point;
  const lampY=y+CHIME.lampY,wireY=y+CHIME.wireY;
  for(const [x,z] of [[ax,az],[bx,bz]]){
    if(overlapsSolidCover(x,z,y,y+CHIME.shaftHeight,CHIME.shaftRadius,structures)||
       overlapsSolidCover(x,z,lampY,lampY,CHIME.lampRadius,structures))return false;
  }
  const length=2*CHIME.halfLength,dx=bx-ax,dz=bz-az;
  if(rayCover({x:ax,y:wireY,z:az},{x:dx/length,y:0,z:dz/length},length,structures))return false;
  // Check the floor along the strand at half the registered terrain cell size.
  const steps=Math.ceil(length/(16/UNITS_PER_METRE));
  for(let i=0;i<=steps;i++){
    const f=i/steps,x=ax+dx*f,z=az+dz*f;
    if(!walkableGround(x,z,structures)||heightAt(x,z)>=wireY-CHIME.wireDiameter/2)return false;
  }
  return true;
}
