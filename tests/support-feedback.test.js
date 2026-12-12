import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot,snapshotFrame} from '../game/core.js'
import {tickCombat,damagePlayer} from '../game/combat.js'
import {tickAid} from '../game/field-aid.js'
import {earnMatchXp} from '../game/match-xp.js'
import {heightAt} from '../game/map.js'
import {seatPlayer} from '../server/protocol.js'
import {signatureLine} from '../client/hero-signatures.js'
import {dressingLabel,dressingFinish,dressingLoss,supportStats,medicalTarget,mapPatient} from '../client/support-feedback.js'
import {aidHud} from '../client/field-aid.js'
import {delayedObserverView} from './observer-harness.js'

const pose=(p,x,z)=>Object.assign(p,{x,z,y:heightAt(x,z),yaw:0,pitch:0,vx:0,vz:0,protectionUntil:-1})
function scene(role='medic',variant='ancient-assault',mode='practice'){
  const g=createGame({mode,variant,seed:70})
  Object.assign(g,{phase:'live',time:10,tick:640})
  const p=g.players.find(q=>q.role===role),[a,b]=g.players.filter(q=>q.team===p.team&&q!==p)
  const enemy=g.players[5]
  const seat=(connected=true,extra={})=>seatPlayer(g,{playerId:p.id,ack:p.input.seq,...extra},connected)
  seat()
  for(const q of g.players)q._nextRegen=Infinity
  if(role!=='warden')pose(p,-2,-2)
  pose(a,-2,-3.2);a.hp=79
  const state=()=>({...snapshot(g,p.id),variant})
  const own=(s=state())=>s.players.find(q=>q.id===p.id)
  const read=()=>own().support
  const line=(es=false)=>{const s=state();return signatureLine(s,own(s),es)}
  const tick=(dt=1/64)=>{g.tick+=Math.round(dt*64);g.time+=dt;tickCombat(g,1/64,false)}
  const input=(value={tool:true})=>{assert(setInput(g,p.id,{seq:p.input.seq+1,yaw:p.yaw,pitch:0,...value}));tick()}
  const smoke=()=>g.effects.push({id:'cover',kind:'smoke',x:p.x,y:p.y+1,z:p.z,radius:4,burst:true,burstAt:g.time-1,ends:g.time+10,team:1})
  const end=()=>{g.result={winner:0};g.phase='ended';return read()?.totals}
  return {g,p,a,b,enemy,state,own,read,line,tick,input,seat,smoke,end}
}

test('live preview and cast choose the same lowest-health ally and report actual healing in both languages',()=>{
  const {g,p,a,b,state,own,read,line,input,tick,end}=scene()
  pose(b,-2,-4);b.hp=73;p.hp=44
  assert.equal(read().choice.target,b.id)
  assert.match(line().text,/2 m.*15 XP/)
  assert.match(line(true).text,/al curar/)
  input()
  assert.equal(p.toolChannel.target,b.id)
  assert.match(dressingLabel(state(),own(),true),new RegExp(b.name))
  assert.match(line().text,/3 m/)
  pose(p,-2,-2.4);p.yaw=Math.PI;input({yaw:p.yaw})
  tick(2)
  assert.equal(b.hp,100);assert.equal(a.hp,79)
  assert.equal(read().dressing.amount,27)
  assert.match(dressingFinish(state(),own(),true).text,/27 PV/)
  tick(6)
  assert.equal(dressingFinish(state(),own(),false),null)
  assert.match(line().text,/27 HP/)
  tick(12);assert.equal(read(),undefined)
  assert.deepEqual(end(),{healed:27})
  assert.match(supportStats(own(),true)[0][1],/aliados/)
})

test('quiet, range, facing, cover, self fallback and no wounds explain what pressing the ability will do',()=>{
  const {g,p,a,read,line,smoke,input}=scene()
  p.lastOperatorDamage=g.time-1.2
  assert.match(line().text,/3 s/)
  assert.equal(read().choice.target,undefined)
  p.lastOperatorDamage=-10;a.lastOperatorDamage=g.time-2.1
  assert.match(line(true).text,/Espera 2 s/)
  a.lastOperatorDamage=-10;pose(a,-2,-5.01);a.y=p.y
  assert.match(line().text,/3.1 m.*3 m/)
  pose(a,-2,-1);assert.match(line().text,/Face ally/)
  pose(a,-2,-4);smoke();assert.match(line(true).text,/visión/)
  a.hp=100;assert.match(line().text,/hurt ally within 3\u00a0m/)
  assert.match(line(true).text,/3\u00a0m/)
  p.hp=90;a.hp=80
  assert.match(line().text,/Leave smoke/)
  input();assert.ok(p.toolReadyAt<=g.time)
  g.effects=[];pose(a,-2,-1)
  assert.match(line().text,/Heal yourself/)
  input();assert.equal(p.toolChannel.target,p.id)
  smoke();input({});assert.match(line(true).text,/humo/)
})

