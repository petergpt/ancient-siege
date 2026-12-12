import * as T from 'three'
import {heightAt} from '../game/map.js'
import {toolPlacement} from '../game/combat.js'
import {roles} from '../game/hero-talents.js'
import {newTurns,sampleTurns} from '../game/echo-turns.js'

// Hollow marks are predictions. Solid soles are emitted sounds. The lowest
// tip touches the predicted landing. Leave the depth buffer intact because
// overhead aiming reads the submitted scene under the pointer.
function diamond(){
  const vertices=[],colors=[]
  for(const [outer,inner,ink] of [[9,3,'#271a39'],[7.5,4.5,'#ddbaff']]){
    const color=new T.Color(ink)
    const corners=r=>[[0,9-r,0],[r,9,0],[0,9+r,0],[-r,9,0]]
    const a=corners(outer),b=corners(inner)
    for(let i=0;i<4;i++){
      const j=(i+1)%4
      for(const p of [a[i],a[j],b[i],a[j],b[j],b[i]]){
        vertices.push(...p);colors.push(color.r,color.g,color.b)
      }
    }
  }
  return new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    .setAttribute('color',new T.Float32BufferAttribute(colors,3))
}

export function echoPreview(state,me,pose){
  if(me.role!=='trickster'||me.toolReadyAt>state.time||me.matchXp?.reinforcement?.armed||
     me.scoped||me.speed>.35||Math.hypot(me.vx,me.vz)>.35||
     ![pose.x,pose.y,pose.z,pose.yaw,pose.pitch].every(Number.isFinite))return null
  const landing=toolPlacement(state,{...pose,role:me.role,crouched:me.crouched})
  const profile=roles.trickster[me.matchXp?.talent]??roles.trickster.base
  // The sounds advance two metres a second. Mark two points along that
  // bearing, leaving the last fraction of the trail to the discrete beats.
  return [landing,...[.4,.8].map(f=>{
    const d=f*2*profile.trail
    const x=landing.x+d*Math.sin(pose.yaw),z=landing.z-d*Math.cos(pose.yaw)
    return {x,y:heightAt(x,z)+.05,z}
  })]
}

// An alternating two-piece sole. The newest toe uses the same gold as Cue's
// waveform. Each mark sits at a real sound, without guessing the next one.
function print(lead){
  const vertices=[],colors=[]
  function face(shape,z,ink){
    const color=new T.Color(ink)
    for(let i=2;i<shape.length;i++)for(const [x,y] of [shape[0],shape[i-1],shape[i]]){
      vertices.push(x,y,z)
      colors.push(color.r,color.g,color.b)
    }
  }
  face([[-4,1],[4,1],[6,12],[5,17],[1,20],[-5,17],[-6,10]],0,'#211b32')
  face([[-3,9],[3,9],[4,15],[1,18],[-3,16],[-4,12]],.01,lead?'#ffdf86':'#dab1ff')
  face([[-2,3],[2,3],[2,7],[-2,7]],.01,'#dab1ff')
  return new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    .setAttribute('color',new T.Float32BufferAttribute(colors,3))
}

// Live feedback is deliberately computed from the caster's drawn bodies.
// Losing a witness cancels that pending turn. A hidden turn can appear only
// in the authority's completed match report.
export function createEchoTrail(scene){
  const ink=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide,depthWrite:false,transparent:true})
  const outline=diamond()
  const preview=[0,1,2].map(()=>{
    const m=new T.Mesh(outline,ink)
    m.name='Echo preview';m.raycast=()=>{};m.visible=false;scene.add(m)
    return m
  })
  const lead=print(true),other=print(false)
  const marks=[lead,other,other].map(geometry=>{
    const m=new T.Mesh(geometry,ink)
    m.name='Echo step'
    m.raycast=()=>{}
    m.visible=false
    scene.add(m)
    return m
  })
  let key,track,epoch,last
  function hide(){
    for(const m of marks)m.visible=false
    for(const m of preview)m.visible=false
  }
  function draw({state,me,pose,scope,now,players,seen,clear,camera,height,show}){
    const d=me.support?.echo
    const current=d&&JSON.stringify([state.matchId,me.id,d.id])
    if(current!==key){key=current;track=d?newTurns():null;last=-Infinity}
    const age=now-scope?.receivedAt
    if(!scope||scope.ownerId!==me.id||scope.povId!==me.id||state.observerId!==me.id||
       state.phase!=='live'||state.paused||state.result||!(me.hp>0)||me.flashUntil>state.time||
       !(age>=0&&age<300)){
      if(track)track.heard=[]
      return
    }
    if(!d||d.ended){
      const points=pose&&show&&height>0&&echoPreview(state,me,pose)
      if(points)for(let i=0;i<points.length;i++){
        const m=preview[i],p=points[i]
        const point=new T.Vector3(p.x,p.y+.05,p.z)
        if(!clear(point,undefined))break
        const depth=-m.position.copy(point).applyMatrix4(camera.matrixWorldInverse).z
        if(!(depth>camera.near))break
        m.position.copy(point)
        m.quaternion.copy(camera.quaternion)
        m.scale.setScalar(2*depth/(camera.projectionMatrix.elements[5]*height)*[1,.55,.4][i])
        m.visible=true
      }
      return
    }
    if(state.time+age/1000>=d.until){track.heard=[];return}
    if(scope.epoch!==epoch||now-last>200)track.heard=[]
    epoch=scope.epoch
    last=now
    const step=d.steps.at(-1)
    if(!step)return
    const rivals=players.filter(p=>p.team!==me.team&&p.hp>0&&Number.isFinite(p.x)&&seen(p))
    sampleTurns(track,state.time,step,rivals)
    if(!show||!(height>0))return
    for(let i=0;i<d.steps.length;i++){
      const s=d.steps[d.steps.length-1-i],m=marks[i]
      const point=new T.Vector3(s.x,heightAt(s.x,s.z)+.1,s.z)
      if(!clear(point,d.id))continue
      const depth=-m.position.copy(point).applyMatrix4(camera.matrixWorldInverse).z
      if(!(depth>camera.near))continue
      m.position.copy(point)
      m.quaternion.copy(camera.quaternion)
      const size=2*depth/(camera.projectionMatrix.elements[5]*height)*(1-.17*i)
      const side=(d.count-i)%2?-1:1
      m.translateX(5*size*side)
      m.scale.set(side*size,size,size)
      m.visible=true
    }
  }
  function count(state,me){
    const d=me.support?.echo
    return d&&key===JSON.stringify([state.matchId,me.id,d.id])?track.turned.size:0
  }
  function dispose(){
    for(const m of [...marks,...preview])scene.remove(m)
    lead.dispose();other.dispose();outline.dispose();ink.dispose()
  }
  return {draw,hide,count,previewing:()=>preview[0].visible,dispose}
}
