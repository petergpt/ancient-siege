import {startSmallCampCover,continueSmallCampCover} from './small-camp-cover.js';
import {northernProwler,continueProwlerOpening,attackProwler} from './prowler-opening.js';
import {earnMatchXp} from './match-xp.js';
// Server-owned field rules. Coordinates are horizontal metres, times are match seconds.
import {loadoutEnabled} from './loadout-rules.js';
import { WEAPONS, UTILITIES, sightClear, eyeHeight, campBounty } from './combat.js';
import {laneAmmoVisible} from './lane-ammo.js';
import {CREST,assaultMatch,fieldMatch} from './encounters.js';
import {launchBolt} from './bolt-flight.js';
import {CAMP_DRESSING_HP,GATE_CHANNEL_SECONDS, ammoClaimRounds,campMagazinesPerClaim,regularSmallCamp,ammoRecipient, fieldAction} from './equipment-interaction.js';
import * as world from './map.js';
import {NEUTRAL_PROFILES,moveCampBody} from './neutrals.js';

export const FIELD_RULES = Object.freeze({
  firstCamp:60, campClearDelay:45, campRetry:5, pickupLifetime:20, pickupTime:.75,
  riverInterval:120, lotusInterval:180, shrineInterval:420, watcherDuration:45,
  roshanOpens:480, roshanHP:7200, roshanRadius:10, tormentorOpens:900, tormentorHP:3600, tormentorPulseRadius:10,
  aegisDuration:120, hornDuration:60, gateChannel:GATE_CHANNEL_SECONDS, gateCooldown:12, recallChannel:6, recallCooldown:90
});
const R = FIELD_RULES;
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const living = p => p.hp>0;
const clampHP = (p,n) => { p.hp=Math.min(100,p.hp+n); };
const period = (after,step) => Math.ceil(after/step)*step;
const EPS = 1e-7;
const ready = (now,at) => now+EPS>=at;
const pitside = time => time>=900 && Math.floor(time/300)%2===1 ? 'bottom':'top';
const tell = (s,type,data) => s.emit(type,data);

// Public objective information for the match clock and the two tactical maps.
// Health, participants and combat tells are projected separately by visibility.
export function publicRoshan(s){
  if(['range','tour','training'].includes(s.options?.mode))return null;
  const boss=s.field.find(f=>f.type==='roshan'&&f.kind==='boss'&&f.hp>0);
  const destination=boss?.pendingPit||null;
  const status=!boss?'waiting':boss.state==='travel'?'travel':destination?'deferred':'active';
  const spawnAt=!boss&&Number.isFinite(s._field?.roshanAt)?s._field.roshanAt:null;
  const nextAt=Math.max(900,(Math.floor(Math.max(s.time,spawnAt??s.time)/300)+1)*300);
  return {status,pit:boss?.pit??pitside(spawnAt??s.time),destination,spawnAt:spawnAt<2400?spawnAt:null,
    nextAt:nextAt<2400?nextAt:null,nextPit:nextAt<2400?pitside(nextAt):null};
}

function grantAmmo(gun,magazines=1) {
  const rounds=ammoClaimRounds(gun,WEAPONS,magazines);
  if(!rounds)return false;
  gun.reserve+=rounds;
  return true;
}

function moveTo(actor,to,amount) {
  const d=distance(actor,to);
  if (!d || d<=amount) { actor.x=to.x; actor.z=to.z; return true; }
  actor.x+=(to.x-actor.x)*amount/d;
  actor.z+=(to.z-actor.z)*amount/d;
  return false;
}

const activeSeat = p => living(p) && p.connected!==false;
const height = pos => world.heightAt(pos.x,pos.z);
const eventAt = (s,type,unit,data={}) => tell(s,type,{entity:unit.id,x:unit.x,z:unit.z,...data});
function sees(s,from,to,eye=1.4,targetEye=1.4) {
  return sightClear(s,{x:from.x,y:(from.y??height(from))+eye,z:from.z},
    {x:to.x,y:(to.y??height(to))+targetEye,z:to.z});
}

const getSite = (s,type,side) => s.field.find(e=>e.kind==='site' && e.type===type && (!side || e.side===side));
function drop(s,type,place,expires,extra={},id='field-drop-'+(++s._field.serial)) {
  const pickup={id,kind:'pickup',type,team:-1,x:place.x,z:place.z,
    y:height(place),expires,...extra};
  s.field.push(pickup);
  if(type!=='dressing'&&!pickup._salvage&&!pickup._crest)eventAt(s,'field-drop',pickup,{item:type});
  return pickup;
}

// A caster's last hitter leaves a single ordinary reserve magazine where the body fell.
export function dropLaneAmmo(s,creep) {
  return drop(s,'ammo',creep,s.time+R.pickupLifetime,{name:'Lane ammo case',charge:1,_laneAmmo:true},'lane-ammo-'+(++s._field.laneSerial));
}

function dropSalvage(s,victim,source) {
  if(!s.players.includes(source)||source.team===victim.team||victim.hp>0||victim.aegisUntil>s.time)return;
  const armor=victim.utility.includes('armor')?Math.min(UTILITIES.armor.capacity,victim._armorRemaining??UTILITIES.armor.capacity):0;
  const type=armor>0?'armor':victim.utility.includes('medpack')?'medpack':null;
  if(!type)return;
  const place=openGround(s,victim,victim,true);
  if(!place)return;
  const id='gear-drop-'+(++s._field.gearSerial);
  drop(s,type,place,s.time+R.pickupLifetime,{name:UTILITIES[type].name,charge:1,_salvage:true,
    ...(type==='armor'?{_remaining:armor}:{})},id);
}

