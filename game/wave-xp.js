import {assaultLevels,earnMatchXp} from './match-xp.js'
import {assaultThresholds,waveXpRules} from './hero-talents.js'
import {eyeHeight,sightClear} from './sight.js'
import {heightAt} from './map.js'

const limit=assaultThresholds[waveXpRules.throughLevel]
const activity=new WeakMap()
const live=g=>assaultLevels(g)&&g.phase==='live'&&!g.paused&&!g.result
const eligible=p=>p.connected&&p.hp>0&&(p._matchXp?.xp??0)<limit
const sameSeat=(a,p)=>a&&a.life===p.deaths&&a.owner===p._aidOwner&&a.bot===p.bot

// Use actual travel. Held input against a wall, relocation and another
// controller's last action cannot keep earning credit for a parked seat.
export function trackWavePlay(g){
  if(!live(g))return
  for(const p of g.players){
    if(!eligible(p)){activity.delete(p);continue}
    let a=activity.get(p)
    if(!sameSeat(a,p)||g.time<a.t){
      a={life:p.deaths,owner:p._aidOwner,bot:p.bot,x:p.x,z:p.z,t:g.time,walked:0,active:-Infinity}
      activity.set(p,a)
    }
    const elapsed=g.time-a.t,dx=p.x-a.x,dz=p.z-a.z
    if(elapsed>0&&elapsed<=.25&&(p.input?.mx||p.input?.mz)&&dx*dx+dz*dz<=(12*elapsed)**2)
      a.walked+=Math.hypot(dx,dz)
    else a.walked=0
    a.x=p.x;a.z=p.z;a.t=g.time
    if(a.walked>=1){a.walked=0;a.active=g.time}
    // An attempted attack counts independently of its result. A hidden
    // contact must never be distinguishable from a miss through this award.
    if(p.lastFired===g.time||p.toolUsedAt===g.time||
       p.lastCry?.at===g.time&&p.lastCry.count>0)a.active=g.time
  }
}

const near=(p,c)=>(p.x-c.x)**2+(p.z-c.z)**2<=waveXpRules.range**2
function witnessed(g,eye,c){
  const body={x:c.x,y:c.y+(c.type==='siege'?1.55:1),z:c.z}
  if(!sightClear(g,eye,body))return false
  // The general sight test steps over narrow ground crests. Before
  // sending a personal receipt, sample the short segment every 10 cm.
  const dx=body.x-eye.x,dy=body.y-eye.y,dz=body.z-eye.z
  const n=Math.ceil(Math.hypot(dx,dz)*10)
  for(let i=1;i<n;i++){
    const t=i/n
    if(eye.y+dy*t<=heightAt(eye.x+dx*t,eye.z+dz*t))return false
  }
  return true
}

// Called only on real opposing troop damage, while both bodies still exist.
// A horn has one number across lanes, including its reinforcements. The
// seat retains that claim across lives, reconnects and changes of control.
export function awardWave(g,source,target){
  if(!live(g)||source.hp<=0||source.lane!==target.lane||
     !g.creeps.includes(source)||!g.creeps.includes(target))return
  for(const p of g.players){
    if(!eligible(p)||p.flashUntil>g.time||!near(p,source)||!near(p,target))continue
    // One actual exchange is enough for either escort. Each seat spends
    // only its own friendly horn, even if the opposing troop struck first.
    const ally=p.team===source.team?source:target
    if(p.team!==ally.team||!Number.isInteger(ally.wave)||ally.wave<=0)continue
    const place='wave:'+ally.wave
    if(p._matchXp?.places.has(place))continue
    const a=activity.get(p)
    if(!sameSeat(a,p)||g.time<a.active||g.time-a.active>waveXpRules.activeSeconds)continue
    // The overhead view can see in all directions at this range. Require
    // direct personal sight to both units, even at point-blank distance.
    const eye={x:p.x,y:p.y+eyeHeight(p),z:p.z}
    if(witnessed(g,eye,source)&&witnessed(g,eye,target))
      earnMatchXp(g,p,'wave',place)
  }
}
