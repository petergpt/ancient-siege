import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,stepGame} from '../game/core.js'
import {FOUNTAINS,LANES,canStand} from '../game/map.js'
import {projectLane} from '../game/bot-routes.js'
import {forwardYaw} from '../game/return-facing.js'

const game=()=>createGame({mode:'practice',variant:'ancient-assault',seed:4422})

test('each forward slot faces six clear metres with positive lane progress on either side',()=>{
  const g=game()
  let tested=0
  for(const tower of g.structures.filter(b=>b.tier===2)){
    const {team,lane}=tower,f=FOUNTAINS[team],road=LANES[lane]
    const d=Math.hypot(f.x-tower.x,f.z-tower.z)
    const x=(f.x-tower.x)/d,z=(f.z-tower.z)/d
    for(const o of [0,1.2,-1.2,2.4,-2.4]){
      const spot={lane,x:tower.x+3.6*x+o*z,z:tower.z+3.6*z-o*x}
      const yaw=forwardYaw(team,spot,g.structures)
      let q
      for(let m=.25;m<=6;m+=.25){
        q={x:spot.x+Math.sin(yaw)*m,z:spot.z-Math.cos(yaw)*m}
        assert(canStand(q.x,q.z,.37,g.structures,team),[team,lane,o,m].join(' '))
      }
      const progress=projectLane(road,q).progress-projectLane(road,spot).progress
      assert(progress*(team?-1:1)>2.5,[team,lane,o,progress].join(' '))
      tested++
    }
  }
  assert.equal(tested,30)
})

test('a forward arrival ignores the old spectator look and yields to the next turn',()=>{
  const g=game(),p=g.players[0]
  Object.assign(g,{phase:'live',time:60,tick:3840,nextWave:Infinity})
  for(const other of g.players){
    other.bot=false
    if(other.team!==p.team)Object.assign(other,{hp:0,respawnAt:Infinity})
  }
  g.damage(p,1000)
  assert(p.hp<=0 && p.respawnAt>g.time)
  assert(setInput(g,p.id,{seq:1,deploy:'mid'}))
  while(g.time<90 && p.hp<=0)stepGame(g)
  assert.equal(p.reinforcement.status,'arrived')
  assert.equal(p.reinforcement.destination,'mid')
  const yaw=forwardYaw(p.team,{x:p.x,z:p.z,lane:'mid'},g.structures)
  assert.equal(p.yaw,yaw)
  assert.equal(p.pitch,0)
  assert(setInput(g,p.id,{seq:2,yaw:1,pitch:.4,viewTime:g.time-.15}))
  stepGame(g)
  assert.equal(p.yaw,yaw)
  assert.equal(p.pitch,0)
  assert(setInput(g,p.id,{seq:3,yaw:1,pitch:.4,viewTime:g.time}))
  stepGame(g)
  assert.equal(p.yaw,1)
  assert.equal(p.pitch,.4)
})
