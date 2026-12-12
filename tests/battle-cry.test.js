import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot,snapshotFrame,stepGame} from '../game/core.js'
import {tickCombat} from '../game/combat.js'
import {tickSiege} from '../game/siege.js'
import {launchBolt} from '../game/bolt-flight.js'
import {castCry,cryTargets,cryRules as rules,guardImpact} from '../game/battle-cry.js'
import {movementPace} from '../game/fountain-run.js'
import {canStand,heightAt} from '../game/map.js'
import {createOwnerWalk} from '../client/owner-walk.js'
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js'
import {readInput,seatPlayer} from '../server/protocol.js'
import {delayedObserverView} from './observer-harness.js'

const dt=1/64
const point=(x,z)=>({x,z,y:heightAt(x,z)})
const by=(rows,id)=>rows.find(t=>t.id===id)
function scene(team=0){
  const g=createGame({mode:'private',variant:'ancient-assault',seed:4422})
  Object.assign(g,{phase:'live',time:10,tick:640})
  for(const p of g.players)p.bot=false
  tickSiege(g,0)
  g.nextWave=Infinity
  const p=g.players[team*5],ally=g.players[team*5+1],enemy=g.players[(1-team)*5]
  Object.assign(p,point(0,0),{yaw:0,protectionUntil:-1})
  const c=g.creeps.find(c=>c.team===team&&c.lane==='mid'&&c.type==='melee')
  const rival=g.creeps.find(c=>c.team!==team&&c.lane==='mid'&&c.type==='ranged')
  const tower=g.structures.find(b=>b.team!==team&&b.lane==='mid'&&b.tier===1)
  const send=(input,actor=p)=>setInput(g,actor.id,{seq:actor.input.seq+1,...input})
  const own=()=>by(snapshot(g,p.id).players,p.id)
  return {g,p,c,ally,enemy,rival,tower,send,own}
}
function siege(g,ticks){
  for(let i=0;i<ticks;i++){
    g.time+=dt;g.tick++
    tickSiege(g,dt)
  }
}
function land(g,source,target,n=8){
  launchBolt(g,source,target,n)
  g.time=g.siegeBolts.at(-1).end
  g.tick++
  tickSiege(g,0)
}

test('either cry is available solo at level one, consumes one edge and shares exactly 18 seconds',()=>{
  const {g,p,send,own}=scene()
  assert.equal(own().matchXp.level,1)
  assert.equal(own().cryCount,0)
  assert.equal(own().cryReadyAt,0)
  assert.equal(send({cry:'rush'}),true)
  tickCombat(g,dt,false)
  assert.deepEqual(own().lastCry,{kind:'rush',at:10,count:0,blocked:0})
  assert.equal(own().cryReadyAt,28)
  assert.equal(own().cryCount,undefined)
  assert.equal(own().rushUntil,12)
  assert.equal(own().matchXp.xp,0)
  g.time=28-dt
  assert(send({cry:'guard'}))
  tickCombat(g,dt,false)
  assert.equal(own().guardUntil,undefined)
  g.time=28
  tickCombat(g,dt,false)
  assert.equal(own().guardUntil,undefined,'holding a stale pulse through recharge never casts')
  assert(send({cry:'guard',tool:true}))
  tickCombat(g,dt,false)
  assert.equal(own().guardUntil,31)
  assert(p.toolReadyAt>28)
  assert.equal(g.events.filter(e=>e.type==='battle_cry').length,2)
})

