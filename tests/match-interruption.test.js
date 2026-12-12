import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {WebSocket} from 'ws'
import {createConnectionWatch,connectionText,createReturnConnection,menuStatus,recoveryCopy,resumeBlocked} from '../client/match-interruption.js'
import {markPicture,pictureStatus} from '../server/input-age.js'
import {createSiegeServer,BUILD} from '../server/index.js'
import {applyStateDelta,PROTOCOL} from '../game/wire.js'
import * as sim from '../game/core.js'

test('overhead explains missing bodies while waiting and keeps the route result on recovery',()=>{
  assert.match(connectionText('waiting',false,false,true),/Units and items hidden/)
  assert.match(connectionText('waiting',true,false,true),/Unidades y objetos ocultos/)
  assert.match(connectionText('restored',false,true,true),/Route stopped/)
  assert.match(connectionText('waiting',false),/Controls on hold/)
})

test('queued deltas cannot clear a stalled view or extend its recovery deadline',()=>{
  const w=createConnectionWatch()
  assert(w.wait(10,'gap'))
  assert(w.retry(10))
  assert(!w.wait(90,'delta'))
  assert(!w.receive(150,false))
  assert(!w.retry(750))
  assert(w.retry(860))
  assert.equal(w.notice(900),'waiting')
  assert(!w.expired(5009))
  assert(w.expired(5010))
  assert(w.receive(5020,true))
  assert.equal(w.notice(5100),'restored')
  assert.equal(w.notice(7320),'')
  assert(!w.waiting)
})

test('a late uplink needs a fresh frame and host confirmation in either order',()=>{
  for(const baselineFirst of [true,false]){
    const w=createConnectionWatch()
    w.wait(20,'expired')
    if(baselineFirst)assert(!w.receive(500,true))
    w.current()
    assert(w.waiting)
    if(!baselineFirst)assert(!w.receive(520,false))
    assert(w.receive(570,!baselineFirst))
    assert(!w.waiting)
  }
})

test('a second gap invalidates even a repaired baseline and resets never leak a banner',()=>{
  const w=createConnectionWatch()
  w.wait(0,'gap')
  w.wait(90,'expired')
  w.receive(150,true)
  w.wait(180,'delta')
  w.current()
  assert(!w.receive(230,false))
  assert(w.receive(260,true))
  w.reset()
  assert.equal(w.notice(265),'')
  assert(!w.waiting)
})

test('a brief repair after tab return or first draw stays quiet',()=>{
  const w=createConnectionWatch()
  w.wait(100,'return')
  assert.equal(w.notice(140),'')
  assert(w.receive(180,true))
  assert.equal(w.notice(250),'')
  w.wait(300,'gap')
  assert(w.receive(335,true,true,true))
  assert.equal(w.notice(340),'restored')
  w.wait(400,'gap')
  assert(w.receive(900,true,false))
  assert.equal(w.notice(910),'')
})

test('an expiry queued behind the repair snapshot cannot erase the recovery notice',()=>{
  const w=createConnectionWatch()
  w.wait(0,'gap')
  assert.equal(w.notice(300),'waiting')
  assert(w.receive(1000,true))
  assert.equal(w.notice(1000),'restored')
  w.wait(1001,'expired')
  assert.equal(w.notice(1001),'waiting')
  assert(!w.receive(1050,true))
  w.current()
  assert.equal(w.notice(1099),'waiting')
  assert(w.receive(1100,false))
  assert.equal(w.notice(1101),'restored')
  assert.equal(w.notice(3300),'')
  w.wait(4000,'gap')
  assert(w.receive(4500,true))
  w.dismiss()
  w.wait(4501,'expired')
  assert.equal(w.notice(4502),'')
  w.current()
  assert(w.receive(4550,true))
  assert.equal(w.notice(4551),'')
})

