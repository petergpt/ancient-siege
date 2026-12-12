import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,stepGame,snapshot} from '../game/core.js'
import {FOUNTAINS,heightAt} from '../game/map.js'
import {buyWindow,createSavingsTracker,savingsText} from '../client/armory-savings.js'

function lane(wallet=2385){
  const g=createGame({mode:'bot'});g.time=23;g.phase='live'
  g.nextWave=120
  for(const p of g.players)p.bot=false
  const p=g.players[0],finisher=g.players[1]
  const at=(o,z)=>Object.assign(o,{x:0,y:heightAt(0,z),z,yaw:0,pitch:0})
  at(p,4);at(finisher,3);p.credits=wallet
  const state=()=>({...snapshot(g,p.id),matchId:'savingsFixture'})
  const me=s=>s.players.find(v=>v.id===p.id)
  const award=()=>{
    const creep=at({id:'r'+g.tick,kind:'creep',type:'ranged',team:1,lane:'mid',hp:10},0)
    g.creeps.push(creep);g.damage(creep,10,finisher);g.tick++;g.time+=1/64
  }
  let memory=null
  const persist=()=>({getItem:()=>memory,setItem:(_,s)=>{memory=s}})
  const tracker=createSavingsTracker(persist)
  const view=()=>{const s=state();return tracker.update(s,me(s))}
  view();tracker.select('rifle')
  return {g,p,finisher,tracker,persist,state,me,view,award}
}

test('guard earns the last 15 from a teammate finish, keeps target, queues once, pays once and can fire the purchased rifle',()=>{
  const {g,p,tracker,persist,state,me,view,award}=lane()
  assert.match(savingsText(view().status,'J'),/15 CR to go/)
  award()
  const crossed=view(),entry=g.events.find(e=>e.id===crossed.cue.creditId)
  assert.deepEqual([entry.actor,entry.delta,entry.balance,crossed.cue.source,crossed.lane.delta],[p.id,15,2400,'lane',15])
  assert.equal(crossed.status.window,'field');assert.match(savingsText(crossed.status,'J'),/J at fountain/)
  assert.equal(view().cue.at,crossed.cue.at)
  const restored=createSavingsTracker(persist)
  assert.equal(restored.update(state(),me(state())).target,'rifle')
  assert.equal(restored.update(state(),me(state())).cue,null)
  assert.equal(g.events.filter(e=>e.type==='queued'||e.type==='purchase').length,0)
  g.damage(p,100,g.players[5],'rifle');p.deathCause='Operator'
  assert.equal(view().status.window,'reinforcement')
  setInput(g,p.id,{seq:1,buy:['rifle']});stepGame(g)
  assert.equal(view().status.status,'queued');assert.equal(p.credits,2400)
  setInput(g,p.id,{seq:2})
  while(p.hp<=0)stepGame(g)
  const grants=g.events.filter(e=>e.type==='purchase'&&e.actor===p.id)
  assert.equal(grants.length,1);assert.deepEqual(grants[0].items,['rifle'])
  assert.equal(grants[0].cost,2400);assert.equal(p.primary.id,'rifle')
  const ledger=g.events.filter(e=>e.type==='credits'&&e.actor===p.id&&e.delta<0)
  assert.equal(ledger.length,1);assert.equal(ledger[0].delta,-2400)
  assert.equal(view().status.status,'equipped')
  while(p.drawUntil>g.time)stepGame(g)
  setInput(g,p.id,{seq:3,fire:true});stepGame(g)
  assert.ok(g.events.some(e=>e.type==='shot'&&e.actor===p.id&&e.weapon==='rifle'))
  assert.equal(tracker.update({...state(),matchId:'newMatch'},me(state())).target,'')
})

test('ordered ledger distinguishes passive crossing in the same snapshot; only lane shares enter the group',()=>{
  const {g,p,award,view}=lane(2190)
  award() // 2,205. A 200-credit pulse crosses the rifle threshold.
  p.credits+=200;const pulse=g.emit('credits',{actor:p.id,reason:'income pulse',delta:200,balance:p.credits})
  award() // 2,420. A second share is not the funding event.
  const v=view()
  assert.deepEqual([v.cue.source,v.cue.creditId,v.lane.delta,v.lane.count],['income',pulse.id,30,2])
  assert.deepEqual(view(),v)
  g.tick++;g.time+=4.1
  assert.equal(view().cue,null);assert.equal(view().lane,undefined)
  assert.equal(view().status.status,'affordable')
})

test('cap clips actual shared credit, with no payment or attribution for an already full recipient',()=>{
  const {p,award,view}=lane(5998)
  award();award()
  assert.deepEqual([p.credits,view().lane.delta,view().lane.count],[6000,2,1])
})

test('unattributed wallet crossing stays generic, and the normal location/respawn restrictions govern the action',()=>{
  const {g,p,state,me,view}=lane()
  p.credits=2400;g.tick++
  assert.equal(view().cue.source,'other');assert.equal(view().cue.creditId,undefined)
  Object.assign(p,FOUNTAINS[p.team]);assert.equal(buyWindow(state(),me(state())),'fountain')
  p.hp=0;p.reviveAt=g.time+2;assert.equal(buyWindow(state(),me(state())),'reforming')
  assert.equal(buyWindow({...state(),paused:true},me(state())),'closed')
})