test('only live, connected Assault seats can call and malformed input never mutates a command',()=>{
  for(const options of [{mode:'range'},{mode:'tour'},{variant:'tower-race'},{variant:'loadout'}]){
    const {g,p,send,own}=scene()
    Object.assign(g.options,options)
    assert(send({cry:'guard'}))
    assert.equal(p.input.cry,undefined)
    assert.equal(castCry(g,p,'rush'),false)
    assert.equal(own().cryReadyAt,undefined)
  }
  const {g,p,send}=scene()
  for(const cry of [true,null,{},'guard ','GUARD','base']){
    const old=p.input
    assert.equal(send({cry}),false)
    assert.equal(p.input,old)
    assert.equal(readInput({seq:1,cry},g.options.variant),null)
  }
  for(const [obj,key,bad] of [[g,'phase','assembly'],[g,'paused',true],[g,'result',{}],[p,'hp',0],[p,'connected',false]]){
    const old=obj[key]
    obj[key]=bad
    assert.equal(castCry(g,p,'guard'),false)
    if(key!=='result'){
      assert(send({cry:'guard'}))
      assert.equal(p.input.cry,undefined)
    }
    obj[key]=old
    tickCombat(g,dt,false)
    assert.equal(p.lastCry,undefined)
  }
})

test('the preview and cast share exact radius, solid cover, smoke, team, life and both-cry lock rules',()=>{
  const {g,p,c,ally,rival,own}=scene()
  Object.assign(p,point(-46,-82),{yaw:-Math.PI/2})
  Object.assign(ally,point(-46,-82))
  Object.assign(c,point(-36,-82))
  const behindCover={...c,id:'covered',...point(-56,-82)}
  const distant={...c,id:'far',...point(-35.99,-82)}
  const dead={...c,id:'dead',hp:0}
  Object.assign(rival,point(-44,-82))
  g.creeps=[c,behindCover,distant,dead,rival]
  assert.deepEqual(cryTargets(g,p),[c])
  g.effects.push({id:'cloud',kind:'smoke',burst:true,radius:3,ends:12,...point(-41,-82),y:c.y+1})
  assert.equal(own().cryCount,0)
  g.effects.pop()
  assert.equal(own().cryCount,1)
  assert(castCry(g,p,'guard'))
  assert.equal(ally.guardUntil,undefined)
  assert.equal(c.guardUntil,13)
  assert.equal(c.cryLockUntil,18)
  assert.deepEqual(g.events.at(-1).targets,[c.id])
  assert(castCry(g,ally,'rush'))
  assert.equal(ally.lastCry.count,0)
  assert.equal(c.rushUntil,undefined)
  Object.assign(c,point(-70,-82))
  assert.equal(c.guardUntil,13,'leaving the group does not remove protection')
  Object.assign(c,point(-36,-82))
  g.time=18-dt
  assert(!cryTargets(g,ally).includes(c))
  g.time=18
  const other=Object.assign(g.players[2],point(-45,-82))
  assert(castCry(g,other,'rush'))
  assert.equal(c.rushUntil,21)
})

test('Rush preserves ordinary movement collision and prediction through expiry, with no stacking or stealth sprint',()=>{
  const {g,p,send,own}=scene()
  Object.assign(p,point(-46,-82),{yaw:Math.PI/2})
  const input={mx:0,mz:1,yaw:p.yaw,walk:false,crouch:false}
  assert(send({...input,cry:'rush'}))
  stepGame(g,dt)
  for(let i=0;i<20;i++)stepGame(g,dt)
  assert.equal(p.speed,6.8)
  const body={...p,hasteUntil:100}
  assert.equal(movementPace(body,input,g.time),6.8)
  assert(movementPace(body,{...input,walk:true},g.time)<3)
  assert(movementPace(body,{...input,crouch:true},g.time)<2)
  const runner=g.players[1]
  assert.equal(movementPace({...runner,rushUntil:99,fountainRun:{readyUntil:99}},input,g.time),8.4)
  function compare(){
    const state={...snapshot(g,p.id),ack:p.ack,matchId:'cry-test'}
    const owner=by(state.players,p.id),walk=createOwnerWalk()
    walk.receive(state,owner,0,undefined)
    for(let i=1;i<=8;i++){
      const view=walk.sample(state,owner,i*1000*dt,[{seq:p.ack+1,sent:0,axes:input}],input)
      stepGame(g,dt)
      assert(Math.hypot(view.x-p.x,view.z-p.z)<1e-6)
    }
  }
  compare()
  while(g.time<p.rushUntil-4*dt)stepGame(g,dt)
  compare()
  assert.equal(own().rushUntil,undefined)
  assert.equal(p.speed,4.8)
})

