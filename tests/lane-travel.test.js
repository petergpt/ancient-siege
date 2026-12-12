import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,stepGame} from '../game/core.js'
import {createLaneTravel} from '../client/lane-travel.js'
import {overheadAxes} from '../client/overhead-input.js'
import {loadBindings} from '../client/weapon-controls.js'

const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function run(team,lane){
  const g=createGame({mode:'practice',variant:'ancient-assault',seed:104})
  for(const p of g.players)p.bot=false
  const me=g.players[team*5],start={...me},target=g.siegeLanes[1-team][lane].towers[0]
  Object.assign(g,{phase:'live',time:1,tick:64,nextWave:Infinity,observerId:me.id,matchId:'journey',
    squadOrder:{kind:'push',lane,x:target.x,z:target.z,until:31}})
  const guide=createLaneTravel()
  assert.ok(guide.start(g,me))
  for(let i=1;i<=1600;i++){
    const move=guide.steer(g,me)
    if(!move)break
    const yaw=1+Math.sin(g.time)
    const command=overheadAxes(move.mx,move.mz,yaw)
    assert.ok(setInput(g,me.id,{...command,yaw,seq:i}))
    stepGame(g);stepGame(g)
  }
  assert.equal(guide.lane,undefined)
  assert.ok(dist(start,me)>45 && dist(target,me)>18 && dist(target,me)<32,
    JSON.stringify({end:[me.x,me.z],gap:dist(target,me),time:g.time}))
}
for(const t of [0,1])for(const l of ['top','mid','bottom'])test('Follow '+l+' from base '+t+' around standing towers, stop before objective',()=>run(t,l))
test('follow lane cancels on threat, interrupted control or stale identity',()=>{
  const g=createGame({mode:'practice'}),p=g.players[0],tower=g.siegeLanes[1].mid.towers[0]
  Object.assign(g,{time:2,phase:'live',observerId:p.id,squadOrder:{lane:'mid',kind:'push',x:tower.x,z:tower.z,until:32}})
  for(const overrides of [{paused:true},{observerId:'p2'},{creeps:[{...p,team:1}]},{players:[p,{...p,team:1}]},{matchId:'other'}]){
    const guide=createLaneTravel()
    assert.ok(guide.start(g,p))
    assert.equal(guide.steer({...g,...overrides},p),null)
    assert.equal(guide.lane,undefined)
  }
  assert.deepEqual(loadBindings({tool:['KeyO'],map:['KeyJ']}).camera,[])
  assert.deepEqual(loadBindings({tool:['KeyO'],map:['KeyJ']}).followLane,[])
})

test('after a return without a squad call the home prompt guides both sides past Mid T3',()=>{
  for(const team of [0,1]){
    const g=createGame({mode:'practice',variant:'tower-race',seed:714})
    for(const p of g.players)p.bot=false
    const me=g.players[team*5],start={...me},guide=createLaneTravel()
    Object.assign(g,{phase:'live',mode:'practice',time:90,tick:5760,nextWave:Infinity,observerId:me.id,
      matchId:'home',squadOrder:{kind:'push',until:60,lane:'top',x:1,z:1}})
    assert.ok(guide.start(g,me))
    assert.equal(guide.lane,'mid')
    for(let i=1;i<=820;i++){
      const move=guide.steer(g,me)
      if(!move)break
      const yaw=.5+Math.cos(g.time)
      assert.ok(setInput(g,me.id,{...overheadAxes(move.mx,move.mz,yaw),yaw,seq:i}))
      stepGame(g);stepGame(g)
    }
    assert.ok(dist(start,me)>65,JSON.stringify([team,me.x,me.z]))
  }
})

test('base guidance prioritizes an exposed friendly tower and never invents a squad assignment',()=>{
  const g=createGame({mode:'practice'}),p=g.players[0],guide=createLaneTravel()
  Object.assign(g,{phase:'live',mode:'practice',time:90,observerId:p.id})
  p.bot=false
  const b=g.siegeLanes[0].bottom.towers[0]
  b.shieldOpen=true
  assert.ok(guide.start(g,p))
  assert.equal(guide.lane,'bottom')
  assert.equal(g.squadOrder,undefined)
  for(const patch of [{lesson:{}},{range:{}},{mode:'training'},{squadOrder:{kind:'group',until:99}},
    {result:{winner:1}},{observerId:'other'},{paused:true}]){
    assert.equal(guide.start({...g,...patch},p),false)
  }
  assert.equal(guide.start(g,{...p,x:0,z:0}),false)
})

