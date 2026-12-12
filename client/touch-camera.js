// Hold a single field press just long enough for a second finger to land.
// A quick tap commits on lift. The stick and first-person trigger never wait.
const holdMs=90,slop=6
const center=(a,b)=>({
  x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,
  span:Math.max(24,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)),
})
export function createTouchField(contacts,{camera,ready},timer=globalThis){
  let first,second,hold,moveCamera,tap
  function stopWaiting(){
    if(hold!=null)timer.clearTimeout(hold)
    hold=null
  }
  function commit(){
    stopWaiting()
    if(!first||second||first.committed!==undefined)return
    const c=first
    c.committed=ready()&&c.plotting===contacts.plotting&&contacts.start('field',c.target,c.down)
    if(c===first&&c.committed&&c.last!==c.down)contacts.drag(c.last)
  }
  function start(target,e){
    if(second)return false
    if(!first){
      first={target,down:e,last:e,plotting:contacts.plotting}
      // A destination is confirmed on lift. This also lets the player
      // reposition the map while Walk is armed without issuing a move.
      if(!first.plotting)hold=timer.setTimeout(commit,holdMs)
      return true
    }
    if(first.down.pointerId===e.pointerId)return false
    stopWaiting()
    if(first.committed)contacts.end(first.last,true)
    second={down:e,last:e}
    moveCamera=camera(center(first.last,e))
    tap=!first.committed&&Math.hypot(first.last.clientX-first.down.clientX,first.last.clientY-first.down.clientY)<=slop
    return true
  }
  function find(e){
    return first?.down.pointerId===e.pointerId?first:second?.down.pointerId===e.pointerId?second:null
  }
  function drag(e){
    const c=find(e)
    if(!c||c.up)return false
    c.last=e
    if(!second){
      if(first.committed)contacts.drag(e)
      return true
    }
    if(Math.hypot(e.clientX-c.down.clientX,e.clientY-c.down.clientY)>slop)tap=false
    if(!tap&&!first.up&&!second.up)moveCamera?.(center(first.last,second.last))
    return true
  }
  function end(e){
    const c=find(e)
    if(!c||c.up)return false
    c.up=true
    if(second){
      if(e.type!=='pointerup'||e.timeStamp-first.down.timeStamp>300)tap=false
      // Keep both IDs reserved until the last lift. A surviving finger
      // must never be reinterpreted as a shot or a walk destination.
      if(!first.up||!second.up)return true
      if(tap&&ready())moveCamera?.(null)
    }else{
      if(e.type==='pointerup')commit()
      if(c.committed)contacts.end(e)
    }
    reset()
    return true
  }
  function reset(){
    stopWaiting()
    first=second=moveCamera=null
  }
  function cancel(){
    if(first?.committed&&!second)contacts.end(first.last,true)
    reset()
  }
  return {start,drag,end,reset,cancel}
}

// Keep the point under the pinch midpoint on the same patch of ground.
// This is the inverse of positionOverhead on the focus plane, without
// querying the GPU or needing a fresh depth picture for each finger move.
const lens=Math.tan(31*Math.PI/360),distance=Math.hypot(24,16.5)
export function touchCamera(start,rect,look,zoom,scale=1){
  function plane(p,z){
    const u=(2*(p.x-rect.left)-rect.width)*lens/rect.height
    const v=(rect.height-2*(p.y-rect.top))*lens/rect.height
    const t=distance*z*scale/(24-16.5*v)
    return {x:24*u*t,z:-distance*v*t}
  }
  const origin=plane(start,zoom)
  origin.x+=look.x
  origin.z+=look.z
  return p=>{
    const next=Math.max(.74,Math.min(1.52,zoom*start.span/p.span))
    const cursor=plane(p,next)
    const x=origin.x-cursor.x,z=origin.z-cursor.z
    // The player stays in view at the same pan limit as keyboard and mouse.
    const radius=next*Math.min(6.65,6*rect.width/rect.height)
    const factor=Math.min(1,radius/(Math.hypot(x,z)||1))
    return {x:x*factor,z:z*factor,zoom:next}
  }
}
