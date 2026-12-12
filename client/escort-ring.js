// The range belongs to the escort, not the hero. Only draw for the tower in
// the owner's current readout. Geometry follows the ground and obeys depth.
import * as T from 'three'
import {heightAt,WATER_HEIGHT} from '../game/map.js'
import {TOWER_WINDOW} from '../game/tower-window.js'
import {dryBasin} from './river-audio.js'
import {accessible} from './tower-feedback.js'

export function escortFront(state,owner,id){
  if(!id||state.variant!=='ancient-assault'||state.phase!=='live'||state.paused||state.result||
     state.observerId!==owner?.id||!(owner?.hp>0)||owner.flashUntil>state.time)return
  const tower=state.structures.find(b=>b.id===id)
  if(!tower||tower.type!=='tower'||tower.team===owner.team||tower.hp<=0||
     Math.hypot(tower.x-owner.x,tower.z-owner.z)>TOWER_WINDOW.noticeRange||!accessible(state,tower))return
  return tower
}

const radius=TOWER_WINDOW.escort
const shadow=new T.Color('#211c19'),gold=new T.Color('#ffd777'),mint=new T.Color('#69ffce')
const amber=new T.Color('#ff9950')
export function createEscortRing(scene){
  const g=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array(2304*3),3)
  const rgb=new T.BufferAttribute(new Float32Array(2304*4),4)
  g.setAttribute('position',pos);g.setAttribute('color',rgb)
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true,transparent:true,depthTest:true,
    depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  mat.forceSinglePass=true
  const mesh=new T.Mesh(g,mat)
  mesh.name='Escort boundary';mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=1
  mesh.raycast=()=>{}
  scene.add(mesh)
  const samples=new Uint16Array(144),point=new T.Vector3()
  let stamp,current=null,n=0,remaining
  function build(t){
    let count=0
    n=0
    const open=t.shieldOpen,ink=open?mint:gold
    function vertex(turn,r,c,alpha){
      const a=turn*Math.PI*2,x=t.x+r*Math.cos(a),z=t.z+r*Math.sin(a)
      const y=heightAt(x,z)
      pos.setXYZ(count,x,(y<WATER_HEIGHT&&!dryBasin({x,z})?WATER_HEIGHT:y)+.075,z)
      rgb.setXYZW(count++,c.r,c.g,c.b,alpha)
    }
    function band(a,b,half,c,alpha){
      for(const [angle,side] of [[a,-1],[b,-1],[a,1],[a,1],[b,-1],[b,1]])
        vertex(angle,radius+half*side,c,alpha)
    }
    // Closed shields have a broken line and inward points. When a wave
    // opens the shield, the line closes and the points disappear.
    for(let i=0;i<144;i++){
      if(!open&&i%4===3)continue
      const a=i/144,b=(i+1)/144
      samples[n++]=count
      band(a,b,.125,shadow,.62);band(a,b,.071,ink,.94)
      if(!open&&i%12===1){
        const m=(a+b)/2
        for(const edge of [true,false]){
          const c=edge?shadow:ink,w=edge ? .004 : .003
          vertex(m-w,radius-(edge ? .15 : .19),c,.95);vertex(m+w,radius-(edge ? .15 : .19),c,.95)
          vertex(m,radius-(edge ? .73 : .61),c,.95)
        }
      }
    }
    g.setDrawRange(0,count);pos.needsUpdate=rgb.needsUpdate=true
  }
  // Ownership and sight use the ground camera. The instruction also needs
  // some arc in the displayed camera, which can pan away or zoom overhead.
  function inFrame(camera){
    for(let i=0;i<n;i++){
      point.fromBufferAttribute(pos,samples[i]).project(camera)
      if(Math.abs(point.x)<.98&&Math.abs(point.y)<.98&&Math.abs(point.z)<=1)return true
    }
    return false
  }
  // Repeat the four-second countdown around the ring so even a short
  // visible arc shows time draining. Restore the solid line on re-entry.
  function countdown(steps){
    if(remaining===steps)return
    remaining=steps
    for(let i=0;i<n;i++){
      const lit=i%18<steps,ink=steps<0?mint:lit?amber:shadow
      for(let j=samples[i]+6;j<samples[i]+12;j++)
        rgb.setXYZW(j,ink.r,ink.g,ink.b,steps<0||lit?.94:.42)
    }
    rgb.needsUpdate=true
  }
  function show(t,camera,time){
    mesh.visible=!!t
    current=t?.id??null
    if(!t)return
    const key=t.id+':'+t.x+':'+t.z+':'+Number(t.shieldOpen)
    if(key!==stamp){build(t);stamp=key;remaining=-1}
    if(t.shieldOpen)countdown(t.graceUntil>time?
      Math.min(18,Math.ceil(18*(t.graceUntil-time)/TOWER_WINDOW.grace)):-1)
    if(camera&&!inFrame(camera)){mesh.visible=false;current=null}
  }
  return {show,target:()=>current,dispose(){current=null;scene.remove(mesh);g.dispose();mat.dispose()}}
}
