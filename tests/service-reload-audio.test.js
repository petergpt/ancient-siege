import test from 'node:test'
import assert from 'node:assert/strict'
import {createRifleReloadTracker} from '../client/rifle-reload-audio.js'

const onset=3172
const start=24.5625
const end=start+2.4
const finish=3326
const time=tick=>start+(tick-onset)/64
function packet(tick, fields={}, ownerFields={}) {
  const reload=tick>=onset && tick<finish
  const primary={id:'rifle',mag:tick>=finish?24:21,reserve:tick>=finish?93:96}
  const owner={id:'p0',team:0,hp:100,deaths:0,connected:true,weapon:'rifle',slot:'primary',
    primary,reloadUntil:reload?end:0,drawUntil:0,nextFire:0,lastFired:22.6,channel:null,...ownerFields}
  return {matchId:'room-one',observerId:'p0',phase:'live',tick,time:time(tick),paused:false,
    players:[owner,{id:'p5',team:1,hp:100,deaths:0}],...fields}
}
function run(tracker, from, through, alter=state=>state, seat='p0') {
  const played=[]
  for(let tick=from;tick<=through;tick++) {
    const state=alter(packet(tick)), stage=tracker(state,seat)
    if(stage)played.push([tick,stage])
  }
  return played
}

test('a continuously observed service reload marks withdrawal, seating and confirmed refill once',()=>{
  const track=createRifleReloadTracker()
  const played=[]
  for(let tick=onset-3;tick<=finish+4;tick++){
    const state=packet(tick)
    const stage=track(state,'p0')
    if(stage)played.push([tick,stage])
    for(let frame=0;frame<3;frame++)assert.equal(track(state,'p0'),null)
  }
  assert.deepEqual(played,[[3207,'withdraw'],[3291,'seat'],[3326,'ready']])
})

test('joining, resuming and crossing a long simulation gap suppress the whole already-started action',()=>{
  for(const first of [onset,onset+10,onset+70,finish-1]){
    const track=createRifleReloadTracker()
    assert.deepEqual(run(track,first,finish+2),[])
  }
  const track=createRifleReloadTracker()
  run(track,onset-2,onset+4)
  track(null,'p0')
  assert.deepEqual(run(track,onset+6,finish+2),[])
  const slow=createRifleReloadTracker()
  run(slow,onset-2,onset+2)
  assert.deepEqual(run(slow,onset+40,finish+2),[])
})

test('foreign seat, followed ally, death, pause and menu reset cannot contribute late stages',()=>{
  const transforms=[
    s=>({...s,observerId:'p5'}),
    s=>({...s,paused:true}),
    s=>({...s,phase:'ended',result:{winner:0}}),
    s=>({...s,players:[{...s.players[0],hp:0,deaths:1},s.players[1]]}),
    s=>({...s,players:[{...s.players[0],connected:false},s.players[1]]}),
    s=>({...s,matchId:'new-match'})
  ]
  for(const skipped of transforms){
    const track=createRifleReloadTracker()
    assert.deepEqual(run(track,onset-1,onset+40).map(([,stage])=>stage),['withdraw'])
    assert.equal(track(skipped(packet(onset+41)),'p0'),null)
    assert.deepEqual(run(track,onset+42,finish+2),[])
  }
  for(const seat of ['p5','',null]){
    const track=createRifleReloadTracker()
    assert.deepEqual(run(track,onset-1,finish+2,s=>s,seat),[])
  }
})

test('canceling, changing slot or rifle, and non-service guns never imply an owner refill',()=>{
  for(const change of [
    {reloadUntil:0},
    {slot:'knife',weapon:'knife',reloadUntil:0},
    {slot:'sidearm',weapon:'pistol',reloadUntil:0},
    {weapon:'smg',primary:{id:'smg',mag:20,reserve:90},reloadUntil:0}
  ]){
    const track=createRifleReloadTracker()
    run(track,onset-1,onset+40)
    assert.equal(track(packet(onset+41,{},change),'p0'),null)
    assert.deepEqual(run(track,onset+42,finish+2),[])
  }
  for(const gun of ['pistol','heavy','smg','carbine','scatter','marksman','support']){
    const track=createRifleReloadTracker()
    assert.deepEqual(run(track,onset-1,finish+2,s=>{
      const p=s.players[0];p.weapon=gun;p.primary.id=gun;return s
    }),[])
  }
})

test('ready waits for a positive authorized transfer, a cleared deadline and an available weapon',()=>{
  const negatives=[
    {primary:{id:'rifle',mag:21,reserve:96}},
    {primary:{id:'rifle',mag:24,reserve:96}},
    {primary:{id:'rifle',mag:21,reserve:93}},
    {drawUntil:time(finish)+.35},
    {lastFired:time(finish)}
  ]
  for(const changed of negatives){
    const track=createRifleReloadTracker()
    assert.deepEqual(run(track,onset-1,finish-1).map(([,stage])=>stage),['withdraw','seat'])
    assert.equal(track(packet(finish,{},changed),'p0'),null)
    assert.equal(track(packet(finish+1,{},changed),'p0'),null)
  }
})

test('old connected-life packets never replay an entire reload, but a later real reload is audible',()=>{
  const track=createRifleReloadTracker()
  const original=run(track,onset-1,finish+4)
  assert.deepEqual(original.map(([,stage])=>stage),['withdraw','seat','ready'])
  assert.deepEqual(run(track,onset-1,finish+4),[])
  // A previous live life can also be present in a correction after reinforcement.
  assert.equal(track(null,'p0'),null)
  assert.equal(track(packet(finish+6,{},{deaths:1}),'p0'),null)
  assert.deepEqual(run(track,onset-1,finish+4),[])
  const shift=180
  const later=run(track,onset-1,finish+2,state=>{
    state.tick+=shift
    state.time+=shift/64
    const p=state.players[0]
    p.deaths=1
    if(p.reloadUntil>0)p.reloadUntil+=shift/64
    p.lastFired=time(finish+10)
    return state
  })
  assert.deepEqual(later.map(([,stage])=>stage),['withdraw','seat','ready'])
})

test('a partial refill from a short reserve is ready, but another channel or an inconsistent inventory is silent',()=>{
  const track=createRifleReloadTracker()
  const partial=run(track,onset-1,finish+2,state=>{
    state.players[0].primary=state.tick>=finish?{id:'rifle',mag:2,reserve:0}:{id:'rifle',mag:0,reserve:2}
    return state
  })
  assert.deepEqual(partial.map(([,stage])=>stage),['withdraw','seat','ready'])
  for(const field of ['toolChannel','fieldChannel','siegeChannel']){
    const interrupted=createRifleReloadTracker()
    run(interrupted,onset-1,finish-1)
    assert.equal(interrupted(packet(finish,{},{[field]:{action:'other'}}),'p0'),null)
    assert.equal(interrupted(packet(finish+1),'p0'),null)
  }
  const wrong=createRifleReloadTracker()
  run(wrong,onset-1,finish-1)
  assert.equal(wrong(packet(finish,{},{primary:{id:'rifle',mag:24,reserve:90}}),'p0'),null)
})
