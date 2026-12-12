import {NEUTRAL_PROFILES,operatorRadius} from './neutrals.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

export function northernProwler(game,body) {
  return body.type==='medium' && body.siteId==='site-camp-medium-3-top' &&
    (game.options?.variant==='lane-camp' || game.options?.variant==='loadout') &&
    ['practice','private','unranked'].includes(game.options.mode);
}

function strike(game,body,target) {
  if(target && game.damage(target,NEUTRAL_PROFILES.medium.damage,body)>0)
    game.emit('camp-bolt',{entity:body.id,x:body.x,z:body.z},{frogRelease:true});
  body._nextAttack=game.time+1.7;
}

// Each northern prowler plants its feet for the first second of its own swing.
// The reach and opponent belong to that first step even if the pack changes aggro.
export function attackProwler(game,body,target) {
  if(body._openingSpent){strike(game,body,target);return;}
  if(target.protectionUntil>game.time)return;
  body._openingStrike={kind:target.kind,id:target.id,life:target.deaths,bot:target.bot,
    reach:Math.min(5,distance(body,target)+operatorRadius),end:game.time+1};
}

export function continueProwlerOpening(game,body,home,pull,sees) {
  const opening=body._openingStrike;
  const pinned=opening.kind==='player'?game.players.find(p=>p.id===opening.id && p.connected!==false &&
    p.deaths===opening.life && p.bot===opening.bot && !(p.protectionUntil>game.time)):
    (pull && body._pullTarget.id===opening.id?body._pullTarget:null);
  if(!pinned || pinned.hp<=0 || distance(pinned,home)>15 || distance(body,home)>15 ||
    distance(body,pinned)>5 || !sees(game,body,pinned,1,1)){
    delete body._openingStrike;
    return false;
  }
  body.yaw=Math.atan2(pinned.x-body.x,body.z-pinned.z);
  if(game.time+1e-7>=opening.end){
    delete body._openingStrike;
    body._openingSpent=true;
    strike(game,body,distance(body,pinned)<=opening.reach?pinned:null);
  }
  return true;
}
