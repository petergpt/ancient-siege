import {LANES,laneAt,canStand} from './map.js'
import {projectLane} from './bot-routes.js'

// The pad sits behind a solid tower. Face the clearest first few strides
// toward the lane, including when a later arrival gets a lateral slot.
// Only public geometry influences the heading.
export function forwardYaw(team,spot,structures){
  const road=LANES[spot.lane]
  const at=projectLane(road,spot).progress
  const ahead=laneAt(road,at+(team?-12:12))
  const straight=Math.atan2(ahead.x-spot.x,spot.z-ahead.z)
  let best=straight,score=-Infinity
  for(let i=-8;i<=8;i++){
    const yaw=straight+i*Math.PI/16
    const dx=Math.sin(yaw),dz=-Math.cos(yaw)
    let clear=0,room=0
    for(let step=1;step<=16;step++){
      const x=spot.x+.375*step*dx,z=spot.z+.375*step*dz
      if(!canStand(x,z,.37,structures,team))break
      clear++
      if(canStand(x,z,.85,structures,team))room++
    }
    const value=clear+room*.25-Math.abs(i)*.6
    if(value>score){best=yaw;score=value}
  }
  return best
}
