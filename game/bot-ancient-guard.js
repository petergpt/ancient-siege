// One nearby bot can cover a breached Ancient. A wave marker that the team
// can actually see may start a rotation. It can never authorize a shot.
import {guardRoad, laneEntrance} from './home-guard.js';
import {assignment} from './squad-orders.js';
import {assaultMatch} from './encounters.js';

const watches=new WeakMap();
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const available=(g,a)=>a.bot&&a.hp>0&&a.connected!==false&&a.flashUntil<=g.time&&
  !a.siegeChannel&&!a.fieldChannel&&!a.toolChannel&&!assignment(g,a)?.caller;

function sendGuard(g,home,lane){
  const candidates=g.players.filter(a=>a.team===home.team && available(g,a) &&
    a.hp>=30 && (a.primary?.mag||a.sidearm?.mag) && distance(a,home)<=43)
    .sort((a,b)=>distance(a,home)-distance(b,home));
  for(const owner of candidates){
    const road=guardRoad(g.structures,home.team,lane,home,owner);
    if(!road || road.metres>43)continue;
    return {owner,life:owner.deaths,route:road.route,leg:0,lane};
  }
}

export function ancientGuard(g,p,home){
  if(!home?.exposed || !(home.ancientHp>0) || !assaultMatch(g.options))return;
  // The human call already has its own volunteers and standing positions.
  if(g.players.some(a=>a.team===home.team && a.bot && assignment(g,a)?.home?.id===home.id)){
    watches.delete(home);
    return;
  }
  const reports=Object.values(g.waveFronts?.[home.team]??{});
  const incoming=reports.find(c=>c.team!==home.team && c.ends>g.time && distance(c,home)<29 &&
    g.siegeLanes[home.team][c.lane].racks.every(b=>b.hp<=0));
  let watch=watches.get(home);
  if(!home.shieldOpen&&!incoming){
    // A shield can reset in the middle of the fight. Stay for a few
    // seconds to clear the approach before returning to lane duty.
    if(!watch?.owner || g.time>=watch.release){watches.delete(home);return;}
  }else{
    if(watch?.owner&&(watch.owner.deaths!==watch.life||!available(g,watch.owner)))watch=null;
    if(!watch || (!watch.owner && g.time>=watch.retry)){
      const lane=incoming?.lane || ['mid','top','bottom'].find(name=>
        g.siegeLanes[home.team][name].racks.every(b=>b.hp<=0));
      if(!lane)return;
      watch=sendGuard(g,home,lane) || {retry:g.time+.8};
      watches.set(home,watch);
    }
    watch.release=g.time+3;
  }
  if(watch.owner!==p || !available(g,p) || watch.life!==p.deaths)return;
  const {route}=watch;
  while(watch.leg<route.length-1 && distance(p,route[watch.leg])<1.05)watch.leg++;
  return {activity:'defend',goal:route[watch.leg],watch:laneEntrance(g.structures,p.team,watch.lane)};
}