// Crests are one-use team pickups. Sight is checked for every recipient, so
// standing on the other side of cover cannot trigger or reveal a collection.
function dropCrest(s,victim,killer) {
  if(!s.players.includes(killer)||victim.team===killer.team||victim.hp>0)return;
  const point=openGround(s,victim,victim,true);
  if(point)drop(s,'crest',point,s.time+CREST.lifetime,{team:killer.team,charge:1,_crest:true,
    _readyAt:s.time+.45,_opensAt:s.time+CREST.priority},'crest-'+(++s._field.crestSerial));
}

function tickCrest(s,site){
  if(site.taken||site.expires<=s.time||s.time<site._readyAt)return;
  if(s.time>=site._opensAt)site.team=-1;
  const eligible=p=>!(p.protectionUntil>s.time)&&!(p._crest?.at+CREST.cooldown>s.time)&&laneAmmoVisible(s,p,site);
  let collector=null,nearest=CREST.reach;
  for(const p of s.players){
    if(site.team!==-1&&p.team!==site.team)continue;
    const d=distance(p,site);
    if(d>=nearest||!eligible(p)||(p.hp>=100&&!ammoRecipient(p,WEAPONS)))continue;
    collector=p;nearest=d;
  }
  if(!collector)return;
  site.taken=true;
  for(const p of s.players){
    const direct=p===collector;
    if(!direct&&(p.team!==collector.team||p.hp>=100||distance(p,site)>CREST.radius||!eligible(p)))continue;
    const before=p.hp,gun=direct?ammoRecipient(p,WEAPONS):null;
    const rounds=ammoClaimRounds(gun,WEAPONS);
    if(rounds)gun.reserve+=rounds;
    clampHP(p,direct?CREST.heal:CREST.allyHeal);
    p._crest={at:s.time,life:p.deaths,bot:p.bot,heal:p.hp-before,rounds};
  }
}

export function initField(s) {
  if(assaultMatch(s.options))s.dropCrest=(victim,killer)=>dropCrest(s,victim,killer);
  if(loadoutEnabled(s))s.dropSalvage=(victim,source)=>dropSalvage(s,victim,source);
  s.field=[];
  s._field={serial:0,laneSerial:0,gearSerial:0,crestSerial:0,dressingSerial:0,roshanAt:R.roshanOpens,roshanDeaths:0,tormentorAt:R.tormentorOpens,tormentorSide:'bottom',primed:false,
    nextRune:120,previewAt:105,revivals:new Map()};
  s.hornWaves=[{},{}];
  for (const place of world.LANDMARKS) {
    const type=place.kind;
    if (!['gate','pit','chasm','camp','rune','lotus','shrine','watcher','bounty','outpost','shop'].includes(type)) continue;
    const side=place.side || (place.id.endsWith('top')?'top':place.id.endsWith('bottom')?'bottom':(place.z<0?'top':'bottom'));
    const tier=place.tier || Object.keys(NEUTRAL_PROFILES).find(t=>place.id.includes(t)) || 'small';
    const nextAt={camp:60,lotus:180,shrine:420,bounty:0}[type];
    s.field.push({id:'site-'+place.id,kind:'site',type,side,name:place.name,tier,team:-1,x:place.x,z:place.z,y:height(place),
      charge:0,progress:0,owner:-1,nextAt});
  }
}

function spawnBoss(s,type) {
  const roshan=type==='roshan', side=roshan?pitside(s.time):s._field.tormentorSide;
  const base=getSite(s,roshan?'pit':'chasm',side);
  if (!base) return;
  if(!roshan)delete base.previewAt;
  const hp=roshan?R.roshanHP:R.tormentorHP;
  const mob={id:type,kind:'boss',type,team:-1,pit:side,state:'idle',hp,maxHp:hp,x:base.x,z:base.z,y:base.y,
    homeX:base.x,homeZ:base.z,yaw:0,windup:'',windupEnd:0,_lastHit:-1e5,_damage:[],_bucket:0};
  s.field.push(mob);
  s._field[type+'At']=Infinity;
  eventAt(s,'boss-awake',mob,{boss:type,pit:side});
}

function spawnCamp(s,site) {
  if (s.players.some(p=>living(p) && distance(p,site)<3)) {site.nextAt=s.time+5;return;}
  const {packHP:hp,packSize:count,radius}=NEUTRAL_PROFILES[site.tier];
  // Fit the complete pack before creating its first member. Registered clearings can have
  // a tree or a stone lip at one of the preferred formation slots.
  const slots=Array.from({length:count},(_,i)=>({x:site.x+(i-(count-1)/2)*1.65,z:site.z+(i%2)*1.1}));
  for(const ring of [0,1.4,2.3,3.2])for(let k=0;k<(ring?12:1);k++){
    const a=k*Math.PI/6;slots.push({x:site.x+ring*Math.cos(a),z:site.z+ring*Math.sin(a)});
  }
  const positions=[];
  for(const spot of slots){
    if(world.canStand(spot.x,spot.z,radius,s.structures) && positions.every(p=>distance(p,spot)>=radius*1.7))
      positions.push(spot);
    if(positions.length===count)break;
  }
  if(positions.length<count){site.nextAt=s.time+R.campRetry;return;}
  const pack=[];
  for (const {x,z} of positions) {
    const member={id:site.id+'-'+(++s._field.serial),kind:'neutral',type:site.tier,team:-1,siteId:site.id,
      x,z,y:world.heightAt(x,z),homeX:x,homeZ:z,hp:Math.round(hp/count),maxHp:Math.round(hp/count),yaw:0,
      state:'idle',_nextAttack:0,_lastHit:-1e5,_aggressor:null};
    s.field.push(member);
    pack.push(member);
  }
  site._pack=pack;
  site._contributors=new Map();
  site._nextVolley=0;
  site.nextAt=Infinity;
}

