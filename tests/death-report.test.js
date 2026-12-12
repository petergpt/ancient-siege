import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot} from '../game/core.js'
import {heightAt} from '../game/map.js'
import {seatPlayer} from '../server/protocol.js'
import {lossMap,lossCopy,boardLoss,createLossHistory} from '../client/death-report.js'

const at=(p,x,z,yaw=0)=>Object.assign(p,{x,z,yaw,pitch:0,y:heightAt(x,z)})
function scene(){
  const g=createGame({mode:'private',variant:'loadout',seed:1}),p=g.players[0],enemy=g.players[5]
  const slot={playerId:p.id,ack:1}
  seatPlayer(g,slot,true)
  g.phase='live';g.time=30
  at(p,0,3);at(enemy,0,-1)
  const read=(viewer=p)=>snapshot(g,viewer.id).players.find(row=>row.id===p.id)
  return {g,p,enemy,read,slot}
}
test('owner learns actual HP removed, including armor and overkill, with two frozen personal poses',()=>{
  const {g,p,enemy,read}=scene()
  p.utility=['armor']
  at(p,-3.1,6.2,-Math.PI/2)
  g.damage(p,20,enemy,'pistol','torso')
  assert.equal(p.hp,90)
  g.time+=.75
  at(p,0,3)
  at(enemy,1.5,-1)
  g.damage(p,200,enemy,'carbine','torso')
  const r=read().deathRecap
  assert.deepEqual([r.damage,r.finalDamage,r.hits,r.span,r.bearing],[100,90,2,.75,'front right'])
  assert.deepEqual(r.first,{x:-3,z:6,heading:270})
  assert.deepEqual(r.fallen,{x:0,z:3,heading:0})
  const saved=structuredClone(r)
  at(p,2,10,Math.PI);at(enemy,4,10)
  assert.deepEqual(read().deathRecap,saved)
  for(const peer of g.players.slice(1)){
    const row=read(peer)
    for(const key of ['deathRecap','_hurtDamage','_hurtFirst'])assert.equal(key in row,false)
  }
})
test('overhead uses north-up sectors from the frozen pose and reports the damage as a loss',()=>{
  const {g,p,enemy,read}=scene()
  g.damage(p,100,enemy,'pistol')
  const saved=read().deathRecap
  for(const [heading,relative,expected,compass,spanish] of [
    [225,'ahead','↙','SW','SO'],[225,'front left','↓','S','S'],
    [225,'front right','←','W','O'],[359,'front right','↗','NE','NE'],
    [0,'front left','↖','NW','NO'],[135,'ahead','↘','SE','SE']
  ]){
    const r={...saved,bearing:relative,fallen:{...saved.fallen,heading}}
    const en=lossCopy(r,0,false,true),es=lossCopy(r,0,true,true)
    assert.deepEqual([en.arrow,en.bearing,es.arrow,es.bearing],[expected,'from '+compass,expected,'desde el '+spanish])
    assert.match(en.final,/−100 HP$/)
    assert.match(es.final,/−100 PV$/)
    assert.equal(lossCopy(r,0).bearing,'from '+relative)
  }
  for(const bearing of [undefined,null,'constructor','behind']){
    const en=lossCopy({...saved,bearing},0,false,true)
    assert.deepEqual([en.arrow,en.bearing],['','direction unknown'])
  }
})
test('the exchange resets after a gap, sums actual loss through healing and never attributes prior hidden hits',()=>{
  const {g,p,enemy,read}=scene()
  const unseen=g.players[6]
  at(unseen,0,8)
  g.damage(p,15,unseen,'marksman')
  g.time+=2.01
  at(p,0,4)
  g.damage(p,40,unseen,'marksman')
  p.hp+=25
  g.time+=2
  g.damage(p,100,enemy,'pistol')
  const r=read().deathRecap
  assert.deepEqual([r.damage,r.finalDamage,r.hits,r.span,r.bearing],[110,70,2,2,'ahead'])
  assert.equal(r.first.z,4)
  assert.equal(r.name,enemy.name)
  assert.ok(!JSON.stringify(r).includes(unseen.name))
  assert.equal(lossCopy(r,0).earlier,'Earlier hits · 40 HP lost')
})
test('an unseen final hit cannot borrow a known earlier direction or resolve after following an ally',()=>{
  const {g,p,enemy,read}=scene()
  g.damage(p,20,enemy,'carbine')
  at(enemy,0,8)
  g.damage(p,90,enemy,'marksman')
  const r=read().deathRecap
  assert.equal(r.attack,'Gunfire')
  assert.equal(r.bearing,undefined)
  assert.deepEqual(Object.keys(r).sort(),['kind','at','hits','span','damage','finalDamage','first','fallen','name','attack','steps'].sort())
  assert.equal(lossCopy(r,0,true).arrow,'')
  assert.match(boardLoss(r,0,true),/dirección desconocida/)
  at(enemy,0,-1)
  p.spectating=g.players[1].id
  assert.deepEqual(read().deathRecap,r)
})
test('same-seat reconnect keeps history, while a new occupant starts clean even mid-exchange',()=>{
  const {g,p,enemy,read,slot}=scene()
  g.damage(p,30,enemy,'pistol')
  seatPlayer(g,{...slot,vacated:true},false)
  seatPlayer(g,slot,true)
  assert.equal(p._hurtLife,p.deaths,'the normal recovery marker survives')
  at(p,0,4)
  g.damage(p,100,enemy,'pistol')
  const r=read().deathRecap
  assert.deepEqual([r.hits,r.damage,r.first.z],[1,70,4])
  seatPlayer(g,slot,false);seatPlayer(g,slot,true)
  assert.deepEqual(read().deathRecap,r)
  seatPlayer(g,{...slot,vacated:true},false);seatPlayer(g,slot,true)
  assert.equal(read().deathRecap,undefined)
})
test('overview stays with one seat, clears on loss of scope and accepts no future receipt',()=>{
  const {g,p,enemy,read}=scene()
  g.damage(p,100,enemy,'pistol')
  const dead=read(),alive={...dead,hp:100,deathRecap:undefined}
  const s={matchId:'one',phase:'live',time:g.time}
  for(const [state,row] of [[{...s,matchId:'two'},alive],[s,{...alive,id:'other'}],[s,{...alive,deaths:3}],
    [{...s,time:g.time-1},dead],[{...s,delayed:true},alive],[{...s,phase:'ended'},alive],[s,null]]){
    const h=createLossHistory()
    h.observe(s,dead)
    h.observe({...s,time:45},alive)
    assert.match(h.board(0,false),/Your last death/)
    assert.match(h.board(0,true),/Tu última muerte/)
    h.observe(state,row)
    assert.equal(h.board(0,false),'')
  }
  const h=createLossHistory()
  h.observe(s,dead);h.clear()
  assert.equal(h.board(0,false),'')
})
test('legacy and invalid data get no invented map, totals or angles, and names are escaped',()=>{
  const {g,p,enemy,read}=scene()
  g.damage(p,100,enemy,'pistol')
  const r=read().deathRecap
  assert.equal(lossCopy({...r,damage:undefined},0),null)
  assert.notEqual(lossMap(r.first,true),lossMap(r.first))
  assert.equal(lossMap({...r.first,x:Infinity}),'')
  assert.equal(boardLoss({...r,fallen:null},0,false),'')
  assert.match(lossCopy(r,0).fallen,/Mid · River crossing · Facing N/)
  assert.match(lossCopy(r,0,true).fallen,/Central · Cruce del río · Mirabas al N/)
  const html=boardLoss({...r,name:'<img src=x>',bearing:'behind'},0,false)
  assert.ok(!html.includes('<img'))
  assert.match(html,/&lt;img src=x&gt;/)
  assert.match(html,/direction unknown/)
  assert.equal(html.match(/<svg/g).length,1)
})

