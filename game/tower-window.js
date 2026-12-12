// The tower's outstanding escort time is team information for its attackers.
// A wave impact, unlike public building HP, is private to nearby observers
// who could see the tower face at contact.
import {rayCover} from './map.js';
import {smokeOccludes} from './smoke.js';

export const TOWER_WINDOW = Object.freeze({escort:16, grace:4, gunReach:24, noticeRange:36});

const laneCleared = (s,team,lane) => s.siegeLanes[team][lane].racks.every(b=>b.hp<=0);

export function canEscort(s,target,lane) {
  if (target.type==='socket' || target.tier===4) return laneCleared(s,target.team,lane);
  if (target.lane!==lane) return false;
  const towers=s.siegeLanes[target.team][lane].towers;
  if (target.type==='barracks') return towers[2].hp<=0;
  return target.tier===1 || towers[target.tier-2].hp<=0;
}

// Count the units that can actually hold this post open. Only the attackers
// know every friendly position. Never infer a total from a defender's view.
export function soleEscort(s,tower) {
  if(tower.type!=='tower'||tower.hp<=0||!tower.shieldOpen)return;
  let only;
  for(const c of s.creeps){
    if(c.hp<=0||c.team===tower.team||
       (c.x-tower.x)**2+(c.z-tower.z)**2>TOWER_WINDOW.escort**2||!canEscort(s,tower,c.lane))continue;
    if(only)return;
    only=c;
  }
  return only;
}

export function towerFaceVisible(state, player, tower) {
  const origin={x:player.x,y:player.y+(player.crouched?1.06:1.62),z:player.z};
  const dx=tower.x-origin.x,dy=tower.y+2.25-origin.y,dz=tower.z-origin.z;
  const length=Math.hypot(dx,dy,dz);
  if(!length || !Number.isFinite(length))return false;
  const direction={x:dx/length,y:dy/length,z:dz/length};
  const hit=rayCover(origin,direction,length,state.structures);
  if(hit?.buildingId!==tower.id)return false;
  const face={x:origin.x+direction.x*hit.distance,y:origin.y+direction.y*hit.distance,z:origin.z+direction.z*hit.distance};
  return !smokeOccludes(state,origin,face);
}

export function rememberWaveImpact(state,tower,source,amount) {
  const witnessed=new Set();
  for(const player of state.players){
    const dx=tower.x-player.x,dz=tower.z-player.z,distance=Math.hypot(dx,dz);
    if(player.hp>0 && player.connected!==false && !(player.flashUntil>state.time) && player.team===source.team &&
      distance<=TOWER_WINDOW.noticeRange && dx*Math.sin(player.yaw)-dz*Math.cos(player.yaw)>=distance*.36 &&
      towerFaceVisible(state,player,tower))
      witnessed.add(player.id);
  }
  tower._waveImpact={witnessed,receipt:{at:state.time,kind:source.type,amount}};
}

export function attackerWindow(state,player,tower) {
  if(tower.type!=='tower' || tower.team===player.team || player.hp<=0 ||
    Math.hypot(player.x-tower.x,player.z-tower.z)>TOWER_WINDOW.noticeRange)return;
  const wave=tower._waveImpact;
  const waveHit=wave && state.time-wave.receipt.at<=1.3 && wave.witnessed.has(player.id)?wave.receipt:null;
  const inGrace=tower.shieldOpen && tower.graceEnd>state.time && tower.graceEnd<state.time+TOWER_WINDOW.grace-1e-7;
  // Keep the private hit out of the shared event ring and its downloadable ledger.
  const impact=player._towerOrbImpact;
  const orbHit=impact?.tower===tower.id && impact.death===player.deaths && player.connected!==false &&
    !(player.flashUntil>state.time) && state.time-impact.receipt.t<=1.3 ? impact.receipt : null;
  const last=state.options?.variant==='ancient-assault'&&state.phase==='live'&&!inGrace&&
    player.connected!==false&&!(player.flashUntil>state.time)&&soleEscort(state,tower);
  if(last||inGrace||waveHit||orbHit)return {...(last?{lastEscort:last.id}:{}),...(inGrace?{graceUntil:tower.graceEnd}:{}),...(waveHit?{waveHit}:{}),...(orbHit?{orbHit}:{})};
}
