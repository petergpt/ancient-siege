import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot,stepGame} from '../game/core.js'
import {tickReinforcements} from '../game/combat.js'
import {FOUNTAINS} from '../game/map.js'
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js'
import {FOUNTAIN_RUN,movementPace,runSeconds} from '../game/fountain-run.js'
import {createOwnerWalk,walkAxes} from '../client/owner-walk.js'
import {sprintLabel} from '../client/return-trip.js'
import {sprintTime} from '../client/return-destinations.js'

const dt=1/64
function fixture(variant='ancient-assault',team=0){
  const g=createGame({mode:'private',variant,seed:735100})
  Object.assign(g,{phase:'live',time:80,tick:5120,nextWave:Infinity})
  for(const p of g.players)p.bot=false
  const p=g.players[team*5],enemy=g.players[team?0:5]
  const frame=()=>snapshot(g,p.id)
  const read=state=>state.players.find(q=>q.id===p.id)
  function tick(input={}){
    assert(setInput(g,p.id,{...input,seq:p.input.seq+1}))
    stepGame(g)
  }
  function arrive(){
    g.damage(p,100,enemy,'test')
    const deadline=p.respawnAt
    assert.equal(deadline,g.time+(variant==='tower-race'?5:9))
    g.time=deadline;g.tick=deadline*64
    tickReinforcements(g,dt)
    assert.equal(p.hp,100)
    return p
  }
  return {g,p,enemy,frame,read,tick,arrive}
}

for(const variant of ['ancient-assault','tower-race'])for(const team of [0,1])
test(variant+' fountain run on side '+team+' is private, voluntary, timed from movement and expires once',()=>{
  const {g,p,enemy,frame,read,tick,arrive}=fixture(variant,team)
  assert.equal(read(frame()).fountainRun,undefined)
  arrive()
  const wire=createWireEncoder()
  let state=encodeState(wire,frame()).state
  assert.deepEqual(read(state).fountainRun,{readyUntil:g.time+12})
  assert.equal(read(snapshot(g,enemy.id)).fountainRun,undefined)
  assert.equal(read(snapshot(g,g.players[team*5+1].id)).fountainRun,undefined)
  const {x,z}=p
  for(let i=0;i<192;i++)tick()
  assert.equal(p.x,x);assert.equal(p.z,z)
  tick({mx:1})
  const until=g.time+8
  state=applyStateDelta(state,encodeState(wire,frame()).delta)
  assert.deepEqual(read(state).fountainRun,{until})
  for(let i=0;i<15;i++)tick({mx:1})
  assert.equal(p.speed,8.4)
  while(g.time<until-dt)tick()
  assert.equal(p.fountainRun.until,until)
  tick({mx:1})
  state=applyStateDelta(state,encodeState(wire,frame()).delta)
  assert.equal(read(state).fountainRun,undefined)
  for(let i=0;i<16;i++)tick({mx:1})
  assert.equal(p.speed,4.8)
  assert.equal(p.protectionUntil>g.time,false)
})

test('a late first step, crossing the home boundary, and slow stances do not grant extra pace',()=>{
  const {p,g,arrive,tick}=fixture()
  arrive()
  const ready=p.fountainRun.readyUntil
  for(let i=0;i<30;i++)tick({walk:true,mx:1})
  assert.equal(p.speed,2.2)
  for(let i=0;i<16;i++)tick({crouch:true,mx:1})
  assert.equal(p.speed,1.5)
  assert.equal(p.fountainRun.readyUntil,ready)
  g.time=ready-dt
  tick({mx:1})
  assert.equal(p.fountainRun,undefined)
  Object.assign(p,{x:FOUNTAINS[0].x+FOUNTAIN_RUN.radius,z:FOUNTAINS[0].z,fountainRun:{until:g.time+8},vx:8.4,vz:0})
  assert.equal(movementPace(p,{mx:-1},g.time),4.8)
  assert.equal(p.vx,4.8)
  assert.equal(p.fountainRun,undefined)
  p.x=FOUNTAINS[0].x
  assert.equal(movementPace(p,{mx:1},g.time),4.8)
})

