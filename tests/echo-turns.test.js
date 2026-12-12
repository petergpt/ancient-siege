import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createGame,setInput,snapshot} from '../game/core.js'
import {tickCombat} from '../game/combat.js'
import {seatPlayer} from '../server/protocol.js'
import {newTurns,sampleTurns,checkFootsteps,rememberEchoStep} from '../game/echo-turns.js'
import {createEchoTrail,echoPreview} from '../client/echo-trail.js'
import {signatureLine} from '../client/hero-signatures.js'
import {assaultMoments} from '../client/assault-moments.js'
import {playWindow} from '../client/replay-player.js'
import {delayedObserverView} from './observer-harness.js'

const sound={at:10,x:7,y:0,z:0}
const rival=()=>({id:'r',team:1,hp:100,x:0,y:0,z:0,yaw:0,deaths:0})
test('a prompt turn toward a fixed audible step counts once per rival per cast',()=>{
  const track=newTurns(),a=rival(),b={...rival(),id:'b'}
  sampleTurns(track,10,sound,[a,b])
  a.yaw=Math.PI/2
  assert.equal(sampleTurns(track,10.5,sound,[a,b]),a.id)
  b.yaw=-3*Math.PI/2
  assert.equal(sampleTurns(track,10.7,sound,[a,b]),b.id)
  a.yaw=0
  sampleTurns(track,11,{...sound,at:11},[a])
  a.yaw=Math.PI/2
  assert.equal(sampleTurns(track,11.5,sound,[a]),undefined)
  assert.deepEqual([...track.turned],['r','b'])
})
test('no credit for crossing the bearing, already facing it, range, late turns, interrupted sight or respawn',()=>{
  for(const mode of ['move','facing','far','late','lost','new life','old sound']){
    const track=newTurns(),p=rival()
    if(mode==='far')p.x=-12
    if(mode==='facing')p.yaw=Math.PI/2
    sampleTurns(track,mode==='old sound'?10.3:10,sound,[p])
    if(mode==='lost')sampleTurns(track,10.31,sound,[])
    if(mode==='new life')p.deaths++
    if(mode==='move'){p.x=7;p.z=6}else p.yaw=Math.PI/2
    sampleTurns(track,mode==='late'?10.81:10.4,sound,[p])
    assert.equal(track.turned.size,0,mode)
  }
})

