import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,stepGame,snapshot} from '../game/core.js'
import {replyToOrder} from '../game/squad-orders.js'
import {laneAt,LANES} from '../game/map.js'
import {projectLane} from '../game/bot-routes.js'
import {createLaneTravel} from '../client/lane-travel.js'
import {overheadAxes} from '../client/overhead-input.js'
import {rallyGuidance,rallyRunLabel} from '../client/wave-rally.js'

const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function staging(team,lane){
  const g=createGame({mode:'private',variant:'ancient-assault',seed:332})
  for(const p of g.players)p.bot=false
  const me=g.players.find(p=>p.team===team),tower=g.siegeLanes[1-team][lane].towers[0]
  const road=LANES[lane],progress=projectLane(road,tower).progress
  const point=d=>laneAt(road,progress+(team?1:-1)*d)
  Object.assign(g,{phase:'live',time:1,matchId:'escort',observerId:me.id,nextWave:Infinity})
  Object.assign(me,point(45))
  const unit={id:'c:'+team+':'+lane+':2:1',lane,team,hp:80,...point(12)}
  // Hold one filtered wave marker still while the actual player moves.
  const s={...g,creeps:[unit],squadCall:{actor:me.id,call:1,until:91,rally:2,lane,joined:[],...unit}}
  return {g,s,me,tower,unit,point,travel:createLaneTravel()}
}

for(const team of [0,1])for(const lane of ['top','mid','bottom']){
  test('approach an occupied tower on '+lane+' from '+team+' and explain the handoff',t=>{
    const {g,s,me,tower,unit,travel}=staging(team,lane)
    assert.match(rallyGuidance(s,me,s.squadCall,false,'F2',travel),/F2 to approach/)
    assert.match(rallyRunLabel(s,me,s.squadCall,true,travel),/torre/)
    const before=dist(me,unit)
    assert(travel.start(s,me))
    let nearest=Infinity
    for(let i=0;i<240;i++){
      const move=travel.steer(s,me)
      if(!move)break
      assert(setInput(g,me.id,{...overheadAxes(move.mx,move.mz,0),yaw:0,seq:i+1}))
      for(let j=0;j<4;j++){
        stepGame(g)
        nearest=Math.min(nearest,dist(me,tower))
      }
      s.time=g.time
    }
    t.diagnostic(JSON.stringify({before,after:dist(me,unit),nearest,reason:travel.notice?.reason}))
    assert.equal(travel.notice?.reason,'towerEdge')
    assert(nearest>=20.4&&nearest<=23)
    assert(before-dist(me,unit)>15)
    assert.equal(rallyRunLabel(s,me,s.squadCall,false,travel),'')
    assert.match(rallyGuidance(s,me,s.squadCall,true,'F2',travel),/por tu cuenta/)
    assert.equal(travel.start(s,me),false)
    assert.equal(travel.notice.reason,'towerEdge')
  })
}

test('a second press can wait for a stationary wave, but only for the same life and call',()=>{
  const {s,me,unit,point,travel}=staging(0,'top')
  Object.assign(unit,point(44))
  Object.assign(s.squadCall,unit)
  assert.equal(travel.start(s,me),false)
  assert.equal(travel.notice.reason,'joined')
  assert.equal(travel.steer(s,me),null)
  assert.match(rallyRunLabel(s,me,s.squadCall,false,travel),/Escort wave 2/)
  assert.match(rallyGuidance(s,me,s.squadCall,true,'F2',travel),/F2 para escoltar/)
  assert(travel.start(s,me))
  s.time+=5
  assert.deepEqual(travel.steer(s,me),{mx:0,mz:0})
  Object.assign(unit,point(36))
  assert(travel.steer(s,me))
  assert(travel.escorting)
  assert.equal(travel.steer({...s,players:[{...me,team:1}]},me),null)
  assert.equal(travel.notice.reason,'danger')
  assert(!travel.canEscort(s,{...me,deaths:me.deaths+1}))
  assert(!travel.canEscort({...s,matchId:'next'},me))
  assert(!travel.canEscort({...s,squadCall:{...s.squadCall,call:2}},me))
  assert(travel.start(s,me))
  travel.cancel()
  assert.equal(travel.steer(s,me),null)
  assert(travel.start(s,me))
  assert.equal(travel.steer({...s,squadCall:null},me),null)
  assert.equal(travel.notice.reason,'rallyEnded')
})

test('escort stays close to a moving live Top wave after the first handoff',t=>{
  const g=createGame({mode:'private',variant:'ancient-assault',seed:332})
  for(const p of g.players)p.bot=false
  const actor=g.players[0],travel=createLaneTravel()
  Object.assign(g,{phase:'live',time:0})
  stepGame(g)
  g.creeps=g.creeps.filter(c=>c.team===actor.team&&c.lane==='top')
  assert(replyToOrder(g,actor,{call:0,answer:'rally',lane:'top',rally:1}))
  let met,worst=0
  for(let i=0;i<64*45;i+=4){
    const s={...snapshot(g,actor.id),matchId:'moving'},me=s.players.find(p=>p.id===actor.id)
    if(!i)assert(travel.start(s,me))
    let move=travel.steer(s,me)
    if(!move&&!met){
      assert.equal(travel.notice.reason,'joined')
      met=g.time
      assert(travel.start(s,me))
      move=travel.steer(s,me)
    }
    if(met)worst=Math.max(worst,dist(me,s.squadCall))
    if(met&&g.time>=met+6)break
    assert(move,travel.notice?.reason)
    assert(setInput(g,actor.id,{...overheadAxes(move.mx,move.mz,0),yaw:0,seq:i+1}))
    for(let j=0;j<4;j++)stepGame(g)
  }
  t.diagnostic(JSON.stringify({met,seconds:g.time-met,worst}))
  assert(met&&g.time-met>=6&&worst<10)
})
