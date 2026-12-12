// A nonterminal hit can move only the same living body that the owner actually
// saw in the preceding submission. A dropped sample consumes the hit forever.
import {liveOwner} from './creep-defeat.js';

export const WAVE_FLINCH_SECONDS=.120;
const SOURCE_MS=100, START_TICKS=4;
const eligible=row=>row?.kind==='creep'&&row.hp>0&&(row.type==='melee'||row.type==='ranged');

export function createWaveFlinchTracker(){
  const active=new Map();
  let session=null,lastHit=0;

  function reset(){session=null;lastHit=0;active.clear();}
  function update(state,scope,now,previous,visible){
    const own=liveOwner(state,scope);
    if(!own||!Number.isFinite(now)||now<scope.receivedAt||now-scope.receivedAt>SOURCE_MS){
      reset();return;
    }
    const changed=!session||session.epoch!==scope.epoch||session.match!==state.matchId||
      session.owner!==own.id||session.deaths!==own.deaths||session.team!==own.team;
    const backwards=!changed&&(state.tick<session.tick||state.time<session.time||scope.receivedAt<session.arrival);
    const same=!changed&&!backwards;
    if(!same)active.clear();
    if(changed)lastHit=0;
    const poll=!same||session.tick!==state.tick||session.arrival!==scope.receivedAt;
    let hits;
    if(poll){
      const floor=lastHit;
      for(const e of state.events??[]){
        if(e.type!=='hit'||e.actor!==own.id||!Number.isSafeInteger(e.id)||e.id<=floor)continue;
        lastHit=Math.max(lastHit,e.id);
        (hits??=[]).push(e);
      }
    }
    session={match:state.matchId,epoch:scope.epoch,owner:own.id,team:own.team,deaths:own.deaths,
      tick:state.tick,time:state.time,arrival:scope.receivedAt};
    if(!active.size&&!hits)return;
    const continuity=same&&previous&&Array.isArray(visible)&&previous.scope.epoch===scope.epoch&&previous.scope.ownerId===own.id&&
      previous.state.matchId===state.matchId&&previous.team===own.team&&previous.deaths===own.deaths&&
      previous.at>=previous.scope.receivedAt&&previous.at<=now&&now-previous.scope.receivedAt<=SOURCE_MS&&
      previous.state.tick<=state.tick&&state.tick-previous.state.tick<=START_TICKS&&
      previous.state.time<=state.time&&state.time-previous.state.time<=START_TICKS/64;
    const drawn=new Map(continuity?visible.map(w=>[w.id,w.unit]):[]);
    const present=new Map();
    for(const row of state.creeps){
      if(eligible(row)&&row.team===1-own.team&&drawn.get(row.id)===row.type)present.set(row.id,row.type);
    }
    for(const [id,contact] of active){
      const elapsed=Math.max((now-contact.born)/1000,state.time-contact.time);
      if(present.get(id)!==contact.unit||elapsed<0||elapsed>=WAVE_FLINCH_SECONDS)active.delete(id);
      else contact.elapsed=elapsed;
    }
    for(const e of hits??[]){
      if(!continuity||e.neutralDefeat||!(e.amount>0)||!present.has(e.target)||
         !Number.isSafeInteger(e.tick)||e.tick<=previous.state.tick||e.tick>state.tick||
         !Number.isFinite(e.t)||e.t<=previous.state.time||e.t>state.time||
         previous.at>scope.receivedAt)continue;
      const elapsed=state.time-e.t+(now-scope.receivedAt)/1000;
      if(elapsed<0||elapsed>=WAVE_FLINCH_SECONDS)continue;
      active.set(e.target,{unit:present.get(e.target),time:e.t,born:now-elapsed*1000,elapsed});
    }
  }

  // A rejected current camera ray cancels permanently, including when a
  // later frame exposes the body again within the same 120 ms.
  function pose(row,visibleNow){
    const contact=active.get(row.id);
    if(!contact)return null;
    if(!eligible(row)||row.team!==1-session.team||row.type!==contact.unit||!visibleNow()){
      active.delete(row.id);return null;
    }
    return {unit:row.type,elapsedSeconds:contact.elapsed,durationSeconds:WAVE_FLINCH_SECONDS};
  }
  return {update,pose,reset,has:id=>active.has(id)};
}