test('Rush follows all six opening routes at the committed pace without teleporting or entering cover',()=>{
  for(const team of [0,1])for(const lane of ['top','mid','bottom']){
    const {g,p}=scene(team)
    g.creeps=g.creeps.filter(c=>c.team===team&&c.lane===lane)
    const c=g.creeps[0]
    Object.assign(p,point(c.x,c.z))
    const starts=g.creeps.map(c=>c.progress)
    assert(castCry(g,p,'rush'))
    assert.equal(p.lastCry.count,g.creeps.length)
    for(let tick=1;tick<3/dt;tick++){
      const before=g.creeps.map(c=>[c.x,c.z])
      siege(g,1)
      g.creeps.forEach((c,i)=>{
        assert(canStand(c.x,c.z,.26,g.structures,c.team))
        assert(Math.hypot(c.x-before[i][0],c.z-before[i][1])<.2)
      })
    }
    g.creeps.forEach((c,i)=>assert(c.progress-starts[i]>19&&c.progress-starts[i]<21))
    siege(g,1)
    assert.equal(c.rushUntil,undefined)
    const before=c.progress
    siege(g,16)
    assert(c.progress-before<1)
  }
})

test('Rush cancels a pending diversion and a ranged draw, then restores ordinary targeting after three seconds',()=>{
  const {g,p,enemy}=scene()
  const c=g.creeps.find(c=>c.team===0&&c.lane==='mid'&&c.type==='ranged')
  g.creeps=[c]
  Object.assign(p,point(c.x,c.z))
  Object.assign(enemy,point(c.x+1,c.z))
  g.nextTargetScan=0
  tickSiege(g,0)
  assert.equal(c.targetId,enemy.id)
  assert(c.windupEnd>g.time)
  c._screenHit={attacker:enemy.id,expires:g.time+10}
  c.lostUntil=g.time+10
  assert(castCry(g,p,'rush'))
  const start=c.progress
  siege(g,64)
  assert.equal(c.targetId,null)
  assert.equal(c.windupEnd,undefined)
  assert.equal(c._screenHit,undefined)
  assert(c.progress>start+5)
  assert.equal(g.siegeBolts.some(b=>b.source===c),false)
  siege(g,127)
  const fresh=Object.assign(g.players[6],point(c.x+1,c.z))
  g.nextTargetScan=0
  siege(g,1)
  assert.equal(c.targetId,fresh.id)
})

test('a rushing wave still attacks its legal open tower in the presence of enemy distractions',()=>{
  const {g,p,c,rival,tower}=scene()
  g.creeps=[c,rival]
  Object.assign(c,point(tower.x-2.4,tower.z))
  Object.assign(rival,point(c.x-1,c.z))
  Object.assign(p,point(c.x-2,c.z))
  const hp=tower.hp
  assert(castCry(g,p,'rush'))
  siege(g,1)
  assert.equal(c.targetId,tower.id)
  assert.equal(tower.hp,hp-8)
})

test('Guard catches exactly one hostile impact per recipient, including a bolt already in flight',()=>{
  const {g,p,c,rival,tower,own}=scene()
  Object.assign(c,point(1,0))
  Object.assign(rival,point(3,0))
  g.creeps=[c]
  launchBolt(g,rival,p,8)
  assert(castCry(g,p,'guard'))
  const first=own()
  land(g,rival,p)
  assert.equal(p.hp,92)
  assert.equal(p.guardUntil,undefined)
  assert.equal(c.guardUntil,13)
  const hp=c.hp
  land(g,tower,c,48)
  assert.equal(c.hp,hp)
  assert.equal(c.guardUntil,undefined)
  assert.equal(c.cryLockUntil,18)
  assert.equal(first.lastCry.blocked,0,'old snapshots stay immutable')
  assert.deepEqual(own().lastCry,{kind:'guard',at:10,count:1,blocked:2,blockedAt:g.time,followUntil:g.time+6})
  assert.deepEqual(g.events.filter(e=>e.type==='guard_block').map(e=>e.source),['ranged','tower'])
  assert.equal(own().matchXp.xp,25)
})

