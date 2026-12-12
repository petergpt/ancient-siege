import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot} from '../game/core.js'
import {tickCombat,eyeHeight} from '../game/combat.js'
import {tickSiege} from '../game/siege.js'
import {earnMatchXp,selectTalent} from '../game/match-xp.js'
import {rallyRules as rules} from '../game/hero-talents.js'
import {heightAt,CORE_CENTERS,canStand} from '../game/map.js'
import {readInput,seatPlayer} from '../server/protocol.js'
import {signatureLine} from '../client/hero-signatures.js'
import {rankReadout} from '../client/assault-rank.js'
import {overheadFieldState} from '../client/overhead-visibility.js'
import {delayedObserverView} from './observer-harness.js'

const point=(x,z)=>({x,z,y:heightAt(x,z)})
function scene(side=0,xp=350){
  const g=createGame({mode:'private',variant:'ancient-assault',seed:4419})
  Object.assign(g,{time:10,tick:640,phase:'live'})
  tickSiege(g,0)
  const p=g.players[side*5],friend=g.players[side*5+1],enemy=g.players[(1-side)*5]
  const slot={playerId:p.id,ack:0}
  seatPlayer(g,slot,true)
  Object.assign(p,point(-46,-82),{yaw:Math.PI/2,pitch:0})
  const c=g.creeps.find(c=>c.team===side&&c.lane==='mid'&&c.type==='melee')
  Object.assign(c,point(-40,-82),{yaw:p.yaw})
  for(let i=0;i<xp/25;i++)earnMatchXp(g,p,'assist')
  const send=(input,who=p)=>assert(setInput(g,who.id,readInput({seq:who.input.seq+1,yaw:who.yaw,...input},g.options.variant)))
  const tick=(seconds=1/64)=>{g.time+=seconds;g.tick++;tickCombat(g,1/64,false)}
  const call=()=>{
    send({talent:'beacon',tool:true});tick()
    return g.effects.find(e=>e.kind==='beacon')
  }
  const own=()=>snapshot(g,p.id).players.find(t=>t.id===p.id)
  const added=()=>g.creeps.filter(c=>c._waveCallId)
  return {g,p,c,friend,enemy,slot,send,tick,call,own,added}
}

test('the cap unlocks a reversible next cast, including while the selected role is cooling',()=>{
  const {g,p,send,own,tick}=scene(0,325)
  assert.equal(selectTalent(g,p,'beacon'),false)
  assert.equal(own().matchXp.reinforcement,undefined)
  earnMatchXp(g,p,'assist')
  const read=rankReadout({...g,observerId:p.id,variant:g.options.variant},own(),true,'K')
  assert.equal(read.detail,'K · Talentos · Baliza')
  assert.equal(read.progress,'350 XP · MÁX')
  send({talent:'II',tool:true});tick()
  const ready=p.toolReadyAt
  assert.equal(ready,g.time+36)
  for(const value of ['beacon','role','beacon']){
    send({talent:value,tool:true});tick()
    assert.equal(own().matchXp.reinforcement.armed,value==='beacon')
    assert.equal(own().matchXp.talent,'II')
    assert.equal(p.toolReadyAt,ready)
  }
  assert(!g.effects.some(e=>e.kind==='beacon'))
  for(const [obj,key,value] of [[p,'hp',0],[p,'connected',false],[p,'bot',true],[g,'paused',true],[g,'phase','assembly'],
    [g.options,'mode','training'],[g.options,'variant','regular']]){
    const old=obj[key];obj[key]=value
    assert.equal(selectTalent(g,p,'role'),false)
    obj[key]=old
  }
  assert.equal(readInput({seq:1,talent:'beacon'},'regular').talent,undefined)
  assert.equal(readInput({seq:1,_beacon:true},'ancient-assault')._beacon,undefined)
})

