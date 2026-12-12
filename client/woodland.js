// Each row is joined to its original solid tree by Source XY at import.
import {TREE_MODELS,TREE_BYTES,PROP_POSITIONS} from './vegetation-data.js';
import {UNITS_PER_METRE} from '../game/map.js';
const bytes=atob(TREE_BYTES),trees=[];
export const ATLAS_VARIANTS=14;
for(let i=0;i<bytes.length;i+=7){
  const model=TREE_MODELS[bytes.charCodeAt(i)],scale=bytes.charCodeAt(i+1)/200;
  const yaw=(bytes.charCodeAt(i+2)+256*bytes.charCodeAt(i+3))*Math.PI/32768;
  const tint=[bytes.charCodeAt(i+4),bytes.charCodeAt(i+5),bytes.charCodeAt(i+6)].map(channel=>channel/255);
  const dire=model.startsWith('dire'),bamboo=model.includes('bamboo'),pine=model.includes('pine');
  const bare=dire&&model!=='dire_tree008';
  const atlas=bamboo?12+Number(model.endsWith('02')):pine?4+trees.length%4:bare?8+trees.length%3:dire?11:trees.length%4;
  trees.push({model,yaw,scale,tint,bamboo,pine,bare,dire,atlas,bark:bamboo?'#849262':dire?'#605154':'#77674c'});
}
export const treeArt=o=>trees[o.seed];
export const watersideProps=PROP_POSITIONS.map(([kind,x,y,z,angle])=>({
  kind,x:x/UNITS_PER_METRE,y:z/UNITS_PER_METRE,z:-y/UNITS_PER_METRE,yaw:angle*Math.PI/180
}));
