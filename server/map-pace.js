// Solo planning changes wall-clock cadence only. Keep the ordinary fixed
// simulation step, so orders, capture windows and replays share one clock.
export function setMapPace(room,slot,wanted){
  const slow=wanted===true&&room.mode==='practice'&&room.variant==='ancient-assault'&&
    slot.delta&&!room.paused&&!room.finished&&room.game.phase==='live'
  if(slow!==slot.planning){slot.planning=slow;slot.planBeat=0}
}
export function waitForMapBeat(slot){
  if(!slot.planning)return false
  slot.planBeat=(slot.planBeat+1)%4
  return slot.planBeat!==0
}
