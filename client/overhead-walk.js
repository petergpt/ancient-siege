// A mouse order is entirely local. Only ordinary, bounded walking axes go to
// the authority, which still resolves acceleration, collision and interruption.
import {planOverheadWalk} from '../game/local-walk.js';
export {planOverheadWalk};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const valid=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z);

export function createOverheadWalk(){
  let route=[],destination=null,identity=null,progressAt=0,nearest=Infinity,retries=0;
  function cancel(){route=[];destination=identity=null;retries=0;nearest=Infinity;}
  function validLife(state,owner){
    return state?.phase==='live'&&!state.paused&&!state.result&&owner?.hp>0&&owner.connected!==false&&
      owner.id===state.observerId&&!(owner.flashUntil>state.time);
  }
  function order(state,owner,point,start=owner){
    cancel();
    if(!validLife(state,owner))return false;
    route=planOverheadWalk(start,point,state,owner.team);
    if(!route.length)return false;
    destination=route.at(-1);
    identity={match:state.matchId,id:owner.id,team:owner.team,life:owner.deaths};
    progressAt=state.time;
    return true;
  }
  function steer(state,owner,at=owner){
    if(!destination)return null;
    if(!validLife(state,owner)||!valid(at)||identity.match!==state.matchId||identity.id!==owner.id||
        identity.life!==owner.deaths||identity.team!==owner.team||state.time<progressAt){
      cancel();return null;
    }
    let d=distance(at,route[0]);
    while(route.length>1&&d<.32){
      route.shift();d=distance(at,route[0]);nearest=Infinity;
    }
    if(d<.18){cancel();return null;}
    if(d+.055<nearest){nearest=d;progressAt=state.time;}
    if(state.time-progressAt>.55){
      if(++retries>2){cancel();return null;}
      route=planOverheadWalk(at,destination,state,owner.team);
      if(!route.length){cancel();return null;}
      destination=route.at(-1);
      nearest=d=distance(at,route[0]);progressAt=state.time;
      if(!d){cancel();return null;}
    }
    // Slow into corners and brake at the destination. The server carries
    // momentum, so a full-speed sign flip would oscillate around the pin.
    const pace=Math.min(1,d/(route.length===1 ? .78 : .66));
    return {mx:(route[0].x-at.x)*pace/d,mz:(at.z-route[0].z)*pace/d};
  }
  return {order,steer,cancel,get destination(){return destination;},get route(){return route;}};
}
