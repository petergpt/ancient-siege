import {noteSiegeArrival,trackSiege} from './siege-report.js';
import {recordLaneHit} from './lane-record.js';
import {rememberRallyHit} from './squad-orders.js';
import {prizeLane} from './bell-orders.js';
import {laneCap,CREEP_RULES,VETERAN_RULES,addLaneUnit} from './lane-units.js';
import {VANGUARD,vanguardLane,veteranWave} from './vanguard.js';
import {settleVanguard} from './vanguard-hire.js';
import {cashCampBanner} from './camp-banner.js';
export {CREEP_RULES};
import {deploySiege,SIEGE_SCHEDULE} from './siege-plan.js';
import {fieldMatch,MATCH_TIME_LIMIT} from './encounters.js';
import {launchBolt} from './bolt-flight.js';
import {cryRules,clearGuard,guardImpact} from './battle-cry.js';
import {assaultSupportRounds,lanePerks} from './assault-support.js';
import {MID_RUSH_SECONDS,raceDuration,midRush,finishTowerRace} from './tower-race.js';
import {projectLane} from './bot-routes.js';
import {earnMatchXp,matchXpEnabled,noteLaneHit} from './match-xp.js';
import {trackWavePlay,awardWave} from './wave-xp.js';
import {objectiveMoment,rushImpact,escortDamage,clearEscort,settleHold} from './assault-moments.js';
import {recordTowerDamage,witnessedTowerOffer} from './push-contracts.js';
import {dropLaneAmmo} from './field.js';
import {TOWER_WINDOW,rememberWaveImpact,canEscort} from "./tower-window.js";
import * as world from "./map.js";
import {BUILDINGS,LANES,SOCKETS,heightAt,rayCover,moveCapsule,canStand} from "./map.js";
import {adjustWallet, changeCredits, rewardAll, laneBounty, smokeOccludes, visibleCreep, WEAPONS} from "./combat.js";
import {SOCKET_REACH, inSocketReach, availableSocketAction} from './socket-action.js';
// Authoritative Ancient Siege rules. Time is expressed in match seconds and distances in metres.
export const SIEGE_RULES = Object.freeze({
  horn: SIEGE_SCHEDULE.horn, cap: laneCap, grace: TOWER_WINDOW.grace, escort: TOWER_WINDOW.escort, towerRange: 18,
  towerDwell: 0.6, towerCycle: 1.25, plant: 4, defuse: 5, fuse: 35,
  socketReach: SOCKET_REACH, gunReach: TOWER_WINDOW.gunReach, surge: SIEGE_SCHEDULE.surge, closing: 2280, timeLimit: MATCH_TIME_LIMIT,
  towerHp: [1200,1500,1800,1400], barracksHp: 750,
});
const R = SIEGE_RULES;
const EPS = 1e-7;
const TARGET_SCAN_INTERVAL = .18;
const d2 = (a,b) => (a.x-b.x)**2+(a.z-b.z)**2;
const alive = a => a.hp>0;
function nearest(from, candidates, range, accept) {
  let best = null, bound = range*range;
  for (const candidate of candidates) {
    const d = d2(from,candidate);
    if (d <= bound && accept(candidate)) {best=candidate;bound=d;}
  }
  return best;
}

const LANE_NAMES = ['top','mid','bottom'];
const laneIndex = (s,team,lane) => s.siegeLanes[team][lane];
function hasEscort(s,target) {
  return s.creeps.some(c=>c.team!==target.team && c.hp>0 &&
    d2(c,target)<=R.escort**2 && canEscort(s,target,c.lane));
}

// The same horn number identifies a wave on all three lanes. A horn alone
// cannot open the Ancient: a living escort must actually arrive through a cleared lane.
function assaultEscort(s,site) {
  let newest=0;
  for(const c of s.creeps){
    if(c.team!==site.team && c.hp>0 && c.wave>newest &&
      d2(c,site)<=R.escort**2 && canEscort(s,site,c.lane))newest=c.wave;
  }
  site._lastAncientWave=Math.max(site._lastAncientWave,newest);
  if(newest<=site._fractureWave)return false;
  site.ancientAwaitingWave=false;
  return true;
}

function updateWindow(s,b) {
  const open=b.shieldOpen;
  const escorted=b._ancientHull ? assaultEscort(s,b) : hasEscort(s,b);
  if(escorted&&b.type==='tower'&&s._siegePlan)noteSiegeArrival(s,b);
  if (escorted) b.graceEnd=s.time+R.grace;
  b.shieldOpen=s.time+EPS<b.graceEnd;
  if(open&&b.type==='tower')settleHold(s,b,escorted);
  if (open!==b.shieldOpen) s.emit('shield',{entity:b.id,team:b.team,open:b.shieldOpen,lane:b.lane,x:b.x,z:b.z});
  return escorted;
}

