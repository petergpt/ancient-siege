import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createVisibleFlights,createOverheadExchange} from '../client/overhead-exchange.js'
import {overheadGroundSight} from '../client/overhead-visibility.js'
import {heightAt} from '../game/map.js'

const owner={id:'p0',team:0,hp:100,deaths:0,x:-46,z:-82,y:heightAt(-46,-82),yaw:Math.PI,pitch:0}
const packet=(tick=64)=>({phase:'live',matchId:'test',observerId:owner.id,tick,time:tick/64,structures:[],effects:[]})
const bolt=x=>({kind:'bolt',type:'bolt',id:'visible-bolt-1',team:1,x,y:1,z:0,launchCue:'creep_shot'})
const open=()=>true
function probe(){
  const flights=createVisibleFlights()
  return (x,{tick=64,age=0,received=(tick-64)*1000/64,epoch=1,allows=open,player=owner,row={},state={}}={})=>{
    const rows=[]
    flights.sample({...packet(tick),effects:x===null?[]:[{...bolt(x),...row}],...state},
      player,epoch,received+age,received,allows,(at,tail,team)=>rows.push({at,tail,team}))
    return rows
  }
}

test('a live point grows a taper only along witnessed travel and never overshoots or invents an impact',()=>{
  const show=probe()
  assert.deepEqual(show(0),[{at:{x:0,y:1,z:0},tail:null,team:1}])
  const halfway=show(2,{tick:68,age:31.25})[0]
  assert.equal(halfway.at.x,1)
  assert.ok(halfway.tail.x>0&&halfway.tail.x<1)
  assert.equal(show(2,{tick:68,age:100})[0].at.x,2)
  assert.deepEqual(show(2,{tick:68,age:101}),[])
  assert.deepEqual(show(null,{tick:72}),[])
  assert.equal(show(3,{tick:76})[0].tail,null)
})
test('blocked samples, handoffs, lost focus and time discontinuities cut the trail immediately',()=>{
  for(const change of [{allows:null},{allows:()=>false},{allows:()=>undefined},{age:-1},{age:101},
    {player:{...owner,hp:0}},{player:{...owner,flashUntil:5}},{player:{...owner,connected:false}},
    {state:{observerId:'other'}},{state:{phase:'assembly'}},{state:{paused:true}},{state:{result:{}}}]){
    const show=probe();show(0)
    assert.deepEqual(show(1,{tick:67,...change}),[])
    assert.equal(show(2,{tick:70})[0].tail,null)
  }
  for(const change of [{epoch:2},{tick:72},{received:150},{state:{matchId:'new'}},{player:{...owner,deaths:1}},
    {row:{id:'visible-bolt-2'}},{row:{team:0}},{allows:p=>p.x!==0},{allows:p=>p.x!==.5},{allows:p=>p.x!==.25}]){
    const show=probe();show(0)
    const p=show(1,{tick:68,age:31.25,...change})[0]
    assert.equal(p.at.x,1);assert.equal(p.tail,null)
  }
})
test('full replay records and malformed points never become a participant flight',()=>{
  for(const row of [{id:'bolt:tower:1'},{id:'visible-bolt-0'},{type:'other'},{toX:0},{ends:2},{active:false},
    {kind:'drop'},{team:8},{x:NaN},{y:undefined}])assert.deepEqual(probe()(0,{row}),[])
})
test('both actual ground eyes, opaque scenery and smoke veto a flight, independently of the hidden camera turn',()=>{
  const state=packet(),eye={...owner,y:owner.y+1.72,yaw:owner.yaw+Math.PI}
  const p={x:-42,y:heightAt(-42,-79)+1,z:-79}
  for(const art of [undefined,()=>false,o=>o.y===eye.y,o=>o.y!==eye.y]){
    assert.equal(overheadGroundSight(state,owner,eye,art)(p),false)
  }
  const allows=overheadGroundSight(state,owner,eye,open)
  assert.equal(allows(p),true)
  state.effects.push({...p,kind:'smoke',burst:true,radius:4,ends:5})
  assert.equal(allows(p),false)
})
test('the exchange uses one bounded depth-tested color pass, with a steady point and no chips under reduced motion',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),art=createOverheadExchange(scene)
  const state=packet(),mesh=scene.children[0]
  assert.equal(mesh.material.depthTest,true);assert.equal(mesh.material.depthWrite,false)
  state.effects=Array.from({length:120},(_,i)=>({...bolt(i),id:'visible-bolt-'+(i+1)}))
  for(const reduced of [false,true]){
    art.begin(state,owner,1,10,10,open,camera,reduced)
    art.contact(owner,{durationSeconds:.12,elapsedSeconds:.03});art.finish()
    assert.equal(mesh.visible,true)
    assert.equal(mesh.geometry.drawRange.count,32*24+(reduced?0:48))
    assert.ok(mesh.geometry.drawRange.count<mesh.geometry.attributes.position.count)
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite))
  }
  art.clear();assert.equal(mesh.visible,false)
  art.dispose();assert.equal(scene.children.length,0)
})