// At most one member answers for the pack, using the same visible, dodgeable
// flight as a lane cast. Its landing point stays where the aggressor was.
function answerCampHit(s,site,body,shooter,attack) {
  if(body.type==='small' || !Object.hasOwn(WEAPONS,attack) || site._nextVolley>s.time ||
     !living(body) || body._nextAttack>s.time || body._openingStrike || shooter.flashUntil>s.time)return;
  const range=distance(body,shooter);
  if(range<=5 || range>22 || !sees(s,body,shooter,1.1,.85) || !sees(s,shooter,body,eyeHeight(shooter),1.1))return;
  body.yaw=Math.atan2(shooter.x-body.x,body.z-shooter.z);
  launchBolt(s,body,shooter,NEUTRAL_PROFILES[body.type].damage+4);
  body._nextAttack=s.time+1.7;
  site._nextVolley=s.time+2.25;
}

export function damageField(s,target,amount,source,attack) {
  const pull=source?.kind==='creep' && source.type==='melee' && target.kind==='neutral' && target.state==='engaged';
  if (!(amount>0) || target.hp<=0 || (!pull && source?.kind!=='player')) return 0;
  if (target.kind==='decoy') {
    if(target.team===source.team) return 0;
    target.hp=0;
    return 1;
  }
  if (target.kind==='boss') {
    const radius=target.type==='roshan'?R.roshanRadius:10;
    if(target.state==='travel' || Math.hypot(source.x-target.homeX,source.z-target.homeZ)>radius) return 0;
  } else if(target.kind!=='neutral') return 0;
  const dealt=Math.min(amount,target.hp);
  target.hp-=dealt;
  target._lastHit=s.time;
  if(target.kind==='neutral') {
    if(!target.hp && target._openingStrike)delete target._openingStrike;
    const site=s.field.find(e=>e.id===target.siteId);
    if(!pull && fieldMatch(s.options) && activeSeat(source)){
      (site._contributors??=new Map()).set(source.id,{at:s.time,life:source.deaths,bot:source.bot});
      answerCampHit(s,site,target,source,attack);
    }
    startSmallCampCover(s,target,site,source,attack);
    if(regularSmallCamp(s.options,target.type) && !target._brushCover && target.hp>0 && !target.windup &&
       s.time>=target._nextAttack && source?.kind==='player' && source.connected!==false && source.hp>0 &&
       Object.hasOwn(WEAPONS,attack))startCounterSpit(s,target,source);
    for(const member of site._pack) {
      if(pull) {member._pullTarget=source;member._pullUntil=s.time+4;}
      else member._aggressor=source.id;
      member._lastHit=s.time;
    }
    if(!target.hp && !site._pack.some(living)) {
      if(!pull)campBounty(s,site,source.team);
      delete site._contributors;
      const magazinesPerClaim=campMagazinesPerClaim(s.options,site.tier);
      const ammo=drop(s,'ammo',site,s.time+R.pickupLifetime,{charge:NEUTRAL_PROFILES[site.tier].magazines,
        ...(magazinesPerClaim>1?{magazinesPerClaim}:{})});
      if(loadoutEnabled(s) && (site.tier==='small' || site.tier==='medium')) {
        // These home pads were validated at spawn. Give each pickup its own approach.
        const pad=site._pack.map(m=>({x:m.homeX,z:m.homeZ})).sort((a,b)=>distance(b,site)-distance(a,site))[0];
        drop(s,'dressing',pad,ammo.expires,{},'camp-dressing-'+(++s._field.dressingSerial));
        ammo._pairedDressing=true;
      }
      site._pack=[];
      site.nextAt=period(s.time+45,60);
      eventAt(s,'camp-cleared',site,{tier:site.tier});
    }
    return dealt;
  }
  if (target.type==='roshan') {
    target._participants??=new Set();
    target._participants.add(source.id);
    target._damage=target._damage.filter(hit=>hit.at>=s.time-6);
    target._damage.push({id:source.id,at:s.time,amount:dealt});
    if(target.state==='idle' || target.state==='return') {
      target.state='engaged';
      target._slamAt=s.time+7;
      target._nextAttack=s.time+.4;
      eventAt(s,'boss-roar',target,{boss:'roshan'});
    }
    if(!target.hp) {
      const base=getSite(s,'pit',target.pit);
      drop(s,'aegis',base,s.time+20);
      const deaths=s._field.roshanDeaths++;
      s._field.roshanAt=s.time+60*Math.max(5,8-deaths);
    }
  } else {
    target._bucket+=dealt;
    target._recoveryStartHp=null;
    if(target.state==='idle') {target.state='engaged'; target._pulseAt=s.time+2;}
    if(!target.hp) {
      drop(s,'horn',getSite(s,'chasm',target.pit),s.time+20);
      s._field.tormentorAt=s.time+480;
      s._field.tormentorSide=target.pit==='top'?'bottom':'top';
      s._field.primed=false;
    }
  }
  if(!target.hp) eventAt(s,'boss-defeated',target,{boss:target.type,killer:source.id});
  return dealt;
}

// Use the reflected hit's exact heights and ray direction on thin cover lips.
export function tormentorPulseLine(s,b,p) {
  return sees(s,b,p,1.5,eyeHeight(p));
}

