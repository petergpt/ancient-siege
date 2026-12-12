import {rayCover} from './map.js';
import {smokeOccludes} from './smoke.js';

export const eyeHeight=p=>p.crouched?1.06:1.62;
export function sightClear(s,a,b){
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,length=Math.hypot(dx,dy,dz);
  return (!length||!rayCover(a,{x:dx/length,y:dy/length,z:dz/length},Math.max(0,length-.02),s.structures))&&!smokeOccludes(s,a,b);
}