function gatherLaneStructures(s,team,lane) {
  const buildings=s.structures.filter(b=>b.team===team && b.lane===lane);
  return {
    towers:buildings.filter(b=>b.type==='tower' && b.tier<=3).sort((a,b)=>a.tier-b.tier),
    racks:buildings.filter(b=>b.type==='barracks')
  };
}
function makeRoute(points,destination) {
  const line=[...points,destination];
  const segments=[];
  let length=0;
  for (let i=1;i<line.length;i++) {
    const a=line[i-1], b=line[i], dx=b.x-a.x, dz=b.z-a.z, l=Math.hypot(dx,dz);
    if(l<.01) continue;
    segments.push({x:a.x,z:a.z,dx:dx/l,dz:dz/l,start:length,end:length+l});
    length+=l;
  }
  return {segments,length};
}
function routePosition(route,distance,offset=0) {
  const t=Math.min(route.length,Math.max(0,distance));
  const seg=route.segments.find(v=>v.end>=t) || route.segments.at(-1);
  // Taper the file through surveyed bends. Some exit waypoints double back,
  // so switching full-width normals there used to order a sideways U-turn.
  offset*=Math.min(1,(t-seg.start)/2,(seg.end-t)/2);
  return {x:seg.x+(t-seg.start)*seg.dx-offset*seg.dz,
    z:seg.z+(t-seg.start)*seg.dz+offset*seg.dx};
}
function distanceFromRoute(route,point) {
  let best=Infinity;
  for (const seg of route.segments) {
    const dx=point.x-seg.x,dz=point.z-seg.z;
    const t=Math.max(0,Math.min(seg.end-seg.start,dx*seg.dx+dz*seg.dz));
    best=Math.min(best,(dx-seg.dx*t)**2+(dz-seg.dz*t)**2);
  }
  return Math.sqrt(best);
}