test('the health sequence records losses and remaining HP after armor, a recovery and a clipped final hit',()=>{
  const {g,p,enemy,read}=scene()
  p.utility=['armor']
  g.damage(p,40,enemy,'pistol','torso')
  p.hp+=12
  g.time+=.3125
  g.damage(p,13,enemy,'pistol')
  g.time+=.5
  g.damage(p,200,enemy,'pistol')
  const r=read().deathRecap
  assert.deepEqual(r.steps,[
    {tenths:0,lost:20,hp:80},{tenths:3,lost:13,hp:79},{tenths:8,lost:79,hp:0}
  ])
  assert.equal(r.damage,112)
  assert.match(boardLoss(r,0,false),/12 HP restored, 0.3 s from first hit, lost 13 HP, remaining 79 HP/)
  assert.match(boardLoss(r,0,true),/12 PV recuperados, 0,3 s desde el primer impacto, perdiste 13 PV, quedan 79 PV/)
  for(const peer of g.players.slice(1)){
    const row=read(peer)
    assert.equal(row._hurtSteps,undefined)
    assert.equal(row.deathRecap,undefined)
  }
})

test('long exchanges keep only the last six losses with times relative to the first hit',()=>{
  const {g,p,enemy,read}=scene()
  for(let i=0;i<8;i++){g.damage(p,5,enemy,'pistol');g.time+=.5}
  g.damage(p,100,enemy,'pistol')
  const r=read().deathRecap
  assert.equal(r.hits,9)
  assert.equal(r.damage,100)
  assert.equal(p._hurtSteps.length,6)
  assert.equal(r.steps.length,6)
  assert.deepEqual(r.steps[0],{tenths:15,lost:5,hp:80})
  assert.deepEqual(r.steps.at(-1),{tenths:40,lost:60,hp:0})
  assert.match(boardLoss(r,0,false),/Last 6 hits/)
  assert.match(boardLoss(r,0,true),/Últimos 6 impactos/)
  assert.ok(!boardLoss({...r,steps:undefined},0,false).includes('loss-step'))
  assert.ok(!boardLoss({...r,steps:r.steps.map(x=>({...x,hp:'<img>'}))},0,false).includes('loss-step'))
  assert.ok(!boardLoss({...r,steps:r.steps.slice(1)},0,false).includes('loss-step'))
})

