import test from 'node:test';
import assert from 'node:assert/strict';
import {homeDefense,defenseAction} from '../client/home-defense.js';
import {createGame,snapshot} from '../game/core.js';
import {FOUNTAINS} from '../game/map.js';
import {tickField} from '../game/field.js';
const keys={recall:'J',map:'N'};

test('each defender sees its own public inner and socket state before a plant',()=>{
  for(const team of [0,1]){
    const game=createGame({mode:'practice'});
    game.time=480;game.phase='live';
    const me=game.players[team*5],get=()=>snapshot(game,me.id);
    const inner=game.structures.filter(s=>s.tier===4&&s.team===team);
    const other=game.structures.find(s=>s.tier===4&&s.team!==team);other.hp=0;
    assert.equal(homeDefense(get(),me),null);
    inner[0].shieldOpen=true;
    assert.equal(homeDefense(get(),me).target.id,inner[0].id);
    inner[0].hp=0;inner[0].shieldOpen=false;
    assert.match(homeDefense(get(),me).title,/Last inner tower/);
    inner[1].hp=0;
    const socket=game.sockets[team];socket.exposed=true;socket.shieldOpen=false;socket.reason='escort required';
    const closed=homeDefense(get(),me);
    assert.equal(closed.target.id,socket.id);assert.match(closed.situation,/next escort/);
    socket.shieldOpen=true;socket.reason='ready';
    assert.match(homeDefense(get(),me).situation,/can plant now/);
    socket.armedAt=game.time;assert.equal(homeDefense(get(),me),null);
    socket.armedAt=null;socket.reason='clock expired';assert.equal(homeDefense(get(),me),null);
    socket.reason='ready';assert.equal(homeDefense({...get(),mode:'training'},me),null);
  }
});

test('off-site return or stay uses the current binding and actual seat cooldown',()=>{
  const game=createGame({mode:'practice'}),me=game.players[0];
  game.time=500;game.phase='live';tickField(game,0);
  const pit=game.field.find(f=>f.type==='roshan');
  me.x=pit.x;me.z=pit.z;me.recallUntil=510;
  const own=snapshot(game,me.id),self=own.players.find(p=>p.id===me.id);
  assert.equal(self.recallUntil,510);
  assert.match(defenseAction(own,self,FOUNTAINS,keys),/cooling down/);
  const other=snapshot(game,'p1').players.find(p=>p.id===me.id);
  assert.equal(other.recallUntil,undefined);
  delete self.recallUntil;
  assert.match(defenseAction(own,self,FOUNTAINS,keys),/Stay on Roshan or recall.*hold J for 6 s/);
  Object.assign(self,FOUNTAINS[0]);
  assert.equal(defenseAction(own,self,FOUNTAINS,keys),'N · Locate defense');
});

test('the field action names the same active tower and defender as the map, with Ancient priority', () => {
  const seat = {team:1}
  const tower = {id:'tower-1-inner-0',type:'tower',tier:4,team:1,hp:488,shieldOpen:true,lane:'mid'}
  const state = {phase:'live',mode:'practice',sockets:[{team:1},{team:0}],structures:[tower]}
  const pair = {name:'Stitch',tower}
  assert.equal(homeDefense(state,seat,'en',pair).assignment,'West T4 · Join Stitch')
  assert.equal(homeDefense(state,seat,'es',pair).assignment,'Oeste T4 · Únete a Stitch')
  assert.equal(homeDefense(state,seat,'en').assignment,undefined)
  state.sockets[1].armedAt=1
  assert.equal(homeDefense(state,seat,'en',pair).assignment,undefined)
  delete state.sockets[1].armedAt
  state.sockets[0].exposed=true
  assert.equal(homeDefense(state,seat,'es',pair).target,state.sockets[0])
  delete state.sockets[0].exposed
  Object.assign(tower,{id:'tower-1-bottom-3',tier:3,lane:'bottom'})
  assert.equal(homeDefense(state,seat,'es',pair).assignment,'Inferior T3 · Únete a Stitch')
})
