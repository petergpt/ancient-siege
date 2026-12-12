import {guardInfo} from './home-guard.js'
import {assaultMatch} from './encounters.js'

export function canceledCounter(g,team,wave){
  const launch=g._siegePlan?.launched[1-team]
  return !!wave && launch?.wave===wave && !launch.applied
}

// Keep a personal destination even when the last volunteer falls. It belongs
// to the caller's current life and gives no other player a movement command.
export function startCounter(g,p,event,kind,point){
  const {lane,siegeWave:wave,orderUntil:until}=event
  p._counterRoute={kind,lane,point,life:p.deaths,until,wave}
  // Only the most recent reply for this siege is measured. A socket is not
  // a lane post and has different health rules, so omit its post report.
  delete p._counterWatch
  if(!['tower','barracks'].includes(point.type))return
  p._counterWatch={wave,kind,lane,point,at:g.time,end:until+25,peak:0}
  countNearby(g,p)
}
function countNearby(g,p){
  const w=p._counterWatch
  if(!w || w.point.hp<=0)return
  let n=0
  for(const ally of g.players)
    if(ally.team===p.team && ally.hp>0 && ally.connected!==false && Math.hypot(ally.x-w.point.x,ally.z-w.point.z)<=20)n++
  w.peak=Math.max(w.peak,n)
}
export function trackCounters(g){
  for(const p of g.players){
    const w=p._counterWatch
    if(!w)continue
    if(g.tick%16===0)countNearby(g,p)
    if(!g.result && g.time<w.end)continue
    const {wave,kind,lane,point,at,peak}=w
    const applied=g._siegePlan.launched[1-p.team]
    if(applied?.wave===wave && applied.applied){
      p._counterReports=[...(p._counterReports??[]),{wave,kind,lane,at,peak,
        post:point.type,tier:point.tier,hp:Math.max(0,Math.ceil(point.hp))}]
    }
    delete p._counterWatch
  }
}
export function counterView(g,p){
  if(!assaultMatch(g.options))return {}
  const r=p._counterRoute
  const active=r && !p.bot && p.connected && p.hp>0 && p.deaths===r.life && !g.paused &&
    g.phase==='live' && r.until>g.time && !(r.point.hp<=0) && !(r.point.ancientHp<=0) && !canceledCounter(g,p.team,r.wave)
  return {counterRoute:active?{...guardInfo(r.kind,r.point),wave:r.wave,kind:r.kind,lane:r.lane,x:r.point.x,z:r.point.z,until:r.until}:null,
    counterReports:p._counterReports??null}
}