export function initSiege(s) {
  s.creeps=[];
  s.structures=BUILDINGS.map(b=>{
    const hp=b.type==='tower'?R.towerHp[b.tier-1]:R.barracksHp;
    return {...b,kind:'structure',y:heightAt(b.x,b.z),hp,maxHp:hp,shieldOpen:false,
      graceEnd:-100,targetId:null,nextShot:0,focusUntil:0};
  });
  s.sockets=SOCKETS.map((v,team)=>({...v,team,id:'socket'+team,kind:'socket',type:'socket',
    y:heightAt(v.x,v.z),armedAt:null,fuseEnd:null,channel:null,exposed:false,graceEnd:-100,shieldOpen:false}));
  if(s.options?.variant==='ancient-assault' && ['practice','private','unranked'].includes(s.options.mode)){
    for(const site of s.sockets){
      const center=world.CORE_CENTERS[site.team];
      site._ancientHull={...center,y:heightAt(center.x,center.z),id:'core-'+site.team,
        kind:'structure',type:'ancient',team:site.team};
      site.ancientHp=site.ancientMaxHp=330;
      site.ancientPhase='whole';
      site.ancientAwaitingWave=false;
      site._lastAncientWave=site._fractureWave=0;
    }
    s.hitAncient=(collider,shooter,damage)=>hitAncient(s,collider,shooter,damage);
  }
  s.siegeLanes=[{},{}]; s.siegeRoutes=[{},{}];
  for (const team of [0,1]) for(const lane of LANE_NAMES) {
    s.siegeLanes[team][lane]=gatherLaneStructures(s,team,lane);
    const surveyed=world.LANE_PATHS?.[team]?.[lane];
    const points=surveyed || (team?[...LANES[lane]].reverse():LANES[lane]);
    const route=makeRoute(points,SOCKETS[1-team]);
    route.spawnProgress=surveyed?0:(lane==='mid' && team===0?23:18);
    s.siegeRoutes[team][lane]=route;
  }
  if(midRush(s.options)){
    // The surveyed roads have different lengths. Both escorts should
    // have the same walk to their first tower in the single-lane race.
    const distance=s.siegeLanes.map((side,team)=>projectLane(world.LANE_PATHS[team].mid,side.mid.towers[0]).progress);
    const shortest=Math.min(...distance);
    for(const team of [0,1])s.siegeRoutes[team].mid.spawnProgress=distance[team]-shortest;
  }
  s.wavePullUntil=new Map(); s.nextWave=0; s.waveNumber=0; s.siegeBolts=[]; s.nextTargetScan=0;
}
function spawnHorn(s) {
  const n=++s.waveNumber, time=s.nextWave;
  const single=midRush(s.options);
  const veterans=veteranWave(s.options,time),leaderLane=veterans?vanguardLane(time,single):null;
  const closing=time>=R.surge, scheduled=closing || n%SIEGE_SCHEDULE.every===0;
  const moved=scheduled&&!closing?deploySiege(s,n,time,R.cap):null;
  // Take the opening totals before this tick resolves any waiting impacts.
  if(moved)trackSiege(s);
  s.nextWave+=R.horn;
  for(const team of [0,1]) for(const lane of LANE_NAMES) {
    if(single && lane!=='mid')continue;
    const amplified=!!s.hornWaves?.[team]?.[lane];
    if(amplified) delete s.hornWaves[team][lane];
    const count=s.creeps.filter(c=>c.team===team && c.lane===lane && alive(c)).length;
    const types=scheduled?['siege','melee','melee','melee','ranged']:['melee','melee','melee','ranged'];
    // The Bell adds the last slot of an ordinary wave. Never displace
    // infantry, borrow a slot from another lane or shift a scheduled siege.
    const bell=s.riverBell;
    const bonus=!scheduled && bell?.launch===time && bell.winner===team && prizeLane(bell)===lane;
    if(bonus){
      bell.launched=R.cap-count>types.length;
      const report=s._bellHistory?.find(r=>r.opens===bell.opens);
      if(report)report.launched=bell.launched;
      if(bell.launched)types.push('siege');
    }
    const transfer=moved?.[team];
    const doubled=transfer?.applied && transfer.lane===lane;
    if(doubled)types.push('siege');
    // Retain the original infantry IDs, offsets, caster bonuses and Horn.
    const first=transfer?.applied && transfer.from===lane?1:0;
    const hired=settleVanguard(s,time,team,lane,R.cap-count>types.length,changeCredits)
      ?types.push('melee')-1:-1;
    const end=Math.min(types.length,R.cap-count);
    const leader=lane===leaderLane?types.indexOf('melee',first):-1;
    const infantry=types.some((type,i)=>i>=first && i<end && i!==leader && i!==hired && type==='melee');
    const bannerHp=cashCampBanner(s,team,lane,infantry);
    const enemy=laneIndex(s,1-team,lane).racks;
    const extraHp=enemy.some(b=>b.barracks==='melee' && !alive(b))?20:0;
    const extraDmg=enemy.some(b=>b.barracks==='ranged' && !alive(b))?5:0;
    const route=s.siegeRoutes[team][lane];
    for(let i=first;i<end;i++) {
      const type=types[i],buffed=amplified && type==='melee';
      const vanguard=i===leader||i===hired,campHp=type==='melee'&&!vanguard?bannerHp:0;
      const stats=vanguard?VANGUARD:(veterans?VETERAN_RULES:CREEP_RULES)[type];
      const hp=(stats.hp+(type==='melee'?extraHp:0))*(buffed?1.25:1)+campHp;
      // Keep siege first for cap allocation, but assemble it behind the melee rank.
      const rank = vanguard?3.7:type==='melee' ? 3 : type==='ranged' ? 1.1 : 0;
      const offset = i===hired?1.9:type==='melee' ? (i-(scheduled?2:1))*.95 : doubled && type==='siege' ? (i===0?-.78:.78) : 0;
      const progress = route.spawnProgress+rank+.2;
      let point=routePosition(route,progress,offset);
      if (!canStand(point.x,point.z,.26,s.structures,team)) point=routePosition(route,progress);
      const unit=addLaneUnit(s,point,{team,lane,wave:n,index:i,type,hp,buffed:buffed||!!campHp,bonusDamage:type==='ranged'?extraDmg:0,progress,offset,time});
      if(vanguard)unit.vanguard=true;
      if(veterans)unit._veteran=true;
      if(bonus&&type==='siege')unit._riverBell=bell.opens;
    }
  }
  s.emit('wave',{wave:n,siege:scheduled});
  if(time===R.surge || time===R.closing || time===2340) s.emit('clock_warning',{seconds:time});
}
function isExposed(s,b) {
  return s.structures.every(o=>o.team!==b.team || o.tier!==4 || o.hp<=0);
}
// The normal bullet trace calls this only after resolving nearer bodies and cover.
function hitAncient(s,collider,shooter,damage) {
  const site=s.sockets[1-shooter.team];
  if(s.phase!=='live' || s.paused || shooter.hp<=0 || !shooter.connected ||
    collider!==site._ancientHull.id || site.ancientHp<=0 || d2(shooter,site._ancientHull)>R.gunReach**2)return null;
  setSocketState(s,site);
  if(!site.exposed || !site.shieldOpen)return null;
  const floor=site.ancientPhase==='whole' ? site.ancientMaxHp/2 : 0;
  const amount=Math.min(site.ancientHp-floor,Math.floor(damage*.35));
  if(amount<=0)return null;
  site.ancientHp-=amount;
  if(site.ancientPhase==='whole' && site.ancientHp===floor){
    objectiveMoment(s,shooter,'fracture');
    site.ancientPhase='fractured';
    site.ancientAwaitingWave=true;
    site._fractureWave=site._lastAncientWave;
    site.graceEnd=s.time;
    setSocketState(s,site);
  }else if(site.ancientHp===0){
    objectiveMoment(s,shooter,'ancient');
    site.ancientPhase='destroyed';
    site.shieldOpen=false;
    site.reason='destroyed';
  }
  return {actor:shooter.id,target:site.id,amount};
}
function setSocketState(s,b) {
  b.exposed=isExposed(s,b);
  if(b.exposed) updateWindow(s,b);
  if(b._ancientHull){
    b.reason=!b.exposed?'inner towers':b.ancientAwaitingWave?'new escort required':
      b.shieldOpen?'ancient open':'escort required';
    return;
  }
  b.reason=b.armedAt!==null?'armed':!b.exposed?'inner towers':s.time>R.timeLimit-R.plant-R.fuse+EPS?'clock expired':!b.shieldOpen?'escort required':'ready';
}
function holdingSocket(s,b,p) {
  return p.input?.interact && !p._equipmentHold && !p.input.fire && p.lastWeaponDraw!==s.time &&
    p.lastOperatorDamage!==s.time && inSocketReach(b,p);
}
function cancelChannel(s,b,channel,p) {
  if(p) p.siegeChannel=null;
  s.emit('channel_cancel',{socket:b.id,player:channel.playerId,action:channel.type});
  b.channel=null;
}
function runSocket(s,b) {
  setSocketState(s,b);
  if(b._ancientHull)return;
  let c=b.channel;
  if(c) {
    const p=s.players.find(p=>p.id===c.playerId);
    if(!p || !holdingSocket(s,b,p) || availableSocketAction(s,b,p,true)!==c.type ||
        p.lastOperatorDamage>c.start || p.lastWeaponDraw>c.start) {
      cancelChannel(s,b,c,p);
      return;
    }
    if(s.time+EPS<c.end) return;
    if(c.type==='plant') {
      b.armedAt=c.end;
      b.fuseEnd=c.end+R.fuse;
      s.emit('planted',{socket:b.id,team:p.team,player:p.id,fuseEnd:b.fuseEnd});
    } else if(c.end<=b.fuseEnd+EPS) {
      b.armedAt=null;b.fuseEnd=null;
      s.emit('defused',{socket:b.id,team:p.team,player:p.id});
    }
    p.siegeChannel=null;b.channel=null;
    return;
  }
  for(const p of s.players) {
    if(!holdingSocket(s,b,p)) continue;
    const type=availableSocketAction(s,b,p);
    if(!type) continue;
    b.channel={type,playerId:p.id,start:s.time,end:s.time+R[type]};
    p.siegeChannel=type;
    s.emit(type+'_start',{socket:b.id,player:p.id,team:p.team});
    break;
  }
}
function visible(s,a,b) {
  const dx=b.x-a.x,dz=b.z-a.z,fromY=(a.y||0)+(a.kind==='structure'?4:1.0);
  const dy=(b.y||0)+(b.kind==='structure'?2.8:(b.crouched ? .95 : 1.1))-fromY;
  const dist=Math.hypot(dx,dy,dz);
  if(dist<.01) return true;
  const ray={x:dx/dist,y:dy/dist,z:dz/dist};
  const skip=a.kind==='structure'?Math.min(dist,(a.radius+.12)/Math.max(.05,Math.hypot(ray.x,ray.z))):0;
  const start={x:a.x+ray.x*skip,y:fromY+ray.y*skip,z:a.z+ray.z*skip};
  const hit=rayCover(start,ray,Math.max(0,dist-.4-skip),s.structures);
  if(hit && hit.buildingId!==b.id) return false;
  return !smokeOccludes(s,start,{x:b.x,y:fromY+dy,z:b.z});
}
// A gun hit on its living melee screen gives the ranged partner one return cast.
function signalScreenHit(s,melee,attacker) {
  const guard=s.creeps.find(c=>c.type==='ranged' && c.team===melee.team && c.lane===melee.lane &&
    c.wave===melee.wave && alive(c));
  if(!guard || guard.rushUntil>s.time || guard._screenHit || guard.windupEnd!==undefined || guard.nextShot>s.time+CREEP_RULES.ranged.windup ||
     guard.ignoreOperatorUntil>s.time || d2(guard,melee)>8**2 ||
     d2(guard,attacker)>CREEP_RULES.ranged.range**2 ||
     distanceFromRoute(s.siegeRoutes[guard.team][guard.lane],attacker)>12 ||
     !visible(s,guard,melee) || !visible(s,guard,attacker) || !visible(s,attacker,guard))return;
  guard._screenHit={attacker:attacker.id,expires:s.time+CREEP_RULES.ranged.windup};
}
// A caster spends its next ordinary draw answering a burst into its wave.
const counterfireWindow=1.25;
function canCounterfire(s,c,shooter) {
  const distance=d2(c,shooter);
  return alive(shooter) && shooter.connected!==false && !(shooter.flashUntil>s.time) &&
    !(c.ignoreOperatorUntil>s.time) && distance>CREEP_RULES.ranged.range**2 && distance<=30**2 &&
    distanceFromRoute(s.siegeRoutes[c.team][c.lane],shooter)<=12 &&
    visible(s,c,shooter) && visibleCreep(s,shooter,c);
}
function sameGunner(shooter,mark) {
  return shooter.connected!==false && shooter.deaths===mark.life && shooter.bot===mark.bot;
}
function signalCounterfire(s,unit,shooter) {
  const c=unit.type==='ranged'?unit:s.creeps.find(other=>other.type==='ranged' &&
    other.team===unit.team && other.lane===unit.lane && other.wave===unit.wave);
  if(!c || c.rushUntil>s.time || !alive(c) || !canCounterfire(s,c,shooter) ||
     (c!==unit && (d2(c,unit)>8**2 || !visible(s,c,unit))))return;
  const history=c._waveGunners??=new Map();
  const mark=history.get(shooter.id);
  if(!mark || !sameGunner(shooter,mark) || s.time-mark.at>counterfireWindow){
    history.set(shooter.id,{tick:s.tick,at:s.time,life:shooter.deaths,bot:shooter.bot});
    return;
  }
  // Pellets and penetrating contacts from the same shot cannot prove a burst.
  if(mark.tick===s.tick)return;
  mark.tick=s.tick;mark.at=s.time;
  // A player who keeps farming from the same position can provoke the
  // next cast once the normal recovery is nearly over.
  if(c._screenHit || c.nextShot>s.time+counterfireWindow || c._counterfireDraw)return;
  c._screenHit={attacker:shooter.id,expires:s.time+counterfireWindow,counterfire:mark};
}
function startRangedDraw(s,c,target,damage) {
  c._windupPoint={x:target.x,y:target.y+.85,z:target.z};
  c._windupDamage=damage;
  c.windupEnd=s.time+CREEP_RULES.ranged.windup;
}
function chooseBuilding(s,c) {
  const candidates=laneIndex(s,1-c.team,c.lane);
  const tower=candidates.towers.find(alive);
  if(tower) return tower;
  const rack=nearest(c,candidates.racks,Infinity,alive);
  return rack || nearest(c,s.structures,Infinity,b=>b.team!==c.team && b.tier===4 && alive(b));
}
function chooseCreepTarget(s,c) {
  const stats=CREEP_RULES[c.type],route=s.siegeRoutes[c.team][c.lane];
  const legal=chooseBuilding(s,c);
  const building=legal && d2(legal,c)<=Math.max(16,stats.range)**2 ? legal:null;
  const operator=p=>p.team!==c.team && alive(p) && visible(s,c,p) &&
    distanceFromRoute(route,p)<=12 && s.time>=c.ignoreOperatorUntil;
  if(c.type!=='siege') {
    const agg=nearest(c,s.players,8,p=>operator(p) && s.players.some(v=>v.team===c.team &&
      d2(v,c)<=8**2 && v.lastOperatorAttacker===p.id && v.lastOperatorDamage>s.time-3));
    if(agg) return agg;
  }
  if((c.type==='siege'||c.vanguard) && building?.shieldOpen && visible(s,c,building)) return building;
  const opposing=nearest(c,s.creeps,12,v=>v.team!==c.team && alive(v) && visible(s,c,v));
  if(opposing) return opposing;
  if(building?.shieldOpen && visible(s,c,building)) return building;
  if(c.type!=='siege') {
    if(c.type==='melee' && c.lane!=='mid') {
      const pull=nearest(c,s.field,7,v=>v.kind==='neutral' && v.hp>0 && v.state==='engaged' &&
        (v.type==='small' || v.type==='medium') && distanceFromRoute(route,v)<=7 &&
        d2(v,{x:v.homeX,z:v.homeZ})<=18**2 && visible(s,c,v));
      if(pull) {
        const serial=c.team+':'+c.lane+':'+c.wave;
        if(!s.wavePullUntil.has(serial)) s.wavePullUntil.set(serial,s.time+4);
        if(s.time<s.wavePullUntil.get(serial)) return pull;
      }
    }
    return nearest(c,s.players,8,operator);
  }
  return null;
}
const marchSpeed=(s,c)=>c.rushUntil>s.time?cryRules.waveSpeed:2.8;
// A separation can be the last movement before a creep stands still.
// Keep the height used by sight and rendering with the resolved position.
function moveLaneUnit(s,c,dx,dz) {
  const next=moveCapsule(c.x,c.z,dx,dz,.26,s.structures,c.team);
  c.x=next.x;c.z=next.z;c.y=heightAt(c.x,c.z);
}
function seek(s,c,point,dt,spacingX=0,spacingZ=0) {
  const dx=point.x-c.x,dz=point.z-c.z,length=Math.hypot(dx,dz);
  if(length<.02 && !spacingX && !spacingZ) return;
  const scale=length<.02?0:Math.min(1,marchSpeed(s,c)*dt/length);
  moveLaneUnit(s,c,dx*scale+spacingX,dz*scale+spacingZ);
  if(length>=.02)c.yaw=Math.atan2(dx,-dz);
}
// After chasing a lane creep, rejoin the nearby stretch already reached on
// foot. A later bend beyond this short connected stretch is not a shortcut.
function rejoinAfterCreep(s,c,route) {
  const limit=Math.min(route.length-2,c.progress+11.2);
  let best=c.progress,nearest=1.5**2;
  for(const seg of route.segments) {
    if(seg.end<c.progress)continue;
    if(seg.start>limit)break;
    const projected=seg.start+(c.x-seg.x)*seg.dx+(c.z-seg.z)*seg.dz;
    const progress=Math.max(c.progress,seg.start,Math.min(seg.end,limit,projected));
    const point=routePosition(route,progress,c.offset);
    const distance=d2(c,point);
    if(distance<nearest){nearest=distance;best=progress;}
  }
  if(best<c.progress+1)return;
  const clear=point=>canStand(point.x,point.z,.26,s.structures,c.team);
  const steps=Math.ceil((best-c.progress)/.24);
  for(let i=0;i<=steps;i++)if(!clear(routePosition(route,c.progress+(best-c.progress)*i/steps,c.offset)))return;
  const landing=routePosition(route,best,c.offset);
  const connection=Math.max(1,Math.ceil(Math.sqrt(nearest)/.24));
  for(let i=1;i<=connection;i++){
    const u=i/connection;
    if(!clear({x:c.x+(landing.x-c.x)*u,z:c.z+(landing.z-c.z)*u}))return;
  }
  c.progress=best;
}
function walkLane(s,c,dt) {
  const route=s.siegeRoutes[c.team][c.lane];
  if(c._chasedCreep && !(c.lostUntil>s.time)){
    c._chasedCreep=false;
    rejoinAfterCreep(s,c,route);
  }
  const next=Math.min(route.length-2,c.progress+marchSpeed(s,c)*dt);
  let dest=routePosition(route,next,c.offset);
  if (c.offset && !canStand(dest.x,dest.z,.26,s.structures,c.team)) dest=routePosition(route,next);
  if(d2(c,dest)<1) c.progress=next;
  // Apply marching formation spacing across the scan interval so walkers do
  // not jump sideways and immediately turn back toward their lane point.
  const fraction=Math.min(dt,Math.max(0,s.nextTargetScan-s.time))/TARGET_SCAN_INTERVAL;
  seek(s,c,dest,dt,(c._marchSpaceX||0)*fraction,(c._marchSpaceZ||0)*fraction);
  if(s.time-c.watchTime>=2) {
    if(d2(c,{x:c.watchX,z:c.watchZ})<.25 && c.progress<route.length-3) {
      c.stuck+=s.time-c.watchTime;
      c.offset=0;
      if(c.stuck>=6) {
        // Search back along the same lane. A standing building can occupy the nearest sample.
        for(let behind=.5;behind<=8;behind+=.5) {
          const progress=Math.max(0,c.progress-behind),point=routePosition(route,progress);
          if(!canStand(point.x,point.z,.26,s.structures)) continue;
          c.x=point.x;c.z=point.z;c.y=heightAt(c.x,c.z);c.progress=progress;c.stuck=0;
          s.emit('creep_repath',{entity:c.id,x:c.x,z:c.z});
          break;
        }
      }
    } else c.stuck=0;
    c.watchTime=s.time;c.watchX=c.x;c.watchZ=c.z;
  }
}
function resolveBolts(s) {
  s.siegeBolts=s.siegeBolts.filter(b=>{
    if(s.time+EPS<b.end) return true;
    const radius=b.target.kind==='structure'?b.target.radius:b.target.kind==='creep'?1.05:.65;
    if(b.target.hp>0 && d2(b.target,b.point)<=radius**2 && !guardImpact(s,b))
      s.damage(b.target,b.damage,b.source,b.origin);
    return false;
  });
}
function separateWave(s) {
  // Combat clusters can converge on one point; keep their hit volumes individually legible.
  const bins=new Map();
  for(const c of s.creeps) {
    if(!alive(c)) continue;
    c._marchSpaceX=0;c._marchSpaceZ=0;
    const ix=Math.floor(c.x/1.4),iz=Math.floor(c.z/1.4);
    for(let dx=-1;dx<=1;dx++) for(let dz=-1;dz<=1;dz++) {
      const nearby=bins.get((ix+dx)*2048+iz+dz);
      if(!nearby)continue;
      for(const other of nearby) {
        let x=c.x-other.x,z=c.z-other.z;
        const d=Math.hypot(x,z);
        const space=.72+(c.vanguard?.12:0)+(other.vanguard?.12:0);
        if(d>=space)continue;
        if(d<.001){x=1;z=0;} else {x/=d;z/=d;}
        const nudge=(space-d)*.33;
        if(c.team===other.team && c.lane===other.lane && !c.targetId && !other.targetId) {
          c._marchSpaceX+=x*nudge;c._marchSpaceZ+=z*nudge;
          other._marchSpaceX-=x*nudge;other._marchSpaceZ-=z*nudge;
          continue;
        }
        moveLaneUnit(s,c,x*nudge,z*nudge);
        moveLaneUnit(s,other,-x*nudge,-z*nudge);
      }
    }
    const key=ix*2048+iz;
    if(!bins.has(key))bins.set(key,[]);
    bins.get(key).push(c);
  }
}
function tickCreeps(s,dt,scan,entities) {
  if(scan)separateWave(s);
  for(const c of s.creeps) {
    if(c.hp<=0) continue;
    let target=entities.get(c.targetId);
    if(c.guardUntil<=s.time)clearGuard(c);
    if(c.cryLockUntil<=s.time){delete c.cryLockUntil;delete c._cryLeader;}
    if(c.rushUntil<=s.time)delete c.rushUntil;
    const rushing=c.rushUntil>s.time;
    if(rushing){
      // Leave bolts already in flight and building draws alone. Abandon a
      // pursuit, including pending retaliation, without refunding an attack.
      if(c.targetId&&target?.kind!=='structure'){
        c._chasedCreep=true;
        c.targetId=null;target=null;
        delete c.windupEnd;delete c._windupPoint;delete c._windupDamage;
      }
      if(c.lostUntil>s.time)c._chasedCreep=true;
      c.lostUntil=0;
      c.lastSeen=null;
      delete c._screenHit;delete c._screenVolley;delete c._counterfireDraw;
    }
    if (c.windupEnd!==undefined) {
      if (s.time+EPS<c.windupEnd) continue;
      // A step after the tell can evade the bolt, and killing the source cancels it.
      if(target && alive(target) && (!c._screenVolley || visible(s,c,target)) &&
         (!c._counterfireDraw || sameGunner(target,c._counterfireDraw)))
        launchBolt(s,c,target,c._windupDamage,c._windupPoint);
      if(c._screenVolley){delete c._screenVolley;delete c._counterfireDraw;c.targetId=null;}
      delete c.windupEnd;
      delete c._windupPoint;
      delete c._windupDamage;
      continue;
    }
    if(c._screenHit?.expires<s.time)delete c._screenHit;
    if(c._screenHit && c.nextShot<=s.time) {
      const {attacker:id,counterfire}=c._screenHit;
      const attacker=entities.get(id);
      delete c._screenHit;
      if(attacker && alive(attacker) && (!target || target.kind==='creep') &&
         (counterfire
           ? sameGunner(attacker,counterfire) && canCounterfire(s,c,attacker)
           : d2(c,attacker)<=CREEP_RULES.ranged.range**2 && visible(s,c,attacker) && visible(s,attacker,c))) {
        if(counterfire)c._counterfireDraw=counterfire;
        c.targetId=attacker.id;
        c.yaw=Math.atan2(attacker.x-c.x,c.z-attacker.z);
        c.watchTime=s.time;c.stuck=0;c._screenVolley=true;
        startRangedDraw(s,c,attacker,(c._veteran?VETERAN_RULES:CREEP_RULES).ranged.operator+c.bonusDamage);
        c.nextShot=s.time+CREEP_RULES.ranged.interval;
        continue;
      }
    }
    if(rushing){
      // Keep the lane's normal order of objectives, shield and sight rules.
      // Follow the route up to the ordinary approach, then close for a hit.
      const next=chooseBuilding(s,c);
      const approach=next&&Math.max(16,CREEP_RULES[c.type].range+(next.radius??1.35));
      target=next?.shieldOpen&&d2(next,c)<=approach**2&&visible(s,c,next)?next:null;
      c.targetId=target?.id??null;
    }else if(scan || !target || !alive(target)) {
      if(!target && !scan) {
        if(c.lostUntil>s.time) seek(s,c,c.lastSeen,dt);
        else walkLane(s,c,dt);
        continue;
      }
      const previous=target;
      target=chooseCreepTarget(s,c);
      if(target?.kind==='player') {
        if(previous?.id!==target.id) c.pursuitStart=s.time;
        if(s.time>=c.pursuitStart+4) {c.ignoreOperatorUntil=s.time+2;target=null;}
      }
      if(!target && previous?.hp>0 && previous.kind==='player' && c.lastSeen && s.time<c.lastSeen.time+1) {
        c.lostUntil=c.lastSeen.time+1;
        c.targetId=null;seek(s,c,c.lastSeen,dt);
        continue;
      }
      c.targetId=target?.id??null;
      if(target) c.lastSeen={x:target.x,z:target.z,time:s.time};
    }
    if(!target) {walkLane(s,c,dt);continue;}
    c.watchTime=s.time;c.stuck=0;
    const stats=c.vanguard?VANGUARD:(c._veteran?VETERAN_RULES:CREEP_RULES)[c.type];
    const distance=Math.sqrt(d2(c,target));
    const reach=stats.range+(target.kind==='structure'?(target.radius??1.35):0);
    if(target.kind!=='creep')c._chasedCreep=false;
    if(distance>reach) {
      if(target.kind==='creep')c._chasedCreep=true;
      seek(s,c,target,dt);continue;
    }
    c.yaw=Math.atan2(target.x-c.x,c.z-target.z);
    if(c.nextShot>s.time) continue;
    const structure=target.kind==='structure',player=target.kind==='player';
    let damage=player?stats.operator:(structure?stats.structure:stats.ai)+c.bonusDamage;
    if(structure && s.time>=R.closing && c.type!=='siege') damage=Math.floor(damage*1.5);
    if(c.type==='melee') {
      c.lastFired=s.time;
      s.damage(target,damage,c);
      s.emit('creep_attack',{entity:c.id,kind:'melee',team:c.team,x:c.x,y:c.y+.8,z:c.z,
        toX:target.x,toY:target.y+.8,toZ:target.z});
    } else if (c.type==='ranged') {
      if (!visible(s,c,target)) continue;
      startRangedDraw(s,c,target,damage);
    } else launchBolt(s,c,target,damage);
    c.nextShot=s.time+stats.interval;
  }
}

