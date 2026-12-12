// Movement prediction uses these exact transitions on a local scratch body.
// No proximity query here. A speed change must never betray a hidden opponent.
import {FOUNTAINS} from './map.js'
import {cryRules} from './battle-cry.js'

export const FOUNTAIN_RUN=Object.freeze({ready:12,seconds:8,speed:8.4,radius:68})
const normal=4.8

export function interruptsRun(i){
  return !!(i.fire||i.scope||i.jump||i.tool||i.throw||i.interact||i.useItem||i.recall)
}

function trimSpeed(body){
  const speed=Math.hypot(body.vx,body.vz)
  if(speed<=normal)return
  body.vx*=normal/speed
  body.vz*=normal/speed
  body.speed=normal
}

export function endFountainRun(body){
  if(!body.fountainRun)return
  trimSpeed(body)
  delete body.fountainRun
}

export function movementPace(body,input,time){
  let run=body.fountainRun
  if(body.rushUntil<=time){
    delete body.rushUntil
    if(!run?.until)trimSpeed(body)
  }
  if(run){
    const home=FOUNTAINS[body.team]
    if(time>=(run.until??run.readyUntil)||input.stopRun||interruptsRun(input)||
        Math.hypot(body.x-home.x,body.z-home.z)>=FOUNTAIN_RUN.radius){
      endFountainRun(body)
    }else if(input.walk||input.crouch){
      trimSpeed(body)
    }else{
      if(!run.until&&(input.mx||input.mz))run=body.fountainRun={until:time+FOUNTAIN_RUN.seconds}
      if(run.until)return FOUNTAIN_RUN.speed
    }
  }
  if(body.rushUntil>time&&!input.crouch&&!input.walk)return cryRules.heroSpeed
  return (input.crouch?1.5:input.walk?2.2:normal)*(body.hasteUntil>time?1.12:1)
}

const reverseThreshold=Math.cos(Math.PI/8)**2
// The prediction and the match must agree on the exact tick a player plants
// their feet. A grounded reversal within half a WASD octant of opposite
// brakes to zero, then accelerates normally if the direction is still held.
// Turning a corner, letting go and steering in the air keep their old rates.
export function stepVelocity(body,vx,vz,speed,dt,grounded){
  const pace=speed===FOUNTAIN_RUN.speed||speed===cryRules.heroSpeed?speed:normal
  const along=body.vx*vx+body.vz*vz
  const reverse=grounded && along<0 &&
    along*along>=reverseThreshold*(body.vx*body.vx+body.vz*body.vz)*(vx*vx+vz*vz)
  const seconds=reverse ? .075 : (vx || vz) ? .18 : .12
  const acceleration=pace/seconds
  if(reverse)vx=vz=0
  const delta=Math.hypot(vx-body.vx,vz-body.vz)
  const amount=delta?Math.min(1,acceleration*dt/delta):1
  body.vx+=(vx-body.vx)*amount
  body.vz+=(vz-body.vz)*amount
}

// Seconds to close a gap if both parties continue at their advertised speeds.
// This is a route estimate. It cannot anticipate a fight, turn or obstruction.
export function runSeconds(gap,boostSeconds,targetSpeed=0){
  const early=Math.min(boostSeconds,gap/(FOUNTAIN_RUN.speed-targetSpeed))
  return Math.ceil(early+Math.max(0,gap-early*(FOUNTAIN_RUN.speed-targetSpeed))/(normal-targetSpeed))
}
