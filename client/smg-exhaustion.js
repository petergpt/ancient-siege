function hasSmgDrawn(p){
  return p?.hp>0 && p.connected!==false && p.slot==='primary' &&
    p.weapon==='smg' && p.primary?.id==='smg';
}

export function isDrySmg(p){
  return hasSmgDrawn(p) && p.primary.mag===0 && p.primary.reserve===0 && p.reloadUntil===0;
}

// Only the owner's confirmed last round makes the sound. A dry gun can also
// enter view on a draw or reconnect; those states still get the text readout.
export function createSmgExhaustionTracker(){
  let last=null;
  return function sample(state,ownerId){
    if(!state || !ownerId || state.observerId!==ownerId || !state.matchId ||
       state.phase!=='live' || state.paused || state.result ||
       !Number.isInteger(state.tick) || !Number.isFinite(state.time)){
      last=null;
      return false;
    }
    const sameSeat=last && last.state.matchId===state.matchId && last.ownerId===ownerId;
    if(sameSeat && (state===last.state || state.tick<last.state.tick || state.time<last.state.time))return false;
    const before=last;
    const p=state.players.find(row=>row.id===ownerId);
    last={state,ownerId,player:p};
    if(!sameSeat || state.tick===before.state.tick || !isDrySmg(p) || p.drawUntil>state.time ||
       !hasSmgDrawn(before.player) ||
       before.player.deaths!==p.deaths || !Number.isInteger(before.player.primary.mag) ||
       before.player.primary.mag<=0 || !Number.isFinite(p.lastFired) ||
       before.player.primary.reserve!==0 || state.time-before.state.time>.48)return false;
    const rounds=state.events?.filter(e=>e.type==='shot' && e.actor===ownerId && e.weapon==='smg' &&
      e.tick>before.state.tick && e.tick<=state.tick);
    return rounds?.length===before.player.primary.mag && rounds.some(e=>e.t===p.lastFired);
  };
}