function updateTower(s,b,scan,entities) {
  let target=entities.get(b.targetId);
  const inRange=v=>v && alive(v) && d2(v,b)<=R.towerRange**2;
  if(scan) {
    const seen=v=>v.team!==b.team && alive(v) && visible(s,b,v);
    const provoker=nearest(b,s.players,R.towerRange,p=>seen(p) && s.players.some(v=>
      v.team===b.team && d2(v,b)<=R.towerRange**2 && v.lastOperatorAttacker===p.id &&
      v.lastOperatorDamage>s.time-3));
    let next=provoker;
    if(!next && !b.provoked && inRange(target) && visible(s,b,target)) next=target;
    b.provoked=!!provoker;
    if(!next) next=nearest(b,s.creeps,R.towerRange,v=>v.type==='siege' && seen(v)) ||
      nearest(b,s.creeps,R.towerRange,seen) || nearest(b,s.players,R.towerRange,seen);
    if(next?.id!==b.targetId) {
      b.nextShot=Math.max(b.nextShot,s.time+R.towerDwell);
      b.targetId=next?.id??null;
    }
    target=next;
  }
  if(!inRange(target) || b.nextShot>s.time || !visible(s,b,target)) return;
  launchBolt(s,b,target,target.kind==='player'?28:48);
  b.nextShot=s.time+R.towerCycle;
}
export function damageSiege(s,target,incoming,source,attack) {
  if(!target || !alive(target) || !(incoming>0) || !source || source.team===target.team ||
      s.phase!=='live') return false;
  let n=incoming,escorted=false;
  if(target.kind==='structure') {
    if(source.kind!=='creep' && source.kind!=='player') return false;
    // Revalidate on the actual hit, including expiry and an escort that died this step.
    escorted=updateWindow(s,target);
    if(!target.shieldOpen || (source.kind==='creep' && !canEscort(s,target,source.lane)) ||
       (source.kind==='player' && d2(source,target)>R.gunReach**2)) return false;
    if(source.kind==='player') {
      const supportTower=target.type==='tower' && assaultSupportRounds(s.options,attack);
      // The lane orb lists its final tower value in the shop. It still requires the escort window above.
      if(!(attack==='orb'&&target.type==='tower'&&lanePerks(s.options)))n=Math.floor(n*(supportTower ? .5 : .35));
    }
  } else if(target.kind!=='creep') return false;
  if(n<=0) return false;
  const offer=escorted && target.type==='tower' && source.kind==='player' && witnessedTowerOffer(s,source,target,R.timeLimit);
  if(source.kind==='creep'&&target.kind==='creep')awardWave(s,source,target);
  const before=target.hp;
  if(target.kind==='creep'&&n>=before)clearEscort(s,source,target);
  target.hp=Math.max(0,target.hp-n);
  recordLaneHit(s,source,target,before,attack);
  if(target.type==='tower'){
    escortDamage(s,target,source,before-target.hp);
    rememberRallyHit(s,target,source);
  }
  if(target.type==='tower' && source.kind==='creep'){
    rememberWaveImpact(s,target,source,before-target.hp);
    rushImpact(s,source,target);
    if(matchXpEnabled(s))for(const p of s.players){
      if(target._waveImpact.witnessed.has(p.id) && d2(p,target)<=R.escort**2)
        earnMatchXp(s,p,'escort',target.id);
    }
  }
  if(fieldMatch(s.options) && target.kind==='creep' && source.kind==='player' && Object.hasOwn(WEAPONS,attack))signalCounterfire(s,target,source);
  if(target.hp>0) {
    if(target.kind==='creep' && source.kind==='player')noteLaneHit(s,target,source);
    if(offer)recordTowerDamage(s,source,offer,before-target.hp,adjustWallet);
    if(target.kind==='creep' && target.type==='melee' && source.kind==='player' &&
       alive(source) && Object.hasOwn(WEAPONS,attack))signalScreenHit(s,target,source);
    return true;
  }
  target.targetId=null;
  if(target.kind==='structure') {
    target.shieldOpen=false;
    if(target.type==='tower') rewardAll(s,1-target.team,100,'Tower destroyed');
    if(target.type==='tower' && source.kind==='player')objectiveMoment(s,source,'tower',target);
    if(offer)recordTowerDamage(s,source,offer,before,adjustWallet);
    s.emit('structure_destroyed',{entity:target.id,lane:target.lane,team:1-target.team,
      defender:target.team,tier:target.tier,building:target.type,barracks:target.barracks});
  } else {
    const nearby=s.players.filter(p=>p.team===1-target.team && alive(p) && d2(p,target)<=20**2);
    laneBounty(s,nearby,target,source);
    if(target.type==='ranged' && source.kind==='player' && alive(source))dropLaneAmmo(s,target);
  }
  return true;
}

