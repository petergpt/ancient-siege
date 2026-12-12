// World depth readback is synchronous. An idle pointer over the same view
// should not block frame submission. This only schedules passive inspection.
// Deliberate actions always request fresh data through the renderer.
export function createHoverSampler(){
  let previous=null
  function inspect(now,point,pan,zoom,owner){
    const p=previous
    if(p && p.id===owner.id && p.life===owner.deaths && now>=p.now){
      const still=point.x===p.x && point.y===p.y && pan.x===p.panX && pan.z===p.panZ &&
        zoom===p.zoom && Math.hypot(owner.x-p.ox,owner.z-p.oz)<.15
      if(still || now-p.now<50)return false
    }
    previous={now,x:point.x,y:point.y,panX:pan.x,panZ:pan.z,zoom,id:owner.id,life:owner.deaths,ox:owner.x,oz:owner.z}
    return true
  }
  return {inspect,reset:()=>{previous=null}}
}