test('short repair keeps only the choice of road and checks the live situation again',()=>{
  for(const stop of ['continue','late','manual','life','hurt','pause','rival','match','away']){
    const g=createGame({mode:'practice',variant:'ancient-assault'}),p=g.players[0],tower=g.siegeLanes[1].mid.towers[0]
    const guide=createLaneTravel()
    Object.assign(g,{time:2,phase:'live',observerId:p.id,matchId:'one',squadOrder:{lane:'mid',kind:'push',x:tower.x,z:tower.z,until:32}})
    assert.ok(guide.start(g,p))
    assert.ok(guide.hold(100,700))
    assert.equal(guide.steer(g,p),null)
    assert.ok(guide.hold(1600,1800))
    g.time+=2.4
    if(stop==='manual')guide.cancel()
    if(stop==='life')p.deaths++
    if(stop==='hurt')p.lastDamaged=g.time
    if(stop==='pause')g.paused=true
    if(stop==='rival')g.players.push({...p,id:'other',team:1})
    if(stop==='match')g.matchId='other'
    if(stop==='away')p.connected=false
    assert.equal(guide.recover(stop==='late'?3100:2600,g,p),stop==='continue',stop)
    assert.equal(!!guide.steer(g,p),stop==='continue',stop)
    if(stop==='rival')assert.equal(guide.notice.reason,'danger')
  }
})

test('a pinned personal lane survives a different squad call and a new life, never another team or game',()=>{
  const g=createGame({mode:'practice',variant:'ancient-assault'}),p=g.players[0],tower=g.siegeLanes[1].mid.towers[0]
  const guide=createLaneTravel()
  Object.assign(g,{time:2,phase:'live',observerId:p.id,matchId:'one',squadOrder:{lane:'mid',kind:'push',x:tower.x,z:tower.z,until:32}})
  assert.equal(guide.pin(g,p,'other'),false)
  assert.ok(guide.pin(g,p,'top'))
  assert.equal(guide.choice(g,p).lane,'top')
  assert.equal(guide.pinned({...g,matchId:'two'},p),null)
  assert.equal(guide.pinned(g,{...p,team:1}),null)
  p.deaths++
  assert.ok(guide.start(g,p))
  assert.equal(guide.lane,'top')
  guide.cancel()
  assert.equal(guide.pinned(g,p),'top')
  guide.pin(g,p,null)
  assert.equal(guide.choice(g,p).lane,'mid')
})

test('a manual solo pause resumes the exact road once, but never after a threat, stale life or match',()=>{
  const g=createGame({mode:'practice',variant:'tower-race',seed:2234})
  const p=g.players[0],target=g.siegeLanes[1].top.towers[0],mid=g.siegeLanes[1].mid.towers[0]
  p.bot=false
  const state={...g,mode:'practice',isHost:true,observerId:p.id,phase:'live',time:2,matchId:'solo',tick:150,
    squadOrder:{kind:'push',lane:'top',x:target.x,z:target.z,until:40}}
  const changed={...state,time:2.2,squadOrder:{kind:'push',lane:'mid',x:mid.x,z:mid.z,until:40}}
  const guide=createLaneTravel()
  const park=()=>{
    assert.ok(guide.start(state,p))
    assert.equal(guide.lane,'top')
    const run=guide.park(state,p)
    assert.equal(run.lane,'top')
    assert.equal(guide.lane,undefined)
    return run
  }
  const saved=park()
  assert.equal(saved.restore(changed,p),true)
  assert.equal(guide.lane,'top')
  guide.cancel()
  assert.equal(saved.restore(changed,p),false)
  for(const patch of [{mode:'private'},{paused:true},{isHost:false},{time:4},{observerId:'p2'},{players:[p,{...p,team:1}]},{matchId:'other'}]){
    assert.equal(park().restore({...changed,...patch},p),false)
    assert.equal(guide.lane,undefined)
  }
  for(const patch of [{lastDamaged:2.1},{deaths:p.deaths+1},{hp:0}]){
    assert.equal(park().restore(changed,{...p,...patch}),false)
    assert.equal(guide.lane,undefined)
  }
  assert.ok(guide.start(state,p))
  assert.equal(guide.park({...state,mode:'unranked'},p),null)
})
