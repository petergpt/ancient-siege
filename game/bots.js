import {laneEntrance} from './home-guard.js';
import {waitForMedic} from './care.js';
import {riverDuty} from './river-bots.js';
import {botBuybackEmergency,buybackRules} from './buyback.js';
import {assaultMatch} from './encounters.js';
import {AID,botAidOrders} from './field-aid.js';
import {commandBotSiege} from './siege-captain.js';
import {LANES, FOUNTAINS, heightAt, moveCapsule, canStand, laneAt, rayCover} from './map.js';
import {operatorRadius} from './neutrals.js';
import {assignment, isOrderSignal, routeToOrder, squadView, updateOrders} from './squad-orders.js';
import {walkable,roadRoute,projectLane,rejoinRoute,leavePocket} from './bot-routes.js';
import {loadoutEnabled} from './loadout-rules.js';
import {WEAPONS, KNIFE, UTILITIES, itemPrice, primaryTradeValue, sightClear, spottedAtImpact, visibleEntity, visibleCreep} from './combat.js';
import {lanePerks} from './assault-support.js';
import {HIRE} from './vanguard-hire.js';
import {quickDraw, burstBreak, duelFootwork, planDuelMove, followDuelMove, waitForFieldAid} from './bot-gunfight.js';
import {ancientGuard} from './bot-ancient-guard.js';
import {playFromDevice} from './bot-device-play.js';
import {checkFootsteps} from './echo-turns.js';
import {botBattleCry} from './bot-battle-cry.js';
import {vanguardDuty,leaveClosedTower} from './bot-vanguard.js';
import {campLane} from './camp-banner.js';
import {signatureUnlocked,rallyUnlocked} from './match-xp.js';
import {rallyTarget} from './reinforcements.js';
import {rallyRules} from './hero-talents.js';
import {refillGain,signatureRules} from './hero-signatures.js';
import {fieldAction} from './equipment-interaction.js';
import {SIEGE_RULES} from './siege.js';
import {midRush} from './tower-race.js';

// Bot memory contains observations and intended inputs only. Damage, purchases,
// objective channels and movement still go through the match simulation.
const brains = new WeakMap();
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
const angleDelta = (a, b) => Math.atan2(Math.sin(a-b), Math.cos(a-b));

export const BOT_DIFFICULTIES = Object.freeze({
  recruit: {decision:0.26, reaction:0.46, turn:3.1, aimError:0.085},
  regular: {decision:0.16, reaction:0.30, turn:4.2, aimError:0.047},
  veteran: {decision:0.11, reaction:0.20, turn:5.8, aimError:0.028}
});

function memory(player, seat) {
  let m = brains.get(player);
  if (!m) {
    m = {decisionAt:-Infinity, target:null, targetSince:0, seat,
      phase:(seat + 1) * 1.72841, goal:null, buyingAt:-Infinity,
      lastHeard:null};
    brains.set(player, m);
  }
  return m;
}

const assignments=['top','bottom','mid','top','bottom','mid'];
const laneNames=['top','mid','bottom'];
const rallySeats=[2,1,4];
const rallyAt=145;
const rushFormation={scout:2.9,quartermaster:1.45,warden:0,medic:-1.45,trickster:-2.9};
function eyes(p) {
  return {x:p.x,y:p.y+(p.crouched?1.06:1.62),z:p.z};
}
function aimAt(t) {
  let h=1;
  if (t.kind==='player') h=t.crouched?.81:1.23;
  else if (t.kind==='creep') h=t.type==='siege'?1.05:.75;
  else if (t.kind==='boss') h=t.type==='roshan'?2.1:1.5;
  else if (t.kind==='satchel') h=.18;
  else if (t.kind==='beacon') h=rallyRules.height*.8;
  return {x:t.x,y:(t.y??heightAt(t.x,t.z))+h,z:t.z};
}

// Scout and Medic keep one wing. Of the three seats that can later rally,
// one opens solo Mid and two take the opposite wing. Mix the side into
// the seed without consuming any of the match's random decisions.
function openingLane(g,p,seat,seed,side){
  const mixed=Math.imul(seed^(seed>>>16)^(p.team*0x85ebca6b),0x9e3779b1)>>>0;
  const mid=rallySeats[(mixed>>>16)%rallySeats.length];
  const pairWing=side?'bottom':'top',otherWing=side?'top':'bottom';
  const home=i=>i===mid?'mid':(i===0||i===3)?pairWing:otherWing;
  const usual=home(seat);
  if(g.time>=60 || !g.players.some(q=>q.team===p.team && !q.bot))return usual;

  // A human can take the solo seat or call two companions elsewhere.
  // Keep those volunteers, then send only duplicate escorts to empty
  // roads in stable seat order. Never redistribute an automatic response.
  const covered=new Set(),free=[];
  for(let i=0;i<g.players.length;i++){
    const q=g.players[i];
    if(q.team!==p.team || !q.bot)continue;
    const order=assignment(g,q);
    if(order){
      if(!order.caller || !order.lane)return usual;
      covered.add(order.lane);
    }else free.push({q,lane:home(q._teamSeat??i%5)});
  }
  const extra=[];
  for(const {q,lane} of free){
    if(covered.has(lane))extra.push(q);
    else covered.add(lane);
  }
  const rank=extra.indexOf(p);
  if(rank<0)return usual;
  return laneNames.filter(lane=>!covered.has(lane))[rank]??usual;
}

function lanePlan(g,p,seat) {
  const structures=g.structures.filter(s=>s.team!==p.team && s.tier!==4);
  const down=Object.fromEntries(laneNames.map(name=>[name,structures.filter(s=>s.lane===name && s.hp<=0).length]));
  const seed=(g.options?.seed??70142)>>>0;
  const side=(Math.imul(seed+13*p.team,2654435761)>>>0)%2;
  const assigned=assignments[seat];
  let lane=side && assigned!=='mid'?(assigned==='top'?'bottom':'top'):assigned;
  if(g.time<=rallyAt && assaultMatch(g.options))lane=openingLane(g,p,seat,seed,side);
  const enemy=g.sockets.find(s=>s.team!==p.team);
  if(enemy?.exposed){
    const clear=laneNames.filter(l=>down[l]===5);
    if(clear.length && !clear.includes(lane)) return clear[seat%clear.length];
  }
  // Three seats rally on the furthest breach. After both barracks fall,
  // the usual Medic seat joins them. Its wing partner keeps the old road.
  // A squad order or an emergency can still redirect either player.
  const support=seat===3 && assaultMatch(g.options) && laneNames.some(l=>down[l]===5);
  if (g.time>rallyAt && (rallySeats.includes(seat)||support)) {
    const cycle=Math.max(0,Math.floor((g.time-rallyAt)/210));
    // Pick a side's initial rally lane from the match seed. Deterministic
    // rotations let a replay reproduce the same timing on either terrain.
    const pref=laneNames[(seed+cycle+p.team*2)%3];
    lane=laneNames.reduce((best,next)=>down[next]>down[best]?next:best,pref);
  }
  return lane;
}

function closest(from,items,radius,test) {
  let best=null,min=radius;
  for (const e of items) {
    const d=distance(from,e);
    if (d<min && test(e,d)) {best=e;min=d;}
  }
  return best;
}

function visible(g,p,t,cone) {
  const yaw=Math.atan2(t.x-p.x,p.z-t.z);
  if (cone && Math.abs(angleDelta(yaw,p.yaw))>1.18) return false;
  const from=eyes(p),to=aimAt(t);
  if (t.kind==='structure') {
    const dx=to.x-from.x, dy=to.y-from.y,dz=to.z-from.z;
    const len=Math.hypot(dx,dy,dz);
    const hit=rayCover(from,{x:dx/len,y:dy/len,z:dz/len},len,g.structures);
    if((t.type==='ancient' ? hit?.id : hit?.buildingId)!==t.id) return false;
    const ratio=Math.max(0,hit.distance-.06)/len;
    return sightClear(g,from,{x:from.x+dx*ratio,y:from.y+dy*ratio,z:from.z+dz*ratio});
  }
  return sightClear(g,from,to);
}

// At an open post, remove the large escort holding the shield down first.
// The public window alone never reveals the escort or turns the bot around.
function visibleInvader(g,p,post,radius){
  if(post?.shieldOpen && p.flashUntil<=g.time){
    return closest(p,g.creeps,radius,c=>c.team!==p.team && c.vanguard && c.hp>0 &&
      distance(c,post)<=SIEGE_RULES.escort && visible(g,p,c,true) && visibleCreep(g,p,c));
  }
}

function opponentInSight(g,p,armedHome) {
  if (p.flashUntil>g.time) return null;
  const requirePose=armedHome||g.options.mode==='duel'||lanePerks(g.options);
  return closest(p,g.players,38,(e)=>e.hp>0 && e.team!==p.team && visible(g,p,e,true) &&
    (!requirePose || visibleEntity(g,p,e)));
}

// A distant gunshot gives a coarse direction. Only a personally sighted body,
// distinct from other visible opponents in that direction, can draw return fire.
export function noticeTowerAttackerHit(g,p,source,weapon) {
  const m=brains.get(p);
  if(!m || !['regular','ancient-assault'].includes(g.options.variant??'regular') || !['practice','private','unranked'].includes(g.options.mode) ||
    !source || source.kind!=='player' || source.team===p.team || source.hp<=0 || !Object.hasOwn(WEAPONS,weapon))return;
  const shootingTower=m.target?.type==='tower' && g.time-p.lastFired<=.65;
  if(!shootingTower && !(m.returnFire?.id===source.id && m.returnFire.until>g.time))return;
  if(distance(p,source)>60 || !spottedAtImpact(g,p,source))return;
  const sector=t=>Math.round(Math.atan2(t.x-p.x,t.z-p.z)/(Math.PI/4));
  const bearing=sector(source);
  if(g.players.some(q=>q!==source && q.team!==p.team && q.hp>0 && distance(p,q)<=60 &&
    (sector(q)-bearing)%8===0 && spottedAtImpact(g,p,q)))return;
  m.returnFire={id:source.id,until:g.time+2};
}

