import test from 'node:test'
import assert from 'node:assert/strict'
import {BUILDINGS, FOUNTAINS, LIMIT} from '../game/map.js'
import {activeOrder, laneReport} from '../client/lane-map.js'
import {bindMapOrders, mapOrders} from '../client/map-orders.js'
import {laneOrder, createLaneTravel} from '../client/lane-travel.js'
import {personalOrder} from '../client/personal-lane.js'
import {towerSegments} from '../client/squad-hud.js'
import {towerReadout} from '../client/tower-feedback.js'
import {vanguardOffer} from '../client/wave-rally.js'
import {waveClock} from '../client/victory-path.js'
import {createReturnPadClock} from '../client/return-pad-clock.js'
import {mapLife} from '../client/reinforcement.js'
import {laneRecord, nextRoad, roadChallenge, roadPlay} from '../client/lane-record.js'

function setup(team=0) {
  const me={...FOUNTAINS[team],id:'hero',team,hp:100,connected:true}
  const state={mode:'practice',variant:'tower-race',singleLane:true,phase:'live',time:118.5,tick:7584,
    players:[me],observerId:me.id,matchId:'rush',events:[],creeps:[],waveFronts:[],
    structures:BUILDINGS.map(b=>({...b,hp:100,maxHp:100}))}
  return {state,me}
}

test('the race map counts down the owner, even when the camera follows a healthy ally',()=>{
  const {state,me}=setup()
  state.towerRace={remaining:62}
  state.players.push({id:'watching',team:me.team,hp:100})
  state.observerId='watching'
  Object.assign(me,{hp:0,respawnAt:122})
  assert.deepEqual(mapLife(state,me,false),{kind:'down',label:'Respawn in',value:'4 s'})
  assert.deepEqual(mapLife(state,me,true),{kind:'down',label:'Vuelves en',value:'4 s'})
  state.time=121.9
  assert.equal(mapLife(state,me,true).value,'1 s')
  state.time=122
  assert.deepEqual(mapLife(state,me,true),{kind:'down',label:'En espera',value:''})
  me.respawnAt=undefined
  assert.equal(mapLife(state,me,false).label,'Waiting')
})

test('the map announces a successful return or fallback for four match seconds, then keeps live HP',()=>{
  const {state,me}=setup()
  state.towerRace={remaining:62}
  for(const status of ['arrived','fallback']){
    me.reinforcement={status,respawnAt:122}
    state.time=121.9
    assert.deepEqual(mapLife(state,me,false),{kind:'live',label:'',value:'100 HP'})
    state.time=122
    assert.deepEqual(mapLife(state,me,false),{kind:'return',label:'Back in play',value:'· 100 HP'})
    state.time=125.999
    assert.deepEqual(mapLife(state,me,true),{kind:'return',label:'De vuelta',value:'· 100 PV'})
    state.time=126
    assert.deepEqual(mapLife(state,me,true),{kind:'live',label:'',value:'100 PV'})
  }
  me.hp=17.5
  assert.deepEqual(mapLife({...state,singleLane:false},me,false),{kind:'hurt',label:'',value:'18 HP'})
  assert.equal(mapLife(state,{...me,hp:30},false).kind,'live')
  assert.equal(mapLife(state,{...me,hp:29},false).kind,'hurt')
  assert.equal(mapLife(state,{},false),null)
  for(const hidden of [{phase:'assembly'},{delayed:true},{result:{}},{towerRace:null}])
    assert.equal(mapLife({...state,...hidden},me,false),null)
})

test('Mid Rush exposes just Mid and its own wave fronts while both flanks stay on the map',()=>{
  const {state}=setup()
  state.creeps.push({lane:'bottom',team:0,x:25,z:75,hp:5},{lane:'mid',team:0,x:-7,z:6,hp:1})
  state.waveFronts.push(...['top','mid'].map(lane=>({lane,team:1,x:10,z:-7,at:118,ends:119})))
  const [row,...other]=laneReport(state,0)
  assert.equal(other.length,0)
  assert.equal(row.lane,'mid')
  assert.equal(row.fronts[0].x,-7)
  assert.equal(row.fronts[1].x,10)
  assert.deepEqual(row.standing.map(t=>t.id),['tower-0-mid-1','tower-1-mid-1'])
  for(const team of [0,1])assert.deepEqual(towerSegments(state,team),[10,10,10,10,10])
  for(const es of [true,false]){
    const markup=mapOrders(es,state)
    assert.match(markup,/data-lane-order="mid" data-ping="Mid lane"/)
    assert.match(markup,/data-my-road="mid"/)
    assert.match(markup,/M4 22 L21 5/)
    assert.doesNotMatch(markup,/data-(?:lane-(?:order|hold)|my-road)="(?:top|bottom)"/)
    assert.match(markup,/data-ping="Group up"/)
    const hits=[]
    const canvas={getBoundingClientRect:()=>({left:0,top:0,width:500,height:500}),
      addEventListener(type,fn){this[type]=fn}}
    const controls={hidden:false,querySelector(selector){
      return markup.includes(selector.slice(1,-1))?{click:()=>hits.push(selector)}:null
    }}
    bindMapOrders(canvas,controls,es)
    const at=v=>500*(.5+.93*v/(2*LIMIT))
    controls.inert=true
    canvas.click({clientX:at(0),clientY:at(0)})
    assert.deepEqual(hits,[],'canvas cannot bypass a disabled order while waiting to return')
    controls.inert=false
    for(const [x,z] of [[-78,-22],[25,75],[0,0]])canvas.click({clientX:at(x),clientY:at(z)})
    assert.deepEqual(hits,['[data-lane-order="mid"]'])
  }
  delete state.singleLane
  assert.equal(towerSegments(state,0).length,11)
  assert.equal(laneReport(state,0).length,3)
  assert.match(mapOrders(false,state),/data-my-road="bottom"/)
})