for(const side of [0,1])test('side '+side+' can call two ordinary soldiers once per wave and then use its original talent',()=>{
  const {g,p,c,friend,send,tick,call,own,added}=scene(side)
  send({talent:'II'})
  p._rally={at:g.time,amount:5,bot:false,life:p.deaths}
  const e=call()
  assert(e)
  const start=e.starts
  assert.equal(p.toolReadyAt,start+60)
  assert.equal(p._rally.amount,5)
  assert.equal(own().matchXp.reinforcement.status,'pending')
  assert.equal(own().matchXp.reinforcement.armed,false)
  assert.equal(own().matchXp.talent,'II')
  seatPlayer(g,{playerId:friend.id,ack:0},true)
  Object.assign(friend,point(-46,-81))
  for(let i=0;i<14;i++)earnMatchXp(g,friend,'assist')
  send({talent:'beacon',tool:true},friend)
  tick(rules.hold-1/64)
  assert.equal(added().length,0)
  assert.equal(g.effects.filter(e=>e.kind==='beacon').length,1)
  assert.equal(friend.toolReadyAt,-999)
  assert.equal(snapshot(g,friend.id).players.find(t=>t.id===friend.id).matchXp.reinforcement.issue,'used')
  tick()
  assert.equal(own().matchXp.reinforcement.joined,2)
  assert.equal(own().matchXp.reinforcement.status,'joined')
  const units=added()
  assert.equal(units.length,2)
  for(const unit of units){
    assert.deepEqual([unit.team,unit.lane,unit.wave,unit.progress,unit.type,unit.hp,unit.amplified],
      [side,c.lane,c.wave,c.progress,'melee',80,false])
    assert(canStand(unit.x,unit.z,.26,g.structures,side))
    assert.notEqual(unit.id,c.id)
  }
  assert.notEqual(units[0].id,units[1].id)
  send({tool:true});tick(59-rules.hold)
  assert.equal(p.toolReadyAt,start+60)
  send({tool:true});tick(1)
  assert.equal(g.effects.find(e=>e.kind==='eye')._profile.reach,24)
  assert.equal(added().length,2)
})

test('invalid placement keeps the cast, live lane preview and recovery reflect the actual local wave',()=>{
  const {g,p,c,call,own,send,tick}=scene()
  Object.assign(c,point(-30,-70))
  assert.equal(call(),undefined)
  assert.equal(own().matchXp.reinforcement.issue,'near')
  assert.equal(p.toolReadyAt,-999)
  Object.assign(c,point(-40,-82))
  assert.equal(own().matchXp.reinforcement.targetLane,'mid')
  p.flashUntil=g.time+1
  assert.equal(own().matchXp.reinforcement.issue,'near')
  p.flashUntil=0
  g.effects.push({id:'smoke',kind:'smoke',burst:true,radius:4,ends:20,team:1,...point(-43,-82)})
  send({tool:true});tick()
  assert.equal(own().matchXp.reinforcement.issue,'near')
  g.effects=[]
  while(g.creeps.filter(t=>t.team===0&&t.lane==='mid').length<17)g.creeps.push({...c,id:'filler'+g.creeps.length})
  assert.equal(own().matchXp.reinforcement.issue,'full')
  send({tool:true});tick()
  assert.equal(p.toolReadyAt,-999)
  g.creeps.pop()
  send({tool:true});tick()
  assert.equal(own().matchXp.reinforcement.status,'pending')
})

test('another wave cannot rescue a lost escort, and a full lane cannot overflow at resolution',()=>{
  for(const failure of ['lost','full']){
    const {g,c,p,call,tick,added,own}=scene()
    const e=call()
    if(failure==='lost'){
      c.hp=0
      g.creeps.push({...c,id:'newer',wave:c.wave+1,hp:80})
    }else while(g.creeps.filter(t=>t.team===0&&t.lane==='mid').length<23)
      g.creeps.push({...c,id:'filler'+g.creeps.length})
    tick(rules.hold)
    assert.equal(added().length,0)
    assert.equal(own().matchXp.reinforcement.status,failure)
    assert.equal(p.toolReadyAt,e.starts+60)
  }
})

test('the actual opposing shot breaks the beacon, allied shots pass, and hidden rivals get no cue',()=>{
  const {g,c,p,friend,enemy,call,send,tick,own,added}=scene()
  const e=call()
  Object.assign(c,point(-40,-78))
  const aim=who=>{
    seatPlayer(g,{playerId:who.id,ack:0},true)
    Object.assign(who,point(-43,-82),{yaw:Math.PI/2})
    send({fire:true,pitch:Math.atan2(e.y+.84-who.y-eyeHeight(who),3)},who)
  }
  const before=friend.sidearm.mag
  aim(friend);tick()
  assert.equal(friend.sidearm.mag,before-1)
  assert(g.effects.includes(e))
  Object.assign(friend,point(-46,-80))
  aim(enemy)
  const effect=()=>snapshot(g,enemy.id).effects.find(row=>row.kind==='beacon')
  assert(effect())
  assert.equal(effect().owner,undefined)
  assert.equal(effect()._wave,undefined)
  const enemyView={...snapshot(g,enemy.id),variant:g.options.variant}
  assert.match(signatureLine(enemyView,enemy,true).text,/Rompe/)
  enemy.flashUntil=g.time+1
  assert.equal(effect(),undefined)
  enemy.flashUntil=0
  g.effects.push({id:'veil',kind:'smoke',burst:true,radius:4,ends:20,team:1,...point(-42,-82)})
  assert.equal(effect(),undefined)
  g.effects.pop()
  tick()
  assert.equal(effect(),undefined)
  assert.equal(own().matchXp.reinforcement.status,'broken')
  assert.equal(p.toolReadyAt,e.starts+60)
  tick(rules.hold)
  assert.equal(added().length,0)
})