function visibleReturnTarget(g,p,m) {
  if(!m.returnFire)return null;
  const rival=g.players.find(q=>q.id===m.returnFire.id);
  if(m.returnFire.until>g.time && rival?.hp>0 && rival.connected!==false && distance(p,rival)<=60 &&
    spottedAtImpact(g,p,rival))return rival;
  if(m.target?.id===m.returnFire.id)m.target=null;
  m.returnFire=null;
  return null;
}

function perceiveSignals(g,p,m,armedHome) {
  // A socket's map position is public. A local mechanical sound can turn a
  // defender toward it without disclosing the operator performing the action.
  for(let i=g.events.length-1;i>=0;i--){
    const e=g.events[i];
    if(e.t<g.time-.4)break;
    if(e.type!=='plant_start' && e.type!=='defuse_start')continue;
    const team=e.type==='plant_start'?p.team:1-p.team;
    const site=g.sockets.find(s=>s.team===team);
    const nearby=site && (e.socket?e.socket===site.id:Math.hypot(e.x-site.x,e.z-site.z)<7);
    if(nearby && e.team!==p.team && distance(p,site)<=12){
      m.contest={socket:site.id,until:e.t+(e.type==='plant_start'?4:5)};
      break;
    }
  }
  // Sample recent public team pings and locally audible gunfire only. Use a
  // fixed point for sound memory so an unseen moving opponent is never tracked.
  for (let i=g.events.length-1;i>=0;i--) {
    const e=g.events[i];
    if (e.t<g.time-.4) break;
    if (!Number.isFinite(e.x) || !Number.isFinite(e.z)) continue;
    if (e.type==='ping' && e.team===p.team && distance(p,e)<70) {
      // Orders belong to the responding pair, never the entire team.
      if(isOrderSignal(e))continue;
      if(e.label==='Need ammo'){
        if(p.role==='quartermaster' && e.inputSeq!==undefined && e.actor!==p.id && distance(p,e)<=22 && e.id>(m.lastSupplyPing??0)){
          m.lastSupplyPing=e.id;
          const caller=g.players.find(ally=>ally.id===e.actor);
          if(caller?.hp>0)m.supplyCall={x:e.x,z:e.z,actor:e.actor,life:caller.deaths,until:e.t+7};
        }
        continue;
      }
      m.ping={x:e.x,z:e.z,until:e.t+9};
      break;
    }
    if (e.type==='shot') {
      const actor=g.players.find(a=>a.id===e.actor);
      if(!actor || actor.team===p.team)continue;
      const metres=distance(p,e);
      const range=Math.max(3,Math.round(metres/5)*5);
      // A nearby ally's shot is identified. A concealed rival's shot reaches
      // the defender as an anonymous five-metre band and 45-degree bearing.
      const preciseNear=metres<21;
      if(!preciseNear && (range>=21 || visibleEntity(g,p,actor)))continue;
      const bearing=Math.round(Math.atan2(e.x-p.x,e.z-p.z)/(Math.PI/4))*Math.PI/4;
      const report={x:p.x+range*Math.sin(bearing),z:p.z+range*Math.cos(bearing),until:e.t+1.1};
      // Remember this personally audible band before a possible arm, too.
      if(!m.defenseHeard || report.until>m.defenseHeard.until)m.defenseHeard=report;
      if(preciseNear || armedHome){m.lastHeard=report;break;}
    }
  }
  if(armedHome)m.lastHeard=m.defenseHeard;
}

// Only an armed home socket justifies spending the operator's personal Recall.
// Reuse a surveyed path until the operator advances, respawns or travels.
function defensiveRecall(g,p,m,home,enemy) {
  if(enemy || p.flashUntil>g.time || p.lastDamaged>g.time-2 || m.lastHeard?.until>g.time ||
     p.siegeChannel || p.toolChannel || p.rearmUntil>g.time)return false;
  const action=fieldAction(g,{x:p.x,z:p.z,recallUntil:p.recallUntil,input:{recall:true}},WEAPONS,false);
  if(!action)return false;
  // The channel is a stationary commitment. A visible tower or close engaged
  // wave and the operator's own damage/hearing can make this position unsafe.
  if(g.structures.some(b=>b.team!==p.team && b.type==='tower' && b.hp>0 &&
       distance(p,b)<=SIEGE_RULES.towerRange && visible(g,p,b,false)) ||
     g.creeps.some(c=>c.team!==p.team && c.hp>0 && c.type!=='siege' &&
       distance(p,c)<=(c.type==='ranged'?12:4) && visible(g,p,c,true) && visibleCreep(g,p,c)))return false;
  const channel=p.fieldChannel?.action==='recall'?p.fieldChannel:null;
  if(channel)return true;
  const fountain=FOUNTAINS[p.team];
  let estimate=m.homeEstimate;
  if(!estimate || estimate.arm!==home.armedAt || distance(p,estimate)>5) {
    const length=(from)=>{
      let at=from,metres=0;
      for(const next of roadRoute(from,home,g.structures,p.team)){
        metres+=distance(at,next);at=next;
      }
      return metres;
    };
    estimate=m.homeEstimate={arm:home.armedAt,x:p.x,z:p.z,walk:length(p),
      exit:estimate?.arm===home.armedAt?estimate.exit:length(fountain)};
  }
  const timeToReach=home.fuseEnd-g.time-SIEGE_RULES.defuse;
  // Allow one second for braking, turns and aligning Interact. Credit a live
  // haste only for distance it can actually save before it expires.
  const walk=(estimate.walk-distance(p,estimate)-SIEGE_RULES.socketReach)/4.8;
  const hasteSaving=Math.min(Math.max(0,(p.hasteUntil||0)-g.time),Math.max(0,walk)/1.12)*.12;
  const viaFountain=action.duration+estimate.exit/4.8+1;
  return walk-hasteSaving+1>timeToReach && viaFountain<=timeToReach;
}

function defendOrPlant(g,p,m,enemy) {
  m.recallHome=false;
  const home=g.sockets.find(s=>s.team===p.team);
  const away=g.sockets.find(s=>s.team!==p.team);
  if (home?.armedAt!=null) {
    if (!home.channel || home.channel.playerId===p.id) {
      m.recallHome=defensiveRecall(g,p,m,home,enemy);
      return {goal:home,activity:'defuse'};
    }
    return guard(g,home,m,p);
  }
  if(m.contest?.until>g.time){
    const site=m.contest.socket===home?.id?home:away;
    if(site && (site.team===p.team?site.exposed && site.armedAt==null:site.armedAt!=null))
      return {goal:site,watch:site,activity:'interrupt'};
  }
  if (away?.armedAt!=null) {
    return guard(g,away,m,p);
  }
  const defender=ancientGuard(g,p,home);
  if(defender){
    if(!enemy && p.flashUntil<=g.time)defender.target=
      visibleInvader(g,p,home,27) || closest(p,g.creeps,27,c=>c.team!==p.team && c.hp>0 &&
        distance(c,home)<23 && visible(g,p,c,true) && visibleCreep(g,p,c));
    return defender;
  }
  if (away?.exposed && (away.shieldOpen || away.channel?.playerId===p.id)) {
    if(away._ancientHull){
      const core=away._ancientHull;
      const target=distance(p,core)<=SIEGE_RULES.gunReach && visible(g,p,core,false) ? {...core,hp:away.ancientHp} : null;
      return {goal:away,activity:'attack-ancient',target,watch:core};
    }
    if(away.channel && away.channel.playerId!==p.id) return guard(g,away,m,p);
    return {goal:away,activity:'plant'};
  }
  const danger=g.structures.filter(s=>s.team===p.team && s.hp>0 && s.shieldOpen &&
    (s.tier>=3 || s.type==='barracks')).sort((a,b)=>b.tier-a.tier || a.hp/a.maxHp-b.hp/b.maxHp)[0];
  if (danger) {
    const cover=g.players.filter(a=>a.team===p.team && a.hp>0).sort((a,b)=>distance(a,danger)-distance(b,danger)).slice(0,2);
    if (cover.some(a=>a.id===p.id)) {
      const path=LANES[danger.lane],at=projectLane(path,danger),side=p.team===0?1:-1;
      const goal=laneAt(path,at.progress-side*8,(m.seat%2?2:-2));
      const target=visibleInvader(g,p,danger,27) ||
        closest(p,g.creeps,27,c=>c.team!==p.team && c.hp>0 && distance(c,danger)<23 && visible(g,p,c,true));
      return {goal,target,activity:'defend',watch:danger};
    }
  }
  return null;
}

function guard(g,socket,m,p) {
  // The breaching team covers the socket itself from the approach they
  // cleared. A circular formation used to place allies behind the Ancient
  // or inside a wall facing away from a defuser.
  if(socket.team!==p.team){
    if(m.post?.socket!==socket || m.post.life!==p.deaths){
      const home=FOUNTAINS[socket.team];
      const outward=Math.atan2(socket.z-home.z,socket.x-home.x);
      const slot=[-.94,.94,0,-.48,.48,1.3][m.seat];
      for(const turn of [slot,slot*.65,0,-slot]){
        const r=m.seat===2?4.5:7.5,angle=outward+turn;
        const goal={x:socket.x+r*Math.cos(angle),z:socket.z+r*Math.sin(angle)};
        if(!canStand(goal.x,goal.z,.38,g.structures,p.team)||!walkable(socket,goal,g.structures,p.team))continue;
        m.post={socket,life:p.deaths,goal};break;
      }
    }
    if(m.post?.socket===socket && m.post.life===p.deaths)return {goal:m.post.goal,activity:'guard',watch:socket};
  }
  const a=m.seat*1.2566;
  return {goal:{x:socket.x+7*Math.cos(a),z:socket.z+7*Math.sin(a)},activity:'guard',
    watch:FOUNTAINS[1-p.team]};
}

