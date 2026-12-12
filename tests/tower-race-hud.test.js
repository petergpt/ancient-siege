import test from 'node:test';
import assert from 'node:assert/strict';
import {towerRaceGoal} from '../client/tower-race-hud.js';

const tower = (team, lane, hp) => ({type:'tower', team, lane, hp, maxHp:1200, shieldOpen:true, tier:1});
const state = () => ({time:74, towerRace:{towerValue:5}, structures:[tower(1,'bottom',50), tower(0,'mid',600)]});

test('the closing race calls out a possible lead change without overriding defense or promising a dead tower',()=>{
  const s=state()
  s.time=255
  Object.assign(s.towerRace,{endsAt:300,totals:[16,19]})
  assert.match(towerRaceGoal(s,0,'en'),/^Defend Mid/)
  s.structures[1].shieldOpen=false
  assert.equal(towerRaceGoal(s,0,'en'),'Push Bottom T1 · +5 to lead')
  assert.equal(towerRaceGoal(s,0,'en',true),'')
  s.structures[0].shieldOpen=false
  assert.equal(towerRaceGoal(s,0,'en'),'One tower to lead · +5')
  s.towerRace.totals[1]=21
  assert.equal(towerRaceGoal(s,0,'es'),'Una torre empata · +5')
  s.structures[0].hp=0
  assert.doesNotMatch(towerRaceGoal(s,0,'en'),/to tie/)
  s.towerRace.totals=[26,21]
  assert.equal(towerRaceGoal(s,1,'en'),'One tower to tie · +5')
  s.time=254
  assert.doesNotMatch(towerRaceGoal(s,1,'en'),/to tie/)
})

test('a committed race route keeps the scoring key at the horn, then cedes the center to local alerts', () => {
  const s = state();
  s.time = 3.99;
  assert.equal(towerRaceGoal(s,0,'en',true),'Tower +5 · Direct hero kill +1');
  assert.equal(towerRaceGoal(s,1,'es',true),'Torre +5 · Baja directa de héroe +1');
  s.time = 4;
  assert.equal(towerRaceGoal(s,0,'en',true),'');
  assert.equal(towerRaceGoal(s,1,'es',true),'');
  s.structures = [];
  assert.equal(towerRaceGoal(s,0,'en',true),'');
  assert.equal(towerRaceGoal(s,0,'en'),'Tower +5 · Direct hero kill +1');
});

test('releasing a race route restores the current home threat or the weakest open enemy tower', () => {
  const s = state();
  s.structures.push(tower(1,'top',300),tower(0,'top',0));
  assert.equal(towerRaceGoal(s,0,'en',true),'');
  assert.equal(towerRaceGoal(s,0,'en',false),'Defend Mid T1 · Shield open · 5 points');
  s.structures[1].shieldOpen = false;
  assert.equal(towerRaceGoal(s,0,'en'),'Push Bottom T1 · Shield open · 5 points');
  assert.equal(towerRaceGoal(s,1,'es'),'Defiende Inferior T1 · Escudo abierto · 5 puntos');
});

import {createRaceIntro,raceName,towerRaceBreakdown} from '../client/tower-race-hud.js'

test('the first solo push teaches shields in one slot, then clears it for combat and future games',()=>{
  let writes=0
  const intro=createRaceIntro(false,()=>writes++)
  const hero={id:'a',hp:100,deaths:0,lastFired:-999,lastDamaged:-999}
  const s={...state(),mode:'practice',phase:'live',observerId:hero.id,structures:[],time:4,matchId:'r'}
  const run={enabled:true,running:true,follow:'K'}
  for(const patch of [{mode:'private'},{paused:true},{time:2},{time:16},{observerId:'b'}, {structures:[tower(0,'mid',100)]}])
    assert.equal(intro({...s,...patch},hero,'en',run),'')
  for(const patch of [{lastFired:0},{deaths:1},{hp:0},{lastDamaged:2}])
    assert.equal(intro(s,{...hero,...patch},'en',run),'')
  assert.equal(intro(s,hero,'en',{...run,enabled:false}),'')
  assert.match(intro(s,hero,'en',run),/Escort your troops/)
  assert.match(intro(s,hero,'en',{...run,running:false}),/^K ·/)
  assert.match(intro(s,hero,'es',{...run,running:false,touch:true}),/^Correr ·/)
  assert.equal(intro({...s,time:9},hero,'en',run),'')
  assert.equal(intro({...s,matchId:'next'},hero,'en',run),'')
  assert.equal(writes,1)
  assert.equal(towerRaceGoal({...s,time:30},0,'en'),'')
})

test('Mid Rush results and late-race calls only use active posts',()=>{
  const score={towerValue:5,endsAt:180,towers:[0,0],finishes:[1,3],totals:[1,3]}
  const s={time:169,singleLane:true,towerRace:score,structures:[tower(1,'top',50)]}
  assert.equal(towerRaceGoal(s,0,'en'),'')
  s.structures.push(tower(1,'mid',900))
  assert.match(towerRaceGoal(s,0,'en'),/Mid/)
  assert.equal(raceName('es',true),'Asalto central')
  assert.match(towerRaceBreakdown(score,'en',true),/Mid Rush/)
})
