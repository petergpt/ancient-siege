import test from 'node:test'
import assert from 'node:assert/strict'
import {buybackLife,buybackCopy,canBuyback,createBuyback} from '../client/buyback.js'
import {MATCH_TIME_LIMIT} from '../game/encounters.js'

const state={variant:'ancient-assault',phase:'live',matchId:'round',time:60,ack:1,observerId:'living-ally'}
const p={id:'owner',hp:0,deaths:2,respawnAt:69.8,buybackOffer:{ready:true,reason:null}}
const life={matchId:'round',owner:p.id,death:p.deaths}
const offer=reason=>({...p,buybackOffer:{ready:false,reason}})

test('only an ordinary owner offer can spend on the matching round, seat and death',()=>{
  // A dead owner can watch a living teammate while choosing a return.
  assert.deepEqual(buybackLife(state,p),life)
  assert.equal(canBuyback(state,p,life),true)
  for(const delta of [{variant:'standard'},{phase:'ended'},{result:{}},{delayed:true},{matchId:null}]){
    assert.equal(buybackCopy({...state,...delta},p),null)
    assert.equal(canBuyback({...state,...delta},p,life),false)
  }
  for(const delta of [{hp:1},{deaths:0},{buybackOffer:undefined}]){
    assert.equal(buybackLife(state,{...p,...delta}),null)
  }
  for(const token of [null,{...life,death:1},{...life,owner:'other'},{...life,matchId:'past'}]){
    assert.equal(canBuyback(state,p,token),false)
  }
  assert.equal(canBuyback({...state,paused:true},p,life),false)
  assert.equal(canBuyback(state,offer('order'),life),false)
  assert.equal(canBuyback(state,{...p,buyback:{death:1}},life),false)
})

test('forecast rounds down, includes exactly three seconds and counts playable time only',()=>{
  assert.equal(buybackCopy(state,p).saving,'Save 7 s')
  assert.equal(canBuyback(state,{...p,respawnAt:65},life),true)
  assert.equal(canBuyback(state,{...p,respawnAt:64.999},life),false)
  const end={...state,time:MATCH_TIME_LIMIT-5},after={...p,respawnAt:MATCH_TIME_LIMIT+12}
  assert.equal(buybackCopy(end,after,true).saving,'Ahorra 3 s')
  assert.equal(canBuyback(end,after,life),true)
  assert.equal(canBuyback({...end,time:end.time+.001},after,life),false)
})

test('terms name the replacement destination, preserved order, one use and localized price',()=>{
  for(const es of [false,true]){
    const c=buybackCopy(state,{...p,queuedBuy:['rifle'],reinforcement:{destination:'mid'}},es)
    assert.equal(c.name,es?'Recompra':'Buyback')
    assert.equal(c.spend,es?'Gastar 2.400 CR':'Spend 2,400 CR')
    assert.ok(c.summary.includes(es?'Una vez por partida':'Once per match'))
    assert.ok(c.summary.includes(es?'Fuente en 2 s':'Fountain in 2 s'))
    assert.ok(c.terms.includes(es?'puesto avanzado':'forward pad'))
    assert.ok(c.orderText.includes(es?'pedido':'queued gear'))
    assert.equal(buybackCopy(state,p,es).orderText,'')
    const reasons=['used','late','aegis','order','funds'].map(r=>buybackCopy(state,offer(r),es))
    assert.ok(reasons.every(r=>!r.ready&&r.reason))
    assert.equal(new Set(reasons.map(r=>r.reason)).size,reasons.length)
    const paid={...offer('used'),buyback:{death:2}}
    assert.equal(buybackCopy(state,paid,es).reason,'−'+c.price)
    assert.equal(buybackCopy(state,{...paid,deaths:3},es).reason,reasons[0].reason)
  }
})

