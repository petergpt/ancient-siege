import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,stepGame} from '../game/core.js'
import {tickBots} from '../game/bots.js'
import {LANES,heightAt,laneAt} from '../game/map.js'
import {projectLane,walkable} from '../game/bot-routes.js'

const lane=LANES.bottom
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function fixture(seed=1041){
  const g=createGame({mode:'practice',variant:'ancient-assault',difficulty:'regular',roster:'5v5',seed})
  Object.assign(g,{phase:'live',time:1000,tick:64000,nextWave:1050,waveNumber:34})
  const [p,...others]=g.players
  for(const q of others)Object.assign(q,{hp:0,respawnAt:1100})
  for(const s of g.structures)if(s.lane==='bottom'&&(!s.team||s.tier===1))s.hp=0
  function place(q,point){return Object.assign(q,point,{y:heightAt(point.x,point.z)})}
  place(p,{x:-46.5,z:74.3})
  return {g,p,place}
}

test('the Bottom escort walks past a bend where formation spacing folds the next step back onto the Scout',()=>{
  const {g,p}=fixture()
  const next=projectLane(lane,p).progress+7
  assert(distance(p,laneAt(lane,next,1.4))<.38)
  assert(walkable(p,laneAt(lane,next),g.structures,p.team))
  for(let i=0;i<64*4;i++)stepGame(g)
  assert(p.x>-39,'escort should have cleared the bend, x='+p.x)
})

test('a Scout already at its intended lead waits for a slower wave',()=>{
  const {g,p,place}=fixture()
  const progress=90
  place(p,laneAt(lane,progress,1.4))
  const c=place({kind:'creep',id:'wave',type:'melee',team:0,hp:80,maxHp:80,lane:'bottom',wave:33},laneAt(lane,progress-12))
  g.creeps.push(c)
  tickBots(g,1/64)
  assert.equal(Math.hypot(p.input.mx,p.input.mz),0)
  place(c,laneAt(lane,progress-2))
  g.time+=.25
  g.tick+=16
  tickBots(g,1/64)
  assert(Math.hypot(p.input.mx,p.input.mz)>.9)
})

test('an ordinary advance keeps the formation offset',()=>{
  const {g,p,place}=fixture()
  place(p,laneAt(lane,90,1.4))
  const expected=laneAt(lane,projectLane(lane,p).progress+7,1.4)
  tickBots(g,1/64)
  const {mx,mz,yaw}=p.input
  const bearing=yaw+Math.atan2(mx,mz)
  const d=distance(p,expected)
  assert(Math.hypot(mx,mz)>.9)
  assert(distance({x:p.x+d*Math.sin(bearing),z:p.z-d*Math.cos(bearing)},expected)<.05)
})

test('an escort must clear the bend after it first moves away from the folded slot',()=>{
  const {g,p,place}=fixture()
  place(p,{x:-46.4,z:74.4})
  for(let i=0;i<64*4;i++)stepGame(g)
  assert(p.x>-39,'the next formation decision trapped the Scout, x='+p.x)
})

test('a Dire escort can enter the same bend from the opposite direction',()=>{
  const {g,place}=fixture(1042)
  const p=g.players[5]
  g.players[0].hp=0
  g.players[0].respawnAt=1100
  Object.assign(p,{hp:100,respawnAt:0})
  for(const s of g.structures)if(!s.team&&s.tier===4)s.hp=0
  place(p,{x:-46.098,z:76.237})
  const start=projectLane(lane,p).progress
  assert(distance(p,laneAt(lane,start-7,1.4))<.38)
  for(let i=0;i<64*4;i++)stepGame(g)
  assert(projectLane(lane,p).progress<start-10,'Dire should pass the bend, x='+p.x+' z='+p.z)
})
