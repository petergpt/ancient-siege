import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createGame,snapshot,snapshotFrame} from '../game/core.js'
import {heightAt} from '../game/map.js'
import {castCry,guardImpact} from '../game/battle-cry.js'
import {launchBolt} from '../game/bolt-flight.js'
import {tickSiege} from '../game/siege.js'
import {soleEscort} from '../game/tower-window.js'
import {seatPlayer} from '../server/protocol.js'
import {assaultMoments} from '../client/assault-moments.js'
import {guardBoard,battleCryReadout} from '../client/battle-cry-hud.js'
import {createEscortRing} from '../client/escort-ring.js'
import {createHeroBadges} from '../client/hero-badges.js'
import {towerReadout} from '../client/tower-feedback.js'
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js'
import {playWindow} from '../client/replay-player.js'

const variant='ancient-assault'
function setup(){
  const g=createGame({variant,mode:'private',seed:4427})
  const [p,q]=g.players
  for(const a of [p,q])seatPlayer(g,{playerId:a.id,ack:0},true)
  Object.assign(g,{phase:'live',time:0,tick:1600})
  tickSiege(g,0)
  const t=g.siegeLanes[1].mid.towers[0]
  const c=g.creeps.find(r=>r.team===0&&r.lane==='mid'&&r.type==='ranged')
  function at(d){
    const k=1-d/Math.hypot(t.x,t.z),x=t.x*k,z=t.z*k
    return {x,z,y:heightAt(x,z),yaw:Math.atan2(t.x-x,z-t.z),protectionUntil:-1}
  }
  Object.assign(p,at(18));Object.assign(q,at(20))
  Object.assign(c,at(13),{hp:48})
  g.creeps=[c];g.nextWave=Infinity;t.nextShot=Infinity
  const step=()=>{g.time+=1/64;g.tick++;tickSiege(g,1/64)}
  step()
  const read=(a=p)=>({...snapshot(g,a.id),variant})
  const tower=s=>s.structures.find(b=>b.id===t.id)
  return {g,p,q,t,c,at,read,tower,step}
}

test('only a nearby attacking owner sees the exact last eligible troop, and wire deltas remove it',()=>{
  const {g,p,t,c,at,read,tower}=setup(),s=read(),wire=createWireEncoder()
  assert.equal(tower(s).lastEscort,c.id)
  assert.match(towerReadout(s,s.players[0],()=>true).shield,/escort/i)
  const before=encodeState(wire,s).state
  const enemy=g.players[5]
  Object.assign(enemy,at(12))
  assert.equal(tower(read(enemy)).lastEscort,undefined)
  Object.assign(p,at(37));assert.equal(tower(read()).lastEscort,undefined)
  Object.assign(p,at(18),{flashUntil:1});assert.equal(tower(read()).lastEscort,undefined)
  p.flashUntil=0
  const other={...c,id:'other',lane:'top'}
  g.creeps.push(other)
  assert.equal(soleEscort(g,t),c)
  other.lane='mid'
  const packet=encodeState(wire,read())
  assert.equal(tower(packet.state??applyStateDelta(before,packet.delta)).lastEscort,undefined)
  other.hp=0
  assert.equal(soleEscort(g,t),c)
  Object.assign(c,at(16.01))
  assert.equal(soleEscort(g,t),undefined)
})

test('an actual lethal tower bolt stopped on the sole escort pairs the two players’ replay times',()=>{
  const {g,p,q,t,c,read,step}=setup()
  assert(castCry(g,p,'guard'))
  launchBolt(g,t,c,48)
  while(!p.lastCry.blocked){assert(g.time<1);step()}
  assert.equal(c.hp,48)
  const first=read(),saved=first.players[0].lastGuard.save
  assert.equal(saved.tick,g.tick)
  assert.equal(saved.damage,0)
  assert.equal(read(q).players[0].lastGuard,undefined)
  t.hp=12
  g.time+=1;g.tick+=64
  assert.equal(g.damage(t,100,q,'test'),12)
  const after=read()
  assert.equal(saved.damage,0)
  assert.equal(after.players[0].lastGuard.save.damage,12)
  assert.match(guardBoard(after,after.players[0],false),/Tower down/)
  assert.match(guardBoard(after,after.players[0],true),/Torre derribada/)
  assert.match(battleCryReadout(after,after.players[0],false,{cry:'C'}).announcement,/Tower down/)
  assert.equal(after.players[0].matchXp.moments,undefined)
  g.end({winner:0,reason:'test'})
  const manifest={matchId:'m',step:1/64,finalTick:g.tick,roster:[p,q]}
  const frame=snapshotFrame(g)
  for(const [i,a,b] of [[0,p,q],[1,q,p]]){
    const state={...snapshot(g,a.id,frame),variant}
    for(const es of [false,true]){
      const rows=assaultMoments(state,state.players[i],es).rows
      const clip=rows.find(r=>r.tick===saved.tick)
      assert.ok(clip.text.includes(b.callsign))
      assert.deepEqual(playWindow(manifest,{...clip,matchId:'m',owner:a.id}),{start:saved.tick-192,stop:g.tick})
    }
  }
})

