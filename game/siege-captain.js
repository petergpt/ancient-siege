// A side with no human commander makes one decision per siege. Evaluate
// both sides before publishing, so neither sees a same-tick decision early.
import {assaultMatch} from './encounters.js'
import {nextSiege,declareSiege} from './siege-plan.js'

const lanes=['top','mid','bottom']
const front=(g,side,lane)=>g.siegeLanes[side][lane].towers.find(t=>t.hp>0)
const near=(p,t)=>t && p.hp>0 && Math.hypot(p.x-t.x,p.z-t.z)<34

export function captainChoice(g,team,next){
  const enemy=g._siegePlan?.orders[1-team]
  const allies=g.players.filter(p=>p.team===team)
  if(allies.some(p=>!p.bot) || !allies.some(p=>p.connected && p.hp>0) ||
      g._siegePlan?.orders[team]?.wave===next.wave)return null
  // Exploit an injured post or a friendly foothold. Keep engines on lanes
  // where a friendly post is exposed, badly hurt or facing a declared pair.
  // Rotate equal bids across waves and sides without spending combat RNG.
  const start=((g.options.seed??70142)>>>0)+team+next.wave/4
  const rows=lanes.map((_,i)=>lanes[(start+i)%lanes.length]).map(lane=>{
    const target=front(g,1-team,lane),home=front(g,team,lane)
    const force=allies.filter(p=>near(p,target)).length
    const weak=target?1-target.hp/target.maxHp:0
    const pressure=enemy?.wave===next.wave && enemy.lane===lane
    const risk=!home || home.shieldOpen || home.hp<home.maxHp*.45 || pressure
    const value=target?weak*3+Number(target.shieldOpen)+Math.min(2,force)*.55:0
    return {lane,target,risk,value,health:home?home.hp/home.maxHp:0}
  })
  const picks=rows.filter(r=>r.target).sort((a,b)=>b.value-a.value)
  const lead=picks[0]
  if(!lead)return null
  const donor=rows.filter(r=>r!==lead&&!r.risk).sort((a,b)=>a.value-b.value || b.health-a.health)[0]
  if(!donor || lead.value-donor.value<.35)return null
  return {lane:lead.lane,from:donor.lane}
}

export function commandBotSiege(g){
  if(!assaultMatch(g.options)||g.phase!=='live'||g.paused||g.result)return
  if(g.time<(g._captainNextAt??52))return
  const next=nextSiege(g.time)
  g._captainNextAt=next?next.at-38:Infinity
  if(!next || g.time<g._captainNextAt)return
  g._captainNextAt=next.at+1
  if(g.time>=next.closesAt)return
  const choices=[0,1].map(team=>captainChoice(g,team,next))
  choices.forEach((choice,team)=>{
    if(choice)declareSiege(g,team,next,choice.lane,choice.from)
  })
}
