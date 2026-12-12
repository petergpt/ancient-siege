import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame} from '../game/core.js';
import {canStand,heightAt} from '../game/map.js';
import {CREEP_RULES,tickSiege} from '../game/siege.js';

function live() {
  const s=createGame();
  s.phase='live';
  s.time=0;
  return s;
}
function advance(s,seconds) {
  const end=s.time+seconds;
  while (s.time<end) {
    s.time+=1/64;
    s.tick++;
    tickSiege(s,1/64);
  }
}
test('all six files use walkable spawns, melee vanguard and a rear siege unit; opening ranks clear the base bends',()=>{
  const s=live();
  tickSiege(s,0);
  for(const team of [0,1]) for(const lane of ['top','mid','bottom']) {
    const same=s.creeps.filter(c=>c.team===team && c.lane===lane);
    for (const c of same) assert.ok(canStand(c.x,c.z,.26,s.structures,team),c.id);
    const ranged=same.find(c=>c.type==='ranged');
    for(const c of same.filter(c=>c.type==='melee')) assert.ok(c.progress-ranged.progress>1.5,c.id);
  }
  advance(s,15);
  for (const c of s.creeps) assert.ok(c.progress>32,c.id+' progress '+c.progress);
  assert.ok(!s.events.some(e=>e.type==='creep_repath'));
  s.time=s.nextWave=90;
  s.waveNumber=3;
  tickSiege(s,0);
  for(const team of [0,1]) for(const lane of ['top','mid','bottom']) {
    const same=s.creeps.filter(c=>c.team===team && c.lane===lane && c.wave===4);
    assert.equal(same[0].type,'siege');
    assert.ok(same.slice(1).every(c=>c.progress>same[0].progress));
  }
});

function boltFixture() {
  const s=live();
  s.nextWave=Infinity;
  const target=s.players[5];
  Object.assign(target,{x:0,z:0,y:heightAt(0,0),protectionUntil:0});
  const caster={id:'caster',kind:'creep',type:'ranged',team:0,lane:'mid',wave:1,
    x:-4,z:1,y:heightAt(-4,1),hp:55,maxHp:55,yaw:0,progress:70,offset:0,
    targetId:null,nextShot:0,watchTime:0,stuck:0,ignoreOperatorUntil:0,bonusDamage:0};
  s.creeps=[caster];
  tickSiege(s,0);
  assert.equal(caster.targetId,target.id);
  assert.equal(caster.windupEnd,CREEP_RULES.ranged.windup);
  return {s,target,caster};
}
test('ranged tell precedes the fixed shot; standing takes 8, a one-metre step evades, killing the caster prevents release',()=>{
  for(const response of ['stand','step','clear']) {
    const {s,target,caster}=boltFixture(),hp=target.hp;
    advance(s,.25);
    assert.equal(s.effects.filter(e=>e.kind==='bolt').length,0);
    if(response==='step') target.z+=1;
    if(response==='clear') caster.hp=0;
    advance(s,.25);
    if(response!=='clear'){
      assert.equal(caster.windupEnd,undefined);
      assert.equal(caster.lastFired,.5);
      assert.equal(caster.nextShot,1.6);
      const bolt=s.effects.find(e=>e.kind==='bolt');
      assert.equal(bolt.toZ,0);
    }
    advance(s,.25);
    assert.equal(target.hp,hp-(response==='stand'?8:0),response);
    if(response==='clear') assert.ok(!s.effects.some(e=>e.kind==='bolt'));
  }
});
