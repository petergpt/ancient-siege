import assert from 'node:assert/strict'
import test from 'node:test'
import {createGame,setInput,snapshot,snapshotFrame} from '../game/core.js'
import {tickCombat,tickReinforcements} from '../game/combat.js'
import {AID,botAidOrders,tickAid} from '../game/field-aid.js'
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js'
import {readInput,seatPlayer} from '../server/protocol.js'
import {delayedObserverView} from './observer-harness.js'
import {aidHint,aidHud,aidMessage} from '../client/field-aid.js'

function scene(){
  const g=createGame({mode:'private',variant:'ancient-assault',seed:110})
  Object.assign(g,{phase:'live',time:10,tick:640,combatPulse:0})
  const [p,q,r,,,enemy]=g.players
  for(const a of [p,q,r,enemy])seatPlayer(g,{playerId:a.id,ack:0},true)
  const view=a=>snapshot(g,a.id)
  const send=(a,b,revision=view(a).fieldAid.members[b.id]?.revision??0,extra={})=>
    setInput(g,a.id,readInput({seq:a.input.seq+1,fieldAid:{target:b.id,revision},...extra},g.options.variant))
  const tick=()=>{g.tick++;g.time+=1/64;tickCombat(g,1/64,false)}
  return {g,p,q,r,enemy,view,send,tick}
}

test('only a validated Assault target and current seat revision reach the simulation',()=>{
  const {g,p,q}=scene()
  for(const fieldAid of [null,'p1',[],{},...[
    [null,0],[1,0],['p11',0],['p1 ',0],['p1',-1],['p1',1.1],['p1','0'],['p1',Infinity],['p1',null]
  ].map(([target,revision])=>({target,revision}))]){
    assert.equal(readInput({seq:1,fieldAid},'ancient-assault'),null)
    assert.equal(setInput(g,p.id,{seq:1,fieldAid}),false)
  }
  assert.deepEqual(readInput({seq:1,fieldAid:{target:q.id,revision:2,actor:'p6',cost:0}},'ancient-assault').fieldAid,
    {target:q.id,revision:2})
  for(const variant of ['regular','tower-race','lane-camp','loadout']){
    assert.deepEqual(readInput({seq:1,fieldAid:{}},variant),readInput({seq:1},variant))
    g.options.variant=variant
    assert.equal(snapshot(g,p.id).fieldAid,undefined)
  }
})

test('first valid purchase wins a race, charges exactly once and leaves both inventories and refundable gear intact',()=>{
  const {g,p,q,r,view,send,tick}=scene()
  assert(setInput(g,p.id,{seq:1,buy:['heavy']}));tick()
  assert.equal(p.credits,2500)
  const gear=JSON.stringify([p.primary,p.sidearm,p.utility,q.primary,q.sidearm,q.utility])
  assert(send(p,q));assert(send(r,q));tick();tick()
  assert.equal(p.credits,1600);assert.equal(r.credits,3000)
  assert.equal(view(p).fieldAid.receipt.status,'sent');assert.equal(view(r).fieldAid.receipt.status,'changed')
  assert.deepEqual(view(p).fieldAid.members[q.id],{revision:2,held:true,actor:p.id})
  assert.equal(JSON.stringify([p.primary,p.sidearm,p.utility,q.primary,q.sidearm,q.utility]),gear)
  assert.equal(g.events.filter(e=>e.type==='field_aid').length,1)
  assert(setInput(g,p.id,{seq:3,refund:true}));tick()
  assert.equal(p.credits,2100)
  assert.equal(p.sidearm.id,'pistol')
  assert.equal(view(q).fieldAid.members[q.id].held,true)
})

test('self, opposing, absent, stale, underfunded, fallen sender and paused orders never debit',()=>{
  for(const reason of ['self','opposing','absent','stale','funds','dead','paused','ended','assembly']){
    const {g,p,q,enemy,send,tick}=scene()
    if(reason==='absent')q.connected=false
    if(reason==='funds')p.credits=AID.price-1
    if(reason==='dead')p.hp=0
    if(reason==='paused')g.paused=true
    if(['ended','assembly'].includes(reason))g.phase=reason
    const before=p.credits
    assert(send(p,reason==='self'?p:reason==='opposing'?enemy:q,reason==='stale'?9:undefined))
    tick()
    assert.equal(p.credits,before,reason)
    assert(!g.events.some(e=>e.type==='field_aid'),reason)
  }
})

test('a kit survives death and the fountain, requires quiet after both firing and damage, then heals once',()=>{
  const {g,p,q,enemy,view,send,tick}=scene()
  const prior=view(p).fieldAid.members[q.id].revision
  assert(send(p,q));tick()
  Object.assign(q,{x:37,z:74,protectionUntil:-1})
  g.damage(q,1000,enemy,'rifle')
  assert.equal(q.hp,0);tickAid(g)
  assert(view(q).fieldAid.members[q.id].held)
  g.time=q.respawnAt;tickReinforcements(g,1/64)
  q.hp=50;tickAid(g);assert.equal(q.hp,50)
  Object.assign(q,{x:37,z:74,hp:71,lastDamaged:g.time-10,lastFired:g.time-10})
  tickAid(g);assert.equal(q.hp,71)
  q.hp=70;q.lastFired=g.time;g.time+=3.99;tickAid(g);assert.equal(q.hp,70)
  q.lastDamaged=g.time;g.time+=3.99;tickAid(g);assert.equal(q.hp,70)
  g.time+=.02;tickAid(g);assert.equal(q.hp,100)
  q.hp=50;tickAid(g);assert.equal(q.hp,50)
  assert.equal(g.events.filter(e=>e.type==='field_aid_heal').length,1)
  const readyAt=view(p).fieldAid.members[q.id].readyAt
  assert.equal(readyAt,g.time+60)
  g.time=readyAt-.1;assert(send(p,q));tick()
  assert.equal(view(p).fieldAid.receipt.status,'changed')
  g.time=readyAt;assert(send(p,q,prior));tick()
  assert.equal(view(p).fieldAid.receipt.status,'changed')
  assert(send(p,q));tick()
  assert.equal(view(p).fieldAid.receipt.status,'sent')
})

