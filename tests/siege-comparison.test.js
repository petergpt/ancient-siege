import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot} from '../game/core.js'
import {trackSiege,noteSiegeArrival} from '../game/siege-report.js'
import {rallyResult} from '../client/wave-rally.js'
import {siegeComparisons,siegeSignal,teamSignalLabel} from '../client/siege-signal.js'
import {delayedObserverView} from './observer-harness.js'

const order={wave:4,at:90,lane:'mid',from:'bottom',applied:true}
function setup(other=order){
  const g=createGame({mode:'practice',variant:'ancient-assault'})
  Object.assign(g,{phase:'live',time:90,_siegePlan:{orders:[null,null],launched:[order,other]}})
  trackSiege(g)
  return g
}
const advance=(g,t)=>{g.time=t;trackSiege(g)}
test('one comparison per horn, private engine arrivals, overlapping open time and correct perspective',()=>{
  const g=setup(),[t]=g.siegeLanes[1].mid.towers
  const engine={id:'first',type:'siege',team:0,lane:'mid',wave:4,hp:10,x:t.x+16,z:t.z}
  g.creeps=[engine,{...engine,id:'far',x:t.x+16.1},{...engine,id:'old',wave:3},
    {...engine,id:'dead',hp:0},{...engine,id:'foot',type:'melee'},{...engine,id:'wrong',lane:'top'}]
  noteSiegeArrival(g,t);noteSiegeArrival(g,t)
  g.creeps=[]
  t.shieldOpen=true
  advance(g,100)
  t.hp-=97
  g.siegeLanes[0].mid.towers[0].hp-=13
  const [x,y]=g.structures.filter(b=>b.tier===4&&b.team===1)
  x.shieldOpen=true
  advance(g,101.5)
  y.shieldOpen=true
  advance(g,102)
  x.hp-=48
  t.shieldOpen=x.shieldOpen=false
  advance(g,103)
  y.shieldOpen=false
  advance(g,104)
  assert.equal(snapshot(g,'p0').siegeDetails,undefined)
  advance(g,165)
  const a=snapshot(g,'p0'),b=snapshot(g,'p5')
  assert.deepEqual(a.siegeReports,b.siegeReports)
  assert.deepEqual(a.siegeDetails,snapshot(g,'p1').siegeDetails)
  assert.deepEqual(a.siegeDetails,[{wave:4,arrived:1,open:{mid:3,bottom:0,base:2.5},base:{enemy:48,allies:0}}])
  assert.equal(b.siegeDetails[0].arrived,0)
  assert(!('siegeDetails' in delayedObserverView(g)))
  const cards=siegeComparisons(a,0,false)
  assert.equal(cards.length,1)
  assert.match(cards[0].arrival,/1\/2/)
  assert.equal(cards[0].lines.length,3)
  assert.deepEqual(cards[0].lines[0],{label:'Both · Mid ×2',hp:'Enemy −97 · Allies −13',open:'Enemy tower open 3 s'})
  const es=siegeComparisons(b,1,true)[0]
  assert.match(es.arrival,/0\/2/)
  assert.equal(es.lines[0].hp,'Rival −13 · Aliados −97')
  assert.equal(es.lines[2].hp,'Rival 0 · Aliados −48')
})
test('opposite transfers merge by road, partial reports preserve subsecond openings and prior snapshots',()=>{
  const g=setup({...order,lane:'bottom',from:'mid'})
  const t=g.siegeLanes[1].mid.towers[0]
  t.shieldOpen=true
  advance(g,164.75);advance(g,165)
  const a=snapshot(g,'p0'),first=siegeComparisons(a,0,false)[0]
  assert.equal(first.lines[0].label,'Mid · Allies ×2 / Enemy ×0')
  assert.match(first.lines[0].open,/<1 s/)
  g._siegePlan.launched[1]={...order,wave:8,at:210}
  advance(g,210)
  g.result={winner:1,reason:'Ancient destroyed'}
  advance(g,222)
  const b=snapshot(g,'p0'),cards=siegeComparisons(b,0,false,true)
  assert.equal(a.siegeDetails.length,1)
  assert.equal(b.siegeDetails.length,2)
  assert.equal(b.siegeReports.length,3)
  assert.equal(cards.length,1)
  assert.match(cards[0].title,/12 s$/)
  assert.equal(cards[0].arrival,'')
  assert.equal(cards[0].lines[0].open,'Enemy tower open 12 s')
  const legacy=siegeComparisons({siegeReports:a.siegeReports},0,false)[0]
  assert.equal(legacy.arrival,'')
  assert.equal(legacy.lines[0].open,'')
})
test('base arrivals require a cleared road, count separate engines once and exclude a canceled transfer',()=>{
  const g=setup({...order,applied:false})
  const t=g.structures.find(b=>b.team===1&&b.tier===4)
  g.creeps=['a','b'].map(id=>({id,type:'siege',team:0,wave:4,lane:'mid',hp:10,x:t.x,z:t.z}))
  noteSiegeArrival(g,t)
  assert.equal(g._siegePlan.arrivals[0].ids.size,0)
  for(const r of g.siegeLanes[1].mid.racks)r.hp=0
  noteSiegeArrival(g,t)
  g.creeps=[]
  advance(g,165)
  const a=snapshot(g,'p0'),b=snapshot(g,'p5')
  assert.equal(a.siegeDetails[0].arrived,2)
  assert.equal(a.siegeReports.length,1)
  assert(!('arrived' in b.siegeDetails[0]))
})