test('no repeat XP promise and no invented gain when a patient is already full at settlement',()=>{
  const {g,p,a,read,line,input,tick,end}=scene()
  earnMatchXp(g,p,'heal','heal:'+a.id)
  assert.doesNotMatch(line().text,/XP/)
  input();a.hp=100;tick(2)
  assert.equal(read().dressing.amount,0)
  assert.match(line().text,/Already full/)
  assert.equal(line(true).gain,false)
  assert.equal(end(),undefined)
})

test('the patient mark follows the same local ally through treatment and clears with the owner view',()=>{
  const {p,a,state,own,line,input,tick}=scene()
  const scope={ownerId:p.id,povId:p.id,receivedAt:20}
  const mark=(change={},now=25)=>medicalTarget(state(),own(),{...scope,...change},now)
  assert.match(line().text,new RegExp('✚ '+a.name))
  assert.equal(mark(),a.id)
  assert.equal(mark({ownerId:a.id}),null)
  assert.equal(mark({povId:a.id}),null)
  assert.equal(mark({},320),null)
  p.flashUntil=20;assert.equal(mark(),null);p.flashUntil=0
  input();assert.equal(mark(),a.id)
  tick(2);assert.equal(mark(),null)
})

test('a remote patient has a localized map location and no immediate treatment instruction or mark',()=>{
  const {g,p,a,state,own,line}=scene()
  const home=g.players[4]
  pose(a,home.x,home.z)
  assert.equal(line(),null)
  assert.equal(line(true),null)
  assert.match(mapPatient(state(),own(),false),/Fountain/)
  assert.match(mapPatient(state(),own(),true),/fuente/i)
  assert.equal(mapPatient({...state(),observerId:a.id},own(),false),'')
  assert.equal(mapPatient(state(),{...own(),flashUntil:g.time+1},false),'')
  assert.equal(medicalTarget(state(),own(),{ownerId:p.id,povId:p.id,receivedAt:0},50),null)
  p.hp=80;assert.equal(line().text,'Heal yourself')
  p.hp=100;pose(a,p.x+18,p.z);a.y=p.y
  assert.match(line().text,/18 m/)
  assert.equal(mapPatient(state(),own(),false),'')
  pose(a,p.x+18.1,p.z);a.y=p.y
  assert.equal(line(),null)
  assert.match(mapPatient(state(),own(),false),/19 m$/)
})

test('group treatment keeps the primary receipt and excludes caster recovery from allied totals',()=>{
  const {g,p,b,line,input,tick,end}=scene()
  for(let i=0;i<9;i++)earnMatchXp(g,p,'assist')
  p.hp=90;b.hp=80;pose(b,-1,-3)
  input();tick(2)
  assert.match(line().text,/21 HP.*28 HP extra/)
  assert.deepEqual(end(),{healed:39})
})

for(const reason of ['attack','range','sight','hit','patientHit','patientDown','down','disconnect','reset'])
  test('dressing stop · '+reason,()=>{
    const {g,p,a,enemy,state,own,read,line,input,tick,seat,smoke}=scene()
    input()
    const ready=p.toolReadyAt
    switch(reason){
      case 'attack':input({fire:true});break
      case 'range':pose(a,-2,-5.1);break
      case 'sight':smoke();break
      case 'hit':p.lastOperatorDamage=g.time;break
      case 'patientHit':a.lastOperatorDamage=g.time;break
      case 'patientDown':a.hp=0;break
      case 'down':damagePlayer(g,p,200,enemy,'spell');break
      case 'disconnect':seat(false);seat();break
      case 'reset':seat();break
    }
    tick()
    assert.equal(p.toolReadyAt,ready);assert.equal(p.toolChannel,null)
    assert.equal(read().dressing.reason,reason)
    assert.ok(!g.events.some(e=>e.type==='dressing'))
    for(const es of [false,true]){
      const text=reason==='down'?dressingLoss(state(),own(),es):line(es).text
      assert.match(text,new RegExp(a.callsign))
      assert.doesNotMatch(text,/undefined/)
    }
  })

test('a connected input expiry preserves only the accepted dressing and its original deadline',()=>{
  for(const mode of ['practice','private','unranked']){
    const {p,a,input,tick,seat}=scene('medic','ancient-assault',mode)
    input();tick(.75)
    const until=p.toolChannel.until
    Object.assign(p.input,{mx:1,interact:true})
    p.fieldChannel={kind:'test'}
    seat(true,{keepDressing:true})
    assert.equal(p.fieldChannel,null);assert.equal(p.input.mx,0);assert.ok(!p.input.interact)
    assert.equal(p.toolChannel.until,until)
    tick(1.25);assert.equal(a.hp,100)
  }
  const {a,input,tick,seat,read}=scene()
  input();seat(true,{keepDressing:true});pose(a,-2,-10);tick()
  assert.equal(read().dressing.reason,'range')
})

