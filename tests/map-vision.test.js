import test from 'node:test'
import assert from 'node:assert/strict'
import {BUILDINGS,heightAt} from '../game/map.js'
import {createTeamVision,UNKNOWN,EXPLORED,VISIBLE} from '../client/map-vision.js'
import {laneReport} from '../client/lane-map.js'
import {laneDanger,dangerText} from '../client/map-danger.js'

const hero=()=>({id:'p0',team:0,x:0,z:0,yaw:0,hp:100})
const fixture=()=>({matchId:'match',room:'room',time:2,observerId:'p0',mode:'private',phase:'live',
  structures:BUILDINGS.map(s=>({...s,hp:100,maxHp:100})),players:[hero()],effects:[],creeps:[],field:[]})
test('one team grid serves repeated map reads and remembers only previously visible terrain',()=>{
  const fog=createTeamVision(),s=fixture()
  assert(fog.update(s,0))
  assert.equal(fog.at(0,-6),VISIBLE)
  assert.equal(fog.at(0,6),UNKNOWN)
  assert.equal(fog.at(0,-43),UNKNOWN)
  assert(!fog.update(s,0))
  s.players[0].yaw=Math.PI;s.time+=.25
  assert(fog.update(s,0))
  assert.equal(fog.at(0,-6),EXPLORED)
  assert.equal(fog.at(0,6),VISIBLE)
  s.players[0].hp=0;s.time+=.25
  fog.update(s,0)
  assert.equal(fog.at(0,6),EXPLORED)
  assert(!fog.mask.includes(VISIBLE))
})
test('team changes, match changes, room changes and a replay rewind discard exploration',()=>{
  for(const change of [{matchId:'next'},{room:'next'},{time:1},{team:1}]){
    const fog=createTeamVision(),s=fixture()
    fog.update(s,0)
    assert(fog.mask.includes(VISIBLE))
    s.players=[]
    Object.assign(s,change)
    fog.update(s,change.team??0)
    assert(!fog.mask.some(Boolean))
  }
})
test('hidden or flashed actors and sightings cannot uncover terrain, smoke blocks team sight',()=>{
  const fog=createTeamVision(),s=fixture()
  s.players=[{...hero(),team:1},{...hero(),flashUntil:4},{...hero(),connected:false}]
  s.creeps=[{...hero(),team:1}]
  s.marks=[{x:3,z:-5,ends:4}]
  s.waveFronts=[{x:3,z:-4,team:1,lane:'mid',ends:4}]
  s.field=[{kind:'site',type:'watcher',x:0,z:0,owner:1,activeUntil:4}]
  fog.update(s,0)
  assert(!fog.mask.some(Boolean))
  s.players=[hero()]
  s.effects=[{type:'smoke',x:0,y:heightAt(0,0)+1.62,z:0,radius:4,ends:4}]
  s.time+=.25
  fog.update(s,0)
  assert(!fog.mask.some(Boolean))
  s.time=4;fog.update(s,0)
  assert.equal(fog.at(0,-6),VISIBLE)
})
test('wave and Watcher coverage lasts while alive and active, then becomes exploration',()=>{
  for (const source of ['creeps','field']) {
    const fog=createTeamVision(),s=fixture()
    s.players=[]
    s[source]=source==='creeps'?[{x:0,z:0,team:0,hp:10,type:'melee'}]:
      [{kind:'site',type:'watcher',x:0,z:0,owner:0,activeUntil:3}]
    fog.update(s,0)
    assert.equal(fog.at(0,6),VISIBLE)
    assert.equal(fog.at(0,21),UNKNOWN)
    s.time=3
    if(source==='creeps')s.creeps[0].hp=0
    fog.update(s,0)
    assert.equal(fog.at(0,6),EXPLORED)
  }
})
test('early warnings need a current team sighting, then prioritize exposed towers with real health',()=>{
  const s=fixture(),me=s.players[0],danger=()=>laneDanger(s,me,laneReport(s,0))
  const t=s.structures.find(b=>b.id==='tower-0-top-1'),mid=s.structures.find(b=>b.id==='tower-0-mid-1')
  const contact={x:t.x,z:t.z-20,team:1,at:2,ends:2.75,lane:'top'}
  s.creeps=[{...contact,hp:20}]
  assert.deepEqual(danger(),[])
  s.waveFronts=[contact]
  assert.equal(danger()[0].tower,t)
  assert.equal(dangerText(danger()[0],false),'Top T1 · Wave incoming')
  assert.equal(dangerText(danger()[0],false,true),'Our Top T1 · Wave')
  mid.shieldOpen=true;mid.hp=22
  assert.equal(danger()[0].tower,mid)
  assert.equal(dangerText(danger()[0],true),'Defiende Central T1 · 22%')
  assert.equal(danger().length,2)
  s.time=2.75;assert.equal(danger().length,1)
  mid.hp=0;assert.deepEqual(danger(),[])
  s.time=2.25;me.flashUntil=3;assert.deepEqual(danger(),[])
  me.flashUntil=0;s.paused=true;assert.deepEqual(danger(),[])
})
test('a breach remains actionable after the last lane tower falls and the warning moves to the barracks',()=>{
  const s=fixture(),me=s.players[0],read=()=>laneDanger(s,me,laneReport(s,0))[0]
  for(const t of s.structures) if(t.team===0 && t.lane==='top' && t.type==='tower') t.hp=0
  s.events=[{type:'structure_destroyed',building:'tower',defender:0,entity:'tower-0-top-3',t:2}]
  assert.equal(dangerText(read(),false),'Top T3 · Lost')
  s.time=7;assert.equal(read(),undefined)
  const barracks=s.structures.find(t=>t.team===0&&t.lane==='top'&&t.type==='barracks')
  barracks.shieldOpen=true
  assert.equal(read().tower,barracks)
  assert.equal(dangerText(read(),false),'Defend Top · Barracks · 100%')
})
