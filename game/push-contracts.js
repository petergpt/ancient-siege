import {towerFaceVisible} from './tower-window.js';

const openingPushUntil=180;
const openingPushReward=100;
const openingPushModes=new Set(['practice','private','unranked']);

function pushOwner(s,p) {
  return !s.raceFinishes && openingPushModes.has(s.options?.mode) && p.bot===false && p.connected===true;
}

export function openingPushView(s,p) {
  if(!pushOwner(s,p) || s.result || p.hp<=0)return null;
  const push=p._openingPush;
  if(push?.previousOwner || (s.time>=openingPushUntil && push?.completedAt==null))return null;
  return {count:push?.units.length??0,until:openingPushUntil,
    awarded:push?.awarded??0,completedAt:push?.completedAt??null};
}

// Called only for the shooter's own, identified lethal lane receipt. The
// ordinary bounty settles first, so even a partial bonus uses actual headroom.
export function recordOpeningFinish(s,p,target,adjustWallet) {
  if(!pushOwner(s,p) || s.phase!=='live' || s.paused || s.result ||
      s.time<0 || s.time>=openingPushUntil || p.hp<=0 || target.team===p.team)return;
  const push=p._openingPush??={units:[],awarded:0,completedAt:null};
  if(push.completedAt!==null || push.units.includes(target.id))return;
  push.units.push(target.id);
  if(push.units.length===2) {
    push.awarded=creditPush(s,p,'opening',0,openingPushReward,adjustWallet);
    push.completedAt=s.time;
  }
}

const towerPeriod=180;
const towerGoal=25;
const towerReward=50;

function creditPush(s,p,kind,start,amount,adjustWallet) {
  const before=p.credits;
  const delta=adjustWallet(s,p,amount);
  const receipt={kind,start,tick:s.tick,at:s.time,before,delta,balance:p.credits};
  p._pushReceipts=[...(p._pushReceipts??[]),receipt];
  return delta;
}

function towerOffer(s,p,timeLimit) {
  if(!pushOwner(s,p) || s.phase!=='live' || s.result || p.hp<=0 ||
      s.time<openingPushUntil || s.time>=timeLimit)return null;
  const start=Math.floor(s.time/towerPeriod)*towerPeriod;
  const until=Math.min(start+towerPeriod,timeLimit);
  const eligibleAt=Math.max(start,p._pushJoinedAt??start)+3;
  if(eligibleAt>=until)return null;
  return {start,until,eligibleAt};
}

export function towerPushView(s,p,timeLimit) {
  const offer=towerOffer(s,p,timeLimit);
  if(!offer)return null;
  const push=p._towerPush?.start===offer.start?p._towerPush:null;
  if(push?.previousOwner)return null;
  return {...offer,damage:push?.damage??0,awarded:push?.awarded??0,completedAt:push?.completedAt??null};
}

// Evaluate the occupied tower face before a lethal shot removes that geometry.
export function witnessedTowerOffer(s,p,tower,timeLimit) {
  const offer=towerOffer(s,p,timeLimit);
  if(!offer || s.time<offer.eligibleAt || s.paused || p.flashUntil>s.time)return null;
  if(p._towerPush?.start===offer.start && p._towerPush.completedAt!==null)return null;
  const dx=tower.x-p.x,dz=tower.z-p.z;
  if(dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw)<Math.hypot(dx,dz)*.36 || !towerFaceVisible(s,p,tower))return null;
  return offer;
}

export function recordTowerDamage(s,p,offer,dealt,adjustWallet) {
  let push=p._towerPush;
  if(push?.start!==offer.start)push=p._towerPush={start:offer.start,damage:0,awarded:0,completedAt:null};
  push.damage=Math.min(towerGoal,push.damage+dealt);
  if(push.damage===towerGoal) {
    push.awarded=creditPush(s,p,'tower',offer.start,towerReward,adjustWallet);
    push.completedAt=s.time;
  }
}
