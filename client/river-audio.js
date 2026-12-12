import {heightAt,LANDMARKS,WATER_HEIGHT} from '../game/map.js';

const basins=LANDMARKS.filter(site=>site.kind==='pit'||site.kind==='chasm');
export const dryBasin=p=>basins.some(s=>Math.hypot(s.x-p.x,s.z-p.z)<(s.kind==='pit'?11.1:7.7));

export function waterDepth(p){
  if(!Number.isFinite(p?.x)||!Number.isFinite(p.z)||dryBasin(p))return 0;
  return Math.max(0,WATER_HEIGHT-heightAt(p.x,p.z));
}

// Slow walking never emits a network footstep. Give only the person walking a
// soft contact at a distance interval. Running and landing use server events.
export function createRiverStride(){
  let last=null,distance=0,side=0,contactAt=-Infinity,bankAt=-Infinity;
  function reset(){
    last=null;distance=0;side=0;contactAt=bankAt=-Infinity;
  }
  function foot(time){
    if(time-contactAt<.16)return;
    side=1-side;
    contactAt=time;
    return side;
  }
  function advance(p,time){
    if(!p || !(p.hp>0) || !Number.isFinite(p.x) || !Number.isFinite(p.z) ||
       !Number.isFinite(time) || time<0 || !p.grounded){reset();return;}
    const prev=last;
    if(prev && time===prev.time)return;
    const depth=waterDepth(p),wet=depth>(prev?.wet?0:.025);
    last={time,depth,wet,x:p.x,z:p.z,life:p.deaths,id:p.id};
    const dt=time-prev?.time,travel=prev?Math.hypot(p.x-prev.x,p.z-prev.z):0;
    if(!prev || dt<=0 || dt>.48 || prev.life!==p.deaths || prev.id!==p.id || travel>dt*6.1+.12){
      distance=0;side=0;contactAt=bankAt=-Infinity;return;
    }
    if(travel<.001)return;
    if(wet!==prev.wet){
      distance=0;
      // Ignore bank jitter. A running contact just before stepping ashore
      // still gets its light drip and caption, without a second foot plant.
      if(time-bankAt<.42)return;
      bankAt=time;
      const light=time-contactAt<.16;
      return {type:wet?'river-enter':'river-exit',depth:wet?depth:prev.depth,side:foot(time)??side,light};
    }
    if(!wet || p.speed>2.3 || travel>dt*2.4+.025){distance=0;return;}
    distance+=travel;
    if(distance<1.15)return;
    distance%=1.15;
    const next=foot(time);
    if(next!=null)return {type:'wade',depth,side:next};
  }
  return {advance,reset,foot};
}

// A low foot plant, a brief displaced sheet, then separate falling droplets.
// All voices share the accepted route so turning ears cuts the entire tail.
export function playWaterContact({type,depth,side,light},out,pitched,hiss){
  if(!out)return;
  const deep=Math.min(1,depth/.19),right=side===1,exit=type==='river-exit';
  const splash=type==='river-enter'||type==='water-land';
  const shift=right?1.07:.95,offset=right?.23:.73;
  const weight=exit?.45:splash?1.1:.64+.28*deep;
  if(!light){
    pitched(out,'sine',(128-deep*39)*shift,46,.119,.29*weight);
    hiss(out,exit?1220:1730+450*deep,240,.165,.46*weight,0,'lowpass',offset);
  }
  hiss(out,2650+shift*560,760,splash?.24:.155,.39*weight,right?.028:.039,'bandpass',offset+.14);
  const lift=exit?.051:splash?.092:right?.065:.081;
  pitched(out,'sine',465*shift,800*shift,.066,.065*weight,lift,.007);
  hiss(out,4370,1300,.091,.17*weight,lift+.026,'bandpass',offset+.24);
  if(splash||exit)pitched(out,'sine',690*shift,1060*shift,.082,.042,lift+.085,.006);
}
