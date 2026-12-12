import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot,setInput} from '../game/core.js'
import {tickSiege} from '../game/siege.js'
import {changeCredits} from '../game/combat.js'
import {readInput} from '../server/protocol.js'
import {readHire,hireForBotTeams,vanguardHireView} from '../game/vanguard-hire.js'
import {hireShortcut,vanguardOffer} from '../client/wave-rally.js'
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js'
import {delayedObserverView} from './observer-harness.js'

const variant='ancient-assault'
function fixture(time=255,mode='private',kind=variant){
  const g=createGame({mode,variant:kind,seed:4435})
  const at=Math.floor(time/300)*300+300
  Object.assign(g,{phase:'live',time,tick:time*64,nextWave:at,waveNumber:at/30})
  for(const p of g.players)p.bot=false
  return g
}
function order(g,index=0,lane='top',at=300,extra={}){
  const p=g.players[index]
  const input=readInput({seq:p.input.seq+1,hireVanguard:{lane,at},...extra},g.options.variant)
  assert(setInput(g,p.id,input))
}
const leaders=(g,team)=>g.creeps.filter(c=>c.vanguard&&c.team===team)
const launch=g=>{g.time=g.nextWave;g.tick=g.time*64;tickSiege(g,0)}

test('authority accepts exactly one hire for each team, public lanes and a private payment',()=>{
  const g=fixture(),buyer=g.players[0]
  assert.deepEqual(snapshot(g,'p0').vanguardHire,{at:300,regular:'top',price:1500,teams:[null,null]})
  order(g);order(g,1,'mid');order(g,0,'bottom');order(g,5,'bottom')
  assert.deepEqual(g.players.map(p=>p.credits),[1500,3000,3000,3000,3000,1500,3000,3000,3000,3000])
  assert.equal(g.events.filter(e=>e.reason==='Vanguard hire').length,2)
  const view=snapshot(g,'p1'),observer=delayedObserverView(g)
  assert.deepEqual(view.vanguardHire.teams,[{lane:'top'},{lane:'bottom'}])
  assert.deepEqual(observer.vanguardHire,view.vanguardHire)
  for(const s of [view,observer])assert(!s.events.some(e=>e.reason==='Vanguard hire'))
  buyer.hp=0;buyer.connected=false
  launch(g)
  assert.equal(g.creeps.length,26)
  assert.deepEqual(leaders(g,0).map(c=>c.lane),['top','top'])
  assert.deepEqual(leaders(g,1).map(c=>c.lane).sort(),['bottom','top'])
  assert.equal(new Set(g.creeps.map(c=>c.id)).size,26)
  assert.deepEqual(snapshot(g,'p1').vanguardHire.teams,[{lane:'top',launched:true},{lane:'bottom',launched:true}])
  const rival=snapshot(g,'p5')
  assert.equal(vanguardOffer({...rival,variant},g.players[5]).lane,'bottom')
  assert.deepEqual(view.vanguardHire.teams,[{lane:'top'},{lane:'bottom'}])
  launch(g)
  assert.equal(g.creeps.filter(c=>c.wave===12&&c.vanguard).length,0)
})

test('a sold-out road returns the payment exactly once without removing ordinary troops',()=>{
  const g=fixture()
  order(g,0,'top')
  const base=fixture()
  launch(base)
  const crowd=base.creeps.filter(c=>c.team===0&&c.lane==='top')[1]
  for(let i=0;i<20;i++)g.creeps.push({...crowd,id:'old-'+i,wave:6})
  launch(g)
  assert.equal(g.creeps.filter(c=>c.team===0&&c.lane==='top').length,24)
  assert.equal(leaders(g,0).length,1)
  assert.deepEqual(snapshot(g,'p0').vanguardHire.teams[0],{lane:'top',launched:false})
  assert.equal(g.players[0].credits,3000)
  tickSiege(g,0)
  assert.equal(g.events.filter(e=>e.reason==='Vanguard refund').length,1)
})

test('untimely, unpayable or ambiguous hires cannot cost a seat anything',()=>{
  for(const change of [g=>g.time=254.999,g=>g.time=300,g=>g.time=599,g=>g.paused=true,
    g=>g.players[0].connected=false,g=>g.players[0].hp=0,g=>g.players[0].bot=true,
    g=>g.players[0].credits=1499,g=>g.options.mode='training',g=>g.options.variant='tower-race',
    g=>g.players[0]._fieldOrder={id:'marksman',cost:1501}]){
    const g=fixture();change(g)
    const money=g.players[0].credits
    order(g)
    assert.equal(g.players[0].credits,money)
    assert(!g._hires)
  }
  for(const extra of [{buy:'heavy'},{refund:true},{fieldAid:{target:'p1',revision:0}}]){
    const g=fixture();order(g,0,'mid',300,extra)
    assert(!g._hires)
  }
  for(const bad of [null,1,[],{lane:'top'},{lane:'mid',at:300.5},{lane:'mid',at:2400},
    {lane:'bottom',at:0},{lane:'Mid',at:300},{lane:'top',at:300,price:0}]){
    assert.equal(readHire(bad),null)
    assert.equal(readInput({seq:1,hireVanguard:bad},variant),null)
  }
})

test('the offer clears through a delta and a later hire cannot accidentally repeat an old order',()=>{
  const g=fixture(299),p=g.players[0],cache=createWireEncoder()
  const first=encodeState(cache,snapshot(g,p.id)).state
  assert.equal(hireShortcut({...first,variant},p,false),'Hire Vanguard · 1 s')
  order(g);launch(g)
  const out=applyStateDelta(first,encodeState(cache,snapshot(g,p.id)).delta)
  assert.equal(hireShortcut({...out,variant},p,true),'+1 Vanguardia · Superior')
  g.time=315
  const empty=applyStateDelta(out,encodeState(cache,snapshot(g,p.id)).delta)
  assert.equal(empty.vanguardHire,null)
  g.time=555
  order(g)
  assert.deepEqual(vanguardHireView(g,p).vanguardHire.teams,[null,null])
  order(g,0,'bottom',600)
  assert.equal(p.credits,0)
  assert.equal(vanguardHireView(g,p).vanguardHire.teams[0].lane,'bottom')
  g.time=2390
  assert.equal(vanguardHireView(g,p).vanguardHire,null)
})

test('an existing delivery is protected and only its owner sees the reserved amount',()=>{
  const g=fixture(),p=g.players[0]
  p._fieldOrder={id:'marksman',cost:2030}
  assert.equal(snapshot(g,p.id).vanguardHire.reserved,2030)
  assert.equal(snapshot(g,'p1').vanguardHire.reserved,undefined)
  assert.equal(delayedObserverView(g).vanguardHire.reserved,undefined)
  assert.equal(hireShortcut(snapshot(g,p.id),p,false),'')
  p.credits=3530
  order(g)
  assert.equal(p.credits,2030)
})

test('a bot captain uses its own wallet only on an all-bot side',()=>{
  const g=fixture(288)
  for(const p of g.players)p.bot=p.id!=='p1'
  hireForBotTeams(g,changeCredits)
  hireForBotTeams(g,changeCredits)
  assert.equal(g._hires.teams[0],null)
  assert.equal(g._hires.teams[1].buyer,'p5')
  assert.equal(g.players.reduce((n,p)=>n+p.credits,0),28500)
})
