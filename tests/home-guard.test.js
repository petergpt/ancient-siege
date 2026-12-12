import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot,stepGame} from '../game/core.js'
import {tickBots} from '../game/bots.js'
import {tickCombat} from '../game/combat.js'
import {readInput} from '../server/protocol.js'
import {assignment,defenseObjective,replyToOrder} from '../game/squad-orders.js'
import {guardRoad} from '../game/home-guard.js'
import {commandBotSiege} from '../game/siege-captain.js'
import {deploySiege} from '../game/siege-plan.js'
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js'
import {activeOrder,atHomePost,orderText} from '../client/lane-map.js'
import {createLaneTravel} from '../client/lane-travel.js'
import {counterOptions} from '../client/siege-orders.js'
import {replyHint} from '../client/squad-replies.js'
import {squadCall} from '../client/squad-hud.js'
import {overheadAxes} from '../client/overhead-input.js'
import {delayedObserverView} from './observer-harness.js'

const dt=1/64,dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function stage(team=0,lane='top',post='ancient',mode='private'){
  const g=createGame({mode,variant:'ancient-assault',seed:1041})
  Object.assign(g,{time:52,tick:3328,phase:'live',nextWave:Infinity})
  const [caller,ally,...bots]=g.players.filter(p=>p.team===team)
  const rival=g.players.find(p=>p.team!==team)
  caller.bot=ally.bot=rival.bot=false
  const {towers,racks}=g.siegeLanes[team][lane]
  const inners=g.structures.filter(b=>b.team===team&&b.tier===4)
  for(const b of towers)b.hp=0
  if(post!=='barracks')for(const b of racks)b.hp=0
  if(post==='ancient')for(const b of inners)b.hp=0
  const state=(p=caller)=>snapshot(g,p.id)
  function send(ping='Defend '+lane,p=caller){
    const frame=readInput({seq:p.input.seq+1,ping},'ancient-assault')
    assert(frame&&setInput(g,p.id,frame))
    tickCombat(g,dt,false)
    return state().squadCall
  }
  return {g,caller,ally,bots,rival,racks,inners,state,send}
}

test('all six entrances resolve the public post through shielded barracks, inner towers and Ancient',()=>{
  for(const team of [0,1])for(const lane of ['top','mid','bottom']){
    const {g,caller,racks,inners,state,send}=stage(team,lane,'barracks')
    racks[1].hp-=40
    const near=defenseObjective(g.structures.map(b=>b.type==='barracks'?{...b,hp:0}:b),team,lane,g.sockets)
    const other=inners.find(t=>t!==near)
    other.shieldOpen=true
    for(const [post,target] of [[racks[1],'barracks'],[racks[0],'barracks'],[other,'inner'],[near,'inner'],[g.sockets[team],'ancient']]){
      const s=state(),preview=defenseObjective(s.structures,team,lane,s.sockets)
      assert.equal(preview.id,post.id)
      const call=send()
      assert.deepEqual(call.home,{id:post.id,target})
      assert.equal(call.until,g.time+20)
      assert.equal(caller.input.mx,0)
      assert.equal(caller.input.mz,0)
      for(const es of [false,true]){
        const name=orderText(call,es)
        assert.match(name,es?/cuartel|interior|Ancestro/:/barracks|inner|Ancient/)
        assert.equal(squadCall(state(),caller,false,es).title,name)
      }
      post.shieldOpen=!post.shieldOpen
      assert.equal(state().squadCall.home.id,post.id)
      if(target==='ancient')post.ancientHp=0
      else post.hp=0
      assert.equal(state().squadCall,null)
      g.time++
    }
    assert.equal(send(),null)
  }
})

test('ordinary alerts reach allies without replacing the volunteers, destination or private replies',()=>{
  const {g,caller,ally,rival,state,send}=stage(1,'bottom','inner','unranked')
  const call=send()
  tickBots(g,dt)
  const roster=state().squadOrder
  assert.equal(roster.members.length,2)
  assert(replyToOrder(g,ally,{call:call.call,answer:'join'}))
  for(const [label,p] of [['Danger',caller],['Contact',ally]]){
    g.time++
    const same=send(label,p)
    assert.equal(same.call,call.call)
    assert.deepEqual(same.joined,[ally.id])
    assert.deepEqual(state(ally).squadCall,same)
    assert(state(ally).events.some(e=>e.label===label&&e.actor===p.id))
    assert(!state(rival).events.some(e=>e.label===label))
    for(const id of roster.members)assert.equal(assignment(g,g.players.find(p=>p.id===id)).point.id,call.home.id)
  }
  assert.equal(state(rival).squadCall,null)
  assert.equal(state(rival).squadOrder,null)
  assert(!Object.hasOwn(delayedObserverView(g),'squadCall'))
  g.time++
  send('Rotate')
  assert.equal(state().squadCall,null)
  assert(!state().squadOrder?.home)
})

