import test from 'node:test';
import assert from 'node:assert/strict';
import {createDeathPresentation,unboundInspectArrows,returnProgress} from '../client/death-presentation.js';

const live={id:'p2',hp:28,deaths:1};
const dead={...live,hp:0,deaths:2,respawnAt:941};
function packet(owner, observerId, tick=600) {
  return {players:[owner],matchId:'7F04DA',observerId,tick,phase:'live'};
}
const before=packet(live,'p2'),after=packet(dead,'p1',601);
function setup(reduced=false,permitted=true,available=true){
  const d=createDeathPresentation(),calls=[];
  d.receive(before,after,dead,4,100,reduced,permitted,(id,ctx)=>{calls.push([id,ctx]);return available;});
  return {d,calls};
}
test('a witnessed loss retains only the prior own image for the entire dead life',()=>{
  const {d,calls}=setup();
  assert.deepEqual(calls,[['p2',{matchId:'7F04DA',epoch:4,deaths:1}]]);
  assert.equal(d.sample(after,dead,4,100).neutralOnly,false);
  d.receive(after,{...after,tick:640},dead,4,700,false,true,()=>assert.fail('duplicate capture'));
  assert.equal(d.sample(after,dead,4,949).elapsedSeconds,.849);
  assert.equal(d.sample(after,dead,4,12000).neutralOnly,false);
  assert.equal(dead.respawnAt,941);
});
test('only deliberate look moves the retained crop, including late in the same dead life',()=>{
  const {d,calls}=setup(); d.look(800,-800,600);
  assert.deepEqual([d.sample(after,dead,4,1500).lookX,d.sample(after,dead,4,7000).lookY],[1,-1]);
  const candidate=unboundInspectArrows({map:['KeyM','ArrowUp'],forward:'ArrowRight'});
  assert.deepEqual(candidate.map(a=>a.code),['ArrowLeft','ArrowDown']);
  d.look(candidate[0].dx,candidate[0].dy,7200);
  d.look(candidate[1].dx,candidate[1].dy,7300);
  assert.deepEqual([d.sample(after,dead,4,7450).lookX,d.sample(after,dead,4,7500).lookY],[.6,-.6]);
  d.look(-5000,5000,7600);
  assert.deepEqual([d.sample(after,dead,4,7700).lookX,d.sample(after,dead,4,7700).lookY],[-1,1]);
  assert.equal(calls.length,1);
  assert(d.spectate(after,dead,4));d.look(220,220,8000);assert.equal(d.sample(after,dead,4,8100),null);
});
test('no panning on a cold death, under reduced motion, or before a valid clock',()=>{
  for(const d of [setup(true).d,setup(false,false).d]){
    d.look(800,-800,6000);
    assert.equal(d.sample(after,dead,4,6200).lookX,0);
  }
  const {d}=setup();
  d.look(220,220,NaN);d.look(220,220,99);d.look(Infinity,220,6000);
  assert.equal(d.sample(after,dead,4,6300).lookX,0);
  d.receive(after,{...after,tick:610},dead,4,6500,true,true,()=>assert.fail());
  d.look(800,-800,7100);assert.equal(d.sample(after,dead,4,7200).lookX,0);
  assert(d.sample(after,dead,4,7300).reducedMotion);
});
test('cold dead, unproved, wrong-eye and corrected sources stay neutral until a choice',()=>{
  for(const prev of [null,after,packet(live,'p1'),{...before,tick:720},{...before,matchId:'other'}]){
    const d=createDeathPresentation();
    d.receive(prev,after,dead,4,100,false,true,()=>assert.fail('foreign capture'));
    assert.equal(d.sample(after,dead,4,10000).neutralOnly,true);
  }
  for(const permit of [true,false]){
    const {d,calls}=setup(false,permit,false);
    assert.equal(calls.length,Number(permit));
    assert.equal(d.sample(after,dead,4,15000).neutralOnly,true);
  }
});
test('spectating must be expressly selected again after a reconnect, rewind, or next death',()=>{
  const {d}=setup();
  assert.ok(d.spectate(after,dead,4));
  d.receive(after,{...after,tick:630},dead,4,180,false,true,()=>assert.fail());
  assert.equal(d.sample(after,dead,4,190),null);
  d.receive({...after,tick:640},after,dead,4,310,false,true,()=>assert.fail());
  assert.ok(d.sample(after,dead,4,310).neutralOnly);
  d.spectate(after,dead,4);
  assert.ok(d.sample(after,dead,5,320).neutralOnly);
  d.receive(after,after,dead,5,325,false,true,()=>assert.fail());
  assert.ok(d.spectate(after,dead,5));
  assert.equal(d.sample(before,live,5,400),null);
  d.receive(before,after,dead,5,500,false,true,()=>true);
  assert.equal(d.sample(after,dead,5,500).neutralOnly,false);
  assert.equal(d.sample({...after,result:{winner:1}},dead,5,501),null);
});

test('the respawn meter uses the owner clock, including partial joins and shorter reform intervals',()=>{
  assert.equal(returnProgress(80,89,80),0);
  assert.equal(returnProgress(84.5,89,80),50);
  assert.equal(returnProgress(84.5,89,80),50,'a paused clock does not advance the meter');
  assert.equal(returnProgress(91,89,80),100);
  assert.equal(returnProgress(83,84,80),75);
  for(const source of [null,undefined,NaN,Infinity,89])assert.equal(returnProgress(85,89,source),0);
});
