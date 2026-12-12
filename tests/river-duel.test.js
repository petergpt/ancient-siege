import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {createGame,setInput,snapshot,stepGame} from '../game/core.js'
import {visibleEntity,WEAPONS} from '../game/combat.js'
import {DUEL_SECONDS,DUEL_TARGET} from '../game/river-duel.js'
import {readInput,seatPlayer,STEP} from '../server/protocol.js'
import {duelBoard,duelCamera,duelReview} from '../client/river-duel.js'
import {positionOverhead} from '../client/overhead-view.js'

function start(seed=4429,id='p0'){
  const game=createGame({mode:'duel',variant:'regular',seed,difficulty:'recruit'})
  seatPlayer(game,{playerId:id,ack:0},true)
  const owner=game.players.find(p=>p.id===id)
  let seq=0
  const input=data=>assert.equal(setInput(game,id,{seq:++seq,yaw:owner.yaw,pitch:owner.pitch,...data}),true)
  return {game,owner,input}
}
function score(game,winner){
  game.time=game.duel.readyAt
  game.players[1-winner].hp=0
  stepGame(game,STEP)
  if(game.phase==='ended')return
  assert(game.duel.nextRoundAt>game.time)
  const before=game.duel.round
  for(let i=0;i<64&&before===game.duel.round;i++)stepGame(game,STEP)
  assert.equal(game.duel.round,before+1)
}

test('the river waits for a presented owner, rejects a held countdown shot and counts a fresh hit',()=>{
  const {game:g,owner:p,input}=start()
  const rival=g.players.find(x=>x.bot)
  const spawn=[p.x,p.z]
  input({mz:1,fire:true})
  for(let tick=0;tick<300;tick++)stepGame(g,STEP)
  assert.equal(g.time,0)
  assert.equal(g.duel.round,1)
  assert.deepEqual([p.x,p.z],spawn)
  const aim={yaw:Math.atan2(rival.x-p.x,p.z-rival.z),pitch:p.pitch}
  input({...aim,soloReady:true,fire:true,firePress:2,mz:1})
  while(g.time<g.duel.readyAt-STEP)stepGame(g,STEP)
  assert.deepEqual([p.x,p.z],spawn)
  stepGame(g,STEP)
  assert.equal(p.shotSerial,0)
  input({...aim,fire:false})
  stepGame(g)
  input({...aim,fire:true,firePress:4,firePressTick:g.tick})
  stepGame(g)
  assert.equal(p.shotSerial,1)
  assert(rival.hp<rival.maxHp||rival.armor>0)
  assert.equal(g._duelHits[p.team],1)
  assert.deepEqual(snapshot(g,p.id).duel.rounds,[])
  rival.hp=0
  stepGame(g)
  assert.deepEqual(g.duel.rounds[0].stats[p.team],{hits:1,shots:1})
})

test('a duel finish pays only a point, with no unusable wallet award',()=>{
  for(const team of [0,1]){
    const {game:g,input}=start()
    input({soloReady:true})
    g.time=g.duel.readyAt
    const winner=g.players[team],loser=g.players[1-team]
    assert.equal(winner.credits,0)
    g.damage(loser,200,winner,'rifle','head')
    stepGame(g,STEP)
    assert.equal(g.duel.scores[team],1)
    assert.equal(winner.kills,1)
    assert.equal(winner.credits,0)
    assert(!g.events.some(e=>e.type==='credits'))
    assert(g.events.some(e=>e.type==='elimination'&&e.actor===winner.id))
  }
})

test('delayed movement, held shots and stationary aim cannot cross a change of bank',()=>{
  for(const bad of [0,-1,1.5,'2',null])assert.equal(readInput({seq:1,duelRound:bad}),null)
  for(const team of ['p0','p8']){
    const {game:g,owner:p,input}=start(91,team)
    input({soloReady:true,duelRound:1})
    let seq=1
    for(let round=1;round<5;round++){
      const old={duelRound:round,yaw:p.yaw,pitch:p.pitch}
      score(g,round%2)
      const pose=[p.yaw,p.pitch,p.x,p.z]
      assert(Math.cos(p.yaw-old.yaw)<-.7)
      for(const extra of [{mx:1,fire:true},{}]){
        const delayed=readInput({...old,...extra,seq:++seq})
        assert(setInput(g,p.id,delayed))
        stepGame(g)
        assert.equal(p.ack,seq)
        assert.deepEqual([p.yaw,p.pitch,p.x,p.z],pose)
        assert(!p.input.fire)
      }
      const next=readInput({duelRound:round+1,seq:++seq,yaw:p.yaw+.05,pitch:0})
      assert(setInput(g,p.id,next))
      stepGame(g)
      assert.equal(p.yaw,next.yaw)
      assert.equal(p.pitch,0)
    }
  }
})

test('all five seeded openings fit above HUD corners on either bank and preserve the selected hero',()=>{
  const camera=new PerspectiveCamera(31,1,.18,180)
  const point=new Vector3()
  for(const id of ['p0','p8'])for(let seed=1;seed<=16;seed++){
    const {game:g,owner:p,input}=start(seed,id)
    input({soloReady:true})
    const original=snapshot(g,id).duel
    for(const [i,gun] of ['rifle','smg','heavy','carbine','marksman'].entries()){
      const [a,b]=g.players
      assert.equal(a.role,b.role)
      assert.equal(p,g.players[p.team])
      assert(visibleEntity(g,a,b)&&visibleEntity(g,b,a))
      assert.equal(g.duel.weapon,gun)
      for(const actor of [a,b]){
        assert.equal(actor.weapon,gun)
        assert.equal(actor[actor.slot].mag,WEAPONS[gun].mag)
        assert.equal(actor.hp,actor.maxHp)
      }
      for(const aspect of [21/9,16/9,16/10,4/3,1,9/16]){
        const fit=duelCamera(g.duel,p,aspect,{x:0,z:0},1)
        positionOverhead(camera,p,aspect,fit.look,fit.zoom)
        for(const actor of [a,b])for(const height of [0,2.3]){
          const {x,y}=point.set(actor.x,actor.y+height,actor.z).project(camera)
          assert(Math.abs(x)<.88&&y>-.65&&y<.77,
            JSON.stringify({seed,id,gun,aspect,height,x,y,crossing:g.duel.crossing}))
        }
      }
      score(g,i%2)
    }
    assert.equal(g.result.winner,0)
    assert.equal(g.result.reason,'river duel')
    assert.deepEqual(g.result.duel.scores,[DUEL_TARGET,2])
    assert.equal(g.duel.rounds.length,5)
    assert.deepEqual(original.scores,[0,0])
    assert.deepEqual(original.rounds,[])
    assert.match(duelReview(g.duel,0,false),/Service rifle/)
    assert.match(duelReview(g.duel,1,true),/Perdida/)
    assert.match(duelBoard(g,p,false,'0:32'),/First to 3 kills/)
  }
})

test('the 90 second limit records an unfinished exchange, never a fresh countdown after a late score',()=>{
  for(const point of [false,true]){
    const {game:g,owner:p,input}=start(12,'p5')
    input({soloReady:true})
    g.time=DUEL_SECONDS-1
    if(point)g.players[0].hp=0
    else p.hp=p.maxHp=1000
    for(let i=0;i<64;i++)stepGame(g)
    assert.equal(g.phase,'ended')
    assert.equal(g.result.winner,point?1:null)
    assert.equal(g.duel.round,1)
    assert.equal(g.duel.rounds.length,1)
    assert.equal(g.duel.rounds[0].winner,g.result.winner)
    assert.equal(g.time,DUEL_SECONDS)
  }
})
