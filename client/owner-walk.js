import {interruptsRun,movementPace,stepVelocity} from '../game/fountain-run.js';
import {FOUNTAINS,ENEMY_FOUNTAIN_RADIUS,heightAt} from '../game/map.js';
import {moveOperator} from '../game/neutrals.js';

const tickMs=1000/64;
const tickSeconds=tickMs/1000;
const horizonMs=250;
const still={mx:0,mz:0,yaw:0,walk:false,crouch:false};

// Integrate the same semi-implicit 64 Hz jump arc as the authority, then
// interpolate the fractional tick. Takeoff itself requires an accepted jump.
function projectedLift(lift,vy,elapsed){
  if(!Number.isFinite(vy)||elapsed<=0)return lift;
  const ticks=elapsed/tickMs,n=Math.floor(ticks),gravity=12*tickSeconds;
  const full=n*(vy-gravity*(n+1)/2);
  return Math.max(0,lift+(full+(ticks-n)*(vy-gravity*(n+1)))*tickSeconds);
}

export function walkAxes(input){
  return {mx:input.mx,mz:input.mz,yaw:input.yaw,walk:input.walk,crouch:input.crouch,stopRun:interruptsRun(input)};
}

function sameAxes(a,b){
  return a.mx===b.mx && a.mz===b.mz && a.walk===b.walk && a.crouch===b.crouch && !!a.stopRun===!!b.stopRun &&
    ((!a.mx&&!a.mz)||a.yaw===b.yaw);
}

// Planar travel follows the authority capsule. Stance, hit tests and
// the state of the rest of the battlefield still come from the recipient view.
function advance(body,input,dt,state,owner,clock,lift){
  const {mx,mz,yaw}=input;
  const speed=movementPace(body,input,clock);
  const scale=speed/Math.max(1,Math.hypot(mx,mz));
  const vx=(mx*Math.cos(yaw)+mz*Math.sin(yaw))*scale;
  const vz=(mx*Math.sin(yaw)-mz*Math.cos(yaw))*scale;
  const oldVx=body.vx,oldVz=body.vz;
  const step=tickSeconds,fraction=Math.min(1,dt/step);
  stepVelocity(body,vx,vz,speed,step,owner.grounded!==false||lift<=0);
  let nextVx=body.vx,nextVz=body.vz;
  const wantedX=body.x+nextVx*dt,wantedZ=body.z+nextVz*dt;
  const move=(dx,dz)=>moveOperator(body.x,body.z,dx,dz,lift,input.crouch,state.structures,owner.team,state.field);
  let pos=move(nextVx*step,nextVz*step);
  const enemy=FOUNTAINS[1-owner.team];
  if(Math.hypot(pos.x-enemy.x,pos.z-enemy.z)<ENEMY_FOUNTAIN_RADIUS){
    body.vx=body.vz=0;
    return 0;
  }
  if(pos.contactedNeutral){
    nextVx=(pos.x-body.x)/step;
    nextVz=(pos.z-body.z)/step;
  }
  // Preview a fraction of a *permitted* physics tick. A shorter independent
  // capsule test can fit against a wall that rejects the next whole step.
  if(fraction<1)pos=move((pos.x-body.x)*fraction,(pos.z-body.z)*fraction);
  body.vx=oldVx+(nextVx-oldVx)*fraction;
  body.vz=oldVz+(nextVz-oldVz)*fraction;
  // A fully stopped tick has no gait even if an older packet still reports
  // momentum. Moving freely keeps the received gait; a slide caps its speed.
  if(pos.x===body.x && pos.z===body.z)return 0;
  const clipped=Math.abs(pos.x-wantedX)>1e-9 || Math.abs(pos.z-wantedZ)>1e-9;
  const gaitLimit=clipped?Math.hypot(pos.x-body.x,pos.z-body.z)/dt:Infinity;
  body.x=pos.x;body.z=pos.z;
  return gaitLimit;
}

