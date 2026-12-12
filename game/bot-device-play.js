// Follow an actual successful deployment. The echo carries on along the cast
// bearing while its owner crosses the lane. A Warden yields ground behind
// the wire, then braces there. Neither maneuver requires a target position.
import {walkable} from './bot-routes.js';

const roleDevice={warden:'chime',trickster:'echo'};
const laneDuty=new Set(['escort','rally','cover']);

function routeClear(g,p,to) {
  if(!walkable(p,to,g.structures,p.team))return false;
  const dx=to.x-p.x,dz=to.z-p.z,length2=dx*dx+dz*dz;
  return !g.players.some(ally=>{
    if(ally===p || ally.team!==p.team || ally.hp<=0)return false;
    const along=((ally.x-p.x)*dx+(ally.z-p.z)*dz)/length2;
    return along>0 && along<1.15 &&
      Math.hypot(ally.x-p.x-along*dx,ally.z-p.z-along*dz)<.82;
  });
}

function deploymentPlay(g,p,e){
  const rightX=Math.cos(e.yaw),rightZ=Math.sin(e.yaw);
  if(e.kind==='chime'){
    const to={x:p.x-2.6*rightZ,z:p.z+2.6*rightX};
    return routeClear(g,p,to)?{to,hold:true}:null;
  }
  for(const side of (p.team===0?[1,-1]:[-1,1])){
    const to={x:p.x+3.3*side*rightX,z:p.z+3.3*side*rightZ};
    if(routeClear(g,p,to))return {to,hold:false};
  }
  return null;
}

export function playFromDevice(g,p,m,input,prev,dt) {
  const kind=roleDevice[p.role];
  if(!kind)return;
  if(!laneDuty.has(m.activity) || p.flashUntil>g.time || p.siegeChannel || input.interact || input.recall){
    m.devicePlay=null;
    return;
  }
  // The server sets lastWeaponDraw and a cooldown only on accepted deployment.
  // Read the newly placed device on the following movement tick.
  if(prev.tool && p.toolReadyAt>g.time){
    const e=g.effects.find(item=>item.owner===p.id && item.kind===kind && Math.abs(g.time-item.starts-dt)<1e-6);
    if(e){const plan=deploymentPlay(g,p,e);m.devicePlay=plan&&{...plan,device:e,until:e.starts+(plan.hold?2.8:1.65),life:p.deaths};}
  }
  const play=m.devicePlay;
  if(!play)return;
  if(g.time>=play.until || play.life!==p.deaths || play.device.hp<=0 || play.device.ends<=g.time){
    m.devicePlay=null;
    return;
  }
  const dx=play.to.x-p.x,dz=play.to.z-p.z,length=Math.hypot(dx,dz);
  if(length<.32 || play.braced){
    if(play.hold){play.braced=true;input.mx=0;input.mz=0;input.crouch=true;}
    else m.devicePlay=null;
    return;
  }
  if(!routeClear(g,p,play.to)){m.devicePlay=null;return;}
  const yaw=input.yaw;
  input.mx=(dx*Math.cos(yaw)+dz*Math.sin(yaw))/length;
  input.mz=(dx*Math.sin(yaw)-dz*Math.cos(yaw))/length;
  input.crouch=false;
}
