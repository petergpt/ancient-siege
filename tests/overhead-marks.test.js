import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createOverheadMarks} from '../client/overhead-marks.js'
import {createOverheadView,positionOverhead} from '../client/overhead-view.js'
import {overheadFieldState,addOverheadAllies} from '../client/overhead-visibility.js'
import {heightAt} from '../game/map.js'

const at=(x,z)=>({x,y:heightAt(x,z),z})
const owner={id:'p0',kind:'player',team:0,deaths:1,hp:87,connected:true,...at(-9.76,12.09),yaw:0,pitch:-.2}
const pose={...owner,overhead:true,overheadOwnView:true,seatId:owner.id}
const creep={id:'ally',kind:'creep',type:'melee',team:0,hp:44,...at(-9.76,8.09)}
const rival={...creep,id:'rival',team:1,x:-10.1}
const item={id:'lane-ammo-5',kind:'pickup',type:'ammo',charge:1,...at(-8.31,8.09)}
const loose={id:'gear',kind:'drop',weapon:'rifle',ends:18,...at(-8.8,8.5)}
const state={observerId:owner.id,matchId:'m',time:17,tick:207,phase:'live',players:[owner],
  structures:[],creeps:[creep,rival],field:[item],effects:[loose]}
const eye={...owner,y:owner.y+1.62,fov:72,aspect:16/9}
const filtered=(s,ray=()=>true,age=1)=>overheadFieldState(s,owner.id,{eye,now:age,receivedAt:0,
  ownView:true,opaqueAt:()=>false,groundArtSight:ray,inOverheadFrame:()=>true})

test('only present ground-visible lane bodies and items can supply marks, with distinct shapes on either side',()=>{
  const depth=new T.DepthTexture(1,1),camera=new T.PerspectiveCamera(31,1,.18,180)
  positionOverhead(camera,owner,16/9)
  const {mesh,update,dispose}=createOverheadMarks(depth),g=mesh.geometry
  assert.equal(mesh.material.uniforms.submitted.value,depth)
  assert(!mesh.material.depthTest&&!mesh.material.depthWrite&&!mesh.visible)
  function sample(field,team=0){
    update(camera,field,team,1280,720)
    assert.equal(mesh.visible,g.instanceCount>0)
    return Array.from({length:g.instanceCount},(_,i)=>g.attributes.mark.getX(i))
  }
  const field=filtered(state)
  assert.deepEqual(sample(field),[0,0,1,-1])
  assert.deepEqual(sample(field,1),[0,0,-1,1])
  assert.deepEqual(sample(filtered(state,undefined,300)),[0,0,1,-1])
  assert.deepEqual(sample(filtered(state,undefined,500)),[])
  const hidden=filtered(state,()=>false)
  const mapCopy={...hidden,creeps:hidden.creeps.slice()}
  addOverheadAllies(mapCopy,state,state,null,100,0,()=>true)
  assert.equal(mapCopy.creeps.length,1)
  assert.deepEqual(sample(hidden),[])
  const smoke={kind:'smoke',id:'veil',burst:true,radius:4,ends:20,x:owner.x,y:eye.y,z:owner.z-2}
  assert.deepEqual(sample(filtered({...state,effects:[loose,smoke]})),[])
  assert.deepEqual(sample(filtered({...state,time:19,field:[],creeps:[]})),[])
  assert.deepEqual(sample({...field,field:[{...item,kind:'neutral'}],creeps:[{...creep,hp:0},{...creep,x:900}],effects:[{...loose,kind:'eye'}]}),[])
  dispose();depth.dispose()
})

