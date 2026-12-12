import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot,snapshotFrame} from '../game/core.js'
import {castCry} from '../game/battle-cry.js'
import {launchBolt} from '../game/bolt-flight.js'
import {tickSiege} from '../game/siege.js'
import {tickBell} from '../game/river-bell.js'
import {heightAt} from '../game/map.js'
import {finalMoments} from '../game/assault-moments.js'
import {seatPlayer} from '../server/protocol.js'
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js'
import {assaultMoments} from '../client/assault-moments.js'
import {resultOverview} from '../client/result-presentation.js'
import {playWindow} from '../client/replay-player.js'
import {delayedObserverView} from './observer-harness.js'

const dt=1/64
function scene(){
  const variant='ancient-assault',g=createGame({variant,mode:'private',seed:4422})
  const p=g.players[0],slot={playerId:p.id,ack:0}
  seatPlayer(g,slot,true)
  Object.assign(g,{phase:'live',time:0,tick:1600})
  tickSiege(g,0)
  const tower=g.siegeLanes[1].mid.towers[0]
  const c=g.creeps.find(c=>c.team===0 && c.lane==='mid' && c.type==='ranged')
  g.creeps=[c]
  g.nextWave=Infinity
  const step=(tick=tickSiege)=>{g.time+=dt;g.tick++;tick(g,dt)}
  const read=()=>snapshot(g,p.id).players[0].matchXp
  const describe=es=>assaultMoments({phase:g.phase,variant},{matchXp:read()},es)?.rows
  const end=()=>g.end({winner:0,reason:'test'})
  function at(d){
    const f=1-d/Math.hypot(tower.x,tower.z),x=tower.x*f,z=tower.z*f
    return {x,z,y:heightAt(x,z),yaw:Math.atan2(tower.x-x,z-tower.z),protectionUntil:-1}
  }
  function reconnect(replace=false){
    seatPlayer(g,{...slot,vacated:replace},false)
    seatPlayer(g,{...slot,rejoining:!replace},true)
  }
  return {g,p,tower,c,step,read,describe,end,at,reconnect}
}

test('Guard keeps the strongest count from one call and seeks the actual last block',()=>{
  const {g,p,tower,c,at,step,read,describe,end,reconnect}=scene()
  Object.assign(p,at(10));Object.assign(c,at(11))
  assert(castCry(g,p,'guard'))
  assert.equal(p._assaultMoments,undefined)
  reconnect()
  launchBolt(g,tower,p,28)
  while(!p.lastCry.blocked){assert(g.time<1);step()}
  assert.equal(p._assaultMoments.guard.amount,1)
  assert.equal(read().moments,undefined)
  launchBolt(g,tower,c,48)
  while(!p.lastCry || p.lastCry.blocked<2){
    assert(g.time<2)
    step()
  }
  const best={kind:'guard',at:g.time,tick:g.tick,amount:2}
  assert.deepEqual(p._assaultMoments.guard,best)
  g.time=20;g.tick+=1280
  assert(castCry(g,p,'guard'))
  launchBolt(g,tower,p,28)
  while(!p.lastCry.blocked){assert(g.time<22);step()}
  for(let i=0;i<800;i++)g.emit('wave',{wave:i})
  end()
  assert.deepEqual(read().moments.find(r=>r.kind==='guard'),best)
  assert.match(describe(false).find(r=>r.tick===best.tick).text,/blocked 2 bolts/)
  assert.match(describe(true).find(r=>r.tick===best.tick).text,/bloqueó 2 proyectiles/)
  const manifest={matchId:'game',step:dt,finalTick:g.tick,roster:[{id:p.id}]}
  assert.deepEqual(playWindow(manifest,{...best,matchId:'game',owner:p.id}),
    {start:best.tick-192,stop:best.tick+128})
})