function tickTormentor(s,b) {
  if (b.state==='idle') return;
  if (ready(s.time,b._pulseAt-.65) && !b.windup) {
    b.windup='pulse'; b.windupEnd=b._pulseAt;
    eventAt(s,'boss-windup',b,{attack:'pulse',duration:.65});
  }
  if (ready(s.time,b._pulseAt)) {
    const receivers=s.players.filter(p=>living(p) && distance(b,p)<=R.tormentorPulseRadius && tormentorPulseLine(s,b,p));
    if (receivers.length && b._bucket) {
      const loss=Math.min(25,Math.ceil(.2*b._bucket/receivers.length));
      for (const p of receivers) s.damage(p,loss,b);
    }
    eventAt(s,'boss-impact',b,{attack:'pulse'});
    b._bucket=0; b._pulseAt=s.time+2; b.windup='';
  }
  if (s.time>=b._lastHit+6) {
    b._recoveryStartHp??=b.hp;
    const fraction=Math.min(1,(s.time-b._lastHit-6)/3);
    b.hp=b._recoveryStartHp+(b.maxHp-b._recoveryStartHp)*fraction;
    if(fraction===1) {b.hp=b.maxHp;b.state='idle';b._bucket=0;b.windup='';}
  }
}

function tickRoshan(s,b,dt) {
  const side=pitside(s.time);
  b.pendingPit=side!==b.pit?side:'';
  if (b.state==='travel') {
    const destination=getSite(s,'pit',b.pendingPit || side);
    if (!destination) return;
    // Follow the mapped rune sockets down the river. Both directions use the same landmarks.
    const waypoint=b._travel[b._leg]||destination;
    if(moveTo(b,waypoint,dt*5)) {
      b._leg++;
      if(b._leg>=b._travel.length) {
        b.pit=destination.side;b.homeX=b.x;b.homeZ=b.z;b.pendingPit='';b.state='idle';
        eventAt(s,'boss-arrived',b,{pit:b.pit});
      }
    }
    for(const units of [s.players,s.creeps]) for(const p of units) if(living(p) && distance(p,b)<1.8) {
      const dx=p.x-b.x,dz=p.z-b.z,d=Math.hypot(dx,dz)||1;
      const pos=world.moveCapsule(p.x,p.z,(dx||.1)/d*dt*2,dz/d*dt*2,.34,s.structures,p.team);
      p.x=pos.x;p.z=pos.z;p.y=height(p);
    }
    b.y=height(b);
    return;
  }
  if(b.state==='idle' && b.pendingPit) {
    b.state='travel';b._leg=0;
    b._travel=[getSite(s,'rune',b.pit),getSite(s,'rune',b.pendingPit),getSite(s,'pit',b.pendingPit)].filter(Boolean);
    eventAt(s,'boss-migration',b,{destination:b.pendingPit});
    return;
  }
  if(b.state==='idle') return;
  // Keep all current participants eligible to sustain engagement. Threat uses a rolling window.
  const participants=s.players.filter(p=>living(p) && b._participants?.has(p.id) &&
    Math.hypot(p.x-b.homeX,p.z-b.homeZ)<=R.roshanRadius);
  if(participants.length)b._vacatedAt=null;
  else b._vacatedAt??=s.time;
  // Crossing the apron starts the six-second leash timer. An attack that has
  // already shown its telegraph still lands at its committed facing and time.
  if(b.windup) {
    if(!ready(s.time,b.windupEnd)) return;
    const slam=b.windup==='slam';
    for(const p of s.players) if(living(p) && distance(p,b)<=(slam?6:3.2)) {
      const facing=(p.x-b.x)*Math.sin(b.yaw)-(p.z-b.z)*Math.cos(b.yaw);
      if(slam || facing>=0) s.damage(p,slam?35:20,b,b.windup);
    }
    eventAt(s,'boss-impact',b,{attack:b.windup});
    b.windup='';b._nextAttack=s.time+1.1;
    return;
  }
  if (!participants.length) {
    if (s.time>=b._vacatedAt+6) {
      b.state='return';
      if(moveTo(b,{x:b.homeX,z:b.homeZ},dt*3)) {b.state='idle';b.hp=b.maxHp;b._damage=[];b._participants.clear();}
      b.y=height(b);
    }
    return;
  }
  const threat=new Map();
  for(const h of b._damage) if(h.at>=s.time-6) threat.set(h.id,(threat.get(h.id)||0)+h.amount);
  const target=participants.sort((a,c)=>(threat.get(c.id)||0)-(threat.get(a.id)||0))[0];
  b.yaw=Math.atan2(target.x-b.x,b.z-target.z);
  const slam=ready(s.time,b._slamAt);
  if(slam || (ready(s.time,b._nextAttack) && distance(b,target)<=3.2)) {
    b.windup=slam?'slam':'sweep';b.windupEnd=s.time+(slam?1.2:.8);
    if(slam) b._slamAt=s.time+7;
    eventAt(s,'boss-windup',b,{attack:b.windup,duration:b.windupEnd-s.time});
  } else if(distance(b,target)>2.4) {
    const d=distance(b,target),pos=world.moveCapsule(b.x,b.z,(target.x-b.x)/d*dt*2.2,(target.z-b.z)/d*dt*2.2,.85,s.structures);
    b.x=pos.x;b.z=pos.z;b.y=height(b);
  }
}