test('friendly roster updates and durable sponsor acceptance survive wire deltas, with no opposing or observer disclosure',()=>{
  const {g,p,q,r,enemy,view,send,tick}=scene()
  const encoder=createWireEncoder()
  const old=encodeState(encoder,view(p)).state
  assert(send(p,q));tick()
  const next=applyStateDelta(old,encodeState(encoder,view(p)).delta)
  assert.equal(next.fieldAid.receipt.status,'sent')
  assert.equal(old.fieldAid.members[q.id].held,undefined)
  assert.equal(view(q).fieldAid.receipt,undefined)
  assert.equal(view(r).fieldAid.members[q.id].held,true)
  const slot={playerId:p.id,ack:p.input.seq}
  seatPlayer(g,slot,false);seatPlayer(g,slot,true)
  assert.equal(view(p).fieldAid.receipt.inputSeq,slot.ack)
  Object.assign(q,{x:37,z:74,hp:40});tickAid(g)
  const frame=snapshotFrame(g)
  for(const a of [p,q])assert.deepEqual(snapshot(g,a.id,frame).events.filter(e=>e.type.startsWith('field_aid')).map(e=>e.type),
    ['field_aid','field_aid_heal'])
  assert(!view(r).events.some(e=>e.type.startsWith('field_aid')))
  const other=snapshot(g,enemy.id,frame)
  assert.equal(other.fieldAid.members[q.id],undefined)
  assert.doesNotMatch(JSON.stringify(other),/field_aid|field aid|"_aid/)
  assert.doesNotMatch(JSON.stringify(delayedObserverView(g,frame)),/fieldAid|field_aid|field aid|"_aid/)
})

test('a replacement cannot inherit sponsor credit or confirm an old gift to a changed seat',()=>{
  const {g,p,q,r,view,send,tick}=scene()
  const replace=a=>{
    seatPlayer(g,{playerId:a.id,ack:a.input.seq,vacated:true},false)
    seatPlayer(g,{playerId:a.id,ack:a.input.seq},true)
  }
  const revision=view(p).fieldAid.members[r.id].revision
  replace(r);assert(send(p,r,revision));tick()
  assert.equal(view(p).fieldAid.receipt.status,'changed')
  assert(send(p,q));tick();replace(p)
  assert.equal(view(p).fieldAid.receipt,undefined)
  assert.equal(view(q).fieldAid.members[q.id].actor,undefined)
  assert(!view(q).events.some(e=>e.type==='field_aid'))
  Object.assign(q,{x:37,z:74,hp:40});tickAid(g)
  assert.equal(q.hp,70)
  assert.equal(view(q).events.find(e=>e.type==='field_aid_heal').sameSponsor,false)
  assert(!view(p).events.some(e=>e.type==='field_aid_heal'))
  assert.equal(p._assaultMoments?.aid,undefined)
})

test('bots choose an injured ally, preserve their reserve and never volunteer a richer human wallet',()=>{
  const {g,p,q,tick}=scene()
  const donor=g.players[3]
  donor.primary={id:'rifle',mag:24,reserve:96}
  Object.assign(q,{x:37,z:74,hp:42,lastDamaged:g.time})
  p.credits=6000;donor.credits=2699
  botAidOrders(g);assert(!donor.input.fieldAid)
  donor.credits++;donor.input.seq++
  botAidOrders(g)
  assert.equal(donor.input.fieldAid.target,q.id)
  assert(!p.input.fieldAid)
  tick();assert.equal(donor.credits,1800);assert(q._aid)
})

test('the owner sees a quiet countdown, payout and localized source, never a spectator prompt',()=>{
  const {g,p,q,view,send,tick}=scene()
  assert(send(p,q));tick()
  Object.assign(q,{x:37,z:74,hp:40,lastFired:g.time-1})
  assert.match(aidHud(view(q),q,false),/\+30 in 3 s/)
  assert.equal(aidHud({...view(q),observerId:p.id},q,true),'')
  g.time+=3;tickAid(g)
  assert.equal(aidHud(view(q),q,true),'Botiquín +30 PV')
  const e=view(p).events.find(e=>e.type==='field_aid_heal')
  assert.match(aidMessage(e,p,false,()=>q.name),/healed .*30 HP/)
  assert.match(aidMessage(e,q,true,()=>p.name),/Ayuda de .*30 PV/)
  g.time+=3
  assert.equal(aidHud(view(q),q,false),'')
})

test('the fountain hint uses the bound key and needs a real unserved ally and spendable balance',()=>{
  const {g,p,q,enemy,view,send,tick}=scene()
  p.primary={id:'rifle',mag:24,reserve:96}
  enemy.hp=20
  assert.equal(aidHint(view(p),p,false,'Y'),'')
  q.hp=62
  assert.equal(aidHint(view(p),p,true,'Y'),'Y · Botiquín para un aliado herido · 900 CR')
  p.credits=899
  assert.equal(aidHint(view(p),p,false,'Y'),'')
  p.credits=2500;assert(send(p,q));tick()
  assert.equal(aidHint(view(p),p,false,'Y'),'')
})