const outerReach=48; // Ten seconds of ordinary running on a clear road.
function outerRoute(g,p,tower) {
  const range=distance(p,tower);
  if(range<.01 || range>outerReach)return null;
  const dx=(p.x-tower.x)/range,dz=(p.z-tower.z)/range;
  // Approach a flank with room beside the footprint to see out along the lane.
  for(const flank of [6,-6]){
    const post={x:tower.x+2*dx+flank*dz,z:tower.z+2*dz-flank*dx};
    if(!canStand(post.x,post.z,.37,g.structures,p.team))continue;
    const route=roadRoute(p,post,g.structures,p.team);
    let previous=p,metres=0;
    const reachable=route.every(next=>{
      metres+=distance(previous,next);
      const clear=metres<=outerReach && walkable(previous,next,g.structures,p.team);
      previous=next;
      return clear;
    });
    if(reachable)return route;
  }
  return null;
}

function outerDefense(g,p,m,lane,enemy,priorTask) {
  const tower=g.siegeLanes[p.team][lane].towers[0],seen=m.outerSeen;
  if(!tower || tower.hp<=0 || p.connected===false || p.flashUntil>g.time){
    m.outerSeen=null;m.outerDuty=null;return null;
  }
  const fresh=seen?.id===tower.id && seen.life===p.deaths && g.time>seen.at && g.time-seen.at<=.5;
  const hit=fresh && tower.shieldOpen && tower.hp<seen.hp;
  m.outerSeen={id:tower.id,hp:tower.hp,at:g.time,life:p.deaths};
  const busy=priorTask || p.siegeChannel || p.fieldChannel || p.toolChannel || p.rearmUntil>g.time ||
    p.protectionUntil>g.time || p.dressingUntil>g.time || m.ping?.until>g.time ||
    g.sockets.some(s=>s.exposed || s.armedAt!=null) ||
    g.structures.some(s=>s.team===p.team && (s.tier>=3 || s.type==='barracks') && s.hp>0 && s.shieldOpen);
  if(!fresh || busy || p.hp<32 || !(p.primary?.mag || p.sidearm?.mag)){
    m.outerDuty=null;return null;
  }
  let duty=m.outerDuty;
  if(duty && (duty.towerId!==tower.id || duty.until<=g.time))duty=m.outerDuty=null;
  if(!duty){
    if(!hit || enemy || m.target?.kind==='player' || m.target?.kind==='structure' ||
       p.lastOperatorDamage>g.time-2 || m.lastHeard?.until>g.time ||
       projectLane(LANES[lane],p).distance>12 ||
       g.players.some(q=>q!==p && q.team===p.team && q.bot && q.hp>0 && brains.get(q)?.outerDuty?.until>g.time))return null;
    const route=outerRoute(g,p,tower);
    if(!route)return null;
    duty=m.outerDuty={towerId:tower.id,route,leg:0,until:g.time+10};
  }
  while(duty.leg<duty.route.length-1 && distance(p,duty.route[duty.leg])<1.05)duty.leg++;
  const target=closest(p,g.creeps,25,c=>c.team!==p.team && c.lane===lane && c.hp>0 &&
    distance(c,tower)<23 && visible(g,p,c,true) && visibleCreep(g,p,c));
  return {activity:'outer-defense',goal:duty.route[duty.leg],watch:g.siegeLanes[1-p.team][lane].towers[0],target};
}

// Coordinate a squad from public spawn announcements and allied comms. Keep
// at least one operator on lane coverage, abandon if too few rifles survive.
const raidPlans=new WeakMap();
function canFinishRaid(g,p,boss){
  const gun=p.primary;
  return p.hp>0 && gun?.mag>0 && boss.hp>0 && boss.hp<=gun.mag*WEAPONS[gun.id].torso*.75 &&
    distance(p,{x:boss.homeX,z:boss.homeZ})<9.8 && visible(g,p,boss,false);
}
function bossCall(g,team) {
  let plans=raidPlans.get(g);
  if (!plans) {plans=[{},{}];raidPlans.set(g,plans);}
  const call=plans[team];
  if (call.site && call.until>g.time) {
    const boss=g.field.find(b=>b.kind==='boss' && b.id===call.site && b.state!=='travel');
    const members=g.players.filter(p=>call.seats.includes(p.id));
    const ready=members.filter(p=>p.hp>=32 && p.primary && p.primary.mag+p.primary.reserve>=4);
    if(boss && (ready.length>=2 || call.started && members.some(p=>canFinishRaid(g,p,boss))))return call;
    call.until=0;
  }
  if(g.time<480 || g.time<(call.next??0)) return null;
  call.next=g.time+3;
  const bosses=g.field.filter(b=>b.kind==='boss' && b.state!=='travel');
  const preference=(Math.floor(g.time/120)+team)%2===0?'roshan':'tormentor';
  const boss=bosses.find(b=>b.type===preference)||bosses[0];
  if(!boss) return null;
  const anchor={x:boss.homeX??boss.x,z:boss.homeZ??boss.z};
  const crew=g.players.filter(p=>p.team===team && p.hp>=60 && p.primary &&
    p.primary.mag+p.primary.reserve>28).map(p=>({
      p, travel:distance(p,anchor),
      supply:(p.primary.mag+p.primary.reserve)*WEAPONS[p.primary.id].torso
    }));
  // A full health rifle close to the entrance can arrive and sustain fire.
  // A fourth volunteer joins Roshan if already nearby, leaving one lane guard.
  crew.sort((a,b)=>(a.travel-b.travel)+(b.p.hp-a.p.hp)*.25+(Math.min(b.supply,4000)-Math.min(a.supply,4000))*.008);
  if(crew.length<3 || crew[1].travel>130)return null;
  const slots=crew.slice(0,3);
  if(boss.type==='roshan' && crew[3]?.travel<85)slots.push(crew[3]);
  const supply=slots.reduce((sum,slot)=>sum+slot.supply,0);
  if(supply<(boss.type==='roshan'?9000:3900))return null;
  call.meetBy=null;call.started=false;call.site=boss.id;call.seats=slots.map(({p})=>p.id);call.until=g.time+95;call.next=g.time+160;
  return call;
}