test('misses, protection, friendly and neutral bolts, melee and hero damage do not spend Guard',()=>{
  const {g,p,c,rival,enemy}=scene()
  Object.assign(rival,point(3,0))
  g.creeps=[]
  assert(castCry(g,p,'guard'))
  launchBolt(g,rival,p,8)
  Object.assign(p,point(0,1))
  siege(g,12)
  assert.equal(p.hp,100)
  p.protectionUntil=g.time+1
  land(g,rival,p)
  p.protectionUntil=-1
  land(g,{...c,...point(2,0),type:'ranged'},p)
  land(g,{...rival,kind:'neutral'},p)
  assert.equal(p.hp,92)
  assert.equal(g.damage(p,6,{...rival,type:'melee'}),6)
  assert.equal(g.damage(p,10,enemy,'test'),10)
  assert.equal(p.guardUntil,13)
  land(g,{...rival,type:'siege'},p,18)
  assert.equal(p.hp,76)
  assert.equal(p.lastCry.blocked,1)
})

test('a projectile arriving at expiry lands normally, and death clears both effects without resetting cooldown',()=>{
  const {g,p,rival,enemy}=scene()
  g.creeps=[]
  assert(castCry(g,p,'guard'))
  launchBolt(g,rival,p,8)
  g.siegeBolts.at(-1).end=g.time+rules.guardSeconds
  g.time=p.guardUntil
  tickSiege(g,0)
  assert.equal(p.hp,92)
  assert.equal(p.lastCry.blocked,0)
  for(const kind of ['rush','guard']){
    const {g,p,enemy,own}=scene()
    assert(castCry(g,p,kind))
    g.damage(p,200,enemy,'test')
    assert.equal(p.hp,0)
    assert.equal(p.rushUntil,undefined)
    assert.equal(p.guardUntil,undefined)
    assert.equal(own().cryReadyAt,28)
    assert.equal(own().cryCount,undefined)
  }
})

test('private counts and block receipts stay with the owner, while visible status expires across deltas',()=>{
  const {g,p,c,ally,enemy,rival}=scene()
  Object.assign(c,point(1,0))
  Object.assign(ally,point(2,0))
  Object.assign(enemy,point(3,0))
  Object.assign(rival,point(4,0))
  g.creeps=[c]
  assert(castCry(g,p,'guard'))
  const frame=snapshotFrame(g),wire=createWireEncoder()
  let state=encodeState(wire,snapshot(g,p.id,frame)).state
  assert.equal(by(state.creeps,c.id).cryLockUntil,18)
  assert.equal(state.events.find(e=>e.type==='battle_cry').targets,undefined)
  for(const viewer of [ally,enemy]){
    const s=snapshot(g,viewer.id,frame),hero=by(s.players,p.id),unit=by(s.creeps,c.id)
    assert.equal(hero.guardUntil,13)
    assert.equal(unit.guardUntil,13)
    assert.equal(unit.cryLockUntil,viewer===ally?18:undefined)
    for(const key of ['cryReadyAt','cryCount','lastCry'])assert.equal(hero[key],undefined)
    assert(!s.events.some(e=>e.type==='battle_cry'))
  }
  enemy.flashUntil=20
  const hidden=snapshot(g,enemy.id)
  assert.equal(by(hidden.players,p.id).guardUntil,undefined)
  assert.equal(by(hidden.creeps,c.id)?.guardUntil,undefined)
  land(g,rival,c)
  state=applyStateDelta(state,encodeState(wire,snapshot(g,p.id)).delta)
  assert.equal(by(state.creeps,c.id).guardUntil,undefined)
  const block=state.events.find(e=>e.type==='guard_block')
  assert.equal(block.target,c.id)
  for(const key of ['x','y','z','source','amount'])assert.equal(block[key],undefined)
  assert.equal(by(state.players,p.id).lastCry.blocked,1)
  assert(!snapshot(g,ally.id).events.some(e=>e.type==='guard_block'))
  const delayed=delayedObserverView(g)
  assert(!delayed.events.some(e=>['battle_cry','guard_block'].includes(e.type)))
  assert.equal(by(delayed.players,p.id).lastCry,undefined)
  g.time=18
  state=applyStateDelta(state,encodeState(wire,snapshot(g,p.id)).delta)
  assert.equal(by(state.creeps,c.id).cryLockUntil,undefined)
  assert.equal(by(state.players,p.id).guardUntil,undefined)
})