// A wounded frog can retaliate from its clearing, without pursuing the gunner off the trail.
// Its displayed heading stays fixed for the full windup; moving across that line dodges the spit.
const counterSpitReach=20, counterSpitWidth=.55;
function startCounterSpit(s,frog,shooter) {
  const range=distance(frog,shooter);
  if(range<=5 || range>counterSpitReach || !sees(s,frog,shooter,.6,1))return;
  frog.yaw=Math.atan2(shooter.x-frog.x,frog.z-shooter.z);
  frog._counterSpit={target:shooter.id,slope:(shooter.y+(shooter.crouched?.75:1)-frog.y-.6)/range};
  frog.windup='spit';
  frog.windupEnd=s.time+.625;
  frog.state='engaged';
}
function tickCounterSpit(s,frog,target,pull) {
  const clear=!pull && target?.id===frog._counterSpit.target && target.connected!==false &&
    distance(frog,target)<=counterSpitReach && sees(s,frog,target,.6,1);
  if(clear && !ready(s.time,frog.windupEnd))return true;
  if(clear) {
    s.emit('camp-bolt',{entity:frog.id,x:frog.x,z:frog.z},{frogRelease:true});
    const dx=target.x-frog.x,dz=target.z-frog.z;
    const forward=dx*Math.sin(frog.yaw)-dz*Math.cos(frog.yaw);
    const across=dx*Math.cos(frog.yaw)+dz*Math.sin(frog.yaw);
    const origin={x:frog.x,y:frog.y+.6,z:frog.z};
    const point={x:origin.x+Math.sin(frog.yaw)*forward,y:origin.y+frog._counterSpit.slope*forward,
      z:origin.z-Math.cos(frog.yaw)*forward};
    if(forward>0 && Math.abs(across)<=counterSpitWidth && point.y>=target.y &&
       point.y<=target.y+(target.crouched?1.2:1.8) && sightClear(s,origin,point)){
      s.damage(target,NEUTRAL_PROFILES.small.damage,frog);
    }
  }
  delete frog._counterSpit;
  delete frog.windup;
  delete frog.windupEnd;
  frog._nextAttack=s.time+1.075;
  return clear;
}

function tickNeutral(s,b,dt) {
  // The largest packs guard their clearing. Let fast travellers pass through
  // before an unprovoked challenge, especially where paths cross two camps.
  if((b.type==='hard'||b.type==='ancient') && b.state==='idle' && !b._aggressor &&
      fieldMatch(s.options) && s.tick%8===0){
    const visitor=s.players.find(p=>activeSeat(p) && distance(p,b)<3 && sees(s,b,p,1,1));
    if(visitor){
      b.yaw=Math.atan2(visitor.x-b.x,b.z-visitor.z);
      if(b._visitor?.id!==visitor.id)b._visitor={id:visitor.id,at:s.time};
      else if(s.time-b._visitor.at>=1.25){
        b._aggressor=visitor.id;
        delete b._visitor;
      }
    }else delete b._visitor;
  }
  const pull=b._pullUntil>s.time && b._pullTarget && living(b._pullTarget) && distance(b,b._pullTarget)<7;
  const prowler=northernProwler(s,b);
  const target=pull?b._pullTarget:s.players.find(p=>p.id===b._aggressor && living(p) && (!prowler || p.connected!==false));
  const home={x:b.homeX,z:b.homeZ};
  if(b._counterSpit && tickCounterSpit(s,b,target,pull))return;
  if(b._openingStrike && continueProwlerOpening(s,b,home,pull,sees))return;
  const reset=!target || distance(target,home)>15 || distance(b,home)>15;
  if(b._brushCover && continueSmallCampCover(s,b,dt,reset))return;
  const inReach=!reset && distance(b,target)<=5 && sees(s,b,target,1,1);
  if(b.windup && (!inReach || target.id!==b._windupTarget)) {
    delete b.windup;
    delete b.windupEnd;
    delete b._windupTarget;
  }
  if(reset) {
    b._aggressor=null;
    if(prowler)delete b._openingSpent;
    if(distance(b,home)>.05) {
      b.state='return';
      const step=Math.min(1,dt*3/distance(b,home));
      const pos=moveCampBody(b,{x:b.x+(home.x-b.x)*step,z:b.z+(home.z-b.z)*step},s.players,s.structures);
      b.x=pos.x;b.z=pos.z;b.y=height(b);
    }
    else b.state='idle';
    if(s.time>=b._lastHit+6 && b.state==='idle') b.hp=b.maxHp;
    return;
  }
  b.state='engaged';b.yaw=Math.atan2(target.x-b.x,b.z-target.z);
  if(!inReach) {
    const d=distance(b,target)||1;
    const next=world.moveCapsule(b.x,b.z,(target.x-b.x)/d*dt*2.6,(target.z-b.z)/d*dt*2.6,.45);
    const pos=moveCampBody(b,next,s.players,s.structures);
    b.x=pos.x;b.z=pos.z;b.y=height(b);
  } else if(ready(s.time,b._nextAttack)) {
    if(prowler){attackProwler(s,b,target);return;}
    const frog=b.type==='small',draw=.625;
    if(frog && !b.windup) {
      b.windup='spit';
      b.windupEnd=s.time+draw;
      b._windupTarget=target.id;
      return;
    }
    if(frog) {
      if(!ready(s.time,b.windupEnd))return;
      delete b.windup;
      delete b.windupEnd;
      delete b._windupTarget;
      s.emit('camp-bolt',{entity:b.id,x:b.x,z:b.z},{frogRelease:true});
    } else eventAt(s,'camp-bolt',b,{to:target.id,toX:target.x,toZ:target.z});
    s.damage(target,NEUTRAL_PROFILES[b.type].damage,b);
    b._nextAttack=s.time+1.7-(frog?draw:0);
  }
}

