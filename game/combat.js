import {eyeHeight,sightClear} from './sight.js';
import {captureIncoming} from './shot-visibility.js';
import {grantCampBanner} from './camp-banner.js';
import {VANGUARD} from './vanguard.js';
import {RACE_RESPAWN_SECONDS,midRush} from './tower-race.js';
import {buybackOffer,requestBuyback} from './buyback.js';
export {eyeHeight,sightClear};
import {requestAid,tickAid} from './field-aid.js';
import {preferredPatient,requestCare,tickCare} from './care.js';
import {settleDressing,watchDevice,sentPing,endedDevice,sampleEcho} from './support-feedback.js';
import {rememberEchoStep} from './echo-turns.js';
import {castCry,clearGuard} from './battle-cry.js';
import {FOUNTAIN_RUN,endFountainRun,movementPace,stepVelocity} from './fountain-run.js';
import {commitSiege,isSiegeSignal,readCountercall,isCountercall,rejectSiege} from './siege-plan.js';
import {explicitLaneOrder,issueOrder,laneObjective} from './squad-orders.js';
import {assaultSupportRounds,lanePerks,SIGILS} from './assault-support.js';
import {CAMP_REACH,CAMP_REWARDS,RETURN_ARMOR,armoredReturn,assaultMatch,fieldMatch,heroImpact,wardCaster} from './encounters.js';
export {assaultSupportRounds};
import {earnMatchXp,abilityCooldown,castProfile,signatureUnlocked,creditLaneHelp} from './match-xp.js';
import {rallyRules} from './hero-talents.js';
import {placeRally,tickRally} from './reinforcements.js';
import {signatureRules,repairWave,shareReserves,healGroup,reportScan,reportSmoke} from './hero-signatures.js';
import {loadoutEnabled,paidSupply} from './loadout-rules.js';
import {towerFaceVisible} from './tower-window.js';
import {recordOpeningFinish} from './push-contracts.js';
import {nextShotAccuracy} from './accuracy.js';
import {isOpeningAssembly,fountainYaw} from './opening.js';
import {forwardYaw} from './return-facing.js';
import {measureSmoke, smokeOccludes} from './smoke.js';
export {smokeOccludes} from './smoke.js';
import {satchelInteraction, selectEquipment} from './equipment-interaction.js';
import {NEUTRAL_PROFILES,moveOperator} from './neutrals.js';
import {CHIME,chimeEndpoints,clearChimePlacement} from './chime.js';
import {FOUNTAINS, ENEMY_FOUNTAIN_RADIUS, SOCKETS, heightAt, moveCapsule, canStand, rayCover} from "./map.js";
import {smokeRayEntry} from './smoke.js';
import {WEAPONS,semiAutomatic} from './firearms.js';
export {WEAPONS};
// The permanent melee slot is outside the firearm catalog and the armory.
export const KNIFE = Object.freeze({id:'knife',name:'Knife',draw:.25,reach:2,damage:35,interval:.6});
export const AEGIS_ARMORY_LOCK = 'Aegis reform. Equipment orders reopen at your fountain or on your next ordinary death.';
export const UTILITIES = Object.freeze({
  smoke:{name:'Veil smoke',price:300}, flare:{name:'Flare',price:200}, orb:{name:'Concussion orb',price:350},
  medpack:{name:'Health pack',price:250,heal:25,quiet:2},
  armor:{name:'Body armor',price:400,capacity:20}
});
export const ROLE_TOOLS = Object.freeze({
  scout:{name:'Observer eye',cooldown:45,duration:8}, warden:{name:'Trip chime',cooldown:50,duration:25},
  quartermaster:{name:'Ammo satchel',cooldown:45,duration:12}, medic:{name:'Field dressing',cooldown:45,duration:2},
  trickster:{name:'Echo emitter',cooldown:40,duration:4}
});

export function shotDamage(id, distance, region = 'torso', retained = 1) {
  const w = WEAPONS[id];
  const full = region === 'head' ? w.head : region === 'limb' ? Math.floor(w.torso * .75) : w.torso;
  const falloff = Math.min(1,Math.max(0,distance / w.range - 1));
  return Math.floor(full * (1 - falloff * (id === 'scatter' ? .65 : .30)) * retained + 1e-9);
}
export function respawnDelay(time,options) {
  if (fieldMatch(options) && options.variant==='tower-race') return RACE_RESPAWN_SECONDS;
  if (time >= 1680) return 24;
  if (time >= 1080) return 19;
  return time >= 480 ? 14 : 9;
}

const clamp = (v,a,b) => Math.max(a, Math.min(b,v));
const flatDist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const makeGun = id => ({id,mag:WEAPONS[id].mag,reserve:WEAPONS[id].reserve,groundTime:20});
// Mark actual paid inventory instances. The gun's replicated shape (including a
// gun lying on the ground) contains no transaction or purchaser information.
const paidPrimaries=new WeakSet();
const keepsPrimary=(s,p)=>(assaultMatch(s.options)||midRush(s.options))&&paidPrimaries.has(p.primary);

// The paid instance is authoritative. No payout for a loan, a free kit or a
// downgrade. The discount is capped at 80% of the cheaper catalog price.
const tradeRate = price => Math.floor(price * 4 / 5);
export function primaryTradeValue(s,p){
  return assaultMatch(s.options)&&paidPrimaries.has(p.primary)?tradeRate(WEAPONS[p.primary.id].price):0;
}
export function itemPrice(id,tradeValue=0){
  const item=WEAPONS[id]||UTILITIES[id];
  return item.slot==='primary'?item.price-Math.min(tradeValue,tradeRate(item.price)):item.price;
}

export function initPlayerCombat(p) {
  Object.assign(p, {
    hp:100,maxHp:100,credits:3000,sidearm:makeGun('pistol'),primary:null,slot:'sidearm',utility:[],
    kills:0,deaths:0,assists:0,respawnAt:0,loanEligible:false,toolReadyAt:-999,drawUntil:-999,reloadUntil:0,
    nextFire:-999,lastFired:-999,lastEquipped:-999,lastDamaged:-999,lastOperatorDamage:-999,
    vx:0,vz:0,vy:0,lift:0,speed:0,crouched:false,scoped:false,grounded:true,
    shotSerial:0,burst:0,queuedBuy:[],damageFrom:{},lastRefund:null,protectionUntil:-999
  });
  return p;
}

export function adjustWallet(s,p,amount) {
  const before=p.credits;
  p.credits=clamp(before+amount,0,6000);
  if(p.loanEligible && !p.primary && p.hp>0 && before<WEAPONS.smg.price &&
      p.credits>=WEAPONS.smg.price && inFountain(p))p._loanFundedAt=s.time;
  return p.credits-before;
}

export function changeCredits(s,p,amount,reason) {
  const delta=adjustWallet(s,p,amount);
  const event=delta!==0?s.emit('credits',{actor:p.id,delta,reason,balance:p.credits}):null;
  return {delta,...(event?{creditId:event.id}:{})};
}
export function rewardAll(s,team,amount,reason) {
  for(const p of s.players) if(p.team===team) changeCredits(s,p,amount,reason);
}
function retainReceipt(player,receipt) {
  const recent=(player._engagementReceipts??[]).filter(r=>r.at>=receipt.at-4 && r.at<=receipt.at);
  const newest=[...recent.slice(-3),receipt];
  // Keep the four-entry wallet fallback intact when its payouts crowd out the
  // newest operator confirmation. Ties follow authority insertion order.
  const operator=receipt.kind==='operator'?receipt:recent.findLast(r=>r.kind==='operator');
  player._engagementReceipts=operator&&!newest.includes(operator)?[operator,...newest]:newest;
}

export function shareCredits(s,players,amount,reason) {
  if(!players.length)return [];
  const share=Math.floor(amount/players.length);
  const ordered=[...players].sort((a,b)=>a.credits-b.credits || s.players.indexOf(a)-s.players.indexOf(b));
  return ordered.map((player,i)=>({player,...changeCredits(s,player,share+Number(i<amount%players.length),reason)}));
}

// A camp pays the living teammates who helped take it. Remaining near the
// clearing matters, and a dead or replaced occupant cannot inherit a payout.
export function campBounty(s,site,team) {
  const reward=CAMP_REWARDS[site.tier];
  if(!reward || !fieldMatch(s.options) || s.phase!=='live')return;
  let banner;
  for(const p of s.players){
    const mark=site._contributors?.get(p.id);
    if(!mark || mark.life!==p.deaths || mark.bot!==p.bot || s.time-mark.at>10 ||
        p.team!==team || p.hp<=0 || !p.connected || flatDist(p,site)>CAMP_REACH)continue;
    // One banner per clearing, even when several nearby allies share the bounty.
    banner??=grantCampBanner(s,site,team);
    const heal=Math.max(0,Math.min(p.maxHp-p.hp,reward.heal));
    p.hp+=heal;
    const credit=changeCredits(s,p,reward.credits,'Camp cleared');
    earnMatchXp(s,p,'camp');
    retainReceipt(p,{kind:'camp',unit:site.tier,at:s.time,heal,...credit,...(banner?{banner}:{})});
  }
}

// Ledger amounts have already passed the wallet cap. Copy attribution at the
// instant of the payout. Later camera movement cannot identify a concealed unit.
export function laneBounty(s,nearby,target,source) {
  const bounty=target.vanguard?VANGUARD.bounty:target.type==='siege'?50:30;
  const awards=shareCredits(s,nearby,bounty,'Lane bounty');
  // The HUD calls this the nearby team total. Keep that pool and each existing share intact.
  const teamAward=awards.reduce((sum,a)=>sum+a.delta,0);
  if(source.kind==='player' && source.hp>0 && source.connected!==false &&
      s.players.includes(source) && source.team!==target.team && !nearby.includes(source)) {
    const finisherShare=Math.floor(bounty/(nearby.length+1));
    awards.push({player:source,...changeCredits(s,source,finisherShare,'Lane bounty')});
  }
  for(const {player,delta,creditId} of awards) {
    const clear=spottedAtImpact(s,player,target);
    if(!clear&&!delta)continue;
    const seenKiller=clear&&(source===player||spottedAtImpact(s,player,source));
    retainReceipt(player,{at:s.time,kind:clear?'creep':'lane',delta,teamAward,
      ...(creditId?{creditId}:{}),...(clear?{unit:target.type,unitId:target.id}:{}),
      ...(clear&&target.vanguard?{vanguard:true}:{}),
      ...(seenKiller?{finisher:source.kind==='player'?source.id:source.type}:{})});
    if(clear && player===source){
      recordOpeningFinish(s,player,target,adjustWallet);
      earnMatchXp(s,player,'finish',undefined,{lane:target.lane,unit:target.type});
    }else if(clear)creditLaneHelp(s,player,target);
  }
}