test('same-owner reconnect retains a call, while replacement inherits protection and cooldown without credit',()=>{
  const {g,p,c,rival,own}=scene()
  Object.assign(c,point(1,0))
  Object.assign(rival,point(3,0))
  g.creeps=[c]
  const slot={playerId:p.id,ack:0}
  assert(castCry(g,p,'guard'))
  seatPlayer(g,slot,false)
  seatPlayer(g,slot,true)
  assert.equal(own().lastCry.kind,'guard')
  seatPlayer(g,{...slot,vacated:true},false)
  seatPlayer(g,slot,true)
  assert.equal(own().lastCry,undefined)
  assert.equal(own().cryReadyAt,28)
  const hp=c.hp
  land(g,rival,c)
  assert.equal(c.hp,hp)
  assert.equal(own().lastCry,undefined)
  assert(!snapshot(g,p.id).events.some(e=>['battle_cry','guard_block'].includes(e.type)))
})

function guarded(team=0){
  const s=scene(team),{g,p,c,rival}=s
  const [other,free,locked]=g.creeps.filter(u=>u.team===team&&u!==c)
  Object.assign(c,point(1,0))
  Object.assign(other,point(2,0))
  Object.assign(free,point(20,0))
  Object.assign(locked,point(21,0))
  g.creeps=[c,other,free,locked]
  assert(castCry(g,p,'guard'))
  const block=target=>guardImpact(g,{source:rival,target,damage:8})
  return {...s,other,free,locked,block}
}

for(const team of [0,1])test('team '+team+' earns one optional Rush from the first troop block and keeps the original recharge',()=>{
  const {g,p,c,other,block,own,send}=guarded(team)
  assert(block(p))
  assert.equal(own().lastCry.followUntil,undefined,'self-only protection cannot earn a Rush')
  assert(send({cry:'rush'}))
  tickCombat(g,dt,false)
  g.time=10.5
  assert(block(c))
  const offered=own()
  assert.equal(offered.lastCry.followUntil,16.5)
  assert.equal(offered.cryCount,2)
  tickCombat(g,dt,false)
  assert.equal(p.rushUntil,undefined,'a pre-block press is never replayed')
  g.time=11
  assert(block(other))
  assert.equal(own().lastCry.followUntil,16.5,'additional blocks do not refresh the window')
  assert.equal(g.events.filter(e=>e.type==='guard_block'&&e.earned).length,1)
  assert(!castCry(g,p,'guard'))
  g.time=16.5-dt
  assert(send({cry:'rush'}))
  tickCombat(g,dt,false)
  assert.equal(p.lastCry.followup,true)
  assert.equal(p.lastCry.blocked,3)
  assert.equal(own().lastCry.followUntil,undefined)
  assert.equal(own().cryCount,undefined)
  assert.equal(own().cryReadyAt,28)
  assert.equal(own().matchXp.xp,25,'the bonus cannot pay the rally again')
  assert.equal(offered.lastCry.blocked,2,'later use cannot change earlier replay frames')
  assert.equal(p.rushUntil,g.time+2)
  assert.equal(c.rushUntil,g.time+3)
  assert.equal(other.cryLockUntil,g.time+8)
  assert(!castCry(g,p,'rush'))
  assert.equal(g.events.filter(e=>e.type==='battle_cry'&&e.followup).length,1)
  g.time=28
  assert(castCry(g,p,'guard'))
})

