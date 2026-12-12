import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot} from '../game/core.js'
import {seatPlayer} from '../server/protocol.js'
import {finalRoads,recordLaneHit} from '../game/lane-record.js'
import {laneRecord,roadPlay,nextRoad,roadChallenge,roadFormation,goalLine} from '../client/lane-record.js'

function setup(variant='ancient-assault',mode='practice'){
  const g=createGame({variant,mode,seed:332})
  Object.assign(g,{phase:'live',time:23,tick:1472})
  const [p,ally]=g.players
  const slot={playerId:p.id,ack:0}
  seatPlayer(g,slot,true)
  const tower=g.siegeLanes[1].mid.towers[0]
  Object.assign(p,{x:tower.x-8,z:tower.z})
  const unit=(team,lane='mid')=>({id:'march'+g.creeps.length,team,lane,kind:'creep',type:'melee',
    hp:100,maxHp:100,x:tower.x+2,z:tower.z,y:tower.y,progress:2})
  const me=()=>snapshot(g,p.id).players.find(a=>a.id===p.id)
  return {g,p,ally,slot,tower,unit,me}
}

for(const variant of ['ancient-assault','tower-race'])test(variant+' credits only actual direct damage and creep finishes on that lane, with one event to review',()=>{
  const {g,p,ally,tower,unit,me}=setup(variant)
  const enemy=unit(1,'bottom')
  g.creeps.push(enemy)
  g.damage(enemy,10,p)
  g.time++;g.tick+=64
  g.damage(enemy,200,p)
  assert.equal(g.damage(tower,100,p),0)
  const escort=unit(0)
  g.creeps.push(escort)
  g.damage(tower,100,escort)
  g.damage(tower,120,p,'orb')
  g.time++;g.tick+=64
  const at=g.time,tick=g.tick
  assert.equal(g.damage(tower,100,p),35)
  tower.hp=6
  g.time++;g.tick+=64
  assert.equal(g.damage(tower,100,p),6)
  assert.equal(me().roads,undefined)
  assert(!JSON.stringify(snapshot(g,p.id)).includes('_laneRecord'))
  g.end({winner:0,reason:'test'})
  assert.deepEqual(me().roads,[
    {lane:'top',damage:0,finishes:0},
    {lane:'mid',damage:41,finishes:0,play:{at,tick,tier:1,amount:35}},
    {lane:'bottom',damage:0,finishes:1,play:{at:24,tick:1536}}
  ])
  assert.equal(snapshot(g,ally.id).players.find(a=>a.id===p.id).roads,undefined)
  me().roads[1].play.amount=999
  assert.equal(me().roads[1].play.amount,35)
})

test('personal lane record survives a return but never follows a vacated seat, bot or base tower',()=>{
  const {g,p,slot,tower,unit,me}=setup('ancient-assault','private')
  g.creeps.push(unit(0))
  g.damage(tower,100,p)
  recordLaneHit(g,p,{...tower,tier:4},tower.hp+300)
  seatPlayer(g,slot,false)
  seatPlayer(g,{...slot,rejoining:true},true)
  g.phase='ended'
  assert.equal(me().roads[1].damage,35)
  g.phase='live'
  seatPlayer(g,{...slot,vacated:true},false)
  g.damage(tower,100,p)
  seatPlayer(g,slot,true)
  g.phase='ended'
  assert.equal(me().roads[1].damage,0)
  g.options.variant='regular'
  assert.equal(finalRoads(g,p),null)
})

test('lane review uses recorded ticks, localizes headings and offers deployment only in solo',()=>{
  const {g,p,tower,unit,me}=setup()
  g.creeps.push(unit(0))
  g.damage(tower,100,p)
  g.end({winner:0,reason:'test'})
  const s={phase:'ended',mode:'practice',variant:'ancient-assault',observerId:p.id}
  const owner=me()
  assert.equal(roadPlay(s,owner,'mid',true).tick,1472)
  assert.match(roadPlay(s,owner,'mid',true).text,/Central T1 · 35 PV/)
  assert.equal(roadPlay(s,owner,'bottom',false),null)
  assert.equal(roadPlay(s,{id:'p9'},'mid',false),null)
  assert.match(laneRecord(s,owner,false,String),/Set up Top/)
  assert.match(laneRecord(s,owner,true,String),/Preparar Inferior/)
  assert.equal(laneRecord({...s,phase:'live'},owner,false,String),'')
  for(const mode of ['private','unranked']){
    const shared={...s,mode}
    assert.match(laneRecord(shared,owner,false,String),/data-road-play/)
    assert.doesNotMatch(laneRecord(shared,owner,false,String),/result-road-/)
    assert.equal(nextRoad(shared,owner,'mid'),null)
  }
  assert.equal(nextRoad(s,owner,'wrong'),null)
  assert.deepEqual(nextRoad(s,owner,'mid'),{lane:'mid',previous:35,variant:'ancient-assault'})
})

test('a player down at the buzzer keeps their own lane clip and goal while watching an ally',()=>{
  const {g,p,ally,tower,unit}=setup('tower-race')
  g.creeps.push(unit(0))
  g.damage(tower,100,p)
  p.hp=0
  p.spectating=ally.id
  g.end({winner:1,reason:'test'})
  const s={...snapshot(g,p.id),matchId:'end',mode:'practice',variant:'tower-race'}
  const me=s.players.find(a=>a.id===p.id),watching=s.players.find(a=>a.id===ally.id)
  assert.equal(s.observerId,ally.id)
  assert.equal(roadPlay(s,me,'mid',false).tick,g.tick)
  assert.equal(roadPlay(s,watching,'mid',false),null)
  const c=roadChallenge()
  c.home(nextRoad(s,me,'mid'))
  c.deploy('practice',s.variant,'Mid lane')
  c.seat({matchId:s.matchId,playerId:p.id})
  assert.equal(c.current(s,me).previous,35)
  assert.equal(c.current(s,watching),null)
})

test('one chosen comparison lasts for the next solo round only, including reconnects',()=>{
  const c=roadChallenge(),me={id:'p0'},state={mode:'practice',matchId:'two',observerId:'p0',variant:'tower-race'}
  const goal={lane:'bottom',previous:21,variant:'tower-race'}
  const enter=()=>c.seat({matchId:'two',playerId:'p0'})
  for(const args of [['private','tower-race','Bottom lane'],['practice','ancient-assault','Bottom lane'],['practice','tower-race','Top lane']]){
    c.home(goal);c.deploy(...args);enter()
    assert.equal(c.current(state,me),null)
  }
  c.home(goal);c.deploy(state.mode,state.variant,roadFormation(goal));enter();enter()
  assert.match(goalLine(c.current(state,me),false),/21 HP/)
  assert.match(goalLine(goal,true,[{lane:'bottom',damage:21}]),/Igualaste/)
  assert.match(goalLine(goal,false,[{lane:'bottom',damage:22}]),/Beat your mark/)
  assert.match(goalLine(goal,false,[{lane:'bottom',damage:20}]),/Goal missed/)
  assert.match(goalLine({...goal,previous:0},false,[{lane:'bottom',damage:20}]),/First hit secured/)
  c.seat({matchId:'three',playerId:'p0'})
  assert.equal(c.current(state,me),null)
})