test('owner-only targeting and receipts stay out of shared projections, observer feeds and replacement seats',()=>{
  const {g,p,a,enemy,input,tick,seat,read}=scene()
  for(const stage of ['choice','dressing']){
    if(stage==='dressing'){input();tick(2)}
    const frame=snapshotFrame(g)
    for(const who of [p,a,enemy,p]){
      const row=snapshot(g,who.id,frame).players.find(q=>q.id===p.id)
      assert.equal(!!row.support?.[stage],who===p)
    }
    assert.equal(delayedObserverView(g,frame).players.find(q=>q.id===p.id).support,undefined)
  }
  seat(false,{vacated:true});seat()
  assert.equal(read(),undefined)
})

test('a tripped Tower Race chime immediately credits one team alert and the result total',()=>{
  const {g,enemy,input,tick,read,line,end,own}=scene('warden','tower-race')
  input()
  const e=g.effects.find(e=>e.kind==='chime')
  assert.match(line().text,/Armed/)
  const cross=d=>{pose(enemy,e.x+Math.sin(e.yaw)*d,e.z-Math.cos(e.yaw)*d);tick()}
  cross(.5);cross(-.1)
  assert.equal(read().device.pings,1)
  assert.match(line(true).text,/Equipo avisado/)
  assert.equal(g.events.filter(e=>e.label==='Trip chime').length,1)
  assert.deepEqual(end(),{chime:1})
  assert.equal(supportStats(own())[0][2],'chime trip')
})

test('ending an untripped chime offers no theory about why it disappeared',()=>{
  const {g,input,tick,line,read,end}=scene('warden')
  input();g.effects.find(e=>e.kind==='chime').ends=g.time;tick()
  assert.match(line().text,/ended · No alert/)
  tick(13);assert.equal(read(),undefined)
  assert.deepEqual(end(),{chime:0})
})

test('eye counts repeated team pings, carries no target details and drops credit on handover',()=>{
  const {g,enemy,input,tick,read,seat,line,end}=scene('scout')
  input()
  const e=g.effects.find(e=>e.kind==='eye')
  pose(enemy,e.x,e.z-3);tick(.3);tick(2)
  assert.deepEqual(read().device,{kind:'eye',until:e.ends,pings:2})
  assert.match(line().text,/2 team pings/)
  assert.match(line(true).text,/2 avisos/)
  seat(false,{vacated:true});seat();tick(2)
  assert.equal(g.events.filter(e=>e.label==='Scout eye').length,3)
  assert.equal(read(),undefined);assert.equal(end(),undefined)
})

test('only the same aid sponsor sees the payout and receives allied restoration credit',()=>{
  for(const replace of [false,true]){
    const {g,p,a,state,own,seat,end}=scene()
    a.hp=55;a._aid={actor:p.id,owner:p._aidOwner}
    if(replace){seat(false,{vacated:true});seat()}
    tickAid(g)
    assert.equal(a.hp,85)
    const text=aidHud(state(),own(),true)
    if(replace){assert.equal(text,'');assert.equal(end(),undefined)}
    else{assert.match(text,/30 PV/);assert.deepEqual(end(),{healed:30})}
  }
})

test('shared treatment survives expiry but still ends on explicit cancellation, disconnect or a change of patient',()=>{
  for(const stop of ['attack','pause','disconnect','handoff','patient']){
    const {g,p,a,input,tick,seat,read,line}=scene('medic','ancient-assault','private')
    input();seat(true,{keepDressing:true})
    assert.equal(p.toolChannel.target,a.id)
    if(stop==='attack')input({fire:true})
    if(stop==='pause')seat()
    if(stop==='disconnect')seat(false,{keepDressing:true})
    if(stop==='handoff')seat(false,{vacated:true,keepDressing:true})
    if(stop==='patient')seatPlayer(g,{playerId:a.id,ack:0,vacated:true},false)
    tick(2)
    assert.equal(p.toolChannel,null)
    assert.equal(a.hp,79)
    if(stop==='handoff'){assert.equal(read()?.dressing,undefined);continue}
    const expected={attack:'attack',pause:'reset',disconnect:'disconnect',patient:'patientLeft'}
    assert.equal(read().dressing.reason,expected[stop])
    assert.doesNotMatch(line(true).text,/undefined/)
  }
})
