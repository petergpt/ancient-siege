import test from 'node:test'
import assert from 'node:assert/strict'
import {createShotMarks} from '../client/shot-marks.js'

const owner={id:'pilot',team:1,hp:100,deaths:0,connected:true}
const rival={id:'opponent',kind:'player',team:0,hp:75,alive:true,x:47,y:0,z:17}
const tower={id:'structure',type:'tower',tier:1,team:0,hp:660,shieldOpen:false,lane:'mid'}
const hit={id:14034,type:'hit',actor:owner.id,target:rival.id,region:'torso',amount:25,t:4281/64}
const block={id:14035,type:'shield_hit',actor:owner.id,target:tower.id,amount:0,t:hit.t}
const state=(tick,events=[],players=[rival],fields={})=>({
  tick,time:tick/64,matchId:'match',observerId:owner.id,phase:'live',events,players,
  structures:[tower],teamNames:['Radiant','Dire'],...fields
})

function fixture(t) {
  t.mock.timers.enable({apis:['setTimeout']})
  const classes=new Set()
  classes.toggle=(token,on)=>on?classes.add(token):classes.delete(token)
  const shield={dataset:{},setAttribute(){}}
  const marks=createShotMarks({classList:classes},shield,{})
  function draw(s,now=1000,p=owner) { marks.present(s,p,'en',now) }
  function deliver(s,now=1000,eligible=true,p=owner) { marks.receive(s,p,eligible,now) }
  function sample(s,now=1000,p=owner) { deliver(s,now,true,p);draw(s,now,p) }
  function check(generic,special,badge=false) {
    assert.deepEqual([classes.has('hit'),classes.has('operator-hit'),!shield.hidden],[generic,special,badge])
  }
  draw(state(4277))
  return {marks,draw,deliver,sample,check}
}

test('a first scoped live rival qualifies through the existing cross, expires once and clears on an accepted miss',t=>{
  const {sample,check}=fixture(t)
  sample(state(4283,[hit]))
  check(true,true)
  t.mock.timers.tick(109);check(true,true)
  sample(state(4284,[hit]),1015)
  t.mock.timers.tick(1);check(false,false)
  sample(state(4286,[hit]),1047);check(false,false)
  const next={...hit,id:14100,t:4290/64}
  sample(state(4291,[next]),1100);check(true,true)
  sample(state(4293,[next]),1131,{...owner,lastFired:4293/64});check(false,false)
})

test('eligibility belongs to first delivery even when several packets arrive before one draw',t=>{
  const {deliver,draw,check,sample}=fixture(t)
  let tick=4281,id=14034
  for (const changes of [{kind:'creep'},{hp:0},{alive:false},{team:1},{z:null},{x:undefined},null]) {
    const e={...hit,id:id++,t:tick/64}
    deliver(state(tick+1,[e],changes?[{...rival,...changes}]:[]))
    const restored=state(tick+3,[e])
    deliver(restored,1030);draw(restored,1031);check(true,false)
    sample(state(tick+4,[e]),1047);check(true,false)
    tick+=10
  }
  const e={...hit,id:id++,t:tick/64}
  deliver(state(tick,[e]),2000,false)
  sample(state(tick+1,[e]),2016);check(true,false)
})

test('a delayed first paint and a stale retained first delivery use the generic outcome',t=>{
  const {deliver,draw,check,sample}=fixture(t)
  const s=state(4283,[hit]);deliver(s,1000)
  draw(s,1080);check(true,false) // 31.25 ms old at delivery, then another 80 ms
  const next={...hit,id:14100,t:4290/64}
  sample(state(4298,[next]),1200);check(true,false)
  const stillFresh={...hit,id:14200,t:4300/64}
  const got=state(4302,[stillFresh]);deliver(got,1300)
  draw(state(4308,[stillFresh]),1303);check(true,false)
})

test('co-hits and shields keep their two existing marks, including a later sibling on the same shot',t=>{
  const {sample,check}=fixture(t)
  sample(state(4283,[hit]));check(true,true)
  sample(state(4284,[hit,block]),1015);check(true,false,true)
  const next={...hit,id:14300,t:4290/64}
  sample(state(4291,[{...block,id:14301,t:next.t},next]),1110);check(true,false,true)
  const last={...hit,id:14400,t:4300/64}
  sample(state(4301,[last,{...last,id:14401,target:'other-creep'}]),1200);check(true,false)
  const towerHit={...hit,id:14500,target:tower.id,t:4310/64,region:undefined}
  sample(state(4311,[towerHit],[],{structures:[{...tower,shieldOpen:true}]}),1350);check(true,false)
})

test('WELCOME, observer, foreign hit, paused and the first returned state cannot attribute an old attack',t=>{
  const {marks,draw,sample,deliver,check}=fixture(t)
  const s=state(4283,[hit]);sample(s);check(true,true)
  marks.start(true,s);draw(s);check(false,false)
  const retained=state(4284,[hit]);sample(retained);check(false,false)
  const e={...hit,t:4290/64,id:14600}
  sample(state(4291,[{...e,actor:'ally'}]));check(false,false)
  const watched=state(4292,[e],[],{observerId:'ally'});sample(watched);check(false,false)
  sample(state(4293,[e]));check(false,false)
  const fresh={...hit,t:4300/64,id:14700}
  const paused=state(4301,[fresh],[rival],{paused:true});sample(paused);check(false,false)
  sample(state(4302,[fresh]));check(false,false)
  const final={...hit,t:4310/64,id:14800}
  const clean=state(4311,[final]);deliver(clean,2000);draw(clean,2001);check(true,true)
})
