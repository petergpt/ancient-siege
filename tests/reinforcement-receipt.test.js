import test from 'node:test'
import assert from 'node:assert/strict'
import {createFountainStatus, counterReceipt} from '../client/fountain-status.js'
import {fountainReceiptKey,writeSeat} from '../client/return-seat.js'
import {armoryConfirmation} from '../client/armory-confirmation.js'

const rifle={type:'purchase',revision:1,inputSeq:1,items:['rifle'],cost:2400,balance:600}
const dead={id:'p0',hp:0,deaths:1,deathRecap:{at:50.71875},queuedBuy:[],armoryReceipt:rifle}
const frame=(tick,events=[])=>({matchId:'practice',tick,time:tick/64,events})
const queue={type:'queued',revision:2,inputSeq:2190,items:['smg']}
const receipt={type:'notice',action:'armory',revision:3,inputSeq:2191,message:'Unknown equipment'}
function store(){
  const values=new Map()
  return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}
}

test('an earlier purchase or refund cannot appear as a dead order, including with a held, matching model or retained owner event',()=>{
  for(const old of [rifle,{...rifle,type:'refund',delta:2400}]){
    const storage=store(),status=createFountainStatus(storage)
    const living={...dead,hp:100,deaths:0,armoryReceipt:null}
    status.observe(frame(3700),living)
    status.observe(frame(3701),{...living,armoryReceipt:old})
    assert.notEqual(status.text(false,'en'),'')
    const lost={...dead,armoryReceipt:old,primary:{id:'rifle'}}
    const received=frame(3702,[{...old,actor:'p0',t:50}])
    for(const tracker of [status,createFountainStatus(storage)]){
      tracker.observe(received,lost)
      assert.equal(tracker.text(false,'es'),'')
    }
  }
})

test('a current queue restores on dead reconnect in either language and expires on the actual settlement',()=>{
  const storage=store(),p7={...dead,id:'p7',armoryReceipt:queue,queuedBuy:['smg'],credits:2370}
  const status=createFountainStatus(storage)
  for(const ui of [status,createFountainStatus(storage)]){
    ui.observe(frame(4777),p7)
    assert.equal(ui.text(false,'en'),'Purchase queued for respawn')
    assert.equal(ui.text(false,'es'),'Pedido en cola para el refuerzo')
    ui.observe(frame(5314),p7)
    ui.observe(frame(5315),{...p7,hp:100,armoryReceipt:{type:'purchase',revision:3,inputSeq:2190,items:['smg'],cost:1250,balance:1120},queuedBuy:[]})
    assert.equal(ui.text(false,'en'),'Last confirmed purchase · Compact SMG')
  }
  for(const opaqueQueue of [[],['carbine'],undefined]){
    const ui=createFountainStatus(storage)
    ui.observe(frame(4777),{...p7,queuedBuy:opaqueQueue})
    assert.equal(ui.text(false,'es'),'')
  }
})

test('a refusal must be received in this death or match a dated scoped event; a tab-local decision can survive a real same-seat reload',()=>{
  const storage=store(),seat={room:'BCAA6B',opts:{},token:'reserved',playerId:'p0'}
  writeSeat(seat,storage)
  const ui=createFountainStatus(storage),rejected={...dead,armoryReceipt:receipt}
  ui.observe(frame(3510),dead)
  ui.observe(frame(3511),rejected)
  assert.equal(ui.text(false,'es'),'Equipo desconocido')
  writeSeat(seat,storage)
  const cold=createFountainStatus(storage)
  cold.observe(frame(3512),rejected)
  assert.equal(cold.text(false,'es'),'Equipo desconocido')
  writeSeat({...seat,token:'replacement-seat'},storage)
  assert.equal(storage.getItem(fountainReceiptKey),null)
  const replacement=createFountainStatus(storage)
  replacement.observe(frame(3512),rejected)
  assert.equal(replacement.text(false,'es'),'')
  const event={type:'notice',action:'armory',actor:'p0',message:receipt.message,t:50.72}
  for(const [patch,known] of [[{},true],[{t:50},false],[{t:60},false],[{actor:'p8'},false],[{action:'fountain-loan'},false],[{message:'Already equipped'},false]]){
    const tracker=createFountainStatus(store())
    tracker.observe(frame(3512,[{...event,...patch}]),rejected)
    assert.equal(Boolean(tracker.text(false,'es')),known)
  }
})

test('a pending, declined or timed-out replacement cannot overwrite the saved queue or double-acknowledge its earlier sequence',()=>{
  const live=createFountainStatus(store()),p={...dead,armoryReceipt:queue,queuedBuy:['smg']}
  const order={kind:'basket',matchId:'practice',ownerId:p.id,death:1,seq:2191,items:['rifle'],revision:2}
  live.observe(frame(4777),p)
  assert.equal(live.text(order,'es'),'Enviando pedido…')
  assert.equal(armoryConfirmation(order,frame(4777),p),null)
  live.problem('Order unconfirmed. Check your equipment or queued order before retrying.',order.seq)
  live.observe(frame(4778),p)
  assert.match(live.text(false,'es'),/^Pedido sin confirmar/)
  const rejected={...p,armoryReceipt:receipt}
  live.observe(frame(4779),rejected)
  assert.equal(armoryConfirmation(order,frame(4779),rejected).accepted,false)
  assert.equal(live.text(false,'es'),'Equipo desconocido')
  assert.deepEqual(rejected.queuedBuy,['smg'])
  live.observe(frame(4780),p)
  assert.equal(live.text(false,'es'),'Equipo desconocido')
})

test('loan request and admission notices preserve their distinct status and owner sequences',()=>{
  const ui=createFountainStatus(store())
  ui.observe(frame(4777),dead)
  assert.equal(ui.text({kind:'loan'},'en'),'Submitting loan request…')
  assert.equal(ui.text({kind:'loan'},'es'),'Enviando solicitud de préstamo…')
  assert.equal(counterReceipt({type:'notice',action:'fountain-loan',reason:'funded'},'en'),'')
  assert.deepEqual(armoryConfirmation({kind:'loan',matchId:'practice',ownerId:'p0',death:1,seq:77},frame(4778),{
    ...dead,loanElection:{death:1,requested:true,status:'pending',inputSeq:77}
  }),{accepted:true,loan:true})
})

test('a legacy sequence-less queue cannot clear a newer unsent order failure',()=>{
  const ui=createFountainStatus(store()),p={...dead,armoryReceipt:{type:'queued',revision:2,items:['smg']},queuedBuy:['smg']}
  ui.observe(frame(4777),p)
  ui.problem('Order could not be sent. Check your connection and try again.')
  ui.observe(frame(4778),p)
  assert.match(ui.text(false,'es'),/^No se pudo enviar el pedido/)
})
