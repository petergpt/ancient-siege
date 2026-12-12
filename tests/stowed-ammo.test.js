import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,stepGame,snapshot} from '../game/core.js';
import {tickField} from '../game/field.js';
import {tickSiege} from '../game/siege.js';
import {heightAt} from '../game/map.js';
import {nearbyObjectiveHint} from '../client/ui.js';
import {delayedObserverView} from './observer-harness.js';

const dt=1/64;

function fixture() {
  const g=createGame({mode:'practice',variant:'regular',seed:1515314530});
  Object.assign(g,{phase:'live',time:60,tick:5440});
  for(const p of g.players)p.bot=false;
  return g;
}

function place(p,x,z) {
  Object.assign(p,{x,z,y:heightAt(x,z),vx:0,vz:0});
}

function input(g,p,action) {
  assert(setInput(g,p.id,{seq:p.input.seq+1,...action}));
}

function advance(g,ticks) {
  for(let i=0;i<ticks;i++)stepGame(g,dt);
}

function inventory(p,slot,reserve=93) {
  p.primary={id:'rifle',mag:9,reserve,groundTime:20};
  Object.assign(p.sidearm,{mag:5,reserve:53});
  Object.assign(p,{slot,weapon:slot==='knife'?'knife':p[slot].id});
}

function hint(g,p,heldKeys=[]) {
  const s=snapshot(g,p.id);
  return nearbyObjectiveHint(s,s.players.find(q=>q.id===p.id),null,'J',heldKeys);
}

function laneCase(g,p) {
  tickSiege(g,0);
  const caster=g.creeps.find(c=>c.team!==p.team&&c.lane==='mid'&&c.type==='ranged');
  place(caster,-9.76,8.09);
  g.damage(caster,caster.hp,p,'pistol');
  return g.field.find(f=>f.name==='Lane ammo case');
}

test('a medium camp case uses one charge per press and refills the stowed rifle before the pistol',()=>{
  const g=fixture(),p=g.players[5];
  tickField(g,dt);
  const camp=g.field.find(f=>f.id==='site-camp-medium-3-top');
  for(const mob of [...camp._pack])g.damage(mob,mob.hp,p,'rifle');
  const supply=g.field.find(f=>f.kind==='pickup'&&f.type==='ammo');
  assert.equal(supply.charge,2);
  place(p,supply.x,supply.z);inventory(p,'knife');
  assert.match(hint(g,p),/3 Service rifle reserve rounds/);
  input(g,p,{interact:true});advance(g,48);
  assert.deepEqual([supply.charge,p.primary.reserve,p.sidearm.reserve],[2,93,53]);
  advance(g,1);
  assert.deepEqual([supply.charge,p.primary.reserve,p.sidearm.reserve],[1,96,53]);
  assert.match(hint(g,p,['J']),/Release J, then hold J.*7 Service pistol reserve rounds/);
  const heldIn=view=>view.players.find(row=>row.id===p.id)?.equipmentInteractHeld;
  assert.equal(heldIn(snapshot(g,p.id)),true);
  assert.equal(heldIn(snapshot(g,g.players[6].id)),undefined);
  assert.equal(heldIn(delayedObserverView(g)),undefined);
  advance(g,64);
  assert.equal(supply.charge,1,'second magazine requires a new press');
  input(g,p,{});advance(g,1);
  assert.match(hint(g,p),/7 Service pistol reserve rounds/);
  input(g,p,{interact:true});advance(g,49);
  assert.equal(supply.charge,0);
  assert.deepEqual([p.slot,p.weapon,p.primary.mag,p.sidearm.mag,p.primary.reserve,p.sidearm.reserve],
    ['knife','knife',9,5,96,60]);
  assert.equal(g.events.filter(e=>e.type==='ammo_claimed'&&e.actor===p.id).length,2);
});

