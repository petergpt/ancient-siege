import assert from 'node:assert/strict'
import test from 'node:test'
import {createGame,snapshot} from '../game/core.js'
import {tickBots} from '../game/bots.js'
import {tickRally} from '../game/reinforcements.js'
import {LANES,laneAt,heightAt} from '../game/map.js'
import {projectLane} from '../game/bot-routes.js'
import {assignment,issueOrder,updateOrders} from '../game/squad-orders.js'
import {planApproach,pushWindow} from '../game/push-window.js'
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js'
import {activeOrder,orderText} from '../client/lane-map.js'
import {attackStatus} from '../client/map-orders.js'
import {laneOrder} from '../client/lane-travel.js'
import {squadCall} from '../client/squad-hud.js'
import {pushText} from '../client/push-window.js'
import {delayedObserverView} from './observer-harness.js'

function fixture(team=0){
  const g=createGame({mode:'private',variant:'ancient-assault',seed:937})
  g.phase='live';g.time=120;g.tick=9280
  const own=g.players.filter(p=>p.team===team),other=g.players.filter(p=>p.team!==team)
  const [caller,a,b]=own
  caller.bot=false;other[0].bot=false
  const front=g.siegeLanes[1-team].mid,post=front.towers[0]
  const path=LANES.mid,side=team?1:-1
  const behind=(goal,n)=>laneAt(path,projectLane(path,goal).progress+side*n)
  const place=(p,at)=>Object.assign(p,at,{y:heightAt(at.x,at.z)})
  place(a,behind(post,27));place(b,behind(post,34))
  const wave=(point,d=45)=>{
    g.creeps=[0,1].map(i=>place({id:'friend'+i,kind:'creep',type:'melee',team,lane:'mid',wave:5,hp:80,maxHp:80},behind(point,d+i)))
  }
  wave(post)
  const step=(s=.6)=>{g.time+=s;g.tick+=Math.round(64*s);updateOrders(g)}
  return {g,own,other,caller,a,b,post,front,team,behind,place,wave,step}
}
for(const team of [0,1]){
  test('reachable allies commit before the old 27 m trigger on side '+team,()=>{
    const {g,caller,a,b,post,other}=fixture(team)
    updateOrders(g)
    const order=assignment(g,a)
    assert(order?.approach);assert.equal(order.point,post)
    assert.equal(assignment(g,b),order)
    assert.equal(assignment(g,caller),null)
    assert.deepEqual(pushWindow(g,team,order),{push:{stage:'escort',target:'tower'}})
    const before=planApproach(g,team).members.map(m=>m.p.id)
    for(const enemy of other)Object.assign(enemy,{x:post.x,z:post.z,hp:1})
    g.creeps.push({...g.creeps[0],team:1-team})
    assert.deepEqual(planApproach(g,team).members.map(m=>m.p.id),before)
  })
  test('a human defense call immediately takes priority on side '+team,()=>{
    const {g,caller,a,post,own,step}=fixture(team)
    updateOrders(g);assert(assignment(g,a)?.approach)
    const target=g.siegeLanes[team].top.towers[0]
    issueOrder(g,caller,{label:'Defend top',lane:'top',anchor:target.id,inputSeq:8})
    post.shieldOpen=true;step()
    const orders=own.map(p=>assignment(g,p)).filter(Boolean)
    assert.equal(orders.length,2)
    assert(orders.every(o=>o.caller===caller && o.kind==='defend' && o.point===target))
  })
  test('an escort stays with a live lane through the inner towers on side '+team,()=>{
    const {g,front,a,b,place,behind,wave,step}=fixture(team)
    for(const t of [...front.towers,...front.racks])t.hp=0
    const inner=g.structures.filter(t=>t.team!==team&&t.tier===4)
    const site=g.sockets[1-team]
    place(a,behind(site,30));place(b,behind(site,33));wave(site,44)
    updateOrders(g)
    const first=assignment(g,a)
    assert(first?.approach);assert(inner.includes(first.point))
    assert.equal(pushWindow(g,team,first).push.target,'inner')
    first.point.hp=0;step()
    const last=assignment(g,a).point
    assert(inner.includes(last)&&last.hp>0)
    last.hp=0;site.exposed=true;step()
    assert.equal(assignment(g,a).point,site)
    site.shieldOpen=true
    assert.deepEqual(pushWindow(g,team,first),{push:{stage:'open',target:'ancient'}})
    site.shieldOpen=false;site.ancientAwaitingWave=true
    wave(site,6)
    assert.deepEqual(pushWindow(g,team,first),{})
    wave(site,42)
    assert.equal(pushWindow(g,team,first).push.stage,'escort')
  })
}
test('new inner danger, losing the allied wave or dying cancels the detour',()=>{
  for(const disrupt of [
    ({g})=>g.siegeLanes[0].bottom.towers[2].shieldOpen=true,
    ({g})=>g.creeps.length=0,
    ({a})=>a.deaths++
  ]){
    const f=fixture()
    updateOrders(f.g);assert(assignment(f.g,f.a)?.approach)
    disrupt(f);f.step()
    assert(!assignment(f.g,f.a)?.approach)
  }
})
test('an ammo request or stale tower click leaves the escort intact but a fresh order releases it',()=>{
  const {g,caller,a}=fixture()
  updateOrders(g)
  const first=assignment(g,a)
  assert(first?.approach)
  issueOrder(g,caller,{label:'Need ammo',inputSeq:1})
  assert.equal(assignment(g,a),first)
  issueOrder(g,caller,{label:'Push mid',lane:'mid',anchor:'retired',inputSeq:2})
  assert.equal(assignment(g,a),first)
  issueOrder(g,caller,{label:'Group up',inputSeq:3})
  assert.notEqual(assignment(g,a),first)
})
test('only living friendly escorts count, including reinforcements after they actually join',()=>{
  const {g}=fixture()
  const anchor=Object.assign(g.creeps[0],{yaw:0,progress:70})
  const beacon={kind:'beacon',id:'rally',team:0,x:anchor.x,z:anchor.z,hp:1,
    _lane:'mid',_wave:anchor.wave,ends:g.time+1}
  g.effects.push(beacon)
  g.creeps[1].hp=0
  assert.equal(planApproach(g,0),null)
  g.creeps[0].type='siege';assert(planApproach(g,0))
  g.creeps[0].type='melee'
  tickRally(g,beacon)
  assert.equal(planApproach(g,0),null)
  g.time=beacon.ends
  tickRally(g,beacon)
  assert.equal(g.creeps.filter(c=>c._waveCallId===beacon.id).length,2)
  assert(planApproach(g,0))
  g.creeps.forEach(c=>c.team=1)
  assert.equal(planApproach(g,0),null)
})
test('a nearby wave does not justify a rotation from across the map',()=>{
  const {g,a,b}=fixture()
  for(const p of [a,b])Object.assign(p,{x:-96,z:96})
  assert.equal(planApproach(g,0),null)
})
test('the friendly cue changes in the wire delta and clears on lost escort',()=>{
  const {g,caller,post,other}=fixture()
  tickBots(g,1/64)
  const view=()=>snapshot(g,caller.id)
  const wire=createWireEncoder()
  const first=encodeState(wire,view()).state
  assert.deepEqual(first.squadOrder?.push,{stage:'escort',target:'tower'})
  assert.equal(laneOrder(first,caller).lane,'mid')
  assert.equal(squadCall(first,caller,false,false).title,'Escort · Mid')
  assert.equal(snapshot(g,other[0].id).squadOrder,null)
  assert(!Object.hasOwn(delayedObserverView(g),'squadOrder'))
  post.shieldOpen=true;g.tick++;g.time+=1/64
  const second=applyStateDelta(first,encodeState(wire,view()).delta)
  assert.equal(second.squadOrder.push.stage,'open')
  assert.equal(squadCall(second,caller,true,true).title,'Torre abierta · Central')
  post.shieldOpen=false;g.creeps.length=0;g.tick++;g.time+=1/64
  const third=applyStateDelta(second,encodeState(wire,view()).delta)
  assert(!third.squadOrder?.push)
})
test('a human push keeps replies, travel and map text synchronized',()=>{
  const {g,caller,post}=fixture()
  issueOrder(g,caller,{label:'Push mid',lane:'mid',anchor:post.id,inputSeq:9})
  tickBots(g,1/64)
  const state=snapshot(g,caller.id),order=activeOrder(state,caller.team)
  assert.equal(order.actor,caller.id);assert.equal(order.members.length,2)
  assert.equal(order.push.stage,'escort')
  assert.equal(laneOrder(state,caller).call,order.call)
  assert.equal(squadCall(state,caller,false,false).replies.call,order.call)
  assert.equal(orderText(order,false),pushText(order,false))
})
test('ordinary and malformed orders receive no stage label',()=>{
  for(const order of [null,{kind:'push',lane:'mid'},{kind:'defend',lane:'mid',push:{stage:'open',target:'tower'}},
    {kind:'push',lane:'unknown',push:{stage:'open',target:'tower'}}])assert.equal(pushText(order),null)
  const {g,post}=fixture()
  g.options.variant='lane-camp'
  assert.deepEqual(pushWindow(g,0,{kind:'push',point:post,lane:'mid'}),{})
})