export function createOwnerWalk(){
  let arrivalOrigin,commandOrigin,acceptedAxes,sequenceFloor,receivedTick;
  let tickFirstReceived,clockHeld,clockFloorAt;
  let correction;
  function reset(floor=-1){
    arrivalOrigin=Infinity;commandOrigin=-Infinity;acceptedAxes=still;
    sequenceFloor=floor;receivedTick=null;tickFirstReceived=null;clockHeld=false;clockFloorAt=-Infinity;
    correction=null;
  }
  reset();
  function receive(state,owner,at,accepted){
    const origin=at-state.tick*tickMs;
    if(receivedTick!==null && (state.tick<receivedTick || origin-arrivalOrigin>horizonMs))reset(state.ack);
    const repeated=state.tick===receivedTick;
    // A socket can keep publishing a single simulation tick. Wall time spent
    // there is never travel time, even if fresh input acks continue to arrive.
    if(repeated && at-tickFirstReceived>=2*tickMs)clockHeld=true;
    if(clockHeld){
      arrivalOrigin=origin;commandOrigin=-Infinity;clockFloorAt=at;
    }
    if(!repeated){tickFirstReceived=at;clockHeld=false;}
    arrivalOrigin=Math.min(arrivalOrigin,origin);
    if(accepted && accepted.seq>sequenceFloor){
      acceptedAxes=accepted.axes;
      // The acked command was consumed by this tick, perhaps several ticks
      // earlier. The freshest such lower bound estimates the local input clock.
      if(accepted.sent>=clockFloorAt){
        const bound=accepted.sent-(state.tick-1)*tickMs;
        // A command sent after the old clock placed the *end* of this
        // tick proves the old arrival bound stale, even after a silent stall.
        if(bound-tickMs>arrivalOrigin)arrivalOrigin=origin;
        commandOrigin=Math.max(commandOrigin,bound);
      }
    }
    receivedTick=state.tick;
  }
  function sample(state,owner,at,pending,current){
    if(receivedTick===null || clockHeld || !(owner.hp>0) || state.phase!=='live' || state.paused)
      return {x:owner.x,y:owner.y,z:owner.z,gaitSpeed:0};
    const origin=Number.isFinite(commandOrigin)?Math.min(commandOrigin,arrivalOrigin):arrivalOrigin;
    const start=origin+state.tick*tickMs;
    const end=Math.max(start,Math.min(at,start+horizonMs));
    const body={x:owner.x,z:owner.z,vx:owner.vx??0,vz:owner.vz??0,
      team:owner.team,hasteUntil:owner.hasteUntil,rushUntil:owner.rushUntil,fountainRun:owner.fountainRun};
    const lift=owner.y-heightAt(owner.x,owner.z);
    const reportedSpeed=Math.hypot(body.vx,body.vz);
    let time=start,axes=acceptedAxes,gaitLimit=0;
    function runUntil(until){
      while(until-time>1e-6){
        const ms=Math.min(tickMs,until-time);
        time+=ms;
        const stepLift=owner.grounded===false?projectedLift(lift,owner.vy,time-start):lift;
        gaitLimit=advance(body,axes,ms/1000,state,owner,state.time+(time-start)/1000,stepLift);
      }
    }
    for(const row of pending){
      if(row.seq<=sequenceFloor || row.sent>end || !row.axes || sameAxes(axes,row.axes))continue;
      runUntil(Math.max(start,row.sent));
      axes=row.axes;
    }
    // Mouse look can change the movement basis between two input sends.
    if(current && current.mx===axes.mx && current.mz===axes.mz && current.yaw!==axes.yaw){
      runUntil(Math.max(start,end-tickMs));
      axes={...axes,yaw:current.yaw};
    }
    runUntil(end);
    const altitude=owner.grounded===false?projectedLift(lift,owner.vy,end-start):lift;
    const pose={x:body.x,y:heightAt(body.x,body.z)+altitude,z:body.z,gaitSpeed:0};
    if(reportedSpeed && owner.grounded!==false && at<start+horizonMs){
      // At a packet boundary no substep has run yet. Test the next legal
      // substep on our scratch body without advancing the returned pose.
      if(time===start)gaitLimit=advance(body,axes,tickSeconds,state,owner,state.time+tickSeconds,lift);
      pose.gaitSpeed=Math.min(reportedSpeed,gaitLimit);
    }
    return pose;
  }
  // Compare predictions at the *same local time* on either side of a receipt.
  // Retain only its small positional error, never filter the player's intended
  // movement, yaw or input. Large corrections and all camera cuts snap.
  function decay(at){
    return correction?Math.exp(-Math.max(0,at-correction.at)/32):0;
  }
  function reconcile(before,after,at){
    if(!before||clockHeld){correction=null;return;}
    const k=decay(at);
    const x=before.x-after.x+(correction?.x??0)*k;
    const z=before.z-after.z+(correction?.z??0)*k;
    const size=Math.hypot(x,z);
    correction=size>.0001&&size<=.18?{x,z,at}:null;
  }
  function present(pose,state,owner,at){
    const k=decay(at);
    if(k<.005)return pose;
    const dx=correction.x*k,dz=correction.z*k;
    const lift=pose.y-heightAt(pose.x,pose.z);
    const {x,z}=moveOperator(pose.x,pose.z,dx,dz,lift,owner.crouched,state.structures,owner.team,state.field);
    if(Math.hypot(x-pose.x-dx,z-pose.z-dz)>.00001)return pose;
    const enemy=FOUNTAINS[1-owner.team];
    if(Math.hypot(x-enemy.x,z-enemy.z)<ENEMY_FOUNTAIN_RADIUS)return pose;
    return {...pose,x,z,y:heightAt(x,z)+lift};
  }
  return {receive,sample,reset,reconcile,present};
}
