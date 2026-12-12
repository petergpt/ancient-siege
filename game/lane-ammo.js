import {eyeHeight,sightClear} from './combat.js';

export const isLaneAmmoId=id=>typeof id==='string' && id.startsWith('lane-ammo-');
export const isSalvageId=id=>typeof id==='string' && id.startsWith('gear-drop-');
export const isDressingId=id=>typeof id==='string' && id.startsWith('camp-dressing-');
export const privatePickupId=id=>isLaneAmmoId(id)||isSalvageId(id)||isDressingId(id);
export const laneDropEvent=e=>e.type==='field-drop' && isLaneAmmoId(e.entity);

// Only the authority carries the absolute expiry. A received lane case is
// usable while its one charge remains in the current scoped field list.
export function pickupAvailable(row,time){
  if(Number.isFinite(row.expires))return row.expires>time;
  return row.kind==='pickup' && row.charge===1 && (
    (row.type==='ammo' && isLaneAmmoId(row.id)) ||
    ((row.type==='armor'||row.type==='medpack') && isSalvageId(row.id)));
}

export function laneAmmoVisible(s,p,row){
  return p.hp>0 && p.connected!==false && !(p.flashUntil>s.time) && Math.hypot(row.x-p.x,row.z-p.z)<50 &&
    sightClear(s,{x:p.x,y:p.y+eyeHeight(p),z:p.z},{x:row.x,y:row.y+.24,z:row.z});
}
