import test from 'node:test'
import assert from 'node:assert/strict'
import {firstDecision} from '../client/map-decisions.js'
import {mapOrders} from '../client/map-orders.js'
import {bellPanel} from '../client/river-bell.js'
import {hireView} from '../client/vanguard-hire.js'
import {nextSiege} from '../game/siege-plan.js'

const visible={siege:true,hire:true,bell:true}
const owner={id:'seat',team:0,hp:100,credits:2100}
function crowded(){
  return {
    time:258,phase:'live',variant:'ancient-assault',observerId:owner.id,
    siegePlan:{...nextSiege(258),orders:[null,null],launched:[null,null]},
    riverBell:{lane:'bottom',opens:240,closes:265,launch:270,winner:-1},
    vanguardHire:{at:300,price:1500,regular:'top',reserved:300,teams:[null,null]}
  }
}

test('the six squad orders precede every lane picker in English and Spanish',()=>{
  for(const es of [false,true]){
    const markup=mapOrders(es)+bellPanel()
    const last=markup.indexOf('data-lane-order="bottom"')
    assert(last>markup.indexOf('data-lane-hold="top"'))
    for(const picker of ['data-my-road','data-siege-lane','data-hire-lane','data-bell-road']){
      assert(markup.indexOf(picker)>last,picker)
    }
    for(const kind of Object.keys(visible)){
      assert(markup.includes('data-map-jump="'+kind+'"'))
      assert(markup.includes('name="map-decision" data-decision="'+kind+'"'))
    }
    assert.equal((markup.match(/name="map-decision"/g)??[]).length,3)
    assert.match(markup,es?/Mi ruta/:/My route/)
    assert.match(markup,es?/Solo equipo/:/Team only/)
  }
})

test('4:18 opens the urgent Bell first, then an affordable Vanguard, then the next siege',()=>{
  const s=crowded(),copy=structuredClone(s)
  assert.equal(firstDecision(s,owner,visible),'bell')
  assert.deepEqual(s,copy)
  Object.assign(s.riverBell,{winner:owner.team,wonAt:257})
  assert.equal(firstDecision(s,owner,visible),'bell')
  s.riverBell.destination='top'
  assert.equal(firstDecision(s,owner,visible),'hire')
  s.vanguardHire.teams[owner.team]={lane:'mid'}
  assert.equal(firstDecision(s,owner,visible),'siege')
  s.vanguardHire.teams[owner.team]=null
  s.riverBell.winner=-1
  s.time=s.riverBell.closes
  assert.equal(firstDecision(s,owner,visible),'hire')
  s.time=s.vanguardHire.at
  assert.equal(firstDecision(s,owner,visible),'siege')
})

test('a real 1:59 countercall takes priority over the 2:00 Bell until the response closes',()=>{
  const s={time:119,phase:'live',observerId:owner.id,
    riverBell:{lane:'top',opens:120,closes:145,launch:150,winner:-1},
    siegePlan:{...nextSiege(119),orders:[null,null],
      launched:[null,{wave:4,lane:'top',from:'mid',at:90,applied:true}]}}
  const available={siege:true,bell:true}
  assert.equal(firstDecision(s,owner,available),'siege')
  s.time=120
  assert.equal(firstDecision(s,owner,available),'bell')
})

test('only spendable credits can prioritize a hire and a hidden decision never expands',()=>{
  const s=crowded()
  s.riverBell.winner=1
  s.vanguardHire.reserved=600
  assert.equal(firstDecision(s,owner,visible),'hire')
  s.vanguardHire.reserved++
  assert.equal(firstDecision(s,owner,visible),'siege')
  assert.equal(firstDecision(s,owner,{bell:true}),'bell')
  assert.equal(firstDecision(s,owner,{}),undefined)
  assert.equal(firstDecision({time:0},owner,{}),undefined)
})

test('the post-purchase cash preview subtracts reserved equipment and never shows a negative balance',()=>{
  const s=crowded()
  for(const es of [false,true]){
    const preview=credits=>hireView(s,{...owner,credits},es)
    assert.match(preview(2100).cost,es?/300 CR libres/:/300 CR left/)
    assert.match(preview(1800).cost,es?/· 0 CR libres/:/· 0 CR left/)
    const short=preview(1799)
    assert(!short.affordable)
    assert.doesNotMatch(short.cost,/left|libres|-/)
    assert.match(short.terms,/1 CR.*300 CR/)
  }
})