test('an earned Rush takes a fresh formation, replaces only joining shields and respects other leaders',()=>{
  const {g,p,c,ally,other,free,locked,block,own}=guarded()
  Object.assign(ally,point(22,0))
  Object.assign(free,point(5,0))
  assert(castCry(g,ally,'guard'))
  Object.assign(locked,point(4,0))
  assert(block(c))
  Object.assign(other,point(11,0))
  assert.deepEqual(cryTargets(g,p).map(u=>u.id),[c.id,free.id])
  assert.equal(own().cryCount,2)
  assert(castCry(g,p,'rush'))
  assert.equal(p.guardUntil,undefined)
  assert.equal(c.rushUntil,13)
  assert.equal(free.rushUntil,13)
  assert.equal(locked.rushUntil,undefined)
  assert.equal(locked.guardUntil,13)
  assert.equal(other.guardUntil,13)
  assert(block(other))
  assert.equal(p.lastCry.blocked,2)
  assert.equal(p._assaultMoments.guard.amount,2)
  assert.equal(own().lastCry.followUntil,undefined)
  assert(!castCry(g,p,'rush'),'a separated shield cannot start a loop')
  assert(block(locked))
  assert.equal(ally.lastCry.blocked,1)
  Object.assign(ally,point(4,0))
  assert(castCry(g,ally,'rush'))
  assert.equal(ally.lastCry.count,1,'the other caller cannot overwrite the first Rush')
})

test('waiting protects the remaining troop, while converting removes the shield even from the caller',()=>{
  for(const spend of [false,true]){
    const {g,p,c,other,block,own}=guarded()
    assert(block(c))
    g.time=11
    if(spend)assert(castCry(g,p,'rush'))
    assert.equal(block(other),!spend)
    assert.equal(block(p),!spend)
    assert.equal(p.lastCry.blocked,spend?1:3)
    g.time=16
    assert.equal(own().lastCry.followUntil,undefined)
    assert.equal(own().cryCount,undefined)
    assert(!castCry(g,p,'rush'),'the last tick of the window is exclusive')
  }
})

test('the second call rechecks smoke and a newly claimed troop even late in the window',()=>{
  const {g,p,c,ally,other,block,own}=guarded()
  g.time=12.75
  assert(block(c))
  Object.assign(p,point(-46,-82))
  Object.assign(other,point(-36,-82))
  Object.assign(c,point(-47,-82))
  Object.assign(ally,point(-46,-81))
  g.effects.push({id:'cloud',kind:'smoke',burst:true,radius:3,ends:20,...point(-41,-82),y:c.y+1})
  assert.equal(own().cryCount,1)
  g.time=18
  assert(castCry(g,ally,'rush'),'the first eight-second lock has ended')
  assert.equal(ally.lastCry.count,1)
  assert.equal(own().cryCount,0)
  assert(castCry(g,p,'rush'))
  assert.equal(p.lastCry.count,0)
  assert.equal(other.rushUntil,undefined)
  assert.equal(c._cryLeader,ally.id)
})

test('a bolt already in flight still hits if the second call drops its shield',()=>{
  const {g,p,c,other,rival,block}=guarded()
  assert(block(c))
  Object.assign(rival,point(6,0))
  const hp=other.hp
  launchBolt(g,rival,other,8)
  assert(castCry(g,p,'rush'))
  assert.equal(other.guardUntil,undefined)
  g.time=g.siegeBolts.at(-1).end
  g.tick++
  tickSiege(g,0)
  assert.equal(other.hp,hp-8)
  assert.equal(p.lastCry.blocked,1)
})

test('a caller can spend alone after separation but loses the chance on death, even on an immediate return',()=>{
  for(const death of ['before','after','none']){
    const {g,p,c,other,enemy,block,own}=guarded()
    const fall=()=>{g.damage(p,200,enemy,'test');assert.equal(p.hp,0);p.hp=100}
    if(death==='before')fall()
    assert(block(c))
    if(death==='after')fall()
    Object.assign(c,point(19,0));Object.assign(other,point(20,0))
    assert.equal(own().cryCount,death==='none'?0:undefined)
    assert.equal(castCry(g,p,'rush'),death==='none')
    assert.equal(c.rushUntil,undefined)
    assert.equal(own().cryReadyAt,28)
  }
})