test('a solo call keeps the optional route without promising distant bots and clears over deltas',()=>{
  const {g,caller,bots,rival,state,send}=stage(0,'top','ancient','practice')
  for(const b of bots)Object.assign(b,{x:rival.x,z:rival.z})
  assert.equal(state().squadCall,undefined)
  send()
  tickBots(g,dt)
  const s=state(),order=activeOrder(s,0),travel=createLaneTravel()
  assert.equal(s.squadOrder,null)
  assert(order.solo)
  assert.match(replyHint(order,caller,true),/Sin bots/)
  assert.match(replyHint(order,caller,false),/No bots/)
  assert(travel.start(s,caller))
  const encoder=createWireEncoder(),first=encodeState(encoder,s).state
  g.time=order.until
  const cleared=applyStateDelta(first,encodeState(encoder,state()).delta)
  assert.equal(cleared.squadCall,null)
  assert.equal(travel.steer(cleared,caller),null)
})

test('a healthy guard can stay alone, a base race redirects only volunteers, and unreachable paths are refused',()=>{
  for(const team of [0,1]){
    const {g,bots,send,state}=stage(team)
    const site=g.sockets[team],away=g.sockets[1-team]
    const local=guardRoad(g.structures,team,'top',site,bots[0])
    assert(local)
    // An active recall is already excluded by fieldChannel. A completed
    // recall leaves a cooldown, but the returned ally can defend on foot.
    Object.assign(bots[0],local.goal,{recallUntil:g.time+90})
    assert.equal(guardRoad(g.structures,team,'top',site,bots[0],1,()=>false),undefined)
    away.shieldOpen=away.exposed=true
    send()
    tickBots(g,dt)
    assert.deepEqual(state().squadOrder.members,[bots[0].id])
    assert(!assignment(g,bots[1]))
    assert(!assignment(g,bots[2]))
  }
})

test('a public incoming siege can be answered at the Ancient, and cancellation revokes the personal walk',()=>{
  const {g,caller,ally,rival,state,send}=stage(0,'bottom')
  rival.bot=true
  // Obtain a public commitment while the lane still has a damaged tower.
  const t=g.siegeLanes[0].bottom.towers[0]
  t.hp=120
  g.siegeLanes[1].top.towers[0].shieldOpen=true
  commandBotSiege(g)
  t.hp=0
  const s=state(),offer=counterOptions(s.siegePlan,s.time,0,s.structures,true,s.sockets)
  assert.match(offer.posts.hold,/Ancestro.*330 PV/)
  const call=send('Counter hold 4')
  assert.equal(call.home.target,'ancient')
  assert.deepEqual(state().counterRoute.home,call.home)
  assert.equal(state(ally).counterRoute,null)
  const travel=createLaneTravel()
  assert(travel.start(state(),caller))
  g.time++
  send('Contact')
  assert.deepEqual(state().counterRoute.home,call.home)
  deploySiege(g,4,90,0)
  g.time=91
  assert.equal(state().counterRoute,null)
  assert.equal(travel.steer(state(),caller),null)
})

test('J stops when its call, owner, post or safe approach is lost',()=>{
  for(const reason of ['replacement','caller','post','danger','expiry']){
    const {g,caller,ally,send,state,inners}=stage(0,'mid','inner')
    const call=send(),travel=createLaneTravel()
    assert(travel.start(state(ally),ally))
    if(reason==='replacement'){g.time++;send('Push top')}
    if(reason==='caller')caller.deaths++
    if(reason==='post')inners.find(t=>t.id===call.home.id).hp=0
    if(reason==='expiry')g.time=call.until
    const s=state(ally)
    if(reason==='danger')s.creeps.push({...ally,team:1})
    assert.equal(travel.steer(s,ally),null,reason)
    assert.equal(travel.lane,undefined)
  }
})

test('J walks the real player from both fountains to each late post and stops beside it',()=>{
  for(const team of [0,1])for(const [lane,post] of [['bottom','barracks'],['top','inner'],['mid','ancient']]){
    const {g,caller,send,state}=stage(team,lane,post)
    for(const p of g.players)p.bot=false
    const call=send(),travel=createLaneTravel()
    assert(travel.start(state(),caller))
    const s=state()
    for(let i=0;i<20*32;i++){
      s.time=g.time
      const move=travel.steer(s,caller)
      if(!move)break
      const yaw=Math.sin(g.time)
      assert(setInput(g,caller.id,{...overheadAxes(move.mx,move.mz,yaw),yaw,seq:caller.input.seq+1}))
      stepGame(g);stepGame(g)
    }
    assert.equal(travel.notice?.reason,'arrived',[team,lane,post,dist(caller,call)].join(' '))
    assert(dist(caller,call)<7)
    assert(atHomePost(call,caller))
    assert.equal(squadCall(state(),caller,false,false).angle,null)
    assert(g.time<call.until)
  }
})
