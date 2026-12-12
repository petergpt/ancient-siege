import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame,snapshot,snapshotFrame} from '../game/core.js';
import {updateWaveFronts} from '../game/wave-vision.js';
import {tickField} from '../game/field.js';
import {heightAt,LANDMARKS,LANES} from '../game/map.js';
const at=(object,x,z)=>Object.assign(object,{x,z,y:heightAt(x,z)});
const unit=(id,team,x,z)=>at({id,kind:'creep',type:'melee',hp:80,maxHp:80,progress:94,team,lane:'mid'},x,z);

test('near and team views keep remote hidden enemy formations out; delayed full frame retains both',()=>{
  const g=createGame({mode:'private'}),p=g.players[0],pit=LANDMARKS.find(s=>s.id==='pit-top');
  const a=unit('friendly',0,55,50),hostile=unit('enemy',1,pit.x,pit.z);
  g.creeps=[a,hostile];at(p,pit.x+2,pit.z);p.yaw=-Math.PI/2;
  let frame=snapshotFrame(g);
  assert.equal(snapshot(g,p.id,frame).creeps.length,2);
  at(p,91,90);g.tick+=8;
  frame=snapshotFrame(g);
  assert.deepEqual(snapshot(g,p.id,frame).creeps.map(c=>c.id),['friendly']);
  assert.equal(frame.creeps.length,2);
  at(a,pit.x+1,pit.z);g.time=30;updateWaveFronts(g);
  const shared=snapshot(g,p.id);
  assert.equal(shared.waveFronts.length,1);assert.equal(shared.waveFronts[0].lane,'mid');
  assert.equal(shared.creeps.length,1);assert.ok(!Object.hasOwn(shared.waveFronts[0],'hp'));
  at(a,55,50);g.time=32;updateWaveFronts(g);assert.deepEqual(snapshot(g,p.id).waveFronts,[]);
});
test('shrine sends a one-team segment snapshot without disclosing hidden hostile creep bodies',()=>{
  const g=createGame({mode:'private'}),p=g.players[0],q=g.players[5];
  const shrine=LANDMARKS.find(s=>s.id==='shrine-top'),tip=LANES.bottom[Math.floor(LANES.bottom.length/2)];
  at(p,shrine.x,shrine.z);at(q,87,-91);
  g.creeps=[unit('enemy',1,tip.x,tip.z)];g.creeps[0].lane='bottom';
  g.time=420;g.phase='live';
  for(let i=0;i<194;i++){g.tick++;g.time+=1/64;tickField(g,1/64);}
  const ours=snapshot(g,p.id),opponents=snapshot(g,q.id);
  assert.equal(ours.wisdomSnapshot.lanes.bottom,Math.floor(LANES.bottom.length/2));assert.equal(ours.creeps.length,0);
  assert.equal(opponents.wisdomSnapshot,null);
  g.time=ours.wisdomSnapshot.ends;tickField(g,1/64);assert.equal(snapshot(g,p.id).wisdomSnapshot,null);
});
