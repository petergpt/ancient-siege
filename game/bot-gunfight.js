// Tactical decisions use a sighted pose, allied positions and public geometry.
// They only produce ordinary movement, stance, weapon and trigger inputs.
import {walkable} from './bot-routes.js';
import {heightAt,canStand} from './map.js';
import {sightClear} from './sight.js';
import {SIEGE_RULES} from './siege.js';
import {assaultMatch,fieldMatch} from './encounters.js';
import {AID} from './field-aid.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const laneTasks=new Set(['escort','cover','rally','defend']);

// Hold the draw through small changes in sight or range. Reversing it on
// the next tick would leave the operator unable to fire either weapon.
export function quickDraw(g,p,m,target,skill,input){
  if(m.pistol){
    if(p.slot!=='sidearm'||!p.sidearm?.mag||!p.primary||(p.primary.mag&&!m.pistol.follow)||
       m.pistol.life!==p.deaths||m.pistol.until<=g.time||p.flashUntil>g.time)m.pistol=null;
    else{
      if(target?.kind==='player' && (!m.pistol.follow||distance(p,target)<=28))m.pistol.until=g.time+.7;
      return true;
    }
  }
  if(p.slot!=='primary'||!p.sidearm?.mag||target?.kind!=='player'||
     g.time<m.targetSince+skill.reaction||p.toolChannel||p.fieldChannel||p.siegeChannel||
     m.nextDraw>g.time)return false;
  // Only a shot during this contact earns a marksman follow-up. The
  // ordinary weapon switch leaves the original shot cooldown in force.
  const follow=p.weapon==='marksman'&&assaultMatch(g.options)&&p.primary?.mag>0&&
    p.sidearm.mag>=3&&p.reloadUntil<=g.time&&p.drawUntil<=g.time&&
    p.lastFired>=m.targetSince+skill.reaction&&p.nextFire>g.time+.4&&distance(p,target)<25;
  if(!follow&&(p.primary?.mag!==0||p.reloadUntil<=g.time+.45||distance(p,target)>18))return false;
  input.slot='sidearm';
  m.pistol={life:p.deaths,until:g.time+.7,follow};
  m.nextDraw=g.time+2;
  return true;
}

// Base the volley on rounds that actually left the weapon. A short pause
// lets recoil subside, and gives a rival a predictable chance to move.
export function burstBreak(p,range,time,skill){
  if(p.weapon==='marksman'||p.weapon==='scatter'||p.slot!=='primary')return false;
  const rounds=(range>24?3:range>13?5:8)+(p.weapon==='support'||p.weapon==='smg'?1:0);
  return p.burst>=rounds && time-p.lastFired<.33+skill.decision*.55;
}

export function duelFootwork(p,m,range,now,rest,input,mirror){
  const long=range>18;
  const period=p.role==='trickster'?.77:p.role==='warden'?1.1:.93;
  const beat=(now-m.targetSince)/period+m.phase;
  const side=Math.floor(beat)%2?1:-1;
  // At distance, move between volleys. On a close approach, stay mobile
  // longer. Marksmen break their sight picture after each real shot.
  const moving=long?rest||((p.weapon==='marksman'||mirror&&p.slot==='sidearm')&&now-p.lastFired<.35):
    beat%1<(p.role==='warden'?.38:.68);
  if(moving){
    // The role picks a direction only when the operator would already
    // be on the move. Keep the normal pauses to plant and shoot.
    const speed=long?.8:.72;
    if(m.duelMove?.roleStep)return followDuelMove(p,m.duelMove,input,speed);
    input.mx=side*speed;
    // Wide banks can strand a novice at a poor range for a whole magazine.
    // Close during recovery, then plant again for the next burst.
    if(mirror&&now-m.targetSince>.65&&range>(p.weapon==='marksman'?20:9))input.mz=.75;
  }
  else {
    input.crouch=true;
    if(long && p.slot==='primary' && p.reloadUntil<=now && p.drawUntil<=now)input.scope=true;
  }
}

function openStep(g,p,goal){
  if(!canStand(goal.x,goal.z,.38,g.structures,p.team)||!walkable(p,goal,g.structures,p.team))return false;
  const dx=goal.x-p.x,dz=goal.z-p.z,length2=dx*dx+dz*dz;
  const near=(q,meters)=>{
    const t=Math.min(1,Math.max(0,((q.x-p.x)*dx+(q.z-p.z)*dz)/length2));
    return (q.x-p.x-dx*t)**2+(q.z-p.z-dz*t)**2<meters**2;
  };
  // Do not step across a teammate, or take a shortcut under a hostile post.
  if(g.players.some(q=>q!==p&&q.team===p.team&&q.hp>0&&near(q,.83)&&distance(goal,q)<distance(p,q)+.83))return false;
  return !g.structures.some(t=>t.type==='tower'&&t.hp>0&&t.team!==p.team&&
    near(t,SIEGE_RULES.towerRange+.45) && distance(t,goal)<distance(t,p)+.45);
}

