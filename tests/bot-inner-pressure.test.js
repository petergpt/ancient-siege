import assert from 'node:assert/strict'
import test from 'node:test'
import {createGame} from '../game/core.js'
import {tickBots} from '../game/bots.js'
import {tickCombat} from '../game/combat.js'
import {LANES,canStand,heightAt} from '../game/map.js'
import {projectLane} from '../game/bot-routes.js'

const dt=1/64
function place(g,p,x,z){
  assert(canStand(x,z,.38,g.structures,p.team))
  Object.assign(p,{x,z,y:heightAt(x,z),hp:100,protectionUntil:0,grounded:true})
}
function scene(){
  // Recreate the northern approach from the stalled 1041 match. Hold the
  // public window through grace, then run real decisions, movement and hits.
  const g=createGame({mode:'practice',variant:'ancient-assault',seed:1041,difficulty:'regular'})
  Object.assign(g,{time:1267,tick:1267*64,phase:'live'})
  for(const p of g.players)Object.assign(p,{hp:0,respawnAt:2000})
  for(const b of g.structures)if(b.team===1&&b.lane==='top'&&b.tier!==4)b.hp=0
  const post=g.structures.find(b=>b.id==='tower-1-inner-0')
  Object.assign(post,{shieldOpen:true,graceEnd:g.time+4})
  const [rear,lead,guard]=[g.players[1],g.players[4],g.players[5]]
  place(g,rear,39.7,-69.7)
  place(g,lead,47,-72)
  place(g,guard,71.5,-62.9)
  guard.bot=false
  for(const p of [lead,rear])p.yaw=Math.atan2(guard.x-p.x,p.z-guard.z)
  return {g,post,rear,lead,guard}
}
function run(g,steps=64){
  while(steps--){g.time+=dt;g.tick++;tickBots(g,dt);tickCombat(g,dt,false)}
}
function aimedAt(g,p,target){
  return g.events.some(e=>{
    if(e.type!=='shot'||e.actor!==p.id)return false
    const direction=Math.atan2(e.toX-e.x,e.z-e.toZ)
    const bearing=Math.atan2(target.x-e.x,e.z-target.z)
    return Math.cos(direction-bearing)>.99
  })
}
test('two escorts can keep damaging the open inner tower when a defender arrives',()=>{
  const {g,post,rear,lead,guard}=scene()
  run(g,96)
  assert(post.hp<post.maxHp)
  assert(aimedAt(g,lead,post))
  assert(aimedAt(g,rear,guard))
})
test('an unsupported, pressured or wounded escort still responds to the defender',()=>{
  for(const change of ['alone','hurt','low','close']){
    const {g,post,rear,lead,guard}=scene()
    if(change==='alone')rear.hp=0
    if(change==='hurt')lead.lastDamaged=g.time
    if(change==='low')lead.hp=30
    if(change==='close')place(g,guard,54,-69)
    run(g)
    assert.equal(post.hp,post.maxHp,change)
    assert(aimedAt(g,lead,guard),change)
  }
})

test('on both sides the Medic seat joins a cleared Assault lane and the Scout keeps the wing',()=>{
  for(const team of [0,1])for(const variant of ['ancient-assault','regular'])for(const clear of [false,true]){
    const g=createGame({mode:'practice',variant,seed:1041})
    Object.assign(g,{time:201,tick:201*64,phase:'live'})
    const scout=g.players[team*5],medic=g.players[team*5+3]
    for(const p of g.players)if(p!==scout&&p!==medic)Object.assign(p,{hp:0,respawnAt:1000})
    const road=team?'bottom':'top',wing=team?'top':'bottom'
    const {towers,racks}=g.siegeLanes[1-team][road]
    for(const b of [...towers,...racks.slice(0,clear?2:1)])b.hp=0
    run(g,640)
    assert(projectLane(LANES[wing],scout).distance<7)
    const expected=clear&&variant==='ancient-assault'?road:wing
    assert(projectLane(LANES[expected],medic).distance<7)
  }
})
