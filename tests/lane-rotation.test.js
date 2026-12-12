import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot} from '../game/core.js'
import {tickCombat} from '../game/combat.js'
import {LANES,laneAt,heightAt} from '../game/map.js'
import {projectLane,roadRoute} from '../game/bot-routes.js'
import {createLaneTravel,laneOrder} from '../client/lane-travel.js'
import {overheadAxes} from '../client/overhead-input.js'

const d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function rotation(team,from,lane,kind){
  const g=createGame({mode:'practice',variant:'ancient-assault',seed:735215})
  Object.assign(g,{phase:'live',time:60,tick:3840,nextWave:Infinity})
  for(const q of g.players)q.bot=false
  const p=g.players[team*5],source=g.siegeLanes[team][from].towers[0]
  const point=laneAt(LANES[from],projectLane(LANES[from],source).progress+(team?-13:13))
  Object.assign(p,point,{y:heightAt(point.x,point.z)})
  const post=g.siegeLanes[kind==='push'?1-team:team][lane].towers[0]
  const state={...snapshot(g,p.id),matchId:'rotation',mode:'practice',variant:'ancient-assault',
    squadCall:null,squadOrder:null,counterRoute:{kind,lane,x:post.x,z:post.z,until:140}}
  return {g,p,post,state,guide:createLaneTravel()}
}

test('a live personal reply offers its own lane, including when nobody volunteers',()=>{
  const {state,p,guide}=rotation(0,'bottom','mid','defend')
  assert.deepEqual(laneOrder(state,p),{...state.counterRoute,personal:true,counter:true})
  state.squadOrder={kind:'push',lane:'top',x:1,z:1,until:150}
  assert.equal(laneOrder(state,p).lane,'mid')
  assert.deepEqual(laneOrder({...state,time:140},p),state.squadOrder)
  assert.deepEqual(laneOrder({...state,counterRoute:{...state.counterRoute,x:NaN}},p),state.squadOrder)
  assert.equal(guide.steer(state,p),null,'the offer cannot move the caller')
})

test('restricted paths never fall back through a hazard or poison an unrestricted endpoint cache',()=>{
  const {g,p,post}=rotation(0,'top','bottom','push')
  const point=laneAt(LANES.bottom,projectLane(LANES.bottom,post).progress-24)
  const control=roadRoute(p,point,g.structures,p.team)
  assert(control.length>1)
  assert.deepEqual(roadRoute(p,point,g.structures,p.team,()=>false),[])
  assert.deepEqual(roadRoute(p,point,g.structures,p.team),control)
})

for(const [team,from,lane,kind] of [[0,'bottom','top','push'],[0,'mid','bottom','defend'],
    [1,'mid','top','push'],[1,'top','bottom','defend']]){
  test('cross from '+from+' to '+kind+' '+lane+' on side '+team+' with free look and slow steering',()=>{
    const {g,p,post,state,guide}=rotation(team,from,lane,kind)
    assert(guide.start(state,p))
    assert.equal(guide.lane,lane)
    assert(guide.route.length)
    for(let seq=1;seq<=600;seq++){
      state.tick=g.tick;state.time=g.time
      if(seq%2===1)state.field=snapshot(g,p.id).field
      const move=guide.steer(state,p)
      if(!move)break
      const yaw=2*Math.sin(g.time)
      assert(setInput(g,p.id,{...overheadAxes(move.mx,move.mz,yaw),yaw,seq}))
      for(let j=0;j<8;j++){
        g.tick++;g.time+=1/64
        tickCombat(g,1/64,false)
        for(const t of g.structures)if(t.type==='tower'&&t.team!==team&&t.hp>0)
          assert(d(p,t)>=19.5,'walk entered danger at '+t.id)
      }
    }
    assert.equal(guide.notice?.reason,'arrived')
    assert.equal(guide.lane,undefined)
    assert.deepEqual(guide.route,[])
    const gap=d(p,post)
    assert(kind==='push'?gap>=19.5&&gap<32:gap<10,'distance '+gap)
  })
}

test('a falling post, a newly visible enemy and cancellation each clear the actual route',()=>{
  const {state,p,post,guide}=rotation(1,'top','bottom','defend')
  assert(guide.start(state,p))
  const gone=state.structures.map(b=>b.id===post.id?{...b,hp:0}:b)
  assert.equal(guide.steer({...state,structures:gone},p),null)
  assert.equal(guide.notice.reason,'tower')
  assert.deepEqual(guide.route,[])
  assert(guide.start(state,p))
  const danger={team:0,hp:100,x:p.x+10,z:p.z}
  assert.equal(guide.steer({...state,players:[...state.players,danger]},p),null)
  assert.equal(guide.notice.reason,'danger')
  assert(guide.start(state,p))
  guide.cancel()
  assert.deepEqual(guide.route,[])
  assert.equal(guide.steer(state,p),null)
})

