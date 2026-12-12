import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot} from '../game/core.js'
import {tickCombat} from '../game/combat.js'
import {heightAt} from '../game/map.js'
import {readInput} from '../server/protocol.js'
import {carriedSupply} from '../client/personal-supplies.js'

function setup() {
  const game=createGame({seed:1515314530,variant:'loadout',mode:'practice'})
  Object.assign(game,{phase:'live',time:1,combatPulse:0})
  const owner=game.players[5]
  for(const p of game.players)p.bot=false
  let seq=0
  const press=(data={})=>{
    assert(setInput(game,owner.id,readInput({seq:++seq,...data})))
    game.tick++;game.time+=1/64;tickCombat(game,1/64)
  }
  const wound=()=>{
    const x=-52.288,z=-62.150
    Object.assign(owner,{x,z,y:heightAt(x,z),hp:64,protectionUntil:-1,lastDamaged:-99})
  }
  const view=id=>snapshot(game,id).players.find(p=>p.id===owner.id)
  return {game,owner,press,wound,view}
}

test('health pack uses the normal paid basket and a deliberate field utility action once',()=>{
  const {game,owner,press,wound,view}=setup()
  press({buy:['medpack']})
  assert.equal(owner.credits,2750)
  press({throw:'medpack'})
  assert.deepEqual(owner.utility,['medpack'])
  wound()
  owner.lastDamaged=game.time
  press({throw:'medpack'})
  assert.equal(owner.hp,64)
  for(let i=0;i<128;i++)press()
  press({throw:'medpack'})
  assert.equal(owner.hp,89);assert.equal(view('p5').packHeal,25)
  assert.equal(view('p6').packHeal,undefined);assert.equal(view('p0').packHeal,undefined)
  press({throw:'medpack'});assert.equal(owner.hp,89)
  assert.deepEqual(owner.utility,[]);assert.equal(owner.credits,2750)
  assert.equal(game.events.filter(e=>e.type==='purchase'&&e.actor==='p5').length,1)
  assert.equal(game.effects.some(e=>e.kind==='medpack'),false)
  for(let i=0;i<97;i++)press()
  assert.equal(view('p5').packHeal,undefined)
})

test('actual medical gain is capped, paid supplies cannot be bought at the camp',()=>{
  const {owner,press,wound,view}=setup()
  press({buy:'medpack'});wound();owner.hp=94
  press({buy:'armor'});assert.equal(owner.credits,2750);assert(!owner.utility.includes('armor'))
  press({throw:'medpack'})
  assert.equal(owner.hp,100);assert.equal(view('p5').packHeal,6)
})

test('a worn plate protects torso and camp hits, showing its actual remaining protection only to its owner',()=>{
  const {game,owner,press,wound,view}=setup()
  press({buy:'armor'});assert.equal(owner.credits,2600);wound()
  press({throw:'armor'});assert.deepEqual(owner.utility,['armor'])
  const enemy=game.players[0],frog={kind:'neutral',type:'small',team:-1}
  assert.equal(game.damage(owner,4,frog),2)
  assert.equal(view('p5').armorRemaining,18);assert.equal(view('p6').armorRemaining,undefined)
  assert.equal(game.damage(owner,26,enemy,'carbine','torso'),13)
  assert.equal(view('p5').armorRemaining,5)
  assert.equal(game.damage(owner,12,enemy,'pistol','limb'),12)
  assert.equal(game.damage(owner,26,enemy,'carbine','torso'),21)
  assert.equal(owner.hp,16);assert.deepEqual(owner.utility,[])
  assert.equal(view('p5').armorRemaining,undefined)
})

test('friendly damage, spawn protection, headshots and tower damage cannot consume armor',()=>{
  const {game,owner,press,wound,view}=setup()
  press({buy:'armor'});wound()
  assert.equal(game.damage(owner,4,game.players[6],'pistol','torso'),0)
  owner.protectionUntil=game.time+1
  assert.equal(game.damage(owner,4,game.players[0],'pistol','torso'),0)
  owner.protectionUntil=-1
  assert.equal(game.damage(owner,12,game.players[0],'pistol','head'),12)
  assert.equal(game.damage(owner,28,game.structures.find(b=>b.team!==owner.team)),28)
  assert.equal(view('p5').armorRemaining,undefined)
  assert.deepEqual(owner.utility,['armor'])
  game.damage(owner,100,game.players[0],'rifle','head')
  assert.equal(owner.hp,0);assert.deepEqual(owner.utility,[])
})

test('new supply readouts follow the carried slot and active binding',()=>{
  const keys=k=>({utility1:'Z',utility2:'X',throw:'M'})[k]
  const p={hp:64,maxHp:100,lastDamaged:1}
  assert.equal(carriedSupply('medpack',1,p,5,true,keys),'Botiquín · X → M · +25 PV')
  assert.equal(carriedSupply('medpack',0,p,1,false,keys),'Health pack · 2 s')
  assert.equal(carriedSupply('armor',0,{armorRemaining:6},5,false,keys),'Body armor · 6/20')
})

test('paid gear honors exact funds, refunds and the two distinct utility limit',()=>{
  const {game,owner,press}=setup()
  owner.credits=249
  press({buy:'medpack'})
  assert.equal(owner.armoryReceipt.message,'Insufficient credits')
  assert.deepEqual(owner.utility,[])
  owner.credits=650
  press({buy:['medpack','armor']})
  assert.equal(owner.credits,0)
  assert.deepEqual(owner.utility,['medpack','armor'])
  press({buy:'smoke'})
  assert.equal(owner.armoryReceipt.message,'Carry two distinct consumables')
  press({buy:'armor'})
  assert.equal(owner.armoryReceipt.message,'Carry two distinct consumables')
  press({refund:true})
  assert.equal(owner.credits,650)
  assert.deepEqual(owner.utility,[])
  press({refund:true})
  assert.equal(owner.credits,650)
  assert.deepEqual(game.events.filter(e=>e.type==='credits'&&e.actor===owner.id).map(e=>e.delta),[-650,650])
})

test('an ordinary death queues a gear basket and settles once on reinforcement',()=>{
  const {game,owner,press}=setup()
  game.damage(owner,100,game.players[0],'rifle','head')
  assert.equal(owner.hp,0)
  const prior=owner.credits
  press({buy:['armor','medpack']})
  assert.equal(owner.armoryReceipt.type,'queued')
  assert.equal(owner.credits,prior)
  game.time=owner.respawnAt
  press()
  assert.equal(owner.hp,100)
  assert.deepEqual(owner.utility,['armor','medpack'])
  assert.equal(owner.credits,prior-650)
  press()
  assert.equal(game.events.filter(e=>e.type==='purchase'&&e.actor===owner.id).length,1)
})
