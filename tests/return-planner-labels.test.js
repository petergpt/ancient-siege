import test from 'node:test'
import assert from 'node:assert/strict'
import {returnCredits,returnOrderBar,updateReturnPresentation} from '../client/return-armory.js'
import {savingsText} from '../client/armory-savings.js'

function panel() {
  const nodes=new Map()
  const id=key=>{
    if (!nodes.has(key)) {
      const row={dataset:{}}
      nodes.set(key,{dataset:{},textContent:'',closest:()=>row})
    }
    return nodes.get(key)
  }
  return {id,set:(key,value)=>{id(key).textContent=value}}
}

test('dead kit tracks the actual owner, selected destination, bound key, countdown and pending queue without replacing the pad map',()=>{
  const ui=panel(), owner={team:1,sidearm:{id:'pistol'},utility:[],queuedBuy:['smg'],
    reinforcement:{destination:'fountain',respawnAt:58.046875}}
  const render=(at,basket,pending,key,lang)=>updateReturnPresentation(ui.id,ui.set,owner,at,basket,pending,key,lang)
  const txt=key=>ui.id(key).textContent
  render(49.640625,[],false,'J','es')
  assert.equal(txt('return-countdown'),'9 s'); assert.equal(txt('return-destination'),'Fuente')
  assert.equal(txt('return-draft'),'Elige equipo'); assert.equal(txt('return-equipped'),'Pistola de servicio')
  assert.equal(txt('return-queued'),'Subfusil compacto'); assert.equal(txt('return-close-key'),'J')
  assert.equal(ui.id('return-close-key').hidden,false)
  const chart=ui.id('return-chart'), original=chart.innerHTML
  owner.queuedBuy=[];owner.reinforcement.destination='mid'
  render(58.03125,['heavy'],true,'J','es')
  assert.equal(txt('return-queued'),'Sin pedido');assert.equal(txt('return-draft'),'Enviando pedido…')
  assert.equal(txt('return-destination'),'Carril central');assert.equal(txt('return-countdown'),'1 s')
  assert.equal(chart.innerHTML,original)
  render(58.046875,[],false,'','en')
  assert.equal(txt('return-countdown'),'0s');assert.equal(txt('return-destination'),'Mid lane')
  assert.equal(txt('return-equipped'),'Service pistol')
  assert.equal(txt('return-equipped-label'),'Equipped');assert.equal(txt('return-draft'),'Choose equipment')
  assert.equal(txt('return-queued'),'No order');assert.equal(ui.id('return-close-key').hidden,true)
})

test('selected price and savings reflect the same model, wallet, and affordability in both languages',()=>{
  assert.equal(returnCredits(1250,'en'),'1,250');assert.equal(returnCredits(1250,'es'),'1.250')
  assert.match(returnOrderBar('es'),/>Selección</);assert.match(returnOrderBar('en'),/>Selection</)
  const saving={window:'reinforcement',status:'saving',name:'Service rifle',remaining:1330}
  assert.equal(savingsText(saving,'J',true,'es'),'Service rifle · Faltan 1.330 CR')
  assert.equal(savingsText(saving,'B',true),'Service rifle · 1,330 CR to go')
  assert.equal(savingsText({...saving,remaining:0,status:'queued'},'J',true,'es'),'Service rifle en cola para el refuerzo')
  assert.equal(savingsText({...saving,remaining:0,status:'affordable'},'J',true,'es'),'Service rifle disponible · Selecciona el arma para pedirla')
})