function fieldDuty(g,p,m,enemy,order) {
  if(!enemy){
    // Teammates may hold still for the dressing they already see channeling
    // on them. An exposed device or a newly sighted opponent takes priority.
    const attending=g.players.find(q=>q.team===p.team && q.id!==p.id && q.hp>0 &&
      q.toolChannel?.kind==='medic' && q.toolChannel.target===p.id && distance(q,p)<=3);
    if(attending)return {activity:'cover',goal:p,watch:attending};
    if(p.role==='medic' && p.toolReadyAt<=g.time && (p.lastDamaged??-Infinity)<=g.time-4){
      const patient=closest(p,g.players,5,(q,d)=>q.id!==p.id && q.team===p.team && q.hp>0 && q.hp<=70 &&
        (q.lastDamaged??-Infinity)<=g.time-4 && visible(g,p,q,false) && (d<2.65 || walkable(p,q,g.structures)));
      if(patient)return {activity:'dress',goal:patient,watch:patient};
    }
  }
  const request=m.supplyCall;
  if(request && request.until>g.time && !enemy && p.toolReadyAt<=g.time && !(p.flashUntil>g.time)){
    const caller=g.players.find(q=>q.id===request.actor && q.team===p.team && q.hp>0 && q.connected!==false && q.deaths===request.life);
    const supplied=g.effects.some(e=>e.kind==='satchel' && e.team===p.team && e.hp>0 &&
      e.ends>g.time+1 && distance(e,request)<=3);
    if(!caller || supplied)m.supplyCall=null;
    else if(distance(p,request)>2.25)return {goal:request,activity:'meet-supply'};
    else if(distance(caller,p)<=2.5 && visible(g,p,caller,false)){
      return {goal:caller,activity:'deliver-supply'};
    }else m.supplyCall=null;
  }
  const gun=p.primary;
  if(m.satchel?.ends<=g.time)m.satchel=null;
  if(m.satchel && g.events.some(e=>e.type==='resupply' && e.actor===p.id && e.id>m.satchel.after)){
    m.usedSatchel=m.satchel.id;
    m.satchel=null;
  }
  if(!enemy && gun && gun.reserve<=WEAPONS[gun.id].reserve-WEAPONS[gun.id].mag){
    // The receiver sees the bag and receives its own resupply confirmation.
    // A used bag stays on the ground for the rest of the squad.
    const bag=closest(p,g.effects,6,(e,d)=>e.kind==='satchel' && e.team===p.team &&
      e.id!==m.usedSatchel && e.ends>g.time+.8 && e.hp>0 &&
      visible(g,p,e,d>1.6) && (d<1.48 || walkable(p,e,g.structures)));
    if(bag){
      if(m.satchel?.id!==bag.id)m.satchel={id:bag.id,after:g.events.at(-1)?.id??0,ends:bag.ends};
      return {goal:bag,activity:'pickup'};
    }
  }
  if (!enemy && (!p.primary || p.primary.mag+p.primary.reserve===0)) {
    const drop=closest(p,g.effects,9,e=>e.kind==='drop' && e.gun && e.gun.mag+e.gun.reserve>0 && visible(g,p,e,false));
    if(drop) return {goal:drop,activity:'pickup'};
  }
  const pickup=closest(p,g.field,16,e=>e.kind==='pickup' &&
    (e.type==='aegis'||e.type==='horn'||(!enemy && e.type==='ammo' && (p.primary?.reserve??20)<16)) &&
    visible(g,p,e,false));
  if (pickup && !enemy) return {activity:'pickup',goal:pickup};
  if (enemy || !p.primary || p.primary.mag+p.primary.reserve===0 || order?.caller) return null;
  const call=bossCall(g,p.team);
  if (!call || !call.seats.includes(p.id)) return null;
  const boss=g.field.find(e=>e.id===call.site && e.kind==='boss' && e.hp!==0 && e.state!=='travel');
  if (!boss || (p.hp<32 || p.primary.mag+p.primary.reserve<4) && !canFinishRaid(g,p,boss))return null;
  const angle=m.seat*1.72+p.team*Math.PI;
  const home={x:boss.homeX,z:boss.homeZ};
  const dodge=boss.type==='tormentor' && boss.windup==='pulse' && distance(p,home)<11.5 && visible(g,p,boss,false);
  const radius=boss.type==='tormentor'?8.8:8;
  const key=boss.id+'-'+boss.pit+'-'+call.until;
  if(m.raidKey!==key || (m.lastRaidAt??0)<g.time-7){
    const offsets=[0,.39,-.39,.79,-.79,1.18,-1.18,1.57,-1.57,1.96,-1.96,2.36,-2.36,2.75,-2.75,Math.PI];
    let position=home;
    for(const offset of offsets){
      const candidate={x:home.x+Math.cos(angle+offset)*radius,z:home.z+Math.sin(angle+offset)*radius};
      if(!walkable(home,candidate,g.structures))continue;
      const eye={...candidate,y:heightAt(candidate.x,candidate.z)+1.62};
      if(sightClear(g,eye,{...home,y:heightAt(home.x,home.z)+2.1})){position=candidate;break;}
    }
    m.raidRoute=roadRoute(p,position,g.structures);m.raidKey=key;m.raidLeg=0;
  }
  m.lastRaidAt=g.time;
  while(m.raidLeg<m.raidRoute.length-1 && distance(p,m.raidRoute[m.raidLeg])<1.05)m.raidLeg++;
  let goal=m.raidRoute[m.raidLeg];
  if(dodge){const a=Math.atan2(p.z-home.z,p.x-home.x);goal={x:home.x+Math.cos(a)*11.2,z:home.z+Math.sin(a)*11.2};}
  const inPit=distance(p,home)<9.6;
  const visibleBoss=inPit && visible(g,p,boss,false);
  const allies=g.players.filter(a=>call.seats.includes(a.id) && a.hp>0 && distance(a,home)<11);
  if(allies.length>=3 || visibleBoss && boss.state==='engaged')call.started=true;
  // Avoid a full raid timeout spent waiting at an empty pit entrance.
  // Regroup on the lane if the third volunteer never reaches the meeting.
  if(inPit && !call.started){
    call.meetBy??=g.time+16;
    if(g.time>=call.meetBy){call.until=g.time;return null;}
  }
  const reach=boss.windup==='slam'?7:4.7;
  const risk=boss.type==='roshan' && visibleBoss && distance(p,boss)<reach;
  if(risk){
    // Search short covered steps around the observable tell. Scoring the
    // endpoint keeps the threatened operator inside the damage boundary.
    let best=-Infinity;
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8,escape={x:p.x+2.8*Math.cos(a),z:p.z+2.8*Math.sin(a)};
      if(distance(escape,home)>9.75 || !walkable(p,escape,g.structures))continue;
      const score=distance(escape,boss);
      if(score>best){goal=escape;best=score;}
    }
  }
  const activity=risk || inPit && distance(p,goal)>1.8?'kite':'boss';
  return {goal,watch:boss,target:!dodge && visibleBoss && call.started ? boss:null,activity};
}

// A Scout can widen a teammate's firing angle against a rival already in
// the Scout's own sights. Read the ally's visible pose and a real gunshot;
// neither a teammate's private target nor a bullet endpoint is needed.
function scoutSupportAngle(g,p,m,rival) {
  if(!visibleEntity(g,p,rival) || g.time<(m.nextSupportAt??0))return;
  const partner=closest(p,g.players,18,ally=>{
    if(ally===p || ally.team!==p.team || ally.hp<=0 || ally.connected===false ||
       ally.slot==='knife' || ally.lastFired<g.time-.5 || !visible(g,p,ally,false))return false;
    const eye=eyes(ally),point=aimAt(rival),d=distance(ally,rival);
    const yaw=Math.atan2(point.x-eye.x,eye.z-point.z);
    const pitch=Math.atan2(point.y-eye.y,d);
    return d>1 && Math.abs(angleDelta(yaw,ally.yaw))<=.16 && Math.abs(pitch-ally.pitch)<=.13 &&
      g.events.some(e=>e.type==='shot' && e.actor===ally.id && e.t===ally.lastFired);
  });
  if(!partner)return;
  const d=distance(partner,rival),nx=(rival.z-partner.z)/d,nz=(partner.x-rival.x)/d;
  const side=(p.x-partner.x)*nx+(p.z-partner.z)*nz;
  const away=Math.sign(side)||(p.team===0?1:-1);
  for(const sign of [away,-away]){
    const offset=3.2*sign;
    if(Math.abs(side+offset)<=Math.abs(side))continue;
    const goal={x:p.x+nx*offset,z:p.z+nz*offset};
    if(!canStand(goal.x,goal.z,.38,g.structures,p.team)||!walkable(p,goal,g.structures,p.team))continue;
    const eye={...goal,y:heightAt(goal.x,goal.z)+(p.crouched?1.06:1.62)};
    if(!sightClear(g,eye,aimAt(rival)))continue;
    const until=g.time+1.5;
    m.nextSupportAt=until+1.5;
    return {partner:partner.id,opponent:rival.id,goal,until};
  }
}

function keepScoutAngle(g,p,angle){
  if(g.time>=angle.until || p.flashUntil>g.time)return false;
  const ally=g.players.find(q=>q.id===angle.partner),rival=g.players.find(q=>q.id===angle.opponent);
  return ally?.hp>0 && ally.connected!==false && distance(p,ally)<=18 && visible(g,p,ally,false) &&
    rival?.hp>0 && rival.connected!==false && visibleEntity(g,p,rival,38) && visible(g,p,rival,true);
}

// With two escorts at an open inner post, leave the closer one on the
// building. Its partner can contest the approach. Break ties by seat ID
// so the rear escort stays free even if everyone sees the same defender.
function pressInner(g,p,post,enemy) {
  if(post.tier!==4 || !assaultMatch(g.options) || p.hp<35 ||
     p.lastDamaged>g.time-1 || distance(p,enemy)<=12)return false;
  const here=distance(p,post);
  return g.players.some(a=>{
    if(a===p || a.team!==p.team || a.hp<=0 || a.connected===false || distance(a,p)>10)return false;
    const there=distance(a,post);
    return there<=SIEGE_RULES.gunReach && (there>here || there===here && a.id>p.id);
  });
}

// Take a short opportunity on the way back to the lane. The camp itself
// is public, but never turn towards an unseen pack or look up its timer.
function bannerCamp(g,p,m,lane){
  if(!assaultMatch(g.options) || g.time<60 || p.flashUntil>g.time || p.recallUntil>g.time ||
     p.lastOperatorDamage>g.time-4 || m.lastHeard?.until>g.time || !p.primary)return;
  const trip=m.camp?.life===p.deaths && m.camp.until>g.time?m.camp:null;
  if(p.hp<(trip?50:80) || (!trip && (m.nextCamp>g.time ||
     g.creeps.some(c=>c.team===p.team && c.hp>0 && distance(p,c)<10) ||
     g.structures.some(t=>t.hp>0 && distance(p,t)<26 && (t.shieldOpen || t.team!==p.team)))))return;
  const available=c=>c.kind==='neutral' && c.type==='medium' && c.hp>0 &&
    (trip?c.siteId===trip.site:c.state==='idle') && visible(g,p,c,true) && visibleEntity(g,p,c,14);
  const prior=trip && g.field.find(c=>c.id===m.target?.id && available(c));
  const target=prior || closest(p,g.field,14,available);
  if(!target)return;
  const site=g.field.find(s=>s.id===target.siteId);
  if(!site || campLane(site)!==lane || distance(p,site)>14 ||
     g.players.some(a=>a.team===p.team && !a.bot && a.hp>0 && a.connected && distance(a,site)<18))return;
  if(!trip){
    m.camp={site:site.id,life:p.deaths,until:g.time+9};
    m.nextCamp=g.time+24;
  }
  return target;
}

function observe(g,m,target){
  if (!m.target || !target || m.target.id!==target.id) m.targetSince=g.time;
  m.target=target && {id:target.id,kind:target.kind,type:target.type,team:target.team,
    x:target.x,y:target.y,z:target.z,hp:target.hp,crouched:target.crouched,reloadUntil:target.reloadUntil,vanguard:target.vanguard};
}

const riverCentre=laneAt(LANES.mid,92);
function chooseDuel(g,p,m){
  observe(g,m,opponentInSight(g,p,false));
  m.activity='escort';
  m.lane='mid';
  if(m.target)m.contact={x:m.target.x,z:m.target.z,until:g.time+2.3};
  // Sweep the river after checking the last sighting. No pointer to the
  // opponent survives a lost contact, and no tower pulls the duel off Mid.
  const recent=m.contact?.until>g.time;
  m.goal=recent?m.contact:riverCentre;
  m.watch=null;
  if(distance(p,m.goal)<3){
    const bearing=m.phase+g.time*1.8;
    m.watch={x:p.x+Math.sin(bearing)*6,z:p.z-Math.cos(bearing)*6};
  }
}

