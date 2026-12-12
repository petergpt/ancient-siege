import {FOUNTAIN_RUN,runSeconds} from '../game/fountain-run.js'
import {FOUNTAINS,LANES} from '../game/map.js'
import {projectLane} from '../game/bot-routes.js'
import {joinedRally,rallyNumber,rallyUnits} from '../game/wave-rally.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const position=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z)
const lanes=['top','mid','bottom']
const home=(state,me,lane=me.reinforcement?.destination)=>{
  const pad=state.structures.find(b=>b.team===me.team&&b.type==='tower'&&b.lane===lane&&b.tier===2)
  if(!pad)return FOUNTAINS[me.team]
  // The authority can still choose a lateral pad slot or fall back to home.
  // Estimate from the centre of the indicated pad until the arrival receipt.
  const f=FOUNTAINS[me.team],d=distance(f,pad)
  return {x:pad.x+(f.x-pad.x)*3.6/d,z:pad.z+(f.z-pad.z)*3.6/d}
}

// The card compares both starts against the same point, even if another
// wave would become the nearest after a forward arrival. The estimate
// includes the free fountain sprint. Tower safety can still change.
export function returnPadOffer(state,me,plan,route){
  const life=returnWindow(state,me)
  if(!life||state.paused||me.hp>0||!plan?.fountain)return null
  const from=me.reinforcement.destination
  if(lanes.includes(from))return {life,from,lane:'fountain'}
  const lane=route?.lane
  if(from!=='fountain'||route?.life!==life||me.reinforcement.status!=='selected'||
     !plan.forwardOpen||!plan.lanes.includes(lane)||!lanes.includes(lane))return null
  const wave=route.kind==='wave'
  const target=(wave?state.creeps:state.structures).find(r=>
    r.id===route.id&&r.team===me.team&&r.lane===lane&&r.hp>0&&position(r))
  if(!target)return null
  const road=LANES[lane],sign=me.team?-1:1
  const at=projectLane(road,target).progress
  function seconds(origin,boost){
    const start=projectLane(road,origin)
    const ahead=sign*(at-start.progress)-(wave?4:5)
    if(ahead<=2)return null
    return runSeconds(ahead+start.distance,boost)
  }
  const forward=seconds(home(state,me,lane),0)
  const base=seconds(FOUNTAINS[me.team],FOUNTAIN_RUN.seconds)
  if(!forward||!base||base<=forward)return null
  return {life,from,lane,saved:base-forward}
}

// A confirmed personal response was made after the death card selection.
// It owns the next J press even if the HUD has not painted this packet yet.
export function activeCounterRoute(state,me){
  const route=state?.counterRoute
  return route&&route.until>state.time&&state.phase==='live'&&!state.paused&&!state.result&&me?.hp>0&&
    me.id===state.observerId&&me.connected!==false&&['push','defend'].includes(route.kind)&&lanes.includes(route.lane)&&
    position(route)?route:null
}

export function returnWindow(state,me){
  if(activeCounterRoute(state,me))return null
  if(!state?.matchId||state.variant!=='ancient-assault'||!['practice','private','unranked'].includes(state.mode)||
      state.phase!=='live'||state.result||state.delayed||state.lesson||state.range||
      !me||me.bot||me.connected===false||!(me.deaths>0)||me.reforming||me.reviveAt>state.time||
      ![0,1].includes(me.team)||!state.players?.includes(me))return null
  const receipt=me.reinforcement
  if(!receipt||!Number.isFinite(receipt.respawnAt)||!(receipt.respawnAt>0))return null
  if(me.hp>0){
    if(!position(me)||state.observerId!==me.id||!['arrived','fallback'].includes(receipt.status)||
       state.time<receipt.respawnAt||state.time-receipt.respawnAt>12||
       distance(me,home(state,me))>8||me.lastDamaged>=receipt.respawnAt)return null
  }else if(!['selected','warned','unavailable','late'].includes(receipt.status)||
    me.respawnAt!==receipt.respawnAt||me.respawnAt<=state.time||
    !(state.observerId===me.id||state.players.some(p=>p.id===state.observerId&&p.team===me.team&&p.hp>0)))return null
  return [state.matchId,me.id,me.team,me.deaths,receipt.respawnAt].join('/')
}

export function sprintTime(state,me){
  if(me.hp<=0)return me.reinforcement?.destination==='fountain'?FOUNTAIN_RUN.seconds:0
  const run=me.fountainRun
  if(run?.readyUntil>state.time)return FOUNTAIN_RUN.seconds
  return run?.until>state.time?run.until-state.time:0
}

// Losing a front unit is fine while some of its group remains. Replacing
// the group or the tower, even on the same road, needs a fresh decision.
export function sameReturnRoute(a,b){
  return !!a&&!!b&&a.life===b.life&&a.kind===b.kind&&a.lane===b.lane&&
    (a.kind==='post'?a.id===b.id:a.group.some(id=>b.group.includes(id)))
}

export function returnChoices(state,me,selected,previous=[]){
  return returnBoard(state,me,selected,previous).choices
}

