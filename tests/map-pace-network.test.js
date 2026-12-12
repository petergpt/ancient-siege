import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {performance} from 'node:perf_hooks'
import {setTimeout as sleep} from 'node:timers/promises'
import {WebSocket} from 'ws'
import {createSiegeServer,BUILD} from '../server/index.js'
import {review} from '../server/replay-reader.js'
import {replayRuntime} from '../server/build.js'
import {applyStateDelta,PROTOCOL} from '../game/wire.js'
import {tickBell} from '../game/river-bell.js'
import * as sim from '../game/core.js'

// Fence each burst with an echo before advancing the host by exactly eight
// ordinary beats. The input lease uses that same test clock so a busy runner
// cannot expire a command between sending it and advancing the host.
async function fixture(t,stage=g=>g){
  let now=0,serial=0
  t.mock.method(performance,'now',()=>now)
  const directory=await mkdtemp(join(tmpdir(),'siege-map-'))
  const host=createSiegeServer({directory,clock:()=>now,sim:{
    ...sim,createGame:options=>stage(sim.createGame(options))
  }})
  t.after(async()=>{await host.close();await rm(directory,{recursive:true,force:true})})
  const {port}=await host.listen(0,'127.0.0.1')
  async function until(ready){
    const end=Date.now()+20000
    while(!ready()){
      assert.ok(Date.now()<end,'waiting for '+ready)
      await sleep(4)
    }
  }
  async function joinSeat(fields){
    const ws=new WebSocket('ws://127.0.0.1:'+port+'/ws')
    const send=data=>ws.send(JSON.stringify(data))
    let frame,seat,seq=0,echo
    ws.on('message',bytes=>{
      const m=JSON.parse(bytes)
      if(m.type==='welcome')seat=m
      if(m.type==='echo')echo=m.sent
      if(m.type==='state'||m.type==='delta'){
        frame=m.type==='state'?m.state:applyStateDelta(frame,m.delta)
        send({type:'receipt',seq:frame.wireSeq})
      }
    })
    await once(ws,'open')
    send({type:'join',protocol:PROTOCOL,build:BUILD,mode:'practice',variant:'ancient-assault',delta:true,...fields})
    await until(()=>seat&&frame)
    seq=Math.max(0,seat.inputFloor)
    return {
      send,get state(){return frame},get seat(){return seat},
      input(planOnMap,actions={},extra={}){
        send({type:'input',matchId:seat.matchId,seenWire:frame.wireSeq,repairing:false,
          planOnMap,input:{seq:++seq,...actions},...extra})
        return seq
      },
      async fence(){
        const sent=++serial
        send({type:'echo',sent})
        await until(()=>echo===sent)
      }
    }
  }
  async function advance(...peers){
    await Promise.all(peers.map(p=>p.fence()))
    const before=peers.map(p=>p.state.wireSeq)
    now+=125
    await until(()=>peers.every((p,i)=>p.state.wireSeq>before[i]))
  }
  return {joinSeat,advance,host,until,file:id=>join(directory,id+'.ndjson')}
}

// Start four fixed steps before a won Bell launches. The production host,
// delta encoder, queue, steps and launcher all run normally from this point.
function wonBell(g){
  Object.assign(g,{phase:'live',time:150-4/64,nextWave:150,waveNumber:5})
  tickBell(g,1/64)
  Object.assign(g.riverBell,{winner:0,team:0,progress:4,wonAt:124})
  g._bellHistory=[{lane:'top',team:0,opens:120,launch:150,wonAt:124,damage:0}]
  return g
}
const order={bellOrder:{opens:120,lane:'mid'}}
const prizes=s=>s.creeps.filter(c=>c.bellEngine).map(c=>[c.bellOpens,c.lane,c.team])

test('solo deltas slow to two steps per eight, preserve one Bell order through idle renewals and restore full speed',async t=>{
  const f=await fixture(t,wonBell),p=await f.joinSeat({})
  const file=f.file(p.seat.matchId)
  assert.equal(p.state.planning,false)
  for(let i=0;i<24;i++)p.input(true)
  const ordered=p.input(true,order)
  for(let i=0;i<24;i++)p.input(true)
  await f.advance(p)
  assert.equal(p.state.planning,true)
  assert.equal(p.state.tick,2)
  assert.equal(p.state.ack,ordered)
  assert.equal(p.state.riverBell.destination,'mid')
  await f.advance(p)
  assert.equal(p.state.tick,4)
  assert.deepEqual(prizes(p.state),[[120,'mid',0]])
  p.input(false)
  await f.advance(p)
  assert.equal(p.state.planning,false)
  assert.equal(p.state.tick,12)
  assert.equal(f.host.metrics().rejectedInputs,0)
  await f.host.close()

  // Replay the recorded inputs from the identical staged checkpoint using
  // the pinned game build. The planner affects wall time only.
  const rows=(await readFile(file,'utf8')).trim().split('\n').map(JSON.parse)
  const runtime=await replayRuntime(rows[0].data.build,file)
  const g=wonBell(runtime.createGame(rows[0].data.options))
  const inputs=rows.filter(r=>r.type==='input')
  assert.deepEqual(inputs.map(r=>r.data.input.seq),[24,25,49,50])
  assert.deepEqual(inputs[1].data.input.bellOrder,order.bellOrder)
  for(const row of rows){
    while(g.tick<row.tick)runtime.stepGame(g,runtime.STEP)
    if(row.type==='seat')runtime.seatPlayer(g,row.data,row.data.connected)
    if(row.type==='input')runtime.setInput(g,row.data.playerId,row.data.input)
  }
  const replay=runtime.snapshot(g,p.seat.playerId)
  assert.deepEqual(prizes(replay),prizes(p.state))
  assert.deepEqual(replay.riverBell,p.state.riverBell)
})

