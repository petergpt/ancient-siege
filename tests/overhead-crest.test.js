import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createOverheadCrest} from '../client/overhead-crest.js'
import {createOverheadView,positionOverhead} from '../client/overhead-view.js'

const owner={id:'p0',kind:'player',team:0,deaths:1,hp:87,connected:true,x:-75.74,y:2,z:-25.06}
const pose={...owner,x:owner.x+.4,y:owner.y+.65,yaw:0,overhead:true,seatId:owner.id}
const state={observerId:owner.id,matchId:'m',time:17,tick:207,phase:'live',players:[owner],structures:[]}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} vs ${b}`)

test('the crest tracks the displayed torso, heading, stance and zoom with camera-space clearance',()=>{
  const camera=new T.PerspectiveCamera(31,1,.18,180),depth=new T.DepthTexture(1,1)
  const crest=createOverheadCrest(depth),m=crest.mesh.material,u=m.uniforms
  assert.equal(u.submitted.value,depth)
  assert(!m.depthWrite&&!m.depthTest&&m.transparent)
  assert.equal(crest.mesh.geometry.index.count,6)
  const colors=[]
  for(const [width,height,zoom,crouched,team] of [[1280,720,1,false,0],[720,450,1.4,true,1],[420,260,.8,false,1]]){
    positionOverhead(camera,pose,width/height,{x:4,z:-2},zoom)
    crest.update(camera,{...owner,crouched,team},pose,width,height)
    assert(crest.mesh.visible)
    const stance=crouched?.73:1
    const p=new T.Vector3(pose.x,pose.y+.93*stance,pose.z).project(camera)
    near(u.place.value.x,p.x);near(u.place.value.y,p.y)
    near(u.place.value.z*width,u.place.value.w*height)
    assert(u.heading.value.y>.98)
    assert(u.shoulder.value>0)
    for(const [key,h,margin] of [['head',1.57,.49],['chest',1.16,.79],['waist',.77,1.04]]){
      const q=new T.Vector3(pose.x,pose.y+h*stance,pose.z).applyMatrix4(camera.matrixWorldInverse)
      const center=q.clone().applyMatrix4(camera.projectionMatrix)
      q.z+=margin;q.applyMatrix4(camera.projectionMatrix)
      near(u[key].value.x,(center.x+1)/2);near(u[key].value.y,(center.y+1)/2)
      near(u[key].value.z,(q.z+1)/2)
      assert(u[key].value.z<(center.z+1)/2)
    }
    colors.push(u.mantle.value.clone())
    crest.update(camera,owner,{...pose,yaw:Math.PI/2},width,height)
    assert(u.heading.value.x>.99)
  }
  assert.notDeepEqual(colors[0],colors[1])
  crest.update(camera,owner,{...pose,yaw:NaN},720,450);assert(!crest.mesh.visible)
  crest.dispose();depth.dispose()
})

function fixture(){
  const world=new T.Scene(),passes=[]
  let target=null,reads=0
  function record(scene,action){
    const mark=scene.getObjectByName('Local cover crest')
    passes.push({action,target,visible:!!mark?.visible,depth:mark?.material.uniforms.submitted.value})
  }
  const renderer={extensions:{has:()=>false},getDrawingBufferSize:v=>v.set(1280,720),getRenderTarget:()=>target,
    setRenderTarget(t){target=t},clear(){},compile(s){record(s,'prepare')},render(s){record(s,'render')},
    readRenderTargetPixels(t,x,y,w,h,bytes){reads++;bytes.fill(255)}}
  const overhead=createOverheadView(renderer)
  positionOverhead(overhead.camera,pose,16/9)
  function draw(receipt=state,me=owner,display=pose,control=false){
    passes.length=0
    overhead.draw(world,receipt,me,control,performance.now(),()=>record(world,'witness'),false,display)
    return passes.at(-1).visible
  }
  return {draw,passes,overhead,reads:()=>reads}
}

test('only the current living local seat can mark its position, even with no aim authority',()=>{
  const {draw,overhead,reads}=fixture()
  assert(draw())
  assert.equal(overhead.aim(.1,.1,state,owner),null);assert.equal(reads(),0)
  for(const patch of [{observerId:'p2'},{phase:'ended'},{result:{winner:0}},{delayed:true},{players:[]}]){
    assert.equal(draw({...state,...patch}),false)
  }
  for(const patch of [{id:'p2'},{hp:0},{connected:false},{team:1},{deaths:2},{flashUntil:18}]){
    assert.equal(draw({...state,players:[{...owner,...patch}]}),false)
  }
  for(const patch of [{seatId:'p2'},{overhead:false},{followCamera:{}},{deathView:{}}]){
    assert.equal(draw(state,owner,{...pose,...patch}),false)
  }
  assert.equal(draw(state,{...owner,hp:0}),false)
  assert.equal(draw(state,owner,null),false)
  assert(draw({...state,phase:'assembly'}))
  overhead.dispose()
})

test('the color overlay cannot enter the world, witnesses or cursor read and adds no readback',t=>{
  // The fake renderer submits and samples one frame. Keep its clock in
  // that frame even if a busy machine deschedules this test mid-assertion.
  t.mock.method(performance,'now',()=>500)
  const {draw,passes,overhead,reads}=fixture()
  overhead.prepare()
  assert.deepEqual(passes.map(p=>[p.action,p.visible]),[['prepare',true],['prepare',false]])
  assert(draw(state,owner,pose,true))
  assert.deepEqual(passes.map(p=>[p.action,p.visible]),[['render',false],['witness',false],['render',true]])
  assert.equal(passes[0].target,passes[1].target)
  assert.equal(passes[2].depth,passes[0].target.depthTexture)
  assert.equal(passes[2].target,null);assert.equal(reads(),0)
  overhead.aim(.05,0,state,owner)
  assert.equal(reads(),1);assert.equal(passes.at(-1).visible,false)
  assert.equal(passes.at(-1).target.width,1)
  overhead.dispose()
})
