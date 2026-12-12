import {test} from 'node:test'
import assert from 'node:assert/strict'
import {siegeResponse,siegeSignal,activeTeamPing,repeatsLaneCard} from '../client/siege-signal.js'
import {createGame,snapshot} from '../game/core.js'
import {commitSiege} from '../game/siege-plan.js'

const me={team:1,id:'p6',hp:100},row={lane:'top',from:'mid'}
const plan={at:90,closesAt:80,orders:[row,null],launched:[null,null]}
const state={phase:'live',time:61,observerId:me.id,siegePlan:plan}
test('only our plain lane selection yields to its own route or tower, never a warning or teammate',()=>{
  const s={...state,structures:[{id:'post',lane:'mid'},{id:'other',lane:'top'}]}
  const e={actor:me.id,label:'Mid lane',lane:'mid'}
  assert(repeatsLaneCard(s,me,e,'mid'))
  assert(repeatsLaneCard(s,me,e,null,'post'))
  assert(!repeatsLaneCard(s,me,e,'top','other'))
  for(const patch of [{actor:'p8'},{label:'Group up'},{label:'Push mid'},{label:'Danger'},{label:'Contact'},{label:'Need ammo'}])
    assert(!repeatsLaneCard(s,me,{...e,...patch},'mid','post'))
})
test('a failed enemy transfer clears only its own response from current signals and map rings',()=>{
  const s={time:91,siegePlan:{launched:[{wave:4,applied:false},null]}}
  const ping={type:'ping',t:89,team:1,siegeWave:4}
  assert(!activeTeamPing(s,1,ping))
  assert(activeTeamPing(s,1,{...ping,siegeWave:undefined}))
  s.siegePlan.launched[0].applied=true
  assert(activeTeamPing(s,1,ping))
  assert(!activeTeamPing(s,0,ping))
})
test('signals teach the actual map key, back off, then show the public commitment and its result',()=>{
  const read=(time,opt={},es=false)=>siegeSignal({...state,time,...opt},me,es,'F2',true)
  assert.equal(read(60),'Enemy Top ×2 · Mid ×0 · F2 · Respond · Lock 20s')
  assert.equal(read(60,{siegePlan:{...plan,orders:[null,null]}}),'F2 · Choose siege lane · 20s')
  assert.equal(read(69),'Enemy Top ×2 · Mid ×0 · F2 · Respond · Lock 11s')
  assert.equal(read(61,{},true),'Rival Superior ×2 · Central ×0 · F2 · Responder · Cierre 19s')
  assert.equal(read(82),'Siege · 8s · Enemy Top ×2')
  assert.equal(read(82,{siegePlan:{...plan,orders:[row,{lane:'mid',from:'top'}]}}),'Siege · 8s · Allies Mid ×2 / Enemy Top ×2')
  for(const opt of [{paused:true},{delayed:true},{observerId:'p2'},{phase:'ended'},{siegePlan:null}])assert.equal(read(82,opt),'')
  const after={siegePlan:{...plan,at:210,orders:[null,null],launched:[{...row,at:90,applied:false},null]}}
  assert.equal(read(91,after),'Siege out · Enemy · Transfer canceled')
  assert.equal(read(91,{siegePlan:{...after.siegePlan,launched:[{...row,at:90,applied:true},after.siegePlan.launched[0]]}}),'Siege out · Allies · Transfer canceled / Enemy Top ×2')
  assert.equal(read(96,after),'')
})
test('both teams can read the declared costs, only the submitting player sees a refusal',()=>{
  const g=createGame({mode:'private',variant:'ancient-assault'})
  g.phase='live';g.time=30
  const p=g.players[6];p.bot=false;p.connected=true
  commitSiege(g,p,{ping:'Siege top mid 4',seq:1})
  commitSiege(g,p,{ping:'Siege top mid 4',seq:2})
  const mine=snapshot(g,p.id),other=snapshot(g,'p0')
  const alert=mine.events.find(e=>e.type==='siege_commit')
  assert.equal(siegeResponse(alert,me,false),'Allies · Siege 1:30 · Top ×2 · Mid ×0')
  assert.equal(siegeResponse(other.events.find(e=>e.type==='siege_commit'),g.players[0],true),'Rival · Asedio 1:30 · Superior ×2 · Central ×0')
  const failure=mine.events.find(e=>e.action==='siege')
  assert.equal(siegeResponse(failure,p,false),'Your team already committed this siege.')
  assert.equal(siegeResponse(failure,g.players[5],true),'')
  for(const id of ['p0','p5'])assert.equal(snapshot(g,id).events.some(e=>e.action==='siege'),false)
})

import {trackSiege} from '../game/siege-report.js'
import {siegeRecap} from '../client/siege-signal.js'

test('tower recap compares both sides from launch, excludes unrelated towers and survives a reconnect',()=>{
  const g=createGame({mode:'practice',variant:'ancient-assault'})
  g.phase='live';g.time=90
  const order={lane:'mid',from:'bottom',at:90,applied:true,wave:4}
  g._siegePlan={orders:[null,null],launched:[order,{...order,applied:false}]}
  trackSiege(g)
  const hit=(side,lane,loss)=>g.structures.find(b=>b.type==='tower'&&b.team===side&&b.tier===1&&b.lane===lane).hp-=loss
  hit(0,'mid',90);hit(1,'mid',157);hit(1,'bottom',29);hit(0,'bottom',10);hit(1,'top',76)
  g.time=164.99;trackSiege(g)
  assert.equal(snapshot(g,'p0').siegeReports,undefined)
  g.time=165;trackSiege(g)
  const first=snapshot(g,'p5').siegeReports
  assert.deepEqual(first,[{lane:'mid',from:'bottom',team:0,at:90,end:165,wave:4,enemy:157,allies:90,otherEnemy:29,otherAllies:10}])
  assert.deepEqual(snapshot(g,'p0').siegeReports,first)
  assert.equal(siegeRecap(first[0],false).target,'Mid ×2 · Enemy −157 · Allies −90')
  assert.equal(siegeRecap(first[0],true).donor,'Inferior ×0 · Rival −29 · Aliados −10')
  g.time=210;g._siegePlan.launched[0]={...order,at:210,wave:8};trackSiege(g)
  hit(1,'mid',28);g.time=224;g.end({winner:1,reason:'Ancient destroyed'});trackSiege(g)
  const last=snapshot(g,'p0').siegeReports
  assert.equal(last.length,2);assert.equal(first.length,1)
  assert.equal(last[1].enemy,28);assert.equal(last[1].end,224)
  assert.match(siegeRecap(last[1],false).title,/14 s$/)
})
