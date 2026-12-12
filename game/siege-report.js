import {canEscort,TOWER_WINDOW} from './tower-window.js'

const period=75
const scope=b=>b.tier===4?'base':b.lane

// Observe the same eligibility check that actually holds the shield open.
// A unit can reach several posts. Keep its ID on the host and count it once.
export function noteSiegeArrival(s,tower){
  const plan=s._siegePlan,team=1-tower.team,row=plan?.launched[team]
  if(!row?.applied||s.time<row.at||s.time>=row.at+period||
    (tower.tier!==4&&tower.lane!==row.lane))return
  const arrivals=(plan.arrivals??=[{},{}])[team]
  if(arrivals.wave!==row.wave)Object.assign(arrivals,{wave:row.wave,ids:new Set()})
  if(arrivals.ids.size===2)return
  for(const c of s.creeps){
    if(c.team===team&&c.type==='siege'&&c.wave===row.wave&&c.lane===row.lane&&c.hp>0&&
      (c.x-tower.x)**2+(c.z-tower.z)**2<=TOWER_WINDOW.escort**2&&canEscort(s,tower,c.lane))
      arrivals.ids.add(c.id)
  }
}

function start(s,orders,wave,at){
  const lanes=new Set(orders.flatMap(r=>r?[r.lane,r.from]:[]))
  lanes.add('base')
  const sides=[0,1].map(team=>Object.fromEntries([...lanes].map(lane=>{
    const posts=s.structures.filter(b=>b.type==='tower'&&b.team===team&&scope(b)===lane)
    return [lane,{posts,initial:health(posts),seconds:0,open:false}]
  })))
  return {wave,at,sides,last:at,done:false}
}
const health=posts=>posts.reduce((n,b)=>n+Math.max(0,b.hp),0)
const loss=entry=>Math.round(Math.max(0,entry.initial-health(entry.posts)))

export function trackSiege(s){
  const plan=s._siegePlan
  if(!plan)return
  const a=plan.launched[0],b=plan.launched[1]
  const latest=!a||b?.at>a.at?b:a
  if(!latest||(plan.record?.wave===latest.wave&&plan.record.done))return
  const {wave,at}=latest
  if(plan.record?.wave!==wave){
    const orders=plan.launched.map(r=>r?.applied&&r.wave===wave?r:null)
    if(!orders.some(Boolean)){plan.record={wave,done:true};return}
    plan.record=start(s,orders,wave,at)
  }
  const book=plan.record,end=Math.min(s.time,at+period)
  // Integrate the previous tick's public shield state. Overlapping open
  // posts in the same lane count once, including the grace after a wave dies.
  for(const side of book.sides)for(const lane in side){
    const entry=side[lane]
    if(entry.open)entry.seconds+=end-book.last
    entry.open=entry.posts.some(t=>t.hp>0&&t.shieldOpen)
  }
  book.last=end
  if(end<at+period&&!s.result)return
  book.done=true
  for(let team=0;team<2;team++){
    const row=plan.launched[team],own=row?.applied&&row.wave===wave
    const home=book.sides[team],away=book.sides[1-team]
    if(own){
      const {lane,from}=row
      const entry={team,wave,at,lane,from,end,enemy:loss(away[lane]),allies:loss(home[lane]),
        otherEnemy:loss(away[from]),otherAllies:loss(home[from])}
      plan.reports=[...(plan.reports??[]),entry]
    }
    // Keep allied engine counts separate from public reports. Never mutate
    // earlier snapshots retained by the delta encoder or the replay viewer.
    const arrivals=plan.arrivals?.[team]
    const detail={wave,open:Object.fromEntries(Object.entries(away).map(([k,v])=>[k,v.seconds])),
      base:{enemy:loss(away.base),allies:loss(home.base)}}
    if(own)detail.arrived=arrivals?.wave===wave?arrivals.ids.size:0
    const details=plan.details??=[[],[]]
    details[team]=[...details[team],detail]
  }
}
