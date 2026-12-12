import {trackCounters,counterView} from './counterplay.js';
import {finalRoads} from './lane-record.js';
import {validCare} from './care.js';
import {supportView} from './support-feedback.js';
import {dressingChoice} from './combat.js';
import {aidView,readAid,seesAidEvent} from './field-aid.js';
import {cryEnabled,validCry,cryStatus,ownerCry,cryEvent} from './battle-cry.js';
import {trackSiege} from './siege-report.js';
import {supportMoment} from './assault-moments.js';
import {assaultLevels,validTalent,selectTalent,matchXpEnabled,matchXpView,claimMatchXp,validMatchXpChoice} from './match-xp.js';
import {laneSigil,resolveSigil,lanePerkView} from './lane-perks.js';
import {SIGILS} from './assault-support.js';
import {CREST} from './encounters.js';
import {openingPushView,towerPushView} from './push-contracts.js';
import {visibleEffects} from './bolt-view.js';
import {rallyTarget} from './reinforcements.js';
import {loadoutEnabled} from './loadout-rules.js';
import {isSalvageId,isDressingId,privatePickupId,laneAmmoVisible,laneDropEvent} from './lane-ammo.js';
import {isOpeningAssembly,openingCommand,fountainYaw} from './opening.js';
import {attackerWindow} from './tower-window.js';
import {captureShotView, incomingSector, projectShotView, visualEventRange} from './shot-visibility.js';
import {stableProjection,stableEvent} from './snapshot-rows.js';
import {localCreepRows,updateWaveFronts} from './wave-vision.js';
import { FOUNTAINS, heightAt, rayCover, MAP_REVISION as MAP_ID } from './map.js';
import {readBuyback,currentBuybackDeath} from './buyback.js';
import { WEAPONS, changeCredits, primaryTradeValue, ownerBuybackOffer, initCombat, tickCombat, tickReinforcements, readLoanChoice, damagePlayer, eyeHeight, sightClear, visibleCreep, visibleEntity as visible, equipmentInteraction, visibleTormentorSurface } from './combat.js';
import { initSiege, tickSiege, damageSiege, SIEGE_RULES } from './siege.js';
import { initField, tickField, damageField, onFieldDeath, publicRoshan, tormentorPulseLine, FIELD_RULES } from './field.js';
import {replyToOrder,squadCallView} from './squad-orders.js';
import {readHire,orderVanguard,hireForBotTeams,vanguardHireView} from './vanguard-hire.js';
import {directBell} from './bell-orders.js';
import {tickBell,bellView} from './river-bell.js';
import {siegePlanView} from './siege-plan.js';
import {towerRaceScore,midRush} from './tower-race.js';
import {FOUNTAIN_RUN} from './fountain-run.js';
import { committedSquad, committedDefenseAlly, noticeTowerAttackerHit, tickBots } from './bots.js';
import {tickDuel,duelView} from './river-duel.js';
import { tickPractice, isDrill } from './practice.js';
export {stoppedPlanningPing,refuseArmoryInput} from './combat.js';

