// Operators plan field rotations along the public roads and trails. Every
// shortcut must leave enough room for the same standing capsule used in play.
import {PATHS,canStand,DEFENDER_GATES} from './map.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

// Project the operator onto its lane, then pick a point ahead or behind. A
// respawn or a rotation can start halfway along the path in either direction.
export function projectLane(path, point) {
  let best = {distance:Infinity, progress:0};
  let length = 0;
  for (let i=1; i<path.length; i++) {
    const a=path[i-1], b=path[i], dx=b.x-a.x, dz=b.z-a.z;
    const size=Math.hypot(dx,dz);
    if (!size) continue;
    const t=Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.z-a.z)*dz)/(size*size)));
    const d=Math.hypot(point.x-a.x-dx*t,point.z-a.z-dz*t);
    if (d<best.distance) best={distance:d,progress:length+t*size};
    length+=size;
  }
  return best;
}

export function walkable(a,b,structures,team=a.team){
  const steps=Math.ceil(distance(a,b)/.42);
  for(let i=1;i<=steps;i++){
    const u=i/steps;
    if(!canStand(a.x+(b.x-a.x)*u,a.z+(b.z-a.z)*u,.37,structures,team))return false;
  }
  return true;
}

function gateOwner(a,b){
  for(const g of DEFENDER_GATES){
    const p=g.middle,ax=g.alongX?a.x:a.z,bx=g.alongX?b.x:b.z;
    const az=g.alongX?a.z:a.x,bz=g.alongX?b.z:b.x;
    const cx=g.alongX?p.x:p.z,cz=g.alongX?p.z:p.x;
    if(Math.min(ax,bx)>cx+g.width/2+.37||Math.max(ax,bx)<cx-g.width/2-.37)continue;
    if(Math.min(az,bz)>cz+.51||Math.max(az,bz)<cz-.51)continue;
    if(!walkable(a,b,undefined,1-g.team))return 1-g.team;
  }
  return -1;
}

let graph;
function roads(){
  if(graph)return graph;
  const nodes=[],known=new Map(),bins=new Map();
  function vertex(x,z){
    const key=Math.round(x*100)+','+Math.round(z*100);
    if(known.has(key))return known.get(key);
    const id=nodes.length;
    nodes.push({x,z,edges:[]});known.set(key,id);
    const bin=Math.floor(x/16)+','+Math.floor(z/16);
    if(!bins.has(bin))bins.set(bin,[]);
    bins.get(bin).push(id);
    return id;
  }
  for(const {points} of PATHS){
    let previous=vertex(points[0].x,points[0].z);
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      const steps=Math.max(1,Math.ceil(distance(a,b)/6));
      for(let j=1;j<=steps;j++){
        const u=j/steps,next=vertex(a.x+(b.x-a.x)*u,a.z+(b.z-a.z)*u);
        if(next===previous)continue;
        const from=nodes[previous],to=nodes[next],length=distance(from,to);
        // Only four short faction passages differentiate the public graph.
        const denied=gateOwner(from,to);
        nodes[previous].edges.push({id:next,length,denied});
        nodes[next].edges.push({id:previous,length,denied});
        previous=next;
      }
    }
  }
  graph={nodes,bins};
  return graph;
}

function access(point,graph,structures,team,permit){
  const nearby=[];
  for(let x=Math.floor((point.x-36)/16);x<=Math.floor((point.x+36)/16);x++){
    for(let z=Math.floor((point.z-36)/16);z<=Math.floor((point.z+36)/16);z++){
      for(const id of graph.bins.get(x+','+z)||[]){
        const d=distance(point,graph.nodes[id]);
        if(d<=36)nearby.push({id,d});
      }
    }
  }
  nearby.sort((a,b)=>a.d-b.d||a.id-b.id);
  const result=[];
  for(const v of nearby){
    if((!permit||permit(point,graph.nodes[v.id]))&&walkable(point,graph.nodes[v.id],structures,team))result.push(v);
    if(result.length===(permit?12:5))break;
  }
  return result;
}