const allowedItem=(s,id)=>Object.hasOwn(WEAPONS,id)||(Object.hasOwn(UTILITIES,id)&&(!paidSupply(id)||loadoutEnabled(s)));
function validateBasket(s,p,items) {
  if(!Array.isArray(items)||!items.length||items.length>4) return {error:'Select 1–4 items'};
  const slots=new Set(), utility=[...p.utility], value=primaryTradeValue(s,p); let cost=0,trade=0;
  for(const id of items) {
    if(!allowedItem(s,id)) return {error:'Unknown equipment'};
    const w=WEAPONS[id];
    if(w) {
      if(slots.has(w.slot)) return {error:'Only one gun per slot'};
      if(p[w.slot]?.id===id && !p[w.slot].loan) return {error:'Already equipped'};
      slots.add(w.slot);
    } else {
      if(utility.includes(id)||utility.length>=2) return {error:'Carry two distinct consumables'};
      utility.push(id);
    }
    const price=itemPrice(id,value);
    cost+=price;
    trade+=(w||UTILITIES[id]).price-price;
  }
  if(cost>p.credits) return {error:'Insufficient credits'};
  return {cost,trade};
}
export function ownerBuybackOffer(s,p){
  return buybackOffer(s,p,validateBasket);
}
// Preserve the last armory decision for its owner across snapshot gaps and reconnects.
function armoryEvent(s,p,type,details,ownerOnly=false,inputSeq) {
  p.armoryReceipt={revision:(p.armoryReceipt?.revision??0)+1,type,...details,
    ...(Number.isSafeInteger(inputSeq)?{inputSeq}:{})};
  if(!ownerOnly)s.emit(type,{actor:p.id,...details});
}
function armoryRefusal(s,p,message,inputSeq) {
  armoryEvent(s,p,'notice',{action:'armory',message},false,inputSeq);
  return false;
}
const admissionRefusals=Object.freeze({
  full:'Armory busy · command queue full. Try again.',
  expired:'Armory request expired before processing. Try again.',
  paused:'Armory unavailable while the match is paused or waiting for players.',
  interrupted:'Armory request cancelled when the seat disconnected. Try again.'
});
// Host-admission decisions are private, deterministic replay records, independent
// of the economic decisions made by buy/refund on the simulation tick.
export function refuseArmoryInput(s,id,seq,reason){
  const p=s.players.find(player=>player.id===id);
  const message=admissionRefusals[reason];
  if(!p || typeof message!=='string' || !Number.isSafeInteger(seq) || seq<0)return false;
  armoryEvent(s,p,'notice',{action:'armory',inputSeq:seq,reason,message});
  return true;
}
function closeRefund(p,reason) {
  if(p.lastRefund?.before)p.lastRefund={closed:reason};
}
function applyBasket(s,p,items,inputSeq) {
  const range=s.options?.mode==='range';
  const checked=validateBasket(s,range?{...p,credits:6000}:p,items);
  const cost=range?0:checked.cost,error=checked.error;
  if(error) return armoryRefusal(s,p,error,inputSeq);
  // A replacement discards a bound loan. Reversing that purchase restores
  // the refundable basket without recreating the discarded weapon.
  const replacesLoan=p.primary?.loan && items.some(id=>WEAPONS[id]?.slot==='primary');
  const before={primary:replacesLoan?null:p.primary,sidearm:p.sidearm,utility:[...p.utility],slot:replacesLoan?'sidearm':p.slot};
  for(const id of items) {
    const w=WEAPONS[id];
    if(w) {
      p[w.slot]=makeGun(id);
      if(w.slot==='primary'&&!range&&w.price>0)paidPrimaries.add(p.primary);
      equip(s,p,w.slot);
    } else p.utility.push(id);
  }
  changeCredits(s,p,-cost,'purchase');
  p.lastRefund={before,cost,at:s.time,items:[...items]};
  armoryEvent(s,p,'purchase',{items:[...items],cost,balance:p.credits,...(checked.trade?{trade:checked.trade}:{})},false,inputSeq);
  return true;
}
function reject(s,p,message) {
  s.emit('notice',{actor:p.id,message});
  return false;
}

export const ROLES=Object.freeze(Object.keys(ROLE_TOOLS));
const eye=p=>({x:p.x,y:p.y+eyeHeight(p),z:p.z});
const forward=p=>({x:Math.sin(p.yaw)*Math.cos(p.pitch),y:Math.sin(p.pitch),z:-Math.cos(p.yaw)*Math.cos(p.pitch)});
const advance=(o,d,t)=>({x:o.x+d.x*t,y:o.y+d.y*t,z:o.z+d.z*t});
const facing=(o,b)=>{const dx=b.x-o.x,dy=b.y-o.y,dz=b.z-o.z,n=Math.hypot(dx,dy,dz)||1; return {x:dx/n,y:dy/n,z:dz/n};};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const inFountain=(p,team=p.team)=>flatDist(p,FOUNTAINS[team])<=7;
const gun=p=>p[p.slot];
const hasActiveReload=p=>p.reloadUntil!==0;
const NO_TIME=-100000;
const piercing=new Set(['rifle','carbine','support','marksman']);

function volumeDistance(o,d,c,r) {
  const delta={x:c.x-o.x,y:c.y-o.y,z:c.z-o.z};
  const t=dot(delta,d),discriminant=r*r-dot(delta,delta)+t*t;
  if(discriminant<0) return Infinity;
  const h=Math.sqrt(discriminant);
  return t+h<0? Infinity : Math.max(0,t-h);
}
export function equipmentInteraction(s,p) {
  if(p._objectiveHeld && p.input?.interact)return null;
  return selectEquipment(s,p,WEAPONS,e=>sightClear(s,eye(p),{x:e.x,y:e.y+.1,z:e.z}));
}
function fx(s,kind,point,team,duration,extra={}) {
  const e={id:'fx'+(++s.combatSerial),kind,...point,team,starts:s.time,ends:s.time+duration,...extra};
  s.effects.push(e);
  return e;
}
function equip(s,p,slot) {
  if(slot!==KNIFE.id&&!p[slot])return false;
  p.slot=slot; p.weapon=slot===KNIFE.id?KNIFE.id:p[slot].id; p.reloadUntil=0; p.lastEquipped=s.time;
  p.lastWeaponDraw=s.time;p.hasteUntil=NO_TIME;p.scoped=false;
  p.drawUntil=s.time+(slot===KNIFE.id?KNIFE.draw:slot==='sidearm'?.25:.55);p.burst=0;
  s.emit('equip',{actor:p.id,weapon:p.weapon,x:p.x,y:p.y,z:p.z});
  return true;
}
function dropPoint(s,p) {
  for(const radius of [0,.5,1,1.5,2,2.5,3]) {
    for(let i=0;i<(radius?12:1);i++) {
      const x=p.x+radius*Math.cos(i*Math.PI/6),z=p.z+radius*Math.sin(i*Math.PI/6);
      if(canStand(x,z,.36,s.structures,p.team) && flatDist({x,z},FOUNTAINS[1-p.team])>7)return {x,z};
    }
  }
  return null;
}
function dropPrimary(s,p) {
  const held=p.primary;
  if(!held) return;
  if(!held.loan && held.groundTime>0) {
    const pos=dropPoint(s,p);
    if(pos)
      fx(s,'drop',{...pos,y:heightAt(pos.x,pos.z)+.15},-1,held.groundTime,{gun:held,weapon:held.id});
  }
  p.primary=null; closeRefund(p,'Refund unavailable after dropping equipment');
  if(p.slot==='primary') equip(s,p,'sidearm');
}
function takeDrop(s,p,item) {
  if(item.ends<=s.time) return;
  dropPrimary(s,p);
  p.primary={...item.gun,groundTime:Math.max(0,item.ends-s.time)};
  if(paidPrimaries.has(item.gun))paidPrimaries.add(p.primary);
  item.ends=s.time; closeRefund(p,'Refund unavailable after exchanging equipment');
  equip(s,p,'primary');
  s.emit('pickup',{actor:p.id,item:p.weapon,x:item.x,z:item.z});
}
function fountainSpawn(s,p,spot=FOUNTAINS[p.team]) {
  const primary=keepsPrimary(s,p)?p.primary:null;
  // A forward Mid Rush arrival has no shop or ammo rack. Retaining the
  // paid item keeps its ownership intact while refilling its two counters.
  if(primary && midRush(s.options)){
    const {mag,reserve}=WEAPONS[primary.id];
    primary.mag=mag;primary.reserve=reserve;
  }
  const index=p._teamSeat??s.players.indexOf(p)%5, dir=spot===FOUNTAINS[p.team]?1:0;
  const x=spot.x+dir*(index%3-1)*1.1,z=spot.z+dir*(Math.floor(index/3)-.5)*1.1;
  Object.assign(p,{x,y:heightAt(x,z),z,lift:0,vy:0,vx:0,vz:0,grounded:true,respawnAt:0,hp:100,slot:primary?'primary':'sidearm',weapon:primary?.id??'pistol',primary,sidearm:makeGun('pistol'),utility:[],damageFrom:{},protectionUntil:dir?s.time+2:NO_TIME,drawUntil:s.time,toolChannel:null,lastRefund:null,fieldChannel:null,siegeChannel:null,respawnPad:null,crouched:false});
  // Ordinary reinforcement, including a forward arrival or buyback. The
  // opening and an Aegis reform do not pass through this grant.
  const reinforced=armoredReturn(s.options);
  if(reinforced)p._returnArmor=RETURN_ARMOR;
  // Both lane modes give a running start only to players who made the
  // longer trip home. Buying gear first leaves the sprint ready.
  if(dir && reinforced)p.fountainRun={readyUntil:s.time+FOUNTAIN_RUN.ready};
  else delete p.fountainRun;
  if(!p.bot && (dir || assaultMatch(s.options) || midRush(s.options))){
    p.yaw=dir?fountainYaw(p.team,x,z):forwardYaw(p.team,spot,s.structures);
    p.pitch=0;
    p._fountainReturn=s.time;
  }
  const items=p.queuedBuy,inputSeq=p._queuedBuySeq;
  p.queuedBuy=[];delete p._queuedBuySeq;delete p._lostPrimary;delete p._fieldOrder;
  if(items.length) applyBasket(s,p,items,inputSeq);
  settleSpawnLoan(s,p,!!dir);
  p._nextRegen=s.time+1;
  s.emit('respawn',{actor:p.id,x:p.x,y:p.y,z:p.z,destination:p.reinforcement?.destination??'fountain'});
}
export function initCombat(s) {
  s.effects??=[];s.combatSerial=0;s.combatPulse=0;s.combatPadSafety=Object.create(null);
  s.combatHistory=[];
  for(const [i,p] of s.players.entries()) {
    initPlayerCombat(p);
    p.role=ROLES.includes(p.role)?p.role:ROLES[i%5];
    p.weapon='pistol';p.lastWeaponDraw=NO_TIME;p.flashUntil=NO_TIME;
    p.x??=FOUNTAINS[p.team].x;p.z??=FOUNTAINS[p.team].z;p.y=heightAt(p.x,p.z);
    p._nextRegen=s.time+1;p._lastSeq=-1;p._nextStep=0;p._nextFireAt=NO_TIME;
    p._jumpHeld=false;p._fireHeld=false;p._lastFirePress=-1;p.input??={};
  }
}
// Snapshot visibility allows some geometry behind a player. A recap uses a
// conservative forward cone, clear sight and the victim's pre-spectator pose.
export function spottedAtImpact(s,viewer,source) {
  if(!source || viewer.flashUntil>Math.max(0,s.time))return false;
  const origin=eye(viewer);
  const target={x:source.x,y:source.y+(source.kind==='structure'?4:source.type==='siege'?1.55:source.kind==='creep'?1:source.crouched?1.05:1.35),z:source.z};
  const direction=facing(origin,target),range=dist(origin,target);
  const minCos=viewer.scoped&&viewer.weapon==='marksman'?.982:.866;
  if(!Number.isFinite(range)||range>110||dot(forward(viewer),direction)<minCos)return false;
  if(source.kind==='player'&&!visibleEntity(s,viewer,source))return false;
  if(source.kind==='creep'&&!visibleCreep(s,viewer,source))return false;
  if(source.kind==='boss'&&!visibleEntity(s,viewer,source,60))return false;
  if(source.kind==='neutral'&&range>=50)return false;
  const cover=rayCover(origin,direction,Math.max(0,range-.02),s.structures);
  return (!cover||source.kind==='structure'&&cover.buildingId===source.id)&&!smokeOccludes(s,origin,target);
}

