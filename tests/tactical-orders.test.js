import assert from 'node:assert/strict'
import test from 'node:test'
import {LIMIT} from '../game/map.js'
import {nextSiege} from '../game/siege-plan.js'
import {activeOrder,orderText} from '../client/lane-map.js'
import {previewPoint} from '../client/map-preview.js'
import {postDetail} from '../client/map-orders.js'
import {counterOptions} from '../client/siege-orders.js'
import {replyGroups} from '../client/squad-replies.js'

test('a preview projects the same public map square as lane clicks and omits unknown coordinates',()=>{
  const p=previewPoint({x:-LIMIT,z:LIMIT})
  assert(Math.abs(parseFloat(p.left)-3.5)<1e-6)
  assert(Math.abs(parseFloat(p.top)-96.5)<1e-6)
  assert.deepEqual(previewPoint({x:0,z:0}),{left:'50%',top:'50%'})
  for(const row of [null,{}, {x:NaN,z:0},{x:Infinity,z:1}])assert.equal(previewPoint(row),null)
})

test('reply groups distinguish people, bots and passes without exposing opposing names or missing seats',()=>{
  const me={team:1,id:'a',name:'Ace',role:'scout'}
  const players=[me,{team:1,id:'b',name:'Pack',role:'quartermaster'},
    {team:1,id:'c',callsign:'Mole',role:'medic'},{team:0,id:'r',name:'Other team'}]
  const order={joined:['a','r','missing'],members:['b'],declined:['c']}
  for(const es of [false,true]){
    const groups=replyGroups(order,me,players,es)
    assert.deepEqual(groups.map(g=>g.title),es?['Van','Bots','Pasan']:['Joining','Bots','Passing'])
    assert.deepEqual(groups.flatMap(g=>g.people.map(p=>p.name)),[es?'Tú':'You','Pack','Mole'])
    assert.deepEqual(groups.map(g=>g.kind),['join','bots','pass'])
    assert.deepEqual(replyGroups({members:[]},me,players,es),[])
  }
})

test('a newer human call never borrows an earlier escort cue or its bot roster',()=>{
  const call={actor:'a',call:2,kind:'push',lane:'top',until:50,x:1,z:2,joined:['b'],declined:[]}
  const push={stage:'escort',target:'tower'}
  const state={time:10,phase:'live',players:[{team:0,id:'a'}],squadCall:call,
    squadOrder:{...call,members:['c'],push}}
  assert.match(orderText(activeOrder(state,0),false),/Escort/)
  assert.match(orderText(activeOrder(state,0),true),/Escolta/)
  state.squadOrder.until--
  const current=activeOrder(state,0)
  assert.deepEqual(current.members,[])
  assert.equal(current.push,undefined)
  assert.deepEqual(current.joined,['b'])
})

test('response and order clocks stay distinct through launch, with the actual public destination on each side',()=>{
  const tower={type:'tower',tier:1,lane:'top',x:4,z:5,hp:82.2,team:0}
  const ancient={x:9,z:8,team:1}
  const row={at:90,wave:4,lane:'top',from:'mid',applied:true}
  const plan={...nextSiege(52),orders:[null,row],launched:[null,null]}
  for(const es of [false,true]){
    const offer=counterOptions(plan,52,0,[tower],es,[null,ancient])
    assert.equal(offer.left,'1:08')
    assert.match(offer.note,/2:00.*2:20/)
    assert.equal(offer.points.hold,tower)
    assert.equal(offer.points.trade,ancient)
    assert.equal(postDetail(tower,es),es?'T1 · 83 PV':'T1 · 83 HP')
    assert.equal(postDetail(ancient,es),es?'Ancestro':'Ancient')
    const launched={...nextSiege(90),orders:[null,null],launched:[null,row]}
    assert.equal(counterOptions(launched,119.5,0,[tower],es).left,'0:01')
    assert.equal(counterOptions(launched,120,0,[tower],es),null)
  }
})

test('opening lane coverage, seat status and shared purchase headings follow the map language',async()=>{
  const {preparationPanel,refreshPreparation}=await import('../client/preparation.js')
  for(const es of [false,true]){
    const markup=preparationPanel(true,es)
    assert.match(markup,es?/Compras del equipo/:/Squad buys/)
    assert.match(markup,/id="map-lane-assignments"/)
    const coverage={},row={dataset:{},cells:[{firstChild:{},lastChild:{}},{},{},{}]}
    const panel={lang:es?'es':'en',hidden:true,querySelector:selector=>selector==='tbody'?{rows:[row]}:
      (coverage[selector]??={dataset:{}})}
    const me={team:1,id:'local',name:'Hero',credits:1200}
    assert(refreshPreparation(panel,{phase:'assembly',mode:'private',players:[me],lanePlans:[{actor:'local',lane:'mid'}]},me))
    assert.equal(row.cells[0].lastChild.textContent,es?'Tú':'You')
    assert.equal(row.cells[3].textContent,es?'Central':'Mid')
    const mid=coverage['[data-coverage="mid"]']
    assert.equal(mid.textContent,es?'Central 1/1':'Mid 1/1')
    assert.match(mid.title,es?/recomendados/:/suggested/)
  }
})

test('a stale order leaves its draft open and asks for a fresh press without queueing a send',async()=>{
  const {bindOrderLink,syncOrderLink}=await import('../client/map-orders.js')
  for(const es of [false,true]){
    let ready=true,stops=0
    const note={textContent:''}
    const button={attributes:new Set(),hasAttribute(k){return this.attributes.has(k)},
      setAttribute(k){this.attributes.add(k)},removeAttribute(k){this.attributes.delete(k)}}
    const controls={hidden:false,closest:()=>({querySelector:()=>note}),querySelectorAll:()=>[button],
      addEventListener(type,callback,capture){assert(capture);this[type]=callback}}
    bindOrderLink(controls,()=>ready,es)
    syncOrderLink(controls)
    assert.equal(note.textContent,'')
    ready=false
    const press={target:{closest:()=>button},preventDefault(){},stopPropagation(){stops++}}
    controls.click(press)
    assert.equal(stops,1)
    assert(button.hasAttribute('aria-disabled'))
    assert.match(note.textContent,es?/pausa/:/hold/)
    ready=true
    syncOrderLink(controls)
    assert(!button.hasAttribute('aria-disabled'))
    assert.match(note.textContent,es?/Vuelve/:/again/)
    controls.click(press)
    syncOrderLink(controls)
    assert.equal(stops,1)
    assert.equal(note.textContent,'')
  }
})
