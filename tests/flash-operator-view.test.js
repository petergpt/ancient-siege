import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame,snapshot,stepGame} from '../game/core.js';
import {heightAt} from '../game/map.js';
import {createWireEncoder,encodeState,applyStateDelta} from '../game/wire.js';

function station(team){
  const g=createGame({mode:'private',seed:7191});
  const owner=g.players[team?5:0],opponent=g.players[team?0:5],ally=g.players[team?6:1];
  const dead=g.players[team?7:2],sign=team?-1:1,yaw=team?Math.PI:0;
  function place(p,x,z,d){
    Object.assign(p,{x,z,y:heightAt(x,z),yaw:d,pitch:0});
    Object.assign(p.input,{yaw:d,pitch:0});
  }
  for(const p of g.players)p.bot=false;
  Object.assign(g,{time:4,tick:1856,phase:'live'});
  place(owner,0,3*sign,yaw);place(opponent,0,1.55*sign,yaw+Math.PI);
  Object.assign(dead,{hp:0,respawnAt:200,spectating:owner.id});
  return {g,owner,opponent,ally,dead,sign,yaw,place};
}
const personal=['x','y','z','yaw','pitch','hp','weapon','slot','scoped','lastDamaged'];
for(const team of [0,1]){
  test('team '+team+' opaque flare removes private rival pose from full and delta frames until the exact viewpoint expiry',()=>{
    const {g,owner,opponent,ally,dead}=station(team);
    const encoder=createWireEncoder(),first=encodeState(encoder,snapshot(g,owner.id)).state;
    const row=(state,id)=>state.players.find(p=>p.id===id);
    assert.equal(row(first,opponent.id).hp,100);
    owner.flashUntil=g.time+1;
    const until=owner.flashUntil;opponent.hp=65;opponent.scoped=true;
    const hidden=applyStateDelta(first,encodeState(encoder,snapshot(g,owner.id)).delta);
    for(const state of [hidden,snapshot(g,owner.id),snapshot(g,dead.id)]){
      assert.equal(state.observerId,owner.id);
      const enemy=row(state,opponent.id);
      assert.equal(enemy.team,1-team);assert.equal(enemy.alive,true);
      for(const k of personal)assert.ok(!Object.hasOwn(enemy,k),k);
      assert.equal(row(state,owner.id).hp,100);assert.equal(row(state,ally.id).hp,100);
    }
    g.time=until-1e-6;assert.ok(!Object.hasOwn(row(snapshot(g,owner.id),opponent.id),'x'));
    g.time=until;
    const restored=applyStateDelta(hidden,encodeState(encoder,snapshot(g,owner.id)).delta);
    assert.equal(row(restored,opponent.id).hp,65);assert.equal(row(restored,opponent.id).scoped,true);
  });
  test('team '+team+' keeps prior and allied contact knowledge while its blinded operator cannot refresh a sighting',()=>{
    const {g,owner,opponent,ally,sign,yaw,place}=station(team);
    const mark=()=>snapshot(g,owner.id).marks.find(m=>m.id===opponent.id);
    for(let i=0;i<32;i++)stepGame(g);
    assert.ok(mark());const prior={...mark()};
    owner.flashUntil=g.time+1;opponent.x+=.3;
    for(let i=0;i<16;i++)stepGame(g);
    assert.deepEqual(mark(),prior);assert.ok(mark().ends>g.time);
    place(ally,0,4.5*sign,yaw);
    for(let i=0;i<32;i++)stepGame(g);
    assert.ok(owner.flashUntil>g.time);assert.ok(mark().t>prior.t);assert.equal(mark().x,opponent.x);
    assert.ok(!Object.hasOwn(snapshot(g,owner.id).players.find(p=>p.id===opponent.id),'x'));
  });
}