export function returnBoard(state,me,selected,previous=[]){
  const life=returnWindow(state,me)
  if(!life||state.paused||me.flashUntil>state.time)return {choices:[],options:[]}
  const pinned=selected?.life===life?selected:null
  const last=kind=>pinned?.kind===kind?pinned:previous.find(r=>r?.life===life&&r.kind===kind)
  const rally=joinedRally(state,me)
  const marked=new Set(rally?rallyUnits(state,me.team,rally).map(c=>c.id):[])
  const wait=me.hp>0?0:me.respawnAt-state.time
  const start=me.hp>0?me:home(state,me)
  const boost=sprintTime(state,me)
  const origin=FOUNTAINS[me.team]
  const frontPad=distance(start,origin)>19?me.reinforcement.destination:null
  const allies=state.players.filter(p=>p.team===me.team&&p.id!==me.id&&p.hp>0&&p.connected!==false)
  const reports=(state.waveFronts??[]).filter(r=>r.team===1-me.team&&r.at<=state.time&&r.ends>state.time&&position(r))
  const partner=point=>allies.filter(a=>distance(a,point)<16).sort((a,b)=>distance(a,point)-distance(b,point))[0]?.name
  const rows=[]
  for(const lane of lanes){
    if(frontPad&&lane!==frontPad)continue
    const road=LANES[lane],from=projectLane(road,start),sign=me.team?-1:1
    const travelTime=(point,behind)=>{
      const remaining=(projectLane(road,point).progress-from.progress)*sign-behind
      return remaining>2?runSeconds(remaining+from.distance,boost):null
    }
    const report=reports.find(r=>r.lane===lane)
    const structures=state.structures.filter(s=>s.team===me.team&&s.lane===lane&&s.type==='tower'&&s.tier<=3&&s.hp>0)
    const tower=structures.sort((a,b)=>Number(b.shieldOpen)-Number(a.shieldOpen)||a.tier-b.tier)[0]
    const towerSeconds=tower&&travelTime(tower,5)
    if(towerSeconds){
      const exposed=!!tower.shieldOpen,danger=exposed||!!report&&distance(report,tower)<=24
      rows.push({life,kind:'post',lane,id:tower.id,tier:tower.tier,seconds:towerSeconds,exposed,danger,
        ally:partner(tower),health:tower.hp/tower.maxHp})
    }
    // Meet the nearest group ahead. The leading wave can be wiped out while
    // the player runs past a fresh escort on the same road.
    const ranks=state.creeps.filter(c=>c.team===me.team&&c.lane===lane&&c.hp>0&&position(c))
      .map(unit=>({unit,ahead:sign*(projectLane(road,unit).progress-from.progress)}))
      .filter(c=>c.ahead>6).sort((a,b)=>a.ahead-b.ahead)
    if(ranks.length){
      const old=last('wave')
      const held=old?.lane===lane?ranks.filter(c=>old.group.includes(c.unit.id)):[]
      const squad=ranks.filter(c=>marked.has(c.unit.id))
      // Keep the old key stable, but let the player choose a fresh wave
      // on the very same lane while the original is far up the road.
      const seen=new Set()
      const groups=[held,squad]
      for(const rank of ranks){
        if(groups.some(group=>group.includes(rank)))continue
        const horn=rallyNumber(rank.unit)
        groups.push(ranks.filter(c=>(!Number.isFinite(horn)||rallyNumber(c.unit)===horn)&&
          distance(c.unit,rank.unit)<12&&!groups.some(group=>group.includes(c))))
      }
      for(const group of groups){
        if(!group.length||group.some(c=>seen.has(c.unit.id)))continue
        for(const c of group)seen.add(c.unit.id)
        const {unit:wave,ahead}=group.at(-1)
        const enemyTower=state.structures.some(b=>b.team!==me.team&&b.type==='tower'&&b.hp>0&&distance(b,wave)<20)
        const danger=enemyTower||!!report&&distance(report,wave)<20
        // Only public lane geometry and movement speeds inform the estimate.
        // Show the run to the current position and an upper estimate if the
        // wave keeps marching at 2.8 m/s until the opponent's tower approach.
        const gap=ahead-4+from.distance,seconds=runSeconds(gap,boost)
        const towers=state.structures.filter(b=>b.team!==me.team&&b.type==='tower'&&b.hp>0&&b.lane===lane)
        const limit=Math.min(...towers.map(t=>travelTime(t,20)??Infinity))
        const moving=danger?seconds:Math.max(seconds,Math.min(limit,runSeconds(gap+wait*2.8,boost,2.8)))
        rows.push({life,kind:'wave',lane,id:wave.id,seconds,moving,ally:partner(wave),enemyTower,danger,
          rally:group.some(c=>marked.has(c.unit.id)),
          siege:group.some(c=>c.unit.type==='siege'),group:group.map(c=>c.unit.id)})
      }
    }
  }
  const posts=rows.filter(r=>r.kind==='post')
  const waves=rows.filter(r=>r.kind==='wave')
  // Rank when a slot first opens. Keep its identity until it disappears
  // or the player deliberately browses other routes. Danger still updates.
  const choose=(kind,candidates)=>candidates.find(r=>sameReturnRoute(last(kind),r))??candidates[0]
  const post=choose('post',posts.sort((a,b)=>Number(b.exposed)-Number(a.exposed)||Number(b.danger)-Number(a.danger)||
    Number(!!b.ally)-Number(!!a.ally)||a.health-b.health||a.seconds-b.seconds))
  const wave=choose('wave',waves.sort((a,b)=>Number(b.rally)-Number(a.rally)||Number(a.danger)-Number(b.danger)||
    Number(b.siege)-Number(a.siege)||Number(!!b.ally)-Number(!!a.ally)||a.moving-b.moving))
  const faster=waves.filter(r=>!r.danger&&r.moving+3<=wave?.seconds).sort((a,b)=>a.moving-b.moving)[0]
  return {choices:[wave,post],options:[waves,posts],rally,faster}
}