test('flanking never pins a side lane or changes the next run away from Mid',()=>{
  for(const team of [0,1]){
    const {state,me}=setup(team)
    const travel=createLaneTravel()
    const side=state.structures.find(b=>b.id==='tower-'+team+'-bottom-1')
    side.shieldOpen=true
    assert.equal(laneOrder(state,me).lane,'mid')
    assert.equal(personalOrder(state,me,'bottom'),null)
    assert.equal(travel.pin(state,me,'top'),false)
    for(const [x,z] of [[-78,-22],[25,75]]){
      Object.assign(me,{x,z})
      assert.equal(travel.choice(state,me).lane,'mid')
      assert.equal(travel.choice(state,me).kind,'road')
    }
    assert.equal(travel.pin(state,me,'mid'),true)
    assert.equal(travel.pinned(state,me),'mid')
    state.squadOrder={actor:me.id,kind:'push',members:['ally'],lane:'top',x:4,z:10,until:128}
    assert.equal(activeOrder(state,team),null)
    assert.equal(travel.choice(state,me).lane,'mid')
    delete state.singleLane
    assert.equal(activeOrder(state,team).lane,'top')
    assert.equal(personalOrder(state,me,'bottom').lane,'bottom')
  }
})

test('a blocked shot on a flank guard never asks for a nonexistent side wave',()=>{
  const {state,me}=setup()
  const tower=state.structures.find(b=>b.id==='tower-1-top-1')
  Object.assign(me,{x:tower.x,y:tower.y,z:tower.z+8,yaw:0})
  state.events.push({actor:me.id,target:tower.id,type:'shield_hit',t:state.time})
  assert.equal(towerReadout(state,me).action,'Guarded flank · Push Mid')
  assert.match(towerReadout(state,me,undefined,'es').action,/centro/)
  delete state.singleLane
  assert.match(towerReadout(state,me).action,/Top troop/)
})

test('the Vanguard preview matches the clock, stays in Mid and ends with the shorter match',()=>{
  const {state,me}=setup()
  assert.equal(waveClock(state,false),'Vanguard · 2 s')
  assert.equal(waveClock(state,true),'Vanguardia · 2 s')
  assert.deepEqual(vanguardOffer(state,me),{lane:'mid',seconds:2})
  state.time=179
  assert.equal(waveClock(state,false),'')
  assert.equal(vanguardOffer(state,me),undefined)
  delete state.singleLane
  assert.equal(waveClock(state,false),'Vanguard Bottom · 1 s')
  assert.deepEqual(vanguardOffer(state,me),{lane:'bottom',seconds:1})
})

test('the Mid pad and a safe return home remain selectable without side pads',()=>{
  const {state,me}=setup()
  Object.assign(me,{hp:0,deaths:1,deathRecap:{at:117},respawnAt:122,
    reinforcement:{respawnAt:122,status:'selected',requested:'mid',destination:'mid'},
    padStatus:{top:true,mid:true,bottom:true}})
  const clock=createReturnPadClock()
  clock.observe(state,me,100)
  const plan=clock.read(state,me,110)
  assert.equal(plan.fountain,true)
  assert.deepEqual(plan.lanes,['mid'])
  me.padStatus.mid=false
  assert.deepEqual(clock.read(state,me,110).lanes,[])
})

test('personal marks use the Mid row alone and cannot cross between three- and five-minute races',()=>{
  const {state,me}=setup()
  state.phase='ended'
  me.roads=[{lane:'mid',finishes:7,damage:180,play:{tier:1,amount:12,tick:1152,at:18}}]
  for(const es of [false,true]){
    const html=laneRecord(state,me,es,String)
    assert.match(html,/result-road-mid/)
    assert.match(html,/180 (PV|HP)/)
    assert.doesNotMatch(html,/result-road-(top|bottom)|Choose a lane|Elige un carril|road-fill/)
    assert.equal(roadPlay(state,me,'mid',es).tick,1152)
  }
  assert.equal(nextRoad(state,me,'top'),null)
  const goal=nextRoad(state,me,'mid')
  const challenge=roadChallenge()
  for(const singleLane of [true,false,undefined]){
    challenge.home(goal)
    challenge.deploy('practice','tower-race','Mid lane',singleLane)
    challenge.seat({matchId:state.matchId,playerId:me.id})
    assert.equal(challenge.current(state,me)?.previous,singleLane?180:undefined)
    assert.equal(challenge.current({...state,singleLane:false},me),null)
  }
  delete state.singleLane
  assert.equal(laneRecord(state,me,false,String),'')
})