test('the private window survives a reconnect, stays out of other views and cannot transfer seats',()=>{
  const {g,p,c,ally,enemy,other,block,own}=guarded()
  const wire=createWireEncoder(),read=()=>encodeState(wire,snapshot(g,p.id))
  let state=read().state
  assert(block(c))
  state=applyStateDelta(state,read().delta)
  assert.equal(by(state.players,p.id).lastCry.followUntil,16)
  assert.equal(by(state.players,p.id).cryCount,2)
  for(const s of [snapshot(g,ally.id),snapshot(g,enemy.id),delayedObserverView(g)]){
    assert.equal(by(s.players,p.id)?.lastCry,undefined)
    assert(!JSON.stringify(s).includes('followUntil'))
    assert(!JSON.stringify(s).includes('_cryLeader'))
  }
  const receipt=state.events.find(e=>e.type==='guard_block')
  for(const key of ['source','amount','x','y','z'])assert.equal(receipt[key],undefined)
  const slot={playerId:p.id,ack:0}
  seatPlayer(g,slot,false);seatPlayer(g,slot,true)
  assert.equal(own().lastCry.followUntil,16)
  seatPlayer(g,{...slot,vacated:true},false);seatPlayer(g,slot,true)
  assert(block(other))
  assert.equal(own().lastCry,undefined)
  assert.equal(own().cryReadyAt,28)
  assert(!castCry(g,p,'rush'))
})

// Exercise the five opening examples in the pregame guide with the base
// abilities. Hold the lane formation in place while checking the sequences.
function opening(role){
  const {g,c,enemy,send,tower}=scene()
  const hero=g.players.find(p=>p.role===role)
  const ally=g.players.find(p=>p.team===hero.team&&p!==hero)
  const yaw=Math.PI/2
  Object.assign(hero,point(-46,-82),{yaw})
  Object.assign(c,point(-44,-82))
  g.creeps=[c]
  const tick=(n=1)=>{for(let i=0;i<n;i++){g.time+=dt;g.tick++;tickCombat(g,dt,false)}}
  const press=(input,n)=>{assert(send({yaw,...input},hero));tick(n)}
  return {g,c,enemy,hero,ally,send,tower,tick,press}
}

test('Scout can read an eye mark before leading the same nearby wave',()=>{
  const {g,enemy,hero,c,press}=opening('scout')
  Object.assign(enemy,point(-36,-82))
  press({tool:true},12)
  assert(g.sightings[hero.team][enemy.id].ends>g.time)
  press({cry:'rush'})
  assert(c.rushUntil>g.time)
})

test('Warden can leave the wire on the flank and hear it trip during Rush',()=>{
  const {g,hero,enemy,press,tick}=opening('warden')
  press({tool:true})
  const wire=g.effects.find(e=>e.kind==='chime')
  Object.assign(enemy,point(wire.x-.3,wire.z))
  press({cry:'rush',yaw:0,mz:1})
  Object.assign(enemy,point(wire.x+.3,wire.z))
  tick()
  assert(hero.rushUntil>g.time)
  assert(g.events.some(e=>e.type==='chime'))
})

test('Quartermaster can guard a troop against a tower bolt while a teammate refills',()=>{
  const {g,c,tower,ally,hero,send,press,tick}=opening('quartermaster')
  // Use the actual lane tower and a nearby legal patch of ground.
  Object.assign(hero,point(tower.x-5,tower.z))
  Object.assign(c,point(tower.x-2.4,tower.z))
  Object.assign(ally,point(tower.x-4,tower.z),{primary:{id:'smg',mag:10,reserve:0}})
  press({tool:true})
  assert(send({interact:true},ally))
  g.nextTargetScan=0
  for(let i=0;i<16;i++){tick();tickSiege(g,dt)}
  assert.equal(tower.targetId,c.id)
  press({cry:'guard'})
  const hp=c.hp
  for(let i=0;i<64;i++){tick();tickSiege(g,dt)}
  assert.equal(c.hp,hp)
  assert.equal(hero.lastCry.blocked,1)
  assert.equal(ally.guardUntil,undefined)
  assert(ally.primary.reserve>0)
})