test('the first siege launch preserves the opening and the next rotation checks road distance',()=>{
  const {g,a,b,wave,post,place,behind}=fixture()
  g.time=89
  assert.equal(planApproach(g,0),null)
  g.time=90
  assert(planApproach(g,0))
  wave(post,30)
  b.hp=0
  // Across the Mid bend, this clear spot is 30 m from the rendezvous in a
  // straight line. The usable road is 49 m, beyond this wave's 36 m budget.
  place(a,{x:-35,z:1})
  assert.equal(planApproach(g,0),null)
  place(a,behind(post,30))
  assert.equal(planApproach(g,0).members[0].p,a)
})

test('the announced target advances to barracks and yields to a threatened home Ancient',()=>{
  const {g,post,front,wave,a,step}=fixture()
  updateOrders(g)
  const order=assignment(g,a)
  assert.equal(order.point,post)
  for(const b of front.towers)b.hp=0
  wave(front.racks[0])
  step()
  assert.equal(assignment(g,a),order)
  assert.equal(pushWindow(g,0,order).push.target,'barracks')
  g.sockets[0].exposed=true;g.sockets[0].shieldOpen=true
  step()
  assert.equal(assignment(g,a),null)
})

test('a fractured Ancient asks for a fresh wave on the map and strip until the actual opening',()=>{
  for(const team of [0,1]){
    const {g,caller,a,front}=fixture(team)
    for(const b of [...front.towers,...front.racks,...g.structures.filter(t=>t.team!==team&&t.tier===4)])b.hp=0
    const site=g.sockets[1-team]
    site.exposed=true
    assert.deepEqual(attackStatus(site,false),{open:false,text:'Shield up'})
    site.ancientPhase='fractured';site.ancientAwaitingWave=true
    issueOrder(g,caller,{label:'Push mid',lane:'mid',anchor:site.id,inputSeq:2})
    const state=snapshot(g,caller.id)
    assert.equal(state.sockets[1-team].ancientAwaitingWave,true)
    assert.deepEqual(attackStatus(site,true),{open:false,text:'Otra oleada'})
    assert.equal(orderText(activeOrder(state,team),false),'Bring a new wave · Mid')
    const original=state.squadCall
    state.squadCall=null
    state.squadOrder={...original,actor:null,members:[a.id],push:{stage:'escort',target:'ancient'}}
    assert.equal(squadCall(state,caller,true,true).title,'Trae otra oleada · Central')
    assert.equal(state.squadOrder.push.fresh,undefined)
    state.squadOrder.x+=5
    assert.equal(activeOrder(state,team).push.fresh,undefined)
    state.squadOrder.x-=5
    Object.assign(state.sockets[1-team],{ancientAwaitingWave:false,shieldOpen:true})
    state.squadOrder.push.stage='open'
    assert.equal(squadCall(state,caller,false,false).title,'Ancient open · Mid')
    assert.deepEqual(attackStatus(state.sockets[1-team],false),{open:true,text:'Open'})
  }
  assert.deepEqual(attackStatus({exposed:true},true),{open:true,text:'Abierto'})
})
