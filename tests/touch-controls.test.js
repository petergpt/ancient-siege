import test from 'node:test'
import assert from 'node:assert/strict'
import {createTouchControls,createTouchContacts,touchStick} from '../client/touch-controls.js'
import {createOverheadPointer,createOverheadPress} from '../client/overhead-input.js'

function contacts(extra={}){
  const actions=[]
  const pad=createTouchContacts({
    press(c,e){actions.push(['press',c.action,e.pointerId])},
    release(c,e){actions.push(['release',c.action,e.pointerId])},
    look(dx,dy){actions.push(['look',dx,dy])},
    moving(active){actions.push(['move',active])},
    ...extra,
  })
  function start(action,id,x=0,y=0){
    const target={
      style:{setProperty(){},removeProperty(){}},setAttribute(){},removeAttribute(){},
      getBoundingClientRect(){return {left:0,top:0,width:100,height:100}},
    }
    return pad.start(action,target,{pointerId:id,clientX:x,clientY:y})
  }
  const drag=(pointerId,clientX,clientY)=>pad.drag({pointerId,clientX,clientY})
  const end=(pointerId,type='pointerup')=>pad.end({pointerId,type})
  return {actions,pad,start,drag,end}
}

test('desktop with a fine pointer and no touch hardware registers no handlers or markup',()=>{
  const doc={defaultView:{navigator:{maxTouchPoints:0},matchMedia:()=>({matches:false})}}
  assert.equal(createTouchControls({ownerDocument:doc},{}),null)
})

test('overhead uses the exact absolute contact, with no second-finger or recycled-id takeover',()=>{
  const points=[],clears=[],presses=[]
  const {pad,start,drag,end,actions}=contacts({
    point(e){points.push([e.clientX,e.clientY]);return true},
    clearPoint(cancelled){clears.push(cancelled)},
    press(c){presses.push(c)},
  })
  start('move',1,50,10)
  assert.ok(start('field',2,410,75))
  const edge=presses[0]
  assert.equal(edge.action,'fire')
  assert.equal(pad.owns(edge),true)
  assert.equal(pad.owns('Mouse0'),false)
  assert.equal(start('field',3,200,200),false)
  drag(3,230,210)
  drag(2,409.5,62.25)
  assert.deepEqual(points,[[410,75],[409.5,62.25]])
  end(2)
  assert.equal(pad.held('fire'),false)
  assert.equal(pad.held('forward'),true)
  start('field',2,331,136)
  assert.equal(pad.owns(edge),false)
  assert.equal(pad.owns(presses[1]),true)
  end(2,'pointercancel')
  end(2,'lostpointercapture')
  assert.deepEqual(clears,[false,true])
  assert.deepEqual(actions,[['move',true],['release','fire',2],['release','fire',2]])
})

test('leaving the overhead canvas, losing capture and resetting cannot leave a pending press',()=>{
  const clears=[]
  const {pad,start,drag,end,actions}=contacts({
    point:e=>e.clientX>=0,clearPoint:cancelled=>clears.push(cancelled),
  })
  assert.equal(start('field',10,-1,90),false)
  start('field',11,160,50);drag(11,-2,40);drag(11,40,40);end(11)
  assert.equal(pad.held('fire'),false)
  start('field',12,200,40);end(12,'lostpointercapture')
  start('field',13,175,90);pad.reset();end(13)
  assert.deepEqual(clears,[true,true,true])
  assert.deepEqual(actions,[['press','fire',11],['release','fire',11],['press','fire',12],['release','fire',12],['press','fire',13]])
})

test('a quick overhead tap survives one receipt gap at its original pixel, never a flash or cancel',()=>{
  const owner={id:'p',team:0,deaths:0,hp:100,weapon:'rifle',slot:'primary'}
  const receipt={matchId:'m',phase:'live',observerId:owner.id,time:5,tick:320}
  const submitted={...receipt,tick:322}
  const pointer=createOverheadPointer(),queue=createOverheadPress()
  const {pad,start,drag,end}=contacts({
    point(e){
      pointer.place(e.clientX,e.clientY,{left:0,top:0,width:400,height:300})
      return pointer.present
    },
    clearPoint(cancelled){pointer.reset();if(cancelled)queue.clear()},
    press(c){queue.press(c,pointer.point,receipt,owner,10)},
  })
  start('field',1,300,75);drag(1,180,80);end(1)
  assert.equal(pointer.present,false)
  const edge=queue.take(submitted,owner,45)
  assert.deepEqual([edge.x,edge.y],[.5,.5])
  assert.equal(pad.owns(edge.code),false)
  assert.equal(queue.take(submitted,owner,46),null)
  start('field',2,300,75);end(2,'pointercancel')
  assert.equal(queue.take(submitted,owner,47),null)
  start('field',3,300,75);end(3)
  assert.equal(queue.take(submitted,{...owner,flashUntil:7},48),null)
})

