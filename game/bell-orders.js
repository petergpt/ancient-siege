// The bank stays fixed. Its prize can change roads once, publicly, before
// the next horn. Nothing here changes the number or timing of reinforcements.
import {assaultMatch} from './encounters.js'
import {laneCap} from './lane-units.js'

export const bellRoads=['top','mid','bottom']
export const prizeLane=b=>b.destination??b.lane
export function readBellOrder(value){
  return Number.isSafeInteger(value?.opens)&&value.opens>0&&bellRoads.includes(value.lane)
    ?{opens:value.opens,lane:value.lane}:null
}
export function canDirectBell(g,p){
  const b=g.riverBell
  return !!(b&&p&&p.connected!==false&&p.hp>0&&g.phase==='live'&&!g.paused&&!g.result&&
    b.winner>=0&&b.winner===p.team&&!b.destination&&g.time>=b.wonAt&&g.time<b.launch&&b.launched===undefined)
}
export function directBell(g,p,order){
  const b=g.riverBell
  if(!assaultMatch(g.options)||!canDirectBell(g,p)||!readBellOrder(order)||order.opens!==b.opens)return false
  b.destination=order.lane
  b.orderedAt=g.time
  const report=g._bellHistory?.find(r=>r.opens===b.opens)
  if(report){report.bank=b.lane;report.lane=order.lane}
  return true
}

// Facts available to either a teammate or an all-bot captain. Capacity is
// a warning based on the current wave. The actual check happens at launch.
export function bellRoad(g,team,lane){
  const posts=g.structures.filter(t=>t.hp>0&&t.lane===lane)
  const front=posts.filter(t=>t.team!==team&&t.type==='tower'&&t.tier<4).sort((a,b)=>a.tier-b.tier)[0]
    ??posts.find(t=>t.team!==team&&t.type==='barracks')
  const exposed=posts.some(t=>t.team===team&&t.type==='tower'&&t.tier<4&&t.shieldOpen)
  const full=g.creeps.filter(c=>c.hp>0&&c.team===team&&c.lane===lane).length+5>laneCap
  return {lane,front,exposed,full}
}

export function directBotBell(g){
  const b=g.riverBell
  if(!b||b.winner<0||b.destination||g.time<Math.max(b.wonAt+1,b.launch-9)||g.time>=b.launch||
    g._bellConsidered===b.opens)return
  g._bellConsidered=b.opens
  const team=g.players.filter(p=>p.team===b.winner)
  const captain=team.find(p=>p.connected&&p.hp>0)
  if(!captain||team.some(p=>!p.bot))return
  const score=lane=>{
    const {front,exposed,full}=bellRoad(g,b.winner,lane)
    if(full)return -10
    const escort=front&&team.some(p=>p.hp>0&&p.connected&&Math.hypot(p.x-front.x,p.z-front.z)<36)
    return (exposed?1.3:0)+(escort ? .75:0)+(front?1-front.hp/front.maxHp:1)+
      (front?.type==='barracks' ? .6:0)+(lane===b.lane ? .45:0)
  }
  const best=bellRoads.map(lane=>({lane,score:score(lane)})).sort((a,b)=>b.score-a.score)[0]
  if(best.lane!==b.lane&&best.score>score(b.lane))directBell(g,captain,{opens:b.opens,lane:best.lane})
}
