import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {LANDMARKS,WATER_HEIGHT,heightAt} from '../game/map.js'
import {bellRules} from '../game/river-bell.js'
import {bellPhase,createBellChimes,createRiverBell} from '../client/river-bell-view.js'
import {playRiverBell} from '../client/river-bell-audio.js'

const p={id:'p0',hp:100,deaths:0,connected:true}
const site=side=>LANDMARKS.find(x=>x.kind==='rune'&&x.side===side)
const bell={...site('top'),opens:120,closes:145,launch:150,progress:0,team:-1,winner:-1}
const state=(time,change={})=>({matchId:'game',phase:'live',time,observerId:p.id,riverBell:{...bell,...change}})
const won={team:0,winner:0,progress:4,wonAt:124}

test('the public sign previews, opens and resolves, leaving no stale boundary or engine marker',()=>{
  for(const [time,phase] of [[104.99,null],[105,'preview'],[119.99,'preview'],[120,'open'],[144.99,'open'],[145,null]])
    assert.equal(bellPhase(state(time)),phase)
  assert.equal(bellPhase(state(121,{contested:true})),'contest')
  assert.equal(bellPhase(state(149.99,won)),'won')
  assert.equal(bellPhase(state(150,won)),null)
  assert.equal(bellPhase({...state(123),phase:'ended'}),null)
  assert.equal(bellPhase({...state(123),riverBell:null}),null)
})
test('opening and completion chime exactly once across fresh adjacent pictures, including a contest',()=>{
  const c=createBellChimes(),poll=(t,extra)=>c.sample(state(t,extra),p,1,t*1000+15,t*1000)
  assert.equal(poll(119.95),null);assert.equal(poll(120),'open')
  assert.equal(poll(120),null);assert.equal(poll(120.05),null)
  assert.equal(poll(123.95,{team:0,progress:3.95,contested:true}),null)
  assert.equal(poll(124,won),'won');assert.equal(poll(124.04,won),null)
  assert.equal(poll(123.95,{team:0,progress:3.95}),null)
  assert.equal(poll(124,won),null)
  c.clear();assert.equal(poll(124.05,won),null)
})
test('a late, muted-by-scope or replayed public transition is consumed without a delayed note',()=>{
  for(const change of [{player:{...p,deaths:1}},{player:{...p,hp:0}},{player:{...p,flashUntil:127}},
    {epoch:2},{epoch:null},{at:120450},{received:null},{received:120051},{state:{...state(120),matchId:'other'}},
    {state:{...state(120),paused:true}},{state:{...state(120),observerId:'p2'}}]){
    const c=createBellChimes()
    c.sample(state(119.95),p,1,119960,119950)
    const {player=p,epoch=1,at=120050,received=120000,state:s=state(120)}=change
    assert.equal(c.sample(s,player,epoch,at,received),null)
    assert.equal(c.sample(state(120.1),p,1,120115,120100),null)
  }
  for(const wonAt of [122,124.2,undefined]){
    const c=createBellChimes();c.sample(state(123.95),p,1,123960,123950)
    assert.equal(c.sample(state(124,{...won,wonAt}),p,1,124020,124000),null)
  }
})
test('both mapped sites use the actual capture radius, clear water, preserve cursor depth and retire on launch',()=>{
  for(const lane of ['top','bottom']){
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(),heard=[]
    const view=createRiverBell(scene,cue=>heard.push(cue))
    const root=scene.getObjectByName('River Bell'),ring=scene.getObjectByName('River Bell boundary')
    const bellMesh=scene.getObjectByName('Suspended bronze bell')
    const b=site(lane)
    camera.position.set(b.x,24,b.z+17)
    function draw(time,extra={},motion=false){
      view.update(state(time,{...b,...extra}),p,1,time*1000+10,time*1000,camera,motion)
    }
    draw(119.95);const preview=ring.geometry.drawRange.count
    draw(120);assert.ok(ring.geometry.drawRange.count>preview)
    draw(120.1);assert.notEqual(bellMesh.rotation.z,0)
    draw(120.12,{},true);assert.equal(bellMesh.rotation.z,0)
    draw(123.95,{team:1,progress:3.999,contested:true})
    assert.ok(root.visible&&ring.visible)
    assert.equal(root.position.x,b.x);assert.equal(root.position.z,b.z)
    const g=ring.geometry,pos=g.attributes.position
    assert.ok(g.drawRange.count<=pos.count)
    let min=Infinity,max=-Infinity
    for(let i=0;i<g.drawRange.count;i++){
      const x=pos.getX(i),z=pos.getZ(i),r=Math.hypot(x-b.x,z-b.z)
      assert.ok(Math.abs(pos.getY(i)-Math.max(WATER_HEIGHT,heightAt(x,z))-.073)<.001)
      min=Math.min(min,r);max=Math.max(max,r)
    }
    assert.ok(min<bellRules.radius&&max>bellRules.radius)
    assert.ok(min>bellRules.radius-.5&&max<bellRules.radius+.11)
    scene.traverse(m=>{if(m.isMesh){assert.equal(m.material.depthWrite,false);assert.equal(m.material.depthTest,true)}})
    draw(124,won);assert.ok(root.visible&&!ring.visible)
    assert.deepEqual(heard,['open','won'])
    draw(150,won);assert.ok(!root.visible&&!ring.visible)
    view.dispose();assert.equal(scene.children.length,0)
  }
})
test('the completion answers the opening a fifth higher and all partials end within the mixer lifetime',()=>{
  const count=cue=>{
    const notes=[]
    playRiverBell({},cue,(...args)=>notes.push(args),()=>{})
    for(const [,wave,,,life,,at] of notes){assert.equal(wave,'sine');assert.ok(life+at<1.5)}
    return notes
  }
  const open=count('open'),win=count('won')
  assert.equal(open.length,6);assert.deepEqual(win.slice(0,6),open);assert.equal(win.length,12)
  assert.ok(Math.abs(win[7][3]/open[1][3]-1.5)<.005)
  assert.deepEqual(count('unknown'),[])
  playRiverBell(null,'open',assert.fail,assert.fail)
})
