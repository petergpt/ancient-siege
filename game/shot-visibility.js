// Live projections are fixed at firing time. The private event and replay keep
// the real collision even if smoke clears or a different seat receives a frame.
import {rayCover} from './map.js';
import {smokeOccludes,smokeRayEntry} from './smoke.js';
import {stableEvent} from './snapshot-rows.js';

export const visualEventRange=38;
const projections=new WeakMap();
const incoming=new WeakMap();
const near=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2<=visualEventRange**2;

function clearImpact(g,ear,point){
  const start={x:ear.x,y:ear.y+(ear.crouched?1.06:1.62),z:ear.z};
  const dx=point.x-start.x,dy=point.y-start.y,dz=point.z-start.z,length=Math.hypot(dx,dy,dz);
  if(smokeOccludes(g,start,point))return false;
  // A terrain impact can be a few centimetres inside its refined collision cell.
  return length<=.05||!rayCover(start,{x:dx/length,y:dy/length,z:dz/length},length-.05,g.structures);
}

// One frozen, coarse direction for a living victim of a clear bullet.
// The shooter and the muzzle stay here. Never infer a hit from nearby audio
// or follow an attacker after the shot. A new injury supersedes this one.
export function captureIncoming(g,victim,shooter,muzzle,canSee){
  if(victim.bot||!victim.connected||victim.hp<=0||victim.flashUntil>g.time||
     !near(victim,muzzle)||!canSee(g,victim,shooter)||!clearImpact(g,victim,muzzle))return;
  const dx=muzzle.x-victim.x,dz=muzzle.z-victim.z;
  if(dx*dx+dz*dz<.25)return;
  const sector=(Math.round(Math.atan2(dx,-dz)*8/Math.PI)+16)%16;
  incoming.set(victim,{at:g.time,run:victim._hurtFirst,hit:victim._hurtCount,
    shooter,life:shooter.deaths,muzzle,sector});
}

export function incomingSector(g,victim,seen){
  const shot=incoming.get(victim);
  if(!shot||victim.hp<=0||victim.bot||!victim.connected||g.phase!=='live'||g.paused||g.result||
     victim.lastDamaged!==shot.at||victim._hurtFirst!==shot.run||victim._hurtCount!==shot.hit||
     g.time<shot.at||g.time-shot.at>=.45||victim.flashUntil>g.time)return;
  const {shooter,muzzle}=shot;
  if(shooter.hp>0&&shooter.deaths===shot.life&&seen.has(shooter.id)&&
     near(victim,muzzle)&&clearImpact(g,victim,muzzle))return shot.sector;
}

function changedEnd(event,dir,distance){
  return stableEvent({...event,toX:event.x+dir.x*distance,toY:event.y+dir.y*distance,toZ:event.z+dir.z*distance});
}

export function captureShotView(g,event,flight,canSee){
  if(event.type==='shot'){
    if(!flight?.direction)return;
    const {direction,coverDistance,operator}=flight;
    const smoke=smokeRayEntry(g,event,direction,coverDistance);
    const limit=Math.min(smoke,coverDistance);
    const travelled=Math.hypot(event.toX-event.x,event.toY-event.y,event.toZ-event.z);
    if(smoke<=travelled||coverDistance+.000001<travelled){
      projections.set(event,{end:changedEnd(event,direction,limit)});return;
    }
    if(operator){
      const authorized=new Set(g.players.filter(p=>p.hp>0&&near(p,event)&&(p.team===operator.team||canSee(g,p,operator))).map(p=>p.id));
      projections.set(event,{end:changedEnd(event,direction,limit),authorized});
    }
    return;
  }
  const point=event.type==='impact'?event:flight?.point;
  if(!point)return;
  const operator=g.players.find(p=>p.id===event.target);
  const shooter=g.players.find(p=>p.id===event.actor),authorized=new Set();
  for(const p of g.players){
    if(p.hp<=0||(event.type==='impact'?!near(p,point):p.team!==shooter?.team))continue;
    if(clearImpact(g,p,point)&&(!operator||p.team===operator.team||canSee(g,p,operator)))authorized.add(p.id);
  }
  projections.set(event,{authorized});
}

// undefined uses the original scoped row, null omits a concealed impact, and
// an alternate shot contains only the normal muzzle, weapon, serial and tracer.
export function projectShotView(event,earId){
  const view=projections.get(event);
  if(!view||view.authorized?.has(earId))return undefined;
  return view.end??null;
}
