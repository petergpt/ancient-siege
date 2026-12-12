// A participant observes the flying bolt at the current simulation time.
// Its source ID, locked point and flight schedule belong to the authority.
import {eyeHeight,sightClear,smokeOccludes} from './combat.js';
import {rayCover} from './map.js';
import {rallyRules} from './hero-talents.js';

const range=48,seatTracks=new WeakMap();
const round=v=>Math.round(v*100)/100;

function pointInSight(game,eye,p,launchTower){
  if(!launchTower || Math.hypot(p.x-launchTower.x,p.z-launchTower.z)>launchTower.radius)
    return sightClear(game,eye,p);
  // The launch point can be inside its own registered tower. Other structures,
  // terrain and the viewer's smoke occlusion still screen the visible point.
  const dx=p.x-eye.x,dy=p.y-eye.y,dz=p.z-eye.z,length=Math.hypot(dx,dy,dz);
  return (!length||!rayCover(eye,{x:dx/length,y:dy/length,z:dz/length},Math.max(0,length-.02),game.structures,launchTower.id))
    && !smokeOccludes(game,eye,p);
}

export function visibleEffects(game,seat,observer,rows){
  const live=observer.hp>0,eye={x:observer.x,y:observer.y+eyeHeight(observer),z:observer.z};
  let tracks=seatTracks.get(seat);
  if(!tracks){tracks={observer,team:seat.team,serial:0,flights:new WeakMap()};seatTracks.set(seat,tracks);}
  if(tracks.observer!==observer||tracks.team!==seat.team){
    tracks.observer=observer;tracks.team=seat.team;tracks.flights=new WeakMap();
  }
  const result=[];
  for(let i=0;i<rows.length;i++){
    const row=rows[i];
    if(row.kind!=='bolt'){
      if(row.kind==='beacon'&&row.team!==seat.team&&(!live||observer.flashUntil>game.time||
        !sightClear(game,eye,{x:row.x,y:row.y+rallyRules.height/2,z:row.z})))continue;
      if(row.team===seat.team||(live&&Math.hypot(row.x-observer.x,row.z-observer.z)<range))result.push(row);
      continue;
    }
    const effect=game.effects[i],age=game.time-row.start,span=row.ends-row.start;
    let track=tracks.flights.get(effect);
    const t=age/span;
    if(!live||observer.flashUntil>game.time||!(t>=0&&t<1)){if(track)track.visible=false;continue;}
    const point={x:row.x+(row.toX-row.x)*t,y:row.y+(row.toY-row.y)*t,z:row.z+(row.toZ-row.z)*t};
    const tower=row.id.startsWith('bolt:tower-')?game.structures.find(b=>row.id.startsWith('bolt:'+b.id+':')):null;
    if(Math.hypot(point.x-observer.x,point.z-observer.z)>=range||!pointInSight(game,eye,point,tower)){
      if(track)track.visible=false;
      continue;
    }
    if(!track?.visible){
      // Only a newly witnessed nearby launch can cue the ear. A shot entering
      // view later has a fresh local handle and carries no historic muzzle cue.
      const cue=!track&&age<=.12&&pointInSight(game,eye,row,tower)
        ?(tower?'tower_shot':'creep_shot'):null;
      track={id:'visible-bolt-'+(++tracks.serial),visible:true,cue};
      tracks.flights.set(effect,track);
    }
    result.push({id:track.id,kind:'bolt',type:'bolt',team:row.team,
      x:round(point.x),y:round(point.y),z:round(point.z),
      ...(track.cue&&age<=.12?{launchCue:track.cue}:{})});
  }
  return result;
}
