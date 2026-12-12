// A hearing caption follows a draw only while the same participant can still hear
// it from the submitted camera. The private source stays out of the DOM event.
import {heightAt} from '../game/map.js';
import {sightClear} from '../game/combat.js';

// Only a currently witnessed return draw addressed to this ear carries the flag.
export const COUNTER_DRAW_RANGE=40;
export const casterDrawRange=c=>c.counterDraw===true?COUNTER_DRAW_RANGE:16;

export function captionDirection(dx,dz,yaw){
  if(Math.hypot(dx,dz)<2)return '';
  const forward=dx*Math.sin(yaw)-dz*Math.cos(yaw);
  const right=dx*Math.cos(yaw)+dz*Math.sin(yaw);
  if(Math.abs(forward)>Math.abs(right))return forward>0?'ahead':'behind';
  return right>0?'right':'left';
}

export function createCasterCaption(){
  let current=null,receivedAt=null,lastTick=-1;
  const heard=new Map();

  function reset(){
    current=null;
    receivedAt=null;
    lastTick=-1;
    heard.clear();
  }

  function begin(state,packetAt,continuous,captions=true){
    if(!captions)current=null;
    if(!Number.isFinite(packetAt)){
      if(receivedAt!==null)reset();
      return;
    }
    if(receivedAt===null||!continuous||state.tick<lastTick||packetAt-receivedAt>=500){
      reset();
      // A cold or restored perspective cannot introduce a draw already underway.
      for(const c of state.creeps??[]){
        if(c.type==='ranged'&&c.windupEnd>state.time)heard.set(c.id,c.windupEnd);
      }
    }
    receivedAt=packetAt;
    lastTick=state.tick;
  }

  function hear(c,state,play){
    if(receivedAt===null||heard.get(c.id)===c.windupEnd)return;
    const remaining=(c.windupEnd-state.time)*1000;
    if(!(remaining>0&&Number.isFinite(remaining)))return;
    for(const [id,end] of heard)if(end<=state.time)heard.delete(id);
    heard.set(c.id,c.windupEnd);
    const cue=play();
    const counter=c.counterDraw===true;
    if(cue?.listeningEye && (counter || !current?.counter || receivedAt>=current.until))
      current={id:c.id,end:c.windupEnd,counter,cue,until:receivedAt+Math.min(500,remaining)};
  }

  function audible(row,state,me,eye,yaw){
    if(!row||row.kind!=='creep'||row.type!=='ranged'||row.team===me.team||!(row.hp>0)||
        row.windupEnd!==current.end||(row.counterDraw===true)!==current.counter||
        !Number.isFinite(row.x)||!Number.isFinite(row.z))return false;
    const mouth={x:row.x,y:(row.y??heightAt(row.x,row.z))+1,z:row.z};
    const dx=mouth.x-eye.x,dz=mouth.z-eye.z;
    return Math.hypot(dx,mouth.y-eye.y,dz)<casterDrawRange(row)&&captionDirection(dx,dz,yaw)===current.cue.direction&&
      sightClear(state,eye,mouth);
  }

  function sample(state,visual,me,eye,yaw,now){
    if(!current)return null;
    const real=state.creeps.find(c=>c.id===current.id);
    const drawn=visual===state?real:visual.creeps.find(c=>c.id===current.id);
    current.until=Math.min(current.until,receivedAt+(current.end-state.time)*1000);
    if(now>=current.until||state.phase!=='live'||state.paused||!(me.hp>0)||me.flashUntil>state.time||
        !audible(real,state,me,eye,yaw)||(drawn!==real&&!audible(drawn,visual,me,eye,yaw)))current=null;
    return current;
  }

  return {begin,hear,sample,reset};
}
