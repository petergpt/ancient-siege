// One test for the full post-match record and the smaller set of poses
// witnessed on the caster's screen. A turn is a coincidence worth replaying.
// Hold the initial bearing fixed so a runner passing a stationary observer
// or a moving sound passing their nose cannot itself manufacture a turn.
const delta=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))
const deg=Math.PI/180
export const footstepRange=17
// Only the caster knows this anonymous step came from their own deployment.
// Keep that identity off the event, including recordings and rival audio.
const ownSteps=new WeakMap()
export function rememberEchoStep(event,id){
  if(event)ownSteps.set(event,id)
}
export function newTurns(){
  return {last:-Infinity,heard:[],turned:new Set()}
}

export function sampleTurns(track,time,step,rivals){
  const fresh=step&&step.at>track.last&&step.at<=time
  if(fresh)track.last=step.at
  let latest
  track.heard=track.heard.filter(h=>{
    const p=rivals.find(q=>q.id===h.id&&q.hp>0&&q.deaths===h.life)
    if(!p||!Number.isFinite(p.yaw)||time-h.at>.8||track.turned.has(h.id))return false
    if(delta(p.yaw,h.bearing)>30*deg||delta(p.yaw,h.yaw)<30*deg)return true
    track.turned.add(h.id)
    track.lastTurn={stepAt:h.at,degrees:Math.round(delta(p.yaw,h.yaw)/deg)}
    latest=h.id
    return false
  })
  if(fresh&&time-step.at<.16){
    for(const p of rivals){
      if(!(p.hp>0)||!Number.isFinite(p.yaw)||track.turned.has(p.id))continue
      const dx=step.x-p.x,dz=step.z-p.z
      if(!(Math.hypot(dx,dz,p.y+(p.crouched?1.06:1.62)-step.y)<footstepRange))continue
      const bearing=Math.atan2(dx,-dz)
      if(delta(p.yaw,bearing)>=50*deg)
        track.heard.push({id:p.id,life:p.deaths,at:step.at,bearing,yaw:p.yaw})
    }
  }
  return latest
}

// Nearby footsteps and false steps use the same anonymous, coarse memory.
// Friends are identifiable on the map. Never acquire a target from a sound.
export function checkFootsteps(g,p,m){
  if(m.nextGlance>g.time)return
  for(let i=g.events.length-1;i>=0;i--){
    const e=g.events[i]
    if(g.time-e.t>.34)break
    if(e.type!=='step'||!(Math.hypot(e.x-p.x,e.z-p.z,e.y-p.y-(p.crouched?1.06:1.62))<footstepRange))continue
    if(ownSteps.get(e)===p.id)continue
    if(e.actor&&g.players.some(q=>q.id===e.actor&&q.team===p.team))continue
    const sector=Math.PI/4
    const bearing=Math.round(Math.atan2(e.x-p.x,p.z-e.z)/sector)*sector
    if(delta(bearing,p.yaw)<sector*.8)continue
    m.glance={x:p.x+10*Math.sin(bearing),z:p.z-10*Math.cos(bearing),until:g.time+.68}
    m.nextGlance=g.time+3
    return
  }
}