const gateArrivalOffsets=[[0,2.6],[-2.2,2.1],[2.2,2.1],[0,-2.6],[-2.6,0],[2.6,0]];
const deathOffsets=[[0,0]];
for(let r=.5;r<=3;r+=.5)for(let i=0;i<12;i++)deathOffsets.push([Math.cos(i*Math.PI/6)*r,Math.sin(i*Math.PI/6)*r]);
let narrowDeathOffsets;
function openGround(s,from,p,forRevival=false) {
  const facing=from.side==='bottom'?-1:1;
  function find(offsets){
    for(const [dx,dz] of offsets){
      const x=from.x+dx,z=from.z+dz*facing;
      if(!world.canStand(x,z,.36,s.structures,p.team))continue;
      // A revival must be able to take its very first movement step. A point
      // inside the opponent's fountain cannot leave by crossing its own radius.
      if(distance({x,z},world.FOUNTAINS[1-p.team])<world.ENEMY_FOUNTAIN_RADIUS)continue;
      if(!forRevival && s.players.some(t=>p!==t && living(t) && Math.hypot(t.x-x,t.z-z)<.8))continue;
      return {x,z,y:world.heightAt(x,z)};
    }
    return null;
  }
  const point=find(forRevival?deathOffsets:gateArrivalOffsets);
  if(point||!forRevival)return point;
  // No point within the search disk can escape these forbidden volumes.
  if(distance(from,world.FOUNTAINS[1-p.team])<world.ENEMY_FOUNTAIN_RADIUS-3 ||
    Math.abs(from.x)>world.LIMIT+3 || Math.abs(from.z)>world.LIMIT+3)return null;
  // Some registered gate rims have a walkable strip between the original
  // twelve rays. Search from near to far with at most 12 cm between probes.
  if(!narrowDeathOffsets){
    narrowDeathOffsets=[];
    for(let ring=1;ring<=30;ring++){
      const r=ring/10,count=Math.ceil(2*Math.PI*r/.12);
      for(let i=0;i<count;i++){
        const a=i*2*Math.PI/count;
        narrowDeathOffsets.push([r*Math.cos(a),r*Math.sin(a)]);
      }
    }
  }
  return find(narrowDeathOffsets);
}

export function onFieldDeath(s,p) {
  const t=s.time;
  p.fieldChannel=null;p.gateReceipt=null;p.lotus=false;p.hasteUntil=0;p.regenUntil=0;
  const carryingHorn=p.hornUntil>t;
  const hornGround=carryingHorn?openGround(s,p,p,true):null;
  if(hornGround)drop(s,'horn',hornGround,p.hornUntil,{carriedExpiry:p.hornUntil});
  p.hornUntil=0;
  if(!(p.aegisUntil>t))return;
  p.aegisUntil=0;
  if(p.connected===false || s.phase==='ended')return;
  const pos=carryingHorn?hornGround:openGround(s,p,p,true);
  if(!pos)return;
  p.reviveAt=t+3;p.reforming=true;delete p._lostPrimary;
  s._field.revivals.set(p.id,{...pos,at:p.reviveAt});
  drop(s,'reform',pos,p.reviveAt,{bearer:p.id,team:p.team});
  tell(s,'aegis_spent',{actor:p.id,x:pos.x,z:pos.z});
}

function tickRevive(s,p) {
  const mark=s._field.revivals.get(p.id);
  if(!mark || !ready(s.time,mark.at))return;
  s._field.revivals.delete(p.id);p.reviveAt=0;p.reforming=false;
  if(s.phase==='ended' || living(p) || p.connected===false)return;
  const primary=assaultMatch(s.options)?p.primary:null;
  Object.assign(p,{x:mark.x,z:mark.z,y:mark.y,hp:50,primary,sidearm:{id:'pistol',mag:15,reserve:60,groundTime:20},
    slot:primary?'primary':'sidearm',weapon:primary?.id??'pistol',utility:[],damageFrom:{},scoped:false,reloadUntil:0,drawUntil:0,respawnAt:0,protectionUntil:0,rearmUntil:s.time+2,vx:0,vz:0,vy:0,lift:0,grounded:true});
  tell(s,'aegis_revived',{actor:p.id,x:p.x,z:p.z});
}

function runeInfo(time) {
  const i=Math.max(0,Math.round((time-360)/120));
  return time<360?{effect:'water',side:'both'}:{effect:['haste','regeneration','illusion'][i%3],side:i%2?'bottom':'top'};
}

function scheduleRunes(s) {
  const f=s._field;
  if(ready(s.time,f.nextRune)) {
    const at=Math.floor((s.time+EPS)/120)*120;
    const {effect,side}=runeInfo(at);
    for(const site of s.field) if(site.type==='rune') {
      site.effect=effect;site.charge=side==='both'||side===site.side?1:0;
      delete site.preview;delete site.previewAt;
    }
    f.nextRune=at+120;f.previewAt=f.nextRune-15;
    tell(s,'rune_spawn',{effect,side});
  }
  if(ready(s.time,f.previewAt)) {
    const {effect,side}=runeInfo(f.nextRune);
    for(const site of s.field) if(site.type==='rune' && (side==='both'||side===site.side)) {
      site.preview=effect;site.previewAt=f.nextRune;
    }
    tell(s,'rune_preview',{effect,side,at:f.nextRune});
    f.previewAt=Infinity;
  }
}