test('a forfeit between ticks seals a partial comparison exactly once',()=>{
  const g=setup(null)
  g.time=105
  g.end({winner:0,reason:'forfeit'})
  assert.equal(snapshot(g,'p0').siegeReports[0].end,105)
  trackSiege(g)
  assert.equal(snapshot(g,'p0').siegeReports.length,1)
})

test('a spent wave leads with the lane result and distinguishes team damage from escort count',()=>{
  const stats={reason:'lost',seconds:29,peak:2,lane:'top',rally:4,lost:609}
  const en=rallyResult(stats,false)
  assert.match(en.title,/Top wave 4 .*Team damage.*609/)
  assert.match(en.body,/Peak allies within 10 m of the wave · 2 · No troops left \(29 s\)/)
  const es=rallyResult({...stats,reason:'changed',lost:0,seconds:0},true)
  assert.match(es.title,/Superior oleada 4 .*equipo.*0$/)
  assert.match(es.body,/Nueva orden \(<1 s\)/)
})

test('the short recap calls out inner tower progress when the lane is clear',()=>{
  const state={time:165,phase:'live',observerId:'p0',
    siegePlan:{launched:[null,null],orders:[null,null],at:210,closesAt:200},
    siegeReports:[{...order,team:0,end:165,enemy:0}],
    siegeDetails:[{wave:4,base:{enemy:112,allies:0}}]}
  const me={id:'p0',team:0,hp:50}
  assert.equal(siegeSignal(state,me,false,'M',true),'M · Recap · Enemy inner towers −112')
  assert.equal(siegeSignal({...state,siegeDetails:[{wave:4,base:{enemy:0,allies:112}}]},
    {...me,team:1},true,'M',true),'M · Balance · Nuestras torres interiores −112')
})

test('opening announcements translate the same lane command as the ping menu',()=>{
  assert.equal(teamSignalLabel('Top lane','top',true),'Carril superior')
  assert.equal(teamSignalLabel('Bottom lane',null,true),'Carril inferior')
  assert.equal(teamSignalLabel('Mid lane','mid',false),'Mid lane')
  assert.equal(teamSignalLabel('Push mid','mid',true),'Avanzar por Central')
  assert.equal(teamSignalLabel('Group up',null,true),'Reagruparse')
  assert.equal(teamSignalLabel('Roshan',null,true),'Roshan')
})