test('without an order J walks out of the woods on both sides and hands control back on the road',()=>{
  for(const team of [0,1]){
    const {g,p,guide}=rotation(team,'top','mid','push')
    const x=team?39:-39,z=team?17:-17
    Object.assign(p,{x,z,y:heightAt(x,z)})
    g.players=[p]
    Object.assign(g,{variant:'ancient-assault',mode:'practice',observerId:p.id,matchId:'woods',creeps:[],field:[]})
    const offer=guide.choice(g,p)
    assert.equal(offer.kind,'road')
    assert.equal(guide.lane,undefined)
    assert(guide.start(g,p))
    for(let seq=1;seq<=400;seq++){
      const move=guide.steer(g,p)
      if(!move)break
      assert(setInput(g,p.id,{...overheadAxes(move.mx,move.mz,0),yaw:0,seq}))
      for(let i=0;i<4;i++){g.tick++;g.time+=1/64;tickCombat(g,1/64,false)}
    }
    assert.equal(guide.notice?.reason,'road')
    assert(projectLane(LANES[offer.lane],p).distance<3.5)
    assert.equal(guide.lane,undefined,'returning to the road hands control back')
    assert.notEqual(guide.choice(g,p)?.kind,'road')
    assert.equal(guide.pinned(g,p),null)
  }
})

test('road recovery yields to danger and never replaces a deliberate lane',()=>{
  const {state,p,guide}=rotation(0,'top','mid','push')
  Object.assign(p,{x:-39,z:-17,y:heightAt(-39,-17)})
  state.counterRoute=null
  state.creeps=[];state.players=[p];state.field=[]
  assert(guide.start(state,p))
  state.players.push({...p,id:'rival',team:1})
  assert.equal(guide.steer(state,p),null)
  assert.equal(guide.notice.reason,'danger')
  assert(guide.pin(state,p,'bottom'))
  assert.equal(guide.choice(state,p).lane,'bottom')
  assert.notEqual(guide.choice(state,p).kind,'road')
})

for(const variant of ['tower-race','ancient-assault'])for(const team of [0,1]){
  test(variant+' resumes Mid after the outer tower and its order disappear for side '+team,()=>{
    const {g,p,guide}=rotation(team,'mid','mid','push')
    const [first,second]=g.siegeLanes[1-team].mid.towers
    const sign=team?-1:1
    const pt=laneAt(LANES.mid,projectLane(LANES.mid,first).progress-sign*76)
    Object.assign(p,pt,{y:heightAt(pt.x,pt.z)})
    g.players=[p]
    Object.assign(g,{variant,mode:'practice',observerId:p.id,matchId:'continue',creeps:[],field:[],
      squadOrder:{kind:'push',lane:'mid',x:first.x,z:first.z,until:g.time+15}})
    assert(guide.start(g,p))
    first.hp=0;g.squadOrder=null
    assert.equal(guide.steer(g,p),null)
    assert.equal(guide.notice.reason,'tower')
    assert.equal(guide.choice(g,p)?.tower?.id,second.id)
    assert.equal(guide.steer(g,p),null,'a second press is required')
    assert(guide.start(g,p))
    for(let seq=1;seq<=640;seq++){
      const move=guide.steer(g,p)
      if(!move)break
      assert(setInput(g,p.id,{...overheadAxes(move.mx,move.mz,0),yaw:0,seq}))
      for(let i=0;i<4;i++){g.tick++;g.time+=1/64;tickCombat(g,1/64,false)}
      assert(d(p,second)>19.5)
    }
    assert(d(p,second)<27,JSON.stringify({gap:d(p,second),stop:guide.notice}))
    assert.equal(guide.lane,undefined)
    assert.equal(guide.pinned(g,p),null)
    assert.equal(guide.choice(g,p),null,'no offer to advance when already at the handoff')
    assert.equal(g.squadOrder,null)
  })
}

test('Tower Race can rejoin the road, respects a deliberate order and stops for a newly visible opponent',()=>{
  const {state,p,guide}=rotation(0,'top','mid','push')
  Object.assign(p,{x:-39,z:-17,y:heightAt(-39,-17)})
  Object.assign(state,{variant:'tower-race',creeps:[],players:[p],field:[]})
  assert(guide.choice(state,p).counter)
  state.counterRoute=null
  assert.equal(guide.choice(state,p).kind,'road')
  assert(guide.start(state,p))
  state.players.push({...p,id:'rival',team:1})
  assert.equal(guide.steer(state,p),null)
  assert.equal(guide.notice.reason,'danger')
  assert.equal(guide.lane,undefined)
})