function fixture(){
  const g=createGame({mode:'private',variant:'ancient-assault',seed:70})
  const p=g.players.find(q=>q.role==='trickster'),r=g.players[5]
  const seat=(connected,extra={})=>seatPlayer(g,{playerId:p.id,ack:0,...extra},connected)
  seat(true)
  Object.assign(g,{phase:'live',time:10,tick:640})
  const tick=(dt=1/64)=>{g.time+=dt;g.tick+=Math.round(64*dt);tickCombat(g,1/64,false)}
  assert(setInput(g,p.id,{seq:1,tool:true,yaw:p.yaw}))
  tick()
  const e=g.effects.find(f=>f.kind==='echo')
  assert(e)
  Object.assign(r,{x:e.x-7,y:e.y,z:e.z,yaw:0})
  r.input={yaw:0}
  const state=()=>({...snapshot(g,p.id),variant:'ancient-assault'})
  const own=(s=state())=>s.players.find(q=>q.id===p.id)
  return {g,p,r,e,seat,tick,state,own}
}
test('live wire carries only own emitted points. Even a hidden turn can be reviewed once the match ends',()=>{
  const {g,p,r,e,tick,state,own}=fixture()
  assert.match(signatureLine(state(),own(),false).text,/First step/)
  assert.match(signatureLine(state(),own(),true).text,/Primer paso/)
  Object.assign(p,{x:130,z:130})
  tick(1)
  assert.equal(state().players.find(q=>q.id===r.id).yaw,undefined)
  r.input.yaw=Math.PI/2
  tick(.2)
  assert.equal(p._support.totals.echoTurns,1)
  const first=own()
  assert.equal(first.support.echo.count,1)
  assert.equal(first.support.echo.steps.length,1)
  assert.equal(first.support.totals,undefined)
  assert(!JSON.stringify(first.support).includes(r.id))
  assert.equal(first.matchXp.moments,undefined)
  assert.equal(snapshot(g,r.id).players.find(q=>q.id===p.id).support,undefined)
  assert.equal(delayedObserverView(g).players.find(q=>q.id===p.id).support,undefined)
  for(let i=0;i<7;i++)tick(.43)
  assert.equal(first.support.echo.steps.length,1)
  assert.equal(own().support.echo.steps.length,0)
  assert.match(signatureLine(state(),own(),false).text,/No turns seen/)
  assert.match(signatureLine(state(),own(),true,{echoTurns:1}).text,/giró/)
  assert(!g.effects.includes(e))
  g.end({winner:0,reason:'Ancient destroyed'})
  assert.deepEqual(own().support.totals,{echoCasts:1,echoTurns:1})
  for(const es of [false,true]){
    const play=assaultMoments(state(),own(),es).rows.find(row=>row.follow)
    assert.equal(play.follow,r.id)
    assert.equal(play.degrees,90)
    assert(Math.abs(play.at-play.stepAt-.2)<1e-6)
    assert.match(play.text,es?/gira hacia tus pasos/:/turn toward your steps/)
    const manifest={matchId:'a',finalTick:g.tick,step:1/64,roster:g.players}
    const moment={...play,owner:p.id,matchId:'a'}
    assert(playWindow(manifest,moment))
    assert.equal(playWindow(manifest,{...moment,follow:'unknown'}),null)
  }
})
test('breaking the emitter on the first beat cancels the sound and leaves explicit feedback',()=>{
  const {g,e,tick,state,own}=fixture()
  e.ends=g.time+1
  tick(1)
  assert.equal(g.events.some(e=>e.type==='step'&&!e.actor),false)
  assert.match(signatureLine(state(),own(),false).text,/cut before/)
  assert.match(signatureLine(state(),own(),true).text,/cortado/)
  tick(9)
  assert.equal(own().support,undefined)
})
test('replacement controller inherits neither trail nor post-match turn',()=>{
  const {g,r,tick,seat,own}=fixture()
  tick(1)
  seat(false,{vacated:true})
  seat(true)
  r.input.yaw=Math.PI/2
  tick(.2)
  assert.equal(own().support,undefined)
  g.end({winner:1})
  assert.equal(own().support,undefined)
  assert.deepEqual(own().matchXp.moments,[])
})
test('only witnessed rivals contribute live. Visible prints are depth tested, expire and respect preferences',()=>{
  for(const condition of ['clear','sight','stale','flash','epoch','menu']){
    const scene=new T.Scene(),trail=createEchoTrail(scene),camera=new T.PerspectiveCamera(72,1,.05,300)
    camera.position.set(0,2,12);camera.updateMatrixWorld()
    const me={id:'cue',team:0,hp:100,support:{echo:{id:'fx',until:12,count:1,steps:[sound]}}}
    const state={matchId:'a',observerId:me.id,time:10,phase:'live'}
    const scope={ownerId:me.id,povId:me.id,receivedAt:1000,epoch:0}
    const p=rival(),opts={me,state,scope,now:1000,players:[p],seen:()=>true,clear:()=>true,camera,height:720,show:true}
    trail.draw(opts)
    assert.equal(scene.children.filter(m=>m.visible&&m.material.depthTest).length,1)
    if(condition==='sight')opts.seen=()=>false
    if(condition==='stale')scope.receivedAt=500
    if(condition==='flash')me.flashUntil=12
    if(condition==='epoch')scope.epoch++
    if(condition==='menu')opts.scope=null
    state.time+=.1;opts.now+=100;trail.hide();trail.draw(opts)
    p.yaw=Math.PI/2
    opts.seen=()=>true;opts.scope=scope;scope.receivedAt=1200;me.flashUntil=0
    state.time+=.1;opts.now+=100;trail.hide();trail.draw(opts)
    assert.equal(trail.count(state,me),Number(condition==='clear'),condition)
    for(const flags of [{clear:()=>false},{show:false},{now:1700}]){
      trail.hide();trail.draw({...opts,...flags})
      assert.equal(scene.children.some(m=>m.visible),false)
    }
    assert.equal(trail.count({...state,matchId:'b'},me),0)
    trail.dispose()
    assert.equal(scene.children.length,0)
  }
})
test('bots glance at a nearby side sound on either kind of step, with no repeated lock or remote tracking',()=>{
  for(const actor of [undefined,'enemy','friend']){
    const p=rival(),m={},g={time:10,players:[{id:'friend',team:p.team},{id:'enemy',team:0}],events:[]}
    for(const change of [{x:19},{t:9},{x:0,z:-7}]){
      g.events=[{type:'step',t:10,actor,...sound,...change}]
      checkFootsteps(g,p,m)
      assert.equal(m.glance,undefined)
    }
    g.events=[{type:'step',t:10,actor,...sound}]
    checkFootsteps(g,p,m)
    if(actor==='friend'){assert.equal(m.glance,undefined);continue}
    assert.equal(m.glance.x,10)
    g.time+=.3;g.events[0].x=-7;g.events[0].t=g.time
    checkFootsteps(g,p,m)
    assert.equal(m.glance.x,10)
    assert(m.glance.until<11)
  }
})