test('health rows restart after two seconds of quiet or a controller change',()=>{
  for(const change of ['time','owner']){
    const {g,p,enemy,read,slot}=scene()
    g.damage(p,10,enemy,'pistol')
    if(change==='time')g.time+=2.01
    else{
      seatPlayer(g,{...slot,vacated:true},false)
      assert.equal(p._hurtSteps,undefined)
      seatPlayer(g,slot,true)
    }
    g.damage(p,15,enemy,'pistol')
    g.damage(p,100,enemy,'pistol')
    assert.deepEqual(read().deathRecap.steps,[{tenths:0,lost:15,hp:75},{tenths:0,lost:75,hp:0}])
  }
})

test('the return marker only persists on the owning live map for the first minute back',()=>{
  const {g,p,enemy,read}=scene()
  g.damage(p,100,enemy,'pistol')
  const h=createLossHistory(),dead=read(),alive={...dead,hp:100,deathRecap:undefined}
  const s={phase:'live',time:g.time,matchId:'match',observerId:g.players[1].id}
  h.observe(s,dead)
  assert.match(h.board(0,false),/Your last death/)
  assert.equal(h.mark(s,dead),null)
  const back={...s,time:g.time+30,observerId:p.id}
  h.observe(back,alive)
  assert.deepEqual(h.mark(back,alive),{x:0,z:3})
  assert.match(h.board(0,true,'Z'),/Z · Busca tu última posición/)
  const later={...back,time:back.time+59.9}
  h.observe(later,alive)
  assert.deepEqual(h.mark(later,alive),{x:0,z:3})
  for(const patch of [{time:back.time-.1},{time:back.time+60},{phase:'ended'},{delayed:true},{observerId:'different'},{matchId:'other'}])
    assert.equal(h.mark({...back,...patch},alive),null)
  for(const patch of [{hp:0},{deaths:99},{id:'other'}])assert.equal(h.mark(back,{...alive,...patch}),null)
  assert.equal(h.mark({...later,time:back.time+60},alive),null)
  assert.match(h.board(0,false),/Your last death/)
  h.clear()
  assert.equal(h.mark(back,alive),null)
})

test('an unseen earlier hit can change own health but cannot label the close map or reveal any rival position',()=>{
  const {g,p,enemy,read}=scene()
  const hidden=g.players[6]
  at(hidden,0,10)
  g.damage(p,20,hidden,'marksman')
  at(p,3,3);at(enemy,3,10)
  g.damage(p,90,enemy,'marksman')
  const r=read().deathRecap
  assert.equal(r.bearing,undefined)
  const before=boardLoss(r,0,false)
  assert.match(before,/loss-close/)
  assert.match(before,/direction unknown/)
  assert.ok(!before.includes(hidden.name))
  assert.ok(!before.includes('Marksman'))
  assert.deepEqual(r.steps,[{tenths:0,lost:20,hp:80},{tenths:0,lost:80,hp:0}])
  at(hidden,-15,-10);at(enemy,0,-1)
  assert.equal(boardLoss(structuredClone(read().deathRecap),0,false),before)
})