test('Walk takes a single destination without firing and can be cancelled by stick, button or menu',()=>{
  const choices=[],routes=[]
  const {pad,start,drag,end,actions}=contacts({
    point:()=>true,clearPoint(){},showWalk:armed=>choices.push(armed),
    route:e=>routes.push([e.clientX,e.clientY]),
  })
  function walk(){start('walk',1);assert.equal(pad.held('walk'),false);end(1)}
  walk();walk();assert.equal(pad.plotting,false)
  walk();start('move',2,50,50);drag(2,45,10);end(2)
  assert.equal(pad.plotting,false)
  walk();pad.reset()
  assert.equal(pad.plotting,false)
  walk();start('field',3,340,135);drag(3,140,45)
  assert.equal(start('field',4,354,220),false)
  end(3)
  assert.deepEqual(routes,[[340,135]])
  assert.deepEqual(choices,[true,false,true,false,true,false,true,false])
  assert.deepEqual(actions,[['move',true],['move',false]])
  start('field',5,350,130)
  assert.equal(start('walk',6),false)
  assert.equal(pad.held('fire'),true)
})

test('stick has a quiet center, proportional strafe and full-speed diagonals',()=>{
  assert.equal(touchStick(0,0,50),null)
  assert.equal(touchStick(3,4,50),null)
  assert.ok(Math.abs(touchStick(28.25,0,50).mx-.5)<1e-8)
  const {mx,mz}=touchStick(160,-160,50)
  assert.equal(mx,mz)
  assert.ok(Math.abs(Math.hypot(mx,mz)-1)<1e-8)
  assert.ok(touchStick(-11,20,50).mz<0)
})

test('two thumbs can move and drag the pressed trigger independently, with no duplicate release',()=>{
  const {actions,pad,start,drag,end}=contacts()
  assert.ok(start('move',1,50,50))
  drag(1,50,10)
  assert.equal(pad.held('forward'),true)
  assert.ok(start('fire',2,420,230))
  assert.equal(start('fire',3),false)
  assert.equal(start('reload',2),false)
  drag(3,0,0);end(3)
  assert.equal(pad.held('fire'),true)
  drag(2,435,225)
  drag(1,80,20)
  assert.ok(pad.axes.mx>0&&pad.axes.mz>0)
  end(2);end(2)
  assert.equal(pad.held('fire'),false)
  assert.equal(pad.held('right'),true)
  drag(1,50,52);end(1)
  assert.equal(pad.axes,null)
  assert.deepEqual(actions,[['move',true],['press','fire',2],['look',15,-5],['release','fire',2],['move',false]])
})

test('swiping an empty field can never fire, and a canceled swipe cannot steer a new touch',()=>{
  const {actions,pad,start,drag,end}=contacts()
  start('look',5,50,10)
  drag(5,80,20)
  end(5)
  drag(5,2,2)
  start('look',5,200,10)
  drag(5,190,11)
  pad.reset()
  end(5)
  assert.deepEqual(actions,[['look',30,10],['look',-10,1]])
})

test('opening retains the held stick only, and a menu or lost focus neutralizes every contact',()=>{
  const {actions,pad,start,drag,end}=contacts()
  start('move',1,50,15)
  start('interact',2);start('fire',3)
  start('scope',4);end(4)
  assert.ok(pad.held('scope'))
  pad.reset(true)
  assert.equal(pad.held('scope'),false)
  assert.equal(pad.held('interact'),false)
  assert.equal(pad.held('fire'),false)
  assert.equal(pad.axes.mz,1)
  drag(1,80,50)
  assert.ok(pad.axes.mx>0)
  const count=actions.length
  pad.reset()
  drag(1,50,13);end(1);end(2);end(3)
  assert.equal(pad.axes,null)
  assert.equal(actions.length,count)
  assert.ok(start('fire',3))
  assert.ok(pad.held('fire'))
})

test('scope toggles with taps while an interaction stays held only while pressed',()=>{
  const {pad,start,end}=contacts()
  start('scope',1);end(1)
  assert.ok(pad.held('scope'))
  start('scope',2);end(2)
  assert.equal(pad.held('scope'),false)
  start('interact',7)
  assert.ok(pad.held('interact'))
  end(7)
  assert.equal(pad.held('interact'),false)
})

test('a utility tap selects its own slot and throws once, while Recall uses the full hold',()=>{
  const {actions,pad,start,end}=contacts()
  start('utility2',4);end(4)
  assert.deepEqual(actions,[['press','utility2',4],['press','throw',4],['release','utility2',4]])
  start('recall',3)
  assert.ok(pad.held('recall'))
  end(3)
  assert.equal(pad.held('recall'),false)
})
