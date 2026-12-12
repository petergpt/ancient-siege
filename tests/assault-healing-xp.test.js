import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot,snapshotFrame} from '../game/core.js'
import {tickCombat} from '../game/combat.js'
import {tickAid} from '../game/field-aid.js'
import {earnMatchXp} from '../game/match-xp.js'
import {seatPlayer} from '../server/protocol.js'
import {delayedObserverView} from './observer-harness.js'

function scene(variant='ancient-assault'){
  const g=createGame({mode:'private',variant,seed:70})
  Object.assign(g,{phase:'live',time:10,tick:640,combatPulse:0})
  const [a,b,c,medic,,enemy]=g.players
  const seat=(p,connected,vacated=false)=>seatPlayer(g,{playerId:p.id,ack:p.input.seq,vacated},connected)
  const replace=p=>{seat(p,false,true);seat(p,true)}
  for(const p of g.players)p._nextRegen=Infinity
  for(const p of [a,b,c,medic,enemy])seat(p,true)
  const view=p=>snapshot(g,p.id)
  const progress=p=>view(p).players.find(row=>row.id===p.id).matchXp
  const tick=(seconds=1/64)=>{
    g.time+=seconds;g.tick+=Math.round(64*seconds)
    tickCombat(g,1/64,false)
  }
  const send=(p,input)=>{
    assert(setInput(g,p.id,{seq:p.input.seq+1,...input}))
    tick()
  }
  const dress=(patient,yaw=patient===medic?Math.PI/2:-Math.PI/2)=>{
    tick(Math.max(1/64,medic.toolReadyAt-g.time))
    send(medic,{tool:true,yaw})
    assert.equal(medic.toolChannel?.target,patient.id)
  }
  const gift=(p,target)=>{
    const revision=view(p).fieldAid.members[target.id].revision
    send(p,{fieldAid:{target:target.id,revision}})
    assert.equal(view(p).fieldAid.receipt.status,'sent')
  }
  // Stage the safe payout away from fountain regeneration and return the
  // patient to the same spot for subsequent Medic casts.
  const settle=(target,hp=50)=>{
    const {x,z}=target
    Object.assign(target,{x:37,z:74,hp,lastDamaged:g.time-10,lastFired:g.time-10})
    tickAid(g)
    Object.assign(target,{x,z})
    assert.equal(target.hp,hp+30)
  }
  return {g,a,b,c,medic,enemy,seat,replace,view,progress,tick,send,dress,gift,settle}
}

test('a confirmed heal pays once per pair across both sources, in either order',()=>{
  const run=()=>{
    const {g,a,b,c,medic,progress,tick,dress,gift,settle}=scene()
    gift(medic,a)
    assert.equal(progress(medic).xp,0)
    settle(a,70)
    assert.deepEqual(progress(medic).last,{reason:'heal',amount:15,at:g.time})
    a.hp=99;dress(a);tick(2)
    assert.equal(a.hp,100)
    assert.equal(progress(medic).xp,15)
    b.hp=99;dress(b)
    assert.equal(progress(medic).xp,15)
    tick(2)
    assert.equal(b.hp,100)
    assert.equal(progress(medic).xp,30)
    gift(medic,b);settle(b)
    assert.equal(progress(medic).xp,30)
    // The recipient cooldown can expire without restoring the award. A
    // different healer may still earn their own first heal for this patient.
    tick(61)
    gift(medic,a);settle(a)
    assert.equal(progress(medic).xp,30)
    tick(61)
    gift(c,a);settle(a)
    assert.equal(progress(c).xp,15)
    assert.equal(progress(a).xp,0)
    return [progress(medic),progress(c),g.events]
  }
  assert.deepEqual(run(),run())
})

test('self care, interruption and zero restoration do not consume the first real heal',()=>{
  const {a,medic,progress,tick,send,dress}=scene()
  medic.hp=40;dress(medic);tick(2)
  assert.equal(medic.hp,70)
  a.hp=40;dress(a)
  send(medic,{fire:true});send(medic,{fire:false});tick(2)
  assert.equal(a.hp,40)
  dress(a);a.hp=100;tick(2)
  assert.equal(progress(medic).xp,0)
  a.hp=99;dress(a);tick(2)
  assert.equal(a.hp,100)
  assert.equal(progress(medic).xp,15)
})

test('group dressing credits distinct restored allies, including when the Medic dresses themself',()=>{
  const {g,a,b,c,medic,progress,tick,dress,gift,settle}=scene()
  for(let i=0;i<9;i++)earnMatchXp(g,medic,'assist')
  assert.equal(progress(medic).level,4)
  medic.hp=40;a.hp=99;b.hp=70;c.hp=0
  dress(medic);tick(2)
  assert.deepEqual([medic.hp,a.hp,b.hp,c.hp],[70,100,88,0])
  assert.equal(progress(medic).xp,255)
  assert.deepEqual(progress(medic).last,{reason:'heal',amount:30,at:g.time})
  gift(medic,a);settle(a)
  dress(a);tick(2)
  assert.equal(progress(medic).xp,255)
  c.hp=90;medic.hp=50;b.hp=40
  dress(b);tick(2)
  assert.equal(c.hp,100)
  assert.equal(medic.hp,68)
  assert.equal(progress(medic).xp,270)
  assert.deepEqual(progress(medic).last,{reason:'heal',amount:15,at:g.time})
})

