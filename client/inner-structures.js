import {innerTower} from './inner-towers.js';
import {innerBarracks} from './inner-barracks.js';
import {outerTurn} from './side-roads.js';

const faces=new Map();
export const innerShape=b=>'inner-'+b.team+'-'+(b.barracks||b.tier);
export const innerTurn=b=>outerTurn(b)+(b.team?-.82:Math.PI-.82);
export function innerFaces(b){
  const key=innerShape(b);
  if(!faces.has(key))faces.set(key,b.type==='tower'?innerTower(b.team,b.tier):innerBarracks(b.team,b.barracks));
  return faces.get(key);
}