const entries=new WeakMap();
// A player may rule out segments near public hazards. In that case a missing
// path is a refusal, never a straight fallback across the forbidden region.
export function roadRoute(from,to,structures,team=from.team,permit){
  if((!permit||permit(from,to))&&walkable(from,to,structures,team))return [to];
  const graph=roads(),nodes=graph.nodes;
  const cost=new Float64Array(nodes.length).fill(Infinity);
  const prev=new Int32Array(nodes.length).fill(-1),front=new Set();
  // The same field position can be requested by multiple waves of operators.
  // Recheck the final connection when a building falls and a corridor opens.
  let cache=entries.get(structures);
  const destroyed=structures?.reduce((count,b)=>count+(b.hp<=0?1:0),0)??0;
  if(!cache || cache.destroyed!==destroyed){
    cache={destroyed,positions:new Map()};
    if(structures)entries.set(structures,cache);
  }
  const key=team+','+to.x+','+to.z;
  // Per-order exclusions cannot share the unrestricted endpoint cache.
  const endpoints=permit?new Map():cache.positions;
  if(!endpoints.has(key)){
    // Squad escorts also visit moving destinations. Bound those entries to
    // avoid retaining an entire match of unique destinations per team.
    if(endpoints.size>=128)endpoints.delete(endpoints.keys().next().value);
    endpoints.set(key,new Map(access(to,graph,structures,team,permit).map(v=>[v.id,v.d])));
  }
  const exits=endpoints.get(key);
  for(const {id,d} of access(from,graph,structures,team,permit)){cost[id]=d;front.add(id);}
  let end=-1,best=Infinity;
  while(front.size){
    let current=-1,min=Infinity;
    for(const id of front)if(cost[id]<min){current=id;min=cost[id];}
    if(min>=best)break;
    front.delete(current);
    if(exits.has(current) && min+exits.get(current)<best){end=current;best=min+exits.get(current);}
    for(const edge of nodes[current].edges){
      if(edge.denied===team)continue;
      const d=min+edge.length;
      if(d>=cost[edge.id] || (permit&&!permit(nodes[current],nodes[edge.id])))continue;
      cost[edge.id]=d;prev[edge.id]=current;front.add(edge.id);
    }
  }
  if(end<0)return permit?[]:[to];
  const points=[to];
  for(let n=end;n!==-1;n=prev[n])points.push(nodes[n]);
  points.reverse();
  const result=[];
  let start=from;
  for(let i=0;i<points.length;){
    let j=Math.min(i+4,points.length-1);
    while(j>i && ((permit&&!permit(start,points[j]))||!walkable(start,points[j],structures,team)))j--;
    result.push(points[j]);start=points[j];i=j+1;
  }
  return result;
}

// Some alcoves lie one corner away from the sampled trail graph. Try one
// traversable bend when the normal planner returns its direct fallback.
// This is for a stalled operator, never a shortcut across impassable terrain.
export function rejoinRoute(p,goal,structures,team=p.team,backOut=true){
  const direct=roadRoute(p,goal,structures,team);
  if(direct.length>1 || walkable(p,goal,structures,team) ||
     !canStand(goal.x,goal.z,.37,structures,team))return direct;
  const bearing=Math.atan2(goal.z-p.z,goal.x-p.x);
  for(const offset of [.8,-.8,1.55,-1.55,2.2,-2.2,Math.PI]){
    const a=bearing+offset;
    for(const radius of [6,3]){
      const bend={x:p.x+Math.cos(a)*radius,z:p.z+Math.sin(a)*radius};
      if(!walkable(p,bend,structures,team))continue;
      const route=roadRoute(bend,goal,structures,team);
      if(route.length>1 || walkable(bend,goal,structures,team))return [bend,...route];
    }
  }
  // A blind corner can leave less than a metre of clearance in every
  // direction except back out through its mouth. Try a single short step
  // before turning, only when no longer bend could reach a trail.
  if(backOut)for(const offset of [Math.PI-.2,Math.PI+.2,Math.PI]){
    const a=bearing+offset;
    const step={x:p.x+Math.cos(a),z:p.z+Math.sin(a),reach:.38};
    if(!walkable(p,step,structures,team))continue;
    const route=rejoinRoute(step,goal,structures,team,false);
    if(route.length>1)return [step,...route];
  }
  return direct;
}

// A winding pocket may have no straight connection to a road. Search
// outward from the operator in steps smaller than a terrain cell. Bound
// the work to 96 positions and one more road plan per recovery attempt.
export function leavePocket(p,goal,structures,team=p.team){
  if(!canStand(goal.x,goal.z,.37,structures,team))return;
  const exits=[goal,...roads().nodes.filter(q=>distance(p,q)<20)];
  const queue=[{i:0,j:0,x:p.x,z:p.z}],seen=new Set(['0,0']);
  for(let n=0;n<queue.length && n<96;n++){
    const here=queue[n];
    if(n && exits.some(q=>walkable(here,q,structures,team))){
      const road=roadRoute(here,goal,structures,team);
      if(!walkable(here,road[0],structures,team))return;
      // Keep only necessary turns. Their tighter arrival radius prevents
      // the operator skipping a close bend while still behind the corner.
      const turns=[];
      for(let a=here;a.prev;){
        turns.push({x:a.x,z:a.z,reach:.38});
        let b=a.prev;
        while(b.prev && walkable(b.prev,a,structures,team))b=b.prev;
        a=b;
      }
      return [...turns.reverse(),...road];
    }
    for(let i=here.i-1;i<=here.i+1;i++)for(let j=here.j-1;j<=here.j+1;j++){
      const key=i+','+j;
      if(seen.has(key))continue;
      const next={i,j,x:p.x+i*.65,z:p.z+j*.65,prev:here};
      if(!walkable(here,next,structures,team))continue;
      seen.add(key);queue.push(next);
    }
  }
}