test('private rivals receive the public order but neither seat can slow the clock or redirect a locked prize',async t=>{
  const f=await fixture(t,wonBell),a=await f.joinSeat({mode:'private',team:0})
  const b=await f.joinSeat({mode:'private',room:a.seat.room,team:1})
  a.input(true,order)
  b.input(true,{bellOrder:{opens:120,lane:'bottom'}})
  await f.advance(a,b)
  for(const p of [a,b]){
    assert.equal(p.state.tick,8)
    assert.equal(p.state.planning,undefined)
    assert.equal(p.state.riverBell.destination,'mid')
  }
})

test('repair, silence, reconnect and reset release solo planning, and the ordinary round replays from its opening',async t=>{
  const f=await fixture(t)
  let p=await f.joinSeat({soloOpening:true})
  const first=p.seat.matchId
  p.input(true,{soloReady:true})
  for(let i=0;i<5;i++){
    if(i)p.input(false)
    await f.advance(p)
  }
  assert.equal(p.state.phase,'live')
  assert.equal(p.state.tick,40)
  p.input(true)
  await f.advance(p)
  assert.equal(p.state.planning,true)
  p.input(true,{}, {repairing:true})
  await f.advance(p)
  assert.equal(p.state.planning,false)
  assert.equal(p.state.tick,42)
  p.input(true)
  for(let i=0;i<3;i++)await f.advance(p)
  assert.equal(p.state.planning,false)
  assert.equal(p.state.tick,46)
  p.input(true)
  await f.advance(p)
  assert.equal(p.state.planning,true)
  p=await f.joinSeat({room:p.seat.room,token:p.seat.token})
  assert.equal(p.state.planning,false)
  p.input(true)
  await f.advance(p)
  assert.equal(p.state.planning,true)
  const finalTick=p.state.tick
  p.send({type:'reset'})
  await f.until(()=>p.state.matchId!==first)
  assert.equal(p.state.planning,false)
  await f.host.close()
  const result=await review(f.file(first))
  assert.equal(result.ticks,finalTick)
  assert.equal(result.result.reason,'host-reset')
})

test('three private seats receive the same moving call only on its team, and archived inputs reproduce it',async t=>{
  const start=g=>Object.assign(g,{phase:'live',time:0})
  const f=await fixture(t,start)
  const a=await f.joinSeat({mode:'private',team:0,role:'medic'})
  const room=a.seat.room
  const b=await f.joinSeat({mode:'private',room,team:0,role:'scout'})
  const foe=await f.joinSeat({mode:'private',room,team:1})
  await f.advance(a,b,foe)
  a.input(false,{squadReply:{call:0,answer:'rally',lane:'mid',rally:1}})
  await f.advance(a,b,foe)
  const offer=b.state.squadCall
  assert.equal(offer.rally,1)
  assert.equal(offer.actor,a.seat.playerId)
  assert.equal(foe.state.squadCall,null)
  b.input(false,{squadReply:{call:offer.call,answer:'join'}})
  foe.input(false,{squadReply:{call:offer.call,answer:'join'}})
  for(let i=0;i<6;i++)await f.advance(a,b,foe)
  const now=a.state.squadCall
  assert.deepEqual(now.joined,[b.seat.playerId])
  assert.deepEqual(now,b.state.squadCall)
  assert(Math.hypot(now.x-offer.x,now.z-offer.z)>1)
  assert.equal(foe.state.squadCall,null)
  assert.equal(f.host.metrics().rejectedInputs,0)
  const file=f.file(a.seat.matchId),tick=a.state.tick
  await f.host.close()
  const rows=(await readFile(file,'utf8')).trim().split('\n').map(JSON.parse)
  const runtime=await replayRuntime(rows[0].data.build,file)
  const g=start(runtime.createGame(rows[0].data.options))
  for(const row of rows){
    if(row.tick>=tick)break
    while(g.tick<row.tick)runtime.stepGame(g,runtime.STEP)
    if(row.type==='seat'||row.type==='neutral')runtime.seatPlayer(g,row.data,row.data.connected)
    if(row.type==='input')runtime.setInput(g,row.data.playerId,row.data.input)
  }
  while(g.tick<tick)runtime.stepGame(g,runtime.STEP)
  assert.deepEqual(runtime.snapshot(g,a.seat.playerId).squadCall,now)
})
