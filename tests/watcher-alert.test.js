import test from 'node:test'
import assert from 'node:assert/strict'
import {createWatcherAlerts} from '../client/watcher-alert.js'
import {drawWatcherMarks} from '../client/watcher-guidance.js'
import {createAudio} from '../client/audio.js'
import {createGame,snapshot} from '../game/core.js'
import {tickField} from '../game/field.js'

const north={kind:'site',type:'watcher',id:'n',name:'North Watcher 4',x:-30,z:-60,owner:0,activeUntil:75}
const south={...north,id:'s',name:'South Watcher',x:75}
const state=(time=10)=>({matchId:'one',time,field:[north,south]})
const scan=(t=10,site='n')=>({type:'watcher_signal',team:0,site,t,ends:t+2})
const expected={en:'North Watcher 4 · Enemy movement',es:'Vigía norte 4 · Movimiento enemigo'}

test('one named announcement per contact, independently at each site and in each match',()=>{
  const say=createWatcherAlerts()
  assert.deepEqual(say(state(),0,scan()),expected)
  for(const t of [10,13,16,22,25])assert.equal(say(state(t),0,scan(t)),null)
  assert.equal(say(state(25),0,scan(25,'s')).es,'Vigía sur · Movimiento enemigo')
  assert.deepEqual(say(state(34),0,scan(34)),expected)
  assert.deepEqual(say({...state(34),matchId:'two'},0,scan(34)),expected)
  assert.deepEqual(say({...state(11),matchId:'two'},0,scan(11)),expected)
})

test('expired, future, dark, missing and foreign contacts stay silent without consuming a fresh warning',()=>{
  const say=createWatcherAlerts()
  for(const e of [scan(8),scan(12),scan(10,'other'),{...scan(),team:1},{...scan(),type:'ping'}]){
    assert.equal(say(state(),0,e),null)
  }
  for(const extra of [{darkUntil:12},{owner:1},{activeUntil:10},{type:'shop'}]){
    assert.equal(say({...state(),field:[{...north,...extra}]},0,scan()),null)
  }
  assert.deepEqual(say(state(),0,scan()),expected)
})

test('the full map names a live pulse at the public site, never at an enemy pose',()=>{
  const labels=[]
  const c=new Proxy({fillText(...args){labels.push(args)}},{get:(target,key)=>target[key]??(()=>{})})
  const s={...state(),events:[{...scan(),x:900,z:900}]}
  for(const [large,team,t] of [[false,0,10],[true,1,10],[true,0,12]])drawWatcherMarks(c,v=>v,large,{...s,time:t},{team},'es')
  assert.deepEqual(labels,[])
  drawWatcherMarks(c,v=>v,true,s,{team:0},'es')
  assert.deepEqual(labels,[['Vigía norte 4',north.x+17,north.z+4]])
})

test('a real two-second claim produces private map pulses and one bilingual caption per contact',t=>{
  const old=globalThis.window
  globalThis.window=new EventTarget()
  t.after(()=>{if(old)globalThis.window=old;else delete globalThis.window})
  const captions=[]
  window.addEventListener('siege:caption',e=>captions.push(e.detail))
  const audio=createAudio()
  audio.set({muted:true,captions:true})
  const g=createGame({mode:'private',variant:'ancient-assault',seed:2301})
  const me=g.players[0],ally=g.players[1],enemy=g.players[5],w=g.field.find(s=>s.id==='site-watcher-4-top')
  Object.assign(g,{time:12,phase:'live'})
  const at={x:w.x,y:w.y,z:w.z}
  Object.assign(me,at,{input:{interact:true}})
  Object.assign(enemy,at)
  const advance=ticks=>{while(ticks--){g.time+=1/64;g.tick++;tickField(g,1/64)}}
  advance(129)
  assert.equal(w.owner,me.team)
  const say=createWatcherAlerts()
  const onScan=first=>{
    const view=snapshot(g,ally.id),rival=snapshot(g,enemy.id)
    const e=view.events.findLast(e=>e.type==='watcher_signal')
    assert.equal(e.t,g.time)
    assert.equal(e.site,w.id)
    assert.equal(e.target,undefined)
    assert.ok(!rival.events.some(e=>e.type==='watcher_signal'))
    assert.deepEqual(say(view,ally.team,e),first?expected:null)
    audio.update(ally,0,g.time,true,[],view.field,[],ally.id,'one',ally.id,1)
    audio.event(e,ally,()=>null,'one',ally.id)
  }
  advance(3*64);onScan(true)
  advance(3*64);onScan(false)
  assert.equal(captions.length,1)
  assert.equal(captions[0].text,expected.en)
  assert.equal(captions[0].spanishText,expected.es)
  Object.assign(enemy,{x:100,z:100})
  advance(6*64)
  Object.assign(enemy,at)
  advance(3*64);onScan(true)
  assert.equal(captions.length,2)
})