test('cover hints use the displayed position, camera depth margin and current pixel scale',()=>{
  const camera=new T.PerspectiveCamera(31,1,.18,180),m=createOverheadMarks(null)
  for(const [width,height,zoom] of [[720,450,.8],[1920,1080,1.3]]){
    positionOverhead(camera,owner,width/height,null,zoom)
    m.update(camera,{field:[],effects:[],creeps:[creep]},0,width,height)
    const a=m.mesh.geometry.attributes.anchor
    const center=new T.Vector3(creep.x,creep.y+.78,creep.z).project(camera)
    assert(Math.abs(a.getX(0)-center.x)<1e-6&&Math.abs(a.getY(0)-center.y)<1e-6)
    assert(a.getZ(0)<(center.z+1)/2)
    assert(a.getW(0)>0)
    assert.equal(m.mesh.material.uniforms.pixel.value.y,1/height)
  }
  m.dispose()
})

test('covered silhouettes reach the frame edge and never point to offscreen bodies',()=>{
  const camera=new T.PerspectiveCamera(31,1,.18,180),m=createOverheadMarks(null)
  positionOverhead(camera,owner,16/9)
  for(const axis of ['x','y'])for(const edge of [-1,1])for(const gap of [.01,-.01]){
    const center=new T.Vector3(owner.x,owner.y+.78,owner.z).project(camera)
    center[axis]=edge*(1-gap)
    center.unproject(camera)
    m.update(camera,{field:[],effects:[],creeps:[{...creep,x:center.x,y:center.y-.78,z:center.z}]},0,1280,720)
    assert.equal(m.mesh.visible,gap>0)
    if(gap>0){
      const a=m.mesh.geometry.attributes.anchor
      assert(Math.abs((axis==='x'?a.getX(0):a.getY(0))-edge*(1-gap))<1e-6)
    }
  }
  m.dispose()
})

test('covered silhouettes survive a quiet HUD, stay out of the camera pick and expire with sight',t=>{
  t.mock.method(performance,'now',()=>1000)
  let target=null,reads=0
  const passes=[],world=new T.Scene()
  const inspect=scene=>passes.push(!!scene.getObjectByName('Covered ground marks')?.visible)
  const renderer={extensions:{has:()=>false},getDrawingBufferSize:v=>v.set(1280,720),getRenderTarget:()=>target,
    setRenderTarget(t){target=t},clear(){},compile:inspect,render:inspect,
    readRenderTargetPixels(t,x,y,w,h,bytes){reads++;bytes.fill(255)}}
  const v=createOverheadView(renderer)
  v.prepare();assert.deepEqual(passes,[true,false])
  positionOverhead(v.camera,pose,16/9)
  function draw({s=state,display=pose,age=0,cloud=false,field=filtered(state),pick=false}={}){
    passes.length=0
    v.draw(world,s,owner,pick,performance.now()-age,()=>inspect(world),cloud,display,field)
    assert.deepEqual(passes.slice(0,2),[false,false])
    return passes.at(-1)
  }
  assert(draw({age:250}));assert.equal(v.aim(.3,.4,state,owner),null)
  for(const patch of [{observerId:'p2'},{phase:'assembly'},{result:{}},{delayed:true},{paused:true},
    {players:[{...owner,deaths:2}]},{players:[{...owner,flashUntil:18}]}])assert(!draw({s:{...state,...patch}}))
  for(const patch of [{focusedHud:true},{tooltips:false},{focusedHud:true,tooltips:false}]){
    const display={...pose,...patch}
    assert(draw({display}))
    assert(!draw({display,cloud:true}))
    assert(!draw({display,age:500}))
    assert(!draw({display,field:filtered(state,()=>false)}))
  }
  for(const patch of [{overheadOwnView:false},{seatId:'p2'},{deathView:{}}])
    assert(!draw({display:{...pose,...patch}}))
  for(const patch of [{matchId:'x'},{tick:1},{observerId:'p2'}])assert(!draw({field:{...filtered(state),...patch}}))
  assert(!draw({age:500}));assert(!draw({cloud:true}));assert(!draw({field:null}))
  assert(draw({pick:true}));assert.equal(reads,0)
  v.aim(.3,.4,state,owner)
  assert.equal(reads,1);assert.equal(passes.at(-1),false)
  v.dispose()
})
