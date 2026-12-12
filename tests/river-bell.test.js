import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot} from '../game/core.js'
import {tickSiege} from '../game/siege.js'
import {tickBell,atBell,bellView,nextBell} from '../game/river-bell.js'
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js'
import {createLaneTravel} from '../client/lane-travel.js'
import {bellSignal,bellRecap,syncBell} from '../client/river-bell.js'
import {readInput,seatPlayer} from '../server/protocol.js'
import {delayedObserverView} from './observer-harness.js'
import {openingCommand} from '../game/opening.js'
import {positionLabel} from '../client/map-hud.js'

const dt=1/64
function game(variant='ancient-assault',time=120){
  const g=createGame({mode:'private',variant,seed:321})
  Object.assign(g,{phase:'live',time,tick:time*64,matchId:'river',observerId:'p0'})
  for(const p of g.players)p.bot=false
  tickBell(g,dt)
  return g
}
const move=(g,i,dx=0)=>Object.assign(g.players[i],{x:g.riverBell.x+dx,z:g.riverBell.z})
test('the tactical map names both Bell sites in the selected language',()=>{
  for(const [time,en,es] of [[120,'North river rune','Runa norte del río'],[240,'South river rune','Runa sur del río']]){
    const g=game('ancient-assault',time)
    move(g,0)
    assert.equal(positionLabel(g.players[0]),en)
    assert.equal(positionLabel(g.players[0],'es'),es)
  }
})
function run(g,ticks){
  for(let i=0;i<ticks;i++){g.time+=dt;g.tick++;tickBell(g,dt)}
}
function launch(g){
  g.time=g.nextWave=g.riverBell.launch;g.tick=g.time*64;g.waveNumber=g.time/30
  tickSiege(g,0)
}
test('public preview alternates banks, never runs in a drill, other format or the closing surge',()=>{
  const g=game(undefined,105-dt)
  assert.equal(g.riverBell,null)
  run(g,1)
  assert.deepEqual(nextBell(g.time),{opens:120,lane:'top'})
  move(g,0);run(g,15*64)
  assert.equal(g.riverBell.progress,0)
  assert.equal(game(undefined,225).riverBell.lane,'bottom')
  assert.equal(game(undefined,1905).riverBell,null)
  assert.equal(nextBell(1800),null)
  for(const variant of ['regular','tower-race','loadout'])assert.deepEqual(bellView(game(variant)),{})
  g.options.mode='training';assert.deepEqual(bellView(g),{})
})
test('the edge counts, friends do not accelerate, rivals freeze, dead and disconnected bodies leave, and a takeover must earn its own four seconds',()=>{
  const g=game(),b=g.riverBell
  assert(atBell(b,move(g,0,5)));assert(!atBell(b,move(g,1,5.01)))
  move(g,1);run(g,128);assert.equal(b.progress,2)
  move(g,5);run(g,64);assert(b.contested);assert.equal(b.progress,2)
  g.players[0].hp=0;g.players[1].connected=false;run(g,32)
  assert(!b.contested);assert.equal(b.progress,1);assert.equal(b.team,0)
  run(g,32+255);assert.equal(b.winner,-1)
  run(g,1);assert.equal(b.winner,1);assert.equal(b.wonAt,128)
  move(g,2);run(g,100);assert.equal(b.winner,1)
  assert.equal(g._bellHistory.length,1)
})
test('empty ground drains twice as fast, a late arrival can deny, and expired map state clears over deltas',()=>{
  const g=game(),cache=createWireEncoder()
  move(g,0);run(g,64);move(g,0,8);run(g,16)
  assert.equal(g.riverBell.progress,.5)
  const first=encodeState(cache,bellView(g)).state
  run(g,16);g.time=141;move(g,0);run(g,255);assert.equal(g.riverBell.winner,-1)
  move(g,5);run(g,1);assert.equal(g.riverBell.winner,-1)
  launch(g);assert(!g.creeps.some(c=>c._riverBell))
  g.time=170;tickBell(g,dt)
  assert.equal(first.riverBell.progress,.5)
  assert.equal(applyStateDelta(first,encodeState(cache,bellView(g)).delta).riverBell,null)
})
for(const [team,time,lane] of [[0,120,'top'],[1,240,'bottom']])test('one extra '+lane+' engine, normal escorts, no changes to other lanes and damage only in the final report',()=>{
  const g=game(undefined,time)
  move(g,team*5);run(g,256);launch(g)
  const bonus=g.creeps.filter(c=>c._riverBell===time)
  assert.equal(bonus.length,1)
  const c=bonus[0]
  assert.deepEqual([c.type,c.lane,c.team,c.wave],['siege',lane,team,g.waveNumber])
  assert.equal(g.creeps.length,25)
  const allies=snapshot(g,'p'+(team*5)).creeps
  assert.deepEqual(allies.filter(unit=>unit.bellEngine).map(unit=>unit.id),[c.id])
  assert(allies.some(unit=>unit.lane===lane&&!('bellEngine' in unit)))
  assert.equal(g.riverBell.launched,true)
  assert(!('bellHistory' in snapshot(g,'p0')))
  assert(!('bellHistory' in delayedObserverView(g)))
  const tower=g.siegeLanes[1-team][lane].towers[0]
  Object.assign(c,{x:tower.x+2,z:tower.z})
  tower.shieldOpen=true
  const damage=g.damage(tower,60,c)
  assert(damage>0)
  g.end({winner:team,reason:'test'})
  const final=snapshot(g,'p0')
  assert.equal(final.riverBell,null)
  assert.equal(final.bellHistory[0].damage,damage)
  assert.match(bellRecap(final.bellHistory,g.players[0],false),/structure damage/)
})
test('a full lane keeps its infantry and reports the failed bonus without inventing another wave',()=>{
  const g=game()
  move(g,0);run(g,256)
  for(let i=0;i<20;i++)g.creeps.push({id:'old'+i,team:0,lane:'top',hp:1,x:-64,z:76,type:'melee',nextShot:999,progress:1,offset:0,kind:'creep'})
  launch(g)
  assert.equal(g.riverBell.launched,false)
  assert.equal(g.creeps.filter(c=>c.team===0&&c.lane==='top').length,24)
  assert.equal(g._bellHistory[0].launched,false)
})
test('the personal run stops on capture, new danger, entry or a different cycle',()=>{
  for(const stop of ['winner','danger','entry','cycle']){
    const g=game(),p=move(g,0,9),travel=createLaneTravel()
    assert(!travel.toBell(g,p,p,240))
    assert(travel.toBell(g,p,p,120),stop)
    if(stop==='winner')g.riverBell.winner=0
    if(stop==='danger')move(g,5)
    if(stop==='entry')move(g,0,2)
    if(stop==='cycle')g.riverBell.opens+=120
    assert.equal(travel.steer(g,p,p),null)
    assert.equal(travel.lane,undefined)
    if(stop==='danger'){
      assert.equal(travel.notice.reason,'danger')
      assert.equal(travel.notice.bell,120)
      assert.equal(travel.notice.owner,p.id)
    }else assert.equal(travel.notice,null)
  }
})
test('the brief call names the reward and reports pauses in both languages',()=>{
  const g=game(undefined,105),p=move(g,0)
  assert.match(bellSignal(g,p,false,'M'),/North.*Engine Top/)
  g.time=120;move(g,5);run(g,1)
  assert.match(bellSignal(g,p,true,'M'),/disputa/)
  assert.equal(bellSignal({...g,paused:true},p,false,'M'),'')
})
test('cry input is a typed Assault pulse and cannot survive assembly or transfer private feedback to a new player',()=>{
  for(const cry of ['rush','guard']){
    const i=readInput({seq:4,cry},'ancient-assault')
    assert.equal(i.cry,cry)
    assert.equal(openingCommand(i).cry,undefined)
    assert.equal(readInput(i,'regular').cry,undefined)
  }
  for(const cry of [true,'rush ',{},['guard']])assert.equal(readInput({seq:1,cry},'ancient-assault'),null)
  const g=game(),p=g.players[0],seat={playerId:p.id,ack:1}
  p.lastCry={kind:'guard',at:g.time,count:1,blocked:0};p.cryReadyAt=138;p.guardUntil=123
  g.emit('battle_cry',{actor:p.id});g.emit('guard_block',{actor:p.id})
  const publicState=delayedObserverView(g)
  assert(!publicState.events.some(e=>['battle_cry','guard_block'].includes(e.type)))
  for(const row of publicState.players)for(const key of ['cryReadyAt','lastCry','cryCount'])assert(!(key in row))
  seatPlayer(g,seat,false);seatPlayer(g,seat,true);assert(p.lastCry)
  seatPlayer(g,{...seat,vacated:true},false);seatPlayer(g,seat,true)
  assert.equal(p.lastCry,undefined);assert.equal(p.cryReadyAt,138);assert.equal(p.guardUntil,123)
})
test('the map keeps the Bell destination but waits for a live connection before offering movement',()=>{
  const g=game(),p=move(g,0,9)
  const state={...snapshot(g,p.id),mode:'practice',variant:'ancient-assault',observerId:p.id}
  const button={dataset:{}},nodes={button,strong:{},span:{},meter:{setAttribute(){}}}
  const panel={querySelector:key=>nodes[key],classList:{toggle(){}}}
  syncBell(panel,state,p,false,false)
  assert.equal(button.hidden,false)
  assert.equal(button.disabled,true)
  assert.match(button.textContent,/Updating/)
  syncBell(panel,state,p,true,true)
  assert.equal(button.disabled,false)
  assert.equal(button.dataset.opens,'120')
  assert.equal(button.textContent,'Ir a la campana')
})
