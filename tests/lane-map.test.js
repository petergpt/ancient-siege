import assert from 'node:assert/strict'
import test from 'node:test'
import {BUILDINGS,LANDMARKS,SOCKETS,LIMIT} from '../game/map.js'
import {laneReport,activeOrder,orderText,projectLane} from '../client/lane-map.js'
import {mapTarget,bindMapOrders,mapOrders} from '../client/map-orders.js'

const fixture = () => ({time:40,phase:'live',structures:BUILDINGS.map(b=>({...b,hp:400}))})
test('losing a tower moves just that road’s control boundary towards the losing base',()=>{
  for (const team of [0,1]) for (const lane of ['top','mid','bottom']) {
    const s=fixture()
    const before=laneReport(s,team)
    for(let tier=1;tier<=3;tier++){
      const tower=s.structures.find(t=>t.id==='tower-'+team+'-'+lane+'-'+tier)
      const read=()=>laneReport(s,team).find(r=>r.lane===lane)
      assert.equal(read().standing[team],tower)
      assert.equal(read().defend,false)
      tower.shieldOpen=true
      const previous=read()
      assert.equal(previous.defend,true)
      assert.equal(laneReport(s,1-team).find(r=>r.lane===lane).defend,false)
      tower.hp=0
      const next=read()
      assert.equal(next.defend,false)
      assert(team ? next.split>previous.split : next.split<previous.split)
    }
    for (const row of laneReport(s,team)) if (row.lane!==lane)
      assert.equal(row.split,before.find(r=>r.lane===row.lane).split)
  }
})

test('only allied living waves and unexpired team reports place front markers',()=>{
  const s=fixture(),row=(team,observer=false)=>laneReport(s,team,observer).find(r=>r.lane==='mid')
  s.creeps=[{lane:'mid',team:0,hp:1,x:-25,z:20},{lane:'mid',team:0,hp:1,x:20,z:-17},
    {lane:'mid',team:0,hp:0,x:30,z:-25},{lane:'mid',team:1,hp:1,x:-20,z:18}]
  assert.equal(row(0).fronts[0].x,20)
  assert.equal(row(0).fronts[1],null)
  assert.equal(row(1).fronts[0],null)
  assert.equal(row(1).fronts[1].x,-20)
  assert.equal(row(-1,true).fronts[1].x,-20)
  const report={lane:'mid',team:1,x:-7,z:5,at:39.5,ends:40.25}
  s.waveFronts=[report]
  assert.equal(row(0).fronts[1].x,-7)
  s.time=40.25
  assert.equal(row(0).fronts[1],null)
  s.time=39
  assert.equal(row(0).fronts[1],null)
})

test('live team and automatic orders expire, hide across teams, and translate',()=>{
  const state=fixture()
  state.players=[{id:'p0',team:0},{id:'p1',team:0,bot:true}]
  const order=state.squadOrder={actor:'p0',members:['p1'],kind:'defend',lane:'bottom',x:2,z:3,until:50}
  assert.equal(activeOrder(state,0),order)
  assert.equal(activeOrder(state,1),null)
  assert.equal(orderText(order,false),'Defend · Bottom')
  assert.equal(orderText(order,true),'Defender · Inferior')
  order.actor=null
  assert.equal(activeOrder(state,0),order)
  state.time=50
  assert.equal(activeOrder(state,0),null)
  state.time=44;state.phase='ended'
  assert.equal(activeOrder(state,0),null)
})

test('map intersections and the buttons share the same lane call, no accidental order at a base or camp',()=>{
  for(const p of SOCKETS) assert.equal(mapTarget(p.x,p.z),null)
  for(const p of LANDMARKS.filter(t=>t.kind==='camp')) assert.equal(mapTarget(p.x,p.z)?.camp,p)
  assert.equal(mapTarget(NaN,0),null)
  const signals=[]
  const canvas={getBoundingClientRect:()=>({left:25,top:100,width:500,height:500}),addEventListener(type,cb){this[type]=cb}}
  const orders={hidden:false,querySelector(query){return {click(){signals.push(query)}}}}
  bindMapOrders(canvas,orders,false)
  for(const [x,z,lane] of [[0,0,'mid'],[-78,-22,'top'],[25,75,'bottom']]){
    const at=q=>500*(.5+.93*q/(2*LIMIT))
    assert(projectLane(lane,x,z).offset2<5)
    canvas.click({clientX:25+at(x),clientY:100+at(z)})
    assert.equal(signals.at(-1),'[data-lane-order="'+lane+'"]')
  }
  orders.hidden=true
  canvas.click({clientX:275,clientY:350})
  assert.equal(signals.length,3)
  for(const es of [true,false]) for(const ping of ['Top lane','Mid lane','Bottom lane','Group up'])
    assert(mapOrders(es).includes('data-ping="'+ping+'"'))
})