// Try both shoulders and several depths. Hard cover wins over open ground.
// When no shelter is reachable, take a single diagonal step back toward aid.
function fallback(g,p,m,threat){
  const d=distance(p,threat);
  if(d<.1)return;
  const dx=(threat.x-p.x)/d,dz=(threat.z-p.z)/d;
  const eye={x:threat.x,y:threat.y+(threat.crouched?1.06:1.62),z:threat.z};
  const allies=g.players.filter(a=>a.team===p.team&&a!==p&&a.hp>0&&a.connected!==false&&distance(a,p)<12);
  const side=m.seat%2?1:-1;
  let best,score=-Infinity;
  for(const [back,wide] of [[.7,2.7],[2.8,2],[1.4,4.4],[4,2.7]]){
    for(const sign of [side,-side]){
      const goal={x:p.x-back*dx-wide*sign*dz,z:p.z-back*dz+wide*sign*dx};
      if(!openStep(g,p,goal))continue;
      const y=heightAt(goal.x,goal.z);
      const hidden=!sightClear(g,eye,{...goal,y:y+1.35});
      const overhead=hidden&&!sightClear(g,eye,{...goal,y:y+1.62});
      const help=allies.some(q=>distance(q,goal)<7 && distance(q,goal)<distance(q,p));
      const rank=(overhead?18:hidden?12:0)+(help?3:0)+(hidden?-distance(p,goal):back-.3*wide);
      if(rank>score){score=rank;best={goal,hidden};}
    }
  }
  return best;
}

// Take an off-angle while a rival is visibly reloading. Commit to a fixed
// point, never to a live pointer to the rival. A broken sightline ends it.
function pressure(g,p,m,threat){
  const d=distance(p,threat);
  if(d<7||d>19)return;
  const dx=(threat.x-p.x)/d,dz=(threat.z-p.z)/d,side=m.seat%2?1:-1;
  for(const sign of [side,-side]){
    const goal={x:p.x+dx*1.8-dz*2.8*sign,z:p.z+dz*1.8+dx*2.8*sign};
    if(openStep(g,p,goal)&&sightClear(g,{...goal,y:heightAt(goal.x,goal.z)+1.62},
        {x:threat.x,y:threat.y+(threat.crouched?.81:1.23),z:threat.z}))return {goal,press:true};
  }
}

// Once the first volley has started, take one short step relative to the
// sighted opponent. A flank opens a second angle, a guard gives up ground
// toward a friendly post and a support clears the front gunner's shoulder.
// Use friendly map positions and status. The destination never tracks a body.
function raceStep(g,p,m,threat){
  const d=distance(p,threat);
  if(d<3 || d>26)return;
  const dx=(threat.x-p.x)/d,dz=(threat.z-p.z)/d;
  const across=q=>(q.z-p.z)*dx-(q.x-p.x)*dz;
  const depth=q=>(q.x-p.x)*dx+(q.z-p.z)*dz;
  let forward,side,roleStep,mate;
  if(p.role==='warden'){
    const post=g.structures.find(t=>t.team===p.team && t.type==='tower' && t.hp>0 &&
      distance(p,t)<14 && distance(threat,t)<24);
    if(!post && d>=11)return;
    forward=post?Math.max(-2.4,Math.min(0,depth(post))):-2.4;
    side=(post && Math.sign(across(post)) || (m.seat%2?1:-1))*1.55;
    roleStep='guard';
  }else{
    const support=p.role==='medic'||p.role==='quartermaster';
    let range=11;
    for(const a of g.players){
      if(a===p || a.team!==p.team || a.hp<=0 || a.connected===false)continue;
      const gap=distance(p,a);
      // A second angle matters when a partner is actually trading fire.
      // A nearby runner crossing the road is not a reason to change side.
      if(a.hp>70 && !(a.reloadUntil>g.time) && a.lastFired<g.time-1 && a.lastDamaged<g.time-2)continue;
      if(gap<range){mate=a;range=gap;}
    }
    if(!mate)return;
    const separation=across(mate),away=-Math.sign(separation)||(m.seat%2?1:-1);
    if(support){
      // Already behind the line with space to shoot. Stay within reach.
      if(depth(mate)>1.5 && Math.abs(separation)>1.6)return;
      forward=Math.max(-2.35,Math.min(0,depth(mate)-2.5));
      side=away*(2.65-Math.abs(separation));
      side=Math.max(-2.7,Math.min(2.7,side));
      roleStep='cover';
    }else{
      if(d<9 || p.hp<65 || p[p.slot].mag<4 || depth(mate)<-5)return;
      forward=2.1;
      side=away*3;
      roleStep='flank';
    }
  }
  if(Math.hypot(forward,side)<1.1)return;
  const goal={x:p.x+dx*forward-dz*side,z:p.z+dz*forward+dx*side};
  if(openStep(g,p,goal) && sightClear(g,{...goal,y:heightAt(goal.x,goal.z)+1.62},
      {x:threat.x,y:threat.y+(threat.crouched?.81:1.23),z:threat.z}))return {goal,roleStep,partner:mate?.id};
}