function touchRune(s,site,p) {
  if(site.type==='bounty') {
    const sidearm=grantAmmo(p.sidearm),primary=grantAmmo(p.primary);
    if(!sidearm && !primary)return;
  } else {
    if(site.effect==='water')clampHP(p,20);
    else if(site.effect==='haste')p.hasteUntil=s.time+8;
    else if(site.effect==='regeneration') {p.regenUntil=s.time+6;p._regenNext=s.time+1;}
    else {
      s.field.push({kind:'decoy',type:'illusion',id:'decoy-'+(++s._field.serial),team:p.team,x:p.x,z:p.z,y:p.y,
        yaw:p.yaw,hp:1,maxHp:1,expires:s.time+4});
    }
  }
  site.charge=0;
  eventAt(s,'rune_taken',site,{actor:p.id,effect:site.effect||'supply'});
}

function collectArea(s,site,nearby,dt) {
  const lotus=site.type==='lotus', needed=lotus?2:3;
  const collector=nearby.find(p=>activeSeat(p) && !(p.rearmUntil>s.time) && (!lotus || !p.lotus));
  if(!collector || nearby.some(p=>p.team!==collector.team) || (site.progress>0 && site._capturingTeam!==collector.team)) {
    site.progress=Math.max(0,site.progress-dt);
    return;
  }
  site._capturingTeam=collector.team;
  site.progress+=dt;
  if(site.progress+EPS<needed)return;
  site.progress=0;site.charge--;
  if(lotus) { collector.lotus=true;eventAt(s,'lotus_gathered',site,{actor:collector.id});return; }
  const lanes={};
  for(const [name,line] of Object.entries(world.LANES)) {
    let segment=null;
    for(const c of s.creeps) if(c.team!==collector.team && c.lane===name && living(c)) {
      let nearest=0;
      for(let i=1;i<line.length;i++) if(distance(line[i],c)<distance(line[nearest],c))nearest=i;
      if(segment===null || (c.team===0?nearest>segment:nearest<segment))segment=nearest;
    }
    lanes[name]=segment;
  }
  s._field.snapshots??=[null,null];
  s._field.snapshots[collector.team]={at:s.time,ends:s.time+8,lanes};
  tell(s,'shrine_snapshot',{team:collector.team,at:s.time,ends:s.time+8,lanes});
}

function deactivateWatcher(s,site) {
  site.owner=-1;site.darkUntil=s.time+30;site.activeUntil=0;site.signalUntil=0;
  eventAt(s,'watcher_dark',site);
}

function tickSite(s,site,dt) {
  if(site.type==='camp') {
    if(ready(s.time,site.nextAt))spawnCamp(s,site);
    return;
  }
  if(site.type==='watcher' && site.owner>=0) {
    if(ready(s.time,site.activeUntil)) {deactivateWatcher(s,site);return;}
    if(ready(s.time,site._scanAt)) {
      site._scanAt=s.time+3;
      if(s.players.some(p=>living(p) && p.team!==site.owner && distance(site,p)<=16 && sees(s,site,p,2,p.crouched?1.06:1.62))) {
        site.signalUntil=s.time+2;
        tell(s,'watcher_signal',{team:site.owner,site:site.id,x:site.x,z:site.z,ends:site.signalUntil});
      }
    }
    return;
  }
  const freq={lotus:180,bounty:180,shrine:420}[site.type];
  if(freq && ready(s.time,site.nextAt)) {
    const periods=Math.floor((s.time+EPS-site.nextAt)/freq)+1;
    site.charge=Math.min(site.type==='lotus'?2:1,site.charge+periods);
    site.nextAt+=periods*freq;
  }
  if(!site.charge)return;
  const nearby=s.players.filter(p=>living(p) && distance(site,p)<=(site.type==='rune'||site.type==='bounty'?1.3:2.1));
  if(site.type==='lotus' || site.type==='shrine')collectArea(s,site,nearby,dt);
  else for(const p of nearby)if(site.charge && activeSeat(p) && !(p.rearmUntil>s.time))touchRune(s,site,p);
}

function finishInteraction(s,p,ctx) {
  const site=ctx.site;
  switch(ctx.action) {
    case 'gate':
    case 'recall': {
      const gate=ctx.action==='gate';
      const dest=gate?getSite(s,'gate',site.side==='top'?'bottom':'top'):world.FOUNTAINS[p.team];
      const pos=openGround(s,dest,p);
      if(!pos) {
        // A held interact can begin a fresh channel before the next snapshot.
        if(gate)p.gateReceipt={status:'blocked',at:s.time};
        tell(s,'travel_blocked',{actor:p.id,...(gate?{travel:'gate'}:{})});return;
      }
      Object.assign(p,pos,{vx:0,vz:0,vy:0,lift:0});
      if(gate) {
        p.gateUntil=s.time+R.gateCooldown;
        p.gateReceipt=null;
      }
      else p.recallUntil=s.time+90;
      tell(s,'travel_arrived',{actor:p.id,x:p.x,z:p.z,travel:ctx.action});
      return;
    }
    case 'horn':
      p.hornUntil=0;s.hornWaves[p.team]={top:true,mid:true,bottom:true};
      tell(s,'horn_used',{actor:p.id,team:p.team});return;
    case 'lotus':
      clampHP(p,30);p.lotus=false;tell(s,'lotus_used',{actor:p.id});return;
    case 'watcher':
      if(site.owner>=0)deactivateWatcher(s,site);
      else {
        site.owner=p.team;site.activeUntil=s.time+45;site._scanAt=s.time+3;
        earnMatchXp(s,p,'watcher',site.id);
        eventAt(s,'watcher_claimed',site,{team:p.team});
      }
      return;
    case 'take':
      if(site._salvage){
        // fieldAction revalidated place, remaining life and free belt slot this tick.
        p.utility.push(site.type);
        if(site.type==='armor')p._armorRemaining=site._remaining;
        if(p.lastRefund?.before)p.lastRefund={closed:'Refund unavailable after exchanging equipment'};
        site.charge=0;site.taken=true;
        tell(s,'gear_claimed',{actor:p.id,item:site.type});
        return;
      }
      if(site.type==='dressing') {
        const amount=Math.min(CAMP_DRESSING_HP,p.maxHp-p.hp);
        if(site.taken || amount<=0)return;
        site.taken=true;
        p.hp+=amount;
        p._campDressing={at:s.time,amount};
        return;
      }
      if(site.type==='ammo') {
        if(!grantAmmo(ammoRecipient(p,WEAPONS),site.magazinesPerClaim))return;
        // Consume this Interact press, just as collecting equipment does.
        p._equipmentHold=site.id;
        site.charge--;site.taken=site.charge<=0;
      } else {
        site.taken=true;
        if(site.type==='aegis')p.aegisUntil=s.time+120;
        else p.hornUntil=site.carriedExpiry??s.time+60;
      }
      tell(s,site.type+'_claimed',{actor:p.id,item:site.type,team:p.team,...(site._laneAmmo?{_laneAmmo:true}:{})});
  }
}

