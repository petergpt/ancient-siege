import {assaultMatch} from './encounters.js';
import {eyeHeight,sightClear} from './sight.js';
import {guardMoment,rememberRush,escortSave} from './assault-moments.js';
import {earnMatchXp} from './match-xp.js';

export const cryRules=Object.freeze({
  cooldown:18,radius:10,lock:8,heroSpeed:6.8,heroSeconds:2,waveSpeed:6.8,waveSeconds:3,guardSeconds:3,followSeconds:6
});
export const cryEnabled=g=>assaultMatch(g.options);
export const validCry=kind=>kind==='rush'||kind==='guard';
const active=(g,p)=>cryEnabled(g)&&g.phase==='live'&&!g.result&&!g.paused&&p?.connected&&p.hp>0;
// Only a new Rush press on the same life can spend the opening. A handoff
// removes lastCry even when the seat retains its ordinary cooldown.
export const followRush=(g,p)=>p.lastCry?.kind==='guard'&&p.lastCry.followUntil>g.time&&
  p._guardLife===p.deaths&&p.hp>0&&p.cryReadyAt>g.time;

// The formation is fixed at the instant of the call. Facing, camera and
// later movement have no effect. Smoke and solid cover separate the wave.
export function cryTargets(g,p,crouched=p.crouched){
  const origin={x:p.x,y:p.y+eyeHeight(crouched===p.crouched?p:{...p,crouched}),z:p.z};
  const follow=followRush(g,p);
  return g.creeps.filter(c=>c.kind==='creep'&&c.team===p.team&&c.hp>0&&
    (!(c.cryLockUntil>g.time)||follow&&c._cryLeader===p.id&&c.cryLockUntil===p.lastCry.at+cryRules.lock)&&
    (c.x-p.x)**2+(c.z-p.z)**2<=cryRules.radius**2&&
    sightClear(g,origin,{x:c.x,y:c.y+(c.type==='siege'?1.55:1),z:c.z}));
}

// Count exactly the still-active shields the caller would trade away now.
// A troop left behind can still block after the bonus is spent.
function shieldCost(g,p,targets){
  return targets.reduce((n,c)=>n+Number(c.guardUntil>g.time),Number(p.guardUntil>g.time));
}

export function castCry(g,p,kind){
  if(!validCry(kind)||!active(g,p))return false;
  const followup=p.cryReadyAt>g.time;
  if(followup&&(kind!=='rush'||!followRush(g,p)))return false;
  const targets=cryTargets(g,p);
  const prior=p.lastCry;
  if(!followup)p.cryReadyAt=g.time+cryRules.cooldown;
  if(kind==='guard'){
    p._guardLife=p.deaths;
    p._lastGuard={at:g.time,troops:targets.length,blocks:0,self:false};
  }else if(followup&&p._lastGuard?.at===prior.at){
    p._lastGuard={...p._lastGuard,joined:targets.length,spent:shieldCost(g,p,targets)};
  }
  // A separated troop can still block for the original Guard. Keep its
  // credit on this same receipt without creating another opportunity.
  p.lastCry={kind,at:g.time,count:targets.length,blocked:0,...(followup?
    {followup:true,guardAt:prior.at,blocked:prior.blocked,blockedAt:prior.blockedAt}:{})};
  for(const c of targets){c.cryLockUntil=g.time+cryRules.lock;c._cryLeader=p.id;}
  for(const unit of [p,...targets]){
    if(kind==='rush'){
      if(followup)clearGuard(unit);
      unit.rushUntil=g.time+(unit===p?cryRules.heroSeconds:cryRules.waveSeconds);
      if(unit!==p){
        rememberRush(g,p,unit);
        // A prior obstruction must not trigger emergency relocation mid-push.
        unit.stuck=0;unit.watchTime=g.time;unit.watchX=unit.x;unit.watchZ=unit.z;
      }
    }else{
      unit.guardUntil=g.time+cryRules.guardSeconds;
      unit._guardCaster=p.id;
    }
  }
  if(targets.length&&!followup)earnMatchXp(g,p,'rally','rally');
  g.emit('battle_cry',{actor:p.id,kind,count:targets.length,targets:targets.map(c=>c.id),x:p.x,y:p.y,z:p.z,
    ...(followup?{followup:true}:{})});
  return true;
}

