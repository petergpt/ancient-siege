// The server may already send an ally's perspective while the victim holds the
// last lawful submission. Following that ally is a choice scoped to this death.
const inspectArrows = [
  {code:'ArrowLeft', label:'←', dx:-88, dy:0}, {code:'ArrowRight', label:'→', dx:88, dy:0},
  {code:'ArrowUp', label:'↑', dx:0, dy:-88}, {code:'ArrowDown', label:'↓', dx:0, dy:88}
];

export function unboundInspectArrows(bindings) {
  const assigned = Object.values(bindings).flat();
  return inspectArrows.filter(arrow => !assigned.includes(arrow.code));
}

export function createDeathPresentation(){
  let loss=null;
  function clear(){loss=null;}
  function same(state,owner,epoch){
    return loss && loss.ownerId===owner.id && loss.matchId===state.matchId &&
      loss.epoch===epoch && loss.deaths===owner.deaths;
  }
  function receive(previous,state,owner,epoch,now,reducedMotion,canCapture,capture){
    if(owner.hp>0||state.phase!=='live'||state.result){clear();return;}
    const prior=previous?.players.find(p=>p.id===owner.id);
    const continuous=prior && previous.matchId===state.matchId && previous.tick<=state.tick;
    if(continuous&&same(state,owner,epoch)&&prior.hp<=0){
      if(reducedMotion)loss.reducedMotion=true;
      return;
    }
    const held=continuous && previous.observerId===owner.id && prior.hp>0 &&
      owner.deaths===prior.deaths+1 && !state.paused && canCapture &&
      capture(owner.id,{matchId:state.matchId,epoch,deaths:prior.deaths});
    loss={ownerId:owner.id,matchId:state.matchId,epoch,deaths:owner.deaths,started:now,
      observedLoss:!!(continuous&&prior.hp>0&&previous.observerId===owner.id),held:!!held,reducedMotion:!!reducedMotion,spectating:false,lookX:0,lookY:0};
  }
  function sample(state,owner,epoch,now){
    if(owner.hp>0||state.phase!=='live'||state.result){clear();return null;}
    if(!same(state,owner,epoch)||now<loss.started)clear();
    if(loss?.spectating)return null;
    return {ownerId:owner.id,matchId:state.matchId,epoch,
      elapsedSeconds:loss?(now-loss.started)/1000:0,lookX:loss?.lookX??0,lookY:loss?.lookY??0,
      observedLoss:!!loss?.observedLoss,reducedMotion:loss?.reducedMotion??true,neutralOnly:!loss?.held||!!state.paused};
  }
  function spectate(state,owner,epoch){
    if(!same(state,owner,epoch)||owner.hp>0||state.paused||state.result||state.phase!=='live')return false;
    loss.spectating=true;loss.held=false;
    return true;
  }
  function look(dx,dy,now){
    if(!loss?.held||loss.spectating||loss.reducedMotion||!Number.isFinite(now)||now<loss.started)return;
    if(!Number.isFinite(dx)||!Number.isFinite(dy))return;
    loss.lookX=Math.max(-1,Math.min(1,loss.lookX+dx/220));
    loss.lookY=Math.max(-1,Math.min(1,loss.lookY+dy/220));
  }
  return {receive,sample,spectate,look,clear};
}

// Use match time so pause, a delayed packet and Aegis all agree with the
// countdown. Unknown initial timing gets no speculative progress.
export function returnProgress(time,end,at){
  if(![time,end,at].every(Number.isFinite)||end<=at)return 0;
  return Math.max(0,Math.min(100,100*(time-at)/(end-at)));
}