function choose(g,p,m,rival) {
  if(g.options.mode==='duel')return chooseDuel(g,p,m);
  const armedHome=g.sockets.some(s=>s.team===p.team && s.armedAt!=null);
  const enemy=opponentInSight(g,p,armedHome)||rival;
  perceiveSignals(g,p,m,armedHome);
  const order=assignment(g,p);
  let siege=defendOrPlant(g,p,m,enemy);
  // An explicit home call can split a base race. Only its assigned volunteers
  // leave the automatic attack. Other emergencies and field treatment stand.
  if(order?.home&&(siege?.activity==='attack-ancient'||siege?.activity==='defend'&&siege.watch===order.point))siege=null;
  let priority=siege||fieldDuty(g,p,m,enemy,order);
  // A drop can outlive the wave that made its approach safe. Check the
  // whole short walk so even a pickup beyond the tower won't lure us in.
  if(priority?.activity==='pickup' && lanePerks(g.options)){
    const path=[p,priority.goal];
    if(g.structures.some(t=>t.type==='tower' && t.hp>0 && t.team!==p.team && !t.shieldOpen &&
       projectLane(path,t).distance<=SIEGE_RULES.towerRange+.5))priority=null;
  }
  const singleLane=midRush(g.options);
  let lane=singleLane?'mid':order?.lane??lanePlan(g,p,m.seat);
  // In a short race, another cross-map rotation can consume an entire
  // wave. After a quiet wave, finish the road we reached. Take new orders,
  // respond to emergencies and reconsider our default after respawning.
  if(!singleLane && g.options.variant==='tower-race' && g.time>rallyAt){
    if(order?.caller)m.raceRoad=null;
    if(!order){
      if(m.raceRoad?.life===p.deaths && m.raceRoad.team===p.team)lane=m.raceRoad.lane;
      else if(g.time-Math.max(p.lastDamaged,p.lastFired)>30 && projectLane(LANES[lane],p).distance>35){
        const nearby=laneNames.find(key=>projectLane(LANES[key],p).distance<10);
        if(nearby){
          m.raceRoad={life:p.deaths,team:p.team,lane:nearby};
          lane=nearby;
        }
      }
    }
  }
  const outer=g.options?.variant==='lane-camp' && ['practice','private','unranked'].includes(g.options.mode) &&
    outerDefense(g,p,m,lane,enemy,priority||order);
  const river=g.riverBell&&riverDuty(g,p,priority||outer||order,enemy);
  const task=priority||outer||river;
  const vanguard=!singleLane && vanguardDuty(g,p,task||order||m.ping?.until>g.time,enemy);
  if(vanguard)lane=vanguard.lane;
  m.squad=!task || (task.activity==='defend' && task.watch===order?.point) ||
    (task.activity==='attack-ancient' && task.goal===order?.point)?order:null;
  if(!m.squad)m.squadRoute=null;
  m.lane=lane;
  const crossing=m.escortBend,prior=m.escortStep;
  m.escortStep=null;
  m.escortBend=null;
  let target=enemy,goal,activity,watch=null;
  if(outer && target && !visibleEntity(g,p,target))target=null;
  if (task) {
    ({goal,activity,watch}=task);
    target=target||task.target;
    if(task.activity==='interrupt'){
      const operator=closest(p,g.players,24,e=>e.hp>0 && e.team!==p.team &&
        distance(e,goal)<2.4 && visible(g,p,e,true));
      if(operator)target=operator;
    }
    if (task.goal.channel?.playerId===p.id) target=null;
    if (task.activity==='defuse' && distance(p,goal)<1.35 && g.time>goal.fuseEnd-7) target=null;
  } else if(order && order.kind!=='push'){
    goal=routeToOrder(g,p,m,order);
    activity='rally';
    const facing=order.kind==='group'?order.caller:order.point;
    watch=order.kind==='group'?{x:facing.x+12*Math.sin(facing.yaw),z:facing.z-12*Math.cos(facing.yaw)}:
      order.home?laneEntrance(g.structures,p.team,order.lane):order.kind==='defend'?g.sockets[1-p.team]:order.point;
    if(!target && !(p.flashUntil>g.time)){
      if(order.kind==='defend')target=visibleInvader(g,p,order.point,25);
      if(!target)target=closest(p,g.creeps,25,c=>c.team!==p.team && c.hp>0 && visible(g,p,c,true) && visibleCreep(g,p,c));
      if(!target && order.kind==='group')target=closest(p,g.field,17,c=>
        c.kind==='neutral' && c.hp>0 && c.state==='engaged' && distance(c,order.caller)<=15 && visible(g,p,c,true));
    }
  } else {
    const line=LANES[lane];
    const next=order?.approach?order.point:g.structures.filter(s=>s.team!==p.team && s.hp>0 && s.lane===lane && s.tier!==4)
      .sort((a,b)=>(a.type==='tower'?a.tier:3.5)-(b.type==='tower'?b.tier:3.5))[0]||
      closest(p,g.structures,Infinity,s=>s.team!==p.team && s.hp>0 && s.tier===4)||
      g.sockets.find(s=>s.team!==p.team);
    const me=projectLane(line,p),dest=projectLane(line,next),sign=p.team===0?1:-1;
    const advance=sign*(dest.progress-me.progress);
    const wing=order?(order.members[0].p===p?1:-1):(m.seat%2===0?1:-1);
    // On the shared road, put a Warden on point, support on the inner
    // shoulders and mobile guns outside. Mirror the shape when facing west.
    const offset=singleLane && !order?.caller ? -sign*rushFormation[p.role] : wing*(1.4+.32*m.seat);
    const keepOut=next.exposed?0:next===m.leavingTower?SIEGE_RULES.towerRange+2:18.1;
    // Read the allied wave front from the same minimap information available
    // to a human. Scouts can peek ahead. Other roles cover the escort, and
    // fall back for another wave after a base hold or a successful defuse.
    let waveFront=-Infinity;
    for (const creep of g.creeps) {
      if(vanguard && creep!==vanguard)continue;
      if (creep.hp<=0 || creep.team!==p.team || creep.lane!==lane || (order?.rally&&creep.wave!==order.rally)) continue;
      const progress=projectLane(line,creep).progress;
      waveFront=Math.max(waveFront,progress*sign);
    }
    const lead=vanguard?3:p.role==='scout'?12:p.role==='trickster'?8:4;
    let push=advance-keepOut;
    if (Number.isFinite(waveFront)) push=Math.min(push,waveFront+lead-me.progress*sign);
    const step=clamp(push,-7,7);
    const nextProgress=me.progress+sign*step;
    goal=laneAt(line,nextProgress,offset);
    // A full forward step can fold back under the escort at a hairpin.
    // Take the center only at a stop. Keep it until formation spacing
    // clears the bend so the next decision cannot turn straight back.
    const stop=crossing===lane?Math.abs(offset)+.38:.38;
    if(step===7 && distance(p,goal)<stop){
      const center=laneAt(line,nextProgress);
      if(walkable(p,center,g.structures,p.team)){
        goal=center;
        m.escortBend=lane;
      }
    }
    // Formation spacing can put the escort's goal inside a standing tower.
    if(!canStand(goal.x,goal.z,.38,g.structures,p.team))goal=laneAt(line,nextProgress);
    // The nearest segment can snap to the other side of a hairpin.
    // Finish the previous clear step instead of reversing every decision.
    if(step===7 && me.distance<3 && !order && !vanguard && !target){
      let progress=me.progress;
      if(prior && prior.lane===lane && prior.watch===next && prior.life===p.deaths &&
         sign*(prior.progress-me.progress)>7 && distance(p,prior)<2 &&
         distance(p,prior.goal)>.38 && walkable(p,prior.goal,g.structures,p.team)){
        goal=prior.goal;
        progress=prior.progress;
      }
      m.escortStep={x:p.x,z:p.z,lane,watch:next,life:p.deaths,progress,goal};
    }
    activity='escort';
    watch=next;
    if (next.shieldOpen && distance(p,next)<23.6 && next.hp>0 && visible(g,p,next,false)) {
      if (!target || target!==rival && (
        next.hp<175 && distance(p,target)>12 || pressInner(g,p,next,target)
      )) target=next;
      if (advance<22) goal={x:p.x,z:p.z};
    }
    if (!target) target=closest(p,g.creeps,25,e=>e.team!==p.team && e.hp>0 && visible(g,p,e,true));
    if(order && me.distance>7 && !target){
      // Crossing lanes needs the trail graph. Intercept the allied wave,
      // then resume the regular escort and tower attack from that lane.
      const joinAt=Number.isFinite(waveFront)?Math.min(waveFront,dest.progress*sign-keepOut)*sign:nextProgress;
      const join=laneAt(line,joinAt);
      goal=routeToOrder(g,p,m,order,canStand(join.x,join.z,.38,g.structures,p.team)?join:goal);
    }
    if(vanguard && me.distance>7 && !target){
      const intercept=Math.min(waveFront+10,dest.progress*sign-keepOut);
      const join=laneAt(line,intercept*sign);
      if(canStand(join.x,join.z,.38,g.structures,p.team))goal=join;
    }
    if (!order && m.ping && m.ping.until>g.time && !target) {
      goal=m.ping;
      activity='rally';
    }
    if(!target && !order && !vanguard && activity==='escort' && !next.shieldOpen){
      target=bannerCamp(g,p,m,lane);
      if(target){goal={x:p.x,z:p.z};activity='camp';}
    }
  }
  const exit=activity==='escort' && !order?.caller && lanePerks(g.options) &&
    leaveClosedTower(g,p,m.leavingTower,SIEGE_RULES.towerRange);
  if(exit){
    goal=exit.goal;
    if(!m.leavingTower)m.steerAt=0;
  }
  m.leavingTower=exit?.tower;
  if(!exit && p.role==='scout' && activity==='escort' && target===enemy && enemy && p[p.slot]?.mag>0){
    if(m.supportAngle?.opponent!==enemy.id)m.supportAngle=scoutSupportAngle(g,p,m,enemy);
  }else m.supportAngle=null;
  if (!exit && activity==='escort' && !target && distance(p,goal)<6) {
    const reloading=g.players.some(a=>a.id!==p.id && a.team===p.team && a.hp>0 && a.reloadUntil>g.time && distance(a,p)<12);
    if (reloading) {goal={x:p.x,z:p.z};activity='cover';}
  }
  m.watch=watch;
  observe(g,m,target);
  m.goal=goal;
  m.activity=activity;
  if(activity==='defend')p._defenseLife=p.deaths;
}

