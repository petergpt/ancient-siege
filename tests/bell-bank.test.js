import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,stepGame} from '../game/core.js'
import {roadRoute} from '../game/bot-routes.js'
import {heightAt} from '../game/map.js'
import {atBell,tickBell} from '../game/river-bell.js'
import {overheadAxes} from '../client/overhead-input.js'
import {createLaneTravel} from '../client/lane-travel.js'

function bank(){
  const g=createGame({mode:'practice',variant:'ancient-assault',seed:104})
  for(const p of g.players)p.bot=false
  const p=g.players[0],x=-33.37,z=-5.15
  Object.assign(p,{x,z,y:heightAt(x,z)})
  Object.assign(g,{phase:'live',time:110,tick:7040,nextWave:Infinity,observerId:p.id,matchId:'bank'})
  for(const t of g.structures)if(['tower-1-mid-1','tower-0-top-1','tower-0-bottom-1'].includes(t.id))t.hp=0
  tickBell(g,1/64)
  return {g,p,travel:createLaneTravel()}
}

test('a nearby North Bell is reachable around the bank outside the road graph',()=>{
  const {g,p,travel}=bank()
  assert.deepEqual(roadRoute(p,g.riverBell,g.structures,p.team,()=>true),[])
  assert(travel.toBell(g,p,p,120))
  assert(travel.route.length>1)
  for(let seq=1;seq<=320;seq++){
    const move=travel.steer(g,p)
    if(!move)break
    assert(setInput(g,p.id,{...overheadAxes(move.mx,move.mz,0),yaw:0,seq}))
    stepGame(g);stepGame(g)
  }
  assert(atBell(g.riverBell,p),JSON.stringify({x:p.x,z:p.z,time:g.time,notice:travel.notice}))
  assert.equal(travel.bell,undefined)
})

test('the bank detour checks tower clearance along the bends, even with safe endpoints',()=>{
  const {g,p,travel}=bank()
  const tower=g.structures.find(t=>t.team!==p.team&&t.type==='tower'&&t.hp>0)
  Object.assign(tower,{x:-26,z:16.3})
  for(const at of [p,g.riverBell])assert(Math.hypot(tower.x-at.x,tower.z-at.z)>20.4)
  assert(!travel.toBell(g,p,p,120))
  assert.equal(travel.notice?.reason,'danger')
  assert.equal(travel.notice?.bell,120)
  assert.equal(travel.steer(g,p),null)
})

test('a bank detour still ends when the seat changes or an opposing wave approaches',()=>{
  for(const change of ['life','match','wave']){
    const {g,p,travel}=bank()
    assert(travel.toBell(g,p,p,120))
    if(change==='life')p.deaths++
    if(change==='match')g.matchId='new'
    if(change==='wave')g.creeps.push({team:1,hp:100,x:p.x+9,z:p.z})
    assert.equal(travel.steer(g,p),null)
    assert.equal(travel.bell,undefined)
    if(change==='wave')assert.equal(travel.notice?.reason,'danger')
  }
})