test('a bot recognizes its own step without labeling the public sound',()=>{
  const p=rival(),m={},event={type:'step',t:10,...sound}
  rememberEchoStep(event,p.id)
  checkFootsteps({time:10,events:[event]},p,m)
  assert.equal(m.glance,undefined)
  assert.deepEqual(event,{type:'step',t:10,...sound})
})

test('still Echo preview matches actual placements in both factions, including terrain, stance and pitch',()=>{
  for(const team of [0,1])for(const pitch of [-1,-.3,0,.3])for(const crouch of [false,true]){
    const g=createGame({mode:'private',variant:'ancient-assault',seed:70})
    Object.assign(g,{phase:'live',time:10,tick:640})
    const p=g.players.find(q=>q.role==='trickster'&&q.team===team)
    seatPlayer(g,{playerId:p.id,ack:0},true)
    const yaw=p.yaw
    assert(setInput(g,p.id,{seq:1,yaw,pitch,crouch}))
    tickCombat(g,1/64,false)
    const [landing]=echoPreview(g,p,p)
    assert(setInput(g,p.id,{seq:2,yaw,pitch,crouch,tool:true}))
    g.time+=1/64
    tickCombat(g,1/64,false)
    const e=g.effects.find(f=>f.kind==='echo')
    assert.deepEqual(landing,{x:e.x,y:e.y,z:e.z})
    assert.equal(echoPreview(g,p,p),null)
  }
})
test('preview respects talent length, local visibility and hints, and cannot change overhead picking depth',()=>{
  const {g,p}=fixture()
  Object.assign(p,{toolReadyAt:0,speed:0,vx:0,vz:0})
  const me={...p,matchXp:{talent:'II'}},state={...g,observerId:me.id}
  const points=echoPreview(state,me,me)
  assert.equal(points.length,3)
  assert(Math.abs(Math.hypot(points[2].x-points[0].x,points[2].z-points[0].z)-8)<1e-6)
  for(const flags of [{speed:1},{scoped:true},{matchXp:{reinforcement:{armed:true}}}])
    assert.equal(echoPreview(state,{...me,...flags},me),null)
  const camera=new T.PerspectiveCamera(72,1,.05,300),scene=new T.Scene(),trail=createEchoTrail(scene)
  camera.position.set(me.x,me.y+1.62,me.z)
  camera.lookAt(points[0].x,points[0].y,points[0].z)
  camera.updateMatrixWorld()
  const scope={ownerId:me.id,povId:me.id,receivedAt:1000}
  const opts={state,me,pose:me,scope,now:1000,clear:()=>true,camera,height:720,show:true}
  trail.draw(opts)
  assert(trail.previewing())
  assert.equal(scene.children.filter(m=>m.visible&&!m.material.depthWrite&&m.material.depthTest).length,3)
  for(const flags of [{clear:()=>false},{scope:null},{now:1500},{show:false},{me:{...me,flashUntil:99}}]){
    trail.hide();trail.draw({...opts,...flags})
    assert(!trail.previewing())
  }
  trail.dispose()
})

test('the opening teaches how to reveal the preview, then yields the ability line',()=>{
  const p={id:'cue',hp:100,role:'trickster',toolReadyAt:0,speed:4}
  const s={phase:'live',observerId:p.id,variant:'ancient-assault',time:4}
  const line=(es,view)=>signatureLine(s,p,es,view)?.text
  assert.match(line(false,{echoHelp:true}),/Stop to preview/)
  assert.match(line(true,{echoHelp:true}),/Detente/)
  assert.equal(line(false,{}),undefined)
  s.time=22
  assert.equal(line(false,{echoHelp:true}),undefined)
  p.speed=0
  assert.match(line(false,{echoPreview:true}),/◇ Start/)
  p.toolReadyAt=30
  assert.equal(line(true,{echoPreview:true}),undefined)
})
