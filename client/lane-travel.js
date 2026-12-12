// Explicit travel order. Choose points along the selected lane, then hand short
// legs to the same collision-aware planner used by right-click movement. Only
// axes go to the server. The player keeps independent control of the camera.
import {LANES,laneAt,canStand,FOUNTAINS} from '../game/map.js'
import {guardRoad,guardType} from '../game/home-guard.js'
import {projectLane,roadRoute} from '../game/bot-routes.js'
import {planCrossing} from '../game/local-walk.js'
import {createOverheadWalk} from './overhead-walk.js'
import {personalOrder,privateLane,escortStep,baseGoal} from './personal-lane.js'
import {activeOrder,orderLanes} from './lane-map.js'
import {joinedRally,rallyPoint,rallyUnits} from '../game/wave-rally.js'
import {activeCounterRoute,returnChoices,returnWindow,sameReturnRoute} from './return-destinations.js'
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const homeFirst=['mid','top','bottom']
const clearance=20.4
export function rallyTower(state,team,point){
  return state.structures?.find(t=>t.team!==team&&t.type==='tower'&&t.hp>0&&distance(point,t)<clearance)
}
export const atTowerEdge=(owner,tower)=>!!tower&&distance(owner,tower)<clearance+1.9
// Keep a little clearance beyond the ordinary 19.5 m danger stop. Test
// whole segments, since two safe endpoints can straddle a tower's range.
function safeRoad(state,team){
  const towers=state.structures.filter(b=>b.team!==team&&b.type==='tower'&&b.hp>0)
  return (a,b)=>{
    const dx=b.x-a.x,dz=b.z-a.z,d2=dx*dx+dz*dz||1
    for(const t of towers){
      const u=Math.max(0,Math.min(1,((t.x-a.x)*dx+(t.z-a.z)*dz)/d2))
      if((a.x+dx*u-t.x)**2+(a.z+dz*u-t.z)**2<clearance**2)return false
    }
    return true
  }
}
// The wave may already be inside the tower circle. Aim for the first
// boundary along our approach. If the bank there is blocked, try the
// lane on our side instead. Never steer across a circle to reach its rim.
function towerApproach(state,team,at,c,tower){
  const safe=safeRoad(state,team)
  if(!safe(at,at))return []
  const along=u=>({x:at.x+u*(c.x-at.x),z:at.z+u*(c.z-at.z)})
  let lo=0,hi=1
  for(let i=0;i<14;i++){
    const m=(lo+hi)/2
    if(safe(at,along(m)))lo=m
    else hi=m
  }
  const d=distance(at,c)
  if(lo*d<1.8)return []
  const path=LANES[c.lane],start=projectLane(path,at).progress,end=projectLane(path,tower).progress
  const goals=[along(lo-.5/d)]
  for(let back=0;back<=30;back+=2){
    const p=laneAt(path,end+Math.sign(start-end)*back)
    if(distance(p,tower)>clearance+.4&&safe(p,p)&&distance(p,c)<d-1){
      goals.push(p)
      break
    }
  }
  for(const goal of goals){
    const route=planCrossing(at,goal,state,team,safe)
    const legs=route.length?route:roadRoute(at,goal,state.structures,team,safe)
    if(legs.length&&distance(legs.at(-1),c)<d-1)return legs
  }
  return []
}
// Meet the column up the road when far away. A point between the two
// actors can land inside a building, especially at the first bend out of
// base. Fall back to the engine's actual walkable position. The seven
// metre handoff still applies on every frame, including the last leg.
function engineRoute(state,team,at,c,escort){
  const d=distance(at,c),safe=safeRoad(state,team),path=LANES[c.lane]
  const goals=[]
  if(!escort&&d>23&&path){
    const ahead=Math.min(62,d*.5)*(team?-1:1)
    goals.push(laneAt(path,projectLane(path,c).progress+ahead))
  }
  if(!escort)goals.push({x:c.x+5*(at.x-c.x)/d,z:c.z+5*(at.z-c.z)/d})
  goals.push(c)
  for(const target of goals){
    if(distance(at,target)<1.5||!safe(target,target))continue
    const route=planCrossing(at,target,state,team,safe)
    if(route.length)return route
    if(distance(at,target)<18&&safe(at,target)&&canStand(target.x,target.z,.4,state.structures,team))return [target]
  }
  return roadRoute(at,c,state.structures,team,safe)
}
// A squad push can end between reading its hint and pressing J, especially
// when the tower falls. Stay on the player's current road. Never issue a
// new team order, choose a different lane or keep walking without a press.
function fieldRoute(state,owner){
  if(!['ancient-assault','tower-race'].includes(state.variant))return null
  const nearest=orderLanes(state,homeFirst).map(lane=>({lane,...projectLane(LANES[lane],owner)}))
    .sort((a,b)=>a.distance-b.distance)[0]
  const {lane,progress}=nearest
  if(nearest.distance>5)return {kind:'road',personal:true,lane,progress}
  // A newly exposed home tower behind the player must not turn this
  // shortcut into a retreat. Only offer an objective ahead on this road.
  let tower
  for(const b of state.structures){
    if(b.team!==owner.team&&b.lane===lane&&b.type==='tower'&&b.hp>0&&b.tier<=3&&
       (!tower||b.tier<tower.tier))tower=b
  }
  const base=tower?null:baseGoal(state,owner.team,lane)
  const target=tower??base?.point
  if(!target)return null
  const road=LANES[lane],sign=owner.team?-1:1
  let goal=projectLane(road,target).progress-sign*pushMargin({base},false)
  // A bend can put the normal stop inside the tower circle. Pick a legal
  // endpoint on our side so the next J never offers that blocked leg again.
  for(let i=0;i<=16&&(goal-progress)*sign>=1.2;i++,goal-=sign){
    if(!rallyTower(state,owner.team,laneAt(road,goal)))
      return {kind:'push',lane,x:target.x,z:target.z,personal:true,continueLane:true,goal,tower,base}
  }
  return null
}
const pushMargin=(call,rotate)=>call.base&&call.base.kind!=='inner'?12:rotate?24:21
function roadEntry(state,owner,at,call){
  const road=LANES[call.lane],safe=safeRoad(state,owner.team)
  if(!safe(at,at))return []
  for(const delta of [0,-9,9,-18,18,-30,30]){
    const point=laneAt(road,call.progress+delta*(owner.team?-1:1))
    if(!safe(point,point))continue
    const path=planCrossing(at,point,state,owner.team,safe)
    if(path.length)return path
    const detour=roadRoute(at,point,state.structures,owner.team,safe)
    if(detour.length)return detour
  }
  return []
}
export function laneOrder(state,owner) {
  const lanes=orderLanes(state,homeFirst)
  const counter=activeCounterRoute(state,owner)
  if(counter)return {...counter,personal:true,counter:true}
  const call=state?.squadCall && owner ? activeOrder(state,owner.team) : state?.squadOrder
  if(call?.rally)return joinedRally(state,owner)
  if(call?.until>state.time)return (call.kind==='push'||call.kind==='defend') &&
    lanes.includes(call.lane) && Number.isFinite(call.x)&&Number.isFinite(call.z) ? call : null
  // A squad order expires when its caller dies. At home offer an independent
  // route using only public tower state. It never creates a call or moves bots.
  if(!owner || !['practice','private','unranked'].includes(state?.mode) ||
      state.phase!=='live'||state.paused||state.result||state.lesson||state.range||
      owner.id!==state.observerId||owner.hp<=0||owner.connected===false||owner.bot||
      !FOUNTAINS[owner.team]||!state.structures?.length)return null
  const home=distance(owner,FOUNTAINS[owner.team])
  if(!(home<45))return fieldRoute(state,owner)
  let lane='mid'
  if(home>19){
    let gap=8
    lane=null
    for(const name of lanes){
      const d=projectLane(LANES[name],owner).distance
      if(d<gap){lane=name;gap=d}
    }
    if(!lane)return fieldRoute(state,owner)
  }
  let threat,front
  for(const b of state.structures){
    if(!(b.hp>0)||!lanes.includes(b.lane)||b.type!=='tower'||b.tier>3)continue
    if(b.team===owner.team){
      if(b.shieldOpen&&(home<=19||b.lane===lane)&&(!threat||b.tier>threat.tier||
          b.tier===threat.tier&&b.hp/b.maxHp<threat.hp/threat.maxHp))threat=b
    }else if(b.lane===lane&&(!front||b.tier<front.tier))front=b
  }
  if(threat)return {kind:'defend',lane:threat.lane,x:threat.x,z:threat.z,personal:true}
  const base=!front&&baseGoal(state,owner.team,lane)
  const goal=front??base?.point??LANES[lane].at(owner.team?0:-1)
  return {kind:'push',lane,x:goal.x,z:goal.z,personal:true,...(base?{base}:{})}
}
function homeTarget(state,team,home){
  const p=home.target==='ancient'?state.sockets?.[team]:state.structures?.find(s=>s.id===home.id)
  if(p?.id===home.id&&p.team===team&&guardType(p)===home.target&&(p.ancientHp??p.hp)>0)return p
}
export function createLaneTravel(){
  const walk=createOverheadWalk(),pin=privateLane()
  // A new agreement takes priority over a saved lane. Explicitly pinning
  // another route during that agreement still has to run the chosen lane.
  let override
  function choosePin(state,owner,lane){
    if(!pin.choose(state,owner,lane))return false
    override=lane?joinedRally(state,owner)?.call:null
    return true
  }
  function defaultRally(state,owner){
    const call=joinedRally(state,owner)
    return call&&(!pin.read(state,owner)||override!==call.call)?call:null
  }
  function choice(state,owner){
    return defaultRally(state,owner)||personalOrder(state,owner,pin.read(state,owner))||laneOrder(state,owner)
  }
  let plan,preference=null,notice=null,met=null
  // Meeting a wave hands control back. Only another deliberate press for
  // the same call, seat and life can start the continuous escort.
  function canEscort(state,owner){
    const call=joinedRally(state,owner)
    return !!(met&&call&&met.call===call.call&&met.match===state.matchId&&
      met.owner===owner.id&&met.team===owner.team&&met.life===owner.deaths)
  }
  let queued=false
  function prepareReturn(choice){preference=choice;queued=false}
  function toggleReturnRun(){queued=!!preference&&!queued}
  function clearReturnRun(){queued=false}
  // Only the live transition may consume this one-life opt-in. start()
  // rechecks that the exact destination survived before planning a leg.
  function takeReturnRun(state,owner){
    const run=queued
    queued=false
    return !!(run&&owner?.hp>0&&preference&&preference.life===returnWindow(state,owner))
  }
  function cancel(reason,time){
    if(reason&&plan)notice={reason,...(plan.bell?{bell:plan.bell}:{}),lane:plan.lane,owner:plan.owner,team:plan.team,
      match:plan.match,life:plan.life,time}
    plan=null;walk.cancel();return null
  }
  // A manual solo pause freezes the clock and the objective together.
  // Keep the actual order so resuming a Top run can't select a new Mid call.
  // The moving leg, clicks and activation inputs are never replayed.
  function park(state,owner) {
    if(!plan || plan.resumeBefore || state.mode!=='practice' || !state.isHost ||
        state.phase!=='live' || state.paused || state.result || owner?.hp<=0 ||
        owner?.id!==plan.owner || state.observerId!==plan.owner || state.matchId!==plan.match)return null
    let saved=plan
    const at=state.time
    cancel()
    return {lane:saved.lane,restore(next,player){
      const order=saved
      saved=null
      if(!order || plan || !player || next.mode!=='practice' || !next.isHost ||
          next.time<at || next.time-at>1 || next.paused || next.result)return false
      plan=order
      plan.at=next.time
      plan.point={x:player.x,z:player.z}
      // Normal steering checks ownership, destination, death, line of travel
      // and newly visible danger before producing even one movement tick.
      return !!steer(next,player,player)
    }}
  }
  function walkStep(state,owner,at){
    const move=walk.steer(state,owner,at)
    // The local planner can bend around cover or replan a blocked corner.
    // Check its actual segments before using any movement toward the Bell.
    if(move&&(plan.bell||plan.engine||plan.rallyCall||plan.road||plan.continueLane)){
      const safe=safeRoad(state,owner.team)
      let from=at
      for(const point of walk.route){
        if(!safe(from,point))return cancel(plan.rallyCall||plan.continueLane?'towerEdge':'danger',state.time)
        from=point
      }
    }
    if(move&&plan.pace){
      const speed=Math.min(1,Math.max(.18,(plan.gap-3)/2.5))
      return {mx:move.mx*speed,mz:move.mz*speed}
    }
    return plan?.escort?escortStep(state,owner,at,plan.lane,move):move
  }
  function next(state,owner,at){
    const path=LANES[plan.lane]
    // The public road graph handles the full rotation. Feed its next bend
    // to the ordinary short-range planner so newly visible camp bodies,
    // buildings and tight corners still get a legal capsule path.
    if(plan.crossing){
      while(plan.crossing.length&&distance(at,plan.crossing[0])<1.4)plan.crossing.shift()
      if(plan.crossing.length){
        const leg=plan.crossing[0],d=distance(at,leg),t=Math.min(1,18/d)
        return walk.order(state,owner,{x:at.x+t*(leg.x-at.x),z:at.z+t*(leg.z-at.z)},at)
      }
      if(plan.home)return false
      plan.crossing=null
    }
    if(plan.bell||plan.engine||plan.rallyCall||plan.road)return false
    const {progress,distance:gap}=projectLane(path,at)
    const remaining=plan.goal-progress
    if(Math.abs(remaining)<1.2&&gap<4)return false
    // Rejoin from the side before following a bend. Avoid planning across a
    // whole forest or targeting the middle of a standing tower.
    const step=Math.min(gap>11?3:14,Math.abs(remaining))*Math.sign(remaining)
    for(const offset of [0,-2.15,2.15,-3.8,3.8]){
      const point=laneAt(path,progress+step,offset)
      if(!canStand(point.x,point.z,.52,state.structures,owner.team)||distance(at,point)<.7)continue
      if(walk.order(state,owner,point,at)&&distance(walk.destination,at)>.6)return true
    }
    return false
  }
  // A personal detour never issues a squad call. Follow the road graph only
  // as far as the circle. Stop on danger using the same checks as a lane run.
  function toBell(state,owner,at,opens){
    cancel();notice=null;prepareReturn(null)
    const b=state?.riverBell
    if(!b||b.opens!==opens||b.winner>=0||state.time>=b.closes||!at||!owner||
       owner.id!==state.observerId||owner.hp<=0||state.paused||state.phase!=='live'||distance(at,b)<=4)return false
    const safe=safeRoad(state,owner.team)
    // A road-only detour can take longer than the entire capture window.
    // Try the same screened crossing used for the return trip first.
    let crossing=distance(at,b)>18?planCrossing(at,b,state,owner.team,safe):[]
    if(!crossing.length)crossing=roadRoute(at,b,state.structures,owner.team,safe)
    // Some riverbank pockets have no clear connection to a road node.
    // Within one ordinary leg, try the same collision-aware walk as a click.
    if(!crossing.length){
      if(distance(at,b)>18)return false
      crossing.push(b)
    }
    plan={lane:b.lane,bell:opens,report:true,crossing,life:owner.deaths,owner:owner.id,team:owner.team,
      match:state.matchId,hurt:owner.lastDamaged,started:state.time,point:{x:at.x,z:at.z},at:state.time}
    if(next(state,owner,at)&&steer(state,owner,at))return true
    cancel();return false
  }
  // A personal rendezvous, scoped to one friendly engine. Replan as
  // it moves and hand back within call range. Never replace the lane pin.
  function meetEngine(state,owner,at,id){
    cancel();notice=null;prepareReturn(null)
    if(!at||!owner||state?.variant!=='ancient-assault'||owner.id!==state.observerId||
       owner.hp<=0||owner.connected===false||state.paused||state.phase!=='live')return false
    const c=state.creeps.find(c=>c.id===id&&c.bellEngine&&c.hp>0&&c.team===owner.team)
    if(!c)return false
    plan={engine:id,lane:c.lane,life:owner.deaths,owner:owner.id,team:owner.team,match:state.matchId,
      hurt:owner.lastDamaged,started:state.time,point:{x:at.x,z:at.z},at:state.time}
    return !!steer(state,owner,at)
  }
  function start(state,owner,at=owner){
    cancel();notice=null
    const selected=activeCounterRoute(state,owner)?null:preference
    prepareReturn(null)
    let call,route
    if(selected){
      if(selected.life!==returnWindow(state,owner))return false
      route=returnChoices(state,owner,selected).find(c=>c?.kind===selected.kind&&c.lane===selected.lane)
      if(!sameReturnRoute(route,selected))return false
      const target=(route.kind==='wave'?state.creeps:state.structures).find(p=>p.id===route.id)
      if(!target)return false
      call={kind:route.kind,lane:route.lane,x:target.x,z:target.z}
    }else call=choice(state,owner)
    if(!call||!at||!owner||owner.hp<=0||owner.id!==state.observerId||state.paused||state.phase!=='live')return false
    if(call.kind==='road'){
      const crossing=roadEntry(state,owner,at,call)
      if(!crossing.length)return false
      plan={road:true,crossing,lane:call.lane,life:owner.deaths,owner:owner.id,team:owner.team,match:state.matchId,
        hurt:owner.lastDamaged,started:state.time,point:{x:at.x,z:at.z},at:state.time}
      return !!steer(state,owner,at)
    }
    if(call.rally){
      plan={rallyCall:call.call,pace:canEscort(state,owner),lane:call.lane,life:owner.deaths,owner:owner.id,team:owner.team,match:state.matchId,
        hurt:owner.lastDamaged,started:state.time,point:{x:at.x,z:at.z},at:state.time}
      return !!steer(state,owner,at)
    }
    const path=LANES[call.lane],target=projectLane(path,call).progress
    const here=projectLane(path,at)
    // A projection onto a distant road can already be beyond the objective.
    // Preserve the normal lane opening at home and rotate from the field.
    const rotate=!route&&here.distance>8&&distance(at,FOUNTAINS[owner.team])>19
    // After the lane towers fall, the route should reach the escort
    // boundary. The ordinary danger check still stops at any live tower.
    const standOff=pushMargin(call,rotate)
    const goal=call.continueLane?call.goal:target+(owner.team?1:-1)*(call.kind==='push'?standOff:call.kind==='wave'?4:5)
    if(!rotate&&call.kind==='push'&&(goal-here.progress)*(owner.team?-1:1)<1)return false
    const post=!route&&state.structures?.find(s=>s.type==='tower'&&s.hp>0&&distance(s,call)<.15)
    plan={lane:call.lane,goal,route,escort:call.kind==='push',continueLane:call.continueLane,counterWave:call.counter?call.wave:call.siegeWave,post:post?.id,report:!!(route||rotate||call.counter),
      life:owner.deaths,owner:owner.id,team:owner.team,match:state.matchId,
      hurt:owner.lastDamaged,started:state.time,point:{x:at.x,z:at.z},at:state.time}
    if(call.kind==='defend'&&call.home){
      // The last two towers and the Ancient are shared across lanes. A
      // projection onto the lane can send a volunteer well past the post.
      const point=homeTarget(state,owner.team,call.home)
      const path=point&&guardRoad(state.structures,owner.team,call.lane,point,at,0,safeRoad(state,owner.team))
      if(!path){cancel();return false}
      Object.assign(plan,{home:call.home,serial:call.call,until:call.until,post:null,report:true,crossing:path.route,slot:path.goal})
    }else if(rotate){
      const point=laneAt(path,goal)
      plan.crossing=roadRoute(at,point,state.structures,owner.team,safeRoad(state,owner.team))
      if(!plan.crossing.length){cancel();return false}
    }
    if(next(state,owner,at))return true
    cancel();return false
  }
  // Never refresh this deadline from queued receipts. On recovery discard the
  // old walking leg, recheck the same order and replan from the actual position.
  function hold(received,now){
    if(!plan||!Number.isFinite(received)||now<received)return false
    plan.resumeBefore??=received+3000
    return !expireHold(now)
  }
  function expireHold(now){
    if(!plan?.resumeBefore||now<plan.resumeBefore)return false
    cancel()
    return true
  }
  function recover(now,state,owner){
    if(!plan?.resumeBefore||expireHold(now))return false
    delete plan.resumeBefore
    walk.cancel()
    plan.at=state.time
    if(owner)plan.point={x:owner.x,z:owner.z}
    return !!steer(state,owner,owner)
  }
  function steer(state,owner,at=owner){
    if(!plan||plan.resumeBefore)return null
    if(!at||!owner||owner.id!==plan.owner||state.observerId!==owner.id||state.matchId!==plan.match||
      owner.team!==plan.team||owner.deaths!==plan.life||owner.hp<=0||owner.connected===false||
      owner.flashUntil>state.time||state.phase!=='live'||state.paused||state.result||state.time<plan.started)return cancel()
    if(plan.bell){
      const b=state.riverBell
      if(!b||b.opens!==plan.bell||b.winner>=0||state.time>=b.closes||distance(at,b)<=3.8)return cancel()
    }
    if(plan.home){
      const call=laneOrder(state,owner)
      if(call?.home?.id!==plan.home.id||call.lane!==plan.lane||call.call!==plan.serial||call.until!==plan.until||
          !homeTarget(state,owner.team,plan.home))return cancel()
    }
    const launch=state.siegePlan?.launched?.[1-owner.team]
    if(plan.counterWave && launch?.wave===plan.counterWave && !launch.applied)return cancel()
    if(owner.lastDamaged!==plan.hurt||
      state.players.some(p=>p.team!==owner.team&&p.hp>0&&distance(p,at)<25)||
      state.creeps.some(c=>c.team!==owner.team&&c.hp>0&&distance(c,at)<15)||
      state.structures.some(s=>s.team!==owner.team&&s.type==='tower'&&s.hp>0&&distance(s,at)<19.5))
      return cancel('danger',state.time)
    if(plan.road&&projectLane(LANES[plan.lane],at).distance<3.5)return cancel('road',state.time)
    if(plan.engine||plan.rallyCall){
      const call=plan.rallyCall&&joinedRally(state,owner)
      if(plan.rallyCall&&call?.call!==plan.rallyCall)return cancel('rallyEnded',state.time)
      const c=plan.engine?state.creeps.find(c=>c.id===plan.engine&&c.bellEngine&&c.team===owner.team&&c.hp>0):
        rallyPoint(rallyUnits(state,owner.team,call))
      if(!c)return cancel(plan.engine?'engineLost':'wave',state.time)
      const gap=distance(at,c),tower=plan.rallyCall&&rallyTower(state,owner.team,c)
      if(plan.engine&&gap<=7)return cancel('alongside',state.time)
      if(plan.rallyCall&&gap<=6&&!plan.pace){
        met={call:call.call,match:state.matchId,owner:owner.id,team:owner.team,life:owner.deaths}
        return cancel('joined',state.time)
      }
      if(atTowerEdge(at,tower))return cancel('towerEdge',state.time)
      plan.gap=gap
      if(plan.pace&&gap<3.8){
        // A stationary ally can remain still. Keep the explicit order
        // cancellable and recheck the call and all danger stops every tick.
        walk.cancel();plan.at=state.time
        return {mx:0,mz:0}
      }
      if(!plan.aim||plan.edge!==tower?.id||distance(c,plan.aim)>Math.max(plan.pace?2:5,gap*.2)||!walk.destination||distance(at,plan.crossing.at(-1))<1.5){
        const route=tower?towerApproach(state,owner.team,at,c,tower):engineRoute(state,owner.team,at,c,plan.pace)
        if(!route.length)return cancel(tower?'towerEdge':'stalled',state.time)
        plan.edge=tower?.id;plan.aim={x:c.x,z:c.z};plan.crossing=route;walk.cancel()
      }
    }
    const post=plan.post??(plan.route?.kind==='post'?plan.route.id:null)
    if(post&&!state.structures.some(t=>t.id===post&&t.hp>0))return cancel('tower',state.time)
    if(plan.route?.kind==='wave'&&plan.sampleAt!==state.tick){
      // Track only the friendly group that was visible when J was pressed.
      // Do not keep marching to an empty lane after the escort dies.
      const group=state.creeps.filter(c=>c.hp>0&&c.team===owner.team&&plan.route.group.includes(c.id))
      if(!group.length)return cancel('wave',state.time)
      const nearest=group.reduce((a,b)=>distance(at,a)<distance(at,b)?a:b)
      plan.wave={x:nearest.x,z:nearest.z}
      if(distance(at,nearest)<=6)return cancel('joined',state.time)
      const sign=owner.team?-1:1,road=LANES[plan.lane]
      const ahead=Math.max(...group.map(c=>sign*projectLane(road,c).progress))
      plan.goal=(ahead-4)*sign
      plan.sampleAt=state.tick
    }
    if(distance(plan.point,at)>1.3){plan.point={x:at.x,z:at.z};plan.at=state.time}
    if(state.time-plan.at>2||(!plan.pace&&state.time-plan.started>75))return cancel(plan.edge?'towerEdge':'stalled',state.time)
    if(walk.destination && distance(at,walk.destination)>.85){
      const movement=walkStep(state,owner,at)
      if(movement||!plan)return movement
    }
    // The surveyed wave road and the walking lane diverge around some bends.
    // Close the final gap using the same collision-aware ground planner.
    if(plan.wave&&Math.abs(plan.goal-projectLane(LANES[plan.lane],at).progress)<5){
      if(!walk.order(state,owner,plan.wave,at))return cancel('stalled',state.time)
    }else if(!next(state,owner,at)){
      if(plan.bell||plan.engine||plan.rallyCall||plan.road)return cancel(plan.edge?'towerEdge':'stalled',state.time)
      if(plan.home)return cancel(distance(at,plan.slot)<1.5?'arrived':'stalled',state.time)
      if(plan.wave)return cancel('stalled',state.time)
      const here=projectLane(LANES[plan.lane],at)
      const arrived=Math.abs(plan.goal-here.progress)<1.2&&here.distance<4
      return cancel(arrived?'arrived':'stalled',state.time)
    }
    return walkStep(state,owner,at)
  }
  return {choice,pin:choosePin,pinned:pin.read,get rally(){return plan?.rallyCall},start,toBell,meetEngine,cancel,steer,park,hold,expireHold,recover,prepareReturn,get engine(){return plan?.engine},get bell(){return plan?.bell},get preference(){return preference},get notice(){return notice},
    defaultRally,canEscort,get escorting(){return !!plan?.pace},toggleReturnRun,clearReturnRun,takeReturnRun,get returnRun(){return queued},
    get road(){return plan?.road},get lane(){return plan?.lane},get route(){return walk.route}}
}
