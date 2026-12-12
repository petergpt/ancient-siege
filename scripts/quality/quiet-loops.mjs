// In the one-second sampling branch of match-matrix.mjs, call
// observeQuietLoop(g,p,s,quiet) immediately after computing quiet.
// Only the reporting seat s is written. No simulation fields are changed.
const windows=new WeakMap()
const round=x=>Math.round(x*10)/10

export function observeQuietLoop(g,p,s,quiet){
  if(!quiet || p.hp<=0){
    windows.delete(s)
    return
  }
  let rows=windows.get(s)
  // The matrix skips dead seats. A missing second breaks the window.
  if(!rows || g.time-rows.at(-1).time!==1){
    rows=[]
    windows.set(s,rows)
  }
  rows.push({time:g.time,x:p.x,z:p.z,moving:Math.hypot(p.input.mx,p.input.mz)>.6})
  if(rows.length>30)rows.shift()
  if(rows.length<30 || rows.filter(r=>r.moving).length<24)return
  const xs=rows.map(r=>r.x),zs=rows.map(r=>r.z)
  const width=Math.max(...xs)-Math.min(...xs),depth=Math.max(...zs)-Math.min(...zs)
  if(width>12 || depth>12)return
  const loops=s.quietLoops??=[]
  const previous=loops.at(-1),first=rows[0]
  if(previous && first.time<=previous.end){
    previous.end=g.time
    previous.windows++
    return
  }
  let travel=0
  for(let i=1;i<rows.length;i++)travel+=Math.hypot(rows[i].x-rows[i-1].x,rows[i].z-rows[i-1].z)
  loops.push({start:first.time,end:g.time,windows:1,firstWindow:{
    x:round(first.x),z:round(first.z),width:round(width),depth:round(depth),travel:round(travel)
  }})
}