export function committedSquad(g,me){
  return squadView(g,me,(p,order)=>{
    const m=brains.get(p);
    return m?.squad===order && m.decisionAt>g.time;
  });
}

// Advertise only a currently selected inner-tower task. Standing near a tower
// or shooting something beside it also happens during unrelated escort work.
export function committedDefenseAlly(g,me) {
  if(g.phase!=='live' || g.paused || me.bot || !me.connected || me.hp<=0)return null;
  let choice=null,nearest=Infinity;
  for(const ally of g.players){
    if(ally===me || ally.team!==me.team || !ally.bot || !ally.connected || ally.hp<=0)continue;
    const m=brains.get(ally);
    if(m?.activity!=='defend' || m.decisionAt<=g.time || ally._defenseLife!==ally.deaths)continue;
    const tower=m.watch;
    if(tower?.type!=='tower' || tower.team!==me.team || tower.tier<3 || tower.tier>4 ||
       tower.hp<=0 || !tower.shieldOpen)continue;
    const metres=distance(ally,tower);
    // Roster order is seat order, including equal-distance ties.
    if(metres<nearest){nearest=metres;choice={actor:ally.id,tower:tower.id};}
  }
  return choice;
}

// Spend once per ordinary return. Keep a buffer for team support, the
// five-minute hire or a late buyback. Never trade a vacated player's kit.
function returnBasket(g,p){
  const trade=primaryTradeValue(g,p);
  if(!trade || p._vacatedPrivateSeat || p._fieldOrder || p.queuedBuy?.length)return;
  const threatened=!p.buyback && g.structures.some(t=>t.team===p.team && t.tier===4 && t.hp<=0);
  const hiring=g.time%HIRE.interval>=HIRE.interval-HIRE.lead;
  const reserve=threatened?buybackRules.cost:hiring?HIRE.price:AID.price;
  let funds=p.credits-reserve;
  const items=[];
  // The Scout counters heavy escorts. The Warden adds siege pressure.
  // Medic and Trickster retain a mobile weapon. Never trade down or churn.
  const desired={scout:'marksman',warden:'support',quartermaster:'support',
    medic:'rifle',trickster:'rifle'}[p.role];
  if(desired && WEAPONS[desired].price>WEAPONS[p.primary.id].price &&
     (desired!=='marksman'||!g.players.some(a=>a.team===p.team&&a!==p&&a.primary?.id==='marksman'))){
    const cost=itemPrice(desired,trade);
    if(cost<=funds){items.push(desired);funds-=cost;}
  }
  const utility=p.role==='warden'||p.role==='medic'?'smoke':'orb';
  if(p.utility.length<2&&!p.utility.includes(utility)&&funds>=UTILITIES[utility].price)items.push(utility);
  if(items.length)return items;
}

function shop(g,p,m,input) {
  if (g.time<m.buyingAt || distance(p,FOUNTAINS[p.team])>5.8) return;
  const preferred=['rifle','carbine','support','rifle','carbine','rifle'][m.seat];
  if (!p.primary) {
    m.shoppedLife=p.deaths;
    const id=p.credits>=WEAPONS[preferred].price?preferred:p.credits>=1850?'carbine':p.credits>=1250?'smg':'loan';
    if(id==='loan') input.loan=true;
    else {
      if(!loadoutEnabled(g)){
        const supplies=m.seat%2?'smoke':'orb';
        const cost=UTILITIES[supplies].price;
        input.buy=p.credits>=WEAPONS[id].price+cost && !p.utility.includes(supplies)?[id,supplies]:id;
        m.buyingAt=g.time+.45;
        return;
      }
      const supplies=p.role==='warden'?'armor':p.role==='medic'?'medpack':m.seat%2?'smoke':'orb';
      const cost=WEAPONS[id].price+UTILITIES[supplies].price;
      if(p.credits>=cost && p.utility.length<2 && !p.utility.includes(supplies)){
        const backup=p.role==='warden' && !p.utility.length && p.credits>=cost+UTILITIES.medpack.price;
        input.buy=backup?[id,supplies,'medpack']:[id,supplies];
      }else input.buy=id;
    }
    m.buyingAt=g.time+.45;
  } else {
    if(p.slot!=='primary')input.slot='primary';
    if(g.phase==='live' && p.deaths>0 && m.shoppedLife!==p.deaths && assaultMatch(g.options)){
      m.shoppedLife=p.deaths;
      const basket=returnBasket(g,p);
      if(basket)input.buy=basket;
    }
  }
}

// Reconnect to the same raid leg after sustained movement input yields no
// ground. Pit positioning, pulse dodges and combat have their own movement.
function raidTravelWaypoint(g,p,m,goal) {
  const leg=m.raidRoute?.[m.raidLeg],boss=m.watch;
  if(!leg || leg.x!==goal.x || leg.z!==goal.z || distance(p,goal)<.38 ||
     Math.hypot(p.x-boss.homeX,p.z-boss.homeZ)<9.6)return goal;
  let walk=m.raidWalk;
  if(!walk || walk.tick!==g.tick-1 || walk.key!==m.raidKey || walk.life!==p.deaths ||
     walk.goal.x!==goal.x || walk.goal.z!==goal.z){
    walk=m.raidWalk={x:p.x,z:p.z,goal:{x:goal.x,z:goal.z},key:m.raidKey,life:p.deaths,checkAt:g.time+.75};
  }
  walk.tick=g.tick;
  if(g.time>=walk.checkAt){
    if(distance(p,walk)<.12){
      const route=roadRoute(p,goal,g.structures,p.team);
      if(route.length>1 && route.every((point,i)=>walkable(i?route[i-1]:p,point,g.structures,p.team))){
        walk.route=route.slice(0,-1);
        m.steerAt=0;
      }
    }
    walk.x=p.x;walk.z=p.z;walk.checkAt=g.time+.75;
  }
  while(walk.route?.length && distance(p,walk.route[0])<1.05)walk.route.shift();
  return walk.route?.[0]??goal;
}

// Local steering can alternate around a tree or a cliff edge forever while
// the destination is on another road. Measure progress towards a fixed point,
// even when the next decision has nudged the formation a little. Only change
// the movement waypoint, never the actual interaction destination or aim.
const roadTasks=new Set(['escort','guard','plant','defuse','defend','attack-ancient']);
// Beside a curve the closest point on the same lane can jump across the
// bend. Finish a nearby turn if the new escort goal is already on the
// remaining route. A different task, order, lane or post still redirects.
function sameEscortTurn(p,m,walk,goal){
  return m.activity==='escort' && goal===m.goal && walk.lane===m.lane && walk.watch===m.watch &&
    walk.route && walk.index<walk.route.length-1 && distance(p,walk.route[walk.index])<8 &&
    walk.route.some((q,i)=>i>=walk.index && distance(q,goal)<14);
}

function travelLeg(g,p,m,goal,input){
  // Inner defenders walk to their post directly, even when it coincides
  // with a squad call. They never receive a waypoint from routeToOrder.
  if(!roadTasks.has(m.activity) || (m.squad && m.activity!=='defend') || m.target || distance(p,goal)<3){
    m.travel=null;
    return goal;
  }
  let walk=m.travel;
  // Progress samples follow a moving wave. A planned route still ends at
  // its original destination. Compare that end, or a shifted escort goal
  // can be forgotten halfway through a turn and leave a long stale detour.
  const reset=!walk || walk.tick!==g.tick-1 || walk.life!==p.deaths || walk.task!==m.activity || walk.order!==m.squad ||
    (distance(walk.route?.at(-1)??walk.goal,goal)>14 && !sameEscortTurn(p,m,walk,goal));
  if(reset){
    walk=m.travel={x:p.x,z:p.z,task:m.activity,order:m.squad,life:p.deaths,lane:m.lane,watch:m.watch,
      goal:{x:goal.x,z:goal.z},range:distance(p,goal),check:g.time+1.5};
  }
  walk.tick=g.tick;
  if(g.time>=walk.check){
    walk.pinned=distance(walk,p)<.12;
    walk.x=p.x;walk.z=p.z;
    const leg=walk.route?.[walk.index]??walk.goal;
    if(walk.range-distance(p,leg)<1.5){
      // A road can run through a live camp. If the small pack has us
      // pinned to a tree, take the same standing jump a player can make.
      if(lanePerks(g.options) && p.grounded && p.flashUntil<=g.time &&
         g.field.some(c=>c.kind==='neutral' && c.type==='small' && c.hp>0 &&
           distance(p,c)<.94 && visible(g,p,c,false)))input.jump=true;
      let route=rejoinRoute(p,goal,g.structures,p.team);
      // After two failed progress checks the usual route can still point
      // through a wall, either directly or by skipping its first bend.
      if(walk.retry && !walkable(p,goal,g.structures,p.team) &&
        (route.length===1 || distance(p,route[0])<1.05 && !walkable(p,route[1],g.structures,p.team)))
        route=leavePocket(p,goal,g.structures,p.team)??route;
      walk.retry=true;
      if(route.length>1){
        walk.route=route;
        walk.index=0;
        m.steerAt=0;
      }
    }else walk.retry=false;
    walk.check=g.time+1.5;
    walk.goal={x:goal.x,z:goal.z};
    walk.range=distance(p,walk.route?.[walk.index]??goal);
  }
  if(!walk.route)return goal;
  while(walk.index<walk.route.length-1 && distance(p,walk.route[walk.index])<(walk.route[walk.index].reach??1.05)){
    walk.index++;
    walk.range=distance(p,walk.route[walk.index]);
    walk.check=g.time+1.5;
    m.steerAt=0;
  }
  return walk.index<walk.route.length-1?walk.route[walk.index]:goal;
}

