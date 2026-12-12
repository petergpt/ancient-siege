import {rallyRules as rule} from './hero-talents.js'
import {rallyUnlocked} from './match-xp.js'
import {CREEP_RULES,VETERAN_RULES,laneCap,addLaneUnit} from './lane-units.js'
import {canStand,heightAt,rayCover} from './map.js'
import {eyeHeight,sightClear} from './sight.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const sameWave=(a,b)=>a.team===b.team&&a.lane===b.lane&&a.wave===b.wave
// Leave room for a full double siege horn even if a new call lands just before it.
const space=(g,team,lane)=>g.creeps.filter(c=>c.team===team&&c.lane===lane&&c.hp>0).length+2+6<=laneCap

export function rallyTarget(g,p){
  if(!rallyUnlocked(g,p)||p.flashUntil>g.time)return {issue:'near'}
  const eye={x:p.x,y:p.y+eyeHeight(p),z:p.z}
  let target,issue='near',reach=rule.reach
  for(const c of g.creeps){
    if(c.team!==p.team||c.hp<=0||distance(p,c)>reach||
       !sightClear(g,eye,{x:c.x,y:c.y+rule.height/2,z:c.z}))continue
    if(c._waveCalled){issue='used';continue}
    if(!space(g,c.team,c.lane)){issue='full';continue}
    target=c
    reach=distance(p,c)
  }
  return target?{target}:{issue}
}

export function placeRally(g,p,fx){
  const {target}=rallyTarget(g,p)
  if(!target)return false
  const {x,y,z,lane,wave}=target
  const e=fx(g,'beacon',{x,y,z},p.team,rule.hold,{hp:1,owner:p.id,_lane:lane,_wave:wave})
  for(const c of g.creeps)if(sameWave(c,target))c._waveCalled=true
  p._waveCall={id:e.id,status:'pending',at:g.time,until:e.ends,lane,wave,joined:p._waveCall?.joined??0}
  return true
}

// Find a pair of open spots beside the survivor. Sweep the short approach
// so a cramped bend cannot put a unit across a wall. Smoke is no obstacle.
function arrivals(g,c){
  const points=[]
  for(const radius of [1,1.6,2.2]){
    for(let i=0;i<16;i++){
      const angle=c.yaw+Math.PI/2+Math.PI*(i%2+Math.floor(i/2)/8)
      const dx=Math.sin(angle),dz=-Math.cos(angle)
      const x=c.x+dx*radius,z=c.z+dz*radius
      if(!canStand(x,z,.26,g.structures,c.team)||Math.abs(heightAt(x,z)-c.y)>.75||
         rayCover({x:c.x,y:c.y+.45,z:c.z},{x:dx,y:0,z:dz},radius,g.structures)||
         points.some(a=>distance(a,{x,z})<.65)||
         g.creeps.some(a=>a.hp>0&&distance(a,{x,z})<(a.type==='siege'?.92:.58))||
         g.players.some(a=>a.hp>0&&distance(a,{x,z})<.68))continue
      points.push({x,z})
      if(points.length===2)return points
    }
  }
}

function join(g,e){
  const {team,_lane:lane,_wave:wave}=e
  const survivors=g.creeps.filter(c=>c.hp>0&&sameWave(c,{team,lane,wave})&&distance(c,e)<=rule.escort)
    .sort((a,b)=>distance(a,e)-distance(b,e))
  if(!survivors.length)return 'lost'
  if(!space(g,team,lane))return 'full'
  for(const c of survivors){
    const spots=arrivals(g,c)
    if(!spots)continue
    const racks=g.siegeLanes[1-team][lane].racks
    const hp=(c._veteran?VETERAN_RULES:CREEP_RULES).melee.hp+(racks.some(b=>b.barracks==='melee'&&b.hp<=0)?20:0)
    for(const [i,point] of spots.entries()){
      const unit=addLaneUnit(g,point,{team,lane,wave,index:'r'+i,type:'melee',hp,progress:c.progress,offset:i ? .95 : -.95})
      if(c._veteran)unit._veteran=true
      unit._waveCalled=true
      unit._waveCallId=e.id
    }
    return 'joined'
  }
  return 'blocked'
}

export function tickRally(g,e){
  if(e.ends>g.time)return
  const status=e.hp>0?join(g,e):'broken'
  // A beacon can outlive its caster or their ownership of this seat.
  const order=g.players.find(p=>p.id===e.owner)?._waveCall
  if(order?.id!==e.id)return
  order.status=status
  order.at=g.time
  delete order.until
  if(status==='joined')order.joined+=2
}
