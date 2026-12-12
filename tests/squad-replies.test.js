import assert from 'node:assert/strict'
import test from 'node:test'
import {createGame,setInput,snapshot,stepGame} from '../game/core.js'
import {assignment,replyToOrder} from '../game/squad-orders.js'
import {readInput,seatPlayer} from '../server/protocol.js'
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js'
import {delayedObserverView} from './observer-harness.js'
import {activeOrder} from '../client/lane-map.js'
import {laneOrder} from '../client/lane-travel.js'
import {squadCall} from '../client/squad-hud.js'
import {replyHint} from '../client/squad-replies.js'

function setup(mode='private',team=0,bots=false,variant='ancient-assault'){
  const g=createGame({mode,variant,seed:1041})
  Object.assign(g,{phase:'live',time:1,tick:64,nextWave:Infinity})
  const [caller,ally,third]=g.players.filter(p=>p.team===team)
  const rival=g.players.find(p=>p.team!==team)
  for(const p of bots?[caller,ally,rival]:g.players)p.bot=false
  const state=(p=caller)=>snapshot(g,p.id)
  const input=(p,command)=>{
    const frame=readInput({seq:p.input.seq+1,yaw:p.yaw,...command},variant)
    assert(frame && setInput(g,p.id,frame))
  }
  const send=(ping='Defend top')=>{input(caller,{ping});stepGame(g);return state().squadCall}
  const reply=(p,answer,call=state().squadCall?.call)=>input(p,{squadReply:{answer,call}})
  return {g,caller,ally,rival,third,state,send,reply}
}

test('two live teams can acknowledge, pass, change or withdraw without a bot, movement or game rewards',()=>{
  for(const team of [0,1])for(const mode of ['private','unranked']){
    const {g,caller,ally,rival,third,state,send,reply}=setup(mode,team)
    const c=send(team?'Push bottom':'Defend top')
    assert.equal(c.kind,team?'push':'defend')
    assert.equal(state().squadOrder,null)
    assert.equal(state(rival).squadCall,null)
    assert(!Object.hasOwn(delayedObserverView(g),'squadCall'))
    const before=[ally.x,ally.z,ally.hp,ally.credits,ally._matchXp?.xp,ally.toolReadyAt]
    const count=g.eventCount
    reply(ally,'join');reply(third,'decline')
    assert.equal(g.eventCount,count,'no social event enters the public stream')
    const now=state().squadCall
    assert.deepEqual(now.joined,[ally.id]);assert.deepEqual(now.declined,[third.id])
    assert.deepEqual(state(ally).squadCall,now)
    assert.deepEqual(state(third).squadCall,now)
    assert.equal(state(rival).squadCall,null)
    assert.equal(assignment(g,ally),null)
    assert.equal(ally.input.mx,0);assert.equal(ally.input.mz,0)
    assert.deepEqual([ally.x,ally.z,ally.hp,ally.credits,ally._matchXp?.xp,ally.toolReadyAt],before)
    assert(!Object.hasOwn(delayedObserverView(g),'squadCall'))
    reply(ally,'join');reply(third,'join')
    assert.deepEqual(state().squadCall.joined,[ally.id,third.id])
    reply(ally,'withdraw');reply(third,'withdraw')
    assert.deepEqual(state().squadCall,c)
    reply(rival,'join');reply(caller,'join')
    assert.deepEqual(state().squadCall,c)
  }
})

test('bot assignments and tactical targets survive human responses independently',()=>{
  const {g,caller,ally,third,state,send,reply}=setup('private',0,true)
  send('Push mid')
  for(let i=0;i<18;i++)stepGame(g)
  const order=state().squadOrder
  assert.equal(order.members.length,2)
  reply(ally,'join')
  assert.deepEqual(state().squadOrder,order)
  assert.equal(replyToOrder(g,third,{call:state().squadCall.call,answer:'join'}),false)
  assert.deepEqual(activeOrder(state(),caller.team).members,order.members)
  for(const p of g.players)if(order.members.includes(p.id))p.hp=0
  assert.equal(state().squadOrder,null)
  assert.deepEqual(state().squadCall.joined,[ally.id])
  assert.equal(laneOrder(state(ally),ally).lane,'mid')
  assert.deepEqual(squadCall(state(),caller,false,false).members.map(p=>p.id),[ally.id])
  const view=activeOrder(state(),caller.team)
  assert.equal(replyHint(view,caller,false,'M'),'1 in')
  assert.equal(replyHint(view,ally,false,'M'),'On my way')
  reply(ally,'decline')
  assert.equal(replyHint(activeOrder(state(),caller.team),ally,true,'M'),'Has pasado')
  reply(ally,'withdraw')
  assert.equal(replyHint(activeOrder(state(),caller.team),ally,false,'Tab'),'Tab · Reply')
})

test('only the current call and life are eligible, including immediately repeated identical calls',()=>{
  for(const end of ['caller death','ally death','reconnect','rebind','vacate','caller disconnect','tower','timeout','superseded','group','contact']){
    const {g,caller,ally,state,send,reply}=setup()
    const c=send()
    reply(ally,'join')
    const wire=createWireEncoder()
    const first=encodeState(wire,state()).state
    const seat=p=>({playerId:p.id,ack:p.input.seq})
    if(end==='caller death')caller.deaths++
    if(end==='ally death'){ally.hp=0;ally.deaths++;assert.equal(state(ally).squadCall,null);ally.hp=100}
    if(end==='reconnect'){seatPlayer(g,seat(ally),false);seatPlayer(g,seat(ally),true)}
    if(end==='rebind')seatPlayer(g,{...seat(ally),rejoining:true},true)
    if(end==='vacate'){seatPlayer(g,{...seat(ally),vacated:true},false);seatPlayer(g,seat(ally),true)}
    if(end==='caller disconnect'){seatPlayer(g,seat(caller),false);seatPlayer(g,seat(caller),true)}
    if(end==='tower')g.siegeLanes[caller.team].top.towers[0].hp=0
    if(end==='timeout')g.time=c.until
    if(['superseded','group','contact'].includes(end)){
      g.time+=1
      send(end==='group'?'Group up':end==='contact'?'Contact':'Defend top')
      reply(ally,'join',c.call)
    }
    const after=applyStateDelta(first,encodeState(wire,state()).delta)
    if(['ally death','reconnect','rebind','vacate','superseded'].includes(end)){
      assert.deepEqual(after.squadCall.joined,[],end)
      if(end==='superseded')assert.notEqual(after.squadCall.call,c.call)
    }else assert.equal(after.squadCall,null,end)
  }
})

test('stale controls, paused or dead responders and unrelated modes cannot publish a reply',()=>{
  const {g,ally,send,state,reply}=setup()
  const original=send('Push mid')
  g.paused=true
  assert(!replyToOrder(g,ally,{call:original.call,answer:'join'}))
  g.paused=false;ally.hp=0
  reply(ally,'join')
  assert.deepEqual(state().squadCall.joined,[])
  for(const value of [null,1,{}, {call:0,answer:'join'},{call:1.3,answer:'join'},{call:1,answer:'move'}]){
    assert.equal(readInput({seq:1,squadReply:value},'ancient-assault'),null)
  }
  const normalized=readInput({seq:1,squadReply:{call:4,answer:'decline',x:35,actor:'p2'}},'ancient-assault')
  assert.deepEqual(normalized.squadReply,{call:4,answer:'decline'})
  assert.equal(setup('practice').send(),undefined)
  assert.equal(setup('private',0,false,'regular').send('Top lane'),undefined)
  assert.equal(setup('private',0,false,'tower-race').send('Bottom lane'),undefined)
})
