// Terrain memory only. Enemy markers continue to come exclusively from the
// server's short-lived sightings and wave-front reports.
import { LIMIT, heightAt } from '../game/map.js'
import { sightClear } from '../game/combat.js'

const WIDTH=64, CELL=LIMIT*2/.93/WIDTH
const grid = n=>Math.floor(n/CELL+WIDTH/2)
const world = n=>(n+.5-WIDTH/2)*CELL
const points=Array.from({length:WIDTH*WIDTH},(_,i)=>{
  const x=world(i%WIDTH),z=world(Math.floor(i/WIDTH))
  return {x,z,y:heightAt(x,z)+1.35}
})
const finitePoint = p=>Number.isFinite(p.x)&&Number.isFinite(p.z)
export const UNKNOWN=0, EXPLORED=1, VISIBLE=2

export function createTeamVision() {
  const mask=new Uint8Array(WIDTH*WIDTH)
  let match,room,team,sampled=-Infinity,latest=-Infinity
  function reveal(state,unit,radius,height,directional) {
    if (!finitePoint(unit)) return
    const {x,z,yaw}=unit
    if (directional&&!Number.isFinite(yaw)) return
    const origin={x,z,y:(unit.y??heightAt(x,z))+height}
    const fx=directional?Math.sin(yaw):0,fz=directional?-Math.cos(yaw):0
    const left=Math.max(0,grid(x-radius)),right=Math.min(WIDTH-1,grid(x+radius))
    const top=Math.max(0,grid(z-radius)),bottom=Math.min(WIDTH-1,grid(z+radius))
    for (let row=top;row<=bottom;row++) for (let col=left;col<=right;col++) {
      const index=row*WIDTH+col
      if (mask[index]===VISIBLE) continue
      const point=points[index],dx=point.x-x,dz=point.z-z,d2=dx*dx+dz*dz
      if (d2>radius*radius) continue
      if (directional && dx*fx+dz*fz<Math.sqrt(d2)*.48) continue
      if (sightClear(state,origin,point)) mask[index]=VISIBLE
    }
  }
  function update(state,side) {
    if (!state.matchId || !Number.isFinite(state.time) || !(side===0||side===1)) return false
    if (match!==state.matchId || team!==side || room!==state.room || state.time<latest) {
      match=state.matchId;room=state.room;team=side
      sampled=-Infinity; mask.fill(UNKNOWN)
    }
    latest=state.time
    // One sample for both canvases, at most four times per match second.
    if (state.time-sampled<.25) return false
    sampled=state.time
    for (let i=0;i<mask.length;i++) if (mask[i]===VISIBLE) mask[i]=EXPLORED
    const frame={time:state.time,structures:state.structures,effects:(state.effects??[]).filter(e=>e.kind==='smoke'||e.type==='smoke')}
    // Match the team spotting cone and radius in core.js. No local camera
    // or spectator position contributes to team exploration.
    for (const p of state.players??[]) {
      if (p.team!==team || !(p.hp>0) || p.connected===false || p.flashUntil>state.time) continue
      reveal(frame,p,35,p.crouched?1.12:1.62,true)
    }
    for (const creep of state.creeps??[]) if (creep.team===team && creep.hp>0)
      reveal(frame,creep,12,creep.type==='siege'?1.55:1,false)
    for (const site of state.field??[]) if (site.kind==='site'&&site.type==='watcher'&&
      site.owner===team&&site.activeUntil>state.time&&!(site.darkUntil>state.time))
      reveal(frame,site,16,2,false)
    return true
  }
  function at(x,z) {
    const i=grid(x),j=grid(z)
    return i<0||j<0||i>=WIDTH||j>=WIDTH ? UNKNOWN : mask[j*WIDTH+i]
  }
  return {update,at,mask}
}

const atlases=new WeakMap()
// Soften isolated tree shadows at the edges of a sampled cell. The smoothed
// values are only used for paint, never added to the exploration memory.
function paintFog(pixels,mask) {
  const data=pixels.data
  for (let i=0;i<mask.length;i++) {
    const k=i*4
    const north=mask[i-WIDTH]??0,south=mask[i+WIDTH]??0
    const east=(i+1)%WIDTH ? mask[i+1] : 0,west=i%WIDTH ? mask[i-1] : 0
    const light=(mask[i]*4+north+south+east+west)/8
    if (light<1.5) {
      data[k]=4;data[k+1]=9;data[k+2]=20;data[k+3]=144-light*93
    } else {
      data[k]=154;data[k+1]=216;data[k+2]=222;data[k+3]=(light-1.5)*72
    }
  }
}
export function drawTeamVision(c,size,state,me,observer) {
  if (observer || !state.matchId || !['practice','private','unranked'].includes(state.mode) ||
      state.phase!=='live' || state.result || state.lesson || state.range || state.observerId!==me.id ||
      !(me.team===0 || me.team===1) || !Number.isFinite(state.time)) return
  const doc=c.canvas?.ownerDocument??document
  let atlas=atlases.get(doc)
  if (!atlas) {
    const canvas=doc.createElement('canvas')
    canvas.width=canvas.height=WIDTH
    const context=canvas.getContext('2d')
    atlas={canvas,context,vision:createTeamVision(),pixels:context.createImageData(WIDTH,WIDTH)}
    atlases.set(doc,atlas)
  }
  const {canvas,context,vision,pixels}=atlas
  if (vision.update(state,me.team)) {
    paintFog(pixels,vision.mask)
    context.putImageData(pixels,0,0)
  }
  c.save()
  c.imageSmoothingEnabled=true
  c.drawImage(canvas,0,0,size,size)
  c.restore()
}