// North is -Z. A map pin is the victim's own pose, never a source position.
function hurtPose(p) {
  return {x:Math.round(p.x),z:Math.round(p.z),heading:((Math.round(p.yaw*180/Math.PI)%360)+360)%360};
}

function deathRecap(s,p,source,attack,finalDamage) {
  const sourceClass={player:'operator',creep:'creep',structure:'tower',neutral:'neutral',boss:'neutral'}[source?.kind]??'field';
  // The public elimination identifies the actual source even when a different
  // operator receives kill credit. No post-death query of the live killer.
  const recap={kind:sourceClass,at:s.time,hits:p._hurtCount,span:s.time-p._hurtStart,
    damage:p._hurtDamage,finalDamage,first:p._hurtFirst,fallen:hurtPose(p)};
  // A short, owner-only health history. Never attach an attacker or a
  // bearing to an earlier hit, even when the final source is identified.
  if(p._hurtCount>1)recap.steps=p._hurtSteps.slice();
  const boltOrigin=attack&&typeof attack==='object'?{...source,...attack}:null;
  const sighted=source&&source!==p&&source.hp>0&&spottedAtImpact(s,p,source)&&
    (!boltOrigin||spottedAtImpact(s,p,boltOrigin));
  if(sighted){
    const origin=boltOrigin??source;
    const heading=Math.atan2(origin.x-p.x,p.z-origin.z)-p.yaw;
    const angle=Math.atan2(Math.sin(heading),Math.cos(heading));
    recap.bearing=angle<-.23?'front left':angle>.23?'front right':'ahead';
  }
  if(sourceClass==='operator') {
    recap.name=source.name;
    recap.attack=attack===KNIFE.id?(sighted?'Knife strike':'Operator attack'):attack==='orb'?'Concussion orb':sighted&&WEAPONS[attack]?WEAPONS[attack].name:'Gunfire';
    if(attack==='orb')delete recap.bearing; // A thrown orb's owner may have moved.
  }else if(sourceClass==='tower')recap.attack='Tower bolt';
  else if(sourceClass==='creep')recap.attack={melee:'Melee strike',ranged:'Ranged bolt',siege:'Siege round'}[source.type]??'Creep strike';
  else if(source?.type==='roshan')recap.attack=attack==='slam'?'Roshan slam':'Roshan cleave';
  else if(source?.type==='tormentor')recap.attack='Tormentor pulse';
  else if(sourceClass==='neutral')recap.attack='Camp bolt';
  else recap.attack='Battlefield damage';
  return recap;
}

export function damagePlayer(s,p,amount,source,attack,region) {
  if(p.hp<=0||s.phase!=='live'||!Number.isFinite(amount)||amount<=0) return false;
  if((source?.team===p.team&&source!==p)||p.protectionUntil>s.time) return false;
  const enemy=source?.kind==='player' && source!==p;
  let incoming=Math.max(1,Math.floor(amount));
  if(p._returnArmor>0 && source && source!==p && incoming>=2){
    const absorbed=Math.min(p._returnArmor,Math.floor(incoming/2));
    incoming-=absorbed;
    p._returnArmor-=absorbed;
  }
  const armoredHit=source?.kind==='neutral'||source?.kind==='creep'||
    (enemy&&region==='torso'&&typeof attack==='string'&&Object.hasOwn(WEAPONS,attack));
  const armorSlot=p.utility.indexOf('armor');
  if(armoredHit&&armorSlot>=0&&incoming>=2&&loadoutEnabled(s)){
    const remaining=p._armorRemaining??UTILITIES.armor.capacity;
    const absorbed=Math.min(remaining,Math.floor(incoming/2));
    incoming-=absorbed;
    p._armorRemaining=remaining-absorbed;
    if(!p._armorRemaining){p.utility.splice(armorSlot,1);delete p._armorRemaining;}
    closeRefund(p,'Refund unavailable after using armor');
  }
  const taken=Math.min(p.hp,incoming);
  if(!p._hurtFirst||p._hurtLife!==p.deaths||s.time-p.lastDamaged>2){
    p._hurtStart=s.time;p._hurtCount=0;p._hurtLife=p.deaths;
    p._hurtFirst=hurtPose(p);p._hurtDamage=0;p._hurtSteps=[];
  }
  p._hurtCount++;
  p._hurtDamage+=taken;
  p._hurtSteps.push({tenths:Math.round((s.time-p._hurtStart)*10),lost:taken,hp:p.hp-taken});
  if(p._hurtSteps.length>6)p._hurtSteps.shift();
  if(p.hp===taken)p._deathRecap=deathRecap(s,p,source,attack,taken);
  endFountainRun(p);
  p.hp-=taken;p.lastDamaged=s.time;p.regenUntil=NO_TIME;
  if(enemy){
    p.lastOperatorDamage=s.time;p.lastOperatorAttacker=source.id;p.damageFrom[source.id]=s.time;
  }
  if(p.hp>0) return true;
  if(p.guardUntil!==undefined)clearGuard(p);
  delete p.rushUntil;
  if(enemy && !(p.aegisUntil>s.time))s.dropSalvage?.(p,source);
  delete p._returnArmor;
  p.deaths++;p.respawnAt=s.time+respawnDelay(s.time,s.options);
  const keepPrimary=keepsPrimary(s,p);
  p._lostPrimary=!keepPrimary&&paidPrimaries.has(p.primary)?{id:p.primary.id,death:p.deaths}:null;
  p.respawnPad=midRush(s.options)?'mid':'fountain';
  p._forwardReservation=null;p.loanElection=null;
  p.reinforcement={requested:p.respawnPad,destination:p.respawnPad,status:'selected',respawnAt:p.respawnAt};
  settleDressing(s,p,'down');
  p.reloadUntil=0;p.toolChannel=null;p.fieldChannel=null;p.siegeChannel=null;
  p.scoped=false;p.utility=[];delete p._armorRemaining;p.loanEligible=false;p.lastRefund=null;
  const attackers=Object.entries(p.damageFrom).filter(([,t])=>s.time-t<=6).sort((a,b)=>b[1]-a[1]);
  const latest=p.damageFrom[p.lastOperatorAttacker]>=s.time-6?p.lastOperatorAttacker:attackers[0]?.[0];
  const killer=enemy?source:s.players.find(a=>a.id===latest);
  if(killer && !(p.aegisUntil>s.time))s.dropCrest?.(p,killer);
  if(killer) {
    killer.kills++;
    earnMatchXp(s,killer,'hero',undefined,{rival:p.role});
    // A duel pays one point. Both inventories reset on the next bank and
    // there is no shop in which to spend a lane bounty.
    if(!s.duel)retainReceipt(killer,{at:s.time,kind:'operator',target:p.id,role:killer===source?'kill':'credit',
      ...(killer!==source?{finisher:source?.type||source?.kind||'battlefield'}:{}),...changeCredits(s,killer,120,'elimination')});
    const assists=s.players.filter(a=>a!==killer && attackers.some(([id])=>a.id===id));
    for(const a of assists){
      a.assists++;
      earnMatchXp(s,a,'assist',undefined,{rival:p.role});
    }
    for(const {player,...award} of shareCredits(s,assists,60,'assist'))
      retainReceipt(player,{at:s.time,kind:'operator',target:p.id,role:'assist',...award});
  }
  p.deathCause=source?.name||source?.type||source?.kind||'Battlefield';
  if(!keepPrimary)dropPrimary(s,p);
  p.sidearm=makeGun('pistol');p.slot='sidearm';p.weapon='pistol';
  s.emit('elimination',{actor:killer?.id,source:source?.id,target:p.id,cause:p.deathCause,x:p.x,y:p.y,z:p.z});
  return true;
}
// Reserve one funded upgrade from the field. The checkout still happens at
// the fountain or via the existing reinforcement queue. The held item and
// quote are bound to this seat so a late input can never raise the charge.
function reserveUpgrade(s,p,items,inputSeq) {
  const [command,id,held]=items;
  if(command==='unreserve' && items.length===1 && p._fieldOrder){
    if(p._fieldOrder.queued){p.queuedBuy=[];delete p._queuedBuySeq;}
    delete p._fieldOrder;
    armoryEvent(s,p,'cancelled',{items},true,inputSeq);
    return true;
  }
  if(command!=='reserve'||items.length!==3||s.phase!=='live'||p.hp<=0||inFountain(p)||
    p.bot||!primaryTradeValue(s,p)||p.primary.id!==held||WEAPONS[id]?.slot!=='primary'||
    p.queuedBuy.length)return armoryRefusal(s,p,'Upgrade unavailable',inputSeq);
  const quote=validateBasket(s,p,[id]);
  if(quote.error)return armoryRefusal(s,p,quote.error,inputSeq);
  p._fieldOrder={id,held:p.primary,cost:quote.cost,inputSeq};
  armoryEvent(s,p,'reserved',{items,cost:quote.cost},true,inputSeq);
  return true;
}

function settleUpgrade(s,p){
  const order=p._fieldOrder;
  if(!order||order.queued||p.reforming||p.reviveAt>s.time)return;
  if(p.primary!==order.held||p.credits<order.cost||!primaryTradeValue(s,p)){
    delete p._fieldOrder;
    armoryRefusal(s,p,'Upgrade cancelled · equipment or balance changed',order.inputSeq);
  }else if(p.hp<=0){
    order.queued=true;
    p.queuedBuy=[order.id];p._queuedBuySeq=order.inputSeq;
    armoryEvent(s,p,'queued',{items:[order.id]},false,order.inputSeq);
  }else if(inFountain(p)){
    delete p._fieldOrder;
    applyBasket(s,p,[order.id],order.inputSeq);
  }
}