export const RULESET='ancient-siege-1';
export const MAP_REVISION=MAP_ID;
const roles=['scout','warden','quartermaster','medic','trickster'];
const calls=[['Finch','Lock','Pack','Patch','Cue','Kestrel'],['Rook','Latch','Mule','Stitch','Echo','Flint']];
const names=['Radiant','Dire'];
export function createGame(options={}) {
  if(options.singleLane!==undefined && !midRush(options)){
    options={...options};
    delete options.singleLane;
  }
  let seed=(options.seed??70142)>>>0,serial=0,emitted=0;
  // The shortest countdown must also finish the starter primary's 0.55 s draw.
  const soloOpeningPending=options.mode==='practice'&&options.soloOpening===true;
  const g={options,soloOpeningPending,time:soloOpeningPending?-36/64:-25,tick:0,phase:'assembly',result:null,players:[],creeps:[],structures:[],sockets:[],field:[],effects:[],events:[],inputs:{}, sightings:[{},{}],
    rng(){ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; },
    get eventCount(){return emitted;},
    // Each pellet can reach at most two physical surfaces (one thin panel and
    // a stopping surface). Leave 32 IDs in each phase for its real contacts,
    // credits, drops and deaths, including a pierced creep's five-way bounty.
    // An unseen contact cannot shift a public splinter or the next muzzle event.
    openPellet(){
      const start=serial;let surface=0;
      return {
        surface(){serial=Math.max(serial,start+32*(++surface));},
        finish(){serial=Math.max(serial,start+96);}
      };
    },
    emit(type,data={},flight) {
      emitted++;
      const event={...data,type,id:++serial,t:g.time,tick:g.tick};
      if(type==='dressing'||type==='field_aid_heal'||type==='signature')supportMoment(g,event);
      if(type==='shot'||type==='impact'||flight?.point)captureShotView(g,event,flight,visible);
      if(type==='horn_windup')captureHornOnset(g,event);
      if(flight?.frogRelease) {
        const witnesses=g.players.filter(p=>distance(p,event)<=visualEventRange && seesFrog(g,p,event));
        frogReleases.set(event,new Set(witnesses.map(p=>p.id)));
      }
      if(g.events.length>=768)g.events.splice(0,256);
      g.events.push(event);
      return event;
    },
    damage(target,amount,source,attack,region){
      if(!target || !(amount>0) || target.hp<=0 || g.phase==='ended')return 0;
      const before=target.hp;
      const sigil=(target.kind==='creep'||target.kind==='neutral')&&laneSigil(g,source,target,attack);
      if(sigil==='giant')amount*=SIGILS.giant;
      if(target.kind==='player'){
        damagePlayer(g,target,amount,source,attack,region);
        if(g.duel && source?.kind==='player' && before>target.hp && Object.hasOwn(WEAPONS,attack))
          g._duelHits[source.team]++;
        if(target.bot && target.hp>0 && target.hp<before)noticeTowerAttackerHit(g,target,source,attack);
        if(target.hp<=0 && before>0){
          if(g.raceFinishes && source?.kind==='player' && source.team!==target.team)g.raceFinishes[source.team]++;
          onFieldDeath(g,target);
        }
      } else if(target.kind==='creep'||g.structures.includes(target))damageSiege(g,target,amount,source,attack);
      else damageField(g,target,amount,source,attack);
      if(sigil&&before>target.hp)resolveSigil(g,source,target,sigil);
      if(source?._riverBell && target.kind==='structure' && before>target.hp){
        const report=g._bellHistory?.find(r=>r.opens===source._riverBell);
        if(report)report.damage+=before-target.hp;
      }
      return before-target.hp;
    },
    end(result){if(g.result)return;g.result={...result,time:g.time};g.phase='ended';tickField(g,0);trackSiege(g);g.emit('result',g.result);}
  };
  if(options.variant==='tower-race')g.raceFinishes=[0,0];
  // Append the two trial seats so the original ten retain their team, voice and replay IDs.
  const count=loadoutEnabled(g) && ['practice','private'].includes(options.mode) && options.roster==='6v6' ? 12 : 10;
  for(let i=0;i<count;i++){
    const extra=i>=10;
    const team=extra?i-10:Number(i>=5);
    const seat=extra?5:i%5;
    const faction=options.factions?.[team]??(team?'T':'CT');
    const role=roles[seat%roles.length],callsign=calls[Number(faction==='T')][seat],f=FOUNTAINS[team];
    const x=f.x+(extra?0:(seat-2)*.85),z=f.z+(extra?1.1:0);
    const p={id:'p'+i,kind:'player',team,faction,role,name:callsign,callsign,bot:true,connected:true,x,y:heightAt(x,z),z,yaw:fountainYaw(team,x,z),pitch:0,input:{seq:0}};
    if(extra)p._teamSeat=seat;
    g.players.push(p);g.inputs[p.id]=p.input;
  }
  initCombat(g);initSiege(g);initField(g);
  return g;
}

export function setInput(g,id,input){
  const p=g.players.find(p=>p.id===id);
  if(!p || !input || !Number.isSafeInteger(input.seq) || input.seq<=(p.input?.seq??-1))return false;
  // A command in flight as the duel changes banks belongs to the old body.
  // Consume its sequence without carrying across the previous aim or trigger.
  if(g.duel && input.duelRound!==undefined && input.duelRound!==g.duel.round){
    p.input=g.inputs[id]={...p.input,seq:input.seq};
    return true;
  }
  const n=(v,a,b)=>Number.isFinite(v)?Math.max(a,Math.min(b,v)):0;
  const next={seq:input.seq,mx:n(input.mx,-1,1),mz:n(input.mz,-1,1),yaw:n(input.yaw,-1e6,1e6)%(Math.PI*2),pitch:n(input.pitch,-1.52,1.52)};
  for(const key of ['fire','scope','walk','crouch','jump','interact','reload','tool','recall','useItem','drop','refund','loan'])next[key]=input[key]===true;
  for(const key of ['slot','throw','ping','deploy'])if(['string','number','boolean'].includes(typeof input[key]))next[key]=typeof input[key]==='string'?input[key].slice(0,24):input[key];
  if(input.buyback!==undefined){
    const request=readBuyback(input.buyback);
    if(!request)return false;
    if(currentBuybackDeath(g,p,request))next.buyback=request;
  }
  if(input.loanChoice!==undefined){
    next.loanChoice=readLoanChoice(input.loanChoice);if(!next.loanChoice)return false;
  }
  if(input.firePress!==undefined){
    if(!Number.isSafeInteger(input.firePress)||input.firePress<0||input.firePress>input.seq)return false;
    next.firePress=input.firePress;
  }
  if(input.hireVanguard!==undefined&&!readHire(input.hireVanguard))return false;
  if(input.firePressTick!==undefined){
    if(!Number.isSafeInteger(input.firePressTick)||input.firePressTick<0||input.firePressTick>g.tick)return false;
    next.firePressTick=input.firePressTick;
  }
  if(assaultLevels(g) && input.fieldAid!==undefined){
    next.fieldAid=readAid(input.fieldAid);
    if(!next.fieldAid)return false;
  }
  if(assaultLevels(g)&&input.care!==undefined){
    if(!validCare(input.care))return false;
    if(g.phase==='live'&&!g.paused&&p.connected&&p.hp>0)next.care=input.care;
  }
  if(cryEnabled(g)&&input.cry!==undefined){
    if(!validCry(input.cry))return false;
    if(g.phase==='live'&&!g.paused&&p.connected&&p.hp>0)next.cry=input.cry;
  }
  if(assaultLevels(g) && input.talent!==undefined){
    if(!validTalent(input.talent))return false;
    selectTalent(g,p,input.talent);
  }
  if(loadoutEnabled(g) && (input.xpChoice!==undefined || input.xpGrant!==undefined)){
    if(!validMatchXpChoice(input))return false;
    claimMatchXp(g,p,input,WEAPONS);
  }
  if(typeof input.buy==='string')next.buy=input.buy.slice(0,24);
  if(Array.isArray(input.buy))next.buy=input.buy.filter(v=>typeof v==='string').slice(0,8).map(v=>v.slice(0,24));
  next.viewTime=n(input.viewTime??g.time,g.time-.15,g.time);
  if(g.soloOpeningPending && input.soloReady===true && p.connected && !p.bot && p.hp>0)
    g.soloOpeningPending=false;
  if(input.hireVanguard&&!p.bot&&!input.buy&&!input.fieldAid&&!input.buyback&&!input.refund)
    orderVanguard(g,p,input.hireVanguard,changeCredits);
  if(input.bellOrder!==undefined&&!p.bot)directBell(g,p,input.bellOrder);
  if(input.squadReply!==undefined)replyToOrder(g,p,input.squadReply);
  p.input=g.inputs[id]=isOpeningAssembly(g)?openingCommand(next):next;
  return true;
}

