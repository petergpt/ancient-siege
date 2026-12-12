import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot} from '../game/core.js'
import {tickCombat,sightClear} from '../game/combat.js'
import {signatureUnlocked,earnMatchXp} from '../game/match-xp.js'
import {signatureDescription,signatureLine} from '../client/hero-signatures.js'
import {talentChoices} from '../client/hero-talents.js'
import {heightAt} from '../game/map.js'
import {seatPlayer} from '../server/protocol.js'
import {delayedObserverView} from './observer-harness.js'

function scene(role,xp=225){
  const g=createGame({mode:'private',variant:'ancient-assault',seed:70})
  const p=g.players.find(q=>q.role===role)
  seatPlayer(g,{playerId:p.id,ack:0},true)
  Object.assign(g,{time:10,tick:640,phase:'live'})
  for(const q of g.players)q._nextRegen=Infinity
  for(let i=0;i<xp/25;i++)earnMatchXp(g,p,'assist')
  const tick=(seconds=1/64)=>{g.time+=seconds;g.tick++;tickCombat(g,1/64,false)}
  const send=(input)=>assert(setInput(g,p.id,{seq:p.input.seq+1,yaw:p.yaw,...input}))
  const cast=(input={})=>{
    send({tool:true,...input})
    tick()
    return g.effects.find(e=>e.owner===p.id)
  }
  const notices=who=>snapshot(g,who.id).events.filter(e=>e.type==='signature')
  return {g,p,tick,send,cast,notices}
}
const position=(p,dx=0,dz=0)=>({x:p.x+dx,y:p.y,z:p.z+dz})
const smoke=(g,p)=>g.effects.push({id:'cover',kind:'smoke',...position(p),y:p.y+1,
  radius:4,burst:true,burstAt:g.time-1,ends:g.time+10,team:1})

test('signatures unlock only at level four in a live Assault format and never alter an earlier placement',()=>{
  const {g,p,cast,tick}=scene('trickster',200)
  assert.equal(signatureUnlocked(g,p),false)
  const echo=cast()
  earnMatchXp(g,p,'assist')
  assert.equal(signatureUnlocked(g,p),true)
  tick(1)
  assert.deepEqual(g.effects,[echo])
  assert.equal(g.events.filter(e=>e.type==='step').length,1)
  for(const mode of ['tour','range']){
    g.options.mode=mode
    assert.equal(signatureUnlocked(g,p),false)
  }
  g.options.mode='unranked'
  assert.equal(signatureUnlocked(g,p),true)
  for(const variant of ['tower-race','loadout',undefined]){
    g.options.variant=variant
    assert.equal(signatureUnlocked(g,p),false)
  }
})

test('Scout marks the whole visible group and close rear flank, with one ping, no rival disclosure or tracking through smoke',()=>{
  const {g,p,cast,tick,notices}=scene('scout')
  const e=cast({talent:'II'})
  assert.equal(e.elevated,true)
  assert.equal(e.y,heightAt(e.x,e.z)+.05+1)
  assert.deepEqual(talentChoices('scout',15,false,true).choices.map(c=>c.values[1]),['30 m','24 m','36 m'])
  const [front,flank,...away]=g.players.slice(5)
  for(const q of away)q.hp=0
  Object.assign(e,position(front,0,1),{yaw:0})
  Object.assign(flank,position(front,0,2))
  tick(.2)
  const view=snapshot(g,g.players[1].id)
  assert.deepEqual(view.marks.map(m=>m.id),[front.id,flank.id])
  assert.equal(view.events.filter(e=>e.type==='ping').length,1)
  assert.equal(notices(p).at(-1).amount,2)
  assert.deepEqual(notices(front),[])
  assert.deepEqual(snapshot(g,front.id).marks,[])
  smoke(g,e)
  Object.assign(front,position(e,1,0))
  tick(1)
  assert.equal(snapshot(g,p.id).marks[0].x,view.marks[0].x)
  tick(.51)
  assert.deepEqual(snapshot(g,p.id).marks,[])
})

test('a chime repairs only the three weakest living friendly creeps once, after the counter window',()=>{
  const {g,p,cast,tick,notices}=scene('warden')
  const e=cast()
  const creep=(hp,team=p.team)=>({kind:'creep',...position(e),hp,maxHp:100,team})
  g.creeps=[creep(98),creep(87),creep(20),creep(0),creep(60),creep(3,1),{...creep(2),x:e.x+11}]
  g.creeps.forEach((c,i)=>Object.assign(c,{id:'c'+i,type:'melee'}))
  const hp=()=>g.creeps.map(c=>c.hp)
  tick(.74)
  assert.deepEqual(hp(),[98,87,20,0,60,3,2])
  tick(.02)
  assert.deepEqual(hp(),[98,100,52,0,92,3,2])
  tick(2)
  assert.deepEqual(hp(),[98,100,52,0,92,3,2])
  assert.equal(notices(p)[0].amount,77)
  assert.equal(notices(p)[0].others,3)
})

test('clearing the chime or breaking sight prevents the repair',()=>{
  for(const kind of ['destroyed','screened']){
    const {g,p,cast,tick}=scene('warden')
    const e=cast()
    g.creeps=[{kind:'creep',...position(e),hp:15,maxHp:100,team:p.team}]
    if(kind==='destroyed')e.ends=g.time+.75
    else smoke(g,e)
    tick(.75)
    assert.equal(g.creeps[0].hp,15)
  }
})