function steer(g,p,m,goal,input) {
  goal=travelLeg(g,p,m,goal,input);
  const dx=goal.x-p.x,dz=goal.z-p.z,d=Math.hypot(dx,dz);
  if (d<.38) return;
  let bearing=Math.atan2(dx,-dz);
  // Prefer a clear movement arc. Check enough distance to avoid snagging
  // broad tower bases and rotate consistently while a crest blocks the goal.
  if (!m.steerAt || g.time>=m.steerAt) {
    let best=-Infinity,turn=0;
    const side=m.turnSide||((m.seat%2)*2-1);
    const offsets=[0,.5*side,-.5*side,1*side,-1*side,1.52*side,-1.52*side,2.1*side];
    const pinned=m.travel?.pinned&&distance(p,m.travel)<.12;
    if(pinned)offsets.push(-2.1*side,Math.PI);
    const look=Math.min(d,pinned?1.2:2.8);
    const samples=pinned?16:4;
    for (const offset of offsets) {
      const a=bearing+offset, vx=Math.sin(a),vz=-Math.cos(a);
      let x=p.x,z=p.z;
      // A blocked axis can still allow a tiny sideways slide. If we
      // have stalled, score a full steering interval at walking resolution.
      for(let i=0;i<samples;i++) {
        const next=moveCapsule(x,z,vx*look/samples,vz*look/samples,pinned?operatorRadius:.38,g.structures,p.team);
        x=next.x;z=next.z;
      }
      const gain=((x-p.x)*vx+(z-p.z)*vz)/look;
      const score=gain*3.8-Math.abs(offset)*.45+(Math.sign(offset)===m.turnSide?.13:0);
      if (score>best) {best=score;turn=offset;}
      if (offset===0 && gain>.965) break;
    }
    m.steerOffset=turn;
    if (turn) m.turnSide=Math.sign(turn);
    m.steerAt=g.time+.24;
  }
  bearing+=m.steerOffset||0;
  input.mx=Math.sin(bearing-input.yaw);
  input.mz=Math.cos(bearing-input.yaw);
}

// A quiet gap between fights is a chance to sustain the push. Use only
// allied state and visible ground. Placement, timing and rewards still go
// through the same action as a human cast. Back off after blocked placement.
function wantsSignature(g,p,m,target){
  if(!signatureUnlocked(g,p)||p.toolReadyAt>g.time||p.flashUntil>g.time||
    p.reloadUntil>g.time||p.fieldChannel||p.siegeChannel||p.recallUntil>g.time||
    g.time<(m.nextSignature??0)||target?.kind==='player')return false;
  m.nextSignature=g.time+1;
  if(p.role==='warden')return g.creeps.some(c=>c.team===p.team&&c.hp>0&&c.maxHp-c.hp>=20&&
    distance(p,c)<=signatureRules.repairRange-2&&visible(g,p,c,false));
  if(p.role==='quartermaster')return g.players.some(a=>a!==p&&a.team===p.team&&a.hp>0&&
    distance(p,a)<=signatureRules.supplyRange-1.1&&refillGain(a,WEAPONS)&&visible(g,p,a,false));
  if(p.role==='medic'&&!target&&p.hp<100&&g.time-p.lastOperatorDamage>=4)
    return g.players.some(a=>a!==p&&a.team===p.team&&a.hp>0&&a.hp<90&&
      distance(p,a)<=signatureRules.healRange&&visible(g,p,a,false));
  return false;
}

// Preserve urgent role casts. Spend the shared cooldown when the nearest
// wave can contest a structure or a visible clash is thinning its line.
function wantsRally(g,p,m,target){
  if(!rallyUnlocked(g,p)||p.toolReadyAt>g.time||g.time<(m.nextRally??0)||
     p.reloadUntil>g.time||p.fieldChannel||p.siegeChannel||p.recallUntil>g.time||
     target?.kind==='player'||target?.kind==='beacon'||target?.kind==='boss'||
     (p.role==='medic'&&p.hp<85)||['dress','deliver-supply','defuse','plant','pickup'].includes(m.activity))return false;
  m.nextRally=g.time+.5;
  const c=rallyTarget(g,p).target;
  if(!c)return false;
  if(g.structures.some(b=>b.team!==c.team&&b.hp>0&&(b.lane===c.lane||b.tier===4)&&distance(b,c)<23)||
     g.sockets.some(b=>b.team!==c.team&&b.exposed&&distance(b,c)<23))return true;
  return target?.kind==='creep'&&distance(target,c)<16&&
    g.creeps.filter(a=>a.team===p.team&&a.hp>0&&a.lane===c.lane&&distance(a,c)<12).length<=3;
}