test('only lethal blocks qualify, and only actual damage inside the clip counts',()=>{
  for(const reason of ['healthy','second','outside','late','handoff']){
    const {g,p,q,t,c,at,read}=setup()
    if(reason==='healthy')c.hp=49
    if(reason==='second')g.creeps.push({...c,id:'second'})
    if(reason==='outside')Object.assign(c,at(17))
    assert(castCry(g,p,'guard'))
    assert(guardImpact(g,{source:t,target:c,damage:48}))
    if(reason==='late'){
      g.time+=2;g.tick+=128
      const dealt=g.damage(t,100,q,'test')
      assert(dealt>0)
      g.time+=1/64;g.tick++
      g.damage(t,100,q,'test')
      assert.equal(read().players[0].lastGuard.save.damage,dealt)
    }else if(reason==='handoff'){
      const slot={playerId:p.id,ack:0,vacated:true}
      seatPlayer(g,slot,false);seatPlayer(g,slot,true)
      g.damage(t,100,q,'test')
      assert.equal(p._lastGuard,undefined)
      assert.equal(p._assaultMoments?.save,undefined)
    }else assert.equal(read().players[0].lastGuard.save,undefined)
  }
})

test('the ring drains in place during grace and immediately refills on return',()=>{
  const {t}=setup(),scene=new T.Scene(),ring=createEscortRing(scene)
  const color=scene.children[0].geometry.attributes.color
  const lit=()=>{let n=0;for(let i=6;i<1728;i+=12)if(color.getW(i)>.8)n++;return n}
  ring.show(t,null,10);assert.equal(lit(),144)
  ring.show({...t,graceUntil:12},null,10);assert.equal(lit(),72)
  const version=color.version
  ring.show({...t,graceUntil:12},null,10.01);assert.equal(color.version,version)
  ring.show(t,null,11);assert.equal(lit(),144)
  ring.dispose()
})

test('the shield is a depth-tested part of the existing badge, including at full HP',()=>{
  const {p,c}=setup(),batch=createHeroBadges(),camera=new T.PerspectiveCamera(70,1,.05,120)
  camera.position.set(p.x,p.y+1.6,p.z);camera.lookAt(c.x,c.y+1,c.z);camera.updateMatrixWorld()
  const model=new T.Group();model.position.copy(c);c.hp=c.maxHp
  for(const overhead of [true,false])for(const marked of [true,false]){
    batch.begin(camera,720,720,null,marked?c.id:null)
    assert.equal(batch.add(model,c,p,5,overhead,{time:1,structures:[],effects:[]}),marked)
    batch.finish()
    if(marked)assert.equal(batch.mesh.geometry.attributes.status.getZ(0),-1)
    assert.equal(batch.mesh.material.depthTest,true)
  }
  batch.dispose()
})

test('a defender gets a private replay spanning the clear and actual closure, cancelled by relief or a handoff',()=>{
  for(const branch of ['held','relief','handoff','lost']){
    const {g,t,c,step,read}=setup(),d=g.players[5],slot={playerId:d.id,ack:0}
    seatPlayer(g,slot,true)
    const start=g.tick
    assert.equal(g.damage(c,55,d,'test'),48)
    assert.equal(read(d).players[5].matchXp.moments,undefined)
    if(branch==='relief'){
      g.creeps.push({...c,id:'relief',hp:60});step();g.creeps=[]
    }
    if(branch==='handoff'){
      seatPlayer(g,{...slot,vacated:true},false);seatPlayer(g,slot,true)
    }
    if(branch==='lost')t.hp=0
    while(g.time<5)step()
    g.end({winner:0,reason:'test'})
    const state=read(d),rows=assaultMoments(state,state.players[5],false).rows
    const hold=rows.find(r=>r.text.includes('Shield restored'))
    assert.equal(!!hold,branch==='held')
    if(hold){
      const clip=playWindow({matchId:'m',step:1/64,finalTick:g.tick,roster:[d]},
        {...hold,matchId:'m',owner:d.id})
      assert(clip.start<=start&&clip.stop>=start+256)
    }
  }
})

test('teammates can review a save together even if the tower survives',()=>{
  const {g,p,q,t,c,read}=setup()
  assert(castCry(g,p,'guard'))
  assert(guardImpact(g,{source:t,target:c,damage:48}))
  const tick=g.tick
  g.tick+=32;g.time+=.5
  g.damage(t,40,q,'fixture')
  assert(t.hp>0)
  g.end({winner:1,reason:'test'})
  for(const [i,a,b] of [[0,p,q],[1,q,p]]){
    const s=read(a)
    assert(assaultMoments(s,s.players[i],false).rows.some(row=>row.tick===tick&&row.text.includes(b.callsign)))
  }
})

test('a shared wave replay needs two committed escorts at the same troop and a hit from that group',async()=>{
  const {replyToOrder}=await import('../game/squad-orders.js')
  for(const branch of ['wave','hero','elsewhere','declined','unrelated']){
    const {g,p,q,t,c,read,at}=setup()
    assert(replyToOrder(g,p,{call:0,answer:'rally',lane:'mid',rally:c.wave}))
    assert(replyToOrder(g,q,{call:read(q).squadCall.call,answer:branch==='declined'?'decline':'join'}))
    if(branch==='elsewhere')Object.assign(q,at(30))
    const source=branch==='hero'?q:branch==='unrelated'?{...c,wave:c.wave+1}:c
    assert(g.damage(t,20,source,'fixture')>0)
    assert.equal(read(q).players[1].matchXp.moments,undefined)
    g.end({winner:0,reason:'test'})
    for(const [i,a,b] of [[0,p,q],[1,q,p]]){
      const s=read(a)
      const row=assaultMoments(s,s.players[i],false).rows.find(row=>row.text.includes('Wave 1 with '+b.callsign))
      assert.equal(!!row,['wave','hero'].includes(branch))
      if(row)assert.equal(row.tick,g.tick)
    }
  }
})