test('satchel pulse tops off stowed reserves, leaves the normal pickup and sends only personal receipts',()=>{
  const {g,p,cast,notices}=scene('quartermaster')
  const [ally,sidearm,,full,dead,rival]=g.players
  ally.primary={id:'rifle',mag:1,reserve:80}
  ally.sidearm.reserve=0
  sidearm.sidearm.reserve=58
  p.sidearm.reserve=0
  dead.hp=0;dead.sidearm.reserve=0
  rival.sidearm.reserve=0
  const bag=cast()
  assert.deepEqual([ally.primary.mag,ally.primary.reserve,ally.sidearm.reserve,sidearm.sidearm.reserve,p.sidearm.reserve],[1,92,0,60,8])
  assert.deepEqual([dead.sidearm.reserve,rival.sidearm.reserve],[0,0])
  assert.deepEqual(bag._used,[])
  assert.deepEqual(notices(p).map(e=>[e.amount,e.others]),[[22,2]])
  assert.deepEqual(notices(ally).map(e=>e.amount),[12])
  for(const who of [full,dead,rival])assert.deepEqual(notices(who),[])
  assert.equal(delayedObserverView(g).events.some(e=>e.type==='signature'),false)
  // A human taking the beneficiary bot's seat must not inherit its receipt.
  seatPlayer(g,{playerId:ally.id,ack:0},true)
  assert.deepEqual(notices(ally),[])
})

test('a completed dressing heals nearby allies once without doubling the patient or reviving the fallen',()=>{
  const {g,p,cast,tick,notices}=scene('medic')
  const [friend,other,dead]=g.players
  p.hp=45
  friend.hp=90;other.hp=60;dead.hp=0
  // Aim away from the group to dress self.
  cast({yaw:Math.PI/2,talent:'I'})
  assert.equal(p.toolChannel.target,p.id)
  tick(.9)
  assert.equal(friend.hp,90)
  tick(.1)
  assert.deepEqual([p.hp,friend.hp,other.hp,dead.hp],[65,100,78,0])
  assert.equal(notices(p)[0].amount,28)
  assert.equal(notices(friend)[0].amount,10)
})

test('interrupting a dressing cancels its group heal',()=>{
  const {g,p,cast,tick,send,notices}=scene('medic')
  p.hp=45;g.players[0].hp=60
  cast({yaw:Math.PI/2})
  send({fire:true})
  tick(.25)
  tick(2)
  assert.equal(g.players[0].hp,60)
  assert.deepEqual(notices(p),[])
})

test('echo cover follows the chosen delay, blocks both directions and ends after four seconds',()=>{
  const {g,p,cast,tick,notices}=scene('trickster')
  const e=cast({talent:'II'})
  tick(1.99)
  assert.equal(g.effects.some(e=>e.kind==='smoke'),false)
  tick(.01)
  const cloud=g.effects.find(e=>e.kind==='smoke')
  assert.equal(cloud.ends-g.time,4)
  assert.equal(notices(p)[0].cloud,cloud.id)
  tick(.75)
  const a=position(cloud,-.5),b=position(cloud,.5)
  assert.equal(sightClear(g,a,b),false)
  assert.equal(sightClear(g,b,a),false)
  tick(3.25)
  assert.equal(g.effects.includes(cloud),false)
  assert.equal(g.effects.includes(e),true)
  assert.equal(sightClear(g,a,b),true)
})

test('crouching at placement or breaking the echo before its first step prevents smoke',()=>{
  for(const crouch of [true,false]){
    const {g,cast,tick,send}=scene('trickster')
    const e=cast({crouch})
    send({crouch:!crouch})
    if(!crouch)e.ends=g.time+1
    tick(1)
    assert.equal(g.effects.some(e=>e.kind==='smoke'),false)
    assert.equal(g.events.some(e=>e.type==='step'),crouch)
  }
})

test('a replacement keeps the deployed effect but receives no credit for it',()=>{
  const {g,p,cast,tick,notices}=scene('trickster')
  cast()
  const slot={playerId:p.id,ack:1}
  seatPlayer(g,{...slot,vacated:true},false)
  seatPlayer(g,slot,true)
  tick(1)
  assert.ok(g.effects.some(e=>e.kind==='smoke'))
  assert.deepEqual(notices(p),[])
})

test('the bilingual HUD names the active play and times out personal results without following a spectator',()=>{
  for(const es of [false,true])for(const role of ['scout','warden','quartermaster','medic','trickster']){
    const {g,p}=scene(role)
    const state={...snapshot(g,p.id),variant:g.options.variant}
    const me=state.players.find(q=>q.id===p.id)
    assert.ok(signatureDescription(role,es).length>60)
    const base=signatureLine(state,me,es)
    assert.ok(base.text)
    state.events.push({type:'signature',role,target:p.id,actor:p.id,amount:2,others:1,life:p.deaths,t:g.time})
    assert.equal(signatureLine(state,me,es).gain,true)
    assert.deepEqual(signatureLine({...state,time:g.time+3},me,es),base)
    assert.deepEqual(signatureLine(state,{...me,deaths:1},es),base)
    assert.equal(signatureLine({...state,observerId:'another'},me,es),null)
  }
})