export function tickBots(g,dt) {
  if (g.phase==='ended') return;
  const mirror=g.options.mode==='duel';
  if(!mirror){
    commandBotSiege(g);
    updateOrders(g);
  }
  const skill=BOT_DIFFICULTIES[g.options?.difficulty]||BOT_DIFFICULTIES.regular;
  const tactical=mirror||lanePerks(g.options);
  const beacons=g.effects.some(e=>e.kind==='beacon');
  let claimed;
  for (let i=0;i<g.players.length;i++) {
    const p=g.players[i];
    if (!p.bot) continue;
    const m=memory(p,p._teamSeat??i%5);
    if(!m.seeded) {
      m.phase+=((Math.imul((g.options?.seed??70142)+i+7,2654435761)>>>0)/2**32)*Math.PI*2;
      m.seeded=true;
    }
    const prev=p.input||{};
    const input={seq:(prev.seq||0)+1,yaw:p.yaw||0,pitch:p.pitch||0,mx:0,mz:0,fire:false};
    p.input=g.inputs[p.id]=input;
    if (p.hp<=0) {
      if(!mirror&&g.tick%16===i&&botBuybackEmergency(g,p))input.buyback={death:p.deaths};
      m.duelMove=null;m.pistol=null;
      m.decisionAt=-Infinity;m.target=null;m.supportAngle=null;m.returnFire=null;m.supplyCall=null;continue;
    }
    if(!mirror)shop(g,p,m,input);
    if (g.phase!=='live') continue;
    // Withdraw the cached target between decision ticks as soon as its eye ray is lost.
    const rival=visibleReturnTarget(g,p,m);
    const deciding=g.time>=m.decisionAt;
    if (deciding) {
      choose(g,p,m,rival);
      m.decisionAt=g.time+skill.decision;
    }
    let target=m.target?.hp>0 && !(p.flashUntil>g.time)?m.target:null;
    // A cached pose is an aim estimate, never permission to fire through
    // new smoke or cover. Recheck before a shot can leave the barrel. Lost
    // contact must earn a fresh reaction window at the next decision.
    if(tactical && m.target?.kind==='player' && (!target || (!deciding && g.time>=p.nextFire))){
      const body=target&&g.players.find(q=>q.id===target.id);
      if(!body || body.hp<=0 || !visibleEntity(g,p,body) || !visible(g,p,body,true)){
        target=m.target=m.supportAngle=null;
      }
    }
    if(beacons&&target?.kind!=='player'&&p.flashUntil<=g.time&&!['dress','deliver-supply','defuse','plant','pickup'].includes(m.activity)){
      const beacon=closest(p,g.effects,32,e=>e.kind==='beacon'&&e.team!==p.team&&e.hp>0&&e.ends>g.time&&
        visible(g,p,e,true)&&sightClear(g,eyes(p),{x:e.x,y:e.y+rallyRules.height/2,z:e.z}));
      if(beacon){
        if(m.seenBeacon!==beacon.id){m.seenBeacon=beacon.id;m.beaconSince=g.time;}
        target=beacon;
      }else m.seenBeacon=null;
    }
    // A requested pause is voluntary. Never interrupt a channel, ignore a
    // threat, or stop in reach of an enemy tower or a nearby hostile wave.
    if(!mirror&&waitForMedic(g,p,()=>!target&&!rival&&!(p.flashUntil>g.time)&&
       !p.fieldChannel&&!p.siegeChannel&&!p.toolChannel&&!(p.recallUntil>g.time)&&
       p.lastDamaged<=g.time-2&&p.lastOperatorDamage<=g.time-4&&p.lastFired<=g.time-1&&
       !(m.lastHeard?.until>g.time)&&!['defuse','plant','pickup','dress','deliver-supply'].includes(m.activity)&&
       !g.structures.some(b=>b.team!==p.team&&b.type==='tower'&&b.hp>0&&distance(p,b)<=SIEGE_RULES.towerRange)&&
       !g.creeps.some(c=>c.team!==p.team&&c.hp>0&&distance(p,c)<14&&visibleCreep(g,p,c))))continue;
    if(m.supportAngle&&!keepScoutAngle(g,p,m.supportAngle))m.supportAngle=null;
    let goal=m.goal;
    if (!goal) continue;
    if(m.recallHome && goal.armedAt!=null && !(p.recallUntil>g.time) && !(p.lastDamaged>g.time-2)){
      input.recall=true;
      continue;
    }
    const gun=p[p.slot]||p.sidearm;
    const dry=mirror&&!p.primary?.mag&&!p.primary?.reserve&&!p.sidearm?.mag&&!p.sidearm?.reserve;
    const pistol=tactical&&quickDraw(g,p,m,target,skill,input);
    if(tactical && deciding)m.duelMove=planDuelMove(g,p,m,target,skill);
    if(m.duelMove && (m.duelMove.until<=g.time || p.flashUntil>g.time ||
       (m.duelMove.press || m.duelMove.roleStep) && m.duelMove.threat.id!==target?.id))m.duelMove=null;
    if(p._aid && waitForFieldAid(g,p,m,target))target=null;
    // A replacement bot can inherit a human's permanent melee slot. Keep a
    // loaded fallback pistol through its magazine before drawing an empty rifle.
    if(p.slot==='knife'){
      if(p.primary?.mag)input.slot='primary';
      else if(p.sidearm?.mag)input.slot='sidearm';
      else if(p.primary?.reserve)input.slot='primary';
      else if(p.sidearm?.reserve)input.slot='sidearm';
      m.knifeFallback=!!(input.slot==='sidearm' && p.sidearm.mag && p.primary?.reserve);
    }else if(p.slot!=='sidearm'||!p.sidearm.mag||p.primary?.mag)m.knifeFallback=false;
    if(p.slot==='sidearm' && !pistol && !m.knifeFallback && (p.primary?.mag || p.primary?.reserve))input.slot='primary';
    if (p.hornUntil>g.time && !target) {input.useItem=true;continue;}
    if(dry){
      if(p.slot!=='knife')input.slot='knife';
      m.duelMove=null;
    }else if (gun && gun.mag===0 && gun.reserve<=0) {
      if (p.slot==='primary') input.slot='sidearm';
      else if (!mirror && !input.slot && !['defuse','plant','pickup'].includes(m.activity)) {
        if (!target && distance(p,FOUNTAINS[p.team])>35 && (p.recallUntil??0)<=g.time && g.sockets.every(s=>distance(s,p)>16)) {
          input.recall=true;
          continue;
        }
        goal=FOUNTAINS[p.team];
        target=null;
      }
    }
    const hearing=m.lastHeard?.until>g.time?m.lastHeard:null;
    const dressing=m.activity==='dress' && !target;
    const delivering=m.activity==='deliver-supply' && !target;
    // Check a nearby side sound while travelling. Keep moving to the
    // assignment. A spotted hero, objective, injury or louder report wins.
    let glance;
    if(assaultMatch(g.options)&&!hearing&&(!target||target.kind==='creep')&&
       (m.activity==='escort'||m.activity==='rally')&&!(p.flashUntil>g.time)&&
       !(p.lastDamaged>g.time-1)&&!p.fieldChannel&&!p.toolChannel&&!p.siegeChannel){
      if(deciding)checkFootsteps(g,p,m);
      if(m.glance?.until>g.time){glance=m.glance;target=null;}
    }
    const watch=dressing||delivering?eyes(goal):hearing||glance||m.duelMove?.threat||(distance(p,goal)<3 && m.watch)||goal;
    const look=target?aimAt(target):watch;
    const d=distance(p,look);
    const aim=Math.atan2(look.x-p.x,p.z-look.z);
    const desiredPitch=target || dressing?Math.atan2(look.y-eyes(p).y,Math.max(.01,d)):0;
    const t=g.time, phase=m.phase;
    const jitter=target?.kind==='player'?skill.aimError:0;
    const desiredYaw=aim+jitter*(Math.sin(t*6+phase)+.33*Math.sin(t*3.1-phase));
    input.yaw+=clamp(angleDelta(desiredYaw,input.yaw),-skill.turn*dt,skill.turn*dt);
    input.pitch+=clamp(desiredPitch+Math.sin(t*5.6+phase)*jitter*.3-input.pitch,-skill.turn*dt,skill.turn*dt);
    if(dressing && distance(p,goal)<2.65){
      if(Math.abs(angleDelta(aim,input.yaw))<.18 && Math.abs(input.pitch-desiredPitch)<.18)input.tool=true;
      continue;
    }
    if(delivering){
      if(m.supplyCall?.until>g.time && p.toolReadyAt<=g.time && goal.hp>0 && goal.connected!==false &&
         goal.deaths===m.supplyCall.life && d<=2.5 && visible(g,p,goal,false) && (d<.35 || Math.abs(angleDelta(aim,input.yaw))<.25)){
        input.tool=true;
        m.supplyCall=null;
      }
      continue;
    }
    const reach=goal.kind==='satchel'?1.5:1.18;
    const working=['defuse','plant','pickup'].includes(m.activity) && distance(p,goal)<reach;
    if (working && !target) {input.interact=true;continue;}
    if (!input.slot && gun?.reserve>0 && (!gun.mag || (!target && gun.mag<WEAPONS[gun.id].mag*.46))) input.reload=true;
    if (p.toolReadyAt<=g.time && (p.role==='medic' && p.hp<=65 && !target ||
        p.role==='quartermaster' && m.activity==='boss' && p.primary?.reserve<36)) input.tool=true;
    // In the mirror match, open with the gun. A lost contact is the time
    // to check a bank with the Eye, leave a decoy or cover a blind corner.
    if(mirror&&!target&&m.contact?.until>g.time&&p.flashUntil<=g.time&&p.toolReadyAt<=g.time&&
       !input.reload&&!input.slot&&p.reloadUntil<=g.time&&p.drawUntil<=g.time&&
       (p.role==='scout'||p.role==='warden'||p.role==='trickster')&&g.time>=(m.toolAt??0)){
      input.tool=true;m.toolAt=g.time+1;
    }
    if (p.dressingUntil>g.time) {input.fire=false;continue;}
    if(!mirror&&wantsSignature(g,p,m,target))input.tool=true;
    if(!mirror&&!input.tool&&!input.reload&&wantsRally(g,p,m,target))input.tool=input._beacon=true;
    const fighting=target && g.time>=(target.kind==='beacon'?m.beaconSince:m.targetSince)+skill.reaction;
    const duel=tactical && fighting && target.kind==='player';
    const rest=duel && burstBreak(p,d,t,skill);
    if (fighting && gun?.mag>0 && Math.abs(angleDelta(desiredYaw,input.yaw))<.068 &&
        Math.abs(input.pitch-desiredPitch)<.10) {
      const burst=duel?!rest:target.kind==='boss' || Math.sin(t*4.4+phase)>-.58;
      const semi=['pistol','heavy','marksman','scatter'].includes(gun.id);
      input.fire=burst && (!semi || !prev.fire);
      if (target.kind==='player' && (loadoutEnabled(g)?p.utility.includes('smoke')||p.utility.includes('orb'):p.utility.length) && distance(p,target)>8 && distance(p,target)<18 &&
          g.time>=(m.utilityAt??0) && (p.hp<45 || p.utility.includes('orb'))) {
        input.throw=p.utility.includes('orb')?'orb':'smoke';
        input.fire=false;
        m.utilityAt=g.time+12;
      }
      if (!mirror && target.kind==='player' && g.time>=(m.toolAt??0) && (!tactical ||
          !input.throw && p.role!=='medic' && p.toolReadyAt<=g.time && p.reloadUntil<=g.time)) {
        input.tool=true;m.toolAt=g.time+48;
      }
    }
    if(dry && duel){
      // There is no fountain in a duel. Chase the observed pose and use
      // the same draw time, range and collision checks as a human swing.
      if(d>KNIFE.reach*.72)steer(g,p,m,goal,input);
      if(p.slot==='knife' && d<=KNIFE.reach && Math.abs(angleDelta(aim,input.yaw))<.16)
        input.fire=!prev.fire;
    }else if (m.leavingTower || m.activity==='river' || m.activity==='kite' || m.activity==='boss' && !target) {
      if(m.activity==='boss' && !m.target)goal=raidTravelWaypoint(g,p,m,goal);
      steer(g,p,m,goal,input);
    } else if(m.duelMove && !m.duelMove.roleStep){
      followDuelMove(p,m.duelMove,input);
    } else if (fighting && m.supportAngle && !input.reload) {
      const side=m.supportAngle.goal;
      if(distance(p,side)>.38){
        const yaw=Math.atan2(side.x-p.x,p.z-side.z)-input.yaw;
        input.mx=Math.sin(yaw);input.mz=Math.cos(yaw);
      }else input.crouch=true;
    } else if (duel && !input.reload) {
      duelFootwork(p,m,d,t,rest,input,mirror);
    } else if (fighting && target.kind==='player' && !input.reload) {
      if (Math.sin(t*3.7+phase)>.15) input.mx=Math.sin(t*2.0+phase)>.0?.58:-.58;
      else input.crouch=true;
    } else if (fighting && target.kind!=='player' && distance(p,target)<20) {
      input.crouch=true;
    } else {
      steer(g,p,m,goal,input);
    }
    playFromDevice(g,p,m,input,prev,dt);
    if(!mirror&&deciding){
      const call=botBattleCry(g,p,m,skill,claimed);
      if(call){
        input.cry=call.kind;
        for(const c of call.units)(claimed??=new Set()).add(c);
      }
    }
  }
  if(!mirror)botAidOrders(g);
}
