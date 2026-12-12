import {canStand,FOUNTAINS} from './map.js';
import {operatorRadius} from './neutrals.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const valid=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z);
const offsets=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];

function clearPath(state,team,permit){
  const fountain=FOUNTAINS[1-team];
  const camps=(state.field??[]).filter(p=>p.kind==='neutral'&&p.hp>0);
  function free(x,z){
    if((x-fountain.x)**2+(z-fountain.z)**2<7.06**2 ||
       !canStand(x,z,operatorRadius+.035,state.structures,team))return false;
    for(const p of camps){
      const r=p.type==='hard'?1.22:p.type==='ancient'?1.10:.98;
      if((x-p.x)**2+(z-p.z)**2<r*r)return false;
    }
    return true;
  }
  // Short samples avoid clipping diagonally through the registered .77 m cells.
  function clear(a,b){
    if(permit&&!permit(a,b))return false;
    const steps=Math.max(1,Math.ceil(distance(a,b)/.155));
    for(let i=1;i<=steps;i++){
      const t=i/steps;
      if(!free(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t))return false;
    }
    return true;
  }
  return {clear,free};
}

// Weighted A* on a local grid. Closed nodes are final, and an unreachable
// click only snaps to nearby ground. Never start a long walk to a remote edge.
export function planOverheadWalk(start,goal,state,team){
  if(!valid(start)||!valid(goal)||![0,1].includes(team)||distance(start,goal)>60)return [];
  return search(start,goal,state,team,.5,1600);
}

// Coarse cross-country route for a moving friendly objective. Each edge
// gets the same clearance checks as a mouse order plus the tower exclusion.
// The caller still walks individual legs with the ordinary local planner.
export function planCrossing(start,goal,state,team,permit){
  if(!valid(start)||!valid(goal)||![0,1].includes(team)||!permit)return [];
  return search(start,goal,state,team,1.65,3200,permit);
}

function search(start,goal,state,team,spacing,limit,permit){
  const {clear,free}=clearPath(state,team,permit);
  if(clear(start,goal))return [{x:goal.x,z:goal.z}];
  const open=[],seen=new Map();
  function add(node){
    let i=open.length;
    while(i){
      const up=(i-1)>>1;
      if(open[up].score<=node.score)break;
      open[i]=open[up];i=up;
    }
    open[i]=node;
    seen.set(node.key,node);
  }
  function pop(){
    const node=open[0],tail=open.pop();
    if(open.length){
      let i=0;
      while(2*i+1<open.length){
        let k=2*i+1;
        if(open[k+1]?.score<open[k].score)k++;
        if(tail.score<=open[k].score)break;
        open[i]=open[k];i=k;
      }
      open[i]=tail;
    }
    return node;
  }
  const origin={x:start.x,z:start.z,i:0,j:0,key:0,cost:0,score:0};
  add(origin);
  let best=origin,gap=distance(start,goal);
  const exact=free(goal.x,goal.z);
  for(let budget=limit;open.length&&budget>0;){
    const a=pop();
    if(seen.get(a.key)!==a)continue;
    a.closed=true;budget--;
    const d=distance(a,goal);
    if(d<gap){best=a;gap=d;}
    if(exact&&d<Math.max(1.1,spacing*1.5)&&clear(a,goal)){
      best={x:goal.x,z:goal.z,parent:a};gap=0;break;
    }
    if(!exact&&gap<.6)break;
    for(const [dx,dz] of offsets){
      const i=a.i+dx,j=a.j+dz,key=i*1024+j;
      const prior=seen.get(key),cost=a.cost+(dx&&dz?Math.SQRT2:1)*spacing;
      if(prior&&(prior.closed||prior.cost<=cost))continue;
      const node={i,j,key,cost,x:start.x+i*spacing,z:start.z+j*spacing,parent:a};
      if(!clear(a,node))continue;
      node.score=cost+1.16*distance(node,goal);
      add(node);
    }
  }
  if(best===origin||gap>3.25)return [];
  const reverse=[];
  for(let n=best;n.parent;n=n.parent)reverse.push(n);
  const route=[];
  let from=start;
  for(let i=reverse.length-1;i>=0;){
    let j=0;
    while(j<i&&!clear(from,reverse[j]))j++;
    from=reverse[j];route.push({x:from.x,z:from.z});i=j-1;
  }
  return route;
}
