import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot} from '../game/core.js'
import {publicFront,frontLabel,frontDisplay,fieldStatus,matchBoard,waveClock,portrait} from '../client/victory-path.js'
import {matchObjective,overviewRoster,classicScore} from '../client/ui.js'
import {nextSiege} from '../game/siege-plan.js'
function match(){
  const game=createGame({mode:'practice',variant:'ancient-assault'})
  Object.assign(game,{time:47,phase:'live'})
  return {...structuredClone(snapshot(game,game.players[0].id)),mode:'practice',variant:'ancient-assault'}
}
test('only a routine lane tally becomes a tower symbol and an opening always gets its full label',()=>{
  const state=match(),front=publicFront(state,1)
  assert.deepEqual(frontDisplay(front,true),{text:'Torres de carril · 9/9',towers:'9/9'})
  front.lanes[1].towers[0].hp=0
  assert.deepEqual(frontDisplay(front,false),{text:'Lane towers · 8/9',towers:'8/9'})
  front.lanes[1].towers[1].shieldOpen=true
  assert.deepEqual(frontDisplay(front,true),{text:'◇ Central T2 · '+front.lanes[1].towers[1].hp+' PV',post:front.lanes[1].towers[1].id})
  front.lanes[1].towers.forEach(t=>{t.hp=0})
  assert.deepEqual(frontDisplay(front,true),{text:'Cuarteles en primera línea'})
  assert.deepEqual(frontDisplay(null,false),{text:''})
})
test('switching mode or exposing a public front removes any old count and keeps the other side independent',()=>{
  const state=match(),nodes={}
  const id=k=>nodes[k]??={dataset:{},style:{},hasAttribute(n){return !!this[n]},toggleAttribute(n,v){this[n]=v}}
  const draw=fieldStatus(id),render=es=>draw({...state,structures:[...state.structures]},state.players[0],es)
  render(false)
  const home=id('rad-lineup'),away=id('dire-lineup')
  assert.equal(home.dataset.towers,'9/9')
  assert.equal(away.dataset.towers,'9/9')
  const tower=publicFront(state,1).lanes[1].towers[0]
  Object.assign(tower,{shieldOpen:true,hp:2,targetId:'private_seat'})
  render(true)
  assert.equal(away.dataset.front,'◇ Central T1 · 2 PV')
  assert.equal(away.dataset.frontPost,tower.id)
  assert.equal(away.dataset.towers,undefined)
  assert.equal(away['data-breach'],true)
  assert.equal(home.dataset.towers,'9/9')
  state.variant='regular'
  render(true)
  assert.equal(home.dataset.towers,undefined)
  assert.equal(away.dataset.front,'')
  assert.equal(away.dataset.frontPost,undefined)
  assert.equal(away['data-breach'],false)
})
test('the defense overview waits for both barracks, tracks the two inner towers and asks for a new escort',()=>{
  const s=match(),front=()=>publicFront(s,1),lane=front().lanes[1]
  assert.equal(frontLabel(front(),false),'Lane towers · 9/9')
  lane.towers.forEach(t=>t.hp=0)
  lane.racks[0].hp=0
  assert.equal(front().stage,'lane')
  assert.match(frontLabel(front(),true),/Cuarteles/)
  lane.racks[1].hp=0
  assert.equal(front().stage,'inner')
  assert.equal(front().clear,1)
  front().inner[0].hp=0
  assert.equal(frontLabel(front(),false),'Inner · 1/2')
  front().inner[1].hp=0
  Object.assign(s.sockets[1],{exposed:true,shieldOpen:true,ancientHp:166})
  assert.equal(frontLabel(front(),false),'Ancient 50% · open')
  Object.assign(s.sockets[1],{ancientHp:165,ancientAwaitingWave:true,shieldOpen:false})
  assert.equal(front().stage,'renew')
  assert.equal(frontLabel(front(),true),'Falta otra oleada')
  s.sockets[1].ancientHp=0
  assert.equal(front().stage,'fallen')
  assert.equal(publicFront(s,0).stage,'lane')
})
test('board uses published durability and no private actor data. Other modes retain the roster',()=>{
  const s=match(),me=s.players[0],t=publicFront(s,1).lanes[1].towers[0]
  Object.assign(t,{hp:1,shieldOpen:true,targetId:'private_marker'})
  s.events=[{actor:'private_marker'}]
  const draw=es=>matchBoard(s,me,es,['home-roster','away-roster'],'radio','','1:03')
  assert.equal(frontLabel(publicFront(s,1),false),'◇ Mid T1 · 1 HP')
  assert.match(draw(false),/1 \/ 1200 HP · Open/)
  assert.match(draw(false),/--life:1%/)
  assert.match(draw(true),/Escudo abierto/)
  assert.doesNotMatch(draw(true),/private_marker/)
  assert.equal((draw(true).match(/class="fort[ "]/g)||[]).length,34)
  assert.equal(portrait({role:'trickster',team:1}),'100% 100%')
  s.variant='regular'
  assert.doesNotMatch(draw(false),/defenses|Ancient/)
  assert.match(draw(false),/away-roster/)
  assert.equal(publicFront({...s,variant:'ancient-assault',structures:[]},0),null)
})
test('wave countdown marks upcoming siege launches and ends before the clock limit',()=>{
  const s=match(),at=(time,es=false)=>waveClock({...s,time,siegePlan:nextSiege(time)},es)
  assert.equal(at(-1),'')
  assert.equal(at(0),'Wave · 30 s')
  assert.equal(at(44),'Wave · 16 s')
  assert.equal(at(45),'Vanguard Mid · 15 s')
  assert.equal(at(59.99,true),'Vanguardia Central · 1 s')
  assert.equal(waveClock({...s,time:119,variant:'tower-race'}),'Vanguard Top · 1 s')
  assert.equal(waveClock({...s,time:299,variant:'tower-race'}),'')
  assert.equal(waveClock({...s,time:59,variant:'loadout'}),'')
  assert.equal(at(60),'Siege · 30 s')
  assert.equal(at(90),'Wave · 30 s')
  assert.equal(at(1919.9,true),'Asedio · 1 s')
  assert.equal(at(1920),'Siege · 30 s')
  assert.equal(at(2370),'')
  assert.equal(waveClock({...s,result:{}},false),'')
})
test('an open home Ancient takes priority when the opposing Ancient is still protected',()=>{
  const s=match(),me=s.players[0]
  Object.assign(s.sockets[0],{exposed:true,shieldOpen:true})
  Object.assign(s.sockets[1],{exposed:true,shieldOpen:false})
  assert.match(matchObjective(s,me,()=>''),/Clear the attacking wave/)
  s.sockets[0].shieldOpen=false
  assert.match(matchObjective(s,me,()=>''),/Escort a wave down a cleared lane/)
})
test('Tab never discloses a rival loadout, even when a nearby pose includes equipment',()=>{
  const s=match()
  for(const team of [0,1]){
    const viewer=s.players.find(p=>p.team===team),rival=s.players.find(p=>p.team!==team)
    Object.assign(rival,{name:'A<b>',weapon:'private-equipment',credits:5678,assists:7})
    const text=overviewRoster(s,viewer,rival.team,false)
    assert.match(text,/A&lt;b&gt;/)
    assert.match(text,/Status.*Role/)
    assert.match(text,/0 \/ 0 \/ 7/)
    assert.doesNotMatch(text,/private-equipment|5,678|5678/)
    assert.match(overviewRoster(s,rival,rival.team,true),/private-equipment/)
  }
})
test('Classic distinguishes progress points from a win and other formats retain their own rules',()=>{
  const s=match()
  assert.equal(classicScore(s,false),'')
  s.variant='regular'
  s.players[0].kills=2
  s.structures.find(b=>b.type==='tower'&&b.team===1).hp=0
  assert.match(classicScore(s,false),/Radiant 7 .*Dire 0.*draw/)
  assert.match(classicScore(s,true),/empate/)
  s.range={}
  assert.equal(classicScore(s,true),'')
})
test('inner towers never send the player down Mid just because of their map record',()=>{
  const s=match(),me=s.players[0]
  const inner=s.structures.find(b=>b.team!==me.team&&b.tier===4)
  inner.shieldOpen=true
  assert.equal(matchObjective(s,me,()=>''),'Their inner tower shield is open')
  assert.match(matchObjective(s,me,()=>'', 'es'),/^Torre interior/)
  s.towerRace={towerValue:5}
  assert.match(matchObjective(s,me,()=>''),/inner tower/)
})