export function tickSiege(s,dt) {
  if(s.phase!=='live') return;
  trackWavePlay(s);
  if(s.hitAncient){
    // All operators have fired this tick before a result is chosen.
    const fallen=s.sockets.filter(site=>site.ancientHp===0);
    if(fallen.length){
      s.end({winner:fallen.length===2?null:1-fallen[0].team,
        reason:fallen.length===2?'Both Ancients destroyed':'Ancient destroyed'});
      return;
    }
  }
  while(s.time+EPS>=s.nextWave && s.nextWave<(midRush(s.options)?MID_RUSH_SECONDS:R.timeLimit)) spawnHorn(s);
  resolveBolts(s);
  const scan=s.time+EPS>=s.nextTargetScan;
  if(scan) s.nextTargetScan=s.time+TARGET_SCAN_INTERVAL;
  const entities=new Map();
  for(const list of [s.players,s.creeps,s.structures,s.field]) for(const e of list) entities.set(e.id,e);
  for(const b of s.structures) {
    if(!alive(b)) continue;
    updateWindow(s,b);
    if(b.type==='tower') updateTower(s,b,scan,entities);
  }
  tickCreeps(s,dt,scan,entities);
  s.creeps=s.creeps.filter(alive);
  if(s.raceFinishes){
    if(s.time+EPS>=raceDuration(s.options))finishTowerRace(s);
    return;
  }
  for(const b of s.sockets) runSocket(s,b);
  const expired=s.sockets.filter(b=>b.fuseEnd!==null && s.time+EPS>=b.fuseEnd);
  for(const b of expired) s.emit('detonation',{socket:b.id,team:1-b.team});
  if(expired.length) s.end({winner:expired.length===2?null:1-expired[0].team,
    reason:expired.length===2?'double detonation':'detonation'});
  else if(s.time+EPS>=R.timeLimit) s.end({winner:null,reason:'time limit'});
}
