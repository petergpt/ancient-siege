// The authority uses the same selection for Interact and the owner's HUD projection.
import {FOUNTAINS, SOCKETS} from './map.js';
import {availableSocketAction, inSocketReach} from './socket-action.js';
import {pickupAvailable,laneAmmoVisible,isSalvageId} from './lane-ammo.js';

export const CAMP_DRESSING_HP = 20;
export const SATCHEL_HOLD_SECONDS = .75;
export const GATE_CHANNEL_SECONDS = 3;
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);

export const RECALL_CHANNEL_SECONDS = 6;
export function recallRestriction(s,p) {
  if (p.recallUntil > s.time) return 'cooldown';
  if (SOCKETS.some(socket => distance(socket,p) <= 15)) return 'ancient';
  if (FOUNTAINS.some(fountain => distance(fountain,p) <= 8)) return 'fountain';
  return null;
}

export function fieldAction(s,p,weapons,considerInteract) {
  const input=p.input || {};
  if(input.recall && !recallRestriction(s,p))
    return {id:'recall',action:'recall',label:'Return to fountain',duration:RECALL_CHANNEL_SECONDS};
  if(input.useItem) {
    if(p.hornUntil>s.time)return {id:'horn',action:'horn',label:'Sound Horn of Battle',duration:2};
    if(p.lotus && p.hp<100)return {id:'lotus',action:'lotus',label:'Apply lotus',duration:2};
  }
  if(considerInteract && !p._equipmentHold)return nearbyFieldAction(s,p,weapons);
}
export function regularSmallCamp(options,tier) {
  return tier==='small' && (options?.variant??'regular')==='regular' &&
    ['practice','private','unranked'].includes(options?.mode);
}
export function campMagazinesPerClaim(options,tier) {
  return regularSmallCamp(options,tier) ? 2 : 1;
}

export function ammoClaimRounds(gun,weapons,magazines=1) {
  const weapon=gun && weapons[gun.id];
  if(!weapon || !Number.isFinite(gun.reserve))return 0;
  return Math.max(0,Math.min(weapon.reserve-gun.reserve,weapon.mag*magazines));
}

// Loose magazines go to one carried firearm, independently of the drawn slot.
export function ammoRecipient(player,weapons) {
  for(const gun of [player.primary,player.sidearm]){
    if(gun && Number.isInteger(gun.reserve) && gun.reserve>=0 && gun.reserve<weapons[gun.id]?.reserve)return gun;
  }
  return null;
}

export function nearbyFieldAction(s,p,weapons) {
  let best=null,near=Infinity;
  for(const site of s.field??[]) {
    const d=distance(site,p);
    if(d>near)continue;
    let action,label,duration;
    if(site.kind==='pickup' && !site.taken && pickupAvailable(site,s.time) && d<=2) {
      if(isSalvageId(site.id) && ((site.type!=='armor' && site.type!=='medpack') ||
          !Array.isArray(p.utility) || p.utility.length>=2 || p.utility.includes(site.type) || !laneAmmoVisible(s,p,site)))continue;
      if((site._laneAmmo || site.type==='dressing') && !laneAmmoVisible(s,p,site))continue;
      if(site.type==='reform'||site.type==='crest')continue;
      if(site.type==='aegis' && p.aegisUntil>s.time)continue;
      if(site.type==='horn' && p.hornUntil>s.time)continue;
      if(site.type==='ammo' && !ammoRecipient(p,weapons))continue;
      if(site.type==='dressing' && p.hp>=p.maxHp)continue;
      action='take';label=site.type==='dressing'?'Apply camp dressing':'Collect '+site.type;duration=.75;
    } else if(site.type==='gate' && d<=2.8 && !(p.gateUntil>s.time)) {
      action='gate';label='Cross Twin Gate';duration=GATE_CHANNEL_SECONDS;
    } else if(site.type==='watcher' && d<=2.5 && site.owner!==p.team && !(site.darkUntil>s.time)) {
      action='watcher';label=site.owner===-1?'Claim Watcher':'Disable Watcher';duration=2;
    } else continue;
    best={id:site.id,action,label,duration,site};near=d;
  }
  return best;
}

function objectiveHasPriority(s,p,weapons) {
  if(p.fieldChannel || p.siegeChannel || p.toolChannel)return true;
  if(p.input?.fire || p.rearmUntil>s.time)return false;
  if((s.sockets??[]).some(b=>!b.channel && inSocketReach(b,p) &&
      availableSocketAction(s,b,p) && p.lastWeaponDraw!==s.time && p.lastOperatorDamage!==s.time))return true;
  if(p.input?.mx || p.input?.mz || p.input?.jump || Math.hypot(p.vx||0,p.vz||0)>.12 ||
      p.lastDamaged>=s.time || p.lastFired>=s.time)return false;
  return !!fieldAction(s,p,weapons,true);
}

export function satchelInteraction(e,p,weapons) {
  const base={id:e.id,kind:'satchel'};
  if(e.team!==p.team)return {...base,status:'enemy'};
  if(e._used?.includes(p.id))return {...base,status:'used'};
  const w=weapons[p.primary?.id];
  if(!w)return {...base,status:'no-primary'};
  const amount=Math.min(w.mag,w.reserve-p.primary.reserve);
  if(amount<=0)return {...base,status:'full'};
  const start=e._visits?.[p.id];
  const hold=e._profile?.hold;
  return Number.isFinite(start)
    ? {...base,status:'holding',amount,start,end:start+(hold??SATCHEL_HOLD_SECONDS)}
    : {...base,status:'ready',amount,...(hold?{hold}:{})};
}

export function selectEquipment(s,p,weapons,visibleEquipment) {
  if(s.phase!=='live'||s.paused||p.hp<=0||p.connected===false)return null;
  let best=null,rank=Infinity,near=Infinity;
  for(const e of s.effects) {
    if(!(e.ends>s.time) || (e.kind!=='drop' && e.kind!=='satchel'))continue;
    if(p._equipmentHold && e.id!==p._equipmentHold)continue;
    const d=distance(e,p);
    let row;
    if(e.kind==='drop') {
      if(d>=1.65 || weapons[e.gun?.id]?.slot!=='primary' || !visibleEquipment(e))continue;
      row={id:e.id,kind:'drop',status:'ready',weapon:e.gun.id,mag:e.gun.mag,reserve:e.gun.reserve,swap:!!p.primary};
    } else {
      if(d>1.6 || (e.team!==p.team && !visibleEquipment(e)))continue;
      row=satchelInteraction(e,p,weapons);
    }
    const priority=row.status==='ready'||row.status==='holding'?0:1;
    if(priority<rank || (priority===rank && (d<near || (d===near && row.id<best.id)))) {
      best=row;rank=priority;near=d;
    }
  }
  return best && (p._equipmentHold || !objectiveHasPriority(s,p,weapons)) ? best : null;
}
