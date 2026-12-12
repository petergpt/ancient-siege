import {WEAPONS} from '../game/combat.js';

// poseServiceHands starts withdrawing the magazine at .226 and seats it at .773.
// The final handling sound requires the owner's actual magazine/reserve transfer.
const magazineContacts=[['withdraw',.226],['seat',.773]];

export function createRifleReloadTracker(){
  let previous=null, following=false;
  return function sample(state,ownerId){
    if(previous && state===previous.state && ownerId===previous.player.id)return null;
    const p=state && state.observerId===ownerId && state.players.find(row=>row.id===ownerId);
    if(!p || !state.matchId || state.phase!=='live' || state.paused || p.hp<=0 ||
       p.connected===false || p.weapon!=='rifle' || p.slot!=='primary' || p.primary?.id!=='rifle' ||
       !Number.isInteger(p.primary.mag) || !Number.isInteger(p.primary.reserve) ||
       p.toolChannel || p.fieldChannel || p.siegeChannel){
      previous=null;following=false;
      return null;
    }
    const last=previous;
    const sameSeat=last && last.state.matchId===state.matchId && last.player.id===p.id;
    // A backward correction can include the same reload start a second time.
    if(sameSeat && (state.tick<last.state.tick || state.time<last.state.time)){
      following=false;
      return null;
    }
    previous={state,player:p};
    if(!sameSeat || last.player.deaths!==p.deaths || state.time-last.state.time>.48){
      following=false;
      return null;
    }
    const end=p.reloadUntil, priorEnd=last.player.reloadUntil;
    const rifle=WEAPONS.rifle;
    if(end>state.time){
      const start=end-rifle.reload;
      if(end!==priorEnd)following=priorEnd===0 && last.state.time<=start;
      if(!following)return null;
      for(const [phase,fraction] of magazineContacts){
        const mark=start+fraction*rifle.reload;
        if(last.state.time<mark && mark<=state.time)return phase;
      }
      return null;
    }
    const completed=following && end===0 && priorEnd>0 && state.time>=priorEnd;
    following=false;
    if(!completed || p.drawUntil>state.time || p.lastFired>=priorEnd)return null;
    const gun=last.player.primary, rounds=Math.min(rifle.mag-gun.mag,gun.reserve);
    return rounds>0 && p.primary.mag===gun.mag+rounds && p.primary.reserve===gun.reserve-rounds
      ? 'ready' : null;
  };
}