export function stepGame(g,dt=1/64){
  if(g.phase==='ended')return;
  // Admission and the ordinary fountain ledger still tick before the owner
  // has presented a frame. The match clock starts on recorded owner input.
  if(!g.soloOpeningPending)g.time=Math.min(SIEGE_RULES.timeLimit,g.time+dt);
  g.tick++;
  if(g.options.mode==='duel')return tickDuel(g,dt);
  if(g.time>=0&&g.phase==='assembly'){
    if(isOpeningAssembly(g))for(const p of g.players){
      // Mid Rush uses the full departure sprint so every seat can catch
      // the first Mid wave. Firing, scoping or leaving home still ends it.
      if((cryEnabled(g)||midRush(g.options))&&p.hp>0&&p.connected)
        p.fountainRun={until:g.time+(midRush(g.options)?FOUNTAIN_RUN.seconds:5)};
      // A delayed pre-horn trigger may arrive after the first live snapshot.
      p._firstFireTick=g.tick;
      p._blockedFirePress=Math.max(p._blockedFirePress??-1,p.input?.seq??-1);
    }
    g.phase='live';g.emit('horn',{});
  }
  tickPractice(g,dt);
  if(!isDrill(g))tickBots(g,dt);
  tickCombat(g,dt,false);
  // No positions, field clocks or rewind history advance during renderer readiness.
  if(g.soloOpeningPending)return;
  tickField(g,dt);
  hireForBotTeams(g,changeCredits);
  if(!['tour','range'].includes(g.options.mode))tickSiege(g,dt);
  tickBell(g,dt);
  if(g._siegePlan){trackSiege(g);trackCounters(g);}
  tickReinforcements(g,dt);
  if(g.tick%8===0)updateSpotting(g);
  if(g.tick%16===0)updateWaveFronts(g);
}

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
// The reduced-intensity flare substitutes another opaque colour for the same interval.
const fullyFlashed=(game,player)=>player.flashUntil>Math.max(0,game.time);
function updateSpotting(g){
  for(const p of g.players){
    const seen=p._spot??={};
    for(const t of g.players){
      if(p.team===t.team)continue;
      const dx=t.x-p.x,dz=t.z-p.z,d=Math.hypot(dx,dz);
      if(p.hp<=0||fullyFlashed(g,p)||t.hp<=0||d>35||(dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw))<d*.48||!visible(g,p,t,35)){delete seen[t.id];continue;}
      seen[t.id]??=g.time;
      if(g.time-seen[t.id]>=.25)g.sightings[p.team][t.id]={id:t.id,x:t.x,z:t.z,t:g.time,ends:g.time+1.5};
    }
  }
}
const project=(v,keys)=>{const out={};for(const k of keys)if(v[k]!==undefined)out[k]=v[k];return out;};
const publicSeat=['id','team','faction','name','callsign','role','kills','deaths','assists','bot','connected','kind'];
const publicBuyback=['at','death','respawnAt'];
const pose=['x','y','z','yaw','pitch','hp','maxHp','weapon','slot','crouched','scoped','lastFired','reloadUntil','drawUntil','vx','vz','protectedUntil','reviveAt','respawnAt','toolReadyAt','toolUsedAt','channel','fieldChannel','aegisUntil','hornUntil','lotus','flashUntil','speed','onGround','lastDamaged','lastDamageCause','recoil','siegeChannel','toolChannel','grounded','protectionUntil','rearmUntil','deathCause'];
const wallet=['credits','utility','primary','sidearm','loanEligible','buyQueue','deploy','lastBuy','lastDeath','basket','ack','lastShotAt','spread','mode','deploymentPads','safePads','queuedBuy','padStatus','hasteUntil'];
const publicEvent=new Set(['result','horn','wave','siege_commit','structure_destroyed','planted','defused','detonation','clock','clock_warning','kill','death','aegis_claimed','horn_used','roshan_death','tormentor_death','elimination','rune_spawn','rune_preview','chasm_priming','boss-awake','boss-defeated','boss-migration','boss-arrived']);
const soundRange={shot:60,step:17,land:21,reload:14,equip:14,plant_start:12,defuse_start:12,channel_cancel:12,throw:17};
function coarseSound(e,origin,listener,obscured){
  const dx=origin.x-listener.x,dz=origin.z-listener.z,bearing=Math.round(Math.atan2(dx,dz)/(Math.PI/4))*Math.PI/4;
  const d=Math.max(3,Math.round(Math.hypot(dx,dz)/5)*5);
  return {id:e.id,t:e.t,type:e.type,tick:e.tick,weapon:e.weapon,...(obscured?{occluded:true}:{}),x:listener.x+Math.sin(bearing)*d,y:listener.y+1,z:listener.z+Math.cos(bearing)*d};
}
// A Horn onset is heard once at its emission position. Keeping each ear's
// projection fixed prevents camera movement from refining a concealed position.
const hornOnsets=new WeakMap();
const frogReleases=new WeakMap();
// Neutral body rows have a local draw radius. A combat tell also needs a
// current ray to the frog itself, below its 0.94 m crown.
function seesFrog(g,observer,body) {
  if(g.phase!=='live'||observer.hp<=0||observer.flashUntil>g.time)return false;
  return sightClear(g,{x:observer.x,y:observer.y+eyeHeight(observer),z:observer.z},
    {x:body.x,y:(body.y??heightAt(body.x,body.z))+.6,z:body.z});
}
const publicBuybackFields=['id','t','tick','type','actor','team','respawnAt'];
const publicHornFields=['id','type','t','tick','team'];
function captureHornOnset(g,event){
  const carrier=g.players.find(p=>p.id===event.actor);
  if(!carrier)return;
  const ears=new Map(),sourceY=event.y??heightAt(event.x,event.z)+.8;
  for(const ear of g.players){
    if(ear.hp<=0)continue;
    const earY=ear.y+(ear.crouched?1.06:1.62);
    const dx=event.x-ear.x,dz=event.z-ear.z;
    const range=Math.hypot(dx,sourceY-earY,dz);
    if(range>=42)continue;
    if(ear.team===carrier.team){
      ears.set(ear.id,{clear:stableEvent(event)});continue;
    }
    const bearing=Math.round(Math.atan2(dx,dz)/(Math.PI/4))*Math.PI/4;
    const band=Math.max(3,Math.min(40,Math.round(range/5)*5));
    const covered=range>1.2&&!!rayCover({x:ear.x,y:earY,z:ear.z},
      {x:dx/range,y:(sourceY-earY)/range,z:dz/range},range-.45,g.structures);
    const coarse={id:event.id,type:event.type,t:event.t,tick:event.tick,duration:event.duration,occluded:true,covered,
      x:ear.x+Math.sin(bearing)*band,y:earY,z:ear.z+Math.cos(bearing)*band};
    ears.set(ear.id,{coarse,clear:visible(g,ear,carrier)?stableEvent(event):null});
  }
  hornOnsets.set(event,ears);
}
const privateEvent=new Set(['notice','credits','queued','purchase','buy','credit','reward','hit','pickup','shield_hit','refund','respawn','damage','hitmarker']);
const personalCredits=new Set(['buyback','Level bonus','Bounty sigil','Vanguard hire','Vanguard refund']);
export const isPersonalCredit=e=>e.type==='credits'&&personalCredits.has(e.reason);
export const isArmoryAdmissionNotice=e=>e.type==='notice'&&e.action==='armory'&&Number.isSafeInteger(e.inputSeq);
const creepFields=['id','x','y','z','yaw','kind','type','team','lane','hp','maxHp','amplified','vanguard','lastFired','windupEnd'];
function networkPose(entity,keys){
  const out=project(entity,keys);
  // The 3D view interpolates centimetre positions. Full-precision poses stay on the authority for ray tests and replays.
  for(const key of ['x','y','z','vx','vz'])if(Number.isFinite(out[key]))out[key]=Math.round(out[key]*100)/100;
  for(const key of ['yaw','pitch'])if(Number.isFinite(out[key]))out[key]=Math.round(out[key]*4096)/4096;
  return out;
}
const buildingFields=['id','kind','type','x','y','z','yaw','radius','team','lane','tier','barracks','hp','maxHp','shieldOpen','lastFired','targetId'];
const fieldFields=['id','name','kind','type','team','x','y','z','yaw','ends','charges','ownerTeam','pit','pendingPit','active','state','spawnAt','readyAt','windup','destination','respawnAt','stock','amount','charge','magazinesPerClaim','radius','side','effect','preview','previewAt','owner','darkUntil','activeUntil','flareUntil','progress','expires','windupEnd'];
const omitted=new Set(['target','owner','damageLog','threat','input','route','path']);
function cleanSnapshotRow(entity){
  const row={};
  for(const k of Object.keys(entity))if(k[0]!=='_'&&!omitted.has(k)&&typeof entity[k]!=='function')row[k]=entity[k];
  return row;
}
const eliminationFields=['id','tick','type','t','actor','target','cause','source'];
const groundPickupFields=['id','name','kind','type','team','x','y','z','charge'];
const fieldWithHealth=[...fieldFields,'hp','maxHp','attack','windupUntil'];
function playerView(cache,t,viewer,seen){
  const publicRow=cache.publicRow??={...project(t,publicSeat),alive:t.hp>0,
    ...(t.buyback?{buyback:stableProjection(t.buyback,publicBuyback)}:{})};
  if(t===viewer)return cache.own??={...publicRow,...project(t,pose),...(cache.wallet??=project(t,wallet)),
    ...(t.hp>0&&t.slot!=='knife'?{shotBurst:t.burst}:{}),
    ...(t.hp>0&&t.fountainRun?{fountainRun:t.fountainRun}:{}),
    ...(t.hp>0&&t.grounded===false?{vy:t.vy}:{}),
    ...(t.armoryReceipt?{armoryReceipt:t.armoryReceipt}:{}),...(t.loanElection?{loanElection:t.loanElection}:{}),...(t.reinforcement?{reinforcement:t.reinforcement}:{})};
  if(t.team===viewer.team){
    if(!cache.ally){
      cache.ally={...publicRow,...(cache.rounded??=networkPose(t,pose)),...(cache.wallet??=project(t,wallet))};
      if(privatePickupId(t.fieldChannel?.id))delete cache.ally.fieldChannel;
    }
    return cache.ally;
  }
  if(!seen)return publicRow;
  if(!cache.enemy){
    cache.enemy={...publicRow,...(cache.rounded??=networkPose(t,pose))};
    for(const key of ['siegeChannel','toolChannel','channel','fieldChannel'])delete cache.enemy[key];
    if(t.hp>0&&t.toolChannel?.kind==='medic')cache.enemy.dressingActive=true;
  }
  return cache.enemy;
}
export function snapshotFrame(g){
  // Only active distant draws need a private owner lookup. Never serialize the target or the index.
  let counterDraws,cryLocks;
  const creeps=g.creeps.map(c=>{
    if(c._counterfireDraw && c.hp>0 && c.windupEnd>g.time)(counterDraws??=new Map()).set(c.id,c);
    if(c.cryLockUntil>g.time)(cryLocks??=new Map()).set(c.id,c.cryLockUntil);
    const row=networkPose(c,creepFields);
    if(c._riverBell){row.bellEngine=true;row.bellOpens=c._riverBell;}
    return c.rushUntil>g.time||c.guardUntil>g.time?Object.assign(row,cryStatus(c,g.time)):row;
  });
  return {creeps,cryLocks,counterDraws,roshan:publicRoshan(g),aegisBearerId:g.players.find(p=>p.aegisUntil>0&&p.aegisUntil>g.time)?.id??null,
    buildings:g.structures.map(s=>stableProjection(s,buildingFields)),
    field:g.field.map(f=>stableProjection(f,f._laneAmmo||f._salvage?groundPickupFields:fieldWithHealth)),recent:g.events.filter(e=>e.t>=g.time-5),
    eventRows:new Map(),playerViews:g.players.map(()=>({})),effects:g.effects.map(cleanSnapshotRow),sockets:g.sockets.map(cleanSnapshotRow),
    players:new Map(g.players.map(p=>[p.id,p]))};
}
export function snapshot(g,viewerId,frame=snapshotFrame(g)){
  const me=g.players.find(p=>p.id===viewerId);
  if(!me)throw Error('A player seat is required');
  const observer=me.hp>0?me:g.players.find(p=>p.team===me.team&&p.hp>0&&p.id===me.spectating)??g.players.find(p=>p.team===me.team&&p.hp>0)??me;
  const liveView=observer.hp>0;
  const canSeeEnemyPose=liveView&&!fullyFlashed(g,observer);
  const seen=new Set(g.players.filter(t=>t.team===me.team||(liveView&&visible(g,observer,t))).map(t=>t.id));
  const players=g.players.map((t,i)=>{
    let row=playerView(frame.playerViews[i],t,me,canSeeEnemyPose&&seen.has(t.id));
    if(row.alive&&row.hp!==undefined&&(t.rushUntil>g.time||t.guardUntil>g.time))row={...row,...cryStatus(t,g.time)};
    if(t!==me)return row;
    const hurtSector=incomingSector(g,t,seen);
    if(hurtSector!==undefined)row={...row,hurtSector};
    const tradeValue=primaryTradeValue(g,t);
    if(tradeValue)row={...row,tradeValue};
    if(t._fieldOrder)row={...row,reservedBuy:t._fieldOrder.id};
    const roads=finalRoads(g,t);
    if(roads)row={...row,roads};
    const support=supportView(g,t,dressingChoice);
    if(support)row={...row,support};
    const offer=ownerBuybackOffer(g,t);
    if(offer)row={...row,buybackOffer:offer};
    if(isSalvageId(row.fieldChannel?.id)||isDressingId(row.fieldChannel?.id)){
      const drop=g.field.find(f=>f.id===row.fieldChannel.id);
      if(!drop||drop.taken||drop.expires<=g.time||!laneAmmoVisible(g,t,drop)){
        const {fieldChannel,...current}=row;row=current;
      }
    }
    const equipment=equipmentInteraction(g,t);
    const equipmentInteractHeld=g.phase==='live' && !g.paused && t.hp>0 && t.connected!==false && t.input?.interact && t._equipmentHold;
    const receipts=t._engagementReceipts?.filter(r=>r.at>=g.time-4 && r.at<=g.time);
    const pushes=t._ownerPushFloor?t._pushReceipts?.slice(t._ownerPushFloor):t._pushReceipts;
    const treatment=t._campDressing;
    const treated=treatment && t.hp>0 && t.connected!==false && g.time>=treatment.at && g.time<treatment.at+1.25;
    const openingPush=openingPushView(g,t);
    const towerPush=towerPushView(g,t,SIEGE_RULES.timeLimit);
    const matchXp=matchXpEnabled(g)&&matchXpView(t,g);
    if(matchXp?.reinforcement?.armed&&t.hp>0&&g.phase==='live'&&t.toolReadyAt<=g.time){
      const {target,issue}=rallyTarget(g,t);
      if(target)matchXp.reinforcement.targetLane=target.lane;
      else matchXp.reinforcement.issue=issue;
    }
    return {...row,...ownerCry(g,t),...(matchXp?{matchXp}:{}),...(towerPush?{towerPush}:{}),...(pushes?.length?{pushReceipts:pushes}:{}),...(openingPush?{openingPush}:{}),...(receipts?.length?{engagementReceipts:receipts}:{}),
      ...lanePerkView(g,t),...(treated?{campDressing:treatment}:{}),
      ...(t.hp>0 && t.connected && t._crest && t._crest.bot===t.bot && g.time<t._crest.at+CREST.cooldown ?
        {crestReadyAt:t._crest.at+CREST.cooldown}:{}),
      ...(t.hp>0 && t.connected && t._crest?.life===t.deaths && t._crest.bot===t.bot &&
        g.time>=t._crest.at && g.time-t._crest.at<2 ?
        {crestGain:{heal:t._crest.heal,rounds:t._crest.rounds}}:{}),
      ...(t.hp>0 && t.connected && t._rally?.life===t.deaths && t._rally.bot===t.bot &&
        t.lastDamaged<t._rally.at && g.time-t._rally.at<.85 ? {rallyHeal:t._rally.amount}:{}),
      ...(t.hp>0&&t._armorRemaining>0&&t.utility.includes('armor')?{armorRemaining:t._armorRemaining}:{}),
      ...(t.hp>0&&t._returnArmor>0?{armorRemaining:t._returnArmor}:{}),
      ...(t.hp>0&&t._packHeal?.life===t.deaths&&t._packHeal.at<=g.time&&g.time-t._packHeal.at<1.5?{packHeal:t._packHeal.amount}:{}),
      ...(t.hp<=0&&!t.reforming&&t._lostPrimary?.death===t.deaths?{lostPrimary:t._lostPrimary}:{}),
      ...(t.hp<=0&&t._deathRecap?{deathRecap:t._deathRecap}:{}),...(equipment?{equipmentInteraction:equipment}:{}),...(t.recallUntil>g.time?{recallUntil:t.recallUntil}:{}),
      ...(equipmentInteractHeld?{equipmentInteractHeld:true}:{}),
      ...(t.gateUntil>g.time?{gateUntil:t.gateUntil}:{}),...(t.gateReceipt?{gateReceipt:t.gateReceipt}:{})};
  });
  const audibleOrVisible=e=>{
    if(isPersonalCredit(e))return e.actor===me.id;
    if(e.type==='field_aid'||e.type==='field_aid_heal')return seesAidEvent(frame,e,me);
    // The physical lane case discloses itself through its scoped field row.
    if(laneDropEvent(e) || e.type==='camp_dressed')return false;
    if(e._laneAmmo || e.type==='gear_claimed')return e.actor===me.id;
    if(publicEvent.has(e.type))return true;
    if(isArmoryAdmissionNotice(e)||(e.type==='notice'&&e.action==='siege'))return e.actor===me.id;
    if(e.type==='knife_swing'||e.type==='loan'||(e.type==='travel_blocked'&&e.travel==='gate'))return e.actor===me.id;
    if(e.type==='dressing')return e.actor===me.id||e.target===me.id;
    if(e.type==='signature')return e.target===me.id&&e.id>(me._signatureFloor??0);
    if(e.type==='resupply')return e.actor===me.id||e.supplier===me.id;
    const actor=frame.players.get(e.actor??e.player??e.playerId);
    if(privateEvent.has(e.type))return actor?.team===me.team;
    if(e.type==='ping'||e.type==='watcher_signal'||e.type==='shrine_snapshot')return e.team===me.team;
    if(!liveView)return false;
    if(actor && !seen.has(actor.id))return soundRange[e.type] && distance(Number.isFinite(e.x)?e:actor,observer)<=soundRange[e.type];
    if((e.type==='impact'||e.type==='hit')&&e.target&&!seen.has(e.target)&&g.players.some(p=>p.id===e.target))return false;
    const origin=Number.isFinite(e.x)?e:actor;
    const remoteShot=e.type==='shot'&&actor?.id!==observer.id;
    return origin && distance(origin,observer)<=(remoteShot?soundRange.shot:visualEventRange);
  };
  const events=[];
  for(let i=frame.recent.length-1;i>=0&&events.length<96;i--){
    const e=frame.recent[i];
    if(e.id<=me._ownerEventFloor)break;
    if(e.type==='battle_cry'||e.type==='guard_block'){
      const receipt=cryEvent(e,me);
      if(receipt)events.push(receipt);
      continue;
    }
    if(e.type==='horn_windup'){
      const channel=frame.players.get(e.actor)?.fieldChannel;
      if(liveView && channel?.action==='horn' && channel.start===e.t && g.time<channel.end){
        const onset=hornOnsets.get(e)?.get(observer.id);
        if(onset)events.push(onset.clear&&seen.has(e.actor)?onset.clear:onset.coarse);
      }
      continue;
    }
    if(e.type==='buyback'){events.push(stableProjection(e,publicBuybackFields));continue;}
    if(e.type==='horn_used'){
      // A completed Horn announces the faction and its marked wave globally.
      // Its public packet does not reveal the carrier to distant participants.
      events.push(stableProjection(e,publicHornFields));continue;
    }
    if(!audibleOrVisible(e))continue;
    if(e.type==='camp-bolt') {
      const witnesses=frogReleases.get(e);
      if(witnesses && (!witnesses.has(observer.id)||!seesFrog(g,observer,e)))continue;
    }
    const actor=frame.players.get(e.actor??e.player);
    const obscured=actor&&!seen.has(actor.id);
    const origin=Number.isFinite(e.x)?e:actor;
    // Gunfire carries farther than precise muzzle and tracer information.
    if((obscured&&soundRange[e.type])||(e.type==='shot'&&distance(origin,observer)>visualEventRange)){
      events.push(coarseSound(e,origin,observer,obscured));continue;
    }
    if(e._laneAmmo){
      const {_laneAmmo,...claim}=e;events.push(claim);continue;
    }
    const ballistic=projectShotView(e,observer.id);
    if(ballistic===null)continue;
    if(ballistic){events.push(ballistic);continue;}
    let row=frame.eventRows.get(e);
    if(!row){
      row=e.type==='elimination'?stableProjection(e,eliminationFields):stableEvent(e);
      frame.eventRows.set(e,row);
    }
    events.push(row);
  }
  events.reverse();
  const eyes={x:observer.x,y:observer.y+eyeHeight(observer),z:observer.z};
  const localCreeps=localCreepRows(g,observer,me.team,frame.creeps).map(row=>{
    if(row.team===me.team){
      const until=frame.cryLocks?.get(row.id);
      if(until!==undefined)row={...row,cryLockUntil:until};
    }else if((row.rushUntil||row.guardUntil)&&(!canSeeEnemyPose||!visibleCreep(g,observer,row,eyes))){
      const {rushUntil,guardUntil,...body}=row;
      row=body;
    }
    if(row.windupEnd===undefined)return row;
    // Allied positions and the short draw-list visibility cache alone do not authorize a tell.
    const tip={x:row.x,y:row.y+1,z:row.z};
    if(liveView && !(observer.flashUntil>g.time) && distance(observer,row)<=36 && sightClear(g,eyes,tip)){
      const caster=frame.counterDraws?.get(row.id);
      if(caster?._counterfireDraw && observer===me && me.connected!==false && caster.targetId===me.id &&
         caster._counterfireDraw.life===me.deaths && caster._counterfireDraw.bot===me.bot && visibleCreep(g,me,row,eyes)){
        return {...row,counterDraw:true};
      }
      return row;
    }
    const {windupEnd,...body}=row;
    return body;
  });
  const localIds=new Set(localCreeps.map(c=>c.id));
  const field=[];
  let tormentorPulseUntil=null;
  for(let i=0;i<frame.field.length;i++){
    const f=g.field[i];
    if((f._salvage || f._crest || f.type==='dressing') && (f.taken || f.expires<=g.time))continue;
    if((f._laneAmmo || f._salvage || f._crest || (f.kind==='pickup' && f.type==='dressing')) && !laneAmmoVisible(g,observer,f))continue;
    if(f.kind!=='site'&&f.kind!=='boss'&&f.type!=='reform'&&(!liveView||distance(f,observer)>=50))continue;
    const boss=f.kind==='boss',sighted=boss&&liveView&&visible(g,observer,f,60);
    let exposedShell=false;
    if(boss&&f.type==='tormentor'&&f.hp>0&&liveView){
      const range=distance(observer,f),inPulse=range<=FIELD_RULES.tormentorPulseRadius,charging=f.windup==='pulse'&&f.windupEnd>g.time;
      if(range<=60&&(!sighted||(charging&&inPulse&&observer===me))){
        const open=tormentorPulseLine(g,f,observer);
        if(charging&&open&&inPulse&&observer===me)tormentorPulseUntil=f.windupEnd;
        // A partially visible shell may use its public chasm anchor without revealing private combat state.
        exposedShell=!sighted&&(open||visibleTormentorSurface(g,observer,f));
      }
    }
    if(f.kind==='neutral' && f.type==='small' && f.windup && !seesFrog(g,observer,f)) {
      const {windup,windupEnd,...body}=frame.field[i];
      field.push(body);continue;
    }
    if(boss&&!sighted){
      const site=g.field.find(v=>v.kind==='site'&&v.side===f.pit&&v.type===(f.type==='roshan'?'pit':'chasm'));
      const at=f.state==='travel'?f:(site??f);
      field.push({id:f.id,kind:f.kind,type:f.type,team:f.team,x:at.x,y:at.y,z:at.z,pit:f.pit,
        pendingPit:f.pendingPit,state:f.state==='travel'?'travel':'active',...(exposedShell?{shellVisible:true}:{})});
    }else field.push(frame.field[i]);
  }
  return {time:g.time,tick:g.tick,phase:g.phase,
    ...(g.duel?{duel:duelView(g),soloOpeningPending:g.soloOpeningPending}:{}),
    ...(g.raceFinishes?{towerRace:towerRaceScore(g)}:{}),
    ...(midRush(g.options)?{singleLane:true}:{}),
    ...(g.options.soloOpening===true&&g.options.mode==='practice'?{soloOpeningPending:g.soloOpeningPending}:{}),result:g.result,ruleset:RULESET,mapRevision:MAP_REVISION,teamNames:names,
    ...(['regular','ancient-assault'].includes(g.options.variant??'regular') && ['practice','private','unranked'].includes(g.options.mode)?
      {defenseAlly:committedDefenseAlly(g,me)}:{}),
    ...vanguardHireView(g,me),...bellView(g),...siegePlanView(g),...counterView(g,me),...aidView(g,me),
    ...(g._siegePlan?.reports?{siegeReports:g._siegePlan.reports}:{}),
    ...(g._siegePlan?.details?{siegeDetails:g._siegePlan.details[me.team]}:{}),
    squadOrder:committedSquad(g,me),
    ...(squadCallView(g,me)??{}),
    players,observerId:observer.id,roshan:frame.roshan,aegisBearerId:frame.aegisBearerId,
    creeps:localCreeps,waveAmplifiers:g.hornWaves.map(flags=>Object.keys(flags)),
    ...(g._campBanners?.[me.team]?{campBanners:{...g._campBanners[me.team]}}:{}),
    waveFronts:Object.values(g.waveFronts?.[me.team]??{}).filter(v=>v.ends>g.time),
    structures:frame.buildings.map((s,i)=>{
      const window=attackerWindow(g,me,g.structures[i]);
      const hideTarget=s.targetId && !seen.has(s.targetId) && !localIds.has(s.targetId);
      return window||hideTarget?{...s,...window,...(hideTarget?{targetId:null}:{})}:s;
    }),
    sockets:frame.sockets.map(s=>s.channel===null||s.channel&&((s.channel.actor??s.channel.playerId??s.channel.actorId)===me.id)?s:{...s,channel:null}),
    field,tormentorPulseUntil,
    lanePlans:g.phase==='assembly'?g.players.filter(p=>p.connected&&p.team===me.team&&p._lanePlan).map(p=>({...p._lanePlan})):[],
    effects:visibleEffects(g,me,observer,frame.effects),events,
    marks:Object.values(g.sightings[me.team]).filter(m=>m.ends>g.time),wisdomSnapshot:g._field?.snapshots?.[me.team]??null,lesson:g.lesson??null,range:g.range?{...g.range,burst:me.burst}:null};
}
