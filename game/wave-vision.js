// Team map information is independent of the local first-person draw list.
import {sightClear,smokeOccludes,visibleCreep} from './combat.js';
const dist2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
const tip=c=>({x:c.x,y:c.y+(c.type==='siege'?1.55:1),z:c.z});
const eyes=p=>({x:p.x,y:p.y+(p.crouched?1.06:1.62),z:p.z});
const lanes=['top','mid','bottom'];
const cache=new WeakMap();

export function localCreepRows(g,viewer,team,rows) {
  if(viewer.hp<=0) return rows.filter(c=>c.team===team);
  let memo=cache.get(viewer);
  // A short visibility cache avoids repeated rays across successive 20 Hz snapshots.
  const turn=memo?Math.abs(Math.atan2(Math.sin(viewer.yaw-memo.yaw),Math.cos(viewer.yaw-memo.yaw))):Infinity;
  if(!memo || g.tick-memo.tick>=8 || g.tick<memo.tick || dist2(viewer,memo)>1 || turn>.35){
    const eye=eyes(viewer),seen=new Set(),sx=Math.sin(viewer.yaw),sz=-Math.cos(viewer.yaw);
    const eyeInSmoke=smokeOccludes(g,eye,{...eye,y:eye.y+.01});
    for(const c of rows)if(c.team!==team&&visibleCreep(g,viewer,c,eye,eyeInSmoke,sx,sz))seen.add(c.id);
    memo={x:viewer.x,z:viewer.z,yaw:viewer.yaw,tick:g.tick,seen};cache.set(viewer,memo);
  }
  return rows.filter(c=>c.team===team || memo.seen.has(c.id));
}

export function updateWaveFronts(g) {
  const fronts=g.waveFronts??=[{},{}];
  const groups=[{top:[],mid:[],bottom:[]},{top:[],mid:[],bottom:[]}];
  for(const c of g.creeps)if(c.hp>0)groups[c.team][c.lane].push(c);
  for(const team of [0,1]){
    const operators=g.players.filter(p=>p.team===team && p.hp>0);
    for(const lane of lanes) {
      const friendly=groups[team][lane],enemy=groups[1-team][lane];
      enemy.sort((a,b)=>b.progress-a.progress);
      let observed;
      for(const c of enemy) {
        const body=tip(c);
        const companion=friendly.find(a=>dist2(a,c)<=12**2 && sightClear(g,tip(a),body));
        const spotted=companion || operators.find(p=>{
          const dx=c.x-p.x,dz=c.z-p.z,n=dx*dx+dz*dz;
          return n<=35**2 && dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw)>=Math.sqrt(n)*.48 && sightClear(g,eyes(p),body);
        });
        if(spotted){observed=c;break;}
      }
      if(observed)fronts[team][lane]={id:lane,lane,x:Math.round(observed.x),z:Math.round(observed.z),
        team:1-team,at:g.time,ends:g.time+.75};
      else if(fronts[team][lane]?.ends<=g.time)delete fronts[team][lane];
    }
  }
}