test('a second repair keeps waiting visible past the previous notice deadline',()=>{
  const w=createConnectionWatch()
  w.wait(0,'gap')
  assert.equal(w.notice(159),'')
  assert.equal(w.notice(160),'waiting')
  assert(w.receive(200,true))
  assert.equal(w.notice(2499),'restored')
  assert(w.wait(2499,'delta'))
  assert.equal(w.notice(2499),'waiting')
  assert(!w.wait(2501,'expired'))
  assert.equal(w.notice(2502),'waiting')
  assert(!w.receive(2510,true))
  w.current()
  assert.equal(w.notice(2520),'waiting')
  assert(w.receive(2521,false,true,true))
  assert.equal(connectionText(w.notice(2521),false,true),'Route stopped · Choose a new route')
  assert.equal(connectionText(w.notice(2521),true,true),'Ruta cancelada · Elige otra ruta')
})

test('dismissal cannot hide a second wait or revive a dismissed confirmation',()=>{
  const w=createConnectionWatch()
  w.wait(0,'gap')
  assert(w.receive(800,true))
  w.wait(801,'delta')
  w.dismiss()
  assert.equal(w.notice(802),'waiting')
  assert(w.receive(850,true))
  assert.equal(w.notice(850),'')
  w.wait(860,'gap')
  assert.equal(w.notice(861),'')
  assert(w.receive(1200,true))
  w.wait(1201,'gap')
  assert.equal(w.notice(1201),'waiting')
  w.reset()
  w.wait(1202,'return')
  assert.equal(w.notice(1202),'')
})

test('both languages name actual clock state, owner location and a return after death',()=>{
  const owner={callsign:'Patch',team:0,hp:73.2}
  const state={mode:'private',phase:'live',time:30,paused:false}
  const context={route:true,returned:true}
  for(const es of [false,true]){
    const live=menuStatus(state,owner,context,es,'Mid')
    assert.match(live.status,es?/continúa/:/running/)
    assert.match(live.where,/Patch · Mid · 74/)
    assert.match(live.note,es?/Ruta cancelada/:/Route stopped/)
    const paused={...state,paused:true}
    assert.match(menuStatus(paused,owner,{},es,'Mid').status,es?/anfitrión/:/host/)
    assert(resumeBlocked(paused,false))
    assert(resumeBlocked({...paused,isHost:true},false))
    assert(!resumeBlocked({...paused,mode:'practice'},false))
    assert(resumeBlocked(state,true))
    assert.match(menuStatus(state,{...owner,hp:0,respawnAt:32.1},{},es,'Mid').where,/3 s$/)
    assert.equal(menuStatus({...state,phase:'ended'},owner,{},es),null)
    assert.match(connectionText('waiting',es),es?/espera/:/hold/)
    assert.match(connectionText('restored',es),es?/actualizada/:/updated/)
    assert.match(connectionText('restored',es,true),es?/cancelada/:/stopped/)
  }
})

test('a solo pause shows the pending request until the simulation confirms it',()=>{
  const owner={callsign:'Finch',team:0,hp:100}
  const game={mode:'range',phase:'live',time:3,paused:false}
  for (const es of [false,true]) {
    const label=(changes,info={})=>menuStatus({...game,...changes},owner,{pausing:true,...info},es,'Mid').status
    assert.equal(label({}),es?'Pausando…':'Pausing…')
    assert.equal(label({paused:true}),es?'Reloj en pausa':'Clock paused')
    assert.equal(label({mode:'private'}),es?'La partida continúa':'Match is running')
    assert.equal(label({},{waiting:true}),es?'Esperando datos de la partida':'Waiting for match updates')
    assert.equal(label({},{pausing:false}),es?'La partida continúa':'Match is running')
  }
})

test('recovery distinguishes memory-only seats and translates retry states',()=>{
  const memory=recoveryCopy(true,'A1B2C3',false,'unknown network message',500)
  assert.match(memory.seat,/Mantén.*A1B2C3/)
  assert.match(memory.message,/0,5 s/)
  assert(!memory.message.includes('unknown'))
  assert.match(recoveryCopy(false,'ABC',true,'Offline.',0).seat,/saved/)
  assert.match(recoveryCopy(true,'ABC',true).message,/Contactando/)
})

