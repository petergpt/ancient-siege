import test from 'node:test'
import assert from 'node:assert/strict'
import { equippedReadout, sightMode, localKnifeResult } from '../client/combat-readout.js'
import { WEAPONS } from '../game/combat.js'

const member = { id:'p4', hp:100, weapon:'rifle', slot:'primary', scoped:true, primary:{id:'rifle',mag:24,reserve:96} }
test('HUD uses an equipped authorized magazine and distinguishes dry, spare and reload',()=>{
  const record=(mag,reserve,reloadUntil,time)=>equippedReadout({...member,primary:{id:'rifle',mag,reserve},reloadUntil},time)
  assert.equal(record(1,0,0,10).state,'loaded')
  assert.equal(record(0,6,0,10).state,'reserve')
  assert.equal(record(0,0,0,10).state,'empty')
  const mid=record(0,6,10+WEAPONS.rifle.reload/2,10)
  assert.equal(mid.state,'reload')
  assert.ok(Math.abs(mid.reload.progress-.5)<1e-10)
  assert.equal(record(0,6,0,-2).state,'reserve')
  assert.equal(record(0,6,-1,-2).state,'reload')
  for(const p of [{...member,weapon:'knife'},{...member,hp:0},{...member,primary:null},{...member,primary:{id:'rifle'}},{...member,primary:{id:'smg',mag:1,reserve:5}}])assert.equal(equippedReadout(p,10).state,'unavailable')
})
test('scope glass only belongs to an aimed and drawn marksman',()=>{
  assert.equal(sightMode(member,10),'sights')
  assert.equal(sightMode({...member,weapon:'marksman'},10),'optic')
  assert.equal(sightMode({...member,weapon:'knife'},10),'knife')
  for (const p of [{...member, hp:0},{...member,weapon:'unknown'},{...member,reloadUntil:16},{...member,drawUntil:11},{...member,scoped:false}])assert.equal(sightMode(p,10),'hip')
})
test('the final fifth of each magazine warns without hiding loaded, reload or empty status',()=>{
  for(const {id,slot,mag} of Object.values(WEAPONS)){
    const read=(rounds,reloadUntil=0)=>equippedReadout({hp:100,weapon:id,slot,
      [slot]:{id,mag:rounds,reserve:0},reloadUntil},10)
    const low=Math.floor(mag/5)
    assert.equal(read(low+1).low,false)
    assert.equal(read(low).low,true)
    assert.equal(read(1).state,'loaded')
    assert.equal(read(1).low,true)
    assert.equal(read(1,11).low,false)
    assert.equal(read(0).low,false)
  }
})
test('knife feedback follows only a current owning seat and the disclosed contact bit',()=>{
  const owner={...member,weapon:'knife'},e={t:5,type:'knife_swing',actor:owner.id,weapon:'knife',hit:false}
  const s={events:[e],observerId:owner.id,time:5}
  assert.equal(localKnifeResult(s,owner),'miss')
  assert.equal(localKnifeResult({...s,events:[{...e,hit:true}]},owner),'hit')
  assert.equal(localKnifeResult({...s,observerId:'p1'},owner),null)
  assert.equal(localKnifeResult({...s,time:5.41},owner),null)
  assert.equal(localKnifeResult({...s,events:[{...e,hit:true,actor:'p1'}]},owner),null)
  assert.equal(localKnifeResult({...s,events:[{...e,hit:undefined}]},owner),null)
})