export function clearGuard(unit){
  delete unit.guardUntil;
  delete unit._guardCaster;
}

// Called after flight and hit testing. Neutral projectiles, friendly sources,
// misses and hits already prevented by fountain protection leave Guard intact.
export function guardImpact(g,bolt){
  const {source,target,damage}=bolt;
  if(!(target.guardUntil>g.time)||target.hp<=0||!(damage>0)||source.team===target.team||
     target.protectionUntil>g.time)return false;
  const tower=source.kind==='structure'&&source.type==='tower';
  if(!tower&&(source.kind!=='creep'||!['ranged','siege'].includes(source.type)))return false;
  const actor=target._guardCaster,p=g.players.find(t=>t.id===actor);
  // The protection survives a seat handoff. Credit stays with the caller.
  const call=p?.lastCry,guardAt=call?.kind==='guard'?call.at:call?.guardAt;
  const credited=guardAt!==undefined&&guardAt+cryRules.guardSeconds===target.guardUntil;
  clearGuard(target);
  const earned=credited&&call.kind==='guard'&&!call.followUntil&&target.kind==='creep'&&
    target.team===p.team&&p.hp>0&&p._guardLife===p.deaths;
  if(credited){
    p.lastCry={...call,blocked:call.blocked+1,blockedAt:g.time,
      ...(earned?{followUntil:g.time+cryRules.followSeconds}:{})};
    // Replace the receipt so previous snapshots retain their exact totals.
    const report=p._lastGuard;
    if(report?.at===guardAt)p._lastGuard={...report,blocks:report.blocks+1,self:report.self||target===p};
    guardMoment(g,p);
    if(target.kind==='creep'&&target.hp<=damage&&report?.at===guardAt)escortSave(g,p,target);
  }
  g.emit('guard_block',{actor,target:target.id,amount:damage,source:source.type,
    x:target.x,y:target.y,z:target.z,...(!credited?{withheld:true}:{}),...(earned?{earned:true}:{})});
  return true;
}

export function cryStatus(unit,time){
  if(unit.hp>0){
    if(unit.rushUntil>time)return {rushUntil:unit.rushUntil};
    if(unit.guardUntil>time)return {guardUntil:unit.guardUntil};
  }
}

export function ownerCry(g,p){
  if(!cryEnabled(g))return;
  const follow=followRush(g,p);
  let lastCry=p.lastCry;
  if(lastCry?.followUntil&&!follow){
    const {followUntil,...receipt}=lastCry;
    lastCry=receipt;
  }
  const targets=active(g,p)&&(follow||!(p.cryReadyAt>g.time))?cryTargets(g,p):null;
  return {cryReadyAt:p.cryReadyAt??0,...(targets?{cryCount:targets.length}:{}),
    ...(follow&&targets?{rushShieldCost:shieldCost(g,p,targets)}:{}),
    ...(p._lastGuard?{lastGuard:p._lastGuard}:{}),
    ...(lastCry?{lastCry}:{})};
}

// The simulation records who joined and where a block landed. The private
// receipt never identifies a hidden source or gives its position away.
export function cryEvent(e,p){
  if(e.actor!==p.id||e.withheld||e.id<=(p._cryFloor??0))return;
  const {id,type,t,tick,actor}=e;
  return type==='battle_cry'?{id,type,t,tick,actor,kind:e.kind,count:e.count,x:e.x,y:e.y,z:e.z,...(e.followup?{followup:true}:{})}:
    {id,type,t,tick,actor,target:e.target};
}
