import test from 'node:test';
import assert from 'node:assert/strict';
import {createBoltLaunches} from '../client/bolt-launch.js';

const tower={id:'visible-bolt-3',kind:'bolt',launchCue:'tower_shot'};
const creep={id:'visible-bolt-4',kind:'bolt',launchCue:'creep_shot'};
const packet=(tick,...effects)=>({tick,time:tick/64,effects});

test('first marked delivery licenses one cue before 120 ms, even if the bolt moves',()=>{
  const b=createBoltLaunches();b.receive(packet(100),2000,true);
  b.receive(packet(104,tower),2062,true);b.receive(packet(108,{...tower,x:2}),2125,true);
  assert.equal(b.take(tower,2181),true);assert.equal(b.take(tower,2181),false);
  const late=createBoltLaunches();late.receive(packet(100),2000,true);
  late.receive(packet(104,tower),2062,true);late.receive(packet(108,tower),2165,true);
  assert.equal(late.take(tower,2182),false);
});
test('a cold connection, changed ear, cleared/rejoined scope or previously silent handle stays quiet',()=>{
  const b=createBoltLaunches();b.receive(packet(104,tower),2060,true);
  assert.equal(b.take(tower,2061),false);
  b.receive(packet(108,{...creep,launchCue:undefined}),2125,true);
  b.receive(packet(109,creep),2141,true);assert.equal(b.take(creep,2142),false);
  b.reset();b.receive(packet(110,creep),2200,true);assert.equal(b.take(creep,2201),false);
  b.receive(packet(113,creep,tower),2246,true);assert.equal(b.take(tower,2247),true);
});
test('a late first packet and its unchanged ID cannot revive a gone launch; a real new flight can',()=>{
  const b=createBoltLaunches();b.receive(packet(100),1000,true);
  b.receive(packet(104,tower),1850,true);assert.equal(b.take(tower,1851),false);
  b.receive(packet(105,tower),1866,true);assert.equal(b.take(tower,1867),false);
  b.receive(packet(156,creep),1875,true);assert.equal(b.take(creep,1876),true);
});
test('a stopped host, player menu or obscured eye baselines old IDs and admits a subsequent current one',()=>{
  const b=createBoltLaunches();b.receive(packet(100),1000,true);
  b.receive(packet(100),2200,true); b.receive(packet(132,creep),2701,true);
  assert.equal(b.take(creep,2702),true);
  b.receive(packet(136,tower),2763,true);b.cancel();assert.equal(b.take(tower,2764),false);
  b.receive(packet(140,tower),2825,false);b.receive(packet(144,tower,creep),2888,true);
  assert.equal(b.take(tower,2889),false);assert.equal(b.take(creep,2889),true);
  b.receive(packet(130,tower),2999,true);assert.equal(b.take(tower,3000),false);
});
test('an ended or stripped launch cannot outlive its last authorized row',()=>{
  const b=createBoltLaunches();b.receive(packet(100),1000,true);
  b.receive(packet(104,creep),1062,true);
  b.receive(packet(105,{...creep,launchCue:undefined}),1078,true);assert.equal(b.take(creep,1079),false);
  b.receive(packet(107,tower),1110,true);b.receive(packet(108),1125,true);assert.equal(b.take(tower,1126),false);
});