test('one notice moves from the hidden shortcut strip into the visible return card and back',()=>{
  const homes={}
  const notice={dataset:{},setAttribute(){},remove(){this.parentElement=null}}
  for(const id of ['death','return-trip'])homes[id]={hidden:true,append(node){node.parentElement=this}}
  const route=createReturnConnection({createElement:()=>notice,getElementById:id=>homes[id]})
  assert.equal(route('waiting',true),'waiting')
  homes.death.hidden=false
  assert.equal(route('waiting',true),'')
  assert.equal(notice.parentElement,homes.death)
  assert.equal(notice.textContent,'Sin datos recientes')
  homes['return-trip'].hidden=false
  assert.equal(route('restored',false),'')
  assert.equal(notice.parentElement,homes.death)
  assert.equal(notice.textContent,'Match updated')
  homes.death.hidden=true
  assert.equal(route('restored',true,true),'')
  assert.equal(notice.parentElement,homes['return-trip'])
  assert.match(notice.textContent,/Ruta cancelada/)
  assert.equal(route('',true),'')
  assert.equal(notice.parentElement,null)
})

test('host snapshot age uses its own clock, handles ring wrap and excludes both sides of a pause',()=>{
  const wire={serial:1}
  markPicture(wire,10)
  assert.equal(pictureStatus(wire,undefined,10000),'legacy')
  assert.equal(pictureStatus(wire,1,1259),'current')
  assert.equal(pictureStatus(wire,1,1260),'expired')
  assert.equal(pictureStatus(wire,2,10),'expired')
  wire.pauseFloor=1
  assert.equal(pictureStatus(wire,1,11),'paused')
  for(let i=2;i<=65;i++){wire.serial=i;markPicture(wire,11+i)}
  assert.equal(pictureStatus(wire,1,90),'expired')
  assert.equal(pictureStatus(wire,65,90),'current')
  assert.equal(pictureStatus({serial:0},65,90),'expired')
})

test('a late release neutralizes immediately, rejects backlog and admits a fresh gesture',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'siege-interrupt-'))
  const applied=[]
  let game,neutralAtExpiry
  const host=createSiegeServer({directory,sim:{...sim,
    createGame(opts){return game=sim.createGame(opts)},
    setInput(g,id,input){
      // Polling the current hold can miss a valid command if the test
      // process is descheduled across the real 300 ms renewal deadline.
      const accepted=sim.setInput(g,id,input)
      const {mx,mz}=g.inputs[id]
      applied.push([input.seq,accepted,mx,mz])
      return accepted
    }
  }})
  const {port}=await host.listen(0,'127.0.0.1')
  const sock=new WebSocket('ws://127.0.0.1:'+port+'/ws')
  t.after(async()=>{sock.terminate();await host.close();await rm(directory,{recursive:true,force:true})})
  const send=data=>sock.send(JSON.stringify(data))
  let frame,id,repair
  const notices=[]
  sock.on('message',bytes=>{
    const m=JSON.parse(bytes)
    if(m.type==='welcome')id=m.playerId
    if(m.type==='state'||m.type==='delta'){
      frame=m.type==='state'?m.state:applyStateDelta(frame,m.delta)
      send({type:'receipt',seq:frame.wireSeq})
    }
    if(m.repair!==undefined){assert.equal(m.type,'state');repair=m.repair}
    if(m.type==='inputExpired')neutralAtExpiry=game.inputs[id].mz
    if(m.type==='inputExpired'||m.type==='inputCurrent'||m.type==='armoryDecision')notices.push(m.type)
  })
  const wait=async check=>{
    const end=Date.now()+4500
    while(!check()){
      if(Date.now()>=end)assert.fail('waiting for '+check+' '+JSON.stringify({applied,notices,wire:frame?.wireSeq}))
      await sleep(10)
    }
  }
  await once(sock,'open')
  send({type:'join',protocol:PROTOCOL,build:BUILD,mode:'range',delta:true})
  await wait(()=>frame&&id)
  send({type:'resync',repair:39})
  await wait(()=>repair===39)
  const old=frame.wireSeq
  const command=(seq,seenWire,fields)=>send({type:'input',matchId:frame.matchId,seenWire,input:{seq,...fields}})
  const nextPicture=async()=>{
    const prior=frame.wireSeq
    await wait(()=>frame.wireSeq>prior)
    return frame.wireSeq
  }
  await sleep(1350)
  command(1,await nextPicture(),{mz:1})
  await wait(()=>applied.length>0)
  command(2,old,{})
  command(3,old,{mz:1,jump:true})
  command(4,old,{buy:'pistol'})
  await wait(()=>notices.includes('armoryDecision'))
  assert.equal(neutralAtExpiry,0)
  assert.equal(game.inputs[id].mz,0)
  assert.deepEqual(notices,['inputExpired','armoryDecision'])
  command(5,await nextPicture(),{mx:1})
  await wait(()=>applied.some(([seq])=>seq===5)&&notices.includes('inputCurrent'))
  const before=frame.wireSeq
  send({type:'pause',paused:true,matchId:frame.matchId})
  await wait(()=>frame.paused)
  const during=frame.wireSeq
  send({type:'pause',paused:false,matchId:frame.matchId})
  await wait(()=>!frame.paused)
  command(6,before,{mz:1})
  command(7,during,{jump:true})
  // The unpause notification can sit in the socket queue under load.
  // As with gestures 1 and 5, take a new picture for the fresh gesture.
  // Gestures 6 and 7 must still be refused, including while this one waits.
  command(8,await nextPicture(),{mx:-1})
  await wait(()=>applied.some(([seq])=>seq===8))
  assert.deepEqual(applied,[[1,true,0,1],[5,true,1,0],[8,true,-1,0]])
})

