// Judge an approach using public posts, ordinary roads and friendly units.
// Shield timing can change when an escort stops. Never promise an opening time.
import {assaultMatch} from './encounters.js';
import {LANES,laneAt} from './map.js';
import {projectLane,roadRoute,walkable} from './bot-routes.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const lanes=['top','mid','bottom'];
const kind=b=>b.type==='socket'?'ancient':b.tier===4?'inner':b.type;
function wave(g,team,lane,point){
  let near=Infinity,count=0,engine=false;
  for(const c of g.creeps){
    if(c.team!==team || c.lane!==lane || c.hp<=0)continue;
    const d=distance(c,point);
    if(d>55 || (point.ancientAwaitingWave && d<=16))continue;
    near=Math.min(near,d);
    count++;
    engine ||= c.type==='siege';
  }
  return {near,ready:count>=2||engine};
}

export function pushWindow(g,team,order){
  if(!assaultMatch(g.options) || order.kind!=='push' || !lanes.includes(order.lane))return {};
  const b=order.point;
  if(!b || b.hp<=0 || b.team===team)return {};
  if(!b.shieldOpen){
    const front=wave(g,team,order.lane,b);
    if(!front.ready && front.near>27)return {};
  }
  return {push:{stage:b.shieldOpen?'open':'escort',target:kind(b)}};
}

function roadDistance(g,p,goal){
  const route=roadRoute(p,goal,g.structures,p.team);
  let total=0,prev=p;
  for(const next of route){
    if(!walkable(prev,next,g.structures,p.team))return Infinity;
    total+=distance(prev,next);prev=next;
  }
  return total;
}

function target(g,team,lane){
  const front=g.siegeLanes[1-team][lane];
  const direct=[...front.towers,...front.racks].find(b=>b.hp>0);
  if(direct)return direct;
  const inner=g.structures.filter(b=>b.team!==team && b.tier===4 && b.hp>0);
  return inner.sort((a,b)=>Number(b.shieldOpen)-Number(a.shieldOpen) ||
    distance(front.racks[0],a)-distance(front.racks[0],b))[0]||g.sockets[1-team];
}

function baseDanger(g,team){
  return g.sockets[team].shieldOpen || g.structures.some(b=>b.team===team && b.hp>0 &&
    b.shieldOpen && (b.tier>=3 || b.type==='barracks'));
}

export function planApproach(g,team){
  // Leave initial lane assignments intact through the first siege launch.
  if(g.time<90 || baseDanger(g,team))return null;
  const choices=[];
  for(const lane of lanes){
    const point=target(g,team,lane),front=wave(g,team,lane,point);
    // Leave ordinary open posts to the existing immediate push. A base
    // opening can already be live when a second allied wave arrives.
    const base=point.type==='socket'||point.tier===4;
    if(!front.ready || (point.shieldOpen && !base))continue;
    const path=LANES[lane],at=projectLane(path,point).progress;
    const goal=laneAt(path,at+(team?20:-20));
    // The wave moves at up to 2.8 m/s and opens the shield within 16 m.
    // Allow three seconds of overlap for a nearby squad to join it.
    const lead=point.shieldOpen?0:Math.max(0,(front.near-16)/2.8);
    const range=(lead+3)*4.5;
    const allies=g.players.filter(p=>p.team===team && p.bot && p.connected && p.hp>=40 &&
        !p.siegeChannel && !p.fieldChannel && !p.toolChannel && !(p.flashUntil>g.time) &&
        !(p.recallUntil>g.time) && (distance(p,goal)<=range || (base && distance(p,point)<=24)))
      .map(p=>({p,metres:base && distance(p,point)<=24?0:roadDistance(g,p,goal)})).filter(a=>a.metres<=range)
      .sort((a,b)=>a.metres-b.metres).slice(0,2);
    if(!allies.length)continue;
    const rank=point.type==='socket'?6:point.type==='barracks'?3.5:point.tier;
    choices.push({rank,lead,point,lane,allies});
  }
  const plan=choices.sort((a,b)=>b.rank-a.rank || b.allies.length-a.allies.length || a.lead-b.lead)[0];
  if(!plan)return null;
  const {point,lane,lead,allies}=plan;
  return {kind:'push',lane,point,caller:null,approach:true,until:g.time+lead+11,
    members:allies.map(({p})=>({p,life:p.deaths}))};
}

// Stay with the same wave when it breaches a post, yielding to ordinary
// defense or a human call. A destroyed wave ends the commitment.
export function refreshApproach(g,team,order){
  if(baseDanger(g,team))return false;
  const next=target(g,team,order.lane);
  if(!next.shieldOpen && !Number.isFinite(wave(g,team,order.lane,next).near))return false;
  if(next!==order.point){
    order.point=next;
    order.until=Math.max(order.until,g.time+12);
  }
  return true;
}
