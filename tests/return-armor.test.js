import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot,stepGame} from '../game/core.js'
import {tickReinforcements} from '../game/combat.js'
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js'
import {delayedObserverView} from './observer-harness.js'

const dt=1/64
function fixture({variant='ancient-assault',mode='private',team=0,bot=false}={}){
  const g=createGame({mode,variant,seed:70142})
  Object.assign(g,{phase:'live',time:60,tick:3840,nextWave:Infinity})
  for(const q of g.players)q.bot=false
  const p=g.players[team*5],enemy=g.players[(1-team)*5],ally=g.players[team*5+1]
  p.bot=bot
  const kill=()=>{p.protectionUntil=-1;g.damage(p,999);assert.equal(p.hp,0)}
  const arrive=()=>{g.time=p.respawnAt;tickReinforcements(g,dt);assert.equal(p.hp,100)}
  const row=(viewer=p)=>snapshot(g,viewer.id).players.find(q=>q.id===p.id)
  const until=time=>{while(g.time<time)stepGame(g,dt)}
  return {g,p,enemy,ally,kill,arrive,row,until}
}

test('both teams and bots get a fresh, free reserve on each match return, never at the opening',()=>{
  for(const variant of ['ancient-assault','tower-race'])for(const mode of ['private','unranked','practice'])for(const team of [0,1])for(const bot of [true,false]){
    const {p,g,enemy,kill,arrive,row}=fixture({variant,mode,team,bot})
    assert.equal(row().armorRemaining,undefined)
    kill()
    const credits=p.credits
    arrive()
    assert.equal(row().armorRemaining,20)
    assert.deepEqual(p.utility,[])
    assert.equal(p.credits,credits)
    assert.equal(g.damage(p,12,enemy),0,'fountain protection is applied first')
    assert.equal(row().armorRemaining,20)
    g.time+=2
    assert.equal(g.damage(p,12,enemy),6)
    assert.equal(row().armorRemaining,14)
    kill()
    assert.equal(p._returnArmor,undefined)
    assert.equal(row().armorRemaining,undefined)
    arrive()
    assert.equal(row().armorRemaining,20)
  }
})

test('the shield spends whole points only on hostile hits and carries overspill into health',()=>{
  const {g,p,ally,enemy,row,kill,arrive}=fixture()
  kill();arrive();g.time+=2
  assert.equal(g.damage(p,20,ally),0)
  assert.equal(g.damage(p,4,p),4)
  assert.equal(g.damage(p,4),4)
  assert.equal(g.damage(p,1,enemy),1)
  assert.equal(row().armorRemaining,20)
  assert.equal(g.damage(p,13,enemy),7)
  assert.equal(row().armorRemaining,14)
  assert.equal(g.damage(p,6,{kind:'creep',team:enemy.team}),3)
  assert.equal(g.damage(p,8,{kind:'neutral',team:-1}),4)
  assert.equal(row().armorRemaining,7)
  assert.equal(g.damage(p,20,{kind:'tower',team:enemy.team}),13)
  assert.equal(row().armorRemaining,undefined)
  assert.equal(g.damage(p,10,enemy),10)
  assert.equal(p.hp,54)
})

test('forward arrival also gets the reserve and still takes two supplies',()=>{
  for(const variant of ['ancient-assault','tower-race'])for(const team of [0,1]){
    const {g,p,kill,until,row}=fixture({team,variant})
    p.credits=6000
    kill()
    assert.ok(setInput(g,p.id,{seq:1,deploy:'mid',buy:['smoke','flare']}))
    until(p.respawnAt)
    assert.equal(p.reinforcement.destination,'mid')
    assert.equal(row().armorRemaining,20)
    assert.deepEqual(p.utility,['smoke','flare'])
  }
})

test('buyback grants a regular reserve but Aegis does not replenish it',()=>{
  const {g,p,kill,row,until}=fixture()
  p.credits=6000
  kill()
  const original=p.respawnAt
  assert.ok(setInput(g,p.id,{seq:1,buyback:{death:p.deaths}}))
  stepGame(g,dt)
  assert.ok(p.respawnAt<original)
  until(p.respawnAt)
  assert.equal(row().armorRemaining,20)
  p.aegisUntil=g.time+30
  kill()
  assert.ok(p.reforming)
  until(p.reviveAt)
  assert.equal(p.hp,50)
  assert.equal(row().armorRemaining,undefined)
})

test('owner delta removes spent armor and peers and the delayed audience never see the counter',()=>{
  const {g,p,enemy,ally,kill,arrive,row}=fixture()
  const encoder=createWireEncoder()
  let state=encodeState(encoder,snapshot(g,p.id)).state
  const count=()=>{
    state=applyStateDelta(state,encodeState(encoder,snapshot(g,p.id)).delta)
    return state.players.find(q=>q.id===p.id).armorRemaining
  }
  kill();arrive();g.time+=2
  assert.equal(count(),20)
  for(const q of [ally,enemy])assert.equal(row(q).armorRemaining,undefined)
  assert.equal(delayedObserverView(g).players.find(q=>q.id===p.id).armorRemaining,undefined)
  g.damage(p,24,enemy)
  assert.equal(count(),8)
  g.damage(p,16,enemy)
  assert.equal(count(),undefined)
})

test('classic, paid supplies and tutorial rules stay independent',()=>{
  for(const options of [{variant:'regular'},{variant:'loadout'},{mode:'training'},{mode:'range'},{mode:'tour'}]){
    const {p,row,kill,arrive}=fixture(options)
    kill();arrive()
    assert.equal(p._returnArmor,undefined)
    assert.equal(row().armorRemaining,undefined)
  }
})

test('the field manual explains the free reserve in both match variants and languages',async()=>{
  const {fieldManual}=await import('../client/field-manual.js')
  for(const variant of ['ancient-assault','tower-race']){
    const en=fieldManual({variant}),es=fieldManual({variant,lang:'es'})
    assert.match(en,/respawn with 20 armor/)
    assert.match(es,/reaparecer recibes 20 puntos de armadura/)
    assert.equal(en.includes('Aegis revives you without armor'),variant==='ancient-assault')
    assert.equal(es.includes('Égida te revive sin armadura'),variant==='ancient-assault')
  }
  for(const variant of ['regular','loadout'])assert.doesNotMatch(fieldManual({variant}),/Return armor/)
})
