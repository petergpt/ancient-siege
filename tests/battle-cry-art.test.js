import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {createCryArt,wardBreak} from '../client/cry-art.js'
import {createCryAudio} from '../client/cry-audio.js'
import {overheadFieldState,addOverheadAllies} from '../client/overhead-visibility.js'
import {heightAt} from '../game/map.js'

function fixture(){
  const scene=new T.Scene(),held=new T.Scene(),art=createCryArt(scene,held)
  const camera=new T.PerspectiveCamera(72,16/9),heldCamera=new T.PerspectiveCamera(57,16/9)
  const owner={id:'p0',kind:'player',team:0,hp:100,deaths:0,x:0,y:0,z:0}
  const unit={id:'ally',kind:'creep',team:0,type:'melee',hp:70,x:0,y:0,z:-4,yaw:0}
  const state={phase:'live',matchId:'a',observerId:owner.id,players:[owner],creeps:[unit],time:1}
  const scope={ownerId:owner.id,povId:owner.id,epoch:1,receivedAt:0}
  const draw=(time,opt={})=>{
    state.time=time
    scope.receivedAt=time*1000
    art.draw({state,owner,scope,now:scope.receivedAt,actors:new Map(),camera,heldCamera,
      projection:true,seen:()=>true,...opt})
    return [scene,held].map(root=>{
      const m=root.children[0]
      if(!m.visible)return null
      const n=m.geometry.drawRange.count
      assert(n>0&&n%3===0)
      return ['position','color'].map(key=>{
        const a=m.geometry.getAttribute(key),values=a.array.slice(0,n*a.itemSize)
        assert(values.every(Number.isFinite))
        return values
      })
    })
  }
  return {art,scene,held,owner,unit,state,draw}
}

test('a visible ward can break early once, never on expiry, death or a missing sample',()=>{
  const prev={kind:'creep',team:0,until:4,time:2,now:100}
  const e={kind:'creep',team:0,hp:70}
  assert.equal(wardBreak(prev,e,2.1,200),2.1)
  assert.equal(wardBreak({...prev,until:2.1},e,2.1,200),null)
  for(const row of [{hp:0},{team:1},{kind:'player'},{deaths:1},{guardUntil:4},{rushUntil:4}])
    assert.equal(wardBreak(prev,{...e,...row},2.1,200),null)
  for(const [time,now] of [[1,200],[2.1,99],[2.1,380],[2.5,201]])
    assert.equal(wardBreak(prev,e,time,now),null)
  assert.equal(wardBreak({...prev,until:undefined,broken:1.95},e,2.1,200),1.95)
  assert.equal(wardBreak({...prev,until:undefined,broken:1.5},e,2.1,200),null)
})

test('the first-person edges and single world batch clear on loss of sight, stale projection and changed POV',()=>{
  const {art,owner,unit,draw,scene,held}=fixture()
  owner.guardUntil=unit.guardUntil=4
  assert(draw(1).every(Boolean))
  const covered=draw(1.05,{seen:()=>false})
  assert(!covered[0]&&covered[1])
  delete unit.guardUntil
  assert.equal(draw(1.10)[0],null)
  unit.guardUntil=4
  assert(draw(1.15,{overhead:true})[0])
  assert.deepEqual(draw(1.17,{overhead:true,projection:false}),[null,null])
  assert.deepEqual(draw(1.19,{now:1800}),[null,null])
  assert.deepEqual(draw(1.20,{scope:null}),[null,null])
  assert.deepEqual(draw(1.21,{scope:{ownerId:'other',povId:'p0',receivedAt:1210}}),[null,null])
  assert.equal(scene.children.length,1)
  assert.equal(held.children.length,1)
  assert(scene.children[0].material.depthTest)
  art.dispose()
  assert.equal(scene.children.length+held.children.length,0)
})

test('shards use a current visible body and stop immediately if it disappears',()=>{
  const {unit,draw,state}=fixture()
  unit.guardUntil=4;draw(1)
  delete unit.guardUntil
  assert(draw(1.08)[0])
  state.creeps=[]
  assert.equal(draw(1.12)[0],null)
  state.creeps=[unit]
  assert.equal(draw(1.16)[0],null)
  unit.guardUntil=4;draw(1.2)
  state.matchId='b';delete unit.guardUntil
  assert.equal(draw(1.24)[0],null)
})

test('a cached rival creep dropping a status cannot trigger a speculative break',()=>{
  const {unit,draw}=fixture()
  unit.team=1;unit.guardUntil=4
  assert(draw(1)[0])
  delete unit.guardUntil
  assert.equal(draw(1.05)[0],null)
})

