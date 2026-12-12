import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {createTouchContacts} from '../client/touch-controls.js'
import {createTouchField,touchCamera} from '../client/touch-camera.js'
import {positionOverhead} from '../client/overhead-view.js'

function device(){
  let timer,enabled=true
  const events=[]
  const target={setAttribute(){},removeAttribute(){}}
  const callbacks={
    ready:()=>enabled,
    press(c,e){events.push([c.action,e.clientX,e.clientY])},
    release(c){events.push(['release',c.action])},
    point(e){return e.clientX>=0&&e.clientX<400},
    clearPoint(cancel){events.push(['clear',cancel])},
    route(e){events.push(['route',e.clientX,e.clientY])},
    showWalk(){},
    camera(start){return point=>events.push(point?['camera',start,point]:['reset'])},
  }
  const contacts=createTouchContacts(callbacks)
  const field=createTouchField(contacts,callbacks,{
    setTimeout(fn,ms){assert.ok(ms<=100);timer=fn;return 0},
    clearTimeout(){timer=null},
  })
  const down=(pointerId,clientX,clientY,timeStamp=0)=>field.start(target,{type:'pointerdown',pointerId,clientX,clientY,timeStamp})
  const move=(pointerId,clientX,clientY)=>field.drag({type:'pointermove',pointerId,clientX,clientY})
  const end=(pointerId,timeStamp=100,type='pointerup')=>field.end({type,pointerId,timeStamp})
  const reset=()=>{field.reset();contacts.reset()}
  const walk=()=>{contacts.start('walk',target,{pointerId:7});contacts.end({pointerId:7,type:'pointerup'})}
  return {contacts,down,move,end,reset,resize:field.cancel,walk,events,hold:()=>timer?.(),disable:()=>{enabled=false}}
}

test('a tap shoots once on lift at its original pixel, a hold starts before lift and tracks',()=>{
  const {contacts,down,move,end,events,hold}=device()
  down(1,180,205)
  assert.deepEqual(events,[])
  move(1,210,198);end(1,42);hold();end(1,50,'lostpointercapture')
  assert.deepEqual(events,[['fire',180,205],['clear',false],['release','fire']])
  down(1,240,313);hold()
  assert.equal(contacts.held('fire'),true)
  move(1,-3,41);end(1)
  assert.deepEqual(events.slice(3),[['fire',240,313],['clear',true],['release','fire']])
  assert.equal(contacts.held('fire'),false)
})

test('a second finger takes the field without pressing fire, even through either lift order and a third contact',()=>{
  for(const lifted of [1,2]){
    const {contacts,down,move,end,hold,events}=device()
    down(1,111,200);move(1,112,201);down(2,212,201,35);hold()
    assert.equal(down(3,280,240),false)
    move(1,82,191)
    const other=3-lifted
    end(lifted);end(lifted,130,'lostpointercapture')
    move(other,252,220);end(other);end(3)
    assert.deepEqual(events,[['camera',{x:162,y:201,span:100},{x:147,y:196,span:Math.hypot(130,10)}]])
    assert.equal(contacts.held('fire'),false)
    down(1,123,118);end(1)
    assert.equal(events[1][0],'fire')
  }
})

test('only a clean short two-finger tap resets camera, and a canceled gesture cannot replay a pending shot',()=>{
  const {down,move,end,hold,events,reset,disable}=device()
  down(1,120,205);down(2,240,205);move(2,241,207);end(2);end(1)
  assert.deepEqual(events,[['reset']])
  down(1,120,205);down(2,240,205);end(2);end(1,450)
  down(1,120,205);down(2,240,205);end(1,20,'pointercancel');end(2)
  down(1,120,205);end(1,20,'lostpointercapture');hold()
  down(1,120,205);reset();hold();end(1)
  down(1,120,205);down(2,240,205);reset();move(1,82,80);end(1);end(2)
  down(1,120,205);disable();hold();end(1)
  assert.deepEqual(events,[['reset']])
})

test('a deliberate hold followed by another finger immediately releases fire and clears the queued pixel',()=>{
  const {contacts,down,move,end,hold,events}=device()
  down(1,130,230);hold();down(2,216,230,160)
  assert.equal(contacts.held('fire'),false)
  move(1,87,211);end(1);end(2)
  assert.deepEqual(events.slice(0,3),[['fire',130,230],['clear',true],['release','fire']])
  assert.deepEqual(events.slice(3).map(e=>e[0]),['camera'])
})

test('rotation clears the old projection and can never reinterpret a surviving touch as fire',()=>{
  const {contacts,down,move,end,hold,events,resize}=device()
  down(1,130,230);resize();hold();end(1)
  down(1,130,230);down(2,230,230);resize();move(2,275,210);end(2);end(1)
  assert.deepEqual(events,[])
  down(1,130,230);hold();resize();end(1)
  assert.equal(contacts.held('fire'),false)
  assert.deepEqual(events,[['fire',130,230],['clear',true],['release','fire']])
})

test('Walk remains armed during a pinch and only the next distinct tap plots a destination',()=>{
  const {contacts,down,move,end,hold,events,walk}=device()
  walk();down(1,125,270);hold();down(2,250,270);move(2,300,285)
  end(1);end(2)
  assert.equal(contacts.plotting,true)
  down(1,134,259);hold();end(1)
  assert.equal(contacts.plotting,false)
  assert.deepEqual(events.map(e=>e[0]),['camera','route','clear'])
  assert.deepEqual(events[1],['route',134,259])
  walk();down(1,133,201);walk();end(1)
  assert.deepEqual(events.map(e=>e[0]),['camera','route','clear'])
})

test('pinching at a point preserves its projected position in the real north-up camera and respects pan and zoom limits',()=>{
  for(const [width,height,scale] of [[390,844,1],[844,390,1],[980,622,1.4]]){
    const rect={width,height,left:11,top:23}
    const owner={x:3,y:2,z:-4},look={x:.2,z:-.13}
    const start={x:rect.left+width*.53,y:rect.top+height*.44,span:123}
    const next={x:start.x-11,y:start.y+17,span:157}
    const camera=new THREE.PerspectiveCamera()
    const target=new THREE.Vector3()
    const toNdc=point=>new THREE.Vector2(2*(point.x-rect.left)/width-1,1-2*(point.y-rect.top)/height)
    const ray=new THREE.Raycaster()
    positionOverhead(camera,owner,width/height,look,scale)
    ray.setFromCamera(toNdc(start),camera)
    ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-owner.y-.75),target)
    const project=touchCamera(start,rect,look,1,scale)
    const frame=project(next)
    positionOverhead(camera,owner,width/height,frame,scale*frame.zoom)
    const screen=target.project(camera)
    assert.ok(Math.hypot(screen.x-toNdc(next).x,screen.y-toNdc(next).y)<1e-6)
    const close=project({...next,span:4000}),far=project({...next,span:1})
    assert.equal(close.zoom,.74);assert.equal(far.zoom,1.52)
    for(const span of [20,90,400,4000]){
      const p=project({x:0,y:0,span})
      assert.ok(Math.abs(Math.hypot(p.x,p.z)-p.zoom*Math.min(6.65,6*width/height))<1e-6)
    }
    assert.deepEqual(project(next),frame,'the same fingers produce the same frame independently of intervening moves')
  }
})
