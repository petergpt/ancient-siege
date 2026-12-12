import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,snapshot} from '../game/core.js';
import {tickCombat,WEAPONS} from '../game/combat.js';
import {heightAt} from '../game/map.js';

test('both participants receive exact clamped healing and reserve gains from real role tools',()=>{
  const g=createGame({mode:'practice',seed:21});
  g.phase='live';g.time=10;
  const medic=g.players[3],supplier=g.players[2],enemy=g.players[5];
  const place=(p,x,z)=>Object.assign(p,{x,z,y:heightAt(x,z),vx:0,vz:0,yaw:0,pitch:0});
  const step=n=>{for(let i=0;i<n;i++){g.tick++;g.time+=1/64;tickCombat(g,1/64);}};
  const key=(p,values)=>{p.input={seq:p.input.seq+1,yaw:0,pitch:0,...values};step(1);};
  place(medic,-2,-2);place(supplier,-2,-3.2);place(enemy,-1,-3.2);
  supplier.hp=77;key(medic,{tool:true});step(130);
  const heal=g.events.find(e=>e.type==='dressing');
  assert.equal(heal.actor,medic.id);assert.equal(heal.target,supplier.id);assert.equal(heal.amount,23);
  for(const p of [medic,supplier])assert.ok(snapshot(g,p.id).events.some(e=>e.id===heal.id));
  for(const p of [enemy,g.players[1]])assert.ok(!snapshot(g,p.id).events.some(e=>e.id===heal.id));

  key(supplier,{tool:true});const satchel=g.effects.find(e=>e.kind==='satchel');
  assert.ok(satchel);place(medic,satchel.x,satchel.z);
  medic.primary={id:'rifle',mag:3,reserve:WEAPONS.rifle.reserve-5};
  key(medic,{interact:true});step(50);
  const issue=g.events.find(e=>e.type==='resupply');
  assert.equal(issue.actor,medic.id);assert.equal(issue.supplier,supplier.id);assert.equal(issue.amount,5);assert.equal(issue.weapon,'rifle');
  for(const p of [medic,supplier])assert.ok(snapshot(g,p.id).events.some(e=>e.id===issue.id));
  for(const p of [enemy,g.players[1]])assert.ok(!snapshot(g,p.id).events.some(e=>e.id===issue.id));
});
