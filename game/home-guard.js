// Shared by explicit Assault calls and the player's optional J route.
// Every destination is a standing public building or the friendly Ancient.
import {LANES,canStand} from './map.js'
import {planOverheadWalk} from './local-walk.js'
import {roadRoute,walkable} from './bot-routes.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const guardType=p=>p?.type==='barracks'?'barracks':
  p?.type==='tower'&&p.tier===4?'inner':p?.type==='socket'&&p.ancientMaxHp>0?'ancient':null

export function guardInfo(kind,point){
  const target=kind==='defend'&&guardType(point)
  return target?{home:{target,id:point.id}}:{}
}

export function homePost(structures,team,lane,ancient){
  const ours=structures.filter(s=>s.team===team&&s.hp>0)
  const racks=ours.filter(s=>s.lane===lane&&s.type==='barracks')
  const risk=(a,b)=>Number(!!b.shieldOpen)-Number(!!a.shieldOpen)
  if(racks.length)return racks.sort((a,b)=>risk(a,b)||a.hp/a.maxHp-b.hp/b.maxHp)[0]
  const entry=laneEntrance(structures,team,lane)
  return ours.filter(s=>s.type==='tower'&&s.tier===4)
    .sort((a,b)=>risk(a,b)||distance(a,entry)-distance(b,entry))[0]||
    (ancient?.ancientHp>0?ancient:undefined)
}

// A cleared lane still has a distinct approach. Defenders watch that entrance
// and stand on real ground beside the post, never at its occupied centre.
export function laneEntrance(structures,team,lane){
  return structures.find(s=>s.team===team&&s.type==='tower'&&s.tier===3&&s.lane===lane)||
    LANES[lane][Math.floor(LANES[lane].length/2)]
}

function slots(structures,team,lane,point,side){
  const entry=laneEntrance(structures,team,lane)
  const angle=Math.atan2(entry.z-point.z,entry.x-point.x)
  const choices=[]
  // Leave the centre for a player who chooses to walk to the same call.
  const turns=side?[side*.8,side*1.35,side*.3,side*1.9,-side*.8,Math.PI]:[0,1.7,-1.7,2.3,-2.3,Math.PI]
  for(const turn of turns){
    const goal={x:point.x+5*Math.cos(angle+turn),z:point.z+5*Math.sin(angle+turn)}
    if(canStand(goal.x,goal.z,.52,structures,team))choices.push(goal)
  }
  return choices
}

// A graph miss can return a direct fallback. Only count legs the operator
// can walk. Keep the option to refuse crossings near public enemy towers.
export function guardRoad(structures,team,lane,point,from,side=1,permit,apart){
  function length(route){
    if(!route.length)return Infinity
    let metres=0,at=from
    for(const leg of route){
      if(!walkable(at,leg,structures,team)||permit&&!permit(at,leg))return Infinity
      metres+=distance(at,leg)
      at=leg
    }
    return metres
  }
  let searched=false
  for(const goal of slots(structures,team,lane,point,side)){
    if(apart&&distance(goal,apart)<2)continue
    const route=roadRoute(from,goal,structures,team,permit)
    const metres=length(route),gap=distance(from,goal)
    // Near the base wall, two neighbouring positions can snap to different
    // roads. Try one bounded local search using only public static geometry.
    if(!searched&&gap<36&&metres>gap*1.8){
      searched=true
      const short=planOverheadWalk(from,goal,{structures},team)
      const cost=length(short)
      if(cost<metres&&distance(short.at(-1),goal)<.1)return {route:short,goal,metres:cost}
    }
    if(Number.isFinite(metres))return {route,goal,metres}
  }
}

// At most two volunteers. Reserve time for turns and for a useful hold after
// arriving. A healthy defender already at a closed post can watch it alone.
export function guardMembers(g,team,lane,point,candidates,duration){
  const budget=Math.max(0,duration-3)*4
  const posted=p=>!point.shieldOpen&&p.hp>=30&&distance(p,point)<=12
  const cost=p=>distance(p,point)+(p.hp<30?24:0)
  const ready=candidates.filter(p=>!p.toolChannel&&distance(p,point)<=budget+5)
    .sort((a,b)=>Number(posted(b))-Number(posted(a))||cost(a)-cost(b))
  const members=[]
  for(const side of [1,-1]){
    for(const p of ready){
      if(members.some(m=>m.p===p))continue
      const road=guardRoad(g.structures,team,lane,point,p,side,undefined,members[0]?.goal)
      if(!road||road.metres>budget)continue
      const start={x:p.x,z:p.z}
      members.push({p,life:p.deaths,goal:road.goal,route:road.route,start})
      if(posted(p))return members
      break
    }
    if(!members.length)break
  }
  return members
}
