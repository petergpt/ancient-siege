import test from 'node:test'
import assert from 'node:assert/strict'
import {createFountainStatus, counterNotice, counterReceipt} from '../client/fountain-status.js'
import {writeSeat, fountainReceiptKey} from '../client/return-seat.js'
import {armoryConfirmation} from '../client/armory-confirmation.js'

const state = {matchId:'practice', tick:5441, time:60, events:[]}
const rifle = {revision:1,type:'purchase',items:['rifle'],cost:2400,balance:600,inputSeq:1}
const smg = {revision:2,type:'purchase',items:['smg'],cost:1250,balance:20,inputSeq:24}
const p0 = {id:'p0',hp:100,deaths:1,credits:1270,armoryReceipt:rifle}
const seat = {room:'BCAA6B',playerId:p0.id,token:'test-reservation',opts:{mode:'practice'}}
function memory() {
  const data = new Map()
  return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)}
}
const after = (tick=5442) => ({...state,tick,time:state.time+(tick-state.tick)/64})

test('an earlier purchase cannot become a current-life status on return or cold reload, even if that model is later carried',()=>{
  const status=createFountainStatus(memory())
  status.observe({...state,tick:4839,time:50.609375},{...p0,deaths:0})
  status.observe({...state,tick:4846,time:50.71875},{...p0,hp:0})
  status.observe(state,p0)
  for (const primary of [null,{id:'rifle'},{id:'rifle',loan:true}]) {
    status.observe(after(),{...p0,primary})
    assert.equal(status.text(false,'es'),'')
    const cold=createFountainStatus(memory())
    cold.observe(state,{...p0,primary})
    assert.equal(cold.text(false,'en'),'')
  }
})

test('a witnessed current receipt stays explicitly historic next to a different draft and through same-seat document reload',()=>{
  const storage=memory(), status=createFountainStatus(storage)
  writeSeat(seat,storage)
  status.observe(state,p0)
  const paid={...p0,credits:20,armoryReceipt:smg}
  status.observe(after(),paid)
  status.edit()
  assert.equal(status.text(false,'es'),'Última compra confirmada · Subfusil compacto')
  assert.equal(status.text(false,'en'),'Last confirmed purchase · Compact SMG')
  assert.equal(counterReceipt(smg,'es'),'Compra confirmada · Subfusil compacto')
  assert(!storage.getItem(fountainReceiptKey).includes(seat.token))
  writeSeat({...seat,mutedVoice:['p4']},storage)
  const warm=createFountainStatus(storage)
  warm.observe(after(6000),paid)
  assert.equal(warm.text(false,'es'),status.text(false,'es'))
  writeSeat({...seat,token:'different-person-same-slot'},storage)
  assert.equal(storage.getItem(fountainReceiptKey),null)
  const newcomer=createFountainStatus(storage)
  newcomer.observe(after(6010),paid)
  assert.equal(newcomer.text(false,'en'),'')
})

test('F010C8 paid queued grant is visible at the received spending tick; no earlier confirmation or different order can create it',()=>{
  const queued={type:'queued',revision:2,items:['smg'],inputSeq:2190}
  const owner={id:'p7',hp:0,deaths:1,armoryReceipt:queued}
  const paid={...smg,inputSeq:2190,revision:3,balance:1120}
  for (const [patch,expected] of [[{},true],[{inputSeq:99},false],[{items:['heavy']},false]]) {
    const status=createFountainStatus(memory())
    status.observe({...state,tick:5314},owner)
    assert.equal(status.text(false,'es'),'')
    status.observe({...state,tick:5315},{...owner,hp:100,armoryReceipt:{...paid,...patch}})
    assert.equal(status.text(false,'en'),expected?'Last confirmed purchase · Compact SMG':'')
  }
})

