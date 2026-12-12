import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot,stepGame,setInput} from '../game/core.js'
import {assignment,issueOrder,replyToOrder} from '../game/squad-orders.js'
import {rallyPoint,rallyUnits} from '../game/wave-rally.js'
import {readInput,seatPlayer} from '../server/protocol.js'
import {createLaneTravel} from '../client/lane-travel.js'
import {activeOrder,orderText} from '../client/lane-map.js'
import {rallyOptions} from '../client/wave-rally.js'
import {overheadAxes} from '../client/overhead-input.js'
import {delayedObserverView} from './observer-harness.js'

const request={call:0,answer:'rally',lane:'mid',rally:1}
function fixture(team=0,mode='private',bots=false){
  const variant='ancient-assault',g=createGame({mode,variant,seed:332})
  const [caller,ally]=g.players.filter(p=>p.team===team),foe=g.players.find(p=>p.team!==team)
  Object.assign(g,{phase:'live',time:0,soloOpeningPending:false})
  for(const p of bots?[caller]:g.players)p.bot=false
  stepGame(g)
  const snap=(p=caller)=>({...snapshot(g,p.id),mode,variant,matchId:'rally'})
  return {g,caller,ally,foe,snap}
}
test('the map and host select an exact friendly wave, preserve it across deaths and retire it at the last survivor',()=>{
  for(const team of [0,1]){
    const {g,caller,ally,foe,snap}=fixture(team,'unranked')
    assert.deepEqual(rallyOptions(snap(),caller).map(r=>[r.key,r.units.length]),[['top-1',4],['mid-1',4],['bottom-1',4]])
    assert(replyToOrder(g,caller,request))
    const offer=snap(ally).squadCall
    assert.equal(orderText(offer,false),'Wave 1 · Mid')
    assert.equal(orderText(offer,true),'Oleada 1 · Central')
    assert(replyToOrder(g,ally,{call:offer.call,answer:'join'}))
    assert.equal(snap(foe).squadCall,null)
    assert(!Object.hasOwn(delayedObserverView(g),'squadCall'))
    for(const p of [caller,ally]){p.hp=0;p.deaths++}
    assert.deepEqual(snap(ally).squadCall.joined,[ally.id])
    for(const p of [caller,ally])p.hp=100
    const units=rallyUnits(g,team,offer)
    const last=units.pop()
    for(const c of units)c.hp=0
    assert.equal(snap().squadCall.troops,1)
    assert.equal(snap().squadCall.x,Math.round(last.x*10)/10)
    assert.equal(rallyPoint(rallyUnits(snap(ally),team,offer)).id,last.id)
    g.creeps.push({...last,id:'c:'+team+':mid:2:0',wave:2})
    last.hp=0
    assert.equal(snap().squadCall,null)
  }
})
test('invalid and stale calls cannot retarget the group or impersonate its caller',()=>{
  for(const change of [{rally:0},{rally:1.5},{lane:'away'},{call:-1},{call:null}]){
    assert.equal(readInput({seq:1,squadReply:{...request,...change}},'ancient-assault'),null)
  }
  assert.deepEqual(readInput({seq:1,squadReply:{...request,team:1,actor:'other'}},'ancient-assault').squadReply,request)
  for(const end of ['cancel','timeout','replace','seat','caller']){
    const {g,caller,ally,snap}=fixture()
    assert(!replyToOrder(g,caller,{...request,rally:7}))
    assert(replyToOrder(g,caller,request))
    const {call,until}=snap().squadCall
    assert(replyToOrder(g,ally,{call,answer:'join'}))
    assert(!replyToOrder(g,ally,{...request,lane:'top'}))
    assert(!replyToOrder(g,caller,{...request,lane:'top',call}),'cooldown')
    issueOrder(g,ally,{label:'Danger',x:1,z:2,inputSeq:8})
    assert.equal(snap().squadCall.call,call)
    if(end==='cancel')assert(replyToOrder(g,caller,{call,answer:'withdraw'}))
    if(end==='timeout')g.time=until
    if(end==='replace')assert(replyToOrder(g,ally,{...request,lane:'top',call}))
    if(['seat','caller'].includes(end)){
      const p=end==='seat'?ally:caller
      seatPlayer(g,{playerId:p.id,ack:0,rejoining:true},true)
    }
    assert(!replyToOrder(g,ally,{call,answer:'withdraw'}))
    if(end==='seat'||end==='replace')assert.deepEqual(snap().squadCall.joined,[])
    else assert.equal(snap().squadCall,null)
  }
})
test('solo bots accept the exact wave and leave it when the player ends the call',()=>{
  const {g,caller,snap}=fixture(0,'practice',true)
  assert(replyToOrder(g,caller,request))
  for(let i=0;i<32;i++)stepGame(g)
  const call=activeOrder(snap(),0)
  assert.equal(call.solo,true)
  assert.equal(call.members.length,2)
  for(const id of call.members)assert.equal(assignment(g,g.players.find(p=>p.id===id)).rally,1)
  assert(replyToOrder(g,caller,{call:call.call,answer:'withdraw'}))
  assert.equal(snap().squadOrder,null)
  assert.equal(snap().squadCall,null)
})
test('joining is voluntary, a previous pin survives, and losing or leaving the call stops travel',()=>{
  const {g,caller,ally,snap}=fixture()
  const travel=createLaneTravel()
  assert(travel.pin(snap(ally),ally,'top'))
  assert(replyToOrder(g,caller,request))
  const {call}=snap().squadCall
  assert.equal(travel.choice(snap(ally),ally).lane,'top')
  assert(replyToOrder(g,ally,{call,answer:'join'}))
  assert.equal(travel.choice(snap(ally),ally).rally,1)
  assert(travel.start(snap(ally),ally))
  assert(replyToOrder(g,ally,{call,answer:'withdraw'}))
  assert.equal(travel.steer(snap(ally),ally),null)
  assert.equal(travel.notice.reason,'rallyEnded')
  assert.equal(travel.choice(snap(ally),ally).lane,'top')
  assert(replyToOrder(g,ally,{call,answer:'join'}))
  assert(travel.pin(snap(ally),ally,'bottom'))
  assert.equal(travel.choice(snap(ally),ally).lane,'bottom')
})
for(const team of [0,1])for(const lane of ['top','mid','bottom']){
  test('returned volunteer meets moving '+lane+' wave for team '+team,t=>{
    const {g,caller,ally,snap}=fixture(team)
    // Isolate motion. Stage a death and fountain return, then run the normal
    // clock, client route, owner input and simulation against the moving wave.
    g.creeps=g.creeps.filter(c=>c.team===team&&c.lane===lane)
    for(const p of g.players)if(p!==ally&&p!==caller)p.connected=false
    assert(replyToOrder(g,caller,{...request,lane}))
    const {call}=snap().squadCall
    assert(replyToOrder(g,ally,{call,answer:'join'}))
    ally.hp=0;ally.deaths++
    assert.equal(snap(ally).squadCall.call,call)
    ally.hp=100
    const travel=createLaneTravel()
    let gap,start
    for(let i=0;i<64*40;i+=4){
      const s=snap(ally),me=s.players.find(p=>p.id===ally.id),point=rallyPoint(rallyUnits(s,team,s.squadCall))
      assert(point)
      gap=Math.hypot(point.x-me.x,point.z-me.z)
      if(!i){start=gap;assert(travel.start(s,me))}
      const move=travel.steer(s,me)
      if(!move)break
      const yaw=1+Math.sin(g.time)
      assert(setInput(g,ally.id,{...overheadAxes(move.mx,move.mz,yaw),yaw,seq:i+1}))
      for(let j=0;j<4;j++)stepGame(g)
    }
    t.diagnostic(JSON.stringify({start,gap,seconds:g.time,reason:travel.notice?.reason}))
    assert.equal(travel.notice?.reason,'joined')
    assert(gap<=6)
  })
}

test('the report freezes the team window, counts each hero once, and omits shared inner towers and later damage',()=>{
  const {g,caller,ally,foe,snap}=fixture()
  assert(replyToOrder(g,caller,request))
  const units=rallyUnits(g,0,request)
  for(const p of [caller,ally])Object.assign(p,{x:units[0].x,z:units[0].z})
  const tower=g.siegeLanes[1].mid.towers[0]
  tower.hp-=97
  g.siegeLanes[1].top.towers[0].hp-=35
  g.structures.find(t=>t.team===1&&t.tier===4).hp-=14
  stepGame(g)
  const stats=snap().squadCall.stats
  assert.equal(stats.peak,2)
  assert.equal(stats.lost,97)
  for(const c of units)c.hp=0
  stepGame(g)
  tower.hp-=20
  const report=snap().rallyReport
  assert.deepEqual(report,{...stats,reason:'lost'})
  assert.deepEqual(snap(ally).rallyReport,report)
  assert.equal(snap(foe).rallyReport,undefined)
  assert(!Object.hasOwn(delayedObserverView(g),'rallyReport'))
})
