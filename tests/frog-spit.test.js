import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame, snapshot} from '../game/core.js';
import {tickField, damageField} from '../game/field.js';
import {heightAt, canStand} from '../game/map.js';
import {sightClear} from '../game/combat.js';
import {createWireEncoder, encodeState, applyStateDelta} from '../game/wire.js';

const dt=1/64;
function place(p,x,z) {
  Object.assign(p,{x,z,y:heightAt(x,z)});
}
function fixture(tier='small') {
  const g=createGame({mode:'private',seed:4345});
  g.phase='live';g.time=60;
  tickField(g,dt);
  const frog=g.field.find(f=>f.siteId==='site-camp-'+tier+'-top');
  assert(frog);
  const site=g.field.find(f=>f.id===frog.siteId),[player,observer,dead]=g.players;
  const start={x:frog.x,z:frog.z-3.3};
  place(player,start.x,start.z);
  const step=(n=1)=>{
    for(let i=0;i<n;i++){g.time+=dt;g.tick++;tickField(g,dt);}
  };
  // Isolate one attacker for cancellation and damage checks.
  for(const other of site._pack.filter(f=>f!==frog))damageField(g,other,other.hp,player);
  frog._aggressor=null;step();
  return {g,frog,player,observer,dead,step,start};
}
const body=(view,frog)=>view.field.find(row=>row.id===frog.id);
const bolt=(view,frog)=>view.events.filter(e=>e.type==='camp-bolt'&&e.entity===frog.id);
function provoke(f) {
  assert.equal(damageField(f.g,f.frog,1,f.player),1);
  f.step();
  assert.equal(f.frog.windup,'spit');
}

test('approach is passive; a small neutral draws for 40 ticks and deals 4 HP at the original release cadence',()=>{
  const f=fixture(),{g,frog,player,step}=f;
  step(110);
  assert.equal(frog.state,'idle');assert.equal(player.hp,100);
  assert.equal(body(snapshot(g,player.id),frog).windup,undefined);
  provoke(f);
  assert.equal(frog.windupEnd,g.time+.625);
  assert.equal(body(snapshot(g,player.id),frog).windup,'spit');
  step(39);assert.equal(player.hp,100);assert.equal(bolt(g,frog).length,0);
  step();assert.equal(player.hp,96);
  assert.equal(frog.windup,undefined);assert.equal(frog.windupEnd,undefined);
  const first=bolt(g,frog)[0];
  assert.deepEqual(Object.keys(first).sort(),['entity','id','t','tick','type','x','z']);
  for(let i=0;i<3;i++) {
    step(68);assert.equal(frog.windup,undefined);
    step();assert.equal(frog.windup,'spit');
    step(39);assert.equal(bolt(g,frog).length,i+1);
    step();assert.equal(bolt(g,frog).at(-1).tick-first.tick,109*(i+1));
  }
  assert.equal(player.hp,84);
});

test('reach, smoke, leash, target replacement, and either death cancel a prepared spit',()=>{
  for(const cause of ['reach','smoke','leash','retarget','target death','frog death']) {
    const f=fixture(),{g,player,frog,observer,step,start}=f;
    provoke(f);
    step(39);
    switch(cause) {
      case 'reach': place(player,frog.x,frog.z-6);break;
      case 'leash': place(player,frog.x,frog.z-17);break;
      case 'smoke': g.effects.push({kind:'smoke',x:player.x,y:player.y+1,z:player.z,burst:true,radius:3,starts:g.time,ends:g.time+2});break;
      case 'retarget': place(observer,start.x+.2,start.z);damageField(g,frog,1,observer);break;
      case 'target death': player.hp=0;break;
      case 'frog death': damageField(g,frog,frog.hp,player);break;
    }
    step();
    assert.equal(bolt(g,frog).length,0,cause);
    assert.equal(observer.hp,100,cause);
    if(cause!=='target death')assert.equal(player.hp,100,cause);
    if(cause==='frog death') {assert.equal(body(snapshot(g,observer.id),frog),undefined);continue;}
    if(cause==='retarget')assert.equal(frog.windupEnd,g.time+.625);
    else assert.equal(frog.windup,undefined,cause);
    if(cause==='reach'||cause==='smoke') {
      g.effects=[];place(player,start.x,start.z);
      step();assert.equal(frog.windupEnd,g.time+.625);
      step(39);assert.equal(player.hp,100,cause);
      step();assert.equal(player.hp,96,cause);
    }
  }
});

test('recipient sees only a currently exposed draw and source-only release, including deltas and followed eyes',()=>{
  const f=fixture(),{g,frog,player,observer,dead,step}=f;
  provoke(f);
  const point={x:frog.x,y:frog.y+.6,z:frog.z};
  // Choose ordinary standing ground behind solid map geometry, inside event distance.
  let blocked;
  for(let r=5;r<35&&!blocked;r+=2)for(let i=0;i<64;i++) {
    const a=i*Math.PI/32,x=frog.x+Math.cos(a)*r,z=frog.z+Math.sin(a)*r;
    if(canStand(x,z,.34,g.structures) && !sightClear(g,{x,y:heightAt(x,z)+1.62,z},point)) {blocked={x,z};break;}
  }
  assert(blocked);
  place(observer,player.x,player.z);
  dead.hp=0;dead.spectating=observer.id;
  const encoder=createWireEncoder();
  const open=encodeState(encoder,snapshot(g,observer.id)).state;
  assert.equal(body(open,frog).windup,'spit');
  place(observer,blocked.x,blocked.z);
  const covered=applyStateDelta(open,encodeState(encoder,snapshot(g,observer.id)).delta);
  for(const view of [covered,snapshot(g,dead.id)]) {
    assert(body(view,frog),'legacy nearby body row remains');
    for(const key of ['windup','windupEnd','_windupTarget','target','to','toX','toZ'])assert(!(key in body(view,frog)),key);
  }
  place(observer,player.x,player.z);
  observer.flashUntil=g.time+1;
  assert.equal(body(snapshot(g,observer.id),frog).windup,undefined);
  observer.flashUntil=0;
  g.effects.push({kind:'smoke',x:observer.x,y:observer.y+1,z:observer.z,burst:true,radius:1.5,starts:g.time,ends:g.time+2});
  assert.equal(body(snapshot(g,observer.id),frog).windup,undefined);
  g.effects=[];place(observer,blocked.x,blocked.z);
  step(40);
  const released=bolt(snapshot(g,player.id),frog);
  assert.equal(released.length,1);
  assert.deepEqual(Object.keys(released[0]).sort(),['entity','id','t','tick','type','x','z']);
  assert.equal(bolt(snapshot(g,dead.id),frog).length,0);
  place(observer,player.x,player.z);
  assert.equal(bolt(snapshot(g,observer.id),frog).length,0,'moving after release cannot recover a hidden event');
  assert.equal(bolt(snapshot(g,dead.id),frog).length,0);
  dead.spectating=player.id;
  assert.equal(bolt(snapshot(g,dead.id),frog).length,1);
  place(player,blocked.x,blocked.z);
  assert.equal(bolt(snapshot(g,player.id),frog).length,0,'later cover hides a previously exposed event');
});

test('other neutral tiers keep their immediate first attack and original bolt',()=>{
  for(const [tier,damage] of [['medium',6],['hard',8],['ancient',10]]) {
    const {g,frog,player,step}=fixture(tier);
    place(player,frog.x+.15,frog.z);damageField(g,frog,1,player);step();
    assert.equal(frog.windup,undefined);
    assert.equal(player.hp,100-damage,tier);
    assert.equal(bolt(g,frog)[0].to,player.id);
  }
});