for(const mode of ['practice','private'])test(mode+' clock during an opted-in browser picture repair',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'siege-pace-'))
  let game,frame,id,seq=0,repair=0
  const host=createSiegeServer({directory,sim:{...sim,createGame(opts){
    game=sim.createGame(opts)
    // Start immediately on the normal live branch. No fake network or clock.
    game.time=0;game.phase='live'
    return game
  }}})
  const {port}=await host.listen(0,'127.0.0.1')
  const sock=new WebSocket('ws://127.0.0.1:'+port+'/ws')
  t.after(async()=>{sock.terminate();await host.close();await rm(directory,{recursive:true,force:true})})
  const send=m=>sock.send(JSON.stringify(m))
  const wait=async fn=>{
    const until=Date.now()+6000
    while(!fn()){assert.ok(Date.now()<until,'waiting for '+fn);await sleep(10)}
  }
  sock.on('message',bytes=>{
    const m=JSON.parse(bytes)
    if(m.type==='welcome')id=m.playerId
    if(m.type==='state'||m.type==='delta'){
      frame=m.type==='state'?m.state:applyStateDelta(frame,m.delta)
      send({type:'receipt',seq:frame.wireSeq})
      if(m.repair)repair=m.repair
    }
  })
  await once(sock,'open')
  send({type:'join',protocol:PROTOCOL,build:BUILD,mode,delta:true})
  await wait(()=>frame&&id)
  const command=(repairing,mz=0)=>send({type:'input',matchId:frame.matchId,seenWire:frame.wireSeq,repairing,input:{seq:++seq,mz}})
  // Renew like a real browser until one current input reaches a tick.
  // The host can expire a single packet while a loaded test runner is parked.
  const renew=async (mz,ready)=>{
    const until=Date.now()+12000
    while(!ready()){assert.ok(Date.now()<until,'renewal '+ready);command(false,mz);await sleep(90)}
  }
  await renew(1,()=>frame.ack>=1)
  command(true)
  send({type:'resync',repair:51})
  await wait(()=>repair===51)
  const tick=game.tick,wire=frame.wireSeq
  await wait(()=>frame.wireSeq>wire+3)
  if(mode==='practice'){
    assert.equal(game.tick,tick)
    assert.equal(game.inputs[id].mz,0)
  }else assert.ok(game.tick>tick)
  const prior=seq
  await renew(0,()=>game.tick>tick&&frame.ack>prior)
  if(mode==='practice'){
    await sleep(510)
    const held=game.tick
    await sleep(140)
    assert.equal(game.tick,held,'silence holds the solo clock after the input lease expires')
    await renew(0,()=>game.tick>held)
  }
})
