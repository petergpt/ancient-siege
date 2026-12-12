import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,setInput,snapshot,stepGame} from '../game/core.js';
import {chooseSeat,seatPlayer} from '../server/protocol.js';
import {canStand} from '../game/map.js';
import {tickReinforcements} from '../game/combat.js';

const options={variant:'loadout',mode:'practice',seed:70142,difficulty:'regular',soloOpening:true};
const createTrial=()=>createGame({...options,roster:'6v6'});
test('larger solo appends two distinct playable operators without moving or renaming the original ten',()=>{
  for(const factions of [['CT','T'],['T','CT']]){
    const stock=createGame({...options,factions}), trial=createGame({...options,factions,roster:'6v6'});
    const identity=p=>[p.id,p.callsign,p.role,p.team,p.faction,p.x,p.y,p.z,p.credits,p.hp,p.weapon];
    assert.deepEqual(stock.players.map(identity),trial.players.slice(0,10).map(identity));
    assert.equal(new Set(trial.players.map(p=>p.callsign)).size,12);
    for(const team of [0,1]){
      const peers=trial.players.filter(p=>p.team===team);
      assert.equal(peers.length,6);
      assert.equal(new Set(peers.map(p=>[p.x,p.z].join(','))).size,6);
      for(const p of peers)assert.ok(canStand(p.x,p.z,.36,trial.structures,p.team));
    }
    assert.equal(trial.sockets.length,2);
    for(const p of trial.players){
      const view=snapshot(trial,p.id);
      assert.equal(view.players.length,12);
      const other=trial.players.find(q=>p.team!==q.team);
      assert.equal(view.players.find(q=>q.id===other.id).x,undefined);
    }
  }
});
test('a bound pilot moves after the short horn and the twelve-seat Ancient result resets on redeploy',()=>{
  const game=createTrial();
  const p=chooseSeat(game.players,1,'scout');assert.equal(p.id,'p5');
  seatPlayer(game,{playerId:p.id,ack:-1,name:p.name},true);
  assert.equal(game.players.filter(q=>q.bot).length,11);
  assert.equal(setInput(game,p.id,{seq:0,soloReady:true,yaw:0,pitch:0}),true);
  for(let i=0;i<36;i++)stepGame(game);
  assert.equal(game.phase,'live');assert.equal(p.weapon,'pistol');
  const before={x:p.x,z:p.z};
  assert.equal(setInput(game,p.id,{seq:1,mz:1,yaw:0,pitch:0}),true);
  for(let i=0;i<16;i++)stepGame(game);
  assert.ok(Math.hypot(before.x-p.x,before.z-p.z)>.25);
  const extra=game.players[11];const gun=extra.primary;
  assert.ok(gun?.id,'the sixth bot uses a legal existing gun');
  game.sockets[0].fuseEnd=game.time+.01;game.sockets[0].armedAt=0;
  stepGame(game);
  assert.equal(game.result.winner,1);assert.equal(game.result.reason,'detonation');
  const ended=snapshot(game,p.id);assert.equal(ended.players.length,12);
  const fresh=createTrial();assert.ok(fresh.players.every(q=>q.kills===0&&q.credits===3000));
  const oldInputs=game.inputs[p.id];assert.notEqual(fresh.inputs[p.id],oldInputs);
});
test('six fountain return cells per side and preexisting limits for private, ranked, training and default solo',()=>{
  for(const mode of ['private','unranked','training','tour','range',undefined])
    assert.equal(createGame({mode,roster:'6v6'}).players.length,10);
  assert.equal(createGame({variant:'loadout',mode:'private',roster:'6v6'}).players.length,12);
  for(const mode of ['unranked','training','tour','range',undefined])
    assert.equal(createGame({variant:'loadout',mode,roster:'6v6'}).players.length,10);
  for(const roster of ['other','12',12,null,undefined])assert.equal(createGame({...options,roster}).players.length,10);
  const g=createTrial();g.time=20;g.phase='live';
  for(const p of g.players)Object.assign(p,{hp:0,respawnAt:g.time,respawnPad:'fountain'});
  tickReinforcements(g,1/64);
  for(const team of [0,1]){
    const players=g.players.filter(p=>p.team===team);assert.ok(players.every(p=>p.hp===100));
    assert.equal(new Set(players.map(p=>[p.x,p.z].join(','))).size,6);
    for(const p of players)assert.ok(canStand(p.x,p.z,.36,g.structures,p.team));
  }
});