test('the primary patient and two group heals produce one receipt for the total actually paid',()=>{
  for(const [start,paid] of [[225,45],[325,25]]){
    const {g,a,b,c,medic,progress,tick,dress}=scene()
    for(let i=0;i<start/25;i++)earnMatchXp(g,medic,'assist')
    a.hp=40;b.hp=60;c.hp=99
    dress(a);tick(2)
    assert.deepEqual([a.hp,b.hp,c.hp],[70,78,100])
    assert.equal(progress(medic).xp,start+paid)
    assert.deepEqual(progress(medic).last,{reason:'heal',amount:paid,at:g.time})
  }
})

test('seat changes keep the pair limit but a replacement cannot earn credit for an old sponsor',()=>{
  const {a,b,medic,seat,replace,progress,tick,dress,gift,settle}=scene()
  gift(medic,a)
  seat(medic,false);seat(medic,true)
  settle(a)
  assert.equal(progress(medic).xp,15)
  gift(medic,b)
  replace(medic);replace(a)
  settle(b)
  assert.equal(progress(medic).xp,15)
  assert.equal(progress(medic).last,null)
  a.hp=40;dress(a);tick(2)
  assert.equal(progress(medic).xp,15)
  a.hp=100;b.hp=40;dress(b);tick(2)
  assert.equal(progress(medic).xp,30)
})

test('the first human in a bot seat keeps its progress and limits without the previous reward receipt',()=>{
  const {g,a,b,seat,progress,tick,gift,settle}=scene()
  const bot=g.players[4]
  assert(bot.bot)
  gift(bot,a);settle(a)
  gift(bot,b)
  assert.equal(progress(bot).last.reason,'heal')
  seat(bot,true)
  settle(b)
  assert.equal(progress(bot).xp,15)
  assert.equal(progress(bot).last,null)
  tick(61)
  gift(bot,a);settle(a)
  assert.equal(progress(bot).xp,15)
  assert.equal(progress(bot).last,null)
})

test('delayed aid belongs to the original sponsor through death and a recipient handover',()=>{
  const {a,medic,replace,progress,gift,settle}=scene()
  gift(medic,a)
  medic.hp=0
  replace(a)
  settle(a)
  assert.equal(progress(medic).xp,15)
  assert.equal(progress(a).xp,0)
})

test('a reserved sponsor earns delayed aid during a disconnect and cannot collect it again on return',()=>{
  const {g,a,medic,seat,progress,tick,dress,gift,settle}=scene()
  gift(medic,a)
  seat(medic,false)
  earnMatchXp(g,medic,'assist')
  settle(a)
  const at=g.time
  seat(medic,true)
  assert.equal(progress(medic).xp,15)
  assert.deepEqual(progress(medic).last,{reason:'heal',amount:15,at})
  dress(a);tick(2)
  assert.equal(a.hp,100)
  assert.equal(progress(medic).xp,15)
  assert.equal(progress(medic).last.at,at)
})

test('healing can unlock a level but cannot exceed the Assault cap',()=>{
  const {g,a,b,c,medic,progress,gift,settle}=scene()
  for(let i=0;i<4;i++)earnMatchXp(g,medic,'finish')
  gift(medic,a);settle(a)
  assert.deepEqual([progress(medic).level,progress(medic).xp],[2,55])
  for(let i=0;i<29;i++)earnMatchXp(g,medic,'finish')
  assert.equal(progress(medic).xp,345)
  gift(medic,b);settle(b)
  assert.deepEqual([progress(medic).xp,progress(medic).last.amount],[350,5])
  gift(medic,c);settle(c)
  assert.equal(progress(medic).xp,350)
})

test('only the healer sees the XP receipt, without a recipient key or award history',()=>{
  const {g,a,b,medic,enemy,view,progress,gift,settle}=scene()
  gift(medic,a);settle(a)
  const frame=snapshotFrame(g)
  const publicRows=[a,b,enemy].map(p=>snapshot(g,p.id,frame))
  for(const state of publicRows){
    assert.equal(state.players.find(row=>row.id===medic.id)?.matchXp,undefined)
    assert.doesNotMatch(JSON.stringify(state),/"reason":"heal"|heal:p\d/)
  }
  assert.doesNotMatch(JSON.stringify(delayedObserverView(g,frame)),/"reason":"heal"|heal:p\d/)
  assert.deepEqual(progress(medic).last,{reason:'heal',amount:15,at:g.time})
  assert.doesNotMatch(JSON.stringify(view(medic)),/heal:p\d/)
})

test('a completed dressing in other variants never creates an Assault reward',()=>{
  for(const variant of ['regular','loadout','tower-race']){
    const {a,medic,progress,tick,dress}=scene(variant)
    a.hp=40;dress(a);tick(2)
    assert.equal(a.hp,70,variant)
    assert.equal(progress(medic)?.xp??0,0,variant)
    assert.equal(medic._matchXp,undefined,variant)
  }
})