test('a missed grant from an older sequence-less queue needs the current owner’s dated post-return transaction',()=>{
  const dead={...p0,hp:0,armoryReceipt:{type:'queued',revision:1,items:['smg']}}
  const owner={...p0,armoryReceipt:smg,reinforcement:{status:'arrived',respawnAt:59.6875}}
  const event={...smg,actor:p0.id,t:59.6875}
  for(const [patch,expected] of [[{},true],[{t:59.68},false],[{actor:'p9'},false],[{balance:1000},false],[{cost:11},false],[{items:['rifle']},false]]) {
    const status=createFountainStatus(memory())
    status.observe({...state,tick:5418},dead)
    status.observe({...state,events:[{...event,...patch}]},owner)
    assert.equal(Boolean(status.text(false,'en')),expected)
  }
})

test('an unconfirmed or refused draft wins over a resent old receipt; only matching authority can confirm or fulfill it',()=>{
  const status=createFountainStatus(memory()), order={kind:'basket',matchId:state.matchId,ownerId:p0.id,items:['smg'],seq:24,revision:1}
  status.observe(state,p0)
  assert.equal(status.text(order,'es'),'Enviando pedido…')
  status.problem('Order unconfirmed. Check your equipment or queued order before retrying.',24)
  status.observe(after(),p0)
  assert.match(status.text(false,'es'),/^Pedido sin confirmar/)
  assert.equal(armoryConfirmation(order,after(),p0),null)
  const refused={type:'notice',revision:2,inputSeq:24,action:'armory',message:'Insufficient credits'}
  status.observe(after(5443),{...p0,armoryReceipt:refused})
  assert.equal(armoryConfirmation(order,after(5443),{...p0,armoryReceipt:refused}).accepted,false)
  assert.equal(status.text(false,'es'),'Créditos insuficientes')
  status.observe(after(5450),p0)
  assert.equal(status.text(false,'es'),'Créditos insuficientes')
  status.edit()
  assert.equal(status.text(false,'es'),'')
  const retry={...smg,inputSeq:25,revision:3}
  status.observe(after(5453),{...p0,armoryReceipt:retry})
  assert.equal(armoryConfirmation(order,after(5453),{...p0,armoryReceipt:retry}),null)
  assert.equal(status.text(false,'es'),'Última compra confirmada · Subfusil compacto')
})

test('current refund names both catalog items and actual credit; separately owned loan decisions stay separate',()=>{
  const status=createFountainStatus(memory())
  status.observe(state,p0)
  const refund={revision:2,type:'refund',items:['smoke','flare'],delta:400,cost:500,balance:6000}
  status.observe(after(),{...p0,armoryReceipt:refund})
  assert.equal(status.text(false,'es'),'Reembolso · Granada de humo, Bengala · +400 créditos (saldo máximo de 6.000)')
  const loan={revision:3,type:'notice',action:'fountain-loan',reason:'funded',inputSeq:77}
  status.observe(after(5450),{...p0,armoryReceipt:loan})
  assert.equal(counterReceipt(loan,'es'),'')
  assert.equal(counterNotice('Unexpected custom authority reason','es'),'Unexpected custom authority reason')
})

test('seat, match and new life changes leave no earlier local failure or remembered purchase',()=>{
  const storage=memory()
  for (const [world,owner] of [[after(),{...p0,id:'p7'}],[after(),{...p0,deaths:2}],[{...after(),matchId:'next'},p0]]) {
    const status=createFountainStatus(storage)
    status.observe(state,p0)
    status.observe(after(),{...p0,armoryReceipt:smg})
    status.problem('Insufficient credits')
    status.observe(world,{...owner,armoryReceipt:smg})
    assert.equal(status.text(false,'en'),'')
  }
})

test('blocked tab storage keeps the live decision without fabricating a decision after document reload',()=>{
  const denied={getItem(){throw Error('denied')},setItem(){throw Error('full')}}
  const status=createFountainStatus(denied)
  status.observe(state,p0)
  status.observe(after(),{...p0,armoryReceipt:smg})
  assert.equal(status.text(false,'en'),'Last confirmed purchase · Compact SMG')
  const cold=createFountainStatus(denied)
  cold.observe(after(),{...p0,armoryReceipt:smg})
  assert.equal(cold.text(false,'en'),'')
})