function buy(s,p,basket,inputSeq) {
  const items=Array.isArray(basket)?basket:[basket];
  if(items[0]==='reserve'||items[0]==='unreserve')return reserveUpgrade(s,p,items,inputSeq);
  if(p.hp<=0) {
    if(p.reforming || p.reviveAt>s.time){
      armoryEvent(s,p,'notice',{action:'armory',reason:'aegis',message:AEGIS_ARMORY_LOCK},true,inputSeq);
      return false;
    }
    if(items.length>4||items.some(id=>typeof id!=='string'||(!allowedItem(s,id)))) return armoryRefusal(s,p,'Unknown equipment',inputSeq);
    delete p._fieldOrder;
    p.queuedBuy=[...items];p._queuedBuySeq=inputSeq;armoryEvent(s,p,'queued',{items},false,inputSeq);
    return true;
  }
  if(!inFountain(p)&&s.options?.mode!=='range') return armoryRefusal(s,p,'Return to your fountain to buy',inputSeq);
  const bought=applyBasket(s,p,items,inputSeq);
  if(bought)delete p._fieldOrder;
  return bought;
}
function refund(s,p) {
  const r=p.lastRefund;
  if(p.hp<=0)return armoryRefusal(s,p,'Refund unavailable while awaiting reinforcement');
  if(!r)return armoryRefusal(s,p,'No recent purchase to refund');
  if(r.closed)return armoryRefusal(s,p,r.closed);
  if(!inFountain(p))closeRefund(p,'Refund unavailable after leaving the fountain');
  else if(s.time-r.at>10)closeRefund(p,'Refund expired · the 10-second window has closed');
  if(p.lastRefund.closed)return armoryRefusal(s,p,p.lastRefund.closed);
  const previousBalance=p.credits;
  Object.assign(p,r.before);p.weapon=p.slot===KNIFE.id?KNIFE.id:gun(p).id;p.reloadUntil=0;
  closeRefund(p,'Purchase already refunded');
  changeCredits(s,p,r.cost,'refund');
  armoryEvent(s,p,'refund',{items:r.items,cost:r.cost,delta:p.credits-previousBalance,balance:p.credits});
}
function move(s,p,input,dt) {
  p.crouched=!!input.crouch;
  // The first frame back must not inherit an in-flight spectator look.
  // New movement or action input always owns its heading immediately.
  const staleLook=!p.bot && input.viewTime<p._fountainReturn && !input.mx && !input.mz &&
    !input.fire && !input.tool && !input.throw && !input.ping;
  if(!staleLook){
    p.yaw=Number.isFinite(input.yaw)?input.yaw:p.yaw||0;
    p.pitch=clamp(Number.isFinite(input.pitch)?input.pitch:p.pitch||0,-1.54,1.54);
    if(p._fountainReturn!==undefined)delete p._fountainReturn;
  }
  if(!input.scope)p._waitForScopeRelease=false;
  p.scoped=!!input.scope && !p._waitForScopeRelease && !!gun(p) && p.drawUntil<=s.time && !hasActiveReload(p);
  // The horn opens locomotion on the first live tick, from a standing start.
  if(isOpeningAssembly(s)){
    Object.assign(p,{vx:0,vz:0,vy:0,lift:0,speed:0,grounded:true,_jumpHeld:false});
    p.y=heightAt(p.x,p.z);
    return;
  }
  const oldLift=p.lift;
  const mx=clamp(Number(input.mx)||0,-1,1),mz=clamp(Number(input.mz)||0,-1,1);
  const mag=Math.max(1,Math.hypot(mx,mz)), speed=movementPace(p,input,s.time);
  const dx=(mx*Math.cos(p.yaw)+mz*Math.sin(p.yaw))*speed/mag,dz=(mx*Math.sin(p.yaw)-mz*Math.cos(p.yaw))*speed/mag;
  stepVelocity(p,dx,dz,speed,dt,p.grounded);
  if(input.jump && !p._jumpHeld && p.grounded && !p.crouched){p.vy=4.5;p.grounded=false;}
  p._jumpHeld=!!input.jump;
  if(!p.grounded) {p.vy-=12*dt;p.lift=Math.max(0,p.lift+p.vy*dt);if(p.lift<=0){p.grounded=true;p.vy=0;}}
  if(oldLift>0 && p.grounded) s.emit('land',{actor:p.id,x:p.x,y:p.y,z:p.z});
  const fromX=p.x,fromZ=p.z;
  const pos=moveOperator(fromX,fromZ,p.vx*dt,p.vz*dt,p.lift,p.crouched,s.structures,p.team,s.field);
  // Discarding velocity into the torso makes backing out responsive.
  if(pos.contactedNeutral && dt>0){p.vx=(pos.x-p.x)/dt;p.vz=(pos.z-p.z)/dt;}
  if(flatDist(pos,FOUNTAINS[1-p.team])<ENEMY_FOUNTAIN_RADIUS) {p.vx=0;p.vz=0;}
  else {p.x=pos.x;p.z=pos.z;}
  p.y=heightAt(p.x,p.z)+p.lift;p.speed=Math.hypot(p.vx,p.vz);
  if(!inFountain(p)){p.protectionUntil=NO_TIME;closeRefund(p,'Refund unavailable after leaving the fountain');p.loanEligible=false;}
  // A running step needs horizontal travel left after all movement constraints.
  if(p.speed>2.3 && p.grounded && s.time>=p._nextStep && dt>0 && Math.hypot(p.x-fromX,p.z-fromZ)>2.3*dt){
    p._nextStep=s.time+(p.speed>6?.29:.42);s.emit('step',{actor:p.id,x:p.x,y:p.y,z:p.z});
  }
}

function cylinderHit(o,d,x,y,z,r,h) {
  const a=d.x*d.x+d.z*d.z,ox=o.x-x,oz=o.z-z,b=ox*d.x+oz*d.z,c=ox*ox+oz*oz-r*r;
  let near=0,far=Infinity;
  if(a>1e-10) {
    const disc=b*b-a*c;
    if(disc<0)return Infinity;
    const dr=Math.sqrt(disc);near=Math.max(near,(-b-dr)/a);far=(-b+dr)/a;
  }else if(c>0)return Infinity;
  if(Math.abs(d.y)<1e-8) {if(o.y<y||o.y>y+h)return Infinity;}
  else {
    const t0=(y-o.y)/d.y,t1=(y+h-o.y)/d.y;
    near=Math.max(near,Math.min(t0,t1));far=Math.min(far,Math.max(t0,t1));
  }
  return far<near?Infinity:near;
}
const targetTypes=new Set(['boss','neutral','decoy','creep','player','dummy']);
const shootableFx=new Set(['eye','chime','satchel','echo','beacon']);
const tormentorVolume={radius:1.4,height:2.3};
function hitCandidate(o,d,t,pose) {
  const x=pose.x,z=pose.z,y=pose.y??heightAt(x,z);
  let r=.37,h=1.35;
  if(t.kind==='player'||t.kind==='decoy'||t.kind==='dummy'){
    const crouched=pose.crouched;
    const head=volumeDistance(o,d,{x,y:y+(crouched?1.08:1.65),z},.19);
    const torsoBase=crouched?.36:.72;
    const body=cylinderHit(o,d,x,y+torsoBase,z,.275,crouched?.6:.76);
    const legs=cylinderHit(o,d,x,y,z,.25,torsoBase);
    const distance=Math.min(head,body,legs);
    return {target:t,distance,region:distance===head?'head':distance===legs?'limb':'torso'};
  }
  if(t.kind==='boss'){r=t.type==='roshan'?1.9:tormentorVolume.radius;h=t.type==='roshan'?4:tormentorVolume.height;}
  if(t.kind==='neutral'){
    const bounds=NEUTRAL_PROFILES[t.type];
    r=bounds?.radius??.8;h=bounds?.height??1.5;
  }
  if(t.kind==='creep'&&t.type==='siege'){r=.63;h=1.85;}
  if(t.kind==='creep'&&t.vanguard){r*=VANGUARD.scale;h*=VANGUARD.scale;}
  if(t.kind==='chime'){
    const post=(x,z)=>Math.min(
      cylinderHit(o,d,x,y,z,CHIME.shaftRadius,CHIME.shaftHeight),
      volumeDistance(o,d,{x,y:y+CHIME.lampY,z},CHIME.lampRadius)
    );
    return {target:t,distance:Math.min(post(t.ax,t.az),post(t.bx,t.bz)),region:'post'};
  }
  if(shootableFx.has(t.kind)){r=t.kind==='satchel'?.35:.18;h=.4;}
  if(t.kind==='beacon'){r=rallyRules.radius;h=rallyRules.height;}
  return {target:t,distance:cylinderHit(o,d,x,y,z,r,h),region:'torso'};
}
// An exposed edge of a hit volume can be under the reticle while its center is behind cover.
export function aimedHitSurfaceVisible(s,p,target) {
  const origin=eye(p),direction=forward(p),hit=hitCandidate(origin,direction,target,target);
  return Number.isFinite(hit.distance) && sightClear(s,origin,advance(origin,direction,hit.distance));
}
export function visibleTormentorSurface(s,p,b) {
  if(aimedHitSurfaceVisible(s,p,b))return true;
  const origin=eye(p),dx=p.x-b.x,dz=p.z-b.z,d=Math.hypot(dx,dz)||1;
  const y=b.y+tormentorVolume.height-.05,r=tormentorVolume.radius*.84;
  // Upper cap, near rim and the two shoulders are points inside the hittable cylinder.
  // A visible sliver remains drawn when the reticle moves off it.
  if(sightClear(s,origin,{x:b.x,y,z:b.z}))return true;
  const frontX=dx/d*r,frontZ=dz/d*r;
  return sightClear(s,origin,{x:b.x+frontX,y,z:b.z+frontZ})||
    sightClear(s,origin,{x:b.x+frontZ,y,z:b.z-frontX})||
    sightClear(s,origin,{x:b.x-frontZ,y,z:b.z+frontX});
}
function latestPose(s,t,rewind) {
  if(rewind>=s.time||!s.combatHistory.length) return t;
  const frames=s.combatHistory;
  let j=frames.length-1;
  while(j>0 && frames[j].time>rewind) j--;
  const earlier=frames[j].poses[t.id],next=frames[j+1]?.poses[t.id]??t;
  if(!earlier||earlier.hp<=0||flatDist(earlier,next)>3) return t;
  const dt=(frames[j+1]?.time??s.time)-frames[j].time;
  const f=dt>0?clamp((rewind-frames[j].time)/dt,0,1):0;
  return {...earlier,x:earlier.x+(next.x-earlier.x)*f,y:earlier.y+(next.y-earlier.y)*f,z:earlier.z+(next.z-earlier.z)*f};
}
function trace(s,p,o,d,rewind,flight,order) {
  function impact(distance,material){
    order?.surface();
    s.emit('impact',{actor:p.id,...advance(o,d,distance),material});
  }
  const w=p.weapon;let max=225,retained=1,firstWood=null;
  const assaultSupport=assaultSupportRounds(s.options,w);
  let cover=rayCover(o,d,max,s.structures);
  if(flight){flight.direction=d;flight.coverDistance=cover?.distance??max;}
  if(cover?.material==='wood'&&cover.distance>.55) {
    firstWood=cover.distance;
    cover=rayCover(o,d,max,s.structures,cover.id);
  }
  if(cover)max=cover.distance;
  const hits=[];
  function consider(t){
    if(t===p ||t.team===p.team||!((t.hp??1)>0))return;
    if((t.kind==='chime'||t.kind==='beacon')&&t.ends<=s.time)return;
    if(!targetTypes.has(t.kind) && !shootableFx.has(t.kind))return;
    const sample=t.kind==='player'?latestPose(s,t,rewind):t;
    const h=hitCandidate(o,d,t,sample);
    if(h.distance<max)hits.push(h);
  }
  for(const group of [s.players,s.creeps,s.field,s.effects]) for(const t of group) consider(t);
  hits.sort((a,b)=>a.distance-b.distance);
  let last=max,lastHit=false,penetrated=false;
  for(const {target,distance,region} of hits) {
    if(firstWood!==null && firstWood<distance){
      impact(firstWood,'wood');
      if(penetrated){last=firstWood;lastHit=true;break;}
      retained=.5;penetrated=true;firstWood=null;
    }
    if(shootableFx.has(target.kind)){
      if(target.kind==='beacon')target.hp=0;
      target.ends=s.time;last=distance;lastHit=true;break;
    }
    let amount=shotDamage(w,distance,region,retained);
    let ward=false;
    if(fieldMatch(s.options)){
      if(target.kind==='player')amount=heroImpact(amount,w,region,s.time-target.lastOperatorDamage);
      if(target.kind==='creep'){
        const caster=wardCaster(s.creeps,target,p);
        if(caster && sightClear(s,{...caster,y:caster.y+1},{...target,y:target.y+1})){
          amount=Math.max(1,Math.floor(amount*.4));
          ward=visibleCreep(s,p,caster);
        }
      }
      // A distant aggressor can still draw a pack, but farming outside its
      // leash is inefficient and forfeits the nearby clear reward.
      if(target.kind==='neutral' && flatDist(p,target)>CAMP_REACH)
        amount=Math.max(1,Math.floor(amount*.45));
    }
    const dealt=s.damage(target,amount,p,w,region);
    if(dealt && !smokeOccludes(s,o,advance(o,d,distance))){
      if(!penetrated&&target.kind==='player')captureIncoming(s,target,p,o,visibleEntity);
      s.emit('hit',{actor:p.id,target:target.id,region,amount:dealt,...(ward?{ward:true}:{})},{point:advance(o,d,distance)});
    }
    if(!penetrated&&!assaultSupport&&target.kind==='creep'&&piercing.has(w)){
      retained=.6;penetrated=true;continue;
    }
    if(flight&&target.kind==='player')flight.operator=target;
    last=distance;lastHit=true;break;
  }
  if(!lastHit){
    if(firstWood!==null && firstWood<max) {
      impact(firstWood,'wood');
      if(penetrated) return advance(o,d,firstWood);
      retained=.5;
    }
    if(cover){
      impact(max,cover.material);
      const building=cover.buildingId && s.structures.find(v=>v.id===cover.buildingId);
      if(building && building.team!==p.team) {
        const directSupport=assaultSupport && retained===1;
        const dealt=s.damage(building,shotDamage(w,max,'torso',retained),p,directSupport ? w : undefined);
        // An open structure beyond gun reach still stops the bullet, without shield or damage feedback.
        if(dealt>0 || (building.hp>0 && !building.shieldOpen && s.phase==='live'))
          s.emit(dealt?'hit':'shield_hit',{actor:p.id,target:building.id,amount:dealt},{point:advance(o,d,max)});
      }else if(s.hitAncient && (cover.id==='core-0' || cover.id==='core-1')){
        const hit=s.hitAncient(cover.id,p,shotDamage(w,max,'torso',retained));
        if(hit)s.emit('hit',hit,{point:advance(o,d,max)});
      }
    }
  }
  return advance(o,d,last);
}
const pelletPattern=[[0,0],[-.021,.016],[.019,.021],[-.014,-.023],[.025,-.019],[-.039,-.003],[.002,.036],[.038,.004]];
function swingKnife(s,p) {
  const origin=eye(p),intent=forward(p);
  let nearest=KNIFE.reach,body=null;
  for(const group of [s.players,s.creeps,s.field])for(const t of group){
    if(t.hp<=0||t.team===p.team||!['player','creep','neutral','boss','dummy'].includes(t.kind))continue;
    // Use the existing authored hit volume under the reticle first. A narrow
    // swing can also catch a nearby torso below a standing operator's eye.
    let direction=intent,hit=hitCandidate(origin,direction,t,t);
    if(hit.distance>nearest){
      const aim={x:t.x,y:t.y+(t.crouched?.8:t.type==='siege'?1.1:t.kind==='player'?1.2:.85),z:t.z};
      direction=facing(origin,aim);
      if(dot(direction,intent)<.84)continue;
      hit=hitCandidate(origin,direction,t,t);
    }
    if(hit.distance>nearest||!sightClear(s,origin,advance(origin,direction,hit.distance)))continue;
    nearest=hit.distance;body=t;
  }
  p.protectionUntil=NO_TIME;p.hasteUntil=NO_TIME;p.lastFired=s.time;p.lastWeaponDraw=s.time;
  p.nextFire=s.time+KNIFE.interval;closeRefund(p,'Refund unavailable after a knife swing');
  const witnessed=body&&!(p.flashUntil>s.time)&&contactBodyInView(s,p,body);
  const amount=body?s.damage(body,KNIFE.damage,p,KNIFE.id):0;
  const hit=!!witnessed&&amount>0;
  s.emit('knife_swing',{actor:p.id,weapon:KNIFE.id,hit,...(hit?{target:body.id,amount}:{})});
}

