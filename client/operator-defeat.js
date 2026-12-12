// Only the local participant's adjacent, positioned live→dead transition may
// identify an old rig. An elimination feed row by itself has no placement.
import {liveOwner} from './creep-defeat.js';

const FRESH=100, TICKS=4;
export const positionedOperator=p=>p?.kind==='player'&&[p.x,p.y,p.z].every(Number.isFinite);
export function operatorFrame(state,scope,now){
  const owner=liveOwner(state,scope);
  if(!owner||owner.weapon==='marksman'&&owner.scoped||now<scope.receivedAt||now-scope.receivedAt>FRESH)return null;
  return {match:state.matchId,epoch:scope.epoch,owner:owner.id,life:owner.deaths,team:owner.team,
    tick:state.tick,time:state.time,received:scope.receivedAt,now};
}
export function consecutiveOperatorView(a,b){
  return !!a&&!!b&&a.match===b.match&&a.epoch===b.epoch&&a.owner===b.owner&&a.life===b.life&&a.team===b.team&&
    b.tick>=a.tick&&b.tick-a.tick<=TICKS&&b.time>=a.time&&b.time-a.time<=(TICKS+.01)/64&&
    b.received>=a.received&&b.now>=a.now&&b.now-a.now<=FRESH;
}
export function scopedLoss(witness,row,prior,frame,events){
  const live=witness.row;
  if(!consecutiveOperatorView(prior,frame)||prior.now>frame.received||prior.tick>=frame.tick||
    frame.now-prior.received>FRESH||!positionedOperator(row)||!positionedOperator(live)||
    row.id!==live.id||row.team!==1-frame.team||live.team!==row.team||row.role!==live.role||
    live.hp<=0||!Number.isFinite(live.hp)||row.hp!==0||!Number.isSafeInteger(live.deaths)||row.deaths!==live.deaths+1||
    row.reviveAt>frame.time||Math.hypot(row.x-live.x,row.y-live.y,row.z-live.z)>.4)return false;
  return events?.some(e=>e.type==='elimination'&&e.target===row.id&&Number.isSafeInteger(e.id)&&
    Number.isSafeInteger(e.tick)&&e.tick>prior.tick&&e.tick<=frame.tick&&e.t>prior.time&&e.t<=frame.time)??false;
}
export function stillDead(effect,row,frame){
 return positionedOperator(row)&&row.hp===0&&row.deaths===effect.life&&row.team===1-frame.team&&row.role===effect.row.role&&
   !(row.reviveAt>frame.time)&&Math.hypot(row.x-effect.row.x,row.y-effect.row.y,row.z-effect.row.z)<=.4;
}