function tickInteraction(s,p) {
  const c=p.fieldChannel;
  if(!p.input?.interact)delete p._heldCampPickup;
  const moving=p.input?.mx || p.input?.mz || p.input?.jump || Math.hypot(p.vx||0,p.vz||0)>.12;
  const ctx=activeSeat(p) && !(p.rearmUntil>s.time) && !p.siegeChannel && !p.toolChannel && !moving && !p.input?.fire && fieldAction(s,p,WEAPONS,p.input?.interact);
  if(!ctx || (ctx.action==='take' && p._heldCampPickup && p._heldCampPickup!==ctx.id) || (c && ((p.lastDamaged??-Infinity)>=c.start ||
    Math.hypot(p.x-c.x,p.z-c.z)>.15 || (p.lastFired??-Infinity)>=c.start))) {
    p.fieldChannel=null;return;
  }
  if(!c || c.id!==ctx.id || c.action!==ctx.action || c.label!==ctx.label) {
    if(s.time<=p.lastDamaged || s.time<=p.lastFired){p.fieldChannel=null;return;}
    if(ctx.action==='take' && (ctx.site.type==='dressing'||ctx.site._pairedDressing))p._heldCampPickup=ctx.id;
    p.fieldChannel={id:ctx.id,action:ctx.action,label:ctx.label,start:s.time,end:s.time+ctx.duration,x:p.x,z:p.z};
    if(ctx.action==='gate') {
      const dest=getSite(s,'gate',ctx.site.side==='top'?'bottom':'top');
      eventAt(s,'gate_flare',dest,{duration:ctx.duration});
    } else if(ctx.action==='horn')tell(s,'horn_windup',{actor:p.id,x:p.x,z:p.z,duration:2});
    return;
  }
  if(ready(s.time,c.end)) {p.fieldChannel=null;finishInteraction(s,p,ctx);}
}

export function tickField(s,dt) {
  if(s.phase==='ended') {
    for(const p of s.players) {p.reviveAt=0;p.reforming=false;p.fieldChannel=null;}
    s._field.revivals.clear();
    s.field=s.field.filter(e=>e.type!=='reform');
    for(const gate of s.field)if(gate.type==='gate')gate.flareUntil=0;
    return;
  }
  if(s.time<0) return;
  if(s._field.snapshots)for(const team of [0,1])
    if(s._field.snapshots[team]?.ends<=s.time)s._field.snapshots[team]=null;
  scheduleRunes(s);
  if(ready(s.time,s._field.roshanAt))spawnBoss(s,'roshan');
  if(ready(s.time,s._field.tormentorAt-15) && !s._field.primed) {
    const site=getSite(s,'chasm',s._field.tormentorSide);
    if(site)site.previewAt=s._field.tormentorAt;
    s._field.primed=true;tell(s,'chasm_priming',{side:s._field.tormentorSide,at:s._field.tormentorAt});
  }
  if(ready(s.time,s._field.tormentorAt))spawnBoss(s,'tormentor');
  for(const p of s.players)tickRevive(s,p);
  for(const obj of s.field) {
    if(obj.kind==='site')tickSite(s,obj,dt);
    else if(obj._crest)tickCrest(s,obj);
    else if(living(obj) && obj.kind==='boss') {
      if(obj.type==='roshan')tickRoshan(s,obj,dt);
      else tickTormentor(s,obj);
    } else if(living(obj) && obj.kind==='neutral')tickNeutral(s,obj,dt);
    else if(living(obj) && obj.kind==='decoy') {
      obj.x+=Math.sin(obj.yaw)*dt*4.8;obj.z-=Math.cos(obj.yaw)*dt*4.8;obj.y=height(obj);
    }
  }
  // Damage above interrupts field channels before completions. Siege ticks after field so a Horn
  // completing exactly at a wave boundary marks that wave. Seat order breaks identical claims.
  for(const p of s.players) {
    if(p.regenUntil && s.time<=p.regenUntil+EPS && p._regenNext && ready(s.time,p._regenNext) && living(p)) {
      clampHP(p,5);p._regenNext+=1;
    }
    tickInteraction(s,p);
  }
  for(const site of s.field) if(site.type==='gate') {
    site.flareUntil=0;
    for(const p of s.players) if(p.fieldChannel?.action==='gate' && p.fieldChannel.id!==site.id)
      site.flareUntil=Math.max(site.flareUntil,p.fieldChannel.end);
  }
  s.field=s.field.filter(e=>e.hp!==0 && !e.taken && !(e.expires!==undefined && ready(s.time,e.expires)));
}
