import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,stepGame,snapshot,setInput} from '../game/core.js'
import {heightAt} from '../game/map.js'
import {tickCombat} from '../game/combat.js'
import {readInput,seatPlayer} from '../server/protocol.js'
import {delayedObserverView} from './observer-harness.js'

const move=(p,x,z)=>Object.assign(p,{x,z,y:heightAt(x,z),yaw:0,pitch:0,vx:0,vz:0,protectionUntil:-1})
const own=(g,p)=>snapshot(g,p.id).players.find(t=>t.id===p.id)
const cue=(g,p)=>own(g,p).support?.care
function scene(bot=false,variant='ancient-assault'){
 const g=createGame({mode:'practice',variant,seed:70})
 Object.assign(g,{phase:'live',time:10,tick:640})
 const p=g.players.find(q=>q.role==='medic'),[t,b]=g.players.filter(q=>q.team===p.team&&q!==p)
 const seat=(q,connected=true,patch={})=>seatPlayer(g,{playerId:q.id,ack:q.input.seq,...patch},connected)
 seat(p);if(!bot)seat(t)
 move(p,-43,38);move(t,-38,32);t.hp=60
 for(const q of g.players)q._nextRegen=Infinity
 const press=(q,value={care:cue(g,q)?.action})=>{
   const data=readInput({seq:q.input.seq+1,yaw:q.yaw,...value},variant)
   assert(data&&setInput(g,q.id,data))
 }
 const tick=()=>{g.tick++;g.time+=1/64;tickCombat(g,1/64,false)}
 const send=(q,value)=>{press(q,value);tick()}
 return {g,p,t,b,seat,press,tick,send}
}

test('a human accepts without changing direction, can leave, and never grants control or a free cast',()=>{
 const {g,p,t,send}=scene()
 assert.equal(cue(g,p).kind,'offer')
 send(p)
 assert.equal(cue(g,t).kind,'pending')
 const reply=cue(g,t).action,before=t.z
 send(t,{care:reply,mz:1})
 assert.equal(cue(g,p).kind,'waiting')
 assert.equal(t.input.mz,1)
 assert.ok(t.z<before)
 assert.equal(p.toolChannel,null)
 assert.equal(t.hp,60)
 send(t,{care:reply})
 assert.equal(cue(g,t).kind,'waiting')
 send(t)
 assert.equal(cue(g,p).kind,'gone')
 assert.equal(cue(g,t).action,undefined)
})

test('the invited ally wins only an eligible tie and receives the normal dressing and heal XP',()=>{
 const {g,p,t,b,send,tick}=scene()
 send(p);send(t)
 move(t,-2,-4);move(p,-2,-2);move(b,-2.3,-3.5);b.hp=45
 assert.equal(own(g,p).support.choice.target,t.id)
 move(t,-2,-6)
 assert.equal(own(g,p).support.choice.target,b.id)
 move(t,-2,-4)
 send(p,{tool:true})
 assert.equal(p.toolChannel.target,t.id)
 assert.equal(cue(g,t).kind,'treating')
 for(let i=0;i<135;i++)tick()
 assert.equal(t.hp,90);assert.equal(b.hp,45)
 assert.equal(own(g,p).support.dressing.amount,30)
 assert.equal(own(g,p).matchXp.xp,15)
 assert.equal(cue(g,t),undefined)
 assert.equal(cue(g,p),undefined)
 assert(p.toolReadyAt>g.time)
})

test('an offer and a response are bound to current seats, lives, range and the displayed patient',()=>{
 for(const change of ['life','peerLife','replace','peerReplace','full','range','other','blind','pause']){
  const {g,p,t,b,seat,send}=scene()
  const care=cue(g,p).action
  if(change==='life')p.deaths++
  if(change==='peerLife')t.deaths++
  if(change==='replace'){seat(p,false);seat(p)}
  if(change==='peerReplace'){seat(t,false);seat(t)}
  if(change==='full')t.hp=100
  if(change==='range')move(t,-43,-5)
  if(change==='other'){move(b,-43,36);b.hp=55}
  if(change==='blind')p.flashUntil=g.time+1
  if(change==='pause')g.paused=true
  send(p,{care})
  assert.equal(p._care,undefined,change)
 }
 const {g,p,t,send,seat}=scene()
 send(p);const care=cue(g,t).action
 seat(t,false);seat(t);send(t,{care})
 assert.equal(cue(g,p),undefined)
})

test('the eight second invitation expires, rate limits repeated requests and rejects old replies',()=>{
 const {g,p,t,send,tick}=scene()
 send(p);const care=cue(g,t).action
 g.time+=8;tick()
 assert.equal(cue(g,p).kind,'gone')
 g.time+=3;tick()
 assert.equal(cue(g,p),undefined)
 g.time+=2;tick()
 send(p);send(t,{care})
 assert.equal(cue(g,p).kind,'pending')
})

test('only the two owners receive their private prompt, including on the delayed view boundary',()=>{
 const {g,p,t,b,send}=scene()
 send(p)
 for(const viewer of [p,t,b,g.players[5]]){
  const state=snapshot(g,viewer.id)
  for(const q of state.players)assert.equal(!!q.support?.care,q.id===viewer.id&&(viewer===p||viewer===t))
  assert.ok(!JSON.stringify(state.events).includes('ask.'))
 }
 assert.ok(!JSON.stringify(delayedObserverView(g)).includes('care"'))
})

test('the input is typed, bounded, Assault-only and ignored outside the live phase',()=>{
 for(const care of ['yes.p2.-1','ask','ask.'+'0'.repeat(120),{},null,true])assert.equal(readInput({seq:5,care},'ancient-assault'),null)
 assert.equal(readInput({seq:5,care:'yes.p2.10'},'regular').care,undefined)
 const {g,p}=scene(false,'tower-race')
 assert.equal(cue(g,p),undefined)
 const a=scene()
 a.g.phase='assembly'
 assert.equal(cue(a.g,a.p),undefined)
})

test('a moving safe bot agrees, waits, releases on a new injury and resumes its route',()=>{
 const {g,p,t,press}=scene(true)
 for(let i=0;i<10;i++)stepGame(g)
 assert(Math.hypot(t.input.mx,t.input.mz)>0)
 press(p)
 for(let i=0;i<32;i++)stepGame(g)
 assert.equal(cue(g,p).kind,'waiting')
 assert.equal(Math.hypot(t.input.mx,t.input.mz),0)
 const z=t.z,x=t.x
 for(let i=0;i<32;i++)stepGame(g)
 assert(Math.hypot(t.x-x,t.z-z)<.1)
 t.lastDamaged=g.time
 stepGame(g)
 assert.equal(cue(g,p).kind,'busy')
 for(let i=0;i<64;i++)stepGame(g)
 assert(Math.hypot(t.x-x,t.z-z)>1)
})

test('a bot under pressure refuses immediately and never locks movement',()=>{
 const {g,p,t,press}=scene(true)
 press(p)
 t.lastDamaged=g.time
 stepGame(g);stepGame(g)
 assert.equal(cue(g,p).kind,'busy')
 assert(!p._care)
})