// Model just the native controls used by the controller. The browser visit
// separately checks trusted keyboard and pointer input, focus and host spending.
function setup(sequence=7){
  const nodes=new Map(),sent=[]
  const id=name=>{
    if(!nodes.has(name))nodes.set(name,{
      hidden:false,open:false,disabled:false,textContent:'',handlers:{},
      addEventListener(type,fn){this.handlers[type]=fn},
      emit(type,e={}){this.handlers[type]({isTrusted:true,preventDefault(){},...e})},
      click(e){this.emit('click',e)},
      querySelector:key=>id(name+' '+key),toggleAttribute(){},
      showModal(){this.open=true},close(){this.open=false;id('buyback-review').focus()},
      contains:el=>!!el&&el!==doc&&el!==doc.defaultView,
      focus(){doc.activeElement=this},
    })
    return nodes.get(name)
  }
  const doc=id('doc')
  doc.defaultView=id('window')
  id('buyback').ownerDocument=doc
  const controller=createBuyback(id,request=>{sent.push(request);return sequence})
  const update=(s=state,owner=p,options={})=>controller.update(s,owner,{es:false,open:true,connected:true,order:false,...options})
  update()
  return {doc,sent,controller,update,review:id('buyback-review'),dialog:id('buyback-dialog'),back:id('buyback-back'),
    spend:id('buyback-spend'),status:id('buyback-status'),summary:id('buyback-summary')}
}

test('Cancel is first and neither a double click in place nor an untrusted activation can pay',()=>{
  const {doc,sent,review,dialog,back,spend}=setup()
  review.click()
  assert.equal(doc.activeElement,back)
  back.click()
  assert.equal(dialog.open,false)
  review.click()
  dialog.emit('cancel')
  assert.equal(dialog.open,false)
  const point={detail:1,clientX:44,clientY:72,timeStamp:400}
  review.click(point)
  spend.click({...point,timeStamp:650})
  spend.click({isTrusted:false})
  assert.deepEqual(sent,[])
  spend.click({...point,clientX:115,timeStamp:700})
  spend.click()
  review.click()
  assert.equal(dialog.open,false)
  assert.deepEqual(sent,[life])
})

test('review cannot survive pause, lost focus, link loss, order changes, expiry or a different life',()=>{
  for(const change of [
    h=>h.doc.defaultView.emit('blur'),
    h=>{h.doc.hidden=true;h.doc.emit('visibilitychange')},
    h=>h.update({...state,paused:true}),h=>h.update(state,p,{connected:false}),
    h=>h.update(state,p,{order:true}),h=>h.update(state,p,{open:false}),
    h=>h.update({...state,matchId:'new'}),h=>h.update(state,{...p,id:'new'}),
    h=>h.update(state,{...p,deaths:3}),h=>h.update(state,{...p,hp:100}),
    h=>h.update(state,offer('late')),
  ]){
    const h=setup()
    h.review.click()
    change(h)
    assert.equal(h.dialog.open,false,String(change))
    h.update()
    h.spend.click()
    assert.deepEqual(h.sent,[])
  }
  const h=setup()
  h.review.click()
  h.update(state,offer('late'))
  assert.equal(h.doc.activeElement,h.summary)
  assert.match(h.summary.textContent,/Too late/)
})

test('pending spends use the exact refusal, a matching state receipt or input acknowledgment',()=>{
  const h=setup()
  h.review.click()
  h.spend.click()
  h.update({...state,ack:6})
  assert.equal(h.review.disabled,true)
  assert.equal(h.controller.refused('past',7),false)
  assert.equal(h.controller.refused('round',8),false)
  assert.equal(h.controller.refused('round',7),true)
  assert.equal(h.review.disabled,false)
  assert.match(h.status.textContent,/Try again/)
  h.review.click()
  h.spend.click()
  h.update({...state,ack:7},offer('order'))
  assert.equal(h.review.hidden,true)
  assert.match(h.summary.textContent,/queued gear/)
  h.update()
  h.review.click()
  h.spend.click()
  h.update(state,{...offer('used'),buyback:{death:2}})
  assert.equal(h.status.textContent,'Buyback · −2,400 CR')
  assert.equal(h.review.hidden,true)
  assert.equal(h.controller.refused('round',7),false)
  const failed=setup(null)
  failed.review.click()
  failed.spend.click()
  assert.equal(failed.review.disabled,false)
  assert.match(failed.status.textContent,/Try again/)
})
