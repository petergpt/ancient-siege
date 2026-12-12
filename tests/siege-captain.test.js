import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot} from '../game/core.js'
import {captainChoice,commandBotSiege} from '../game/siege-captain.js'
import {nextSiege,rivalColumn,siegePlanView,deploySiege} from '../game/siege-plan.js'
import {assignment} from '../game/squad-orders.js'
import {tickCombat} from '../game/combat.js'
import {counterOptions} from '../client/siege-orders.js'
import {siegeRecap,siegeSignal} from '../client/siege-signal.js'
import {readInput} from '../server/protocol.js'
const fixture=(team=0)=>{
  const g=createGame({seed:81,mode:'private',variant:'ancient-assault'})
  Object.assign(g,{time:52,phase:'live',tick:3328})
  const p=g.players[5*team],ally=g.players[5*team+1],rival=g.players[5*(1-team)]
  p.bot=ally.bot=false
  g.siegeLanes[team].bottom.towers[0].hp=120
  g.siegeLanes[1-team].top.towers[0].shieldOpen=true
  const send=ping=>{
    assert(setInput(g,p.id,readInput({seq:p.input.seq+1,ping})))
    tickCombat(g,1/64,false)
  }
  return {g,p,ally,rival,send}
}
test('the captain waits for its window, protects a threatened donor, never takes a human side and cannot see rival positions',()=>{
  for(const team of [0,1]){
    const {g,p,rival}=fixture(team),next=nextSiege(52)
    const pick={lane:'bottom',from:'mid'}
    assert.deepEqual(captainChoice(g,rival.team,next),pick)
    for(const q of g.players.filter(q=>q.team===team))Object.assign(q,{x:5,z:5,hp:0})
    assert.deepEqual(captainChoice(g,rival.team,next),pick)
    g.time=51.99;commandBotSiege(g);assert(!g._siegePlan)
    g.time=52;commandBotSiege(g);commandBotSiege(g)
    assert.equal(g.events.filter(e=>e.type==='siege_commit').length,1)
    for(const q of [p,rival]){
      const {orders}=snapshot(g,q.id).siegePlan
      assert.deepEqual(orders[rival.team],pick)
      assert.equal(orders[team],null)
    }
    g.time=172
    rival.bot=false
    commandBotSiege(g)
    assert.equal(snapshot(g,p.id).siegePlan.orders[rival.team],null)
  }
})
test('even lanes, no safe donor, late ticks, pauses and other modes preserve the spread',()=>{
  for(const reason of ['even','danger','late','paused','other']){
    const {g}=fixture()
    if(reason==='even')g.siegeLanes[0].bottom.towers[0].hp=1200
    if(reason==='danger')g.siegeLanes[1].mid.towers[0].shieldOpen=true
    if(reason==='late')g.time=80
    if(reason==='paused')g.paused=true
    if(reason==='other')g.options.variant='tower-race'
    commandBotSiege(g);assert(!g._siegePlan,reason)
  }
})
test('answers remain available on both sides of the horn and on the input tick before deployment',()=>{
  for(const tick of [-1,0,1]){
    const {g,p,send}=fixture()
    commandBotSiege(g)
    g.time=90+tick/64
    if(tick>0)deploySiege(g,4,90,24)
    send('Counter hold 4')
    assert.equal(snapshot(g,p.id).counterRoute?.wave,4,'tick '+tick)
    if(tick===0){
      deploySiege(g,4,90,0)
      assert.equal(snapshot(g,p.id).counterRoute,null)
    }
  }
})
test('responses are private, replaceable and wave-bound, without committing engines or moving the caller',()=>{
  for(const team of [0,1]){
    const {g,p,ally,rival,send}=fixture(team)
    commandBotSiege(g)
    const plan=siegePlanView(g).siegePlan
    const offer=counterOptions(plan,52,team,g.structures,true)
    assert.equal(offer.hold,'Defender Inferior')
    assert.equal(offer.trade,'Avanzar por Central')
    assert.match(offer.posts.hold,/120 PV/)
    send('Counter hold 4')
    assert.equal(snapshot(g,ally.id).squadCall.kind,'defend')
    assert.equal(snapshot(g,ally.id).squadCall.siegeWave,4)
    assert.equal(snapshot(g,ally.id).squadCall.until,140)
    assert(!snapshot(g,rival.id).events.some(e=>e.type==='ping'))
    assert(!snapshot(g,rival.id).squadCall)
    assert.equal(p.input.mx,0);assert.equal(p.input.mz,0)
    send('Counter trade 4')
    assert.equal(g.events.at(-1).reason,'cooldown')
    g.time=90;deploySiege(g,4,90,24)
    send('Counter trade 4')
    assert.equal(snapshot(g,ally.id).squadCall.lane,'mid')
    assert.equal(snapshot(g,ally.id).squadCall.kind,'push')
    assert(!g._siegePlan.launched[team])
    const moving=siegePlanView(g).siegePlan
    assert.match(siegeSignal({phase:'live',observerId:p.id,time:97,siegePlan:moving,structures:g.structures},p,false,'M',true),/Defend Bottom or push Mid/)
    assert.equal(siegeSignal({phase:'live',observerId:p.id,time:97,siegePlan:moving,structures:[]},p,false,'M',true),'M · Push Mid')
    assert(!rivalColumn(moving,120,team))
    g.time=120
    for(const bad of ['Counter hold 4','Counter trade 8','Counter flank 4']){
      send(bad);g.time++
    }
    assert.equal(g.events.filter(e=>e.type==='ping').length,2)
    assert.equal(g.events.at(-1).reason,'response')
    send('Defend top')
    assert.equal(snapshot(g,ally.id).squadCall.until,g.time+20)
  }
})
test('a canceled double has no response and enemy recap keeps tower colors in viewer perspective',()=>{
  const {g,p,send}=fixture()
  commandBotSiege(g)
  deploySiege(g,4,90,0);g.time=91
  assert(!counterOptions(siegePlanView(g).siegePlan,91,p.team,g.structures,false))
  send('Counter hold 4');assert.equal(g.events.at(-1).reason,'response')
  const row={at:90,end:165,team:1,lane:'bottom',from:'mid',enemy:70,allies:20,otherEnemy:0,otherAllies:400}
  const r=siegeRecap(row,false,0)
  assert.equal(r.side,'Enemy siege')
  assert.equal(r.target,'Bottom ×2 · Enemy −20 · Allies −70')
  assert.equal(r.donor,'Mid ×0 · Enemy −400 · Allies 0')
})