test('the actual rushing caster reaches and damages the tower after a reconnect',()=>{
  const {g,p,tower,c,step,read,describe,end,reconnect}=scene()
  while(Math.hypot(c.x-tower.x,c.z-tower.z)>21){assert(g.time<40);step()}
  Object.assign(p,{x:c.x,y:c.y,z:c.z,yaw:Math.atan2(tower.x-c.x,c.z-tower.z)})
  assert(castCry(g,p,'rush'))
  assert.equal(p._assaultMoments,undefined)
  reconnect()
  while(tower.hp===tower.maxHp){assert(g.time<c.rushUntil);step()}
  const hit={kind:'rush',lane:'mid',tier:1,at:g.time,tick:g.tick}
  assert.deepEqual(p._assaultMoments.rush,hit)
  assert.equal(read().moments,undefined)
  const wire=createWireEncoder(),before=encodeState(wire,snapshot(g,p.id)).state
  end()
  const frame=snapshotFrame(g)
  const packet=encodeState(wire,snapshot(g,p.id,frame))
  const final=packet.state??applyStateDelta(before,packet.delta)
  assert.deepEqual(final.players[0].matchXp.moments,[hit])
  assert.match(describe(false)[0].text,/Rush.*Mid tower T1/)
  assert.match(describe(true)[0].text,/Carga.*torre central T1/)
  for(const es of [false,true]){
    const html=resultOverview({...final,variant:'ancient-assault'},final.players[0],{},es,
      {esc:String,clock:String,icon:()=>''})
    assert(html.includes('data-play-tick="'+hit.tick+'"'))
    assert(html.includes((es?'Ver jugada':'Watch play')+' · '+hit.at+' · '+describe(es)[0].text))
  }
  for(const other of ['p1','p5'])assert(!snapshot(g,other,frame).players[0].matchXp)
  assert(!JSON.stringify(delayedObserverView(g,frame)).includes('"moments"'))
})

test('a tower hit alone cannot identify a successful Rush',()=>{
  for(const reason of ['inside','outside','expired','other','unseen','draw','flight','handoff','shield']){
    const {g,p,tower,c,at,reconnect}=scene()
    Object.assign(c,at(reason==='inside'?15:19))
    Object.assign(p,at(20))
    if(reason==='flight')launchBolt(g,c,tower,10)
    if(reason==='draw')c.windupEnd=g.time+.5
    assert(castCry(g,p,'rush'))
    if(reason==='handoff')reconnect(true)
    if(reason==='unseen')p.yaw+=Math.PI
    g.time=reason==='expired'?3:1
    Object.assign(c,at(reason==='outside'||reason==='shield'?19:10))
    if(reason==='outside')tower.graceEnd=4
    const source=reason==='other'?{...c,id:'other'}:c
    const dealt=g.damage(tower,10,source)
    assert.equal(dealt,reason==='shield'?0:10,reason)
    assert.equal(p._assaultMoments?.rush,undefined,reason)
  }
})

test('a replacement cannot inherit a later Guard impact or earlier Bell credit',()=>{
  const {g,p,tower,c,at,step,reconnect,end,read}=scene()
  g.time=120;step(tickBell)
  Object.assign(p,{x:g.riverBell.x,z:g.riverBell.z})
  while(g.riverBell.winner<0){assert(g.time<125);step(tickBell)}
  assert.equal(p._assaultMoments.bell.lane,'top')
  Object.assign(p,at(10));Object.assign(c,at(10))
  assert(castCry(g,p,'guard'))
  launchBolt(g,tower,c,48)
  reconnect(true)
  while(c.guardUntil){assert(g.time<127);step()}
  assert.equal(c.hp,c.maxHp)
  end()
  assert.deepEqual(read().moments,[])
})

test('only present living winners receive the Bell play at settlement, even without a later engine',()=>{
  const {g,p,step,read,describe,end}=scene()
  g.time=240;step(tickBell)
  const b=g.riverBell
  for(const q of g.players.slice(0,6))Object.assign(q,{bot:false,x:b.x,z:b.z})
  for(let i=0;i<64;i++)step(tickBell)
  assert(b.contested)
  assert.equal(p._assaultMoments,undefined)
  g.players[5].x+=6
  g.players[2].hp=0
  g.players[3].connected=false
  for(let i=0;i<255;i++)step(tickBell)
  assert.equal(p._assaultMoments,undefined)
  g.players[4].x+=6
  step(tickBell)
  const won={kind:'bell',lane:'bottom',at:g.time,tick:g.tick}
  assert.deepEqual(g.players[1]._assaultMoments.bell,won)
  for(const q of g.players.slice(2,6))assert.equal(q._assaultMoments,undefined)
  end()
  assert.deepEqual(read().moments,[won])
  assert.match(describe(false)[0].text,/River Bell.*South/)
  assert.match(describe(true)[0].text,/campana.*Sur/)
})

test('three slots preserve the Ancient and stronger support, merging a coincident promotion into Rush',()=>{
  const kinds=['ancient','fracture','tower','bell','rush','escort','aid','guard','finish']
  const book=Object.fromEntries(kinds.map((kind,i)=>[kind,{kind,at:i,tick:100+i}]))
  book.level={kind:'level',level:4,at:4,tick:104}
  assert.deepEqual(finalMoments({_assaultMoments:book}),[book.ancient,{...book.rush,level:4},book.aid])
})
