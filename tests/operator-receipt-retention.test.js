import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot,snapshotFrame} from '../game/core.js'
import {heightAt} from '../game/map.js'
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js'

const at=(entity,x,z)=>Object.assign(entity,{x,z,y:heightAt(x,z),yaw:0,pitch:0})
const self=(s,p)=>s.players.find(row=>row.id===p.id)
function setup(){
  const g=createGame({mode:'practice',seed:92143});g.phase='live';g.time=16
  const [owner,ally]=g.players, enemy=g.players[5]
  at(owner,0,3);at(ally,0,4);at(enemy,0,-1)
  let serial=0
  const view=()=>self(snapshot(g,owner.id),owner)
  function lane(hidden=false){
    const target=at({id:'wave-'+ ++serial,kind:'creep',team:1,lane:'mid',type:'melee',hp:10,maxHp:10},0,0)
    owner.yaw=hidden?Math.PI:0
    g.creeps.push(target)
    assert.equal(g.damage(target,10,ally),10)
    return target
  }
  return {g,owner,ally,enemy,view,lane}
}

test('same-tick flurry keeps the newest operator and unchanged last four payout records, with original wallet IDs and amounts',()=>{
  const {g,owner,ally,enemy,view,lane}=setup()
  g.damage(enemy,100,owner,'rifle')
  const operator=view().engagementReceipts[0]
  g.time+=1/64
  const lanes=[]
  for(let i=0;i<7;i++){
    lane(i%2===0)
    const receipts=view().engagementReceipts
    lanes.push(receipts.at(-1))
    assert.deepEqual(receipts,[operator,...lanes.slice(-4)])
    assert.equal(new Set(receipts.map(r=>r.creditId)).size,receipts.length)
    assert.ok(receipts.length<=5)
  }
  // Duplicate damage attempt and repeated projections create no further records.
  const before=structuredClone(view().engagementReceipts),count=g.eventCount
  g.damage(enemy,100,owner,'rifle')
  assert.deepEqual(view().engagementReceipts,before)
  assert.deepEqual(view().engagementReceipts,before)
  assert.equal(g.eventCount,count)
  for(const r of view().engagementReceipts){
    const e=g.events.find(e=>e.id===r.creditId)
    assert.equal(e.actor,owner.id);assert.equal(e.delta,r.delta)
    if(r.kind==='lane')assert.deepEqual(Object.keys(r).sort(),['at','creditId','delta','kind','teamAward'])
  }
  assert.equal(owner.credits,3000+120+7*15);assert.equal(ally.credits,3000+7*15)
  g.time=20
  assert.deepEqual(view().engagementReceipts,[operator,...lanes.slice(-4)])
  g.time=20+1/64
  assert.deepEqual(view().engagementReceipts,lanes.slice(-4))
  g.time+=1/64
  assert.equal(view().engagementReceipts,undefined)
})

test('latest operator replaces an older pin on the same tick, including a capped assist or fallback credit with no ledger ID',()=>{
  for(const role of ['assist','credit']){
    const {g,owner,ally,enemy,view,lane}=setup()
    owner.credits=6000
    g.damage(enemy,100,owner,'rifle')
    const older=view().engagementReceipts[0]
    for(let i=0;i<5;i++)lane()
    const other=g.players[6];at(other,0,-1)
    g.damage(other,5,owner,'rifle')
    const finisher=role==='assist'?ally:g.structures.find(b=>b.team===owner.team&&b.type==='tower')
    g.damage(other,95,finisher)
    const latest=view().engagementReceipts.at(-1)
    assert.equal(latest.at,older.at);assert.equal(latest.role,role)
    assert.equal(latest.delta,0);assert.equal(latest.creditId,undefined)
    assert.equal(latest.target,other.id);assert.equal(older.target,enemy.id)
    for(let i=0;i<6;i++)lane()
    const rows=view().engagementReceipts
    assert.equal(rows.length,5)
    assert.deepEqual(rows.filter(r=>r.kind==='operator'),[latest])
    assert.deepEqual(rows.slice(1).map(r=>r.unitId),['wave-8','wave-9','wave-10','wave-11'])
  }
})

test('private pin survives same-seat reconnect and allied spectating; other seats never inherit it and authoritative correction removes it',()=>{
  const {g,owner,ally,enemy,view,lane}=setup()
  g.damage(enemy,100,owner,'rifle');const pin=view().engagementReceipts[0]
  for(let i=0;i<6;i++)lane()
  const expected=view().engagementReceipts
  function scoped(viewer,frame=snapshotFrame(g)){
    return snapshot(g,viewer.id,frame)
  }
  function receiver(){
    const wire=createWireEncoder()
    let last=null
    return (s,reset=false)=>{
      const packet=JSON.parse(JSON.stringify(encodeState(wire,s,reset)))
      last=packet.type==='state'?packet.state:applyStateDelta(last,packet.delta)
      return last
    }
  }
  const ownerWire=receiver(),allyWire=receiver(),enemyWire=receiver()
  const frame=snapshotFrame(g)
  assert.deepEqual(self(ownerWire(scoped(owner,frame)),owner).engagementReceipts,expected)
  assert.equal(self(allyWire(scoped(ally,frame)),owner).engagementReceipts,undefined)
  assert.equal(self(enemyWire(scoped(enemy,frame)),owner).engagementReceipts,undefined)
  assert.deepEqual(self(ownerWire(scoped(owner),true),owner).engagementReceipts,expected)
  // Observing a living ally permits that camera, not the ally's private wallet receipts.
  ally.hp=0;ally.spectating=owner.id
  const observing=allyWire(scoped(ally))
  assert.equal(observing.observerId,owner.id)
  assert.equal(self(observing,owner).engagementReceipts,undefined)
  assert.ok(!self(observing,ally).engagementReceipts?.some(r=>r.creditId===pin.creditId))
  // A corrected earlier clock never publishes a receipt from its future.
  g.time=pin.at-1/64
  assert.equal(self(ownerWire(scoped(owner)),owner).engagementReceipts,undefined)
  assert.equal(self(ownerWire(scoped(owner),true),owner).engagementReceipts,undefined)
  g.time=pin.at+4+1/64
  assert.equal(self(ownerWire(scoped(owner)),owner).engagementReceipts,undefined)
  assert.equal(self(allyWire(scoped(ally),true),owner).engagementReceipts,undefined)
})

test('a fresh owner state with only lane payouts stays at the original bound',()=>{
  const {view,lane}=setup()
  for(let i=0;i<10;i++)lane()
  assert.deepEqual(view().engagementReceipts.map(r=>r.unitId),['wave-7','wave-8','wave-9','wave-10'])
})
