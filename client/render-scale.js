// Only the 3D drawing buffer changes. CSS pixels, the camera frustum, the
// sight picture, overlays, input coordinates and simulation stay independent.
export function renderRatio(width,height,dpr,quality,step=0) {
  const pixels=Math.max(1,width*height)
  const low=quality==='low'
  // Keep small screens sharp and avoid paying for a 4K surface on Low.
  const budget=low ? Math.max(700000,Math.min(1036800,.70*pixels)) : 2560*1440
  const max=Math.min(dpr||1,low?1:1.55,Math.sqrt(budget/pixels))
  const min=Math.min(max,Math.sqrt((low?460800:655360)/pixels))
  const normal=Math.max(min,max*(step===0?1:step===1?.85:.72))
  if(step<3)return normal
  // Some engines mask a software renderer behind a generic GPU name.
  // Keep the HUD at CSS resolution while severely delayed frames recover.
  const edge=step===3?896:576
  return Math.min(normal,edge/Math.max(1,width,height),Math.sqrt(edge*edge*.6/pixels))
}

// Isolated shader compiles, tab switches and paused overlays aren't evidence
// of a slow GPU. Require sustained pressure, then recover much more slowly.
export function createRenderScale(){
  let step=0,last=null,elapsed=0,frames=0,slow=0,fast=0,healthy=0,stalls=0
  function clear(){
    elapsed=frames=slow=fast=0
  }
  function reset(){
    last=null;healthy=step=stalls=0;clear()
  }
  function sample(now,active){
    if(!active||last===null||now<=last||now-last>1500){
      clear();healthy=stalls=0;last=active?now:null
      return false
    }
    const dt=now-last
    last=now
    // Four consecutive very slow draws are different from a long tab
    // switch or a single shader compile. They may never fill a normal window.
    stalls=dt>=125 ? stalls+1 : 0
    if(stalls>=4 && step<4){
      step=step<3?3:4
      clear();healthy=stalls=0
      return true
    }
    if(dt>300){clear();healthy=0;return false}
    elapsed+=dt;frames++
    if(dt>36)slow++
    if(dt<=(step>=3?35:20))fast++
    if(elapsed<2000||frames<14)return false
    const old=step
    healthy=fast>=frames*.8?healthy+1:0
    if(slow>=frames*.6&&step<2)step++
    if(healthy>=4){step=Math.max(0,step-1);healthy=0}
    clear()
    return step!==old
  }
  return {get step(){return step},sample,reset}
}
