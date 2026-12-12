import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot} from '../game/core.js'
import {seatPlayer} from '../server/protocol.js'
import {recordLaneHit} from '../game/lane-record.js'
import {raceTowerDamage} from '../client/lane-record.js'
import {resultOverview} from '../client/result-presentation.js'

const format={esc:String,clock:String,icon:String}
const markup=(s,me,es=false)=>resultOverview(s,me,{},es,format)
const full={phase:'ended',variant:'tower-race'}
const row=(lane,damage)=>({lane,damage,finishes:9})
const owner={kills:1,deaths:2,assists:3,team:0,support:{totals:{eye:5}},
  roads:[row('bottom',17),row('mid',383),row('top',11)]}

test('the race recap leads with credited damage across lanes, then keeps kills, deaths and assists',()=>{
  const html=markup(full,owner)
  assert.match(html,/result-tower-damage"><dt>Tower damage<\/dt><dd>411<\/dd>/)
  assert.deepEqual([...html.matchAll(/<dd>(\d+)<\/dd>/g)].map(m=>Number(m[1])),[411,1,2,3])
  assert.match(html,/<dt>kill<\/dt>.*<dt>deaths<\/dt>.*<dt>assists<\/dt>/)
  assert.doesNotMatch(html,/eye pings/)
  const mid=markup({...full,singleLane:true},owner,true)
  assert.match(mid,/<dt>Daño a torres<\/dt><dd>383<\/dd>/)
  assert.match(mid,/<dt>baja<\/dt>.*<dt>muertes<\/dt>.*<dt>asistencias<\/dt>/)
})

test('zero is a result, missing or invalid lane data falls back to the original statistics',()=>{
  const mid={...full,singleLane:true}
  assert.equal(raceTowerDamage(mid,{roads:[row('mid',0)]}),0)
  assert.equal(raceTowerDamage(mid,{roads:[row('top',8)]}),null)
  assert.equal(raceTowerDamage(full,{roads:[row('mid',383)]}),null)
  for(const value of [NaN,-1,1.5,'383'])assert.equal(raceTowerDamage(mid,{roads:[row('mid',value)]}),null)
  for(const state of [{...full,phase:'live'},{...full,variant:'ancient-assault'},{...full,variant:'regular'}]){
    const html=markup(state,owner)
    assert.doesNotMatch(html,/result-tower-damage/)
    assert.match(html,/<dt>elimination<\/dt>.*<dt>eye pings<\/dt><dd>5<\/dd>/)
  }
  assert.doesNotMatch(markup(full,{...owner,roads:undefined}),/result-tower-damage/)
})

test('the race total follows the owner at the buzzer even while spectating another seat',()=>{
  const game=createGame({mode:'practice',variant:'tower-race',seed:663})
  const [player,ally]=game.players
  seatPlayer(game,{playerId:player.id,ack:0},true)
  Object.assign(game,{phase:'live',time:280,tick:17920})
  const tower=game.siegeLanes[1].mid.towers[0]
  recordLaneHit(game,player,tower,tower.hp+383)
  recordLaneHit(game,player,{...tower,tier:4},tower.hp+200)
  recordLaneHit(game,player,tower,tower.hp+200,'orb')
  player.hp=0
  player.spectating=ally.id
  game.end({winner:null,reason:'tower race'})
  const state={...snapshot(game,player.id),variant:'tower-race'}
  assert.equal(state.observerId,ally.id)
  assert.equal(raceTowerDamage(state,state.players.find(p=>p.id===player.id)),383)
  assert.equal(raceTowerDamage(state,state.players.find(p=>p.id===ally.id)),null)
})
