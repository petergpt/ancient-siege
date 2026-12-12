import {CROWNS,SOLID,CORRIDORS} from './field-views-data.js';
import {crownFloor} from './crown-clearance.js';
const crowns=new Map(CROWNS),solid=new Set(SOLID),bins=new Map(),cell=8;
export const fieldCrown=tree=>Math.max(crownFloor(tree),(crowns.get(tree.seed)??0)/1000);
// These surveyed jungle sightlines use the registered collision cylinder for the
// low bark in every renderer. Their upper branches keep their original geometry.
const exposedTrunks=new Set([1874,1877]);
export const exposedBark=tree=>exposedTrunks.has(tree.seed);
export const fieldBark=tree=>exposedBark(tree) || solid.has(tree.seed);
for(const [x,z,y,ex,ez,ey] of CORRIDORS){
 const dx=ex-x,dz=ez-z,dist2=dx*dx+dz*dz,line={x,z,y,dx,dz,dy:ey-y,dist2};
 for(let i=Math.floor((Math.min(x,ex)-2)/cell);i<=Math.floor((Math.max(x,ex)+2)/cell);i++){
  for(let j=Math.floor((Math.min(z,ez)-2)/cell);j<=Math.floor((Math.max(z,ez)+2)/cell);j++){
   const key=i*128+j;if(!bins.has(key))bins.set(key,[]);bins.get(key).push(line);
  }
 }
}
export function fieldAperture(x,z,r){
 let min=Infinity;
 for(const line of bins.get(Math.floor(x/cell)*128+Math.floor(z/cell))??[]){
  const dx=x-line.x,dz=z-line.z,t=Math.max(0,Math.min(1,(dx*line.dx+dz*line.dz)/line.dist2));
  if((dx-t*line.dx)**2+(dz-t*line.dz)**2<r*r)min=Math.min(min,line.y+line.dy*t);
 }
 return min;
}