test('attack, ability, interaction, jump and recall each end the run before the next movement step',()=>{
  for(const action of ['fire','scope','jump','tool','throw','interact','useItem','recall']){
    const {p,arrive,tick}=fixture()
    arrive()
    for(let i=0;i<16;i++)tick({mz:1})
    assert.equal(p.speed,8.4)
    tick({mz:1,[action]:action==='throw'?'smoke':true})
    assert.equal(p.fountainRun,undefined,action)
    assert.equal(p.speed,4.8,action)
    tick({mz:1})
    assert.equal(p.speed,4.8,action)
  }
})

test('a damaging hit removes excess momentum immediately, even on a second death and Aegis return',()=>{
  const {p,g,enemy,arrive,tick}=fixture()
  arrive()
  for(let i=0;i<16;i++)tick({mx:1})
  assert.equal(g.damage(p,1,enemy,'test'),0,'normal fountain protection still applies')
  assert(p.fountainRun)
  p.protectionUntil=0
  assert.equal(g.damage(p,1,enemy,'test'),1)
  assert.equal(p.fountainRun,undefined)
  assert.equal(p.speed,4.8)
  assert.equal(p.vx,4.8)
  p.aegisUntil=g.time+10
  p.fountainRun={until:g.time+5}
  assert.equal(g.damage(p,120,enemy,'test'),99,'lethal through remaining return armor')
  assert.equal(p.fountainRun,undefined)
  while(p.hp<=0)tick()
  assert.equal(p.hp,50)
  assert.equal(p.fountainRun,undefined)
})

test('bots receive the same fountain grant, other modes and a successful forward pad receive none',()=>{
  for(const variant of ['regular','loadout','lane-camp'])assert.equal(fixture(variant).arrive().fountainRun,undefined)
  for(const variant of ['ancient-assault','tower-race']){
    const f=fixture(variant)
    f.p.bot=true
    assert(f.arrive().fountainRun)
    const {g,p,enemy,tick}=fixture(variant)
    for(const q of g.players)if(q.team===enemy.team){q.hp=0;q.respawnAt=Infinity}
    g.damage(p,100)
    tick({deploy:'mid'})
    while(p.hp<=0)tick()
    assert.equal(p.reinforcement.destination,'mid')
    assert.equal(p.fountainRun,undefined)
  }
})

test('movement prediction crosses the start and interruption ticks exactly without changing the received state',()=>{
  const {p,frame,read,arrive,tick}=fixture()
  arrive()
  const s={...frame(),ack:0},owner=read(s),before=structuredClone(owner)
  const prediction=createOwnerWalk()
  prediction.receive(s,owner,0)
  const forward={mx:0,mz:1,yaw:0},ability={...forward,tool:true}
  const pending=[{seq:1,sent:0,axes:walkAxes(forward)},{seq:2,sent:12*1000/64,axes:walkAxes(ability)}]
  for(let i=1;i<=16;i++){
    const input=i<=12?forward:ability
    tick(input)
    const seen=prediction.sample(s,owner,i*1000/64,pending,input)
    assert(Math.hypot(seen.x-p.x,seen.z-p.z)<1e-7,'prediction at tick '+i)
  }
  assert.deepEqual(owner,before)
})

test('route estimates cover a stationary target and a moving wave across the transition back to ordinary pace',()=>{
  assert.equal(runSeconds(96,8),14)
  assert.equal(runSeconds(96,0),20)
  assert.equal(runSeconds(84,8,2.8),28)
  assert.equal(runSeconds(16,8,2.8),3)
  assert.equal(sprintTime({time:5},{hp:0,reinforcement:{destination:'mid'}}),0)
  assert.equal(sprintTime({time:5},{hp:0,reinforcement:{destination:'fountain'}}),8)
  assert.equal(sprintTime({time:5},{hp:100,fountainRun:{until:7}}),2)
  assert.equal(sprintLabel({readyUntil:17},5,false),'Run within 12 s')
  assert.equal(sprintLabel({until:13},5.5,true),'Impulso +75% · 8 s')
  assert.equal(sprintLabel({until:13},13,false),'')
})