test('death and reconnect retain a call while a new controller receives no delayed personal credit',()=>{
  for(const vacancy of [false,true]){
    const {g,p,friend,slot,call,tick,added,own}=scene()
    call()
    assert.equal(snapshot(g,friend.id).players.find(t=>t.id===p.id).matchXp,undefined)
    assert.doesNotMatch(JSON.stringify(delayedObserverView(g)),/_waveCall|matchXp/)
    seatPlayer(g,{...slot,vacated:vacancy},false)
    seatPlayer(g,slot,true)
    p.hp=0
    tick(rules.hold)
    assert.equal(added().length,2)
    assert.equal(own().matchXp.reinforcement?.joined,vacancy?undefined:2)
    assert.equal(own().matchXp.level,5)
  }
})

test('the original horn identity opens the first Ancient window and cannot reopen a fracture',()=>{
  const {g,p,c,call,tick,added}=scene()
  for(const b of g.structures)if(b.team===1&&(b.tier===4||b.type==='barracks'&&b.lane==='mid'))b.hp=0
  call();tick(rules.hold)
  const unit=added()[0],site=g.sockets[1]
  assert.equal(unit.hp,100)
  Object.assign(unit,point(site.x,site.z))
  Object.assign(p,point(CORE_CENTERS[1].x+5,CORE_CENTERS[1].z))
  const hit=()=>g.hitAncient('core-1',p,2000)
  assert.equal(hit().amount,165)
  assert.equal(hit(),null)
  Object.assign(c,point(site.x,site.z),{wave:unit.wave+1})
  assert.equal(hit().amount,165)
})

test('the overhead beacon shows only its physical timer under fresh personal sight',()=>{
  const {g,p,call}=scene()
  call()
  const state={...snapshot(g,p.id),matchId:'fixture'}
  const eye={...p,y:p.y+eyeHeight(p),fov:78,aspect:16/9}
  const seen=options=>overheadFieldState(state,p.id,{eye,now:50,receivedAt:0,ownView:true,opaqueAt:()=>false,...options})?.effects
  assert.deepEqual(Object.keys(seen()[0]).sort(),['ends','id','kind','starts','team','x','y','z'])
  assert.deepEqual(seen({opaqueAt:()=>true}),[])
  assert.deepEqual(seen({eye:{...eye,yaw:eye.yaw+Math.PI}}),[])
  assert.equal(seen({now:170}),undefined)
  const allied={opaqueAt:()=>true,groundArtSight:()=>true}
  assert.equal(seen(allied).length,1)
  assert.deepEqual(seen({...allied,groundArtSight:()=>false}),[])
  state.effects[0].team=1-p.team
  assert.deepEqual(seen(allied),[])
})

test('the same ability line announces the cap, eligibility, the defence deadline and the result in both languages',()=>{
  for(const es of [false,true]){
    const {g,p,c,send,tick,own}=scene()
    const line=()=>signatureLine({...snapshot(g,p.id),variant:g.options.variant},own(),es).text
    assert.match(line(),es?/Cono/:/Cone/)
    const offer=rankReadout({...snapshot(g,p.id),variant:g.options.variant},own(),es)
    assert.match(offer.detail,es?/Talentos · Baliza/:/Talents · Beacon/)
    send({talent:'beacon'})
    assert.match(line(),es?/Reforzar Central/:/Reinforce Mid/)
    assert.doesNotMatch(rankReadout({...snapshot(g,p.id),variant:g.options.variant},own(),es).detail,/Baliza|Beacon/)
    Object.assign(c,point(-30,-70))
    assert.match(line(),/10 m/)
    Object.assign(c,point(-40,-82))
    send({tool:true});tick()
    assert.match(line(),es?/Protege la baliza \(Central,\s4\ss\)/:/Guard beacon \(Mid,\s4\ss\)/)
    tick(rules.hold)
    assert.match(line(),es?/\+2 soldados/:/\+2 soldiers/)
    tick(4)
    assert.match(line(),es?/Cono/:/Cone/)
    send({talent:'beacon'})
    assert.match(line(),es?/Próximo uso/:/Next cast/)
    assert.equal(own().matchXp.reinforcement.targetLane,undefined)
  }
})
