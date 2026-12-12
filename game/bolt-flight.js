// The client receives only the visible portion of this point-locked flight.
export function launchBolt(s,source,target,damage,point={x:target.x,z:target.z,y:target.y+.85}) {
  source.lastFired=s.time;
  const speed=source.kind==='structure'?34:source.kind==='neutral'?15:25;
  const travel=Math.max(source.kind==='neutral'?.52:.06,Math.hypot(source.x-point.x,source.z-point.z)/speed);
  const end=s.time+travel;
  s.siegeBolts.push({source,target,point,damage,end,origin:{x:source.x,y:source.y,z:source.z}});
  s.effects.push({id:'bolt:'+source.id+':'+s.tick,kind:'bolt',type:'bolt',team:source.team,x:source.x,
    y:source.y+(source.kind==='structure'?4:1.1),z:source.z,toX:point.x,toY:point.y,toZ:point.z,
    start:s.time,ends:end,until:end,expires:end});
}