test('two pistol-drawn operators compete for one lane case with both guns below cap',()=>{
  const g=fixture(),p=g.players[6],ally=g.players[7],supply=laneCase(g,p);
  for(const [seat,offset] of [[p,.4],[ally,1]]){
    inventory(seat,'sidearm',58);place(seat,supply.x+offset,supply.z);
    assert.match(hint(g,seat),/24 Service rifle reserve rounds/);
    input(g,seat,{interact:true});
  }
  advance(g,49);
  assert.deepEqual([p.primary.reserve,ally.primary.reserve],[82,58]);
  for(const seat of [p,ally])assert.deepEqual([seat.slot,seat.weapon,seat.primary.mag,seat.sidearm.mag,seat.sidearm.reserve],
    ['sidearm','pistol',9,5,53]);
  assert.equal(g.events.filter(e=>e.type==='ammo_claimed').length,1);
  assert(!g.field.includes(supply));
});

test('a knife-drawn pistol-only operator can cancel a lane case hold and resume for the final reserve rounds',()=>{
  const g=fixture(),p=g.players[7],supply=laneCase(g,p);
  place(p,supply.x+.4,supply.z);inventory(p,'knife');p.primary=null;
  p.sidearm.reserve=60;
  assert.doesNotMatch(hint(g,p),/reserve rounds/);
  input(g,p,{interact:true});advance(g,49);assert.equal(supply.charge,1);
  input(g,p,{});advance(g,1);p.sidearm.reserve=58;
  assert.match(hint(g,p),/2 Service pistol reserve rounds/);
  input(g,p,{interact:true});advance(g,24);input(g,p,{});advance(g,1);
  assert.equal(p.fieldChannel,null);assert.equal(supply.charge,1);
  input(g,p,{interact:true});advance(g,48);
  assert.equal(p.sidearm.reserve,58);advance(g,1);
  assert.deepEqual([p.sidearm.reserve,p.sidearm.mag,p.slot,p.weapon,supply.charge],[60,5,'knife','knife',0]);
});

test('a deployed Quartermaster satchel tops up only the carried primary once while the visitor keeps their knife or pistol drawn',()=>{
  const g=fixture(),supplier=g.players[2],knife=g.players[0],pistol=g.players[1],noPrimary=g.players[3];
  place(supplier,-9.76,8.09);input(g,supplier,{tool:true});advance(g,1);
  const satchel=g.effects.find(e=>e.kind==='satchel');
  assert(satchel);assert.equal(satchel.owner,supplier.id);
  for(const [p,slot] of [[knife,'knife'],[pistol,'sidearm'],[noPrimary,'knife']]){
    inventory(p,slot,91);place(p,satchel.x,satchel.z);
  }
  noPrimary.primary=null;
  for(const p of [knife,pistol,noPrimary]){
    const me=snapshot(g,p.id).players.find(q=>q.id===p.id);
    assert.equal(me.equipmentInteraction.status,p===noPrimary?'no-primary':'ready');
    if(p!==noPrimary)assert.equal(me.equipmentInteraction.amount,5);
    input(g,p,{interact:true});
  }
  advance(g,48);assert.equal(knife.primary.reserve,91);advance(g,1);
  for(const [p,slot] of [[knife,'knife'],[pistol,'sidearm']]){
    assert.deepEqual([p.primary.reserve,p.primary.mag,p.sidearm.reserve,p.sidearm.mag,p.slot,p.weapon],
      [96,9,53,5,slot,slot==='knife'?'knife':'pistol']);
    p.primary.reserve=90;
    input(g,p,{});advance(g,1);input(g,p,{interact:true});
  }
  advance(g,50);
  assert.deepEqual([knife.primary.reserve,pistol.primary.reserve,noPrimary.sidearm.reserve],[90,90,53]);
  assert.deepEqual(g.events.filter(e=>e.type==='resupply').map(e=>[e.actor,e.supplier,e.weapon,e.amount]),
    [[knife.id,supplier.id,'rifle',5],[pistol.id,supplier.id,'rifle',5]]);
});