export function planDuelMove(g,p,m,target,skill){
  const now=g.time,prior=m.duelMove;
  if(!laneTasks.has(m.activity)||m.leavingTower||p.flashUntil>now||
     p.siegeChannel||p.fieldChannel||p.toolChannel||m.devicePlay)return null;
  const exposed=p.reloadUntil>now+.45||p.hp<=42&&p.lastOperatorDamage>now-2;
  if(prior && prior.until>now && prior.life===p.deaths && prior.order===m.squad){
    const same=target && target.id===prior.threat.id && p[p.slot]?.mag;
    if(prior.roleStep){
      if(same && !exposed && !m.supportAngle && !m.squad?.caller && (prior.roleStep!=='flank'||p.hp>50) &&
         (!prior.partner || g.players.some(a=>a.id===prior.partner && a.team===p.team && a.hp>0 && a.connected!==false)))return prior;
    }else if(!prior.press || same && target.reloadUntil>now && p.hp>50)return prior;
  }
  if(target?.kind!=='player'||now<m.targetSince+skill.reaction||now<m.nextMove)return null;
  const attack=!exposed && !m.supportAngle && p.hp>=65 && p[p.slot]?.mag>=4 &&
    target.reloadUntil>now+.6 && !m.squad?.caller && m.activity==='escort';
  if(!exposed&&!attack){
    if(g.options.variant!=='tower-race' || !fieldMatch(g.options) || m.squad?.caller || m.supportAngle ||
       !p[p.slot]?.mag || p.reloadUntil>now ||
       p.lastFired<m.targetSince+skill.reaction || now<m.nextRoleAt)return null;
    m.nextRoleAt=now+.7;
    const step=raceStep(g,p,m,target);
    if(!step)return null;
    m.nextRoleAt=now+3.2;
    return {...step,threat:target,until:now+1.7,life:p.deaths,order:m.squad};
  }
  m.nextMove=now+.6; // Do not repeat a failed geometry search every decision.
  const choice=exposed?fallback(g,p,m,target):pressure(g,p,m,target);
  if(!choice)return null;
  const until=choice.press?Math.min(now+1.15,target.reloadUntil):
    Math.max(now+(choice.hidden?1.9:1.35),Math.min(now+3.8,p.reloadUntil));
  m.nextMove=until+1.15;
  return {...choice,threat:target,until,life:p.deaths,order:m.squad};
}

export function followDuelMove(p,move,input,speed=1){
  const dx=move.goal.x-p.x,dz=move.goal.z-p.z,d=Math.hypot(dx,dz);
  if(d<.35){input.crouch=true;return;}
  input.mx=(dx*Math.cos(input.yaw)+dz*Math.sin(input.yaw))/d*speed;
  input.mz=(dx*Math.sin(input.yaw)-dz*Math.cos(input.yaw))/d*speed;
}

// A teammate has already paid for recovery. Don't forfeit the last seconds
// of quiet by peeking out of good cover to shoot a distant lane unit.
export function waitForFieldAid(g,p,m,target){
  const move=m.duelMove;
  if(!p._aid || p.hp>AID.threshold || !move?.hidden || m.squad?.caller ||
     !['escort','cover'].includes(m.activity) || m.leavingTower || p.flashUntil>g.time ||
     distance(p,move.goal)>.5 || target && (target.kind!=='creep'||target.vanguard||distance(p,target)<10))return false;
  const since=Math.max(p.lastFired,p.lastDamaged);
  if(g.time-since<.75 || g.time-since>AID.quiet)return false;
  // Each retreat earns one bounded hold. Damage after it starts ends the
  // attempt instead of restarting the timer indefinitely.
  move.quietSince??=since;
  if(since!==move.quietSince)return false;
  move.until=Math.max(move.until,since+AID.quiet+.05);
  return true;
}
