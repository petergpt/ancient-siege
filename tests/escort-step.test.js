import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,stepGame,snapshot} from '../game/core.js'
import {escortStep,roadCard} from '../client/personal-lane.js'
import {LANES,laneAt} from '../game/map.js'

for(const team of [0,1])test('a voluntary push paces a nearby front rank on side '+team,()=>{
  const point=d=>laneAt(LANES.mid,90+(team?-d:d))
  const p={...point(0),id:'me',hp:100,team,connected:true,yaw:0}
  const troop=d=>({...point(d),team,hp:20,lane:'mid'})
  const s={phase:'live',variant:'ancient-assault',time:20,observerId:p.id,creeps:[troop(4),troop(1)],structures:[]}
  const move={mx:.6,mz:.8}
  const pace=()=>escortStep(s,p,p,'mid',move)
  const slow=pace()
  assert.ok(slow.mx>0&&slow.mx<move.mx&&Math.abs(slow.mx/slow.mz-.75)<1e-6)
  s.creeps.push(troop(10))
  assert.deepEqual(pace(),move)
  s.creeps=[troop(0)]
  assert.equal(Math.hypot(pace().mx,pace().mz),0)
  for(const change of [{team:1-team},{lane:'top'},{hp:0},point(-7),point(20)]){
    s.creeps=[{...troop(0),...change}]
    assert.deepEqual(pace(),move)
  }
  s.creeps=[troop(4)]
  const travel={lane:'mid',route:[point(4)],pinned:()=>null}
  assert.equal(roadCard(s,p,travel,true,false,'M').hint,'1 troop · Push')
  assert.equal(roadCard(s,{...p,hp:0},travel,true,false,'M'),null)
  s.variant='tower-race'
  assert.deepEqual(pace(),slow)
  s.variant='regular'
  assert.deepEqual(pace(),move)
})

test('only Assault grants both sides the same finite opening sprint',()=>{
  for(const variant of ['ancient-assault','tower-race','regular']){
    const g=createGame({mode:'practice',variant,seed:101})
    g.time=-1/64
    for(const p of g.players)p.bot=false
    stepGame(g)
    for(const p of g.players)assert.equal(p.fountainRun?.until,variant==='ancient-assault'?5:undefined)
    const own=snapshot(g,g.players[0].id)
    assert.ok(own.players.slice(1).every(p=>!p.fountainRun))
    for(let i=0;i<=320;i++)stepGame(g)
    assert.ok(g.players.every(p=>!p.fountainRun))
  }
})
