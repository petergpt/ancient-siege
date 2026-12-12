import {cryEnabled,cryRules,cryTargets,followRush} from './battle-cry.js';
import {eyeHeight,sightClear} from './sight.js';
import {CREEP_RULES} from './lane-units.js';
import {pushObjective} from './squad-orders.js';
import {TOWER_WINDOW,towerFaceVisible} from './tower-window.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const facing=(p,t)=>(t.x-p.x)*Math.sin(p.yaw)-(t.z-p.z)*Math.cos(p.yaw)>=distance(p,t)*.38;
const formation=units=>units.length>=2 || units.some(c=>c.type==='siege' || c.vanguard);

// Give the player room to step up and make the call. An overlapping cast
// would lock even the stragglers, so check the whole footprint. Use allied
// positions alone, without reading anyone's queued input or private timers.
function yieldWave(g,p,units){
  return units.length && g.players.some(a=>!a.bot && a.team===p.team && a.connected && a.hp>0 &&
    units.some(c=>distance(a,c)<=cryRules.radius+2));
}

// An ally that just stopped to strike is more likely to stay under the
// bolt. The caster's visible facing gives a rough line, even if it misses.
function holdingLine(g,c,ally){
  if(!(ally.lastFired>g.time-1) || distance(c,ally)>CREEP_RULES.ranged.range)return false;
  const dx=ally.x-c.x,dz=ally.z-c.z,s=Math.sin(c.yaw),cos=Math.cos(c.yaw);
  return dx*s-dz*cos>0 && Math.abs(dx*cos+dz*s)<=1.5;
}

function opportunity(g,p,m,units){
  // A tower beam to the owner or a nearby allied body is public. Require
  // the tower face in view and let the normal reaction time elapse.
  for(const t of g.structures){
    if(t.team===p.team || t.type!=='tower' || t.hp<=0 || !t.targetId ||
       (t.targetId!==p.id && !units.some(c=>c.id===t.targetId)))continue;
    if(facing(p,t) && towerFaceVisible(g,p,t))return {kind:'guard',cue:t.id+'/'+t.targetId};
  }
  if(!formation(units))return;

  // Time the run to carry a group from outside escort range into the
  // shield circle. Leave room for turns and save the call on an easy walk.
  if(['escort','cover','attack-ancient'].includes(m.activity)){
    const goal=pushObjective(g,p.team,m.lane);
    const reach=cryRules.waveSpeed*cryRules.waveSeconds-3;
    if(goal && !goal.shieldOpen && formation(units.filter(c=>{
      const gap=distance(c,goal)-TOWER_WINDOW.escort;
      return c.lane===m.lane && gap>5 && gap<=reach;
    })))return {kind:'rush',cue:goal.id};
  }

  // A caster shows its draw, never its destination. Cover a cluster close
  // enough to be threatened. Smoke or a turn away breaks the observation.
  for(const c of g.creeps){
    if(c.team===p.team || c.hp<=0 || c.type!=='ranged' ||
       distance(p,c)>36 || !facing(p,c) ||
       !formation(units.filter(a=>distance(a,c)<=CREEP_RULES.ranged.range)))continue;
    const eye={x:p.x,y:p.y+eyeHeight(p),z:p.z};
    if(sightClear(g,eye,{x:c.x,y:c.y+1,z:c.z}) && c.windupEnd>g.time &&
       units.some(a=>holdingLine(g,c,a)))return {kind:'guard',cue:c.id};
  }
}

// A block is a cue, not an instruction to abandon cover. Let the remaining
// shields do their work. Then help an approaching escort close its lane gap.
// Use the same public objective and nearby formation as a normal push.
function afterBlock(g,p,m,units){
  if(p.input.crouch||p.guardUntil>g.time||units.some(c=>c.guardUntil>g.time)||
     !['escort','cover','attack-ancient'].includes(m.activity))return;
  const goal=pushObjective(g,p.team,m.lane);
  if(!goal||!units.some(c=>{
    if(c.lane!==m.lane)return false;
    const gap=distance(c,goal),range=CREEP_RULES[c.type].range;
    return gap>range+2 && gap<=TOWER_WINDOW.escort+cryRules.waveSpeed*cryRules.waveSeconds;
  }))return;
  return {kind:'rush',cue:'follow/'+goal.id};
}

// Called on the ordinary decision cadence. Multiple bots prepare inputs
// before the authority handles any of them. Reserve affected bodies for
// this tick so two escorts cannot spend a cooldown on the same group.
export function botBattleCry(g,p,m,skill,claimed){
  if(!cryEnabled(g))return;
  const prior=m.cry;
  m.cry=null;
  const follow=followRush(g,p);
  if(g.phase!=='live' || g.paused || !p.connected || p.hp<=0 ||
     (p.cryReadyAt>g.time&&!follow) || p.flashUntil>g.time || p.fieldChannel || p.siegeChannel ||
     p.toolChannel || p.dressingUntil>g.time || g.time<(m.retryCryAt??0))return;
  // Cast resolution applies this tick's stance before it tests cover. Use
  // that same sight height when reserving bodies and yielding to a human.
  const crouched=!!p.input.crouch;
  const units=cryTargets(g,p,crouched);
  if(units.some(c=>claimed?.has(c)) || yieldWave(g,p,units))return;
  const plan=follow?afterBlock(g,p,m,units):opportunity(g,p,m,units);
  if(!plan)return;
  if(prior?.cue!==plan.cue || prior.life!==p.deaths || g.time-prior.seen>skill.decision+.04){
    m.cry={cue:plan.cue,life:p.deaths,since:g.time,seen:g.time};
    return;
  }
  if(g.time-prior.since<skill.reaction){
    prior.seen=g.time;
    m.cry=prior;
    return;
  }
  m.retryCryAt=g.time+1;
  return {kind:plan.kind,units};
}