test('a fresh owner block between snapshots draws once even when no ward frame arrived',()=>{
  const {draw}=fixture()
  const events=[{type:'guard_block',actor:'p0',target:'p0',t:1.04}]
  draw(1)
  assert(draw(1.05,{events})[1])
  assert(draw(1.10,{events})[1])
  assert.equal(draw(1.55,{events})[1],null)
  assert.equal(fixture().draw(1.05,{events})[1],null)
  assert.equal(draw(1.60,{events:[{...events[0],target:'ally',t:1.60}]})[1],null)
})

test('reduced motion fixes every mark and shard while the regular artwork moves',()=>{
  for(const key of ['rushUntil','guardUntil']){
    const {owner,unit,draw}=fixture()
    owner[key]=unit[key]=key==='rushUntil'?3:4
    const a=draw(1.01,{still:true}),b=draw(1.11,{still:true})
    assert.deepEqual(a,b)
    assert.notDeepEqual(draw(1.14),draw(1.17))
    delete owner[key];delete unit[key]
    const lost=draw(1.21,{still:true})
    if(key==='guardUntil')assert(lost.every(Boolean))
    assert.deepEqual(lost,draw(1.28,{still:true}))
  }
})

test('recorded playback uses its own clock and still checks sight',()=>{
  const {unit,draw}=fixture()
  unit.rushUntil=3
  assert(draw(1,{scope:null,replay:true})[0])
  assert.equal(draw(1.2,{scope:null,replay:true,seen:()=>false})[0],null)
  assert.equal(draw(3,{scope:null,replay:true})[0],null)
})

test('overhead projection excludes private timestamps, missed rival sight and map-only allies',()=>{
  const at=(x,z)=>({x,z,y:heightAt(x,z)})
  const here=at(-46,-82),there=at(-30,-70)
  const owner={...here,id:'p0',kind:'player',team:0,hp:100,deaths:0,pitch:0,yaw:Math.atan2(16,-12)}
  const row={...there,id:'wave',kind:'creep',type:'melee',team:1,hp:60,guardUntil:7,cryLockUntil:12}
  const s={matchId:'a',phase:'live',tick:320,time:5,observerId:owner.id,players:[owner],creeps:[row],effects:[],structures:[],field:[]}
  const proof=new WeakSet()
  const project=(overrides={})=>overheadFieldState(s,owner.id,{eye:{...owner,y:owner.y+1.62,fov:78,aspect:1.8},
    now:110,receivedAt:100,ownView:true,groundArtSight:()=>true,opaqueAt:()=>false,cryBodies:proof,...overrides})
  const shown=project().creeps[0]
  assert.equal(shown.guardUntil,7)
  assert.equal(shown.cryLockUntil,undefined)
  assert(proof.has(shown))
  const unseen=project({opaqueAt:()=>true}).creeps[0]
  assert.equal(unseen.guardUntil,undefined)
  assert(!proof.has(unseen))
  assert.equal(project({now:270}).creeps[0].guardUntil,undefined)
  row.team=0
  const mapOnly=project({groundArtSight:()=>false})
  addOverheadAllies(mapOnly,s,s,null,110,100,()=>true)
  assert.equal(mapOnly.creeps[0].guardUntil,undefined)
  assert(!proof.has(mapOnly.creeps[0]))
})

test('command sounds are personal and centered, with bounded wave chatter and independent self impact',()=>{
  const routes=[],notes=[]
  const cries=createCryAudio((...args)=>{routes.push(args);return true},(...args)=>notes.push(args),()=>{})
  const send=(id,e)=>cries.play({id,t:2,actor:'p0',type:'guard_block',target:'c',x:5,z:8,...e},'p0')
  send(1,{actor:'p1'});send(2,{type:'battle_cry',kind:'other'})
  assert.equal(routes.length,0)
  send(3,{type:'battle_cry',kind:'rush'})
  send(3,{type:'battle_cry',kind:'rush'})
  send(4,{type:'battle_cry',kind:'guard'})
  send(5);send(6);send(7,{target:'p0'})
  assert.equal(routes.length,4)
  assert(routes.every(([bus,origin])=>bus==='equipment'&&origin===null))
  assert(routes[2][3]<routes[3][3])
  for(const hz of [175,310,1303,155])assert(notes.some(note=>note[2]===hz))
  cries.reset();send(1)
  assert.equal(routes.length,5)
})
