import assert from 'node:assert/strict';
import test from 'node:test';
import {resultBeat} from '../client/result-beat.js';

const owner = {id:'p8', team:1, role:'medic'};
function terminal() {
  // Original public 4308 AF3D00 tower events, ordered inside the 128-row history.
  const falls = [
    [37248,67031,1022.359375,'tower-1-inner-0',0],
    [41546,74566,1140.09375,'tower-1-inner-1',0],
    [64423,126633,1953.640625,'tower-0-inner-1',1],
    [65052,128193,1978.015625,'tower-0-inner-0',1]
  ].map(([id,tick,t,entity,team])=>({type:'structure_destroyed',id,tick,t,entity,team,tier:4,lane:'mid'}));
  return {
    phase:'ended', mode:'private', room:'AF3D00', matchId:'70ffa54ce7512f5daacf96cd', tick:147106,
    result:{winner:0,reason:'detonation',time:2273.53125},
    sockets:[{id:'socket1',team:1,armedAt:2238.53125,fuseEnd:2273.53125}],
    structures:falls.map(f=>({id:f.entity,team:1-f.team,type:'tower',tier:4,hp:0})),timeline:falls
  };
}
const beat = (s, language='en')=>resultBeat(s,owner,[],language);
test('direct Ancient destruction names the fallen side and simultaneous destruction is a draw in both languages',()=>{
  const state=terminal();
  state.variant='ancient-assault';
  state.result.reason='Ancient destroyed';
  for(const [winner,english,spanish] of [
    [0,'Radiant destroyed the Dire Ancient','Radiant destruyó el Ancestro de Dire'],
    [1,'Dire destroyed the Radiant Ancient','Dire destruyó el Ancestro de Radiant']
  ]){
    state.result.winner=winner;
    assert.equal(beat(state).headline,english);
    assert.equal(beat(state,'es').headline,spanish);
    assert.equal(beat(state).outcome,winner===owner.team?'victory':'defeat');
    assert.equal(beat(state).plant,null);
  }
  state.result={winner:null,reason:'Both Ancients destroyed',time:state.result.time};
  assert.deepEqual([beat(state).title,beat(state).headline],['Draw','Both Ancients were destroyed']);
  assert.deepEqual([beat(state,'es').title,beat(state,'es').headline],['Empate','Ambos Ancestros fueron destruidos']);
});
test('the public final home inner tower precedes an authenticated regular Ancient detonation',()=>{
  const s=terminal();
  for(const mode of ['private','practice','unranked']){
    s.mode=mode;
    assert.deepEqual(beat(s).base,{t:1140.09375,text:'Dire’s last inner tower fell'});
    assert.deepEqual(beat(s,'es').base,{t:1140.09375,text:'Cayó la última torre interior de Dire'});
  }
  s.timeline.reverse();
  assert.equal(beat(s).base.t,1140.09375);
  assert.equal(beat(s).plant,null);
  // Reversed recipient is a winner; the turning point still belongs to the destroyed base.
  assert.equal(resultBeat(s,{team:0,role:'scout'},[],'en').base.text,beat(s).base.text);
  assert.equal(beat(s).title,'Defeat');
});
test('opposite winning side uses its target socket and only the defending towers',()=>{
  const s=terminal();s.result.winner=1;s.sockets[0].team=0;s.sockets[0].id='socket0';
  assert.deepEqual(beat(s).base,{t:1978.015625,text:'Radiant’s last inner tower fell'});
  assert.equal(beat(s).title,'Victory');
});
test('a missing or contradictory public record preserves the original result',()=>{
  const cases=[
    s=>delete s.timeline, s=>s.timeline.splice(0,1), s=>s.timeline.push({...s.timeline[0]}),
    s=>s.timeline[1].entity=s.timeline[0].entity, s=>s.timeline[0].team=1,
    s=>s.timeline[0].t=2238.55, s=>s.timeline[0].t=NaN,
    s=>s.timeline[0].tick=s.tick+1, s=>s.timeline[0].type='tower_hit', s=>s.timeline[0].tier=3,
    s=>s.timeline[1].id=s.timeline[0].id, s=>delete s.timeline[0].id,
    s=>s.timeline[1].t=s.timeline[0].t-1, s=>s.timeline[1].tick=s.timeline[0].tick-1,
    s=>s.structures[1].hp=1, s=>s.structures.splice(0,1), s=>s.structures[0].id=s.structures[1].id,
    s=>s.sockets[0].fuseEnd--, s=>s.sockets[0].armedAt=s.result.time+1,
    s=>delete s.room, s=>delete s.matchId, s=>s.phase='live'
  ];
  for(const alter of cases){
    const s=terminal();alter(s);
    assert.equal(beat(s).base,undefined,String(alter));
    assert.equal(beat(s).headline,'Radiant detonated the Dire Ancient');
  }
});
test('different endings and optional formats keep their original result',()=>{
  for(const reason of ['time limit','forfeit','double detonation','practice-left','tower race']){
    const s=terminal();s.result.reason=reason;assert.equal(beat(s).base,undefined,reason);
  }
  for(const mode of ['training','tour','range']){
    const s=terminal();s.mode=mode;assert.equal(beat(s).base,undefined,mode);
  }
  for(const variant of ['tower-race','loadout','lane-camp']){
    const s=terminal();s.variant=variant;assert.equal(beat(s).base,undefined,variant);
  }
  const race=terminal();race.towerRace={totals:[3,2]};assert.equal(beat(race).base,undefined);
});
