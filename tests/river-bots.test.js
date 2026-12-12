import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,stepGame,setInput,snapshot} from '../game/core.js'
import {tickBell,atBell} from '../game/river-bell.js'
import {riverDuty} from '../game/river-bots.js'
import {heightAt} from '../game/map.js'
import {walkable} from '../game/bot-routes.js'

function fixture(team=0,opens=120){
  const g=createGame({mode:'practice',variant:'ancient-assault',difficulty:'regular',seed:166707931})
  Object.assign(g,{time:opens-2,phase:'live',nextWave:opens+30,waveNumber:opens/30+1})
  for(const q of g.players)Object.assign(q,{hp:0,bot:false,respawnAt:opens+60})
  tickBell(g,1/64)
  const b=g.riverBell
  const [p,ally]=g.players.filter(q=>q.team===team)
  function place(q,d,bot=true){
    for(let n=0;n<16;n++){
      const a=n*Math.PI/8,x=b.x+d*Math.cos(a),z=b.z+d*Math.sin(a)
      if(!walkable(b,{x,z},g.structures,q.team))continue
      Object.assign(q,{x,z,y:heightAt(x,z),hp:100,bot,protectionUntil:0,respawnAt:0})
      return
    }
    assert.fail('No clear approach')
  }
  place(p,9)
  return {g,b,p,ally,place}
}

for(const team of [0,1])for(const opens of [120,240]){
  test('team '+team+' reaches the '+opens+' Bell and earns it through ordinary movement',()=>{
    const {g,b,p}=fixture(team,opens)
    assert(!atBell(b,p))
    for(let n=0;n<64*13&&b.winner<0;n++)stepGame(g)
    assert.equal(b.winner,team)
    assert(atBell(b,p))
    assert.equal(riverDuty(g,p),null)
  })
}

test('one nearby volunteer per side, even when the farther offer arrives first',()=>{
  const {g,p,ally,place}=fixture()
  place(ally,1)
  const far=g.players[5]
  place(far,8)
  for(let i=0;i<3;i++){
    for(const q of [p,ally,far])riverDuty(g,q)
    g.time+=.16
  }
  assert.equal(riverDuty(g,p),null)
  assert.equal(riverDuty(g,ally)?.activity,'river')
  assert.equal(riverDuty(g,far)?.activity,'river')
  ally.hp=0
  for(let i=0;i<4;i++){g.time+=.16;riverDuty(g,p)}
  assert.equal(riverDuty(g,p)?.activity,'river')
})

test('a nearby early arrival beats a longer trip at the start of the public preview',()=>{
  const {g,b,p,ally,place}=fixture(1,240)
  g.time=b.opens-15
  place(ally,64)
  for(let i=0;i<4;i++){
    riverDuty(g,ally)
    riverDuty(g,p)
    g.time+=.16
  }
  assert.equal(riverDuty(g,ally),null)
  assert.equal(riverDuty(g,p)?.activity,'river')
  // The distant ally really was a viable alternative.
  p.hp=0
  for(let i=0;i<4;i++){riverDuty(g,ally);g.time+=.16}
  assert.equal(riverDuty(g,ally)?.activity,'river')
})

test('a volunteer that reaches the bank early keeps its trip',()=>{
  const {g,b,p,ally,place}=fixture(1,240)
  g.time=b.opens-10
  place(p,32)
  place(ally,64)
  for(let i=0;i<4;i++){
    riverDuty(g,p)
    riverDuty(g,ally)
    g.time+=.16
  }
  assert.equal(riverDuty(g,p)?.activity,'river')
  place(p,1)
  for(let i=0;i<6;i++){
    g.time+=.16
    assert.equal(riverDuty(g,p)?.activity,'river')
    assert.equal(riverDuty(g,ally),null)
  }
})

test('human calls, emergencies, treatment and the open home end a trip',()=>{
  for(const stop of [{kind:'push',caller:{id:'human'}},{kind:'group',caller:{id:'human'}},
    {activity:'defend'},{activity:'dress'},{kind:'defend',home:true},
    {kind:'defend',point:{tier:3,x:100,z:100}},
    {kind:'defend',point:{tier:1,x:100,z:100},caller:{id:'human'}}]){
    const {g,p}=fixture()
    for(let i=0;i<3;i++){riverDuty(g,p);g.time+=.16}
    assert(riverDuty(g,p))
    assert.equal(riverDuty(g,p,stop),null)
    g.sockets[0].shieldOpen=true
    assert.equal(riverDuty(g,p),null)
  }
})

test('only a distant automatic outer call may lend its defender',()=>{
  const {g,b,p}=fixture()
  const distant={kind:'defend',point:{tier:1,x:100,z:100}}
  for(let i=0;i<4;i++){riverDuty(g,p,distant);g.time+=.16}
  assert(riverDuty(g,p,distant))
  assert.equal(riverDuty(g,p,{kind:'defend',point:{...b,tier:2}}),null)
  const home=g.structures.find(s=>s.team===p.team&&s.type==='tower')
  Object.assign(home,{x:p.x+9,z:p.z,shieldOpen:true})
  assert.equal(riverDuty(g,p,distant),null)
})

test('a real Group up redirects the sole volunteer during the claim',()=>{
  const {g,b,p,ally,place}=fixture()
  for(let n=0;n<64*7&&b.progress<.3;n++)stepGame(g)
  assert.equal(b.team,p.team)
  assert(atBell(b,p))
  place(ally,18,false)
  assert(setInput(g,ally.id,{seq:ally.input.seq+1,ping:'Group up'}))
  for(let n=0;n<64*4;n++)stepGame(g)
  const order=snapshot(g,ally.id).squadOrder
  assert.equal(order?.actor,ally.id)
  assert(order.members.includes(p.id))
  assert(!atBell(b,p))
  assert.equal(b.winner,-1)
})

test('a human already scoring alone needs no second volunteer',()=>{
  const {g,p,ally,place}=fixture()
  place(ally,1,false)
  for(let i=0;i<6;i++){
    assert.equal(riverDuty(g,p),null)
    g.time+=.16
  }
})

test('late public progress can justify denying a Bell when a fresh claim is impossible',()=>{
  const {g,b,p,place}=fixture()
  place(p,5.4)
  g.time=b.closes-3.75
  for(let i=0;i<3;i++){assert.equal(riverDuty(g,p),null);g.time+=.15}
  b.team=1;b.progress=2
  for(let i=0;i<4;i++){riverDuty(g,p);g.time+=.15}
  assert(riverDuty(g,p))
  g.time=b.closes
  assert.equal(riverDuty(g,p),null)
})

test('recruitment never reads a hidden rival position',()=>{
  const {g,p}=fixture()
  const rival=g.players[5]
  rival.hp=100
  for(const key of ['x','z'])Object.defineProperty(rival,key,{get(){assert.fail('read rival '+key)}})
  for(let i=0;i<3;i++){riverDuty(g,p);g.time+=.16}
  assert(riverDuty(g,p))
})