function fire(s,p) {
  if(p.drawUntil>s.time || hasActiveReload(p)||p.nextFire>s.time+1e-9||p.toolChannel?.kind==='medic') return;
  if(p.slot===KNIFE.id){swingKnife(s,p);return;}
  const g=gun(p),w=WEAPONS[g.id];
  if(g.mag<=0)return;
  closeRefund(p,'Refund unavailable after firing');p.protectionUntil=NO_TIME;p.hasteUntil=NO_TIME;
  const gap=s.time-p.lastFired;
  const {nextBurst,spread,yaw:recoilYaw,pitch:recoilPitch}=nextShotAccuracy(p,g.id,p.burst,s.time);
  const angle=s.rng()*Math.PI*2,noise=Math.sqrt(s.rng())*spread;
  const yaw=p.yaw+recoilYaw+Math.cos(angle)*noise,pitch=p.pitch+recoilPitch+Math.sin(angle)*noise;
  const o=eye(p);
  const muzzleDir=facing(o,{x:o.x+Math.sin(p.yaw)*.42+Math.cos(p.yaw)*.14,y:o.y-.16,z:o.z-Math.cos(p.yaw)*.42+Math.sin(p.yaw)*.14});
  const muzzleBlock=rayCover(o,muzzleDir,.46,s.structures);
  const flight={};
  let end=muzzleBlock?advance(o,muzzleDir,muzzleBlock.distance):o;
  const rewind=Number.isFinite(p.input.viewTime)?clamp(p.input.viewTime,s.time-.15,s.time):s.time;
  if(!muzzleBlock) for(const [dx,dy] of (w.id==='scatter'?pelletPattern:[[0,0]])) {
    const d=forward({yaw:yaw+dx,pitch:pitch+dy});
    const order=s.openPellet?.();
    const e=trace(s,p,o,d,rewind,dx===0?flight:null,order);
    order?.finish();
    if(dx===0)end=e;
  }
  g.mag--;p.shotSerial++;p.lastFired=s.time;p.lastWeaponDraw=s.time;p.burst=nextBurst;p.recoil=pitch-p.pitch;p.spread=spread;
  const interval=60/w.rpm;
  p.nextFire=(!semiAutomatic(w.id)&&gap<interval+.03?Math.max(s.time-.016,p.nextFire):s.time)+interval;
  s.emit('shot',{actor:p.id,...o,toX:end.x,toY:end.y,toZ:end.z,weapon:w.id,serial:p.shotSerial},flight);
  if(g.mag===0)startReload(s,p);
}
function startReload(s,p) {
  const g=gun(p);
  if(!g)return;
  const w=WEAPONS[g.id];
  if(g.mag>=w.mag||g.reserve<=0||hasActiveReload(p)||p.drawUntil>s.time)return;
  p.reloadUntil=s.time+w.reload;p.lastWeaponDraw=s.time;p.scoped=false;
  s.emit('reload',{actor:p.id,weapon:w.id,x:p.x,y:p.y,z:p.z});
}
function finishReload(s,p) {
  const g=gun(p),transfer=Math.min(WEAPONS[g.id].mag-g.mag,g.reserve);
  g.mag+=transfer;g.reserve-=transfer;p.reloadUntil=0;p.burst=0;closeRefund(p,'Refund unavailable after using equipment');
}
// The Echo preview and the accepted cast share the same terrain sweep.
export function toolPlacement(s,p) {
  const reach=p.role==='quartermaster'?1.1:p.role==='warden'?2.5:8;
  const o=eye(p),v=forward(p);
  const d=Math.min(reach,Math.max(.5,(rayCover(o,v,reach,s.structures)?.distance??reach)-.3));
  const pos=moveCapsule(p.x,p.z,v.x*d,v.z*d,.19,s.structures);
  return {...pos,y:heightAt(pos.x,pos.z)+.05};
}
function throwItem(s,p,selected) {
  const kind=selected===true?p.utility[0]:selected;
  const i=p.utility.indexOf(kind);
  if(i<0||!UTILITIES[kind]||(paidSupply(kind)&&!loadoutEnabled(s)))return;
  if(kind==='armor')return; // The plate is worn while carried.
  if(kind==='medpack'){
    if(p.hp>=p.maxHp||s.time-p.lastDamaged<UTILITIES.medpack.quiet)return;
    const amount=Math.min(UTILITIES.medpack.heal,p.maxHp-p.hp);
    p.utility.splice(i,1);p.hp+=amount;
    p._packHeal={at:s.time,amount,life:p.deaths};
    closeRefund(p,'Refund unavailable after using a health pack');
    p.reloadUntil=0;p.drawUntil=Math.max(p.drawUntil,s.time+.42);
    p.lastWeaponDraw=s.time;
    return;
  }
  const d=forward(p),o=eye(p),fuse={smoke:.8,flare:.9,orb:1.2}[kind];
  p.utility.splice(i,1);closeRefund(p,'Refund unavailable after using '+UTILITIES[kind].name);p.lastWeaponDraw=s.time;p.reloadUntil=0;p.drawUntil=s.time+.42;
  fx(s,kind,o,p.team,kind==='smoke'?fuse+12:fuse+.05,{
    owner:p.id,yaw:p.yaw,vx:12*d.x,vy:3.5+10*d.y,vz:12*d.z,burstAt:s.time+fuse,burst:false,radius:.12,
    ...(kind==='orb'&&p.bot&&towerOrb(s)?{_withholdImpactReceipt:true}:{})
  });
  s.emit('throw',{actor:p.id,item:kind,...o});
}
function tossStep(s,e,dt) {
  if(e.resting)return;
  const dx=e.vx*dt,dy=e.vy*dt,dz=e.vz*dt,n=Math.hypot(dx,dy,dz);
  if(n<.001)return;
  const d={x:dx/n,y:dy/n,z:dz/n},collision=rayCover(e,d,n,s.structures);
  const pos=advance(e,d,collision?Math.max(0,collision.distance-.03):n);
  Object.assign(e,pos);e.vy-=10*dt;
  if(e.kind==='orb' && collision?.buildingId && towerOrb(s))e._contactBuilding=collision.buildingId;
  if(collision||e.y<heightAt(e.x,e.z)+.12){e.y=Math.max(e.y,heightAt(e.x,e.z)+.12);e.resting=true;}
}
// A direct impact sticks to the physical hull. The regular structure damage
// path checks escort, grace and the thrower's current weapon reach at burst.
const towerOrb=s=>loadoutEnabled(s)||lanePerks(s.options);
function burstOnTower(s,e,owner) {
  if(!e._contactBuilding || s.phase!=='live' || !owner || owner.hp<=0 || owner.connected===false)return;
  const tower=s.structures.find(b=>b.id===e._contactBuilding);
  if(tower?.type!=='tower' || tower.hp<=0 || tower.team===owner.team)return;
  const center={x:tower.x,y:tower.y+2.25,z:tower.z};
  // The authority doesn't know the viewport. Use the narrowest supported
  // vertical FOV and both axes of aim; the HUD also checks its real camera.
  const halfFov=27.5*Math.PI/180*(owner.scoped&&owner.weapon==='marksman'?.42:1);
  const witnessed=!e._withholdImpactReceipt && !owner.bot && !(owner.flashUntil>s.time) &&
    dot(forward(owner),facing(eye(owner),center))>=Math.cos(halfFov) && towerFaceVisible(s,owner,tower);
  const amount=s.damage(tower,lanePerks(s.options)?SIGILS.tower:120,owner,'orb');
  if(witnessed && (amount>0 || !tower.shieldOpen))
    owner._towerOrbImpact={tower:tower.id,death:owner.deaths,receipt:{type:'tower_orb_impact',t:s.time,amount}};
}
function detonate(s,e) {
  const owner=s.players.find(p=>p.id===e.owner);
  e.burst=true;e.resting=true;
  s.emit('burst',{actor:e.owner,item:e.kind,x:e.x,y:e.y,z:e.z});
  if(e.kind==='smoke'){
    e.y=Math.max(e.y,heightAt(e.x,e.z)+1.25);
    e.radius=0;e.limits=measureSmoke(e,s.structures);
    return;
  }
  for(const p of s.players) {
    if(p.hp<=0 || p.team===e.team && p!==owner) continue;
    const dest=eye(p),d=dist(e,dest),r=e.kind==='flare'?16:3;
    if(d>=r || rayCover(e,facing(e,dest),Math.max(0,d-.03),s.structures))continue;
    if(e.kind==='flare'){
      const look=dot(forward(p),facing(dest,e)),fade=clamp((look+.5)/1.5,0,1);
      p.flashUntil=Math.max(p.flashUntil,s.time+1.3*fade*(1-d/(2*r)));
    } else s.damage(p,Math.ceil(40*(1-d/r)),owner,'orb');
  }
  if(e.kind==='orb' && towerOrb(s))burstOnTower(s,e,owner);
}
const toolFx={scout:'eye',warden:'chime',quartermaster:'satchel',trickster:'echo'};
// Preview and cast use the same cone, sight and quiet checks. Prefer the
// weakest eligible teammate (seat order breaks ties). If none qualifies,
// explain how to reach the nearest patient without hiding a self cast.
export function dressingChoice(s,p){
  if(s.time-p.lastOperatorDamage<4)return {reason:'wait',until:p.lastOperatorDamage+4};
  const o=eye(p),d=forward(p);
  const preferred=preferredPatient(s,p);
  let best,near;
  for(const t of s.players){
    if(t===p||t.team!==p.team||!(t.hp>0&&t.hp<100))continue;
    const range=dist(t,p);
    const reason=range>3?'range':s.time-t.lastOperatorDamage<4?'patientWait':
      !(dot(d,facing(o,eye(t)))>.85)?'face':!sightClear(s,o,eye(t))?'sight':null;
    if(!reason){
      if(t.id===preferred)return {target:t,ally:t,range};
      if(!best||t.hp<best.target.hp)best={target:t,ally:t,range};
    }else if(t.id===preferred||!near||near.ally.id!==preferred&&range<near.range)near={ally:t,range,reason,until:reason==='patientWait'?t.lastOperatorDamage+4:undefined};
  }
  // A wound on the caster is still subject to the channel's sight check.
  // Inside smoke it used to consume the cooldown and fail on the same tick.
  if(!best&&p.hp<100&&!sightClear(s,o,o))return {reason:'smoke'};
  return best??{...near,target:p.hp<100?p:null};
}
function activateTool(s,p) {
  if(s.time<p.toolReadyAt)return;
  if(p.bot?p.input._beacon:p._waveCall?.armed){
    if(placeRally(s,p,fx)){
      p.toolReadyAt=s.time+rallyRules.cooldown;
      p.toolUsedAt=NO_TIME;
      p.lastWeaponDraw=s.time;
      closeRefund(p,'Refund unavailable after using a role tool');
      p.reloadUntil=0;p.drawUntil=s.time+.5;
    }
    return;
  }
  const role=p.role,r=ROLE_TOOLS[role],o=eye(p);
  const profile=castProfile(s,p);
  const signature=signatureUnlocked(s,p);
  const duration=profile?.trail ? profile.delay+profile.trail : profile?.duration??r.duration;
  if(role==='medic') {
    const {target:t}=dressingChoice(s,p);
    if(!t)return;
    p._dressingHeal=profile?.heal??30;
    p._groupDressing=signature;
    p.toolChannel={kind:'medic',target:t.id,at:s.time,until:s.time+duration};p.dressingUntil=p.toolChannel.until;
  }else{
    const point=toolPlacement(s,p);
    const ends=role==='warden'?chimeEndpoints(point.x,point.z,p.yaw):null;
    if(ends&&!clearChimePlacement(point,ends,s.structures)){
      reject(s,p,'Trip chime blocked. Aim across clear ground with room for both posts.');
      return;
    }
    const effect=fx(s,toolFx[role],point,p.team,duration,{owner:p.id,role,yaw:p.yaw,hp:1,next:s.time+.12,_used:[],_visits:{},...ends});
    if(profile)effect._profile=profile;
    watchDevice(p,effect);
    if(signature){
      if(role==='quartermaster')shareReserves(s,effect,sightClear,eye,WEAPONS);
      if(role==='warden')effect._repairAt=s.time+signatureRules.repairDelay;
      if(role==='scout'){
        effect._scan=true;
        // Raise the physical target along with the sensor. A low ceiling
        // keeps it on the ground, never on the far side of solid cover.
        if(!rayCover(point,{x:0,y:1,z:0},1.4,s.structures)){
          effect.y+=1;
          effect.elevated=true;
        }
      }
      if(role==='trickster'&&!p.crouched)effect._smokePending=true;
    }
  }
  if(s.options?.variant==='ancient-assault')p.toolUsedAt=s.time;
  p.toolReadyAt=s.time+abilityCooldown(s,p,profile?.cooldown??r.cooldown);p.lastWeaponDraw=s.time;closeRefund(p,'Refund unavailable after using a role tool');p.reloadUntil=0;p.drawUntil=s.time+.5;
  s.emit('tool',{actor:p.id,role,...o});
}
function tickTool(s,p) {
  const c=p.toolChannel;
  if(c?.kind!=='medic') return;
  const t=s.players.find(t=>t.id===c.target);
  const reason=p.hp<=0?'down':!(t?.hp>0)?'patientDown':p.lastOperatorDamage>=c.at?'hit':
    t.lastOperatorDamage>=c.at?'patientHit':dist(p,t)>3?'range':!sightClear(s,eye(p),eye(t))?(p===t?'smoke':'sight'):
    p.input.fire?'attack':p.connected===false?'disconnect':null;
  if(!reason&&s.time<c.until)return;
  if(reason)settleDressing(s,p,reason);
  else {
    const before=t.hp;
    t.hp=Math.min(100,t.hp+(p._dressingHeal??30));
    s.emit('dressing',{actor:p.id,target:t.id,amount:t.hp-before});
    if(t!==p&&t.team===p.team&&t.hp>before)earnMatchXp(s,p,'heal','heal:'+t.id);
    const extra=p._groupDressing?healGroup(s,p,t,sightClear,eye):null;
    settleDressing(s,p,'done',t.hp-before,extra);
  }
  p.toolChannel=null;p.dressingUntil=0;delete p._dressingHeal;delete p._groupDressing;
}
function tickEquipment(s,dt) {
  for(const e of s.effects) {
    if(e.kind==='beacon'){tickRally(s,e);continue;}
    if(e.ends<s.time)continue;
    if(UTILITIES[e.kind]){
      if(!e.burst) {
        tossStep(s,e,dt);
        if(s.time+1e-8>=e.burstAt)detonate(s,e);
      }else if(e.kind==='smoke')e.radius=4*clamp((s.time-e.burstAt)/.7,0,1);
      continue;
    }
    if(e.kind==='satchel') {
      for(const p of s.players) {
        if(e.ends<=s.time || p._equipmentHold!==e.id || p.hp<=0 || p.connected===false ||
            !p.input?.interact || flatDist(e,p)>1.6) {
          delete e._visits[p.id];continue;
        }
        const visit=satchelInteraction(e,p,WEAPONS);
        if(visit.status==='ready')e._visits[p.id]=s.time;
        if(visit.status==='holding' && s.time>=visit.end) {
          p.primary.reserve+=visit.amount;
          e._used.push(p.id);
          delete e._visits[p.id];
          s.emit('resupply',{actor:p.id,supplier:e.owner,weapon:p.primary.id,amount:visit.amount,x:p.x,z:p.z});
        } else if(visit.status!=='ready' && visit.status!=='holding')delete e._visits[p.id];
      }
    }
    if(e.kind==='eye'&&e.next<=s.time) {
      e.next=s.time+.2;const o={x:e.x,y:e.y+.28,z:e.z},d=forward({yaw:e.yaw,pitch:0});
      if(e._scan&&e.ends<=s.time)continue;
      const sees=p=>{
        if(p.hp<=0||p.team===e.team)return false;
        const range=flatDist(p,e);
        return ((e._scan&&range<=signatureRules.flankRange)||
          (range<=(e._profile?.reach??18)+(e._scan?signatureRules.extraReach:0)&&
            dot(d,facing(o,eye(p)))>(e._profile?.cosine??.55)))&&sightClear(s,o,eye(p));
      };
      const targets=e._scan?s.players.filter(sees):[s.players.find(sees)].filter(Boolean);
      if(targets.length){
        for(const target of targets)
          s.sightings[e.team][target.id]={id:target.id,x:target.x,z:target.z,t:s.time,ends:s.time+(e._scan?1.5:1)};
        // Keep one squad ping per two seconds even when a whole group is seen.
        if(!(e._pingAt>s.time)){
          s.emit('ping',{actor:e.owner,team:e.team,x:targets[0].x,z:targets[0].z,label:'Scout eye'});
          sentPing(s,e);
          if(e._scan)e._pingAt=s.time+2;
        }
        if(e._scan)reportScan(s,e,targets.length);
        e.next=s.time+(e._scan?1:2);
      }
    }
    if(e.kind==='chime') {
      if(e.ends<=s.time)continue;
      if(e._repairAt<=s.time){
        delete e._repairAt;
        repairWave(s,e,sightClear);
      }
      const c=Math.cos(e.yaw),v=Math.sin(e.yaw);
      for(const p of s.players) {
        if(p.hp<=0||p.team===e.team)continue;
        const dx=p.x-e.x,dz=p.z-e.z,across=dx*c+dz*v,side=dx*v-dz*c;
        const prev=e._visits[p.id];e._visits[p.id]=side;
        if(Math.abs(across)<=CHIME.halfLength+.22 && Math.abs(side)<1 && prev!=null && (side*prev<=0||Math.abs(side)<.2&&Math.abs(prev)>=.2)){
          s.emit('ping',{actor:e.owner,team:e.team,x:p.x,z:p.z,label:'Trip chime'});
          sentPing(s,e);
          s.emit('chime',{x:e.x,y:e.y,z:e.z});e.ends=s.time;break;
        }
      }
    }
    if(e.kind==='echo' && e.ends>s.time) {
      if(s.time<Math.max(e.starts+(e._profile?.delay??1),e.next)){
        sampleEcho(s,e);
        continue;
      }
      if(e._smokePending){
        delete e._smokePending;
        const cloud=fx(s,'smoke',{x:e.x,y:e.y,z:e.z},e.team,signatureRules.smokeSeconds,
          {owner:e.owner,burstAt:s.time,yaw:e.yaw});
        detonate(s,cloud);
        reportSmoke(s,e,cloud);
      }
      e.next=s.time+.42;
      const t=e._profile ? clamp(s.time-e.starts-e._profile.delay,0,e._profile.trail)*2 :
        clamp((s.time-e.starts-1)/3,0,1)*6;
      const step={x:e.x+Math.sin(e.yaw)*t,y:e.y,z:e.z-Math.cos(e.yaw)*t};
      rememberEchoStep(s.emit('step',step),e.owner);
      sampleEcho(s,e,step);
    }
  }
  s.effects=s.effects.filter(e=>{
    if(e.ends===undefined||e.ends>s.time)return true;
    endedDevice(s,e);return false;
  });
}
const forwardLanes=['top','mid','bottom'];
const arrivalLead=1.5;
const padOffsets=[0,1.2,-1.2,2.4,-2.4];
const nearPad=(point,pad,radius)=>(point.x-pad.x)**2+(point.z-pad.z)**2<=radius**2;
function occupiesPad(s,p,spot){
  if(s.players.some(other=>other!==p && ((other.hp>0 && nearPad(other,spot,.8)) ||
    (other.hp<=0 && other._forwardReservation && nearPad(other._forwardReservation,spot,.8)))))return true;
  return s.creeps.some(c=>c.hp>0 && nearPad(c,spot,c.type==='siege'?1.1:.8)) ||
    (s.field??[]).some(f=>(f.kind==='neutral'||f.kind==='boss') && f.hp>0 && nearPad(f,spot,f.kind==='boss'?2:.8));
}
function legalPadCapsule(s,p,spot){
  if(!canStand(spot.x,spot.z,.36,s.structures,p.team)||occupiesPad(s,p,spot))return false;
  const eyePoint={x:spot.x,y:heightAt(spot.x,spot.z)+1.6,z:spot.z};
  return !s.players.some(other=>other.hp>0 && other.team!==p.team && sightClear(s,eye(other),eyePoint));
}
function padAvailable(s,p,lane,reserved){
  if(midRush(s.options)&&lane!=='mid')return null;
  const t1=s.structures.find(b=>b.team===p.team&&b.lane===lane&&b.tier===1);
  const t2=s.structures.find(b=>b.team===p.team&&b.lane===lane&&b.tier===2);
  // Losing the only outer tower in Mid Rush already costs five points.
  // A still-safe second tower can receive either side's reinforcements.
  if(!(t2?.hp>0 && (midRush(s.options)||t1?.hp>0)) || s.time<(s.combatPadSafety[t2.id]??-Infinity)+10)return null;
  if(reserved)return legalPadCapsule(s,p,reserved)?reserved:null;
  const f=FOUNTAINS[p.team],dx=f.x-t2.x,dz=f.z-t2.z,n=Math.hypot(dx,dz);
  for(const offset of padOffsets){
    const spot={x:t2.x+dx/n*3.6+dz/n*offset,z:t2.z+dz/n*3.6-dx/n*offset};
    if(legalPadCapsule(s,p,spot))return spot;
  }
  return null;
}
function selectReinforcement(s,p,lane){
  if(p.buyback&&p.buyback.death===p.deaths)return;
  if(lane!=='fountain'&&!forwardLanes.includes(lane))return;
  if(midRush(s.options)&&lane!=='fountain')lane='mid';
  if(p.reforming || !(p.respawnAt>0))return;
  const reservation=p._forwardReservation;
  if(lane==='fountain')p._forwardReservation=null;
  const late=s.time>p.respawnAt-arrivalLead;
  const retained=lane!=='fountain'&&reservation;
  p.respawnPad=late?(retained?.lane??'fountain'):lane;
  p.reinforcement={requested:lane,destination:p.respawnPad,respawnAt:p.respawnAt,
    status:late&&lane!==p.respawnPad?'late':retained?'warned':'selected',
    ...(retained?{warnedAt:reservation.warnedAt}:{})};
}
function updatePadHistory(s){
  // Every completed authority step contributes to the continuous exclusion
  // interval, including a wave that crosses a boundary between HUD refreshes.
  for(const tower of s.structures){
    if(tower.tier!==2 || tower.hp<=0)continue;
    const hostile=unit=>unit.team!==tower.team&&unit.hp>0&&nearPad(unit,tower,24);
    if(s.players.some(hostile)||s.creeps.some(hostile))s.combatPadSafety[tower.id]=s.time;
  }
}
export function tickReinforcements(s,dt){
  if(s.phase==='ended')return;
  updatePadHistory(s);
  for(const p of s.players){
    if(p.hp>0){
      // Aegis can complete outside the personal reinforcement path.
      if(p.reinforcement && !['arrived','fallback'].includes(p.reinforcement.status))p.reinforcement=null;
      continue;
    }
    if(p.reforming || p.reviveAt>s.time || !Number.isFinite(p.respawnAt) || p.respawnAt<=0)continue;
    if(s.tick%32===0)p.padStatus=Object.fromEntries(forwardLanes.map(lane=>[lane,!!padAvailable(s,p,lane)]));
    const requested=p.respawnPad??'fountain',cutoff=p.respawnAt-arrivalLead;
    p.reinforcement??={requested,destination:requested,status:'selected',respawnAt:p.respawnAt};
    if(requested!=='fountain' && !p._forwardReservation && s.time<=cutoff && s.time+dt>cutoff){
      const spot=padAvailable(s,p,requested);
      if(spot){
        p._forwardReservation={...spot,lane:requested,warnedAt:s.time,respawnAt:p.respawnAt};
        p.reinforcement={...p.reinforcement,destination:requested,status:'warned',warnedAt:s.time};
        s.emit('arrival',{...spot,y:heightAt(spot.x,spot.z),team:p.team,lane:requested,respawnAt:p.respawnAt});
      }else p.reinforcement={...p.reinforcement,destination:'fountain',status:'unavailable'};
    }
    if(s.time<p.respawnAt)continue;
    const reserved=p._forwardReservation;
    const spot=reserved&&reserved.respawnAt===p.respawnAt&&s.time-reserved.warnedAt>=arrivalLead?
      padAvailable(s,p,reserved.lane,reserved):null;
    const info=p.reinforcement;
    const failed=!spot&&info.requested!=='fountain';
    const reason=reserved?'blocked':info.status==='late'?'late':'unavailable';
    p.reinforcement={...info,destination:spot?reserved.lane:'fountain',status:failed?'fallback':'arrived',...(failed?{reason}:{})};
    p._forwardReservation=null;
    fountainSpawn(s,p,spot??undefined);
  }
  if(s.tick%2===0) {
    // Retain only sight blockers and poses within the existing 160 ms pose history.
    // Static map geometry stays in the map. A removed building needs only its ID.
    s.combatHistory.push({time:s.time,
      structures:s.structures.filter(b=>b.hp<=0).map(b=>({id:b.id,hp:0})),
      effects:s.effects.filter(e=>(e.kind==='smoke'||e.type==='smoke')&&e.burst!==false).map(e=>({...e})),
      poses:Object.fromEntries(s.players.map(p=>[p.id,{
        x:p.x,y:p.y,z:p.z,hp:p.hp,deaths:p.deaths,crouched:p.crouched,flashUntil:p.flashUntil
      }]))});
    while(s.combatHistory.length>1&&s.combatHistory[1].time<s.time-.16)s.combatHistory.shift();
  }
}
export function readLoanChoice(value){
  if(!value || !Number.isSafeInteger(value.death) || value.death<1 || typeof value.request!=='boolean')return null;
  return {death:value.death,request:value.request};
}
function electLoan(s,p,choice,inputSeq){
  if(p.hp>0 || !p.respawnAt || p.reforming || p.reviveAt>s.time || choice.death!==p.deaths)return;
  p.loanElection={death:p.deaths,requested:choice.request,status:choice.request?'pending':'declined',inputSeq};
}
function grantLoan(s,p){
  closeRefund(p,'Refund unavailable after exchanging equipment');
  p.primary={...makeGun('smg'),loan:true,reserve:WEAPONS.smg.mag};p.loanEligible=false;p._nextRegen=s.time+1;
  equip(s,p,'primary');s.emit('loan',{actor:p.id});
}
function settleSpawnLoan(s,p,atFountain){
  delete p._loanFundedAt;
  const reason=p.primary?'primary':p.credits>=1250?'credits':null;
  p.loanEligible=atFountain&&!reason;
  const choice=p.loanElection;
  if(!choice || choice.death!==p.deaths || choice.status!=='pending')return;
  if(!reason)grantLoan(s,p);
  p.loanElection={...choice,status:reason?'ineligible':'granted',balance:p.credits,...(reason?{reason}:{})};
}
function offerLoan(s,p,inputSeq){
  if(!p.loanEligible || p.primary || p.hp<=0 || !inFountain(p))return;
  if(p.credits>=WEAPONS.smg.price){
    // Explain one recently overtaken claim. The 300 ms input freshness window
    // is for feedback only; the grant still checks the current balance.
    const age=s.time-p._loanFundedAt;
    if(age>=0 && age<=.3){
      armoryEvent(s,p,'notice',{action:'fountain-loan',reason:'funded',at:s.time},true,inputSeq);
      delete p._loanFundedAt;
    }
    return;
  }
  grantLoan(s,p);
  p.loanElection={death:p.deaths,requested:true,status:'granted',balance:p.credits,source:'fountain',at:s.time};
}
export function visibleEntity(g,p,t,range=110){
  const d=flatDist(p,t);
  if(!Number.isFinite(d)||d>range)return false;
  if(d<.1)return true;
  const height=t.type==='tormentor'?eyeHeight(p):(p.crouched?1.12:1.62);
  const eye={x:p.x,y:p.y+height,z:p.z};
  return sightClear(g,eye,{x:t.x,y:(t.y??heightAt(t.x,t.z))+(t.crouched?1.05:1.35),z:t.z});
}
// The same live body point authorizes a wave unit in participant views and in contact marks.
export function visibleCreep(g,viewer,c,origin=eye(viewer),eyeInSmoke=false,sx=Math.sin(viewer.yaw),sz=-Math.cos(viewer.yaw)){
  const dx=c.x-viewer.x,dz=c.z-viewer.z,d2=dx*dx+dz*dz;
  if(d2<=2.5**2)return true;
  if(eyeInSmoke||d2>110**2)return false;
  if(d2>28**2&&dx*sx+dz*sz< -Math.sqrt(d2)*.2)return false;
  return sightClear(g,origin,{x:c.x,y:c.y+(c.type==='siege'?1.55:1),z:c.z});
}
function contactBodyInView(s,p,target){
  if(target.kind==='player')return target.team===p.team||visibleEntity(s,p,target);
  if(target.kind==='creep')return target.team===p.team||visibleCreep(s,p,target);
  if(target.kind==='boss')return visibleEntity(s,p,target,60)||
    (target.type==='tormentor'&&flatDist(p,target)<=60&&visibleTormentorSurface(s,p,target));
  return flatDist(p,target)<50;
}
function contactHistory(s,time){
  if(time>=s.time)return null;
  const frames=s.combatHistory;
  const index=frames.findLastIndex(frame=>frame.time<=time);
  if(index<0)return null;
  return {before:frames[index],after:frames[index+1]};
}
function previouslyVisible(frame,p,target,point){
  if(!frame)return true;
  const observer=frame.poses[p.id],body=frame.poses[target.id];
  if(!observer||!body||observer.hp<=0||body.hp<=0||observer.deaths!==p.deaths||body.deaths!==target.deaths||
    observer.flashUntil>Math.max(0,frame.time))return false;
  return (p.team===target.team||visibleEntity(frame,observer,body))&&sightClear(frame,eye(observer),point);
}
function contactPoint(s,p,origin,dir,cover,viewTime){
  // Stop on visible geometry before considering a body. Static cover is opaque
  // to a marker, including the thin panel some guns can penetrate.
  let nearest=Math.min(cover?.distance??Infinity,smokeRayEntry(s,origin,dir,135));
  const rewind=Number.isFinite(viewTime)?clamp(viewTime,s.time-.15,s.time):s.time;
  const history=contactHistory(s,rewind);
  if(!(p.flashUntil>Math.max(0,s.time))){
    for(const group of [s.players,s.creeps,s.field])for(const body of group){
      if(body===p||!(body.hp>0)||body.active===false||!targetTypes.has(body.kind))continue;
      if(body.state==='dead'||body.state==='dormant'||body.state==='waiting')continue;
      const past=history&&body.kind==='player';
      const pose=past?latestPose(s,body,rewind):body;
      const {distance}=hitCandidate(origin,dir,body,pose);
      if(distance>=nearest||distance>135||!contactBodyInView(s,p,body))continue;
      if(past){
        const point=advance(origin,dir,distance);
        // Both recorded endpoints must have been visible, as well as the current
        // operator. A supplied view timestamp cannot probe a formerly hidden pose.
        if(!previouslyVisible(history.before,p,body,point)||!previouslyVisible(history.after,p,body,point))continue;
      }
      nearest=distance;
    }
  }
  return advance(origin,dir,Number.isFinite(nearest)?nearest:40);
}
function emitManualPing(s,p,input) {
  let raw=typeof input.ping==='string'?input.ping:'Contact';
  // An old map shortcut must not assign a squad to a road with no wave.
  if(midRush(s.options)&&/^(top|bottom) lane$/i.test(raw))raw='Mid lane';
  let response;
  if(isCountercall(raw)){
    if(p._nextPing>s.time)return rejectSiege(s,p,input,'cooldown');
    response=readCountercall(s,p,raw);
    if(!response)return rejectSiege(s,p,input,'response');
    raw=response.label;
  }
  if(isSiegeSignal(raw))return commitSiege(s,p,input);
  const explicit=explicitLaneOrder(s,p.team,raw);
  const lane=explicit?.lane || ['top','mid','bottom'].find(candidate=>raw.toLowerCase()===candidate+' lane');
  let point,anchor;
  if(explicit){
    if(response&&!explicit.point)return rejectSiege(s,p,input,'response');
    if(s.phase!=='live' || s.paused || !assaultMatch(s.options) || p.bot || !explicit.point)return null;
    point=explicit.point;
    anchor=point.id;
  }else if((raw==='Need ammo' || raw==='Group up') && s.phase==='live'){
    point=p;
  }else if(lane){
    point=s.phase==='live'?laneObjective(s,p.team,lane).point:
      s.structures.find(b=>b.team===p.team&&b.type==='tower'&&b.tier===1&&b.lane===lane);
    if(!point)return null;
    anchor=point.id;
  }else if(s.phase==='assembly'){
    if(raw==='Roshan')point=s.field.find(f=>f.kind==='site'&&f.type==='pit'&&f.side==='top');
    if(raw==='Plant'||raw==='Defuse')point=s.sockets[raw==='Plant'?1-p.team:p.team];
    anchor=point?.id;
  }
  if(!point){
    const origin=eye(p),dir=forward({yaw:input.yaw??p.yaw,pitch:input.pitch??p.pitch});
    const cover=rayCover(origin,dir,135,s.structures);
    point=raw==='Contact'?contactPoint(s,p,origin,dir,cover,input.viewTime):advance(origin,dir,cover?.distance??40);
  }
  const fields={actor:p.id,team:p.team,inputSeq:input.seq,x:point.x,z:point.z,label:raw};
  if(response){fields.siegeWave=response.wave;fields.orderUntil=response.until;}
  if(anchor)fields.anchor=anchor;
  if(lane)fields.lane=lane;
  const event=s.emit('ping',fields);
  issueOrder(s,p,event);
  if(lane&&s.phase==='assembly')p._lanePlan={actor:p.id,team:p.team,lane,x:point.x,z:point.z,anchor};
  return event;
}
// A stopped assembly can accept a participant's planning command without running a combat tick.
export function stoppedPlanningPing(s,playerId,input) {
  const p=s.players.find(v=>v.id===playerId);
  if(s.phase!=='assembly'||!p?.connected||p.bot||!input?.ping||!Number.isSafeInteger(input.seq))return null;
  return emitManualPing(s,p,input);
}
export function tickCombat(s,dt,finishReinforcements=true) {
  if(s.phase==='ended')return;
  tickCare(s);
  const pulse=Math.floor(s.time/30);
  while(s.combatPulse<pulse) {s.combatPulse++;for(const p of s.players)changeCredits(s,p,200,'income pulse');}
  for(const p of s.players) {
    let i=p.input||{};
    if(p.connected===false) i={};
    if(!i.interact || p.hp<=0){p._equipmentHold=null;p._objectiveHeld=false;}
    const once=Number.isSafeInteger(i.seq)&&i.seq!==p._lastSeq;
    if(once)p._lastSeq=i.seq;
    p.ack=i.seq??p.ack??0;
    if(once&&i.buy)buy(s,p,i.buy,i.seq);
    if(p._fieldOrder && !(once&&(i.buy||i.refund||i.drop)))settleUpgrade(s,p);
    if(once&&i.fieldAid)requestAid(s,p,i.fieldAid,i.seq,changeCredits);
    if(p.hp<=0) {
      // Aegis and reinforcement returns happen after combat. This same tick's
      // first living snapshot may already authorize a genuinely new press.
      p._firstFireTick=s.tick;
      p._blockedFirePress=Math.max(p._blockedFirePress??-1,i.seq??-1);
      if(once)p._waitForFireRelease=!!i.fire;
      p._fireHeld=!!i.fire;p._waitForScopeRelease=!!i.scope;
      if(once&&i.refund)refund(s,p);
      if(once&&i.loanChoice)electLoan(s,p,i.loanChoice,i.seq);
      // Resolve any ordinary checkout first. Never combine two costs into
      // an implicit confirmation or discard an existing queue.
      if(once&&i.buyback&&!i.buy&&!i.fieldAid&&!i.refund)
        requestBuyback(s,p,i.buyback,validateBasket,changeCredits);
      if(once&&i.deploy)selectReinforcement(s,p,i.deploy);
      continue;
    }
    if(p.guardUntil<=s.time)clearGuard(p);
    if(once&&i.cry){
      // Match the stance used by movement and the cue on this same tick.
      p.crouched=!!i.crouch;
      castCry(s,p,i.cry);
    }
    move(s,p,i,dt);
    if(hasActiveReload(p)&&s.time>=p.reloadUntil)finishReload(s,p);
    if(once&&i.refund)refund(s,p);
    if(once&&i.loan)offerLoan(s,p,i.seq);
    if(once&&i.slot) {
      const slot=({1:'primary',2:'sidearm',3:'knife',primary:'primary',sidearm:'sidearm',knife:'knife'})[i.slot];
      if(slot&&p.slot!==slot)equip(s,p,slot);
    }
    if(once&&i.drop && p.hp>0 && p.slot!==KNIFE.id) {
      if(p.primary?.loan)reject(s,p,'Loan SMGs remain bound until replacement or death');
      else dropPrimary(s,p);
    }
    if(once&&i.ping&&p.connected!==false&&((p._nextPing??-999)<=s.time||isSiegeSignal(i.ping)||isCountercall(i.ping))){
      if(emitManualPing(s,p,i))p._nextPing=s.time+1;
    }
    if(s.phase==='live'&&p.connected!==false){
      if(once&&i.care)requestCare(s,p,i.care,dressingChoice);
      if(once&&i.tool)activateTool(s,p);
      if(once&&i.throw)throwItem(s,p,i.throw);
      if((once&&i.reload)||(gun(p)?.mag===0&&!p.toolChannel&&!p.fieldChannel&&!p.siegeChannel))startReload(s,p);
      const stalePress=i.firePressTick!==undefined && i.firePressTick<(p._firstFireTick??0);
      if(stalePress && (i.fire || i.firePress!==undefined))
        p._blockedFirePress=Math.max(p._blockedFirePress??-1,i.firePress??i.seq??-1);
      if(stalePress && i.fire){
        p._waitForFireRelease=true;
      }else if(once && !i.fire){
        p._waitForFireRelease=false;
      }
      // New stamped presses may arrive without an intervening release packet.
      // Unstamped legacy held input needs an actual release to cross a new life.
      const allowed=i.firePress===undefined?!p._waitForFireRelease:i.firePress>(p._blockedFirePress??-1);
      if(i.fire && !stalePress && allowed){
        const freshPress=i.firePress===undefined?!p._fireHeld:i.firePress>p._lastFirePress;
        if(i.firePress!==undefined)p._lastFirePress=Math.max(p._lastFirePress,i.firePress);
        if(!semiAutomatic(p.weapon)||freshPress)fire(s,p);
      }
      if(i.interact && !p._equipmentHold) {
        if(p.fieldChannel || p.siegeChannel)p._objectiveHeld=true;
        const selected=!p._objectiveHeld && equipmentInteraction(s,p);
        if(selected?.status==='ready' && (selected.kind==='satchel' || !p._interactHeld)) {
          p._equipmentHold=selected.id;
          if(selected.kind==='drop')takeDrop(s,p,s.effects.find(e=>e.id===selected.id));
        }
      }
      tickTool(s,p);
    }
    p._fireHeld=!!i.fire;p._interactHeld=!!i.interact;
    if(inFountain(p)&&s.time>=p._nextRegen){
      p.hp=Math.min(100,p.hp+25);p._nextRegen=s.time+1;
      for(const g of [p.primary,p.sidearm])if(g){const w=WEAPONS[g.id];g.reserve=Math.min(w.reserve,g.reserve+w.mag);}
    }
  }
  tickEquipment(s,dt);
  tickAid(s);
  // Sample after all seats have moved and fired. A group can recover enough
  // to re-enter a fight. Full healing still needs a medic, supplies or home.
  if(s.phase==='live' && s.tick%8===0 && fieldMatch(s.options)){
    for(const p of s.players){
      if(!p.connected || p.hp<=0 || p.hp>=60 || p._hurtLife!==p.deaths ||
         s.time-Math.max(p.lastDamaged,p.lastFired)<4 || inFountain(p) ||
         s.time-(p._rally?.at??-Infinity)<1)continue;
      const nearby=s.players.some(ally=>ally!==p && ally.team===p.team && ally.connected &&
        ally.hp>0 && flatDist(p,ally)<=8 && sightClear(s,eye(p),eye(ally)));
      if(!nearby)continue;
      const amount=Math.min(5,60-p.hp);
      p.hp+=amount;
      p._rally={at:s.time,life:p.deaths,bot:p.bot,amount};
    }
  }
  if(finishReinforcements)tickReinforcements(s,dt);
}