import {trackCounters} from '../game/counterplay.js'
import {counterRecap} from '../client/siege-signal.js'
import {delayedObserverView} from './observer-harness.js'
test('the caller keeps a personal destination after losing volunteers and gets only their own last response in the report',()=>{
  const {g,p,ally,rival,send}=fixture()
  commandBotSiege(g);send('Counter hold 4')
  for(const q of g.players)if(q.bot&&q.team===p.team)q.hp=0
  const route=snapshot(g,p.id).counterRoute
  assert.equal(route.lane,'bottom')
  assert.equal(snapshot(g,ally.id).counterRoute,null)
  assert(!('counterRoute' in delayedObserverView(g)))
  assert(!delayedObserverView(g).events.some(e=>e.siegeWave))
  g.time=90;deploySiege(g,4,90,24)
  send('Counter trade 4')
  const point=g.siegeLanes[rival.team].mid.towers[0]
  for(const q of [p,ally])Object.assign(q,{x:point.x,z:point.z})
  trackCounters(g)
  point.hp=0;g.time=165;trackCounters(g)
  const view=snapshot(g,p.id)
  assert.equal(view.counterRoute,null)
  assert.equal(view.counterReports.length,1)
  assert.match(counterRecap(view,{wave:4,team:1},0,false),/Push Mid · T1 down · Peak allies within 20 m of post 2/)
  assert(!snapshot(g,rival.id).counterReports)
  assert(!('counterReports' in delayedObserverView(g)))
})

test('a lane cap retires an earlier countercall while preserving an unrelated replacement order',()=>{
  for(const replace of [true,false]){
    const {g,p,ally,send}=fixture()
    commandBotSiege(g);send('Counter hold 4')
    assert(snapshot(g,p.id).counterRoute)
    assert(snapshot(g,ally.id).squadCall)
    if(replace){g.time=79;send('Push top')}
    g.time=90;deploySiege(g,4,90,0)
    assert.equal(snapshot(g,p.id).counterRoute,null)
    const assigned=g.players.map(q=>assignment(g,q)).find(o=>o?.caller===p)
    assert.equal(assigned?.lane,replace?'top':undefined)
    assert.equal(snapshot(g,ally.id).squadCall?.lane,replace?'top':undefined)
  }
})
