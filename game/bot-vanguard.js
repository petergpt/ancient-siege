import {LANES,laneAt} from './map.js';
import {projectLane,walkable} from './bot-routes.js';

const duties=new WeakMap();
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

// Take bids on each bot's own decision tick. One volunteer can change roads
// to collect the Vanguard. Keep the others on their current assignments.
export function vanguardDuty(g,p,busy,enemy){
  if(g.time<60)return;
  const unit=g.creeps.find(c=>c.team===p.team && c.vanguard && c.hp>0);
  if(!unit)return;
  let teams=duties.get(g);
  if(!teams)duties.set(g,teams=[]);
  let plan=teams[p.team];
  if(plan?.unit!==unit)plan=teams[p.team]={unit,offers:new Map(),settle:g.time+.3};
  const {offers}=plan;
  for(const [a,bid] of offers){
    if(!a.bot || a.connected===false || a.hp<=0 || a.deaths!==bid.life || bid.at<g.time-.35)offers.delete(a);
  }
  const active=plan.owner===p && offers.has(p);
  const line=LANES[unit.lane],sign=p.team? -1:1;
  const front=projectLane(line,unit).progress;
  const join=laneAt(line,front+sign*10);
  const trip=distance(p,join);
  // A hero who's already fighting at a gate shouldn't double back to spawn.
  // Project a meeting point from the allied map marker alone.
  if(busy || p.recallUntil>g.time || p.hp<(active?22:45) || trip>(active?42:30) ||
     !active && (enemy || p.lastOperatorDamage>g.time-2 ||
       g.structures.some(t=>t.hp>0 && t.shieldOpen && distance(p,t)<24) ||
       (projectLane(line,p).progress-front)*sign>20)){
    offers.delete(p);
    return;
  }
  offers.set(p,{score:trip+(100-p.hp)/10,at:g.time,life:p.deaths});
  if(!offers.has(plan.owner) && g.time>=plan.settle){
    plan.owner=[...offers].sort(([a,x],[b,y])=>x.score-y.score || (a.id<b.id?-1:1))[0][0];
    plan.settle=g.time+.3;
  }
  if(plan.owner===p)return unit;
}

// A shield can close mid-fight. Back out even while watching the opponent,
// then wait outside the beam until a new wave opens a window.
export function leaveClosedTower(g,p,prior,range){
  const tower=g.structures.find(t=>t.team!==p.team && t.type==='tower' && t.hp>0 &&
    !t.shieldOpen && distance(p,t)<=(prior===t?range+2:range));
  if(!tower)return;
  const bearing=Math.atan2(p.z-tower.z,p.x-tower.x);
  for(const offset of [0,.35,-.35,.7,-.7,1,-1]){
    const x=tower.x+(range+2.5)*Math.cos(bearing+offset);
    const z=tower.z+(range+2.5)*Math.sin(bearing+offset);
    const goal={x,z};
    if(walkable(p,goal,g.structures,p.team))return {tower,goal};
  }
}