test('Medic can close the gap with Rush and complete a dressing after the four-second quiet period',()=>{
  const {g,hero,ally,press,tick}=opening('medic')
  Object.assign(ally,point(-38,-82),{hp:65,lastOperatorDamage:g.time-3})
  press({cry:'rush',mz:1},63)
  assert(Math.hypot(hero.x-ally.x,hero.z-ally.z)<=3)
  press({tool:true})
  assert.equal(hero.toolChannel.target,ally.id)
  tick(128)
  assert.equal(ally.hp,95)
})

test('Trickster can leave false steps moving in one direction and lead a wave in another',()=>{
  const {g,c,hero,press}=opening('trickster')
  press({tool:true},65)
  const first=g.events.find(e=>e.type==='step'&&!e.actor)
  assert(first)
  press({cry:'rush',yaw:0,mz:1},30)
  const last=g.events.findLast(e=>e.type==='step'&&!e.actor)
  assert(last.x>first.x&&Math.abs(last.z-first.z)<.01)
  assert(c.rushUntil>g.time&&hero.z< -83)
})

test('the owner sees the real trade, including late blocks by a troop left behind and the original denominator',()=>{
  const {g,p,c,other,block,own}=guarded(0)
  const untouched=own()
  assert.deepEqual(untouched.lastGuard,{at:10,troops:2,blocks:0,self:false})
  assert.equal(untouched.rushShieldCost,undefined)
  assert(block(c))
  assert.equal(own().rushShieldCost,2)
  Object.assign(other,point(11,0))
  assert.equal(own().rushShieldCost,1)
  assert(castCry(g,p,'rush'))
  const early=own()
  assert.deepEqual(early.lastGuard,{at:10,troops:2,blocks:1,self:false,joined:1,spent:1})
  assert.equal(early.rushShieldCost,undefined)
  assert(block(other))
  const final=own().lastGuard
  assert.deepEqual(final,{...early.lastGuard,blocks:2})
  assert.equal(untouched.lastGuard.blocks,0)
  assert.equal(early.lastGuard.blocks,1)
  g.time=29
  assert(castCry(g,p,'rush'))
  assert.deepEqual(own().lastGuard,final)
  g.time=50
  assert(castCry(g,p,'guard'))
  assert.equal(own().lastGuard.blocks,0)
  assert.equal(own().lastGuard.joined,undefined)
})

test('self and troop counts survive death and resume but never reach other seats, observers or replacements',()=>{
  const {g,p,c,other,ally,enemy,block,own}=guarded(1)
  const wire=createWireEncoder()
  const send=()=>encodeState(wire,snapshot(g,p.id))
  const start=send().state
  assert(block(p))
  assert(block(c))
  const earned=applyStateDelta(start,send().delta)
  assert.equal(by(earned.players,p.id).rushShieldCost,1)
  for(const s of [snapshot(g,ally.id),snapshot(g,enemy.id),delayedObserverView(g)]){
    for(const key of ['lastGuard','_lastGuard','rushShieldCost'])assert(!JSON.stringify(s).includes('"'+key+'"'))
  }
  g.time=13
  assert.equal(own().rushShieldCost,0)
  p.hp=0;p.deaths++
  const dead=by(applyStateDelta(earned,send().delta).players,p.id)
  assert.equal(dead.rushShieldCost,undefined)
  assert.deepEqual(dead.lastGuard,{at:10,troops:2,blocks:2,self:true})
  assert.equal(by(start.players,p.id).lastGuard.blocks,0)
  const slot={playerId:p.id,ack:0}
  seatPlayer(g,slot,false);seatPlayer(g,slot,true)
  assert.deepEqual(own().lastGuard,dead.lastGuard)
  seatPlayer(g,{...slot,vacated:true},false);seatPlayer(g,slot,true)
  assert.equal(own().lastGuard,undefined)
  assert(!block(other))
})
