import {eyeHeight,sightClear} from '../game/combat.js'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const samePoint=(a,b)=>a.id===b.id && a.x===b.x && a.y===b.y && a.z===b.z
const scope=(state,p)=>[state.matchId,p.id,p.team,p.deaths].join('|')
const eligible=(state,p)=>p?.id===state.observerId && p?.hp>0 && p.connected!==false && p.slot==='knife' &&
  (p.primary||p.sidearm) && ![p.primary,p.sidearm].some(g=>g&&(g.mag>0||g.reserve>0)) &&
  !(p.flashUntil>state.time) && state.phase==='live' && !state.paused && !state.result
const liveAmmo=(s,t)=>s.kind==='pickup' && s.type==='ammo' && !s.taken && s.active!==false && s.alive!==false &&
  (s.hp===undefined || (Number.isFinite(s.hp)&&s.hp>0)) && !['dead','dormant','waiting'].includes(s.state) &&
  Number.isSafeInteger(s.charge) && s.charge>0 && s.expires>t && [s.x,s.y,s.z].every(Number.isFinite)
const above=s=>({x:s.x,y:s.y+.15,z:s.z})

// A case can pass through a lower corner while the player walks over it.
// Compare horizontal and downward offsets in the same units on the camera plane.
export function campCaseZone(clip,aspect,belowEye) {
  if(!(clip.z>=-1 && clip.z<=1))return 'outside'
  const side=Math.abs(clip.x),down=-clip.y
  if(side<=1 && Math.abs(clip.y)<=1)return 'visible'
  if(belowEye && down>1 && (side<=1 || side*aspect<=down))return 'below'
  return 'outside'
}

// A short step forward can put a seen case below the screen. Keep at most one
// such case and expose a hold suggestion while it remains within reach.
export function createCampAmmoHandoff() {
  let seen=null,qualified=null
  function reset(){seen=null;qualified=null}

  // A cull, correction or veil between rendered frames invalidates the old sighting too.
  function receive(state,me){
    if(!seen)return
    const site=state.field?.find(row=>samePoint(row,seen)&&liveAmmo(row,state.time))
    const range=site&&me?distance(me,site):Infinity
    if(!site||!eligible(state,me)||scope(state,me)!==seen.scope||range>(seen.reached?2:3)||
      state.time<seen.lastTime||state.time-seen.lastTime>.5||
      Math.hypot(me.x-seen.fromX,me.y-seen.fromY,me.z-seen.fromZ)>1.5||
      !sightClear(state,{x:me.x,y:me.y+eyeHeight(me),z:me.z},above(site)))reset()
    else if(range<=2)seen.reached=true
  }
  function present(state,me,now,inspect,camera=me) {
    qualified=null
    if(!eligible(state,me)){reset();return}
    receive(state,me)
    if(seen&&(now<seen.frame || now-seen.frame>500 || state.time-seen.time>6 || now-seen.at>6000))reset()
    let site=null,near=Infinity
    for(const row of state.field??[]){
      if(!liveAmmo(row,state.time))continue
      const d=distance(me,row)
      if(d>3)continue
      if(seen&&samePoint(row,seen)){site=row;break}
      if(d<near){site=row;near=d}
    }
    if(!site)return
    const point=above(site),zone=inspect(state,point)
    const cy=Math.cos(camera.pitch),look={x:Math.sin(camera.yaw)*cy,y:Math.sin(camera.pitch),z:-Math.cos(camera.yaw)*cy}
    if(zone==='visible'){
      seen={id:site.id,x:site.x,y:site.y,z:site.z,scope:scope(state,me),time:state.time,at:now,look,reached:distance(me,site)<=2}
    }else if(seen){
      // Compare the two gaze directions from the same current eye. Translation
      // through the lower corner can move the case sideways even without turning.
      const dx=point.x-me.x,dy=point.y-(me.y+eyeHeight(me)),dz=point.z-me.z
      const facing=v=>(v.x*dx+v.y*dy+v.z*dz)/Math.max(.01,Math.hypot(dx,dy,dz))
      const gain=facing(look)-facing(seen.look)
      if(zone==='blocked'||!Number.isFinite(gain)||gain<-.02){reset();return}
      if(gain>0)seen.look=look
    }
    if(seen){
      seen.fromX=me.x;seen.fromY=me.y;seen.fromZ=me.z;seen.frame=now;seen.lastTime=state.time
      if(zone==='below'&&distance(me,site)<=2)qualified={state,me,id:site.id}
    }
  }
  return {present,receive,reset,ready:(state,me,id)=>!!qualified && qualified.state===state && qualified.me===me && (!id || qualified.id===id)}
}
